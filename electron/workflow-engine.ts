import { app, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { executeReplayRequest } from './replay-engine';
import type { ReplayRequest } from './replay-types';
import { buildSelectorExtractJS, EXTRACT_LINKS_JS, HTML_TO_MARKDOWN_JS } from './scraper';
import { loadExtractionTemplates, runExtractionJob } from './extraction-engine';
import { addToDataWorkspace, executeSql, resolveDb, runDataPipeline } from './data-engine';
import type {
  RecorderState,
  StepExecutionLog,
  TargetLocator,
  WaitCondition,
  WorkflowDefinition,
  WorkflowExecutionReport,
  WorkflowStep,
} from './workflow-types';

export interface WorkflowHostBridge {
  getWebContents: (tabId: string) => WebContents | null;
  getActiveTabId: () => string | null;
  createTab: (url: string, containerId?: string) => Promise<string>;
  createContainer?: (name: string, persistent: boolean) => string;
  destroyContainer?: (containerId: string) => Promise<void>;
  activateTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  navigateTab: (tabId: string, url: string) => Promise<void>;
  getRecentNetwork: (tabId: string) => Array<{ url: string; statusCode: number | null }>;
  runPythonExtractor: (wc: WebContents) => Promise<unknown>;
  onRecorderUpdate?: (state: RecorderState) => void;
  onExecutionUpdate?: (report: WorkflowExecutionReport) => void;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================================
// Recorder State & Event Ingestion
// ============================================================================
const recorder: RecorderState = {
  status: 'idle',
  startedAt: null,
  durationMs: 0,
  actionCount: 0,
  steps: [],
};

const tabAliasMap = new Map<string, string>();

function getTabAlias(tabId: string): string {
  if (tabAliasMap.has(tabId)) return tabAliasMap.get(tabId)!;
  const alias = tabAliasMap.size === 0 ? 'main' : `tab${tabAliasMap.size + 1}`;
  tabAliasMap.set(tabId, alias);
  return alias;
}

export function getRecorderState(): RecorderState {
  return {
    ...recorder,
    durationMs:
      recorder.status === 'recording' && recorder.startedAt
        ? Date.now() - recorder.startedAt
        : recorder.durationMs,
    steps: recorder.steps.map((s) => ({ ...s })),
  };
}

export function startRecording(initialTabId: string | null, initialUrl?: string): RecorderState {
  tabAliasMap.clear();
  recorder.status = 'recording';
  recorder.startedAt = Date.now();
  recorder.durationMs = 0;
  recorder.steps = [];
  recorder.actionCount = 0;

  if (initialTabId) {
    const alias = getTabAlias(initialTabId);
    if (initialUrl && !initialUrl.startsWith('rosera://')) {
      recorder.steps.push({
        id: uid('step'),
        name: `Navigate to ${initialUrl}`,
        type: 'navigate',
        enabled: true,
        tabAlias: alias,
        value: initialUrl,
        onError: 'stop',
        retries: 0,
        delayAfterMs: 0,
        timeoutMs: 15000,
        timestamp: Date.now(),
      });
      recorder.actionCount = 1;
    }
  }
  return getRecorderState();
}

export function pauseRecording(): RecorderState {
  if (recorder.status === 'recording' && recorder.startedAt) {
    recorder.durationMs += Date.now() - recorder.startedAt;
    recorder.status = 'paused';
  }
  return getRecorderState();
}

export function resumeRecording(): RecorderState {
  if (recorder.status === 'paused') {
    recorder.startedAt = Date.now();
    recorder.status = 'recording';
  }
  return getRecorderState();
}

export function stopRecording(): RecorderState {
  if (recorder.status === 'recording' && recorder.startedAt) {
    recorder.durationMs += Date.now() - recorder.startedAt;
  }
  recorder.status = 'idle';
  recorder.startedAt = null;
  return getRecorderState();
}

export function cancelRecording(): RecorderState {
  recorder.status = 'idle';
  recorder.startedAt = null;
  recorder.durationMs = 0;
  recorder.actionCount = 0;
  recorder.steps = [];
  tabAliasMap.clear();
  return getRecorderState();
}

export function recordBrowserEvent(raw: {
  type: WorkflowStep['type'];
  tabId: string;
  name?: string;
  url?: string;
  target?: TargetLocator;
  dropTarget?: TargetLocator;
  value?: string;
  timestamp?: number;
}): boolean {
  if (recorder.status !== 'recording') return false;
  const alias = getTabAlias(raw.tabId);

  // Deduplicate rapid consecutive inputs on the exact same selector
  const last = recorder.steps[recorder.steps.length - 1];
  if (
    raw.type === 'input' &&
    last &&
    last.type === 'input' &&
    last.tabAlias === alias &&
    last.target?.primary === raw.target?.primary
  ) {
    last.value = raw.value;
    last.timestamp = raw.timestamp ?? Date.now();
    return true;
  }

  // Deduplicate consecutive scrolls
  if (raw.type === 'scroll' && last && last.type === 'scroll' && last.tabAlias === alias) {
    last.value = raw.value;
    last.name = raw.name || last.name;
    last.timestamp = raw.timestamp ?? Date.now();
    return true;
  }

  recorder.steps.push({
    id: uid('step'),
    name: raw.name || `${raw.type}`,
    type: raw.type,
    enabled: true,
    tabAlias: alias,
    target: raw.target,
    dropTarget: raw.dropTarget,
    value: raw.value ?? raw.url,
    onError: 'stop',
    retries: 0,
    delayAfterMs: 0,
    timeoutMs: 10000,
    timestamp: raw.timestamp ?? Date.now(),
  });
  recorder.actionCount = recorder.steps.length;
  return true;
}

// ============================================================================
// Variable Interpolation & Condition Evaluation
// ============================================================================
export function interpolateVars(input: string, vars: Record<string, string>): string {
  if (!input) return input;
  return input.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : match
  );
}

function evalConditionExpr(expr: string, vars: Record<string, string>, pageUrl: string): boolean {
  const resolved = interpolateVars(expr.trim(), vars);
  if (!resolved) return false;
  if (resolved.includes('==')) {
    const [l, r] = resolved.split('==').map((s) => s.trim());
    return l === r;
  }
  if (resolved.includes('!=')) {
    const [l, r] = resolved.split('!=').map((s) => s.trim());
    return l !== r;
  }
  if (resolved.startsWith('url:')) {
    return pageUrl.includes(resolved.slice(4).trim());
  }
  return resolved === 'true' || resolved === '1';
}

// ============================================================================
// Intelligent Element Finder (Primary + Fallback Candidates + Shadow/Iframe)
// ============================================================================
function buildFindElementExpr(candidates: string[]): string {
  return `
  (() => {
    const selectors = ${JSON.stringify(candidates)};
    const queryInRoot = (root, sel) => {
      if (sel.startsWith('xpath=')) {
        const xp = sel.slice(6);
        try {
          const r = document.evaluate(xp, root, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
          return r.singleNodeValue;
        } catch { return null; }
      }
      if (sel.startsWith('text=')) {
        const needle = sel.slice(5).trim().toLowerCase();
        const all = root.querySelectorAll('button, a, [role="button"], label, span');
        for (const el of all) {
          if ((el.innerText || '').trim().toLowerCase().includes(needle)) return el;
        }
        return null;
      }
      try {
        const matches = root.querySelectorAll(sel);
        if (matches.length === 1) return matches[0];
        if (matches.length > 1) return { __ambiguous: matches.length, first: matches[0] };
      } catch {}
      return null;
    };

    const searchDeep = (root, sel) => {
      const direct = queryInRoot(root, sel);
      if (direct) return direct;
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) {
          const found = searchDeep(el.shadowRoot, sel);
          if (found) return found;
        }
      }
      return null;
    };

    for (const sel of selectors) {
      let found = searchDeep(document, sel);
      if (!found) {
        for (const frame of document.querySelectorAll('iframe')) {
          try {
            if (frame.contentDocument) {
              found = searchDeep(frame.contentDocument, sel);
              if (found) break;
            }
          } catch {}
        }
      }
      if (found) {
        if (found.__ambiguous) {
          // Only fall back to ambiguous match if no stricter selector matched
          continue;
        }
        return { ok: true, el: found, selector: sel };
      }
    }
    // Second pass allowing first of multiple if all candidates were ambiguous
    for (const sel of selectors) {
      const found = searchDeep(document, sel);
      if (found && found.__ambiguous) {
        return { ok: false, error: 'Ambiguous selector "' + sel + '" matched ' + found.__ambiguous + ' elements.' };
      }
    }
    return { ok: false, error: 'Element not found for any candidate selector.' };
  })()
  `;
}

async function waitForTargetReady(
  wc: WebContents,
  locator: TargetLocator,
  vars: Record<string, string>,
  requireVisible: boolean,
  timeoutMs: number
): Promise<string> {
  const candidates = [
    interpolateVars(locator.primary, vars),
    ...locator.candidates.map((c) => interpolateVars(c.value, vars)),
  ].filter(Boolean);

  const deadline = Date.now() + timeoutMs;
  let lastError = 'Element not found';

  while (Date.now() < deadline) {
    const res = (await wc
      .executeJavaScript(`
        (() => {
          const res = ${buildFindElementExpr(candidates)};
          if (!res.ok) return res;
          const el = res.el;
          ${
            requireVisible
              ? `const r = el.getBoundingClientRect();
                 const style = getComputedStyle(el);
                 if (r.width <= 0 || r.height <= 0 || style.visibility === 'hidden' || style.display === 'none') {
                   return { ok: false, error: 'Element found but not visible yet.' };
                 }`
              : ''
          }
          return { ok: true, selector: res.selector };
        })()
      `)
      .catch((e) => ({ ok: false, error: String(e) }))) as {
      ok: boolean;
      selector?: string;
      error?: string;
    };

    if (res.ok && res.selector) return res.selector;
    lastError = res.error || lastError;
    await new Promise((r) => setTimeout(r, 180));
  }
  throw new Error(lastError);
}

async function runWaitCondition(
  wc: WebContents,
  wait: WaitCondition,
  vars: Record<string, string>,
  bridge: WorkflowHostBridge,
  tabId: string
): Promise<void> {
  const val = interpolateVars(wait.value, vars);
  const timeout = wait.timeoutMs > 0 ? wait.timeoutMs : 10000;
  const deadline = Date.now() + timeout;

  if (wait.kind === 'delay') {
    await new Promise((r) => setTimeout(r, Math.min(timeout, Number(val) || 500)));
    return;
  }

  while (Date.now() < deadline) {
    if (wait.kind === 'appear' || wait.kind === 'visible' || wait.kind === 'clickable') {
      const ok = await wc
        .executeJavaScript(`
          (() => {
            const el = document.querySelector(${JSON.stringify(val)});
            if (!el) return false;
            if (${JSON.stringify(wait.kind)} === 'appear') return true;
            const r = el.getBoundingClientRect();
            const vis = r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
            if (!vis) return false;
            if (${JSON.stringify(wait.kind)} === 'clickable') return !el.disabled;
            return true;
          })()
        `)
        .catch(() => false);
      if (ok) return;
    } else if (wait.kind === 'disappear') {
      const gone = await wc
        .executeJavaScript(`!document.querySelector(${JSON.stringify(val)})`)
        .catch(() => true);
      if (gone) return;
    } else if (wait.kind === 'text') {
      const hasText = await wc
        .executeJavaScript(
          `Boolean(document.body && document.body.innerText.includes(${JSON.stringify(val)}))`
        )
        .catch(() => false);
      if (hasText) return;
    } else if (wait.kind === 'url') {
      if (wc.getURL().includes(val)) return;
    } else if (wait.kind === 'dom') {
      const ok = await wc.executeJavaScript(`Boolean(${val})`).catch(() => false);
      if (ok) return;
    } else if (wait.kind === 'network_request' || wait.kind === 'network_response') {
      const logs = bridge.getRecentNetwork(tabId);
      const match = logs.find(
        (n) =>
          n.url.includes(val) &&
          (wait.kind === 'network_request' || n.statusCode !== null)
      );
      if (match) return;
    } else if (wait.kind === 'navigation') {
      if (!wc.isLoading()) return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Wait condition (${wait.kind}: "${val}") timed out after ${timeout}ms`);
}

// ============================================================================
// Shared Execution Controller (Replay + Debugger)
// ============================================================================
interface ActiveExecutionControl {
  cancelled: boolean;
  paused: boolean;
  stepResolve?: () => void;
}

const activeExecs = new Map<string, ActiveExecutionControl>();

export function pauseWorkflowExecution(executionId: string): void {
  const ctrl = activeExecs.get(executionId);
  if (ctrl) ctrl.paused = true;
}

export function resumeWorkflowExecution(executionId: string): void {
  const ctrl = activeExecs.get(executionId);
  if (ctrl) {
    ctrl.paused = false;
    ctrl.stepResolve?.();
    ctrl.stepResolve = undefined;
  }
}

export function stepOverWorkflowExecution(executionId: string): void {
  const ctrl = activeExecs.get(executionId);
  if (ctrl) {
    ctrl.paused = true;
    ctrl.stepResolve?.();
    ctrl.stepResolve = undefined;
  }
}

export function cancelWorkflowExecution(executionId: string): void {
  const ctrl = activeExecs.get(executionId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.paused = false;
    ctrl.stepResolve?.();
    ctrl.stepResolve = undefined;
  }
}

export async function runWorkflow(
  workflow: WorkflowDefinition,
  options: {
    targetTabId: string | null;
    startStepId?: string;
    stopStepId?: string;
    stepMode?: boolean;
    speed?: number;
    runtimeInputs?: Record<string, string>;
  },
  bridge: WorkflowHostBridge
): Promise<WorkflowExecutionReport> {
  const executionId = uid('wfexec');
  const startMs = Date.now();
  const ctrl: ActiveExecutionControl = {
    cancelled: false,
    paused: Boolean(options.stepMode),
  };
  activeExecs.set(executionId, ctrl);

  const vars: Record<string, string> = {
    ...workflow.variables,
    ...(options.runtimeInputs ?? {}),
  };

  const tabMap = new Map<string, string>();
  let currentTabId = options.targetTabId || bridge.getActiveTabId() || '';
  if (currentTabId) tabMap.set('main', currentTabId);

  const report: WorkflowExecutionReport = {
    executionId,
    workflowId: workflow.id,
    workflowName: workflow.name,
    startedAt: new Date(startMs).toISOString(),
    durationMs: 0,
    status: ctrl.paused ? 'paused' : 'running',
    completedSteps: 0,
    failedSteps: 0,
    skippedSteps: 0,
    assertionsPassed: 0,
    assertionsFailed: 0,
    variables: { ...vars },
    extractedData: [],
    logs: [],
  };

  const emitUpdate = () => {
    report.durationMs = Date.now() - startMs;
    report.variables = { ...vars };
    bridge.onExecutionUpdate?.({ ...report, logs: [...report.logs] });
  };
  emitUpdate();

  const speed = Math.max(0.25, Math.min(4, options.speed ?? 1));
  let started = !options.startStepId;
  let stoppedAtTarget = false;

  const waitIfPaused = async (stepId: string, isBreakpoint?: boolean) => {
    if (isBreakpoint) ctrl.paused = true;
    if (!ctrl.paused) return;
    report.status = 'paused';
    report.currentStepId = stepId;
    emitUpdate();
    await new Promise<void>((resolve) => {
      ctrl.stepResolve = resolve;
    });
    if (!ctrl.cancelled) {
      report.status = 'running';
      emitUpdate();
    }
  };

  const executeStepList = async (steps: WorkflowStep[], depth = 0): Promise<void> => {
    if (depth > 5) throw new Error('Maximum nested workflow/control-flow depth exceeded (5).');

    for (const step of steps) {
      if (ctrl.cancelled || stoppedAtTarget) break;

      if (!started) {
        if (step.id === options.startStepId) started = true;
        else continue;
      }

      if (!step.enabled) {
        report.skippedSteps += 1;
        report.logs.push({
          stepId: step.id,
          stepName: step.name,
          type: step.type,
          status: 'skipped',
          durationMs: 0,
        });
        emitUpdate();
        continue;
      }

      await waitIfPaused(step.id, step.breakpoint);
      if (ctrl.cancelled) break;

      report.currentStepId = step.id;
      const stepStart = Date.now();

      const attemptStep = async (): Promise<string | undefined> => {
        if (step.tabAlias && tabMap.has(step.tabAlias)) {
          currentTabId = tabMap.get(step.tabAlias)!;
        }
        const wc = currentTabId ? bridge.getWebContents(currentTabId) : null;
        const val = interpolateVars(step.value ?? '', vars);

        if (step.type === 'create_container') {
          if (!bridge.createContainer) throw new Error('Container creation unavailable.');
          const cid = bridge.createContainer(val || 'Workflow Container', false);
          vars[step.variableName || 'container_id'] = cid;
          return `Created container ${cid}`;
        }
        if (step.type === 'select_container') {
          const cid = interpolateVars(step.containerId || val, vars);
          vars['container_id'] = cid;
          return `Selected container ${cid}`;
        }
        if (step.type === 'destroy_container') {
          const cid = interpolateVars(step.containerId || val || vars['container_id'] || '', vars);
          if (cid && bridge.destroyContainer) {
            await bridge.destroyContainer(cid);
          }
          return `Destroyed container ${cid}`;
        }
        if (step.type === 'new_tab') {
          const cid = step.containerId ? interpolateVars(step.containerId, vars) : vars['container_id'];
          const newId = await bridge.createTab(val || 'rosera://newtab', cid);
          if (step.tabAlias) tabMap.set(step.tabAlias, newId);
          currentTabId = newId;
          return `Opened tab ${newId}`;
        }
        if (step.type === 'switch_tab') {
          const targetId = step.tabAlias ? tabMap.get(step.tabAlias) : val;
          if (!targetId) throw new Error(`Tab alias "${step.tabAlias || val}" not found.`);
          bridge.activateTab(targetId);
          currentTabId = targetId;
          return `Switched to ${targetId}`;
        }
        if (step.type === 'close_tab') {
          const targetId = step.tabAlias ? tabMap.get(step.tabAlias) : currentTabId;
          if (targetId) bridge.closeTab(targetId);
          return `Closed tab`;
        }
        if (step.type === 'navigate') {
          if (!currentTabId) throw new Error('No target tab.');
          await bridge.navigateTab(currentTabId, val);
          return `Navigated to ${val}`;
        }

        if (step.type === 'if') {
          const cond = evalConditionExpr(step.conditionExpr ?? '', vars, wc?.getURL() ?? '');
          await executeStepList(cond ? step.thenSteps ?? [] : step.elseSteps ?? [], depth + 1);
          return `Branch: ${cond ? 'THEN' : 'ELSE'}`;
        }
        if (step.type === 'loop') {
          const maxIter = Math.min(100, Math.max(1, step.loopCount ?? 1));
          for (let i = 0; i < maxIter; i++) {
            if (ctrl.cancelled) break;
            vars['loop_index'] = String(i);
            if (step.conditionExpr && !evalConditionExpr(step.conditionExpr, vars, wc?.getURL() ?? '')) {
              break;
            }
            await executeStepList(step.thenSteps ?? [], depth + 1);
          }
          return `Looped`;
        }
        if (step.type === 'call_workflow' && step.subWorkflowId) {
          const sub = loadWorkflows().find((w) => w.id === step.subWorkflowId);
          if (!sub) throw new Error(`Sub-workflow "${step.subWorkflowId}" not found.`);
          await executeStepList(sub.steps, depth + 1);
          return `Called ${sub.name}`;
        }

        if (step.type === 'data_query') {
          const { db } = resolveDb(step.tabAlias || 'Research');
          const res = await executeSql(db.filePath, val, db.engine);
          if (!res.ok) throw new Error(res.error || 'SQL execution failed');
          if (step.variableName) {
            vars[step.variableName] = JSON.stringify(res.rows);
          }
          report.extractedData.push({ step: step.name, rows: res.rows });
          return `SQL returned ${res.rowCount} rows`;
        }
        if (step.type === 'data_insert') {
          const table = step.attrName || 'workflow_records';
          const payload = val ? JSON.parse(val) : report.extractedData;
          const rows = Array.isArray(payload) ? payload : [payload];
          const res = await addToDataWorkspace(step.tabAlias || 'Research', '', table, rows, 'append');
          return `Inserted ${res.inserted} row(s) into ${res.table}`;
        }
        if (step.type === 'data_pipeline') {
          const { ws } = resolveDb(step.tabAlias || 'Research');
          const res = await runDataPipeline(ws.id, val);
          if (!res.ok) throw new Error(res.logs.join('; '));
          return `Pipeline finished (${res.logs.length} stages)`;
        }

        if (step.type === 'api_request') {
          const apiReq: ReplayRequest = {
            id: uid('wfapi'),
            name: step.name,
            method: ((step.apiMethod || 'GET').toUpperCase() as ReplayRequest['method']) || 'GET',
            url: interpolateVars(step.apiUrl || val, vars),
            params: [],
            headers: [],
            cookies: [],
            bodyMode: val && step.apiMethod !== 'GET' ? 'json' : 'none',
            bodyText: step.apiMethod !== 'GET' ? val : '',
            graphqlVariables: '{}',
            formRows: [],
            timeoutMs: step.timeoutMs || 30000,
            followRedirects: true,
            useSessionAuth: true,
            assertions: [],
          };
          const apiRes = await executeReplayRequest(uid('wfapix'), apiReq, null);
          if (step.variableName) vars[step.variableName] = apiRes.bodyText;
          report.extractedData.push({ step: step.name, status: apiRes.statusCode, body: apiRes.bodyText });
          if (!apiRes.ok) throw new Error(apiRes.error || `HTTP ${apiRes.statusCode}`);
          return `HTTP ${apiRes.statusCode}`;
        }

        if (!wc) throw new Error('Target tab has no active webpage.');

        if (step.type === 'wait' && step.wait) {
          await runWaitCondition(wc, step.wait, vars, bridge, currentTabId);
          return `Wait ${step.wait.kind} satisfied`;
        }

        if (step.type === 'scroll') {
          const y = Number(val) || 400;
          await wc.executeJavaScript(`window.scrollTo({ top: ${y}, behavior: 'smooth' })`);
          return `Scrolled to ${y}`;
        }

        if (step.type === 'keypress') {
          wc.sendInputEvent({ type: 'keyDown', keyCode: val || 'Enter' });
          wc.sendInputEvent({ type: 'keyUp', keyCode: val || 'Enter' });
          return `Pressed ${val}`;
        }

        if (step.type === 'screenshot') {
          const img = await wc.capturePage();
          return img.toPNG().toString('base64');
        }

        if (step.type === 'pdf') {
          const pdf = await wc.printToPDF({ printBackground: true });
          report.extractedData.push({ step: step.name, pdfBytes: pdf.length });
          return `Generated PDF (${pdf.length} bytes)`;
        }

        if (step.type === 'extract') {
          let extracted: unknown = '';
          if (step.extractMode === 'python') {
            extracted = await bridge.runPythonExtractor(wc);
          } else if (step.extractMode === 'links') {
            extracted = await wc.executeJavaScript(EXTRACT_LINKS_JS);
          } else if (step.extractMode === 'json' && step.target) {
            const sel = await waitForTargetReady(wc, step.target, vars, false, step.timeoutMs || 8000);
            extracted = await wc.executeJavaScript(buildSelectorExtractJS(sel));
          } else if (step.extractMode === 'html' && step.target) {
            const sel = await waitForTargetReady(wc, step.target, vars, false, step.timeoutMs || 8000);
            extracted = await wc.executeJavaScript(`document.querySelector(${JSON.stringify(sel)})?.outerHTML || ""`);
          } else if (step.extractMode === 'attr' && step.target) {
            const sel = await waitForTargetReady(wc, step.target, vars, false, step.timeoutMs || 8000);
            extracted = await wc.executeJavaScript(
              `document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(step.attrName || 'href')}) || ""`
            );
          } else if (step.target) {
            const sel = await waitForTargetReady(wc, step.target, vars, false, step.timeoutMs || 8000);
            extracted = await wc.executeJavaScript(`document.querySelector(${JSON.stringify(sel)})?.innerText || ""`);
          } else {
            extracted = await wc.executeJavaScript(HTML_TO_MARKDOWN_JS);
          }

          if (step.variableName) {
            vars[step.variableName] = typeof extracted === 'string' ? extracted : JSON.stringify(extracted);
          }
          report.extractedData.push({ step: step.name, data: extracted });
          return typeof extracted === 'string' ? extracted.slice(0, 120) : 'Extracted JSON';
        }

        if (step.type === 'extract_template') {
          const templates = loadExtractionTemplates();
          const needle = interpolateVars(step.extractionTemplateId || step.value || '', vars);
          const tpl = templates.find((t) => t.id === needle || t.name.toLowerCase() === needle.toLowerCase());
          if (!tpl) {
            throw new Error(`Extraction template not found: ${needle}`);
          }
          const jobResult = await runExtractionJob(
            tpl,
            { targetWc: wc, maxPagesOverride: step.maxPages },
            () => {}
          );
          if (step.variableName) {
            vars[step.variableName] = JSON.stringify(jobResult.records);
          }
          report.extractedData.push({ step: step.name, template: tpl.name, records: jobResult.records });
          return `Extracted ${jobResult.records.length} record(s) via "${tpl.name}"`;
        }

        if (step.type === 'assert') {
          const expected = interpolateVars(step.expected ?? '', vars);
          let passed = false;
          if (step.assertKind === 'page_title') {
            passed = wc.getTitle().includes(expected);
          } else if (step.assertKind === 'url_matches') {
            passed = wc.getURL().includes(expected);
          } else if (step.assertKind === 'var_equals') {
            passed = vars[step.variableName || ''] === expected;
          } else if (step.target) {
            const sel = await waitForTargetReady(wc, step.target, vars, step.assertKind === 'element_visible', 3000).catch(() => '');
            if (step.assertKind === 'element_exists' || step.assertKind === 'element_visible') {
              passed = Boolean(sel);
            } else if (step.assertKind === 'element_text' && sel) {
              const txt = String(await wc.executeJavaScript(`document.querySelector(${JSON.stringify(sel)})?.innerText || ""`));
              passed = txt.includes(expected);
            } else if (step.assertKind === 'element_count') {
              const cnt = Number(await wc.executeJavaScript(`document.querySelectorAll(${JSON.stringify(step.target.primary)}).length`));
              passed = cnt === Number(expected);
            }
          }
          if (passed) {
            report.assertionsPassed += 1;
            return `Assert PASS (${step.assertKind})`;
          }
          report.assertionsFailed += 1;
          throw new Error(`Assertion failed (${step.assertKind}: expected "${expected}")`);
        }

        // Interactive DOM actions requiring target locator
        if (!step.target) throw new Error(`Missing target selector for ${step.type}.`);
        const matchedSel = await waitForTargetReady(wc, step.target, vars, true, step.timeoutMs || 10000);

        if (step.type === 'click') {
          await wc.executeJavaScript(`document.querySelector(${JSON.stringify(matchedSel)})?.click()`);
        } else if (step.type === 'dblclick') {
          await wc.executeJavaScript(
            `document.querySelector(${JSON.stringify(matchedSel)})?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`
          );
        } else if (step.type === 'rightclick') {
          await wc.executeJavaScript(
            `document.querySelector(${JSON.stringify(matchedSel)})?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))`
          );
        } else if (step.type === 'hover') {
          await wc.executeJavaScript(
            `document.querySelector(${JSON.stringify(matchedSel)})?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))`
          );
        } else if (step.type === 'input') {
          await wc.executeJavaScript(`
            (() => {
              const el = document.querySelector(${JSON.stringify(matchedSel)});
              if (!el) return;
              el.focus();
              const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
              if (setter) setter.call(el, ${JSON.stringify(val)});
              else el.value = ${JSON.stringify(val)};
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            })()
          `);
        } else if (step.type === 'select') {
          await wc.executeJavaScript(`
            (() => {
              const el = document.querySelector(${JSON.stringify(matchedSel)});
              if (!el) return;
              el.value = ${JSON.stringify(val)};
              el.dispatchEvent(new Event('change', { bubbles: true }));
            })()
          `);
        } else if (step.type === 'check') {
          const checked = val !== 'false';
          await wc.executeJavaScript(`
            (() => {
              const el = document.querySelector(${JSON.stringify(matchedSel)});
              if (!el) return;
              el.checked = ${JSON.stringify(checked)};
              el.dispatchEvent(new Event('change', { bubbles: true }));
            })()
          `);
        } else if (step.type === 'submit') {
          await wc.executeJavaScript(`document.querySelector(${JSON.stringify(matchedSel)})?.submit?.()`);
        }

        return `${step.type} (${matchedSel})`;
      };

      let tries = step.onError === 'retry' ? Math.max(1, step.retries) + 1 : 1;
      let succeeded = false;
      let lastErr = '';
      let preview: string | undefined;

      while (tries-- > 0 && !ctrl.cancelled) {
        try {
          preview = await attemptStep();
          succeeded = true;
          break;
        } catch (err) {
          lastErr = String(err);
          if (tries > 0) await new Promise((r) => setTimeout(r, 400));
        }
      }

      const dur = Date.now() - stepStart;
      if (succeeded) {
        report.completedSteps += 1;
        report.logs.push({
          stepId: step.id,
          stepName: step.name,
          type: step.type,
          status: 'completed',
          durationMs: dur,
          outputPreview: step.type === 'screenshot' ? 'Screenshot captured' : preview,
          screenshotBase64: step.type === 'screenshot' ? preview : undefined,
        });
      } else {
        report.failedSteps += 1;
        report.logs.push({
          stepId: step.id,
          stepName: step.name,
          type: step.type,
          status: 'failed',
          durationMs: dur,
          error: lastErr,
        });
        emitUpdate();
        if (step.onError === 'stop') {
          throw new Error(`Step "${step.name}" failed: ${lastErr}`);
        }
      }

      emitUpdate();
      if (step.delayAfterMs > 0) {
        await new Promise((r) => setTimeout(r, Math.round(step.delayAfterMs / speed)));
      }
      if (step.id === options.stopStepId) {
        stoppedAtTarget = true;
        break;
      }
    }
  };

  try {
    await executeStepList(workflow.steps);
    report.status = ctrl.cancelled ? 'cancelled' : report.failedSteps > 0 ? 'failed' : 'completed';
  } catch {
    report.status = ctrl.cancelled ? 'cancelled' : 'failed';
  } finally {
    report.endedAt = new Date().toISOString();
    report.durationMs = Date.now() - startMs;
    report.currentStepId = undefined;
    activeExecs.delete(executionId);
    saveExecutionReport(report);
    emitUpdate();
  }

  return report;
}

// ============================================================================
// Persistent Workflow Library & Execution Reports
// ============================================================================
function getWorkflowsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-workflows.json');
}

function getReportsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-workflow-reports.json');
}

export function loadWorkflows(): WorkflowDefinition[] {
  try {
    const p = getWorkflowsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as WorkflowDefinition[]) : [];
  } catch {
    return [];
  }
}

export function saveWorkflow(wf: WorkflowDefinition): WorkflowDefinition[] {
  const all = loadWorkflows();
  const idx = all.findIndex((w) => w.id === wf.id);
  const updated: WorkflowDefinition = {
    ...wf,
    schemaVersion: '1.0',
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) all[idx] = updated;
  else all.unshift(updated);

  try {
    fs.writeFileSync(getWorkflowsPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return all;
}

export function deleteWorkflow(id: string): WorkflowDefinition[] {
  const next = loadWorkflows().filter((w) => w.id !== id);
  try {
    fs.writeFileSync(getWorkflowsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return next;
}

export function loadExecutionReports(): WorkflowExecutionReport[] {
  try {
    const p = getReportsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as WorkflowExecutionReport[]) : [];
  } catch {
    return [];
  }
}

export function saveExecutionReport(report: WorkflowExecutionReport): void {
  const all = [report, ...loadExecutionReports()].slice(0, 60);
  try {
    fs.writeFileSync(getReportsPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
}
