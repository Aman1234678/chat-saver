/* Claude adapter. All claude.ai-specific selectors live here - fix this file when the DOM changes. */
(function (g) {
  'use strict';
  const CS = g.ChatSaver;

  const SEL = {
    user: '[data-testid="user-message"]',
    assistant: '.font-claude-response, [data-testid="assistant-message"], .font-claude-message',
    // Fallback: per-message wrappers.
    renderBlock: 'div[data-test-render-count]',
    titleButton: '[data-testid="chat-title-button"], header [data-testid="chat-title"]',
  };

  function primary() {
    const all = Array.from(document.querySelectorAll(SEL.user + ', ' + SEL.assistant));
    return CS.dom.outermost(all).map((el) => {
      const isUser = el.matches(SEL.user);
      return { role: isUser ? 'user' : 'assistant', el, plain: isUser };
    });
  }

  function fallback() {
    const out = [];
    for (const wrap of document.querySelectorAll(SEL.renderBlock)) {
      const u = wrap.querySelector(SEL.user);
      if (u) { out.push({ role: 'user', el: u, plain: true }); continue; }
      const a = wrap.querySelector(SEL.assistant);
      if (a) out.push({ role: 'assistant', el: a });
    }
    return out;
  }

  CS.sites.claude = {
    id: 'claude',
    name: 'Claude',
    matches: (loc) => /(^|\.)claude\.ai$/.test(loc.hostname),
    getTitle() {
      const btn = document.querySelector(SEL.titleButton);
      let t = btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '';
      if (!t) t = CS.dom.cleanTitle(document.title, [/\s*[|\-–]\s*Claude$/i]);
      return /^(Claude|New chat)$/i.test(t) ? '' : t;
    },
    getMessages() {
      const p = primary();
      return p.length ? p : fallback();
    },
  };
})(globalThis);
