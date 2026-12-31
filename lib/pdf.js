/*
 * Chat Saver - dependency-free PDF writer.
 * Produces a real text PDF (selectable/searchable) using the 14 standard fonts
 * (Helvetica family + Courier), so nothing needs to be downloaded or bundled.
 * Limitation: standard fonts cover Latin-1 + common punctuation only; other scripts become "?".
 */
(function (g) {
  'use strict';
  const CS = (g.ChatSaver = g.ChatSaver || {});

  // ---- Helvetica / Helvetica-Bold advance widths for ASCII 32..126 (1000 units/em) ----
  const rep = (n, v) => Array(n).fill(v);
  const HR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    ...rep(10, 556), 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
    334, 260, 334, 584];
  const HB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    ...rep(10, 556), 333, 333, 584, 584, 584, 611, 975,
    722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    333, 278, 333, 584, 556, 333,
    556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
    389, 280, 389, 584];
  const FONTS = { R: 'Helvetica', B: 'Helvetica-Bold', I: 'Helvetica-Oblique', BI: 'Helvetica-BoldOblique', M: 'Courier' };
  const FKEYS = ['R', 'B', 'I', 'BI', 'M'];
  const FNAME = { R: 'F1', B: 'F2', I: 'F3', BI: 'F4', M: 'F5' };

  const WIN = { 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96,
    0x2014: 0x97, 0x2026: 0x85, 0x20ac: 0x80, 0x2122: 0x99, 0x2020: 0x86, 0x2021: 0x87 };
  const SUBS = { '\u2192': '->', '\u2190': '<-', '\u2265': '>=', '\u2264': '<=', '\u2260': '!=',
    '\u2713': 'v', '\u2714': 'v', '\u2717': 'x', '\u00a0': ' ', '\u2212': '-', '\u2011': '-',
    '\u200b': '', '\ufe0f': '', '\u200d': '' };

  /** Unicode string -> "byte string" (each char code = WinAnsi byte). */
  function enc(s) {
    let out = '';
    for (const ch of s) {
      if (SUBS[ch] !== undefined) { out += SUBS[ch]; continue; }
      const c = ch.codePointAt(0);
      if (c === 9) out += '    ';
      else if (c === 10) out += '\n';
      else if (c < 32 || c === 127) continue;
      else if (c < 127 || (c >= 160 && c <= 255)) out += ch;
      else if (WIN[c]) out += String.fromCharCode(WIN[c]);
      else out += '?';
    }
    return out;
  }

  function cw(font, code) {
    if (font === 'M') return 600;
    if (code >= 32 && code <= 126) return (font === 'B' || font === 'BI' ? HB : HR)[code - 32];
    return code === 0x95 ? 350 : 556;
  }
  function sw(font, str, size) {
    let w = 0;
    for (let i = 0; i < str.length; i++) w += cw(font, str.charCodeAt(i));
    return (w * size) / 1000;
  }
  const hex = (s) => { let o = ''; for (let i = 0; i < s.length; i++) o += s.charCodeAt(i).toString(16).padStart(2, '0'); return o; };
  const n2 = (n) => (Math.round(n * 100) / 100).toString();

  function buildPdf(doc) {
    const PW = 595.28, PH = 841.89, M = 54, CWID = PW - 2 * M, TOP = PH - M, BOT = M;
    const pages = [];
    let page, y;
    const newPage = () => { page = { ops: [], links: [] }; pages.push(page); y = TOP; };
    const ensure = (h) => { if (!(y - h >= BOT)) newPage(); };
    const color = (c) => n2(c[0]) + ' ' + n2(c[1]) + ' ' + n2(c[2]);
    const INK = [0.1, 0.12, 0.16], GRAY = [0.4, 0.43, 0.48], LINK = [0.08, 0.3, 0.78], CODEC = [0.62, 0.16, 0.3];

    function rect(x, yb, w, h, fill) { page.ops.push(color(fill) + ' rg ' + n2(x) + ' ' + n2(yb) + ' ' + n2(w) + ' ' + n2(h) + ' re f'); }
    function strokeRect(x, yb, w, h) { page.ops.push('0.78 0.8 0.83 RG 0.5 w ' + n2(x) + ' ' + n2(yb) + ' ' + n2(w) + ' ' + n2(h) + ' re S'); }
    function textAt(x, base, font, size, str, col) {
      if (!str) return;
      page.ops.push('BT ' + color(col) + ' rg /' + FNAME[font] + ' ' + n2(size) + ' Tf ' + n2(x) + ' ' + n2(base) + ' Td <' + hex(str) + '> Tj ET');
    }

    // ---- inline layout: runs -> lines of segments ----
    function tokens(runs, size, opts) {
      const toks = [];
      for (const r of runs) {
        if (r.br) { toks.push({ br: true }); continue; }
        const font = r.c ? 'M' : (r.b || opts.bold) && r.i ? 'BI' : r.b || opts.bold ? 'B' : r.i ? 'I' : 'R';
        const fs = r.c ? size * 0.92 : size;
        const col = r.href ? LINK : r.c ? CODEC : opts.color || INK;
        for (const part of enc(r.t).split(/( +|\n)/)) {
          if (part === '') continue;
          if (part === '\n') { toks.push({ br: true }); continue; }
          toks.push({ t: part, font, fs, col, href: r.href, sp: /^ +$/.test(part), w: sw(font, part, fs) });
        }
      }
      return toks;
    }

    function layout(runs, size, width, opts) {
      const lines = [];
      let cur = [], cwid = 0;
      const push = (t) => {
        const p = cur[cur.length - 1];
        if (p && p.font === t.font && p.col === t.col && p.href === t.href && p.fs === t.fs) { p.t += t.t; p.w += t.w; }
        else cur.push({ t: t.t, font: t.font, fs: t.fs, col: t.col, href: t.href, w: t.w });
        cwid += t.w;
      };
      const endLine = () => {
        while (cur.length && /^ *$/.test(cur[cur.length - 1].t)) cur.pop();
        const last = cur[cur.length - 1];
        if (last) { const tr = last.t.replace(/ +$/, ''); last.w = sw(last.font, tr, last.fs); last.t = tr; }
        lines.push(cur); cur = []; cwid = 0;
      };
      for (const t of tokens(runs, size, opts || {})) {
        if (t.br) { endLine(); continue; }
        if (t.sp && !cur.length) continue;
        if (cwid + t.w > width + 0.01 && cur.length && !t.sp) endLine();
        if (t.w > width) { // very long word: split by characters
          let piece = '';
          for (const ch of t.t) {
            if (sw(t.font, piece + ch, t.fs) > width && piece) {
              push({ ...t, t: piece, w: sw(t.font, piece, t.fs) }); endLine(); piece = '';
            }
            piece += ch;
          }
          if (piece) push({ ...t, t: piece, w: sw(t.font, piece, t.fs) });
        } else push(t);
      }
      if (cur.length || !lines.length) endLine();
      return lines;
    }

    function drawSegs(segs, x, base) {
      for (const s of segs) {
        textAt(x, base, s.font, s.fs, s.t, s.col);
        if (s.href && s.t.trim()) {
          page.ops.push(color(LINK) + ' RG 0.5 w ' + n2(x) + ' ' + n2(base - 1.5) + ' m ' + n2(x + s.w) + ' ' + n2(base - 1.5) + ' l S');
          page.links.push({ r: [x, base - 3, x + s.w, base + s.fs], uri: s.href });
        }
        x += s.w;
      }
    }

    function drawLines(lines, ctx, size, lead) {
      for (const segs of lines) {
        ensure(lead);
        const base = y - (lead - size) / 2 - size * 0.8;
        for (const bx of ctx.bars) rect(bx, y - lead, 2.5, lead, [0.78, 0.8, 0.84]);
        if (ctx.pend) {
          const lw = sw('R', ctx.pend.label, size);
          textAt(ctx.pend.xr - lw, base, 'R', size, ctx.pend.label, GRAY);
          ctx.pend = null;
        }
        drawSegs(segs, ctx.x, base);
        y -= lead;
      }
    }

    // ---- blocks ----
    const HS = [19, 15.5, 13, 12, 11, 10.5];
    function renderBlocks(blocks, ctx) { for (const b of blocks) renderBlock(b, ctx); }

    function renderBlock(b, ctx) {
      switch (b.type) {
        case 'p': {
          const lines = layout(b.runs, 10.5, ctx.w, { color: ctx.bars.length ? GRAY : null });
          drawLines(lines, ctx, 10.5, 14.5);
          y -= ctx.tight ? 2.5 : 6;
          break;
        }
        case 'h': {
          const s = HS[Math.min(5, b.level - 1)];
          ensure(s * 1.3 + 36);
          y -= s * 0.35;
          drawLines(layout(b.runs, s, ctx.w, { bold: true }), ctx, s, s * 1.3);
          y -= 4;
          break;
        }
        case 'code': codeBlock(b, ctx); break;
        case 'list': {
          b.items.forEach((item, i) => {
            const label = b.ordered ? (b.start + i) + '.' : (ctx.depth ? '-' : '\x95');
            const ind = Math.max(18, sw('R', label, 10.5) + 9);
            const c2 = { ...ctx, x: ctx.x + ind, w: ctx.w - ind, tight: true, depth: (ctx.depth || 0) + 1,
              pend: { label, xr: ctx.x + ind - 5 } };
            renderBlocks(item, c2);
          });
          y -= 3;
          break;
        }
        case 'quote':
          renderBlocks(b.blocks, { ...ctx, x: ctx.x + 14, w: ctx.w - 14, bars: ctx.bars.concat(ctx.x + 3), pend: null });
          break;
        case 'hr':
          ensure(14);
          page.ops.push('0.8 0.82 0.85 RG 0.7 w ' + n2(ctx.x) + ' ' + n2(y - 6) + ' m ' + n2(ctx.x + ctx.w) + ' ' + n2(y - 6) + ' l S');
          y -= 14;
          break;
        case 'table': table(b, ctx); break;
      }
    }

    function codeBlock(b, ctx) {
      const size = 8.5, lead = 11.4, padX = 6, cwd = 0.6 * size;
      const maxChars = Math.max(10, Math.floor((ctx.w - 2 * padX) / cwd));
      const rows = [];
      for (const raw of enc(b.text).split('\n')) {
        if (raw.length <= maxChars) rows.push(raw);
        else for (let i = 0; i < raw.length; i += maxChars) rows.push(raw.slice(i, i + maxChars));
      }
      const BG = [0.95, 0.955, 0.965];
      ensure(lead * 3 + 6);
      if (b.lang) {
        ensure(lead + 4);
        rect(ctx.x, y - lead - 2, ctx.w, lead + 2, [0.9, 0.91, 0.935]);
        textAt(ctx.x + padX, y - lead + 1.5, 'B', 7.5, enc(b.lang), GRAY);
        y -= lead + 2;
      } else { ensure(4); rect(ctx.x, y - 4, ctx.w, 4, BG); y -= 4; }
      for (const row of rows) {
        ensure(lead);
        rect(ctx.x, y - lead, ctx.w, lead, BG);
        textAt(ctx.x + padX, y - lead + 2.8, 'M', size, row, INK);
        y -= lead;
      }
      ensure(4); rect(ctx.x, y - 4, ctx.w, 4, BG); y -= 10;
    }

    function table(b, ctx) {
      const size = 9, lead = 12, pad = 4;
      const cols = Math.max(...b.rows.map((r) => r.length));
      const total = ctx.w;
      const nat = Array(cols).fill(0), minw = Array(cols).fill(0);
      b.rows.forEach((row, ri) => {
        for (let c = 0; c < cols; c++) {
          const toks = tokens(row[c] || [], size, { bold: ri === 0 });
          let wsum = 0, longest = 0;
          for (const t of toks) { if (t.br) continue; wsum += t.w; if (!t.sp) longest = Math.max(longest, t.w); }
          nat[c] = Math.max(nat[c], wsum + 2 * pad);
          minw[c] = Math.max(minw[c], Math.min(longest + 2 * pad, total / 2));
        }
      });
      const sumNat = nat.reduce((a, c) => a + c, 0);
      let w;
      if (sumNat <= total) w = nat.map((n) => (n * total) / sumNat);
      else {
        const sumMin = minw.reduce((a, c) => a + c, 0);
        if (sumMin >= total) w = Array(cols).fill(total / cols);
        else {
          const extra = nat.map((n, i) => n - minw[i]);
          const sumExtra = extra.reduce((a, c) => a + c, 0);
          const k = Math.min(1, (total - sumMin) / sumExtra);
          w = minw.map((m, i) => m + extra[i] * k);
        }
      }
      b.rows.forEach((row, ri) => {
        const cells = w.map((cwd, c) => layout(row[c] || [], size, cwd - 2 * pad, { bold: ri === 0 }));
        const nLines = Math.max(...cells.map((l) => l.length));
        let i = 0;
        while (i < nLines) {
          let avail = Math.floor((y - BOT - 2 * pad) / lead);
          if (avail < 1) { newPage(); avail = Math.floor((y - BOT - 2 * pad) / lead); }
          const n = Math.min(avail, nLines - i);
          const h = n * lead + 2 * pad;
          let x = ctx.x;
          w.forEach((cwd, c) => {
            if (ri === 0) rect(x, y - h, cwd, h, [0.92, 0.93, 0.95]);
            strokeRect(x, y - h, cwd, h);
            cells[c].slice(i, i + n).forEach((segs, k) => {
              drawSegs(segs, x + pad, y - pad - (lead - size) / 2 - size * 0.8 - k * lead);
            });
            x += cwd;
          });
          y -= h;
          i += n;
        }
      });
      y -= 8;
    }

    // ---- document ----
    newPage();
    const base = { x: M, w: CWID, bars: [], pend: null, depth: 0 };
    drawLines(layout([{ t: doc.title || 'Conversation' }], 21, CWID, { bold: true }), base, 21, 27);
    drawLines(layout([{ t: 'Exported from ' + doc.siteName + ' on ' + CS.dateStr(doc.exportedAt) + ' with Chat Saver  |  ' +
      doc.messages.length + ' message' + (doc.messages.length === 1 ? '' : 's') }], 9, CWID, { color: GRAY }), base, 9, 12);
    y -= 6;

    for (const m of doc.messages) {
      ensure(22 + 3 * 14.5);
      y -= 8;
      rect(M, y - 20, CWID, 20, m.role === 'user' ? [0.86, 0.91, 0.97] : [0.9, 0.94, 0.92]);
      rect(M, y - 20, 3, 20, m.role === 'user' ? [0.2, 0.42, 0.8] : [0.1, 0.5, 0.4]);
      textAt(M + 10, y - 14, 'B', 11, enc(m.speaker), INK);
      y -= 26;
      renderBlocks(m.blocks, { ...base });
    }

    // footers
    pages.forEach((p, i) => {
      page = p;
      const label = 'Page ' + (i + 1) + ' of ' + pages.length;
      textAt(PW - M - sw('R', label, 8), 30, 'R', 8, label, GRAY);
      textAt(M, 30, 'R', 8, enc((doc.title || 'Conversation').slice(0, 70)), GRAY);
    });

    // ---- serialize ----
    const objs = [null, null];
    const add = (s) => objs.push(s);
    FKEYS.forEach((k) => add('<< /Type /Font /Subtype /Type1 /BaseFont /' + FONTS[k] + ' /Encoding /WinAnsiEncoding >>'));
    let u16 = 'FEFF';
    for (let i = 0; i < (doc.title || '').length; i++) u16 += doc.title.charCodeAt(i).toString(16).padStart(4, '0');
    const d = doc.exportedAt;
    const stamp = 'D:' + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0') +
      String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0') + String(d.getUTCSeconds()).padStart(2, '0') + 'Z';
    add('<< /Title <' + u16 + '> /Producer (Chat Saver) /CreationDate (' + stamp + ') >>'); // object 8
    const fontRes = FKEYS.map((k, i) => '/' + FNAME[k] + ' ' + (3 + i) + ' 0 R').join(' ');
    const kids = [];
    for (const p of pages) {
      const annots = p.links.map((l) => {
        const uri = encodeURI(l.uri).replace(/[()\\]/g, (c) => '\\' + c);
        add('<< /Type /Annot /Subtype /Link /Rect [' + l.r.map(n2).join(' ') + '] /Border [0 0 0] /A << /S /URI /URI (' + uri + ') >> >>');
        return objs.length;
      });
      const stream = p.ops.join('\n');
      add('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
      const content = objs.length;
      add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + n2(PW) + ' ' + n2(PH) + '] /Resources << /Font << ' + fontRes +
        ' >> >> /Contents ' + content + ' 0 R' + (annots.length ? ' /Annots [' + annots.map((a) => a + ' 0 R').join(' ') + ']' : '') + ' >>');
      kids.push(objs.length);
    }
    objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[1] = '<< /Type /Pages /Kids [' + kids.map((k) => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>';

    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    const xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' +
      offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 8 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }

  CS.buildPdf = buildPdf;
})(globalThis);
