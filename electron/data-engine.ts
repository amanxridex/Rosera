import { app, BrowserWindow } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ColumnProfile,
  DataDatabaseRef,
  DataEngineCapabilities,
  DataEngineKind,
  DataExportFormat,
  DataImportMode,
  DataQualityReport,
  DataSyncSummary,
  DataTableSchema,
  DataWorkspace,
  DatasetSnapshotDiff,
  ScheduledDataTask,
  SqlExecutionResult,
} from './data-types';

function workspacesDir(): string {
  const dir = path.join(app.getPath('userData'), 'data-workspaces');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function workspacesIndexPath(): string {
  return path.join(app.getPath('userData'), 'rosera-data-workspaces.json');
}

function schedulesFilePath(): string {
  return path.join(app.getPath('userData'), 'rosera-data-schedules.json');
}

function resolveWorkerScript(): string {
  const candidates = [
    path.join(__dirname, 'data_worker.py'),
    path.join(__dirname, '..', 'electron', 'data_worker.py'),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('electron/data_worker.py not found');
  return found;
}

const activeProcesses = new Map<string, ChildProcess>();

export function runDataWorker<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
  jobId?: string
): Promise<T> {
  const scriptPath = resolveWorkerScript();
  return new Promise((resolve, reject) => {
    const py = spawn('python', [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'] });
    if (jobId) activeProcesses.set(jobId, py);
    let stdout = '';
    let stderr = '';
    py.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    py.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    py.on('error', (err) => {
      if (jobId) activeProcesses.delete(jobId);
      reject(err);
    });
    py.on('close', (code, signal) => {
      if (jobId) activeProcesses.delete(jobId);
      if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        resolve({ ok: false, error: 'Query/operation cancelled by user' } as T);
        return;
      }
      try {
        resolve(JSON.parse(stdout) as T);
      } catch {
        reject(new Error(stderr || `Worker exited (${code}): ${stdout.slice(0, 200)}`));
      }
    });
    py.stdin.write(JSON.stringify(payload));
    py.stdin.end();
  });
}

export function cancelDataJob(jobId: string): boolean {
  const proc = activeProcesses.get(jobId);
  if (!proc) return false;
  proc.kill('SIGTERM');
  activeProcesses.delete(jobId);
  return true;
}

export function createDefaultDataWorkspace(): DataWorkspace {
  const now = new Date().toISOString();
  const id = 'dws-research';
  const dbPath = path.join(workspacesDir(), id, 'main.sqlite');
  return {
    id,
    name: 'Research',
    description: 'Default local SQLite & analytics workspace',
    databases: [
      {
        id: 'db-main',
        name: 'main',
        engine: 'sqlite',
        filePath: dbPath,
        createdAt: now,
      },
    ],
    savedQueries: [
      {
        id: 'q-sample',
        name: 'Show Tables',
        databaseId: 'db-main',
        sql: "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') ORDER BY name;",
        updatedAt: now,
      },
    ],
    relationships: [],
    pipelines: [],
    dashboards: [],
    reports: [],
    snapshots: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function loadDataWorkspaces(): DataWorkspace[] {
  try {
    const raw = fs.readFileSync(workspacesIndexPath(), 'utf-8');
    const parsed = JSON.parse(raw) as DataWorkspace[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // first run
  }
  const def = [createDefaultDataWorkspace()];
  saveDataWorkspaces(def);
  return def;
}

export function saveDataWorkspaces(list: DataWorkspace[]): void {
  fs.writeFileSync(workspacesIndexPath(), JSON.stringify(list, null, 2), 'utf-8');
}

export function createDataWorkspace(name: string, description = ''): DataWorkspace {
  const list = loadDataWorkspaces();
  const id = `dws-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const ws: DataWorkspace = {
    id,
    name: name || 'Workspace',
    description,
    databases: [
      {
        id: `db-${Date.now().toString(36)}`,
        name: 'main',
        engine: 'sqlite',
        filePath: path.join(workspacesDir(), id, 'main.sqlite'),
        createdAt: now,
      },
    ],
    savedQueries: [],
    relationships: [],
    pipelines: [],
    dashboards: [],
    reports: [],
    snapshots: [],
    createdAt: now,
    updatedAt: now,
  };
  list.push(ws);
  saveDataWorkspaces(list);
  return ws;
}

export function addDatabaseToWorkspace(
  wsId: string,
  name: string,
  engine: DataEngineKind = 'sqlite'
): DataDatabaseRef | null {
  const list = loadDataWorkspaces();
  const ws = list.find((w) => w.id === wsId);
  if (!ws) return null;
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'db';
  const ext = engine === 'duckdb' ? 'duckdb' : 'sqlite';
  const db: DataDatabaseRef = {
    id: `db-${Date.now().toString(36)}`,
    name: safeName,
    engine,
    filePath: path.join(workspacesDir(), ws.id, `${safeName}.${ext}`),
    createdAt: new Date().toISOString(),
  };
  ws.databases.push(db);
  ws.updatedAt = new Date().toISOString();
  saveDataWorkspaces(list);
  return db;
}

export function resolveDb(wsIdOrName: string, dbIdOrName?: string): { ws: DataWorkspace; db: DataDatabaseRef } {
  const list = loadDataWorkspaces();
  const ws =
    list.find((w) => w.id === wsIdOrName || w.name.toLowerCase() === wsIdOrName.toLowerCase()) ??
    list[0];
  const db =
    (dbIdOrName
      ? ws.databases.find((d) => d.id === dbIdOrName || d.name.toLowerCase() === dbIdOrName.toLowerCase())
      : undefined) ?? ws.databases[0];
  return { ws, db };
}

export async function getDataCapabilities(): Promise<DataEngineCapabilities> {
  return runDataWorker<DataEngineCapabilities>({ cmd: 'capabilities' });
}

export async function inspectDatabase(dbPath: string): Promise<DataTableSchema[]> {
  const res = await runDataWorker<{ ok: boolean; tables?: DataTableSchema[] }>({
    cmd: 'inspect_db',
    dbPath,
  });
  return res.tables ?? [];
}

export async function executeSql(
  dbPath: string,
  sql: string,
  engine: DataEngineKind = 'sqlite',
  options?: { params?: unknown[]; explain?: boolean; maxRows?: number; jobId?: string }
): Promise<SqlExecutionResult> {
  return runDataWorker<SqlExecutionResult>(
    {
      cmd: 'execute_sql',
      dbPath,
      sql,
      engine,
      params: options?.params ?? [],
      explain: Boolean(options?.explain),
      maxRows: options?.maxRows ?? 2000,
    },
    options?.jobId
  );
}

export async function queryTablePage(
  dbPath: string,
  table: string,
  opts: { limit?: number; offset?: number; sortCol?: string; sortDir?: string; search?: string }
): Promise<{ ok: boolean; columns: string[]; rows: Array<Record<string, unknown>>; total: number }> {
  return runDataWorker({
    cmd: 'query_page',
    dbPath,
    table,
    ...opts,
  });
}

export async function mutateGrid(
  dbPath: string,
  table: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  return runDataWorker({ cmd: 'mutate_grid', dbPath, table, ...payload });
}

export async function importToDatabase(
  dbPath: string,
  table: string,
  mode: DataImportMode,
  opts: { records?: Array<Record<string, unknown>>; filePath?: string; format?: string; uniqueKey?: string }
): Promise<DataSyncSummary & { ok: boolean; table: string; error?: string }> {
  return runDataWorker({
    cmd: 'import_data',
    dbPath,
    table,
    mode,
    records: opts.records,
    filePath: opts.filePath,
    format: opts.format,
    uniqueKey: opts.uniqueKey,
  });
}

export async function addToDataWorkspace(
  workspaceIdOrName: string,
  dbIdOrName: string,
  tableName: string,
  records: Array<Record<string, unknown>>,
  mode: DataImportMode = 'append',
  uniqueKey?: string
): Promise<DataSyncSummary & { ok: boolean; table: string; workspaceName: string }> {
  const { ws, db } = resolveDb(workspaceIdOrName || 'Research', dbIdOrName);
  const res = await importToDatabase(db.filePath, tableName || 'captured_data', mode, {
    records,
    uniqueKey,
  });
  return { ...res, workspaceName: ws.name };
}

export async function exportFromDatabase(
  dbPath: string,
  format: DataExportFormat,
  outPath: string,
  opts: { table?: string; sql?: string }
): Promise<{ ok: boolean; rowCount?: number; error?: string }> {
  return runDataWorker({
    cmd: 'export_data',
    dbPath,
    format,
    outPath,
    table: opts.table,
    sql: opts.sql,
  });
}

export async function profileTable(dbPath: string, table: string): Promise<ColumnProfile[]> {
  const res = await runDataWorker<{ ok: boolean; profiles?: ColumnProfile[] }>({
    cmd: 'profile_table',
    dbPath,
    table,
  });
  return res.profiles ?? [];
}

export async function scanTableQuality(dbPath: string, table: string): Promise<DataQualityReport | null> {
  const res = await runDataWorker<{ ok: boolean; report?: DataQualityReport }>({
    cmd: 'quality_scan',
    dbPath,
    table,
  });
  return res.report ?? null;
}

export async function fuseTables(
  dbPath: string,
  opts: {
    leftTable: string;
    rightTable: string;
    mode: 'join' | 'append' | 'fuzzy';
    joinType?: 'inner' | 'left' | 'right' | 'outer';
    leftKey?: string;
    rightKey?: string;
    threshold?: number;
    targetTable: string;
  }
): Promise<{ ok: boolean; targetTable?: string; rowCount?: number; error?: string }> {
  return runDataWorker({ cmd: 'fuse_datasets', dbPath, ...opts });
}

export async function runPythonTransform(
  dbPath: string,
  code: string,
  opts: { table?: string; sql?: string; targetTable?: string }
): Promise<{ ok: boolean; rowCount?: number; columns?: string[]; rows?: Array<Record<string, unknown>>; error?: string }> {
  return runDataWorker({ cmd: 'python_transform', dbPath, code, ...opts });
}

export async function createDatasetSnapshot(
  wsId: string,
  dbId: string,
  table: string,
  label: string
): Promise<{ ok: boolean; snapshotId?: string }> {
  const list = loadDataWorkspaces();
  const ws = list.find((w) => w.id === wsId);
  const db = ws?.databases.find((d) => d.id === dbId);
  if (!ws || !db) return { ok: false };
  const snapId = `snap-${Date.now().toString(36)}`;
  const snapPath = path.join(workspacesDir(), ws.id, 'snapshots', `${snapId}.json`);
  const res = await runDataWorker<{ ok: boolean; rowCount?: number }>({
    cmd: 'snapshot',
    op: 'create',
    dbPath: db.filePath,
    table,
    snapPath,
  });
  if (res.ok) {
    ws.snapshots.unshift({
      id: snapId,
      table,
      databaseId: dbId,
      label: label || `${table} @ ${new Date().toLocaleTimeString()}`,
      rowCount: res.rowCount ?? 0,
      filePath: snapPath,
      createdAt: new Date().toISOString(),
    });
    saveDataWorkspaces(list);
  }
  return { ok: res.ok, snapshotId: snapId };
}

export async function diffDatasetSnapshots(
  wsId: string,
  snapIdA: string,
  snapIdB: string,
  keyCol?: string
): Promise<DatasetSnapshotDiff | null> {
  const ws = loadDataWorkspaces().find((w) => w.id === wsId);
  const a = ws?.snapshots.find((s) => s.id === snapIdA);
  const b = ws?.snapshots.find((s) => s.id === snapIdB);
  if (!a || !b) return null;
  const res = await runDataWorker<{ ok: boolean; diff?: DatasetSnapshotDiff }>({
    cmd: 'snapshot',
    op: 'diff',
    snapPathA: a.filePath,
    snapPathB: b.filePath,
    keyCol: keyCol || '',
  });
  return res.diff ?? null;
}

export async function restoreDatasetSnapshot(wsId: string, snapId: string): Promise<boolean> {
  const ws = loadDataWorkspaces().find((w) => w.id === wsId);
  const snap = ws?.snapshots.find((s) => s.id === snapId);
  const db = ws?.databases.find((d) => d.id === snap?.databaseId);
  if (!snap || !db) return false;
  const res = await runDataWorker<{ ok: boolean }>({
    cmd: 'snapshot',
    op: 'restore',
    dbPath: db.filePath,
    table: snap.table,
    snapPath: snap.filePath,
  });
  return Boolean(res.ok);
}

export async function runDataPipeline(
  wsId: string,
  pipelineId: string
): Promise<{ ok: boolean; logs: string[] }> {
  const list = loadDataWorkspaces();
  const ws = list.find((w) => w.id === wsId);
  const pipe = ws?.pipelines.find((p) => p.id === pipelineId);
  if (!ws || !pipe) return { ok: false, logs: ['Pipeline not found'] };

  const logs: string[] = [];
  for (const st of pipe.stages) {
    const db = ws.databases.find((d) => d.id === st.databaseId) ?? ws.databases[0];
    if (st.kind === 'sql') {
      const r = await executeSql(db.filePath, st.config.sql || '', db.engine);
      logs.push(`[SQL: ${st.name}] ${r.ok ? `${r.rowCount} rows (${r.durationMs}ms)` : r.error}`);
      if (!r.ok) {
        pipe.lastRunAt = new Date().toISOString();
        pipe.lastStatus = 'failed';
        saveDataWorkspaces(list);
        return { ok: false, logs };
      }
    } else if (st.kind === 'python') {
      const r = await runPythonTransform(db.filePath, st.config.code || '', {
        table: st.config.table,
        targetTable: st.config.targetTable,
      });
      logs.push(`[Python: ${st.name}] ${r.ok ? `${r.rowCount} rows` : r.error}`);
    } else if (st.kind === 'export' && st.config.outPath) {
      const r = await exportFromDatabase(
        db.filePath,
        (st.config.format as DataExportFormat) || 'csv',
        st.config.outPath,
        { table: st.config.table, sql: st.config.sql }
      );
      logs.push(`[Export: ${st.name}] ${r.ok ? `Exported to ${st.config.outPath}` : r.error}`);
    }
  }
  pipe.lastRunAt = new Date().toISOString();
  pipe.lastStatus = 'completed';
  saveDataWorkspaces(list);
  return { ok: true, logs };
}

export async function generateReportFile(
  dbPath: string,
  title: string,
  markdownIntro: string,
  sql: string,
  format: 'html' | 'markdown' | 'pdf',
  outPath: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await executeSql(dbPath, sql, 'sqlite', { maxRows: 500 });
  if (!res.ok) return { ok: false, error: res.error };

  if (format === 'markdown') {
    const header = `| ${res.columns.join(' | ')} |`;
    const sep = `| ${res.columns.map(() => '---').join(' | ')} |`;
    const body = res.rows
      .map((r) => `| ${res.columns.map((c) => String(r[c] ?? '').replace(/\n/g, ' ')).join(' | ')} |`)
      .join('\n');
    fs.writeFileSync(outPath, `# ${title}\n\n${markdownIntro}\n\n${header}\n${sep}\n${body}\n`, 'utf-8');
    return { ok: true };
  }

  const th = res.columns.map((c) => `<th>${c}</th>`).join('');
  const trs = res.rows
    .map((r) => `<tr>${res.columns.map((c) => `<td>${String(r[c] ?? '')}</td>`).join('')}</tr>`)
    .join('');
  const htmlDoc = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>body{font-family:system-ui,sans-serif;padding:32px;color:#1b1822}h1{color:#d61f77}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}th,td{border:1px solid #e5dce2;padding:6px 8px;text-align:left}th{background:#fdf2f7}</style>
  </head><body><h1>${title}</h1><p>${markdownIntro}</p><p>Rows: ${res.rowCount} · Query Time: ${res.durationMs}ms</p>
  <table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></body></html>`;

  if (format === 'html') {
    fs.writeFileSync(outPath, htmlDoc, 'utf-8');
    return { ok: true };
  }

  const win = new BrowserWindow({ show: false });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlDoc)}`);
    const pdf = await win.webContents.printToPDF({ printBackground: true });
    fs.writeFileSync(outPath, pdf);
    return { ok: true };
  } finally {
    win.destroy();
  }
}

// ---------- Scheduled Data Operations (runs while Rosera is open) ----------
const scheduleTimers = new Map<string, NodeJS.Timeout>();

export function loadDataSchedules(): ScheduledDataTask[] {
  try {
    const raw = fs.readFileSync(schedulesFilePath(), 'utf-8');
    const parsed = JSON.parse(raw) as ScheduledDataTask[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDataSchedule(task: ScheduledDataTask): ScheduledDataTask[] {
  const list = loadDataSchedules().filter((t) => t.id !== task.id);
  const next = [task, ...list];
  fs.writeFileSync(schedulesFilePath(), JSON.stringify(next, null, 2), 'utf-8');
  syncDataScheduler();
  return next;
}

export function deleteDataSchedule(id: string): ScheduledDataTask[] {
  const next = loadDataSchedules().filter((t) => t.id !== id);
  fs.writeFileSync(schedulesFilePath(), JSON.stringify(next, null, 2), 'utf-8');
  syncDataScheduler();
  return next;
}

export function syncDataScheduler(): void {
  for (const t of scheduleTimers.values()) clearInterval(t);
  scheduleTimers.clear();
  for (const task of loadDataSchedules()) {
    if (!task.enabled || task.intervalMinutes < 1) continue;
    const ms = Math.max(60_000, task.intervalMinutes * 60_000);
    const timer = setInterval(async () => {
      const res = await runDataPipeline(task.workspaceId, task.pipelineId);
      const list = loadDataSchedules();
      const target = list.find((x) => x.id === task.id);
      if (target) {
        target.lastRunAt = new Date().toISOString();
        target.lastStatus = res.ok ? 'completed' : 'failed';
        fs.writeFileSync(schedulesFilePath(), JSON.stringify(list, null, 2), 'utf-8');
      }
    }, ms);
    scheduleTimers.set(task.id, timer);
  }
}
