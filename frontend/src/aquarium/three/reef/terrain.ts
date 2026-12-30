import {
  BufferAttribute,
  BufferGeometry,
  Color,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type Texture,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp } from '../../math';
import { fbm, noise3, ridged } from '../noise';
import { underwater, type WaterUniforms } from '../water';

export interface Rock {
  x: number;
  z: number;
  /** Lifted or sunk relative to the sand. */
  y: number;
  radius: number;
  scale: readonly [number, number, number];
  seed: number;
  detail: number;
}

/**
 * The composition: a tall outcrop on the left, a lower one on the right, open
 * water between them, and silhouettes behind that give the haze something to hide.
 */
export const ROCKS: readonly Rock[] = [
  { x: -9.4, z: -6.6, y: -0.3, radius: 3.1, scale: [1.2, 1.5, 0.95], seed: 3, detail: 30 },
  { x: -6.1, z: -5.6, y: -0.4, radius: 1.9, scale: [1.25, 0.95, 1], seed: 8, detail: 24 },
  { x: -12.6, z: -4.2, y: -0.4, radius: 2.4, scale: [1, 1.15, 1], seed: 21, detail: 20 },
  { x: 8.1, z: -6.4, y: -0.4, radius: 2.3, scale: [1.35, 1.05, 1], seed: 14, detail: 26 },
  { x: 12, z: -7.6, y: -0.4, radius: 3.4, scale: [1.1, 1.45, 1], seed: 5, detail: 26 },
  { x: 5.2, z: -5.2, y: -0.3, radius: 1.05, scale: [1.3, 0.8, 1], seed: 31, detail: 16 },
  { x: -3.5, z: -4.6, y: -0.2, radius: 0.72, scale: [1.3, 0.75, 1], seed: 41, detail: 14 },
  { x: 1.3, z: -6.6, y: -0.25, radius: 0.85, scale: [1.5, 0.7, 1], seed: 47, detail: 14 },
  { x: -2.5, z: -16, y: -0.6, radius: 3.4, scale: [1.6, 1, 1], seed: 52, detail: 14 },
  { x: 6.5, z: -20, y: -0.8, radius: 5, scale: [1.5, 1.05, 1], seed: 58, detail: 14 },
  { x: -17, z: -17, y: -0.8, radius: 6, scale: [1.1, 1.35, 1], seed: 63, detail: 14 },
  { x: 20, z: -18, y: -0.8, radius: 6.4, scale: [1.1, 1.4, 1], seed: 69, detail: 14 },
  { x: -5.5, z: 5.4, y: -0.55, radius: 1.15, scale: [1.3, 0.8, 1], seed: 75, detail: 18 },
  { x: 6.1, z: 5, y: -0.5, radius: 0.95, scale: [1.3, 0.75, 1], seed: 82, detail: 16 },
  { x: -6.9, z: -2.9, y: -0.15, radius: 0.45, scale: [1.2, 0.8, 1], seed: 90, detail: 10 },
  { x: 7.4, z: -2.6, y: -0.15, radius: 0.55, scale: [1.2, 0.75, 1], seed: 95, detail: 10 },
];

/** Dunes that rise away from the open middle. */
export function sandHeight(x: number, z: number): number {
  const dunes = (fbm(x * 0.13 + 40, z * 0.13 + 40, 0, 3, 2) - 0.5) * 1.5;
  const bank = Math.max(0, Math.hypot(x * 0.6, Math.min(0, z + 2)) - 6) * 0.085;
  const open = clamp(1 - Math.hypot(x / 9, (z + 1) / 7), 0, 1);
  return lerp(dunes + bank, dunes * 0.45, open);
}

const rockReach = (rock: Rock) => rock.radius * Math.max(rock.scale[0], rock.scale[2]);

/** Top of a simple dome around each rock. Used to keep fish out, not to draw. */
export function floorAt(x: number, z: number): number {
  let height = sandHeight(x, z);
  for (const rock of ROCKS) {
    const reach = rockReach(rock) * 1.12;
    const d = Math.hypot(x - rock.x, z - rock.z) / reach;
    if (d >= 1) continue;
    const top = sandHeight(rock.x, rock.z) + rock.y + rock.radius * rock.scale[1] * 1.12;
    height = Math.max(height, lerp(height, top, Math.sqrt(1 - d * d)));
  }
  return height;
}

const DETAIL_HEAD = /* glsl */ `
  uniform sampler2D uDetail;
  uniform float uDetailScale;
  vec4 detailX, detailY, detailZ;
  vec3 detailWeight;
`;

const SAMPLE_DETAIL = /* glsl */ `
  detailWeight = pow(abs(normalize(vWaterNormal)), vec3(4.0));
  detailWeight /= detailWeight.x + detailWeight.y + detailWeight.z;
  detailX = texture2D(uDetail, vWaterPos.zy * uDetailScale);
  detailY = texture2D(uDetail, vWaterPos.xz * uDetailScale);
  detailZ = texture2D(uDetail, vWaterPos.xy * uDetailScale);
  vec4 detail = detailX * detailWeight.x + detailY * detailWeight.y + detailZ * detailWeight.z;
  vec4 broad = texture2D(uDetail, vWaterPos.xz * uDetailScale * 0.19 + 0.3);
`;

const bump = (strength: string) => /* glsl */ `
  vec2 bx = detailX.xy * 2.0 - 1.0, by = detailY.xy * 2.0 - 1.0, bz = detailZ.xy * 2.0 - 1.0;
  vec3 bumped = normalize(normalize(vWaterNormal) + ${strength} * (
    vec3(0.0, bx.y, bx.x) * detailWeight.x + vec3(by.x, 0.0, by.y) * detailWeight.y + vec3(bz.x, bz.y, 0.0) * detailWeight.z));
  normal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
`;

export function rockGeometry(rock: Rock): BufferGeometry {
  const raw = new IcosahedronGeometry(1, rock.detail);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();
  const position = geometry.getAttribute('position') as BufferAttribute;
  const { seed, radius, scale } = rock;
  const ground = sandHeight(rock.x, rock.z) + rock.y;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const mass = fbm(x * 1.25 + seed, y * 1.25, z * 1.25, 3, seed) - 0.5;
    const crags = ridged(x * 2.3, y * 2.3 + seed, z * 2.3, 4, seed + 5) - 0.45;
    // Tilted layers, like stone that settled long ago.
    const layer = noise3((x * 0.3 + y + z * 0.18) * 5.5, seed, 0, seed + 9) - 0.5;
    const r = radius * (1 + mass * 0.95 + crags * 0.36 + layer * 0.12);
    position.setXYZ(i, rock.x + x * r * scale[0], ground + y * r * scale[1], rock.z + z * r * scale[2]);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createRockMaterial(detail: Texture, water: WaterUniforms): MeshStandardMaterial {
  return underwater(new MeshStandardMaterial({ roughness: 0.94 }), water, {
    key: 'rock',
    uniforms: { uDetail: { value: detail }, uDetailScale: { value: 0.42 } },
    fragmentHead: DETAIL_HEAD,
    fragmentColor: /* glsl */ `
      ${SAMPLE_DETAIL}
      vec3 stone = mix(vec3(0.045, 0.05, 0.056), vec3(0.24, 0.22, 0.2), detail.b);
      stone = mix(stone, vec3(0.3, 0.25, 0.2), smoothstep(0.5, 0.8, broad.b) * 0.45);
      float up = clamp(vWaterNormal.y, 0.0, 1.0);
      // Encrusting algae on lit faces, pink crusts in the shade.
      float algae = smoothstep(0.25, 0.85, up + (broad.b - 0.5) * 1.1);
      stone = mix(stone, vec3(0.1, 0.17, 0.07) * (0.5 + detail.b), algae * 0.72);
      float crust = smoothstep(0.52, 0.66, texture2D(uDetail, vWaterPos.zy * 0.11 + 0.6).b) * (1.0 - algae);
      stone = mix(stone, vec3(0.36, 0.13, 0.19) * (0.45 + 0.8 * detail.b), crust * 0.62);
      // Sand collects at the foot.
      float dust = (1.0 - smoothstep(0.05, 0.75, vWaterPos.y)) * smoothstep(0.2, 0.75, up);
      stone = mix(stone, vec3(0.5, 0.45, 0.35), dust * 0.75);
      diffuseColor.rgb = stone * (0.5 + 0.75 * detail.b) * mix(0.55, 1.0, smoothstep(-0.2, 1.1, vWaterPos.y));`,
    fragmentNormal: bump('1.5'),
  });
}

export function buildRocks(material: MeshStandardMaterial): Mesh[] {
  return ROCKS.map((rock) => {
    const mesh = new Mesh(rockGeometry(rock), material);
    mesh.castShadow = rock.detail > 14;
    mesh.receiveShadow = true;
    return mesh;
  });
}

export function buildSand(detail: Texture, water: WaterUniforms): Mesh {
  const geometry = new PlaneGeometry(84, 58, 190, 132).rotateX(-Math.PI / 2).translate(0, 0, -17);
  const position = geometry.getAttribute('position') as BufferAttribute;
  const shade = new Float32Array(position.count * 3);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    position.setY(i, sandHeight(x, z));
    // Less light reaches the sand right next to a rock.
    let open = 1;
    for (const rock of ROCKS) {
      const d = Math.hypot(x - rock.x, z - rock.z) / rockReach(rock);
      open *= lerp(0.34, 1, clamp((d - 0.75) / 0.75, 0, 1));
    }
    color.setScalar(open).toArray(shade, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(shade, 3));
  geometry.computeVertexNormals();
  const material = underwater(new MeshStandardMaterial({ roughness: 1, vertexColors: true }), water, {
    key: 'sand',
    uniforms: { uDetail: { value: detail }, uDetailScale: { value: 0.2 } },
    fragmentHead: DETAIL_HEAD,
    fragmentColor: /* glsl */ `
      ${SAMPLE_DETAIL}
      vec3 sand = mix(vec3(0.27, 0.225, 0.16), vec3(0.56, 0.485, 0.36), detail.b);
      float grain = texture2D(uDetail, vWaterPos.xz * 1.7).a;
      sand *= 0.8 + 0.4 * grain;
      sand = mix(sand, vec3(0.2, 0.18, 0.15), smoothstep(0.6, 0.82, broad.b) * 0.35);
      diffuseColor.rgb = sand * vColor.rgb;`,
    fragmentNormal: bump('0.85'),
  });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
