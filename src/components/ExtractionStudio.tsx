import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DatasetExportFormat,
  ExtractionField,
  ExtractionFieldType,
  ExtractionJobProgress,
  ExtractionQualityStats,
  ExtractionRunRecord,
  ExtractionTemplate,
  PageStructureReport,
  TransformOp,
  TransformRule,
} from '../types';
import {
  EXTRACTION_CODE_LANGS,
  generateExtractionCode,
  type ExtractionCodeLang,
} from '../utils/extraction-codegen';

type StudioTab =
  | 'selector'
  | 'builder'
  | 'preview'
  | 'pagination'
  | 'transforms'
  | 'batch'
  | 'templates'
  | 'explorer'
  | 'history'
  | 'export';

interface ExtractionStudioProps {
  open: boolean;
  activeTabId: string | null;
  activeUrl: string;
  onClose: () => void;
  onAskAgent?: (prompt: string) => void;
}

function makeEmptyTemplate(url: string): ExtractionTemplate {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    host = '';
  }
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.0',
    id: `tpl-${Date.now().toString(36)}`,
    name: host ? `${host} Dataset` : 'New Extraction Template',
    description: '',
    domainPattern: host,
    folder: 'General',
    tags: [],
    favorite: false,
    version: 1,
    containerSelector: 'article, .card, li, tr',
    fields: [
      {
        id: `fld-${Date.now().toString(36)}`,
        name: 'title',
        selector: 'h1, h2, h3, a',
        fallbackSelectors: [],
        type: 'text',
        dataType: 'string',
        transforms: [{ id: 'tr-1', op: 'trim', enabled: true }],
      },
    ],
    pagination: {
      mode: 'none',
      maxPages: 5,
      maxRecords: 500,
      delayMs: 500,
      timeoutMs: 12000,
    },
    createdAt: now,
    updatedAt: now,
  };
}

const TABS: Array<{ id: StudioTab; label: string }> = [
  { id: 'selector', label: 'Visual Selector' },
  { id: 'builder', label: 'Extraction Builder' },
  { id: 'preview', label: 'Dataset Preview' },
  { id: 'pagination', label: 'Pagination' },
  { id: 'transforms', label: 'Transformations' },
  { id: 'batch', label: 'Batch Jobs' },
  { id: 'templates', label: 'Template Library' },
  { id: 'explorer', label: 'Dataset Explorer' },
  { id: 'history', label: 'Execution History' },
  { id: 'export', label: 'Export & Code' },
];

const EXPORT_FORMATS: Array<{ id: DatasetExportFormat; label: string }> = [
  { id: 'json', label: 'JSON' },
  { id: 'jsonl', label: 'JSONL' },
  { id: 'csv', label: 'CSV' },
  { id: 'tsv', label: 'TSV' },
  { id: 'xlsx', label: 'Excel (.xlsx)' },
  { id: 'markdown', label: 'Markdown Table' },
  { id: 'html', label: 'HTML Table' },
  { id: 'sqlite', label: 'SQLite (.sqlite)' },
  { id: 'xml', label: 'XML' },
];

export const ExtractionStudio: React.FC<ExtractionStudioProps> = ({
  open,
  activeTabId,
  activeUrl,
  onClose,
  onAskAgent,
}) => {
  const [tab, setTab] = useState<StudioTab>('selector');
  const [template, setTemplate] = useState<ExtractionTemplate>(() => makeEmptyTemplate(activeUrl));
  const [structure, setStructure] = useState<PageStructureReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Preview & Dataset state
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [stats, setStats] = useState<ExtractionQualityStats | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Batch & Job state
  const [batchUrlsText, setBatchUrlsText] = useState('');
  const [concurrency, setConcurrency] = useState(2);
  const [jobProgress, setJobProgress] = useState<ExtractionJobProgress | null>(null);

  // Templates & History
  const [templates, setTemplates] = useState<ExtractionTemplate[]>([]);
  const [tplSearch, setTplSearch] = useState('');
  const [runs, setRuns] = useState<ExtractionRunRecord[]>([]);
  const [diffRunA, setDiffRunA] = useState('');
  const [diffRunB, setDiffRunB] = useState('');
  const [diffKey, setDiffKey] = useState('title');

  // Explorer state
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerRegex, setExplorerRegex] = useState(false);
  const [sortCol, setSortCol] = useState('');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());

  // Network-assisted extraction
  const [netJsonUrls, setNetJsonUrls] = useState<Array<{ id: string; url: string }>>([]);
  const [netJsonKeys, setNetJsonKeys] = useState<string[]>([]);

  // Export & Code
  const [codeLang, setCodeLang] = useState<ExtractionCodeLang>('playwright_ts');
  const [exportStatus, setExportStatus] = useState('');

  const refreshLibrary = useCallback(async () => {
    const [tpls, hist] = await Promise.all([
      window.rosera.listExtractionTemplates(),
      window.rosera.listExtractionRuns(),
    ]);
    setTemplates(tpls);
    setRuns(hist);
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshLibrary();
    const unsub = window.rosera.onExtractionJobProgress((prog) => {
      setJobProgress(prog);
      if (prog.records.length > 0) {
        setRecords(prog.records);
      }
      if (prog.status === 'completed' || prog.status === 'failed' || prog.status === 'cancelled') {
        refreshLibrary();
      }
    });
    return unsub;
  }, [open, refreshLibrary]);

  const handleAnalyze = async () => {
    if (!activeTabId) return;
    setAnalyzing(true);
    setStatusMsg('Analyzing DOM structure...');
    try {
      const rep = await window.rosera.analyzePageStructure(activeTabId);
      setStructure(rep);
      const net = await window.rosera.getNetworkLog(activeTabId);
      const jsonEntries = net
        .filter((e) => e.mimeType?.includes('json') || e.resourceType === 'XHR' || e.resourceType === 'Fetch')
        .slice(-15)
        .map((e) => ({ id: e.id, url: e.url }));
      setNetJsonUrls(jsonEntries);
      setStatusMsg(rep ? `Detected ${rep.repeatingContainers.length} repeating groups, ${rep.tables.length} tables.` : 'Analysis unavailable on internal page.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleVisualPick = async () => {
    if (!activeTabId) return;
    setPicking(true);
    setStatusMsg('Click an element on the webpage (Esc to cancel)...');
    try {
      const res = await window.rosera.runVisualSelector(activeTabId);
      if (res.cancelled) {
        setStatusMsg('Visual selection cancelled.');
      } else if (res.ok && res.containerSelector) {
        setTemplate((prev) => ({
          ...prev,
          containerSelector: res.containerSelector || prev.containerSelector,
          fields: res.sampleFields && res.sampleFields.length > 0 ? res.sampleFields : prev.fields,
          updatedAt: new Date().toISOString(),
        }));
        setStatusMsg(`Selected "${res.containerSelector}" (${res.matchCount ?? 0} matches).`);
      } else {
        setStatusMsg(res.error || 'Selection failed.');
      }
    } finally {
      setPicking(false);
    }
  };

  const handleInspectNetJson = async (requestId: string) => {
    if (!activeTabId) return;
    const body = await window.rosera.getResponseBody(activeTabId, requestId);
    if (!body?.body) return;
    try {
      const parsed = JSON.parse(body.body);
      const sampleObj = Array.isArray(parsed)
        ? parsed[0]
        : typeof parsed === 'object' && parsed !== null
        ? Object.values(parsed).find((v) => Array.isArray(v))?.[0] ?? parsed
        : null;
      if (sampleObj && typeof sampleObj === 'object') {
        setNetJsonKeys(Object.keys(sampleObj as Record<string, unknown>));
        setStatusMsg(`Extracted ${Object.keys(sampleObj as Record<string, unknown>).length} JSON field paths from network payload.`);
      }
    } catch {
      setStatusMsg('Selected response is not valid JSON.');
    }
  };

  const handlePreview = async () => {
    if (!activeTabId) return;
    setPreviewLoading(true);
    setStatusMsg('Running extraction preview...');
    try {
      const res = await window.rosera.previewExtraction(activeTabId, template);
      setRecords(res.records);
      setStats(res.stats);
      setStatusMsg(res.error ? `Error: ${res.error}` : `Previewed ${res.records.length} record(s).`);
      setTab('preview');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRunJob = async (useBatch: boolean) => {
    const batchUrls = useBatch
      ? batchUrlsText
          .split(/\r?\n|,/)
          .map((s) => s.trim())
          .filter((s) => /^https?:\/\//i.test(s))
      : undefined;
    setStatusMsg(useBatch ? `Starting batch extraction across ${batchUrls?.length ?? 0} URLs...` : 'Running live extraction job...');
    const prog = await window.rosera.runExtractionJob(template, {
      targetTabId: activeTabId,
      batchUrls,
      concurrency,
    });
    setJobProgress(prog);
    setRecords(prog.records);
    setStatusMsg(`Job ${prog.status}: ${prog.recordsExtracted} records from ${prog.pagesProcessed} page(s).`);
    refreshLibrary();
  };

  const handleSaveTemplate = async () => {
    const next: ExtractionTemplate = {
      ...template,
      version: (template.version || 1) + 1,
      updatedAt: new Date().toISOString(),
    };
    setTemplate(next);
    const list = await window.rosera.saveExtractionTemplate(next);
    setTemplates(list);
    setStatusMsg(`Saved template "${next.name}" (v${next.version}).`);
  };

  const handleExport = async (format: DatasetExportFormat) => {
    if (records.length === 0) {
      setExportStatus('No extracted records to export. Run Preview or a Job first.');
      return;
    }
    const res = await window.rosera.exportDataset(
      records,
      format,
      template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'rosera-dataset'
    );
    setExportStatus(res.ok ? `Exported ${records.length} records to ${res.filePath}` : `Export failed: ${res.error}`);
  };

  const columns = useMemo(() => {
    const set = new Set<string>();
    for (const r of records.slice(0, 50)) {
      Object.keys(r).forEach((k) => set.add(k));
    }
    return Array.from(set);
  }, [records]);

  const filteredRecords = useMemo(() => {
    let list = records.map((r, idx) => ({ r, idx }));
    if (explorerQuery.trim()) {
      list = list.filter(({ r }) => {
        const text = JSON.stringify(r);
        if (explorerRegex) {
          try {
            return new RegExp(explorerQuery, 'i').test(text);
          } catch {
            return true;
          }
        }
        return text.toLowerCase().includes(explorerQuery.toLowerCase());
      });
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = String(a.r[sortCol] ?? '');
        const bv = String(b.r[sortCol] ?? '');
        return sortAsc ? av.localeCompare(bv, undefined, { numeric: true }) : bv.localeCompare(av, undefined, { numeric: true });
      });
    }
    return list;
  }, [records, explorerQuery, explorerRegex, sortCol, sortAsc]);

  const runDiff = useMemo(() => {
    const a = runs.find((r) => r.id === diffRunA);
    const b = runs.find((r) => r.id === diffRunB);
    if (!a || !b) return null;
    const mapA = new Map(a.records.map((r) => [String(r[diffKey] ?? JSON.stringify(r)), r]));
    const mapB = new Map(b.records.map((r) => [String(r[diffKey] ?? JSON.stringify(r)), r]));
    const added: Array<Record<string, unknown>> = [];
    const removed: Array<Record<string, unknown>> = [];
    const modified: Array<{ key: string; before: Record<string, unknown>; after: Record<string, unknown> }> = [];
    mapB.forEach((val, k) => {
      if (!mapA.has(k)) added.push(val);
      else if (JSON.stringify(mapA.get(k)) !== JSON.stringify(val)) {
        modified.push({ key: k, before: mapA.get(k)!, after: val });
      }
    });
    mapA.forEach((val, k) => {
      if (!mapB.has(k)) removed.push(val);
    });
    return { added, removed, modified };
  }, [runs, diffRunA, diffRunB, diffKey]);

  if (!open) return null;

  const updateField = (id: string, patch: Partial<ExtractionField>) => {
    setTemplate((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  return (
    <div className="rosera-modal-backdrop" onClick={onClose}>
      <div
        className="rosera-modal-card"
        style={{ width: '94vw', maxWidth: 1220, height: '88vh', display: 'flex', flexDirection: 'column', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>
              Visual Data Extraction Studio
            </span>
            <span style={{ fontSize: 12, color: 'var(--pink-600)', background: 'var(--pink-50)', padding: '2px 8px', borderRadius: 999 }}>
              {template.name}
            </span>
            {statusMsg && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {statusMsg}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="rosera-btn-ghost" onClick={handlePreview} disabled={previewLoading || !activeTabId}>
              {previewLoading ? 'Previewing...' : 'Preview'}
            </button>
            <button className="rosera-btn-ghost" onClick={handleSaveTemplate}>
              Save Template
            </button>
            <button
              className="rosera-btn-ghost"
              disabled={records.length === 0}
              onClick={async () => {
                const tbl = template.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'extracted_data';
                const res = await window.rosera.addToDataWorkspace('Research', 'main', tbl, records, 'append');
                setStatusMsg(res.ok ? `Added ${res.inserted} row(s) to ${res.workspaceName}.${res.table}` : 'Failed to add');
              }}
            >
              Add to Data Workspace
            </button>
            <button className="rosera-btn-primary" onClick={() => handleRunJob(false)} disabled={!activeTabId}>
              Run Extraction
            </button>
            <button className="rosera-btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: '8px 16px',
            borderBottom: '1px solid var(--border-hairline)',
            overflowX: 'auto',
            background: 'var(--bg-subtle)',
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: '6px 11px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: tab === t.id ? 600 : 500,
                background: tab === t.id ? '#fff' : 'transparent',
                color: tab === t.id ? 'var(--pink-600)' : 'var(--text-secondary)',
                border: tab === t.id ? '1px solid var(--pink-200)' : '1px solid transparent',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {t.label}
              {t.id === 'explorer' && records.length > 0 ? ` (${records.length})` : ''}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {tab === 'selector' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="rosera-btn-primary" onClick={handleVisualPick} disabled={picking || !activeTabId}>
                    {picking ? 'Selecting on Page...' : 'Pick Element on Page'}
                  </button>
                  <button className="rosera-btn-ghost" onClick={handleAnalyze} disabled={analyzing || !activeTabId}>
                    {analyzing ? 'Analyzing...' : 'Analyze Page Structure'}
                  </button>
                  {onAskAgent && (
                    <button
                      className="rosera-btn-ghost"
                      onClick={() =>
                        onAskAgent(
                          `Analyze the active page (${activeUrl}) and suggest optimal CSS selectors for a repeating container and dataset fields.`
                        )
                      }
                    >
                      Ask Rosera Agent
                    </button>
                  )}
                </div>

                {structure && (
                  <>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Regions: {structure.regions.join(', ') || 'none'} | Forms: {structure.forms} | Lists: {structure.lists} | JSON-LD blocks: {structure.jsonLdCount}
                    </div>
                    <h4 style={{ margin: '6px 0 4px', fontSize: 13 }}>Detected Repeating Containers</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                      {structure.repeatingContainers.map((c, i) => (
                        <div
                          key={i}
                          style={{
                            padding: 10,
                            borderRadius: 10,
                            background: 'var(--bg-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--pink-600)' }}>
                              {c.selector} ({c.count} items)
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {c.sampleText}
                            </div>
                          </div>
                          <button
                            className="rosera-btn-ghost"
                            onClick={() => {
                              setTemplate((prev) => ({ ...prev, containerSelector: c.selector }));
                              setStatusMsg(`Set container to "${c.selector}"`);
                            }}
                          >
                            Use
                          </button>
                        </div>
                      ))}
                    </div>

                    {structure.tables.length > 0 && (
                      <>
                        <h4 style={{ margin: '8px 0 4px', fontSize: 13 }}>Detected Tables</h4>
                        {structure.tables.map((tb, i) => (
                          <div
                            key={i}
                            style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                          >
                            <div style={{ fontSize: 12 }}>
                              <code>{tb.selector}</code> ({tb.rows} rows x {tb.cols} cols) — {tb.headers.slice(0, 5).join(', ')}
                            </div>
                            <button
                              className="rosera-btn-ghost"
                              onClick={() => {
                                const cols: ExtractionField[] = tb.headers.map((h, idx) => ({
                                  id: `col-${idx}-${Date.now()}`,
                                  name: h || `col_${idx + 1}`,
                                  selector: `td:nth-child(${idx + 1}), th:nth-child(${idx + 1})`,
                                  fallbackSelectors: [],
                                  type: 'text',
                                  dataType: 'string',
                                  transforms: [{ id: `tr-${idx}`, op: 'trim', enabled: true }],
                                }));
                                setTemplate((prev) => ({
                                  ...prev,
                                  containerSelector: `${tb.selector} tbody tr`,
                                  fields: cols.length > 0 ? cols : prev.fields,
                                }));
                                setStatusMsg(`Loaded ${cols.length} table columns.`);
                              }}
                            >
                              Extract Table
                            </button>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Network-Assisted Extraction */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h4 style={{ margin: 0, fontSize: 13 }}>Network-Assisted JSON Mapping</h4>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Inspect XHR/Fetch JSON responses captured on the active tab and map JSON keys to columns.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                  {netJsonUrls.map((n) => (
                    <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 8, background: 'var(--bg-subtle)', borderRadius: 8 }}>
                      <span style={{ fontSize: 11, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 }}>
                        {n.url}
                      </span>
                      <button className="rosera-btn-ghost" onClick={() => handleInspectNetJson(n.id)}>
                        Inspect Keys
                      </button>
                    </div>
                  ))}
                  {netJsonUrls.length === 0 && (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Click &quot;Analyze Page Structure&quot; to list captured JSON endpoints.</span>
                  )}
                </div>
                {netJsonKeys.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {netJsonKeys.map((k) => (
                      <span key={k} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--pink-50)', color: 'var(--pink-600)' }}>
                        {k}
                      </span>
                    ))}
                  </div>
                )}
                {structure && structure.paginationHints.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <h4 style={{ margin: '0 0 6px', fontSize: 13 }}>Pagination Hints</h4>
                    {structure.paginationHints.map((h, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 8, background: 'var(--bg-subtle)', borderRadius: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 12 }}>
                          [{h.mode}] <code>{h.selector}</code> ({h.label})
                        </span>
                        <button
                          className="rosera-btn-ghost"
                          onClick={() => {
                            setTemplate((prev) => ({
                              ...prev,
                              pagination: { ...prev.pagination, mode: h.mode, selector: h.selector },
                            }));
                            setStatusMsg(`Configured ${h.mode} pagination.`);
                          }}
                        >
                          Apply
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'builder' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <label style={{ fontSize: 12 }}>
                  Template Name
                  <input
                    className="rosera-input"
                    value={template.name}
                    onChange={(e) => setTemplate({ ...template, name: e.target.value })}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Container Selector
                  <input
                    className="rosera-input"
                    value={template.containerSelector}
                    onChange={(e) => setTemplate({ ...template, containerSelector: e.target.value })}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Wait Selector (optional)
                  <input
                    className="rosera-input"
                    value={template.waitSelector || ''}
                    placeholder=".loaded-item"
                    onChange={(e) => setTemplate({ ...template, waitSelector: e.target.value })}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ margin: 0, fontSize: 13 }}>Columns / Fields ({template.fields.length})</h4>
                <button
                  className="rosera-btn-primary"
                  onClick={() =>
                    setTemplate((prev) => ({
                      ...prev,
                      fields: [
                        ...prev.fields,
                        {
                          id: `fld-${Date.now().toString(36)}`,
                          name: `field_${prev.fields.length + 1}`,
                          selector: '*',
                          fallbackSelectors: [],
                          type: 'text',
                          dataType: 'string',
                          transforms: [],
                        },
                      ],
                    }))
                  }
                >
                  + Add Column
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {template.fields.map((f, idx) => (
                  <div
                    key={f.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '140px 1fr 140px 120px 110px auto',
                      gap: 8,
                      alignItems: 'center',
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <input
                      className="rosera-input"
                      value={f.name}
                      placeholder="Column name"
                      onChange={(e) => updateField(f.id, { name: e.target.value })}
                    />
                    <input
                      className="rosera-input"
                      value={f.selector}
                      placeholder="CSS or //XPath selector"
                      onChange={(e) => updateField(f.id, { selector: e.target.value })}
                    />
                    <select
                      className="rosera-input"
                      value={f.type}
                      onChange={(e) => updateField(f.id, { type: e.target.value as ExtractionFieldType })}
                    >
                      <option value="text">Visible Text</option>
                      <option value="raw_text">Raw Text</option>
                      <option value="href">Link URL</option>
                      <option value="src">Image URL</option>
                      <option value="video_src">Video URL</option>
                      <option value="doc_url">Document URL</option>
                      <option value="attr">Attribute</option>
                      <option value="computed_css">Computed CSS</option>
                      <option value="inner_html">Inner HTML</option>
                      <option value="outer_html">Outer HTML</option>
                      <option value="json">Structured JSON</option>
                      <option value="table">Table Matrix</option>
                      <option value="list">List Items</option>
                    </select>
                    <input
                      className="rosera-input"
                      value={f.type === 'attr' ? f.attrName || '' : f.type === 'computed_css' ? f.cssProp || '' : f.defaultValue || ''}
                      placeholder={f.type === 'attr' ? 'attr name' : f.type === 'computed_css' ? 'css prop' : 'default val'}
                      onChange={(e) =>
                        updateField(
                          f.id,
                          f.type === 'attr'
                            ? { attrName: e.target.value }
                            : f.type === 'computed_css'
                            ? { cssProp: e.target.value }
                            : { defaultValue: e.target.value }
                        )
                      }
                    />
                    <input
                      className="rosera-input"
                      value={f.fallbackSelectors.join(', ')}
                      placeholder="Fallbacks"
                      onChange={(e) =>
                        updateField(f.id, {
                          fallbackSelectors: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        className="rosera-btn-ghost"
                        disabled={idx === 0}
                        onClick={() => {
                          const arr = [...template.fields];
                          [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                          setTemplate({ ...template, fields: arr });
                        }}
                      >
                        ↑
                      </button>
                      <button
                        className="rosera-btn-ghost"
                        onClick={() =>
                          setTemplate((prev) => ({
                            ...prev,
                            fields: prev.fields.filter((x) => x.id !== f.id),
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Multi-Level Nested Extraction */}
              <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(template.nested?.enabled)}
                    onChange={(e) =>
                      setTemplate((prev) => ({
                        ...prev,
                        nested: {
                          enabled: e.target.checked,
                          linkField: prev.nested?.linkField || prev.fields[0]?.name || 'url',
                          containerSelector: prev.nested?.containerSelector || 'body',
                          fields: prev.nested?.fields || [
                            {
                              id: 'nested-1',
                              name: 'detail_summary',
                              selector: 'p, main',
                              fallbackSelectors: [],
                              type: 'text',
                              dataType: 'string',
                              transforms: [{ id: 'ntr-1', op: 'trim', enabled: true }],
                            },
                          ],
                          domainRestriction: prev.nested?.domainRestriction || prev.domainPattern,
                          maxDepth: prev.nested?.maxDepth || 1,
                        },
                      }))
                    }
                  />
                  Enable Multi-Level Link-Following Extraction
                </label>
                {template.nested?.enabled && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 10 }}>
                    <input
                      className="rosera-input"
                      value={template.nested.linkField}
                      placeholder="Link column name"
                      onChange={(e) =>
                        setTemplate((prev) => ({
                          ...prev,
                          nested: { ...prev.nested!, linkField: e.target.value },
                        }))
                      }
                    />
                    <input
                      className="rosera-input"
                      value={template.nested.fields[0]?.selector || ''}
                      placeholder="Detail selector on child page"
                      onChange={(e) =>
                        setTemplate((prev) => ({
                          ...prev,
                          nested: {
                            ...prev.nested!,
                            fields: prev.nested!.fields.map((nf, i) => (i === 0 ? { ...nf, selector: e.target.value } : nf)),
                          },
                        }))
                      }
                    />
                    <input
                      className="rosera-input"
                      value={template.nested.domainRestriction || ''}
                      placeholder="Allowed domain (optional)"
                      onChange={(e) =>
                        setTemplate((prev) => ({
                          ...prev,
                          nested: { ...prev.nested!, domainRestriction: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'preview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {stats && (
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, padding: 10, background: 'var(--bg-subtle)', borderRadius: 10 }}>
                  <span>Total: <strong>{stats.totalRecords}</strong></span>
                  <span>Complete: <strong>{stats.completeRecords}</strong></span>
                  <span>Incomplete: <strong>{stats.incompleteRecords}</strong></span>
                  <span>Duplicates removed: <strong>{stats.duplicateRecords}</strong></span>
                </div>
              )}
              {records.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Click &quot;Preview&quot; in the header to test this template against the active webpage.
                </div>
              ) : (
                <div style={{ overflow: 'auto', maxHeight: 460 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-subtle)', textAlign: 'left' }}>
                        {columns.map((c) => (
                          <th key={c} style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-hairline)' }}>
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {records.slice(0, 100).map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                          {columns.map((c) => (
                            <td key={c} style={{ padding: '6px 10px', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {typeof r[c] === 'object' ? JSON.stringify(r[c]) : String(r[c] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'pagination' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, maxWidth: 760 }}>
              <label style={{ fontSize: 12 }}>
                Pagination Mode
                <select
                  className="rosera-input"
                  value={template.pagination.mode}
                  onChange={(e) =>
                    setTemplate({
                      ...template,
                      pagination: { ...template.pagination, mode: e.target.value as ExtractionTemplate['pagination']['mode'] },
                    })
                  }
                >
                  <option value="none">Single Page (None)</option>
                  <option value="next_button">Next Page Button</option>
                  <option value="load_more">Load More Button</option>
                  <option value="url_pattern">URL Pattern (&#123;&#123;page&#125;&#125;)</option>
                  <option value="infinite_scroll">Infinite Scroll</option>
                </select>
              </label>
              <label style={{ fontSize: 12 }}>
                Button Selector / URL Pattern
                <input
                  className="rosera-input"
                  value={template.pagination.mode === 'url_pattern' ? template.pagination.urlPattern || '' : template.pagination.selector || ''}
                  placeholder={template.pagination.mode === 'url_pattern' ? 'https://site.com/list?page={{page}}' : 'a.next, button.load-more'}
                  onChange={(e) =>
                    setTemplate({
                      ...template,
                      pagination:
                        template.pagination.mode === 'url_pattern'
                          ? { ...template.pagination, urlPattern: e.target.value }
                          : { ...template.pagination, selector: e.target.value },
                    })
                  }
                />
              </label>
              <label style={{ fontSize: 12 }}>
                Max Pages
                <input
                  type="number"
                  className="rosera-input"
                  value={template.pagination.maxPages}
                  onChange={(e) =>
                    setTemplate({ ...template, pagination: { ...template.pagination, maxPages: Number(e.target.value) || 1 } })
                  }
                />
              </label>
              <label style={{ fontSize: 12 }}>
                Max Records
                <input
                  type="number"
                  className="rosera-input"
                  value={template.pagination.maxRecords}
                  onChange={(e) =>
                    setTemplate({ ...template, pagination: { ...template.pagination, maxRecords: Number(e.target.value) || 100 } })
                  }
                />
              </label>
              <label style={{ fontSize: 12 }}>
                Delay Between Pages (ms)
                <input
                  type="number"
                  className="rosera-input"
                  value={template.pagination.delayMs}
                  onChange={(e) =>
                    setTemplate({ ...template, pagination: { ...template.pagination, delayMs: Number(e.target.value) || 0 } })
                  }
                />
              </label>
              <label style={{ fontSize: 12 }}>
                Deduplicate By Column (optional)
                <input
                  className="rosera-input"
                  value={template.pagination.deduplicateBy || ''}
                  placeholder="e.g. url or id"
                  onChange={(e) =>
                    setTemplate({ ...template, pagination: { ...template.pagination, deduplicateBy: e.target.value } })
                  }
                />
              </label>
            </div>
          )}

          {tab === 'transforms' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {template.fields.map((f) => (
                <div key={f.id} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong style={{ fontSize: 13 }}>{f.name}</strong>
                    <button
                      className="rosera-btn-ghost"
                      onClick={() => {
                        const rule: TransformRule = { id: `tr-${Date.now().toString(36)}`, op: 'trim', enabled: true };
                        updateField(f.id, { transforms: [...f.transforms, rule] });
                      }}
                    >
                      + Add Rule
                    </button>
                  </div>
                  {f.transforms.map((tr) => (
                    <div key={tr.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <input
                        type="checkbox"
                        checked={tr.enabled}
                        onChange={(e) =>
                          updateField(f.id, {
                            transforms: f.transforms.map((x) => (x.id === tr.id ? { ...x, enabled: e.target.checked } : x)),
                          })
                        }
                      />
                      <select
                        className="rosera-input"
                        style={{ width: 180 }}
                        value={tr.op}
                        onChange={(e) =>
                          updateField(f.id, {
                            transforms: f.transforms.map((x) => (x.id === tr.id ? { ...x, op: e.target.value as TransformOp } : x)),
                          })
                        }
                      >
                        <option value="trim">Trim Whitespace</option>
                        <option value="normalise">Normalise Spaces</option>
                        <option value="replace">Find &amp; Replace</option>
                        <option value="regex">Regex Extract</option>
                        <option value="to_number">To Number</option>
                        <option value="currency_to_number">Currency to Number</option>
                        <option value="parse_date">Parse Date (ISO)</option>
                        <option value="absolute_url">Absolute URL</option>
                        <option value="strip_html">Strip HTML Tags</option>
                        <option value="decode_entities">Decode HTML Entities</option>
                        <option value="custom_js">Custom JS (v =&gt; ...)</option>
                      </select>
                      <input
                        className="rosera-input"
                        placeholder="arg1 / pattern / expr"
                        value={tr.arg1 || ''}
                        onChange={(e) =>
                          updateField(f.id, {
                            transforms: f.transforms.map((x) => (x.id === tr.id ? { ...x, arg1: e.target.value } : x)),
                          })
                        }
                      />
                      <input
                        className="rosera-input"
                        placeholder="arg2 / replacement"
                        value={tr.arg2 || ''}
                        onChange={(e) =>
                          updateField(f.id, {
                            transforms: f.transforms.map((x) => (x.id === tr.id ? { ...x, arg2: e.target.value } : x)),
                          })
                        }
                      />
                      <button
                        className="rosera-btn-ghost"
                        onClick={() =>
                          updateField(f.id, { transforms: f.transforms.filter((x) => x.id !== tr.id) })
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {tab === 'batch' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ fontSize: 12 }}>
                  Batch URLs (one per line)
                  <textarea
                    className="rosera-input"
                    rows={10}
                    value={batchUrlsText}
                    placeholder={'https://example.com/page1\nhttps://example.com/page2'}
                    onChange={(e) => setBatchUrlsText(e.target.value)}
                  />
                </label>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <label style={{ fontSize: 12 }}>
                    Concurrency: {concurrency}
                    <input
                      type="range"
                      min={1}
                      max={6}
                      value={concurrency}
                      onChange={(e) => setConcurrency(Number(e.target.value))}
                    />
                  </label>
                  <button className="rosera-btn-primary" onClick={() => handleRunJob(true)}>
                    Start Batch Job
                  </button>
                  {jobProgress?.status === 'running' && (
                    <>
                      <button className="rosera-btn-ghost" onClick={() => window.rosera.pauseExtractionJob(jobProgress.jobId, true)}>
                        Pause
                      </button>
                      <button className="rosera-btn-ghost" onClick={() => window.rosera.cancelExtractionJob(jobProgress.jobId)}>
                        Cancel
                      </button>
                    </>
                  )}
                  {jobProgress?.status === 'paused' && (
                    <button className="rosera-btn-ghost" onClick={() => window.rosera.pauseExtractionJob(jobProgress.jobId, false)}>
                      Resume
                    </button>
                  )}
                </div>
              </div>

              <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: 13 }}>Extraction Job Dashboard</h4>
                {jobProgress ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                    <div>Status: <strong>{jobProgress.status.toUpperCase()}</strong></div>
                    <div>Pages: {jobProgress.pagesProcessed} (OK: {jobProgress.successfulPages}, Failed: {jobProgress.failedPages})</div>
                    <div>Records Extracted: <strong>{jobProgress.recordsExtracted}</strong> | Duplicates Skipped: {jobProgress.duplicateCount}</div>
                    <div>Elapsed: {(jobProgress.elapsedMs / 1000).toFixed(2)}s</div>
                    <div style={{ maxHeight: 180, overflowY: 'auto', fontFamily: 'monospace', fontSize: 11, background: '#fff', padding: 8, borderRadius: 8 }}>
                      {jobProgress.logs.map((l, i) => (
                        <div key={i}>{l}</div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No active extraction job yet.</span>
                )}
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="rosera-input"
                  placeholder="Search saved templates..."
                  value={tplSearch}
                  onChange={(e) => setTplSearch(e.target.value)}
                />
                <button
                  className="rosera-btn-ghost"
                  onClick={() => {
                    setTemplate(makeEmptyTemplate(activeUrl));
                    setTab('builder');
                  }}
                >
                  + New Template
                </button>
              </div>
              {templates
                .filter((t) => !tplSearch || t.name.toLowerCase().includes(tplSearch.toLowerCase()))
                .map((t) => (
                  <div
                    key={t.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {t.name} <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>v{t.version} · {t.fields.length} fields</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {t.containerSelector}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="rosera-btn-ghost"
                        onClick={() => {
                          setTemplate(t);
                          setTab('builder');
                        }}
                      >
                        Load
                      </button>
                      <button
                        className="rosera-btn-ghost"
                        onClick={async () => {
                          const list = await window.rosera.deleteExtractionTemplate(t.id);
                          setTemplates(list);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              {templates.length === 0 && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No saved extraction templates yet.</span>
              )}
            </div>
          )}

          {tab === 'explorer' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="rosera-input"
                  placeholder="Search records..."
                  value={explorerQuery}
                  onChange={(e) => setExplorerQuery(e.target.value)}
                />
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                  <input type="checkbox" checked={explorerRegex} onChange={(e) => setExplorerRegex(e.target.checked)} />
                  Regex
                </label>
                {selectedRows.size > 0 && (
                  <button
                    className="rosera-btn-ghost"
                    onClick={() => {
                      setRecords((prev) => prev.filter((_, idx) => !selectedRows.has(idx)));
                      setSelectedRows(new Set());
                    }}
                  >
                    Delete Selected ({selectedRows.size})
                  </button>
                )}
              </div>
              <div style={{ overflow: 'auto', maxHeight: 450 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-subtle)', textAlign: 'left' }}>
                      <th style={{ padding: 8 }}>#</th>
                      {columns.map((c) => (
                        <th
                          key={c}
                          style={{ padding: 8, cursor: 'pointer' }}
                          onClick={() => {
                            if (sortCol === c) setSortAsc(!sortAsc);
                            else {
                              setSortCol(c);
                              setSortAsc(true);
                            }
                          }}
                        >
                          {c} {sortCol === c ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.slice(0, 250).map(({ r, idx }) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                        <td style={{ padding: 6 }}>
                          <input
                            type="checkbox"
                            checked={selectedRows.has(idx)}
                            onChange={(e) => {
                              const next = new Set(selectedRows);
                              if (e.target.checked) next.add(idx);
                              else next.delete(idx);
                              setSelectedRows(next);
                            }}
                          />
                        </td>
                        {columns.map((c) => {
                          const v = r[c];
                          const str = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
                          return (
                            <td key={c} style={{ padding: 6, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <input
                                style={{ border: 'none', background: 'transparent', width: '100%', fontSize: 12 }}
                                value={str}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setRecords((prev) =>
                                    prev.map((row, rowI) => (rowI === idx ? { ...row, [c]: nextVal } : row))
                                  );
                                }}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'history' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 180px', gap: 8 }}>
                <select className="rosera-input" value={diffRunA} onChange={(e) => setDiffRunA(e.target.value)}>
                  <option value="">Baseline Run A...</option>
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.templateName} ({r.recordCount} recs) — {new Date(r.ranAt).toLocaleString()}
                    </option>
                  ))}
                </select>
                <select className="rosera-input" value={diffRunB} onChange={(e) => setDiffRunB(e.target.value)}>
                  <option value="">Compare Run B...</option>
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.templateName} ({r.recordCount} recs) — {new Date(r.ranAt).toLocaleString()}
                    </option>
                  ))}
                </select>
                <input className="rosera-input" value={diffKey} placeholder="Key field" onChange={(e) => setDiffKey(e.target.value)} />
              </div>

              {runDiff && (
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12 }}>
                  <strong>Run Change Detection:</strong> +{runDiff.added.length} added · -{runDiff.removed.length} removed · ~{runDiff.modified.length} modified
                </div>
              )}

              {runs.map((r) => (
                <div
                  key={r.id}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, background: 'var(--bg-subtle)', borderRadius: 10 }}
                >
                  <div style={{ fontSize: 12 }}>
                    <strong>{r.templateName}</strong> · {r.recordCount} records · {r.durationMs}ms · {new Date(r.ranAt).toLocaleString()}
                  </div>
                  <button
                    className="rosera-btn-ghost"
                    onClick={() => {
                      setRecords(r.records);
                      setTab('explorer');
                    }}
                  >
                    Open Dataset
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'export' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h4 style={{ margin: 0, fontSize: 13 }}>Export Dataset ({records.length} records)</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {EXPORT_FORMATS.map((f) => (
                    <button key={f.id} className="rosera-btn-ghost" onClick={() => handleExport(f.id)}>
                      Export {f.label}
                    </button>
                  ))}
                </div>
                {exportStatus && <div style={{ fontSize: 12, color: 'var(--pink-600)' }}>{exportStatus}</div>}
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Note: Parquet export requires external native libraries (e.g. pyarrow) not bundled in Rosera; use JSONL, CSV, XLSX, or SQLite for native zero-dependency export.
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Extraction Code Generation</h4>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      className="rosera-input"
                      value={codeLang}
                      onChange={(e) => setCodeLang(e.target.value as ExtractionCodeLang)}
                    >
                      {EXTRACTION_CODE_LANGS.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                    <button
                      className="rosera-btn-ghost"
                      onClick={() => {
                        navigator.clipboard.writeText(generateExtractionCode(template, activeUrl, codeLang));
                        setExportStatus('Copied generated script to clipboard.');
                      }}
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 12,
                    borderRadius: 10,
                    background: '#1e1b24',
                    color: '#f8eef4',
                    fontSize: 11,
                    overflow: 'auto',
                    maxHeight: 380,
                  }}
                >
                  {generateExtractionCode(template, activeUrl, codeLang)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
