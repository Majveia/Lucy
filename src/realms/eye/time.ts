import { clamp, lerp, smooth, smoother } from '../../core/math';

/**
 * One number drives the whole of the Eye: seconds since the fall began.
 * The score starts its clock 50 ms after 'eye.enter' and runs at 112 bpm, so every rib stands exactly where the rider is on a beat.
 */
export const BEAT = 60 / 112, BAR = BEAT * 4, LEAD = 0.05, RIB = 40;
export const T = {
  thread: 9.4, point: 11.4, gone: 12.4, rose: 14.5,
  nave: LEAD + 8 * BAR, build: LEAD + 38 * BAR, open: LEAD + 43 * BAR, drop: LEAD + 46 * BAR,
  calm: LEAD + 46 * BAR + 9, notice: LEAD + 46 * BAR + 27.4, fall: LEAD + 46 * BAR + 32, silence: 141.0, end: 145.0,
} as const;
export const CRUISE = RIB / BEAT;

/** just before the drop the eye shuts: 1 while everything holds its breath, 0 again when it tears open */
export const breath = (t: number) => (t < T.drop - 2 || t >= T.drop ? 0 : smoother(T.drop - 1.62, T.drop - 1.02, t) * (1 - smooth(T.drop - 0.24, T.drop - 0.03, t)));
/** metres per second along the axis */
export function speedAt(t: number) {
  if (t < T.nave) return lerp(26, CRUISE, smoother(11, T.nave, t));
  if (t < T.build) return CRUISE;
  if (t < T.drop) return CRUISE * (1 + 2.6 * Math.pow((t - T.build) / (T.drop - T.build), 1.6)) * (1 - 0.90 * breath(t)); // in front of the closed eye the fall holds its breath
  if (t < T.notice) return 13 + 170 * Math.exp(-(t - T.drop) / 1.7);
  return lerp(13, 0, smooth(T.notice, T.silence - 1, t));
}
const N = 200, K = Math.ceil(T.end * N) + 2; const table = new Float64Array(K); for (let i = 1; i < K; i++) table[i] = table[i - 1] + (speedAt((i - 1) / N) + speedAt(i / N)) / (2 * N);
/** metres fallen after t seconds */
export function fallen(t: number) { const x = clamp(t * N, 0, K - 1.001), i = Math.floor(x); return table[i] + (table[i + 1] - table[i]) * (x - i); }
/** the world is centred on the journey so that no coordinate gets large */
export const Z0 = Math.round(fallen(T.end) / 2), zAt = (t: number) => Z0 - fallen(t), ZN = zAt(T.nave), BARM = RIB * 4;

/** songs lead one after another, then all four are woven. In bars since the first rib */
export const SECT = [6, 8, 12, 14, 18, 20, 23.6, 25.2] as const;
export type W4 = [number, number, number, number];
/** weight of nave, sea, garden, dunes at bar b, and how far they are woven */
export function leadAt(b: number): W4 { const y = smooth(SECT[0], SECT[1], b), z = smooth(SECT[2], SECT[3], b), w = smooth(SECT[4], SECT[5], b), v = wovenAt(b); return [1 - y, y * (1 - z), z * (1 - w), w * (1 - v)]; }
export const wovenAt = (b: number) => smooth(SECT[6], SECT[7], b);
const one = (k: number): W4 => [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0, k === 3 ? 1 : 0];
const mix4 = (a: W4, b: W4, t: number): W4 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
const add = (a: W4, b: W4, t: number): W4 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t, a[3] + b[3] * t];

/** where the light-drawings hang: bar (they stand at its end), side, name. Four chapters, a remembering, and the child */
export const HANG: [number, number, string][] = [
  [1, 1, 'hands'], [2, -1, 'mother'], [3, 1, 'fire'], [4, -1, 'boat'], [5, 1, 'stone'],
  [8, -1, 'stele'], [9, 1, 'weaving'], [10, -1, 'church'], [11, 1, 'astrolabe'],
  [14, -1, 'sextant'], [15, 1, 'telescope'], [16, -1, 'kora'], [17, 1, 'dancers'],
  [20, -1, 'dish'], [21, 1, 'rocket'], [22, -1, 'footprint'],
  [24, 1, 'mother'], [24, -1, 'hands'], [25, 1, 'boat'], [25, -1, 'kora'], [26, 1, 'dancers'], [26, -1, 'fire'], [28, 1, 'child'],
];
export interface Pane { z: number; t: number; side: number; name: string }
export const PANES: Pane[] = HANG.map(([bar, side, name]) => ({ side, name, z: ZN - (bar + 1) * BARM + 7, t: T.nave + (bar + 1) * BAR }));

/** every rib of the nave: `w` its own song, `s` what the walls are made of there, `kl`/`kr` how far the wall steps back (a chapel with a pane) */
export interface Rib { t: number; z: number; len: number; major: number; seed: number; w: W4; s: W4; kl: number; kr: number; cl: number; cr: number }
export const RIBS: Rib[] = [];
{
  const at: [number, number][] = []; for (let b = 0; b < 128; b++) at.push([T.nave + b * BEAT, b % 4 === 0 ? 1 : 0]); for (let b = 0; b < 25; b++) at.push([T.build + 2 * BAR + b * BEAT / 2, b % 8 === 0 ? 1 : 0]);
  at.forEach(([t, major], i) => {
    const z = zAt(t), z1 = i + 1 < at.length ? zAt(at[i + 1][0]) : z - 60, bar = i / 4, k = i % 4, v = wovenAt(bar), lead = leadAt(bar); const s = add(lead, one(k), v); let w = s;
    // in every verse the downbeat remembers the songs before it
    if (k === 0 && v < 0.01) { const nBar = Math.round(bar), now = lead.indexOf(Math.max(...lead)); if (lead[now] > 0.98 && now > 0) w = mix4(lead, one(nBar % now), 0.94); }
    RIBS.push({ t, z, len: z - z1, major, seed: (i * 0.61803398875) % 1, w, s, kl: 0, kr: 0, cl: 0, cr: 0 });
  });
  for (const [bar, side] of HANG) { const a = bar * 4; for (const j of [a + 2, a + 3]) { if (side < 0) RIBS[j].cl = 1; else RIBS[j].cr = 1; } if (side < 0) RIBS[a + 3].kl = 1; else RIBS[a + 3].kr = 1; }
}
export const NAVE_END = RIBS[RIBS.length - 1].z, Z_IRIS = zAt(T.drop);
/** the nave draws in before it lets go: where that begins and ends (metres from the first rib), and how narrow it gets */
export const SQ = [ZN - zAt(T.build + 0.5 * BAR), ZN - NAVE_END - 60, 0.44] as const;
export const squeeze = (z: number) => lerp(1, SQ[2], smooth(SQ[0], SQ[1], ZN - z));
/** the light at the heart, the only key in the whole flight: how many metres ahead of her it hangs, how strong it is, how large (m), how far it reaches (m), how much the dust takes of it */
export function heartAt(t: number) {
  const k = clamp((t - T.build) / (T.drop - T.build)), b = (t - T.nave) / BAR; const d = lerp(lerp(160, 122, smooth(SECT[0], SECT[1], b)), 104, smooth(SECT[4], SECT[6], b));
  return { d, power: smooth(T.rose + 0.9, T.nave + 0.6, t) * lerp(lerp(lerp(2.5, 1.95, smooth(SECT[0], SECT[1], b)), 2.35, smooth(SECT[1], SECT[6], b)), 3.4, smooth(0.0, 0.6, k)), size: lerp(lerp(4.2, 8.4, smooth(T.nave, T.build, t)), 16, smooth(0.05, 0.6, k)), reach: lerp(lerp(66, 47, smooth(SECT[0], SECT[1], b)), 90, smooth(SECT[4], SECT[6] + 6, b)), dust: lerp(lerp(1.25, 1.1, smooth(SECT[0], SECT[1], b)), 1.5, smooth(SECT[1], SECT[6] + 6, b)) };
}
export { clamp, lerp, smooth, smoother };
