import { useState, type FormEvent } from 'react';
import { useAppState, useStore } from './hooks';
import { Icon } from './icons';
import { BackendOffline } from './Notice';

const INTERVALS = [1, 2, 5, 10, 30, 60];

export function LivePanel() {
  const store = useStore();
  const { backend, targets, runningId, busy } = useAppState();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());

  if (backend === 'offline') {
    return (
      <section aria-labelledby="live-title">
        <h2 id="live-title">Live monitoring</h2>
        <BackendOffline />
      </section>
    );
  }
  if (runningId) {
    return (
      <section aria-labelledby="live-title">
        <h2 id="live-title">Measuring now</h2>
        <p className="hint">Stop to add or remove targets. The session is saved as you go.</p>
        <button className="secondary wide" disabled={busy} onClick={() => void store.stopMonitoring()}>
          Stop measuring
        </button>
      </section>
    );
  }

  const chosen = targets.filter((t) => !skipped.has(t.id));
  const toggle = (id: string) => {
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    setSkipped(next);
  };
  return (
    <section aria-labelledby="live-title">
      <h2 id="live-title">Your targets</h2>
      {targets.length === 0 ? (
        <p className="hint">Only targets you add here are measured, and only after you press Start.</p>
      ) : (
        <ul className="configured">
          {targets.map((t) => (
            <li key={t.id}>
              <label>
                <input type="checkbox" checked={!skipped.has(t.id)} onChange={() => toggle(t.id)} />
                <span>
                  <strong>{t.name}</strong>
                  <span>
                    {t.host}:{t.port}, every {t.intervalMs / 1000} s
                  </span>
                </span>
              </label>
              <button
                className="icon-button"
                disabled={busy}
                onClick={() => void store.removeTarget(t.id)}
                aria-label={`Remove ${t.name}`}
                title="Remove"
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {targets.length > 0 && (
        <button
          className="primary wide"
          disabled={busy || chosen.length === 0}
          onClick={() => void store.startMonitoring(chosen.map((t) => t.id))}
        >
          {chosen.length === targets.length
            ? 'Start measuring'
            : `Start measuring ${chosen.length} of ${targets.length}`}
        </button>
      )}
      <AddTarget />
    </section>
  );
}

function AddTarget() {
  const store = useStore();
  const { busy } = useAppState();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const host = String(data.get('host')).trim();
    const added = await store.addTarget({
      name: String(data.get('name')).trim() || host.slice(0, 60),
      host,
      port: Number(data.get('port')),
      intervalMs: Number(data.get('interval')) * 1000,
    });
    if (!added) return;
    form.reset();
    form.querySelector('input')?.focus();
  };

  return (
    <form className="add-target" onSubmit={(e) => void submit(e)}>
      <h3>Add a target</h3>
      <label>
        Hostname or IP
        <input name="host" required maxLength={253} autoComplete="off" spellCheck={false} placeholder="router.local" />
      </label>
      <label>
        Name <span className="optional">(optional)</span>
        <input name="name" maxLength={60} autoComplete="off" placeholder="Living room router" />
      </label>
      <div className="pair">
        <label>
          TCP port
          <input name="port" type="number" required min={1} max={65535} step={1} defaultValue={443} />
        </label>
        <label>
          Measure every
          <select name="interval" defaultValue={5}>
            {INTERVALS.map((s) => (
              <option key={s} value={s}>
                {s} s
              </option>
            ))}
          </select>
        </label>
      </div>
      <button className="secondary wide" disabled={busy}>
        Add target
      </button>
    </form>
  );
}
