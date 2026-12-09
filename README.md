<div align="center">

<img src="public/icon.png" alt="Rosera Logo" width="72" />

# Rosera Browser

### **Built by Dev, for Dev — The Open, Zero-Guardrail Chromium Power Browser.**

*Inspect every payload. Replay every API. Debug every WebSocket. Automate every workflow. Extract structured datasets from any page — all inside one unified browser.*

[![Version](https://img.shields.io/badge/version-0.5.0-ff2e93?style=for-the-badge)](package.json)
[![Electron](https://img.shields.io/badge/Electron-44-1f1f29?style=for-the-badge&logo=electron&logoColor=ff7eb6)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-1f1f29?style=for-the-badge&logo=react&logoColor=ff7eb6)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-1f1f29?style=for-the-badge&logo=typescript&logoColor=ff7eb6)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-127.0.0.1%3A8765-ff2e93?style=for-the-badge)](#-ai-agent--mcp-server)
[![CDP](https://img.shields.io/badge/CDP-127.0.0.1%3A9222-1f1f29?style=for-the-badge)](#-quick-start)

</div>

---

## Why Rosera Browser?

Modern web builders, security researchers, and automation engineers constantly bounce between Chrome DevTools, Postman, Charles, Playwright, and custom scraping scripts — while websites actively break DevTools and gate traffic.

**Rosera Browser** unifies the full inspection, replay, extraction, storage, and AI automation stack directly inside Chromium with **zero artificial guardrails**.

---

## System Architecture

```mermaid
flowchart LR
    subgraph UI["React Renderer Shell"]
        T["Tabs, Split View & Rosera Search"]
        S["Replay, WS/SSE & Storage Studios"]
        E["Extraction & Workflow Studios"]
    end

    subgraph IPC["Context-Isolated Bridge"]
        P["preload.ts (window.rosera)"]
    end

    subgraph MAIN["Electron Main Process"]
        direction TB
        EX["Visual Extraction Engine"]
        WF["Action Recorder & Workflow Engine"]
        RP["API Replay & Streaming Engine"]
        RT["WebSocket & SSE Engine"]
        ST["Storage & Snapshot Engine"]
        AG["NVIDIA Nemotron Agent Loop"]
    end

    subgraph TARGETS["Live Runtime & External Control"]
        WV["WebContentsView Tabs + Stealth CDP"]
        MCP["MCP HTTP JSON-RPC (:8765/mcp)"]
        CDP["Remote CDP (:9222)"]
    end

    UI --> IPC --> MAIN --> TARGETS
```

---

## Visual Data Extraction Pipeline

```mermaid
flowchart LR
    A["1. Visual Selector\n(Hover, ↑/↓ DOM, Tables)"] --> B["2. Paginate & Nest\n(Next, Scroll, Batch URLs)"]
    B --> C["3. Transform Pipeline\n(Regex, Currency, JS)"]
    C --> D["4. Clean & Dedupe\n(Quality Stats & Run Diff)"]
    D --> E["5. Universal Export\n(JSON, XLSX, SQLite, 8-Lang Code)"]
```

---

## API Replay, Real-Time & Workflow Flow

```mermaid
flowchart TB
    CAP["Page Payloads / Pick JSON / Live DOM Recorder"] --> RP["API Replay Studio\n(Envs, Diff, Assertions, Streaming)"]
    CAP --> RT["WebSocket & SSE Inspector\n(Frames, Playground, Throughput)"]
    CAP --> WF["Workflow Engine\n(IF/ELSE, Loops, Waits, Step Debugger)"]
    RP --> CODE["Executable Codegen\n(cURL, Fetch, Python, Rust, Playwright, Puppeteer, Selenium)"]
    WF --> CODE
```

---

## Core Capabilities

| Module | What It Delivers |
| :--- | :--- |
| **Power Shell & Search** | Isolated `WebContentsView` tabs, Workspaces, Pinned tabs, Split View (`Ctrl+\`), Tab Hibernation, Command Palette (`Ctrl+K`), Find in Page (`Ctrl+F`), Downloads, `rosera://search` with **Rosera AI Overview** |
| **Stealth & Anti-Detection** | Clean Chrome User-Agent, `navigator.webdriver = false`, DevTools resize/debugger-trap neutralization, 3,520+ tracker/ad domain blocker (`electron/data/pgl_domains.txt`), Unrestricted CORS/CSP mode, HTTP/SOCKS5 proxy |
| **Payloads & Pick JSON** | Reload & capture every Fetch/XHR/JS/Doc request + initiator stack; click any element on any page to extract structured JSON and ask Rosera Agent |
| **Visual Extraction Studio** | Hover/click visual selector (`↑`/`↓` DOM traversal), repeating-card & HTML table detection, Network-assisted JSON key mapping, pagination & nested crawl, batch URL concurrency, dataset explorer, run diffing, `XLSX`/`SQLite`/`CSV`/`JSON` export, 8-target codegen |
| **API Replay Studio** | Independent main-process HTTP execution, session cookie sharing, `{{var}}` environments, 6 assertion types, side-by-side JSON/header diff, streaming AI chunk inspector, cURL/Postman/HAR import, 7-language codegen |
| **WebSocket & SSE Inspector** | Live `Network.webSocket*` & `eventSourceMessageReceived` capture, JSON/Hex/Base64/Binary viewer, regex search, 2-message diff, interactive **WebSocket Playground**, SVG throughput analytics |
| **Storage Explorer** | Cookies, Local/Session Storage, IndexedDB CRUD, Cache Storage preview, Service Worker lifecycle control, Live Monitor, non-sensitive Snapshots & sensitive-field masking |
| **Action Recorder & Workflows** | Multi-selector DOM recorder, visual step timeline, `IF/ELSE`, `FOR`/`WHILE` loops, network/DOM waits, assertions, step debugger, multi-tab execution, 6-target script export |
| **Rosera Agent & MCP** | Autonomous **NVIDIA Nemotron** agent loop + built-in HTTP **MCP Server** (`http://127.0.0.1:8765/mcp`) + remote **CDP** (`http://127.0.0.1:9222`) |

See [docs/cap.md](docs/cap.md) for the complete technical capability matrix.

---

## Quick Start

### Prerequisites
- **Node.js** `20+` *(verified on `v24.18.0`)* & **npm**
- **Python 3.10+** *(powers `electron/python_extractor.py`, `.sqlite` & `.xlsx` dataset exports)*
- *(Optional)* **Rust / Cargo** *(to compile the standalone `rust-extractor/` CLI)*

### Clone, Build & Launch
```bash
git clone https://github.com/amanxridex/rosera.git
cd rosera
npm install
npm start
```

### Development Mode (Vite HMR + Electron)
```bash
npm run dev
```

### Typecheck & Production Build
```bash
npm run typecheck
npm run build
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + K` | Open Command Palette |
| `Ctrl + L` | Focus Address Bar / Rosera Search |
| `Ctrl + T` | New Tab |
| `Ctrl + W` | Close Active Tab |
| `Ctrl + \` | Toggle Split View |
| `Ctrl + F` | Find in Page |
| `Ctrl + Shift + I` | Toggle Tools Side Panel |
| `F12` | Open Chromium DevTools |

---

## AI Agent & MCP Server

Rosera runs a local **Model Context Protocol (MCP)** HTTP JSON-RPC server on `http://127.0.0.1:8765/mcp` alongside **CDP** on `http://127.0.0.1:9222`. External AI tools and scripts can inspect tabs, click/fill elements, query network/storage/WebSockets, execute workflows, and run visual extraction templates directly against the live browser.

---

## Repository Structure

```text
rosera/
├── electron/
│   ├── main.ts                # BrowserWindow, WebContentsView manager, CDP & IPC hub
│   ├── preload.ts             # Context-isolated window.rosera bridge + scraper/files API
│   ├── agent.ts               # Main-process NVIDIA Nemotron autonomous agent
│   ├── mcp-server.ts          # Built-in HTTP JSON-RPC MCP server (:8765/mcp)
│   ├── privacy.ts             # Subdomain tracker blocker (3,520+ domains)
│   ├── stealth-preload.ts     # Anti-fingerprinting & anti-DevTools-detection
│   ├── search.ts              # Rosera Search engine + AI overview
│   ├── scraper.ts             # Markdown / Links / Selector DOM extractors
│   ├── python_extractor.py    # Live Python 3 deep HTML extractor
│   ├── replay-engine.ts       # API Replay Studio & Streaming execution engine
│   ├── realtime-engine.ts     # WebSocket & SSE Inspector + Playground engine
│   ├── storage-engine.ts      # Storage Explorer, Snapshots & sensitive-field masking
│   ├── recorder-script.ts     # Non-intrusive multi-selector DOM recorder
│   ├── workflow-engine.ts     # Shared automation execution & debugger engine
│   └── extraction-engine.ts   # Visual Data Extraction, Pagination, Batch & Export engine
├── src/
│   ├── App.tsx                # Main browser shell & interruptible panel layout
│   ├── styles.css             # Light-pink Satoshi UI & centralised motion tokens
│   ├── components/            # ExtractionStudio, ReplayStudio, RealtimeInspector, StorageExplorer, WorkflowStudio
│   └── utils/                 # Codegen (Playwright/Puppeteer/Scrapy/Rust/Python/cURL), diffing, hex dump
├── nano-banana-screen/        # Standalone React launch showcase screen
├── docs/cap.md                # Full capabilities specification
└── rust-extractor/            # Optional standalone Rust HTML extractor crate
```

---

<div align="center">
  <sub>Rosera Browser v0.5.0 · Built by Dev, for Dev.</sub>
</div>
