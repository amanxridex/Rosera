import type { NodeManifest, PortType, VisualWorkflowDefinition } from './visual-workflow-types';

const registry = new Map<string, NodeManifest>();

export function registerNodeManifest(manifest: NodeManifest): void {
  registry.set(manifest.type, manifest);
}

export function getNodeManifest(type: string): NodeManifest | undefined {
  return registry.get(type);
}

export function listNodeManifests(): NodeManifest[] {
  return Array.from(registry.values());
}

export function arePortsCompatible(outType: PortType, inType: PortType): boolean {
  if (outType === 'any' || inType === 'any' || outType === inType) return true;
  if (outType === 'records' && (inType === 'array' || inType === 'object')) return true;
  if (outType === 'array' && inType === 'records') return true;
  return false;
}

const CORE_MANIFESTS: NodeManifest[] = [
  // Triggers
  {
    type: 'trigger_manual',
    label: 'Manual Trigger',
    category: 'Triggers',
    description: 'Starts the workflow manually or via Script Studio / MCP.',
    version: '1.0.0',
    inputs: [],
    outputs: [{ name: 'out', type: 'trigger' }],
    configSchema: [],
    defaults: {},
  },
  {
    type: 'trigger_webhook',
    label: 'Local Webhook',
    category: 'Triggers',
    description: 'Starts when 127.0.0.1:8765/webhook/<workflowId> receives GET/POST.',
    version: '1.0.0',
    inputs: [],
    outputs: [{ name: 'payload', type: 'object' }],
    configSchema: [{ key: 'path', label: 'Webhook Path', kind: 'text', placeholder: '/hook' }],
    defaults: { path: '/hook' },
  },
  {
    type: 'trigger_interval',
    label: 'Interval Schedule',
    category: 'Triggers',
    description: 'Runs periodically while Rosera remains running.',
    version: '1.0.0',
    inputs: [],
    outputs: [{ name: 'out', type: 'trigger' }],
    configSchema: [{ key: 'intervalMinutes', label: 'Interval (minutes)', kind: 'number' }],
    defaults: { intervalMinutes: 60 },
  },

  // Browser Automation
  {
    type: 'browser_open_tab',
    label: 'Open Browser Tab',
    category: 'Browser',
    description: 'Opens a new browser tab and optionally navigates to a URL.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'tabId', type: 'tab' }],
    configSchema: [
      { key: 'url', label: 'URL', kind: 'text', placeholder: 'https://example.com' },
      { key: 'containerId', label: 'Container ID (optional)', kind: 'text' },
    ],
    defaults: { url: 'https://example.com', containerId: '' },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_navigate',
    label: 'Navigate to URL',
    category: 'Browser',
    description: 'Navigates the target tab to a URL.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'url', type: 'string' }],
    configSchema: [{ key: 'url', label: 'URL', kind: 'text', required: true }],
    defaults: { url: 'https://example.com' },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_click',
    label: 'Click Element',
    category: 'Browser',
    description: 'Clicks an element matching CSS selector or @ref.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'result', type: 'string' }],
    configSchema: [{ key: 'selector', label: 'Selector / @ref', kind: 'text', required: true }],
    defaults: { selector: 'button' },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_fill',
    label: 'Fill Input',
    category: 'Browser',
    description: 'Fills an input element with text or expression.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'result', type: 'string' }],
    configSchema: [
      { key: 'selector', label: 'Selector / @ref', kind: 'text', required: true },
      { key: 'value', label: 'Value', kind: 'text' },
    ],
    defaults: { selector: 'input', value: '' },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_wait',
    label: 'Wait for Selector',
    category: 'Browser',
    description: 'Waits for an element selector to appear in DOM.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'found', type: 'boolean' }],
    configSchema: [
      { key: 'selector', label: 'Selector', kind: 'text', required: true },
      { key: 'timeoutSec', label: 'Timeout (sec)', kind: 'number' },
    ],
    defaults: { selector: 'body', timeoutSec: 8 },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_extract_text',
    label: 'Extract Page Text',
    category: 'Browser',
    description: 'Extracts visible text from selector or entire document.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'text', type: 'string' }],
    configSchema: [{ key: 'selector', label: 'CSS Selector (optional)', kind: 'text' }],
    defaults: { selector: 'body' },
    exportableToPlaywright: true,
  },
  {
    type: 'browser_screenshot',
    label: 'Capture Screenshot',
    category: 'Browser',
    description: 'Captures PNG screenshot (base64 data URL) of active tab.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'image', type: 'string' }],
    configSchema: [],
    defaults: {},
    exportableToPlaywright: true,
  },
  {
    type: 'browser_pdf',
    label: 'Generate Page PDF',
    category: 'Browser',
    description: 'Prints active tab to PDF and returns byte count / base64.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'pdf', type: 'object' }],
    configSchema: [{ key: 'outPath', label: 'Save Path (optional)', kind: 'text' }],
    defaults: { outPath: '' },
    exportableToPlaywright: true,
  },

  // Network & API
  {
    type: 'api_http_request',
    label: 'HTTP Request',
    category: 'Network & API',
    description: 'Executes an HTTP request via API Replay Engine.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [
      { name: 'response', type: 'object' },
      { name: 'body', type: 'any' },
    ],
    configSchema: [
      { key: 'method', label: 'Method', kind: 'select', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
      { key: 'url', label: 'URL', kind: 'text', required: true },
      { key: 'headersJson', label: 'Headers (JSON)', kind: 'json' },
      { key: 'body', label: 'Body', kind: 'textarea' },
      { key: 'containerId', label: 'Container Session ID', kind: 'text' },
    ],
    defaults: { method: 'GET', url: 'https://httpbin.org/get', headersJson: '{}', body: '', containerId: '' },
  },
  {
    type: 'api_assert',
    label: 'API Assertion',
    category: 'Network & API',
    description: 'Validates expected status code or body substring.',
    version: '1.0.0',
    inputs: [{ name: 'response', type: 'object' }],
    outputs: [{ name: 'passed', type: 'boolean' }],
    configSchema: [
      { key: 'expectedStatus', label: 'Expected Status', kind: 'number' },
      { key: 'containsText', label: 'Body Contains', kind: 'text' },
    ],
    defaults: { expectedStatus: 200, containsText: '' },
  },

  // Data Extraction
  {
    type: 'extract_selector',
    label: 'CSS Selector Extraction',
    category: 'Data Extraction',
    description: 'Extracts matching elements or repeating records via CSS selector.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [{ key: 'selector', label: 'CSS Selector', kind: 'text', required: true }],
    defaults: { selector: 'a, h2' },
    exportableToPlaywright: true,
  },
  {
    type: 'extract_links',
    label: 'Extract Links',
    category: 'Data Extraction',
    description: 'Extracts all hyperlinks and anchor text from active page.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [],
    defaults: {},
  },
  {
    type: 'extract_template',
    label: 'Run Extraction Template',
    category: 'Data Extraction',
    description: 'Executes a saved Visual Data Extraction template.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [
      { key: 'templateId', label: 'Template ID or Name', kind: 'text', required: true },
      { key: 'maxPages', label: 'Max Pages', kind: 'number' },
    ],
    defaults: { templateId: '', maxPages: 3 },
  },
  {
    type: 'extract_python_deep',
    label: 'Python Deep Extraction',
    category: 'Data Extraction',
    description: 'Runs python_extractor.py deep structured HTML analysis on active page.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'data', type: 'object' }],
    configSchema: [],
    defaults: {},
  },

  // Database & Analytics
  {
    type: 'db_execute_sql',
    label: 'Execute SQL',
    category: 'Database & Analytics',
    description: 'Runs SQL against a Local Data Workspace database (SQLite/DuckDB).',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [
      { key: 'workspace', label: 'Workspace', kind: 'text' },
      { key: 'database', label: 'Database', kind: 'text' },
      { key: 'sql', label: 'SQL Query', kind: 'textarea', required: true },
    ],
    defaults: { workspace: 'Research', database: 'main', sql: 'SELECT 1 AS ok;' },
  },
  {
    type: 'db_insert_records',
    label: 'Insert / Upsert Records',
    category: 'Database & Analytics',
    description: 'Inserts or upserts upstream records directly into a local database table.',
    version: '1.0.0',
    inputs: [{ name: 'records', type: 'records' }],
    outputs: [{ name: 'summary', type: 'object' }],
    configSchema: [
      { key: 'workspace', label: 'Workspace', kind: 'text' },
      { key: 'database', label: 'Database', kind: 'text' },
      { key: 'table', label: 'Table Name', kind: 'text', required: true },
      { key: 'mode', label: 'Mode', kind: 'select', options: ['append', 'replace', 'upsert'] },
      { key: 'uniqueKey', label: 'Unique Key (for upsert)', kind: 'text' },
    ],
    defaults: { workspace: 'Research', database: 'main', table: 'workflow_records', mode: 'append', uniqueKey: '' },
  },
  {
    type: 'db_profile',
    label: 'Profile Dataset',
    category: 'Database & Analytics',
    description: 'Computes statistical column profile for a database table.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'profiles', type: 'array' }],
    configSchema: [
      { key: 'workspace', label: 'Workspace', kind: 'text' },
      { key: 'table', label: 'Table Name', kind: 'text', required: true },
    ],
    defaults: { workspace: 'Research', table: 'workflow_records' },
  },
  {
    type: 'db_generate_report',
    label: 'Generate Report',
    category: 'Database & Analytics',
    description: 'Generates HTML, Markdown, or PDF report from SQL query.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'report', type: 'object' }],
    configSchema: [
      { key: 'workspace', label: 'Workspace', kind: 'text' },
      { key: 'title', label: 'Report Title', kind: 'text' },
      { key: 'sql', label: 'SQL Query', kind: 'textarea' },
      { key: 'format', label: 'Format', kind: 'select', options: ['html', 'markdown', 'pdf'] },
      { key: 'outPath', label: 'Output File Path', kind: 'text', required: true },
    ],
    defaults: { workspace: 'Research', title: 'Workflow Report', sql: 'SELECT * FROM workflow_records LIMIT 100;', format: 'html', outPath: '' },
  },

  // Scripts
  {
    type: 'script_python',
    label: 'Execute Python (Pandas)',
    category: 'Scripts',
    description: 'Runs Python script against a Data Workspace table or df.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [
      { key: 'workspace', label: 'Workspace', kind: 'text' },
      { key: 'table', label: 'Input Table', kind: 'text' },
      { key: 'targetTable', label: 'Save To Table (optional)', kind: 'text' },
      { key: 'code', label: 'Python Code', kind: 'textarea', required: true },
    ],
    defaults: { workspace: 'Research', table: 'workflow_records', targetTable: '', code: 'df = df.drop_duplicates()' },
  },

  // Containers
  {
    type: 'container_create',
    label: 'Create Container',
    category: 'Containers',
    description: 'Creates a persistent or temporary isolated browser container.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'containerId', type: 'container' }],
    configSchema: [
      { key: 'name', label: 'Container Name', kind: 'text' },
      { key: 'persistent', label: 'Persistent', kind: 'boolean' },
    ],
    defaults: { name: 'Workflow Container', persistent: false },
  },
  {
    type: 'container_destroy',
    label: 'Destroy Container',
    category: 'Containers',
    description: 'Destroys a temporary container and clears its storage.',
    version: '1.0.0',
    inputs: [{ name: 'containerId', type: 'container' }],
    outputs: [{ name: 'ok', type: 'boolean' }],
    configSchema: [{ key: 'containerId', label: 'Container ID (or expression)', kind: 'text' }],
    defaults: { containerId: '' },
  },

  // Logic & Control Flow
  {
    type: 'logic_if',
    label: 'IF / ELSE Branch',
    category: 'Logic & Flow',
    description: 'Evaluates safe condition expression and routes to True or False branch.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [
      { name: 'true', type: 'any' },
      { name: 'false', type: 'any' },
    ],
    configSchema: [{ key: 'condition', label: 'Condition', kind: 'text', placeholder: '{{nodes.n1.output.length}} > 0' }],
    defaults: { condition: 'true' },
    exportableToPlaywright: true,
  },
  {
    type: 'logic_delay',
    label: 'Delay',
    category: 'Logic & Flow',
    description: 'Pauses execution for a bounded number of milliseconds.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'out', type: 'any' }],
    configSchema: [{ key: 'ms', label: 'Milliseconds', kind: 'number' }],
    defaults: { ms: 500 },
    exportableToPlaywright: true,
  },
  {
    type: 'logic_merge',
    label: 'Merge / Join Branches',
    category: 'Logic & Flow',
    description: 'Waits for parallel upstream branches and merges their outputs.',
    version: '1.0.0',
    inputs: [
      { name: 'a', type: 'any' },
      { name: 'b', type: 'any' },
    ],
    outputs: [{ name: 'merged', type: 'array' }],
    configSchema: [],
    defaults: {},
  },

  // Transform
  {
    type: 'transform_json_parse',
    label: 'JSON Parser',
    category: 'Transform',
    description: 'Parses a JSON string into a structured object or array.',
    version: '1.0.0',
    inputs: [{ name: 'text', type: 'string' }],
    outputs: [{ name: 'data', type: 'any' }],
    configSchema: [{ key: 'inputExpr', label: 'Input Expression (optional)', kind: 'text' }],
    defaults: { inputExpr: '' },
  },
  {
    type: 'transform_dedupe',
    label: 'Remove Duplicates',
    category: 'Transform',
    description: 'Deduplicates upstream record array by key field or JSON value.',
    version: '1.0.0',
    inputs: [{ name: 'records', type: 'records' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [{ key: 'keyField', label: 'Unique Field (optional)', kind: 'text' }],
    defaults: { keyField: '' },
  },
  {
    type: 'transform_filter',
    label: 'Filter Records',
    category: 'Transform',
    description: 'Filters records where field matches substring or value.',
    version: '1.0.0',
    inputs: [{ name: 'records', type: 'records' }],
    outputs: [{ name: 'records', type: 'records' }],
    configSchema: [
      { key: 'field', label: 'Field', kind: 'text', required: true },
      { key: 'contains', label: 'Contains', kind: 'text' },
    ],
    defaults: { field: '', contains: '' },
  },

  // AI Agent (Optional - NVIDIA Nemotron)
  {
    type: 'agent_summarize',
    label: 'AI Summarise Content',
    category: 'AI Agent',
    description: 'Uses Rosera Agent (NVIDIA Nemotron) to summarise upstream text/records.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'summary', type: 'string' }],
    configSchema: [{ key: 'instruction', label: 'Instruction', kind: 'textarea' }],
    defaults: { instruction: 'Summarise the key facts concisely.' },
  },
  {
    type: 'agent_extract_json',
    label: 'AI Extract Structured JSON',
    category: 'AI Agent',
    description: 'Uses NVIDIA Nemotron to extract structured JSON matching schema.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'data', type: 'object' }],
    configSchema: [{ key: 'instruction', label: 'Extraction Prompt', kind: 'textarea' }],
    defaults: { instruction: 'Extract entities as a JSON array.' },
  },

  // Files
  {
    type: 'file_read',
    label: 'Read File',
    category: 'Files',
    description: 'Reads UTF-8 text or JSON from a local file path.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'content', type: 'any' }],
    configSchema: [{ key: 'filePath', label: 'File Path', kind: 'text', required: true }],
    defaults: { filePath: '' },
  },
  {
    type: 'file_write',
    label: 'Write File',
    category: 'Files',
    description: 'Writes upstream content or JSON to a local file path.',
    version: '1.0.0',
    inputs: [{ name: 'in', type: 'any' }],
    outputs: [{ name: 'filePath', type: 'string' }],
    configSchema: [{ key: 'filePath', label: 'File Path', kind: 'text', required: true }],
    defaults: { filePath: '' },
  },
  {
    type: 'file_export_xlsx',
    label: 'Export Dataset (CSV/JSON/XLSX)',
    category: 'Files',
    description: 'Exports upstream records using Rosera Extraction Export Engine.',
    version: '1.0.0',
    inputs: [{ name: 'records', type: 'records' }],
    outputs: [{ name: 'filePath', type: 'string' }],
    configSchema: [
      { key: 'format', label: 'Format', kind: 'select', options: ['csv', 'json', 'jsonl', 'xlsx', 'sqlite', 'markdown'] },
      { key: 'filePath', label: 'Output Path', kind: 'text', required: true },
    ],
    defaults: { format: 'xlsx', filePath: '' },
  },
];

for (const m of CORE_MANIFESTS) {
  registerNodeManifest(m);
}

export function validateVisualWorkflow(wf: VisualWorkflowDefinition): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeMap = new Map(wf.nodes.map((n) => [n.id, n]));

  for (const n of wf.nodes) {
    const manifest = getNodeManifest(n.type);
    if (!manifest) {
      errors.push(`Unknown node type "${n.type}" (${n.id})`);
      continue;
    }
    for (const cfg of manifest.configSchema) {
      if (cfg.required && (n.config[cfg.key] === undefined || String(n.config[cfg.key]).trim() === '')) {
        warnings.push(`Node "${n.label}" missing required config "${cfg.label}"`);
      }
    }
  }

  for (const e of wf.edges) {
    const src = nodeMap.get(e.sourceNodeId);
    const dst = nodeMap.get(e.targetNodeId);
    if (!src || !dst) {
      errors.push(`Broken edge ${e.id}: missing source or target node`);
      continue;
    }
    const sm = getNodeManifest(src.type);
    const dm = getNodeManifest(dst.type);
    const sp = sm?.outputs.find((p) => p.name === e.sourcePort);
    const dp = dm?.inputs.find((p) => p.name === e.targetPort);
    if (sp && dp && !arePortsCompatible(sp.type, dp.type)) {
      warnings.push(`Port type mismatch: ${src.label}.${sp.name} (${sp.type}) -> ${dst.label}.${dp.name} (${dp.type})`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

const NOW = new Date().toISOString();

export const BUILTIN_VISUAL_TEMPLATES: VisualWorkflowDefinition[] = [
  {
    schemaVersion: '2.0',
    id: 'vtpl-research',
    name: 'Website Research Pipeline',
    description: 'Navigate -> Extract Links -> Dedupe -> Save to SQLite Database',
    folder: 'Templates',
    tags: ['research', 'extraction', 'sqlite'],
    favorite: true,
    version: 1,
    variables: { target_url: 'https://example.com' },
    triggers: [{ id: 'tr-1', kind: 'manual', enabled: true, config: {}, cooldownMs: 0 }],
    nodes: [
      { id: 'n1', type: 'trigger_manual', label: 'Start', x: 60, y: 120, config: {}, timeoutMs: 5000, retries: 0, onError: 'stop' },
      { id: 'n2', type: 'browser_navigate', label: 'Navigate', x: 260, y: 120, config: { url: '{{variables.target_url}}' }, timeoutMs: 15000, retries: 0, onError: 'stop' },
      { id: 'n3', type: 'extract_links', label: 'Extract Links', x: 480, y: 120, config: {}, timeoutMs: 10000, retries: 0, onError: 'stop' },
      { id: 'n4', type: 'transform_dedupe', label: 'Remove Duplicates', x: 700, y: 120, config: { keyField: 'href' }, timeoutMs: 5000, retries: 0, onError: 'stop' },
      { id: 'n5', type: 'db_insert_records', label: 'Save to SQLite', x: 920, y: 120, config: { workspace: 'Research', database: 'main', table: 'research_links', mode: 'append' }, timeoutMs: 10000, retries: 0, onError: 'stop' },
    ],
    edges: [
      { id: 'e1', sourceNodeId: 'n1', sourcePort: 'out', targetNodeId: 'n2', targetPort: 'in' },
      { id: 'e2', sourceNodeId: 'n2', sourcePort: 'url', targetNodeId: 'n3', targetPort: 'in' },
      { id: 'e3', sourceNodeId: 'n3', sourcePort: 'records', targetNodeId: 'n4', targetPort: 'records' },
      { id: 'e4', sourceNodeId: 'n4', sourcePort: 'records', targetNodeId: 'n5', targetPort: 'records' },
    ],
    groups: [],
    notes: [{ id: 'note-1', text: 'Set target_url in Variables before running.', x: 60, y: 24, color: '#fff8c5' }],
    maxConcurrency: 3,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    schemaVersion: '2.0',
    id: 'vtpl-api-test',
    name: 'API Testing Pipeline',
    description: 'Execute HTTP Request -> Assert 200 OK -> Store JSON in SQLite',
    folder: 'Templates',
    tags: ['api', 'testing'],
    favorite: false,
    version: 1,
    variables: { endpoint: 'https://httpbin.org/json' },
    triggers: [{ id: 'tr-1', kind: 'manual', enabled: true, config: {}, cooldownMs: 0 }],
    nodes: [
      { id: 'n1', type: 'trigger_manual', label: 'Start', x: 60, y: 120, config: {}, timeoutMs: 5000, retries: 0, onError: 'stop' },
      { id: 'n2', type: 'api_http_request', label: 'HTTP GET', x: 280, y: 120, config: { method: 'GET', url: '{{variables.endpoint}}', headersJson: '{}' }, timeoutMs: 15000, retries: 1, onError: 'stop' },
      { id: 'n3', type: 'api_assert', label: 'Assert 200 OK', x: 520, y: 120, config: { expectedStatus: 200, containsText: '' }, timeoutMs: 5000, retries: 0, onError: 'stop' },
    ],
    edges: [
      { id: 'e1', sourceNodeId: 'n1', sourcePort: 'out', targetNodeId: 'n2', targetPort: 'in' },
      { id: 'e2', sourceNodeId: 'n2', sourcePort: 'response', targetNodeId: 'n3', targetPort: 'response' },
    ],
    groups: [],
    notes: [],
    maxConcurrency: 2,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    schemaVersion: '2.0',
    id: 'vtpl-container-test',
    name: 'Isolated Container App Test',
    description: 'Create Temp Container -> Open Tab -> Extract Text -> Destroy Container',
    folder: 'Templates',
    tags: ['container', 'testing'],
    favorite: false,
    version: 1,
    variables: { test_url: 'https://example.com' },
    triggers: [{ id: 'tr-1', kind: 'manual', enabled: true, config: {}, cooldownMs: 0 }],
    nodes: [
      { id: 'n1', type: 'container_create', label: 'Create Temp Env', x: 60, y: 120, config: { name: 'Isolated Test', persistent: false }, timeoutMs: 5000, retries: 0, onError: 'stop' },
      { id: 'n2', type: 'browser_open_tab', label: 'Open Tab', x: 280, y: 120, config: { url: '{{variables.test_url}}', containerId: '{{nodes.n1.output}}' }, timeoutMs: 15000, retries: 0, onError: 'stop' },
      { id: 'n3', type: 'browser_extract_text', label: 'Verify Heading', x: 500, y: 120, config: { selector: 'h1' }, timeoutMs: 5000, retries: 0, onError: 'continue' },
      { id: 'n4', type: 'container_destroy', label: 'Cleanup Env', x: 720, y: 120, config: { containerId: '{{nodes.n1.output}}' }, timeoutMs: 5000, retries: 0, onError: 'continue' },
    ],
    edges: [
      { id: 'e1', sourceNodeId: 'n1', sourcePort: 'containerId', targetNodeId: 'n2', targetPort: 'in' },
      { id: 'e2', sourceNodeId: 'n2', sourcePort: 'tabId', targetNodeId: 'n3', targetPort: 'in' },
      { id: 'e3', sourceNodeId: 'n3', sourcePort: 'text', targetNodeId: 'n4', targetPort: 'containerId' },
    ],
    groups: [],
    notes: [],
    maxConcurrency: 2,
    createdAt: NOW,
    updatedAt: NOW,
  },
];
