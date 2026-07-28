'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Kpi, ChartTooltip, Legend, Segmented, Select, fmtNum, useCountUp } from './components/ui';
import { Icon } from './components/icons';
import Sidebar from './components/Sidebar';
import DateRangePicker, { labelFor } from './components/DateRangePicker';
import RunsTable from './components/RunsTable';
import RunDetail from './components/RunDetail';
import { apiUrl } from '@/lib/apiBase';

// Chart palette — CVD/contrast-validated against each mode's card surface
// (see CLAUDE.md). IA is always violet, EZ always cyan, untagged periwinkle.
const PALETTE = {
  dark: {
    ia: '#8b5cf6', ez: '#0aa2c0', unk: '#7287c9',
    blue: '#3b82f6', amber: '#c47e00', emerald: '#0d9f6e', rose: '#e5484d',
    accent: '#6366f1',
    grid: 'rgba(255,255,255,0.055)', axis: '#566072',
    surface: '#12151c', cursor: 'rgba(255,255,255,0.04)',
  },
  light: {
    ia: '#7c3aed', ez: '#0891b2', unk: '#4a68b0',
    blue: '#2563eb', amber: '#b45309', emerald: '#059669', rose: '#e11d48',
    accent: '#5457e0',
    grid: '#e9eaf0', axis: '#9aa1b0',
    surface: '#ffffff', cursor: 'rgba(21,23,29,0.04)',
  },
};

const DECISION_LABEL = { matched: 'Matched', accept: 'Accepted', reject: 'Rejected' };

function useTheme() {
  const [theme, setTheme] = useState('dark');
  useEffect(() => {
    const t = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    setTheme(t);
  }, []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      const root = document.documentElement;
      if (next === 'light') root.setAttribute('data-theme', 'light');
      else root.removeAttribute('data-theme');
      try { localStorage.setItem('theme', next); } catch (e) {}
      return next;
    });
  }, []);
  return { theme, toggle };
}

function CardHead({ icon, title, sub, action }) {
  return (
    <>
      <div className="card-head">
        <span className="ci"><Icon name={icon} size={15} /></span>
        <h3>{title}</h3>
        {action && <div className="card-head-action">{action}</div>}
      </div>
      <p className="card-sub">{sub}</p>
    </>
  );
}

// Single-line, right-aligned Y-axis tick that truncates long work-code names
// (the old wrapping behaviour left ragged two-line labels). Full name on hover.
function WorkCodeTick({ x, y, payload, fill }) {
  const full = String(payload.value);
  const label = full.length > 24 ? full.slice(0, 23) + '…' : full;
  return (
    <text x={x} y={y} dy="0.32em" textAnchor="end" fontSize={10.5} fill={fill}>
      {label}
      <title>{full}</title>
    </text>
  );
}

function SectionHead({ eyebrow, title, sub }) {
  return (
    <div className="section-head">
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  );
}

function Hero({ totals, accuracy, perDay, range, C }) {
  const runs = useCountUp(totals.totalRuns);
  const lastRun = totals.lastRun
    ? new Date(totals.lastRun).toLocaleString('en-GB', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      })
    : null;
  return (
    <div className="hero">
      <div className="hero-left">
        <div className="hero-label">
          <span className="dot" />
          Runs processed · {labelFor(range)}
        </div>
        <div className="hero-value">
          {fmtNum(runs)}
          <span className="unit">runs</span>
        </div>
        <div className="hero-sub">
          <span className="chip neutral">{fmtNum(totals.uniqueJobs)} jobs</span>
          {accuracy.aiAccuracy !== null && (
            <span className="chip">{accuracy.aiAccuracy.toFixed(1)}% answers kept</span>
          )}
          {lastRun && <span className="mono" style={{ fontSize: 11, color: 'var(--text-3)' }}>last run {lastRun} IST</span>}
        </div>
      </div>
      <div className="hero-chart">
        <div className="hero-chart-cap">Daily volume</div>
        <ResponsiveContainer width="100%" height={128}>
          <AreaChart data={perDay} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
            <defs>
              <linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.accent} stopOpacity={0.30} />
                <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="day"
              stroke={C.axis}
              tick={{ fill: C.axis, fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis hide domain={[0, 'dataMax']} />
            <Tooltip content={<ChartTooltip suffix=" runs" />} />
            <Area
              type="monotone" dataKey="runs" name="Runs"
              stroke={C.accent} strokeWidth={2}
              fill="url(#heroFill)"
              dot={false}
              activeDot={{ r: 4.5, strokeWidth: 2, stroke: C.surface }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// Full-list modal: every work code (form type) with its run count and share.
// Searchable + sortable by name or count.
function WorkCodeModal({ rows, onClose }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('count'); // 'count' | 'name'
  const [dir, setDir] = useState('desc');
  const [pf, setPf] = useState('all'); // 'all' | 'IA' | 'EZ'

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const toggleSort = (key) => {
    if (sort === key) setDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else { setSort(key); setDir(key === 'name' ? 'asc' : 'desc'); }
  };

  // Count shown per row depends on the selected platform.
  const metric = (r) => (pf === 'IA' ? r.ia : pf === 'EZ' ? r.ez : r.count);
  // Denominator for the share column = all runs on the selected platform.
  const platformTotal = useMemo(
    () => rows.reduce((s, r) => s + (pf === 'IA' ? r.ia : pf === 'EZ' ? r.ez : r.count), 0),
    [rows, pf]
  );
  // Work codes that actually have runs on the selected platform.
  const activeTypes = useMemo(
    () => rows.filter((r) => (pf === 'IA' ? r.ia : pf === 'EZ' ? r.ez : r.count) > 0).length,
    [rows, pf]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const val = (r) => (pf === 'IA' ? r.ia : pf === 'EZ' ? r.ez : r.count);
    let out = rows.filter((r) => val(r) > 0);
    if (needle) out = out.filter((r) => r.work_code.toLowerCase().includes(needle));
    out = out.slice().sort((a, b) => {
      const cmp = sort === 'name' ? a.work_code.localeCompare(b.work_code) : val(a) - val(b);
      return dir === 'desc' ? -cmp : cmp;
    });
    return out;
  }, [rows, q, sort, dir, pf]);

  const sortIcon = (key) =>
    sort === key ? <Icon name={dir === 'desc' ? 'arrow-down' : 'arrow-up'} size={12} /> : null;

  return (
    <div className="modal-root" role="dialog" aria-modal="true" aria-label="All work codes">
      <div className="modal-scrim" onClick={onClose} />
      <div className="modal">
        <div className="modal-head">
          <div className="modal-title">
            <h3>All work codes</h3>
            <p className="modal-sub">{fmtNum(activeTypes)} form types · {fmtNum(platformTotal)} runs</p>
          </div>
          <button className="btn icon-only" onClick={onClose} aria-label="Close">
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="modal-tools">
          <div className="input-wrap">
            <Icon name="search" size={15} />
            <input
              className="search"
              placeholder="Filter work codes…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="modal-tools-row">
            <Segmented
              ariaLabel="Platform filter"
              value={pf}
              onChange={setPf}
              options={[
                { value: 'all', label: 'All' },
                { value: 'IA', label: 'IA', dot: 'ia' },
                { value: 'EZ', label: 'EZ', dot: 'ez' },
              ]}
            />
            <span className="row-count">{fmtNum(filtered.length)} of {fmtNum(activeTypes)}</span>
          </div>
        </div>
        <div className="modal-body">
          <table>
            <thead>
              <tr>
                <th className="sortable" onClick={() => toggleSort('name')}>
                  <span className="th-inner">Work code {sortIcon('name')}</span>
                </th>
                <th className="num sortable" onClick={() => toggleSort('count')}>
                  <span className="th-inner">Forms {sortIcon('count')}</span>
                </th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.work_code}>
                  <td className="wc-cell" title={r.work_code}>{r.work_code}</td>
                  <td className="num">{fmtNum(metric(r))}</td>
                  <td className="num">{platformTotal > 0 ? `${((metric(r) / platformTotal) * 100).toFixed(1)}%` : '—'}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', padding: 26, color: 'var(--text-3)' }}>
                    {q ? `No work codes match “${q}”.` : 'No work codes for this platform.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [range, setRange] = useState({ preset: 'all', from: null, to: null });
  const [platform, setPlatform] = useState('all');
  const [workCode, setWorkCode] = useState('all');
  const [detailId, setDetailId] = useState(null);
  const [showAllWorkCodes, setShowAllWorkCodes] = useState(false);
  const { theme, toggle } = useTheme();

  const C = PALETTE[theme];
  const DECISION_COLORS = { matched: C.emerald, accept: C.blue, reject: C.rose };
  const axisProps = {
    stroke: C.axis,
    tick: { fill: C.axis, fontSize: 11 },
    tickLine: false,
    axisLine: { stroke: C.grid },
  };
  // 2px "surface gap" between touching marks (stacked segments / donut slices).
  const gap = { stroke: C.surface, strokeWidth: 1.5 };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (range.from && range.to) {
        p.set('from', range.from);
        p.set('to', range.to);
      }
      if (platform !== 'all') p.set('platform', platform);
      if (workCode !== 'all') p.set('work_code', workCode);
      const qs = p.toString();
      const res = await fetch(apiUrl('/api/metrics') + (qs ? `?${qs}` : ''), { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Request failed');
      setData(json);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [range, platform, workCode]);

  useEffect(() => { load(); }, [load]);

  const runsFilters = useMemo(
    () => ({ from: range.from, to: range.to, platform, workCode }),
    [range, platform, workCode]
  );

  // Per-day stage composition: the two measured stages plus the remainder.
  const stageData = useMemo(() => {
    if (!data) return [];
    return data.perDay.map((d) => {
      const total = Number(d.avg_total) || 0;
      const image = Number(d.avg_image) || 0;
      const qwen = Number(d.avg_qwen) || 0;
      return {
        day: d.day,
        image,
        qwen,
        other: Math.max(0, Math.round((total - image - qwen) * 10) / 10),
      };
    });
  }, [data]);

  if (loading && !data) {
    return (
      <div className="state">
        <div className="spinner" />
        <div>Loading analytics…</div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="state">
        <div className="error-box">
          <strong>Couldn’t load data.</strong>
          <div style={{ marginTop: 8 }}>{error}</div>
        </div>
        <button className="btn" onClick={load}>Retry</button>
      </div>
    );
  }

  const { totals, timing, accuracy, perDay, byHour, platformDist, workCodes, timeHistogram, decisions, sections, photoStats } = data;
  // Full, platform-independent work-code list for the "View all" modal.
  const workCodesAll = data.workCodesAll || workCodes;
  const isEmpty = totals.totalRuns === 0;
  const reviewPct = totals.totalRuns > 0 ? Math.round((totals.reviewedRuns / totals.totalRuns) * 100) : 0;
  const iaCount = platformDist.find((p) => p.platform === 'IA')?.count || 0;
  const ezCount = platformDist.find((p) => p.platform === 'EZ')?.count || 0;
  const unkCount = platformDist.find((p) => p.platform === 'Unknown')?.count || 0;
  // Untagged is an upstream data glitch that should no longer occur (the DB now
  // only stores IA/EZ). Only surface the Untagged control/series if some slip
  // through, or while it's the active filter so the selection can't vanish.
  const showUntagged = unkCount > 0 || platform === 'unknown';
  const avgPhotos = totals.totalRuns > 0 ? Math.round((totals.totalPhotos / totals.totalRuns) * 10) / 10 : 0;
  const avgQuestions = totals.totalRuns > 0 ? Math.round((totals.totalQuestions / totals.totalRuns) * 10) / 10 : 0;

  const PLATFORM_COLORS = { IA: C.ia, EZ: C.ez, Unknown: C.unk };
  const platformPie = platformDist.map((p) => ({
    name: p.platform,
    value: p.count,
    color: PLATFORM_COLORS[p.platform] || C.unk,
  }));
  const decisionPie = decisions.map((d) => ({
    name: DECISION_LABEL[d.decision] || d.decision,
    key: d.decision,
    value: d.count,
    color: DECISION_COLORS[d.decision] || C.unk,
  }));
  // Chart shows the top slice with full names (the axis tick truncates for
  // display); the "View all" modal lists every work code.
  const workCodeData = workCodes.slice(0, 14).map((w) => ({
    work_code: w.work_code,
    count: w.count,
  }));

  const sparks = {
    total: perDay.map((d) => d.avg_total),
    image: perDay.map((d) => d.avg_image),
    qwen: perDay.map((d) => d.avg_qwen),
    photos: perDay.map((d) => d.photos),
    questions: perDay.map((d) => d.questions),
  };

  const workCodeOptions = [
    { value: 'all', label: 'All work codes' },
    ...data.allWorkCodes.map((w) => ({ value: w, label: w })),
  ];

  return (
    <div className="app">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="btn icon-only menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Icon name="menu" size={18} />
            </button>
            <div>
              <h1>Inspection AI Analytics</h1>
              <div className="crumb">
                {fmtNum(totals.totalRuns)} runs · {labelFor(range)}
              </div>
            </div>
          </div>
          <div className="topbar-right">
            <Segmented
              ariaLabel="Platform filter"
              value={platform}
              onChange={setPlatform}
              options={[
                { value: 'all', label: 'All' },
                { value: 'IA', label: 'IA', dot: 'ia' },
                { value: 'EZ', label: 'EZ', dot: 'ez' },
                ...(showUntagged ? [{ value: 'unknown', label: 'Untagged', dot: 'unk' }] : []),
              ]}
            />
            <Select ariaLabel="Work code filter" value={workCode} onChange={setWorkCode} options={workCodeOptions} />
            <DateRangePicker value={range} onChange={setRange} bounds={data.dateBounds} />
            <button
              className="btn icon-only"
              onClick={toggle}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
            <button className="btn primary" onClick={load} disabled={loading}>
              <Icon name="refresh" size={14} />
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        <div className="content">
          {/* OVERVIEW */}
          <section id="overview" className="section">
            <SectionHead eyebrow="Summary" title="Overview" sub="Headline metrics for the selected filters" />

            <Hero totals={totals} accuracy={accuracy} perDay={perDay} range={range} C={C} />

            <div className="kpi-grid">
              <Kpi
                icon="split" iconColor={C.ia}
                label="Platform split" value={`${fmtNum(iaCount)} | ${fmtNum(ezCount)}`}
                chip={unkCount > 0 ? `${fmtNum(unkCount)} untagged` : 'all tagged'}
                chipTone={unkCount > 0 ? 'warn' : 'good'}
                sub="IA | EZ runs"
              />
              <Kpi
                icon="clock" iconColor={C.emerald}
                label="Avg total time" value={timing.avg ?? '—'} unit="s"
                spark={sparks.total} sparkColor={C.emerald}
                chip={timing.p90 != null ? `p90 ${timing.p90}s` : undefined} chipTone="neutral"
                sub={`median ${timing.median ?? '—'}s · max ${timing.max ?? '—'}s`}
              />
              <Kpi
                icon="image" iconColor={C.blue}
                label="Image referencing" value={timing.avgImage ?? '—'} unit="s"
                spark={sparks.image} sparkColor={C.blue}
                sub={timing.avg ? `${Math.round(((timing.avgImage || 0) / timing.avg) * 100)}% of total time` : 'avg per run'}
              />
              <Kpi
                icon="zap" iconColor={C.amber}
                label="Answering" value={timing.avgQwen ?? '—'} unit="s"
                spark={sparks.qwen} sparkColor={C.amber}
                sub={timing.avg ? `${Math.round(((timing.avgQwen || 0) / timing.avg) * 100)}% of total time` : 'avg per run'}
              />
              <Kpi
                icon="camera" iconColor={C.ia}
                label="Photos described" value={fmtNum(totals.totalPhotos)}
                spark={sparks.photos} sparkColor={C.ia}
                chip={`${avgPhotos}/run`} chipTone="neutral"
                sub={photoStats.failed > 0
                  ? `${photoStats.avgTime ?? '—'}s each · ${fmtNum(photoStats.failed)} failed`
                  : `${photoStats.avgTime ?? '—'}s each · none failed`}
              />
              <Kpi
                icon="message" iconColor={C.ez}
                label="Questions answered" value={fmtNum(totals.totalQuestions)}
                spark={sparks.questions} sparkColor={C.ez}
                chip={`${avgQuestions}/run`} chipTone="neutral"
                sub="across all form types"
              />
              <Kpi
                icon="clipboard" iconColor={C.accent}
                label="Runs reviewed" value={fmtNum(totals.reviewedRuns)}
                meter={reviewPct}
                chip={`${reviewPct}%`} chipTone="neutral"
                sub="have inspector feedback"
              />
              <Kpi
                icon="check" iconColor={C.emerald}
                label="AI accuracy"
                value={accuracy.aiAccuracy !== null ? accuracy.aiAccuracy.toFixed(1) : '—'} unit="%"
                meter={accuracy.aiAccuracy}
                chip={accuracy.totalQuestions > 0
                  ? `${fmtNum(accuracy.matched + accuracy.accepted)}/${fmtNum(accuracy.totalQuestions)} kept`
                  : undefined}
                chipTone="good"
                sub="reviewed answers kept"
              />
            </div>
          </section>

          {isEmpty && (
            <div className="card empty-card">
              <Icon name="clock" size={26} />
              <h3>No runs in this range</h3>
              <p>There’s no processing data for <b>{labelFor(range)}</b> with these filters. Try a wider range or “All time”.</p>
            </div>
          )}

          {!isEmpty && <>

          {/* PLATFORMS & FORMS */}
          <section id="platforms" className="section">
            <SectionHead eyebrow="Distribution" title="Platforms & Forms"
              sub="Where the volume comes from — platform mix and inspection form types" />
            <div className="grid-2">
              <div className="card">
                <CardHead icon="bars" title="Runs per day" sub="Daily volume, stacked by platform (IST)" />
                <ResponsiveContainer width="100%" height={252}>
                  <BarChart data={perDay} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="day" {...axisProps} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="ia" name="IA" stackId="p" fill={C.ia} {...gap} maxBarSize={22} />
                    <Bar dataKey="ez" name="EZ" stackId="p" fill={C.ez} {...gap}
                      radius={showUntagged ? undefined : [4, 4, 0, 0]} maxBarSize={22} />
                    {showUntagged && (
                      <Bar dataKey="unknown" name="Untagged" stackId="p" fill={C.unk} {...gap} radius={[4, 4, 0, 0]} maxBarSize={22} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
                <Legend items={[
                  { label: 'IA', color: C.ia },
                  { label: 'EZ', color: C.ez },
                  ...(showUntagged ? [{ label: 'Untagged', color: C.unk }] : []),
                ]} />
              </div>

              <div className="card">
                <CardHead icon="pie" title="Platform split" sub={showUntagged ? 'IA vs EZ vs untagged runs' : 'IA vs EZ runs'} />
                <div className="donut-wrap">
                  <ResponsiveContainer width="100%" height={232}>
                    <PieChart>
                      <Pie data={platformPie} dataKey="value" nameKey="name"
                        innerRadius={66} outerRadius={92} paddingAngle={1.5}
                        stroke={C.surface} strokeWidth={2}>
                        {platformPie.map((d) => <Cell key={d.name} fill={d.color} />)}
                      </Pie>
                      <Tooltip content={<ChartTooltip suffix=" runs" />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center">
                    <span className="n">{fmtNum(totals.totalRuns)}</span>
                    <span className="cap">runs</span>
                  </div>
                </div>
                <Legend items={platformPie.map((d) => ({ label: `${d.name} (${fmtNum(d.value)})`, color: d.color }))} />
              </div>

              <div className="card">
                <CardHead icon="briefcase" title="Top work codes" sub="Most common inspection form types"
                  action={
                    <button className="btn small" onClick={() => setShowAllWorkCodes(true)}
                      title="See every work code and its form count across both platforms">
                      <Icon name="list" size={14} />
                      View all ({fmtNum(workCodesAll.length)})
                    </button>
                  } />
                <ResponsiveContainer width="100%" height={Math.max(240, workCodeData.length * 25)}>
                  <BarChart data={workCodeData} layout="vertical" margin={{ top: 4, right: 34, left: 8, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} horizontal={false} />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="work_code" {...axisProps} width={168}
                      interval={0} tick={<WorkCodeTick fill={C.axis} />} />
                    <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="count" name="Runs" fill={C.ia} radius={[0, 4, 4, 0]} maxBarSize={13}>
                      <LabelList dataKey="count" position="right" fill={C.axis} fontSize={10.5} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="card">
                <CardHead icon="clock" title="Activity by hour" sub="When runs arrive across the day (IST)" />
                <ResponsiveContainer width="100%" height={Math.max(240, workCodeData.length * 25)}>
                  <BarChart data={byHour} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="hour" {...axisProps} interval={2} tick={{ fill: C.axis, fontSize: 10 }} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="runs" name="Runs" fill={C.ez} radius={[3.5, 3.5, 0, 0]} maxBarSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* PERFORMANCE */}
          <section id="performance" className="section">
            <SectionHead eyebrow="Timing" title="Performance"
              sub="Time per processing stage — image referencing vs answering" />
            <div className="grid-2">
              <div className="card">
                <CardHead icon="activity" title="Stage latency trend" sub="Daily averages per stage (seconds)" />
                <ResponsiveContainer width="100%" height={252}>
                  <LineChart data={perDay} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="day" {...axisProps} />
                    <YAxis {...axisProps} />
                    <Tooltip content={<ChartTooltip suffix=" s" />} />
                    <Line type="monotone" dataKey="avg_total" name="Total" stroke={C.emerald}
                      strokeWidth={2} dot={{ r: 3.5, fill: C.emerald, stroke: C.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="avg_image" name="Image ref." stroke={C.blue}
                      strokeWidth={2} dot={{ r: 3.5, fill: C.blue, stroke: C.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="avg_qwen" name="Answering" stroke={C.amber}
                      strokeWidth={2} dot={{ r: 3.5, fill: C.amber, stroke: C.surface, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
                <Legend items={[
                  { label: 'Total', color: C.emerald },
                  { label: 'Image referencing', color: C.blue },
                  { label: 'Answering', color: C.amber },
                ]} />
              </div>

              <div className="card">
                <CardHead icon="bars" title="Total time distribution" sub="How long runs take end-to-end" />
                <ResponsiveContainer width="100%" height={252}>
                  <BarChart data={timeHistogram} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="label" {...axisProps} tick={{ fill: C.axis, fontSize: 10.5 }} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="count" name="Runs" fill={C.blue} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card" style={{ marginTop: 15 }}>
              <CardHead icon="timer" title="Where the time goes" sub="Average seconds per day spent in each stage" />
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={stageData} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="day" {...axisProps} />
                  <YAxis {...axisProps} />
                  <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip suffix=" s" />} />
                  <Bar dataKey="image" name="Image referencing" stackId="t" fill={C.blue} {...gap} maxBarSize={24} />
                  <Bar dataKey="qwen" name="Answering" stackId="t" fill={C.amber} {...gap} maxBarSize={24} />
                  <Bar dataKey="other" name="Other" stackId="t" fill={C.unk} {...gap} radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
              <Legend items={[
                { label: 'Image referencing', color: C.blue },
                { label: 'Answering', color: C.amber },
                { label: 'Other', color: C.unk },
              ]} />
            </div>
          </section>

          {/* QUALITY */}
          <section id="quality" className="section">
            <SectionHead eyebrow="Review loop" title="Review Quality"
              sub="How inspector feedback rates the AI’s answers" />
            {accuracy.totalQuestions === 0 ? (
              <div className="card empty-card">
                <Icon name="clipboard" size={26} />
                <h3>No feedback in this range</h3>
                <p>No inspector feedback has been submitted for runs matching these filters yet.</p>
              </div>
            ) : (
              <div className="grid-2">
                <div className="card">
                  <CardHead icon="pie" title="Review decisions" sub={`${fmtNum(accuracy.totalQuestions)} reviewed answers`} />
                  <div className="donut-wrap">
                    <ResponsiveContainer width="100%" height={232}>
                      <PieChart>
                        <Pie data={decisionPie} dataKey="value" nameKey="name"
                          innerRadius={66} outerRadius={92} paddingAngle={1.5}
                          stroke={C.surface} strokeWidth={2}>
                          {decisionPie.map((d) => <Cell key={d.key} fill={d.color} />)}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-center">
                      <span className="n">{accuracy.aiAccuracy !== null ? `${accuracy.aiAccuracy.toFixed(1)}%` : '—'}</span>
                      <span className="cap">kept</span>
                    </div>
                  </div>
                  <Legend items={decisionPie.map((d) => ({ label: `${d.name} (${fmtNum(d.value)})`, color: d.color }))} />
                </div>

                <div className="card">
                  <CardHead icon="bars" title="Decisions by section" sub="Matched / accepted / rejected per form section" />
                  <ResponsiveContainer width="100%" height={Math.max(232, sections.length * 25)}>
                    <BarChart data={sections} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid stroke={C.grid} horizontal={false} />
                      <XAxis type="number" {...axisProps} allowDecimals={false} />
                      <YAxis type="category" dataKey="section" {...axisProps} width={140}
                        tick={{ fill: C.axis, fontSize: 10.5 }} />
                      <Tooltip cursor={{ fill: C.cursor }} content={<ChartTooltip />} />
                      <Bar dataKey="matched" name="Matched" stackId="s" fill={C.emerald} {...gap} maxBarSize={13} />
                      <Bar dataKey="accepted" name="Accepted" stackId="s" fill={C.blue} {...gap} maxBarSize={13} />
                      <Bar dataKey="rejected" name="Rejected" stackId="s" fill={C.rose} {...gap} radius={[0, 4, 4, 0]} maxBarSize={13} />
                    </BarChart>
                  </ResponsiveContainer>
                  <Legend items={[
                    { label: 'Matched', color: C.emerald },
                    { label: 'Accepted', color: C.blue },
                    { label: 'Rejected', color: C.rose },
                  ]} />
                </div>
              </div>
            )}
          </section>

          </>}

          {/* RUNS EXPLORER (always visible so filters can be relaxed from here too) */}
          <section id="runs" className="section">
            <SectionHead eyebrow="Explorer" title="Runs Explorer"
              sub="Search, sort and open any processing run — click a row for photos, answers and feedback" />
            <div className="card">
              <RunsTable filters={runsFilters} onOpenRun={setDetailId} />
            </div>
          </section>
        </div>
      </div>

      {detailId && <RunDetail resultId={detailId} onClose={() => setDetailId(null)} />}
      {showAllWorkCodes && (
        <WorkCodeModal rows={workCodesAll} onClose={() => setShowAllWorkCodes(false)} />
      )}
    </div>
  );
}
