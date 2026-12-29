import { anonymousName } from '../domain/anonymize';
import type { SessionData } from '../domain/session';
import { CONDITION_LABEL, STATUS_LABEL, type Condition } from '../domain/types';
import { clamp, TAU } from './math';

const FONT = '"Figtree Variable", system-ui, sans-serif';

/** Status mark colours. Shape and wording carry the same information. */
export const CONDITION_COLOR: Record<Condition, string> = {
  waiting: '#a9c1d9',
  steady: '#4fe3c8',
  elevated: '#ffd166',
  high: '#ff9f5a',
  offline: '#ff7d8e',
  recovering: '#8fd0ff',
  nodata: '#a9c1d9',
};

export function formatMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

const shorten = (name: string) => (name.length > 22 ? `${name.slice(0, 21)}…` : name);

/** What the label of the n-th target says at a point in time. */
export function labelText(
  session: SessionData,
  index: number,
  position: number,
  anonymize = false,
): { name: string; value: string; condition: Condition } {
  const series = session.series[index]!;
  const { condition, sample } = series.stateAt(position, session.durationMs);
  const measured = sample?.connectMs != null && condition !== 'nodata';
  return {
    name: shorten(anonymize ? anonymousName(index) : series.target.name),
    value: measured
      ? formatMs(sample.connectMs!)
      : condition === 'offline' && sample
        ? STATUS_LABEL[sample.status]
        : CONDITION_LABEL[condition],
    condition,
  };
}

export interface LabelBox {
  /** Centre of the label. */
  x: number;
  top: number;
  name: string;
  value: string;
  condition: Condition;
  active: boolean;
}

/** Draw one fish label, kept inside an area of the given size. */
export function drawLabel(
  ctx: CanvasRenderingContext2D,
  label: LabelBox,
  area: { width: number; height: number },
): void {
  const { name, value, condition, active } = label;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = `600 12.5px ${FONT}`;
  const nameWidth = ctx.measureText(name).width;
  ctx.font = `700 12.5px ${FONT}`;
  const width = 26 + nameWidth + 8 + ctx.measureText(value).width + 11;
  const x = clamp(label.x - width / 2, 6, Math.max(6, area.width - width - 6));
  const y = clamp(label.top, 6, area.height - 30);
  ctx.beginPath();
  ctx.roundRect(x, y, width, 24, 12);
  ctx.fillStyle = active ? 'rgba(3,18,46,0.9)' : 'rgba(3,18,46,0.68)';
  ctx.fill();
  ctx.lineWidth = active ? 1.6 : 1;
  ctx.strokeStyle = active ? 'rgba(130,245,240,0.95)' : 'rgba(150,215,240,0.2)';
  ctx.stroke();
  drawConditionGlyph(ctx, condition, x + 14, y + 12, CONDITION_COLOR[condition]);
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(name, x + 25, y + 12.5);
  ctx.font = `700 12.5px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(value, x + 25 + nameWidth + 8, y + 12.5);
  ctx.restore();
}

export function drawCaption(ctx: CanvasRenderingContext2D, text: string, height: number): void {
  ctx.save();
  ctx.font = `600 13px ${FONT}`;
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width + 24;
  ctx.beginPath();
  ctx.roundRect(12, height - 40, width, 28, 14);
  ctx.fillStyle = 'rgba(3,18,46,0.82)';
  ctx.fill();
  ctx.fillStyle = '#d5ecfa';
  ctx.fillText(text, 24, height - 25.5);
  ctx.restore();
}

/** Each condition has its own shape, so colour is never the only cue. */
export function drawConditionGlyph(
  ctx: CanvasRenderingContext2D,
  condition: Condition,
  x: number,
  y: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (condition) {
    case 'steady':
      ctx.arc(0, 0, 4, 0, TAU);
      ctx.fill();
      break;
    case 'elevated':
      ctx.moveTo(0, -4.5);
      ctx.lineTo(5, 4);
      ctx.lineTo(-5, 4);
      ctx.closePath();
      ctx.fill();
      break;
    case 'high':
      ctx.rect(-4.5, -4.5, 9, 9);
      ctx.fill();
      break;
    case 'offline':
      ctx.moveTo(-3.5, -3.5);
      ctx.lineTo(3.5, 3.5);
      ctx.moveTo(3.5, -3.5);
      ctx.lineTo(-3.5, 3.5);
      ctx.stroke();
      break;
    case 'recovering':
      ctx.moveTo(0, 4);
      ctx.lineTo(0, -4);
      ctx.moveTo(-3.5, -0.8);
      ctx.lineTo(0, -4.3);
      ctx.lineTo(3.5, -0.8);
      ctx.stroke();
      break;
    default:
      ctx.arc(0, 0, 3.6, 0, TAU);
      ctx.stroke();
  }
  ctx.restore();
}
