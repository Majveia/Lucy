import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { PICK, grid } from './arch';
import { EYE_GLSL, EYE_LIT, REACH } from './glsl';
import { RIBS } from './time';
import { WEB_GLSL } from './web';

/** the trees between the great trunks: middling ones that fork into the vault like columns, slender ones beside them. Every limb is a tapered, slightly bent stem; those that stand on the floor run out into roots */
export class Wood {
  readonly mesh: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); readonly L: { z: number; d: number[] }[] = []; private at: THREE.InstancedBufferAttribute[] = []; private from = -1; private max: number;
  constructor(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    let sd = 77; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647), m = (a: number, b: number) => a + (b - a) * r(); type V3 = [number, number, number];
    const limb = (a: V3, b: V3, r0: number, r1: number, root: number, bend: number) => this.L.push({ z: Math.min(a[2], b[2]), d: [...a, r0, ...b, r1, r(), root, bend, m(-1, 1)] });
    RIBS.forEach((R, i) => { const Q = RIBS[i + 1]; if (!Q || R.s[2] < 0.55 || Q.s[2] < 0.55) return; for (const s of [-1, 1]) { const door = (s > 0 ? R.cr : R.cl) > 0; const n = tier === 0 ? 1 : 2;
      if (!door) for (let k = 0; k < n; k++) { const x = m(16.6, 20.5) + 3.0 * k, z = R.z - R.len * (n === 1 ? 0.5 : 0.26 + 0.46 * k) + m(-3, 3), h = m(21, 29), rad = m(0.85, 1.35), top: V3 = [s * (x + m(-1.2, 1.0)), h, z + m(-1.5, 1.5)]; limb([s * x, -2.2, z], top, rad, rad * 0.66, 1, m(-0.8, 0.8)); limb([top[0], top[1] - 0.4, top[2]], [s * m(3.5, 8), m(62, 72), z - m(8, 15)], rad * 0.64, rad * 0.20, 0, s * m(2.5, 4.5)); limb([top[0], top[1] - 0.6, top[2]], [s * m(12, 19), m(60, 68), z + m(7, 13)], rad * 0.56, rad * 0.18, 0, s * m(1.5, 3.5)); if (tier > 0) limb([top[0], top[1] - 1.6, top[2]], [s * m(25, 31), m(46, 56), z - m(2, 7)], rad * 0.46, rad * 0.16, 0, s * m(1, 3)); }
      const thin = tier === 0 ? 2 : door ? 1 : 5; for (let k = 0; k < thin; k++) { const x = door ? m(15.6, 16.8) : m(14.8, 26), z = R.z - R.len * (k + r()) / thin, rad = m(0.20, 0.46), h = m(40, 62), lx = m(-2.6, 2.6); limb([s * x, -1.6, z], [s * x + lx, h, z + m(-4, 4)], rad, rad * 0.30, 1, m(-1.6, 1.6)); if (tier > 0 && k % 2 === 0) { const u = m(0.35, 0.6); limb([s * x + lx * u, -1.6 + (h + 1.6) * u, z], [s * x + lx * u + m(-7, 7), h * m(0.86, 1.1), z + m(-6, 6)], rad * 0.55, rad * 0.14, 0, m(-1, 1)); } }
    } });
    this.L.sort((a, b) => b.z - a.z); this.max = Math.min(this.L.length, tier === 0 ? 110 : 330); const base = grid(tier === 0 ? 8 : 14, tier === 0 ? 9 : 16); this.g.index = base.index; this.g.setAttribute('position', base.attributes.position); for (const n of ['aA', 'aB', 'aS']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(n, a); this.at.push(a); } this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, gbufferMaterial(ctx.U, { name: 'eyeWood', uniforms: E, vertex: /* glsl */ `${EYE_GLSL}${WEB_GLSL} attribute vec4 aA,aB,aS; varying vec3 vW,vN,vT; varying vec4 vQ; varying vec4 vE2;
      vec3 stem(float a, float v, out vec3 C, out vec3 T){ float len=distance(aA.xyz,aB.xyz); vec3 dir=(aB.xyz-aA.xyz)/len; float bow=4.0*v*(1.0-v); C=mix(aA.xyz,aB.xyz,v)+vec3(aS.z,0.0,aS.w)*bow+vec3(0.10*sin(v*17.0+aS.x*40.0),0.0,0.10*cos(v*14.0+aS.x*70.0))*aA.w; T=normalize(dir+vec3(aS.z,0.0,aS.w)*4.0*(1.0-2.0*v)/len); vec3 X=normalize(cross(T,vec3(0.13,0.0,1.0))), Y=cross(X,T); float y=C.y+1.6; float R=mix(aA.w,aB.w,pow(v,0.8)); /* bulges, and roots that run out into the floor */ R*=1.0+0.07*sin(a*2.0+aS.x*30.0+v*9.0)+0.05*sin(a*3.0-v*21.0); float nl=floor(3.0+aS.x*2.99), lob=0.5+0.5*cos(a*nl+aS.x*50.0+0.5*sin(a+aS.x*9.0)); float fl=aS.y*exp(-max(y,0.0)/(0.55+1.05*aA.w)); R*=1.0+fl*(0.55+2.9*lob*lob*lob); return C+(X*cos(a)+Y*sin(a))*R; }
      void main(){ float a=position.x*L_TAU, v=aS.y>0.5?pow(position.y,2.1):position.y; vec3 C,T,c2,t2; vec3 p=stem(a,v,C,T), pa=stem(a+0.12,v,c2,t2), pv=stem(a,min(v+0.004,1.0),c2,t2); vec3 n=cross(pa-p,pv-p); n=dot(n,n)>1e-12?normalize(n):normalize(p-C); if(dot(n,p-C)<0.0) n=-n; vW=p; vN=n; vT=T; vQ=vec4(a,v*distance(aA.xyz,aB.xyz),aA.w,aS.x); vE2=eStrand(p); gl_Position=uViewProjJ*vec4(eNarrow(p),1.0); if(p.z>uCam.z+20.0) gl_Position=vec4(2.0,2.0,2.0,1.0); }`,
      fragment: /* glsl */ `${EYE_GLSL}${EYE_LIT}${PICK} varying vec3 vW,vN,vT; varying vec4 vQ; varying vec4 vE2;
      void main(){ eE2=vE2; vec3 v=normalize(eEye(vW)-vW), n=normalize(vN), T=normalize(vT); float dist=distance(eEye(vW),vW), px=max(dist*uCamNF.z*2.0/uRes.y,0.004); float slim=smoothstep(0.75,0.45,vQ.z); vec3 bk=eBark(vec2(vQ.x*vQ.z*1.5+vQ.w*37.0,vQ.y*1.25+vQ.w*91.0),px); vec3 U=normalize(cross(T,n)); n=normalize(n-U*bk.x*mix(0.70,0.40,slim)-T*bk.y*0.5); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02);
        vec4 tx=textureLod(tNoise3,vW*vec3(0.09,0.05,0.09),0.0); float moss=smoothstep(0.42,0.70,tx.x+0.22*bk.z+0.30*exp(-max(vW.y+1.0,0.0)/7.0)+0.16*n.y)*(1.0-0.55*slim); vec3 bark=mix(vec3(0.110,0.076,0.046),vec3(0.17,0.15,0.115),slim)*(0.22+1.30*bk.z*bk.z); /* slender ones carry pale bark with dark eyes */ bark*=mix(1.0,1.0-0.75*smoothstep(0.60,0.72,textureLod(tNoise2,vec2(vQ.x*0.5+vQ.w*9.0,vQ.y*0.16),0.0).x),slim); vec3 alb=mix(bark,vec3(0.036,0.078,0.018)*(0.5+0.9*tx.z),moss*0.85); float ao=mix(0.42,1.0,bk.z)*mix(0.45,1.0,smoothstep(-1.4,2.5,vW.y)); float amb; vec3 c=eShade(vW,n,v,alb,mix(0.80,0.93,moss),0.0,ao,amb); lucyOut(c,amb,n,alb,0.85,0.0); }` }));
    this.mesh.frustumCulled = false; this.mesh.name = 'eyeWood'; this.mesh.visible = false;
  }
  /** those between the camera and as far as one can see */
  update(z: number, on: boolean) {
    const L = this.L; let i = 0; while (i < L.length && L[i].z > z + 16) i++; let n = 0; while (i + n < L.length && n < this.max && L[i + n].z > z - REACH * 0.8) n++; this.mesh.visible = on && n > 0; if (!this.mesh.visible || (i === this.from && n === this.g.instanceCount)) return; this.from = i; this.g.instanceCount = n;
    for (let k = 0; k < n; k++) { const d = L[i + k].d; for (let j = 0; j < 3; j++) { const a = this.at[j].array as Float32Array; for (let q = 0; q < 4; q++) a[k * 4 + q] = d[j * 4 + q]; } } for (const a of this.at) a.needsUpdate = true;
  }
}
