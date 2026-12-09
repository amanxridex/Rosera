# Rosera Browser

> A Chromium-powered power browser built with **Electron + React + TypeScript + Vite**, combining a crisp light-pink interface, Obscura-inspired privacy & stealth, full CDP inspection/scraping, an API Replay Studio, a WebSocket/SSE Inspector, a Storage Explorer, a Browser Action Recorder, and an autonomous **NVIDIA Nemotron** AI agent.

---

## Quick Start

### Prerequisites
- **Node.js** `20+` (tested on `v24.18.0`) & **npm**
- **Python 3.10+** (for the live **Python Deep** DOM extractor in `electron/python_extractor.py`)
- *(Optional)* **Rust / Cargo** (to compile the standalone `rust-extractor/` CLI)

### Install & Run
```bash
git clone https://github.com/amanxridex/rosera.git
cd rosera
npm install
npm start
```

For development with Vite hot-reload:
```bash
npm run dev
```

Typecheck & production build:
```bash
npm run typecheck
npm run build
```

---

## Core Capabilities

| Area | Highlights |
| --- | --- |
| **Power-User Shell** | Isolated `WebContentsView` tabs, Workspaces, Pinned tabs, Split View (`Ctrl+\`), Tab Hibernation, Command Palette (`Ctrl+K`), Find in Page (`Ctrl+F`), Downloads, Right-Click Context Menu |
| **Rosera Search** | Built-in `rosera://search` with DuckDuckGo/Bing results + **Rosera AI Overview** |
| **Privacy & Stealth** | 3,520+ domain tracker blocker (`electron/data/pgl_domains.txt`), clean Chrome User-Agent, anti-fingerprinting & anti-DevTools-detection, Unrestricted CORS/CSP mode, HTTP/SOCKS5 proxy |
| **API & Scraping** | **Payloads** (reload & capture every request, initiator stack, payload & response), **Pick JSON** (click any element → JSON + Nemotron explain), **Python Deep** extractor, 4-worker **Batch Scrape**, PNG/PDF export |
| **API Replay Studio** | Full HTTP editor (`GET`–`OPTIONS`, JSON/Form/XML/GraphQL), environments (`{{var}}`), 6 assertion types, side-by-side diff, cURL/Postman/HAR import, 7-language codegen, **Streaming API** mode |
| **WebSocket & SSE Inspector** | Live CDP WebSocket & EventSource capture, regex/JSON filters, 2-message diff, **WebSocket Playground**, live SVG analytics, session export (`JSON`/`JSONL`/`CSV`/`Text`/`Raw`) |
| **Storage Explorer** | Cookies, Local/Session Storage, IndexedDB, Cache Storage, Service Workers, OPFS/Buckets, Live Monitor, non-sensitive Snapshots & diff |
| **Action Recorder & Workflows** | Multi-tab DOM recorder with fallback selectors, programmable workflows (`if`/`loop`/sub-workflows/variables/waits/assertions), step debugger, and 6-target codegen (Playwright JS/TS/Py, Puppeteer, Selenium, Rosera JSON) |
| **AI & External Automation** | **Rosera Agent** (NVIDIA Nemotron multi-step loop), built-in HTTP **MCP Server** (`http://127.0.0.1:8765/mcp`), and remote **CDP** (`http://127.0.0.1:9222`) |

See [docs/cap.md](docs/cap.md) for the full capability breakdown.

---

## Keyboard Shortcuts
- `Ctrl + K` — Open Command Palette
- `Ctrl + L` — Focus Address Bar
- `Ctrl + T` — New Tab
- `Ctrl + W` — Close Active Tab
- `Ctrl + \` — Toggle Split View
- `Ctrl + F` — Find in Page
- `Ctrl + Shift + I` — Toggle Tools Side Panel
- `F12` — Open Chromium DevTools

---

## Architecture
```text
rosera/
├── electron/
│   ├── main.ts               # BrowserWindow, WebContentsView manager, CDP & IPC hub
│   ├── preload.ts            # Context-isolated window.rosera bridge
│   ├── agent.ts              # Main-process NVIDIA Nemotron autonomous agent
│   ├── mcp-server.ts         # Built-in HTTP JSON-RPC MCP server (:8765/mcp)
│   ├── privacy.ts            # Subdomain tracker blocker (pgl_domains.txt)
│   ├── stealth-preload.ts    # Anti-fingerprinting & anti-DevTools-detect
│   ├── search.ts             # Rosera Search engine
│   ├── scraper.ts            # Markdown / Links / Selector DOM extractors
│   ├── python_extractor.py   # Live Python 3 deep HTML extractor
│   ├── replay-engine.ts      # API Replay Studio & Streaming execution engine
│   ├── realtime-engine.ts    # WebSocket & SSE Inspector + Playground engine
│   ├── storage-engine.ts     # Storage Explorer, Snapshots & masking engine
│   ├── recorder-script.ts    # Non-intrusive multi-selector DOM recorder
│   └── workflow-engine.ts    # Shared automation execution & debugger engine
├── src/
│   ├── App.tsx               # Main browser shell & interruptible panel layout
│   ├── styles.css            # Light-pink Satoshi UI & centralised motion tokens
│   ├── components/           # ReplayStudio, RealtimeInspector, StorageExplorer, WorkflowStudio, etc.
│   └── utils/                # Codegen, diffing, hex dump, storage intelligence
├── docs/cap.md               # Detailed capabilities reference
└── rust-extractor/           # Optional standalone Rust HTML extractor crate
```
