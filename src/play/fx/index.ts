import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../../core/types';
import { clamp, damp, lerp, TAU } from '../../core/math';
import { fxMaterial } from '../../core/scene-kit';
import { BESIDE, depthUniform, frameUniform, shareSong, T_GLSL } from './glsl';
import { Song } from './song';
import { glowOf } from './vignettes';

const FIGS = 20, BURST = 2; const V = () => new THREE.Vector3(), a0 = V(), a1 = V(), a2 = V(), a3 = V(), col = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), GOLD: [number, number, number] = [1, 0.52, 0.15];
/** ground kinds as the burst shader knows them */
const KINDS: Record<string, number> = { stone: 0, ice: 1, light: 2, water: 3, sand: 4, grass: 5 };
const SONG_COL: Partial<Record<RealmId, [number, number, number]>> = { nave: [1, 0.30, 0.62], sea: [0.42, 0.86, 1], garden: [0.86, 1, 0.42], dunes: [1, 0.55, 0.20] };
/** kinds of drawn figures: 0 ring that stays with the rider, 1 rose, 2 shock ring, 3 trick, 4 great rose of an awakening */
const enum F { Ring, Rose, Shock, Trick, Great }

/** strips: x runs along the line 0..1, y is the side */
function strip(n: number) { const p: number[] = [], ix: number[] = []; for (let i = 0; i <= n; i++) { p.push(i / n, -1, 0, i / n, 1, 0); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; }
const seeds = (g: THREE.InstancedBufferGeometry, n: number, k = 1) => { const a = new Float32Array(n * 4); let s = 12345 * k; const R = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff); for (let i = 0; i < a.length; i++) a[i] = R(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; };
const HAIR = `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }`;
/** the same line with body: on a bright sky gold must stay gold */
const WIRE = `${T_GLSL} varying vec4 vC; varying vec2 vD; void main(){ gl_FragColor=vC*t_hair(vD.x,vD.y); }`;
const OFF = 'gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec2(0.0);';

/** Light that answers the rider: the song, the surge, landings, tricks, the flow, the hour of an awakening. */
export class Fx {
  private realm: Realm | null = null; private objs: THREE.Mesh[] = []; private wired = false;
  private figs!: THREE.InstancedBufferGeometry; private figI = 0; private figEnd = -1; private mFig!: THREE.Mesh; private song: Song | null = null; private mStreak!: THREE.Mesh; private mLand!: THREE.Mesh; private mBurst!: THREE.Mesh;
  
  private surge = { value: new THREE.Vector4(0, -100, 0, 0) }; // sustained strength, time of the last release, speed, flow
  private vel = { value: V() }; private fw = { value: V() }; private up = { value: V().set(0, 1, 0) };
  private landP = Array.from({ length: BURST }, () => new THREE.Vector4(0, 0, 0, -100)); private landN = Array.from({ length: BURST }, () => new THREE.Vector4(0, 1, 0, 0)); private landV = Array.from({ length: BURST }, () => new THREE.Vector4()); private landI = 0; private landC = Array.from({ length: BURST }, () => V());
  private rite: { at: number; id: RealmId } | null = null; private flow = 0; private s = 0;
  /** 0..1, set by a realm through `ctx.fx.quiet`: 1 = the air stays empty (no speed lines, no vapour, no wind), for stillness and for black. Every world begins with 0. */
  quiet = 0;
  constructor(private ctx: Ctx) { shareSong(ctx.U); (ctx as any).fx = this; }
  private get now() { return this.ctx.U.uTime.value; }

  attach(r: Realm) {
    this.detach(); this.realm = r; this.quiet = 0; this.wire(); const { ctx } = this, U = ctx.U, lv = ctx.quality.level, dn = ctx.quality.density; shareSong(U, r.id);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, order: number, name: string) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.name = name; o.visible = false; r.fx.add(o); this.objs.push(o); return o; };
    const tLin = depthUniform(ctx), tPrev = frameUniform(ctx); const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; };

    // ---------------------------------------------------------------- drawn figures: rings, roses, arcs
    this.figs = strip(lv >= 2 ? 256 : 144); for (const k of ['iP', 'iX', 'iY', 'iC', 'iE', 'iV']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(FIGS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.figs.setAttribute(k, a); } (this.figs.attributes.iP as THREE.InstancedBufferAttribute).array.fill(-100); this.figs.instanceCount = FIGS;
    this.mFig = put(this.figs, fxMaterial(U, { name: 'fxFigures', blend: 'premul', vertex: /* glsl */ `${T_GLSL}${BESIDE}
      attribute vec4 iP,iX,iY,iC,iE,iV; varying vec4 vC; varying vec2 vD;
      vec3 fig(float u, float a, float life, out float b, out float w){ int kind=int(iX.w+0.5); vec3 X=iX.xyz, Y=iY.xyz, Z=cross(X,Y); float th=u*L_TAU, R=iY.w, k=clamp(a/life,0.0,1.0); vec3 c=iP.xyz+iV.xyz*a; b=1.0; w=0.014;
        if(kind==0){ float e=1.0-pow(1.0-k,3.0); float r=R*(0.30+0.70*e); b=pow(1.0-k,1.6)*smoothstep(0.0,0.05,a)*4.2*(0.72+0.28*sin(th*3.0+a*6.0)); return c+(X*cos(th)+Y*sin(th))*r; }
        if(kind==1||kind==4){ float o=1.0-exp(-a*(kind==1?2.7:0.85)), bud=1.0-smoothstep(0.0,0.9,a/(kind==1?1.1:3.6)); float p=iE.x>0.5?0.5+0.5*cos((th+iE.w)*iE.x):1.0; float q=1.0-iE.y+iE.y*p, r=R*o*q; float tw=(1.0-o)*1.4; float z=R*(0.62*bud*q*q-0.10*p*(1.0-bud)); b=smoothstep(0.0,0.10*life,a)*pow(1.0-k,1.4)*(kind==1?1.9:1.7)*(0.62+0.38*p)*(1.0+1.8*exp(-l_sq((fract(th/L_TAU+a*0.35)-0.5)*9.0))); w=kind==1?0.020:0.0013*R; return c+(X*cos(th+tw)+Y*sin(th+tw))*r+Z*z; }
        if(kind==2){ const float T0=0.13; float r=a<T0?mix(R*0.95,R*0.10,l_sq(a/T0)):R*(0.10+2.1*(1.0-exp(-(a-T0)*4.6))); b=a<T0?1.5*a/T0:4.6*exp(-(a-T0)*6.0); w=0.022; return c+(X*cos(th)+Y*sin(th))*r-Z*(a<T0?0.0:(a-T0)*3.0); }
        { /* a trick leaves the line that the tip of the board drew */ float dur=iE.x, lag=a-u*dur, dir=iE.y, sp=iE.z; float ang=u*L_TAU*dir; b=lag<0.0?0.0:3.4*exp(-lag*3.0)*smoothstep(0.0,0.06,u)*smoothstep(1.0,0.90,u)*(1.0+2.0*exp(-lag*22.0)); w=mix(0.052,0.010,smoothstep(0.0,0.55,lag)); float sp0=length(uFxVel); return uPlayer+uFxUp*(sp+0.5*lag*step(sp,0.5))+(X*cos(ang)+Y*sin(ang))*R*(1.0+0.35*lag)-uFxVel/max(sp0,1.0)*min(sp0*0.5,4.2)*lag; } }
      uniform vec3 uFxUpDummy;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vD=vec2(0.0); float a=uTime-iP.w-max(iV.w,0.0); if(iP.w<0.0||a<0.0||a>iC.w) return; float b,w,b2,w2; float u=position.x; vec3 p=fig(u,a,iC.w,b,w), n=fig(u+0.004,a,iC.w,b2,w2); /* a dark stretch has no width; it never leaves its place */ float on=step(0.004,b); vec4 q=uViewProjJ*vec4(p,1.0), r=uViewProjJ*vec4(n,1.0); float px=max(w*t_ppm(q.w),iX.w>0.5&&iX.w<1.5||iX.w>3.5?1.3:0.0), hw=t_half(px)*smoothstep(0.15,0.8,q.w)*on; vC=leaf(iC.rgb,b*on*smoothstep(0.3,2.5,q.w),beside(q,hw+8.0)); vD=vec2(position.y*hw,px); gl_Position=t_push(q,r,position.y*hw); }`.replace('uniform vec3 uFxUpDummy;', '').replace('vec3 fig(', 'uniform vec3 uFxUp,uFxVel;\n      vec3 fig('), uniforms: { uFxUp: this.up, uFxVel: this.vel, tPrev }, fragment: WIRE }), 24, 'fxFigures');

    this.song = new Song(ctx, r); r.fx.add(this.song.mesh); if (this.song.flares) r.fx.add(this.song.flares);

    // ---------------------------------------------------------------- the air at speed: particles that stand still in the world
    { const g = strip(1); seeds(g, Math.round(300 * dn), 3);
      this.mStreak = put(g, fxMaterial(U, { name: 'fxStreaks', uniforms: { uSurge: this.surge, uFxVel: this.vel }, vertex: /* glsl */ `${T_GLSL}
        attribute vec4 iR; uniform vec4 uSurge; uniform vec3 uFxVel; varying vec3 vC; varying vec2 vD;
        void main(){ ${OFF} const float B=78.0; vec3 q=mod(iR.xyz*B-uCam,B)-B*0.5; vec3 p=uCam+q; float sp=length(uFxVel); vec3 d=uFxVel/max(sp,1.0); float L=clamp(sp*0.030,0.25,7.0)*(0.6+0.8*iR.w); vec4 a=uViewProjJ*vec4(p-d*L*0.5,1.0), b=uViewProjJ*vec4(p+d*L*0.5,1.0); if(a.w<0.6||b.w<0.6) return; vec4 c=uViewProjJ*vec4(p,1.0); float r=length(c.xy/c.w); /* only where the picture ends */ float e=smoothstep(0.80,1.18,r); float D=length(q); float k=uSurge.x*e*smoothstep(B*0.5,B*0.30,D)*smoothstep(2.0,7.0,D); if(k<0.01) return; float px=0.014*t_ppm(c.w), hw=t_half(px); vC=mix(vec3(1.0,0.74,0.46),vec3(0.70,0.83,1.0),step(0.45,fract(iR.w*7.3)))*k*(0.9+2.4*pow(fract(iR.w*31.7),3.0))*(0.35+0.65*position.x); vD=vec2(position.y*hw,px); gl_Position=position.x<0.5?t_push(a,b,position.y*hw):t_push(b,a,-position.y*hw); }`, fragment: HAIR }), 26, 'fxStreaks'); }

    // ---------------------------------------------------------------- a landing: a line that hugs the ground, and what the ground gives back
    { const g = new THREE.InstancedBufferGeometry(), bx = new THREE.BoxGeometry(2, 2, 2); g.setIndex(bx.index); g.setAttribute('position', bx.attributes.position); g.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array([0, 1]), 1)); g.instanceCount = BURST; const LU = { uLP: { value: this.landP }, uLN: { value: this.landN }, uLV: { value: this.landV }, uLC: { value: this.landC } };
      this.mLand = put(g, fxMaterial(U, { name: 'fxLand', depthTest: false, side: THREE.BackSide, uniforms: { ...LU, tLinC: tLin }, vertex: /* glsl */ `attribute float iS; uniform vec4 uLP[${BURST}]; varying float vS; void main(){ vS=iS; int i=int(iS+0.5); float a=uTime-uLP[i].w; gl_Position=a<0.0||a>1.5?vec4(2.0,2.0,2.0,1.0):uViewProjJ*vec4(uLP[i].xyz+position*17.0,1.0); }`, fragment: /* glsl */ `${T_GLSL} uniform sampler2D tLinC; uniform vec4 uLP[${BURST}],uLN[${BURST}]; uniform vec3 uLC[${BURST}]; varying float vS;
        void main(){ int i=int(vS+0.5); vec4 P=uLP[i], N=uLN[i]; float a=uTime-P.w; vec2 uv=gl_FragCoord.xy/uRes; float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; vec3 w=(uInvView*vec4(l_viewFromLin(uv,min(z,1.0e4),uProjInv),1.0)).xyz; vec3 e=w-P.xyz; float h=dot(e,N.xyz); vec3 t=e-N.xyz*h; float r=length(t); float R=(6.0+10.0*N.w)*(1.0-exp(-a*4.2)); float fr=max(fwidth(r),1e-4); if(z>9e8||abs(h)>2.6||fr>2.0) discard; vec3 X=normalize(cross(N.xyz,vec3(0.31,0.17,0.93))); float an=atan(dot(t,cross(N.xyz,X)),dot(t,X)); float wob=R*(1.0+0.012*sin(an*8.0)); float x=r-wob; float ln=exp(-l_sq(x/max(fr*0.9,0.030)))*min(1.0,0.055/fr+0.2)+0.35*exp(-l_sq((r-wob*0.80)/max(fr*0.9,0.02)))*min(1.0,0.03/fr+0.1); float ray=pow(l_n2(vec2(an*2.3,0.37),0.0).g,4.0)*exp(-max(-x,0.0)*0.8)*step(x,0.0)*0.7; float fade=exp(-a*4.0)*smoothstep(2.6,0.8,abs(h))*smoothstep(0.0,0.03,a); vec3 c=mix(uLC[i],vec3(1.0,0.86,0.66),0.35)*(ln*3.6+ray*exp(-a*3.0))*(0.35+0.65*N.w); c+=uLC[i]*exp(-r*r*0.9)*exp(-a*11.0)*1.6*N.w; gl_FragColor=vec4(c*fade,0.0); }` }), 22, 'fxLand');
      const b = strip(1), n = Math.round(150 * dn); seeds(b, n * BURST, 7); const s = new Float32Array(n * BURST); for (let i = 0; i < s.length; i++) s[i] = i % BURST; b.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 1));
      this.mBurst = put(b, fxMaterial(U, { name: 'fxBurst', blend: 'premul', uniforms: { ...LU, tPrev }, vertex: /* glsl */ `${T_GLSL}${BESIDE}
        attribute vec4 iR; attribute float iS; uniform vec4 uLP[${BURST}],uLN[${BURST}],uLV[${BURST}]; uniform vec3 uLC[${BURST}]; varying vec4 vC; varying vec2 vD;
        vec3 at(float t, vec3 v, float g, float k, vec3 up){ return v*(1.0-exp(-t*k))/k-up*g*0.5*t*t*exp(-t*0.2); }
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vD=vec2(0.0); int i=int(iS+0.5); vec4 P=uLP[i], N4=uLN[i]; float a=uTime-P.w, K=uLV[i].w, s=N4.w; vec3 N=N4.xyz; bool stone=K<0.5, ice=K>0.5&&K<1.5, lite=K>1.5&&K<2.5, own=K>2.5; if(own&&iR.w>0.30) return; if(iR.x>0.35+s) return; float life=(stone?0.35+0.75*iR.y:ice?0.7+1.1*iR.y:0.6+0.9*iR.y); if(a<0.0||a>life) return;
          vec3 X=normalize(cross(N,vec3(0.31,0.17,0.93))), Y=cross(N,X); float an=iR.z*L_TAU, el=mix(0.10,1.15,iR.w*iR.w); float v0=(stone?9.0:ice?6.0:4.5)*(0.35+0.9*fract(iR.w*7.7))*(0.5+0.9*s); v0*=stone?1.25:1.0; vec3 v=(X*cos(an)+Y*sin(an))*cos(el)*v0+N*sin(el)*v0*1.15+uLV[i].xyz*(stone?0.42:0.30)*(0.4+0.6*fract(iR.x*5.1)); float g=stone?13.0:ice?3.2:own?-0.6:0.4, k=stone?1.6:2.6; vec3 p=at(a,v,g,k,N); float dt=(stone?0.009+0.012*iR.x:lite?0.07:0.012)*(1.0-0.5*a/life); vec3 q=at(max(a-dt,0.0),v,g,k,N);
          if(lite){ p+=l_curl((P.xyz+p)*0.05).xyz*a*1.6; q+=l_curl((P.xyz+q)*0.05).xyz*(a-dt)*1.6; } float hp=dot(p,N); if(hp<0.02){ float d=0.02-hp; p+=N*d; } p+=P.xyz+N*0.05; q+=P.xyz+N*0.05; vec4 A=uViewProjJ*vec4(p,1.0), B=uViewProjJ*vec4(q-N*0.004,1.0); if(A.w<0.5||B.w<0.5) return; float u=a/life; vec3 c;
          if(stone) c=mix(vec3(1.0,0.62,0.24),vec3(1.0,0.26,0.05),u)*(3.0+7.0*exp(-a*9.0))*pow(1.0-u,1.4)*(0.35+0.65*fract(iR.z*13.3)); else if(ice){ float tw=pow(0.5+0.5*sin(uTime*(14.0+22.0*iR.x)+iR.z*50.0),10.0); c=mix(vec3(0.85,0.94,1.0),l_spectrum(iR.y)*1.6,0.45)*(0.25+6.0*tw)*(1.0-u); } else c=mix(uLC[i],vec3(1.0,0.80,0.52),0.5)*2.6*(1.0-u)*smoothstep(0.0,0.08,a)*(own?0.6:1.0);
          float px=(stone?0.0085:0.008)*t_ppm(A.w), hw=t_half(px); vC=vec4(c*(0.08+0.92*l_sq(1.0-position.x))*mix(1.0,beside(A,hw+7.0),0.9),0.0); vD=vec2(position.y*hw,px); gl_Position=position.x<0.5?t_push(A,B,-position.y*hw):t_push(B,A,position.y*hw); }`, fragment: WIRE }), 23, 'fxBurst'); }
  }
  detach() { for (const o of this.objs) { o.parent?.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this.objs.length = 0; this.song?.dispose(); this.song = null; this.realm = null; this.rite = null; }

  /** one drawn line. e = petals, depth, -, phase; delay in seconds */
  private fig(kind: F, c: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, size: number, rgb: [number, number, number], life: number, e: [number, number, number, number], v: THREE.Vector3 | null, delay = 0) {
    const g = this.figs.attributes as Record<string, THREE.InstancedBufferAttribute>, i = this.figI++ % FIGS; g.iP.setXYZW(i, c.x, c.y, c.z, this.now); g.iX.setXYZW(i, x.x, x.y, x.z, kind); g.iY.setXYZW(i, y.x, y.y, y.z, size); g.iC.setXYZW(i, rgb[0], rgb[1], rgb[2], life); g.iE.setXYZW(i, ...e); g.iV.setXYZW(i, v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, delay); for (const k in g) if (k !== 'position') g[k].needsUpdate = true; this.figEnd = Math.max(this.figEnd, this.now + life + delay);
  }
  /** x, y spanning the plane across `n` */
  private plane(n: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3) { x.crossVectors(Math.abs(n.y) > 0.97 ? a3.set(1, 0, 0) : UP, n).normalize(); y.crossVectors(n, x).normalize(); }
  /** a rose: rings and petals that open one after the other */
  private rose(kind: F, c: THREE.Vector3, n: THREE.Vector3, R: number, rgb: [number, number, number], life: number) {
    this.plane(n, a1, a2); const g = GOLD, h = TAU / 16, h2 = TAU / 24, L = (r: number, col: [number, number, number], foils: number, depth: number, ph: number, late: number, l = 1) => this.fig(kind, c, a1, a2, R * r, col, life * l, [foils, depth, 0, ph], null, late);
    // bands of twelve and eight waves laid through each other, as an engraver would turn them; rings between
    L(1.06, g, 0, 0, 0, 0.20); L(1.0, g, 12, 0.32, 0, 0.12); L(1.0, g, 12, 0.32, h2, 0.12); L(0.63, rgb, 8, 0.40, 0, 0.05, 0.92); L(0.63, rgb, 8, 0.40, h, 0.05, 0.92); L(0.36, g, 0, 0, 0, 0.02, 0.85); L(0.33, rgb, 8, 0.60, 0, 0, 0.8); L(0.33, rgb, 8, 0.60, h, 0, 0.8); L(0.12, g, 0, 0, 0, 0, 0.8);
  }
  private songColour(): [number, number, number] { return SONG_COL[this.realm?.id as RealmId] ?? [0.86, 0.90, 1]; }

  private wire() {
    if (this.wired) return; this.wired = true; const { ctx } = this, on = ctx.events.on.bind(ctx.events), P = ctx.player; const live = () => !!this.realm && this.objs.length > 0;
    on('pulse', () => { if (live()) this.song?.born(); });
    on('sparkPathDone', () => { if (!live()) return; const sp = P.speed; a0.copy(P.vel); if (a0.lengthSq() < 9) a0.copy(P.fwd); a0.normalize(); const R = 8 + Math.min(sp * 0.16, 22); /* it opens on the way and he rides through its lower petals */ const c = P.body.clone().addScaledVector(a0, 12 + sp * 1.25).addScaledVector(P.up, 1.5 + R * 0.55); this.rose(F.Rose, c, a0.clone(), R, this.songColour(), 2.8); });
    on('surge', e => { if (!live() || !e.on) return; this.surge.value.y = this.now; a0.copy(P.vel); if (a0.lengthSq() < 4) a0.copy(P.fwd); a0.normalize(); this.plane(a0, a1, a2); this.fig(F.Shock, a3.copy(P.body).addScaledVector(P.up, 0.95).clone(), a1, a2, 2.6, [1, 0.58, 0.22], 1.0, [0, 0, 0, 0], a0.copy(P.vel).multiplyScalar(0.97)); });
    on('land', e => { if (!live()) return; const s = clamp((e.speed - 4) / 24); if (s <= 0.01) return; const k = this.landI++ % BURST; const gr = P.ground; const kind = KINDS[e.kind] ?? 2; a0.copy(P.pos); if (gr && Math.abs(gr.y - a0.y) < 6) a0.y = gr.y; this.landP[k].set(a0.x, a0.y, a0.z, this.now); const n = gr?.n ?? P.up; this.landN[k].set(n.x, n.y, n.z, 0.25 + 0.75 * s); this.landV[k].set(P.vel.x, P.vel.y * 0.2, P.vel.z, kind); const c = kind === 0 ? GOLD : kind === 1 ? ([0.72, 0.90, 1] as const) : kind === 3 ? ([0.50, 0.85, 1] as const) : kind === 5 ? ([0.95, 0.90, 0.45] as const) : ([1, 0.72, 0.40] as const); this.landC[k].set(c[0], c[1], c[2]); });
    on('trick', e => { if (!live()) return; const T = P.trick, dur = T?.dur ?? 0.8, dir = e.dir || 1; a0.copy(P.fwd); if (e.type === 'roll') { a1.crossVectors(P.fwd, P.up).normalize(); a2.copy(P.up); } else if (e.type === 'flip') { a1.copy(P.fwd); a2.copy(P.up); } else { a1.copy(P.fwd); a2.crossVectors(P.fwd, P.up).normalize(); } this.fig(F.Trick, a3.set(0, 0, 0).clone(), a1, a2, 1.45, [1, 0.62, 0.24], dur + 0.9, [dur, dir, e.type === 'roll' || e.type === 'flip' ? 0.95 : 0.14, 0], null); });
    on('awakenStart', e => { const r = this.realm; if (!r) return; const dur = Math.max(4, r.awakenDuration), drop = clamp((r as any).dropAt ?? 0.36, 0.05, 0.95) * dur; this.rite = { at: this.now + drop, id: e.id as RealmId }; });
  }

  update(dt: number) {
    if (!this.realm || !this.objs.length) return; const { ctx } = this, P = ctx.player, now = this.now, S = this.surge.value; const k = dt > 0 ? damp(dt, 0.16) : 0;
    this.up.value.copy(P.up); this.vel.value.copy(P.vel); a0.copy(P.vel); if (a0.lengthSq() > 9) this.fw.value.copy(a0.normalize()); else this.fw.value.copy(P.fwd);
    const cruise = this.realm.physics.cruise || 30; this.s += (P.surge * clamp(P.speed / (cruise * 1.15)) - this.s) * k; this.flow += (clamp((P.flow - 0.82) / 0.12) * clamp(P.speed / 14) - this.flow) * (dt > 0 ? damp(dt, 0.6) : 0); const loud = 1 - clamp(this.quiet); S.x = this.s * loud; S.z = P.speed; S.w = this.flow * loud;
    this.song?.update(dt); this.mFig.visible = now < this.figEnd; this.mStreak.visible = S.x > 0.03; const lt = Math.min(now - this.landP[0].w, now - this.landP[1].w); this.mLand.visible = lt >= 0 && lt < 1.5; this.mBurst.visible = lt >= 0 && lt < 2;
    if (this.rite && now >= this.rite.at) { const r = this.realm, id = this.rite.id; this.rite = null; const h = r.heart?.position ?? P.pos; const cam = ctx.camera.position; a0.copy(cam).sub(h); const D = Math.max(12, a0.length()); a0.normalize(); const g = glowOf(id), m = Math.max(g.x, g.y, g.z); this.rose(F.Great, h.clone().addScaledVector(a0, D * 0.12), a0.clone(), lerp(6, D * 0.42, 0.9), [g.x / m, g.y / m, g.z / m], 6.5); /* and the song goes out from the heart */ const u = ctx.U.uPulse.value; let k = 0; for (let i = 1; i < 4; i++) if (u[i].w < u[k].w) k = i; u[k].set(h.x, h.y, h.z, now); this.song?.born(h); }
  }
}
