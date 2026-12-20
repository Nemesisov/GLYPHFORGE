import { useEffect, useRef, useState, type DragEvent, type PointerEvent, type WheelEvent } from 'react';
import { Engine } from '../../engine/engine';
import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { getSettings, useSettingsStore } from '../../state/settings-store';
import { describeBackendError } from '../backend-errors';
import { getEngine, setEngine } from '../engine-ref';
import { loadFile, openFilePicker, startSynthetic, startWebcam } from '../source-actions';
import { naturalCellCss, ZOOM_STEP, zoomActions } from '../view-actions';
import { VideoBar } from './VideoBar';

const S = strings.stage;
export function Stage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const source = useAppStore((s) => s.source);
  const status = useAppStore((s) => s.backendStatus);
  const sourceError = useAppStore((s) => s.sourceError);
  const backendError = useAppStore((s) => s.backendError);
  const choice = useAppStore((s) => s.backendChoice);
  const preference = useAppStore((s) => s.gpuPreference);
  const pan = useAppStore((s) => s.pan);
  const zoomed = useAppStore((s) => s.zoomed);
  const stats = useAppStore((s) => s.stats);
  const transparent = useSettingsStore((s) => s.settings.color.transparent);

  // Create the engine once.
  useEffect(() => {
    const host = hostRef.current;
    const stage = stageRef.current;
    if (!host || !stage) return;
    const engine = new Engine(host, getSettings);
    setEngine(engine);
    engine.onStats = (stats) => useAppStore.getState().set({ stats });
    const ro = new ResizeObserver(() => {
      const r = stage.getBoundingClientRect();
      engine.setViewSize(r.width - 32, r.height - 32, window.devicePixelRatio || 1);
    });
    ro.observe(stage);
    return () => {
      ro.disconnect();
      engine.destroy();
      setEngine(null);
    };
  }, []);

  // (Re)start the GPU backend when the choice changes.
  useEffect(() => {
    let cancelled = false;
    const set = useAppStore.getState().set;
    const start = async () => {
      const engine = getEngine();
      if (!engine) return;
      set({ backendStatus: 'starting', backendError: null });
      try {
        const info = await engine.init(choice, preference);
        if (cancelled) return;
        set({ gpuInfo: info, backendStatus: 'ready' });
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        set({ backendStatus: 'error', backendError: describeBackendError(err) });
      }
    };
    void start();
    return () => {
      cancelled = true;
    };
  }, [choice, preference]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void loadFile(file);
  };

  const anchorOf = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  };

  const onWheel = (e: WheelEvent) => {
    if (!source) return;
    zoomActions.step(e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, anchorOf(e.clientX, e.clientY));
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!zoomed || e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    useAppStore.getState().set({ pan: { x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y } });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const natural = naturalCellCss();
  const pct = stats?.layout ? Math.round(((getEngine()?.displayedCellCss ?? 0) / natural) * 100) : 100;

  return (
    <main
      ref={stageRef}
      className={`stage${dragging ? ' is-dragging' : ''}${zoomed ? ' is-zoomed' : ''}${transparent ? ' is-transparent' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title={zoomed ? S.panHint : undefined}
    >
      <div ref={hostRef} className="stage-host" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }} />
      {status === 'starting' && <div className="stage-message">{S.starting}</div>}
      {status === 'error' && backendError && (
        <div className="stage-message is-error" role="alert">
          {strings.perf.error(backendError)}
        </div>
      )}
      {status === 'ready' && !source && (
        <div className="stage-empty">
          <div className="stage-empty-icon" aria-hidden="true">
            ⇣
          </div>
          <div className="stage-empty-title">{S.emptyTitle}</div>
          <div className="stage-empty-hint">{S.emptyHint}</div>
          <div className="stage-empty-actions">
            <button type="button" className="btn btn-primary" onClick={openFilePicker}>
              {strings.topbar.open}
            </button>
            <button type="button" className="btn btn-default" onClick={() => void startWebcam(1920, 1080)}>
              {strings.source.webcam}
            </button>
            <button type="button" className="btn btn-default" onClick={() => void startSynthetic(1920, 1080)}>
              {S.demo}
            </button>
          </div>
        </div>
      )}
      {source && (
        <div className="stage-toolbar" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn btn-ghost"
            title={S.zoomOut}
            aria-label={S.zoomOut}
            onClick={() => zoomActions.step(1 / ZOOM_STEP)}
          >
            −
          </button>
          <span className="zoom-label" aria-live="polite">
            {S.zoomLabel(pct)}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            title={S.zoomIn}
            aria-label={S.zoomIn}
            onClick={() => zoomActions.step(ZOOM_STEP)}
          >
            +
          </button>
          <button
            type="button"
            className={`btn btn-ghost${zoomed ? '' : ' is-active'}`}
            title={S.zoomFitHint}
            onClick={zoomActions.fit}
          >
            {S.zoomFit}
          </button>
          <button type="button" className="btn btn-ghost" title={S.zoom100Hint} onClick={zoomActions.natural}>
            {S.zoom100}
          </button>
        </div>
      )}
      {source?.kind === 'video' && <VideoBar />}
      {sourceError && (
        <div
          className="toast is-error"
          role="alert"
          onClick={() => useAppStore.getState().set({ sourceError: null })}
        >
          {sourceError}
        </div>
      )}
      {dragging && <div className="drop-overlay">{S.emptyTitle}</div>}
    </main>
  );
}
