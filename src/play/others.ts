import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../core/types';
import { fxMaterial } from '../core/scene-kit';

/**
 * Other travellers. Whoever has this universe open at the same moment appears in yours as a moving light:
 * no names, no chat, only a light, its wake, and its song, which touches your world exactly like your own does.
 *
 * Works through the page host's presence channel when there is one (`window.claude.use('room')`) and is silent otherwise.
 * Everything received comes from strangers: numbers are clamped, realm names are looked up in a fixed list, nothing else is used.
 */
const MAX = 24, LEN = 28, STEP = 0.07;
const REALMS: RealmId[] = ['night', 'deep', 'nave', 'sea', 'garden', 'dunes', 'eye', 'between'];
const HUES = [0xffd08a, 0x9fd4ff, 0xffa8c8, 0xa8ffd8, 0xd8b8ff, 0xffe9c4, 0x8fe0ff, 0xffc09a];

interface Peer { id: string; realm: RealmId; pos: THREE.Vector3; vel: THREE.Vector3; at: number; song: number; row: number; show: THREE.Vector3; showV: THREE.Vector3; fresh: boolean; alpha: number; here: boolean; color: THREE.Color; seed: number }

const num = (v: unknown, lim: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
const vec = (v: unknown, lim: number, o: THREE.Vector3) => (Array.isArray(v) ? o.set(num(v[0], lim), num(v[1], lim), num(v[2], lim)) : o.set(0, 0, 0));
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

export class Others {
  private peers = new Map<string, Peer>(); private room: any = null; private sent = 0; private song = 0; private realm: Realm | null = null; private hinted = false;
  private hist = new Float32Array(MAX * LEN * 4); private tex = new THREE.DataTexture(this.hist, LEN, MAX, THREE.RGBAFormat, THREE.FloatType); private head = 0; private acc = 0;
  private info = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); private col = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private wake: THREE.Mesh; private star: THREE.Mesh; private uHead = { value: 0 }; private uFrac = { value: 0 };
  /** how many other lights are awake anywhere */
  get count() { return this.peers.size; }

  constructor(private ctx: Ctx) {
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.info.setUsage(THREE.DynamicDrawUsage); this.col.setUsage(THREE.DynamicDrawUsage);
    const common = /* glsl */ `uniform highp sampler2D tHist; uniform int uHead; attribute vec4 iInfo; attribute vec3 iCol; varying vec3 vC; varying float vA; varying vec2 vQ;
      vec3 past(int row,int k){ return texelFetch(tHist,ivec2((uHead-k+${LEN * 4})%${LEN},row),0).xyz; }`;
    const uniforms = () => ({ tHist: { value: this.tex }, uHead: this.uHead, uFrac: this.uFrac });
    // wake: one ribbon per traveller, bent through the last two seconds of flight
    const strip = new THREE.InstancedBufferGeometry(); const P: number[] = [], I: number[] = []; for (let k = 0; k < LEN - 1; k++) { P.push(k, -1, 0, k, 1, 0); if (k < LEN - 2) { const a = k * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); strip.setIndex(I); strip.setAttribute('iInfo', this.info); strip.setAttribute('iCol', this.col); strip.instanceCount = 0;
    this.wake = new THREE.Mesh(strip, fxMaterial(ctx.U, { name: 'others-wake', uniforms: uniforms(), vertex: common + /* glsl */ `
      void main(){ int row=gl_InstanceID; int k=int(position.x+0.5); vec3 a=past(row,k), b=past(row,k+1); if(k==0) a=iInfo.xyz; float t=float(k)/${(LEN - 2).toFixed(1)};
        vec4 ca=uViewProjJ*vec4(a,1.0), cb=uViewProjJ*vec4(b,1.0); vec2 d=(ca.xy/max(ca.w,1e-3)-cb.xy/max(cb.w,1e-3))*uRes; float l=length(d); vec2 n=l>1e-3?vec2(-d.y,d.x)/l:vec2(0.0,1.0);
        float px=mix(2.6,0.7,t); float world=0.16*(1.0-t)*uRes.y/(2.0*uCamNF.z*max(ca.w,0.1)); float w=max(px,world); vA=iInfo.w*(1.0-t)*(1.0-t)*smoothstep(0.0,0.02,t+0.02)*min(1.0,(px+world)/w); vQ=vec2(t,position.y); vC=iCol;
        gl_Position=ca; gl_Position.xy+=n*position.y*w*ca.w/uRes; if(ca.w<0.2||cb.w<0.2||iInfo.w<0.004) gl_Position=vec4(2.0,2.0,2.0,1.0); }`, fragment: /* glsl */ `
      varying vec3 vC; varying float vA; varying vec2 vQ; void main(){ float e=1.0-abs(vQ.y); float c=smoothstep(0.0,0.9,e); gl_FragColor=vec4(mix(vC,vec3(1.0),0.35*(1.0-vQ.x))*vA*c*3.2,0.0); }` }));
    // the light itself: a hard core, a restrained star and a breath
    const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.setAttribute('iInfo', this.info); quad.setAttribute('iCol', this.col); quad.instanceCount = 0;
    this.star = new THREE.Mesh(quad, fxMaterial(ctx.U, { name: 'others-star', uniforms: uniforms(), vertex: common + /* glsl */ `
      varying float vP; void main(){ vec4 c=uViewProjJ*vec4(iInfo.xyz,1.0); float px=clamp(1.1*uRes.y/(2.0*uCamNF.z*max(c.w,0.1)),7.0,uRes.y*0.09); vP=px; vA=iInfo.w; vC=iCol; vQ=position.xy; gl_Position=c; gl_Position.xy+=position.xy*px*2.0*c.w/uRes; if(c.w<0.3||iInfo.w<0.004) gl_Position=vec4(2.0,2.0,2.0,1.0); }`, fragment: /* glsl */ `
      varying vec3 vC; varying float vA,vP; varying vec2 vQ; void main(){ vec2 p=vQ*vP; float r=length(p); float core=smoothstep(max(vP*0.10,1.4),max(vP*0.10,1.4)-1.2,r); float halo=exp(-r/(vP*0.14))*0.45; float s=exp(-abs(p.x)*1.4)*exp(-abs(p.y)/(vP*0.22))+exp(-abs(p.y)*1.4)*exp(-abs(p.x)/(vP*0.34)); float ring=exp(-abs(r-vP*0.42)*1.1)*0.22; float edge=smoothstep(1.0,0.7,length(vQ));
        float br=0.85+0.15*sin(uTime*1.7+vC.r*20.0); gl_FragColor=vec4((mix(vC,vec3(1.0),0.7)*core*9.0+vC*(halo*2.2+s*1.5+ring))*vA*br*edge,0.0); }` }));
    for (const m of [this.wake, this.star]) { m.frustumCulled = false; m.renderOrder = 21; m.visible = false; }
    ctx.events.on('pulse', () => { this.song = (this.song + 1) % 1e6; this.sent = 0; });
    if (!ctx.shot) void this.join();
  }

  /** the channel is optional and may answer late, or never */
  private async join() { try { const c = (window as any).claude; if (typeof c?.use !== 'function') return; const room = await c.use('room'); if (room) this.connect(room); } catch { /* alone is fine */ } }
  connect(room: any) {
    this.room = room; const gone = () => { this.room = null; this.peers.clear(); };
    try { room.onPeers((ch: any) => { for (const p of ch.left ?? []) this.drop(p.peer); for (const p of ch.joined ?? []) this.hear(p); for (const p of ch.updated ?? []) this.hear(p); }, gone); } catch { this.room = null; }
  }
  private drop(id: unknown) { if (typeof id === 'string') this.peers.delete(id); }
  private hear(m: any) {
    if (!m || m.sameTab || m.kind !== 'viewer' || typeof m.peer !== 'string') return; const d = m.presence; if (!d || typeof d !== 'object' || !REALMS.includes(d.r)) return; let p = this.peers.get(m.peer);
    if (!p) { const used = new Set([...this.peers.values()].map(x => x.row)); let row = 0; while (used.has(row)) row++; if (row >= MAX) return; const h = hash(m.peer); p = { id: m.peer, realm: d.r, pos: new THREE.Vector3(), vel: new THREE.Vector3(), at: 0, song: num(d.s, 1e6), row, show: new THREE.Vector3(), showV: new THREE.Vector3(), fresh: true, alpha: 0, here: false, color: new THREE.Color(HUES[h % HUES.length]), seed: (h % 997) / 997 }; this.peers.set(m.peer, p); }
    if (p.realm !== d.r) p.fresh = true; p.realm = d.r; vec(d.p, 2e4, p.pos); vec(d.v, 600, p.vel); p.at = performance.now(); const s = num(d.s, 1e6);
    if (s !== p.song) { p.song = s; if (p.here && p.alpha > 0.2) this.sing(p); }
  }
  /** their song uses the oldest slot, so the world answers them without silencing you */
  private sing(p: Peer) { const u = this.ctx.U.uPulse.value; let k = 0; for (let i = 1; i < u.length; i++) if (u[i].w < u[k].w) k = i; u[k].set(p.show.x, p.show.y, p.show.z, this.ctx.U.uTime.value); this.ctx.audio.play('pulse', { pos: p.show, gain: 0.5, rate: 0.75 + p.seed * 0.5 }); }

  attach(r: Realm) { this.detach(); this.realm = r; r.fx.add(this.wake, this.star); for (const p of this.peers.values()) p.fresh = true; }
  detach() { this.wake.removeFromParent(); this.star.removeFromParent(); this.realm = null; }

  update(dt: number) {
    const { ctx } = this, r = this.realm; if (!r) return; const now = performance.now();
    if (this.room && now - this.sent > 130) { this.sent = now; const p = ctx.player, f = (x: number) => Math.round(x * 10) / 10; try { this.room.presence({ r: r.id, p: [f(p.pos.x), f(p.pos.y), f(p.pos.z)], v: [f(p.vel.x), f(p.vel.y), f(p.vel.z)], s: this.song })?.catch?.(() => {}); } catch { this.room = null; } }
    const any = this.peers.size > 0; this.wake.visible = this.star.visible = any; if (!any || dt <= 0) return;
    this.acc += dt; const roll = this.acc >= STEP; if (roll) { this.acc %= STEP; this.head = (this.head + 1) % LEN; this.uHead.value = this.head; } let top = 0;
    for (const p of this.peers.values()) {
      const age = Math.min((now - p.at) / 1000, 1.2); let see = p.realm === r.id; _t.copy(p.pos).addScaledVector(p.vel, age);
      if (!see && r.id === 'deep') { // they are somewhere else: a small light circling the door they went through
        const g = r.gates.find(g => g.to === p.realm); if (g) { see = true; const a = ctx.time * (0.25 + p.seed * 0.3) + p.seed * 40, R = g.radius * (1.35 + 0.5 * p.seed); _x.set(g.normal.z, 0, -g.normal.x); if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(g.normal, _x).normalize(); _t.copy(g.position).addScaledVector(_x, Math.cos(a) * R).addScaledVector(_y, Math.sin(a) * R).addScaledVector(g.normal, Math.sin(a * 0.7 + p.seed * 9) * R * 0.25); } }
      p.here = see; if (see && p.fresh) { p.show.copy(_t); p.showV.copy(p.vel); p.fresh = false; for (let k = 0; k < LEN; k++) this.hist.set([_t.x, _t.y, _t.z, 1], (p.row * LEN + k) * 4); this.tex.needsUpdate = true; }
      if (see) { const w = 7; _a.copy(_t).sub(p.show).multiplyScalar(w * w).addScaledVector(p.showV.clone().sub(p.vel), -2 * w); p.showV.addScaledVector(_a, dt); p.show.addScaledVector(p.showV, dt); if (p.show.distanceToSquared(_t) > 250 * 250) { p.show.copy(_t); p.showV.copy(p.vel); } }
      const close = p.show.distanceTo(ctx.player.pos), idle = now - p.at > 20000 ? 0.45 : 1; const goal = see ? idle * Math.min(1, Math.max(0, (close - 1.2) / 3)) : 0; p.alpha += (goal - p.alpha) * Math.min(1, dt * 1.6); if (p.alpha < 0.004 && !see) p.fresh = true;
      this.info.setXYZW(p.row, p.show.x, p.show.y, p.show.z, p.alpha); this.col.setXYZ(p.row, p.color.r, p.color.g, p.color.b); if (roll) { this.hist.set([p.show.x, p.show.y, p.show.z, 1], (p.row * LEN + this.head) * 4); } top = Math.max(top, p.row + 1);
      if (!this.hinted && see && p.realm === r.id && close < 400 && p.alpha > 0.5) { this.hinted = true; ctx.ui.hint('Another light is here.', 5); }
    }
    for (let i = 0; i < top; i++) { let used = false; for (const p of this.peers.values()) if (p.row === i) used = true; if (!used) this.info.setW(i, 0); }
    if (roll) this.tex.needsUpdate = true; this.info.needsUpdate = this.col.needsUpdate = true; (this.wake.geometry as THREE.InstancedBufferGeometry).instanceCount = (this.star.geometry as THREE.InstancedBufferGeometry).instanceCount = top;
  }
}
const _t = new THREE.Vector3(), _a = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3();
