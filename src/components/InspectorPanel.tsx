import React, { useEffect, useState } from 'react';
import { CloseIcon } from './Icons';
import type { BrowserState, ConsoleEntry, NetworkEntry, ReplayRequest, TabInfo } from '../types';
import { networkEntryToReplayRequest } from '../utils/replay-utils';

interface InspectorPanelProps {
  state: BrowserState;
  activeTab: TabInfo | null;
  onClose: () => void;
  onOpenReplay: (req?: ReplayRequest) => void;
  onOpenRealtime: () => void;
  onOpenStorage: () => void;
  onOpenWorkflow: () => void;
  onOpenExtraction: () => void;
  onOpenContainers: () => void;
  onOpenDataWorkspace: () => void;
  onOpenVisualBuilder: () => void;
}

type PanelTab = 'scraper' | 'network' | 'console' | 'inject' | 'shield';
type NetFilter = 'all' | 'xhr' | 'js' | 'doc' | 'blocked';
type NetDetailTab = 'preview' | 'payload' | 'headers';

function tryFormatJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function buildCurlCommand(entry: NetworkEntry): string {
  const parts = [`curl -X ${entry.method} "${entry.url}"`];
  if (entry.requestHeaders) {
    for (const [k, v] of Object.entries(entry.requestHeaders)) {
      parts.push(`  -H "${k}: ${String(v).replace(/"/g, '\\"')}"`);
    }
  }
  if (entry.postData) {
    parts.push(`  --data-raw '${entry.postData.replace(/'/g, "'\\''")}'`);
  }
  return parts.join(' \\\n');
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  state,
  activeTab,
  onClose,
  onOpenReplay,
  onOpenRealtime,
  onOpenStorage,
  onOpenWorkflow,
  onOpenExtraction,
  onOpenContainers,
  onOpenDataWorkspace,
  onOpenVisualBuilder,
}) => {
  const [tab, setTab] = useState<PanelTab>('network');
  const [networkEntries, setNetworkEntries] = useState<NetworkEntry[]>([]);
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [networkFilter, setNetworkFilter] = useState<NetFilter>('all');
  const [selectedEntry, setSelectedEntry] = useState<NetworkEntry | null>(null);
  const [detailTab, setDetailTab] = useState<NetDetailTab>('preview');
  const [responseBody, setResponseBody] = useState('');
  const [loadingBody, setLoadingBody] = useState(false);

  const [selector, setSelector] = useState('a');
  const [scrapeOutput, setScrapeOutput] = useState('');
  const [scrapeMeta, setScrapeMeta] = useState('');

  const [jsCode, setJsCode] = useState('document.title');
  const [cssCode, setCssCode] = useState('/* Custom page CSS */\nbody { }');
  const [injectOutput, setInjectOutput] = useState('');

  const [proxyInput, setProxyInput] = useState(state.privacy.proxyUrl);
  const [statusMsg, setStatusMsg] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  const [batchRunning, setBatchRunning] = useState(false);

  const [mockOpen, setMockOpen] = useState(false);
  const [mockEnabled, setMockEnabled] = useState(false);
  const [mockPattern, setMockPattern] = useState('*api*');
  const [mockBody, setMockBody] = useState('{"mocked": true, "source": "Rosera"}');

  const refreshNetwork = async () => {
    const entries = await window.rosera.getNetworkLog(activeTab?.id);
    setNetworkEntries(entries);
  };

  const refreshConsole = async () => {
    const entries = await window.rosera.getConsoleLog(activeTab?.id);
    setConsoleEntries(entries);
  };

  useEffect(() => {
    if (tab !== 'network' && tab !== 'shield' && tab !== 'console') return;
    if (tab === 'console') refreshConsole();
    else refreshNetwork();
    const timer = window.setInterval(() => {
      if (tab === 'console') refreshConsole();
      else refreshNetwork();
    }, 1200);
    return () => window.clearInterval(timer);
  }, [tab, activeTab?.id]);

  const openEntryDetail = async (entry: NetworkEntry) => {
    setSelectedEntry(entry);
    setDetailTab(entry.postData ? 'payload' : 'preview');
    setResponseBody('');
    if (!activeTab || !entry.requestId || entry.blocked) return;
    setLoadingBody(true);
    const res = await window.rosera.getResponseBody(activeTab.id, entry.requestId);
    setLoadingBody(false);
    if (!res.ok) {
      setResponseBody(res.error || 'No response body cached.');
    } else if (res.base64Encoded) {
      setResponseBody(`[Binary / Base64 ${res.body.length} chars]`);
    } else {
      setResponseBody(tryFormatJson(res.body));
    }
  };

  const runScrape = async (mode: 'markdown' | 'links' | 'text' | 'selector') => {
    if (!activeTab) return;
    const res = await window.rosera.runScraper(activeTab.id, mode, selector);
    if (!res.ok) {
      setScrapeMeta(res.error ?? 'Failed');
      setScrapeOutput('');
    } else {
      setScrapeMeta(
        res.count !== undefined ? `${res.count} matches` : `${res.data.length} chars`
      );
      setScrapeOutput(res.data);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setStatusMsg(`Copied ${label}`);
    window.setTimeout(() => setStatusMsg(''), 1800);
  };

  const filteredNetwork = networkEntries.filter((n) => {
    if (networkFilter === 'blocked') return n.blocked;
    if (networkFilter === 'xhr') return n.resourceType === 'xhr' || n.resourceType === 'fetch';
    if (networkFilter === 'js') return n.resourceType === 'script';
    if (networkFilter === 'doc') return n.resourceType === 'document' || n.resourceType === 'mainframe';
    return true;
  });

  return (
    <aside className="inspector-panel">
      <div className="inspector-header">
        <div className="inspector-tabs">
          {(['network', 'console', 'scraper', 'inject', 'shield'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={`insp-tab ${tab === t ? 'is-active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'network'
                ? 'API'
                : t === 'console'
                  ? 'Console'
                  : t === 'scraper'
                    ? 'Scraper'
                    : t === 'inject'
                      ? 'Inject'
                      : 'Stealth'}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenVisualBuilder}
          title="Open Visual Automation Builder"
        >
          Builder
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenDataWorkspace}
          title="Open Local Data Workspace & Analytics"
        >
          Data
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenContainers}
          title="Open Multi-Session Container Manager"
        >
          Containers
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenExtraction}
          title="Open Visual Data Extraction Studio"
        >
          Extract
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenWorkflow}
          title="Open Action Recorder & Workflows"
        >
          Recorder
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenStorage}
          title="Open Storage Explorer"
        >
          Storage
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={onOpenRealtime}
          title="Open WebSocket & SSE Inspector"
        >
          WS / SSE
        </button>
        <button
          type="button"
          className="btn-mini"
          onClick={() => onOpenReplay()}
          title="Open API Replay Studio"
        >
          Replay Studio
        </button>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Close Panel">
          <CloseIcon size={13} />
        </button>
      </div>

      {statusMsg && <div className="inspector-toast">{statusMsg}</div>}

      {tab === 'network' && (
        <div className="inspector-body">
          <div className="insp-btn-row">
            {(
              [
                ['all', 'ALL'],
                ['xhr', 'FETCH/XHR'],
                ['js', 'JS'],
                ['doc', 'DOC'],
                ['blocked', 'BLOCKED'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={networkFilter === key ? 'btn-pink-sm' : 'btn-light-sm'}
                onClick={() => setNetworkFilter(key)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={mockEnabled ? 'btn-pink-sm' : 'btn-light-sm'}
              onClick={() => setMockOpen((v) => !v)}
            >
              {mockEnabled ? 'Mock ON' : 'Mock'}
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={async () => {
                await window.rosera.clearNetworkLog();
                setNetworkEntries([]);
                setSelectedEntry(null);
              }}
            >
              Clear
            </button>
          </div>

          {mockOpen && (
            <div className="shield-card">
              <div className="shield-title">Live API Mock (CDP Fetch.enable)</div>
              <input
                type="text"
                className="insp-input"
                placeholder="URL pattern (e.g. *api/user*)"
                value={mockPattern}
                onChange={(e) => setMockPattern(e.target.value)}
              />
              <textarea
                className="insp-textarea"
                rows={3}
                value={mockBody}
                onChange={(e) => setMockBody(e.target.value)}
              />
              <div className="insp-btn-row">
                <button
                  type="button"
                  className={mockEnabled ? 'btn-light-sm' : 'btn-pink-sm'}
                  onClick={async () => {
                    if (!activeTab) return;
                    const next = !mockEnabled;
                    const res = await window.rosera.setMockRule(activeTab.id, {
                      enabled: next,
                      urlPattern: mockPattern,
                      statusCode: 200,
                      body: mockBody,
                    });
                    if (res.ok) {
                      setMockEnabled(next);
                      setStatusMsg(next ? 'API Mock enabled' : 'API Mock disabled');
                      window.setTimeout(() => setStatusMsg(''), 1800);
                    }
                  }}
                >
                  {mockEnabled ? 'Disable Mock' : 'Enable Mock'}
                </button>
              </div>
            </div>
          )}

          <div className="net-list">
            {filteredNetwork.length === 0 ? (
              <div className="insp-empty">No requests captured for this filter yet.</div>
            ) : (
              filteredNetwork.map((entry) => (
                <div
                  key={entry.id}
                  className={`net-row ${entry.blocked ? 'is-blocked' : ''} ${
                    selectedEntry?.id === entry.id ? 'is-selected' : ''
                  }`}
                  onClick={() => openEntryDetail(entry)}
                >
                  <div className="net-row-top">
                    <span className="net-method">{entry.method}</span>
                    <span className="net-status">
                      {entry.blocked ? 'BLOCKED' : entry.statusCode ?? '...'}
                    </span>
                    <span className="net-type">{entry.resourceType}</span>
                    {entry.postData && <span className="net-payload-tag">PAYLOAD</span>}
                  </div>
                  <div className="net-url" title={entry.url}>
                    {entry.url}
                  </div>
                </div>
              ))
            )}
          </div>

          {selectedEntry && (
            <div className="net-detail">
              <div className="net-detail-header">
                <div className="net-detail-tabs">
                  {(['preview', 'payload', 'headers'] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      className={`insp-tab ${detailTab === dt ? 'is-active' : ''}`}
                      onClick={() => setDetailTab(dt)}
                    >
                      {dt === 'preview' ? 'Preview' : dt === 'payload' ? 'Payload' : 'Headers'}
                    </button>
                  ))}
                </div>
                <div className="insp-btn-row">
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={() =>
                      onOpenReplay(networkEntryToReplayRequest(selectedEntry, responseBody))
                    }
                  >
                    Open in Replay Studio
                  </button>
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={() => copyText(buildCurlCommand(selectedEntry), 'cURL')}
                  >
                    Copy cURL
                  </button>
                </div>
              </div>

              {detailTab === 'preview' && (
                <pre className="net-detail-pre">
                  {loadingBody
                    ? 'Loading response body...'
                    : responseBody || 'No response body available.'}
                </pre>
              )}

              {detailTab === 'payload' && (
                <pre className="net-detail-pre">
                  {selectedEntry.postData
                    ? tryFormatJson(selectedEntry.postData)
                    : 'No request payload (GET / empty body).'}
                </pre>
              )}

              {detailTab === 'headers' && (
                <pre className="net-detail-pre">
                  {JSON.stringify(
                    {
                      requestHeaders: selectedEntry.requestHeaders ?? {},
                      responseHeaders: selectedEntry.responseHeaders ?? {},
                    },
                    null,
                    2
                  )}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'console' && (
        <div className="inspector-body">
          <div className="insp-btn-row">
            <button type="button" className="btn-light-sm" onClick={refreshConsole}>
              Refresh
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={async () => {
                await window.rosera.clearConsoleLog();
                setConsoleEntries([]);
              }}
            >
              Clear
            </button>
          </div>
          <div className="net-list">
            {consoleEntries.length === 0 ? (
              <div className="insp-empty">No console logs or errors captured yet.</div>
            ) : (
              consoleEntries.map((c) => (
                <div key={c.id} className={`net-row ${c.level === 'error' ? 'is-blocked' : ''}`}>
                  <div className="net-row-top">
                    <span className="net-method">{c.level.toUpperCase()}</span>
                  </div>
                  <div className="net-url" style={{ whiteSpace: 'pre-wrap' }}>
                    {c.text}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'scraper' && (
        <div className="inspector-body">
          <div className="insp-btn-row">
            <button type="button" className="btn-pink-sm" onClick={() => runScrape('markdown')}>
              Markdown
            </button>
            <button
              type="button"
              className="btn-pink-sm"
              onClick={async () => {
                if (!activeTab) return;
                setScrapeMeta('Running Python Deep Extractor...');
                const res = await window.rosera.runPythonExtractor(activeTab.id);
                if (!res.ok) {
                  setScrapeMeta(res.error ?? 'Python extract failed');
                  setScrapeOutput('');
                } else {
                  setScrapeMeta(`Python JSON (${res.data.length} chars)`);
                  setScrapeOutput(res.data);
                }
              }}
            >
              Python Deep
            </button>
            <button type="button" className="btn-light-sm" onClick={() => runScrape('links')}>
              Links
            </button>
            <button type="button" className="btn-light-sm" onClick={() => runScrape('text')}>
              Text
            </button>
          </div>

          <div className="insp-btn-row">
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => {
                const url = activeTab?.url || 'https://example.com';
                const sel = selector || 'a';
                const py = `import requests, json\nfrom bs4 import BeautifulSoup\n\nurl = ${JSON.stringify(url)}\nsoup = BeautifulSoup(requests.get(url, headers={"User-Agent": "Mozilla/5.0"}).text, "html.parser")\nitems = [{"text": el.get_text(strip=True), "href": el.get("href")} for el in soup.select(${JSON.stringify(sel)})]\nprint(json.dumps(items, indent=2))`;
                copyText(py, 'Python script');
              }}
            >
              Copy Python Script
            </button>
            <button
              type="button"
              className="btn-light-sm"
              onClick={() => {
                const url = activeTab?.url || 'https://example.com';
                const sel = selector || 'a';
                const rs = `use scraper::{Html, Selector};\n\nfn main() -> Result<(), Box<dyn std::error::Error>> {\n    let html = reqwest::blocking::get(${JSON.stringify(url)})?.text()?;\n    let doc = Html::parse_document(&html);\n    let sel = Selector::parse(${JSON.stringify(sel)}).unwrap();\n    for el in doc.select(&sel) {\n        println!("{}", el.text().collect::<Vec<_>>().join(" ").trim());\n    }\n    Ok(())\n}`;
                copyText(rs, 'Rust script');
              }}
            >
              Copy Rust Script
            </button>
          </div>

          <div className="insp-selector-row">
            <input
              type="text"
              className="insp-input"
              placeholder="CSS selector (e.g. h1, .price)"
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runScrape('selector')}
            />
            <button type="button" className="btn-pink-sm" onClick={() => runScrape('selector')}>
              Run
            </button>
          </div>

          <div className="insp-output-bar">
            <span>{scrapeMeta || 'Ready to extract'}</span>
            {scrapeOutput && (
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => copyText(scrapeOutput, 'output')}
              >
                Copy
              </button>
            )}
          </div>

          <pre className="insp-output-pre">
            {scrapeOutput || 'Run an extractor above to inspect page data.'}
          </pre>

          <div className="shield-card">
            <div className="shield-title">Parallel Batch Scrape (4 workers)</div>
            <textarea
              className="insp-textarea"
              rows={3}
              placeholder="Paste URLs (one per line)..."
              value={batchUrls}
              onChange={(e) => setBatchUrls(e.target.value)}
            />
            <button
              type="button"
              className="btn-pink-sm"
              disabled={batchRunning}
              onClick={async () => {
                const urls = batchUrls.split(/\r?\n/).filter((u) => u.trim());
                if (!urls.length) return;
                setBatchRunning(true);
                setScrapeMeta(`Batch scraping ${urls.length} URLs...`);
                const res = await window.rosera.runBatchScrape(urls, selector);
                setBatchRunning(false);
                setScrapeMeta(`Scraped ${res.filter((r) => r.ok).length}/${res.length} URLs`);
                setScrapeOutput(JSON.stringify(res, null, 2));
              }}
            >
              {batchRunning ? 'Scraping...' : 'Run Batch Scrape'}
            </button>
          </div>
        </div>
      )}

      {tab === 'inject' && (
        <div className="inspector-body">
          <label className="insp-label">JavaScript (runs in active tab)</label>
          <textarea
            className="insp-textarea"
            rows={5}
            value={jsCode}
            onChange={(e) => setJsCode(e.target.value)}
          />
          <button
            type="button"
            className="btn-pink-sm"
            onClick={async () => {
              if (!activeTab) return;
              const res = await window.rosera.runScript(activeTab.id, jsCode);
              setInjectOutput(res.ok ? res.data : res.error ?? 'Error');
            }}
          >
            Execute JS
          </button>

          <label className="insp-label">Custom CSS</label>
          <textarea
            className="insp-textarea"
            rows={4}
            value={cssCode}
            onChange={(e) => setCssCode(e.target.value)}
          />
          <button
            type="button"
            className="btn-light-sm"
            onClick={async () => {
              if (!activeTab) return;
              const res = await window.rosera.insertCSS(activeTab.id, cssCode);
              setInjectOutput(res.ok ? res.data : res.error ?? 'Error');
            }}
          >
            Inject CSS
          </button>

          {injectOutput && <pre className="insp-output-pre">{injectOutput}</pre>}
        </div>
      )}

      {tab === 'shield' && (
        <div className="inspector-body">
          <div className="shield-card">
            <div className="shield-card-row">
              <div>
                <div className="shield-title">Tracker &amp; Ad Shield</div>
                <div className="shield-sub">
                  {state.privacy.blocklistCount.toLocaleString()} Obscura domains active
                </div>
              </div>
              <button
                type="button"
                className={state.privacy.shieldEnabled ? 'btn-pink-sm' : 'btn-light-sm'}
                onClick={() => window.rosera.toggleShield()}
              >
                {state.privacy.shieldEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="shield-stats">
              <span>Tab blocked: {activeTab?.blockedCount ?? 0}</span>
              <span>Total: {state.privacy.totalBlocked}</span>
            </div>
          </div>

          <div className="shield-card">
            <div className="shield-card-row">
              <div>
                <div className="shield-title">Stealth &amp; Anti-DevTools-Detect</div>
                <div className="shield-sub">
                  Hides webdriver, debugger pauses, outerWidth &amp; canvas
                </div>
              </div>
              <button
                type="button"
                className={state.privacy.stealthEnabled ? 'btn-pink-sm' : 'btn-light-sm'}
                onClick={() => window.rosera.toggleStealth()}
              >
                {state.privacy.stealthEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="shield-card">
            <div className="shield-card-row">
              <div>
                <div className="shield-title">Unrestricted Mode</div>
                <div className="shield-sub">
                  Strips X-Frame-Options, CSP &amp; opens CORS
                </div>
              </div>
              <button
                type="button"
                className={state.privacy.unrestrictedMode ? 'btn-pink-sm' : 'btn-light-sm'}
                onClick={() => window.rosera.toggleUnrestricted()}
              >
                {state.privacy.unrestrictedMode ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="shield-card">
            <div className="shield-title">Session Proxy</div>
            <div className="insp-selector-row">
              <input
                type="text"
                className="insp-input"
                placeholder="socks5://127.0.0.1:1080"
                value={proxyInput}
                onChange={(e) => setProxyInput(e.target.value)}
              />
              <button
                type="button"
                className="btn-pink-sm"
                onClick={async () => {
                  await window.rosera.setProxy(proxyInput);
                  setStatusMsg(proxyInput.trim() ? 'Proxy applied' : 'Direct connection');
                  window.setTimeout(() => setStatusMsg(''), 1800);
                }}
              >
                Set
              </button>
            </div>
          </div>

          <div className="shield-card">
            <div className="shield-title">AI Agent Endpoints (MCP &amp; CDP)</div>
            <div className="shield-sub">
              Connect Cursor, Claude Desktop, Playwright, or Puppeteer to Rosera:
            </div>
            <div className="insp-btn-row">
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => copyText('http://127.0.0.1:8765/mcp', 'MCP URL')}
              >
                Copy MCP (:8765/mcp)
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => copyText('http://127.0.0.1:9222', 'CDP URL')}
              >
                Copy CDP (:9222)
              </button>
            </div>
          </div>

          <div className="shield-card">
            <div className="shield-title">Capture &amp; DevTools</div>
            <div className="insp-btn-row">
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => activeTab && window.rosera.captureScreenshot(activeTab.id)}
              >
                Screenshot
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => activeTab && window.rosera.exportPDF(activeTab.id)}
              >
                Export PDF
              </button>
              <button
                type="button"
                className="btn-light-sm"
                onClick={() => activeTab && window.rosera.openDevTools(activeTab.id)}
              >
                DevTools (F12)
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
