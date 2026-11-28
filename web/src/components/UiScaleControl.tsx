import { Minus, Plus } from 'lucide-react';
import { setUiScale, stepUiScale, useUiScale, UI_SCALES } from '../lib/uiScale';
import { cx } from './ui/primitives';

/** "Interface size − 100% +" control. Changes the size of all menus, panels and text (not the poster). */
export function UiScaleControl({ className }: { className?: string }) {
  const scale = useUiScale((s) => s.scale);
  const btn = 'flex size-7 items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-200/70 disabled:opacity-35';
  return (
    <div className={cx('flex items-center gap-1', className)} onKeyDown={(e) => e.stopPropagation()}>
      <span className="mr-1 text-xs text-neutral-600">Interface size</span>
      <button className={btn} aria-label="Smaller interface" disabled={scale <= UI_SCALES[0]} onClick={() => stepUiScale(-1)}>
        <Minus className="size-3.5" />
      </button>
      <button className="h-7 min-w-12 rounded-md px-1 text-xs tabular-nums hover:bg-neutral-200/70" title="Reset to automatic size" onClick={() => setUiScale(1)}>
        {Math.round(scale * 100)}%
      </button>
      <button className={btn} aria-label="Larger interface" disabled={scale >= UI_SCALES[UI_SCALES.length - 1]} onClick={() => stepUiScale(1)}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
