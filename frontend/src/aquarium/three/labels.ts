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
  right: number;
  top: number;
}

const GAP = 6;

/**
 * Move labels vertically until none covers another. Order is stable from frame
 * to frame, so labels slide past each other instead of flickering.
 */
export function layoutLabels(labels: readonly LabelRect[], area: Area, corner?: Corner): Map<string, { x: number; y: number }> {
  const placed = labels.map((l) => {
    const x = clamp(l.x, area.left + l.width / 2, Math.max(area.left + l.width / 2, area.right - l.width / 2));
    const floor = corner && x - l.width / 2 < corner.right + GAP ? Math.min(area.bottom, corner.top - GAP) : area.bottom;
    const lowest = Math.max(area.top, floor - l.height);
    return { ...l, x, y: clamp(l.y, area.top, lowest), lowest };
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
        upper.y = Math.max(area.top, Math.min(upper.y, lower.y - GAP - upper.height));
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
