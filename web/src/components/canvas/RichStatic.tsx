import { Fragment, type ReactNode } from 'react';
import { citeLabel, type RichMark, type RichNode } from '@ps/shared';
import { renderMath, sizeVar } from '../../lib/poster';
import { usePosterCtx, type PosterCtx } from './context';
import { urls } from '../../api';

/** Static (non-editing) rendering of a rich text document; mirrors the TipTap editor's DOM. */
export function RichStatic({ doc, elementId }: { doc: RichNode; elementId: string }) {
  const ctx = usePosterCtx();
  const counter = { dm: 0 };
  return <div className="ps-rich">{(doc.content ?? []).map((n, i) => renderBlock(n, i, ctx, elementId, counter))}</div>;
}

/** Static rendering of inline content, such as a caption. */
export function RichInline({ nodes }: { nodes: RichNode[] }) {
  const ctx = usePosterCtx();
  return <>{inline(nodes, ctx)}</>;
}

export function citationText(keys: string[], ctx: PosterCtx): string {
  const labels = keys.map((k) => citeLabel(ctx.bib.get(k), k));
  if (ctx.citeCommand === 'citet')
    return labels.map((l) => l.replace(/, (\S+)$/, ' [$1]')).join('; ');
  return `[${labels.join('; ')}]`;
}

function renderBlock(n: RichNode, key: number, ctx: PosterCtx, elId: string, counter: { dm: number }): ReactNode {
  switch (n.type) {
    case 'paragraph':
      return <p key={key}>{inline(n.content ?? [], ctx)}</p>;
    case 'bulletList':
      return <ul key={key}>{(n.content ?? []).map((li, i) => renderBlock(li, i, ctx, elId, counter))}</ul>;
    case 'orderedList':
      return <ol key={key}>{(n.content ?? []).map((li, i) => renderBlock(li, i, ctx, elId, counter))}</ol>;
    case 'listItem':
      return <li key={key}>{(n.content ?? []).map((c, i) => renderBlock(c, i, ctx, elId, counter))}</li>;
    case 'displayMath': {
      const no = ctx.eqNumbers.get(`${elId}:${counter.dm++}`);
      return <DisplayMath key={key} latex={n.attrs?.latex ?? ''} size={n.attrs?.size} number={no} />;
    }
    case 'figure':
      return <Figure key={key} asset={n.attrs?.asset} widthPct={n.attrs?.widthPct ?? 100} align={n.attrs?.align ?? 'center'} />;
    default:
      return <Fragment key={key}>{inline(n.content ?? [], ctx)}</Fragment>;
  }
}

export function DisplayMath({ latex, size, number }: { latex: string; size?: string; number?: number }) {
  const ctx = usePosterCtx();
  return (
    <div className="ps-dmath" style={{ fontSize: size ? `var(--fs-${size})` : undefined }}>
      <span dangerouslySetInnerHTML={{ __html: renderMath(latex, true, ctx.macros, ctx.macroKey) }} />
      {number !== undefined && <span className="ps-eqno">({number})</span>}
    </div>
  );
}

export function Figure({ asset, widthPct, align }: { asset?: string; widthPct: number; align: string }) {
  const ctx = usePosterCtx();
  return (
    <figure style={{ textAlign: align as any }}>
      {asset ? (
        <img src={urls.preview(ctx.slug, asset, ctx.assetsVersion)} style={{ width: `${widthPct}%` }} alt="" draggable={false} />
      ) : (
        <span>(no image)</span>
      )}
    </figure>
  );
}

function wrap(node: ReactNode, marks: RichMark[] | undefined, key: number): ReactNode {
  let out = node;
  for (const m of marks ?? []) {
    switch (m.type) {
      case 'bold':
        out = <strong>{out}</strong>;
        break;
      case 'italic':
        out = <em>{out}</em>;
        break;
      case 'underline':
        out = <u>{out}</u>;
        break;
      case 'strike':
        out = <s>{out}</s>;
        break;
      case 'superscript':
        out = <sup>{out}</sup>;
        break;
      case 'subscript':
        out = <sub>{out}</sub>;
        break;
      case 'textStyle':
        if (m.attrs?.color) out = <span style={{ color: m.attrs.color }}>{out}</span>;
        break;
      case 'size':
        out = <span style={{ fontSize: sizeVar(m.attrs?.size) }}>{out}</span>;
        break;
      case 'link':
        out = <a href={m.attrs?.href}>{out}</a>;
        break;
    }
  }
  return <Fragment key={key}>{out}</Fragment>;
}

function inline(nodes: RichNode[], ctx: PosterCtx): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return wrap(n.text, n.marks, i);
      case 'hardBreak':
        return <br key={i} />;
      case 'inlineMath':
        return wrap(<span className="ps-imath" dangerouslySetInnerHTML={{ __html: renderMath(n.attrs?.latex ?? '', false, ctx.macros, ctx.macroKey) }} />, n.marks, i);
      case 'citation':
        return wrap(<span className="ps-cite">{citationText(n.attrs?.keys ?? [], ctx)}</span>, n.marks, i);
      case 'rawInline':
        return (
          <span key={i} className="ps-rawinline" title="Raw LaTeX (shown as code in the preview)">
            {n.attrs?.latex}
          </span>
        );
      default:
        return <Fragment key={i}>{inline(n.content ?? [], ctx)}</Fragment>;
    }
  });
}
