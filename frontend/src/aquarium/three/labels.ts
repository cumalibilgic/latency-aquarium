import { clamp } from '../math';

export interface LabelRect {
  id: string;
  /** Where the label wants its centre and top edge to be. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Text in the lower left corner that labels stay above. */
export interface Corner {
  /** Where it begins; the left edge when absent. */
  left?: number;
  right: number;
  top: number;
}

/** Something along the upper edge that labels stay below. */
export interface Ceiling {
  left: number;
  right: number;
  bottom: number;
}

/** A label together with the outline of its fish. `x` and `y` are the centre of the fish. */
export interface FishLabel extends LabelRect {
  drop: number;
  rise: number;
  half: number;
}

export type Side = 'below' | 'above';
export type Sides = Map<string, Side>;

const GAP = 6;
const DISTANCE = 8;

/** The wanted place of a label, next to its fish. */
export function besideFish(label: FishLabel, sides: Sides): LabelRect {
  const { id, x, y, width, height } = label;
  const above = sides.get(id) === 'above';
  return { id, x, width, height, y: above ? y - label.rise - DISTANCE - height : y + label.drop + DISTANCE };
}

/**
 * Put each label where it covers the least of the other fish. Labels belong
 * below; they change sides only for a clear gain, or they would hop around.
 */
export function chooseSides(labels: readonly FishLabel[], area: Area, sides: Sides): void {
  for (const label of labels) {
    const cost = (side: Side): number => {
      const place = besideFish(label, new Map([[label.id, side]]));
      const outside = Math.max(0, area.top - place.y) + Math.max(0, place.y + place.height - area.bottom);
      let covered = outside * label.width;
      for (const other of labels) {
        if (other === label) continue;
        const across = Math.min(place.x + place.width / 2, other.x + other.half) - Math.max(place.x - place.width / 2, other.x - other.half);
        const down = Math.min(place.y + place.height, other.y + other.drop * 0.8) - Math.max(place.y, other.y - other.rise * 0.8);
        if (across > 0 && down > 0) covered += across * down;
      }
      return covered / (label.width * label.height);
    };
    const now = sides.get(label.id) ?? 'below';
    const other = now === 'below' ? 'above' : 'below';
    const gain = cost(now) - cost(other);
    sides.set(label.id, gain > (other === 'above' ? 0.35 : 0.1) ? other : now);
  }
}

/**
 * Move labels vertically until none covers another. Order is stable from frame
 * to frame, so labels slide past each other instead of flickering.
 */
export function layoutLabels(
  labels: readonly LabelRect[],
  area: Area,
  corner?: Corner,
  ceilings: readonly Ceiling[] = [],
): Map<string, { x: number; y: number }> {
  const placed = labels.map((l) => {
    const x = clamp(l.x, area.left + l.width / 2, Math.max(area.left + l.width / 2, area.right - l.width / 2));
    const beside = corner && (x - l.width / 2 >= corner.right + GAP || x + l.width / 2 <= (corner.left ?? 0) - GAP);
    const floor = corner && !beside ? Math.min(area.bottom, corner.top - GAP) : area.bottom;
    const lowest = Math.max(area.top, floor - l.height);
    let highest = area.top;
    for (const c of ceilings) {
      if (x + l.width / 2 > c.left - GAP && x - l.width / 2 < c.right + GAP) highest = Math.max(highest, c.bottom + GAP);
    }
    highest = Math.min(highest, lowest);
    return { ...l, x, y: clamp(l.y, highest, lowest), lowest, highest };
  });
  placed.sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!;
        const b = placed[j]!;
        if (Math.abs(a.x - b.x) >= (a.width + b.width) / 2 + GAP) continue;
        const upper = a.y <= b.y ? a : b;
        const lower = upper === a ? b : a;
        const need = upper.y + upper.height + GAP - lower.y;
        if (need <= 0) continue;
        moved = true;
        const room = Math.max(0, lower.lowest - lower.y);
        const down = Math.min(need, Math.max(need / 2, Math.min(room, need)));
        lower.y = Math.min(lower.y + down, lower.lowest);
        upper.y = Math.max(upper.highest, Math.min(upper.y, lower.y - GAP - upper.height));
      }
    }
    if (!moved) break;
  }
  // Sharing the way moves labels least, but can jam against the bottom edge.
  // One pass from the lowest label upwards settles what is left.
  placed.sort((a, b) => b.y - a.y || b.id.localeCompare(a.id));
  placed.forEach((label, i) => {
    for (const below of placed.slice(0, i)) {
      if (Math.abs(label.x - below.x) >= (label.width + below.width) / 2 + GAP) continue;
      label.y = Math.min(label.y, below.y - GAP - label.height);
    }
  });
  return new Map(placed.map((p) => [p.id, { x: p.x, y: p.y }]));
}
