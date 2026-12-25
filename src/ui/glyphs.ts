/** What the hands should do, said with the thing itself: the key, the button, the ring under the thumb stand inside the sentence. */
import { disc } from './icons';
export type Act = 'move' | 'surge' | 'sing' | 'leap' | 'dive' | 'roll' | 'photo';
export type Device = 'mouse' | 'touch' | 'pad';
/** svg body, its box, and how tall it stands in the line, in em */
export interface Sign { b: string; w: number; h: number; em: number }
/** a word between asterisks is the act itself and stands in gold */
type Tok = string | Sign;
const cap = (t: string): Sign => { const w = t.length < 2 ? 27 : 20 + t.length * 7.6; return { w, h: 28, em: 1.36, b: `<rect x="1" y="1" width="${w - 2}" height="26" rx="13" class="glass"/><rect x="1" y="1" width="${w - 2}" height="26" rx="13"/><text x="${w / 2}" y="18.400">${t}</text>` }; };
const mouse = (left: boolean): Sign => ({ w: 22, h: 30, em: 1.36, b: `<rect x="2" y="1.500" width="18" height="27" rx="9" class="glass"/><rect x="2" y="1.500" width="18" height="27" rx="9"/>${left ? '<path d="M10.200 3v9.200H3.400v-1.700A7.300 7.300 0 0 1 10.200 3z" class="lit"/>' : ''}<path d="M11 6.500v4"/>` });
const button = (i: 'sing' | 'leap'): Sign => ({ w: 30, h: 30, em: 1.5, b: `<svg x="0" y="0" width="30" height="30" viewBox="-30 -30 60 60" class="key">${disc(i, 32)}</svg>` });
/** the ring under the thumb; `out`: the thumb has gone past it */
const thumb = (out: boolean): Sign => ({ w: 20, h: 24, em: 1.2, b: out ? '<circle cx="10" cy="15" r="7.700"/><path d="M10 15V5" class="gold"/><circle cx="10" cy="3.600" r="2.900" class="lit"/>' : '<circle cx="10" cy="12.500" r="8.700"/><circle cx="12.600" cy="9" r="2.900" class="lit"/>' });
const stick = (t: string): Sign => ({ w: 28, h: 28, em: 1.36, b: `<circle cx="14" cy="14" r="12.800" class="glass"/><circle cx="14" cy="14" r="12.800"/><text x="14" y="18.200">${t}</text>` });
export const HINT: Record<Act, Record<Device, Tok[]>> = {
  move: { mouse: [cap('W'), cap('A'), cap('S'), cap('D'), 'to *fly*,', mouse(false), 'to look'], touch: [thumb(false), 'one thumb *flies*, the other looks'], pad: [stick('L'), 'to *fly*,', stick('R'), 'to look'] },
  surge: { mouse: ['hold', cap('shift'), 'to *surge*'], touch: ['push past the ring', thumb(true), 'to *surge*'], pad: ['hold', cap('RT'), 'to *surge*'] },
  sing: { mouse: [mouse(true), 'to *sing*'], touch: [button('sing'), 'to *sing*'], pad: [cap('X'), 'to *sing*'] },
  leap: { mouse: [cap('space'), 'to *leap*, hold it to rise'], touch: [button('leap'), 'to *leap*, hold it to rise'], pad: [cap('A'), 'to *leap*, hold it to rise'] },
  dive: { mouse: ['hold', cap('C'), 'to *dive*'], touch: ['look down and push on to *dive*'], pad: ['hold', cap('LT'), 'to *dive*'] },
  roll: { mouse: [cap('Q'), cap('E'), 'to *roll*'], touch: ['flick to *roll*'], pad: [cap('LB'), cap('RB'), 'to *roll*'] },
  photo: { mouse: [cap('P'), 'for a *photo*'], touch: ['rest two fingers for a *photo*'], pad: [cap('back'), 'for a *photo*'] },
};
export const ACT: [RegExp, Act][] = [[/\bsurge\b/i, 'surge'], [/\bdive\b/i, 'dive'], [/\b(leap|jump|hop)\b/i, 'leap'], [/\bsing\b/i, 'sing'], [/\b(roll|flip|trick)\b/i, 'roll'], [/\bphoto\b/i, 'photo'], [/\b(fly|steer|ride|move|glide)\b/i, 'move']];
/** the whole vocabulary for the menu */
export const HANDS: Record<Device, [string, string][]> = {
  mouse: [['fly', 'W A S D'], ['look', 'mouse'], ['surge', 'shift'], ['leap, rise', 'space'], ['dive', 'C'], ['sing', 'click, F'], ['roll, flip', 'Q E, R'], ['photo', 'P']],
  touch: [['fly', 'one thumb'], ['look', 'the other'], ['surge', 'past the ring'], ['sing', 'tap'], ['leap, rise', 'tap twice, hold'], ['roll, flip', 'flick'], ['distance', 'pinch'], ['photo', 'rest two fingers']],
  pad: [['fly', 'left stick'], ['look', 'right stick'], ['surge', 'RT'], ['leap, rise', 'A'], ['dive', 'LT'], ['sing', 'X'], ['roll, flip', 'LB RB, Y'], ['photo', 'back']],
};
