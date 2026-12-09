import { contextBridge, ipcRenderer } from 'electron';
import type {
  AgentChatMessage,
  AgentChatResult,
  BatchScrapeItem,
  BrowserState,
  ConsoleEntry,
  MockRule,
  NetworkBodyResult,
  NetworkEntry,
  PagePayloadsResult,
  PickerResult,
  PlaygroundConnection,
  RealtimeSessionRecord,
  RealtimeSnapshot,
  ReplayCollection,
  ReplayEnvironment,
  ReplayRequest,
  ReplayResponse,
  ReplayStoreData,
  ScrapeResult,
  ServiceWorkerInfo,
  StorageMonitorEvent,
  StorageOverview,
  StorageSnapshotRecord,
  StreamChunkEvent,
  CacheEntryItem,
  CacheStorageInfo,
  CookieItem,
  IndexedDbInfo,
  IndexedDbRecord,
  KeyValueStorageEntry,
  RecorderState,
  WorkflowDefinition,
  WorkflowExecutionReport,
  ExtractionTemplate,
  PageStructureReport,
  VisualSelectionResult,
  ExtractionQualityStats,
  ExtractionJobProgress,
  ExtractionRunRecord,
  DatasetExportFormat,
  SearchResponse,
  ViewportBounds,
} from './types';

const roseraAPI = {
  getState: (): Promise<BrowserState> => ipcRenderer.invoke('browser:get-state'),
  createTab: (url?: string, workspaceId?: string): Promise<string> =>
    ipcRenderer.invoke('browser:create-tab', url, workspaceId),
  closeTab: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:close-tab', tabId),
  activateTab: (tabId: string, pane?: 'primary' | 'secondary'): Promise<void> =>
    ipcRenderer.invoke('browser:activate-tab', tabId, pane),
  navigate: (tabId: string, input: string): Promise<void> =>
    ipcRenderer.invoke('browser:navigate', tabId, input),
  goBack: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:go-back', tabId),
  goForward: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:go-forward', tabId),
  reload: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:reload', tabId),
  stop: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:stop', tabId),
  togglePinTab: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:toggle-pin', tabId),
  hibernateTab: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:hibernate-tab', tabId),
  switchWorkspace: (workspaceId: string): Promise<void> =>
    ipcRenderer.invoke('browser:switch-workspace', workspaceId),
  createWorkspace: (name: string, accent?: string): Promise<string> =>
    ipcRenderer.invoke('browser:create-workspace', name, accent),
  toggleSplitView: (): Promise<void> => ipcRenderer.invoke('browser:toggle-split-view'),
  focusPane: (pane: 'primary' | 'secondary'): Promise<void> =>
    ipcRenderer.invoke('browser:focus-pane', pane),
  syncBounds: (bounds: ViewportBounds): void =>
    ipcRenderer.send('browser:sync-bounds', bounds),
  windowControl: (action: 'minimize' | 'maximize' | 'close'): void =>
    ipcRenderer.send('window:control', action),

  // Privacy & Stealth (Obscura-adapted)
  toggleShield: (): Promise<void> => ipcRenderer.invoke('privacy:toggle-shield'),
  toggleStealth: (): Promise<void> => ipcRenderer.invoke('privacy:toggle-stealth'),
  toggleUnrestricted: (): Promise<void> => ipcRenderer.invoke('privacy:toggle-unrestricted'),
  setProxy: (proxyUrl: string): Promise<void> => ipcRenderer.invoke('privacy:set-proxy', proxyUrl),
  openDevTools: (tabId: string): Promise<void> => ipcRenderer.invoke('browser:open-devtools', tabId),
  findInPage: (tabId: string, text: string, forward?: boolean): Promise<void> =>
    ipcRenderer.invoke('browser:find-in-page', tabId, text, forward),
  stopFindInPage: (tabId: string): Promise<void> =>
    ipcRenderer.invoke('browser:stop-find', tabId),

  // Network & Scraper & Injector
  getNetworkLog: (tabId?: string): Promise<NetworkEntry[]> =>
    ipcRenderer.invoke('network:get-log', tabId),
  getResponseBody: (tabId: string, requestId: string): Promise<NetworkBodyResult> =>
    ipcRenderer.invoke('network:get-body', tabId, requestId),
  clearNetworkLog: (): Promise<void> => ipcRenderer.invoke('network:clear-log'),
  getConsoleLog: (tabId?: string): Promise<ConsoleEntry[]> =>
    ipcRenderer.invoke('console:get-log', tabId),
  clearConsoleLog: (): Promise<void> => ipcRenderer.invoke('console:clear-log'),
  runScraper: (
    tabId: string,
    mode: 'markdown' | 'links' | 'text' | 'selector',
    selector?: string
  ): Promise<ScrapeResult> => ipcRenderer.invoke('scraper:run', tabId, mode, selector),
  runPythonExtractor: (tabId: string): Promise<ScrapeResult> =>
    ipcRenderer.invoke('scraper:python', tabId),
  runBatchScrape: (
    urls: string[],
    selector?: string
  ): Promise<BatchScrapeItem[]> => ipcRenderer.invoke('scraper:batch', urls, selector),
  setMockRule: (tabId: string, rule: MockRule): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('fetch:set-mock', tabId, rule),
  runScript: (tabId: string, code: string): Promise<ScrapeResult> =>
    ipcRenderer.invoke('injector:run-js', tabId, code),
  insertCSS: (tabId: string, css: string): Promise<ScrapeResult> =>
    ipcRenderer.invoke('injector:insert-css', tabId, css),
  captureScreenshot: (tabId: string): Promise<{ ok: boolean; path?: string }> =>
    ipcRenderer.invoke('capture:screenshot', tabId),
  exportPDF: (tabId: string): Promise<{ ok: boolean; path?: string }> =>
    ipcRenderer.invoke('capture:pdf', tabId),
  agentChat: (tabId: string | null, messages: AgentChatMessage[]): Promise<AgentChatResult> =>
    ipcRenderer.invoke('agent:chat', tabId, messages),
  searchWeb: (query: string): Promise<SearchResponse> =>
    ipcRenderer.invoke('search:query', query),
  startPicker: (tabId: string): Promise<PickerResult> =>
    ipcRenderer.invoke('picker:start', tabId),
  stopPicker: (tabId: string): Promise<void> =>
    ipcRenderer.invoke('picker:stop', tabId),
  capturePagePayloads: (tabId: string): Promise<PagePayloadsResult> =>
    ipcRenderer.invoke('capture:page-payloads', tabId),

  // API Replay Studio
  getReplayStore: (): Promise<ReplayStoreData> => ipcRenderer.invoke('replay:get-store'),
  saveReplayStore: (store: ReplayStoreData): Promise<void> =>
    ipcRenderer.invoke('replay:save-store', store),
  executeReplay: (
    executionId: string,
    request: ReplayRequest,
    env?: ReplayEnvironment | null
  ): Promise<ReplayResponse> => ipcRenderer.invoke('replay:execute', executionId, request, env),
  executeStreamingReplay: (
    executionId: string,
    request: ReplayRequest,
    env?: ReplayEnvironment | null
  ): Promise<ReplayResponse> =>
    ipcRenderer.invoke('replay:execute-stream', executionId, request, env),
  onStreamChunk: (callback: (chunk: StreamChunkEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, chunk: StreamChunkEvent) => callback(chunk);
    ipcRenderer.on('replay:stream-chunk', listener);
    return () => ipcRenderer.removeListener('replay:stream-chunk', listener);
  },
  cancelReplay: (executionId: string): Promise<boolean> =>
    ipcRenderer.invoke('replay:cancel', executionId),
  importCurl: (raw: string): Promise<ReplayRequest> =>
    ipcRenderer.invoke('replay:import-curl', raw),
  importCollection: (rawJson: string): Promise<{ ok: boolean; collection?: ReplayCollection; error?: string }> =>
    ipcRenderer.invoke('replay:import-collection', rawJson),
  exportResponseFile: (defaultName: string, content: string, isBase64: boolean): Promise<{ ok: boolean; path?: string }> =>
    ipcRenderer.invoke('replay:export-response', defaultName, content, isBase64),

  // WebSocket & SSE Realtime Inspector
  getRealtimeSnapshot: (tabId?: string): Promise<RealtimeSnapshot> =>
    ipcRenderer.invoke('realtime:get-snapshot', tabId),
  setRealtimePaused: (paused: boolean): Promise<void> =>
    ipcRenderer.invoke('realtime:set-paused', paused),
  setRealtimeLimit: (limit: number): Promise<void> =>
    ipcRenderer.invoke('realtime:set-limit', limit),
  clearRealtime: (tabId?: string): Promise<void> =>
    ipcRenderer.invoke('realtime:clear', tabId),
  pgConnect: (url: string, protocols: string[]): Promise<PlaygroundConnection> =>
    ipcRenderer.invoke('realtime:pg-connect', url, protocols),
  pgSend: (
    connectionId: string,
    payload: string,
    mode: 'text' | 'json' | 'binary'
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('realtime:pg-send', connectionId, payload, mode),
  pgDisconnect: (connectionId: string): Promise<void> =>
    ipcRenderer.invoke('realtime:pg-disconnect', connectionId),
  getRealtimeSessions: (): Promise<RealtimeSessionRecord[]> =>
    ipcRenderer.invoke('realtime:get-sessions'),
  saveRealtimeSession: (name: string, tabId?: string): Promise<RealtimeSessionRecord> =>
    ipcRenderer.invoke('realtime:save-session', name, tabId),
  deleteRealtimeSession: (sessionId: string): Promise<RealtimeSessionRecord[]> =>
    ipcRenderer.invoke('realtime:delete-session', sessionId),
  onRealtimeUpdate: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('realtime:updated', listener);
    return () => ipcRenderer.removeListener('realtime:updated', listener);
  },

  // Storage Explorer
  getStorageOverview: (tabId: string): Promise<StorageOverview | null> =>
    ipcRenderer.invoke('storage:overview', tabId),
  listCookies: (tabId: string, url?: string): Promise<CookieItem[]> =>
    ipcRenderer.invoke('storage:cookies-list', tabId, url),
  setCookie: (
    tabId: string,
    originUrl: string,
    cookie: Omit<CookieItem, 'size' | 'sensitive'>
  ): Promise<void> => ipcRenderer.invoke('storage:cookies-set', tabId, originUrl, cookie),
  removeCookie: (tabId: string, url: string, name: string): Promise<void> =>
    ipcRenderer.invoke('storage:cookies-remove', tabId, url, name),
  getDomStorage: (tabId: string, origin: string, isLocal: boolean): Promise<KeyValueStorageEntry[]> =>
    ipcRenderer.invoke('storage:dom-list', tabId, origin, isLocal),
  setDomStorage: (
    tabId: string,
    origin: string,
    isLocal: boolean,
    key: string,
    value: string
  ): Promise<void> => ipcRenderer.invoke('storage:dom-set', tabId, origin, isLocal, key, value),
  removeDomStorage: (tabId: string, origin: string, isLocal: boolean, key: string): Promise<void> =>
    ipcRenderer.invoke('storage:dom-remove', tabId, origin, isLocal, key),
  clearDomStorage: (tabId: string, origin: string, isLocal: boolean): Promise<void> =>
    ipcRenderer.invoke('storage:dom-clear', tabId, origin, isLocal),
  listIndexedDbs: (tabId: string, origin: string): Promise<IndexedDbInfo[]> =>
    ipcRenderer.invoke('storage:idb-list', tabId, origin),
  queryIndexedDb: (
    tabId: string,
    origin: string,
    db: string,
    store: string,
    skip: number,
    limit: number
  ): Promise<{ records: IndexedDbRecord[]; hasMore: boolean }> =>
    ipcRenderer.invoke('storage:idb-query', tabId, origin, db, store, skip, limit),
  putIndexedDbRecord: (
    tabId: string,
    db: string,
    store: string,
    value: unknown,
    key?: unknown
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('storage:idb-put', tabId, db, store, value, key),
  deleteIndexedDbRecord: (
    tabId: string,
    db: string,
    store: string,
    key: unknown
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('storage:idb-delete-record', tabId, db, store, key),
  deleteIndexedDb: (tabId: string, origin: string, db: string): Promise<void> =>
    ipcRenderer.invoke('storage:idb-delete-db', tabId, origin, db),
  listCaches: (tabId: string, origin: string): Promise<CacheStorageInfo[]> =>
    ipcRenderer.invoke('storage:cache-list', tabId, origin),
  listCacheEntries: (
    tabId: string,
    cacheId: string,
    skip: number,
    limit: number
  ): Promise<{ entries: CacheEntryItem[]; returnCount: number }> =>
    ipcRenderer.invoke('storage:cache-entries', tabId, cacheId, skip, limit),
  getCachedBody: (tabId: string, cacheId: string, requestURL: string): Promise<string> =>
    ipcRenderer.invoke('storage:cache-body', tabId, cacheId, requestURL),
  deleteCacheEntry: (tabId: string, cacheId: string, requestURL: string): Promise<void> =>
    ipcRenderer.invoke('storage:cache-delete-entry', tabId, cacheId, requestURL),
  deleteCache: (tabId: string, cacheId: string): Promise<void> =>
    ipcRenderer.invoke('storage:cache-delete', tabId, cacheId),
  listServiceWorkers: (tabId: string): Promise<ServiceWorkerInfo[]> =>
    ipcRenderer.invoke('storage:sw-list', tabId),
  controlServiceWorker: (
    tabId: string,
    action: 'update' | 'start' | 'stop' | 'unregister' | 'bypass-on' | 'bypass-off',
    scopeURL: string
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('storage:sw-control', tabId, action, scopeURL),
  getStorageMonitor: (tabId?: string): Promise<{ paused: boolean; events: StorageMonitorEvent[] }> =>
    ipcRenderer.invoke('storage:monitor-get', tabId),
  setStorageMonitorPaused: (paused: boolean): Promise<void> =>
    ipcRenderer.invoke('storage:monitor-paused', paused),
  clearStorageMonitor: (tabId?: string): Promise<void> =>
    ipcRenderer.invoke('storage:monitor-clear', tabId),
  getStorageSnapshots: (): Promise<StorageSnapshotRecord[]> =>
    ipcRenderer.invoke('storage:snapshots-list'),
  createStorageSnapshot: (
    tabId: string,
    name: string,
    notes: string,
    types: StorageSnapshotRecord['types']
  ): Promise<StorageSnapshotRecord | null> =>
    ipcRenderer.invoke('storage:snapshots-create', tabId, name, notes, types),
  saveStorageSnapshots: (list: StorageSnapshotRecord[]): Promise<StorageSnapshotRecord[]> =>
    ipcRenderer.invoke('storage:snapshots-save', list),
  onStorageMonitorUpdate: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('storage:monitor-updated', listener);
    return () => ipcRenderer.removeListener('storage:monitor-updated', listener);
  },

  // Browser Action Recorder & Workflow Engine
  getRecorderState: (): Promise<RecorderState> => ipcRenderer.invoke('recorder:get-state'),
  startRecording: (tabId: string | null): Promise<RecorderState> =>
    ipcRenderer.invoke('recorder:start', tabId),
  pauseRecording: (): Promise<RecorderState> => ipcRenderer.invoke('recorder:pause'),
  resumeRecording: (): Promise<RecorderState> => ipcRenderer.invoke('recorder:resume'),
  stopRecording: (): Promise<RecorderState> => ipcRenderer.invoke('recorder:stop'),
  cancelRecording: (): Promise<RecorderState> => ipcRenderer.invoke('recorder:cancel'),
  onRecorderUpdate: (callback: (state: RecorderState) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: RecorderState) => callback(state);
    ipcRenderer.on('recorder:updated', listener);
    return () => ipcRenderer.removeListener('recorder:updated', listener);
  },
  listWorkflows: (): Promise<WorkflowDefinition[]> => ipcRenderer.invoke('workflow:list'),
  saveWorkflow: (wf: WorkflowDefinition): Promise<WorkflowDefinition[]> =>
    ipcRenderer.invoke('workflow:save', wf),
  deleteWorkflow: (id: string): Promise<WorkflowDefinition[]> =>
    ipcRenderer.invoke('workflow:delete', id),
  runWorkflow: (
    wf: WorkflowDefinition,
    options: {
      targetTabId: string | null;
      startStepId?: string;
      stopStepId?: string;
      stepMode?: boolean;
      speed?: number;
      runtimeInputs?: Record<string, string>;
    }
  ): Promise<WorkflowExecutionReport> => ipcRenderer.invoke('workflow:run', wf, options),
  controlWorkflow: (
    executionId: string,
    action: 'pause' | 'resume' | 'step' | 'cancel'
  ): Promise<void> => ipcRenderer.invoke('workflow:control', executionId, action),
  getWorkflowReports: (): Promise<WorkflowExecutionReport[]> =>
    ipcRenderer.invoke('workflow:reports'),
  onWorkflowExecutionUpdate: (
    callback: (report: WorkflowExecutionReport) => void
  ): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, rep: WorkflowExecutionReport) => callback(rep);
    ipcRenderer.on('workflow:execution-updated', listener);
    return () => ipcRenderer.removeListener('workflow:execution-updated', listener);
  },

  // Visual Data Extraction Engine
  analyzePageStructure: (tabId: string): Promise<PageStructureReport | null> =>
    ipcRenderer.invoke('extraction:analyze', tabId),
  runVisualSelector: (tabId: string): Promise<VisualSelectionResult> =>
    ipcRenderer.invoke('extraction:visual-select', tabId),
  previewExtraction: (
    tabId: string,
    template: ExtractionTemplate
  ): Promise<{ records: Array<Record<string, unknown>>; stats: ExtractionQualityStats; error?: string }> =>
    ipcRenderer.invoke('extraction:preview', tabId, template),
  runExtractionJob: (
    template: ExtractionTemplate,
    options: { targetTabId: string | null; batchUrls?: string[]; concurrency?: number; maxPagesOverride?: number }
  ): Promise<ExtractionJobProgress> => ipcRenderer.invoke('extraction:run-job', template, options),
  pauseExtractionJob: (jobId: string, paused: boolean): Promise<void> =>
    ipcRenderer.invoke('extraction:pause-job', jobId, paused),
  cancelExtractionJob: (jobId: string): Promise<void> =>
    ipcRenderer.invoke('extraction:cancel-job', jobId),
  exportDataset: (
    records: Array<Record<string, unknown>>,
    format: DatasetExportFormat,
    defaultName: string
  ): Promise<{ ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke('extraction:export', records, format, defaultName),
  listExtractionTemplates: (): Promise<ExtractionTemplate[]> =>
    ipcRenderer.invoke('extraction:templates-list'),
  saveExtractionTemplate: (tpl: ExtractionTemplate): Promise<ExtractionTemplate[]> =>
    ipcRenderer.invoke('extraction:templates-save', tpl),
  deleteExtractionTemplate: (id: string): Promise<ExtractionTemplate[]> =>
    ipcRenderer.invoke('extraction:templates-delete', id),
  listExtractionRuns: (): Promise<ExtractionRunRecord[]> =>
    ipcRenderer.invoke('extraction:runs-list'),
  onExtractionJobProgress: (callback: (prog: ExtractionJobProgress) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, prog: ExtractionJobProgress) => callback(prog);
    ipcRenderer.on('extraction:job-progress', listener);
    return () => ipcRenderer.removeListener('extraction:job-progress', listener);
  },

  scraper: {
    runTemplate: async (
      nameOrId: string,
      opts?: { url?: string; maxPages?: number }
    ): Promise<ExtractionJobProgress | null> => {
      const list: ExtractionTemplate[] = await ipcRenderer.invoke('extraction:templates-list');
      const tpl = list.find(
        (t) => t.id === nameOrId || t.name.toLowerCase() === nameOrId.toLowerCase()
      );
      if (!tpl) return null;
      return ipcRenderer.invoke('extraction:run-job', tpl, {
        targetTabId: null,
        batchUrls: opts?.url ? [opts.url] : undefined,
        maxPagesOverride: opts?.maxPages,
      });
    },
  },
  files: {
    export: (
      filename: string,
      records: Array<Record<string, unknown>>
    ): Promise<{ ok: boolean; filePath?: string; error?: string }> => {
      const ext = filename.split('.').pop()?.toLowerCase() || 'json';
      const fmtMap: Record<string, DatasetExportFormat> = {
        json: 'json',
        jsonl: 'jsonl',
        csv: 'csv',
        tsv: 'tsv',
        xlsx: 'xlsx',
        md: 'markdown',
        html: 'html',
        sqlite: 'sqlite',
        db: 'sqlite',
        xml: 'xml',
      };
      const fmt = fmtMap[ext] ?? 'json';
      const base = filename.replace(/\.[^.]+$/, '');
      return ipcRenderer.invoke('extraction:export', records, fmt, base);
    },
  },

  onStateChange: (callback: (state: BrowserState) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: BrowserState) => callback(state);
    ipcRenderer.on('browser:state-changed', listener);
    return () => ipcRenderer.removeListener('browser:state-changed', listener);
  },
  onShortcut: (callback: (action: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('browser:shortcut', listener);
    return () => ipcRenderer.removeListener('browser:shortcut', listener);
  },
  onReplayOpenRequest: (callback: (req: ReplayRequest) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, req: ReplayRequest) => callback(req);
    ipcRenderer.on('replay:open-request', listener);
    return () => ipcRenderer.removeListener('replay:open-request', listener);
  },
};

contextBridge.exposeInMainWorld('rosera', roseraAPI);

export type RoseraAPI = typeof roseraAPI;
