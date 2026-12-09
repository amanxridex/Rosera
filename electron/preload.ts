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
  ContainerConfig,
  ContainerTemplate,
  ContainerProxyConfig,
  ContainerResourceMetrics,
  SavedProxyPreset,
  WorkerPoolEntry,
  ParallelJobRecord,
  EnvironmentComparisonResult,
  SyncTestingState,
  DataEngineCapabilities,
  DataWorkspace,
  DataDatabaseRef,
  DataEngineKind,
  DataImportMode,
  DataExportFormat,
  DataTableSchema,
  SqlExecutionResult,
  ColumnProfile,
  DataQualityReport,
  DataSyncSummary,
  DatasetSnapshotDiff,
  ScheduledDataTask,
  NodeManifest,
  VisualWorkflowDefinition,
  VisualExecutionReport,
  WebhookLogEntry,
  EditingMode,
  DomPropKind,
  BoundElementExtraction,
  DomChangeRecord,
  LocalPageOverride,
  SavedApiMock,
  BulkEditRequest,
  BulkEditPreview,
  EditTransaction,
  DomTreeNode,
  CssContextReport,
  PageCheckpoint,
  LiveScenario,
  AppStateReport,
  OverridePersistenceMode,
  OverrideScope,
  LiveEditSyncEvent,
  SearchResponse,
  ViewportBounds,
} from './types';

const roseraAPI = {
  getState: (): Promise<BrowserState> => ipcRenderer.invoke('browser:get-state'),
  createTab: (url?: string, workspaceId?: string, containerId?: string): Promise<string> =>
    ipcRenderer.invoke('browser:create-tab', url, workspaceId, containerId),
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
    env?: ReplayEnvironment | null,
    containerId?: string
  ): Promise<ReplayResponse> => ipcRenderer.invoke('replay:execute', executionId, request, env, containerId),
  executeStreamingReplay: (
    executionId: string,
    request: ReplayRequest,
    env?: ReplayEnvironment | null,
    containerId?: string
  ): Promise<ReplayResponse> =>
    ipcRenderer.invoke('replay:execute-stream', executionId, request, env, containerId),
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

  // Multi-Session Container & Environment Engine + Unified Scripting API
  listContainers: (): Promise<ContainerConfig[]> => ipcRenderer.invoke('containers:list'),
  createContainer: (opts: {
    name: string;
    persistent?: boolean;
    color?: string;
    icon?: string;
    group?: string;
    workspaceId?: string;
    template?: ContainerTemplate;
  }): Promise<ContainerConfig> => ipcRenderer.invoke('containers:create', opts),
  updateContainer: (id: string, patch: Partial<ContainerConfig>): Promise<ContainerConfig | null> =>
    ipcRenderer.invoke('containers:update', id, patch),
  duplicateContainer: (id: string): Promise<ContainerConfig | null> =>
    ipcRenderer.invoke('containers:duplicate', id),
  setDefaultContainer: (id: string): Promise<void> => ipcRenderer.invoke('containers:set-default', id),
  setWorkspaceDefaultContainer: (workspaceId: string, containerId: string): Promise<void> =>
    ipcRenderer.invoke('containers:set-workspace-default', workspaceId, containerId),
  suspendContainer: (id: string): Promise<boolean> => ipcRenderer.invoke('containers:suspend', id),
  resumeContainer: (id: string): Promise<boolean> => ipcRenderer.invoke('containers:resume', id),
  destroyContainer: (id: string): Promise<boolean> => ipcRenderer.invoke('containers:destroy', id),
  reopenTabInContainer: (tabId: string, containerId: string): Promise<boolean> =>
    ipcRenderer.invoke('containers:reopen-tab', tabId, containerId),
  closeContainerTabs: (containerId: string): Promise<void> =>
    ipcRenderer.invoke('containers:close-tabs', containerId),
  openUrlsInContainer: (containerId: string, urls: string[]): Promise<string[]> =>
    ipcRenderer.invoke('containers:open-urls', containerId, urls),
  listContainerTemplates: (): Promise<ContainerTemplate[]> =>
    ipcRenderer.invoke('containers:templates-list'),
  saveContainerTemplate: (tpl: ContainerTemplate): Promise<ContainerTemplate[]> =>
    ipcRenderer.invoke('containers:templates-save', tpl),
  deleteContainerTemplate: (id: string): Promise<ContainerTemplate[]> =>
    ipcRenderer.invoke('containers:templates-delete', id),
  listSavedProxies: (): Promise<SavedProxyPreset[]> => ipcRenderer.invoke('containers:proxies-list'),
  saveProxyPreset: (preset: SavedProxyPreset): Promise<SavedProxyPreset[]> =>
    ipcRenderer.invoke('containers:proxies-save', preset),
  testContainerProxy: (
    proxy: ContainerProxyConfig
  ): Promise<{ ok: boolean; latencyMs: number; error?: string }> =>
    ipcRenderer.invoke('containers:proxy-test', proxy),
  listContainerWorkers: (): Promise<WorkerPoolEntry[]> => ipcRenderer.invoke('containers:workers-list'),
  terminateContainerWorker: (workerId: string): Promise<void> =>
    ipcRenderer.invoke('containers:workers-terminate', workerId),
  listParallelJobs: (): Promise<ParallelJobRecord[]> => ipcRenderer.invoke('containers:jobs-list'),
  setMaxConcurrentJobs: (limit: number): Promise<void> =>
    ipcRenderer.invoke('containers:jobs-max-concurrency', limit),
  controlParallelJob: (jobId: string, action: 'cancel' | 'pause' | 'resume'): Promise<void> =>
    ipcRenderer.invoke('containers:jobs-control', jobId, action),
  enqueueWorkflowJob: (
    workflowId: string,
    containerId: string,
    priority?: number
  ): Promise<ParallelJobRecord | null> =>
    ipcRenderer.invoke('containers:jobs-enqueue-workflow', workflowId, containerId, priority),
  enqueueScriptJob: (containerId: string, url: string, selector: string): Promise<ParallelJobRecord> =>
    ipcRenderer.invoke('containers:jobs-enqueue-script', containerId, url, selector),
  getContainerResources: (): Promise<ContainerResourceMetrics[]> =>
    ipcRenderer.invoke('containers:resources'),
  compareEnvironments: (
    leftTabId: string,
    rightTabId: string
  ): Promise<EnvironmentComparisonResult | null> =>
    ipcRenderer.invoke('containers:compare', leftTabId, rightTabId),
  setSyncTesting: (patch: Partial<SyncTestingState>): Promise<SyncTestingState> =>
    ipcRenderer.invoke('containers:sync-set', patch),
  syncScroll: (y: number): Promise<void> => ipcRenderer.invoke('containers:sync-scroll', y),

  containers: {
    list: (): Promise<ContainerConfig[]> => ipcRenderer.invoke('containers:list'),
    get: async (id: string): Promise<ContainerConfig | null> => {
      const list: ContainerConfig[] = await ipcRenderer.invoke('containers:list');
      return list.find((c) => c.id === id) ?? null;
    },
    update: (id: string, patch: Partial<ContainerConfig>): Promise<ContainerConfig | null> =>
      ipcRenderer.invoke('containers:update', id, patch),
    suspend: (id: string): Promise<boolean> => ipcRenderer.invoke('containers:suspend', id),
    destroy: (id: string): Promise<boolean> => ipcRenderer.invoke('containers:destroy', id),
    create: async (opts: { name: string; persistent?: boolean; color?: string; group?: string }) => {
      const cfg: ContainerConfig = await ipcRenderer.invoke('containers:create', opts);
      return {
        ...cfg,
        destroy: () => ipcRenderer.invoke('containers:destroy', cfg.id) as Promise<boolean>,
        tabs: {
          create: async (url?: string) => {
            const tabId: string = await ipcRenderer.invoke('browser:create-tab', url, undefined, cfg.id);
            return {
              id: tabId,
              navigate: (targetUrl: string) => ipcRenderer.invoke('browser:navigate', tabId, targetUrl) as Promise<void>,
              extract: {
                text: (selector: string) =>
                  ipcRenderer.invoke('scraper:extract-selector', tabId, selector) as Promise<ScrapeResult>,
              },
            };
          },
        },
      };
    },
  },

  // Local Data Workspace & Analytics Engine
  getDataCapabilities: (): Promise<DataEngineCapabilities> => ipcRenderer.invoke('data:capabilities'),
  listDataWorkspaces: (): Promise<DataWorkspace[]> => ipcRenderer.invoke('data:workspaces-list'),
  saveDataWorkspaces: (list: DataWorkspace[]): Promise<DataWorkspace[]> =>
    ipcRenderer.invoke('data:workspaces-save', list),
  createDataWorkspace: (name: string, description?: string): Promise<DataWorkspace> =>
    ipcRenderer.invoke('data:workspaces-create', name, description),
  addDataDatabase: (wsId: string, name: string, engine: DataEngineKind): Promise<DataDatabaseRef | null> =>
    ipcRenderer.invoke('data:database-add', wsId, name, engine),
  inspectDatabase: (dbPath: string): Promise<DataTableSchema[]> =>
    ipcRenderer.invoke('data:inspect-db', dbPath),
  executeSql: (
    dbPath: string,
    sql: string,
    engine: DataEngineKind,
    opts?: { explain?: boolean; jobId?: string }
  ): Promise<SqlExecutionResult> => ipcRenderer.invoke('data:execute-sql', dbPath, sql, engine, opts),
  cancelDataJob: (jobId: string): Promise<boolean> => ipcRenderer.invoke('data:cancel-job', jobId),
  queryTablePage: (
    dbPath: string,
    table: string,
    opts: { limit?: number; offset?: number; sortCol?: string; sortDir?: string; search?: string }
  ): Promise<{ ok: boolean; columns: string[]; rows: Array<Record<string, unknown>>; total: number }> =>
    ipcRenderer.invoke('data:query-page', dbPath, table, opts),
  mutateDataGrid: (
    dbPath: string,
    table: string,
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('data:mutate-grid', dbPath, table, payload),
  addToDataWorkspace: (
    wsIdOrName: string,
    dbIdOrName: string,
    tableName: string,
    records: Array<Record<string, unknown>>,
    mode: DataImportMode = 'append',
    uniqueKey?: string
  ): Promise<DataSyncSummary & { ok: boolean; table: string; workspaceName: string }> =>
    ipcRenderer.invoke('data:add-records', wsIdOrName, dbIdOrName, tableName, records, mode, uniqueKey),
  importDataFile: (
    dbPath: string,
    tableName: string,
    mode: DataImportMode
  ): Promise<DataSyncSummary & { ok: boolean; table: string; error?: string }> =>
    ipcRenderer.invoke('data:import-file', dbPath, tableName, mode),
  exportDataFile: (
    dbPath: string,
    format: DataExportFormat,
    defaultName: string,
    opts: { table?: string; sql?: string }
  ): Promise<{ ok: boolean; filePath?: string; rowCount?: number; error?: string }> =>
    ipcRenderer.invoke('data:export-file', dbPath, format, defaultName, opts),
  profileTable: (dbPath: string, table: string): Promise<ColumnProfile[]> =>
    ipcRenderer.invoke('data:profile', dbPath, table),
  scanTableQuality: (dbPath: string, table: string): Promise<DataQualityReport | null> =>
    ipcRenderer.invoke('data:quality', dbPath, table),
  fuseTables: (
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
  ): Promise<{ ok: boolean; targetTable?: string; rowCount?: number; error?: string }> =>
    ipcRenderer.invoke('data:fuse', dbPath, opts),
  runPythonTransform: (
    dbPath: string,
    code: string,
    opts: { table?: string; sql?: string; targetTable?: string }
  ): Promise<{ ok: boolean; rowCount?: number; columns?: string[]; rows?: Array<Record<string, unknown>>; error?: string }> =>
    ipcRenderer.invoke('data:python', dbPath, code, opts),
  createDatasetSnapshot: (
    wsId: string,
    dbId: string,
    table: string,
    label: string
  ): Promise<{ ok: boolean; snapshotId?: string }> =>
    ipcRenderer.invoke('data:snapshot-create', wsId, dbId, table, label),
  diffDatasetSnapshots: (
    wsId: string,
    snapIdA: string,
    snapIdB: string,
    keyCol?: string
  ): Promise<DatasetSnapshotDiff | null> =>
    ipcRenderer.invoke('data:snapshot-diff', wsId, snapIdA, snapIdB, keyCol),
  restoreDatasetSnapshot: (wsId: string, snapId: string): Promise<boolean> =>
    ipcRenderer.invoke('data:snapshot-restore', wsId, snapId),
  runDataPipeline: (wsId: string, pipelineId: string): Promise<{ ok: boolean; logs: string[] }> =>
    ipcRenderer.invoke('data:pipeline-run', wsId, pipelineId),
  generateDataReport: (
    dbPath: string,
    title: string,
    intro: string,
    sql: string,
    format: 'html' | 'markdown' | 'pdf'
  ): Promise<{ ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke('data:report-generate', dbPath, title, intro, sql, format),
  listDataSchedules: (): Promise<ScheduledDataTask[]> => ipcRenderer.invoke('data:schedules-list'),
  saveDataSchedule: (task: ScheduledDataTask): Promise<ScheduledDataTask[]> =>
    ipcRenderer.invoke('data:schedules-save', task),
  deleteDataSchedule: (id: string): Promise<ScheduledDataTask[]> =>
    ipcRenderer.invoke('data:schedules-delete', id),

  data: {
    listWorkspaces: (): Promise<DataWorkspace[]> => ipcRenderer.invoke('data:workspaces-list'),
    createWorkspace: (name: string, description?: string): Promise<DataWorkspace> =>
      ipcRenderer.invoke('data:workspaces-create', name, description),
    open: async (workspaceName: string, databaseName?: string) => {
      const list: DataWorkspace[] = await ipcRenderer.invoke('data:workspaces-list');
      const ws =
        list.find((w) => w.id === workspaceName || w.name.toLowerCase() === workspaceName.toLowerCase()) ??
        list[0];
      const db =
        (databaseName
          ? ws.databases.find((d) => d.id === databaseName || d.name.toLowerCase() === databaseName.toLowerCase())
          : undefined) ?? ws.databases[0];
      return {
        workspace: ws,
        database: db,
        query: async (sql: string) => {
          const res: SqlExecutionResult = await ipcRenderer.invoke('data:execute-sql', db.filePath, sql, db.engine);
          if (!res.ok) throw new Error(res.error || 'Query failed');
          return res.rows;
        },
        execute: (sql: string, opts?: { explain?: boolean; jobId?: string }) =>
          ipcRenderer.invoke('data:execute-sql', db.filePath, sql, db.engine, opts) as Promise<SqlExecutionResult>,
        tables: () => ipcRenderer.invoke('data:inspect-db', db.filePath) as Promise<DataTableSchema[]>,
        importRecords: (table: string, records: Array<Record<string, unknown>>, mode: DataImportMode = 'append') =>
          ipcRenderer.invoke('data:add-records', ws.id, db.id, table, records, mode),
      };
    },
  },

  // Rosera Visual Automation Builder & Unified Workflow Engine
  listNodeManifests: (): Promise<NodeManifest[]> => ipcRenderer.invoke('visual-wf:nodes-list'),
  listVisualWorkflows: (): Promise<VisualWorkflowDefinition[]> => ipcRenderer.invoke('visual-wf:list'),
  saveVisualWorkflow: (wf: VisualWorkflowDefinition): Promise<VisualWorkflowDefinition[]> =>
    ipcRenderer.invoke('visual-wf:save', wf),
  deleteVisualWorkflow: (id: string): Promise<VisualWorkflowDefinition[]> =>
    ipcRenderer.invoke('visual-wf:delete', id),
  validateVisualWorkflow: (
    wf: VisualWorkflowDefinition
  ): Promise<{ valid: boolean; errors: string[]; warnings: string[] }> =>
    ipcRenderer.invoke('visual-wf:validate', wf),
  runVisualWorkflow: (
    wf: VisualWorkflowDefinition,
    opts: { targetTabId: string | null; inputVariables?: Record<string, unknown>; onlyNodeId?: string; fromNodeId?: string }
  ): Promise<VisualExecutionReport> => ipcRenderer.invoke('visual-wf:run', wf, opts),
  controlVisualWorkflow: (
    executionId: string,
    action: 'pause' | 'resume' | 'step' | 'cancel'
  ): Promise<void> => ipcRenderer.invoke('visual-wf:control', executionId, action),
  getVisualWorkflowReports: (): Promise<VisualExecutionReport[]> =>
    ipcRenderer.invoke('visual-wf:reports'),
  getWebhookLogs: (): Promise<WebhookLogEntry[]> => ipcRenderer.invoke('visual-wf:webhooks'),
  generateVisualWorkflowFromAI: (
    instruction: string
  ): Promise<{ ok: boolean; workflow?: VisualWorkflowDefinition; error?: string }> =>
    ipcRenderer.invoke('visual-wf:ai-generate', instruction),
  onVisualWorkflowUpdate: (callback: (rep: VisualExecutionReport) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, rep: VisualExecutionReport) => callback(rep);
    ipcRenderer.on('visual-wf:updated', listener);
    return () => ipcRenderer.removeListener('visual-wf:updated', listener);
  },

  workflows: {
    list: (): Promise<VisualWorkflowDefinition[]> => ipcRenderer.invoke('visual-wf:list'),
    get: async (nameOrId: string) => {
      const list: VisualWorkflowDefinition[] = await ipcRenderer.invoke('visual-wf:list');
      const wf = list.find(
        (w) => w.id === nameOrId || w.name.toLowerCase() === nameOrId.toLowerCase()
      );
      if (!wf) return null;
      return {
        ...wf,
        run: async (inputVariables?: Record<string, unknown>) => {
          const rep: VisualExecutionReport = await ipcRenderer.invoke('visual-wf:run', wf, {
            targetTabId: null,
            inputVariables,
          });
          return {
            executionId: rep.executionId,
            status: rep.status,
            result: async () => ({ status: rep.status, outputs: rep.nodeOutputs, logs: rep.logs }),
          };
        },
      };
    },
  },

  // Bidirectional Live JSON Editor & Page Manipulation
  extractBoundElement: (tabId: string, selector: string): Promise<BoundElementExtraction> =>
    ipcRenderer.invoke('live-edit:extract-bound', tabId, selector),
  applyDomEdit: (
    tabId: string,
    selector: string,
    propKind: DomPropKind,
    propName: string,
    value: string,
    mode: EditingMode = 'live_dom',
    persistenceMode: OverridePersistenceMode = 'until_reset',
    scope: OverrideScope = 'domain'
  ): Promise<{ ok: boolean; originalValue?: string; innerHTML?: string; outerHTML?: string; error?: string }> =>
    ipcRenderer.invoke('live-edit:apply', tabId, selector, propKind, propName, value, mode, persistenceMode, scope),
  highlightDomSelector: (tabId: string, selector: string | null): Promise<void> =>
    ipcRenderer.invoke('live-edit:highlight', tabId, selector),
  previewBulkDomEdit: (tabId: string, req: BulkEditRequest): Promise<BulkEditPreview> =>
    ipcRenderer.invoke('live-edit:bulk-preview', tabId, req),
  applyBulkDomEdit: (
    tabId: string,
    req: BulkEditRequest
  ): Promise<{ ok: boolean; updatedCount: number; error?: string }> =>
    ipcRenderer.invoke('live-edit:bulk-apply', tabId, req),
  undoDomChange: (tabId: string, changeId: string): Promise<boolean> =>
    ipcRenderer.invoke('live-edit:undo', tabId, changeId),
  restoreOriginalPage: (tabId: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:restore-all', tabId),
  getDomChangeHistory: (tabId?: string): Promise<DomChangeRecord[]> =>
    ipcRenderer.invoke('live-edit:history', tabId),
  listLocalOverrides: (): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:overrides-list'),
  saveLocalOverride: (ov: LocalPageOverride): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:overrides-save', ov),
  deleteLocalOverride: (id: string): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:overrides-delete', id),
  listSavedApiMocks: (): Promise<SavedApiMock[]> => ipcRenderer.invoke('live-edit:mocks-list'),
  saveApiMock: (mock: SavedApiMock): Promise<SavedApiMock[]> =>
    ipcRenderer.invoke('live-edit:mocks-save', mock),
  getEditTransactions: (tabId?: string): Promise<EditTransaction[]> =>
    ipcRenderer.invoke('live-edit:transactions', tabId),
  undoTransaction: (tabId: string, txId?: string): Promise<boolean> =>
    ipcRenderer.invoke('live-edit:undo-tx', tabId, txId),
  redoTransaction: (tabId: string, txId?: string): Promise<boolean> =>
    ipcRenderer.invoke('live-edit:redo-tx', tabId, txId),
  getDomTree: (tabId: string, rootSelector?: string): Promise<DomTreeNode | null> =>
    ipcRenderer.invoke('live-edit:dom-tree', tabId, rootSelector),
  performDomStructureOp: (
    tabId: string,
    selector: string,
    op: 'edit_html' | 'duplicate' | 'delete' | 'insert_child' | 'move_up' | 'move_down',
    htmlPayload?: string
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('live-edit:dom-op', tabId, selector, op, htmlPayload),
  setLivePageEditMode: (tabId: string, enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('live-edit:edit-mode', tabId, enabled),
  inspectCssContext: (tabId: string, selector: string): Promise<CssContextReport> =>
    ipcRenderer.invoke('live-edit:css-inspect', tabId, selector),
  setCssVariable: (tabId: string, name: string, value: string): Promise<void> =>
    ipcRenderer.invoke('live-edit:css-var', tabId, name, value),
  setResponsiveViewport: (tabId: string, width: number, height: number, dpr?: number): Promise<void> =>
    ipcRenderer.invoke('live-edit:viewport', tabId, width, height, dpr),
  evalWithSelected: (
    tabId: string,
    selector: string,
    code: string
  ): Promise<{ ok: boolean; result: string; error?: string }> =>
    ipcRenderer.invoke('live-edit:eval-js', tabId, selector, code),
  inspectAppState: (tabId: string, selector: string): Promise<AppStateReport> =>
    ipcRenderer.invoke('live-edit:app-state', tabId, selector),
  createPageCheckpoint: (tabId: string, label: string): Promise<PageCheckpoint | null> =>
    ipcRenderer.invoke('live-edit:checkpoint-create', tabId, label),
  listPageCheckpoints: (tabId?: string): Promise<PageCheckpoint[]> =>
    ipcRenderer.invoke('live-edit:checkpoint-list', tabId),
  restorePageCheckpoint: (tabId: string, checkpointId: string): Promise<boolean> =>
    ipcRenderer.invoke('live-edit:checkpoint-restore', tabId, checkpointId),
  listLiveScenarios: (): Promise<LiveScenario[]> => ipcRenderer.invoke('live-edit:scenarios-list'),
  saveLiveScenario: (sc: LiveScenario): Promise<LiveScenario[]> =>
    ipcRenderer.invoke('live-edit:scenarios-save', sc),
  deleteLiveScenario: (id: string): Promise<LiveScenario[]> =>
    ipcRenderer.invoke('live-edit:scenarios-delete', id),
  exportLiveEditsAsCode: (tabId: string, format: 'css' | 'js' | 'json'): Promise<string> =>
    ipcRenderer.invoke('live-edit:export-code', tabId, format),
  createPersistentOverride: (
    tabId: string,
    ov: LocalPageOverride,
    customMinutes?: number
  ): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:override-create', tabId, ov, customMinutes),
  toggleOverrideImmediate: (tabId: string, id: string, enabled: boolean): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:override-toggle', tabId, id, enabled),
  extendOverridePersistence: (
    id: string,
    mode: OverridePersistenceMode,
    customMinutes?: number
  ): Promise<LocalPageOverride[]> =>
    ipcRenderer.invoke('live-edit:override-extend', id, mode, customMinutes),
  sweepExpiredOverrides: (tabId?: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:override-sweep', tabId),
  activateLiveScenario: (tabId: string, scenarioId: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:scenario-activate', tabId, scenarioId),
  deactivateLiveScenario: (tabId: string, scenarioId: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:scenario-deactivate', tabId, scenarioId),
  getLiveEditStatus: (tabId: string): Promise<{ pageEditMode: boolean; overrideCount: number }> =>
    ipcRenderer.invoke('live-edit:status', tabId),
  resetFieldOverride: (tabId: string, selector: string, propKind: DomPropKind, propName: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:reset-field', tabId, selector, propKind, propName),
  resetElementOverrides: (tabId: string, selector: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:reset-element', tabId, selector),
  resetPageOverrides: (tabId: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:reset-page', tabId),
  resetTabOverrides: (tabId: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:reset-tab', tabId),
  resetAllOverrides: (activeTabId?: string): Promise<number> =>
    ipcRenderer.invoke('live-edit:reset-all', activeTabId),

  liveEdit: {
    getProperties: (tabId: string, selector: string) =>
      ipcRenderer.invoke('live-edit:extract-bound', tabId, selector) as Promise<BoundElementExtraction>,
    apply: (tabId: string, selector: string, propKind: DomPropKind, propName: string, value: string) =>
      ipcRenderer.invoke('live-edit:apply', tabId, selector, propKind, propName, value, 'live_dom'),
    listOverrides: () => ipcRenderer.invoke('live-edit:overrides-list') as Promise<LocalPageOverride[]>,
    saveOverride: (ov: LocalPageOverride) =>
      ipcRenderer.invoke('live-edit:overrides-save', ov) as Promise<LocalPageOverride[]>,
    restore: (tabId: string) => ipcRenderer.invoke('live-edit:restore-all', tabId) as Promise<number>,
    active: async () => {
      const st: BrowserState = await ipcRenderer.invoke('browser:get-state');
      const tabId = st.activeTabId || '';
      return {
        tabId,
        select: async (selector: string) => ({
          selector,
          setText: (text: string) =>
            ipcRenderer.invoke('live-edit:apply', tabId, selector, 'text', 'innerText', text, 'live_dom'),
          setStyle: async (styles: Record<string, string>) => {
            for (const [k, v] of Object.entries(styles)) {
              await ipcRenderer.invoke('live-edit:apply', tabId, selector, 'style', k, v, 'live_dom');
            }
          },
        }),
        checkpoint: (label: string) => ipcRenderer.invoke('live-edit:checkpoint-create', tabId, label),
        undo: () => ipcRenderer.invoke('live-edit:undo-tx', tabId),
        redo: () => ipcRenderer.invoke('live-edit:redo-tx', tabId),
      };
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
  onLiveEditUpdated: (callback: (ev: LiveEditSyncEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, ev: LiveEditSyncEvent) => callback(ev);
    ipcRenderer.on('live-edit:updated', listener);
    return () => ipcRenderer.removeListener('live-edit:updated', listener);
  },
  onAgentStreamChunk: (
    callback: (chunk: { delta: string; content: string; status?: string; done: boolean }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      chunk: { delta: string; content: string; status?: string; done: boolean }
    ) => callback(chunk);
    ipcRenderer.on('agent:stream-chunk', listener);
    return () => ipcRenderer.removeListener('agent:stream-chunk', listener);
  },
};

contextBridge.exposeInMainWorld('rosera', roseraAPI);

export type RoseraAPI = typeof roseraAPI;
