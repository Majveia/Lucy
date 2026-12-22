import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { frameUniform, shareSong, STRING_GLSL, T_GLSL } from './fx/glsl';
import { gemGeometry, gemMaterial, KIND } from './fx/gems';

/** the setting and the cord are always gold; this is the colour that burns inside: [weight against the path's own colour, palette] */
const TINT: Partial<Record<RealmId, [number, number[]]>> = {
  nave: [0.9, [0xff2f86, 0x7a2bff, 0xff2a1c, 0x2f4dff]], sea: [0.85, [0x1fe6ff, 0x37a8ff, 0x3dffd0]], garden: [0.8, [0xb6ff3c, 0xffc62e, 0x74e83a]], dunes: [0.8, [0xff7a1e, 0xffa52e, 0xff4d1c]],
  deep: [0.45, [0x6f9cff, 0xff9a4a, 0xa88bff]], night: [0.7, [0x7fa8ff, 0xffb060]], eye: [0.85, [0xff3a24, 0x39d0ff, 0x8dff9a, 0xffb44a, 0xb9a0ff, 0xfff0d8]],
};
/** how bright the picture is right beside a place on the screen: gold light always stands a little above it */
const BESIDE = /* glsl */ `uniform sampler2D tPrev; float beside(vec4 q, float px){ vec2 u=q.xy/max(q.w,1e-3)*0.5+0.5, d=vec2(0.0,px)/uRes; float a=l_luma(textureLod(tPrev,clamp(u+d,0.0,1.0),0.0).rgb), b=l_luma(textureLod(tPrev,clamp(u-d,0.0,1.0),0.0).rgb); return clamp(min(a,b)*1.9,1.0,5.0); }`;
const CELL = 24, PLUCKS = 6, TAILS = 12, key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
const q = new THREE.Vector3(), T = new THREE.Vector3(), col = new THREE.Color(), c2 = new THREE.Color();

/** Strings of light. Follow them and the scale climbs; every path is a melody and a guide line. */
export class Sparks {
  chain = 0; total = 0; collected = 0;
  private realm: Realm | null = null; private objs: THREE.Mesh[] = []; private pos: THREE.Vector3[] = []; private path: number[] = []; private along: number[] = []; private left: number[] = []; private taken: Float32Array = new Float32Array(0); private cell = new Map<number, number[]>(); private stash = new Map<string, Float32Array>(); private chainT = 0;
  private data: Float32Array = new Float32Array(0); private state: THREE.DataTexture | null = null; private pl = Array.from({ length: PLUCKS }, () => new THREE.Vector4(0, -100, 0, -1)); private plI = 0; private plT = -1; private tail: THREE.InstancedBufferGeometry | null = null; private tailI = 0; private halo: THREE.Object3D | null = null; private look = 0;
  private uni = { uPl: { value: this.pl }, tS: { value: null as THREE.Texture | null }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uFw: { value: new THREE.Vector3(0, 0, -1) }, uHalo: { value: new THREE.Vector3() } };
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.collected = 0; this.total = 0; if (!r.paths.length) return; const { U, quality } = this.ctx, lv = quality.level, uni = { ...this.uni, tPrev: frameUniform(this.ctx) }; const seg = lv >= 3 ? 9 : lv >= 1 ? 6 : 4;
    const P: number[] = [], D: number[] = [], C: number[] = [], S: number[] = []; const lp: number[] = [], lt: number[] = [], ls: number[] = [], li: number[] = [], lc: number[] = [], ix: number[] = []; const tint = TINT[r.id];
    r.paths.forEach((p, i) => {
      const cv = new THREE.CatmullRomCurve3(p.points, p.closed ?? false, 'centripetal'); cv.arcLengthDivisions = Math.max(200, p.count * 5); const len = cv.getLength(), span = len / p.count, base = this.pos.length, n = p.count; col.set((p.color ?? 0xffc983) as any); this.left[i] = n; const at = (k: number) => (p.closed ? k / n : (k + 0.5) / n);
      const shade = (k: number) => { c2.copy(col); if (tint) c2.lerp(_c.set(tint[1][Math.floor(k / (r.id === 'nave' ? 3 : 1)) % tint[1].length]), tint[0]); return c2; };
      for (let k = 0; k < n; k++) { const u = at(k), v = cv.getPointAt(u); cv.getTangentAt(u, T); this.pos.push(v); this.path.push(i); this.along.push(u * len); P.push(v.x, v.y, v.z); D.push(T.x, T.y, T.z); shade(k); C.push(c2.r, c2.g, c2.b); S.push(u * len, i, base + k, ((k * 0.61803398875 + i * 0.37) % 1)); }
      // the thread: one strip, every piece knows the two stones that hold it
      const g0 = p.closed ? 0 : -1, g1 = p.closed ? n : n; let first = true;
      for (let g = g0; g < g1; g++) { const a = g < 0 ? -1 : base + g, b = p.closed ? base + ((g + 1) % n) : g + 1 >= n ? -1 : base + g + 1; const f0 = g < 0 ? 0.5 : 0, f1 = !p.closed && g === n - 1 ? 0.5 : 1; const m = Math.max(2, Math.round(seg * (f1 - f0)));
        for (let s = 0; s <= m; s++) { const f = f0 + ((f1 - f0) * s) / m; const u = Math.min(1, Math.max(0, at(g + f))); const uu = p.closed ? u % 1 : u; cv.getPointAt(uu, q); cv.getTangentAt(uu, T); shade(Math.max(0, g)); const w = lp.length / 3; for (const side of [-1, 1]) { lp.push(q.x, q.y, q.z); lt.push(T.x, T.y, T.z); ls.push(at(g + f) * len, i, f, span); li.push(a, b, side); lc.push(c2.r, c2.g, c2.b); } if (s > 0) ix.push(w - 2, w - 1, w, w, w - 1, w + 1); } first = false; } void first;
    });
    const n = this.pos.length; this.total = n; for (let i = 0; i < n; i++) { const v = this.pos[i], k = key(Math.floor(v.x / CELL), Math.floor(v.y / CELL), Math.floor(v.z / CELL)); const l = this.cell.get(k); if (l) l.push(i); else this.cell.set(k, [i]); }
    const old = r.id === 'between' ? undefined : this.stash.get(r.id); const t = (this.taken = old && old.length === n ? old : new Float32Array(n).fill(-1)); if (r.id !== 'between') this.stash.set(r.id, t);
    const rows = Math.ceil(n / 256) * 2; this.data = new Float32Array(256 * rows * 4); for (let i = 0; i < n; i++) { if (t[i] >= 0 || t[i] <= -50) { t[i] = -100; this.left[this.path[i]]--; this.collected++; } this.data[this.at(i)] = t[i]; }
    const tex = (this.state = new THREE.DataTexture(this.data, 256, rows, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; this.uni.tS.value = tex; for (const v of this.pl) v.set(0, -100, 0, -1);
    const inst = (g: THREE.InstancedBufferGeometry) => { g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iTan', new THREE.InstancedBufferAttribute(new Float32Array(D), 3)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = n; return g; };
    const put = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, order: number, name: string) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.name = name; to.add(o); this.objs.push(o); return o; };
    const kind = KIND[r.id] ?? 'star', gem = gemGeometry(kind); put(inst(gem.geometry), gemMaterial(this.ctx, kind, gem.planes, this.uni, () => this.realm?.scene ?? null), r.scene, 3, 'sparkGems');

    const line = new THREE.BufferGeometry(); line.setIndex(ix); line.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); line.setAttribute('aT', new THREE.Float32BufferAttribute(lt, 3)); line.setAttribute('aS', new THREE.Float32BufferAttribute(ls, 4)); line.setAttribute('aI', new THREE.Float32BufferAttribute(li, 3)); line.setAttribute('aC', new THREE.Float32BufferAttribute(lc, 3));
    put(line, fxMaterial(U, { name: 'sparkThread', blend: 'premul', uniforms: uni, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}${BESIDE}
      attribute vec3 aT,aI,aC; attribute vec4 aS; varying vec3 vC,vH; varying vec4 vD; varying vec2 vE;
      void main(){ float glow; vec3 p=t_string(position,aT,aS.x,aS.y,aS.z,aS.w,glow); vec4 a=aI.x<0.0?vec4(-1.0):t_state(aI.x), b=aI.y<0.0?vec4(-1.0):t_state(aI.y); bool A=a.x!=-1.0, B=b.x!=-1.0; float f=aS.z, tp=1e9;
        if(A&&B){ if(a.x<=-50.0||b.x<=-50.0) tp=-100.0; else tp=abs(a.x-b.x)<3.0?mix(a.x,b.x,f):max(a.x,b.x)+min(f,1.0-f)*0.3; }
        else if(A||B){ float t0=A?a.x:b.x, g=A?f:1.0-f; if(g<0.55) tp=t0<=-50.0?-100.0:t0+g*aS.w/max(A?a.w:b.w,14.0)*(1.0+g*2.5); }
        const vec3 G=vec3(1.0,0.50,0.135); float age=uTime-tp, d=distance(uCam,p); vec3 base=aC/max(l_max3(aC),1e-3); float g=t_guide(aS.x,aS.y,15.0); vec3 c,h=base*(0.30+1.9*g+glow*0.7); float w=0.030+0.00125*d, amp=0.048*(1.0-smoothstep(0.75,1.0,abs(f*2.0-1.0)));
        if(age<0.0){ c=(G*(1.35+0.9*g)+base*g*2.6)*(1.0+0.30*uBeat.x)+T_GOLD*glow*2.4; w*=1.0+min(glow,1.6)*0.4+g*0.55; }
        else { float hh=exp(-age*2.1), wh=exp(-age*16.0); float ch=max(a.y,b.y); c=t_heat(ch,T_GOLD)*(wh*9.0+hh*3.2)+vec3(1.0,0.34,0.07)*exp(-age*0.75)*1.3+G*(0.07+0.42*exp(-age*0.05))+T_GOLD*glow*0.9*hh; w*=0.45+1.6*wh+0.7*hh; amp*=0.0; h=vec3(0.0); }
        float k=smoothstep(1100.0,420.0,d)*smoothstep(0.5,3.5,d)*(aI.x<0.0?smoothstep(0.5,1.0,f):1.0)*(aI.y<0.0?smoothstep(0.5,0.0,f):1.0);
        vec4 q=uViewProjJ*vec4(p,1.0), r=uViewProjJ*vec4(p+aT*0.6,1.0); float ppm=t_ppm(q.w), px=w*ppm, hw=(t_half(min(px,0.05*ppm+1.6))+amp*ppm*1.1)*smoothstep(0.12,0.6,q.w); vD=vec4(aI.z*hw,ppm,amp,aS.x); vE=vec2(px,k); float bs=beside(q,hw+9.0); vC=c*bs; vH=h*bs; gl_Position=k<0.004?vec4(2.0,2.0,2.0,1.0):t_push(q,r,aI.z*hw); }`, fragment: `${T_GLSL} varying vec3 vC,vH; varying vec4 vD; varying vec2 vE;
      /* two hairs of gold spun round each other, the song's colour in the eyes between them; far away one clear line */
      void main(){ const float K=9.0; float sl=length(vec2(dFdx(vD.w),dFdy(vD.w))), x=vD.x, A=vD.z*vD.y*smoothstep(1.1,0.45,K*sl), ph=vD.w*K; float tw=smoothstep(0.9,2.2,A); float one=t_hair(x,vE.x); vec3 c=vC*one; float cov=one;
        if(tw>0.0){ float sn=sin(ph), cs=cos(ph), q=inversesqrt(1.0+l_sq(A*K*cs*sl)), w=max(0.017*vD.y,0.9); float a=t_hair((x-A*sn)*q,w), b=t_hair((x+A*sn)*q,w); float e0=abs(A*sn)+0.4, in0=max(1.0-l_sq(x/e0),0.0); in0=in0*in0*mix(0.75,0.22,smoothstep(3.0,16.0,A))+0.9*t_hair(x,max(0.007*vD.y,0.7))*smoothstep(2.0,6.0,e0); float gl=pow(0.5+0.5*sin(ph*0.5+uTime*2.2),8.0); vec3 two=vC*(a*(0.80+0.45*cs+gl*1.4)+b*(0.80-0.45*cs))+vH*in0; c=mix(c,two,tw); cov=mix(cov,max(max(a,b),in0*0.30),tw); }
        gl_FragColor=vec4(c*vE.y,cov*vE.y*min(1.0,l_max3(vC)*1.4)*0.92); }` }), r.fx, 18, 'sparkThread');

    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
    put(inst(sg), fxMaterial(U, { name: 'sparkStars', blend: 'premul', uniforms: uni, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}${BESIDE}
      attribute vec3 iPos,iTan,iCol; attribute vec4 iDat; varying vec3 vC,vQ; varying vec4 vI; varying vec3 vR;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vQ=vec3(0.0); vI=vec4(0.0); vR=vec3(0.0); vec4 st=t_state(iDat.z); float age=uTime-st.x; if(st.x<=-50.0||(st.x>=0.0&&age>0.74)) return; float glow,k,L; vec3 p, c=iCol/max(l_max3(iCol),1e-3); const vec3 G=vec3(1.0,0.60,0.22);
        float g=t_guide(iDat.x,iDat.y,12.0), hoop=0.0, R=0.40; vec3 T=iTan; if(st.x>=0.0){ p=t_orbit(t_from(iDat.z),age,st.y); glow=0.0; float u=age/0.68; k=1.6+3.4*exp(-age*11.0)+4.0*smoothstep(0.75,1.0,u)*smoothstep(1.09,1.0,u); L=7.0+13.0*exp(-age*9.0)+9.0*smoothstep(0.8,1.0,u); c=t_heat(st.y,mix(c,G,0.4)); }
        else { p=t_string(iPos,iTan,iDat.x,iDat.y,0.0,1.0,glow); float d=distance(uCam,p), tw=0.5+0.5*sin(uTime*(1.6+2.2*iDat.w)+iDat.w*61.0); tw*=tw*tw; float rare=step(0.72,fract(iDat.w*7.31)); k=mix(0.5+1.7*tw*(0.4+rare),0.75,smoothstep(40.0,220.0,d))+g*2.6+glow*1.2; L=mix(3.0+8.0*tw*rare,1.0,smoothstep(20.0,200.0,d))+7.0*g*smoothstep(500.0,60.0,d); k*=smoothstep(1100.0,420.0,d)*smoothstep(1.5,7.0,d); c=mix(mix(G,c,0.35+0.4*g),vec3(1.0,0.90,0.74),0.18*tw); hoop=(1.25+1.8*g+glow*1.1)*smoothstep(260.0,120.0,d)*smoothstep(1.0,3.0,d); }
        vec3 to=uCam-p; float d=length(to); vec4 q0=uViewProjJ*vec4(p,1.0); p+=to/max(d,0.1)*min(0.42,d*0.3); vec4 q=uViewProjJ*vec4(p,1.0); if(q.w<0.3||max(k,hoop)<0.02) return; L*=clamp(uRes.y/900.0,0.55,1.6);
        /* the hoop hangs across the string: its circle, seen on the screen, turned into a unit circle again */ vec3 X=normalize(cross(abs(T.y)>0.95?vec3(1.0,0.0,0.0):vec3(0.0,1.0,0.0),T)), Y=cross(T,X); float ti=0.22*sin(iDat.w*40.0+uTime*0.7); vec3 Z=normalize(T+X*ti+Y*0.18*sin(iDat.w*71.0+uTime*0.9)); X=normalize(X-Z*dot(X,Z)); Y=cross(Z,X); float ppm=t_ppm(q0.w); vec2 u=(mat3(uViewMat)*X).xy*R*ppm, v=(mat3(uViewMat)*Y).xy*R*ppm; float D=u.x*v.y-u.y*v.x, lim=max(1.0,R*ppm*0.9); D=abs(D)<lim?(D<0.0?-lim:lim):D; vI=vec4(v.y,-u.y,-v.x,u.x)/D; float rp=R*ppm; vR=vec3(hoop*smoothstep(1.6,4.0,rp),max(0.020*ppm,0.0),iDat.w);
        float H=max(L+3.0,vR.x>0.01?rp*1.16+3.0:0.0); q.xy+=position.xy*H*2.0/uRes*q.w; vQ=vec3(position.xy*H,L); float bs=st.x>=0.0?1.0:beside(q0,rp*1.3+9.0); vC=c*k*bs; vR.x*=bs; gl_Position=q; }`, fragment: `${T_GLSL} varying vec3 vC,vQ,vR; varying vec4 vI; void main(){ vec3 c=vC*t_star(vQ.xy,vQ.z); float a=0.0;
        if(vR.x>0.01){ mat2 M=mat2(vI.xy,vI.zw); vec2 e=M*vQ.xy; float l=max(length(e),1e-4); vec2 n=e/l; vec2 gr=vec2(dot(n,M[0]),dot(n,M[1])); float g=max(length(gr),1e-5); float h=t_hair((l-1.0)/g,vR.y)+0.45*t_hair((l-0.86)/g,vR.y*0.45); float t=atan(e.y,e.x); float gl=0.55+0.45*cos(t*2.0+vR.z*20.0)+2.2*pow(0.5+0.5*cos(t-uTime*1.7-vR.z*30.0),24.0); c+=vec3(1.0,0.52,0.15)*h*gl*vR.x; a=h*0.85*min(1.0,vR.x); }
        gl_FragColor=vec4(c,a); }` }), r.fx, 21, 'sparkStars');

    const tg = (this.tail = new THREE.InstancedBufferGeometry()); const M = 22, tp: number[] = [], ti: number[] = []; for (let i = 0; i <= M; i++) { tp.push(i / M, -1, 0, i / M, 1, 0); if (i) ti.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); for (const [k, m] of [['iA', 4], ['iC', 4]] as [string, number][]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(TAILS * m).fill(k === 'iA' ? -100 : 0), m); a.setUsage(THREE.DynamicDrawUsage); tg.setAttribute(k, a); } tg.instanceCount = TAILS;
    put(tg, fxMaterial(U, { name: 'sparkTails', uniforms: this.uni, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}
      attribute vec4 iA,iC; varying vec3 vC; varying vec2 vD;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec2(0.0); float age=uTime-iA.w; if(iA.w<0.0||age>0.92) return; float lag=position.x*0.20, a=clamp(age-lag,0.0,0.68), a2=max(a-0.012,0.0); vec3 p=t_orbit(iA.xyz,a,iC.w)-uPlayerVel*lag*0.16, r=t_orbit(iA.xyz,a2,iC.w)-uPlayerVel*(lag+0.012)*0.16-uUp*0.0005; vec4 q=uViewProjJ*vec4(p,1.0), s=uViewProjJ*vec4(r,1.0); float px=0.020*(1.0-0.8*position.x)*t_ppm(q.w), hw=t_half(px)*smoothstep(0.2,0.7,q.w); float k=(1.0-position.x)*(1.0-position.x)*step(lag,age+0.02)*smoothstep(0.92,0.66,age); vC=t_heat(iC.w,iC.rgb)*k*(2.2+3.0*smoothstep(0.3,0.68,a)); vD=vec2(position.y*hw,px); gl_Position=t_push(q,s,position.y*hw); }`, fragment: `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }` }), r.fx, 20, 'sparkTails'); this.chainT = 0; this.halo = null; this.look = 0;
  }
  detach() { for (const o of this.objs) { o.parent?.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this.objs.length = 0; this.state?.dispose(); this.state = null; this.uni.tS.value = null; this.tail = null; this.pos = []; this.path = []; this.along = []; this.left = []; this.cell.clear(); this.realm = null; this.halo = null; }
  private at(i: number) { return ((i >> 8) * 2 * 256 + (i & 255)) * 4; }
  update(dt: number) {
    if (!this.realm || !this.objs.length) return; const p = this.ctx.player, u = this.uni; this.chainT -= dt; if (this.chainT <= 0) this.chain = 0;
    u.uUp.value.copy(p.up); u.uFw.value.copy(p.fwd); if (!this.halo && this.look++ % 40 === 0) this.halo = this.realm.scene.getObjectByName('riderHalo') ?? null; const h = this.halo; if (h) u.uHalo.value.setFromMatrixPosition(h.matrixWorld); else u.uHalo.value.copy(p.body).addScaledVector(p.up, 1.62).addScaledVector(p.fwd, -0.2);
    const n = Math.max(1, Math.ceil((p.speed * dt) / 3)), R = 2.7 + Math.min(p.speed * 0.022, 2.6), R2 = R * R, t = this.taken;
    for (let s = 1; s <= n; s++) { q.lerpVectors(p.prevPos, p.pos, s / n); q.y += 0.8; const x = Math.floor(q.x / CELL), y = Math.floor(q.y / CELL), z = Math.floor(q.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = this.cell.get(key(x + a, y + b, z + c)); if (l) for (let k = 0; k < l.length; k++) { const i = l[k]; if (t[i] === -1 && this.pos[i].distanceToSquared(q) < R2) this.take(i); } } }
  }
  private take(i: number) {
    const { ctx } = this, P = ctx.player, now = ctx.U.uTime.value, d = this.data, o = this.at(i), v = this.pos[i], p = this.path[i]; this.taken[i] = now; this.chain++; this.chainT = 2.4; this.collected++; this.left[p]--;
    d[o] = now; d[o + 1] = this.chain; d[o + 2] = 1; d[o + 3] = P.speed; const r = o + 1024; d[r] = v.x - P.pos.x; d[r + 1] = v.y - P.pos.y; d[r + 2] = v.z - P.pos.z; if (this.state) this.state.needsUpdate = true;
    const T = this.tail!; { const a = T.attributes.iA as THREE.InstancedBufferAttribute, c = T.attributes.iC as THREE.InstancedBufferAttribute, k = this.tailI++ % TAILS, C = (this.objs[0].geometry.attributes.iCol as THREE.InstancedBufferAttribute).array; a.setXYZW(k, d[r], d[r + 1], d[r + 2], now); c.setXYZW(k, C[i * 3], C[i * 3 + 1], C[i * 3 + 2], this.chain); a.needsUpdate = c.needsUpdate = true; }
    if (now - this.plT > 0.26) { this.plT = now; this.pl[this.plI++ % PLUCKS].set(this.along[i], now, Math.min(0.30, 0.13 + P.speed * 0.0016), p); }
    P.addFlow(0.018); ctx.events.emit('spark', { chain: this.chain, index: i }); ctx.audio.play('spark', { note: this.chain, pos: v }); if (this.chain % 8 === 0) ctx.input.rumble(0, 0.35, 40);
    if (this.left[p] === 0) { ctx.events.emit('sparkPathDone', { index: p }); ctx.audio.play('shimmer'); P.addFlow(0.25); }
  }
}
const _c = new THREE.Color();
