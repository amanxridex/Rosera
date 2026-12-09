import React, { useEffect, useMemo, useState } from 'react';
import { CloseIcon } from './Icons';
import { JsonTreeView } from './JsonTreeView';
import { RoseraLogo } from './RoseraLogo';
import type {
  CacheEntryItem,
  CacheStorageInfo,
  CookieItem,
  IndexedDbInfo,
  IndexedDbRecord,
  KeyValueStorageEntry,
  ReplayRequest,
  ServiceWorkerInfo,
  StorageMonitorEvent,
  StorageOverview,
  StorageSection,
  StorageSnapshotRecord,
  TabInfo,
} from '../types';
import { createBlankRequest, formatBytes } from '../utils/replay-utils';
import {
  analyzeStoredValue,
  diffStorageSnapshots,
  exportKeyValueEntries,
  type StorageExportFormat,
} from '../utils/storage-utils';

interface StorageExplorerProps {
  open: boolean;
  tabs: TabInfo[];
  activeTabId: string | null;
  onClose: () => void;
  onOpenReplay: (req: ReplayRequest) => void;
}

const SECTIONS: Array<{ id: StorageSection; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'cookies', label: 'Cookies' },
  { id: 'localStorage', label: 'Local Storage' },
  { id: 'sessionStorage', label: 'Session Storage' },
  { id: 'indexedDB', label: 'IndexedDB' },
  { id: 'cacheStorage', label: 'Cache Storage' },
  { id: 'serviceWorkers', label: 'Service Workers' },
  { id: 'monitor', label: 'Live Monitor' },
  { id: 'snapshots', label: 'Snapshots' },
];

export const StorageExplorer: React.FC<StorageExplorerProps> = ({
  open,
  tabs,
  activeTabId,
  onClose,
  onOpenReplay,
}) => {
  const [targetTabId, setTargetTabId] = useState<string>(activeTabId ?? '');
  const [section, setSection] = useState<StorageSection>('overview');
  const [overview, setOverview] = useState<StorageOverview | null>(null);

  const [cookies, setCookies] = useState<CookieItem[]>([]);
  const [selectedCookies, setSelectedCookies] = useState<string[]>([]);
  const [cookieForm, setCookieForm] = useState({
    name: '',
    value: '',
    path: '/',
    secure: false,
    httpOnly: false,
    sameSite: 'lax' as CookieItem['sameSite'],
  });

  const [localEntries, setLocalEntries] = useState<KeyValueStorageEntry[]>([]);
  const [sessionEntries, setSessionEntries] = useState<KeyValueStorageEntry[]>([]);
  const [selectedKv, setSelectedKv] = useState<KeyValueStorageEntry | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());
  const [kvForm, setKvForm] = useState({ key: '', value: '' });
  const [kvImportOpen, setKvImportOpen] = useState(false);
  const [kvImportJson, setKvImportJson] = useState('');

  const [idbs, setIdbs] = useState<IndexedDbInfo[]>([]);
  const [selectedDb, setSelectedDb] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [idbRecords, setIdbRecords] = useState<IndexedDbRecord[]>([]);
  const [idbSkip, setIdbSkip] = useState(0);
  const [idbHasMore, setIdbHasMore] = useState(false);
  const [idbNewJson, setIdbNewJson] = useState('{"id": 1, "name": "test"}');
  const [confirmDeleteDb, setConfirmDeleteDb] = useState<string | null>(null);

  const [caches, setCaches] = useState<CacheStorageInfo[]>([]);
  const [selectedCacheId, setSelectedCacheId] = useState('');
  const [cacheEntries, setCacheEntries] = useState<CacheEntryItem[]>([]);
  const [selectedCacheEntry, setSelectedCacheEntry] = useState<CacheEntryItem | null>(null);
  const [cachedBody, setCachedBody] = useState('');

  const [sws, setSws] = useState<ServiceWorkerInfo[]>([]);
  const [swBypass, setSwBypass] = useState(false);

  const [monitorPaused, setMonitorPaused] = useState(false);
  const [monitorEvents, setMonitorEvents] = useState<StorageMonitorEvent[]>([]);

  const [snapshots, setSnapshots] = useState<StorageSnapshotRecord[]>([]);
  const [snapName, setSnapName] = useState('');
  const [snapNotes, setSnapNotes] = useState('');
  const [diffLeftId, setDiffLeftId] = useState('');
  const [diffRightId, setDiffRightId] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [replaceValue, setReplaceValue] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 1800);
  };

  useEffect(() => {
    if (activeTabId) setTargetTabId(activeTabId);
  }, [activeTabId]);

  const targetTab = useMemo(
    () => tabs.find((t) => t.id === targetTabId) ?? null,
    [tabs, targetTabId]
  );

  const origin = overview?.origin || (() => {
    try {
      return targetTab ? new URL(targetTab.url).origin : '';
    } catch {
      return '';
    }
  })();

  const refreshAll = async () => {
    if (!targetTabId) return;
    const ov = await window.rosera.getStorageOverview(targetTabId);
    setOverview(ov);
    const orig = ov?.origin || origin;
    const [ck, ls, ss, dbs, ch, workers, mon, snaps] = await Promise.all([
      window.rosera.listCookies(targetTabId),
      orig ? window.rosera.getDomStorage(targetTabId, orig, true) : Promise.resolve([]),
      orig ? window.rosera.getDomStorage(targetTabId, orig, false) : Promise.resolve([]),
      orig ? window.rosera.listIndexedDbs(targetTabId, orig) : Promise.resolve([]),
      orig ? window.rosera.listCaches(targetTabId, orig) : Promise.resolve([]),
      window.rosera.listServiceWorkers(targetTabId),
      window.rosera.getStorageMonitor(targetTabId),
      window.rosera.getStorageSnapshots(),
    ]);
    setCookies(ck);
    setLocalEntries(ls);
    setSessionEntries(ss);
    setIdbs(dbs);
    setCaches(ch);
    setSws(workers);
    setMonitorPaused(mon.paused);
    setMonitorEvents(mon.events);
    setSnapshots(snaps);
  };

  useEffect(() => {
    if (!open || !targetTabId) return;
    refreshAll();
    const unsub = window.rosera.onStorageMonitorUpdate(async () => {
      const mon = await window.rosera.getStorageMonitor(targetTabId);
      setMonitorPaused(mon.paused);
      setMonitorEvents(mon.events);
    });
    return () => unsub();
  }, [open, targetTabId]);

  const filterMatcher = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return (_text: string) => true;
    if (useRegex) {
      try {
        const re = new RegExp(q, 'i');
        return (text: string) => re.test(text);
      } catch {
        return () => false;
      }
    }
    const lower = q.toLowerCase();
    return (text: string) => text.toLowerCase().includes(lower);
  }, [searchQuery, useRegex]);

  const unifiedMatches = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const hits: Array<{ section: StorageSection; label: string; preview: string }> = [];
    for (const c of cookies) {
      if (filterMatcher(c.name) || (!c.sensitive && filterMatcher(c.value))) {
        hits.push({
          section: 'cookies',
          label: `Cookie: ${c.name}`,
          preview: c.sensitive ? '••••••••' : c.value.slice(0, 80),
        });
      }
    }
    for (const e of localEntries) {
      if (filterMatcher(e.key) || (!e.sensitive && filterMatcher(e.value))) {
        hits.push({
          section: 'localStorage',
          label: `LocalStorage: ${e.key}`,
          preview: e.sensitive ? '••••••••' : e.value.slice(0, 80),
        });
      }
    }
    for (const e of sessionEntries) {
      if (filterMatcher(e.key) || (!e.sensitive && filterMatcher(e.value))) {
        hits.push({
          section: 'sessionStorage',
          label: `SessionStorage: ${e.key}`,
          preview: e.sensitive ? '••••••••' : e.value.slice(0, 80),
        });
      }
    }
    for (const db of idbs) {
      if (filterMatcher(db.name)) {
        hits.push({ section: 'indexedDB', label: `IndexedDB: ${db.name}`, preview: `v${db.version}` });
      }
    }
    for (const ce of cacheEntries) {
      if (filterMatcher(ce.requestURL)) {
        hits.push({ section: 'cacheStorage', label: `Cache: ${ce.requestURL}`, preview: String(ce.responseStatus) });
      }
    }
    return hits.slice(0, 50);
  }, [searchQuery, cookies, localEntries, sessionEntries, idbs, cacheEntries, filterMatcher]);

  const loadIdbPage = async (db: string, store: string, skip: number) => {
    if (!targetTabId || !origin) return;
    const res = await window.rosera.queryIndexedDb(targetTabId, origin, db, store, skip, 40);
    setIdbRecords(res.records);
    setIdbHasMore(res.hasMore);
    setIdbSkip(skip);
  };

  const renderKvSection = (isLocal: boolean, entries: KeyValueStorageEntry[]) => {
    const filtered = entries.filter(
      (e) => filterMatcher(e.key) || (!e.sensitive && filterMatcher(e.value))
    );
    const totalBytes = entries.reduce((acc, e) => acc + e.sizeBytes, 0);
    const intel = selectedKv
      ? analyzeStoredValue(
          selectedKv.value,
          selectedKv.sensitive && !revealedKeys.has(selectedKv.key)
        )
      : null;

    return (
      <div className="rt-split">
        <div className="rt-list-col">
          <div className="insp-btn-row">
            <span className="rs-toast-pill">
              {entries.length} keys · {formatBytes(totalBytes)}
            </span>
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => setKvImportOpen(true)}
            >
              Import JSON
            </button>
            {(['json', 'csv', 'jsonl', 'text'] as StorageExportFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                className="btn-mini"
                onClick={() => {
                  const out = exportKeyValueEntries(entries, fmt);
                  window.rosera.exportResponseFile(
                    `${isLocal ? 'localStorage' : 'sessionStorage'}.${fmt === 'text' ? 'txt' : fmt}`,
                    out,
                    false
                  );
                }}
              >
                {fmt.toUpperCase()}
              </button>
            ))}
            <button
              type="button"
              className="btn-light-sm"
              onClick={async () => {
                if (!origin) return;
                await window.rosera.clearDomStorage(targetTabId, origin, isLocal);
                refreshAll();
                showToast('Cleared');
              }}
            >
              Clear All
            </button>
          </div>

          {searchQuery && replaceValue && (
            <button
              type="button"
              className="btn-pink-sm"
              onClick={async () => {
                if (!origin) return;
                let count = 0;
                for (const item of filtered) {
                  if (!item.sensitive) {
                    await window.rosera.setDomStorage(targetTabId, origin, isLocal, item.key, replaceValue);
                    count++;
                  }
                }
                refreshAll();
                showToast(`Updated ${count} non-sensitive entries`);
              }}
            >
              Replace {filtered.filter((f) => !f.sensitive).length} matching non-sensitive values
            </button>
          )}

          <div className="shield-card">
            <div className="rs-kv-row">
              <input
                type="text"
                className="insp-input"
                placeholder="Key"
                value={kvForm.key}
                onChange={(e) => setKvForm({ ...kvForm, key: e.target.value })}
              />
              <input
                type="text"
                className="insp-input"
                placeholder="Value"
                value={kvForm.value}
                onChange={(e) => setKvForm({ ...kvForm, value: e.target.value })}
              />
              <button
                type="button"
                className="btn-pink-sm"
                onClick={async () => {
                  if (!origin || !kvForm.key.trim()) return;
                  await window.rosera.setDomStorage(
                    targetTabId,
                    origin,
                    isLocal,
                    kvForm.key.trim(),
                    kvForm.value
                  );
                  setKvForm({ key: '', value: '' });
                  refreshAll();
                }}
              >
                Set
              </button>
            </div>
          </div>

          {filtered.map((item) => {
            const masked = item.sensitive && !revealedKeys.has(item.key);
            return (
              <div
                key={item.key}
                className={`net-row ${selectedKv?.key === item.key ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelectedKv(item);
                  setKvForm({ key: item.key, value: masked ? '' : item.value });
                }}
              >
                <div className="net-row-top">
                  <span className="net-method">{item.key}</span>
                  {item.sensitive && <span className="net-payload-tag">SENSITIVE</span>}
                  <span className="net-type">{item.sizeBytes}B</span>
                  {item.sensitive && (
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRevealedKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.key)) next.delete(item.key);
                          else next.add(item.key);
                          return next;
                        });
                      }}
                    >
                      {masked ? 'Reveal' : 'Mask'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!origin) return;
                      await window.rosera.removeDomStorage(targetTabId, origin, isLocal, item.key);
                      refreshAll();
                    }}
                  >
                    ×
                  </button>
                </div>
                <div className="net-url">{masked ? '••••••••••••' : item.value}</div>
              </div>
            );
          })}
        </div>

        <div className="rt-detail-col">
          {!selectedKv || !intel ? (
            <div className="insp-empty">Select a key to inspect decoded JSON, Base64, timestamps, or edit.</div>
          ) : (
            <div className="rs-body-editor">
              <div className="insp-btn-row">
                <span className="rs-toast-pill">Detected: {intel.detectedType}</span>
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => {
                    navigator.clipboard.writeText(selectedKv.value);
                    showToast('Copied value');
                  }}
                >
                  Copy Raw
                </button>
              </div>
              {intel.parsedJson !== undefined ? (
                <JsonTreeView
                  data={intel.parsedJson}
                  search={searchQuery}
                  onCopyValue={(v) => {
                    navigator.clipboard.writeText(v);
                    showToast('Copied property');
                  }}
                />
              ) : (
                <pre className="net-detail-pre">{intel.preview}</pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const diffLeft = snapshots.find((s) => s.id === diffLeftId);
  const diffRight = snapshots.find((s) => s.id === diffRightId);
  const snapDiffRows = useMemo(() => {
    if (!diffLeft || !diffRight) return [];
    return diffStorageSnapshots(diffLeft, diffRight);
  }, [diffLeft, diffRight]);

  const importPreview = useMemo(() => {
    try {
      const parsed = JSON.parse(kvImportJson) as Record<string, string>;
      const curList = section === 'localStorage' ? localEntries : sessionEntries;
      const curKeys = new Set(curList.map((e) => e.key));
      return Object.entries(parsed).map(([k, v]) => ({
        key: k,
        value: String(v),
        status: curKeys.has(k) ? 'overwrite' : 'create',
      }));
    } catch {
      return [];
    }
  }, [kvImportJson, section, localEntries, sessionEntries]);

  return (
    <div
      className="modal-backdrop rs-backdrop"
      data-open={open}
      aria-hidden={!open}
      inert={!open || undefined}
      onClick={onClose}
    >
      <div className="rs-studio" onClick={(e) => e.stopPropagation()}>
        <div className="rs-header">
          <div className="rs-brand">
            <RoseraLogo size={18} className="agent-logo" />
            <span>Storage Explorer</span>
            {origin && <span className="rs-toast-pill">{origin}</span>}
            {toast && <span className="rs-toast-pill">{toast}</span>}
          </div>

          <div className="rs-header-actions">
            <select
              className="rs-select"
              value={targetTabId}
              onChange={(e) => setTargetTabId(e.target.value)}
            >
              {tabs.map((t) => (
                <option key={t.id} value={t.id}>
                  Tab: {t.title || t.url}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="rs-search-res"
              placeholder={useRegex ? 'Regex search...' : 'Unified search...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <label className="rs-check">
              <input
                type="checkbox"
                checked={useRegex}
                onChange={(e) => setUseRegex(e.target.checked)}
              />
              <span>Regex</span>
            </label>
            <input
              type="text"
              className="rs-search-res"
              placeholder="Replace value..."
              value={replaceValue}
              onChange={(e) => setReplaceValue(e.target.value)}
            />
            <button type="button" className="btn-light-sm" onClick={refreshAll}>
              Refresh
            </button>
            <button type="button" className="icon-btn" onClick={onClose} title="Close">
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="rt-nav-tabs">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`insp-tab ${section === s.id ? 'is-active' : ''}`}
              onClick={() => setSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="rt-body">
          {/* 1. OVERVIEW & ANALYTICS */}
          {section === 'overview' && (
            <div className="rt-analytics-grid">
              <div className="shield-card">
                <div className="shield-title">Storage Quota &amp; Usage (Chromium Estimated)</div>
                <div className="rt-stat-grid">
                  <div>Used: {formatBytes(overview?.usageBytes ?? 0)}</div>
                  <div>Quota: {formatBytes(overview?.quotaBytes ?? 0)}</div>
                  <div>Cookies: {overview?.counts.cookies ?? 0}</div>
                  <div>LocalStorage: {overview?.counts.localStorage ?? 0}</div>
                  <div>SessionStorage: {overview?.counts.sessionStorage ?? 0}</div>
                  <div>IndexedDBs: {overview?.counts.indexedDB ?? 0}</div>
                  <div>Caches: {overview?.counts.cacheStorage ?? 0}</div>
                  <div>Service Workers: {overview?.counts.serviceWorkers ?? 0}</div>
                </div>
              </div>

              <div className="shield-card">
                <div className="shield-title">Usage Breakdown</div>
                {(overview?.breakdown ?? []).length === 0 ? (
                  <div className="shield-sub">No breakdown reported for this origin.</div>
                ) : (
                  (overview?.breakdown ?? []).map((b) => (
                    <div key={b.storageType} className="shield-stats">
                      <span>{b.storageType}</span>
                      <span>{formatBytes(b.usage)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="shield-card">
                <div className="shield-title">OPFS &amp; Storage Buckets</div>
                <div className="shield-sub">
                  OPFS: {overview?.opfsSupported ? `Supported (${overview.opfsFiles.length} root entries)` : 'Not available'}
                </div>
                {overview?.opfsFiles.slice(0, 8).map((f) => (
                  <div key={f} className="net-url">{f}</div>
                ))}
                <div className="shield-sub">
                  Storage Buckets: {overview?.bucketsSupported ? `Supported (${overview.buckets.length})` : 'Not supported on this origin'}
                </div>
              </div>

              {unifiedMatches.length > 0 && (
                <div className="shield-card">
                  <div className="shield-title">Unified Search Matches ({unifiedMatches.length})</div>
                  {unifiedMatches.map((m, i) => (
                    <div
                      key={i}
                      className="net-row"
                      onClick={() => setSection(m.section)}
                    >
                      <div className="net-row-top">
                        <span className="net-method">{m.label}</span>
                      </div>
                      <div className="net-url">{m.preview}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. COOKIES */}
          {section === 'cookies' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="insp-btn-row">
                  <button
                    type="button"
                    className="btn-light-sm"
                    onClick={async () => {
                      const url = targetTab?.url || '';
                      for (const name of selectedCookies) {
                        await window.rosera.removeCookie(targetTabId, url, name);
                      }
                      setSelectedCookies([]);
                      refreshAll();
                    }}
                    disabled={selectedCookies.length === 0}
                  >
                    Delete Selected ({selectedCookies.length})
                  </button>
                  <button
                    type="button"
                    className="btn-light-sm"
                    onClick={() => {
                      const safe = cookies.filter((c) => !c.sensitive && !c.httpOnly);
                      window.rosera.exportResponseFile(
                        'rosera-test-cookies.json',
                        JSON.stringify(safe, null, 2),
                        false
                      );
                    }}
                  >
                    Export Non-Sensitive
                  </button>
                </div>

                <div className="shield-card">
                  <div className="shield-title">Create / Edit Cookie</div>
                  <div className="rs-kv-row">
                    <input
                      type="text"
                      className="insp-input"
                      placeholder="Name"
                      value={cookieForm.name}
                      onChange={(e) => setCookieForm({ ...cookieForm, name: e.target.value })}
                    />
                    <input
                      type="text"
                      className="insp-input"
                      placeholder="Value"
                      value={cookieForm.value}
                      onChange={(e) => setCookieForm({ ...cookieForm, value: e.target.value })}
                    />
                  </div>
                  <div className="insp-btn-row">
                    <label className="rs-check">
                      <input
                        type="checkbox"
                        checked={cookieForm.secure}
                        onChange={(e) => setCookieForm({ ...cookieForm, secure: e.target.checked })}
                      />
                      <span>Secure</span>
                    </label>
                    <label className="rs-check">
                      <input
                        type="checkbox"
                        checked={cookieForm.httpOnly}
                        onChange={(e) => setCookieForm({ ...cookieForm, httpOnly: e.target.checked })}
                      />
                      <span>HttpOnly</span>
                    </label>
                    <select
                      className="rs-select"
                      value={cookieForm.sameSite}
                      onChange={(e) =>
                        setCookieForm({
                          ...cookieForm,
                          sameSite: e.target.value as CookieItem['sameSite'],
                        })
                      }
                    >
                      <option value="lax">SameSite: Lax</option>
                      <option value="strict">SameSite: Strict</option>
                      <option value="no_restriction">SameSite: None</option>
                    </select>
                    <button
                      type="button"
                      className="btn-pink-sm"
                      onClick={async () => {
                        if (!targetTab?.url || !cookieForm.name.trim()) return;
                        await window.rosera.setCookie(targetTabId, targetTab.url, {
                          name: cookieForm.name.trim(),
                          value: cookieForm.value,
                          domain: '',
                          path: cookieForm.path,
                          expires: Math.floor(Date.now() / 1000) + 86400,
                          secure: cookieForm.secure,
                          httpOnly: cookieForm.httpOnly,
                          sameSite: cookieForm.sameSite,
                        });
                        setCookieForm({ ...cookieForm, name: '', value: '' });
                        refreshAll();
                      }}
                    >
                      Save Cookie
                    </button>
                  </div>
                </div>

                {cookies
                  .filter((c) => filterMatcher(c.name) || (!c.sensitive && filterMatcher(c.value)))
                  .map((c) => {
                    const masked = c.sensitive && !revealedKeys.has(`ck:${c.name}`);
                    return (
                      <div
                        key={`${c.domain}-${c.name}`}
                        className="net-row"
                        onClick={() =>
                          setCookieForm({
                            name: c.name,
                            value: masked ? '' : c.value,
                            path: c.path,
                            secure: c.secure,
                            httpOnly: c.httpOnly,
                            sameSite: c.sameSite,
                          })
                        }
                      >
                        <div className="net-row-top">
                          <input
                            type="checkbox"
                            checked={selectedCookies.includes(c.name)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedCookies((prev) =>
                                e.target.checked
                                  ? [...prev, c.name]
                                  : prev.filter((n) => n !== c.name)
                              )
                            }
                          />
                          <span className="net-method">{c.name}</span>
                          <span className="net-type">{c.domain}</span>
                          {c.httpOnly && <span className="net-payload-tag">HttpOnly</span>}
                          {c.secure && <span className="net-payload-tag">Secure</span>}
                          <span className="net-type">{c.sameSite}</span>
                          {c.sensitive && (
                            <button
                              type="button"
                              className="btn-mini"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRevealedKeys((prev) => {
                                  const next = new Set(prev);
                                  const k = `ck:${c.name}`;
                                  if (next.has(k)) next.delete(k);
                                  else next.add(k);
                                  return next;
                                });
                              }}
                            >
                              {masked ? 'Reveal' : 'Mask'}
                            </button>
                          )}
                        </div>
                        <div className="net-url">
                          {masked ? '••••••••••••' : c.value} · {c.size}B ·{' '}
                          {c.expires ? new Date(c.expires * 1000).toLocaleString() : 'Session'}
                        </div>
                      </div>
                    );
                  })}
              </div>

              <div className="rt-detail-col">
                <div className="shield-card">
                  <div className="shield-title">Cookie Safety Policy</div>
                  <div className="shield-sub">
                    Sensitive cookies (tokens, session IDs, auth) are masked by default and excluded from non-sensitive exports and portable snapshots.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3 & 4. LOCAL / SESSION STORAGE */}
          {section === 'localStorage' && renderKvSection(true, localEntries)}
          {section === 'sessionStorage' && renderKvSection(false, sessionEntries)}

          {/* 5. INDEXEDDB */}
          {section === 'indexedDB' && (
            <div className="rt-split">
              <div className="rt-list-col">
                {idbs.length === 0 ? (
                  <div className="insp-empty">No IndexedDB databases found for {origin}.</div>
                ) : (
                  idbs.map((db) => (
                    <div key={db.name} className="shield-card">
                      <div className="shield-card-row">
                        <span className="shield-title">
                          {db.name} (v{db.version})
                        </span>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={() => setConfirmDeleteDb(db.name)}
                        >
                          Delete DB
                        </button>
                      </div>
                      <div className="insp-btn-row">
                        {db.objectStores.map((os) => (
                          <button
                            key={os.name}
                            type="button"
                            className={
                              selectedDb === db.name && selectedStore === os.name
                                ? 'btn-pink-sm'
                                : 'btn-light-sm'
                            }
                            onClick={() => {
                              setSelectedDb(db.name);
                              setSelectedStore(os.name);
                              loadIdbPage(db.name, os.name, 0);
                            }}
                          >
                            {os.name} (key: {os.keyPath})
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}

                {confirmDeleteDb && (
                  <div className="shield-card">
                    <div className="shield-title">Confirm Delete Database: {confirmDeleteDb}?</div>
                    <div className="insp-btn-row">
                      <button
                        type="button"
                        className="btn-pink-sm"
                        onClick={async () => {
                          await window.rosera.deleteIndexedDb(targetTabId, origin, confirmDeleteDb);
                          setConfirmDeleteDb(null);
                          setIdbRecords([]);
                          refreshAll();
                        }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => setConfirmDeleteDb(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="rt-detail-col">
                {!selectedStore ? (
                  <div className="insp-empty">Select an Object Store to browse, add, or export records.</div>
                ) : (
                  <div className="rs-body-editor">
                    <div className="insp-btn-row">
                      <button
                        type="button"
                        className="btn-light-sm"
                        disabled={idbSkip === 0}
                        onClick={() => loadIdbPage(selectedDb, selectedStore, Math.max(0, idbSkip - 40))}
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        disabled={!idbHasMore}
                        onClick={() => loadIdbPage(selectedDb, selectedStore, idbSkip + 40)}
                      >
                        Next
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.exportResponseFile(
                            `${selectedDb}-${selectedStore}.json`,
                            JSON.stringify(idbRecords, null, 2),
                            false
                          )
                        }
                      >
                        Export Store
                      </button>
                    </div>

                    <div className="insp-selector-row">
                      <input
                        type="text"
                        className="insp-input"
                        value={idbNewJson}
                        onChange={(e) => setIdbNewJson(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-pink-sm"
                        onClick={async () => {
                          try {
                            const val = JSON.parse(idbNewJson);
                            const out = await window.rosera.putIndexedDbRecord(
                              targetTabId,
                              selectedDb,
                              selectedStore,
                              val
                            );
                            if (!out.ok) showToast(out.error || 'Put failed');
                            else loadIdbPage(selectedDb, selectedStore, idbSkip);
                          } catch {
                            showToast('Invalid JSON');
                          }
                        }}
                      >
                        Put Record
                      </button>
                    </div>

                    {idbRecords.map((rec, idx) => (
                      <div key={idx} className="net-row">
                        <div className="net-row-top">
                          <span className="net-method">key: {JSON.stringify(rec.primaryKey)}</span>
                          <button
                            type="button"
                            className="btn-mini"
                            onClick={async () => {
                              await window.rosera.deleteIndexedDbRecord(
                                targetTabId,
                                selectedDb,
                                selectedStore,
                                rec.primaryKey
                              );
                              loadIdbPage(selectedDb, selectedStore, idbSkip);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                        <pre className="net-detail-pre">{JSON.stringify(rec.value, null, 2)}</pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. CACHE STORAGE */}
          {section === 'cacheStorage' && (
            <div className="rt-split">
              <div className="rt-list-col">
                {caches.length === 0 ? (
                  <div className="insp-empty">No Cache Storage buckets found for {origin}.</div>
                ) : (
                  caches.map((c) => (
                    <div
                      key={c.cacheId}
                      className={`net-row ${selectedCacheId === c.cacheId ? 'is-selected' : ''}`}
                      onClick={async () => {
                        setSelectedCacheId(c.cacheId);
                        const res = await window.rosera.listCacheEntries(targetTabId, c.cacheId, 0, 60);
                        setCacheEntries(res.entries);
                      }}
                    >
                      <div className="net-row-top">
                        <span className="net-method">{c.cacheName}</span>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await window.rosera.deleteCache(targetTabId, c.cacheId);
                            setCacheEntries([]);
                            refreshAll();
                          }}
                        >
                          Clear Cache
                        </button>
                      </div>
                    </div>
                  ))
                )}

                {cacheEntries
                  .filter((ce) => filterMatcher(ce.requestURL))
                  .map((ce) => (
                    <div
                      key={ce.requestURL}
                      className={`net-row ${
                        selectedCacheEntry?.requestURL === ce.requestURL ? 'is-selected' : ''
                      }`}
                      onClick={async () => {
                        setSelectedCacheEntry(ce);
                        const body = await window.rosera.getCachedBody(
                          targetTabId,
                          selectedCacheId,
                          ce.requestURL
                        );
                        setCachedBody(body);
                      }}
                    >
                      <div className="net-row-top">
                        <span className="net-method">{ce.requestMethod}</span>
                        <span className="net-status">{ce.responseStatus}</span>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await window.rosera.deleteCacheEntry(
                              targetTabId,
                              selectedCacheId,
                              ce.requestURL
                            );
                            const res = await window.rosera.listCacheEntries(
                              targetTabId,
                              selectedCacheId,
                              0,
                              60
                            );
                            setCacheEntries(res.entries);
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <div className="net-url">{ce.requestURL}</div>
                    </div>
                  ))}
              </div>

              <div className="rt-detail-col">
                {!selectedCacheEntry ? (
                  <div className="insp-empty">Select a cached resource to preview or replay.</div>
                ) : (
                  <div className="rs-body-editor">
                    <div className="insp-btn-row">
                      <button
                        type="button"
                        className="btn-pink-sm"
                        onClick={() => {
                          const req = createBlankRequest(selectedCacheEntry.requestURL);
                          req.method = selectedCacheEntry.requestMethod as ReplayRequest['method'];
                          req.url = selectedCacheEntry.requestURL;
                          req.originalSnapshot = {
                            statusCode: selectedCacheEntry.responseStatus,
                            headers: Object.fromEntries(
                              selectedCacheEntry.responseHeaders.map((h) => [h.name, h.value])
                            ),
                            body: cachedBody,
                          };
                          onOpenReplay(req);
                        }}
                      >
                        Compare / Replay in Studio
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.exportResponseFile('cached-resource.txt', cachedBody, true)
                        }
                      >
                        Export
                      </button>
                    </div>
                    <pre className="net-detail-pre">
                      {(() => {
                        try {
                          return atob(cachedBody).slice(0, 60000);
                        } catch {
                          return cachedBody;
                        }
                      })()}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. SERVICE WORKERS */}
          {section === 'serviceWorkers' && (
            <div className="rt-list-col">
              <div className="insp-btn-row">
                <button
                  type="button"
                  className={swBypass ? 'btn-pink-sm' : 'btn-light-sm'}
                  onClick={async () => {
                    const next = !swBypass;
                    await window.rosera.controlServiceWorker(
                      targetTabId,
                      next ? 'bypass-on' : 'bypass-off',
                      origin
                    );
                    setSwBypass(next);
                  }}
                >
                  {swBypass ? 'Bypass for Network: ON' : 'Bypass for Network: OFF'}
                </button>
              </div>
              {sws.length === 0 ? (
                <div className="insp-empty">No Service Workers registered for {origin}.</div>
              ) : (
                sws.map((sw) => (
                  <div key={sw.registrationId} className="shield-card">
                    <div className="shield-title">{sw.scriptURL || sw.scopeURL}</div>
                    <div className="shield-sub">
                      Scope: {sw.scopeURL} · Status: {sw.status || 'unknown'} ({sw.runningStatus || 'unknown'})
                    </div>
                    <div className="insp-btn-row">
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlServiceWorker(targetTabId, 'update', sw.scopeURL)
                        }
                      >
                        Update
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlServiceWorker(targetTabId, 'start', sw.scopeURL)
                        }
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlServiceWorker(targetTabId, 'stop', sw.scopeURL)
                        }
                      >
                        Stop
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={async () => {
                          await window.rosera.controlServiceWorker(
                            targetTabId,
                            'unregister',
                            sw.scopeURL
                          );
                          refreshAll();
                        }}
                      >
                        Unregister
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => setSection('cacheStorage')}
                      >
                        View Cache Storage
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 8. LIVE STORAGE MONITOR */}
          {section === 'monitor' && (
            <div className="rt-list-col">
              <div className="insp-btn-row">
                <button
                  type="button"
                  className={monitorPaused ? 'btn-pink-sm' : 'btn-light-sm'}
                  onClick={async () => {
                    await window.rosera.setStorageMonitorPaused(!monitorPaused);
                    setMonitorPaused(!monitorPaused);
                  }}
                >
                  {monitorPaused ? 'Resume Monitor' : 'Pause Monitor'}
                </button>
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => window.rosera.clearStorageMonitor(targetTabId)}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() =>
                    window.rosera.exportResponseFile(
                      'rosera-storage-timeline.json',
                      JSON.stringify(monitorEvents, null, 2),
                      false
                    )
                  }
                >
                  Export Timeline
                </button>
              </div>
              {monitorEvents.length === 0 ? (
                <div className="insp-empty">No live storage events observed yet.</div>
              ) : (
                monitorEvents
                  .slice()
                  .reverse()
                  .map((ev) => (
                    <div key={ev.id} className="net-row">
                      <div className="net-row-top">
                        <span className="net-method">{ev.storageType}</span>
                        <span className="net-status">{ev.action.toUpperCase()}</span>
                        <span className="net-type">{ev.key}</span>
                        <span className="net-type">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      {(ev.oldValue !== undefined || ev.newValue !== undefined) && (
                        <div className="net-url">
                          {ev.oldValue !== undefined ? `${ev.oldValue} → ` : ''}
                          {ev.newValue ?? ''}
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          )}

          {/* 9. SNAPSHOTS & TIME MACHINE */}
          {section === 'snapshots' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="shield-card">
                  <div className="shield-title">Create Non-Sensitive Storage Snapshot</div>
                  <input
                    type="text"
                    className="insp-input"
                    placeholder="Snapshot name..."
                    value={snapName}
                    onChange={(e) => setSnapName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="insp-input"
                    placeholder="Notes (optional)"
                    value={snapNotes}
                    onChange={(e) => setSnapNotes(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-pink-sm"
                    onClick={async () => {
                      await window.rosera.createStorageSnapshot(targetTabId, snapName, snapNotes, [
                        'cookies',
                        'localStorage',
                        'sessionStorage',
                        'indexedDB',
                      ]);
                      setSnapName('');
                      setSnapNotes('');
                      refreshAll();
                      showToast('Snapshot created');
                    }}
                  >
                    Capture Snapshot
                  </button>
                </div>

                {snapshots.map((s) => (
                  <div key={s.id} className="net-row">
                    <div className="net-row-top">
                      <span className="net-method">{s.name}</span>
                      <span className="net-type">{s.origin}</span>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={async () => {
                          if (!origin) return;
                          for (const e of s.localStorage) {
                            await window.rosera.setDomStorage(targetTabId, origin, true, e.key, e.value);
                          }
                          for (const e of s.sessionStorage) {
                            await window.rosera.setDomStorage(targetTabId, origin, false, e.key, e.value);
                          }
                          refreshAll();
                          showToast('Restored non-sensitive entries');
                        }}
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={() =>
                          window.rosera.exportResponseFile(
                            `${s.name.replace(/\s+/g, '_')}.rosera-snapshot.json`,
                            JSON.stringify(s, null, 2),
                            false
                          )
                        }
                      >
                        Export
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={async () => {
                          const next = await window.rosera.saveStorageSnapshots(
                            snapshots.filter((x) => x.id !== s.id)
                          );
                          setSnapshots(next);
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <div className="net-url">
                      LS: {s.localStorage.length} · SS: {s.sessionStorage.length} · Cookies: {s.cookies.length}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                <div className="shield-title">Compare Two Snapshots</div>
                <div className="insp-btn-row">
                  <select
                    className="rs-select"
                    value={diffLeftId}
                    onChange={(e) => setDiffLeftId(e.target.value)}
                  >
                    <option value="">Select Baseline...</option>
                    {snapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="rs-select"
                    value={diffRightId}
                    onChange={(e) => setDiffRightId(e.target.value)}
                  >
                    <option value="">Select Target...</option>
                    {snapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {snapDiffRows.length === 0 ? (
                  <div className="insp-empty">Select two snapshots to see added, removed, and modified entries.</div>
                ) : (
                  <div className="rs-diff-table">
                    {snapDiffRows.map((d, i) => (
                      <div key={i} className={`rs-diff-row is-${d.kind}`}>
                        <span className="rs-diff-path">
                          [{d.scope}] {d.key}
                        </span>
                        <span className="rs-diff-val">{d.leftVal}</span>
                        <span className="rs-diff-val">{d.rightVal}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Import JSON Preview Modal */}
        {kvImportOpen && (
          <div className="modal-backdrop" data-open="true" onClick={() => setKvImportOpen(false)}>
            <div className="ws-modal" onClick={(e) => e.stopPropagation()}>
              <h3>Import JSON into {section}</h3>
              <textarea
                className="insp-textarea"
                rows={5}
                placeholder='{"theme":"pink","debug":"1"}'
                value={kvImportJson}
                onChange={(e) => setKvImportJson(e.target.value)}
              />
              <div className="shield-sub">
                Preview: {importPreview.length} entries (
                {importPreview.filter((p) => p.status === 'create').length} create,{' '}
                {importPreview.filter((p) => p.status === 'overwrite').length} overwrite)
              </div>
              <div className="ws-modal-actions">
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => setKvImportOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-pink-sm"
                  disabled={importPreview.length === 0}
                  onClick={async () => {
                    if (!origin) return;
                    const isLocal = section === 'localStorage';
                    for (const row of importPreview) {
                      await window.rosera.setDomStorage(targetTabId, origin, isLocal, row.key, row.value);
                    }
                    setKvImportOpen(false);
                    setKvImportJson('');
                    refreshAll();
                    showToast(`Imported ${importPreview.length} entries`);
                  }}
                >
                  Apply Import
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
