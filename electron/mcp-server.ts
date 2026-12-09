import http from 'node:http';
import type { WebContents } from 'electron';
import {
  clickTarget,
  evaluateJS,
  fillTarget,
  pressKey,
  selectOption,
  takeSnapshot,
  waitForSelector,
} from './browser-ops';
import type { ConsoleEntry, NetworkEntry } from './types';
import type { HttpMethod, ReplayRequest, ReplayResponse } from './replay-types';
import type { RealtimeSnapshot } from './realtime-types';
import type { StorageOverview } from './storage-types';
import type { WorkflowDefinition, WorkflowExecutionReport } from './workflow-types';
import type {
  ExtractionJobProgress,
  ExtractionRunRecord,
  ExtractionTemplate,
  PageStructureReport,
} from './extraction-types';
import type {
  ContainerConfig,
  ContainerResourceMetrics,
  EnvironmentComparisonResult,
} from './container-types';
import type { TabInfo } from './types';
import {
  addToDataWorkspace,
  cancelDataJob,
  createDataWorkspace,
  diffDatasetSnapshots,
  executeSql,
  exportFromDatabase,
  generateReportFile,
  inspectDatabase,
  loadDataWorkspaces,
  profileTable,
  resolveDb,
  runDataPipeline,
  runPythonTransform,
} from './data-engine';
import type { DataExportFormat, DataImportMode } from './data-types';
import { getNodeManifest, listNodeManifests, validateVisualWorkflow } from './node-registry';
import {
  cancelVisualWorkflow,
  getActiveVisualExecution,
  loadVisualReports,
  loadVisualWorkflows,
  pauseVisualWorkflow,
  recordWebhookLog,
  resumeVisualWorkflow,
  runVisualWorkflow,
  upsertVisualWorkflow,
} from './visual-workflow-runner';
import type { VisualWorkflowDefinition } from './visual-workflow-types';
import type { WorkflowHostBridge } from './workflow-engine';

export interface McpBridge {
  getActiveWebContents: () => WebContents | null;
  getActiveTabId: () => string | null;
  navigate: (url: string) => Promise<void>;
  createTab: (url: string) => Promise<string>;
  getNetworkLog: (tabId?: string) => NetworkEntry[];
  getConsoleLog: (tabId?: string) => ConsoleEntry[];
  executeReplay: (req: ReplayRequest) => Promise<ReplayResponse>;
  getRealtimeSnapshot: (tabId?: string) => RealtimeSnapshot;
  getStorageOverview: (tabId: string) => Promise<StorageOverview | null>;
  searchNonSensitiveStorage: (tabId: string, query: string) => Promise<unknown>;
  listWorkflows: () => WorkflowDefinition[];
  saveWorkflow: (wf: WorkflowDefinition) => WorkflowDefinition[];
  runWorkflowById: (id: string) => Promise<WorkflowExecutionReport | null>;
  controlWorkflow: (executionId: string, action: 'pause' | 'resume' | 'cancel') => void;
  getWorkflowReports: () => WorkflowExecutionReport[];
  analyzePageStructure: (tabId: string) => Promise<PageStructureReport | null>;
  listExtractionTemplates: () => ExtractionTemplate[];
  runExtractionTemplate: (idOrName: string, maxPages?: number) => Promise<ExtractionJobProgress | null>;
  listExtractionRuns: () => ExtractionRunRecord[];
  listContainers: () => ContainerConfig[];
  createContainer: (opts: { name: string; persistent?: boolean; color?: string; group?: string }) => ContainerConfig;
  getContainer: (id: string) => ContainerConfig | null;
  updateContainer: (id: string, patch: Partial<ContainerConfig>) => ContainerConfig | null;
  activateContainer: (id: string) => boolean;
  suspendContainer: (id: string) => boolean;
  destroyContainer: (id: string) => Promise<boolean>;
  listContainerTabs: (id: string) => TabInfo[];
  runWorkflowInContainer: (workflowId: string, containerId: string) => Promise<WorkflowExecutionReport | null>;
  getContainerResources: () => ContainerResourceMetrics[];
  compareEnvironments: (leftTabId: string, rightTabId: string) => Promise<EnvironmentComparisonResult | null>;
  getWorkflowHostBridge?: () => WorkflowHostBridge;
}

const MCP_TOOLS = [
  {
    name: 'browser_navigate',
    description: 'Navigate the active Rosera tab to a URL.',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
    },
  },
  {
    name: 'browser_new_tab',
    description: 'Open a new tab in Rosera Browser and navigate to a URL.',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
    },
  },
  {
    name: 'browser_snapshot',
    description: 'Return active page URL, title, readable Markdown, and @ref interactive elements.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_click',
    description: 'Click an element by @ref (e.g. "@3") or CSS selector.',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' } },
      required: ['target'],
    },
  },
  {
    name: 'browser_fill',
    description: 'Fill an input/textarea by @ref or CSS selector.',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' }, value: { type: 'string' } },
      required: ['target', 'value'],
    },
  },
  {
    name: 'browser_press_key',
    description: 'Dispatch a keyboard key press (e.g. Enter, Escape, Tab).',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string' }, target: { type: 'string' } },
      required: ['key'],
    },
  },
  {
    name: 'browser_select_option',
    description: 'Select an <option> inside a <select> by @ref or CSS selector.',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' }, value: { type: 'string' } },
      required: ['target', 'value'],
    },
  },
  {
    name: 'browser_wait_for',
    description: 'Wait for a CSS selector to appear on the active page.',
    inputSchema: {
      type: 'object',
      properties: { selector: { type: 'string' }, timeout: { type: 'number' } },
      required: ['selector'],
    },
  },
  {
    name: 'browser_evaluate',
    description: 'Execute JavaScript in the active tab and return the result.',
    inputSchema: {
      type: 'object',
      properties: { expression: { type: 'string' } },
      required: ['expression'],
    },
  },
  {
    name: 'browser_screenshot',
    description: 'Capture a PNG screenshot of the active tab.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_pdf',
    description: 'Render the active tab as base64 PDF.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_network_requests',
    description: 'List captured Fetch/XHR/JS/Doc network requests for the active tab.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_console_messages',
    description: 'List captured console.log / warn / error messages for the active tab.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_replay_request',
    description: 'Execute an HTTP API request via Rosera Replay Studio engine and return status, headers, and body.',
    inputSchema: {
      type: 'object',
      properties: {
        method: { type: 'string' },
        url: { type: 'string' },
        headers: { type: 'object' },
        body: { type: 'string' },
        useSessionAuth: { type: 'boolean' },
      },
      required: ['url'],
    },
  },
  {
    name: 'browser_ws_connections',
    description: 'List captured WebSocket connections and analytics for the active tab.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_ws_messages',
    description: 'Retrieve captured WebSocket messages with optional substring/regex filter.',
    inputSchema: {
      type: 'object',
      properties: { filter: { type: 'string' }, limit: { type: 'number' } },
    },
  },
  {
    name: 'browser_sse_events',
    description: 'Retrieve captured Server-Sent Events (SSE) streams and events for the active tab.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    name: 'browser_storage_overview',
    description: 'Get non-sensitive storage overview (usage, quota, counts, OPFS, buckets) for the active tab.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_storage_search',
    description: 'Search non-sensitive storage entries (LocalStorage, SessionStorage, IndexedDB schemas, non-sensitive cookies) for the active tab.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'browser_workflow_list',
    description: 'List saved Rosera automation workflows.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_workflow_run',
    description: 'Execute a saved Rosera workflow by ID using the shared execution engine.',
    inputSchema: {
      type: 'object',
      properties: { workflowId: { type: 'string' } },
      required: ['workflowId'],
    },
  },
  {
    name: 'browser_workflow_control',
    description: 'Pause, resume, or cancel a running workflow execution.',
    inputSchema: {
      type: 'object',
      properties: {
        executionId: { type: 'string' },
        action: { type: 'string' },
      },
      required: ['executionId', 'action'],
    },
  },
  {
    name: 'browser_workflow_reports',
    description: 'Retrieve saved workflow execution reports.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_extraction_analyze',
    description: 'Analyze active page DOM structure (regions, repeating containers, tables, pagination hints, metadata).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_extraction_templates',
    description: 'List saved Visual Data Extraction templates.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_extraction_run',
    description: 'Execute a saved Visual Data Extraction template by ID or name on the active tab.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string' },
        maxPages: { type: 'number' },
      },
      required: ['templateId'],
    },
  },
  {
    name: 'browser_extraction_runs',
    description: 'List saved Visual Data Extraction run history.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_containers_list',
    description: 'List all active and suspended browser containers.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_container_create',
    description: 'Create a new persistent or temporary browser container.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        persistent: { type: 'boolean' },
        color: { type: 'string' },
        group: { type: 'string' },
      },
      required: ['name'],
    },
  },
  {
    name: 'browser_container_get',
    description: 'Retrieve full configuration for a browser container by ID.',
    inputSchema: { type: 'object', properties: { containerId: { type: 'string' } }, required: ['containerId'] },
  },
  {
    name: 'browser_container_update',
    description: 'Update browser container name, profile, proxy, or network settings.',
    inputSchema: {
      type: 'object',
      properties: { containerId: { type: 'string' }, patch: { type: 'object' } },
      required: ['containerId', 'patch'],
    },
  },
  {
    name: 'browser_container_activate',
    description: 'Activate or resume a browser container.',
    inputSchema: { type: 'object', properties: { containerId: { type: 'string' } }, required: ['containerId'] },
  },
  {
    name: 'browser_container_suspend',
    description: 'Suspend a container and hibernate its tabs.',
    inputSchema: { type: 'object', properties: { containerId: { type: 'string' } }, required: ['containerId'] },
  },
  {
    name: 'browser_container_destroy',
    description: 'Destroy a container and clear its browsing data.',
    inputSchema: { type: 'object', properties: { containerId: { type: 'string' } }, required: ['containerId'] },
  },
  {
    name: 'browser_container_tabs',
    description: 'List all tabs belonging to a browser container.',
    inputSchema: { type: 'object', properties: { containerId: { type: 'string' } }, required: ['containerId'] },
  },
  {
    name: 'browser_container_run_workflow',
    description: 'Execute a saved workflow inside an explicitly selected container.',
    inputSchema: {
      type: 'object',
      properties: { workflowId: { type: 'string' }, containerId: { type: 'string' } },
      required: ['workflowId', 'containerId'],
    },
  },
  {
    name: 'browser_container_resources',
    description: 'Retrieve live resource usage estimates and tab counts across containers.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'browser_container_compare',
    description: 'Compare two live browser tabs/environments side-by-side (DOM, text, network, console, screenshot).',
    inputSchema: {
      type: 'object',
      properties: { leftTabId: { type: 'string' }, rightTabId: { type: 'string' } },
      required: ['leftTabId', 'rightTabId'],
    },
  },
  {
    name: 'data_workspaces_list',
    description: 'List local Rosera Data Workspaces.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'data_workspace_create',
    description: 'Create a new local Data Workspace with a SQLite database.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, description: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    name: 'data_databases_list',
    description: 'List databases in a Data Workspace.',
    inputSchema: { type: 'object', properties: { workspace: { type: 'string' } } },
  },
  {
    name: 'data_tables_list',
    description: 'List tables and views in a Data Workspace database.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string' }, database: { type: 'string' } },
    },
  },
  {
    name: 'data_table_schema',
    description: 'Inspect columns, indexes, and foreign keys of a table.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string' }, database: { type: 'string' }, table: { type: 'string' } },
      required: ['table'],
    },
  },
  {
    name: 'data_query_execute',
    description: 'Execute SQL against a local Data Workspace database.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        database: { type: 'string' },
        sql: { type: 'string' },
        explain: { type: 'boolean' },
      },
      required: ['sql'],
    },
  },
  {
    name: 'data_query_cancel',
    description: 'Cancel a running SQL query by jobId.',
    inputSchema: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] },
  },
  {
    name: 'data_import',
    description: 'Import JSON records into a local Data Workspace table.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        database: { type: 'string' },
        table: { type: 'string' },
        mode: { type: 'string' },
        records: { type: 'array' },
      },
      required: ['table', 'records'],
    },
  },
  {
    name: 'data_export',
    description: 'Export a table or SQL query result to CSV/JSON/JSONL/XLSX/SQLite/HTML/Markdown/XML.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        database: { type: 'string' },
        table: { type: 'string' },
        sql: { type: 'string' },
        format: { type: 'string' },
        outPath: { type: 'string' },
      },
      required: ['format', 'outPath'],
    },
  },
  {
    name: 'data_profile',
    description: 'Compute statistical column profile for a table.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string' }, database: { type: 'string' }, table: { type: 'string' } },
      required: ['table'],
    },
  },
  {
    name: 'data_transform',
    description: 'Execute a Python pandas transformation on a table.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        database: { type: 'string' },
        table: { type: 'string' },
        code: { type: 'string' },
        targetTable: { type: 'string' },
      },
      required: ['table', 'code'],
    },
  },
  {
    name: 'data_compare',
    description: 'Compare two dataset snapshots in a workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        snapIdA: { type: 'string' },
        snapIdB: { type: 'string' },
        keyCol: { type: 'string' },
      },
      required: ['snapIdA', 'snapIdB'],
    },
  },
  {
    name: 'data_pipeline_run',
    description: 'Execute a saved data pipeline in a workspace.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string' }, pipelineId: { type: 'string' } },
      required: ['pipelineId'],
    },
  },
  {
    name: 'data_pipeline_status',
    description: 'List pipelines and last execution statuses for a workspace.',
    inputSchema: { type: 'object', properties: { workspace: { type: 'string' } } },
  },
  {
    name: 'data_report_generate',
    description: 'Generate an HTML, Markdown, or PDF analytical report from a SQL query.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string' },
        database: { type: 'string' },
        title: { type: 'string' },
        sql: { type: 'string' },
        format: { type: 'string' },
        outPath: { type: 'string' },
      },
      required: ['title', 'sql', 'format', 'outPath'],
    },
  },
  { name: 'workflow_list', description: 'List Visual Automation Builder workflows.', inputSchema: { type: 'object', properties: {} } },
  { name: 'workflow_get', description: 'Get a visual workflow by ID or name.', inputSchema: { type: 'object', properties: { workflowId: { type: 'string' } }, required: ['workflowId'] } },
  { name: 'workflow_create', description: 'Create a new visual workflow.', inputSchema: { type: 'object', properties: { workflow: { type: 'object' } }, required: ['workflow'] } },
  { name: 'workflow_update', description: 'Update an existing visual workflow.', inputSchema: { type: 'object', properties: { workflow: { type: 'object' } }, required: ['workflow'] } },
  { name: 'workflow_validate', description: 'Validate node schemas and typed port connections of a visual workflow.', inputSchema: { type: 'object', properties: { workflowId: { type: 'string' } }, required: ['workflowId'] } },
  { name: 'workflow_nodes_list', description: 'List all registered node manifests from the Plugin-Ready Node Registry.', inputSchema: { type: 'object', properties: {} } },
  { name: 'workflow_node_schema', description: 'Get manifest and port/config schema for a node type.', inputSchema: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] } },
  { name: 'workflow_execute', description: 'Execute a visual workflow by ID or name.', inputSchema: { type: 'object', properties: { workflowId: { type: 'string' }, variables: { type: 'object' } }, required: ['workflowId'] } },
  { name: 'workflow_execute_node', description: 'Test/execute a single node inside a visual workflow.', inputSchema: { type: 'object', properties: { workflowId: { type: 'string' }, nodeId: { type: 'string' } }, required: ['workflowId', 'nodeId'] } },
  { name: 'workflow_pause', description: 'Pause a running visual workflow execution.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_resume', description: 'Resume a paused visual workflow execution.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_cancel', description: 'Cancel a running visual workflow execution.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_execution_status', description: 'Get live or saved execution status for a visual workflow.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_execution_logs', description: 'Get logs for a visual workflow execution.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_execution_output', description: 'Get node outputs for a visual workflow execution.', inputSchema: { type: 'object', properties: { executionId: { type: 'string' } }, required: ['executionId'] } },
  { name: 'workflow_export', description: 'Export a visual workflow as versioned Rosera JSON.', inputSchema: { type: 'object', properties: { workflowId: { type: 'string' } }, required: ['workflowId'] } },
  { name: 'workflow_import', description: 'Import a visual workflow JSON definition.', inputSchema: { type: 'object', properties: { json: { type: 'string' } }, required: ['json'] } },
];

export function startMcpServer(bridge: McpBridge, port = 8765): http.Server {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && (req.url === '/' || req.url === '/mcp')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          name: 'rosera-browser-mcp',
          version: '0.2.0',
          endpoint: `http://127.0.0.1:${port}/mcp`,
          tools: MCP_TOOLS.map((t) => t.name),
        })
      );
      return;
    }

    if (req.url?.startsWith('/webhook/')) {
      const parsedUrl = new URL(req.url, `http://127.0.0.1:${port}`);
      const wfId = decodeURIComponent(parsedUrl.pathname.replace(/^\/webhook\//, '').split('/')[0] || '');
      const wf = loadVisualWorkflows().find((w) => w.id === wfId);
      const hookEnabled = wf?.triggers.some((t) => t.kind === 'webhook' && t.enabled);
      if (!wf || !hookEnabled || !bridge.getWorkflowHostBridge) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Webhook workflow not found or not enabled' }));
        return;
      }
      let rawBody = '';
      req.on('data', (c) => (rawBody += c));
      req.on('end', async () => {
        let payload: Record<string, unknown> = Object.fromEntries(parsedUrl.searchParams.entries());
        if (rawBody.trim()) {
          try {
            payload = { ...payload, ...(JSON.parse(rawBody) as Record<string, unknown>) };
          } catch {
            payload.rawBody = rawBody;
          }
        }
        const rep = await runVisualWorkflow(
          wf,
          { targetTabId: bridge.getActiveTabId(), triggerKind: 'webhook', triggerPayload: payload },
          bridge.getWorkflowHostBridge!()
        );
        recordWebhookLog({
          id: `wh-${Date.now().toString(36)}`,
          workflowId: wf.id,
          method: req.method || 'POST',
          path: parsedUrl.pathname,
          executionId: rep.executionId,
          receivedAt: new Date().toISOString(),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: rep.status === 'completed', executionId: rep.executionId, status: rep.status, outputs: rep.nodeOutputs }));
      });
      return;
    }

    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const rpc = JSON.parse(body) as {
          jsonrpc?: string;
          id?: string | number | null;
          method: string;
          params?: Record<string, unknown>;
        };

        const sendResult = (result: unknown) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? null, result }));
        };

        const sendError = (code: number, message: string) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? null, error: { code, message } }));
        };

        if (rpc.method === 'initialize') {
          sendResult({
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'rosera-browser', version: '0.2.0' },
          });
          return;
        }

        if (rpc.method === 'tools/list') {
          sendResult({ tools: MCP_TOOLS });
          return;
        }

        if (rpc.method === 'tools/call') {
          const name = String(rpc.params?.name ?? '');
          const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
          const wc = bridge.getActiveWebContents();
          const tabId = bridge.getActiveTabId() ?? undefined;

          if (name === 'browser_navigate') {
            await bridge.navigate(String(args.url ?? ''));
            sendResult({ content: [{ type: 'text', text: `Navigated to ${args.url}` }] });
            return;
          }
          if (name === 'browser_new_tab') {
            const id = await bridge.createTab(String(args.url ?? ''));
            sendResult({ content: [{ type: 'text', text: `Opened tab ${id}` }] });
            return;
          }
          if (name === 'browser_network_requests') {
            const logs = bridge.getNetworkLog(tabId).slice(0, 60);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(logs, null, 2) }] });
            return;
          }
          if (name === 'browser_console_messages') {
            const logs = bridge.getConsoleLog(tabId).slice(0, 80);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(logs, null, 2) }] });
            return;
          }
          if (name === 'browser_replay_request') {
            const hdrObj = (args.headers ?? {}) as Record<string, string>;
            const bodyStr = args.body ? String(args.body) : '';
            const reqObj: ReplayRequest = {
              id: `mcp-${Date.now()}`,
              name: String(args.url ?? ''),
              method: (String(args.method || 'GET').toUpperCase() as HttpMethod) || 'GET',
              url: String(args.url ?? ''),
              params: [],
              headers: Object.entries(hdrObj).map(([k, v], i) => ({
                id: `h-${i}`,
                key: k,
                value: String(v),
                enabled: true,
              })),
              cookies: [],
              bodyMode: bodyStr ? 'json' : 'none',
              bodyText: bodyStr,
              graphqlVariables: '{}',
              formRows: [],
              timeoutMs: 30000,
              followRedirects: true,
              useSessionAuth: Boolean(args.useSessionAuth),
              assertions: [],
            };
            const resp = await bridge.executeReplay(reqObj);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(resp, null, 2) }] });
            return;
          }
          if (name === 'browser_ws_connections') {
            const snap = bridge.getRealtimeSnapshot(tabId);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(snap.connections, null, 2) }] });
            return;
          }
          if (name === 'browser_ws_messages') {
            const snap = bridge.getRealtimeSnapshot(tabId);
            const f = args.filter ? String(args.filter).toLowerCase() : '';
            const lim = typeof args.limit === 'number' ? args.limit : 100;
            const list = (f
              ? snap.messages.filter((m) => m.payloadText.toLowerCase().includes(f))
              : snap.messages
            ).slice(-lim);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] });
            return;
          }
          if (name === 'browser_sse_events') {
            const snap = bridge.getRealtimeSnapshot(tabId);
            const lim = typeof args.limit === 'number' ? args.limit : 100;
            sendResult({
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    { streams: snap.sseStreams, events: snap.sseEvents.slice(-lim) },
                    null,
                    2
                  ),
                },
              ],
            });
            return;
          }
          if (name === 'browser_storage_overview') {
            if (!tabId) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'No active tab.' }] });
              return;
            }
            const ov = await bridge.getStorageOverview(tabId);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(ov, null, 2) }] });
            return;
          }
          if (name === 'browser_storage_search') {
            if (!tabId) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'No active tab.' }] });
              return;
            }
            const out = await bridge.searchNonSensitiveStorage(tabId, String(args.query ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'browser_workflow_list') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.listWorkflows(), null, 2) }] });
            return;
          }
          if (name === 'browser_workflow_run') {
            const rep = await bridge.runWorkflowById(String(args.workflowId ?? ''));
            if (!rep) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'Workflow not found.' }] });
              return;
            }
            sendResult({ content: [{ type: 'text', text: JSON.stringify(rep, null, 2) }] });
            return;
          }
          if (name === 'browser_workflow_control') {
            bridge.controlWorkflow(
              String(args.executionId ?? ''),
              (String(args.action || 'cancel') as 'pause' | 'resume' | 'cancel')
            );
            sendResult({ content: [{ type: 'text', text: `Sent ${args.action} to ${args.executionId}` }] });
            return;
          }
          if (name === 'browser_workflow_reports') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.getWorkflowReports(), null, 2) }] });
            return;
          }
          if (name === 'browser_extraction_analyze') {
            if (!tabId) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'No active tab.' }] });
              return;
            }
            const report = await bridge.analyzePageStructure(tabId);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(report, null, 2) }] });
            return;
          }
          if (name === 'browser_extraction_templates') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.listExtractionTemplates(), null, 2) }] });
            return;
          }
          if (name === 'browser_extraction_run') {
            const out = await bridge.runExtractionTemplate(
              String(args.templateId ?? ''),
              args.maxPages ? Number(args.maxPages) : undefined
            );
            if (!out) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'Extraction template not found.' }] });
              return;
            }
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'browser_extraction_runs') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.listExtractionRuns(), null, 2) }] });
            return;
          }
          if (name === 'browser_containers_list') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.listContainers(), null, 2) }] });
            return;
          }
          if (name === 'browser_container_create') {
            const c = bridge.createContainer({
              name: String(args.name ?? 'Container'),
              persistent: args.persistent !== undefined ? Boolean(args.persistent) : true,
              color: args.color ? String(args.color) : undefined,
              group: args.group ? String(args.group) : undefined,
            });
            sendResult({ content: [{ type: 'text', text: JSON.stringify(c, null, 2) }] });
            return;
          }
          if (name === 'browser_container_get') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.getContainer(String(args.containerId ?? '')), null, 2) }] });
            return;
          }
          if (name === 'browser_container_update') {
            const updated = bridge.updateContainer(
              String(args.containerId ?? ''),
              (args.patch as Partial<ContainerConfig>) || {}
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }] });
            return;
          }
          if (name === 'browser_container_activate') {
            const ok = bridge.activateContainer(String(args.containerId ?? ''));
            sendResult({ content: [{ type: 'text', text: ok ? 'Activated container' : 'Container not found' }] });
            return;
          }
          if (name === 'browser_container_suspend') {
            const ok = bridge.suspendContainer(String(args.containerId ?? ''));
            sendResult({ content: [{ type: 'text', text: ok ? 'Suspended container' : 'Container not found' }] });
            return;
          }
          if (name === 'browser_container_destroy') {
            const ok = await bridge.destroyContainer(String(args.containerId ?? ''));
            sendResult({ content: [{ type: 'text', text: ok ? 'Destroyed container' : 'Cannot destroy default/missing container' }] });
            return;
          }
          if (name === 'browser_container_tabs') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.listContainerTabs(String(args.containerId ?? '')), null, 2) }] });
            return;
          }
          if (name === 'browser_container_run_workflow') {
            const rep = await bridge.runWorkflowInContainer(String(args.workflowId ?? ''), String(args.containerId ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(rep, null, 2) }] });
            return;
          }
          if (name === 'browser_container_resources') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(bridge.getContainerResources(), null, 2) }] });
            return;
          }
          if (name === 'browser_container_compare') {
            const cmp = await bridge.compareEnvironments(String(args.leftTabId ?? ''), String(args.rightTabId ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(cmp, null, 2) }] });
            return;
          }
          if (name === 'data_workspaces_list') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(loadDataWorkspaces(), null, 2) }] });
            return;
          }
          if (name === 'data_workspace_create') {
            const ws = createDataWorkspace(String(args.name ?? 'Workspace'), String(args.description ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(ws, null, 2) }] });
            return;
          }
          if (name === 'data_databases_list') {
            const { ws } = resolveDb(String(args.workspace ?? 'Research'));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(ws.databases, null, 2) }] });
            return;
          }
          if (name === 'data_tables_list') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const tables = await inspectDatabase(db.filePath);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(tables, null, 2) }] });
            return;
          }
          if (name === 'data_table_schema') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const tables = await inspectDatabase(db.filePath);
            const tbl = tables.find((t) => t.name === String(args.table ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(tbl ?? null, null, 2) }] });
            return;
          }
          if (name === 'data_query_execute') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const res = await executeSql(db.filePath, String(args.sql ?? ''), db.engine, { explain: Boolean(args.explain) });
            sendResult({ content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] });
            return;
          }
          if (name === 'data_query_cancel') {
            const ok = cancelDataJob(String(args.jobId ?? ''));
            sendResult({ content: [{ type: 'text', text: ok ? 'Cancelled' : 'Job not active' }] });
            return;
          }
          if (name === 'data_import') {
            const out = await addToDataWorkspace(
              String(args.workspace ?? 'Research'),
              args.database ? String(args.database) : '',
              String(args.table ?? 'imported'),
              Array.isArray(args.records) ? (args.records as Array<Record<string, unknown>>) : [],
              (String(args.mode ?? 'append') as DataImportMode)
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'data_export') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const out = await exportFromDatabase(
              db.filePath,
              String(args.format ?? 'csv') as DataExportFormat,
              String(args.outPath ?? ''),
              { table: args.table ? String(args.table) : undefined, sql: args.sql ? String(args.sql) : undefined }
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'data_profile') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const prof = await profileTable(db.filePath, String(args.table ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(prof, null, 2) }] });
            return;
          }
          if (name === 'data_transform') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const out = await runPythonTransform(db.filePath, String(args.code ?? ''), {
              table: String(args.table ?? ''),
              targetTable: args.targetTable ? String(args.targetTable) : undefined,
            });
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'data_compare') {
            const { ws } = resolveDb(String(args.workspace ?? 'Research'));
            const diff = await diffDatasetSnapshots(
              ws.id,
              String(args.snapIdA ?? ''),
              String(args.snapIdB ?? ''),
              args.keyCol ? String(args.keyCol) : undefined
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(diff, null, 2) }] });
            return;
          }
          if (name === 'data_pipeline_run') {
            const { ws } = resolveDb(String(args.workspace ?? 'Research'));
            const out = await runDataPipeline(ws.id, String(args.pipelineId ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'data_pipeline_status') {
            const { ws } = resolveDb(String(args.workspace ?? 'Research'));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(ws.pipelines, null, 2) }] });
            return;
          }
          if (name === 'data_report_generate') {
            const { db } = resolveDb(String(args.workspace ?? 'Research'), args.database ? String(args.database) : undefined);
            const out = await generateReportFile(
              db.filePath,
              String(args.title ?? 'Rosera Report'),
              '',
              String(args.sql ?? ''),
              (String(args.format ?? 'html') as 'html' | 'markdown' | 'pdf'),
              String(args.outPath ?? '')
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
            return;
          }
          if (name === 'workflow_list') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(loadVisualWorkflows(), null, 2) }] });
            return;
          }
          if (name === 'workflow_get') {
            const needle = String(args.workflowId ?? '');
            const wf = loadVisualWorkflows().find((w) => w.id === needle || w.name.toLowerCase() === needle.toLowerCase()) ?? null;
            sendResult({ content: [{ type: 'text', text: JSON.stringify(wf, null, 2) }] });
            return;
          }
          if (name === 'workflow_create' || name === 'workflow_update') {
            const wf = args.workflow as VisualWorkflowDefinition;
            const list = upsertVisualWorkflow(wf);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(list[0], null, 2) }] });
            return;
          }
          if (name === 'workflow_validate') {
            const wf = loadVisualWorkflows().find((w) => w.id === String(args.workflowId ?? ''));
            sendResult({ content: [{ type: 'text', text: JSON.stringify(wf ? validateVisualWorkflow(wf) : { valid: false, errors: ['Not found'], warnings: [] }, null, 2) }] });
            return;
          }
          if (name === 'workflow_nodes_list') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(listNodeManifests(), null, 2) }] });
            return;
          }
          if (name === 'workflow_node_schema') {
            sendResult({ content: [{ type: 'text', text: JSON.stringify(getNodeManifest(String(args.type ?? '')) ?? null, null, 2) }] });
            return;
          }
          if (name === 'workflow_execute' || name === 'workflow_execute_node') {
            const needle = String(args.workflowId ?? '');
            const wf = loadVisualWorkflows().find((w) => w.id === needle || w.name.toLowerCase() === needle.toLowerCase());
            if (!wf || !bridge.getWorkflowHostBridge) {
              sendResult({ isError: true, content: [{ type: 'text', text: 'Workflow not found.' }] });
              return;
            }
            const rep = await runVisualWorkflow(
              wf,
              {
                targetTabId: bridge.getActiveTabId(),
                inputVariables: (args.variables as Record<string, unknown>) || {},
                onlyNodeId: name === 'workflow_execute_node' ? String(args.nodeId ?? '') : undefined,
              },
              bridge.getWorkflowHostBridge()
            );
            sendResult({ content: [{ type: 'text', text: JSON.stringify(rep, null, 2) }] });
            return;
          }
          if (name === 'workflow_pause') {
            pauseVisualWorkflow(String(args.executionId ?? ''));
            sendResult({ content: [{ type: 'text', text: 'Paused' }] });
            return;
          }
          if (name === 'workflow_resume') {
            resumeVisualWorkflow(String(args.executionId ?? ''));
            sendResult({ content: [{ type: 'text', text: 'Resumed' }] });
            return;
          }
          if (name === 'workflow_cancel') {
            cancelVisualWorkflow(String(args.executionId ?? ''));
            sendResult({ content: [{ type: 'text', text: 'Cancelled' }] });
            return;
          }
          if (name === 'workflow_execution_status' || name === 'workflow_execution_logs' || name === 'workflow_execution_output') {
            const eid = String(args.executionId ?? '');
            const rep = getActiveVisualExecution(eid) ?? loadVisualReports().find((r) => r.executionId === eid) ?? null;
            const payload =
              name === 'workflow_execution_logs'
                ? rep?.logs ?? []
                : name === 'workflow_execution_output'
                ? rep?.nodeOutputs ?? {}
                : rep;
            sendResult({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] });
            return;
          }
          if (name === 'workflow_export') {
            const wf = loadVisualWorkflows().find((w) => w.id === String(args.workflowId ?? '')) ?? null;
            sendResult({ content: [{ type: 'text', text: JSON.stringify(wf, null, 2) }] });
            return;
          }
          if (name === 'workflow_import') {
            const parsed = JSON.parse(String(args.json ?? '{}')) as VisualWorkflowDefinition;
            const list = upsertVisualWorkflow(parsed);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(list[0], null, 2) }] });
            return;
          }

          if (!wc) {
            sendResult({
              isError: true,
              content: [{ type: 'text', text: 'Active tab is an internal Rosera page.' }],
            });
            return;
          }

          if (name === 'browser_snapshot') {
            const snap = await takeSnapshot(wc);
            sendResult({ content: [{ type: 'text', text: JSON.stringify(snap, null, 2) }] });
            return;
          }
          if (name === 'browser_click') {
            const out = await clickTarget(wc, String(args.target ?? ''));
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_fill') {
            const out = await fillTarget(wc, String(args.target ?? ''), String(args.value ?? ''));
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_press_key') {
            const out = await pressKey(
              wc,
              String(args.key ?? 'Enter'),
              args.target ? String(args.target) : undefined
            );
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_select_option') {
            const out = await selectOption(wc, String(args.target ?? ''), String(args.value ?? ''));
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_wait_for') {
            const out = await waitForSelector(
              wc,
              String(args.selector ?? ''),
              typeof args.timeout === 'number' ? args.timeout : 8
            );
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_evaluate') {
            const out = await evaluateJS(wc, String(args.expression ?? ''));
            sendResult({ content: [{ type: 'text', text: out }] });
            return;
          }
          if (name === 'browser_screenshot') {
            const img = await wc.capturePage();
            sendResult({
              content: [{ type: 'image', data: img.toPNG().toString('base64'), mimeType: 'image/png' }],
            });
            return;
          }
          if (name === 'browser_pdf') {
            const pdf = await wc.printToPDF({ printBackground: true });
            sendResult({
              content: [{ type: 'text', text: pdf.toString('base64') }],
            });
            return;
          }

          sendError(-32601, `Unknown tool: ${name}`);
          return;
        }

        sendError(-32601, `Unknown method: ${rpc.method}`);
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      }
    });
  });

  server.listen(port, '127.0.0.1');
  server.on('error', () => {
    // ignore if port already bound by another instance
  });
  return server;
}
