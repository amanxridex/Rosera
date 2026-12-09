import React, { useCallback, useEffect, useState } from 'react';
import type {
  AppStateReport,
  BulkEditPreview,
  CssContextReport,
  DomFieldBinding,
  DomTreeNode,
  EditingMode,
  EditTransaction,
  LiveScenario,
  LocalPageOverride,
  OverridePersistenceMode,
  OverrideScope,
  PageCheckpoint,
} from '../types';
import { ArrowUpRightIcon, CloseIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';

interface JsonPickerPanelProps {
  tabId: string | null;
  selector: string;
  json: string;
  onClose: () => void;
  onAskAgent: (prompt: string) => void;
  onRepick: () => void;
  onOpenExtraction?: () => void;
}

type EditorTab =
  | 'live'
  | 'dom'
  | 'css'
  | 'html_js'
  | 'raw'
  | 'bulk'
  | 'history'
  | 'scenarios'
  | 'export';

const SWATCHES = ['#ff2e93', '#2563eb', '#16a34a', '#111827', '#ffffff'];

export const JsonPickerPanel: React.FC<JsonPickerPanelProps> = ({
  tabId,
  selector,
  json,
  onClose,
  onAskAgent,
  onRepick,
  onOpenExtraction,
}) => {
  const [mode, setMode] = useState<EditingMode>('live_dom');
  const [pageEditMode, setPageEditMode] = useState(false);
  const [subTab, setSubTab] = useState<EditorTab>('live');
  const [activeSelector, setActiveSelector] = useState(selector);
  const [bindings, setBindings] = useState<DomFieldBinding[]>([]);
  const [rawJson, setRawJson] = useState(json);
  const [jsonValid, setJsonValid] = useState(true);
  const [transactions, setTransactions] = useState<EditTransaction[]>([]);
  const [overrides, setOverrides] = useState<LocalPageOverride[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // DOM Tree, CSS Studio, HTML/JS, App State
  const [domTree, setDomTree] = useState<DomTreeNode | null>(null);
  const [cssCtx, setCssCtx] = useState<CssContextReport | null>(null);
  const [htmlInput, setHtmlInput] = useState('<p>Inserted element</p>');
  const [jsCode, setJsCode] = useState('$selected.style.borderRadius = "16px";\n$selected.style.padding = "12px";');
  const [jsOutput, setJsOutput] = useState('');
  const [appState, setAppState] = useState<AppStateReport | null>(null);

  // Checkpoints & Scenarios & Export
  const [checkpoints, setCheckpoints] = useState<PageCheckpoint[]>([]);
  const [cpLabel, setCpLabel] = useState('');
  const [scenarios, setScenarios] = useState<LiveScenario[]>([]);
  const [persistMode, setPersistMode] = useState<OverridePersistenceMode>('until_reset');
  const [overrideScope, setOverrideScope] = useState<OverrideScope>('domain');
  const [customMinutes, setCustomMinutes] = useState(10);
  const [exportFmt, setExportFmt] = useState<'css' | 'js' | 'json'>('css');
  const [exportedCode, setExportedCode] = useState('');

  // Bulk Edit state
  const [bulkSelector, setBulkSelector] = useState(selector || 'p');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkRegex, setBulkRegex] = useState('');
  const [bulkReplace, setBulkReplace] = useState('');
  const [bulkPreview, setBulkPreview] = useState<BulkEditPreview | null>(null);

  // Nemotron explanation
  const [explanation, setExplanation] = useState('');
  const [explaining, setExplaining] = useState(true);
  const [question, setQuestion] = useState('');
  const [copied, setCopied] = useState(false);

  const loadBindingsAndMeta = useCallback(async (overrideSelector?: string) => {
    if (!tabId) return;
    const sel = overrideSelector || activeSelector || selector;
    const [txs, ovs, cps, scs, st] = await Promise.all([
      window.rosera.getEditTransactions(tabId),
      window.rosera.listLocalOverrides(),
      window.rosera.listPageCheckpoints(tabId),
      window.rosera.listLiveScenarios(),
      window.rosera.getLiveEditStatus(tabId),
    ]);
    setTransactions(txs);
    setOverrides(ovs);
    setCheckpoints(cps);
    setScenarios(scs);
    setPageEditMode(st.pageEditMode);
    if (sel) {
      const bound = await window.rosera.extractBoundElement(tabId, sel);
      if (bound.ok) {
        setBindings(bound.bindings);
        setRawJson(JSON.stringify(bound.json, null, 2));
        if (typeof bound.json.innerHTML === 'string') {
          setHtmlInput(bound.json.innerHTML);
        }
      }
    }
  }, [tabId, activeSelector, selector]);

  useEffect(() => {
    setActiveSelector(selector);
    setRawJson(json);
    setBulkSelector(selector || 'p');
  }, [json, selector]);

  useEffect(() => {
    void loadBindingsAndMeta();
  }, [loadBindingsAndMeta]);

  useEffect(() => {
    if (!tabId) return;
    return window.rosera.onLiveEditUpdated((ev) => {
      if (ev.tabId !== tabId) return;
      setPageEditMode(ev.pageEditMode);
      if (ev.source === 'native_dom' && ev.selector) {
        setActiveSelector(ev.selector);
        setStatusMsg(`Synced native edit on ${ev.selector} (${ev.overrideCount} persisted)`);
        void loadBindingsAndMeta(ev.selector);
      } else if (ev.source === 'reset') {
        void loadBindingsAndMeta();
      }
    });
  }, [tabId, loadBindingsAndMeta]);

  useEffect(() => {
    let cancelled = false;
    setExplaining(true);
    setExplanation('');
    window.rosera
      .agentChat(tabId, [
        {
          role: 'user',
          content: `Explain what this clicked element & extracted JSON represents on the page in 2-3 clear sentences:\n\n\`\`\`json\n${json.slice(0, 4000)}\n\`\`\``,
        },
      ])
      .then((res) => {
        if (cancelled) return;
        setExplaining(false);
        setExplanation(res.ok ? res.reply : res.error || 'Could not generate explanation.');
      });
    return () => {
      cancelled = true;
    };
  }, [tabId, json]);

  const handleFieldChange = async (binding: DomFieldBinding, nextVal: string) => {
    setBindings((prev) =>
      prev.map((b) => (b.path === binding.path ? { ...b, currentValue: nextVal } : b))
    );
    if (mode === 'live_dom' && tabId) {
      const res = await window.rosera.applyDomEdit(
        tabId,
        binding.selector,
        binding.propKind,
        binding.propName,
        nextVal,
        mode,
        persistMode,
        overrideScope
      );
      if (res.ok) {
        setStatusMsg(`Updated ${binding.label} & persisted (${persistMode})`);
        await loadBindingsAndMeta();
      } else {
        setStatusMsg(res.error || 'Failed to update DOM');
      }
    } else if (mode === 'snapshot') {
      setStatusMsg('Snapshot Mode: edited locally');
    }
  };

  const handleSaveOverride = async (b: DomFieldBinding) => {
    if (!tabId) return;
    const list = await window.rosera.createPersistentOverride(
      tabId,
      {
        id: `ov-${Date.now().toString(36)}`,
        name: `${b.label} (${b.selector})`,
        enabled: true,
        status: 'active',
        domainPattern: '',
        urlPattern: '',
        selector: b.selector,
        propKind: b.propKind,
        propName: b.propName,
        originalValue: b.originalValue,
        value: b.currentValue,
        effectiveValue: b.currentValue,
        persistenceMode: persistMode,
        scope: overrideScope,
        tabId,
        appliedCount: 1,
        createdAt: new Date().toISOString(),
      },
      persistMode === 'custom' ? customMinutes : undefined
    );
    setOverrides(list);
    setStatusMsg(`Saved persistent override (${persistMode}, scope: ${overrideScope}).`);
  };

  const renderTree = (node: DomTreeNode, depth = 0): React.ReactNode => (
    <div key={node.selector} style={{ paddingLeft: depth * 10, fontSize: 11 }}>
      <div
        onClick={() => {
          setActiveSelector(node.selector);
          if (tabId) void window.rosera.highlightDomSelector(tabId, node.selector);
        }}
        style={{
          cursor: 'pointer',
          padding: '2px 4px',
          borderRadius: 4,
          background: activeSelector === node.selector ? 'var(--pink-50)' : 'transparent',
          color: activeSelector === node.selector ? 'var(--pink-600)' : undefined,
        }}
      >
        &lt;{node.tag}
        {node.idAttr ? `#${node.idAttr}` : ''}
        {node.classes[0] ? `.${node.classes[0]}` : ''}&gt;{' '}
        <span style={{ color: 'var(--text-muted)' }}>{node.textPreview}</span>
      </div>
      {node.children.map((c) => renderTree(c, depth + 1))}
    </div>
  );

  return (
    <aside className="agent-panel">
      <div className="agent-header">
        <div className="agent-title-group">
          <RoseraLogo size={16} className="agent-logo" />
          <span className="agent-title">Live Editor Pro</span>
          <span className="agent-model-pill">{activeSelector || 'element'}</span>
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Close">
          <CloseIcon size={13} />
        </button>
      </div>

      <div className="inspector-body">
        {/* Mode Switcher + Edit Page Mode */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
          {(
            [
              ['live_dom', 'Live DOM'],
              ['snapshot', 'Snapshot'],
              ['api_mock', 'API Mock'],
            ] as Array<[EditingMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={mode === id ? 'btn-pink-sm' : 'btn-light-sm'}
              style={{ flex: 1, fontSize: 11 }}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
          {tabId && (
            <button
              type="button"
              className={pageEditMode ? 'btn-pink-sm' : 'btn-light-sm'}
              style={{ fontSize: 11 }}
              onClick={async () => {
                const next = !pageEditMode;
                setPageEditMode(next);
                await window.rosera.setLivePageEditMode(tabId, next);
                setStatusMsg(next ? 'Direct Page Edit Mode ON' : 'Direct Page Edit Mode OFF');
              }}
            >
              {pageEditMode ? 'Editing ON' : 'Edit Page'}
            </button>
          )}
        </div>

        {/* Action Row */}
        <div className="insp-btn-row">
          <button
            type="button"
            className="btn-pink-sm"
            onClick={() => {
              navigator.clipboard.writeText(rawJson);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
          <button type="button" className="btn-light-sm" onClick={onRepick}>Pick</button>
          {tabId && (
            <>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () => {
                  await window.rosera.undoTransaction(tabId);
                  await loadBindingsAndMeta();
                }}
              >
                Undo Tx
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () => {
                  await window.rosera.redoTransaction(tabId);
                  await loadBindingsAndMeta();
                }}
              >
                Redo Tx
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () => {
                  const n = activeSelector
                    ? await window.rosera.resetElementOverrides(tabId, activeSelector)
                    : await window.rosera.resetPageOverrides(tabId);
                  setStatusMsg(`Reset ${n} override(s) on element.`);
                  await loadBindingsAndMeta();
                }}
              >
                Reset El
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () => {
                  const n = await window.rosera.resetPageOverrides(tabId);
                  setStatusMsg(`Restored ${n} page override(s).`);
                  await loadBindingsAndMeta();
                }}
              >
                Reset Page
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () => {
                  const n = await window.rosera.resetAllOverrides(tabId);
                  setStatusMsg(`Reset all ${n} active override(s).`);
                  await loadBindingsAndMeta();
                }}
              >
                Reset All
              </button>
            </>
          )}
          {onOpenExtraction && (
            <button type="button" className="btn-light-sm" onClick={onOpenExtraction}>Extract</button>
          )}
        </div>

        {statusMsg && (
          <div style={{ fontSize: 11, color: 'var(--pink-600)', margin: '4px 0' }}>{statusMsg}</div>
        )}

        {/* Sub-Tabs */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>
          {(
            [
              ['live', 'Fields'],
              ['dom', 'DOM Tree'],
              ['css', 'CSS Studio'],
              ['html_js', 'HTML / JS'],
              ['raw', 'JSON'],
              ['bulk', 'Bulk'],
              ['history', `Tx (${transactions.length})`],
              ['scenarios', 'Versions'],
              ['export', 'Export'],
            ] as Array<[EditorTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="btn-mini"
              style={{
                background: subTab === id ? 'var(--pink-50)' : undefined,
                color: subTab === id ? 'var(--pink-600)' : undefined,
              }}
              onClick={async () => {
                setSubTab(id);
                if (tabId && id === 'dom') setDomTree(await window.rosera.getDomTree(tabId));
                if (tabId && id === 'css' && activeSelector) setCssCtx(await window.rosera.inspectCssContext(tabId, activeSelector));
                if (tabId && id === 'html_js' && activeSelector) setAppState(await window.rosera.inspectAppState(tabId, activeSelector));
                if (tabId && id === 'export') setExportedCode(await window.rosera.exportLiveEditsAsCode(tabId, exportFmt));
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'live' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 4, fontSize: 10 }}>
              <select className="insp-input" value={persistMode} onChange={(e) => setPersistMode(e.target.value as OverridePersistenceMode)}>
                <option value="until_reset">Until Reset</option>
                <option value="until_refresh">Until Refresh</option>
                <option value="until_tab_close">Until Tab Close</option>
                <option value="until_browser_close">Until Browser Close</option>
                <option value="5m">5 Minutes</option>
                <option value="15m">15 Minutes</option>
                <option value="30m">30 Minutes</option>
                <option value="1h">1 Hour</option>
                <option value="24h">24 Hours</option>
                <option value="custom">Custom (min)</option>
              </select>
              {persistMode === 'custom' && (
                <input
                  type="number"
                  className="insp-input"
                  style={{ width: 60 }}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Number(e.target.value) || 10)}
                />
              )}
              <select className="insp-input" value={overrideScope} onChange={(e) => setOverrideScope(e.target.value as OverrideScope)}>
                <option value="domain">Scope: Domain</option>
                <option value="page">Scope: Page</option>
                <option value="matching_pages">Scope: Matching Pages</option>
                <option value="tab">Scope: Current Tab</option>
                <option value="container">Scope: Container</option>
                <option value="component">Scope: Component</option>
              </select>
            </div>
            {bindings.map((b) => (
              <div
                key={b.path}
                onMouseEnter={() => tabId && window.rosera.highlightDomSelector(tabId, b.selector)}
                onMouseLeave={() => tabId && window.rosera.highlightDomSelector(tabId, null)}
                style={{ padding: 8, borderRadius: 10, background: 'var(--bg-subtle)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                  <strong>{b.label}</strong>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {tabId && (
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={async () => {
                          await window.rosera.resetFieldOverride(tabId, b.selector, b.propKind, b.propName);
                          setStatusMsg(`Reset ${b.label} to original.`);
                          await loadBindingsAndMeta();
                        }}
                      >
                        Reset
                      </button>
                    )}
                    <button type="button" className="btn-mini" onClick={() => handleSaveOverride(b)}>
                      Save Override
                    </button>
                  </div>
                </div>
                {b.propName === 'color' || b.propName === 'backgroundColor' ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    {SWATCHES.map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        onClick={() => handleFieldChange(b, sw)}
                        style={{ width: 18, height: 18, borderRadius: 999, background: sw, border: '1px solid rgba(0,0,0,0.2)', cursor: 'pointer' }}
                      />
                    ))}
                    <input className="insp-input" style={{ flex: 1, minWidth: 80 }} value={b.currentValue} onChange={(e) => handleFieldChange(b, e.target.value)} />
                  </div>
                ) : b.propKind === 'visible' ? (
                  <button
                    type="button"
                    className="btn-light-sm"
                    onClick={() => handleFieldChange(b, b.currentValue === 'visible' ? 'hidden' : 'visible')}
                  >
                    {b.currentValue === 'visible' ? 'Visible (Hide)' : 'Hidden (Show)'}
                  </button>
                ) : (
                  <input className="insp-input" value={b.currentValue} onChange={(e) => handleFieldChange(b, e.target.value)} />
                )}
              </div>
            ))}
          </div>
        )}

        {subTab === 'dom' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(['duplicate', 'move_up', 'move_down', 'delete'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  className="btn-mini"
                  disabled={!activeSelector}
                  onClick={async () => {
                    await window.rosera.performDomStructureOp(tabId, activeSelector, op);
                    setDomTree(await window.rosera.getDomTree(tabId));
                    setTransactions(await window.rosera.getEditTransactions(tabId));
                  }}
                >
                  {op.replace('_', ' ')}
                </button>
              ))}
            </div>
            <div style={{ maxHeight: 240, overflowY: 'auto', background: 'var(--bg-subtle)', padding: 8, borderRadius: 8 }}>
              {domTree ? renderTree(domTree) : 'Loading DOM tree...'}
            </div>
          </div>
        )}

        {subTab === 'css' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11 }}>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <button type="button" className="btn-mini" onClick={() => window.rosera.setResponsiveViewport(tabId, 390, 844, 2)}>Mobile (390px)</button>
              <button type="button" className="btn-mini" onClick={() => window.rosera.setResponsiveViewport(tabId, 768, 1024, 2)}>Tablet (768px)</button>
              <button type="button" className="btn-mini" onClick={() => window.rosera.setResponsiveViewport(tabId, 0, 0, 1)}>Reset Viewport</button>
            </div>
            {cssCtx && (
              <>
                <strong>CSS Variables (:root)</strong>
                <div style={{ maxHeight: 110, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {Object.entries(cssCtx.cssVariables).slice(0, 12).map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <code style={{ width: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}</code>
                      <input
                        className="insp-input"
                        defaultValue={v}
                        onBlur={(e) => window.rosera.setCssVariable(tabId, k, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
                <strong>Matched Rules ({cssCtx.matchedRules.length})</strong>
                <div style={{ maxHeight: 110, overflowY: 'auto', background: 'var(--bg-subtle)', padding: 6, borderRadius: 8 }}>
                  {cssCtx.matchedRules.map((r, i) => (
                    <div key={i} style={{ marginBottom: 4 }}>
                      <code>{r.selectorText}</code>: {r.cssText}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {subTab === 'html_js' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea className="insp-input" rows={3} value={htmlInput} onChange={(e) => setHtmlInput(e.target.value)} />
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-mini"
                onClick={() => window.rosera.performDomStructureOp(tabId, activeSelector, 'insert_child', htmlInput)}
              >
                Insert Child HTML
              </button>
              <button
                type="button"
                className="btn-mini"
                onClick={() => window.rosera.performDomStructureOp(tabId, activeSelector, 'edit_html', htmlInput)}
              >
                Replace innerHTML
              </button>
            </div>
            <textarea className="insp-input" rows={3} style={{ fontFamily: 'monospace', fontSize: 11 }} value={jsCode} onChange={(e) => setJsCode(e.target.value)} />
            <button
              type="button"
              className="btn-pink-sm"
              onClick={async () => {
                const r = await window.rosera.evalWithSelected(tabId, activeSelector, jsCode);
                setJsOutput(r.ok ? r.result : `Error: ${r.error}`);
              }}
            >
              Run JS with $selected
            </button>
            {jsOutput && <pre style={{ fontSize: 10, background: 'var(--bg-subtle)', padding: 6, borderRadius: 6 }}>{jsOutput}</pre>}
            {appState && (
              <div style={{ fontSize: 11, background: 'var(--bg-subtle)', padding: 8, borderRadius: 8 }}>
                <div><strong>Frameworks:</strong> {appState.frameworksDetected.join(', ') || 'None detected'}</div>
                <div><strong>State Stores:</strong> {appState.stateStoresDetected?.join(', ') || 'None detected'}</div>
                {appState.appJsonStateKeys && appState.appJsonStateKeys.length > 0 && (
                  <div><strong>App JSON State:</strong> {appState.appJsonStateKeys.join(', ')}</div>
                )}
                {appState.networkAssociations.map((a, i) => (
                  <div key={i}>[{a.confidence}] {a.endpointUrl}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {subTab === 'raw' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {!jsonValid && <div style={{ fontSize: 11, color: '#be123c' }}>Invalid JSON syntax</div>}
            <textarea
              className="insp-input"
              rows={10}
              style={{ fontFamily: 'monospace', fontSize: 11 }}
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                try {
                  JSON.parse(e.target.value);
                  setJsonValid(true);
                } catch {
                  setJsonValid(false);
                }
              }}
            />
            {tabId && (
              <button
                type="button"
                className="btn-pink-sm"
                disabled={!jsonValid}
                onClick={async () => {
                  try {
                    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
                    for (const b of bindings) {
                      let nextVal: unknown;
                      if (b.path === 'text') nextVal = parsed.text;
                      else if (b.path === 'html') nextVal = parsed.innerHTML;
                      else if (b.path.startsWith('styles.') && parsed.styles && typeof parsed.styles === 'object') {
                        nextVal = (parsed.styles as Record<string, unknown>)[b.propName];
                      } else if (b.path.startsWith('children.') && parsed.children && typeof parsed.children === 'object') {
                        const key = b.path.slice('children.'.length);
                        nextVal = (parsed.children as Record<string, unknown>)[key];
                      }
                      if (typeof nextVal === 'string' && nextVal !== b.currentValue) {
                        await window.rosera.applyDomEdit(tabId, b.selector, b.propKind, b.propName, nextVal, mode, persistMode, overrideScope);
                      }
                    }
                    setStatusMsg('Applied JSON changes to live DOM & persisted.');
                    await loadBindingsAndMeta();
                  } catch {
                    setStatusMsg('Invalid JSON');
                  }
                }}
              >
                Sync JSON to Live DOM
              </button>
            )}
          </div>
        )}

        {subTab === 'bulk' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input className="insp-input" placeholder="CSS Selector" value={bulkSelector} onChange={(e) => setBulkSelector(e.target.value)} />
            <input className="insp-input" placeholder="New text value" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} />
            <div style={{ display: 'flex', gap: 4 }}>
              <input className="insp-input" placeholder="Regex" value={bulkRegex} onChange={(e) => setBulkRegex(e.target.value)} />
              <input className="insp-input" placeholder="Replace" value={bulkReplace} onChange={(e) => setBulkReplace(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-light-sm"
                onClick={async () =>
                  setBulkPreview(
                    await window.rosera.previewBulkDomEdit(tabId, {
                      selector: bulkSelector,
                      propKind: 'text',
                      propName: 'innerText',
                      value: bulkValue,
                      regexPattern: bulkRegex || undefined,
                      regexReplace: bulkReplace,
                    })
                  )
                }
              >
                Preview ({bulkPreview?.matchCount ?? 0})
              </button>
              <button
                type="button"
                className="btn-pink-sm"
                onClick={async () => {
                  const res = await window.rosera.applyBulkDomEdit(tabId, {
                    selector: bulkSelector,
                    propKind: 'text',
                    propName: 'innerText',
                    value: bulkValue,
                    regexPattern: bulkRegex || undefined,
                    regexReplace: bulkReplace,
                  });
                  setStatusMsg(`Bulk updated ${res.updatedCount} element(s) transactionally.`);
                  setTransactions(await window.rosera.getEditTransactions(tabId));
                }}
              >
                Apply Bulk
              </button>
            </div>
          </div>
        )}

        {subTab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {transactions.map((tx) => (
              <div key={tx.id} style={{ padding: 8, borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 11, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{tx.label}</strong> ({tx.ops.length} op) {tx.undone ? '[UNDONE]' : ''}
                </div>
                {tabId && (
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={async () => {
                      if (tx.undone) await window.rosera.redoTransaction(tabId, tx.id);
                      else await window.rosera.undoTransaction(tabId, tx.id);
                      setTransactions(await window.rosera.getEditTransactions(tabId));
                    }}
                  >
                    {tx.undone ? 'Redo' : 'Undo'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {subTab === 'scenarios' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11 }}>
            <div style={{ display: 'flex', gap: 4 }}>
              <input className="insp-input" placeholder="Checkpoint label..." value={cpLabel} onChange={(e) => setCpLabel(e.target.value)} />
              <button
                type="button"
                className="btn-pink-sm"
                onClick={async () => {
                  await window.rosera.createPageCheckpoint(tabId, cpLabel || 'Snapshot');
                  setCpLabel('');
                  setCheckpoints(await window.rosera.listPageCheckpoints(tabId));
                }}
              >
                Checkpoint
              </button>
            </div>
            {checkpoints.map((cp) => (
              <div key={cp.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 6, background: 'var(--bg-subtle)', borderRadius: 6 }}>
                <span>{cp.label}</span>
                <button type="button" className="btn-mini" onClick={() => window.rosera.restorePageCheckpoint(tabId, cp.id)}>Restore</button>
              </div>
            ))}
            <strong>Active Overrides ({overrides.length}) · Scenarios ({scenarios.length})</strong>
            {overrides.map((ov) => (
              <div key={ov.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 8, background: 'var(--bg-subtle)', borderRadius: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{ov.name}</strong>
                  <span style={{ fontSize: 10, color: ov.enabled ? 'var(--pink-600)' : 'var(--text-muted)' }}>
                    {ov.status.toUpperCase()} · {ov.persistenceMode} · {ov.scope}
                  </span>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  Orig: &quot;{ov.originalValue?.slice(0, 24)}&quot; → Eff: &quot;{ov.effectiveValue?.slice(0, 24)}&quot; · Applied: {ov.appliedCount}x
                  {ov.entity?.entityId ? ` · Entity: ${ov.entity.entityId}` : ''}
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={async () => setOverrides(await window.rosera.toggleOverrideImmediate(tabId, ov.id, !ov.enabled))}
                  >
                    {ov.enabled ? 'Disable (Restore)' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={async () => setOverrides(await window.rosera.extendOverridePersistence(ov.id, '1h'))}
                  >
                    +1h
                  </button>
                  <button type="button" className="btn-mini" onClick={async () => setOverrides(await window.rosera.deleteLocalOverride(ov.id))}>Del</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {subTab === 'export' && tabId && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <select
              className="insp-input"
              value={exportFmt}
              onChange={async (e) => {
                const fmt = e.target.value as 'css' | 'js' | 'json';
                setExportFmt(fmt);
                setExportedCode(await window.rosera.exportLiveEditsAsCode(tabId, fmt));
              }}
            >
              <option value="css">CSS Overrides</option>
              <option value="js">JavaScript Presentation Script</option>
              <option value="json">Transaction JSON</option>
            </select>
            <pre style={{ fontSize: 10, background: '#1e1b24', color: '#f8eef4', padding: 8, borderRadius: 8, maxHeight: 180, overflow: 'auto' }}>
              {exportedCode || '// No edits recorded yet.'}
            </pre>
          </div>
        )}

        {/* Nemotron Explanation & Ask Agent */}
        <div className="picker-explain-card" style={{ marginTop: 10 }}>
          <div className="picker-explain-title">Nemotron Explanation</div>
          <div className="picker-explain-text">
            {explaining ? 'Analyzing clicked element...' : explanation}
          </div>
        </div>

        <div className="picker-ask-box">
          <input
            type="text"
            className="insp-input"
            placeholder="Optional question for Rosera Agent..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onAskAgent(`Element: ${activeSelector}\n\n\`\`\`json\n${rawJson.slice(0, 4500)}\n\`\`\`\n\n${question.trim() || 'Analyze this element.'}`);
              }
            }}
          />
          <button
            type="button"
            className="picker-ask-btn"
            onClick={() =>
              onAskAgent(`Element: ${activeSelector}\n\n\`\`\`json\n${rawJson.slice(0, 4500)}\n\`\`\`\n\n${question.trim() || 'Analyze this element.'}`)
            }
          >
            <RoseraLogo size={13} />
            <span>Ask with Rosera Agent</span>
            <ArrowUpRightIcon size={13} />
          </button>
        </div>
      </div>
    </aside>
  );
};
