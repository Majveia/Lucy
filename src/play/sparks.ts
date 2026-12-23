import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../core/types';
import { damp } from '../core/math';
import { fxMaterial } from '../core/scene-kit';
import { BESIDE, frameUniform, shareSong, STRING_GLSL, T_GLSL } from './fx/glsl';
import { dustStream, FLOW } from './fx/dust';
import { hang, Skein, spin, STRAND_GLSL, strandLight, strandMaterial, type Hung, type Matter, type Tie } from './fx/strand';
import { gemGeometry, gemMaterial, KIND } from './fx/gems';

/** the strand is always warm gold; a world only breathes its colour into the heart of the stones: [weight against the path's own colour, palette] */
const TINT: Partial<Record<RealmId, [number, number[]]>> = {
  nave: [0.9, [0xff2f86, 0x7a2bff, 0xff2a1c, 0x2f4dff]], sea: [0.85, [0x1fe6ff, 0x37a8ff, 0x3dffd0]], garden: [0.8, [0xb6ff3c, 0xffc62e, 0x74e83a]], dunes: [0.8, [0xff7a1e, 0xffa52e, 0xff4d1c]],
  deep: [0.45, [0x6f9cff, 0xff9a4a, 0xa88bff]], night: [0.7, [0x7fa8ff, 0xffb060]], eye: [0.85, [0xff3a24, 0x39d0ff, 0x8dff9a, 0xffb44a, 0xb9a0ff, 0xfff0d8]],
};
/** what the string is made of: one idea, five materials; everything else is the spun filament */
const MATTER: Partial<Record<RealmId, Matter>> = { nave: 'chain', garden: 'silk', dunes: 'dust', deep: 'dust', sea: 'water' };
/** height above sand or water at which stones and stream lie; higher parts of a path (jumps) keep their height */
const LOW: Partial<Record<RealmId, [number, number]>> = { dunes: [0.95, 2.6], sea: [1.0, 4.6] };
/** in open space everything is larger: stones, and the reach of the hand */
const WIDE: Partial<Record<RealmId, number>> = { deep: 3.4 };
/** metres until the strand is gone, share of the sun that needs no witness (0 inside buildings), its light on the ground */
const REACH: Partial<Record<RealmId, [number, number, number]>> = { deep: [2600, 1, 1.2], night: [600, 1, 1.2], nave: [200, 0, 1.5], eye: [420, 0, 1.5], between: [420, 0, 0], garden: [300, 0.35, 1.2], sea: [420, 0.5, 1.5], dunes: [460, 0.6, 1.2] };
const CELL = 24, PLUCKS = 6, TAILS = 12, key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
const q = new THREE.Vector3(), T = new THREE.Vector3(), col = new THREE.Color(), c2 = new THREE.Color();

/** Strings of light. Follow them and the scale climbs; every path is a melody and a guide line. */
export class Sparks {
  chain = 0; total = 0; collected = 0; private hush = false;
  private realm: Realm | null = null; private objs: THREE.Mesh[] = []; private pos: THREE.Vector3[] = []; private path: number[] = []; private along: number[] = []; private left: number[] = []; private taken: Float32Array = new Float32Array(0); private cell = new Map<number, number[]>(); private stash = new Map<string, Float32Array>(); private chainT = 0;
  private data: Float32Array = new Float32Array(0); private state: THREE.DataTexture | null = null; private pl = Array.from({ length: PLUCKS }, () => new THREE.Vector4(0, -100, 0, -1)); private plI = 0; private plT = -1; private tail: THREE.InstancedBufferGeometry | null = null; private tailI = 0; private halo: THREE.Object3D | null = null; private look = 0;
  private tan: number[] = []; private run = new THREE.Vector4(-9, 0, 0, 1); private spot = new THREE.Vector4(-9, 0, 0, 110); private span: number[] = []; private junk: (() => void) | null = null;
  private uni = { uRun: { value: this.run }, uReach: { value: new THREE.Vector3(420, 0.4, 1) }, uHang: { value: 0 }, uSpot: { value: this.spot }, uPl: { value: this.pl }, tS: { value: null as THREE.Texture | null }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uFw: { value: new THREE.Vector3(0, 0, -1) }, uHalo: { value: new THREE.Vector3() } };
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.collected = 0; this.total = 0; if (!r.paths.length) return; const { U, quality } = this.ctx, lv = quality.level, uni = { ...this.uni, tPrev: frameUniform(this.ctx) };
    const P: number[] = [], D: number[] = (this.tan = []), C: number[] = [], S: number[] = [], next: number[] = [], skein = new Skein(), tint = TINT[r.id], tube = r.id === 'between', matter: Matter = MATTER[r.id] ?? 'filament', lines = matter === 'filament' || matter === 'chain' || matter === 'silk', hungs: { H: Hung; n: number; base: number; closed: boolean }[] = []; this.uni.uReach.value.set(...(REACH[r.id] ?? [420, 0.4, 1])); this.run.set(-9, 0, 0, 1); this.spot.set(-9, 0, 0, r.id === 'deep' ? 700 : 110); const pend = (this.uni.uHang.value = matter === 'chain' ? 0.27 : matter === 'silk' ? 0.16 : 0);
    const low = LOW[r.id], lower = low ? (v: THREE.Vector3) => { const g = r.ground(v); if (!g || v.y < g.y - 1) return; const h = v.y - g.y; v.y = g.y + Math.min(Math.max(h, low[0]), low[0] + Math.max(0, h - low[1]) * 1.15); } : null;
    r.paths.forEach((p, i) => {
      const n = p.count, closed = p.closed ?? false, base = this.pos.length, seed = i * 17 + 3, H = hang(p.points, n, closed, seed, !lines ? 0 : tube ? 0.3 : matter === 'chain' ? 1.15 : 1); hungs.push({ H, n, base, closed }); col.set((p.color ?? 0xffc983) as any); this.left[i] = n; this.span[i] = H.span; const held = new Set(H.knots), jump = Math.max(1, Math.round((matter === 'water' ? 7 : 5) / H.span));
      for (let k = 0; k < n; k++) { const s = H.stone(k), v = H.at(s, new THREE.Vector3()); H.at(s + 0.4, T).sub(H.at(s - 0.4, q)).normalize(); lower?.(v); const rnd = (k * 0.61803398875 + i * 0.37) % 1, knot = held.has(k % n) && H.knots.length < n * 0.7, big = knot ? 0.86 + 0.3 * rnd : matter === 'chain' ? 0.17 + 0.13 * rnd : matter === 'silk' ? 0.22 + 0.4 * rnd * rnd : 0.34 + 0.62 * rnd * rnd; /* no two alike, like the beads of a rosary */ const size = big * (WIDE[r.id] ?? 1);
        P.push(v.x, v.y, v.z); D.push(T.x, T.y, T.z, H.place(s)); this.pos.push(pend ? v.clone().setY(v.y - 0.1 - pend * big) : v); this.path.push(i); this.along.push(s); next.push(k % jump ? -1 : k + jump < n ? base + k + jump : closed ? base : k + 1 < n ? base + n - 1 : -1);
        c2.copy(col); if (tint) c2.lerp(_c.set(tint[1][Math.floor(k / (r.id === 'nave' ? 3 : 1)) % tint[1].length]), tint[0]); c2.lerp(_c.setRGB(1, 0.56, 0.19), r.id === 'nave' ? 0.2 : 0.5); C.push(c2.r, c2.g, c2.b, size); S.push(s, i, base + k, rnd); }
      /* nothing hangs from nothing: relics on long chains from the vault, silk tied to the grass, a filament from the dark above */
      const tie = (q: THREE.Vector3, j: number): Tie[] => { if (tube) return []; if (matter !== 'silk') return [{ to: q.clone().add(_v.set(0, matter === 'chain' ? 17 : 12, 0)), fade: true }]; const g = r.ground(q); if (!g || q.y - g.y > 5) return []; const t = H.at(H.stone(H.knots[j]) + 0.5, new THREE.Vector3()).sub(q).normalize(), o = [-1, 1].map(e => { const w = 0.9 + 0.8 * ((j * 0.618 + (e > 0 ? 0.31 : 0)) % 1), p = q.clone().add(_v.set(-t.z * e * w + t.x * (0.4 - w * 0.5), 0, t.x * e * w + t.z * (0.4 - w * 0.5))), h = r.ground(p); p.y = (h?.y ?? g.y) + 0.12; return { to: p, fade: false }; }); return o; };
      if (lines) spin(skein, H, n, i, base, closed, lv, matter === 'silk' && lv >= 1 ? 3 : 1, tie);
    });
    const n = this.pos.length; this.total = n; for (let i = 0; i < n; i++) { const v = this.pos[i], k = key(Math.floor(v.x / CELL), Math.floor(v.y / CELL), Math.floor(v.z / CELL)); const l = this.cell.get(k); if (l) l.push(i); else this.cell.set(k, [i]); }
    const old = r.id === 'between' ? undefined : this.stash.get(r.id); const t = (this.taken = old && old.length === n ? old : new Float32Array(n).fill(-1)); if (r.id !== 'between') this.stash.set(r.id, t);
    const rows = Math.ceil(n / 256) * 2; this.data = new Float32Array(256 * rows * 4); for (let i = 0; i < n; i++) { if (t[i] >= 0 || t[i] <= -50) { t[i] = -100; this.left[this.path[i]]--; this.collected++; } this.data[this.at(i)] = t[i]; }
    const tex = (this.state = new THREE.DataTexture(this.data, 256, rows, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; this.uni.tS.value = tex; for (const v of this.pl) v.set(0, -100, 0, -1);
    const inst = (g: THREE.InstancedBufferGeometry) => { g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iTan', new THREE.InstancedBufferAttribute(new Float32Array(D), 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(C), 4)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = n; return g; };
    const put = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, order: number, name: string) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.name = name; to.add(o); this.objs.push(o); return o; };
    const kind = KIND[r.id] ?? 'star', gem = gemGeometry(kind); put(inst(gem.geometry), gemMaterial(this.ctx, kind, gem.planes, this.uni, () => this.realm?.scene ?? null), r.scene, 3, 'sparkGems');

    const scene = () => this.realm?.scene ?? null, knots = pend ? P.reduce((a: THREE.Vector3[], _, k) => { if (k % 3 === 0) a.push(new THREE.Vector3(P[k], P[k + 1], P[k + 2])); return a; }, []) : this.pos;
    if (this.uni.uReach.value.z > 0 && r.id !== 'deep' && (lv >= 1 || matter === 'water')) { const L = strandLight(this.ctx, matter, this.uni, knots, D, S, next, C, 0.8); put(L.geometry, L.material, r.fx, 17, 'sparkLight'); }
    if (lines) put(skein.geometry(), strandMaterial(this.ctx, matter, this.uni, scene), r.fx, 18, 'sparkThread');
    if (matter === 'dust') { const F = dustStream(this.ctx, FLOW[r.id] ?? FLOW.dunes, hungs, lower, this.uni, scene); put(F.veil.geometry, F.veil.material, r.fx, 18, 'sparkVeil'); put(F.grains.geometry, F.grains.material, r.fx, 19, 'sparkDust'); this.junk = F.dispose; }

    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
    put(inst(sg), fxMaterial(U, { name: 'sparkStars', blend: 'premul', uniforms: uni, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}${BESIDE}${STRAND_GLSL}
      attribute vec3 iPos; attribute vec4 iCol,iTan,iDat; varying vec3 vC,vQ;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vQ=vec3(0.0); vec4 st=t_state(iDat.z); float age=uTime-st.x; if(st.x<=-50.0||(st.x>=0.0&&age>0.74)) return; float glow,k,L; vec3 p, c=iCol.rgb/max(l_max3(iCol.rgb),1e-3);
        float g=t_guide(iDat.x,iDat.y); vec3 T=iTan.xyz; if(st.x>=0.0){ p=t_orbit(t_from(iDat.z),age,st.y); glow=0.0; float u=age/0.68; k=1.6+3.4*exp(-age*11.0)+4.0*smoothstep(0.75,1.0,u)*smoothstep(1.09,1.0,u); L=7.0+13.0*exp(-age*9.0)+9.0*smoothstep(0.8,1.0,u); c=t_heat(st.y,mix(S_GOLD,c,0.25)); }
        else { p=t_stone(iPos,iTan,iDat,iCol.w,T,glow); T=iTan.xyz; vec3 me=uPlayer+vec3(0.0,0.9,0.0); float d=distance(uCam,p), dr=distance(p,me), al=s_awake(p,iDat.x,iDat.y);
          /* most of them sleep; now and then one turns a facet to the eye */ float r1=fract(iDat.w*7.31), tw=pow(0.5+0.5*sin(uTime*(0.45+0.9*r1)+iDat.w*61.0),16.0); k=tw*(0.35+2.2*r1*r1)*mix(1.0,0.5,smoothstep(30.0,200.0,d))+al*(0.22+0.9*g)+g*0.35+glow; L=1.4+(3.0+9.0*r1)*tw*smoothstep(260.0,20.0,d)+4.0*g*al;
          k*=smoothstep(uReach.x,uReach.x*0.35,d)*smoothstep(1.5,6.0,d)*(0.45+0.55*min(iCol.w,1.0)); c=mix(mix(S_GOLD,vec3(1.0,0.84,0.58),0.35+0.4*tw),c,0.18);
          /* the one that is about to be touched opens its light */ float call=smoothstep(12.0,4.0,dr)*smoothstep(-1.5,1.0,dot(p-me,uPlayerVel)/max(length(uPlayerVel),1.0)); k+=call*0.9*smoothstep(1.5,5.0,d); L+=call*7.0; }
        vec3 to=uCam-p; float d=length(to); vec4 q0=uViewProjJ*vec4(p,1.0); p+=to/max(d,0.1)*min(0.42,d*0.3); vec4 q=uViewProjJ*vec4(p,1.0); if(q.w<0.3||k<0.02) return; L*=clamp(uRes.y/900.0,0.55,1.6);
        float H=L+3.0; q.xy+=position.xy*H*2.0/uRes*q.w; vQ=vec3(position.xy*H,L); float bs=st.x>=0.0?1.0:mix(1.0,beside(q0,9.0),0.6); vC=c*k*bs; gl_Position=q; }`, fragment: `${T_GLSL} varying vec3 vC,vQ; void main(){ gl_FragColor=vec4(vC*t_star(vQ.xy,vQ.z),0.0); }` }), r.fx, 21, 'sparkStars');

    const tg = (this.tail = new THREE.InstancedBufferGeometry()); const M = 22, tp: number[] = [], ti: number[] = []; for (let i = 0; i <= M; i++) { tp.push(i / M, -1, 0, i / M, 1, 0); if (i) ti.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); for (const [k, m] of [['iA', 4], ['iC', 4]] as [string, number][]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(TAILS * m).fill(k === 'iA' ? -100 : 0), m); a.setUsage(THREE.DynamicDrawUsage); tg.setAttribute(k, a); } tg.instanceCount = TAILS;
    put(tg, fxMaterial(U, { name: 'sparkTails', uniforms: this.uni, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}
      attribute vec4 iA,iC; varying vec3 vC; varying vec2 vD;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec2(0.0); float age=uTime-iA.w; if(iA.w<0.0||age>0.92) return; float lag=position.x*0.20, a=clamp(age-lag,0.0,0.68), a2=max(a-0.012,0.0); vec3 p=t_orbit(iA.xyz,a,iC.w)-uPlayerVel*lag*0.16, r=t_orbit(iA.xyz,a2,iC.w)-uPlayerVel*(lag+0.012)*0.16-uUp*0.0005; vec4 q=uViewProjJ*vec4(p,1.0), s=uViewProjJ*vec4(r,1.0); float px=0.020*(1.0-0.8*position.x)*t_ppm(q.w), hw=t_half(px)*smoothstep(0.2,0.7,q.w); float k=(1.0-position.x)*(1.0-position.x)*step(lag,age+0.02)*smoothstep(0.92,0.66,age); vC=t_heat(iC.w,iC.rgb)*k*(2.2+3.0*smoothstep(0.3,0.68,a)); vD=vec2(position.y*hw,px); gl_Position=t_push(q,s,position.y*hw); }`, fragment: `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }` }), r.fx, 20, 'sparkTails'); this.chainT = 0; this.halo = null; this.look = 0;
  }
  detach() { this.junk?.(); this.junk = null; for (const o of this.objs) { o.parent?.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this.objs.length = 0; this.state?.dispose(); this.state = null; this.uni.tS.value = null; this.tail = null; this.pos = []; this.path = []; this.along = []; this.left = []; this.tan = []; this.cell.clear(); this.realm = null; this.halo = null; }
  private at(i: number) { return ((i >> 8) * 2 * 256 + (i & 255)) * 4; }
  update(dt: number) {
    /* while a world wakes, nothing draws lines across the picture */
    const rite = !!(this.ctx.story as any)?.rite; if (rite !== this.hush) { this.hush = rite; for (const o of this.objs) o.visible = !rite; }
   
    if (!this.realm || !this.objs.length) return; const p = this.ctx.player, u = this.uni; this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; const run = this.run; run.z += ((this.chainT > 0 ? 1 : 0) - run.z) * (dt > 0 ? damp(dt, 0.45) : 0); run.y += run.w * p.speed * dt;
    u.uUp.value.copy(p.up); u.uFw.value.copy(p.fwd); if (!this.halo && this.look++ % 40 === 0) this.halo = this.realm.scene.getObjectByName('riderHalo') ?? null; const h = this.halo; if (h) u.uHalo.value.setFromMatrixPosition(h.matrixWorld); else u.uHalo.value.copy(p.body).addScaledVector(p.up, 1.62).addScaledVector(p.fwd, -0.2);
    if (this.look % 3 === 1 || this.halo) this.nearest(p.pos, dt);
    const n = Math.max(1, Math.ceil((p.speed * dt) / 3)), R = (2.7 + Math.min(p.speed * 0.022, 2.6)) * (WIDE[this.realm.id] ? 2.6 : 1), R2 = R * R, t = this.taken;
    for (let s = 1; s <= n; s++) { q.lerpVectors(p.prevPos, p.pos, s / n); q.y += 0.8; const x = Math.floor(q.x / CELL), y = Math.floor(q.y / CELL), z = Math.floor(q.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = this.cell.get(key(x + a, y + b, z + c)); if (l) for (let k = 0; k < l.length; k++) { const i = l[k]; if (t[i] === -1 && this.pos[i].distanceToSquared(q) < R2) this.take(i); } } }
  }
  /** the place on the string that is nearest to the rider: around it the dust is dense */
  private nearest(p: THREE.Vector3, dt: number) {
    const S = this.spot; let best = 1e9, b = -1; const x = Math.floor(p.x / CELL), y = Math.floor(p.y / CELL), z = Math.floor(p.z / CELL); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let e = -1; e <= 1; e++) { const l = this.cell.get(key(x + a, y + c, z + e)); if (l) for (let k = 0; k < l.length; k++) { const d = this.pos[l[k]].distanceToSquared(p); if (d < best) { best = d; b = l[k]; } } }
    const on = b >= 0 && (S.z < 0.02 || S.x === this.path[b]); S.z += ((on ? 1 : 0) - S.z) * (dt > 0 ? damp(dt, 0.35) : on ? 1 : 0); if (!on) return; const D = this.tan, k = b * 4, v = this.pos[b]; S.x = this.path[b]; S.y = this.along[b] + (p.x - v.x) * D[k] + (p.y - v.y) * D[k + 1] + (p.z - v.z) * D[k + 2];
  }
  private take(i: number) {
    const { ctx } = this, P = ctx.player, now = ctx.U.uTime.value, d = this.data, o = this.at(i), v = this.pos[i], p = this.path[i]; this.taken[i] = now; this.chain++; this.chainT = 2.4; this.collected++; this.left[p]--;
    { const R = this.run, ds = this.along[i] - R.y, D = this.tan, k = i * 4; if (R.x !== p || R.z < 0.05) { R.w = P.vel.x * D[k] + P.vel.y * D[k + 1] + P.vel.z * D[k + 2] < 0 ? -1 : 1; if (R.x !== p) R.z = 0; } else if (Math.abs(ds) > 4 && ds * R.w < 0) R.w = -R.w; R.x = p; R.y = this.along[i]; }
    d[o] = now; d[o + 1] = this.chain; d[o + 2] = 1; d[o + 3] = P.speed; const r = o + 1024; d[r] = v.x - P.pos.x; d[r + 1] = v.y - P.pos.y; d[r + 2] = v.z - P.pos.z; if (this.state) this.state.needsUpdate = true;
    const T = this.tail!; { const a = T.attributes.iA as THREE.InstancedBufferAttribute, c = T.attributes.iC as THREE.InstancedBufferAttribute, k = this.tailI++ % TAILS, C = (this.objs[0].geometry.attributes.iCol as THREE.InstancedBufferAttribute).array; a.setXYZW(k, d[r], d[r + 1], d[r + 2], now); c.setXYZW(k, C[i * 4], C[i * 4 + 1], C[i * 4 + 2], this.chain); a.needsUpdate = c.needsUpdate = true; }
    if (now - this.plT > 0.26) { this.plT = now; this.pl[this.plI++ % PLUCKS].set(this.along[i], now, Math.min(0.30, 0.13 + P.speed * 0.0016), p); }
    P.addFlow(0.018); ctx.events.emit('spark', { chain: this.chain, index: i }); ctx.audio.play('spark', { note: this.chain, pos: v }); if (this.chain % 8 === 0) ctx.input.rumble(0, 0.35, 40);
    if (this.left[p] === 0) { ctx.events.emit('sparkPathDone', { index: p }); ctx.audio.play('shimmer'); P.addFlow(0.25); }
  }
}
const _c = new THREE.Color(), _v = new THREE.Vector3();
