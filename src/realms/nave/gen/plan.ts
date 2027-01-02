/**
 * THE NAVE · every dimension of the building.
 * Pure data and maths: shared by the runtime, the offline path tracer, the shaders and the collision.
 * Metres. The rider enters at the west (+Z) and looks down -Z towards the rose.
 */
export const BAY = 11;            // pier axis to pier axis
export const HW = 13;             // pier axis from the centre line
export const AX = 25;             // inner face of the aisle wall
export const ZW = 16.5;           // west wall, inner face
export const NB = 13;             // nave bays
export const ZX0 = ZW - NB * BAY; // -126.5 west crossing piers
export const XS = 2 * HW;         // crossing is square
export const ZX1 = ZX0 - XS;      // -152.5 east crossing piers
export const CB = 3;              // choir bays
export const ZC = ZX1 - CB * BAY; // -185.5 end of the choir
export const ZE = ZC - 2 * BAY;   // -207.5 east wall, inner face (the glass of the rose sits 0.9 m behind)
export const TB = 2;              // transept bays per arm
export const XT = HW + TB * BAY;  // 35 end walls of the transept

/** half thickness of the arcade wall */
export const WT = 1.2;
/** arcade */
export const ARC = { a: 3.9, spring: 15.2, rise: 7.1, impost: 13.9 };
/** triforium gallery */
export const TRI = { y0: 26, y1: 34.2, rail: 27.15, spring: 30.5, rise: 1.75, back: 2.3, n: 4 };
/** clerestory window: outer arch */
export const CLR = { a: 3.7, sill: 35.4, spring: 44.6, rise: 7.2, glass: 0.55 };
/** vault */
export const VLT = { spring: 41, crown: 61, boss: 61.7, wall: 57.6, sx: 11.45 };
/** aisle */
export const AIS = { spring: 14.6, crown: 23.0, boss: 23.3, pipeX: 19.4, pipeR: 5.6 };
export const AWN = { a: 2.55, sill: 6.0, spring: 12.4, rise: 4.96, glass: 0.75 };
/** a cantilevered walk at triforium level, rideable */
export const LEDGE = { x0: 9.7, x1: 15.2, y: 26 };
/** windows share one normalised layout: two lancets and a roundel (fractions of width / height) */
export const WIN = { lu: 0.25, la: 0.2324, ls: 0.463, lr: 0.201, rv: 0.768, rr: 0.2365 };
/** lancets under a great rose */
export const LAN = { n: 5, a: 1.55, step: 3.75, sill: 7.6, spring: 20.2, rise: 3.4 };
/** the rose: the Eye */
export const ROSE = { y: 38.6, r: 12, z: ZE - 0.9 };
/**
 * The only light there is: a golden star behind the rose. At vespers it stands low, a little to the right, and lays the window down the whole length of the nave,
 * from the crossing to the door: its sun across the way of whoever enters (pupil at x -2.6, z -60), its petals on the floor to both sides and up the left arcade.
 */
export const STAR_A: [number, number, number] = [7.4, 148, ZE - 0.9 - 420];
/**
 * The same star when the stone has woken: far away and high, so that the whole window lies on the floor from pier to pier, sharp, twenty-eight metres wide and
 * sixty-five long. It breathes: its pupil goes round the middle of the wheel (x 0, z) once in thirty-two bars, sx and sz metres away from it.
 * STAR_B is one end of its swing (the other is the mirror image), for which the shadows of the building are baked.
 */
export const WHEEL = { z: -118, sx: 2.2, sz: 1.8, far: 620 };
/** one clock for glass and people: everything rests on the beat and goes on between two of them */
export const stepOf = (beats: number) => { const n = Math.floor(beats), f = Math.min(1, Math.max(0, (beats - n - 0.12) / 0.8)); return n + f * f * (3 - 2 * f); };
/** how far the wheel has turned (radians, clockwise as seen from the nave): five and a half degrees a bar, once round in sixty-four */
export const turnOf = (beats: number) => ((stepOf(beats) * Math.PI) / 128) % (Math.PI * 2);
/** where the pupil of the window lies on the floor */
export const pupilOf = (beats: number): [number, number] => { const h = (stepOf(beats) * Math.PI) / 64; return [WHEEL.sx * Math.sin(h), WHEEL.z + WHEEL.sz * Math.cos(h)]; };
/** the star whose light lays the pupil of the rose on the floor at (x, z) */
export function starFor(x: number, z: number): [number, number, number] { const f = WHEEL.far / Math.hypot(x, ROSE.y, z - ROSE.z); return [-x * f, ROSE.y * (1 + f), ROSE.z - (z - ROSE.z) * f]; }
/** where light that passes the window at radius r (1 = rim) and angle a (clockwise from the top, seen from the nave) meets the floor */
export function onFloor(r: number, a: number, S = starFor(0, WHEEL.z)): [number, number] { const wx = ROSE.r * r * Math.sin(a), wy = ROSE.y + ROSE.r * r * Math.cos(a), k = S[1] / (S[1] - wy); return [S[0] + (wx - S[0]) * k, S[2] + (ROSE.z - S[2]) * k]; }
export const STAR_B: [number, number, number] = starFor(-WHEEL.sx, WHEEL.z);
/**
 * The edge of life. At the strike the star comes down behind the rose: the picture of the window slides out from under it and grows down the whole nave, its rim runs from the altar (z0) to the west door (z1).
 * k0, k1: between which values of the awakening. Afterwards the wheel swings back to where the people dance.
 */
export const RUN = { k0: 0.404, k1: 0.86, z0: -198, z1: 14 };
/** where the pupil has to lie so that the upper rim of the rose lands at zf */
function pupilFor(zf: number): number { let z = ROSE.z + (zf - ROSE.z) * 0.76; for (let i = 0; i < 12; i++) { const S = starFor(0, z), y = ROSE.y + ROSE.r, e = S[2] + ((ROSE.z - S[2]) * S[1]) / (S[1] - y) - zf; z -= e * 0.72; } return z; }
const RUNZ = Array.from({ length: 65 }, (_, i) => pupilFor(RUN.z0 + ((RUN.z1 - RUN.z0) * i) / 48));
/** pupil of the running wheel. u 0..1 from the altar to the door, up to 1.33 beyond it (so that the edge also leaves the aisles) */
export function runZ(u: number): number { const x = Math.min(63.999, Math.max(0, u * 48)), i = Math.floor(x); return RUNZ[i] + (RUNZ[i + 1] - RUNZ[i]) * (x - i); }
/** and it does not come straight down the middle: it swings to the left wall and back, so that the right side of the hall wakes last */
export const runX = (u: number) => -5 * Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
/** where the one stands who raises her hand into the light (x, z) */
export const HERO_AT: [number, number] = [7.5, -87];
/** metres by which the edge has passed a place, measured across the light: the same as n_wave in light.ts */
export function waveAt(x: number, y: number, z: number, S: [number, number, number]): number { const Y = Math.min(y, 3) * 0.35 + Math.max(y - 3, 0) * 0.22, D = ROSE.z - S[2], f = D / (D + Math.max(z - ROSE.z, 0)), qx = Math.abs(S[0] + (x - S[0]) * f), qy = S[1] + (Y - S[1]) * f, a = Math.min(qx, 11.8), b = qx - a; return ROSE.y + Math.sqrt(ROSE.r * ROSE.r - a * a) - qy - Math.min(b, 1) * 5.4 - Math.max(b - 1, 0); }
/** the value of the awakening at which the edge runs through a place */
export function reachedAt(x: number, y: number, z: number): number { let a = 0, b = 1.33; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (waveAt(x, y, z, starFor(runX(m), runZ(m))) > 0) b = m; else a = m; } return RUN.k0 + (RUN.k1 - RUN.k0) * b; }

/** two-centred arch: radius for half span a and rise h */
export const archR = (a: number, h: number) => (h * h + a * a) / (2 * a);
/** intrados height above the springing at distance x from the axis (|x| <= a) */
export function archY(x: number, a: number, h: number) { const R = archR(a, h), d = Math.abs(x) + (R - a); return Math.sqrt(Math.max(R * R - d * d, 0)); }
/** inverse: half width at height y above springing */
export function archX(y: number, a: number, h: number) { const R = archR(a, h); return Math.sqrt(Math.max(R * R - y * y, 0)) - (R - a); }

/** z of every free-standing pier on one side */
export const pierZ: number[] = (() => { const o: number[] = []; for (let k = 0; k < NB; k++) o.push(ZW - k * BAY); for (let k = 1; k <= CB; k++) o.push(ZX1 - k * BAY); return o; })();
/** z of every bay centre on one side (nave then choir) */
export const bayZ: number[] = (() => { const o: number[] = []; for (let k = 0; k < NB; k++) o.push(ZW - (k + 0.5) * BAY); for (let k = 0; k < CB; k++) o.push(ZX1 - (k + 0.5) * BAY); return o; })();
/** corners of the crossing */
export const crossZ = [ZX0, ZX1];

/** materials */
export const MAT = { basalt: 0, obsidian: 1, gold: 2, floor: 3, glass: 4, lead: 5, pipe: 6, web: 7, tuff: 8, wax: 9, cloth: 10, dark: 11, fresco: 12 } as const;
/** light sets, in shipping order */
export const SETS = ['window', 'candle', 'column', 'shaft', 'rose'] as const;

/** halos of candles strung along the line of sight from the entrance to the rose */
export const EYE0 = { y: 3.0, z: 6 };
const HALO_ELEV = 0.17;
export const HALOS = [-34, -58, -82, -106, -140, -168].map((z, i) => ({ z, y: EYE0.y + (EYE0.z - z) * Math.tan(HALO_ELEV), r: 8.6, n: 60 + 6 * (i % 2) }));
/** fallen shells of vault: launch ramps. z = foot, the lip lies `l` further east */
export const RAMPS = [{ x: -6.7, z: -44, w: 5.2, l: 13, h: 3.5 }, { x: 6.7, z: -65, w: 5.4, l: 14, h: 4.0 }, { x: -6.7, z: -156, w: 5.0, l: 12, h: 3.2 }];
/** the surface one rides on, with its normal: the same curve the fallen pieces are built from. Returns 0 outside */
export function rampAt(x: number, z: number, n: { set(x: number, y: number, z: number): unknown }): number { for (const r of RAMPS) { const u = (r.z - z) / r.l, v = (x - r.x) / (r.w / 2); if (u > 0 && u < 1 && Math.abs(v) < 1) { const hw = r.w / 2 + 0.55, e = (x - r.x) / hw, s = u * u * (1.55 - 0.55 * u), c = 1 - 0.16 * e * e, dz = (r.h / r.l) * u * (3.1 - 1.65 * u) * c, dx = (r.h * s * -0.32 * e) / hw, l = Math.hypot(dx, 1, dz); n.set(-dx / l, 1 / l, dz / l); return r.h * s * c; } } return 0; }
/** steps and dais of the sanctuary */
export const DAIS = { z0: -188, z1: -193, y: 1.5, n: 5 };
export const daisY = (z: number) => DAIS.y * Math.min(1, Math.max(0, (DAIS.z0 - z) / (DAIS.z0 - DAIS.z1)));
export const HEART: [number, number, number] = [0, 5.0, -200.5];

/** glass designs: 0..7 windows, 8..10 the five lancets under a rose (two per layer) */
export const TILES = 8, LAYERS = 11;
export const tileOf = (k: number, side: number) => (k * 5 + (side > 0 ? 0 : 7)) % TILES;
/** hanging cloths of gold and copper tiles. Right side: x = plane, (z0,z1) edges, top and hem; q = 1: hangs across a transept arm */
export interface ClothSpec { x: number; z: number; w: number; top: number; drop: number; q: 0 | 1; nu: number; nv: number; seed: number }
export const CLOTHS: ClothSpec[] = [
  { x: -10.15, z: bayZ[2], w: 8.6, top: 23.4, drop: 10.5, q: 0, nu: 54, nv: 46, seed: 1 }, { x: 10.15, z: bayZ[4], w: 8.6, top: 23.4, drop: 11.5, q: 0, nu: 54, nv: 50, seed: 2 },
  { x: -10.15, z: bayZ[7], w: 8.6, top: 23.4, drop: 11.0, q: 0, nu: 54, nv: 48, seed: 3 }, { x: 10.15, z: bayZ[9], w: 8.6, top: 23.4, drop: 10.0, q: 0, nu: 54, nv: 44, seed: 4 },
  { x: -24.5, z: crossZ[0] - HW, w: 17, top: 33, drop: 21, q: 0, nu: 84, nv: 76, seed: 5 }, { x: 24.5, z: crossZ[0] - HW, w: 17, top: 33, drop: 20, q: 0, nu: 84, nv: 72, seed: 6 },
];
/** folds across a cloth: one for every loop it hangs from */
export const foldsOf = (c: ClothSpec) => (c.w > 12 ? 13 : 7);
/** resting shape of a cloth. u across, v down. It is slung over its pole at the loops, sags between them and falls in deep folds (the same in life.ts, n_cloth) */
export function clothPoint(c: ClothSpec, u: number, v: number): [number, number, number] {
  const s = c.x > 0 ? -1 : 1, k = c.seed * 1.7, N = foldsOf(c), T = Math.PI * 2; const a = (u - 0.5) * (1 - 0.05 * v * (0.6 + 0.4 * Math.sin(k))); const lp = 0.5 - 0.5 * Math.cos(T * u * N), hem = 1 - 0.03 * Math.sin(u * 9 + k) - 0.025 * Math.sin(u * 23 + k * 2); const y = c.top + (0.10 - 0.26 * lp) * Math.pow(1 - v, 5) - v * c.drop * hem;
  const ph = T * u * N + (0.7 * Math.sin(v * 3.1 + k) + 0.5 * Math.sin(v * 6.3 + u * 5 + k * 2)) * v, t = Math.min(1, v / 0.5), am = 0.06 + 0.17 * t * t * (3 - 2 * t); const d = (0.27 + Math.cos(ph) * am * (0.8 + 0.2 * Math.sin(u * 7 + k * 3)) + 0.05 * Math.cos(2 * ph + k) * v + 0.3 * v * v * (0.5 + 0.5 * Math.sin(k * 2))) * (c.w > 12 ? 1.4 : 1);
  return [c.x + s * d, y, c.z + a * c.w];
}
