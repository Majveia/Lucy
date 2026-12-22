// Prints size statistics of the generated building.   node tools/nave/stats.mjs
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const out = process.env.NAVE_TMP ?? '/tmp/nave-gen'; mkdirSync(out, { recursive: true });
execSync(`npx rolldown src/realms/nave/gen/build.ts --format esm -o ${out}/build.mjs --platform node`, { stdio: 'pipe' });
const B = await import(out + '/build.mjs?' + Date.now()); let t0 = performance.now(); const { mods, atlasH } = B.assemble([0, 1, 2]); console.log('build ms', Math.round(performance.now() - t0), 'atlas', B.ATLAS.w, atlasH);
let tot = [0, 0, 0]; for (const m of mods) { const t = m.lods.map(g => (g ? g.ni / 3 : 0)); t.forEach((n, i) => (tot[i] += n * m.inst.length)); console.log(m.name.padEnd(8), 'inst', String(m.inst.length).padStart(3), 'tris', t.map(x => String(Math.round(x)).padStart(7)).join(''), ' verts', m.lods.map(g => g.n).join('/'), ' charts', m.charts.list.length, m.charts.w + 'x' + m.charts.h); }
console.log('total if all at one lod', tot.map(x => Math.round(x / 1000) + 'k').join(' '), 'candles', B.candles().length, 'panes', B.panes().length);
let bad = 0; for (const m of mods) for (const g of m.lods) { for (let i = 0; i < g.n * 3; i++) if (!Number.isFinite(g.P[i]) || !Number.isFinite(g.N[i])) { bad++; } } console.log('non-finite', bad);
