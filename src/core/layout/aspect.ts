/**
 * Output frame shapes for export ("social size presets"). `source` keeps the art's own
 * proportions; the others give a fixed frame and the art is centred (contain-fit) inside it.
 */
export type AspectId = 'source' | '9:16' | '4:5' | '1:1' | '16:9';

export const ASPECT_IDS: readonly AspectId[] = ['source', '9:16', '4:5', '1:1', '16:9'];

const RATIOS: Record<Exclude<AspectId, 'source'>, readonly [number, number]> = {
  '9:16': [9, 16],
  '4:5': [4, 5],
  '1:1': [1, 1],
  '16:9': [16, 9],
};

/** Width and height (long side = `longSide`) of a fixed-ratio frame; null for `source`. */
export function fixedFrameSize(id: AspectId, longSide: number): { width: number; height: number } | null {
  if (id === 'source') return null;
  const [rw, rh] = RATIOS[id];
  const side = Math.max(2, Math.round(longSide));
  return rw >= rh
    ? { width: side, height: Math.max(1, Math.round((side * rh) / rw)) }
    : { width: Math.max(1, Math.round((side * rw) / rh)), height: side };
}
