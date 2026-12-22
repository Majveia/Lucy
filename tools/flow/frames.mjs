#!/usr/bin/env node
/**
 * Interface states in one session: node tools/flow/frames.mjs <WxH[t]> <state,state,...|all> [--realm test] [--cols 2] [--out file.png] [--acc 6]
 * "t" after the size = touch. Every state starts from a closed interface; several states become one contact sheet.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { slot } from './slot.mjs';

const args = process.argv.slice(2), opt = {}; const pos = []; for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; else pos.push(args[i]);
const [size = '1280x720', list = 'all'] = pos; const touch = size.endsWith('t'); const [W, H] = size.replace('t', '').split('x').map(Number); const root = path.resolve(import.meta.dirname, '../..');
export const STATES = {
  caption: `ctx.ui.caption('dunes_1'); await L.step(5.2);`, caption2: `ctx.ui.caption('intro_2'); await L.step(3.4);`, reveal: `ctx.ui.caption('sea_2'); await L.step(1.35);`,
  hint: `ctx.input.device=T?'touch':'mouse'; ctx.ui.hint('hold Shift to surge',8); await L.step(1.6);`, move: `ctx.input.script=null; await L.step(1); ctx.input.device=T?'touch':'mouse'; ctx.ui.hint(T?'left thumb to fly, right thumb to look':'W A S D to fly, the mouse to steer',8); await L.step(1.9);`, both: `ctx.ui.caption('nave_1'); ctx.ui.hint('once more to skip',8); await L.step(3.6);`,
  begin: `ctx.ui.hint('begin',86400); await L.step(5.1);`, chapter: `D.chapter.show('The Mirror Sea','asleep',3); await L.step(2.2);`, chapterIn: `D.chapter.show('The Deep','asleep',1); await L.step(0.62);`, chapterOut: `D.chapter.show('Inside the Eye','',6); await L.step(3.35);`,
  stick: `ctx.input.device='touch'; await L.step(0.2); Object.assign(ctx.input.stick,{on:true,x:W*(H>W?0.42:0.15),y:H*(H>W?0.78:0.7),dx:14,dy:-34}); await L.step(0.5);`, surge: `ctx.input.device='touch'; await L.step(0.2); Object.assign(ctx.input.stick,{on:true,x:W*(H>W?0.42:0.15),y:H*(H>W?0.78:0.7),dx:22,dy:-74}); D.touch.ripple(W*0.7,H*0.62,34); await L.step(0.26);`,
  arc: `D.flow.set(13); await L.step(0.4); D.flow.set(14); await L.step(0.05);`, arcfull: `D.flow.set(25); await L.step(0.5);`, rose: `ctx.story.awakened.add('nave'); D.hints.rose(6,1); await L.step(1.6);`, awake: `ctx.story.awakened.add('sea'); ctx.ui.hint('two songs awake',6); await L.step(1.6);`,
  veil: `ctx.ui.pause(); await L.step(1.2);`, sound: `ctx.ui.pause(); await L.step(0.5); P('sound'); await L.step(1.2);`, quality: `ctx.ui.pause(); await L.step(0.5); P('quality'); await L.step(1.2);`, controls: `ctx.input.device=T?'touch':'mouse'; ctx.ui.pause(); await L.step(0.5); P('controls'); await L.step(1.2);`, travel: `D.settings.seen=['deep','nave','sea','garden']; ctx.story.awakened.add('nave'); ctx.ui.pause(); await L.step(0.5); P('travel'); await L.step(1.6);`,
  photo: `ctx.ui.photo(); D.photo.need=16; await L.step(1.0);`, photo2: `ctx.ui.photo(); D.photo.need=16; await L.step(0.2); Object.assign(D.photo.T,{yaw:D.photo.T.yaw+0.7,pitch:-0.05,dist:3.4,fov:26,x:0.55,ap:1}); D.photo.pick(5); D.photo.film=1; D.photo.guides(1); await L.step(1.4);`, photo3: `ctx.ui.photo(); D.photo.need=16; await L.step(0.2); Object.assign(D.photo.T,{yaw:D.photo.T.yaw-0.9,pitch:0.06,dist:9,fov:40,roll:0.06}); D.photo.pick(2); D.photo.film=2; D.photo.guides(2); await L.step(1.4);`,
};
const RESET = `if(!ctx.input.script) L.input('w:0-40'); ctx.ui.clearCaption(); ctx.ui.hint('',0); D.chapter.clear(); if(D.photo.open){D.photo.close();} if(D.veil.open){D.veil.close();} Object.assign(ctx.input.stick,{on:false,dx:0,dy:0}); ctx.input.device='mouse'; await L.step(1.8);`;
const want = list === 'all' ? Object.keys(STATES) : list.split(','); const release = await slot(root);
const env = { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', EGL_PLATFORM: 'surfaceless', LP_NUM_THREADS: String(opt.threads ?? 3) }; const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--use-gl=angle', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-color-profile=srgb', '--mute-audio'], env }); let bad = 0; const t0 = Date.now(), seen = new Set();
try {
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: +(opt.dpr ?? 1), hasTouch: touch, isMobile: touch }); page.setDefaultTimeout(600000); page.on('console', m => { const t = m.text(); if (/GPU stall|swiftshader|fallback|\[vite\]/i.test(t)) return; if (m.type() === 'error' || m.type() === 'warning') { bad++; const k = t.replace(/0x[0-9a-f]+/g, '').slice(0, 90); if (!seen.has(k)) { seen.add(k); console.log(`[${m.type()}]`, t.slice(0, 500)); } } }); page.on('pageerror', e => { bad++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 900)); });
  await page.goto(`http://localhost:5173/?shot=1&q=${opt.q ?? 'high'}&scale=${opt.scale ?? 1}&without=audio,story${opt.rider === undefined ? '' : ''}`); await page.waitForFunction(() => window.__LUCY__?.booted || document.getElementById('oops'), null, { polling: 100 }); await page.evaluate(async ([r, w, h, v, dark]) => { const L = window.__LUCY__; L.size(w, h); await L.load(r); L.size(w, h); if (v) L.view(v); if (dark) L.ctx.realm.look.exposure *= +dark; L.input('w:0-40'); await L.step(3.2); }, [String(opt.realm ?? 'test'), W, H, opt.view ? String(opt.view) : '', opt.dark ? String(opt.dark) : '']);
  const files = [], tmp = path.join(process.env.TMPDIR ?? '/tmp', `lucy-frames-${process.pid}`); fs.mkdirSync(tmp, { recursive: true });
  for (const s of want) {
    await page.evaluate(async ([code, reset, W, H, T, acc]) => { const L = window.__LUCY__, ctx = L.ctx, D = ctx.ui.dev; const P = n => [...document.querySelectorAll('.word')].find(e => e.textContent === n).click(); const run = c => new Function('L', 'ctx', 'D', 'P', 'W', 'H', 'T', `return (async()=>{${c}})()`)(L, ctx, D, P, W, H, T); await run(reset); await run(code); await L.still(acc); }, [STATES[s], RESET, W, H, touch, +(opt.acc ?? 6)]);
    const f = path.join(tmp, s + '.png'); await page.screenshot({ path: f }); files.push(f);
  }
  const out = path.resolve(String(opt.out ?? path.join(root, 'shots/flow', `ui-${size}.png`))); fs.mkdirSync(path.dirname(out), { recursive: true });
  if (files.length === 1) fs.copyFileSync(files[0], out); else { const cols = +(opt.cols ?? (W > H ? 2 : 4)), cw = Math.min(W, Math.floor(+(opt.width ?? 1900) / cols)); const p2 = await b.newPage({ viewport: { width: cw * cols, height: 800 } }); await p2.setContent(`<style>body{margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},${cw}px)}img{width:${cw}px;display:block}</style>` + files.map(f => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('')); await p2.screenshot({ path: out, fullPage: true }); }
  if (opt.keep) for (const f of files) fs.copyFileSync(f, path.join(path.dirname(out), `ui-${size}-${path.basename(f)}`)); fs.rmSync(tmp, { recursive: true, force: true }); console.log('->', path.relative(process.cwd(), out));
} catch (e) { bad++; console.log('[frames]', String(e.stack ?? e).slice(0, 1500)); } finally { await b.close().catch(() => {}); release(); }
console.log(bad ? `WITH ${bad} ERROR(S)` : 'clean', ((Date.now() - t0) / 1000).toFixed(0) + 's'); process.exit(bad ? 1 : 0);
