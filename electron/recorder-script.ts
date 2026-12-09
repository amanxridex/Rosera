// Lightweight, non-intrusive browser action recorder injected into WebContentsView.
// Never captures passwords, card numbers, or sensitive inputs (substitutes {{user_input}}).

export const RECORDER_MSG_PREFIX = '__ROSERA_REC__:';

export function buildRecorderInjectScript(tabId: string): string {
  return `
(() => {
  if (window.__roseraRecorderInstalled) return;
  window.__roseraRecorderInstalled = true;
  const TAB_ID = ${JSON.stringify(tabId)};
  const PREFIX = ${JSON.stringify(RECORDER_MSG_PREFIX)};

  const indicator = document.createElement('div');
  indicator.id = '__rosera_rec_pill';
  indicator.textContent = 'REC';
  Object.assign(indicator.style, {
    position: 'fixed',
    bottom: '12px',
    left: '12px',
    zIndex: '2147483647',
    padding: '3px 9px',
    borderRadius: '999px',
    background: '#ff3b9a',
    color: '#ffffff',
    fontSize: '10.5px',
    fontWeight: '700',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    letterSpacing: '0.06em',
    pointerEvents: 'none',
    boxShadow: '0 4px 14px rgba(255, 59, 154, 0.35)',
  });
  (document.body || document.documentElement).appendChild(indicator);

  const isSensitiveEl = (el) => {
    if (!el) return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password') return true;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (ac.includes('cc-') || ac.includes('password') || ac.includes('one-time')) return true;
    const name = (el.getAttribute('name') || el.id || '').toLowerCase();
    return /password|passwd|cvv|cvc|card|pin|secret|token|otp/.test(name);
  };

  const getXPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '//*[@id=' + JSON.stringify(el.id) + ']';
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 6) {
      let idx = 1;
      let sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(cur.tagName.toLowerCase() + '[' + idx + ']');
      cur = cur.parentElement;
    }
    return '//' + parts.join('/');
  };

  const buildLocator = (el) => {
    const candidates = [];
    const tag = el.tagName ? el.tagName.toLowerCase() : 'div';
    if (el.id && !/\\d{5,}/.test(el.id)) {
      candidates.push({ kind: 'id', value: '#' + CSS.escape(el.id), score: 100 });
    }
    for (const attr of ['data-testid', 'data-test', 'data-cy', 'name']) {
      const val = el.getAttribute && el.getAttribute(attr);
      if (val) {
        candidates.push({ kind: 'data-attr', value: tag + '[' + attr + '=' + JSON.stringify(val) + ']', score: 90 });
      }
    }
    const aria = el.getAttribute && el.getAttribute('aria-label');
    if (aria) {
      candidates.push({ kind: 'aria', value: tag + '[aria-label=' + JSON.stringify(aria) + ']', score: 85 });
    }
    const cls = Array.from(el.classList || []).filter((c) => c && !/^css-|^sc-/.test(c)).slice(0, 2);
    if (cls.length) {
      candidates.push({ kind: 'css', value: tag + '.' + cls.map((c) => CSS.escape(c)).join('.'), score: 70 });
    }
    const txt = (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    if (txt && (tag === 'button' || tag === 'a')) {
      candidates.push({ kind: 'text', value: 'text=' + txt, score: 65 });
    }
    const xp = getXPath(el);
    if (xp) candidates.push({ kind: 'xpath', value: 'xpath=' + xp, score: 50 });

    if (candidates.length === 0) {
      candidates.push({ kind: 'css', value: tag, score: 30 });
    }
    candidates.sort((a, b) => b.score - a.score);
    return { primary: candidates[0].value, candidates, tag };
  };

  const emit = (payload) => {
    try {
      console.debug(PREFIX + JSON.stringify({ ...payload, tabId: TAB_ID, url: location.href, timestamp: Date.now() }));
    } catch {}
  };

  let inputTimer = null;
  let lastInputTarget = null;
  let dragSourceLocator = null;

  const onClick = (e) => {
    const el = e.target;
    if (!el || el === indicator) return;
    emit({ type: 'click', target: buildLocator(el), name: 'Click ' + (el.innerText || el.tagName || '').trim().slice(0, 28) });
  };

  const onDblClick = (e) => {
    const el = e.target;
    if (!el) return;
    emit({ type: 'dblclick', target: buildLocator(el), name: 'Double-click ' + el.tagName.toLowerCase() });
  };

  const onContextMenu = (e) => {
    const el = e.target;
    if (!el) return;
    emit({ type: 'rightclick', target: buildLocator(el), name: 'Right-click ' + el.tagName.toLowerCase() });
  };

  const onInput = (e) => {
    const el = e.target;
    if (!el || !('value' in el)) return;
    const sensitive = isSensitiveEl(el);
    const val = sensitive ? '{{user_input}}' : String(el.value || '');
    lastInputTarget = el;
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => {
      if (lastInputTarget !== el) return;
      emit({
        type: 'input',
        target: buildLocator(el),
        value: val,
        sensitive,
        name: 'Type into ' + (el.getAttribute('name') || el.getAttribute('placeholder') || el.tagName.toLowerCase()),
      });
    }, 280);
  };

  const onChange = (e) => {
    const el = e.target;
    if (!el) return;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'select') {
      emit({ type: 'select', target: buildLocator(el), value: el.value, name: 'Select ' + el.value });
    } else if (type === 'checkbox' || type === 'radio') {
      emit({ type: 'check', target: buildLocator(el), value: String(Boolean(el.checked)), name: (el.checked ? 'Check ' : 'Uncheck ') + (el.name || type) });
    } else if (type === 'file') {
      const names = Array.from(el.files || []).map((f) => f.name).join(', ');
      emit({ type: 'input', target: buildLocator(el), value: names || '{{file_path}}', name: 'File select' });
    }
  };

  const onSubmit = (e) => {
    const el = e.target;
    if (!el) return;
    emit({ type: 'submit', target: buildLocator(el), name: 'Submit form' });
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'Tab' || ((e.ctrlKey || e.metaKey) && e.key.length === 1)) {
      const combo = (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + e.key;
      emit({ type: 'keypress', value: combo, target: e.target ? buildLocator(e.target) : undefined, name: 'Press ' + combo });
    }
  };

  let scrollTimer = null;
  const onScroll = () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      emit({ type: 'scroll', value: String(Math.round(window.scrollY)), name: 'Scroll to y=' + Math.round(window.scrollY) });
    }, 350);
  };

  const onDragStart = (e) => {
    if (e.target) dragSourceLocator = buildLocator(e.target);
  };

  const onDrop = (e) => {
    if (dragSourceLocator && e.target) {
      emit({ type: 'drag', target: dragSourceLocator, dropTarget: buildLocator(e.target), name: 'Drag and drop' });
      dragSourceLocator = null;
    }
  };

  document.addEventListener('click', onClick, true);
  document.addEventListener('dblclick', onDblClick, true);
  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onChange, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);
  document.addEventListener('dragstart', onDragStart, true);
  document.addEventListener('drop', onDrop, true);

  window.__roseraStopRecorder = () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('dblclick', onDblClick, true);
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('change', onChange, true);
    document.removeEventListener('submit', onSubmit, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('dragstart', onDragStart, true);
    document.removeEventListener('drop', onDrop, true);
    indicator.remove();
    delete window.__roseraRecorderInstalled;
    delete window.__roseraStopRecorder;
  };
})();
`;
}
