import React, { useEffect, useState } from 'react';

const CAPABILITY_GROUPS = [
  {
    tag: '01 · STEALTH & SHELL',
    title: 'Zero-Guardrail Browser Shell & Obscura Privacy',
    summary:
      'Isolated WebContentsView tabs, Workspaces, Pinned Tabs, Split View, Tab Hibernation, Command Palette (Ctrl+K), and Rosera Search with AI Overview.',
    bullets: [
      '3,520+ tracker & ad domain blocker (pgl_domains.txt)',
      'Anti-DevTools-detection & fingerprint spoofing',
      'Unrestricted CORS / CSP toggle & HTTP/SOCKS5 proxy routing',
    ],
  },
  {
    tag: '02 · EXTRACTION',
    title: 'Visual Data Extraction Engine',
    summary:
      'Point-and-click DOM visual selector with repeating-container detection, table extraction, pagination, nested link-following, and batch URL workers.',
    bullets: [
      'Transforms, regex, currency parsing & deduplication',
      'Exports: JSON, JSONL, CSV, TSV, XLSX, SQLite, Markdown, HTML, XML',
      '8-target codegen: Playwright JS/TS/Py, Puppeteer, BS4, Requests, Scrapy, Rust',
    ],
  },
  {
    tag: '03 · AUTOMATION',
    title: 'Browser Action Recorder & Workflow Engine',
    summary:
      'Capture multi-tab DOM interactions with resilient fallback selectors and execute programmable workflows with step-by-step debugging.',
    bullets: [
      'IF / ELSE branching, FOR / WHILE loops, variables & sub-workflows',
      'DOM, URL, and network wait conditions + assertions',
      'Exports to Playwright JS/TS/Py, Puppeteer, Selenium Python & Rosera JSON',
    ],
  },
  {
    tag: '04 · API & REALTIME',
    title: 'API Replay Studio & WebSocket / SSE Inspector',
    summary:
      'Capture any Fetch/XHR request into a full HTTP editor, inspect live WebSocket frames & EventSource streams, and test in the built-in Playground.',
    bullets: [
      'Environments ({{var}}), assertions, side-by-side JSON diff & streaming AI chunks',
      'cURL / Postman / HAR import & 7-language HTTP codegen',
      'Live WS/SSE filtering, regex search, 2-message diff & throughput charts',
    ],
  },
  {
    tag: '05 · STATE',
    title: 'Universal Storage Explorer & Snapshots',
    summary:
      'Full control over Cookies, Local/Session Storage, IndexedDB CRUD, Cache Storage, Service Workers, live mutations, and Time-Machine Snapshots.',
    bullets: [
      'Automatic JSON, Base64, URL-encoded & timestamp decoding',
      'Sensitive credential masking before exports or AI sharing',
      'Snapshot diffing across application state transitions',
    ],
  },
  {
    tag: '06 · AI & MCP',
    title: 'Rosera Agent (NVIDIA Nemotron) & MCP Server',
    summary:
      'Autonomous multi-step AI agent with @ref DOM control alongside a local HTTP JSON-RPC MCP server (:8765/mcp) and remote CDP (:9222).',
    bullets: [
      'Executes workflows, visual extraction templates & API replays',
      'Pick JSON & Page Payloads one-click explanation in Agent sidebar',
      'External IDE & agent orchestration over standard MCP tools',
    ],
  },
];

export const App: React.FC = () => {
  const [modal, setModal] = useState<'none' | 'download' | 'capabilities'>('none');

  useEffect(() => {
    if (modal === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal]);

  return (
    <div className="nb-page">
      <header className="nb-header">
        <div className="nb-header-left">
          <button type="button" className="nb-brand-btn" aria-label="Rosera">
            <img className="nb-brand-icon" src="/rosera-app-icon.png" alt="" />
            <span>Rosera</span>
          </button>
        </div>

        <div className="nb-header-right">
          <button type="button" className="nb-pill-outline">
            Built by Dev for Dev
          </button>
        </div>
      </header>

      <main className="nb-main">
        <h1 className="nb-title">Introducing Rosera Browser</h1>

        <div className="nb-card">
          <img className="nb-artwork" src="/rosera-hero.jpg" alt="Rosera" />
        </div>

        <div className="nb-cta-row">
          <button type="button" className="nb-btn-white" onClick={() => setModal('download')}>
            Download
          </button>
          <button type="button" className="nb-btn-dark" onClick={() => setModal('capabilities')}>
            Capabilities
          </button>
        </div>
      </main>

      {/* Download Coming Soon Modal */}
      <div
        className="nb-modal-backdrop"
        data-open={modal === 'download'}
        aria-hidden={modal !== 'download'}
        onClick={() => setModal('none')}
      >
        <div
          className="nb-modal-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dl-modal-title"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="nb-modal-badge">Rosera Browser v0.5.0</div>
          <h2 id="dl-modal-title" className="nb-modal-title">
            Installers Coming Soon
          </h2>
          <p className="nb-modal-desc">
            Signed desktop installers for Windows, macOS, and Linux are being packaged. You can clone
            and run Rosera directly from source today via Node.js &amp; Electron.
          </p>
          <div className="nb-dl-platforms">
            <span className="nb-platform-chip">Windows x64 · Soon</span>
            <span className="nb-platform-chip">macOS Universal · Soon</span>
            <span className="nb-platform-chip">Linux AppImage · Soon</span>
          </div>
          <div className="nb-modal-actions">
            <button type="button" className="nb-btn-white" onClick={() => setModal('none')}>
              Got it
            </button>
          </div>
        </div>
      </div>

      {/* Capabilities Full-Viewport Inset Modal with Architecture & Pipeline Diagrams */}
      <div
        className="nb-modal-backdrop"
        data-open={modal === 'capabilities'}
        aria-hidden={modal !== 'capabilities'}
        onClick={() => setModal('none')}
      >
        <div
          className="nb-modal-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cap-modal-title"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="nb-modal-lg-header">
            <div>
              <div className="nb-modal-badge">Rosera Browser v0.5.0</div>
              <h2 id="cap-modal-title" className="nb-modal-lg-title">
                Architecture &amp; Full Capabilities
              </h2>
            </div>
            <button
              type="button"
              className="nb-close-btn"
              onClick={() => setModal('none')}
              aria-label="Close capabilities modal"
            >
              ✕
            </button>
          </div>

          <div className="nb-modal-lg-body">
            {/* System Architecture Diagram */}
            <section className="nb-diagram-card">
              <div className="nb-diagram-label">SYSTEM ARCHITECTURE</div>
              <svg
                className="nb-diagram-svg"
                viewBox="0 0 960 220"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Renderer Column */}
                <rect x="16" y="20" width="210" height="180" rx="12" fill="#171922" stroke="#2d3142" />
                <text x="34" y="48" fill="#ff7eb6" fontSize="11" fontWeight="600">REACT UI SHELL</text>
                <rect x="30" y="64" width="182" height="28" rx="6" fill="#202330" stroke="#31364a" />
                <text x="42" y="82" fill="#e8eaed" fontSize="11">Tabs, Split View &amp; Search</text>
                <rect x="30" y="100" width="182" height="28" rx="6" fill="#202330" stroke="#31364a" />
                <text x="42" y="118" fill="#e8eaed" fontSize="11">Extraction &amp; Replay Studios</text>
                <rect x="30" y="136" width="182" height="28" rx="6" fill="#202330" stroke="#31364a" />
                <text x="42" y="154" fill="#e8eaed" fontSize="11">WS/SSE, Storage &amp; Workflows</text>

                {/* Arrow 1 */}
                <path d="M226 110 H276" stroke="#ff7eb6" strokeWidth="1.6" strokeDasharray="4 3" />
                <polygon points="276,105 286,110 276,115" fill="#ff7eb6" />
                <text x="234" y="99" fill="#9aa0a6" fontSize="10">IPC</text>

                {/* Main Process Hub */}
                <rect x="288" y="20" width="380" height="180" rx="12" fill="#171922" stroke="#2d3142" />
                <text x="306" y="48" fill="#ff7eb6" fontSize="11" fontWeight="600">ELECTRON MAIN ENGINES</text>
                <rect x="304" y="64" width="166" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="316" y="86" fill="#e8eaed" fontSize="11">Visual Extraction Engine</text>
                <rect x="484" y="64" width="166" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="496" y="86" fill="#e8eaed" fontSize="11">Workflow Replay Engine</text>
                <rect x="304" y="110" width="166" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="316" y="132" fill="#e8eaed" fontSize="11">API Replay &amp; WS/SSE</text>
                <rect x="484" y="110" width="166" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="496" y="132" fill="#e8eaed" fontSize="11">Storage &amp; Stealth CDP</text>
                <rect x="304" y="156" width="346" height="30" rx="6" fill="#261926" stroke="#ff2e93" strokeOpacity="0.45" />
                <text x="320" y="175" fill="#ffb8d9" fontSize="11">NVIDIA Nemotron Autonomous Agent Loop</text>

                {/* Arrow 2 */}
                <path d="M668 110 H718" stroke="#8bb8f8" strokeWidth="1.6" strokeDasharray="4 3" />
                <polygon points="718,105 728,110 718,115" fill="#8bb8f8" />
                <text x="676" y="99" fill="#9aa0a6" fontSize="10">Live</text>

                {/* Targets Column */}
                <rect x="730" y="20" width="214" height="180" rx="12" fill="#171922" stroke="#2d3142" />
                <text x="748" y="48" fill="#8bb8f8" fontSize="11" fontWeight="600">RUNTIME TARGETS</text>
                <rect x="744" y="64" width="186" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="756" y="86" fill="#e8eaed" fontSize="11">WebContentsView Tabs</text>
                <rect x="744" y="110" width="186" height="36" rx="6" fill="#202330" stroke="#31364a" />
                <text x="756" y="132" fill="#e8eaed" fontSize="11">MCP Server (:8765/mcp)</text>
                <rect x="744" y="156" width="186" height="30" rx="6" fill="#202330" stroke="#31364a" />
                <text x="756" y="175" fill="#e8eaed" fontSize="11">Remote CDP (:9222)</text>
              </svg>
            </section>

            {/* Visual Extraction & Automation Pipeline Diagram */}
            <section className="nb-diagram-card">
              <div className="nb-diagram-label">VISUAL EXTRACTION &amp; WORKFLOW PIPELINE</div>
              <svg
                className="nb-diagram-svg"
                viewBox="0 0 960 110"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {[
                  { x: 14, title: '1. Visual Pick', sub: 'Hover, ↑/↓, Tables' },
                  { x: 204, title: '2. Paginate & Nest', sub: 'Next, Scroll, Batch' },
                  { x: 394, title: '3. Transform', sub: 'Regex, Currency, JS' },
                  { x: 584, title: '4. Dedupe & Diff', sub: 'Quality & Run Diff' },
                  { x: 774, title: '5. Export & Code', sub: 'XLSX, SQLite, 8 Langs' },
                ].map((step, i) => (
                  <g key={step.title}>
                    <rect x={step.x} y="16" width="166" height="76" rx="10" fill="#171922" stroke="#2d3142" />
                    <text x={step.x + 14} y="46" fill="#ffffff" fontSize="12" fontWeight="600">
                      {step.title}
                    </text>
                    <text x={step.x + 14} y="68" fill="#9aa0a6" fontSize="11">
                      {step.sub}
                    </text>
                    {i < 4 && (
                      <>
                        <path d={`M${step.x + 166} 54 H${step.x + 186}`} stroke="#ff7eb6" strokeWidth="1.6" />
                        <polygon
                          points={`${step.x + 184},49 ${step.x + 194},54 ${step.x + 184},59`}
                          fill="#ff7eb6"
                        />
                      </>
                    )}
                  </g>
                ))}
              </svg>
            </section>

            {/* Capabilities Grid */}
            <div className="nb-cap-grid">
              {CAPABILITY_GROUPS.map((cap) => (
                <article key={cap.tag} className="nb-cap-item">
                  <div className="nb-cap-tag">{cap.tag}</div>
                  <h3 className="nb-cap-title">{cap.title}</h3>
                  <p className="nb-cap-summary">{cap.summary}</p>
                  <ul className="nb-cap-bullets">
                    {cap.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
