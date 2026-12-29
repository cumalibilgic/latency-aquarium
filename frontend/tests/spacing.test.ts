import { describe, expect, test } from 'vitest';
import { separation } from '../src/aquarium/spacing';

const reach = { x: 200, y: 100 };

describe('fish spacing', () => {
  test('leaves fish alone when either axis has room', () => {
    expect(separation({ x: 0, y: 0 }, { x: 200, y: 0 }, reach)).toBeNull();
    expect(separation({ x: 0, y: 0 }, { x: 0, y: 100 }, reach)).toBeNull();
  });

  test('uses the shorter way out', () => {
    const above = separation({ x: 0, y: 0 }, { x: 10, y: 80 }, reach)!;
    expect(above.y).toBeGreaterThan(above.x);
    const beside = separation({ x: 0, y: 0 }, { x: -180, y: 5 }, reach)!;
    expect(beside.x).toBeLessThan(0);
    expect(Math.abs(beside.x)).toBeGreaterThan(Math.abs(beside.y));
  });

  test('separates fish in the same spot', () => {
    const a = { x: 50, y: 50 };
    const b = { x: 50, y: 50 };
    for (let i = 0; i < 120; i++) {
      const push = separation(a, b, reach);
      if (!push) break;
      a.x -= push.x / 60;
      a.y -= push.y / 60;
      b.x += push.x / 60;
      b.y += push.y / 60;
    }
    expect(Math.abs(b.y - a.y)).toBeGreaterThan(90);
  });
});
