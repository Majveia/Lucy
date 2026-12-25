/**
 * The figure everything is cut from: a ring of 100, 120 ticks inside it, one hand on it. The ratios are those of the halo on
 * her back (src/rider/halo.ts, where the ring is 0.300 m). The large instrument itself is drawn in ring.ts; here are the
 * same strokes as SVG paths for the small things: buttons, hints, the emblem of a chapter, "begin".
 */
import { TAU } from '../core/math';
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
export const path = (p: [number, number][]) => 'M' + p.map(q => `${n(q[0])} ${n(q[1])}`).join('L') + 'Z';
/** r = cos 2θ: one leaf for every song */
export const leaf = (R: number, a = 0) => { let d = ''; for (let i = 0; i <= 30; i++) { const t = (i / 30 - 0.5) * (Math.PI / 2); d += (i ? 'L' : 'M') + pt(R * Math.cos(2 * t), a + t); } return d + 'Z'; };
/** the hand: a nib outside the ring, a line through its engraving. `k`: size, 1 for a ring of 100 px */
export const hand = (k = 1, a = 0) => `<g class="hand" transform="rotate(${n((a * 360) / TAU)})"><path d="M0 ${n(-100 + 15 * k)}V${n(-100 - 3 * k)}"/><path d="M0 ${n(-101.5 * 1 - 0 * k)}L${n(4.6 * k)} ${n(-100 - 8.5 * k)}L0 ${n(-100 - 14 * k)}L${n(-4.6 * k)} ${n(-100 - 8.5 * k)}Z" class="nib"/></g>`;
/** a ring that takes aim: four strokes inwards. For the smallest sizes */
export const mini = (r: number) => `<g transform="scale(${r / 100})"><path d="${circle(100)}"/><path d="M0-100V-70M100 0H70M0 100V70M-100 0H-70"/></g>`;
