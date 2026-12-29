import { useAppState, useStore } from './hooks';
import { Icon } from './icons';

/** Always mounted, so screen readers announce text that appears in it. */
export function Notice() {
  const store = useStore();
  const { notice } = useAppState();
  return (
    <div role="status" className="notice-region">
      {notice && (
        <div className="notice" data-kind={notice.kind}>
          <p>{notice.text}</p>
          <button onClick={() => store.notify(null)} aria-label="Dismiss message">
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  );
}

export function BackendOffline() {
  const store = useStore();
  return (
    <div className="offline">
      <p>
        The local service is not running. Start it from the project folder, then connect again. Demo
        works without it.
      </p>
      <code>.\scripts\start.ps1</code>
      <button className="secondary" onClick={() => store.connect()}>
        Connect again
      </button>
    </div>
  );
}
