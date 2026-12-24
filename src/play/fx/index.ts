import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../../core/types';
import { clamp, damp, lerp, TAU } from '../../core/math';
import { fxMaterial } from '../../core/scene-kit';
import { BESIDE, depthUniform, frameUniform, shareSong, T_GLSL } from './glsl';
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
  private figs!: THREE.InstancedBufferGeometry; private figI = 0; private figEnd = -1; private mFig!: THREE.Mesh; private mSong!: THREE.Mesh; private mStreak!: THREE.Mesh; private mCone!: THREE.Mesh; private mLand!: THREE.Mesh; private mBurst!: THREE.Mesh; private mWind!: THREE.Mesh;
  private axes = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1, 1)); private songEnd = -1;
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

    // ---------------------------------------------------------------- the song: a sphere of soap film with a rose of standing waves in it
    this.mSong = put(tri(), fxMaterial(U, { name: 'fxSong', blend: 'premul', depthTest: false, defines: lv >= 2 ? { REFRACT: '' } : {}, uniforms: { tLinC: tLin, tPrev, uAx: { value: this.axes } }, vertex: 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }', fragment: /* glsl */ `${T_GLSL}
      uniform sampler2D tLinC,tPrev; uniform vec4 uAx[4];
      /* standing waves on the sphere: eight petals against slow rings. returns the line where they cancel */
      float cym(vec3 n, vec3 A, float a, float px){ float ct=clamp(dot(n,A),-1.0,1.0), th=acos(ct); vec3 X=normalize(cross(A,vec3(0.13,0.98,0.09))), Y=cross(A,X); float ph=atan(dot(n,Y),dot(n,X)); float open=0.10+1.45*(1.0-exp(-a*2.2)); float s=th/open; if(s>1.25) return 0.0; float st=max(sin(th),0.02); float M=17.0/open; float k=0.95*smoothstep(0.06,0.45,s); float f=cos(8.0*ph)*k+cos(M*th-a*2.0); vec2 g=vec2(M*sin(M*th-a*2.0),8.0*sin(8.0*ph)*k/st); float w=max(length(g),1.5); float d=abs(f)/w/px; float ln=exp(-d*d*0.9); float pet=0.76+0.24*pow(abs(cos(4.0*ph)),0.6), pe2=0.76+0.24*pow(abs(sin(4.0*ph)),0.6); float rim=exp(-l_sq((s-pet)*open/px*0.8))*1.6+exp(-l_sq((s-pe2*0.60)*open/px*0.8))+0.8*exp(-l_sq((s-pet*0.30)*open/px*0.8)); return (ln*0.26*smoothstep(1.02,0.80,s/pet)+rim)*smoothstep(0.02,0.08,s); }
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; vec3 rd=l_rayDir(uv,uInvViewProj,uCam); float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; bool sky=z>9e8; vec3 w=(uInvView*vec4(l_viewFromLin(uv,min(z,5.0e4),uProjInv),1.0)).xyz; float zd=sky?1e9:distance(w,uCam); float pa=2.0*uCamNF.z/uRes.y;
        vec4 X; for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; X[i]=(uPulse[i].w<0.0||a<0.0||a>2.6)?1e6:distance(w,uPulse[i].xyz+vec3(0.0,0.9,0.0))-T_SONG*a; } vec4 g0=vec4(pa*min(zd,1e4)); vec4 fw=clamp(fwidth(X),g0,g0*5.0); /* at the edges of grass and leaves the distance jumps: without a ceiling every blade gets a white outline */
        vec3 add=vec3(0.0); float cover=0.0; vec2 off=vec2(0.0);
        for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; if(uPulse[i].w<0.0||a<0.0||a>2.2) continue; vec3 c=uPulse[i].xyz+vec3(0.0,0.9,0.0); float R=T_SONG*a+0.35, fade=exp(-a*2.1)*smoothstep(0.0,0.03,a);
          /* where the skin touches the world */ if(!sky){ float x=X[i], f=fw[i]; float ln=exp(-l_sq(x/max(f*0.85,0.05)))*min(1.0,0.10/f+0.22)+0.40*exp(-l_sq((x+0.75)/max(f,0.05)))*min(1.0,0.06/f)+0.22*exp(-l_sq((x+1.35)/max(f,0.05)))*min(1.0,0.05/f); float cross0=0.0; for(int j=0;j<4;j++) if(j!=i) cross0+=exp(-l_sq(X[j]*0.45)); add+=mix(vec3(1.0,0.72,0.40),vec3(0.80,0.92,1.0),0.35)*ln*fade*1.9*(1.0+cross0*2.2)*uAx[i].w; }
          vec3 o=uCam-c; float b=dot(o,rd), D=b*b-dot(o,o)+R*R; if(D<=0.0) continue; float q=sqrt(D);
          for(int s=0;s<2;s++){ float t=s==0?-b-q:-b+q; if(t<0.35||t>zd) continue; vec3 p=uCam+rd*t, n=(p-c)/R; float ca=abs(dot(n,rd)); float limb=pow(1.0-ca,4.0); float soft=smoothstep(0.0,0.8+R*0.03,zd-t); float px=max(pa*t/R/max(ca,0.2),1e-4); float cy=cym(n,uAx[i].xyz,a,px)*min(1.0,0.0035/px+0.25); float inter=0.0; for(int j=0;j<4;j++){ if(j==i) continue; float aj=uTime-uPulse[j].w; if(uPulse[j].w<0.0||aj<0.0||aj>2.2) continue; float x=distance(p,uPulse[j].xyz+vec3(0.0,0.9,0.0))-T_SONG*aj; inter+=exp(-l_sq(x/(0.10+t*pa*1.2)))*1.4+0.35*exp(-abs(x)*0.35)*(0.5+0.5*cos(x*5.0)); }
            vec3 film=l_thinFilm(ca,210.0+260.0*l_n2(n.xy*0.35+a*0.2,0.0).r+120.0*limb,1.33); float near=smoothstep(0.4,2.2,t); add+=(film*(0.012+0.85*limb)+mix(vec3(1.0,0.60,0.24),film*1.5,0.12+0.5*limb)*(cy*1.15+inter*0.8))*fade*soft*near*uAx[i].w; vec3 vn=mat3(uViewMat)*n; float bend=(0.012+0.05*limb)*fade*soft*near; off+=vn.xy*bend*(s==0?1.0:-1.0); cover=max(cover,clamp(bend*30.0,0.0,0.9)); } }
        #ifdef REFRACT
          if(cover>0.01){ vec2 u2=uv+off*vec2(uRes.y/uRes.x,1.0); vec3 r=min(textureLod(tPrev,clamp(u2,vec2(0.001),vec2(0.999)),0.0).rgb,vec3(40.0)); gl_FragColor=vec4(r*cover+add,cover); return; }
        #endif
        gl_FragColor=vec4(add,0.0); }` }), 30, 'fxSong');

    // ---------------------------------------------------------------- the air at speed: particles that stand still in the world
    { const g = strip(1); seeds(g, Math.round(300 * dn), 3);
      this.mStreak = put(g, fxMaterial(U, { name: 'fxStreaks', uniforms: { uSurge: this.surge, uFxVel: this.vel }, vertex: /* glsl */ `${T_GLSL}
        attribute vec4 iR; uniform vec4 uSurge; uniform vec3 uFxVel; varying vec3 vC; varying vec2 vD;
        void main(){ ${OFF} const float B=78.0; vec3 q=mod(iR.xyz*B-uCam,B)-B*0.5; vec3 p=uCam+q; float sp=length(uFxVel); vec3 d=uFxVel/max(sp,1.0); float L=clamp(sp*0.030,0.25,7.0)*(0.6+0.8*iR.w); vec4 a=uViewProjJ*vec4(p-d*L*0.5,1.0), b=uViewProjJ*vec4(p+d*L*0.5,1.0); if(a.w<0.6||b.w<0.6) return; vec4 c=uViewProjJ*vec4(p,1.0); vec2 s=c.xy/c.w*vec2(uRes.x/uRes.y,1.0); float r=length(s); float e=smoothstep(0.34,1.05,r); float D=length(q); float k=uSurge.x*e*smoothstep(B*0.5,B*0.30,D)*smoothstep(2.0,7.0,D); if(k<0.01) return; float px=0.014*t_ppm(c.w), hw=t_half(px); vC=mix(vec3(1.0,0.74,0.46),vec3(0.70,0.83,1.0),step(0.45,fract(iR.w*7.3)))*k*(0.9+2.4*pow(fract(iR.w*31.7),3.0))*(0.35+0.65*position.x); vD=vec2(position.y*hw,px); gl_Position=position.x<0.5?t_push(a,b,position.y*hw):t_push(b,a,-position.y*hw); }`, fragment: HAIR }), 26, 'fxStreaks'); }

    // ---------------------------------------------------------------- release of a surge: a double cone of vapour that is made of light
    { const p: number[] = [], ix: number[] = [], A = 72, H = 10; for (let c = 0; c < 2; c++) for (let i = 0; i <= H; i++) for (let j = 0; j <= A; j++) { p.push(j / A, i / H, c); if (i && j) { const k = c * (H + 1) * (A + 1) + i * (A + 1) + j; ix.push(k, k - 1, k - A - 1, k - 1, k - A - 2, k - A - 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
      this.mCone = put(g, fxMaterial(U, { name: 'fxCone', uniforms: { uSurge: this.surge, uFxF: this.fw, uFxUp: this.up }, vertex: /* glsl */ `uniform vec4 uSurge; uniform vec3 uFxF,uFxUp; varying vec3 vW,vN; varying vec4 vQ;
        void main(){ float a=uTime-uSurge.y-0.13; vec3 F=uFxF, X=normalize(cross(F,uFxUp)), Y=cross(X,F); float c=position.z, h=position.y, th=position.x*L_TAU; float o=1.0-exp(-max(a,0.0)*(c<0.5?6.5:5.0)); float len=mix(c<0.5?5.2:8.5,0.6,1.0-o), tn=(c<0.5?0.62:0.30)*(0.35+0.65*o); vec3 A=uPlayer+uFxUp*0.95+F*(c<0.5?1.7:0.5); vec3 rd=X*cos(th)+Y*sin(th); float r=0.14+h*len*tn; vW=A-F*h*len+rd*r; vN=normalize(rd+F*tn); vQ=vec4(position.x,h,c,a); gl_Position=a<0.0?vec4(2.0,2.0,2.0,1.0):uViewProjJ*vec4(vW,1.0); }`, fragment: /* glsl */ `varying vec3 vW,vN; varying vec4 vQ;
        void main(){ vec3 V=normalize(uCam-vW); float nv=abs(dot(normalize(vN),V)); float a=vQ.w; float limb=pow(1.0-nv,3.0); float n=l_n2(vec2(vQ.x*2.0+vQ.z*0.37,vQ.y*0.22-a*1.1),0.0).r, f=l_n2(vec2(vQ.x*9.0,vQ.y*0.10-a*0.6+vQ.z*0.5),0.0).g; float edge=exp(-vQ.y*2.2)*smoothstep(0.0,0.05,vQ.y)*smoothstep(1.0,0.55,vQ.y); float b=(limb*0.9*(0.4+n)+pow(f,5.0)*1.6)*edge*exp(-a*5.2); gl_FragColor=vec4(mix(vec3(0.80,0.90,1.0),vec3(1.0,0.72,0.42),vQ.z*0.6+0.3*n)*b*1.25*smoothstep(0.5,2.5,distance(uCam,vW)),0.0); }` }), 25, 'fxCone'); }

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

    // ---------------------------------------------------------------- full flow: the air draws itself around the rider
    { const g = strip(lv >= 2 ? 56 : 32); seeds(g, lv >= 2 ? 9 : 5, 11);
      this.mWind = put(g, fxMaterial(U, { name: 'fxWind', uniforms: { uSurge: this.surge, uFxF: this.fw, uFxUp: this.up }, vertex: /* glsl */ `${T_GLSL}
        attribute vec4 iR; uniform vec4 uSurge; uniform vec3 uFxF,uFxUp; varying vec3 vC; varying vec2 vD;
        vec3 line(float u){ float s=mix(9.0,-17.0,u); float w=l_n2(vec2(s*0.012+uTime*uSurge.z*0.006+iR.x*7.0,iR.y),0.0).r-0.5; float r0=0.75+1.7*iR.z, a=iR.x*L_TAU+s*0.075*(iR.w<0.5?-1.0:1.0)+w*1.5; float r=sqrt(r0*r0+1.35*exp(-s*s*0.10))+w*0.7; vec3 X=normalize(cross(uFxF,uFxUp)), Y=cross(X,uFxF); return uPlayer+uFxUp*1.05+uFxF*s+(X*cos(a)+Y*sin(a))*r; }
        void main(){ ${OFF} float u=position.x; vec3 p=line(u), n=line(u+0.006); vec4 q=uViewProjJ*vec4(p,1.0), r=uViewProjJ*vec4(n,1.0); float run=fract(uTime*(0.25+uSurge.z*0.011)*(0.8+0.4*iR.w)+iR.y*5.0)*1.9-0.45; float d=u-run; float k=smoothstep(-0.42,0.0,d)*smoothstep(0.03,0.0,d); k*=smoothstep(0.0,0.10,u)*smoothstep(1.0,0.75,u)*uSurge.w; float px=0.007*t_ppm(q.w), hw=t_half(px)*smoothstep(0.4,1.2,q.w); vC=mix(vec3(0.82,0.91,1.0),vec3(1.0,0.76,0.46),iR.w)*k*0.75*smoothstep(1.0,4.0,q.w); vD=vec2(position.y*hw,px); gl_Position=t_push(q,r,position.y*hw); }`, fragment: HAIR }), 19, 'fxWind'); }
    this.figI = 0; this.figEnd = this.songEnd = -1; for (const p of this.landP) p.w = -100; this.surge.value.set(0, -100, 0, 0); this.rite = null; this.s = this.flow = 0;
  }
  detach() { for (const o of this.objs) { o.parent?.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this.objs.length = 0; this.realm = null; this.rite = null; }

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
    on('pulse', () => { if (!live()) return; let k = 0; const u = ctx.U.uPulse.value; for (let i = 1; i < 4; i++) if (u[i].w > u[k].w) k = i; ctx.camera.getWorldDirection(a0); this.axes[k].set(a0.x, a0.y, a0.z, 1); this.songEnd = this.now + 2.7; });
    on('spark', e => { if (!live() || e.chain % 8) return; const c = Math.min(e.chain, 48); this.plane(a0.copy(P.vel).normalize().lengthSq() > 0.5 ? a0 : a0.copy(P.fwd), a1, a2); col.setHSL(0.09 + 0.02 * (c / 48), 0.95 - 0.65 * (c / 48), 0.62); a3.copy(P.body).addScaledVector(P.up, 0.95); this.fig(F.Ring, a3.clone(), a1, a2, 1.9 + c * 0.028, [col.r, col.g, col.b], 0.72, [0, 0, 0, 0], a0.copy(P.vel).multiplyScalar(0.95)); });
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
    this.mSong.visible = now < this.songEnd; this.mFig.visible = now < this.figEnd; this.mStreak.visible = S.x > 0.03; this.mCone.visible = loud > 0.5 && now - S.y < 1.1; const lt = Math.min(now - this.landP[0].w, now - this.landP[1].w); this.mLand.visible = lt >= 0 && lt < 1.5; this.mBurst.visible = lt >= 0 && lt < 2; this.mWind.visible = S.w > 0.02 && P.visible;
    if (this.rite && now >= this.rite.at) { const r = this.realm, id = this.rite.id; this.rite = null; const h = r.heart?.position ?? P.pos; const cam = ctx.camera.position; a0.copy(cam).sub(h); const D = Math.max(12, a0.length()); a0.normalize(); const g = glowOf(id), m = Math.max(g.x, g.y, g.z); this.rose(F.Great, h.clone().addScaledVector(a0, D * 0.12), a0.clone(), lerp(6, D * 0.42, 0.9), [g.x / m, g.y / m, g.z / m], 6.5); /* and the song goes out from the heart */ const u = ctx.U.uPulse.value; let k = 0; for (let i = 1; i < 4; i++) if (u[i].w < u[k].w) k = i; u[k].set(h.x, h.y, h.z, now); a0.negate(); this.axes[k].set(a0.x, a0.y, a0.z, 1.6); this.songEnd = now + 2.7; }
  }
}
