import type { SessionSummary } from '../api/client';
import { formatClock, useAppState, useStore } from './hooks';
import { Icon } from './icons';
import { BackendOffline } from './Notice';
import { OpenSessionFile } from './ShareMenu';

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

export function HistoryPanel() {
  const { backend, sessions, runningId } = useAppState();
  const finished = sessions?.filter((s) => s.id !== runningId);
  return (
    <section aria-labelledby="history-title">
      <h2 id="history-title">Recorded sessions</h2>
      {backend === 'offline' ? (
        <BackendOffline />
      ) : !finished ? (
        <p className="hint">Loading…</p>
      ) : finished.length === 0 ? (
        <p className="hint">Nothing recorded yet. Sessions appear here after you measure in Live.</p>
      ) : (
        <ul className="sessions">
          {finished.map((s) => (
            <SessionRow key={s.id} session={s} />
          ))}
        </ul>
      )}
      <OpenSessionFile />
    </section>
  );
}

function SessionRow({ session }: { session: SessionSummary }) {
  const store = useStore();
  const { view, busy } = useAppState();
  const when = dateFormat.format(session.startedAt);
  const duration = formatClock((session.endedAt ?? session.startedAt) - session.startedAt);
  const failures = session.failureCount;
  return (
    <li>
      <button
        className="session"
        disabled={busy}
        aria-pressed={view.session.meta.id === session.id}
        onClick={() => void store.openSession(session.id)}
      >
        <strong>{when}</strong>
        <span className="session-targets">{session.targetNames.join(', ')}</span>
        <span>
          {duration} long, {failures === 0 ? 'no failures' : `${failures} of ${session.sampleCount} attempts failed`}
        </span>
      </button>
      <button
        className="icon-button"
        disabled={busy}
        aria-label={`Delete session from ${when}`}
        title="Delete"
        onClick={() => {
          if (window.confirm(`Delete the session from ${when}? This cannot be undone.`)) {
            void store.deleteSession(session.id);
          }
        }}
      >
        <Icon name="trash" />
      </button>
    </li>
  );
}
