import type { ReactNode } from 'react';
import { CONDITION_COLOR } from '../aquarium/overlay';
import type { Condition } from '../domain/types';

const PATHS = {
  play: <path d="M7 4.500v15l12-7.500z" fill="currentColor" stroke="none" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3.500" />,
  reset: <path d="M5 5v5h5M5.500 10A7.500 7.500 0 1 1 4.800 14" />,
  prev: <path d="M17 5 8 12l9 7zM6 5v14" />,
  next: <path d="m7 5 9 7-9 7zM18 5v14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  share: <path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6" />,
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  back: <path d="M15 5l-7 7 7 7" />,
} satisfies Record<string, ReactNode>;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

const GLYPHS: Record<Condition, ReactNode> = {
  steady: <circle cx="7" cy="7" r="4.500" fill="currentColor" />,
  elevated: <path d="M7 2l5.500 9.500h-11z" fill="currentColor" />,
  high: <path d="M2.500 2.500h9v9h-9z" fill="currentColor" />,
  offline: <path d="M3 3l8 8M11 3l-8 8" />,
  recovering: <path d="M7 12V2.500M3 6.300l4-4 4 4" />,
  waiting: <circle cx="7" cy="7" r="4" />,
  nodata: <circle cx="7" cy="7" r="4" strokeDasharray="2.500 2" />,
};

/** Same shapes as the fish labels in the canvas. */
export function ConditionGlyph({ condition }: { condition: Condition }) {
  return (
    <svg
      className="glyph"
      viewBox="0 0 14 14"
      aria-hidden="true"
      style={{ color: CONDITION_COLOR[condition] }}
    >
      {GLYPHS[condition]}
    </svg>
  );
}
