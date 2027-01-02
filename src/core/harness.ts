import * as THREE from 'three';
import type { Engine } from './engine';
import type { RealmId, View } from './types';

/** Deterministic remote control used by tools/shot.mjs, critics and tests. */
export function installHarness(engine: Engine) {
  const ctx = engine.ctx; const nap = () => new Promise(r => setTimeout(r, 0));
  const parseInput = (s: string) => {
    // "w:0-3 d:1-2 shift:2-4 space:3-3.1 look:1-2:0.6,0.1 pulse:2 roll:2.5 flip:3 spin:4"
    const ev = s.trim().split(/\s+/).map(tok => { const [k, span, arg] = tok.split(':'); const [a, b] = span.split('-').map(Number); return { k, a, b: b ?? a, arg: arg?.split(',').map(Number) ?? [], fired: false }; });
    ctx.input.script = (t, i) => { i.idle = 0; i.lookIdle = 0; const x = { x: 0, y: 0 }; for (const e of ev) { const on = t >= e.a && t < Math.max(e.b, e.a + 0.02); const dt = ctx.U.uDt.value; if (on) { if (e.k === 'w') x.y += 1; if (e.k === 's') x.y -= 1; if (e.k === 'a') x.x -= 1; if (e.k === 'd') x.x += 1; if (e.k === 'shift') i.surge = 1; if (e.k === 'space') i.rise = 1; if (e.k === 'c') i.rise = -1; if (e.k === 'look') { const L = Math.max(e.b - e.a, dt); (i as any).rawLook.x += (e.arg[0] ?? 0) * dt / L; (i as any).rawLook.y += (e.arg[1] ?? 0) * dt / L; } } if (t >= e.a && !e.fired) { e.fired = true; if (e.k === 'space') i.jump = true; if (e.k === 'pulse') i.pulse = true; if (e.k === 'roll') i.trick = { type: 'roll', dir: e.arg[0] || 1 }; if (e.k === 'flip') i.trick = { type: 'flip', dir: e.arg[0] || 1 }; if (e.k === 'spin') i.trick = { type: 'spin', dir: 1 }; } } i.move.set(x.x, x.y); if (i.move.lengthSq() > 1) i.move.normalize(); };
  };
  const api = {
    booted: false, engine, ctx, THREE,
    async load(id: RealmId) { await engine.enter(id); },
    /** start a journey; keep calling run()/step() to live through it */
    travel(id: RealmId, o?: any) { void engine.travel(id, o); },
    size(w: number, h: number) { engine.quality.dynamic = false; engine.quality.maxPixels = 1e9; engine.resize({ w, h, dpr: 1 }); },
    input: parseInput,
    async step(seconds: number, dt = 1 / 60) { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) { engine.tick(dt, false); if (i % 30 === 29) await nap(); } },
    async run(seconds: number, dt = 1 / 60) { const n = Math.max(1, Math.round(seconds / dt)); for (let i = 0; i < n; i++) { engine.r.info.reset(); engine.tick(dt, true); await nap(); } },
    /** render n frames of frozen time so that TAA, AO, SSR and volumetrics converge */
    async still(n = 14) { engine.pipeline.accumulate = Math.max(n, 16); for (let i = 0; i < n; i++) { engine.r.info.reset(); engine.tick(0, true); await nap(); } engine.pipeline.accumulate = 0; },
    view(v: string | View) { const V = typeof v === 'string' ? ctx.realm!.views[v] : v; if (!V) throw new Error(`no view "${v}"; have: ${Object.keys(ctx.realm!.views).join(', ')}`); engine.applyView(V); return V; },
    views() { return Object.keys(ctx.realm!.views); },
    debug(v: string) { engine.pipeline.view = v; },
    grab(type = 'image/png', q = 0.92) { return engine.canvas.toDataURL(type, q); },
    stats() { const i = engine.r.info; const gl = engine.r.getContext(); return { calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, programs: i.programs?.length, textures: i.memory.textures, geometries: i.memory.geometries, glError: gl.getError(), shaderErrors: (window as any).__shaderErrors ?? 0, internal: [engine.pipeline.w, engine.pipeline.h], player: { mode: ctx.player.mode, speed: +ctx.player.speed.toFixed(1), pos: ctx.player.pos.toArray().map(x => +x.toFixed(1)), flow: +ctx.player.flow.toFixed(2) } }; },
  };
  return api;
}
