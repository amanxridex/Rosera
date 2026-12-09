export type ExtractionFieldType =
  | 'text'
  | 'raw_text'
  | 'inner_html'
  | 'outer_html'
  | 'attr'
  | 'href'
  | 'src'
  | 'video_src'
  | 'doc_url'
  | 'computed_css'
  | 'json'
  | 'table'
  | 'list';

export type TransformOp =
  | 'trim'
  | 'replace'
  | 'regex'
  | 'to_number'
  | 'currency_to_number'
  | 'parse_date'
  | 'absolute_url'
  | 'strip_html'
  | 'decode_entities'
  | 'normalise'
  | 'custom_js';

export interface TransformRule {
  id: string;
  op: TransformOp;
  arg1?: string;
  arg2?: string;
  enabled: boolean;
}

export interface ExtractionField {
  id: string;
  name: string;
  selector: string;
  fallbackSelectors: string[];
  type: ExtractionFieldType;
  attrName?: string;
  cssProp?: string;
  defaultValue?: string;
  dataType: 'string' | 'number' | 'boolean' | 'url' | 'json';
  transforms: TransformRule[];
}

export interface PaginationConfig {
  mode: 'none' | 'next_button' | 'load_more' | 'url_pattern' | 'infinite_scroll';
  selector?: string;
  urlPattern?: string;
  maxPages: number;
  maxRecords: number;
  delayMs: number;
  timeoutMs: number;
  deduplicateBy?: string;
}

export interface NestedLevelConfig {
  enabled: boolean;
  linkField: string;
  containerSelector: string;
  fields: ExtractionField[];
  domainRestriction?: string;
  maxDepth: number;
}

export interface ExtractionTemplate {
  schemaVersion: '1.0';
  id: string;
  name: string;
  description: string;
  domainPattern: string;
  folder: string;
  tags: string[];
  favorite: boolean;
  version: number;
  containerSelector: string;
  fields: ExtractionField[];
  pagination: PaginationConfig;
  nested?: NestedLevelConfig;
  waitSelector?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PageStructureReport {
  url: string;
  title: string;
  regions: string[];
  repeatingContainers: Array<{
    selector: string;
    count: number;
    sampleText: string;
    tag: string;
  }>;
  tables: Array<{
    selector: string;
    rows: number;
    cols: number;
    headers: string[];
  }>;
  forms: number;
  lists: number;
  jsonLdCount: number;
  ogTags: Record<string, string>;
  paginationHints: Array<{
    mode: PaginationConfig['mode'];
    selector: string;
    label: string;
  }>;
}

export interface VisualSelectionResult {
  ok: boolean;
  cancelled?: boolean;
  containerSelector?: string;
  itemSelector?: string;
  matchCount?: number;
  sampleFields?: ExtractionField[];
  error?: string;
}

export interface ExtractionQualityStats {
  totalRecords: number;
  completeRecords: number;
  incompleteRecords: number;
  duplicateRecords: number;
  failedPages: number;
}

export interface ExtractionJobProgress {
  jobId: string;
  templateName: string;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  pagesProcessed: number;
  recordsExtracted: number;
  successfulPages: number;
  failedPages: number;
  duplicateCount: number;
  currentUrl: string;
  elapsedMs: number;
  records: Array<Record<string, unknown>>;
  logs: string[];
}

export interface ExtractionRunRecord {
  id: string;
  templateId: string;
  templateName: string;
  url: string;
  ranAt: string;
  durationMs: number;
  recordCount: number;
  duplicateCount: number;
  records: Array<Record<string, unknown>>;
}

export type DatasetExportFormat =
  | 'json'
  | 'jsonl'
  | 'csv'
  | 'tsv'
  | 'xlsx'
  | 'markdown'
  | 'html'
  | 'sqlite'
  | 'xml';
