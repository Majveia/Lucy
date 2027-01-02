import * as THREE from 'three';
import type { Ctx, Realm, RealmId, SparkPath } from '../../core/types';
import { clamp, damp, smooth } from '../../core/math';
import { fxMaterial } from '../../core/scene-kit';
import { BESIDE, frameUniform, T_GLSL } from './glsl';

/**
 * The way of light is alive. A shoal swims ahead of the rider along the path, weaving like a hand that writes, and leaves a
 * stroke of handwriting between itself and him: broad and thin like a reed pen, dry at the ends, with rests. He rides through it,
 * it parts around him, joins what he has gathered to his own trail and dissolves. One idea, five bodies: gold leaf and seeds (Garden),
 * plankton (Sea), splinters of stained glass (Nave), singing sand (Dust), ice and starlight (Deep).
 * No line, no object: a few thousand particles, one draw; everything they do is computed in the vertex shader from a short piece
 * of the path (64 samples per slot, rewritten on the CPU as the rider moves, so that it rides on waves and dunes).
 */
export type Body = 'leaf' | 'plankton' | 'glass' | 'grain' | 'ice' | 'spark';
interface Kind {
  body: Body; count: number;
  /** metres of written stroke, metres of sparse outriders, metres at which a path is out of sight */
  near: number; far: number; reach: number;
  /** the pen: half width of its broadest stroke, sway to the side, sway up, wave length, all in metres */
  pen: [number, number, number, number];
  /** size of one particle (m), own speed along the path (m/s), how bright */
  size: number; speed: number; gain?: number;
  /** how far ahead the shoal swims: metres at rest, seconds of the rider's speed */
  lead: [number, number];
  /** scale of everything around one particle: 1 on land, more in open space */
  scale: number;
  /** lies on the ground: [height above it, above this a path is a jump] */
  low?: [number, number]; waves?: boolean;
}
const LAND: Omit<Kind, 'body'> = { count: 11000, near: 74, far: 200, reach: 190, pen: [0.6, 1.5, 0.8, 34], size: 0.05, speed: 5, lead: [24, 0.62], scale: 1 };
export const KINDS: Partial<Record<RealmId, Kind>> = {
  nave: { ...LAND, body: 'glass', count: 12000, near: 66, far: 160, reach: 150, pen: [0.70, 1.15, 0.75, 30], size: 0.046, speed: 3.5, gain: 3 },
  garden: { ...LAND, body: 'leaf', count: 14000, near: 84, far: 230, reach: 260, pen: [0.95, 2.0, 1.0, 40], size: 0.055, speed: 7, gain: 2, lead: [26, 0.7] },
  sea: { ...LAND, body: 'plankton', count: 24000, near: 96, far: 260, reach: 320, pen: [2.1, 3.0, 0, 44], size: 0.0155, speed: 4, gain: 1.5, lead: [28, 0.75], low: [0.03, 4.6], waves: true },
  dunes: { ...LAND, body: 'grain', count: 24000, near: 96, far: 260, reach: 320, pen: [1.6, 3.2, 0, 46], size: 0.0095, speed: 11, lead: [28, 0.75], low: [0.05, 2.6] },
  deep: { ...LAND, body: 'ice', count: 16000, near: 430, far: 1500, reach: 1300, pen: [4.6, 15, 6, 230], size: 0.14, speed: 22, gain: 1.6, lead: [110, 1.35], scale: 5 },
  eye: { ...LAND, body: 'spark', count: 9000, near: 120, far: 320, reach: 420, pen: [0.8, 2.4, 1.6, 48], size: 0.045, speed: 9, lead: [26, 0.7] },
  between: { ...LAND, body: 'spark', count: 6000, near: 150, far: 420, reach: 900, pen: [0.5, 0.8, 0.5, 60], size: 0.05, speed: 20, lead: [30, 0.35], scale: 1.4 },
};
export const kindOf = (id: RealmId): Kind => KINDS[id] ?? { ...LAND, body: 'spark' };

const K = 64, SLOTS = 3, HR = SLOTS * 2, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _t = new THREE.Vector3();

/** one path, measured: even samples of its curve */
export class Line {
  readonly len: number; readonly M: number; readonly ds: number; readonly P: Float32Array; /** the notes: first at `first`, then every `span` metres */ readonly span: number; readonly first: number;
  constructor(readonly path: SparkPath, readonly index: number, readonly base: number, step: number) {
    const c = new THREE.CatmullRomCurve3(path.points, !!path.closed); c.arcLengthDivisions = Math.min(4000, path.points.length * 24); this.len = c.getLength(); this.M = Math.max(8, Math.min(1600, Math.ceil(this.len / step))); this.ds = this.len / this.M; this.P = new Float32Array((this.M + 1) * 3);
    for (let i = 0; i <= this.M; i++) { c.getPointAt(Math.min(1, i / this.M), _a); _a.toArray(this.P, i * 3); } this.span = this.len / path.count; this.first = path.closed ? 0 : this.span * 0.5;
  }
  at(s: number, o: THREE.Vector3) { const x = clamp(s / this.ds, 0, this.M - 1e-4), i = Math.floor(x), f = x - i, k = i * 3, P = this.P; return o.set(P[k] + (P[k + 3] - P[k]) * f, P[k + 1] + (P[k + 4] - P[k + 1]) * f, P[k + 2] + (P[k + 5] - P[k + 2]) * f); }
  /** metres along the path of the place nearest to p; the distance is left in `d` */
  d = 0;
  near(p: THREE.Vector3) {
    const P = this.P; let b = 0, best = 1e18; for (let i = 0; i <= this.M; i++) { const k = i * 3, x = P[k] - p.x, y = P[k + 1] - p.y, z = P[k + 2] - p.z, d = x * x + y * y + z * z; if (d < best) { best = d; b = i; } }
    const i = Math.min(b, this.M - 1), k = i * 3, tx = P[k + 3] - P[k], ty = P[k + 4] - P[k + 1], tz = P[k + 5] - P[k + 2], l2 = tx * tx + ty * ty + tz * tz || 1; const f = clamp(((p.x - P[k]) * tx + (p.y - P[k + 1]) * ty + (p.z - P[k + 2]) * tz) / l2, b > 0 ? -1 : 0, 1); this.d = Math.sqrt(best); return (i + f) * this.ds;
  }
}

interface Slot { line: Line | null; s: number; dir: number; on: number; want: number }

export class Shoal {
  readonly kind: Kind; readonly lines: Line[] = []; readonly mesh: THREE.Mesh; readonly U: Record<string, { value: any }>;
  private data = new Float32Array(K * (HR + 1) * 4); private tex: THREE.DataTexture; private slots: Slot[] = Array.from({ length: SLOTS }, () => ({ line: null, s: 0, dir: 1, on: 0, want: 1 }));
  private sl = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 1, 0, 1)); private sp = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 1, 0, 1)); private nt = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 1, 1, 0)); private head = new THREE.Vector4(24, 74, 200, 1); private flow = new THREE.Vector4(0, 0, 0, 0); private hist = new THREE.Vector4(1.1, 0, 0, 0);
  private F = 30; private Fv = 0; private past = new Float32Array(K * 3); private flip = 0; private order: Line[] = [];
  /** 0..1: how much of the chain is alight in what has joined him */
  heat = 0; private cold = true;
  constructor(private ctx: Ctx, private realm: Realm, paths: SparkPath[], uniforms: Record<string, { value: any }>) {
    const k = (this.kind = kindOf(realm.id)), lv = ctx.quality.level, n = Math.round(k.count * (lv >= 2 ? 1 : lv === 1 ? 0.6 : 0.34)); let base = 0; paths.forEach((p, i) => { this.lines.push(new Line(p, i, base, Math.max(0.8, k.scale))); base += p.count; }); this.order = this.lines.slice();
    if (k.low) for (const l of this.lines) this.lay(l);
    this.tex = new THREE.DataTexture(this.data, K, HR + 1, THREE.RGBAFormat, THREE.FloatType); this.head.set(k.lead[0], k.near, k.far, k.scale);
    this.U = { ...uniforms, tCv: { value: this.tex }, uSl: { value: this.sl }, uSp: { value: this.sp }, uNt: { value: this.nt }, uPen: { value: new THREE.Vector4(...k.pen) }, uHead: { value: this.head }, uShoal: { value: this.flow }, uHist: { value: this.hist }, uGain: { value: k.gain ?? 1 }, uSz: { value: new THREE.Vector4(k.size, k.speed, k.reach, lv >= 2 ? 1 : 1.5) }, tPrev: frameUniform(ctx) };
    const g = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4), B = new Float32Array(n * 4); let r = 77; const R = () => ((r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff); for (let i = 0; i < n * 4; i++) { A[i] = R(); B[i] = R(); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, shoalMaterial(ctx, k, this.U)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.name = 'sparkShoal';
  }
  /** a path that belongs to the ground lies on it; where it leaps it keeps its height */
  private lay(l: Line) { const [h0, h1] = this.kind.low!, P = l.P; for (let i = 0; i <= l.M; i++) { const k = i * 3, g = this.realm.ground(_a.set(P[k], P[k + 1], P[k + 2])); if (!g || P[k + 1] < g.y - 1) continue; const h = P[k + 1] - g.y; P[k + 1] = g.y + Math.min(Math.max(h, h0), h0 + Math.max(0, h - h1) * 1.15); } }
  /** place of note i of a line */
  note(l: Line, i: number, o: THREE.Vector3) { return l.at(l.first + i * l.span, o); }
  tangent(l: Line, s: number, o: THREE.Vector3) { l.at(s + l.ds * 0.6, o); l.at(s - l.ds * 0.6, _t); return o.sub(_t).normalize(); }
  private put(slot: number, lead: number) {
    const S = this.slots[slot], l = S.line; if (!l) return; const k = this.kind, D = this.data, back = k.near * 0.24, ahead = slot ? k.near * 0.9 : k.far + 6, ds = (back + ahead) / (K - 1), s0 = (S.dir > 0 ? S.s - back : S.s - ahead); const first = Math.floor(s0 / ds) * ds; this.sl[slot].set(first, ds, S.s, S.dir); const r0 = slot * 2 * K * 4, r1 = r0 + K * 4, P = this.ctx.player, G = this.realm, low = !!k.low;
    /* where he is not on the path, the light comes to fetch him: the stroke begins in front of him and bends over to the path */
    let bend = 0; if (lead > 0.001) { l.at(S.s, _c); _o.copy(P.pos).addScaledVector(P.vel, 0.16).sub(_c); _o.addScaledVector(P.up, low ? 0 : 0.5 * k.scale); bend = clamp(l.d * 3.2, 42 * k.scale, 120 * k.scale); }
    let nx = 0, ny = 1, nz = 0, by = 0; for (let j = 0; j < K; j++) {
      const s = first + j * ds, i = r0 + j * 4, m = r1 + j * 4; l.at(s, _a); if (s < 0 || s > l.len) { this.tangent(l, clamp(s, 0, l.len), _c); _a.addScaledVector(_c, s < 0 ? s : s - l.len); }
      if (bend > 0) { const x = (s - S.s) * S.dir, g = lead * (1 - smooth(0, bend, x)); if (g > 0) { _a.addScaledVector(_o, g); } }
      if (low || (bend > 0 && G.physics.gravity > 0)) { const g = G.ground(_a); if (g) { nx = g.n.x; ny = g.n.y; nz = g.n.z; by = g.y; if (k.waves) { const h = Math.max(0, _a.y - 1.2); _a.y = g.y + 0.03 + h; } else if (low) _a.y = Math.max(g.y + k.low![0], bend > 0 ? lerpTo(_a.y, g.y + k.low![0], lead) : _a.y); else _a.y = Math.max(_a.y, g.y + 1.1); } } else { nx = P.up.x; ny = P.up.y; nz = P.up.z; }
      D[i] = _a.x; D[i + 1] = _a.y; D[i + 2] = _a.z; D[i + 3] = by; D[m] = nx; D[m + 1] = ny; D[m + 2] = nz; D[m + 3] = 0; }
  }
  /** t: seconds; `gone` true while a rite hides everything */
  update(dt: number) {
    const { ctx, kind } = this, p = ctx.player, sl = this.slots; const sp = p.speed; let any = false;
    for (const l of this.lines) l.near(p.pos);
    // the nearest path is his; the two next ones only breathe
    const O = this.order; for (let i = 1; i < O.length; i++) { const l = O[i], w = (x: Line) => x.d * (x === sl[0].line ? 0.85 : 1); let j = i - 1; const d = w(l); while (j >= 0 && w(O[j]) > d) { O[j + 1] = O[j]; j--; } O[j + 1] = l; }
    /* a path that rises from the second row to the first keeps breathing while it changes places */ if (!this.cold && O[0] && sl[0].line !== O[0]) for (let j = 1; j < SLOTS; j++) if (sl[j].line === O[0]) { const a = sl[0]; sl[0] = sl[j]; sl[j] = a; a.on = Math.min(a.on, 0.5); }
    for (let i = 0; i < SLOTS; i++) { const S = sl[i], w = O[i] ?? null; if (S.line !== w) { if (this.cold || !S.line) { S.line = w; S.on = 0; S.want = 1; if (w) { S.s = w.near(p.pos); this.tangent(w, S.s, _b); S.dir = sp > 2 && _b.dot(p.vel) < -0.2 * sp ? -1 : 1; S.want = S.dir; } } else { S.on -= dt * 2.6; if (S.on <= 0) { S.on = 0; S.line = w; if (w) { S.s = w.near(p.pos); this.tangent(w, S.s, _b); S.dir = S.want = sp > 2 && _b.dot(p.vel) < -0.2 * sp ? -1 : 1; } } } } if (!S.line) { this.sp[i].x = 0; continue; }
      const l = S.line, s = l.near(p.pos), jump = Math.abs(s - S.s); S.s += (s - S.s) * (dt > 0 ? (jump > 40 * kind.scale ? damp(dt, 0.5) : damp(dt, 0.05)) : jump > 40 * kind.scale ? 1 : 0); this.tangent(l, S.s, _b); if (sp > 3) { const a = _b.dot(p.vel) / sp; if (a > 0.35) S.want = 1; else if (a < -0.35) S.want = -1; } const mine = S.line === w && S.want === S.dir; const seen = smooth(kind.reach, kind.reach * 0.62, l.d) * (i ? 0.55 : 1); S.on += clamp((mine ? seen : 0) - S.on, -dt * 2.6, this.cold ? 1 : dt * 1.4); if (S.want !== S.dir && S.on < 0.02) S.dir = S.want; any ||= S.on > 0.004;
      const lead = i ? 0 : smooth(2.5 * kind.scale, 8 * kind.scale, l.d); this.put(i, lead); const share = O.length > 2 ? [0.76, 0.88, 1] : O.length > 1 ? [0.84, 1, 1] : [1, 1, 1]; this.sp[i].set(S.on, share[i], (l.index * 0.618 + 0.13) % 1, l.len); this.nt[i].set(l.base, l.path.count, l.span, l.path.closed ? 1 : 0); }
    // the shoal keeps its distance, is startled when he surges, and waits for him when he rests
    const want = kind.lead[0] + kind.lead[1] * sp - (sp < 3 ? kind.lead[0] * 0.35 : 0), w = 2.1; if (this.cold) { this.F = want; this.Fv = 0; } else if (dt > 0) { this.Fv += ((want - this.F) * w * w - 2 * 0.55 * w * this.Fv) * Math.min(dt, 0.05); this.F += this.Fv * Math.min(dt, 0.05); }
    this.head.x = Math.min(this.F, kind.near * 0.92); this.flow.x += (kind.speed + sp * 0.34) * dt; if (this.flow.x > 6e4) this.flow.x -= 6e4; this.flow.y = this.heat; this.flow.z = sp; this.flow.w = p.bank;
    // his own way of the last seconds: what joins him flows along it
    const H = this.past, step = this.hist.x; if (this.cold) for (let i = 0; i < K; i++) { H[i * 3] = p.pos.x - p.fwd.x * step * i; H[i * 3 + 1] = p.pos.y - p.fwd.y * step * i; H[i * 3 + 2] = p.pos.z - p.fwd.z * step * i; }
    let dx = p.pos.x - H[3], dy = p.pos.y - H[4], dz = p.pos.z - H[5], d = Math.sqrt(dx * dx + dy * dy + dz * dz); for (let g = 0; d > step && g < 12; g++) { H.copyWithin(6, 3, K * 3 - 3); H[3] += (dx / d) * step; H[4] += (dy / d) * step; H[5] += (dz / d) * step; dx = p.pos.x - H[3]; dy = p.pos.y - H[4]; dz = p.pos.z - H[5]; d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > 60) { this.cold = true; break; } } H[0] = p.pos.x; H[1] = p.pos.y; H[2] = p.pos.z; this.hist.y = Math.min(d, step);
    const q = HR * K * 4, D = this.data; for (let i = 0; i < K; i++) { D[q + i * 4] = H[i * 3]; D[q + i * 4 + 1] = H[i * 3 + 1]; D[q + i * 4 + 2] = H[i * 3 + 2]; }
    this.cold = false; this.tex.needsUpdate = true; return any;
  }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
const lerpTo = (a: number, b: number, k: number) => a + (b - a) * k;

/** what every shader of the way asks: the piece of path in a slot, the state of the notes, the hand that writes */
export const WAY_GLSL = /* glsl */ `
uniform highp sampler2D tCv, tS; uniform vec4 uSl[3],uSp[3],uNt[3],uPen,uHead,uShoal,uHist,uSz; uniform vec3 uUp,uFw; uniform float uGain;
vec4 w_tx(int j, int r){ return texelFetch(tCv,ivec2(clamp(j,0,63),r),0); }
vec3 w_at(int k, float s, out vec3 T, out vec4 N){ float x=clamp((s-uSl[k].x)/uSl[k].y,0.0,62.999); int j=int(x); float f=x-float(j); vec3 a=w_tx(j-1,k*2).xyz, b=w_tx(j,k*2).xyz, c=w_tx(j+1,k*2).xyz, d=w_tx(j+2,k*2).xyz; if(j==0) a=2.0*b-c; if(j>61) d=2.0*c-b; N=mix(w_tx(j,k*2+1),w_tx(j+1,k*2+1),f); T=normalize(mix(c-a,d-b,f)+vec3(1e-5,0.0,0.0))*uSl[k].w; return 0.5*(2.0*b+(c-a)*f+(2.0*a-5.0*b+4.0*c-d)*f*f+(3.0*b-a-3.0*c+d)*f*f*f); }
/* when the note at s was ridden through (-1 still there, below -50 long ago) and how far the chain had come */
vec2 w_note(int k, float s){ vec4 B=uNt[k]; float i=B.w>0.5?mod(floor(s/B.z+0.5),B.y):clamp(floor(s/B.z),0.0,B.y-1.0); int q=int(B.x+i+0.5); return texelFetch(tS,ivec2(q&255,(q>>8)*2),0).xy; }
/* his own way, x metres behind him */
vec3 w_past(float x){ float d=uHist.y, y=x<d?x/max(d,1e-3):1.0+(x-d)/uHist.x; y=clamp(y,0.0,62.9); int i=int(y); return mix(w_tx(i,6).xyz,w_tx(i+1,6).xyz,y-float(i)); }
/* the hand: x to the side, y up, z how broad the reed lies on the paper (0 where it is lifted) */
vec3 w_pen(float s, float seed){ float f=s*L_TAU/uPen.w+seed*37.0; float a=sin(f)+0.40*sin(f*2.13+1.3)+0.35*sin(f*0.37+seed*11.0), b=sin(f*0.81+1.9)+0.45*sin(f*1.77+0.6), da=cos(f)+0.85*cos(f*2.13+1.3); float an=atan(da*1.4)-0.70, u=fract(s/(uPen.w*1.37)+seed*7.3); float w=(0.09+0.91*pow(abs(sin(an)),1.25))*smoothstep(0.0,0.22,u)*smoothstep(1.0,0.72,u); return vec3(a*uPen.y,b*uPen.z,w*uPen.x); }
vec3 w_rot(vec3 v, vec3 a, float t){ float c=cos(t); return v*c+cross(a,v)*sin(t)+a*dot(a,v)*(1.0-c); }
`;

/** per body: how a particle stands in space and what light does to it (vertex), and its outline (fragment) */
const BODY: Record<Body, { blend: 'add' | 'premul'; defines: Record<string, string>; vertex: string; fragment: string }> = {
  /* gold leaf, tumbling: dark on the one side, a mirror of the sun on the other; every seventh is a seed with its parachute */
  leaf: { blend: 'premul', defines: {}, vertex: /* glsl */ `
    float r1=fract(iB.w*7.31), seed1=step(0.945,r1); vec3 ax=normalize(vec3(iB.x-0.5,iB.y-0.5,iB.z-0.5)*vec3(1.0,0.6,1.0)+T*0.5); vec3 l0=normalize(cross(ax,vec3(0.31,0.9,0.2))); float th=uTime*(1.4+4.2*iB.w)*(1.0+hot)+iA.w*40.0; vec3 q0=normalize(ax*0.62+l0*0.78), q1=normalize(cross(q0,vec3(0.2,0.5,0.8)));
    if(seed1<0.5){ E1=w_rot(q0,ax,th); E2=w_rot(q1,ax,th)*0.46; sz*=0.42+2.6*pow(iB.y,5.0); } else { vec3 up1=normalize(vec3(0.0,1.0,0.0)+uWind.xyz*0.05+0.25*sin(uTime*1.3+iB.w*30.0)*T); E1=normalize(cross(up1,V)); E2=up1; sz*=1.6; }
    vec3 Nn=normalize(cross(E1,E2)), H=normalize(uSunDir+V); float ns=dot(Nn,uSunDir), nv=dot(Nn,V), sp=pow(abs(dot(Nn,H)),36.0), tr=ns*nv<0.0?pow(abs(ns),0.7):0.0, fw=pow(max(dot(-V,uSunDir),0.0),5.0);
    vec3 S0=uSunCol/max(l_max3(uSunCol),1e-3); vec3 gold=vec3(1.0,0.60,0.17); col=seed1>0.5?mix(vec3(1.0,0.90,0.74),S0,0.35)*(0.35+1.5*fw):gold*(0.24+0.50*abs(ns)+7.0*sp)+vec3(1.0,0.50,0.08)*tr*1.7; col*=S0*0.5+0.5; cover=seed1>0.5?0.35:0.92; shape=vec4(seed1,iB.w,0.0,0.0); minpx=1.15; flat1=0.0;`,
    fragment: /* glsl */ `if(vS.x<0.5){ /* a torn flake: two arcs and a nibbled edge */ float e=abs(p.y)-(1.0-p.x*p.x)*(0.80+0.20*sin(p.x*7.0+vS.y*40.0)); float px=fwidth(e)+1e-4; a=1.0-smoothstep(-px,px,e); c*=0.80+0.45*smoothstep(0.16,0.0,abs(p.y))*step(2.5,vQ.z)+0.30*p.x; }
      else { vec2 q=p-vec2(0.0,0.12); float r=length(q), an=atan(q.x,q.y), big=smoothstep(3.0,7.0,vQ.z); float w=1.0/max(vQ.z,1.0); float k=abs(fract(an*2.2+0.5)-0.5)/2.2*r; float ray=exp(-l_sq(k/(w*0.55+0.006)))*smoothstep(0.86,0.80,r)*step(abs(an),1.45), stem=exp(-l_sq(p.x/(w*0.6+0.008)))*step(-0.86,p.y)*step(p.y,0.12), grain=exp(-(l_sq(p.x/0.055)+l_sq((p.y+0.86)/0.12))); a=mix(exp(-dot(p,p)*3.5),clamp(ray*0.55+stem*0.7+grain*1.6+0.08*smoothstep(0.85,0.3,r)*step(0.0,q.y),0.0,1.6),big); }` },
  /* plankton: it burns only where the swell lifts it; most of the light lies on the skin of the water, some of it below */
  plankton: { blend: 'add', defines: {}, vertex: /* glsl */ `
    float glow1=step(0.93,iB.w); float wv=l_n2(vec2(s*0.012-uTime*0.10,seed*3.0+lane*0.08),0.0).r, wv2=l_n2(vec2(s*0.05+uTime*0.13,lane*0.31+0.4),0.0).r; float lift=smoothstep(-0.35,0.9,w_ht); float ig=smoothstep(0.36,0.66,wv*0.62+wv2*0.42+0.20*lift)*(0.55+0.75*lift); ig=mix(ig,1.0,0.55*school)+hot*1.6+song*1.8;
    E1=normalize(T-N.xyz*dot(T,N.xyz)); E2=normalize(cross(N.xyz,E1)); float tw=pow(0.5+0.5*sin(uTime*(1.4+4.0*iB.z)+iA.w*61.0),6.0); vec3 deep1=vec3(0.010,0.17,1.0), cy=vec3(0.05,0.62,1.0), wh=vec3(0.45,1.0,0.98);
    if(glow1>0.5){ sz*=mix(40.0,95.0,iB.z); col=mix(deep1,cy,0.45*ig)*ig*0.16; k1*=smoothstep(5.0,16.0,dc); shape=vec4(1.0,0.0,0.0,0.0); } else { float hotp=smoothstep(0.80,1.0,iB.y); sz*=0.70+1.6*iB.z*iB.z*iB.z+0.8*hotp; E1*=1.25; col=mix(mix(deep1,cy,ig),wh,hotp*0.6*ig)*(ig*(0.55+2.4*tw+3.2*hotp)); shape=vec4(0.0); maxpx=1.7; } minpx=1.0; flat1=1.0;`,
    fragment: /* glsl */ `float r=dot(p,p); a=vS.x>0.5?l_sq(max(1.0-r,0.0)):exp(-r*3.6);` },
  /* splinters of the great window: three to five cut edges, the colour stands inside, the edge burns */
  glass: { blend: 'premul', defines: {}, vertex: /* glsl */ `
    vec3 ax=normalize(iB.xyz-0.5+vec3(1e-3)); vec3 l0=normalize(cross(ax,vec3(0.31,0.9,0.2))); float th=uTime*(0.5+1.9*iB.w)*(1.0+2.0*hot)+iA.w*40.0; vec3 q0=normalize(ax*0.5+l0*0.86), q1=normalize(cross(q0,vec3(0.2,0.5,0.8))); E1=w_rot(q0,ax,th); E2=w_rot(q1,ax,th)*(0.55+0.45*iB.z); sz*=0.42+2.4*pow(iB.y,6.0);
    vec3 Nn=normalize(cross(E1,E2)); float nv=abs(dot(Nn,V)), sp=pow(abs(dot(Nn,normalize(vec3(0.12,0.42,-0.90)+V))),40.0); float pick=fract(iB.w*13.7), reg=l_n2(vec2(s*0.006+seed,0.3),0.0).r; pick=mix(pick,pick*0.62+reg*0.42,0.8); vec3 ruby=vec3(1.0,0.045,0.03), amber=vec3(1.0,0.42,0.06), cob=vec3(0.07,0.20,1.0), vio=vec3(0.55,0.08,0.95); vec3 g1=pick<0.62?amber:pick<0.80?ruby:pick<0.95?cob:vio;
    float tw=pow(0.5+0.5*sin(uTime*(0.8+2.2*iB.z)+iA.w*61.0),8.0); col=g1*(0.40+0.95*tw+1.6*hot+1.3*song)*1.25+mix(g1,vec3(1.0,0.86,0.66),0.65)*sp*7.0; cover=0.35; shape=vec4(iB.w,iB.z,sp,0.0); minpx=1.1; flat1=0.0;`,
    fragment: /* glsl */ `float d=-1.0; vec2 n; float a0=vS.x*20.0; for(int i=0;i<4;i++){ float an=a0+float(i)*1.5708+0.62*sin(vS.x*71.0+float(i)*2.4); n=vec2(cos(an),sin(an)); d=max(d,dot(p,n)-0.56+0.20*sin(vS.y*50.0+float(i)*1.9)); } float px=fwidth(d)+1e-4; a=vQ.z<2.2?exp(-dot(p,p)*2.6):1.0-smoothstep(-px,px,d); float ed=smoothstep(-0.16-px,-0.01,d); vec2 cr=vec2(cos(a0*1.7),sin(a0*1.7)); float f1=step(dot(p,cr),0.10*sin(vS.x*90.0)), f2=step(dot(p,vec2(-cr.y,cr.x)),0.16*sin(vS.y*80.0)); float plane=0.34+0.30*f1+0.36*f2+0.22*dot(p,cr); float bev=ed*(0.35+0.65*step(0.0,dot(n,cr))*1.0); c*=mix(1.0,plane+1.15*bev*max(dot(normalize(p+1e-4),cr),0.0),smoothstep(1.6,4.0,vQ.z));` },
  /* sand that runs: every grain a short stroke in the direction of its leap, all of them bunching where the note stands still */
  grain: { blend: 'add', defines: {}, vertex: /* glsl */ `
    float puff=step(0.950,iB.w), hop=fract(uTime*(0.9+0.9*iB.z)+iA.w*7.0); float hp=4.0*hop*(1.0-hop); p+=N.xyz*(0.02+hp*(0.10+0.55*iB.y*iB.y*iB.y)*(1.0+1.5*school)); vec3 S0=uSunCol/max(l_max3(uSunCol),1e-3); float fw=pow(max(dot(-V,uSunDir),0.0),3.0), tw=pow(0.5+0.5*sin(uTime*(3.0+6.0*iB.z)+iA.w*61.0),14.0);
    vec3 fl=normalize(T*1.0+N.xyz*(0.5-hop)*0.35); E1=fl; E2=normalize(cross(fl,V)); vec3 g1=mix(vec3(1.0,0.55,0.17),vec3(1.0,0.82,0.50),iB.z*0.6); if(puff>0.5){ sz*=mix(40.0,95.0,iB.y); E1=normalize(cross(vec3(0.0,1.0,0.0),V)); E2=vec3(0.0,0.6,0.0); p+=N.xyz*0.35; col=g1*S0*(0.022+0.075*fw); k1*=smoothstep(4.0,14.0,dc); shape=vec4(1.0,0.0,0.0,0.0); } else { sz*=0.6+1.5*iB.y*iB.y*iB.y; E1*=2.6+3.6*iB.x*iB.x; col=g1*(S0*0.6+0.4)*(0.42+1.5*fw+3.6*tw+2.2*hot+1.6*song); shape=vec4(0.0); maxpx=1.25; } minpx=0.9; flat1=1.0;`,
    fragment: /* glsl */ `float r=dot(p,p); a=vS.x>0.5?l_sq(max(1.0-r,0.0)):exp(-l_sq(p.y)*2.6)*smoothstep(1.0,0.0,abs(p.x))*1.2;` },
  /* ice of the ring and starlight: splinters that flash once per turn, and points that never do more than twinkle */
  ice: { blend: 'add', defines: {}, vertex: /* glsl */ `
    float st1=step(0.42,iB.w); float tw=pow(0.5+0.5*sin(uTime*(0.7+2.4*iB.z)+iA.w*61.0),10.0); vec3 warm=vec3(1.0,0.55,0.20), cold=vec3(0.40,0.66,1.0); float pick=step(0.80,fract(iB.w*17.3)); vec3 g1=mix(warm,cold,pick);
    if(st1>0.5){ E1=normalize(cross(vec3(0.0,1.0,0.0),V)); E2=cross(V,E1); float big=step(0.985,iB.y); sz*=0.7+1.2*iB.x+6.0*big; col=mix(g1,vec3(1.0,0.88,0.72),0.35*tw)*(0.40+1.9*tw+2.4*big*tw+2.0*hot+1.5*song); maxpx=big>0.5?9.0:1.5; shape=vec4(big>0.5?2.0:0.0,0.0,0.0,0.0); }
    else { vec3 ax=normalize(iB.xyz-0.5+vec3(1e-3)); vec3 l0=normalize(cross(ax,vec3(0.31,0.9,0.2))); float th=uTime*(0.4+1.6*iB.z)+iA.w*40.0; E1=w_rot(normalize(ax*0.5+l0*0.86),ax,th); E2=normalize(cross(E1,w_rot(l0,ax,th)))*(0.22+0.3*iB.x); vec3 Nn=normalize(cross(E1,E2)); float sp=pow(abs(dot(Nn,normalize(uSunDir+V))),30.0), rim=pow(max(dot(-V,uSunDir),0.0),3.0); sz*=1.0+2.6*iB.y*iB.y; col=g1*(0.16+0.5*rim+1.8*hot+song)+mix(g1,vec3(1.0,0.92,0.80),0.5)*sp*6.0; shape=vec4(1.0,iB.w,0.0,0.0); maxpx=9.0; } minpx=1.0; flat1=0.0;`,
    fragment: /* glsl */ `if(vS.x<0.5) a=exp(-dot(p,p)*3.4); else if(vS.x>1.5) a=t_star(p*vQ.z,vQ.z*0.9); else { float d=abs(p.y)-(1.0-abs(p.x))*0.95; float px=fwidth(d)+1e-4; a=1.0-smoothstep(-px,px,d); c*=0.7+0.8*smoothstep(-0.3,0.0,d)+0.4*p.x; }` },
  /* gold of the thread itself */
  spark: { blend: 'add', defines: {}, vertex: /* glsl */ `
    float tw=pow(0.5+0.5*sin(uTime*(1.2+3.4*iB.z)+iA.w*61.0),8.0); vec3 fl=normalize(T+0.35*(iB.xyz-0.5)); E1=fl*(2.2+2.0*iB.x); E2=normalize(cross(fl,V)); vec3 g1=mix(vec3(1.0,0.56,0.19),vec3(1.0,0.82,0.55),iB.z*0.7); col=g1*(0.35+2.4*tw+2.0*hot+1.5*song); shape=vec4(0.0); minpx=1.05; flat1=0.0;`,
    fragment: /* glsl */ `a=exp(-l_sq(p.y)*2.6)*smoothstep(1.0,0.0,abs(p.x))*1.2;` },
};

function shoalMaterial(ctx: Ctx, kind: Kind, uniforms: Record<string, { value: any }>) {
  const B = BODY[kind.body], low = !!kind.low;
  return fxMaterial(ctx.U, { name: 'sparkShoal', blend: B.blend, uniforms, defines: low ? { LOW: '', LOW1: '0.5' } : { LOW1: '1.9' }, vertex: /* glsl */ `${T_GLSL}${BESIDE}${WAY_GLSL}
    attribute vec4 iA,iB; varying vec4 vC,vS; varying vec3 vQ;
    void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vS=vec4(0.0); vQ=vec3(0.0); int k=iA.x<uSp[0].y?0:iA.x<uSp[1].y?1:2; vec4 P=uSp[k], S=uSl[k]; if(P.x<0.004) return; float dir=S.w, seed=P.z, u=uHead.w, F=uHead.x;
      /* three parts: the shoal itself, the stroke it leaves for him, and a few that run far ahead */
      float school=k==0&&iA.y<0.15?1.0:0.0, ahead=iA.y>0.91?1.0:0.0, x, lane=floor(iB.x*30.0)/29.0*2.0-1.0, along=0.0; vec3 loc=vec3(0.0);
      if(school>0.5){ float an=iA.z*L_TAU+uTime*(0.55+0.7*iB.w)*(iB.z<0.32?-1.0:1.0), r=0.25+0.75*sqrt(iB.x); loc=vec3(cos(an)*4.6*r,sin(an)*(1.15+0.5*sin(uTime*0.6+iB.y*3.0))*r,(iB.y-0.5)*LOW1+0.35*sin(an*2.0+uTime*0.9)*r)*u; along=loc.x; loc.yz+=loc.x*vec2(0.20*sin(uTime*0.8+loc.x*0.4/u),0.12*cos(uTime*0.63+loc.x*0.3/u)); x=F+along; }
      else { float L=ahead>0.5?uHead.z:uHead.y, x0=ahead>0.5?F*0.8:-uHead.y*0.22; float fl=uShoal.x*(0.80+0.40*iB.w)*(ahead>0.5?1.25:1.0); x=x0+mod(iA.z*L+iA.w*977.0+fl-dir*S.z-x0,L); }
      float s=S.z+dir*x; if(s<-4.0*u||s>P.w+4.0*u) return; float edge=smoothstep(-3.0*u,3.0*u,s)*smoothstep(P.w+3.0*u,P.w-3.0*u,s); float L1=ahead>0.5?uHead.z:uHead.y, x1=ahead>0.5?F*0.8:-uHead.y*0.22; if(school<0.5) edge*=smoothstep(x1,x1+L1*0.05,x)*smoothstep(x1+L1,x1+L1*0.88,x);
      vec3 T; vec4 N; vec3 c=w_at(k,s,T,N); vec3 X=normalize(cross(T,N.xyz)+vec3(1e-5)), Y=cross(X,T); vec2 nt=w_note(k,s); float age=uTime-nt.x; bool rung=nt.x>=0.0, old=nt.x<=-50.0; float hot=rung?exp(-age*2.0):0.0;
      /* the stroke: bristles of a dry brush along the hand's way; outside the written piece the particles only drift */
      vec3 h=w_pen(s,seed); float q=s/uPen.w; float dry=l_n2(vec2(lane*0.83+seed*5.0,q*0.55),0.0).r, wr=k==0?smoothstep(F+3.0*u,F-9.0*u,x+(iB.z-0.5)*12.0*u):0.35, beh=smoothstep(1.0*u,-13.0*u,x+(iB.z-0.5)*5.0*u); vec3 gs=vec3(iB.y,iB.z,fract(iB.w*5.3))*2.0-1.0; gs*=dot(gs,gs);
      vec3 cu=l_curl(c*(0.055/u)+gs*0.35+vec3(0.0,uTime*0.035,0.0)); float loose=1.0-wr; vec3 o; float thick=0.05*uPen.x+0.10*h.z;
      #ifdef LOW
        o=X*(h.x+lane*h.z+gs.x*thick)+T*gs.z*0.5*u; o+=X*(gs.x*2.6+cu.x*2.2)*loose*u; if(school>0.5) o=X*(h.x+loc.y*1.15); o+=X*(gs.x*1.6+cu.x*1.2)*beh*u;
      #else
        vec2 nib=vec2(0.88,0.47); o=X*(h.x+lane*h.z*nib.x)+Y*(h.y+lane*h.z*nib.y)+(X*gs.x+Y*gs.y)*thick; o+=((X*gs.x+Y*gs.y)*2.4+cu*2.0)*loose*u; if(school>0.5) o=X*(h.x+loc.y)+Y*(h.y+loc.z)+cu*0.7*u; o+=((X*gs.x+Y*gs.y)*1.3+cu*1.7+Y*0.5)*beh*u;
      #endif
      vec3 p=c+o; float k1=edge*P.x;
      if(school>0.5) k1*=0.85; else if(ahead>0.5) k1*=0.55*(1.0-0.75*smoothstep(uHead.z*0.35,uHead.z,x)); else k1*=mix(0.16,smoothstep(0.30,0.52,dry)*(h.z>0.03*uPen.x?1.0:0.35),wr);
      k1*=1.0-smoothstep(-0.10,-0.215,x/uHead.y); if(old) k1*=ahead>0.5||school>0.5?0.7:0.22;
      /* what he has touched is his: it leaves the path and flows along his own way */
      if(x<0.0&&(rung||(old&&school<0.5))){ float bx=-x, j=smoothstep(0.0,3.5*u,bx)*(rung?1.0:0.0); vec3 hp=w_past(bx); float an=iB.x*L_TAU+bx*(0.55/u)*(iB.z<0.5?-1.0:1.0); vec3 side=normalize(cross(uFw,uUp)); float rr=(0.55+0.055*bx+0.8*iB.y)*min(u,2.2); vec3 tp=hp+side*cos(an)*rr*1.25+uUp*(0.25+abs(sin(an))*rr*0.7); 
      #ifdef LOW
        tp=hp+side*cos(an)*rr*(1.3+0.05*bx); tp.y=c.y-dot(tp.xz-c.xz,N.xz)/max(N.y,0.3)+0.02;
      #endif
      p=mix(p,tp,j); }
      #ifndef LOW
      p+=uWind.xyz*0.02*sin(uTime*0.7+s*0.09+iB.z*3.0);
      #endif
      /* it parts around him like water around a keel, and never stands between him and the eye */
      vec3 me=uPlayer+uUp*1.0, rel=p-me; float al=dot(rel,uFw); vec3 ra=rel-uFw*al; float rl=length(ra), kr=1.55*smoothstep(13.0,1.0,al)*smoothstep(-9.0,-1.0,al); float rn=sqrt(rl*rl+kr*kr); ra*=rn/max(rl,0.05);
      #ifdef LOW
        ra-=N.xyz*dot(ra-(rel-uFw*al),N.xyz);
      #endif
      p=me+uFw*al+ra;
      vec3 sd; float since; float song=t_song(p,sd,since); p+=sd*0.55*sin(min(since*13.0,12.0))*exp(-since*1.5);
      vec3 V=uCam-p; float dc=length(V); V/=max(dc,1e-3); vec3 E1,E2,col=vec3(0.0); vec4 shape=vec4(0.0); float sz=uSz.x*uSz.w, cover=0.0, minpx=1.1, maxpx=1e3, flat1=0.0, w_ht=clamp(c.y*0.55,-1.0,1.0);
      ${B.vertex}
      vec4 g=uViewProjJ*vec4(p,1.0); if(g.w<0.4) return; vec4 rp=uViewProjJ*vec4(me,1.0); vec2 sc=(g.xy/g.w-rp.xy/max(rp.w,0.1))*vec2(uRes.x/uRes.y,1.0); float rr2=1.35/(max(rp.w,0.5)*uCamNF.z); if(rp.w>0.5&&g.w<rp.w+1.2) k1*=smoothstep(rr2*0.75,rr2*1.35,length(sc*vec2(1.0,0.72)));
      k1*=smoothstep(2.4*min(u,2.0),7.0*min(u,2.0),g.w)*smoothstep(uSz.z,uSz.z*0.55,dc)*(1.0+hot*0.8+0.35*uShoal.y*step(x,0.0)); if(k1<0.012) return;
      /* real size in the world; never under a pixel, what is missing in width is paid in light */
      float pm=t_ppm(g.w), dpr=clamp(uRes.y/720.0,0.6,2.4), mp=minpx*dpr; vec4 c1=uViewProjJ*vec4(p+E1*sz,1.0), c2=uViewProjJ*vec4(p+E2*sz,1.0); vec2 e1=(c1.xy/max(c1.w,0.1)-g.xy/g.w)*0.5*uRes, e2=(c2.xy/max(c2.w,0.1)-g.xy/g.w)*0.5*uRes; float l1=length(e1), l2=length(e2); vec2 d1=l1>1e-3?e1/l1:vec2(1.0,0.0), d2=vec2(-d1.y,d1.x); if(l2<mp){ e2=(dot(e2,d2)<0.0?-d2:d2)*mp; } if(l1<mp) e1=d1*mp; float cap=maxpx*dpr; if(l2>cap) e2*=cap/l2; if(l1>cap*4.0) e1*=cap*4.0/l1; float en=min(1.0,l1/mp)*min(1.0,l2/mp); en=pow(en,0.62);
      float bs=mix(1.0,beside(g,6.0),0.75); vC=vec4(col*k1*en*bs*uGain,cover*min(k1*en*1.6,1.0)); vS=shape; vQ=vec3(position.xy,max(min(length(e1),length(e2)),0.5)); g.xy+=(e1*position.x+e2*position.y)*2.0/uRes*g.w; gl_Position=g; }`,
  fragment: /* glsl */ `${T_GLSL} varying vec4 vC,vS; varying vec3 vQ; void main(){ vec2 p=vQ.xy; vec3 c=vC.rgb; float a=0.0; ${B.fragment} gl_FragColor=vec4(c*a,clamp(vC.a*a,0.0,1.0)); }` });
}

/** the notes seen from afar: a constellation that says where the way goes, long before the shoal has written it */
export function starsMaterial(ctx: Ctx, kind: Kind, uniforms: Record<string, { value: any }>, tone: [number, number, number]) {
  return fxMaterial(ctx.U, { name: 'sparkStars', blend: 'add', uniforms: { ...uniforms, uTone: { value: new THREE.Vector3(...tone) } }, vertex: /* glsl */ `${T_GLSL}${BESIDE}${WAY_GLSL}
    uniform vec3 uTone; attribute vec3 iPos; attribute vec4 iDat; varying vec3 vC,vQ;
    void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vQ=vec3(0.0); int q=int(iDat.z+0.5); float st=texelFetch(tS,ivec2(q&255,(q>>8)*2),0).x; if(st<=-50.0||st>=0.0) return; float u=uHead.w, d=distance(uCam,iPos); vec3 p=iPos; p.y+=0.10*u*sin(uTime*0.7+iDat.w*50.0);
      float dr=distance(p,uPlayer), k=smoothstep(uSz.z*1.25,uSz.z*0.5,d)*smoothstep(uHead.x*0.7,uHead.x*1.5,dr); if(k<0.01) return; float tw=pow(0.5+0.5*sin(uTime*(0.4+0.8*iDat.w)+iDat.w*61.0),6.0), run=exp(-fract(uTime*0.16-iDat.x/(uPen.w*5.0))*9.0);
      vec4 g=uViewProjJ*vec4(p,1.0); if(g.w<1.0) return; float bs=beside(g,6.0), L=(1.2+3.6*tw*iDat.w+2.5*run)*clamp(uRes.y/900.0,0.5,1.6), H=L+3.0; vC=uTone*(0.16+0.9*tw*iDat.w+0.9*run)*k*bs; vQ=vec3(position.xy*H,L); g.xy+=position.xy*H*2.0/uRes*g.w; gl_Position=g; }`, fragment: `${T_GLSL} varying vec3 vC,vQ; void main(){ gl_FragColor=vec4(vC*t_star(vQ.xy,vQ.z),0.0); }` });
}
