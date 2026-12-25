import * as THREE from 'three';
import type { Ctx, Gate, Realm, RealmId } from '../core/types';
import { clamp, damp, rng, smooth, TAU } from '../core/math';
import { surface } from '../core/gbuffer';
import { fxMaterial, gbufferMaterial } from '../core/scene-kit';
import { depthUniform, shareSong, T_GLSL } from './fx/glsl';
import { glowOf, floodOf } from './fx/vignettes';
import { picture, pictureGLSL, pictureUniforms } from './fx/window';

export const GATE_COLOR: Record<RealmId, THREE.ColorRepresentation> = { deep: 0x8fa8ff, nave: 0xb070ff, sea: 0x39b6ff, garden: 0x7dff9a, dunes: 0xffa23c, eye: 0xffe3b0, night: 0x9fc0ff, between: 0xffffff, test: 0xffffff };

/**
 * A door is an iris: two whorls of petals round a ring, made of the matter of the world it belongs to (in the hub: of the world it leads to).
 * Asleep it is a closed rose with the light of the other world standing behind its petals; when the rider comes they turn aside, one after
 * the other, and stand round the opening like a crown. Behind it lies the other world as it is (fx/window.ts), with its true depth.
 */
type Matter = 'glass' | 'shell' | 'leaf' | 'stone';
const MATTER: Partial<Record<RealmId, Matter>> = { nave: 'glass', sea: 'shell', garden: 'leaf', dunes: 'stone' };
const matterOf = (here: RealmId, to: RealmId): Matter => MATTER[here === 'deep' ? to : here] ?? 'glass';
/** petals per whorl, half width at the hinge, thickness, turn of the closed spiral, how far the outer whorl folds back (rad), and the inner one */
const FORM: Record<Matter, [number, number, number, number, number, number]> = { glass: [12, 0.355, 0.011, 0.80, 2.15, 1.72], shell: [11, 0.40, 0.013, 1.05, 2.30, 1.75], leaf: [13, 0.35, 0.007, 0.70, 2.42, 1.80], stone: [10, 0.40, 0.030, 0.50, 1.95, 1.60] };
/** metres a door is hung in front of the place its realm gives it: the drop of ocean in the Deep would drown its own */
const LIFT: Record<string, number> = { 'deep>sea': 25 };

// ------------------------------------------------------------------ geometry: a turned bezel and two whorls of petals
interface Buf { p: number[]; n: number[]; a: number[]; i: number[] }
/** profile points [radius, z] (closed), every face flat */
function lathe(b: Buf, mat: number, prof: [number, number][], N: number) {
  const m = prof.length; for (let i = 0; i < m; i++) { const a = prof[i], c = prof[(i + 1) % m], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1, nr = dz / l, nz = -dx / l, o = b.p.length / 3; for (let k = 0; k <= N; k++) { const t = (k / N) * TAU, C = Math.cos(t), S = Math.sin(t); for (const q of [a, c]) { b.p.push(C * q[0], S * q[0], q[1]); b.n.push(C * nr, S * nr, nz); b.a.push(0, 0, mat, 0); } if (k) { const e = o + k * 2; b.i.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); } } }
}
const band = (r0: number, r1: number, h: number, c: number): [number, number][] => [[r0, -h + c], [r0 + c, -h], [r1 - c, -h], [r1, -h + c], [r1, h - c], [r1 - c, h], [r0 + c, h], [r0, h - c]];
/** petals are flat sheets (u along, v across, side) that the vertex shader bends; aP = index, whorl, kind, chance */
function iris(count: number, hi: boolean) {
  const b: Buf = { p: [], n: [], a: [], i: [] }, NU = hi ? 22 : 9, NV = hi ? 10 : 4, R = rng(count * 13 + 1); for (const w of [0, 1]) for (let k = 0; k < count; k++) { const h = R(); for (const s of [1, -1]) { const o = b.p.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { b.p.push(i / NU, (j / NV) * 2 - 1, s); b.n.push(0, 0, 1); b.a.push(k, w, 0, h); } for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const q = o + i * (NV + 1) + j, r = q + NV + 1; if (s > 0) b.i.push(q, r, q + 1, q + 1, r, r + 1); else b.i.push(q, q + 1, r, q + 1, r + 1, r); } } }
  const N = hi ? 160 : 64; lathe(b, 1, band(0.985, 1.030, 0.052, 0.012), N); lathe(b, 2, band(1.030, 1.075, 0.036, 0.010), N); lathe(b, 1, [[1.075, -0.012], [1.084, 0], [1.075, 0.012]], N);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(b.a, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((b.p.length / 3) * 2), 2)); g.setIndex(b.i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.3); return g;
}

// ------------------------------------------------------------------ materials
/** where a petal is: u from the hinge to the tip, v across; o is how far this one has opened */
const PETAL = /* glsl */ `attribute vec4 aP; uniform vec4 uForm; uniform vec3 uFold; uniform vec4 uIris; varying vec4 vPt; varying vec3 vPv;
float petalOpen(float h, float k, float w){ float d=fract(k/uForm.x*2.0+w*0.13)*0.6+h*0.4, x=clamp(uIris.x*1.55-0.55*d,0.0,1.4); float e=min(x,1.0); return e*e*(3.0-2.0*e)+max(x-1.0,0.0)*0.5; }
vec3 petal(vec2 q, float k, float w, float h, float o){ float u=q.x, v=q.y, L=mix(1.045,0.80,w), t0=mix(0.44,mix(uFold.x,uFold.y,w)+0.10*(h-0.5),o), bend=mix(-0.52,mix(0.62,0.34,w),min(o,1.0)); float br=sin(uTime*0.62+k*0.9+w*2.0+uIris.w)*0.5+0.5; t0+=0.045*br*(1.0-o)+0.03*sin(uTime*1.1+h*30.0+k)*o*uFold.z; if(abs(bend)<0.02) bend=0.02; float t1=t0+bend*u; float r=mix(1.012,0.992,w)-L*(sin(t1)-sin(t0))/bend, z=0.030+0.020*w+L*(cos(t0)-cos(t1))/bend;
  float wc=uForm.y*(1.0-pow(u,1.65))*(1.0-0.22*w)+0.006, wo=uForm.y*0.60*(1.0-0.25*w)*pow(max(sin(3.14159*clamp(u*0.80+0.175,0.0,1.0)),0.0),0.72)+0.004; float hw=mix(wc,wo,min(o,1.0)); float a=(k+0.5*w)/uForm.x*L_TAU, ps=mix(uForm.w,0.20,min(o,1.0))*pow(u,1.35)*(w>0.5?-0.55:1.0); a+=ps; vec2 er=vec2(cos(a),sin(a)), et=vec2(-er.y,er.x); float x=v*hw; /* every blade lies a little askew over its neighbour, and is hollow like a hand */ z+=x*mix(0.20,0.05,min(o,1.0))*(w>0.5?-1.0:1.0)+(v*v-0.3)*hw*mix(0.10,0.34,min(o,1.0)); return vec3(er*r+et*x,z); }
`;
const FACE: Record<Matter, { pars: string; albedo: string; rough: string; light: string }> = {
  /* the great window, cut into blades: lead and gold between cells of deep glass that the other world shines through */
  glass: { pars: '', albedo: /* glsl */ `float ro=u*6.5, row=floor(ro), co=v*(1.6+0.7*step(0.5,fract(row*0.5)))+0.5*fract(row*0.5)*2.0, cl=floor(co); vec2 fq=vec2(fract(ro),fract(co)); vec2 ed=min(fq,1.0-fq)*vec2(L0/6.5,W0*0.55); float e0=min(ed.x,ed.y), e1=(1.0-abs(v))*W0*0.9, e2=abs(v)*W0; float hs=l_hash12(vec2(row+pk*17.0+pw*5.0,cl+3.0)); gGold=max(smoothstep(0.010+wpx,0.007,e0),max(smoothstep(0.022+wpx,0.016,e1),smoothstep(0.010+wpx,0.006,e2)*step(u,0.86))); gH=gGold*0.010; vec3 rb=vec3(0.95,0.030,0.035), am=vec3(1.0,0.36,0.045), cb=vec3(0.050,0.13,0.95), vi=vec3(0.42,0.045,0.80); gTint=hs<0.34?rb:hs<0.60?am:hs<0.84?cb:vi; gTint*=0.55+0.75*l_n2(vec2(u*0.7+pk*0.13,v*0.25+pw*0.4),clamp(log2(wpx*300.0),0.0,7.0)).r; diffuseColor.rgb=mix(gTint*0.10,vec3(0.95,0.62,0.27)*(0.45+0.4*gN),gGold);`, rough: 'metalnessFactor=gGold; roughnessFactor=mix(0.07,0.30,gGold);', light: 'thru=gTint*(1.0-gGold)*1.9;' },
  /* mother of pearl, grown in lines, thin at the lip so that light stands in it */
  shell: { pars: '', albedo: /* glsl */ `float gr=u*46.0+2.2*l_n2(vec2(v*0.22+pk*0.3,u*0.5),2.0).r*6.0, rib=v*9.0; float g0=0.5+0.5*sin(gr), g1=0.5+0.5*cos(rib*3.14159); float fade=smoothstep(0.022,0.006,wpx); gH=(g0*0.0016+g1*0.0060)*fade; float ca=abs(dot(normalize(vWNrm),normalize(uCam-vWPos))); vec3 ir=l_thinFilm(ca,330.0+230.0*gN+90.0*u+50.0*g1,1.42); gTint=mix(vec3(0.20,0.46,0.75),vec3(0.55,0.62,0.95),u); diffuseColor.rgb=mix(vec3(0.33,0.37,0.44),ir*0.75+0.10,0.62)*(0.62+0.38*g1)*(0.75+0.25*g0); gGold=smoothstep(0.018+wpx,0.012,(1.0-abs(v))*W0*0.9); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.95,0.72,0.42),gGold*0.8);`, rough: 'metalnessFactor=0.35+0.5*gGold; roughnessFactor=0.16+0.16*gN;', light: 'thru=gTint*(0.35+1.5*pow(abs(v),3.0)+0.8*u)*0.62;' },
  /* a leaf, gilded along its veins: green where the sun goes through, gold where it is caught */
  leaf: { pars: '', albedo: /* glsl */ `float av=abs(v), sv=u*8.5-av*(1.7+0.8*u), fv=abs(fract(sv)-0.5), wv=wpx/0.12; float mid=smoothstep(0.013+wpx,0.007,av*W0*0.8), side1=smoothstep(0.075+wv,0.035,fv)*smoothstep(1.0,0.55,av), cell=l_n2(vec2(u*1.9+pk*0.2,v*0.9+pw*0.3),clamp(log2(wpx*900.0),0.0,8.0)).b; gGold=max(max(mid,side1*0.85),smoothstep(0.020+wpx,0.012,(1.0-av)*W0*0.9)); gGold=max(gGold,smoothstep(0.60,0.80,gN+0.35*(u-0.5))*0.85); gH=(mid+side1)*0.007+fv*0.012+cell*0.003; gTint=mix(vec3(0.40,0.55,0.045),vec3(0.95,0.62,0.10),clamp(u*0.55+gN*0.5,0.0,1.0))*(0.70+0.5*cell); diffuseColor.rgb=mix(vec3(0.075,0.105,0.022)*(0.6+0.8*cell),vec3(1.0,0.66,0.26)*(0.55+0.4*gN),gGold);`, rough: 'metalnessFactor=gGold; roughnessFactor=mix(0.62,0.32,gGold);', light: 'thru=gTint*(1.0-0.72*gGold)*1.5; { float sb=max(-dot(Ng,uSunDir)*sign(dot(Ng,V)),0.0); totalEmissiveRadiance+=gTint*uSunCol*sb*0.075*(1.0-gGold); }' },
  /* a slab of the old stone, carved with the rings of the drum, gold left in the cuts, sand in the corners */
  stone: { pars: '', albedo: /* glsl */ `float rr=length(vec2(u*L0-0.16,v*W0*0.75)), rg=rr*13.0, fr=abs(fract(rg)-0.5), wv=wpx*13.0; float cut=smoothstep(0.13+wv,0.05,fr)*step(0.6,rg)*step(rg,8.6), rim=smoothstep(0.05+wpx,0.035,abs((1.0-abs(v))*W0*0.8-0.045)); float crack=smoothstep(0.045+wv*0.2,0.0,abs(l_n2(vec2(u*0.33+pk*0.37,v*0.16+pw*0.21),clamp(log2(wpx*400.0),0.0,6.0)).r-0.5))*smoothstep(0.45,0.7,gN); float str=l_n2(vec2(u*0.08+pk*0.21,u*2.1+v*0.12),clamp(log2(wpx*900.0),0.0,7.0)).r; gGold=max(cut*smoothstep(0.38,0.50,fract(pk*0.618)+0.25*gN-0.1),rim*smoothstep(0.30,0.46,gN)); gH=-(cut*0.014+rim*0.008+crack*0.012)+gN*0.006; gTint=vec3(1.0,0.46,0.12); vec3 st=mix(vec3(0.46,0.285,0.155),vec3(0.63,0.43,0.26),str)*(0.72+0.5*gN); st*=1.0-0.62*max(cut,max(rim*0.7,crack)); diffuseColor.rgb=mix(st,vec3(1.0,0.64,0.25)*0.8,gGold);`, rough: 'metalnessFactor=gGold; roughnessFactor=mix(0.88,0.30,gGold);', light: 'thru=gTint*(0.05+1.5*max(gGold,crackL(u,v)*0.0)); ' },
};
function petalMaterial(ctx: Ctx, matter: Matter, U: Record<string, { value: any }>) {
  const F = FACE[matter], m = new THREE.MeshPhysicalMaterial({ name: 'gatePetals.' + matter, color: 0xffffff, roughness: 0.3, metalness: 0, side: THREE.DoubleSide });
  const move = /* glsl */ `float o1=petalOpen(aP.w,aP.x,aP.y);`;
  const place = /* glsl */ `if(aP.z<0.5){ float o1=petalOpen(aP.w,aP.x,aP.y), u=position.x, v=position.y; vec3 p0=petal(vec2(u,v),aP.x,aP.y,aP.w,o1); float tk=uForm.z*(1.0-0.75*pow(abs(v),6.0))*(1.0-0.7*pow(u,8.0)); transformed=p0+pn*position.z*tk; vPt=vec4(u,v,aP.x,aP.y+0.25*position.z); vPv=vec3(0.0,o1,aP.w); } else { transformed=position; vPt=vec4(0.0); vPv=vec3(aP.z,0.0,0.0); }`;
  const nrm = /* glsl */ `vec3 pn=normal; if(aP.z<0.5){ float o1=petalOpen(aP.w,aP.x,aP.y); vec2 q=position.xy; float e=0.02; vec3 a=petal(q+vec2(e,0.0),aP.x,aP.y,aP.w,o1)-petal(q-vec2(e,0.0),aP.x,aP.y,aP.w,o1), b=petal(vec2(q.x,q.y+e*3.0),aP.x,aP.y,aP.w,o1)-petal(vec2(q.x,q.y-e*3.0),aP.x,aP.y,aP.w,o1); pn=cross(b,a); pn*=pn.z<0.0&&o1<0.02?-1.0:1.0; pn=normalize(pn+vec3(0.0,0.0,1e-6)); objectNormal=pn*position.z; }`; void move;
  surface(m, ctx.U, {
    key: 'gatePetals.' + matter, uniforms: U, vertexPars: PETAL, vertexNormal: nrm, vertexTransform: place,
    fragmentPars: /* glsl */ `#include <lucy_brdf>\n${T_GLSL}varying vec4 vPt; varying vec3 vPv; uniform vec3 uSx,uSy,uNz,uGlow; uniform vec4 uAt,uForm,uIris; uniform vec3 uState; float gGold,gH,gN; vec3 gTint; float crackL(float a,float b){ return 0.0; }
    vec3 l_bump(vec3 n, vec3 P, float h, float k){ vec3 dx=dFdx(P), dy=dFdy(P), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g*k); }`,
    albedo: /* glsl */ `gGold=0.0; gH=0.0; gN=0.5; gTint=vec3(0.0); if(vPv.x<0.5){ float u=vPt.x, v=vPt.y, pk=vPt.z, pw=step(0.5,vPt.w), L0=mix(1.045,0.80,pw), W0=uForm.y; float wpx=1.0/max(t_ppm(length(vWPos-uCam))*uAt.w,1e-3); gN=l_n2(vec2(u*0.55+pk*0.171,v*0.21+pw*0.37),clamp(log2(wpx*560.0),0.0,8.0)).r; ${F.albedo} }
      else { float a=atan(dot(vWPos-uAt.xyz,uSy),dot(vWPos-uAt.xyz,uSx)); gN=l_n2(vec2(a*0.9,dot(vWPos-uAt.xyz,uNz)/uAt.w*2.0),1.0).r; gGold=vPv.x<1.5?1.0:0.0; float nt=abs(fract(a/L_TAU*uForm.x*4.0)-0.5); gH=vPv.x>1.5?smoothstep(0.10,0.04,nt)*0.006:0.0; diffuseColor.rgb=vPv.x<1.5?vec3(1.0,0.66,0.29)*(0.42+0.40*gN):${matter === 'stone' ? 'vec3(0.40,0.25,0.14)' : matter === 'shell' ? 'vec3(0.17,0.20,0.26)' : 'vec3(0.022,0.018,0.018)'}*(0.6+0.8*gN); }`,
    roughMetal: `if(vPv.x<0.5){ ${F.rough} } else { metalnessFactor=gGold; roughnessFactor=mix(${matter === 'stone' ? '0.85' : '0.18'},0.24+0.2*gN,gGold); }`,
    normal: 'normal=l_bump(normal,-vViewPosition,gH*uAt.w,1.0);',
    emissive: /* glsl */ `{ vec3 V=normalize(uCam-vWPos), Ng=normalize(vWNrm), q=(vWPos-uAt.xyz)/uAt.w; float hz=dot(q,uNz), rl=length(q-uNz*hz); vec3 sd; float sn; float sg=t_song(vWPos,sd,sn); float op=uState.x; vec3 thru=vec3(0.0);
      if(vPv.x<0.5){ float u=vPt.x, v=vPt.y, o=min(vPv.y,1.0); ${F.light} /* asleep: a lantern; the light of the other world stands behind the petals and breathes. awake: it grazes their inner side */
        float br=0.60+0.40*sin(uTime*0.62+uState.z*9.0), lamp=mix(0.10+0.90*smoothstep(1.02,0.10,rl),0.55*exp(-1.15*max(rl-0.8,0.0)-0.9*max(hz,0.0)),o); vec3 L=normalize(-(q-uNz*hz)*0.9-uNz*(hz-0.15)); float gr=max(dot(Ng*sign(dot(Ng,V)),L),0.0)/(1.0+3.0*hz*hz+rl*rl*0.6);
        vec3 G=uGlow*(op*(0.75+0.25*br)+0.05*br); totalEmissiveRadiance+=G*thru*lamp*(1.0+3.0*sg)*1.25+(diffuseColor.rgb+0.02)*G*gr*1.25*o+mix(vec3(1.0,0.60,0.24),uGlow,0.3)*gGold*(0.012+0.9*sg); }
      else { vec3 inw=-normalize(q-uNz*hz+1e-4); float fc=max(dot(Ng,normalize(inw+uNz*sign(dot(V,uNz))*0.5)),0.0); totalEmissiveRadiance+=mix(vec3(0.05),vec3(1.0,0.66,0.29),gGold)*uGlow*op*fc*0.55+vec3(1.0,0.62,0.26)*gGold*(uState.y*0.02+1.2*sg); } }`,
  });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.onBeforeCompile = (s: any) => { Object.assign(s.uniforms, ctx.U, U); s.vertexShader = s.vertexShader.replace('void main() {', `#include <lucy_lib>\n${PETAL}\nvoid main() {`).replace('#include <begin_vertex>', `vec3 transformed=position; if(aP.z<0.5) transformed=petal(position.xy,aP.x,aP.y,aP.w,petalOpen(aP.w,aP.x,aP.y)); vPt=vec4(0.0); vPv=vec3(0.0);`); }; depth.customProgramCacheKey = () => 'gatePetalsDepth.' + matter;
  return { m, depth };
}

/** waves on the skin: where the song crosses it, and where the rider comes near. xy = slope, z = height */
const SKIN = /* glsl */ `
vec3 skin(vec3 w, vec3 C, vec3 nz, float R){ vec3 s=vec3(0.0); for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; if(uPulse[i].w<0.0||a<0.0||a>6.0) continue; float h=dot(uPulse[i].xyz-C,nz); vec3 e=w-uPulse[i].xyz-(-h)*nz; e=w-(uPulse[i].xyz-nz*h); float r=length(e), l=length(vec2(r,h)); float x=a-l/T_SONG; if(x<0.0) continue; float k=exp(-x*2.1)*sin(x*17.0)*0.9; s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k; s.z+=exp(-x*5.0)*(1.0+0.5*sin(x*17.0)); }
  { vec3 e=w-uPlayer-vec3(0.0,0.9,0.0); float h=dot(e,nz); e-=nz*h; float r=length(e)/R, k=exp(-abs(h)/(R*0.9+3.0))*exp(-r*2.6); s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k*sin(r*26.0-uTime*9.0)*0.55; s.z+=k*0.10; } return s; }
`;
const WIN_V = `varying vec3 vW; varying vec2 vP; void main(){ vP=position.xy; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
function windowMaterial(ctx: Ctx, to: RealmId, U: Record<string, { value: any }>) {
  return gbufferMaterial(ctx.U, { name: 'gateWindow', side: THREE.DoubleSide, uniforms: { ...U, ...pictureUniforms(picture(ctx, to), 'A') }, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL}
    uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt,uIris; uniform float uGo; varying vec3 vW; varying vec2 vP; ${SKIN} ${pictureGLSL('A')}
    void main(){ vec2 p=vP; float R=uAt.w; vec3 C=uAt.xyz, e=vW-uCam; float dist=length(e); vec3 rd=e/dist; if(uGo!=0.0){ /* crossed: the picture stays where the door was, the pane flies on in front of the rider */ float t=dot(C-uCam,uNz)/dot(rd,uNz); vec3 q=t>0.0?uCam+rd*t:uCam; p=vec2(dot(q-C,uSx),dot(q-C,uSy))/R; if(t>0.0){ if(length(p)>1.0) discard; } else p*=0.9/max(length(p),0.9); } float r=length(p); if(r>1.0) discard; float side=dot(rd,uNz)<0.0?1.0:-1.0; vec3 X=uSx*side, Z=uNz*side; vec3 d=vec3(dot(rd,X),dot(rd,uSy),dot(rd,Z)); vec2 o=vec2(p.x*side,p.y);
      /* from afar the lens gathers the view, within a few radii it is true parallax */
      vec3 cc=C-uCam; float D=length(cc)/R; cc/=max(length(cc),1e-3); vec3 c=vec3(dot(cc,X),dot(cc,uSy),dot(cc,Z)); float far=smoothstep(2.5,12.0,D); float W=sqrt(1.0+l_sq(0.30*D)*smoothstep(1.5,5.0,D)); vec3 k=normalize(mix(c,vec3(0.0,0.0,-1.0),0.85*far)); d=normalize(k+(d-c)*W); d.z=min(d.z,-0.02);
      /* the light bends at the rim, and bends the more the nearer he comes: the ring draws the picture out like glass */
      vec3 s=skin(vW,C,uNz,R); vec2 sl=vec2(s.x*side,s.y); float rim=smoothstep(0.55,1.0,r), pull=smoothstep(3.2,0.4,D); vec2 lens=-o*pow(rim,3.0)*(0.16+0.55*pull); d=normalize(d+vec3(sl*0.085-lens,0.0)); float px=1.0/(t_ppm(dist)*R)*max(W/max(D,1.0),0.25); px=max(px,2.0*uCamNF.z/uRes.y*W);
      float open=uState.x, wake=smoothstep(0.0,0.05,open), K=uPicA.w; float lod=clamp(log2(max(px*430.0,1.0)),0.0,6.0); vec3 col=vec3(0.002,0.0018,0.0025); if(wake>0.0){ vec2 sh=(l_n2(d.xy*0.9+uTime*0.010,0.0).rg-0.5)*0.004; vec3 at=vec3(o*K,0.0)+vec3(sl*0.02,0.0); vec3 dd=normalize(d+vec3(sh,0.0)); vec3 w0=lookA(at,dd,lod); /* a breath of dispersion where it is bent most */ vec3 w1=lookA(at,normalize(dd+vec3(-lens*0.10,0.0)),lod+0.5); w0.r=mix(w0.r,w1.r,rim); w0+=uGlow*0.10*(1.0-uPicA.z); col=mix(col,min(w0,vec3(40.0))*mix(1.0,1.35,pull)*uState.y,wake); }
      float ca=abs(dot(rd,uNz)), F=0.04+0.96*pow(1.0-ca,5.0);
      vec3 film=l_thinFilm(ca,260.0+190.0*l_n2(p*0.23+uTime*0.006,0.0).r+240.0*rim+40.0*s.z,1.34); col+=film*(0.0015+0.030*pow(rim,5.0)+0.08*F*rim)*(0.35+0.65*open)*(0.25+l_max3(uGlow)*0.5); col+=(mix(vec3(1.0),uGlow,0.4)*0.6+film*0.5)*(s.z*0.10+l_sq(max(s.x*0.5+s.y,0.0))*0.55)*(0.35+0.65*open); col*=1.0-0.75*smoothstep(0.90,1.0,r);
      lucyOut(col,0.0,uNz*side,vec3(0.0),1.0,0.0);
      /* what is seen moves as if it stood far behind the door */ vec3 far3=vW+rd*R*9.0/max(W,1.0); vec4 a=uPrevViewProj*vec4(vW,1.0), b=uPrevViewProj*vec4(far3,1.0); if(b.w>0.0&&a.w>0.0) gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }` });
}
/** a hairline of light round the bezel: what is left of a door a mile away */
function hairMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateHair', uniforms: U, vertex: `${T_GLSL} uniform vec3 uGlow,uState; uniform vec4 uAt; uniform float uLock; attribute float aS; varying vec3 vC; varying vec2 vD;
    void main(){ float a=position.x, o=1.018; vec4 w=modelMatrix*vec4(cos(a)*o,sin(a)*o,0.0,1.0), w2=modelMatrix*vec4(cos(a+0.02)*o,sin(a+0.02)*o,0.0,1.0); vec4 q=uViewProjJ*w, r=uViewProjJ*w2; float d=distance(uCam,w.xyz)/uAt.w; float px=0.0042*uAt.w*t_ppm(q.w), hw=t_half(px)*smoothstep(0.1,0.6,q.w); vD=vec2(aS*hw,px); float u=a/L_TAU; float draw=smoothstep(uState.x+0.02,uState.x-0.02,abs(fract(u-0.25+0.5)-0.5)*2.0); float lk=uTime-uLock; float fl=lk>=0.0?exp(-lk*2.2):0.0; float b=0.62+0.30*sin(a+0.8+uTime*0.10)+0.12*sin(a*3.0-uTime*0.21); vec3 sd; float sn; float sg=t_song(w.xyz,sd,sn); vC=mix(vec3(1.0,0.66,0.32),uGlow/max(l_max3(uGlow),1e-3),0.22)*(b*mix(0.35,2.6,smoothstep(8.0,40.0,d))+4.0*fl+3.0*sg)*draw*smoothstep(400.0,120.0,d); q.z+=0.0; gl_Position=t_push(q,r,aS*hw); }`, fragment: `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }` });
}
/** only the skin, for doors whose realm draws the rest */
function skinMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateSkin', uniforms: U, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    void main(){ float r=length(vP); if(r>1.0) discard; vec3 e=vW-uCam; float dist=length(e); float ca=abs(dot(e/dist,uNz)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float near=smoothstep(14.0,2.0,dist/uAt.w); vec3 film=l_thinFilm(ca,250.0+230.0*l_n2(vP*0.21+uTime*0.008,0.0).r+60.0*s.z,1.34); float rim=smoothstep(0.80,0.99,r)*smoothstep(1.0,0.985,r); float li=l_sq(max(s.x*0.45+s.y,0.0))*0.9+s.z*0.10; vec3 c=film*(0.010+0.05*rim+0.05*pow(1.0-ca,3.0))*near+(film+uGlow*0.5)*li*0.55; gl_FragColor=vec4(c*uState.x,0.0); }` });
}

/** The last door stands inside the hole, where there is nothing but black: a pupil. Only the rider can stand before it, the plane of the disc must not cut it. */
function pupilMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gatePupil', depthTest: false, uniforms: { ...U, tLinC: depthUniform(ctx) }, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform sampler2D tLinC; uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    float rl(float x, float px, float w){ float s=max(px*0.8,w); return exp(-l_sq(x/s))*min(1.0,w/(px*0.8)+0.22); }
    void main(){ float r=length(vP); if(r>1.0) discard; float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; if(z<60.0){ vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; if(distance(w,uPlayer+vec3(0.0,0.9,0.0))<2.4) discard; }
      vec3 e=vW-uCam; float dist=length(e), near=smoothstep(10.0,4.0,dist/uAt.w), px=1.0/(t_ppm(dist)*uAt.w*max(abs(dot(e/dist,uNz)),0.2)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float q=r+0.010*dot(s.xy,vP/max(r,1e-3)), a=atan(vP.y,vP.x)/L_TAU;
      float lod=max(0.0,log2(max(1.0,1024.0*5.0*px/(L_TAU*max(q,0.05))))-0.7); float f1=l_n2(vec2(a*5.0+0.03*sin(q*9.0),q*0.22+uTime*0.004),lod).g, f2=l_n2(vec2(a*9.0+0.31,q*0.13-uTime*0.003),lod+0.85).g; float body=smoothstep(0.30,0.44,q)*smoothstep(0.97,0.70,q); float iris=(pow(f1,3.0)*1.5+pow(f2,4.0)*1.2)*body*(0.35+0.65*smoothstep(0.75,0.40,q)); float beat=1.0+0.35*uBeat.x;
      float lines=rl(q-0.985,px,0.0022)*3.4+rl(q-0.955,px,0.0010)*1.3+rl(q-0.70+0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.70-0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.335,px,0.0016)*2.4*beat; vec3 g=mix(vec3(1.0,0.50,0.14),vec3(1.0,0.80,0.52),smoothstep(0.75,0.35,q)); gl_FragColor=vec4(g*(lines+iris*1.7*beat+s.z*0.5*body)*near*uState.x,0.0); }` });
}

// ------------------------------------------------------------------ the doors
interface Item { g: Gate; at: THREE.Vector3; root: THREE.Object3D; ring: THREE.Mesh | null; win: THREE.Mesh | null; hair: THREE.Mesh | null; side: number; open: number; was: boolean; /** the iris: how far, how fast, whether it stands open */ o: number; ov: number; lock: boolean; U: Record<string, { value: any }>; seed: number; hi: THREE.BufferGeometry | null; lo: THREE.BufferGeometry | null }
const d = new THREE.Vector3(), m4 = new THREE.Matrix4();

/** Doors. The realm says where; this hangs the iris in the air, opens it before the rider and carries him through. */
export class Gates {
  private items: Item[] = []; private realm: Realm | null = null; private armed = 0; private near: string | null = null; private geo: THREE.BufferGeometry[] = []; private mats: THREE.Material[] = [];
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.armed = 1.5; if (!r.gates.length) return; const { ctx } = this, needRing = r.gates.some(g => g.style !== 'bare'), lv = ctx.quality.level; const disc = new THREE.CircleGeometry(1, 96); this.geo.push(disc); const irises = new Map<number, [THREE.BufferGeometry, THREE.BufferGeometry]>();
    const hair = new THREE.BufferGeometry(); if (needRing) { const p: number[] = [], s: number[] = [], ix: number[] = [], n = 160; for (let i = 0; i <= n; i++) { for (const k of [-1, 1]) { p.push((i / n) * TAU, 0, 0); s.push(k); } if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } hair.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); hair.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1)); hair.setIndex(ix); this.geo.push(hair); }
    r.gates.forEach((g, gi) => {
      const at = g.position.clone().addScaledVector(d.copy(g.normal).normalize(), LIFT[r.id + '>' + g.to] ?? 0);
      const root = new THREE.Object3D(); root.position.copy(at); root.scale.setScalar(g.radius); d.copy(g.normal).normalize(); m4.lookAt(d, _o, Math.abs(d.y) > 0.98 ? _x : _y); root.quaternion.setFromRotationMatrix(m4); root.updateMatrixWorld(true); root.matrixAutoUpdate = false; const R = rng(gi * 77 + 5); const open = g.open ? g.open() : true; const bare = g.style === 'bare', matter = matterOf(r.id, g.to), F = FORM[matter];
      const sx = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 0).normalize(), sy = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 1).normalize();
      const U = { uGlow: { value: glowOf(g.to) }, uAt: { value: new THREE.Vector4(at.x, at.y, at.z, g.radius) }, uNz: { value: d.clone() }, uSx: { value: sx }, uSy: { value: sy }, uLock: { value: -100 }, uState: { value: new THREE.Vector3(open ? 1 : 0, 0, R()) }, uGo: { value: 0 }, uForm: { value: new THREE.Vector4(F[0], F[1], F[2], F[3]) }, uFold: { value: new THREE.Vector3(F[4] - (r.id === 'deep' ? 0.30 : 0), F[5] - (r.id === 'deep' ? 0.16 : 0), matter === 'leaf' ? 1.6 : matter === 'stone' ? 0 : 0.5) }, uIris: { value: new THREE.Vector4(0, 0, 0, R() * 10) } };
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, order: number, name: string) => { const o = new THREE.Mesh(geo, m); o.matrixAutoUpdate = false; o.matrix.copy(root.matrixWorld); o.matrixWorld.copy(root.matrixWorld); o.name = name; o.renderOrder = order; to.add(o); this.mats.push(m); return o; };
      let ring: THREE.Mesh | null = null, win: THREE.Mesh, hl: THREE.Mesh | null = null, hi: THREE.BufferGeometry | null = null, lo: THREE.BufferGeometry | null = null; if (bare) win = add(disc, g.to === 'eye' ? pupilMaterial(ctx, U) : skinMaterial(ctx, U), r.fx, 6, 'gateSkin'); else { let G = irises.get(F[0]); if (!G) { G = [iris(F[0], lv >= 1), iris(F[0], false)]; irises.set(F[0], G); this.geo.push(...G); } [hi, lo] = G; const pm = petalMaterial(ctx, matter, U); ring = add(lo, pm.m, r.scene, 2, 'gatePetals'); ring.customDepthMaterial = pm.depth; ring.castShadow = ring.receiveShadow = true; ring.frustumCulled = false; this.mats.push(pm.depth); win = add(disc, windowMaterial(ctx, g.to, U), r.scene, 4, 'gateWindow'); hl = add(hair, hairMaterial(ctx, U), r.fx, 7, 'gateHair'); hl.frustumCulled = false; }
      this.items.push({ g, at, root, ring, win, hair: hl, side: 0, open: open ? 1 : 0, was: open, o: 0, ov: 0, lock: false, U, seed: R() * 10, hi, lo });
    });
  }
  detach() { this.back(); for (const i of this.items) for (const o of [i.ring, i.win, i.hair]) o?.parent?.remove(o); for (const g of this.geo) g.dispose(); for (const m of this.mats) m.dispose(); this.geo.length = this.mats.length = this.items.length = 0; this.realm = null; this.near = null; }

  /** the iris: ajar in its sleep, wide open when he comes, and one breath wider while he goes through */
  private turn(it: Item, dt: number, dist: number, speed: number) {
    const R = it.g.radius, reach = Math.max(6.5 * R, speed * 1.7), awake = it.open > 0.35 && dist < reach * (it.lock ? 1.4 : 1), want = awake ? 1 + 0.16 * smooth(1.6 * R, 0.3 * R, dist) : it.open > 0.35 ? 0.035 : 0, w = awake ? 3.4 : 1.7, z = awake ? 0.72 : 1; const n = Math.max(1, Math.ceil(dt * 60)), h = dt / n; for (let i = 0; i < n; i++) { it.ov += ((want - it.o) * w * w - 2 * z * w * it.ov) * h; it.o += it.ov * h; }
    (it.U.uIris.value as THREE.Vector4).x = clamp(it.o, 0, 1.25); if (awake && !it.lock) { it.lock = true; if (dt > 0) this.landed(it, false, dist); it.U.uLock.value = -100; } else if (awake && it.o > 0.93 && it.U.uLock.value < 0) { it.U.uLock.value = this.ctx.U.uTime.value; if (dt > 0) this.landed(it, true, dist); } else if (!awake && dist > reach * 1.4) it.lock = false;
  }
  private landed(it: Item, last: boolean, dist: number) { const { ctx } = this, v = clamp(1.2 - dist / (it.g.radius * 14)); if (v <= 0) return; ctx.audio.play(last ? 'bell' : 'impact', { gain: last ? 0.40 * v : 0.12 * v, rate: last ? 0.75 : 1.4, pos: it.at }); ctx.rig.kick(last ? 0.07 * v : 0.03 * v); if (last) ctx.input.rumble(0.25 * v, 0.2 * v, 90); }

  update(dt: number) {
    if (!this.realm) return; this.armed -= dt; const { ctx } = this, p = ctx.player, cam = ctx.camera.position; let near: string | null = null;
    for (const it of this.items) {
      const g = it.g, at = it.at, R = g.radius, open = g.open ? g.open() : true; if (open !== it.was) { it.was = open; if (open && dt > 0) { const D = cam.distanceTo(at); if (D < R * 60) { ctx.audio.play('choirSwell', { gain: 0.5, pos: at }); ctx.rig.kick(0.12 * clamp(1.4 - D / (R * 30))); } } }
      it.open = clamp(it.open + (dt * (open ? 1 : -1)) / 2.4); const st = it.U.uState.value as THREE.Vector3; st.x = it.open * it.open * (3 - 2 * it.open); d.copy(p.pos).sub(at); const s = d.dot(g.normal), lateral = Math.sqrt(Math.max(d.lengthSq() - s * s, 0)), dist = d.length();
      if (it.ring) { const D = cam.distanceTo(at) / R; this.turn(it, dt, dist, p.speed); st.y += ((it.open > 0.35 ? smooth(14, 5, dist / R) * 0.55 + 0.45 : 0) - st.y) * (dt > 0 ? damp(dt, 0.35) : 0); const G = D < 20 ? it.hi! : it.lo!; if (it.ring.geometry !== G) it.ring.geometry = G; const vis = D < 260; it.ring.visible = it.win!.visible = it.hair!.visible = vis; it.ring.castShadow = D < 30; }
      else it.win!.visible = st.x > 0.004 && cam.distanceTo(at) < R * (g.to === 'eye' ? 10 : 40);
      if (!open) { it.side = 0; continue; }
      if (dist < R * 9) { near = g.to; if (this.near !== g.to) { ctx.events.emit('gateNear', { to: g.to }); ctx.preload(g.to).catch(() => {}); } }
      // a gentle pull into the centre of the door
      if (dist < R * 3.2 && lateral > 0.5 && p.speed > 4) { const pull = (1 - dist / (R * 3.2)) * 26 * dt; d.addScaledVector(g.normal, -s).normalize(); p.vel.addScaledVector(d, -pull); }
      const crossed = it.side !== 0 && Math.sign(s) !== it.side && lateral < R * 1.02; it.side = Math.sign(s); if (crossed && this.armed <= 0) { this.armed = 4; this.back(); if (it.ring && !ctx.pipeline.transition.uTrans.value.y) this.through = { it, dir: it.side, hid: null, t: 0 }; ctx.travel(g.to, { color: floodOf(g.to) }).catch(e => console.error(e)); }
    }
    this.near = near; const q = this.through; if (q) { q.t += dt; if (q.t > 0.8 && !ctx.pipeline.transition.uTrans.value.y) this.back(); else this.pass(q); }
  }
  private through: Through | null = null;
  /** no journey began, or this world is left: whatever the passage hid is shown again and the pane hangs in its door */
  private back() { const q = this.through; this.through = null; if (!q) return; if (q.hid) for (const [o, v] of q.hid) o.visible = v; const w = q.it.win!; q.it.U.uGo.value = 0; w.matrix.copy(q.it.root.matrixWorld); w.matrixWorld.copy(w.matrix); w.frustumCulled = true; if (q.it.ring) q.it.ring.visible = true; }
  /** after the crossing the other world stays in front of the eye until the light has covered everything */
  private pass(t: Through) {
    const { it, dir } = t, { ctx } = this, w = it.win!, U = it.U, n = U.uNz.value as THREE.Vector3, cam = ctx.camera.position, along = d.copy(cam).sub(it.at).dot(n) * dir, ahead = d.copy(ctx.player.pos).sub(it.at).dot(n) * dir + 5, D = Math.max(ahead - along, 2.5), k = D * 2.8; U.uGo.value = dir;
    m4.makeBasis(d.copy(U.uSx.value).multiplyScalar(k), t0.copy(U.uSy.value).multiplyScalar(k), t1.copy(n).multiplyScalar(k)).setPosition(t2.copy(cam).addScaledVector(n, dir * D)); w.matrix.copy(m4); w.matrixWorld.copy(m4); w.frustumCulled = false; w.visible = true;
    if (along > -0.4 || it.g.radius > 12) { const r = this.realm!, keep = new Set<THREE.Object3D>([ctx.rider.object, ctx.rider.fx, w]); if (it.ring) keep.add(it.ring); if (!t.hid) { t.hid = []; for (const o of [...r.scene.children, ...r.fx.children]) { if (keep.has(o) || MINE.test(o.name)) continue; let lamp = false; o.traverse(c => { if ((c as any).isLight) lamp = true; }); if (!lamp) t.hid.push([o, o.visible]); } } for (const h of t.hid) h[0].visible = false; if (it.ring && along > 1) it.ring.visible = false; }
  }
}
type Through = { it: Item; dir: number; hid: [THREE.Object3D, boolean][] | null; t: number };
/** lights that belong to the rider's passage and not to the world he leaves */
const MINE = /^(spark|fx)/, t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
const _o = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);
