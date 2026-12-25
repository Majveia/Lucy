import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { loadBytes } from '../../core/bytes';
import { gbufferMaterial } from '../../core/scene-kit';
import { GARDEN, Shared } from './shared';

/** The tablelands: three rings of ambas, sculpted offline (`tools/garden/bake-range.mjs`) as closed walls, so that no cliff is ever a slope of big triangles.
 *  By day they stand against the light, only the flanks of their buttresses catch the sun; at the awakening the tree's light climbs them one after the other. */
export class Range {
  readonly group = new THREE.Group();
  constructor(private ctx: Ctx, private G: Shared) { this.group.name = 'range'; }
  async build() {
    const { ctx, G } = this; const b = await loadBytes(ctx.base + 'garden/range.bin.gz'); const hl = new DataView(b).getUint32(0, true); const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))) as { q: number; m: number[][] }; const D = new Uint8Array(b, 4 + hl);
    const mat = gbufferMaterial(ctx.U, { name: 'garden.range', side: THREE.DoubleSide, uniforms: { ...G.u }, vertex: `attribute vec4 aK; attribute vec4 aS; varying vec3 vW,vN; varying vec4 vK,vS; void main(){ vW=position; vN=normal; vK=aK; vS=aS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`, fragment: GARDEN + /* glsl */ `varying vec3 vW,vN; varying vec4 vK,vS;
      void main(){ vec3 n=normalize(vN), V=normalize(uCam-vW); float s=vS.x, H=vS.y, seed=vS.z; float kind=vK.x, ao=vK.y; bool tree=uKey.x>0.5; vec2 hd=normalize(n.xz+1e-4); vec3 tg=vec3(-hd.y,0.0,hd.x); float big=max(H/430.0,0.7), y=vW.y/big, u=s/big;
        /* water has drawn flutes down the wall, the wall is laid in beds; a bed runs for a while, then breaks */
        vec4 g1=texture(tNoise2,vec2(u*0.0047+seed,y*0.0014)), g2=texture(tNoise2,vec2(u*0.0190+0.3,y*0.0050+seed)), g4=texture(tNoise2,vec2(u*0.0570+0.7,y*0.0170)); float yy=y+15.0*(g1.b-0.4)+4.5*(g2.r-0.5), b0=yy/33.0+seed*7.3, id=floor(b0), f=b0-id; float hard=l_hash11(id+3.0+floor(seed*31.0)), h2=l_hash11(floor(yy/11.0)+17.0); vec4 g3=texture(tNoise2,vec2(u*0.0075+id*0.37,id*0.21)); float whole=smoothstep(0.62,0.40,g3.r);
        float under=smoothstep(0.34,0.02,f)*whole, lip=smoothstep(0.80,0.96,f)*whole; float wall=kind*smoothstep(0.92,0.62,n.y);
        vec3 rock=mix(vec3(0.074,0.050,0.046),vec3(0.205,0.134,0.082),hard*0.62+0.38*g2.r)*(0.58+0.62*g1.g)*(0.86+0.28*h2); rock*=(1.0-0.66*under*wall)*(1.0+0.35*lip*wall)*(0.80+0.40*step(0.5,fract(b0*0.5))); vec3 scree=mix(vec3(0.086,0.066,0.040),vec3(0.128,0.108,0.050),smoothstep(0.35,0.65,g4.r))*(0.70+0.60*g2.g); vec3 alb=mix(scree,rock,smoothstep(0.25,0.75,kind+0.35*(g4.g-0.5)));
        vec3 rn=normalize(n+tg*((g1.r-0.5)*1.05+(g2.r-0.5)*0.95+(g4.r-0.5)*0.5)*mix(0.45,1.0,wall)+vec3(0.0,1.0,0.0)*(lip*0.60-under*0.35)*wall); float cav=ao*(0.45+0.75*smoothstep(0.26,0.56,g1.r))*(0.70+0.45*smoothstep(0.30,0.60,g2.r)); vec3 c, amb;
        if(!tree){ float nl=max(dot(rn,uSunDir),0.0), back=max(dot(-V,uSunDir),0.0); amb=g_ambR(rn)*alb*cav; c=amb+alb*uSunCol*nl*smoothstep(0.35,0.95,vK.z)*0.62+uSunCol*vec3(1.0,0.60,0.26)*vK.w*(0.0006+0.011*back*back)*smoothstep(0.2,0.8,g3.g+0.25); }
        else { float r=length(vW.xz); vec2 dn=g_dawn(vW.xz); vec3 L=normalize(vec3(0.0,G_SUN.y+60.0,0.0)-vW); float nl=max(dot(rn,L),0.0); vec3 k=mix(vec3(1.0,0.58,0.21),vec3(1.0,0.46,0.145),smoothstep(1800.0,7000.0,r))*uKey.y*(dn.x*(0.55+0.10*uGoldF.w*uSpectrum.x)+2.3*dn.y)/(1.0+l_sq(r/2350.0)); /* the light climbs: the foot stays in the night, the head burns */ float hi=smoothstep(0.02,0.80,(vW.y-20.0)/H); amb=vec3(0.0030,0.0034,0.0105)*alb*7.0*cav; c=amb+alb*k*nl*cav*(0.10+0.90*hi*hi)*1.35+k*vec3(1.0,0.80,0.55)*vK.w*0.055*(0.4+0.9*g3.g); }
        lucyOut(c,l_luma(amb)/max(l_luma(c),1e-5)*0.6,rn,alb,0.95,0.0); }` });
    let at = 0; for (const [off, nc, rows, ring, cx, cz, R, H, seed] of h.m) {
      const n = nc * rows, P = new Float32Array(n * 3), N = new Int8Array(n * 4), K = new Uint8Array(n * 4), S = new Float32Array(n * 4); const lo = off, hi = off + 3 * n, by = off + 6 * n;
      for (let d = 0; d < 3; d++) for (let j = 0; j < rows; j++) { let p = 0, q = 0; const o = (d * rows + j) * nc; for (let i = 0; i < nc; i++) { const z = D[lo + o + i] | (D[hi + o + i] << 8); const e = z & 1 ? -((z + 1) >> 1) : z >> 1; const v = (((i > 1 ? 2 * p - q : p) + e) << 16) >> 16; q = p; p = v; P[(i * rows + j) * 3 + d] = v * h.q; } }
      for (let d = 0; d < 6; d++) for (let j = 0; j < rows; j++) { let p = 0; const o = by + (d * rows + j) * nc; for (let i = 0; i < nc; i++) { p = (p + D[o + i]) & 255; const k = (i * rows + j) * 4; if (d < 3) N[k + d] = (p << 24) >> 24; else K[k + d - 3] = p; } }
      const len = 2 * (R < 340 ? 2.2 : 1.95) * R; for (let i = 0; i < nc; i++) for (let j = 0; j < rows; j++) { const k = (i * rows + j) * 4; S[k] = (len * i) / (nc - 1); S[k + 1] = H; S[k + 2] = (seed * 0.137) % 1; S[k + 3] = ring; K[k + 3] = j === rows - 4 || j === rows - 5 ? 255 : 0; }
      const I = new Uint32Array((nc - 1) * (rows - 1) * 6); let w = 0; for (let i = 0; i < nc - 1; i++) for (let j = 0; j < rows - 1; j++) { const a = i * rows + j, c = a + rows; I[w++] = a; I[w++] = c; I[w++] = a + 1; I[w++] = a + 1; I[w++] = c; I[w++] = c + 1; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('aK', new THREE.BufferAttribute(K, 4, true)); g.setAttribute('aS', new THREE.BufferAttribute(S, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, H * 0.5, cz), R * 1.7 + H); const m = new THREE.Mesh(g, mat); m.name = 'range' + ring; this.group.add(m); if (++at % 4 === 0) await ctx.breathe();
    }
  }
}
