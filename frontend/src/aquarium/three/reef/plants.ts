import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import { seededRandom } from '../../../domain/demo';
import { underwater, type WaterUniforms } from '../water';
import type { Ground } from './corals';

/** One ribbon of grass, one unit tall, slightly folded along the middle. */
function blade(): BufferGeometry {
  const rows = 14;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const w = 0.5 * Math.min(1, 0.55 + t * 2) * (1 - t ** 5) ** 0.8;
    for (const x of [-1, 0, 1]) {
      position.push(x * w, t, x === 0 ? -0.12 : 0.05);
      normal.push(x * 0.42, 0.5, 0.76);
    }
    if (j < rows) {
      const a = j * 3;
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
    }
  }
  return geometryFrom(position, normal, index);
}

/** A stem with alternating leaves, one unit tall. */
function kelp(random: () => number): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const strip = (point: (t: number, side: number) => [number, number, number], rows: number) => {
    const start = position.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (const side of [-1, 1]) {
        position.push(...point(j / rows, side));
        normal.push(side * 0.3, 0.6, 0.74);
      }
      if (j < rows) {
        const a = start + j * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };
  strip((t, side) => [side * 0.0075, t, 0], 12);
  const leaves = 24;
  for (let i = 0; i < leaves; i++) {
    const foot = 0.08 + (i / leaves) * 0.9;
    const around = i * 2.4 + random();
    const length = (0.17 + random() * 0.07) * (1 - foot * 0.35);
    strip((t, side) => {
      const out = length * t;
      const w = side * 0.027 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)) ** 0.8;
      const rise = length * (0.85 * t - 0.5 * t * t);
      return [Math.cos(around) * out - Math.sin(around) * w, foot + rise, Math.sin(around) * out + Math.cos(around) * w];
    }, 5);
  }
  return geometryFrom(position, normal, index);
}

function geometryFrom(position: number[], normal: number[], index: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setIndex(index);
  return geometry;
}

interface Patch {
  x: number;
  z: number;
  radius: number;
  count: number;
  height: number;
}

const GRASS: readonly Patch[] = [
  { x: -4.7, z: -5.2, radius: 0.8, count: 70, height: 2.5 },
  { x: -11, z: -3.2, radius: 1.3, count: 110, height: 3.4 },
  { x: 3.6, z: -6.3, radius: 1, count: 80, height: 2.7 },
  { x: 10.2, z: -4, radius: 1.2, count: 100, height: 3 },
  { x: -0.6, z: -8.6, radius: 1.5, count: 90, height: 2.2 },
  { x: 6.7, z: 4.6, radius: 0.7, count: 46, height: 1.7 },
  { x: -6.6, z: 4.2, radius: 0.8, count: 54, height: 2.2 },
];
const KELP: readonly Patch[] = [
  { x: -11.6, z: -8.6, radius: 1.9, count: 11, height: 8.6 },
  { x: -7.2, z: -9.6, radius: 1.5, count: 7, height: 7 },
  { x: 10.4, z: -9.6, radius: 2, count: 11, height: 8.4 },
  { x: 14.4, z: -5.6, radius: 1.5, count: 9, height: 8 },
  { x: 4.6, z: -12.6, radius: 2.2, count: 8, height: 6.6 },
  { x: -14.4, z: -3.4, radius: 1.3, count: 8, height: 7.6 },
];

export class Plants {
  readonly group = new Group();
  private readonly meshes: { mesh: InstancedMesh; total: number }[] = [];

  constructor(ground: Ground, water: WaterUniforms) {
    const random = seededRandom(909);
    const material = (key: string, sway: string) =>
      underwater(new MeshStandardMaterial({ roughness: 0.62, side: DoubleSide }), water, {
        key,
        vertexHead: 'attribute vec2 aSway;\nvarying float vTall;',
        vertexPosition: /* glsl */ `
          vTall = position.y;
          float bend = position.y * position.y * aSway.y;
          float wind = uTime * ${sway} + aSway.x - position.y * 1.9;
          transformed.x += bend * (sin(wind) + 0.35 * sin(wind * 2.3 + 1.0) + 0.6);
          transformed.z += bend * 0.6 * cos(wind * 0.8 + aSway.x);`,
        fragmentHead: 'varying float vTall;',
        fragmentColor: 'diffuseColor.rgb *= mix(0.32, 1.15, vTall);',
        fragmentLight: 'outgoingLight += diffuseColor.rgb * sunlight * vec3(0.3, 0.34, 0.16);',
      });

    const plant = (geometry: BufferGeometry, patches: readonly Patch[], kind: 'grass' | 'kelp') => {
      const total = patches.reduce((sum, p) => sum + p.count, 0);
      const mesh = new InstancedMesh(geometry, material(kind, kind === 'grass' ? '0.8' : '0.5'), total);
      const sway = new Float32Array(total * 2);
      const dummy = new Object3D();
      const spots = patches.flatMap((p) => Array.from({ length: p.count }, () => p));
      // Mixed order, so drawing fewer plants thins every patch evenly.
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [spots[i], spots[j]] = [spots[j]!, spots[i]!];
      }
      const dark = new Color(kind === 'grass' ? '#2f5a26' : '#3e541d');
      const light = new Color(kind === 'grass' ? '#7f9c46' : '#8c8238');
      spots.forEach((p, i) => {
        const a = random() * Math.PI * 2;
        const r = Math.sqrt(random()) * p.radius;
        const x = p.x + Math.cos(a) * r;
        const z = p.z + Math.sin(a) * r * 0.8;
        dummy.position.copy(ground(x, z).point);
        dummy.position.y -= 0.06;
        const height = p.height * (0.55 + random() * 0.55);
        dummy.rotation.set((random() - 0.5) * 0.24, random() * Math.PI * 2, (random() - 0.5) * 0.24);
        const wide = kind === 'grass' ? 0.075 + random() * 0.04 : height * (0.8 + random() * 0.4);
        dummy.scale.set(wide, height, wide);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, dark.clone().lerp(light, random()));
        sway[i * 2] = random() * 1.8 + x * 0.35;
        // In local units, which are as wide as the blade.
        sway[i * 2 + 1] = kind === 'grass' ? ((0.13 + random() * 0.1) * height) / wide : 0.09 + random() * 0.05;
      });
      geometry.setAttribute('aSway', new InstancedBufferAttribute(sway, 2));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.meshes.push({ mesh, total });
    };
    plant(blade(), GRASS, 'grass');
    plant(kelp(random), KELP, 'kelp');
  }

  /** Draw only a share of the plants. */
  setDensity(share: number): void {
    for (const { mesh, total } of this.meshes) mesh.count = Math.round(total * share);
  }
}
