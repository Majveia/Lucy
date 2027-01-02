#!/usr/bin/env node
/**
 * LUCY capture harness: renders the real game deterministically, headless.
 *
 *   node tools/shot.mjs <realm> [options]
 *     --view a,b,c        named views from Realm.views ("list" prints them); default: gameplay camera at the spawn
 *     --cam x,y,z,tx,ty,tz[,fov]   free camera
 *     --t 4               simulate this many realm seconds first (no rendering, fast)
 *     --awaken 0..1       set the awakening
 *     --input "w:0-3 d:1-2 shift:2-4 space:3 look:1-2:0.6,0.1 pulse:2 roll:2.5"   drive the rider; combine with --run
 *     --run 2.5           simulate WITH rendering for this long before the still (needed for trails, motion blur, temporal effects)
 *     --seq 6 --every 0.4 contact sheet of a moving sequence (6 frames, 0.4 s apart) instead of a still
 *     --size 1280x720     --q high|ultra|medium|low|mobile   --acc 14 (frames accumulated)   --scale 1 (internal render scale)
 *     --debug normal|albedo|depth|ao|gi|ambient|vel|lit|vol|volT|ssr
 *     --out path.png      (views append their name)   --ui (include HTML overlay)   --with rider,ui,audio,story (default: rider)
 *     --eval "js"         run in the page before capture; `L` is the harness, `ctx` the game context
 *   Only 2 captures run at once on this machine; others wait for a slot.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2); const realm = args[0]; if (!realm || realm.startsWith('--')) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
const opt = {}; for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) { const k = args[i].slice(2); const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; opt[k] = v; }
const root = path.resolve(import.meta.dirname, '..'); const [W, H] = String(opt.size ?? '1280x720').split('x').map(Number); const port = opt.port ?? 5173;
const slotDir = path.join(root, '.render-slots'); fs.mkdirSync(slotDir, { recursive: true }); const SLOTS = +(process.env.LUCY_SLOTS ?? 2);
let slot = null; const free = () => { if (slot) { try { fs.rmSync(slot, { recursive: true, force: true }); } catch {} slot = null; } }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { free(); process.exit(130); });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const tw = Date.now(); while (!slot) { for (let i = 0; i < SLOTS; i++) { const d = path.join(slotDir, String(i)); try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); slot = d; break; } catch { try { const pid = +fs.readFileSync(path.join(d, 'pid'), 'utf8'); if (pid && !alive(pid)) fs.rmSync(d, { recursive: true, force: true }); } catch {} } } if (!slot) await new Promise(r => setTimeout(r, 400 + Math.random() * 400)); }
const waited = (Date.now() - tw) / 1000; const t0 = Date.now(); const sec = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';

const env = { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', EGL_PLATFORM: 'surfaceless', LP_NUM_THREADS: String(opt.threads ?? 4) };
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--use-gl=angle', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-color-profile=srgb', '--mute-audio', '--js-flags=--max-old-space-size=3000'], env });
let bad = 0; const seen = new Map();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: !!opt.touch, isMobile: !!opt.touch }); page.setDefaultTimeout(900000);
  page.on('console', m => { const t = m.text(); if (/GPU stall|swiftshader|Automatic fallback|DevTools|\[vite\]/i.test(t)) return; const e = m.type() === 'error' || m.type() === 'warning'; if (!e && !opt.verbose) return; const k = t.slice(0, 200); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); if (n === 1) console.log(`[${m.type()}] ${t.slice(0, 3000)}`); if (m.type() === 'error') bad++; }); page.on('pageerror', e => { bad++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 2000)); });
  const parts = String(opt.with ?? 'rider').split(','); const without = ['rider', 'audio', 'ui', 'story'].filter(p => !parts.includes(p)).join(',');
  const q = new URLSearchParams({ shot: '1', q: String(opt.q ?? 'high'), scale: String(opt.scale ?? 1), without, ...(opt.params ? Object.fromEntries(new URLSearchParams(opt.params)) : {}) });
  await page.goto(`http://localhost:${port}/?${q}`, { waitUntil: 'load' }); await page.waitForFunction(() => window.__LUCY__?.booted || document.getElementById('oops'), null, { polling: 100 });
  if (await page.$('#oops')) throw new Error('boot failed'); const boot = sec();
  await page.evaluate(async ([r, w, h]) => { const L = window.__LUCY__; L.size(w, h); await L.load(r); L.size(w, h); }, [realm, W, H]); console.log(`waited ${waited.toFixed(0)}s for a slot, boot ${boot}, realm ready ${sec()}`);
  const names = await page.evaluate(() => window.__LUCY__.views()); if (opt.view === 'list') { console.log('views:', names.join(', ')); process.exitCode = 0; }
  else {
    const views = opt.view ? String(opt.view).split(',') : [null]; const outBase = String(opt.out ?? path.join(root, 'shots', realm, (opt.view ? '' : 'play') + '.png')); fs.mkdirSync(path.dirname(outBase), { recursive: true });
    if (opt.eval) await page.evaluate(js => { const L = window.__LUCY__; const ctx = L.ctx; const f = new Function('L', 'ctx', 'THREE', `return (async()=>{${js}})()`); return f(L, ctx, L.THREE); }, String(opt.eval));
    if (opt.input) await page.evaluate(s => window.__LUCY__.input(s), String(opt.input)); if (opt.awaken !== undefined) await page.evaluate(a => { window.__LUCY__.ctx.realm.awaken = a; }, +opt.awaken);
    let simulated = 0;
    for (const v of views) {
      const name = v ?? ''; const ext = path.extname(outBase) || '.png'; const stem = outBase.slice(0, outBase.length - ext.length); const file = v ? (stem.endsWith('/') ? stem + v + ext : stem + (path.basename(stem) ? '-' : '') + v + ext) : outBase;
      const def = v ? await page.evaluate(n => { const { ...x } = window.__LUCY__.ctx.realm.views[n] ?? {}; return x; }, v) : {}; const want = opt.t !== undefined ? +opt.t : (def.t ?? 1.5);
      if (v) await page.evaluate(n => { window.__LUCY__.view(n); }, v); else if (opt.cam) { const c = String(opt.cam).split(',').map(Number); await page.evaluate(c => { window.__LUCY__.view({ pos: c.slice(0, 3), target: c.slice(3, 6), fov: c[6] ?? 50 }); }, c); }
      if (want > simulated) { await page.evaluate(s => window.__LUCY__.step(s, 1 / 30), want - simulated); simulated = want; } if (v && def.player) await page.evaluate(n => { window.__LUCY__.view(n); }, v);
      if (opt.debug) await page.evaluate(d => window.__LUCY__.debug(d), String(opt.debug)); if (opt.run) await page.evaluate(s => window.__LUCY__.run(s, 1 / 30), +opt.run);
      if (opt.seq) {
        const n = +opt.seq, every = +(opt.every ?? 0.4); const cols = n <= 3 ? n : n <= 4 ? 2 : 3; const url = await page.evaluate(async ([n, every, cols]) => { const L = window.__LUCY__; const cw = Math.min(L.engine.canvas.width, Math.floor(1920 / cols)), ch = Math.round(cw * L.engine.canvas.height / L.engine.canvas.width); const s = document.createElement('canvas'); s.width = cw * cols; s.height = ch * Math.ceil(n / cols); const g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; for (let i = 0; i < n; i++) { const f = Math.max(1, Math.round(every * 60)); const lead = Math.min(f, 7); if (f > lead) await L.step((f - lead) / 60, 1 / 60); await L.run(lead / 60, 1 / 60); g.drawImage(L.engine.canvas, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch); } return s.toDataURL('image/png'); }, [n, every, cols]);
        fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      } else {
        const t1 = Date.now(); const acc = +(opt.acc ?? 14); await page.evaluate(n => window.__LUCY__.still(n), acc); const ms = (Date.now() - t1) / acc;
        if (opt.ui) await page.screenshot({ path: file }); else { const url = await page.evaluate(() => window.__LUCY__.grab()); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); }
        console.log(`${name || 'play'}: ${ms.toFixed(0)} ms/frame (software renderer), total ${sec()}`);
      }
      console.log('  ->', path.relative(process.cwd(), file)); void def;
    }
    const st = await page.evaluate(() => window.__LUCY__.stats()); console.log('stats', JSON.stringify(st)); if (st.shaderErrors || st.glError) bad++;
  }
} catch (e) { bad++; console.log('[harness]', String(e.stack ?? e).slice(0, 1500)); } finally { await browser.close().catch(() => {}); free(); }
console.log(bad ? `FINISHED WITH ${bad} ERROR(S) in ${sec()}` : `clean, ${sec()}`); process.exit(bad ? 1 : 0);
