'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icons';

const NAV = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'platforms', label: 'Platforms & Forms', icon: 'split' },
  { id: 'performance', label: 'Performance', icon: 'activity' },
  { id: 'quality', label: 'Review Quality', icon: 'check' },
  { id: 'runs', label: 'Runs Explorer', icon: 'list' },
];

export default function Sidebar({ open, onClose }) {
  const [active, setActive] = useState('overview');

  useEffect(() => {
    const sections = NAV.map((n) => document.getElementById(n.id)).filter(Boolean);
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.25, 0.5, 1] }
    );
    sections.forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, []);

  const go = (id) => (e) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(id);
    onClose?.();
  };

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Icon name="zap" size={18} />
          </div>
          <div className="brand-text">
            <span className="brand-name">IA &amp; EZ Analytics</span>
            <span className="brand-sub">Inspection AI Verifier</span>
          </div>
        </div>

        <nav className="nav">
          <div className="nav-label">Dashboard</div>
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              onClick={go(n.id)}
              className={`nav-item ${active === n.id ? 'active' : ''}`}
            >
              <Icon name={n.icon} size={17} />
              <span>{n.label}</span>
            </a>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="foot-row">
            <span className="dot" />
            Connected · live data
          </div>
          <div className="foot-sub">Read-only access</div>
        </div>
      </aside>
    </>
  );
}
