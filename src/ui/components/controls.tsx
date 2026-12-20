import { useId, useState, type ReactNode } from 'react';
import { isHexColor } from '../../core/color/hex';
import { strings } from '../../i18n';

export function Section({
  title,
  children,
  defaultOpen = true,
  actions,
  id: sectionId,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  actions?: ReactNode;
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section id={sectionId} className={`section${open ? ' is-open' : ''}`}>
      <header className="section-header">
        <button
          type="button"
          className="section-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span className="section-caret" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          {title}
        </button>
        {actions}
      </header>
      {open && (
        <div id={id} className="section-body">
          {children}
        </div>
      )}
    </section>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  tooltip,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  tooltip?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="control" title={tooltip}>
      <label htmlFor={id} className="control-label">
        {label}
      </label>
      <select
        id={id}
        className="select"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  tooltip,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  tooltip?: string;
}) {
  const id = useId();
  return (
    <div className="control control-row toggle" title={tooltip}>
      <label htmlFor={id} className="control-label">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className={`switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
        <span className="sr-only">{checked ? strings.common.on : strings.common.off}</span>
      </button>
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  tooltip,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  tooltip?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="control control-row color-field" title={tooltip}>
      <label htmlFor={id} className="control-label">
        {label}
      </label>
      <span className="color-inputs">
        <input
          id={id}
          type="color"
          className="swatch"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          type="text"
          className="hex-input"
          aria-label={strings.color.hexLabel(label)}
          value={draft ?? value}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null && isHexColor(draft)) {
              const h = draft.trim().replace(/^#?/, '#');
              onChange(h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h.toLowerCase());
            }
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </span>
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  tooltip,
  placeholder,
  maxLength = 256,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  tooltip?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="control text-field" title={tooltip}>
      <label htmlFor={id} className="control-label">
        {label}
      </label>
      <input
        id={id}
        type="text"
        className="text-input"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = 'default',
  disabled,
  title,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'ghost';
  disabled?: boolean;
  title?: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button type={type} className={`btn btn-${variant}`} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}
