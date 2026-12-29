import { Group, InstancedMesh, Mesh, type MeshStandardMaterial, Object3D, Raycaster, Vector3, type Texture } from 'three';
import { seededRandom } from '../../../domain/demo';
import type { WaterUniforms } from '../water';
import { buildCorals, type Ground } from './corals';
import { Plants } from './plants';
import { buildRocks, buildSand, createRockMaterial, rockGeometry, ROCKS, sandHeight } from './terrain';
import { rockDetail, sandDetail } from './textures';

/** Everything that grows or lies on the ground. Built once from fixed seeds. */
export class Reef {
  readonly group = new Group();
  readonly plants: Plants;
  private readonly textures: Texture[];

  constructor(water: WaterUniforms) {
    const stone = rockDetail();
    const grains = sandDetail();
    this.textures = [stone, grains];
    const material = createRockMaterial(stone, water);
    const rocks = buildRocks(material);
    const sand = buildSand(grains, water);

    const ray = new Raycaster();
    const down = new Vector3(0, -1, 0);
    for (const rock of rocks) rock.updateMatrixWorld();
    const ground: Ground = (x, z) => {
      const near = rocks.filter((_, i) => {
        const r = ROCKS[i]!;
        return Math.hypot(x - r.x, z - r.z) < r.radius * 2;
      });
      ray.set(new Vector3(x, 30, z), down);
      const hit = near.length ? ray.intersectObjects(near, false)[0] : undefined;
      const height = sandHeight(x, z);
      if (hit?.face && hit.point.y > height) return { point: hit.point, normal: hit.face.normal.clone() };
      return { point: new Vector3(x, height, z), normal: new Vector3(0, 1, 0) };
    };

    this.plants = new Plants(ground, water);
    this.group.add(sand, ...rocks, pebbles(material), buildCorals(ground, water), this.plants.group);
  }

  dispose(): void {
    this.textures.forEach((t) => t.dispose());
    this.group.traverse((object: Object3D) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      (object.material as MeshStandardMaterial).dispose();
      if (object instanceof InstancedMesh) object.dispose();
    });
  }
}

/** Loose stones, gathered around the rocks the way currents leave them. */
function pebbles(material: MeshStandardMaterial): InstancedMesh {
  const random = seededRandom(616);
  // Bring one of the small rocks back to the origin and reuse its shape.
  const rock = ROCKS[14]!;
  const geometry = rockGeometry(rock).translate(-rock.x, -(sandHeight(rock.x, rock.z) + rock.y), -rock.z);
  const count = 130;
  const mesh = new InstancedMesh(geometry, material, count);
  const dummy = new Object3D();
  const near = ROCKS.filter((r) => r.z > -9);
  for (let i = 0; i < count; i++) {
    const home = near[Math.floor(random() * near.length)]!;
    const a = random() * Math.PI * 2;
    const r = home.radius * home.scale[0] * (0.85 + random() ** 2 * 1.5);
    const x = home.x + Math.cos(a) * r;
    const z = home.z + Math.sin(a) * r;
    const size = 0.1 + random() ** 3 * 0.42;
    dummy.position.set(x, sandHeight(x, z) + size * 0.06, z);
    dummy.rotation.set(random() * 0.5, random() * Math.PI * 2, random() * 0.5);
    dummy.scale.set(size, size * 0.72, size);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.receiveShadow = true;
  return mesh;
}
