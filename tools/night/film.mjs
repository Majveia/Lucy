#!/usr/bin/env node
/**
 * Contact sheet of a cinematic: one page load, many seeks.
 *   node tools/night/film.mjs intro|epilogue [--from 0 --to 66 --every 2.5 | --at 3,5,8] [--size 480x270] [--acc 3] [--cols 5] [--label] [--out sheet.png] [--each prefix-] [--eval 'r.film.hole']
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2); const film = args[0] ?? 'intro'; const opt = {}; for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) { const k = args[i].slice(2); const v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; opt[k] = v; }
const root = path.resolve(import.meta.dirname, '../..'); const [W, H] = String(opt.size ?? '480x270').split('x').map(Number); const port = opt.port ?? 5173;
const slotDir = path.join(root, '.render-slots'); fs.mkdirSync(slotDir, { recursive: true }); const SLOTS = +(process.env.LUCY_SLOTS ?? 2);
let slot = null; const free = () => { if (slot) { try { fs.rmSync(slot, { recursive: true, force: true }); } catch {} slot = null; } }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { free(); process.exit(130); });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const tw = Date.now(); while (!slot) { for (let i = 0; i < SLOTS; i++) { const d = path.join(slotDir, String(i)); try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); slot = d; break; } catch { try { const pid = +fs.readFileSync(path.join(d, 'pid'), 'utf8'); if (pid && !alive(pid)) fs.rmSync(d, { recursive: true, force: true }); } catch {} } } if (!slot) await new Promise(r => setTimeout(r, 400 + Math.random() * 400)); }
const t0 = Date.now();
const env = { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', EGL_PLATFORM: 'surfaceless', LP_NUM_THREADS: String(opt.threads ?? 4) };
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--use-gl=angle', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-color-profile=srgb', '--mute-audio', '--js-flags=--max-old-space-size=3000'], env });
let bad = 0; const seen = new Map();
const times = opt.at ? String(opt.at).split(',').map(Number) : (() => { const o = []; for (let t = +(opt.from ?? 0); t <= +(opt.to ?? 66) + 1e-6; t += +(opt.every ?? 2.5)) o.push(t); return o; })();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); page.setDefaultTimeout(900000);
  page.on('console', m => { const t = m.text(); if (/GPU stall|swiftshader|Automatic fallback|DevTools|\[vite\]/i.test(t)) return; const e = m.type() === 'error' || m.type() === 'warning'; if (!e && !opt.verbose) return; const k = t.slice(0, 200); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); if (n === 1) console.log(`[${m.type()}] ${t.slice(0, 3000)}`); if (m.type() === 'error') bad++; }); page.on('pageerror', e => { bad++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 2000)); });
  const q = new URLSearchParams({ shot: '1', q: String(opt.q ?? 'high'), scale: String(opt.scale ?? 1), without: 'audio,ui' }); await page.goto(`http://localhost:${port}/?${q}`, { waitUntil: 'load' }); await page.waitForFunction(() => window.__LUCY__?.booted || document.getElementById('oops'), null, { polling: 100 }); if (await page.$('#oops')) throw new Error('boot failed');
  await page.evaluate(async ([w, h]) => { const L = window.__LUCY__; L.size(w, h); await L.load('night'); L.size(w, h); }, [W, H]); console.log('ready', ((Date.now() - t0) / 1000).toFixed(1) + 's'); const shots = [];
  for (const t of times) { const t1 = Date.now(); const url = await page.evaluate(async ([f, t, n]) => { const L = window.__LUCY__; await L.ctx.story.seek(f, t); if (L.ctx.story.film?.title?.build) await L.ctx.story.film.title.build(); await L.ctx.story.seek(f, t); L.engine.tick(0, false); await L.still(n); return L.grab(); }, [film, t, +(opt.acc ?? 3)]); const b = Buffer.from(url.split(',')[1], 'base64'); shots.push([t, b]); if (opt.eval) console.log('   ', JSON.stringify(await page.evaluate(new Function('return (async()=>{ const L=window.__LUCY__, r=L.ctx.realm, film=L.ctx.story.film; return (' + opt.eval + '); })()')))); if (opt.each) fs.writeFileSync(`${opt.each}${t}.png`, b); console.log(`  ${t}s  ${Date.now() - t1} ms`); }
  if (opt.out) { const cols = +(opt.cols ?? 5), url = await page.evaluate(async ([list, cols, w, h, label]) => { const s = document.createElement('canvas'); s.width = cols * w + (cols - 1) * 4; s.height = Math.ceil(list.length / cols) * (h + 4) - 4; const g = s.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, s.width, s.height); for (let i = 0; i < list.length; i++) { const im = new Image(); im.src = 'data:image/png;base64,' + list[i][1]; await im.decode(); const x = (i % cols) * (w + 4), y = Math.floor(i / cols) * (h + 4); g.drawImage(im, x, y, w, h); if (label) { g.fillStyle = '#c96'; g.font = '14px monospace'; g.fillText(list[i][0] + 's', x + 6, y + 16); } } return s.toDataURL(); }, [shots.map(([t, b]) => [t, b.toString('base64')]), cols, W, H, !!opt.label]); fs.mkdirSync(path.dirname(String(opt.out)), { recursive: true }); fs.writeFileSync(String(opt.out), Buffer.from(url.split(',')[1], 'base64')); console.log('->', opt.out); }
  const st = await page.evaluate(() => window.__LUCY__.stats()); console.log('stats', JSON.stringify(st)); if (st.shaderErrors || st.glError) bad++;
} catch (e) { bad++; console.log('[film]', String(e.stack ?? e).slice(0, 1500)); } finally { await browser.close().catch(() => {}); free(); }
console.log(bad ? `FINISHED WITH ${bad} ERROR(S)` : 'clean', ((Date.now() - t0) / 1000).toFixed(1) + 's'); process.exit(bad ? 1 : 0);
