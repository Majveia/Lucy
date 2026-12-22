import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';

/** A sheet between two worlds: black that can cover the stage, stars that rush, and one ring that stays while everything behind it changes. */
export class Bridge {
  readonly u = { uRing: { value: new THREE.Vector4(0.5, 0.004, 0, 0) }, uCentre: { value: new THREE.Vector2(0, 0) }, uWarp: { value: new THREE.Vector4(0, 0, 0, 0) }, uTint: { value: new THREE.Color(1, 0.72, 0.42) } }; readonly mesh: THREE.Mesh;
  constructor(ctx: Ctx) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'bridge', uniforms: this.u as any, blend: 'premul', depthTest: false, vertex: 'void main(){ gl_Position=vec4(position.xy,0.5,1.0); }', fragment: /* glsl */ `
      uniform vec4 uRing,uWarp; uniform vec2 uCentre; uniform vec3 uTint; /* ring: radius, width, intensity, wobble · warp: distance, tail, intensity, cover */
      void main(){ vec2 p=(gl_FragCoord.xy/uRes*2.0-1.0)*vec2(uRes.x/uRes.y,1.0)-uCentre; float r=length(p), a=atan(p.y,p.x); vec3 c=vec3(0.0); float px=2.0/uRes.y;
        if(uWarp.z>0.001) for(int i=0;i<9;i++){ float n=26.0+float(i)*21.0; float f=a/L_TAU*n+float(i)*0.37; float id=floor(f); vec3 h=l_hash33(vec3(id,float(i)*7.0,3.0)); float ac=(id+0.15+0.7*h.x-float(i)*0.37)/n*L_TAU; float z=fract(h.y-uWarp.x*(0.45+0.45*h.z)); float b=0.03+0.42*h.z*h.z; float r1=b/max(z,0.012), r0=b/(z+uWarp.y*(0.30+0.5*h.x)+0.0006); float da=(a-ac)*r; float mag=pow(h.x,7.0); float w=px*(0.50+0.55*mag+0.5*smoothstep(0.4,0.0,z)*mag); float seg=smoothstep(r0-w*2.0,r0+(r1-r0)*0.7+w,r)*smoothstep(r1+w*2.0,r1-w,r); float k=exp(-da*da/(w*w))*seg*smoothstep(1.0,0.6,z)*smoothstep(0.015,0.09,r1); float e=0.05+3.6*mag; float thin=min(1.0,(0.030+w)/(0.030+(r1-r0)*0.55)); c+=mix(vec3(1.0,0.74,0.46),vec3(0.70,0.83,1.0),smoothstep(0.15,0.75,h.z))*k*e*thin*uWarp.z*2.6; }
        if(uRing.z>0.001){ float wob=uRing.w*0.03*sin(a*3.0+uTime*0.7); float d=r-uRing.x*(1.0+wob); float w=max(uRing.y,px*0.8); float dop=1.0+0.35*sin(a+0.4); c+=uTint*(exp(-d*d/(w*w))*uRing.z+exp(-abs(d)/(w*7.0))*uRing.z*0.035*step(-w,d))*dop*min(1.0,uRing.y/(px*0.8)+0.35); }
        gl_FragColor=vec4(c,clamp(uWarp.w,0.0,1.0)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.visible = false;
  }
  attach(s: THREE.Scene) { if (this.mesh.parent !== s) s.add(this.mesh); }
  /** ring in half frame heights */
  set(ring: [number, number, number, number], warp: [number, number, number, number], cx = 0, cy = 0) { this.u.uRing.value.set(...ring); this.u.uWarp.value.set(...warp); this.u.uCentre.value.set(cx, cy); this.mesh.visible = ring[2] > 0.001 || warp[2] > 0.001 || warp[3] > 0.001; }
  detach() { this.mesh.removeFromParent(); this.mesh.visible = false; }
  dispose() { this.detach(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
