import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { DEEP_GLSL, RING_GLSL } from './layout';
import { BEAST_GLSL } from './rings';

/** A thin veil of dust that lies in the valley of the road. Five curtains stand round the lens at growing distances and cut through
 *  one field of dust that belongs to the world. The hole lights it from behind; whatever stands in the light draws a dark shaft through
 *  it towards us. It never climbs into the circle: it ends a few dozen metres over the ice. */
export function veil(ctx: Ctx, uniforms: Record<string, { value: any }>) {
  const L = [170, 300, 520, 900, 1600], NC = 28, NR = 6, P: number[] = [], I: number[] = []; const g = new THREE.BufferGeometry();
  L.forEach((d, k) => { const b = P.length / 3; for (let i = 0; i <= NC; i++) for (let j = 0; j <= NR; j++) P.push(i / NC * 2 - 1, j / NR, d); for (let i = 0; i < NC; i++) for (let j = 0; j < NR; j++) { const a = b + i * (NR + 1) + j; I.push(a, a + NR + 1, a + 1, a + 1, a + NR + 1, a + NR + 2); } void k; });
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const m = fxMaterial(ctx.U, { name: 'deep.veil', blend: 'premul', uniforms, vertex: DEEP_GLSL + RING_GLSL + /* glsl */ `varying vec4 vP; varying vec2 vK; void main(){ vec2 f=normalize(uEye.xz-uCam.xz+1e-3), r=vec2(-f.y,f.x); float a=position.x*1.05, D=position.z; vec2 p=uCam.xz+(f*cos(a)+r*sin(a))*D; float h=ringH(p,0.0).x, R=smoothstep(RIN,RIN+60.0,gU.x)*smoothstep(ROUT,ROUT-60.0,gU.x)*ringLeft(gT,gU.y)*smoothstep(1.0,0.86,abs(position.x)); float top=30.0+0.050*D; vP=vec4(p.x,h+position.y*top-2.0,p.y,h); vK=vec2(R,D); gl_Position=projectionMatrix*viewMatrix*vec4(vP.xyz,1.0); }`,
    fragment: DEEP_GLSL + BEAST_GLSL + /* glsl */ `varying vec4 vP; varying vec2 vK; void main(){ if(vK.x<0.004) discard; float y=(vP.y-vP.w), D=vK.y, H=9.0+0.013*D; vec3 q=vP.xyz*vec3(0.0042,0.0100,0.0042)+vec3(uTime*0.0016,0.0,-uTime*0.0030); vec4 n=l_n3(q), n2=l_n3(q*3.7+n.gbr*0.35); float d=smoothstep(0.40,0.86,n.r*0.62+n2.r*0.38)*exp(-max(y,0.0)/H)*smoothstep(-1.0,3.0+0.012*D,y)*vK.x; float a=clamp(d*0.50,0.0,0.5); if(a<0.003) discard;
      vec3 rd=normalize(vP.xyz-uCam), Ld=LDIR(vP.xyz); float c=max(dot(rd,Ld),0.0); float sh=min(stoneShade(vP.xyz,3.0,0.0),beast(vP.xyz,LCROWN(vP.xyz))); vec3 L=uSunCol*dSunT(vP.xyz)*uIgn*sh*(vec3(1.0,0.56,0.22)*0.016+vec3(1.0,0.66,0.32)*0.060*pow(c,14.0))+vec3(0.0010,0.0014,0.0030)*uIgn; gl_FragColor=vec4(L*a,a); }` });
  m.depthWrite = false; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -48; o.name = 'veil'; return o;
}
