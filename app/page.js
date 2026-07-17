'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Kpi, ChartTooltip, Legend, Select, fmtNum } from './components/ui';
import { Icon } from './components/icons';
import Sidebar from './components/Sidebar';
import DateRangePicker, { labelFor } from './components/DateRangePicker';
import RunsTable from './components/RunsTable';
import RunDetail from './components/RunDetail';

// Theme-aware chart palettes. IA = violet, EZ = indigo (extension icon colors).
const PALETTE = {
  light: {
    blue: '#2563eb', indigo: '#6366f1', violet: '#7c3aed', aqua: '#0d9488',
    amber: '#d97706', good: '#16a34a', critical: '#dc2626', gray: '#9ca3af',
    grid: '#ececef', axis: '#a1a1aa', pieStroke: '#ffffff',
  },
  dark: {
    blue: '#3b82f6', indigo: '#818cf8', violet: '#a78bfa', aqua: '#22c39a',
    amber: '#eab308', good: '#22c55e', critical: '#ef4444', gray: '#6b7280',
    grid: '#26262b', axis: '#52525b', pieStroke: '#131316',
  },
};

const DECISION_LABEL = { matched: 'Matched', accept: 'Accepted', reject: 'Rejected' };

function useTheme() {
  const [theme, setTheme] = useState('light');
  useEffect(() => {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    setTheme(t);
  }, []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      const root = document.documentElement;
      if (next === 'dark') root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      try { localStorage.setItem('theme', next); } catch (e) {}
      return next;
    });
  }, []);
  return { theme, toggle };
}

function CardHead({ icon, title, sub }) {
  return (
    <>
      <div className="card-head">
        <span className="ci"><Icon name={icon} size={16} /></span>
        <h3>{title}</h3>
      </div>
      <p className="card-sub">{sub}</p>
    </>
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
  const { theme, toggle } = useTheme();

  const C = PALETTE[theme];
  const PLATFORM_COLORS = { IA: C.violet, EZ: C.indigo, Unknown: C.gray };
  const DECISION_COLORS = { matched: C.good, accept: C.blue, reject: C.critical };
  const axisProps = {
    stroke: C.axis,
    tick: { fill: C.axis, fontSize: 11.5 },
    tickLine: false,
    axisLine: { stroke: C.grid },
  };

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
      const res = await fetch('/api/metrics' + (qs ? `?${qs}` : ''), { cache: 'no-store' });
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

  // "Where the time goes" per day: the two measured stages plus the remainder.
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
        <div>Loading analytics from Neon…</div>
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
  const isEmpty = totals.totalRuns === 0;
  const reviewPct = totals.totalRuns > 0 ? Math.round((totals.reviewedRuns / totals.totalRuns) * 100) : 0;
  const iaCount = platformDist.find((p) => p.platform === 'IA')?.count || 0;
  const ezCount = platformDist.find((p) => p.platform === 'EZ')?.count || 0;
  const unkCount = platformDist.find((p) => p.platform === 'Unknown')?.count || 0;
  const avgPhotos = totals.totalRuns > 0 ? Math.round((totals.totalPhotos / totals.totalRuns) * 10) / 10 : 0;
  const avgQuestions = totals.totalRuns > 0 ? Math.round((totals.totalQuestions / totals.totalRuns) * 10) / 10 : 0;

  const platformPie = platformDist.map((p) => ({
    name: p.platform,
    value: p.count,
    color: PLATFORM_COLORS[p.platform] || C.gray,
  }));
  const decisionPie = decisions.map((d) => ({
    name: DECISION_LABEL[d.decision] || d.decision,
    key: d.decision,
    value: d.count,
    color: DECISION_COLORS[d.decision] || C.violet,
  }));
  const workCodeData = workCodes.map((w) => ({
    work_code: w.work_code.length > 30 ? w.work_code.slice(0, 28) + '…' : w.work_code,
    full: w.work_code,
    count: w.count,
  }));

  const platformOptions = [
    { value: 'all', label: 'All platforms' },
    { value: 'IA', label: 'IA · Inspector ADE' },
    { value: 'EZ', label: 'EZ · EZ Inspections' },
    { value: 'unknown', label: 'Unknown' },
  ];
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
                {platform !== 'all' && ` · ${platform === 'unknown' ? 'Unknown platform' : platform}`}
              </div>
            </div>
          </div>
          <div className="topbar-right">
            <Select ariaLabel="Platform filter" value={platform} onChange={setPlatform} options={platformOptions} />
            <Select ariaLabel="Work code filter" value={workCode} onChange={setWorkCode} options={workCodeOptions} />
            <DateRangePicker value={range} onChange={setRange} bounds={data.dateBounds} />
            <button
              className="btn icon-only"
              onClick={toggle}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
            </button>
            <button className="btn primary" onClick={load} disabled={loading}>
              <Icon name="refresh" size={15} />
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        <div className="content">
          {/* OVERVIEW */}
          <section id="overview" className="section">
            <div className="section-head">
              <h2>Overview</h2>
              <p>Headline metrics for the selected filters</p>
            </div>
            <div className="kpi-grid">
              <Kpi
                icon="layers" iconColor={C.blue}
                label="Total Runs" value={fmtNum(totals.totalRuns)}
                chip={`${fmtNum(totals.uniqueJobs)} jobs`} chipTone="neutral"
                sub="unique inspection jobs"
              />
              <Kpi
                icon="split" iconColor={C.violet}
                label="Platform Split" value={`${fmtNum(iaCount)} · ${fmtNum(ezCount)}`}
                chip={unkCount > 0 ? `${fmtNum(unkCount)} unknown` : 'all tagged'}
                chipTone={unkCount > 0 ? 'warn' : 'good'}
                sub="IA · EZ runs"
              />
              <Kpi
                icon="clock" iconColor={C.aqua}
                label="Avg Total Time" value={timing.avg ?? '—'} unit="s"
                chip={timing.p90 != null ? `p90 ${timing.p90}s` : undefined} chipTone="neutral"
                sub={`median ${timing.median ?? '—'}s · max ${timing.max ?? '—'}s`}
              />
              <Kpi
                icon="image" iconColor={C.indigo}
                label="Image Referencing" value={timing.avgImage ?? '—'} unit="s"
                sub={timing.avg ? `${Math.round(((timing.avgImage || 0) / timing.avg) * 100)}% of total time` : 'avg per run'}
              />
              <Kpi
                icon="zap" iconColor={C.amber}
                label="Qwen Answering" value={timing.avgQwen ?? '—'} unit="s"
                sub={timing.avg ? `${Math.round(((timing.avgQwen || 0) / timing.avg) * 100)}% of total time` : 'avg per run'}
              />
              <Kpi
                icon="camera" iconColor={C.blue}
                label="Photos Described" value={fmtNum(totals.totalPhotos)}
                chip={`${avgPhotos}/run`} chipTone="neutral"
                sub={photoStats.failed > 0
                  ? `${photoStats.avgTime ?? '—'}s each · ${fmtNum(photoStats.failed)} failed`
                  : `${photoStats.avgTime ?? '—'}s each · none failed`}
              />
              <Kpi
                icon="message" iconColor={C.aqua}
                label="Questions Answered" value={fmtNum(totals.totalQuestions)}
                chip={`${avgQuestions}/run`} chipTone="neutral"
                sub="across all form types"
              />
              <Kpi
                icon="clipboard" iconColor={C.violet}
                label="Runs Reviewed" value={fmtNum(totals.reviewedRuns)}
                chip={`${reviewPct}%`} chipTone="neutral"
                sub="have inspector feedback"
              />
              <Kpi
                icon="check" iconColor={C.good}
                label="AI Accuracy"
                value={accuracy.aiAccuracy !== null ? accuracy.aiAccuracy.toFixed(1) : '—'} unit="%"
                chip={accuracy.totalQuestions > 0
                  ? `${fmtNum(accuracy.matched + accuracy.accepted)}/${fmtNum(accuracy.totalQuestions)}`
                  : undefined}
                chipTone="good"
                sub="answers kept by inspectors"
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
            <div className="section-head">
              <h2>Platforms &amp; Forms</h2>
              <p>Where the volume comes from — platform mix and inspection form types</p>
            </div>
            <div className="grid-2">
              <div className="card">
                <CardHead icon="bars" title="Runs per day" sub="Daily volume, stacked by platform (IST)" />
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={perDay} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="day" {...axisProps} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="ia" name="IA" stackId="p" fill={PLATFORM_COLORS.IA} maxBarSize={46} />
                    <Bar dataKey="ez" name="EZ" stackId="p" fill={PLATFORM_COLORS.EZ} maxBarSize={46} />
                    <Bar dataKey="unknown" name="Unknown" stackId="p" fill={PLATFORM_COLORS.Unknown} radius={[5, 5, 0, 0]} maxBarSize={46} />
                  </BarChart>
                </ResponsiveContainer>
                <Legend items={[
                  { label: 'IA', color: PLATFORM_COLORS.IA },
                  { label: 'EZ', color: PLATFORM_COLORS.EZ },
                  { label: 'Unknown (tagging bug)', color: PLATFORM_COLORS.Unknown },
                ]} />
              </div>

              <div className="card">
                <CardHead icon="pie" title="Platform split" sub="IA vs EZ vs untagged runs" />
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={platformPie} dataKey="value" nameKey="name"
                      innerRadius={62} outerRadius={92} paddingAngle={2}
                      stroke={C.pieStroke} strokeWidth={3}>
                      {platformPie.map((d) => <Cell key={d.name} fill={d.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip suffix=" runs" />} />
                  </PieChart>
                </ResponsiveContainer>
                <Legend items={platformPie.map((d) => ({ label: `${d.name} (${fmtNum(d.value)})`, color: d.color }))} />
              </div>

              <div className="card">
                <CardHead icon="briefcase" title="Top work codes" sub="Most common inspection form types" />
                <ResponsiveContainer width="100%" height={Math.max(240, workCodeData.length * 26)}>
                  <BarChart data={workCodeData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} horizontal={false} />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="work_code" {...axisProps} width={168}
                      tick={{ fill: C.axis, fontSize: 10.5 }} />
                    <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="count" name="Runs" fill={C.blue} radius={[0, 4, 4, 0]} maxBarSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="card">
                <CardHead icon="clock" title="Activity by hour" sub="When runs arrive across the day (IST)" />
                <ResponsiveContainer width="100%" height={Math.max(240, workCodeData.length * 26)}>
                  <BarChart data={byHour} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="hour" {...axisProps} interval={2} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="runs" name="Runs" fill={C.aqua} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* PERFORMANCE */}
          <section id="performance" className="section">
            <div className="section-head">
              <h2>Performance</h2>
              <p>Latency per processing stage — image referencing vs Qwen question answering</p>
            </div>
            <div className="grid-2">
              <div className="card">
                <CardHead icon="activity" title="Stage latency trend" sub="Daily averages per stage (seconds)" />
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={perDay} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="day" {...axisProps} />
                    <YAxis {...axisProps} />
                    <Tooltip content={<ChartTooltip suffix=" s" />} />
                    <Line type="monotone" dataKey="avg_total" name="Total" stroke={C.aqua}
                      strokeWidth={2.5} dot={{ r: 3, fill: C.aqua, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="avg_image" name="Image ref." stroke={C.indigo}
                      strokeWidth={2} dot={{ r: 3, fill: C.indigo, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="avg_qwen" name="Qwen" stroke={C.amber}
                      strokeWidth={2} dot={{ r: 3, fill: C.amber, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
                <Legend items={[
                  { label: 'Total', color: C.aqua },
                  { label: 'Image referencing', color: C.indigo },
                  { label: 'Qwen answering', color: C.amber },
                ]} />
              </div>

              <div className="card">
                <CardHead icon="bars" title="Total time distribution" sub="How long runs take end-to-end" />
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={timeHistogram} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="label" {...axisProps} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip suffix=" runs" />} />
                    <Bar dataKey="count" name="Runs" fill={C.blue} radius={[5, 5, 0, 0]} maxBarSize={46} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card" style={{ marginTop: 16 }}>
              <CardHead icon="timer" title="Where the time goes" sub="Average seconds per day spent in each stage" />
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={stageData} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="day" {...axisProps} />
                  <YAxis {...axisProps} />
                  <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip suffix=" s" />} />
                  <Bar dataKey="image" name="Image referencing" stackId="t" fill={C.indigo} maxBarSize={54} />
                  <Bar dataKey="qwen" name="Qwen answering" stackId="t" fill={C.amber} maxBarSize={54} />
                  <Bar dataKey="other" name="Other overhead" stackId="t" fill={C.gray} radius={[5, 5, 0, 0]} maxBarSize={54} />
                </BarChart>
              </ResponsiveContainer>
              <Legend items={[
                { label: 'Image referencing', color: C.indigo },
                { label: 'Qwen answering', color: C.amber },
                { label: 'Other overhead', color: C.gray },
              ]} />
            </div>
          </section>

          {/* QUALITY */}
          <section id="quality" className="section">
            <div className="section-head">
              <h2>Review Quality</h2>
              <p>How inspector feedback rates the AI’s answers</p>
            </div>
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
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={decisionPie} dataKey="value" nameKey="name"
                        innerRadius={62} outerRadius={92} paddingAngle={2}
                        stroke={C.pieStroke} strokeWidth={3}>
                        {decisionPie.map((d) => <Cell key={d.key} fill={d.color} />)}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <Legend items={decisionPie.map((d) => ({ label: `${d.name} (${fmtNum(d.value)})`, color: d.color }))} />
                </div>

                <div className="card">
                  <CardHead icon="bars" title="Decisions by section" sub="Matched / accepted / rejected per form section" />
                  <ResponsiveContainer width="100%" height={Math.max(240, sections.length * 26)}>
                    <BarChart data={sections} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid stroke={C.grid} horizontal={false} />
                      <XAxis type="number" {...axisProps} allowDecimals={false} />
                      <YAxis type="category" dataKey="section" {...axisProps} width={140}
                        tick={{ fill: C.axis, fontSize: 10.5 }} />
                      <Tooltip cursor={{ fill: 'rgba(127,127,127,0.06)' }} content={<ChartTooltip />} />
                      <Bar dataKey="matched" name="Matched" stackId="s" fill={C.good} maxBarSize={16} />
                      <Bar dataKey="accepted" name="Accepted" stackId="s" fill={C.blue} maxBarSize={16} />
                      <Bar dataKey="rejected" name="Rejected" stackId="s" fill={C.critical} radius={[0, 4, 4, 0]} maxBarSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                  <Legend items={[
                    { label: 'Matched', color: C.good },
                    { label: 'Accepted', color: C.blue },
                    { label: 'Rejected', color: C.critical },
                  ]} />
                </div>
              </div>
            )}
          </section>

          </>}

          {/* RUNS EXPLORER (always visible so filters can be relaxed from here too) */}
          <section id="runs" className="section">
            <div className="section-head">
              <h2>Runs Explorer</h2>
              <p>Search, sort and open any processing run — click a row for photos, answers and feedback</p>
            </div>
            <div className="card">
              <RunsTable filters={runsFilters} onOpenRun={setDetailId} />
            </div>
          </section>
        </div>
      </div>

      {detailId && <RunDetail resultId={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}
