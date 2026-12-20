import { describe, expect, it } from 'vitest';
import { defaultSettings } from './defaults';
import { migrateSettings } from './migrate';

describe('migrateSettings', () => {
  it('returns defaults for garbage', () => {
    expect(migrateSettings(null)).toEqual(defaultSettings());
    expect(migrateSettings('x')).toEqual(defaultSettings());
    expect(migrateSettings([1, 2])).toEqual(defaultSettings());
  });

  it('keeps valid values and drops wrong types, NaN and unknown keys', () => {
    const s = migrateSettings({
      adjust: { columns: 99, contrast: 'high', gamma: Number.NaN, extra: 1 },
      bloom: { enabled: false },
      rain: 'nope',
    });
    expect(s.adjust.columns).toBe(99);
    expect(s.adjust.contrast).toBe(1);
    expect(s.adjust.gamma).toBe(1);
    expect('extra' in s.adjust).toBe(false);
    expect(s.bloom.enabled).toBe(false);
    expect(s.rain).toEqual(defaultSettings().rain);
  });

  it('round-trips through JSON', () => {
    const s = defaultSettings();
    s.color.foreground = '#ff00ff';
    s.rain.enabled = true;
    expect(migrateSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});
