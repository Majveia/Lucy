import type { RealmId, SongId } from '../core/types';

/**
 * One tempo, one sixteen-bar cycle for the whole universe (see tools/audio/score.py for the written lines).
 * Pitches are kept in the minor form of Tizita (D E F A Bb); `maj` lifts F and Bb by a semitone and the world turns major.
 */
export const BPM = 112, BEAT = 60 / BPM, CYCLE = 64;
export const ROOT = [50, 46, 43, 45, 41, 43, 45, 46];
/** the climb of the second half, in the octave where a sub speaks: 36..62 Hz */
export const SUB = [38, 34, 31, 33, 29, 31, 33, 34];
const pc = (m: number) => ((Math.round(m) % 12) + 12) % 12;
export const maj = (m: number) => (pc(m) === 5 || pc(m) === 10 ? m + 1 : m);
export const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const chordIx = (beat: number) => Math.floor((((beat % CYCLE) + CYCLE) % CYCLE) / 8);
const SCALE = [2, 4, 5, 9, 10];
/** notes that would lean on the bass, per chord, minor form only */
const AVOID: number[][] = [[10], [4], [], [5, 10], [10], [], [5, 10], [4]];
/** the n-th note of the ladder above d (n = 0 is D of the given octave), bent so that it never argues with the bar */
export function degree(n: number, beat: number, major: boolean, base = 62) { let m = base + 12 * Math.floor(n / 5) + (SCALE[((n % 5) + 5) % 5] - 2); if (!major && AVOID[chordIx(beat)].includes(pc(m))) m += pc(m) === 10 ? -1 : pc(m) === 5 ? -1 : -2; return major ? maj(m) : m; }
/** chord ladders for the plucked strings, low to high */
const LAD: number[][] = [[38, 50, 57, 62, 65, 69, 74, 76, 81], [46, 53, 58, 62, 64, 69, 74, 76, 81], [43, 50, 58, 62, 65, 69, 74, 77, 82], [45, 52, 57, 62, 64, 69, 74, 76, 81], [41, 53, 57, 62, 65, 69, 74, 77, 81], [43, 50, 58, 62, 65, 74, 77, 82, 86], [45, 52, 57, 62, 64, 69, 74, 76, 81], [46, 53, 58, 62, 65, 69, 74, 77, 82]];
export const ladder = (beat: number, i: number, major: boolean) => { const l = LAD[chordIx(beat)]; const o = Math.floor(i / l.length); const m = l[((i % l.length) + l.length) % l.length] + 12 * o; return major ? maj(m) : m; };
/** the whole sentence: [beat, length, pitch]. Quarters belong to nave, sea, garden, dunes */
export const THEME: [number, number, number][] = [[0, 3, 62], [3, 3, 65], [6, 4, 69], [10, 2, 65], [12, 4, 64], [16, 3, 62], [19, 3, 65], [22, 4, 70], [26, 2, 69], [28, 4, 64], [32, 3, 65], [35, 3, 69], [38, 4, 74], [42, 2, 70], [44, 4, 69], [48, 3, 69], [51, 3, 74], [54, 3, 76], [57, 3, 77], [60, 2, 76], [62, 2, 74]];
/** the note of the hidden sentence that belongs to this moment: what the rider sings */
export function themeAt(beat: number, major: boolean) { const b = ((beat % CYCLE) + CYCLE) % CYCLE; let n = THEME[0]; for (const t of THEME) if (t[0] <= b + 0.12) n = t; return major ? maj(n[2]) : n[2]; }
export const SONG_AT: Record<SongId, number> = { nave: 0, sea: 16, garden: 32, dunes: 48 };

// ---- patterns. sixteenth steps 0..31 over two bars unless noted; [step, value, velocity]
/** kora: thumb and finger, accents fall 3+3+2 and spell the rising figure */
export const KORA: [number, number, number][][] = [
  [[0, 0, 0.9], [2, 3, 0.5], [3, 4, 0.42], [4, 2, 0.4], [6, 4, 0.8], [7, 5, 0.4], [9, 3, 0.45], [10, 6, 0.5], [12, 5, 0.85], [13, 3, 0.35], [14, 4, 0.45], [16, 1, 0.8], [18, 5, 0.5], [19, 6, 0.45], [20, 3, 0.4], [22, 7, 0.75], [23, 6, 0.4], [25, 4, 0.45], [26, 5, 0.5], [28, 6, 0.7], [29, 4, 0.35], [30, 3, 0.45], [31, 2, 0.35]],
  [[0, 0, 0.9], [1, 3, 0.3], [3, 5, 0.6], [4, 4, 0.4], [6, 3, 0.8], [8, 6, 0.6], [9, 5, 0.4], [11, 4, 0.45], [12, 7, 0.8], [14, 6, 0.5], [15, 4, 0.35], [16, 1, 0.8], [17, 4, 0.3], [19, 6, 0.6], [20, 5, 0.4], [22, 4, 0.75], [24, 8, 0.65], [25, 7, 0.4], [27, 5, 0.5], [28, 6, 0.7], [30, 5, 0.45], [31, 3, 0.35]],
  [[0, 0, 0.9], [3, 3, 0.55], [6, 4, 0.75], [8, 1, 0.5], [11, 5, 0.6], [12, 6, 0.7], [14, 5, 0.4], [16, 0, 0.75], [19, 4, 0.55], [22, 5, 0.75], [24, 2, 0.45], [27, 7, 0.6], [28, 6, 0.65], [30, 4, 0.4]]];
export const RIFF: [number, number, number][] = [[0, 3, 1], [3, 4, 0.8], [6, 5, 0.95], [8, 3, 0.55], [11, 4, 0.7], [14, 6, 0.85], [16, 5, 0.9], [19, 4, 0.7], [22, 6, 0.95], [24, 5, 0.55], [27, 7, 0.8], [30, 6, 0.75]];
/** [step, velocity] per bar of sixteen */
export const KICK4: [number, number][] = [[0, 1], [4, 0.94], [8, 1], [12, 0.95]];
export const KICKB: [number, number][] = [[0, 1], [6, 0.72], [10, 0.85]];
export const KICKS: [number, number][] = [[0, 1], [10, 0.6]];
export const HATS: [number, number][] = [[0, 0.28], [1, 0.2], [2, 0.5], [3, 0.24], [4, 0.3], [5, 0.18], [6, 0.52], [7, 0.3], [8, 0.27], [9, 0.2], [10, 0.5], [11, 0.24], [12, 0.3], [13, 0.22], [14, 0.55], [15, 0.36]];
/** twelve-eight for the dunes: [triplet 0..11, drum, velocity] */
export const KEBERO: [number, string, number][][] = [
  [[0, 'lo', 1], [2, 'slap', 0.6], [3, 'mid', 0.5], [4, 'slap', 0.28], [5, 'slap', 0.7], [6, 'lo', 0.85], [7, 'slap', 0.25], [8, 'slap', 0.62], [9, 'mid', 0.62], [10, 'mid', 0.4], [11, 'slap', 0.78]],
  [[0, 'lo', 1], [2, 'slap', 0.6], [3, 'mid', 0.55], [5, 'lo', 0.55], [6, 'lo', 0.9], [8, 'slap', 0.7], [9, 'mid', 0.5], [10, 'slap', 0.45], [11, 'slap', 0.85]],
  [[0, 'lo', 1], [1, 'slap', 0.25], [2, 'slap', 0.6], [3, 'mid', 0.6], [4, 'mid', 0.45], [5, 'slap', 0.75], [6, 'lo', 0.9], [7, 'mid', 0.4], [8, 'slap', 0.7], [9, 'lo', 0.6], [10, 'slap', 0.6], [11, 'slap', 0.9]]];
export const FRAME: [number, string, number][] = [[0, 'dum', 0.9], [2, 'tek', 0.4], [3, 'tek', 0.55], [5, 'tek', 0.35], [6, 'dum', 0.6], [8, 'tek', 0.45], [9, 'tek', 0.6], [10, 'tek', 0.25], [11, 'tek', 0.5]];
/** bass: [beat in 8, length, ladder: 0 root 1 fifth 2 octave, velocity] */
export const BASS: Record<string, [number, number, number, number][]> = {
  nave: [[0.5, 0.42, 0, 0.9], [1.5, 0.42, 0, 0.8], [2.75, 0.7, 0, 0.95], [4.5, 0.42, 0, 0.9], [5.5, 0.42, 2, 0.7], [6.5, 0.4, 1, 0.75], [7.25, 0.6, 0, 0.9]],
  dunes: [[0, 0.6, 0, 1], [1.333, 0.5, 0, 0.75], [2, 0.5, 1, 0.7], [2.667, 0.9, 0, 0.9], [4, 0.6, 0, 1], [5.333, 0.5, 2, 0.7], [6.667, 1.1, 1, 0.8]],
  garden: [[0, 1.4, 0, 1], [2.5, 1.2, 0, 0.75], [4, 1.3, 0, 0.9], [6, 0.8, 1, 0.7], [7, 0.8, 2, 0.6]],
  sea: [[0, 3.6, 0, 0.85], [4, 3.7, 0, 0.8]], pedal: [[0, 7.6, 0, 0.8]],
  drop: [[0, 1.4, 0, 1], [1.5, 0.45, 0, 0.8], [2.5, 1.4, 0, 1], [4, 1.4, 0, 1], [5.5, 0.45, 2, 0.75], [6.5, 0.5, 1, 0.8], [7, 0.9, 0, 0.95]] };
export const PULSE_TIMBRE: Record<string, [string, number][]> = { nave: [['stab', 0.8], ['bell', 0.22]], sea: [['glass', 0.55], ['drop', 0.4]], garden: [['kora', 0.9], ['mallet', 0.3]], dunes: [['krar', 0.9], ['tek', 0.3]], deep: [['piano', 0.7], ['glass', 0.35]], night: [['glass', 0.5], ['piano', 0.3]], eye: [['piano', 0.6], ['kora', 0.45], ['glass', 0.3]] };
export const SPARK_TIMBRE: Record<string, string> = { nave: 'bell2', sea: 'glassy', garden: 'kora', dunes: 'krar', deep: 'mallet', night: 'mallet', eye: 'mallet' };
/**
 * What the collected lights sing: four lines of eight, in steps of the scale (0 = D). It begins with the figure that looks up (D F A), asks
 * twice, climbs, and only the last note of the fourth line comes home. Whoever drops the thread hears a question left open.
 */
export const MELODY = [0, 2, 3, 5, 4, 3, 2, 3, 1, 3, 5, 6, 5, 4, 3, 1, 2, 3, 5, 7, 6, 5, 6, 8, 7, 6, 5, 3, 4, 5, 6, 5];
/** the colour of the rider's throat in each world */
export const THROAT: Record<string, string> = { nave: 'v_nave', sea: 'v_sea', garden: 'v_garden', dunes: 'v_dunes', deep: 'v_deep', eye: 'v_deep', night: 'v_sea' };
export const songOf = (id: RealmId | string): SongId | null => (id === 'nave' || id === 'sea' || id === 'garden' || id === 'dunes' ? id : null);
