import type { PlaybackClock } from '../domain/playback';
import type { SessionData } from '../domain/session';

export type RendererKind = '2d' | '3d';
export type Quality = 'low' | 'medium' | 'high';

export interface ExportOverlay {
  /** Replace names on fish labels. */
  anonymize: boolean;
  /** Burned into the picture so an export always says what it shows. */
  caption: string;
}

/** A canvas that shows what a clip should contain, until it is stopped. */
export interface CaptureSurface {
  canvas: HTMLCanvasElement;
  stop(): void;
}

/**
 * What the interface needs from a renderer. Both implementations own their
 * canvas and animation loop; React hands over a session and a clock and never
 * takes part in drawing a frame.
 */
interface CommonView {
  readonly kind: RendererKind;
  readonly canvas: HTMLCanvasElement;
  /** Called after the clock moved, once per animation frame. */
  onFrame(listener: () => void): () => void;
  setSession(session: SessionData, clock: PlaybackClock): void;
  setReducedMotion(on: boolean): void;
  setSelected(id: string | null): void;
  setHovered(id: string | null): void;
  /** Target under a point in CSS pixels relative to the canvas. */
  hitTest(x: number, y: number): string | null;
  /** A finished still for sharing, on its own canvas. */
  snapshot(overlay: ExportOverlay): HTMLCanvasElement;
  startCapture(overlay: ExportOverlay): CaptureSurface;
  dispose(): void;
}

export interface AquariumView2D extends CommonView {
  readonly kind: '2d';
}

/** Room taken by panels that float above the scene, in CSS pixels. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Where a fish is on screen, in CSS pixels relative to the canvas. */
export interface LabelAnchor {
  id: string;
  x: number;
  y: number;
  /** Distance from the centre of the fish to its lower edge. */
  drop: number;
  /** Distance from the centre to the upper edge, and half the width of its silhouette. */
  rise: number;
  half: number;
  visible: boolean;
}

export interface SceneOptions {
  /** `auto` follows the measured frame rate. */
  quality: Quality | 'auto';
  /** Water, plants and particles. Fish and measurements are not affected. */
  waterMotion: boolean;
  cameraDrift: boolean;
}

export interface AquariumView3D extends CommonView {
  readonly kind: '3d';
  readonly quality: Quality;
  /** Called after each drawn frame with fresh label positions. */
  onDrawn(listener: (anchors: readonly LabelAnchor[]) => void): () => void;
  setOptions(options: SceneOptions): void;
  setInsets(insets: Insets): void;
  /** Keep the camera on one fish, or go back to the whole tank with null. */
  follow(id: string | null): void;
  orbit(dx: number, dy: number): void;
  zoom(factor: number): void;
  resetCamera(): void;
}

export type AquariumView = AquariumView2D | AquariumView3D;
