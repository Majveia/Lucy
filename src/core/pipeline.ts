import * as THREE from 'three';
import { COMMON, SHARED_UNIFORMS, TEXNOISE, PULSE, BRDF, depthGLSL } from './glsl';
import { Pass, PingPong, makeRT } from './pass';
import type { SharedUniforms } from './uniforms';
import type { AerialSpec, FrameInput, Look, VolumeSpec } from './post-types';
import { AO_GI, AO_TEMPORAL, AO_BLUR, SSR_TRACE, SSR_RESOLVE } from './shaders/screenspace';
import { TAA } from './shaders/taa';
import { BLOOM_DOWN, BLOOM_UP, STREAK, ADAPT, MOTION_BLUR, DOF_GATHER, FINAL } from './shaders/film';

export interface PipelineQuality {
  ao: boolean; gi: boolean; aoSlices: number; aoSteps: number; ssr: boolean; volumeScale: number; motionBlur: boolean; bloomMips: number; taaSamples: number;
}

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Pipeline {
  gbuf!: THREE.WebGLRenderTarget; hdr!: THREE.WebGLRenderTarget; depth!: THREE.DepthTexture;
  lin!: THREE.WebGLRenderTarget;            // full res linear view distance (R32F)
  half!: THREE.WebGLRenderTarget;           // half res: colour + (linear depth, normal)
  ao!: PingPong; aoTmp!: THREE.WebGLRenderTarget; ssr!: PingPong; ssrRaw!: THREE.WebGLRenderTarget;
  vol!: PingPong; volRaw!: THREE.WebGLRenderTarget; volScale = 0;
  taa!: PingPong; post!: PingPong; bloom: THREE.WebGLRenderTarget[] = []; streak!: PingPong;
  adapt = new PingPong(1, 1, { type: THREE.FloatType, filter: THREE.NearestFilter });
  w = 1; h = 1; ow = 1; oh = 1; scale = 1; frame = 0; private hist = 0; private lastVol: VolumeSpec | null = null;
  view = ''; accumulate = 0; p3 = false; hdrPeak = 1;
  readonly jitter = new THREE.Vector2();
  private passes: Record<string, Pass> = {}; private composite = new Map<string, Pass>(); private volumes = new Map<VolumeSpec, Pass>();
  private white: THREE.DataTexture; private black: THREE.DataTexture; private depthG: string; private lib: string;
  readonly transition = { uTrans: { value: new THREE.Vector4(0, 0, 0, 0) }, uTransCol: { value: new THREE.Color(1, 0.8, 0.5) } };

  constructor(public r: THREE.WebGLRenderer, public U: SharedUniforms, public q: PipelineQuality, reversed: boolean) {
    this.depthG = depthGLSL(reversed);
    this.lib = COMMON + SHARED_UNIFORMS + TEXNOISE + PULSE + BRDF + this.depthG;
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    const n = (v: any = null) => ({ value: v }); const V2 = () => n(new THREE.Vector2());
    const P = (name: string, fs: string, u: any, o: any = {}) => (this.passes[name] = new Pass(this.lib + fs, { ...U, ...u }, { name, ...o }));
    P('linear', /* glsl */ `
      uniform sampler2D tDepth; layout(location=0) out vec4 o;
      void main(){ float d=texelFetch(tDepth,ivec2(gl_FragCoord.xy),0).r; o=vec4(l_isSky(d)?1e9:-l_viewFromDepth(vUv,d,uProjInv).z,0.0,0.0,1.0); }`, { tDepth: n() });
    P('half', /* glsl */ `
      uniform sampler2D tColor,tLin,tNV; layout(location=0) out vec4 c; layout(location=1) out vec4 g;
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*2; ivec2 m=ivec2(uRes)-1; float best=1e10; ivec2 bp=p; vec3 s=vec3(0.0); float w=0.0;
        /* checkerboard min/max keeps both sides of silhouettes alive */
        bool mx=((int(gl_FragCoord.x)+int(gl_FragCoord.y))&1)==1; float bd=mx?-1.0:1e10;
        for(int i=0;i<4;i++){ ivec2 q=min(p+ivec2(i&1,i>>1),m); float z=texelFetch(tLin,q,0).r; if(mx?(z>bd):(z<bd)){ bd=z; bp=q; } vec3 k=texelFetch(tColor,q,0).rgb; float kw=1.0/(1.0+l_luma(k)); s+=k*kw; w+=kw; }
        c=vec4(s/w,1.0); vec4 nv=texelFetch(tNV,bp,0); g=vec4(bd,nv.xy,1.0); }`, { tColor: n(), tLin: n(), tNV: n() });
    P('aogi', AO_GI, { tHalfC: n(), tHalfG: n(), uParams: n(new THREE.Vector4()), uGI: n(1) }, { defines: { SLICES: q.aoSlices, STEPS: q.aoSteps } });
    P('aotemporal', AO_TEMPORAL, { tCur: n(), tHist: n(), tHalfG: n(), tPrevG: n(), uReset: n(0) });
    P('aoblur', AO_BLUR, { tSrc: n(), tHalfG: n(), uStep: n(1) });
    P('ssr', SSR_TRACE, { tHalfC: n(), tHalfG: n(), tAlb: n(), tLin: n(), tNV: n() });
    P('ssrresolve', SSR_RESOLVE, { tCur: n(), tHist: n(), tHalfG: n(), tAlb: n(), uReset: n(0) });
    P('volcomp', /* glsl */ `
      uniform sampler2D tVol,tLin; uniform vec2 uVolRes; layout(location=0) out vec4 o;
      void main(){ float z=texelFetch(tLin,ivec2(gl_FragCoord.xy),0).r; vec2 p=vUv*uVolRes-0.5; ivec2 b=ivec2(floor(p)); vec2 f=p-vec2(b); vec4 s=vec4(0.0); float w=0.0; ivec2 m=ivec2(uVolRes)-1;
        for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1); ivec2 q=clamp(b+k,ivec2(0),m); vec2 quv=(vec2(q)+0.5)/uVolRes; float zq=textureLod(tLin,quv,0.0).r; float bw=(k.x==1?f.x:1.0-f.x)*(k.y==1?f.y:1.0-f.y); float dw=1.0/(0.02+abs(min(zq,2e4)-min(z,2e4))/max(min(z,2e4),1.0)); float kw=bw*dw+1e-6; s+=texelFetch(tVol,q,0)*kw; w+=kw; }
        o=s/w; }`, { tVol: n(), tLin: n(), uVolRes: V2() }, { blend: 'over' });
    P('voltemporal', /* glsl */ `
      uniform sampler2D tCur,tDist,tHist; uniform vec2 uVolRes; uniform float uBlendV,uReset; layout(location=0) out vec4 o;
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=ivec2(uVolRes)-1; vec4 c=texelFetch(tCur,p,0); float d=texelFetch(tDist,p,0).r; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam);
        vec4 mn=c,mx=c,av=vec4(0.0),sq=vec4(0.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 k=texelFetch(tCur,clamp(p+ivec2(x,y),ivec2(0),m),0); mn=min(mn,k); mx=max(mx,k); av+=k; sq+=k*k; }
        av/=9.0; vec4 sd=sqrt(max(sq/9.0-av*av,0.0)); vec4 lo=max(mn,av-1.6*sd)-0.002, hi=min(mx,av+1.6*sd)+0.002;
        vec4 cp=uPrevViewProj*vec4(uCam+rd*min(d,1e6),1.0); vec2 huv=cp.xy/cp.w*0.5+0.5; bool ok=cp.w>0.0&&all(greaterThan(huv,vec2(0.0)))&&all(lessThan(huv,vec2(1.0)))&&uReset<0.5;
        vec4 h=clamp(textureLod(tHist,huv,0.0),lo,hi); o=ok?mix(c,h,uBlendV):mix(c,av,0.6); }`, { tCur: n(), tDist: n(), tHist: n(), uVolRes: V2(), uBlendV: n(0.92), uReset: n(0) });
    P('taa', TAA, { tColor: n(), tDepth: n(), tNV: n(), tHist: n(), uJit: V2(), uReset: n(0), uMaxN: n(16) });
    P('bdown', BLOOM_DOWN, { tSrc: n(), uTexel: V2(), uFirst: n(0) });
    P('bup', BLOOM_UP, { tSrc: n(), tLow: n(), uTexel: V2(), uScatter: n(0.7) });
    P('streak', STREAK, { tSrc: n(), uTexel: V2(), uStep: n(1), uFirst: n(0) });
    P('adapt', ADAPT, { tSrc: n(), tPrev: n(), uKey: n(0.18), uRange: V2(), uReset: n(0) });
    P('mblur', MOTION_BLUR, { tColor: n(), tDepth: n(), tNV: n(), uAmount: n(0.5) });
    P('dof', DOF_GATHER, { tColor: n(), tLin: n(), uDof: n(new THREE.Vector4()) });
    P('final', FINAL, { tColor: n(), tBloom: n(), tHal: n(), tStreak: n(), tAdapt: n(), uExposure: n(1), uAuto: n(0), uCS: n(new THREE.Vector4()), uLift: n(new THREE.Vector3()), uGamma: n(new THREE.Vector3(1, 1, 1)), uGain: n(new THREE.Vector3(1, 1, 1)), uBloomP: n(new THREE.Vector4()), uBloomTint: n(new THREE.Vector3(1, 1, 1)), uStreakTint: n(new THREE.Vector3(1, 1, 1)), uLens: n(new THREE.Vector4()), uFadeC: n(new THREE.Vector4()), uLetter: n(0), uP3: n(0), uPeak: n(1), ...this.transition });
    P('debug', /* glsl */ `uniform sampler2D tSrc; uniform float uMode; layout(location=0) out vec4 o; void main(){ vec4 c=textureLod(tSrc,vUv,0.0); vec3 k=c.rgb; if(uMode==1.0)k=l_octDec(c.xy)*0.5+0.5; if(uMode==2.0)k=vec3(1.0-exp(-c.r*0.02)); if(uMode==3.0)k=c.aaa; if(uMode==4.0)k=k*k; if(uMode==5.0)k=vec3(abs(c.zw)*20.0,0.0); if(uMode==6.0)k=vec3(c.a); o=vec4(pow(max(k,0.0),vec3(1.0/2.2)),1.0); }`, { tSrc: n(), uMode: n(0) });
  }

  /** output (canvas) size in device pixels and internal render scale 0.4..1 */
  setSize(ow: number, oh: number, scale: number) {
    const w = Math.max(2, Math.round(ow * scale)), h = Math.max(2, Math.round(oh * scale));
    const outChanged = ow !== this.ow || oh !== this.oh, inChanged = w !== this.w || h !== this.h;
    if (!outChanged && !inChanged && this.gbuf) return;
    this.ow = ow; this.oh = oh; this.w = w; this.h = h; this.scale = scale;
    if (inChanged || !this.gbuf) {
      for (const t of [this.gbuf, this.hdr, this.lin, this.half, this.aoTmp, this.ssrRaw]) t?.dispose();
      this.ao?.dispose(); this.ssr?.dispose(); this.vol?.dispose(); this.volRaw?.dispose(); this.volScale = 0;
      this.depth?.dispose();
      const d = this.depth = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; d.format = THREE.DepthFormat;
      this.gbuf = makeRT(w, h, { count: 3, depth: d });
      this.gbuf.textures[1].minFilter = this.gbuf.textures[1].magFilter = THREE.NearestFilter;
      this.gbuf.textures[2].type = THREE.UnsignedByteType; this.gbuf.textures[2].minFilter = this.gbuf.textures[2].magFilter = THREE.NearestFilter;
      this.hdr = makeRT(w, h, { depth: d });
      this.lin = makeRT(w, h, { type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter });
      const hw = w >> 1, hh = h >> 1;
      this.half = makeRT(hw, hh, { count: 2 }); this.half.textures[1].type = THREE.FloatType; this.half.textures[1].minFilter = this.half.textures[1].magFilter = THREE.NearestFilter;
      this.ao = new PingPong(hw, hh); this.aoTmp = makeRT(hw, hh); this.ssr = new PingPong(hw, hh); this.ssrRaw = makeRT(hw, hh);
    }
    if (outChanged || !this.taa) {
      this.taa?.dispose(); this.post?.dispose(); this.streak?.dispose(); this.bloom.forEach(b => b.dispose()); this.bloom = [];
      this.taa = new PingPong(ow, oh); this.post = new PingPong(ow, oh);
      let bw = ow >> 1, bh = oh >> 1; for (let i = 0; i < this.q.bloomMips && Math.min(bw, bh) > 3; i++) { this.bloom.push(makeRT(bw, bh, { type: THREE.HalfFloatType })); this.bloom.push(makeRT(bw, bh, { type: THREE.HalfFloatType })); bw >>= 1; bh >>= 1; }
      this.streak = new PingPong(ow >> 2, oh >> 3);
    }
    this.hist = 0; this.U.uRes.value.set(w, h); this.U.uOutRes.value.set(ow, oh);
  }

  private prevVP = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private proj = new THREE.Matrix4();
  private updateCamera(cam: THREE.PerspectiveCamera, cut: boolean) {
    const U = this.U; cam.updateMatrixWorld(); cam.clearViewOffset(); cam.updateProjectionMatrix();
    // three flips the projection lazily for reversed depth; make sure it already happened
    const rd = (this.r.state as any).buffers.depth.getReversed(); if (rd && (cam as any)._reversedDepth !== true) { (cam as any)._reversedDepth = true; cam.updateProjectionMatrix(); }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (cut || this.hist === 0) this.prevVP.copy(this.vp);
    U.uPrevViewProj.value.copy(this.prevVP); U.uViewProj.value.copy(this.vp); this.prevVP.copy(this.vp);
    const n = Math.max(8, Math.ceil(8 / (this.scale * this.scale))); const i = (this.frame % n) + 1;
    this.jitter.set(halton(i, 2) - 0.5, halton(i, 3) - 0.5); // in internal pixels
    this.proj.copy(cam.projectionMatrix);
    cam.projectionMatrix.elements[8] -= this.jitter.x * 2 / this.w; cam.projectionMatrix.elements[9] -= this.jitter.y * 2 / this.h;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    U.uViewProjJ.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    U.uInvViewProj.value.copy(U.uViewProjJ.value).invert(); U.uProjInv.value.copy(cam.projectionMatrixInverse);
    U.uViewMat.value.copy(cam.matrixWorldInverse); U.uInvView.value.copy(cam.matrixWorld); U.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    U.uCamNF.value.set(cam.near, cam.far, Math.tan(cam.fov * Math.PI / 360), cam.aspect);
  }
  private restoreCamera(cam: THREE.PerspectiveCamera) { cam.projectionMatrix.copy(this.proj); cam.projectionMatrixInverse.copy(this.proj).invert(); }

  private compositePass(a: AerialSpec | null) {
    const key = a?.glsl ?? ''; let p = this.composite.get(key);
    if (!p) {
      const n = (v: any = null) => ({ value: v });
      p = new Pass(this.lib + (a?.glsl ?? 'vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ return c; }') + /* glsl */ `
        uniform sampler2D tColor,tNV,tAlb,tAO,tHalfG,tLin,tSSR; uniform vec4 uAOGI; layout(location=0) out vec4 o;
        vec4 up(sampler2D t, float z, vec3 n){ vec2 r=vec2(textureSize(tHalfG,0)); vec2 p=vUv*r-0.5; ivec2 b=ivec2(floor(p)); vec2 f=p-vec2(b); vec4 s=vec4(0.0); float w=0.0; ivec2 m=ivec2(r)-1;
          for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1); ivec2 q=clamp(b+k,ivec2(0),m); vec4 g=texelFetch(tHalfG,q,0); float bw=(k.x==1?f.x:1.0-f.x)*(k.y==1?f.y:1.0-f.y); float dw=exp(-abs(g.x-z)/(0.02*z+0.02)); float nw=pow(max(dot(l_octDec(g.yz),n),0.0),4.0); float kw=bw*dw*(nw+0.05)+1e-5; s+=texelFetch(t,q,0)*kw; w+=kw; } return s/w; }
        void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(tColor,p,0); float z=texelFetch(tLin,p,0).r; bool sky=z>9e8; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam); vec3 col=c.rgb; float dist=1e9; vec3 wp=uCam+rd*1e6;
          if(!sky){ wp=(uInvView*vec4(l_viewFromLin(vUv,z,uProjInv),1.0)).xyz; dist=distance(wp,uCam);
            vec4 alb=texelFetch(tAlb,p,0); if(alb.a+c.a+l_max3(alb.rgb)>0.0){ vec3 n=l_octDec(texelFetch(tNV,p,0).xy); vec4 ag=vec4(0.0,0.0,0.0,1.0); if(uAOGI.w>0.5) ag=up(tAO,z,n);
              float ao=mix(1.0,ag.a,uAOGI.x); vec3 A=alb.rgb*alb.rgb; bool met=alb.a>0.5; float rough=met?(alb.a-0.502)/0.498:alb.a/0.498;
              /* coloured multi-bounce AO (Jimenez) */ vec3 mb=max(vec3(ao),((ao*(2.0404*A-0.3324)+(-4.7951*A+0.6417))*ao+(2.7552*A+0.6903))*ao);
              col=c.rgb*mix(vec3(1.0),mb,c.a)*mix(1.0,mix(ao,1.0,0.75),uAOGI.x*(1.0-c.a)*0.5); if(!met) col+=A*ag.rgb*uAOGI.y;
              if(uAOGI.z>0.0){ vec4 sr=up(tSSR,z,n); vec3 f0=met?A:vec3(0.04); float nv=max(dot(n,-rd),1e-3); vec3 F=l_envBRDF(f0,rough,nv); col+=sr.rgb*F*sr.a*uAOGI.z; } } }
          col=aerial(col,wp,uCam,rd,dist,sky); o=vec4(max(col,0.0),1.0); }`,
        { ...this.U, ...(a?.uniforms ?? {}), tColor: n(), tNV: n(), tAlb: n(), tAO: n(), tHalfG: n(), tLin: n(), tSSR: n(), uAOGI: n(new THREE.Vector4()) }, { name: 'composite' });
      this.composite.set(key, p);
    }
    return p;
  }
  private volumePass(v: VolumeSpec) {
    let p = this.volumes.get(v);
    if (!p) {
      p = new Pass(this.lib + v.glsl + /* glsl */ `
        uniform sampler2D tDepth; layout(location=0) out vec4 o; layout(location=1) out vec4 od;
        void main(){ ivec2 q=ivec2(vUv*uRes); float d=texelFetch(tDepth,q,0).r; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam); float t=l_isSky(d)?1e9:distance(l_worldFromDepth(vUv,d,uInvViewProj),uCam);
          vec3 L=vec3(0.0); float T=1.0, m=min(t,1e5); volume(uCam,rd,t,l_blue(gl_FragCoord.xy,uFrame),vUv,L,T,m); o=vec4(max(L,0.0),clamp(T,0.0,1.0)); od=vec4(m,0.0,0.0,1.0); }`,
        { ...this.U, ...(v.uniforms ?? {}), tDepth: { value: null } }, { name: 'volume' });
      this.volumes.set(v, p);
    }
    return p;
  }

  /** compile everything a realm needs before it is shown */
  async warm(f: Pick<FrameInput, 'scene' | 'fx' | 'camera' | 'volume' | 'aerial'>) {
    const jobs: Promise<any>[] = [this.compositePass(f.aerial).compile(this.r)];
    if (f.volume) jobs.push(this.volumePass(f.volume).compile(this.r));
    for (const k in this.passes) jobs.push(this.passes[k].compile(this.r));
    this.r.setRenderTarget(this.gbuf); jobs.push(this.r.compileAsync(f.scene, f.camera)); if (f.fx) { this.r.setRenderTarget(this.hdr); jobs.push(this.r.compileAsync(f.fx, f.camera)); }
    this.r.setRenderTarget(null); await Promise.all(jobs);
  }

  render(f: FrameInput) {
    const { r, U, q } = this, P = this.passes, L = f.look; const cam = f.camera; const reset = f.cut || this.hist === 0 ? 1 : 0;
    this.updateCamera(cam, f.cut); U.uFrame.value = this.frame;
    // 1. opaque G-buffer ---------------------------------------------------
    r.setRenderTarget(this.gbuf); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(f.scene, cam);
    // 2. depth -------------------------------------------------------------
    P.linear.set('tDepth', this.depth).render(r, this.lin);
    const wantAO = q.ao && (L.ao > 0 || (q.gi && L.gi > 0)), wantSSR = q.ssr && L.ssr > 0;
    if (wantAO || wantSSR) P.half.set('tColor', this.gbuf.textures[0]).set('tLin', this.lin.texture).set('tNV', this.gbuf.textures[1]).render(r, this.half);
    if (wantAO) {
      const a = P.aogi; a.set('tHalfC', this.half.textures[0]).set('tHalfG', this.half.textures[1]).set('uGI', q.gi ? 1 : 0); a.u.uParams.value.set(L.aoRadius, 0.6, 0, 0); a.render(r, this.aoTmp);
      P.aotemporal.set('tCur', this.aoTmp.texture).set('tHist', this.ao.read.texture).set('tHalfG', this.half.textures[1]).set('uReset', reset).render(r, this.ao.write); this.ao.swap();
      P.aoblur.set('tSrc', this.ao.read.texture).set('tHalfG', this.half.textures[1]).set('uStep', 1).render(r, this.aoTmp);
    }
    if (wantSSR) {
      P.ssr.set('tHalfC', this.half.textures[0]).set('tHalfG', this.half.textures[1]).set('tAlb', this.gbuf.textures[2]).set('tLin', this.lin.texture).set('tNV', this.gbuf.textures[1]).render(r, this.ssrRaw);
      P.ssrresolve.set('tCur', this.ssrRaw.texture).set('tHist', this.ssr.read.texture).set('tHalfG', this.half.textures[1]).set('tAlb', this.gbuf.textures[2]).set('uReset', reset).render(r, this.ssr.write); this.ssr.swap();
    }
    // 3. lighting composite + aerial perspective ----------------------------
    const c = this.compositePass(f.aerial); c.set('tColor', this.gbuf.textures[0]).set('tNV', this.gbuf.textures[1]).set('tAlb', this.gbuf.textures[2]).set('tLin', this.lin.texture)
      .set('tAO', wantAO ? this.aoTmp.texture : this.white).set('tHalfG', this.half.textures[1]).set('tSSR', wantSSR ? this.ssr.read.texture : this.black);
    c.u.uAOGI.value.set(L.ao, q.gi ? L.gi : 0, wantSSR ? L.ssr : 0, wantAO ? 1 : 0);
    // (reads linear depth only: raw depth is attached to hdr and would form a feedback loop)
    c.render(r, this.hdr);
    // 4. volumetrics -------------------------------------------------------
    const v = f.volume; if (v && (v.enabled?.() ?? true)) {
      const s = (v.scale ?? 0.5) * q.volumeScale; if (s !== this.volScale || !this.vol) { this.vol?.dispose(); this.volRaw?.dispose(); const vw = Math.round(this.w * s), vh = Math.round(this.h * s); this.vol = new PingPong(vw, vh); this.volRaw = makeRT(vw, vh, { count: 2 }); this.volRaw.textures[1].type = THREE.FloatType; this.volRaw.textures[1].format = THREE.RedFormat; this.volRaw.textures[1].minFilter = this.volRaw.textures[1].magFilter = THREE.NearestFilter; this.volScale = s; this.lastVol = null; }
      const vr = this.vol.read; this.volumePass(v).set('tDepth', this.depth).render(r, this.volRaw);
      const t = P.voltemporal; t.set('tCur', this.volRaw.textures[0]).set('tDist', this.volRaw.textures[1]).set('tHist', vr.texture).set('uBlendV', v.temporal ?? 0.92).set('uReset', reset || this.lastVol !== v ? 1 : 0); t.u.uVolRes.value.set(vr.width, vr.height); t.render(r, this.vol.write); this.vol.swap(); this.lastVol = v;
      const k = P.volcomp; k.set('tVol', this.vol.read.texture).set('tLin', this.lin.texture); k.u.uVolRes.value.set(vr.width, vr.height); k.render(r, this.hdr);
    }
    // 5. transparent / additive scene --------------------------------------
    if (f.fx) { r.setRenderTarget(this.hdr); r.render(f.fx, cam); }
    this.restoreCamera(cam);
    // 6. temporal super resolution -----------------------------------------
    const t = P.taa; t.set('tColor', this.hdr.texture).set('tDepth', this.depth).set('tNV', this.gbuf.textures[1]).set('tHist', this.taa.read.texture).set('uReset', reset).set('uMaxN', this.accumulate || q.taaSamples); t.u.uJit.value.copy(this.jitter); t.render(r, this.taa.write); this.taa.swap();
    let src = this.taa.read.texture;
    // 7. camera effects ----------------------------------------------------
    if (q.motionBlur && L.motionBlur > 0.01 && !reset) { P.mblur.set('tColor', src).set('tDepth', this.depth).set('tNV', this.gbuf.textures[1]).set('uAmount', L.motionBlur * Math.min(2, (1 / 60) / Math.max(f.dt, 1 / 240))).render(r, this.post.write); this.post.swap(); src = this.post.read.texture; }
    if (L.dof.amount > 0.01) { const d = P.dof; d.set('tColor', src).set('tLin', this.lin.texture); d.u.uDof.value.set(L.dof.amount, L.dof.focus, L.dof.range, 0); d.render(r, this.post.write); this.post.swap(); src = this.post.read.texture; }
    // 8. bloom -------------------------------------------------------------
    const B = this.bloom, nm = B.length / 2; let s = src, sw = this.ow, sh = this.oh;
    for (let i = 0; i < nm; i++) { const p = P.bdown.set('tSrc', s).set('uFirst', i === 0 ? 1 : 0); p.u.uTexel.value.set(1 / sw, 1 / sh); p.render(r, B[i * 2]); s = B[i * 2].texture; sw = B[i * 2].width; sh = B[i * 2].height; }
    let low = B[(nm - 1) * 2].texture; for (let i = nm - 2; i >= 0; i--) { const p = P.bup.set('tSrc', B[i * 2].texture).set('tLow', low).set('uScatter', L.bloomScatter); p.u.uTexel.value.set(1 / B[(i + 1) * 2].width, 1 / B[(i + 1) * 2].height); p.render(r, B[i * 2 + 1]); low = B[i * 2 + 1].texture; }
    if (L.streak > 0.001) { let ss: THREE.Texture = B[Math.min(2, nm * 2 - 2)].texture; for (let i = 0; i < 4; i++) { const p = P.streak.set('tSrc', ss).set('uFirst', i === 0 ? 1 : 0).set('uStep', Math.pow(4, i)); p.u.uTexel.value.set(1 / (this.ow >> 2), 1 / (this.oh >> 3)); p.render(r, this.streak.write); this.streak.swap(); ss = this.streak.read.texture; } }
    // 9. exposure adaptation -----------------------------------------------
    const ad = P.adapt.set('tSrc', B[Math.min(4, nm - 1) * 2].texture).set('tPrev', this.adapt.read.texture).set('uKey', L.autoKey).set('uReset', reset); ad.u.uRange.value.set(L.autoMin, L.autoMax); ad.render(r, this.adapt.write); this.adapt.swap();
    // 10. film output --------------------------------------------------------
    const F = P.final, u = F.u; F.set('tColor', src).set('tBloom', low).set('tHal', B[Math.min(2, nm - 1) * 2 + (nm > 2 ? 1 : 0)].texture).set('tStreak', this.streak.read.texture).set('tAdapt', this.adapt.read.texture).set('uExposure', L.exposure).set('uAuto', L.autoExposure).set('uLetter', L.letterbox).set('uP3', this.p3 ? 1 : 0).set('uPeak', this.hdrPeak);
    u.uCS.value.set(L.contrast, L.saturation, L.sharpen, L.flare); u.uLift.value.fromArray(L.lift); u.uGamma.value.fromArray(L.gamma); u.uGain.value.fromArray(L.gain); u.uBloomP.value.set(L.bloom, L.halation, L.streak, 0); u.uBloomTint.value.fromArray(L.bloomTint); u.uStreakTint.value.fromArray(L.streakTint); u.uLens.value.set(L.vignette, L.grain, L.aberration, 0); u.uFadeC.value.fromArray(L.fade);
    F.render(r, null);
    if (this.view) this.debugView();
    this.frame++; this.hist++;
  }

  private debugView() {
    const m: Record<string, [THREE.Texture, number]> = { normal: [this.gbuf.textures[1], 1], albedo: [this.gbuf.textures[2], 4], depth: [this.lin.texture, 2], ao: [this.aoTmp.texture, 3], gi: [this.aoTmp.texture, 0], ambient: [this.gbuf.textures[0], 6], vel: [this.gbuf.textures[1], 5], lit: [this.gbuf.textures[0], 0], vol: [this.vol?.read.texture ?? this.black, 0], volT: [this.vol?.read.texture ?? this.black, 3], ssr: [this.ssr.read.texture, 0] };
    const e = m[this.view]; if (e) this.passes.debug.set('tSrc', e[0]).set('uMode', e[1]).render(this.r, null);
  }
  resetHistory() { this.hist = 0; }
  forgetVolume(v: VolumeSpec) { this.volumes.get(v)?.dispose(); this.volumes.delete(v); }
}
