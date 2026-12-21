/**
 * Application (non-preset) state: backend, GPU info, current source, live stats, errors.
 */
import { create } from 'zustand';
import type { EngineStats } from '../engine/engine';
import type { BackendChoice } from '../gpu/detect';
import type { GpuInfo, GpuPreference } from '../gpu/types';
import type { SourceKind } from '../media/sources';

export interface SourceInfo {
  kind: SourceKind;
  name: string;
  width: number;
  height: number;
  /** Animated images: length of one animation loop in seconds. */
  loopSeconds?: number;
}

interface AppState {
  backendChoice: BackendChoice;
  gpuPreference: GpuPreference;
  gpuInfo: GpuInfo | null;
  backendStatus: 'idle' | 'starting' | 'ready' | 'error';
  backendError: string | null;
  source: SourceInfo | null;
  sourceLoading: boolean;
  sourceError: string | null;
  stats: EngineStats | null;
  paused: boolean;
  /** Canvas view: false = fit to window; pan offset in CSS pixels when zoomed. */
  zoomed: boolean;
  pan: { x: number; y: number };
  set: (values: Partial<Omit<AppState, 'set'>>) => void;
}

export const useAppStore = create<AppState>()((set) => ({
  backendChoice: 'auto',
  gpuPreference: 'high-performance',
  gpuInfo: null,
  backendStatus: 'idle',
  backendError: null,
  source: null,
  sourceLoading: false,
  sourceError: null,
  stats: null,
  paused: false,
  zoomed: false,
  pan: { x: 0, y: 0 },
  set: (values) => set(values),
}));
