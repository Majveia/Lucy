import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { rng, TAU } from '../../core/math';
import { DEEP_GLSL, HAT, RP } from './layout';

/**
 * Abay. Its weather was simulated: a barotropic vorticity equation with alternating jets, storms and a dye that the
 * wind has carried for a few hundred turns (tools/deep/abay.cpp). At runtime the wind field keeps pulling the
 * picture along in two overlapping phases. The air is integrated along the view ray in the aerial pass, so it lies
 * correctly in front of the clouds, behind the rider and across the hidden sun.
 */
const load = async (url: string) => { const t = new THREE.Texture(); try { const r = await fetch(url); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.image = b as any; t.onUpdate = () => { b.close(); t.onUpdate = null; }; /* on the card now: give its memory back */ } catch (e) { const c = document.createElement('canvas'); c.width = c.height = 4; const g = c.getContext('2d')!; g.fillStyle = '#808000'; g.fillRect(0, 0, 4, 4); t.image = c; } t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };

/** air between ro and ro+rd*d: light it adds, share it leaves */
export const AIR_GLSL = /* glsl */ `
void air(vec3 ro, vec3 rd, float d, float jit, out vec3 L, out vec3 T){ L=vec3(0.0); T=vec3(1.0); float s=-dot(ro,rd); vec3 q=ro+rd*s; float q2=dot(q,q), R1=RP+HAT; if(q2>=R1*R1) return; float h=sqrt(R1*R1-q2), t0=max(s-h,0.0), t1=min(s+h,d); if(t1<=t0) return;
  const int N=14; float dt=(t1-t0)/float(N); vec3 Lg=dLimb(); float c=dot(rd,LDIR(ro+rd*(t0+t1)*0.5)); float pr=0.0597*(1.0+c*c), pm=mix(l_hg(c,0.55),l_hg(c,0.86),0.45); const vec3 bR=vec3(1.7,3.9,9.2)*1e-3; const float bM=7.0e-3; float t=t0+dt*jit;
  for(int i=0;i<N;i++){ vec3 p=ro+rd*t; float a=max(length(p)-RP,-4.0); float top=smoothstep(HAT,HAT*0.6,a); float r=exp(-a/8.5)*top, m=exp(-a/3.6)*top; vec3 e=(bR*r+bM*m)*dt; vec3 st=exp(-e); vec3 sun=uSunCol*dSunG(p,Lg)*uIgn; vec3 S=sun*(vec3(2.1,2.0,2.2)*1e-3*r*pr+bM*m*pm*vec3(1.0,0.94,0.86)+(vec3(1.7,2.0,2.6)*1e-3*r*0.05+bM*m*0.018)); /* amber light on blue air would be grey: only its warm half comes back */
    S+=(vec3(0.30,0.155,0.085)*exp(-max(a,0.0)/8.0)*top*3.0e-5+vec3(0.62,0.34,0.16)*2.4e-5*exp(-l_sq((a-26.0)/3.2)))*uIgn; /* its own air: a blue breath with one thread of brighter blue on top, day and night */ L+=T*S*dt; T*=st; t+=dt; } }
`;

export class Giant {
  body!: THREE.Mesh; aurora!: THREE.Mesh; readonly U: Record<string, { value: any }> = { uSpin: { value: 0 } };
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>) {}
  async build(scene: THREE.Scene, fx: THREE.Scene, ringU: Record<string, { value: any }>) {
    const { ctx, D } = this, UU = ctx.U; const [dye, vel] = await Promise.all([load(ctx.base + 'deep/abay.webp'), load(ctx.base + 'deep/abay_wind.png')]); dye.generateMipmaps = true; dye.minFilter = THREE.LinearMipmapLinearFilter; dye.anisotropy = 8; vel.generateMipmaps = false; vel.minFilter = THREE.LinearFilter; ctx.renderer.initTexture(dye); await ctx.breathe(); ctx.renderer.initTexture(vel);
    const uni = { ...D, ...this.U, tProf: ringU.tProf, tDye: { value: dye }, tWind: { value: vel } };
    const m = gbufferMaterial(UU, { name: 'deep.abay', uniforms: uni, vertex: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }', fragment: DEEP_GLSL + /* glsl */ `
      varying vec3 vP; uniform sampler2D tDye, tWind, tProf; uniform float uSpin;
      vec3 pal(float d, float z, float e, float lat){ /* lapis, slate, cream and one thread of ochre */
        vec3 c=mix(vec3(0.012,0.030,0.115),vec3(0.080,0.098,0.250),smoothstep(0.02,0.36,d)); c=mix(c,vec3(0.34,0.36,0.44),smoothstep(0.34,0.56,d)); c=mix(c,vec3(0.80,0.72,0.60),smoothstep(0.52,0.74,d)); c=mix(c,vec3(0.66,0.36,0.12),smoothstep(0.76,0.97,d)*0.80);
        c*=1.0+1.5*(z-0.5); { float l=l_luma(c); c=mix(vec3(l),c,1.12)*smoothstep(-0.06,0.40,l)*1.18; } c=mix(c,vec3(0.86,0.88,0.94),clamp(e*1.15,0.0,0.75)); float po=smoothstep(0.95,1.35,abs(lat)); return mix(c,c*vec3(0.45,0.62,0.95),po); }
      void main(){
        vec3 n=normalize(vP), V=normalize(uCam-vP); float lat=asin(clamp(n.y,-1.0,1.0)), lon=atan(n.z,n.x)+uSpin; vec2 uv=vec2(lon/L_TAU,lat/L_PI+0.5); vec2 dx=dFdx(uv), dy=dFdy(uv); dx.x-=floor(dx.x+0.5); dy.x-=floor(dy.x+0.5); float px=length(fwidth(vP));
        vec2 w=(textureLod(tWind,uv,0.0).rg-0.50196)*4.0; float cl=max(cos(lat),0.12); vec2 fl=w*vec2(1.0/(L_TAU),1.0/L_PI)*0.030;
        float ph=uTime/34.0+0.6*l_n3(n*0.7).r; float a0=fract(ph), a1=fract(ph+0.5), b=abs(2.0*a0-1.0); vec2 k0=vec2(floor(ph)*0.0,0.0); vec2 u0=uv-fl*(a0-0.5)+k0, u1=uv-fl*(a1-0.5);
        vec4 d0=textureGrad(tDye,u0,dx,dy), d1=textureGrad(tDye,u1,dx,dy); vec3 d=mix(d0.rgb,d1.rgb,b); vec2 E=vec2(1.6/4096.0,1.6/2048.0);
        float hx=mix(textureGrad(tDye,u0+vec2(E.x,0.0),dx,dy).r,textureGrad(tDye,u1+vec2(E.x,0.0),dx,dy).r,b), hy=mix(textureGrad(tDye,u0+vec2(0.0,E.y),dx,dy).r,textureGrad(tDye,u1+vec2(0.0,E.y),dx,dy).r,b);
        /* finer than the simulation: billows that lean with the wind */
        vec3 q=n*vec3(1.0,2.2,1.0); q.xz*=mat2(cos(uSpin),-sin(uSpin),sin(uSpin),cos(uSpin)); vec3 wp=vec3(d.r,d.g*1.4,d.r-d.g)*0.12; float dt=0.0; vec3 dn=vec3(0.0); 
        { float f=18.0, am=1.0; for(int i=0;i<4;i++){ float v=smoothstep(0.9,0.12,px*f/2200.0*9.0); if(v>0.01){ vec4 s=l_n3(q*f+wp*f*0.55+vec3(uTime*0.0016*float(i+1),0.0,0.0)); dt+=(s.r-0.5)*am*v; dn+=(s.gba-0.5)*am*v; } f*=3.1; am*=0.72; } }
        float bandy=smoothstep(0.0,0.25,abs(d.g-0.5)+d.b); float dd=(d.r-0.5)*1.22+0.5+dt*(0.12+0.22*bandy); 
        /* poles: a slow rose instead of the pinched map */
        float col=L_PI*0.5-abs(lat); float pol=smoothstep(0.42,0.22,col); if(pol>0.0){ float sg=sign(lat); float a=atan(n.z,n.x)*sg+uSpin*3.0; float tw=a+col*7.0-0.10*uTime*0.05; float hexa=cos(a*6.0-uTime*0.004); float rr=col*(1.0+0.05*hexa*smoothstep(0.08,0.2,col)); float pet=abs(sin(tw*(rr<0.13?4.0:6.0))); float rose=0.5+0.5*cos(rr*92.0+pet*1.9); vec4 s=l_n3(vec3(n.x,n.z,0.3*sg)*6.0+vec3(cos(tw),sin(tw),0.0)*0.2); float pv=mix(0.18,0.62,rose)*(0.55+0.8*s.r)+0.25*exp(-l_sq((rr-0.235)/0.016)); pv*=smoothstep(0.012,0.030,rr); dd=mix(dd,pv+dt*0.12,pol); d.b=mix(d.b,0.10*s.g,pol); d.g=mix(d.g,0.5,pol); }
        vec3 alb=pal(clamp(dd,0.0,1.0),d.g,d.b+0.25*max(dt,0.0)*d.b,lat);
        vec3 east=normalize(vec3(-n.z,0.0,n.x)+1e-6), north=cross(east,n); north*=north.y<0.0?-1.0:1.0; float gx=(hx-d.r)/(1.6*L_TAU*RP*cl/4096.0), gy=(hy-d.r)/(1.6*L_PI*RP/2048.0); vec3 N=normalize(n-(east*gx+north*gy)*26.0*(1.0-pol)+(dn-n*dot(dn,n))*0.10*vec3(1.0,0.6,1.0));
        vec3 Ld=LDIR(vP), Lg=dLimb(); vec3 key=uSunCol*dFall(vP); float m0=dot(n,Lg), ml=dot(N,Lg); vec3 ex=exp(-vec3(0.04,0.10,0.24)/(max(m0,0.0)+0.16*exp(-max(m0,0.0)*7.0)+0.02)); float lit=max(ml,0.0)*smoothstep(-0.04,0.05,m0);
        /* light that scattered more than once creeps past the terminator */ vec3 ms=vec3(0.95,0.42,0.12)*exp(-l_sq((m0-0.015)/0.075))*0.040+vec3(0.10,0.20,0.50)*0.05*smoothstep(-0.18,0.35,m0)*exp(-l_sq((m0+0.05)/0.10))*0.6;
        /* the rings draw their shadow */ float rs=1.0; { float t=-vP.y/max(Ld.y,0.02); if(t>0.0){ vec3 h=vP+Ld*t; float hr=length(h.xz), x=(hr-RIN)/(ROUT-RIN); if(x>0.0&&x<1.0){ float lod=clamp(log2(max(px*1.5,1.0)),0.0,6.0); float ta=textureLod(tProf,vec2(x,0.5),lod).r; rs=exp(-ta*2.6)*0.94+0.06; } } }
        vec3 L=alb*(key*ex*lit*0.048*rs+key*ms*mix(rs,1.0,0.5)*0.6)*uIgn; L+=alb*vec3(0.10,0.26,0.66)*0.030*(0.35+0.65*smoothstep(-0.6,0.5,m0))*uIgn;
        /* the night: ringlight, storms that flicker inside, the breath of the Eye */
        float ni=1.0-smoothstep(-0.14,0.06,m0); float rl=smoothstep(-0.10,0.55,n.y)*(1.0-0.55*abs(n.y)); /* the lit half of the rings hangs over the side of the day */ rl*=0.35+0.65*smoothstep(-0.9,0.35,m0); L+=alb*vec3(0.50,0.70,1.0)*0.052*rl*ni*uIgn*(0.55+0.9*smoothstep(-0.05,0.06,dot(N-n,vec3(0.0,1.0,0.0))+0.02)); L+=alb*vec3(0.30,0.22,0.60)*0.0060*ni*uIgn; 
        if(ni>0.0){ vec2 g=vec2(lon/L_TAU*42.0,lat/L_PI*18.0); vec2 c0=floor(g); vec3 fl2=vec3(0.0); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c=c0+vec2(i,j); c.x=mod(c.x,42.0); vec3 h=l_hash32(c); float wz=h.z<0.20?1.0:(h.z<0.70?smoothstep(0.505,0.575,d.g):0.0); if(wz<=0.0) continue; float per=5.0+9.0*h.x, tt=uTime/per+h.y*17.0, k=floor(tt), f=(tt-k)*per; vec3 r=l_hash33(vec3(c,k)); if(r.x>0.62) continue; float on=wz*exp(-f*5.0)*(0.55+0.45*step(0.35,fract(f*13.0+r.y)))+wz*0.7*exp(-max(f-0.32,0.0)*7.0)*step(0.32,f)*r.z; vec2 e=g-(c0+vec2(i,j)+0.2+0.6*r.yz); e.x*=cl; e.y*=1.16; float q2=dot(e,e); fl2+=vec3(0.52,0.62,1.0)*on*(exp(-q2*22.0)*0.40+exp(-q2*2.4)*0.04)*(0.4+1.4*smoothstep(0.35,0.7,l_n3(n*31.0+h).r)); fl2+=vec3(0.7,0.8,1.0)*on*exp(-q2*300.0)*0.7*smoothstep(0.45,0.7,l_n3(n*90.0+r).g); } ni*=1.0-smoothstep(0.75,1.05,abs(lat)); float cloud=0.25+1.6*smoothstep(0.25,0.8,dd+dt*0.4)*(0.6+dt); L+=fl2*max(cloud,0.05)*ni*0.62*uIgn; }
        L+=l_riderGlow(vP,N)*alb*3.0+vec3(0.45,0.62,1.0)*l_pulse(vP,150.0,14.0)*(0.05+0.5*max(dt+0.2,0.0));
        lucyOut(max(L,0.0),0.0,n,vec3(0.0),1.0,0.0); }` });
    this.body = new THREE.Mesh(new THREE.SphereGeometry(RP, 256, 160), m); this.body.name = 'abay'; this.body.frustumCulled = false; scene.add(this.body);

    // ------------------------------------------------------- aurora: curtains over both ovals
    { const NS = 720, NV = 5, R = rng(3); const pos: number[] = [], at: number[] = [], ix: number[] = []; for (const hemi of [1, -1]) for (let layer = 0; layer < 3; layer++) { const base = pos.length / 3, seed = R() * 10; for (let i = 0; i <= NS; i++) for (let v = 0; v <= NV; v++) { pos.push((i / NS) * TAU, v / NV, hemi); at.push(layer, seed); } for (let i = 0; i < NS; i++) for (let v = 0; v < NV; v++) { const a = base + i * (NV + 1) + v, b = a + NV + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(ix);
      const f = fxMaterial(UU, { name: 'deep.aurora', uniforms: uni, vertex: DEEP_GLSL + /* glsl */ `attribute vec2 aL; varying vec4 vQ; varying vec3 vW; void main(){ float a=position.x, v=position.y; float t=uTime*0.035; float f=sin(a*3.0+aL.y+t)*0.022+sin(a*8.0-t*1.7+aL.y*3.0)*0.011+sin(a*19.0+t*2.3)*0.0050+sin(a*47.0-t*3.1+aL.y)*0.0018; float c=0.285+aL.x*0.030+f*(1.0+0.3*aL.x); vec3 n=vec3(sin(c)*cos(a),cos(c)*position.z,sin(c)*sin(a)); float h=26.0+v*(150.0+90.0*sin(a*5.0+aL.y+t*2.0)*0.5); vec3 w=n*(RP+h)+vec3(0.0,position.z,0.0)*v*26.0; vW=w; vQ=vec4(a,v,aL.x,aL.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`, fragment: DEEP_GLSL + /* glsl */ `varying vec4 vQ; varying vec3 vW; void main(){ float a=vQ.x, v=vQ.y; float t=uTime; float r1=l_n2(vec2(a*2.0/L_TAU*3.0+vQ.w,t*0.004+vQ.z*0.3),0.0).r, r2=l_n2(vec2(a/L_TAU*46.0+vQ.w,t*0.012),0.0).g, r3=l_n2(vec2(a/L_TAU*190.0,t*0.03+vQ.z),0.0).r; float ray=0.25+1.5*smoothstep(0.35,0.8,r2)*(0.4+1.2*r3); float en=smoothstep(0.42,0.72,r1)*ray; float base=smoothstep(0.0,0.05,v), fall=exp(-v*(3.6-1.6*r2)); vec3 c=mix(vec3(0.10,0.95,0.62),vec3(0.34,0.24,1.0),smoothstep(0.08,0.75,v)); c+=vec3(0.9,0.2,0.5)*exp(-v*26.0)*0.35; float ni=1.0-smoothstep(-0.10,0.30,dot(normalize(vW),LDIR(vW))); float pu=1.0+3.0*l_pulse(vW,260.0,40.0); float d=distance(vW,uCam); gl_FragColor=vec4(c*en*base*fall*ni*0.115*pu*(1.0+0.5*uBeat.x)*uIgn*smoothstep(8.0,90.0,d),0.0); }` }); this.aurora = new THREE.Mesh(g, f); this.aurora.frustumCulled = false; this.aurora.renderOrder = -55; this.aurora.name = 'aurora'; fx.add(this.aurora); }
  }
  update(t: number) { this.U.uSpin.value = (t * 0.00035) % TAU; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { const d = p.length(), m = RP + 16 + r; if (d >= m) return false; const k = (m - d) / Math.max(d, 1); push.addScaledVector(p, k); return true; }
}
void HAT;
