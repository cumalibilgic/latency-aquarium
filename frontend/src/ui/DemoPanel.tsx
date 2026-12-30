import { SCENARIOS } from '../domain/demo';
import { useAppState, useStore } from './hooks';
import { Icon } from './icons';

export function DemoPanel() {
  const store = useStore();
  const { scenario } = useAppState();
  return (
    <section aria-labelledby="scenarios-title">
      <h2 id="scenarios-title">Scenarios</h2>
      <ul className="scenarios">
        {SCENARIOS.map((s) => (
          <li key={s.id}>
            <button aria-pressed={s.id === scenario} title={s.summary} onClick={() => store.startScenario(s.id)}>
              {s.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">{SCENARIOS.find((s) => s.id === scenario)!.summary}</p>
    </section>
  );
}

/** The way from the demo to real measurements, and back to the introduction. */
export function DemoNext() {
  const store = useStore();
  return (
    <section className="demo-next" aria-labelledby="own-title">
      <h2 id="own-title">Your own network</h2>
      <p className="hint">Give your router, server or website a fish. Nothing is measured until you press start.</p>
      <div>
        <button className="secondary" onClick={() => store.setMode('live')}>
          Set up live monitoring <Icon name="forward" />
        </button>
        <button className="quiet" onClick={() => store.startGuide()}>
          Introduction
        </button>
      </div>
    </section>
  );
}
