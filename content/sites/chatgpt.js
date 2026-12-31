/* ChatGPT adapter. All ChatGPT-specific selectors live here - fix this file when the DOM changes. */
(function (g) {
  'use strict';
  const CS = g.ChatSaver;

  const SEL = {
    // Primary: every message carries its author role.
    message: '[data-message-author-role]',
    assistantBody: '.markdown, .prose, [data-message-content]',
    userBody: '.whitespace-pre-wrap',
    // Fallback: whole conversation "turn" articles.
    turn: 'article[data-testid^="conversation-turn"], article[data-turn]',
    activeNavLink: 'nav a[aria-current="page"], a[data-active]',
  };

  function fromRoleAttr() {
    const nodes = CS.dom.outermost(Array.from(document.querySelectorAll(SEL.message)));
    const out = [];
    for (const el of nodes) {
      const role = el.getAttribute('data-message-author-role');
      if (role !== 'user' && role !== 'assistant') continue; // skip system / tool messages
      if (role === 'user') {
        const body = el.querySelector(SEL.userBody) || el;
        out.push({ role, el: body, plain: true });
      } else {
        out.push({ role, el: el.querySelector(SEL.assistantBody) || el });
      }
    }
    return out;
  }

  function fromTurns() {
    const out = [];
    for (const art of document.querySelectorAll(SEL.turn)) {
      const attr = art.getAttribute('data-turn');
      const label = (art.querySelector('h5, h6, .sr-only') || {}).textContent || '';
      const role = attr === 'user' || /^you said/i.test(label) ? 'user'
        : attr === 'assistant' || /said/i.test(label) ? 'assistant' : null;
      if (!role) continue;
      const body = role === 'user'
        ? art.querySelector(SEL.userBody) || art
        : art.querySelector(SEL.assistantBody) || art;
      out.push({ role, el: body, plain: role === 'user' });
    }
    return out;
  }

  CS.sites.chatgpt = {
    id: 'chatgpt',
    name: 'ChatGPT',
    matches: (loc) => /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/.test(loc.hostname),
    getTitle() {
      let t = CS.dom.cleanTitle(document.title, [/\s*[|\-–]\s*ChatGPT$/i, /^ChatGPT\s*[|\-–]\s*/i]);
      if (!t || /^ChatGPT$/i.test(t)) {
        const a = document.querySelector(SEL.activeNavLink);
        t = a ? a.textContent.replace(/\s+/g, ' ').trim() : '';
      }
      return /^ChatGPT$/i.test(t) ? '' : t;
    },
    getMessages() {
      const primary = fromRoleAttr();
      return primary.length ? primary : fromTurns();
    },
  };
})(globalThis);
