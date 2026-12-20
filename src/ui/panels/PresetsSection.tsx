import { useMemo, useState } from 'react';
import { BUILTIN_PRESETS, builtinPresetSettings } from '../../core/presets/builtin';
import { cleanPresetName, parsePresetFile, toPresetFile } from '../../core/presets/file';
import type { RenderSettings } from '../../core/settings/types';
import { strings } from '../../i18n';
import { usePresetsStore, type UserPreset } from '../../state/presets-store';
import { getSettings, useSettingsStore } from '../../state/settings-store';
import { Button, Section, TextField } from '../components/controls';
import { useSaveFile } from '../use-save-file';

const S = strings.presets;

const same = (a: RenderSettings, b: RenderSettings) => JSON.stringify(a) === JSON.stringify(b);

/** Built-in looks, the user's own presets, save / import / export. */
export function PresetsSection() {
  const settings = useSettingsStore((s) => s.settings);
  const replace = useSettingsStore((s) => s.replace);
  const mine = usePresetsStore((s) => s.presets);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<{ preset: UserPreset; index: number } | null>(null);
  const saver = useSaveFile();

  const builtins = useMemo(
    () => BUILTIN_PRESETS.map((p) => ({ ...p, settings: builtinPresetSettings(p.id) })),
    [],
  );
  const activeId = useMemo(() => {
    const b = builtins.find((p) => same(p.settings, settings));
    if (b) return b.id;
    return mine.find((p) => same(p.settings, settings))?.id ?? null;
  }, [builtins, mine, settings]);

  const importFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        const r = parsePresetFile(text, cleanPresetName(file.name.replace(/\.json$/i, '')) || 'Imported');
        if (!r.ok) {
          setMsg(S.importFailed(file.name));
          return;
        }
        usePresetsStore.getState().save(r.name, r.settings);
        replace(r.settings);
        setDeleted(null);
        setMsg(S.imported(r.name));
      });
    };
    input.click();
  };

  const exportName =
    cleanPresetName(name) || mine.find((p) => p.id === activeId)?.name || 'glyphforge-preset';

  return (
    <Section title={strings.sections.presets}>
      <div className="control-label">{S.builtinLabel}</div>
      <div className="preset-grid">
        {builtins.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`preset${activeId === p.id ? ' is-active' : ''}`}
            title={`${S.builtinHint[p.id]} ${S.applyHint}`}
            aria-pressed={activeId === p.id}
            onClick={() => replace(p.settings)}
          >
            <span
              className="preset-swatch"
              style={{ background: p.swatch[0], color: p.swatch[1] }}
              aria-hidden="true"
            >
              ▚
            </span>
            {S.builtin[p.id]}
          </button>
        ))}
      </div>

      <div className="control-label">{S.mine}</div>
      {mine.length === 0 ? (
        <p className="hint">{S.none}</p>
      ) : (
        <ul className="preset-list">
          {mine.map((p) => (
            <li key={p.id} className={activeId === p.id ? 'is-active' : undefined}>
              <button
                type="button"
                className="preset-name"
                title={S.applyHint}
                aria-pressed={activeId === p.id}
                onClick={() => replace(p.settings)}
              >
                {p.name}
              </button>
              <button
                type="button"
                className="btn btn-ghost preset-delete"
                title={S.delete(p.name)}
                aria-label={S.delete(p.name)}
                onClick={() => {
                  const index = mine.findIndex((x) => x.id === p.id);
                  const removed = usePresetsStore.getState().remove(p.id);
                  if (removed) {
                    setDeleted({ preset: removed, index });
                    setMsg(null);
                  }
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <TextField
        label={S.name}
        placeholder={S.namePlaceholder}
        value={name}
        maxLength={48}
        onChange={setName}
      />
      <Button
        variant="primary"
        onClick={() => {
          const p = usePresetsStore.getState().save(name || S.namePlaceholder, getSettings());
          setMsg(S.saved(p.name));
          setDeleted(null);
          setName('');
        }}
      >
        {S.save}
      </Button>
      <div className="button-row">
        <Button onClick={importFile}>{S.import}</Button>
        <Button
          onClick={() =>
            void saver.save(
              new Blob([toPresetFile(exportName, getSettings())], { type: 'application/json' }),
              {
                name: `${exportName.replace(/[^\w.-]+/g, '-')}.json`,
                filterName: strings.fileTypes.json,
                extensions: ['json'],
              },
            )
          }
        >
          {S.export}
        </Button>
      </div>
      {deleted && (
        <p className="hint" role="status">
          {S.deleted(deleted.preset.name)}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              usePresetsStore.getState().restore(deleted.preset, deleted.index);
              setDeleted(null);
            }}
          >
            {S.undoDelete}
          </button>
        </p>
      )}
      {!deleted && (msg ?? saver.message) && (
        <p className="hint" role="status">
          {msg ?? saver.message}
        </p>
      )}
    </Section>
  );
}
