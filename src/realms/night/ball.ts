import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { NIGHT_GLSL, type NightUniforms } from './sky';

/**
 * One drop of water, close enough to be a world. Every pixel is a ray that bends into the drop, crosses it, bends out
 * again and looks at the night: so the galaxy hangs in it upside down, with the lake above and her standing on it.
 */
export function makeBall(ctx: Ctx, sky: NightUniforms, ball: { value: THREE.Vector4 }, stretch: { value: number }, gain: { value: number }, layers: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gbufferMaterial(ctx.U, { name: 'ball', side: THREE.DoubleSide, uniforms: { ...sky, uBall: ball, uStretch: stretch, uGain: gain } as any, defines: { N_LAYERS: layers, NIGHT_DERIV: 1 }, vertex: /* glsl */ `uniform vec4 uBall; varying vec3 vP; void main(){ vec3 f=normalize(uCam-uBall.xyz), x=normalize(cross(vec3(0.0,1.0,0.0),f)), y=cross(f,x); vP=uBall.xyz+(x*position.x+y*position.y)*uBall.w*1.32; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`, fragment: NIGHT_GLSL + /* glsl */ `uniform vec4 uBall; uniform float uStretch,uGain; varying vec3 vP;
    void main(){ vec3 ax=vec3(1.0/(1.0-0.42*uStretch),1.0/(1.0+uStretch),1.0/(1.0-0.42*uStretch))/uBall.w; vec3 o=(uCam-uBall.xyz)*ax, d0=normalize(vP-uCam), d=d0*ax; float A=dot(d,d), B=dot(o,d), C=dot(o,o)-1.0, D=B*B-A*C; float edge=D/max(fwidth(D),1e-9); if(D<=0.0) discard; float t=(-B-sqrt(D))/A; vec3 p=o+d*t; vec3 n=normalize(p*ax); if(dot(n,d0)>0.0) n=-n;
      float ci=max(dot(-d0,n),0.0); vec3 r1=refract(d0,n,1.0/1.333); vec3 q=r1*ax; float t2=-2.0*dot(p,q)/dot(q,q); vec3 p2=p+q*t2, n2=normalize(p2*ax); vec3 r2=refract(r1,-n2,1.333); float tir=step(dot(r2,r2),0.1); if(tir>0.5) r2=reflect(r1,-n2);
      float F=0.02+0.98*pow(1.0-ci,5.0); vec3 bg=nWorld(d0,0.0,2); vec3 bx=uBall.xyz-uCam; /* she stands in the middle of the drop, wherever we look at it from */ vec3 c=nWorld(normalize(r2),1.0+atan(bx.x,-bx.z),N_LAYERS)*(1.0-F)*mix(1.0,0.25,tir)*1.25; c+=nWorld(reflect(d0,n),0.0,2)*F; /* the light of the ring of water where it leaves the drop */ float rim=pow(1.0-ci,3.0); c*=uGain*(1.0+0.5*rim); c+=N_GOLD*uGem.w*0.25*rim; c=mix(bg,c,smoothstep(0.02,0.16,ci)); if(!(c.r>=0.0&&c.g>=0.0&&c.b>=0.0&&c.r<1e3)) c=bg; lucyOut(c,0.0,n,vec3(0.0),0.03,0.0); }` })); m.frustumCulled = false; m.name = 'ball'; m.visible = false; return m;
}
