'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { PlatformBadge, Select, fmtNum } from './ui';
import { apiUrl } from '@/lib/apiBase';

const PAGE_SIZE = 25;

const COLS = [
  { key: 'created_at', label: 'Created (IST)', sortable: true },
  { key: 'job_id', label: 'Job ID', sortable: true },
  { key: 'platform', label: 'Platform', sortable: false },
  { key: 'work_code', label: 'Work Code', sortable: false },
  { key: 'photos', label: 'Photos', sortable: true, num: true },
  { key: 'questions', label: 'Questions', sortable: true, num: true },
  { key: 'total_s', label: 'Total (s)', sortable: true, num: true },
  { key: 'image_s', label: 'Image (s)', sortable: true, num: true },
  { key: 'qwen_s', label: 'Answer (s)', sortable: true, num: true },
  { key: 'reviewed', label: 'Reviewed', sortable: false },
];

export default function RunsTable({ filters, onOpenRun }) {
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [reviewed, setReviewed] = useState('all');
  const [sort, setSort] = useState('created_at');
  const [dir, setDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const debounceRef = useRef(null);

  // Debounce the search box.
  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(debounceRef.current);
  }, [qInput]);

  // Any filter change goes back to page 1.
  useEffect(() => {
    setPage(1);
  }, [q, reviewed, filters.from, filters.to, filters.platform, filters.workCode, sort, dir]);

  const buildQs = useCallback(
    (extra = {}) => {
      const p = new URLSearchParams();
      if (filters.from && filters.to) {
        p.set('from', filters.from);
        p.set('to', filters.to);
      }
      if (filters.platform && filters.platform !== 'all') p.set('platform', filters.platform);
      if (filters.workCode && filters.workCode !== 'all') p.set('work_code', filters.workCode);
      if (q) p.set('q', q);
      if (reviewed !== 'all') p.set('reviewed', reviewed);
      p.set('sort', sort);
      p.set('dir', dir);
      for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
      return p.toString();
    },
    [filters, q, reviewed, sort, dir]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(apiUrl(`/api/runs?${buildQs({ page, pageSize: PAGE_SIZE })}`), { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Request failed');
        if (!cancelled) setData(json);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [buildQs, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const toggleSort = (key) => {
    if (sort === key) {
      setDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSort(key);
      setDir('desc');
    }
  };

  const exportCsv = () => {
    window.open(apiUrl(`/api/runs?${buildQs({ format: 'csv' })}`), '_blank');
  };

  const rows = data?.rows || [];
  const rangeLabel = useMemo(() => {
    if (!data || data.total === 0) return '0 runs';
    const start = (data.page - 1) * data.pageSize + 1;
    const end = Math.min(data.total, data.page * data.pageSize);
    return `${fmtNum(start)}–${fmtNum(end)} of ${fmtNum(data.total)} runs`;
  }, [data]);

  return (
    <div>
      <div className="table-tools">
        <div className="table-tools-left">
          <div className="input-wrap">
            <Icon name="search" size={15} />
            <input
              className="search"
              placeholder="Search job ID or work code…"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
          <Select
            ariaLabel="Reviewed filter"
            value={reviewed}
            onChange={setReviewed}
            options={[
              { value: 'all', label: 'All runs' },
              { value: 'yes', label: 'Reviewed' },
              { value: 'no', label: 'Not reviewed' },
            ]}
          />
        </div>
        <div className="table-tools-right">
          <span className="row-count">{rangeLabel}</span>
          <button className="btn" onClick={exportCsv} title="Export the filtered runs as CSV">
            <Icon name="download" size={15} />
            CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="table-error">
          Couldn’t load runs: {error}
        </div>
      )}

      <div className={`table-scroll ${loading ? 'is-loading' : ''}`}>
        <table>
          <thead>
            <tr>
              {COLS.map((c) => (
                <th
                  key={c.key}
                  className={`${c.num ? 'num' : ''} ${c.sortable ? 'sortable' : ''}`}
                  onClick={c.sortable ? () => toggleSort(c.key) : undefined}
                >
                  <span className="th-inner">
                    {c.label}
                    {c.sortable && sort === c.key && (
                      <Icon name={dir === 'desc' ? 'arrow-down' : 'arrow-up'} size={12} />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.result_id} className="row-click" onClick={() => onOpenRun(r.result_id)}>
                <td className="dt">{r.created_at}</td>
                <td className="mono">{r.job_id || '—'}</td>
                <td><PlatformBadge platform={r.platform} /></td>
                <td className="wc-cell" title={r.work_code || ''}>{r.work_code || '—'}</td>
                <td className="num">{r.photos}</td>
                <td className="num">{r.questions}</td>
                <td className="num">{r.total_s ?? '—'}</td>
                <td className="num">{r.image_s ?? '—'}</td>
                <td className="num">{r.qwen_s ?? '—'}</td>
                <td>
                  {r.feedback_items !== null && r.feedback_items !== undefined ? (
                    <span className="badge yes">
                      {r.feedback_items} item{r.feedback_items === 1 ? '' : 's'}
                    </span>
                  ) : (
                    <span className="badge no">—</span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={COLS.length} style={{ textAlign: 'center', padding: 26, color: 'var(--text-3)' }}>
                  No runs match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <button
          className="btn icon-only"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page <= 1 || loading}
          aria-label="Previous page"
        >
          <Icon name="chevron-left" size={16} />
        </button>
        <span className="pager-label">
          Page {data?.page || page} of {fmtNum(totalPages)}
        </span>
        <button
          className="btn icon-only"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={page >= totalPages || loading}
          aria-label="Next page"
        >
          <Icon name="chevron-right" size={16} />
        </button>
      </div>
    </div>
  );
}
