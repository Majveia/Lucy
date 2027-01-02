import * as THREE from 'three';

const VERT = /* glsl */ `
in vec3 position; out vec2 vUv;
void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.0,1.0); }`;

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export interface PassOpts {
  defines?: Record<string, any>;
  /** 'none' overwrites, 'add' = one/one, 'over' = one/srcAlpha (rgb + dst*a), 'alpha' = classic */
  blend?: 'none' | 'add' | 'over' | 'alpha' | 'mul';
  name?: string;
  vertex?: string;
}

/** A fullscreen GLSL3 pass. The fragment source declares its own `layout(location=n) out`. */
export class Pass {
  readonly mat: THREE.RawShaderMaterial;
  private scene = new THREE.Scene();
  readonly u: Record<string, { value: any }>;
  constructor(fragment: string, uniforms: Record<string, { value: any }> = {}, opts: PassOpts = {}) {
    this.u = uniforms;
    this.mat = new THREE.RawShaderMaterial({
      name: opts.name ?? 'pass', glslVersion: THREE.GLSL3, uniforms, defines: opts.defines ?? {},
      vertexShader: 'precision highp float;\n' + (opts.vertex ?? VERT),
      fragmentShader: 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\nin vec2 vUv;\n' + fragment,
      depthTest: false, depthWrite: false, transparent: false,
    });
    // RawShaderMaterial still resolves #include <lucy_*>
    const b = opts.blend ?? 'none';
    if (b === 'none') this.mat.blending = THREE.NoBlending;
    else {
      this.mat.blending = THREE.CustomBlending; this.mat.transparent = true;
      const F = THREE; this.mat.blendEquation = F.AddEquation;
      if (b === 'add') { this.mat.blendSrc = F.OneFactor; this.mat.blendDst = F.OneFactor; this.mat.blendSrcAlpha = F.ZeroFactor; this.mat.blendDstAlpha = F.OneFactor; }
      if (b === 'over') { this.mat.blendSrc = F.OneFactor; this.mat.blendDst = F.SrcAlphaFactor; this.mat.blendSrcAlpha = F.ZeroFactor; this.mat.blendDstAlpha = F.OneFactor; }
      if (b === 'alpha') { this.mat.blendSrc = F.SrcAlphaFactor; this.mat.blendDst = F.OneMinusSrcAlphaFactor; this.mat.blendSrcAlpha = F.ZeroFactor; this.mat.blendDstAlpha = F.OneFactor; }
      if (b === 'mul') { this.mat.blendSrc = F.DstColorFactor; this.mat.blendDst = F.ZeroFactor; this.mat.blendSrcAlpha = F.ZeroFactor; this.mat.blendDstAlpha = F.OneFactor; }
    }
    const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m);
    this.scene.matrixAutoUpdate = false; this.scene.matrixWorldAutoUpdate = false;
  }
  set(name: string, v: any) { (this.u[name] ??= { value: null }).value = v; return this; }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0, mip = 0) {
    const ac = r.autoClear; r.autoClear = false;
    r.setRenderTarget(target, layer, mip); r.render(this.scene, cam); r.autoClear = ac;
  }
  /** kicks off async compilation */
  compile(r: THREE.WebGLRenderer) { return r.compileAsync(this.scene, cam); }
  dispose() { this.mat.dispose(); }
}

export interface RTOpts { type?: THREE.TextureDataType; format?: THREE.PixelFormat; filter?: THREE.MagnificationTextureFilter; count?: number; depth?: THREE.DepthTexture | null; wrap?: THREE.Wrapping; mips?: boolean; name?: string }
export function makeRT(w: number, h: number, o: RTOpts = {}) {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: o.type ?? THREE.HalfFloatType, format: o.format ?? THREE.RGBAFormat,
    minFilter: o.mips ? THREE.LinearMipmapLinearFilter : ((o.filter ?? THREE.LinearFilter) as any), magFilter: o.filter ?? THREE.LinearFilter,
    wrapS: o.wrap ?? THREE.ClampToEdgeWrapping, wrapT: o.wrap ?? THREE.ClampToEdgeWrapping,
    depthBuffer: !!o.depth, stencilBuffer: false, count: o.count ?? 1, generateMipmaps: !!o.mips, colorSpace: THREE.NoColorSpace,
  });
  if (o.depth) rt.depthTexture = o.depth;
  if (o.name) rt.texture.name = o.name;
  return rt;
}

/** Two targets that swap roles: `read` holds last frame, `write` receives this frame. */
export class PingPong {
  a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget;
  constructor(w: number, h: number, private o: RTOpts = {}) { this.a = makeRT(w, h, o); this.b = makeRT(w, h, o); }
  get read() { return this.a; } get write() { return this.b; }
  swap() { const t = this.a; this.a = this.b; this.b = t; }
  setSize(w: number, h: number) { this.a.setSize(Math.max(1, w | 0), Math.max(1, h | 0)); this.b.setSize(Math.max(1, w | 0), Math.max(1, h | 0)); }
  dispose() { this.a.dispose(); this.b.dispose(); }
}
