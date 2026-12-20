import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Engine } from '../../engine/engine';
import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { getSettings } from '../../state/settings-store';
import { getEngine, setEngine } from '../engine-ref';
import { describeBackendError } from '../backend-errors';
import { loadFile, startSynthetic } from '../source-actions';

export function Stage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const source = useAppStore((s) => s.source);
  const status = useAppStore((s) => s.backendStatus);
  const sourceError = useAppStore((s) => s.sourceError);
  const backendError = useAppStore((s) => s.backendError);
  const choice = useAppStore((s) => s.backendChoice);
  const preference = useAppStore((s) => s.gpuPreference);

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
        // Default source so the prototype shows something immediately.
        if (!engine.currentSource) await startSynthetic(1920, 1080);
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

  return (
    <main
      ref={stageRef}
      className={`stage${dragging ? ' is-dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <div ref={hostRef} className="stage-host" />
      {status === 'starting' && <div className="stage-message">{strings.stage.starting}</div>}
      {status === 'error' && backendError && (
        <div className="stage-message is-error" role="alert">
          {strings.perf.error(backendError)}
        </div>
      )}
      {status === 'ready' && !source && (
        <div className="stage-empty">
          <div className="stage-empty-title">{strings.stage.emptyTitle}</div>
          <div className="stage-empty-hint">{strings.stage.emptyHint}</div>
        </div>
      )}
      {sourceError && (
        <div
          className="toast is-error"
          role="alert"
          onClick={() => useAppStore.getState().set({ sourceError: null })}
        >
          {sourceError}
        </div>
      )}
      {dragging && <div className="drop-overlay">{strings.stage.emptyTitle}</div>}
    </main>
  );
}
