import { useCallback, useEffect, useRef, useState } from 'react';
import { ASPECT_IDS, fixedFrameSize, type AspectId } from '../../core/layout/aspect';
import { flowLoopSeconds } from '../../core/look/flow';
import { DEFAULT_TEXT_FORMAT, DISCORD_LIMIT, countChars, formatText } from '../../core/text-export/format';
import { cellsToLines, type CellSnapshot } from '../../core/text-export/plain';
import { cellsToAnsi, cellsToHtml, cellsToSvg } from '../../core/text-export/rich';
import { cellAspectOf } from '../../engine/frame-layout';
import { hasWebCodecs } from '../../export/capabilities';
import { MAX_GIF_SECONDS, MAX_GIF_SIDE } from '../../export/gif-timing';
import type { ExportCodec, ExportSource, VideoExportResult } from '../../export/video-export';
import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { getSettings, useSettingsStore } from '../../state/settings-store';
import { Button, Section, Select, Toggle } from '../components/controls';
import { getEngine } from '../engine-ref';
import { useSaveFile } from '../use-save-file';

const S = strings.exportPanel;
type RichOpts = { background: string; transparent: boolean };
type Tab = 'text' | 'image' | 'video';

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg === 'aborted') return S.cancelled;
  if (msg === 'unsupported') return S.unsupported;
  if (msg === 'no-video-track') return S.noVideoTrack;
  return S.failed(msg);
}

/** File name base: source name without extension, e.g. "portrait-glyphforge". */
function baseName(): string {
  const name = getEngine()?.currentSource?.name ?? 'art';
  const stem = name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^\w.-]+/g, '-')
    .slice(0, 60);
  return `${stem || 'art'}-glyphforge`;
}

export function ExportPanel() {
  const [tab, setTab] = useState<Tab>('text');
  const source = useAppStore((s) => s.source);
  const sourceKey = source ? `${source.kind}:${source.name}:${source.width}x${source.height}` : '';
  return (
    <Section title={strings.sections.export} id="export-section">
      <div className="tabs" role="tablist" aria-label={strings.sections.export}>
        {(['text', 'image', 'video'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tab${tab === t ? ' is-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {S.tabs[t]}
          </button>
        ))}
      </div>
      {!source ? (
        <p className="hint">{S.noSource}</p>
      ) : tab === 'text' ? (
        // Re-mount (and re-read / clear old results) when another source is loaded.
        <TextExport key={sourceKey} />
      ) : tab === 'image' ? (
        <ImageExport />
      ) : (
        <VideoExport key={sourceKey} />
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ text

function TextExport() {
  const [lines, setLines] = useState<string[] | null>(null);
  const [snap, setSnap] = useState<CellSnapshot | null>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [fmt, setFmt] = useState(DEFAULT_TEXT_FORMAT);
  const [msg, setMsg] = useState<string | null>(null);
  const saver = useSaveFile();

  /** GPU readback of the current frame's characters (only on request, never per frame). */
  const read = useCallback(
    () =>
      (getEngine()?.readCells() ?? Promise.reject(new Error('no engine'))).then(
        (snap) => {
          setSnap(snap);
          setLines(cellsToLines(snap));
          setSize([snap.cols, snap.rows]);
          setMsg(null);
        },
        (err: unknown) => setMsg(errorText(err)),
      ),
    [],
  );

  // Read when the tab opens (retrying while a just-loaded source renders its first frame);
  // afterwards only via the button.
  useEffect(() => {
    let live = true;
    let tries = 0;
    const attempt = () => {
      const engine = getEngine();
      if (!engine) return;
      engine.readCells().then(
        (snap) => {
          if (!live) return;
          setSnap(snap);
          setLines(cellsToLines(snap));
          setSize([snap.cols, snap.rows]);
          setMsg(null);
        },
        (err: unknown) => {
          if (!live) return;
          if (++tries < 20) setTimeout(attempt, 100);
          else setMsg(errorText(err));
        },
      );
    };
    attempt();
    return () => {
      live = false;
    };
  }, []);
  const refresh = read;

  const text = lines ? formatText(lines, fmt) : '';
  const n = countChars(text);

  return (
    <div className="export-tab">
      <Button onClick={() => void refresh()} title={S.refreshHint}>
        {S.refresh}
      </Button>
      <textarea
        className="text-preview"
        aria-label={S.textLabel}
        readOnly
        wrap="off"
        spellCheck={false}
        value={text}
      />
      <p className="hint">{S.chars(n, size[0], size[1])}</p>
      {n > DISCORD_LIMIT && <p className="hint is-warning">{S.overDiscord}</p>}
      <Toggle
        label={S.trim}
        tooltip={S.trimHint}
        checked={fmt.trimRight}
        onChange={(trimRight) => setFmt({ ...fmt, trimRight })}
      />
      <Toggle
        label={S.codeBlock}
        tooltip={S.codeBlockHint}
        checked={fmt.codeBlock}
        onChange={(codeBlock) => setFmt({ ...fmt, codeBlock })}
      />
      <Toggle
        label={S.crlf}
        tooltip={S.crlfHint}
        checked={fmt.lineEnding === '\r\n'}
        onChange={(v) => setFmt({ ...fmt, lineEnding: v ? '\r\n' : '\n' })}
      />
      <div className="button-row">
        <Button
          variant="primary"
          disabled={!lines}
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => setMsg(S.copied(n)),
              () => setMsg(S.copyFailed),
            );
          }}
        >
          {S.copy}
        </Button>
        <Button
          disabled={!lines}
          onClick={() =>
            void saver.save(new Blob([text], { type: 'text/plain;charset=utf-8' }), {
              name: `${baseName()}.txt`,
              filterName: strings.fileTypes.txt,
              extensions: ['txt'],
            })
          }
        >
          {S.saveTxt}
        </Button>
      </div>
      <p className="hint">
        <strong>{S.colorTitle}</strong> — {S.colorHint}
      </p>
      <div className="button-row">
        {(
          [
            ['html', S.saveHtml, (c: CellSnapshot, o: RichOpts) => cellsToHtml(c, o), 'text/html'],
            [
              'svg',
              S.saveSvg,
              (c: CellSnapshot, o: RichOpts) => cellsToSvg(c, o, cellAspectOf(getSettings())),
              'image/svg+xml',
            ],
            ['ans', S.saveAnsi, (c: CellSnapshot, o: RichOpts) => cellsToAnsi(c, o), 'text/plain'],
          ] as const
        ).map(([ext, label, build, mime]) => (
          <Button
            key={ext}
            disabled={!snap}
            onClick={() => {
              if (!snap) return;
              const { color } = getSettings();
              const body = build(snap, { background: color.background, transparent: color.transparent });
              void saver.save(new Blob([body], { type: `${mime};charset=utf-8` }), {
                name: `${baseName()}.${ext}`,
                filterName: strings.fileTypes[ext === 'ans' ? 'ansi' : ext],
                extensions: [ext],
              });
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {(msg ?? saver.message) && (
        <p className="hint" role="status">
          {msg ?? saver.message}
        </p>
      )}
    </div>
  );
}

/** Frame shape picker shared by image and video export. */
function ShapeSelect(props: { value: AspectId; onChange: (v: AspectId) => void; disabled?: boolean }) {
  return (
    <>
      <Select<AspectId>
        label={S.shape}
        value={props.value}
        options={ASPECT_IDS.map((v) => ({ value: v, label: S.shapes[v] }))}
        onChange={props.onChange}
        {...(props.disabled !== undefined ? { disabled: props.disabled } : {})}
      />
      {props.value !== 'source' && <p className="hint">{S.shapeHint}</p>}
    </>
  );
}

// ------------------------------------------------------------------ image

type ImageSize = 's1920' | 's3840' | 's7680';
const IMAGE_SIDE: Record<ImageSize, number> = { s1920: 1920, s3840: 3840, s7680: 7680 };

function ImageExport() {
  const [size, setSize] = useState<ImageSize>('s3840');
  const [shape, setShape] = useState<AspectId>('source');
  const settingsTransparent = useSettingsStore((s) => s.settings.color.transparent);
  // null = follow the Color & background setting.
  const [override, setOverride] = useState<boolean | null>(null);
  const transparent = override ?? settingsTransparent;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const saver = useSaveFile();
  const source = useAppStore((s) => s.source);

  useEffect(() => {
    let live = true;
    void import('../../export/image-export').then(({ imageSize }) => {
      if (live && source)
        setDims(
          fixedFrameSize(shape, IMAGE_SIDE[size]) ??
            imageSize(getSettings(), source.width, source.height, IMAGE_SIDE[size]),
        );
    });
    return () => {
      live = false;
    };
  }, [size, shape, source]);

  const run = async () => {
    const engine = getEngine();
    const backend = engine?.gpuBackend;
    const frame = engine?.currentSource?.frame();
    if (!engine || !backend || !frame) return;
    setBusy(true);
    setMsg(null);
    try {
      const { exportPng, imageSize } = await import('../../export/image-export');
      const base = getSettings();
      const settings = { ...base, color: { ...base.color, transparent } };
      const { width, height } =
        fixedFrameSize(shape, IMAGE_SIDE[size]) ??
        imageSize(settings, frame.width, frame.height, IMAGE_SIDE[size]);
      const blob = await exportPng({ backend, settings, frame, width, height, time: engine.time });
      await saver.save(blob, {
        name: `${baseName()}.png`,
        filterName: strings.fileTypes.png,
        extensions: ['png'],
      });
    } catch (err) {
      setMsg(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="export-tab">
      <Select<ImageSize>
        label={S.size}
        value={size}
        options={(['s1920', 's3840', 's7680'] as const).map((v) => ({ value: v, label: S.sizes[v] }))}
        onChange={setSize}
      />
      <ShapeSelect value={shape} onChange={setShape} />
      {dims && <p className="hint">{S.dims(dims.width, dims.height)}</p>}
      <Toggle
        label={S.transparent}
        tooltip={S.transparentHint}
        checked={transparent}
        onChange={setOverride}
      />
      <Button variant="primary" disabled={busy} onClick={() => void run()}>
        {busy ? S.working : S.savePng}
      </Button>
      {(msg ?? saver.message) && (
        <p className="hint" role="status">
          {msg ?? saver.message}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ video

type GifSize = 'g480' | 'g640' | 'g800' | 'g1080';
const GIF_SIDE: Record<GifSize, number> = { g480: 480, g640: 640, g800: 800, g1080: 1080 };
type VideoSize = 'v1280' | 'v1920' | 'v2560' | 'v3840';
const VIDEO_SIDE: Record<VideoSize, number> = { v1280: 1280, v1920: 1920, v2560: 2560, v3840: 3840 };
type LengthId = 'full' | 'loop' | '5' | '10' | '20' | '30' | '60';
const SECONDS = ['5', '10', '20', '30', '60'] as const;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

function VideoExport() {
  const source = useAppStore((s) => s.source);
  const flow = useSettingsStore((s) => s.settings.flow);
  const colorMode = useSettingsStore((s) => s.settings.color.mode);
  const rainOn = useSettingsStore((s) => s.settings.rain.enabled);
  const transparent = useSettingsStore((s) => s.settings.color.transparent);
  // An animated image loops on its own length; otherwise a seamless gradient-flow loop.
  const loopSec = source?.loopSeconds ?? (colorMode === 'gradient' ? flowLoopSeconds(flow) : null);
  const kind = source?.kind;
  const isFile = kind === 'video';
  const isLive = kind === 'webcam';

  const [size, setSize] = useState<VideoSize>('v1920');
  const [shape, setShape] = useState<AspectId>('source');
  const [fps, setFps] = useState<'30' | '60'>('30');
  const [codec, setCodec] = useState<ExportCodec | 'gif'>('avc');
  const [gifSize, setGifSize] = useState<GifSize>('g640');
  const [gifFps, setGifFps] = useState<'10' | '15' | '20'>('15');
  const [gifResult, setGifResult] = useState<{ blob: Blob; bytes: number; frames: number } | null>(null);
  const [length, setLength] = useState<LengthId>('10');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<VideoExportResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const saver = useSaveFile();

  // Keep the length choice valid for the current source.
  const lengthIds: LengthId[] = [
    ...(isFile ? (['full'] as const) : []),
    ...(loopSec !== null && !isFile && !isLive ? (['loop'] as const) : []),
    ...SECONDS,
  ];
  const len: LengthId = lengthIds.includes(length) ? length : lengthIds[0]!;
  // GIF cannot record the webcam; fall back to MP4 if the source changes to it.
  const webCodecs = hasWebCodecs();
  // Without WebCodecs (Firefox) only GIF from an image works: no video decoding or encoding needed.
  const gifOnly = !webCodecs && !isFile && !isLive;
  const fmt: ExportCodec | 'gif' = gifOnly ? 'gif' : codec === 'gif' && isLive ? 'avc' : codec;

  if (!webCodecs && !gifOnly) return <p className="hint">{S.noWebCodecs}</p>;

  const run = async () => {
    const engine = getEngine();
    const backend = engine?.gpuBackend;
    const cur = engine?.currentSource;
    if (!engine || !backend || !cur) return;
    setMsg(null);
    setResult(null);
    setGifResult(null);
    let src: ExportSource | null = null;
    if (cur.kind === 'video' && cur.input) {
      const file = typeof cur.input === 'string' ? await (await fetch(cur.input)).blob() : cur.input;
      src = { kind: 'file', file };
    } else if (cur.kind === 'webcam' && cur.video) {
      src = { kind: 'live', video: cur.video };
    } else if (cur.kind === 'synthetic') {
      src = { kind: 'synthetic', width: cur.width, height: cur.height };
    } else {
      const frame = cur.frame();
      if (frame)
        src = { kind: 'image', frame, ...(cur.frameAt ? { frameAt: (t: number) => cur.frameAt!(t) } : {}) };
    }
    if (!src) return;

    const durationSec =
      len === 'full' ? Number.POSITIVE_INFINITY : len === 'loop' ? (loopSec ?? 10) : Number(len);
    const { imageSize } = await import('../../export/image-export');
    const settings = getSettings();
    const isGif = fmt === 'gif';
    const side = isGif ? Math.min(MAX_GIF_SIDE, GIF_SIDE[gifSize]) : VIDEO_SIDE[size];
    const outFps = isGif ? Number(gifFps) : Number(fps);
    const d = fixedFrameSize(shape, side) ?? imageSize(settings, cur.width, cur.height, side);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProgress([0, 1]);
    try {
      if (isGif && src.kind !== 'live') {
        const { exportGif } = await import('../../export/gif-export');
        const gifSource = src;
        const g = await engine.withLoopSuspended(() =>
          exportGif({
            backend,
            settings,
            source: gifSource,
            width: even(d.width),
            height: even(d.height),
            fps: outFps,
            durationSec: Math.min(durationSec, MAX_GIF_SECONDS),
            transparent: settings.color.transparent,
            signal: ctrl.signal,
            onProgress: (done, total) => {
              if (done % 2 === 0 || done === total) setProgress([done, total]);
            },
          }),
        );
        setGifResult({ blob: g.blob, bytes: g.bytes, frames: g.frames });
        return;
      }
      // Loaded on demand: the muxer library is large.
      const { exportVideo } = await import('../../export/video-export');
      const r = await engine.withLoopSuspended(() =>
        exportVideo({
          backend,
          settings,
          source: src,
          width: even(d.width),
          height: even(d.height),
          fps: outFps,
          durationSec,
          codec: fmt as ExportCodec,
          signal: ctrl.signal,
          onProgress: (done, total) => {
            if (done % 5 === 0 || done === total) setProgress([done, total]);
          },
        }),
      );
      setResult(r);
    } catch (err) {
      setMsg(errorText(err));
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const sourceText = isFile ? S.sourceFile(source?.name ?? '') : isLive ? S.sourceLive : S.sourceStill;

  return (
    <div className="export-tab">
      <p className="hint">
        <strong>{S.sourceLabel}:</strong> {sourceText}
      </p>
      {!isFile && !isLive && !rainOn && loopSec === null && <p className="hint is-warning">{S.stillHint}</p>}
      <Select<LengthId>
        label={S.length}
        value={len}
        options={lengthIds.map((v) => ({
          value: v,
          label:
            v === 'full'
              ? S.lengths.full
              : v === 'loop'
                ? S.lengths.loop((loopSec ?? 0).toFixed(2))
                : S.lengths.seconds(Number(v)),
        }))}
        onChange={setLength}
        disabled={busy}
      />
      {fmt === 'gif' ? (
        <>
          <Select<GifSize>
            label={S.videoSize}
            value={gifSize}
            options={(['g480', 'g640', 'g800', 'g1080'] as const).map((v) => ({
              value: v,
              label: S.gifSizes[v],
            }))}
            onChange={setGifSize}
            disabled={busy}
          />
          <ShapeSelect value={shape} onChange={setShape} disabled={busy} />
          <Select<'10' | '15' | '20'>
            label={S.fps}
            value={gifFps}
            options={[
              { value: '10', label: '10' },
              { value: '15', label: '15' },
              { value: '20', label: '20' },
            ]}
            onChange={setGifFps}
            disabled={busy}
          />
        </>
      ) : (
        <>
          <Select<VideoSize>
            label={S.videoSize}
            value={size}
            options={(['v1280', 'v1920', 'v2560', 'v3840'] as const).map((v) => ({
              value: v,
              label: S.videoSizes[v],
            }))}
            onChange={setSize}
            disabled={busy}
          />
          <ShapeSelect value={shape} onChange={setShape} disabled={busy} />
          <Select<'30' | '60'>
            label={S.fps}
            value={fps}
            options={[
              { value: '30', label: '30' },
              { value: '60', label: '60' },
            ]}
            onChange={setFps}
            disabled={busy}
          />
        </>
      )}
      <Select<ExportCodec | 'gif'>
        label={S.codec}
        value={fmt}
        options={[
          ...(gifOnly ? [] : (['avc', 'vp9', 'av1'] as const).map((v) => ({ value: v, label: S.codecs[v] }))),
          ...(isLive ? [] : [{ value: 'gif' as const, label: S.gifOption }]),
        ]}
        onChange={setCodec}
        disabled={busy}
      />
      {gifOnly && <p className="hint">{S.gifOnlyNote}</p>}
      {fmt === 'gif' && <p className="hint">{S.gifNote}</p>}
      {fmt === 'gif' && len === 'full' && <p className="hint">{S.gifTooLong(MAX_GIF_SECONDS)}</p>}
      {transparent && fmt !== 'gif' && <p className="hint">{S.alphaNote}</p>}
      {!busy ? (
        <Button variant="primary" onClick={() => void run()}>
          {S.start}
        </Button>
      ) : (
        <>
          <progress
            className="progress"
            max={progress[1]}
            value={Math.min(progress[0], progress[1])}
            aria-label={isLive ? S.recording : S.progress(progress[0], progress[1])}
          />
          <p className="progress-text">{isLive ? S.recording : S.progress(progress[0], progress[1])}</p>
          <Button onClick={() => abortRef.current?.abort()}>{S.cancel}</Button>
        </>
      )}
      {msg && (
        <p className="hint is-error" role="alert">
          {msg}
        </p>
      )}
      {gifResult && (
        <div className="export-result">
          <p className="hint">{S.gifDone((gifResult.bytes / 1e6).toFixed(1), gifResult.frames)}</p>
          <Button
            variant="primary"
            onClick={() =>
              void saver.save(gifResult.blob, {
                name: `${baseName()}.gif`,
                filterName: strings.fileTypes.gif,
                extensions: ['gif'],
              })
            }
          >
            {S.saveGif}
          </Button>
          {saver.message && <p className="hint">{saver.message}</p>}
        </div>
      )}
      {result && (
        <div className="export-result">
          <p className="hint">
            {S.done((result.bytes / 1e6).toFixed(1), result.realtime.toFixed(2))} ·{' '}
            {S.hardware(result.hardware)}
          </p>
          <Button
            variant="primary"
            onClick={() =>
              void saver.save(result.blob, {
                name: `${baseName()}.${result.extension}`,
                filterName: strings.fileTypes[result.extension],
                extensions: [result.extension],
              })
            }
          >
            {S.saveVideo}
          </Button>
          {saver.message && <p className="hint">{saver.message}</p>}
        </div>
      )}
    </div>
  );
}
