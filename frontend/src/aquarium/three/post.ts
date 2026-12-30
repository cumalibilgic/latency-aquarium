import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import type { QualityProfile } from './quality';
import { CAUSTIC_TILE, WATER_GLSL, type WaterUniforms } from './water';

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * Light shafts: walk along the line of sight and add up the sunlight that the
 * waves focus there. Uses the same pattern as the ground, so shafts and
 * caustics belong together.
 */
const SHAFTS = /* glsl */ `
  ${WATER_GLSL}
  uniform sampler2D tDepth;
  uniform mat4 uUnproject;
  uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    float depth = texture2D(tDepth, vUv).r;
    vec4 end = uUnproject * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
    vec3 ray = end.xyz / end.w - cameraPosition;
    float reach = min(length(ray), 34.0);
    vec3 dir = normalize(ray);
    // Interleaved gradient noise hides the steps; the blur afterwards removes it.
    float offset = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float light = 0.0;
    float stride = reach / float(STEPS);
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + offset) * stride;
      vec3 p = cameraPosition + dir * t;
      float below = SURFACE_Y - p.y;
      if (below < 0.0) break;
      vec2 q = (p.xz + uSun.xz * (below / uSun.y)) / ${CAUSTIC_TILE.toFixed(1)};
      float a = textureLod(uCaustics, q * 0.34, 3.2).r;
      float b = textureLod(uCaustics, q * 0.81 + 0.4, 3.6).r;
      float beam = smoothstep(1.0, 2.2, a * 0.72 + b * 0.42);
      light += beam * exp(-below * 0.17) * exp(-t * 0.035) * smoothstep(2.0, 7.0, t);
    }
    gl_FragColor = vec4(light * stride, 0.0, 0.0, 1.0);
  }
`;

const COMPOSITE = /* glsl */ `
  ${WATER_GLSL}
  uniform sampler2D tScene;
  uniform sampler2D tShafts;
  uniform vec2 uSize;
  uniform vec2 uShaftSize;
  varying vec2 vUv;

  // Filmic curve with a soft shoulder (Narkowicz fit of ACES).
  vec3 film(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  float hash(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
  void main() {
    // The water between the glass and the scene bends light a little.
    vec2 aspect = vec2(uSize.x / uSize.y, 1.0);
    vec2 p = vUv * aspect;
    vec2 bend = vec2(
      sin(p.y * 21.0 + uTime * 0.9) + 0.6 * sin(p.y * 37.0 - p.x * 9.0 - uTime * 1.3),
      cos(p.x * 18.0 - uTime * 0.8) + 0.6 * cos(p.x * 33.0 + p.y * 11.0 + uTime * 1.1));
    vec2 uv = vUv + bend * 0.00042 / aspect;
    vec3 color = texture2D(tScene, uv).rgb;

    #ifdef USE_SHAFTS
      float light = 0.0;
      for (int j = -2; j <= 2; j++)
        for (int i = -1; i <= 1; i++)
          light += texture2D(tShafts, uv + vec2(float(i), float(j)) * 1.4 / uShaftSize).r;
      color += vec3(0.24, 0.78, 0.88) * light / 15.0 * 0.06;
    #endif

    color = film(color * 1.28);
    // Shadows lean blue, highlights stay neutral.
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, color * vec3(0.9, 1.0, 1.08), 1.0 - smoothstep(0.0, 0.45, luma));
    color = mix(vec3(luma), color, 1.03);
    float corner = length((vUv - 0.5) * vec2(1.0, 0.9));
    color *= 1.0 - 0.5 * smoothstep(0.34, 0.85, corner);
    color = pow(max(color, 0.0), vec3(1.0 / 2.2));
    gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
  }
`;

/** Draws the scene off screen, adds the light shafts and grades the result. */
export class Post {
  private target: WebGLRenderTarget;
  private shafts: WebGLRenderTarget | null = null;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly composite: ShaderMaterial;
  private shaftMaterial: ShaderMaterial | null = null;
  private width = 1;
  private height = 1;

  constructor(private readonly water: WaterUniforms, private profile: QualityProfile) {
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.composite = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: COMPOSITE,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...water,
        tScene: { value: null },
        tShafts: { value: null },
        uSize: { value: new Vector2() },
        uShaftSize: { value: new Vector2() },
      },
    });
    this.quad = new Mesh(triangle, this.composite);
    this.quad.frustumCulled = false;
    // Its matrix is copied from the real camera, not derived from a position.
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false;
    this.scene.add(this.quad);
    this.target = this.createTarget();
    this.build();
  }

  private createTarget(): WebGLRenderTarget {
    return new WebGLRenderTarget(this.width, this.height, {
      type: HalfFloatType,
      samples: this.profile.samples,
      depthTexture: new DepthTexture(this.width, this.height, UnsignedIntType),
    });
  }

  setProfile(profile: QualityProfile): void {
    if (profile === this.profile) return;
    this.profile = profile;
    this.build();
  }

  private build(): void {
    const { profile } = this;
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.target = this.createTarget();
    this.shafts?.dispose();
    this.shaftMaterial?.dispose();
    this.shafts = this.shaftMaterial = null;
    const on = profile.shafts > 0 && profile.caustics > 0;
    if (on) {
      this.shafts = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter });
      this.shaftMaterial = new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: SHAFTS,
        defines: { STEPS: profile.shafts },
        depthTest: false,
        depthWrite: false,
        uniforms: {
          ...this.water,
          tDepth: { value: null },
          uUnproject: { value: new Matrix4() },
          uSize: { value: new Vector2() },
        },
      });
    }
    this.composite.defines = on ? { USE_SHAFTS: 1 } : {};
    this.composite.needsUpdate = true;
    this.resize(this.width, this.height);
  }

  /** Size in device pixels. */
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.target.setSize(width, height);
    this.composite.uniforms.uSize!.value.set(width, height);
    if (this.shafts) {
      this.shafts.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      this.composite.uniforms.uShaftSize!.value.set(this.shafts.width, this.shafts.height);
    }
  }

  /** Start compiling every shader of a frame without waiting for any of them. */
  compile(renderer: WebGLRenderer, world: Scene, camera: PerspectiveCamera): void {
    renderer.setRenderTarget(this.target);
    renderer.compile(world, camera);
    if (this.shafts && this.shaftMaterial) {
      this.quad.material = this.shaftMaterial;
      renderer.setRenderTarget(this.shafts);
      renderer.compile(this.scene, this.camera);
    }
    this.quad.material = this.composite;
    renderer.setRenderTarget(null);
    renderer.compile(this.scene, this.camera);
  }

  render(renderer: WebGLRenderer, world: Scene, camera: PerspectiveCamera): void {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(world, camera);
    if (this.shafts && this.shaftMaterial) {
      const { uniforms } = this.shaftMaterial;
      uniforms.tDepth!.value = this.target.depthTexture;
      uniforms.uUnproject!.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      // Three.js fills in `cameraPosition` from the camera that draws the quad.
      this.camera.matrixWorld.copy(camera.matrixWorld);
      this.quad.material = this.shaftMaterial;
      renderer.setRenderTarget(this.shafts);
      renderer.render(this.scene, this.camera);
    }
    this.quad.material = this.composite;
    this.composite.uniforms.tScene!.value = this.target.texture;
    this.composite.uniforms.tShafts!.value = this.shafts?.texture ?? null;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.shafts?.dispose();
    this.shaftMaterial?.dispose();
    this.composite.dispose();
    this.quad.geometry.dispose();
  }
}
