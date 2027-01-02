import * as THREE from 'three';
import { Realm, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { Atmosphere, ATMOSPHERE_GLSL } from '../../core/atmosphere';
import { EnvBaker, makeSun, skyDome, sunShadowUniforms, SUN_SHADOW_GLSL } from '../../core/scene-kit';
import { surface } from '../../core/gbuffer';

/** Engine proving ground: every pass, every helper, nothing pretty. */
export default class TestRealm extends Realm {
  readonly id = 'test' as const; private atm = new Atmosphere({ aerialScale: 6 }); private sun!: any; private env!: EnvBaker; private amp = 6;
  h(x: number, z: number) { return Math.sin(x * 0.03) * Math.cos(z * 0.025) * this.amp + Math.sin(x * 0.011 + z * 0.017) * this.amp * 1.4; }
  ground(p: THREE.Vector3): GroundHit { const e = 0.3, y = this.h(p.x, p.z); return { y, n: new THREE.Vector3(this.h(p.x - e, p.z) - this.h(p.x + e, p.z), 2 * e, this.h(p.x, p.z - e) - this.h(p.x, p.z + e)).normalize(), kind: 'sand' }; }
  async build() {
    const { ctx } = this, U = ctx.U; this.look = defaultLook({ exposure: 1, ao: 1, ssr: 0.6, motionBlur: 0.5 }); this.physics = { ...this.physics, gravity: 16, cruise: 26, surge: 70, radius: 900 }; this.spawn = { position: new THREE.Vector3(0, this.h(0, 0) + 1, 0), yaw: 0, pitch: -0.05, speed: 0 };
    this.atm.sun.set(0.5, 0.28, -0.8).normalize(); U.uSunDir.value.copy(this.atm.sun); this.atm.sunlight(U.uSunCol.value);
    this.sun = makeSun(ctx, { reach: 160 }); this.sun.position.copy(this.atm.sun); this.sun.color.copy(U.uSunCol.value); this.sun.intensity = 1; this.scene.add(this.sun);
    this.atm.update(ctx.renderer, ctx.camera, false); this.env = new EnvBaker(ctx.renderer, U, ATMOSPHERE_GLSL + 'vec3 env(vec3 d){ return atmSky(d); }', this.atm.uniforms); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 1;
    this.scene.add(skyDome(U, ATMOSPHERE_GLSL + 'vec3 sky(vec3 rd, vec2 uv){ return atmSky(rd)+atmSun(rd); }', this.atm.uniforms));
    const g = new THREE.PlaneGeometry(1600, 1600, 320, 320); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.h(p.getX(i), p.getZ(i))); g.computeVertexNormals();
    const m = surface(new THREE.MeshStandardMaterial({ color: 0xb98a5a, roughness: 0.9 }), U, { albedo: 'float n=texture(tNoise2,vWPos.xz*0.02).r; diffuseColor.rgb*=0.6+0.8*n; diffuseColor.rgb+=vec3(0.9,0.6,0.2)*l_pulse(vWPos,30.0,1.0);', normal: 'vec2 nn=(texture(tNoise2,vWPos.xz*0.13).rg-0.5); normal=normalize(normal+l_toView(normalize(vec3(nn.x,0.0,nn.y)+1e-4))*0.15);' }); const ground = new THREE.Mesh(g, m); ground.receiveShadow = true; this.scene.add(ground);
    const mats = [new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 1 }), new THREE.MeshPhysicalMaterial({ color: 0x301018, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, metalness: 1, iridescence: 1, iridescenceIOR: 1.6 }), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff7a2a, emissiveIntensity: 12 })];
    for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 5 + i * 1.6, x = Math.cos(a) * r, z = -8 + Math.sin(a) * r; const o = new THREE.Mesh(i % 3 ? new THREE.IcosahedronGeometry(1.2, 5) : new THREE.BoxGeometry(1.6, 6, 1.6), mats[i % 5]); o.position.set(x, this.h(x, z) + (i % 3 ? 1 : 2.8), z); o.castShadow = o.receiveShadow = true; this.scene.add(o); }
    this.aerial = { glsl: ATMOSPHERE_GLSL + 'vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ if(sky) return c; vec4 a=atmAerial(vUv,d); return c*a.a+a.rgb; }', uniforms: this.atm.uniforms };
    this.volume = { glsl: SUN_SHADOW_GLSL + /* glsl */ `void volume(vec3 ro, vec3 rd, float tMax, vec4 b, vec2 uv, out vec3 L, out float T, out float dist){ float m=min(tMax,140.0), dt=m/20.0, t=dt*b.x; L=vec3(0.0); T=1.0; dist=m*0.4; float ph=l_hg(dot(rd,uSunDir),0.6)*4.0; for(int i=0;i<20;i++){ vec3 p=ro+rd*t; float d=0.006*exp(-max(p.y,0.0)*0.09)*(0.4+1.2*l_n3(p*0.02+vec3(uTime*0.01,0,0)).r); float st=exp(-d*dt); L+=T*(1.0-st)*(uSunCol*0.25*ph*l_sunShadow(p)+vec3(0.10,0.14,0.22)); T*=st; t+=dt; } }`, uniforms: sunShadowUniforms(this.sun) };
    this.paths = [{ points: [0, 1, 2, 3, 4, 5].map(i => { const z = -20 - i * 30, x = Math.sin(i * 1.3) * 18; return new THREE.Vector3(x, this.h(x, z) + 1.6, z); }), count: 60 }];
    this.views = { wide: { pos: [18, 14, 22], target: [0, 3, -12], fov: 55 }, sun: { pos: [-10, 6, 24], target: [12, 7, -20], fov: 60 }, play: {} };
  }
  update() { this.atm.update(this.ctx.renderer, this.ctx.camera); }
}
