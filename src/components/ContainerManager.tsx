import React, { useCallback, useEffect, useState } from 'react';
import type {
  BrowserState,
  ContainerConfig,
  ContainerProxyConfig,
  ContainerResourceMetrics,
  ContainerTemplate,
  EnvironmentComparisonResult,
  NetworkEmulationPreset,
  ParallelJobRecord,
  ProxyMode,
  SavedProxyPreset,
  TemporaryLifecycle,
  WorkerPoolEntry,
} from '../types';

type ManagerTab =
  | 'dashboard'
  | 'active'
  | 'templates'
  | 'profiles'
  | 'proxy'
  | 'compare'
  | 'workers'
  | 'jobs'
  | 'resources';

interface ContainerManagerProps {
  open: boolean;
  state: BrowserState;
  onClose: () => void;
  onAskAgent?: (prompt: string) => void;
}

const TABS: Array<{ id: ManagerTab; label: string }> = [
  { id: 'dashboard', label: 'Container Dashboard' },
  { id: 'active', label: 'Active Environments' },
  { id: 'templates', label: 'Environment Templates' },
  { id: 'profiles', label: 'Configuration Profiles' },
  { id: 'proxy', label: 'Proxy Manager' },
  { id: 'compare', label: 'Comparison & Sync' },
  { id: 'workers', label: 'Worker Pool' },
  { id: 'jobs', label: 'Parallel Jobs' },
  { id: 'resources', label: 'Resource Monitor' },
];

const COLORS = ['#ff2e93', '#8b5cf6', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#06b6d4', '#6b7280'];

export const ContainerManager: React.FC<ContainerManagerProps> = ({
  open,
  state,
  onClose,
  onAskAgent,
}) => {
  const [tab, setTab] = useState<ManagerTab>('dashboard');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(state.containers[0]?.id || 'ctn-default');

  // Create form
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#ff2e93');
  const [newGroup, setNewGroup] = useState('General');
  const [newPersistent, setNewPersistent] = useState(true);
  const [newLifecycle, setNewLifecycle] = useState<TemporaryLifecycle>('manual');
  const [bulkUrls, setBulkUrls] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Templates, proxies, workers, jobs, resources
  const [templates, setTemplates] = useState<ContainerTemplate[]>([]);
  const [savedProxies, setSavedProxies] = useState<SavedProxyPreset[]>([]);
  const [proxyTestResult, setProxyTestResult] = useState<string>('');
  const [workers, setWorkers] = useState<WorkerPoolEntry[]>([]);
  const [jobs, setJobs] = useState<ParallelJobRecord[]>([]);
  const [resources, setResources] = useState<ContainerResourceMetrics[]>([]);
  const [maxConcurrency, setMaxConcurrency] = useState(4);

  // Parallel job enqueue
  const [jobUrl, setJobUrl] = useState('https://example.com');
  const [jobSelector, setJobSelector] = useState('h1');

  // Compare & Sync
  const [leftTabId, setLeftTabId] = useState<string>(state.tabs[0]?.id || '');
  const [rightTabId, setRightTabId] = useState<string>(state.tabs[1]?.id || state.tabs[0]?.id || '');
  const [comparison, setComparison] = useState<EnvironmentComparisonResult | null>(null);
  const [comparing, setComparing] = useState(false);

  const selected = state.containers.find((c) => c.id === selectedId) ?? state.containers[0];

  const refreshData = useCallback(async () => {
    const [tpls, prx, wrk, jbs, res] = await Promise.all([
      window.rosera.listContainerTemplates(),
      window.rosera.listSavedProxies(),
      window.rosera.listContainerWorkers(),
      window.rosera.listParallelJobs(),
      window.rosera.getContainerResources(),
    ]);
    setTemplates(tpls);
    setSavedProxies(prx);
    setWorkers(wrk);
    setJobs(jbs);
    setResources(res);
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshData();
    const timer = window.setInterval(refreshData, 2500);
    return () => window.clearInterval(timer);
  }, [open, refreshData]);

  if (!open) return null;

  const filteredContainers = state.containers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q);
  });

  const handleCreate = async () => {
    const name = newName.trim() || `Environment ${state.containers.length + 1}`;
    const c = await window.rosera.createContainer({
      name,
      persistent: newPersistent,
      color: newColor,
      group: newGroup || 'General',
    });
    if (!newPersistent && newLifecycle !== 'on_last_tab_close') {
      await window.rosera.updateContainer(c.id, { lifecycle: newLifecycle });
    }
    setSelectedId(c.id);
    setNewName('');
    setStatusMsg(`Created ${c.persistent ? 'persistent' : 'temporary'} container "${c.name}".`);
  };

  const applyNetworkPreset = async (c: ContainerConfig, preset: NetworkEmulationPreset) => {
    const map: Record<NetworkEmulationPreset, ContainerConfig['network']> = {
      normal: { preset: 'normal', offline: false, latencyMs: 0, downloadKbps: -1, uploadKbps: -1 },
      offline: { preset: 'offline', offline: true, latencyMs: 0, downloadKbps: 0, uploadKbps: 0 },
      slow_3g: { preset: 'slow_3g', offline: false, latencyMs: 400, downloadKbps: 400, uploadKbps: 400 },
      fast_3g: { preset: 'fast_3g', offline: false, latencyMs: 150, downloadKbps: 1600, uploadKbps: 750 },
      high_latency: { preset: 'high_latency', offline: false, latencyMs: 800, downloadKbps: -1, uploadKbps: -1 },
      custom: c.network,
    };
    await window.rosera.updateContainer(c.id, { network: map[preset] });
    setStatusMsg(`Applied ${preset} network emulation to "${c.name}".`);
  };

  const handleTestProxy = async (proxy: ContainerProxyConfig) => {
    setProxyTestResult('Testing proxy connectivity...');
    const res = await window.rosera.testContainerProxy(proxy);
    setProxyTestResult(
      res.ok ? `Connected (${res.latencyMs}ms)` : `Proxy failed: ${res.error || 'Unknown error'}`
    );
  };

  const handleCompare = async () => {
    if (!leftTabId || !rightTabId) return;
    setComparing(true);
    try {
      const res = await window.rosera.compareEnvironments(leftTabId, rightTabId);
      setComparison(res);
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="rosera-modal-backdrop" onClick={onClose}>
      <div
        className="rosera-modal-card"
        style={{ width: '94vw', maxWidth: 1220, height: '88vh', display: 'flex', flexDirection: 'column', padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>
              Multi-Session Container &amp; Environment Manager
            </span>
            <span style={{ fontSize: 12, color: 'var(--pink-600)', background: 'var(--pink-50)', padding: '2px 8px', borderRadius: 999 }}>
              {state.containers.length} environments
            </span>
            {statusMsg && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {statusMsg}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onAskAgent && selected && (
              <button
                className="rosera-btn-ghost"
                onClick={() =>
                  onAskAgent(
                    `Inspect container "${selected.name}" (${selected.id}) and summarize its tabs, proxy, and environment configuration.`
                  )
                }
              >
                Ask Rosera Agent
              </button>
            )}
            <button className="rosera-btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: '8px 16px',
            borderBottom: '1px solid var(--border-hairline)',
            overflowX: 'auto',
            background: 'var(--bg-subtle)',
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: '6px 11px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: tab === t.id ? 600 : 500,
                background: tab === t.id ? '#fff' : 'transparent',
                color: tab === t.id ? 'var(--pink-600)' : 'var(--text-secondary)',
                border: tab === t.id ? '1px solid var(--pink-200)' : '1px solid transparent',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {tab === 'dashboard' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="rosera-input"
                  style={{ maxWidth: 280 }}
                  placeholder="Search containers by name or group..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Persistent: {state.containers.filter((c) => c.persistent).length} · Temporary:{' '}
                  {state.containers.filter((c) => !c.persistent).length} · Active Tabs: {state.tabs.length}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
                {filteredContainers.map((c) => {
                  const tabCount = state.tabs.filter((t) => t.containerId === c.id).length;
                  return (
                    <div
                      key={c.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'var(--bg-subtle)',
                        border: selectedId === c.id ? `1.5px solid ${c.color}` : '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                      onClick={() => setSelectedId(c.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 999, background: c.color }} />
                          <strong style={{ fontSize: 13 }}>{c.name}</strong>
                          {c.isDefault && (
                            <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 999, background: 'var(--pink-50)', color: 'var(--pink-600)' }}>
                              Default
                            </span>
                          )}
                        </div>
                        <button
                          className="rosera-btn-ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.rosera.updateContainer(c.id, { favorite: !c.favorite });
                          }}
                        >
                          {c.favorite ? '★' : '☆'}
                        </button>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {c.group} · {c.persistent ? 'Persistent' : `Temp (${c.lifecycle})`} · {tabCount} tab(s) · {c.status}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="rosera-btn-primary"
                          onClick={() => window.rosera.createTab(undefined, undefined, c.id)}
                        >
                          + Tab
                        </button>
                        {state.activeTabId && (
                          <button
                            className="rosera-btn-ghost"
                            onClick={() => window.rosera.reopenTabInContainer(state.activeTabId!, c.id)}
                          >
                            Reopen Active Tab Here
                          </button>
                        )}
                        <button
                          className="rosera-btn-ghost"
                          onClick={() => {
                            setSelectedId(c.id);
                            setTab('profiles');
                          }}
                        >
                          Profile
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Workspace Default Container Assignments */}
              <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: 13 }}>Workspace Default Containers</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  {state.workspaces.map((ws) => (
                    <label key={ws.id} style={{ fontSize: 12 }}>
                      {ws.name} Workspace
                      <select
                        className="rosera-input"
                        value={ws.defaultContainerId || 'ctn-default'}
                        onChange={(e) => window.rosera.setWorkspaceDefaultContainer(ws.id, e.target.value)}
                      >
                        {state.containers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.persistent ? 'Persistent' : 'Temp'})
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'active' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
              <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h4 style={{ margin: 0, fontSize: 13 }}>Create New Browser Container</h4>
                <input
                  className="rosera-input"
                  placeholder="Container name (e.g. GitHub Work, Staging)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  className="rosera-input"
                  placeholder="Group (e.g. Work, Testing, Research)"
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {COLORS.map((col) => (
                    <button
                      key={col}
                      onClick={() => setNewColor(col)}
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 999,
                        background: col,
                        border: newColor === col ? '2px solid #111' : '1px solid rgba(0,0,0,0.15)',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={newPersistent} onChange={(e) => setNewPersistent(e.target.checked)} />
                  Persistent session (retains cookies/storage across restarts)
                </label>
                {!newPersistent && (
                  <select
                    className="rosera-input"
                    value={newLifecycle}
                    onChange={(e) => setNewLifecycle(e.target.value as TemporaryLifecycle)}
                  >
                    <option value="on_last_tab_close">Destroy when last tab closes</option>
                    <option value="on_app_exit">Destroy when Rosera exits</option>
                    <option value="manual">Destroy manually</option>
                  </select>
                )}
                <button className="rosera-btn-primary" onClick={handleCreate}>
                  Create Container
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {state.containers.map((c) => (
                  <div
                    key={c.id}
                    style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: c.color, marginRight: 6 }} />
                        {c.name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {c.partition} · {c.status}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <button className="rosera-btn-ghost" onClick={() => window.rosera.duplicateContainer(c.id)}>
                        Duplicate
                      </button>
                      {c.status === 'active' ? (
                        <button className="rosera-btn-ghost" onClick={() => window.rosera.suspendContainer(c.id)}>
                          Suspend
                        </button>
                      ) : (
                        <button className="rosera-btn-ghost" onClick={() => window.rosera.resumeContainer(c.id)}>
                          Resume
                        </button>
                      )}
                      <button className="rosera-btn-ghost" onClick={() => window.rosera.closeContainerTabs(c.id)}>
                        Close Tabs
                      </button>
                      {!c.isDefault && (
                        <button className="rosera-btn-ghost" onClick={() => window.rosera.destroyContainer(c.id)}>
                          Destroy
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {selected && (
                  <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', marginTop: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                      Open Multiple URLs in &quot;{selected.name}&quot;
                    </div>
                    <textarea
                      className="rosera-input"
                      rows={3}
                      placeholder={'https://github.com\nhttps://news.ycombinator.com'}
                      value={bulkUrls}
                      onChange={(e) => setBulkUrls(e.target.value)}
                    />
                    <button
                      className="rosera-btn-ghost"
                      style={{ marginTop: 6 }}
                      onClick={() => {
                        window.rosera.openUrlsInContainer(selected.id, bulkUrls.split(/\r?\n/));
                        setBulkUrls('');
                      }}
                    >
                      Open URLs
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {templates.map((tpl) => (
                <div key={tpl.id} style={{ padding: 14, borderRadius: 12, background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{tpl.name}</strong>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {tpl.persistent ? 'Persistent' : 'Temp'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{tpl.description}</div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button
                      className="rosera-btn-primary"
                      onClick={async () => {
                        const c = await window.rosera.createContainer({ name: tpl.name, template: tpl });
                        setSelectedId(c.id);
                        setStatusMsg(`Launched "${c.name}" from template.`);
                      }}
                    >
                      Launch Environment
                    </button>
                    {!tpl.builtin && (
                      <button
                        className="rosera-btn-ghost"
                        onClick={async () => setTemplates(await window.rosera.deleteContainerTemplate(tpl.id))}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'profiles' && selected && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 860 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Editing container: <strong>{selected.name}</strong> · Partition/Download/Proxy apply at session level; Viewport/Locale/Timezone/Network emulation apply via CDP to each WebContentsView.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <label style={{ fontSize: 12 }}>
                  User-Agent Override
                  <input
                    className="rosera-input"
                    value={selected.profile.userAgent || ''}
                    placeholder="Default Chrome UA"
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, userAgent: e.target.value },
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Locale (e.g. en-GB, ja-JP)
                  <input
                    className="rosera-input"
                    value={selected.profile.locale || ''}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, locale: e.target.value, language: e.target.value },
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Timezone (e.g. America/New_York)
                  <input
                    className="rosera-input"
                    value={selected.profile.timezone || ''}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, timezone: e.target.value },
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Viewport Width
                  <input
                    type="number"
                    className="rosera-input"
                    value={selected.profile.viewportWidth || ''}
                    placeholder="Auto"
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, viewportWidth: Number(e.target.value) || undefined },
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Viewport Height
                  <input
                    type="number"
                    className="rosera-input"
                    value={selected.profile.viewportHeight || ''}
                    placeholder="Auto"
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, viewportHeight: Number(e.target.value) || undefined },
                      })
                    }
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Download Directory (Session-level)
                  <input
                    className="rosera-input"
                    value={selected.profile.downloadDir || ''}
                    placeholder="Default OS Downloads"
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, downloadDir: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(selected.profile.mobile)}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, mobile: e.target.checked, touch: e.target.checked },
                      })
                    }
                  />{' '}
                  Mobile &amp; Touch Emulation
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.profile.javascriptEnabled ?? true}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, javascriptEnabled: e.target.checked },
                      })
                    }
                  />{' '}
                  Enable JavaScript
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.profile.imagesEnabled ?? true}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        profile: { ...selected.profile, imagesEnabled: e.target.checked },
                      })
                    }
                  />{' '}
                  Load Images
                </label>
              </div>

              <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                  Network Condition Emulation ({selected.network.preset})
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(['normal', 'offline', 'slow_3g', 'fast_3g', 'high_latency'] as NetworkEmulationPreset[]).map((p) => (
                    <button
                      key={p}
                      className={selected.network.preset === p ? 'rosera-btn-primary' : 'rosera-btn-ghost'}
                      onClick={() => applyNetworkPreset(selected, p)}
                    >
                      {p.replace('_', ' ').toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'proxy' && selected && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Per-Container Proxy: {selected.name}</div>
                <label style={{ fontSize: 12 }}>
                  Proxy Mode
                  <select
                    className="rosera-input"
                    value={selected.proxy.mode}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        proxy: { ...selected.proxy, mode: e.target.value as ProxyMode },
                      })
                    }
                  >
                    <option value="direct">Direct Connection</option>
                    <option value="http">HTTP Proxy</option>
                    <option value="https">HTTPS Proxy</option>
                    <option value="socks5">SOCKS5 Proxy</option>
                    <option value="system">System Proxy</option>
                    <option value="pac">PAC Script URL</option>
                  </select>
                </label>
                {['http', 'https', 'socks5'].includes(selected.proxy.mode) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
                    <input
                      className="rosera-input"
                      placeholder="127.0.0.1"
                      value={selected.proxy.host || ''}
                      onChange={(e) =>
                        window.rosera.updateContainer(selected.id, {
                          proxy: { ...selected.proxy, host: e.target.value },
                        })
                      }
                    />
                    <input
                      type="number"
                      className="rosera-input"
                      placeholder="8080"
                      value={selected.proxy.port || ''}
                      onChange={(e) =>
                        window.rosera.updateContainer(selected.id, {
                          proxy: { ...selected.proxy, port: Number(e.target.value) || undefined },
                        })
                      }
                    />
                  </div>
                )}
                {selected.proxy.mode === 'pac' && (
                  <input
                    className="rosera-input"
                    placeholder="https://example.com/proxy.pac"
                    value={selected.proxy.pacUrl || ''}
                    onChange={(e) =>
                      window.rosera.updateContainer(selected.id, {
                        proxy: { ...selected.proxy, pacUrl: e.target.value },
                      })
                    }
                  />
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className={selected.proxy.active ? 'rosera-btn-primary' : 'rosera-btn-ghost'}
                    onClick={() =>
                      window.rosera.updateContainer(selected.id, {
                        proxy: { ...selected.proxy, active: !selected.proxy.active },
                      })
                    }
                  >
                    {selected.proxy.active ? 'Proxy Active (Click to Disable)' : 'Activate Proxy'}
                  </button>
                  <button className="rosera-btn-ghost" onClick={() => handleTestProxy(selected.proxy)}>
                    Test Connection
                  </button>
                  <button
                    className="rosera-btn-ghost"
                    onClick={async () => {
                      const list = await window.rosera.saveProxyPreset({
                        id: `prx-${Date.now().toString(36)}`,
                        name: `${selected.name} (${selected.proxy.mode})`,
                        config: selected.proxy,
                      });
                      setSavedProxies(list);
                    }}
                  >
                    Save Preset
                  </button>
                </div>
                {proxyTestResult && <div style={{ fontSize: 12, color: 'var(--pink-600)' }}>{proxyTestResult}</div>}
              </div>

              <div style={{ padding: 12, borderRadius: 12, background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Saved Proxy Configurations</div>
                {savedProxies.map((p) => (
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 8, background: '#fff', borderRadius: 8, marginBottom: 6, fontSize: 12 }}>
                    <span>{p.name} — {p.config.host || p.config.mode}</span>
                    <button
                      className="rosera-btn-ghost"
                      onClick={() => window.rosera.updateContainer(selected.id, { proxy: { ...p.config, active: true } })}
                    >
                      Apply
                    </button>
                  </div>
                ))}
                {savedProxies.length === 0 && (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No saved proxy presets yet.</span>
                )}
              </div>
            </div>
          )}

          {tab === 'compare' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                <select className="rosera-input" value={leftTabId} onChange={(e) => setLeftTabId(e.target.value)}>
                  {state.tabs.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{state.containers.find((c) => c.id === t.containerId)?.name || 'Default'}] {t.title}
                    </option>
                  ))}
                </select>
                <select className="rosera-input" value={rightTabId} onChange={(e) => setRightTabId(e.target.value)}>
                  {state.tabs.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{state.containers.find((c) => c.id === t.containerId)?.name || 'Default'}] {t.title}
                    </option>
                  ))}
                </select>
                <button className="rosera-btn-primary" onClick={handleCompare} disabled={comparing}>
                  {comparing ? 'Comparing...' : 'Compare Environments'}
                </button>
              </div>

              {/* Synchronized Testing Controls */}
              <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
                <strong>Synchronized Testing:</strong>
                <button
                  className={state.syncTesting.active ? 'rosera-btn-primary' : 'rosera-btn-ghost'}
                  onClick={() =>
                    window.rosera.setSyncTesting({
                      active: !state.syncTesting.active,
                      paused: false,
                      primaryTabId: leftTabId,
                      targetTabIds: [rightTabId].filter(Boolean),
                    })
                  }
                >
                  {state.syncTesting.active ? 'Stop Sync' : 'Sync Navigation & Scroll'}
                </button>
                {state.syncTesting.active && (
                  <button
                    className="rosera-btn-ghost"
                    onClick={() => window.rosera.setSyncTesting({ paused: !state.syncTesting.paused })}
                  >
                    {state.syncTesting.paused ? 'Resume Sync' : 'Pause Sync'}
                  </button>
                )}
              </div>

              {comparison && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12 }}>
                    <strong>Detected Differences ({comparison.differences.length}):</strong>
                    {comparison.differences.length === 0 ? (
                      <div>No structural or metric differences detected.</div>
                    ) : (
                      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                        {comparison.differences.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    {[comparison.left, comparison.right].map((side) => (
                      <div key={side.tabId} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12 }}>
                        <div><strong>{side.containerName}</strong> — {side.title}</div>
                        <div style={{ color: 'var(--text-muted)' }}>DOM: {side.domNodes} · Network: {side.networkCount} · Console Errors: {side.consoleErrors}</div>
                        {side.screenshotDataUrl && (
                          <img src={side.screenshotDataUrl} alt={side.containerName} style={{ width: '100%', borderRadius: 8, marginTop: 8 }} />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'workers' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Reusable container-bound hidden Chromium workers ({workers.length} active).
              </div>
              {workers.map((w) => (
                <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 10, background: 'var(--bg-subtle)', borderRadius: 10, fontSize: 12 }}>
                  <span>
                    <strong>{w.id}</strong> · Container: {w.containerId} · Status: {w.status} {w.currentTask ? `(${w.currentTask})` : ''}
                  </span>
                  <button className="rosera-btn-ghost" onClick={() => window.rosera.terminateContainerWorker(w.id)}>
                    Terminate
                  </button>
                </div>
              ))}
              {workers.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No background workers currently spawned.</div>
              )}
            </div>
          )}

          {tab === 'jobs' && selected && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12 }}>
                  Max Concurrency: {maxConcurrency}
                  <input
                    type="range"
                    min={1}
                    max={12}
                    value={maxConcurrency}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMaxConcurrency(val);
                      window.rosera.setMaxConcurrentJobs(val);
                    }}
                  />
                </label>
                <input className="rosera-input" style={{ maxWidth: 260 }} value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} />
                <input className="rosera-input" style={{ maxWidth: 120 }} value={jobSelector} onChange={(e) => setJobSelector(e.target.value)} />
                <button
                  className="rosera-btn-primary"
                  onClick={async () => {
                    await window.rosera.enqueueScriptJob(selected.id, jobUrl, jobSelector);
                    refreshData();
                  }}
                >
                  Run in &quot;{selected.name}&quot;
                </button>
              </div>
              {jobs.map((j) => (
                <div key={j.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 10, background: 'var(--bg-subtle)', borderRadius: 10, fontSize: 12 }}>
                  <div>
                    <strong>{j.name}</strong> ({j.kind}) · {j.containerId} · <strong>{j.status.toUpperCase()}</strong>
                    <div style={{ color: 'var(--text-muted)' }}>{j.error || j.progress}</div>
                  </div>
                  {(j.status === 'running' || j.status === 'queued') && (
                    <button className="rosera-btn-ghost" onClick={() => window.rosera.controlParallelJob(j.id, 'cancel')}>
                      Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'resources' && (
            <div style={{ overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: 'var(--bg-subtle)', textAlign: 'left' }}>
                    <th style={{ padding: 8 }}>Container</th>
                    <th style={{ padding: 8 }}>Status</th>
                    <th style={{ padding: 8 }}>Tabs (Act/Bg/Susp)</th>
                    <th style={{ padding: 8 }}>Jobs</th>
                    <th style={{ padding: 8 }}>Est. Memory</th>
                    <th style={{ padding: 8 }}>Est. CPU</th>
                    <th style={{ padding: 8 }}>Net Reqs</th>
                    <th style={{ padding: 8 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {resources.map((r) => (
                    <tr key={r.containerId} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                      <td style={{ padding: 8, fontWeight: 600 }}>{r.containerName}</td>
                      <td style={{ padding: 8 }}>{r.status}</td>
                      <td style={{ padding: 8 }}>{r.activeTabs} / {r.backgroundTabs} / {r.suspendedTabs}</td>
                      <td style={{ padding: 8 }}>{r.runningJobs}</td>
                      <td style={{ padding: 8 }}>{r.memoryMB} MB</td>
                      <td style={{ padding: 8 }}>{r.cpuPercent}%</td>
                      <td style={{ padding: 8 }}>{r.networkRequests}</td>
                      <td style={{ padding: 8 }}>
                        <button className="rosera-btn-ghost" onClick={() => window.rosera.suspendContainer(r.containerId)}>
                          Suspend
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                Note: Memory and CPU values are estimated shares of Chromium process metrics because Chromium shares renderer/browser processes across partitions.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
