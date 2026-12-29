import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Camera,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three';

const VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vFrom;
  const float TAU = 6.2831853;

  // Whole wave numbers keep the pattern seamless when it repeats.
  vec2 slope(vec2 p) {
    vec2 g = vec2(0.0);
    #define WAVE(kx, ky, height, speed, phase) \\
      g += height * vec2(kx, ky) * cos(TAU * dot(vec2(kx, ky), p) + uTime * speed + phase);
    WAVE( 1.0,  2.0, 0.0105, 0.62, 0.0)
    WAVE(-2.0,  1.0, 0.0098, 0.71, 1.7)
    WAVE( 3.0,  1.0, 0.0052, 0.94, 4.1)
    WAVE( 1.0, -3.0, 0.0056, 0.88, 2.6)
    WAVE(-3.0, -3.0, 0.0034, 1.13, 5.2)
    WAVE( 4.0, -2.0, 0.0028, 1.21, 0.9)
    WAVE( 2.0,  5.0, 0.0021, 1.36, 3.3)
    WAVE(-5.0,  3.0, 0.0017, 1.49, 2.2)
    WAVE( 6.0,  4.0, 0.0010, 1.71, 1.1)
    WAVE(-4.0,  7.0, 0.0009, 1.83, 4.8)
    return g;
  }

  void main() {
    vFrom = position.xy;
    vec2 to = position.xy + slope(position.xy);
    gl_Position = vec4(to * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uSize;
  varying vec2 vFrom;
  void main() {
    // How much surface shines onto this texel: more than one texel means focused light.
    vec2 dx = dFdx(vFrom);
    vec2 dy = dFdy(vFrom);
    float light = abs(dx.x * dy.y - dx.y * dy.x) * uSize * uSize;
    gl_FragColor = vec4(min(light, 9.0), 0.0, 0.0, 1.0);
  }
`;

const MARGIN = 0.16;

function grid(cells: number): BufferGeometry {
  const n = cells + 1;
  const position = new Float32Array(n * n * 3);
  const index = new Uint32Array(cells * cells * 6);
  for (let j = 0, v = 0; j < n; j++) {
    for (let i = 0; i < n; i++, v += 3) {
      position[v] = -MARGIN + (i / cells) * (1 + 2 * MARGIN);
      position[v + 1] = -MARGIN + (j / cells) * (1 + 2 * MARGIN);
    }
  }
  for (let j = 0, k = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * n + i;
      index.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

/**
 * Light patterns computed the way they form: a patch of wavy surface is bent
 * onto the ground, and gets brighter where the patch lands compressed.
 */
export class Caustics {
  readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly uniforms: { uTime: IUniform<number>; uSize: IUniform<number> };

  constructor(size = 512) {
    this.target = new WebGLRenderTarget(size, size, {
      format: RedFormat,
      type: HalfFloatType,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      magFilter: LinearFilter,
      minFilter: LinearMipmapLinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      anisotropy: 4,
    });
    this.uniforms = { uTime: { value: 0 }, uSize: { value: size } };
    this.mesh = new Mesh(
      grid(170),
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.uniforms,
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: 2,
      }),
    );
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Zero keeps the texture but expects nobody to draw it. */
  setSize(size: number): void {
    if (size === 0 || size === this.target.width) return;
    this.target.setSize(size, size);
    this.uniforms.uSize.value = size;
  }

  render(renderer: WebGLRenderer, time: number): void {
    this.uniforms.uTime.value = time;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
