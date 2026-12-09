import type {
  BodyMode,
  HttpMethod,
  KeyValueRow,
  NetworkEntry,
  ReplayEnvironment,
  ReplayRequest,
} from '../types';

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createBlankRequest(name = 'New Request'): ReplayRequest {
  return {
    id: makeId('req'),
    name,
    method: 'GET',
    url: 'https://',
    params: [],
    headers: [],
    cookies: [],
    bodyMode: 'none',
    bodyText: '',
    graphqlVariables: '{}',
    formRows: [],
    timeoutMs: 30000,
    followRedirects: true,
    useSessionAuth: false,
    assertions: [],
  };
}

export function networkEntryToReplayRequest(
  entry: NetworkEntry,
  capturedBody = ''
): ReplayRequest {
  let cleanUrl = entry.url;
  const params: KeyValueRow[] = [];
  try {
    const u = new URL(entry.url);
    u.searchParams.forEach((value, key) => {
      params.push({ id: makeId('pm'), key, value, enabled: true });
    });
    cleanUrl = `${u.origin}${u.pathname}`;
  } catch {
    // keep raw
  }

  const headers: KeyValueRow[] = [];
  const cookies: KeyValueRow[] = [];
  for (const [key, value] of Object.entries(entry.requestHeaders ?? {})) {
    if (key.toLowerCase() === 'cookie') {
      for (const pair of String(value).split(';')) {
        const eq = pair.indexOf('=');
        if (eq > 0) {
          cookies.push({
            id: makeId('ck'),
            key: pair.slice(0, eq).trim(),
            value: pair.slice(eq + 1).trim(),
            enabled: true,
          });
        }
      }
    } else {
      headers.push({ id: makeId('hd'), key, value: String(value), enabled: true });
    }
  }

  let bodyMode: BodyMode = 'none';
  const bodyText = entry.postData || '';
  const formRows: KeyValueRow[] = [];
  if (bodyText) {
    const ct =
      Object.entries(entry.requestHeaders ?? {}).find(
        ([k]) => k.toLowerCase() === 'content-type'
      )?.[1] ?? '';
    if (ct.includes('x-www-form-urlencoded')) {
      bodyMode = 'urlencoded';
      new URLSearchParams(bodyText).forEach((v, k) => {
        formRows.push({ id: makeId('fm'), key: k, value: v, enabled: true });
      });
    } else if (ct.includes('xml')) {
      bodyMode = 'xml';
    } else {
      try {
        JSON.parse(bodyText);
        bodyMode = 'json';
      } catch {
        bodyMode = 'text';
      }
    }
  }

  return {
    id: makeId('req'),
    name: `${entry.method} ${cleanUrl}`,
    method: (entry.method.toUpperCase() as HttpMethod) || 'GET',
    url: cleanUrl,
    params,
    headers,
    cookies,
    bodyMode,
    bodyText,
    graphqlVariables: '{}',
    formRows,
    timeoutMs: 30000,
    followRedirects: true,
    useSessionAuth: true,
    assertions: [],
    originalSnapshot: {
      statusCode: entry.statusCode,
      headers: entry.responseHeaders ?? {},
      body: capturedBody || entry.responseBody || '',
      capturedAt: new Date(entry.timestamp).toISOString(),
    },
  };
}

function resolveForCodegen(str: string, env?: ReplayEnvironment | null): string {
  if (!str || !env) return str;
  const map = new Map<string, string>();
  for (const v of env.variables) {
    if (v.enabled && v.key.trim()) map.set(v.key.trim(), v.value);
  }
  return str.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (m, k) => (map.has(k) ? map.get(k)! : m));
}

export type CodegenLang =
  | 'curl'
  | 'fetch'
  | 'nodejs'
  | 'python-requests'
  | 'python-httpx'
  | 'rust-reqwest'
  | 'powershell';

export function generateRequestCode(
  req: ReplayRequest,
  lang: CodegenLang,
  env?: ReplayEnvironment | null
): string {
  let rawUrl = resolveForCodegen(req.url.trim(), env);
  if (!/^https?:\/\//i.test(rawUrl)) rawUrl = `https://${rawUrl}`;
  let finalUrl = rawUrl;
  try {
    const u = new URL(rawUrl);
    for (const p of req.params) {
      if (p.enabled && p.key.trim()) {
        u.searchParams.append(resolveForCodegen(p.key.trim(), env), resolveForCodegen(p.value, env));
      }
    }
    finalUrl = u.toString();
  } catch {
    // keep raw
  }

  const hdrs: Record<string, string> = {};
  for (const h of req.headers) {
    if (h.enabled && h.key.trim()) {
      hdrs[resolveForCodegen(h.key.trim(), env)] = resolveForCodegen(h.value, env);
    }
  }
  const ck = req.cookies
    .filter((c) => c.enabled && c.key.trim())
    .map((c) => `${resolveForCodegen(c.key.trim(), env)}=${resolveForCodegen(c.value, env)}`)
    .join('; ');
  if (ck) hdrs['Cookie'] = ck;

  let body = '';
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.bodyMode !== 'none') {
    if (req.bodyMode === 'urlencoded') {
      const sp = new URLSearchParams();
      req.formRows.forEach((r) => {
        if (r.enabled && r.key.trim()) sp.append(r.key, r.value);
      });
      body = sp.toString();
      if (!hdrs['Content-Type']) hdrs['Content-Type'] = 'application/x-www-form-urlencoded';
    } else if (req.bodyMode === 'graphql') {
      body = JSON.stringify({
        query: resolveForCodegen(req.bodyText, env),
        variables: (() => {
          try {
            return JSON.parse(resolveForCodegen(req.graphqlVariables || '{}', env));
          } catch {
            return {};
          }
        })(),
      });
      if (!hdrs['Content-Type']) hdrs['Content-Type'] = 'application/json';
    } else {
      body = resolveForCodegen(req.bodyText, env);
      if (req.bodyMode === 'json' && !hdrs['Content-Type']) {
        hdrs['Content-Type'] = 'application/json';
      }
    }
  }

  if (lang === 'curl') {
    const lines = [`curl -X ${req.method} "${finalUrl}"`];
    for (const [k, v] of Object.entries(hdrs)) {
      lines.push(`  -H "${k}: ${v.replace(/"/g, '\\"')}"`);
    }
    if (body) lines.push(`  --data-raw '${body.replace(/'/g, "'\\''")}'`);
    return lines.join(' \\\n');
  }

  if (lang === 'fetch' || lang === 'nodejs') {
    const opts: Record<string, unknown> = { method: req.method };
    if (Object.keys(hdrs).length) opts.headers = hdrs;
    if (body) opts.body = body;
    return `const res = await fetch(${JSON.stringify(finalUrl)}, ${JSON.stringify(opts, null, 2)});\nconst data = await res.text();\nconsole.log(res.status, data);`;
  }

  if (lang === 'python-requests') {
    return `import requests\n\nres = requests.request(\n    ${JSON.stringify(req.method)},\n    ${JSON.stringify(finalUrl)},\n    headers=${JSON.stringify(hdrs, null, 4)},\n    ${body ? `data=${JSON.stringify(body)},\n    ` : ''}timeout=${Math.round(req.timeoutMs / 1000)}\n)\nprint(res.status_code, res.text)`;
  }

  if (lang === 'python-httpx') {
    return `import httpx\n\nwith httpx.Client(follow_redirects=${req.followRedirects ? 'True' : 'False'}) as client:\n    res = client.request(\n        ${JSON.stringify(req.method)},\n        ${JSON.stringify(finalUrl)},\n        headers=${JSON.stringify(hdrs, null, 4)},\n        ${body ? `content=${JSON.stringify(body)},\n        ` : ''}timeout=${Math.round(req.timeoutMs / 1000)}\n    )\n    print(res.status_code, res.text)`;
  }

  if (lang === 'rust-reqwest') {
    const hLines = Object.entries(hdrs)
      .map(([k, v]) => `        .header(${JSON.stringify(k)}, ${JSON.stringify(v)})`)
      .join('\n');
    return `use reqwest::Method;\n\nfn main() -> Result<(), Box<dyn std::error::Error>> {\n    let client = reqwest::blocking::Client::new();\n    let res = client\n        .request(Method::from_bytes(b"${req.method}")?, ${JSON.stringify(finalUrl)})\n${hLines ? hLines + '\n' : ''}${body ? `        .body(${JSON.stringify(body)})\n` : ''}        .send()?;\n    println!("{} {}", res.status(), res.text()?);\n    Ok(())\n}`;
  }

  // PowerShell
  const psHeaders = Object.entries(hdrs)
    .map(([k, v]) => `  "${k}" = "${v.replace(/"/g, '`"')}"`)
    .join('\n');
  return `$headers = @{\n${psHeaders}\n}\n$res = Invoke-WebRequest -Method ${req.method} -Uri ${JSON.stringify(finalUrl)} -Headers $headers${body ? ` -Body ${JSON.stringify(body)}` : ''}\n$res.StatusCode\n$res.Content`;
}

export function formatHexDump(base64: string, maxBytes = 2048): string {
  if (!base64) return '';
  const bin = atob(base64);
  const len = Math.min(bin.length, maxBytes);
  const lines: string[] = [];
  for (let i = 0; i < len; i += 16) {
    const offset = i.toString(16).padStart(8, '0');
    const hex: string[] = [];
    let ascii = '';
    for (let j = 0; j < 16; j++) {
      if (i + j < len) {
        const code = bin.charCodeAt(i + j);
        hex.push(code.toString(16).padStart(2, '0'));
        ascii += code >= 32 && code <= 126 ? String.fromCharCode(code) : '.';
      } else {
        hex.push('  ');
        ascii += ' ';
      }
    }
    lines.push(`${offset}  ${hex.slice(0, 8).join(' ')}  ${hex.slice(8).join(' ')}  |${ascii}|`);
  }
  if (bin.length > maxBytes) {
    lines.push(`... (${bin.length - maxBytes} more bytes truncated for UI responsiveness)`);
  }
  return lines.join('\n');
}

export interface DiffRow {
  path: string;
  kind: 'added' | 'removed' | 'modified' | 'same';
  leftVal: string;
  rightVal: string;
}

function flattenJson(obj: unknown, prefix = '', out: Map<string, string> = new Map()): Map<string, string> {
  if (obj === null || typeof obj !== 'object') {
    out.set(prefix || '(root)', JSON.stringify(obj));
    return out;
  }
  if (Array.isArray(obj)) {
    if (obj.length === 0) {
      out.set(prefix || '(root)', '[]');
      return out;
    }
    obj.slice(0, 100).forEach((item, idx) => {
      flattenJson(item, `${prefix}[${idx}]`, out);
    });
    return out;
  }
  const entries = Object.entries(obj as Record<string, unknown>);
  if (entries.length === 0) {
    out.set(prefix || '(root)', '{}');
    return out;
  }
  for (const [k, v] of entries) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    flattenJson(v, nextKey, out);
  }
  return out;
}

export function diffJsonStrings(leftRaw: string, rightRaw: string): DiffRow[] {
  let leftObj: unknown;
  let rightObj: unknown;
  try {
    leftObj = JSON.parse(leftRaw || 'null');
    rightObj = JSON.parse(rightRaw || 'null');
  } catch {
    return [
      {
        path: '(raw body)',
        kind: leftRaw === rightRaw ? 'same' : 'modified',
        leftVal: leftRaw.slice(0, 500),
        rightVal: rightRaw.slice(0, 500),
      },
    ];
  }

  const leftMap = flattenJson(leftObj);
  const rightMap = flattenJson(rightObj);
  const allKeys = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()]));

  return allKeys.map((key) => {
    const inL = leftMap.has(key);
    const inR = rightMap.has(key);
    const lv = leftMap.get(key) ?? '';
    const rv = rightMap.get(key) ?? '';
    if (!inL && inR) return { path: key, kind: 'added', leftVal: '—', rightVal: rv };
    if (inL && !inR) return { path: key, kind: 'removed', leftVal: lv, rightVal: '—' };
    if (lv !== rv) return { path: key, kind: 'modified', leftVal: lv, rightVal: rv };
    return { path: key, kind: 'same', leftVal: lv, rightVal: rv };
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
