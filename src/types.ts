export type {
  AgentChatMessage,
  AgentChatResult,
  Workspace,
  TabInfo,
  SplitViewState,
  PrivacyState,
  ConsoleEntry,
  NetworkBodyResult,
  NetworkEntry,
  NetworkInitiator,
  PagePayloadsResult,
  PickerResult,
  BrowserState,
  ViewportBounds,
  ScrapeResult,
  SearchResponse,
  SearchResultItem,
} from '../electron/types';
import type { RoseraAPI } from '../electron/preload';

declare global {
  interface Window {
    rosera: RoseraAPI;
  }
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
} from '../electron/types';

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
} from '../electron/types';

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
} from '../electron/types';

declare const __APP_VERSION__: string;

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
} from '../electron/types';
