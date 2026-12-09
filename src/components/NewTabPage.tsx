import React, { useEffect, useState } from 'react';
import { ArrowUpRightIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';

interface NewTabPageProps {
  workspaceName: string;
  blockedCount: number;
  stealthEnabled: boolean;
  onNavigate: (url: string) => void;
  onOpenPalette: () => void;
  onToggleSplit: () => void;
  onOpenInspector: () => void;
}

const QUICK_SITES = [
  { label: 'GitHub', url: 'https://github.com' },
  { label: 'Google', url: 'https://google.com' },
  { label: 'Hacker News', url: 'https://news.ycombinator.com' },
  { label: 'MDN Docs', url: 'https://developer.mozilla.org' },
];

export const NewTabPage: React.FC<NewTabPageProps> = ({
  workspaceName,
  blockedCount,
  stealthEnabled,
  onNavigate,
  onOpenPalette,
  onToggleSplit,
  onOpenInspector,
}) => {
  const [query, setQuery] = useState('');
  const [note, setNote] = useState(() => localStorage.getItem('rosera:note') ?? '');

  useEffect(() => {
    localStorage.setItem('rosera:note', note);
  }, [note]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onNavigate(query.trim());
  };

  return (
    <div className="newtab-root">
      <div className="newtab-content">
        <h1 className="newtab-headline">
          Hi there, I&apos;m <span className="newtab-accent">Rosera</span>
        </h1>
        <p className="newtab-subtitle">
          Your clarity power browser — fast, private, and built for full control
        </p>

        <form className="newtab-command-card" onSubmit={handleSubmit}>
          <input
            type="text"
            className="newtab-command-input"
            placeholder="Search the web or type a URL..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div className="newtab-command-footer">
            <div className="newtab-command-pills">
              <span className="chip-soft">{workspaceName}</span>
              <span className="chip-soft">
                {stealthEnabled ? 'Stealth ON' : 'Standard'}
              </span>
            </div>
            <button type="submit" className="newtab-submit-btn" aria-label="Go">
              <ArrowUpRightIcon size={16} />
            </button>
          </div>
        </form>

        <div className="newtab-widgets">
          {/* Widget 1: Quick Launch */}
          <div className="widget-card">
            <div className="widget-title">Quick Launch</div>
            <div className="widget-links">
              {QUICK_SITES.map((site) => (
                <button
                  key={site.url}
                  type="button"
                  className="widget-link-btn"
                  onClick={() => onNavigate(site.url)}
                >
                  {site.label}
                </button>
              ))}
            </div>
          </div>

          {/* Widget 2: Scratch Note */}
          <div className="widget-card widget-note">
            <textarea
              className="widget-note-input"
              placeholder="New note..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {/* Widget 3: Power Actions */}
          <div className="widget-card">
            <div className="widget-title">Power Actions</div>
            <div className="widget-actions-col">
              <button type="button" className="widget-action-row" onClick={onOpenPalette}>
                <span>Command Palette</span>
                <kbd>Ctrl+K</kbd>
              </button>
              <button type="button" className="widget-action-row" onClick={onToggleSplit}>
                <span>Split View</span>
                <kbd>Ctrl+\</kbd>
              </button>
              <button type="button" className="widget-action-row" onClick={onOpenInspector}>
                <span>Scraper &amp; API</span>
                <kbd>Ctrl+Shift+I</kbd>
              </button>
            </div>
          </div>

          {/* Widget 4: Rosera Shield */}
          <div className="widget-card">
            <div className="widget-brand-row">
              <RoseraLogo size={16} className="widget-brand-icon" />
              <span>Rosera protects you</span>
            </div>
            <div className="widget-stat-num">{blockedCount}</div>
            <div className="widget-stat-label">
              trackers &amp; ads blocked this session
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
