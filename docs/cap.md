# Rosera Browser — Capabilities (`cap.md`)

> Chromium-powered power browser built with **Electron + React + TypeScript + Vite**, combining a crisp light-pink UI, Obscura-inspired privacy & stealth, full CDP inspection/scraping, and an autonomous **NVIDIA Nemotron** AI agent.

---

## 1. Core Browser & Power-User Shell
- **Isolated `WebContentsView` Tabs:** Each tab runs in its own Chromium `WebContentsView` with full navigation (`Back`, `Forward`, `Reload`, `Stop`), `will-download` auto-save to Windows `Downloads`, HTML5 fullscreen video, and self-signed/local HTTPS support.
- **Workspaces:** Switch between `Personal`, `Dev`, and `Research`, or create new workspaces on the fly.
- **Vertical & Top Tab Bar:** Horizontal tab strip + collapsible left sidebar with pinned tabs and workspace grouping.
- **Split View (`Ctrl+\`):** Side-by-side dual-pane browsing with click-to-focus.
- **Tab Hibernation (`Sleep`):** Unloads inactive background `WebContentsView`s to free RAM while preserving tab metadata, reloading on click.
- **Command Palette (`Ctrl+K`):** Instant search across open tabs, workspaces, and browser actions.
- **Find in Page (`Ctrl+F`):** Floating search bar (`Enter` = next, `Shift+Enter` = previous, `Esc` = close).
- **Right-Click Context Menu:** Back, Forward, Reload, Open Link in New Tab, Copy Link Address, Cut/Copy/Paste, and **Inspect Element**.
- **Single-Instance Lock & Custom App Icon:** `app.requestSingleInstanceLock()` prevents cache-lock collisions and focuses the active window.

---

## 2. Rosera Search & New Tab
- **Rosera New Tab (`rosera://newtab`):** Clean search/URL command card, **Quick Launch** tiles, persistent **Scratch Note** (`localStorage`), **Power Actions**, and live **Rosera Shield** counter.
- **Rosera Search (`rosera://search?q=...`):** Real web search in the main process (DuckDuckGo HTML + Bing fallback) rendered in Rosera's light-pink UI with a **Rosera AI Overview** (NVIDIA Nemotron) and one-click **Google ↗** fallback.

---

## 3. Privacy, Stealth & Open Web Compatibility
- **Obscura Ad & Tracker Shield:** Network-level subdomain blocker (`session.webRequest.onBeforeRequest`) powered by `electron/data/pgl_domains.txt` (3,520+ domains) with live per-tab and session counters.
- **Stealth & Anti-Detection (`electron/stealth-preload.ts`):**
  - Strips `Electron/...` and `rosera-browser/...` from `User-Agent` so sites (Google Sign-In, Cloudflare, etc.) treat Rosera as standard Chrome.
  - Masks `navigator.webdriver = false`, normalizes `outerWidth` / `outerHeight`, adds subtle per-session canvas noise, normalizes WebGL vendor/renderer strings, and disables non-proxied UDP WebRTC leaks.
  - Neutralizes `debugger;` anti-debugging traps via CDP `Debugger.setSkipAllPauses({ skipped: true })` and intercepts `F12`, `Ctrl+Shift+I`, `Ctrl+Shift+J`, and `Ctrl+Shift+C` before page scripts.
- **Unrestricted Mode:** Toggleable header modifier (`onHeadersReceived`) that strips `X-Frame-Options` and `Content-Security-Policy` and sets `Access-Control-Allow-Origin: *` for dev/scraping workflows.
- **Session Proxy:** Configure HTTP or SOCKS5 proxies (`session.defaultSession.setProxy`) directly from **Tools → Stealth**.

---

## 4. Developer, Network & Scraper Superpowers
- **Page Payloads (`Payloads` top-right button):** Reloads the current page ignoring cache and captures every network request with method, status, MIME type, **`initiator`** (type, script URL, line/column, call stack), **`requestPayload`** (`postData`), headers, and **`responseBody`** (`Network.getResponseBody`), with **Copy Full JSON** and **Ask Rosera Agent**.
- **Pick JSON (`Pick JSON` top-right button):** Hover and click anywhere on any live webpage to extract structured JSON (`selector`, `tag`, `text`, `attributes`, `links`, `images`, `repeatingItems`) with an automatic **Nemotron Explanation** and one-click **Ask with Rosera Agent**.
- **API / Network Inspector (`Tools → API`):** Live CDP capture filtered by `ALL`, `FETCH/XHR`, `JS`, `DOC`, `BLOCKED`, with **Preview**, **Payload**, **Headers**, **Copy cURL**, and **Live API Mock** (`Fetch.enable` + `Fetch.fulfillRequest`).
- **Console Log Capture (`Tools → Console`):** Live `Runtime.consoleAPICalled` and `Runtime.exceptionThrown` stream.
- **Multi-Engine Scraper (`Tools → Scraper`):**
  - **Markdown** (`HTML_TO_MARKDOWN_JS` adapted from Obscura), **Links**, **Text**, and **CSS Selector** JSON extractor.
  - **Python Deep** (`electron/python_extractor.py`): Live Python 3 subprocess extracting `meta`, `jsonLd`, `headings`, `tables`, `emails`, `prices`, `links`, `images`, and `readableText`.
  - **Batch Scrape:** Parallel hidden Chromium workers (concurrency 4) scraping up to 20 URLs into combined JSON.
  - **Code Exporters:** One-click **Copy Python Script** and **Copy Rust Script** + standalone `rust-extractor/` CLI crate.
- **JS / CSS Injector & Capture (`Tools → Inject` / `Stealth`):** Execute arbitrary JS, inject custom CSS, export **PNG Screenshots**, export **PDFs**, and open **Chromium DevTools (`F12`)**.

---

## 5. Rosera Agent & External AI Integration
- **Rosera Agent (`Rosera Agent` top-right button):**
  - Powered by **NVIDIA Nemotron** (`nvidia/nemotron-3.5-lightning-30b-a3b`) with the API key fixed strictly in the main process (`electron/agent.ts`).
  - **Multi-Step Autonomous Loop (up to 6 steps):** Uses `@ref` element snapshots (`@1`, `@2`, ...) and executes `navigate`, `new_tab`, `click`, `fill`, `select`, `press_key`, `wait_for`, `evaluate`, `scroll`, and `snapshot`, refreshing page + API + console context between steps.
- **Built-in HTTP MCP Server (`http://127.0.0.1:8765/mcp`):** Exposes `browser_navigate`, `browser_new_tab`, `browser_snapshot`, `browser_click`, `browser_fill`, `browser_press_key`, `browser_select_option`, `browser_wait_for`, `browser_evaluate`, `browser_screenshot`, `browser_pdf`, `browser_network_requests`, and `browser_console_messages` to external AI clients (Cursor, Claude Desktop, etc.).
- **Remote CDP Endpoint (`http://127.0.0.1:9222`):** Allows Playwright and Puppeteer (`connectOverCDP`) to attach directly to Rosera.
