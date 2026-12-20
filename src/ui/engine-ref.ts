/** The single live-preview engine, created by <Stage/>. Panels use it through these helpers. */
import type { Engine } from '../engine/engine';

let current: Engine | null = null;

export function setEngine(engine: Engine | null): void {
  current = engine;
}

export function getEngine(): Engine | null {
  return current;
}
