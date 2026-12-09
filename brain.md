# Rosera Browser — `brain.md`

> **Vision:** A Chromium-powered power browser built on Electron (`WebContentsView` + `session.webRequest` + Chrome DevTools Protocol) that beats Chrome on **Power-User UI**, **Privacy & Control**, **Developer/Scraper Superpowers**, and **Built-in AI / Agentic Browsing**.

---

## Core Tech Stack
- **Runtime & Engine:** Electron (Chromium + Node.js v24)
- **Tab/Pane Architecture:** `WebContentsView` (isolated views for true split-screen, workspaces, and tab hibernation)
- **Network & Privacy Layer:** `session.webRequest` (`onBeforeRequest`, `onHeadersReceived`) + Preload scripts
- **Automation & Inspection Layer:** `webContents.debugger` (Chrome DevTools Protocol / CDP)
- **UI Layer:** TBD (React + TypeScript + Vite + Tailwind, or lightweight HTML/CSS/TS)

---

## The 4 Pillars

### 1. Power-User UI *(Build First)*
- **Vertical Tabs & Workspaces:** Collapsible sidebar with named workspaces (e.g., *Work*, *Dev*, *Research*), pinned tabs, and tab search.
- **Split-Screen Views:** Side-by-side `WebContentsView` panes within a single window.
- **Command Palette (`Ctrl+K`):** Quick-jump to tabs, workspaces, bookmarks, history, and browser actions.
- **Tab Hibernation:** Automatically or manually suspend idle background tabs to cut RAM usage.
- **Custom Shortcuts:** Configurable keybindings for all browser actions.

### 2. Privacy & Control
- **Native Ad & Tracker Blocker:** Network-level blocking via `onBeforeRequest` using EasyList/filter rules (zero extension overhead).
- **Per-Site Rules:** Toggle JavaScript, third-party cookies, popups, and custom headers per domain.
- **Fingerprint Hardening:** Optional preload-level protections (User-Agent normalization, canvas/WebGL noise, WebRTC IP leak prevention).
- **Clean Session Profiles:** Isolated containers/sessions per workspace if desired.

### 3. Developer & Scraper Superpowers
- **Built-in API & Network Inspector:** Capture XHR/fetch traffic via CDP, inspect JSON payloads, copy as `fetch`/`curl`, or export responses.
- **DOM Selector & Scraper Panel:** Point-and-click CSS/XPath selector picker, live element count, and one-click JSON/CSV table extraction.
- **Local User-Script / CSS Injection:** Run custom JS/CSS snippets automatically on matching URL patterns.

### 4. Built-in AI & Agentic Browsing *(Deferred — Build Later)*
- **Status:** Planned for a later phase once Pillars 1–3 are solid.
- **Design Notes (Keep in Mind):**
  - Keep a clean `ipcMain` bridge and CDP abstraction (`webContents.debugger`) so the AI agent can later read the Accessibility Tree / DOM snapshot, click, type, and navigate without refactoring the core.
  - Side-panel slot in the UI layout should be reserved for tools (Inspector / Scraper now, AI Assistant later).
  - Support BYOK providers (Gemini, OpenAI, Anthropic, local Ollama) via Settings when implemented.

---

## Build Roadmap
- **Phase 1 — Core Shell & Power UI:** Electron window, `WebContentsView` tab manager, URL bar, navigation controls, vertical tabs, workspaces, split view, `Ctrl+K` command palette.
- **Phase 2 — Privacy & Control:** Network ad/tracker blocker, shield indicator with blocked count, per-site rules, fingerprint toggles.
- **Phase 3 — Dev & Scraper Tools:** Side-panel Network/API inspector, DOM scraper, user-script injector (powered by CDP).
- **Phase 4 — AI & Agentic Browsing:** *(Deferred)* Side-panel AI chat, page context extraction, multi-step browser automation via CDP.
