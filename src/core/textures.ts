import * as THREE from 'three';
import { loadBytes } from './bytes';
import { COMMON } from './glsl';
import { Pass, makeRT } from './pass';
import type { SharedUniforms } from './uniforms';

/** Tileable gradient + cellular noise used by the bakers. */
const TILE = COMMON + /* glsl */ `
vec3 g3(vec3 i, float per){ return normalize(l_hash33(mod(i,per)+71.0)*2.0-1.0+1e-4); }
float gnoise(vec3 x, float per){ vec3 i=floor(x), f=x-i; vec3 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  float a=dot(g3(i,per),f), b=dot(g3(i+vec3(1,0,0),per),f-vec3(1,0,0)), c=dot(g3(i+vec3(0,1,0),per),f-vec3(0,1,0)), d=dot(g3(i+vec3(1,1,0),per),f-vec3(1,1,0));
  float e=dot(g3(i+vec3(0,0,1),per),f-vec3(0,0,1)), g=dot(g3(i+vec3(1,0,1),per),f-vec3(1,0,1)), h=dot(g3(i+vec3(0,1,1),per),f-vec3(0,1,1)), k=dot(g3(i+vec3(1),per),f-vec3(1));
  return mix(mix(mix(a,b,u.x),mix(c,d,u.x),u.y),mix(mix(e,g,u.x),mix(h,k,u.x),u.y),u.z); }
float worley(vec3 x, float per){ vec3 i=floor(x), f=x-i; float m=1.0; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int w=-1;w<=1;w++){ vec3 o=vec3(w,y,z); vec3 h=l_hash33(mod(i+o,per)+13.0); vec3 d=o+h-f; m=min(m,dot(d,d)); } return 1.0-clamp(sqrt(m),0.0,1.0); }
`;

const NOISE3 = TILE + /* glsl */ `
layout(location=0) out vec4 o; uniform float uZ;
void main(){ vec3 p=vec3(vUv,uZ);
  float per=4.0, a=1.0, s=0.0, n=0.0; for(int i=0;i<5;i++){ s+=a*gnoise(p*per+float(i)*7.0,per); n+=a; a*=0.55; per*=2.0; }
  float perlin=clamp(s/n*1.35+0.5,0.0,1.0);
  float w1=worley(p*4.0,4.0), w2=worley(p*8.0,8.0), w3=worley(p*16.0,16.0), w4=worley(p*32.0,32.0);
  float f1=w1*0.625+w2*0.25+w3*0.125, f2=w2*0.625+w3*0.25+w4*0.125, f3=w3*0.75+w4*0.25;
  float pw=clamp(l_remap(perlin,f1-1.0,1.0,0.0,1.0),0.0,1.0);
  o=vec4(l_remap01(pw,0.25,1.0), f1, f2, f3); }`;

const CURL = TILE + /* glsl */ `
layout(location=0) out vec4 o; uniform float uZ;
vec3 pot(vec3 p){ return vec3(gnoise(p*4.0,4.0)+0.5*gnoise(p*8.0+3.0,8.0), gnoise(p*4.0+vec3(17.0,5.0,9.0),4.0)+0.5*gnoise(p*8.0+vec3(5.0,1.0,2.0),8.0), gnoise(p*4.0+vec3(3.0,29.0,1.0),4.0)+0.5*gnoise(p*8.0+vec3(1.0,7.0,4.0),8.0)); }
void main(){ vec3 p=vec3(vUv,uZ); const float e=1.0/96.0; vec3 dx=(pot(p+vec3(e,0,0))-pot(p-vec3(e,0,0))), dy=(pot(p+vec3(0,e,0))-pot(p-vec3(0,e,0))), dz=(pot(p+vec3(0,0,e))-pot(p-vec3(0,0,e)));
  vec3 c=vec3(dy.z-dz.y, dz.x-dx.z, dx.y-dy.x)/(2.0*e)*0.11; o=vec4(clamp(c,-1.0,1.0)*0.5+0.5,1.0); }`;

const NOISE2 = TILE + /* glsl */ `
layout(location=0) out vec4 o;
void main(){ vec3 p=vec3(vUv,0.37);
  float per=4.0,a=1.0,s=0.0,n=0.0,r=0.0; for(int i=0;i<7;i++){ float g=gnoise(vec3(p.xy*per,p.z*4.0+float(i)*3.0),per); s+=a*g; r+=a*(1.0-abs(g)*2.0); n+=a; a*=0.52; per*=2.0; }
  float w=worley(vec3(p.xy*16.0,1.5),16.0)*0.7+worley(vec3(p.xy*32.0,2.5),32.0)*0.3;
  o=vec4(clamp(s/n*1.5+0.5,0.0,1.0), clamp(l_remap01(r/n,0.35,1.0),0.0,1.0), w, l_hash12(gl_FragCoord.xy)); }`;

/** Bakes every shared noise texture on the GPU (a few ms on real hardware). */
export async function bakeSharedTextures(r: THREE.WebGLRenderer, U: SharedUniforms, base = './') {
  const opt = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
  const bake3 = (n: number, src: string, name: string) => {
    const rt = new THREE.WebGL3DRenderTarget(n, n, n, opt as any);
    rt.texture.wrapS = rt.texture.wrapT = rt.texture.wrapR = THREE.RepeatWrapping; rt.texture.name = name; rt.texture.generateMipmaps = false;
    const pass = new Pass(src, { uZ: { value: 0 } }, { name });
    for (let z = 0; z < n; z++) { pass.u.uZ.value = (z + 0.5) / n; pass.render(r, rt as any, z); }
    pass.dispose(); return rt.texture;
  };
  U.tNoise3.value = bake3(96, NOISE3, 'noise3');
  U.tCurl.value = bake3(48, CURL, 'curl3');
  const n2 = makeRT(1024, 1024, { type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping, mips: true, name: 'noise2' });
  n2.texture.anisotropy = 8;
  const p2 = new Pass(NOISE2, {}, { name: 'noise2' }); p2.render(r, n2); p2.dispose();
  U.tNoise2.value = n2.texture;
  r.setRenderTarget(null);

  const buf = new Uint8Array(await loadBytes(base + 'tex/blue128.bin'));
  const blue = new THREE.DataTexture(buf, 128, 128, THREE.RGBAFormat, THREE.UnsignedByteType);
  blue.wrapS = blue.wrapT = THREE.RepeatWrapping; blue.minFilter = blue.magFilter = THREE.NearestFilter; blue.generateMipmaps = false; blue.needsUpdate = true; blue.name = 'blue';
  U.tBlue.value = blue;
}
