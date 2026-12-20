import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../settings/defaults';
import { migrateSettings } from '../settings/migrate';
import { BUILTIN_PRESETS, builtinPresetSettings } from './builtin';
import { cleanPresetName, parsePresetFile, toPresetFile } from './file';

describe('built-in presets', () => {
  it('have unique ids and the four reference looks', () => {
    const ids = BUILTIN_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['neonDither', 'glowFigure', 'whitePixels', 'inkOnPaper'] as const)
      expect(ids).toContain(id);
  });

  it('produce fully valid settings (nothing dropped by validation)', () => {
    for (const p of BUILTIN_PRESETS) {
      const s = builtinPresetSettings(p.id);
      expect(migrateSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
      // Every override survived validation.
      for (const [section, values] of Object.entries(p.overrides)) {
        for (const [k, v] of Object.entries(values as object)) {
          expect(
            (s as unknown as Record<string, Record<string, unknown>>)[section]![k],
            `${p.id}.${section}.${k}`,
          ).toEqual(v);
        }
      }
    }
  });

  it('default preset equals the defaults', () => {
    expect(builtinPresetSettings('default')).toEqual(defaultSettings());
  });
});

describe('preset files', () => {
  it('round-trip', () => {
    const s = builtinPresetSettings('inkOnPaper');
    const r = parsePresetFile(toPresetFile('  My   look ', s), 'x');
    expect(r).toEqual({ ok: true, name: 'My look', settings: s });
  });

  it('accept a bare settings object', () => {
    const r = parsePresetFile(JSON.stringify({ adjust: { columns: 77 } }), 'imported');
    expect(r.ok && r.settings.adjust.columns).toBe(77);
    expect(r.ok && r.name).toBe('imported');
  });

  it('reject garbage', () => {
    expect(parsePresetFile('{nope', 'x')).toEqual({ ok: false, error: 'json' });
    expect(parsePresetFile('[1,2]', 'x')).toEqual({ ok: false, error: 'format' });
    expect(parsePresetFile('{"hello":1}', 'x')).toEqual({ ok: false, error: 'format' });
  });

  it('cleans names', () => {
    expect(cleanPresetName('a'.repeat(100))).toHaveLength(48);
  });
});
