import { useRef, useState, type FormEvent } from 'react';
import type { Target } from '../domain/types';
import { useAppState, useStore } from './hooks';
import { Icon } from './icons';
import { BackendOffline } from './Notice';

const INTERVALS = [1, 2, 5, 10, 30, 60];

export function LivePanel() {
  const store = useStore();
  const { backend, targets, targetsLoaded, runningId, busy } = useAppState();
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

  if (!targetsLoaded) {
    return (
      <section aria-labelledby="live-title">
        <h2 id="live-title">Your targets</h2>
        <p className="hint">Loading…</p>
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
        <ol className="steps">
          <li>Add a target below, such as your router or a server you run.</li>
          <li>Tick the ones to measure.</li>
          <li>Press Start. Nothing is contacted before that.</li>
        </ol>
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
      {targets.length > 0 && <Plan chosen={chosen} />}
      <AddTarget first={targets.length === 0} />
      <AboutMeasuring />
    </section>
  );
}

/** Says what the button above is about to do, before it does it. */
function Plan({ chosen }: { chosen: readonly Target[] }) {
  if (chosen.length === 0) return <p className="hint">Tick at least one target to start.</p>;
  const perMinute = Math.round(chosen.reduce((sum, t) => sum + 60_000 / t.intervalMs, 0));
  return (
    <p className="hint">
      Connects to {chosen.length === 1 ? chosen[0]!.name : `${chosen.length} ticked targets`}, up to {perMinute}{' '}
      {perMinute === 1 ? 'time' : 'times'} a minute, until you stop.
    </p>
  );
}

function AboutMeasuring() {
  return (
    <details className="about">
      <summary>What is measured and stored?</summary>
      <p>
        The time a TCP connection takes to open. It is closed right away and no data is sent. This is not a ping,
        and DNS lookup time is kept apart.
      </p>
      <p>
        Names, addresses and results are saved unencrypted on this computer, in the project folder. They are never
        uploaded. Delete sessions in History.
      </p>
      <p>Only measure systems you are allowed to connect to.</p>
    </details>
  );
}

function AddTarget({ first }: { first: boolean }) {
  const store = useStore();
  const form = useRef<HTMLFormElement>(null);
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

  // The page itself was just loaded from here, so this target surely answers.
  const fillExample = () => {
    const fields = form.current!.elements;
    const set = (name: string, value: string) => ((fields.namedItem(name) as HTMLInputElement).value = value);
    set('host', '127.0.0.1');
    set('name', 'This app');
    set('port', location.port || '80');
    set('interval', '1');
    form.current!.querySelector<HTMLButtonElement>('button:not([type])')!.focus();
  };

  return (
    <form className="add-target" ref={form} onSubmit={(e) => void submit(e)}>
      <h3>Add a target</h3>
      {first && (
        <p className="hint">
          Nothing at hand?{' '}
          <button type="button" className="link" onClick={fillExample}>
            Fill in this app as an example
          </button>
        </p>
      )}
      <label>
        Hostname or IP
        <input name="host" required maxLength={253} autoComplete="off" spellCheck={false} placeholder="router.local" />
      </label>
      <label>
        Name <span className="optional">(optional)</span>
        <input name="name" maxLength={60} autoComplete="off" placeholder="Living room router" />
      </label>
      <div className="pair">
        <label title="443 for HTTPS, 80 for HTTP, 22 for SSH, 5432 for PostgreSQL">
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
