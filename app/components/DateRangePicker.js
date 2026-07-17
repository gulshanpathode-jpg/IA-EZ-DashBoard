'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

// Today's calendar date in IST as YYYY-MM-DD.
function istToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}
// Add n days to a YYYY-MM-DD string (calendar arithmetic).
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
}

function fmt(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const PRESETS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'all', label: 'All time' },
];

function presetRange(key) {
  const today = istToday();
  switch (key) {
    case 'today': return { from: today, to: today };
    case '7d': return { from: addDays(today, -6), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case 'all': return { from: null, to: null };
    default: return { from: null, to: null };
  }
}

export function labelFor(range) {
  if (range.preset && range.preset !== 'custom') {
    return PRESETS.find((p) => p.key === range.preset)?.label || 'All time';
  }
  if (range.from && range.to) return `${fmt(range.from)} – ${fmt(range.to)}`;
  return 'All time';
}

export default function DateRangePicker({ value, onChange, bounds }) {
  const [open, setOpen] = useState(false);
  const [cFrom, setCFrom] = useState(value.from || bounds?.min || '');
  const [cTo, setCTo] = useState(value.to || bounds?.max || '');
  const ref = useRef(null);

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const pickPreset = (key) => {
    const { from, to } = presetRange(key);
    onChange({ preset: key, from, to });
    setOpen(false);
  };

  const applyCustom = () => {
    if (!cFrom || !cTo) return;
    const from = cFrom <= cTo ? cFrom : cTo;
    const to = cFrom <= cTo ? cTo : cFrom;
    onChange({ preset: 'custom', from, to });
    setOpen(false);
  };

  return (
    <div className="drp" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open}>
        <Icon name="clock" size={15} />
        <span className="drp-label">{labelFor(value)}</span>
        <span className="drp-caret">▾</span>
      </button>

      {open && (
        <div className="drp-pop" role="menu">
          <div className="drp-section-label">Quick ranges</div>
          {PRESETS.map((p) => (
            <button
              key={p.key}
              className={`drp-item ${value.preset === p.key ? 'active' : ''}`}
              onClick={() => pickPreset(p.key)}
            >
              <span>{p.label}</span>
              {value.preset === p.key && <Icon name="check" size={15} />}
            </button>
          ))}

          <div className="drp-divider" />
          <div className="drp-section-label">Custom range</div>
          <div className="drp-custom">
            <label>
              <span>From</span>
              <input
                type="date"
                value={cFrom}
                min={bounds?.min}
                max={bounds?.max}
                onChange={(e) => setCFrom(e.target.value)}
              />
            </label>
            <label>
              <span>To</span>
              <input
                type="date"
                value={cTo}
                min={bounds?.min}
                max={bounds?.max}
                onChange={(e) => setCTo(e.target.value)}
              />
            </label>
            <button className="btn primary drp-apply" onClick={applyCustom} disabled={!cFrom || !cTo}>
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
