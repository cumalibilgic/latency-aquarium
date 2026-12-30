import { useEffect, useRef } from 'react';
import type { Issue, IssueKind } from '../domain/session';
import { formatClock, useAppState, useStore } from './hooks';

const FOUND: Record<IssueKind, [string, string]> = {
  latency: ['slows down', 'Its fish tires and sinks.'],
  failure: ['stops connecting', 'Its fish turns grey and sinks.'],
  gap: ['stops reporting', 'Its fish becomes an outline: no data, and no guess.'],
};

/**
 * Two short steps for a first visit, next to the button they are about. It
 * never takes the focus or covers the tank, and closing it is remembered.
 */
export function Guide() {
  const store = useStore();
  const { guide, view } = useAppState();
  const card = useRef<HTMLElement>(null);
  const visible = guide !== null && view.origin === 'demo' && store.issues().length > 0;
  const found = visible && guide !== 'intro' ? guide : null;

  // The button that was pressed disappears with the first step.
  const keepFocus = useRef(false);
  useEffect(() => {
    if (found && keepFocus.current) card.current?.querySelector('button')?.focus({ preventScroll: true });
    keepFocus.current = false;
  }, [found]);
  if (!visible) return null;

  const close = () => {
    store.endGuide();
    document.querySelector<HTMLElement>('.next-problem')?.focus({ preventScroll: true });
  };
  return (
    <section className="guide" aria-label="Introduction" ref={card}>
      <div aria-live="polite">{found ? <Found issue={found} /> : <Intro />}</div>
      <div className="guide-actions">
        {found ? (
          <button className="primary" onClick={close}>
            Got it
          </button>
        ) : (
          <>
            <button
              className="primary"
              onClick={() => {
                keepFocus.current = true;
                store.openIssue(store.issues()[0]!);
              }}
            >
              Show me a problem
            </button>
            <button className="quiet" onClick={close}>
              Not now
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Intro() {
  return (
    <>
      <h2>Each fish is a service</h2>
      <p>
        Fast connections keep it swimming. Slow ones make it tire and sink, failing ones turn it grey. The
        timeline remembers every moment.
      </p>
    </>
  );
}

function Found({ issue }: { issue: Issue }) {
  const { session } = useAppState().view;
  const [verb, effect] = FOUND[issue.kind];
  return (
    <>
      <h2>
        {formatClock(issue.from)}: {session.seriesFor(issue.targetId)?.target.name} {verb}
      </h2>
      <p>
        {effect} Drag the timeline to look again, or press <b>Next problem</b> to move on.
      </p>
    </>
  );
}
