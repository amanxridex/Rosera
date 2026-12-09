export type ProxyMode = 'direct' | 'http' | 'https' | 'socks5' | 'system' | 'pac';

export interface ContainerProxyConfig {
  mode: ProxyMode;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  pacUrl?: string;
  bypassRules?: string;
  active: boolean;
}

export interface SavedProxyPreset {
  id: string;
  name: string;
  config: ContainerProxyConfig;
}

export type NetworkEmulationPreset =
  | 'normal'
  | 'offline'
  | 'slow_3g'
  | 'fast_3g'
  | 'high_latency'
  | 'custom';

export interface ContainerNetworkEmulation {
  preset: NetworkEmulationPreset;
  offline: boolean;
  latencyMs: number;
  downloadKbps: number;
  uploadKbps: number;
}

export interface ContainerProfile {
  userAgent?: string;
  language?: string;
  locale?: string;
  timezone?: string;
  viewportWidth?: number;
  viewportHeight?: number;
  deviceScaleFactor?: number;
  mobile?: boolean;
  touch?: boolean;
  downloadDir?: string;
  javascriptEnabled?: boolean;
  imagesEnabled?: boolean;
}

export type TemporaryLifecycle =
  | 'manual'
  | 'on_last_tab_close'
  | 'on_app_exit'
  | 'on_inactivity';

export interface ContainerConfig {
  id: string;
  name: string;
  color: string;
  icon: string;
  group: string;
  favorite: boolean;
  persistent: boolean;
  partition: string;
  status: 'active' | 'suspended' | 'destroyed';
  isDefault: boolean;
  workspaceId?: string;
  lifecycle: TemporaryLifecycle;
  inactivityMinutes?: number;
  startupUrls: string[];
  profile: ContainerProfile;
  proxy: ContainerProxyConfig;
  network: ContainerNetworkEmulation;
  createdAt: string;
  lastActiveAt: string;
}

export interface ContainerTemplate {
  schemaVersion: '1.0';
  id: string;
  name: string;
  description: string;
  builtin?: boolean;
  color: string;
  icon: string;
  group: string;
  persistent: boolean;
  lifecycle: TemporaryLifecycle;
  startupUrls: string[];
  profile: ContainerProfile;
  proxy: ContainerProxyConfig;
  network: ContainerNetworkEmulation;
}

export interface ContainerResourceMetrics {
  containerId: string;
  containerName: string;
  status: ContainerConfig['status'];
  activeTabs: number;
  backgroundTabs: number;
  suspendedTabs: number;
  runningJobs: number;
  processCount: number;
  memoryMB: number;
  cpuPercent: number;
  measurementNote: string;
  networkRequests: number;
  uptimeMs: number;
}

export interface WorkerPoolEntry {
  id: string;
  containerId: string;
  status: 'idle' | 'busy' | 'hibernated' | 'error';
  currentTask?: string;
  createdAt: number;
  lastUsedAt: number;
}

export interface ParallelJobRecord {
  id: string;
  name: string;
  kind: 'workflow' | 'extraction' | 'api_test' | 'script';
  containerId: string;
  priority: number;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: string;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface EnvironmentSnapshotSide {
  tabId: string;
  containerId: string;
  containerName: string;
  url: string;
  title: string;
  visibleText: string;
  domNodes: number;
  forms: number;
  links: number;
  networkCount: number;
  consoleErrors: number;
  screenshotDataUrl?: string;
}

export interface EnvironmentComparisonResult {
  left: EnvironmentSnapshotSide;
  right: EnvironmentSnapshotSide;
  differences: string[];
  comparedAt: string;
}

export interface SyncTestingState {
  active: boolean;
  paused: boolean;
  primaryTabId: string | null;
  targetTabIds: string[];
  syncNavigation: boolean;
  syncScroll: boolean;
}
