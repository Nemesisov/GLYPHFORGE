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

  it('drops unknown enum values and malformed colors', () => {
    const s = migrateSettings({
      characters: { mode: 'sideways', charset: 'custom', customChars: ' .oO@' },
      color: { mode: 'gradient', shadow: 'red', highlight: '#ABCDEF' },
      rain: { direction: 'diagonal', charset: 'nope' },
    });
    const d = defaultSettings();
    expect(s.characters.mode).toBe(d.characters.mode);
    expect(s.characters.charset).toBe('custom');
    expect(s.characters.customChars).toBe(' .oO@');
    expect(s.color.mode).toBe('gradient');
    expect(s.color.shadow).toBe(d.color.shadow);
    expect(s.color.highlight).toBe('#ABCDEF');
    expect(s.rain.direction).toBe(d.rain.direction);
    expect(s.rain.charset).toBe(d.rain.charset);
  });

  it('fills in fields added after a settings file was saved', () => {
    const old = { characters: { mode: 'braille' }, adjust: { columns: 120 }, color: { mode: 'mono' } };
    const s = migrateSettings(old);
    expect(s.adjust.intensity).toBe(0);
    expect(s.adjust.dither).toBe(false);
    expect(s.color.transparent).toBe(false);
    expect(s.characters.mode).toBe('braille');
  });
  it('accepts the AI subject mode and rejects unknown ones', () => {
    expect(migrateSettings({ subject: { mode: 'ai', confidence: 0.7 } }).subject).toMatchObject({
      mode: 'ai',
      confidence: 0.7,
    });
    expect(migrateSettings({ subject: { mode: 'magic' } }).subject.mode).toBe('off');
  });
});
