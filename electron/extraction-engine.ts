import { app, BrowserWindow, type WebContents } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatasetExportFormat,
  ExtractionField,
  ExtractionJobProgress,
  ExtractionQualityStats,
  ExtractionRunRecord,
  ExtractionTemplate,
  PageStructureReport,
  TransformRule,
  VisualSelectionResult,
} from './extraction-types';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================================
// 1. Deterministic Website Structure Intelligence
// ============================================================================
export async function analyzePageStructure(wc: WebContents): Promise<PageStructureReport> {
  const res = (await wc.executeJavaScript(`
    (() => {
      const regions = [];
      for (const tag of ['main', 'nav', 'header', 'footer', 'aside', 'article']) {
        if (document.querySelector(tag)) regions.push(tag);
      }

      // Detect repeating containers by parent > child tag+class signature
      const groupMap = new Map();
      for (const el of document.querySelectorAll('ul, ol, section, div, tbody, main')) {
        if (el.children.length < 3) continue;
        const sigCounts = new Map();
        for (const child of Array.from(el.children)) {
          const cls = Array.from(child.classList || []).filter(c => c && !/^css-|^sc-/.test(c)).slice(0, 2).join('.');
          const sig = child.tagName.toLowerCase() + (cls ? '.' + cls : '');
          if (!sigCounts.has(sig)) sigCounts.set(sig, []);
          sigCounts.get(sig).push(child);
        }
        for (const [sig, list] of sigCounts.entries()) {
          if (list.length >= 3 && !groupMap.has(sig)) {
            const sample = (list[0].innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 90);
            if (sample) {
              groupMap.set(sig, {
                selector: sig,
                count: list.length,
                sampleText: sample,
                tag: list[0].tagName.toLowerCase(),
              });
            }
          }
        }
      }

      const tables = Array.from(document.querySelectorAll('table')).slice(0, 15).map((tbl, idx) => {
        const headerRow = tbl.querySelector('thead tr') || tbl.querySelector('tr');
        const headers = Array.from(headerRow ? headerRow.querySelectorAll('th, td') : [])
          .map(th => (th.innerText || '').trim().slice(0, 40))
          .filter(Boolean);
        const rows = tbl.querySelectorAll('tr').length;
        const cols = headers.length || (tbl.querySelector('tr')?.children.length ?? 0);
        const sel = tbl.id ? '#' + CSS.escape(tbl.id) : 'table:nth-of-type(' + (idx + 1) + ')';
        return { selector: sel, rows, cols, headers };
      });

      const ogTags = {};
      for (const m of document.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')) {
        const k = m.getAttribute('property') || m.getAttribute('name');
        const v = m.getAttribute('content');
        if (k && v) ogTags[k] = v;
      }

      const paginationHints = [];
      for (const a of document.querySelectorAll('a, button')) {
        const txt = (a.innerText || a.getAttribute('aria-label') || '').trim().toLowerCase();
        if (/^(next|next page|›|»|>)$/.test(txt) || a.getAttribute('rel') === 'next') {
          const cls = Array.from(a.classList || []).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
          paginationHints.push({
            mode: 'next_button',
            selector: a.id ? '#' + CSS.escape(a.id) : a.tagName.toLowerCase() + cls,
            label: (a.innerText || 'Next').trim().slice(0, 30),
          });
          break;
        }
        if (/load more|show more|view more/.test(txt)) {
          const cls = Array.from(a.classList || []).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
          paginationHints.push({
            mode: 'load_more',
            selector: a.id ? '#' + CSS.escape(a.id) : a.tagName.toLowerCase() + cls,
            label: (a.innerText || 'Load More').trim().slice(0, 30),
          });
          break;
        }
      }

      return {
        url: location.href,
        title: document.title,
        regions,
        repeatingContainers: Array.from(groupMap.values()).slice(0, 15),
        tables,
        forms: document.querySelectorAll('form').length,
        lists: document.querySelectorAll('ul, ol').length,
        jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
        ogTags,
        paginationHints,
      };
    })()
  `)) as PageStructureReport;

  return res;
}

// ============================================================================
// 2. Interactive Visual Element & Repeating Group Selector
// ============================================================================
export async function runVisualSelector(wc: WebContents): Promise<VisualSelectionResult> {
  try {
    wc.focus();
    const res = await wc.executeJavaScript(
      `(() => new Promise((resolve) => {
        if (window.__roseraVisualStop) window.__roseraVisualStop();

        const root = document.body || document.documentElement;
        const bar = document.createElement('div');
        bar.innerHTML = 'Rosera Visual Extractor — Click element · <b>↑/↓</b> Parent/Child · <b>Enter</b> Confirm · <b>Esc</b> Cancel';
        Object.assign(bar.style, {
          position: 'fixed',
          top: '12px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: '2147483647',
          padding: '7px 14px',
          borderRadius: '999px',
          background: '#ff3b9a',
          color: '#ffffff',
          fontSize: '12px',
          fontFamily: 'system-ui, sans-serif',
          boxShadow: '0 6px 20px rgba(255, 59, 154, 0.35)',
          pointerEvents: 'none',
        });

        const hoverBox = document.createElement('div');
        Object.assign(hoverBox.style, {
          position: 'fixed',
          pointerEvents: 'none',
          zIndex: '2147483646',
          border: '2px solid #ff3b9a',
          background: 'rgba(255, 59, 154, 0.14)',
          borderRadius: '6px',
          display: 'none',
        });

        const badge = document.createElement('div');
        Object.assign(badge.style, {
          position: 'absolute',
          top: '-22px',
          left: '0',
          padding: '2px 7px',
          borderRadius: '5px',
          background: '#ff3b9a',
          color: '#fff',
          fontSize: '11px',
          fontWeight: '600',
          whiteSpace: 'nowrap',
        });
        hoverBox.appendChild(badge);
        root.appendChild(hoverBox);
        root.appendChild(bar);

        let currentEl = null;

        const buildSel = (el) => {
          if (!el || el.nodeType !== 1) return '';
          if (el.id && !/\\d{5,}/.test(el.id)) return '#' + CSS.escape(el.id);
          const tag = el.tagName.toLowerCase();
          const cls = Array.from(el.classList || []).filter(c => c && !/^css-|^sc-/.test(c)).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
          return tag + cls;
        };

        const highlight = (el) => {
          if (!el || el === hoverBox || el === bar || hoverBox.contains(el)) return;
          currentEl = el;
          const r = el.getBoundingClientRect();
          const sel = buildSel(el);
          const matches = sel ? document.querySelectorAll(sel).length : 1;
          hoverBox.style.display = 'block';
          hoverBox.style.left = r.left + 'px';
          hoverBox.style.top = r.top + 'px';
          hoverBox.style.width = r.width + 'px';
          hoverBox.style.height = r.height + 'px';
          badge.textContent = sel + ' (' + matches + ' matches)';
        };

        const cleanup = () => {
          document.removeEventListener('mousemove', onMove, true);
          document.removeEventListener('pointerdown', onPick, true);
          document.removeEventListener('click', blockClick, true);
          document.removeEventListener('keydown', onKey, true);
          hoverBox.remove();
          bar.remove();
          delete window.__roseraVisualStop;
        };

        window.__roseraVisualStop = () => {
          cleanup();
          resolve({ ok: true, cancelled: true });
        };

        const finishWith = (el) => {
          const sel = buildSel(el);
          const matchCount = sel ? document.querySelectorAll(sel).length : 1;
          const sampleFields = [];
          const seenNames = new Set();

          const addField = (name, subSel, type) => {
            if (seenNames.has(name)) return;
            seenNames.add(name);
            sampleFields.push({
              id: 'fld-' + Math.random().toString(36).slice(2, 7),
              name,
              selector: subSel,
              fallbackSelectors: [],
              type,
              dataType: type === 'href' || type === 'src' ? 'url' : 'string',
              transforms: [{ id: 'tr-1', op: 'trim', enabled: true }],
            });
          };

          const titleEl = el.querySelector('h1, h2, h3, h4, [class*="title"], [class*="name"]');
          if (titleEl) addField('title', buildSel(titleEl), 'text');
          const priceEl = el.querySelector('[class*="price"], [data-price]');
          if (priceEl) addField('price', buildSel(priceEl), 'text');
          const linkEl = el.tagName === 'A' ? el : el.querySelector('a[href]');
          if (linkEl) addField('url', el.tagName === 'A' ? ':scope' : buildSel(linkEl), 'href');
          const imgEl = el.tagName === 'IMG' ? el : el.querySelector('img[src]');
          if (imgEl) addField('image', el.tagName === 'IMG' ? ':scope' : buildSel(imgEl), 'src');
          if (sampleFields.length === 0) {
            addField('value', ':scope', 'text');
          }

          cleanup();
          resolve({
            ok: true,
            cancelled: false,
            containerSelector: sel,
            itemSelector: sel,
            matchCount,
            sampleFields,
          });
        };

        const onMove = (e) => {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          if (el) highlight(el);
        };

        const blockClick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        };

        const onPick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          const el = currentEl || document.elementFromPoint(e.clientX, e.clientY);
          if (el) finishWith(el);
        };

        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            cleanup();
            resolve({ ok: true, cancelled: true });
          } else if (e.key === 'ArrowUp' && currentEl?.parentElement) {
            e.preventDefault();
            highlight(currentEl.parentElement);
          } else if (e.key === 'ArrowDown' && currentEl?.firstElementChild) {
            e.preventDefault();
            highlight(currentEl.firstElementChild);
          } else if (e.key === 'Enter' && currentEl) {
            e.preventDefault();
            finishWith(currentEl);
          }
        };

        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('pointerdown', onPick, true);
        document.addEventListener('click', blockClick, true);
        document.addEventListener('keydown', onKey, true);
      }))()`,
      true
    );
    return res as VisualSelectionResult;
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

// ============================================================================
// 3. Data Transformation & Cleaning Pipeline
// ============================================================================
export function applyTransformRule(val: unknown, rule: TransformRule, baseUrl: string): unknown {
  if (!rule.enabled) return val;
  let str = val === null || val === undefined ? '' : String(val);

  switch (rule.op) {
    case 'trim':
      return str.trim();
    case 'normalise':
      return str.replace(/\s+/g, ' ').trim();
    case 'strip_html':
      return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    case 'decode_entities':
      return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ');
    case 'replace':
      return str.split(rule.arg1 || '').join(rule.arg2 || '');
    case 'regex': {
      try {
        const re = new RegExp(rule.arg1 || '', 'i');
        const m = str.match(re);
        return m ? (m[1] ?? m[0]) : str;
      } catch {
        return str;
      }
    }
    case 'to_number':
    case 'currency_to_number': {
      const cleaned = str.replace(/[^0-9.-]/g, '');
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : str;
    }
    case 'parse_date': {
      const d = Date.parse(str);
      return Number.isNaN(d) ? str : new Date(d).toISOString();
    }
    case 'absolute_url': {
      try {
        return new URL(str, baseUrl).toString();
      } catch {
        return str;
      }
    }
    default:
      return str;
  }
}

export function cleanAndDeduplicateRecords(
  records: Array<Record<string, unknown>>,
  fields: ExtractionField[],
  baseUrl: string,
  dedupeKey?: string
): { records: Array<Record<string, unknown>>; stats: ExtractionQualityStats } {
  const transformed: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  let duplicateRecords = 0;
  let completeRecords = 0;
  let incompleteRecords = 0;

  for (const raw of records) {
    const row: Record<string, unknown> = { ...raw };
    let missingAny = false;

    for (const f of fields) {
      let val = row[f.name];
      if ((val === undefined || val === null || val === '') && f.defaultValue !== undefined) {
        val = f.defaultValue;
      }
      for (const tr of f.transforms) {
        val = applyTransformRule(val, tr, baseUrl);
      }
      if (val === undefined || val === null || val === '') missingAny = true;
      row[f.name] = val ?? '';
    }

    const dedupeVal = dedupeKey
      ? String(row[dedupeKey] ?? '')
      : JSON.stringify(fields.map((f) => row[f.name]));
    if (seen.has(dedupeVal)) {
      duplicateRecords += 1;
      continue;
    }
    seen.add(dedupeVal);
    if (missingAny) incompleteRecords += 1;
    else completeRecords += 1;
    transformed.push(row);
  }

  return {
    records: transformed,
    stats: {
      totalRecords: transformed.length,
      completeRecords,
      incompleteRecords,
      duplicateRecords,
      failedPages: 0,
    },
  };
}

// ============================================================================
// 4. Shared Extraction Execution (Single Page, Pagination, Nested, Batch)
// ============================================================================
export async function extractFromWebContents(
  wc: WebContents,
  template: ExtractionTemplate
): Promise<Array<Record<string, unknown>>> {
  const url = wc.getURL();
  if (template.waitSelector?.trim()) {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const ok = await wc
        .executeJavaScript(`Boolean(document.querySelector(${JSON.stringify(template.waitSelector)}))`)
        .catch(() => false);
      if (ok) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  const rawRows = (await wc.executeJavaScript(`
    (() => {
      const containerSel = ${JSON.stringify(template.containerSelector || 'body')};
      const fields = ${JSON.stringify(template.fields)};

      const findInContainer = (root, sel, fallbacks) => {
        if (!sel || sel === ':scope') return root;
        for (const s of [sel, ...(fallbacks || [])]) {
          try {
            const found = root.querySelector(s);
            if (found) return found;
          } catch {}
        }
        return null;
      };

      const extractVal = (el, f) => {
        if (!el) return '';
        switch (f.type) {
          case 'text': return (el.innerText || el.textContent || '').trim();
          case 'raw_text': return el.textContent || '';
          case 'inner_html': return el.innerHTML || '';
          case 'outer_html': return el.outerHTML || '';
          case 'attr': return el.getAttribute(f.attrName || 'data-value') || '';
          case 'href': return el.href || el.getAttribute('href') || '';
          case 'src': return el.src || el.getAttribute('src') || '';
          case 'video_src': return el.currentSrc || el.src || el.querySelector('source')?.src || '';
          case 'doc_url': return el.href || el.getAttribute('href') || '';
          case 'computed_css': return getComputedStyle(el).getPropertyValue(f.cssProp || 'color');
          case 'json': {
            try { return JSON.parse(el.textContent || '{}'); } catch { return el.textContent || ''; }
          }
          case 'list':
            return Array.from(el.querySelectorAll('li')).map(li => (li.innerText || '').trim());
          case 'table':
            return Array.from(el.querySelectorAll('tr')).map(tr =>
              Array.from(tr.querySelectorAll('th, td')).map(td => (td.innerText || '').trim())
            );
          default:
            return (el.innerText || '').trim();
        }
      };

      const containers = Array.from(document.querySelectorAll(containerSel));
      return containers.slice(0, 500).map((c) => {
        const row = { _sourceUrl: location.href };
        for (const f of fields) {
          const el = findInContainer(c, f.selector, f.fallbackSelectors);
          row[f.name] = extractVal(el, f);
        }
        return row;
      });
    })()
  `)) as Array<Record<string, unknown>>;

  const cleaned = cleanAndDeduplicateRecords(
    rawRows,
    template.fields,
    url,
    template.pagination.deduplicateBy
  );
  return cleaned.records;
}

const activeJobs = new Map<string, { cancelled: boolean; paused: boolean }>();

export function cancelExtractionJob(jobId: string): void {
  const j = activeJobs.get(jobId);
  if (j) j.cancelled = true;
}

export function pauseExtractionJob(jobId: string, paused: boolean): void {
  const j = activeJobs.get(jobId);
  if (j) j.paused = paused;
}

export async function runExtractionJob(
  template: ExtractionTemplate,
  options: {
    targetWc?: WebContents | null;
    batchUrls?: string[];
    concurrency?: number;
    maxPagesOverride?: number;
  },
  onProgress: (prog: ExtractionJobProgress) => void
): Promise<ExtractionJobProgress> {
  const jobId = uid('extjob');
  const start = Date.now();
  const ctrl = { cancelled: false, paused: false };
  activeJobs.set(jobId, ctrl);

  const prog: ExtractionJobProgress = {
    jobId,
    templateName: template.name,
    status: 'running',
    pagesProcessed: 0,
    recordsExtracted: 0,
    successfulPages: 0,
    failedPages: 0,
    duplicateCount: 0,
    currentUrl: options.targetWc?.getURL() || '',
    elapsedMs: 0,
    records: [],
    logs: [],
  };

  const emit = () => {
    prog.elapsedMs = Date.now() - start;
    prog.recordsExtracted = prog.records.length;
    onProgress({ ...prog, records: [...prog.records], logs: [...prog.logs] });
  };
  emit();

  const maxPages = options.maxPagesOverride ?? Math.max(1, template.pagination.maxPages || 1);
  const maxRecords = Math.max(1, template.pagination.maxRecords || 500);

  const waitIfPaused = async () => {
    while (ctrl.paused && !ctrl.cancelled) {
      prog.status = 'paused';
      emit();
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!ctrl.cancelled) prog.status = 'running';
  };

  try {
    if (options.batchUrls && options.batchUrls.length > 0) {
      const urls = options.batchUrls.filter((u) => u.startsWith('http://') || u.startsWith('https://'));
      const concurrency = Math.max(1, Math.min(5, options.concurrency ?? 3));

      for (let i = 0; i < urls.length && !ctrl.cancelled && prog.records.length < maxRecords; i += concurrency) {
        await waitIfPaused();
        const chunk = urls.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async (url) => {
            if (ctrl.cancelled) return;
            const win = new BrowserWindow({
              show: false,
              width: 1280,
              height: 800,
              webPreferences: { contextIsolation: true, nodeIntegration: false },
            });
            try {
              prog.currentUrl = url;
              await Promise.race([
                win.loadURL(url),
                new Promise((_, rej) => setTimeout(() => rej(new Error('Navigation timeout')), 15000)),
              ]);
              const rows = await extractFromWebContents(win.webContents, template);
              prog.records.push(...rows.slice(0, maxRecords - prog.records.length));
              prog.successfulPages += 1;
              prog.logs.push(`OK ${url} (+${rows.length} rows)`);
            } catch (err) {
              prog.failedPages += 1;
              prog.logs.push(`FAIL ${url}: ${String(err)}`);
            } finally {
              prog.pagesProcessed += 1;
              if (!win.isDestroyed()) win.close();
              emit();
            }
          })
        );
      }
    } else if (options.targetWc) {
      const wc = options.targetWc;
      for (let pageIdx = 0; pageIdx < maxPages && !ctrl.cancelled && prog.records.length < maxRecords; pageIdx++) {
        await waitIfPaused();
        if (ctrl.cancelled) break;

        prog.currentUrl = wc.getURL();
        const rows = await extractFromWebContents(wc, template);
        prog.records.push(...rows.slice(0, maxRecords - prog.records.length));
        prog.pagesProcessed += 1;
        prog.successfulPages += 1;
        prog.logs.push(`Page ${pageIdx + 1}: extracted ${rows.length} records`);
        emit();

        if (pageIdx + 1 >= maxPages || prog.records.length >= maxRecords) break;

        // Pagination step
        const pMode = template.pagination.mode;
        if (pMode === 'none') break;
        if (pMode === 'infinite_scroll') {
          await wc.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)');
        } else if ((pMode === 'next_button' || pMode === 'load_more') && template.pagination.selector) {
          const clicked = await wc.executeJavaScript(`
            (() => {
              const btn = document.querySelector(${JSON.stringify(template.pagination.selector)});
              if (!btn || btn.disabled) return false;
              btn.click();
              return true;
            })()
          `);
          if (!clicked) {
            prog.logs.push('Pagination stopped: next/load-more button not found or disabled.');
            break;
          }
        } else if (pMode === 'url_pattern' && template.pagination.urlPattern) {
          const nextUrl = template.pagination.urlPattern.replace('{{page}}', String(pageIdx + 2));
          await wc.loadURL(nextUrl).catch(() => {});
        }
        await new Promise((r) => setTimeout(r, Math.max(200, template.pagination.delayMs || 800)));
      }
    }

    // Optional Nested Multi-Level Extraction (Directory -> Detail page)
    if (template.nested?.enabled && template.nested.linkField && !ctrl.cancelled) {
      const linkField = template.nested.linkField;
      const subTpl: ExtractionTemplate = {
        ...template,
        containerSelector: template.nested.containerSelector || 'body',
        fields: template.nested.fields,
        pagination: { ...template.pagination, mode: 'none', maxPages: 1 },
        nested: undefined,
      };
      for (const rec of prog.records.slice(0, 25)) {
        if (ctrl.cancelled) break;
        const link = String(rec[linkField] ?? '');
        if (!link.startsWith('http')) continue;
        if (template.nested.domainRestriction && !link.includes(template.nested.domainRestriction)) {
          continue;
        }
        const win = new BrowserWindow({
          show: false,
          width: 1280,
          height: 800,
          webPreferences: { contextIsolation: true, nodeIntegration: false },
        });
        try {
          await win.loadURL(link);
          const subRows = await extractFromWebContents(win.webContents, subTpl);
          rec._nested = subRows[0] ?? {};
        } catch {
          rec._nestedError = 'Failed to fetch detail page';
        } finally {
          if (!win.isDestroyed()) win.close();
        }
      }
    }

    prog.status = ctrl.cancelled ? 'cancelled' : 'completed';
  } catch (err) {
    prog.status = ctrl.cancelled ? 'cancelled' : 'failed';
    prog.logs.push(`Error: ${String(err)}`);
  } finally {
    activeJobs.delete(jobId);
    emit();
    if (prog.records.length > 0) {
      saveExtractionRun({
        id: uid('run'),
        templateId: template.id,
        templateName: template.name,
        url: prog.currentUrl,
        ranAt: new Date().toISOString(),
        durationMs: prog.elapsedMs,
        recordCount: prog.records.length,
        duplicateCount: prog.duplicateCount,
        records: prog.records,
      });
    }
  }

  return prog;
}

// ============================================================================
// 5. Universal Dataset Export Engine (including SQLite & Excel XLSX via Python stdlib)
// ============================================================================
export async function exportDatasetToFile(
  records: Array<Record<string, unknown>>,
  format: DatasetExportFormat,
  filePath: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cols = Array.from(new Set(records.flatMap((r) => Object.keys(r))));

    if (format === 'json') {
      fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
      return { ok: true };
    }
    if (format === 'jsonl') {
      fs.writeFileSync(filePath, records.map((r) => JSON.stringify(r)).join('\n'), 'utf8');
      return { ok: true };
    }
    if (format === 'csv' || format === 'tsv') {
      const sep = format === 'tsv' ? '\t' : ',';
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        cols.map(esc).join(sep),
        ...records.map((r) => cols.map((c) => esc(r[c])).join(sep)),
      ];
      fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
      return { ok: true };
    }
    if (format === 'markdown') {
      const header = `| ${cols.join(' | ')} |`;
      const sep = `| ${cols.map(() => '---').join(' | ')} |`;
      const rows = records.map(
        (r) => `| ${cols.map((c) => String(r[c] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`
      );
      fs.writeFileSync(filePath, [header, sep, ...rows].join('\n'), 'utf8');
      return { ok: true };
    }
    if (format === 'html') {
      const escHtml = (s: unknown) =>
        String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const ths = cols.map((c) => `<th>${escHtml(c)}</th>`).join('');
      const trs = records
        .map((r) => `<tr>${cols.map((c) => `<td>${escHtml(r[c])}</td>`).join('')}</tr>`)
        .join('\n');
      fs.writeFileSync(
        filePath,
        `<!doctype html><html><body><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`,
        'utf8'
      );
      return { ok: true };
    }
    if (format === 'xml') {
      const escXml = (s: unknown) =>
        String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const items = records
        .map(
          (r) =>
            `  <record>\n${cols.map((c) => `    <${c}>${escXml(r[c])}</${c}>`).join('\n')}\n  </record>`
        )
        .join('\n');
      fs.writeFileSync(filePath, `<?xml version="1.0" encoding="UTF-8"?>\n<dataset>\n${items}\n</dataset>`, 'utf8');
      return { ok: true };
    }

    if (format === 'sqlite') {
      const pyScript = `
import json, sqlite3, sys
payload = json.loads(sys.stdin.read())
db_path = payload["path"]
cols = payload["cols"]
rows = payload["rows"]
conn = sqlite3.connect(db_path)
cur = conn.cursor()
cur.execute("DROP TABLE IF EXISTS extracted_data")
col_defs = ", ".join([f'"{c}" TEXT' for c in cols]) or '"value" TEXT'
cur.execute(f"CREATE TABLE extracted_data ({col_defs})")
placeholders = ", ".join(["?" for _ in cols])
for r in rows:
    cur.execute(f"INSERT INTO extracted_data VALUES ({placeholders})", [str(r.get(c, "")) for c in cols])
conn.commit()
conn.close()
`;
      await runPythonHelper(pyScript, { path: filePath, cols, rows: records });
      return { ok: true };
    }

    if (format === 'xlsx') {
      const pyScript = `
import json, sys, zipfile, html
payload = json.loads(sys.stdin.read())
out_path = payload["path"]
cols = payload["cols"]
rows = payload["rows"]

def col_letter(idx):
    s = ""
    while idx >= 0:
        s = chr(65 + (idx % 26)) + s
        idx = idx // 26 - 1
    return s

sheet_rows = [cols] + [[str(r.get(c, "")) for c in cols] for r in rows]
xml_rows = []
for r_idx, row in enumerate(sheet_rows, 1):
    cells = []
    for c_idx, val in enumerate(row):
        ref = f"{col_letter(c_idx)}{r_idx}"
        cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{html.escape(val)}</t></is></c>')
    xml_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

sheet_xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + "".join(xml_rows) + '</sheetData></worksheet>'
workbook_xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dataset" sheetId="1" r:id="rId1"/></sheets></workbook>'
rels_xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
wb_rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
ct_xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'

with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", ct_xml)
    z.writestr("_rels/.rels", rels_xml)
    z.writestr("xl/workbook.xml", workbook_xml)
    z.writestr("xl/_rels/workbook.xml.rels", wb_rels)
    z.writestr("xl/worksheets/sheet1.xml", sheet_xml)
`;
      await runPythonHelper(pyScript, { path: filePath, cols, rows: records });
      return { ok: true };
    }

    return { ok: false, error: `Unsupported format: ${format}` };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

function runPythonHelper(script: string, inputObj: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const py = spawn('python', ['-c', script], { stdio: ['pipe', 'pipe', 'pipe'] });
    let errText = '';
    py.stderr.on('data', (c) => (errText += c.toString('utf8')));
    py.on('error', reject);
    py.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errText || `Python exited with code ${code}`));
    });
    py.stdin.write(JSON.stringify(inputObj));
    py.stdin.end();
  });
}

// ============================================================================
// 6. Template Library & Run History Persistence
// ============================================================================
function getTemplatesPath(): string {
  return path.join(app.getPath('userData'), 'rosera-extraction-templates.json');
}

function getRunsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-extraction-runs.json');
}

export function loadExtractionTemplates(): ExtractionTemplate[] {
  try {
    const p = getTemplatesPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as ExtractionTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveExtractionTemplate(tpl: ExtractionTemplate): ExtractionTemplate[] {
  const all = loadExtractionTemplates();
  const updated: ExtractionTemplate = {
    ...tpl,
    schemaVersion: '1.0',
    updatedAt: new Date().toISOString(),
  };
  const idx = all.findIndex((t) => t.id === tpl.id);
  if (idx >= 0) all[idx] = updated;
  else all.unshift(updated);

  try {
    fs.writeFileSync(getTemplatesPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return all;
}

export function deleteExtractionTemplate(id: string): ExtractionTemplate[] {
  const next = loadExtractionTemplates().filter((t) => t.id !== id);
  try {
    fs.writeFileSync(getTemplatesPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return next;
}

export function loadExtractionRuns(): ExtractionRunRecord[] {
  try {
    const p = getRunsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as ExtractionRunRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveExtractionRun(run: ExtractionRunRecord): void {
  const all = [run, ...loadExtractionRuns()].slice(0, 50);
  try {
    fs.writeFileSync(getRunsPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
}
