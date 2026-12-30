import { useEffect, useRef, useState } from 'react';
import type { AquariumView } from '../aquarium/view';
import { AppStore, type Mode } from '../state/store';
import { CinemaBar } from './CinemaBar';
import { DemoNext, DemoPanel } from './DemoPanel';
import { HistoryPanel } from './HistoryPanel';
import { StoreContext, useAppState, useStore } from './hooks';
import { LivePanel } from './LivePanel';
import { Notice } from './Notice';
import { ProblemList } from './ProblemList';
import { ShareMenu } from './ShareMenu';
import { Tank } from './Tank';
import { TargetPanel } from './TargetPanel';
import { Transport } from './Transport';
import { ViewMenu } from './ViewMenu';

export function App() {
  const [store] = useState(() => new AppStore());
  return (
    <StoreContext value={store}>
      <Shell />
    </StoreContext>
  );
}

function Shell() {
  const { mode, view, selectedId, reducedMotion, renderer, cinematic } = useAppState();
  const [engine, setEngine] = useState<AquariumView | null>(null);
  useShortcuts(engine);
  useCinema();

  // Hidden, not removed: a running clip and open forms survive cinematic mode.
  return (
    <div className="app" data-reduced-motion={reducedMotion} data-renderer={renderer} data-cinematic={cinematic}>
      <Header engine={engine} hidden={cinematic} />
      <main>
        <Tank engine={engine} onEngine={setEngine} />
        {cinematic ? <CinemaBar engine={engine} /> : <Transport engine={engine} />}
      </main>
      <aside aria-label="Details" hidden={cinematic}>
        <Notice />
        {!selectedId && mode === 'demo' && <DemoPanel />}
        {!selectedId && mode === 'live' && <LivePanel />}
        {!selectedId && mode === 'history' && <HistoryPanel />}
        {(selectedId || view.session.durationMs > 0) && <TargetPanel engine={engine} />}
        {!selectedId && <ProblemList engine={engine} />}
        {!selectedId && mode === 'demo' && <DemoNext />}
      </aside>
    </div>
  );
}

function useShortcuts(engine: AquariumView | null): void {
  const store = useStore();
  useEffect(() => {
    const scene = engine?.kind === '3d' ? engine : null;
    const actions: Record<string, () => void> = {
      n: () => store.seekIssue(1),
      p: () => store.seekIssue(-1),
      c: () => store.setCinematic(!store.getState().cinematic),
      f: () => scene && store.setFollowing(!store.getState().following),
      '+': () => scene?.zoom(0.8),
      '=': () => scene?.zoom(0.8),
      '-': () => scene?.zoom(1.25),
      '0': () => {
        store.setFollowing(false);
        scene?.resetCamera();
      },
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') {
        const { cinematic, selectedId, guide } = store.getState();
        if (cinematic) store.setCinematic(false);
        else if (selectedId === null && guide !== null) store.endGuide();
        else store.select(null);
      }
      const typing = target.closest('input:not([type=range]), select, dialog');
      if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) actions[event.key.toLowerCase()]?.();
      // Space on a focused control must keep its normal meaning.
      if (event.key === ' ' && !target.closest('button, input, select, a, dialog')) {
        event.preventDefault();
        store.togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, engine]);
}

/**
 * Cinematic mode uses the whole screen where the browser allows it, and the
 * whole window otherwise. Leaving one always leaves the other.
 */
function useCinema(): void {
  const store = useStore();
  const { cinematic } = useAppState();
  const entered = useRef(false);
  useEffect(() => {
    if (cinematic && document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(
        () => (entered.current = true),
        () => undefined,
      );
    }
    if (!cinematic && entered.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    if (!cinematic) entered.current = false;
  }, [cinematic]);
  useEffect(() => {
    // Escape in full screen reaches the browser, not the page.
    const onChange = () => {
      if (!document.fullscreenElement && entered.current) store.setCinematic(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [store]);
}

const MODES: [Mode, string][] = [
  ['demo', 'Demo'],
  ['live', 'Live'],
  ['history', 'History'],
];

function Header({ engine, hidden }: { engine: AquariumView | null; hidden: boolean }) {
  const store = useStore();
  const { mode, runningId } = useAppState();
  return (
    <header hidden={hidden}>
      <h1>
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" />
        <span>
          Latency <b>Aquarium</b>
        </span>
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
        <ViewMenu />
        <ShareMenu engine={engine} />
      </div>
    </header>
  );
}
