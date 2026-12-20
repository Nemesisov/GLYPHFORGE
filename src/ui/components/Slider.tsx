import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { strings } from '../../i18n';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Value restored on double-click. */
  defaultValue: number;
  onChange: (value: number) => void;
  tooltip?: string;
  /** Digits shown in the number field. */
  digits?: number;
  unit?: string;
  disabled?: boolean;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

/**
 * Slider with: double-click to reset, number input, keyboard fine-tuning
 * (arrows = 1 step, Shift = 10 steps, Alt = 0.1 step), tooltip.
 */
export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  onChange,
  tooltip,
  digits = 2,
  unit,
  disabled,
}: SliderProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value.toFixed(digits);

  const commitDraft = () => {
    if (draft === null) return;
    const v = Number(draft.replace(',', '.'));
    if (Number.isFinite(v)) onChange(clamp(v, min, max));
    setDraft(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const next = clamp(value + dir * step * mult, min, max);
    onChange(Number(next.toFixed(6)));
  };

  return (
    <div className={`control slider${disabled ? ' is-disabled' : ''}`} title={tooltip}>
      <div className="control-row">
        <label htmlFor={id} className="control-label">
          {label}
        </label>
        <span className="slider-value">
          <input
            className="number-input"
            type="text"
            inputMode="decimal"
            aria-label={label}
            value={shown}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDraft();
              if (e.key === 'Escape') setDraft(null);
            }}
          />
          {unit && <span className="unit">{unit}</span>}
        </span>
      </div>
      <input
        id={id}
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-describedby={tooltip ? `${id}-tip` : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={onKeyDown}
        onDoubleClick={() => onChange(defaultValue)}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      {tooltip && (
        <span id={`${id}-tip`} className="sr-only">
          {tooltip} {strings.common.resetHint}
        </span>
      )}
    </div>
  );
}
