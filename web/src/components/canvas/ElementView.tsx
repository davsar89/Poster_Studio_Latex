import { memo, type CSSProperties, type MouseEvent } from 'react';
import { captionInline, hasCaption, matchedRatios, normalizeRatios, collectCitations, formatReference, type Element, type RichDoc } from '@ps/shared';
import { ImagePlus, Code2 } from 'lucide-react';
import { useUI } from '../../store/ui';
import { useDoc } from '../../store/doc';
import { usePosterCtx } from './context';
import { RichStatic, RichInline, DisplayMath } from './RichStatic';
import { CaptionEditor, TextEditor } from './RichEditor';
import { urls } from '../../api';
import { useDialogs } from '../../store/dialogs';
import { setElementProp } from '../../lib/actions';

/** Wrapper that gives every element selection, hover and drag-target behaviour. */
/** bleedCm: how far the element reaches past its container's padding on both sides (figures span the column). */
export const ElementView = memo(function ElementView({ el, containerId, bleedCm = 0 }: { el: Element; containerId: string; bleedCm?: number }) {
  const ctx = usePosterCtx();
  const selected = useUI((s) => s.selectedId === el.id);
  const editing = useUI((s) => s.editingId === el.id);
  const hover = useUI((s) => s.hoverId === el.id);
  if (el.hidden && !ctx.interactive) return null;

  const onClick = (e: MouseEvent) => {
    if (!ctx.interactive) return;
    e.stopPropagation();
    const ui = useUI.getState();
    if (ui.editingId === el.id) return;
    ui.select(el.id);
  };
  const onDoubleClick = (e: MouseEvent) => {
    if (!ctx.interactive) return;
    e.stopPropagation();
    startEditing(el);
  };

  const style: CSSProperties = {
    fontSize: el.size ? `var(--fs-${el.size})` : undefined,
    marginTop: el.spaceBefore ? `${el.spaceBefore}em` : undefined,
    marginBottom: el.spaceAfter ? `${el.spaceAfter}em` : undefined,
    marginInline: bleedCm ? `${-bleedCm}cm` : undefined,
    opacity: el.hidden ? 0.35 : undefined,
  };

  return (
    <div
      className="ps-node"
      data-el-id={el.id}
      data-el-type={el.type}
      data-parent={containerId}
      data-selected={selected}
      data-hover={hover && !selected}
      data-editing={editing}
      style={style}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseOver={(e) => {
        if (!ctx.interactive) return;
        e.stopPropagation();
        useUI.getState().setHover(el.id);
      }}
    >
      <div className="ps-outline" />
      <ElementBody el={el} editing={editing} />
    </div>
  );
});

/** Edit text in place (a text element, or an image's caption). */
export function editInPlace(id: string) {
  const ui = useUI.getState();
  ui.setEditing(id);
  // Editing tiny text is painful: zoom in so it is readable (focus mode).
  if (ui.zoom < 0.42) ui.focus(id);
}

export function startEditing(el: Element) {
  const ui = useUI.getState();
  const d = useDialogs.getState();
  switch (el.type) {
    case 'text':
      editInPlace(el.id);
      break;
    case 'equation':
      ui.select(el.id);
      d.set({
        math: {
          latex: el.latex,
          display: true,
          numbered: el.numbered,
          onSave: (latex, numbered) =>
            useDoc.getState().apply('Edit equation', (p) => setElementProp(p, el.id, { latex, numbered: !!numbered })),
        },
      });
      break;
    case 'image':
      ui.select(el.id);
      d.set({ asset: { current: el.asset, onPick: (asset) => useDoc.getState().apply('Change image', (p) => setElementProp(p, el.id, { asset })) } });
      break;
    case 'raw':
      ui.select(el.id);
      ui.set({ rightTab: 'selection' });
      break;
    default:
      ui.select(el.id);
  }
}

function ElementBody({ el, editing }: { el: Element; editing: boolean }) {
  const ctx = usePosterCtx();
  switch (el.type) {
    case 'text':
      return editing ? <TextEditor elementId={el.id} doc={el.doc} /> : <RichStatic doc={el.doc} elementId={el.id} />;
    case 'equation':
      return (
        <div className="ps-equation" style={{ position: 'relative' }}>
          <DisplayMath latex={el.latex} number={ctx.eqNumbers.get(el.id)} />
        </div>
      );
    case 'image':
      return <ImageBody el={el} editing={editing} />;
    case 'split':
      return <SplitBody el={el} />;
    case 'flow':
      return (
        <div className="ps-flow" data-container-id={el.id} style={{ columnCount: el.count, columnGap: '1.2em', minHeight: el.content.length ? undefined : '3cm' }}>
          {el.content.map((c) => (
            <ElementView key={c.id} el={c} containerId={el.id} />
          ))}
          {!el.content.length && <EmptyHint text="Drop content here" />}
        </div>
      );
    case 'spacer':
      return <div style={{ height: `${Math.max(0, el.height)}em`, minHeight: ctx.interactive ? '0.3cm' : 0 }} className={ctx.interactive ? 'ps-spacer' : ''} />;
    case 'references':
      return <ReferencesBody />;
    case 'raw':
      return (
        <div
          style={{
            border: '0.06cm dashed #ca8a04',
            background: 'rgb(254 249 195 / 0.6)',
            borderRadius: '0.2cm',
            padding: '0.3cm 0.4cm',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-small)',
            color: '#713f12',
            whiteSpace: 'pre-wrap',
            maxHeight: '8cm',
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.2cm', fontWeight: 600, fontFamily: 'var(--font-sans)' }}>
            <Code2 style={{ width: '1em', height: '1em' }} /> {el.note || 'Raw LaTeX'} <span style={{ fontWeight: 400, opacity: 0.7 }}>(appears in the PDF)</span>
          </div>
          {el.latex.length > 600 ? el.latex.slice(0, 600) + '…' : el.latex}
        </div>
      );
  }
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div
      style={{
        border: '0.06cm dashed #a3a3a3',
        borderRadius: '0.25cm',
        color: '#737373',
        padding: '0.8cm',
        textAlign: 'center',
        fontSize: 'var(--fs-small)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {text}
    </div>
  );
}

const EMPTY_CAPTION: RichDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

function ImageBody({ el, editing }: { el: Extract<Element, { type: 'image' }>; editing: boolean }) {
  const ctx = usePosterCtx();
  if (!el.asset)
    return (
      <div
        onDoubleClick={() => startEditing(el)}
        style={{
          border: '0.08cm dashed #8b5cf6',
          background: '#f5f3ff',
          borderRadius: '0.3cm',
          padding: '1.5cm',
          textAlign: 'center',
          color: '#6d28d9',
          fontFamily: 'var(--font-sans)',
          fontSize: 'var(--fs-normal)',
        }}
      >
        <ImagePlus style={{ width: '2em', height: '2em', display: 'inline-block' }} />
        <div>Double-click to choose an image, or drop one here</div>
      </div>
    );
  const justify = el.align === 'left' ? 'flex-start' : el.align === 'right' ? 'flex-end' : 'center';
  return (
    <div style={{ display: 'flex', justifyContent: justify }}>
      <div style={{ width: `${el.widthPct}%`, flex: 'none', marginLeft: el.widthPct > 100 && el.align === 'center' ? `${(100 - el.widthPct) / 2}%` : undefined }}>
        <img
          src={urls.preview(ctx.slug, el.asset, ctx.assetsVersion)}
          alt={el.asset}
          draggable={false}
          style={{ width: '100%', display: 'block' }}
          data-img-for={el.id}
        />
        {/* LaTeX's \abovecaptionskip (10 pt) above the caption (measured: 0.34 cm more than 0.2em alone) */}
        {(editing || hasCaption(el.caption)) && (
          <div
            style={{ fontSize: 'var(--fs-small)', textAlign: 'center', marginTop: 'calc(0.2em + 10pt)' }}
            onDoubleClick={(e) => {
              if (!ctx.interactive) return;
              e.stopPropagation();
              editInPlace(el.id);
            }}
          >
            <span style={{ color: 'var(--ps-primary)' }}>Figure{ctx.figNumbers?.has(el.id) ? ` ${ctx.figNumbers.get(el.id)}` : ''}:</span>{' '}
            {editing ? <CaptionEditor elementId={el.id} doc={el.caption ?? EMPTY_CAPTION} /> : <RichInline nodes={captionInline(el.caption)} />}
          </div>
        )}
      </div>
    </div>
  );
}

function SplitBody({ el }: { el: Extract<Element, { type: 'split' }> }) {
  const ctx = usePosterCtx();
  const dims = Object.fromEntries([...ctx.assets].map(([k, a]) => [k, { width: a.width, height: a.height }]));
  const matched = matchedRatios(el, dims);
  const ratios = matched ?? normalizeRatios(el.columns.map((c) => c.ratio));
  const gap = 3; // % of width between sub-columns (mirrors the LaTeX output)
  const total = 100 - gap * (el.columns.length - 1);
  return (
    <div style={{ display: 'flex', gap: `${gap}%`, alignItems: el.valign === 'center' ? 'center' : 'flex-start' }}>
      {el.columns.map((c, i) => (
        <div
          key={c.id}
          data-container-id={c.id}
          data-split-col={el.id}
          style={{ width: `${ratios[i] * total}%`, flex: 'none', minHeight: c.content.length ? undefined : '3cm', display: 'flex', flexDirection: 'column', gap: '0.35em' }}
        >
          {matched
            ? c.content.map((x) => <ElementView key={x.id} el={x.type === 'image' ? { ...x, widthPct: 100, align: 'center' } : x} containerId={c.id} />)
            : c.content.map((x) => <ElementView key={x.id} el={x} containerId={c.id} />)}
          {!c.content.length && <EmptyHint text="Drop here" />}
        </div>
      ))}
    </div>
  );
}

function ReferencesBody() {
  const ctx = usePosterCtx();
  const poster = useDoc((s) => s.poster)!;
  const keys = collectCitations(poster);
  const entries = keys.map((k) => ctx.bib.get(k)).filter(Boolean);
  entries.sort((a, b) => (a!.fields.author ?? '').localeCompare(b!.fields.author ?? ''));
  if (!entries.length) return <EmptyHint text="References appear here when you cite sources" />;
  return (
    <div style={{ fontSize: 'inherit' }}>
      {entries.map((e) => (
        <div key={e!.key} style={{ paddingLeft: '1em', textIndent: '-1em', marginBottom: '0.15em' }}>
          {formatReference(e!)}
        </div>
      ))}
    </div>
  );
}
