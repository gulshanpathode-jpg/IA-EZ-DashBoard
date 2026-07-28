'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { AnswerValue, DecisionBadge, PlatformBadge, fmtNum } from './ui';
import { apiUrl } from '@/lib/apiBase';

// Right-side drawer showing everything about one processing run:
// meta + timings, per-photo AI descriptions, AI answers with reference
// images, and the inspector's feedback (AI vs inspector vs final).
export default function RunDetail({ resultId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('photos');
  const [expanded, setExpanded] = useState(() => new Set());
  const [allOpen, setAllOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setData(null);
    setError(null);
    setTab('photos');
    setExpanded(new Set());
    setAllOpen(false);
    let cancelled = false;
    fetch(apiUrl(`/api/runs/${resultId}`), { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Request failed');
        if (!cancelled) setData(json);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [resultId]);

  // Escape closes; lock body scroll while open.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const togglePhoto = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (!data) return;
    if (allOpen) {
      setExpanded(new Set());
      setAllOpen(false);
    } else {
      setExpanded(new Set(data.photos.map((p) => p.id)));
      setAllOpen(true);
    }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(resultId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      /* clipboard unavailable — ignore */
    }
  };

  const m = data?.meta;
  const fb = data?.feedback;

  return (
    <div className="drawer-root">
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Run detail">
        <div className="drawer-head">
          <div className="drawer-title">
            {m ? (
              <>
                <div className="drawer-job">
                  <span className="drawer-job-id">Job {m.jobId || '—'}</span>
                  <PlatformBadge platform={m.platform} />
                </div>
                <div className="drawer-sub">
                  {m.workCode || 'Unknown work code'} · {m.createdAt} IST
                </div>
              </>
            ) : (
              <div className="drawer-job"><span className="drawer-job-id">Loading run…</span></div>
            )}
          </div>
          <button className="btn icon-only" onClick={onClose} aria-label="Close detail">
            <Icon name="x" size={17} />
          </button>
        </div>

        {error && (
          <div className="drawer-body">
            <div className="table-error">Couldn’t load this run: {error}</div>
          </div>
        )}

        {!data && !error && (
          <div className="drawer-body drawer-loading">
            <div className="spinner" />
          </div>
        )}

        {data && (
          <>
            {m.totalS != null && m.totalS > 0 && (() => {
              const image = Math.max(0, m.imageS || 0);
              const qwen = Math.max(0, m.qwenS || 0);
              const other = Math.max(0, Math.round((m.totalS - image - qwen) * 100) / 100);
              const sum = image + qwen + other || 1;
              const pct = (v) => `${Math.max(1.5, (v / sum) * 100)}%`;
              return (
                <div className="stagebar-wrap">
                  <div className="stagebar-cap">
                    <span>Stage composition</span>
                    <span>{m.totalS}s total</span>
                  </div>
                  <div className="stagebar">
                    <span className="seg-img" style={{ width: pct(image) }} />
                    <span className="seg-qwen" style={{ width: pct(qwen) }} />
                    <span className="seg-other" style={{ width: pct(other) }} />
                  </div>
                  <div className="stagebar-legend">
                    <span className="item"><span className="swatch seg-img" /> Image ref. <b>{image}s</b></span>
                    <span className="item"><span className="swatch seg-qwen" /> Answering <b>{qwen}s</b></span>
                    <span className="item"><span className="swatch seg-other" /> Other <b>{other}s</b></span>
                  </div>
                </div>
              );
            })()}
            <div className="drawer-meta">
              <div className="meta-item">
                <span className="meta-label"><Icon name="timer" size={13} /> Total</span>
                <span className="meta-value">{m.totalS ?? '—'}<small>s</small></span>
              </div>
              <div className="meta-item">
                <span className="meta-label"><Icon name="image" size={13} /> Image ref.</span>
                <span className="meta-value">{m.imageS ?? '—'}<small>s</small></span>
              </div>
              <div className="meta-item">
                <span className="meta-label"><Icon name="zap" size={13} /> Answering</span>
                <span className="meta-value">{m.qwenS ?? '—'}<small>s</small></span>
              </div>
              <div className="meta-item">
                <span className="meta-label"><Icon name="check" size={13} /> Accuracy</span>
                <span className="meta-value">
                  {fb?.summary?.accuracy != null ? fb.summary.accuracy : '—'}
                  {fb?.summary?.accuracy != null && <small>%</small>}
                </span>
              </div>
              <button className="meta-id" onClick={copyId} title="Copy result id">
                <Icon name="copy" size={12} />
                {copied ? 'Copied!' : `${resultId.slice(0, 8)}…`}
              </button>
            </div>

            <div className="tabs">
              <button className={`tab ${tab === 'photos' ? 'active' : ''}`} onClick={() => setTab('photos')}>
                <Icon name="camera" size={15} /> Photos <span className="tab-count">{data.photos.length}</span>
              </button>
              <button className={`tab ${tab === 'answers' ? 'active' : ''}`} onClick={() => setTab('answers')}>
                <Icon name="message" size={15} /> Answers <span className="tab-count">{data.answers.length}</span>
              </button>
              <button className={`tab ${tab === 'feedback' ? 'active' : ''}`} onClick={() => setTab('feedback')}>
                <Icon name="clipboard" size={15} /> Feedback{' '}
                <span className="tab-count">{fb ? fb.summary.total : '—'}</span>
              </button>
            </div>

            <div className="drawer-body">
              {tab === 'photos' && (
                <div>
                  <div className="tab-toolbar">
                    <span className="tab-hint">AI description of each photo, with per-photo processing time.</span>
                    {data.photos.length > 0 && (
                      <button className="btn small" onClick={toggleAll}>
                        {allOpen ? 'Collapse all' : 'Expand all'}
                      </button>
                    )}
                  </div>
                  {data.photos.length === 0 && <div className="tab-empty">No photo descriptions for this run.</div>}
                  {data.photos.map((p) => {
                    const open = expanded.has(p.id);
                    return (
                      <div className="photo-item" key={`${p.id}-${p.order}`}>
                        <button className="photo-head" onClick={() => togglePhoto(p.id)}>
                          <span className="photo-order">#{(p.order ?? 0) + 1}</span>
                          <span className="photo-label">{p.label || 'Untitled photo'}</span>
                          <span className={`status-badge ${p.status === 'success' ? 'ok' : 'fail'}`}>
                            {p.status || '—'}
                          </span>
                          <span className="photo-time">{p.time_s != null ? `${p.time_s}s` : '—'}</span>
                          <span className={`photo-caret ${open ? 'open' : ''}`}>
                            <Icon name="chevron-down" size={15} />
                          </span>
                        </button>
                        <div className="photo-id">Photo ID {p.id}</div>
                        <p className={`photo-desc ${open ? 'open' : ''}`}>{p.description || 'No description.'}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              {tab === 'answers' && (
                <div>
                  <div className="tab-toolbar">
                    <span className="tab-hint">
                      What the AI answered for each form question, and which photos it referenced.
                    </span>
                  </div>
                  {data.answers.length === 0 && <div className="tab-empty">No answers recorded for this run.</div>}
                  {data.answers.map((a, i) => (
                    <div className="answer-item" key={a.questionId || i}>
                      <div className="answer-q">{a.questionText || a.questionId}</div>
                      <div className="answer-a">
                        <AnswerValue value={a.aiAnswer} />
                      </div>
                      {Array.isArray(a.referenceImages) && a.referenceImages.length > 0 && (
                        <div className="answer-refs">
                          <span className="refs-label"><Icon name="image" size={12} /> Referenced:</span>
                          {a.referenceImages.map((ri, j) => (
                            <span className="ref-chip" key={j} title={`Photo ID ${ri.id}`}>
                              {ri.category || ri.id}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="answer-qid">{a.questionId}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'feedback' && (
                <div>
                  {!fb && (
                    <div className="tab-empty">
                      No inspector feedback has been submitted for this run yet.
                    </div>
                  )}
                  {fb && (
                    <>
                      <div className="fb-summary">
                        <div className="fb-stat">
                          <span className="fb-num">{fb.summary.accuracy != null ? `${fb.summary.accuracy}%` : '—'}</span>
                          <span className="fb-cap">accuracy</span>
                        </div>
                        <div className="fb-stat good"><span className="fb-num">{fb.summary.matched}</span><span className="fb-cap">matched</span></div>
                        <div className="fb-stat blue"><span className="fb-num">{fb.summary.accepted}</span><span className="fb-cap">accepted</span></div>
                        <div className="fb-stat bad"><span className="fb-num">{fb.summary.rejected}</span><span className="fb-cap">rejected</span></div>
                        <div className="fb-when">
                          Submitted {fb.submittedAt} IST
                          {fb.submissions > 1 && ` · ${fb.submissions} submissions (latest shown)`}
                        </div>
                      </div>
                      {fb.items.map((it, i) => (
                        <div className="fb-item" key={`${it.questionId || i}`}>
                          <div className="fb-item-head">
                            <span className="fb-section">{it.section || '—'}</span>
                            <DecisionBadge decision={it.decision} />
                          </div>
                          <div className="fb-question">{it.question || it.questionId}</div>
                          <div className="fb-compare">
                            <div className="fb-col">
                              <span className="fb-col-label">AI answer</span>
                              <AnswerValue value={it.aiAnswer} />
                            </div>
                            <div className="fb-col">
                              <span className="fb-col-label">Inspector had</span>
                              <AnswerValue value={it.currentAnswer} />
                            </div>
                            <div className="fb-col">
                              <span className="fb-col-label">Final</span>
                              <AnswerValue value={it.finalAnswer} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
