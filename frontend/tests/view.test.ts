import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { isSoftwareRenderer } from '../src/aquarium/support';
import { CameraRig } from '../src/aquarium/three/camera';
import { chooseSides, layoutLabels, type FishLabel, type LabelRect, type Sides } from '../src/aquarium/three/labels';
import { AdaptiveQuality, pixelRatioFor, PROFILES } from '../src/aquarium/three/quality';
import { DEFAULT_VIEW, parseViewSettings } from '../src/state/viewSettings';

describe('camera', () => {
  const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
  const settled = (rig: CameraRig) => {
    for (let i = 0; i < 600; i++) rig.update(1 / 60, false);
    return rig.camera.position.clone();
  };
  const create = () => {
    const rig = new CameraRig();
    rig.drift = false;
    rig.resize(1600, 900, NONE);
    return rig;
  };

  it('returns to the same place after orbiting, zooming and following', () => {
    const rig = create();
    const home = settled(rig);
    rig.orbit(400, -120);
    rig.zoom(0.6);
    rig.follow(() => ({ x: 3, y: 6, z: 1 }));
    expect(settled(rig).distanceTo(home)).toBeGreaterThan(3);
    rig.reset();
    expect(rig.following).toBe(false);
    expect(settled(rig).distanceTo(home)).toBeLessThan(0.01);
  });

  it('limits zoom and orbit, however hard they are pushed', () => {
    const rig = create();
    for (let i = 0; i < 100; i++) rig.zoom(0.5);
    const near = settled(rig);
    expect(near.distanceTo(new Vector3(0, 4.75, 0))).toBeGreaterThan(4);
    for (let i = 0; i < 100; i++) rig.zoom(2);
    rig.orbit(1e6, 1e6);
    const far = settled(rig);
    expect(far.distanceTo(new Vector3(0, 4.75, 0))).toBeLessThan(23);
    expect(far.y).toBeLessThanOrEqual(10);
    expect(far.z).toBeGreaterThan(0);
  });

  it('flies smoothly, but jumps when motion is reduced', () => {
    const rig = create();
    const home = settled(rig);
    rig.follow(() => ({ x: 4, y: 6, z: 1 }));
    rig.update(1 / 60, false);
    expect(rig.camera.position.distanceTo(home)).toBeLessThan(0.2);
    rig.update(0, true);
    const there = rig.camera.position.clone();
    rig.update(1, true);
    expect(rig.camera.position.distanceTo(there)).toBeLessThan(1e-6);
    expect(there.distanceTo(home)).toBeGreaterThan(3);
  });

  it('glides when panels come and go, and jumps when motion is reduced', () => {
    const centre = (rig: CameraRig) => (new Vector3(0, 4.75, 0).project(rig.camera).x * 0.5 + 0.5) * 1600;
    const rig = create();
    settled(rig);
    rig.resize(1600, 900, { top: 0, right: 400, bottom: 0, left: 0 });
    rig.update(1 / 60, false);
    expect(centre(rig)).toBeGreaterThan(770);
    settled(rig);
    expect(centre(rig)).toBeCloseTo(600, 0);
    rig.resize(1600, 900, NONE);
    rig.update(0, true);
    expect(centre(rig)).toBeCloseTo(800, 0);
  });

  it('centres the tank in the area the panels leave free', () => {
    const rig = create();
    rig.resize(1600, 900, { top: 64, right: 400, bottom: 170, left: 0 });
    settled(rig);
    const centre = new Vector3(0, 4.75, 0).project(rig.camera);
    expect((centre.x * 0.5 + 0.5) * 1600).toBeCloseTo(600, 0);
    expect((0.5 - centre.y * 0.5) * 900).toBeCloseTo((64 + 730) / 2, 0);
  });
});

describe('labels', () => {
  const area = { left: 0, top: 0, right: 800, bottom: 400 };
  const label = (id: string, x: number, y: number): LabelRect => ({ id, x, y, width: 120, height: 26 });

  it('never cover each other, even when six fish meet', () => {
    const labels = Array.from({ length: 6 }, (_, i) => label(`t${i}`, 400 + i * 4, 380 + i));
    const places = [...layoutLabels(labels, area).values()].sort((a, b) => a.y - b.y);
    for (let i = 1; i < places.length; i++) expect(places[i]!.y - places[i - 1]!.y).toBeGreaterThanOrEqual(26);
    expect(places.at(-1)!.y + 26).toBeLessThanOrEqual(area.bottom);
  });

  it('move above their fish when another fish swims below, without hopping back and forth', () => {
    const fish = (id: string, x: number, y: number): FishLabel => ({ ...label(id, x, y), drop: 40, rise: 40, half: 80 });
    const sides: Sides = new Map();
    chooseSides([fish('a', 300, 200), fish('b', 700, 200)], area, sides);
    expect([...sides.values()]).toEqual(['below', 'below']);
    chooseSides([fish('a', 300, 200), fish('b', 300, 280)], area, sides);
    expect(sides.get('a')).toBe('above');
    expect(sides.get('b')).toBe('below');
    let changes = 0;
    for (let i = 0; i < 40; i++) {
      const before = sides.get('a');
      chooseSides([fish('a', 300, 200), fish('b', 300, 309 + (i % 2) * 6)], area, sides);
      if (sides.get('a') !== before) changes++;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('stay below something along the upper edge, but only next to it', () => {
    const places = layoutLabels([label('a', 100, 10), label('b', 600, 10)], area, undefined, [{ left: 0, right: 200, bottom: 90 }]);
    expect(places.get('a')!.y).toBeGreaterThan(90);
    expect(places.get('b')!.y).toBe(10);
  });

  it('stay inside the area and above the caption', () => {
    const places = layoutLabels([label('a', -50, 390), label('b', 790, 390)], area, { right: 300, top: 320 });
    expect(places.get('a')!.x).toBe(60);
    expect(places.get('a')!.y + 26).toBeLessThanOrEqual(320);
    expect(places.get('b')!.x).toBe(740);
    expect(places.get('b')!.y + 26).toBe(400);
  });
});

describe('quality', () => {
  const feed = (quality: AdaptiveQuality, ms: number, frames: number) => {
    let changes = 0;
    for (let i = 0; i < frames; i++) changes += Number(quality.feed(ms));
    return changes;
  };

  it('keeps high quality on a fast machine and ignores one hiccup', () => {
    const quality = new AdaptiveQuality();
    feed(quality, 16.7, 300);
    feed(quality, 40, 60);
    feed(quality, 16.7, 600);
    expect(quality.level).toBe('high');
  });

  it('steps down once at a time when frames stay slow, and stays there', () => {
    const quality = new AdaptiveQuality();
    expect(feed(quality, 30, 45 + 120)).toBe(1);
    expect(quality.level).toBe('medium');
    feed(quality, 10, 2000);
    expect(quality.level).toBe('medium');
  });

  it('goes straight to low when the machine cannot cope', () => {
    const quality = new AdaptiveQuality();
    feed(quality, 200, 45 + 13);
    expect(quality.level).toBe('low');
  });

  it('does not take a sleeping tab for a slow machine', () => {
    const quality = new AdaptiveQuality();
    feed(quality, 5000, 500);
    expect(quality.level).toBe('high');
  });

  it('bounds the number of pixels on very large, dense screens', () => {
    for (const profile of Object.values(PROFILES)) {
      const ratio = pixelRatioFor(profile, 3840, 2160, 3);
      expect(3840 * 2160 * ratio * ratio).toBeLessThanOrEqual(profile.maxPixels * 1.001);
    }
    expect(pixelRatioFor(PROFILES.high, 800, 600, 3)).toBe(2);
  });
});

describe('saved view settings', () => {
  it('survive a round trip', () => {
    const settings = { renderer: '2d', quality: 'low', waterMotion: false, cameraDrift: false } as const;
    expect(parseViewSettings(JSON.stringify(settings))).toEqual(settings);
  });

  it.each([null, '', '{', 'null', '[]', '{"renderer":"4d","quality":9,"waterMotion":"yes"}'])(
    'fall back to defaults for %j',
    (text) => expect(parseViewSettings(text)).toEqual(DEFAULT_VIEW),
  );
});

describe('graphics hardware', () => {
  it('recognises renderers that run on the processor', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 17.0.6, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU Direct3D11)')).toBe(false);
    expect(isSoftwareRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)')).toBe(false);
  });
});
