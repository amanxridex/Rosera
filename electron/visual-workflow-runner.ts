import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { callNemotronAgent } from './agent';
import { clickTarget, fillTarget, waitForSelector } from './browser-ops';
import {
  addToDataWorkspace,
  executeSql,
  generateReportFile,
  profileTable,
  resolveDb,
  runPythonTransform,
} from './data-engine';
import { evaluateConditionSafe, interpolateTemplateString, type ExpressionContext } from './expression-eval';
import { exportDatasetToFile, loadExtractionTemplates, runExtractionJob } from './extraction-engine';
import { BUILTIN_VISUAL_TEMPLATES, listNodeManifests } from './node-registry';
import { executeReplayRequest } from './replay-engine';
import { buildSelectorExtractJS, EXTRACT_LINKS_JS } from './scraper';
import type {
  GraphNode,
  TriggerKind,
  VisualExecutionReport,
  VisualWorkflowDefinition,
  WebhookLogEntry,
} from './visual-workflow-types';
import type { WorkflowHostBridge } from './workflow-engine';

function workflowsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-visual-workflows.json');
}

function reportsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-visual-reports.json');
}

function webhookLogsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-webhook-logs.json');
}

export function loadVisualWorkflows(): VisualWorkflowDefinition[] {
  try {
    const raw = fs.readFileSync(workflowsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as VisualWorkflowDefinition[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // first run
  }
  saveVisualWorkflows(BUILTIN_VISUAL_TEMPLATES);
  return [...BUILTIN_VISUAL_TEMPLATES];
}

export function saveVisualWorkflows(list: VisualWorkflowDefinition[]): void {
  fs.writeFileSync(workflowsPath(), JSON.stringify(list, null, 2), 'utf-8');
}

export function upsertVisualWorkflow(wf: VisualWorkflowDefinition): VisualWorkflowDefinition[] {
  const list = loadVisualWorkflows().filter((w) => w.id !== wf.id);
  const next = [{ ...wf, version: (wf.version || 0) + 1, updatedAt: new Date().toISOString() }, ...list];
  saveVisualWorkflows(next);
  return next;
}

export function deleteVisualWorkflow(id: string): VisualWorkflowDefinition[] {
  const next = loadVisualWorkflows().filter((w) => w.id !== id);
  saveVisualWorkflows(next);
  return next;
}

export function loadVisualReports(): VisualExecutionReport[] {
  try {
    const raw = fs.readFileSync(reportsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as VisualExecutionReport[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveVisualReport(rep: VisualExecutionReport): void {
  const list = loadVisualReports().filter((r) => r.executionId !== rep.executionId);
  list.unshift(rep);
  if (list.length > 60) list.length = 60;
  fs.writeFileSync(reportsPath(), JSON.stringify(list, null, 2), 'utf-8');
}

export function loadWebhookLogs(): WebhookLogEntry[] {
  try {
    const raw = fs.readFileSync(webhookLogsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as WebhookLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordWebhookLog(entry: WebhookLogEntry): void {
  const list = loadWebhookLogs();
  list.unshift(entry);
  if (list.length > 100) list.length = 100;
  fs.writeFileSync(webhookLogsPath(), JSON.stringify(list, null, 2), 'utf-8');
}

interface ExecControl {
  paused: boolean;
  cancelled: boolean;
  stepOnce: boolean;
  report: VisualExecutionReport;
}

const activeExecutions = new Map<string, ExecControl>();

export function pauseVisualWorkflow(executionId: string): void {
  const ctrl = activeExecutions.get(executionId);
  if (ctrl) {
    ctrl.paused = true;
    ctrl.report.status = 'paused';
  }
}

export function resumeVisualWorkflow(executionId: string): void {
  const ctrl = activeExecutions.get(executionId);
  if (ctrl) {
    ctrl.paused = false;
    ctrl.stepOnce = false;
    ctrl.report.status = 'running';
  }
}

export function stepVisualWorkflow(executionId: string): void {
  const ctrl = activeExecutions.get(executionId);
  if (ctrl) {
    ctrl.stepOnce = true;
    ctrl.paused = false;
  }
}

export function cancelVisualWorkflow(executionId: string): void {
  const ctrl = activeExecutions.get(executionId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.paused = false;
    ctrl.report.status = 'cancelled';
  }
}

export function getActiveVisualExecution(executionId: string): VisualExecutionReport | null {
  return activeExecutions.get(executionId)?.report ?? null;
}

async function executeNodeImpl(
  node: GraphNode,
  upstreamValues: unknown[],
  ctx: ExpressionContext,
  stateRef: { tabId: string | null },
  bridge: WorkflowHostBridge,
  triggerPayload?: unknown
): Promise<{ output: unknown; branch?: 'true' | 'false' }> {
  const cfg = node.config;
  const s = (k: string, def = '') => interpolateTemplateString(String(cfg[k] ?? def), ctx);
  const firstUpstream = upstreamValues.length > 0 ? upstreamValues[0] : undefined;
  const wc = stateRef.tabId ? bridge.getWebContents(stateRef.tabId) : null;

  switch (node.type) {
    case 'trigger_manual':
    case 'trigger_interval':
      return { output: triggerPayload ?? { startedAt: ctx.workflow.started_at } };
    case 'trigger_webhook':
      return { output: triggerPayload ?? {} };

    case 'browser_open_tab': {
      const url = s('url', 'https://example.com');
      const cid = s('containerId') || undefined;
      const tid = await bridge.createTab(url, cid);
      stateRef.tabId = tid;
      return { output: tid };
    }
    case 'browser_navigate': {
      if (!stateRef.tabId) throw new Error('No active browser tab');
      const url = s('url');
      await bridge.navigateTab(stateRef.tabId, url);
      return { output: url };
    }
    case 'browser_click': {
      if (!wc) throw new Error('No live tab WebContents');
      return { output: await clickTarget(wc, s('selector')) };
    }
    case 'browser_fill': {
      if (!wc) throw new Error('No live tab WebContents');
      return { output: await fillTarget(wc, s('selector'), s('value')) };
    }
    case 'browser_wait': {
      if (!wc) throw new Error('No live tab WebContents');
      return { output: await waitForSelector(wc, s('selector'), Number(cfg.timeoutSec ?? 8) * 1000) };
    }
    case 'browser_extract_text': {
      if (!wc) throw new Error('No live tab WebContents');
      const sel = s('selector', 'body');
      const txt = await wc.executeJavaScript(
        `document.querySelector(${JSON.stringify(sel)})?.innerText || document.body?.innerText || ''`
      );
      return { output: String(txt ?? '') };
    }
    case 'browser_screenshot': {
      if (!wc) throw new Error('No live tab WebContents');
      const img = await wc.capturePage();
      return { output: img.toDataURL() };
    }
    case 'browser_pdf': {
      if (!wc) throw new Error('No live tab WebContents');
      const pdf = await wc.printToPDF({ printBackground: true });
      const outPath = s('outPath');
      if (outPath) fs.writeFileSync(outPath, pdf);
      return { output: { bytes: pdf.length, outPath: outPath || undefined } };
    }

    case 'api_http_request': {
      let headersObj: Record<string, string> = {};
      try {
        headersObj = JSON.parse(s('headersJson', '{}'));
      } catch {
        headersObj = {};
      }
      const res = await executeReplayRequest(
        `vwf-${Date.now().toString(36)}`,
        {
          id: node.id,
          name: node.label,
          method: (s('method', 'GET').toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'),
          url: s('url'),
          params: [],
          headers: Object.entries(headersObj).map(([key, value], idx) => ({ id: `h-${idx}`, key, value, enabled: true })),
          cookies: [],
          bodyMode: s('body') ? 'text' : 'none',
          bodyText: s('body'),
          graphqlVariables: '{}',
          formRows: [],
          followRedirects: true,
          timeoutMs: node.timeoutMs || 15000,
          useSessionAuth: Boolean(s('containerId')),
          assertions: [],
        },
        null
      );
      let parsedBody: unknown = res.bodyText;
      try {
        parsedBody = JSON.parse(res.bodyText);
      } catch {
        // keep text
      }
      return { output: { statusCode: res.statusCode, ok: res.ok, headers: res.headers, body: parsedBody } };
    }
    case 'api_assert': {
      const resp = (firstUpstream as { statusCode?: number; body?: unknown }) || {};
      const expected = Number(cfg.expectedStatus ?? 200);
      if (resp.statusCode !== expected) {
        throw new Error(`Expected HTTP ${expected}, got ${resp.statusCode}`);
      }
      const substr = s('containsText');
      if (substr && !JSON.stringify(resp.body ?? '').includes(substr)) {
        throw new Error(`Response body missing "${substr}"`);
      }
      return { output: true };
    }

    case 'extract_selector': {
      if (!wc) throw new Error('No live tab WebContents');
      const raw = await wc.executeJavaScript(buildSelectorExtractJS(s('selector')));
      return { output: raw };
    }
    case 'extract_links': {
      if (!wc) throw new Error('No live tab WebContents');
      const raw = await wc.executeJavaScript(EXTRACT_LINKS_JS);
      return { output: raw };
    }
    case 'extract_template': {
      const needle = s('templateId');
      const tpl = loadExtractionTemplates().find(
        (t) => t.id === needle || t.name.toLowerCase() === needle.toLowerCase()
      );
      if (!tpl) throw new Error(`Extraction template "${needle}" not found`);
      const job = await runExtractionJob(
        tpl,
        { targetWc: wc, maxPagesOverride: Number(cfg.maxPages || 3) },
        () => {}
      );
      return { output: job.records };
    }
    case 'extract_python_deep': {
      if (!wc) throw new Error('No live tab WebContents');
      return { output: await bridge.runPythonExtractor(wc) };
    }

    case 'db_execute_sql': {
      const { db } = resolveDb(s('workspace', 'Research'), s('database') || undefined);
      const res = await executeSql(db.filePath, s('sql'), db.engine);
      if (!res.ok) throw new Error(res.error || 'SQL error');
      return { output: res.rows };
    }
    case 'db_insert_records': {
      const rows = Array.isArray(firstUpstream)
        ? (firstUpstream as Array<Record<string, unknown>>)
        : firstUpstream && typeof firstUpstream === 'object'
        ? [firstUpstream as Record<string, unknown>]
        : [];
      const res = await addToDataWorkspace(
        s('workspace', 'Research'),
        s('database', 'main'),
        s('table', 'workflow_records'),
        rows,
        (s('mode', 'append') as 'append' | 'replace' | 'upsert'),
        s('uniqueKey') || undefined
      );
      return { output: res };
    }
    case 'db_profile': {
      const { db } = resolveDb(s('workspace', 'Research'));
      return { output: await profileTable(db.filePath, s('table', 'workflow_records')) };
    }
    case 'db_generate_report': {
      const { db } = resolveDb(s('workspace', 'Research'));
      const out = await generateReportFile(
        db.filePath,
        s('title', 'Workflow Report'),
        '',
        s('sql', 'SELECT * FROM workflow_records LIMIT 100;'),
        (s('format', 'html') as 'html' | 'markdown' | 'pdf'),
        s('outPath')
      );
      if (!out.ok) throw new Error(out.error || 'Report failed');
      return { output: out };
    }

    case 'script_python': {
      const { db } = resolveDb(s('workspace', 'Research'));
      const res = await runPythonTransform(db.filePath, s('code'), {
        table: s('table'),
        targetTable: s('targetTable') || undefined,
      });
      if (!res.ok) throw new Error(res.error || 'Python transform failed');
      return { output: res.rows ?? [] };
    }

    case 'container_create': {
      if (!bridge.createContainer) throw new Error('Container creation unavailable');
      return { output: bridge.createContainer(s('name', 'Workflow Container'), Boolean(cfg.persistent)) };
    }
    case 'container_destroy': {
      const cid = s('containerId') || String(firstUpstream ?? '');
      if (cid && bridge.destroyContainer) await bridge.destroyContainer(cid);
      return { output: true };
    }

    case 'logic_if': {
      const passed = evaluateConditionSafe(s('condition', 'true'), ctx);
      return { output: firstUpstream ?? passed, branch: passed ? 'true' : 'false' };
    }
    case 'logic_delay': {
      const ms = Math.min(30_000, Math.max(0, Number(cfg.ms ?? 500)));
      await new Promise((r) => setTimeout(r, ms));
      return { output: firstUpstream ?? ms };
    }
    case 'logic_merge': {
      return { output: upstreamValues };
    }

    case 'transform_json_parse': {
      const raw = s('inputExpr') || String(firstUpstream ?? '{}');
      return { output: JSON.parse(raw) };
    }
    case 'transform_dedupe': {
      const list = Array.isArray(firstUpstream) ? firstUpstream : [];
      const keyField = s('keyField');
      const seen = new Set<string>();
      const out: unknown[] = [];
      for (const item of list) {
        const k =
          keyField && item && typeof item === 'object'
            ? String((item as Record<string, unknown>)[keyField] ?? '')
            : JSON.stringify(item);
        if (!seen.has(k)) {
          seen.add(k);
          out.push(item);
        }
      }
      return { output: out };
    }
    case 'transform_filter': {
      const list = Array.isArray(firstUpstream) ? firstUpstream : [];
      const field = s('field');
      const contains = s('contains').toLowerCase();
      return {
        output: list.filter((item) => {
          if (!item || typeof item !== 'object') return false;
          const val = String((item as Record<string, unknown>)[field] ?? '').toLowerCase();
          return !contains || val.includes(contains);
        }),
      };
    }

    case 'agent_summarize':
    case 'agent_extract_json': {
      const prompt = `${s('instruction')}\n\nInput:\n${JSON.stringify(firstUpstream ?? '').slice(0, 8000)}`;
      const res = await callNemotronAgent([{ role: 'user', content: prompt }], {
        url: wc?.getURL() ?? '',
        title: wc?.getTitle() ?? '',
        markdown: '',
        interactiveElements: '',
        recentApis: [],
      });
      if (!res.ok) throw new Error(res.error || 'Agent call failed');
      if (node.type === 'agent_extract_json') {
        try {
          const match = res.content.match(/```json\s*([\s\S]*?)```/) || [null, res.content];
          return { output: JSON.parse(match[1] || res.content) };
        } catch {
          return { output: res.content };
        }
      }
      return { output: res.content };
    }

    case 'file_read': {
      const txt = fs.readFileSync(s('filePath'), 'utf-8');
      return { output: txt };
    }
    case 'file_write': {
      const fp = s('filePath');
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      const data = typeof firstUpstream === 'string' ? firstUpstream : JSON.stringify(firstUpstream, null, 2);
      fs.writeFileSync(fp, data, 'utf-8');
      return { output: fp };
    }
    case 'file_export_xlsx': {
      const rows = Array.isArray(firstUpstream) ? (firstUpstream as Array<Record<string, unknown>>) : [];
      const fp = s('filePath');
      const res = await exportDatasetToFile(
        rows,
        (s('format', 'xlsx') as 'csv' | 'json' | 'jsonl' | 'xlsx' | 'sqlite' | 'markdown'),
        fp
      );
      if (!res.ok) throw new Error(res.error || 'Export failed');
      return { output: fp };
    }

    default:
      throw new Error(`Unsupported node type: ${node.type}`);
  }
}

export async function runVisualWorkflow(
  wf: VisualWorkflowDefinition,
  options: {
    targetTabId: string | null;
    triggerKind?: TriggerKind;
    triggerPayload?: unknown;
    inputVariables?: Record<string, unknown>;
    fromNodeId?: string;
    onlyNodeId?: string;
  },
  bridge: WorkflowHostBridge,
  onUpdate?: (report: VisualExecutionReport) => void
): Promise<VisualExecutionReport> {
  const execId = `vexec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const report: VisualExecutionReport = {
    executionId: execId,
    workflowId: wf.id,
    workflowName: wf.name,
    triggerKind: options.triggerKind ?? 'manual',
    status: 'running',
    startedAt,
    durationMs: 0,
    nodeStates: {},
    nodeOutputs: {},
    nodeErrors: {},
    nodeDurations: {},
    logs: [],
    variables: { ...wf.variables, ...(options.inputVariables ?? {}) },
  };
  for (const n of wf.nodes) report.nodeStates[n.id] = 'pending';

  const ctrl: ExecControl = { paused: false, cancelled: false, stepOnce: false, report };
  activeExecutions.set(execId, ctrl);
  onUpdate?.(report);

  const ctx: ExpressionContext = {
    nodes: {},
    variables: report.variables,
    workflow: { id: wf.id, name: wf.name, started_at: startedAt },
  };
  const stateRef = { tabId: options.targetTabId ?? bridge.getActiveTabId() };
  const nodeMap = new Map(wf.nodes.map((n) => [n.id, n]));
  const completedSet = new Set<string>();
  const skippedSet = new Set<string>();

  try {
    if (options.onlyNodeId) {
      const single = nodeMap.get(options.onlyNodeId);
      if (!single) throw new Error('Node not found');
      report.nodeStates[single.id] = 'running';
      onUpdate?.(report);
      const t0 = Date.now();
      const out = await executeNodeImpl(single, [], ctx, stateRef, bridge, options.triggerPayload);
      report.nodeStates[single.id] = 'completed';
      report.nodeOutputs[single.id] = out.output;
      report.nodeDurations[single.id] = Date.now() - t0;
      report.status = 'completed';
      report.endedAt = new Date().toISOString();
      report.durationMs = Date.now() - startMs;
      saveVisualReport(report);
      onUpdate?.(report);
      return report;
    }

    const activeEdges = wf.edges.filter((e) => nodeMap.has(e.sourceNodeId) && nodeMap.has(e.targetNodeId));
    const maxConcurrency = Math.max(1, wf.maxConcurrency || 3);

    while (!ctrl.cancelled) {
      while (ctrl.paused && !ctrl.cancelled) {
        await new Promise((r) => setTimeout(r, 120));
      }
      if (ctrl.cancelled) break;

      const readyNodes = wf.nodes.filter((n) => {
        if (completedSet.has(n.id) || skippedSet.has(n.id) || report.nodeStates[n.id] === 'failed') return false;
        if (n.disabled) {
          skippedSet.add(n.id);
          report.nodeStates[n.id] = 'skipped';
          return false;
        }
        const incoming = activeEdges.filter((e) => e.targetNodeId === n.id);
        if (incoming.length === 0) return true;
        const allIncomingSettled = incoming.every(
          (e) => completedSet.has(e.sourceNodeId) || skippedSet.has(e.sourceNodeId)
        );
        if (!allIncomingSettled) return false;
        // If every incoming edge comes from a skipped node or untaken branch, skip this node too
        const anyActiveIncoming = incoming.some((e) => completedSet.has(e.sourceNodeId));
        if (!anyActiveIncoming) {
          skippedSet.add(n.id);
          report.nodeStates[n.id] = 'skipped';
          return false;
        }
        return true;
      });

      if (readyNodes.length === 0) break;

      const batch = readyNodes.slice(0, maxConcurrency);
      await Promise.all(
        batch.map(async (node) => {
          if (node.breakpoint) {
            ctrl.paused = true;
            report.status = 'paused';
            report.nodeStates[node.id] = 'paused';
            onUpdate?.(report);
            while (ctrl.paused && !ctrl.cancelled) {
              await new Promise((r) => setTimeout(r, 120));
            }
            if (ctrl.cancelled) return;
          }

          const incomingEdges = activeEdges.filter(
            (e) => e.targetNodeId === node.id && completedSet.has(e.sourceNodeId)
          );
          const upstreamVals = incomingEdges.map((e) => report.nodeOutputs[e.sourceNodeId]);

          let attempts = 0;
          const maxAttempts = 1 + Math.max(0, node.retries || 0);
          while (attempts < maxAttempts && !ctrl.cancelled) {
            attempts++;
            report.nodeStates[node.id] = attempts > 1 ? 'retrying' : 'running';
            onUpdate?.(report);
            const t0 = Date.now();
            try {
              const res = await executeNodeImpl(node, upstreamVals, ctx, stateRef, bridge, options.triggerPayload);
              report.nodeStates[node.id] = 'completed';
              report.nodeOutputs[node.id] = res.output;
              report.nodeDurations[node.id] = Date.now() - t0;
              ctx.nodes[node.id] = { output: res.output };
              completedSet.add(node.id);
              report.logs.push(`[OK] ${node.label} (${report.nodeDurations[node.id]}ms)`);

              // Route conditional branches
              if (res.branch) {
                for (const edge of activeEdges.filter((e) => e.sourceNodeId === node.id)) {
                  if (edge.sourcePort !== res.branch) {
                    skippedSet.add(edge.targetNodeId);
                    report.nodeStates[edge.targetNodeId] = 'skipped';
                  }
                }
              }
              break;
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              if (attempts < maxAttempts) {
                await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempts - 1)));
                continue;
              }
              report.nodeDurations[node.id] = Date.now() - t0;
              report.nodeErrors[node.id] = msg;
              report.logs.push(`[FAIL] ${node.label}: ${msg}`);
              if (node.onError === 'skip' || node.onError === 'continue' || node.onError === 'fallback') {
                report.nodeStates[node.id] = 'failed';
                report.nodeOutputs[node.id] = node.fallbackValue ?? null;
                ctx.nodes[node.id] = { output: report.nodeOutputs[node.id] };
                completedSet.add(node.id);
              } else {
                report.nodeStates[node.id] = 'failed';
                report.status = 'failed';
                ctrl.cancelled = true;
              }
            }
          }
          onUpdate?.(report);
        })
      );

      if (ctrl.stepOnce) {
        ctrl.stepOnce = false;
        ctrl.paused = true;
        report.status = 'paused';
        onUpdate?.(report);
      }
    }

    if (report.status === 'running') {
      report.status = ctrl.cancelled ? 'cancelled' : 'completed';
    }
  } finally {
    report.endedAt = new Date().toISOString();
    report.durationMs = Date.now() - startMs;
    activeExecutions.delete(execId);
    saveVisualReport(report);
    onUpdate?.(report);
  }
  return report;
}

export async function generateWorkflowFromNaturalLanguage(
  instruction: string
): Promise<{ ok: boolean; workflow?: VisualWorkflowDefinition; error?: string }> {
  const manifests = listNodeManifests()
    .map((m) => `${m.type} (${m.label}): config [${m.configSchema.map((c) => c.key).join(', ')}]`)
    .join('\n');

  const prompt = `Convert this automation instruction into a Rosera VisualWorkflowDefinition JSON (schemaVersion: "2.0").
Use ONLY these exact node types:
${manifests}

Instruction: "${instruction}"

Output ONLY valid JSON inside \`\`\`json ... \`\`\` with fields: name, description, variables, nodes ([{id,type,label,x,y,config,timeoutMs:15000,retries:0,onError:"stop"}]), edges ([{id,sourceNodeId,sourcePort,targetNodeId,targetPort}]).`;

  const res = await callNemotronAgent([{ role: 'user', content: prompt }], {
    url: '',
    title: 'Rosera Visual Automation Builder',
    markdown: '',
    interactiveElements: '',
    recentApis: [],
  });
  if (!res.ok) return { ok: false, error: res.error };

  try {
    const match = res.content.match(/```json\s*([\s\S]*?)```/) || [null, res.content];
    const parsed = JSON.parse(match[1] || res.content) as Partial<VisualWorkflowDefinition>;
    const now = new Date().toISOString();
    const wf: VisualWorkflowDefinition = {
      schemaVersion: '2.0',
      id: `vwf-${Date.now().toString(36)}`,
      name: parsed.name || 'AI Generated Workflow',
      description: parsed.description || instruction,
      folder: 'AI Generated',
      tags: ['ai'],
      favorite: false,
      version: 1,
      variables: parsed.variables || {},
      triggers: [{ id: 'tr-1', kind: 'manual', enabled: true, config: {}, cooldownMs: 0 }],
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      groups: [],
      notes: [],
      maxConcurrency: 3,
      createdAt: now,
      updatedAt: now,
    };
    return { ok: true, workflow: wf };
  } catch (err) {
    return { ok: false, error: `Could not parse generated workflow: ${String(err)}` };
  }
}
