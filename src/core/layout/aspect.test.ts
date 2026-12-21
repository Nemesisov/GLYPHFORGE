import { describe, expect, it } from 'vitest';
import { ASPECT_IDS, fixedFrameSize } from './aspect';

describe('fixedFrameSize', () => {
  it('returns null for the source shape', () => {
    expect(fixedFrameSize('source', 1920)).toBeNull();
  });
  it('makes 9:16 portrait with the long side on the height', () => {
    expect(fixedFrameSize('9:16', 1920)).toEqual({ width: 1080, height: 1920 });
  });
  it('makes 16:9 landscape with the long side on the width', () => {
    expect(fixedFrameSize('16:9', 1920)).toEqual({ width: 1920, height: 1080 });
  });
  it('makes 4:5 and 1:1', () => {
    expect(fixedFrameSize('4:5', 1350)).toEqual({ width: 1080, height: 1350 });
    expect(fixedFrameSize('1:1', 1080)).toEqual({ width: 1080, height: 1080 });
  });
  it('lists every id', () => {
    expect(ASPECT_IDS).toHaveLength(5);
  });
});
