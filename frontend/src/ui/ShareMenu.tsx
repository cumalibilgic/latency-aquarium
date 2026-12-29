import { useEffect, useRef, useState } from 'react';
import type { AquariumView } from '../aquarium/view';
import { capturePng, CLIP_SECONDS, clipMimeType, download, recordClip } from '../share/capture';
import { toSessionFile } from '../share/sessionFile';
import { useAppState, useStore } from './hooks';
import { Popover } from './Popover';

export function ShareMenu({ engine }: { engine: AquariumView | null }) {
  const store = useStore();
  const { view } = useAppState();
  const [hideNames, setHideNames] = useState(true);
  const [recording, setRecording] = useState<AbortController | null>(null);

  const { session, origin } = view;
  const simulated = session.meta.source === 'demo';
  // Only the built-in demo is known to contain nothing private.
  const anonymize = origin !== 'demo' && hideNames;
  const overlay = {
    anonymize,
    caption: `Latency Aquarium, ${simulated ? 'simulated demo data' : 'measured TCP connect times'}`,
  };
  const fileName = (extension: string) =>
    `latency-aquarium-${simulated ? 'demo' : 'session'}-${new Date().toISOString().slice(0, 10)}.${extension}`;

  // A clip must not mix sessions: its label and privacy choice belong to one of them.
  useEffect(() => () => recording?.abort(), [view, recording]);

  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      store.notify({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  };

  const savePicture = () =>
    run(async () => download(await capturePng(engine!, overlay), fileName('png')));

  const saveSession = () =>
    run(async () => {
      const json = JSON.stringify(toSessionFile(session, anonymize));
      download(new Blob([json], { type: 'application/json' }), fileName('json'));
    });

  const saveClip = () =>
    run(async () => {
      if (!view.clock.playing) store.togglePlay();
      const controller = new AbortController();
      setRecording(controller);
      try {
        const clip = await recordClip(engine!, overlay, controller.signal);
        if (clip) download(clip, fileName('webm'));
        else store.notify({ kind: 'info', text: 'Recording stopped. No clip was saved.' });
      } finally {
        setRecording(null);
      }
    });

  const empty = session.sampleCount === 0;
  return (
    <Popover icon="share" label={recording ? 'Recording…' : 'Share'} className="share">
      <label className="switch">
        <span>Hide names and addresses</span>
        <input
          type="checkbox"
          role="switch"
          checked={anonymize}
          disabled={origin === 'demo' || !!recording}
          onChange={(e) => setHideNames(e.target.checked)}
        />
      </label>
      <p>
        {origin === 'demo'
          ? 'Demo names are invented, so there is nothing to hide.'
          : anonymize
            ? 'Shared as Target 1, Target 2 and so on. Ports and times stay visible.'
            : 'Names and addresses will be readable by anyone who gets the file.'}
      </p>
      <button className="secondary" disabled={!engine || !!recording} onClick={() => void savePicture()}>
        Save picture (PNG)
      </button>
      {recording ? (
        <button className="secondary" onClick={() => recording.abort()}>
          Stop without saving
        </button>
      ) : (
        <button
          className="secondary"
          disabled={!engine || empty || clipMimeType() === null}
          onClick={() => void saveClip()}
        >
          {clipMimeType() === null
            ? 'Video is not supported here'
            : `Record ${CLIP_SECONDS} second clip (WebM)`}
        </button>
      )}
      <button className="secondary" disabled={empty} onClick={() => void saveSession()}>
        Save session (JSON)
      </button>
    </Popover>
  );
}

export function OpenSessionFile() {
  const store = useStore();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="secondary wide" onClick={() => input.current?.click()}>
        Open session file
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".json,application/json"
        aria-label="Session file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clearing it lets the same file be chosen again.
          e.target.value = '';
          if (file) void store.openFile(file);
        }}
      />
    </>
  );
}
