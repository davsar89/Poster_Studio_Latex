/**
 * .tex → Poster Studio importer.
 *
 * 1. validate the upload (folder or single .zip), pick the main .tex
 * 2. analyse the preamble and local theme files (.sty): size, fonts, colours, background, header
 * 3. parse the body with unified-latex and map it to columns / blocks / elements
 *    (unsupported parts are kept verbatim as raw LaTeX)
 * 4. create the project: original files in source/, images in assets/, refs.bib, .bst, poster.json
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { getParser } from '@unified-latex/unified-latex-util-parse';
import {
  SCHEMA_VERSION,
  blankPoster,
  contactGapOnBar,
  defaultLogos,
  elementRich,
  newId,
  posterSchema,
  walkElements,
  walkRich,
  type Poster,
  type Theme,
} from '@ps/shared';
import { DEFAULT_TEMPLATE, loadTemplate, newProjectDir, writeAtomic } from '../projects.js';
import { ensureLatexFile, epsPdfName, latexFileName } from '../assets.js';
import { safeFileName } from '../latex/escape.js';
import { HttpError } from '../paths.js';
import { collectUpload, dirOf, Vfs } from './files.js';
import { analyzePreamble, analyzeTheme, ColorTable, type PreambleInfo, type ThemeInfo } from './preamble.js';
import { BodyConverter, PARSER_ENVS, PARSER_MACROS, Stats, envName, type BodyEnv, type LNode } from './body.js';
import { findNativeProject, importNativeProject } from './native.js';
import { maskComments } from './scan.js';

export interface ImportFile {
  path: string;
  data: Buffer;
}
export interface ImportReport {
  slug: string;
  /** 'project': a Poster Studio project opened as it was; 'latex': a .tex poster converted. */
  kind: 'project' | 'latex';
  /** Number of elements converted to native (editable) types. */
  converted: number;
  /** Raw LaTeX parts: raw elements and inline raw fragments (id = containing element). */
  raw: { id: string; label: string }[];
  warnings: string[];
}

/** Compact spacing: closer to plain beamer than the defaults, so imported content still fits. */
const IMPORT_SPACING: Theme['spacing'] = {
  paragraphGap: 0.3,
  paragraphIndent: 0,
  listItemGap: 0.1,
  figureGap: 0.4,
  elementGap: 0.35,
  blockGap: 0.5,
  columnSepCm: 1.6,
  headerTopCm: 0.45,
  titleGapCm: 0.6,
  contactGapCm: 1.3,
  headerBottomCm: 0.6,
};

const THEME_COLOR_NAMES: Record<keyof Theme['colors'], string> = {
  primary: 'PSprimary',
  secondary: 'PSsecondary',
  blockTitleText: 'PSblocktitletext',
  blockBody: 'PSblockbody',
  highlightBody: 'PShighlightbody',
  alertTitle: 'PSalerttitle',
  text: 'PStext',
  authors: 'PSauthors',
  contact: 'PScontactcolor',
};

export async function importPoster(files: ImportFile[], main?: string, name?: string): Promise<ImportReport> {
  const warnings: string[] = [];
  const vfs = new Vfs(collectUpload(files, warnings));
  if (!vfs.paths().length) throw new HttpError(400, 'No files to import.');
  // A Poster Studio project (exported ZIP or copied folder) opens as it is, without LaTeX conversion.
  const native = findNativeProject(vfs, warnings);
  if (native !== null) {
    const slug = await importNativeProject(vfs, native, name, warnings);
    return { slug, kind: 'project', converted: 0, raw: [], warnings: [...warnings] };
  }
  const mainPath = chooseMain(vfs, main);
  const tpl = await loadTemplate(DEFAULT_TEMPLATE);
  const result = convertProject(vfs, mainPath, warnings, tpl.poster);

  const check = posterSchema.safeParse(result.poster);
  if (!check.success) throw new Error(`The importer produced an invalid poster (please report this): ${check.error.message.slice(0, 800)}`);

  const { slug, dir } = await newProjectDir(name?.trim() || result.poster.meta.title.split('\n')[0] || 'imported poster');
  try {
    // originals, unchanged
    const sourceDir = path.join(dir, 'source');
    for (const [p, data] of vfs.files) {
      const dst = path.resolve(sourceDir, ...p.split('/'));
      if (!dst.startsWith(sourceDir + path.sep)) throw new HttpError(400, `Unsafe path in upload: ${p}`);
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.writeFile(dst, data);
    }
    // images (written in registration order: an EPS before its converted PDF, so the PDF stays "fresh")
    for (const [asset, p] of result.assets) await fsp.writeFile(path.join(dir, 'assets', asset), vfs.get(p)!);
    if (result.artwork) await fsp.copyFile(path.join(tpl.dir, 'assets', result.artwork), path.join(dir, 'assets', result.artwork));
    for (const asset of result.rawAssets) {
      if (latexFileName(asset) === asset || result.assets.has(latexFileName(asset))) continue;
      try {
        await ensureLatexFile(slug, asset);
      } catch {
        warnings.push(`Could not convert ${asset} for pdflatex; raw LaTeX that includes it may fail to compile.`);
      }
    }
    // bibliography
    if (result.bib) await fsp.writeFile(path.join(dir, 'refs.bib'), vfs.get(result.bib)!);
    else await fsp.writeFile(path.join(dir, 'refs.bib'), '% Add your BibTeX entries here\n');
    if (result.bst) await fsp.writeFile(path.join(dir, path.posix.basename(result.bst)), vfs.get(result.bst)!);

    await writeAtomic(path.join(dir, 'poster.json'), JSON.stringify(check.data, null, 1));
  } catch (err) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
  return { slug, kind: 'latex', converted: result.converted, raw: result.raw, warnings: [...warnings] };
}

// ---------------------------------------------------------------------------

/** The main .tex: the given one, else the beamerposter document, else any complete document. */
export function chooseMain(vfs: Vfs, main?: string): string {
  const texs = vfs.paths().filter((p) => /\.tex$/i.test(p));
  if (main?.trim()) {
    const m = main.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    const base = path.posix.basename(m);
    const hit = vfs.find(m) ?? texs.find((p) => p.endsWith('/' + m) || m.endsWith('/' + p)) ?? texs.find((p) => path.posix.basename(p) === base);
    if (!hit) throw new HttpError(400, `Main file not found in the upload: ${main}`);
    return hit;
  }
  const scored = texs
    .map((p) => {
      const t = maskComments(vfs.text(p));
      const doc = /\\begin\s*\{document\}/.test(t);
      const cls = /\\documentclass/.test(t);
      const score = doc ? (cls ? (/beamerposter/.test(t) ? 3 : 2) : 1) : 0;
      return { p, score, depth: p.split('/').length };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.depth - b.depth || a.p.length - b.p.length);
  if (!scored.length) throw new HttpError(400, 'No main .tex file found (a .tex file with \\documentclass and \\begin{document}).');
  return scored[0].p;
}

/** Inline \input{..} / \include{..} of files present in the upload (not in comments). */
function expandInputs(text: string, baseDir: string, vfs: Vfs, warnings: string[]): string {
  const re = /\\(input|include)\s*\{([^{}]+)\}/g;
  let out = text;
  let from = 0;
  for (let count = 0; count < 100; count++) {
    re.lastIndex = from;
    const m = re.exec(maskComments(out));
    if (!m) break;
    const name = m[2].trim();
    const file = vfs.find(path.posix.join(baseDir, name)) ?? vfs.find(path.posix.join(baseDir, name + '.tex'));
    if (!file) {
      if (!/\.(sty|cls)$/.test(name)) warnings.push(`\\${m[1]}{${name}}: file not found in the upload; kept as is.`);
      from = m.index + m[0].length;
      continue;
    }
    const inner = vfs.text(file).replace(/\\endinput\b[\s\S]*$/, '');
    out = out.slice(0, m.index) + inner + '\n' + out.slice(m.index + m[0].length);
    from = m.index; // nested inputs are expanded too
  }
  return out;
}

interface ConvertResult {
  poster: Poster;
  /** asset name → upload path */
  assets: Map<string, string>;
  rawAssets: Set<string>;
  bib: string | null;
  bst: string | null;
  converted: number;
  raw: { id: string; label: string }[];
  /** The base poster's header artwork, when this poster uses it (copied from the template). */
  artwork: string | null;
}

/**
 * Pure conversion of the uploaded files (no disk access). What the .tex does not set comes from the base
 * poster (the default template): its theme, page size and, for a page of the same shape without a
 * background of its own, its header artwork.
 */
export function convertProject(vfs: Vfs, mainPath: string, warnings: string[], base: Poster): ConvertResult {
  const mainDir = dirOf(mainPath);
  const text = expandInputs(vfs.text(mainPath), mainDir, vfs, warnings);
  const masked = maskComments(text);
  const begin = /\\begin\s*\{document\}/.exec(masked);
  if (!begin) throw new HttpError(400, `${mainPath} has no \\begin{document}.`);
  const endRe = /\\end\s*\{document\}/g;
  let endIdx = text.length;
  for (let m = endRe.exec(masked); m; m = endRe.exec(masked)) endIdx = m.index + m[0].length;
  const preambleSrc = text.slice(0, begin.index);
  const bodySrc = text.slice(begin.index, endIdx);

  // ---- preamble + theme
  const findSty = (n: string) => vfs.find(path.posix.join(mainDir, n + '.sty')) ?? vfs.find(n + '.sty');
  const info = analyzePreamble(preambleSrc, (n) => {
    const p = findSty(n);
    return p ? vfs.text(p) : null;
  });
  warnings.push(...info.warnings);
  const styPaths = [...new Set(info.themeSty.map(findSty).filter((p): p is string => !!p))];
  const colors = new ColorTable();
  const themeInfo = analyzeTheme(
    [...styPaths.map((p) => ({ text: vfs.text(p), dir: dirOf(p), isSty: true })), { text: preambleSrc, dir: mainDir, isSty: false }],
    colors,
  );
  const size = info.posterSize ?? { ...base.theme.size };
  if (!info.posterSize) warnings.push(`No beamerposter size found; using ${size.widthCm} × ${size.heightCm} cm.`);

  // ---- assets
  const graphicsDirs = [mainDir, ...info.graphicsPaths.map((g) => path.posix.join(mainDir, g))];
  const assets = new Map<string, string>();
  const byPath = new Map<string, string>();
  const rawAssets = new Set<string>();
  const register = (file: string, extraDirs: string[] = []): string | null => {
    const hit = vfs.findGraphic(file, [...extraDirs, ...graphicsDirs]);
    if (!hit) return null;
    const known = byPath.get(hit);
    if (known) return known;
    let asset = safeFileName(path.posix.basename(hit));
    const ext = path.extname(asset);
    const stem = asset.slice(0, asset.length - ext.length);
    for (let k = 2; assets.has(asset) || assets.has(epsPdfName(asset)); k++) asset = `${stem}-${k}${ext}`;
    assets.set(asset, hit);
    byPath.set(hit, asset);
    if (/\.eps$/i.test(hit)) {
      const sibling = vfs.find(hit.replace(/\.eps$/i, '') + '-eps-converted-to.pdf');
      if (sibling) assets.set(epsPdfName(asset), sibling);
    }
    return asset;
  };
  const rewriteRaw = (latex: string) =>
    latex.replace(/(\\includegraphics\s*\*?\s*(?:\[[^\]]*\]\s*)*)\{([^{}]*)\}/g, (m, pre: string, file: string) => {
      const a = register(file);
      if (!a) return m;
      rawAssets.add(a);
      return `${pre}{${latexFileName(a)}}`;
    });

  // ---- parse + convert the body
  const macros: Record<string, { signature: string }> = {};
  for (const [k, v] of Object.entries({ ...PARSER_MACROS, ...info.macroSigs })) macros[k] = { signature: v };
  const environments: Record<string, { signature: string }> = {};
  for (const [k, v] of Object.entries({ ...PARSER_ENVS, ...info.envSigs })) environments[k] = { signature: v };
  const parser = getParser({ macros, environments });
  const parse = (s: string) => ((parser.parse(s) as unknown as LNode).content ?? []) as LNode[];

  const stats = new Stats();
  const env: BodyEnv = {
    parse,
    colors,
    textMacros: info.textMacros,
    scale: size.scale,
    posterWidthCm: size.widthCm,
    image: (f) => register(f),
    rewriteRaw,
  };
  const bodyConv = new BodyConverter(env, bodySrc, stats);
  const root = parse(bodySrc);
  const doc = root.find((n) => n.type === 'environment' && envName(n) === 'document');
  const columns = bodyConv.convertDocument((doc?.content ?? root) as LNode[]);

  // ---- header
  const meta = (src: string | undefined) => (src === undefined ? null : { conv: new BodyConverter(env, src, stats), nodes: parse(src) });
  const t = meta(info.title);
  let title = t ? t.conv.plain(t.nodes) : 'Imported poster';
  const sub = meta(info.subtitle);
  if (sub) title += '\n' + sub.conv.plain(sub.nodes);
  const a = meta(info.author);
  const authors = a ? a.conv.authors(a.nodes) : { authors: [], suffix: '' };
  const ins = meta(info.institute);
  const institute = ins ? ins.conv.institute(ins.nodes) : { affiliations: [] as string[] };
  const sa = meta(info.shortAuthor);
  const shortAuthor = sa ? sa.conv.plain(sa.nodes) : '';

  // ---- theme
  const theme = buildTheme(base.theme, info, themeInfo, size, columns, stats.onlyTextWidth, institute.size);
  if (themeInfo.background?.kind === 'image') {
    const asset = register(themeInfo.background.file, [themeInfo.background.dir]);
    if (asset) theme.background = { type: 'image', color: '#ffffff', asset };
    else warnings.push(`Background image ${themeInfo.background.file} not found in the upload.`);
  } else if (themeInfo.background?.kind === 'solid') theme.background = { type: 'solid', color: themeInfo.background.color, asset: '' };
  const artwork = themeInfo.background ? null : baseArtwork(base, theme, title, assets);
  // The artwork's bar holds the contact line: without one the columns would start on the bar.
  const contact = themeInfo.contact ?? (artwork ? blankPoster().meta.contact : '');
  if (artwork)
    warnings.push(
      `The header artwork comes from the default template; check that the contact line sits on its bar (Theme tab: "Space above contact line")${themeInfo.contact ? '' : ' and replace its placeholder text (Poster info)'}.`,
    );
  // The default (white) contact colour is meant for header artwork; without it the line would be invisible.
  if (theme.background.type !== 'image') theme.colors.contact = theme.colors.primary;

  const footer = (part: string | undefined) => (part === 'title' ? '' : part === 'author' ? shortAuthor : (part ?? ''));
  const cites = stats.citeCounts;
  const citeCommand = (['citep', 'citet', 'cite'] as const).reduce((best, c) => ((cites[c] ?? 0) > (cites[best] ?? 0) ? c : best), 'citep' as 'citep' | 'citet' | 'cite');
  const otherCites = (['citep', 'citet', 'cite'] as const).filter((c) => c !== citeCommand && cites[c]);
  if (otherCites.length) warnings.push(`Citations made with ${otherCites.map((c) => '\\' + c).join(', ')} now use \\${citeCommand} (one citation style per poster).`);

  const poster: Poster = {
    schemaVersion: SCHEMA_VERSION,
    meta: {
      title,
      authors: authors.authors.map((x) => ({ id: newId('a'), ...x })),
      authorsSuffix: authors.suffix,
      affiliations: institute.affiliations,
      contact,
      footerLeft: themeInfo.footer ? footer(themeInfo.footer.left) : '',
      footerRight: themeInfo.footer ? footer(themeInfo.footer.right) : shortAuthor,
      logos: defaultLogos(),
    },
    theme,
    latex: {
      macros: info.macros.join('\n'),
      extraPreamble: info.extra.join('\n'),
      bibStyle: info.bibStyle || 'plainnat',
      citeCommand,
      trusted: false,
    },
    columns,
  };
  addStyDefinitions(poster, themeInfo);

  // ---- bibliography files
  let bib: string | null = null;
  for (const n of stats.bibNames) {
    bib = vfs.find(path.posix.join(mainDir, /\.bib$/i.test(n) ? n : n + '.bib')) ?? vfs.find(/\.bib$/i.test(n) ? n : n + '.bib');
    if (bib) break;
  }
  if (stats.bibNames.length && !bib) warnings.push(`Bibliography file ${stats.bibNames[0]}.bib not found in the upload.`);
  const bst = info.bibStyle ? (vfs.find(path.posix.join(mainDir, info.bibStyle + '.bst')) ?? vfs.find(info.bibStyle + '.bst')) : null;

  // ---- report
  let converted = 0;
  const raw: { id: string; label: string }[] = [];
  walkElements(poster, (el) => {
    if (el.type === 'raw') raw.push({ id: el.id, label: el.note || el.latex.split('\n')[0].slice(0, 60) });
    else converted++;
    walkRich(elementRich(el), (n) => {
      if (n.type === 'rawInline') raw.push({ id: el.id, label: `Inline LaTeX: ${String(n.attrs?.latex ?? '').replace(/\s+/g, ' ').slice(0, 60)}` });
    });
  });
  warnings.push(...stats.warnings);
  if (stats.tweaks) warnings.push(`Removed ${stats.tweaks} manual spacing tweaks (\\vspace, \\hspace, \\itemsep…); spacing now comes from the theme settings.`);
  if (info.styleSettings) warnings.push(`${info.styleSettings} beamer appearance settings were replaced by the Poster Studio theme (kept commented out in the extra preamble).`);
  if (raw.length) warnings.push(`${raw.length} part(s) were kept as raw LaTeX; they are only compiled after you trust this poster.`);

  return { poster, assets, rawAssets, bib, bst, converted, raw, artwork };
}

/**
 * Give a poster without a background of its own the base poster's header artwork, with the base's header
 * spacing, when the page has the same shape (the artwork would be stretched otherwise) and the contact line
 * can be put on the artwork's bar. Returns the artwork's asset name, or null.
 */
function baseArtwork(base: Poster, theme: Theme, title: string, assets: Map<string, string>): string | null {
  const bg = base.theme.background;
  const ratio = (s: Theme['size']) => s.widthCm / s.heightCm;
  if (theme.background.type !== 'none' || bg.type !== 'image' || !bg.asset || assets.has(bg.asset)) return null;
  if (Math.abs(ratio(theme.size) / ratio(base.theme.size) - 1) > 0.01) return null;
  const { headerTopCm, titleGapCm, headerBottomCm } = base.theme.spacing;
  const spacing = { ...theme.spacing, headerTopCm, titleGapCm, headerBottomCm };
  const contactGapCm = contactGapOnBar(base.theme, base.meta.title, { ...theme, spacing }, title);
  if (contactGapCm < 0) return null; // the header is too tall for the artwork's white strip
  theme.spacing = { ...spacing, contactGapCm };
  theme.background = structuredClone(bg);
  return bg.asset;
}

function buildTheme(
  base: Theme,
  info: PreambleInfo,
  th: ThemeInfo,
  size: Theme['size'],
  columns: Poster['columns'],
  onlyTextWidth: boolean,
  institutionSize?: Theme['institutionSize'],
): Theme {
  const theme: Theme = structuredClone(base);
  theme.background = { type: 'none', color: '#ffffff', asset: '' };
  theme.size = { ...size };
  theme.colors = { ...theme.colors, ...th.colors };
  theme.font = info.font;
  if (th.titleSizePt) theme.titleSizePt = th.titleSizePt;
  if (th.authorSize) theme.authorSize = th.authorSize;
  theme.institutionSize = institutionSize ?? th.institutionSize ?? theme.institutionSize;
  if (th.blockTitleSize) theme.blockTitleSize = th.blockTitleSize;
  if (th.rounded !== undefined) theme.block.rounded = th.rounded;
  if (th.footer) theme.footer.show = th.footer.show;
  theme.spacing = { ...IMPORT_SPACING };

  // Column widths: normalise to 1; leftover width in the original becomes the column gap.
  // beamer puts \hfill on both sides of every column unless [onlytextwidth] is given.
  const sum = columns.reduce((s, c) => s + c.width, 0);
  if (columns.length > 1 && sum > 0 && sum < 1) {
    const gap = ((1 - sum) * (size.widthCm - 2)) / (onlyTextWidth ? columns.length - 1 : columns.length);
    theme.spacing.columnSepCm = Math.round(Math.min(4, Math.max(0.5, gap)) * 10) / 10;
  }
  for (const c of columns) c.width = Math.round((c.width / (sum || 1)) * 1000) / 1000;
  return theme;
}

/** Bring in macro / colour definitions from local .sty files that raw LaTeX still uses. */
function addStyDefinitions(poster: Poster, th: ThemeInfo) {
  const rawTexts: string[] = [];
  walkElements(poster, (el) => {
    if (el.type === 'raw') rawTexts.push(el.latex);
    walkRich(elementRich(el), (n) => n.type === 'rawInline' && rawTexts.push(String(n.attrs?.latex ?? '')));
  });
  const used = (name: string, isColor: boolean) => {
    const hay = [poster.latex.macros, poster.latex.extraPreamble, ...rawTexts].join('\n');
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(isColor ? `(^|[^A-Za-z@])${esc}([^A-Za-z@]|$)` : `\\\\${esc}(?![A-Za-z@])|\\{${esc}\\}`).test(hay);
  };
  const added = new Set<string>();
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const d of th.styDefs) {
      if (added.has(d.name) || !used(d.name, d.isColor)) continue;
      added.add(d.name);
      changed = true;
      if (d.isColor) {
        const role = (Object.keys(THEME_COLOR_NAMES) as (keyof Theme['colors'])[]).find((k) => poster.theme.colors[k] === d.hex);
        poster.latex.extraPreamble += `\n${role ? `\\colorlet{${d.name}}{${THEME_COLOR_NAMES[role]}}` : d.text}`;
      } else poster.latex.macros += `\n${d.name.includes('@') ? `\\makeatletter\n${d.text}\n\\makeatother` : d.text}`;
    }
    if (!changed) break;
  }
  poster.latex.macros = poster.latex.macros.trim();
  poster.latex.extraPreamble = poster.latex.extraPreamble.trim();
}
