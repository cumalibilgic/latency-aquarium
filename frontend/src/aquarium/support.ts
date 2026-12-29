export type WebGLSupport = 'hardware' | 'software' | 'none';

let known: WebGLSupport | null = null;

function probe(strict: boolean): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: strict });
    if (!gl) return false;
    // Browsers allow only a few contexts at a time; hand this one back.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** What the 3D view would run on. Software rendering works, but slowly. */
export function webglSupport(): WebGLSupport {
  known ??= probe(true) ? 'hardware' : probe(false) ? 'software' : 'none';
  return known;
}
