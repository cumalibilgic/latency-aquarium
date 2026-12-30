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
  forward: <path d="M9 5l7 7-7 7" />,
  sliders: <path d="M4 8h9M19 8h1M4 16h1M11 16h9M16 5.500v5M8 13.500v5" />,
  focus: <path d="M4 8.500V4h4.500M15.500 4H20v4.500M20 15.500V20h-4.500M8.500 20H4v-4.500M12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z" />,
  plus: <path d="M12 5.500v13M5.500 12h13" />,
  minus: <path d="M5.500 12h13" />,
  home: <path d="M4.500 11 12 4.800l7.500 6.200M7 9.500V19h10V9.500" />,
  cinema: <path d="M3.500 6h17v12h-17zM3.500 9.500h17M3.500 14.500h17" />,
  fullscreen: <path d="M14 4.500h5.500V10M19.500 4.500 13.500 10.500M10 19.500H4.500V14M4.500 19.500l6-6" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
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
