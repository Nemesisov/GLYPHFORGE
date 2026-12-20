/** Small WebGL2 helpers: program compilation, textures, framebuffers, timer queries. */
import type { StageTiming } from '../types';

export interface GlProgram {
  program: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
}

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string, label: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error(`Could not create shader ${label}`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(shader) ?? '';
    console.error(`[GLSL] ${label}\n${log}`);
    throw new Error(`Shader "${label}" failed to compile: ${log.split('\n')[0]}`);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  label: string,
  vertexBody: string,
  fragmentBody: string,
  common: string,
  defines: string[] = [],
): GlProgram {
  const defs = defines.map((d) => `#define ${d}\n`).join('');
  const vs = compileShader(gl, gl.VERTEX_SHADER, HEADER + vertexBody, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, HEADER + defs + common + fragmentBody, `${label}.frag`);
  const program = gl.createProgram();
  if (!program) throw new Error(`Could not create program ${label}`);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = gl.getProgramInfoLog(program) ?? '';
    console.error(`[GLSL] link ${label}\n${log}`);
    throw new Error(`Program "${label}" failed to link: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  const block = gl.getUniformBlockIndex(program, 'Params');
  if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    uniform(name) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name)!;
    },
  };
}

export interface TexFormat {
  internal: number;
  format: number;
  type: number;
  filter: number;
}

export function texFormats(gl: WebGL2RenderingContext) {
  return {
    rgba8: { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR },
    rgba16f: { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR },
    rgba32f: { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST },
    r32f: { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, filter: gl.NEAREST },
    rgba32ui: { internal: gl.RGBA32UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_INT, filter: gl.NEAREST },
  } satisfies Record<string, TexFormat>;
}

export function createTexture(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  f: TexFormat,
  data: ArrayBufferView | null = null,
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('Could not create texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f.filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f.filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, data);
  return tex;
}

export function createFramebuffer(gl: WebGL2RenderingContext, attachments: WebGLTexture[]): WebGLFramebuffer {
  const fbo = gl.createFramebuffer();
  if (!fbo) throw new Error('Could not create framebuffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const bufs: number[] = [];
  attachments.forEach((tex, i) => {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    bufs.push(gl.COLOR_ATTACHMENT0 + i);
  });
  gl.drawBuffers(bufs);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error(`Framebuffer incomplete (0x${status.toString(16)})`);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fbo;
}

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Per-stage GPU timing with EXT_disjoint_timer_query_webgl2 (results arrive a few frames later). */
export class GlTimer {
  private current: { name: string; query: WebGLQuery }[] = [];
  private pending: { name: string; query: WebGLQuery }[][] = [];
  private active = false;
  latest: StageTiming[] | null = null;

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly ext: TimerExt,
  ) {}

  static create(gl: WebGL2RenderingContext): GlTimer | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    return ext ? new GlTimer(gl, ext) : null;
  }

  begin(name: string): void {
    const query = this.gl.createQuery();
    if (!query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.active = true;
    this.current.push({ name, query });
  }

  end(): void {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.active = false;
  }

  endFrame(): void {
    if (this.current.length) this.pending.push(this.current);
    this.current = [];
    const gl = this.gl;
    while (this.pending.length > 0) {
      const frame = this.pending[0]!;
      const ready = frame.every((q) => gl.getQueryParameter(q.query, gl.QUERY_RESULT_AVAILABLE));
      if (!ready && this.pending.length < 8) break;
      this.pending.shift();
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
      if (ready && !disjoint) {
        this.latest = frame.map((q) => ({
          name: q.name,
          ms: (gl.getQueryParameter(q.query, gl.QUERY_RESULT) as number) / 1e6,
        }));
      }
      for (const q of frame) gl.deleteQuery(q.query);
    }
  }
}
