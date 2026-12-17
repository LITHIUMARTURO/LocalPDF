// Written by Claude, an AI model by Anthropic (not by a human).
// Extra scenarios: password-protected PDF, rotated page with CropBox offset, 300-page document.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const HTML = `file://${path.join(ROOT, 'dist/local-pdf.html')}`;
const FIX = path.join(ROOT, 'tests/fixtures');
const OUT = path.join(ROOT, 'tests/output');
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log('  •', ...a);

async function fresh(browser) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (/error|warn/.test(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  context.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) problems.push(`request: ${r.url()}`); });
  await page.goto(HTML);
  await page.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  return { context, page, problems };
}

async function exportAll(page, file) {
  await page.click('#btn-export');
  await page.waitForSelector('#dlg-export[open]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#exp-go')]);
  await dl.saveAs(path.join(OUT, file));
  await page.waitForSelector('#dlg-result[open]', { timeout: 120000 });
  const text = (await page.textContent('#res-content')).replace(/\s+/g, ' ');
  await page.click('#dlg-result button[value="ok"]');
  return text;
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. Password-protected PDF ----
  {
    const { context, page, problems } = await fresh(browser);
    await page.setInputFiles('#file-input', path.join(FIX, 'protegido.pdf'));
    await page.waitForSelector('#dlg-password[open]');
    await page.fill('#pw-input', 'mala');
    await page.press('#pw-input', 'Enter');
    await page.waitForFunction(() => document.querySelector('#pw-text').textContent.includes('incorrecta'));
    await page.fill('#pw-input', '1234');
    await page.press('#pw-input', 'Enter');
    await page.waitForFunction(() => document.querySelectorAll('.card .thumb-box canvas').length === 1);
    const res = await exportAll(page, 'protegido_export.pdf');
    log('protected PDF:', res);
    assert.ok(res.includes('PDF protegido se exportó como imagen') && !res.includes('Atención'), 'encrypted source rasterized');
    assert.deepStrictEqual(problems, []);
    await context.close();
  }

  // ---- 2. Rotated page + CropBox offset: manual + search redaction, text ----
  {
    const { context, page, problems } = await fresh(browser);
    await page.setInputFiles('#file-input', path.join(FIX, 'girado_crop.pdf'));
    await page.waitForFunction(() => document.querySelectorAll('.card .thumb-box canvas').length === 1);
    await page.dblclick('.card .thumb-box');
    await page.waitForSelector('#editor:not([hidden])');
    await page.waitForFunction(() => document.querySelector('#ed-canvas').width > 0);
    const toScreen = (x, y) => page.evaluate(([ux, uy]) => {
      const vp = window.__localpdf.ed.vp;
      const r = document.querySelector('#ed-overlay').getBoundingClientRect();
      const [sx, sy] = vp.convertToViewportPoint(ux, uy);
      return { x: r.left + sx, y: r.top + sy };
    }, [x, y]);
    await page.click('.tool[data-tool="redact"]');
    const a = await toScreen(96, 718);
    const b = await toScreen(230, 692);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    await page.click('.tool[data-tool="text"]');
    const t = await toScreen(100, 420);
    await page.mouse.click(t.x, t.y);
    await page.keyboard.type('Nota girada');
    await page.keyboard.press('Escape');
    await page.screenshot({ path: path.join(OUT, '10-rotated-editor.png') });
    await page.click('#ed-done');
    await page.waitForSelector('#editor', { state: 'hidden' });
    await page.click('#tb-search');
    await page.waitForSelector('#dlg-search[open]');
    await page.fill('#s-query', '0049-1500-05-1234567890');
    await page.click('#s-run');
    await page.waitForFunction(() => !document.querySelector('#s-apply').disabled);
    log('search:', await page.textContent('#s-results .note'));
    await page.click('#s-apply');
    await page.waitForSelector('#dlg-search', { state: 'hidden' });
    const res = await exportAll(page, 'girado_export.pdf');
    log('rotated + crop:', res);
    assert.ok(res.includes('Censura verificada'));
    assert.deepStrictEqual(problems, []);
    await context.close();
  }

  // ---- 3. 300-page document: load, thumbnails, vector export ----
  {
    const { context, page, problems } = await fresh(browser);
    let t0 = Date.now();
    await page.setInputFiles('#file-input', path.join(FIX, 'grande.pdf'));
    await page.waitForFunction(() => document.querySelectorAll('.card').length === 300, null, { timeout: 60000 });
    const tLoad = Date.now() - t0;
    await page.waitForFunction(() => document.querySelectorAll('.card .thumb-box canvas').length >= 10, null, { timeout: 30000 });
    const painted = await page.evaluate(() => document.querySelectorAll('.card .thumb-box canvas').length);
    log(`300 pages loaded in ${tLoad} ms; thumbnails painted lazily: ${painted}`);
    await page.evaluate(() => { document.querySelector('#main').scrollTop = 1e9; });
    await page.waitForFunction(() => document.querySelector('.card:last-child canvas'), null, { timeout: 30000 });
    t0 = Date.now();
    const res = await exportAll(page, 'grande_export.pdf');
    log(`export 300 pages in ${Date.now() - t0} ms:`, res);
    assert.deepStrictEqual(problems, []);
    await context.close();
  }

  await browser.close();
  console.log('✔ E2E extra OK');
})().catch((err) => { console.error('✘ E2E extra FAILED:', err); process.exit(1); });
