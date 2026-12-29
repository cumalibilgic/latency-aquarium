import { BufferAttribute, BufferGeometry, Vector3, type Color } from 'three';

/** Collects tapered tubes into one geometry. The building block of the corals. */
export class Tubes {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  add(points: readonly Vector3[], radii: readonly number[], colors: readonly Color[], sides = 7): void {
    const start = this.position.length / 3;
    const along = new Vector3();
    const u = new Vector3();
    const v = new Vector3();
    const n = new Vector3();
    points.forEach((p, j) => {
      along.subVectors(points[Math.min(j + 1, points.length - 1)]!, points[Math.max(j - 1, 0)]!).normalize();
      if (j === 0) u.set(0.31, 0.17, 0.93).cross(along).normalize();
      // Carry the frame along, so the tube does not twist.
      u.addScaledVector(along, -u.dot(along)).normalize();
      v.crossVectors(along, u);
      const cap = j === points.length - 1 ? 0.6 : 0;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
        this.position.push(p.x + n.x * radii[j]!, p.y + n.y * radii[j]!, p.z + n.z * radii[j]!);
        n.addScaledVector(along, cap).normalize();
        this.normal.push(n.x, n.y, n.z);
        const c = colors[j]!;
        this.color.push(c.r, c.g, c.b);
      }
    });
    for (let j = 0; j < points.length - 1; j++) {
      for (let i = 0; i < sides; i++) {
        const a = start + j * sides + i;
        const b = start + j * sides + ((i + 1) % sides);
        this.index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    // A rounded tip.
    const last = points.length - 1;
    const r = radii[last]!;
    const tip = this.position.length / 3;
    const end = points[last]!;
    this.position.push(end.x + along.x * r * 0.8, end.y + along.y * r * 0.8, end.z + along.z * r * 0.8);
    this.normal.push(along.x, along.y, along.z);
    const c = colors[last]!;
    this.color.push(c.r, c.g, c.b);
    for (let i = 0; i < sides; i++) {
      this.index.push(start + last * sides + i, start + last * sides + ((i + 1) % sides), tip);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}
