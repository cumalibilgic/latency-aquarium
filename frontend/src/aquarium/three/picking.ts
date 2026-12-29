import { Matrix4, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Vector2, type Camera } from 'three';

/** Position, size and direction of something that can be clicked. */
export interface Pickable {
  id: string;
  matrix: Matrix4;
}

/**
 * Fish bend in the vertex shader, which a ray cannot see. It is tested against
 * a simple hull around each fish instead; the hulls are never drawn.
 */
export class Picker {
  private readonly raycaster = new Raycaster();
  private readonly hull = new Mesh(new SphereGeometry(0.5, 12, 8), new MeshBasicMaterial());
  private readonly point = new Vector2();

  constructor() {
    this.hull.matrixAutoUpdate = false;
  }

  /** `x` and `y` are in normalized device coordinates. */
  pick(x: number, y: number, camera: Camera, items: readonly Pickable[]): string | null {
    this.raycaster.setFromCamera(this.point.set(x, y), camera);
    let best: { id: string; distance: number } | null = null;
    for (const { id, matrix } of items) {
      this.hull.matrixWorld.copy(matrix);
      const hit = this.raycaster.intersectObject(this.hull, false)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { id, distance: hit.distance };
    }
    return best?.id ?? null;
  }

  dispose(): void {
    this.hull.geometry.dispose();
    this.hull.material.dispose();
  }
}
