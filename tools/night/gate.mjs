#!/usr/bin/env node
/** The gate as a visitor meets it (no harness): the ring before the first touch, the touch, the ring that opens to the circle of the film (both skips: skip.js). gate.mjs [--size 960x540] [--out shots/night/gate] */
import { chromium } from 'playwright';
import fs from 'node:fs'; import path from 'node:path';
const a = process.argv.slice(2), o = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }; const [W, H] = o('size', '960x540').split('x').map(Number), out = o('out', 'shots/night/gate');
const root = path.resolve(import.meta.dirname, '../..'), dir = path.join(root, '.render-slots'), N = +(process.env.LUCY_SLOTS ?? 3); fs.mkdirSync(dir, { recursive: true }); let slot = null; const alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
while (!slot) { for (let i = 0; i < N && !slot; i++) { const d = path.join(dir, String(i)); try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); slot = d; } catch { try { const p = +fs.readFileSync(path.join(d, 'pid'), 'utf8'); if (p && !alive(p)) fs.rmSync(d, { recursive: true, force: true }); } catch {} } } if (!slot) await new Promise(r => setTimeout(r, 500)); }
const free = () => { if (slot) { try { fs.rmSync(slot, { recursive: true, force: true }); } catch {} slot = null; } }; process.on('exit', free);
const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--use-gl=angle', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--mute-audio'], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', EGL_PLATFORM: 'surfaceless', LP_NUM_THREADS: '4' } });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.setDefaultTimeout(300000); p.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300))); p.on('console', m => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
  await p.goto('http://localhost:5173/?q=low&scale=0.5', { waitUntil: 'load' }); await p.screenshot({ path: out + '-boot.png' }); await p.waitForSelector('#ui .ask.on', { timeout: 300000 }); await p.waitForTimeout(2500); await p.screenshot({ path: out + '-ask.png' }); console.log('gate');
  await p.mouse.click(W / 2, H * 0.8); const at = () => p.evaluate(() => window.__LUCY__?.ctx?.story?.film?.t ?? -1); let last = -1; for (const t of [0.35, 1.1, 2.2, 3.2]) { for (let i = 0; i < 400; i++) { const q = await at(); if (q >= t) { last = q; break; } await p.waitForTimeout(60); } await p.screenshot({ path: `${out}-${t}.png` }); console.log('film at', last.toFixed(2)); }
} catch (e) { console.log('[gate]', String(e).slice(0, 500)); } finally { await b.close().catch(() => {}); free(); }
