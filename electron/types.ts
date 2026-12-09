import type { ContainerConfig, SyncTestingState } from './container-types';

export interface Workspace {
  id: string;
  name: string;
  accent: string;
  defaultContainerId?: string;
}

export interface TabInfo {
  id: string;
  workspaceId: string;
  containerId: string;
  title: string;
  url: string;
  favicon: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isPinned: boolean;
  isHibernated: boolean;
  blockedCount: number;
}

export interface SplitViewState {
  enabled: boolean;
  primaryTabId: string | null;
  secondaryTabId: string | null;
  focusedPane: 'primary' | 'secondary';
}

export interface PrivacyState {
  shieldEnabled: boolean;
  stealthEnabled: boolean;
  unrestrictedMode: boolean;
  totalBlocked: number;
  blocklistCount: number;
  proxyUrl: string;
}

export interface NetworkInitiator {
  type: string;
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
  stack?: string[];
}

export interface NetworkEntry {
  id: string;
  requestId?: string;
  tabId: string;
  method: string;
  url: string;
  resourceType: string;
  statusCode: number | null;
  mimeType?: string;
  initiator?: NetworkInitiator;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  postData?: string;
  responseBody?: string;
  blocked: boolean;
  timestamp: number;
}

export interface PagePayloadsResult {
  ok: boolean;
  pageUrl: string;
  pageTitle: string;
  capturedAt: string;
  entries: NetworkEntry[];
  error?: string;
}

export interface NetworkBodyResult {
  ok: boolean;
  body: string;
  base64Encoded?: boolean;
  error?: string;
}

export interface ConsoleEntry {
  id: string;
  tabId: string;
  level: string;
  text: string;
  timestamp: number;
}

export interface BatchScrapeItem {
  url: string;
  ok: boolean;
  title?: string;
  data?: unknown;
  error?: string;
}

export interface MockRule {
  enabled: boolean;
  urlPattern: string;
  statusCode: number;
  body: string;
}

export interface BrowserState {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  tabs: TabInfo[];
  activeTabId: string | null;
  splitView: SplitViewState;
  privacy: PrivacyState;
  containers: ContainerConfig[];
  syncTesting: SyncTestingState;
}

export interface ViewportBounds {
  primary: { x: number; y: number; width: number; height: number } | null;
  secondary: { x: number; y: number; width: number; height: number } | null;
  overlayActive: boolean;
}

export interface ScrapeResult {
  ok: boolean;
  data: string;
  count?: number;
  error?: string;
}

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentChatResult {
  ok: boolean;
  reply: string;
  executedActions: string[];
  error?: string;
}

export interface SearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export interface SearchResponse {
  ok: boolean;
  query: string;
  results: SearchResultItem[];
  aiOverview?: string;
  error?: string;
}

export interface PickerResult {
  ok: boolean;
  cancelled?: boolean;
  selector?: string;
  json?: string;
  error?: string;
}

export type {
  HttpMethod,
  BodyMode,
  KeyValueRow,
  AssertionType,
  AssertionRule,
  AssertionResult,
  OriginalCapturedSnapshot,
  ReplayRequest,
  RedirectHop,
  ReplayResponse,
  ReplayHistoryItem,
  ReplayFolder,
  ReplayCollection,
  ReplayEnvironment,
  ReplayStoreData,
} from './replay-types';

export type {
  WsConnectionStatus,
  WsMessageType,
  WsConnection,
  WsMessage,
  SseStream,
  SseEvent,
  PlaygroundConnection,
  RealtimeTemplate,
  RealtimeSessionRecord,
  RealtimeSnapshot,
  StreamChunkEvent,
} from './realtime-types';

export type {
  StorageSection,
  CookieItem,
  KeyValueStorageEntry,
  IndexedDbIndexInfo,
  IndexedDbStoreInfo,
  IndexedDbInfo,
  IndexedDbRecord,
  CacheStorageInfo,
  CacheEntryItem,
  ServiceWorkerInfo,
  StorageUsageBreakdown,
  StorageOverview,
  StorageMonitorEvent,
  StorageSnapshotRecord,
} from './storage-types';

export type {
  SelectorKind,
  SelectorCandidate,
  TargetLocator,
  WorkflowActionType,
  WaitConditionKind,
  WaitCondition,
  ExtractMode,
  WorkflowAssertKind,
  WorkflowStep,
  WorkflowDefinition,
  StepExecutionLog,
  WorkflowExecutionReport,
  RecorderState,
} from './workflow-types';

export type {
  ExtractionFieldType,
  TransformOp,
  TransformRule,
  ExtractionField,
  PaginationConfig,
  NestedLevelConfig,
  ExtractionTemplate,
  PageStructureReport,
  VisualSelectionResult,
  ExtractionQualityStats,
  ExtractionJobProgress,
  ExtractionRunRecord,
  DatasetExportFormat,
} from './extraction-types';

export type {
  ProxyMode,
  ContainerProxyConfig,
  SavedProxyPreset,
  NetworkEmulationPreset,
  ContainerNetworkEmulation,
  ContainerProfile,
  TemporaryLifecycle,
  ContainerConfig,
  ContainerTemplate,
  ContainerResourceMetrics,
  WorkerPoolEntry,
  ParallelJobRecord,
  EnvironmentSnapshotSide,
  EnvironmentComparisonResult,
  SyncTestingState,
} from './container-types';

export type {
  DataEngineKind,
  DataImportMode,
  DataExportFormat,
  DataDatabaseRef,
  DataColumnDef,
  DataTableSchema,
  SqlExecutionResult,
  SavedSqlQuery,
  LogicalRelationship,
  ColumnProfile,
  DataQualityIssue,
  DataQualityReport,
  DataSyncSummary,
  DatasetSnapshotMeta,
  DatasetSnapshotDiff,
  ChartKind,
  DashboardWidget,
  DataDashboard,
  PipelineStage,
  DataPipeline,
  DataReportTemplate,
  ScheduledDataTask,
  DataWorkspace,
  DataEngineCapabilities,
} from './data-types';

export type {
  PortType,
  NodeCategory,
  NodePortDef,
  NodeConfigField,
  NodeManifest,
  NodeErrorPolicy,
  GraphNode,
  GraphEdge,
  GraphGroup,
  StickyNote,
  TriggerKind,
  WorkflowTrigger,
  VisualWorkflowDefinition,
  NodeExecutionState,
  VisualExecutionReport,
  WebhookLogEntry,
} from './visual-workflow-types';

export type {
  EditingMode,
  DomPropKind,
  DomFieldBinding,
  BoundElementExtraction,
  DomChangeRecord,
  TransactionOp,
  EditTransaction,
  DomTreeNode,
  CssContextReport,
  PageCheckpoint,
  LiveScenario,
  AppStateReport,
  OverridePersistenceMode,
  OverrideScope,
  OverrideEntityBinding,
  LiveEditSyncEvent,
  LocalPageOverride,
  SavedApiMock,
  BulkEditRequest,
  BulkEditPreview,
} from './live-editor-types';
