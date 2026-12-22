#!/usr/bin/env node
/** node tools/audio/check/render.mjs <scene|glob> ... [--out dir] : renders scenes of the live engine to float32 raw + json. `--list` prints them. */
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';
const args = process.argv.slice(2); const oi = args.indexOf('--out'); const out = oi >= 0 ? args.splice(oi, 2)[1] : process.env.LUCY_AUDIO_OUT ?? '/tmp/lucy-audio'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] }); let bad = 0;
try {
  const p = await b.newPage(); p.setDefaultTimeout(600000); p.on('pageerror', e => { bad++; console.log('[pageerror]', e.message); }); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { bad++; console.log('[' + m.type() + ']', m.text().slice(0, 300)); } });
  await p.goto('http://localhost:5173/tools/audio/check/page.html'); await p.waitForFunction(() => window.AUDIO, null, { timeout: 30000 }); const names = await p.evaluate(() => AUDIO.names); if (args.includes('--list')) console.log(names.join(' '));
  const want = names.filter(n => args.some(a => a === n || (a.includes('*') && new RegExp('^' + a.replace(/\*/g, '.*') + '$').test(n))));
  for (const n of want) { const t = Date.now(); const r = await p.evaluate(n => AUDIO.render(n), n); const f = Buffer.from(r.b64, 'base64'); fs.writeFileSync(path.join(out, n + '.f32'), f); fs.writeFileSync(path.join(out, n + '.json'), JSON.stringify({ beats: r.beats, meta: r.meta, errs: r.errs })); console.log(`${n}: ${(f.length / 8 / 48000).toFixed(1)} s in ${((Date.now() - t) / 1000).toFixed(1)} s${r.errs.length ? ' ERR ' + r.errs[0].slice(0, 400) : ''}`); }
} finally { await b.close(); } process.exit(bad ? 1 : 0);
