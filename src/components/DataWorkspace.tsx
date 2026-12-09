import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ChartKind,
  ColumnProfile,
  DataEngineCapabilities,
  DataExportFormat,
  DataImportMode,
  DataQualityReport,
  DataTableSchema,
  DataWorkspace as DataWorkspaceModel,
  DatasetSnapshotDiff,
  ScheduledDataTask,
  SqlExecutionResult,
} from '../types';

type DataTab =
  | 'sql'
  | 'builder'
  | 'grid'
  | 'transforms'
  | 'relations'
  | 'profiling'
  | 'charts'
  | 'pipelines'
  | 'history'
  | 'io';

interface DataWorkspaceProps {
  open: boolean;
  onClose: () => void;
  onAskAgent?: (prompt: string) => void;
}

const TABS: Array<{ id: DataTab; label: string }> = [
  { id: 'sql', label: 'SQL Editor' },
  { id: 'builder', label: 'Visual Query' },
  { id: 'grid', label: 'Dataset Editor' },
  { id: 'transforms', label: 'Transform & Fuse' },
  { id: 'relations', label: 'Relationships' },
  { id: 'profiling', label: 'Profile & Quality' },
  { id: 'charts', label: 'Charts & Dashboards' },
  { id: 'pipelines', label: 'Pipelines & Reports' },
  { id: 'history', label: 'Time Machine' },
  { id: 'io', label: 'Import & Export' },
];

export const DataWorkspace: React.FC<DataWorkspaceProps> = ({ open, onClose, onAskAgent }) => {
  const [tab, setTab] = useState<DataTab>('sql');
  const [caps, setCaps] = useState<DataEngineCapabilities | null>(null);
  const [workspaces, setWorkspaces] = useState<DataWorkspaceModel[]>([]);
  const [wsId, setWsId] = useState('');
  const [dbId, setDbId] = useState('');
  const [tables, setTables] = useState<DataTableSchema[]>([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // SQL Editor
  const [sqlText, setSqlText] = useState("SELECT name, type FROM sqlite_master WHERE type IN ('table','view');");
  const [sqlResult, setSqlResult] = useState<SqlExecutionResult | null>(null);
  const [explainOn, setExplainOn] = useState(false);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);

  // Visual Query Builder
  const [qbTable, setQbTable] = useState('');
  const [qbCols, setQbCols] = useState('*');
  const [qbWhere, setQbWhere] = useState('');
  const [qbGroup, setQbGroup] = useState('');
  const [qbOrder, setQbOrder] = useState('');
  const [qbLimit, setQbLimit] = useState(100);

  // Paginated Grid
  const [gridRows, setGridRows] = useState<Array<Record<string, unknown>>>([]);
  const [gridCols, setGridCols] = useState<string[]>([]);
  const [gridTotal, setGridTotal] = useState(0);
  const [gridOffset, setGridOffset] = useState(0);
  const [gridSearch, setGridSearch] = useState('');
  const [gridSortCol, setGridSortCol] = useState('');
  const [gridSortDir, setGridSortDir] = useState<'ASC' | 'DESC'>('ASC');

  // Transforms & Fusion
  const [pyCode, setPyCode] = useState('# df is a pandas DataFrame\ndf = df.drop_duplicates()\n');
  const [pyTargetTable, setPyTargetTable] = useState('transformed_table');
  const [fuseRight, setFuseRight] = useState('');
  const [fuseMode, setFuseMode] = useState<'join' | 'append' | 'fuzzy'>('join');
  const [fuseLeftKey, setFuseLeftKey] = useState('id');
  const [fuseRightKey, setFuseRightKey] = useState('id');
  const [fuseTarget, setFuseTarget] = useState('fused_dataset');

  // Relationships
  const [relFromCol, setRelFromCol] = useState('id');
  const [relToTbl, setRelToTbl] = useState('');
  const [relToCol, setRelToCol] = useState('id');

  // Profiling & Quality
  const [profiles, setProfiles] = useState<ColumnProfile[]>([]);
  const [quality, setQuality] = useState<DataQualityReport | null>(null);

  // Charts
  const [chartKind, setChartKind] = useState<ChartKind>('bar');
  const [chartX, setChartX] = useState('');
  const [chartY, setChartY] = useState('');

  // Pipelines, Reports, Schedules
  const [pipeName, setPipeName] = useState('Daily Refresh');
  const [pipeSql, setPipeSql] = useState('');
  const [pipeLogs, setPipeLogs] = useState<string[]>([]);
  const [reportTitle, setReportTitle] = useState('Rosera Analytical Report');
  const [reportIntro, setReportIntro] = useState('Generated from local SQLite workspace.');
  const [schedules, setSchedules] = useState<ScheduledDataTask[]>([]);

  // History
  const [snapLabel, setSnapLabel] = useState('');
  const [snapA, setSnapA] = useState('');
  const [snapB, setSnapB] = useState('');
  const [snapKey, setSnapKey] = useState('');
  const [snapDiff, setSnapDiff] = useState<DatasetSnapshotDiff | null>(null);

  // Import/Export
  const [importTableName, setImportTableName] = useState('imported_table');
  const [importMode, setImportMode] = useState<DataImportMode>('replace');

  const currentWs = workspaces.find((w) => w.id === wsId) ?? workspaces[0];
  const currentDb = currentWs?.databases.find((d) => d.id === dbId) ?? currentWs?.databases[0];

  const refreshSchema = useCallback(async (dbPath?: string) => {
    if (!dbPath) return;
    const list = await window.rosera.inspectDatabase(dbPath);
    setTables(list);
    if (list.length > 0) {
      setSelectedTable((prev) => (list.some((t) => t.name === prev) ? prev : list[0].name));
      setQbTable((prev) => (list.some((t) => t.name === prev) ? prev : list[0].name));
    } else {
      setSelectedTable('');
    }
  }, []);

  const loadAll = useCallback(async () => {
    const [cap, list, sched] = await Promise.all([
      window.rosera.getDataCapabilities(),
      window.rosera.listDataWorkspaces(),
      window.rosera.listDataSchedules(),
    ]);
    setCaps(cap);
    setWorkspaces(list);
    setSchedules(sched);
    const ws = list.find((w) => w.id === wsId) ?? list[0];
    if (ws) {
      setWsId(ws.id);
      const db = ws.databases.find((d) => d.id === dbId) ?? ws.databases[0];
      if (db) {
        setDbId(db.id);
        await refreshSchema(db.filePath);
      }
    }
  }, [wsId, dbId, refreshSchema]);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);

  const loadGrid = useCallback(async () => {
    if (!currentDb || !selectedTable) return;
    const res = await window.rosera.queryTablePage(currentDb.filePath, selectedTable, {
      limit: 50,
      offset: gridOffset,
      sortCol: gridSortCol,
      sortDir: gridSortDir,
      search: gridSearch,
    });
    if (res.ok) {
      setGridCols(res.columns);
      setGridRows(res.rows);
      setGridTotal(res.total);
    }
  }, [currentDb, selectedTable, gridOffset, gridSortCol, gridSortDir, gridSearch]);

  useEffect(() => {
    if (open && tab === 'grid') void loadGrid();
  }, [open, tab, loadGrid]);

  const builtSql = useMemo(() => {
    if (!qbTable) return '';
    let q = `SELECT ${qbCols || '*'} FROM "${qbTable}"`;
    if (qbWhere.trim()) q += ` WHERE ${qbWhere.trim()}`;
    if (qbGroup.trim()) q += ` GROUP BY ${qbGroup.trim()}`;
    if (qbOrder.trim()) q += ` ORDER BY ${qbOrder.trim()}`;
    q += ` LIMIT ${qbLimit || 100};`;
    return q;
  }, [qbTable, qbCols, qbWhere, qbGroup, qbOrder, qbLimit]);

  if (!open) return null;

  const handleRunSql = async (sqlOverride?: string) => {
    if (!currentDb) return;
    const jid = `sql-${Date.now().toString(36)}`;
    setRunningJobId(jid);
    try {
      const res = await window.rosera.executeSql(currentDb.filePath, sqlOverride ?? sqlText, currentDb.engine, {
        explain: explainOn,
        jobId: jid,
      });
      setSqlResult(res);
      if (res.columns.length >= 2) {
        setChartX(res.columns[0]);
        setChartY(res.columns[1]);
      } else if (res.columns.length === 1) {
        setChartX(res.columns[0]);
        setChartY(res.columns[0]);
      }
      setStatusMsg(res.ok ? `Executed in ${res.durationMs}ms (${res.rowCount} rows)` : `Error: ${res.error}`);
      await refreshSchema(currentDb.filePath);
    } finally {
      setRunningJobId(null);
    }
  };

  const chartPoints = useMemo(() => {
    if (!sqlResult?.rows.length || !chartX || !chartY) return [];
    return sqlResult.rows.slice(0, 30).map((r) => ({
      label: String(r[chartX] ?? ''),
      value: Number(r[chartY]) || 0,
    }));
  }, [sqlResult, chartX, chartY]);

  return (
    <div className="rosera-modal-backdrop" onClick={onClose}>
      <div
        className="rosera-modal-card"
        style={{ width: '95vw', maxWidth: 1280, height: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', borderBottom: '1px solid var(--border-hairline)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>Local Data Workspace &amp; Analytics Engine</span>
            {caps && (
              <span style={{ fontSize: 11, color: 'var(--pink-600)', background: 'var(--pink-50)', padding: '2px 8px', borderRadius: 999 }}>
                SQLite {caps.sqliteVersion} · {caps.pandasAvailable ? 'Pandas' : 'Stdlib'} · {caps.duckdbAvailable ? 'DuckDB' : 'DuckDB (Not Installed)'}
              </span>
            )}
            {statusMsg && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{statusMsg}</span>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onAskAgent && currentDb && (
              <button
                className="rosera-btn-ghost"
                onClick={() =>
                  onAskAgent(
                    `Inspect local database workspace "${currentWs?.name}" (${tables.map((t) => `${t.name}(${t.columns.map((c) => c.name).join(',')})`).join('; ')}) and help me write an analytical SQL query.`
                  )
                }
              >
                Ask Rosera Agent
              </button>
            )}
            <button className="rosera-btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 4, padding: '8px 14px', borderBottom: '1px solid var(--border-hairline)', overflowX: 'auto', background: 'var(--bg-subtle)' }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: '6px 10px',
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
            </button>
          ))}
        </div>

        {/* Body with Sidebar Explorer + Active Workspace */}
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '250px 1fr', overflow: 'hidden' }}>
          {/* Left Database Explorer */}
          <aside style={{ borderRight: '1px solid var(--border-hairline)', padding: 12, overflowY: 'auto', background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <select className="rosera-input" value={wsId} onChange={(e) => setWsId(e.target.value)}>
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <button
                className="rosera-btn-ghost"
                title="New Data Workspace"
                onClick={async () => {
                  const ws = await window.rosera.createDataWorkspace(`Workspace ${workspaces.length + 1}`);
                  setWsId(ws.id);
                  await loadAll();
                }}
              >
                +
              </button>
            </div>

            {currentWs && (
              <select className="rosera-input" value={dbId} onChange={(e) => setDbId(e.target.value)}>
                {currentWs.databases.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.engine})</option>
                ))}
              </select>
            )}

            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginTop: 4 }}>
              TABLES &amp; VIEWS ({tables.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {tables.map((tb) => (
                <div
                  key={tb.name}
                  onClick={() => {
                    setSelectedTable(tb.name);
                    setQbTable(tb.name);
                    setSqlText(`SELECT * FROM "${tb.name}" LIMIT 100;`);
                  }}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    fontSize: 12,
                    cursor: 'pointer',
                    background: selectedTable === tb.name ? '#fff' : 'transparent',
                    border: selectedTable === tb.name ? '1px solid var(--pink-200)' : '1px solid transparent',
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{tb.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {tb.rowCount} rows · {tb.columns.length} cols
                  </div>
                </div>
              ))}
              {tables.length === 0 && (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>No tables yet. Import data or run CREATE TABLE.</span>
              )}
            </div>
          </aside>

          {/* Main Tab Content */}
          <div style={{ padding: 18, overflowY: 'auto' }}>
            {tab === 'sql' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button className="rosera-btn-primary" onClick={() => handleRunSql()} disabled={Boolean(runningJobId)}>
                    {runningJobId ? 'Running...' : 'Run SQL'}
                  </button>
                  {runningJobId && (
                    <button className="rosera-btn-ghost" onClick={() => window.rosera.cancelDataJob(runningJobId)}>
                      Cancel Query
                    </button>
                  )}
                  <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input type="checkbox" checked={explainOn} onChange={(e) => setExplainOn(e.target.checked)} />
                    EXPLAIN QUERY PLAN
                  </label>
                  <button
                    className="rosera-btn-ghost"
                    onClick={async () => {
                      if (!currentWs || !currentDb) return;
                      const updated = workspaces.map((w) =>
                        w.id === currentWs.id
                          ? {
                              ...w,
                              savedQueries: [
                                { id: `q-${Date.now()}`, name: `Query ${w.savedQueries.length + 1}`, databaseId: currentDb.id, sql: sqlText, updatedAt: new Date().toISOString() },
                                ...w.savedQueries,
                              ],
                            }
                          : w
                      );
                      setWorkspaces(await window.rosera.saveDataWorkspaces(updated));
                    }}
                  >
                    Save Query
                  </button>
                </div>

                <textarea
                  className="rosera-input"
                  rows={6}
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                  value={sqlText}
                  onChange={(e) => setSqlText(e.target.value)}
                />

                {sqlResult?.explainPlan && sqlResult.explainPlan.length > 0 && (
                  <div style={{ padding: 8, borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 11, fontFamily: 'monospace' }}>
                    <strong>Query Plan:</strong> {sqlResult.explainPlan.join(' → ')}
                  </div>
                )}

                {sqlResult && !sqlResult.ok && (
                  <div style={{ padding: 10, borderRadius: 8, background: '#fff1f2', color: '#be123c', fontSize: 12 }}>
                    {sqlResult.error}
                  </div>
                )}

                {sqlResult?.ok && (
                  <div style={{ overflow: 'auto', maxHeight: 340 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-subtle)', textAlign: 'left' }}>
                          {sqlResult.columns.map((c) => (
                            <th key={c} style={{ padding: 7, borderBottom: '1px solid var(--border-hairline)' }}>{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sqlResult.rows.map((r, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                            {sqlResult.columns.map((c) => (
                              <td key={c} style={{ padding: 6 }}>{String(r[c] ?? '')}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'builder' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 780 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 12 }}>
                    Table
                    <select className="rosera-input" value={qbTable} onChange={(e) => setQbTable(e.target.value)}>
                      {tables.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    SELECT Columns / Aggregations
                    <input className="rosera-input" value={qbCols} onChange={(e) => setQbCols(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    WHERE Condition
                    <input className="rosera-input" placeholder="price > 10" value={qbWhere} onChange={(e) => setQbWhere(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    GROUP BY
                    <input className="rosera-input" value={qbGroup} onChange={(e) => setQbGroup(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    ORDER BY
                    <input className="rosera-input" value={qbOrder} onChange={(e) => setQbOrder(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    LIMIT
                    <input type="number" className="rosera-input" value={qbLimit} onChange={(e) => setQbLimit(Number(e.target.value) || 100)} />
                  </label>
                </div>
                <pre style={{ padding: 10, borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 12 }}>{builtSql}</pre>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="rosera-btn-primary" onClick={() => { setSqlText(builtSql); setTab('sql'); handleRunSql(builtSql); }}>
                    Execute Built Query
                  </button>
                </div>
              </div>
            )}

            {tab === 'grid' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="rosera-input" style={{ maxWidth: 260 }} placeholder="Search table..." value={gridSearch} onChange={(e) => { setGridSearch(e.target.value); setGridOffset(0); }} />
                  <button className="rosera-btn-ghost" onClick={async () => { if (currentDb && selectedTable) { await window.rosera.mutateDataGrid(currentDb.filePath, selectedTable, { op: 'insert_row' }); loadGrid(); } }}>
                    + Row
                  </button>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Showing {gridOffset + 1}–{Math.min(gridOffset + 50, gridTotal)} of {gridTotal}
                  </span>
                  <button className="rosera-btn-ghost" disabled={gridOffset === 0} onClick={() => setGridOffset(Math.max(0, gridOffset - 50))}>Prev</button>
                  <button className="rosera-btn-ghost" disabled={gridOffset + 50 >= gridTotal} onClick={() => setGridOffset(gridOffset + 50)}>Next</button>
                </div>
                <div style={{ overflow: 'auto', maxHeight: 440 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-subtle)', textAlign: 'left' }}>
                        {gridCols.map((c) => (
                          <th key={c} style={{ padding: 7, cursor: 'pointer' }} onClick={() => { setGridSortCol(c); setGridSortDir(gridSortDir === 'ASC' ? 'DESC' : 'ASC'); }}>
                            {c} {gridSortCol === c ? (gridSortDir === 'ASC' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {gridRows.map((r) => (
                        <tr key={String(r._rowid_)} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                          {gridCols.map((c) => (
                            <td key={c} style={{ padding: 4 }}>
                              <input
                                style={{ border: 'none', background: 'transparent', width: '100%', fontSize: 12 }}
                                defaultValue={String(r[c] ?? '')}
                                onBlur={async (e) => {
                                  if (currentDb && selectedTable && e.target.value !== String(r[c] ?? '')) {
                                    await window.rosera.mutateDataGrid(currentDb.filePath, selectedTable, {
                                      op: 'update_cell',
                                      rowid: r._rowid_,
                                      column: c,
                                      value: e.target.value,
                                    });
                                  }
                                }}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'transforms' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Python Pandas Transformation ({selectedTable})</h4>
                  <textarea className="rosera-input" rows={8} style={{ fontFamily: 'monospace', fontSize: 12 }} value={pyCode} onChange={(e) => setPyCode(e.target.value)} />
                  <input className="rosera-input" placeholder="Save to target table" value={pyTargetTable} onChange={(e) => setPyTargetTable(e.target.value)} />
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!currentDb || !selectedTable) return;
                      const out = await window.rosera.runPythonTransform(currentDb.filePath, pyCode, {
                        table: selectedTable,
                        targetTable: pyTargetTable,
                      });
                      setStatusMsg(out.ok ? `Transformed ${out.rowCount} rows into ${pyTargetTable}` : `Error: ${out.error}`);
                      await refreshSchema(currentDb.filePath);
                    }}
                  >
                    Run Pandas Transform
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Multi-Source Data Fusion ({selectedTable} + Right)</h4>
                  <select className="rosera-input" value={fuseRight} onChange={(e) => setFuseRight(e.target.value)}>
                    <option value="">Select right table...</option>
                    {tables.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                  </select>
                  <select className="rosera-input" value={fuseMode} onChange={(e) => setFuseMode(e.target.value as 'join' | 'append' | 'fuzzy')}>
                    <option value="join">Exact Join</option>
                    <option value="fuzzy">Fuzzy Text Match Join</option>
                    <option value="append">Append / Union Datasets</option>
                  </select>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <input className="rosera-input" placeholder="Left key" value={fuseLeftKey} onChange={(e) => setFuseLeftKey(e.target.value)} />
                    <input className="rosera-input" placeholder="Right key" value={fuseRightKey} onChange={(e) => setFuseRightKey(e.target.value)} />
                  </div>
                  <input className="rosera-input" placeholder="Target fused table" value={fuseTarget} onChange={(e) => setFuseTarget(e.target.value)} />
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!currentDb || !selectedTable || !fuseRight) return;
                      const res = await window.rosera.fuseTables(currentDb.filePath, {
                        leftTable: selectedTable,
                        rightTable: fuseRight,
                        mode: fuseMode,
                        leftKey: fuseLeftKey,
                        rightKey: fuseRightKey,
                        targetTable: fuseTarget,
                      });
                      setStatusMsg(res.ok ? `Fused ${res.rowCount} rows into ${res.targetTable}` : `Fusion error: ${res.error}`);
                      await refreshSchema(currentDb.filePath);
                    }}
                  >
                    Fuse Datasets
                  </button>
                </div>
              </div>
            )}

            {tab === 'relations' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8 }}>
                  <input className="rosera-input" value={relFromCol} placeholder="From column" onChange={(e) => setRelFromCol(e.target.value)} />
                  <select className="rosera-input" value={relToTbl} onChange={(e) => setRelToTbl(e.target.value)}>
                    <option value="">Target table...</option>
                    {tables.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                  </select>
                  <input className="rosera-input" value={relToCol} placeholder="To column" onChange={(e) => setRelToCol(e.target.value)} />
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!currentWs || !selectedTable || !relToTbl) return;
                      const updated = workspaces.map((w) =>
                        w.id === currentWs.id
                          ? {
                              ...w,
                              relationships: [
                                ...w.relationships,
                                {
                                  id: `rel-${Date.now()}`,
                                  fromTable: selectedTable,
                                  fromColumn: relFromCol,
                                  toTable: relToTbl,
                                  toColumn: relToCol,
                                  cardinality: 'one-to-many' as const,
                                  enforced: false,
                                },
                              ],
                            }
                          : w
                      );
                      setWorkspaces(await window.rosera.saveDataWorkspaces(updated));
                    }}
                  >
                    Add Logical Relationship
                  </button>
                </div>
                {(currentWs?.relationships || []).map((rel) => (
                  <div key={rel.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 10, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12 }}>
                    <span>
                      <strong>{rel.fromTable}.{rel.fromColumn}</strong> → <strong>{rel.toTable}.{rel.toColumn}</strong> ({rel.cardinality})
                    </span>
                    <button
                      className="rosera-btn-ghost"
                      onClick={() => {
                        setSqlText(`SELECT a.*, b.* FROM "${rel.fromTable}" a LEFT JOIN "${rel.toTable}" b ON a."${rel.fromColumn}" = b."${rel.toColumn}" LIMIT 100;`);
                        setTab('sql');
                      }}
                    >
                      Generate JOIN SQL
                    </button>
                  </div>
                ))}
              </div>
            )}

            {tab === 'profiling' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!currentDb || !selectedTable) return;
                      const [p, q] = await Promise.all([
                        window.rosera.profileTable(currentDb.filePath, selectedTable),
                        window.rosera.scanTableQuality(currentDb.filePath, selectedTable),
                      ]);
                      setProfiles(p);
                      setQuality(q);
                    }}
                  >
                    Run Statistical Profile &amp; Quality Scan ({selectedTable})
                  </button>
                </div>
                {quality && (
                  <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12 }}>
                    <strong>Quality Intelligence:</strong> {quality.rowCount} rows · {quality.duplicateRows} duplicate rows · {quality.issues.length} column issues
                    {quality.issues.map((iss, i) => (
                      <div key={i} style={{ marginTop: 4 }}>
                        • <strong>{iss.column}</strong> [{iss.kind}]: {iss.count} affected — <em>{iss.suggestion}</em>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
                  {profiles.map((p) => (
                    <div key={p.column} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12 }}>
                      <div style={{ fontWeight: 600 }}>{p.column} <span style={{ color: 'var(--pink-600)' }}>({p.kind})</span></div>
                      <div>Total: {p.totalCount} · Nulls: {p.nullCount} · Unique: {p.uniqueCount}</div>
                      {p.kind === 'numeric' ? (
                        <div>Min: {p.min} · Max: {p.max} · Mean: {p.mean} · Median: {p.median}</div>
                      ) : (
                        <div>Length: {p.minLen}–{p.maxLen} chars</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'charts' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select className="rosera-input" style={{ width: 140 }} value={chartKind} onChange={(e) => setChartKind(e.target.value as ChartKind)}>
                    <option value="bar">Bar Chart</option>
                    <option value="line">Line Chart</option>
                    <option value="kpi">KPI Card</option>
                  </select>
                  <input className="rosera-input" style={{ width: 150 }} placeholder="X / Label column" value={chartX} onChange={(e) => setChartX(e.target.value)} />
                  <input className="rosera-input" style={{ width: 150 }} placeholder="Y / Value column" value={chartY} onChange={(e) => setChartY(e.target.value)} />
                </div>
                {chartPoints.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Run a SQL query in the SQL Editor to plot live results here.</div>
                ) : chartKind === 'kpi' ? (
                  <div style={{ padding: 24, borderRadius: 12, background: 'var(--bg-subtle)', fontSize: 28, fontWeight: 700, color: 'var(--pink-600)' }}>
                    {chartPoints[0].label}: {chartPoints[0].value}
                  </div>
                ) : (
                  <svg viewBox="0 0 720 260" style={{ width: '100%', maxWidth: 760, background: 'var(--bg-subtle)', borderRadius: 12 }}>
                    {(() => {
                      const maxVal = Math.max(1, ...chartPoints.map((p) => p.value));
                      const barW = Math.max(10, Math.floor(660 / chartPoints.length) - 6);
                      if (chartKind === 'line') {
                        const pts = chartPoints
                          .map((p, i) => `${30 + i * (660 / Math.max(1, chartPoints.length - 1))},${220 - (p.value / maxVal) * 180}`)
                          .join(' ');
                        return <polyline fill="none" stroke="#ff2e93" strokeWidth="2.5" points={pts} />;
                      }
                      return chartPoints.map((p, i) => {
                        const h = (p.value / maxVal) * 180;
                        const x = 30 + i * (barW + 6);
                        return (
                          <g key={i}>
                            <rect x={x} y={220 - h} width={barW} height={h} rx="4" fill="#ff2e93" />
                            <text x={x + barW / 2} y={240} fontSize="9" textAnchor="middle" fill="#666">
                              {p.label.slice(0, 8)}
                            </text>
                          </g>
                        );
                      });
                    })()}
                  </svg>
                )}
              </div>
            )}

            {tab === 'pipelines' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Pipelines &amp; Schedules</h4>
                  <input className="rosera-input" value={pipeName} onChange={(e) => setPipeName(e.target.value)} />
                  <textarea className="rosera-input" rows={4} placeholder="SQL stage..." value={pipeSql} onChange={(e) => setPipeSql(e.target.value)} />
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!currentWs || !currentDb) return;
                      const pid = `pipe-${Date.now().toString(36)}`;
                      const updated = workspaces.map((w) =>
                        w.id === currentWs.id
                          ? {
                              ...w,
                              pipelines: [
                                ...w.pipelines,
                                { id: pid, name: pipeName, stages: [{ id: 'st-1', name: 'SQL Step', kind: 'sql' as const, databaseId: currentDb.id, config: { sql: pipeSql || sqlText } }] },
                              ],
                            }
                          : w
                      );
                      setWorkspaces(await window.rosera.saveDataWorkspaces(updated));
                    }}
                  >
                    Save Pipeline
                  </button>
                  {(currentWs?.pipelines || []).map((p) => (
                    <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 8, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12 }}>
                      <span>{p.name} ({p.lastStatus || 'ready'})</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className="rosera-btn-ghost"
                          onClick={async () => {
                            const r = await window.rosera.runDataPipeline(currentWs!.id, p.id);
                            setPipeLogs(r.logs);
                            loadAll();
                          }}
                        >
                          Run
                        </button>
                        <button
                          className="rosera-btn-ghost"
                          onClick={async () => {
                            const list = await window.rosera.saveDataSchedule({
                              id: `sch-${Date.now()}`,
                              name: p.name,
                              workspaceId: currentWs!.id,
                              pipelineId: p.id,
                              intervalMinutes: 60,
                              enabled: true,
                            });
                            setSchedules(list);
                          }}
                        >
                          Schedule (60m)
                        </button>
                      </div>
                    </div>
                  ))}
                  {pipeLogs.length > 0 && (
                    <pre style={{ fontSize: 11, background: 'var(--bg-subtle)', padding: 8, borderRadius: 8 }}>{pipeLogs.join('\n')}</pre>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Active Schedules ({schedules.length}) — Rosera must remain running for scheduled tasks to execute.
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Automated Report Generator</h4>
                  <input className="rosera-input" value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} />
                  <textarea className="rosera-input" rows={3} value={reportIntro} onChange={(e) => setReportIntro(e.target.value)} />
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['html', 'markdown', 'pdf'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        className="rosera-btn-ghost"
                        onClick={async () => {
                          if (!currentDb) return;
                          const res = await window.rosera.generateDataReport(currentDb.filePath, reportTitle, reportIntro, sqlText, fmt);
                          setStatusMsg(res.ok ? `Generated ${fmt.toUpperCase()} report: ${res.filePath}` : `Report error: ${res.error}`);
                        }}
                      >
                        Export {fmt.toUpperCase()} Report
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'history' && currentWs && currentDb && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="rosera-input" placeholder="Snapshot label..." value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} />
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      if (!selectedTable) return;
                      await window.rosera.createDatasetSnapshot(currentWs.id, currentDb.id, selectedTable, snapLabel);
                      setSnapLabel('');
                      loadAll();
                    }}
                  >
                    Snapshot &quot;{selectedTable}&quot;
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 140px auto', gap: 8 }}>
                  <select className="rosera-input" value={snapA} onChange={(e) => setSnapA(e.target.value)}>
                    <option value="">Baseline Snapshot...</option>
                    {currentWs.snapshots.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.rowCount})</option>)}
                  </select>
                  <select className="rosera-input" value={snapB} onChange={(e) => setSnapB(e.target.value)}>
                    <option value="">Target Snapshot...</option>
                    {currentWs.snapshots.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.rowCount})</option>)}
                  </select>
                  <input className="rosera-input" placeholder="Key column" value={snapKey} onChange={(e) => setSnapKey(e.target.value)} />
                  <button
                    className="rosera-btn-ghost"
                    onClick={async () => setSnapDiff(await window.rosera.diffDatasetSnapshots(currentWs.id, snapA, snapB, snapKey))}
                  >
                    Compare
                  </button>
                </div>
                {snapDiff && (
                  <div style={{ padding: 10, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12 }}>
                    <strong>Time Machine Diff:</strong> +{snapDiff.addedCount} added · -{snapDiff.removedCount} removed · ~{snapDiff.modifiedCount} modified
                  </div>
                )}
                {currentWs.snapshots.map((s) => (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 8, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12 }}>
                    <span>{s.label} ({s.table} · {s.rowCount} rows)</span>
                    <button
                      className="rosera-btn-ghost"
                      onClick={async () => {
                        await window.rosera.restoreDatasetSnapshot(currentWs.id, s.id);
                        setStatusMsg(`Restored "${s.label}"`);
                        refreshSchema(currentDb.filePath);
                      }}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}

            {tab === 'io' && currentDb && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Universal Data Import</h4>
                  <input className="rosera-input" value={importTableName} onChange={(e) => setImportTableName(e.target.value)} placeholder="Destination table" />
                  <select className="rosera-input" value={importMode} onChange={(e) => setImportMode(e.target.value as DataImportMode)}>
                    <option value="replace">Replace Table</option>
                    <option value="append">Append Rows</option>
                    <option value="upsert">Upsert / Sync</option>
                  </select>
                  <button
                    className="rosera-btn-primary"
                    onClick={async () => {
                      const res = await window.rosera.importDataFile(currentDb.filePath, importTableName, importMode);
                      setStatusMsg(res.ok ? `Imported ${res.inserted} rows into ${res.table}` : `Import failed: ${res.error}`);
                      await refreshSchema(currentDb.filePath);
                    }}
                  >
                    Choose File (CSV/TSV/JSON/JSONL/XLSX/SQLite/HTML/XML)
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 13 }}>Universal Data Export ({selectedTable || 'SQL'})</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                    {(['csv', 'tsv', 'json', 'jsonl', 'xlsx', 'sqlite', 'html', 'markdown', 'xml', 'sql', 'parquet', 'duckdb'] as DataExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        className="rosera-btn-ghost"
                        onClick={async () => {
                          const res = await window.rosera.exportDataFile(
                            currentDb.filePath,
                            fmt,
                            selectedTable || 'query-result',
                            selectedTable ? { table: selectedTable } : { sql: sqlText }
                          );
                          setStatusMsg(res.ok ? `Exported to ${res.filePath}` : `Export: ${res.error}`);
                        }}
                      >
                        {fmt.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
