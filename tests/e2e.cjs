// Written by Claude, an AI model by Anthropic (not by a human).
// End-to-end test: drives dist/local-pdf.html from file:// with Playwright (Chromium).
// Usage: node tests/e2e.cjs   (after `node build.mjs` and `python3 tests/make_test_pdfs.py`)
// Env: LOCALPDF_HTML / LOCALPDF_OUT override the page under test and the output folder (used by the negative control).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const HTML = `file://${path.resolve(process.env.LOCALPDF_HTML || path.join(ROOT, 'dist/local-pdf.html'))}`;
const FIX = path.join(ROOT, 'tests/fixtures');
const OUT = path.resolve(process.env.LOCALPDF_OUT || path.join(ROOT, 'tests/output'));
fs.mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log('  •', ...a);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const consoleMsgs = [];
  const pageErrors = [];
  const requests = [];
  page.on('console', (m) => consoleMsgs.push({ type: m.type(), text: m.text() }));
  page.on('pageerror', (e) => pageErrors.push(String(e && e.stack || e)));
  page.on('worker', (w) => w.on('console', (m) => consoleMsgs.push({ type: `worker:${m.type()}`, text: m.text() })));
  context.on('request', (r) => requests.push(r.url()));
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  const state = () => page.evaluate(() => {
    const s = window.__localpdf.state;
    return s.pages.map((p) => ({ src: s.sources.get(p.srcId).name, idx: p.srcIndex, rot: p.rot, red: p.redactions.length, items: p.items.map((i) => i.type) }));
  });
  /** Maps PDF user-space coordinates of the page open in the editor to page (CSS) coordinates. */
  const toScreen = (x, y) => page.evaluate(([ux, uy]) => {
    const vp = window.__localpdf.ed.vp;
    const r = document.querySelector('#ed-overlay').getBoundingClientRect();
    const [sx, sy] = vp.convertToViewportPoint(ux, uy);
    return { x: r.left + sx, y: r.top + sy };
  }, [x, y]);
  const drag = async (a, b) => {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
  };

  console.log('▶ Loading', HTML);
  await page.goto(HTML);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  log('engine:', await page.textContent('#engine-mode'));
  await shot('01-empty');

  // ---- Load + merge ----
  await page.setInputFiles('#file-input', path.join(FIX, 'contrato.pdf'));
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 3);
  await page.setInputFiles('#file-input', path.join(FIX, 'anexo.pdf'));
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 5);
  await page.waitForFunction(() => document.querySelectorAll('.card .thumb-box canvas').length === 5, null, { timeout: 20000 });
  log('loaded 2 PDFs → 5 pages');

  // ---- Rotate page 1 (card action) ----
  await page.hover('.card:nth-child(1)');
  await page.click('.card:nth-child(1) [data-act="rotr"]');
  let st = await state();
  assert.strictEqual(st[0].rot, 90, 'page 1 rotated');
  log('rotated page 1 by 90°');

  // ---- Reorder with drag & drop: ANEXO II before ANEXO I ----
  await page.dragAndDrop('.card:nth-child(5) .thumb-box', '.card:nth-child(4) .thumb-box', { targetPosition: { x: 4, y: 60 } });
  st = await state();
  assert.deepStrictEqual(st.map((p) => `${p.src}:${p.idx}`), ['contrato.pdf:0', 'contrato.pdf:1', 'contrato.pdf:2', 'anexo.pdf:1', 'anexo.pdf:0'], 'drag reorder');
  log('reordered by drag & drop');

  // ---- Toolbar: move with buttons, duplicate + delete + undo ----
  await page.click('.card:nth-child(5) .thumb-box');
  await page.click('[data-bulk="left"]');
  st = await state();
  assert.strictEqual(`${st[3].src}:${st[3].idx}`, 'anexo.pdf:0', 'moved left');
  await page.click('[data-bulk="right"]');
  st = await state();
  assert.strictEqual(`${st[4].src}:${st[4].idx}`, 'anexo.pdf:0', 'moved right');
  await page.click('[data-bulk="dup"]');
  assert.strictEqual((await state()).length, 6, 'duplicated');
  await page.click('[data-bulk="del"]');
  assert.strictEqual((await state()).length, 5, 'deleted duplicate');
  await page.keyboard.press('Control+z');
  assert.strictEqual((await state()).length, 6, 'undo restores');
  await page.keyboard.press('Control+y');
  assert.strictEqual((await state()).length, 5, 'redo deletes again');
  await page.keyboard.press('Escape');
  log('move ←/→, duplicate, delete, undo/redo OK');
  await shot('02-grid');

  // ---- Editor: manual redaction on page 2 ----
  await page.dblclick('.card:nth-child(2) .thumb-box');
  await page.waitForSelector('#editor:not([hidden])');
  await page.waitForFunction(() => document.querySelector('#ed-canvas').width > 0);
  await page.click('.tool[data-tool="redact"]');
  // "Salario anual: 48.500 EUR" (baseline y=620) and "Direccion: Calle Mayor 12, Madrid" (y=600)
  await drag(await toScreen(66, 634), await toScreen(300, 595));
  // The secret image (360,560 123x77)
  await drag(await toScreen(355, 642), await toScreen(490, 555));
  st = await state();
  assert.strictEqual(st[1].red, 2, 'two manual redactions');
  log('drew 2 redaction boxes on page 2');
  await shot('03-editor-redact');

  // ---- Editor: text + unicode text + signature on page 3 ----
  await page.click('#ed-next');
  await page.waitForFunction(() => document.querySelector('#ed-pagelabel').textContent.startsWith('Página 3'));
  await page.click('.tool[data-tool="text"]');
  let pt = await toScreen(80, 172);
  await page.mouse.click(pt.x, pt.y);
  await page.keyboard.type('Firmado: Juan P. García');
  await page.keyboard.press('Escape');
  pt = await toScreen(320, 260);
  await page.mouse.click(pt.x, pt.y);
  await page.keyboard.type('Revisado ✓ 東京');
  await page.keyboard.press('Escape');
  st = await state();
  assert.deepStrictEqual(st[2].items, ['text', 'text'], 'two text items');
  await page.click('#ed-sign');
  await page.waitForSelector('#dlg-sign[open]');
  const pad = await page.locator('#sign-pad').boundingBox();
  await page.mouse.move(pad.x + 60, pad.y + 150);
  await page.mouse.down();
  for (let i = 0; i <= 40; i++) {
    await page.mouse.move(pad.x + 60 + i * 9, pad.y + 150 - Math.sin(i / 3) * 45 - i, { steps: 2 });
  }
  await page.mouse.up();
  await page.click('#sign-insert');
  await page.waitForSelector('#dlg-sign', { state: 'hidden' });
  st = await state();
  assert.deepStrictEqual(st[2].items, ['text', 'text', 'image'], 'signature inserted');
  // Move the signature above the signature line
  const sig = page.locator('.item.image');
  const sb = await sig.boundingBox();
  const target = await toScreen(110, 185);
  await drag({ x: sb.x + sb.width / 2, y: sb.y + sb.height / 2 }, { x: target.x + sb.width / 2, y: target.y - sb.height / 2 });
  log('added text, unicode text and a drawn signature on page 3');
  await shot('04-editor-sign');
  await page.click('#ed-done');
  await page.waitForSelector('#editor', { state: 'hidden' });
  await page.waitForTimeout(500);
  const thumbErrs = await page.evaluate(() => [...document.querySelectorAll('.card')].map((c) => c._err || null).filter(Boolean));
  assert.deepStrictEqual(thumbErrs, [], 'thumbnail errors');

  // ---- Search & redact: DNI, email, IBAN presets ----
  for (const preset of ['dni', 'email', 'iban']) {
    await page.click('#tb-search');
    await page.waitForSelector('#dlg-search[open]');
    await page.click(`[data-preset="${preset}"]`);
    await page.waitForFunction(() => !document.querySelector('#s-apply').disabled, null, { timeout: 10000 });
    const summary = await page.textContent('#s-results .note');
    log(`search ${preset}: ${summary}`);
    if (preset === 'dni') await shot('05-search');
    await page.click('#s-apply');
    await page.waitForSelector('#dlg-search', { state: 'hidden' });
  }
  st = await state();
  assert.strictEqual(st[1].red, 5, 'page 2 has 2 manual + 3 search redactions');

  // ---- Metadata: clean everything ----
  await page.click('#btn-meta');
  await page.waitForSelector('#dlg-meta[open]');
  assert.strictEqual(await page.inputValue('#m-author'), 'Ana Secreta Autora');
  await page.click('#meta-clean');
  await page.click('#meta-save');
  log('metadata cleaned');

  // ---- Export all ----
  await page.click('#btn-export');
  await page.waitForSelector('#dlg-export[open]');
  assert.ok(await page.isChecked('#exp-clean'), 'export dialog reflects clean metadata');
  await shot('06-export-dialog');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#exp-go')]);
  assert.strictEqual(dl.suggestedFilename(), 'documento_editado.pdf');
  await dl.saveAs(path.join(OUT, 'documento_editado.pdf'));
  await page.waitForSelector('#dlg-result[open]', { timeout: 60000 });
  const result = await page.textContent('#res-content');
  log('result:', result.replace(/\s+/g, ' ').trim());
  assert.ok(result.includes('Censura verificada'), 'in-app verification passed');
  await shot('07-result');
  await page.click('#dlg-result button[value="ok"]');

  // ---- Extract selection (pages 1 and 3) ----
  await page.click('.card:nth-child(1) .thumb-box');
  await page.click('.card:nth-child(3) .thumb-box', { modifiers: ['Control'] });
  await page.click('#tb-extract');
  await page.waitForSelector('#dlg-export[open]');
  assert.ok(await page.isChecked('input[name="exp-scope"][value="selected"]'));
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#exp-go')]);
  await dl2.saveAs(path.join(OUT, dl2.suggestedFilename()));
  await page.waitForSelector('#dlg-result[open]');
  await page.click('#dlg-result button[value="ok"]');
  log('extracted selection →', dl2.suggestedFilename());

  // ---- Split every 2 pages (ZIP) ----
  await page.click('#tb-split');
  await page.waitForSelector('#dlg-split[open]');
  await page.fill('#split-n', '2');
  const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#split-go')]);
  await dl3.saveAs(path.join(OUT, dl3.suggestedFilename()));
  log('split →', dl3.suggestedFilename());

  // ---- Dark theme screenshot ----
  await page.click('#btn-theme');
  await page.click('#btn-theme');
  assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'dark');
  await shot('08-grid-dark');
  await page.dblclick('.card:nth-child(3) .thumb-box');
  await page.waitForFunction(() => document.querySelector('#ed-canvas').width > 0);
  await page.waitForTimeout(300);
  await shot('09-editor-dark');
  await page.keyboard.press('Escape');

  // ---- Reports ----
  const badRequests = requests.filter((u) => !/^(file|blob|data):/.test(u));
  const noisy = consoleMsgs.filter((m) => /error|warn/i.test(m.type));
  fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify({ consoleMsgs, pageErrors, requests: [...new Set(requests)].map((u) => u.slice(0, 80)), badRequests }, null, 2));
  log(`requests: ${requests.length} (non-local: ${badRequests.length})`);
  log(`console errors/warnings: ${noisy.length}, page errors: ${pageErrors.length}`);
  for (const m of noisy) console.log('   ', m.type, m.text.slice(0, 300));
  for (const e of pageErrors) console.log('    pageerror', e.slice(0, 500));
  assert.strictEqual(badRequests.length, 0, 'no network requests');
  assert.strictEqual(pageErrors.length, 0, 'no page errors');
  assert.strictEqual(noisy.length, 0, 'no console errors/warnings');
  await browser.close();
  console.log('✔ E2E OK');
})().catch(async (err) => {
  console.error('✘ E2E FAILED:', err);
  process.exit(1);
});
