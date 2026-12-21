import { describe, expect, it } from 'vitest';
import { gifDelayMs } from './gif-timing';

describe('gifDelayMs', () => {
  it('rounds to whole hundredths of a second', () => {
    expect(gifDelayMs(10)).toBe(100);
    expect(gifDelayMs(20)).toBe(50);
    expect(gifDelayMs(15)).toBe(70);
  });
  it('never goes below 20 ms', () => {
    expect(gifDelayMs(60)).toBe(20);
  });
});
