import { useEffect, useRef, type RefObject } from 'react';
import { labelText } from '../aquarium/overlay';
import { layoutLabels } from '../aquarium/three/labels';
import type { AquariumView3D } from '../aquarium/view';
import { useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph } from './icons';

/** Share of the remaining distance a pushed-aside label covers per frame. */
const GLIDE = 0.14;

/**
 * Names next to the fish, as real buttons above the canvas. React renders the
 * text a few times per second; the engine moves them every frame.
 */
export function FishLabels({ engine, area }: { engine: AquariumView3D; area: RefObject<HTMLDivElement | null> }) {
  const store = useStore();
  const { view, selectedId, reducedMotion } = useAppState();
  useSlowTick(engine);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const glide = reducedMotion ? 1 : GLIDE;
    const shifts = new Map<string, { x: number; y: number }>();
    return engine.onDrawn((anchors) => {
      const host = root.current;
      const free = area.current?.getBoundingClientRect();
      if (!host || !free) return;
      const all = host.getBoundingClientRect();
      const elements = new Map(
        [...host.children].map((child) => [(child as HTMLElement).dataset.id!, child as HTMLElement]),
      );
      const bounds = {
        left: free.left - all.left + 10,
        top: free.top - all.top + 6,
        right: free.right - all.left - 10,
        bottom: free.bottom - all.top - 8,
      };
      const rects = anchors.flatMap((a) => {
        const element = elements.get(a.id);
        const inside =
          a.visible && a.x > bounds.left && a.x < bounds.right && a.y > bounds.top - 40 && a.y < bounds.bottom + 40;
        if (element) element.dataset.shown = String(inside);
        if (!element || !inside) return [];
        return [{ id: a.id, x: a.x, y: a.y + a.drop + 8, width: element.offsetWidth, height: element.offsetHeight }];
      });
      const caption = area.current?.querySelector('.tank-caption')?.getBoundingClientRect();
      const corner = caption && { right: caption.right - all.left, top: caption.top - all.top };
      const places = layoutLabels(rects, bounds, corner);
      for (const rect of rects) {
        const place = places.get(rect.id)!;
        const goal = { x: place.x - rect.x, y: place.y - rect.y };
        const shift = shifts.get(rect.id) ?? goal;
        shift.x += (goal.x - shift.x) * glide;
        shift.y += (goal.y - shift.y) * glide;
        shifts.set(rect.id, shift);
        const x = rect.x + shift.x - rect.width / 2;
        elements.get(rect.id)!.style.transform = `translate(${x.toFixed(1)}px, ${(rect.y + shift.y).toFixed(1)}px)`;
      }
    });
  }, [engine, area, reducedMotion]);

  const { session, clock } = view;
  return (
    <div className="fish-labels" ref={root}>
      {session.series.map(({ target }, i) => {
        const { name, value, condition } = labelText(session, i, clock.position);
        return (
          <button
            key={target.id}
            data-id={target.id}
            data-condition={condition}
            // The target list is the keyboard path; a second set of stops would be noise.
            tabIndex={-1}
            aria-label={`Follow ${target.name}`}
            aria-pressed={target.id === selectedId}
            onClick={() => store.select(target.id, true)}
            onPointerEnter={() => engine.setHovered(target.id)}
            onPointerLeave={() => engine.setHovered(null)}
          >
            <ConditionGlyph condition={condition} />
            <span>{name}</span>
            <strong>{value}</strong>
          </button>
        );
      })}
    </div>
  );
}
