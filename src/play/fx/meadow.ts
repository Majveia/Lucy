import * as THREE from 'three';
import type { Ctx, Realm } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { T_GLSL } from './glsl';

/**
 * What the meadow does where the light goes: the grass bows to both sides, the garden's own flowers open, and between them stand
 * flowers that carry the light inside. The bowing is written into the map in which the garden keeps the wake of the rider
 * (realm.trail, a torus of 88 m around him), so every blade moves by the garden's own rules; without that map only the light stays.
 */
const SIDE = 88, BACK = 30, STEP = 1.5, SEGS = 52, EVERY = 0.235;

export class Meadow {
  readonly mesh: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quads: THREE.Mesh;
  constructor(private ctx: Ctx, private realm: Realm, uniforms: Record<string, { value: any }>, glsl: string) {
    const lv = ctx.quality.level, n = lv >= 2 ? 520 : lv === 1 ? 300 : 170; { /* eight petals of a leaf's shape, a stalk, a heart */
      const v: number[] = [], ix: number[] = []; for (let p = 0; p < 8; p++) { const b = v.length / 3; v.push(0, 0, p, -1, 0.38, p, 1, 0.38, p, -0.92, 0.72, p, 0.92, 0.72, p, 0, 1, p, 0, 0.55, p + 0.5); ix.push(b, b + 2, b + 6, b, b + 6, b + 1, b + 1, b + 6, b + 3, b + 2, b + 4, b + 6, b + 3, b + 6, b + 5, b + 6, b + 4, b + 5); } let b = v.length / 3; v.push(-1, 0, 20, 1, 0, 20, -1, 1, 20, 1, 1, 20); ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); b += 4; for (let i = 0; i < 6; i++) v.push(Math.cos((i / 6) * 6.2832), Math.sin((i / 6) * 6.2832), 30); v.push(0, 0, 31); for (let i = 0; i < 6; i++) ix.push(b + 6, b + i, b + ((i + 1) % 6));
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); const I = new Float32Array(n); for (let i = 0; i < n; i++) I[i] = i; g.setAttribute('iK', new THREE.InstancedBufferAttribute(I, 1)); g.instanceCount = n;
      this.mesh = new THREE.Mesh(g, gbufferMaterial(ctx.U, { name: 'wayFlowers', side: THREE.DoubleSide, uniforms, defines: { EVERY: (EVERY * (520 / n)).toFixed(3) }, vertex: /* glsl */ `${T_GLSL}${glsl}
        attribute float iK; uniform vec4 uLn; varying vec4 vF; varying vec3 vN1,vP1;
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vF=vec4(0.0); vN1=vec3(0.0,1.0,0.0); vP1=vec3(0.0); vec4 H=uHd[0]; if(H.w<0.01||uLn.y<=0.0) return; float c=floor(H.y/EVERY)+(iK-120.0*0.235/EVERY)*H.z; vec2 h=l_hash22(vec2(c,3.0+H.x*17.0)), h2=l_hash22(vec2(c,11.0+H.x*7.0)); float s=(c+h.x)*EVERY; if(s<0.5||s>uLn.w-0.5) return;
          float fi=s/uLn.y, i0=floor(fi), f=fi-i0; vec3 a,b; float a0,a1,l0,l1; vec4 r0,r1,k0,k1; w_get(uLn.x+min(i0,uLn.z),a,a0,r0,k0); w_get(uLn.x+min(i0+1.0,uLn.z),b,a1,r1,k1); if(max(a0,a1)>0.6) return; vec4 I0=w_state(H.x,i0*uLn.y,k0,l0), I1=w_state(H.x,(i0+1.0)*uLn.y,k1,l1), I=mix(I0,I1,f);
          float grow=smoothstep(0.0,5.0,I.x-7.0*h.y)*smoothstep(0.05,0.5,I.y), open=smoothstep(2.0,11.0,I.x-8.0*h.y); if(grow<0.02) return; vec3 g=mix(a,b,f); vec2 X=r0.xy, T=vec2(X.y,-X.x); float sg=h2.x<0.5?-1.0:1.0, lat=sg*(0.30+1.35*h2.y*h2.y)*mix(0.75,1.1,clamp(I.w,0.0,1.2)); vec2 o=X*lat+T*(h.y-0.5)*0.3; g.xz+=o; g.y-=dot(o,r0.zw);
          float dist=distance(g,uCam), big=fract(h2.x*7.0+h.y); float R=max(mix(0.085,0.20,big*big),1.25/t_ppm(dist)*step(0.35,big+smoothstep(70.0,25.0,dist)))*grow, hgt=mix(0.34,0.78,fract(h.x*5.3+h2.y))*(0.35+0.65*grow); if(R*t_ppm(dist)<0.5) return; vec3 me=g-uPlayer; float under=exp(-dot(me.xz,me.xz)*0.6); hgt*=1.0-0.45*under;
          vec2 sw=uWind.xz*0.012*(0.6+0.4*sin(uTime*1.7+c*1.3))+X*sg*(0.10+0.35*under)+vec2(sin(uTime*1.1+c),cos(uTime*0.9+c*1.7))*0.03; vec3 top=g+vec3(sw.x*hgt*1.4,hgt,sw.y*hgt*1.4), A=normalize(vec3(sw.x*1.6-X.x*sg*0.18,1.0,sw.y*1.6-X.y*sg*0.18)); vec3 X1=normalize(cross(A,vec3(0.31,0.2,0.93))), Y1=cross(A,X1); vec3 p,N; float u=position.x, v=position.y, k=position.z;
          if(k<9.0){ float an=(floor(k)+h.y*3.0+0.10*sin(c+k))*0.7854, ridge=fract(k)>0.25?1.0:0.0; vec3 d=X1*cos(an)+Y1*sin(an), t=cross(A,d); float th=mix(0.10,1.18+0.25*h2.y,open)*(0.45+0.75*v); vec3 e=A*cos(th)+d*sin(th); N=normalize(A*sin(th)-d*cos(th)); p=top+e*R*v*(1.0+0.12*sin(k*7.0+c))+t*u*R*0.27*(v>0.99?0.0:1.0)-N*ridge*R*0.07; N=normalize(N+t*u*0.45); vF=vec4(u,v,I.z,1.0); }
          else if(k<25.0){ vec3 sd=normalize(cross(vec3(0.0,1.0,0.0),uCam-g)); p=mix(g,top,v)+sd*u*max(0.0045,0.5/t_ppm(dist)); p.xz-=sw*hgt*0.35*v*(1.0-v); N=normalize(uCam-g); vF=vec4(u,v,I.z,2.0); }
          else { p=top+(X1*u+Y1*v)*R*0.20+A*R*(k>30.5?0.16:0.07); N=normalize(A+(X1*u+Y1*v)*0.7); vF=vec4(k>30.5?0.0:1.0,0.0,I.z,3.0); }
          vN1=N; vP1=p; gl_Position=uViewProjJ*vec4(p,1.0); }`, fragment: /* glsl */ `varying vec4 vF; varying vec3 vN1,vP1;
        void main(){ vec3 N=normalize(vN1), V=normalize(uCam-vP1); if(dot(N,V)<0.0) N=-N; float hot=1.0+1.1*vF.z; vec3 c; vec3 alb=vec3(0.30,0.16,0.03);
          if(vF.w<1.5){ float v=vF.y, vein=0.82+0.18*cos(vF.x*11.0); c=mix(vec3(2.7,1.75,0.72),vec3(1.05,0.46,0.055),smoothstep(0.0,0.45,v)); c=mix(c,vec3(0.95,0.30,0.05),smoothstep(0.62,1.0,v)*0.7); c*=vein*(0.62+0.55*pow(1.0-abs(dot(N,V)),1.5)); }
          else if(vF.w<2.5){ c=mix(vec3(0.010,0.016,0.002),vec3(0.42,0.24,0.03),pow(vF.y,7.0)); alb=vec3(0.05,0.08,0.02); }
          else c=mix(vec3(4.6,3.3,1.7),vec3(1.8,0.85,0.18),vF.x*vF.x);
          c*=hot; c+=alb*uSunCol*(0.35*max(dot(N,uSunDir),0.0)+0.25*max(dot(-N,uSunDir),0.0)); lucyOut(c,0.0,N,alb,0.6,0.0); }` })); this.mesh.frustumCulled = false; this.mesh.name = 'wayFlowers'; }
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const I = new Float32Array(SEGS * 4 * 3); for (let i = 0; i < SEGS * 4; i++) { I[i * 3] = i >> 2; I[i * 3 + 1] = i & 1; I[i * 3 + 2] = (i >> 1) & 1; } g.setAttribute('iS', new THREE.InstancedBufferAttribute(I, 3)); g.instanceCount = SEGS * 4;
      const m = fxMaterial(ctx.U, { name: 'wayBow', blend: 'premul', depthTest: false, uniforms, vertex: /* glsl */ `${T_GLSL}${glsl}
        attribute vec3 iS; uniform vec4 uLn; varying vec4 vB; varying vec2 vD;
        void pt(float s, out vec3 g, out vec2 X, out float k){ s=clamp(s,0.0,uLn.w); float fi=s/uLn.y, i0=floor(fi), f=fi-i0; vec3 a,b; float a0,a1,l0; vec4 r0,r1,k0,k1; w_get(uLn.x+min(i0,uLn.z),a,a0,r0,k0); w_get(uLn.x+min(i0+1.0,uLn.z),b,a1,r1,k1); vec4 I=w_state(uHd[0].x,s,f<0.5?k0:k1,l0); g=mix(a,b,f); X=normalize(mix(r0.xy,r1.xy,f)); k=smoothstep(0.0,9.0,I.x)*smoothstep(0.02,0.4,I.y)*step(max(a0,a1),0.6); }
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vB=vec4(0.0); vD=vec2(0.0); vec4 H=uHd[0]; if(H.w<0.01||uLn.y<=0.0) return; float s0=floor(H.y/${STEP.toFixed(1)})*${STEP.toFixed(1)}+H.z*(iS.x*${STEP.toFixed(1)}-${BACK.toFixed(1)}), s1=s0+H.z*${STEP.toFixed(1)}; if(min(s0,s1)<0.0||max(s0,s1)>uLn.w) return; vec3 g0,g1; vec2 X0,X1; float k0,k1; pt(s0,g0,X0,k0); pt(s1,g1,X1,k1); if(max(k0,k1)<0.01) return; vec2 e=abs(g0.xz-uPlayer.xz); if(max(e.x,e.y)>${(SIDE / 2 - 3).toFixed(1)}) return;
          bool B=position.y>0.5; vec2 X=B?X1:X0; vec2 p=(B?g1:g0).xz+X*position.x*2.3; vec2 c=0.5*(g0.xz+g1.xz)/${SIDE.toFixed(1)}, tile=floor(c), q=c-tile; vec2 uv=p/${SIDE.toFixed(1)}-tile+vec2(iS.y>0.5?(q.x>0.5?-1.0:1.0):0.0,iS.z>0.5?(q.y>0.5?-1.0:1.0):0.0); vB=vec4(X,B?k1:k0,H.z); vD=vec2(position.x*2.3,0.0); gl_Position=vec4(uv*2.0-1.0,0.0,1.0); }`,
        fragment: /* glsl */ `varying vec4 vB; varying vec2 vD; void main(){ float d=vD.x, ad=abs(d), k=smoothstep(2.2,0.7,ad)*vB.z; vec2 X=vB.xy, T=vec2(X.y,-X.x)*vB.w; vec2 push=X*sign(d)*smoothstep(0.02,0.40,ad)*0.95+T*0.50; gl_FragColor=vec4(push*k,exp(-ad*ad*1.7)*0.70*k,k); }` });
      m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; this.quads = new THREE.Mesh(g, m); this.quads.frustumCulled = false; this.scene.add(this.quads); }
  }
  /** after the garden has written the rider's own wake */
  bow() { const t = (this.realm as any).trail?.pp?.read as THREE.WebGLRenderTarget | undefined; if (!t?.isWebGLRenderTarget) return; const r = this.ctx.renderer, o = r.getRenderTarget(), a = r.autoClear; r.autoClear = false; r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(o); r.autoClear = a; }
  dispose() { for (const m of [this.mesh, this.quads]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
