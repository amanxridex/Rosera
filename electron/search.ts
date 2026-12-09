import { callNemotronAgent } from './agent';

export interface SearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export interface SearchResponse {
  ok: boolean;
  query: string;
  results: SearchResultItem[];
  aiOverview?: string;
  error?: string;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDdgUrl(rawHref: string): string {
  try {
    if (rawHref.startsWith('//')) rawHref = 'https:' + rawHref;
    const u = new URL(rawHref, 'https://html.duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : u.toString();
  } catch {
    return rawHref;
  }
}

async function fetchDuckDuckGo(query: string): Promise<SearchResultItem[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      Accept: 'text/html',
    },
  });
  if (!res.ok) return [];
  const html = await res.text();

  const items: SearchResultItem[] = [];
  const blockRegex = /<div class="result results_links[^"]*"[\s\S]*?<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/g;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null && items.length < 15) {
    const cleanUrl = extractDdgUrl(match[1]);
    if (!cleanUrl.startsWith('http')) continue;
    const title = decodeHtml(match[2]);
    const snippet = decodeHtml(match[3] || match[4] || '');
    let displayUrl = cleanUrl;
    try {
      displayUrl = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      // keep raw
    }
    if (title) {
      items.push({ title, url: cleanUrl, displayUrl, snippet });
    }
  }
  return items;
}

async function fetchBingFallback(query: string): Promise<SearchResultItem[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) return [];
  const html = await res.text();

  const items: SearchResultItem[] = [];
  const algoRegex = /<li class="b_algo"[\s\S]*?<h2><a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>)?/g;
  let match: RegExpExecArray | null;
  while ((match = algoRegex.exec(html)) !== null && items.length < 15) {
    const cleanUrl = match[1];
    const title = decodeHtml(match[2]);
    const snippet = decodeHtml(match[3] || '');
    let displayUrl = cleanUrl;
    try {
      displayUrl = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      // keep raw
    }
    if (title) {
      items.push({ title, url: cleanUrl, displayUrl, snippet });
    }
  }
  return items;
}

export async function runRoseraSearch(query: string): Promise<SearchResponse> {
  try {
    let results = await fetchDuckDuckGo(query);
    if (results.length === 0) {
      results = await fetchBingFallback(query);
    }

    let aiOverview = '';
    if (results.length > 0) {
      const topContext = results
        .slice(0, 5)
        .map((r, i) => `${i + 1}. ${r.title} (${r.displayUrl}): ${r.snippet}`)
        .join('\n');

      const aiRes = await callNemotronAgent(
        [
          {
            role: 'user',
            content: `Give a crisp 2-3 sentence overview answering the search query "${query}" based on these search results. No markdown headers, just clean helpful prose.`,
          },
        ],
        {
          url: `rosera://search?q=${encodeURIComponent(query)}`,
          title: `Search: ${query}`,
          markdown: topContext,
          interactiveElements: '',
          recentApis: [],
        }
      );
      if (aiRes.ok) aiOverview = aiRes.content.trim();
    }

    return { ok: true, query, results, aiOverview };
  } catch (err) {
    return { ok: false, query, results: [], error: String(err) };
  }
}
