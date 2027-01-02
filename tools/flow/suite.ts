/** The questions we ask the controller, with the numbers we want back. */
import { HZ, at, diff, lens, max, mean, min, reaction, simulate, slice, unwrap, type Mods, type Run, type Scenario, type Series, type Step } from './bench';

export { simulate, HZ, lens, at } from './bench';
export interface Check { group: string; name: string; value: number; unit: string; lo?: number; hi?: number; digits?: number }
export interface Panel { title: string; unit: string; y: number[][]; t: number[][]; lo?: number; hi?: number; band?: [number, number]; zero?: boolean }
export interface Card { id: string; title: string; note: string; panels: Panel[] }
const deg = 180 / Math.PI;
const W: Step[] = [[0, 'down', 'KeyW']];
const run = (M: Mods, sc: Scenario, hz = 120) => simulate(M, sc, HZ(hz));
const first = (s: Series, k: string, v: number, from = 0) => { for (let i = 0; i < s.t.length; i++) if (s.t[i] >= from && s[k][i] >= v) return s.t[i]; return Infinity; };
const turnRate = (s: Series) => diff(s.t, unwrap(s.head));
/** hold jump-free pumping: press on the way down, let go on the way up */
const pump = (key: string) => (r: Run) => { const { player, input, win } = r; const b = input.begin.bind(input); let on = false; input.begin = (dt: number) => { const down = player.vel.y < -0.8; if (down !== on) { on = down; win.key(key, down); } b(dt); }; };

export const scenarios: Record<string, Scenario> = {
  start: { world: 'flat', seconds: 7, steps: [...W, [4, 'up', 'KeyW']] },
  surge: { world: 'flat', seconds: 10, steps: [...W, [3, 'down', 'ShiftLeft'], [7, 'up', 'ShiftLeft']] },
  slalom: { world: 'flat', seconds: 11, steps: [...W, [2.5, 'down', 'KeyD'], [4, 'up', 'KeyD'], [4, 'down', 'KeyA'], [5.5, 'up', 'KeyA'], [5.5, 'down', 'KeyD'], [6.6, 'up', 'KeyD'], [6.6, 'down', 'KeyA'], [7.7, 'up', 'KeyA'], [9, 'down', 'KeyS']] },
  mouse90: { world: 'flat', device: 'mouse', seconds: 7, steps: [...W, [3, 'mouse', -748, 0, 0.25]] },
  dunes: { world: 'dunes', seconds: 20, steps: W },
  duneSurge: { world: 'dunes', seconds: 16, steps: [...W, [2, 'down', 'ShiftLeft']] },
  dunePump: { world: 'dunes', seconds: 20, steps: [...W, [2, pump('KeyC')]] },
  chop: { world: 'chop', seconds: 14, steps: W },
  test: { world: 'test', seconds: 20, steps: [...W, [5, 'down', 'KeyD'], [7, 'up', 'KeyD'], [9, 'down', 'ShiftLeft'], [13, 'up', 'ShiftLeft'], [15, 'down', 'KeyA'], [16.5, 'up', 'KeyA']] },
  pipe: { world: 'pipe', seconds: 16, steps: [...W, [2, 'down', 'KeyD'], [2.9, 'up', 'KeyD'], [4.4, 'down', 'KeyA'], [6.0, 'up', 'KeyA'], [7.8, 'down', 'KeyD'], [9.4, 'up', 'KeyD'], [11.2, 'down', 'KeyA'], [12.8, 'up', 'KeyA']] },
  space: { world: 'space', device: 'mouse', pos: [0, 0, 0], seconds: 14, steps: [...W, [3, 'mouse', -748, 0, 0.3], [5, 'down', 'ShiftLeft'], [8, 'mouse', 500, -250, 0.6], [10, 'up', 'ShiftLeft'], [11, 'down', 'KeyS']] },
  sea: { world: 'sea', seconds: 14, steps: [...W, [3, 'down', 'KeyC'], [4.4, 'up', 'KeyC'], [4.4, 'down', 'Space'], [5.6, 'up', 'Space'], [8.5, 'down', 'KeyC'], [9.2, 'up', 'KeyC']] },
  hop: { world: 'flat', seconds: 7, steps: [...W, [2.5, 'down', 'Space'], [2.58, 'up', 'Space'], [4.5, 'down', 'Space'], [5.5, 'up', 'Space']] },
  wall: { world: 'wall', seconds: 9, steps: W },
  columns: { world: 'columns', pos: [0.4, 0.7, 0], seconds: 12, steps: W },
  corner: { world: 'corner', pos: [1, 0.7, 0], seconds: 10, steps: W },
  edge: { world: 'edge', seconds: 26, steps: W },
  ceiling: { world: 'ceiling', device: 'mouse', pitch: 0.6, seconds: 12, steps: [...W, [0.2, 'down', 'Space']] },
};

export function checks(M: Mods): Check[] {
  const C: Check[] = []; const add = (group: string, name: string, value: number, unit: string, lo?: number, hi?: number, digits = 1) => C.push({ group, name, value, unit, lo, hi, digits });
  // --- press to picture, one frame of waiting included
  const cr: Scenario = { world: 'flat', seconds: 4, speed: 26, steps: W };
  for (const hz of [60, 120]) {
    add('reaction', `forward from rest @${hz}`, reaction(M, { world: 'flat', seconds: 1, steps: [] }, [[0, 'down', 'KeyW']], 0.2, hz), 'ms', undefined, 50, 0);
    add('reaction', `carve at cruise @${hz}`, reaction(M, cr, [[0, 'down', 'KeyD']], 3, hz), 'ms', undefined, 50, 0);
    add('reaction', `surge at cruise @${hz}`, reaction(M, cr, [[0, 'down', 'ShiftLeft']], 3, hz), 'ms', undefined, 50, 0);
    add('reaction', `jump at cruise @${hz}`, reaction(M, cr, [[0, 'down', 'Space']], 3, hz), 'ms', undefined, 50, 0);
    add('reaction', `brake at cruise @${hz}`, reaction(M, cr, [[0, 'down', 'KeyS']], 3, hz), 'ms', undefined, 50, 0);
    add('reaction', `mouse look @${hz}`, reaction(M, { ...cr, device: 'mouse' }, [[0, 'mouse', 12, 0, 0.01]], 3, hz), 'ms', undefined, 34, 0);
  }
  // --- getting going
  { const s = run(M, scenarios.start).s; add('speed', 'cruise reached (95 %) on flat', first(s, 'speed', 26 * 0.95), 's', 1.0, 1.4, 2); add('speed', 'coast: speed 3 s after letting go', at(s, 'speed', 7) / 26, '×cruise', 0.45, 0.8, 2); }
  { const s = run(M, { ...scenarios.space, seconds: 3, steps: W }).s; add('speed', 'cruise reached (95 %) in space', first(s, 'speed', 42 * 0.95), 's', 1.0, 1.5, 2); }
  { const s = run(M, scenarios.surge).s; add('speed', 'surge reached (90 %) after pressing', first(s, 'speed', 63) - 3, 's', 1.0, 2.2, 2); add('speed', 'surge: speed 3 s after release', at(s, 'speed', 10) / 26, '×cruise', 1.3, 2.4, 2); }
  { const s = run(M, { world: 'flat', speed: 26, seconds: 5, steps: [...W, [2, 'up', 'KeyW'], [2, 'down', 'KeyS']] }).s; add('speed', 'brake: cruise to a third', first({ t: s.t, v: s.speed.map(x => -x) }, 'v', -26 / 3, 2) - 2, 's', 0.4, 1.3, 2); }
  // --- carving
  for (const [v, lo, hi] of [[8, 2.5, 8], [16, 7, 16], [26, 16, 30], [45, 34, 62], [70, 60, 115]] as const) {
    const s = run(M, { world: 'flat', speed: v, seconds: 5, physics: { cruise: v <= 26 ? 26 : 26, surge: 70 }, steps: [[0, (r: Run) => { r.input.script = (_t: number, i: any) => { i.idle = 0; i.move.set(1, 0).normalize(); const w = v / 26; i.move.set(0.9999, 0); i.move.y = 0; r.player.vel.setLength(v); void w; }; }]] }).s;
    const w = Math.abs(mean(slice({ t: s.t, w: turnRate(s) }, 'w', 2.5, 4.5))); add('carve', `radius at ${v} m/s, full lock`, v / Math.max(w, 1e-4), 'm', lo, hi);
  }
  { const s = run(M, { world: 'flat', speed: 26, seconds: 6, steps: [...W, [1, 'down', 'KeyD'], [3, 'up', 'KeyD']] }).s; const h = unwrap(s.head), i0 = s.t.findIndex(t => t >= 3), after = h.slice(i0).map(x => (h[i0] - x) * deg); const end = after[after.length - 1]; add('wobble', 'heading overshoot after a carve', max(after) - end, '°', undefined, 1); const b = s.bank.slice(i0); add('wobble', 'bank rebound after a carve', (-min(b) / Math.abs(mean(slice(s, 'bank', 2.4, 3)))) * 100, '%', undefined, 14); add('wobble', 'heading settles (within 1°) after release', (() => { for (let i = after.length - 1; i >= 0; i--) if (Math.abs(after[i] - end) > 1) return s.t[i0 + i] - 3; return 0; })(), 's', undefined, 0.7, 2); add('framing', 'rider offset against the turn', mean(slice(s, 'cx', 2, 3)) * -1, 'ndc', 0.08, 0.3, 2); }
  { const s = run(M, scenarios.mouse90).s; const e = unwrap(s.head).map((h, i) => (h - s.yaw[i]) * deg); const i0 = s.t.findIndex(t => t >= 3.25); let settle = 0; for (let i = e.length - 1; i >= i0; i--) if (Math.abs(e[i]) > 6) { settle = s.t[i] - 3.25; break; } add('wobble', 'quarter turn by mouse: board aligned after', settle, 's', undefined, 0.8, 2); add('wobble', 'quarter turn by mouse: overshoot', Math.max(0, max(e.slice(i0))), '°', undefined, 2.5); add('speed', 'quarter turn by mouse: speed kept', min(slice(s, 'speed', 3, 5)) / 26, '×cruise', 0.7, undefined, 2); }
  // --- frame-rate independence: every rate against 120 Hz
  for (const k of ['slalom', 'surge', 'dunes', 'duneSurge', 'test', 'pipe', 'space', 'sea'] as const) {
    const ref = run(M, scenarios[k], 120).s; let worst = 0, off = 0, cam = 0;
    for (const hz of [30, 60, 144]) { const s = run(M, scenarios[k], hz).s; let path = 0; for (let t = 0.25; t < scenarios[k].seconds; t += 0.25) { const v = at(ref, 'speed', t); path += v * 0.25; worst = Math.max(worst, Math.abs(at(s, 'speed', t) - v) / Math.max(v, 13)); off = Math.max(off, Math.hypot(at(s, 'x', t) - at(ref, 'x', t), at(s, 'y', t) - at(ref, 'y', t), at(s, 'z', t) - at(ref, 'z', t)) / Math.max(path, 26)); cam = Math.max(cam, Math.abs(at(s, 'frac', t) - at(ref, 'frac', t)) / at(ref, 'frac', t)); } }
    add('frame rate', `${k}: speed, 30/60/144 against 120`, worst * 100, '%', undefined, 2, 2); add('frame rate', `${k}: position, share of path`, off * 100, '%', undefined, 2, 2); add('frame rate', `${k}: rider size on screen`, cam * 100, '%', undefined, 4, 2);
  }
  // --- stillness
  for (const w of ['flat', 'slope', 'ripple']) { const s = run(M, { world: w, seconds: 6, steps: [] }, 60).s; let px = 0, mv = 0; for (let i = 1; i < s.t.length; i++) if (s.t[i] > 2) { px = Math.max(px, Math.hypot(s.kx0[i] - s.kx0[i - 1], s.ky0[i] - s.ky0[i - 1])); mv = Math.max(mv, Math.hypot(s.x[i] - s.x[i - 1], s.y[i] - s.y[i - 1], s.z[i] - s.z[i - 1]) * 60); } add('rest', `${w}: rider drift`, mv * 1000, 'mm/s', undefined, 5); add('rest', `${w}: largest step on screen in one frame`, px, 'px', undefined, 0.6, 2); }
  { const s = run(M, { world: 'ripple', speed: 26, seconds: 8, steps: W }, 60).s; const d2: number[] = []; for (let i = 2; i < s.t.length; i++) if (s.t[i] > 2) d2.push(Math.abs(s.cy[i] - 2 * s.cy[i - 1] + s.cy[i - 2]) * 540); add('rest', 'cruise over ripples: screen shake', mean(d2), 'px', undefined, 1.2, 2); }
  // --- dunes, crests, pumping
  { const s = run(M, scenarios.dunes).s, u = run(M, scenarios.duneSurge).s, p = run(M, scenarios.dunePump).s; const air = (q: Series, a: number, b: number) => mean(slice(q, 'mode', a, b).map(m => (m === 2 ? 1 : 0))) * 100;
    const v = (q: Series) => mean(slice(q, 'speed', 5, 20)); add('dunes', 'mean speed, just holding forward', v(s) / 26, '×cruise', 1.02, 1.35, 2); add('dunes', 'pumping earns', (v(p) / v(s) - 1) * 100, '%', 12, 45, 0); add('dunes', 'slowest moment at cruise', min(slice(s, 'speed', 3, 20)) / 26, '×cruise', 0.75, undefined, 2); add('dunes', 'air time at cruise', air(s, 3, 20), '%', 8, 45, 0); add('dunes', 'air time at surge', air(u, 4, 16), '%', 25, 80, 0); add('dunes', 'highest flight at surge', max(slice(u, 'height', 4, 16)), 'm', 4, 40); }
  { const r = run(M, { world: 'dunes', seconds: 20, steps: W }); const L = r.events.filter(e => e[1] === 'land'); let good = 0, n = 0; for (const e of L) { const a = at(r.s, 'speed', e[0] - 0.5 - 0.12), b = at(r.s, 'speed', e[0] - 0.5 + 0.45); const sl = at(r.s, 'gz', e[0] - 0.5 + 0.1) - at(r.s, 'gz', e[0] - 0.5); if (sl < 0) { n++; if (b > a) good++; } } add('dunes', 'landings on a down-slope that gain speed', n ? (good / n) * 100 : NaN, '%', 80, undefined, 0); add('dunes', 'landings', L.length, '', 2, undefined, 0); }
  { const s = run(M, { world: 'flat', pos: [0, 22, 0], speed: 20, seconds: 5, steps: W }).s; const i = s.mode.findIndex((m, k) => m === 1 && k > 5); const a = s.speed[Math.max(0, i - 2)], b = min(s.speed.slice(i, i + 40)); add('dunes', '20 m drop onto flat: speed kept', (b / Math.max(a, 1)) * 100, '%', 70, undefined, 0); }
  { const s = run(M, { world: 'sea', seconds: 9, steps: [...W, [3, 'down', 'KeyC'], [3.9, 'up', 'KeyC']] }).s; const i0 = s.mode.findIndex(m => m === 3), i1 = s.mode.findIndex((m, i) => i > i0 && i0 >= 0 && m !== 3); add('dunes', 'sea: a dive let go comes up after', i0 < 0 || i1 < 0 ? NaN : s.t[i1] - 3.9, 's', 0.3, 2.2, 2); add('dunes', 'sea: and leaps out of the water', max(slice(s, 'height', s.t[Math.max(0, i1)], s.t[Math.max(0, i1)] + 1.5)), 'm', 1, 12); }
  // --- never stuck
  { const s = run(M, scenarios.wall).s; const i = s.z.findIndex(z => z < -57.5); const t = i < 0 ? 0 : s.t[i]; add('walls', 'head-on: slowest within 1.5 s', min(slice(s, 'speed', t, t + 1.5)) / 26, '×cruise', 0.35, undefined, 2); const d = (a: number, b: number) => Math.hypot(at(s, 'x', b) - at(s, 'x', a), at(s, 'y', b) - at(s, 'y', a), at(s, 'z', b) - at(s, 'z', a)); add('walls', 'head-on: way made in the next 3 s', d(t, t + 3), 'm', 30, undefined, 0); }
  { const s = run(M, scenarios.columns).s; add('walls', 'through the columns: slowest', min(slice(s, 'speed', 1.5, 12)) / 26, '×cruise', 0.45, undefined, 2); add('walls', 'through the columns: way made', Math.abs(at(s, 'z', 12) - at(s, 'z', 2)), 'm', 120, undefined, 0); }
  { const s = run(M, scenarios.corner).s; const i = s.speed.findIndex((v, k) => k > 30 && s.t[k] > 2 && v < 4); add('walls', 'closed corner: way made after 4 s', Math.hypot(at(s, 'x', 10) - at(s, 'x', 5), at(s, 'y', 10) - at(s, 'y', 5), at(s, 'z', 10) - at(s, 'z', 5)), 'm', 20, undefined, 0); void i; }
  { const s = run(M, scenarios.edge).s; const r = s.x.map((x, i) => Math.hypot(x, s.z[i])); add('edge', 'slowest near the rim', min(slice(s, 'speed', 4, 26)) / 26, '×cruise', 0.85, undefined, 2); add('edge', 'furthest out', (max(r) / 260) * 100, '%', undefined, 106, 0); const L = lens(s); add('edge', 'lens turn rate while it bends', max(L.w.filter((_, i) => s.t[i] > 2)) * deg, '°/s', undefined, 75, 0); const c = run(M, scenarios.ceiling).s; add('edge', 'ceiling (60 m): highest', max(c.y), 'm', 45, 66, 0); add('edge', 'ceiling: slowest', min(slice(c, 'speed', 3, 12)) / 26, '×cruise', 0.7, undefined, 2); }
  // --- composition
  for (const [name, size, rest, full] of [['1920x1080', [1920, 1080], [26, 32], [25, 30]], ['390x844', [390, 844], [18, 27], [18, 28] /* measured standing; crouched at speed he fills 19 to 22 % */], ['844x390', [844, 390], [26, 32], [25, 30]]] as const) {
    const a = run(M, { world: 'flat', seconds: 3, steps: [], size: size as any }).s, b = run(M, { ...scenarios.surge, size: size as any }).s; add('framing', `${name}: rider at rest`, mean(slice(a, 'frac', 2, 3)) * 100, '% height', ...(rest as [number, number])); add('framing', `${name}: rider at cruise`, mean(slice(b, 'frac', 2.5, 3)) * 100, '% height'); add('framing', `${name}: rider at full surge`, mean(slice(b, 'frac', 6, 7)) * 100, '% height', ...(full as [number, number])); add('framing', `${name}: rider centre at rest`, mean(slice(a, 'cy', 2, 3)), 'ndc', -0.3, -0.05, 2); add('framing', `${name}: rider centre at surge`, mean(slice(b, 'cy', 6, 7)), 'ndc', -0.35, -0.05, 2);
    if (name === '1920x1080') { add('framing', 'lens above ground at rest', mean(slice(a, 'lens', 2, 3)), 'm', 1.4, 3, 2); add('framing', 'lens above ground at surge', mean(slice(b, 'lens', 6, 7)), 'm', 0.6, 1.7, 2); add('framing', 'field of view at surge', mean(slice(b, 'fov', 6, 7)), '°', 78, 90, 0); }
  }
  // --- the lens
  for (const k of ['start', 'slalom', 'surge', 'dunes', 'duneSurge', 'chop', 'pipe', 'sea', 'hop', 'wall', 'columns', 'edge'] as const) { const s = run(M, scenarios[k], 60).s, L = lens(s), f = (a: number[]) => a.filter((_, i) => s.t[i] > 0.3); add('lens', `${k}: angular acceleration`, max(f(L.a)), 'rad/s²', undefined, 11); add('lens', `${k}: angular jerk`, max(f(L.j)), 'rad/s³', undefined, 200, 0); add('lens', `${k}: horizon tilt`, max(s.roll.map(Math.abs)) * deg, '°', undefined, 4.5); add('lens', `${k}: rider leaves the safe area`, (s.t.filter((_, i) => Math.abs(s.cx[i]) > 0.55 || s.top[i] > 0.85 || s.bot[i] < -0.92).length / s.t.length) * 100, '% of time', undefined, 0.5); }
  return C;
}

const nice: Record<string, [string, string]> = { slalom: ['Slalom at cruise, keyboard', 'W held; D, A, D, A; then S'], surge: ['Surge on flat ground', 'W held, Shift from 3 s to 7 s'], dunes: ['Long dunes, forward held', '9 m high, 110 m apart'], duneSurge: ['Long dunes at full surge', 'W and Shift held'], dunePump: ['Long dunes, pumped', 'C pressed on every way down'], chop: ['Short dunes', '5 m high, 52 m apart'], pipe: ['Half pipe', 'D and A in turn'], space: ['Open space, mouse', 'quarter turn at 3 s, surge 5 to 10 s, brake at 11 s'], sea: ['Night sea', 'dive at 3 s, breach, short dive at 8.5 s'], hop: ['Hop, then hold to rise', 'tap at 2.5 s, hold at 4.5 s'], wall: ['Head-on into a wall', 'wall at 60 m'], columns: ['Forest of columns', 'no steering at all'], edge: ['The rim of the world', 'radius 260 m, no steering'], start: ['Start and coast', 'W from 0 s to 4 s'], mouse90: ['Quarter turn by mouse', 'at 3 s within 0.25 s'], corner: ['Closed corner', 'two walls at 60 degrees'], test: ['Test realm', 'mixed input'], ceiling: ['Ceiling at 60 m', 'climbing all the way'] };
export function cards(sets: Mods[], only?: string[]): Card[] {
  return Object.keys(scenarios).filter(k => !only || only.includes(k)).map(k => {
    const S = sets.map(M => run(M, scenarios[k], 60).s); const L = S.map(lens); const t = S.map(s => s.t); const P = (title: string, unit: string, f: (s: Series, i: number) => number[], o: Partial<Panel> = {}): Panel => ({ title, unit, t, y: S.map(f), ...o });
    const ok = (v: number) => (Math.abs(v) < 6 ? v : NaN);
    return { id: k, title: nice[k]?.[0] ?? k, note: nice[k]?.[1] ?? '', panels: [
      P('Speed', 'm/s', s => s.speed, { lo: 0 }), P('Height above ride line', 'm', s => s.height.map(h => (Number.isFinite(h) ? h : 0)), { zero: true }), P('Turn rate of travel', 'rad/s', s => turnRate(s).map(ok), { zero: true }), P('Bank of the board', '°', s => s.bank.map(b => b * deg), { zero: true }),
      P('Rider size, share of frame height', '%', s => s.frac.map(f => f * 100), { lo: 0, band: [14, 32] }), P('Rider centre, horizontal', 'ndc', s => s.cx, { lo: -0.6, hi: 0.6, zero: true }), P('Rider centre, vertical', 'ndc', s => s.cy, { lo: -0.8, hi: 0.4, zero: true }), P('Lens distance', 'm', s => s.dist, { lo: 0 }),
      P('Lens height above ground', 'm', s => s.lens, { lo: 0 }), P('Lens turn rate', 'rad/s', (_, i) => L[i].w, { lo: 0 }), P('Lens angular jerk', 'rad/s³', (_, i) => L[i].j, { lo: 0 }), P('Field of view', '°', s => s.fov)] };
  });
}
