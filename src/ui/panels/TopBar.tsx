import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { gpuLabel } from '../gpu-label';

export function TopBar() {
  const info = useAppStore((s) => s.gpuInfo);
  const stats = useAppStore((s) => s.stats);
  const status = useAppStore((s) => s.backendStatus);
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          ▚▞
        </span>
        <span className="brand-name">{strings.app.name}</span>
        <span className="brand-tagline">{strings.app.tagline}</span>
      </div>
      <span className="badge badge-muted">{strings.app.prototypeBadge}</span>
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
