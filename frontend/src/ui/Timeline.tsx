import { useEffect, useRef, useState } from 'react';
import { CONDITION_COLOR } from '../aquarium/overlay';
import type { AquariumView } from '../aquarium/view';
import type { SessionData } from '../domain/session';
import { CONDITION_LABEL, type Condition } from '../domain/types';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph } from './icons';

/** Share of the lane height each condition fills, so severity reads without colour. */
const HEIGHT: Record<Condition, number> = {
  steady: 0.22,
  recovering: 0.4,
  elevated: 0.6,
  high: 0.8,
  offline: 1,
  waiting: 0,
  nodata: 1,
};
const MAX_NAMED_LANES = 8;
const MAX_BAR_PX = 14;

function drawLanes(canvas: HTMLCanvasElement, session: SessionData): void {
  const { clientWidth: w, clientHeight: h } = canvas;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  const end = session.durationMs;
  if (!ctx || !end) return;
  ctx.scale(dpr, dpr);

  const lane = h / session.series.length;
  const barMax = Math.min(MAX_BAR_PX, Math.max(2, lane - Math.min(4, lane * 0.3)));
  // With few targets the lanes are tall; keep the bars centred next to their names.
  const inset = Math.max(1, (lane - barMax) / 2);
  const block = (row: number, from: number, to: number, condition: Condition) => {
    const height = Math.max(1.5, barMax * HEIGHT[condition]);
    const x = (from / end) * w;
    const width = Math.max(1, ((to - from) / end) * w);
    const y = (row + 1) * lane - inset - height;
    if (condition === 'nodata') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.strokeStyle = 'rgba(169,193,217,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = x - height; k < x + width; k += 5) {
        ctx.moveTo(k, y + height);
        ctx.lineTo(k + height, y);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.globalAlpha = condition === 'steady' ? 0.5 : 1;
    ctx.fillStyle = CONDITION_COLOR[condition];
    ctx.fillRect(x, y, width, height);
    ctx.globalAlpha = 1;
  };

  session.series.forEach((series, row) => {
    const first = series.samples[0]?.t ?? end;
    if (first > series.gapMs) block(row, 0, first, 'nodata');
    // Merge equal neighbours: a long recording has far more samples than pixels.
    let from = first;
    let to = first;
    let current: Condition | null = null;
    const flush = () => {
      if (current && to > from) block(row, from, to, current);
    };
    for (let i = 0; i < series.samples.length; i++) {
      const start = series.samples[i]!.t;
      const covered = series.coverageEnd(i, end);
      const next = series.samples[i + 1]?.t ?? end;
      if (series.conditions[i] !== current || start !== to) {
        flush();
        current = series.conditions[i]!;
        from = start;
      }
      to = covered;
      if (covered < next) block(row, covered, next, 'nodata');
    }
    flush();
  });
}

function tickStep(durationMs: number): number {
  const steps = [5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600].map((s) => s * 1000);
  return steps.find((s) => durationMs / s <= 8) ?? 86_400_000;
}

export function Timeline({ engine }: { engine: AquariumView | null }) {
  const store = useStore();
  const { view } = useAppState();
  const { session, clock, origin } = view;
  useSlowTick(engine, 500);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const duration = session.durationMs;

  useEffect(() => {
    const element = canvas.current!;
    drawLanes(element, session);
    const observer = new ResizeObserver(() => drawLanes(element, session));
    observer.observe(element);
    return () => observer.disconnect();
  }, [session, session.revision, duration]);

  // The playhead moves every frame, so it bypasses React.
  useEffect(() => {
    if (!engine) return;
    const input = slider.current!;
    return engine.onFrame(() => {
      input.max = String(Math.max(1, session.durationMs));
      input.value = String(clock.position);
    });
  }, [engine, session, clock]);

  const step = tickStep(duration);
  const ticks = duration
    ? Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step)
    : [];

  return (
    <div className="timeline">
      {session.targets.length <= MAX_NAMED_LANES && (
        <ol className="lane-names" aria-hidden="true">
          {session.targets.map((t) => (
            <li key={t.id}>{t.name}</li>
          ))}
        </ol>
      )}
      <div className="lanes">
        <canvas ref={canvas} aria-hidden="true" />
        <input
          ref={slider}
          type="range"
          min={0}
          step="any"
          defaultValue={0}
          aria-label="Timeline position"
          aria-valuetext={`${formatClock(clock.position)} of ${formatClock(duration)}`}
          onInput={(e) => store.seek(Number(e.currentTarget.value))}
          onKeyDown={(e) => {
            const amount = e.shiftKey ? 10_000 : 1000;
            const delta = { ArrowLeft: -amount, ArrowRight: amount }[e.key];
            if (delta === undefined) return;
            e.preventDefault();
            store.seek(clock.position + delta);
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const x = Math.min(Math.max(e.clientX - box.left, 0), box.width);
            setHover({ x, t: (x / box.width) * duration });
          }}
          onPointerLeave={() => setHover(null)}
        />
        {hover && duration > 0 && <LaneTooltip session={session} {...hover} />}
        <div className="ticks" aria-hidden="true">
          {ticks.map((t) => (
            <span
              key={t}
              data-edge={t === 0 ? 'start' : t / duration > 0.96 ? 'end' : undefined}
              style={{ left: `${(t / duration) * 100}%` }}
            >
              {formatClock(t)}
            </span>
          ))}
        </div>
      </div>
      {duration === 0 && origin !== 'demo' && <p className="timeline-empty">No measurements yet</p>}
    </div>
  );
}

function LaneTooltip({ session, x, t }: { session: SessionData; x: number; t: number }) {
  const rows = session.series
    .map((s) => ({ target: s.target, state: s.stateAt(t, session.durationMs) }))
    .filter((r) => r.state.condition !== 'steady')
    .slice(0, 8);
  return (
    <div className="lane-tooltip" style={{ left: `clamp(100px, ${x}px, calc(100% - 100px))` }}>
      <strong>{formatClock(t)}</strong>
      {rows.length === 0 && <span>All targets steady</span>}
      {rows.map(({ target, state }) => (
        <span key={target.id}>
          <ConditionGlyph condition={state.condition} />
          {target.name}: {CONDITION_LABEL[state.condition].toLowerCase()}
        </span>
      ))}
    </div>
  );
}
