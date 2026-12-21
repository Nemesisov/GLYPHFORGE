import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CharsetId } from '../../core/charsets/presets';
import { defaultSettings } from '../../core/settings/defaults';
import { flowLoopSeconds } from '../../core/look/flow';
import type {
  ColorMode,
  FlowDirection,
  FlowWave,
  GlyphMode,
  RainDirection,
  SubjectBackground,
  SubjectMode,
} from '../../core/settings/types';
import { MAX_COLUMNS, MIN_COLUMNS } from '../../core/layout/grid';
import { strings } from '../../i18n';
import { aiMasker } from '../../subject/ai-mask';
import { useAppStore } from '../../state/app-store';
import { useSettingsStore } from '../../state/settings-store';
import { Slider } from '../components/Slider';
import { Button, ColorField, Section, Select, TextField, Toggle } from '../components/controls';
import { getEngine } from '../engine-ref';
import { loadUrl, openFilePicker, startSynthetic, startWebcam } from '../source-actions';
import { PresetsSection } from './PresetsSection';

const D = defaultSettings();
const S = strings;

const RAMP_CHARSETS: CharsetId[] = [
  'standard',
  'detailed',
  'simple',
  'letters',
  'numbers',
  'symbols',
  'binary',
  'hex',
  'blocks',
  'box',
  'katakana',
  'dots',
  'slashes',
  'squares',
  'custom',
];
const charsetOptions = RAMP_CHARSETS.map((id) => ({ value: id, label: S.characters.charsets[id] }));

/** Dev-only test inputs served by the Vite dev server from /reference and /test-media (never bundled). */
const TEST_IMAGES = [
  ['01-dither-skull-magenta-cyan.png', '01 · skull'],
  ['02-glowing-ascii-figure.png', '02 · figure'],
  ['03-glitch-pixel-face.png', '03 · face'],
  ['04-ascii-portrait-paper.png', '04 · portrait'],
] as const;
const TEST_VIDEOS = [
  ['test-1080p30.mp4', '1080p30 H.264'],
  ['test-1080p60.mp4', '1080p60 H.264'],
  ['test-2160p30.mp4', '4K30 H.264'],
  ['test-2160p60.mp4', '4K60 H.264'],
  ['test-1080p30.webm', '1080p30 VP9'],
] as const;

type CamRes = 'r720' | 'r1080' | 'r2160';
const CAM_SIZES: Record<CamRes, [number, number]> = {
  r720: [1280, 720],
  r1080: [1920, 1080],
  r2160: [3840, 2160],
};

function SourceSection() {
  const source = useAppStore((s) => s.source);
  const loading = useAppStore((s) => s.sourceLoading);
  const paused = useAppStore((s) => s.paused);
  const [camRes, setCamRes] = useState<CamRes>('r2160');

  return (
    <Section title={S.sections.source}>
      <Button variant="primary" onClick={openFilePicker} title={S.source.openFileHint}>
        {S.source.openFile}
      </Button>
      <div className="button-row">
        <Button onClick={() => void startSynthetic(1920, 1080)} title={S.source.syntheticHint}>
          {S.source.synthetic1080}
        </Button>
        <Button onClick={() => void startSynthetic(3840, 2160)} title={S.source.syntheticHint}>
          {S.source.synthetic4k}
        </Button>
      </div>
      <div className="button-row">
        <Select
          label={S.source.webcamResolution}
          value={camRes}
          options={(Object.keys(CAM_SIZES) as CamRes[]).map((k) => ({
            value: k,
            label: S.source.resolutions[k],
          }))}
          onChange={setCamRes}
        />
        <Button onClick={() => void startWebcam(...CAM_SIZES[camRes])}>{S.source.webcam}</Button>
      </div>
      {import.meta.env.DEV && (
        <>
          <div className="control-label subtle">{S.source.testImages}</div>
          <div className="chip-row">
            {TEST_IMAGES.map(([file, label]) => (
              <button
                key={file}
                type="button"
                className="chip"
                onClick={() => void loadUrl(`/reference/${file}`, file, 'image')}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="control-label subtle">{S.source.testVideos}</div>
          <div className="chip-row">
            {TEST_VIDEOS.map(([file, label]) => (
              <button
                key={file}
                type="button"
                className="chip"
                onClick={() => void loadUrl(`/test-media/large/${file}`, file, 'video')}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="source-info">
        <span className="control-label">{S.source.current}</span>
        <span className="source-name">
          {loading
            ? S.common.loading
            : source
              ? `${source.name} · ${source.width}×${source.height}`
              : S.source.nothing}
        </span>
      </div>
      <Toggle
        label={S.source.pause}
        checked={paused}
        onChange={(v) => {
          useAppStore.getState().set({ paused: v });
          const e = getEngine();
          if (e) e.paused = v;
        }}
      />
    </Section>
  );
}

function CharactersSection() {
  const c = useSettingsStore((s) => s.settings.characters);
  const patch = useSettingsStore((s) => s.patch);
  return (
    <Section title={S.sections.characters}>
      <Select<GlyphMode>
        label={S.characters.mode}
        tooltip={S.characters.modeHint}
        value={c.mode}
        options={(['ramp', 'braille', 'halfBlocks'] as const).map((m) => ({
          value: m,
          label: S.characters.modes[m],
        }))}
        onChange={(mode) => patch('characters', { mode })}
      />
      <Select<CharsetId>
        label={S.characters.charset}
        tooltip={S.characters.charsetHint}
        value={c.charset}
        options={charsetOptions}
        disabled={c.mode !== 'ramp'}
        onChange={(charset) => patch('characters', { charset })}
      />
      {c.mode === 'ramp' && c.charset === 'custom' && (
        <TextField
          label={S.characters.customChars}
          tooltip={S.characters.customCharsHint}
          placeholder={S.characters.customCharsPlaceholder}
          value={c.customChars}
          onChange={(customChars) => patch('characters', { customChars })}
        />
      )}
      <Toggle
        label={S.characters.invert}
        tooltip={S.characters.invertHint}
        checked={c.invert}
        onChange={(invert) => patch('characters', { invert })}
      />
      <DitherToggle />
    </Section>
  );
}

function DitherToggle() {
  const dither = useSettingsStore((s) => s.settings.adjust.dither);
  const patch = useSettingsStore((s) => s.patch);
  return (
    <Toggle
      label={S.characters.dither}
      tooltip={S.characters.ditherHint}
      checked={dither}
      onChange={(v) => patch('adjust', { dither: v })}
    />
  );
}

function AdjustSection() {
  const a = useSettingsStore((s) => s.settings.adjust);
  const patch = useSettingsStore((s) => s.patch);
  const d = D.adjust;
  return (
    <Section title={S.sections.adjustments}>
      <Slider
        label={S.adjust.intensity}
        tooltip={S.adjust.intensityHint}
        value={a.intensity}
        min={-1}
        max={1}
        defaultValue={d.intensity}
        onChange={(intensity) => patch('adjust', { intensity })}
      />
      <Slider
        label={S.adjust.columns}
        tooltip={S.adjust.columnsHint}
        value={a.columns}
        min={MIN_COLUMNS}
        max={MAX_COLUMNS}
        step={1}
        digits={0}
        defaultValue={d.columns}
        onChange={(columns) => patch('adjust', { columns: Math.round(columns) })}
      />
      <Slider
        label={S.adjust.brightness}
        tooltip={S.adjust.brightnessHint}
        value={a.brightness}
        min={-1}
        max={1}
        defaultValue={d.brightness}
        onChange={(brightness) => patch('adjust', { brightness })}
      />
      <Slider
        label={S.adjust.contrast}
        tooltip={S.adjust.contrastHint}
        value={a.contrast}
        min={0}
        max={3}
        defaultValue={d.contrast}
        onChange={(contrast) => patch('adjust', { contrast })}
      />
      <Slider
        label={S.adjust.gamma}
        tooltip={S.adjust.gammaHint}
        value={a.gamma}
        min={0.2}
        max={5}
        defaultValue={d.gamma}
        onChange={(gamma) => patch('adjust', { gamma })}
      />
      <Slider
        label={S.adjust.exposure}
        tooltip={S.adjust.exposureHint}
        value={a.exposure}
        min={-3}
        max={3}
        defaultValue={d.exposure}
        unit="EV"
        onChange={(exposure) => patch('adjust', { exposure })}
      />
      <Slider
        label={S.adjust.saturation}
        tooltip={S.adjust.saturationHint}
        value={a.saturation}
        min={0}
        max={2}
        defaultValue={d.saturation}
        onChange={(saturation) => patch('adjust', { saturation })}
      />
      <Slider
        label={S.adjust.threshold}
        tooltip={S.adjust.thresholdHint}
        value={a.threshold}
        min={0}
        max={1}
        defaultValue={d.threshold}
        onChange={(threshold) => patch('adjust', { threshold })}
      />
    </Section>
  );
}

function ColorSection() {
  const c = useSettingsStore((s) => s.settings.color);
  const patch = useSettingsStore((s) => s.patch);
  return (
    <Section title={S.sections.color}>
      <Select<ColorMode>
        label={S.color.mode}
        tooltip={S.color.modeHint}
        value={c.mode}
        options={(['mono', 'gradient', 'original'] as const).map((m) => ({
          value: m,
          label: S.color.modes[m],
        }))}
        onChange={(mode) => patch('color', { mode })}
      />
      {c.mode === 'mono' && (
        <ColorField
          label={S.color.foreground}
          tooltip={S.color.foregroundHint}
          value={c.foreground}
          onChange={(foreground) => patch('color', { foreground })}
        />
      )}
      {c.mode === 'gradient' && (
        <>
          <ColorField
            label={S.color.highlight}
            tooltip={S.color.highlightHint}
            value={c.highlight}
            onChange={(highlight) => patch('color', { highlight })}
          />
          <ColorField
            label={S.color.midtone}
            tooltip={S.color.midtoneHint}
            value={c.midtone}
            onChange={(midtone) => patch('color', { midtone })}
          />
          <ColorField
            label={S.color.shadow}
            tooltip={S.color.shadowHint}
            value={c.shadow}
            onChange={(shadow) => patch('color', { shadow })}
          />
          <div
            className="gradient-preview"
            aria-hidden="true"
            style={{ background: `linear-gradient(90deg, ${c.shadow}, ${c.midtone}, ${c.highlight})` }}
          />
        </>
      )}
      <Toggle
        label={S.color.transparent}
        tooltip={S.color.transparentHint}
        checked={c.transparent}
        onChange={(transparent) => patch('color', { transparent })}
      />
      {!c.transparent && (
        <ColorField
          label={S.color.background}
          tooltip={S.color.backgroundHint}
          value={c.background}
          onChange={(background) => patch('color', { background })}
        />
      )}
    </Section>
  );
}

function SubjectSection() {
  const sj = useSettingsStore((s) => s.settings.subject);
  const patch = useSettingsStore((s) => s.patch);
  const d = D.subject;
  const T = S.subject;
  const on = sj.mode !== 'off';
  const ai = useSyncExternalStore(
    (fn) => aiMasker.subscribe(fn),
    () => aiMasker.state,
  );
  // Also covers AI mode restored from autosave or a preset.
  useEffect(() => {
    if (sj.mode === 'ai' && aiMasker.state === 'idle') void aiMasker.load();
  }, [sj.mode]);
  return (
    <Section title={S.sections.subject} defaultOpen={false}>
      <Select<SubjectMode>
        label={T.mode}
        tooltip={T.modeHint}
        value={sj.mode}
        options={(['off', 'ai', 'luma', 'color', 'alpha'] as const).map((v) => ({
          value: v,
          label: T.modes[v],
        }))}
        onChange={(mode) => {
          if (mode === 'ai') void aiMasker.load();
          patch('subject', { mode });
        }}
      />
      {sj.mode === 'ai' && (
        <>
          <p className={`hint${ai === 'error' ? ' is-error' : ''}`} role="status">
            {ai === 'error' ? T.aiError(aiMasker.error) : ai === 'ready' ? T.aiReady : T.aiLoading}{' '}
            {ai === 'error' && (
              <button type="button" className="link-button" onClick={() => void aiMasker.load()}>
                {T.aiRetry}
              </button>
            )}
          </p>
          <Slider
            label={T.confidence}
            tooltip={T.confidenceHint}
            value={sj.confidence}
            min={0.05}
            max={0.95}
            defaultValue={d.confidence}
            onChange={(confidence) => patch('subject', { confidence })}
          />
          <p className="hint">{T.aiNote}</p>
        </>
      )}
      {(sj.mode === 'luma' || sj.mode === 'alpha') && (
        <Slider
          label={sj.mode === 'alpha' ? T.alphaThreshold : T.threshold}
          tooltip={sj.mode === 'alpha' ? T.alphaThresholdHint : T.thresholdHint}
          value={sj.threshold}
          min={0}
          max={1}
          defaultValue={d.threshold}
          onChange={(threshold) => patch('subject', { threshold })}
        />
      )}
      {sj.mode === 'color' && (
        <>
          <ColorField
            label={T.keyColor}
            tooltip={T.keyColorHint}
            value={sj.keyColor}
            onChange={(keyColor) => patch('subject', { keyColor })}
          />
          <Slider
            label={T.tolerance}
            tooltip={T.toleranceHint}
            value={sj.tolerance}
            min={0}
            max={1}
            defaultValue={d.tolerance}
            onChange={(tolerance) => patch('subject', { tolerance })}
          />
        </>
      )}
      {on && (
        <>
          <Slider
            label={T.softness}
            tooltip={T.softnessHint}
            value={sj.softness}
            min={0}
            max={0.5}
            defaultValue={d.softness}
            onChange={(softness) => patch('subject', { softness })}
          />
          <Toggle
            label={T.invert}
            tooltip={T.invertHint}
            checked={sj.invert}
            onChange={(invert) => patch('subject', { invert })}
          />
          <Select<SubjectBackground>
            label={T.background}
            value={sj.background}
            options={(['empty', 'dimmed'] as const).map((v) => ({ value: v, label: T.backgrounds[v] }))}
            onChange={(background) => patch('subject', { background })}
          />
          {sj.background === 'dimmed' && (
            <Slider
              label={T.dim}
              tooltip={T.dimHint}
              value={sj.dim}
              min={0}
              max={1}
              defaultValue={d.dim}
              onChange={(dim) => patch('subject', { dim })}
            />
          )}
        </>
      )}
    </Section>
  );
}

function FlowSection() {
  const f = useSettingsStore((s) => s.settings.flow);
  const patch = useSettingsStore((s) => s.patch);
  const d = D.flow;
  const loop = flowLoopSeconds(f);
  return (
    <Section title={S.sections.flow} defaultOpen={false}>
      <Toggle
        label={S.flow.enabled}
        tooltip={S.flow.enabledHint}
        checked={f.enabled}
        onChange={(enabled) => {
          const st = useSettingsStore.getState();
          const cur = st.settings;
          if (enabled && cur.color.mode !== 'gradient') {
            // One undo step for both changes: flow needs the gradient colors.
            st.replace({ ...cur, flow: { ...cur.flow, enabled }, color: { ...cur.color, mode: 'gradient' } });
          } else {
            patch('flow', { enabled });
          }
        }}
      />
      <Slider
        label={S.flow.speed}
        tooltip={S.flow.speedHint}
        value={f.speed}
        min={0}
        max={2}
        step={0.01}
        defaultValue={d.speed}
        onChange={(speed) => patch('flow', { speed })}
      />
      {loop !== null && <p className="hint">{S.flow.loop(loop.toFixed(loop < 10 ? 2 : 1))}</p>}
      <Select<FlowDirection>
        label={S.flow.direction}
        value={f.direction}
        options={(['right', 'left', 'down', 'up', 'diagonal', 'radial'] as const).map((v) => ({
          value: v,
          label: S.flow.directions[v],
        }))}
        onChange={(direction) => patch('flow', { direction })}
      />
      <Select<FlowWave>
        label={S.flow.wave}
        value={f.wave}
        options={(['sine', 'triangle', 'sawtooth'] as const).map((v) => ({
          value: v,
          label: S.flow.waves[v],
        }))}
        onChange={(wave) => patch('flow', { wave })}
      />
      <Slider
        label={S.flow.scale}
        tooltip={S.flow.scaleHint}
        value={f.scale}
        min={0.25}
        max={8}
        step={0.05}
        defaultValue={d.scale}
        onChange={(scale) => patch('flow', { scale })}
      />
      <Slider
        label={S.flow.amount}
        tooltip={S.flow.amountHint}
        value={f.amount}
        min={0}
        max={1}
        defaultValue={d.amount}
        onChange={(amount) => patch('flow', { amount })}
      />
    </Section>
  );
}

function RainSection() {
  const r = useSettingsStore((s) => s.settings.rain);
  const patch = useSettingsStore((s) => s.patch);
  const d = D.rain;
  return (
    <Section title={S.sections.rain}>
      <Toggle
        label={S.rain.enabled}
        tooltip={S.rain.enabledHint}
        checked={r.enabled}
        onChange={(enabled) => patch('rain', { enabled })}
      />
      <Slider
        label={S.rain.speed}
        tooltip={S.rain.speedHint}
        value={r.speed}
        min={1}
        max={80}
        step={0.5}
        digits={1}
        defaultValue={d.speed}
        onChange={(speed) => patch('rain', { speed })}
      />
      <Slider
        label={S.rain.density}
        tooltip={S.rain.densityHint}
        value={r.density}
        min={0.02}
        max={1}
        defaultValue={d.density}
        onChange={(density) => patch('rain', { density })}
      />
      <Slider
        label={S.rain.trail}
        tooltip={S.rain.trailHint}
        value={r.trailLength}
        min={2}
        max={80}
        step={1}
        digits={0}
        defaultValue={d.trailLength}
        onChange={(trailLength) => patch('rain', { trailLength })}
      />
      <Slider
        label={S.rain.mutation}
        tooltip={S.rain.mutationHint}
        value={r.mutationRate}
        min={0}
        max={30}
        step={0.5}
        digits={1}
        defaultValue={d.mutationRate}
        onChange={(mutationRate) => patch('rain', { mutationRate })}
      />
      <Slider
        label={S.rain.settle}
        tooltip={S.rain.settleHint}
        value={r.settle}
        min={0}
        max={1}
        defaultValue={d.settle}
        onChange={(settle) => patch('rain', { settle })}
      />
      <Slider
        label={S.rain.headGlow}
        tooltip={S.rain.headGlowHint}
        value={r.headBrightness}
        min={0.5}
        max={4}
        defaultValue={d.headBrightness}
        onChange={(headBrightness) => patch('rain', { headBrightness })}
      />
      <ColorField
        label={S.rain.headColor}
        tooltip={S.rain.headColorHint}
        value={r.headColor}
        onChange={(headColor) => patch('rain', { headColor })}
      />
      <ColorField
        label={S.rain.trailColor}
        tooltip={S.rain.trailColorHint}
        value={r.trailColor}
        onChange={(trailColor) => patch('rain', { trailColor })}
      />
      <Select<RainDirection>
        label={S.rain.direction}
        value={r.direction}
        options={(['down', 'up', 'left', 'right'] as const).map((v) => ({
          value: v,
          label: S.rain.directions[v],
        }))}
        onChange={(direction) => patch('rain', { direction })}
      />
      <Select<CharsetId>
        label={S.rain.charset}
        value={r.charset}
        options={charsetOptions}
        onChange={(charset) => patch('rain', { charset })}
      />
    </Section>
  );
}

function GlowSection() {
  const b = useSettingsStore((s) => s.settings.bloom);
  const patch = useSettingsStore((s) => s.patch);
  const d = D.bloom;
  return (
    <Section title={S.sections.glow}>
      <Toggle
        label={S.glow.enabled}
        tooltip={S.glow.enabledHint}
        checked={b.enabled}
        onChange={(enabled) => patch('bloom', { enabled })}
      />
      <Slider
        label={S.glow.strength}
        tooltip={S.glow.strengthHint}
        value={b.strength}
        min={0}
        max={3}
        defaultValue={d.strength}
        onChange={(strength) => patch('bloom', { strength })}
      />
      <Slider
        label={S.glow.radius}
        tooltip={S.glow.radiusHint}
        value={b.radius}
        min={0}
        max={1}
        defaultValue={d.radius}
        onChange={(radius) => patch('bloom', { radius })}
      />
      <Slider
        label={S.glow.threshold}
        tooltip={S.glow.thresholdHint}
        value={b.threshold}
        min={0}
        max={1.5}
        defaultValue={d.threshold}
        onChange={(threshold) => patch('bloom', { threshold })}
      />
    </Section>
  );
}

export function LeftPanel() {
  return (
    <aside className="panel panel-left" aria-label={S.sections.source}>
      <SourceSection />
      <PresetsSection />
      <SubjectSection />
      <CharactersSection />
      <AdjustSection />
      <ColorSection />
      <FlowSection />
      <RainSection />
      <GlowSection />
    </aside>
  );
}
