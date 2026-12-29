import type { AquariumEngine } from '../aquarium/engine';
import type { IssueKind } from '../domain/session';
import type { Condition } from '../domain/types';
import { formatClock, useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph } from './icons';

const KIND: Record<IssueKind, { condition: Condition; label: string }> = {
  failure: { condition: 'offline', label: 'Failing' },
  latency: { condition: 'elevated', label: 'Slow' },
  gap: { condition: 'nodata', label: 'No data' },
};
const MAX_ROWS = 100;

/** The marks on the timeline as text; choosing one plays from there. */
export function ProblemList({ engine }: { engine: AquariumEngine | null }) {
  const store = useStore();
  const { session, clock } = useAppState().view;
  useSlowTick(engine, 500);
  const issues = store.issues();
  if (issues.length === 0) return null;
  const name = (id: string) => session.seriesFor(id)!.target.name;
  return (
    <section aria-labelledby="problems-title">
      <h2 id="problems-title">Problems</h2>
      <ol className="problems">
        {issues.slice(0, MAX_ROWS).map((issue) => {
          const { condition, label } = KIND[issue.kind];
          const current = clock.position >= issue.from && clock.position < issue.to;
          return (
            <li key={`${issue.targetId}-${issue.kind}-${issue.from}`}>
              <button aria-current={current || undefined} onClick={() => store.seek(issue.from)}>
                <ConditionGlyph condition={condition} />
                <span>
                  {name(issue.targetId)}, {label.toLowerCase()}
                </span>
                <span className="problem-time">
                  {formatClock(issue.from)} to {formatClock(issue.to)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {issues.length > MAX_ROWS && (
        <p className="hint">Showing the first {MAX_ROWS} of {issues.length}.</p>
      )}
    </section>
  );
}
