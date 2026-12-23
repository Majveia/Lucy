/** What the hands should do, said with the thing itself: the key, the button, the ring under the thumb stand inside the sentence. */
import { disc } from './icons';
import { spikes } from './halo';
export type Act = 'move' | 'surge' | 'sing' | 'leap' | 'dive' | 'roll' | 'photo';
export type Device = 'mouse' | 'touch' | 'pad';
/** svg body and width in px at a height of 30 */
export interface Sign { b: string; w: number; h?: number }
type Tok = string | Sign;
const cap = (t: string): Sign => { const w = t.length < 2 ? 27 : 20 + t.length * 7.6; return { w, b: `<rect x="1" y="2" width="${w - 2}" height="26" rx="13" class="glass"/><rect x="1" y="2" width="${w - 2}" height="26" rx="13"/><text x="${w / 2}" y="19.200">${t}</text>` }; };
const mouse = (left: boolean): Sign => ({ w: 22, b: `<rect x="2" y="1.500" width="18" height="27" rx="9" class="glass"/><rect x="2" y="1.500" width="18" height="27" rx="9"/>${left ? '<path d="M10.200 3v9.200H3.400v-1.700A7.300 7.300 0 0 1 10.200 3z" class="lit"/>' : ''}<path d="M11 6.500v4"/>` });
const button = (i: 'sing' | 'leap'): Sign => ({ w: 36, h: 36, b: `<svg x="0" y="0" width="36" height="36" viewBox="-33 -33 66 66" class="key">${disc(i)}</svg>` });
/** the halo under the thumb; `out`: pushed past the ring, its rays alight */
const thumb = (out: boolean): Sign => ({ w: 36, h: 36, b: `<g transform="translate(18 18)"><circle r="10.500"/><g transform="scale(.105)"><path d="${spikes(122, 152)}" style="stroke-width:14"/></g>${out ? '<path d="M-3.700-13.200-5.300-17.500M0-13.800V-18M3.700-13.200 5.300-17.500" class="gold"/><circle cx="0" cy="-10.500" r="3" class="lit"/>' : '<circle cx="2.500" cy="-4.500" r="3" class="lit"/>'}</g>` });
const stick = (t: string): Sign => ({ w: 30, b: `<circle cx="15" cy="15" r="13" class="glass"/><circle cx="15" cy="15" r="13"/><circle cx="15" cy="15" r="8.500" class="soft"/><text x="15" y="19">${t}</text>` });
export const HINT: Record<Act, Record<Device, Tok[]>> = {
  move: { mouse: [cap('W'), cap('A'), cap('S'), cap('D'), 'to fly,', mouse(false), 'to look'], touch: [thumb(false), 'one thumb flies, the other looks'], pad: [stick('L'), 'to fly,', stick('R'), 'to look'] },
  surge: { mouse: ['hold', cap('shift'), 'to surge'], touch: ['push past the ring', thumb(true), 'to surge'], pad: ['hold', cap('RT'), 'to surge'] },
  sing: { mouse: [mouse(true), 'to sing'], touch: [button('sing'), 'to sing'], pad: [cap('X'), 'to sing'] },
  leap: { mouse: [cap('space'), 'to leap, hold it to rise'], touch: [button('leap'), 'to leap, hold it to rise'], pad: [cap('A'), 'to leap, hold it to rise'] },
  dive: { mouse: ['hold', cap('C'), 'to dive'], touch: ['look down and push on to dive'], pad: ['hold', cap('LT'), 'to dive'] },
  roll: { mouse: [cap('Q'), cap('E'), 'to roll'], touch: ['flick to roll'], pad: [cap('LB'), cap('RB'), 'to roll'] },
  photo: { mouse: [cap('P'), 'for a photo'], touch: ['rest two fingers for a photo'], pad: [cap('back'), 'for a photo'] },
};
export const ACT: [RegExp, Act][] = [[/\bsurge\b/i, 'surge'], [/\bdive\b/i, 'dive'], [/\b(leap|jump|hop)\b/i, 'leap'], [/\bsing\b/i, 'sing'], [/\b(roll|flip|trick)\b/i, 'roll'], [/\bphoto\b/i, 'photo'], [/\b(fly|steer|ride|move|glide)\b/i, 'move']];
/** the whole vocabulary for the menu */
export const HANDS: Record<Device, [string, string][]> = {
  mouse: [['fly', 'W A S D'], ['look', 'mouse'], ['surge', 'shift'], ['leap, rise', 'space'], ['dive', 'C'], ['sing', 'click, F'], ['roll, flip', 'Q E, R'], ['photo', 'P']],
  touch: [['fly', 'one thumb'], ['look', 'the other'], ['surge', 'past the ring'], ['sing', 'tap'], ['leap, rise', 'tap twice, hold'], ['roll, flip', 'flick'], ['distance', 'pinch'], ['photo', 'rest two fingers']],
  pad: [['fly', 'left stick'], ['look', 'right stick'], ['surge', 'RT'], ['leap, rise', 'A'], ['dive', 'LT'], ['sing', 'X'], ['roll, flip', 'LB RB, Y'], ['photo', 'back']],
};
