#!/usr/bin/env node
/**
 * The feel bench: real Input + Player + CameraRig against synthetic worlds, no rendering.
 *   node tools/flow/sim.mjs                     every check, with targets
 *   node tools/flow/sim.mjs --base              the same next to the original controller (git 9170f87)
 *   node tools/flow/sim.mjs --plot              also draw every scenario to shots/flow/sim/*.png
 *   node tools/flow/sim.mjs --plot dunes,pipe   only those; add --base to overlay the original
 *   --group lens,carve   only print those groups        --quiet   print only what misses its target
 */
import { rolldown } from 'rolldown';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../..'), cache = path.join(root, 'node_modules/.cache/lucy-flow'); fs.mkdirSync(cache, { recursive: true });
const args = process.argv.slice(2); const flag = k => { const i = args.indexOf('--' + k); return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true; };
const bundle = async (input, name) => { const b = await rolldown({ input, platform: 'node', external: [/^three/], logLevel: 'silent' }); const file = path.join(cache, name + '.mjs'); await b.write({ file, format: 'esm', codeSplitting: false }); await b.close(); return import(pathToFileURL(file).href + '?' + Date.now()); };
const entry = (dir, core) => { const f = path.join(cache, `entry-${path.basename(dir)}.ts`); fs.writeFileSync(f, `export { Input } from '${dir}/input.ts'; export { Player } from '${dir}/player.ts'; export { CameraRig } from '${dir}/camera.ts';`); void core; return f; };

const suite = await bundle(path.join(import.meta.dirname, 'suite.ts'), 'suite');
const now = await bundle(entry(path.join(root, 'src/play')), 'now');
let base = null;
if (flag('base')) {
  const dir = path.join(cache, 'base'); fs.mkdirSync(dir, { recursive: true });
  for (const f of ['input', 'player', 'camera']) fs.writeFileSync(path.join(dir, f + '.ts'), execFileSync('git', ['show', `9170f87:src/play/${f}.ts`], { cwd: root, encoding: 'utf8' }).replaceAll("'../core/", `'${root}/src/core/`));
  base = await bundle(entry(dir), 'base-play');
}
const wantPlot = flag('plot'), onlyPlot = !!flag('only');
if (!onlyPlot) {
  const t0 = Date.now(); const A = suite.checks(now), B = base ? suite.checks(base) : null; const groups = flag('group') ? String(flag('group')).split(',') : null; let miss = 0, g = '';
  const f = c => (Number.isFinite(c.value) ? c.value.toFixed(c.digits ?? 1) : '–'); const ok = c => (c.lo === undefined || c.value >= c.lo) && (c.hi === undefined || c.value <= c.hi) && !(Number.isNaN(c.value));
  A.forEach((c, i) => { const good = ok(c); if (!good) miss++; if (groups && !groups.includes(c.group)) return; if (flag('quiet') && good) return; if (c.group !== g) { g = c.group; console.log('\n' + g.toUpperCase()); } const want = c.lo !== undefined && c.hi !== undefined ? `${c.lo}…${c.hi}` : c.lo !== undefined ? `≥ ${c.lo}` : c.hi !== undefined ? `≤ ${c.hi}` : ''; console.log(`${good ? '  ' : '✗ '}${c.name.padEnd(48)} ${f(c).padStart(8)} ${c.unit.padEnd(10)} ${want.padEnd(12)}${B ? ` was ${f(B[i]).padStart(8)}${ok(B[i]) ? '' : ' ✗'}` : ''}`); });
  console.log(`\n${A.length - miss} of ${A.length} on target${B ? ` (original: ${B.filter(ok).length})` : ''}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
if (wantPlot) {
  const { draw } = await import('./charts.mjs'); const cards = suite.cards(base ? [now, base] : [now], wantPlot === true ? undefined : String(wantPlot).split(',')); const out = path.join(root, 'shots/flow/sim'); fs.mkdirSync(out, { recursive: true });
  await draw(cards, out, base ? ['now', 'original'] : ['now']); console.log('drawn:', cards.map(c => path.relative(root, path.join(out, c.id + '.png'))).join(' '));
}
