import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from '../../../domain/demo';
import { clamp } from '../../math';
import { fbm, noise3 } from '../noise';
import { underwater, type WaterUniforms } from '../water';
import { Tubes } from './tubes';

/** Finds the point on the reef below x, z, with the direction the ground faces. */
export type Ground = (x: number, z: number) => { point: Vector3; normal: Vector3 };

const POLYPS = /* glsl */ `
  // Fine texture of polyps, fading before it can shimmer in the distance.
  vec3 cell = vWaterPos * 26.0;
  float polyp = sin(cell.x + sin(cell.y * 1.3)) * sin(cell.y + sin(cell.z * 1.1)) * sin(cell.z + sin(cell.x * 0.9));
  polyp *= 1.0 - smoothstep(0.35, 1.2, fwidth(cell.x) + fwidth(cell.y));
  diffuseColor.rgb *= 1.0 + 0.55 * polyp;
`;

function staghorn(random: () => number, size: number, base: Color, tip: Color): BufferGeometry {
  const tubes = new Tubes();
  const grow = (from: Vector3, direction: Vector3, length: number, radius: number, level: number) => {
    const points = [from.clone()];
    const heading = direction.clone();
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      heading.x += (random() - 0.5) * 0.3;
      heading.z += (random() - 0.5) * 0.3;
      heading.y += 0.13;
      heading.normalize();
      points.push(points[i - 1]!.clone().addScaledVector(heading, length / steps));
    }
    const last = level === 0;
    const radii = points.map((_, i) => radius * (1 - (last ? 0.55 : 0.32) * (i / steps)));
    const colors = points.map((_, i) => base.clone().lerp(tip, last ? (i / steps) ** 2 : 0));
    tubes.add(points, radii, colors, 7);
    if (last) return;
    const children = 2 + Math.floor(random() * 2);
    for (let i = 0; i < children; i++) {
      const at = points[2 + Math.floor(random() * (steps - 1))]!;
      const around = random() * Math.PI * 2;
      const side = new Vector3(Math.cos(around), 0.45 + random() * 0.5, Math.sin(around)).normalize();
      grow(at, side.lerp(heading, 0.35).normalize(), length * (0.62 + random() * 0.25), radius * 0.68, level - 1);
    }
  };
  const stems = 8;
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + random();
    const lean = 0.35 + random() * 0.75;
    const direction = new Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    grow(new Vector3(Math.cos(a) * 0.12 * size, -0.12 * size, Math.sin(a) * 0.12 * size), direction, size * 0.46, size * 0.062, 2);
  }
  return tubes.build();
}

/** A sea fan: branches in one plane, facing the current. */
function seaFan(random: () => number, size: number, base: Color, tip: Color): BufferGeometry {
  const tubes = new Tubes();
  const grow = (from: Vector3, angle: number, length: number, radius: number, level: number) => {
    const points = [from.clone()];
    let a = angle;
    for (let i = 1; i <= 4; i++) {
      a += (random() - 0.5) * 0.24 - (a - Math.PI / 2) * 0.05;
      const previous = points[i - 1]!;
      points.push(new Vector3(
        previous.x + Math.cos(a) * (length / 4),
        previous.y + Math.sin(a) * (length / 4),
        previous.z + (random() - 0.5) * 0.03 * size,
      ));
    }
    const t = 1 - level / 5;
    tubes.add(points, points.map((_, i) => radius * (1 - 0.09 * i)), points.map(() => base.clone().lerp(tip, t)), 5);
    if (level === 0) return;
    grow(points[4]!, a + 0.24 + random() * 0.24, length * 0.8, radius * 0.7, level - 1);
    grow(points[4]!, a - 0.24 - random() * 0.24, length * 0.8, radius * 0.7, level - 1);
    if (random() > 0.35) grow(points[2]!, a + (random() > 0.5 ? 0.62 : -0.62), length * 0.66, radius * 0.6, level - 1);
  };
  grow(new Vector3(0, -0.08 * size, 0), Math.PI / 2, size * 0.25, size * 0.028, 5);
  return tubes.build();
}

function sponge(random: () => number, size: number, base: Color, tip: Color): BufferGeometry {
  const tubes = new Tubes();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = 0.13 * Math.sqrt(i) * size;
    const height = size * (0.55 + random() * 0.6) * (1 - i * 0.05);
    const foot = new Vector3(Math.cos(a) * r, -0.1 * size, Math.sin(a) * r);
    const lean = new Vector3(Math.cos(a) * 0.2 * r, height, Math.sin(a) * 0.2 * r);
    const wide = size * (0.075 + random() * 0.025);
    // Up the outside, over the lip and down the inside.
    const along = [0, 0.3, 0.6, 0.9, 1, 1, 0.8, 0.45];
    const radii = [0.8, 0.92, 1.02, 1.12, 1.1, 0.8, 0.68, 0.6];
    const dark = base.clone().multiplyScalar(0.12);
    tubes.add(
      along.map((t, k) => foot.clone().addScaledVector(lean, t + k * 1e-4)),
      radii.map((k) => k * wide),
      along.map((t, k) => (k > 5 ? dark : base.clone().lerp(tip, t * t))),
      12,
    );
  }
  return tubes.build();
}

/** Boulder coral with winding grooves. */
function brain(seed: number, size: number, ridge: Color, groove: Color): BufferGeometry {
  const raw = new IcosahedronGeometry(1, 34);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();
  const position = geometry.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bend = 1.6 * (fbm(x * 2.2 + seed, y * 2.2, z * 2.2, 2, seed) - 0.5);
    const maze = Math.abs(noise3(x * 5.4 + bend, y * 5.4 + bend, z * 5.4 - bend, seed + 3) * 2 - 1);
    const height = clamp(maze * 2.6, 0, 1);
    const r = size * (0.94 + 0.055 * height + 0.12 * (fbm(x, y, z, 2, seed) - 0.5));
    position.setXYZ(i, x * r, y * r * 0.74, z * r);
    groove.clone().lerp(ridge, height).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** One shelf: a funnel below, a ribbed and knobbly surface above, a ragged edge. */
function shelf(seed: number, size: number, base: Color, rim: Color): BufferGeometry {
  const under = 8;
  const rings = 22;
  const sides = 96;
  const position: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  for (let j = 0; j < rings; j++) {
    const k = j < under ? j / (under - 1) : 1 - (j - under + 0.4) / (rings - under - 0.6);
    const top = j >= under;
    const r = top ? Math.max(0, k) : 0.1 + 0.9 * k ** 1.5;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const edge = 0.82 + 0.34 * noise3(cx * 1.6 + 5, cz * 1.6 + 5, 0, seed) + 0.13 * noise3(cx * 6 + 9, cz * 6 + 9, 2, seed);
      // Shelves dish slightly and curl unevenly towards the edge.
      const curl = r * r * (0.1 + 0.2 * noise3(cx * 1.3 + 3, cz * 1.3 + 3, 4, seed));
      const knobs = top ? 0.075 * noise3(cx * r * 17 + 30, cz * r * 17 + 30, 1, seed) * Math.min(1, r * 3) : 0;
      const y = top ? 0.05 * (1 - r ** 6) + knobs : -0.55 * (1 - k ** 0.6) - 0.045;
      position.push(cx * r * edge * size, (y + curl) * size, cz * r * edge * size);
      const light = top ? clamp((r - 0.6) / 0.4, 0, 1) * 0.75 + knobs * 3 : clamp((r - 0.85) / 0.15, 0, 1) * 0.5;
      base.clone().lerp(rim, clamp(light, 0, 1)).toArray(colors, colors.length);
    }
  }
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < sides; i++) {
      const a = j * sides + i;
      const b = j * sides + ((i + 1) % sides);
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  return geometry;
}

/** A colony of overlapping shelves, the widest at the bottom. */
function table(seed: number, size: number, base: Color, rim: Color): BufferGeometry {
  const tiers = [
    { size: 0.95, x: 0, y: 0, z: 0, tilt: 0.05 },
    { size: 0.68, x: 0.36, y: 0.34, z: -0.2, tilt: -0.1 },
    { size: 0.46, x: -0.3, y: 0.52, z: -0.28, tilt: 0.12 },
  ];
  const shelves = tiers.map((t, i) =>
    shelf(seed + i * 5, size * t.size, base, rim).rotateZ(t.tilt).rotateX(0.13).translate(t.x * size, t.y * size, t.z * size),
  );
  const colony = mergeGeometries(shelves);
  shelves.forEach((s) => s.dispose());
  colony.computeVertexNormals();
  return colony;
}

const UP = new Vector3(0, 1, 0);

/** Soft, waving tentacles on a short foot. */
function anemone(random: () => number, size: number, material: MeshStandardMaterial): InstancedMesh {
  const tentacle = new Tubes();
  const base = new Color('#8a6a3c');
  const tip = new Color('#f2b7c6');
  const heights = [0, 0.2, 0.4, 0.6, 0.8, 0.94, 1];
  tentacle.add(
    heights.map((h) => new Vector3(0, h, 0)),
    [0.05, 0.047, 0.043, 0.038, 0.034, 0.042, 0.034],
    heights.map((h) => base.clone().lerp(tip, clamp((h - 0.55) / 0.4, 0, 1))),
    6,
  );
  const count = 130;
  const mesh = new InstancedMesh(tentacle.build(), material, count);
  const phase = new Float32Array(count * 2);
  const dummy = new Object3D();
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count);
    const a = i * 2.39996;
    const out = new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.position.copy(out).multiplyScalar(size * 0.42).setY(size * 0.1 * (1 - r * r));
    dummy.quaternion.setFromUnitVectors(UP, new Vector3(out.x * 0.95, 1, out.z * 0.95).normalize());
    const length = size * (0.52 + random() * 0.24);
    dummy.scale.set(size * 0.78, length, size * 0.78);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    phase[i * 2] = a + random();
    phase[i * 2 + 1] = 0.16 + random() * 0.1;
  }
  mesh.geometry.setAttribute('aSway', new InstancedBufferAttribute(phase, 2));
  return mesh;
}

export function buildCorals(ground: Ground, water: WaterUniforms): Group {
  const group = new Group();
  const random = seededRandom(4242);
  const hard = underwater(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: DoubleSide }), water, {
    key: 'coral',
    fragmentColor: POLYPS,
    // Living tissue lets some light through.
    fragmentLight: 'outgoingLight += diffuseColor.rgb * sunlight * 0.1;',
  });
  const soft = underwater(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), water, {
    key: 'anemone',
    vertexHead: 'attribute vec2 aSway;',
    vertexPosition: /* glsl */ `
      float bend = transformed.y * transformed.y * aSway.y;
      transformed.x += bend * sin(uTime * 0.9 + aSway.x + transformed.y * 1.8);
      transformed.z += bend * cos(uTime * 0.7 + aSway.x * 1.3 + transformed.y * 1.4);`,
    fragmentLight: 'outgoingLight += diffuseColor.rgb * sunlight * 0.32;',
  });

  const place = (geometry: BufferGeometry, x: number, z: number, turn = 0, upright = 0.6, lift = 0) => {
    const mesh = new Mesh(geometry, hard);
    const { point, normal } = ground(x, z);
    mesh.position.copy(point).addScaledVector(normal, lift);
    const lean = new Quaternion().setFromUnitVectors(UP, normal.clone().lerp(UP, upright).normalize());
    mesh.quaternion.copy(lean).multiply(new Quaternion().setFromAxisAngle(UP, turn));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const c = (hex: string) => new Color(hex);

  // Left outcrop
  place(table(3, 1.2, c('#6b5232'), c('#c9ab74')), -7.9, -4.9, 0.4, 0.8, 0.3);
  place(staghorn(random, 1.25, c('#b04a5c'), c('#ffd0c4')), -5.6, -4.7, 0.2);
  place(seaFan(random, 2.3, c('#7a2458'), c('#d2609a')), -9.2, -4.3, 0.35, 0.9);
  place(brain(7, 0.62, c('#b7a052'), c('#4c5a26')), -4.35, -3.5, 0, 0.6, 0.12);
  place(sponge(random, 1.15, c('#c98a1c'), c('#f5cf62')), -7.4, -3.7, 0.2, 0.9);
  // Right outcrop
  place(staghorn(random, 1.45, c('#6d64b8'), c('#d9d6ff')), 7.0, -4.9, 1.1);
  place(table(9, 1.25, c('#4c5a4a'), c('#9db694')), 9.3, -5.2, 0.5, 0.85, 0.3);
  place(seaFan(random, 1.9, c('#b0531c'), c('#f0a052')), 5.4, -4.6, -0.3, 0.9);
  place(brain(15, 0.5, c('#9c8f86'), c('#5b3340')), 4.0, -4.0, 0.8, 0.6, 0.1);
  place(sponge(random, 1.0, c('#7d3f96'), c('#c79be0')), 8.6, -3.4, 0.5, 0.9);
  // Open sand and foreground
  place(staghorn(random, 0.72, c('#b78a3c'), c('#f4e2a6')), 1.2, -5.6, 0.6);
  place(brain(23, 0.42, c('#7f9a68'), c('#33482c')), -5.0, 4.9, 0, 0.6, 0.05);

  const home = anemone(random, 1.05, soft);
  const { point, normal } = ground(-2.75, -4.1);
  home.position.copy(point);
  home.quaternion.setFromUnitVectors(UP, normal.clone().lerp(UP, 0.7).normalize());
  group.add(home);
  return group;
}
