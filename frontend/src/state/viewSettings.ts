import type { Quality, RendererKind, SceneOptions } from '../aquarium/view';

/** How the tank is shown. Kept in the browser, separate from any measurement. */
export interface ViewSettings extends SceneOptions {
  /** `auto` uses 3D wherever graphics hardware is available. */
  renderer: RendererKind | 'auto';
}

export const DEFAULT_VIEW: ViewSettings = {
  renderer: 'auto',
  quality: 'auto',
  waterMotion: true,
  cameraDrift: true,
};

const KEY = 'latency-aquarium:view';
const RENDERERS: readonly ViewSettings['renderer'][] = ['auto', '2d', '3d'];
const QUALITIES: readonly (Quality | 'auto')[] = ['auto', 'low', 'medium', 'high'];

/** Accepts only known values, so an old or edited entry cannot break the start. */
export function parseViewSettings(text: string | null): ViewSettings {
  let saved: Partial<Record<keyof ViewSettings, unknown>> = {};
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    if (typeof value === 'object' && value !== null) saved = value;
  } catch {
    // Fall through to the defaults.
  }
  return {
    renderer: RENDERERS.find((r) => r === saved.renderer) ?? DEFAULT_VIEW.renderer,
    quality: QUALITIES.find((q) => q === saved.quality) ?? DEFAULT_VIEW.quality,
    waterMotion: typeof saved.waterMotion === 'boolean' ? saved.waterMotion : DEFAULT_VIEW.waterMotion,
    cameraDrift: typeof saved.cameraDrift === 'boolean' ? saved.cameraDrift : DEFAULT_VIEW.cameraDrift,
  };
}

export const loadViewSettings = (): ViewSettings => parseViewSettings(localStorage.getItem(KEY));
export const saveViewSettings = (settings: ViewSettings): void => localStorage.setItem(KEY, JSON.stringify(settings));
