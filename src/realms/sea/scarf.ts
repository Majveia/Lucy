import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { rng, TAU } from '../../core/math';
import type { Leviathan } from './leviathan';

/**
 * The weather she wears: a scarf of cloud around the standing body, streaming away downwind, on the far side from the moon.
 * It is part of the air (marched in under.ts, half resolution), so it lies softly against her flank from wherever the rider looks:
 * there is no card and no edge. She stands between it and the moon, the lightning inside is hers.
 */
export const SCARF_GLSL = /* glsl */ `
uniform vec4 uScA,uScB,uScL; /* her axis xz at half height, height, amount | downwind xz, length, lean | lightning xyz, strength */
/* density, before the fine noise bites into it */
float scarfK(vec3 p){ vec2 d=p.xz-uScA.xy; float al=clamp(dot(d,uScB.xy),0.0,uScB.z), s=al/uScB.z; vec2 q=d-uScB.xy*al; float r=length(q), side=dot(d,uScB.xy)/max(length(d),1.0); float yc=uScA.z+uScB.w*side*(1.0-s)+34.0*s-0.10*r, hw=mix(15.0,24.0,smoothstep(-0.2,1.0,side))*(1.0-0.30*s); float y=(p.y-yc)/hw; float ring=smoothstep(118.0,70.0,r)*mix(smoothstep(-0.80,0.05,side),1.0,s); return ring*exp(-y*y)*(1.0-0.62*s*s)*smoothstep(uScB.z+90.0,uScB.z-40.0,dot(d,uScB.xy)); }
float scarfD(vec3 p, float k){ vec3 w=vec3(uTime*1.9,-uTime*0.35,-uTime*1.1); vec4 a=l_n3((p*vec3(1.0,1.45,1.0)+w)*0.0068), b=l_n3((p*vec3(1.0,1.2,1.0)+w*1.6)*0.026); return smoothstep(0.47,0.82,k*0.92+(a.r-0.42)*1.25+(b.g-0.5)*0.72+(b.r-0.5)*0.30)*smoothstep(0.03,0.22,k); }
`;
export const scarfUniforms = () => ({ uScA: { value: new THREE.Vector4(0, 0, 78, 0) }, uScB: { value: new THREE.Vector4(-1, 0, 250, 16) }, uScL: { value: new THREE.Vector4(0, 100, 0, 0) } });
export class Scarf {
  readonly u = scarfUniforms(); private v = new THREE.Vector3(); private next = 3; private born = -9; private R = rng(77);
  constructor(private ctx: Ctx, private lev: Leviathan, right: THREE.Vector3, fwd: THREE.Vector3) { const b = this.u.uScB.value, x = -right.x + fwd.x * 0.22, z = -right.z + fwd.z * 0.22, l = Math.hypot(x, z); b.x = x / l; b.y = z / l; }
  /** k 0..1: how far it has gathered */
  update(dt: number, k: number) {
    const { u, v, lev } = this, T = this.ctx.U.uTime.value, A = u.uScA.value, B = u.uScL.value; if (k <= 0.004) { A.w = 0; B.w = 0; return; } lev.axis(78, v); A.set(v.x, v.z, 78 + 4 * Math.sin(T * 0.09), k);
    /* lightning: two or three strokes, then a rest */ const q = T - this.born; if (dt > 0 && T > this.next) { this.born = T; this.next = T + 3.4 + this.R() * 7; const an = this.R() * TAU; B.x = v.x + Math.cos(an) * 80 + u.uScB.value.x * 90 * this.R(); B.y = 62 + 34 * this.R(); B.z = v.z + Math.sin(an) * 80 + u.uScB.value.y * 90 * this.R(); } B.w = q >= 0 && q < 1.6 ? Math.max(0, k * 1.5 * Math.exp(-q * 3.4) * (0.45 + 0.55 * Math.sin(q * 41) * Math.sin(q * 23 + 1)) * Math.min(1, q * 30)) : 0;
  }
}
