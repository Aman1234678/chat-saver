# Installing Chat Saver (Chrome / Edge / Brave)

1. Unzip `chat-saver.zip`. You should get a `chat-saver/` folder containing `manifest.json`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `chat-saver/` folder (the one with `manifest.json`).
5. Pin the extension from the puzzle-piece menu.
6. Open a conversation on `chatgpt.com` or `claude.ai`, **reload that tab once**, then click the Chat Saver icon.

After editing any file, click the reload arrow on the extension card at `chrome://extensions`, then reload the chat tab.

## Using it in Antigravity
Open the `chat-saver/` folder as the workspace. Antigravity cannot run an extension itself; use it to edit code and ask its agent to fix selectors (see `prompts.md`). Always test by loading the folder in Chrome as above. `node tests/test-core.js` runs the offline Markdown/PDF tests from the terminal (Node 18+).
