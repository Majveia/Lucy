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
/** key light: a small golden sun standing exactly behind the rose as seen from the entrance */
export const SUN_A_ELEV = 0.170; // rad
export const sunA: [number, number, number] = [0, Math.sin(SUN_A_ELEV), -Math.cos(SUN_A_ELEV)];
/** cold star, high on the right and ahead: its shafts fall through the south windows to the left, towards the viewer */
const nb = (x: number, y: number, z: number): [number, number, number] => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
export const sunB = nb(0.50, 0.92, -0.40);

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
export const MAT = { basalt: 0, obsidian: 1, gold: 2, floor: 3, glass: 4, lead: 5, pipe: 6, web: 7, tuff: 8, wax: 9, cloth: 10, dark: 11 } as const;
/** light sets, in shipping order */
export const SETS = ['day', 'candle', 'column', 'rib', 'rose'] as const;

/** halos of candles strung along the line of sight from the entrance to the rose */
export const EYE0 = { y: 3.0, z: 6 };
export const HALOS = [-34, -58, -82, -106, -140, -168].map((z, i) => ({ z, y: EYE0.y + (EYE0.z - z) * Math.tan(SUN_A_ELEV), r: 8.6, n: 60 + 6 * (i % 2) }));
/** fallen shells of vault: launch ramps. z = foot, the lip lies `l` further east */
export const RAMPS = [{ x: -6.7, z: -44, w: 5.2, l: 13, h: 3.5 }, { x: 6.7, z: -78, w: 5.4, l: 14, h: 4.0 }, { x: -6.7, z: -108, w: 5.0, l: 12, h: 3.2 }];
export function rampY(x: number, z: number): number { for (const r of RAMPS) { const u = (r.z - z) / r.l, v = (x - r.x) / (r.w / 2); if (u > 0 && u < 1 && Math.abs(v) < 1) { const s = u * u * (1.55 - 0.55 * u); return r.h * s * (1 - 0.16 * v * v); } } return 0; }
/** the same surface with its normal, so that nobody trips over the lip. Returns 0 outside */
export function rampAt(x: number, z: number, n: { set(x: number, y: number, z: number): unknown }): number { for (const r of RAMPS) { const u = (r.z - z) / r.l, v = (x - r.x) / (r.w / 2); if (u > 0 && u < 1 && Math.abs(v) < 1) { const s = u * u * (1.55 - 0.55 * u), c = 1 - 0.16 * v * v, dz = (r.h / r.l) * u * (3.1 - 1.65 * u) * c, dx = (r.h * s * -0.32 * v) / (r.w / 2), l = Math.hypot(dx, 1, dz); n.set(-dx / l, 1 / l, dz / l); return r.h * s * c; } } return 0; }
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
  { x: -9.35, z: bayZ[2], w: 8.6, top: 25.5, drop: 10.5, q: 0, nu: 54, nv: 46, seed: 1 }, { x: 9.35, z: bayZ[4], w: 8.6, top: 25.5, drop: 11.5, q: 0, nu: 54, nv: 50, seed: 2 },
  { x: -9.35, z: bayZ[7], w: 8.6, top: 25.5, drop: 11.0, q: 0, nu: 54, nv: 48, seed: 3 }, { x: 9.35, z: bayZ[9], w: 8.6, top: 25.5, drop: 10.0, q: 0, nu: 54, nv: 44, seed: 4 },
  { x: -24.5, z: crossZ[0] - HW, w: 17, top: 33, drop: 21, q: 0, nu: 84, nv: 76, seed: 5 }, { x: 24.5, z: crossZ[0] - HW, w: 17, top: 33, drop: 20, q: 0, nu: 84, nv: 72, seed: 6 },
];
/** resting shape of a cloth. u across, v down */
export function clothPoint(c: ClothSpec, u: number, v: number): [number, number, number] {
  const s = c.x > 0 ? -1 : 1, k = c.seed * 1.7; const gather = 1 - 0.14 * v * (0.5 + 0.5 * Math.sin(k)); const a = (u - 0.5) * gather; const hem = 1 - 0.1 * Math.sin(u * 9 + k) * Math.sin(u * 4.1 + k * 2) - 0.12 * Math.pow(Math.abs(2 * u - 1), 3);
  const sag = 0.035 * c.drop * 4 * u * (1 - u); const y = c.top - sag * (1 - v) * 0.8 - v * c.drop * hem;
  const f = Math.sin(u * 19 + k + 2.2 * v + Math.sin(v * 5 + k) * 0.7) * 0.34 + Math.sin(u * 41 + k * 3 - 3 * v) * 0.1 + Math.sin(v * 13 + u * 6 + k) * 0.08; const d = 0.12 + (0.25 + 0.75 * v) * (0.36 + f) * (c.w > 12 ? 1.6 : 1);
  return [c.x + s * d, y, c.z + a * c.w];
}
