import { useEffect, useState } from 'react';
import type { AquariumEngine } from '../aquarium/engine';
import { AppStore, type Mode } from '../state/store';
import { AquariumCanvas } from './AquariumCanvas';
import { DemoPanel } from './DemoPanel';
import { HistoryPanel } from './HistoryPanel';
import { StoreContext, useAppState, useStore } from './hooks';
import { LivePanel } from './LivePanel';
import { Notice } from './Notice';
import { ProblemList } from './ProblemList';
import { ShareMenu } from './ShareMenu';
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
  const { mode, view, selectedId, reducedMotion } = useAppState();
  const [engine, setEngine] = useState<AquariumEngine | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') store.select(null);
      const typing = target.closest('input:not([type=range]), select, dialog');
      if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === 'n') store.seekIssue(1);
        if (event.key === 'p') store.seekIssue(-1);
      }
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
      <Header engine={engine} />
      <main>
        <div className="stage">
          <AquariumCanvas engine={engine} onEngine={setEngine} />
          <Transport engine={engine} />
        </div>
        <aside aria-label="Details">
          <Notice />
          {!selectedId && mode === 'demo' && <DemoPanel />}
          {!selectedId && mode === 'live' && <LivePanel />}
          {!selectedId && mode === 'history' && <HistoryPanel />}
          {(selectedId || view.session.durationMs > 0) && <TargetPanel engine={engine} />}
          {!selectedId && <ProblemList engine={engine} />}
        </aside>
      </main>
    </div>
  );
}

const MODES: [Mode, string][] = [
  ['demo', 'Demo'],
  ['live', 'Live'],
  ['history', 'History'],
];

function Header({ engine }: { engine: AquariumEngine | null }) {
  const store = useStore();
  const { mode, reducedMotion, motionFromSystem, runningId } = useAppState();
  return (
    <header>
      <h1>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" />
        Latency Aquarium
      </h1>
      <nav className="modes" aria-label="Mode">
        {MODES.map(([id, label]) => (
          <button key={id} aria-pressed={mode === id} onClick={() => store.setMode(id)}>
            {label}
            {id === 'live' && runningId && <span className="recording" title="Measuring now" />}
          </button>
        ))}
      </nav>
      <div className="header-tools">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={reducedMotion}
            onChange={(e) => store.setReducedMotion(e.target.checked)}
          />
          Reduce motion{reducedMotion && motionFromSystem && ' (system setting)'}
        </label>
        <ShareMenu engine={engine} />
      </div>
    </header>
  );
}
