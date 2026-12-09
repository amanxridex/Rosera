import type { ExtractionTemplate } from '../types';

export type ExtractionCodeLang =
  | 'playwright_js'
  | 'playwright_ts'
  | 'playwright_py'
  | 'puppeteer'
  | 'beautifulsoup'
  | 'python_requests'
  | 'scrapy'
  | 'rust';

export const EXTRACTION_CODE_LANGS: Array<{ id: ExtractionCodeLang; label: string }> = [
  { id: 'playwright_js', label: 'Playwright JS' },
  { id: 'playwright_ts', label: 'Playwright TS' },
  { id: 'playwright_py', label: 'Playwright Python' },
  { id: 'puppeteer', label: 'Puppeteer' },
  { id: 'beautifulsoup', label: 'Beautiful Soup' },
  { id: 'python_requests', label: 'Python Requests' },
  { id: 'scrapy', label: 'Scrapy' },
  { id: 'rust', label: 'Rust (reqwest + scraper)' },
];

export function generateExtractionCode(
  tpl: ExtractionTemplate,
  targetUrl: string,
  lang: ExtractionCodeLang
): string {
  const url = targetUrl || 'https://example.com';
  const container = tpl.containerSelector || 'body';
  const fields = tpl.fields;
  const maxPages = Math.max(1, tpl.pagination.maxPages || 1);

  if (lang === 'playwright_js' || lang === 'playwright_ts') {
    const isTs = lang === 'playwright_ts';
    const fieldLines = fields
      .map((f) => {
        const sel = JSON.stringify(f.selector);
        if (f.type === 'href') return `        ${JSON.stringify(f.name)}: el.querySelector(${sel})?.getAttribute('href') || ''`;
        if (f.type === 'src' || f.type === 'video_src' || f.type === 'doc_url')
          return `        ${JSON.stringify(f.name)}: el.querySelector(${sel})?.getAttribute('src') || el.querySelector(${sel})?.getAttribute('href') || ''`;
        if (f.type === 'attr')
          return `        ${JSON.stringify(f.name)}: el.querySelector(${sel})?.getAttribute(${JSON.stringify(f.attrName || 'data-value')}) || ''`;
        if (f.type === 'inner_html') return `        ${JSON.stringify(f.name)}: el.querySelector(${sel})?.innerHTML || ''`;
        if (f.type === 'outer_html') return `        ${JSON.stringify(f.name)}: el.querySelector(${sel})?.outerHTML || ''`;
        return `        ${JSON.stringify(f.name)}: (el.querySelector(${sel})?.textContent || '').trim()`;
      })
      .join(',\n');

    const paginationBlock =
      tpl.pagination.mode === 'next_button' && tpl.pagination.selector
        ? `
    const nextBtn = page.locator(${JSON.stringify(tpl.pagination.selector)}).first();
    if ((await nextBtn.count()) === 0) break;
    await Promise.all([page.waitForLoadState('networkidle').catch(() => {}), nextBtn.click()]);`
        : tpl.pagination.mode === 'infinite_scroll'
        ? `
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(${tpl.pagination.delayMs || 800});`
        : `    break;`;

    return `${isTs ? "import { chromium } from 'playwright';" : "const { chromium } = require('playwright');"}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(${JSON.stringify(url)}, { waitUntil: 'domcontentloaded' });
${tpl.waitSelector ? `  await page.waitForSelector(${JSON.stringify(tpl.waitSelector)});\n` : ''}  const records${isTs ? ': Record<string, string>[]' : ''} = [];

  for (let p = 0; p < ${maxPages}; p++) {
    const batch = await page.evaluate(() => {
      return Array.from(document.querySelectorAll(${JSON.stringify(container)})).map((el) => ({
${fieldLines || '        text: (el.textContent || "").trim()'}
      }));
    });
    records.push(...batch);
${paginationBlock}
  }

  console.log(JSON.stringify(records, null, 2));
  await browser.close();
}

run();
`;
  }

  if (lang === 'playwright_py') {
    const fieldDict = fields
      .map((f) => {
        const sel = JSON.stringify(f.selector);
        if (f.type === 'href') return `                ${JSON.stringify(f.name)}: item.locator(${sel}).first.get_attribute("href") if item.locator(${sel}).count() else ""`;
        if (f.type === 'attr')
          return `                ${JSON.stringify(f.name)}: item.locator(${sel}).first.get_attribute(${JSON.stringify(f.attrName || 'data-value')}) if item.locator(${sel}).count() else ""`;
        return `                ${JSON.stringify(f.name)}: item.locator(${sel}).first.inner_text().strip() if item.locator(${sel}).count() else ""`;
      })
      .join(',\n');

    return `import json
from playwright.sync_api import sync_playwright

def main():
    records = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto(${JSON.stringify(url)}, wait_until="domcontentloaded")
        for _ in range(${maxPages}):
            items = page.locator(${JSON.stringify(container)})
            for i in range(items.count()):
                item = items.nth(i)
                records.append({
${fieldDict || '                    "text": item.inner_text().strip()'}
                })
${
  tpl.pagination.mode === 'next_button' && tpl.pagination.selector
    ? `            nxt = page.locator(${JSON.stringify(tpl.pagination.selector)}).first
            if nxt.count() == 0:
                break
            nxt.click()
            page.wait_for_timeout(${tpl.pagination.delayMs || 600})`
    : '            break'
}
        browser.close()
    print(json.dumps(records, indent=2))

if __name__ == "__main__":
    main()
`;
  }

  if (lang === 'puppeteer') {
    const fieldLines = fields
      .map((f) => `        ${JSON.stringify(f.name)}: (el.querySelector(${JSON.stringify(f.selector)})?.textContent || '').trim()`)
      .join(',\n');
    return `const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.goto(${JSON.stringify(url)}, { waitUntil: 'networkidle2' });
  const records = await page.evaluate(() =>
    Array.from(document.querySelectorAll(${JSON.stringify(container)})).map((el) => ({
${fieldLines || '      text: (el.textContent || "").trim()'}
    }))
  );
  console.log(JSON.stringify(records, null, 2));
  await browser.close();
})();
`;
  }

  if (lang === 'beautifulsoup' || lang === 'python_requests') {
    const note =
      tpl.pagination.mode === 'infinite_scroll' || tpl.pagination.mode === 'load_more'
        ? '# NOTE: Infinite scroll / Load More requires browser JS execution; static requests fetch initial HTML only.\n'
        : '';
    const fieldCode = fields
      .map((f) => {
        const sel = JSON.stringify(f.selector);
        if (f.type === 'href') return `        ${JSON.stringify(f.name)}: node.select_one(${sel}).get("href", "") if node.select_one(${sel}) else ""`;
        if (f.type === 'src') return `        ${JSON.stringify(f.name)}: node.select_one(${sel}).get("src", "") if node.select_one(${sel}) else ""`;
        if (f.type === 'attr')
          return `        ${JSON.stringify(f.name)}: node.select_one(${sel}).get(${JSON.stringify(f.attrName || 'data-value')}, "") if node.select_one(${sel}) else ""`;
        return `        ${JSON.stringify(f.name)}: node.select_one(${sel}).get_text(strip=True) if node.select_one(${sel}) else ""`;
      })
      .join(',\n');

    return `${note}import json
import requests
from bs4 import BeautifulSoup

resp = requests.get(${JSON.stringify(url)}, timeout=15)
resp.raise_for_status()
soup = BeautifulSoup(resp.text, "html.parser")

records = []
for node in soup.select(${JSON.stringify(container)}):
    records.append({
${fieldCode || '        "text": node.get_text(strip=True)'}
    })

print(json.dumps(records, indent=2))
`;
  }

  if (lang === 'scrapy') {
    const fieldCode = fields
      .map((f) => {
        if (f.type === 'href') return `                ${JSON.stringify(f.name)}: node.css("${f.selector.replace(/"/g, '\\"')}::attr(href)").get("")`;
        return `                ${JSON.stringify(f.name)}: " ".join(node.css("${f.selector.replace(/"/g, '\\"')}::text").getall()).strip()`;
      })
      .join(',\n');

    return `import scrapy

class RoseraSpider(scrapy.Spider):
    name = "rosera_extract"
    start_urls = [${JSON.stringify(url)}]

    def parse(self, response):
        for node in response.css(${JSON.stringify(container)}):
            yield {
${fieldCode || '                "text": " ".join(node.css("::text").getall()).strip()'}
            }
${
  tpl.pagination.mode === 'next_button' && tpl.pagination.selector
    ? `        next_href = response.css("${tpl.pagination.selector.replace(/"/g, '\\"')}::attr(href)").get()
        if next_href:
            yield response.follow(next_href, callback=self.parse)`
    : ''
}
`;
  }

  // Rust (reqwest + scraper)
  const rustFields = fields
    .map(
      (f, idx) =>
        `        let sel_${idx} = Selector::parse(${JSON.stringify(f.selector)}).unwrap();\n` +
        `        let v_${idx} = node.select(&sel_${idx}).next().map(|n| n.text().collect::<Vec<_>>().join(" ").trim().to_string()).unwrap_or_default();`
    )
    .join('\n');

  return `// Cargo.toml: reqwest = { version = "0.12", features = ["blocking"] }, scraper = "0.20"
use reqwest::blocking::get;
use scraper::{Html, Selector};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let html = get(${JSON.stringify(url)})?.text()?;
    let doc = Html::parse_document(&html);
    let container = Selector::parse(${JSON.stringify(container)}).unwrap();

    for node in doc.select(&container) {
${rustFields || '        println!("{}", node.text().collect::<Vec<_>>().join(" ").trim());'}
${fields.map((f, idx) => `        println!("${f.name}: {}", v_${idx});`).join('\n')}
    }
    Ok(())
}
`;
}
