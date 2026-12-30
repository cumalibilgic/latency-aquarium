import { describe, expect, it } from 'vitest';
import { SPECIES_3D } from '../src/aquarium/three/fish/species';
import { LOOK, overlap, settleSchool, stepSchool, Swimmer, type Volume } from '../src/aquarium/three/fish/swim';
import type { Condition } from '../src/domain/types';

const volume: Volume = { minX: -5.2, maxX: 5.2, minZ: -2.6, maxZ: 2.2, maxY: 8.7, floorAt: () => 0.4 };
const STEP = 1 / 60;

function school(condition: Condition = 'steady', count = 6): Swimmer[] {
  const fish = Array.from({ length: count }, (_, i) => {
    const swimmer = new Swimmer(`t${i}`, i, count, SPECIES_3D[i % SPECIES_3D.length]!);
    swimmer.length = 2.75 * swimmer.species.size;
    swimmer.condition = condition;
    return swimmer;
  });
  settleSchool(fish, volume);
  return fish;
}

function swim(fish: Swimmer[], seconds: number, each?: (time: number) => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    stepSchool(fish, volume, STEP, i * STEP, 1.15);
    each?.(i * STEP);
  }
}

/** How much of a pair's silhouettes coincide for the viewer, 0-1. */
function hidden(a: Swimmer, b: Swimmer): number {
  const x = Math.abs(a.x - b.x) / ((a.length + b.length) * 0.4);
  const y = Math.abs(a.y - b.y) / (a.radius + b.radius);
  return Math.max(0, 1 - Math.hypot(x, y));
}

describe('swimming', () => {
  it('stays inside the tank, never jumps and never flips over', () => {
    const fish = school();
    const before = fish.map((f) => ({ x: f.x, y: f.y, z: f.z, yaw: f.yaw }));
    let farthest = 0;
    let sharpest = 0;
    let steepest = 0;
    swim(fish, 120, () => {
      fish.forEach((f, i) => {
        const b = before[i]!;
        farthest = Math.max(farthest, Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z));
        sharpest = Math.max(sharpest, Math.abs(Math.sin((f.yaw - b.yaw) / 2)) * 2);
        steepest = Math.max(steepest, Math.abs(f.roll), Math.abs(f.pitch));
        before[i] = { x: f.x, y: f.y, z: f.z, yaw: f.yaw };
        expect(f.x).toBeGreaterThanOrEqual(volume.minX);
        expect(f.x).toBeLessThanOrEqual(volume.maxX);
        expect(f.z).toBeGreaterThanOrEqual(volume.minZ);
        expect(f.z).toBeLessThanOrEqual(volume.maxZ);
        expect(f.y).toBeGreaterThan(volume.floorAt(f.x, f.z));
        expect(f.y).toBeLessThan(volume.maxY);
      });
    });
    expect(farthest).toBeLessThan(0.12);
    expect(sharpest).toBeLessThan(0.05);
    expect(steepest).toBeLessThan(0.9);
  });

  it.each(['steady', 'elevated', 'offline', 'recovering'] as const)('keeps %s fish apart', (condition) => {
    const fish = school(condition);
    let deepest = 0;
    swim(fish, 60, () => {
      for (const a of fish) {
        for (const b of fish) {
          if (a === b) continue;
          deepest = Math.max(deepest, (overlap(a, b)?.depth ?? 0) / (a.radius + b.radius));
        }
      }
    });
    // The spheres reach past the body, so a third of the distance is still no contact.
    expect(deepest).toBeLessThan(0.36);
  });

  it('spreads fish across the view instead of stacking them in the middle', () => {
    const fish = school();
    let stacked = 0;
    let samples = 0;
    swim(fish, 180, () => {
      for (let i = 0; i < fish.length; i++) {
        for (let j = i + 1; j < fish.length; j++) {
          samples++;
          if (hidden(fish[i]!, fish[j]!) > 0.4) stacked++;
        }
      }
    });
    expect(stacked / samples).toBeLessThan(0.05);
  });

  it('brings a followed fish to the front and clears the view of it', () => {
    const fish = school();
    const lead = fish[2]!;
    lead.featured = true;
    swim(fish, 12);
    let covered = 0;
    let frames = 0;
    swim(fish, 60, () => {
      frames++;
      if (fish.some((f) => f !== lead && f.z > lead.z && hidden(f, lead) > 0.3)) covered++;
    });
    expect(lead.z).toBeGreaterThan(1);
    expect(covered / frames).toBeLessThan(0.05);
  });

  it('changes looks gradually: failing fish sink and lose colour, recovering ones rise', () => {
    const fish = school();
    const f = fish[0]!;
    const height = f.y;
    for (const s of fish) s.condition = 'offline';
    swim(fish, 0.1);
    expect(f.look.vitality).toBeGreaterThan(0.8);
    swim(fish, 20);
    expect(f.look.vitality).toBeLessThan(0.1);
    expect(f.y).toBeLessThan(height - 2);
    const low = f.y;
    for (const s of fish) s.condition = 'recovering';
    swim(fish, 12);
    expect(f.y).toBeGreaterThan(low + 2);
    expect(f.look.vitality).toBeGreaterThan(0.9);
  });

  it('alternates between beating and gliding instead of running like a motor', () => {
    const f = school()[0]!;
    const efforts: number[] = [];
    let last = f.effort;
    let sharpest = 0;
    swim([f], 60, () => {
      efforts.push(f.effort);
      sharpest = Math.max(sharpest, Math.abs(f.effort - last));
      last = f.effort;
    });
    expect(Math.max(...efforts) - Math.min(...efforts)).toBeGreaterThan(0.2);
    expect(sharpest).toBeLessThan(0.03);
  });

  it('shows missing data differently from a failure', () => {
    expect(LOOK.nodata.ghost).toBe(1);
    expect(LOOK.offline.ghost).toBe(0);
    expect(LOOK.nodata.sink).toBeLessThan(LOOK.offline.sink);
  });

  it('is the same every time', () => {
    const [a, b] = [school(), school()];
    swim(a, 20);
    swim(b, 20);
    expect(a.map((f) => [f.x, f.y, f.z, f.yaw])).toEqual(b.map((f) => [f.x, f.y, f.z, f.yaw]));
  });
});
