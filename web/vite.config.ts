import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

const mathliveFonts = path.resolve(__dirname, '../node_modules/mathlive/fonts');

/** Serve MathLive's fonts locally (dev) and copy them into the build. */
function mathliveAssets(): Plugin {
  return {
    name: 'mathlive-fonts',
    configureServer(server) {
      server.middlewares.use('/mathlive-fonts', (req, res, next) => {
        const f = path.join(mathliveFonts, path.basename(req.url ?? ''));
        if (!fs.existsSync(f)) return next();
        res.setHeader('Content-Type', 'font/woff2');
        fs.createReadStream(f).pipe(res);
      });
    },
    generateBundle() {
      for (const f of fs.readdirSync(mathliveFonts))
        this.emitFile({ type: 'asset', fileName: `mathlive-fonts/${f}`, source: fs.readFileSync(path.join(mathliveFonts, f)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), mathliveAssets()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:5174', changeOrigin: false } },
  },
  build: { chunkSizeWarningLimit: 4000 },
});
