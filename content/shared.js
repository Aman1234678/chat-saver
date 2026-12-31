/*
 * Chat Saver - shared DOM -> block-model converter (runs in the page as a content script).
 *
 * Block model (plain JSON, sent to the popup):
 *   {type:'p',     runs:[Run]}
 *   {type:'h',     level:1-6, runs:[Run]}
 *   {type:'code',  lang:string, text:string}
 *   {type:'list',  ordered:bool, start:number, items:[[Block]]}
 *   {type:'table', rows:[[ [Run] ]]}            // first row = header
 *   {type:'quote', blocks:[Block]}
 *   {type:'hr'}
 * Run: {t:string, b?, i?, c?(inline code), raw?(math), href?} or {br:true}
 *
 * Nothing in this file knows about a specific website. Site adapters live in content/sites/.
 */
(function (g) {
  'use strict';
  const CS = (g.ChatSaver = g.ChatSaver || {});
  CS.sites = CS.sites || {};

  const SKIP_TAGS = new Set(['script', 'style', 'svg', 'button', 'nav', 'textarea', 'input',
    'select', 'noscript', 'template', 'iframe', 'canvas', 'audio', 'video', 'link', 'meta']);
  const CONTAINERS = new Set(['div', 'section', 'article', 'main', 'figure', 'figcaption',
    'details', 'summary', 'aside', 'header', 'footer', 'dl', 'dd', 'dt', 'li', 'tbody', 'thead']);
  const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,ul,ol,pre,table,blockquote,hr,div';
  const NOISE_WORDS = /^(copy|copied|copy code|download|edit|run|preview|collapse|expand|code)$/i;

  function isSkipped(el) {
    if (SKIP_TAGS.has(el.localName)) return true;
    if (el.getAttribute('aria-hidden') === 'true') return true;
    if (el.hasAttribute('hidden')) return true;
    if (el.classList && el.classList.contains('sr-only')) return true;
    return false;
  }

  // ---------- inline ----------
  function pushRun(out, t, st) {
    if (!t) return;
    const r = { t };
    if (st.b) r.b = 1;
    if (st.i) r.i = 1;
    if (st.c) r.c = 1;
    if (st.href) r.href = st.href;
    out.push(r);
  }

  function inlineNode(n, st, out) {
    if (n.nodeType === 3) {
      const t = st.c ? n.nodeValue : n.nodeValue.replace(/[\s\u00a0]+/g, ' ');
      pushRun(out, t, st);
      return;
    }
    if (n.nodeType !== 1 || isSkipped(n)) return;
    const tag = n.localName;
    if (n.classList.contains('katex')) {
      const ann = n.querySelector('annotation[encoding="application/x-tex"]');
      if (ann) {
        const display = n.closest('.katex-display');
        out.push({ t: display ? '$$' + ann.textContent + '$$' : '$' + ann.textContent + '$', raw: 1 });
        return;
      }
    }
    switch (tag) {
      case 'br': out.push({ br: true }); return;
      case 'strong': case 'b': inlineRuns(n, Object.assign({}, st, { b: true }), out); return;
      case 'em': case 'i': inlineRuns(n, Object.assign({}, st, { i: true }), out); return;
      case 'code': case 'kbd': case 'samp':
        inlineRuns(n, Object.assign({}, st, { c: true }), out); return;
      case 'a': {
        let abs = '';
        try { abs = new URL(n.getAttribute('href') || '', g.location.href).href; } catch (e) { /* ignore */ }
        inlineRuns(n, /^(https?:|mailto:)/i.test(abs) ? Object.assign({}, st, { href: abs }) : st, out);
        return;
      }
      case 'img': {
        const alt = n.getAttribute('alt');
        pushRun(out, alt ? '[image: ' + alt + ']' : '[image]', st);
        return;
      }
      default:
        inlineRuns(n, st, out);
        if (tag === 'p' || tag === 'div' || tag === 'li') pushRun(out, ' ', st);
    }
  }

  function inlineRuns(node, st, out) {
    for (const n of node.childNodes) inlineNode(n, st, out);
    return out;
  }

  function sameStyle(a, b) {
    return !a.br && !b.br && !!a.b === !!b.b && !!a.i === !!b.i && !!a.c === !!b.c &&
      !!a.raw === !!b.raw && (a.href || '') === (b.href || '');
  }

  /** Collapse whitespace across runs, trim the ends, merge neighbours with identical style. */
  function tidy(runs) {
    let prevSpace = true;
    for (const r of runs) {
      if (r.br) { prevSpace = true; continue; }
      if (r.c || r.raw) { prevSpace = false; continue; }
      if (prevSpace) r.t = r.t.replace(/^ +/, '');
      prevSpace = / $/.test(r.t);
    }
    const out = runs.filter((r) => r.br || r.t !== '');
    while (out.length && out[0].br) out.shift();
    while (out.length) {
      const last = out[out.length - 1];
      if (last.br) { out.pop(); continue; }
      if (!last.c && !last.raw) last.t = last.t.replace(/ +$/, '');
      if (last.t === '') { out.pop(); continue; }
      break;
    }
    const merged = [];
    for (const r of out) {
      const p = merged[merged.length - 1];
      if (p && sameStyle(p, r)) p.t += r.t; else merged.push(r);
    }
    return merged;
  }

  // ---------- code ----------
  function codeTextOf(el) {
    const lines = el.querySelectorAll('.cm-line'); // CodeMirror-style renderers
    if (lines.length) return Array.from(lines, (l) => l.textContent).join('\n');
    return el.textContent; // keeps newlines and indentation exactly as rendered
  }

  function findLang(wrapper, codeEl) {
    const dl = codeEl.getAttribute('data-language') ||
      (codeEl.parentElement && codeEl.parentElement.getAttribute('data-language'));
    if (dl) return dl;
    for (const el of [codeEl, codeEl.parentElement, wrapper]) {
      if (!el) continue;
      const m = (el.getAttribute('class') || '').match(/(?:language|lang)-([\w+#.-]+)/);
      if (m) return m[1];
    }
    // Header label such as <div>python</div> placed before the code element.
    const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (codeEl.contains(node)) continue;
      const t = node.nodeValue.trim();
      if (!t || NOISE_WORDS.test(t)) continue;
      return /^[A-Za-z0-9+#._-]{1,20}$/.test(t) ? t.toLowerCase() : '';
    }
    return '';
  }

  function codeBlock(wrapper) {
    const pre = wrapper.localName === 'pre' ? wrapper : wrapper.querySelector('pre');
    const codeEl = pre.querySelector('code') || pre.querySelector('.cm-content') || pre;
    const text = codeTextOf(codeEl).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
    return { type: 'code', lang: findLang(wrapper, codeEl), text };
  }

  function isCodeWrapper(n) {
    const pre = n.localName === 'pre' ? n : n.querySelector('pre');
    if (!pre) return false;
    if (n.localName === 'pre') return true;
    if (n.querySelectorAll('pre').length !== 1) return false;
    return n.textContent.length - pre.textContent.length < 60; // only a small header around it
  }

  // ---------- blocks ----------
  function walkBlocks(node, out) {
    let buf = [];
    const flush = () => {
      const runs = tidy(buf);
      if (runs.length) out.push({ type: 'p', runs });
      buf = [];
    };
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { inlineNode(n, {}, buf); continue; }
      if (n.nodeType !== 1 || isSkipped(n)) continue;
      const tag = n.localName;
      if (/^h[1-6]$/.test(tag)) {
        flush();
        const runs = tidy(inlineRuns(n, {}, []));
        if (runs.length) out.push({ type: 'h', level: +tag[1], runs });
      } else if (tag === 'p') {
        flush();
        const runs = tidy(inlineRuns(n, {}, []));
        if (runs.length) out.push({ type: 'p', runs });
      } else if (tag === 'ul' || tag === 'ol') {
        flush();
        const items = [];
        for (const li of n.children) {
          if (li.localName !== 'li' || isSkipped(li)) continue;
          const blocks = [];
          walkBlocks(li, blocks);
          items.push(blocks);
        }
        if (items.length) {
          out.push({ type: 'list', ordered: tag === 'ol', start: parseInt(n.getAttribute('start') || '1', 10) || 1, items });
        }
      } else if (tag === 'pre') {
        flush(); out.push(codeBlock(n));
      } else if (tag === 'table') {
        flush();
        const rows = [];
        for (const tr of n.querySelectorAll('tr')) {
          const cells = Array.from(tr.children).filter((c) => /^t[hd]$/.test(c.localName));
          if (cells.length) rows.push(cells.map((c) => tidy(inlineRuns(c, {}, []))));
        }
        if (rows.length) out.push({ type: 'table', rows });
      } else if (tag === 'blockquote') {
        flush();
        const blocks = [];
        walkBlocks(n, blocks);
        if (blocks.length) out.push({ type: 'quote', blocks });
      } else if (tag === 'hr') {
        flush(); out.push({ type: 'hr' });
      } else if (CONTAINERS.has(tag) || n.querySelector(BLOCK_SEL)) {
        flush();
        if (isCodeWrapper(n)) out.push(codeBlock(n)); else walkBlocks(n, out);
      } else {
        inlineNode(n, {}, buf);
      }
    }
    flush();
    return out;
  }

  /** Plain user text (innerText) -> blocks. Keeps ``` fences and indented chunks as code. */
  function textToBlocks(text) {
    const blocks = [];
    const src = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    const re = /```([\w+#.-]*)[ \t]*\n([\s\S]*?)(?:\n```|$)/g;
    let last = 0, m;
    const plain = (chunk) => {
      for (const para of chunk.split(/\n{2,}/)) {
        if (!para.trim()) continue;
        if (/^( {2,}|\t)\S/m.test(para)) {
          blocks.push({ type: 'code', lang: '', text: para.replace(/^\n+|\n+$/g, '') });
          continue;
        }
        const runs = [];
        para.trim().split('\n').forEach((line, i) => {
          if (i) runs.push({ br: true });
          runs.push({ t: line.trim() });
        });
        blocks.push({ type: 'p', runs });
      }
    };
    while ((m = re.exec(src))) {
      plain(src.slice(last, m.index));
      blocks.push({ type: 'code', lang: m[1] || '', text: m[2].replace(/\n+$/, '') });
      last = re.lastIndex;
    }
    plain(src.slice(last));
    return blocks;
  }

  CS.dom = {
    elToBlocks: (el) => walkBlocks(el, []),
    textToBlocks,
    /** Drop elements nested inside other matched elements; keeps document order. */
    outermost: (els) => els.filter((e) => !els.some((o) => o !== e && o.contains(e))),
    cleanTitle: (t, suffixes) => {
      let s = (t || '').replace(/\s+/g, ' ').trim();
      for (const x of suffixes) s = s.replace(x, '').trim();
      return s;
    },
  };
})(globalThis);
