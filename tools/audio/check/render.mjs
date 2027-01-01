#!/usr/bin/env node
/**
 * node tools/audio/check/render.mjs <scene|glob> ... [--out dir] [--only voice|music] [--level 0..4] [--tag .x] [--src dir] [--list] [--live] [--codec]
 * Renders scenes of the live engine to float32 raw + json. Bundles the harness itself and answers every request from disk: no dev server, no stale copies.
 * `--src` takes another src/audio (an older version) through the same film.
 */
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import { rolldown } from 'rolldown';
const root = path.resolve(import.meta.dirname, '../../..'), args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args.splice(i, 2)[1] : d; }; const out = opt('out', process.env.LUCY_AUDIO_OUT ?? '/tmp/lucy-audio'), only = opt('only', null), level = +opt('level', 3), tag = opt('tag', ''), src = opt('src', null), pub = opt('public', path.join(root, 'public')); fs.mkdirSync(out, { recursive: true });
const swap = { name: 'swap', resolveId(id) { return src && /src\/audio\/index$/.test(id) ? path.resolve(src, 'index.ts') : null; } };
const js = (await (await rolldown({ input: path.join(import.meta.dirname, 'harness.ts'), plugins: [swap], logLevel: 'silent', platform: 'browser' })).generate({ format: 'esm', codeSplitting: false })).output[0].code;
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] }); let bad = 0;
try {
  const p = await b.newPage(); p.setDefaultTimeout(600000); p.on('pageerror', e => { bad++; console.log('[pageerror]', e.message); }); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { bad++; console.log('[' + m.type() + ']', m.text().slice(0, 300)); } });
  await p.route('**/*', r => { const u = new URL(r.request().url()).pathname; if (u === '/check.html') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>audio check</title><script type="module" src="/check.js"></script>' }); if (u === '/check.js') return r.fulfill({ contentType: 'text/javascript', body: js }); const f = path.join(pub, decodeURIComponent(u)); return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); });
  await p.goto('http://localhost:5173/check.html'); await p.waitForFunction(() => window.AUDIO, null, { timeout: 30000 }); const names = await p.evaluate(() => AUDIO.names); if (args.includes('--list')) console.log(names.join(' '));
  for (const k of ['live', 'codec']) if (args.includes('--' + k)) { const r = await p.evaluate(k => AUDIO[k](), k); fs.writeFileSync(path.join(out, k + '.json'), JSON.stringify(r)); if (k === 'live') console.log(JSON.stringify(r, null, 1)); }
  const want = names.filter(n => args.some(a => a === n || (a.includes('*') && new RegExp('^' + a.replace(/\*/g, '.*') + '$').test(n))));
  for (const n of want) { const t = Date.now(); const r = await p.evaluate(([n, o]) => AUDIO.render(n, o), [n, { only, level, lean: true }]); const f = Buffer.from(r.b64, 'base64'); fs.writeFileSync(path.join(out, n + tag + '.f32'), f); fs.writeFileSync(path.join(out, n + tag + '.json'), JSON.stringify({ beats: r.beats, meta: r.meta, errs: r.errs })); console.log(`${n}${tag}: ${(f.length / 8 / 48000).toFixed(1)} s in ${((Date.now() - t) / 1000).toFixed(1)} s${r.errs.length ? ' ERR ' + r.errs[0].slice(0, 400) : ''}`); }
} finally { await b.close(); } process.exit(bad ? 1 : 0);
