'use client';

import { Icon } from './icons';

export function Kpi({ label, value, unit, sub, chip, chipTone = 'good', icon, iconColor }) {
  return (
    <div className="kpi">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className="kpi-ico" style={iconColor ? { color: iconColor } : undefined}>
          <Icon name={icon} size={17} />
        </span>
      </div>
      <div className="kpi-value">
        {value}
        {unit && <span className="unit">{unit}</span>}
      </div>
      <div className="kpi-sub">
        {chip && <span className={`chip ${chipTone}`}>{chip}</span>}
        {chip && sub && ' '}
        {sub}
      </div>
    </div>
  );
}

export function ChartTooltip({ active, payload, label, suffix }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="tt">
      {label !== undefined && <div className="tt-label">{label}</div>}
      {payload.map((p, i) => (
        <div className="tt-row" key={i}>
          <span
            className="swatch"
            style={{ width: 10, height: 10, borderRadius: 3, background: p.color || p.fill }}
          />
          <span>
            {p.name}: <strong>{fmtNum(p.value)}</strong>
            {suffix || ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <div className="item" key={it.label}>
          <span className="swatch" style={{ background: it.color }} />
          {it.label}
        </div>
      ))}
    </div>
  );
}

export function fmtNum(n) {
  if (n === null || n === undefined) return '—';
  const num = Number(n);
  if (Number.isNaN(num)) return String(n);
  return num.toLocaleString('en-US');
}

// IA = violet, EZ = indigo (mirrors the extension icon colors); Unknown = gray.
export function PlatformBadge({ platform }) {
  const key = platform === 'IA' || platform === 'EZ' ? platform.toLowerCase() : 'unknown';
  return <span className={`pbadge ${key}`}>{platform || 'Unknown'}</span>;
}

export function DecisionBadge({ decision }) {
  const map = {
    matched: { cls: 'matched', label: 'Matched' },
    accept: { cls: 'accepted', label: 'Accepted' },
    reject: { cls: 'rejected', label: 'Rejected' },
  };
  const d = map[decision] || { cls: 'unknown', label: decision || '—' };
  return <span className={`dbadge ${d.cls}`}>{d.label}</span>;
}

/** Renders an answer value that may be a string or an array (multi-select). */
export function AnswerValue({ value }) {
  if (value === null || value === undefined || value === '') {
    return <span className="ans-empty">—</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="ans-empty">—</span>;
    return (
      <span className="ans-chips">
        {value.map((v, i) => (
          <span className="ans-chip" key={i}>{String(v)}</span>
        ))}
      </span>
    );
  }
  return <span>{String(value)}</span>;
}

export function Select({ value, onChange, options, ariaLabel }) {
  return (
    <div className="select-wrap">
      <select
        className="select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="select-caret">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  );
}
