import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { rng } from '../../core/math';

/** What is left of his breath: some thirty bubbles that let go of his hood, find each other's wake and climb to the light. */
const N = 30, LIFE = 6.0;
export class Breath {
  readonly mesh: THREE.Mesh; private a = new Float32Array(N * 4); private at: THREE.InstancedBufferAttribute; private i = 0; private next = 0; private R = rng(41); private v = new THREE.Vector3();
  constructor(private ctx: Ctx, uMoonE: { value: any }) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (let i = 0; i < N; i++) this.a[i * 4 + 3] = -1e4; this.at = new THREE.InstancedBufferAttribute(this.a, 4); this.at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.at); g.instanceCount = N;
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.breath', blend: 'premul', uniforms: { uMoonE }, vertex: /* glsl */ `attribute vec4 aA; varying vec2 vQ; varying vec3 vK; void main(){ float t=uTime-aA.w; vec3 h=l_hash33(vec3(float(gl_InstanceID),aA.w*3.0,5.0)); vQ=position.xy; vK=vec3(0.0); gl_Position=vec4(3.0,3.0,0.5,1.0); if(t<0.0||t>${LIFE.toFixed(1)}) return; float s=0.040+0.105*h.x*h.x*h.x+0.030*h.y, up=0.55+2.2*sqrt(s); vec3 p=aA.xyz; p.y+=up*(t-0.35*(1.0-exp(-t*2.5))); float wb=min(t,1.4)*(0.05+s); p.x+=wb*sin(t*(4.0+3.0*h.y)+h.z*40.0)*1.4+0.10*t*(h.z-0.5); p.z+=wb*cos(t*(3.4+3.0*h.x)+h.y*40.0)*1.4+0.10*t*(h.x-0.5); if(p.y>-0.15) return;
  vec4 v=viewMatrix*vec4(p,1.0); float D=max(-v.z,0.3), px=uCamNF.z*2.0/uRes.y*D, r=max(s*(1.0+0.06*t),px*0.8); v.xy+=vec2(position.x*(1.0+0.22*step(0.06,s)*(0.7+0.3*sin(t*9.0+h.x*20.0))),position.y*(1.0-0.20*step(0.06,s)))*r; vK=vec3(smoothstep(0.0,0.12,t)*smoothstep(${LIFE.toFixed(1)},${(LIFE * 0.7).toFixed(1)},t)*min(1.0,s/r*1.4)*exp(-D*0.012),r/px,exp(min(p.y,0.0)*0.016)); gl_Position=projectionMatrix*v; }`,
      fragment: /* glsl */ `uniform vec3 uMoonE; varying vec2 vQ; varying vec3 vK; void main(){ float r=length(vQ); if(r>1.0||vK.x<=0.004) discard; float aa=1.0/max(vK.y,1.0), e=smoothstep(1.0,1.0-1.6*aa,r); /* a bubble is a mirror from below: a bright cap, a thin bright rim, clear water in between */ float rim=smoothstep(0.62,0.92,r)*(0.35+0.65*smoothstep(-0.9,0.7,vQ.y)), cap=smoothstep(0.42,0.0,length((vQ-vec2(-0.12,0.56))*vec2(0.75,1.35))), low=smoothstep(0.30,0.0,length((vQ-vec2(0.20,-0.58))*vec2(0.8,1.5)))*0.45; float k=rim*0.75+cap*1.35+low+0.05; gl_FragColor=vec4(uMoonE*vK.z*vec3(0.20,0.62,0.74)*k*e*vK.x*1.25,e*vK.x*(0.10+0.35*rim)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'breath';
  }
  /** p: his place, fwd: where he looks; wet: he is under water */
  update(dt: number, p: THREE.Vector3, fwd: THREE.Vector3, vel: THREE.Vector3, wet: boolean) {
    const T = this.ctx.U.uTime.value; this.mesh.visible = wet || T - this.next < LIFE; if (!wet || dt <= 0) return; if (this.next < T - 1) this.next = T;
    /* he breathes out in handfuls */ while (this.next <= T) { const R = this.R, o = (this.i++ % N) * 4, q = this.v.copy(p).addScaledVector(fwd, 0.55).addScaledVector(vel, this.next - T); this.a[o] = q.x + (R() - .5) * .34; this.a[o + 1] = q.y + 1.25 + (R() - .5) * .3; this.a[o + 2] = q.z + (R() - .5) * .34; this.a[o + 3] = this.next; this.next += this.i % 9 ? .02 + .06 * R() : .30 + .35 * R(); this.at.needsUpdate = true; }
  }
}
