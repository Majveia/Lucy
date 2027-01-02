/**
 * The figure everything is cut from: a ring, 120 ticks inside its edge, one bead of gold on it. The ratios are those of the halo
 * on her back (src/rider/halo.ts, where the ring is 0.300 m). `rim()` is the one hand that draws it, from the mark in the corner
 * to the menu, under the thumb, round every button, round a key in a hint, round the shutter. The bead is the player: it points,
 * it is pulled, it shows how a thing is done, and past the edge it burns. The same strokes as SVG paths are here for the few
 * places that never move: "begin" and the map.
 */
import { TAU, clamp, lerp, smooth } from '../core/math';
import { GOLD, INK } from './dom';
/** the one line weight of everything that is drawn inside a ring: flower, cross, note, arrow, frame */
export const LINE = 1.8;
export const RING = 100, TICK = { out: 98.8, small: 96.7, mid: 95.5, big: 93.3 };
const n = (v: number) => (Math.round(v * 100) / 100).toString();
/** point at radius r and angle a (clockwise from the top), `x` to the side */
export const at = (r: number, a: number, x = 0): [number, number] => [r * Math.sin(a) + x * Math.cos(a), -r * Math.cos(a) + x * Math.sin(a)];
const pt = (r: number, a: number, x = 0) => at(r, a, x).map(n).join(' ');
const line = (...p: string[]) => 'M' + p.join('L');
export const circle = (r: number, a = 0, d = 0) => { const [x, y] = at(d, a); return `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`; };
/** engraving of the calendar ring: every fifth tick longer, every tenth longest. `from`, `to` in ticks */
export const ticks = (count = 120, from = 0, to = count - 1, big = 10, mid = 5) => { let s = ''; for (let i = from; i <= to; i++) { const a = (i / count) * TAU, k = ((i % big) + big) % big === 0 ? TICK.big : ((i % mid) + mid) % mid === 0 ? TICK.mid : TICK.small; s += line(pt(k, a), pt(TICK.out, a)); } return s; };
/** one light of the rose window: a drop between the oculus and the ring. Points outward from the centre, turned by `a` */
export const PETAL = { mid: 60.4, r: 28.6, tip: 23.5 };
export function petal(a: number, inset = 0): [number, number][] {
  const r = PETAL.r - inset, tip = PETAL.tip + inset * 1.35, f = Math.asin(r / (PETAL.mid - tip)), N = 44, o: [number, number][] = [at(tip, a)]; // f: half the opening at the tip; its sides touch the round end
  for (let i = 0; i <= N; i++) { const w = -(Math.PI / 2 + f) + (i / N) * (Math.PI + 2 * f); o.push(at(PETAL.mid + r * Math.cos(w), a, r * Math.sin(w))); } return o;
}
/** r = cos 2θ: one leaf for every song */
export const leaf = (R: number, a = 0) => { let d = ''; for (let i = 0; i <= 30; i++) { const t = (i / 30 - 0.5) * (Math.PI / 2); d += (i ? 'L' : 'M') + pt(R * Math.cos(2 * t), a + t); } return d + 'Z'; };
/** the bead for a drawing in SVG. `k`: its radius on a ring of 100 */
export const pearl = (k = 9, a = 0) => { const [x, y] = at(100, a); return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(k)}" class="bead"/>`; };
/** a ring that takes aim: four strokes inwards. For the smallest sizes */
export const mini = (r: number) => `<g transform="scale(${r / 100})"><path d="${circle(100)}"/><path d="M0-100V-70M100 0H70M0 100V70M-100 0H-70"/></g>`;

// ------------------------------------------------------------------ the hand that draws it, on any canvas and at any size
type G = CanvasRenderingContext2D; const rgba = (c: string, a: number) => `rgba(${c},${a.toFixed(3)})`, turnTo = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** how large the bead sits on a ring of radius r */
export const beadOf = (r: number) => Math.min(7.6, 1.24 * Math.pow(Math.max(r, 1), 0.36));
export interface Rim {
  r: number; /** opacity of the whole figure */ al?: number;
  /** the bead: angle clockwise from the top, distance from the middle (1: on the edge), size in px, opacity */ a?: number; d?: number; b?: number; ba?: number;
  /** how much of its light falls on edge and engraving */ lit?: number; /** past the edge it burns */ hot?: number;
  /** share of the edge that has turned gold, clockwise from `from` */ fill?: number; from?: number;
  /** share of the ticks that are gold */ gauge?: number;
  /** darkness of the glass inside, strength and turn of the engraving, a wave that leaves the edge (0..1) */ plate?: number; cut?: number; turn?: number; wave?: number;
  /** a lesson leaves its way behind as dots: from this distance to where the bead is now */ trail?: number;
  /** the bead has left the edge: where it is, from the middle, and the way it points */ at?: [number, number]; aim?: number;
}
/** the edge: cream, and gold where the bead is near */
export function edge(g: G, x: number, y: number, r: number, al: number, a: number, lit: number, w = 1.6) {
  g.lineCap = 'round'; const ink = (c: string, o: number, l: number) => { g.strokeStyle = rgba(c, o * al); g.lineWidth = l; g.stroke(); }; g.beginPath(); g.arc(x, y, r, 0, TAU); ink('0,0,0', 0.16, w + 4.6); ink('0,0,0', 0.28, w + 1.9); ink(INK, 0.94, w); if (lit < 0.01) return;
  const h = clamp(44 / r + 0.1, 0.16, 1.15), L = r * Math.sin(h), cx = x + r * Math.sin(a), cy = y - r * Math.cos(a), tx = Math.cos(a) * L, ty = Math.sin(a) * L, q = g.createLinearGradient(cx - tx, cy - ty, cx + tx, cy + ty); q.addColorStop(0, rgba(GOLD, 0)); q.addColorStop(0.5, rgba(GOLD, Math.min(1, lit) * al)); q.addColorStop(1, rgba(GOLD, 0)); g.beginPath(); g.arc(x, y, r, a - Math.PI / 2 - h, a - Math.PI / 2 + h); g.strokeStyle = q; g.lineWidth = w + 0.9; g.stroke();
}
/** the engraving: every tenth tick long, every fifth half as long. A small ring shows fewer of the same ticks, never others */
export function cut(g: G, x: number, y: number, r: number, al: number, a: number, lit: number, turn = 0, gold = -1) {
  if (al < 0.01) return; const k = clamp(0.36 + r / 230, 0.42, 1), r1 = r - 1.2 - 2.8 * k, len = [11, 7.5, 5, 5], base = [0.72, 0.6, 0.5, 0.42].map(v => v * lerp(0.62, 1, smooth(20, 30, r))), lod = [1, Math.max(1 - smooth(26, 38, r), smooth(60, 96, r)), smooth(30, 46, r), smooth(65, 141, r)], kind = (i: number) => (i % 10 === 0 ? 0 : i % 5 === 0 ? 1 : i % 2 === 0 ? 2 : 3); g.lineCap = 'round';
  const tick = (i: number, l: number) => { const q = (i / 120) * TAU + turn, s = Math.sin(q), c = Math.cos(q); g.moveTo(x + s * r1, y - c * r1); g.lineTo(x + s * (r1 - l * k), y - c * (r1 - l * k)); };
  for (let c = 0; c < 4; c++) { if (lod[c] < 0.02) continue; g.beginPath(); for (let i = 0; i < 120; i++) if (kind(i) === c) tick(i, len[c]); g.strokeStyle = rgba(INK, base[c] * lod[c] * al); g.lineWidth = c ? 1.05 : 1.3; g.stroke(); }
  if (gold > 0) { g.beginPath(); for (let i = 0; i < 120 && i < gold * 120 - 0.5; i++) if (lod[kind(i)] > 0.5) tick(i, len[kind(i)]); g.strokeStyle = rgba(GOLD, 0.95 * al); g.lineWidth = 1.8; g.stroke(); }
  if (lit > 0.03) { const w = clamp(22 / r, 0.09, 0.6); for (let i = 0; i < 120; i++) { const c = kind(i), d = turnTo((i / 120) * TAU + turn - a), o = lod[c] * lit * Math.exp(-(d * d) / (2 * w * w)); if (o < 0.05) continue; g.beginPath(); tick(i, len[c]); g.strokeStyle = rgba(o > 0.3 ? GOLD : INK, Math.min(1, o) * al); g.lineWidth = 1.15 + 0.5 * o; g.stroke(); } }
}
/** a drop of light. `hot`: it burns and gets a point in the direction it flies to */
export function bead(g: G, x: number, y: number, b: number, al = 1, hot = 0, a = 0) {
  if (al < 0.01) return; const R = b * (3 + 2 * hot), w = g.createRadialGradient(x, y, b * 0.5, x, y, R); w.addColorStop(0, rgba(GOLD, 0.55 * al)); w.addColorStop(0.4, rgba(GOLD, 0.17 * al)); w.addColorStop(1, rgba(GOLD, 0)); g.fillStyle = w; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
  const p = 2 - 1.12 * hot, S = Math.sin(a), C = Math.cos(a); g.beginPath(); for (let i = 0; i < 40; i++) { const t = (i / 40) * TAU, c = Math.cos(t), s = Math.sin(t), l = b / Math.pow(Math.pow(Math.abs(c), p) + Math.pow(Math.abs(s), p), 1 / p), side = s * l * (1 - 0.1 * hot), out = c * l * (c > 0 ? 1 + 1.7 * hot : 1 + 0.55 * hot), u = x + out * S + side * C, v = y - out * C + side * S; if (i) g.lineTo(u, v); else g.moveTo(u, v); } g.closePath();
  g.lineJoin = 'round'; g.strokeStyle = rgba('24,12,3', 0.5 * al); g.lineWidth = 2.2; g.stroke(); const q = g.createRadialGradient(x - b * 0.3, y - b * 0.38, b * 0.05, x, y, b * (1.2 + 1.4 * hot)); q.addColorStop(0, rgba('255,248,232', al)); q.addColorStop(0.45, rgba(GOLD, al)); q.addColorStop(1, rgba('226,150,72', al)); g.fillStyle = q; g.fill();
}
/**
 * The heart of the instrument, one curve for everything it can be: r = cos(2t)^p, four times round. With p = 1 it is the flower, a leaf for every song. Towards p = 0
 * the leaves widen until they touch and are one disc: the shutter. Towards p = 40 they close to four needles: turned by half a right angle, the cross of the way out.
 */
export interface Heart { p?: number; turn?: number; al?: number; /** 0 gold .. 1 cream */ pale?: number; /** songs that are awake: their leaf is full */ full?: boolean[]; /** how full the disc is */ disc?: number; w?: number }
const HN = 22, LOBE = Array.from({ length: 2 * HN + 1 }, (_, j) => { const t = (Math.PI / 4) * Math.sin(((j / HN - 1) * Math.PI) / 2); const c = Math.cos(2 * t); return [t, c < 1e-6 ? 0 : c] as [number, number]; });
export function heart(g: G, x: number, y: number, R: number, o: Heart = {}) {
  const p = o.p ?? 1, al = o.al ?? 1, pale = o.pale ?? 0, w = o.w ?? LINE, turn = o.turn ?? 0, mix = (a: number, b: number) => Math.round(lerp(a, b, pale)), ink = `${255},${mix(201, 243)},${mix(131, 221)}`; if (al < 0.01 || R < 0.5) return;
  const lobe = (i: number) => { const a = turn + (i * Math.PI) / 2; LOBE.forEach(([t, c], j) => { const r = R * Math.pow(c, p), u = x + r * Math.sin(a + t), v = y - r * Math.cos(a + t); if (j) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath(); }; g.lineCap = g.lineJoin = 'round';
  if (o.disc) { g.beginPath(); if (p < 0.02) g.arc(x, y, R, 0, TAU); else for (let i = 0; i < 4; i++) lobe(i); g.fillStyle = rgba(ink, o.disc * al); g.fill(); }
  const line = al * clamp(p * 2.5 - 0.35); if (line > 0.01) { for (let i = 0; i < 4; i++) if (o.full?.[i] && p < 8) { g.beginPath(); lobe(i); g.fillStyle = rgba(ink, 0.92 * al * clamp(2 - p / 4)); g.fill(); } g.beginPath(); for (let i = 0; i < 4; i++) lobe(i); g.strokeStyle = rgba('0,0,0', 0.36 * line); g.lineWidth = w + 1.9; g.stroke(); g.strokeStyle = rgba(ink, line); g.lineWidth = w; g.stroke(); }
}
/** past the edge the engraving breaks out and burns */
export function flame(g: G, x: number, y: number, r: number, a: number, hot: number, al = 1) {
  if (hot < 0.02 || al < 0.01) return; g.lineCap = 'round'; const step = 5.6 / r; for (let j = -6; j <= 6; j++) { const f = hot * Math.exp(-(j * j) / 10), q = a + j * step, S = Math.sin(q), C = Math.cos(q), r0 = r + 3.2, r1 = r + 3.6 + (r * 0.16 + 9) * f; g.beginPath(); g.moveTo(x + S * r0, y - C * r0); g.lineTo(x + S * r1, y - C * r1); g.strokeStyle = rgba('24,12,3', 0.45 * al * f); g.lineWidth = 3.6; g.stroke(); g.strokeStyle = rgba(GOLD, al * Math.min(1, 1.25 * f)); g.lineWidth = 1.2 + 1.2 * f; g.stroke(); }
}
/** the glass of a small ring, and a breath of shade round it: it has to hold on snow, in beams and on the floor under the rose */
export function pane(g: G, x: number, y: number, r: number, P: number) { const s = g.createRadialGradient(x, y, r * 0.2, x, y, r * 1.3); s.addColorStop(0, rgba('7,4,2', P * 0.86)); s.addColorStop(0.74, rgba('7,4,2', P)); s.addColorStop(0.8, rgba('7,4,2', P * 0.5)); s.addColorStop(1, rgba('7,4,2', 0)); g.fillStyle = s; g.beginPath(); g.arc(x, y, r * 1.3, 0, TAU); g.fill(); }
/** the whole figure */
export function rim(g: G, x: number, y: number, s: Rim) {
  const { r } = s, al = s.al ?? 1, a = s.a ?? 0, d = s.d ?? 1, hot = s.hot ?? 0, fill = s.fill ?? 0, from = s.from ?? 0, lit = s.lit ?? 0.9; if (al < 0.004) return;
  if (s.plate !== 0) pane(g, x, y, r, (s.plate ?? 0.34) * al);
  edge(g, x, y, r, al, a, lit * (1 - 0.5 * hot)); cut(g, x, y, r, al * (s.cut ?? 1), a, lit, s.turn ?? 0, s.gauge);
  if (fill > 0.004) { g.beginPath(); g.arc(x, y, r, from - Math.PI / 2, from - Math.PI / 2 + Math.min(1, fill) * TAU); g.lineCap = 'round'; g.strokeStyle = rgba(GOLD, 0.24 * al); g.lineWidth = 8; g.stroke(); g.strokeStyle = rgba(GOLD, al); g.lineWidth = 2.7; g.stroke(); }
  if (s.wave) { const w = s.wave; g.beginPath(); g.arc(x, y, r * (1 + 0.42 * (1 - (1 - w) ** 2)), 0, TAU); g.strokeStyle = rgba(GOLD, 0.85 * al * (1 - w) * smooth(0, 0.08, w)); g.lineWidth = 1.6; g.stroke(); }
  flame(g, x, y, r, s.aim ?? (d < 0 ? a + Math.PI : a), hot, al);
  if (s.trail !== undefined) for (let i = 0, n = 5; i < n; i++) { const t = s.trail + ((0.84 - s.trail) * i) / (n - 1), o = al * clamp((d - t - 0.12) * 5) * (0.4 + (0.6 * i) / (n - 1)); if (o < 0.02) continue; g.beginPath(); g.arc(x + Math.sin(a) * r * t, y - Math.cos(a) * r * t, 1.3 + 0.32 * i, 0, TAU); g.strokeStyle = rgba('24,12,3', 0.4 * o); g.lineWidth = 2; g.stroke(); g.fillStyle = rgba(GOLD, o); g.fill(); }
  const [bx, by] = s.at ?? [Math.sin(a) * r * d, -Math.cos(a) * r * d]; bead(g, x + bx, y + by, s.b ?? beadOf(r), al * (s.ba ?? 1), hot, s.aim ?? (d < 0 ? a + Math.PI : a));
}
