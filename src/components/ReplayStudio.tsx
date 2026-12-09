import React, { useEffect, useMemo, useState } from 'react';
import { CloseIcon } from './Icons';
import { JsonTreeView } from './JsonTreeView';
import { RoseraLogo } from './RoseraLogo';
import type {
  AssertionType,
  BodyMode,
  HttpMethod,
  KeyValueRow,
  ReplayCollection,
  ReplayRequest,
  ReplayResponse,
  ReplayStoreData,
  StreamChunkEvent,
} from '../types';
import {
  createBlankRequest,
  diffJsonStrings,
  formatBytes,
  formatHexDump,
  generateRequestCode,
  makeId,
  type CodegenLang,
} from '../utils/replay-utils';

interface ReplayStudioProps {
  open: boolean;
  initialRequest?: ReplayRequest | null;
  onClose: () => void;
}

type LeftTab = 'history' | 'collections' | 'envs';
type ReqTab = 'params' | 'headers' | 'cookies' | 'body' | 'tests' | 'code';
type ResTab = 'json' | 'raw' | 'preview' | 'headers' | 'redirects' | 'hex' | 'tests' | 'diff';

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const BODY_MODES: Array<{ id: BodyMode; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'json', label: 'JSON' },
  { id: 'text', label: 'Text' },
  { id: 'form-data', label: 'Form Data' },
  { id: 'urlencoded', label: 'URL Encoded' },
  { id: 'xml', label: 'XML' },
  { id: 'graphql', label: 'GraphQL' },
];

export const ReplayStudio: React.FC<ReplayStudioProps> = ({
  open,
  initialRequest,
  onClose,
}) => {
  const [store, setStore] = useState<ReplayStoreData | null>(null);
  const [req, setReq] = useState<ReplayRequest>(() => createBlankRequest());
  const [res, setRes] = useState<ReplayResponse | null>(null);
  const [runningExecId, setRunningExecId] = useState<string | null>(null);
  const [streamMode, setStreamMode] = useState(false);
  const [streamStats, setStreamStats] = useState<StreamChunkEvent | null>(null);
  const [streamAccumulated, setStreamAccumulated] = useState('');

  const [leftTab, setLeftTab] = useState<LeftTab>('collections');
  const [reqTab, setReqTab] = useState<ReqTab>('params');
  const [resTab, setResTab] = useState<ResTab>('json');

  const [codeLang, setCodeLang] = useState<CodegenLang>('curl');
  const [resSearch, setResSearch] = useState('');
  const [toast, setToast] = useState('');

  const [curlModalOpen, setCurlModalOpen] = useState(false);
  const [curlInput, setCurlInput] = useState('');
  const [colImportOpen, setColImportOpen] = useState(false);
  const [colImportText, setColImportText] = useState('');
  const [compareBaselineId, setCompareBaselineId] = useState<string>('original');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 1800);
  };

  useEffect(() => {
    window.rosera.getReplayStore().then(setStore);
    const unsubChunk = window.rosera.onStreamChunk((chunk) => {
      setStreamStats(chunk);
      if (chunk.chunkText) {
        setStreamAccumulated((prev) => prev + chunk.chunkText);
      }
    });
    return () => unsubChunk();
  }, []);

  useEffect(() => {
    if (initialRequest) {
      setReq(initialRequest);
      setRes(null);
      setCompareBaselineId(initialRequest.originalSnapshot ? 'original' : '');
    }
  }, [initialRequest]);

  const persistStore = (next: ReplayStoreData) => {
    setStore(next);
    window.rosera.saveReplayStore(next);
  };

  const activeEnv = useMemo(() => {
    if (!store) return null;
    return store.environments.find((e) => e.id === store.activeEnvironmentId) ?? null;
  }, [store]);

  const jsonValidation = useMemo(() => {
    if (req.bodyMode !== 'json' || !req.bodyText.trim()) return { valid: true, error: '' };
    try {
      JSON.parse(req.bodyText);
      return { valid: true, error: '' };
    } catch (err) {
      return { valid: false, error: (err as Error).message };
    }
  }, [req.bodyMode, req.bodyText]);

  const parsedResponseJson = useMemo(() => {
    if (!res?.bodyText) return { ok: false, data: null as unknown };
    try {
      return { ok: true, data: JSON.parse(res.bodyText) };
    } catch {
      return { ok: false, data: null };
    }
  }, [res?.bodyText]);

  const handleSend = async () => {
    const execId = makeId('exec');
    setRunningExecId(execId);
    if (streamMode) {
      setStreamAccumulated('');
      setStreamStats(null);
      setResTab('raw');
      const response = await window.rosera.executeStreamingReplay(execId, req, activeEnv);
      setRunningExecId(null);
      setRes(response);
      if (store) {
        const nextHistory = [
          { id: response.executionId, request: { ...req }, response },
          ...store.history,
        ].slice(0, 100);
        persistStore({ ...store, history: nextHistory });
      }
      return;
    }

    const response = await window.rosera.executeReplay(execId, req, activeEnv);
    setRunningExecId(null);
    setRes(response);

    if (response.isBinary) setResTab('hex');
    else if (response.contentType.includes('json')) setResTab('json');
    else if (response.contentType.includes('html')) setResTab('preview');
    else setResTab('raw');

    if (store) {
      const nextHistory = [
        { id: response.executionId, request: { ...req }, response },
        ...store.history,
      ].slice(0, 100);
      persistStore({ ...store, history: nextHistory });
    }
  };

  const handleCancel = async () => {
    if (!runningExecId) return;
    await window.rosera.cancelReplay(runningExecId);
    setRunningExecId(null);
  };

  const saveToCollection = (collectionId: string) => {
    if (!store) return;
    const updatedCols = store.collections.map((col) => {
      if (col.id !== collectionId) return col;
      const exists = col.requests.some((r) => r.id === req.id);
      return {
        ...col,
        requests: exists
          ? col.requests.map((r) => (r.id === req.id ? { ...req } : r))
          : [{ ...req }, ...col.requests],
      };
    });
    persistStore({ ...store, collections: updatedCols });
    showToast('Saved to collection');
  };

  const updateRows = (
    field: 'params' | 'headers' | 'cookies' | 'formRows',
    idx: number,
    patch: Partial<KeyValueRow>
  ) => {
    const next = [...req[field]];
    next[idx] = { ...next[idx], ...patch };
    setReq({ ...req, [field]: next });
  };

  const addRow = (field: 'params' | 'headers' | 'cookies' | 'formRows') => {
    setReq({
      ...req,
      [field]: [...req[field], { id: makeId('kv'), key: '', value: '', enabled: true }],
    });
  };

  const removeRow = (field: 'params' | 'headers' | 'cookies' | 'formRows', idx: number) => {
    setReq({ ...req, [field]: req[field].filter((_, i) => i !== idx) });
  };

  const renderKeyValueTable = (field: 'params' | 'headers' | 'cookies' | 'formRows') => (
    <div className="rs-kv-wrap">
      {req[field].map((row, idx) => (
        <div key={row.id} className="rs-kv-row">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => updateRows(field, idx, { enabled: e.target.checked })}
          />
          <input
            type="text"
            className="insp-input"
            placeholder="Key"
            value={row.key}
            onChange={(e) => updateRows(field, idx, { key: e.target.value })}
          />
          <input
            type="text"
            className="insp-input"
            placeholder="Value (supports {{var}})"
            value={row.value}
            onChange={(e) => updateRows(field, idx, { value: e.target.value })}
          />
          <button
            type="button"
            className="btn-light-sm"
            onClick={() => removeRow(field, idx)}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className="btn-light-sm" onClick={() => addRow(field)}>
        + Add Row
      </button>
    </div>
  );

  const baselineSnapshot = useMemo(() => {
    if (compareBaselineId === 'original' && req.originalSnapshot) {
      return {
        label: 'Original Captured',
        statusCode: req.originalSnapshot.statusCode,
        headers: req.originalSnapshot.headers,
        body: req.originalSnapshot.body,
        durationMs: null as number | null,
      };
    }
    const hist = store?.history.find((h) => h.id === compareBaselineId);
    if (hist) {
      return {
        label: `History (${hist.response.executedAt.slice(11, 19)})`,
        statusCode: hist.response.statusCode,
        headers: hist.response.headers,
        body: hist.response.bodyText,
        durationMs: hist.response.durationMs,
      };
    }
    return null;
  }, [compareBaselineId, req.originalSnapshot, store?.history]);

  const jsonDiffRows = useMemo(() => {
    if (!res || !baselineSnapshot) return [];
    return diffJsonStrings(baselineSnapshot.body, res.bodyText);
  }, [res, baselineSnapshot]);

  const generatedCode = useMemo(
    () => generateRequestCode(req, codeLang, activeEnv),
    [req, codeLang, activeEnv]
  );

  return (
    <div
      className="modal-backdrop rs-backdrop"
      data-open={open}
      aria-hidden={!open}
      inert={!open || undefined}
      onClick={onClose}
    >
      <div className="rs-studio" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="rs-header">
          <div className="rs-brand">
            <RoseraLogo size={18} className="agent-logo" />
            <span>API Replay Studio</span>
            {toast && <span className="rs-toast-pill">{toast}</span>}
          </div>

          <div className="rs-header-actions">
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => {
                setReq(createBlankRequest());
                setRes(null);
              }}
            >
              + New Request
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => setCurlModalOpen(true)}
            >
              Import cURL
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => setColImportOpen(true)}
            >
              Import HAR / Postman
            </button>
            {store && (
              <select
                className="rs-select"
                value={store.activeEnvironmentId ?? ''}
                onChange={(e) =>
                  persistStore({ ...store, activeEnvironmentId: e.target.value || null })
                }
              >
                <option value="">No Environment</option>
                {store.environments.map((env) => (
                  <option key={env.id} value={env.id}>
                    Env: {env.name}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="icon-btn" onClick={onClose} title="Close">
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        {/* Main 3-part body */}
        <div className="rs-body">
          {/* Left Rail: History / Collections / Envs */}
          <aside className="rs-sidebar">
            <div className="rs-left-tabs">
              {(['collections', 'history', 'envs'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`insp-tab ${leftTab === t ? 'is-active' : ''}`}
                  onClick={() => setLeftTab(t)}
                >
                  {t === 'collections' ? 'Collections' : t === 'history' ? 'History' : 'Envs'}
                </button>
              ))}
            </div>

            {leftTab === 'collections' && store && (
              <div className="rs-side-scroll">
                <div className="insp-btn-row">
                  <button
                    type="button"
                    className="btn-pink-sm"
                    onClick={() => {
                      const col: ReplayCollection = {
                        id: makeId('col'),
                        name: `Collection ${store.collections.length + 1}`,
                        folders: [],
                        requests: [],
                      };
                      persistStore({ ...store, collections: [...store.collections, col] });
                    }}
                  >
                    + Collection
                  </button>
                  {store.collections[0] && (
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={() => saveToCollection(store.collections[0].id)}
                    >
                      Save Current
                    </button>
                  )}
                </div>

                {store.collections.map((col) => (
                  <div key={col.id} className="rs-col-block">
                    <div className="rs-col-title-row">
                      <span className="rs-col-title">{col.name}</span>
                      <div className="rs-col-btns">
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={() => saveToCollection(col.id)}
                        >
                          +Save
                        </button>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={() => {
                            navigator.clipboard.writeText(JSON.stringify(col, null, 2));
                            showToast('Collection JSON copied');
                          }}
                        >
                          Export
                        </button>
                      </div>
                    </div>
                    {col.requests.map((r) => (
                      <div
                        key={r.id}
                        className={`rs-req-item ${r.id === req.id ? 'is-active' : ''}`}
                        onClick={() => setReq(r)}
                      >
                        <span className="net-method">{r.method}</span>
                        <span className="rs-req-name">{r.name || r.url}</span>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={(e) => {
                            e.stopPropagation();
                            const dup = { ...r, id: makeId('req'), name: `${r.name} (copy)` };
                            const cols = store.collections.map((c) =>
                              c.id === col.id ? { ...c, requests: [dup, ...c.requests] } : c
                            );
                            persistStore({ ...store, collections: cols });
                          }}
                        >
                          Dup
                        </button>
                        <button
                          type="button"
                          className="btn-mini"
                          onClick={(e) => {
                            e.stopPropagation();
                            const cols = store.collections.map((c) =>
                              c.id === col.id
                                ? { ...c, requests: c.requests.filter((x) => x.id !== r.id) }
                                : c
                            );
                            persistStore({ ...store, collections: cols });
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {leftTab === 'history' && store && (
              <div className="rs-side-scroll">
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => persistStore({ ...store, history: [] })}
                >
                  Clear History
                </button>
                {store.history.map((item) => (
                  <div
                    key={item.id}
                    className="rs-req-item"
                    onClick={() => {
                      setReq(item.request);
                      setRes(item.response);
                    }}
                  >
                    <span className="net-method">{item.request.method}</span>
                    <span className="rs-req-name">{item.request.url}</span>
                    <span className="net-status">{item.response.statusCode ?? 'ERR'}</span>
                  </div>
                ))}
              </div>
            )}

            {leftTab === 'envs' && store && (
              <div className="rs-side-scroll">
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={() => {
                    const env = {
                      id: makeId('env'),
                      name: `Env ${store.environments.length + 1}`,
                      variables: [{ id: makeId('v'), key: 'base_url', value: '', enabled: true }],
                    };
                    persistStore({
                      ...store,
                      environments: [...store.environments, env],
                      activeEnvironmentId: env.id,
                    });
                  }}
                >
                  + Environment
                </button>
                {activeEnv && (
                  <div className="rs-env-editor">
                    <div className="rs-col-title">{activeEnv.name} Variables</div>
                    {activeEnv.variables.map((v, idx) => (
                      <div key={v.id} className="rs-kv-row">
                        <input
                          type="checkbox"
                          checked={v.enabled}
                          onChange={(e) => {
                            const envs = store.environments.map((ev) =>
                              ev.id === activeEnv.id
                                ? {
                                    ...ev,
                                    variables: ev.variables.map((x, i) =>
                                      i === idx ? { ...x, enabled: e.target.checked } : x
                                    ),
                                  }
                                : ev
                            );
                            persistStore({ ...store, environments: envs });
                          }}
                        />
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="key"
                          value={v.key}
                          onChange={(e) => {
                            const envs = store.environments.map((ev) =>
                              ev.id === activeEnv.id
                                ? {
                                    ...ev,
                                    variables: ev.variables.map((x, i) =>
                                      i === idx ? { ...x, key: e.target.value } : x
                                    ),
                                  }
                                : ev
                            );
                            persistStore({ ...store, environments: envs });
                          }}
                        />
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="value"
                          value={v.value}
                          onChange={(e) => {
                            const envs = store.environments.map((ev) =>
                              ev.id === activeEnv.id
                                ? {
                                    ...ev,
                                    variables: ev.variables.map((x, i) =>
                                      i === idx ? { ...x, value: e.target.value } : x
                                    ),
                                  }
                                : ev
                            );
                            persistStore({ ...store, environments: envs });
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={() => {
                        const envs = store.environments.map((ev) =>
                          ev.id === activeEnv.id
                            ? {
                                ...ev,
                                variables: [
                                  ...ev.variables,
                                  { id: makeId('v'), key: '', value: '', enabled: true },
                                ],
                              }
                            : ev
                        );
                        persistStore({ ...store, environments: envs });
                      }}
                    >
                      + Variable
                    </button>
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* Main Request + Response Workspace */}
          <div className="rs-main">
            {/* Request URL Bar */}
            <div className="rs-url-bar">
              <select
                className="rs-method-select"
                value={req.method}
                onChange={(e) => setReq({ ...req, method: e.target.value as HttpMethod })}
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="rs-url-input"
                placeholder="https://api.example.com/v1/resource (supports {{base_url}})"
                value={req.url}
                onChange={(e) => setReq({ ...req, url: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && !runningExecId && handleSend()}
              />
              {runningExecId ? (
                <button type="button" className="btn-light-sm" onClick={handleCancel}>
                  Cancel
                </button>
              ) : (
                <button type="button" className="btn-pink-sm" onClick={handleSend}>
                  Send
                </button>
              )}
            </div>

            <div className="rs-options-bar">
              <input
                type="text"
                className="rs-name-input"
                value={req.name}
                onChange={(e) => setReq({ ...req, name: e.target.value })}
                placeholder="Request name"
              />
              <label className="rs-check">
                <input
                  type="checkbox"
                  checked={req.useSessionAuth}
                  onChange={(e) => setReq({ ...req, useSessionAuth: e.target.checked })}
                />
                <span>Session Cookies</span>
              </label>
              <label className="rs-check">
                <input
                  type="checkbox"
                  checked={req.followRedirects}
                  onChange={(e) => setReq({ ...req, followRedirects: e.target.checked })}
                />
                <span>Follow Redirects</span>
              </label>
              <label className="rs-check">
                <input
                  type="checkbox"
                  checked={streamMode}
                  onChange={(e) => setStreamMode(e.target.checked)}
                />
                <span>Stream Response</span>
              </label>
              <label className="rs-check">
                <span>Timeout(ms):</span>
                <input
                  type="number"
                  className="rs-timeout-input"
                  value={req.timeoutMs}
                  onChange={(e) => setReq({ ...req, timeoutMs: Number(e.target.value) || 30000 })}
                />
              </label>
            </div>

            {/* Request Editor Tabs */}
            <div className="rs-pane">
              <div className="rs-subtabs">
                {(['params', 'headers', 'cookies', 'body', 'tests', 'code'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`insp-tab ${reqTab === t ? 'is-active' : ''}`}
                    onClick={() => setReqTab(t)}
                  >
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="rs-pane-content">
                {reqTab === 'params' && renderKeyValueTable('params')}
                {reqTab === 'headers' && renderKeyValueTable('headers')}
                {reqTab === 'cookies' && renderKeyValueTable('cookies')}

                {reqTab === 'body' && (
                  <div className="rs-body-editor">
                    <div className="insp-btn-row">
                      {BODY_MODES.map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          className={req.bodyMode === bm.id ? 'btn-pink-sm' : 'btn-light-sm'}
                          onClick={() => setReq({ ...req, bodyMode: bm.id })}
                        >
                          {bm.label}
                        </button>
                      ))}
                      {req.bodyMode === 'json' && (
                        <button
                          type="button"
                          className="btn-light-sm"
                          onClick={() => {
                            try {
                              setReq({
                                ...req,
                                bodyText: JSON.stringify(JSON.parse(req.bodyText), null, 2),
                              });
                            } catch {
                              showToast('Invalid JSON');
                            }
                          }}
                        >
                          Format JSON
                        </button>
                      )}
                      {req.bodyMode === 'json' && !jsonValidation.valid && (
                        <span className="rs-err-badge">Invalid JSON</span>
                      )}
                    </div>

                    {(req.bodyMode === 'form-data' || req.bodyMode === 'urlencoded') &&
                      renderKeyValueTable('formRows')}

                    {(req.bodyMode === 'json' ||
                      req.bodyMode === 'text' ||
                      req.bodyMode === 'xml' ||
                      req.bodyMode === 'graphql') && (
                      <textarea
                        className="insp-textarea rs-code-area"
                        rows={6}
                        placeholder={
                          req.bodyMode === 'graphql'
                            ? 'query { viewer { login } }'
                            : 'Request body...'
                        }
                        value={req.bodyText}
                        onChange={(e) => setReq({ ...req, bodyText: e.target.value })}
                      />
                    )}

                    {req.bodyMode === 'graphql' && (
                      <textarea
                        className="insp-textarea"
                        rows={3}
                        placeholder='GraphQL Variables JSON: {"id": 1}'
                        value={req.graphqlVariables}
                        onChange={(e) => setReq({ ...req, graphqlVariables: e.target.value })}
                      />
                    )}
                  </div>
                )}

                {reqTab === 'tests' && (
                  <div className="rs-kv-wrap">
                    {req.assertions.map((rule, idx) => (
                      <div key={rule.id} className="rs-kv-row">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => {
                            const next = [...req.assertions];
                            next[idx] = { ...rule, enabled: e.target.checked };
                            setReq({ ...req, assertions: next });
                          }}
                        />
                        <select
                          className="rs-select"
                          value={rule.type}
                          onChange={(e) => {
                            const next = [...req.assertions];
                            next[idx] = { ...rule, type: e.target.value as AssertionType };
                            setReq({ ...req, assertions: next });
                          }}
                        >
                          <option value="status">Status Code ==</option>
                          <option value="maxTime">Max Time (ms) &lt;=</option>
                          <option value="headerExists">Header Exists</option>
                          <option value="jsonFieldExists">JSON Field Exists</option>
                          <option value="jsonEquals">JSON Field ==</option>
                          <option value="bodyContains">Body Contains</option>
                        </select>
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="Target (header or JSON path)"
                          value={rule.target}
                          onChange={(e) => {
                            const next = [...req.assertions];
                            next[idx] = { ...rule, target: e.target.value };
                            setReq({ ...req, assertions: next });
                          }}
                        />
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="Expected"
                          value={rule.expected}
                          onChange={(e) => {
                            const next = [...req.assertions];
                            next[idx] = { ...rule, expected: e.target.value };
                            setReq({ ...req, assertions: next });
                          }}
                        />
                        <button
                          type="button"
                          className="btn-light-sm"
                          onClick={() =>
                            setReq({
                              ...req,
                              assertions: req.assertions.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={() =>
                        setReq({
                          ...req,
                          assertions: [
                            ...req.assertions,
                            {
                              id: makeId('as'),
                              type: 'status',
                              target: '',
                              expected: '200',
                              enabled: true,
                            },
                          ],
                        })
                      }
                    >
                      + Add Assertion
                    </button>
                  </div>
                )}

                {reqTab === 'code' && (
                  <div className="rs-body-editor">
                    <div className="insp-btn-row">
                      {(
                        [
                          ['curl', 'cURL'],
                          ['fetch', 'JS Fetch'],
                          ['nodejs', 'Node.js'],
                          ['python-requests', 'Python Requests'],
                          ['python-httpx', 'Python HTTPX'],
                          ['rust-reqwest', 'Rust Reqwest'],
                          ['powershell', 'PowerShell'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={codeLang === id ? 'btn-pink-sm' : 'btn-light-sm'}
                          onClick={() => setCodeLang(id)}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => {
                          navigator.clipboard.writeText(generatedCode);
                          showToast('Code copied');
                        }}
                      >
                        Copy Code
                      </button>
                    </div>
                    <pre className="net-detail-pre">{generatedCode}</pre>
                  </div>
                )}
              </div>
            </div>

            {/* Response Inspector */}
            <div className="rs-pane rs-response-pane">
              <div className="rs-res-meta">
                <div className="rs-subtabs">
                  {(
                    [
                      'json',
                      'raw',
                      'preview',
                      'headers',
                      'redirects',
                      'hex',
                      'tests',
                      'diff',
                    ] as const
                  ).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`insp-tab ${resTab === t ? 'is-active' : ''}`}
                      onClick={() => setResTab(t)}
                    >
                      {t.toUpperCase()}
                    </button>
                  ))}
                </div>

                {res && (
                  <div className="rs-stats">
                    <span className={`rs-status-pill ${res.ok ? 'is-ok' : 'is-err'}`}>
                      {res.statusCode ? `${res.statusCode} ${res.statusText}` : res.statusText}
                    </span>
                    <span>{res.durationMs}ms</span>
                    <span>{formatBytes(res.sizeBytes)}</span>
                    <input
                      type="text"
                      className="rs-search-res"
                      placeholder="Search response..."
                      value={resSearch}
                      onChange={(e) => setResSearch(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={() =>
                        window.rosera.exportResponseFile(
                          res.isBinary ? 'response.bin' : 'response.json',
                          res.isBinary ? res.bodyBase64 : res.bodyText,
                          res.isBinary
                        )
                      }
                    >
                      Export
                    </button>
                  </div>
                )}
                {streamStats && (
                  <div className="rs-stats">
                    <span
                      className={`rs-status-pill ${
                        streamStats.status === 'failed' ? 'is-err' : 'is-ok'
                      }`}
                    >
                      {streamStats.status.toUpperCase()}
                    </span>
                    <span>TTFB: {streamStats.ttfbMs}ms</span>
                    <span>Chunk: {streamStats.chunkDeltaMs}ms</span>
                    <span>{formatBytes(streamStats.throughputBps)}/s</span>
                  </div>
                )}
              </div>

              <div className="rs-pane-content">
                {streamMode && runningExecId ? (
                  <pre className="net-detail-pre">
                    {streamAccumulated || 'Waiting for stream chunks...'}
                  </pre>
                ) : !res ? (
                  <div className="insp-empty">Send a request to inspect the response.</div>
                ) : res.error ? (
                  <div className="rs-error-box">{res.error}</div>
                ) : (
                  <>
                    {resTab === 'json' &&
                      (parsedResponseJson.ok ? (
                        <JsonTreeView
                          data={parsedResponseJson.data}
                          search={resSearch}
                          onCopyValue={(v) => {
                            navigator.clipboard.writeText(v);
                            showToast('Copied value');
                          }}
                        />
                      ) : (
                        <pre className="net-detail-pre">{res.bodyText.slice(0, 120000)}</pre>
                      ))}

                    {resTab === 'raw' && (
                      <pre className="net-detail-pre">{res.bodyText.slice(0, 150000)}</pre>
                    )}

                    {resTab === 'preview' &&
                      (res.contentType.startsWith('image/') ? (
                        <img
                          src={`data:${res.contentType};base64,${res.bodyBase64}`}
                          alt="Response preview"
                          className="rs-img-preview"
                        />
                      ) : (
                        <iframe
                          title="Response Preview"
                          sandbox=""
                          srcDoc={res.bodyText}
                          className="rs-html-preview"
                        />
                      ))}

                    {resTab === 'headers' && (
                      <pre className="net-detail-pre">
                        {JSON.stringify(
                          { headers: res.headers, setCookies: res.cookies },
                          null,
                          2
                        )}
                      </pre>
                    )}

                    {resTab === 'redirects' && (
                      <pre className="net-detail-pre">
                        {res.redirectHistory.length
                          ? JSON.stringify(res.redirectHistory, null, 2)
                          : 'No redirects.'}
                      </pre>
                    )}

                    {resTab === 'hex' && (
                      <pre className="net-detail-pre">{formatHexDump(res.bodyBase64)}</pre>
                    )}

                    {resTab === 'tests' && (
                      <div className="rs-kv-wrap">
                        {res.assertionResults.length === 0 ? (
                          <div className="insp-empty">No assertions configured.</div>
                        ) : (
                          res.assertionResults.map((ar) => (
                            <div
                              key={ar.id}
                              className={`rs-assert-row ${ar.passed ? 'is-pass' : 'is-fail'}`}
                            >
                              <span>{ar.passed ? 'PASS' : 'FAIL'}</span>
                              <span>{ar.label}</span>
                              <span>Actual: {ar.actual}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {resTab === 'diff' && (
                      <div className="rs-diff-wrap">
                        <div className="insp-btn-row">
                          <select
                            className="rs-select"
                            value={compareBaselineId}
                            onChange={(e) => setCompareBaselineId(e.target.value)}
                          >
                            {req.originalSnapshot && (
                              <option value="original">Original Captured Response</option>
                            )}
                            {store?.history.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.request.method} {h.request.url} ({h.response.statusCode})
                              </option>
                            ))}
                          </select>
                        </div>

                        {!baselineSnapshot ? (
                          <div className="insp-empty">
                            Select a baseline (Original Captured or History item) to compare.
                          </div>
                        ) : (
                          <div className="rs-diff-table">
                            <div className="rs-diff-summary">
                              <span>
                                Status: {baselineSnapshot.statusCode ?? '—'} →{' '}
                                {res.statusCode ?? '—'}
                              </span>
                              {baselineSnapshot.durationMs !== null && (
                                <span>
                                  Time: {baselineSnapshot.durationMs}ms → {res.durationMs}ms
                                </span>
                              )}
                            </div>
                            {jsonDiffRows.map((row) => (
                              <div key={row.path} className={`rs-diff-row is-${row.kind}`}>
                                <span className="rs-diff-path">{row.path}</span>
                                <span className="rs-diff-val">{row.leftVal}</span>
                                <span className="rs-diff-val">{row.rightVal}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Import cURL Sub-Modal */}
        {curlModalOpen && (
          <div className="modal-backdrop" data-open="true" onClick={() => setCurlModalOpen(false)}>
            <div className="ws-modal" onClick={(e) => e.stopPropagation()}>
              <h3>Import cURL</h3>
              <textarea
                className="insp-textarea"
                rows={5}
                placeholder='curl -X POST "https://..." -H "Authorization: Bearer ..."'
                value={curlInput}
                onChange={(e) => setCurlInput(e.target.value)}
              />
              <div className="ws-modal-actions">
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => setCurlModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={async () => {
                    const imported = await window.rosera.importCurl(curlInput);
                    setReq(imported);
                    setCurlModalOpen(false);
                    setCurlInput('');
                    showToast('Imported cURL');
                  }}
                >
                  Import
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Import Collection Sub-Modal */}
        {colImportOpen && (
          <div className="modal-backdrop" data-open="true" onClick={() => setColImportOpen(false)}>
            <div className="ws-modal" onClick={(e) => e.stopPropagation()}>
              <h3>Import Rosera / Postman / HAR JSON</h3>
              <textarea
                className="insp-textarea"
                rows={6}
                placeholder="Paste collection or HAR JSON..."
                value={colImportText}
                onChange={(e) => setColImportText(e.target.value)}
              />
              <div className="ws-modal-actions">
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => setColImportOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={async () => {
                    const out = await window.rosera.importCollection(colImportText);
                    if (!out.ok || !out.collection || !store) {
                      showToast(out.error || 'Invalid JSON');
                      return;
                    }
                    persistStore({
                      ...store,
                      collections: [...store.collections, out.collection],
                    });
                    setColImportOpen(false);
                    setColImportText('');
                    showToast('Collection imported');
                  }}
                >
                  Import
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
