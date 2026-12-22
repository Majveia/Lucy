/** Small drawings of what the hands should do, on the device they are holding. Everything is a hairline; gold is the part that matters. */
export type Act = 'move' | 'surge' | 'sing' | 'leap' | 'dive' | 'roll' | 'photo';
export type Device = 'mouse' | 'touch' | 'pad';
const key = (x: number, y: number, w: number, h: number, t = '', c = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.2" class="${c}"/>${t ? `<text x="${x + w / 2}" y="${y + h / 2 + 2.6}" class="${c}">${t}</text>` : ''}`;
const dot = (x: number, y: number, c = '', r = 2.3) => `<circle cx="${x}" cy="${y}" r="${r}" class="fill ${c}"/>`; const ring = (x: number, y: number, r: number, c = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`;
const arc = (x: number, y: number, r: number, a: number, b: number, c = '') => { const p = (d: number) => `${(x + r * Math.cos((d * Math.PI) / 180)).toFixed(2)} ${(y + r * Math.sin((d * Math.PI) / 180)).toFixed(2)}`; return `<path d="M${p(a)}A${r} ${r} 0 0 1 ${p(b)}" class="${c}"/>`; };
const pull = (x: number, t: string) => `<path d="M${x - 8} 30v-10c0-7 4-11 9-11 5 0 7 3 7 8v13z" class="hot"/><text x="${x}" y="25" class="hot">${t}</text>`; const face = (t: string) => ring(32, 20, 10, 'hot') + `<text x="32" y="23" class="hot big">${t}</text>`;
const mouse = (left: boolean) => `<rect x="24" y="6" width="16" height="27" rx="8"/><path d="M32 6v10M24 16h16" class="dim"/>${left ? '<path d="M31.2 7.2v8h-6.4v-1.2a6.7 6.7 0 0 1 6.4-6.8z" class="fill beat"/>' : ''}`;
export const GLYPH: Record<Act, Record<Device, string>> = {
  move: { mouse: key(14, 3, 13, 13, 'W', 'hot') + key(0, 18, 13, 13, 'A') + key(14.5, 18, 13, 13, 'S') + key(29, 18, 13, 13, 'D') + `<g transform="translate(20 -1)" class="sway"><rect x="29" y="7" width="13" height="22" rx="6.5"/><path d="M35.500 7v7" class="dim"/></g>`, touch: ring(17, 21, 11.5) + dot(17, 21, 'push') + dot(48, 21, 'sway') + `<path d="M37 18l-3 3 3 3M59 18l3 3-3 3" class="dim"/>`, pad: ring(17, 21, 11.5) + ring(17, 21, 5, 'hot push') + ring(48, 21, 11.5) + ring(48, 21, 5, 'hot sway') },
  surge: { mouse: key(12, 12, 40, 16, 'shift', 'hot'), touch: ring(32, 27, 11) + arc(32, 27, 16.5, -140, -40, 'hot') + dot(32, 27, 'far'), pad: pull(32, 'RT') },
  sing: { mouse: mouse(true), touch: dot(32, 20) + ring(32, 20, 13, 'hot rip') + ring(32, 20, 13, 'hot rip late'), pad: face('X') },
  leap: { mouse: key(8, 13, 48, 14, '', 'hot') + '<path d="M25 18.500v3h14v-3" class="hot"/>', touch: dot(32, 24) + ring(32, 24, 11, 'hot rip') + ring(32, 24, 11, 'hot rip soon') + '<path d="M27.500 8l4.500-4.500L36.500 8" class="hot rise"/>', pad: face('A') },
  dive: { mouse: key(24.5, 12, 15, 15, 'C', 'hot'), touch: ring(17, 21, 11.5) + dot(17, 21, 'push') + dot(48, 16, 'sink') + '<path d="M44 29l4 4 4-4" class="dim"/>', pad: pull(32, 'LT') },
  roll: { mouse: key(16, 12, 15, 15, 'Q', 'hot') + key(34, 12, 15, 15, 'E', 'hot'), touch: dot(24, 20, 'swipe') + '<path d="M22 20h20" class="dim"/>', pad: key(9, 13, 20, 11, 'LB', 'hot') + key(35, 13, 20, 11, 'RB', 'hot') },
  photo: { mouse: key(24.5, 12, 15, 15, 'P', 'hot'), touch: dot(25, 21) + dot(39, 19) + ring(25, 21, 8, 'hot rip slow') + ring(39, 19, 8, 'hot rip slow'), pad: key(22, 13, 20, 13, '', 'hot') + '<path d="M27 19.500h10" class="hot"/>' },
};
/** r = cos 2θ: one petal for every song */
const petal = (() => { let d = ''; for (let i = 0; i <= 26; i++) { const t = (i / 26 - 0.5) * (Math.PI / 2), r = 18 * Math.cos(2 * t); d += `${i ? 'L' : 'M'}${(r * Math.sin(t)).toFixed(2)} ${(-r * Math.cos(t)).toFixed(2)}`; } return d + 'Z'; })();
/** `full`: petals of awakened songs, `part` 0..1: how much of a world has been gathered, `fresh`: the one that has just opened */
export const rose = (full: boolean[], part: number[], fresh = -1) => `<g transform="translate(32 20)">${[0, 1, 2, 3].map(i => `<g transform="rotate(${i * 90})"><path d="${petal}" class="dim"/>${full[i] ? `<path d="${petal}" class="fill petal${i === fresh ? ' fresh' : ''}"/>` : part[i] > 0.01 ? `<path d="${petal}" pathLength="1" class="hot" stroke-dasharray="${Math.min(1, part[i]).toFixed(3)} 1"/>` : ''}</g>`).join('')}</g>`;
/** keyboard and glass in one table for the pause veil */
export const HANDS: Record<Device, [string, string][]> = {
  mouse: [['fly', 'W A S D'], ['look', 'mouse'], ['surge', 'shift'], ['leap, rise', 'space'], ['dive', 'C'], ['sing', 'click, F'], ['roll, flip', 'Q E, R'], ['photo', 'P']],
  touch: [['fly', 'one thumb'], ['look', 'the other'], ['surge', 'push past the ring'], ['sing', 'tap'], ['leap, rise', 'tap twice, hold'], ['roll, flip', 'flick'], ['distance', 'pinch'], ['photo', 'rest two fingers']],
  pad: [['fly', 'left stick'], ['look', 'right stick'], ['surge', 'RT'], ['leap, rise', 'A'], ['dive', 'LT'], ['sing', 'X'], ['roll, flip', 'LB RB, Y'], ['photo', 'back']],
};
