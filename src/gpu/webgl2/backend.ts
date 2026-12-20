/**
 * WebGL2 fallback backend. Same pipeline as WebGPU, implemented as fragment passes:
 * compute-style stages render one fragment per texel/cell into float/integer render targets,
 * and simulation state (rain streams, reveal memory) is ping-ponged between textures.
 * Requires EXT_color_buffer_float (render to RGBA16F / R32F / RGBA32F).
 */
import { parseRendererString } from '../gpu-name';
import {
  BackendUnavailableError,
  type GpuBackend,
  type GpuInfo,
  type GpuPreference,
  type Renderer,
} from '../types';
import { WebGl2Renderer } from './renderer';

export const GL_CONTEXT_ATTRIBUTES = (powerPreference: GpuPreference): WebGLContextAttributes => ({
  // Alpha channel for the transparent-background option; the composite writes premultiplied color.
  alpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: true,
  preserveDrawingBuffer: false,
  powerPreference,
});

export class WebGl2Backend implements GpuBackend {
  private readonly renderers = new Set<Renderer>();

  private constructor(readonly info: GpuInfo) {}

  static create(preference: GpuPreference): WebGl2Backend {
    const canvas =
      typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    const gl = canvas.getContext(
      'webgl2',
      GL_CONTEXT_ATTRIBUTES(preference),
    ) as WebGL2RenderingContext | null;
    if (!gl) throw new BackendUnavailableError('webgl2', ['webgl2-missing']);
    if (!gl.getExtension('EXT_color_buffer_float')) {
      throw new BackendUnavailableError('webgl2', ['webgl2-no-float']);
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rawName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const vendor = String(dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR));
    const timestamps = !!gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const parsed = parseRendererString(rawName);
    const info: GpuInfo = {
      backend: 'webgl2',
      gpuName: parsed.name,
      nameHidden: parsed.hidden,
      vendor,
      architecture: '',
      description: rawName,
      timestamps,
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      preference,
      features: (gl.getSupportedExtensions() ?? []).slice().sort(),
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return new WebGl2Backend(info);
  }

  createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer {
    const renderer = new WebGl2Renderer(this.info, canvas, () => this.renderers.delete(renderer));
    this.renderers.add(renderer);
    return renderer;
  }

  destroy(): void {
    for (const r of [...this.renderers]) r.destroy();
  }
}
