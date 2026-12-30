import { ONLINE_DEMO, REPOSITORY_URL } from '../onlineDemo';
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
  if (ONLINE_DEMO) {
    return (
      <div className="offline">
        <p>
          This is the online demo. Measuring and recording need the app on your own computer, where
          your data stays.
        </p>
        <ol className="steps">
          <li>Install Python and Node.js, then download the project.</li>
          <li>Run the setup script once, then the start script.</li>
          <li>Open Live there and add your targets.</li>
        </ol>
        <a className="primary" href={`${REPOSITORY_URL}#quick-start-on-windows`}>
          Get the app on GitHub
        </a>
      </div>
    );
  }
  return (
    <div className="offline">
      <p>
        The local service is not running. Start it from the project folder, then connect again. Demo
        works without it.
      </p>
      <code>powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1</code>
      <button className="secondary" onClick={() => store.connect()}>
        Connect again
      </button>
    </div>
  );
}
