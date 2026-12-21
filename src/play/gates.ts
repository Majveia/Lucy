import * as THREE from 'three';
import type { Ctx, Gate, Realm, RealmId } from '../core/types';
import { fxMaterial } from '../core/scene-kit';

export const GATE_COLOR: Record<RealmId, THREE.ColorRepresentation> = { deep: 0x8fa8ff, nave: 0xb070ff, sea: 0x39b6ff, garden: 0x7dff9a, dunes: 0xffa23c, eye: 0xffe3b0, night: 0x9fc0ff, between: 0xffffff, test: 0xffffff };

/** Doors of light. The realm says where; this draws the ring and carries the rider through. */
export class Gates {
  private items: { g: Gate; o: THREE.Mesh; side: number }[] = []; private realm: Realm | null = null; private armed = 0; private near: string | null = null;
  constructor(private ctx: Ctx) {}
  attach(r: Realm) {
    this.detach(); this.realm = r; this.armed = 1.5; for (const g of r.gates) {
      const c = new THREE.Color(GATE_COLOR[g.to] as any); const m = fxMaterial(this.ctx.U, { name: 'gate', uniforms: { uCol: { value: c }, uSeed: { value: Math.random() * 10 }, uOpen: { value: g.open && !g.open() ? 0 : 1 } }, vertex: `varying vec2 vQ; varying vec3 vW; void main(){ vQ=position.xy; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragment: /* glsl */ `
        uniform vec3 uCol; uniform float uSeed,uOpen; varying vec2 vQ; varying vec3 vW;
        void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); if(r>1.6) discard; float n=l_n2(vec2(a/L_TAU*3.0+uTime*0.02,r*0.35-uTime*0.05)+uSeed,0.0).r; float n2=l_n2(vec2(a/L_TAU*6.0-uTime*0.03,r*0.7-uTime*0.11)+uSeed,0.0).g; float near=smoothstep(260.0,20.0,distance(uPlayer,vW));
          float ring=exp(-abs(r-1.0)*70.0)*3.5+exp(-abs(r-1.0-0.03*sin(a*12.0+uTime))*18.0)*0.5; float flame=smoothstep(1.55,1.0,r)*smoothstep(0.96,1.02,r)*pow(n2,2.0)*2.2; float well=smoothstep(1.0,0.0,r); float rays=pow(n,3.0)*well*2.0; float core=exp(-r*r*7.0)*(0.7+2.5*near);
          vec3 c=uCol*(ring+flame+rays*0.8)+mix(uCol,vec3(1.0),0.55)*core*0.6; c+=l_spectrum(fract(r*3.0-uTime*0.1))*well*pow(n2,3.0)*0.35; gl_FragColor=vec4(c*(1.0+0.35*uBeat.x)*uOpen,0.0); }` });
      const o = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), m); if (g.style === 'bare') o.visible = false; o.position.copy(g.position); o.scale.setScalar(g.radius); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), g.normal.clone().normalize()); r.fx.add(o); this.items.push({ g, o, side: 0 });
    }
  }
  detach() { for (const i of this.items) { i.o.parent?.remove(i.o); i.o.geometry.dispose(); (i.o.material as THREE.Material).dispose(); } this.items = []; this.realm = null; this.near = null; }
  update(dt: number) {
    if (!this.realm) return; this.armed -= dt; const p = this.ctx.player; let near: string | null = null;
    for (const it of this.items) { const open = it.g.open ? it.g.open() : true; const u = (it.o.material as THREE.ShaderMaterial).uniforms.uOpen; u.value += ((open ? 1 : 0) - u.value) * Math.min(1, dt * 1.4); it.o.visible = it.g.style !== 'bare' && u.value > 0.004; if (!open) { it.side = 0; continue; } const d = p.pos.clone().sub(it.g.position); const s = d.dot(it.g.normal); const lateral = Math.sqrt(Math.max(d.lengthSq() - s * s, 0)); const dist = d.length(); if (dist < it.g.radius * 9) { near = it.g.to; if (this.near !== it.g.to) { this.ctx.events.emit('gateNear', { to: it.g.to }); this.ctx.preload(it.g.to).catch(() => {}); } }
      // a gentle pull into the centre of the door
      if (dist < it.g.radius * 3.2 && lateral > 0.5 && p.speed > 4) { const pull = (1 - dist / (it.g.radius * 3.2)) * 26 * dt; d.addScaledVector(it.g.normal, -s).normalize(); p.vel.addScaledVector(d, -pull); }
      const crossed = it.side !== 0 && Math.sign(s) !== it.side && lateral < it.g.radius * 1.02; it.side = Math.sign(s); if (crossed && this.armed <= 0) { this.armed = 4; this.ctx.travel(it.g.to, { color: GATE_COLOR[it.g.to] }).catch(e => console.error(e)); } }
    this.near = near;
  }
}
