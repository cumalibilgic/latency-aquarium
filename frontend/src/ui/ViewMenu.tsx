import { webglSupport } from '../aquarium/support';
import type { Quality } from '../aquarium/view';
import { useAppState, useStore } from './hooks';
import { Popover } from './Popover';

const QUALITIES: [Quality | 'auto', string][] = [
  ['auto', 'Auto'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

export function ViewMenu() {
  const store = useStore();
  const { settings, renderer, activeQuality, reducedMotion, motionFromSystem } = useAppState();
  const support = webglSupport();
  const flat = renderer === '2d';
  return (
    <Popover icon="sliders" label="View" className="view-menu">
      <fieldset>
        <legend>Tank</legend>
        <div className="segments" role="group" aria-label="Renderer">
          <button aria-pressed={!flat} disabled={support === 'none'} onClick={() => store.updateSettings({ renderer: '3d' })}>
            3D
          </button>
          <button aria-pressed={flat} onClick={() => store.updateSettings({ renderer: '2d' })}>
            2D
          </button>
        </div>
        {support === 'none' && <p>This browser does not offer WebGL, which the 3D view needs.</p>}
        {support === 'software' && <p>No graphics hardware was found, so 3D will be slow here.</p>}
      </fieldset>
      <fieldset disabled={flat}>
        <legend>Quality</legend>
        <div className="segments" role="group" aria-label="Quality">
          {QUALITIES.map(([id, label]) => (
            <button key={id} aria-pressed={settings.quality === id} onClick={() => store.updateSettings({ quality: id })}>
              {label}
            </button>
          ))}
        </div>
        {!flat && settings.quality === 'auto' && (
          <p>Follows the measured frame rate. Now using {activeQuality}.</p>
        )}
      </fieldset>
      <fieldset>
        <legend>Motion</legend>
        <Switch
          label="Slow camera drift"
          checked={settings.cameraDrift && !reducedMotion}
          disabled={flat || reducedMotion}
          onChange={(cameraDrift) => store.updateSettings({ cameraDrift })}
        />
        <Switch
          label="Moving water and plants"
          checked={settings.waterMotion && !reducedMotion}
          disabled={flat || reducedMotion}
          onChange={(waterMotion) => store.updateSettings({ waterMotion })}
        />
        <Switch label="Reduce motion" checked={reducedMotion} onChange={(on) => store.setReducedMotion(on)} />
        {reducedMotion && (
          <p>{motionFromSystem ? 'On because of your system setting. ' : ''}Fish rest in place and the camera stands still.</p>
        )}
      </fieldset>
    </Popover>
  );
}

function Switch(props: { label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <span>{props.label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
    </label>
  );
}
