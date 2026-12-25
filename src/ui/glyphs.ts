/** How the hands learn it: the ring shows it with its own bead, and one word stands beside it. Nothing is explained anywhere else. */
import { TAU, clamp, lerp, smooth, smoother } from '../core/math';
import { GOLD, INK } from './dom';
export type Act = 'move' | 'look' | 'surge' | 'sing' | 'leap' | 'dive' | 'roll' | 'photo' | 'skip';
export type Device = 'mouse' | 'touch' | 'pad';
/** `name`: the act itself, in gold. `how`: at most four words. `keys`: what stands inside the ring: one in the middle, two left and right, four like the points of a compass; 'mouse' and 'click' are drawn */
export interface Lesson { name: string; how: string; keys: string[] }
const L = (name: string, how = '', ...keys: string[]): Lesson => ({ name, how, keys });
export const TEACH: Record<Act, Record<Device, Lesson>> = {
  move: { mouse: L('glide', '', 'W', 'D', 'S', 'A'), touch: L('glide', 'pull with one thumb'), pad: L('glide', 'left stick', 'L') },
  look: { mouse: L('look', '', 'mouse'), touch: L('look', 'with the other thumb'), pad: L('look', 'right stick', 'R') },
  surge: { mouse: L('surge', 'hold', 'shift'), touch: L('surge', 'push past the ring'), pad: L('surge', 'hold', 'RT') },
  sing: { mouse: L('sing', 'click', 'click'), touch: L('sing', 'tap'), pad: L('sing', '', 'X') },
  leap: { mouse: L('leap', 'hold to rise', 'space'), touch: L('leap', 'tap, hold to rise'), pad: L('leap', 'hold to rise', 'A') },
  dive: { mouse: L('dive', 'hold', 'C'), touch: L('dive', 'look down, push on'), pad: L('dive', 'hold', 'LT') },
  roll: { mouse: L('roll', '', 'E', 'Q'), touch: L('roll', 'flick'), pad: L('roll', '', 'RB', 'LB') },
  photo: { mouse: L('photo', '', 'P'), touch: L('photo', 'rest two fingers'), pad: L('photo', '', 'back') },
  skip: { mouse: L('skip', 'press once more'), touch: L('skip', 'tap once more'), pad: L('skip', 'press once more') },
};
export const ACT: [RegExp, Act][] = [[/\bskip\b/i, 'skip'], [/\bsurge\b/i, 'surge'], [/\bdive\b/i, 'dive'], [/\b(leap|jump|hop)\b/i, 'leap'], [/\bsing\b/i, 'sing'], [/\b(roll|flip|trick)\b/i, 'roll'], [/\bphoto\b/i, 'photo'], [/\b(fly|steer|ride|move|glide)\b/i, 'move'], [/\blook\b/i, 'look']];
/** the whole vocabulary for the menu */
export const HANDS: Record<Device, [string, string][]> = {
  mouse: [['glide', 'W A S D'], ['look', 'mouse'], ['surge', 'shift'], ['leap, rise', 'space'], ['dive', 'C'], ['sing', 'click, F'], ['roll, flip', 'Q E, R'], ['photo', 'P']],
  touch: [['glide', 'one thumb'], ['look', 'the other'], ['surge', 'past the ring'], ['sing', 'tap'], ['leap, rise', 'tap twice, hold'], ['roll, flip', 'flick'], ['distance', 'pinch'], ['photo', 'rest two fingers']],
  pad: [['glide', 'left stick'], ['look', 'right stick'], ['surge', 'RT'], ['leap, rise', 'A'], ['dive', 'LT'], ['sing', 'X'], ['roll, flip', 'LB RB, Y'], ['photo', 'back']],
};

/** one moment of a gesture: where the bead is, how the ring answers, which key is down */
export interface Show { a: number; d: number; hot: number; fill: number; press: number; wave: number; key: number; /** two fingers */ twin: number }
const hump = (t: number, a: number, b: number, c: number, d: number) => smooth(a, b, t) * (1 - smooth(c, d, t));
/** the bead acts it out, over and over: what the finger does on glass, what happens on a key */
export function play(act: Act, dev: Device, t: number): Show {
  const o: Show = { a: 0, d: 1, hot: 0, fill: 0, press: 0, wave: 0, key: -1, twin: 0 }, glass = dev === 'touch', T = (n: number) => t % n;
  if (act === 'move' && dev === 'mouse') { const q = [0, 1, 0, -1], u = T(4.4) / 1.1, i = Math.floor(u), k = smoother(0.62, 1, u - i); o.a = (lerp(q[i], q[(i + 1) % 4], k) * Math.PI) / 2; o.key = [0, 1, 0, 3][k > 0.5 ? (i + 1) % 4 : i]; o.press = 1 - hump(u - i, 0.6, 0.7, 0.92, 1); }
  else if (act === 'move') { const u = T(3.8); o.d = 0.84 * hump(u, 0.1, 0.6, 3.2, 3.7); o.a = 0.95 * Math.sin(smooth(0.6, 3.2, u) * TAU); }
  else if (act === 'look') { o.a = 1.15 * Math.sin((t * TAU) / 2.8); if (dev === 'pad') o.d = 0.84; }
  else if (act === 'surge' && glass) { const u = T(3.2), k = smoother(0.35, 1, u) * (1 - smooth(2.6, 3, u)); o.d = 0.25 + 1.21 * k; o.hot = smooth(0.7, 1, k); }
  else if (act === 'surge') { const u = T(3.6), k = smoother(1, 1.3, u) * (1 - smooth(2.9, 3.15, u)); o.press = hump(u, 0.2, 0.28, 2.9, 3); o.fill = clamp((u - 0.28) / 0.75) * (1 - smooth(2.9, 3.2, u)); o.a = u < 1.03 ? o.fill * TAU : 0; o.d = 1 + 0.4 * k; o.hot = k; }
  else if (act === 'sing') { const u = T(1.4); o.press = hump(u, 0.16, 0.24, 0.32, 0.5); o.wave = u > 0.24 ? clamp((u - 0.24) / 0.95) : 0; }
  else if (act === 'leap') { const u = T(3.4), hop = clamp((u - 0.24) / 0.56), up = smoother(1.2, 1.7, u) * (1 - smooth(2.7, 2.95, u)); o.press = Math.max(hump(u, 0.14, 0.2, 0.26, 0.4), hump(u, 1.08, 1.16, 2.7, 2.85)); o.d = 1 + 1.5 * hop * (1 - hop) + 0.4 * up; o.fill = clamp((u - 1.16) / 0.95) * (1 - smooth(2.7, 3, u)); }
  else if (act === 'dive' && glass) { const u = T(3); o.d = 0.9 * hump(u, 0.2, 0.9, 2.5, 2.9); }
  else if (act === 'dive') { const u = T(3), k = smoother(0.3, 1.25, u) * (1 - smooth(2.4, 2.8, u)); o.press = hump(u, 0.2, 0.28, 2.4, 2.5); o.d = 1 - 2.36 * k; }
  else if (act === 'roll' && glass) { const u = T(2), k = smoother(0.35, 0.75, u); o.a = Math.PI / 2; o.d = -0.7 + 2.1 * k; o.hot = 0.8 * k * (1 - smooth(1.4, 1.8, u)); }
  else if (act === 'roll') { const u = T(4), s = u < 2 ? 1 : -1, v = u % 2, k = smoother(0.25, 1.35, v); o.a = s * k * TAU; o.key = s > 0 ? 0 : 1; o.press = hump(v, 0.16, 0.24, 0.5, 0.62); }
  else if (act === 'photo') { const u = T(2.6), k = clamp((u - 0.35) / 0.9) * (1 - smooth(2.1, 2.4, u)); o.fill = k; o.press = hump(u, 0.2, 0.3, 1.3, 1.5); if (glass) { o.twin = 1; o.d = 0.36; o.a = Math.PI / 2; } else o.a = u < 1.3 ? k * TAU : 0; }
  else { const u = T(1.8); o.fill = 0.5; o.a = Math.PI + 0.3 * hump(u, 0.3, 0.7, 0.8, 1.3); o.press = 0; }
  return o;
}
/** the key inside its ring */
export function sign(g: CanvasRenderingContext2D, x: number, y: number, r: number, keys: string[], s: Show, al: number) {
  const n = keys.length, k = r / 40; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  keys.forEach((t, i) => {
    const on = s.press > 0.4 && (s.key < 0 || s.key === i), q = (i / n) * TAU, u = n === 1 ? 0 : n === 2 ? (i ? -0.4 : 0.4) * r : Math.sin(q) * r * 0.54, v = n < 4 ? 0 : -Math.cos(q) * r * 0.54, ink = (c: string, o = 1) => `rgba(${c},${(o * al).toFixed(3)})`;
    if (t === 'mouse' || t === 'click') { const w = 9.4 * k, h = 14.4 * k; g.beginPath(); g.roundRect(x - w, y - h, 2 * w, 2 * h, w); g.strokeStyle = ink(INK); g.lineWidth = 1.7; g.stroke(); if (t === 'click') { g.save(); g.clip(); g.fillStyle = ink(GOLD, on ? 1 : 0.7); g.fillRect(x - w, y - h, w - 0.9, h * 0.86); g.restore(); g.beginPath(); g.moveTo(x - w, y - h * 0.14); g.lineTo(x + w, y - h * 0.14); g.stroke(); } g.beginPath(); g.moveTo(x, y - h); g.lineTo(x, y - h * (t === 'click' ? 0.14 : 0.34)); g.stroke(); return; }
    const px = (n === 4 ? 16.5 : n === 2 ? 18 : t.length === 1 ? 25 : t.length === 2 ? 20 : 16.5) * k; g.font = `500 ${px.toFixed(1)}px "Lucy Tools",sans-serif`; g.strokeStyle = ink('7,4,2', 0.7); g.lineWidth = 3; g.strokeText(t, x + u, y + v + px * 0.355); g.fillStyle = on ? ink('255,222,170') : ink(INK, 0.95); g.fillText(t, x + u, y + v + px * 0.355);
  });
}
