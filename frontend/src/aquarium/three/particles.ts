import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  Points,
  ShaderMaterial,
  type IUniform,
} from 'three';
import { seededRandom } from '../../domain/demo';
import { SURFACE_Y, WATER_GLSL, type WaterUniforms } from './water';

const MAX_MOTES = 900;
const MAX_BUBBLES = 220;
/** Places on the reef that let go of a string of bubbles now and then. */
const VENTS = [[-6.4, 1.6, -4.4], [5.8, 1, -4.4], [-1.6, 0.4, -6.4]] as const;

interface Bubble {
  x: number;
  y: number;
  z: number;
  size: number;
  phase: number;
  age: number;
}

/** Drifting specks and rising bubbles, each drawn with one call. */
export class Particles {
  readonly group = new Group();
  private readonly scale: IUniform<number> = { value: 1 };
  private readonly random = seededRandom(5150);
  private readonly motes: Points<BufferGeometry, ShaderMaterial>;
  private readonly bubbles: Points<BufferGeometry, ShaderMaterial>;
  private readonly bubbleData = new Float32Array(MAX_BUBBLES * 4);
  private live: Bubble[] = [];
  private queue: { delay: number; x: number; y: number; z: number; size: number }[] = [];
  private nextVent = 1.5;

  constructor(water: WaterUniforms) {
    this.motes = this.createMotes(water);
    this.bubbles = this.createBubbles(water);
    this.group.add(this.motes, this.bubbles);
  }

  private createMotes(water: WaterUniforms) {
    const seeds = new Float32Array(MAX_MOTES * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = this.random();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_MOTES * 3), 3));
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...water, uScale: this.scale },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uScale;
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          // The current carries everything slowly to the right, and wraps around.
          vec3 room = vec3(30.0, 10.0, 26.0);
          vec3 drift = vec3(0.11, -0.015 - 0.02 * aSeed.w, 0.035) * uTime * (0.6 + 0.8 * aSeed.w);
          vec3 p = fract(aSeed.xyz + drift / room) * room + vec3(-15.0, 0.3, -14.0);
          p += 0.24 * sin(uTime * (0.2 + 0.3 * aSeed.w) + aSeed.xyz * 40.0);
          vWorld = p;
          vec4 view = viewMatrix * vec4(p, 1.0);
          float d = -view.z;
          float size = 0.014 + 0.03 * aSeed.w * aSeed.w;
          // Specks close to the lens turn large and faint, like out of focus.
          float blur = (1.0 - smoothstep(1.5, 6.0, d)) * 0.05;
          gl_PointSize = clamp((size + blur) * uScale / d, 1.2, 44.0);
          vAlpha = (0.5 + 0.5 * aSeed.w) * smoothstep(0.7, 2.0, d) * (1.0 - smoothstep(9.0, 26.0, d)) * mix(1.0, 0.16, blur / 0.05);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        ${WATER_GLSL}
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = vAlpha * (1.0 - smoothstep(0.25, 1.0, r)) * (0.35 + 0.65 * sunAt(vWorld));
          gl_FragColor = vec4(vec3(0.5, 0.82, 0.84) * a * 0.34, 1.0);
        }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
  }

  private createBubbles(water: WaterUniforms) {
    const geometry = new BufferGeometry();
    const attribute = new BufferAttribute(this.bubbleData, 4);
    attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aBubble', attribute);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_BUBBLES * 3), 3));
    geometry.setDrawRange(0, 0);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...water, uScale: this.scale },
      vertexShader: /* glsl */ `
        attribute vec4 aBubble;
        uniform float uScale;
        varying vec3 vWorld;
        void main() {
          vWorld = aBubble.xyz;
          vec4 view = viewMatrix * vec4(vWorld, 1.0);
          gl_PointSize = clamp(aBubble.w * uScale / -view.z, 1.5, 90.0);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        ${WATER_GLSL}
        varying vec3 vWorld;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          p.y = -p.y;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          float z = sqrt(1.0 - r2);
          float rim = pow(1.0 - z, 2.2);
          vec3 n = vec3(p, z);
          float shine = pow(max(dot(n, normalize(vec3(-0.45, 0.72, 0.5))), 0.0), 38.0);
          float below = pow(max(dot(n, normalize(vec3(0.3, -0.8, 0.3))), 0.0), 7.0) * 0.32;
          vec3 color = uLight * (1.5 + 1.2 * p.y) + vec3(0.9, 1.0, 1.0) * (shine * 1.8 + below);
          float a = clamp(rim * 0.85 + shine + below * 0.7 + 0.04, 0.0, 1.0) * (1.0 - smoothstep(0.9, 1.0, r2));
          gl_FragColor = vec4(throughWater(color, vWorld), a);
        }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;
    return points;
  }

  setCount(count: number): void {
    this.motes.geometry.setDrawRange(0, Math.min(count, MAX_MOTES));
  }

  /** Pixels covered by one world unit at a distance of one. */
  setScale(pixels: number): void {
    this.scale.value = pixels;
  }

  emit(x: number, y: number, z: number, count: number, size = 0.075): void {
    for (let i = 0; i < count; i++) {
      this.queue.push({
        delay: i * (0.07 + this.random() * 0.09),
        x: x + (this.random() - 0.5) * 0.08,
        y,
        z: z + (this.random() - 0.5) * 0.08,
        size: size * (0.5 + this.random() * 0.9),
      });
    }
  }

  update(dt: number, ambient: boolean): void {
    if (ambient) {
      this.nextVent -= dt;
      if (this.nextVent <= 0) {
        const [x, y, z] = VENTS[Math.floor(this.random() * VENTS.length)]!;
        this.emit(x, y, z, 5 + Math.floor(this.random() * 9), 0.1);
        this.nextVent = 2.2 + this.random() * 4;
      }
    }
    for (const q of this.queue) q.delay -= dt;
    const due = this.queue.filter((q) => q.delay <= 0);
    if (due.length) {
      this.queue = this.queue.filter((q) => q.delay > 0);
      for (const { x, y, z, size } of due) this.live.push({ x, y, z, size, phase: this.random() * 6.28, age: 0 });
      if (this.live.length > MAX_BUBBLES) this.live.splice(0, this.live.length - MAX_BUBBLES);
    }
    this.live = this.live.filter((b) => b.y < SURFACE_Y - 0.1);
    this.live.forEach((b, i) => {
      b.age += dt;
      // Bigger bubbles rise faster and wobble more.
      b.y += (0.75 + b.size * 6) * Math.min(1, 0.3 + b.age) * dt;
      b.x += Math.sin(b.age * 5 + b.phase) * 0.12 * dt + 0.05 * dt;
      b.z += Math.cos(b.age * 4.2 + b.phase) * 0.1 * dt;
      this.bubbleData.set([b.x, b.y, b.z, b.size * Math.min(1, 0.4 + b.age * 2)], i * 4);
    });
    this.bubbles.geometry.setDrawRange(0, this.live.length);
    this.bubbles.geometry.getAttribute('aBubble').needsUpdate = true;
  }

  dispose(): void {
    for (const points of [this.motes, this.bubbles]) {
      points.geometry.dispose();
      points.material.dispose();
    }
  }
}
