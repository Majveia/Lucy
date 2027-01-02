import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { NU } from './light';
import { Company } from './company';
import type { Hero } from './hero';

/**
 * Who stands in the light. Everything that moves is drawn once per frame as the star sees it, into a picture that lies in the plane of the
 * great window (25.2 m wide, 44.4 m high): each texel holds how far behind the window the first body stands. n_cast() in light.ts reads it.
 */
const W = 768, H = 1353;
/** a capsule: unused, unused, two points, two radii */
type Limb = [number, number, number[], number[], number, number];
/** rider: points around the body (x right, y up, z forward), radii */
const RIDER: Limb[] = [[0, 0, [0, -0.50, -0.95], [0, -0.50, 0.95], 0.15, 0.13], [0, 0, [0, -0.40, -0.38], [0.02, 0.02, -0.12], 0.075, 0.10], [0, 0, [0, -0.40, 0.40], [0.02, 0.02, 0.10], 0.075, 0.10], [0, 0, [0.02, 0.04, 0], [0, 0.62, 0.04], 0.15, 0.19], [0, 0, [0, 0.62, 0.04], [0, 0.98, 0.08], 0.10, 0.12], [0, 0, [0, 0.60, 0.1], [0.05, 0.42, 0.75], 0.07, 0.045], [0, 0, [0, 0.60, -0.1], [0.05, 0.40, -0.72], 0.07, 0.045], [0, 0, [0, 0.62, -0.05], [0, 0.00, -0.95], 0.20, 0.46]];

export class Caster {
  readonly rt: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(); private wreck: THREE.Mesh | null = null; private hero: THREE.BufferGeometry | null = null; private heroM: THREE.Mesh | null = null; private one: Hero; private crowd: THREE.Mesh[] = []; private U: NU; private rider = { uR: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3(0, 0, -1) }, uT: { value: new THREE.Vector3(0, 1, 0) } };
  constructor(private ctx: Ctx, U: NU, private company: Company, wreck: THREE.BufferGeometry | null, hero: Hero) {
    this.one = hero; this.U = U; this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); this.rt.texture.colorSpace = THREE.NoColorSpace; this.rt.texture.name = 'nave-cast'; U.tCast.value = this.rt.texture;
    const min = { blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide } as const, glsl = { glslVersion: THREE.GLSL3 } as const;
    const PLANE = 'uniform vec4 uStar; const float ZG=-208.4; float kk(vec3 p){ return (ZG-uStar.z)/(p.z-uStar.z); } vec2 win(vec3 p){ return uStar.xy+(p.xy-uStar.xy)*kk(p); } vec4 clip(vec2 q){ return vec4((q-vec2(0.0,29.0))/vec2(12.6,22.2),0.0,1.0); }';
    const put = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); return o; };
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); put(tri, new THREE.ShaderMaterial({ ...glsl, name: 'nave-cast-clear', depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: 'out vec4 o; void main(){ o=vec4(900.0); }' }), 0);
    if (wreck) { this.wreck = put(wreck, new THREE.ShaderMaterial({ ...glsl, ...min, name: 'nave-cast-wreck', uniforms: { uStar: U.uStar }, vertexShader: PLANE + 'out float vZ; void main(){ vZ=position.z-ZG; gl_Position=clip(win(position)); }', fragmentShader: 'in float vZ; out vec4 o; void main(){ o=vec4(vZ); }' }), 1); }
    if (hero.geo) { this.hero = hero.geo; this.heroM = put(hero.geo, new THREE.ShaderMaterial({ ...glsl, ...min, name: 'nave-cast-hero', uniforms: { uStar: U.uStar, uAt: hero.uni.uAt }, vertexShader: PLANE + 'uniform vec4 uAt; out float vZ; void main(){ float c=cos(uAt.w), s=sin(uAt.w); vec3 p=uAt.xyz+vec3(position.x*c+position.z*s,position.y,-position.x*s+position.z*c); vZ=p.z-ZG; gl_Position=clip(win(p)); }', fragmentShader: 'in float vZ; out vec4 o; void main(){ o=vec4(vZ); }' }), 2); }
    const quad = (list: { d: number; b: Limb }[]) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = (n: string, f: (e: { d: number; b: Limb }) => number[]) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(f)), 4)); a('iB', e => [e.d, e.b[0], e.b[1], 0]); a('iP', e => [...e.b[2], e.b[4]]); a('iQ', e => [...e.b[3], e.b[5]]); g.instanceCount = list.length; return g; };
    const mat = (name: string, body: string, uniforms: Record<string, { value: any }>) => new THREE.ShaderMaterial({ ...glsl, ...min, name, uniforms: { uStar: U.uStar, ...uniforms }, vertexShader: PLANE + `precision highp sampler2D; in vec4 iB,iP,iQ; out vec2 vP; flat out vec4 vE; flat out vec4 vR; ${body}
      void main(){ vec3 A,B; float s=ends(A,B); vec2 a=win(A), b=win(B); float ra=iP.w*s*kk(A), rb=iQ.w*s*kk(B), R=max(ra,rb)+0.01; vec2 d=b-a; float l=length(d); vec2 u=l>1e-4?d/l:vec2(1.0,0.0), n=vec2(-u.y,u.x); vP=(a+b)*0.5+u*position.x*(l*0.5+R)+n*position.y*R; vE=vec4(a,b); vR=vec4(ra,rb,A.z-ZG,B.z-ZG); gl_Position=clip(vP); }`, fragmentShader: 'in vec2 vP; flat in vec4 vE; flat in vec4 vR; out vec4 o; void main(){ vec2 d=vE.zw-vE.xy; float t=clamp(dot(vP-vE.xy,d)/max(dot(d,d),1e-6),0.0,1.0); if(length(vP-vE.xy-d*t)>mix(vR.x,vR.y,t)) discard; o=vec4(mix(vR.z,vR.w,t)); }' });
    { const m = new THREE.ShaderMaterial({ ...glsl, ...min, name: 'nave-cast-company', uniforms: { uStar: U.uStar, ...company.uni }, vertexShader: 'precision highp sampler2D;' + PLANE + Company.GLSL + 'out float vZ; void main(){ vec3 p=c_pos(uBt.x); vZ=p.z-ZG; gl_Position=clip(win(p)); }', fragmentShader: 'in float vZ; out vec4 o; void main(){ o=vec4(vZ); }' }); this.crowd = company.shadow.map(g => put(g, m, 2)); }
    put(quad(RIDER.map(b => ({ d: 0, b }))), mat('nave-cast-rider', 'uniform vec3 uR,uF,uT; float ends(out vec3 A,out vec3 B){ vec3 r=normalize(cross(uF,uT)+1e-5); mat3 m=mat3(r,uT,uF); A=uR+m*iP.xyz; B=uR+m*iQ.xyz; return 1.0; }', this.rider), 3);
  }
  /** club: 0 while the hall sleeps (then the shadows of the wreckage are in the baked light already) */
  render(club: boolean) {
    const r = this.ctx.renderer, P = this.ctx.player; const seen = !!P && Math.abs(P.pos.x) < 14 && P.pos.y > -1; this.U.uCast.value = club || seen || this.company.ready ? 1 : 0; if (!this.U.uCast.value) return; this.rider.uR.value.copy(P.body ?? P.pos); this.rider.uF.value.copy(P.fwd); this.rider.uT.value.copy(P.up); if (this.rider.uF.value.lengthSq() < 0.5) this.rider.uF.value.set(0, 0, -1);
    if (this.wreck) this.wreck.visible = true; if (this.heroM) this.heroM.visible = this.one.near; void club; for (const m of this.crowd) m.visible = this.company.group.visible; const o = r.getRenderTarget(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(o);
  }
  dispose() { this.rt.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { if (m !== this.wreck && m.geometry !== this.hero && !this.crowd.includes(m)) m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}
