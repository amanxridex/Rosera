import type { KeyValueStorageEntry, StorageSnapshotRecord } from '../types';

export interface DecodedIntelligence {
  detectedType: 'json-object' | 'json-array' | 'boolean' | 'number' | 'timestamp' | 'base64' | 'urlencoded' | 'text';
  preview: string;
  parsedJson?: unknown;
}

export function analyzeStoredValue(raw: string, masked = false): DecodedIntelligence {
  if (masked) {
    return { detectedType: 'text', preview: '•••••••• (masked sensitive value)' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { detectedType: 'text', preview: '(empty)' };

  if (trimmed === 'true' || trimmed === 'false') {
    return { detectedType: 'boolean', preview: trimmed };
  }

  if (/^\d{10}$/.test(trimmed) || /^\d{13}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length === 10 ? num * 1000 : num;
    if (ms > 946684800000 && ms < 4102444800000) {
      return {
        detectedType: 'timestamp',
        preview: `${trimmed} → ${new Date(ms).toISOString()}`,
      };
    }
  }

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { detectedType: 'number', preview: trimmed };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      return {
        detectedType: Array.isArray(parsed) ? 'json-array' : 'json-object',
        preview: JSON.stringify(parsed, null, 2),
        parsedJson: parsed,
      };
    } catch {
      // fall through
    }
  }

  if (/%[0-9A-Fa-f]{2}/.test(trimmed)) {
    try {
      const dec = decodeURIComponent(trimmed);
      if (dec !== trimmed) {
        return { detectedType: 'urlencoded', preview: dec };
      }
    } catch {
      // ignore
    }
  }

  if (/^[A-Za-z0-9+/=]{12,}$/.test(trimmed) && trimmed.length % 4 === 0) {
    try {
      const decoded = atob(trimmed);
      if (/^[\x20-\x7E\r\n\t]+$/.test(decoded)) {
        return { detectedType: 'base64', preview: `Base64 → ${decoded}` };
      }
    } catch {
      // ignore
    }
  }

  return { detectedType: 'text', preview: raw };
}

export type StorageExportFormat = 'json' | 'csv' | 'jsonl' | 'text';

export function exportKeyValueEntries(
  entries: KeyValueStorageEntry[],
  format: StorageExportFormat
): string {
  // Never automatically export sensitive entries
  const safe = entries.filter((e) => !e.sensitive);
  if (format === 'json') {
    return JSON.stringify(
      Object.fromEntries(safe.map((e) => [e.key, e.value])),
      null,
      2
    );
  }
  if (format === 'jsonl') {
    return safe.map((e) => JSON.stringify({ key: e.key, value: e.value, sizeBytes: e.sizeBytes })).join('\n');
  }
  if (format === 'csv') {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [
      'key,value,size_bytes',
      ...safe.map((e) => [e.key, e.value, e.sizeBytes].map(esc).join(',')),
    ].join('\n');
  }
  return safe.map((e) => `${e.key}=${e.value}`).join('\n');
}

export interface SnapshotDiffEntry {
  scope: 'localStorage' | 'sessionStorage' | 'cookies';
  key: string;
  kind: 'added' | 'removed' | 'modified';
  leftVal: string;
  rightVal: string;
}

export function diffStorageSnapshots(
  left: StorageSnapshotRecord,
  right: StorageSnapshotRecord
): SnapshotDiffEntry[] {
  const diffs: SnapshotDiffEntry[] = [];

  const diffKv = (
    scope: 'localStorage' | 'sessionStorage',
    a: KeyValueStorageEntry[],
    b: KeyValueStorageEntry[]
  ) => {
    const mapA = new Map(a.map((x) => [x.key, x.value]));
    const mapB = new Map(b.map((x) => [x.key, x.value]));
    for (const k of new Set([...mapA.keys(), ...mapB.keys()])) {
      const inA = mapA.has(k);
      const inB = mapB.has(k);
      if (!inA && inB) diffs.push({ scope, key: k, kind: 'added', leftVal: '—', rightVal: mapB.get(k)! });
      else if (inA && !inB) diffs.push({ scope, key: k, kind: 'removed', leftVal: mapA.get(k)!, rightVal: '—' });
      else if (mapA.get(k) !== mapB.get(k)) {
        diffs.push({ scope, key: k, kind: 'modified', leftVal: mapA.get(k)!, rightVal: mapB.get(k)! });
      }
    }
  };

  diffKv('localStorage', left.localStorage, right.localStorage);
  diffKv('sessionStorage', left.sessionStorage, right.sessionStorage);

  const cA = new Map(left.cookies.map((c) => [c.name, c.value]));
  const cB = new Map(right.cookies.map((c) => [c.name, c.value]));
  for (const k of new Set([...cA.keys(), ...cB.keys()])) {
    if (!cA.has(k) && cB.has(k)) diffs.push({ scope: 'cookies', key: k, kind: 'added', leftVal: '—', rightVal: cB.get(k)! });
    else if (cA.has(k) && !cB.has(k)) diffs.push({ scope: 'cookies', key: k, kind: 'removed', leftVal: cA.get(k)!, rightVal: '—' });
    else if (cA.get(k) !== cB.get(k)) diffs.push({ scope: 'cookies', key: k, kind: 'modified', leftVal: cA.get(k)!, rightVal: cB.get(k)! });
  }

  return diffs;
}
