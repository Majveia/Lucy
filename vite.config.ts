import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5173, strictPort: true, hmr: false, watch: { ignored: ['**/shots/**', '**/tools/**', '**/docs/**', '**/assets-src/**', '**/dist/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, sourcemap: false },
  esbuild: { legalComments: 'none' },
});
