import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { beamerFontSize, BLOCK_TITLE_PAD, blockTextInsetCm, BOTTOM_SKIP_CM, figureNumbers, firstBlockSkipCm, FOOTLINE_EXTRA_CM, headerLayout, headerSideFrac, PT_CM, type Block, type Column, type HeaderLine, type Poster } from '@ps/shared';
import { useUI } from '../../store/ui';
import { useDoc } from '../../store/doc';
import { ElementView } from './ElementView';
import { PosterContext, type PosterCtx } from './context';
import { renderMath, posterVars, katexMacros, equationNumbers, columnWidthsPct, HMARGIN_CM, PX_PER_CM } from '../../lib/poster';
import { urls } from '../../api';
import { setBlockProp } from '../../lib/actions';
import { usePendingEdit } from '../../lib/pendingEdits';

/** Inline text with $math$ segments (titles, footer). */
function MathText({ text, macros, macroKey }: { text: string; macros: Record<string, string>; macroKey: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((s, i) =>
        s.startsWith('$') && s.endsWith('$') && s.length > 2 ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderMath(s.slice(1, -1), false, macros, macroKey) }} />
        ) : (
          <span key={i}>{s}</span>
        ),
      )}
    </>
  );
}

export function PosterView({ poster, slug, interactive }: { poster: Poster; slug: string; interactive: boolean }) {
  const assets = useUI((s) => s.assets);
  const assetsVersion = useUI((s) => s.assetsVersion);
  const bib = useUI((s) => s.bib);
  const macroKey = poster.latex.macros;
  const ctx: PosterCtx = useMemo(
    () => ({
      slug,
      macros: katexMacros(poster.latex.macros),
      macroKey,
      eqNumbers: equationNumbers(poster),
      figNumbers: poster.theme.figureNumbers
        ? figureNumbers(poster, Object.fromEntries(assets.map((a) => [a.name, { width: a.width, height: a.height }])))
        : null,
      bib: new Map(bib.map((b) => [b.key, b])),
      citeCommand: poster.latex.citeCommand,
      assets: new Map(assets.map((a) => [a.name, a])),
      assetsVersion,
      interactive,
    }),
    [slug, macroKey, poster, bib, assets, assetsVersion, interactive],
  );
  const t = poster.theme;
  const widths = columnWidthsPct(poster);
  const colsRef = useRef<HTMLDivElement>(null);

  // Measure natural column heights for the Layout health panel.
  useLayoutEffect(() => {
    if (!interactive || !colsRef.current) return;
    const measure = () => {
      const cols = colsRef.current;
      if (!cols) return;
      const avail = cols.clientHeight / PX_PER_CM;
      const health = [...cols.querySelectorAll<HTMLElement>(':scope > [data-column-id]')].map((c, i) => {
        const inner = c.querySelector<HTMLElement>(':scope > [data-col-inner]')!;
        const kids = [...inner.children] as HTMLElement[];
        const gap = parseFloat(getComputedStyle(inner).rowGap) || 0;
        const natural = kids.reduce((a, k) => a + k.offsetHeight, 0) + gap * Math.max(0, kids.length - 1);
        return { index: i, id: c.dataset.columnId!, naturalCm: natural / PX_PER_CM, availableCm: avail };
      });
      const prev = useUI.getState().health;
      if (JSON.stringify(prev) !== JSON.stringify(health)) useUI.getState().set({ health });
    };
    measure();
    const ro = new ResizeObserver(measure);
    colsRef.current.querySelectorAll('[data-col-inner] > *').forEach((n) => ro.observe(n));
    ro.observe(colsRef.current);
    return () => ro.disconnect();
  }, [poster, interactive, assets]);

  const deselect = (e: MouseEvent) => {
    if (!interactive) return;
    if (e.target === e.currentTarget || (e.target as HTMLElement).closest('[data-poster-bg]')) useUI.getState().select(null);
  };

  return (
    <PosterContext.Provider value={ctx}>
      <div
        className="poster"
        style={{
          ...posterVars(poster),
          width: `${t.size.widthCm}cm`,
          height: `${t.size.heightCm}cm`,
          background: t.background.type === 'solid' ? t.background.color : 'white',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={deselect}
        onMouseLeave={() => interactive && useUI.getState().setHover(null)}
      >
        {t.background.type === 'image' && t.background.asset && (
          <img className="ps-bg" data-poster-bg src={urls.preview(slug, t.background.asset, assetsVersion)} alt="" draggable={false} />
        )}
        <Header poster={poster} ctx={ctx} />
        <HeaderLogosView poster={poster} ctx={ctx} />
        <div style={{ height: `${t.spacing.headerBottomCm + firstBlockSkipCm(t)}cm`, flex: 'none' }} data-poster-bg />
        <div
          ref={colsRef}
          data-poster-bg
          style={{
            flex: '1 1 0',
            minHeight: 0,
            display: 'flex',
            gap: `${t.spacing.columnSepCm}cm`,
            padding: `0 ${HMARGIN_CM}cm`,
            position: 'relative',
          }}
        >
          {poster.columns.map((col, i) => (
            <ColumnView key={col.id} col={col} widthPct={widths[i]} poster={poster} sepCm={t.spacing.columnSepCm} n={poster.columns.length} />
          ))}
        </div>
        <div style={{ height: `${BOTTOM_SKIP_CM + FOOTLINE_EXTRA_CM}cm`, flex: 'none' }} data-poster-bg />
        {t.footer.show && (
          <div
            data-meta="footer"
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              useUI.getState().set({ rightTab: 'poster' });
            }}
            style={{
              flex: 'none',
              background: 'var(--ps-secondary)',
              color: 'white',
              fontSize: 'var(--fs-large)',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 2em',
              height: '2.6em',
              position: 'relative',
              cursor: interactive ? 'pointer' : undefined,
            }}
          >
            <span>
              <MathText text={poster.meta.footerLeft.trim() || poster.meta.title.replace(/\s*\n\s*/g, ' ')} macros={ctx.macros} macroKey={macroKey} />
            </span>
            <span>
              <MathText text={poster.meta.footerRight} macros={ctx.macros} macroKey={macroKey} />
            </span>
          </div>
        )}
      </div>
    </PosterContext.Provider>
  );
}

function assetDims(ctx: PosterCtx) {
  return Object.fromEntries([...ctx.assets].map(([k, a]) => [k, { width: a.width, height: a.height }]));
}

/** Logos in the top corners: fixed positions over the header, as in the PDF. Clicking one opens Poster info. */
function HeaderLogosView({ poster, ctx }: { poster: Poster; ctx: PosterCtx }) {
  const L = poster.meta.logos;
  if (!L || (!L.left.length && !L.right.length)) return null;
  const row = (logos: typeof L.left, side: 'left' | 'right') => {
    const shown = logos.filter((l) => l.asset);
    if (!shown.length) return null;
    return (
      <div
        style={{ position: 'absolute', top: `${L.topCm}cm`, [side]: `${L.marginCm}cm`, display: 'flex', gap: `${L.gapCm}cm`, alignItems: 'flex-start', zIndex: 3, cursor: ctx.interactive ? 'pointer' : undefined }}
        title={ctx.interactive ? 'Header logos: edit them in Poster info' : undefined}
        onClick={(e) => {
          if (!ctx.interactive) return;
          e.stopPropagation();
          useUI.getState().select(null);
          useUI.getState().set({ rightTab: 'poster', rightOpen: true });
        }}
      >
        {shown.map((l) => (
          <img key={l.id} src={urls.preview(ctx.slug, l.asset, ctx.assetsVersion)} alt="" draggable={false} style={{ height: `${l.heightCm}cm`, display: 'block' }} />
        ))}
      </div>
    );
  };
  return (
    <>
      {row(L.left, 'left')}
      {row(L.right, 'right')}
    </>
  );
}

function Header({ poster, ctx }: { poster: Poster; ctx: PosterCtx }) {
  const { meta, theme } = poster;
  const sidePct = headerSideFrac(theme, meta.logos, assetDims(ctx)) * 100;
  const open = (e: MouseEvent) => {
    if (!ctx.interactive) return;
    e.stopPropagation();
    useUI.getState().select(null);
    useUI.getState().set({ rightTab: 'poster' });
  };
  const n = meta.affiliations.length;
  const head = headerLayout(theme, meta.contact.trim() !== '');
  const content: Record<HeaderLine['key'], ReactNode> = {
    title: meta.title.split('\n').map((line, i) => (
      <span key={i}>
        {i > 0 && <br />}
        <MathText text={line} macros={ctx.macros} macroKey={ctx.macroKey} />
      </span>
    )),
    authors: (
      <>
        {meta.authors.map((a, i) => (
          <span key={a.id}>
            {i > 0 && ', '}
            {a.presenting ? <strong>{a.name}</strong> : a.name}
            {a.affiliations.length > 0 && <sup>{a.affiliations.join(',')}</sup>}
          </span>
        ))}
        {meta.authorsSuffix && ` ${meta.authorsSuffix}`}
      </>
    ),
    institute: meta.affiliations.map((a, i) => (
      <span key={i} style={{ marginLeft: i ? '1em' : 0 }}>
        {n > 1 ? `${i + 1}: ` : ''}
        {a}
      </span>
    )),
    contact: meta.contact,
  };
  const look: Record<HeaderLine['key'], CSSProperties> = {
    title: { color: 'var(--ps-primary)', fontWeight: 700 },
    authors: { color: 'var(--ps-authors)' },
    institute: { color: 'var(--ps-authors)', fontStyle: 'italic' },
    contact: { color: 'var(--ps-contact)', fontWeight: 700 },
  };
  // Baselines where the LaTeX headline puts them (shared/src/header.ts), whatever the browser font: each line
  // box is one \baselineskip tall with the baseline in its middle (font size 0 on the line's block, line height
  // 0 on its text), so the margins below are plain baseline distances.
  const leadCm = (l: HeaderLine) => l.leadPt * PT_CM;
  const last = head.lines.length - 1;
  return (
    <div
      data-meta="header"
      onClick={open}
      style={{ display: 'flow-root', position: 'relative', textAlign: 'center', padding: `0 ${sidePct}%`, flex: 'none', cursor: ctx.interactive ? 'pointer' : undefined }}
      title={ctx.interactive ? 'Click to edit title, authors and affiliations' : undefined}
    >
      {head.lines.map((l, i) => (
        <div
          key={l.key}
          style={{
            fontSize: 0,
            lineHeight: `${leadCm(l)}cm`,
            marginTop: `${i ? l.firstBaselineCm - (leadCm(l) + leadCm(head.lines[i - 1])) / 2 : head.columnTopCm + l.firstBaselineCm - leadCm(l) / 2}cm`,
            marginBottom: i === last ? `${head.endDepthCm - leadCm(l) / 2}cm` : undefined,
          }}
        >
          <span style={{ fontSize: `${l.sizePt}pt`, lineHeight: 0, ...look[l.key] }}>{content[l.key]}</span>
        </div>
      ))}
    </div>
  );
}

const ColumnView = memo(function ColumnView({ col, widthPct, poster, sepCm, n }: { col: Column; widthPct: number; poster: Poster; sepCm: number; n: number }) {
  const interactive = true;
  const t = poster.theme;
  const health = useUI((s) => s.health.find((h) => h.id === col.id));
  const overflowCm = health ? health.naturalCm - health.availableCm : 0;
  const selected = useUI((s) => s.selectedId === col.id);
  return (
    <div
      data-column-id={col.id}
      className="ps-node"
      data-selected={selected}
      style={{ width: `calc((100% - ${sepCm * (n - 1)}cm) * ${widthPct / 100})`, flex: 'none', position: 'relative', height: '100%' }}
    >
      <div className="ps-outline" />
      <div
        data-col-inner
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: t.columnBottoms === 'distribute' ? 'space-between' : 'flex-start',
          gap: `${t.spacing.blockGap * 0.9}em`,
          minHeight: '100%',
          fontSize: `var(--fs-${t.bodySize})`,
        }}
      >
        {col.blocks.map((b) => (
          <BlockView key={b.id} block={b} poster={poster} />
        ))}
        {!col.blocks.length && (
          <div style={{ border: '0.08cm dashed #a3a3a3', borderRadius: '0.3cm', padding: '2cm', color: '#737373', textAlign: 'center' }}>Empty column: drop a section here</div>
        )}
      </div>
      {interactive && overflowCm > 0.05 && (
        <div
          className="ps-overflow"
          title={`This column overflows the poster by ${overflowCm.toFixed(1)} cm`}
          style={{ position: 'absolute', left: 0, right: 0, top: '100%', height: `${overflowCm}cm`, pointerEvents: 'none', zIndex: 4 }}
        />
      )}
    </div>
  );
});

const BlockView = memo(function BlockView({ block, poster }: { block: Block; poster: Poster }) {
  const selected = useUI((s) => s.selectedId === block.id);
  const hover = useUI((s) => s.hoverId === block.id);
  const t = poster.theme;
  if (block.hidden) return <div data-block-id={block.id} style={{ opacity: 0.3, border: '0.05cm dashed #999', padding: '0.3cm', fontSize: 'var(--fs-small)' }}>Hidden: {block.title}</div>;
  const radius = t.block.rounded ? '0.45em' : '0';
  const titleBg = block.variant === 'alert' ? 'var(--ps-alert-title)' : 'var(--ps-secondary)';
  const bodyBg = block.variant === 'highlight' ? 'var(--ps-highlight-body)' : 'var(--ps-block-body)';
  const plain = block.variant === 'plain';
  const titleFont = beamerFontSize(t, t.blockTitleSize);
  const inset = blockTextInsetCm(t);
  return (
    <div
      className="ps-node"
      data-block-id={block.id}
      data-selected={selected}
      data-hover={hover && !selected}
      onClick={(e) => {
        e.stopPropagation();
        useUI.getState().select(block.id);
      }}
      onMouseOver={(e) => {
        if ((e.target as HTMLElement).closest('[data-el-id]')) return;
        e.stopPropagation();
        useUI.getState().setHover(block.id);
      }}
    >
      <div className="ps-outline" />
      {!plain && (
        <BlockTitle
          block={block}
          style={{
            background: titleBg,
            color: 'var(--ps-block-title-text)',
            fontWeight: 700,
            fontSize: `var(--fs-${t.blockTitleSize})`,
            padding: `${BLOCK_TITLE_PAD}em ${blockTextInsetCm(t)}cm`,
            borderRadius: `${radius} ${radius} 0 0`,
            textAlign: t.block.titleAlign,
            lineHeight: titleFont.leadPt / titleFont.sizePt,
          }}
        />
      )}
      <div
        data-container-id={block.id}
        style={{
          background: bodyBg,
          padding: `0.4em ${inset}cm 0.45em`,
          borderRadius: plain ? 0 : `0 0 ${radius} ${radius}`,
          display: 'flex',
          flexDirection: 'column',
          gap: `${t.spacing.elementGap}em`,
          minHeight: block.content.length ? undefined : '2.5cm',
        }}
      >
        {block.content.map((el) => (
          <ElementView key={el.id} el={el} containerId={block.id} bleedCm={el.type === 'image' || el.type === 'split' ? inset : 0} />
        ))}
        {!block.content.length && (
          <div style={{ color: '#888', fontSize: 'var(--fs-small)', textAlign: 'center', padding: '0.6cm' }}>Empty section: use + or drop an image here</div>
        )}
      </div>
    </div>
  );
});

/** Section title: double-click to rename in place. */
function BlockTitle({ block, style }: { block: Block; style: CSSProperties }) {
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');
  const commit = (v: string) => {
    setEditing(false);
    if (v !== block.title) useDoc.getState().apply('Rename section', (p) => setBlockProp(p, block.id, { title: v }));
  };
  usePendingEdit(editing && typed !== block.title, () => commit(typed)); // saving / leaving the page commits it first
  if (editing)
    return (
      <div style={style}>
        <input
          autoFocus
          defaultValue={block.title}
          onChange={(e) => setTyped(e.currentTarget.value)}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit(e.currentTarget.value);
            if (e.key === 'Escape') setEditing(false);
          }}
          style={{ all: 'inherit', background: 'rgb(255 255 255 / 0.15)', width: '100%', padding: 0, borderRadius: 0, outline: '0.06cm solid white' }}
        />
      </div>
    );
  return (
    <div
      data-block-title
      style={style}
      title="Double-click to rename"
      onDoubleClick={(e) => {
        e.stopPropagation();
        setTyped(block.title);
        setEditing(true);
      }}
    >
      {block.title || ' '}
    </div>
  );
}
