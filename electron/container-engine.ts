import { app, BrowserWindow, session, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type {
  ContainerConfig,
  ContainerNetworkEmulation,
  ContainerProxyConfig,
  ContainerResourceMetrics,
  ContainerTemplate,
  EnvironmentComparisonResult,
  EnvironmentSnapshotSide,
  ParallelJobRecord,
  SavedProxyPreset,
  WorkerPoolEntry,
} from './container-types';

const DEFAULT_PROXY: ContainerProxyConfig = { mode: 'direct', active: false };
const DEFAULT_NETWORK: ContainerNetworkEmulation = {
  preset: 'normal',
  offline: false,
  latencyMs: 0,
  downloadKbps: -1,
  uploadKbps: -1,
};

export const BUILTIN_CONTAINER_TEMPLATES: ContainerTemplate[] = [
  {
    schemaVersion: '1.0',
    id: 'tpl-clean',
    name: 'Clean Chromium Environment',
    description: 'Fresh standard desktop Chromium profile with isolated storage.',
    builtin: true,
    color: '#ff2e93',
    icon: 'globe',
    group: 'General',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-mobile',
    name: 'Mobile Application Testing',
    description: 'Mobile viewport (390x844, 3x DPR), touch input & mobile user-agent.',
    builtin: true,
    color: '#8b5cf6',
    icon: 'smartphone',
    group: 'Testing',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: {
      viewportWidth: 390,
      viewportHeight: 844,
      deviceScaleFactor: 3,
      mobile: true,
      touch: true,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      javascriptEnabled: true,
      imagesEnabled: true,
    },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-local-dev',
    name: 'Local Development',
    description: 'Persistent localhost workspace with standard desktop viewport.',
    builtin: true,
    color: '#10b981',
    icon: 'code',
    group: 'Development',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: ['http://localhost:3000'],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-staging',
    name: 'Staging Environment',
    description: 'Isolated cookies & storage for staging verification.',
    builtin: true,
    color: '#f59e0b',
    icon: 'layers',
    group: 'Development',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-api',
    name: 'API Testing Environment',
    description: 'Dedicated authenticated session for API Replay & payload capture.',
    builtin: true,
    color: '#ec4899',
    icon: 'terminal',
    group: 'API',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-research',
    name: 'Research Environment',
    description: 'Isolated persistent research container.',
    builtin: true,
    color: '#06b6d4',
    icon: 'search',
    group: 'Research',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-regional',
    name: 'Regional Compatibility Testing',
    description: 'Configured locale (en-GB) & timezone (Europe/London) emulation.',
    builtin: true,
    color: '#3b82f6',
    icon: 'map',
    group: 'Testing',
    persistent: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: {
      locale: 'en-GB',
      language: 'en-GB',
      timezone: 'Europe/London',
      javascriptEnabled: true,
      imagesEnabled: true,
    },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-temp',
    name: 'Temporary Browsing Environment',
    description: 'Disposable session discarded automatically when its last tab closes.',
    builtin: true,
    color: '#6b7280',
    icon: 'clock',
    group: 'Temporary',
    persistent: false,
    lifecycle: 'on_last_tab_close',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
  {
    schemaVersion: '1.0',
    id: 'tpl-worker',
    name: 'Automation Worker',
    description: 'Lightweight disposable environment for parallel workflows & scraping.',
    builtin: true,
    color: '#ef4444',
    icon: 'cpu',
    group: 'Automation',
    persistent: false,
    lifecycle: 'on_app_exit',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: false },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
  },
];

function containersFilePath(): string {
  return path.join(app.getPath('userData'), 'rosera-containers.json');
}

function templatesFilePath(): string {
  return path.join(app.getPath('userData'), 'rosera-container-templates.json');
}

function proxiesFilePath(): string {
  return path.join(app.getPath('userData'), 'rosera-saved-proxies.json');
}

export function createDefaultContainer(): ContainerConfig {
  const now = new Date().toISOString();
  return {
    id: 'ctn-default',
    name: 'Personal',
    color: '#ff2e93',
    icon: 'user',
    group: 'General',
    favorite: true,
    persistent: true,
    partition: 'persist:rosera-default',
    status: 'active',
    isDefault: true,
    lifecycle: 'manual',
    startupUrls: [],
    profile: { javascriptEnabled: true, imagesEnabled: true },
    proxy: { ...DEFAULT_PROXY },
    network: { ...DEFAULT_NETWORK },
    createdAt: now,
    lastActiveAt: now,
  };
}

export function loadContainers(): ContainerConfig[] {
  try {
    const raw = fs.readFileSync(containersFilePath(), 'utf-8');
    const parsed = JSON.parse(raw) as ContainerConfig[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((c) => c.persistent && c.status !== 'destroyed');
    }
  } catch {
    // ignore first run
  }
  return [createDefaultContainer()];
}

export function saveContainers(containers: ContainerConfig[]): void {
  try {
    const persistable = containers.filter((c) => c.persistent && c.status !== 'destroyed');
    fs.writeFileSync(containersFilePath(), JSON.stringify(persistable, null, 2), 'utf-8');
  } catch {
    // ignore disk errors
  }
}

export function loadContainerTemplates(): ContainerTemplate[] {
  try {
    const raw = fs.readFileSync(templatesFilePath(), 'utf-8');
    const custom = JSON.parse(raw) as ContainerTemplate[];
    if (Array.isArray(custom)) {
      return [...BUILTIN_CONTAINER_TEMPLATES, ...custom.filter((t) => !t.builtin)];
    }
  } catch {
    // ignore
  }
  return [...BUILTIN_CONTAINER_TEMPLATES];
}

export function saveCustomContainerTemplate(tpl: ContainerTemplate): ContainerTemplate[] {
  const all = loadContainerTemplates().filter((t) => !t.builtin && t.id !== tpl.id);
  const nextCustom = [{ ...tpl, builtin: false, schemaVersion: '1.0' as const }, ...all];
  fs.writeFileSync(templatesFilePath(), JSON.stringify(nextCustom, null, 2), 'utf-8');
  return loadContainerTemplates();
}

export function deleteCustomContainerTemplate(id: string): ContainerTemplate[] {
  const all = loadContainerTemplates().filter((t) => !t.builtin && t.id !== id);
  fs.writeFileSync(templatesFilePath(), JSON.stringify(all, null, 2), 'utf-8');
  return loadContainerTemplates();
}

export function loadSavedProxies(): SavedProxyPreset[] {
  try {
    const raw = fs.readFileSync(proxiesFilePath(), 'utf-8');
    const parsed = JSON.parse(raw) as SavedProxyPreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProxyPreset(preset: SavedProxyPreset): SavedProxyPreset[] {
  const list = loadSavedProxies().filter((p) => p.id !== preset.id);
  const next = [preset, ...list];
  fs.writeFileSync(proxiesFilePath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

const wiredPartitions = new Set<string>();

export interface SessionWireHooks {
  onBeforeRequest: (
    details: Electron.OnBeforeRequestListenerDetails,
    callback: (response: Electron.CallbackResponse) => void
  ) => void;
  onHeadersReceived: (
    details: Electron.OnHeadersReceivedListenerDetails,
    callback: (response: Electron.HeadersReceivedResponse) => void
  ) => void;
}

export function getContainerSession(
  container: ContainerConfig,
  hooks?: SessionWireHooks
): Session {
  const ses = session.fromPartition(container.partition);
  if (!wiredPartitions.has(container.partition)) {
    wiredPartitions.add(container.partition);
    const defaultUA = ses
      .getUserAgent()
      .replace(/\sElectron\/[^\s]+/g, '')
      .replace(/\srosera-browser\/[^\s]+/g, '');
    ses.setUserAgent(container.profile.userAgent?.trim() || defaultUA);

    if (hooks) {
      ses.webRequest.onBeforeRequest(hooks.onBeforeRequest);
      ses.webRequest.onHeadersReceived(hooks.onHeadersReceived);
    }

    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(true));
    ses.setPermissionCheckHandler(() => true);
    ses.on('will-download', (_ev, item) => {
      const dir = container.profile.downloadDir?.trim() || app.getPath('downloads');
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
        // fallback to default
      }
      const fname = item.getFilename() || 'download';
      item.setSavePath(path.join(dir, fname));
    });

    void applyContainerProxy(container);
  }
  return ses;
}

export async function applyContainerProxy(container: ContainerConfig): Promise<void> {
  const ses = session.fromPartition(container.partition);
  const p = container.proxy;
  if (!p.active || p.mode === 'direct') {
    await ses.setProxy({ mode: 'direct' });
    return;
  }
  if (p.mode === 'system') {
    await ses.setProxy({ mode: 'system' });
    return;
  }
  if (p.mode === 'pac' && p.pacUrl) {
    await ses.setProxy({ mode: 'pac_script', pacScript: p.pacUrl });
    return;
  }
  if (p.host && p.port) {
    const scheme = p.mode === 'socks5' ? 'socks5' : p.mode === 'https' ? 'https' : 'http';
    await ses.setProxy({
      mode: 'fixed_servers',
      proxyRules: `${scheme}=${p.host}:${p.port}`,
      proxyBypassRules: p.bypassRules || 'localhost,127.0.0.1',
    });
  }
}

export async function testContainerProxy(
  proxy: ContainerProxyConfig
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  if (!proxy.active || proxy.mode === 'direct' || proxy.mode === 'system') {
    return { ok: true, latencyMs: 0 };
  }
  if (proxy.mode === 'pac') {
    if (!proxy.pacUrl) return { ok: false, latencyMs: 0, error: 'PAC URL required' };
    return { ok: true, latencyMs: 1 };
  }
  if (!proxy.host || !proxy.port) {
    return { ok: false, latencyMs: 0, error: 'Host and port required' };
  }
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: proxy.host!, port: Number(proxy.port), timeout: 4000 });
    socket.once('connect', () => {
      const latencyMs = Date.now() - start;
      socket.destroy();
      resolve({ ok: true, latencyMs });
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve({ ok: false, latencyMs: Date.now() - start, error: 'Connection timed out' });
    });
    socket.once('error', (err) => {
      socket.destroy();
      resolve({ ok: false, latencyMs: Date.now() - start, error: err.message });
    });
  });
}

export async function applyViewEmulation(wc: WebContents, container: ContainerConfig): Promise<void> {
  if (wc.isDestroyed()) return;
  const { profile, network } = container;

  if (profile.userAgent?.trim()) {
    wc.setUserAgent(profile.userAgent.trim());
  }

  if (!wc.debugger.isAttached()) {
    try {
      wc.debugger.attach('1.3');
    } catch {
      return;
    }
  }

  try {
    if (profile.userAgent || profile.language) {
      await wc.debugger.sendCommand('Emulation.setUserAgentOverride', {
        userAgent: profile.userAgent?.trim() || wc.getUserAgent(),
        acceptLanguage: profile.language || undefined,
      });
    }
    if (profile.locale) {
      await wc.debugger.sendCommand('Emulation.setLocaleOverride', {
        locale: profile.locale,
      });
    }
    if (profile.timezone) {
      await wc.debugger.sendCommand('Emulation.setTimezoneOverride', {
        timezoneId: profile.timezone,
      });
    }
    if (profile.viewportWidth && profile.viewportHeight) {
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: profile.viewportWidth,
        height: profile.viewportHeight,
        deviceScaleFactor: profile.deviceScaleFactor || 1,
        mobile: Boolean(profile.mobile),
      });
    } else {
      await wc.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {});
    }
    if (profile.touch !== undefined) {
      await wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', {
        enabled: Boolean(profile.touch),
      });
    }

    const throughputDown = network.downloadKbps > 0 ? (network.downloadKbps * 1024) / 8 : -1;
    const throughputUp = network.uploadKbps > 0 ? (network.uploadKbps * 1024) / 8 : -1;
    await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
      offline: network.offline || network.preset === 'offline',
      latency: network.latencyMs || 0,
      downloadThroughput: throughputDown,
      uploadThroughput: throughputUp,
    });
  } catch {
    // ignore unsupported CDP emulation flags on internal pages
  }
}

export async function destroyContainerData(container: ContainerConfig): Promise<void> {
  cleanupContainerWorkers(container.id);
  const ses = session.fromPartition(container.partition);
  try {
    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearHostResolverCache();
  } catch {
    // ignore
  }
  wiredPartitions.delete(container.partition);
}

// ---------- Worker Pool ----------
const workerWindows = new Map<string, BrowserWindow>();
const workerEntries = new Map<string, WorkerPoolEntry>();

export function acquireContainerWorker(
  container: ContainerConfig,
  hooks?: SessionWireHooks,
  taskName?: string
): { entry: WorkerPoolEntry; win: BrowserWindow } {
  for (const [id, entry] of workerEntries) {
    if (entry.containerId === container.id && (entry.status === 'idle' || entry.status === 'hibernated')) {
      const existing = workerWindows.get(id);
      if (existing && !existing.isDestroyed()) {
        entry.status = 'busy';
        entry.currentTask = taskName;
        entry.lastUsedAt = Date.now();
        return { entry, win: existing };
      }
    }
  }

  const id = `wrk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const ses = getContainerSession(container, hooks);
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      javascript: container.profile.javascriptEnabled ?? true,
      images: container.profile.imagesEnabled ?? true,
    },
  });
  const entry: WorkerPoolEntry = {
    id,
    containerId: container.id,
    status: 'busy',
    currentTask: taskName,
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
  };
  workerWindows.set(id, win);
  workerEntries.set(id, entry);
  win.on('closed', () => {
    workerWindows.delete(id);
    workerEntries.delete(id);
  });
  return { entry, win };
}

export function releaseContainerWorker(workerId: string): void {
  const entry = workerEntries.get(workerId);
  if (entry) {
    entry.status = 'idle';
    entry.currentTask = undefined;
    entry.lastUsedAt = Date.now();
  }
}

export function listContainerWorkers(): WorkerPoolEntry[] {
  return Array.from(workerEntries.values());
}

export function terminateContainerWorker(workerId: string): void {
  const win = workerWindows.get(workerId);
  if (win && !win.isDestroyed()) win.destroy();
  workerWindows.delete(workerId);
  workerEntries.delete(workerId);
}

export function cleanupContainerWorkers(containerId: string): void {
  for (const [id, entry] of workerEntries) {
    if (entry.containerId === containerId) {
      terminateContainerWorker(id);
    }
  }
}

// ---------- Parallel Execution Manager ----------
const parallelJobs = new Map<string, ParallelJobRecord>();
const jobRunners = new Map<string, () => Promise<string>>();
let maxConcurrentJobs = 4;

export function setMaxConcurrentJobs(limit: number): void {
  maxConcurrentJobs = Math.max(1, Math.min(16, limit));
}

export function listParallelJobs(): ParallelJobRecord[] {
  return Array.from(parallelJobs.values()).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
}

function pumpParallelQueue(): void {
  const runningCount = Array.from(parallelJobs.values()).filter((j) => j.status === 'running').length;
  if (runningCount >= maxConcurrentJobs) return;
  const queued = Array.from(parallelJobs.values())
    .filter((j) => j.status === 'queued')
    .sort((a, b) => b.priority - a.priority);

  for (const job of queued.slice(0, maxConcurrentJobs - runningCount)) {
    const fn = jobRunners.get(job.id);
    if (!fn) continue;
    job.status = 'running';
    job.startedAt = Date.now();
    fn()
      .then((summary) => {
        if (job.status === 'running') {
          job.status = 'completed';
          job.progress = summary;
          job.finishedAt = Date.now();
        }
      })
      .catch((err) => {
        if (job.status === 'running') {
          job.status = 'failed';
          job.error = err instanceof Error ? err.message : String(err);
          job.finishedAt = Date.now();
        }
      })
      .finally(() => {
        jobRunners.delete(job.id);
        pumpParallelQueue();
      });
  }
}

export function enqueueParallelJob(
  meta: Omit<ParallelJobRecord, 'id' | 'status' | 'progress'>,
  runner: () => Promise<string>
): ParallelJobRecord {
  const id = `pjob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const rec: ParallelJobRecord = {
    ...meta,
    id,
    status: 'queued',
    progress: 'Queued',
  };
  parallelJobs.set(id, rec);
  jobRunners.set(id, runner);
  pumpParallelQueue();
  return rec;
}

export function controlParallelJob(jobId: string, action: 'cancel' | 'pause' | 'resume'): void {
  const job = parallelJobs.get(jobId);
  if (!job) return;
  if (action === 'cancel') {
    job.status = 'cancelled';
    job.finishedAt = Date.now();
    jobRunners.delete(jobId);
  } else if (action === 'pause' && job.status === 'running') {
    job.status = 'paused';
  } else if (action === 'resume' && job.status === 'paused') {
    job.status = 'running';
  }
}

// ---------- Resource Monitor ----------
export function getContainerResources(
  containers: ContainerConfig[],
  tabs: Array<{ id: string; containerId: string; isHibernated: boolean }>,
  activeTabId: string | null,
  networkCountsByContainer: Map<string, number>
): ContainerResourceMetrics[] {
  const metrics = app.getAppMetrics();
  const totalMemMB = Math.round(metrics.reduce((acc, m) => acc + (m.memory.workingSetSize || 0), 0) / 1024);
  const totalCpu = Number(metrics.reduce((acc, m) => acc + (m.cpu.percentCPUUsage || 0), 0).toFixed(1));
  const totalLiveTabs = Math.max(1, tabs.filter((t) => !t.isHibernated).length);

  return containers
    .filter((c) => c.status !== 'destroyed')
    .map((c) => {
      const cTabs = tabs.filter((t) => t.containerId === c.id);
      const suspended = cTabs.filter((t) => t.isHibernated).length;
      const active = cTabs.filter((t) => t.id === activeTabId && !t.isHibernated).length;
      const background = Math.max(0, cTabs.length - suspended - active);
      const liveRatio = (active + background) / totalLiveTabs;
      const runningJobs = Array.from(parallelJobs.values()).filter(
        (j) => j.containerId === c.id && j.status === 'running'
      ).length;
      const cWorkers = Array.from(workerEntries.values()).filter((w) => w.containerId === c.id).length;

      return {
        containerId: c.id,
        containerName: c.name,
        status: c.status,
        activeTabs: active,
        backgroundTabs: background,
        suspendedTabs: suspended,
        runningJobs,
        processCount: metrics.length,
        memoryMB: Math.round(totalMemMB * liveRatio),
        cpuPercent: Number((totalCpu * liveRatio).toFixed(1)),
        measurementNote: 'Estimated share of Chromium app metrics (processes shared across partitions)',
        networkRequests: networkCountsByContainer.get(c.id) ?? 0,
        uptimeMs: Math.max(0, Date.now() - Date.parse(c.createdAt)),
      };
    });
}

// ---------- Environment Comparison ----------
export async function captureSideSnapshot(
  wc: WebContents,
  tabId: string,
  container: ContainerConfig,
  networkCount: number,
  consoleErrors: number
): Promise<EnvironmentSnapshotSide> {
  const img = await wc.capturePage().catch(() => null);
  const domData = (await wc
    .executeJavaScript(`(() => ({
      title: document.title || '',
      text: (document.body?.innerText || '').slice(0, 6000),
      domNodes: document.querySelectorAll('*').length,
      forms: document.querySelectorAll('form').length,
      links: document.querySelectorAll('a').length,
    }))()`)
    .catch(() => ({ title: wc.getTitle(), text: '', domNodes: 0, forms: 0, links: 0 }))) as {
    title: string;
    text: string;
    domNodes: number;
    forms: number;
    links: number;
  };

  return {
    tabId,
    containerId: container.id,
    containerName: container.name,
    url: wc.getURL(),
    title: domData.title || wc.getTitle(),
    visibleText: domData.text,
    domNodes: domData.domNodes,
    forms: domData.forms,
    links: domData.links,
    networkCount,
    consoleErrors,
    screenshotDataUrl: img ? img.toDataURL() : undefined,
  };
}

export function buildComparisonResult(
  left: EnvironmentSnapshotSide,
  right: EnvironmentSnapshotSide
): EnvironmentComparisonResult {
  const differences: string[] = [];
  if (left.url !== right.url) differences.push(`URL differs: "${left.url}" vs "${right.url}"`);
  if (left.title !== right.title) differences.push(`Title differs: "${left.title}" vs "${right.title}"`);
  if (left.domNodes !== right.domNodes)
    differences.push(`DOM node count: ${left.domNodes} vs ${right.domNodes}`);
  if (left.forms !== right.forms) differences.push(`Forms: ${left.forms} vs ${right.forms}`);
  if (left.links !== right.links) differences.push(`Links: ${left.links} vs ${right.links}`);
  if (left.networkCount !== right.networkCount)
    differences.push(`Network requests: ${left.networkCount} vs ${right.networkCount}`);
  if (left.consoleErrors !== right.consoleErrors)
    differences.push(`Console errors: ${left.consoleErrors} vs ${right.consoleErrors}`);
  if (left.visibleText !== right.visibleText)
    differences.push(
      `Visible text differs (${left.visibleText.length} chars vs ${right.visibleText.length} chars)`
    );

  return {
    left,
    right,
    differences,
    comparedAt: new Date().toISOString(),
  };
}
