import * as THREE from 'three';
import type { Ctx, Realm } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { T_GLSL } from './glsl';
import { bloomGeometry, bloomMaterial } from './bloom';
import { figureGLSL, type Figure } from './song';

/**
 * The song in the meadow. The figure is written into the map in which the garden keeps the wake of the rider (realm.trail, a torus of
 * 88 m around him): every blade bows by the garden's own rules away from the lines, and along the lines the garden's flowers open.
 * Between them stand flowers of the song, set exactly on the lines: they grow as the front passes and go as the tone sinks.
 */
const SIDE = 88, ROOM = 2;
export class Rosette {
  readonly mesh: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private n: number; private iP: THREE.InstancedBufferAttribute; private iT: THREE.InstancedBufferAttribute; private plan: Float32Array; private k = 1e9; private half = 0; private end = -1;
  constructor(private ctx: Ctx, private realm: Realm, private F: Figure, private U: { uAt: { value: THREE.Vector4[] }; uSt: { value: THREE.Vector4[] } }) {
    const lv = ctx.quality.level, n = (this.n = lv >= 2 ? 1050 : lv === 1 ? 520 : 260), { fold, K, A, r0 } = F; /* places on the nodal lines: for an angle the radius is known exactly */
    let s = 9241; const R = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff); const L: number[][] = []; while (L.length < n) { const a = R() * Math.PI * 2, m = Math.floor(Math.sqrt(R()) * 8), sg = R() < 0.5 ? -1 : 1; let r = (2 * Math.PI * m + sg * Math.PI * 0.5) / K; for (let i = 0; i < 6; i++) { const t = THREE.MathUtils.smoothstep(r, 0.45 * r0, 1.15 * r0); r = (2 * Math.PI * m + sg * Math.acos(Math.max(-1, Math.min(1, -A * t * Math.cos(fold * a))))) / K; } if (r < 0.8 || r > 32) continue; r += (R() - 0.5) * 0.16; L.push([r, a]); } L.sort((a, b) => a[0] - b[0]); this.plan = new Float32Array(n * 2); L.forEach((q, i) => this.plan.set(q, i * 2));
    const g = bloomGeometry(true); this.iP = new THREE.InstancedBufferAttribute(new Float32Array(n * ROOM * 4), 4); this.iT = new THREE.InstancedBufferAttribute(new Float32Array(n * ROOM * 4).fill(-100), 4); const S = new Float32Array(n * ROOM * 4); for (let i = 0; i < S.length; i++) S[i] = R(); g.setAttribute('iP', this.iP); g.setAttribute('iT', this.iT); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n * ROOM;
    this.mesh = new THREE.Mesh(g, bloomMaterial(ctx, 'songFlowers', {}, 'attribute vec4 iP,iT,iS;', /* glsl */ `float tau=uTime-iT.x-iS.x*0.25; if(tau<0.0||tau>iT.y+3.2) return; float a=clamp(tau/0.55,0.0,1.0), grow=1.0-pow(1.0-a,3.0); grow*=1.0+0.18*sin(a*3.1416)*(1.0-a); grow*=1.0-smoothstep(iT.y+0.4*iS.y,iT.y+2.6+0.6*iS.y,tau); float dist=distance(iP.xyz,uCam), R=mix(0.085,0.21,iS.z*iS.z); if(grow<0.02||R*t_ppm(dist)<0.45) return; bloom(iP.xyz,iS,R,mix(0.30,0.72,iS.w),smoothstep(0.15,1.1,tau),grow);`)); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'songFlowers'; realm.scene.add(this.mesh);
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = fxMaterial(ctx.U, { name: 'songBow', blend: 'premul', depthTest: false, uniforms: U, vertex: 'varying vec2 vU; void main(){ vU=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0); }', fragment: /* glsl */ `${figureGLSL(F)} varying vec2 vU;
      void main(){ vec2 w=vU*${SIDE}.0; w+=${SIDE}.0*floor((uPlayer.xz-w)/${SIDE}.0+0.5); int j=-1; float r=0.0; for(int i=0;i<S_N;i++) if(uSt[i].x>0.0){ r=length(w-uAt[i].xz); if(r<uAt[i].w){ j=i; break; } } if(j<0) discard; UU=uSt[j].x; r+=1e-3; vec2 p=w-uAt[j].xz, d; float u=s_fig(p,r,d), tau=s_since(j,r), k=s_env(tau,uSt[j].z)*smoothstep(44.0,30.0,r); if(k<0.01) discard; float G=sqrt(dot(d,d)+0.05*KK*KK), q=abs(u)/G, ln=exp(-l_sq(q/0.30)), fr=exp(-tau*3.5);
        /* away from the line on both sides, and with the front as it goes by */ vec2 push=d/G*sign(u)*(1.0-ln)*0.80+p/r*fr*0.9; gl_FragColor=vec4(push*k*0.35,(1.0-ln)*0.55*k*0.35,ln*k); }` }) as THREE.ShaderMaterial;
    m.blendDst = THREE.OneMinusConstantAlphaFactor; m.blendAlpha = 0.35; m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor; this.quad = new THREE.Mesh(q, m); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  born() { this.k = 0; this.half = (this.half + 1) % ROOM; this.mesh.visible = true; }
  update(any: boolean) {
    const a = this.U.uAt.value[0], s = this.U.uSt.value[0], now = this.ctx.U.uTime.value, n = this.n; if (this.k < n && s.x > 0) { /* the places are asked for their ground shortly before the front is there */ const P = this.iP.array as Float32Array, T = this.iT.array as Float32Array, v = 30, k0 = this.k; let c = 0; while (this.k < n && c < 160) { const i = this.k, r = this.plan[i * 2], b = this.plan[i * 2 + 1]; if (r > a.w + 5) break; const x = a.x + Math.cos(b) * r, z = a.z + Math.sin(b) * r, g = this.realm.ground(new THREE.Vector3(x, a.y + 3, z)), o = (i + this.half * n) * 4; P[o] = x; P[o + 1] = g ? g.y : a.y - 1; P[o + 2] = z; P[o + 3] = r; T[o] = s.y + 0.15 + r / (v + 6 * (r / v)); T[o + 1] = s.z; this.k++; c++; } if (this.k > k0) { this.iP.needsUpdate = true; this.iT.needsUpdate = true; this.end = now + s.z + 6; } }
    this.mesh.visible = now < this.end; if (any) this.bow();
  }
  /** after the garden has written the rider's own wake */
  private bow() { const t = (this.realm as any).trail?.pp?.read as THREE.WebGLRenderTarget | undefined; if (!t?.isWebGLRenderTarget) return; const r = this.ctx.renderer, o = r.getRenderTarget(), a = r.autoClear; r.autoClear = false; r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(o); r.autoClear = a; }
  dispose() { for (const m of [this.mesh, this.quad]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
