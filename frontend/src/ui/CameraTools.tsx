import type { AquariumView } from '../aquarium/view';
import { useAppState, useStore } from './hooks';
import { Icon } from './icons';

export function CameraTools({ engine }: { engine: AquariumView | null }) {
  const store = useStore();
  const { selectedId, following, cinematic } = useAppState();
  const scene = engine?.kind === '3d' ? engine : null;
  const reset = () => {
    store.setFollowing(false);
    scene?.resetCamera();
  };
  return (
    <div className="camera-tools" role="group" aria-label="View controls">
      {scene && (
        <>
          <button
            aria-pressed={following}
            disabled={!selectedId}
            onClick={() => store.setFollowing(!following)}
            aria-label="Focus selected fish"
            title={selectedId ? 'Focus selected fish (F)' : 'Select a fish to focus on it'}
          >
            <Icon name="focus" />
          </button>
          <button onClick={() => scene.zoom(0.8)} aria-label="Zoom in" title="Zoom in (+)">
            <Icon name="plus" />
          </button>
          <button onClick={() => scene.zoom(1.25)} aria-label="Zoom out" title="Zoom out (-)">
            <Icon name="minus" />
          </button>
          <button onClick={reset} aria-label="Reset camera" title="Reset camera (0)">
            <Icon name="home" />
          </button>
        </>
      )}
      <button
        aria-pressed={cinematic}
        onClick={() => store.setCinematic(!cinematic)}
        aria-label="Cinematic mode"
        title="Cinematic mode (C)"
      >
        <Icon name="cinema" />
      </button>
      {document.fullscreenEnabled && (
        <button onClick={toggleFullscreen} aria-label="Fullscreen" title="Fullscreen">
          <Icon name="fullscreen" />
        </button>
      )}
    </div>
  );
}

function toggleFullscreen(): void {
  // Refusals leave the page as it is, which is a fine result.
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}
