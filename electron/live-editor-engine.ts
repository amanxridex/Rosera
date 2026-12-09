import { app, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppStateReport,
  BoundElementExtraction,
  BulkEditPreview,
  BulkEditRequest,
  CssContextReport,
  DomChangeRecord,
  DomPropKind,
  DomTreeNode,
  EditingMode,
  EditTransaction,
  LiveEditSyncEvent,
  LiveScenario,
  LocalPageOverride,
  OverrideEntityBinding,
  OverridePersistenceMode,
  OverrideScope,
  PageCheckpoint,
  SavedApiMock,
  TransactionOp,
} from './live-editor-types';

export const LIVE_EDIT_MSG_PREFIX = '__ROSERA_LIVE_EDIT__:';
const pageEditModes = new Set<string>();

export function isPageEditModeActive(tabId: string): boolean {
  return pageEditModes.has(tabId);
}

function overridesPath(): string {
  return path.join(app.getPath('userData'), 'rosera-local-overrides.json');
}

function mocksPath(): string {
  return path.join(app.getPath('userData'), 'rosera-saved-mocks.json');
}

function scenariosPath(): string {
  return path.join(app.getPath('userData'), 'rosera-live-scenarios.json');
}

const changeHistory: DomChangeRecord[] = [];
const transactions: EditTransaction[] = [];
const checkpoints: PageCheckpoint[] = [];

export function loadLocalOverrides(): LocalPageOverride[] {
  try {
    const raw = fs.readFileSync(overridesPath(), 'utf-8');
    const parsed = JSON.parse(raw) as LocalPageOverride[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalOverrides(list: LocalPageOverride[]): LocalPageOverride[] {
  fs.writeFileSync(overridesPath(), JSON.stringify(list, null, 2), 'utf-8');
  return list;
}

export function upsertLocalOverride(ov: LocalPageOverride): LocalPageOverride[] {
  const list = loadLocalOverrides().filter((o) => o.id !== ov.id);
  const next = [ov, ...list];
  return saveLocalOverrides(next);
}

export function deleteLocalOverride(id: string): LocalPageOverride[] {
  return saveLocalOverrides(loadLocalOverrides().filter((o) => o.id !== id));
}

export function loadSavedMocks(): SavedApiMock[] {
  try {
    const raw = fs.readFileSync(mocksPath(), 'utf-8');
    const parsed = JSON.parse(raw) as SavedApiMock[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertSavedMock(mock: SavedApiMock): SavedApiMock[] {
  const list = loadSavedMocks().filter((m) => m.id !== mock.id);
  const next = [mock, ...list];
  fs.writeFileSync(mocksPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function loadScenarios(): LiveScenario[] {
  try {
    const raw = fs.readFileSync(scenariosPath(), 'utf-8');
    const parsed = JSON.parse(raw) as LiveScenario[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveScenario(sc: LiveScenario): LiveScenario[] {
  const list = loadScenarios().filter((s) => s.id !== sc.id);
  const next = [sc, ...list];
  fs.writeFileSync(scenariosPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function deleteScenario(id: string): LiveScenario[] {
  const next = loadScenarios().filter((s) => s.id !== id);
  fs.writeFileSync(scenariosPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function getChangeHistory(tabId?: string): DomChangeRecord[] {
  return tabId ? changeHistory.filter((c) => c.tabId === tabId) : [...changeHistory];
}

export function getEditTransactions(tabId?: string): EditTransaction[] {
  return tabId ? transactions.filter((t) => t.tabId === tabId) : [...transactions];
}

export function listPageCheckpoints(tabId?: string): PageCheckpoint[] {
  return tabId ? checkpoints.filter((c) => c.tabId === tabId) : [...checkpoints];
}

export async function extractBoundElement(
  wc: WebContents,
  selector: string
): Promise<BoundElementExtraction> {
  try {
    const res = (await wc.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, error: 'Element not found on page' };
      const getXPath = (node) => {
        if (!node || node.nodeType !== 1) return '';
        if (node.id) return '//*[@id="' + node.id + '"]';
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1) {
          let idx = 1;
          let sib = cur.previousElementSibling;
          while (sib) { if (sib.tagName === cur.tagName) idx++; sib = sib.previousElementSibling; }
          parts.unshift(cur.tagName.toLowerCase() + '[' + idx + ']');
          cur = cur.parentElement;
        }
        return '/' + parts.join('/');
      };
      const uniqueSel = (node) => {
        if (!node || node.nodeType !== 1) return '';
        if (node.id) return '#' + CSS.escape(node.id);
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4) {
          let seg = cur.tagName.toLowerCase();
          if (cur.parentElement) {
            const sibs = Array.from(cur.parentElement.children).filter(c => c.tagName === cur.tagName);
            if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
          }
          parts.unshift(seg);
          cur = cur.parentElement;
        }
        return parts.join(' > ');
      };

      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const xpath = getXPath(el);
      const attrs = {};
      for (const a of el.attributes) attrs[a.name] = a.value;
      const styles = {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        padding: cs.padding,
        margin: cs.margin,
        border: cs.border,
        borderRadius: cs.borderRadius,
        display: cs.display,
        visibility: cs.visibility,
      };
      const text = (el.innerText || el.textContent || '').trim();
      const bindings = [];

      // Granular child-element field mapping for structured components (cards, articles, widgets)
      const childHeading = el.querySelector('h1, h2, h3, h4, h5, h6');
      const childDesc = el.querySelector('p, .description, .desc, .summary');
      const childBtn = el.querySelector('button, [role="button"]');
      const childImg = el.tagName === 'IMG' ? el : el.querySelector('img');
      const childLink = el.tagName === 'A' ? el : el.querySelector('a');
      const childMap = {};

      if (childHeading && childHeading !== el) {
        const s = uniqueSel(childHeading);
        const t = (childHeading.innerText || '').trim();
        childMap.title = t;
        bindings.push({ path: 'children.title', label: 'Heading / Title', selector: s, xpath: getXPath(childHeading), propKind: 'text', propName: 'innerText', originalValue: t, currentValue: t, mapped: true, writable: true });
      }
      if (childDesc && childDesc !== el) {
        const s = uniqueSel(childDesc);
        const t = (childDesc.innerText || '').trim();
        childMap.description = t;
        bindings.push({ path: 'children.description', label: 'Description', selector: s, xpath: getXPath(childDesc), propKind: 'text', propName: 'innerText', originalValue: t, currentValue: t, mapped: true, writable: true });
      }
      if (childBtn && childBtn !== el) {
        const s = uniqueSel(childBtn);
        const t = (childBtn.innerText || '').trim();
        const bcs = getComputedStyle(childBtn);
        childMap.buttonText = t;
        childMap.buttonColor = bcs.backgroundColor;
        bindings.push({ path: 'children.buttonText', label: 'Button Text', selector: s, xpath: getXPath(childBtn), propKind: 'text', propName: 'innerText', originalValue: t, currentValue: t, mapped: true, writable: true });
        bindings.push({ path: 'children.buttonColor', label: 'Button Background', selector: s, xpath: getXPath(childBtn), propKind: 'style', propName: 'backgroundColor', originalValue: bcs.backgroundColor, currentValue: bcs.backgroundColor, mapped: true, writable: true });
      }
      if (childImg) {
        const s = uniqueSel(childImg);
        const src = childImg.getAttribute('src') || '';
        childMap.imageSrc = src;
        bindings.push({ path: 'children.imageSrc', label: 'Image Source (src)', selector: s, xpath: getXPath(childImg), propKind: 'attr', propName: 'src', originalValue: src, currentValue: src, mapped: true, writable: true });
      }
      if (childLink) {
        const s = uniqueSel(childLink);
        const href = childLink.getAttribute('href') || '';
        childMap.linkHref = href;
        bindings.push({ path: 'children.linkHref', label: 'Link URL (href)', selector: s, xpath: getXPath(childLink), propKind: 'attr', propName: 'href', originalValue: href, currentValue: href, mapped: true, writable: true });
      }

      if (el.children.length === 0 || bindings.length === 0) {
        bindings.push({ path: 'text', label: 'Text Content', selector: ${JSON.stringify(selector)}, xpath, propKind: 'text', propName: 'innerText', originalValue: text, currentValue: text, mapped: true, writable: true });
      }
      bindings.push({ path: 'html', label: 'Inner HTML', selector: ${JSON.stringify(selector)}, xpath, propKind: 'html', propName: 'innerHTML', originalValue: el.innerHTML, currentValue: el.innerHTML, mapped: true, writable: true });
      bindings.push({ path: 'styles.color', label: 'Text Color', selector: ${JSON.stringify(selector)}, xpath, propKind: 'style', propName: 'color', originalValue: cs.color, currentValue: cs.color, mapped: true, writable: true });
      bindings.push({ path: 'styles.backgroundColor', label: 'Background Color', selector: ${JSON.stringify(selector)}, xpath, propKind: 'style', propName: 'backgroundColor', originalValue: cs.backgroundColor, currentValue: cs.backgroundColor, mapped: true, writable: true });
      bindings.push({ path: 'styles.fontSize', label: 'Font Size', selector: ${JSON.stringify(selector)}, xpath, propKind: 'style', propName: 'fontSize', originalValue: cs.fontSize, currentValue: cs.fontSize, mapped: true, writable: true });
      bindings.push({ path: 'visible', label: 'Visibility', selector: ${JSON.stringify(selector)}, xpath, propKind: 'visible', propName: 'display', originalValue: cs.display === 'none' ? 'hidden' : 'visible', currentValue: cs.display === 'none' ? 'hidden' : 'visible', mapped: true, writable: true });

      return {
        ok: true,
        selector: ${JSON.stringify(selector)},
        xpath,
        tag: el.tagName.toLowerCase(),
        frameContext: window === window.top ? 'main' : 'iframe',
        rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
        json: {
          tag: el.tagName.toLowerCase(),
          classes: Array.from(el.classList),
          attributes: attrs,
          styles,
          children: childMap,
          text: el.children.length === 0 ? text : undefined,
          innerHTML: el.innerHTML,
          outerHTML: el.outerHTML,
          computedRect: { width: Math.round(rect.width), height: Math.round(rect.height) },
        },
        bindings,
      };
    })()`)) as BoundElementExtraction;
    return res;
  } catch (err) {
    return {
      ok: false,
      selector,
      xpath: '',
      tag: '',
      frameContext: 'main',
      json: {},
      bindings: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function highlightDomSelector(wc: WebContents, selector: string | null): Promise<void> {
  if (wc.isDestroyed()) return;
  await wc
    .executeJavaScript(
      `(() => {
        let box = document.getElementById('__rosera_live_highlight');
        if (!${JSON.stringify(selector)}) {
          if (box) box.style.display = 'none';
          return;
        }
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) { if (box) box.style.display = 'none'; return; }
        if (!box) {
          box = document.createElement('div');
          box.id = '__rosera_live_highlight';
          Object.assign(box.style, {
            position: 'fixed', pointerEvents: 'none', zIndex: '2147483645',
            border: '2px dashed #ff2e93', background: 'rgba(255,46,147,0.12)', borderRadius: '6px'
          });
          document.body.appendChild(box);
        }
        const r = el.getBoundingClientRect();
        Object.assign(box.style, {
          display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'
        });
      })()`
    )
    .catch(() => {});
}

export async function applyDomEdit(
  wc: WebContents,
  tabId: string,
  selector: string,
  propKind: DomPropKind,
  propName: string,
  value: string,
  mode: EditingMode = 'live_dom',
  recordHistory = true,
  persistenceMode: OverridePersistenceMode = 'until_reset',
  scope: OverrideScope = 'domain'
): Promise<{ ok: boolean; originalValue?: string; innerHTML?: string; outerHTML?: string; error?: string }> {
  try {
    const res = (await wc.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, error: 'Target element no longer exists in DOM' };
      window.__roseraApplyingEdit = true;
      try {
        let orig = '';
        const kind = ${JSON.stringify(propKind)};
        const prop = ${JSON.stringify(propName)};
        const val = ${JSON.stringify(value)};
        if (kind === 'text') {
          const isFormEl = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
          orig = isFormEl ? (el.value ?? '') : el.innerText;
          if (orig !== val) {
            if (isFormEl) {
              el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              el.innerText = val;
            }
          }
        } else if (kind === 'html') {
          orig = el.innerHTML;
          if (orig !== val) el.innerHTML = val;
        } else if (kind === 'style') {
          orig = el.style[prop] || getComputedStyle(el)[prop] || '';
          if (el.style[prop] !== val) el.style[prop] = val;
        } else if (kind === 'attr') {
          orig = el.getAttribute(prop) || '';
          if (prop === 'value' && 'value' in el) {
            orig = el.value ?? orig;
            if (el.value !== val) {
              el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          } else if (orig !== val) {
            el.setAttribute(prop, val);
          }
        } else if (kind === 'visible') {
          orig = el.style.display || getComputedStyle(el).display;
          const nextDisp = val === 'hidden' || val === 'false' || val === 'none' ? 'none' : '';
          if (el.style.display !== nextDisp) el.style.display = nextDisp;
        }
        if (typeof window.__ROSERA_STATE_HOOK__ === 'function') {
          try { window.__ROSERA_STATE_HOOK__({ selector: ${JSON.stringify(selector)}, propKind: kind, propName: prop, value: val }); } catch {}
        }
        return { ok: true, originalValue: String(orig ?? ''), innerHTML: el.innerHTML, outerHTML: el.outerHTML };
      } finally {
        Promise.resolve().then(() => { window.__roseraApplyingEdit = false; });
      }
    })()`)) as { ok: boolean; originalValue?: string; innerHTML?: string; outerHTML?: string; error?: string };

    if (res.ok && recordHistory) {
      const pageUrl = wc.getURL();
      changeHistory.unshift({
        id: `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        tabId,
        url: pageUrl,
        selector,
        propKind,
        propName,
        originalValue: res.originalValue ?? '',
        newValue: value,
        mode,
        timestamp: new Date().toISOString(),
        active: true,
      });
      if (changeHistory.length > 300) changeHistory.pop();

      transactions.unshift({
        id: `tx-${Date.now().toString(36)}`,
        tabId,
        label: `Edit ${propName} on ${selector}`,
        timestamp: new Date().toISOString(),
        undone: false,
        ops: [
          {
            selector,
            opKind: 'prop',
            propKind,
            propName,
            beforeValue: res.originalValue ?? '',
            afterValue: value,
          },
        ],
      });

      if (mode === 'live_dom') {
        await autoUpsertOverrideFromEdit(
          wc,
          tabId,
          pageUrl,
          selector,
          propKind,
          propName,
          res.originalValue ?? '',
          value,
          persistenceMode,
          scope
        );
      }
    }
    return res;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function undoDomChange(wc: WebContents, changeId: string): Promise<boolean> {
  const chg = changeHistory.find((c) => c.id === changeId && c.active);
  if (!chg) return false;
  const res = await applyDomEdit(
    wc,
    chg.tabId,
    chg.selector,
    chg.propKind,
    chg.propName,
    chg.originalValue,
    chg.mode,
    false
  );
  if (res.ok) chg.active = false;
  return res.ok;
}

export async function undoTransaction(wc: WebContents, tabId: string, txId?: string): Promise<boolean> {
  const tx = txId
    ? transactions.find((t) => t.id === txId && !t.undone)
    : transactions.find((t) => t.tabId === tabId && !t.undone);
  if (!tx) return false;

  for (let i = tx.ops.length - 1; i >= 0; i--) {
    const op = tx.ops[i];
    if (op.opKind === 'prop' && op.propKind && op.propName) {
      await applyDomEdit(wc, tabId, op.selector, op.propKind, op.propName, op.beforeValue, 'live_dom', false);
    } else if (op.opKind === 'html') {
      await applyDomEdit(wc, tabId, op.selector, 'html', 'innerHTML', op.beforeValue, 'live_dom', false);
    }
  }
  tx.undone = true;
  return true;
}

export async function redoTransaction(wc: WebContents, tabId: string, txId?: string): Promise<boolean> {
  const tx = txId
    ? transactions.find((t) => t.id === txId && t.undone)
    : [...transactions].reverse().find((t) => t.tabId === tabId && t.undone);
  if (!tx) return false;

  for (const op of tx.ops) {
    if (op.opKind === 'prop' && op.propKind && op.propName) {
      await applyDomEdit(wc, tabId, op.selector, op.propKind, op.propName, op.afterValue, 'live_dom', false);
    } else if (op.opKind === 'html') {
      await applyDomEdit(wc, tabId, op.selector, 'html', 'innerHTML', op.afterValue, 'live_dom', false);
    }
  }
  tx.undone = false;
  return true;
}

export async function restoreOriginalPage(wc: WebContents, tabId: string): Promise<number> {
  let count = 0;
  while (await undoTransaction(wc, tabId)) {
    count++;
  }
  for (const c of changeHistory.filter((x) => x.tabId === tabId && x.active)) {
    c.active = false;
  }
  return count;
}

export async function previewBulkDomEdit(
  wc: WebContents,
  req: BulkEditRequest
): Promise<BulkEditPreview> {
  try {
    return (await wc.executeJavaScript(`(() => {
      const els = Array.from(document.querySelectorAll(${JSON.stringify(req.selector)}));
      const re = ${req.regexPattern ? `new RegExp(${JSON.stringify(req.regexPattern)}, 'g')` : 'null'};
      const samples = els.slice(0, 5).map((el) => {
        const before = ${JSON.stringify(req.propKind)} === 'text' ? (el.innerText || '') : ${JSON.stringify(req.propKind)} === 'attr' ? (el.getAttribute(${JSON.stringify(req.propName)}) || '') : (getComputedStyle(el)[${JSON.stringify(req.propName)}] || '');
        const after = re ? String(before).replace(re, ${JSON.stringify(req.regexReplace ?? '')}) : ${JSON.stringify(req.value)};
        return { before: String(before).slice(0, 80), after: String(after).slice(0, 80) };
      });
      return { matchCount: els.length, samples };
    })()`)) as BulkEditPreview;
  } catch {
    return { matchCount: 0, samples: [] };
  }
}

export async function applyBulkDomEdit(
  wc: WebContents,
  tabId: string,
  req: BulkEditRequest
): Promise<{ ok: boolean; updatedCount: number; error?: string }> {
  try {
    // Capture per-node before/after values so bulk edits are 100% transactionally reversible without reload
    const ops = (await wc.executeJavaScript(`(() => {
      const uniqueSel = (node, idx) => {
        if (node.id) return '#' + CSS.escape(node.id);
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 5) {
          let seg = cur.tagName.toLowerCase();
          if (cur.parentElement) {
            const sibs = Array.from(cur.parentElement.children).filter(c => c.tagName === cur.tagName);
            if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
          }
          parts.unshift(seg);
          cur = cur.parentElement;
        }
        return parts.join(' > ');
      };
      const els = Array.from(document.querySelectorAll(${JSON.stringify(req.selector)}));
      const re = ${req.regexPattern ? `new RegExp(${JSON.stringify(req.regexPattern)}, 'g')` : 'null'};
      const kind = ${JSON.stringify(req.propKind)};
      const prop = ${JSON.stringify(req.propName)};
      const val = ${JSON.stringify(req.value)};
      const recorded = [];
      els.forEach((el, idx) => {
        const sel = uniqueSel(el, idx);
        let before = '';
        let after = val;
        if (kind === 'text') {
          before = el.innerText || '';
          after = re ? before.replace(re, ${JSON.stringify(req.regexReplace ?? '')}) : val;
          el.innerText = after;
        } else if (kind === 'style') {
          before = el.style[prop] || getComputedStyle(el)[prop] || '';
          el.style[prop] = val;
        } else if (kind === 'attr') {
          before = el.getAttribute(prop) || '';
          el.setAttribute(prop, val);
        } else if (kind === 'visible') {
          before = el.style.display || getComputedStyle(el).display;
          el.style.display = val === 'hidden' || val === 'none' ? 'none' : '';
          after = el.style.display;
        }
        recorded.push({ selector: sel, opKind: 'prop', propKind: kind, propName: prop, beforeValue: String(before), afterValue: String(after) });
      });
      return recorded;
    })()`)) as TransactionOp[];

    transactions.unshift({
      id: `tx-bulk-${Date.now().toString(36)}`,
      tabId,
      label: `Bulk ${req.propName} (${ops.length} elements)`,
      timestamp: new Date().toISOString(),
      undone: false,
      ops,
    });

    changeHistory.unshift({
      id: `bulk-${Date.now().toString(36)}`,
      tabId,
      url: wc.getURL(),
      selector: req.selector,
      propKind: req.propKind,
      propName: req.propName,
      originalValue: `(${ops.length} elements recorded transactionally)`,
      newValue: req.regexPattern ? `/${req.regexPattern}/ -> ${req.regexReplace ?? ''}` : req.value,
      mode: 'live_dom',
      timestamp: new Date().toISOString(),
      active: true,
    });
    return { ok: true, updatedCount: ops.length };
  } catch (err) {
    return { ok: false, updatedCount: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getDomTree(wc: WebContents, rootSelector = 'body'): Promise<DomTreeNode | null> {
  try {
    return (await wc.executeJavaScript(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSelector)}) || document.body;
      if (!root) return null;
      const uniqueSel = (node) => {
        if (node.id) return '#' + CSS.escape(node.id);
        const parts = [];
        let cur = node;
        while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 5) {
          let seg = cur.tagName.toLowerCase();
          if (cur.parentElement) {
            const sibs = Array.from(cur.parentElement.children).filter(c => c.tagName === cur.tagName);
            if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
          }
          parts.unshift(seg);
          cur = cur.parentElement;
        }
        return parts.join(' > ') || 'body';
      };
      const walk = (el, depth) => {
        const kids = depth < 3 ? Array.from(el.children).slice(0, 25).map(c => walk(c, depth + 1)) : [];
        return {
          selector: uniqueSel(el),
          tag: el.tagName.toLowerCase(),
          idAttr: el.id || undefined,
          classes: Array.from(el.classList || []).slice(0, 5),
          textPreview: el.children.length === 0 ? (el.innerText || '').trim().slice(0, 40) : '',
          childCount: el.children.length,
          inShadow: Boolean(el.shadowRoot),
          children: kids,
        };
      };
      return walk(root, 0);
    })()`)) as DomTreeNode | null;
  } catch {
    return null;
  }
}

export async function performDomStructureOp(
  wc: WebContents,
  tabId: string,
  selector: string,
  op: 'edit_html' | 'duplicate' | 'delete' | 'insert_child' | 'move_up' | 'move_down',
  htmlPayload = ''
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = (await wc.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, error: 'Element not found' };
      const parent = el.parentElement;
      const beforeHtml = parent ? parent.innerHTML : el.outerHTML;
      const op = ${JSON.stringify(op)};
      if (op === 'edit_html') {
        el.innerHTML = ${JSON.stringify(htmlPayload)};
      } else if (op === 'duplicate' && parent) {
        parent.insertBefore(el.cloneNode(true), el.nextSibling);
      } else if (op === 'delete') {
        el.remove();
      } else if (op === 'insert_child') {
        const div = document.createElement('div');
        div.innerHTML = ${JSON.stringify(htmlPayload || '<p>New Element</p>')};
        el.appendChild(div.firstElementChild || div);
      } else if (op === 'move_up' && parent && el.previousElementSibling) {
        parent.insertBefore(el, el.previousElementSibling);
      } else if (op === 'move_down' && parent && el.nextElementSibling) {
        parent.insertBefore(el.nextElementSibling, el);
      }
      return { ok: true, beforeHtml, afterHtml: parent ? parent.innerHTML : el.outerHTML };
    })()`)) as { ok: boolean; beforeHtml?: string; afterHtml?: string; error?: string };

    if (res.ok && res.beforeHtml !== undefined) {
      transactions.unshift({
        id: `tx-dom-${Date.now().toString(36)}`,
        tabId,
        label: `DOM ${op} on ${selector}`,
        timestamp: new Date().toISOString(),
        undone: false,
        ops: [
          {
            selector: `${selector} /* parent */`,
            opKind: 'html',
            beforeValue: res.beforeHtml,
            afterValue: res.afterHtml ?? '',
          },
        ],
      });
    }
    return res;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function setLivePageEditMode(wc: WebContents, enabled: boolean, tabId?: string): Promise<void> {
  if (tabId) {
    if (enabled) pageEditModes.add(tabId);
    else pageEditModes.delete(tabId);
  }
  await wc
    .executeJavaScript(
      `(() => {
        const oldPill = document.getElementById('__rosera_edit_mode_pill');
        if (oldPill) oldPill.remove();

        const getSel = (node) => {
          if (!node || node.nodeType !== 1) return '';
          if (node.id) return '#' + CSS.escape(node.id);
          const parts = [];
          let cur = node;
          while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4) {
            let seg = cur.tagName.toLowerCase();
            if (cur.parentElement) {
              const sibs = Array.from(cur.parentElement.children).filter(c => c.tagName === cur.tagName);
              if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
            }
            parts.unshift(seg);
            cur = cur.parentElement;
          }
          return parts.join(' > ') || 'body';
        };

        const getEntity = (el) => {
          const entityAttrs = ['data-product-id', 'data-sku', 'data-entity-id', 'data-item-id', 'data-id', 'data-testid'];
          let cur = el;
          let steps = 0;
          while (cur && cur !== document.body && steps < 5) {
            for (const attr of entityAttrs) {
              const val = cur.getAttribute(attr);
              if (val) {
                const cls = Array.from(el.classList || []).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
                return {
                  entityId: val,
                  dataAttrName: attr,
                  dataAttrValue: val,
                  componentSelector: '[' + attr + '="' + val.replace(/"/g, '\\"') + '"]',
                  childRelativeSelector: cur === el ? '' : (cls || el.tagName.toLowerCase()),
                };
              }
            }
            if (cur.id) {
              return {
                entityId: cur.id,
                componentSelector: '#' + CSS.escape(cur.id),
                childRelativeSelector: cur === el ? '' : el.tagName.toLowerCase(),
              };
            }
            cur = cur.parentElement;
            steps++;
          }
          return undefined;
        };

        if (${enabled}) {
          window.__roseraEditModeActive = true;
          if (!window.__roseraOrigMap) window.__roseraOrigMap = new WeakMap();
          if (!window.__roseraLastSentMap) window.__roseraLastSentMap = new WeakMap();

          const emitEdit = (target) => {
            if (!window.__roseraEditModeActive || window.__roseraApplyingEdit || !target || target.nodeType !== 1) return;
            const isForm = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
            const propKind = isForm ? 'attr' : 'text';
            const propName = isForm ? 'value' : 'innerText';
            const newValue = isForm ? (target.value ?? '') : (target.innerText ?? '');
            const origValue = window.__roseraOrigMap.get(target);
            if (origValue === undefined) return;
            if (window.__roseraLastSentMap.get(target) === newValue) return;
            window.__roseraLastSentMap.set(target, newValue);
            const payload = {
              type: 'dom_input',
              selector: getSel(target),
              propKind,
              propName,
              originalValue: String(origValue),
              newValue: String(newValue),
              innerHTML: target.innerHTML,
              outerHTML: target.outerHTML,
              entity: getEntity(target),
            };
            console.debug(${JSON.stringify(LIVE_EDIT_MSG_PREFIX)} + JSON.stringify(payload));
          };

          if (!window.__roseraNativeListenersInstalled) {
            window.__roseraNativeListenersInstalled = true;
            let inputTimer = null;

            window.__roseraNativeClick = (e) => {
              if (!window.__roseraEditModeActive) return;
              const target = e.target && e.target.nodeType === 1 ? e.target : e.target?.parentElement;
              if (!target || target === document.body || target === document.documentElement) return;
              e.preventDefault();
              e.stopPropagation();
              const isForm = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
              if (!window.__roseraOrigMap.has(target)) {
                window.__roseraOrigMap.set(target, isForm ? (target.value ?? '') : (target.innerText ?? ''));
              }
              if (!isForm && target.tagName !== 'SELECT') {
                target.contentEditable = 'true';
                target.dataset.roseraEditable = '1';
              }
              target.focus();
            };

            window.__roseraNativeInput = (e) => {
              if (!window.__roseraEditModeActive || window.__roseraApplyingEdit) return;
              const target = e.target && e.target.nodeType === 1 ? e.target : null;
              if (!target) return;
              if (inputTimer) clearTimeout(inputTimer);
              inputTimer = setTimeout(() => emitEdit(target), 100);
            };

            window.__roseraNativeBlur = (e) => {
              if (!window.__roseraEditModeActive || window.__roseraApplyingEdit) return;
              const target = e.target && e.target.nodeType === 1 ? e.target : null;
              if (!target) return;
              if (inputTimer) { clearTimeout(inputTimer); inputTimer = null; }
              emitEdit(target);
            };

            document.addEventListener('click', window.__roseraNativeClick, true);
            document.addEventListener('input', window.__roseraNativeInput, true);
            document.addEventListener('blur', window.__roseraNativeBlur, true);
          }
        } else {
          window.__roseraEditModeActive = false;
          document.designMode = 'off';
          for (const el of Array.from(document.querySelectorAll('[data-rosera-editable="1"]'))) {
            el.removeAttribute('contenteditable');
            delete el.dataset.roseraEditable;
          }
          if (window.__roseraNativeListenersInstalled) {
            document.removeEventListener('click', window.__roseraNativeClick, true);
            document.removeEventListener('input', window.__roseraNativeInput, true);
            document.removeEventListener('blur', window.__roseraNativeBlur, true);
            window.__roseraNativeListenersInstalled = false;
          }
        }
      })()`
    )
    .catch(() => {});
}

export async function inspectCssContext(wc: WebContents, selector: string): Promise<CssContextReport> {
  try {
    return (await wc.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { inlineStyles: {}, computedStyles: {}, matchedRules: [], cssVariables: {} };
      const inlineStyles = {};
      for (let i = 0; i < el.style.length; i++) {
        const k = el.style[i];
        inlineStyles[k] = el.style.getPropertyValue(k);
      }
      const cs = getComputedStyle(el);
      const computedStyles = {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        margin: cs.margin,
        padding: cs.padding,
        width: cs.width,
        height: cs.height,
        borderRadius: cs.borderRadius,
        display: cs.display,
        position: cs.position,
        opacity: cs.opacity,
      };
      const matchedRules = [];
      const cssVariables = {};
      for (const sheet of Array.from(document.styleSheets || [])) {
        try {
          for (const rule of Array.from(sheet.cssRules || [])) {
            if (rule.selectorText === ':root') {
              for (let i = 0; i < rule.style.length; i++) {
                const prop = rule.style[i];
                if (prop.startsWith('--')) cssVariables[prop] = rule.style.getPropertyValue(prop).trim();
              }
            }
            if (rule.selectorText && el.matches(rule.selectorText)) {
              matchedRules.push({
                selectorText: rule.selectorText,
                origin: sheet.href || 'inline <style>',
                cssText: rule.style.cssText.slice(0, 220),
              });
            }
          }
        } catch {
          // cross-origin stylesheet
        }
      }
      return { inlineStyles, computedStyles, matchedRules: matchedRules.slice(0, 20), cssVariables };
    })()`)) as CssContextReport;
  } catch {
    return { inlineStyles: {}, computedStyles: {}, matchedRules: [], cssVariables: {} };
  }
}

export async function setCssVariable(wc: WebContents, name: string, value: string): Promise<void> {
  await wc
    .executeJavaScript(`document.documentElement.style.setProperty(${JSON.stringify(name)}, ${JSON.stringify(value)})`)
    .catch(() => {});
}

export async function setResponsiveViewport(
  wc: WebContents,
  width: number,
  height: number,
  dpr = 1
): Promise<void> {
  if (!wc.debugger.isAttached()) return;
  if (width <= 0 || height <= 0) {
    await wc.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {});
    return;
  }
  await wc.debugger
    .sendCommand('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpr,
      mobile: width < 640,
    })
    .catch(() => {});
}

export async function evalWithSelected(
  wc: WebContents,
  selector: string,
  code: string
): Promise<{ ok: boolean; result: string; error?: string }> {
  try {
    const out = await wc.executeJavaScript(`(() => {
      const $selected = document.querySelector(${JSON.stringify(selector)});
      const fn = new Function('$selected', ${JSON.stringify(code)});
      const res = fn($selected);
      return res === undefined ? 'OK (undefined)' : typeof res === 'object' ? JSON.stringify(res, null, 2) : String(res);
    })()`);
    return { ok: true, result: String(out) };
  } catch (err) {
    return { ok: false, result: '', error: err instanceof Error ? err.message : String(err) };
  }
}

export async function inspectAppStateAndNetwork(
  wc: WebContents,
  selector: string,
  recentNet: Array<{ url: string; responseBody?: string }>
): Promise<AppStateReport> {
  try {
    const probe = (await wc.executeJavaScript(`(() => {
      const fw = [];
      const stores = [];
      const jsonKeys = [];
      if (window.__REACT_DEVTOOLS_GLOBAL_HOOK__) fw.push('React');
      if (window.__VUE__ || document.querySelector('[data-v-app]')) fw.push('Vue');
      if (window.ng || document.querySelector('[ng-version]')) fw.push('Angular');
      if (window.__REDUX_DEVTOOLS_EXTENSION__ || window.__REDUX_STORE__) stores.push('Redux');
      if (window.__ZUSTAND_STORES__) stores.push('Zustand');
      if (window.__pinia) stores.push('Pinia');
      if (window.__INITIAL_STATE__) jsonKeys.push('window.__INITIAL_STATE__');
      if (window.__NEXT_DATA__) jsonKeys.push('window.__NEXT_DATA__');
      if (window.__NUXT__) jsonKeys.push('window.__NUXT__');
      if (document.querySelector('script[type="application/json"]')) jsonKeys.push('script[type="application/json"]');
      const el = document.querySelector(${JSON.stringify(selector)});
      if (el) {
        const keys = Object.keys(el);
        if (keys.some(k => k.startsWith('__reactFiber') || k.startsWith('__reactProps')) && !fw.includes('React')) fw.push('React');
        if ('__vueParentComponent' in el && !fw.includes('Vue')) fw.push('Vue');
      }
      const txt = (el?.innerText || el?.value || '').trim().slice(0, 80);
      return { fw, stores, jsonKeys, txt };
    })()`)) as { fw: string[]; stores: string[]; jsonKeys: string[]; txt: string };

    const assocs: AppStateReport['networkAssociations'] = [];
    if (probe.txt.length >= 3) {
      for (const n of recentNet) {
        if (n.responseBody && n.responseBody.includes(probe.txt)) {
          assocs.push({ textSample: probe.txt, endpointUrl: n.url, confidence: 'probable' });
        }
      }
    }
    return {
      frameworksDetected: probe.fw,
      stateStoresDetected: probe.stores,
      appJsonStateKeys: probe.jsonKeys,
      devHooksAvailable: probe.fw.length > 0 || probe.stores.length > 0,
      networkAssociations: assocs.slice(0, 10),
      note: 'Client-side state hooks & network associations are distinct from extracted DOM JSON and never mutate remote servers.',
    };
  } catch {
    return {
      frameworksDetected: [],
      stateStoresDetected: [],
      appJsonStateKeys: [],
      devHooksAvailable: false,
      networkAssociations: [],
      note: 'Inspection unavailable.',
    };
  }
}

export async function createPageCheckpoint(
  wc: WebContents,
  tabId: string,
  label: string
): Promise<PageCheckpoint> {
  const bodyHtml = String((await wc.executeJavaScript('document.body?.innerHTML || ""')) ?? '');
  const cp: PageCheckpoint = {
    id: `cp-${Date.now().toString(36)}`,
    tabId,
    label: label || `Checkpoint ${checkpoints.length + 1}`,
    url: wc.getURL(),
    title: wc.getTitle(),
    bodyHtml,
    createdAt: new Date().toISOString(),
  };
  checkpoints.unshift(cp);
  return cp;
}

export async function restorePageCheckpoint(wc: WebContents, checkpointId: string): Promise<boolean> {
  const cp = checkpoints.find((c) => c.id === checkpointId);
  if (!cp) return false;
  await wc.executeJavaScript(`if (document.body) document.body.innerHTML = ${JSON.stringify(cp.bodyHtml)}`);
  return true;
}

export function exportTransactionsAsCode(
  tabId: string,
  format: 'css' | 'js' | 'json'
): string {
  const active = transactions.filter((t) => t.tabId === tabId && !t.undone);
  if (format === 'json') return JSON.stringify(active, null, 2);

  if (format === 'css') {
    const lines: string[] = ['/* Rosera Live Editor Pro — CSS Override Export */'];
    for (const tx of active) {
      for (const op of tx.ops) {
        if (op.propKind === 'style' && op.propName) {
          const kebab = op.propName.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          lines.push(`${op.selector} {\n  ${kebab}: ${op.afterValue} !important;\n}`);
        }
      }
    }
    return lines.join('\n\n');
  }

  const jsLines: string[] = ['// Rosera Live Editor Pro — Presentation Script'];
  for (const tx of [...active].reverse()) {
    for (const op of tx.ops) {
      if (op.opKind === 'prop') {
        if (op.propKind === 'text') {
          jsLines.push(`document.querySelector(${JSON.stringify(op.selector)})?.replaceChildren(${JSON.stringify(op.afterValue)});`);
        } else if (op.propKind === 'style' && op.propName) {
          jsLines.push(`(() => { const el = document.querySelector(${JSON.stringify(op.selector)}); if (el) el.style[${JSON.stringify(op.propName)}] = ${JSON.stringify(op.afterValue)}; })();`);
        } else if (op.propKind === 'attr' && op.propName) {
          jsLines.push(`document.querySelector(${JSON.stringify(op.selector)})?.setAttribute(${JSON.stringify(op.propName)}, ${JSON.stringify(op.afterValue)});`);
        }
      }
    }
  }
  return jsLines.join('\n');
}

export function computeExpiresAt(mode: OverridePersistenceMode, customMinutes?: number): number | undefined {
  const now = Date.now();
  if (mode === '5m') return now + 5 * 60_000;
  if (mode === '15m') return now + 15 * 60_000;
  if (mode === '30m') return now + 30 * 60_000;
  if (mode === '1h') return now + 60 * 60_000;
  if (mode === '24h') return now + 24 * 60 * 60_000;
  if (mode === 'custom' && customMinutes && customMinutes > 0) return now + customMinutes * 60_000;
  return undefined;
}

export async function extractEntityBinding(
  wc: WebContents,
  selector: string
): Promise<OverrideEntityBinding | undefined> {
  try {
    return (await wc.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return undefined;
      const entityAttrs = ['data-product-id', 'data-sku', 'data-entity-id', 'data-item-id', 'data-id', 'data-testid'];
      let cur = el;
      let steps = 0;
      while (cur && cur !== document.body && steps < 5) {
        for (const attr of entityAttrs) {
          const val = cur.getAttribute(attr);
          if (val) {
            const cls = Array.from(el.classList || []).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
            const childRel = cur === el ? '' : (cls || el.tagName.toLowerCase());
            return {
              entityId: val,
              dataAttrName: attr,
              dataAttrValue: val,
              componentSelector: '[' + attr + '="' + val.replace(/"/g, '\\"') + '"]',
              childRelativeSelector: childRel,
            };
          }
        }
        if (cur.id) {
          return {
            entityId: cur.id,
            componentSelector: '#' + CSS.escape(cur.id),
            childRelativeSelector: cur === el ? '' : el.tagName.toLowerCase(),
          };
        }
        cur = cur.parentElement;
        steps++;
      }
      return undefined;
    })()`)) as OverrideEntityBinding | undefined;
  } catch {
    return undefined;
  }
}

function buildEffectiveSelector(ov: LocalPageOverride): string {
  if (ov.entity?.componentSelector) {
    return ov.entity.childRelativeSelector
      ? `${ov.entity.componentSelector} ${ov.entity.childRelativeSelector}`
      : ov.entity.componentSelector;
  }
  return ov.selector;
}

export async function sweepExpiredOverrides(wc?: WebContents, tabId?: string): Promise<number> {
  const now = Date.now();
  const list = loadLocalOverrides();
  let removed = 0;
  const remaining: LocalPageOverride[] = [];

  for (const ov of list) {
    if (ov.expiresAt && ov.expiresAt <= now) {
      removed++;
      if (wc && !wc.isDestroyed() && ov.enabled) {
        await applyDomEdit(wc, tabId || ov.tabId || '', buildEffectiveSelector(ov), ov.propKind, ov.propName, ov.originalValue, 'live_dom', false);
      }
    } else {
      remaining.push(ov);
    }
  }
  if (removed > 0) saveLocalOverrides(remaining);
  return removed;
}

export async function toggleOverrideImmediate(
  wc: WebContents | undefined,
  tabId: string,
  id: string,
  enabled: boolean
): Promise<LocalPageOverride[]> {
  const list = loadLocalOverrides();
  const ov = list.find((o) => o.id === id);
  if (ov) {
    ov.enabled = enabled;
    ov.status = enabled ? 'active' : 'disabled';
    ov.effectiveValue = enabled ? ov.value : ov.originalValue;
    if (wc && !wc.isDestroyed()) {
      const targetSel = buildEffectiveSelector(ov);
      await applyDomEdit(
        wc,
        tabId,
        targetSel,
        ov.propKind,
        ov.propName,
        enabled ? ov.value : ov.originalValue,
        'live_dom',
        false
      );
    }
    saveLocalOverrides(list);
  }
  return list;
}

export function extendOverridePersistence(
  id: string,
  mode: OverridePersistenceMode,
  customMinutes?: number
): LocalPageOverride[] {
  const list = loadLocalOverrides();
  const ov = list.find((o) => o.id === id);
  if (ov) {
    ov.persistenceMode = mode;
    ov.expiresAt = computeExpiresAt(mode, customMinutes);
    if (ov.status === 'expired') ov.status = ov.enabled ? 'active' : 'disabled';
    saveLocalOverrides(list);
  }
  return list;
}

export function cleanupOverridesOnRefresh(tabId: string): void {
  const next = loadLocalOverrides().filter(
    (o) => !(o.persistenceMode === 'until_refresh' && (!o.tabId || o.tabId === tabId))
  );
  saveLocalOverrides(next);
}

export function cleanupOverridesOnTabClose(tabId: string): void {
  const next = loadLocalOverrides().filter(
    (o) => !(o.persistenceMode === 'until_tab_close' && o.tabId === tabId)
  );
  saveLocalOverrides(next);
}

export function cleanupOverridesOnBrowserClose(): void {
  const next = loadLocalOverrides().filter((o) => o.persistenceMode !== 'until_browser_close');
  saveLocalOverrides(next);
}

export async function activateScenario(wc: WebContents, tabId: string, scenarioId: string): Promise<number> {
  const sc = loadScenarios().find((s) => s.id === scenarioId);
  if (!sc) return 0;
  let applied = 0;
  for (const ov of sc.overrides) {
    upsertLocalOverride({ ...ov, enabled: true, status: 'active' });
    const res = await applyDomEdit(wc, tabId, buildEffectiveSelector(ov), ov.propKind, ov.propName, ov.value, 'live_dom', false);
    if (res.ok) applied++;
  }
  return applied;
}

export async function deactivateScenario(wc: WebContents, tabId: string, scenarioId: string): Promise<number> {
  const sc = loadScenarios().find((s) => s.id === scenarioId);
  if (!sc) return 0;
  let restored = 0;
  for (const ov of sc.overrides) {
    await toggleOverrideImmediate(wc, tabId, ov.id, false);
    restored++;
  }
  return restored;
}

export async function applyMatchingOverridesToPage(
  wc: WebContents,
  tabId: string,
  pageUrl: string,
  containerId?: string
): Promise<number> {
  await sweepExpiredOverrides(wc, tabId);
  const all = loadLocalOverrides();
  const overrides = all.filter((o) => {
    if (!o.enabled || o.status === 'expired') return false;
    if (o.scope === 'tab' && o.tabId && o.tabId !== tabId) return false;
    if (o.scope === 'container' && o.containerId && containerId && o.containerId !== containerId) return false;
    try {
      const u = new URL(pageUrl);
      if (o.scope === 'page' && o.urlPattern && pageUrl !== o.urlPattern) return false;
      if (o.domainPattern && !u.hostname.includes(o.domainPattern)) return false;
      if (o.urlPattern && o.scope !== 'page' && !pageUrl.includes(o.urlPattern)) return false;
      return true;
    } catch {
      return false;
    }
  });
  if (overrides.length === 0) return 0;

  let applied = 0;
  const resolvedRules: Array<LocalPageOverride & { resolvedSelector: string }> = [];
  for (const ov of overrides) {
    const sel = buildEffectiveSelector(ov);
    const res = await applyDomEdit(wc, tabId, sel, ov.propKind, ov.propName, ov.value, 'live_dom', false);
    if (res.ok) {
      applied++;
      if (res.originalValue !== undefined && res.originalValue !== ov.value) {
        ov.originalValue = res.originalValue;
      }
      ov.effectiveValue = ov.value;
      ov.status = 'active';
      ov.appliedCount = (ov.appliedCount || 0) + 1;
      ov.lastAppliedAt = new Date().toISOString();
      resolvedRules.push({ ...ov, resolvedSelector: sel });
    } else if (ov.entity?.entityId) {
      ov.status = 'unresolved';
    }
  }
  saveLocalOverrides(all);

  await wc
    .executeJavaScript(
      `(() => {
        if (window.__roseraOverrideObs) window.__roseraOverrideObs.disconnect();
        const rules = ${JSON.stringify(resolvedRules)};
        let rafPending = false;
        const reapply = () => {
          rafPending = false;
          if (window.__roseraApplyingEdit) return;
          window.__roseraApplyingEdit = true;
          const now = Date.now();
          try {
            for (const r of rules) {
              if (r.expiresAt && r.expiresAt <= now) continue;
              const matches = document.querySelectorAll(r.resolvedSelector);
              if (matches.length !== 1 && r.resolvedSelector.indexOf('#') === -1 && !r.entity) continue;
              const el = matches[0];
              if (!el) continue;
              if (r.propKind === 'text' && el.innerText !== r.value) el.innerText = r.value;
              else if (r.propKind === 'style' && el.style[r.propName] !== r.value) el.style[r.propName] = r.value;
              else if (r.propKind === 'attr' && el.getAttribute(r.propName) !== r.value) el.setAttribute(r.propName, r.value);
              else if (r.propKind === 'visible') {
                const want = r.value === 'hidden' || r.value === 'none' ? 'none' : '';
                if (el.style.display !== want) el.style.display = want;
              }
            }
          } finally {
            Promise.resolve().then(() => { window.__roseraApplyingEdit = false; });
          }
        };
        const obs = new MutationObserver(() => {
          if (window.__roseraApplyingEdit || rafPending) return;
          rafPending = true;
          setTimeout(reapply, 16);
        });
        if (document.body) obs.observe(document.body, { childList: true, subtree: true, characterData: true });
        window.__roseraOverrideObs = obs;

        // History API / SPA route change reapplication hook (install once)
        if (!window.__roseraSpaHooked) {
          window.__roseraSpaHooked = true;
          const origPush = history.pushState;
          const origReplace = history.replaceState;
          history.pushState = function () { const r = origPush.apply(this, arguments); setTimeout(reapply, 16); return r; };
          history.replaceState = function () { const r = origReplace.apply(this, arguments); setTimeout(reapply, 16); return r; };
          window.addEventListener('popstate', () => setTimeout(reapply, 16));
        }
      })()`
    )
    .catch(() => {});

  return applied;
}

export async function autoUpsertOverrideFromEdit(
  wc: WebContents,
  tabId: string,
  pageUrl: string,
  selector: string,
  propKind: DomPropKind,
  propName: string,
  originalValue: string,
  newValue: string,
  persistenceMode: OverridePersistenceMode = 'until_reset',
  scope: OverrideScope = 'domain',
  containerId?: string,
  preExtractedEntity?: OverrideEntityBinding
): Promise<LocalPageOverride> {
  let domainPattern = '';
  try {
    domainPattern = new URL(pageUrl).hostname;
  } catch {
    domainPattern = '';
  }

  const entity = preExtractedEntity ?? (await extractEntityBinding(wc, selector));
  const list = loadLocalOverrides();
  const existing = list.find(
    (o) =>
      o.propKind === propKind &&
      o.propName === propName &&
      ((entity?.entityId && o.entity?.entityId === entity.entityId && o.entity?.childRelativeSelector === entity.childRelativeSelector) ||
        (o.selector === selector && (!o.domainPattern || o.domainPattern === domainPattern)))
  );

  const initialOriginal = existing ? existing.originalValue : originalValue;
  const next: LocalPageOverride = existing
    ? {
        ...existing,
        enabled: true,
        status: 'active',
        value: newValue,
        effectiveValue: newValue,
        appliedCount: (existing.appliedCount || 0) + 1,
        lastAppliedAt: new Date().toISOString(),
        entity: existing.entity ?? entity,
      }
    : {
        id: `ov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${propName} (${entity?.entityId || selector})`,
        enabled: true,
        status: 'active',
        domainPattern,
        urlPattern: scope === 'page' ? pageUrl : '',
        selector,
        propKind,
        propName,
        originalValue: initialOriginal,
        value: newValue,
        effectiveValue: newValue,
        persistenceMode,
        expiresAt: computeExpiresAt(persistenceMode),
        scope,
        tabId,
        containerId,
        entity,
        appliedCount: 1,
        lastAppliedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };

  upsertLocalOverride(next);
  await applyMatchingOverridesToPage(wc, tabId, pageUrl, containerId);
  return next;
}

export async function handleNativeDomEditEvent(
  wc: WebContents,
  tabId: string,
  containerId: string | undefined,
  rawPayload: Record<string, unknown>
): Promise<LiveEditSyncEvent | null> {
  if (rawPayload.type !== 'dom_input') return null;
  const selector = String(rawPayload.selector || '');
  const propKind = (rawPayload.propKind as DomPropKind) || 'text';
  const propName = String(rawPayload.propName || 'innerText');
  const originalValue = String(rawPayload.originalValue ?? '');
  const newValue = String(rawPayload.newValue ?? '');
  const innerHTML = typeof rawPayload.innerHTML === 'string' ? rawPayload.innerHTML : undefined;
  const outerHTML = typeof rawPayload.outerHTML === 'string' ? rawPayload.outerHTML : undefined;
  const entity = (rawPayload.entity as OverrideEntityBinding | undefined) || undefined;
  if (!selector) return null;

  const pageUrl = wc.getURL();
  const prevTop = changeHistory[0];
  const sameAsLast =
    prevTop &&
    prevTop.tabId === tabId &&
    prevTop.selector === selector &&
    prevTop.propKind === propKind &&
    prevTop.propName === propName &&
    prevTop.newValue === newValue;

  if (!sameAsLast) {
    changeHistory.unshift({
      id: `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tabId,
      url: pageUrl,
      selector,
      propKind,
      propName,
      originalValue,
      newValue,
      mode: 'live_dom',
      timestamp: new Date().toISOString(),
      active: true,
    });
    if (changeHistory.length > 300) changeHistory.pop();

    transactions.unshift({
      id: `tx-${Date.now().toString(36)}`,
      tabId,
      label: `Native Edit ${propName} on ${selector}`,
      timestamp: new Date().toISOString(),
      undone: false,
      ops: [
        {
          selector,
          opKind: 'prop',
          propKind,
          propName,
          beforeValue: originalValue,
          afterValue: newValue,
        },
      ],
    });
  }

  await autoUpsertOverrideFromEdit(
    wc,
    tabId,
    pageUrl,
    selector,
    propKind,
    propName,
    originalValue,
    newValue,
    'until_reset',
    'domain',
    containerId,
    entity
  );

  return {
    tabId,
    selector,
    propKind,
    propName,
    originalValue,
    newValue,
    innerHTML,
    outerHTML,
    overrideCount: getActiveOverrideCountForTab(tabId, pageUrl),
    pageEditMode: isPageEditModeActive(tabId),
    source: 'native_dom',
  };
}

export function getActiveOverrideCountForTab(tabId: string, pageUrl?: string): number {
  const list = loadLocalOverrides().filter((o) => o.enabled && o.status === 'active');
  if (!pageUrl) return list.filter((o) => !o.tabId || o.tabId === tabId).length;
  let host = '';
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    host = '';
  }
  return list.filter((o) => {
    if (o.scope === 'tab' && o.tabId && o.tabId !== tabId) return false;
    if (o.scope === 'page' && o.urlPattern && o.urlPattern !== pageUrl) return false;
    if (o.domainPattern && host && !host.includes(o.domainPattern)) return false;
    return true;
  }).length;
}

async function restoreAndRemoveOverrides(
  wc: WebContents | undefined,
  tabId: string,
  predicate: (o: LocalPageOverride) => boolean
): Promise<number> {
  const list = loadLocalOverrides();
  const toRemove = list.filter(predicate);
  const remaining = list.filter((o) => !predicate(o));
  for (const ov of toRemove) {
    if (wc && !wc.isDestroyed() && ov.enabled) {
      await applyDomEdit(wc, tabId, buildEffectiveSelector(ov), ov.propKind, ov.propName, ov.originalValue, 'live_dom', false);
    }
    for (const c of changeHistory) {
      if (c.tabId === tabId && c.selector === ov.selector && c.propName === ov.propName) c.active = false;
    }
  }
  saveLocalOverrides(remaining);
  if (wc && !wc.isDestroyed()) {
    await applyMatchingOverridesToPage(wc, tabId, wc.getURL());
  }
  return toRemove.length;
}

export async function resetFieldOverride(
  wc: WebContents | undefined,
  tabId: string,
  selector: string,
  propKind: DomPropKind,
  propName: string
): Promise<number> {
  return restoreAndRemoveOverrides(
    wc,
    tabId,
    (o) => o.selector === selector && o.propKind === propKind && o.propName === propName
  );
}

export async function resetElementOverrides(
  wc: WebContents | undefined,
  tabId: string,
  selector: string
): Promise<number> {
  return restoreAndRemoveOverrides(wc, tabId, (o) => o.selector === selector);
}

export async function resetPageOverrides(
  wc: WebContents | undefined,
  tabId: string,
  pageUrl: string
): Promise<number> {
  let host = '';
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    host = '';
  }
  return restoreAndRemoveOverrides(wc, tabId, (o) => {
    if (o.urlPattern && o.urlPattern === pageUrl) return true;
    if (o.domainPattern && host && host.includes(o.domainPattern)) return true;
    return o.tabId === tabId;
  });
}

export async function resetTabOverrides(wc: WebContents | undefined, tabId: string): Promise<number> {
  if (wc && !wc.isDestroyed()) {
    await restoreOriginalPage(wc, tabId);
  }
  return restoreAndRemoveOverrides(wc, tabId, (o) => !o.tabId || o.tabId === tabId);
}

export async function resetAllOverrides(allViews: Map<string, { webContents: WebContents }>): Promise<number> {
  const list = loadLocalOverrides();
  for (const ov of list) {
    if (!ov.enabled) continue;
    const view = ov.tabId ? allViews.get(ov.tabId) : undefined;
    if (view && !view.webContents.isDestroyed()) {
      await applyDomEdit(view.webContents, ov.tabId || '', buildEffectiveSelector(ov), ov.propKind, ov.propName, ov.originalValue, 'live_dom', false);
    }
  }
  saveLocalOverrides([]);
  for (const c of changeHistory) c.active = false;
  for (const tx of transactions) tx.undone = true;
  return list.length;
}
