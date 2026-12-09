import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon } from './Icons';
import type { BrowserState } from '../types';

interface CommandPaletteProps {
  open: boolean;
  state: BrowserState;
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onCreateTab: () => void;
  onToggleSplit: () => void;
  onHibernateInactive: () => void;
  onOpenReplay: () => void;
  onOpenRealtime: () => void;
  onOpenStorage: () => void;
  onOpenWorkflow: () => void;
  onOpenExtraction: () => void;
  onOpenContainers: () => void;
  onOpenDataWorkspace: () => void;
  onOpenVisualBuilder: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  sublabel: string;
  badge: string;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  state,
  onClose,
  onSelectTab,
  onSwitchWorkspace,
  onCreateTab,
  onToggleSplit,
  onHibernateInactive,
  onOpenReplay,
  onOpenRealtime,
  onOpenStorage,
  onOpenWorkflow,
  onOpenExtraction,
  onOpenContainers,
  onOpenDataWorkspace,
  onOpenVisualBuilder,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-new-tab',
        label: 'New Tab',
        sublabel: 'Open a fresh Rosera tab (Ctrl+T)',
        badge: 'Action',
        run: () => {
          onCreateTab();
          onClose();
        },
      },
      {
        id: 'act-split',
        label: state.splitView.enabled ? 'Exit Split View' : 'Toggle Split View',
        sublabel: 'Side-by-side dual pane browsing (Ctrl+\\)',
        badge: 'Action',
        run: () => {
          onToggleSplit();
          onClose();
        },
      },
      {
        id: 'act-visual-builder',
        label: 'Open Visual Automation Builder',
        sublabel: 'Infinite node canvas connecting browser, API, extraction, data, containers & AI',
        badge: 'Nodes',
        run: () => {
          onOpenVisualBuilder();
          onClose();
        },
      },
      {
        id: 'act-data-ws',
        label: 'Open Local Data Workspace & Analytics',
        sublabel: 'SQLite/DuckDB SQL editor, visual query builder, profiling, charts & pipelines',
        badge: 'Data',
        run: () => {
          onOpenDataWorkspace();
          onClose();
        },
      },
      {
        id: 'act-containers',
        label: 'Open Multi-Session Container Manager',
        sublabel: 'Isolated browser profiles, multi-account tabs, proxies, worker pool & comparison',
        badge: 'Env',
        run: () => {
          onOpenContainers();
          onClose();
        },
      },
      {
        id: 'act-extraction',
        label: 'Open Visual Data Extraction Studio',
        sublabel: 'Point-and-click visual selector, tables, pagination, batch jobs & dataset exports',
        badge: 'Extract',
        run: () => {
          onOpenExtraction();
          onClose();
        },
      },
      {
        id: 'act-workflow',
        label: 'Open Action Recorder & Workflows',
        sublabel: 'Record, edit, debug, and replay multi-tab browser workflows',
        badge: 'Flow',
        run: () => {
          onOpenWorkflow();
          onClose();
        },
      },
      {
        id: 'act-storage',
        label: 'Open Storage Explorer',
        sublabel: 'Cookies, Local/Session Storage, IndexedDB, Cache, Service Workers & Snapshots',
        badge: 'State',
        run: () => {
          onOpenStorage();
          onClose();
        },
      },
      {
        id: 'act-realtime',
        label: 'Open WebSocket & SSE Inspector',
        sublabel: 'Live WebSocket frames, SSE streams, Playground, and Analytics',
        badge: 'Live',
        run: () => {
          onOpenRealtime();
          onClose();
        },
      },
      {
        id: 'act-replay',
        label: 'Open API Replay Studio',
        sublabel: 'Inspect, edit, replay, diff, and test HTTP APIs',
        badge: 'Studio',
        run: () => {
          onOpenReplay();
          onClose();
        },
      },
      {
        id: 'act-hibernate',
        label: 'Hibernate Inactive Tabs',
        sublabel: 'Unload background tabs to free RAM',
        badge: 'Action',
        run: () => {
          onHibernateInactive();
          onClose();
        },
      },
    ];

    const wsItems: PaletteItem[] = state.workspaces.map((ws) => ({
      id: `ws-${ws.id}`,
      label: `Switch to ${ws.name}`,
      sublabel: 'Workspace',
      badge: 'Space',
      run: () => {
        onSwitchWorkspace(ws.id);
        onClose();
      },
    }));

    const tabItems: PaletteItem[] = state.tabs.map((tab) => {
      const ws = state.workspaces.find((w) => w.id === tab.workspaceId);
      return {
        id: `tab-${tab.id}`,
        label: tab.title || tab.url,
        sublabel: `${ws?.name ?? 'Tab'} · ${tab.url}`,
        badge: 'Tab',
        run: () => {
          onSelectTab(tab.id);
          onClose();
        },
      };
    });

    const all = [...actions, ...wsItems, ...tabItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.sublabel.toLowerCase().includes(q)
    );
  }, [state, query, onClose, onSelectTab, onSwitchWorkspace, onCreateTab, onToggleSplit, onHibernateInactive]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].run();
    }
  };

  return (
    <div
      className="modal-backdrop"
      data-open={open}
      aria-hidden={!open}
      inert={!open || undefined}
      onClick={onClose}
    >
      <div className="palette-modal" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="palette-input-row">
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            placeholder="Jump to tab, workspace, or command..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="palette-list">
          {items.length === 0 ? (
            <div className="palette-empty">No matching tabs or commands</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`palette-item ${idx === selectedIndex ? 'is-selected' : ''}`}
                onClick={item.run}
                onMouseEnter={() => setSelectedIndex(idx)}
              >
                <span className="palette-badge">{item.badge}</span>
                <span className="palette-item-text">
                  <span className="palette-item-label">{item.label}</span>
                  <span className="palette-item-sub">{item.sublabel}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
