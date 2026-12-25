import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { GARDEN, Shared, WHEEL } from './shared';

/**
 * The arch: the flower that lies on the meadow stands up. Two rings and nine petals grow out of the earth where the flower's tips are,
 * every one a stroke of braided light: broad and split like a root where it leaves the ground, a hair where it closes over the crown.
 * It stands upright behind the trunk and turns with the eye, so that from anywhere it is the same figure. `g_wheelAt` is its echo in water.
 */
export class Wheel {
  readonly mesh: THREE.Mesh; private n = new THREE.Vector2(Math.cos(1.3352), Math.sin(1.3352)); private fresh = true;
  constructor(ctx: Ctx, private G: Shared) {
    const P: number[] = [], I: number[] = []; const strip = (id: number, n: number) => { for (let i = 0; i <= n; i++) { const b = P.length / 3; P.push(i / n, -1, id, i / n, 1, id); if (i < n) I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } };
    for (const s of [0, 1]) { strip(s, 110); strip(2 + s, 120); } for (const i of [0, 1, 2, 3, 4, 8, 9, 10, 11]) for (const s of [0, 1]) strip(4 + i * 2 + s, 56);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'garden.wheel', uniforms: { ...G.u }, vertex: GARDEN + /* glsl */ `varying vec3 vS; varying vec4 vK; varying vec2 vF;
      /* a point of a stroke on the plane of the arch, metres from its middle */
      vec2 at(float id, float t){ float side=mod(id,2.0)<0.5?-1.0:1.0; if(id<3.5){ float R=id<1.5?W_1:W_2; float a=side*acos(clamp((-16.0-W_C)/R,-1.0,1.0))*(1.0-t); return vec2(sin(a),cos(a))*R; }
        float i=floor((id-4.0)*0.5), ac=i*L_TAU/W_N, yb=W_C+W_1*cos(ac); float open=smoothstep(yb-60.0,yb+250.0,uWheel.z); float x=side*(1.0-pow(t,1.7)); float r=W_1+(W_2-W_1)*open*pow(max(1.0-pow(abs(x),1.7),0.0),0.55); float a=ac+x*0.5*L_TAU/W_N; return vec2(sin(a),cos(a))*r; }
      void main(){ float t=position.x, id=position.z, k=id<1.5?0.0:id<3.5?2.0:1.0; vec2 q=at(id,t), q1=at(id,min(t+0.004,1.0)), q0=at(id,max(t-0.004,0.0)); vec2 T=normalize(q1-q0+1e-6), N=vec2(-T.y,T.x); float up=q.y+W_C-14.0; vec2 n=uWheel.xy; vec3 c=vec3(-n.x*W_BACK+n.y*q.x,q.y+W_C,-n.y*W_BACK-n.x*q.x); float d=distance(c,uCam), px=2.0*d/(projectionMatrix[1][1]*uRes.y);
        float w=w_width(up,k); w=min(w,px*9.0*max(uRes.y/720.0,0.6)); /* at its foot it parts like a root */ float foot=exp(-max(up,0.0)/26.0); float hw=w*(2.7+3.2*foot)+px*3.0; vec2 s=q+N*position.y*hw; vec3 p=vec3(-n.x*W_BACK+n.y*s.x,s.y+W_C,-n.y*W_BACK-n.x*s.x);
        vS=vec3(position.y*hw,(id<3.5?t*(id<1.5?1500.0:2100.0)*0.5:t*330.0)+id*37.0,up); vK=vec4(w,px,w_dim(up,k),foot); vF=vec2(id<3.5?1.0:smoothstep(0.02,0.35,smoothstep(W_C+W_1*cos(floor((id-4.0)*0.5)*L_TAU/W_N)-60.0,W_C+W_1*cos(floor((id-4.0)*0.5)*L_TAU/W_N)+250.0,uWheel.z)),hw); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`, fragment: GARDEN + /* glsl */ `varying vec3 vS; varying vec4 vK; varying vec2 vF;
      void main(){ float up=vS.z; if(up>uWheel.z+20.0) discard; float w=vK.x, px=vK.y, d=vS.x, s=vS.y; float amp=w*(0.72+1.9*vK.w), f=0.050/max(w*0.45,0.6); /* three threads wind around each other */ float o=0.0, tc=max(w*0.17,0.30), c=max(tc,px*0.62);
        for(int i=0;i<3;i++){ float h=float(i)*2.094; float a=s*f*(1.0+0.21*float(i))+h+uTime*0.10; float z=0.5+0.5*cos(a); float e=d-amp*sin(a)-vK.w*w*(float(i)-1.0)*1.3; o+=exp(-e*e/(c*c))*tc/c*(0.55+0.75*z); }
        float n=textureLod(tNoise2,vec2(s*0.0021-uTime*0.021,0.23+vK.z*0.1),1.0).r, m=textureLod(tNoise2,vec2(s*0.0130-uTime*0.065,0.61),0.0).r; float run=0.45+0.75*smoothstep(0.35,0.65,n)+0.9*smoothstep(0.62,0.78,m); float fall=0.16/(1.0+l_sq(d/(w*0.85+px*0.7)))*smoothstep(vF.y,vF.y*0.35,abs(d));
        float rise=smoothstep(uWheel.z+8.0,uWheel.z-46.0,up), tip=uWheel.z<900.0?exp(-l_sq((up-uWheel.z+26.0)/30.0)):0.0; float beat=1.0+uGoldF.w*(0.35*uBeat.x+0.30*uSpectrum.x);
        gl_FragColor=vec4((vec3(1.0,0.79,0.45)*o*2.5+vec3(1.0,0.44,0.10)*fall*1.5)*run*vK.z*vF.x*(rise+tip*1.6)*uWheel.w*beat*smoothstep(-26.0,2.0,up),0.0); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'wheel';
  }
  /** it faces the eye; close to the trunk, where "facing" means nothing, it keeps still */
  update(cam: THREE.Vector3, dt: number) {
    const v = this.G.u.uWheel.value as THREE.Vector4; this.mesh.visible = v.z > 0.001; const r = Math.hypot(cam.x, cam.z); if (r > 30) { const x = cam.x / r, z = cam.z / r, far = Math.min(1, Math.max(0, (r - 60) / 160)); const d = x * this.n.x + z * this.n.y; const k = this.fresh || dt <= 0 || (far > 0.99 && d < 0.6) ? 1 : 1 - Math.exp(-dt * 6 * far); this.n.x += (x - this.n.x) * k; this.n.y += (z - this.n.y) * k; const l = Math.hypot(this.n.x, this.n.y) || 1; this.n.x /= l; this.n.y /= l; } this.fresh = false; v.x = this.n.x; v.y = this.n.y;
  }
}
void WHEEL;
