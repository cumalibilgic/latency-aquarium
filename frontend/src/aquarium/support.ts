export type WebGLSupport = 'hardware' | 'software' | 'none';

let known: WebGLSupport | null = null;

/** Not every browser reports a CPU renderer as a "performance caveat", so check the name too. */
export const isSoftwareRenderer = (name: string): boolean =>
  /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

function probe(): WebGLSupport {
  try {
    const open = (strict: boolean) =>
      document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: strict });
    const strict = open(true);
    const gl = strict ?? open(false);
    if (!gl) return 'none';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // Browsers allow only a few contexts at a time; hand this one back.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return strict && !isSoftwareRenderer(name) ? 'hardware' : 'software';
  } catch {
    return 'none';
  }
}

/** What the 3D view would run on. Software rendering works, but slowly. */
export function webglSupport(): WebGLSupport {
  known ??= probe();
  return known;
}
