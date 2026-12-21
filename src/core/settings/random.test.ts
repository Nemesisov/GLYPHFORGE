import { describe, expect, it } from 'vitest';
import { defaultSettings } from './defaults';
import { migrateSettings } from './migrate';
import { randomSettings, seededRand } from './random';

const HEX = /^#[0-9a-f]{6}$/;

describe('randomSettings', () => {
  it('is deterministic for a seed', () => {
    expect(randomSettings(defaultSettings(), seededRand(7))).toEqual(
      randomSettings(defaultSettings(), seededRand(7)),
    );
    expect(randomSettings(defaultSettings(), seededRand(7))).not.toEqual(
      randomSettings(defaultSettings(), seededRand(8)),
    );
  });

  it('always produces valid settings that survive migration unchanged', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const s = randomSettings(defaultSettings(), seededRand(seed));
      expect(migrateSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
      for (const c of [
        s.color.foreground,
        s.color.shadow,
        s.color.midtone,
        s.color.highlight,
        s.color.background,
      ])
        expect(c, `seed ${seed}`).toMatch(HEX);
      expect(s.adjust.columns).toBeGreaterThanOrEqual(80);
      expect(s.adjust.columns).toBeLessThanOrEqual(220);
      expect(s.color.transparent).toBe(false);
      // flow only together with gradient colours (otherwise it has no visible effect)
      if (s.flow.enabled) expect(s.color.mode).toBe('gradient');
      if (s.characters.charset === 'custom')
        expect([...s.characters.customChars].length).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps things that are not part of the look', () => {
    const base = defaultSettings();
    base.characters.fontFamily = 'Some Font';
    base.subject.keyColor = '#123456';
    const s = randomSettings(base, seededRand(3));
    expect(s.version).toBe(base.version);
    expect(s.characters.fontFamily).toBe('Some Font');
    expect(s.subject.keyColor).toBe('#123456');
  });

  it('covers the option space', () => {
    const seen = {
      mode: new Set<string>(),
      charset: new Set<string>(),
      color: new Set<string>(),
      subject: new Set<string>(),
    };
    let rain = 0;
    let flow = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const s = randomSettings(defaultSettings(), seededRand(seed));
      seen.mode.add(s.characters.mode);
      seen.charset.add(s.characters.charset);
      seen.color.add(s.color.mode);
      seen.subject.add(s.subject.mode);
      if (s.rain.enabled) rain++;
      if (s.flow.enabled) flow++;
    }
    expect(seen.mode.size).toBe(3);
    expect(seen.charset.size).toBeGreaterThanOrEqual(14);
    expect(seen.color.size).toBe(3);
    expect(seen.subject).toEqual(new Set(['off', 'luma', 'ai']));
    expect(rain).toBeGreaterThan(50);
    expect(flow).toBeGreaterThan(50);
  });
});
