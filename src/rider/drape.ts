import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, smooth } from '../core/math';
import type { Guide } from './cloth';

/**
 * The composition of the mantle, in his own frame (x right, y up, z back). Three directions the cloth takes, at the shoulders, half way and at the hem (3 x 3); half width in the middle and at the tip;
 * how far it turns over as a whole (radians); length in metres; height of the wave that travels down; how far its lower edge curls over (radians: there the lining shows); where the turning begins, 0 at the shoulders.
 * At speed it leaves both shoulders in a narrow fan, falls past him on one side, below the line of his head, and turns into the way he came: there the train takes over (train.ts).
 */
export const FORM = {
  rest: [-0.24, -1, 0.24, -0.12, -1, 0.08, -0.16, -1, 0.02, 0.50, 0.62, 0, 1.30, 0.012, 1.0, 0.16],
  cruise: [-0.92, -0.46, 0.36, -0.66, -0.56, 0.58, 0.10, -0.34, 0.94, 0.40, 0.42, 0.35, 2.50, 0.07, 0.8, 0.16],
  rush: [-0.92, -0.22, 0.50, -0.58, -0.34, 0.76, 0.06, -0.16, 1.00, 0.42, 0.42, 0.45, 2.90, 0.09, 0.5, 0.10],
  air: [-0.70, -0.06, 0.70, -0.52, 0.22, 0.82, -0.16, 0.26, 0.95, 0.62, 0.50, 1.10, 2.60, 0.11, 0.3, -0.10],
  dive: [-0.30, -0.25, 0.95, -0.42, 0.02, 0.90, -0.20, 0.10, 0.97, 0.52, 0.44, 0.80, 2.70, 0.16, 0.40, 0.05],
};
/** springs of the sixteen: the shoulders answer first, the tip last */
const NF = 16, TEMPER = [1.9, 1.9, 1.9, 1.35, 1.35, 1.35, 0.95, 0.95, 0.95, 1.1, 1.1, 0.95, 0.60, 0.8, 1.0, 1.0];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), inv = Q(), level = Q(), tilt = Q(), a = V(), b = V(), W = V(), N = V(), E = V(), F = V(), bend = V(), t0 = V(), t1 = V();

/** Turns what he does into the line the mantle is meant to fall in: one form blends into the next, every number of it on its own lazy spring. */
export class Drape {
  readonly guide: Guide; /** metres from the shoulders to the hem */ len = FORM.rest[12]; /** 0 standing .. 1 riding */ go = 0;
  private x = new Float64Array(NF); private v = new Float64Array(NF); private t = new Float64Array(NF); private wave = 0; private kAir = 0; private kDive = 0; private hold = 1; private side = 1; private lag = Q(); private rows: THREE.Quaternion[] = [];
  /** 0..1 how far it has stepped aside, because it stood between the player's eye and his head or the point he flies to */ aside = 0; /** lowest place of the cloth below the shoulders, m */ floor = -9; /** to the right in the player's picture (cloth frame) */ readonly level = new THREE.Vector3(1, 0, 0);
  /**
   * The mantle never stands in the way. Looks at every seventh node of the cloth `p`: does it cover his head and halo (`head`), or the disc round the point he is flying to (`way`, unit), seen from `eye`?
   * Then the whole line steps aside, quickly, and comes back slowly. All in the cloth frame.
   */
  yield(dt: number, p: Float32Array, eye: THREE.Vector3, head: THREE.Vector3, way: THREE.Vector3, tan: number) {
    a.subVectors(head, eye); const D = a.length(); if (D < 0.5) return; a.divideScalar(D); let s = 0, n = 0; /* what is sewn to his shoulders is always near his head, and a little further down his own body is in the way */ const from = Math.ceil((p.length / 3) * 0.17) * 3, far = p.length * 0.30; for (let k = from; k < p.length; k += 21, n++) { b.set(p[k], p[k + 1], p[k + 2]).sub(eye); const l = b.lengthSq(), h = b.dot(a) / D, g = b.dot(way); let w = 0; if (h > 0.08 && h < 0.985) w = 1 - smooth(0.20, 0.38, Math.sqrt(Math.max(0, l - h * h * D * D)) / h); if (g > 0.3 && k > far) w = Math.max(w, 1 - smooth(0.09, 0.17, Math.sqrt(Math.max(0, l - g * g)) / g / tan)); s += w; }
    const c = clamp((s / Math.max(1, n)) * 12 - 0.10); this.aside += c > 0 ? (1 - this.aside) * (1 - Math.exp(-dt * 7 * c)) : -this.aside * (1 - Math.exp(-dt * 0.45));
  }
  constructor(private ctx: Ctx, private ny: number) { const f = () => new Float32Array(ny * 3); this.guide = { c: f(), w: f(), n: f(), r: f(), right: 1, left: 0, k: 0 }; for (let j = 0; j < ny; j++) this.rows.push(Q()); }

  /** where the cloth runs at v = 0..1 */
  private way(v: number, o: THREE.Vector3) { const X = this.x, k = v < 0.5 ? 0 : 3, m = v < 0.5 ? smooth(0, 1, v * 2) : smooth(0, 1, v * 2 - 1); return o.set(X[k] + (X[k + 3] - X[k]) * m, X[k + 1] + (X[k + 4] - X[k + 1]) * m, X[k + 2] + (X[k + 5] - X[k + 2]) * m).normalize(); }

  /** `s` air speed, `q` his orientation, `pin` the sewn edge in the cloth frame */
  update(dt: number, snap: boolean, s: number, q: THREE.Quaternion, pin: Float32Array) {
    const G = this.guide, pl = this.ctx.player, X = this.x, U = this.v, T = this.t, t = this.ctx.time, ny = this.ny; const e = (tau: number) => (snap ? 1 : damp(dt, tau)); const go = (this.go = smooth(2, 20, Math.max(pl.speed, 0.55 * s))), rush = clamp(Math.max(pl.surge * smooth(30, 60, s), smooth(58, 130, s) * 0.8));
    this.kAir += ((pl.mode === 'air' ? smooth(0.02, 0.28, pl.airTime) : 0) - this.kAir) * e(0.10); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3); const mix = (F: number[], k: number) => { if (k > 0.0005) for (let i = 0; i < NF; i++) T[i] += (F[i] - T[i]) * k; }; T.set(FORM.rest); mix(FORM.cruise, go); mix(FORM.rush, rush); mix(FORM.air, this.kAir * (0.25 + 0.75 * go)); mix(FORM.dive, this.kDive);
    /* falling lifts it, climbing presses it down; a right turn throws it higher and opens it, in a left turn it goes over to the other side */
    a.copy(pl.vel).applyQuaternion(inv.copy(q).invert()); const vy = clamp(-a.y * 0.05, -0.35 + 0.27 * this.kAir, 0.60), c = clamp(pl.carve * 0.6 + pl.bank * 0.5, -1, 1), cr = Math.max(0, c), side = (this.side = this.side > 0 ? (c < -0.30 ? -1 : 1) : c > -0.04 ? 1 : -1); /* one side or the other, never half way: there it would hang in front of him */ T[1] += 0.3 * vy + 0.20 * Math.abs(c) * go; T[4] += 0.8 * vy + 0.24 * Math.abs(c) * go; T[7] += 0.5 * vy + 0.10 * cr * go; T[9] += 0.08 * Math.abs(c) * go; T[11] += 0.35 * Math.abs(c) * go; T[4] += (0.05 * Math.sin(t * 0.71) + 0.03 * Math.sin(t * 1.33 + 1)) * go; T[7] += 0.07 * Math.sin(t * 0.93 + 2) * go; T[6] += 0.03 * Math.sin(t * 0.52) * (1 - go);
    T[0] *= side; T[3] *= side; T[6] *= side;
    /* stepping aside means sideways in the picture: level, away from his head and from the horizon, however far he leans */ { const k = this.aside * go; b.set(-(Math.sign(side) || 1), 0, 0).lerp(a.copy(this.level).multiplyScalar(-(Math.sign(side) || 1)).applyQuaternion(inv), 0.5).normalize(); T[0] += (1.05 * b.x - T[0]) * 0.72 * k; T[1] += (1.05 * b.y - 0.10 - T[1]) * 0.36 * k; T[2] *= 1 - 0.45 * k; T[3] += (b.x - T[3]) * 0.45 * k; T[4] += (b.y - T[4]) * 0.22 * k; T[5] *= 1 - 0.35 * k; T[6] += 0.18 * b.x * k; }
    /* when it changes sides it swings through below him, not across his back and the horizon */ { const k = (1 - smooth(0.15, 0.70, Math.abs(X[3]))) * go; T[1] -= 0.7 * k; T[4] -= 1.6 * k; T[7] -= 1.2 * k; }
    /* it only grows once it is off the ground */ T[12] = FORM.rest[12] + (T[12] - FORM.rest[12]) * smooth(0.12, 0.88, go); T[11] *= side; G.right += (Math.max(0, side) - G.right) * e(0.25); G.left += (Math.max(0, -side) - G.left) * e(0.25);
    for (let i = 0; i < NF; i++) { if (snap) { X[i] = T[i]; U[i] = 0; continue; } const w = TEMPER[i] * Math.PI * 2, z = i === 12 ? 2 : 1.25, n = Math.max(1, Math.ceil(dt * w * 2)), h = dt / n; for (let j = 0; j < n; j++) { U[i] += (w * w * (T[i] - X[i]) - z * w * U[i]) * h; X[i] += U[i] * h; } }
    this.hold += ((pl.trick ? 0.35 : 1) - this.hold) * e(pl.trick ? 0.05 : 0.25); G.k = 62 * this.hold; this.wave += dt * Math.PI * 2 * (0.32 + 0.42 * go + 0.40 * rush); const L = (this.len = Math.max(0.9, X[12])), step = L / (ny - 1), dv = 0.04;
    /* only the shoulders lean with him: further down the cloth knows where the ground is, and it follows him late, swinging round in an arc */ level.copy(q); if (!pl.trick) level.premultiply(tilt.setFromAxisAngle(pl.fwd, -pl.bank * 0.85)); if (snap) this.lag.copy(level); else this.lag.slerp(level, damp(dt, 0.20)); for (let j = 0; j < ny; j++) this.rows[j].copy(q).slerp(this.lag, Math.pow(j / (ny - 1), 0.55));
    /* a frame that travels down the curve without spinning, then the one turn it is meant to make */
    const l = pin.length - 3; let x = 0, y = 0, z = 0; W.set(pin[l] - pin[0], pin[l + 1] - pin[1], pin[l + 2] - pin[2]).applyQuaternion(inv).normalize();
    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1), R = this.rows[j]; this.way(v, b); if (!j) W.addScaledVector(b, -W.dot(b)).normalize(); else { const k = b.dot(W) / (1 + a.dot(b)); W.addScaledVector(a, -k).addScaledVector(b, -k); W.addScaledVector(b, -W.dot(b)).normalize(); x += b.x * step; y += b.y * step; z += b.z * step; /* it comes down to the ground and runs on over it */ if (y < this.floor) y += (this.floor - y) * 0.75; } a.copy(b); N.crossVectors(b, W); // outward
      const tw = X[11] * smooth(X[15], X[15] + 0.76, v), ct = Math.cos(tw), st = Math.sin(tw), hw = v < 0.42 ? 0.30 + (X[9] - 0.30) * smooth(0, 0.36, v) : X[9] + (X[10] - X[9]) * smooth(0.42, 1, v); E.copy(W).multiplyScalar(ct).addScaledVector(N, st); F.copy(N).multiplyScalar(ct).addScaledVector(W, -st); // across the cloth, out of its face
      /* on the inside of a bend there is less room than cloth: it is gathered there instead of folding over itself */ bend.subVectors(this.way(Math.min(1, v + dv), t1), this.way(Math.max(0, v - dv), t0)).multiplyScalar(1 / ((Math.min(1, v + dv) - Math.max(0, v - dv)) * L)); const g = bend.dot(E) * hw, room = 1 / Math.sqrt(1 + (g * g) / 0.80), wide = hw * (0.5 + 0.5 * room), shift = (g > 0 ? -1 : 1) * hw * (0.5 - 0.5 * room);
      const ph = (Math.PI * 2 * v * L) / 2.1 - this.wave, up = X[13] * Math.pow(v, 1.15) * Math.sin(ph), sw = X[13] * 0.5 * v * Math.sin(ph * 0.83 + 1.1); t0.set(x, y, z).addScaledVector(N, up).addScaledVector(W, sw).addScaledVector(E, shift).applyQuaternion(R).toArray(G.c, j * 3); t0.copy(E).multiplyScalar(wide).applyQuaternion(R).toArray(G.w, j * 3); t0.copy(F).multiplyScalar(0.16 * hw * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.08)) * (0.5 + 0.5 * go)).applyQuaternion(R).toArray(G.n, j * 3);
      /* the lower edge rolls up like a leaf: arc length stays, so it comes in by what it gains in height */ const fold = X[14] * smooth(0.06, 0.80, v), o1 = fold > 0.02 ? (wide * (1 - Math.cos(fold))) / fold : 0, o2 = fold > 0.02 ? wide * (1 - Math.sin(fold) / fold) : 0; t0.copy(F).multiplyScalar(o1).addScaledVector(E, G.right >= G.left ? -o2 : o2).applyQuaternion(R).toArray(G.r, j * 3);
    }
  }
}
