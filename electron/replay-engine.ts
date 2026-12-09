import { app, net, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssertionResult,
  AssertionRule,
  BodyMode,
  HttpMethod,
  KeyValueRow,
  RedirectHop,
  ReplayCollection,
  ReplayEnvironment,
  ReplayHistoryItem,
  ReplayRequest,
  ReplayResponse,
  ReplayStoreData,
} from './replay-types';

const activeExecutions = new Map<string, () => void>();

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'rosera-replay.json');
}

export function loadReplayStore(): ReplayStoreData {
  const defaultStore: ReplayStoreData = {
    history: [],
    collections: [
      {
        id: 'col-default',
        name: 'Saved Requests',
        folders: [],
        requests: [],
      },
    ],
    environments: [
      {
        id: 'env-default',
        name: 'Default',
        variables: [
          { id: 'v-1', key: 'base_url', value: 'https://httpbin.org', enabled: true },
        ],
      },
    ],
    activeEnvironmentId: 'env-default',
  };

  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return defaultStore;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<ReplayStoreData>;
    return {
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 100) : [],
      collections:
        Array.isArray(parsed.collections) && parsed.collections.length > 0
          ? parsed.collections
          : defaultStore.collections,
      environments:
        Array.isArray(parsed.environments) && parsed.environments.length > 0
          ? parsed.environments
          : defaultStore.environments,
      activeEnvironmentId: parsed.activeEnvironmentId ?? defaultStore.activeEnvironmentId,
    };
  } catch {
    return defaultStore;
  }
}

export function saveReplayStore(data: ReplayStoreData): void {
  try {
    const trimmed: ReplayStoreData = {
      ...data,
      history: data.history.slice(0, 100),
    };
    fs.writeFileSync(getStorePath(), JSON.stringify(trimmed, null, 2), 'utf8');
  } catch {
    // ignore disk write errors
  }
}

export function resolveVars(input: string, env?: ReplayEnvironment | null): string {
  if (!input || !env) return input;
  const map = new Map<string, string>();
  for (const row of env.variables) {
    if (row.enabled && row.key.trim()) {
      map.set(row.key.trim(), row.value);
    }
  }
  return input.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (match, name) => {
    return map.has(name) ? map.get(name)! : match;
  });
}

function getJsonPath(obj: unknown, pathStr: string): { found: boolean; value: unknown } {
  if (obj === null || obj === undefined) return { found: false, value: undefined };
  const parts = pathStr.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object') return { found: false, value: undefined };
    const record = cur as Record<string, unknown>;
    if (!(part in record)) return { found: false, value: undefined };
    cur = record[part];
  }
  return { found: true, value: cur };
}

export function evaluateAssertions(
  rules: AssertionRule[],
  statusCode: number | null,
  durationMs: number,
  headers: Record<string, string>,
  bodyText: string
): AssertionResult[] {
  let parsedJson: unknown = undefined;
  let jsonParsed = false;
  try {
    parsedJson = JSON.parse(bodyText);
    jsonParsed = true;
  } catch {
    jsonParsed = false;
  }

  const lowerHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) {
    lowerHeaders.set(k.toLowerCase(), v);
  }

  return rules
    .filter((r) => r.enabled)
    .map((rule): AssertionResult => {
      if (rule.type === 'status') {
        const expected = Number(rule.expected);
        const passed = statusCode !== null && statusCode === expected;
        return {
          id: rule.id,
          label: `Status == ${rule.expected}`,
          passed,
          actual: String(statusCode ?? 'none'),
        };
      }
      if (rule.type === 'maxTime') {
        const max = Number(rule.expected);
        const passed = Number.isFinite(max) && durationMs <= max;
        return {
          id: rule.id,
          label: `Time <= ${rule.expected}ms`,
          passed,
          actual: `${durationMs}ms`,
        };
      }
      if (rule.type === 'headerExists') {
        const key = rule.target.trim().toLowerCase();
        const val = lowerHeaders.get(key);
        return {
          id: rule.id,
          label: `Header "${rule.target}" exists`,
          passed: val !== undefined,
          actual: val ?? 'missing',
        };
      }
      if (rule.type === 'jsonFieldExists') {
        const res = jsonParsed ? getJsonPath(parsedJson, rule.target) : { found: false, value: undefined };
        return {
          id: rule.id,
          label: `JSON "${rule.target}" exists`,
          passed: res.found,
          actual: res.found ? JSON.stringify(res.value) : 'missing',
        };
      }
      if (rule.type === 'jsonEquals') {
        const res = jsonParsed ? getJsonPath(parsedJson, rule.target) : { found: false, value: undefined };
        const actualStr = res.found
          ? typeof res.value === 'string'
            ? res.value
            : JSON.stringify(res.value)
          : 'missing';
        return {
          id: rule.id,
          label: `JSON ${rule.target} == ${rule.expected}`,
          passed: res.found && actualStr === rule.expected,
          actual: actualStr,
        };
      }
      const passed = bodyText.includes(rule.expected);
      return {
        id: rule.id,
        label: `Body contains "${rule.expected}"`,
        passed,
        actual: passed ? 'matched' : 'not found',
      };
    });
}

function buildFinalRequest(
  req: ReplayRequest,
  env?: ReplayEnvironment | null
): {
  url: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer | null;
} {
  let rawUrl = resolveVars(req.url.trim(), env);
  if (!/^https?:\/\//i.test(rawUrl)) {
    rawUrl = `https://${rawUrl}`;
  }

  const u = new URL(rawUrl);
  for (const p of req.params) {
    if (p.enabled && p.key.trim()) {
      u.searchParams.append(resolveVars(p.key.trim(), env), resolveVars(p.value, env));
    }
  }

  const headers: Record<string, string> = {};
  for (const h of req.headers) {
    if (h.enabled && h.key.trim()) {
      headers[resolveVars(h.key.trim(), env)] = resolveVars(h.value, env);
    }
  }

  const cookiePairs = req.cookies
    .filter((c) => c.enabled && c.key.trim())
    .map((c) => `${resolveVars(c.key.trim(), env)}=${resolveVars(c.value, env)}`);
  if (cookiePairs.length > 0) {
    const existingCookieKey = Object.keys(headers).find((k) => k.toLowerCase() === 'cookie');
    if (existingCookieKey) {
      headers[existingCookieKey] = `${headers[existingCookieKey]}; ${cookiePairs.join('; ')}`;
    } else {
      headers['Cookie'] = cookiePairs.join('; ');
    }
  }

  const hasHeader = (name: string) =>
    Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());

  let bodyBuffer: Buffer | null = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (req.bodyMode === 'json') {
      if (!hasHeader('content-type')) headers['Content-Type'] = 'application/json';
      bodyBuffer = Buffer.from(resolveVars(req.bodyText, env), 'utf8');
    } else if (req.bodyMode === 'text') {
      if (!hasHeader('content-type')) headers['Content-Type'] = 'text/plain';
      bodyBuffer = Buffer.from(resolveVars(req.bodyText, env), 'utf8');
    } else if (req.bodyMode === 'xml') {
      if (!hasHeader('content-type')) headers['Content-Type'] = 'application/xml';
      bodyBuffer = Buffer.from(resolveVars(req.bodyText, env), 'utf8');
    } else if (req.bodyMode === 'graphql') {
      if (!hasHeader('content-type')) headers['Content-Type'] = 'application/json';
      let vars: unknown = {};
      try {
        const resolvedVars = resolveVars(req.graphqlVariables || '{}', env);
        vars = resolvedVars.trim() ? JSON.parse(resolvedVars) : {};
      } catch {
        vars = {};
      }
      bodyBuffer = Buffer.from(
        JSON.stringify({
          query: resolveVars(req.bodyText, env),
          variables: vars,
        }),
        'utf8'
      );
    } else if (req.bodyMode === 'urlencoded') {
      if (!hasHeader('content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
      const sp = new URLSearchParams();
      for (const r of req.formRows) {
        if (r.enabled && r.key.trim()) {
          sp.append(resolveVars(r.key.trim(), env), resolveVars(r.value, env));
        }
      }
      bodyBuffer = Buffer.from(sp.toString(), 'utf8');
    } else if (req.bodyMode === 'form-data') {
      const boundary = `----RoseraBoundary${Date.now().toString(16)}`;
      headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
      const chunks: string[] = [];
      for (const r of req.formRows) {
        if (!r.enabled || !r.key.trim()) continue;
        chunks.push(
          `--${boundary}\r\nContent-Disposition: form-data; name="${resolveVars(r.key.trim(), env)}"\r\n\r\n${resolveVars(r.value, env)}\r\n`
        );
      }
      chunks.push(`--${boundary}--\r\n`);
      bodyBuffer = Buffer.from(chunks.join(''), 'utf8');
    }
  }

  return { url: u.toString(), headers, bodyBuffer };
}

export function cancelReplayExecution(executionId: string): boolean {
  const cancel = activeExecutions.get(executionId);
  if (!cancel) return false;
  cancel();
  return true;
}

export async function executeReplayRequest(
  executionId: string,
  req: ReplayRequest,
  env?: ReplayEnvironment | null,
  targetSession?: Electron.Session
): Promise<ReplayResponse> {
  const start = Date.now();
  const redirectHistory: RedirectHop[] = [];

  let prepared: { url: string; headers: Record<string, string>; bodyBuffer: Buffer | null };
  try {
    prepared = buildFinalRequest(req, env);
  } catch (err) {
    return {
      executionId,
      requestId: req.id,
      ok: false,
      statusCode: null,
      statusText: 'Invalid Request',
      durationMs: 0,
      sizeBytes: 0,
      contentType: '',
      headers: {},
      cookies: [],
      redirectHistory: [],
      bodyText: '',
      bodyBase64: '',
      isBinary: false,
      error: String(err),
      assertionResults: [],
      executedAt: new Date().toISOString(),
    };
  }

  return new Promise<ReplayResponse>((resolve) => {
    let settled = false;
    let abortedByUser = false;
    let timedOut = false;

    const netReq = net.request({
      method: req.method,
      url: prepared.url,
      session: targetSession ?? session.defaultSession,
      useSessionCookies: req.useSessionAuth,
      redirect: req.followRedirects ? 'follow' : 'manual',
    });

    for (const [k, v] of Object.entries(prepared.headers)) {
      try {
        netReq.setHeader(k, v);
      } catch {
        // skip invalid header names
      }
    }

    const timeoutMs = req.timeoutMs > 0 ? req.timeoutMs : 30000;
    const timer = setTimeout(() => {
      timedOut = true;
      netReq.abort();
    }, timeoutMs);

    activeExecutions.set(executionId, () => {
      abortedByUser = true;
      netReq.abort();
    });

    const finish = (resp: ReplayResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeExecutions.delete(executionId);
      resolve(resp);
    };

    netReq.on('redirect', (statusCode, _method, redirectUrl) => {
      redirectHistory.push({ url: redirectUrl, statusCode });
      if (req.followRedirects) {
        netReq.followRedirect();
      }
    });

    netReq.on('response', (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.on('end', () => {
        const durationMs = Date.now() - start;
        const fullBuf = Buffer.concat(chunks);
        const sizeBytes = fullBuf.length;
        const flatHeaders: Record<string, string> = {};
        const cookies: string[] = [];

        for (const [k, val] of Object.entries(response.headers)) {
          if (k.toLowerCase() === 'set-cookie') {
            if (Array.isArray(val)) cookies.push(...val);
            else if (val) cookies.push(String(val));
          }
          flatHeaders[k] = Array.isArray(val) ? val.join(', ') : String(val ?? '');
        }

        const contentType =
          flatHeaders['content-type'] || flatHeaders['Content-Type'] || 'application/octet-stream';
        const isBinary =
          /image\/|audio\/|video\/|application\/octet-stream|application\/pdf|font\//i.test(
            contentType
          );
        const bodyText = isBinary ? '' : fullBuf.toString('utf8');
        const bodyBase64 = fullBuf.toString('base64');
        const assertionResults = evaluateAssertions(
          req.assertions,
          response.statusCode,
          durationMs,
          flatHeaders,
          bodyText
        );

        finish({
          executionId,
          requestId: req.id,
          ok: true,
          statusCode: response.statusCode,
          statusText: response.statusMessage || '',
          durationMs,
          sizeBytes,
          contentType,
          headers: flatHeaders,
          cookies,
          redirectHistory,
          bodyText,
          bodyBase64,
          isBinary,
          assertionResults,
          executedAt: new Date().toISOString(),
        });
      });
      response.on('error', (err: Error) => {
        finish({
          executionId,
          requestId: req.id,
          ok: false,
          statusCode: response.statusCode,
          statusText: response.statusMessage || 'Stream Error',
          durationMs: Date.now() - start,
          sizeBytes: 0,
          contentType: '',
          headers: {},
          cookies: [],
          redirectHistory,
          bodyText: '',
          bodyBase64: '',
          isBinary: false,
          error: err.message,
          assertionResults: [],
          executedAt: new Date().toISOString(),
        });
      });
    });

    netReq.on('error', (err) => {
      const msg = abortedByUser
        ? 'Request cancelled by user.'
        : timedOut
          ? `Request timed out after ${timeoutMs}ms.`
          : err.message || String(err);
      finish({
        executionId,
        requestId: req.id,
        ok: false,
        statusCode: null,
        statusText: abortedByUser ? 'Cancelled' : timedOut ? 'Timeout' : 'Network Error',
        durationMs: Date.now() - start,
        sizeBytes: 0,
        contentType: '',
        headers: {},
        cookies: [],
        redirectHistory,
        bodyText: '',
        bodyBase64: '',
        isBinary: false,
        error: msg,
        assertionResults: [],
        executedAt: new Date().toISOString(),
      });
    });

    if (prepared.bodyBuffer && prepared.bodyBuffer.length > 0) {
      netReq.write(prepared.bodyBuffer);
    }
    netReq.end();
  });
}

export function parseCurlCommand(raw: string): ReplayRequest {
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  const normalized = raw.replace(/\\\r?\n/g, ' ').trim();

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if ((ch === '"' || ch === "'") && (!quote || quote === ch)) {
      quote = quote ? null : ch;
      continue;
    }
    if (!quote && /\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) tokens.push(cur);

  let method: HttpMethod = 'GET';
  let methodExplicit = false;
  let url = '';
  const headers: KeyValueRow[] = [];
  const cookies: KeyValueRow[] = [];
  let bodyText = '';

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (i === 0 && t.toLowerCase() === 'curl') continue;
    if ((t === '-X' || t === '--request') && tokens[i + 1]) {
      const m = tokens[++i].toUpperCase() as HttpMethod;
      method = m;
      methodExplicit = true;
    } else if ((t === '-H' || t === '--header') && tokens[i + 1]) {
      const h = tokens[++i];
      const idx = h.indexOf(':');
      if (idx > 0) {
        const key = h.slice(0, idx).trim();
        const value = h.slice(idx + 1).trim();
        if (key.toLowerCase() === 'cookie') {
          for (const pair of value.split(';')) {
            const eq = pair.indexOf('=');
            if (eq > 0) {
              cookies.push({
                id: uid('ck'),
                key: pair.slice(0, eq).trim(),
                value: pair.slice(eq + 1).trim(),
                enabled: true,
              });
            }
          }
        } else {
          headers.push({ id: uid('hd'), key, value, enabled: true });
        }
      }
    } else if (
      (t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary') &&
      tokens[i + 1]
    ) {
      bodyText = tokens[++i];
      if (!methodExplicit) method = 'POST';
    } else if (!t.startsWith('-') && !url) {
      url = t;
    }
  }

  const params: KeyValueRow[] = [];
  let cleanUrl = url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.forEach((value, key) => {
      params.push({ id: uid('pm'), key, value, enabled: true });
    });
    cleanUrl = `${parsed.origin}${parsed.pathname}`;
  } catch {
    // keep raw
  }

  let bodyMode: BodyMode = 'none';
  if (bodyText) {
    try {
      JSON.parse(bodyText);
      bodyMode = 'json';
    } catch {
      bodyMode = 'text';
    }
  }

  return {
    id: uid('req'),
    name: cleanUrl || 'Imported cURL',
    method,
    url: cleanUrl,
    params,
    headers,
    cookies,
    bodyMode,
    bodyText,
    graphqlVariables: '{}',
    formRows: [],
    timeoutMs: 30000,
    followRedirects: true,
    useSessionAuth: false,
    assertions: [],
  };
}

export function importCollectionFromJson(raw: string): ReplayCollection {
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  // 1. Rosera native format
  if (parsed.name && (Array.isArray(parsed.requests) || Array.isArray(parsed.folders))) {
    return {
      id: uid('col'),
      name: String(parsed.name),
      folders: Array.isArray(parsed.folders) ? (parsed.folders as ReplayCollection['folders']) : [],
      requests: Array.isArray(parsed.requests) ? (parsed.requests as ReplayRequest[]) : [],
    };
  }

  // 2. HAR 1.2 format
  const log = parsed.log as { entries?: Array<{ request?: Record<string, unknown> }> } | undefined;
  if (log && Array.isArray(log.entries)) {
    const reqs: ReplayRequest[] = log.entries.slice(0, 100).map((entry) => {
      const r = entry.request || {};
      const rawUrl = String(r.url || '');
      let cleanUrl = rawUrl;
      const params: KeyValueRow[] = [];
      try {
        const u = new URL(rawUrl);
        u.searchParams.forEach((v, k) => params.push({ id: uid('pm'), key: k, value: v, enabled: true }));
        cleanUrl = `${u.origin}${u.pathname}`;
      } catch {
        // ignore
      }
      const hdrs = Array.isArray(r.headers)
        ? (r.headers as Array<{ name: string; value: string }>).map((h) => ({
            id: uid('hd'),
            key: h.name,
            value: h.value,
            enabled: true,
          }))
        : [];
      const postData = r.postData as { text?: string } | undefined;
      const bodyText = postData?.text || '';
      return {
        id: uid('req'),
        name: cleanUrl || 'HAR Request',
        method: (String(r.method || 'GET').toUpperCase() as HttpMethod) || 'GET',
        url: cleanUrl,
        params,
        headers: hdrs,
        cookies: [],
        bodyMode: bodyText ? 'json' : 'none',
        bodyText,
        graphqlVariables: '{}',
        formRows: [],
        timeoutMs: 30000,
        followRedirects: true,
        useSessionAuth: false,
        assertions: [],
      };
    });
    return { id: uid('col'), name: 'Imported HAR', folders: [], requests: reqs };
  }

  // 3. Postman v2.1 Collection format
  const info = parsed.info as { name?: string } | undefined;
  const items = parsed.item as Array<Record<string, unknown>> | undefined;
  if (info && Array.isArray(items)) {
    const convertPostmanItem = (item: Record<string, unknown>): ReplayRequest => {
      const r = (item.request || {}) as Record<string, unknown>;
      const rawUrl =
        typeof r.url === 'string'
          ? r.url
          : String((r.url as { raw?: string } | undefined)?.raw || '');
      const hdrs = Array.isArray(r.header)
        ? (r.header as Array<{ key: string; value: string; disabled?: boolean }>).map((h) => ({
            id: uid('hd'),
            key: h.key,
            value: h.value,
            enabled: !h.disabled,
          }))
        : [];
      const bodyObj = r.body as { raw?: string; mode?: string } | undefined;
      const bodyText = bodyObj?.raw || '';
      return {
        id: uid('req'),
        name: String(item.name || rawUrl || 'Postman Request'),
        method: (String(r.method || 'GET').toUpperCase() as HttpMethod) || 'GET',
        url: rawUrl,
        params: [],
        headers: hdrs,
        cookies: [],
        bodyMode: bodyText ? 'json' : 'none',
        bodyText,
        graphqlVariables: '{}',
        formRows: [],
        timeoutMs: 30000,
        followRedirects: true,
        useSessionAuth: false,
        assertions: [],
      };
    };

    const requests: ReplayRequest[] = [];
    const folders: ReplayCollection['folders'] = [];
    for (const item of items) {
      if (Array.isArray(item.item)) {
        folders.push({
          id: uid('fld'),
          name: String(item.name || 'Folder'),
          requests: (item.item as Array<Record<string, unknown>>).map(convertPostmanItem),
        });
      } else {
        requests.push(convertPostmanItem(item));
      }
    }
    return {
      id: uid('col'),
      name: String(info.name || 'Postman Collection'),
      folders,
      requests,
    };
  }

  throw new Error('Unsupported collection format. Expected Rosera JSON, Postman v2.1, or HAR 1.2.');
}

export type { ReplayHistoryItem };

export async function executeStreamingRequest(
  executionId: string,
  req: ReplayRequest,
  env: ReplayEnvironment | null | undefined,
  onChunk: (ev: {
    executionId: string;
    chunkText: string;
    totalBytes: number;
    ttfbMs: number;
    chunkDeltaMs: number;
    throughputBps: number;
    done: boolean;
    status: 'streaming' | 'completed' | 'interrupted' | 'failed';
    error?: string;
  }) => void,
  targetSession?: Electron.Session
): Promise<ReplayResponse> {
  const start = Date.now();
  const redirectHistory: RedirectHop[] = [];

  let prepared: { url: string; headers: Record<string, string>; bodyBuffer: Buffer | null };
  try {
    prepared = buildFinalRequest(req, env);
  } catch (err) {
    const msg = String(err);
    onChunk({
      executionId,
      chunkText: '',
      totalBytes: 0,
      ttfbMs: 0,
      chunkDeltaMs: 0,
      throughputBps: 0,
      done: true,
      status: 'failed',
      error: msg,
    });
    return {
      executionId,
      requestId: req.id,
      ok: false,
      statusCode: null,
      statusText: 'Invalid Request',
      durationMs: 0,
      sizeBytes: 0,
      contentType: '',
      headers: {},
      cookies: [],
      redirectHistory: [],
      bodyText: '',
      bodyBase64: '',
      isBinary: false,
      error: msg,
      assertionResults: [],
      executedAt: new Date().toISOString(),
    };
  }

  return new Promise<ReplayResponse>((resolve) => {
    let settled = false;
    let abortedByUser = false;
    let timedOut = false;
    let ttfbMs = 0;
    let lastChunkAt = start;
    let totalBytes = 0;

    const netReq = net.request({
      method: req.method,
      url: prepared.url,
      session: targetSession ?? session.defaultSession,
      useSessionCookies: req.useSessionAuth,
      redirect: req.followRedirects ? 'follow' : 'manual',
    });

    for (const [k, v] of Object.entries(prepared.headers)) {
      try {
        netReq.setHeader(k, v);
      } catch {
        // skip
      }
    }

    const timeoutMs = req.timeoutMs > 0 ? req.timeoutMs : 60000;
    const timer = setTimeout(() => {
      timedOut = true;
      netReq.abort();
    }, timeoutMs);

    activeExecutions.set(executionId, () => {
      abortedByUser = true;
      netReq.abort();
    });

    const finish = (resp: ReplayResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeExecutions.delete(executionId);
      resolve(resp);
    };

    netReq.on('redirect', (statusCode, _method, redirectUrl) => {
      redirectHistory.push({ url: redirectUrl, statusCode });
      if (req.followRedirects) netReq.followRedirect();
    });

    netReq.on('response', (response) => {
      const chunks: Buffer[] = [];
      const flatHeaders: Record<string, string> = {};
      const cookies: string[] = [];
      for (const [k, val] of Object.entries(response.headers)) {
        if (k.toLowerCase() === 'set-cookie') {
          if (Array.isArray(val)) cookies.push(...val);
          else if (val) cookies.push(String(val));
        }
        flatHeaders[k] = Array.isArray(val) ? val.join(', ') : String(val ?? '');
      }
      const contentType =
        flatHeaders['content-type'] || flatHeaders['Content-Type'] || 'text/plain';

      response.on('data', (chunk) => {
        const now = Date.now();
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        chunks.push(buf);
        if (ttfbMs === 0) ttfbMs = now - start;
        const chunkDeltaMs = now - lastChunkAt;
        lastChunkAt = now;
        totalBytes += buf.length;
        const elapsedSec = Math.max(0.001, (now - start) / 1000);
        onChunk({
          executionId,
          chunkText: buf.toString('utf8'),
          totalBytes,
          ttfbMs,
          chunkDeltaMs,
          throughputBps: Math.round(totalBytes / elapsedSec),
          done: false,
          status: 'streaming',
        });
      });

      response.on('end', () => {
        const durationMs = Date.now() - start;
        const fullBuf = Buffer.concat(chunks);
        const bodyText = fullBuf.toString('utf8');
        const elapsedSec = Math.max(0.001, durationMs / 1000);
        const finalStatus = abortedByUser ? 'interrupted' : 'completed';

        onChunk({
          executionId,
          chunkText: '',
          totalBytes: fullBuf.length,
          ttfbMs,
          chunkDeltaMs: 0,
          throughputBps: Math.round(fullBuf.length / elapsedSec),
          done: true,
          status: finalStatus,
        });

        finish({
          executionId,
          requestId: req.id,
          ok: !abortedByUser,
          statusCode: response.statusCode,
          statusText: response.statusMessage || '',
          durationMs,
          sizeBytes: fullBuf.length,
          contentType,
          headers: flatHeaders,
          cookies,
          redirectHistory,
          bodyText,
          bodyBase64: fullBuf.toString('base64'),
          isBinary: false,
          assertionResults: evaluateAssertions(
            req.assertions,
            response.statusCode,
            durationMs,
            flatHeaders,
            bodyText
          ),
          executedAt: new Date().toISOString(),
        });
      });

      response.on('error', (err: Error) => {
        const durationMs = Date.now() - start;
        const fullBuf = Buffer.concat(chunks);
        onChunk({
          executionId,
          chunkText: '',
          totalBytes: fullBuf.length,
          ttfbMs,
          chunkDeltaMs: 0,
          throughputBps: 0,
          done: true,
          status: abortedByUser ? 'interrupted' : 'failed',
          error: err.message,
        });
        finish({
          executionId,
          requestId: req.id,
          ok: false,
          statusCode: response.statusCode,
          statusText: 'Stream Interrupted',
          durationMs,
          sizeBytes: fullBuf.length,
          contentType,
          headers: flatHeaders,
          cookies,
          redirectHistory,
          bodyText: fullBuf.toString('utf8'),
          bodyBase64: fullBuf.toString('base64'),
          isBinary: false,
          error: err.message,
          assertionResults: [],
          executedAt: new Date().toISOString(),
        });
      });
    });

    netReq.on('error', (err) => {
      const msg = abortedByUser
        ? 'Stream interrupted by user.'
        : timedOut
          ? `Stream timed out after ${timeoutMs}ms.`
          : err.message || String(err);
      onChunk({
        executionId,
        chunkText: '',
        totalBytes,
        ttfbMs,
        chunkDeltaMs: 0,
        throughputBps: 0,
        done: true,
        status: abortedByUser ? 'interrupted' : 'failed',
        error: msg,
      });
      finish({
        executionId,
        requestId: req.id,
        ok: false,
        statusCode: null,
        statusText: abortedByUser ? 'Interrupted' : 'Failed',
        durationMs: Date.now() - start,
        sizeBytes: totalBytes,
        contentType: '',
        headers: {},
        cookies: [],
        redirectHistory,
        bodyText: '',
        bodyBase64: '',
        isBinary: false,
        error: msg,
        assertionResults: [],
        executedAt: new Date().toISOString(),
      });
    });

    if (prepared.bodyBuffer && prepared.bodyBuffer.length > 0) {
      netReq.write(prepared.bodyBuffer);
    }
    netReq.end();
  });
}
