/**
 * The rider's halo, drawn flat. It is the whole interface: the stick, the buttons, the shutter, the dial and the menu
 * are cut from this one figure. The ratios are those of src/rider/halo.ts, where the calendar ring is 0.300 m; here it
 * is 100: 120 ticks inside it, eight processional crosses and eight short rays around it.
 */
import { TAU } from '../core/math';
export const RING = 100, TICK = { out: 98.8, small: 96.7, mid: 95.5, big: 93.3 }, CROSS = 114.7, RAY = 131, SHORT = 115;
const n = (v: number) => (Math.round(v * 100) / 100).toString();
/** point at radius r and angle a (clockwise from the top), `x` to the side */
export const at = (r: number, a: number, x = 0): [number, number] => [r * Math.sin(a) + x * Math.cos(a), -r * Math.cos(a) + x * Math.sin(a)];
const pt = (r: number, a: number, x = 0) => at(r, a, x).map(n).join(' ');
const line = (...p: string[]) => 'M' + p.join('L');
export const circle = (r: number, a = 0, d = 0) => { const [x, y] = at(d, a); return `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`; };
/** engraving of the calendar ring: every fifth tick longer, every tenth longest. `from`, `to` in ticks */
export const ticks = (count = 120, from = 0, to = count - 1, big = 10, mid = 5) => { let s = ''; for (let i = from; i <= to; i++) { const a = (i / count) * TAU, k = ((i % big) + big) % big === 0 ? TICK.big : ((i % mid) + mid) % mid === 0 ? TICK.mid : TICK.small; s += line(pt(k, a), pt(TICK.out, a)); } return s; };
/** the crown: a processional cross on every second ray */
export const crosses = (() => { let s = ''; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; s += line(pt(101, a), pt(110.8, a)) + line(pt(118.6, a), pt(128, a)) + line(pt(CROSS, a, -6.8), pt(CROSS, a, -3.9)) + line(pt(CROSS, a, 3.9), pt(CROSS, a, 6.8)) + circle(3.9, a, CROSS); for (const q of [-1, 1]) s += line(pt(112.5, a, q * 6.8), pt(CROSS, a, q * 8.2), pt(116.8, a, q * 6.8)) + line(pt(105.2, a), pt(107.5, a, q * 2.4), pt(110, a)); s += line(pt(120.8, a, -2.1), pt(122.7, a), pt(120.8, a, 2.1)); } return s; })();
export const rays = (() => { let s = ''; for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; s += line(pt(101, a), pt(SHORT, a)); } return s; })();
/** for small sizes: ring, eight strokes */
export const spikes = (r0 = 108, r1 = 124, count = 8, turn = 0) => { let s = ''; for (let i = 0; i < count; i++) { const a = ((i + turn) / count) * TAU; s += line(pt(r0, a), pt(r1, a)); } return s; };

/** one light of the rose window: a drop between the oculus and the ring. Points outward from the centre, turned by `a` */
export const PETAL = { mid: 60, r: 27.4, tip: 25.5 };
export function petal(a: number, inset = 0): [number, number][] {
  const r = PETAL.r - inset, tip = PETAL.tip + inset * 1.35, f = Math.asin(r / (PETAL.mid - tip)), N = 44, o: [number, number][] = [at(tip, a)]; // f: half the opening at the tip; its sides touch the round end
  for (let i = 0; i <= N; i++) { const w = -(Math.PI / 2 + f) + (i / N) * (Math.PI + 2 * f); o.push(at(PETAL.mid + r * Math.cos(w), a, r * Math.sin(w))); } return o;
}
export const path = (p: [number, number][]) => 'M' + p.map(q => `${n(q[0])} ${n(q[1])}`).join('L') + 'Z';
/** r = cos 2θ: one leaf for every song */
export const leaf = (R: number, a = 0) => { let d = ''; for (let i = 0; i <= 30; i++) { const t = (i / 30 - 0.5) * (Math.PI / 2); d += (i ? 'L' : 'M') + pt(R * Math.cos(2 * t), a + t); } return d + 'Z'; };
/** ring and eight strokes, for the smallest sizes */
export const mini = (r: number) => `<g transform="scale(${r / 100})"><path d="${circle(100)}"/><path d="${spikes(118, 150)}"/></g>`;
