import { Tooltip } from 'radix-ui';
import { Toaster } from 'sonner';
import { useRoute } from '../lib/nav';
import { Home, ProjectDialogs } from './Home';
import { Editor } from './Editor';
import { Dialogs } from './dialogs/Dialogs';

export function App() {
  const path = useRoute((s) => s.path);
  const m = /^\/p\/([a-z0-9-]+)\/?$/.exec(path);
  return (
    <Tooltip.Provider delayDuration={400}>
      {m ? <Editor key={m[1]} slug={m[1]} /> : <Home />}
      {!m && <Dialogs />}
      <ProjectDialogs />
      <Toaster position="bottom-center" richColors closeButton toastOptions={{ duration: 5000, style: { fontSize: '0.875rem' } }} />
    </Tooltip.Provider>
  );
}
