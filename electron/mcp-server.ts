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
