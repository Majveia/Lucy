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
        if(uWarp.z>0.001) for(int i=0;i<7;i++){ float n=34.0+float(i)*23.0; float f=a/L_TAU*n+float(i)*0.37; float id=floor(f); vec3 h=l_hash33(vec3(id,float(i)*7.0,3.0)); float ac=(id+0.2+0.6*h.x-float(i)*0.37)/n*L_TAU; float z=fract(h.y-uWarp.x*(0.55+0.35*h.z)); float b=0.05+0.30*h.z; float r1=b/max(z,0.012), r0=b/(z+uWarp.y*0.5+0.0006); float da=(a-ac)*r; float w=px*(0.7+0.9*smoothstep(0.5,0.0,z)); float seg=smoothstep(r0-w*2.0,r0+(r1-r0)*0.5+w,r)*smoothstep(r1+w*2.0,r1-w,r); float k=exp(-da*da/(w*w))*seg*smoothstep(1.0,0.7,z)*smoothstep(0.02,0.08,r1-0.02); float e=0.25+2.8*h.x*h.x*h.x; c+=mix(vec3(1.0,0.80,0.58),vec3(0.66,0.80,1.0),h.z)*k*e*min(1.0,(0.02+w)/(0.02+(r1-r0)*0.35))*uWarp.z*3.2; }
        if(uRing.z>0.001){ float wob=uRing.w*0.03*sin(a*3.0+uTime*0.7); float d=r-uRing.x*(1.0+wob); float w=max(uRing.y,px*0.8); float dop=1.0+0.35*sin(a+0.4); c+=uTint*(exp(-d*d/(w*w))*uRing.z+exp(-abs(d)/(w*7.0))*uRing.z*0.035*step(-w,d))*dop*min(1.0,uRing.y/(px*0.8)+0.35); }
        gl_FragColor=vec4(c,clamp(uWarp.w,0.0,1.0)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.visible = false;
  }
  attach(s: THREE.Scene) { if (this.mesh.parent !== s) s.add(this.mesh); }
  /** ring in half frame heights */
  set(ring: [number, number, number, number], warp: [number, number, number, number], cx = 0, cy = 0) { this.u.uRing.value.set(...ring); this.u.uWarp.value.set(...warp); this.u.uCentre.value.set(cx, cy); this.mesh.visible = ring[2] > 0.001 || warp[2] > 0.001 || warp[3] > 0.001; }
  detach() { this.mesh.removeFromParent(); this.mesh.visible = false; }
  dispose() { this.detach(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
