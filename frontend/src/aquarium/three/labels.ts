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

const GAP = 6;

/**
 * Move labels vertically until none covers another. Order is stable from frame
 * to frame, so labels slide past each other instead of flickering.
 */
export function layoutLabels(labels: readonly LabelRect[], area: Area): Map<string, { x: number; y: number }> {
  const placed = labels.map((l) => ({
    ...l,
    x: clamp(l.x, area.left + l.width / 2, Math.max(area.left + l.width / 2, area.right - l.width / 2)),
    y: clamp(l.y, area.top, Math.max(area.top, area.bottom - l.height)),
  }));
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
        const room = Math.max(0, area.bottom - lower.height - lower.y);
        const down = Math.min(need, Math.max(need / 2, Math.min(room, need)));
        lower.y = Math.min(lower.y + down, area.bottom - lower.height);
        upper.y = Math.max(area.top, Math.min(upper.y, lower.y - GAP - upper.height));
      }
    }
    if (!moved) break;
  }
  return new Map(placed.map((p) => [p.id, { x: p.x, y: p.y }]));
}
