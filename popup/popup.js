/* Chat Saver popup. Talks only to the content script of the active tab; no network access. */
(function () {
  'use strict';
  const CS = globalThis.ChatSaver;
  const $ = (id) => document.getElementById(id);
  const FILES = ['content/shared.js', 'content/sites/chatgpt.js', 'content/sites/claude.js', 'content/content.js'];
  const HOSTS = /^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai)\//;
  const S = { tabId: null, siteName: '', siteId: '', messages: [], selected: new Set(), mode: 'full', busy: false };

  function status(msg, kind) {
    const el = $('status');
    el.hidden = !msg;
    el.textContent = msg || '';
    el.className = kind || '';
  }
  function setBusy(b) {
    S.busy = b;
    updateCounts();
  }
  const send = (msg) => chrome.tabs.sendMessage(S.tabId, msg);

  async function ping() {
    try { return await send({ type: 'CS_PING' }); } catch (e) { /* not injected yet */ }
    await chrome.scripting.executeScript({ target: { tabId: S.tabId }, files: FILES });
    return send({ type: 'CS_PING' });
  }

  function updateCounts() {
    const total = S.messages.length;
    const sel = S.mode === 'full' ? total : S.selected.size;
    $('total').textContent = total;
    $('selected').textContent = S.selected.size;
    const disabled = S.busy || total === 0 || sel === 0;
    $('exportMd').disabled = disabled;
    $('exportPdf').disabled = disabled;
    $('rescan').disabled = S.busy;
    if (!S.busy && total > 0 && sel === 0) status('Select at least one message to export.');
  }

  function renderList() {
    const ul = $('list');
    ul.textContent = '';
    for (const m of S.messages) {
      const li = document.createElement('li');
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.dataset.i = m.index; cb.checked = S.selected.has(m.index);
      const role = document.createElement('span');
      role.className = 'role ' + m.role;
      role.textContent = (m.index + 1) + ' ' + (m.role === 'user' ? 'You' : 'AI');
      const prev = document.createElement('span');
      prev.className = 'prev';
      const text = CS.blocksToPlain(m.blocks);
      prev.textContent = text.length > 160 ? text.slice(0, 160) + '…' : text;
      label.append(cb, role, prev);
      li.append(label);
      ul.append(li);
    }
  }

  async function scan() {
    setBusy(true);
    status($('autoScroll').checked ? 'Loading the full conversation…' : 'Reading the conversation…');
    try {
      const res = await send({ type: 'CS_EXTRACT', autoScroll: $('autoScroll').checked });
      if (!res || !res.ok) throw new Error((res && res.error) || 'No response from the page.');
      S.messages = res.messages;
      S.siteName = res.siteName; S.siteId = res.siteId;
      S.selected = new Set([...S.selected].filter((i) => i < S.messages.length));
      if (!$('title').value.trim() || !$('title').dataset.edited) $('title').value = res.title || '';
      $('site').textContent = res.siteName; $('site').hidden = false;
      renderList();
      if (!S.messages.length) status('No messages found on this page. Open a conversation and click Rescan.', 'error');
      else status('Found ' + S.messages.length + ' messages.', 'done');
    } catch (e) {
      status('Could not read the page: ' + (e.message || e) + ' Reload the tab and try again.', 'error');
    } finally { setBusy(false); }
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function doExport(fmt) {
    if (S.busy) return;
    const chosen = S.mode === 'full' ? S.messages : S.messages.filter((m) => S.selected.has(m.index));
    if (!chosen.length) { status('Nothing to export: select at least one message.', 'error'); return; }
    setBusy(true);
    status('Building ' + (fmt === 'pdf' ? 'PDF' : 'Markdown') + ' from ' + chosen.length + ' message' + (chosen.length === 1 ? '' : 's') + '…');
    await new Promise((r) => setTimeout(r, 30)); // let the status paint
    try {
      const title = $('title').value.trim();
      const doc = {
        title: title || 'Conversation', siteName: S.siteName, exportedAt: new Date(),
        messages: chosen.map((m) => ({ role: m.role, speaker: m.role === 'user' ? 'User' : S.siteName, blocks: m.blocks })),
      };
      const base = CS.safeFilename(title, 'chat-saver-' + S.siteId + '-' + CS.dateStr(doc.exportedAt));
      if (fmt === 'md') download(new Blob([CS.buildMarkdown(doc)], { type: 'text/markdown;charset=utf-8' }), base + '.md');
      else download(new Blob([CS.buildPdf(doc)], { type: 'application/pdf' }), base + '.pdf');
      status('Saved ' + base + '.' + fmt + ' (' + chosen.length + ' messages).', 'done');
    } catch (e) {
      status('Export failed: ' + (e && e.message || e) + '. Try Markdown, or select fewer messages.', 'error');
    } finally { setBusy(false); }
  }

  function bind() {
    $('title').addEventListener('input', () => { $('title').dataset.edited = '1'; });
    $('rescan').addEventListener('click', scan);
    $('exportMd').addEventListener('click', () => doExport('md'));
    $('exportPdf').addEventListener('click', () => doExport('pdf'));
    document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => {
      S.mode = r.value; if (!r.checked) return;
      $('picker').hidden = S.mode !== 'selected';
      status('');
      chrome.storage.local.set({ mode: S.mode });
      updateCounts();
    }));
    $('autoScroll').addEventListener('change', () => chrome.storage.local.set({ autoScroll: $('autoScroll').checked }));
    $('list').addEventListener('change', (e) => {
      const i = +e.target.dataset.i;
      if (e.target.checked) S.selected.add(i); else S.selected.delete(i);
      status(''); updateCounts();
    });
    document.querySelector('.toolbar').addEventListener('click', (e) => {
      const k = e.target.dataset.sel; if (!k) return;
      S.selected = new Set(S.messages.filter((m) => k === 'all' || (k === 'none' ? false : m.role === k)).map((m) => m.index));
      renderList(); status(''); updateCounts();
    });
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'CS_PROGRESS') status('Loading older messages… ' + msg.count + ' found so far.');
    });
  }

  async function init() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !HOSTS.test(tab.url || '')) {
      $('unsupported').hidden = false;
      $('unsupportedMsg').textContent = 'This page is not supported by Chat Saver.';
      return;
    }
    S.tabId = tab.id;
    $('app').hidden = false;
    bind();
    const prefs = await chrome.storage.local.get({ mode: 'full', autoScroll: true });
    $('autoScroll').checked = prefs.autoScroll;
    const radio = document.querySelector('input[name=mode][value=' + prefs.mode + ']');
    if (radio) { radio.checked = true; S.mode = prefs.mode; $('picker').hidden = S.mode !== 'selected'; }
    try {
      const p = await ping();
      if (!p || !p.supported) throw new Error('unsupported');
      $('site').textContent = p.siteName; $('site').hidden = false;
      $('title').value = p.title || '';
    } catch (e) {
      $('app').hidden = true; $('unsupported').hidden = false;
      $('unsupportedMsg').textContent = 'Chat Saver could not connect to this page. Reload the tab and try again.';
      return;
    }
    scan();
  }
  init();
})();
