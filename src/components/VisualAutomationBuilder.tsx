import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GraphNode,
  NodeExecutionState,
  NodeManifest,
  StickyNote,
  VisualExecutionReport,
  VisualWorkflowDefinition,
  WebhookLogEntry,
} from '../types';
import { generateVisualWorkflowCode, type VisualCodeLang } from '../utils/visual-workflow-codegen';

type BuilderView = 'canvas' | 'templates' | 'library' | 'triggers' | 'dashboard' | 'code_ai';

interface VisualAutomationBuilderProps {
  open: boolean;
  activeTabId: string | null;
  onClose: () => void;
}

function makeBlankWorkflow(): VisualWorkflowDefinition {
  const now = new Date().toISOString();
  return {
    schemaVersion: '2.0',
    id: `vwf-${Date.now().toString(36)}`,
    name: 'Untitled Visual Workflow',
    description: '',
    folder: 'General',
    tags: [],
    favorite: false,
    version: 1,
    variables: {},
    triggers: [{ id: 'tr-1', kind: 'manual', enabled: true, config: {}, cooldownMs: 0 }],
    nodes: [
      {
        id: 'n1',
        type: 'trigger_manual',
        label: 'Start',
        x: 80,
        y: 140,
        config: {},
        timeoutMs: 5000,
        retries: 0,
        onError: 'stop',
      },
    ],
    edges: [],
    groups: [],
    notes: [],
    maxConcurrency: 3,
    createdAt: now,
    updatedAt: now,
  };
}

const STATE_BADGE_COLORS: Record<NodeExecutionState, { bg: string; fg: string }> = {
  pending: { bg: '#f4f1f5', fg: '#6b6575' },
  running: { bg: '#ffe4f2', fg: '#d61f77' },
  completed: { bg: '#dcfce7', fg: '#166534' },
  failed: { bg: '#ffe4e6', fg: '#be123c' },
  skipped: { bg: '#f3f4f6', fg: '#6b7280' },
  paused: { bg: '#fef3c7', fg: '#92400e' },
  retrying: { bg: '#ffedd5', fg: '#9a3412' },
  cancelled: { bg: '#f3f4f6', fg: '#4b5563' },
};

export const VisualAutomationBuilder: React.FC<VisualAutomationBuilderProps> = ({
  open,
  activeTabId,
  onClose,
}) => {
  const [view, setView] = useState<BuilderView>('canvas');
  const [manifests, setManifests] = useState<NodeManifest[]>([]);
  const [workflows, setWorkflows] = useState<VisualWorkflowDefinition[]>([]);
  const [wf, setWf] = useState<VisualWorkflowDefinition>(makeBlankWorkflow);
  const [undoStack, setUndoStack] = useState<VisualWorkflowDefinition[]>([]);
  const [redoStack, setRedoStack] = useState<VisualWorkflowDefinition[]>([]);

  // Canvas viewport & interaction state
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [snapGrid, setSnapGrid] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('n1');
  const [connectingFrom, setConnectingFrom] = useState<{ nodeId: string; port: string } | null>(null);
  const [nodeSearch, setNodeSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Dragging ref
  const dragRef = useRef<{ kind: 'node' | 'pan' | 'note'; id?: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Execution & Debugger
  const [report, setReport] = useState<VisualExecutionReport | null>(null);
  const [reportsHistory, setReportsHistory] = useState<VisualExecutionReport[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogEntry[]>([]);

  // Codegen & AI Builder
  const [codeLang, setCodeLang] = useState<VisualCodeLang>('rosera_ts');
  const [aiPrompt, setAiPrompt] = useState('Open https://example.com, extract links, deduplicate them, and save to SQLite.');
  const [aiLoading, setAiLoading] = useState(false);
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarVal, setNewVarVal] = useState('');

  const commitWf = useCallback((next: VisualWorkflowDefinition) => {
    setWf((curr) => {
      setUndoStack((u) => [curr, ...u.slice(0, 29)]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const refreshAll = useCallback(async () => {
    const [m, wfs, reps, hooks] = await Promise.all([
      window.rosera.listNodeManifests(),
      window.rosera.listVisualWorkflows(),
      window.rosera.getVisualWorkflowReports(),
      window.rosera.getWebhookLogs(),
    ]);
    setManifests(m);
    setWorkflows(wfs);
    setReportsHistory(reps);
    setWebhookLogs(hooks);
    if (wfs.length > 0 && wf.nodes.length <= 1 && wf.name === 'Untitled Visual Workflow') {
      setWf(wfs[0]);
      setSelectedNodeId(wfs[0].nodes[0]?.id ?? null);
    }
  }, [wf.nodes.length, wf.name]);

  useEffect(() => {
    if (!open) return;
    void refreshAll();
    const unsub = window.rosera.onVisualWorkflowUpdate((rep) => {
      setReport(rep);
      if (rep.status === 'completed' || rep.status === 'failed' || rep.status === 'cancelled') {
        void window.rosera.getVisualWorkflowReports().then(setReportsHistory);
      }
    });
    return unsub;
  }, [open, refreshAll]);

  const selectedNode = useMemo(
    () => wf.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [wf.nodes, selectedNodeId]
  );
  const selectedManifest = useMemo(
    () => (selectedNode ? manifests.find((m) => m.type === selectedNode.type) ?? null : null),
    [selectedNode, manifests]
  );

  if (!open) return null;

  const handleAddNode = (m: NodeManifest) => {
    const id = `n${Date.now().toString(36).slice(-4)}${wf.nodes.length + 1}`;
    const node: GraphNode = {
      id,
      type: m.type,
      label: m.label,
      x: Math.round((220 - pan.x) / zoom + (wf.nodes.length % 4) * 40),
      y: Math.round((140 - pan.y) / zoom + (wf.nodes.length % 4) * 30),
      config: { ...m.defaults },
      timeoutMs: 15000,
      retries: 0,
      onError: 'stop',
    };
    commitWf({ ...wf, nodes: [...wf.nodes, node] });
    setSelectedNodeId(id);
  };

  const handleAutoLayout = () => {
    const updated = wf.nodes.map((n, i) => ({
      ...n,
      x: 60 + (i % 4) * 240,
      y: 80 + Math.floor(i / 4) * 140,
    }));
    commitWf({ ...wf, nodes: updated });
    setStatusMsg('Applied automatic grid layout.');
  };

  const handleSave = async () => {
    const list = await window.rosera.saveVisualWorkflow(wf);
    setWorkflows(list);
    setStatusMsg(`Saved "${wf.name}" (v${(wf.version || 0) + 1}).`);
  };

  const handleValidate = async () => {
    const v = await window.rosera.validateVisualWorkflow(wf);
    setStatusMsg(
      v.valid && v.warnings.length === 0
        ? 'Workflow valid! All typed ports & configs verified.'
        : [...v.errors, ...v.warnings].join(' | ')
    );
  };

  const handleRun = async (onlyNodeId?: string) => {
    setStatusMsg(onlyNodeId ? 'Testing node...' : 'Executing workflow...');
    const rep = await window.rosera.runVisualWorkflow(wf, {
      targetTabId: activeTabId,
      onlyNodeId,
    });
    setReport(rep);
    setStatusMsg(`Execution ${rep.status} in ${rep.durationMs}ms`);
    void refreshAll();
  };

  const onCanvasMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.kind === 'pan') {
      setPan({ x: d.origX + dx, y: d.origY + dy });
    } else if (d.kind === 'node' && d.id) {
      let nx = d.origX + dx / zoom;
      let ny = d.origY + dy / zoom;
      if (snapGrid) {
        nx = Math.round(nx / 20) * 20;
        ny = Math.round(ny / 20) * 20;
      }
      setWf((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)),
      }));
    } else if (d.kind === 'note' && d.id) {
      setWf((prev) => ({
        ...prev,
        notes: prev.notes.map((nt) =>
          nt.id === d.id ? { ...nt, x: d.origX + dx / zoom, y: d.origY + dy / zoom } : nt
        ),
      }));
    }
  };

  const onCanvasMouseUp = () => {
    dragRef.current = null;
  };

  const filteredManifests = manifests.filter((m) => {
    if (!nodeSearch.trim()) return true;
    const q = nodeSearch.toLowerCase();
    return m.label.toLowerCase().includes(q) || m.category.toLowerCase().includes(q) || m.type.toLowerCase().includes(q);
  });

  return (
    <div className="rosera-modal-backdrop" onClick={onClose}>
      <div
        className="rosera-modal-card"
        style={{ width: '96vw', maxWidth: 1380, height: '92vh', display: 'flex', flexDirection: 'column', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderBottom: '1px solid var(--border-hairline)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>Visual Automation Builder</span>
            <input
              className="rosera-input"
              style={{ width: 220, fontSize: 12, padding: '4px 8px' }}
              value={wf.name}
              onChange={(e) => setWf({ ...wf, name: e.target.value })}
            />
            {statusMsg && <span style={{ fontSize: 11, color: 'var(--pink-600)' }}>{statusMsg}</span>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              className="rosera-btn-ghost"
              disabled={undoStack.length === 0}
              onClick={() => {
                const prev = undoStack[0];
                if (!prev) return;
                setRedoStack((r) => [wf, ...r]);
                setUndoStack((u) => u.slice(1));
                setWf(prev);
              }}
            >
              Undo
            </button>
            <button
              className="rosera-btn-ghost"
              disabled={redoStack.length === 0}
              onClick={() => {
                const next = redoStack[0];
                if (!next) return;
                setUndoStack((u) => [wf, ...u]);
                setRedoStack((r) => r.slice(1));
                setWf(next);
              }}
            >
              Redo
            </button>
            <button className="rosera-btn-ghost" onClick={handleValidate}>Validate</button>
            <button className="rosera-btn-ghost" onClick={handleSave}>Save</button>
            <button className="rosera-btn-primary" onClick={() => handleRun()}>Run Workflow</button>
            {report?.status === 'running' && (
              <>
                <button className="rosera-btn-ghost" onClick={() => window.rosera.controlVisualWorkflow(report.executionId, 'pause')}>Pause</button>
                <button className="rosera-btn-ghost" onClick={() => window.rosera.controlVisualWorkflow(report.executionId, 'cancel')}>Cancel</button>
              </>
            )}
            {report?.status === 'paused' && (
              <>
                <button className="rosera-btn-ghost" onClick={() => window.rosera.controlVisualWorkflow(report.executionId, 'step')}>Step</button>
                <button className="rosera-btn-primary" onClick={() => window.rosera.controlVisualWorkflow(report.executionId, 'resume')}>Resume</button>
              </>
            )}
            <button className="rosera-btn-ghost" onClick={onClose}>Close</button>
          </div>
        </div>

        {/* Navigation Views */}
        <div style={{ display: 'flex', gap: 4, padding: '6px 14px', borderBottom: '1px solid var(--border-hairline)', background: 'var(--bg-subtle)' }}>
          {(
            [
              ['canvas', 'Infinite Canvas'],
              ['templates', 'Templates'],
              ['library', 'Library & Versions'],
              ['triggers', 'Triggers & Webhooks'],
              ['dashboard', 'Dashboard & History'],
              ['code_ai', 'Codegen & AI Builder'],
            ] as Array<[BuilderView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setView(id)}
              style={{
                padding: '5px 11px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: view === id ? 600 : 500,
                background: view === id ? '#fff' : 'transparent',
                color: view === id ? 'var(--pink-600)' : 'var(--text-secondary)',
                border: view === id ? '1px solid var(--pink-200)' : '1px solid transparent',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {view === 'canvas' && (
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '230px 1fr 300px', overflow: 'hidden' }}>
            {/* Left Node Library */}
            <aside style={{ borderRight: '1px solid var(--border-hairline)', padding: 10, overflowY: 'auto', background: 'var(--bg-subtle)' }}>
              <input
                className="rosera-input"
                placeholder="Search 35+ nodes..."
                value={nodeSearch}
                onChange={(e) => setNodeSearch(e.target.value)}
                style={{ marginBottom: 8 }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {filteredManifests.map((m) => (
                  <button
                    key={m.type}
                    onClick={() => handleAddNode(m)}
                    style={{
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border-hairline)',
                      background: '#fff',
                      cursor: 'pointer',
                      fontSize: 11,
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{m.label}</div>
                    <div style={{ fontSize: 10, color: 'var(--pink-600)' }}>{m.category}</div>
                  </button>
                ))}
              </div>
            </aside>

            {/* Center Infinite Canvas */}
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                backgroundColor: '#fdf9fb',
                backgroundImage: 'radial-gradient(#e9d4df 1px, transparent 1px)',
                backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
                backgroundPosition: `${pan.x}px ${pan.y}px`,
                cursor: dragRef.current?.kind === 'pan' ? 'grabbing' : 'default',
              }}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                  setConnectingFrom(null);
                  dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                }
              }}
              onMouseMove={onCanvasMouseMove}
              onMouseUp={onCanvasMouseUp}
              onWheel={(e) => {
                const factor = e.deltaY < 0 ? 1.08 : 0.92;
                setZoom((z) => Math.max(0.35, Math.min(2, Number((z * factor).toFixed(2)))));
              }}
            >
              {/* Canvas Toolbar */}
              <div style={{ position: 'absolute', top: 10, left: 10, zIndex: 5, display: 'flex', gap: 6, background: '#fff', padding: 6, borderRadius: 10, border: '1px solid var(--border-hairline)' }}>
                <button className="rosera-btn-ghost" onClick={handleAutoLayout}>Auto Layout</button>
                <button className="rosera-btn-ghost" onClick={() => setSnapGrid(!snapGrid)}>Grid: {snapGrid ? 'ON' : 'OFF'}</button>
                <button
                  className="rosera-btn-ghost"
                  onClick={() => {
                    const nt: StickyNote = { id: `nt-${Date.now()}`, text: 'Note...', x: 100, y: 40, color: '#fff8c5' };
                    commitWf({ ...wf, notes: [...wf.notes, nt] });
                  }}
                >
                  + Sticky Note
                </button>
                <span style={{ fontSize: 11, alignSelf: 'center', color: 'var(--text-muted)' }}>{Math.round(zoom * 100)}%</span>
              </div>

              {/* Transformable World Layer */}
              <div style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0', position: 'relative', width: 4000, height: 3000 }}>
                {/* SVG Edges */}
                <svg style={{ position: 'absolute', inset: 0, width: 4000, height: 3000, pointerEvents: 'none' }}>
                  {wf.edges.map((edge) => {
                    const src = wf.nodes.find((n) => n.id === edge.sourceNodeId);
                    const dst = wf.nodes.find((n) => n.id === edge.targetNodeId);
                    if (!src || !dst) return null;
                    const x1 = src.x + 190;
                    const y1 = src.y + 36;
                    const x2 = dst.x;
                    const y2 = dst.y + 36;
                    const cx = Math.abs(x2 - x1) * 0.5;
                    const d = `M ${x1} ${y1} C ${x1 + cx} ${y1}, ${x2 - cx} ${y2}, ${x2} ${y2}`;
                    const isRunning = report?.nodeStates[src.id] === 'completed' && report?.nodeStates[dst.id] === 'running';
                    return (
                      <g key={edge.id} style={{ pointerEvents: 'auto', cursor: 'pointer' }} onClick={() => commitWf({ ...wf, edges: wf.edges.filter((x) => x.id !== edge.id) })}>
                        <path d={d} stroke={isRunning ? '#ff2e93' : '#d6a5be'} strokeWidth={isRunning ? 3 : 2} fill="none" />
                      </g>
                    );
                  })}
                </svg>

                {/* Sticky Notes */}
                {wf.notes.map((nt) => (
                  <div
                    key={nt.id}
                    style={{ position: 'absolute', left: nt.x, top: nt.y, width: 170, padding: 8, background: nt.color, borderRadius: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      dragRef.current = { kind: 'note', id: nt.id, startX: e.clientX, startY: e.clientY, origX: nt.x, origY: nt.y };
                    }}
                  >
                    <textarea
                      value={nt.text}
                      rows={2}
                      style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 11, resize: 'none' }}
                      onChange={(e) => setWf({ ...wf, notes: wf.notes.map((x) => (x.id === nt.id ? { ...x, text: e.target.value } : x)) })}
                    />
                  </div>
                ))}

                {/* Graph Nodes */}
                {wf.nodes.map((node) => {
                  const man = manifests.find((m) => m.type === node.type);
                  const st = report?.nodeStates[node.id] ?? 'pending';
                  const badge = STATE_BADGE_COLORS[st];
                  return (
                    <div
                      key={node.id}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(node.id);
                        dragRef.current = { kind: 'node', id: node.id, startX: e.clientX, startY: e.clientY, origX: node.x, origY: node.y };
                      }}
                      style={{
                        position: 'absolute',
                        left: node.x,
                        top: node.y,
                        width: 190,
                        borderRadius: 12,
                        background: '#fff',
                        border: selectedNodeId === node.id ? '2px solid var(--pink-500)' : '1px solid var(--border-hairline)',
                        boxShadow: '0 4px 14px rgba(24, 16, 28, 0.06)',
                        padding: 10,
                        userSelect: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--pink-600)' }}>{man?.category || node.type}</span>
                        <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 999, background: badge.bg, color: badge.fg }}>
                          {node.breakpoint ? '● ' : ''}{st}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>{node.label}</div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {(man?.inputs ?? []).map((p) => (
                            <button
                              key={p.name}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (connectingFrom && connectingFrom.nodeId !== node.id) {
                                  commitWf({
                                    ...wf,
                                    edges: [
                                      ...wf.edges,
                                      {
                                        id: `e-${Date.now().toString(36)}`,
                                        sourceNodeId: connectingFrom.nodeId,
                                        sourcePort: connectingFrom.port,
                                        targetNodeId: node.id,
                                        targetPort: p.name,
                                      },
                                    ],
                                  });
                                  setConnectingFrom(null);
                                }
                              }}
                              style={{ border: 'none', background: 'var(--bg-subtle)', borderRadius: 4, padding: '1px 5px', cursor: 'pointer', fontSize: 10 }}
                            >
                              ● {p.name}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
                          {(man?.outputs ?? []).map((p) => (
                            <button
                              key={p.name}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConnectingFrom({ nodeId: node.id, port: p.name });
                              }}
                              style={{
                                border: 'none',
                                background: connectingFrom?.nodeId === node.id && connectingFrom.port === p.name ? 'var(--pink-500)' : 'var(--pink-50)',
                                color: connectingFrom?.nodeId === node.id && connectingFrom.port === p.name ? '#fff' : 'var(--pink-600)',
                                borderRadius: 4,
                                padding: '1px 5px',
                                cursor: 'pointer',
                                fontSize: 10,
                              }}
                            >
                              {p.name} ●
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Minimap */}
              <div style={{ position: 'absolute', right: 12, bottom: 12, width: 130, height: 85, background: 'rgba(255,255,255,0.9)', border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 4 }}>
                <svg viewBox="0 0 1400 900" style={{ width: '100%', height: '100%' }}>
                  {wf.nodes.map((n) => (
                    <rect key={n.id} x={n.x} y={n.y} width={160} height={60} rx="12" fill={n.id === selectedNodeId ? '#ff2e93' : '#d6a5be'} />
                  ))}
                </svg>
              </div>
            </div>

            {/* Right Node Inspector */}
            <aside style={{ borderLeft: '1px solid var(--border-hairline)', padding: 12, overflowY: 'auto' }}>
              {selectedNode && selectedManifest ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{selectedManifest.label}</strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="rosera-btn-ghost" onClick={() => handleRun(selectedNode.id)}>Test Node</button>
                      <button
                        className="rosera-btn-ghost"
                        onClick={() => {
                          commitWf({
                            ...wf,
                            nodes: wf.nodes.filter((n) => n.id !== selectedNode.id),
                            edges: wf.edges.filter((e) => e.sourceNodeId !== selectedNode.id && e.targetNodeId !== selectedNode.id),
                          });
                          setSelectedNodeId(null);
                        }}
                      >
                        Del
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    ID: <code>{selectedNode.id}</code> · {selectedManifest.description}
                  </div>
                  <label style={{ fontSize: 11 }}>
                    Node Label
                    <input
                      className="rosera-input"
                      value={selectedNode.label}
                      onChange={(e) =>
                        setWf({
                          ...wf,
                          nodes: wf.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label: e.target.value } : n)),
                        })
                      }
                    />
                  </label>
                  {selectedManifest.configSchema.map((fld) => (
                    <label key={fld.key} style={{ fontSize: 11 }}>
                      {fld.label}
                      {fld.kind === 'textarea' || fld.kind === 'json' ? (
                        <textarea
                          className="rosera-input"
                          rows={3}
                          value={String(selectedNode.config[fld.key] ?? '')}
                          onChange={(e) =>
                            setWf({
                              ...wf,
                              nodes: wf.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, config: { ...n.config, [fld.key]: e.target.value } } : n
                              ),
                            })
                          }
                        />
                      ) : fld.kind === 'select' ? (
                        <select
                          className="rosera-input"
                          value={String(selectedNode.config[fld.key] ?? '')}
                          onChange={(e) =>
                            setWf({
                              ...wf,
                              nodes: wf.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, config: { ...n.config, [fld.key]: e.target.value } } : n
                              ),
                            })
                          }
                        >
                          {(fld.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      ) : fld.kind === 'boolean' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(selectedNode.config[fld.key])}
                          onChange={(e) =>
                            setWf({
                              ...wf,
                              nodes: wf.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, config: { ...n.config, [fld.key]: e.target.checked } } : n
                              ),
                            })
                          }
                        />
                      ) : (
                        <input
                          className="rosera-input"
                          placeholder={fld.placeholder}
                          value={String(selectedNode.config[fld.key] ?? '')}
                          onChange={(e) =>
                            setWf({
                              ...wf,
                              nodes: wf.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, config: { ...n.config, [fld.key]: e.target.value } } : n
                              ),
                            })
                          }
                        />
                      )}
                    </label>
                  ))}

                  <div style={{ display: 'flex', gap: 10, fontSize: 11 }}>
                    <label>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.breakpoint)}
                        onChange={(e) =>
                          setWf({
                            ...wf,
                            nodes: wf.nodes.map((n) => (n.id === selectedNode.id ? { ...n, breakpoint: e.target.checked } : n)),
                          })
                        }
                      />{' '}
                      Breakpoint
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.disabled)}
                        onChange={(e) =>
                          setWf({
                            ...wf,
                            nodes: wf.nodes.map((n) => (n.id === selectedNode.id ? { ...n, disabled: e.target.checked } : n)),
                          })
                        }
                      />{' '}
                      Disabled
                    </label>
                  </div>

                  {report?.nodeOutputs[selectedNode.id] !== undefined && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600 }}>Output ({report.nodeDurations[selectedNode.id] ?? 0}ms)</div>
                      <pre style={{ fontSize: 10, background: 'var(--bg-subtle)', padding: 8, borderRadius: 8, maxHeight: 160, overflow: 'auto' }}>
                        {JSON.stringify(report.nodeOutputs[selectedNode.id], null, 2)}
                      </pre>
                    </div>
                  )}
                  {report?.nodeErrors[selectedNode.id] && (
                    <div style={{ fontSize: 11, color: '#be123c' }}>{report.nodeErrors[selectedNode.id]}</div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Select a node on the canvas to configure inputs, breakpoints, and view outputs.
                  <div style={{ marginTop: 12 }}>
                    <strong>Workflow Variables</strong>
                    <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                      <input className="rosera-input" placeholder="key" value={newVarKey} onChange={(e) => setNewVarKey(e.target.value)} />
                      <input className="rosera-input" placeholder="value" value={newVarVal} onChange={(e) => setNewVarVal(e.target.value)} />
                      <button
                        className="rosera-btn-ghost"
                        onClick={() => {
                          if (!newVarKey.trim()) return;
                          setWf({ ...wf, variables: { ...wf.variables, [newVarKey.trim()]: newVarVal } });
                          setNewVarKey('');
                          setNewVarVal('');
                        }}
                      >
                        +
                      </button>
                    </div>
                    <pre style={{ fontSize: 11, marginTop: 6 }}>{JSON.stringify(wf.variables, null, 2)}</pre>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {view === 'templates' && (
          <div style={{ padding: 20, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {workflows.map((w) => (
              <div key={w.id} style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)' }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{w.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0 10px' }}>{w.description}</div>
                <button
                  className="rosera-btn-primary"
                  onClick={() => {
                    setWf({ ...w, id: `vwf-${Date.now().toString(36)}` });
                    setView('canvas');
                  }}
                >
                  Use Template
                </button>
              </div>
            ))}
          </div>
        )}

        {view === 'library' && (
          <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="rosera-btn-primary" onClick={() => { setWf(makeBlankWorkflow()); setView('canvas'); }}>
                + New Blank Workflow
              </button>
            </div>
            {workflows.map((w) => (
              <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <div>
                  <strong style={{ fontSize: 13 }}>{w.name}</strong> <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>v{w.version} · {w.nodes.length} nodes</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="rosera-btn-ghost" onClick={() => { setWf(w); setView('canvas'); }}>Open</button>
                  <button className="rosera-btn-ghost" onClick={async () => setWorkflows(await window.rosera.deleteVisualWorkflow(w.id))}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {view === 'triggers' && (
          <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)' }}>
              <strong>Local Webhook Endpoint</strong>
              <div style={{ fontSize: 12, fontFamily: 'monospace', marginTop: 6 }}>
                POST http://127.0.0.1:8765/webhook/{wf.id}
              </div>
              <button
                className="rosera-btn-ghost"
                style={{ marginTop: 8 }}
                onClick={async () => {
                  const hasHook = wf.triggers.some((t) => t.kind === 'webhook');
                  const nextTriggers = hasHook
                    ? wf.triggers.map((t) => (t.kind === 'webhook' ? { ...t, enabled: !t.enabled } : t))
                    : [...wf.triggers, { id: `tr-${Date.now()}`, kind: 'webhook' as const, enabled: true, config: {}, cooldownMs: 0 }];
                  const updated = { ...wf, triggers: nextTriggers };
                  setWf(updated);
                  await window.rosera.saveVisualWorkflow(updated);
                  setStatusMsg('Updated webhook trigger state.');
                }}
              >
                Toggle Webhook Trigger ({wf.triggers.some((t) => t.kind === 'webhook' && t.enabled) ? 'ENABLED' : 'DISABLED'})
              </button>
            </div>
            <h4 style={{ margin: 0, fontSize: 13 }}>Recent Webhook Calls ({webhookLogs.length})</h4>
            {webhookLogs.map((h) => (
              <div key={h.id} style={{ padding: 8, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12 }}>
                {h.method} {h.path} → {h.executionId} ({new Date(h.receivedAt).toLocaleString()})
              </div>
            ))}
          </div>
        )}

        {view === 'dashboard' && (
          <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 14, fontSize: 12, padding: 12, background: 'var(--bg-subtle)', borderRadius: 10 }}>
              <span>Saved Workflows: <strong>{workflows.length}</strong></span>
              <span>Executions: <strong>{reportsHistory.length}</strong></span>
              <span>Completed: <strong>{reportsHistory.filter((r) => r.status === 'completed').length}</strong></span>
              <span>Failed: <strong>{reportsHistory.filter((r) => r.status === 'failed').length}</strong></span>
            </div>
            {reportsHistory.map((r) => (
              <div key={r.executionId} style={{ padding: 10, background: 'var(--bg-subtle)', borderRadius: 10, fontSize: 12 }}>
                <strong>{r.workflowName}</strong> · {r.status.toUpperCase()} · {r.durationMs}ms · Trigger: {r.triggerKind} · {new Date(r.startedAt).toLocaleString()}
              </div>
            ))}
          </div>
        )}

        {view === 'code_ai' && (
          <div style={{ padding: 20, overflowY: 'auto', display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h4 style={{ margin: 0, fontSize: 13 }}>Natural-Language AI Workflow Generator (NVIDIA Nemotron)</h4>
              <textarea className="rosera-input" rows={5} value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} />
              <button
                className="rosera-btn-primary"
                disabled={aiLoading}
                onClick={async () => {
                  setAiLoading(true);
                  try {
                    const res = await window.rosera.generateVisualWorkflowFromAI(aiPrompt);
                    if (res.ok && res.workflow) {
                      setWf(res.workflow);
                      setView('canvas');
                      setStatusMsg(`Generated workflow "${res.workflow.name}" (${res.workflow.nodes.length} nodes).`);
                    } else {
                      setStatusMsg(res.error || 'Generation failed.');
                    }
                  } finally {
                    setAiLoading(false);
                  }
                }}
              >
                {aiLoading ? 'Generating Graph...' : 'Generate Workflow on Canvas'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ margin: 0, fontSize: 13 }}>Workflow Code Generation</h4>
                <select className="rosera-input" style={{ width: 180 }} value={codeLang} onChange={(e) => setCodeLang(e.target.value as VisualCodeLang)}>
                  <option value="rosera_ts">Rosera TypeScript</option>
                  <option value="rosera_js">Rosera JavaScript</option>
                  <option value="python">Python (Webhook)</option>
                  <option value="playwright_js">Playwright JS</option>
                  <option value="rosera_json">Rosera JSON (v2.0)</option>
                </select>
              </div>
              <pre style={{ margin: 0, padding: 12, borderRadius: 10, background: '#1e1b24', color: '#f8eef4', fontSize: 11, overflow: 'auto', maxHeight: 380 }}>
                {generateVisualWorkflowCode(wf, codeLang)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
