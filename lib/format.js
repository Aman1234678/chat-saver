/* Chat Saver - Markdown serializer + helpers. Pure functions, no DOM, no network. */
(function (g) {
  'use strict';
  const CS = (g.ChatSaver = g.ChatSaver || {});

  // ---------- escaping ----------
  function escMd(t) {
    return t
      .replace(/\\/g, '\\\\')
      .replace(/([*`\[\]])/g, '\\$1')
      .replace(/~~/g, '\\~\\~')
      .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_')
      .replace(/<(?=[A-Za-z\/!?])/g, '\\<');
  }

  /** Escape characters that would turn a line into a heading, list, quote or rule. */
  function escLineStart(line) {
    if (/^\s*(-{3,}|={3,}|_{3,}|\*{3,})\s*$/.test(line)) return line.replace(/\S/, '\\$&');
    return line
      .replace(/^(\s*)([#>+-])(\s|$)/, '$1\\$2$3')
      .replace(/^(\s*)(\d+)([.)])(\s|$)/, '$1$2\\$3$4')
      .replace(/^(\s*)(#{1,6})(?=\s)/, '$1\\$2');
  }

  function codeSpan(t) {
    const runs = t.match(/`+/g) || [];
    const n = runs.reduce((m, r) => Math.max(m, r.length), 0);
    const d = '`'.repeat(n + 1);
    const pad = /^`|`$|^ | $/.test(t) ? ' ' : '';
    return d + pad + t + pad + d;
  }

  function hrefSafe(h) {
    return h.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  }

  // ---------- inline ----------
  function runsMd(runs, cell) {
    let out = '';
    for (const r of runs) {
      if (r.br) { out += cell ? '<br>' : '  \n'; continue; }
      let s;
      if (r.raw) s = r.t;
      else if (r.c) s = codeSpan(cell ? r.t.replace(/\n/g, ' ') : r.t);
      else s = escMd(r.t);
      if (cell) s = s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
      let core = m[2];
      if (core && !r.c && !r.raw) {
        if (r.b && r.i) core = '***' + core + '***';
        else if (r.b) core = '**' + core + '**';
        else if (r.i) core = '*' + core + '*';
      } else if (core && r.c) {
        if (r.b) core = '**' + core + '**';
        if (r.i) core = '*' + core + '*';
      }
      if (core && r.href) core = '[' + core + '](' + hrefSafe(r.href) + ')';
      out += m[1] + core + m[3];
    }
    return out;
  }

  function paragraphMd(runs) {
    return runsMd(runs, false).split('\n').map(escLineStart).join('\n');
  }

  // ---------- blocks ----------
  function indentLines(text, first, rest) {
    return text.split('\n').map((l, i) => (i === 0 ? first + l : l ? rest + l : l)).join('\n');
  }

  function blocksMd(blocks, shift, tight) {
    const parts = [];
    let prev = null;
    for (const b of blocks) {
      const md = blockMd(b, shift, tight);
      if (md === '') continue;
      if (prev) parts.push(tight && prev.type === 'p' && b.type === 'list' ? '\n' : '\n\n');
      parts.push(md);
      prev = b;
    }
    return parts.join('');
  }

  function blockMd(b, shift, tight) {
    switch (b.type) {
      case 'p': return paragraphMd(b.runs);
      case 'h': {
        const lvl = Math.min(6, b.level + (shift || 0));
        return '#'.repeat(lvl) + ' ' + runsMd(b.runs, false).replace(/\s*\n\s*/g, ' ').trim();
      }
      case 'code': {
        const longest = (b.text.match(/`{3,}/g) || []).reduce((m, r) => Math.max(m, r.length), 2);
        const fence = '`'.repeat(longest + 1);
        const lang = (b.lang || '').replace(/[^\w+#.-]/g, '');
        return fence + lang + '\n' + b.text + '\n' + fence;
      }
      case 'list':
        return b.items.map((item, i) => {
          const label = b.ordered ? (b.start + i) + '. ' : '- ';
          const body = blocksMd(item, shift, true);
          return indentLines(body, label, ' '.repeat(label.length)).replace(/\s+$/, '');
        }).join('\n');
      case 'quote':
        return blocksMd(b.blocks, shift, tight).split('\n').map((l) => (l ? '> ' + l : '>')).join('\n');
      case 'table': {
        const cols = Math.max(...b.rows.map((r) => r.length));
        const row = (r) => '| ' + Array.from({ length: cols }, (_, i) =>
          (r[i] ? runsMd(r[i], true).trim() : '') || ' ').join(' | ') + ' |';
        const sep = '| ' + Array(cols).fill('---').join(' | ') + ' |';
        return [row(b.rows[0]), sep].concat(b.rows.slice(1).map(row)).join('\n');
      }
      case 'hr': return '---';
      default: return '';
    }
  }

  // ---------- document ----------
  function pad2(n) { return String(n).padStart(2, '0'); }
  function dateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  /** doc = {title, siteName, exportedAt:Date, messages:[{role, speaker, blocks}]} */
  function buildMarkdown(doc) {
    const title = (doc.title || 'Conversation').replace(/\s+/g, ' ');
    const out = [
      '# ' + escMd(title),
      '',
      '*Exported from ' + doc.siteName + ' on ' + dateStr(doc.exportedAt) + ' with Chat Saver. ' +
        doc.messages.length + ' message' + (doc.messages.length === 1 ? '' : 's') + '.*',
    ];
    for (const m of doc.messages) {
      out.push('', '---', '', '## ' + m.speaker, '', blocksMd(m.blocks, 2));
    }
    return out.join('\n').replace(/\n{3,}/g, (s, off, str) => s) + '\n';
  }

  // ---------- misc helpers ----------
  function blocksToPlain(blocks) {
    const parts = [];
    for (const b of blocks) {
      if (b.runs) parts.push(b.runs.map((r) => (r.br ? ' ' : r.t)).join(''));
      else if (b.type === 'code') parts.push(b.text.replace(/\s+/g, ' '));
      else if (b.type === 'list') b.items.forEach((it) => parts.push(blocksToPlain(it)));
      else if (b.type === 'quote') parts.push(blocksToPlain(b.blocks));
      else if (b.type === 'table') b.rows.forEach((r) => parts.push(r.map((c) => c.map((x) => x.t || ' ').join('')).join(' | ')));
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function safeFilename(title, fallback) {
    let s = (title || '')
      .normalize('NFKC')
      .replace(/[\u0000-\u001f\u007f<>:"\/\\|?*]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.]+|[\s.]+$/g, '');
    if (s.length > 100) s = s.slice(0, 100).replace(/\s+\S*$/, '').trim() || s.slice(0, 100);
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s = '_' + s;
    return s || fallback;
  }

  CS.escMd = escMd;
  CS.blocksMd = blocksMd;
  CS.buildMarkdown = buildMarkdown;
  CS.blocksToPlain = blocksToPlain;
  CS.safeFilename = safeFilename;
  CS.dateStr = dateStr;
})(globalThis);
