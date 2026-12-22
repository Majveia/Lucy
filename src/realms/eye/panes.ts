import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { drawing } from './drawings';
import { EYE_GLSL, EYE_LIT } from './glsl';
import { PANES, T, clamp, smooth } from './time';

/** metres per unit of the drawing sheet, height of its lower edge, pane half width, distance from the axis, cant towards the rider */
const K = 0.212, Y0 = 2.6, HW = 11.6, PX = 28.4, CANT = 0.2; export const PANE_CENTER_Y = 25;

/** all strokes of one drawing as a single ribbon with its arc length, so that it can be written */
function ribbon(name: string) {
  const S = drawing(name); const len = S.map(s => { let l = 0; for (let i = 1; i < s.p.length; i++) l += Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); return l; }); const pen = 5; /* lifting the pen takes a moment */ const total = len.reduce((a, b) => a + b + pen, 0); const P: number[] = [], N: number[] = [], A: number[] = [], ix: number[] = []; let acc = 0;
  S.forEach((s, k) => {
    const q = s.p.map(([x, y]) => [(x - 50) * K, (187 - y) * K + Y0]); const n = q.length; const closed = Math.hypot(q[0][0] - q[n - 1][0], q[0][1] - q[n - 1][1]) < 0.02; let l = 0; const dir = (i: number, j: number) => { const x = q[j][0] - q[i][0], y = q[j][1] - q[i][1], d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
    for (let i = 0; i < n; i++) { const a = i > 0 ? dir(i - 1, i) : closed ? dir(n - 2, n - 1) : dir(0, 1), b = i < n - 1 ? dir(i, i + 1) : closed ? dir(0, 1) : dir(n - 2, n - 1); if (i > 0) l += Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); let nx = -(a[1] + b[1]), ny = a[0] + b[0]; const d = Math.hypot(nx, ny); if (d < 0.3) { nx = -a[1]; ny = a[0]; } else { nx /= d; ny /= d; const c = Math.max(0.55, nx * -a[1] + ny * a[0]); nx /= c; ny /= c; }
      const cap = !closed && (i === 0 || i === n - 1) ? (i === 0 ? -1 : 1) : 0; const t = i === 0 ? b : a; const w = P.length / 3; for (const sd of [-1, 1]) { P.push(q[i][0], q[i][1], 0); N.push(nx * sd, ny * sd, t[0] * cap, t[1] * cap); A.push((acc + l) / total, sd, s.w, cap); } if (i > 0) ix.push(w - 2, w - 1, w, w, w - 1, w + 1); }
    acc += len[k] + pen;
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.Float32BufferAttribute(N, 4)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(ix); return g;
}

/** Tall black glass in a gold frame, turned a little towards the one who is coming, and the light that writes on it */
export class Panes {
  readonly solid = new THREE.Group(); readonly light = new THREE.Group(); private items: { m: THREE.Mesh; s: THREE.Mesh; w: { value: THREE.Vector4 }; t: number; z: number; c: THREE.Vector3 }[] = [];
  constructor(ctx: Ctx, E: Record<string, { value: any }>) {
    const plane = new THREE.PlaneGeometry(HW * 2 + 1.2, 54).translate(0, 26, 0); const geo = new Map<string, THREE.BufferGeometry>();
    const glass = gbufferMaterial(ctx.U, { name: 'eyePane', uniforms: E, side: THREE.DoubleSide, vertex: /* glsl */ `varying vec3 vW,vN,vX; varying vec2 vQ; void main(){ vec4 p=modelMatrix*vec4(position,1.0); vW=p.xyz; vN=normalize(mat3(modelMatrix)*vec3(0.0,0.0,1.0)); vX=normalize(mat3(modelMatrix)*vec3(1.0,0.0,0.0)); vQ=position.xy; gl_Position=uViewProjJ*p; }`, fragment: /* glsl */ `${EYE_GLSL}${EYE_LIT} varying vec3 vW,vN,vX; varying vec2 vQ;
      float sL(vec2 q, float h, float foot){ float x=abs(q.x), c=h*0.9; float a=q.y>0.0?length(vec2(x+c,q.y))-(h+c):x-h; return max(a,-q.y-foot); }
      void main(){ vec2 q=vQ-vec2(0.0,32.0); float px=max(length(fwidth(vQ))*0.6,0.002); float d=sL(q,${HW.toFixed(1)},32.0); if(d>0.0) discard; vec3 v=normalize(uCam-vW); vec3 n=normalize(vN); if(dot(n,v)<0.0) n=-n; float e=-d; /* moulding: two rolls and a hollow, then a string of beads */ float pr=e<0.62?cos((e-0.31)/0.62*3.14159):e<0.95?-0.4:e<1.25?cos((e-1.10)/0.30*3.14159):0.0; float sl=e<0.62?-sin((e-0.31)/0.62*3.14159):e<0.95?0.0:e<1.25?-sin((e-1.10)/0.30*3.14159):0.0; float gold=smoothstep(1.25+px,1.25-px,e); vec2 gd=q.y>0.0?normalize(vec2(abs(q.x)+${(HW * 0.9).toFixed(2)},q.y)):vec2(1.0,0.0); if(q.y<-29.5) gd=vec2(0.0,-1.0); vec3 out_=vX*gd.x*sign(q.x)+vec3(0.0,gd.y,0.0); vec4 tx=textureLod(tNoise3,vW*0.11,0.0); float along=q.y>0.0?atan(q.y,abs(q.x)+${(HW * 0.9).toFixed(2)})*22.0:q.y; float bead=length(vec2(fract(along*1.4)-0.5,(e-1.62)*1.4)); float bd=smoothstep(0.30+px,0.30-px,bead)*smoothstep(0.35,0.08,px); gold=max(gold,bd);
        n=normalize(n+out_*sl*0.95*gold*(1.0-bd)); vec3 alb=mix(vec3(0.007,0.006,0.009),mix(vec3(0.42,0.20,0.06),vec3(1.0,0.72,0.35),smoothstep(0.15,0.5,tx.y)),gold); float rough=mix(0.055+0.05*tx.x,0.24,gold); float metal=step(0.5,gold); float amb; vec3 c=eShade(vW,n,v,alb,rough,metal,mix(1.0,0.7+0.3*pr,gold),amb); c+=GOLD*gold*0.02*uNave.x; lucyOut(c,amb,n,alb,rough,metal); }` });
    PANES.forEach(p => {
      if (!geo.has(p.name)) geo.set(p.name, ribbon(p.name)); const w = { value: new THREE.Vector4() }; const m = new THREE.Mesh(plane, glass); m.position.set(p.side * PX, 0, p.z); m.rotation.y = -p.side * CANT; m.frustumCulled = false; m.updateMatrixWorld(); m.name = 'pane:' + p.name;
      const s = new THREE.Mesh(geo.get(p.name)!, fxMaterial(ctx.U, { name: 'filament', uniforms: { ...E, uW: w }, vertex: /* glsl */ `${EYE_GLSL} attribute vec4 aN,aA; uniform vec4 uW; varying vec4 vA; varying vec4 vB; void main(){ vec4 c=modelMatrix*vec4(position.xy,0.10,1.0); vec4 q=uViewProjJ*c; float ppm=uRes.y*0.5/(max(q.w,0.1)*uCamNF.z); float core=0.118*aA.z; float cp=core*ppm; float e=max(cp,0.66); float R=max(e*5.5,core*7.0*ppm); vec2 off=(aN.xy+aN.zw)*R/ppm; vec4 p=modelMatrix*vec4(position.xy+off,0.10,1.0); gl_Position=uViewProjJ*p; vA=vec4(aA.x,aA.y*R,abs(aA.w)*R,e); vB=vec4(min(1.0,cp/e),R,p.z,cp); }`, fragment: /* glsl */ `${EYE_GLSL} uniform vec4 uW; varying vec4 vA; varying vec4 vB; void main(){ float s=vA.x; float on=smoothstep(uW.x+0.0008,uW.x-0.0015,s); if(on<=0.0) discard; float age=uW.x-s; float r=length(vec2(vA.y,vA.z*step(vB.y*0.0,vA.z))); float e=vA.w; float core=smoothstep(e+0.55,max(e-0.75,0.0),r); float halo=exp(-r/(e*1.25))*0.22+0.10*exp(-r*r/(vB.y*vB.y*0.16)); halo*=smoothstep(vB.y,vB.y*0.55,r); float hot=exp(-age*36.0)*step(uW.x,0.9999)+exp(-age*7.0)*0.35*step(uW.x,0.9999); float fl=0.90+0.10*textureLod(tNoise2,vec2(s*9.0,uT*0.35),0.0).x*2.0; vec3 fil=mix(vec3(1.0,0.50,0.135),vec3(1.0,0.74,0.40),core*0.75); vec3 c=fil*(core*5.2+halo*2.1)*fl*(1.0+0.16*uNave.w)+vec3(1.0,0.92,0.78)*hot*(core*16.0+halo*7.0); gl_FragColor=vec4(c*vB.x*uW.y*on,0.0); }` })); s.position.copy(m.position); s.rotation.copy(m.rotation); s.frustumCulled = false; s.updateMatrixWorld(); s.renderOrder = 8; s.name = 'light:' + p.name; this.solid.add(m); this.light.add(s);
      this.items.push({ m, s, w, t: p.t, z: p.z, c: new THREE.Vector3(p.side * PX, PANE_CENTER_Y, p.z) });
    });
  }
  /** near panes write themselves; the three that shine most light the stone around them */
  update(time: number, camZ: number, lit: number, P: THREE.Vector4[]) {
    let k = 0; for (const q of P) q.w = 0; for (const i of this.items) { const d = camZ - i.z; const on = lit > 0 && d > -30 && d < 640 && time < T.drop; i.m.visible = on; i.s.visible = on && d > -4; if (!on) continue; const w = smooth(0, 1, clamp((time - (i.t - 3.9)) / 2.55)); i.w.value.set(w >= 1 ? 1.01 : w, lit, 0, 0); i.s.visible = i.s.visible && w > 0; if (w > 0.01 && k < P.length && d > -14) { P[k].set(i.c.x, i.c.y, i.c.z, w * lit); k++; } }
  }
}
