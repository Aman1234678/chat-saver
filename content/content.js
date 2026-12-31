/* Chat Saver - content script entry. Detects the site, loads lazy messages, extracts the conversation.
 * Everything stays inside the browser: results go only to the extension popup via chrome.runtime messaging. */
(function (g) {
  'use strict';
  if (g.__chatSaverLoaded) return;
  g.__chatSaverLoaded = true;
  const CS = g.ChatSaver;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const detect = () => Object.values(CS.sites).find((s) => s.matches(g.location)) || null;

  function scrollParent(el) {
    for (let p = el && el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if (/(auto|scroll)/.test(o) && p.scrollHeight > p.clientHeight + 10) return p;
    }
    return document.scrollingElement || document.documentElement;
  }

  /** Scroll to the top until the message count stops growing, so lazily loaded history is in the DOM. */
  async function loadAll(site, progress) {
    const first = site.getMessages()[0];
    if (!first) return;
    const sc = scrollParent(first.el);
    const before = { top: sc.scrollTop, height: sc.scrollHeight };
    const nearBottom = before.height - before.top - sc.clientHeight < 250;
    let last = -1, stable = 0;
    for (let i = 0; i < 80 && stable < 3; i++) {
      sc.scrollTop = 0;
      await sleep(450);
      const n = site.getMessages().length;
      progress(n);
      if (n === last) stable++; else { stable = 0; last = n; }
    }
    sc.scrollTop = nearBottom ? sc.scrollHeight : before.top + (sc.scrollHeight - before.height);
    await sleep(150);
  }

  function extract(site) {
    const messages = [];
    for (const m of site.getMessages()) {
      const blocks = m.plain ? CS.dom.textToBlocks(m.el.innerText || '') : CS.dom.elToBlocks(m.el);
      if (!blocks.length) continue;
      messages.push({ index: messages.length, role: m.role, blocks });
    }
    return messages;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('CS_') !== 0) return;
    const site = detect();
    if (msg.type === 'CS_PING') {
      sendResponse({ ok: true, supported: !!site, siteId: site && site.id, siteName: site && site.name,
        title: site ? site.getTitle() : '' });
      return;
    }
    if (msg.type === 'CS_EXTRACT') {
      if (!site) { sendResponse({ ok: false, error: 'This page is not supported.' }); return; }
      (async () => {
        try {
          if (msg.autoScroll) {
            await loadAll(site, (count) =>
              chrome.runtime.sendMessage({ type: 'CS_PROGRESS', count }).catch(() => {}));
          }
          const messages = extract(site);
          sendResponse({ ok: true, siteId: site.id, siteName: site.name, title: site.getTitle(),
            url: g.location.href, messages });
        } catch (e) {
          sendResponse({ ok: false, error: 'Extraction failed: ' + (e && e.message || e) });
        }
      })();
      return true; // async response
    }
  });
})(globalThis);
