import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgentPanel } from './components/AgentPanel';
import { CommandPalette } from './components/CommandPalette';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CloseIcon,
  PlusIcon,
  ReloadIcon,
  ShieldIcon,
  SidebarIcon,
  SplitIcon,
} from './components/Icons';
import { InspectorPanel } from './components/InspectorPanel';
import { JsonPickerPanel } from './components/JsonPickerPanel';
import { NewTabPage } from './components/NewTabPage';
import { PayloadsPanel } from './components/PayloadsPanel';
import { RealtimeInspector } from './components/RealtimeInspector';
import { ReplayStudio } from './components/ReplayStudio';
import { RoseraLogo } from './components/RoseraLogo';
import { SearchPage } from './components/SearchPage';
import { SplashScreen } from './components/SplashScreen';
import { StorageExplorer } from './components/StorageExplorer';
import { WorkflowStudio } from './components/WorkflowStudio';
import { ExtractionStudio } from './components/ExtractionStudio';
import { ContainerManager } from './components/ContainerManager';
import { DataWorkspace } from './components/DataWorkspace';
import { VisualAutomationBuilder } from './components/VisualAutomationBuilder';
import type {
  BrowserState,
  PagePayloadsResult,
  RecorderState,
  ReplayRequest,
  TabInfo,
  ViewportBounds,
} from './types';

const NEWTAB_URL = 'rosera://newtab';

export const App: React.FC = () => {
  const [state, setState] = useState<BrowserState | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [rightPanel, setRightPanel] = useState<'none' | 'inspector' | 'agent' | 'picker' | 'payloads'>('none');
  const [lastRightPanel, setLastRightPanel] = useState<'inspector' | 'agent' | 'picker' | 'payloads'>('inspector');
  const [picking, setPicking] = useState(false);
  const [pickedData, setPickedData] = useState<{ selector: string; json: string } | null>(null);
  const [payloadsLoading, setPayloadsLoading] = useState(false);
  const [payloadsResult, setPayloadsResult] = useState<PagePayloadsResult | null>(null);
  const [agentPendingPrompt, setAgentPendingPrompt] = useState<{ id: number; text: string } | null>(
    null
  );
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [realtimeOpen, setRealtimeOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [extractionOpen, setExtractionOpen] = useState(false);
  const [containerOpen, setContainerOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [recorder, setRecorder] = useState<RecorderState>({
    status: 'idle',
    startedAt: null,
    durationMs: 0,
    actionCount: 0,
    steps: [],
  });
  const [replayInitialReq, setReplayInitialReq] = useState<ReplayRequest | null>(null);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [urlInput, setUrlInput] = useState('');

  const urlInputRef = useRef<HTMLInputElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const primaryPaneRef = useRef<HTMLDivElement>(null);
  const secondaryPaneRef = useRef<HTMLDivElement>(null);
  const lastBoundsKeyRef = useRef<string>('');

  useEffect(() => {
    window.rosera.getState().then(setState);
    window.rosera.getRecorderState().then(setRecorder);
    const unsubState = window.rosera.onStateChange(setState);
    const unsubRec = window.rosera.onRecorderUpdate(setRecorder);
    const unsubShortcut = window.rosera.onShortcut((action) => {
      if (action === 'command-palette') {
        setPaletteOpen((prev) => !prev);
      } else if (action === 'new-tab') {
        window.rosera.createTab();
      } else if (action === 'close-tab') {
        setState((curr) => {
          if (curr?.activeTabId) window.rosera.closeTab(curr.activeTabId);
          return curr;
        });
      } else if (action === 'focus-url') {
        urlInputRef.current?.focus();
        urlInputRef.current?.select();
      } else if (action === 'toggle-split') {
        window.rosera.toggleSplitView();
      } else if (action === 'toggle-inspector') {
        setRightPanel((prev) => (prev === 'inspector' ? 'none' : 'inspector'));
      } else if (action === 'find-in-page') {
        setFindOpen(true);
        window.setTimeout(() => findInputRef.current?.focus(), 30);
      } else if (action === 'devtools') {
        setState((curr) => {
          if (curr?.activeTabId) window.rosera.openDevTools(curr.activeTabId);
          return curr;
        });
      } else if (action === 'open-ws-inspector') {
        setRealtimeOpen(true);
      } else if (action === 'open-storage-explorer') {
        setStorageOpen(true);
      } else if (action === 'open-workflow-studio') {
        setWorkflowOpen(true);
      } else if (action === 'open-extraction-studio') {
        setExtractionOpen(true);
      } else if (action === 'open-container-manager') {
        setContainerOpen(true);
      } else if (action === 'open-data-workspace') {
        setDataOpen(true);
      } else if (action === 'open-visual-builder') {
        setBuilderOpen(true);
      }
    });

    const unsubReplay = window.rosera.onReplayOpenRequest((req) => {
      setReplayInitialReq(req);
      setReplayOpen(true);
    });

    return () => {
      unsubState();
      unsubRec();
      unsubShortcut();
      unsubReplay();
    };
  }, []);

  const [liveEditStatus, setLiveEditStatus] = useState<{ pageEditMode: boolean; overrideCount: number }>({
    pageEditMode: false,
    overrideCount: 0,
  });

  useEffect(() => {
    if (rightPanel !== 'none') {
      setLastRightPanel(rightPanel);
    }
  }, [rightPanel]);

  const activeTab = useMemo<TabInfo | null>(() => {
    if (!state || !state.activeTabId) return null;
    return state.tabs.find((t) => t.id === state.activeTabId) ?? null;
  }, [state]);

  useEffect(() => {
    if (!activeTab?.id) {
      setLiveEditStatus({ pageEditMode: false, overrideCount: 0 });
      return;
    }
    void window.rosera.getLiveEditStatus(activeTab.id).then(setLiveEditStatus);
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => {
    const unsub = window.rosera.onLiveEditUpdated((ev) => {
      if (activeTab?.id && ev.tabId === activeTab.id) {
        setLiveEditStatus({ pageEditMode: ev.pageEditMode, overrideCount: ev.overrideCount });
      }
    });
    return unsub;
  }, [activeTab?.id]);

  useEffect(() => {
    if (!activeTab) return;
    if (activeTab.url === NEWTAB_URL) {
      setUrlInput('');
    } else if (activeTab.url.startsWith('rosera://search')) {
      try {
        setUrlInput(new URL(activeTab.url).searchParams.get('q') ?? activeTab.url);
      } catch {
        setUrlInput(activeTab.url);
      }
    } else {
      setUrlInput(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  const syncBounds = useCallback(() => {
    const toRect = (el: HTMLDivElement | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    };

    const bounds: ViewportBounds = {
      primary: toRect(primaryPaneRef.current),
      secondary: state?.splitView.enabled ? toRect(secondaryPaneRef.current) : null,
      overlayActive:
        showSplash ||
        paletteOpen ||
        newWsOpen ||
        replayOpen ||
        realtimeOpen ||
        storageOpen ||
        workflowOpen ||
        extractionOpen ||
        containerOpen ||
        dataOpen ||
        builderOpen,
    };
    const key = JSON.stringify(bounds);
    if (key === lastBoundsKeyRef.current) return;
    lastBoundsKeyRef.current = key;
    window.rosera.syncBounds(bounds);
  }, [
    state?.splitView.enabled,
    showSplash,
    paletteOpen,
    newWsOpen,
    replayOpen,
    realtimeOpen,
    storageOpen,
    workflowOpen,
    extractionOpen,
    containerOpen,
    dataOpen,
    builderOpen,
  ]);

  useEffect(() => {
    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    if (primaryPaneRef.current) observer.observe(primaryPaneRef.current);
    if (secondaryPaneRef.current) observer.observe(secondaryPaneRef.current);
    window.addEventListener('resize', syncBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncBounds);
    };
  }, [syncBounds, sidebarOpen, rightPanel, state?.splitView.enabled]);

  if (!state) {
    return showSplash ? <SplashScreen onDone={() => setShowSplash(false)} /> : null;
  }

  const activeWorkspace =
    state.workspaces.find((w) => w.id === state.activeWorkspaceId) ?? state.workspaces[0];

  const workspaceTabs = state.tabs.filter((t) => t.workspaceId === state.activeWorkspaceId);
  const pinnedTabs = workspaceTabs.filter((t) => t.isPinned);
  const regularTabs = workspaceTabs.filter((t) => !t.isPinned);

  const primaryTab =
    state.tabs.find(
      (t) => t.id === (state.splitView.enabled ? state.splitView.primaryTabId : state.activeTabId)
    ) ?? null;
  const secondaryTab = state.splitView.enabled
    ? state.tabs.find((t) => t.id === state.splitView.secondaryTabId) ?? null
    : null;

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.activeTabId) return;
    window.rosera.navigate(state.activeTabId, urlInput || NEWTAB_URL);
    urlInputRef.current?.blur();
  };

  const handleHibernateInactive = () => {
    for (const tab of workspaceTabs) {
      if (tab.id !== state.activeTabId && tab.url !== NEWTAB_URL && !tab.isHibernated) {
        window.rosera.hibernateTab(tab.id);
      }
    }
  };

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    window.rosera.createWorkspace(newWsName.trim());
    setNewWsName('');
    setNewWsOpen(false);
  };

  const handleStartPicker = async () => {
    if (!activeTab) return;
    if (picking) {
      await window.rosera.stopPicker(activeTab.id);
      setPicking(false);
      return;
    }
    setPicking(true);
    const res = await window.rosera.startPicker(activeTab.id);
    setPicking(false);
    if (res.ok && !res.cancelled && res.json) {
      setPickedData({ selector: res.selector ?? 'element', json: res.json });
      setRightPanel('picker');
    }
  };

  const handleCapturePayloads = async () => {
    if (!activeTab || payloadsLoading) return;
    setRightPanel('payloads');
    setPayloadsLoading(true);
    const res = await window.rosera.capturePagePayloads(activeTab.id);
    setPayloadsLoading(false);
    setPayloadsResult(res);
  };

  return (
    <div className="rosera-app">
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}

      {/* Row 1: Window Bar + Horizontal Tab Strip */}
      <div className="tabbar">
        <div className="top-tabs">
          {workspaceTabs.map((tab) => (
            <div
              key={tab.id}
              className={`top-tab ${tab.id === state.activeTabId ? 'is-active' : ''}`}
              onClick={() => window.rosera.activateTab(tab.id)}
            >
              {tab.favicon ? (
                <img src={tab.favicon} alt="" className="tab-favicon" />
              ) : (
                <RoseraLogo size={13} className="top-tab-logo" />
              )}
              <span className="top-tab-title">{tab.title || 'New Tab'}</span>
              <button
                type="button"
                className="top-tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  window.rosera.closeTab(tab.id);
                }}
              >
                <CloseIcon size={11} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="top-tab-add"
            onClick={() => window.rosera.createTab()}
            title="New Tab (Ctrl+T)"
          >
            <PlusIcon size={14} />
          </button>
        </div>

        <div className="top-right-ctas">
          <button
            type="button"
            className={`top-tools-btn ${payloadsLoading ? 'is-picking' : rightPanel === 'payloads' ? 'is-active' : ''}`}
            onClick={handleCapturePayloads}
            title="Reload page & capture every payload, JSON, initiator, and network request"
          >
            {payloadsLoading ? 'Capturing...' : 'Payloads'}
          </button>
          <button
            type="button"
            className={`top-tools-btn ${picking ? 'is-picking' : ''}`}
            onClick={handleStartPicker}
            title="Click anywhere on the page to fetch JSON & explain"
          >
            {picking ? 'Click Page...' : 'Pick JSON'}
          </button>
          <button
            type="button"
            className={`top-tools-btn ${rightPanel === 'inspector' ? 'is-active' : ''}`}
            onClick={() =>
              setRightPanel((prev) => (prev === 'inspector' ? 'none' : 'inspector'))
            }
            title="Dev & Scraper Panel (Ctrl+Shift+I)"
          >
            Tools
          </button>
          <button
            type="button"
            className={`top-agent-cta ${rightPanel === 'agent' ? 'is-active' : ''}`}
            onClick={() => setRightPanel((prev) => (prev === 'agent' ? 'none' : 'agent'))}
            title="Rosera Agent (NVIDIA Nemotron)"
          >
            <RoseraLogo size={13} />
            <span>Rosera Agent</span>
          </button>

          <div className="win-dots">
            <button
              type="button"
              className="win-dot dot-min"
              onClick={() => window.rosera.windowControl('minimize')}
              title="Minimize"
            >
              <svg width="8" height="8" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2.5 6h7" />
              </svg>
            </button>
            <button
              type="button"
              className="win-dot dot-max"
              onClick={() => window.rosera.windowControl('maximize')}
              title="Maximize"
            >
              <svg width="8" height="8" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 7.5V9h1.5M9 4.5V3H7.5M3.2 8.8L8.8 3.2" />
              </svg>
            </button>
            <button
              type="button"
              className="win-dot dot-close"
              onClick={() => window.rosera.windowControl('close')}
              title="Close"
            >
              <svg width="8" height="8" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 3l6 6M9 3L3 9" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Clean Address & Action Bar */}
      <header className="navbar">
        <div className="navbar-left">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSidebarOpen((s) => !s)}
            title="Toggle Sidebar"
          >
            <SidebarIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!activeTab?.canGoBack}
            onClick={() => activeTab && window.rosera.goBack(activeTab.id)}
            title="Back"
          >
            <ArrowLeftIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!activeTab?.canGoForward}
            onClick={() => activeTab && window.rosera.goForward(activeTab.id)}
            title="Forward"
          >
            <ArrowRightIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              if (!activeTab) return;
              if (activeTab.isLoading) window.rosera.stop(activeTab.id);
              else window.rosera.reload(activeTab.id);
            }}
            title={activeTab?.isLoading ? 'Stop' : 'Reload'}
          >
            {activeTab?.isLoading ? <CloseIcon size={13} /> : <ReloadIcon size={14} />}
          </button>
        </div>

        <form className="omnibox" onSubmit={handleUrlSubmit}>
          <input
            ref={urlInputRef}
            type="text"
            className="omnibox-input"
            placeholder="Search or type a URL"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
          />
          {activeTab?.isLoading && <span className="omnibox-loading-dot" />}
        </form>

        <div className="navbar-right">
          {(liveEditStatus.pageEditMode || liveEditStatus.overrideCount > 0) && activeTab && (
            <div
              className="shield-pill is-on"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, paddingRight: 4 }}
              title="Rosera Live Edit & Persistence Status"
            >
              <button
                type="button"
                onClick={() =>
                  window.rosera.setLivePageEditMode(activeTab.id, !liveEditStatus.pageEditMode)
                }
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'inherit',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
                title="Toggle Direct Page Edit Mode"
              >
                {liveEditStatus.pageEditMode ? 'Editing ON' : 'Modified'} · {liveEditStatus.overrideCount} · Persisted
              </button>
              {liveEditStatus.overrideCount > 0 && (
                <button
                  type="button"
                  onClick={() => window.rosera.resetPageOverrides(activeTab.id)}
                  style={{
                    background: 'rgba(255,46,147,0.16)',
                    border: 'none',
                    borderRadius: 999,
                    color: 'var(--pink-600)',
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '2px 7px',
                    cursor: 'pointer',
                  }}
                  title="Reset active modifications on current page"
                >
                  Reset
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            className={`shield-pill ${state.privacy.shieldEnabled ? 'is-on' : ''}`}
            onClick={() => window.rosera.toggleShield()}
            title="Toggle Tracker Shield"
          >
            <ShieldIcon size={13} />
            <span>{activeTab?.blockedCount ?? 0}</span>
          </button>
          <button
            type="button"
            className={`icon-btn ${state.splitView.enabled ? 'is-active' : ''}`}
            onClick={() => window.rosera.toggleSplitView()}
            title="Split View (Ctrl+\)"
          >
            <SplitIcon size={14} />
          </button>
          <button
            type="button"
            className="palette-btn"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
          >
            Ctrl+K
          </button>
        </div>
      </header>

      <div className="workspace-body">
        {/* Interruptible Left Sidebar Shell */}
        <div className="sidebar-shell" data-open={sidebarOpen} aria-hidden={!sidebarOpen} inert={!sidebarOpen || undefined}>
          <aside className="sidebar">
            <div className="sidebar-brand">
              <RoseraLogo size={20} className="sidebar-logo" />
              <span className="sidebar-brand-name">Rosera</span>
            </div>

            <div className="ws-section">
              <div className="section-label">
                <span>Workspaces</span>
                <button
                  type="button"
                  className="icon-btn-sm"
                  onClick={() => setNewWsOpen(true)}
                  title="New Workspace"
                >
                  <PlusIcon size={12} />
                </button>
              </div>
              <div className="ws-pills">
                {state.workspaces.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    className={`ws-pill ${ws.id === state.activeWorkspaceId ? 'is-active' : ''}`}
                    onClick={() => window.rosera.switchWorkspace(ws.id)}
                  >
                    <span className="ws-dot" style={{ backgroundColor: ws.accent }} />
                    <span>{ws.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {pinnedTabs.length > 0 && (
              <div className="pinned-grid">
                {pinnedTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`pinned-tab ${tab.id === state.activeTabId ? 'is-active' : ''}`}
                    onClick={() => window.rosera.activateTab(tab.id)}
                    title={tab.title}
                  >
                    {tab.favicon ? (
                      <img src={tab.favicon} alt="" className="tab-favicon" />
                    ) : (
                      <RoseraLogo size={13} />
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="section-label">
              <span>Tabs ({workspaceTabs.length})</span>
              <button
                type="button"
                className="text-btn-sm"
                onClick={handleHibernateInactive}
                title="Hibernate inactive tabs"
              >
                Sleep
              </button>
            </div>

            <div className="tab-list">
              {regularTabs.map((tab) => {
                const isPrimary = state.splitView.enabled && state.splitView.primaryTabId === tab.id;
                const isSecondary =
                  state.splitView.enabled && state.splitView.secondaryTabId === tab.id;
                const isActive = tab.id === state.activeTabId;
                const ctn = state.containers?.find((c) => c.id === tab.containerId);

                return (
                  <div
                    key={tab.id}
                    className={`tab-item ${isActive ? 'is-active' : ''} ${
                      tab.isHibernated ? 'is-hibernated' : ''
                    }`}
                    onClick={() => window.rosera.activateTab(tab.id)}
                    title={ctn ? `Container: ${ctn.name}` : undefined}
                  >
                    {ctn && !ctn.isDefault && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 999,
                          background: ctn.color,
                          flexShrink: 0,
                        }}
                      />
                    )}
                    {tab.favicon ? (
                      <img src={tab.favicon} alt="" className="tab-favicon" />
                    ) : (
                      <RoseraLogo size={13} className="tab-fallback-logo" />
                    )}
                    <span className="tab-title">
                      {tab.title || 'New Tab'}
                      {(isPrimary || isSecondary) && (
                        <span className="tab-pane-badge">{isPrimary ? 'L' : 'R'}</span>
                      )}
                    </span>
                    <div className="tab-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="tab-action-btn"
                        onClick={() => window.rosera.togglePinTab(tab.id)}
                        title="Pin"
                      >
                        Pin
                      </button>
                      <button
                        type="button"
                        className="tab-action-btn"
                        onClick={() => window.rosera.closeTab(tab.id)}
                        title="Close"
                      >
                        <CloseIcon size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="new-tab-btn"
              onClick={() => window.rosera.createTab()}
            >
              <PlusIcon size={13} />
              <span>New Tab</span>
            </button>
          </aside>
        </div>

        {/* Viewport Container(s) */}
        <main className="viewport-area">
          <div
            className="find-bar"
            data-open={Boolean(findOpen && activeTab)}
            aria-hidden={!findOpen}
            inert={!findOpen || undefined}
          >
            <input
              ref={findInputRef}
              type="text"
              className="find-input"
              placeholder="Find in page..."
              value={findQuery}
              onChange={(e) => {
                const val = e.target.value;
                setFindQuery(val);
                if (!activeTab) return;
                if (val) window.rosera.findInPage(activeTab.id, val, true);
                else window.rosera.stopFindInPage(activeTab.id);
              }}
              onKeyDown={(e) => {
                if (!activeTab) return;
                if (e.key === 'Enter') {
                  window.rosera.findInPage(activeTab.id, findQuery, !e.shiftKey);
                } else if (e.key === 'Escape') {
                  setFindOpen(false);
                  window.rosera.stopFindInPage(activeTab.id);
                }
              }}
            />
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => {
                setFindOpen(false);
                if (activeTab) window.rosera.stopFindInPage(activeTab.id);
              }}
            >
              <CloseIcon size={12} />
            </button>
          </div>

          <div
            ref={primaryPaneRef}
            className={`viewport-pane ${
              state.splitView.enabled && state.splitView.focusedPane === 'primary'
                ? 'is-focused'
                : ''
            }`}
            onMouseDown={() => state.splitView.enabled && window.rosera.focusPane('primary')}
          >
            {primaryTab?.url === NEWTAB_URL && (
              <NewTabPage
                workspaceName={activeWorkspace.name}
                blockedCount={state.privacy.totalBlocked}
                stealthEnabled={state.privacy.stealthEnabled}
                onNavigate={(url) => window.rosera.navigate(primaryTab.id, url)}
                onOpenPalette={() => setPaletteOpen(true)}
                onToggleSplit={() => window.rosera.toggleSplitView()}
                onOpenInspector={() => setRightPanel('inspector')}
              />
            )}
            {primaryTab?.url.startsWith('rosera://search') && (
              <SearchPage
                query={new URL(primaryTab.url).searchParams.get('q') ?? ''}
                onNavigate={(url) => window.rosera.navigate(primaryTab.id, url)}
                onSearch={(q) => window.rosera.navigate(primaryTab.id, q)}
              />
            )}
          </div>

          {state.splitView.enabled && (
            <div
              ref={secondaryPaneRef}
              className={`viewport-pane ${
                state.splitView.focusedPane === 'secondary' ? 'is-focused' : ''
              }`}
              onMouseDown={() => window.rosera.focusPane('secondary')}
            >
              {secondaryTab?.url === NEWTAB_URL && (
                <NewTabPage
                  workspaceName={activeWorkspace.name}
                  blockedCount={state.privacy.totalBlocked}
                  stealthEnabled={state.privacy.stealthEnabled}
                  onNavigate={(url) => window.rosera.navigate(secondaryTab.id, url)}
                  onOpenPalette={() => setPaletteOpen(true)}
                  onToggleSplit={() => window.rosera.toggleSplitView()}
                  onOpenInspector={() => setRightPanel('inspector')}
                />
              )}
              {secondaryTab?.url.startsWith('rosera://search') && (
                <SearchPage
                  query={new URL(secondaryTab.url).searchParams.get('q') ?? ''}
                  onNavigate={(url) => window.rosera.navigate(secondaryTab.id, url)}
                  onSearch={(q) => window.rosera.navigate(secondaryTab.id, q)}
                />
              )}
            </div>
          )}
        </main>

        {/* Interruptible Right Panel Shell */}
        <div
          className="right-panel-shell"
          data-open={rightPanel !== 'none'}
          aria-hidden={rightPanel === 'none'}
          inert={rightPanel === 'none' || undefined}
        >
          {lastRightPanel === 'inspector' && (
            <InspectorPanel
              state={state}
              activeTab={activeTab}
              onClose={() => setRightPanel('none')}
              onOpenRealtime={() => setRealtimeOpen(true)}
              onOpenStorage={() => setStorageOpen(true)}
              onOpenWorkflow={() => setWorkflowOpen(true)}
              onOpenExtraction={() => setExtractionOpen(true)}
              onOpenContainers={() => setContainerOpen(true)}
              onOpenDataWorkspace={() => setDataOpen(true)}
              onOpenVisualBuilder={() => setBuilderOpen(true)}
              onOpenReplay={(r) => {
                setReplayInitialReq(r ?? null);
                setReplayOpen(true);
              }}
            />
          )}

          {lastRightPanel === 'agent' && (
            <AgentPanel
              activeTab={activeTab}
              pendingPrompt={agentPendingPrompt}
              onClose={() => setRightPanel('none')}
            />
          )}

          {lastRightPanel === 'picker' && pickedData && (
            <JsonPickerPanel
              tabId={activeTab?.id ?? null}
              selector={pickedData.selector}
              json={pickedData.json}
              onClose={() => setRightPanel('none')}
              onRepick={handleStartPicker}
              onOpenExtraction={() => setExtractionOpen(true)}
              onAskAgent={(promptText) => {
                setAgentPendingPrompt({ id: Date.now(), text: promptText });
                setRightPanel('agent');
              }}
            />
          )}

          {lastRightPanel === 'payloads' && (
            <PayloadsPanel
              tabId={activeTab?.id ?? null}
              result={payloadsResult}
              loading={payloadsLoading}
              onClose={() => setRightPanel('none')}
              onRecapture={handleCapturePayloads}
              onOpenReplay={(r) => {
                setReplayInitialReq(r);
                setReplayOpen(true);
              }}
              onAskAgent={(promptText) => {
                setAgentPendingPrompt({ id: Date.now(), text: promptText });
                setRightPanel('agent');
              }}
            />
          )}
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        state={state}
        onClose={() => setPaletteOpen(false)}
        onSelectTab={(tabId) => window.rosera.activateTab(tabId)}
        onSwitchWorkspace={(wsId) => window.rosera.switchWorkspace(wsId)}
        onCreateTab={() => window.rosera.createTab()}
        onToggleSplit={() => window.rosera.toggleSplitView()}
        onHibernateInactive={handleHibernateInactive}
        onOpenReplay={() => setReplayOpen(true)}
        onOpenRealtime={() => setRealtimeOpen(true)}
        onOpenStorage={() => setStorageOpen(true)}
        onOpenWorkflow={() => setWorkflowOpen(true)}
        onOpenExtraction={() => setExtractionOpen(true)}
        onOpenContainers={() => setContainerOpen(true)}
        onOpenDataWorkspace={() => setDataOpen(true)}
        onOpenVisualBuilder={() => setBuilderOpen(true)}
      />

      <ReplayStudio
        open={replayOpen}
        initialRequest={replayInitialReq}
        onClose={() => setReplayOpen(false)}
      />

      <RealtimeInspector
        open={realtimeOpen}
        activeTabId={activeTab?.id ?? null}
        onClose={() => setRealtimeOpen(false)}
      />

      <StorageExplorer
        open={storageOpen}
        tabs={state.tabs}
        activeTabId={activeTab?.id ?? null}
        onClose={() => setStorageOpen(false)}
        onOpenReplay={(r) => {
          setReplayInitialReq(r);
          setReplayOpen(true);
        }}
      />

      <WorkflowStudio
        open={workflowOpen}
        activeTabId={activeTab?.id ?? null}
        recorder={recorder}
        onClose={() => setWorkflowOpen(false)}
        onAskAgent={(promptText) => {
          setAgentPendingPrompt({ id: Date.now(), text: promptText });
          setRightPanel('agent');
        }}
      />

      <ExtractionStudio
        open={extractionOpen}
        activeTabId={activeTab?.id ?? null}
        activeUrl={activeTab?.url || ''}
        onClose={() => setExtractionOpen(false)}
        onAskAgent={(promptText) => {
          setAgentPendingPrompt({ id: Date.now(), text: promptText });
          setRightPanel('agent');
        }}
      />

      <ContainerManager
        open={containerOpen}
        state={state}
        onClose={() => setContainerOpen(false)}
        onAskAgent={(promptText) => {
          setAgentPendingPrompt({ id: Date.now(), text: promptText });
          setRightPanel('agent');
        }}
      />

      <DataWorkspace
        open={dataOpen}
        onClose={() => setDataOpen(false)}
        onAskAgent={(promptText) => {
          setAgentPendingPrompt({ id: Date.now(), text: promptText });
          setRightPanel('agent');
        }}
      />

      <VisualAutomationBuilder
        open={builderOpen}
        activeTabId={activeTab?.id ?? null}
        onClose={() => setBuilderOpen(false)}
      />

      {recorder.status !== 'idle' && !workflowOpen && (
        <div className="rosera-rec-bar">
          <span className="net-method">
            {recorder.status === 'recording' ? '● REC' : '❚❚ PAUSED'} ({recorder.actionCount})
          </span>
          <button
            type="button"
            className="btn-mini"
            onClick={() =>
              recorder.status === 'recording'
                ? window.rosera.pauseRecording()
                : window.rosera.resumeRecording()
            }
          >
            {recorder.status === 'recording' ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            className="btn-pink-sm"
            onClick={async () => {
              await window.rosera.stopRecording();
              setWorkflowOpen(true);
            }}
          >
            Stop &amp; Edit
          </button>
        </div>
      )}

      <div
        className="modal-backdrop"
        data-open={newWsOpen}
        aria-hidden={!newWsOpen}
        inert={!newWsOpen || undefined}
        onClick={() => setNewWsOpen(false)}
      >
        <form
          className="ws-modal"
          onClick={(e) => e.stopPropagation()}
          onSubmit={handleCreateWorkspace}
        >
          <h3>Create Workspace</h3>
          <input
            type="text"
            className="ws-modal-input"
            placeholder="e.g. Work, Research, Dev"
            value={newWsName}
            onChange={(e) => setNewWsName(e.target.value)}
            autoFocus={newWsOpen}
          />
          <div className="ws-modal-actions">
            <button type="button" className="btn-light-sm" onClick={() => setNewWsOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-pink-sm">
              Create
            </button>
          </div>
        </form>
      </div>

      <div className="rosera-version-badge" aria-label="Rosera Version">
        v{__APP_VERSION__}
      </div>
    </div>
  );
};
