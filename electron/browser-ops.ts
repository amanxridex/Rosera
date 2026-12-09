import type { WebContents } from 'electron';
import { HTML_TO_MARKDOWN_JS } from './scraper';

export interface PageSnapshot {
  url: string;
  title: string;
  markdown: string;
  elements: string;
}

const SNAPSHOT_ELEMENTS_JS = `
(() => {
  const prev = document.querySelectorAll('[data-rosera-ref]');
  for (const el of prev) el.removeAttribute('data-rosera-ref');

  const candidates = Array.from(
    document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="link"]')
  );
  const lines = [];
  let idx = 1;
  for (const el of candidates) {
    if (idx > 80) break;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) continue;
    const ref = '@' + idx++;
    el.setAttribute('data-rosera-ref', ref);
    const tag = el.tagName.toLowerCase();
    const type = el.getAttribute('type') ? ' type=' + el.getAttribute('type') : '';
    const name = el.getAttribute('name') ? ' name=' + el.getAttribute('name') : '';
    const placeholder = el.getAttribute('placeholder') ? ' placeholder="' + el.getAttribute('placeholder') + '"' : '';
    const label = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('value') || '').trim().replace(/\\s+/g, ' ').slice(0, 70);
    const href = tag === 'a' && el.getAttribute('href') ? ' -> ' + el.getAttribute('href').slice(0, 60) : '';
    lines.push(ref + ' <' + tag + type + name + placeholder + '> ' + label + href);
  }
  return lines.join('\\n');
})();
`;

function resolveTargetExpr(target: string): string {
  const trimmed = target.trim();
  if (trimmed.startsWith('@')) {
    return `document.querySelector('[data-rosera-ref=' + ${JSON.stringify(trimmed)} + ']')`;
  }
  return `document.querySelector(${JSON.stringify(trimmed)})`;
}

export async function takeSnapshot(wc: WebContents): Promise<PageSnapshot> {
  const url = wc.getURL();
  const title = wc.getTitle();
  let markdown = '';
  let elements = '';
  try {
    markdown = String((await wc.executeJavaScript(HTML_TO_MARKDOWN_JS)) ?? '');
    elements = String((await wc.executeJavaScript(SNAPSHOT_ELEMENTS_JS)) ?? '');
  } catch {
    // ignore on non-scriptable pages
  }
  return { url, title, markdown, elements };
}

export async function clickTarget(wc: WebContents, target: string): Promise<string> {
  const expr = resolveTargetExpr(target);
  const clicked = await wc.executeJavaScript(`
    (() => {
      const el = ${expr};
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.click();
      return true;
    })();
  `);
  return clicked ? `Clicked ${target}` : `Element not found: ${target}`;
}

export async function fillTarget(wc: WebContents, target: string, value: string): Promise<string> {
  const expr = resolveTargetExpr(target);
  const filled = await wc.executeJavaScript(`
    (() => {
      const el = ${expr};
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })();
  `);
  return filled ? `Filled ${target}` : `Input not found: ${target}`;
}

export async function selectOption(wc: WebContents, target: string, value: string): Promise<string> {
  const expr = resolveTargetExpr(target);
  const selected = await wc.executeJavaScript(`
    (() => {
      const el = ${expr};
      if (!el || el.tagName !== 'SELECT') return false;
      const opt = Array.from(el.options).find((o) => o.value === ${JSON.stringify(value)} || o.text.trim() === ${JSON.stringify(value)});
      if (!opt) return false;
      el.value = opt.value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })();
  `);
  return selected ? `Selected "${value}" on ${target}` : `Option/select not found: ${target}`;
}

export async function pressKey(wc: WebContents, key: string, target?: string): Promise<string> {
  if (target) {
    const expr = resolveTargetExpr(target);
    await wc.executeJavaScript(`${expr}?.focus()`).catch(() => {});
  }
  wc.sendInputEvent({ type: 'keyDown', keyCode: key });
  wc.sendInputEvent({ type: 'keyUp', keyCode: key });
  return `Pressed key ${key}`;
}

export async function waitForSelector(
  wc: WebContents,
  selector: string,
  timeoutSec = 8
): Promise<string> {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const found = await wc
      .executeJavaScript(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)
      .catch(() => false);
    if (found) return `Found ${selector}`;
    await new Promise((r) => setTimeout(r, 250));
  }
  return `Timed out waiting for ${selector}`;
}

export async function evaluateJS(wc: WebContents, code: string): Promise<string> {
  try {
    const res = await wc.executeJavaScript(code);
    return typeof res === 'string' ? res : JSON.stringify(res, null, 2) ?? String(res);
  } catch (err) {
    return `Error: ${String(err)}`;
  }
}
