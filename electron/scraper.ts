// Adapted from Obscura's HTML_TO_MARKDOWN_JS + structured DOM extractors.

export const HTML_TO_MARKDOWN_JS = `
(function() {
  function toMd(el, depth) {
    if (!el) return '';
    if (el.nodeType === 3) return el.textContent || '';
    if (el.nodeType !== 1) return '';
    if (depth > 80) return el.innerText || '';
    const tag = (el.tagName || '').toLowerCase();
    if (['script', 'style', 'noscript', 'svg', 'link', 'meta'].includes(tag)) return '';
    let children = '';
    const cn = el.childNodes || [];
    for (let i = 0; i < cn.length; i++) {
      children += toMd(cn[i], depth + 1);
    }
    children = children.replace(/\\n{3,}/g, '\\n\\n');
    switch (tag) {
      case 'h1': return '\\n# ' + children.trim() + '\\n\\n';
      case 'h2': return '\\n## ' + children.trim() + '\\n\\n';
      case 'h3': return '\\n### ' + children.trim() + '\\n\\n';
      case 'h4': return '\\n#### ' + children.trim() + '\\n\\n';
      case 'p': return '\\n' + children.trim() + '\\n\\n';
      case 'br': return '\\n';
      case 'hr': return '\\n---\\n\\n';
      case 'strong': case 'b': return '**' + children.trim() + '**';
      case 'em': case 'i': return '*' + children.trim() + '*';
      case 'code': return '\`' + children.trim() + '\`';
      case 'pre': return '\\n\`\`\`\\n' + children.trim() + '\\n\`\`\`\\n\\n';
      case 'blockquote': return '\\n> ' + children.trim().replace(/\\n/g, '\\n> ') + '\\n\\n';
      case 'a': {
        const href = el.getAttribute('href') || '';
        return href && children.trim() ? '[' + children.trim() + '](' + href + ')' : children;
      }
      case 'img': {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return src ? '![' + alt + '](' + src + ')' : '';
      }
      case 'ul': case 'ol': return '\\n' + children + '\\n';
      case 'li': return '- ' + children.trim() + '\\n';
      default: return children;
    }
  }
  return toMd(document.body, 0).replace(/\\n{3,}/g, '\\n\\n').trim();
})();
`;

export const EXTRACT_LINKS_JS = `
(() => {
  return Array.from(document.querySelectorAll('a[href]')).map((a) => ({
    text: (a.textContent || '').trim().slice(0, 120),
    href: a.href,
  })).filter((item) => item.href && !item.href.startsWith('javascript:'));
})();
`;

export function buildSelectorExtractJS(selector: string): string {
  const safeSelector = JSON.stringify(selector);
  return `
  (() => {
    const nodes = Array.from(document.querySelectorAll(${safeSelector}));
    return {
      count: nodes.length,
      items: nodes.slice(0, 200).map((el, index) => ({
        index,
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.textContent || '').trim().slice(0, 500),
        href: el.getAttribute('href') || undefined,
        src: el.getAttribute('src') || undefined,
      })),
    };
  })();
  `;
}
