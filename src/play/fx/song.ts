import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../../core/types';
import { damp } from '../../core/math';
import { fxMaterial } from '../../core/scene-kit';
import { depthUniform, T_GLSL } from './glsl';

/**
 * The song. Three rings are born at his chest, first run over himself, then out over whatever stands around him, each a hand's
 * breadth of light on real matter: nothing hangs in the air. Sung softly they rest at fifteen metres; as long as he holds the
 * note they run on, across the valley. What they pass answers in its own way: flames flare, joints of the floor glimmer, sand
 * jumps into figures, plankton wakes, blades of grass keep the light a moment, ice sparks.
 */
const SOFT = 15, FAR = 420, N = 4;
const MAT: Partial<Record<RealmId, string>> = { nave: 'NAVE', dunes: 'SAND', sea: 'SEA', garden: 'GRASS', deep: 'ICE' };
const TONE: Partial<Record<RealmId, [number, number, number]>> = { nave: [1, 0.58, 0.20], dunes: [1, 0.60, 0.22], sea: [0.24, 0.82, 1], garden: [1, 0.76, 0.34], deep: [0.66, 0.86, 1] };

export class Song {
  readonly mesh: THREE.Mesh; private at = Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 0)); private st = Array.from({ length: N }, () => new THREE.Vector4(0, -100, 0, 0)); private plane = new THREE.Vector4(0, 1, 0, 0);
  private v = new Float32Array(N); private i = 0; private held = -1; private left = new Float32Array(N);
  constructor(private ctx: Ctx, private realm: Realm) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const gb = (i: number) => ({ get value() { return (ctx.pipeline as any)?.gbuf?.textures?.[i] ?? null; }, set value(_v: any) {} }), m = MAT[realm.id];
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'fxSong', blend: 'premul', depthTest: false, defines: m ? { [m]: '' } : {}, uniforms: { tLinC: depthUniform(ctx), tLit: gb(0), tNrm: gb(1), tAlb: gb(2), uAt: { value: this.at }, uSt: { value: this.st }, uPl: { value: this.plane }, uTn: { value: new THREE.Vector3(...(TONE[realm.id] ?? [1, 0.66, 0.30])) } }, vertex: 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }', fragment: /* glsl */ `${T_GLSL}
      uniform highp sampler2D tLinC; uniform sampler2D tLit,tNrm,tAlb; uniform vec4 uAt[${N}],uSt[${N}],uPl; uniform vec3 uTn;
      float g_ln(float d, float hw, float f){ float w=max(hw,0.6*f); return smoothstep(w+0.6*f,max(w-0.6*f,0.0),d)*min(1.0,hw/(0.6*f+1e-5)); }
      #ifdef NAVE
        vec2 n_joint(vec2 p){ vec2 sz=vec2(1.5,2.1); float row=floor(p.x/sz.x); float off=(fract(row*0.5)+0.21*(l_hash12(vec2(row,5.0))-0.5))*sz.y; vec2 f=vec2(fract(p.x/sz.x),fract((p.y+off)/sz.y)); return min(f,1.0-f)*sz; }
      #endif
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; ivec2 ip=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,ip,0).r; vec3 rd=l_rayDir(uv,uInvViewProj,uCam), P=(uInvView*vec4(l_viewFromLin(uv,min(z,4.0e3),uProjInv),1.0)).xyz; bool sky=z>9e8, sheet=false; float t=sky?1e9:distance(P,uCam);
        #ifdef ICE
          /* the sheet of the ring is not in the depth: it is the plane under his board */ float den=dot(rd,uPl.xyz); if(den<-1e-3){ float tp=(uPl.w-dot(uCam,uPl.xyz))/den; if(tp>0.0&&tp<t&&tp<600.0){ t=tp; P=uCam+rd*tp; sky=false; sheet=true; } }
        #endif
        float r[${N}]; float f[${N}]; for(int i=0;i<${N};i++){ r[i]=distance(P,uAt[i].xyz); f[i]=fwidth(r[i]); } if(sky) discard; vec3 V=-rd, n=l_octDec(texelFetch(tNrm,ip,0).xy), alb=texelFetch(tAlb,ip,0).rgb; alb*=alb; vec3 lit=min(texelFetch(tLit,ip,0).rgb,vec3(40.0)); if(sheet){ n=uPl.xyz; alb=vec3(0.35); lit=vec3(0.2); } float L0=l_luma(lit); vec3 o=vec3(0.0); float dk=0.0;
        for(int i=0;i<${N};i++){ vec4 S=uSt[i]; float R=uAt[i].w; if(S.x<0.003||r[i]>R+3.0) continue; float q=r[i], fw=min(f[i],2.5), px=max(fw,1e-4); if(f[i]>4.0&&q<60.0) continue; vec3 d=(uAt[i].xyz-P)/max(q,0.05); float face=0.35+0.65*max(dot(n,d),0.0);
          /* three rings, each 12 cm of light with a soft wake behind it */ float w=0.06*(1.0+R*0.010), a=g_ln(abs(q-R),w,px)+0.72*g_ln(abs(q-R*0.72),w*0.85,px)+0.50*g_ln(abs(q-R*0.46),w*0.7,px); float since=max(R-q,0.0)/max(S.z,2.0), wake=step(q,R)*exp(-since*3.4), glow=exp(-abs(q-R)/0.55)*0.16*step(R*0.2,q); float k=S.x;
          float bs=max(0.55,L0*2.6); vec3 c=mix(uTn,vec3(1.0,0.92,0.80),0.35); o+=c*(a*2.8+glow)*k*face*(0.55+alb*1.5)*bs; dk=max(dk,min(a,1.0)*k*0.55);
          /* whatever has a face takes the light of the passing wave: relief, folds, columns */ float sh=step(q,R)*exp(-(R-q)/1.5)+0.45*step(q,R*0.72)*exp(-(R*0.72-q)/1.1); o+=c*(alb+0.055)*l_sq(max(dot(n,d)*0.92+0.08,0.0))*sh*k*7.0*bs;
          vec2 e=P.xz-uAt[i].xz; float an=atan(e.y,e.x), rh=length(e);
          #ifdef NAVE
            /* the joints of the floor remember it for a breath; the flames have their own answer (flare) */ if(n.y>0.8&&P.y<2.0){ vec2 j=n_joint(P.xz); float pj=max(px,0.004); o+=uTn*(g_ln(j.x,0.016,pj)+g_ln(j.y,0.016,pj))*wake*k*2.4*bs; }
          #endif
          #ifdef SAND
            /* the sand jumps into the figure of the tone and lies still again */ float M=7.0; float ph=cos(8.0*an)*smoothstep(0.6,3.0,rh)*cos(rh*1.9)+cos(rh*3.1-0.6); float g=abs(ph)/max(length(vec2(3.6,8.0/max(rh,1.0))),1.0); float gr=l_hash12(floor(P.xz*42.0)+floor(uTime*18.0)*vec2(3.0,7.0)); o+=uTn*exp(-l_sq(g/max(0.055,px*0.6)))*(0.35+1.7*step(0.72,gr))*wake*k*1.5*bs*smoothstep(1.2,0.2,px); dk=max(dk,smoothstep(0.35,0.10,g)*(1.0-exp(-l_sq(g/0.08)))*wake*k*0.45*smoothstep(1.2,0.2,px));
          #endif
          #ifdef SEA
            /* what lives in the water wakes under the ring; each ring is a small wave with a dark side */ vec2 cl=P.xz*2.6, id=floor(cl); vec2 h=l_hash22(id); vec2 ee=(cl-id-0.2-0.6*h)/2.6; float pr=max(px*0.8,0.012); o+=vec3(0.35,0.95,1.0)*exp(-dot(ee,ee)/(pr*pr))*min(1.0,l_sq(0.030/pr))*wake*k*6.0*step(0.45,h.x); dk=max(dk,g_ln(abs(q-R-0.16),0.09,px)*k*0.7); o+=uTn*wake*k*0.05;
          #endif
          #ifdef GRASS
            /* the light stays in the tips for a breath */ o+=lit*vec3(1.0,0.80,0.40)*wake*k*0.9; 
          #endif
          #ifdef ICE
            vec2 cl=P.xz*0.9, id=floor(cl); vec2 h=l_hash22(id); vec2 ee=(cl-id-0.2-0.6*h)/0.9; float pr=max(px*0.8,0.02); o+=mix(vec3(0.6,0.85,1.0),vec3(1.0,0.9,0.75),h.y)*exp(-dot(ee,ee)/(pr*pr))*min(1.0,l_sq(0.05/pr))*wake*k*9.0*step(0.5,h.x);
          #endif
        }
        if(l_max3(o)<0.002&&dk<0.004) discard; gl_FragColor=vec4(o,clamp(dk,0.0,0.8)); }` }));
    this.flare(); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; this.mesh.name = 'fxSong'; this.mesh.visible = false;
  }
  /** every candle of the world stands up when a ring passes it, and sinks back within a breath */
  flares: THREE.Mesh | null = null;
  private flare() {
    const src = this.realm.fx.getObjectByName('flames') as THREE.Mesh | undefined, sg = src?.geometry as THREE.InstancedBufferGeometry | undefined, iC = sg?.attributes?.iC as THREE.InstancedBufferAttribute | undefined, iD = sg?.attributes?.iD as THREE.InstancedBufferAttribute | undefined; if (!iC || iC.itemSize !== 4 || !iD || iD.itemSize !== 4) return;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iC', iC.clone()); g.setAttribute('iD', iD.clone()); g.instanceCount = iC.count;
    this.flares = new THREE.Mesh(g, fxMaterial(this.ctx.U, { name: 'fxFlare', uniforms: { uAt: { value: this.at }, uSt: { value: this.st } }, vertex: /* glsl */ `${T_GLSL} attribute vec4 iC,iD; uniform vec4 uAt[${N}],uSt[${N}]; varying vec4 vF; varying vec2 vQ;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vF=vec4(0.0); vQ=vec2(0.0); if(iD.z>4.5) return; vec3 b=iC.xyz; float k=0.0; for(int i=0;i<${N};i++){ vec4 S=uSt[i]; float q=distance(b,uAt[i].xyz), s=uAt[i].w-q; if(S.x<0.004||s<0.0) continue; k=max(k,(0.35+0.65*S.x)*smoothstep(0.0,0.5,s)*exp(-s/S.z*2.1)); } if(k<0.02) return;
        float n=fract(iD.y*7.31+0.13), H=(0.22+0.34*n)*k, W=0.060+0.055*k; vec4 g=uViewProjJ*vec4(b+vec3(0.0,H*0.55,0.0),1.0); if(g.w<0.4) return; float pm=t_ppm(g.w); vec2 r=max(vec2(W,H)*pm,vec2(1.3,1.8)); r*=2.6; vF=vec4(k,min(1.0,H*pm/1.8),iD.y,H); vQ=position.xy; g.xy+=vec2(position.x*r.x+position.y*r.y*0.10*sin(uTime*9.0+iD.y*40.0)*k,position.y*r.y)*2.0/uRes*g.w; gl_Position=g; }`,
      fragment: /* glsl */ `varying vec4 vF; varying vec2 vQ; void main(){ vec2 p=vQ*2.6; float y=p.y*0.5+0.5, w=mix(0.95,0.10,smoothstep(0.0,1.05,y))*smoothstep(-0.12,0.22,y); float body=exp(-l_sq(p.x/max(w,0.05))*1.6)*smoothstep(1.35,0.7,y)*smoothstep(-0.10,0.12,y); float halo=exp(-dot(p*vec2(0.62,0.80),p*vec2(0.62,0.80))*0.85)*smoothstep(2.6,1.7,length(p)); gl_FragColor=vec4((mix(vec3(1.0,0.40,0.08),vec3(1.0,0.82,0.50),body)*body*6.5+vec3(1.0,0.46,0.12)*halo*0.55)*vF.x*vF.y,0.0); }` }));
    this.flares.frustumCulled = false; this.flares.renderOrder = 29; this.flares.name = 'fxFlare'; this.flares.visible = false;
  }
  /** is the note still being held? the event only says that it began */
  private holding() { const i = this.ctx.input as any; try { return !!(i.keys?.has?.('KeyF') || i.keys?.has?.('Enter') || (i.device === 'mouse' && i.lmb > 0) || i.zones?.some?.((z: any) => z.on && z.id === 'sing') || i.singHeld); } catch { return false; } }
  /** he sings; or, at the hour of an awakening, the heart of a world does, and that is heard everywhere */
  born(from?: THREE.Vector3) { const k = (this.i = (this.i + 1) % N), p = this.ctx.player, u = this.scale; if (from) this.at[k].set(from.x, from.y, from.z, 0.12); else this.at[k].set(p.pos.x + p.up.x * 1.15, p.pos.y + p.up.y * 1.15, p.pos.z + p.up.z * 1.15, 0.12); this.v[k] = (from ? 60 : 27) * u; this.st[k].set(1, this.ctx.U.uTime.value, 6 * u, from ? 1 : 0); this.left[k] = (from ? FAR : SOFT) * u; this.held = from ? -1 : k; this.mesh.visible = true; if (this.flares) this.flares.visible = true; }
  private get scale() { return this.realm.id === 'deep' ? 2 : 1; }
  update(dt: number) {
    const U = this.ctx.U, u = this.scale, p = this.ctx.player; let any = false; if (this.held >= 0 && !this.holding()) this.held = -1;
    const n = p.ground && p.height < 6 ? p.ground.n : null; if (n) { const y = p.pos.y - p.height - this.realm.physics.hover; this.plane.set(n.x, n.y, n.z, n.x * p.pos.x + n.y * y + n.z * p.pos.z); }
    for (let i = 0; i < N; i++) { const a = this.at[i], s = this.st[i]; if (s.x <= 0) continue; const age = U.uTime.value - s.y, hold = i === this.held && age > 0.28; if (hold) { this.left[i] = Math.max(this.left[i], Math.min(FAR * u, a.w + 60 * u)); s.w = Math.min(1, s.w + dt * 2); this.v[i] += (Math.max(46, (U as any).uSongV?.value ?? 46) * 0.8 - this.v[i]) * damp(dt, 0.35); }
      /* a soft ring is slowed by the distance it has left, and is gone when it rests */ const L = this.left[i], rest = Math.max(L - a.w, 0); if (!hold) this.v[i] = Math.min(this.v[i], rest * (2.0 - 1.1 * s.w) + 0.3 * u); a.w += this.v[i] * dt; const k = a.w / L; s.x = hold || s.w > 0.5 ? Math.max(0, 1 - Math.pow(Math.min(1, k), 3)) : Math.max(0, 1 - Math.pow(Math.min(1, k * 1.02), 2.6)); s.z = 4 * u + a.w * 0.35; if (s.x < 0.004) s.x = 0; else any = true; }
    this.mesh.visible = any; if (this.flares) this.flares.visible = any;
  }
  dispose() { for (const m of [this.mesh, this.flares]) if (m) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
