import { create } from 'zustand';

/**
 * Interface size. All UI chrome is sized in rem, so it scales with the root font size.
 * The root size is derived from the *screen* (not the window), so text stays the same size when the
 * window is resized and browser zoom still works on top of it:
 *   1366 px wide screen → 15 px, 1920 → 17.7 px, 2560 → 20.2 px, 3840 → 24 px (cap).
 * The user's "Interface size" preference multiplies that.
 */
export const UI_SCALES = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];
const KEY = 'ps.uiScale';

function screenWidth() {
  // Ultrawide screens: size by a 16:9 equivalent so the UI doesn't grow too large.
  const w = window.screen?.width || window.innerWidth;
  const h = window.screen?.height || window.innerHeight;
  return Math.min(w, h * (16 / 9));
}

export function autoRootPx() {
  return Math.max(15, Math.min(24, 10 + 0.004 * screenWidth()));
}

function storedScale() {
  try {
    const v = parseFloat(localStorage.getItem(KEY) ?? '1');
    return Number.isFinite(v) && v > 0.5 && v < 2.5 ? v : 1;
  } catch {
    return 1;
  }
}

export const useUiScale = create<{ scale: number; rootPx: number }>(() => ({ scale: storedScale(), rootPx: autoRootPx() }));

function apply() {
  const { scale } = useUiScale.getState();
  const rootPx = autoRootPx();
  document.documentElement.style.fontSize = `${(rootPx * scale).toFixed(2)}px`;
  if (rootPx !== useUiScale.getState().rootPx) useUiScale.setState({ rootPx });
}

export function setUiScale(scale: number) {
  const s = Math.max(UI_SCALES[0], Math.min(UI_SCALES[UI_SCALES.length - 1], Math.round(scale * 100) / 100));
  try {
    localStorage.setItem(KEY, String(s));
  } catch {
    /* private mode: setting just isn't remembered */
  }
  useUiScale.setState({ scale: s });
  apply();
}

export function stepUiScale(dir: 1 | -1) {
  const cur = useUiScale.getState().scale;
  const next = dir > 0 ? UI_SCALES.find((s) => s > cur + 0.001) : [...UI_SCALES].reverse().find((s) => s < cur - 0.001);
  if (next) setUiScale(next);
}

/** Call once at startup; re-evaluates when the window moves to another screen. */
export function initUiScale() {
  apply();
  let t: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(apply, 150);
  });
}

/** Root font size in CSS px, for code that positions things in px (screen-space overlays). */
export function remPx() {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}
