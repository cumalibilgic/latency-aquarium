import { createDemoSession, type ScenarioId } from '../domain/demo';
import { PlaybackClock, type Speed } from '../domain/playback';
import { findIssues, type Issue, type SessionData } from '../domain/session';

export type Mode = 'demo' | 'live' | 'history';

/** What is currently in the tank, and how it got there. */
export interface View {
  origin: 'demo' | 'live' | 'recorded' | 'imported';
  session: SessionData;
  clock: PlaybackClock;
}

export interface AppState {
  mode: Mode;
  scenario: ScenarioId;
  view: View;
  selectedId: string | null;
  reducedMotion: boolean;
  /** Short message for the status region; errors stay until dismissed. */
  notice: { kind: 'info' | 'error'; text: string } | null;
}

function demoView(id: ScenarioId): View {
  const session = createDemoSession(id);
  const clock = new PlaybackClock(session.durationMs, { loop: true });
  clock.play();
  return { origin: 'demo', session, clock };
}

const MOTION_KEY = 'latency-aquarium:reduced-motion';

function initialReducedMotion(): boolean {
  const saved = localStorage.getItem(MOTION_KEY);
  return saved === null
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : saved === 'true';
}

/**
 * Application state outside React. Components subscribe through
 * useSyncExternalStore; the canvas engine reads sessions and clocks directly.
 */
export class AppStore {
  private state: AppState;
  private readonly listeners = new Set<() => void>();
  private issueCache: { session: SessionData; revision: number; issues: Issue[] } | null = null;

  constructor() {
    this.state = {
      mode: 'demo',
      scenario: 'spike',
      view: demoView('spike'),
      selectedId: null,
      reducedMotion: initialReducedMotion(),
      notice: null,
    };
  }

  readonly getState = (): AppState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  protected set(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  protected show(view: View, patch: Partial<AppState> = {}): void {
    const keep = view.session.seriesFor(this.state.selectedId ?? '') !== undefined;
    this.set({ view, selectedId: keep ? this.state.selectedId : null, ...patch });
  }

  setMode(mode: Mode): void {
    if (mode === this.state.mode) return;
    if (mode === 'demo') this.show(demoView(this.state.scenario), { mode });
    else this.set({ mode });
  }

  startScenario(scenario: ScenarioId): void {
    this.show(demoView(scenario), { mode: 'demo', scenario });
  }

  select(selectedId: string | null): void {
    this.set({ selectedId });
  }

  setReducedMotion(reducedMotion: boolean): void {
    localStorage.setItem(MOTION_KEY, String(reducedMotion));
    this.set({ reducedMotion });
  }

  notify(notice: AppState['notice']): void {
    this.set({ notice });
  }

  // Transport. The clock is mutable, so publish a new state object after each change.

  togglePlay(): void {
    const { clock } = this.state.view;
    if (clock.playing) clock.pause();
    else clock.play();
    this.set({});
  }

  reset(): void {
    this.state.view.clock.reset();
    this.set({});
  }

  seek(position: number): void {
    this.state.view.clock.seek(position);
    this.set({});
  }

  setSpeed(speed: Speed): void {
    this.state.view.clock.speed = speed;
    this.set({});
  }

  goLive(): void {
    this.state.view.clock.goLive();
    this.set({});
  }

  /** Jump to the start of the previous or next stretch of trouble. */
  seekIssue(direction: 1 | -1): void {
    const { position } = this.state.view.clock;
    const starts = this.issues().map((i) => i.from);
    const target =
      direction > 0
        ? starts.find((s) => s > position + 1)
        : // A small allowance lets repeated presses walk backwards while playing.
          starts.findLast((s) => s < position - 1500);
    if (target !== undefined) this.seek(target);
  }

  issues(): Issue[] {
    const { session } = this.state.view;
    if (this.issueCache?.session !== session || this.issueCache.revision !== session.revision) {
      this.issueCache = { session, revision: session.revision, issues: findIssues(session) };
    }
    return this.issueCache.issues;
  }
}
