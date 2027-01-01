import * as THREE from 'three';
import type { Ctx, Realm } from '../../core/types';
import type { Way } from './way';
import { fxMaterial } from '../../core/scene-kit';
import { T_GLSL } from './glsl';
import { bloomGeometry, bloomMaterial } from './bloom';

/**
 * What the meadow does where his song goes: the grass parts a little along the thread, a few flowers open beside it one after the other as
 * the light runs ahead of him, and around every note he has crossed a wreath opens and stays. The parting is written into the map in
 * which the garden keeps the wake of the rider (realm.trail, a torus of 88 m around him), so every blade moves by the garden's own rules.
 */
const SIDE = 88, BACK = 30, STEP = 1.5, SEGS = 52, WREATH = 13;
export class Meadow {
  readonly mesh = new THREE.Group(); private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quads: THREE.Mesh; private own: THREE.Mesh[] = [];
  constructor(private ctx: Ctx, private realm: Realm, way: Way, glsl: string) {
    const lv = ctx.quality.level, U = way.U; let s = 20771; const R = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff); this.mesh.name = 'wayFlowers';
    const put = (g: THREE.InstancedBufferGeometry, m: THREE.Material, name: string) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = name; this.mesh.add(o); this.own.push(o); };
    { /* the wreaths: thirteen flowers to a note, most of them small */ const W: number[] = [], S: number[] = []; for (const l of way.lines) for (let k = 0; k < l.path.count; k++) { const sk = l.first + k * l.span; if (l.air(sk) > 0.6) continue; for (let i = 0; i < WREATH; i++) { const a = ((i + 0.55 * (R() - 0.5)) / WREATH) * Math.PI * 2, r = 0.98 + 0.34 * (R() - 0.5); W.push(l.from + Math.min(sk / l.ds, l.M - 0.01), Math.cos(a) * r, Math.sin(a) * r * 1.25, l.base + k); S.push(R(), R(), R(), R()); } }
      const g = bloomGeometry(); g.setAttribute('iW', new THREE.InstancedBufferAttribute(new Float32Array(W), 4)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = W.length / 4;
      put(g, bloomMaterial(ctx, 'wayWreath', U, `${glsl} attribute vec4 iW,iS;`, /* glsl */ `float st=w_note(iW.w); if(st>-50.0&&st<0.0) return; float age=st<0.0?60.0:uTime-st; age-=0.35*fract(atan(iW.z,iW.y)/6.2832+0.25)+0.15*iS.x; if(age<0.0) return; float i0=floor(iW.x), f=iW.x-i0; vec3 a,b; float a0,a1; vec4 r0,r1,k0,k1; w_get(i0,a,a0,r0,k0); w_get(i0+1.0,b,a1,r1,k1); vec2 X=w_nz(mix(r0.xy,r1.xy,f),vec2(1.0,0.0)), T=vec2(X.y,-X.x), o=X*iW.y+T*iW.z; vec3 g=mix(a,b,f); g.xz+=o; g.y-=dot(o,mix(r0.zw,r1.zw,f)); float q=clamp(age/0.6,0.0,1.0), grow=(1.0-pow(1.0-q,3.0))*(1.0+0.20*sin(q*3.1416)*(1.0-q)), R=mix(0.085,0.21,iS.z*iS.z*iS.w); if(R*t_ppm(distance(g,uCam))<0.45) return; bloom(g,iS,R,mix(0.26,0.62,iS.w),smoothstep(0.1,1.2,age),grow);`), 'wayWreath'); }
    { /* companions: one every two metres, closed until the light has run past them */ const n = lv >= 2 ? 84 : 48, g = bloomGeometry(), I = new Float32Array(n); for (let i = 0; i < n; i++) I[i] = i; g.setAttribute('iK', new THREE.InstancedBufferAttribute(I, 1)); g.instanceCount = n;
      put(g, bloomMaterial(ctx, 'wayBuds', U, `${glsl} attribute float iK; uniform vec4 uLn;`, /* glsl */ `vec4 H=uHd[0]; if(H.w<0.01||uLn.y<=0.0) return; float c=floor(H.y/2.0)+(iK-14.0)*H.z; vec2 h=l_hash22(vec2(c,3.0+H.x*17.0)), h2=l_hash22(vec2(c,11.0+H.x*7.0)); float s=(c+h.x)*2.0; if(s<0.5||s>uLn.w-0.5) return; float fi=s/uLn.y, i0=floor(fi), f=fi-i0; vec3 a,b; float a0,a1,l0,l1; vec4 r0,r1,k0,k1; w_get(uLn.x+min(i0,uLn.z),a,a0,r0,k0); w_get(uLn.x+min(i0+1.0,uLn.z),b,a1,r1,k1); if(max(a0,a1)>0.6) return; vec4 I=mix(w_state(H.x,i0*uLn.y,k0,l0),w_state(H.x,(i0+1.0)*uLn.y,k1,l1),f); float grow=smoothstep(0.0,6.0,I.x-7.0*h.y)*smoothstep(0.05,0.5,I.y); if(grow<0.02) return; vec2 X=r0.xy, o=X*(h2.x<0.5?-1.0:1.0)*(0.34+0.9*h2.y*h2.y); vec3 g=mix(a,b,f); g.xz+=o; g.y-=dot(o,r0.zw); float R=mix(0.075,0.17,fract(h.x*9.1)); if(R*t_ppm(distance(g,uCam))<0.5) return; vec3 me=g-uPlayer; bloom(g,vec4(h,h2),R,mix(0.28,0.60,h.y)*(1.0-0.45*exp(-dot(me.xz,me.xz)*0.6)),smoothstep(3.0,16.0,I.x-8.0*h.y),grow);`), 'wayBuds'); }
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const I = new Float32Array(SEGS * 4 * 3); for (let i = 0; i < SEGS * 4; i++) { I[i * 3] = i >> 2; I[i * 3 + 1] = i & 1; I[i * 3 + 2] = (i >> 1) & 1; } g.setAttribute('iS', new THREE.InstancedBufferAttribute(I, 3)); g.instanceCount = SEGS * 4;
      const m = fxMaterial(ctx.U, { name: 'wayBow', blend: 'premul', depthTest: false, uniforms: U, vertex: /* glsl */ `${T_GLSL}${glsl}
        attribute vec3 iS; uniform vec4 uLn; varying vec4 vB; varying vec2 vD;
        void pt(float s, out vec3 g, out vec2 X, out float k){ s=clamp(s,0.0,uLn.w); float fi=s/uLn.y, i0=floor(fi), f=fi-i0; vec3 a,b; float a0,a1,l0; vec4 r0,r1,k0,k1; w_get(uLn.x+min(i0,uLn.z),a,a0,r0,k0); w_get(uLn.x+min(i0+1.0,uLn.z),b,a1,r1,k1); vec4 I=w_state(uHd[0].x,s,f<0.5?k0:k1,l0); g=mix(a,b,f); X=normalize(mix(r0.xy,r1.xy,f)); k=smoothstep(0.0,9.0,I.x)*smoothstep(0.02,0.4,I.y)*step(max(a0,a1),0.6); }
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vB=vec4(0.0); vD=vec2(0.0); vec4 H=uHd[0]; if(H.w<0.01||uLn.y<=0.0) return; float s0=floor(H.y/${STEP.toFixed(1)})*${STEP.toFixed(1)}+H.z*(iS.x*${STEP.toFixed(1)}-${BACK.toFixed(1)}), s1=s0+H.z*${STEP.toFixed(1)}; if(min(s0,s1)<0.0||max(s0,s1)>uLn.w) return; vec3 g0,g1; vec2 X0,X1; float k0,k1; pt(s0,g0,X0,k0); pt(s1,g1,X1,k1); if(max(k0,k1)<0.01) return; vec2 e=abs(g0.xz-uPlayer.xz); if(max(e.x,e.y)>${(SIDE / 2 - 3).toFixed(1)}) return;
          bool B=position.y>0.5; vec2 X=B?X1:X0; vec2 p=(B?g1:g0).xz+X*position.x*2.3; vec2 c=0.5*(g0.xz+g1.xz)/${SIDE.toFixed(1)}, tile=floor(c), q=c-tile; vec2 uv=p/${SIDE.toFixed(1)}-tile+vec2(iS.y>0.5?(q.x>0.5?-1.0:1.0):0.0,iS.z>0.5?(q.y>0.5?-1.0:1.0):0.0); vB=vec4(X,B?k1:k0,H.z); vD=vec2(position.x*2.3,0.0); gl_Position=vec4(uv*2.0-1.0,0.0,1.0); }`,
        fragment: /* glsl */ `varying vec4 vB; varying vec2 vD; void main(){ float d=vD.x, ad=abs(d), k=smoothstep(1.3,0.45,ad)*vB.z; vec2 X=vB.xy, T=vec2(X.y,-X.x)*vB.w; vec2 push=X*sign(d)*smoothstep(0.02,0.40,ad)*0.95+T*0.50; gl_FragColor=vec4(push*k,exp(-ad*ad*3.0)*0.45*k,k); }` });
      m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; this.quads = new THREE.Mesh(g, m); this.quads.frustumCulled = false; this.scene.add(this.quads); }
  }
  /** after the garden has written the rider's own wake */
  bow() { const t = (this.realm as any).trail?.pp?.read as THREE.WebGLRenderTarget | undefined; if (!t?.isWebGLRenderTarget) return; const r = this.ctx.renderer, o = r.getRenderTarget(), a = r.autoClear; r.autoClear = false; r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(o); r.autoClear = a; }
  dispose() { this.mesh.removeFromParent(); for (const m of [...this.own, this.quads]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
