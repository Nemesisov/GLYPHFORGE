import type { GpuInfo } from '../gpu/types';
import { strings } from '../i18n';

/** Display name of the active GPU, honest about names the browser hides. */
export function gpuLabel(info: GpuInfo): string {
  if (!info.gpuName) return strings.perf.unknownGpu;
  return info.nameHidden ? strings.perf.hiddenGpu(info.gpuName) : info.gpuName;
}
