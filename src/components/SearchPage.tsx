import React, { useEffect, useState } from 'react';
import { ArrowUpRightIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';
import type { SearchResponse } from '../types';

interface SearchPageProps {
  query: string;
  onNavigate: (url: string) => void;
  onSearch: (q: string) => void;
}

export const SearchPage: React.FC<SearchPageProps> = ({ query, onNavigate, onSearch }) => {
  const [input, setInput] = useState(query);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SearchResponse | null>(null);

  useEffect(() => {
    setInput(query);
    if (!query.trim()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    window.rosera.searchWeb(query).then((res) => {
      if (cancelled) return;
      setData(res);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  return (
    <div className="search-page-root">
      <div className="search-page-inner">
        <div className="search-top-bar">
          <div className="search-brand">
            <RoseraLogo size={22} className="search-logo" />
            <span>Rosera Search</span>
          </div>

          <form
            className="search-bar-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim()) onSearch(input.trim());
            }}
          >
            <input
              type="text"
              className="search-bar-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search anything..."
            />
            <button type="submit" className="search-bar-submit" aria-label="Search">
              <ArrowUpRightIcon size={15} />
            </button>
          </form>

          <button
            type="button"
            className="search-google-btn"
            onClick={() =>
              onNavigate(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
            }
          >
            Google ↗
          </button>
        </div>

        {loading ? (
          <div className="search-loading">
            <div className="search-loading-pill">Searching the web &amp; preparing Rosera Overview...</div>
          </div>
        ) : (
          <div className="search-results-wrap">
            {data?.aiOverview && (
              <div className="search-ai-card">
                <div className="search-ai-header">
                  <RoseraLogo size={15} className="search-logo" />
                  <span>Rosera AI Overview</span>
                  <span className="search-ai-badge">Nemotron</span>
                </div>
                <p className="search-ai-text">{data.aiOverview}</p>
              </div>
            )}

            {data?.results.length ? (
              <div className="search-list">
                {data.results.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    className="search-result-card"
                    onClick={() => onNavigate(item.url)}
                  >
                    <div className="search-result-domain">{item.displayUrl}</div>
                    <div className="search-result-title">{item.title}</div>
                    {item.snippet && <div className="search-result-snippet">{item.snippet}</div>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="search-empty">
                <p>No direct results parsed for &ldquo;{query}&rdquo;.</p>
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={() =>
                    onNavigate(`https://www.google.com/search?q=${encodeURIComponent(query)}`)
                  }
                >
                  Open on Google ↗
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
