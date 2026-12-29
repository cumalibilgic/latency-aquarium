import type { AquariumView } from '../aquarium/view';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { Icon } from './icons';

/** The one line of information that stays in cinematic mode. */
export function CinemaBar({ engine }: { engine: AquariumView | null }) {
  const store = useStore();
  const { view } = useAppState();
  useSlowTick(engine, 500);
  const { session, clock } = view;
  const count = { failing: 0, slow: 0, silent: 0 };
  for (const series of session.series) {
    const { condition } = series.stateAt(clock.position, session.durationMs);
    if (condition === 'offline') count.failing += 1;
    else if (condition === 'elevated' || condition === 'high') count.slow += 1;
    else if (condition === 'nodata') count.silent += 1;
  }
  const trouble = [
    count.failing && `${count.failing} failing`,
    count.slow && `${count.slow} slow`,
    count.silent && `${count.silent} without data`,
  ].filter(Boolean);
  const total = session.targets.length;
  return (
    <div className="cinema-bar">
      <button onClick={() => store.togglePlay()} disabled={session.durationMs === 0} aria-label={clock.playing ? 'Pause' : 'Play'}>
        <Icon name={clock.playing ? 'pause' : 'play'} />
      </button>
      <span className="clock">{formatClock(clock.position)}</span>
      <span>
        {total} {total === 1 ? 'target' : 'targets'}, {trouble.length ? trouble.join(', ') : 'all steady'}
      </span>
      <button className="cinema-exit" onClick={() => store.setCinematic(false)} title="Exit cinematic mode (Escape)">
        <Icon name="close" /> Exit
      </button>
    </div>
  );
}
