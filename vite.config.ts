import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function serveLocalOcrAssets(): Plugin {
  const workerDir = path.join(__dirname, 'node_modules/tesseract.js/dist');
  const coreDir = path.join(__dirname, 'node_modules/tesseract.js-core');

  const serveFrom = (prefix: string, baseDir: string) =>
    (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer | string) => void }, next: () => void) => {
      const urlPath = (req.url || '').split('?')[0];
      if (!urlPath.startsWith(prefix)) return next();
      const rel = urlPath.slice(prefix.length).replace(/^\/+/, '');
      const full = path.resolve(baseDir, rel);
      if (!full.startsWith(path.resolve(baseDir)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      if (full.endsWith('.js')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      else if (full.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
      res.end(fs.readFileSync(full));
    };

  return {
    name: 'serve-local-ocr-assets',
    configureServer(server) {
      server.middlewares.use(serveFrom('/ocr/worker/', workerDir));
      server.middlewares.use(serveFrom('/ocr/core/', coreDir));
    },
  };
}

export default defineConfig({
  plugins: [react(), serveLocalOcrAssets()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
});
