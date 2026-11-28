/**
 * Regenerate the built-in templates in templates/: npx tsx server/scripts/build-templates.ts [id...]
 *
 * Each template is a complete starter poster (abstract, sections, figures, equation, side-by-side
 * figures, conclusions, references, logo placeholders). The script writes poster.json, refs.bib,
 * template.json and the artwork (server/scripts/template_art.py: Pillow + NumPy), compiles the poster,
 * scales its figures until every column is about full, and renders thumb.png (pdflatex, pdftoppm).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  PT_CM,
  beamerFontSize,
  contactBaselineCm,
  blankPoster,
  captionDoc,
  headerLayout,
  newBlock,
  newElement,
  newId,
  type Block,
  type Element,
  type Poster,
  type RichNode,
  type SizeName,
  type Theme,
} from '@ps/shared';

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.resolve(here, '../../templates');
const ART = path.join(here, 'template_art.py');
// natural / available column height after fitting ("distribute" spreads the rest); the Layout panel
// (web/src/lib/health.ts) reports free space above 5 %
const TARGET_FILL = 0.975;
const FIGURE_DPI = 160; // the Layout panel reports images below 120 dpi
const PT_PER_CM = 1 / PT_CM;

type Style = 'neutral' | 'agu26';
interface Spec {
  id: string;
  name: string;
  description: string;
  widthCm: number;
  heightCm: number;
  scale: number;
  titleSizePt: number;
  columns: 2 | 3;
  columnSepCm: number;
  style: Style;
  /** Keep every text at least 24 pt and section titles at least 36 pt (AGU's poster guidelines). */
  aguFonts?: boolean;
}

const SPECS: Spec[] = [
  {
    id: 'a0-landscape',
    name: 'A0 landscape',
    description: '118.9 × 84.1 cm, 3 columns. The standard print shop size; fits an EGU board (197.8 × 118.3 cm, landscape).',
    widthCm: 118.9,
    heightCm: 84.1,
    scale: 1.1,
    titleSizePt: 60,
    columns: 3,
    columnSepCm: 1.2,
    style: 'neutral',
  },
  {
    id: 'a0-portrait',
    name: 'A0 portrait',
    description: '84.1 × 118.9 cm, 2 columns. The classic upright poster.',
    widthCm: 84.1,
    heightCm: 118.9,
    scale: 1.05,
    titleSizePt: 52,
    columns: 2,
    columnSepCm: 1.2,
    style: 'neutral',
  },
  {
    // EGU26 print service (XEST, https://xest.info/egu/): at most 160 × 91 cm, landscape, one side 91 cm.
    id: 'egu-160x91',
    name: 'EGU print service (160 × 91 cm)',
    description:
      'The largest poster the EGU General Assembly print service makes: 160 × 91 cm, landscape, about 16:9. 3 columns. Fits the EGU board (197.8 × 118.3 cm).',
    widthCm: 160,
    heightCm: 91,
    scale: 1.35,
    titleSizePt: 76,
    columns: 3,
    columnSepCm: 1.6,
    style: 'neutral',
  },
  {
    id: 'egu-board',
    name: 'EGU board (190 × 110 cm)',
    description:
      'Nearly fills an EGU board (197.8 × 118.3 cm, landscape). Print it yourself on a 44 in (112 cm) or wider roll: the EGU print service makes at most 160 × 91 cm. 3 columns.',
    widthCm: 190,
    heightCm: 110,
    scale: 1.6,
    titleSizePt: 92,
    columns: 3,
    columnSepCm: 2,
    style: 'neutral',
  },
  {
    // AGU26 (https://www.agu.org/annual-meeting/Present?tab=posters): at most 44 × 44 in, sans-serif,
    // at least 24 pt text and captions, 36 pt headers. 108.56 cm + 2 × 1.6 cm margin = 44 in.
    id: 'square-44in',
    name: 'Square 44 × 44 in (AGU)',
    description: '108.56 cm square, 3 columns. Download the print PDF with the 1.6 cm margin: 44 × 44 in, the AGU maximum.',
    widthCm: 108.56,
    heightCm: 108.56,
    scale: 1.16,
    titleSizePt: 66,
    columns: 3,
    columnSepCm: 1.2,
    style: 'neutral',
    aguFonts: true,
  },
  {
    id: 'agu26-style',
    name: 'AGU26 style (44 × 44 in)',
    description: 'In the colours of the AGU26 meeting slides. Download the print PDF with the 1.6 cm margin: 44 × 44 in, the AGU maximum.',
    widthCm: 108.56,
    heightCm: 108.56,
    scale: 1.16,
    titleSizePt: 66,
    columns: 3,
    columnSepCm: 1.2,
    style: 'agu26',
    aguFonts: true,
  },
];

// ---- content
const t = (text: string, marks?: RichNode['marks']): RichNode => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const bold = (text: string) => t(text, [{ type: 'bold' }]);
const para = (...content: RichNode[]): RichNode => ({ type: 'paragraph', content });
const bullets = (...items: RichNode[][]): RichNode => ({ type: 'bulletList', content: items.map((it) => ({ type: 'listItem', content: [para(...it)] })) });
const text = (...nodes: RichNode[]): Element => newElement('text', { doc: { type: 'doc', content: nodes } } as Partial<Element>);
const cite = (...keys: string[]): RichNode => ({ type: 'citation', attrs: { keys } });
const math = (latex: string): RichNode => ({ type: 'inlineMath', attrs: { latex } });
const figure = (asset: string, widthPct: number, caption: string): Element =>
  newElement('image', { asset, widthPct, caption: captionDoc(caption) } as Partial<Element>);
const sideBySide = (...figs: Element[]): Element =>
  newElement('split', { columns: figs.map((f) => ({ id: newId('c'), ratio: 1 / figs.length, content: [f] })) } as Partial<Element>);

/** Columns at least twice as tall as wide (A0, square and portrait pages) get more figures. */
const isTall = (s: Spec) => s.heightCm / (s.widthCm / s.columns) >= 2;
const figureAspect = (s: Spec) => (isTall(s) ? 0.8 : 0.75); // height / width of the placeholder figures

function blocks(tall: boolean, smallPrint: SizeName) {
  const abstract = newBlock('Abstract', [
    text(
      para(
        t('Start with one or two sentences of context, then the question this work answers. Say what you did (data, instruments, method or model) and give the main result with a number and its uncertainty. End with what it means and what comes next. '),
        t('Use the abstract you submitted, or a shorter version of it: many visitors read only this box and the conclusions.'),
      ),
    ),
  ]);
  abstract.variant = 'highlight';
  const intro = newBlock('Introduction', [
    text(
      bullets(
        [bold('Context:'), t(' what the problem is and why it matters, in one or two lines.')],
        [t('What is known, and the gap this work fills '), cite('example2024'), t('.')],
        [bold('Question:'), t(' the question or hypothesis this poster answers.')],
      ),
    ),
    ...(tall ? [figure('figure_map.png', 80, 'Context: a map, a sketch of the set-up or a photo of the instrument.')] : []),
  ]);
  const methods = newBlock('Data and methods', [
    text(
      bullets(
        [t('The data, instruments or model, in a few short bullets '), cite('sample2020'), t('.')],
        [t('Equations are typed visually: double-click one to edit it, or write inline math such as '), math('E = mc^2'), t('.')],
      ),
    ),
    newElement('equation', { latex: 'y = \\beta_0 + \\beta_1 x + \\varepsilon', numbered: true } as Partial<Element>),
    figure('figure_plot.png', 80, 'Method overview. Captions are numbered automatically and may contain math and citations.'),
  ]);
  const results = newBlock('Results', [
    figure('figure_map.png', 90, 'Main result. To use your own plot, select the figure and click Update image file in place: every use of the file updates.'),
    text(
      bullets(
        [bold('Finding 1:'), t(' state it with a number and its uncertainty.')],
        [bold('Finding 2:'), t(' point to the figure and say what to look at.')],
      ),
    ),
    ...(tall ? [figure('figure_plot.png', 80, 'A second view of the main result, e.g. a time series or a profile.')] : []),
  ]);
  const more = newBlock('More results', [
    sideBySide(figure('figure_bars.png', 100, 'Comparison between groups.'), figure('figure_plot.png', 100, 'Time series for three cases.')),
    text(
      bullets(
        [bold('Finding 3:'), t(' a result that supports or qualifies the first two.')],
        [t('Drop an image on the left or right edge of another item to place them side by side.')],
      ),
    ),
  ]);
  const discussion = newBlock('Discussion', [
    text(
      bullets(
        [t('Interpret the results and compare them with earlier work '), cite('example2024'), t('.')],
        [t('Name the limitations, and what would change the conclusion.')],
        [t('Say how the result compares with models or theory.')],
      ),
    ),
    figure('figure_bars.png', 70, 'A supporting figure, e.g. a comparison with a model or earlier observations.'),
  ]);
  const outlook = newBlock('Outlook and open questions', [
    text(
      bullets(
        [bold('Next steps:'), t(' the measurements, model runs or analyses planned next.')],
        [bold('Open question:'), t(' what you would like to discuss with visitors.')],
      ),
    ),
    ...(tall ? [figure('figure_plot.png', 70, 'Planned work or an open question, e.g. a forecast or a proposed experiment.')] : []),
  ]);
  const conclusions = newBlock('Conclusions', [
    text(
      bullets(
        [bold('Take-away 1:'), t(' the one sentence people should remember.')],
        [bold('Take-away 2:'), t(' what it means for the field.')],
        [bold('Next:'), t(' what comes next, and how to get in touch.')],
      ),
    ),
  ]);
  conclusions.variant = 'highlight';
  const refs = newBlock('References and acknowledgements', [
    { ...newElement('references'), size: smallPrint } as Element,
    { ...text(para(t('Funding agencies, collaborators and facilities.'))), size: smallPrint } as Element,
  ]);
  return { abstract, intro, methods, results, more, discussion, outlook, conclusions, refs };
}

const refsBib = `% Example entries: replace them with your own (References tab, or edit this file).
@article{example2024,
  author  = {Author, Alice and Writer, Bob},
  title   = {An example article, to show how citations look},
  journal = {Journal of Examples},
  volume  = {1},
  pages   = {1--10},
  year    = {2024}
}

@book{sample2020,
  author    = {Doe, Jane},
  title     = {A Sample Book},
  publisher = {Example Press},
  year      = {2020}
}
`;

// ---- theme
const AGU26_COLORS: Theme['colors'] = {
  primary: '#1d3d48', // title, bullets: the slides' dark teal
  secondary: '#582f8c', // section bars, footer: the slides' purple
  blockTitleText: '#ffffff',
  blockBody: '#ffffff',
  highlightBody: '#e8f3fa',
  alertTitle: '#ef5757',
  text: '#1a1a1a',
  authors: '#1d3d48',
  contact: '#ffffff', // on the dark bar of the header band
};

/** Baseline of the contact line below the page top, its font size, and the header's end below it. */
function contactLine(theme: Theme, title: string) {
  const h = headerLayout(theme, true);
  return { y: contactBaselineCm(theme, title), sizeCm: h.lines.find((l) => l.key === 'contact')!.sizePt * PT_CM, endDepthCm: h.endDepthCm };
}

/** The smallest text (captions and references at \small) and the section titles, in pt. */
function fontNote(th: Theme) {
  const pt = (n: SizeName) => Math.floor(beamerFontSize(th, n).sizePt);
  return ` Text ${pt(th.bodySize)} pt, captions and references ${pt('small')} pt, section titles ${pt(th.blockTitleSize)} pt (AGU minimums: 24 and 36 pt).`;
}

function buildPoster(s: Spec): Poster {
  const p = blankPoster();
  const b = blocks(isTall(s), s.aguFonts ? 'small' : 'footnotesize');
  p.meta.title = 'Your poster title goes here,\nkeep it to two lines';
  p.meta.authors = [
    { id: newId('a'), name: 'First Author', affiliations: [1], presenting: true },
    { id: newId('a'), name: 'Second Author', affiliations: [1, 2], presenting: false },
    { id: newId('a'), name: 'Third Author', affiliations: [2], presenting: false },
  ];
  p.meta.authorsSuffix = '';
  p.meta.affiliations = ['Department, University, City, Country', 'Institute, Organisation, City, Country'];
  p.meta.contact = 'Conference, City · Date and time · Poster ID · Contact: first.author@example.org';
  p.meta.footerLeft = 'Conference · Session · Poster ID';
  p.meta.footerRight = 'F. Author et al.';

  const theme = structuredClone(DEFAULT_THEME);
  theme.size = { widthCm: s.widthCm, heightCm: s.heightCm, scale: s.scale };
  theme.titleSizePt = s.titleSizePt;
  theme.figureNumbers = true;
  theme.spacing = { ...theme.spacing, titleGapCm: 0.5, contactGapCm: 0.5, headerBottomCm: 1.0, columnSepCm: s.columnSepCm, blockGap: 0.6, elementGap: 0.4, figureGap: 0.45 };
  if (s.style === 'neutral') {
    theme.colors = { ...structuredClone(THEME_PRESETS.find((x) => x.id === 'ocean')!.colors) };
    theme.colors.contact = theme.colors.primary;
  } else {
    theme.colors = { ...AGU26_COLORS };
    theme.spacing.contactGapCm = 0.7;
    // columns start a little below the colour stripe under the contact bar (see band() below)
    const c = contactLine(theme, p.meta.title);
    theme.spacing.headerBottomCm = Math.round((BAND.barBelow * c.sizeCm + BAND.stripeCm + 0.9 - c.endDepthCm) * 100) / 100;
  }
  p.theme = theme;

  const logoCm = Math.round(2.6 * s.titleSizePt * PT_CM * 10) / 10;
  const logo = () => ({ id: newId('l'), asset: 'logo_placeholder.png', heightCm: logoCm });
  p.meta.logos = { left: [logo()], right: s.style === 'neutral' ? [logo()] : [], topCm: 1.0, marginCm: 1.5, gapCm: 0.6 };

  const cols =
    s.columns === 3
      ? [[b.abstract, b.intro, b.methods], [b.results, b.more], [b.discussion, b.outlook, b.conclusions, b.refs]]
      : [[b.abstract, b.intro, b.methods, b.results], [b.more, b.discussion, b.outlook, b.conclusions, b.refs]];
  p.columns = cols.map((blks) => ({ id: newId('col'), width: 1 / cols.length, blocks: blks as Block[] }));
  return p;
}

// ---- AGU26 header band: white, rings on the right, a dark bar behind the contact line, a colour stripe
const BAND = { barAbove: 1.05, barBelow: 0.55, stripeCm: 0.35, px: 6000 };

function bandArtwork(p: Poster, dir: string): string {
  const th = p.theme;
  const c = contactLine(th, p.meta.title);
  const top = c.y - BAND.barAbove * c.sizeCm;
  const bottom = c.y + BAND.barBelow * c.sizeCm;
  const pxPerCm = BAND.px / th.size.widthCm;
  const name = 'header_band.png';
  run('python3', [ART, 'band', path.join(dir, name), String(BAND.px), String(Math.round((bottom + BAND.stripeCm) * pxPerCm)), String(Math.round(top * pxPerCm)), String(Math.round(bottom * pxPerCm))]);
  return name;
}

function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
}

// ---- compile and fit
process.env.POSTER_PROJECTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-templates-'));
const { createProject } = await import('../src/projects.js');
const { events, requestCompile, pdfPath } = await import('../src/compile/compile.js');
type Status = Awaited<ReturnType<typeof import('../src/compile/compile.js').getStatus>>;

function compile(slug: string): Promise<Status> {
  return new Promise((resolve) => {
    const on = (s: string, st: Status) => {
      if (s !== slug || (st.state !== 'done' && st.state !== 'failed')) return;
      events.off('status', on);
      resolve(st);
    };
    events.on('status', on);
    requestCompile(slug, 'draft', 'cli');
  });
}

/** Scale each column's own figures (not those side by side) so the column is about TARGET_FILL full. */
/** Width of one of n equal columns (serialize.ts: the text width is the page less 2 cm). */
function columnWidthCm(s: Spec) {
  const textW = s.widthCm - 2;
  return (textW - s.columnSepCm * (s.columns - 1)) / s.columns;
}

function fit(p: Poster, st: Status, s: Spec): boolean {
  const colW = columnWidthCm(s);
  const aspect = figureAspect(s);
  let changed = false;
  p.columns.forEach((col, i) => {
    const m = st.columns.find((c) => c.column === i + 1);
    if (!m) return;
    const figs = col.blocks.flatMap((b) => b.content).filter((e): e is Extract<Element, { type: 'image' }> => e.type === 'image');
    const imgCm = figs.reduce((a, f) => a + (f.widthPct / 100) * colW * aspect, 0);
    const deltaCm = (TARGET_FILL * m.availablePt - m.naturalPt) / PT_PER_CM;
    if (!imgCm || Math.abs(deltaCm) < 0.01 * m.availablePt / PT_PER_CM) return;
    const f = 1 + deltaCm / imgCm;
    for (const fig of figs) {
      const w = Math.round(Math.max(35, Math.min(100, fig.widthPct * f)));
      if (w !== fig.widthPct) (fig.widthPct = w), (changed = true);
    }
  });
  return changed;
}

const only = process.argv.slice(2);

for (const s of SPECS.filter((x) => !only.length || only.includes(x.id))) {
  const dir = path.join(TEMPLATES, s.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  const figurePx = Math.ceil((columnWidthCm(s) * FIGURE_DPI) / 2.54 / 100) * 100;
  run('python3', [ART, 'figures', path.join(dir, 'assets'), String(figureAspect(s)), String(figurePx)]);
  const poster = buildPoster(s);
  if (s.style === 'agu26') poster.theme.background = { type: 'image', color: '#ffffff', asset: bandArtwork(poster, path.join(dir, 'assets')) };
  fs.writeFileSync(path.join(dir, 'refs.bib'), refsBib);
  const description = s.description + (s.aguFonts ? fontNote(poster.theme) : '');
  fs.writeFileSync(path.join(dir, 'template.json'), JSON.stringify({ name: s.name, description }, null, 2) + '\n');

  for (let round = 1; ; round++) {
    fs.writeFileSync(path.join(dir, 'poster.json'), JSON.stringify(poster, null, 1));
    const slug = await createProject(`${s.id}-${round}`, s.id);
    const st = await compile(slug);
    if (st.state !== 'done') throw new Error(`${s.id}: ${st.diagnostics.map((d) => d.message).join('; ')}`);
    console.log(`${s.id} round ${round}: fill ${st.columns.map((c) => (c.naturalPt / c.availablePt).toFixed(2)).join(' ')}`);
    if (round === 5 || !fit(poster, st, s)) {
      for (const d of st.diagnostics) console.log(`  [${d.severity}] ${d.message}`);
      run('pdftoppm', ['-png', '-singlefile', '-scale-to', '700', pdfPath(slug, 'draft'), path.join(dir, 'thumb')]);
      break;
    }
  }
}
fs.rmSync(process.env.POSTER_PROJECTS_DIR, { recursive: true, force: true });
