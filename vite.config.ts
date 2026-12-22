import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';

const here = (p: string) => path.resolve(import.meta.dirname, p);

/** realms and companions are found with import.meta.glob; without HMR a new folder would stay invisible until a restart */
const discover: Plugin = {
  name: 'lucy-discover',
  configureServer(server) {
    const again = (f: string) => { if (!/src[\\/](realms[\\/][^\\/]+|rider|audio|ui|story)[\\/]index\.ts$/.test(f)) return; for (const m of ['src/core/engine.ts', 'src/main.ts']) server.moduleGraph.getModulesByFile(here(m))?.forEach(x => server.moduleGraph.invalidateModule(x)); };
    server.watcher.on('add', again); server.watcher.on('unlink', again);
  },
};

/** wraps binary assets in JSON for hosts that only serve known file types; src/core/bytes.ts reads them */
const pack: Plugin = {
  name: 'lucy-pack', apply: 'build', enforce: 'post',
  closeBundle() {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); const out = here('dist'); if (!fs.existsSync(out)) return;
    for (const f of walk(out)) if (/\.(bin|gz)$/.test(f)) { const d = zlib.deflateRawSync(fs.readFileSync(f), { level: 9 }).toString('base64'); fs.writeFileSync(f + '.json', JSON.stringify({ d })); fs.rmSync(f); }
  },
};

export default defineConfig({
  base: './',
  plugins: [discover, pack],
  resolve: { alias: { '@': here('src') } },
  server: { port: 5173, strictPort: true, hmr: false, watch: { ignored: ['**/shots/**', '**/tools/**', '**/docs/**', '**/assets-src/**', '**/dist/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, sourcemap: false },
  esbuild: { legalComments: 'none' },
});
