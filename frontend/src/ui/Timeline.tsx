import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CONDITION_COLOR, drawConditionGlyph } from '../aquarium/overlay';
import type { AquariumView } from '../aquarium/view';
import type { SessionData } from '../domain/session';
import { CONDITION_LABEL, type Condition } from '../domain/types';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph } from './icons';

/** Share of the lane height each condition fills, so severity reads without colour. */
const HEIGHT: Record<Condition, number> = {
  steady: 0.22,
  recovering: 0.45,
  elevated: 0.7,
  high: 0.86,
  offline: 1,
  waiting: 0,
  nodata: 1,
};
const MAX_NAMED_LANES = 8;
const MAX_BAR_PX = 14;
/** Lanes at least this tall carry the name above the bar, as on a phone. */
const NAME_INSIDE_PX = 24;
/** Room a bar needs before its symbol is drawn on it. */
const SYMBOL_PX = 16;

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
  const named = lane >= NAME_INSIDE_PX && session.series.length <= MAX_NAMED_LANES;
  const barMax = named ? 11 : Math.min(MAX_BAR_PX, Math.max(2, lane - Math.min(4, lane * 0.3)));
  // With few targets the lanes are tall; keep the bars centred next to their names.
  const inset = named ? 2 : Math.max(1, (lane - barMax) / 2);
  const symbol = (x: number, y: number, height: number, condition: Condition, color: string) => {
    ctx.save();
    ctx.translate(x + SYMBOL_PX / 2, y + height / 2);
    ctx.scale(height / 16, height / 16);
    drawConditionGlyph(ctx, condition, 0, 0, color);
    ctx.restore();
  };
  const block = (row: number, from: number, to: number, condition: Condition) => {
    const height = Math.max(1.5, barMax * HEIGHT[condition]);
    const x = (from / end) * w;
    const width = Math.max(1, ((to - from) / end) * w);
    const y = (row + 1) * lane - inset - height;
    if (condition === 'nodata') {
      ctx.fillStyle = 'rgba(4,10,18,0.55)';
      ctx.fillRect(x, y, width, height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.strokeStyle = 'rgba(169,193,217,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = x - height; k < x + width; k += 5) {
        ctx.moveTo(k, y + height);
        ctx.lineTo(k + height, y);
      }
      ctx.stroke();
      ctx.restore();
      if (width >= SYMBOL_PX * 2 && height >= 6) {
        ctx.fillStyle = '#0b1722';
        ctx.fillRect(x, y, SYMBOL_PX, height);
        symbol(x, y, height, condition, CONDITION_COLOR.nodata);
      }
      return;
    }
    ctx.globalAlpha = condition === 'steady' ? 0.6 : 1;
    ctx.fillStyle = CONDITION_COLOR[condition];
    ctx.fillRect(x, y, width, height);
    ctx.globalAlpha = 1;
    // The same symbols as in the legend, the list and on the fish.
    if (condition === 'steady' || width < SYMBOL_PX || height < 6) return;
    symbol(x, y, height, condition, '#0a1420');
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
  useSlowTick(engine, 250);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const ticks = useRef<HTMLDivElement>(null);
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
      const share = session.durationMs ? clock.position / session.durationMs : 0;
      // A tenth of a percent is about a pixel; smaller steps are not worth a layout.
      const at = `${(share * 100).toFixed(1)}%`;
      const { style } = playhead.current!;
      if (style.getPropertyValue('--at') !== at) style.setProperty('--at', at);
      const text = formatClock(clock.position);
      const label = playhead.current!.lastElementChild!;
      if (label.textContent === text) return;
      label.textContent = text;
      // The time of the playhead replaces a tick it would half cover.
      const width = canvas.current!.clientWidth;
      const middleOfTime = Math.min(Math.max(share * width, 19), width - 19);
      for (const tick of ticks.current!.children as HTMLCollectionOf<HTMLElement>) {
        const { offsetLeft, offsetWidth, dataset } = tick;
        const shift = dataset.edge === 'start' ? 0 : dataset.edge === 'end' ? 1 : 0.5;
        const middle = offsetLeft + offsetWidth * (0.5 - shift);
        tick.style.visibility = Math.abs(middle - middleOfTime) < offsetWidth / 2 + 23 ? 'hidden' : '';
      }
    });
  }, [engine, session, clock]);

  const step = tickStep(duration);
  const marks = duration
    ? Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step)
    : [];

  return (
    <div className="timeline" style={{ '--lanes': session.targets.length || 1 } as CSSProperties}>
      {session.targets.length <= MAX_NAMED_LANES && (
        <ol className="lane-names" aria-hidden="true">
          {session.series.map((s) => (
            <li key={s.target.id}>
              {duration > 0 && <ConditionGlyph condition={s.stateAt(clock.position, duration).condition} />}
              <span>{s.target.name}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="lanes">
        <canvas ref={canvas} aria-hidden="true" />
        <div className="playhead" ref={playhead} aria-hidden="true" hidden={duration === 0}>
          <i />
          <b />
        </div>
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
        <div className="ticks" ref={ticks} aria-hidden="true">
          {marks.map((t) => (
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
