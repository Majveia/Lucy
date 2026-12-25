#!/usr/bin/env node
/**
 * The sea's laboratory: one page load, many variants. Takes the start-up of tools/shot.mjs and then runs a list of steps in the living realm.
 *   node tools/sea/lab.mjs steps.json --size 640x360 --acc 3 --out shots/sea/w/lab
 * steps.json: [{ "name": "a", "js": "code; L, ctx, THREE, R (the realm), S (STAND of leviathan.ts), V(view) sets a named view, T(seconds) simulates", "acc": 3, "skip": true (no picture) }, ...]
 * Every step writes <out>-<name>.png and prints milliseconds per frame.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2); const realm = 'sea', list = JSON.parse(fs.readFileSync(args[0], 'utf8'));
const opt = {}; for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) { const k = args[i].slice(2); const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; opt[k] = v; }
const root = path.resolve(import.meta.dirname, '../..'); const [W, H] = String(opt.size ?? '1280x720').split('x').map(Number); const port = opt.port ?? 5173;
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
  {
    const out = String(opt.out ?? path.join(root, 'shots/sea/w/lab')); fs.mkdirSync(path.dirname(out), { recursive: true });
    for (const s of list) {
      const ms = await page.evaluate(async ([js, acc, skip]) => {
        const L = window.__LUCY__, ctx = L.ctx, M = await import('/src/realms/sea/leviathan.ts'), V = n => L.view(n), T = q => L.step(q, 1 / 30);
        await new Function('L', 'ctx', 'THREE', 'R', 'S', 'V', 'T', `return (async()=>{${js}})()`)(L, ctx, L.THREE, ctx.realm, M.STAND, V, T); if (skip) return 0; const t = performance.now(); await L.still(acc); return (performance.now() - t) / acc; }, [s.js ?? '', +(s.acc ?? opt.acc ?? 3), !!s.skip]);
      if (s.skip) continue; const url = await page.evaluate(() => window.__LUCY__.grab()); fs.writeFileSync(`${out}-${s.name}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(`${s.name}: ${ms.toFixed(0)} ms/frame, ${sec()}`);
    }
    const st = await page.evaluate(() => window.__LUCY__.stats()); console.log('stats', JSON.stringify(st)); if (st.shaderErrors || st.glError) bad++;
  }
} catch (e) { bad++; console.log('[harness]', String(e.stack ?? e).slice(0, 1500)); } finally { await browser.close().catch(() => {}); free(); }
console.log(bad ? `FINISHED WITH ${bad} ERROR(S) in ${sec()}` : `clean, ${sec()}`); process.exit(bad ? 1 : 0);
