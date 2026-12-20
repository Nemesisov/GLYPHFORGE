/**
 * WebGPU backend: adapter/device setup (high-performance GPU), shader compilation and pipeline
 * cache shared by all renderers (preview canvas, export canvas, benchmark canvas).
 */
import commonWgsl from '../shaders/common.wgsl?raw';
import syntheticWgsl from '../shaders/synthetic.wgsl?raw';
import prepareWgsl from '../shaders/prepare.wgsl?raw';
import rainUpdateWgsl from '../shaders/rain-update.wgsl?raw';
import cellsWgsl from '../shaders/cells.wgsl?raw';
import glyphsWgsl from '../shaders/glyphs.wgsl?raw';
import bloomWgsl from '../shaders/bloom.wgsl?raw';
import { parseRendererString, webglRendererString } from '../gpu-name';
import {
  BackendUnavailableError,
  type GpuBackend,
  type GpuInfo,
  type GpuPreference,
  type Renderer,
} from '../types';
import { WebGpuRenderer } from './renderer';

export const SCENE_FORMAT: GPUTextureFormat = 'rgba16float';
export const SOURCE_FORMAT: GPUTextureFormat = 'rgba8unorm';

const SOURCE_EXTERNAL = /* wgsl */ `
@group(0) @binding(1) var srcTex: texture_external;
fn sampleSource(uv: vec2f) -> vec4f { return textureSampleBaseClampToEdge(srcTex, srcSampler, uv); }
`;
const SOURCE_TEXTURE = /* wgsl */ `
@group(0) @binding(1) var srcTex: texture_2d<f32>;
fn sampleSource(uv: vec2f) -> vec4f { return textureSampleLevel(srcTex, srcSampler, uv, 0.0); }
`;

export interface WebGpuPipelines {
  synthetic: GPURenderPipeline;
  prepareExternal: GPUComputePipeline;
  prepareTexture: GPUComputePipeline;
  rainUpdate: GPUComputePipeline;
  cells: GPUComputePipeline;
  glyphs: GPURenderPipeline;
  bloomPrefilter: GPURenderPipeline;
  bloomDown: GPURenderPipeline;
  bloomUp: GPURenderPipeline;
  composite: GPURenderPipeline;
}

export class WebGpuBackend implements GpuBackend {
  readonly linearSampler: GPUSampler;
  private readonly renderers = new Set<Renderer>();
  lost = false;

  private constructor(
    readonly device: GPUDevice,
    readonly info: GpuInfo,
    readonly canvasFormat: GPUTextureFormat,
    readonly pipelines: WebGpuPipelines,
  ) {
    this.linearSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });
  }

  static async create(preference: GpuPreference): Promise<WebGpuBackend> {
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      throw new BackendUnavailableError('webgpu', ['webgpu-missing']);
    }
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: preference });
    if (!adapter) throw new BackendUnavailableError('webgpu', ['webgpu-no-adapter']);

    const timestamps = adapter.features.has('timestamp-query');
    const requiredFeatures: GPUFeatureName[] = timestamps ? ['timestamp-query'] : [];
    const device = await adapter.requestDevice({
      requiredFeatures,
      requiredLimits: {
        maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
      },
    });

    device.addEventListener('uncapturederror', (event) => {
      console.error('[GLYPHFORGE][WebGPU]', (event as GPUUncapturedErrorEvent).error.message);
    });

    const ai = adapter.info;
    const webglName = webglRendererString(preference);
    const vendor = ai.vendor || '';
    // Firefox hides WebGPU adapter info (empty vendor); its WebGL string is a generalized model name.
    const sameVendor =
      webglName !== null && (vendor === '' || webglName.toLowerCase().includes(vendor.toLowerCase()));
    const parsed = sameVendor && webglName ? parseRendererString(webglName) : null;
    const gpuName =
      ai.description || parsed?.name || [ai.vendor, ai.architecture, ai.device].filter(Boolean).join(' ');
    const nameHidden = !ai.description && parsed !== null && parsed.hidden;

    const info: GpuInfo = {
      backend: 'webgpu',
      gpuName,
      nameHidden,
      vendor,
      architecture: ai.architecture || '',
      description: ai.description || '',
      timestamps,
      maxTextureSize: device.limits.maxTextureDimension2D,
      preference,
      features: [...adapter.features].map(String).sort(),
    };

    const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    const pipelines = await createPipelines(device, canvasFormat);
    const backend = new WebGpuBackend(device, info, canvasFormat, pipelines);
    void device.lost.then((reason) => {
      backend.lost = true;
      // 'destroyed' = we called device.destroy() ourselves (backend switch, unmount) — not an error.
      if (reason.reason !== 'destroyed') console.error('[GLYPHFORGE][WebGPU] device lost:', reason.message);
    });
    return backend;
  }

  createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer {
    const renderer = new WebGpuRenderer(this, canvas, () => this.renderers.delete(renderer));
    this.renderers.add(renderer);
    return renderer;
  }

  destroy(): void {
    for (const r of [...this.renderers]) r.destroy();
    this.device.destroy();
  }
}

async function compile(device: GPUDevice, label: string, code: string): Promise<GPUShaderModule> {
  const module = device.createShaderModule({ label, code });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  for (const m of info.messages) {
    const where = `${label}:${m.lineNum}:${m.linePos}`;
    if (m.type === 'error') console.error(`[WGSL] ${where} ${m.message}`);
    else console.warn(`[WGSL] ${where} ${m.message}`);
  }
  if (errors.length > 0) {
    throw new Error(
      `Shader "${label}" failed to compile: ${errors[0]!.message} (line ${errors[0]!.lineNum})`,
    );
  }
  return module;
}

async function createPipelines(device: GPUDevice, canvasFormat: GPUTextureFormat): Promise<WebGpuPipelines> {
  const [synthetic, prepExt, prepTex, rain, cells, glyphs, bloom] = await Promise.all([
    compile(device, 'synthetic', commonWgsl + syntheticWgsl),
    compile(device, 'prepare-external', commonWgsl + SOURCE_EXTERNAL + prepareWgsl),
    compile(device, 'prepare-texture', commonWgsl + SOURCE_TEXTURE + prepareWgsl),
    compile(device, 'rain-update', commonWgsl + rainUpdateWgsl),
    compile(device, 'cells', commonWgsl + cellsWgsl),
    compile(device, 'glyphs', commonWgsl + glyphsWgsl),
    compile(device, 'bloom', commonWgsl + bloomWgsl),
  ]);

  const renderPipeline = (
    label: string,
    module: GPUShaderModule,
    fragment: string,
    format: GPUTextureFormat,
    blend?: GPUBlendState,
  ) =>
    device.createRenderPipelineAsync({
      label,
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: fragment, targets: [{ format, ...(blend ? { blend } : {}) }] },
      primitive: { topology: 'triangle-list' },
    });
  const computePipeline = (label: string, module: GPUShaderModule) =>
    device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'main' } });

  const additive: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  };

  const [
    syntheticP,
    prepareExternal,
    prepareTexture,
    rainUpdate,
    cellsP,
    glyphsP,
    bloomPrefilter,
    bloomDown,
    bloomUp,
    composite,
  ] = await Promise.all([
    renderPipeline('synthetic', synthetic, 'fs', SOURCE_FORMAT),
    computePipeline('prepare-external', prepExt),
    computePipeline('prepare-texture', prepTex),
    computePipeline('rain-update', rain),
    computePipeline('cells', cells),
    renderPipeline('glyphs', glyphs, 'fs', SCENE_FORMAT),
    renderPipeline('bloom-prefilter', bloom, 'fsPrefilter', SCENE_FORMAT),
    renderPipeline('bloom-down', bloom, 'fsDown', SCENE_FORMAT),
    renderPipeline('bloom-up', bloom, 'fsUp', SCENE_FORMAT, additive),
    renderPipeline('composite', bloom, 'fsComposite', canvasFormat),
  ]);

  return {
    synthetic: syntheticP,
    prepareExternal,
    prepareTexture,
    rainUpdate,
    cells: cellsP,
    glyphs: glyphsP,
    bloomPrefilter,
    bloomDown,
    bloomUp,
    composite,
  };
}
