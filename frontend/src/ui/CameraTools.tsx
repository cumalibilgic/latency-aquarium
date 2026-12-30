import type { AquariumView } from '../aquarium/view';
import { useAppState, useStore } from './hooks';
import { Icon, type IconName } from './icons';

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
          <Tool
            icon="focus"
            name="Focus selected fish"
            hint={selectedId ? undefined : 'Select a fish first'}
            shortcut="F"
            pressed={following}
            disabled={!selectedId}
            onClick={() => store.setFollowing(!following)}
          />
          <Tool icon="plus" name="Zoom in" shortcut="+" onClick={() => scene.zoom(0.8)} />
          <Tool icon="minus" name="Zoom out" shortcut="-" onClick={() => scene.zoom(1.25)} />
          <Tool icon="home" name="Reset camera" shortcut="0" onClick={reset} />
          <hr />
        </>
      )}
      <Tool
        icon="cinema"
        name="Cinematic mode"
        hint="Hide the panels"
        shortcut="C"
        pressed={cinematic}
        onClick={() => store.setCinematic(!cinematic)}
      />
      {document.fullscreenEnabled && <Tool icon="fullscreen" name="Fullscreen" onClick={toggleFullscreen} />}
    </div>
  );
}

interface ToolProps {
  icon: IconName;
  name: string;
  hint?: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** An icon with a tip that appears at once, for the pointer and for the keyboard. */
function Tool({ icon, name, hint, shortcut, pressed, disabled, onClick }: ToolProps) {
  return (
    <button aria-label={name} aria-keyshortcuts={shortcut} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
      <span className="tip" aria-hidden="true">
        {name}
        {shortcut && <kbd>{shortcut}</kbd>}
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}

function toggleFullscreen(): void {
  // Refusals leave the page as it is, which is a fine result.
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}
