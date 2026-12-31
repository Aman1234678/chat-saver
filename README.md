# Chat Saver

Chrome extension (Manifest V3) that exports ChatGPT and Claude conversations to **Markdown** or **PDF**, either the whole conversation or only messages you pick. 100% local: no servers, no analytics, no external libraries.

## Privacy
- No `fetch`/XHR/WebSocket calls anywhere in the code. The popup's CSP adds `connect-src 'none'`.
- Conversation text goes only from the page's content script to the popup (Chrome's internal messaging), then into a file you download.
- `chrome.storage.local` holds only two preferences: export mode and the "scroll to load" checkbox.
- Permissions: `activeTab`, `scripting`, `storage`, and host access to chatgpt.com, chat.openai.com, claude.ai only.

## How it works
```
manifest.json
content/shared.js          DOM -> block model (headings, lists, tables, code, links, quotes). Site-agnostic.
content/sites/chatgpt.js   ChatGPT selectors only
content/sites/claude.js    Claude selectors only
content/content.js         site detection, lazy-load scrolling, extraction, messaging
lib/format.js              block model -> Markdown, escaping, filename sanitising
lib/pdf.js                 own PDF writer (Helvetica + Courier, selectable text, page breaks, tables)
popup/                     UI: site, title, counts, message picker, export buttons, errors
tests/test-core.js         offline tests (60-message export to .md and .pdf)
tests/dom-test.html        open in Chrome to test DOM extraction against fixture markup
```
When a site changes its layout, edit **only** its file in `content/sites/`. Each adapter has a `SEL` object at the top with a primary selector set and a fallback.

## Usage
1. Open a conversation, click the icon. The popup scans the page (scrolling up to load older messages unless you untick that box).
2. Edit the title if you want (it becomes the file name).
3. Choose **Full conversation**, or **Selected messages** and tick messages (All / None / Mine / Replies helpers; the count updates live).
4. Click **Export Markdown** or **Export PDF**. Order is always the original conversation order.

Markdown: `# Title`, `## User` / `## ChatGPT` or `## Claude`, message headings shifted down so they nest, fenced code with language labels (fence length adapts to backticks inside), tables as GFM tables, special characters escaped.
PDF: real text, automatic page breaks, code blocks split across pages with indentation kept, tables with wrapped cells, clickable links, page numbers.

File names: title with `< > : " / \ | ? *` and control characters removed, max 100 chars, Windows reserved names avoided, fallback `chat-saver-<site>-<date>`.

## Known limitations (read these)
- **PDF fonts**: the built-in PDF fonts cover Latin-1 and common punctuation. Other scripts (Malayalam, Hindi, CJK, emoji) show as `?` in the PDF. Use Markdown for those; it is fully Unicode.
- Markup that has no Markdown equivalent (images, rendered diagrams, artifacts/canvas panels, tool output widgets) is exported as `[image]` text or skipped.
- Formatting inside a message that the site renders with custom components may be simplified.
- If a site virtualizes its message list (unmounts off-screen messages), only mounted messages can be read; verify the count against the page.
- Don't export while a reply is still streaming.
- **The selectors were written from knowledge of these sites' markup and have not been verified against the live pages in this build environment.** Run the checklist below and fix selectors if needed.

## Test checklist
1. Run `node tests/test-core.js` (passes = Markdown/PDF engines work; produces `tests/out/sample.md|pdf`).
2. Open `tests/dom-test.html` in Chrome: every line should say `ok`.
3. On ChatGPT and Claude, use a conversation with 50+ messages. The popup's "messages" count should match the page. Scroll the page to the very top yourself and compare the first message.
4. Conversation with a table, nested lists, a Python code block with indentation, a link, a heading. Export both formats and compare to the page.
5. Paste exported code into VS Code: indentation and language must match. Open the `.md` in a Markdown previewer.
6. Select 3 non-adjacent messages and export: only those, in order.
7. Verify no network use: open `chrome://extensions` > Chat Saver > *service worker* (none exists) and inspect the popup (right-click > Inspect > Network): export and confirm zero requests. Also check the source: `grep -rE "fetch|XMLHttpRequest|WebSocket|sendBeacon" --include=*.js .` returns nothing outside tests.
8. Open an unsupported site (e.g. example.com): popup says the page is not supported.
9. Check file names with a title containing `/ : ?` and with an empty title.
