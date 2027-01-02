import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { RIDER_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';
import { SOFT_GLSL } from './back';
import { BONE, type Rig } from './rig';

/** THE LONG END OF THE SASH: two hands of black silk, tied at his right hip, down to the knee. It lies along the thigh and streams low: a cloth, never a tail. Nine joints on a string, each pulled by weight and by the air; no gold on it, it only shows that there is wind. */
const N = 9, LONG = 0.52, SEG = LONG / (N - 1);
const V = () => new THREE.Vector3(), a = V(), b = V(), w = V(), g = V();
export class Sash {
  readonly mesh: THREE.Mesh; readonly depth: THREE.Material; private p = Array.from({ length: N }, V); private q = Array.from({ length: N }, V); private side = { value: V() }; private u = { value: this.p.map(x => x.clone()) }; private uP = { value: this.p.map(x => x.clone()) }; private org = { value: V() }; private orgP = { value: V() };
  constructor(U: SharedUniforms, R: RiderUniforms) {
    const pos: number[] = [], ix: number[] = [], A = 6, B = 40; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) pos.push(i / A - 0.5, j / B, 0); for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const k = j * (A + 1) + i; ix.push(k, k + A + 1, k + 1, k + 1, k + A + 1, k + A + 2); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); geo.setIndex(ix); geo.boundingSphere = new THREE.Sphere(V(), 4);
    const pars = /* glsl */ `uniform vec3 uSh[${N}], uShP[${N}]; uniform vec3 uShS, uShO, uShQ;
      /* q: across -0.5..0.5, along 0..1. A flat band, gathered at the knot, one soft fold down its middle, cut aslant */
      void s_at(vec3 p[${N}], vec2 q, out vec3 P, out vec3 M){ float y=clamp(q.y*(1.0+q.x*0.34),0.0,1.17)*0.8547*float(${N - 1}), k=min(floor(y),float(${N - 2})), t=y-k; int i=int(k); vec3 b=p[i], c=p[i+1], a=i>0?p[i-1]:2.0*b-c, d=i<${N - 2}?p[i+2]:2.0*c-b; P=0.5*(2.0*b+(c-a)*t+(2.0*a-5.0*b+4.0*c-d)*t*t+(3.0*b-a-3.0*c+d)*t*t*t); vec3 T=normalize(c-a+(d-b)*t+1e-5); float tw=0.55*sin(q.y*5.0+uTime*2.1)*q.y; vec3 S=uShS-T*dot(uShS,T); S/=max(length(S),1e-3); vec3 F=cross(T,S); S=S*cos(tw)+F*sin(tw); F=cross(T,S); float W=mix(0.060,0.180,smoothstep(0.0,0.45,q.y))*mix(1.0,0.90,q.y), h=0.026*cos(q.x*L_TAU*1.5+0.6)*smoothstep(0.0,0.25,q.y); /* a small echo of the great S */ float go=saturate(length(uPlayerVel)/18.0), wv=q.y*q.y*(0.030+0.008*sin(uTime*1.7))*go; P+=F*wv*sin(q.y*7.5-uTime*7.0)+vec3(0.0,1.0,0.0)*wv*0.9*sin(q.y*6.2-uTime*5.6+1.2); P+=S*q.x*W+F*h; M=normalize(F+S*0.026*L_TAU*1.5*sin(q.x*L_TAU*1.5+0.6)/W*0.8); }`;
    const own = { uSh: this.u, uShP: this.uP, uShS: this.side, uShO: this.org, uShQ: this.orgP }, uniforms = { ...R, ...own }; const mat = new THREE.MeshPhysicalMaterial({ name: 'sash', color: 0xffffff, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
    surface(mat, U, { key: 'riderSash', uniforms, vertexPars: `${pars}\nvarying vec3 vPrevW; varying vec2 vS;`, vertexNormal: 'vec3 sP,sN; s_at(uSh,position.xy,sP,sN); objectNormal=sN;', vertexTransform: 'transformed=sP; vS=position.xy; { vec3 pP,pN; s_at(uShP,position.xy,pP,pN); vPrevW=pP+uShQ; }', fragmentPars: `${RIDER_GLSL}\n${SOFT_GLSL}\nvarying vec3 vPrevW; varying vec2 vS;`,
      albedo: 'diffuseColor.rgb=vec3(0.0058,0.0052,0.0052)*(0.75+0.5*l_n3(vec3(vS.x*3.0,vS.y*9.0,0.3)).r);', roughMetal: 'roughnessFactor=0.62; metalnessFactor=0.0;',
      output: '{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal), kc; float q=r_soft(nV,was,kc); outgoingLight=outgoingLight*0.55+kc*(0.003*q+0.045*q*q*q*q); vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); outgoingLight+=rim.rgb*rim.w*vec3(0.34,0.30,0.26); }' });
    finish(mat, { key: 'sash', lights: 'material.specularColorBlended*=0.25; material.specularF90=0.25;', vel: 'gNrmVel.zw=r_vel(vWPos,vPrevW);' }); this.depth = depthTwin(U, uniforms, pars, '{ vec3 sP,sN; s_at(uSh,position.xy,sP,sN); transformed=sP; }', 'sash', THREE.DoubleSide); this.mesh = new THREE.Mesh(geo, mat); this.mesh.name = 'riderSash';
  }
  /** frame of the cloth: origin = him, axes = world. `quat` how he is turned, `air` the wind he feels (m/s), `o` his place */
  update(dt: number, snap: boolean, rig: Rig, quat: THREE.Quaternion, air: THREE.Vector3, o: THREE.Vector3, floor: { on: boolean; x: number; y: number; z: number; h: number }, time: number) {
    const { p, q } = this, H = rig.R[BONE.PELVIS], at = (x: number, y: number, z: number, t: THREE.Vector3) => t.set(x, y - 1, z).applyQuaternion(H).add(rig.X[BONE.PELVIS]).applyQuaternion(quat); this.orgP.value.copy(snap ? o : this.org.value); this.org.value.copy(o); for (let i = 0; i < N; i++) this.uP.value[i].copy(this.u.value[i]);
    at(-0.142, 1.050, 0.010, a); /* the knot, on the right hip */ w.set(-0.80, -0.60, -0.10).applyQuaternion(H).applyQuaternion(quat); /* half turned: broad from behind and broad from the side, never an edge */ this.side.value.set(0.56, 0.60, 0.52).applyQuaternion(quat).normalize(); const s = air.length(), f = Math.min(13, 0.014 * s * s + 0.25 * s), n = Math.max(1, Math.min(4, Math.round(dt * 150))), h = dt / n; b.copy(air).multiplyScalar(s > 0.1 ? f / s : 0);
    if (snap) for (let i = 0; i < N; i++) { p[i].copy(a).addScaledVector(w, i * SEG * 0.5); p[i].y -= i * SEG * 0.6; q[i].copy(p[i]); }
    for (let k = 0; k < (snap ? 40 : n); k++) { const H1 = snap ? 1 / 120 : h; for (let i = 1; i < N; i++) { const m = i / (N - 1), d = Math.exp(-5.5 * H1); g.copy(p[i]).sub(q[i]).multiplyScalar(d); q[i].copy(p[i]); const fl = f * 0.30 * m; p[i].add(g); p[i].x += (b.x + fl * Math.sin(time * 9.1 - m * 5)) * H1 * H1; p[i].y += (b.y - 9.8 + fl * 0.8 * Math.sin(time * 7.3 - m * 6.1 + 1)) * H1 * H1; p[i].z += b.z * H1 * H1; if (i < 3) p[i].addScaledVector(w, 2.2 * H1 * H1 * (3 - i)); }
      p[0].copy(a); for (let it = 0; it < 3; it++) { p[1].lerp(g.copy(a).addScaledVector(w, SEG), 0.25); for (let i = 1; i < N; i++) { g.copy(p[i]).sub(p[i - 1]); const l = g.length() || 1e-6; g.multiplyScalar((l - SEG) / l); if (i > 1) { p[i - 1].addScaledVector(g, 0.35); p[i].addScaledVector(g, -0.65); } else p[i].sub(g); } } if (floor.on) for (let i = 2; i < N; i++) { const l = floor.h + 0.02 - (p[i].x * floor.x + p[i].y * floor.y + p[i].z * floor.z); if (l > 0) { p[i].x += floor.x * l; p[i].y += floor.y * l; p[i].z += floor.z * l; } } }
    for (let i = 0; i < N; i++) { if (!(p[i].lengthSq() < 1e4)) { p[i].copy(a); q[i].copy(a); } this.u.value[i].copy(p[i]); if (snap) this.uP.value[i].copy(p[i]); }
  }
  /** time stands still: what was, is */
  keep() { this.orgP.value.copy(this.org.value); for (let i = 0; i < N; i++) this.uP.value[i].copy(this.u.value[i]); }
}
