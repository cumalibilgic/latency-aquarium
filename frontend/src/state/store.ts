import {
  api,
  BackendUnavailableError,
  type MonitorState,
  type NewTarget,
  type SessionDetail,
  type SessionSummary,
} from '../api/client';
import { LiveSocket, type LiveMessage } from '../api/liveSocket';
import { createDemoSession, type ScenarioId } from '../domain/demo';
import { PlaybackClock, type Speed } from '../domain/playback';
import { adjacentStart, findIssues, SessionData, type Issue } from '../domain/session';
import type { Sample, Target } from '../domain/types';
import { ONLINE_DEMO } from '../onlineDemo';
import { MAX_FILE_BYTES, parseSessionFile } from '../share/sessionFile';
import { webglSupport } from '../aquarium/support';
import type { Quality, RendererKind } from '../aquarium/view';
import { loadViewSettings, saveViewSettings, type ViewSettings } from './viewSettings';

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
  /** The 3D camera stays with the selected fish. */
  following: boolean;
  /** Only the tank and a line of status, without panels. */
  cinematic: boolean;
  settings: ViewSettings;
  /** The renderer in use, after `auto` and failures have been resolved. */
  renderer: RendererKind;
  /** What automatic quality has settled on. */
  activeQuality: Quality;
  reducedMotion: boolean;
  /** True until the user picks a side; then their choice wins over the system's. */
  motionFromSystem: boolean;
  /** The introduction for a first visit: `intro`, then the problem it led to. */
  guide: 'intro' | Issue | null;
  /** Whether the local service is reachable; `connecting` until the first answer. */
  backend: 'connecting' | 'online' | 'offline';
  /** Targets the user has configured, whether or not they are being measured. */
  targets: Target[];
  /** False until the service has answered: an empty list means nothing before that. */
  targetsLoaded: boolean;
  /** The session being recorded, if any. It may differ from what is in the tank. */
  runningId: string | null;
  busy: boolean;
  sessions: SessionSummary[] | null;
  /** Short message for the status region; errors stay until dismissed. */
  notice: { kind: 'info' | 'error'; text: string } | null;
}

function recordedView(detail: SessionDetail): View {
  const end = detail.endedAt === null ? 0 : detail.endedAt - detail.startedAt;
  const session = new SessionData(
    { id: detail.id, name: 'Recorded session', source: 'live', startedAt: detail.startedAt },
    detail.targets,
    detail.samples,
    end,
  );
  return { origin: 'recorded', session, clock: new PlaybackClock(session.durationMs) };
}

/** The configured fish, waiting in the tank before anything is measured. */
function idleView(targets: Target[]): View {
  const session = new SessionData(
    { id: 'idle', name: 'Live', source: 'live', startedAt: null },
    targets,
  );
  return { origin: 'live', session, clock: new PlaybackClock(0) };
}

function demoView(id: ScenarioId): View {
  const session = createDemoSession(id);
  const clock = new PlaybackClock(session.durationMs, { loop: true });
  clock.play();
  return { origin: 'demo', session, clock };
}

const GUIDE_KEY = 'latency-aquarium:guide';
const MOTION_KEY = 'latency-aquarium:reduced-motion';

function initialReducedMotion(): boolean {
  const saved = localStorage.getItem(MOTION_KEY);
  return saved === null
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : saved === 'true';
}

/** Without graphics hardware 3D would crawl, so it is only used when asked for. */
function resolveRenderer(choice: ViewSettings['renderer']): RendererKind {
  const support = webglSupport();
  if (support === 'none' || choice === '2d') return '2d';
  return choice === '3d' || support === 'hardware' ? '3d' : '2d';
}

/**
 * Application state outside React. Components subscribe through
 * useSyncExternalStore; the canvas engine reads sessions and clocks directly.
 */
export class AppStore {
  private state: AppState;
  private readonly listeners = new Set<() => void>();
  private issueCache: { session: SessionData; revision: number; issues: Issue[] } | null = null;

  private socket: LiveSocket | null = null;
  /** The running session, kept up to date even while something else is shown. */
  private live: { view: View; clockOffset: number } | null = null;
  /** Samples that arrive while the running session is still loading. */
  private pending: Sample[] = [];

  constructor() {
    this.state = {
      mode: 'demo',
      scenario: 'spike',
      view: demoView('spike'),
      selectedId: null,
      following: false,
      cinematic: false,
      settings: loadViewSettings(),
      renderer: resolveRenderer(loadViewSettings().renderer),
      activeQuality: 'high',
      reducedMotion: initialReducedMotion(),
      motionFromSystem: localStorage.getItem(MOTION_KEY) === null,
      guide: localStorage.getItem(GUIDE_KEY) === 'done' ? null : 'intro',
      backend: ONLINE_DEMO ? 'offline' : 'connecting',
      targets: [],
      targetsLoaded: false,
      runningId: null,
      busy: false,
      sessions: null,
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
    // Its second step describes a moment of the tank that is leaving.
    if (this.state.guide !== 'intro') patch = { guide: null, ...patch };
    const keep = view.session.seriesFor(this.state.selectedId ?? '') !== undefined;
    this.set({
      view,
      selectedId: keep ? this.state.selectedId : null,
      following: keep && this.state.following,
      ...patch,
    });
  }

  setMode(mode: Mode): void {
    if (mode === this.state.mode) return;
    if (mode === 'demo') this.show(demoView(this.state.scenario), { mode });
    else {
      this.connect();
      if (mode === 'live') this.show(this.live?.view ?? idleView(this.state.targets), { mode });
      else {
        this.set({ mode });
        if (!ONLINE_DEMO) void this.loadSessions();
      }
    }
  }

  startScenario(scenario: ScenarioId): void {
    this.show(demoView(scenario), { mode: 'demo', scenario });
  }

  /** `follow` also sends the 3D camera there, as after a click on a fish. */
  select(selectedId: string | null, follow = this.state.following): void {
    this.set({ selectedId, following: selectedId !== null && follow });
  }

  setFollowing(following: boolean): void {
    this.set({ following: following && this.state.selectedId !== null });
  }

  setCinematic(cinematic: boolean): void {
    if (cinematic !== this.state.cinematic) this.set({ cinematic });
  }

  updateSettings(patch: Partial<ViewSettings>): void {
    const settings = { ...this.state.settings, ...patch };
    saveViewSettings(settings);
    this.set({ settings, ...(patch.renderer && { renderer: resolveRenderer(patch.renderer) }) });
  }

  setActiveQuality(activeQuality: Quality): void {
    if (activeQuality !== this.state.activeQuality) this.set({ activeQuality });
  }

  /** 3D could not start or stopped working. The choice is kept for the next visit. */
  fallBackTo2D(reason: string): void {
    this.set({ renderer: '2d', following: false, notice: { kind: 'info', text: `${reason} Showing the 2D view instead.` } });
  }

  setReducedMotion(reducedMotion: boolean): void {
    localStorage.setItem(MOTION_KEY, String(reducedMotion));
    this.set({ reducedMotion, motionFromSystem: false });
  }

  notify(notice: AppState['notice']): void {
    this.set({ notice });
  }

  /** Show the introduction again, in a scenario that has a problem to find. */
  startGuide(): void {
    if (this.state.view.origin !== 'demo' || this.issues().length === 0) this.startScenario('spike');
    else this.reset();
    if (!this.state.view.clock.playing) this.togglePlay();
    this.set({ guide: 'intro' });
  }

  /** Closing it, or having found a problem, is enough to never see it again unasked. */
  endGuide(): void {
    localStorage.setItem(GUIDE_KEY, 'done');
    this.set({ guide: null });
  }

  /** Play from the start of a problem. The introduction follows along. */
  openIssue(issue: Issue): void {
    const { guide, view } = this.state;
    if (guide !== null && view.origin === 'demo') {
      localStorage.setItem(GUIDE_KEY, 'done');
      this.set({ guide: guide === 'intro' ? issue : null });
    }
    this.seek(issue.from);
  }

  // Local service. Nothing here runs until Live or History is opened.

  connect(): void {
    if (ONLINE_DEMO) return;
    if (this.socket) this.socket.retry();
    else {
      this.socket = new LiveSocket(
        (message) => void this.receive(message),
        (online) => {
          this.set({ backend: online ? 'online' : 'offline' });
          if (online) void this.loadTargets();
          if (online && this.state.mode === 'history') void this.loadSessions();
        },
      );
    }
  }

  /** Run a request, turning failures into a notice. Resolves to undefined on failure. */
  private async attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
    this.set({ busy: true });
    try {
      return await work();
    } catch (error) {
      if (error instanceof BackendUnavailableError) this.set({ backend: 'offline' });
      this.notify({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      return undefined;
    } finally {
      this.set({ busy: false });
    }
  }

  private async loadTargets(): Promise<void> {
    const targets = await this.attempt(api.targets);
    if (targets) this.setTargets(targets);
    this.set({ targetsLoaded: true });
  }

  private setTargets(targets: Target[]): void {
    const idle = this.state.mode === 'live' && !this.live && this.state.view.origin === 'live';
    if (idle) this.show(idleView(targets), { targets });
    else this.set({ targets });
  }

  /** Resolves to true when the target was stored. */
  async addTarget(target: NewTarget): Promise<boolean> {
    const added = await this.attempt(() => api.addTarget(target));
    if (!added) return false;
    this.setTargets([...this.state.targets, added]);
    // Show the new fish even if a finished session was still in the tank.
    if (!this.live) this.show(idleView(this.state.targets), { notice: null });
    return true;
  }

  async removeTarget(id: string): Promise<void> {
    const done = await this.attempt(async () => {
      await api.deleteTarget(id);
      return true;
    });
    if (done) this.setTargets(this.state.targets.filter((t) => t.id !== id));
  }

  async startMonitoring(targetIds: string[]): Promise<void> {
    // The tank switches when the state message arrives, for every open tab alike.
    const started = await this.attempt(() => api.start(targetIds));
    if (started) this.notify(null);
  }

  async stopMonitoring(): Promise<void> {
    await this.attempt(api.stop);
  }

  async loadSessions(): Promise<void> {
    const sessions = await this.attempt(api.sessions);
    if (sessions) this.set({ sessions });
  }

  async openSession(id: string): Promise<void> {
    const detail = await this.attempt(() => api.session(id));
    if (!detail) return;
    const view = recordedView(detail);
    view.clock.play();
    this.show(view, { notice: null });
  }

  /** Opened files stay in memory; they are not mixed into the recorded history. */
  async openFile(file: File): Promise<void> {
    await this.attempt(async () => {
      if (file.size > MAX_FILE_BYTES) throw new Error('This file is too large to open');
      const session = parseSessionFile(await file.text());
      const clock = new PlaybackClock(session.durationMs);
      clock.play();
      this.show({ origin: 'imported', session, clock }, { notice: null });
    });
  }

  async deleteSession(id: string): Promise<void> {
    const done = await this.attempt(async () => {
      await api.deleteSession(id);
      return true;
    });
    if (done) await this.loadSessions();
  }

  private async receive(message: LiveMessage): Promise<void> {
    if (message.type === 'sample') {
      if (this.live?.view.session.meta.id === message.sessionId) {
        this.live.view.session.append(message.sample);
      } else {
        this.pending.push(message.sample);
      }
      return;
    }
    if (message.sessionId === null) this.finishLive();
    else await this.beginLive(message.sessionId, message);
  }

  /** Also runs after a reconnect, which reloads whatever was missed. */
  private async beginLive(id: string, state: MonitorState): Promise<void> {
    this.pending = [];
    this.live = null;
    const clockOffset = state.serverTime - Date.now();
    this.set({ runningId: id });
    const detail = await this.attempt(() => api.session(id));
    if (!detail || this.state.runningId !== id) return;
    const { session } = recordedView(detail);
    for (const sample of this.pending) session.append(sample);
    this.pending = [];
    session.extendTo(Date.now() + clockOffset - detail.startedAt);
    const clock = new PlaybackClock(session.durationMs, { live: true });
    this.live = { view: { origin: 'live', session, clock }, clockOffset };
    if (this.state.mode === 'live') this.show(this.live.view);
  }

  private finishLive(): void {
    const finished = this.live?.view;
    this.live = null;
    this.pending = [];
    this.set({ runningId: null });
    if (this.state.mode === 'history') void this.loadSessions();
    if (!finished || this.state.view !== finished) return;
    const clock = new PlaybackClock(finished.session.durationMs);
    clock.seek(clock.duration);
    this.show(
      { origin: 'recorded', session: finished.session, clock },
      { notice: { kind: 'info', text: 'Monitoring stopped. The session is saved in History.' } },
    );
  }

  /** Move the live edge forward. Called once per animation frame. */
  readonly advanceLive = (): void => {
    if (!this.live) return;
    const { view, clockOffset } = this.live;
    view.session.extendTo(Date.now() + clockOffset - view.session.meta.startedAt!);
    view.clock.duration = view.session.durationMs;
  };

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
    const issue = this.adjacentIssue(direction);
    if (issue) this.openIssue(issue);
  }

  /** What `seekIssue` would open. After the last problem of a finished session comes the first one. */
  adjacentIssue(direction: 1 | -1): Issue | undefined {
    const { position, followingLive, live } = this.state.view.clock;
    const issues = this.issues();
    const start = adjacentStart(issues.map((issue) => issue.from), position, direction, followingLive);
    if (start !== undefined) return issues.find((issue) => issue.from === start);
    return direction > 0 && !live ? issues[0] : undefined;
  }

  issues(): Issue[] {
    const { session } = this.state.view;
    if (this.issueCache?.session !== session || this.issueCache.revision !== session.revision) {
      this.issueCache = { session, revision: session.revision, issues: findIssues(session) };
    }
    return this.issueCache.issues;
  }
}
