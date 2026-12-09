import { app, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CacheEntryItem,
  CacheStorageInfo,
  CookieItem,
  IndexedDbInfo,
  IndexedDbRecord,
  KeyValueStorageEntry,
  ServiceWorkerInfo,
  StorageMonitorEvent,
  StorageOverview,
  StorageSnapshotRecord,
} from './storage-types';

const SENSITIVE_PATTERN =
  /(?:token|auth|session|cookie|secret|password|passwd|jwt|bearer|api[_-]?key|csrf|xsrf|sid|oauth|refresh|credential|private[_-]?key)/i;

export function isSensitiveKey(name: string): boolean {
  return SENSITIVE_PATTERN.test(name || '');
}

const monitorEvents: StorageMonitorEvent[] = [];
let monitorPaused = false;

const swRegistrations = new Map<string, ServiceWorkerInfo>();
const swVersions = new Map<string, { registrationId: string; scriptURL: string; runningStatus: string; status: string; versionId: string }>();

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function pushMonitorEvent(ev: StorageMonitorEvent): void {
  if (monitorPaused) return;
  monitorEvents.push(ev);
  if (monitorEvents.length > 1000) {
    monitorEvents.splice(0, monitorEvents.length - 1000);
  }
}

export function handleStorageCdpEvent(
  tabId: string,
  method: string,
  params: Record<string, unknown>
): boolean {
  const now = Date.now();

  if (method === 'DOMStorage.domStorageItemAdded') {
    const sid = (params.storageId ?? {}) as { securityOrigin?: string; isLocalStorage?: boolean };
    const key = String(params.key ?? '');
    const newValue = String(params.newValue ?? '');
    const sensitive = isSensitiveKey(key);
    pushMonitorEvent({
      id: uid('sm'),
      tabId,
      timestamp: now,
      storageType: sid.isLocalStorage ? 'localStorage' : 'sessionStorage',
      action: 'added',
      origin: sid.securityOrigin ?? '',
      key,
      newValue: sensitive ? '••••••••' : newValue,
      sensitive,
    });
    return true;
  }

  if (method === 'DOMStorage.domStorageItemUpdated') {
    const sid = (params.storageId ?? {}) as { securityOrigin?: string; isLocalStorage?: boolean };
    const key = String(params.key ?? '');
    const sensitive = isSensitiveKey(key);
    pushMonitorEvent({
      id: uid('sm'),
      tabId,
      timestamp: now,
      storageType: sid.isLocalStorage ? 'localStorage' : 'sessionStorage',
      action: 'modified',
      origin: sid.securityOrigin ?? '',
      key,
      oldValue: sensitive ? '••••••••' : String(params.oldValue ?? ''),
      newValue: sensitive ? '••••••••' : String(params.newValue ?? ''),
      sensitive,
    });
    return true;
  }

  if (method === 'DOMStorage.domStorageItemRemoved') {
    const sid = (params.storageId ?? {}) as { securityOrigin?: string; isLocalStorage?: boolean };
    const key = String(params.key ?? '');
    pushMonitorEvent({
      id: uid('sm'),
      tabId,
      timestamp: now,
      storageType: sid.isLocalStorage ? 'localStorage' : 'sessionStorage',
      action: 'removed',
      origin: sid.securityOrigin ?? '',
      key,
      sensitive: isSensitiveKey(key),
    });
    return true;
  }

  if (method === 'DOMStorage.domStorageItemsCleared') {
    const sid = (params.storageId ?? {}) as { securityOrigin?: string; isLocalStorage?: boolean };
    pushMonitorEvent({
      id: uid('sm'),
      tabId,
      timestamp: now,
      storageType: sid.isLocalStorage ? 'localStorage' : 'sessionStorage',
      action: 'cleared',
      origin: sid.securityOrigin ?? '',
      key: '*',
      sensitive: false,
    });
    return true;
  }

  if (method === 'ServiceWorker.workerRegistrationUpdated') {
    const regs = (params.registrations ?? []) as Array<{
      registrationId: string;
      scopeURL: string;
      isDeleted: boolean;
    }>;
    for (const r of regs) {
      swRegistrations.set(`${tabId}:${r.registrationId}`, {
        registrationId: r.registrationId,
        scopeURL: r.scopeURL,
        isDeleted: r.isDeleted,
      });
      pushMonitorEvent({
        id: uid('sm'),
        tabId,
        timestamp: now,
        storageType: 'serviceWorker',
        action: 'lifecycle',
        origin: r.scopeURL,
        key: r.isDeleted ? 'unregistered' : 'registered',
        newValue: r.scopeURL,
        sensitive: false,
      });
    }
    return true;
  }

  if (method === 'ServiceWorker.workerVersionUpdated') {
    const vers = (params.versions ?? []) as Array<{
      versionId: string;
      registrationId: string;
      scriptURL: string;
      runningStatus: string;
      status: string;
    }>;
    for (const v of vers) {
      swVersions.set(`${tabId}:${v.registrationId}`, v);
      pushMonitorEvent({
        id: uid('sm'),
        tabId,
        timestamp: now,
        storageType: 'serviceWorker',
        action: 'lifecycle',
        origin: v.scriptURL,
        key: `${v.status} (${v.runningStatus})`,
        newValue: v.scriptURL,
        sensitive: false,
      });
    }
    return true;
  }

  return false;
}

export function getMonitorEvents(tabId?: string): { paused: boolean; events: StorageMonitorEvent[] } {
  return {
    paused: monitorPaused,
    events: tabId ? monitorEvents.filter((e) => e.tabId === tabId) : [...monitorEvents],
  };
}

export function setMonitorPaused(paused: boolean): void {
  monitorPaused = paused;
}

export function clearMonitorEvents(tabId?: string): void {
  if (!tabId) {
    monitorEvents.length = 0;
    return;
  }
  for (let i = monitorEvents.length - 1; i >= 0; i--) {
    if (monitorEvents[i].tabId === tabId) monitorEvents.splice(i, 1);
  }
}

export function clearStorageForTab(tabId: string): void {
  clearMonitorEvents(tabId);
  for (const k of swRegistrations.keys()) {
    if (k.startsWith(`${tabId}:`)) swRegistrations.delete(k);
  }
  for (const k of swVersions.keys()) {
    if (k.startsWith(`${tabId}:`)) swVersions.delete(k);
  }
}

function getOriginFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return '';
  }
}

// 1. Cookies via Electron native session.cookies
export async function listCookies(wc: WebContents, url?: string): Promise<CookieItem[]> {
  const filter = url ? { url } : {};
  const raw = await wc.session.cookies.get(filter);
  return raw.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain ?? '',
    path: c.path ?? '/',
    expires: c.expirationDate ?? null,
    size: Buffer.byteLength(`${c.name}${c.value}`, 'utf8'),
    secure: Boolean(c.secure),
    httpOnly: Boolean(c.httpOnly),
    sameSite: (c.sameSite as CookieItem['sameSite']) || 'unspecified',
    sensitive: isSensitiveKey(c.name),
  }));
}

export async function setCookie(
  wc: WebContents,
  originUrl: string,
  cookie: Omit<CookieItem, 'size' | 'sensitive'>
): Promise<void> {
  await wc.session.cookies.set({
    url: originUrl,
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain || undefined,
    path: cookie.path || '/',
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    expirationDate: cookie.expires ?? undefined,
  });
}

export async function removeCookie(wc: WebContents, url: string, name: string): Promise<void> {
  await wc.session.cookies.remove(url, name);
}

// 2. LocalStorage & SessionStorage via CDP DOMStorage
export async function getDomStorage(
  wc: WebContents,
  origin: string,
  isLocalStorage: boolean
): Promise<KeyValueStorageEntry[]> {
  try {
    const res = (await wc.debugger.sendCommand('DOMStorage.getDOMStorageItems', {
      storageId: { securityOrigin: origin, isLocalStorage },
    })) as { entries?: Array<[string, string]> };
    return (res.entries ?? []).map(([key, value]) => ({
      key,
      value,
      sizeBytes: Buffer.byteLength(`${key}${value}`, 'utf8'),
      sensitive: isSensitiveKey(key),
    }));
  } catch {
    return [];
  }
}

export async function setDomStorageItem(
  wc: WebContents,
  origin: string,
  isLocalStorage: boolean,
  key: string,
  value: string
): Promise<void> {
  await wc.debugger.sendCommand('DOMStorage.setDOMStorageItem', {
    storageId: { securityOrigin: origin, isLocalStorage },
    key,
    value,
  });
}

export async function removeDomStorageItem(
  wc: WebContents,
  origin: string,
  isLocalStorage: boolean,
  key: string
): Promise<void> {
  await wc.debugger.sendCommand('DOMStorage.removeDOMStorageItem', {
    storageId: { securityOrigin: origin, isLocalStorage },
    key,
  });
}

export async function clearDomStorage(
  wc: WebContents,
  origin: string,
  isLocalStorage: boolean
): Promise<void> {
  await wc.debugger.sendCommand('DOMStorage.clear', {
    storageId: { securityOrigin: origin, isLocalStorage },
  });
}

// 3. IndexedDB via CDP
export async function listIndexedDbs(wc: WebContents, origin: string): Promise<IndexedDbInfo[]> {
  try {
    const namesRes = (await wc.debugger.sendCommand('IndexedDB.requestDatabaseNames', {
      securityOrigin: origin,
    })) as { databaseNames?: string[] };
    const names = namesRes.databaseNames ?? [];
    const dbs: IndexedDbInfo[] = [];
    for (const dbName of names) {
      const dbRes = (await wc.debugger.sendCommand('IndexedDB.requestDatabase', {
        securityOrigin: origin,
        databaseName: dbName,
      })) as {
        databaseWithObjectStores?: {
          name: string;
          version: number;
          objectStores: Array<{
            name: string;
            keyPath: { type: string; string?: string; array?: string[] };
            autoIncrement: boolean;
            indexes: Array<{
              name: string;
              keyPath: { type: string; string?: string; array?: string[] };
              unique: boolean;
              multiEntry: boolean;
            }>;
          }>;
        };
      };
      const db = dbRes.databaseWithObjectStores;
      if (!db) continue;
      dbs.push({
        name: db.name,
        version: db.version,
        objectStores: db.objectStores.map((os) => ({
          name: os.name,
          keyPath: os.keyPath?.string || (os.keyPath?.array ?? []).join(', ') || '(out-of-line)',
          autoIncrement: os.autoIncrement,
          indexes: os.indexes.map((ix) => ({
            name: ix.name,
            keyPath: ix.keyPath?.string || (ix.keyPath?.array ?? []).join(', ') || '',
            unique: ix.unique,
            multiEntry: ix.multiEntry,
          })),
        })),
      });
    }
    return dbs;
  } catch {
    return [];
  }
}

export async function queryIndexedDbRecords(
  wc: WebContents,
  origin: string,
  databaseName: string,
  objectStoreName: string,
  skipCount = 0,
  pageSize = 50
): Promise<{ records: IndexedDbRecord[]; hasMore: boolean }> {
  try {
    const res = (await wc.debugger.sendCommand('IndexedDB.requestData', {
      securityOrigin: origin,
      databaseName,
      objectStoreName,
      indexName: '',
      skipCount,
      pageSize,
    })) as {
      objectStoreDataEntries?: Array<{
        key: { value?: unknown; description?: string };
        primaryKey: { value?: unknown; description?: string };
        value: { value?: unknown; objectId?: string; description?: string };
      }>;
      hasMore?: boolean;
    };

    const records: IndexedDbRecord[] = [];
    for (const item of res.objectStoreDataEntries ?? []) {
      let val: unknown = item.value?.value ?? item.value?.description ?? null;
      if (item.value?.objectId) {
        try {
          const objRes = (await wc.debugger.sendCommand('Runtime.callFunctionOn', {
            objectId: item.value.objectId,
            functionDeclaration: 'function() { return this; }',
            returnByValue: true,
          })) as { result?: { value?: unknown } };
          val = objRes.result?.value ?? val;
        } catch {
          // keep fallback description
        }
      }
      records.push({
        key: item.key?.value ?? item.key?.description ?? '',
        primaryKey: item.primaryKey?.value ?? item.primaryKey?.description ?? '',
        value: val,
      });
    }
    return { records, hasMore: Boolean(res.hasMore) };
  } catch {
    return { records: [], hasMore: false };
  }
}

export async function deleteIndexedDbDatabase(
  wc: WebContents,
  origin: string,
  databaseName: string
): Promise<void> {
  await wc.debugger.sendCommand('IndexedDB.deleteDatabase', {
    securityOrigin: origin,
    databaseName,
  });
}

export async function putIndexedDbRecord(
  wc: WebContents,
  databaseName: string,
  objectStoreName: string,
  recordValue: unknown,
  key?: unknown
): Promise<{ ok: boolean; error?: string }> {
  try {
    await wc.executeJavaScript(`
      new Promise((resolve, reject) => {
        const req = indexedDB.open(${JSON.stringify(databaseName)});
        req.onerror = () => reject(req.error?.message || 'Open failed');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(${JSON.stringify(objectStoreName)}, 'readwrite');
          const store = tx.objectStore(${JSON.stringify(objectStoreName)});
          const putReq = ${key !== undefined ? `store.put(${JSON.stringify(recordValue)}, ${JSON.stringify(key)})` : `store.put(${JSON.stringify(recordValue)})`};
          putReq.onsuccess = () => { db.close(); resolve(true); };
          putReq.onerror = () => { db.close(); reject(putReq.error?.message || 'Put failed'); };
        };
      })
    `);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function deleteIndexedDbRecord(
  wc: WebContents,
  databaseName: string,
  objectStoreName: string,
  key: unknown
): Promise<{ ok: boolean; error?: string }> {
  try {
    await wc.executeJavaScript(`
      new Promise((resolve, reject) => {
        const req = indexedDB.open(${JSON.stringify(databaseName)});
        req.onerror = () => reject(req.error?.message || 'Open failed');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(${JSON.stringify(objectStoreName)}, 'readwrite');
          const store = tx.objectStore(${JSON.stringify(objectStoreName)});
          const delReq = store.delete(${JSON.stringify(key)});
          delReq.onsuccess = () => { db.close(); resolve(true); };
          delReq.onerror = () => { db.close(); reject(delReq.error?.message || 'Delete failed'); };
        };
      })
    `);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

// 4. Cache Storage via CDP
export async function listCaches(wc: WebContents, origin: string): Promise<CacheStorageInfo[]> {
  try {
    const res = (await wc.debugger.sendCommand('CacheStorage.requestCacheNames', {
      securityOrigin: origin,
    })) as { caches?: CacheStorageInfo[] };
    return res.caches ?? [];
  } catch {
    return [];
  }
}

export async function listCacheEntries(
  wc: WebContents,
  cacheId: string,
  skipCount = 0,
  pageSize = 60
): Promise<{ entries: CacheEntryItem[]; returnCount: number }> {
  try {
    const res = (await wc.debugger.sendCommand('CacheStorage.requestEntries', {
      cacheId,
      skipCount,
      pageSize,
    })) as { cacheDataEntries?: CacheEntryItem[]; returnCount?: number };
    return {
      entries: res.cacheDataEntries ?? [],
      returnCount: res.returnCount ?? 0,
    };
  } catch {
    return { entries: [], returnCount: 0 };
  }
}

export async function getCachedResponseBody(
  wc: WebContents,
  cacheId: string,
  requestURL: string
): Promise<string> {
  const res = (await wc.debugger.sendCommand('CacheStorage.requestCachedResponse', {
    cacheId,
    requestURL,
    requestHeaders: [],
  })) as { response?: { body?: string } };
  return res.response?.body ?? '';
}

export async function deleteCacheEntry(
  wc: WebContents,
  cacheId: string,
  requestURL: string
): Promise<void> {
  await wc.debugger.sendCommand('CacheStorage.deleteEntry', { cacheId, request: requestURL });
}

export async function deleteCache(wc: WebContents, cacheId: string): Promise<void> {
  await wc.debugger.sendCommand('CacheStorage.deleteCache', { cacheId });
}

// 5. Service Workers via CDP + Navigator probe
export async function listServiceWorkers(
  wc: WebContents,
  tabId: string
): Promise<ServiceWorkerInfo[]> {
  const list: ServiceWorkerInfo[] = [];
  for (const [key, reg] of swRegistrations.entries()) {
    if (!key.startsWith(`${tabId}:`)) continue;
    const ver = swVersions.get(key);
    list.push({
      ...reg,
      versionId: ver?.versionId,
      scriptURL: ver?.scriptURL,
      runningStatus: ver?.runningStatus,
      status: ver?.status,
    });
  }
  if (list.length === 0) {
    try {
      const domRegs = (await wc.executeJavaScript(`
        navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(rs => rs.map(r => ({
          registrationId: r.scope,
          scopeURL: r.scope,
          isDeleted: false,
          scriptURL: (r.active || r.waiting || r.installing)?.scriptURL || '',
          status: r.active ? 'activated' : r.waiting ? 'installed' : 'installing',
          runningStatus: r.active ? 'running' : 'stopped'
        }))) : []
      `)) as ServiceWorkerInfo[];
      return domRegs;
    } catch {
      return [];
    }
  }
  return list;
}

export async function controlServiceWorker(
  wc: WebContents,
  action: 'update' | 'start' | 'stop' | 'unregister' | 'bypass-on' | 'bypass-off',
  scopeURL: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (action === 'update') {
      await wc.debugger.sendCommand('ServiceWorker.updateRegistration', { scopeURL });
    } else if (action === 'unregister') {
      await wc.debugger.sendCommand('ServiceWorker.unregister', { scopeURL });
    } else if (action === 'bypass-on') {
      await wc.debugger.sendCommand('ServiceWorker.setForceUpdateOnPageLoad', {
        forceUpdateOnPageLoad: true,
      });
    } else if (action === 'bypass-off') {
      await wc.debugger.sendCommand('ServiceWorker.setForceUpdateOnPageLoad', {
        forceUpdateOnPageLoad: false,
      });
    } else if (action === 'start' || action === 'stop') {
      const ver = Array.from(swVersions.values()).find((v) => v.scriptURL.startsWith(scopeURL));
      if (!ver) return { ok: false, error: 'CDP versionId not available for this worker.' };
      if (action === 'start') {
        await wc.debugger.sendCommand('ServiceWorker.startWorker', { versionId: ver.versionId });
      } else {
        await wc.debugger.sendCommand('ServiceWorker.stopWorker', { versionId: ver.versionId });
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

// 6. Universal Overview (Usage, Quota, OPFS, Storage Buckets)
export async function getStorageOverview(wc: WebContents, tabId: string): Promise<StorageOverview> {
  const url = wc.getURL();
  const origin = getOriginFromUrl(url);
  let storageKey = origin;
  let usageBytes = 0;
  let quotaBytes = 0;
  let breakdown: Array<{ storageType: string; usage: number }> = [];

  try {
    const quotaRes = (await wc.debugger.sendCommand('Storage.getUsageAndQuota', {
      origin,
    })) as {
      usage?: number;
      quota?: number;
      usageBreakdown?: Array<{ storageType: string; usage: number }>;
    };
    usageBytes = quotaRes.usage ?? 0;
    quotaBytes = quotaRes.quota ?? 0;
    breakdown = quotaRes.usageBreakdown ?? [];
  } catch {
    // fallback if origin has no CDP quota
  }

  let opfsSupported = false;
  let opfsFiles: string[] = [];
  let bucketsSupported = false;
  let buckets: string[] = [];
  try {
    const probe = (await wc.executeJavaScript(`
      (async () => {
        let opfsSupported = false;
        let opfsFiles = [];
        try {
          if (navigator.storage && navigator.storage.getDirectory) {
            opfsSupported = true;
            const root = await navigator.storage.getDirectory();
            for await (const [name, handle] of root.entries()) {
              opfsFiles.push(handle.kind + ': ' + name);
              if (opfsFiles.length >= 50) break;
            }
          }
        } catch {}
        let bucketsSupported = false;
        let buckets = [];
        try {
          if (navigator.storageBuckets && navigator.storageBuckets.keys) {
            bucketsSupported = true;
            buckets = await navigator.storageBuckets.keys();
          }
        } catch {}
        return { opfsSupported, opfsFiles, bucketsSupported, buckets };
      })()
    `)) as { opfsSupported: boolean; opfsFiles: string[]; bucketsSupported: boolean; buckets: string[] };
    opfsSupported = probe.opfsSupported;
    opfsFiles = probe.opfsFiles;
    bucketsSupported = probe.bucketsSupported;
    buckets = probe.buckets;
  } catch {
    // ignore on non-scriptable pages
  }

  const [cookies, ls, ss, idbs, caches, sws] = await Promise.all([
    listCookies(wc, url),
    getDomStorage(wc, origin, true),
    getDomStorage(wc, origin, false),
    listIndexedDbs(wc, origin),
    listCaches(wc, origin),
    listServiceWorkers(wc, tabId),
  ]);

  return {
    origin,
    storageKey,
    usageBytes,
    quotaBytes,
    usageIsEstimated: true,
    breakdown,
    counts: {
      cookies: cookies.length,
      localStorage: ls.length,
      sessionStorage: ss.length,
      indexedDB: idbs.length,
      cacheStorage: caches.length,
      serviceWorkers: sws.length,
    },
    opfsSupported,
    opfsFiles,
    bucketsSupported,
    buckets,
  };
}

// 7. Snapshots Persistence (Sensitive credentials excluded)
function getSnapshotsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-storage-snapshots.json');
}

export function loadSnapshots(): StorageSnapshotRecord[] {
  try {
    const p = getSnapshotsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as StorageSnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

export async function createStorageSnapshot(
  wc: WebContents,
  name: string,
  notes: string,
  types: StorageSnapshotRecord['types']
): Promise<StorageSnapshotRecord> {
  const url = wc.getURL();
  const origin = getOriginFromUrl(url);
  const [cookies, ls, ss, idbs] = await Promise.all([
    types.includes('cookies') ? listCookies(wc, url) : Promise.resolve([]),
    types.includes('localStorage') ? getDomStorage(wc, origin, true) : Promise.resolve([]),
    types.includes('sessionStorage') ? getDomStorage(wc, origin, false) : Promise.resolve([]),
    types.includes('indexedDB') ? listIndexedDbs(wc, origin) : Promise.resolve([]),
  ]);

  // Exclude live authentication credentials / sensitive keys from portable snapshots
  const record: StorageSnapshotRecord = {
    id: uid('snap'),
    name: name.trim() || `${origin} @ ${new Date().toLocaleTimeString()}`,
    origin,
    createdAt: new Date().toISOString(),
    notes,
    types,
    cookies: cookies.filter((c) => !c.sensitive && !c.httpOnly),
    localStorage: ls.filter((e) => !e.sensitive),
    sessionStorage: ss.filter((e) => !e.sensitive),
    indexedDbSchemas: idbs,
  };

  const all = [record, ...loadSnapshots()].slice(0, 40);
  try {
    fs.writeFileSync(getSnapshotsPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return record;
}

export function saveSnapshotsList(list: StorageSnapshotRecord[]): StorageSnapshotRecord[] {
  const trimmed = list.slice(0, 40);
  try {
    fs.writeFileSync(getSnapshotsPath(), JSON.stringify(trimmed, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return trimmed;
}
