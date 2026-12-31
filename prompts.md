# Prompts

## 1. Original build brief (stage plan)
Act as an experienced Chrome extension developer. Build "Chat Saver", an MV3 extension (JS/HTML/CSS, no external services) that exports ChatGPT and Claude conversations to Markdown and PDF, full or selected messages. Keep site-specific extraction in separate files. Stage 1: Markdown on one site. Stage 2: second site + PDF. Test with real 50+ message conversations.

## 2. Repair a broken adapter (paste into Antigravity)
Chat Saver extraction broke on <ChatGPT|Claude>. Only edit `content/sites/<site>.js`. I'll paste the outerHTML of one user message, one assistant message and one code block below. Update the `SEL` selectors (keep the current ones as fallbacks), keep `getMessages()` returning `[{role, el, plain?}]` in document order with no nested duplicates, and tell me which selectors you added.

## 3. Fix a formatting bug
In Chat Saver, <describe: e.g. nested lists lose indentation in the PDF>. Reproduce with `tests/test-core.js` by adding a fixture to the synthetic conversation, fix `lib/format.js` or `lib/pdf.js`, and add an assertion. Don't add dependencies.

## 4. Add a new site
Add support for <site>. Create `content/sites/<site>.js` following `chatgpt.js` (id, name, matches, getTitle, getMessages), add its URL to `manifest.json` (host_permissions + content_scripts), to `HOSTS` in `popup/popup.js`, and to the `FILES` list. Do not change `shared.js` unless a new element type is needed.

## 5. Unicode PDF
Extend `lib/pdf.js` to embed a locally bundled TrueType font (no network) as a CID font with ToUnicode so Malayalam/CJK text is selectable.
