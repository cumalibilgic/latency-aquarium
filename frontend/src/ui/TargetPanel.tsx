import { useMemo, useState } from 'react';
import { formatMs } from '../aquarium/overlay';
import type { AquariumView } from '../aquarium/view';
import type { TargetSeries } from '../domain/health';
import { statsUntil } from '../domain/session';
import { CONDITION_LABEL, STATUS_LABEL } from '../domain/types';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph, Icon } from './icons';

const SPARK_SAMPLES = 60;
const RECENT_SAMPLES = 8;

export function TargetPanel({ engine }: { engine: AquariumView | null }) {
  const { view, selectedId } = useAppState();
  useSlowTick(engine);
  const selected = selectedId ? view.session.seriesFor(selectedId) : undefined;
  return selected ? <TargetDetails series={selected} /> : <TargetList />;
}

const percent = (share: number) => `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`;

function TargetList() {
  const store = useStore();
  const { session, clock } = useAppState().view;
  return (
    <section className="targets" aria-labelledby="targets-title">
      <h2 id="targets-title">
        In the tank <TankSummary />
      </h2>
      <ul>
        {session.series.map((series) => {
          const { condition, sample } = series.stateAt(clock.position, session.durationMs);
          const { meanMs, failureRate } = series.summaryAt(series.indexAt(clock.position));
          return (
            <li key={series.target.id}>
              <button onClick={() => store.select(series.target.id)} data-condition={condition}>
                <ConditionGlyph condition={condition} />
                <span className="target-name">{series.target.name}</span>
                <span className="target-value">
                  {condition !== 'nodata' && sample?.connectMs != null ? formatMs(sample.connectMs) : ''}
                </span>
                <span className="target-condition">
                  {condition === 'offline' && sample
                    ? STATUS_LABEL[sample.status]
                    : CONDITION_LABEL[condition]}
                </span>
                {failureRate !== null && (
                  <span className="target-summary">
                    {meanMs !== null && `avg ${formatMs(meanMs)}`}
                    {failureRate > 0 && `${meanMs !== null ? ', ' : ''}${percent(failureRate)} failed`}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One glance before the details: how many targets need attention right now. */
function TankSummary() {
  const { session, clock } = useAppState().view;
  if (session.durationMs === 0) return null;
  const conditions = session.series.map((s) => s.stateAt(clock.position, session.durationMs).condition);
  const trouble = conditions.filter((c) => c === 'offline' || c === 'high' || c === 'elevated').length;
  const silent = conditions.filter((c) => c === 'nodata').length;
  const parts = [trouble && `${trouble} in trouble`, silent && `${silent} without data`].filter(Boolean);
  return <span className="count">{parts.join(', ') || (conditions.includes('waiting') ? '' : 'All well')}</span>;
}

function TargetDetails({ series }: { series: TargetSeries }) {
  const store = useStore();
  const { session, clock } = useAppState().view;
  const { target } = series;
  const position = clock.position;
  const state = series.stateAt(position, session.durationMs);
  const last = series.indexAt(position);
  // Sorting a long recording is only worth repeating when an attempt was added.
  const stats = useMemo(() => statsUntil(series, last), [series, last]);
  const recent = series.samples.slice(Math.max(0, last + 1 - RECENT_SAMPLES), last + 1).reverse();
  const ms = (value: number | null) => (value === null ? '–' : formatMs(value));

  return (
    <section className="details" aria-labelledby="details-title">
      <button className="back" onClick={() => store.select(null)}>
        <Icon name="back" /> All targets
      </button>
      <h2 id="details-title">{target.name}</h2>
      <p className="address">
        {target.host}:{target.port}
      </p>
      <p className="condition">
        <ConditionGlyph condition={state.condition} />
        {CONDITION_LABEL[state.condition]}
        {state.condition === 'offline' && state.sample && ` (${STATUS_LABEL[state.sample.status].toLowerCase()})`}
      </p>
      <p className="headline-value">
        {state.condition === 'nodata' ? '–' : ms(state.sample?.connectMs ?? null)}
        <span>TCP connect time</span>
      </p>
      <Sparkline series={series} last={last} />
      <dl>
        <div>
          <dt>Average</dt>
          <dd>{ms(series.summaryAt(last).meanMs)}</dd>
        </div>
        <div>
          <dt>Usual</dt>
          <dd>{ms(state.baseline)}</dd>
        </div>
        <div>
          <dt>Median</dt>
          <dd>{ms(stats.medianMs)}</dd>
        </div>
        <div>
          <dt>95th percentile</dt>
          <dd>{ms(stats.p95Ms)}</dd>
        </div>
        <div className="wide-cell">
          <dt>Failed attempts</dt>
          <dd>
            {stats.failures} of {stats.attempts}
            {stats.failureRate !== null && ` (${percent(stats.failureRate)})`}
          </dd>
        </div>
      </dl>
      <h3>Latest attempts</h3>
      <table>
        <thead className="visually-hidden">
          <tr>
            <th>Time</th>
            <th>Result</th>
            <th>Connect time</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((sample) => (
            <tr key={sample.t}>
              <td>{formatClock(sample.t)}</td>
              <td>{STATUS_LABEL[sample.status]}</td>
              <td>{ms(sample.connectMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const W = 280;
const H = 72;

/** Last connect times. Failures break the line and get a cross on the baseline. */
function Sparkline({ series, last }: { series: TargetSeries; last: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const samples = series.samples.slice(Math.max(0, last + 1 - SPARK_SAMPLES), last + 1);
  if (samples.length < 2) return <p className="spark-empty">Collecting results…</p>;

  const start = samples[0]!.t;
  const span = samples.at(-1)!.t - start;
  const max = Math.max(1, ...samples.map((s) => s.connectMs ?? 0)) * 1.12;
  const x = (t: number) => 5 + ((t - start) / span) * (W - 10);
  const y = (v: number) => H - 9 - (v / max) * (H - 16);
  let path = '';
  let penDown = false;
  samples.forEach((s, i) => {
    const gap = i > 0 && s.t - samples[i - 1]!.t > series.gapMs;
    if (s.connectMs === null) penDown = false;
    else {
      path += `${penDown && !gap ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.connectMs).toFixed(1)}`;
      penDown = true;
    }
  });
  const focus = hover === null ? undefined : samples[Math.min(hover, samples.length - 1)];
  const label = focus ?? samples.at(-1)!;

  return (
    <figure className="spark">
      <figcaption>
        <span>Last {samples.length} attempts</span>
        <span>
          {formatClock(label.t)}, {label.connectMs === null ? STATUS_LABEL[label.status] : formatMs(label.connectMs)}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const t = start + (((e.clientX - box.left) / box.width) * W - 5) * (span / (W - 10));
          let best = 0;
          samples.forEach((s, i) => {
            if (Math.abs(s.t - t) < Math.abs(samples[best]!.t - t)) best = i;
          });
          setHover(best);
        }}
      >
        <line className="axis" x1="5" x2={W - 5} y1={H - 9} y2={H - 9} />
        <path className="line" d={path} />
        {samples
          .filter((s) => s.connectMs === null)
          .map((s) => (
            <path key={s.t} className="fail" d={`M${x(s.t) - 2.500} ${H - 11.500}l5 5m0-5l-5 5`} />
          ))}
        {focus && <line className="crosshair" x1={x(focus.t)} x2={x(focus.t)} y1="0" y2={H - 9} />}
        {label.connectMs !== null && <circle className="dot" cx={x(label.t)} cy={y(label.connectMs)} r="4" />}
      </svg>
    </figure>
  );
}
