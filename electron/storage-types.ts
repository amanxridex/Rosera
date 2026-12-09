export type StorageSection =
  | 'overview'
  | 'cookies'
  | 'localStorage'
  | 'sessionStorage'
  | 'indexedDB'
  | 'cacheStorage'
  | 'serviceWorkers'
  | 'monitor'
  | 'snapshots';

export interface CookieItem {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number | null;
  size: number;
  secure: boolean;
  httpOnly: boolean;
  sameSite: 'unspecified' | 'no_restriction' | 'lax' | 'strict';
  partitionKey?: string;
  sensitive: boolean;
}

export interface KeyValueStorageEntry {
  key: string;
  value: string;
  sizeBytes: number;
  sensitive: boolean;
}

export interface IndexedDbIndexInfo {
  name: string;
  keyPath: string;
  unique: boolean;
  multiEntry: boolean;
}

export interface IndexedDbStoreInfo {
  name: string;
  keyPath: string;
  autoIncrement: boolean;
  indexes: IndexedDbIndexInfo[];
}

export interface IndexedDbInfo {
  name: string;
  version: number;
  objectStores: IndexedDbStoreInfo[];
}

export interface IndexedDbRecord {
  key: unknown;
  primaryKey: unknown;
  value: unknown;
}

export interface CacheStorageInfo {
  cacheId: string;
  cacheName: string;
  securityOrigin: string;
}

export interface CacheEntryItem {
  requestURL: string;
  requestMethod: string;
  responseStatus: number;
  responseStatusText: string;
  responseType: string;
  responseTime: number;
  responseHeaders: Array<{ name: string; value: string }>;
}

export interface ServiceWorkerInfo {
  registrationId: string;
  scopeURL: string;
  isDeleted: boolean;
  versionId?: string;
  scriptURL?: string;
  runningStatus?: string;
  status?: string;
}

export interface StorageUsageBreakdown {
  storageType: string;
  usage: number;
}

export interface StorageOverview {
  origin: string;
  storageKey: string;
  usageBytes: number;
  quotaBytes: number;
  usageIsEstimated: boolean;
  breakdown: StorageUsageBreakdown[];
  counts: {
    cookies: number;
    localStorage: number;
    sessionStorage: number;
    indexedDB: number;
    cacheStorage: number;
    serviceWorkers: number;
  };
  opfsSupported: boolean;
  opfsFiles: string[];
  bucketsSupported: boolean;
  buckets: string[];
}

export interface StorageMonitorEvent {
  id: string;
  tabId: string;
  timestamp: number;
  storageType: 'localStorage' | 'sessionStorage' | 'indexedDB' | 'cacheStorage' | 'serviceWorker' | 'cookie';
  action: 'added' | 'modified' | 'removed' | 'cleared' | 'lifecycle';
  origin: string;
  key: string;
  oldValue?: string;
  newValue?: string;
  sensitive: boolean;
}

export interface StorageSnapshotRecord {
  id: string;
  name: string;
  origin: string;
  createdAt: string;
  notes: string;
  types: Array<'cookies' | 'localStorage' | 'sessionStorage' | 'indexedDB'>;
  cookies: CookieItem[];
  localStorage: KeyValueStorageEntry[];
  sessionStorage: KeyValueStorageEntry[];
  indexedDbSchemas: IndexedDbInfo[];
}
