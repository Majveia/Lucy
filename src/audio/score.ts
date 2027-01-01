import type { RealmId, SongId } from '../core/types';

/**
 * THE UNIVERSE HUMS A MELODY WHOSE LAST NOTE IS MISSING (the whole story in tools/audio/score.py).
 *   D A - - | F G D - - | F A - - - | (B)     two notes that look up, three that wonder and sink, two that climb back to the star, and one that nobody has
 * Asleep the worlds know five places, D F G A C; awake F is F sharp and there is an E. The fifth place of the awakened mode, B, is played by nobody and
 * stands in no chord before `eye.drop`: that is why the chord on G has no third anywhere. Every pitch here is checked by tools/audio/check/clash.py.
 */
export const BPM = 112, BEAT = 60 / BPM, CYCLE = 64;
const pc = (m: number) => ((Math.round(m) % 12) + 12) % 12, mod = (x: number, n: number) => ((x % n) + n) % n;
/** asleep to awake: only the third moves */
export const maj = (m: number) => (pc(m) === 5 ? m + 1 : m);
export const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
/** [beat, length, pitch]; four bars, the eighth note is the fourth bar */
export const THEME: [number, number, number][] = [[0, 1, 62], [1, 3, 69], [4, 1, 65], [5, 0.5, 67], [5.5, 2.5, 62], [8, 1, 65], [9, 3, 69], [12, 4, 71]];
/** which notes each world remembers (1..8) */
export const FRAG: Record<SongId, [number, number]> = { nave: [1, 3], sea: [3, 5], garden: [4, 6], dunes: [5, 7] };
export const fragment = (id: SongId) => THEME.slice(FRAG[id][0] - 1, FRAG[id][1]);

/** the chords of a place: how long each stands, its root where a sub speaks (36..62 Hz), and a ladder for everything that is plucked or struck, low to high */
interface Chord { r: number; l: number[] }
interface Place { span: number; lo: Chord[]; hi: Chord[] }
const c = (r: number, ...l: number[]): Chord => ({ r, l });
const Dm = c(38, 38, 50, 57, 62, 65, 69, 74, 77, 81), F6 = c(29, 41, 53, 57, 60, 65, 69, 72, 77, 81), DA = c(33, 45, 50, 57, 62, 65, 69, 74, 77, 81), G0 = c(31, 43, 50, 55, 62, 67, 69, 74, 79, 81), C0 = c(36, 48, 55, 60, 62, 67, 69, 74, 79, 81);
const D9 = c(38, 38, 50, 57, 62, 66, 69, 74, 76, 81), DF = c(30, 42, 50, 57, 62, 66, 69, 74, 78, 81), A0 = c(33, 45, 52, 57, 62, 64, 69, 74, 76, 81), G7 = c(31, 43, 50, 57, 62, 66, 69, 74, 78, 81), E0 = c(28, 40, 52, 57, 62, 64, 69, 74, 76, 81);
/** the Dust has one drone and no third: whether it weeps or dances is decided by the fiddle */ const DD = c(38, 38, 50, 57, 62, 67, 69, 74, 79, 81), DX = c(38, 38, 50, 57, 62, 66, 69, 74, 78, 81);
/** everybody, with the note that was missing: no E here, it would stand on the seventh note */ const DF6 = c(33, 45, 50, 57, 62, 66, 69, 74, 78, 81), Bm = c(35, 47, 54, 59, 62, 66, 71, 74, 78, 83), G_ = c(31, 43, 50, 59, 62, 66, 71, 74, 79, 83);
const PLACES: Record<string, Place> = {
  nave: { span: 16, lo: [Dm, F6, DA, G0], hi: [D9, DF, A0, G7] }, sea: { span: 12, lo: [Dm, F6, C0, G0], hi: [D9, DF, A0, G7] }, garden: { span: 8, lo: [Dm, F6, DA, G0], hi: [D9, E0, DF, G7] }, dunes: { span: 32, lo: [DD], hi: [DX] },
  deep: { span: 8, lo: [Dm, F6, G0, G0], hi: [D9, Bm, A0, G_] }, eye: { span: 8, lo: [Dm, F6, G0, G0], hi: [D9, Bm, A0, G_] }, full: { span: 4, lo: [Dm, F6, G0, G0], hi: [DX, Bm, DF6, G_] },
};
let here: Place = PLACES.deep, whole = false;
/** where we are; `all` = the eighth note has been heard, and from now on it exists */
export function place(id: string, all: boolean) { here = PLACES[id] ?? PLACES.deep; whole = all; }
const chord = (beat: number, major: boolean) => { const l = major ? here.hi : here.lo; return l[Math.floor(mod(beat, here.span * l.length) / here.span)]; };
export const root = (beat: number, major: boolean) => chord(beat, major).r;
/** the i-th string of the chord that is standing now */
export const ladder = (beat: number, i: number, major: boolean) => { const l = chord(beat, major).l, o = Math.floor(i / l.length); return l[mod(i, l.length)] + 12 * o; };
const ASLEEP = [2, 5, 7, 9, 12], AWAKE = [2, 4, 6, 9, 11];
/** the n-th place of the mode above d (0 = D of the octave `base`). The fifth place of the awakened mode is skipped as long as nobody knows it */
export function degree(n: number, _beat: number, major: boolean, base = 62) { const k = mod(n, 5), o = Math.floor(n / 5) * 12, q = major ? AWAKE[k] : ASLEEP[k]; return base + o + (major && k === 4 && !whole ? 12 : q - 2); }
/**
 * The note of the melody that fits this moment: what the rider sings. In the Deep that is the place in the walking phrase; in a world it is a note of its own
 * fragment, the one that stands best in the chord. In the silence he can only sing the seventh again, until the eighth has been heard.
 */
export function themeAt(beat: number, major: boolean, id: string = 'deep') {
  const s = songOf(id); let n: number;
  if (s) { const f = fragment(s).map(q => q[2]), l = chord(beat, major).l.map(pc); const fit = f.filter(q => l.includes(pc(major ? maj(q) : q))); const u = fit.length ? fit : f; n = u[Math.floor(mod(beat, 16) / 16 * u.length)]; }
  else { const k = id === 'deep' ? 2 : 1, b = mod(beat, 16 * k) / k; let q = THEME[0]; for (const t of THEME) if (t[0] <= b + 0.06) q = t; n = q[2] === 71 && !whole ? 69 : q[2]; }
  return major ? maj(n) : n;
}
/** what the collected lights play: the fragment of the world, again and again, so that the hand learns it; an octave joins in, and the line goes up. In the Deep all seven, and where the eighth would be, a breath */
export function lesson(d: number, major: boolean, id: string): { m: number; alone: boolean } | null {
  const s = songOf(id); const up = (q: number) => (major ? maj(q) : q);
  if (!s) { const k = d % 8; if (k === 7 && !whole) return null; return { m: up(THEME[k][2]) + (Math.floor(d / 8) % 2 ? 12 : 0), alone: k === 1 || k === 6 }; }
  const f = fragment(s), k = d % 3, o = [0, 0, 12, 0, 12, 12][Math.floor(d / 3) % 6]; return { m: up(f[k][2]) + o + (s === 'garden' ? 12 : 0), alone: k === 2 };
}

// ---- patterns. sixteenth steps 0..31 over two bars unless noted; [step, string, velocity]
/** kora: the thumb walks, and above it the cell of three sixteenths (G D F, as strings 6 4 5) that never fits the bar and keeps turning */
export const KORA: [number, number, number][][] = [
  [[0, 0, 0.9], [2, 3, 0.45], [3, 5, 0.5], [6, 4, 0.72], [8, 1, 0.5], [9, 5, 0.42], [11, 3, 0.4], [12, 6, 0.75], [14, 4, 0.45], [16, 0, 0.75], [19, 5, 0.55], [22, 4, 0.72], [24, 2, 0.5], [25, 6, 0.42], [28, 5, 0.66], [30, 3, 0.4]],
  [[0, 0, 0.9], [1, 4, 0.34], [3, 6, 0.62], [4, 3, 0.36], [5, 4, 0.36], [6, 6, 0.66], [7, 3, 0.32], [8, 1, 0.6], [9, 6, 0.66], [10, 3, 0.34], [11, 4, 0.36], [12, 6, 0.7], [13, 3, 0.3], [14, 4, 0.34], [15, 6, 0.6], [16, 0, 0.8], [18, 6, 0.64], [19, 3, 0.32], [20, 4, 0.36], [21, 6, 0.64], [22, 3, 0.34], [24, 2, 0.6], [25, 4, 0.34], [27, 6, 0.64], [28, 3, 0.34], [29, 4, 0.36], [30, 6, 0.66], [31, 5, 0.4]],
  [[0, 0, 0.9], [6, 4, 0.7], [9, 5, 0.5], [12, 6, 0.66], [16, 1, 0.66], [22, 5, 0.66], [25, 4, 0.5], [28, 3, 0.6]]];
/** the organ's off-beat hands in the awakened nave */
export const RIFF: [number, number, number][] = [[0, 3, 1], [3, 4, 0.8], [6, 5, 0.95], [8, 3, 0.55], [11, 4, 0.7], [14, 6, 0.85], [16, 5, 0.9], [19, 4, 0.7], [22, 6, 0.95], [24, 5, 0.55], [27, 7, 0.8], [30, 6, 0.75]];
/** [step, velocity] per bar of sixteen */
export const KICK4: [number, number][] = [[0, 1], [4, 0.94], [8, 1], [12, 0.95]];
export const KICKB: [number, number][] = [[0, 1], [6, 0.72], [10, 0.85]];
export const KICKS: [number, number][] = [[0, 1], [10, 0.6]];
export const HATS: [number, number][] = [[0, 0.28], [1, 0.2], [2, 0.5], [3, 0.24], [4, 0.3], [5, 0.18], [6, 0.52], [7, 0.3], [8, 0.27], [9, 0.2], [10, 0.5], [11, 0.24], [12, 0.3], [13, 0.22], [14, 0.55], [15, 0.36]];
/** six-eight of the sea, a bar of three beats: [half beat 0..5, string, velocity]; glass and strings roll like water round a stone */
export const ROLL: [number, number, number][][] = [[[0, 1, 0.8], [1, 3, 0.45], [2, 5, 0.55], [3, 6, 0.7], [4, 5, 0.42], [5, 3, 0.36]], [[0, 2, 0.7], [1, 4, 0.42], [2, 6, 0.55], [3, 7, 0.66], [4, 6, 0.4], [5, 4, 0.36]]];
/** twelve-eight for the Dust: [triplet 0..11, drum, velocity] */
export const KEBERO: [number, string, number][][] = [
  [[0, 'lo', 1], [2, 'slap', 0.6], [3, 'mid', 0.5], [4, 'slap', 0.28], [5, 'slap', 0.7], [6, 'lo', 0.85], [7, 'slap', 0.25], [8, 'slap', 0.62], [9, 'mid', 0.62], [10, 'mid', 0.4], [11, 'slap', 0.78]],
  [[0, 'lo', 1], [2, 'slap', 0.6], [3, 'mid', 0.55], [5, 'lo', 0.55], [6, 'lo', 0.9], [8, 'slap', 0.7], [9, 'mid', 0.5], [10, 'slap', 0.45], [11, 'slap', 0.85]],
  [[0, 'lo', 1], [1, 'slap', 0.25], [2, 'slap', 0.6], [3, 'mid', 0.6], [4, 'mid', 0.45], [5, 'slap', 0.75], [6, 'lo', 0.9], [7, 'mid', 0.4], [8, 'slap', 0.7], [9, 'lo', 0.6], [10, 'slap', 0.6], [11, 'slap', 0.9]]];
export const FRAME: [number, string, number][] = [[0, 'dum', 0.9], [2, 'tek', 0.4], [3, 'tek', 0.55], [5, 'tek', 0.35], [6, 'dum', 0.6], [8, 'tek', 0.45], [9, 'tek', 0.6], [10, 'tek', 0.25], [11, 'tek', 0.5]];
/** bass: [beat in 8, length, 0 root 1 fifth 2 octave, velocity]; the sea has its own, [beat in 6] */
export const BASS: Record<string, [number, number, number, number][]> = {
  nave: [[0.5, 0.42, 0, 0.9], [1.5, 0.42, 0, 0.8], [2.75, 0.7, 0, 0.95], [4.5, 0.42, 0, 0.9], [5.5, 0.42, 2, 0.7], [6.5, 0.4, 1, 0.75], [7.25, 0.6, 0, 0.9]],
  garden: [[0, 2.4, 0, 1], [3, 0.8, 1, 0.6], [4, 2.6, 0, 0.9], [7, 0.8, 2, 0.55]],
  sea: [[0, 2.7, 0, 0.85], [3, 1.3, 0, 0.7], [4.5, 1.3, 1, 0.55]], pedal: [[0, 7.6, 0, 0.8]], drone: [[0, 7.8, 0, 0.8]], four: [[0, 3.7, 0, 0.85], [4, 3.7, 0, 0.8]],
  drop: [[0, 1.4, 0, 1], [1.5, 0.45, 0, 0.8], [2.5, 1.4, 0, 1], [4, 1.4, 0, 1], [5.5, 0.45, 2, 0.75], [6.5, 0.5, 1, 0.8], [7, 0.9, 0, 0.95]] };
export const PULSE_TIMBRE: Record<string, [string, number][]> = { nave: [['stab', 0.8], ['bell', 0.22]], sea: [['glass', 0.55], ['drop', 0.4]], garden: [['kora', 0.9], ['mallet', 0.3]], dunes: [['krar', 0.9], ['tek', 0.3]], deep: [['piano', 0.7], ['glass', 0.35]], night: [['glass', 0.5], ['piano', 0.3]], eye: [['piano', 0.6], ['kora', 0.45], ['glass', 0.3]] };
export const SPARK_TIMBRE: Record<string, string> = { nave: 'bell2', sea: 'glassy', garden: 'kora', dunes: 'krar', deep: 'mallet', night: 'mallet', eye: 'mallet' };
/** the colour of the rider's throat in each world */
export const THROAT: Record<string, string> = { nave: 'v_nave', sea: 'v_sea', garden: 'v_garden', dunes: 'v_dunes', deep: 'v_deep', eye: 'v_deep', night: 'v_sea' };
export const songOf = (id: RealmId | string): SongId | null => (id === 'nave' || id === 'sea' || id === 'garden' || id === 'dunes' ? id : null);
