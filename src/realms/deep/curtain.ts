import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { makeRT, Pass } from '../../core/pass';
import { DEEP_GLSL, GAZE, LOOK0, ringCoord, ringHeight, matter, RIN, ROUT } from './layout';
import { BEAST_GLSL } from './rings';

/** The air of this world. Dust that the pull of the hole lifts off the ring hangs across the way to it in two folded
 *  sheets, lit from behind: the whale swims through the first, the road plunges into the second. Both are layers of one
 *  function, D = k*P + folds(S, D), with D metres along the first look and S metres to the right of it; because the folds
 *  lean on D the sheets overturn like cloth. A thin breath of dust on this side of them makes the whale's shadow a shaft.
 *  It is marched at half resolution in its own target while the fx scene is being drawn (after the Eye, the stars and the
 *  road, whose depth it reads) and laid over them with the edges of the full picture. */
const GA = (GAZE * Math.PI) / 180, FX = Math.sin(GA), FZ = -Math.cos(GA); const WIN = [-1900, -200, 4800, 3800];
export const CURTAIN_GLSL = /* glsl */ `
uniform highp sampler2D tCuG; uniform vec4 uF0, uF1, uF2, uF3; uniform vec4 uCu, uCuA; /* strength, drift, 0, 0; density, light, haze, height */
#define CUP 1150.0
#define CNM 0.56
vec2 cuSD(vec2 p){ vec2 q=p-vec2(${LOOK0.x.toFixed(3)},${LOOK0.z.toFixed(3)}); return vec2(dot(q,vec2(${(-FZ).toFixed(6)},${FX.toFixed(6)})),dot(q,vec2(${FX.toFixed(6)},${FZ.toFixed(6)}))); }
/* height of the ring under a place and how much matter it has there */
/* The disc is a wide lamp, not a point: every grain is lit from the nearest part of the blade and of the arch, and glows most where we look past it into the light. */
float cuGlow(vec3 rd, vec3 Ld){ float c=dot(rd,Ld); vec3 q=rd-Ld*c; float x=dot(q,uEyeM[0]), y=dot(q,uEyeM[1]), X=max(abs(x)-0.44,0.0), band=X*X+y*y, r=length(vec2(x,y-0.015)), ar=l_sq(r-0.375)+l_sq(max(-y-0.02,0.0)); return smoothstep(-0.2,0.5,c)*(0.10+0.62*exp(-band*5.0)+1.0*exp(-band*70.0)+0.42*exp(-ar*70.0)); }
vec2 cuG(vec2 sd){ return textureLod(tCuG,(sd-vec2(${WIN[0].toFixed(1)},${WIN[1].toFixed(1)}))*vec2(${(1 / WIN[2]).toExponential(6)},${(1 / WIN[3]).toExponential(6)}),0.0).rg; }
/* One sheet. Its foot runs in a long bend from our right hand, past the whale, across the road and away to the left: U metres along it (0 = halfway
   between whale and road), V across it. Long swings, pleats that overturn, creases. f = true metres to the cloth, negative on our side: the distance
   is divided by its own slope, so the cloth is equally thick everywhere and glows where a pleat is seen along its edge */
float cuRaw; /* the same before the division: how far one may step without leaping over a pleat */
float cuSheet(vec2 sd, float h, out float u, out float un){ float T=uCu.y; vec2 o=sd-vec2(370.0,1700.0); float U=dot(o,vec2(-0.3861,0.9225)), V=dot(o,vec2(0.9225,0.3861)); float x=max(U-450.0,0.0), y=max(-500.0-U,0.0), xd=700.0+0.525*x, bu=150.0*exp(-l_sq((U+640.0)/270.0)), V0=-x*x/xd+y*y/2730.0-bu, dV=-(2.0*x*xd-0.525*x*x)/(xd*xd)-y/1365.0+bu*(U+640.0)*2.74e-5; un=U;
  float q=V*uF0.y+0.9*sin(U*0.0049)+T*0.050; u=U+uF0.x*sin(q)-0.07*h; float ud=uF0.x*uF0.y*cos(q);
  float m=0.55+0.45*sin(u*0.0031+5.0), p0=u*0.0062+T*0.055, p1=u*uF0.w+1.7-T*0.110+1.5*sin(u*0.0057), p2=u*0.0610+T*0.210+1.2*sin(u*0.0130);
  float a=uF1.x*sin(p0)+uF0.z*m*sin(p1)+uF1.y*sin(p2), da=uF1.x*0.0062*cos(p0)+uF0.z*m*cos(p1)*(uF0.w+0.00855*cos(u*0.0057))+uF1.y*cos(p2)*0.066; float f=V-V0-a; cuRaw=f; return f/max(length(vec2(dV+da,1.0-da*ud)),0.85); }
`;

export class Curtain {
  readonly U: Record<string, { value: any }> = { uCu: { value: new THREE.Vector4(1, 0, 0, 0) }, tCuG: { value: null }, uCuA: { value: new THREE.Vector4(0.054, 1.75, 1, 1) }, uF0: { value: new THREE.Vector4(60, 0.0125, 80, 0.0225) }, uF1: { value: new THREE.Vector4(110, 10, 10, 0.021) }, uF2: { value: new THREE.Vector4(1.95, 6.8, 4.5, 2.7) }, uF3: { value: new THREE.Vector4(0.97, 0.92, 1, 1) } };
  private rt!: THREE.WebGLRenderTarget; private pass!: Pass; private mesh!: THREE.Mesh; private map!: THREE.DataTexture;
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>, private W: Record<string, { value: any }>) {}
  async build(fx: THREE.Scene) {
    const { ctx, U } = this, n = 96, m = 76, d = new Uint16Array(n * m * 2), half = THREE.DataUtils.toHalfFloat; const o = { h: 0, r: 0, s: 0 };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const S = WIN[0] + ((i + 0.5) / n) * WIN[2], F = WIN[1] + ((j + 0.5) / m) * WIN[3], x = LOOK0.x - FZ * S + FX * F, z = LOOK0.z + FX * S + FZ * F; const c = ringCoord(x, z), e = Math.min(c.r - RIN, ROUT - c.r); d[(j * n + i) * 2] = half(ringHeight(x, z, o, c).h); d[(j * n + i) * 2 + 1] = half(Math.min(1, Math.max(0, e / 160 + 0.5)) * matter(c)); }
    this.map = new THREE.DataTexture(d, n, m, THREE.RGFormat, THREE.HalfFloatType); this.map.minFilter = this.map.magFilter = THREE.LinearFilter; this.map.needsUpdate = true; U.tCuG.value = this.map;
    const steps = [12, 16, 22, 26, 36][ctx.quality.level]; this.rt = makeRT(8, 8, {}); const all = { ...ctx.U, ...this.D, ...this.W, ...U } as Record<string, { value: any }>;
    this.pass = new Pass(((ctx.pipeline as any).lib as string) + DEEP_GLSL + BEAST_GLSL + CURTAIN_GLSL + /* glsl */ `
      uniform highp sampler2D tDepth; layout(location=0) out vec4 o;
      void main(){ ivec2 q=ivec2(vUv*uRes); float d=texelFetch(tDepth,q,0).r; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam); bool sky=l_isSky(d); float tz=sky?1e9:distance(l_worldFromDepth(vUv,d,uInvViewProj),uCam);
        vec3 L=vec3(0.0); float T=1.0; float bn=l_blue(gl_FragCoord.xy,uFrame).x; vec3 Ld=LDIR(uCam); float c0=dot(rd,Ld);
        /* the box that holds both sheets */
        vec2 so=cuSD(uCam.xz), sv=vec2(dot(rd.xz,vec2(${(-FZ).toFixed(6)},${FX.toFixed(6)})),dot(rd.xz,vec2(${FX.toFixed(6)},${FZ.toFixed(6)}))); vec3 ro3=vec3(so.x,uCam.y,so.y), rd3=vec3(sv.x,rd.y,sv.y); rd3+=vec3(equal(rd3,vec3(0.0)))*1e-5; vec3 b0=(vec3(-1900.0,-300.0,150.0)-ro3)/rd3, b1=(vec3(2300.0,1000.0,3100.0)-ro3)/rd3, bn3=min(b0,b1), bx3=max(b0,b1); float ta=max(max(max(bn3.x,bn3.y),bn3.z),0.0), tb=min(min(min(bx3.x,bx3.y),bx3.z),tz);
        if(tb>ta&&uCu.x>0.0){ float t=ta, dt=0.0; float j=bn, glow=cuGlow(rd,Ld)*0.085*uCuA.y; vec3 E=uSunCol*uIgn*min(EYE_D2/dot(uEye.xyz-uCam,uEye.xyz-uCam)*1.25,2.6);
          for(int i=0;i<NS;i++){ vec3 p=uCam+rd*t; vec2 sd=so+sv*t; vec2 g=cuG(sd); float h=p.y-g.x; float u,un; float f=cuSheet(sd,h,u,un); float w=uF1.z+uF1.w*max(h,0.0)+70.0*exp(-max(h,0.0)/46.0);
            dt=clamp(abs(cuRaw)*0.42,0.80*w,340.0); dt=min(dt,tb-t+0.5); float tt=t+dt*j; j=bn;
            p=uCam+rd*tt; sd=so+sv*tt; h=p.y-g.x; f=cuSheet(sd,h,u,un);
            float dens=0.0, halo=0.0, above=mix(smoothstep(-170.0,230.0,h+120.0*sin(u*0.0083)),smoothstep(-4.0,52.0,h),clamp(g.y*1.6-0.2,0.0,1.0)); float e=exp(-l_sq(f/w));
            float m=smoothstep(-2100.0,-1300.0,un)*smoothstep(1750.0,900.0,un)*mix(0.45,1.0,g.y); float H=uCuA.w*mix(300.0,mix(790.0,400.0,step(0.0,un)),smoothstep(0.0,1.0,abs(un-560.0)/mix(1150.0,700.0,step(560.0,un)))); /* round the cloth hangs a wide soft glow: in it a shadow becomes a shaft */ halo=0.050*uCuA.z*m*above*(1.0-smoothstep(0.20,1.0,h/H))*exp(-max(h,0.0)/H*1.5)*exp(-abs(f)/85.0);
            if(e>0.012&&above>0.0){ /* threads that hang and drift: broad veils, then hair; the wind above bends them over */ float v=h/H, lean=u+34.0*v*v; vec4 n=l_n3(vec3(lean*0.0036,h*0.00060-uCu.y*0.0045,0.41)); vec4 n2=l_n3(vec3(lean*0.0150+n.g*0.16,h*0.0019-uCu.y*0.0090,f*0.0030+0.7)); float fil=(n.r-CNM)*uF2.y+(n2.r-CNM)*uF2.z+(n2.a-0.5)*uF2.w;
              dens=m*e*above*(1.0-smoothstep(0.10,0.95,v+(n.r-CNM)*1.2+(n2.r-CNM)*0.3))*(exp(-v*uF2.x)+0.22*exp(-max(h,0.0)/60.0))*exp2(clamp(fil,-3.0,2.0)); }
            /* what blows off the first sheet towards us: too thin to see, until a shadow falls through it */ /* she parts the cloth, and it piles up along her */ { vec3 wa=p-uWhA.xyz, wb=uWhB.xyz-uWhA.xyz; float wt=clamp(dot(wa,wb)/max(dot(wb,wb),1.0),0.0,1.0), wd=length(wa-wb*wt)/(uWhA.w*(1.25-0.75*wt)); dens*=smoothstep(0.75,1.55,wd)*(1.0+0.9*exp(-l_sq((wd-1.75)/0.45))); }
            dens+=halo; float sg=uCuA.x*dens*uCu.x;
            if(sg>1e-6){ float vis=beast(p,LCROWN(p)); /* what is left of the sheet between here and the light: thick folds are ember inside and gold along their edges */ float lt=uCuA.x*dens/max(e,0.05)*w*(0.5-0.5*clamp(f/w*0.9,-1.0,1.0))*smoothstep(0.0,120.0,h); vec3 src=E*vec3(1.0,uF3.xy)*vis*glow*(exp(-lt*vec3(0.75,1.10,1.75))+0.10*exp(-lt*0.3)*vec3(1.0,0.55,0.25)); src+=vec3(0.0011,0.0009,0.0012)*uIgn; float a=exp(-sg*dt); L+=T*src*(1.0-a); T*=a; if(T<0.02) break; }
            t+=dt; if(t>=tb) break; } }
        /* the world steps back a little behind the rider */ { vec3 tr=uPlayer+vec3(0.0,0.9,0.0)-uCam; float D=length(tr); if(tz>D+30.0&&D<40.0){ float qd=length(cross(tr/max(D,1e-3),rd))*D; T*=1.0-0.46*exp(-qd*qd/3.4); } }
        /* and far behind it all the same air: the hole stands a hundred thousand kilometres away */
        if(tz>5000.0){ float el=abs(dot(rd,uEyeM[1])-dot(Ld,uEyeM[1])); float a=exp(-el*el*90.0)*smoothstep(0.55,0.95,c0)*uIgn; L+=T*vec3(0.0070,0.0038,0.0024)*a; T*=1.0-0.20*a; }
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
