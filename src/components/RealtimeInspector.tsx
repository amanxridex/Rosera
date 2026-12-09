import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon } from './Icons';
import { JsonTreeView } from './JsonTreeView';
import { RoseraLogo } from './RoseraLogo';
import type {
  RealtimeSessionRecord,
  RealtimeSnapshot,
  RealtimeTemplate,
  WsMessage,
} from '../types';
import { diffJsonStrings, formatBytes, formatHexDump } from '../utils/replay-utils';
import {
  computeConnectionStats,
  exportSessionData,
  generateSseCode,
  generateWsCode,
  reconstructSseText,
  type RealtimeCodeLang,
  type SessionExportFormat,
} from '../utils/realtime-utils';

interface RealtimeInspectorProps {
  open: boolean;
  activeTabId: string | null;
  onClose: () => void;
}

type SectionTab = 'connections' | 'messages' | 'sse' | 'playground' | 'analytics' | 'sessions';
type MsgViewMode = 'json' | 'raw' | 'hex' | 'base64';

const DEFAULT_TEMPLATES: RealtimeTemplate[] = [
  { id: 'tpl-1', name: 'Ping JSON', mode: 'json', payload: '{"type":"ping","ts":1}' },
  { id: 'tpl-2', name: 'Subscribe', mode: 'json', payload: '{"action":"subscribe","channel":"updates"}' },
];

export const RealtimeInspector: React.FC<RealtimeInspectorProps> = ({
  open,
  activeTabId,
  onClose,
}) => {
  const [section, setSection] = useState<SectionTab>('connections');
  const [scopeAllTabs, setScopeAllTabs] = useState(false);
  const [snap, setSnap] = useState<RealtimeSnapshot | null>(null);
  const [loadedSession, setLoadedSession] = useState<RealtimeSessionRecord | null>(null);
  const [sessions, setSessions] = useState<RealtimeSessionRecord[]>([]);

  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<WsMessage | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [msgView, setMsgView] = useState<MsgViewMode>('json');

  // Filters & stream controls
  const [uiStreamPaused, setUiStreamPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [dirFilter, setDirFilter] = useState<'all' | 'in' | 'out'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [connFilter, setConnFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [minSize, setMinSize] = useState(0);
  const [onlyErrors, setOnlyErrors] = useState(false);

  // Playground state
  const [pgUrl, setPgUrl] = useState('wss://echo.websocket.events');
  const [pgProto, setPgProto] = useState('');
  const [activePgId, setActivePgId] = useState<string | null>(null);
  const [pgMode, setPgMode] = useState<'text' | 'json' | 'binary'>('json');
  const [pgPayload, setPgPayload] = useState('{"hello":"rosera"}');
  const [templates, setTemplates] = useState<RealtimeTemplate[]>(() => {
    try {
      const saved = localStorage.getItem('rosera:ws-templates');
      return saved ? JSON.parse(saved) : DEFAULT_TEMPLATES;
    } catch {
      return DEFAULT_TEMPLATES;
    }
  });

  // Codegen & sessions
  const [codeLang, setCodeLang] = useState<RealtimeCodeLang>('javascript');
  const [sessionName, setSessionName] = useState('');
  const [limitInput, setLimitInput] = useState(2000);
  const [sseContinuous, setSseContinuous] = useState(false);
  const [toast, setToast] = useState('');

  const msgListRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 1800);
  };

  const refreshSnapshot = async () => {
    if (uiStreamPaused) return;
    const data = await window.rosera.getRealtimeSnapshot(
      scopeAllTabs ? undefined : activeTabId ?? undefined
    );
    setSnap(data);
    setLimitInput(data.maxMessages);
  };

  useEffect(() => {
    if (!open) return;
    refreshSnapshot();
    window.rosera.getRealtimeSessions().then(setSessions);
    const unsub = window.rosera.onRealtimeUpdate(refreshSnapshot);
    return () => unsub();
  }, [open, activeTabId, scopeAllTabs, uiStreamPaused]);

  const activeData = loadedSession ?? snap;
  const connections = activeData?.connections ?? [];
  const allMessages = activeData?.messages ?? [];
  const sseStreams = activeData?.sseStreams ?? [];
  const sseEvents = activeData?.sseEvents ?? [];

  const filteredMessages = useMemo(() => {
    let re: RegExp | null = null;
    if (useRegex && searchQuery.trim()) {
      try {
        re = new RegExp(searchQuery, 'i');
      } catch {
        re = null;
      }
    }
    const q = searchQuery.trim().toLowerCase();

    return allMessages
      .filter((m) => {
        if (dirFilter !== 'all' && m.direction !== dirFilter) return false;
        if (typeFilter !== 'all' && m.messageType !== typeFilter) return false;
        if (connFilter !== 'all' && m.connectionId !== connFilter) return false;
        if (minSize > 0 && m.sizeBytes < minSize) return false;
        if (onlyErrors && !m.isError) return false;
        if (q) {
          if (re) return re.test(m.payloadText);
          return m.payloadText.toLowerCase().includes(q);
        }
        return true;
      })
      .slice(-250);
  }, [allMessages, dirFilter, typeFilter, connFilter, minSize, onlyErrors, searchQuery, useRegex]);

  useEffect(() => {
    if (autoScroll && section === 'messages' && msgListRef.current) {
      msgListRef.current.scrollTop = msgListRef.current.scrollHeight;
    }
  }, [filteredMessages.length, autoScroll, section]);

  const selectedConn = useMemo(
    () => connections.find((c) => c.id === selectedConnId) ?? connections[0] ?? null,
    [connections, selectedConnId]
  );

  const selectedMsgJson = useMemo(() => {
    if (!selectedMsg) return { ok: false, data: null as unknown };
    try {
      return { ok: true, data: JSON.parse(selectedMsg.payloadText) };
    } catch {
      return { ok: false, data: null };
    }
  }, [selectedMsg]);

  const comparedMsgs = useMemo(() => {
    if (compareIds.length !== 2) return null;
    const a = allMessages.find((m) => m.id === compareIds[0]);
    const b = allMessages.find((m) => m.id === compareIds[1]);
    if (!a || !b) return null;
    return {
      a,
      b,
      diff: diffJsonStrings(a.payloadText, b.payloadText),
      sizeDelta: b.sizeBytes - a.sizeBytes,
      timeDelta: b.timestamp - a.timestamp,
    };
  }, [compareIds, allMessages]);

  const activePgConn = useMemo(() => {
    const list = snap?.playgroundConnections ?? [];
    return list.find((c) => c.id === activePgId) ?? list[list.length - 1] ?? null;
  }, [snap?.playgroundConnections, activePgId]);

  const pgConnMessages = useMemo(() => {
    if (!activePgConn) return [];
    return (snap?.playgroundMessages ?? []).filter((m) => m.connectionId === activePgConn.id);
  }, [snap?.playgroundMessages, activePgConn]);

  const saveTemplate = () => {
    const next: RealtimeTemplate[] = [
      ...templates,
      { id: `tpl-${Date.now()}`, name: `Template ${templates.length + 1}`, mode: pgMode, payload: pgPayload },
    ];
    setTemplates(next);
    localStorage.setItem('rosera:ws-templates', JSON.stringify(next));
    showToast('Template saved');
  };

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
            <span>WebSocket &amp; SSE Inspector</span>
            {loadedSession && (
              <span className="rs-toast-pill">
                Viewing Session: {loadedSession.name}
              </span>
            )}
            {toast && <span className="rs-toast-pill">{toast}</span>}
          </div>

          <div className="rs-header-actions">
            {loadedSession && (
              <button
                type="button"
                className="btn-pink-sm"
                onClick={() => setLoadedSession(null)}
              >
                Back to Live
              </button>
            )}
            <label className="rs-check">
              <input
                type="checkbox"
                checked={scopeAllTabs}
                onChange={(e) => setScopeAllTabs(e.target.checked)}
              />
              <span>All Tabs</span>
            </label>
            <button
              type="button"
              className={snap?.paused ? 'btn-pink-sm' : 'btn-light-sm'}
              onClick={async () => {
                await window.rosera.setRealtimePaused(!snap?.paused);
                refreshSnapshot();
              }}
            >
              {snap?.paused ? 'Capture Paused' : 'Pause Capture'}
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => window.rosera.clearRealtime(scopeAllTabs ? undefined : activeTabId ?? undefined)}
            >
              Clear
            </button>
            <button type="button" className="icon-btn" onClick={onClose} title="Close">
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="rt-nav-tabs">
          {(
            [
              ['connections', `Live Connections (${connections.length})`],
              ['messages', `Messages (${allMessages.length})`],
              ['sse', `SSE Streams (${sseStreams.length})`],
              ['playground', 'Playground'],
              ['analytics', 'Analytics'],
              ['sessions', `Saved Sessions (${sessions.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`insp-tab ${section === id ? 'is-active' : ''}`}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="rt-body">
          {/* 1. LIVE CONNECTIONS */}
          {section === 'connections' && (
            <div className="rt-split">
              <div className="rt-list-col">
                {connections.length === 0 ? (
                  <div className="insp-empty">No WebSocket connections detected on this tab yet.</div>
                ) : (
                  connections.map((c) => (
                    <div
                      key={c.id}
                      className={`net-row ${selectedConn?.id === c.id ? 'is-selected' : ''}`}
                      onClick={() => setSelectedConnId(c.id)}
                    >
                      <div className="net-row-top">
                        <span className="net-method">{c.status.toUpperCase()}</span>
                        <span className="net-status">
                          ↑{c.sentCount} ↓{c.receivedCount}
                        </span>
                        <span className="net-type">{formatBytes(c.totalBytes)}</span>
                      </div>
                      <div className="net-url" title={c.url}>
                        {c.url}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="rt-detail-col">
                {!selectedConn ? (
                  <div className="insp-empty">Select a WebSocket connection to inspect handshake &amp; codegen.</div>
                ) : (
                  <div className="rs-body-editor">
                    <div className="shield-card">
                      <div className="shield-title">{selectedConn.url}</div>
                      <div className="shield-stats">
                        <span>Status: {selectedConn.status}</span>
                        <span>Protocol: {selectedConn.protocol || 'default'}</span>
                        <span>
                          Duration: {Math.round(((selectedConn.closedAt ?? Date.now()) - selectedConn.createdAt) / 1000)}s
                        </span>
                      </div>
                    </div>

                    <div className="insp-label">Handshake Headers</div>
                    <pre className="net-detail-pre">
                      {JSON.stringify(
                        {
                          statusCode: selectedConn.statusCode,
                          requestHeaders: selectedConn.requestHeaders,
                          responseHeaders: selectedConn.responseHeaders,
                        },
                        null,
                        2
                      )}
                    </pre>

                    <div className="insp-label">Client Code Generation</div>
                    <div className="insp-btn-row">
                      {(['javascript', 'nodejs', 'python', 'rust'] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          className={codeLang === l ? 'btn-pink-sm' : 'btn-light-sm'}
                          onClick={() => setCodeLang(l)}
                        >
                          {l}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => {
                          navigator.clipboard.writeText(generateWsCode(selectedConn.url, codeLang));
                          showToast('Code copied');
                        }}
                      >
                        Copy
                      </button>
                    </div>
                    <pre className="net-detail-pre">{generateWsCode(selectedConn.url, codeLang)}</pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. MESSAGES & COMPARISON */}
          {section === 'messages' && (
            <div className="rt-messages-layout">
              <div className="rt-filter-bar">
                <select
                  className="rs-select"
                  value={dirFilter}
                  onChange={(e) => setDirFilter(e.target.value as 'all' | 'in' | 'out')}
                >
                  <option value="all">All Directions</option>
                  <option value="in">Incoming (↓)</option>
                  <option value="out">Outgoing (↑)</option>
                </select>
                <select
                  className="rs-select"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="all">All Types</option>
                  <option value="json">JSON</option>
                  <option value="text">Text</option>
                  <option value="xml">XML</option>
                  <option value="binary">Binary</option>
                </select>
                <select
                  className="rs-select"
                  value={connFilter}
                  onChange={(e) => setConnFilter(e.target.value)}
                >
                  <option value="all">All Connections</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.url.slice(0, 40)}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="insp-input"
                  style={{ maxWidth: 200 }}
                  placeholder={useRegex ? 'Regex filter...' : 'Search payload / JSON...'}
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
                <label className="rs-check">
                  <input
                    type="checkbox"
                    checked={onlyErrors}
                    onChange={(e) => setOnlyErrors(e.target.checked)}
                  />
                  <span>Errors</span>
                </label>
                <label className="rs-check">
                  <span>Min B:</span>
                  <input
                    type="number"
                    className="rs-timeout-input"
                    value={minSize}
                    onChange={(e) => setMinSize(Number(e.target.value) || 0)}
                  />
                </label>
                <button
                  type="button"
                  className={uiStreamPaused ? 'btn-pink-sm' : 'btn-light-sm'}
                  onClick={() => setUiStreamPaused((p) => !p)}
                >
                  {uiStreamPaused ? 'Resume UI' : 'Pause UI'}
                </button>
                <label className="rs-check">
                  <input
                    type="checkbox"
                    checked={autoScroll}
                    onChange={(e) => setAutoScroll(e.target.checked)}
                  />
                  <span>Auto-scroll</span>
                </label>
              </div>

              <div className="rt-split">
                <div ref={msgListRef} className="rt-list-col">
                  {filteredMessages.length === 0 ? (
                    <div className="insp-empty">No matching WebSocket messages.</div>
                  ) : (
                    filteredMessages.map((m) => {
                      const isChecked = compareIds.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          className={`net-row ${m.isError ? 'is-blocked' : ''} ${
                            selectedMsg?.id === m.id ? 'is-selected' : ''
                          }`}
                          onClick={() => setSelectedMsg(m)}
                        >
                          <div className="net-row-top">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setCompareIds((prev) => [...prev.slice(-1), m.id]);
                                } else {
                                  setCompareIds((prev) => prev.filter((id) => id !== m.id));
                                }
                              }}
                              title="Select 2 messages to compare"
                            />
                            <span className="net-method">
                              {m.direction === 'in' ? '↓ IN' : '↑ OUT'}
                            </span>
                            <span className="net-status">{m.messageType.toUpperCase()}</span>
                            <span className="net-type">
                              {m.sizeBytes}B · +{m.elapsedMs}ms
                            </span>
                            <span className="net-type">
                              {new Date(m.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <div className="net-url">{m.payloadText.slice(0, 180)}</div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="rt-detail-col">
                  {comparedMsgs ? (
                    <div className="rs-diff-wrap">
                      <div className="insp-btn-row">
                        <span className="rs-col-title">Message Comparison</span>
                        <button
                          type="button"
                          className="btn-light-sm"
                          onClick={() => setCompareIds([])}
                        >
                          Clear Compare
                        </button>
                      </div>
                      <div className="rs-diff-summary">
                        <span>
                          Size: {comparedMsgs.a.sizeBytes}B → {comparedMsgs.b.sizeBytes}B (
                          {comparedMsgs.sizeDelta >= 0 ? `+${comparedMsgs.sizeDelta}` : comparedMsgs.sizeDelta}
                          B)
                        </span>
                        <span>Time delta: {comparedMsgs.timeDelta}ms</span>
                      </div>
                      <div className="rs-diff-table">
                        {comparedMsgs.diff.map((row) => (
                          <div key={row.path} className={`rs-diff-row is-${row.kind}`}>
                            <span className="rs-diff-path">{row.path}</span>
                            <span className="rs-diff-val">{row.leftVal}</span>
                            <span className="rs-diff-val">{row.rightVal}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : !selectedMsg ? (
                    <div className="insp-empty">
                      Click any message to inspect it, or check 2 messages to compare side-by-side.
                    </div>
                  ) : (
                    <div className="rs-body-editor">
                      <div className="insp-btn-row">
                        {(['json', 'raw', 'hex', 'base64'] as const).map((vm) => (
                          <button
                            key={vm}
                            type="button"
                            className={msgView === vm ? 'btn-pink-sm' : 'btn-light-sm'}
                            onClick={() => setMsgView(vm)}
                          >
                            {vm.toUpperCase()}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="btn-light-sm"
                          onClick={() => {
                            setPgPayload(selectedMsg.payloadText);
                            setPgMode(selectedMsg.messageType === 'binary' ? 'binary' : 'text');
                            setSection('playground');
                            showToast('Loaded into Playground');
                          }}
                        >
                          Resend in Playground
                        </button>
                      </div>

                      {msgView === 'json' &&
                        (selectedMsgJson.ok ? (
                          <JsonTreeView
                            data={selectedMsgJson.data}
                            search={searchQuery}
                            onCopyValue={(v) => {
                              navigator.clipboard.writeText(v);
                              showToast('Copied value');
                            }}
                          />
                        ) : (
                          <pre className="net-detail-pre">{selectedMsg.payloadText}</pre>
                        ))}
                      {msgView === 'raw' && (
                        <pre className="net-detail-pre">{selectedMsg.payloadText}</pre>
                      )}
                      {msgView === 'hex' && (
                        <pre className="net-detail-pre">
                          {formatHexDump(selectedMsg.payloadBase64)}
                        </pre>
                      )}
                      {msgView === 'base64' && (
                        <pre className="net-detail-pre">{selectedMsg.payloadBase64}</pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. SSE STREAMS */}
          {section === 'sse' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="insp-btn-row">
                  <button
                    type="button"
                    className={!sseContinuous ? 'btn-pink-sm' : 'btn-light-sm'}
                    onClick={() => setSseContinuous(false)}
                  >
                    Events ({sseEvents.length})
                  </button>
                  <button
                    type="button"
                    className={sseContinuous ? 'btn-pink-sm' : 'btn-light-sm'}
                    onClick={() => setSseContinuous(true)}
                  >
                    Continuous Text
                  </button>
                </div>

                {sseStreams.map((s) => (
                  <div key={s.id} className="shield-card">
                    <div className="shield-title">{s.url}</div>
                    <div className="shield-stats">
                      <span>Status: {s.status}</span>
                      <span>Events: {s.eventCount}</span>
                      <span>{formatBytes(s.totalBytes)}</span>
                    </div>
                  </div>
                ))}

                {!sseContinuous &&
                  sseEvents.map((ev) => (
                    <div key={ev.id} className="net-row">
                      <div className="net-row-top">
                        <span className="net-method">{ev.eventName}</span>
                        {ev.eventId && <span className="net-status">id:{ev.eventId}</span>}
                        <span className="net-type">{ev.sizeBytes}B</span>
                        <span className="net-type">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="net-url" style={{ whiteSpace: 'pre-wrap' }}>
                        {ev.data}
                      </div>
                    </div>
                  ))}
              </div>

              <div className="rt-detail-col">
                <div className="insp-label">Reconstructed Stream Text</div>
                <pre className="net-detail-pre">
                  {sseEvents.length ? reconstructSseText(sseEvents) : 'No SSE events captured yet.'}
                </pre>

                <div className="insp-label">SSE Client Code Generation</div>
                <div className="insp-btn-row">
                  {(['javascript', 'nodejs', 'python', 'rust'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      className={codeLang === l ? 'btn-pink-sm' : 'btn-light-sm'}
                      onClick={() => setCodeLang(l)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <pre className="net-detail-pre">
                  {generateSseCode(sseStreams[0]?.url || '', codeLang)}
                </pre>
              </div>
            </div>
          )}

          {/* 4. WEBSOCKET PLAYGROUND */}
          {section === 'playground' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="shield-card">
                  <div className="shield-title">Connect Test WebSocket</div>
                  <input
                    type="text"
                    className="insp-input"
                    placeholder="wss://..."
                    value={pgUrl}
                    onChange={(e) => setPgUrl(e.target.value)}
                  />
                  <input
                    type="text"
                    className="insp-input"
                    placeholder="Subprotocols (comma-separated, optional)"
                    value={pgProto}
                    onChange={(e) => setPgProto(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-pink-sm"
                    onClick={async () => {
                      const protos = pgProto
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      const c = await window.rosera.pgConnect(pgUrl.trim(), protos);
                      setActivePgId(c.id);
                      refreshSnapshot();
                    }}
                  >
                    Connect
                  </button>
                </div>

                {(snap?.playgroundConnections ?? []).map((c) => (
                  <div
                    key={c.id}
                    className={`net-row ${activePgConn?.id === c.id ? 'is-selected' : ''}`}
                    onClick={() => setActivePgId(c.id)}
                  >
                    <div className="net-row-top">
                      <span className="net-method">{c.status.toUpperCase()}</span>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.rosera.pgDisconnect(c.id);
                        }}
                      >
                        Disconnect
                      </button>
                    </div>
                    <div className="net-url">{c.url}</div>
                    {c.error && <div className="rs-err-badge">{c.error}</div>}
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                <div className="insp-btn-row">
                  {(['json', 'text', 'binary'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={pgMode === m ? 'btn-pink-sm' : 'btn-light-sm'}
                      onClick={() => setPgMode(m)}
                    >
                      {m.toUpperCase()}
                    </button>
                  ))}
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="btn-light-sm"
                      onClick={() => {
                        setPgMode(t.mode);
                        setPgPayload(t.payload);
                      }}
                    >
                      {t.name}
                    </button>
                  ))}
                  <button type="button" className="btn-light-sm" onClick={saveTemplate}>
                    +Save Template
                  </button>
                </div>

                <textarea
                  className="insp-textarea"
                  rows={4}
                  value={pgPayload}
                  onChange={(e) => setPgPayload(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-pink-sm"
                  disabled={!activePgConn || activePgConn.status !== 'open'}
                  onClick={async () => {
                    if (!activePgConn) return;
                    const out = await window.rosera.pgSend(activePgConn.id, pgPayload, pgMode);
                    if (!out.ok) showToast(out.error || 'Send failed');
                    refreshSnapshot();
                  }}
                >
                  Send Message
                </button>

                <div className="net-list">
                  {pgConnMessages.map((m) => (
                    <div key={m.id} className="net-row">
                      <div className="net-row-top">
                        <span className="net-method">
                          {m.direction === 'in' ? '↓ IN' : '↑ OUT'}
                        </span>
                        <span className="net-type">{m.sizeBytes}B</span>
                      </div>
                      <div className="net-url" style={{ whiteSpace: 'pre-wrap' }}>
                        {m.payloadText}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. ANALYTICS */}
          {section === 'analytics' && (
            <div className="rt-analytics-grid">
              {connections.length === 0 ? (
                <div className="insp-empty">No active or captured WebSocket connections for analytics.</div>
              ) : (
                connections.map((c) => {
                  const st = computeConnectionStats(c, allMessages);
                  const recent = st.connMsgs.slice(-20);
                  const maxSz = Math.max(1, ...recent.map((m) => m.sizeBytes));
                  return (
                    <div key={c.id} className="shield-card">
                      <div className="shield-title">{c.url}</div>
                      <div className="rt-stat-grid">
                        <div>Sent: {c.sentCount}</div>
                        <div>Received: {c.receivedCount}</div>
                        <div>Total: {formatBytes(c.totalBytes)}</div>
                        <div>Rate: {st.msgPerSec} msg/s</div>
                        <div>Avg Size: {st.avgSize} B</div>
                        <div>Uptime: {st.uptimeSec}s</div>
                        <div>Reconnects: {c.reconnectCount}</div>
                        <div>Errors: {c.errorCount}</div>
                      </div>
                      <svg width="100%" height="44" viewBox="0 0 200 44" className="rt-sparkline">
                        {recent.map((m, idx) => {
                          const h = Math.max(3, Math.round((m.sizeBytes / maxSz) * 38));
                          return (
                            <rect
                              key={m.id}
                              x={idx * 10}
                              y={42 - h}
                              width="7"
                              height={h}
                              rx="2"
                              fill={m.direction === 'out' ? '#ff3b9a' : '#ff85c2'}
                            />
                          );
                        })}
                      </svg>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 6. SAVED SESSIONS */}
          {section === 'sessions' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="shield-card">
                  <div className="shield-title">Save Current Capture</div>
                  <div className="insp-selector-row">
                    <input
                      type="text"
                      className="insp-input"
                      placeholder="Session name..."
                      value={sessionName}
                      onChange={(e) => setSessionName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-pink-sm"
                      onClick={async () => {
                        await window.rosera.saveRealtimeSession(
                          sessionName,
                          scopeAllTabs ? undefined : activeTabId ?? undefined
                        );
                        setSessionName('');
                        setSessions(await window.rosera.getRealtimeSessions());
                        showToast('Session saved');
                      }}
                    >
                      Save
                    </button>
                  </div>
                  <div className="insp-selector-row">
                    <input
                      type="number"
                      className="insp-input"
                      value={limitInput}
                      onChange={(e) => setLimitInput(Number(e.target.value) || 2000)}
                    />
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={async () => {
                        await window.rosera.setRealtimeLimit(limitInput);
                        showToast('Capture limit updated');
                      }}
                    >
                      Set Max Messages
                    </button>
                  </div>
                </div>

                {sessions.map((s) => (
                  <div key={s.id} className="net-row">
                    <div className="net-row-top">
                      <span className="net-method">{s.name}</span>
                      <span className="net-type">
                        {s.messages.length} WS · {s.sseEvents.length} SSE
                      </span>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={() => {
                          setLoadedSession(s);
                          setSection('messages');
                        }}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={async () => {
                          setSessions(await window.rosera.deleteRealtimeSession(s.id));
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <div className="insp-btn-row">
                      {(['json', 'jsonl', 'csv', 'text', 'raw'] as SessionExportFormat[]).map(
                        (fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            className="btn-mini"
                            onClick={() => {
                              const out = exportSessionData(s, fmt);
                              window.rosera.exportResponseFile(
                                `${s.name.replace(/\s+/g, '_')}.${fmt === 'text' || fmt === 'raw' ? 'txt' : fmt}`,
                                out,
                                false
                              );
                            }}
                          >
                            Export {fmt.toUpperCase()}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                <div className="shield-card">
                  <div className="shield-title">Export Current Live Capture</div>
                  <div className="insp-btn-row">
                    {(['json', 'jsonl', 'csv', 'text', 'raw'] as SessionExportFormat[]).map(
                      (fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          className="btn-light-sm"
                          onClick={() => {
                            const out = exportSessionData(
                              {
                                name: 'live-capture',
                                savedAt: new Date().toISOString(),
                                connections,
                                messages: allMessages,
                                sseStreams,
                                sseEvents,
                              },
                              fmt
                            );
                            window.rosera.exportResponseFile(
                              `rosera-realtime.${fmt === 'text' || fmt === 'raw' ? 'txt' : fmt}`,
                              out,
                              false
                            );
                          }}
                        >
                          Export {fmt.toUpperCase()}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
