import fs from 'node:fs';
import path from 'node:path';

let blocklistCache: Set<string> | null = null;

function loadBlocklist(): Set<string> {
  if (blocklistCache) return blocklistCache;
  const set = new Set<string>();
  const candidates = [
    path.join(__dirname, 'data', 'pgl_domains.txt'),
    path.join(__dirname, '..', 'electron', 'data', 'pgl_domains.txt'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const domain = rawLine.trim().toLowerCase();
        if (domain && !domain.startsWith('#')) {
          set.add(domain);
        }
      }
      break;
    }
  }

  blocklistCache = set;
  return set;
}

export function getBlocklistSize(): number {
  return loadBlocklist().size;
}

export function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isBlockedDomain(host: string): boolean {
  if (!host) return false;
  const bl = loadBlocklist();
  if (bl.has(host)) return true;

  let domain = host;
  while (true) {
    const dotIdx = domain.indexOf('.');
    if (dotIdx === -1) break;
    domain = domain.slice(dotIdx + 1);
    if (bl.has(domain)) return true;
  }
  return false;
}
