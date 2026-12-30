import { Color, Euler, Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry } from 'three';
import { clamp } from '../../math';
import type { Pickable } from '../picking';
import type { WaterUniforms } from '../water';
import { buildBody, buildFins } from './geometry';
import { createFishMaterials, type FishMaterials } from './material';
import { turnHue, type Skin } from './skin';
import { species3dFor, type Species3D } from './species';
import { Swimmer } from './swim';

/** Shape and skin of a species. Shared by every fish that looks the same. */
export interface FishModel {
  species: Species3D;
  body: BufferGeometry;
  fins: BufferGeometry;
  skin: Skin;
}

/** Repeated species get other fin colours, matching their repainted skin. */
export function tint(species: Species3D, hue: number): Species3D {
  if (hue === 0) return species;
  const turn = (hex: string) => `#${turnHue(new Color(hex), hue).getHexString()}`;
  const { fin, tailColor } = species;
  return {
    ...species,
    fin: { ...fin, base: turn(fin.base), tip: turn(fin.tip) },
    tailColor: { ...tailColor, base: turn(tailColor.base), tip: turn(tailColor.tip) },
  };
}

export function buildFishModel(index: number, createSkin: (species: Species3D, hue: number) => Skin): FishModel {
  const { species, hue } = species3dFor(index);
  const tinted = tint(species, hue);
  return { species: tinted, body: buildBody(tinted), fins: buildFins(tinted), skin: createSkin(species, hue) };
}

/** One swimmer and the meshes that show it. */
export class Fish3D implements Pickable {
  readonly group = new Group();
  readonly matrix = new Matrix4();
  readonly swimmer: Swimmer;
  private readonly materials: FishMaterials;
  private glow = 0;
  private readonly euler = new Euler(0, 0, 0, 'YZX');
  private readonly hullScale = new Vector3();
  private readonly turn = new Quaternion();

  constructor(
    readonly id: string,
    index: number,
    count: number,
    model: FishModel,
    water: WaterUniforms,
  ) {
    this.swimmer = new Swimmer(id, index, count, model.species);
    this.materials = createFishMaterials(model.species, model.skin, water);
    const body = new Mesh(model.body, this.materials.body);
    const fins = new Mesh(model.fins, this.materials.fins);
    body.customDepthMaterial = this.materials.bodyDepth;
    fins.customDepthMaterial = this.materials.finDepth;
    for (const mesh of [body, fins]) {
      mesh.castShadow = mesh.receiveShadow = true;
      // The shader moves vertices beyond the bounds Three.js knows about.
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  /** Copy the swimmer to the scene. `emphasis` is 0 to 1 for hover and selection. */
  apply(emphasis: number, dt: number): void {
    const { swimmer: s, group, materials } = this;
    const { uniforms } = materials;
    group.position.set(s.x, s.y, s.z);
    this.euler.set(s.roll, s.yaw, s.pitch);
    group.quaternion.setFromEuler(this.euler);
    group.scale.setScalar(s.length);

    const { look, species } = s;
    uniforms.uSwim.value.set(s.phase, look.amplitude * species.swim.amplitude * s.effort, clamp(s.yawRate * 0.42, -0.5, 0.5), look.spread);
    // Fish that hardly move forward hold their place with the pectoral fins.
    const hover = 1.5 - Math.min(1, look.speed / 0.4) * 0.7;
    uniforms.uStroke.value.set(s.stroke, look.flap * species.swim.flap * hover, -clamp(s.yawRate, -1, 1), 0.34 + 0.3 * look.flap);
    uniforms.uVitality.value = look.vitality;
    uniforms.uGhost.value = look.ghost;
    this.glow += (emphasis - this.glow) * Math.min(1, dt * 7);
    uniforms.uGlow.value = this.glow;

    // Hull for picking: a little larger than the body, and including the tail.
    const height = (Math.max(...species.top) + Math.max(...species.bottom)) * 1.25;
    this.hullScale.set(1.34 * s.length, Math.max(height * s.length, 0.7), Math.max(0.32 * s.length, 0.5));
    this.turn.copy(group.quaternion);
    this.matrix.compose(group.position, this.turn, this.hullScale);
  }

  dispose(): void {
    const { body, fins, bodyDepth, finDepth } = this.materials;
    for (const material of [body, fins, bodyDepth, finDepth]) material.dispose();
  }
}
