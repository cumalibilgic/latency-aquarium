import { useEffect, useRef, useState } from 'react';
import { AquariumEngine } from '../aquarium/engine';
import type { AquariumView } from '../aquarium/view';
import { captionAt } from '../domain/demo';
import { ONLINE_DEMO } from '../onlineDemo';
import { useAppState, useSlowTick, useStore } from './hooks';

interface Props {
  engine: AquariumView | null;
  onEngine: (engine: AquariumView | null) => void;
}

const BADGE = {
  demo: ['Demo', 'Simulated data. Nothing is being measured.'],
  live: ['Live', 'TCP connect time from this computer'],
  recorded: ['Replay', 'Recorded on this computer'],
  imported: ['Replay', 'Opened from a file'],
} as const;

export function AquariumCanvas({ engine, onEngine }: Props) {
  const store = useStore();
  const { view, selectedId, reducedMotion, scenario } = useAppState();
  const ref = useRef<HTMLCanvasElement>(null);
  const [pointer, setPointer] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let created: AquariumEngine;
    try {
      created = new AquariumEngine(ref.current!);
    } catch (error) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off capability check
      setFailure(error instanceof Error ? error.message : String(error));
      return;
    }
    onEngine(created);
    return () => {
      onEngine(null);
      created.dispose();
    };
  }, [onEngine]);

  useEffect(() => engine?.setSession(view.session, view.clock), [engine, view]);
  useEffect(() => engine?.onFrame(store.advanceLive), [engine, store]);
  useEffect(() => engine?.setReducedMotion(reducedMotion), [engine, reducedMotion]);
  useEffect(() => engine?.setSelected(selectedId), [engine, selectedId]);

  const hit = (event: React.PointerEvent | React.MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return engine?.hitTest(event.clientX - box.left, event.clientY - box.top) ?? null;
  };

  const [badge, detail] = BADGE[view.origin];
  const idle = view.origin === 'live' && !view.clock.live;
  const replayingLive = view.clock.live && !view.clock.followingLive;
  return (
    <div className="tank">
      <canvas
        ref={ref}
        role="img"
        aria-label="Aquarium with one fish per target. The target list has the same information as text."
        data-pointer={pointer}
        onClick={(e) => store.select(hit(e))}
        onPointerMove={(e) => {
          const id = hit(e);
          setPointer(id !== null);
          engine?.setHovered(id);
        }}
        onPointerLeave={() => engine?.setHovered(null)}
      />
      {failure && <p className="tank-failure">{failure}. The target list still works.</p>}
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
      {view.session.targets.length === 0 && (
        <p className="tank-empty">{ONLINE_DEMO
            ? 'Your own fish live in the installed app.'
            : 'Add a target to put the first fish in the tank.'}</p>
      )}
      {view.origin === 'demo' && <Caption engine={engine} scenario={scenario} />}
    </div>
  );
}

function Caption({
  engine,
  scenario,
}: {
  engine: AquariumView | null;
  scenario: Parameters<typeof captionAt>[0];
}) {
  const { view } = useAppState();
  useSlowTick(engine);
  const text = captionAt(scenario, view.clock.position);
  return (
    <p className="tank-caption" key={text}>
      {text}
    </p>
  );
}
