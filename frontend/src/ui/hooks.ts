import { createContext, useContext, useEffect, useReducer, useSyncExternalStore } from 'react';
import type { AquariumEngine } from '../aquarium/engine';
import type { AppState, AppStore } from '../state/store';

export const StoreContext = createContext<AppStore | null>(null);

export function useStore(): AppStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreContext is missing');
  return store;
}

export function useAppState(): AppState {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** Re-render a few times per second while the clock runs; never per frame. */
export function useSlowTick(engine: AquariumEngine | null, everyMs = 200): void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!engine) return;
    let last = 0;
    return engine.onFrame(() => {
      const now = performance.now();
      if (now - last < everyMs) return;
      last = now;
      tick();
    });
  }, [engine, everyMs]);
}

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
