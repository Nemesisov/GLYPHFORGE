import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { useSettingsStore } from '../../state/settings-store';
import { gpuLabel } from '../gpu-label';
import { randomizeLook } from '../look-actions';
import { openFilePicker } from '../source-actions';

const T = strings.topbar;

function scrollToExport() {
  const el = document.getElementById('export-section');
  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  el?.querySelector<HTMLButtonElement>('.section-toggle[aria-expanded="false"]')?.click();
}

export function TopBar() {
  const info = useAppStore((s) => s.gpuInfo);
  const stats = useAppStore((s) => s.stats);
  const status = useAppStore((s) => s.backendStatus);
  const canUndo = useSettingsStore((s) => s.canUndo);
  const canRedo = useSettingsStore((s) => s.canRedo);
  const { undo, redo, reset } = useSettingsStore.getState();
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          ▚▞
        </span>
        <span className="brand-name">{strings.app.name}</span>
      </div>
      <nav className="topbar-actions" aria-label={strings.app.name}>
        <button type="button" className="btn btn-ghost" title={T.openHint} onClick={openFilePicker}>
          {T.open}
        </button>
        <span className="topbar-sep" aria-hidden="true" />
        <button type="button" className="btn btn-ghost" title={T.undoHint} disabled={!canUndo} onClick={undo}>
          ↶ {T.undo}
        </button>
        <button type="button" className="btn btn-ghost" title={T.redoHint} disabled={!canRedo} onClick={redo}>
          ↷ {T.redo}
        </button>
        <button type="button" className="btn btn-ghost" title={T.resetHint} onClick={reset}>
          {T.reset}
        </button>
        <button type="button" className="btn btn-ghost" title={T.randomizeHint} onClick={randomizeLook}>
          ⚄ {T.randomize}
        </button>
        <span className="topbar-sep" aria-hidden="true" />
        <button type="button" className="btn btn-ghost" title={T.exportHint} onClick={scrollToExport}>
          {T.export}
        </button>
      </nav>
      <div className="topbar-spacer" />
      <span className={`badge badge-backend is-${info?.backend ?? status}`} title={info?.description}>
        {info
          ? `${strings.perf.backends[info.backend]} · ${gpuLabel(info)}`
          : status === 'error'
            ? strings.perf.error('')
            : strings.perf.starting}
      </span>
      <span className="badge badge-fps" aria-live="off">
        {stats ? strings.common.fps(stats.fps.toFixed(0)) : strings.common.fps('–')}
      </span>
    </header>
  );
}
