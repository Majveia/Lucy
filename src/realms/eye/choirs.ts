import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { AXIS, EYE_GLSL } from './glsl'; import { SPIN } from './lights';
import { CHILD, CHILDUP, Cast, Choir, HAND, HIS_GLSL, MAN, MOTHER, OLD, PAIR, REST, SHE, WALK, type Kit, type Look, type V3 } from './people';
import { T, clamp, lerp, smooth } from './time'; import { Pass, makeRT } from '../../core/pass'; import { gbufferMaterial } from '../../core/scene-kit';

/**
 * The people outside the nave: along the ribs of the closing eye (they look into its light), on the wheels of the rose and down its shaft (they look at him), in the veil of the faces, and at the very end on their way home.
 * They share one way of taking light (`carved`): one lamp, a wide wrap, a burning edge, nothing else.
 */
const carved = (o: { light: string; skin?: string; cloth?: string; finish?: string; head?: string; edge?: number; fire?: number; /** metres per unit of their size; '' for what has no head */ unit?: string }) => /* glsl */ `${o.head ?? ''}${o.unit === '' ? '' : HIS_GLSL}
#define FK ${(o.fire ?? 1).toFixed(2)}
void main(){ vec3 v=normalize(uCam-vW), n=normalize(vN); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); float cl=vK.x, hr=vK.y, au=vK.z, ao=vB.y, gr=textureLod(tNoise3,vL*1.9+vB.z*3.0,0.0).x; ${o.unit === '' ? '' : `vec4 fc=pFace(n,ao,vH,vHx.xyz,vHy,(1.0-cl)*(1.0-hr)*(1.0-au),distance(vW,uCam)*uCamNF.z*2.0/uRes.y/(vB.w*${o.unit ?? '1.0'}*uFace.x*0.224),vHx.w);`} vec3 alb=mix(${o.skin ?? 'vec3(0.30,0.19,0.125)'}*(0.70+0.65*fract(vB.z*13.0)),${o.cloth ?? 'vec3(0.56,0.46,0.36)'}*(0.72+0.5*fract(vB.z*29.0)),cl); alb=mix(alb,vec3(0.030,0.022,0.018),hr*0.85); alb=mix(alb,vec3(1.0,0.60,0.21),au)*(0.66+0.68*gr); ${o.unit === '' ? '' : 'pPaint(alb,fc);'}
  vec3 l=vec3(0.0,0.0,-1.0), lc=vec3(1.0,0.76,0.47); float I=1.0; ${o.light}
  float w=clamp((dot(n,l)+0.42)/1.42,0.0,1.0), nv=max(dot(n,v),0.0); vec3 c=alb*lc*I*(w*w*1.55*mix(0.30,1.0,ao)+0.045*ao); ${o.unit === '' ? '' : 'c+=lc*I*fc.w*pow(max(dot(n,normalize(l+v)),0.0),200.0)*0.12;'} c+=lc*I*pow(1.0-nv,2.8)*smoothstep(-0.35,0.60,dot(-v,l))*(0.10+0.55*l_luma(alb))*(0.35+0.65*ao)*${(o.edge ?? 1.6).toFixed(2)}; c+=lc*vec3(1.0,0.62,0.25)*I*au*pow(max(dot(n,normalize(l+v)),0.0),36.0)*4.0; ${o.unit === '' ? '' : 'c+=pFlame(n,alb,ao,(1.0-cl)*(1.0-hr)*(1.0-au))*FK;'} ${o.finish ?? ''} lucyOut(max(c,0.0),0.08,n,alb,0.6,0.0); }`;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const TAU = Math.PI * 2;
/** the frame comes from the CPU, and with it how much light the figure still gets */
const FADED = /* glsl */ `vFa=aM.w; gl_Position=s>0.0?uViewProjJ*vec4(p,1.0):vec4(2.0,2.0,2.0,1.0);`;
const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
/** a body in a frame that the shader builds: x to its left, y up, z the way it looks; yaw turns it on its feet */
const plain = (c: Cast, pose: number, p: V3, s: number, yaw: number, mat: number, seed: number, flag = 0) => c.put(pose, p, [0, 1, 0], [Math.sin(yaw), 0, Math.cos(yaw)], s, mat, [0, 0, -1], seed, flag);

/** the eye closes: a file of people climbs every rib of it, towards the white heart */
export class Climbers {
  readonly choir: Choir; private who: { ph: number; a: number; yaw: number; k: number }[] = [];
  constructor(ctx: Ctx, private U: Record<string, { value: any }>, SHAPE: string, kit: Kit, private lids: number, tier: number) {
    const c = new Cast(), r = rng(313), lod: number[] = [], Q = tier ? 1.108 : 1.2; for (let i = 0; i < lids; i++) for (let a = 0.62, run = 2 + Math.floor(r() * 4), k = 1; a > 0.010; a /= 1 + (Q - 1) * 1.05 * k) { /* large beside small, and after four to six of them nobody */ k = 0.78 + 0.62 * r(); if (run-- <= 0) { run = 3 + Math.floor(r() * 3); k *= 1.2; continue; } const x = r(); plain(c, x < 0.20 ? MAN : x < 0.38 ? SHE : x < 0.52 ? OLD : x < 0.66 ? REST : x < 0.80 ? MOTHER : x < 0.90 ? CHILDUP : HAND, [0, 0, 0], 1, 0, 0, r()); this.who.push({ ph: i / lids, a, yaw: (r() < 0.5 ? -1 : 1) * (0.2 + 0.9 * r()), k }); lod.push(a > 0.26 ? 0 : a > 0.085 ? 1 : 2); }
    this.choir = new Choir(ctx, kit, { name: 'eyeClimbers', uniforms: U, look: /* glsl */ `lit=smoothstep(0.02,0.40,uIP+0.10*fract(aM.y*17.3)); rd=qr(vec4(-aR.xyz,aR.w),uIC+vec3(0.0,0.0,uI0.x*0.02)-aO.xyz-qr(aR,uNeck)*s);`, head: `${EYE_GLSL}${SHAPE}`, vary: 'varying float vFa;', place: FADED,
      shade: carved({ light: /* glsl */ `vec3 d=uIC+vec3(0.0,0.0,uI0.x*0.012)-vW; l=normalize(d+vec3(0.0,0.0,length(d)*0.32)); lc=vec3(1.0,0.79,0.52); float rq=length(vW.xy-uIC.xy)/uI0.x/0.115; I=(0.05*uI0.w+uIP*(0.30+1.35*uIP)*exp(-rq*1.25)*1.75)+uI0.w*0.05/(rq*rq+0.05);`, skin: 'vec3(0.20,0.120,0.072)', cloth: 'vec3(0.26,0.20,0.145)', edge: 2.6 }) }, [60, 60, 60, 120], new Set([MAN, SHE, OLD, REST, MOTHER, CHILDUP, HAND]), 520); this.choir.fix(c, lod); this.choir.group.visible = false;
  }
  update(t: number, h: number) {
    const on = t > T.open - 1 && t < T.drop; this.choir.group.visible = on; if (!on) return; this.choir.fit(h); const I = this.U.uI0.value as THREE.Vector4, C = this.U.uIC.value as THREE.Vector3, B = this.U.uIB.value as THREE.Vector4, ap = I.y, r0 = ap; let u = clamp(B.y * 1.6 - 0.115 * 0.6); u = u * u * (3 - 2 * u); const r1 = lerp(r0, Math.max(ap, 0.10) + 0.035 + 0.10 * ap, u), hw = Math.PI / this.lids * 2.1;
    /* `iPos` of iris.ts for the free edge of a lid */ const at = (ph: number, a: number, b: number): V3 => { const r = lerp(r0, r1, a), q = 1 - a, w = ph * TAU + 0.55 * I.z + b * hw * (1 - 0.45 * a * a) + 1.7 * q * q - b * b * 0.16 * q + (1 - u) * 1.2; return [C.x + Math.cos(w) * r * I.x, C.y + Math.sin(w) * r * I.x, C.z + (-0.012 + B.x * r * r + b * 0.010) * I.x]; };
    this.who.forEach((w, i) => { const p = at(w.ph, w.a, 0.955), q = at(w.ph, w.a * 0.94, 0.955), e = at(w.ph, w.a, 0.995); const Y: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...Y), s = l / 0.06 * 0.0730 * w.k; let n = cross([e[0] - p[0], e[1] - p[1], e[2] - p[2]], Y); const m = (n[2] < 0 ? -1 : 1) / (Math.hypot(...n) || 1); n = [n[0] * m, n[1] * m, n[2] * m]; this.choir.move(i, [p[0] + n[0] * s * 0.05, p[1] + n[1] * s * 0.05, p[2] + n[2] * s * 0.05], Y, n, s, w.yaw, 1); }); this.choir.flush();
  }
}

/** the rose: on every wheel they stand hand in hand, heads towards the light; and where the wheels end their rings go on, one behind the other, into the dark */
export const SHAFT = 7;
export class Rings {
  readonly choir: Choir; private uz: THREE.Vector4[] = []; private c = new Cast(); private hoops: THREE.Mesh; private n: number;
  constructor(ctx: Ctx, E: Record<string, { value: any }>, lamp: { value: THREE.Vector4 }, wheels: { Ri: number; z: number; u: THREE.Vector4 }[], kit: Kit, tier: number) {
    const r = rng(17), c = this.c, C0: V3 = [0, AXIS, 0]; this.n = wheels.length; const row = (Rf: number, z: number, s: number, poses: number[], face: number, idx: number, off: number, gap: number) => { const n = Math.max(6, Math.round(2 * Math.PI * (Rf / s - 1.39) / gap)); for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); c.put(poses[Math.floor(r() * poses.length)], [x * Rf, C0[1] + y * Rf, z], [-x, -y, 0], [0, 0, face], s, 0, [x, y, 0], r(), idx); } };
    wheels.forEach((w, i) => { const s = w.Ri > 45 ? 7.4 : 6.4, R = w.Ri - 1.05; row(R, w.z - 1.2, s, [SHE, MAN, MOTHER, OLD, REST, CHILDUP, SHE, MAN], 1, i, 0, 1.12); this.uz.push(w.u); });
    const hz: number[] = [], zl = wheels[wheels.length - 1].z; for (let k = 0; k < SHAFT; k++) { const z = zl - 26 - 33 * k - 3.6 * k * k; hz.push(z); row(37.5, z, 5.0, [SHE, MAN, OLD, MOTHER, REST], 1, this.n + k, 0.5 * (k & 1), 1.9); this.uz.push(new THREE.Vector4(10 + k, 0, 1, 0)); }
    const light = /* glsl */ `vec3 d=uLamp.xyz-vW; float r2=dot(d,d); l=d*inversesqrt(r2+1e-3); int wi=int(vI+0.5); vec4 R=uRz[wi]; if(R.x<9.0) I=uLamp.w*3300.0/(r2+900.0)*R.w; else { float k=R.x-10.0; I=uLamp.w*0.80*pow(0.52,k)*R.w; lc=mix(vec3(1.0,0.74,0.45),vec3(1.0,0.56,0.24),min(0.10+k*0.17,0.92)); }`;
    const head = `${EYE_GLSL} uniform vec4 uLamp; uniform vec4 uRz[${this.uz.length}];`, U = { ...E, uLamp: lamp, uRz: { value: this.uz } }; const spin = /* glsl */ `vec4 R=uRz[int(vI+0.5)]; float cs=cos(-R.y), sn=sin(-R.y), ex=R.x>9.0?R.z:1.0; mat2 S=mat2(cs,sn,-sn,cs);`;
    this.choir = new Choir(ctx, kit, { name: 'eyeRings', uniforms: U, head, look: /* glsl */ `vI=aM.w; { ${spin} vec3 hm=uPlayer+vec3(0.0,1.5,0.0); hm.xy=vec2(0.0,13.0)+(hm.xy-vec2(0.0,13.0))*S; vec3 at=vec3(vec2(0.0,13.0)+(aO.xy-vec2(0.0,13.0))*ex,aO.z); rd=qr(vec4(-aR.xyz,aR.w),hm-at-qr(aR,uNeck)*s); lit=smoothstep(250.0,150.0,uPlayer.z-aO.z+50.0*(me-0.5))*R.w*(R.x>9.0?pow(0.70,R.x-9.0):1.0); }`, vary: 'varying float vI;', place: /* glsl */ `vI=aM.w; { ${spin} vec2 b=aO.xy-vec2(0.0,13.0); p.xy=vec2(0.0,13.0)+S*(b*ex+w.xy); vN=vec3(S*m.xy,m.z); vHx.xyz=vec3(S*vHx.xy,vHx.z); vHy=vec3(S*vHy.xy,vHy.z); vD=vec3(S*vD.xy,vD.z); vW=p; gl_Position=R.w>0.001?uViewProjJ*vec4(p,1.0):vec4(2.0,2.0,2.0,1.0); }`, shade: carved({ light, skin: 'vec3(0.25,0.145,0.085)', cloth: 'vec3(0.30,0.225,0.160)', edge: 1.5, finish: '{ float up=smoothstep(-4.6,0.0,vH.y); c*=mix(0.16+0.50*up*up,1.55,vH.w*vH.w); }' }) }, tier ? [70, 160, 300, 300] : [10, 40, 160, 260], new Set([SHE, MAN, MOTHER, OLD, REST, CHILDUP]), 1600);
    /* what they stand on */ const g = new THREE.InstancedBufferGeometry(), t = new THREE.TorusGeometry(1, 0.026, 6, 96); g.setAttribute('position', t.attributes.position); g.setAttribute('normal', t.attributes.normal); g.setIndex(t.index); g.setAttribute('aH', new THREE.InstancedBufferAttribute(new Float32Array(hz.flatMap((z, k) => [38.6, z, this.n + k, 0])), 4)); g.instanceCount = SHAFT;
    const mm = new Choir(ctx, kit, { name: 'x', uniforms: {}, head: '', place: '', shade: '' }, [0, 0, 0, 0], new Set()); void mm; this.hoops = new THREE.Mesh(g, hoopMat(ctx, U, head, light)); this.hoops.frustumCulled = false; this.hoops.name = 'eyeHoops'; this.choir.group.add(this.hoops); this.choir.group.visible = false;
  }
  update(t: number, cam: THREE.Vector3, px: number) {
    const tau = t - T.drop, on = tau > -0.06 && tau < 10; this.choir.group.visible = on; if (!on) return; for (let k = 0; k < SHAFT; k++) { const u = this.uz[this.n + k]; u.y = 0.03 * tau * (k & 1 ? -1 : 1) + 0.1396 * k; const o = smooth(6.0 + 0.10 * k, 9.8, tau); u.z = 1 + 2.6 * o * o; u.w = smooth(0.2, 1.6, tau) * (1 - smooth(7.2, 9.2, tau)); }
    this.choir.begin(); this.choir.offer(this.c, 0, this.c.n, cam.x, cam.y, cam.z, px, 460); this.choir.end();
  }
}
const hoopMat = (ctx: Ctx, U: Record<string, { value: any }>, head: string, light: string) => gbufferMaterial(ctx.U, { name: 'eyeHoops', uniforms: U, vertex: /* glsl */ `${head} attribute vec4 aH; varying vec3 vW,vN,vL,vK; varying vec4 vB; varying float vI; void main(){ vec4 R=uRz[int(aH.z+0.5)]; vec3 q=position; q.xy*=aH.x*R.z; q.z*=aH.x; vW=vec3(q.x,13.0+q.y,q.z+aH.y); vN=normal; vL=vW*0.2; vK=vec3(0.0,0.0,0.25); vB=vec4(0.0,0.8,0.5,1.0); vI=aH.z; gl_Position=R.w>0.001?uViewProjJ*vec4(vW,1.0):vec4(2.0,2.0,2.0,1.0); }`, fragment: `${head} varying vec3 vW,vN,vL,vK; varying vec4 vB; varying float vI;\n${carved({ light, edge: 1.4, unit: '' })}` });

/** the last flames leave the walls. Those who carried them walk on the arm of the spiral: near him people with a light, further on a light, and then a star like all the others. One sees without a word what the galaxy is made of */
export class Homeward {
  readonly choir: Choir; private who: { arm: number; row: number; off: number; d: number; k: number; yaw: number }[] = []; private static LEAD = 26;
  constructor(ctx: Ctx, private U: Record<string, { value: any }>, kit: Kit, tier: number) {
    const c = new Cast(), r = rng(2027), lod: number[] = [], rows = tier ? 74 : 40, files = tier ? 3 : 2; for (const arm of [0, 1]) for (let j = 0; j < rows; j++) for (let f = 0; f < files; f++) { if (r() < 0.13) continue; const x = r(); plain(c, x < 0.16 ? WALK : x < 0.30 ? MOTHER : x < 0.48 ? SHE : x < 0.58 ? CHILDUP : x < 0.72 ? MAN : x < 0.82 ? OLD : x < 0.90 ? CHILD : x < 0.95 ? PAIR : REST, [0, 0, 0], 1, 0, 0, r()); this.who.push({ arm, row: j - Homeward.LEAD + 0.55 * (r() - 0.5) + f * 0.33, off: (f - (files - 1) / 2) * 0.105 + 0.05 * (r() - 0.5), d: 0.90 + 0.25 * r(), k: 0.88 + 0.24 * r(), yaw: (r() - 0.5) * 0.7 }); lod.push(j < Homeward.LEAD + 14 ? 0 : j < Homeward.LEAD + 26 ? 1 : 2); }
    this.choir = new Choir(ctx, kit, { name: 'eyeHomeward', uniforms: U, look: /* glsl */ `lit=aM.w; rd=qr(vec4(-aR.xyz,aR.w),uStar+vec3(0.0,300.0,0.0)-aO.xyz-qr(aR,uNeck)*s);`, head: `${EYE_GLSL} uniform vec3 uStar;`, vary: 'varying float vFa;', place: FADED, flame: 1.1, glow: 1.25,
      shade: carved({ light: /* glsl */ `l=normalize(uStar-vW); lc=vec3(1.0,0.80,0.52); I=vFa*0.9;`, skin: 'vec3(0.20,0.115,0.070)', cloth: 'vec3(0.26,0.20,0.150)', edge: 2.0, fire: 1.5 }) }, [40, 40, 40, 40], new Set([WALK, MOTHER, SHE, CHILDUP, MAN, OLD, CHILD, PAIR, REST]), 480); this.choir.fix(c, lod); this.choir.group.visible = false;
  }
  update(t: number, cam: THREE.Vector3, h: number) {
    const on = t > T.fall - 1 && t < T.silence - 0.2; this.choir.group.visible = on; if (!on) return; this.choir.fit(h); const S = this.U.uStar.value as THREE.Vector3, u = t - T.fall, here = smooth(-0.6, 2.6, u) * (1 - smooth(T.silence - 2.2, T.silence - 0.5, t)); /* slowly at first, and then the core draws them in */ const go = 0.34 * u + 0.0042 * u * u * u;
    const L = Math.hypot(S.x - cam.x, S.y - cam.y, S.z - cam.z) || 1, ax: V3 = [(S.x - cam.x) / L, (S.y - cam.y) / L, (S.z - cam.z) / L];
    this.who.forEach((w, i) => { const q = 0.62 + 0.155 * (w.row + go), far = w.arm ? 74 : 11.5; if (q < 0.60 || q > 9.5) { this.choir.move(i, [0, -1e5, 0], [0, 1, 0], [0, 0, 1], 0); return; } const at = (q: number): V3 => { const rho = 0.66 / q, ds = far * q * q * w.d, ph = -1.9 * Math.log(rho + 0.020) + 0.15 * u + SPIN + w.arm * Math.PI + w.off; return [cam.x + ax[0] * ds + Math.cos(ph) * rho * ds, cam.y + ax[1] * ds + Math.sin(ph) * rho * ds * (w.arm ? 1 : 0.70) - (w.arm ? 1.5 : 1.05), cam.z + ax[2] * ds]; };
      const p = at(q), n = at(q + 0.10), F: V3 = [n[0] - p[0], 0, n[2] - p[2]], l = Math.hypot(F[0], F[2]) || 1; /* they look the way they go, half turned to us so that one sees the light they carry */ const f = here * smooth(0.60, 0.74, q) * (1 - smooth(6.5, 9.3, q)); this.choir.move(i, p, [0, 1, 0], [F[0] / l * 0.9 + 0.0, 0, F[2] / l * 0.35 + 0.28], f < 0.004 ? 0 : 1.62 * w.k, w.yaw, f); }); this.choir.flush();
  }
}
