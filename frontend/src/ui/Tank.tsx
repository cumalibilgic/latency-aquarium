import { useEffect, useRef, useState } from 'react';
import type { AquariumView } from '../aquarium/view';
import { captionAt } from '../domain/demo';
import { ONLINE_DEMO } from '../onlineDemo';
import { CameraTools } from './CameraTools';
import { FishLabels } from './FishLabels';
import { useAppState, useSlowTick, useStore } from './hooks';

interface Props {
  engine: AquariumView | null;
  onEngine: (engine: AquariumView | null) => void;
}

/** The picture itself. In 3D it fills the window; panels float above it. */
export function Tank({ engine, onEngine }: Props) {
  const store = useStore();
  const { view, selectedId, reducedMotion, renderer, settings, following } = useAppState();
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => engine?.setSession(view.session, view.clock), [engine, view]);
  useEffect(() => engine?.onFrame(store.advanceLive), [engine, store]);
  useEffect(() => engine?.setReducedMotion(reducedMotion), [engine, reducedMotion]);
  useEffect(() => engine?.setSelected(selectedId), [engine, selectedId]);
  useEffect(() => {
    if (engine?.kind === '3d') engine.setOptions(settings);
  }, [engine, settings]);
  useEffect(() => {
    if (engine?.kind === '3d') engine.follow(following ? selectedId : null);
  }, [engine, following, selectedId]);

  // The free area between the panels is where the camera centres the tank.
  useEffect(() => {
    if (engine?.kind !== '3d') return;
    const element = overlay.current!;
    const measure = () => {
      const free = element.getBoundingClientRect();
      const all = engine.canvas.getBoundingClientRect();
      if (!all.width || !free.width) return;
      engine.setInsets({
        top: Math.max(0, free.top - all.top),
        right: Math.max(0, all.right - free.right),
        bottom: Math.max(0, all.bottom - free.bottom),
        left: Math.max(0, free.left - all.left),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(engine.canvas);
    return () => observer.disconnect();
  }, [engine]);

  return (
    <>
      <div className="tank" data-renderer={renderer}>
        {/* A canvas keeps its first kind of context forever, so each renderer gets its own. */}
        <TankCanvas key={renderer} engine={engine} onEngine={onEngine} />
        {engine?.kind === '3d' && <FishLabels engine={engine} area={overlay} />}
      </div>
      <div className="stage" ref={overlay}>
        <Badge />
        <StillnessHint />
        {view.session.targets.length === 0 && (
          <p className="tank-empty">
            {ONLINE_DEMO
              ? 'Your own fish live in the installed app.'
              : 'Add a target to put the first fish in the tank.'}
          </p>
        )}
        {view.origin === 'demo' && <Caption engine={engine} />}
        <CameraTools engine={engine} />
      </div>
    </>
  );
}

function TankCanvas({ engine, onEngine }: Props) {
  const store = useStore();
  const { renderer } = useAppState();
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [pointer, setPointer] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let created: AquariumView | null = null;
    let cancelled = false;
    const start = async (): Promise<AquariumView> => {
      if (renderer === '2d') {
        const { AquariumEngine } = await import('../aquarium/engine');
        return new AquariumEngine(ref.current!);
      }
      const { AquariumEngine3D } = await import('../aquarium/three/engine3d');
      // Building the reef blocks for a moment; let the loading message appear first.
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (cancelled) throw new Error('Cancelled');
      return new AquariumEngine3D(ref.current!, {
        onLost: (reason) => store.fallBackTo2D(reason),
        onQuality: (quality) => store.setActiveQuality(quality),
      });
    };
    start().then(
      (ready) => {
        if (cancelled) return ready.dispose();
        created = ready;
        onEngine(ready);
        if (ready.kind === '2d') return setStatus('ready');
        const stop = ready.onDrawn(() => {
          stop();
          setStatus('ready');
        });
      },
      (error: unknown) => {
        if (cancelled) return;
        console.error(error);
        if (renderer === '3d') store.fallBackTo2D('The 3D view could not start.');
        else setStatus('failed');
      },
    );
    return () => {
      cancelled = true;
      if (!created) return;
      onEngine(null);
      created.dispose();
    };
  }, [renderer, onEngine, store]);

  const hit = (event: React.PointerEvent | React.MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return engine?.hitTest(event.clientX - box.left, event.clientY - box.top) ?? null;
  };
  const scene = engine?.kind === '3d' ? engine : null;

  // React listens passively; zooming has to keep the page from scrolling.
  useEffect(() => {
    const canvas = ref.current;
    if (!scene || !canvas) return;
    const onWheel = (event: WheelEvent) => {
      const pageScrolls = document.documentElement.scrollHeight > window.innerHeight + 1;
      if (pageScrolls && !event.ctrlKey) return;
      event.preventDefault();
      scene.zoom(Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.0022));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [scene]);

  return (
    <>
      <canvas
        ref={ref}
        role="img"
        aria-label="Aquarium with one fish per target. The target list has the same information as text."
        data-pointer={pointer}
        data-orbit={scene !== null}
        onClick={(e) => {
          // The end of a drag also arrives as a click.
          if (drag.current?.moved) return;
          const id = hit(e);
          store.select(id, id !== null);
        }}
        onPointerDown={(e) => {
          if (!scene || !e.isPrimary || e.button !== 0) return;
          drag.current = { x: e.clientX, y: e.clientY, moved: false, active: true };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (scene && d?.active) {
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (d.moved || Math.hypot(dx, dy) > 5) {
              if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
              d.moved = true;
              d.x = e.clientX;
              d.y = e.clientY;
              scene.orbit(dx, dy);
            }
            return;
          }
          const id = hit(e);
          setPointer(id !== null);
          engine?.setHovered(id);
        }}
        onPointerUp={() => {
          if (drag.current) drag.current.active = false;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerLeave={() => engine?.setHovered(null)}
      />
      {status === 'loading' && (
        <p className="tank-loading" role="status">
          Filling the tank…
        </p>
      )}
      {status === 'failed' && (
        <p className="tank-loading" role="alert">
          This browser cannot draw the tank. The target list still works.
        </p>
      )}
    </>
  );
}

interface Drag {
  x: number;
  y: number;
  moved: boolean;
  active: boolean;
}

const BADGE = {
  demo: ['Demo', 'Simulated data. Nothing is being measured.'],
  live: ['Live', 'TCP connect time from this computer'],
  recorded: ['Replay', 'Recorded on this computer'],
  imported: ['Replay', 'Opened from a file'],
} as const;

function Badge() {
  const { view } = useAppState();
  const [badge, detail] = BADGE[view.origin];
  const idle = view.origin === 'live' && !view.clock.live;
  const replayingLive = view.clock.live && !view.clock.followingLive;
  return (
    <div className="tank-badge" data-origin={view.origin}>
      <strong>{replayingLive ? 'Looking back' : badge}</strong>
      <span>
        {idle
          ? 'Nothing is being measured yet'
          : replayingLive
            ? 'Measuring continues in the background'
            : view.origin === 'imported' && view.session.meta.source === 'demo'
              ? 'Opened from a file, simulated data'
              : detail}
      </span>
    </div>
  );
}

/** A tank that stands still looks broken, unless it says why. Either answer is remembered. */
function StillnessHint() {
  const store = useStore();
  const { reducedMotion, motionFromSystem } = useAppState();
  if (!reducedMotion || !motionFromSystem) return null;
  return (
    <div className="stillness" role="status">
      <p>The fish rest because animations are off in your system settings.</p>
      <button className="primary" onClick={() => store.setReducedMotion(false)}>
        Turn motion on
      </button>
      <button className="quiet" onClick={() => store.setReducedMotion(true)}>
        Keep still
      </button>
    </div>
  );
}

function Caption({ engine }: { engine: AquariumView | null }) {
  const { view, scenario, guide } = useAppState();
  useSlowTick(engine);
  // The introduction says the same, at more length.
  if (guide === 'intro') return null;
  const text = captionAt(scenario, view.clock.position);
  return (
    <p className="tank-caption" key={text}>
      {text}
    </p>
  );
}
