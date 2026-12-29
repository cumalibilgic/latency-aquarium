import type { AquariumEngine, ExportOverlay } from '../aquarium/engine';

export const CLIP_SECONDS = 8;

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Give the browser time to start reading before the URL disappears.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function capturePng(engine: AquariumEngine, overlay: ExportOverlay): Promise<Blob> {
  engine.setOverlay(overlay);
  try {
    engine.drawNow();
    // toBlob copies the pixels right away; only the encoding is asynchronous.
    const pending = new Promise<Blob | null>((resolve) => engine.canvas.toBlob(resolve, 'image/png'));
    engine.setOverlay(null);
    const blob = await pending;
    if (!blob) throw new Error('The browser could not create the picture');
    return blob;
  } finally {
    engine.setOverlay(null);
  }
}

export function clipMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
    return null;
  }
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

/** Record the tank for a few seconds. Resolves to null when aborted. */
export async function recordClip(
  engine: AquariumEngine,
  overlay: ExportOverlay,
  signal: AbortSignal,
): Promise<Blob | null> {
  const mimeType = clipMimeType();
  if (!mimeType) throw new Error('This browser cannot record WebM video');
  engine.setOverlay(overlay);
  // The first captured frame must already show the overlay.
  engine.drawNow();
  const stream = engine.canvas.captureStream(30);
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    await new Promise<void>((resolve, reject) => {
      const stop = () => recorder.state !== 'inactive' && recorder.stop();
      const timer = window.setTimeout(stop, CLIP_SECONDS * 1000);
      signal.addEventListener('abort', stop, { once: true });
      recorder.onerror = () => reject(new Error('Recording failed'));
      recorder.onstop = () => {
        window.clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        resolve();
      };
      recorder.start(500);
    });
    return signal.aborted ? null : new Blob(chunks, { type: 'video/webm' });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    engine.setOverlay(null);
  }
}
