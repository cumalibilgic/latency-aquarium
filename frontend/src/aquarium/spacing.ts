export interface Point {
  x: number;
  y: number;
}

/** Pixels per second at full overlap. Strong enough to win against the pull of a lane. */
const STRENGTH = 170;

/**
 * Velocity that moves `b` away from `a` (and `a` the opposite way), or null when
 * they already have room. Most of it goes along the axis with the shorter way
 * out, so fish slide past each other instead of stopping nose to nose.
 */
export function separation(a: Point, b: Point, reach: Point): Point | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const overlapX = reach.x - Math.abs(dx);
  const overlapY = reach.y - Math.abs(dy);
  if (overlapX <= 0 || overlapY <= 0) return null;
  const force = STRENGTH * Math.sqrt(Math.min(overlapX / reach.x, overlapY / reach.y));
  const vertical = overlapY < overlapX;
  // Exactly aligned fish still need a direction to leave in.
  return {
    x: (dx < 0 ? -1 : 1) * force * (vertical ? 0.25 : 1),
    y: (dy < 0 ? -1 : 1) * force * (vertical ? 1 : 0.25),
  };
}
