import { describe, expect, it } from 'vitest';
import { buildBody, buildFins } from '../src/aquarium/three/fish/geometry';
import { SPECIES_3D, species3dFor } from '../src/aquarium/three/fish/species';

describe('fish models', () => {
  it('offers at least four species with their own shape', () => {
    const shapes = new Set(SPECIES_3D.map((s) => JSON.stringify([s.top, s.bottom, s.size])));
    expect(SPECIES_3D.length).toBeGreaterThanOrEqual(4);
    expect(shapes.size).toBe(SPECIES_3D.length);
  });

  it.each(SPECIES_3D.map((s, i) => [i, s] as const))('builds sound geometry for species %i', (_, species) => {
    for (const geometry of [buildBody(species), buildFins(species)]) {
      const position = geometry.getAttribute('position');
      expect(position.count).toBeGreaterThan(50);
      expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true);
      const index = Array.from(geometry.getIndex()!.array);
      expect(Math.max(...index)).toBeLessThan(position.count);
      geometry.dispose();
    }
  });

  it('gives targets beyond the last species a colour of their own', () => {
    expect(species3dFor(0).species).toBe(species3dFor(SPECIES_3D.length).species);
    expect(species3dFor(0).hue).not.toBe(species3dFor(SPECIES_3D.length).hue);
  });
});
