import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: false, // avoid os.networkInterfaces() which can fail on some systems
        strictPort: true, // always use 3000 so your library data stays (storage is per-URL/port)
        proxy: {
          // Avoid CORS: browser talks to same origin, Vite forwards to LM Studio
          '/lmstudio': {
            target: 'http://localhost:1234',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/lmstudio/, ''),
          },
        },
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
