import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { rise, swell } from './layout';
import { PANO_GLSL, PANO_HEAD, type Sky } from './sky';
import { WAVE_GLSL, type Waves } from './waves';

/** What the wind tears off the crest of the swell she sends: a low rag of spray, lit from behind. It stands on the very same water (seaBase) the rider rides. */
export class Drift {
  readonly mesh: THREE.Mesh;
  constructor(ctx: Ctx, sky: Sky, waves: Waves) {
    const hi = ctx.quality.level >= 2, nu = hi ? 120 : 64, nv = 7, P: number[] = [], S: number[] = [], I: number[] = []; for (let l = 0; l < (hi ? 3 : 2); l++) { const o = P.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push((i / nu) * 2 - 1, j / nv, 0); S.push(l); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.drift', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...sky.pano, ...waves.uniforms, uMoonE: sky.uniforms.uMoonE, tWater: { value: null } }, vertex: WAVE_GLSL + /* glsl */ `attribute float aL; varying vec3 vW; varying vec4 vQ; /* metres along the crest, 0..1 of its flight, strength, leaf */
void main(){ float x=position.x*uSwl.z*2.0, v=position.y, R=max(uRise.y,1.0), an=x/R, ca=cos(an), sa=sin(an); vec2 d=vec2(uSwl.x*ca+uSwl.y*sa,uSwl.y*ca-uSwl.x*sa); float n=textureLod(tNoise2,vec2(x*0.013+aL*0.37,uTime*0.030),0.0).r, n2=textureLod(tNoise2,vec2(x*0.047+aL*0.61,uTime*0.085),0.0).r; float up=smoothstep(0.34,0.70,n*0.6+n2*0.42); vec2 p=uHeartP.xy+d*(R-3.0+1.6*aL); Sea s=seaBase(p,2.0); float fly=v*(7.0+11.0*up), h=(0.35+3.4*up)*(1.0-0.22*aL)*sin(min(v*1.25,1.0)*1.75)*0.9; vec2 w=normalize(uWind.xz+1e-4); vec3 q=vec3(p.x,0.0,p.y)+s.d+vec3(w.x*fly,h-0.35-0.030*fly*fly*0.35,w.y*fly); vW=q; vQ=vec4(x,v,up*smoothstep(1.0,0.45,abs(position.x))*smoothstep(4.0,10.0,uRise.z),aL); gl_Position=uRise.z<4.0?vec4(3.0,3.0,0.5,1.0):projectionMatrix*viewMatrix*vec4(q,1.0); }`,
      fragment: PANO_HEAD + PANO_GLSL + /* glsl */ `uniform vec3 uMoonE; varying vec3 vW; varying vec4 vQ;
void main(){ if(vQ.z<0.004) discard; vec4 a=texture(tNoise2,vec2(vQ.x*0.075+vQ.w*0.3,vQ.y*0.55-uTime*0.42)), b=texture(tNoise2,vec2(vQ.x*0.27+vQ.w*0.7,vQ.y*1.3-uTime*1.05)); float n=a.r*0.55+b.g*0.45, al=smoothstep(0.34+0.34*vQ.y,0.78,n)*smoothstep(0.0,0.14,vQ.y)*pow(1.0-vQ.y,1.3)*vQ.z*0.62; vec3 D=vW-uCam; float d=length(D); D/=d; al*=smoothstep(1.5,6.0,d); if(al<0.004) discard; float mu=max(dot(D,uMoonD.xyz),0.0); vec3 L=uMoonE*(0.05+0.24*pow(mu,5.0)+0.40*pow(mu,26.0))+skyEnv(vec3(0.0,1.0,0.0),5.0).rgb+l_riderGlow(vW,vec3(0.0,1.0,0.0))*0.3; gl_FragColor=vec4(L*al,al*0.55); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'drift'; void swell;
  }
  update() { this.mesh.visible = rise.z > 4 && swell.w < 1; }
}
