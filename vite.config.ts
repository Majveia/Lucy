import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';

const here = (p: string) => path.resolve(import.meta.dirname, p);

/** realms and companions are found with import.meta.glob; without HMR a new folder would stay invisible until a restart */
const discover: Plugin = {
  name: 'lucy-discover',
  configureServer(server) {
    const again = (f: string) => { if (!/src[\\/](realms[\\/][^\\/]+|rider|audio|ui|story)[\\/]index\.ts$/.test(f)) return; for (const m of ['src/core/engine.ts', 'src/main.ts']) server.moduleGraph.getModulesByFile(here(m))?.forEach(x => server.moduleGraph.invalidateModule(x)); };
    server.watcher.on('add', again); server.watcher.on('unlink', again);
  },
};

export default defineConfig({
  base: './',
  plugins: [discover],
  resolve: { alias: { '@': here('src') } },
  server: { port: 5173, strictPort: true, hmr: false, watch: { ignored: ['**/shots/**', '**/tools/**', '**/docs/**', '**/assets-src/**', '**/dist/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, sourcemap: false },
  esbuild: { legalComments: 'none' },
});
