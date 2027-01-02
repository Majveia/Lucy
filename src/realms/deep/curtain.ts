import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { makeRT, Pass } from '../../core/pass';
import { DEEP_GLSL, GAZE, LOOK0, ringCoord, ringHeight, matter, RIN, ROUT } from './layout';
import { BEAST_GLSL } from './rings';

/** The air of this world: dust that the hole pulls off the road. It lies low over the ring as ONE body and rises in three unequal tongues,
 *  torn along the flow (its noise lives in ring coordinates: r across the road, t along it). It has no light of its own: it glows where one looks
 *  past it into the blade of the disc, and nowhere else, so the shadow of the hole stays black and the stars stay clean. The whale's shadow falls
 *  through it. Marched at half resolution into its own target while the fx scene is drawn (after the Eye, the stars and the road, whose depth it
 *  reads) and laid over them with the edges of the full picture. */
const GA = (GAZE * Math.PI) / 180, FX = Math.sin(GA), FZ = -Math.cos(GA); const WIN = [-1900, -200, 4800, 3800];
export const CURTAIN_GLSL = /* glsl */ `
uniform highp sampler2D tCuG; uniform vec4 uCu, uCuA; /* strength, time, 0, 0; density, light, glow away from the blade, height */
#define CNM 0.56
vec2 cuSD(vec2 p){ vec2 q=p-vec2(${LOOK0.x.toFixed(3)},${LOOK0.z.toFixed(3)}); return vec2(dot(q,vec2(${(-FZ).toFixed(6)},${FX.toFixed(6)})),dot(q,vec2(${FX.toFixed(6)},${FZ.toFixed(6)}))); }
/* height of the ring under a place, how much matter it has there, and the place in ring coordinates: across the road, along it */
vec4 cuG(vec2 sd){ return textureLod(tCuG,(sd-vec2(${WIN[0].toFixed(1)},${WIN[1].toFixed(1)}))*vec2(${(1 / WIN[2]).toExponential(6)},${(1 / WIN[3]).toExponential(6)}),0.0); }
/* The lamp is the blade of the disc, forty degrees wide. Dust glows where one looks past it into the blade, a little below it where the road throws the light
   on, and hardly at all anywhere else: no light comes out of the shadow of the hole, so none can be scattered there */
vec2 cuGlow(vec3 rd, vec3 Ld){ float c=dot(rd,Ld); vec3 q=rd-Ld*c; float x=dot(q,uEyeM[0]), y=dot(q,uEyeM[1]), X=max(abs(x)-0.46,0.0), b=X*X+y*y; return smoothstep(0.2,0.7,c)*vec2(exp(-X*X*150.0-y*y*mix(150.0,1100.0,step(0.0,y))),exp(-(X*X*3.0+y*y)*11.0)*smoothstep(0.035,-0.05,y)); }
/* the body: three tongues, no two alike; centre (S, D), half width, half length along the road. Gives height, density, and how much the lit road throws up into it.
   The great one stands to the right of the road under the whale; the thin one lies across the road behind the gate; the last is torn off and hangs on the left */
vec3 cuBody(vec2 sd){ vec2 a=(sd-vec2(600.0,1260.0))/vec2(250.0,520.0), b=(sd-vec2(40.0,2460.0))/vec2(330.0,sd.y<2460.0?235.0:420.0), c=(sd-vec2(-470.0,2780.0))/vec2(210.0,300.0); vec4 k=vec4(smoothstep(2030.0,2500.0,sd.y)*mix(30.0,84.0,smoothstep(2300.0,3100.0,sd.y)),400.0*exp(-dot(a,a)),112.0*exp(-dot(b,b)),100.0*exp(-dot(c,c))); float H=k.x+k.y+k.z+k.w; return vec3(H,dot(k,vec4(mix(0.30,0.62,smoothstep(2300.0,3000.0,sd.y)),1.0,0.66,0.8))/max(H,1e-3),dot(k,vec4(0.25,1.0,0.35,1.0))/max(H,1e-3)); }
`;

export class Curtain {
  readonly U: Record<string, { value: any }> = { uCu: { value: new THREE.Vector4(1, 0, 0, 0) }, tCuG: { value: null }, uCuA: { value: new THREE.Vector4(0.0036, 1.1, 1.9, 1) } };
  private rt!: THREE.WebGLRenderTarget; private pass!: Pass; private mesh!: THREE.Mesh; private map!: THREE.DataTexture;
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>, private W: Record<string, { value: any }>) {}
  async build(fx: THREE.Scene) {
    const { ctx, U } = this, n = 96, m = 76, d = new Uint16Array(n * m * 4), half = THREE.DataUtils.toHalfFloat; const o = { h: 0, r: 0, s: 0 };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const S = WIN[0] + ((i + 0.5) / n) * WIN[2], F = WIN[1] + ((j + 0.5) / m) * WIN[3], x = LOOK0.x - FZ * S + FX * F, z = LOOK0.z + FX * S + FZ * F; const c = ringCoord(x, z), e = Math.min(c.r - RIN, ROUT - c.r); const k = (j * n + i) * 4; d[k] = half(ringHeight(x, z, o, c).h); d[k + 1] = half(Math.min(1, Math.max(0, e / 160 + 0.5)) * matter(c)); d[k + 2] = half(c.r - 3200); d[k + 3] = half(c.t < 0 ? 0 : c.t); }
    this.map = new THREE.DataTexture(d, n, m, THREE.RGBAFormat, THREE.HalfFloatType); this.map.minFilter = this.map.magFilter = THREE.LinearFilter; this.map.needsUpdate = true; U.tCuG.value = this.map;
    const steps = [8, 11, 14, 16, 24][ctx.quality.level]; this.rt = makeRT(8, 8, {}); const all = { ...ctx.U, ...this.D, ...this.W, ...U } as Record<string, { value: any }>;
    this.pass = new Pass(((ctx.pipeline as any).lib as string) + DEEP_GLSL + BEAST_GLSL + CURTAIN_GLSL + /* glsl */ `
      uniform highp sampler2D tDepth; layout(location=0) out vec4 o;
      void main(){ ivec2 q=ivec2(vUv*uRes); float d=texelFetch(tDepth,q,0).r; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam); bool sky=l_isSky(d); float tz=sky?1e9:distance(l_worldFromDepth(vUv,d,uInvViewProj),uCam);
        vec3 L=vec3(0.0); float T=1.0; float bn=l_blue(gl_FragCoord.xy,uFrame).x; vec3 Ld=LDIR(uCam); float c0=dot(rd,Ld);
        /* only the low room over the ring: whoever looks up at the stars looks through nothing */
        vec2 so=cuSD(uCam.xz), sv=vec2(dot(rd.xz,vec2(${(-FZ).toFixed(6)},${FX.toFixed(6)})),dot(rd.xz,vec2(${FX.toFixed(6)},${FZ.toFixed(6)}))); vec3 ro3=vec3(so.x,uCam.y,so.y), rd3=vec3(sv.x,rd.y,sv.y); rd3+=vec3(equal(rd3,vec3(0.0)))*1e-5; vec3 b0=(vec3(-1150.0,-300.0,420.0)-ro3)/rd3, b1=(vec3(1500.0,430.0,3500.0)-ro3)/rd3, bn3=min(b0,b1), bx3=max(b0,b1); float ta=max(max(max(bn3.x,bn3.y),bn3.z),0.0), tb=min(min(min(bx3.x,bx3.y),bx3.z),tz);
        vec2 glow=cuGlow(rd,Ld)*0.150*uCuA.y; /* no light, no dust: it is not seen, and it must not grey the black either */ float lit=smoothstep(2e-4,0.012,glow.x+glow.y);
        if(tb>ta&&uCu.x>0.0&&lit>0.0){ vec3 E=uSunCol*uIgn*min(EYE_D2/dot(uEye.xyz-uCam,uEye.xyz-uCam)*1.25,2.6); float dt=(tb-ta)/float(NS);
          float wv=1.0, wt=-1.0; if(uWhL.w>0.0){ float ws, wk=rayCap(uCam,rd,uWhA.xyz,uWhB.xyz,ws,wt); wv=mix(mix(0.06,1.0,smoothstep(0.85,2.1,wk/(uWhA.w*(1.25-0.80*ws)))),1.0,smoothstep(650.0,1500.0,wt)); } for(int i=0;i<NS;i++){ float t=ta+dt*(float(i)+bn); vec3 p=uCam+rd*t; vec2 sd=so+sv*t; vec4 g=cuG(sd); float h=p.y-g.x; if(h<-8.0||h>520.0) continue; vec3 bd=cuBody(sd); float H=bd.x*uCuA.w; if(h>H*2.05||bd.y*lit<0.01) continue;
            /* streams that run with the road and lean back as they rise; the finer the thread, the faster */
            float q=g.w+h*1.1; vec4 n=l_n3(vec3(g.z*0.0034,h*0.0040,q*0.00062-uCu.y*0.013)), n2=l_n3(vec3(g.z*0.0118+n.g*0.14,h*0.0128+n.b*0.10,q*0.0019-uCu.y*0.034)); float rag=(n.r-CNM)*1.9+(n2.r-CNM)*0.8;
            float v=h/max(H,1.0), dens=smoothstep(-6.0,10.0,h)*(1.0-smoothstep(0.15,1.55,v-rag))*exp(-v*1.1)*exp2(clamp((n.r-CNM)*5.5+(n2.r-CNM)*4.2,-3.0,1.8))*lit*bd.y*smoothstep(0.0,40.0,H)*mix(0.5,1.0,g.y)*smoothstep(3450.0,2900.0,sd.y)*smoothstep(1500.0,1100.0,sd.x);
            { /* she parts it as she goes */ vec3 wa=p-uWhA.xyz, wb=uWhB.xyz-uWhA.xyz; float wt=clamp(dot(wa,wb)/max(dot(wb,wb),1.0),0.0,1.0); dens*=smoothstep(0.75,1.5,length(wa-wb*wt)/(uWhA.w*(1.25-0.75*wt))); }
            /* and no dust between her and the lens */ if(t<wt) dens*=wv; if(dens<0.002) continue; float vis=beast(p,LCROWN(p)), lt=uCuA.x*dens*190.0; vec3 src=E*vis*mix(glow.y*uCuA.z*bd.z,0.150*uCuA.y,glow.x/(0.150*uCuA.y)*0.85)*(exp(-lt*vec3(0.75,1.10,1.75))+0.08*vec3(1.0,0.55,0.25)); src+=dCold(p,vec3(0.0))*0.045; float a=exp(-uCuA.x*dens*uCu.x*dt); L+=T*src*(1.0-a); T*=a; if(T<0.03) break; } }
        /* the world steps back a little behind the rider */ { vec3 tr=uPlayer+vec3(0.0,0.9,0.0)-uCam; float D=length(tr); if(tz>D+30.0&&D<40.0){ float qd=length(cross(tr/max(D,1e-3),rd))*D; T*=1.0-0.46*exp(-qd*qd/3.4); } }
        /* and far behind it all the same air: the hole stands a hundred thousand kilometres away */
        if(tz>5000.0){ float el=dot(rd,uEyeM[1])-dot(Ld,uEyeM[1]); float a=exp(-el*el*mix(60.0,400.0,step(0.0,el)))*smoothstep(0.55,0.95,c0)*uIgn; L+=T*vec3(0.0030,0.0017,0.0011)*a; T*=1.0-0.18*a; }
        o=vec4(max(L,0.0),clamp(T,0.0,1.0)); }`, { ...all, tDepth: { value: null } }, { name: 'deep.curtain', defines: { NS: steps } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mat = fxMaterial(ctx.U, { name: 'deep.air', blend: 'premul', depthTest: false, uniforms: { tCu: { value: this.rt.texture }, tCuZ: { value: null }, uCuR: { value: new THREE.Vector4(8, 8, 0, 0) } }, vertex: 'void main(){ gl_Position=vec4(position.xy,0.5,1.0); }',
      fragment: /* glsl */ `uniform sampler2D tCu; uniform highp sampler2D tCuZ; uniform vec4 uCuR;
      /* nearest in depth, smooth elsewhere: no halo round the rider or the whale */
      void main(){ vec2 uv=gl_FragCoord.xy/uRes, a=uv*uCuR.xy-0.5, b=floor(a), f=a-b; float z=texelFetch(tCuZ,ivec2(gl_FragCoord.xy),0).r; vec4 s=vec4(0.0); float n=0.0; for(int i=0;i<4;i++){ vec2 c=vec2(float(i&1),float(i>>1)); ivec2 q=clamp(ivec2(b+c),ivec2(0),ivec2(uCuR.xy)-1); float zz=texelFetch(tCuZ,ivec2((vec2(q)+0.5)/uCuR.xy*uRes),0).r; float w=(c.x>0.5?f.x:1.0-f.x)*(c.y>0.5?f.y:1.0-f.y)+0.004; w/=0.02+abs(zz-z)/max(min(z,zz),0.5); s+=w*texelFetch(tCu,q,0); n+=w; } s/=max(n,1e-6); if(s.a>0.9995&&s.r<1e-5) discard; gl_FragColor=vec4(max(s.rgb,0.0),clamp(1.0-s.a,0.0,1.0)); }` });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -45; this.mesh.name = 'curtain'; fx.add(this.mesh); const P = ctx.pipeline as any, mu = mat.uniforms;
    this.mesh.onBeforeRender = (r: any) => { const w = Math.max(8, Math.round(P.w * 0.5)), h = Math.max(8, Math.round(P.h * 0.5)); if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); mu.uCuR.value.set(w, h, 0, 0); } mu.tCu.value = this.rt.texture; mu.tCuZ.value = P.lin.texture; const was = r.getRenderTarget(); this.pass.set('tDepth', P.depth).render(r, this.rt); r.setRenderTarget(was); };
    await this.pass.compile(ctx.renderer).catch(() => {});
  }
  update(dt: number, t: number) { void dt; this.U.uCu.value.y = t; }
  dispose() { this.pass.dispose(); this.rt.dispose(); this.map.dispose(); }
}
