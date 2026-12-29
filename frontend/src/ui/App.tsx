import { useEffect, useState } from 'react';
import type { AquariumEngine } from '../aquarium/engine';
import { AppStore } from '../state/store';
import { AquariumCanvas } from './AquariumCanvas';
import { DemoPanel } from './DemoPanel';
import { StoreContext, useAppState, useStore } from './hooks';
import { TargetPanel } from './TargetPanel';
import { Transport } from './Transport';

export function App() {
  const [store] = useState(() => new AppStore());
  return (
    <StoreContext value={store}>
      <Shell />
    </StoreContext>
  );
}

function Shell() {
  const store = useStore();
  const { selectedId, reducedMotion } = useAppState();
  const [engine, setEngine] = useState<AquariumEngine | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') store.select(null);
      // Space on a focused control must keep its normal meaning.
      if (event.key === ' ' && !target.closest('button, input, select, a, dialog')) {
        event.preventDefault();
        store.togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  return (
    <div className="app" data-reduced-motion={reducedMotion}>
      <Header />
      <main>
        <div className="stage">
          <AquariumCanvas engine={engine} onEngine={setEngine} />
          <Transport engine={engine} />
        </div>
        <aside aria-label="Details">
          {!selectedId && <DemoPanel />}
          <TargetPanel engine={engine} />
        </aside>
      </main>
    </div>
  );
}

function Header() {
  const store = useStore();
  const { reducedMotion } = useAppState();
  return (
    <header>
      <h1>
        <img src="/favicon.svg" alt="" width="30" height="30" />
        Latency Aquarium
      </h1>
      <div className="header-tools">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={reducedMotion}
            onChange={(e) => store.setReducedMotion(e.target.checked)}
          />
          Reduce motion
        </label>
      </div>
    </header>
  );
}
