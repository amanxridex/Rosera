export type DataEngineKind = 'sqlite' | 'duckdb';

export type DataImportMode = 'append' | 'replace' | 'upsert';

export type DataExportFormat =
  | 'csv'
  | 'tsv'
  | 'json'
  | 'jsonl'
  | 'xlsx'
  | 'sqlite'
  | 'html'
  | 'markdown'
  | 'xml'
  | 'sql'
  | 'parquet'
  | 'duckdb';

export interface DataDatabaseRef {
  id: string;
  name: string;
  engine: DataEngineKind;
  filePath: string;
  createdAt: string;
}

export interface DataColumnDef {
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  defaultValue: string | null;
}

export interface DataTableSchema {
  name: string;
  type: 'table' | 'view';
  columns: DataColumnDef[];
  rowCount: number;
  indexes: string[];
  foreignKeys: Array<{ from: string; table: string; to: string }>;
}

export interface SqlExecutionResult {
  ok: boolean;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  changes: number;
  durationMs: number;
  engine: DataEngineKind;
  explainPlan?: string[];
  error?: string;
}

export interface SavedSqlQuery {
  id: string;
  name: string;
  databaseId: string;
  sql: string;
  updatedAt: string;
}

export interface LogicalRelationship {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  cardinality: 'one-to-one' | 'one-to-many' | 'many-to-many';
  enforced: boolean;
}

export interface ColumnProfile {
  column: string;
  kind: 'numeric' | 'text' | 'date' | 'boolean';
  totalCount: number;
  nullCount: number;
  uniqueCount: number;
  min?: number | string | null;
  max?: number | string | null;
  mean?: number | null;
  median?: number | null;
  std?: number | null;
  p25?: number | null;
  p75?: number | null;
  sum?: number | null;
  minLen?: number;
  maxLen?: number;
  topValues: Array<{ value: string; count: number }>;
}

export interface DataQualityIssue {
  column: string;
  kind:
    | 'nulls'
    | 'whitespace'
    | 'invalid_url'
    | 'invalid_date'
    | 'malformed_json'
    | 'outlier'
    | 'empty_column';
  count: number;
  sample: string;
  suggestion: string;
}

export interface DataQualityReport {
  table: string;
  rowCount: number;
  duplicateRows: number;
  issues: DataQualityIssue[];
}

export interface DataSyncSummary {
  inserted: number;
  updated: number;
  skipped: number;
  totalRows: number;
}

export interface DatasetSnapshotMeta {
  id: string;
  table: string;
  databaseId: string;
  label: string;
  rowCount: number;
  filePath: string;
  createdAt: string;
}

export interface DatasetSnapshotDiff {
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  addedSample: Array<Record<string, unknown>>;
  removedSample: Array<Record<string, unknown>>;
  modifiedSample: Array<{ key: string; before: Record<string, unknown>; after: Record<string, unknown> }>;
}

export type ChartKind = 'bar' | 'line' | 'area' | 'pie' | 'scatter' | 'histogram' | 'kpi';

export interface DashboardWidget {
  id: string;
  title: string;
  kind: ChartKind | 'table' | 'note';
  databaseId: string;
  sql: string;
  xColumn?: string;
  yColumn?: string;
  noteText?: string;
}

export interface DataDashboard {
  id: string;
  name: string;
  widgets: DashboardWidget[];
  autoRefreshOnPipeline: boolean;
}

export interface PipelineStage {
  id: string;
  name: string;
  kind: 'sql' | 'python' | 'dedupe' | 'export' | 'report';
  databaseId: string;
  config: Record<string, string>;
}

export interface DataPipeline {
  id: string;
  name: string;
  stages: PipelineStage[];
  lastRunAt?: string;
  lastStatus?: string;
}

export interface DataReportTemplate {
  id: string;
  name: string;
  databaseId: string;
  sql: string;
  markdownIntro: string;
  includeProfile: boolean;
  includeQuality: boolean;
}

export interface ScheduledDataTask {
  id: string;
  name: string;
  workspaceId: string;
  pipelineId: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus?: string;
}

export interface DataWorkspace {
  id: string;
  name: string;
  description: string;
  databases: DataDatabaseRef[];
  savedQueries: SavedSqlQuery[];
  relationships: LogicalRelationship[];
  pipelines: DataPipeline[];
  dashboards: DataDashboard[];
  reports: DataReportTemplate[];
  snapshots: DatasetSnapshotMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface DataEngineCapabilities {
  sqliteVersion: string;
  duckdbAvailable: boolean;
  pandasAvailable: boolean;
  pyarrowAvailable: boolean;
  matplotlibAvailable: boolean;
  scipyAvailable: boolean;
}
