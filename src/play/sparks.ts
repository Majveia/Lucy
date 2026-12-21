import * as THREE from 'three';
import type { Ctx, Realm } from '../core/types';
import { fxMaterial } from '../core/scene-kit';

/** Ribbons of cut light. Follow them and the scale climbs; every path is a melody and a guide line. */
export class Sparks {
  private mesh: THREE.Mesh | null = null; private pos: THREE.Vector3[] = []; private path: number[] = []; private taken!: THREE.InstancedBufferAttribute; private left: number[] = []; chain = 0; private chainT = 0; total = 0; collected = 0; private realm: Realm | null = null; private cell = new Map<string, number[]>(); private stash = new Map<string, Float32Array>();
  constructor(private ctx: Ctx) {}
  attach(r: Realm) {
    this.detach(); this.realm = r; if (!r.paths.length) return; const col: number[] = [], idx: number[] = []; this.pos = []; this.path = []; this.left = []; this.cell.clear(); this.collected = 0; const c = new THREE.Color();
    r.paths.forEach((p, i) => { const cv = new THREE.CatmullRomCurve3(p.points, p.closed ?? false, 'centripetal'); c.set((p.color ?? 0xffc983) as any); this.left[i] = p.count; for (let k = 0; k < p.count; k++) { const v = cv.getPointAt(p.closed ? k / p.count : (k + 0.5) / p.count); this.pos.push(v); this.path.push(i); col.push(c.r, c.g, c.b); idx.push(k); } });
    const n = this.pos.length; this.total = n; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const P = new Float32Array(n * 3); this.pos.forEach((v, i) => { v.toArray(P, i * 3); const k = this.key(v); let l = this.cell.get(k); if (!l) this.cell.set(k, (l = [])); l.push(i); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(col), 3)); g.setAttribute('iIdx', new THREE.InstancedBufferAttribute(new Float32Array(idx), 1)); const t = this.stash.get(r.id) ?? new Float32Array(n).fill(-1); this.stash.set(r.id, t); this.taken = new THREE.InstancedBufferAttribute(t, 1); this.taken.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iTaken', this.taken); g.instanceCount = n; for (let i = 0; i < n; i++) if (t[i] >= 0) { t[i] = -100; this.left[this.path[i]]--; this.collected++; }
    const m = fxMaterial(this.ctx.U, { name: 'sparks', vertex: /* glsl */ `
      attribute vec3 iPos,iCol; attribute float iIdx,iTaken; varying vec2 vQ; varying vec3 vC; varying float vA,vR,vB;
      void main(){ float age=iTaken==-1.0?-1.0:uTime-iTaken; if(iTaken<=-50.0||age>1.1){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } vec3 p=iPos; float bob=sin(uTime*1.7+iIdx*0.7)*0.12; p.y+=bob; float d=distance(uCam,p); float s=0.34; vB=0.0;
        if(age>=0.0){ float k=smoothstep(0.0,1.0,age/0.5); vec3 to=uPlayer+vec3(0.0,1.0,0.0); float a=iIdx+age*16.0; p=mix(p,to,k*k)+vec3(cos(a),sin(a*0.7),sin(a))*0.7*(1.0-k)*smoothstep(0.0,0.1,age); vB=exp(-age*6.0)*3.0; s*=mix(1.6,0.0,smoothstep(0.25,0.55,age)); }
        /* travelling pulse of light guides the eye along the path */ float run=exp(-6.0*abs(fract(iIdx*0.035-uTime*0.42)-0.5)); vA=(0.65+2.2*run+0.8*uBeat.x*step(0.5,fract(iIdx*0.25)))*smoothstep(900.0,300.0,d); s=max(s,d*0.0022); vR=uTime*1.3+iIdx*0.6; vC=iCol; vQ=position.xy*3.2;
        vec4 v=viewMatrix*vec4(p,1.0); v.xy+=position.xy*s*3.2; gl_Position=projectionMatrix*v; }`, fragment: /* glsl */ `
      varying vec2 vQ; varying vec3 vC; varying float vA,vR,vB;
      void main(){ vec2 q=vQ; float r=length(q); float cs=max(abs(cos(vR)),0.18); vec2 g=vec2(q.x/cs,q.y*0.74); float d=abs(g.x)+abs(g.y)-1.0; float w=fwidth(d); float in0=1.0-smoothstep(-w,w,d); float side=sign(q.x)*sign(cos(vR)); float facet=0.45+0.4*side*sin(vR)+0.35*sign(q.y); float edge=exp(-abs(d)*22.0)+exp(-abs(q.x)*30.0/cs)*in0*0.5+exp(-abs(q.y)*34.0)*in0*0.5; vec3 fire=l_spectrum(fract(q.y*0.45+q.x*0.3+vR*0.3));
        vec3 c=vC*(in0*(0.35+max(facet,0.0)*1.5)+edge*2.2); c+=fire*in0*0.28; float halo=exp(-r*2.1)*0.20+0.012/(r*r+0.03)*smoothstep(3.2,1.0,r); c+=vC*halo*0.8; float star=exp(-abs(q.x)*9.0)*exp(-abs(q.y)*1.3)+exp(-abs(q.y)*9.0)*exp(-abs(q.x)*1.6); c+=mix(vC,vec3(1.0),0.4)*star*(0.35+vB); gl_FragColor=vec4(c*vA*(1.0+vB)*1.5,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; r.fx.add(this.mesh);
  }
  detach() { if (this.mesh) { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh = null; } this.pos = []; this.realm = null; }
  private key(v: THREE.Vector3) { return `${Math.floor(v.x / 24)},${Math.floor(v.y / 24)},${Math.floor(v.z / 24)}`; }
  update(dt: number) {
    if (!this.mesh || !this.realm) return; this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; const p = this.ctx.player; const n = Math.max(1, Math.ceil((p.speed * dt) / 3)); const q = new THREE.Vector3(); const R = 2.7 + Math.min(p.speed * 0.022, 2.6); const seen = new Set<string>();
    for (let s = 1; s <= n; s++) { q.lerpVectors(p.prevPos, p.pos, s / n); q.y += 0.8; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const k = `${Math.floor(q.x / 24) + dx},${Math.floor(q.y / 24) + dy},${Math.floor(q.z / 24) + dz}`; if (seen.has(k + s)) continue; seen.add(k + s); const l = this.cell.get(k); if (!l) continue; for (const i of l) if (this.taken.array[i] === -1 && this.pos[i].distanceToSquared(q) < R * R) this.take(i); } }
  }
  private take(i: number) {
    (this.taken.array as Float32Array)[i] = this.ctx.U.uTime.value; this.taken.needsUpdate = true; this.chain++; this.chainT = 2.4; this.collected++; const p = this.path[i]; this.left[p]--; this.ctx.player.addFlow(0.018); this.ctx.events.emit('spark', { chain: this.chain, index: i }); this.ctx.audio.play('spark', { note: this.chain, pos: this.pos[i] }); if (this.chain % 8 === 0) this.ctx.input.rumble(0, 0.35, 40);
    if (this.left[p] === 0) { this.ctx.events.emit('sparkPathDone', { index: p }); this.ctx.audio.play('shimmer'); this.ctx.player.addFlow(0.25); }
  }
}
