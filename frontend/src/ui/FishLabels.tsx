import { useEffect, useRef, type RefObject } from 'react';
import { labelText } from '../aquarium/overlay';
import { besideFish, chooseSides, layoutLabels, type Sides } from '../aquarium/three/labels';
import type { AquariumView3D } from '../aquarium/view';
import { useAppState, useSlowTick, useStore } from './hooks';
import { ConditionGlyph } from './icons';

/** Share of the remaining distance a pushed-aside label covers per frame. */
const GLIDE = 0.14;

/**
 * Names next to the fish, as real buttons above the canvas. React renders the
 * text a few times per second; the engine moves them every frame.
 */
/** Writing an unchanged attribute would still make the browser work out all styles again. */
function put(element: HTMLElement, key: 'shown' | 'side', value: string): void {
  if (element.dataset[key] !== value) element.dataset[key] = value;
}

export function FishLabels({ engine, area }: { engine: AquariumView3D; area: RefObject<HTMLDivElement | null> }) {
  const store = useStore();
  const { view, selectedId, reducedMotion } = useAppState();
  useSlowTick(engine);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const glide = reducedMotion ? 1 : GLIDE;
    const shifts = new Map<string, { x: number; y: number }>();
    const sides: Sides = new Map();
    return engine.onDrawn((anchors) => {
      const host = root.current;
      const free = area.current?.getBoundingClientRect();
      if (!host || !free) return;
      const all = host.getBoundingClientRect();
      const elements = new Map(
        [...host.children].map((child) => [(child as HTMLElement).dataset.id!, child as HTMLElement]),
      );
      const tools = area.current?.querySelector('.camera-tools')?.getBoundingClientRect();
      const column = tools && tools.height > tools.width;
      const bounds = {
        left: free.left - all.left + 10,
        top: free.top - all.top + 6,
        right: (column ? tools.left + 2 : free.right) - all.left - 10,
        bottom: free.bottom - all.top - 8,
      };
      const fish = anchors.flatMap((a) => {
        const element = elements.get(a.id);
        const inside =
          a.visible && a.x > bounds.left && a.x < free.right - all.left - 10 && a.y > bounds.top - 40 && a.y < bounds.bottom + 40;
        if (element) put(element, 'shown', String(inside));
        if (!element || !inside) return [];
        return [{ ...a, width: element.offsetWidth, height: element.offsetHeight }];
      });
      chooseSides(fish, bounds, sides);
      const rects = fish.map((f) => besideFish(f, sides));
      const centres = new Map(fish.map((f) => [f.id, f]));
      // The caption, or the introduction that takes its turn.
      const low = document.querySelector('.guide, .tank-caption')?.getBoundingClientRect();
      const corner = low && { left: low.left - all.left, right: low.right - all.left, top: low.top - all.top };
      const ceilings = [...(area.current?.querySelectorAll('.stillness, .camera-tools') ?? [])]
        .filter((e) => !(column && e.classList.contains('camera-tools')))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => ({ left: r.left - all.left, right: r.right - all.left, bottom: r.bottom - all.top }));
      const places = layoutLabels(rects, bounds, corner, ceilings);
      for (const rect of rects) {
        const place = places.get(rect.id)!;
        const element = elements.get(rect.id)!;
        put(element, 'side', sides.get(rect.id)!);
        // Relative to the fish, so a label that changes sides glides there.
        const centre = centres.get(rect.id)!;
        const goal = { x: place.x - centre.x, y: place.y - centre.y };
        const shift = shifts.get(rect.id) ?? goal;
        shift.x += (goal.x - shift.x) * glide;
        shift.y += (goal.y - shift.y) * glide;
        shifts.set(rect.id, shift);
        const half = rect.width / 2;
        const x = Math.max(bounds.left, Math.min(centre.x + shift.x - half, bounds.right - rect.width));
        const tail = `${(centre.x - x).toFixed(0)}px`;
        if (element.style.getPropertyValue('--fish') !== tail) element.style.setProperty('--fish', tail);
        element.style.transform = `translate(${x.toFixed(1)}px, ${(centre.y + shift.y).toFixed(1)}px)`;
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
