import fs from 'node:fs';
import os from 'node:os';
import type { ServerResponse } from 'node:http';
import path from 'path';
import type { Plugin } from 'vite';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { isPathInsideRoot } from './utils/safePath';

/**
 * Map ~/Downloads/xenova (or VITE_XENOVA_FILES_DIR) to URL /models/ for @xenova/transformers.
 * Important: never fall through to the SPA for /models/* — missing files used to return index.html
 * (<!DOCTYPE...) and Transformers.js would throw "Unexpected token '<' ... is not valid JSON".
 */
function serveXenovaDownloadsDir(xenovaDir: string): Plugin {
  const resolvedRoot = path.resolve(xenovaDir.trim() || path.join(os.homedir(), 'Downloads', 'xenova'));
  const mount = '/models';

  const MIME: Record<string, string> = {
    '.json': 'application/json; charset=utf-8',
    '.onnx': 'application/octet-stream',
    '.txt': 'text/plain; charset=utf-8',
    '.wasm': 'application/wasm',
    '.bin': 'application/octet-stream',
    '.data': 'application/octet-stream',
    '.model': 'application/octet-stream',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
  };

  const attach = (middlewares: { use: (fn: unknown) => void }, logger: { info: (m: string) => void }) => {
    const rootOk = fs.existsSync(resolvedRoot);
    if (!rootOk) {
      logger.info(`[xenova-local] /models → 404 only (folder missing): ${resolvedRoot}`);
    } else {
      logger.info(`[xenova-local] serving ${mount} from ${resolvedRoot}`);
    }

    middlewares.use((req: { url?: string }, res: ServerResponse, next: () => void) => {
      const raw = req.url?.split('?')[0] || '';
      if (!raw.startsWith(mount + '/') && raw !== mount && raw !== `${mount}/`) return next();

      const send404 = (body: string, contentType = 'text/plain; charset=utf-8') => {
        if (res.writableEnded) return;
        res.writeHead(404, { 'Content-Type': contentType });
        res.end(body);
      };

      if (!rootOk) {
        send404(
          JSON.stringify({
            error: 'Local Xenova directory not found',
            expectedPath: resolvedRoot,
            requestedUrl: raw,
            hint: 'Create the folder and add Hub layout e.g. Xenova/all-MiniLM-L6-v2/config.json, or turn off "Local only" in Settings to allow Hugging Face downloads.',
          }),
          'application/json; charset=utf-8'
        );
        return;
      }

      try {
        const sub =
          raw === mount || raw === `${mount}/` ? '' : raw.slice(mount.length).replace(/^\/+/, '');
        if (!sub) {
          send404(
            'Not found. Use a file path such as /models/Xenova/all-MiniLM-L6-v2/config.json'
          );
          return;
        }
        if (sub.includes('..')) {
          send404('Invalid path', 'text/plain; charset=utf-8');
          return;
        }
        const filePath = path.join(resolvedRoot, decodeURIComponent(sub));
        if (!isPathInsideRoot(resolvedRoot, filePath)) {
          send404('Invalid path', 'text/plain; charset=utf-8');
          return;
        }
        fs.stat(filePath, (err, st) => {
          if (err || !st.isFile()) {
            send404(
              `Missing file: ${sub}\nExpected on disk: ${filePath}\nIf you use local-only mode, mirror the full model tree from Hugging Face under:\n${resolvedRoot}`
            );
            return;
          }
          const ext = path.extname(filePath).toLowerCase();
          res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
          fs.createReadStream(filePath).pipe(res);
        });
      } catch {
        send404('Server error serving model file');
      }
    });
  };

  return {
    name: 'serve-xenova-downloads',
    configureServer(server) {
      attach(server.middlewares, server.config.logger);
    },
    configurePreviewServer(server) {
      attach(server.middlewares, server.config.logger);
    },
  };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    const xenovaDir =
      (env.VITE_XENOVA_FILES_DIR && env.VITE_XENOVA_FILES_DIR.trim()) ||
      path.join(os.homedir(), 'Downloads', 'xenova');

    const neo4jBridgeProxy = {
      target: 'http://127.0.0.1:4747',
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/neo4j-bridge/, ''),
      timeout: 300_000,
      proxyTimeout: 300_000,
      configure(proxy: { on: (ev: string, fn: (...args: unknown[]) => void) => void }) {
        proxy.on('error', (err: NodeJS.ErrnoException, _req: unknown, res: unknown) => {
          const out = res as ServerResponse | undefined;
          if (!out || typeof out.writeHead !== 'function' || out.writableEnded) return;
          try {
            const code = err?.code;
            const msg =
              code === 'ECONNREFUSED' || code === 'ECONNRESET'
                ? 'Neo4j bridge is not running on 127.0.0.1:4747. In a terminal: NEO4J_PASSWORD=yourpass npm run neo4j-bridge (Neo4j must be running first).'
                : `Neo4j bridge proxy error: ${err?.message || String(err)}`;
            out.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
            out.end(JSON.stringify({ ok: false, error: msg }));
          } catch {
            /* ignore */
          }
        });
      },
    };

    const lmStudioProxy = {
      target: 'http://127.0.0.1:1234',
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/lmstudio/, ''),
      /** Large vault re-embed batches can take minutes. */
      timeout: 600_000,
      proxyTimeout: 600_000,
      configure(proxy: { on: (ev: string, fn: (...args: unknown[]) => void) => void }) {
        proxy.on('error', (err: NodeJS.ErrnoException, _req: unknown, res: unknown) => {
          const out = res as ServerResponse | undefined;
          if (!out || typeof out.writeHead !== 'function' || out.writableEnded) return;
          try {
            const code = err?.code;
            const msg =
              code === 'ECONNREFUSED' || code === 'ECONNRESET'
                ? 'LM Studio is not reachable on 127.0.0.1:1234. Open LM Studio, load an embedding-capable model, enable Local Server on port 1234, then retry. Quick check: open http://127.0.0.1:1234/v1/models in your browser.'
                : `LM Studio proxy error: ${err?.message || String(err)}`;
            out.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
            out.end(JSON.stringify({ error: { message: msg } }));
          } catch {
            /* ignore */
          }
        });
      },
    };

    return {
      server: {
        port: 3000,
        // Explicit loopback so the dev server is reachable; avoids flaky `host: false` on some macOS setups.
        host: '127.0.0.1',
        strictPort: true, // always use 3000 so your library data stays (storage is per-URL/port)
        proxy: {
          // Avoid CORS: browser talks to same origin, Vite forwards to LM Studio
          '/lmstudio': lmStudioProxy,
          '/neo4j-bridge': neo4jBridgeProxy,
        },
      },
      preview: {
        port: 3000,
        host: '127.0.0.1',
        strictPort: true,
        proxy: {
          '/lmstudio': lmStudioProxy,
          '/neo4j-bridge': neo4jBridgeProxy,
        },
      },
      plugins: [serveXenovaDownloadsDir(xenovaDir), react()],
      define: {
        // Production bundles must not contain a cloud key. Dev still reads GEMINI_API_KEY.
        'process.env.API_KEY': JSON.stringify(mode === 'development' ? env.GEMINI_API_KEY : ''),
        'process.env.GEMINI_API_KEY': JSON.stringify(mode === 'development' ? env.GEMINI_API_KEY : '')
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
