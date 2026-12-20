/**
 * Human-readable GPU names. WebGPU's adapter info is often terse (vendor + architecture only), so we
 * also ask WebGL for the unmasked renderer string, which usually contains the marketing name.
 */

let webglRendererCache: string | null | undefined;

/** e.g. "ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti (0x00002C05) Direct3D11 vs_5_0 ps_5_0, D3D11)" */
export function webglRendererString(
  powerPreference: WebGLPowerPreference = 'high-performance',
): string | null {
  if (webglRendererCache !== undefined) return webglRendererCache;
  webglRendererCache = null;
  try {
    const canvas =
      typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2', { powerPreference }) as WebGL2RenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const value = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      webglRendererCache = typeof value === 'string' ? value : null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    webglRendererCache = null;
  }
  return webglRendererCache;
}

/** Strip ANGLE / driver noise: "ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti (0x…) Direct3D11 …)" → "NVIDIA GeForce RTX 5070 Ti". */
export function cleanRendererString(raw: string): string {
  const angle =
    /^ANGLE \(([^,]+),\s*(.+?)(?:\s*\(0x[0-9a-fA-F]+\))?\s*(?:Direct3D|OpenGL|Vulkan|Metal|D3D).*\)$/.exec(
      raw,
    );
  if (angle) return angle[2]!.trim();
  return raw.replace(/\s*\(0x[0-9a-fA-F]+\)/g, '').trim();
}

/**
 * Firefox replaces the real renderer with a generalized bucket name ending in ", or similar"
 * (e.g. "ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar") for privacy.
 * Showing that model would be wrong, so only the vendor is kept.
 */
export function parseRendererString(raw: string): { name: string; hidden: boolean } {
  const generalized = /,\s*or similar\s*$/i.test(raw);
  if (!generalized) return { name: cleanRendererString(raw), hidden: false };
  const vendor = /^ANGLE \(([^,]+),/.exec(raw)?.[1]?.trim() ?? raw.split(/\s+/)[0] ?? '';
  return { name: vendor, hidden: true };
}
