import { useMemo, useRef, useState } from 'react';
import { RefreshCw, Replace, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { walkElements, walkRich } from '@ps/shared';
import { useDoc } from '../../store/doc';
import { useUI } from '../../store/ui';
import { useDialogs } from '../../store/dialogs';
import { urls } from '../../api';
import { deleteAssetFile, insertImages, refreshAssets, replaceAssetFile, uploadFiles } from '../../lib/actions';
import { setCurrentDrag, MIME_ASSET } from '../canvas/dnd';
import { Button, cx } from '../ui/primitives';
import { PanelTitle } from './Sidebar';

export function AssetsPanel() {
  const slug = useDoc((s) => s.slug)!;
  const poster = useDoc((s) => s.poster)!;
  const assets = useUI((s) => s.assets);
  const v = useUI((s) => s.assetsVersion);
  const input = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [replaceTarget, setReplaceTarget] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const used = useMemo(() => {
    const set = new Set<string>();
    if (poster.theme.background.asset) set.add(poster.theme.background.asset);
    for (const l of [...poster.meta.logos.left, ...poster.meta.logos.right]) set.add(l.asset);
    walkElements(poster, (el) => {
      if (el.type === 'image') set.add(el.asset);
      if (el.type === 'text') walkRich(el.doc, (n) => n.type === 'figure' && set.add(n.attrs?.asset));
    });
    return set;
  }, [poster]);

  const askDelete = (name: string) => {
    if (!used.has(name)) {
      void deleteAssetFile(name);
      return;
    }
    useDialogs.getState().set({
      confirm: {
        title: `Delete "${name}"?`,
        body: 'This image is currently used in the poster. Deleting the file will leave a missing-image warning until you replace it.',
        confirm: 'Delete file',
        danger: true,
        onConfirm: () => void deleteAssetFile(name),
      },
    });
  };

  return (
    <div
      className={cx('flex min-h-0 flex-1 flex-col p-2', over && 'bg-accent-50')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void uploadFiles([...e.dataTransfer.files]);
      }}
    >
      <PanelTitle
        title="Images"
        hint="Drag onto the poster or click to add. Hover an image to replace its file in place or delete it."
        right={
          <Button
            size="sm"
            variant="ghost"
            title="Reload image files from disk (useful after regenerating plots externally)"
            onClick={async () => {
              await refreshAssets();
              toast.success('Images refreshed');
            }}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        }
      />
      <Button variant="secondary" className="mb-2 w-full" onClick={() => input.current?.click()}>
        <Upload className="size-4" /> Upload images…
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.pdf,.eps,.svg,.gif,.webp,.tif,.tiff"
        className="hidden"
        onChange={(e) => {
          void uploadFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept=".png,.jpg,.jpeg,.pdf,.eps,.svg,.gif,.webp,.tif,.tiff"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && replaceTarget) void replaceAssetFile(replaceTarget, f);
          e.target.value = '';
          setReplaceTarget(null);
        }}
      />
      <div className="scroll-thin -mx-1 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-auto px-1 pb-2">
        {assets.map((a) => (
          <div
            key={a.name}
            draggable
            onDragStart={(e) => {
              setCurrentDrag({ kind: 'asset', name: a.name });
              e.dataTransfer.setData(MIME_ASSET, a.name);
              e.dataTransfer.effectAllowed = 'copy';
              useUI.getState().set({ dragging: true });
            }}
            onDragEnd={() => {
              setCurrentDrag(null);
              useUI.getState().set({ dragging: false, drop: null });
            }}
            className="group relative overflow-hidden rounded-lg border border-neutral-200 bg-white text-left hover:border-accent-400 hover:shadow-sm"
          >
            <button
              className="block w-full text-left"
              onClick={() => insertImages([a.name])}
              title={`${a.name}\n${a.kind === 'vector' ? 'Vector graphic' : `${a.width} × ${a.height} px`} · ${(a.size / 1e6).toFixed(1)} MB\nClick to insert, or drag onto the poster`}
            >
              <div className="flex aspect-[4/3] items-center justify-center bg-[repeating-conic-gradient(#f5f5f5_0_25%,#fff_0_50%)] [background-size:12px_12px]">
                <img src={urls.preview(slug, a.name, v)} alt="" loading="lazy" className="max-h-full max-w-full object-contain" draggable={false} />
              </div>
              <div className="flex items-center gap-1 px-1.5 py-1">
                <span className="min-w-0 flex-1 truncate text-[0.6875rem] text-neutral-700">{a.name}</span>
                {used.has(a.name) && <span className="rounded bg-emerald-50 px-1 text-[0.625rem] text-emerald-700">used</span>}
              </div>
            </button>
            <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <button
                aria-label={`Replace ${a.name}`}
                title="Replace file in place (updates every use on the poster)"
                className="rounded bg-white/95 p-1 text-neutral-600 shadow hover:bg-accent-50 hover:text-accent-700"
                onClick={(e) => {
                  e.stopPropagation();
                  setReplaceTarget(a.name);
                  replaceInput.current?.click();
                }}
              >
                <Replace className="size-3" />
              </button>
              <button
                aria-label={`Delete ${a.name}`}
                title={used.has(a.name) ? 'Delete file (currently used)' : 'Delete unused file'}
                className="rounded bg-white/95 p-1 text-neutral-600 shadow hover:bg-red-50 hover:text-red-600"
                onClick={(e) => {
                  e.stopPropagation();
                  askDelete(a.name);
                }}
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          </div>
        ))}
        {!assets.length && <p className="col-span-2 py-6 text-center text-xs text-neutral-500">No images yet. Upload or drop files here.</p>}
      </div>
    </div>
  );
}
