'use client';

import { useEffect, useRef, useState } from 'react';
import { ResponsiveContainer, AreaChart, Area } from 'recharts';
import { Icon } from './icons';

/**
 * Stat tile. `spark` is an optional series of numbers (per-day trend) rendered
 * as a small area sparkline beside the value; `meter` (0–100) renders a
 * progress bar under the value instead.
 */
export function Kpi({ label, value, unit, sub, chip, chipTone = 'good', icon, iconColor, spark, sparkColor, meter }) {
  return (
    <div className="kpi">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className="kpi-ico" style={iconColor ? { color: iconColor } : undefined}>
          <Icon name={icon} size={15} />
        </span>
      </div>
      <div className="kpi-mid">
        <div className="kpi-value">
          {value}
          {unit && <span className="unit">{unit}</span>}
        </div>
        {spark && spark.length > 1 && (
          <div className="kpi-spark">
            <Sparkline data={spark} color={sparkColor} />
          </div>
        )}
      </div>
      {meter !== undefined && meter !== null && (
        <div className="meter"><div className="meter-fill" style={{ width: `${Math.min(100, Math.max(0, meter))}%` }} /></div>
      )}
      <div className="kpi-sub">
        {chip && <span className={`chip ${chipTone}`}>{chip}</span>}
        {chip && sub && ' '}
        {sub}
      </div>
    </div>
  );
}

export function Sparkline({ data, color = '#6366f1' }) {
  const points = data.map((v, i) => ({ i, v: v === null || v === undefined ? 0 : Number(v) }));
  const id = useRef(`spk${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 2, right: 1, left: 1, bottom: 1 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.75}
          fill={`url(#${id})`} isAnimationActive={false} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Animated count-up for the hero figure. */
export function useCountUp(target, duration = 700) {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current;
    const to = Number(target) || 0;
    if (from === to) { setDisplay(to); return; }
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return display;
}

/** Segmented control (used for the platform filter). */
export function Segmented({ value, onChange, options, ariaLabel }) {
  return (
    <div className="seg" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          className={`seg-item ${value === o.value ? 'active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.dot && <span className={`seg-dot ${o.dot}`} />}
          {o.label}
        </button>
      ))}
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
            style={{ width: 9, height: 9, borderRadius: 3, background: p.color || p.fill }}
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
