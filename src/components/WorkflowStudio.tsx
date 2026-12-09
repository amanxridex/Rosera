import React, { useEffect, useMemo, useState } from 'react';
import { CloseIcon } from './Icons';
import { JsonTreeView } from './JsonTreeView';
import { RoseraLogo } from './RoseraLogo';
import type {
  ExtractMode,
  RecorderState,
  WaitConditionKind,
  WorkflowActionType,
  WorkflowAssertKind,
  WorkflowDefinition,
  WorkflowExecutionReport,
  WorkflowStep,
} from '../types';
import { generateWorkflowCode, type WorkflowCodeTarget } from '../utils/workflow-codegen';

interface WorkflowStudioProps {
  open: boolean;
  activeTabId: string | null;
  recorder: RecorderState;
  onClose: () => void;
  onAskAgent: (prompt: string) => void;
}

type StudioTab =
  | 'recorder'
  | 'editor'
  | 'replay'
  | 'debugger'
  | 'variables'
  | 'data'
  | 'library'
  | 'history'
  | 'code';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createEmptyWorkflow(): WorkflowDefinition {
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.0',
    id: uid('wf'),
    name: 'Untitled Workflow',
    description: '',
    tags: [],
    folder: 'Default',
    favorite: false,
    version: 1,
    variables: { search_term: 'rosera' },
    sensitiveVars: ['user_input'],
    steps: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const WorkflowStudio: React.FC<WorkflowStudioProps> = ({
  open,
  activeTabId,
  recorder,
  onClose,
  onAskAgent,
}) => {
  const [tab, setTab] = useState<StudioTab>('recorder');
  const [workflow, setWorkflow] = useState<WorkflowDefinition>(() => createEmptyWorkflow());
  const [library, setLibrary] = useState<WorkflowDefinition[]>([]);
  const [reports, setReports] = useState<WorkflowExecutionReport[]>([]);
  const [activeExec, setActiveExec] = useState<WorkflowExecutionReport | null>(null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const [speed, setSpeed] = useState(1);
  const [runtimeInputs, setRuntimeInputs] = useState<Record<string, string>>({});
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarVal, setNewVarVal] = useState('');

  const [libSearch, setLibSearch] = useState('');
  const [codeTarget, setCodeTarget] = useState<WorkflowCodeTarget>('playwright-ts');
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 1800);
  };

  const refreshLibrary = async () => {
    const [wfs, reps] = await Promise.all([
      window.rosera.listWorkflows(),
      window.rosera.getWorkflowReports(),
    ]);
    setLibrary(wfs);
    setReports(reps);
  };

  useEffect(() => {
    if (!open) return;
    refreshLibrary();
    const unsub = window.rosera.onWorkflowExecutionUpdate((rep) => {
      setActiveExec(rep);
      if (rep.status === 'completed' || rep.status === 'failed' || rep.status === 'cancelled') {
        refreshLibrary();
      }
    });
    return () => unsub();
  }, [open]);

  const selectedStep = useMemo(
    () => workflow.steps.find((s) => s.id === selectedStepId) ?? workflow.steps[0] ?? null,
    [workflow.steps, selectedStepId]
  );

  const updateStep = (id: string, patch: Partial<WorkflowStep>) => {
    setWorkflow((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const addBlankStep = (type: WorkflowActionType) => {
    const step: WorkflowStep = {
      id: uid('step'),
      name: `${type} action`,
      type,
      enabled: true,
      onError: 'stop',
      retries: 0,
      delayAfterMs: 0,
      timeoutMs: 10000,
      ...(type === 'wait' ? { wait: { kind: 'appear', value: 'body', timeoutMs: 8000 } } : {}),
      ...(type === 'extract' ? { extractMode: 'text', variableName: 'extracted' } : {}),
      ...(type === 'assert' ? { assertKind: 'url_matches', expected: 'http' } : {}),
    };
    setWorkflow((prev) => ({ ...prev, steps: [...prev.steps, step] }));
    setSelectedStepId(step.id);
    setTab('editor');
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= workflow.steps.length) return;
    const copy = [...workflow.steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setWorkflow((prev) => ({ ...prev, steps: copy }));
  };

  const handleRun = async (opts: { startStepId?: string; stopStepId?: string; stepMode?: boolean } = {}) => {
    const rep = await window.rosera.runWorkflow(workflow, {
      targetTabId: activeTabId,
      speed,
      runtimeInputs,
      ...opts,
    });
    setActiveExec(rep);
  };

  const generatedCode = useMemo(
    () => generateWorkflowCode(workflow, codeTarget),
    [workflow, codeTarget]
  );

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return library;
    return library.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.folder.toLowerCase().includes(q) ||
        w.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [library, libSearch]);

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
            <span>Action Recorder &amp; Workflows</span>
            <span className="rs-toast-pill">{workflow.name}</span>
            {toast && <span className="rs-toast-pill">{toast}</span>}
          </div>

          <div className="rs-header-actions">
            <button
              type="button"
              className="btn-light-sm"
              onClick={async () => {
                const next = { ...workflow, version: workflow.version + 1 };
                setWorkflow(next);
                setLibrary(await window.rosera.saveWorkflow(next));
                showToast('Workflow saved');
              }}
            >
              Save Workflow
            </button>
            <button
              type="button"
              className="btn-pink-sm"
              onClick={() => {
                setTab('debugger');
                handleRun();
              }}
            >
              Run Workflow
            </button>
            <button type="button" className="icon-btn" onClick={onClose} title="Close">
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="rt-nav-tabs">
          {(
            [
              ['recorder', `Recorder (${recorder.actionCount})`],
              ['editor', `Workflow Editor (${workflow.steps.length})`],
              ['replay', 'Replay Controls'],
              ['debugger', 'Debugger'],
              ['variables', 'Variables'],
              ['data', 'Data Output'],
              ['library', `Workflow Library (${library.length})`],
              ['history', `Execution History (${reports.length})`],
              ['code', 'Code Export'],
            ] as Array<[StudioTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`insp-tab ${tab === id ? 'is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="rt-body">
          {/* 1. RECORDER */}
          {tab === 'recorder' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="shield-card">
                  <div className="shield-title">
                    Browser Action Recorder · Status: {recorder.status.toUpperCase()}
                  </div>
                  <div className="shield-stats">
                    <span>Actions: {recorder.actionCount}</span>
                    <span>Duration: {Math.round(recorder.durationMs / 1000)}s</span>
                  </div>
                  <div className="insp-btn-row">
                    {recorder.status === 'idle' && (
                      <button
                        type="button"
                        className="btn-pink-sm"
                        onClick={async () => {
                          await window.rosera.startRecording(activeTabId);
                          onClose();
                        }}
                      >
                        Start Recording (closes panel)
                      </button>
                    )}
                    {recorder.status === 'recording' && (
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => window.rosera.pauseRecording()}
                      >
                        Pause
                      </button>
                    )}
                    {recorder.status === 'paused' && (
                      <button
                        type="button"
                        className="btn-pink-sm"
                        onClick={() => window.rosera.resumeRecording()}
                      >
                        Resume
                      </button>
                    )}
                    {recorder.status !== 'idle' && (
                      <>
                        <button
                          type="button"
                          className="btn-pink-sm"
                          onClick={async () => {
                            const st = await window.rosera.stopRecording();
                            setWorkflow((prev) => ({
                              ...prev,
                              steps: [...prev.steps, ...st.steps],
                            }));
                            setTab('editor');
                            showToast(`Imported ${st.steps.length} recorded steps`);
                          }}
                        >
                          Stop &amp; Load into Editor
                        </button>
                        <button
                          type="button"
                          className="btn-light-sm"
                          onClick={() => window.rosera.cancelRecording()}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {recorder.steps.map((s, idx) => (
                  <div key={s.id} className="net-row">
                    <div className="net-row-top">
                      <span className="net-method">#{idx + 1} {s.type}</span>
                      <span className="net-type">{s.tabAlias || 'main'}</span>
                    </div>
                    <div className="net-url">
                      {s.name} · {s.target?.primary || s.value || ''}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                <div className="shield-card">
                  <div className="shield-title">AI Workflow Assistant (Nemotron)</div>
                  <div className="shield-sub">
                    Analyze recorded steps, improve fragile selectors, or diagnose failures using Rosera Agent.
                  </div>
                  <div className="insp-btn-row">
                    <button
                      type="button"
                      className="btn-pink-sm"
                      onClick={() => {
                        onAskAgent(
                          `Analyze this recorded Rosera workflow and suggest stronger semantic selectors, missing wait conditions, and assertions:\n\n\`\`\`json\n${JSON.stringify(workflow, null, 2).slice(0, 6000)}\n\`\`\``
                        );
                        onClose();
                      }}
                    >
                      Analyze Workflow with Rosera Agent
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. WORKFLOW EDITOR */}
          {tab === 'editor' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="insp-btn-row">
                  {(['navigate', 'click', 'input', 'wait', 'extract', 'assert', 'api_request', 'if', 'loop', 'new_tab', 'screenshot'] as WorkflowActionType[]).map(
                    (t) => (
                      <button
                        key={t}
                        type="button"
                        className="btn-mini"
                        onClick={() => addBlankStep(t)}
                      >
                        +{t}
                      </button>
                    )
                  )}
                </div>

                {workflow.steps.map((s, idx) => (
                  <div
                    key={s.id}
                    className={`net-row ${selectedStep?.id === s.id ? 'is-selected' : ''} ${
                      !s.enabled ? 'is-hibernated' : ''
                    }`}
                    onClick={() => setSelectedStepId(s.id)}
                  >
                    <div className="net-row-top">
                      <input
                        type="checkbox"
                        checked={s.enabled}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateStep(s.id, { enabled: e.target.checked })}
                        title="Enable/Disable step"
                      />
                      <span className="net-method">
                        {idx + 1}. {s.type.toUpperCase()}
                      </span>
                      <span className="net-type">{s.name}</span>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStep(idx, -1);
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStep(idx, 1);
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          const dup = { ...s, id: uid('step'), name: `${s.name} (copy)` };
                          setWorkflow((p) => ({ ...p, steps: [...p.steps, dup] }));
                        }}
                      >
                        Dup
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWorkflow((p) => ({
                            ...p,
                            steps: p.steps.filter((x) => x.id !== s.id),
                          }));
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <div className="net-url">{s.target?.primary || s.value || ''}</div>
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                {!selectedStep ? (
                  <div className="insp-empty">Select a step to edit selectors, waits, variables, and error rules.</div>
                ) : (
                  <div className="rs-body-editor">
                    <div className="insp-label">Step Name &amp; Group</div>
                    <div className="rs-kv-row">
                      <input
                        type="text"
                        className="insp-input"
                        value={selectedStep.name}
                        onChange={(e) => updateStep(selectedStep.id, { name: e.target.value })}
                      />
                      <input
                        type="text"
                        className="insp-input"
                        placeholder="Group"
                        value={selectedStep.group ?? ''}
                        onChange={(e) => updateStep(selectedStep.id, { group: e.target.value })}
                      />
                    </div>

                    <div className="insp-label">Primary Selector</div>
                    <input
                      type="text"
                      className="insp-input"
                      value={selectedStep.target?.primary ?? ''}
                      onChange={(e) =>
                        updateStep(selectedStep.id, {
                          target: {
                            primary: e.target.value,
                            candidates: selectedStep.target?.candidates ?? [],
                          },
                        })
                      }
                    />

                    <div className="insp-label">Value / URL / Variable</div>
                    <input
                      type="text"
                      className="insp-input"
                      value={selectedStep.value ?? ''}
                      onChange={(e) => updateStep(selectedStep.id, { value: e.target.value })}
                    />

                    {selectedStep.type === 'wait' && selectedStep.wait && (
                      <div className="rs-kv-row">
                        <select
                          className="rs-select"
                          value={selectedStep.wait.kind}
                          onChange={(e) =>
                            updateStep(selectedStep.id, {
                              wait: {
                                ...selectedStep.wait!,
                                kind: e.target.value as WaitConditionKind,
                              },
                            })
                          }
                        >
                          {['appear', 'disappear', 'visible', 'clickable', 'text', 'url', 'navigation', 'network_request', 'network_response', 'dom', 'delay'].map(
                            (k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            )
                          )}
                        </select>
                        <input
                          type="text"
                          className="insp-input"
                          value={selectedStep.wait.value}
                          onChange={(e) =>
                            updateStep(selectedStep.id, {
                              wait: { ...selectedStep.wait!, value: e.target.value },
                            })
                          }
                        />
                      </div>
                    )}

                    {selectedStep.type === 'extract' && (
                      <div className="rs-kv-row">
                        <select
                          className="rs-select"
                          value={selectedStep.extractMode || 'text'}
                          onChange={(e) =>
                            updateStep(selectedStep.id, {
                              extractMode: e.target.value as ExtractMode,
                            })
                          }
                        >
                          {['text', 'html', 'attr', 'links', 'images', 'json', 'table', 'python'].map(
                            (m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            )
                          )}
                        </select>
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="Store in variable..."
                          value={selectedStep.variableName ?? ''}
                          onChange={(e) =>
                            updateStep(selectedStep.id, { variableName: e.target.value })
                          }
                        />
                      </div>
                    )}

                    {selectedStep.type === 'assert' && (
                      <div className="rs-kv-row">
                        <select
                          className="rs-select"
                          value={selectedStep.assertKind || 'element_exists'}
                          onChange={(e) =>
                            updateStep(selectedStep.id, {
                              assertKind: e.target.value as WorkflowAssertKind,
                            })
                          }
                        >
                          {['element_exists', 'element_visible', 'element_text', 'page_title', 'url_matches', 'element_count', 'var_equals'].map(
                            (k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            )
                          )}
                        </select>
                        <input
                          type="text"
                          className="insp-input"
                          placeholder="Expected"
                          value={selectedStep.expected ?? ''}
                          onChange={(e) =>
                            updateStep(selectedStep.id, { expected: e.target.value })
                          }
                        />
                      </div>
                    )}

                    <div className="insp-btn-row">
                      <select
                        className="rs-select"
                        value={selectedStep.onError}
                        onChange={(e) =>
                          updateStep(selectedStep.id, {
                            onError: e.target.value as WorkflowStep['onError'],
                          })
                        }
                      >
                        <option value="stop">On Error: Stop</option>
                        <option value="continue">On Error: Continue</option>
                        <option value="retry">On Error: Retry</option>
                      </select>
                      <label className="rs-check">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStep.breakpoint)}
                          onChange={(e) =>
                            updateStep(selectedStep.id, { breakpoint: e.target.checked })
                          }
                        />
                        <span>Breakpoint</span>
                      </label>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          handleRun({
                            startStepId: selectedStep.id,
                            stopStepId: selectedStep.id,
                          })
                        }
                      >
                        Run Single Step
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() => handleRun({ startStepId: selectedStep.id })}
                      >
                        Run From Here
                      </button>
                    </div>

                    {selectedStep.target?.candidates && selectedStep.target.candidates.length > 0 && (
                      <pre className="net-detail-pre">
                        {JSON.stringify(selectedStep.target.candidates, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. REPLAY CONTROLS */}
          {tab === 'replay' && (
            <div className="shield-card">
              <div className="shield-title">Workflow Execution Controls</div>
              <div className="insp-btn-row">
                <label className="rs-check">
                  <span>Speed ({speed}x):</span>
                  <input
                    type="range"
                    min="0.25"
                    max="4"
                    step="0.25"
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  />
                </label>
                <button type="button" className="btn-pink-sm" onClick={() => handleRun()}>
                  Run Full Workflow
                </button>
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => handleRun({ stepMode: true })}
                >
                  Start in Step Debugger
                </button>
              </div>
            </div>
          )}

          {/* 4. DEBUGGER */}
          {tab === 'debugger' && (
            <div className="rt-split">
              <div className="rt-list-col">
                <div className="insp-btn-row">
                  {activeExec && (
                    <>
                      <span className="rs-toast-pill">Status: {activeExec.status}</span>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlWorkflow(
                            activeExec.executionId,
                            activeExec.status === 'paused' ? 'resume' : 'pause'
                          )
                        }
                      >
                        {activeExec.status === 'paused' ? 'Continue' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlWorkflow(activeExec.executionId, 'step')
                        }
                      >
                        Step Over
                      </button>
                      <button
                        type="button"
                        className="btn-light-sm"
                        onClick={() =>
                          window.rosera.controlWorkflow(activeExec.executionId, 'cancel')
                        }
                      >
                        Stop
                      </button>
                    </>
                  )}
                </div>

                {(activeExec?.logs ?? []).map((log, i) => (
                  <div
                    key={`${log.stepId}-${i}`}
                    className={`net-row ${log.status === 'failed' ? 'is-blocked' : ''}`}
                  >
                    <div className="net-row-top">
                      <span className="net-method">{log.status.toUpperCase()}</span>
                      <span className="net-status">{log.stepName}</span>
                      <span className="net-type">{log.durationMs}ms</span>
                    </div>
                    {log.error && <div className="rs-err-badge">{log.error}</div>}
                    {log.outputPreview && <div className="net-url">{log.outputPreview}</div>}
                  </div>
                ))}
              </div>

              <div className="rt-detail-col">
                <div className="insp-label">Live Variables</div>
                <pre className="net-detail-pre">
                  {JSON.stringify(activeExec?.variables ?? workflow.variables, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {/* 5. VARIABLES */}
          {tab === 'variables' && (
            <div className="rs-body-editor">
              <div className="rs-kv-row">
                <input
                  type="text"
                  className="insp-input"
                  placeholder="Variable name (e.g. search_term)"
                  value={newVarKey}
                  onChange={(e) => setNewVarKey(e.target.value)}
                />
                <input
                  type="text"
                  className="insp-input"
                  placeholder="Default value"
                  value={newVarVal}
                  onChange={(e) => setNewVarVal(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={() => {
                    if (!newVarKey.trim()) return;
                    setWorkflow((prev) => ({
                      ...prev,
                      variables: { ...prev.variables, [newVarKey.trim()]: newVarVal },
                    }));
                    setNewVarKey('');
                    setNewVarVal('');
                  }}
                >
                  Add Variable
                </button>
              </div>
              {Object.entries(workflow.variables).map(([k, v]) => (
                <div key={k} className="rs-kv-row">
                  <span className="net-method">{`{{${k}}}`}</span>
                  <input
                    type="text"
                    className="insp-input"
                    value={runtimeInputs[k] ?? v}
                    onChange={(e) => setRuntimeInputs({ ...runtimeInputs, [k]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          )}

          {/* 6. DATA OUTPUT */}
          {tab === 'data' && (
            <div className="rt-detail-col">
              {!activeExec?.extractedData.length ? (
                <div className="insp-empty">Run a workflow with Extract or API steps to see collected datasets.</div>
              ) : (
                <JsonTreeView
                  data={activeExec.extractedData}
                  onCopyValue={(v) => {
                    navigator.clipboard.writeText(v);
                    showToast('Copied data');
                  }}
                />
              )}
            </div>
          )}

          {/* 7. WORKFLOW LIBRARY */}
          {tab === 'library' && (
            <div className="rt-list-col">
              <div className="insp-btn-row">
                <input
                  type="text"
                  className="insp-input"
                  style={{ maxWidth: 240 }}
                  placeholder="Search workflows..."
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => {
                    setWorkflow(createEmptyWorkflow());
                    setTab('editor');
                  }}
                >
                  + New Workflow
                </button>
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => setImportOpen(true)}
                >
                  Import JSON
                </button>
              </div>

              {filteredLibrary.map((w) => (
                <div key={w.id} className="net-row">
                  <div className="net-row-top">
                    <span className="net-method">{w.name}</span>
                    <span className="net-type">
                      v{w.version} · {w.steps.length} steps
                    </span>
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={() => {
                        setWorkflow(w);
                        setTab('editor');
                      }}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={async () => {
                        const dup = { ...w, id: uid('wf'), name: `${w.name} (copy)` };
                        setLibrary(await window.rosera.saveWorkflow(dup));
                      }}
                    >
                      Dup
                    </button>
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={async () => setLibrary(await window.rosera.deleteWorkflow(w.id))}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 8. EXECUTION HISTORY */}
          {tab === 'history' && (
            <div className="rt-list-col">
              {reports.map((r) => (
                <div key={r.executionId} className="net-row">
                  <div className="net-row-top">
                    <span className="net-method">{r.workflowName}</span>
                    <span className="net-status">{r.status.toUpperCase()}</span>
                    <span className="net-type">
                      {r.completedSteps} ok · {r.failedSteps} fail · {r.durationMs}ms
                    </span>
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={() =>
                        window.rosera.exportResponseFile(
                          `${r.workflowName.replace(/\s+/g, '_')}-report.json`,
                          JSON.stringify(r, null, 2),
                          false
                        )
                      }
                    >
                      Export JSON
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 9. CODE EXPORT */}
          {tab === 'code' && (
            <div className="rs-body-editor">
              <div className="insp-btn-row">
                {(
                  [
                    ['playwright-ts', 'Playwright TS'],
                    ['playwright-js', 'Playwright JS'],
                    ['playwright-py', 'Playwright Python'],
                    ['puppeteer', 'Puppeteer'],
                    ['selenium-py', 'Selenium Python'],
                    ['rosera-json', 'Rosera JSON'],
                  ] as Array<[WorkflowCodeTarget, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={codeTarget === id ? 'btn-pink-sm' : 'btn-light-sm'}
                    onClick={() => setCodeTarget(id)}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => {
                    navigator.clipboard.writeText(generatedCode);
                    showToast('Script copied');
                  }}
                >
                  Copy Script
                </button>
              </div>
              <pre className="net-detail-pre">{generatedCode}</pre>
            </div>
          )}
        </div>

        {importOpen && (
          <div className="modal-backdrop" data-open="true" onClick={() => setImportOpen(false)}>
            <div className="ws-modal" onClick={(e) => e.stopPropagation()}>
              <h3>Import Rosera Workflow JSON</h3>
              <textarea
                className="insp-textarea"
                rows={6}
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
              />
              <div className="ws-modal-actions">
                <button
                  type="button"
                  className="btn-light-sm"
                  onClick={() => setImportOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-pink-sm"
                  onClick={async () => {
                    try {
                      const wf = JSON.parse(importJson) as WorkflowDefinition;
                      wf.id = uid('wf');
                      setLibrary(await window.rosera.saveWorkflow(wf));
                      setWorkflow(wf);
                      setImportOpen(false);
                      setImportJson('');
                    } catch {
                      showToast('Invalid workflow JSON');
                    }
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
