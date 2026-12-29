import { SCENARIOS } from '../domain/demo';
import { useAppState, useStore } from './hooks';

export function DemoPanel() {
  const store = useStore();
  const { scenario } = useAppState();
  return (
    <section aria-labelledby="scenarios-title">
      <h2 id="scenarios-title">Scenarios</h2>
      <ul className="scenarios">
        {SCENARIOS.map((s) => (
          <li key={s.id}>
            <button aria-pressed={s.id === scenario} onClick={() => store.startScenario(s.id)}>
              <strong>{s.name}</strong>
              <span>{s.summary}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
