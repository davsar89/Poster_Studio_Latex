import { create } from 'zustand';

/** Minimal router: "/" = poster list, "/p/<slug>" = editor. */
export const useRoute = create<{ path: string }>(() => ({ path: window.location.pathname }));

window.addEventListener('popstate', () => useRoute.setState({ path: window.location.pathname }));

export function navigate(path: string) {
  if (path === window.location.pathname) return;
  window.history.pushState(null, '', path);
  useRoute.setState({ path });
}
