import type { AquariumView } from '../aquarium/view';
import { SPEEDS } from '../domain/playback';
import type { Condition } from '../domain/types';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { Guide } from './Guide';
import { ConditionGlyph, Icon } from './icons';
import { Timeline } from './Timeline';

const LEGEND: [Condition, string][] = [
  ['steady', 'Steady'],
  ['elevated', 'Slower'],
  ['high', 'Very slow'],
  ['offline', 'Failing'],
  ['recovering', 'Recovering'],
  ['nodata', 'No data'],
];

export function Transport({ engine }: { engine: AquariumView | null }) {
  const store = useStore();
  const { view, guide } = useAppState();
  useSlowTick(engine, 250);
  const { clock, session } = view;
  const issues = store.issues();
  const next = store.adjacentIssue(1);
  const guided = guide === 'intro' && view.origin === 'demo' && issues.length > 0;
  const following = clock.followingLive;
  const empty = session.durationMs === 0;

  return (
    <section className="transport" aria-label="Playback">
      <div className="transport-row">
        <button className="play" disabled={empty} onClick={() => store.togglePlay()}>
          <Icon name={clock.playing ? 'pause' : 'play'} />
          <span>{clock.playing ? 'Pause' : clock.live || (clock.position > 0 && !clock.atEnd) ? 'Resume' : 'Play'}</span>
        </button>
        {!clock.live && (
          <button className="icon-button" disabled={empty} onClick={() => store.reset()} aria-label="Reset to start" title="Reset to start">
            <Icon name="reset" />
          </button>
        )}
        <output className="clock" aria-label="Position">
          {formatClock(clock.position)} <span>/ {formatClock(session.durationMs)}</span>
        </output>
        <div className="speeds" role="group" aria-label="Playback speed">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              aria-pressed={clock.speed === speed}
              disabled={following}
              onClick={() => store.setSpeed(speed)}
            >
              {speed}x
            </button>
          ))}
        </div>
        <div className="issue-nav" role="group" aria-label="Problems">
          <button className="icon-button" disabled={!issues.length} onClick={() => store.seekIssue(-1)} aria-label="Previous problem" title="Previous problem (P)">
            <Icon name="prev" />
          </button>
          <span>
            {empty
              ? 'No data yet'
              : issues.length === 0
              ? 'No problems'
              : `${issues.length} ${issues.length === 1 ? 'problem' : 'problems'}`}
          </span>
          <button
            className="secondary next-problem"
            data-guided={guided}
            disabled={!next}
            onClick={() => store.seekIssue(1)}
            title="Next problem (N)"
          >
            Next problem {next && <span>{formatClock(next.from)}</span>}
            <Icon name="next" />
          </button>
          <Guide />
        </div>
        {clock.live && (
          <button className="go-live" aria-pressed={following} onClick={() => store.goLive()}>
            {following ? 'Live' : 'Return to live'}
          </button>
        )}
      </div>
      <Timeline engine={engine} />
      <ul className="legend" aria-label="Timeline legend">
        {LEGEND.map(([condition, label]) => (
          <li key={condition}>
            <ConditionGlyph condition={condition} />
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
