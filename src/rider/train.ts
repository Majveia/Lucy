import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import type { GridCloth } from './cloth';

/** how far the train rises or falls on with the cloth before it bends into the path, m */
const LIP = 0.45;
/** half width of the train where it lies on his way and at its very end, m: it draws together, or in the player's view it would grow into a plank */
const TAIL = 0.34, TIP = 0.13;
const a = new THREE.Vector3(), b = new THREE.Vector3(), H = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), C = new THREE.Vector3(), G = new THREE.Vector3();

/**
 * The mantle is his trail. Where the simulated cloth ends the same sheet goes on: rows laid over the path he has taken, sinking from the hem onto the track of the board and lying on it like a train,
 * rising with him when he jumps. One texture holds both, cloth rows first, so that one surface runs from his shoulders to the last star: xyz in the cloth frame, w metres from the shoulders.
 * Current rows first, then those of the frame before.
 */
export class Train {
  readonly tex: THREE.DataTexture; /** rows of cloth and train together */ readonly rows: number; /** metres of path it covers now */ len = 0; readonly d: Float32Array;
  private readonly N = 128; private hist: Float64Array; private head = 0; private count = 0; private last = new THREE.Vector3(); private e: Float32Array; private off: Float32Array; private phase = 0; /** metres of his way between the board and the hem */ private lag = 0;
  constructor(readonly cloth: GridCloth, readonly extra: number) { const nx = cloth.nx; this.rows = cloth.ny + extra; this.d = new Float32Array(nx * this.rows * 2 * 4); this.hist = new Float64Array(this.N * 18); this.e = new Float32Array(nx); this.off = new Float32Array(nx * 3); for (let i = 0; i < nx; i++) this.e[i] = (2 * i) / (nx - 1) - 1; this.tex = new THREE.DataTexture(this.d, nx, this.rows * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; }
  hold() { const n = this.d.length / 2; this.d.copyWithin(n, 0, n); this.tex.needsUpdate = true; }
  /** forget where he was */
  clear() { this.count = 0; }
  /**
   * `o` = origin of the cloth frame, `body` = the point of the ground under the board (or the board itself in the air), `n` = up there, `grounded` 0..1, `lift` = how far above the ground the train floats, `want` = metres
   */
  write(dt: number, snap: boolean, o: THREE.Vector3, vel: THREE.Vector3, foot: THREE.Vector3, n: THREE.Vector3, grounded: number, lift: number, want: number, side = 1, loose = 0, rush = 0) {
    this.hold(); const { cloth, d, hist, e, off } = this, { nx, ny, show, len: L } = cloth, NH = this.N, sp = vel.length(); this.phase += dt * 3.4;
    for (let j = 0, k = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++, k += 3, q += 4) { d[q] = show[k]; d[q + 1] = show[k + 1]; d[q + 2] = show[k + 2]; d[q + 3] = (L * j) / (ny - 1); }
    /* what falls below the ground lies on it */ if (grounded > 0.01) { a.copy(foot).sub(o); const f = a.dot(n) + 0.035; for (let k = nx * 6, q = nx * 8, w = nx * 24; k < nx * ny * 3; k += 3, q += 4) { const h = f - show[k] * n.x - show[k + 1] * n.y - show[k + 2] * n.z; if (h > -0.05) { const g = grounded * Math.min(1, (k - nx * 5) / w) * (h > 0.05 ? h : (h + 0.05) * (h + 0.05) * 5); d[q] += n.x * g; d[q + 1] += n.y * g; d[q + 2] += n.z * g; } } }
    /* the hem as it is now: middle, half width across, direction, and what is left of its shape */
    const r = (ny - 1) * nx * 3, l = r + (nx - 1) * 3, m = r + (nx >> 1) * 3, u = m - nx * 9; S.set(show[l] - show[r], show[l + 1] - show[r + 1], show[l + 2] - show[r + 2]).multiplyScalar(0.5); H.set(show[l] + show[r], show[l + 1] + show[r + 1], show[l + 2] + show[r + 2]).multiplyScalar(0.25).addScaledVector(a.set(show[m], show[m + 1], show[m + 2]), 0.5); T.set(show[m] - show[u], show[m + 1] - show[u + 1], show[m + 2] - show[u + 2]).normalize(); for (let i = 0; i < nx; i++) for (let k = 0; k < 3; k++) off[i * 3 + k] = show[r + i * 3 + k] - H.getComponent(k) - S.getComponent(k) * e[i];
    /* memory of the way: distance, hem, half width, foot, up, grounded, heading */
    C.copy(o); if (this.count && (snap || C.distanceTo(this.last) > 60)) this.count = 0; const step = this.count ? C.distanceTo(this.last) : 0; let dist = this.count ? hist[this.head * 18] : 0; if (!this.count) { this.count = 1; this.last.copy(C); } else if (step > 0.10) { const from = hist[this.head * 18 + 17]; this.head = (this.head + 1) % NH; this.count = Math.min(NH, this.count + 1); hist[this.head * 18 + 17] = from + step; dist = from + step; this.last.copy(C); } else dist = hist[this.head * 18 + 17] + step;
    { const k = this.head * 18; if (this.count === 1) hist[k + 17] = 0; hist[k] = dist; hist[k + 1] = H.x + o.x; hist[k + 2] = H.y + o.y; hist[k + 3] = H.z + o.z; hist[k + 4] = S.x; hist[k + 5] = S.y; hist[k + 6] = S.z; hist[k + 7] = foot.x; hist[k + 8] = foot.y; hist[k + 9] = foot.z; hist[k + 10] = n.x; hist[k + 11] = n.y; hist[k + 12] = n.z; hist[k + 13] = grounded; const w = sp > 0.5 ? 1 / sp : 0; hist[k + 14] = vel.x * w; hist[k + 15] = vel.y * w; hist[k + 16] = vel.z * w; }
    /* the hem already hangs a stretch behind him: there the train meets his way, never further ahead, or it would fold forward */
    const vx = sp > 0.5 ? vel.x / sp : 0, vy = sp > 0.5 ? vel.y / sp : 0, vz = sp > 0.5 ? vel.z / sp : 0; { a.copy(foot).sub(o); const g = clamp(-((H.x - a.x) * vx + (H.y - a.y) * vy + (H.z - a.z) * vz), 0, L); this.lag = snap ? g : this.lag + (g - this.lag) * Math.min(1, dt * 12); }
    const old = (this.head - this.count + 1 + NH) % NH, room = this.count > 1 ? dist - hist[old * 18] : 0; this.len = Math.min(want, Math.max(0, room - 0.05 - this.lag)); const len = this.len;
    let q = ny * nx * 4, bh = 0, bf = 0; for (let j = 1; j <= this.extra; j++) {
      const beh = len * Math.pow(j / this.extra, 1.12), at = dist - beh, af = at - this.lag; const seek = (x: number, k: number) => { while (k < this.count - 2 && hist[((this.head - k - 1 + NH) % NH) * 18] > x) k++; return k; }, set = (x: number, k: number) => { A = ((this.head - k + NH) % NH) * 18; B = (this.count > 1 ? (this.head - k - 1 + NH) % NH : this.head) * 18; f = clamp((hist[A] - x) / Math.max(1e-5, hist[A] - hist[B])); }, h = (k: number) => hist[A + k] + (hist[B + k] - hist[A + k]) * f; let A = 0, B = 0, f = 0;
      /* where the hem was */ bh = seek(at, bh); set(at, bh); C.set(h(1) - o.x, h(2) - o.y, h(3) - o.z); a.set(h(4), h(5), h(6)); const wide = a.length(); a.divideScalar(Math.max(1e-4, wide));
      /* where the board was */ bf = seek(af, bf); set(af, bf); G.set(h(7) - o.x, h(8) - o.y, h(9) - o.z); N.set(h(10), h(11), h(12)).normalize(); b.set(h(14), h(15), h(16)); const was = h(13), on = was * smooth(0.0, 2.6, beh), rip = Math.sin(beh * 1.9 - this.phase) * 0.6 + Math.sin(beh * 3.7 - this.phase * 1.7 + 1) * 0.4, lip = LIP * (1 - Math.exp(-beh / LIP)) * (1 - on); G.addScaledVector(N, lift + (0.030 + 0.010 * beh) * (0.5 + 0.5 * rip) * smooth(0, 1, beh));
      /* flat on the ground, the same edge on the same side */ S.crossVectors(b, N); if (S.lengthSq() > 1e-6) { S.normalize(); if (S.dot(a) < 0) S.negate(); a.lerp(S, on); if (a.lengthSq() < 0.05) a.copy(S); a.normalize(); }
      C.lerp(G, on); C.x += (T.x + vx) * lip; C.y += (T.y + vy) * lip; C.z += (T.z + vz) * lip; C.addScaledVector(N, 0.10 * rip * smooth(0.2, 2.5, beh) * (1 - on)); /* blown to one side of his way, never a post straight behind him */ S.crossVectors(b, N); if (S.lengthSq() > 1e-6) C.addScaledVector(S.normalize(), -side * (0.30 + 1.25 * loose) * (1 - Math.exp(-beh / 3.2)) + (0.07 + 0.15 * loose) * Math.sin(beh * 1.35 - this.phase * 0.8) * smooth(0.4, 3, beh)); /* never under the ground it is passing over */ if (was > 0.01) { const low = (G.x - C.x) * N.x + (G.y - C.y) * N.y + (G.z - C.z) * N.z; if (low > 0) C.addScaledVector(N, low * was); }
      /* it draws together towards its end */ const w1 = (TAIL + (TIP - TAIL) * smooth(0.15, 1, beh / Math.max(1, len))) * (1 - 0.30 * rush), hw = wide + (w1 - wide) * smooth(0, 2.0, beh), keep = Math.exp(-beh / 0.40);
      for (let i = 0; i < nx; i++, q += 4) { const w = hw * e[i], c = (0.045 * rip * e[i] + 0.020 * Math.sin(beh * 2.3 + e[i] * 2.2 - this.phase)) * smooth(0.1, 1.5, beh); d[q] = C.x + a.x * w + N.x * c + off[i * 3] * keep; d[q + 1] = C.y + a.y * w + N.y * c + off[i * 3 + 1] * keep; d[q + 2] = C.z + a.z * w + N.z * c + off[i * 3 + 2] * keep; d[q + 3] = L + beh; }
    }
    if (snap) this.hold(); this.tex.needsUpdate = true;
  }
}
