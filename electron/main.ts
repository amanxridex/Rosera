import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, session, shell, WebContentsView } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { callNemotronAgent, extractAgentActions } from './agent';
import {
  clickTarget,
  evaluateJS,
  fillTarget,
  pressKey,
  selectOption,
  takeSnapshot,
  waitForSelector,
} from './browser-ops';
import { startMcpServer } from './mcp-server';
import { extractHost, getBlocklistSize, isBlockedDomain } from './privacy';
import {
  cancelReplayExecution,
  executeReplayRequest,
  executeStreamingRequest,
  importCollectionFromJson,
  loadReplayStore,
  parseCurlCommand,
  saveReplayStore,
} from './replay-engine';
import {
  clearRealtimeForTab,
  deleteRealtimeSession,
  getRealtimeSnapshot,
  handleRealtimeCdpEvent,
  loadRealtimeSessions,
  pgConnect,
  pgDisconnect,
  pgSend,
  saveRealtimeSession,
  setRealtimeLimit,
  setRealtimePaused,
} from './realtime-engine';
import {
  clearDomStorage,
  clearMonitorEvents,
  clearStorageForTab,
  controlServiceWorker,
  createStorageSnapshot,
  deleteCache,
  deleteCacheEntry,
  deleteIndexedDbDatabase,
  deleteIndexedDbRecord,
  getCachedResponseBody,
  getDomStorage,
  getMonitorEvents,
  getStorageOverview,
  handleStorageCdpEvent,
  listCacheEntries,
  listCaches,
  listCookies,
  listIndexedDbs,
  listServiceWorkers,
  loadSnapshots,
  putIndexedDbRecord,
  queryIndexedDbRecords,
  removeCookie,
  removeDomStorageItem,
  saveSnapshotsList,
  setCookie,
  setDomStorageItem,
  setMonitorPaused,
} from './storage-engine';
import {
  addDatabaseToWorkspace,
  addToDataWorkspace,
  cancelDataJob,
  createDataWorkspace,
  createDatasetSnapshot,
  deleteDataSchedule,
  diffDatasetSnapshots,
  executeSql,
  exportFromDatabase,
  fuseTables,
  generateReportFile,
  getDataCapabilities,
  importToDatabase,
  inspectDatabase,
  loadDataSchedules,
  loadDataWorkspaces,
  mutateGrid,
  profileTable,
  queryTablePage,
  resolveDb,
  restoreDatasetSnapshot,
  runDataPipeline,
  runPythonTransform,
  saveDataSchedule,
  saveDataWorkspaces,
  scanTableQuality,
  syncDataScheduler,
} from './data-engine';
import type {
  DataEngineKind,
  DataExportFormat,
  DataImportMode,
  DataWorkspace,
  ScheduledDataTask,
} from './data-types';
import { listNodeManifests, validateVisualWorkflow } from './node-registry';
import {
  cancelVisualWorkflow,
  deleteVisualWorkflow,
  generateWorkflowFromNaturalLanguage,
  loadVisualReports,
  loadVisualWorkflows,
  loadWebhookLogs,
  pauseVisualWorkflow,
  resumeVisualWorkflow,
  runVisualWorkflow,
  stepVisualWorkflow,
  upsertVisualWorkflow,
} from './visual-workflow-runner';
import type { VisualWorkflowDefinition } from './visual-workflow-types';
import {
  applyBulkDomEdit,
  applyDomEdit,
  applyMatchingOverridesToPage,
  activateScenario,
  cleanupOverridesOnBrowserClose,
  cleanupOverridesOnRefresh,
  cleanupOverridesOnTabClose,
  computeExpiresAt,
  createPageCheckpoint,
  deactivateScenario,
  deleteLocalOverride,
  deleteScenario,
  evalWithSelected,
  exportTransactionsAsCode,
  extendOverridePersistence,
  extractBoundElement,
  extractEntityBinding,
  getActiveOverrideCountForTab,
  getChangeHistory,
  getDomTree,
  getEditTransactions,
  handleNativeDomEditEvent,
  highlightDomSelector,
  inspectAppStateAndNetwork,
  inspectCssContext,
  isPageEditModeActive,
  LIVE_EDIT_MSG_PREFIX,
  listPageCheckpoints,
  loadLocalOverrides,
  loadSavedMocks,
  loadScenarios,
  performDomStructureOp,
  previewBulkDomEdit,
  redoTransaction,
  resetAllOverrides,
  resetElementOverrides,
  resetFieldOverride,
  resetPageOverrides,
  resetTabOverrides,
  restoreOriginalPage,
  restorePageCheckpoint,
  saveScenario,
  setCssVariable,
  setLivePageEditMode,
  setResponsiveViewport,
  sweepExpiredOverrides,
  toggleOverrideImmediate,
  undoDomChange,
  undoTransaction,
  upsertLocalOverride,
  upsertSavedMock,
} from './live-editor-engine';
import type {
  BulkEditRequest,
  DomPropKind,
  EditingMode,
  LiveEditSyncEvent,
  LiveScenario,
  LocalPageOverride,
  OverridePersistenceMode,
  OverrideScope,
  SavedApiMock,
} from './live-editor-types';
import { buildRecorderInjectScript, RECORDER_MSG_PREFIX } from './recorder-script';
import {
  cancelRecording,
  cancelWorkflowExecution,
  deleteWorkflow,
  getRecorderState,
  loadExecutionReports,
  loadWorkflows,
  pauseRecording,
  pauseWorkflowExecution,
  recordBrowserEvent,
  resumeRecording,
  resumeWorkflowExecution,
  runWorkflow,
  saveWorkflow,
  startRecording,
  stepOverWorkflowExecution,
  stopRecording,
  type WorkflowHostBridge,
} from './workflow-engine';
import {
  analyzePageStructure,
  cancelExtractionJob,
  cleanAndDeduplicateRecords,
  deleteExtractionTemplate,
  exportDatasetToFile,
  extractFromWebContents,
  loadExtractionRuns,
  loadExtractionTemplates,
  pauseExtractionJob,
  runExtractionJob,
  runVisualSelector,
  saveExtractionTemplate,
} from './extraction-engine';
import type { DatasetExportFormat, ExtractionTemplate } from './extraction-types';
import {
  acquireContainerWorker,
  applyContainerProxy,
  applyViewEmulation,
  buildComparisonResult,
  captureSideSnapshot,
  controlParallelJob,
  createDefaultContainer,
  deleteCustomContainerTemplate,
  destroyContainerData,
  enqueueParallelJob,
  getContainerResources,
  getContainerSession,
  listContainerWorkers,
  listParallelJobs,
  loadContainers,
  loadContainerTemplates,
  loadSavedProxies,
  releaseContainerWorker,
  saveContainers,
  saveCustomContainerTemplate,
  saveProxyPreset,
  setMaxConcurrentJobs,
  terminateContainerWorker,
  testContainerProxy,
  type SessionWireHooks,
} from './container-engine';
import type {
  ContainerConfig,
  ContainerTemplate,
  SavedProxyPreset,
  SyncTestingState,
} from './container-types';
import type { CookieItem, StorageSnapshotRecord } from './storage-types';
import type { WorkflowDefinition } from './workflow-types';

function broadcastRecorderState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('recorder:updated', getRecorderState());
  }
}

async function syncRecorderInjection(): Promise<void> {
  const active = getRecorderState().status === 'recording';
  for (const [tabId, view] of views.entries()) {
    if (active) {
      await view.webContents.executeJavaScript(buildRecorderInjectScript(tabId)).catch(() => {});
    } else {
      await view.webContents
        .executeJavaScript('window.__roseraStopRecorder && window.__roseraStopRecorder()')
        .catch(() => {});
    }
  }
}

function getWorkflowBridge(): WorkflowHostBridge {
  return {
    getWebContents: (tabId: string) => views.get(tabId)?.webContents ?? null,
    getActiveTabId: () => activeTabId,
    createTab: async (url: string, containerId?: string) => {
      const id = createTabInternal(url, activeWorkspaceId, containerId);
      activateTabInternal(id);
      await new Promise((r) => setTimeout(r, 600));
      return id;
    },
    createContainer: (name: string, persistent: boolean) => {
      const c = createContainerInternal({ name, persistent });
      return c.id;
    },
    destroyContainer: async (containerId: string) => {
      await destroyContainerInternal(containerId);
    },
    activateTab: (tabId: string) => activateTabInternal(tabId),
    closeTab: (tabId: string) => closeTabInternal(tabId),
    navigateTab: async (tabId: string, rawUrl: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return;
      const url = normalizeUrl(rawUrl);
      tab.url = url;
      tab.isHibernated = false;
      const v = ensureViewLoaded(tab);
      if (v) {
        await v.webContents.loadURL(url).catch(() => {});
      }
      layoutViews();
      broadcastState();
    },
    getRecentNetwork: (tabId: string) =>
      networkLog.filter((n) => n.tabId === tabId).slice(0, 60),
    runPythonExtractor: async (wc) => {
      const html = String((await wc.executeJavaScript('document.documentElement.outerHTML')) ?? '');
      const url = wc.getURL();
      const candidates = [
        path.join(__dirname, 'python_extractor.py'),
        path.join(__dirname, '..', 'electron', 'python_extractor.py'),
      ];
      const scriptPath = candidates.find((p) => fs.existsSync(p));
      if (!scriptPath) return {};
      return new Promise((resolve, reject) => {
        const py = spawn('python', [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        py.stdout.on('data', (c) => (out += c.toString('utf8')));
        py.on('error', reject);
        py.on('close', () => {
          try {
            resolve(JSON.parse(out));
          } catch {
            resolve(out);
          }
        });
        py.stdin.write(JSON.stringify({ url, html }));
        py.stdin.end();
      });
    },
    onExecutionUpdate: (rep) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('workflow:execution-updated', rep);
      }
    },
  };
}
import { buildSelectorExtractJS, EXTRACT_LINKS_JS, HTML_TO_MARKDOWN_JS } from './scraper';
import { runRoseraSearch } from './search';
import type {
  AgentChatMessage,
  AgentChatResult,
  BatchScrapeItem,
  BrowserState,
  ConsoleEntry,
  HttpMethod,
  MockRule,
  NetworkBodyResult,
  NetworkEntry,
  NetworkInitiator,
  PagePayloadsResult,
  PickerResult,
  PrivacyState,
  ReplayEnvironment,
  ReplayRequest,
  ReplayStoreData,
  ScrapeResult,
  SplitViewState,
  TabInfo,
  ViewportBounds,
  Workspace,
} from './types';

const NEWTAB_URL = 'rosera://newtab';

function isInternalPage(url: string): boolean {
  return url === NEWTAB_URL || url.startsWith('rosera://search');
}

function getInternalTitle(url: string): string {
  if (url === NEWTAB_URL) return 'New Tab';
  if (url.startsWith('rosera://search')) {
    const q = new URL(url).searchParams.get('q') ?? '';
    return q ? `${q} — Rosera Search` : 'Rosera Search';
  }
  return url;
}

let mainWindow: BrowserWindow | null = null;
const views = new Map<string, WebContentsView>();
const webContentsIdToTabId = new Map<number, string>();
const networkLog: NetworkEntry[] = [];
const consoleLog: ConsoleEntry[] = [];
const cdpRequestMap = new Map<string, NetworkEntry>();
const tabMockRules = new Map<string, MockRule>();

let lastBounds: ViewportBounds = {
  primary: null,
  secondary: null,
  overlayActive: false,
};

const workspaces: Workspace[] = [
  { id: 'ws-personal', name: 'Personal', accent: '#FF4DA6' },
  { id: 'ws-dev', name: 'Dev', accent: '#FF85C2' },
  { id: 'ws-research', name: 'Research', accent: '#E81C83' },
];

let activeWorkspaceId = workspaces[0].id;
const tabs: TabInfo[] = [];
let activeTabId: string | null = null;

const splitView: SplitViewState = {
  enabled: false,
  primaryTabId: null,
  secondaryTabId: null,
  focusedPane: 'primary',
};

const privacyState: PrivacyState = {
  shieldEnabled: true,
  stealthEnabled: true,
  unrestrictedMode: false,
  totalBlocked: 0,
  blocklistCount: 0,
  proxyUrl: '',
};

let containers: ContainerConfig[] = [];
const syncTesting: SyncTestingState = {
  active: false,
  paused: false,
  primaryTabId: null,
  targetTabIds: [],
  syncNavigation: true,
  syncScroll: true,
};

function getContainerById(id?: string | null): ContainerConfig {
  if (containers.length === 0) {
    containers = [createDefaultContainer()];
  }
  const found = id ? containers.find((c) => c.id === id && c.status !== 'destroyed') : undefined;
  return found ?? containers.find((c) => c.isDefault) ?? containers[0];
}

function createContainerInternal(opts: {
  name: string;
  persistent?: boolean;
  color?: string;
  icon?: string;
  group?: string;
  workspaceId?: string;
  template?: ContainerTemplate;
}): ContainerConfig {
  const id = nextId('ctn');
  const persistent = opts.template ? opts.template.persistent : opts.persistent ?? true;
  const now = new Date().toISOString();
  const c: ContainerConfig = {
    id,
    name: opts.name || opts.template?.name || 'Container',
    color: opts.color || opts.template?.color || '#ff2e93',
    icon: opts.icon || opts.template?.icon || 'box',
    group: opts.group || opts.template?.group || 'General',
    favorite: false,
    persistent,
    partition: persistent ? `persist:rosera-container-${id}` : `rosera-temp-${id}`,
    status: 'active',
    isDefault: false,
    workspaceId: opts.workspaceId,
    lifecycle: opts.template?.lifecycle ?? (persistent ? 'manual' : 'on_last_tab_close'),
    startupUrls: opts.template?.startupUrls ? [...opts.template.startupUrls] : [],
    profile: opts.template?.profile ? { ...opts.template.profile } : { javascriptEnabled: true, imagesEnabled: true },
    proxy: opts.template?.proxy ? { ...opts.template.proxy } : { mode: 'direct', active: false },
    network: opts.template?.network
      ? { ...opts.template.network }
      : { preset: 'normal', offline: false, latencyMs: 0, downloadKbps: -1, uploadKbps: -1 },
    createdAt: now,
    lastActiveAt: now,
  };
  containers.push(c);
  saveContainers(containers);
  broadcastState();
  return c;
}

function suspendContainerInternal(containerId: string): boolean {
  const c = containers.find((x) => x.id === containerId && x.status !== 'destroyed');
  if (!c) return false;
  c.status = 'suspended';
  for (const t of tabs) {
    if (t.containerId === containerId && t.id !== activeTabId && !t.isHibernated) {
      t.isHibernated = true;
      const v = views.get(t.id);
      if (v) {
        webContentsIdToTabId.delete(v.webContents.id);
        try {
          mainWindow?.contentView.removeChildView(v);
        } catch {
          // ignore
        }
        v.webContents.close();
        views.delete(t.id);
      }
    }
  }
  saveContainers(containers);
  broadcastState();
  return true;
}

async function destroyContainerInternal(containerId: string): Promise<boolean> {
  const idx = containers.findIndex((x) => x.id === containerId);
  if (idx === -1) return false;
  const target = containers[idx];
  if (target.isDefault) return false;
  const tabIds = tabs.filter((t) => t.containerId === containerId).map((t) => t.id);
  for (const tid of tabIds) {
    closeTabInternal(tid);
  }
  target.status = 'destroyed';
  containers.splice(idx, 1);
  await destroyContainerData(target);
  saveContainers(containers);
  broadcastState();
  return true;
}

let idCounter = 1;
function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${idCounter++}`;
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed || trimmed === NEWTAB_URL) return NEWTAB_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^rosera:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/?#].*)?$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `rosera://search?q=${encodeURIComponent(trimmed)}`;
}

function getState(): BrowserState {
  return {
    workspaces: [...workspaces],
    activeWorkspaceId,
    tabs: tabs.map((t) => ({ ...t })),
    activeTabId,
    splitView: { ...splitView },
    privacy: { ...privacyState },
    containers: containers.filter((c) => c.status !== 'destroyed').map((c) => ({ ...c })),
    syncTesting: { ...syncTesting },
  };
}

function broadcastState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('browser:state-changed', getState());
}

let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleRealtimeNotify(): void {
  if (realtimeTimer) return;
  realtimeTimer = setTimeout(() => {
    realtimeTimer = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('realtime:updated');
    }
  }, 80);
}

let storageTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleStorageNotify(): void {
  if (storageTimer) return;
  storageTimer = setTimeout(() => {
    storageTimer = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('storage:monitor-updated');
    }
  }, 80);
}

function wireShortcuts(webContents: Electron.WebContents): void {
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'devtools');
      return;
    }
    const mod = input.control || input.meta;
    if (!mod) return;

    const key = input.key.toLowerCase();
    if (key === 'k') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'command-palette');
    } else if (key === 't') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'new-tab');
    } else if (key === 'w') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'close-tab');
    } else if (key === 'l') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'focus-url');
    } else if (key === 'f') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'find-in-page');
    } else if (key === '\\') {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'toggle-split');
    } else if (key === 'i' && input.shift) {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'toggle-inspector');
    } else if ((key === 'j' || key === 'c') && input.shift) {
      event.preventDefault();
      mainWindow?.webContents.send('browser:shortcut', 'devtools');
    }
  });
}

const sessionHooks: SessionWireHooks = {
  onBeforeRequest: (details, callback) => {
    const tabId = details.webContentsId ? webContentsIdToTabId.get(details.webContentsId) : undefined;
    const host = extractHost(details.url);
    const shouldBlock =
      privacyState.shieldEnabled &&
      tabId !== undefined &&
      details.resourceType !== 'mainFrame' &&
      isBlockedDomain(host);

    if (shouldBlock && tabId) {
      const entry: NetworkEntry = {
        id: `blk-${details.id}`,
        tabId,
        method: details.method,
        url: details.url,
        resourceType: details.resourceType,
        statusCode: 0,
        blocked: true,
        timestamp: Date.now(),
      };
      networkLog.unshift(entry);
      if (networkLog.length > 400) networkLog.pop();
      privacyState.totalBlocked += 1;
      const tab = tabs.find((t) => t.id === tabId);
      if (tab) tab.blockedCount += 1;
      broadcastState();
      callback({ cancel: true });
      return;
    }

    callback({ cancel: false });
  },
  onHeadersReceived: (details, callback) => {
    if (!privacyState.unrestrictedMode || !details.responseHeaders) {
      callback({ cancel: false });
      return;
    }
    const headers = { ...details.responseHeaders };
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (
        lower === 'x-frame-options' ||
        lower === 'content-security-policy' ||
        lower === 'content-security-policy-report-only'
      ) {
        delete headers[key];
      }
    }
    headers['access-control-allow-origin'] = ['*'];
    headers['access-control-allow-headers'] = ['*'];
    headers['access-control-allow-methods'] = ['*'];
    callback({ responseHeaders: headers });
  },
};

function setupPrivacyAndNetwork(): void {
  privacyState.blocklistCount = getBlocklistSize();
  const ses = session.defaultSession;

  // Strip Electron/app tokens from User-Agent so every website treats Rosera as standard Chrome
  const cleanUA = ses
    .getUserAgent()
    .replace(/\sElectron\/[^\s]+/g, '')
    .replace(/\srosera-browser\/[^\s]+/g, '');
  ses.setUserAgent(cleanUA);

  ses.webRequest.onBeforeRequest(sessionHooks.onBeforeRequest);
  ses.webRequest.onHeadersReceived(sessionHooks.onHeadersReceived);

  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(true);
  });

  ses.setPermissionCheckHandler(() => true);

  ses.on('will-download', (_event, item) => {
    const downloadsDir = app.getPath('downloads');
    const fileName = item.getFilename() || 'download';
    item.setSavePath(path.join(downloadsDir, fileName));
  });
}

function createViewForTab(tab: TabInfo): WebContentsView {
  const container = getContainerById(tab.containerId);
  const ses = getContainerSession(container, sessionHooks);
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      allowRunningInsecureContent: true,
      javascript: container.profile.javascriptEnabled ?? true,
      images: container.profile.imagesEnabled ?? true,
      preload: privacyState.stealthEnabled
        ? path.join(__dirname, 'stealth-preload.js')
        : undefined,
    },
  });

  const wc = view.webContents;
  webContentsIdToTabId.set(wc.id, tab.id);
  if (privacyState.stealthEnabled) {
    wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  }
  wireShortcuts(wc);
  void applyViewEmulation(wc, container);

  // Attach CDP for full Fetch/XHR/JS/Doc payload + response body + console capture & anti-debugger bypass
  try {
    wc.debugger.attach('1.3');
    wc.debugger.sendCommand('Network.enable', {
      maxTotalBufferSize: 50_000_000,
      maxResourceBufferSize: 10_000_000,
    }).catch(() => {});
    wc.debugger.sendCommand('Runtime.enable').catch(() => {});
    wc.debugger.sendCommand('DOMStorage.enable').catch(() => {});
    wc.debugger.sendCommand('ServiceWorker.enable').catch(() => {});
    wc.debugger.sendCommand('Debugger.enable').then(() => {
      wc.debugger.sendCommand('Debugger.setSkipAllPauses', { skipped: true }).catch(() => {});
    }).catch(() => {});

    wc.debugger.on('message', (_event, method, params) => {
      if (handleRealtimeCdpEvent(tab.id, method, params || {})) {
        scheduleRealtimeNotify();
      }
      if (handleStorageCdpEvent(tab.id, method, params || {})) {
        scheduleStorageNotify();
      }
      if (method === 'Runtime.consoleAPICalled') {
        const text = (params.args || [])
          .map((a: { value?: unknown; description?: string }) =>
            a.value !== undefined ? String(a.value) : a.description ?? ''
          )
          .join(' ');
        consoleLog.unshift({
          id: `con-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tabId: tab.id,
          level: params.type || 'log',
          text,
          timestamp: Date.now(),
        });
        if (consoleLog.length > 300) consoleLog.pop();
      } else if (method === 'Runtime.exceptionThrown') {
        const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Uncaught exception';
        consoleLog.unshift({
          id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tabId: tab.id,
          level: 'error',
          text: desc,
          timestamp: Date.now(),
        });
        if (consoleLog.length > 300) consoleLog.pop();
      } else if (method === 'Fetch.requestPaused') {
        const rule = tabMockRules.get(tab.id);
        if (rule && rule.enabled) {
          wc.debugger
            .sendCommand('Fetch.fulfillRequest', {
              requestId: params.requestId,
              responseCode: rule.statusCode || 200,
              responseHeaders: [
                { name: 'Content-Type', value: 'application/json' },
                { name: 'Access-Control-Allow-Origin', value: '*' },
              ],
              body: Buffer.from(rule.body || '{}', 'utf8').toString('base64'),
            })
            .catch(() => {});
        } else {
          wc.debugger
            .sendCommand('Fetch.continueRequest', { requestId: params.requestId })
            .catch(() => {});
        }
      } else if (method === 'Network.requestWillBeSent') {
        const req = params.request;
        const rawInit = params.initiator;
        let initiator: NetworkInitiator | undefined;
        if (rawInit) {
          const frames: string[] = Array.isArray(rawInit.stack?.callFrames)
            ? rawInit.stack.callFrames
                .slice(0, 8)
                .map(
                  (f: { functionName?: string; url?: string; lineNumber?: number; columnNumber?: number }) =>
                    `${f.functionName || '(anonymous)'} @ ${f.url || 'inline'}:${(f.lineNumber ?? 0) + 1}:${(f.columnNumber ?? 0) + 1}`
                )
            : [];
          initiator = {
            type: rawInit.type || 'other',
            url: rawInit.url || rawInit.stack?.callFrames?.[0]?.url,
            lineNumber:
              rawInit.lineNumber !== undefined
                ? rawInit.lineNumber + 1
                : rawInit.stack?.callFrames?.[0]?.lineNumber !== undefined
                  ? rawInit.stack.callFrames[0].lineNumber + 1
                  : undefined,
            columnNumber: rawInit.columnNumber,
            stack: frames.length ? frames : undefined,
          };
        }
        const entry: NetworkEntry = {
          id: `${tab.id}-${params.requestId}`,
          requestId: params.requestId,
          tabId: tab.id,
          method: req.method || 'GET',
          url: req.url || '',
          resourceType: (params.type || 'other').toLowerCase(),
          statusCode: null,
          initiator,
          requestHeaders: req.headers || {},
          postData: req.postData,
          blocked: false,
          timestamp: Date.now(),
        };
        networkLog.unshift(entry);
        if (networkLog.length > 500) networkLog.pop();
        cdpRequestMap.set(`${tab.id}:${params.requestId}`, entry);
      } else if (method === 'Network.responseReceived') {
        const entry = cdpRequestMap.get(`${tab.id}:${params.requestId}`);
        if (entry && params.response) {
          entry.statusCode = params.response.status;
          entry.mimeType = params.response.mimeType;
          entry.responseHeaders = params.response.headers || {};
        }
      } else if (method === 'Network.loadingFailed') {
        const entry = cdpRequestMap.get(`${tab.id}:${params.requestId}`);
        if (entry && entry.statusCode === null) {
          entry.statusCode = -1;
        }
      }
    });
  } catch {
    // ignore if debugger cannot attach
  }

  wc.on('context-menu', (_e, params) => {
    const menu = Menu.buildFromTemplate([
      { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
      { label: 'Reload', click: () => wc.reload() },
      { type: 'separator' },
      ...(params.linkURL
        ? [
            {
              label: 'Open Link in New Tab',
              click: () => {
                const newId = createTabInternal(params.linkURL, tab.workspaceId, tab.containerId);
                activateTabInternal(newId);
              },
            },
            {
              label: 'Open Link in Container',
              submenu: containers
                .filter((c) => c.status !== 'destroyed')
                .map((c) => ({
                  label: `${c.name}${c.persistent ? '' : ' (Temp)'}`,
                  click: () => {
                    const newId = createTabInternal(params.linkURL, tab.workspaceId, c.id);
                    activateTabInternal(newId);
                  },
                })),
            },
            {
              label: 'Copy Link Address',
              click: () => clipboard.writeText(params.linkURL),
            },
            { type: 'separator' as const },
          ]
        : []),
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
      { role: 'selectAll' },
      { type: 'separator' },
      {
        label: 'Extract Data from Page...',
        click: () => mainWindow?.webContents.send('browser:shortcut', 'open-extraction-studio'),
      },
      {
        label: 'Inspect Element',
        click: () => wc.inspectElement(params.x, params.y),
      },
    ]);
    menu.popup();
  });

  wc.on('enter-html-full-screen', () => {
    mainWindow?.setFullScreen(true);
  });

  wc.on('leave-html-full-screen', () => {
    mainWindow?.setFullScreen(false);
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (disposition === 'new-window' || url.includes('accounts.google.com') || url.includes('oauth')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          title: 'Rosera',
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const newTabId = createTabInternal(url, tab.workspaceId, tab.containerId);
      activateTabInternal(newTabId);
    } else {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  wc.on('console-message', (event) => {
    const message = event.message;
    if (typeof message === 'string' && message.startsWith(RECORDER_MSG_PREFIX)) {
      try {
        const parsed = JSON.parse(message.slice(RECORDER_MSG_PREFIX.length));
        if (recordBrowserEvent(parsed)) {
          broadcastRecorderState();
        }
      } catch {
        // ignore malformed recorder event
      }
    } else if (typeof message === 'string' && message.startsWith(LIVE_EDIT_MSG_PREFIX)) {
      try {
        const parsed = JSON.parse(message.slice(LIVE_EDIT_MSG_PREFIX.length)) as Record<string, unknown>;
        void handleNativeDomEditEvent(wc, tab.id, tab.containerId, parsed).then((ev) => {
          if (ev) mainWindow?.webContents.send('live-edit:updated', ev);
        });
      } catch {
        // ignore malformed live-edit event
      }
    }
  });

  wc.on('did-finish-load', () => {
    if (getRecorderState().status === 'recording') {
      wc.executeJavaScript(buildRecorderInjectScript(tab.id)).catch(() => {});
    }
    void applyMatchingOverridesToPage(wc, tab.id, wc.getURL(), tab.containerId);
  });

  wc.on('did-start-loading', () => {
    tab.isLoading = true;
    cleanupOverridesOnRefresh(tab.id);
    broadcastState();
  });

  wc.on('did-stop-loading', () => {
    tab.isLoading = false;
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
    broadcastState();
  });

  wc.on('page-title-updated', (_e, title) => {
    tab.title = title || tab.url;
    broadcastState();
  });

  wc.on('page-favicon-updated', (_e, favicons) => {
    if (favicons.length > 0) {
      tab.favicon = favicons[0];
      broadcastState();
    }
  });

  wc.on('did-navigate', (_e, url) => {
    tab.url = url;
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
    if (
      syncTesting.active &&
      !syncTesting.paused &&
      syncTesting.syncNavigation &&
      tab.id === syncTesting.primaryTabId
    ) {
      for (const targetId of syncTesting.targetTabIds) {
        if (targetId === tab.id) continue;
        const targetTab = tabs.find((t) => t.id === targetId);
        if (targetTab && targetTab.url !== url) {
          targetTab.url = url;
          const tv = ensureViewLoaded(targetTab);
          if (tv) tv.webContents.loadURL(url).catch(() => {});
        }
      }
    }
    broadcastState();
  });

  wc.on('did-navigate-in-page', (_e, url) => {
    tab.url = url;
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
    void applyMatchingOverridesToPage(wc, tab.id, url, tab.containerId);
    broadcastState();
  });

  views.set(tab.id, view);
  return view;
}

function ensureViewLoaded(tab: TabInfo): WebContentsView | null {
  if (isInternalPage(tab.url)) return null;
  let view = views.get(tab.id);
  if (!view) {
    view = createViewForTab(tab);
    tab.isHibernated = false;
    view.webContents.loadURL(tab.url).catch(() => {});
  }
  return view;
}

function layoutViews(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const desired: Array<{
    view: WebContentsView;
    bounds: { x: number; y: number; width: number; height: number };
  }> = [];

  if (!lastBounds.overlayActive) {
    const collect = (tabId: string | null, rect: ViewportBounds['primary']) => {
      if (!tabId || !rect || rect.width <= 0 || rect.height <= 0) return;
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab || isInternalPage(tab.url) || tab.isHibernated) return;
      const view = ensureViewLoaded(tab);
      if (!view) return;
      desired.push({
        view,
        bounds: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      });
    };

    if (splitView.enabled) {
      collect(splitView.primaryTabId, lastBounds.primary);
      collect(splitView.secondaryTabId, lastBounds.secondary);
    } else {
      collect(activeTabId, lastBounds.primary);
    }
  }

  const desiredSet = new Set(desired.map((d) => d.view));
  const currentChildren = mainWindow.contentView.children;

  for (const view of views.values()) {
    if (!desiredSet.has(view) && currentChildren.includes(view)) {
      try {
        mainWindow.contentView.removeChildView(view);
      } catch {
        // ignore
      }
    }
  }

  for (const { view, bounds } of desired) {
    if (!currentChildren.includes(view)) {
      mainWindow.contentView.addChildView(view);
    }
    const prev = view.getBounds();
    if (
      prev.x !== bounds.x ||
      prev.y !== bounds.y ||
      prev.width !== bounds.width ||
      prev.height !== bounds.height
    ) {
      view.setBounds(bounds);
    }
  }
}

function createTabInternal(rawUrl?: string, workspaceId?: string, containerId?: string): string {
  const targetWs = workspaceId ?? activeWorkspaceId;
  const ws = workspaces.find((w) => w.id === targetWs);
  const resolvedContainerId = getContainerById(containerId ?? ws?.defaultContainerId).id;
  const url = normalizeUrl(rawUrl ?? NEWTAB_URL);
  const id = nextId('tab');
  const tab: TabInfo = {
    id,
    workspaceId: targetWs,
    containerId: resolvedContainerId,
    title: isInternalPage(url) ? getInternalTitle(url) : url,
    url,
    favicon: '',
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    isPinned: false,
    isHibernated: false,
    blockedCount: 0,
  };
  tabs.push(tab);

  if (!isInternalPage(url)) {
    const view = createViewForTab(tab);
    view.webContents.loadURL(url).catch(() => {});
  }

  broadcastState();
  return id;
}

function activateTabInternal(tabId: string, pane?: 'primary' | 'secondary'): void {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab) return;

  activeWorkspaceId = tab.workspaceId;
  activeTabId = tabId;

  if (tab.isHibernated && !isInternalPage(tab.url)) {
    tab.isHibernated = false;
    ensureViewLoaded(tab);
  }

  if (splitView.enabled) {
    const targetPane = pane ?? splitView.focusedPane;
    if (targetPane === 'primary') {
      splitView.primaryTabId = tabId;
    } else {
      splitView.secondaryTabId = tabId;
    }
    splitView.focusedPane = targetPane;
  } else {
    splitView.primaryTabId = tabId;
  }

  layoutViews();
  broadcastState();
}

function closeTabInternal(tabId: string): void {
  const idx = tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return;

  const [removed] = tabs.splice(idx, 1);
  const view = views.get(tabId);
  if (view) {
    webContentsIdToTabId.delete(view.webContents.id);
    try {
      mainWindow?.contentView.removeChildView(view);
    } catch {
      // ignore
    }
    view.webContents.close();
    views.delete(tabId);
  }
  clearRealtimeForTab(tabId);
  clearStorageForTab(tabId);
  cleanupOverridesOnTabClose(tabId);

  const ctn = containers.find((c) => c.id === removed.containerId);
  if (ctn && !ctn.persistent && ctn.lifecycle === 'on_last_tab_close') {
    const remainingForContainer = tabs.some((t) => t.containerId === ctn.id);
    if (!remainingForContainer) {
      void destroyContainerData(ctn);
      containers = containers.filter((c) => c.id !== ctn.id);
    }
  }

  const wsTabs = tabs.filter((t) => t.workspaceId === removed.workspaceId);
  if (wsTabs.length === 0) {
    const fallbackId = createTabInternal(NEWTAB_URL, removed.workspaceId);
    activateTabInternal(fallbackId);
    return;
  }

  if (activeTabId === tabId) {
    const nextTab = wsTabs[Math.min(idx, wsTabs.length - 1)] ?? wsTabs[0];
    activeTabId = nextTab.id;
  }
  if (splitView.primaryTabId === tabId) {
    splitView.primaryTabId = activeTabId;
  }
  if (splitView.secondaryTabId === tabId) {
    splitView.secondaryTabId = wsTabs.find((t) => t.id !== splitView.primaryTabId)?.id ?? null;
  }

  layoutViews();
  broadcastState();
}

function createWindow(): void {
  const iconPath = path.join(
    __dirname,
    '../electron/assets',
    process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  );

  mainWindow = new BrowserWindow({
    title: 'Rosera Browser',
    icon: iconPath,
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  wireShortcuts(mainWindow.webContents);

  if (process.env.ROSERA_DEV === '1') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.on('closed', () => {
    for (const view of views.values()) {
      view.webContents.close();
    }
    views.clear();
    webContentsIdToTabId.clear();
    mainWindow = null;
  });

  if (tabs.length === 0) {
    const firstId = createTabInternal(NEWTAB_URL, activeWorkspaceId);
    activeTabId = firstId;
    splitView.primaryTabId = firstId;
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.setAppUserModelId('com.rosera.browser');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('remote-debugging-port', '9222');

app.on('certificate-error', (event, _webContents, _url, _error, _certificate, callback) => {
  event.preventDefault();
  callback(true);
});

app.whenReady().then(() => {
  nativeTheme.themeSource = 'light';
  containers = loadContainers();
  setupPrivacyAndNetwork();

  startMcpServer(
    {
      getActiveWebContents: () => (activeTabId ? views.get(activeTabId)?.webContents ?? null : null),
      getActiveTabId: () => activeTabId,
      navigate: async (rawUrl: string) => {
        if (!activeTabId) return;
        const tab = tabs.find((t) => t.id === activeTabId);
        if (!tab) return;
        const url = normalizeUrl(rawUrl);
        tab.url = url;
        tab.isHibernated = false;
        const v = ensureViewLoaded(tab);
        if (v) await v.webContents.loadURL(url).catch(() => {});
        layoutViews();
        broadcastState();
      },
      createTab: async (rawUrl: string) => {
        const id = createTabInternal(rawUrl, activeWorkspaceId);
        activateTabInternal(id);
        return id;
      },
      getNetworkLog: (tabId?: string) =>
        tabId ? networkLog.filter((n) => n.tabId === tabId) : networkLog,
      getConsoleLog: (tabId?: string) =>
        tabId ? consoleLog.filter((c) => c.tabId === tabId) : consoleLog,
      executeReplay: (req: ReplayRequest) =>
        executeReplayRequest(`mcp-${Date.now()}`, req, null),
      getRealtimeSnapshot: (tabId?: string) => getRealtimeSnapshot(tabId),
      getStorageOverview: async (tabId: string) => {
        const v = views.get(tabId);
        return v ? getStorageOverview(v.webContents, tabId) : null;
      },
      searchNonSensitiveStorage: async (tabId: string, query: string) => {
        const v = views.get(tabId);
        if (!v) return [];
        const origin = (() => {
          try {
            return new URL(v.webContents.getURL()).origin;
          } catch {
            return '';
          }
        })();
        const q = query.toLowerCase();
        const [ls, ss, cookies] = await Promise.all([
          getDomStorage(v.webContents, origin, true),
          getDomStorage(v.webContents, origin, false),
          listCookies(v.webContents, v.webContents.getURL()),
        ]);
        return {
          localStorage: ls.filter((e) => !e.sensitive && (e.key.toLowerCase().includes(q) || e.value.toLowerCase().includes(q))),
          sessionStorage: ss.filter((e) => !e.sensitive && (e.key.toLowerCase().includes(q) || e.value.toLowerCase().includes(q))),
          cookies: cookies.filter((c) => !c.sensitive && !c.httpOnly && (c.name.toLowerCase().includes(q) || c.value.toLowerCase().includes(q))),
        };
      },
      listWorkflows: () => loadWorkflows(),
      saveWorkflow: (wf: WorkflowDefinition) => saveWorkflow(wf),
      runWorkflowById: async (id: string) => {
        const wf = loadWorkflows().find((w) => w.id === id);
        if (!wf) return null;
        return runWorkflow(wf, { targetTabId: activeTabId }, getWorkflowBridge());
      },
      controlWorkflow: (executionId: string, action: 'pause' | 'resume' | 'cancel') => {
        if (action === 'pause') pauseWorkflowExecution(executionId);
        else if (action === 'resume') resumeWorkflowExecution(executionId);
        else cancelWorkflowExecution(executionId);
      },
      getWorkflowReports: () => loadExecutionReports(),
      analyzePageStructure: async (tabId: string) => {
        const view = views.get(tabId);
        if (!view) return null;
        return analyzePageStructure(view.webContents);
      },
      listExtractionTemplates: () => loadExtractionTemplates(),
      runExtractionTemplate: async (idOrName: string, maxPages?: number) => {
        const tpl = loadExtractionTemplates().find(
          (t) => t.id === idOrName || t.name.toLowerCase() === idOrName.toLowerCase()
        );
        if (!tpl) return null;
        const view = activeTabId ? views.get(activeTabId) : undefined;
        return runExtractionJob(
          tpl,
          { targetWc: view?.webContents ?? null, maxPagesOverride: maxPages },
          (prog) => mainWindow?.webContents.send('extraction:job-progress', prog)
        );
      },
      listExtractionRuns: () => loadExtractionRuns(),
      listContainers: () => containers.filter((c) => c.status !== 'destroyed'),
      createContainer: (opts) => createContainerInternal(opts),
      getContainer: (id: string) => containers.find((c) => c.id === id) ?? null,
      updateContainer: (id: string, patch: Partial<ContainerConfig>) => {
        const c = containers.find((x) => x.id === id);
        if (!c) return null;
        Object.assign(c, patch);
        c.lastActiveAt = new Date().toISOString();
        void applyContainerProxy(c);
        for (const t of tabs.filter((tb) => tb.containerId === c.id)) {
          const v = views.get(t.id);
          if (v) void applyViewEmulation(v.webContents, c);
        }
        saveContainers(containers);
        broadcastState();
        return c;
      },
      activateContainer: (id: string) => {
        const c = containers.find((x) => x.id === id && x.status !== 'destroyed');
        if (!c) return false;
        c.status = 'active';
        c.lastActiveAt = new Date().toISOString();
        saveContainers(containers);
        broadcastState();
        return true;
      },
      suspendContainer: (id: string) => suspendContainerInternal(id),
      destroyContainer: (id: string) => destroyContainerInternal(id),
      listContainerTabs: (id: string) => tabs.filter((t) => t.containerId === id),
      runWorkflowInContainer: async (workflowId: string, containerId: string) => {
        const wf = loadWorkflows().find((w) => w.id === workflowId);
        if (!wf) return null;
        const tabId = createTabInternal(NEWTAB_URL, activeWorkspaceId, containerId);
        return runWorkflow(wf, { targetTabId: tabId }, getWorkflowBridge());
      },
      getContainerResources: () => {
        const netCounts = new Map<string, number>();
        for (const n of networkLog) {
          const t = tabs.find((tb) => tb.id === n.tabId);
          if (t) netCounts.set(t.containerId, (netCounts.get(t.containerId) ?? 0) + 1);
        }
        return getContainerResources(containers, tabs, activeTabId, netCounts);
      },
      compareEnvironments: async (leftTabId: string, rightTabId: string) => {
        const lv = views.get(leftTabId);
        const rv = views.get(rightTabId);
        const lt = tabs.find((t) => t.id === leftTabId);
        const rt = tabs.find((t) => t.id === rightTabId);
        if (!lv || !rv || !lt || !rt) return null;
        const [left, right] = await Promise.all([
          captureSideSnapshot(
            lv.webContents,
            lt.id,
            getContainerById(lt.containerId),
            networkLog.filter((n) => n.tabId === lt.id).length,
            consoleLog.filter((c) => c.tabId === lt.id && c.level === 'error').length
          ),
          captureSideSnapshot(
            rv.webContents,
            rt.id,
            getContainerById(rt.containerId),
            networkLog.filter((n) => n.tabId === rt.id).length,
            consoleLog.filter((c) => c.tabId === rt.id && c.level === 'error').length
          ),
        ]);
        return buildComparisonResult(left, right);
      },
      getWorkflowHostBridge: () => getWorkflowBridge(),
    },
    8765
  );

  ipcMain.handle('search:query', async (_e, query: string) => runRoseraSearch(query));

  ipcMain.handle(
    'capture:page-payloads',
    async (_e, tabId: string): Promise<PagePayloadsResult> => {
      const tab = tabs.find((t) => t.id === tabId);
      const view = views.get(tabId);
      if (!tab || !view) {
        return {
          ok: false,
          pageUrl: '',
          pageTitle: '',
          capturedAt: new Date().toISOString(),
          entries: [],
          error: 'Open any website first (not an internal Rosera page).',
        };
      }

      const startTs = Date.now();
      // Remove older entries for this tab so we capture this fresh reload cleanly
      for (let i = networkLog.length - 1; i >= 0; i--) {
        if (networkLog[i].tabId === tabId) networkLog.splice(i, 1);
      }

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          view.webContents.removeListener('did-stop-loading', onStop);
          resolve();
        };
        const onStop = () => {
          setTimeout(finish, 900);
        };
        const timer = setTimeout(finish, 10000);
        view.webContents.once('did-stop-loading', onStop);
        view.webContents.reloadIgnoringCache();
      });

      const captured = networkLog
        .filter((n) => n.tabId === tabId && n.timestamp >= startTs - 100)
        .slice()
        .reverse();

      // Hydrate response bodies for XHR, Fetch, Document, Script, and JSON responses
      await Promise.all(
        captured.map(async (entry) => {
          if (!entry.requestId || entry.blocked) return;
          const rt = entry.resourceType;
          const isTextLike =
            rt === 'xhr' ||
            rt === 'fetch' ||
            rt === 'document' ||
            rt === 'script' ||
            (entry.mimeType && /json|javascript|text|xml|html/i.test(entry.mimeType));
          if (!isTextLike) return;
          try {
            const bodyRes = await view.webContents.debugger.sendCommand('Network.getResponseBody', {
              requestId: entry.requestId,
            });
            if (!bodyRes.base64Encoded && typeof bodyRes.body === 'string') {
              entry.responseBody = bodyRes.body.slice(0, 40000);
            }
          } catch {
            // body may not be available for redirects/empty responses
          }
        })
      );

      return {
        ok: true,
        pageUrl: view.webContents.getURL(),
        pageTitle: view.webContents.getTitle(),
        capturedAt: new Date().toISOString(),
        entries: captured,
      };
    }
  );

  ipcMain.handle('picker:stop', async (_e, tabId: string) => {
    const view = views.get(tabId);
    if (!view) return;
    await view.webContents
      .executeJavaScript('window.__roseraCancelPicker && window.__roseraCancelPicker()')
      .catch(() => {});
  });

  ipcMain.handle('picker:start', async (_e, tabId: string): Promise<PickerResult> => {
    const view = views.get(tabId);
    if (!view) {
      return { ok: false, error: 'Open any website first (not an internal Rosera page).' };
    }
    try {
      view.webContents.focus();
      const result = await view.webContents.executeJavaScript(
        `(() => new Promise((resolve) => {
          if (window.__roseraCancelPicker) window.__roseraCancelPicker();

          const root = document.body || document.documentElement;
          const banner = document.createElement('div');
          banner.textContent = 'Rosera Pick JSON active — hover & click any element (Esc to cancel)';
          Object.assign(banner.style, {
            position: 'fixed',
            top: '12px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: '2147483647',
            padding: '7px 14px',
            borderRadius: '999px',
            background: '#ff3b9a',
            color: '#ffffff',
            fontSize: '12px',
            fontWeight: '600',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            boxShadow: '0 6px 20px rgba(255, 59, 154, 0.35)',
            pointerEvents: 'none',
          });

          const box = document.createElement('div');
          box.id = '__rosera_picker_box';
          Object.assign(box.style, {
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: '2147483646',
            border: '2px solid #ff3b9a',
            background: 'rgba(255, 59, 154, 0.14)',
            borderRadius: '6px',
            transition: 'all 0.05s ease-out',
            display: 'none',
          });

          const badge = document.createElement('div');
          Object.assign(badge.style, {
            position: 'absolute',
            top: '-22px',
            left: '0',
            padding: '2px 7px',
            borderRadius: '5px',
            background: '#ff3b9a',
            color: '#ffffff',
            fontSize: '11px',
            fontWeight: '600',
            fontFamily: 'system-ui, sans-serif',
            whiteSpace: 'nowrap',
          });
          box.appendChild(badge);
          root.appendChild(box);
          root.appendChild(banner);

          let currentEl = null;

          const buildSelector = (el) => {
            if (!el || el.nodeType !== 1) return '';
            if (el.id) return '#' + CSS.escape(el.id);
            const tag = el.tagName.toLowerCase();
            const cls = Array.from(el.classList || []).slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
            return tag + cls;
          };

          const cleanup = () => {
            document.removeEventListener('mousemove', onMove, true);
            document.removeEventListener('pointerdown', onPick, true);
            document.removeEventListener('click', blockClick, true);
            document.removeEventListener('keydown', onKey, true);
            box.remove();
            banner.remove();
            delete window.__roseraCancelPicker;
          };

          window.__roseraCancelPicker = () => {
            cleanup();
            resolve({ ok: true, cancelled: true });
          };

          const onMove = (e) => {
            const el = document.elementFromPoint(e.clientX, e.clientY);
            if (!el || el === box || el === banner || box.contains(el)) return;
            currentEl = el;
            const r = el.getBoundingClientRect();
            box.style.display = 'block';
            box.style.left = r.left + 'px';
            box.style.top = r.top + 'px';
            box.style.width = r.width + 'px';
            box.style.height = r.height + 'px';
            badge.textContent = buildSelector(el) || el.tagName.toLowerCase();
          };

          const onKey = (e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              cleanup();
              resolve({ ok: true, cancelled: true });
            }
          };

          const blockClick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
          };

          const extractNode = (el) => {
            const attrs = {};
            for (const a of Array.from(el.attributes || [])) {
              attrs[a.name] = a.value;
            }
            const links = Array.from(el.querySelectorAll('a[href]')).slice(0, 20).map((a) => ({
              text: (a.innerText || '').trim().slice(0, 100),
              href: a.href,
            }));
            const images = Array.from(el.querySelectorAll('img[src]')).slice(0, 10).map((img) => ({
              alt: img.alt || '',
              src: img.src,
            }));
            let siblings = [];
            if (el.parentElement) {
              const sel = buildSelector(el);
              if (sel) {
                const peers = Array.from(el.parentElement.children).filter(
                  (c) => c.tagName === el.tagName
                );
                if (peers.length > 1) {
                  siblings = peers.slice(0, 20).map((p) => ({
                    text: (p.innerText || '').trim().slice(0, 200),
                    href: p.getAttribute('href') || p.querySelector('a[href]')?.href || undefined,
                  }));
                }
              }
            }
            return {
              pageUrl: location.href,
              pageTitle: document.title,
              selector: buildSelector(el),
              tag: el.tagName.toLowerCase(),
              text: (el.innerText || el.textContent || '').trim().slice(0, 2000),
              attributes: attrs,
              links: links.length ? links : undefined,
              images: images.length ? images : undefined,
              repeatingItems: siblings.length > 1 ? siblings : undefined,
            };
          };

          const onPick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            const target = currentEl || document.elementFromPoint(e.clientX, e.clientY) || e.target;
            const data = extractNode(target);
            setTimeout(cleanup, 30);
            resolve({
              ok: true,
              cancelled: false,
              selector: data.selector,
              json: JSON.stringify(data, null, 2),
            });
          };

          document.addEventListener('mousemove', onMove, true);
          document.addEventListener('pointerdown', onPick, true);
          document.addEventListener('click', blockClick, true);
          document.addEventListener('keydown', onKey, true);
        }))()`,
        true
      );
      return result as PickerResult;
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  });

  ipcMain.handle('browser:get-state', () => getState());

  ipcMain.handle('browser:create-tab', (_e, url?: string, workspaceId?: string, containerId?: string) => {
    const id = createTabInternal(url, workspaceId, containerId);
    activateTabInternal(id);
    return id;
  });

  ipcMain.handle('browser:close-tab', (_e, tabId: string) => {
    closeTabInternal(tabId);
  });

  ipcMain.handle('browser:activate-tab', (_e, tabId: string, pane?: 'primary' | 'secondary') => {
    activateTabInternal(tabId, pane);
  });

  ipcMain.handle('browser:navigate', (_e, tabId: string, input: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const url = normalizeUrl(input);
    tab.url = url;
    tab.isHibernated = false;

    if (isInternalPage(url)) {
      const existing = views.get(tabId);
      if (existing) {
        webContentsIdToTabId.delete(existing.webContents.id);
        try {
          mainWindow?.contentView.removeChildView(existing);
        } catch {
          // ignore
        }
        existing.webContents.close();
        views.delete(tabId);
      }
      tab.title = getInternalTitle(url);
      tab.favicon = '';
      tab.isLoading = false;
      tab.canGoBack = false;
      tab.canGoForward = false;
    } else {
      const view = ensureViewLoaded(tab);
      view?.webContents.loadURL(url).catch(() => {});
    }
    layoutViews();
    broadcastState();
  });

  ipcMain.handle('browser:go-back', (_e, tabId: string) => {
    const view = views.get(tabId);
    if (view?.webContents.navigationHistory.canGoBack()) {
      view.webContents.navigationHistory.goBack();
    }
  });

  ipcMain.handle('browser:go-forward', (_e, tabId: string) => {
    const view = views.get(tabId);
    if (view?.webContents.navigationHistory.canGoForward()) {
      view.webContents.navigationHistory.goForward();
    }
  });

  ipcMain.handle('browser:reload', (_e, tabId: string) => {
    views.get(tabId)?.webContents.reload();
  });

  ipcMain.handle('browser:stop', (_e, tabId: string) => {
    views.get(tabId)?.webContents.stop();
  });

  ipcMain.handle('browser:toggle-pin', (_e, tabId: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    tab.isPinned = !tab.isPinned;
    broadcastState();
  });

  ipcMain.handle('browser:hibernate-tab', (_e, tabId: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || tab.url === NEWTAB_URL) return;
    const view = views.get(tabId);
    if (view) {
      webContentsIdToTabId.delete(view.webContents.id);
      try {
        mainWindow?.contentView.removeChildView(view);
      } catch {
        // ignore
      }
      view.webContents.close();
      views.delete(tabId);
    }
    tab.isHibernated = true;
    tab.isLoading = false;
    layoutViews();
    broadcastState();
  });

  ipcMain.handle('browser:switch-workspace', (_e, workspaceId: string) => {
    if (!workspaces.some((w) => w.id === workspaceId)) return;
    activeWorkspaceId = workspaceId;
    let wsTabs = tabs.filter((t) => t.workspaceId === workspaceId);
    if (wsTabs.length === 0) {
      const id = createTabInternal(NEWTAB_URL, workspaceId);
      wsTabs = tabs.filter((t) => t.workspaceId === workspaceId);
      activeTabId = id;
    } else {
      activeTabId = wsTabs[0].id;
    }
    if (splitView.enabled) {
      splitView.primaryTabId = activeTabId;
      splitView.secondaryTabId = wsTabs[1]?.id ?? null;
    }
    layoutViews();
    broadcastState();
  });

  ipcMain.handle('browser:create-workspace', (_e, name: string, accent = '#FF4DA6') => {
    const id = nextId('ws');
    workspaces.push({ id, name: name.trim() || 'Workspace', accent });
    activeWorkspaceId = id;
    const firstTab = createTabInternal(NEWTAB_URL, id);
    activeTabId = firstTab;
    layoutViews();
    broadcastState();
    return id;
  });

  ipcMain.handle('browser:toggle-split-view', () => {
    splitView.enabled = !splitView.enabled;
    if (splitView.enabled) {
      splitView.primaryTabId = activeTabId;
      const wsTabs = tabs.filter((t) => t.workspaceId === activeWorkspaceId && t.id !== activeTabId);
      if (wsTabs.length > 0) {
        splitView.secondaryTabId = wsTabs[0].id;
      } else {
        splitView.secondaryTabId = createTabInternal(NEWTAB_URL, activeWorkspaceId);
      }
      splitView.focusedPane = 'primary';
    } else {
      activeTabId =
        splitView.focusedPane === 'secondary' && splitView.secondaryTabId
          ? splitView.secondaryTabId
          : splitView.primaryTabId ?? activeTabId;
    }
    layoutViews();
    broadcastState();
  });

  ipcMain.handle('browser:focus-pane', (_e, pane: 'primary' | 'secondary') => {
    splitView.focusedPane = pane;
    const targetId = pane === 'primary' ? splitView.primaryTabId : splitView.secondaryTabId;
    if (targetId) activeTabId = targetId;
    broadcastState();
  });

  // Privacy & Stealth
  ipcMain.handle('privacy:toggle-shield', () => {
    privacyState.shieldEnabled = !privacyState.shieldEnabled;
    broadcastState();
  });

  ipcMain.handle('privacy:toggle-stealth', () => {
    privacyState.stealthEnabled = !privacyState.stealthEnabled;
    for (const view of views.values()) {
      view.webContents.setWebRTCIPHandlingPolicy(
        privacyState.stealthEnabled ? 'disable_non_proxied_udp' : 'default'
      );
    }
    broadcastState();
  });

  ipcMain.handle('privacy:toggle-unrestricted', () => {
    privacyState.unrestrictedMode = !privacyState.unrestrictedMode;
    broadcastState();
  });

  ipcMain.handle('browser:open-devtools', (_e, tabId: string) => {
    const view = views.get(tabId);
    if (view) {
      view.webContents.openDevTools({ mode: 'detach' });
    } else {
      mainWindow?.webContents.openDevTools({ mode: 'detach' });
    }
  });

  ipcMain.handle('browser:find-in-page', (_e, tabId: string, text: string, forward = true) => {
    const view = views.get(tabId);
    if (view && text) {
      view.webContents.findInPage(text, { forward });
    }
  });

  ipcMain.handle('browser:stop-find', (_e, tabId: string) => {
    const view = views.get(tabId);
    view?.webContents.stopFindInPage('clearSelection');
  });

  ipcMain.handle('privacy:set-proxy', async (_e, proxyUrl: string) => {
    const trimmed = proxyUrl.trim();
    privacyState.proxyUrl = trimmed;
    await session.defaultSession.setProxy(
      trimmed ? { proxyRules: trimmed } : { mode: 'direct' }
    );
    broadcastState();
  });

  // Network & Scraper & Injector
  ipcMain.handle('network:get-log', (_e, tabId?: string) => {
    if (!tabId) return networkLog.slice(0, 200);
    return networkLog.filter((n) => n.tabId === tabId).slice(0, 200);
  });

  ipcMain.handle(
    'network:get-body',
    async (_e, tabId: string, requestId: string): Promise<NetworkBodyResult> => {
      const view = views.get(tabId);
      if (!view) return { ok: false, body: '', error: 'Tab not active.' };
      try {
        const res = await view.webContents.debugger.sendCommand('Network.getResponseBody', {
          requestId,
        });
        return {
          ok: true,
          body: res.body ?? '',
          base64Encoded: Boolean(res.base64Encoded),
        };
      } catch (err) {
        return { ok: false, body: '', error: String(err) };
      }
    }
  );

  ipcMain.handle('network:clear-log', () => {
    networkLog.length = 0;
    cdpRequestMap.clear();
  });

  ipcMain.handle('console:get-log', (_e, tabId?: string) => {
    if (!tabId) return consoleLog.slice(0, 200);
    return consoleLog.filter((c) => c.tabId === tabId).slice(0, 200);
  });

  ipcMain.handle('console:clear-log', () => {
    consoleLog.length = 0;
  });

  ipcMain.handle(
    'fetch:set-mock',
    async (_e, tabId: string, rule: MockRule): Promise<{ ok: boolean; error?: string }> => {
      const view = views.get(tabId);
      if (!view) return { ok: false, error: 'Open a web page first.' };
      try {
        if (rule.enabled && rule.urlPattern.trim()) {
          tabMockRules.set(tabId, rule);
          await view.webContents.debugger.sendCommand('Fetch.enable', {
            patterns: [{ urlPattern: rule.urlPattern.trim(), requestStage: 'Request' }],
          });
        } else {
          tabMockRules.delete(tabId);
          await view.webContents.debugger.sendCommand('Fetch.disable').catch(() => {});
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: String(err) };
      }
    }
  );

  ipcMain.handle(
    'scraper:batch',
    async (_e, rawUrls: string[], selector?: string): Promise<BatchScrapeItem[]> => {
      const urls = rawUrls
        .map((u) => u.trim())
        .filter((u) => u.startsWith('http://') || u.startsWith('https://'))
        .slice(0, 20);

      const scrapeOne = async (url: string): Promise<BatchScrapeItem> => {
        const win = new BrowserWindow({
          show: false,
          width: 1280,
          height: 800,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        try {
          await Promise.race([
            win.loadURL(url),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout (12s)')), 12000)),
          ]);
          const title = win.webContents.getTitle();
          const data = selector?.trim()
            ? await win.webContents.executeJavaScript(buildSelectorExtractJS(selector.trim()))
            : await win.webContents.executeJavaScript(HTML_TO_MARKDOWN_JS);
          return { url, ok: true, title, data };
        } catch (err) {
          return { url, ok: false, error: String(err) };
        } finally {
          if (!win.isDestroyed()) win.close();
        }
      };

      const results: BatchScrapeItem[] = [];
      const concurrency = 4;
      for (let i = 0; i < urls.length; i += concurrency) {
        const chunk = urls.slice(i, i + concurrency);
        const chunkRes = await Promise.all(chunk.map(scrapeOne));
        results.push(...chunkRes);
      }
      return results;
    }
  );

  ipcMain.handle('scraper:python', async (_e, tabId: string): Promise<ScrapeResult> => {
    const view = views.get(tabId);
    if (!view) return { ok: false, data: '', error: 'Open a web page first.' };
    try {
      const html = String(
        (await view.webContents.executeJavaScript('document.documentElement.outerHTML')) ?? ''
      );
      const url = view.webContents.getURL();
      const scriptCandidates = [
        path.join(__dirname, 'python_extractor.py'),
        path.join(__dirname, '..', 'electron', 'python_extractor.py'),
      ];
      const scriptPath = scriptCandidates.find((p) => fs.existsSync(p));
      if (!scriptPath) {
        return { ok: false, data: '', error: 'python_extractor.py not found.' };
      }

      const jsonOut = await new Promise<string>((resolve, reject) => {
        const py = spawn('python', [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        py.stdout.on('data', (chunk) => {
          stdout += chunk.toString('utf8');
        });
        py.stderr.on('data', (chunk) => {
          stderr += chunk.toString('utf8');
        });
        py.on('error', (err) => reject(err));
        py.on('close', (code) => {
          if (code === 0) resolve(stdout);
          else reject(new Error(stderr || `Python exited with code ${code}`));
        });
        py.stdin.write(JSON.stringify({ url, html }));
        py.stdin.end();
      });

      return { ok: true, data: jsonOut };
    } catch (err) {
      return { ok: false, data: '', error: String(err) };
    }
  });

  ipcMain.handle(
    'scraper:run',
    async (
      _e,
      tabId: string,
      mode: 'markdown' | 'links' | 'text' | 'selector',
      selector?: string
    ): Promise<ScrapeResult> => {
      const view = views.get(tabId);
      if (!view) {
        return { ok: false, data: '', error: 'Open a web page first (not New Tab).' };
      }
      try {
        if (mode === 'markdown') {
          const md = await view.webContents.executeJavaScript(HTML_TO_MARKDOWN_JS);
          return { ok: true, data: String(md ?? '') };
        }
        if (mode === 'text') {
          const text = await view.webContents.executeJavaScript(
            'document.body ? document.body.innerText : ""'
          );
          return { ok: true, data: String(text ?? '') };
        }
        if (mode === 'links') {
          const links = await view.webContents.executeJavaScript(EXTRACT_LINKS_JS);
          return {
            ok: true,
            count: Array.isArray(links) ? links.length : 0,
            data: JSON.stringify(links, null, 2),
          };
        }
        if (mode === 'selector') {
          if (!selector?.trim()) {
            return { ok: false, data: '', error: 'Enter a CSS selector.' };
          }
          const result = await view.webContents.executeJavaScript(
            buildSelectorExtractJS(selector.trim())
          );
          return {
            ok: true,
            count: result?.count ?? 0,
            data: JSON.stringify(result?.items ?? [], null, 2),
          };
        }
        return { ok: false, data: '', error: 'Unknown scrape mode.' };
      } catch (err) {
        return { ok: false, data: '', error: String(err) };
      }
    }
  );

  ipcMain.handle('injector:run-js', async (_e, tabId: string, code: string): Promise<ScrapeResult> => {
    const view = views.get(tabId);
    if (!view) return { ok: false, data: '', error: 'Open a web page first.' };
    try {
      const res = await view.webContents.executeJavaScript(code);
      return {
        ok: true,
        data: typeof res === 'string' ? res : JSON.stringify(res, null, 2) ?? String(res),
      };
    } catch (err) {
      return { ok: false, data: '', error: String(err) };
    }
  });

  ipcMain.handle('injector:insert-css', async (_e, tabId: string, css: string): Promise<ScrapeResult> => {
    const view = views.get(tabId);
    if (!view) return { ok: false, data: '', error: 'Open a web page first.' };
    try {
      await view.webContents.insertCSS(css);
      return { ok: true, data: 'CSS injected.' };
    } catch (err) {
      return { ok: false, data: '', error: String(err) };
    }
  });

  ipcMain.handle('capture:screenshot', async (_e, tabId: string) => {
    const view = views.get(tabId);
    if (!view || !mainWindow) return { ok: false };
    const image = await view.webContents.capturePage();
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Rosera Screenshot',
      defaultPath: 'rosera-capture.png',
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, image.toPNG());
    return { ok: true, path: filePath };
  });

  ipcMain.handle('capture:pdf', async (_e, tabId: string) => {
    const view = views.get(tabId);
    if (!view || !mainWindow) return { ok: false };
    const pdfBuffer = await view.webContents.printToPDF({ printBackground: true });
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Page as PDF',
      defaultPath: 'rosera-page.pdf',
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, pdfBuffer);
    return { ok: true, path: filePath };
  });

  // API Replay Studio IPCs
  ipcMain.handle('replay:get-store', () => loadReplayStore());
  ipcMain.handle('replay:save-store', (_e, store: ReplayStoreData) => {
    saveReplayStore(store);
  });
  ipcMain.handle(
    'replay:execute',
    (_e, executionId: string, req: ReplayRequest, env?: ReplayEnvironment | null, containerId?: string) => {
      const targetSes = containerId ? getContainerSession(getContainerById(containerId), sessionHooks) : undefined;
      return executeReplayRequest(executionId, req, env, targetSes);
    }
  );
  ipcMain.handle(
    'replay:execute-stream',
    (_e, executionId: string, req: ReplayRequest, env?: ReplayEnvironment | null, containerId?: string) => {
      const targetSes = containerId ? getContainerSession(getContainerById(containerId), sessionHooks) : undefined;
      return executeStreamingRequest(
        executionId,
        req,
        env,
        (chunk) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('replay:stream-chunk', chunk);
          }
        },
        targetSes
      );
    }
  );
  ipcMain.handle('replay:cancel', (_e, executionId: string) =>
    cancelReplayExecution(executionId)
  );
  ipcMain.handle('replay:import-curl', (_e, raw: string) => parseCurlCommand(raw));
  ipcMain.handle('replay:import-collection', (_e, rawJson: string) => {
    try {
      return { ok: true, collection: importCollectionFromJson(rawJson) };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  });
  ipcMain.handle(
    'replay:export-response',
    async (_e, defaultName: string, content: string, isBase64: boolean) => {
      if (!mainWindow) return { ok: false };
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Response',
        defaultPath: defaultName || 'response.json',
      });
      if (canceled || !filePath) return { ok: false };
      fs.writeFileSync(filePath, isBase64 ? Buffer.from(content, 'base64') : content);
      return { ok: true, path: filePath };
    }
  );

  // WebSocket & SSE Realtime Inspector IPCs
  ipcMain.handle('realtime:get-snapshot', (_e, tabId?: string) => getRealtimeSnapshot(tabId));
  ipcMain.handle('realtime:set-paused', (_e, p: boolean) => setRealtimePaused(p));
  ipcMain.handle('realtime:set-limit', (_e, lim: number) => setRealtimeLimit(lim));
  ipcMain.handle('realtime:clear', (_e, tabId?: string) => {
    clearRealtimeForTab(tabId);
    scheduleRealtimeNotify();
  });
  ipcMain.handle('realtime:pg-connect', (_e, url: string, protocols: string[]) => {
    const c = pgConnect(url, protocols, scheduleRealtimeNotify);
    scheduleRealtimeNotify();
    return c;
  });
  ipcMain.handle(
    'realtime:pg-send',
    (_e, connectionId: string, payload: string, mode: 'text' | 'json' | 'binary') => {
      const r = pgSend(connectionId, payload, mode);
      scheduleRealtimeNotify();
      return r;
    }
  );
  ipcMain.handle('realtime:pg-disconnect', (_e, connectionId: string) => {
    pgDisconnect(connectionId);
    scheduleRealtimeNotify();
  });
  ipcMain.handle('realtime:get-sessions', () => loadRealtimeSessions());
  ipcMain.handle('realtime:save-session', (_e, name: string, tabId?: string) =>
    saveRealtimeSession(name, tabId)
  );
  ipcMain.handle('realtime:delete-session', (_e, id: string) => deleteRealtimeSession(id));

  // Storage Explorer IPCs
  ipcMain.handle('storage:overview', async (_e, tabId: string) => {
    const v = views.get(tabId);
    return v ? getStorageOverview(v.webContents, tabId) : null;
  });
  ipcMain.handle('storage:cookies-list', async (_e, tabId: string, url?: string) => {
    const v = views.get(tabId);
    return v ? listCookies(v.webContents, url ?? v.webContents.getURL()) : [];
  });
  ipcMain.handle(
    'storage:cookies-set',
    async (_e, tabId: string, originUrl: string, cookie: Omit<CookieItem, 'size' | 'sensitive'>) => {
      const v = views.get(tabId);
      if (v) await setCookie(v.webContents, originUrl, cookie);
    }
  );
  ipcMain.handle('storage:cookies-remove', async (_e, tabId: string, url: string, name: string) => {
    const v = views.get(tabId);
    if (v) await removeCookie(v.webContents, url, name);
  });
  ipcMain.handle('storage:dom-list', async (_e, tabId: string, origin: string, isLocal: boolean) => {
    const v = views.get(tabId);
    return v ? getDomStorage(v.webContents, origin, isLocal) : [];
  });
  ipcMain.handle(
    'storage:dom-set',
    async (_e, tabId: string, origin: string, isLocal: boolean, key: string, value: string) => {
      const v = views.get(tabId);
      if (v) await setDomStorageItem(v.webContents, origin, isLocal, key, value);
    }
  );
  ipcMain.handle(
    'storage:dom-remove',
    async (_e, tabId: string, origin: string, isLocal: boolean, key: string) => {
      const v = views.get(tabId);
      if (v) await removeDomStorageItem(v.webContents, origin, isLocal, key);
    }
  );
  ipcMain.handle('storage:dom-clear', async (_e, tabId: string, origin: string, isLocal: boolean) => {
    const v = views.get(tabId);
    if (v) await clearDomStorage(v.webContents, origin, isLocal);
  });
  ipcMain.handle('storage:idb-list', async (_e, tabId: string, origin: string) => {
    const v = views.get(tabId);
    return v ? listIndexedDbs(v.webContents, origin) : [];
  });
  ipcMain.handle(
    'storage:idb-query',
    async (_e, tabId: string, origin: string, db: string, store: string, skip: number, limit: number) => {
      const v = views.get(tabId);
      return v ? queryIndexedDbRecords(v.webContents, origin, db, store, skip, limit) : { records: [], hasMore: false };
    }
  );
  ipcMain.handle(
    'storage:idb-put',
    async (_e, tabId: string, db: string, store: string, value: unknown, key?: unknown) => {
      const v = views.get(tabId);
      return v ? putIndexedDbRecord(v.webContents, db, store, value, key) : { ok: false, error: 'Tab not active' };
    }
  );
  ipcMain.handle(
    'storage:idb-delete-record',
    async (_e, tabId: string, db: string, store: string, key: unknown) => {
      const v = views.get(tabId);
      return v ? deleteIndexedDbRecord(v.webContents, db, store, key) : { ok: false, error: 'Tab not active' };
    }
  );
  ipcMain.handle('storage:idb-delete-db', async (_e, tabId: string, origin: string, db: string) => {
    const v = views.get(tabId);
    if (v) await deleteIndexedDbDatabase(v.webContents, origin, db);
  });
  ipcMain.handle('storage:cache-list', async (_e, tabId: string, origin: string) => {
    const v = views.get(tabId);
    return v ? listCaches(v.webContents, origin) : [];
  });
  ipcMain.handle(
    'storage:cache-entries',
    async (_e, tabId: string, cacheId: string, skip: number, limit: number) => {
      const v = views.get(tabId);
      return v ? listCacheEntries(v.webContents, cacheId, skip, limit) : { entries: [], returnCount: 0 };
    }
  );
  ipcMain.handle('storage:cache-body', async (_e, tabId: string, cacheId: string, requestURL: string) => {
    const v = views.get(tabId);
    return v ? getCachedResponseBody(v.webContents, cacheId, requestURL) : '';
  });
  ipcMain.handle('storage:cache-delete-entry', async (_e, tabId: string, cacheId: string, requestURL: string) => {
    const v = views.get(tabId);
    if (v) await deleteCacheEntry(v.webContents, cacheId, requestURL);
  });
  ipcMain.handle('storage:cache-delete', async (_e, tabId: string, cacheId: string) => {
    const v = views.get(tabId);
    if (v) await deleteCache(v.webContents, cacheId);
  });
  ipcMain.handle('storage:sw-list', async (_e, tabId: string) => {
    const v = views.get(tabId);
    return v ? listServiceWorkers(v.webContents, tabId) : [];
  });
  ipcMain.handle(
    'storage:sw-control',
    async (
      _e,
      tabId: string,
      action: 'update' | 'start' | 'stop' | 'unregister' | 'bypass-on' | 'bypass-off',
      scopeURL: string
    ) => {
      const v = views.get(tabId);
      return v ? controlServiceWorker(v.webContents, action, scopeURL) : { ok: false, error: 'Tab not active' };
    }
  );
  ipcMain.handle('storage:monitor-get', (_e, tabId?: string) => getMonitorEvents(tabId));
  ipcMain.handle('storage:monitor-paused', (_e, p: boolean) => setMonitorPaused(p));
  ipcMain.handle('storage:monitor-clear', (_e, tabId?: string) => {
    clearMonitorEvents(tabId);
    scheduleStorageNotify();
  });
  ipcMain.handle('storage:snapshots-list', () => loadSnapshots());
  ipcMain.handle(
    'storage:snapshots-create',
    async (_e, tabId: string, name: string, notes: string, types: StorageSnapshotRecord['types']) => {
      const v = views.get(tabId);
      return v ? createStorageSnapshot(v.webContents, name, notes, types) : null;
    }
  );
  ipcMain.handle('storage:snapshots-save', (_e, list: StorageSnapshotRecord[]) => saveSnapshotsList(list));

  // Browser Action Recorder & Workflow Engine IPCs
  ipcMain.handle('recorder:get-state', () => getRecorderState());
  ipcMain.handle('recorder:start', async (_e, tabId: string | null) => {
    const tab = tabId ? tabs.find((t) => t.id === tabId) : undefined;
    const st = startRecording(tabId, tab?.url);
    await syncRecorderInjection();
    broadcastRecorderState();
    return st;
  });
  ipcMain.handle('recorder:pause', async () => {
    const st = pauseRecording();
    await syncRecorderInjection();
    broadcastRecorderState();
    return st;
  });
  ipcMain.handle('recorder:resume', async () => {
    const st = resumeRecording();
    await syncRecorderInjection();
    broadcastRecorderState();
    return st;
  });
  ipcMain.handle('recorder:stop', async () => {
    const st = stopRecording();
    await syncRecorderInjection();
    broadcastRecorderState();
    return st;
  });
  ipcMain.handle('recorder:cancel', async () => {
    const st = cancelRecording();
    await syncRecorderInjection();
    broadcastRecorderState();
    return st;
  });
  ipcMain.handle('workflow:list', () => loadWorkflows());
  ipcMain.handle('workflow:save', (_e, wf: WorkflowDefinition) => saveWorkflow(wf));
  ipcMain.handle('workflow:delete', (_e, id: string) => deleteWorkflow(id));
  ipcMain.handle('workflow:run', (_e, wf: WorkflowDefinition, options) =>
    runWorkflow(wf, options, getWorkflowBridge())
  );
  ipcMain.handle(
    'workflow:control',
    (_e, executionId: string, action: 'pause' | 'resume' | 'step' | 'cancel') => {
      if (action === 'pause') pauseWorkflowExecution(executionId);
      else if (action === 'resume') resumeWorkflowExecution(executionId);
      else if (action === 'step') stepOverWorkflowExecution(executionId);
      else cancelWorkflowExecution(executionId);
    }
  );
  ipcMain.handle('workflow:reports', () => loadExecutionReports());

  // Visual Data Extraction Engine
  ipcMain.handle('extraction:analyze', async (_e, tabId: string) => {
    const view = views.get(tabId);
    if (!view) return null;
    return analyzePageStructure(view.webContents);
  });
  ipcMain.handle('extraction:visual-select', async (_e, tabId: string) => {
    const view = views.get(tabId);
    if (!view) return { ok: false, error: 'Tab not found' };
    return runVisualSelector(view.webContents);
  });
  ipcMain.handle('extraction:preview', async (_e, tabId: string, template: ExtractionTemplate) => {
    const view = views.get(tabId);
    if (!view) return { records: [], stats: { totalRecords: 0, completeRecords: 0, incompleteRecords: 0, duplicateRecords: 0, failedPages: 1 }, error: 'Tab not found' };
    try {
      const raw = await extractFromWebContents(view.webContents, template);
      return cleanAndDeduplicateRecords(
        raw,
        template.fields,
        view.webContents.getURL(),
        template.pagination.deduplicateBy
      );
    } catch (err) {
      return {
        records: [],
        stats: { totalRecords: 0, completeRecords: 0, incompleteRecords: 0, duplicateRecords: 0, failedPages: 1 },
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
  ipcMain.handle(
    'extraction:run-job',
    async (
      _e,
      template: ExtractionTemplate,
      options: { targetTabId: string | null; batchUrls?: string[]; concurrency?: number; maxPagesOverride?: number }
    ) => {
      const view = options.targetTabId ? views.get(options.targetTabId) : activeTabId ? views.get(activeTabId) : undefined;
      return runExtractionJob(
        template,
        {
          targetWc: view?.webContents ?? null,
          batchUrls: options.batchUrls,
          concurrency: options.concurrency,
          maxPagesOverride: options.maxPagesOverride,
        },
        (prog) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('extraction:job-progress', prog);
          }
        }
      );
    }
  );
  ipcMain.handle('extraction:pause-job', (_e, jobId: string, paused: boolean) => {
    pauseExtractionJob(jobId, paused);
  });
  ipcMain.handle('extraction:cancel-job', (_e, jobId: string) => {
    cancelExtractionJob(jobId);
  });
  ipcMain.handle(
    'extraction:export',
    async (_e, records: Array<Record<string, unknown>>, format: DatasetExportFormat, defaultName: string) => {
      if (!mainWindow) return { ok: false, error: 'No window' };
      const extMap: Record<DatasetExportFormat, string> = {
        json: 'json',
        jsonl: 'jsonl',
        csv: 'csv',
        tsv: 'tsv',
        xlsx: 'xlsx',
        markdown: 'md',
        html: 'html',
        sqlite: 'sqlite',
        xml: 'xml',
      };
      const res = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `${defaultName || 'rosera-dataset'}.${extMap[format] || 'json'}`,
        filters: [{ name: format.toUpperCase(), extensions: [extMap[format] || 'json'] }],
      });
      if (res.canceled || !res.filePath) return { ok: false, error: 'Cancelled' };
      const out = await exportDatasetToFile(records, format, res.filePath);
      return { ...out, filePath: res.filePath };
    }
  );
  ipcMain.handle('extraction:templates-list', () => loadExtractionTemplates());
  ipcMain.handle('extraction:templates-save', (_e, tpl: ExtractionTemplate) => saveExtractionTemplate(tpl));
  ipcMain.handle('extraction:templates-delete', (_e, id: string) => deleteExtractionTemplate(id));
  ipcMain.handle('extraction:runs-list', () => loadExtractionRuns());

  // Multi-Session Container & Environment Engine IPCs
  ipcMain.handle('containers:list', () => containers.filter((c) => c.status !== 'destroyed'));
  ipcMain.handle(
    'containers:create',
    (_e, opts: { name: string; persistent?: boolean; color?: string; icon?: string; group?: string; workspaceId?: string; template?: ContainerTemplate }) => {
      const c = createContainerInternal(opts);
      for (const u of c.startupUrls) {
        createTabInternal(u, c.workspaceId ?? activeWorkspaceId, c.id);
      }
      return c;
    }
  );
  ipcMain.handle('containers:update', (_e, id: string, patch: Partial<ContainerConfig>) => {
    const c = containers.find((x) => x.id === id);
    if (!c) return null;
    Object.assign(c, patch);
    c.lastActiveAt = new Date().toISOString();
    void applyContainerProxy(c);
    for (const t of tabs.filter((tb) => tb.containerId === c.id)) {
      const v = views.get(t.id);
      if (v) void applyViewEmulation(v.webContents, c);
    }
    saveContainers(containers);
    broadcastState();
    return c;
  });
  ipcMain.handle('containers:duplicate', (_e, id: string) => {
    const src = containers.find((x) => x.id === id);
    if (!src) return null;
    return createContainerInternal({
      name: `${src.name} (Copy)`,
      persistent: src.persistent,
      color: src.color,
      icon: src.icon,
      group: src.group,
      workspaceId: src.workspaceId,
      template: {
        schemaVersion: '1.0',
        id: 'dup',
        name: src.name,
        description: '',
        color: src.color,
        icon: src.icon,
        group: src.group,
        persistent: src.persistent,
        lifecycle: src.lifecycle,
        startupUrls: [...src.startupUrls],
        profile: { ...src.profile },
        proxy: { ...src.proxy },
        network: { ...src.network },
      },
    });
  });
  ipcMain.handle('containers:set-default', (_e, id: string) => {
    for (const c of containers) c.isDefault = c.id === id;
    saveContainers(containers);
    broadcastState();
  });
  ipcMain.handle('containers:set-workspace-default', (_e, workspaceId: string, containerId: string) => {
    const ws = workspaces.find((w) => w.id === workspaceId);
    if (ws) ws.defaultContainerId = containerId;
    broadcastState();
  });
  ipcMain.handle('containers:suspend', (_e, id: string) => suspendContainerInternal(id));
  ipcMain.handle('containers:resume', (_e, id: string) => {
    const c = containers.find((x) => x.id === id && x.status !== 'destroyed');
    if (!c) return false;
    c.status = 'active';
    c.lastActiveAt = new Date().toISOString();
    saveContainers(containers);
    broadcastState();
    return true;
  });
  ipcMain.handle('containers:destroy', (_e, id: string) => destroyContainerInternal(id));
  ipcMain.handle('containers:reopen-tab', (_e, tabId: string, targetContainerId: string) => {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return false;
    const oldView = views.get(tabId);
    if (oldView) {
      webContentsIdToTabId.delete(oldView.webContents.id);
      try {
        mainWindow?.contentView.removeChildView(oldView);
      } catch {
        // ignore
      }
      oldView.webContents.close();
      views.delete(tabId);
    }
    tab.containerId = getContainerById(targetContainerId).id;
    tab.isHibernated = false;
    if (!isInternalPage(tab.url)) {
      const view = createViewForTab(tab);
      view.webContents.loadURL(tab.url).catch(() => {});
    }
    layoutViews();
    broadcastState();
    return true;
  });
  ipcMain.handle('containers:close-tabs', (_e, containerId: string) => {
    const ids = tabs.filter((t) => t.containerId === containerId).map((t) => t.id);
    for (const tid of ids) closeTabInternal(tid);
  });
  ipcMain.handle('containers:open-urls', (_e, containerId: string, urls: string[]) => {
    const created: string[] = [];
    for (const u of urls) {
      const trimmed = u.trim();
      if (!trimmed) continue;
      created.push(createTabInternal(trimmed, activeWorkspaceId, containerId));
    }
    if (created[0]) activateTabInternal(created[0]);
    return created;
  });
  ipcMain.handle('containers:templates-list', () => loadContainerTemplates());
  ipcMain.handle('containers:templates-save', (_e, tpl: ContainerTemplate) => saveCustomContainerTemplate(tpl));
  ipcMain.handle('containers:templates-delete', (_e, id: string) => deleteCustomContainerTemplate(id));
  ipcMain.handle('containers:proxies-list', () => loadSavedProxies());
  ipcMain.handle('containers:proxies-save', (_e, preset: SavedProxyPreset) => saveProxyPreset(preset));
  ipcMain.handle('containers:proxy-test', (_e, proxy: ContainerConfig['proxy']) => testContainerProxy(proxy));
  ipcMain.handle('containers:workers-list', () => listContainerWorkers());
  ipcMain.handle('containers:workers-terminate', (_e, workerId: string) => terminateContainerWorker(workerId));
  ipcMain.handle('containers:jobs-list', () => listParallelJobs());
  ipcMain.handle('containers:jobs-max-concurrency', (_e, limit: number) => setMaxConcurrentJobs(limit));
  ipcMain.handle('containers:jobs-control', (_e, jobId: string, action: 'cancel' | 'pause' | 'resume') =>
    controlParallelJob(jobId, action)
  );
  ipcMain.handle('containers:jobs-enqueue-workflow', (_e, workflowId: string, containerId: string, priority = 1) => {
    const wf = loadWorkflows().find((w) => w.id === workflowId);
    if (!wf) return null;
    return enqueueParallelJob(
      { name: wf.name, kind: 'workflow', containerId, priority },
      async () => {
        const tabId = createTabInternal(NEWTAB_URL, activeWorkspaceId, containerId);
        const rep = await runWorkflow(wf, { targetTabId: tabId }, getWorkflowBridge());
        return `${rep.status} (${rep.completedSteps} ok, ${rep.failedSteps} failed)`;
      }
    );
  });
  ipcMain.handle('containers:jobs-enqueue-script', (_e, containerId: string, url: string, selector: string) => {
    const c = getContainerById(containerId);
    return enqueueParallelJob(
      { name: `Extract ${url}`, kind: 'script', containerId: c.id, priority: 2 },
      async () => {
        const { entry, win } = acquireContainerWorker(c, sessionHooks, url);
        try {
          await win.loadURL(url);
          const text = String(
            (await win.webContents.executeJavaScript(
              `document.querySelector(${JSON.stringify(selector || 'h1')})?.innerText || ''`
            )) ?? ''
          );
          return text.slice(0, 120);
        } finally {
          releaseContainerWorker(entry.id);
        }
      }
    );
  });
  ipcMain.handle('containers:resources', () => {
    const netCounts = new Map<string, number>();
    for (const n of networkLog) {
      const t = tabs.find((tb) => tb.id === n.tabId);
      if (t) netCounts.set(t.containerId, (netCounts.get(t.containerId) ?? 0) + 1);
    }
    return getContainerResources(containers, tabs, activeTabId, netCounts);
  });
  ipcMain.handle('containers:compare', async (_e, leftTabId: string, rightTabId: string) => {
    const lv = views.get(leftTabId);
    const rv = views.get(rightTabId);
    const lt = tabs.find((t) => t.id === leftTabId);
    const rt = tabs.find((t) => t.id === rightTabId);
    if (!lv || !rv || !lt || !rt) return null;
    const [left, right] = await Promise.all([
      captureSideSnapshot(
        lv.webContents,
        lt.id,
        getContainerById(lt.containerId),
        networkLog.filter((n) => n.tabId === lt.id).length,
        consoleLog.filter((c) => c.tabId === lt.id && c.level === 'error').length
      ),
      captureSideSnapshot(
        rv.webContents,
        rt.id,
        getContainerById(rt.containerId),
        networkLog.filter((n) => n.tabId === rt.id).length,
        consoleLog.filter((c) => c.tabId === rt.id && c.level === 'error').length
      ),
    ]);
    return buildComparisonResult(left, right);
  });
  ipcMain.handle('containers:sync-set', (_e, patch: Partial<SyncTestingState>) => {
    Object.assign(syncTesting, patch);
    broadcastState();
    return { ...syncTesting };
  });
  ipcMain.handle('containers:sync-scroll', async (_e, y: number) => {
    if (!syncTesting.active || syncTesting.paused || !syncTesting.syncScroll) return;
    for (const tid of syncTesting.targetTabIds) {
      const v = views.get(tid);
      if (v) await v.webContents.executeJavaScript(`window.scrollTo(0, ${Number(y) || 0})`).catch(() => {});
    }
  });

  // Local Data Workspace & Analytics Engine IPCs
  syncDataScheduler();
  ipcMain.handle('data:capabilities', () => getDataCapabilities());
  ipcMain.handle('data:workspaces-list', () => loadDataWorkspaces());
  ipcMain.handle('data:workspaces-save', (_e, list: DataWorkspace[]) => {
    saveDataWorkspaces(list);
    return loadDataWorkspaces();
  });
  ipcMain.handle('data:workspaces-create', (_e, name: string, description?: string) =>
    createDataWorkspace(name, description)
  );
  ipcMain.handle('data:database-add', (_e, wsId: string, name: string, engine: DataEngineKind) =>
    addDatabaseToWorkspace(wsId, name, engine)
  );
  ipcMain.handle('data:inspect-db', (_e, dbPath: string) => inspectDatabase(dbPath));
  ipcMain.handle(
    'data:execute-sql',
    (_e, dbPath: string, sql: string, engine: DataEngineKind, opts?: { explain?: boolean; jobId?: string }) =>
      executeSql(dbPath, sql, engine, opts)
  );
  ipcMain.handle('data:cancel-job', (_e, jobId: string) => cancelDataJob(jobId));
  ipcMain.handle(
    'data:query-page',
    (_e, dbPath: string, table: string, opts: { limit?: number; offset?: number; sortCol?: string; sortDir?: string; search?: string }) =>
      queryTablePage(dbPath, table, opts)
  );
  ipcMain.handle('data:mutate-grid', (_e, dbPath: string, table: string, payload: Record<string, unknown>) =>
    mutateGrid(dbPath, table, payload)
  );
  ipcMain.handle(
    'data:add-records',
    (_e, wsIdOrName: string, dbIdOrName: string, tableName: string, records: Array<Record<string, unknown>>, mode: DataImportMode, uniqueKey?: string) =>
      addToDataWorkspace(wsIdOrName, dbIdOrName, tableName, records, mode, uniqueKey)
  );
  ipcMain.handle('data:import-file', async (_e, dbPath: string, tableName: string, mode: DataImportMode) => {
    if (!mainWindow) return { ok: false, error: 'No window' };
    const picked = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Data Files', extensions: ['csv', 'tsv', 'json', 'jsonl', 'xlsx', 'sqlite', 'db', 'html', 'xml', 'txt'] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return { ok: false, error: 'Cancelled' };
    return importToDatabase(dbPath, tableName, mode, { filePath: picked.filePaths[0] });
  });
  ipcMain.handle(
    'data:export-file',
    async (_e, dbPath: string, format: DataExportFormat, defaultName: string, opts: { table?: string; sql?: string }) => {
      if (!mainWindow) return { ok: false, error: 'No window' };
      const res = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `${defaultName || 'rosera-data'}.${format === 'markdown' ? 'md' : format}`,
      });
      if (res.canceled || !res.filePath) return { ok: false, error: 'Cancelled' };
      const out = await exportFromDatabase(dbPath, format, res.filePath, opts);
      return { ...out, filePath: res.filePath };
    }
  );
  ipcMain.handle('data:profile', (_e, dbPath: string, table: string) => profileTable(dbPath, table));
  ipcMain.handle('data:quality', (_e, dbPath: string, table: string) => scanTableQuality(dbPath, table));
  ipcMain.handle(
    'data:fuse',
    (_e, dbPath: string, opts: { leftTable: string; rightTable: string; mode: 'join' | 'append' | 'fuzzy'; joinType?: 'inner' | 'left' | 'right' | 'outer'; leftKey?: string; rightKey?: string; threshold?: number; targetTable: string }) =>
      fuseTables(dbPath, opts)
  );
  ipcMain.handle('data:python', (_e, dbPath: string, code: string, opts: { table?: string; sql?: string; targetTable?: string }) =>
    runPythonTransform(dbPath, code, opts)
  );
  ipcMain.handle('data:snapshot-create', (_e, wsId: string, dbId: string, table: string, label: string) =>
    createDatasetSnapshot(wsId, dbId, table, label)
  );
  ipcMain.handle('data:snapshot-diff', (_e, wsId: string, snapIdA: string, snapIdB: string, keyCol?: string) =>
    diffDatasetSnapshots(wsId, snapIdA, snapIdB, keyCol)
  );
  ipcMain.handle('data:snapshot-restore', (_e, wsId: string, snapId: string) =>
    restoreDatasetSnapshot(wsId, snapId)
  );
  ipcMain.handle('data:pipeline-run', (_e, wsId: string, pipelineId: string) =>
    runDataPipeline(wsId, pipelineId)
  );
  ipcMain.handle(
    'data:report-generate',
    async (_e, dbPath: string, title: string, intro: string, sql: string, format: 'html' | 'markdown' | 'pdf') => {
      if (!mainWindow) return { ok: false, error: 'No window' };
      const res = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'report'}.${format === 'markdown' ? 'md' : format}`,
      });
      if (res.canceled || !res.filePath) return { ok: false, error: 'Cancelled' };
      const out = await generateReportFile(dbPath, title, intro, sql, format, res.filePath);
      return { ...out, filePath: res.filePath };
    }
  );
  ipcMain.handle('data:schedules-list', () => loadDataSchedules());
  ipcMain.handle('data:schedules-save', (_e, task: ScheduledDataTask) => saveDataSchedule(task));
  ipcMain.handle('data:schedules-delete', (_e, id: string) => deleteDataSchedule(id));

  // Rosera Visual Automation Builder & Graph Workflow Engine IPCs
  ipcMain.handle('visual-wf:nodes-list', () => listNodeManifests());
  ipcMain.handle('visual-wf:list', () => loadVisualWorkflows());
  ipcMain.handle('visual-wf:save', (_e, wf: VisualWorkflowDefinition) => upsertVisualWorkflow(wf));
  ipcMain.handle('visual-wf:delete', (_e, id: string) => deleteVisualWorkflow(id));
  ipcMain.handle('visual-wf:validate', (_e, wf: VisualWorkflowDefinition) => validateVisualWorkflow(wf));
  ipcMain.handle(
    'visual-wf:run',
    (
      _e,
      wf: VisualWorkflowDefinition,
      opts: { targetTabId: string | null; inputVariables?: Record<string, unknown>; onlyNodeId?: string; fromNodeId?: string }
    ) =>
      runVisualWorkflow(wf, opts, getWorkflowBridge(), (rep) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('visual-wf:updated', rep);
        }
      })
  );
  ipcMain.handle(
    'visual-wf:control',
    (_e, executionId: string, action: 'pause' | 'resume' | 'step' | 'cancel') => {
      if (action === 'pause') pauseVisualWorkflow(executionId);
      else if (action === 'resume') resumeVisualWorkflow(executionId);
      else if (action === 'step') stepVisualWorkflow(executionId);
      else cancelVisualWorkflow(executionId);
    }
  );
  ipcMain.handle('visual-wf:reports', () => loadVisualReports());
  ipcMain.handle('visual-wf:webhooks', () => loadWebhookLogs());
  ipcMain.handle('visual-wf:ai-generate', (_e, instruction: string) =>
    generateWorkflowFromNaturalLanguage(instruction)
  );

  // Bidirectional Live JSON Editor & Page Manipulation Engine IPCs
  ipcMain.handle('live-edit:extract-bound', async (_e, tabId: string, selector: string) => {
    const v = views.get(tabId);
    if (!v) return { ok: false, selector, xpath: '', tag: '', json: {}, bindings: [], error: 'Tab not open' };
    return extractBoundElement(v.webContents, selector);
  });
  const emitLiveEditSync = (tabId: string, partial: Partial<LiveEditSyncEvent> = {}) => {
    const v = views.get(tabId);
    const ev: LiveEditSyncEvent = {
      tabId,
      selector: partial.selector ?? '',
      propKind: partial.propKind ?? 'text',
      propName: partial.propName ?? 'innerText',
      originalValue: partial.originalValue ?? '',
      newValue: partial.newValue ?? '',
      innerHTML: partial.innerHTML,
      outerHTML: partial.outerHTML,
      overrideCount: getActiveOverrideCountForTab(tabId, v?.webContents.getURL()),
      pageEditMode: isPageEditModeActive(tabId),
      source: partial.source ?? 'json_panel',
    };
    mainWindow?.webContents.send('live-edit:updated', ev);
  };

  ipcMain.handle(
    'live-edit:apply',
    async (
      _e,
      tabId: string,
      selector: string,
      propKind: DomPropKind,
      propName: string,
      value: string,
      mode: EditingMode = 'live_dom',
      persistenceMode: OverridePersistenceMode = 'until_reset',
      scope: OverrideScope = 'domain'
    ) => {
      const v = views.get(tabId);
      if (!v) return { ok: false, error: 'Tab not open' };
      const res = await applyDomEdit(v.webContents, tabId, selector, propKind, propName, value, mode, true, persistenceMode, scope);
      if (res.ok) {
        emitLiveEditSync(tabId, {
          selector,
          propKind,
          propName,
          originalValue: res.originalValue ?? '',
          newValue: value,
          innerHTML: res.innerHTML,
          outerHTML: res.outerHTML,
          source: 'json_panel',
        });
      }
      return res;
    }
  );
  ipcMain.handle('live-edit:highlight', async (_e, tabId: string, selector: string | null) => {
    const v = views.get(tabId);
    if (v) await highlightDomSelector(v.webContents, selector);
  });
  ipcMain.handle('live-edit:bulk-preview', async (_e, tabId: string, req: BulkEditRequest) => {
    const v = views.get(tabId);
    if (!v) return { matchCount: 0, samples: [] };
    return previewBulkDomEdit(v.webContents, req);
  });
  ipcMain.handle('live-edit:bulk-apply', async (_e, tabId: string, req: BulkEditRequest) => {
    const v = views.get(tabId);
    if (!v) return { ok: false, updatedCount: 0, error: 'Tab not open' };
    return applyBulkDomEdit(v.webContents, tabId, req);
  });
  ipcMain.handle('live-edit:undo', async (_e, tabId: string, changeId: string) => {
    const v = views.get(tabId);
    if (!v) return false;
    return undoDomChange(v.webContents, changeId);
  });
  ipcMain.handle('live-edit:restore-all', async (_e, tabId: string) => {
    const v = views.get(tabId);
    if (!v) return 0;
    const count = await resetTabOverrides(v.webContents, tabId);
    emitLiveEditSync(tabId, { source: 'reset' });
    return count;
  });
  ipcMain.handle('live-edit:history', (_e, tabId?: string) => getChangeHistory(tabId));
  ipcMain.handle('live-edit:overrides-list', () => loadLocalOverrides());
  ipcMain.handle('live-edit:overrides-save', (_e, ov: LocalPageOverride) => upsertLocalOverride(ov));
  ipcMain.handle('live-edit:overrides-delete', (_e, id: string) => deleteLocalOverride(id));
  ipcMain.handle('live-edit:mocks-list', () => loadSavedMocks());
  ipcMain.handle('live-edit:mocks-save', (_e, mock: SavedApiMock) => upsertSavedMock(mock));
  ipcMain.handle('live-edit:transactions', (_e, tabId?: string) => getEditTransactions(tabId));
  ipcMain.handle('live-edit:undo-tx', async (_e, tabId: string, txId?: string) => {
    const v = views.get(tabId);
    return v ? undoTransaction(v.webContents, tabId, txId) : false;
  });
  ipcMain.handle('live-edit:redo-tx', async (_e, tabId: string, txId?: string) => {
    const v = views.get(tabId);
    return v ? redoTransaction(v.webContents, tabId, txId) : false;
  });
  ipcMain.handle('live-edit:dom-tree', async (_e, tabId: string, rootSelector?: string) => {
    const v = views.get(tabId);
    return v ? getDomTree(v.webContents, rootSelector) : null;
  });
  ipcMain.handle(
    'live-edit:dom-op',
    async (
      _e,
      tabId: string,
      selector: string,
      op: 'edit_html' | 'duplicate' | 'delete' | 'insert_child' | 'move_up' | 'move_down',
      htmlPayload?: string
    ) => {
      const v = views.get(tabId);
      return v ? performDomStructureOp(v.webContents, tabId, selector, op, htmlPayload) : { ok: false, error: 'Tab not open' };
    }
  );
  ipcMain.handle('live-edit:edit-mode', async (_e, tabId: string, enabled: boolean) => {
    const v = views.get(tabId);
    if (v) {
      await setLivePageEditMode(v.webContents, enabled, tabId);
      emitLiveEditSync(tabId, { pageEditMode: enabled, source: 'json_panel' });
    }
  });
  ipcMain.handle('live-edit:status', (_e, tabId: string) => {
    const v = views.get(tabId);
    return {
      pageEditMode: isPageEditModeActive(tabId),
      overrideCount: getActiveOverrideCountForTab(tabId, v?.webContents.getURL()),
    };
  });
  ipcMain.handle(
    'live-edit:reset-field',
    async (_e, tabId: string, selector: string, propKind: DomPropKind, propName: string) => {
      const v = views.get(tabId);
      const count = await resetFieldOverride(v?.webContents, tabId, selector, propKind, propName);
      emitLiveEditSync(tabId, { selector, propKind, propName, source: 'reset' });
      return count;
    }
  );
  ipcMain.handle('live-edit:reset-element', async (_e, tabId: string, selector: string) => {
    const v = views.get(tabId);
    const count = await resetElementOverrides(v?.webContents, tabId, selector);
    emitLiveEditSync(tabId, { selector, source: 'reset' });
    return count;
  });
  ipcMain.handle('live-edit:reset-page', async (_e, tabId: string) => {
    const v = views.get(tabId);
    const count = v ? await resetPageOverrides(v.webContents, tabId, v.webContents.getURL()) : 0;
    emitLiveEditSync(tabId, { source: 'reset' });
    return count;
  });
  ipcMain.handle('live-edit:reset-tab', async (_e, tabId: string) => {
    const v = views.get(tabId);
    const count = await resetTabOverrides(v?.webContents, tabId);
    emitLiveEditSync(tabId, { source: 'reset' });
    return count;
  });
  ipcMain.handle('live-edit:reset-all', async (_e, activeTabId?: string) => {
    const count = await resetAllOverrides(views);
    if (activeTabId) emitLiveEditSync(activeTabId, { source: 'reset' });
    return count;
  });
  ipcMain.handle('live-edit:css-inspect', async (_e, tabId: string, selector: string) => {
    const v = views.get(tabId);
    return v ? inspectCssContext(v.webContents, selector) : { inlineStyles: {}, computedStyles: {}, matchedRules: [], cssVariables: {} };
  });
  ipcMain.handle('live-edit:css-var', async (_e, tabId: string, name: string, value: string) => {
    const v = views.get(tabId);
    if (v) await setCssVariable(v.webContents, name, value);
  });
  ipcMain.handle('live-edit:viewport', async (_e, tabId: string, width: number, height: number, dpr?: number) => {
    const v = views.get(tabId);
    if (v) await setResponsiveViewport(v.webContents, width, height, dpr);
  });
  ipcMain.handle('live-edit:eval-js', async (_e, tabId: string, selector: string, code: string) => {
    const v = views.get(tabId);
    return v ? evalWithSelected(v.webContents, selector, code) : { ok: false, result: '', error: 'Tab not open' };
  });
  ipcMain.handle('live-edit:app-state', async (_e, tabId: string, selector: string) => {
    const v = views.get(tabId);
    if (!v) return { frameworksDetected: [], devHooksAvailable: false, networkAssociations: [], note: '' };
    const net = networkLog.filter((n) => n.tabId === tabId).slice(0, 30);
    return inspectAppStateAndNetwork(v.webContents, selector, net);
  });
  ipcMain.handle('live-edit:checkpoint-create', async (_e, tabId: string, label: string) => {
    const v = views.get(tabId);
    return v ? createPageCheckpoint(v.webContents, tabId, label) : null;
  });
  ipcMain.handle('live-edit:checkpoint-list', (_e, tabId?: string) => listPageCheckpoints(tabId));
  ipcMain.handle('live-edit:checkpoint-restore', async (_e, tabId: string, checkpointId: string) => {
    const v = views.get(tabId);
    return v ? restorePageCheckpoint(v.webContents, checkpointId) : false;
  });
  ipcMain.handle('live-edit:scenarios-list', () => loadScenarios());
  ipcMain.handle('live-edit:scenarios-save', (_e, sc: LiveScenario) => saveScenario(sc));
  ipcMain.handle('live-edit:scenarios-delete', (_e, id: string) => deleteScenario(id));
  ipcMain.handle('live-edit:export-code', (_e, tabId: string, format: 'css' | 'js' | 'json') =>
    exportTransactionsAsCode(tabId, format)
  );
  ipcMain.handle(
    'live-edit:override-create',
    async (_e, tabId: string, ov: LocalPageOverride, customMinutes?: number) => {
      const v = views.get(tabId);
      const entity = v ? await extractEntityBinding(v.webContents, ov.selector) : undefined;
      const expiresAt = computeExpiresAt(ov.persistenceMode, customMinutes);
      const next: LocalPageOverride = {
        ...ov,
        entity: ov.entity ?? entity,
        expiresAt,
        effectiveValue: ov.value,
        status: ov.enabled ? 'active' : 'disabled',
        appliedCount: 1,
        lastAppliedAt: new Date().toISOString(),
      };
      return upsertLocalOverride(next);
    }
  );
  ipcMain.handle('live-edit:override-toggle', async (_e, tabId: string, id: string, enabled: boolean) => {
    const v = views.get(tabId);
    const list = await toggleOverrideImmediate(v?.webContents, tabId, id, enabled);
    emitLiveEditSync(tabId, { source: 'reset' });
    return list;
  });
  ipcMain.handle(
    'live-edit:override-extend',
    (_e, id: string, mode: OverridePersistenceMode, customMinutes?: number) =>
      extendOverridePersistence(id, mode, customMinutes)
  );
  ipcMain.handle('live-edit:override-sweep', async (_e, tabId?: string) => {
    const v = tabId ? views.get(tabId) : undefined;
    return sweepExpiredOverrides(v?.webContents, tabId);
  });
  ipcMain.handle('live-edit:scenario-activate', async (_e, tabId: string, scenarioId: string) => {
    const v = views.get(tabId);
    return v ? activateScenario(v.webContents, tabId, scenarioId) : 0;
  });
  ipcMain.handle('live-edit:scenario-deactivate', async (_e, tabId: string, scenarioId: string) => {
    const v = views.get(tabId);
    return v ? deactivateScenario(v.webContents, tabId, scenarioId) : 0;
  });

  // Rosera Agent (NVIDIA Nemotron Multi-Step Autonomous Loop)
  ipcMain.handle(
    'agent:chat',
    async (e, tabId: string | null, messages: AgentChatMessage[]): Promise<AgentChatResult> => {
      let currentTab = tabId ? tabs.find((t) => t.id === tabId) : undefined;
      const executedActions: string[] = [];
      const loopMessages: AgentChatMessage[] = [...messages];

      for (let step = 0; step < 6; step++) {
        const activeView = currentTab ? views.get(currentTab.id) : undefined;
        const snap = activeView
          ? await takeSnapshot(activeView.webContents)
          : {
              url: currentTab?.url ?? NEWTAB_URL,
              title: currentTab?.title ?? 'New Tab',
              markdown: '',
              elements: '',
            };

        const recentApis = currentTab
          ? networkLog
              .filter(
                (n) =>
                  n.tabId === currentTab!.id &&
                  (n.resourceType === 'xhr' || n.resourceType === 'fetch')
              )
              .slice(0, 15)
              .map((n) => `${n.method} ${n.statusCode ?? ''} ${n.url}`)
          : [];

        const recentConsole = currentTab
          ? consoleLog
              .filter((c) => c.tabId === currentTab!.id)
              .slice(0, 15)
              .map((c) => `[${c.level}] ${c.text.slice(0, 200)}`)
          : [];

        const rtSnap = currentTab ? getRealtimeSnapshot(currentTab.id) : null;
        const realtimeSummary = rtSnap && (rtSnap.connections.length > 0 || rtSnap.sseStreams.length > 0)
          ? `WS Connections (${rtSnap.connections.length}): ${rtSnap.connections
              .slice(0, 5)
              .map((c) => `${c.url} [${c.status}] sent=${c.sentCount} recv=${c.receivedCount}`)
              .join('; ')}\nRecent WS Messages: ${rtSnap.messages
              .slice(-8)
              .map((m) => `[${m.direction}] ${m.payloadText.slice(0, 120)}`)
              .join(' | ')}\nSSE Streams (${rtSnap.sseStreams.length}), Events (${rtSnap.sseEvents.length}): ${rtSnap.sseEvents
              .slice(-6)
              .map((ev) => `${ev.eventName}: ${ev.data.slice(0, 100)}`)
              .join(' | ')}`
          : '';

        const storageOv = currentTab && activeView
          ? await getStorageOverview(activeView.webContents, currentTab.id).catch(() => null)
          : null;
        const storageSummary = storageOv
          ? `Origin: ${storageOv.origin}, Usage: ${storageOv.usageBytes}B / ${storageOv.quotaBytes}B (estimated), Counts: cookies=${storageOv.counts.cookies}, localStorage=${storageOv.counts.localStorage}, sessionStorage=${storageOv.counts.sessionStorage}, indexedDB=${storageOv.counts.indexedDB}, caches=${storageOv.counts.cacheStorage}, serviceWorkers=${storageOv.counts.serviceWorkers}`
          : '';

        const llmRes = await callNemotronAgent(
          loopMessages,
          {
            url: snap.url,
            title: snap.title,
            markdown: snap.markdown,
            interactiveElements: snap.elements,
            recentApis,
            recentConsole,
            realtimeSummary,
            storageSummary,
          },
          (delta, accumulated) => {
            const cleanPartial = accumulated.replace(/\[ACTION:[\s\S]*$/g, '').trim();
            e.sender.send('agent:stream-chunk', {
              delta,
              content: cleanPartial,
              done: false,
            });
          }
        );

        if (!llmRes.ok) {
          e.sender.send('agent:stream-chunk', { delta: '', content: '', done: true });
          return { ok: false, reply: '', executedActions, error: llmRes.error };
        }

        const { cleanReply, actions } = extractAgentActions(llmRes.content);
        if (actions.length === 0) {
          e.sender.send('agent:stream-chunk', { delta: '', content: cleanReply, done: true });
          return {
            ok: true,
            reply: cleanReply || (executedActions.length ? 'Done.' : ''),
            executedActions,
          };
        }
        e.sender.send('agent:stream-chunk', {
          delta: '',
          content: cleanReply,
          status: 'Executing browser actions...',
          done: false,
        });

        const stepResults: string[] = [];
        for (const act of actions) {
          const targetView = currentTab ? views.get(currentTab.id) : undefined;
          const targetRef = act.target || act.selector || '';

          if (act.type === 'navigate' && act.url && currentTab) {
            const nextUrl = normalizeUrl(act.url);
            currentTab.url = nextUrl;
            currentTab.isHibernated = false;
            const v = ensureViewLoaded(currentTab);
            if (v) await v.webContents.loadURL(nextUrl).catch(() => {});
            layoutViews();
            broadcastState();
            const msg = `Navigated to ${nextUrl}`;
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'new_tab' && act.url) {
            const newId = createTabInternal(act.url, currentTab?.workspaceId);
            activateTabInternal(newId);
            currentTab = tabs.find((t) => t.id === newId);
            await new Promise((r) => setTimeout(r, 800));
            const msg = `Opened ${act.url}`;
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'click' && targetRef && targetView) {
            const msg = await clickTarget(targetView.webContents, targetRef);
            executedActions.push(msg);
            stepResults.push(msg);
          } else if ((act.type === 'fill' || act.type === 'type') && targetRef && targetView) {
            const val = act.value ?? act.text ?? '';
            const msg = await fillTarget(targetView.webContents, targetRef, val);
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'select' && targetRef && act.value !== undefined && targetView) {
            const msg = await selectOption(targetView.webContents, targetRef, act.value);
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'press_key' && act.key && targetView) {
            const msg = await pressKey(targetView.webContents, act.key, targetRef || undefined);
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'wait_for' && (act.selector || act.target) && targetView) {
            const msg = await waitForSelector(
              targetView.webContents,
              act.selector || act.target || '',
              act.timeout ?? 8
            );
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'evaluate' && act.code && targetView) {
            const out = await evaluateJS(targetView.webContents, act.code);
            executedActions.push(`Evaluated JS`);
            stepResults.push(`Eval result: ${out.slice(0, 1500)}`);
          } else if (act.type === 'scroll' && targetView) {
            const delta = act.direction === 'up' ? -500 : 500;
            await targetView.webContents
              .executeJavaScript(`window.scrollBy({ top: ${delta}, behavior: 'smooth' })`)
              .catch(() => {});
            const msg = `Scrolled ${act.direction ?? 'down'}`;
            executedActions.push(msg);
            stepResults.push(msg);
          } else if (act.type === 'snapshot') {
            stepResults.push('Refreshed snapshot.');
          } else if (act.type === 'replay_request' && act.url) {
            const rReq: ReplayRequest = {
              id: `ag-${Date.now()}`,
              name: act.url,
              method: ((act.method || 'GET').toUpperCase() as HttpMethod) || 'GET',
              url: act.url,
              params: [],
              headers: Object.entries(act.headers ?? {}).map(([k, v], i) => ({
                id: `ah-${i}`,
                key: k,
                value: String(v),
                enabled: true,
              })),
              cookies: [],
              bodyMode: act.body ? 'json' : 'none',
              bodyText: act.body || '',
              graphqlVariables: '{}',
              formRows: [],
              timeoutMs: 30000,
              followRedirects: true,
              useSessionAuth: false,
              assertions: [],
            };
            const rRes = await executeReplayRequest(`ag-exec-${Date.now()}`, rReq, null);
            executedActions.push(`Replayed ${rReq.method} ${rReq.url} (${rRes.statusCode ?? 'ERR'})`);
            stepResults.push(
              `Replay ${rReq.method} ${rReq.url} -> ${rRes.statusCode ?? rRes.error}: ${rRes.bodyText.slice(0, 1500)}`
            );
          } else if (act.type === 'open_replay_studio') {
            const rReq: ReplayRequest = {
              id: `ag-open-${Date.now()}`,
              name: act.url || 'New Request',
              method: ((act.method || 'GET').toUpperCase() as HttpMethod) || 'GET',
              url: act.url || 'https://',
              params: [],
              headers: Object.entries(act.headers ?? {}).map(([k, v], i) => ({
                id: `ao-${i}`,
                key: k,
                value: String(v),
                enabled: true,
              })),
              cookies: [],
              bodyMode: act.body ? 'json' : 'none',
              bodyText: act.body || '',
              graphqlVariables: '{}',
              formRows: [],
              timeoutMs: 30000,
              followRedirects: true,
              useSessionAuth: false,
              assertions: [],
            };
            mainWindow?.webContents.send('replay:open-request', rReq);
            executedActions.push('Opened API Replay Studio');
            stepResults.push('Opened API Replay Studio.');
          } else if (act.type === 'open_ws_inspector') {
            mainWindow?.webContents.send('browser:shortcut', 'open-ws-inspector');
            executedActions.push('Opened WebSocket & SSE Inspector');
            stepResults.push('Opened WebSocket & SSE Inspector.');
          } else if (act.type === 'open_storage_explorer') {
            mainWindow?.webContents.send('browser:shortcut', 'open-storage-explorer');
            executedActions.push('Opened Storage Explorer');
            stepResults.push('Opened Storage Explorer.');
          } else if (act.type === 'open_workflow_studio') {
            mainWindow?.webContents.send('browser:shortcut', 'open-workflow-studio');
            executedActions.push('Opened Action Recorder & Workflows');
            stepResults.push('Opened Action Recorder & Workflows.');
          } else if (act.type === 'run_workflow' && act.workflowId) {
            const wf = loadWorkflows().find((w) => w.id === act.workflowId);
            if (wf) {
              const rep = await runWorkflow(
                wf,
                { targetTabId: currentTab?.id ?? activeTabId },
                getWorkflowBridge()
              );
              executedActions.push(`Ran workflow "${wf.name}" (${rep.status})`);
              stepResults.push(`Workflow "${wf.name}" finished: ${rep.status} (${rep.completedSteps} completed, ${rep.failedSteps} failed).`);
            } else {
              stepResults.push(`Workflow ${act.workflowId} not found.`);
            }
          } else if (act.type === 'open_extraction_studio') {
            mainWindow?.webContents.send('browser:shortcut', 'open-extraction-studio');
            executedActions.push('Opened Visual Extraction Studio');
            stepResults.push('Opened Visual Extraction Studio.');
          } else if (act.type === 'run_extraction_template' && act.templateId) {
            const tpl = loadExtractionTemplates().find(
              (t) => t.id === act.templateId || t.name.toLowerCase() === act.templateId?.toLowerCase()
            );
            if (tpl) {
              const targetWc = (currentTab ? views.get(currentTab.id) : activeTabId ? views.get(activeTabId) : undefined)?.webContents ?? null;
              const job = await runExtractionJob(tpl, { targetWc }, (prog) => {
                mainWindow?.webContents.send('extraction:job-progress', prog);
              });
              executedActions.push(`Ran extraction template "${tpl.name}" (${job.recordsExtracted} records)`);
              stepResults.push(
                `Extraction "${tpl.name}" finished (${job.status}): ${job.recordsExtracted} records from ${job.pagesProcessed} page(s). Sample: ${JSON.stringify(job.records.slice(0, 3))}`
              );
            } else {
              stepResults.push(`Extraction template "${act.templateId}" not found.`);
            }
          } else if (act.type === 'open_container_manager') {
            mainWindow?.webContents.send('browser:shortcut', 'open-container-manager');
            executedActions.push('Opened Container Manager');
            stepResults.push('Opened Multi-Session Container Manager.');
          } else if (act.type === 'list_containers') {
            const summary = containers
              .filter((c) => c.status !== 'destroyed')
              .map((c) => `${c.id}: ${c.name} (${c.persistent ? 'persistent' : 'temp'}, ${c.status})`);
            executedActions.push('Listed containers');
            stepResults.push(`Available containers:\n${summary.join('\n')}`);
          } else if (act.type === 'create_container') {
            const c = createContainerInternal({
              name: act.name || 'Agent Container',
              persistent: act.persistent ?? false,
            });
            executedActions.push(`Created container "${c.name}" (${c.id})`);
            stepResults.push(`Created container ${c.id} ("${c.name}").`);
          } else if (act.type === 'open_in_container' && act.url) {
            const cid = getContainerById(act.containerId).id;
            const newId = createTabInternal(act.url, activeWorkspaceId, cid);
            activateTabInternal(newId);
            currentTab = tabs.find((t) => t.id === newId);
            executedActions.push(`Opened ${act.url} in container ${cid}`);
            stepResults.push(`Opened ${act.url} in tab ${newId} (container ${cid}).`);
          } else if (act.type === 'open_data_workspace') {
            mainWindow?.webContents.send('browser:shortcut', 'open-data-workspace');
            executedActions.push('Opened Local Data Workspace');
            stepResults.push('Opened Local Data Workspace.');
          } else if (act.type === 'data_query' && act.sql) {
            const { db } = resolveDb(act.workspace || 'Research');
            const res = await executeSql(db.filePath, act.sql, db.engine);
            executedActions.push(`Executed SQL (${res.rowCount} rows)`);
            stepResults.push(
              res.ok
                ? `SQL returned ${res.rowCount} row(s) in ${res.durationMs}ms: ${JSON.stringify(res.rows.slice(0, 10))}`
                : `SQL Error: ${res.error}`
            );
          } else if (act.type === 'open_visual_builder') {
            mainWindow?.webContents.send('browser:shortcut', 'open-visual-builder');
            executedActions.push('Opened Visual Automation Builder');
            stepResults.push('Opened Rosera Visual Automation Builder.');
          }
        }

        await new Promise((r) => setTimeout(r, 450));
        loopMessages.push({ role: 'assistant', content: llmRes.content });
        loopMessages.push({
          role: 'user',
          content: `Executed actions:\n${stepResults.join('\n')}\n\nCheck the updated page context and continue or give the final response.`,
        });
      }

      return {
        ok: true,
        reply: 'Completed multi-step workflow.',
        executedActions,
      };
    }
  );

  ipcMain.on('browser:sync-bounds', (_e, bounds: ViewportBounds) => {
    lastBounds = bounds;
    layoutViews();
  });

  ipcMain.on('window:control', (_e, action: 'minimize' | 'maximize' | 'close') => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
  });

  createWindow();
});

app.on('before-quit', () => {
  cleanupOverridesOnBrowserClose();
  for (const c of containers) {
    if (!c.persistent) {
      void destroyContainerData(c);
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
