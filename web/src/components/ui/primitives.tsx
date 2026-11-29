import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Collapsible, Dialog, Slider as RSlider, Switch as RSwitch, ToggleGroup, Tooltip } from 'radix-ui';
import { ChevronRight, X } from 'lucide-react';
import { usePendingEdit } from '../../lib/pendingEdits';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' };

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', className, ...p }, ref) {
  return (
    <button
      ref={ref}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-[0.8125rem]',
        variant === 'primary' && 'bg-accent-700 text-white shadow-sm hover:bg-accent-800',
        variant === 'secondary' && 'border border-neutral-300 bg-white text-neutral-800 shadow-xs hover:bg-neutral-50',
        variant === 'ghost' && 'text-neutral-700 hover:bg-neutral-200/70',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
      {...p}
    />
  );
});

/** Icon-only button with an accessible label and a tooltip (label + shortcut). */
export const IconButton = forwardRef<HTMLButtonElement, BtnProps & { label: string; shortcut?: string; active?: boolean }>(function IconButton(
  { label, shortcut, active, className, children, ...p },
  ref,
) {
  return (
    <Tip label={label} shortcut={shortcut}>
      <button
        ref={ref}
        aria-label={label}
        aria-pressed={active}
        className={cx(
          'inline-flex size-8 items-center justify-center rounded-md text-neutral-700 transition-colors hover:bg-neutral-200/70 disabled:pointer-events-none disabled:opacity-35',
          active && 'bg-accent-100 text-accent-800 hover:bg-accent-100',
          className,
        )}
        {...p}
      >
        {children}
      </button>
    </Tip>
  );
});

export function Tip({ label, shortcut, children, side = 'bottom' }: { label: ReactNode; shortcut?: string; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip.Root delayDuration={400}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={6} className="z-[100] rounded-md bg-neutral-900 px-2 py-1 text-xs text-white shadow-lg">
          {label}
          {shortcut && <kbd className="ml-2 rounded bg-white/15 px-1 font-sans text-[0.6875rem]">{shortcut}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Field({ label, hint, children, inline }: { label: ReactNode; hint?: ReactNode; children: ReactNode; inline?: boolean }) {
  return (
    <label className={cx('block', inline ? 'flex items-center justify-between gap-3' : 'space-y-1')}>
      <span className="block text-xs font-medium text-neutral-600">{label}</span>
      {children}
      {hint && <span className="block text-[0.6875rem] leading-snug text-neutral-500">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-[0.8125rem] shadow-xs placeholder:text-neutral-400 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-200';

/** Text input that commits on blur/Enter (keeps undo history clean). */
export function TextInput({ value, onCommit, placeholder, className, multiline, rows = 3, mono }: { value: string; onCommit: (v: string) => void; placeholder?: string; className?: string; multiline?: boolean; rows?: number; mono?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v);
  usePendingEdit(v !== value, commit); // saving / leaving the page commits it first
  const cls = cx(inputCls, mono && 'font-mono text-xs', className);
  return multiline ? (
    <textarea rows={rows} className={cls} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <input
      className={cls}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setV(value);
      }}
    />
  );
}

export function NumberInput({ value, onCommit, min, max, step = 1, suffix, className }: { value: number; onCommit: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; className?: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(+value.toFixed(3))), [value]);
  const commit = () => {
    let n = parseFloat(v);
    if (!Number.isFinite(n)) return setV(String(value));
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    if (n !== value) onCommit(n);
    else setV(String(value));
  };
  usePendingEdit(v !== String(+value.toFixed(3)) && v !== String(value), commit);
  return (
    <div className={cx('relative', className)}>
      <input
        type="number"
        className={cx(inputCls, 'pr-8 tabular-nums')}
        value={v}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-neutral-400">{suffix}</span>}
    </div>
  );
}

/** Slider + numeric field. `onChange` fires while dragging (use an undo group). */
export function SliderField({
  label,
  value,
  min,
  max,
  step = 0.05,
  suffix,
  onChange,
  hint,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
  hint?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-neutral-600">{label}</span>
        <NumberInput value={value} onCommit={onChange} min={min} max={max} step={step} suffix={suffix} className="w-24" />
      </div>
      <RSlider.Root className="relative flex h-5 w-full touch-none items-center select-none" value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)}>
        <RSlider.Track className="relative h-1 grow rounded-full bg-neutral-200">
          <RSlider.Range className="absolute h-full rounded-full bg-accent-500" />
        </RSlider.Track>
        <RSlider.Thumb className="block size-4 rounded-full border border-neutral-300 bg-white shadow focus:ring-2 focus:ring-accent-300 focus:outline-none" aria-label={typeof label === 'string' ? label : 'value'} />
      </RSlider.Root>
      {hint && <p className="text-[0.6875rem] text-neutral-500">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="text-xs font-medium text-neutral-700">{label}</div>
        {hint && <div className="text-[0.6875rem] leading-snug text-neutral-500">{hint}</div>}
      </div>
      <RSwitch.Root
        checked={checked}
        onCheckedChange={onChange}
        className="relative mt-0.5 h-5 w-9 flex-none rounded-full bg-neutral-300 transition-colors data-[state=checked]:bg-accent-600"
      >
        <RSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[1.125rem]" />
      </RSwitch.Root>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      className="inline-flex w-full rounded-md border border-neutral-300 bg-neutral-100 p-0.5"
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={cx(
            'flex flex-1 items-center justify-center gap-1 rounded-[0.3125rem] text-neutral-600 transition-colors hover:text-neutral-900 data-[state=on]:bg-white data-[state=on]:text-neutral-900 data-[state=on]:shadow-sm',
            size === 'sm' ? 'h-6 px-1.5 text-[0.6875rem]' : 'h-7 px-2 text-xs',
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export function Select<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <select className={cx(inputCls, 'py-1')} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function ColorField({ label, value, onChange, warn }: { label: string; value: string; onChange: (v: string) => void; warn?: string }) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 flex-1 text-xs leading-tight text-neutral-700">
        {label}
        {warn && <span className="block text-[0.6875rem] text-amber-600">⚠ {warn}</span>}
      </span>
      <div className="flex flex-none items-center gap-1.5">
        <input
          className="w-[4.75rem] rounded-md border border-neutral-300 bg-white px-1.5 py-1 font-mono text-[0.6875rem] uppercase shadow-xs focus:border-accent-500 focus:ring-2 focus:ring-accent-200 focus:outline-none"
          value={hex}
          onChange={(e) => setHex(e.target.value)}
          onBlur={() => /^#[0-9a-f]{6}$/i.test(hex) ? hex !== value && onChange(hex.toLowerCase()) : setHex(value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-8 cursor-pointer rounded border border-neutral-300 bg-white p-0.5" />
      </div>
    </div>
  );
}

export function Section({ title, children, defaultOpen = true, right }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="border-b border-neutral-200">
      <div className="flex items-center">
        <Collapsible.Trigger className="flex flex-1 items-center gap-1 px-3 py-2.5 text-left text-[0.6875rem] font-semibold tracking-wide text-neutral-500 uppercase hover:text-neutral-800">
          <ChevronRight className={cx('size-3.5 transition-transform', open && 'rotate-90')} />
          {title}
        </Collapsible.Trigger>
        {right && <div className="pr-2">{right}</div>}
      </div>
      <Collapsible.Content className="space-y-3 px-3 pb-3">{children}</Collapsible.Content>
    </Collapsible.Root>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-neutral-950/40 backdrop-blur-[1px]" />
        <Dialog.Content
          className={cx(
            'fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl bg-white shadow-2xl focus:outline-none',
            wide ? 'w-[min(57.5rem,94vw)]' : 'w-[min(32.5rem,94vw)]',
          )}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold text-neutral-900">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-0.5 text-xs text-neutral-500">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{String(title)}</Dialog.Description>}
            </div>
            <Dialog.Close className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100" aria-label="Close">
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-neutral-200 px-5 py-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 font-sans text-[0.6875rem] text-neutral-600 shadow-[inset_0_-1px_0_rgba(0,0,0,0.08)]">{children}</kbd>;
}
