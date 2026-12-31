// Run: node tests/test-core.js   (no dependencies). Builds a 60-message synthetic conversation,
// exports Markdown + PDF into tests/out/, and runs sanity checks.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['../lib/format.js', '../lib/pdf.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx);
const CS = ctx.ChatSaver;
const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; } else console.log('ok   ' + m); };

const code = 'def greet(name):\n    if name:\n        print(f"Hello, {name}!")\n\t# tab line\n    return `x`\n';
const msgs = [];
for (let i = 0; i < 60; i++) {
  if (i % 2 === 0) msgs.push({ role: 'user', speaker: 'User', blocks: [
    { type: 'p', runs: [{ t: 'Question ' + i + ': what about * stars, _under_scores and # hashes?' }, { br: true }, { t: '- not a list' }] }] });
  else msgs.push({ role: 'assistant', speaker: 'Claude', blocks: [
    { type: 'h', level: 1, runs: [{ t: 'Answer ' + i }] },
    { type: 'p', runs: [{ t: 'Plain ' }, { t: 'bold', b: 1 }, { t: ' ' }, { t: 'italic', i: 1 }, { t: ' ' }, { t: 'code|pipe', c: 1 },
      { t: ' and a ' }, { t: 'link', href: 'https://example.com/a_(b)' }, { t: ' – “smart quotes” … café 日本' }] },
    { type: 'list', ordered: true, start: 1, items: [
      [{ type: 'p', runs: [{ t: 'First item' }] }, { type: 'list', ordered: false, start: 1, items: [[{ type: 'p', runs: [{ t: 'nested bullet' }] }]] }],
      [{ type: 'p', runs: [{ t: 'Second item' }] }, { type: 'code', lang: 'js', text: 'if (x) {\n  y();\n}' }]] },
    { type: 'code', lang: 'python', text: code + '\n' + 'x = "' + 'long '.repeat(40) + '"' },
    { type: 'table', rows: [[[{ t: 'Name' }], [{ t: 'Description' }], [{ t: 'Value' }]],
      [[{ t: 'alpha' }], [{ t: 'A fairly long description cell that must wrap across several lines to stay legible ' + i }], [{ t: '1|2' }]],
      [[{ t: 'beta' }], [{ t: 'short' }], [{ t: '2' }]]] },
    { type: 'quote', blocks: [{ type: 'p', runs: [{ t: 'quoted text' }] }] }, { type: 'hr' }] });
}
const doc = { title: 'Test: Chat / Export?', siteName: 'Claude', exportedAt: new Date(), messages: msgs };
const md = CS.buildMarkdown(doc);
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out/sample.md'), md);
const pdf = CS.buildPdf(doc);
fs.writeFileSync(path.join(__dirname, 'out/sample.pdf'), pdf);

assert((md.match(/^## (User|Claude)$/gm) || []).length === 60, 'all 60 messages present in Markdown (no truncation)');
assert(md.includes('```python\ndef greet(name):\n    if name:\n        print(f"Hello, {name}!")'), 'code indentation preserved');
assert(md.includes('| --- | --- | --- |') && md.includes('1\\|2'), 'table kept as table, pipes escaped');
assert(md.includes('\\- not a list'), 'line-start list syntax escaped');
assert(md.includes('### Answer 1'), 'headings shifted below speaker heading');
assert(md.includes('[link](https://example.com/a_%28b%29)'), 'link href safe');
assert(CS.safeFilename('Test: Chat / Export?', 'x') === 'Test Chat Export', 'filename sanitised');
assert(CS.safeFilename('???', 'fallback') === 'fallback', 'filename fallback');
assert(CS.safeFilename('CON', 'x') === '_CON', 'reserved filename');
assert(String.fromCharCode(...pdf.slice(0, 8)) === '%PDF-1.4' && String.fromCharCode(...pdf.slice(-5)) === '%%EOF', 'PDF header/trailer');
console.log('PDF bytes:', pdf.length, ' pages:', (Buffer.from(pdf).toString('latin1').match(/\/Type \/Page /g) || []).length);
