import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { RIDER_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/** Collects swept wires: every vertex knows its centre line and offset, so that the shader can keep it at least a pixel wide. */
class Wires {
  c: number[] = []; o: number[] = []; n: number[] = []; r: number[] = []; ix: number[] = [];
  /** 0 lines that carry the figure at any distance, 1 tracery, 2 engraving */
  rank = 0;
  /** path in the ring's plane; profile edges as [x0,y0,x1,y1, n0x,n0y, n1x,n1y], x across the path, y out of the plane */
  sweep(path: number[][], closed: boolean, prof: number[][], ring: number, half: number, taper?: (t: number) => number) {
    const m = path.length, seg = closed ? m : m - 1; const base = this.c.length / 3, E = prof.length;
    for (let i = 0; i < m; i++) { const a = path[closed ? (i + m - 1) % m : Math.max(0, i - 1)], b = path[closed ? (i + 1) % m : Math.min(m - 1, i + 1)], p = path[i]; let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const mx = ty, my = -tx, k = taper ? taper(i / (m - 1)) : 1;
      for (const e of prof) for (let s = 0; s < 2; s++) { const x = e[s * 2] * k, y = e[s * 2 + 1] * k, nx = e[4 + s * 2], ny = e[5 + s * 2]; this.c.push(p[0], p[1], p[2] ?? 0); this.o.push(mx * x, my * x, y); this.n.push(mx * nx, my * nx, ny); this.r.push(ring, half * Math.max(k, 0.15), this.rank); } }
    const V = E * 2; for (let i = 0; i < seg; i++) for (let e = 0; e < E; e++) { const a = base + i * V + e * 2, b = a + 1, c = base + ((i + 1) % m) * V + e * 2, d = c + 1; this.ix.push(a, c, b, b, c, d); }
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setIndex(this.ix); g.setAttribute('position', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(this.o, 3)); g.setAttribute('aRing', new THREE.Float32BufferAttribute(this.r, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.6); return g; }
}
const round = (r: number, k: number) => Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2, b = ((i + 1) / k) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]; });
/** flat strip with chamfers, each face with its own normal: watchmaker's bevels */
const band = (w: number, d: number, c: number) => { const P = [[w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c], [-w + c, -d], [w - c, -d]]; return P.map((p, i) => { const q = P[(i + 1) % 8]; const nx = q[1] - p[1], ny = -(q[0] - p[0]), l = Math.hypot(nx, ny); return [p[0], p[1], q[0], q[1], nx / l, ny / l, nx / l, ny / l]; }); };
const circle = (R: number, n: number, cx = 0, cy = 0, z?: (a: number) => number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.sin(a) * R, cy + Math.cos(a) * R, z ? z(a) : 0]; });
const polar = (R: number, a: number, x = 0, z = 0) => [Math.sin(a) * R + Math.cos(a) * x, Math.cos(a) * R - Math.sin(a) * x, z];

/** Astrolabe and rose window: 0 calendar ring, 1 interlaced rose, 2 crown of processional crosses, 3 eccentric zodiac with its rule. */
export function haloGeometry(level: number) {
  const W = new Wires(), T = Math.PI * 2, N = level >= 2 ? 108 : 84, k5 = 4, k4 = 3;
  W.sweep(circle(0.300, N), true, band(0.0030, 0.0024, 0.0009), 0, 0.0030); W.rank = 2; W.sweep(circle(0.2885, N), true, round(0.0009, k4), 0, 0.0009);
  for (let i = 0; i < 120; i++) { const a = (i / 120) * T, big = i % 10 === 0, mid = i % 5 === 0; if (level < 2 && !mid) continue; W.sweep([polar(big ? 0.2800 : mid ? 0.2865 : 0.2900, a), polar(0.2965, a)], false, round(big ? 0.0014 : 0.0007, 4), 0, big ? 0.0014 : 0.0007); }
  W.rank = 1; W.sweep(circle(0.2710, N), true, round(0.0011, k5), 1, 0.0011); W.sweep(circle(0.2060, N), true, round(0.0012, k5), 1, 0.0012);
  const M = 24; for (let i = 0; i < M; i++) { const a = (i / M) * T, c = polar(0.2385, a); W.sweep(circle(0.0318, level >= 2 ? 22 : 16, c[0], c[1], q => 0.0017 * Math.cos(q - a + Math.PI / 2)), true, round(0.00095, k4), 1, 0.00095); if (i % 2 === 0) W.sweep([polar(0.2215, a, 0), polar(0.2385, a, 0.0075), polar(0.2555, a, 0), polar(0.2385, a, -0.0075)], true, round(0.0008, 4), 1, 0.0008); }
  /* the glory: sixteen fine rays carry it from afar; from near, every second one turns out to be a processional cross */
  for (let i = 0; i < 16; i++) { const a = (i / 16) * T, long = i % 2 === 0; W.rank = 0; W.sweep([polar(0.3030, a), polar(long ? 0.3480 : 0.3240, a), polar(long ? 0.3930 : 0.3450, a)], false, round(long ? 0.0015 : 0.0011, 5), 2, long ? 0.0015 : 0.0011, t => 1 - 0.9 * t); if (!long) continue;
    W.rank = 1; const bar = band(0.0016, 0.0014, 0.0006), L = (p: number[], q: number[]) => W.sweep([p, q], false, bar, 2, 0.0016); L(polar(0.3440, a, -0.0205), polar(0.3440, a, 0.0205)); W.sweep(circle(0.0118, level >= 2 ? 22 : 12, ...(polar(0.3440, a).slice(0, 2) as [number, number])), true, round(0.0010, k4), 2, 0.0010); // the ring that binds the arms
    for (const q of [-1, 1]) { W.sweep([polar(0.3375, a, q * 0.0205), polar(0.3440, a, q * 0.0245), polar(0.3505, a, q * 0.0205)], false, round(0.0011, 4), 2, 0.0011); W.sweep([polar(0.3155, a, 0), polar(0.3225, a, q * 0.0072), polar(0.3300, a, 0)], false, round(0.0009, 4), 2, 0.0009); }
    W.sweep([polar(0.3625, a, -0.0062), polar(0.3680, a, 0), polar(0.3625, a, 0.0062)], false, round(0.0010, 4), 2, 0.0010); }
  W.rank = 1; W.sweep(circle(0.1700, N - 24, 0, 0.026), true, band(0.0026, 0.0015, 0.0007), 3, 0.0026); W.rank = 2; for (let i = 0; i < 36; i++) { const a = (i / 36) * T; if (level < 2) break; const s = Math.sin(a), c = Math.cos(a); W.sweep([[s * 0.1725, 0.026 + c * 0.1725, 0], [s * 0.1768, 0.026 + c * 0.1768, 0]], false, round(0.0006, 3), 3, 0.0006); }
  for (let i = 0; i < 7; i++) { const a = 0.5 + (i / 7) * T, s = Math.sin(a), c = Math.cos(a), f = i % 2 ? 1 : -1; const p = (r: number, x: number) => [s * r + c * x, 0.026 + c * r - s * x, 0]; W.sweep([p(0.1685, 0), p(0.1615, 0.004 * f), p(0.1560, 0.0105 * f), p(0.1535, 0.0185 * f)], false, round(0.0013, 4), 3, 0.0013, t => 1 - 0.88 * t); } // star pointers of the rete
  W.rank = 1; for (const s of [0, Math.PI]) { W.sweep([polar(0.1980, s), polar(0.2420, s), polar(0.2795, s)], false, band(0.0021, 0.0010, 0.0005), 3, 0.0021, t => 1 - 0.75 * t); W.sweep(circle(0.0052, 14, ...(polar(0.2130, s).slice(0, 2) as [number, number])), true, round(0.0009, 4), 3, 0.0009); }
  return W.geometry();
}
const VERT = /* glsl */ `
attribute vec3 aOff; attribute vec3 aRing; uniform mat3 uRg[4]; uniform mat3 uRgP[4]; uniform mat4 uPrevHalo; uniform mat4 uHaloM;
/* never thinner than about a pixel: the width grows with distance. But two hundred wires, each a pixel wide, are a cog wheel: far away the engraving goes first, then the tracery, and two clean rings and eight crosses stay */
vec2 r_fat(){ vec3 w=(uHaloM*vec4(position,1.0)).xyz; float px=2.0*uCamNF.z*distance(w,uCam)/uRes.y; float k=aRing.z>1.5?1.0-smoothstep(0.0026,0.0052,px):aRing.z>0.5?1.0-smoothstep(0.0062,0.0112,px):1.0; return vec2(max(1.0,px*0.46/aRing.y)*k,max(1.0,px*0.46/aRing.y)); }
`;
export function haloMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>) {
  const mat = new THREE.MeshStandardMaterial({ name: 'halo', color: 0xffffff, roughness: 0.2, metalness: 1 }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderHalo', uniforms, vertexPars: `${VERT}\nvarying vec3 vPrevW; varying vec3 vHalo;`,
    vertexNormal: 'int hid=int(aRing.x+0.5); vec2 fat=r_fat(); objectNormal=uRg[hid]*normal;',
    vertexTransform: 'vec3 hp=position+aOff*fat.x; transformed=uRg[hid]*hp; vPrevW=(uPrevHalo*vec4(uRgP[hid]*hp,1.0)).xyz; vHalo=vec3(position.xy,1.0/fat.y);',
    fragmentPars: `${RIDER_GLSL}\nvarying vec3 vPrevW; varying vec3 vHalo;`,
    albedo: 'diffuseColor.rgb=R_GOLD*0.96;', roughMetal: 'roughnessFactor=0.19+0.10*(1.0-vHalo.z); metalnessFactor=1.0;',
    output: '{ float zz; vec2 was=r_was(vPrevW,zz); outgoingLight+=r_around(normalize(normal),was,3.0)*R_GOLD*0.7; /* the same for what it mirrors: bronze before a burning sky, gold where his hood and shoulders stand behind it */ float bg=r_lum(r_back(was,2.2))*uRim.z, own=max(smoothstep(-0.06,-0.16,vHalo.y),smoothstep(0.17,0.12,length(vHalo.xy))); /* a switch, not a slope: half way it would have the tone of the sky */ outgoingLight*=mix(1.0,0.13,smoothstep(0.66,0.92,bg)*(1.0-own)); }',
    emissive: /* glsl */ `{ float a=atan(vHalo.x,vHalo.y), r=length(vHalo.xy); float sweep=pow(0.5+0.5*cos(a-uTime*0.7),18.0)+pow(0.5+0.5*cos(a+uTime*0.43+2.0),30.0); float g=r_seam(0.55+r*1.4); float zz; vec2 was=r_was(vPrevW,zz); /* against a bright sky it turns to dark metal, against the night to light: it always stands off its ground */ float bg=l_luma(r_back(was,2.2))*uRim.z; float k=mix(1.0,0.12,smoothstep(0.66,0.95,bg)); totalEmissiveRadiance=uGoldE*vec3(1.0,1.10,1.25)*(0.20+0.30*g+0.30*sweep*(0.4+uFlow)+1.6*uRide.w)*(r<0.25?0.5:1.0)*(r>0.31?mix(1.0,0.35,smoothstep(0.31,0.39,r)):1.0)*mix(0.72,1.0,vHalo.z)*k*r_glow(); }`,
  });
  finish(mat, { key: 'halo', vel: 'gNrmVel.zw=r_vel(vWPos,vPrevW);' }); const depth = depthTwin(U, uniforms, VERT, 'transformed=uRg[int(aRing.x+0.5)]*(position+aOff*(aRing.z>0.5?0.0:2.0));', 'halo'); return { mat, depth };
}
