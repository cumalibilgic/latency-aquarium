import {
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { SKIN } from './geometry';
import type { Species3D } from './species';

/**
 * Skins are painted once by the GPU, side-on and in body lengths, so scales and
 * markings keep their proportions on every species. No image files are involved.
 */
const FRAGMENT = /* glsl */ `
  uniform float uTop[11];
  uniform float uBottom[11];
  uniform vec3 uEye;
  uniform float uScale;
  uniform float uHue;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    return 0.5 * noise(p) + 0.27 * noise(p * 2.1 + 7.0) + 0.15 * noise(p * 4.3 + 3.0) + 0.08 * noise(p * 8.9);
  }
  float profile(float a[11], float s) {
    float x = clamp(s, 0.0, 0.9999) * 10.0;
    int i = int(x);
    return mix(a[i], a[i + 1], fract(x));
  }
  vec3 srgb(float r, float g, float b) {
    return pow(vec3(r, g, b) / 255.0, vec3(2.2));
  }
  float band(float x, float centre, float halfWidth, float soft) {
    return 1.0 - smoothstep(halfWidth - soft, halfWidth + soft, abs(x - centre));
  }
  float ellipse(vec2 p, vec2 c, vec2 r) {
    return length((p - c) / r) - 1.0;
  }

  /** Overlapping scales: height in x, dark seams in y. */
  vec2 scales(vec2 p) {
    vec2 g = p / vec2(uScale, uScale * 0.92);
    float height = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 f = fract(g + float(i) * 0.5) - 0.5;
      // Each scale lies on the next one, raised towards the tail.
      float dome = 1.0 - dot(f * vec2(1.3, 1.45), f * vec2(1.3, 1.45)) * 1.5 + f.x * 0.55;
      height = max(height, dome);
    }
    return vec2(height, 1.0 - smoothstep(0.62, 0.95, height));
  }

  float gillLine(vec2 p) {
    vec2 c = vec2(uEye.x + 0.02, -0.012);
    float d = length((p - c) * vec2(1.0, 0.78)) - 0.112;
    return p.x > c.x ? d : 1.0;
  }
  float mouthLine(vec2 p) {
    float y = -0.012 - p.x * 0.28;
    return max(abs(p.y - y), (p.x - 0.052) * 0.6);
  }

  float relief(vec2 p) {
    float body = smoothstep(uEye.x + 0.05, uEye.x + 0.17, p.x);
    float h = scales(p).x * body * 0.0021 * (uScale / 0.0135);
    h += (1.0 - smoothstep(-0.004, 0.012, gillLine(p))) * smoothstep(-0.07, 0.0, gillLine(p)) * 0.006;
    h -= (1.0 - smoothstep(0.0, 0.0055, mouthLine(p))) * 0.006;
    h += (fbm(p * 34.0) - 0.5) * 0.0022;
    // The socket around the eye.
    h -= (1.0 - smoothstep(uEye.z * 1.05, uEye.z * 1.55, length(p - uEye.xy))) * 0.004;
    return h;
  }

  vec3 paint(vec2 p) {
    float s = p.x, y = p.y;
    float v = y > 0.0 ? y / profile(uTop, s) : y / profile(uBottom, s);
    float grain = fbm(p * 26.0);
    vec3 c;

    #if SKIN == 0
      vec3 blue = mix(srgb(20.0, 70.0, 214.0), srgb(58.0, 132.0, 255.0), 1.0 - smoothstep(-0.9, 0.5, v));
      blue = mix(blue, srgb(18.0, 52.0, 178.0), smoothstep(0.55, 1.0, v));
      vec3 ink = srgb(6.0, 9.0, 30.0);
      vec2 q = p + (vec2(noise(p * 11.0), noise(p * 11.0 + 9.0)) - 0.5) * 0.018;
      float outer = ellipse(q, vec2(0.565, 0.052), vec2(0.435, 0.142));
      float hole = ellipse(vec2(q.x, q.y + (q.x - 0.46) * 0.1), vec2(0.46, 0.03), vec2(0.185, 0.066));
      float mark = (1.0 - smoothstep(-0.03, 0.03, outer)) * smoothstep(-0.05, 0.06, hole);
      mark = max(mark, (1.0 - smoothstep(-0.01, 0.02, abs(q.y - 0.056 - (q.x - 0.15) * 0.42) - 0.013)) * step(0.13, q.x) * step(q.x, 0.34));
      c = mix(blue, ink, mark * 0.97);
      float wedge = 1.0 - smoothstep(-0.02, 0.02, abs(y) - (s - 0.86) * 0.42);
      c = mix(c, srgb(250.0, 200.0, 26.0), wedge * step(0.84, s));

    #elif SKIN == 1
      c = mix(srgb(255.0, 116.0, 18.0), srgb(226.0, 70.0, 8.0), smoothstep(-0.1, 1.0, v));
      c = mix(c, srgb(255.0, 158.0, 64.0), (1.0 - smoothstep(-1.0, -0.2, v)) * 0.75);
      c = mix(c, srgb(255.0, 146.0, 46.0), (1.0 - smoothstep(0.0, 0.2, s)) * 0.5);
      float wob = (noise(p * 17.0) - 0.5) * 0.012;
      float b1 = s - 0.285 + v * v * 0.03 + v * 0.012 + wob;
      float bulge = (y + 0.01) / 0.07;
      float b2 = s - 0.575 + 0.05 * exp(-bulge * bulge) - v * 0.025 + wob;
      float b3 = s - 0.915 + wob * 0.6;
      float white = max(band(b1, 0.0, 0.042, 0.003), max(band(b2, 0.0, 0.046, 0.003), band(b3, 0.0, 0.024, 0.003)));
      float dark = max(band(b1, 0.0, 0.055, 0.004), max(band(b2, 0.0, 0.059, 0.004), band(b3, 0.0, 0.036, 0.004)));
      c = mix(c, srgb(22.0, 10.0, 8.0), dark);
      c = mix(c, mix(srgb(255.0, 253.0, 246.0), srgb(206.0, 224.0, 240.0), 1.0 - smoothstep(-1.0, 0.1, v)), white);

    #elif SKIN == 2
      c = mix(srgb(232.0, 226.0, 200.0), srgb(214.0, 178.0, 96.0), smoothstep(0.1, 1.0, v));
      c = mix(c, srgb(246.0, 248.0, 244.0), (1.0 - smoothstep(-0.8, 0.1, v)) * 0.8);
      c = mix(c, srgb(190.0, 214.0, 226.0), smoothstep(0.45, 0.7, grain) * 0.35);
      vec3 ink = srgb(24.0, 26.0, 34.0);
      float w = (noise(p * vec2(9.0, 16.0)) - 0.5) * 0.02;
      float bars = band(s - v * 0.022 + w, 0.15, 0.017, 0.008);
      bars = max(bars, band(s - v * v * 0.02 + w, 0.415, 0.032, 0.012));
      bars = max(bars, band(s - v * v * 0.03 + w, 0.715, 0.04, 0.013));
      bars = max(bars, band(s + w, 0.965, 0.016, 0.008));
      bars = max(bars, 0.4 * band(s + w, 0.565, 0.011, 0.012));
      c = mix(c, ink, bars * (0.84 + 0.14 * grain));
      c = mix(c, srgb(226.0, 120.0, 44.0), (1.0 - smoothstep(0.03, 0.09, length(p - vec2(0.1, 0.075)))) * 0.55);

    #elif SKIN == 3
      vec3 violet = mix(srgb(120.0, 32.0, 206.0), srgb(196.0, 70.0, 224.0), 1.0 - smoothstep(-0.9, 0.4, v));
      violet = mix(violet, srgb(78.0, 18.0, 158.0), smoothstep(0.4, 1.0, v));
      vec3 gold = mix(srgb(255.0, 178.0, 28.0), srgb(255.0, 220.0, 96.0), 1.0 - smoothstep(-0.8, 0.6, v));
      // Single scales change colour first, following their staggered rows.
      float row = floor(p.y / (uScale * 0.46));
      float cell = hash(vec2(floor(p.x / uScale + mod(row, 2.0) * 0.5), row));
      float mixAt = smoothstep(0.4, 0.74, s + (cell - 0.5) * 0.1 + (noise(p * 30.0) - 0.5) * 0.08 - v * 0.03);
      c = mix(violet, gold, mixAt);
      float streak = (1.0 - smoothstep(0.002, 0.009, abs(y - 0.036 - (s - 0.13) * 0.5))) * step(0.02, s) * step(s, 0.24);
      c = mix(c, srgb(24.0, 8.0, 48.0), streak * 0.9);

    #elif SKIN == 4
      c = mix(srgb(26.0, 150.0, 196.0), srgb(10.0, 74.0, 132.0), smoothstep(0.2, 1.0, v));
      c = mix(c, srgb(226.0, 240.0, 240.0), 1.0 - smoothstep(-0.55, -0.05, v));
      c = mix(c, srgb(240.0, 182.0, 184.0), (1.0 - smoothstep(-0.95, -0.45, v)) * 0.45);
      float line = band(v, 0.3 + s * 0.16, 0.15 + s * 0.12, 0.05) * smoothstep(0.1, 0.17, s);
      c = mix(c, srgb(255.0, 212.0, 30.0), line);
      c = mix(c, srgb(255.0, 214.0, 40.0), smoothstep(0.86, 0.97, s));
      c = mix(c, srgb(90.0, 226.0, 236.0), band(v, 0.08, 0.05, 0.05) * 0.6);

    #else
      c = mix(srgb(255.0, 204.0, 26.0), srgb(238.0, 160.0, 8.0), smoothstep(0.1, 1.0, v));
      c = mix(c, srgb(255.0, 242.0, 190.0), (1.0 - smoothstep(-1.0, -0.1, v)) * 0.6);
      c = mix(c, srgb(255.0, 248.0, 226.0), (1.0 - smoothstep(0.05, 0.17, s)) * 0.7);
      vec2 g = vec2(s * 25.0, y * 25.0 + s * 5.0);
      g.x += mod(floor(g.y), 2.0) * 0.5;
      float dots = (1.0 - smoothstep(0.15, 0.24, length(fract(g) - 0.5))) * smoothstep(0.26, 0.36, s) * (1.0 - smoothstep(0.8, 0.95, s));
      c = mix(c, srgb(142.0, 66.0, 8.0), dots * 0.85);
      c = mix(c, srgb(20.0, 14.0, 14.0), band(s - v * v * 0.012, uEye.x, 0.026, 0.005));
      c = mix(c, srgb(26.0, 18.0, 16.0), 1.0 - smoothstep(0.036, 0.052, length((p - vec2(0.78, 0.09)) * vec2(1.0, 0.85))));
      c = mix(c, srgb(250.0, 252.0, 255.0), 0.8 * band(length((p - vec2(0.78, 0.09)) * vec2(1.0, 0.85)), 0.057, 0.005, 0.003));
    #endif

    vec2 scale = scales(p);
    float body = smoothstep(uEye.x + 0.05, uEye.x + 0.17, s);
    c *= 1.0 - 0.2 * scale.y * body;
    c *= 0.86 + 0.28 * grain;
    // Darker along the back, paler below: how most fish hide in open water.
    c *= mix(1.0, 0.72, smoothstep(0.45, 1.0, v));
    float gill = gillLine(p);
    c *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.009, abs(gill - 0.004)));
    c *= 1.0 - 0.8 * (1.0 - smoothstep(0.0015, 0.0055, mouthLine(p)));
    float e = length(p - uEye.xy) / uEye.z;
    c *= 1.0 - 0.55 * (1.0 - smoothstep(1.02, 1.5, e));
    return c;
  }

  vec3 turnHue(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    return max(vec3(0.0), c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a)));
  }

  void main() {
    vec2 p = vec2(vUv.x * ${SKIN.length.toFixed(3)}, (vUv.y - 0.5) * ${SKIN.height.toFixed(3)});
    #ifdef RELIEF
      const float e = 0.0012;
      float h = relief(p);
      vec2 g = vec2(relief(p + vec2(e, 0.0)) - h, relief(p + vec2(0.0, e)) - h) / e;
      gl_FragColor = vec4(normalize(vec3(-g, 1.0)) * 0.5 + 0.5, 1.0);
    #else
      gl_FragColor = vec4(turnHue(paint(p), uHue), 1.0);
    #endif
  }
`;

export interface Skin {
  color: WebGLRenderTarget;
  relief: WebGLRenderTarget;
  /** Fill both textures. Call it once, as soon as the shaders have compiled. */
  paint(): void;
  dispose(): void;
}

const SIZE = { width: 1024, height: 720 };

/** Starts compiling the shaders, so that several skins can compile side by side. */
export function createSkin(renderer: WebGLRenderer, species: Species3D, hue: number): Skin {
  const camera = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 1);
  const geometry = new PlaneGeometry(1, 1);
  const prepare = (relief: boolean) => {
    const scene = new Scene();
    const target = new WebGLRenderTarget(SIZE.width, SIZE.height, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
      colorSpace: relief ? LinearSRGBColorSpace : SRGBColorSpace,
    });
    const material = new ShaderMaterial({
      defines: { SKIN: species.skin, ...(relief && { RELIEF: 1 }) },
      uniforms: {
        uTop: { value: [...species.top] },
        uBottom: { value: [...species.bottom] },
        uEye: { value: [species.eye.s, species.eye.y, species.eye.r] },
        uScale: { value: species.scale },
        uHue: { value: (hue * Math.PI) / 180 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    scene.add(new Mesh(geometry, material));
    renderer.setRenderTarget(target);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
    return { target, scene, material };
  };
  const layers = [prepare(false), prepare(true)] as const;
  return {
    color: layers[0].target,
    relief: layers[1].target,
    paint() {
      for (const { target, scene } of layers) {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
      renderer.setRenderTarget(null);
    },
    dispose() {
      for (const { target, material } of layers) {
        target.dispose();
        material.dispose();
      }
      geometry.dispose();
    },
  };
}

/** The same hue shift for colours that live in the geometry. */
export function turnHue(color: Color, degrees: number): Color {
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const k = 1 / Math.sqrt(3);
  const sin = Math.sin(a) * k;
  const { r, g, b } = color;
  const spread = ((r + g + b) / 3) * (1 - cos);
  return color.setRGB(
    Math.max(0, r * cos + (b - g) * sin + spread),
    Math.max(0, g * cos + (r - b) * sin + spread),
    Math.max(0, b * cos + (g - r) * sin + spread),
  );
}
