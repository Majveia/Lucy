import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial, skyDome } from '../../core/scene-kit';
import { NAVE_LIB, g1, type NU } from './light';
import { panes } from './gen/build';
import { HW, LAN, ROSE, TB, BAY, TILES, ZE, ZW, ZX0, ZX1 } from './gen/plan';

const FRAG = NAVE_LIB + /* glsl */ `
varying vec3 vW, vN; varying vec4 vT; varying vec3 vA; uniform float uLow;
void main(){ vec3 N=normalize(vN); vec3 V=uCam-vW; float dist=length(V); V/=dist; if(dot(N,V)<0.0) N=-N; vec2 m=vT.xy*vA.xy; vec4 g; vec2 uv; bool rose=vT.w>1.5; float px=dist*0.0012;
  if(rose){ vec2 q=vT.xy*2.0-1.0; float r=length(q); if(r>1.02) discard; vec2 s=n_spin(q); uv=vec2(s.x,-s.y)*0.5+0.5; float L=log2(max(px/0.0117,0.7)); g=textureLod(tRose,uv,L); m=s*12.0; } else { uv=vec2(vT.x,1.0-vT.y); g=texture(tGlass,vec3(uv,vT.z),-0.6); }
  float w=max(0.06,px*5.0); float lead=clamp((g.a-0.5)/w+0.5,0.0,1.0); vec3 c=g.rgb*g.rgb;
  vec4 a=texture(tNoise2,m*vec2(0.9,0.22)+vT.z*0.37), b=texture(tNoise2,m*3.1); float th=0.75+0.9*(a.r-0.5)+0.35*(b.r-0.5); float lum=l_luma(c)+1e-4; c=pow(max(c,1e-5),vec3(clamp(0.72+0.55*th,0.5,1.6))); /* Beer: thick glass is deeper */
  float bub=0.0; if(dist<34.0&&uLow<0.5){ vec2 q=m*26.0; vec2 id=floor(q); vec2 h=l_hash22(id); vec2 d=(fract(q)-0.25-0.5*h)*vec2(1.0,0.6); float r=length(d); float rr=0.05+0.16*h.x*h.x; bub=step(0.62,h.y)*(smoothstep(rr,rr*0.75,r)*(0.35+0.9*smoothstep(rr*0.9,rr*0.3,length(d+vec2(0.03,-0.03))))-smoothstep(rr*0.3,0.0,abs(r-rr))*0.7)*(1.0-smoothstep(14.0,34.0,dist)); }
  /* what stands behind the glass: slow cosmic weather and, exactly behind the pupil, a star */
  float sky=0.62+0.75*l_n2(vW.zy*0.012+vW.x*0.013+uTime*0.0012,1.0).r+0.25*(a.b-0.5); vec3 rd=-V; vec3 back=((rose||vT.w>0.5)&&vA.z>0.99?uRoseGlow:uGlow)*vA.z*sky; float st=max(dot(rd,normalize(uStar.xyz-uCam)),0.0); vec3 star=vA.z>0.99&&(rose||vT.w>0.5)?uKey.rgb*(pow(st,9000.0)*7.0+pow(st,900.0)*0.20+pow(st,90.0)*0.020)*n_pulse(N_ZG):vec3(0.0);
  if(uLow>0.5&&rose) c=mix(c,l_luma(c)*vec3(1.72,1.0,0.44),0.35); if(rose&&uKb.w>0.01&&vA.z>0.99) back*=mix(1.0,0.55+0.62*n_ring(length(vT.xy*2.0-1.0)),uKb.w); if(!((rose||vT.w>0.5)&&vA.z>0.99)){ float aw=smoothstep(-4.0,8.0,n_wave(vec3(vW.x*0.72,5.0,min(vW.z,8.0)))); float gr=smoothstep(0.25,0.75,a.r*0.7+b.r*0.3+0.25*(0.5-vT.y)); c=mix(mix(n_grey(c),c,0.50)*mix(0.42,0.13,gr)+vec3(0.006),c,aw); } vec3 col=c*(back*(1.0+0.5*bub)+star); float edge=smoothstep(0.02,0.40,lead); col*=0.55+0.45*edge; col=mix(vec3(0.0),col,lead);
  /* cames: rounded lead that catches the room */
  float gl=pow(max(dot(reflect(-V,N),normalize(uPlayer+vec3(0.0,1.5,0.0)-vW)),0.0),24.0); col+=uRiderLight.rgb*gl*0.02/(1.0+0.02*dot(uPlayer-vW,uPlayer-vW)); col+=vec3(0.006,0.006,0.008)*(1.0-lead);
  lucyOut(col,0.0,N,vec3(0.02),mix(0.6,0.12,lead),0.0); }`;

/** every pane of the building in one draw */
export function buildGlass(ctx: Ctx, U: NU) {
  const P: number[] = [], N: number[] = [], T: number[] = [], A: number[] = [], I: number[] = []; const quad = (o: number[], u: number[], w: number, h: number, t: [number, number, number, number, number, number], dim: number) => { const b = P.length / 3; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(o[0] + u[0] * (x - 0.5) * w, o[1] + y * h, o[2] + u[2] * (x - 0.5) * w); N.push(-u[2], 0, u[0]); T.push(t[0] + (t[2] - t[0]) * x, t[1] + (t[3] - t[1]) * y, t[4], t[5]); A.push(w / Math.abs(t[2] - t[0]), h, dim); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const p of panes()) quad(p.p, p.u, p.w, p.h, [0, 0, 1, 1, p.tile, 0], p.kind === 2 ? 0.8 : 1); const zc = (ZX0 + ZX1) / 2, XE = HW + TB * BAY; const ends: [number[], number[], number][] = [[[0, 0, ZE - 0.92], [1, 0, 0], 1], [[0, 0, ZW + 0.92], [-1, 0, 0], 0.55], [[-XE - 0.92, 0, zc], [0, 0, -1], 0.6], [[XE + 0.92, 0, zc], [0, 0, 1], 0.8]];
  for (const [o, u, d] of ends) { quad([o[0], ROSE.y - ROSE.r * 1.04, o[2]], u, 24.96, 24.96, [-0.02, -0.02, 1.02, 1.02, 0, 2], d); for (let i = 0; i < LAN.n; i++) { const q = (i - 2) * LAN.step, h = LAN.spring + LAN.rise - LAN.sill; const l = TILES + (i >> 1), a = i & 1 ? 0.5 : 0; quad([o[0] + u[0] * q, LAN.sill, o[2] + u[2] * q], u, LAN.a * 2, h, [a, 0, a + 0.5, 1, l, 1], d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 4)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, gbufferMaterial(ctx.U, { name: 'nave-glass', side: THREE.DoubleSide, uniforms: U as any, vertex: 'attribute vec4 aT; attribute vec3 aA; varying vec3 vW,vN,vA; varying vec4 vT; void main(){ vW=position; vN=normal; vT=aT; vA=aA; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }', fragment: FRAG })); m.name = 'glass'; m.frustumCulled = false; return m;
}
/** the void outside: seen once the vault opens */
export function buildSky(ctx: Ctx, U: NU) {
  return skyDome(ctx.U, /* glsl */ `uniform vec4 uKb;
  vec3 layer(vec3 d,float s,float dens){ vec3 p=d*s; vec3 i=floor(p); vec3 c=vec3(0.0); vec3 h=l_hash33(i); vec3 q=normalize(i+0.25+0.5*h)-d; float r=length(q)*s; float m=pow(h.x,30.0)*dens*2.4; float tw=0.8+0.2*sin(uTime*(1.0+3.0*h.y)+h.z*40.0); c+=mix(vec3(0.6,0.75,1.0),vec3(1.0,0.72,0.45),h.z)*m*exp(-r*r*230.0)*tw*1.8; return c; }
  vec3 sky(vec3 rd,vec2 uv){ /* the building is closed: only the great flower over the crossing lets the night in */ if(uCam.y<60.0){ if(rd.y<0.02||uKb.z<0.01) return vec3(0.0); /* a ray leaves if it passes through the shaft of air above the crossing, at whatever height: the stone itself draws the edge, not a ruler */ vec3 q=rd+vec3(1e-6), a=(vec3(-13.6,43.0,-153.1)-uCam)/q, b=(vec3(13.6,140.0,-125.9)-uCam)/q, mn=min(a,b), mx=max(a,b); if(min(min(mx.x,mx.y),mx.z)<max(max(mn.x,mn.y),max(mn.z,0.0))) return vec3(0.0); } const vec3 ax=vec3(0.555,-0.415,-0.722); float b=dot(rd,ax); float band=exp(-b*b*9.0); vec3 q=rd*0.9; float n=l_fbm3(q*0.55+0.2), n2=l_fbm3(q*1.7+0.6); float dust=smoothstep(0.42,0.66,n2*0.6+n*0.5); vec3 c=mix(vec3(0.17,0.07,0.40),vec3(0.85,0.46,0.18),smoothstep(0.42,0.72,n))*band*(0.15+n*n*3.0)*(1.0-0.92*dust*band); float w1=l_fbm3(q*0.8+vec3(n2*0.35,n*0.3,0.1)); c+=vec3(0.015,0.075,0.34)*pow(smoothstep(0.38,0.78,w1),1.6)*1.5+vec3(0.52,0.035,0.13)*pow(smoothstep(0.52,0.84,n2*0.55+w1*0.5),2.0)*1.5*(0.35+band); c+=vec3(0.95,0.70,0.42)*pow(band,6.0)*pow(max(n,0.0),3.0)*1.1*(1.0-dust); c+=layer(rd,58.0,26.0)+layer(rd.zxy,120.0,9.0)*(0.5+1.3*band)+layer(rd.yzx,210.0,3.0)*band*1.6; return c*(0.25+0.60*uKb.z); }`, U as any);
}
void g1;
