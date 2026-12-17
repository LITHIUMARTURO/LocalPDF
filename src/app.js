/* LocalPDF — local-first PDF editor & redaction tool.
 * Written entirely by Claude, an AI model by Anthropic, in a Claude Code session (not by a human).
 * Everything runs inside this page: no network, no storage, no telemetry.
 * Libraries (inlined by build.mjs): pdf.js (render/text) and pdf-lib (write).
 */
(() => {
'use strict';

const {
  PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFArray, PDFDict, PDFRef, PDFStream, PDFRawStream,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject, decodePDFRawStream,
} = window.PDFLib;
const pdfjsLib = window.pdfjsLib;

/* ============================== Utilities ============================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
let uidN = 0;
const uid = (p = 'x') => `${p}${(++uidN).toString(36)}`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nextTick = () => new Promise((r) => setTimeout(r, 0));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

class UserError extends Error {}

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') Object.assign(e.style, v);
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid instanceof Node ? kid : String(kid));
  return e;
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB`;
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToRgb01(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function canvasToBytes(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('No se pudo codificar la imagen'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, type, quality);
  });
}

async function deflateBytes(bytes) {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, rel: 'noopener', style: { display: 'none' } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function safeFileName(name, ext = '.pdf') {
  let n = String(name || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^\.+/, '');
  if (!n) n = 'documento_editado';
  if (!n.toLowerCase().endsWith(ext)) n += ext;
  return n.slice(0, 180);
}

/* ============================== Icons ============================== */
const ICONS = {
  'file-plus': '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6M9 14h6"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 2.7-6.4L3 8"/><path d="M3 3v5h5"/>',
  'rotate-cw': '<path d="M21 12a9 9 0 1 1-2.7-6.4L21 8"/><path d="M21 3v5h-5"/>',
  trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  'chev-left': '<path d="m15 18-6-6 6-6"/>',
  'chev-right': '<path d="m9 18 6-6-6-6"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17.5v.01"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  'search-redact': '<circle cx="10" cy="10" r="6.5"/><path d="m20 20-5.4-5.4"/><rect x="7" y="8.5" width="6" height="3" fill="currentColor" stroke="none"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
  extract: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 15h7M12.5 12l3 3-3 3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  'check-square': '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  pointer: '<path d="M5 3.5 18.5 10l-6 1.8L10 18z"/><path d="m12.5 11.8 5 5"/>',
  redact: '<rect x="3" y="7" width="18" height="10" rx="1.5" fill="currentColor"/>',
  type: '<path d="M5 7V5h14v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
  signature: '<path d="M3 17c3-6 5-9 7-9 3 0-2 9 1 9 2 0 3-4 5-4 1 0 1 3 3 3"/><path d="M3 21h18"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  'zoom-in': '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',
  'zoom-out': '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  eraser: '<path d="M8 20 3.7 15.7a1 1 0 0 1 0-1.4L14.3 3.7a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4L10 20z"/><path d="M10 20h11"/><path d="m8.5 9.5 6 6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}
function hydrateIcons(root = document) {
  for (const e of $$('[data-icon]', root)) {
    if (e.dataset.iconDone) continue;
    e.dataset.iconDone = '1';
    e.prepend(icon(e.dataset.icon));
  }
}

/* ============================== State ============================== */
const SRC_COLORS = ['#4f46e5', '#0e9f6e', '#d97706', '#db2777', '#0891b2', '#7c3aed', '#65a30d', '#dc2626'];
const FONTS = {
  helv: { css: 'Helvetica, Arial, "Liberation Sans", "Nimbus Sans", sans-serif', std: ['Helvetica', 'HelveticaBold'], fb: 0.95 },
  times: { css: '"Times New Roman", Times, "Liberation Serif", "Nimbus Roman", serif', std: ['TimesRoman', 'TimesRomanBold'], fb: 0.94 },
  cour: { css: '"Courier New", Courier, "Liberation Mono", "Nimbus Mono PS", monospace', std: ['Courier', 'CourierBold'], fb: 0.87 },
};
const LINE_H = 1.2; // text line height (× font size), same on screen and in the PDF
const K = 4; // DOM text is laid out at K× size then scaled down (avoids minimum font-size clamping)

const state = {
  sources: new Map(), // srcId -> source document
  pages: [], // ordered page list: {id, srcId, srcIndex, rot, redactions[], items[]}
  assets: new Map(), // image assets (signatures / pictures)
  savedSignatures: [], // asset ids drawn/uploaded in this session
  selection: new Set(),
  lastClicked: null,
  history: [],
  future: [],
  meta: null,
  thumbSize: 170,
  theme: 'auto',
  pdfWorker: null,
  engineMode: '',
  colorIdx: 0,
  lastExport: null,
};

const pageById = (id) => state.pages.find((p) => p.id === id);
const srcOf = (p) => state.sources.get(p.srcId);
const proxyOf = (p) => srcOf(p).proxies[p.srcIndex];
const totalRot = (p) => (((proxyOf(p).rotate + p.rot) % 360) + 360) % 360;
const needsRaster = (p) => p.redactions.length > 0 || !!srcOf(p).rasterOnly;
const newPage = (srcId, srcIndex) => ({ id: uid('p'), srcId, srcIndex, rot: 0, redactions: [], items: [] });

/* ============================== History ============================== */
function snapshot() {
  return { pages: structuredClone(state.pages), sel: [...state.selection] };
}
function pushHistorySnap(snap) {
  state.history.push(snap);
  if (state.history.length > 150) state.history.shift();
  state.future.length = 0;
  updateUndoUI();
}
const pushHistory = () => pushHistorySnap(snapshot());
function restoreSnap(snap) {
  state.pages = snap.pages;
  const ids = new Set(state.pages.map((p) => p.id));
  state.selection = new Set(snap.sel.filter((id) => ids.has(id)));
  renderAll();
  if (ed.open) {
    if (!pageById(ed.pageId)) closeEditor();
    else { ed.sel = null; edRender(); }
  }
}
function undo() {
  if (ed.editing) commitEditing();
  if (!state.history.length) return;
  state.future.push(snapshot());
  restoreSnap(state.history.pop());
  updateUndoUI();
}
function redo() {
  if (!state.future.length) return;
  state.history.push(snapshot());
  restoreSnap(state.future.pop());
  updateUndoUI();
}
function updateUndoUI() {
  for (const id of ['#btn-undo', '#ed-undo']) $(id).disabled = !state.history.length;
  for (const id of ['#btn-redo', '#ed-redo']) $(id).disabled = !state.future.length;
}

/* ============================== Toasts / progress / dialogs ============================== */
function toast(msg, kind = 'info', opts = {}) {
  const icons = { ok: 'check', error: 'alert', warn: 'alert', info: 'info' };
  const t = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, icon(icons[kind] || 'info'), h('span', { text: msg }));
  if (opts.action) {
    t.append(h('button', {
      class: 'btn sm', style: { height: '26px', marginLeft: '6px' }, text: opts.action,
      onclick: () => { t.remove(); opts.onAction(); },
    }));
  }
  const box = $('#toasts');
  box.append(t);
  while (box.children.length > 4) box.firstElementChild.remove();
  setTimeout(() => t.remove(), opts.ms || (kind === 'error' ? 6000 : 3800));
}

function showProgress(label) {
  $('#progress-label').textContent = label;
  $('#progress-sub').textContent = '';
  $('#progress-fill').style.width = '0%';
  $('#progress').hidden = false;
}
function setProgress(frac, label, sub) {
  $('#progress-fill').style.width = `${Math.round(clamp(frac, 0, 1) * 100)}%`;
  if (label) $('#progress-label').textContent = label;
  if (sub !== undefined) $('#progress-sub').textContent = sub;
}
const hideProgress = () => { $('#progress').hidden = true; };

function openDialog(d) {
  d.returnValue = '';
  d.showModal();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue), { once: true }));
}
async function confirmDlg(title, text, okLabel = 'Aceptar') {
  $('#cf-title').textContent = title;
  $('#cf-text').textContent = text;
  $('#cf-ok').textContent = okLabel;
  return (await openDialog($('#dlg-confirm'))) === 'ok';
}
async function askPassword(name, wrong) {
  $('#pw-text').textContent = wrong
    ? `Contraseña incorrecta para «${name}». Inténtalo de nuevo.`
    : `«${name}» está protegido con contraseña. La contraseña solo se usa en memoria para abrirlo.`;
  const inp = $('#pw-input');
  inp.value = '';
  const p = openDialog($('#dlg-password'));
  inp.focus();
  const rv = await p;
  const pw = inp.value;
  inp.value = '';
  return rv === 'ok' ? pw : null;
}
const anyModalOpen = () => !!document.querySelector('dialog[open]') || !$('#progress').hidden;

/* ============================== pdf.js engine (offline) ============================== */
const INLINE_BIN = new Map();
for (const s of $$('script[type="application/octet-stream"][data-name]')) INLINE_BIN.set(s.dataset.name, s.textContent.trim());

/** Serves the WASM decoders and standard fonts that pdf.js asks for from inlined data. */
class InlineBinaryDataFactory {
  constructor() {}
  async fetch({ kind, filename }) {
    const b64 = INLINE_BIN.get(filename);
    if (!b64) throw new Error(`Recurso no incluido en LocalPDF: ${kind}/${filename}`);
    return base64ToBytes(b64);
  }
}

const PDFJS_PARAMS = {
  BinaryDataFactory: InlineBinaryDataFactory,
  useWorkerFetch: false,
  wasmUrl: 'localpdf-inline/',
  // No standardFontDataUrl: pdf.js would otherwise reference font files by URL in @font-face
  // rules (blocked by the CSP). Symbol/ZapfDingbats data is still served by the factory above.
  standardFontDataUrl: null,
  cMapUrl: 'localpdf-inline/',
  cMapPacked: true,
  disableWorkerRendering: true,
  enableXfa: false,
  verbosity: 0,
};

async function initEngine() {
  const code = $('#lp-pdfjs-worker').textContent;
  let port = null;
  try {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const w = new Worker(url, { name: 'localpdf-pdfjs' });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 10000);
      w.addEventListener('message', () => { clearTimeout(t); resolve(); }, { once: true });
      w.addEventListener('error', (e) => { clearTimeout(t); e.preventDefault(); reject(new Error('worker')); }, { once: true });
    });
    URL.revokeObjectURL(url);
    port = w;
    state.engineMode = 'motor PDF en un Web Worker aislado';
  } catch {
    // Some browsers refuse Blob workers on file:// pages: run the parser on the main thread instead.
    const s = document.createElement('script');
    s.textContent = code;
    document.head.append(s);
    if (!globalThis.pdfjsWorker?.WorkerMessageHandler) throw new Error('No se pudo iniciar el motor PDF');
    state.engineMode = 'motor PDF en el hilo principal (modo compatibilidad)';
  }
  // One shared worker for every document; destroying a document never kills it.
  state.pdfWorker = port ? new pdfjsLib.PDFWorker({ port }) : new pdfjsLib.PDFWorker();
  await state.pdfWorker.promise;
  $('#engine-mode').textContent = state.engineMode;
}

/* ============================== Loading PDFs ============================== */
const isPdfHeader = (b) => {
  const n = Math.min(b.length, 1024);
  for (let i = 0; i < n - 4; i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46 && b[i + 4] === 0x2d) return true;
  return false;
};

let engineReady;
async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  const images = files.filter((f) => !pdfs.includes(f) && /^image\//.test(f.type));
  if (images.length && ed.open) { for (const f of images) await insertImageFile(f); }
  const ignored = files.length - pdfs.length - (ed.open ? images.length : 0);
  if (ignored) toast(`${plural(ignored, 'archivo ignorado', 'archivos ignorados')}: solo se admiten PDF.`, 'warn');
  if (!pdfs.length) return;
  await engineReady;
  const before = snapshot();
  let added = 0;
  showProgress('Abriendo PDF…');
  try {
    for (let i = 0; i < pdfs.length; i++) {
      setProgress(i / pdfs.length, `Abriendo ${pdfs[i].name}`, pdfs.length > 1 ? `${i + 1} de ${pdfs.length}` : '');
      try {
        added += await loadPdf(pdfs[i], (f) => setProgress((i + f) / pdfs.length));
      } catch (err) {
        toast(err instanceof UserError ? err.message : `No se pudo abrir «${pdfs[i].name}»: ${err?.message || err}`, 'error');
      }
    }
  } finally {
    hideProgress();
  }
  if (added) {
    pushHistorySnap(before);
    renderAll();
    toast(`${plural(added, 'página añadida', 'páginas añadidas')}`, 'ok');
  }
}

async function loadPdf(file, onFrac) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdfHeader(bytes)) throw new UserError(`«${file.name}» no parece un PDF válido.`);
  let password = null;
  let cancelled = false;
  // pdf.js transfers the buffer it receives to its worker, so it gets a copy.
  const task = pdfjsLib.getDocument({ ...PDFJS_PARAMS, data: bytes.slice(), worker: state.pdfWorker });
  task.onPassword = (update, reason) => {
    hideProgress();
    askPassword(file.name, reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD).then((pw) => {
      if (pw === null) { cancelled = true; task.destroy(); }
      else { password = pw; $('#progress').hidden = false; update(pw); }
    });
  };
  let pdf;
  try {
    pdf = await task.promise;
  } catch (e) {
    if (cancelled) return 0;
    throw new UserError(`No se pudo abrir «${file.name}»: ${e?.message || e}`);
  }
  const n = pdf.numPages;
  const proxies = new Array(n);
  for (let i = 0; i < n; i += 32) {
    const batch = [];
    for (let j = i; j < Math.min(n, i + 32); j++) batch.push(pdf.getPage(j + 1).then((pg) => { proxies[j] = pg; }));
    await Promise.all(batch);
    onFrac?.(Math.min(1, (i + 32) / n));
  }
  let info = {};
  try { info = (await pdf.getMetadata()).info || {}; } catch { /* metadata is optional */ }
  const encrypted = !!info.EncryptFilterName || password !== null;
  const src = {
    id: uid('s'), name: file.name, size: bytes.length, bytes, pdf, proxies, info, encrypted,
    rasterOnly: encrypted, // pdf-lib cannot decrypt: encrypted sources are exported as images
    color: SRC_COLORS[state.colorIdx++ % SRC_COLORS.length], textCache: new Map(),
  };
  state.sources.set(src.id, src);
  if (!state.meta) initMetaFrom(src);
  for (let i = 0; i < n; i++) state.pages.push(newPage(src.id, i));
  if (encrypted) toast(`«${file.name}» está cifrado: sus páginas se exportarán como imagen sin cifrar.`, 'warn', { ms: 7000 });
  return n;
}

/* ============================== Thumbnails ============================== */
const baseCache = new Map(); // `${srcId}:${idx}:${scale}` -> Promise<canvas>
function getBaseCanvas(src, idx, scale) {
  const key = `${src.id}:${idx}:${Math.round(scale * 1000)}`;
  let pr = baseCache.get(key);
  if (pr) { baseCache.delete(key); baseCache.set(key, pr); return pr; }
  pr = (async () => {
    const proxy = src.proxies[idx];
    const vp = proxy.getViewport({ scale, rotation: 0 });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(vp.width));
    c.height = Math.max(1, Math.round(vp.height));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await proxy.render({ canvasContext: ctx, viewport: vp }).promise;
    return c;
  })();
  pr.catch(() => baseCache.delete(key));
  baseCache.set(key, pr);
  while (baseCache.size > 260) {
    const [k, old] = baseCache.entries().next().value;
    baseCache.delete(k);
    old.then((c) => { c.width = c.height = 0; }).catch(() => {});
  }
  return pr;
}

function drawRotated(ctx, img, T, cw, ch) {
  ctx.save();
  if (T === 90) { ctx.translate(cw, 0); ctx.rotate(Math.PI / 2); }
  else if (T === 180) { ctx.translate(cw, ch); ctx.rotate(Math.PI); }
  else if (T === 270) { ctx.translate(0, ch); ctx.rotate(-Math.PI / 2); }
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** PDF user-space rectangle -> viewport rectangle [x1, y1, x2, y2] (pdf.js 6 dropped convertToViewportRectangle). */
function toViewportRect(vp, r) {
  const [a, b] = vp.convertToViewportPoint(r.x1, r.y1);
  const [c, d] = vp.convertToViewportPoint(r.x2, r.y2);
  return [a, b, c, d];
}

function rotCS(theta) {
  const t = ((Math.round(theta / 90) % 4) + 4) % 4;
  return { c: [1, 0, -1, 0][t], s: [0, 1, 0, -1][t] };
}
/** Item local frame (x → right, y → down, in points) to PDF user space. */
function localToUser(it, lx, ly) {
  const { c, s } = rotCS(it.theta);
  return [it.ax + c * lx + s * ly, it.ay + s * lx - c * ly];
}
/** Screen basis of an item for a pdf.js viewport: origin p, u per point along width, v per point along height. */
function itemBasis(it, vp) {
  const [px, py] = vp.convertToViewportPoint(it.ax, it.ay);
  const [rx, ry] = vp.convertToViewportPoint(...localToUser(it, 1, 0));
  const [dx, dy] = vp.convertToViewportPoint(...localToUser(it, 0, 1));
  return { p: [px, py], u: [rx - px, ry - py], v: [dx - px, dy - py] };
}

const measureCtx = document.createElement('canvas').getContext('2d');
const baselineCache = new Map();
/** Distance from the top of a line box to its baseline (× font size), as laid out by CSS. */
function baselineRatio(fontKey, bold) {
  const key = `${fontKey}:${bold ? 1 : 0}`;
  if (baselineCache.has(key)) return baselineCache.get(key);
  measureCtx.font = `${bold ? 'bold ' : ''}100px ${FONTS[fontKey].css}`;
  const m = measureCtx.measureText('Hg');
  let r = FONTS[fontKey].fb;
  if (m.fontBoundingBoxAscent > 0 && m.fontBoundingBoxDescent >= 0) {
    const asc = m.fontBoundingBoxAscent / 100;
    const desc = m.fontBoundingBoxDescent / 100;
    r = (LINE_H - (asc + desc)) / 2 + asc;
  }
  baselineCache.set(key, r);
  return r;
}
function measureTextItem(it) {
  measureCtx.font = `${it.bold ? 'bold ' : ''}100px ${FONTS[it.font].css}`;
  const lines = it.text.split('\n');
  let w = 0;
  for (const ln of lines) w = Math.max(w, measureCtx.measureText(ln).width);
  return { w: Math.max(2, (w / 100) * it.size), h: lines.length * LINE_H * it.size };
}

function drawItemOnCanvas(ctx, it, vp) {
  const B = itemBasis(it, vp);
  ctx.save();
  ctx.transform(B.u[0], B.u[1], B.v[0], B.v[1], B.p[0], B.p[1]);
  if (it.type === 'text') {
    ctx.font = `${it.bold ? 'bold ' : ''}${it.size}px ${FONTS[it.font].css}`;
    ctx.fillStyle = it.color;
    ctx.textBaseline = 'alphabetic';
    const b = baselineRatio(it.font, it.bold);
    it.text.split('\n').forEach((ln, i) => ctx.fillText(ln, 0, it.size * (b + LINE_H * i)));
  } else if (it.type === 'image') {
    const a = state.assets.get(it.assetId);
    if (a?.bitmap) ctx.drawImage(a.bitmap, 0, 0, it.w, it.h);
  }
  ctx.restore();
}

function drawOverlays(ctx, p, vp) {
  ctx.fillStyle = '#000';
  for (const r of p.redactions) {
    const [a, b, c, d] = toViewportRect(vp, r);
    ctx.fillRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b));
  }
  for (const it of p.items) drawItemOnCanvas(ctx, it, vp);
}

const cardSig = (p) => `${state.thumbSize}|${p.rot}|${JSON.stringify(p.redactions)}|${JSON.stringify(p.items)}`;

async function paintCard(card, p, sig) {
  const src = srcOf(p);
  const proxy = src.proxies[p.srcIndex];
  const T = totalRot(p);
  const [x1, y1, x2, y2] = proxy.view;
  const w = x2 - x1;
  const hh = y2 - y1;
  const dw = T % 180 ? hh : w;
  const dh = T % 180 ? w : hh;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(state.thumbSize / dw, (state.thumbSize * 1.32) / dh) * dpr;
  const base = await getBaseCanvas(src, p.srcIndex, scale);
  const vp = proxy.getViewport({ scale, rotation: T });
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vp.width));
  c.height = Math.max(1, Math.round(vp.height));
  const ctx = c.getContext('2d');
  drawRotated(ctx, base, T, c.width, c.height);
  drawOverlays(ctx, p, vp);
  c.style.width = `${c.width / dpr}px`;
  c.style.height = `${c.height / dpr}px`;
  c.setAttribute('aria-hidden', 'true');
  const { box, badges } = card._els;
  for (const kid of Array.from(box.children)) if (kid !== badges) kid.remove();
  box.prepend(c);
  card._sig = sig;
}

const paintQueue = new Set();
let painting = 0;
function schedulePaint(card) {
  paintQueue.add(card);
  pumpPaint();
}
function pumpPaint() {
  while (painting < 3 && paintQueue.size) {
    const card = paintQueue.values().next().value;
    paintQueue.delete(card);
    const p = pageById(card.dataset.id);
    if (!p || !card.isConnected || !card._visible) continue;
    const sig = cardSig(p);
    if (card._sig === sig) continue;
    painting++;
    paintCard(card, p, sig)
      .catch((err) => {
        // Remember the failed signature so a broken page is not retried in a tight loop.
        card._sig = sig;
        card._err = String(err?.message || err);
        card._els.box.title = `No se pudo generar la miniatura: ${card._err}`;
      })
      .finally(() => {
        painting--;
        const cur = pageById(card.dataset.id);
        if (cur && card._sig !== cardSig(cur)) paintQueue.add(card);
        pumpPaint();
      });
  }
}

/* ============================== Grid ============================== */
const cardCache = new Map();
let io;

function actBtn(act, ico, title, cls) {
  return h('button', { type: 'button', class: cls || null, title, 'aria-label': title, dataset: { act } }, icon(ico));
}

function createCard(p) {
  const card = h('div', { class: 'card', role: 'listitem', tabindex: '0', draggable: 'true', dataset: { id: p.id } });
  const badges = h('div', { class: 'badges' });
  const box = h('div', { class: 'thumb-box' }, h('div', { class: 'thumb-ph' }), badges);
  const cb = h('input', { type: 'checkbox', 'aria-label': 'Seleccionar página', dataset: { act: 'check' } });
  const pnum = h('span', { class: 'pnum' });
  const dot = h('span', { class: 'src-dot' });
  const name = h('span', { class: 'src-name' });
  const moves = h('span', { style: { marginLeft: 'auto', display: 'inline-flex' } },
    actBtn('left', 'chev-left', 'Mover antes', 'mini'), actBtn('right', 'chev-right', 'Mover después', 'mini'));
  for (const b of moves.children) Object.assign(b.style, { width: '24px', height: '24px', border: '0', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', borderRadius: '6px', display: 'grid', placeItems: 'center', padding: '0' });
  const foot = h('div', { class: 'card-foot' }, cb, pnum, dot, name, moves);
  const actions = h('div', { class: 'card-actions' },
    actBtn('edit', 'edit', 'Editar: censurar, firmar, texto (doble clic)'),
    actBtn('rotr', 'rotate-cw', 'Girar 90° a la derecha'),
    actBtn('rotl', 'rotate-ccw', 'Girar 90° a la izquierda'),
    actBtn('dup', 'copy', 'Duplicar página'),
    actBtn('del', 'trash', 'Eliminar página', 'danger'));
  card.append(box, foot, actions);
  card._els = { box, badges, cb, pnum, dot, name };
  return card;
}

function updateCard(card, p, i) {
  const src = srcOf(p);
  const sel = state.selection.has(p.id);
  const e = card._els;
  card.classList.toggle('selected', sel);
  card.setAttribute('aria-label', `Página ${i + 1}${sel ? ', seleccionada' : ''}`);
  e.cb.checked = sel;
  e.pnum.textContent = String(i + 1);
  e.dot.style.setProperty('--c', src.color);
  e.name.textContent = `${src.name} · p.${p.srcIndex + 1}`;
  e.name.title = `${src.name}, página original ${p.srcIndex + 1}`;
  const badges = [];
  if (p.redactions.length) badges.push(h('span', { class: 'badge redact', title: 'Página censurada: se exportará rasterizada' }, icon('shield'), String(p.redactions.length)));
  if (p.items.length) badges.push(h('span', { class: 'badge', title: 'Textos/firmas añadidos' }, icon('edit'), String(p.items.length)));
  if (p.rot) badges.push(h('span', { class: 'badge rot', title: 'Giro aplicado' }, `${p.rot === 270 ? '-90' : p.rot}°`));
  if (src.rasterOnly) badges.push(h('span', { class: 'badge raster', title: 'PDF cifrado: se exportará como imagen' }, icon('lock')));
  e.badges.replaceChildren(...badges);
  if (card._visible && card._sig !== cardSig(p)) schedulePaint(card);
}

function renderGrid() {
  const grid = $('#grid');
  const frag = document.createDocumentFragment();
  const alive = new Set();
  state.pages.forEach((p, i) => {
    alive.add(p.id);
    let card = cardCache.get(p.id);
    if (!card) {
      card = createCard(p);
      cardCache.set(p.id, card);
      io.observe(card);
    }
    updateCard(card, p, i);
    frag.append(card);
  });
  for (const [id, card] of cardCache) {
    if (!alive.has(id)) { io.unobserve(card); cardCache.delete(id); paintQueue.delete(card); }
  }
  grid.replaceChildren(frag);
}

function renderFilesBar() {
  const bar = $('#filesbar');
  const counts = new Map();
  for (const p of state.pages) counts.set(p.srcId, (counts.get(p.srcId) || 0) + 1);
  const chips = [];
  for (const src of state.sources.values()) {
    const n = counts.get(src.id);
    if (!n) continue;
    const dot = h('span', { class: 'src-dot' });
    dot.style.setProperty('--c', src.color);
    chips.push(h('span', { class: 'file-chip', title: `${src.name} — ${fmtBytes(src.size)}` },
      dot,
      h('span', { class: 'fc-name', text: src.name }),
      h('span', { class: 'fc-meta', text: `${n} pág.` }),
      src.encrypted ? h('span', { class: 'fc-tag', text: 'cifrado' }) : null,
      h('button', { type: 'button', title: `Quitar las páginas de ${src.name}`, 'aria-label': `Quitar ${src.name}`, onclick: () => removeSource(src.id) }, icon('x'))));
  }
  bar.replaceChildren(h('span', { class: 'fb-label', text: state.sources.size > 1 ? 'Documentos unidos:' : 'Documento:' }), ...chips);
  bar.hidden = !chips.length;
}

function updateSelectionUI() {
  state.pages.forEach((p, i) => { const c = cardCache.get(p.id); if (c) updateCard(c, p, i); });
  const n = state.selection.size;
  $('#sel-count').textContent = n ? `${plural(n, 'seleccionada', 'seleccionadas')} de ${state.pages.length}` : `${plural(state.pages.length, 'página', 'páginas')}`;
  for (const b of $$('[data-bulk]')) b.disabled = !n;
  $('#tb-extract').disabled = !n;
}

function renderAll() {
  const has = state.pages.length > 0;
  $('#empty').hidden = has;
  $('#grid').hidden = !has;
  $('#toolbar').hidden = !has;
  $('#btn-export').disabled = !has;
  renderGrid();
  renderFilesBar();
  updateSelectionUI();
  updateUndoUI();
}

/* ---------- Page operations ---------- */
function selectedIds() {
  return state.pages.filter((p) => state.selection.has(p.id)).map((p) => p.id);
}
function rotatePages(ids, delta) {
  if (!ids.length) return;
  pushHistory();
  for (const id of ids) { const p = pageById(id); if (p) p.rot = (((p.rot + delta) % 360) + 360) % 360; }
  renderAll();
}
function deletePages(ids) {
  if (!ids.length) return;
  pushHistory();
  const set = new Set(ids);
  state.pages = state.pages.filter((p) => !set.has(p.id));
  for (const id of ids) state.selection.delete(id);
  renderAll();
  toast(`${plural(ids.length, 'página eliminada', 'páginas eliminadas')}`, 'info', { action: 'Deshacer', onAction: undo });
}
function clonePage(p) {
  const c = structuredClone(p);
  c.id = uid('p');
  for (const r of c.redactions) r.id = uid('r');
  for (const it of c.items) it.id = uid('i');
  return c;
}
function duplicatePages(ids) {
  if (!ids.length) return;
  pushHistory();
  const set = new Set(ids);
  const out = [];
  const created = [];
  for (const p of state.pages) {
    out.push(p);
    if (set.has(p.id)) { const c = clonePage(p); out.push(c); created.push(c.id); }
  }
  state.pages = out;
  state.selection = new Set(created);
  renderAll();
}
function moveSelection(dir, ids = selectedIds()) {
  const set = new Set(ids);
  const idxs = state.pages.map((p, i) => (set.has(p.id) ? i : -1)).filter((i) => i >= 0);
  if (!idxs.length) return;
  if ((dir < 0 && idxs[0] === 0) || (dir > 0 && idxs[idxs.length - 1] === state.pages.length - 1)) return;
  pushHistory();
  const arr = state.pages.slice();
  if (dir < 0) for (const i of idxs) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
  else for (const i of idxs.reverse()) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
  state.pages = arr;
  renderAll();
  cardCache.get(ids[0])?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function moveIdsTo(ids, targetId, after) {
  const set = new Set(ids);
  if (set.has(targetId)) return;
  const moving = state.pages.filter((p) => set.has(p.id));
  const rest = state.pages.filter((p) => !set.has(p.id));
  let idx = rest.findIndex((p) => p.id === targetId);
  if (idx < 0) return;
  if (after) idx++;
  rest.splice(idx, 0, ...moving);
  if (rest.every((p, i) => p === state.pages[i])) return;
  pushHistory();
  state.pages = rest;
  renderAll();
}
async function removeSource(srcId) {
  const src = state.sources.get(srcId);
  const ids = state.pages.filter((p) => p.srcId === srcId).map((p) => p.id);
  if (!ids.length) return;
  if (!(await confirmDlg('Quitar documento', `Se quitarán ${plural(ids.length, 'página', 'páginas')} de «${src.name}». Puedes deshacerlo.`, 'Quitar'))) return;
  deletePages(ids);
}
async function closeAll() {
  if (!state.pages.length && !state.sources.size) return;
  if (!(await confirmDlg('Cerrar todo', 'Se descartarán todos los documentos y cambios, y se borrarán de la memoria. Esta acción no se puede deshacer.', 'Cerrar todo'))) return;
  if (ed.open) closeEditor();
  for (const src of state.sources.values()) {
    try { await src.pdf.destroy(); } catch { /* ignore */ }
    src.bytes.fill(0);
  }
  for (const a of state.assets.values()) { URL.revokeObjectURL(a.url); a.bitmap?.close?.(); a.bytes.fill(0); }
  for (const pr of baseCache.values()) pr.then((c) => { c.width = c.height = 0; }).catch(() => {});
  baseCache.clear();
  if (state.lastExport) state.lastExport.bytes.fill(0);
  Object.assign(state, {
    sources: new Map(), pages: [], assets: new Map(), savedSignatures: [], selection: new Set(), lastClicked: null,
    history: [], future: [], meta: null, lastExport: null,
  });
  renderAll();
  toast('Todo cerrado y borrado de la memoria.', 'ok');
}

/* ---------- Grid events ---------- */
function setupGrid() {
  const grid = $('#grid');
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      en.target._visible = en.isIntersecting;
      if (en.isIntersecting) schedulePaint(en.target);
    }
  }, { root: $('#main'), rootMargin: '400px 0px' });

  grid.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) { if (e.target === grid) { state.selection.clear(); updateSelectionUI(); } return; }
    const id = card.dataset.id;
    const btn = e.target.closest('[data-act]');
    if (btn) {
      e.stopPropagation();
      const act = btn.dataset.act;
      if (act === 'check') {
        if (state.selection.has(id)) state.selection.delete(id); else state.selection.add(id);
        state.lastClicked = id;
        updateSelectionUI();
        return;
      }
      if (act === 'edit') openEditor(id);
      else if (act === 'rotr') rotatePages([id], 90);
      else if (act === 'rotl') rotatePages([id], -90);
      else if (act === 'dup') duplicatePages([id]);
      else if (act === 'del') deletePages([id]);
      else if (act === 'left') moveSelection(-1, [id]);
      else if (act === 'right') moveSelection(1, [id]);
      return;
    }
    if (e.shiftKey && state.lastClicked && pageById(state.lastClicked)) {
      const a = state.pages.findIndex((p) => p.id === state.lastClicked);
      const b = state.pages.findIndex((p) => p.id === id);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) state.selection.add(state.pages[i].id);
    } else if (e.ctrlKey || e.metaKey) {
      if (state.selection.has(id)) state.selection.delete(id); else state.selection.add(id);
      state.lastClicked = id;
    } else {
      const only = state.selection.size === 1 && state.selection.has(id);
      state.selection = only ? new Set() : new Set([id]);
      state.lastClicked = id;
    }
    updateSelectionUI();
  });
  grid.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.card');
    if (card && !e.target.closest('[data-act]')) openEditor(card.dataset.id);
  });

  // Reordering with drag & drop
  let dragIds = null;
  let indicator = null;
  const clearIndicator = () => { indicator?.classList.remove('drop-before', 'drop-after'); indicator = null; };
  grid.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    const id = card.dataset.id;
    if (!state.selection.has(id)) { state.selection = new Set([id]); updateSelectionUI(); }
    dragIds = selectedIds();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-localpdf-pages', dragIds.join(','));
    requestAnimationFrame(() => dragIds?.forEach((i) => cardCache.get(i)?.classList.add('dragging')));
  });
  grid.addEventListener('dragover', (e) => {
    if (!dragIds) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const card = e.target.closest('.card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const after = e.clientX > r.left + r.width / 2;
    if (indicator !== card || card.classList.contains('drop-after') !== after) {
      clearIndicator();
      indicator = card;
      card.classList.add(after ? 'drop-after' : 'drop-before');
    }
  });
  grid.addEventListener('drop', (e) => {
    if (!dragIds) return;
    e.preventDefault();
    e.stopPropagation();
    if (indicator) moveIdsTo(dragIds, indicator.dataset.id, indicator.classList.contains('drop-after'));
    clearIndicator();
  });
  grid.addEventListener('dragend', () => {
    for (const c of $$('.card.dragging')) c.classList.remove('dragging');
    clearIndicator();
    dragIds = null;
  });

  // Keyboard on focused cards
  grid.addEventListener('keydown', (e) => {
    const card = e.target.closest?.('.card');
    if (!card || e.target !== card) return;
    const id = card.dataset.id;
    if (e.key === 'Enter') { e.preventDefault(); openEditor(id); }
    else if (e.key === ' ') {
      e.preventDefault();
      if (state.selection.has(id)) state.selection.delete(id); else state.selection.add(id);
      state.lastClicked = id;
      updateSelectionUI();
    } else if (!e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const cards = $$('.card', grid);
      const i = cards.indexOf(card);
      const perRow = Math.max(1, Math.round(grid.clientWidth / (card.offsetWidth + 18)));
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow }[e.key];
      const t = cards[clamp(i + step, 0, cards.length - 1)];
      if (t) { e.preventDefault(); t.focus(); }
    }
  });

  $('#thumb-size').addEventListener('input', (e) => {
    state.thumbSize = Number(e.target.value);
    document.documentElement.style.setProperty('--thumb', `${state.thumbSize}px`);
    for (const c of cardCache.values()) if (c._visible) schedulePaint(c);
  });
}

/* ============================== Editor ============================== */
const ed = {
  open: false, pageId: null, tool: 'redact', zoom: 1, vp: null, sel: null, editing: null,
  renderSeq: 0, renderTask: null, textProps: { font: 'helv', size: 12, color: '#000000', bold: false },
};
const PLAINTEXT_OK = (() => {
  const d = document.createElement('div');
  try { d.contentEditable = 'plaintext-only'; } catch { return false; }
  return d.contentEditable === 'plaintext-only';
})();

const edPage = () => pageById(ed.pageId);
const edIndex = () => state.pages.findIndex((p) => p.id === ed.pageId);

function openEditor(pageId, tool) {
  if (!pageById(pageId)) return;
  ed.open = true;
  ed.pageId = pageId;
  ed.sel = null;
  ed.zoom = 1;
  if (tool) ed.tool = tool;
  $('#editor').hidden = false;
  $('#ed-canvas').width = 0;
  setTool(ed.tool);
  edRender();
  $('#ed-done').focus({ preventScroll: true });
}
function closeEditor() {
  commitEditing();
  ed.open = false;
  ed.renderTask?.cancel();
  $('#editor').hidden = true;
  $('#ed-overlay').replaceChildren();
  renderAll();
  cardCache.get(ed.pageId)?.focus({ preventScroll: false });
}
function gotoPage(delta) {
  const i = edIndex() + delta;
  if (i < 0 || i >= state.pages.length) return;
  commitEditing();
  ed.pageId = state.pages[i].id;
  ed.sel = null;
  $('#ed-canvas').width = 0;
  edRender();
}

function setTool(tool) {
  commitEditing();
  ed.tool = tool;
  $('#editor').dataset.tool = tool;
  for (const b of $$('.tool[data-tool]')) b.classList.toggle('active', b.dataset.tool === tool);
  if (tool !== 'select' && ed.sel?.kind === 'r' && tool !== 'redact') ed.sel = null;
  updateEditorUI();
}

function updateEditorUI() {
  if (!ed.open) return;
  const p = edPage();
  if (!p) return;
  const i = edIndex();
  $('#ed-pagelabel').textContent = `Página ${i + 1} / ${state.pages.length}`;
  $('#ed-prev').disabled = i <= 0;
  $('#ed-next').disabled = i >= state.pages.length - 1;
  const selItem = ed.sel?.kind === 'i' ? p.items.find((x) => x.id === ed.sel.id) : null;
  const selText = selItem?.type === 'text' ? selItem : null;
  $('#props-text').hidden = !(ed.tool === 'text' || selText);
  $('#props-item').hidden = !ed.sel;
  const tp = selText || ed.textProps;
  $('#p-font').value = tp.font;
  $('#p-size').value = String(tp.size);
  $('#p-color').value = tp.color;
  $('#p-bold').checked = !!tp.bold;
  const hints = {
    select: 'Selecciona un elemento para moverlo o redimensionarlo. Doble clic en un texto para editarlo.',
    redact: 'Arrastra sobre la zona a ocultar. Lo que quede debajo se destruirá al exportar.',
    text: 'Haz clic donde quieras escribir. Intro añade una línea; Esc termina.',
  };
  $('#ed-hint').textContent = ed.sel ? (ed.sel.kind === 'r' ? 'Bloque de censura seleccionado: arrástralo o usa los tiradores. Supr para quitarlo.' : 'Elemento seleccionado: arrástralo, usa la esquina para redimensionar o Supr para quitarlo.') : hints[ed.tool];
  const note = $('#ed-redact-note');
  const raster = needsRaster(p);
  note.hidden = !raster;
  if (raster) {
    note.lastChild.textContent = p.redactions.length
      ? ` Página censurada: se exportará rasterizada y el contenido bajo los bloques negros se destruye.`
      : ' PDF cifrado: esta página se exportará como imagen.';
  }
  $('#ed-zoom-fit').textContent = `${Math.round(((ed.vp?.scale || 1) / (96 / 72)) * 100)}%`;
}

async function edRender() {
  const p = edPage();
  if (!p) { closeEditor(); return; }
  const seq = ++ed.renderSeq;
  const proxy = proxyOf(p);
  const T = totalRot(p);
  const stage = $('#ed-stage');
  const availW = Math.max(120, stage.clientWidth - 56);
  const availH = Math.max(120, stage.clientHeight - 56);
  const vp1 = proxy.getViewport({ scale: 1, rotation: T });
  const fit = Math.min(availW / vp1.width, availH / vp1.height);
  const vp = proxy.getViewport({ scale: fit * ed.zoom, rotation: T });
  ed.vp = vp;
  const pageEl = $('#ed-page');
  pageEl.style.width = `${vp.width}px`;
  pageEl.style.height = `${vp.height}px`;
  renderOverlay();
  updateEditorUI();
  const dpr = window.devicePixelRatio || 1;
  let ps = dpr;
  const maxPx = 24e6;
  if (vp.width * vp.height * ps * ps > maxPx) ps = Math.sqrt(maxPx / (vp.width * vp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width * ps));
  canvas.height = Math.max(1, Math.floor(vp.height * ps));
  ed.renderTask?.cancel();
  const task = proxy.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: ps === 1 ? null : [ps, 0, 0, ps, 0, 0] });
  ed.renderTask = task;
  try {
    await task.promise;
  } catch (e) {
    if (e?.name === 'RenderingCancelledException') return;
    toast(`Error al mostrar la página: ${e?.message || e}`, 'error');
    return;
  }
  if (seq !== ed.renderSeq || !ed.open) return;
  canvas.id = 'ed-canvas';
  canvas.setAttribute('aria-label', 'Vista de la página');
  $('#ed-canvas').replaceWith(canvas);
}

function rectToScreen(r, vp = ed.vp) {
  const [a, b, c, d] = toViewportRect(vp, r);
  return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) };
}
function screenRectToUser(rc, vp = ed.vp) {
  const [x1, y1] = vp.convertToPdfPoint(rc.x, rc.y);
  const [x2, y2] = vp.convertToPdfPoint(rc.x + rc.w, rc.y + rc.h);
  return { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
}
function screenDeltaToUser(dx, dy, vp = ed.vp) {
  const [a, b, c, d] = vp.transform;
  const det = a * d - b * c;
  return [(d * dx - c * dy) / det, (-b * dx + a * dy) / det];
}
function itemScreenBox(it, B) {
  const pts = [[0, 0], [it.w, 0], [0, it.h], [it.w, it.h]].map(([lx, ly]) => [B.p[0] + B.u[0] * lx + B.v[0] * ly, B.p[1] + B.u[1] * lx + B.v[1] * ly]);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), corner: pts[3] };
}
const isSel = (kind, id) => ed.sel?.kind === kind && ed.sel.id === id;

function renderOverlay() {
  const ov = $('#ed-overlay');
  const p = edPage();
  if (!p || !ed.vp) return;
  const nodes = [];
  for (const r of p.redactions) {
    const rc = rectToScreen(r);
    const sel = isSel('r', r.id);
    const d = h('div', { class: `redact-box${sel ? ' sel' : ''}`, dataset: { kind: 'r', id: r.id }, title: 'Bloque de censura' });
    Object.assign(d.style, { left: `${rc.x}px`, top: `${rc.y}px`, width: `${rc.w}px`, height: `${rc.h}px` });
    if (sel) {
      const pos = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
      for (const [hn, [fx, fy]] of Object.entries(pos)) {
        d.append(h('div', { class: 'handle', dataset: { h: hn }, style: { left: `${fx * rc.w}px`, top: `${fy * rc.h}px` } }));
      }
    }
    nodes.push(d);
  }
  for (const it of p.items) {
    const B = itemBasis(it, ed.vp);
    let d;
    if (it.type === 'text') {
      d = h('div', { class: 'item text', dataset: { kind: 'i', id: it.id }, text: it.text });
      Object.assign(d.style, {
        fontFamily: FONTS[it.font].css, fontSize: `${it.size * K}px`, fontWeight: it.bold ? '700' : '400', color: it.color,
      });
    } else {
      const a = state.assets.get(it.assetId);
      d = h('div', { class: 'item image', dataset: { kind: 'i', id: it.id } }, h('img', { src: a?.url || '', alt: 'Imagen insertada', draggable: 'false' }));
      Object.assign(d.style, { width: `${it.w * K}px`, height: `${it.h * K}px` });
    }
    d.style.transform = `matrix(${B.u[0] / K}, ${B.u[1] / K}, ${B.v[0] / K}, ${B.v[1] / K}, ${B.p[0]}, ${B.p[1]})`;
    nodes.push(d);
    if (isSel('i', it.id)) {
      const box = itemScreenBox(it, B);
      const frame = h('div', { class: `sel-frame${ed.editing?.id === it.id ? ' editing' : ''}`, dataset: { frame: it.id } });
      Object.assign(frame.style, { left: `${box.x - 3}px`, top: `${box.y - 3}px`, width: `${box.w + 6}px`, height: `${box.h + 6}px` });
      nodes.push(frame);
      nodes.push(h('div', { class: 'handle', dataset: { h: 'item', id: it.id }, style: { left: `${box.corner[0]}px`, top: `${box.corner[1]}px`, cursor: 'nwse-resize' } }));
    }
  }
  ov.replaceChildren(...nodes);
}

function updateSelFrame() {
  const p = edPage();
  const it = p?.items.find((x) => x.id === ed.sel?.id);
  if (!it) return;
  const B = itemBasis(it, ed.vp);
  const box = itemScreenBox(it, B);
  const frame = $(`[data-frame="${it.id}"]`);
  if (frame) Object.assign(frame.style, { left: `${box.x - 3}px`, top: `${box.y - 3}px`, width: `${box.w + 6}px`, height: `${box.h + 6}px` });
  const hd = $(`.handle[data-id="${it.id}"]`);
  if (hd) Object.assign(hd.style, { left: `${box.corner[0]}px`, top: `${box.corner[1]}px` });
}

function selectEl(kind, id) {
  ed.sel = kind ? { kind, id } : null;
  renderOverlay();
  updateEditorUI();
}

function localPoint(e) {
  const r = $('#ed-overlay').getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

/** Pointer drag helper with history recorded only when something actually moves. */
function beginDrag(e, onMove, onEnd, { recordAtStart = false } = {}) {
  const ov = $('#ed-overlay');
  const start = localPoint(e);
  const snap = snapshot();
  let moved = false;
  if (recordAtStart) pushHistorySnap(snap);
  try { ov.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  const move = (ev) => {
    const pt = localPoint(ev);
    const dx = pt.x - start.x;
    const dy = pt.y - start.y;
    if (!moved && Math.hypot(dx, dy) < 3) return;
    if (!moved) { moved = true; if (!recordAtStart) pushHistorySnap(snap); }
    onMove(dx, dy, pt);
  };
  const up = (ev) => {
    ov.removeEventListener('pointermove', move);
    ov.removeEventListener('pointerup', up);
    ov.removeEventListener('pointercancel', up);
    onEnd?.(moved, localPoint(ev));
  };
  ov.addEventListener('pointermove', move);
  ov.addEventListener('pointerup', up);
  ov.addEventListener('pointercancel', up);
}

function onOverlayPointerDown(e) {
  if (e.button !== 0 || !ed.open) return;
  const p = edPage();
  const target = e.target.closest('[data-kind]');
  const handle = e.target.closest('.handle');
  if (ed.editing) {
    if (target && target.dataset.id === ed.editing.id && !handle) return; // caret placement inside the text
    commitEditing();
  }
  e.preventDefault();
  if (handle) {
    if (handle.dataset.h === 'item') startItemResize(e, handle.dataset.id);
    else startRedactResize(e, handle.closest('[data-kind]').dataset.id, handle.dataset.h);
    return;
  }
  if (target) {
    const { kind, id } = target.dataset;
    selectEl(kind, id);
    if (kind === 'r') {
      const r0 = { ...p.redactions.find((r) => r.id === id) };
      beginDrag(e, (dx, dy) => {
        const r = p.redactions.find((x) => x.id === id);
        if (!r) return;
        const [ux, uy] = screenDeltaToUser(dx, dy);
        Object.assign(r, { x1: r0.x1 + ux, x2: r0.x2 + ux, y1: r0.y1 + uy, y2: r0.y2 + uy });
        renderOverlay();
      });
    } else {
      const it0 = { ...p.items.find((x) => x.id === id) };
      beginDrag(e, (dx, dy) => {
        const it = p.items.find((x) => x.id === id);
        if (!it) return;
        const [ux, uy] = screenDeltaToUser(dx, dy);
        it.ax = it0.ax + ux;
        it.ay = it0.ay + uy;
        renderOverlay();
      });
    }
    return;
  }
  if (ed.tool === 'redact') startDrawRedaction(e);
  else if (ed.tool === 'text') createTextAt(localPoint(e));
  else selectEl(null);
}

function startDrawRedaction(e) {
  const p = edPage();
  const ov = $('#ed-overlay');
  const s = localPoint(e);
  const temp = h('div', { class: 'redact-box temp' });
  let rc = null;
  beginDrag(e, (dx, dy, pt) => {
    if (!temp.isConnected) ov.append(temp);
    const x = clamp(Math.min(s.x, pt.x), 0, ov.clientWidth);
    const y = clamp(Math.min(s.y, pt.y), 0, ov.clientHeight);
    const x2 = clamp(Math.max(s.x, pt.x), 0, ov.clientWidth);
    const y2 = clamp(Math.max(s.y, pt.y), 0, ov.clientHeight);
    rc = { x, y, w: x2 - x, h: y2 - y };
    Object.assign(temp.style, { left: `${x}px`, top: `${y}px`, width: `${rc.w}px`, height: `${rc.h}px` });
  }, (moved) => {
    temp.remove();
    if (!moved || !rc || rc.w < 3 || rc.h < 3) {
      if (moved) { state.history.pop(); updateUndoUI(); }
      selectEl(null);
      return;
    }
    const r = { id: uid('r'), ...screenRectToUser(rc) };
    p.redactions.push(r);
    selectEl('r', r.id);
  });
}

function startRedactResize(e, id, hn) {
  const p = edPage();
  const r = p.redactions.find((x) => x.id === id);
  if (!r) return;
  const rc0 = rectToScreen(r);
  beginDrag(e, (dx, dy) => {
    let x1 = rc0.x;
    let y1 = rc0.y;
    let x2 = rc0.x + rc0.w;
    let y2 = rc0.y + rc0.h;
    if (hn.includes('w')) x1 += dx;
    if (hn.includes('e')) x2 += dx;
    if (hn.includes('n')) y1 += dy;
    if (hn.includes('s')) y2 += dy;
    const rc = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(2, Math.abs(x2 - x1)), h: Math.max(2, Math.abs(y2 - y1)) };
    Object.assign(r, screenRectToUser(rc));
    renderOverlay();
  });
}

function startItemResize(e, id) {
  const p = edPage();
  const it = p.items.find((x) => x.id === id);
  if (!it) return;
  const it0 = { ...it };
  const B = itemBasis(it, ed.vp);
  const det = B.u[0] * B.v[1] - B.v[0] * B.u[1];
  beginDrag(e, (dx, dy) => {
    const dw = (B.v[1] * dx - B.v[0] * dy) / det;
    const dh = (-B.u[1] * dx + B.u[0] * dy) / det;
    let f = 1 + (dw * it0.w + dh * it0.h) / (it0.w * it0.w + it0.h * it0.h);
    if (it.type === 'text') {
      it.size = clamp(Math.round(it0.size * f * 2) / 2, 4, 200);
      Object.assign(it, measureTextItem(it));
      ed.textProps.size = it.size;
    } else {
      f = Math.max(f, 6 / Math.min(it0.w, it0.h));
      it.w = it0.w * f;
      it.h = it0.h * f;
    }
    renderOverlay();
    updateEditorUI();
  });
}

function createTextAt(pt) {
  const p = edPage();
  const tp = ed.textProps;
  const scale = ed.vp.scale;
  const [ax, ay] = ed.vp.convertToPdfPoint(pt.x, pt.y - tp.size * scale * 0.6);
  pushHistory();
  const it = { id: uid('i'), type: 'text', ax, ay, theta: totalRot(p), text: '', font: tp.font, size: tp.size, color: tp.color, bold: tp.bold, w: 2, h: tp.size * LINE_H };
  p.items.push(it);
  ed.sel = { kind: 'i', id: it.id };
  renderOverlay();
  startEditing(it.id, true);
}

function readEditableText(el) {
  return (el.innerText || '').replace(/\r/g, '').replace(/\t/g, '    ').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
}

function startEditing(id, created = false) {
  const p = edPage();
  const it = p.items.find((x) => x.id === id);
  const el = $(`.item[data-id="${id}"]`);
  if (!it || it.type !== 'text' || !el) return;
  ed.editing = { id, created, snap: created ? null : snapshot(), before: it.text };
  ed.sel = { kind: 'i', id };
  el.contentEditable = PLAINTEXT_OK ? 'plaintext-only' : 'true';
  el.spellcheck = false;
  el.setAttribute('role', 'textbox');
  el.setAttribute('aria-label', 'Texto');
  const frame = $(`[data-frame="${id}"]`);
  frame?.classList.add('editing');
  el.addEventListener('input', () => {
    it.text = readEditableText(el);
    Object.assign(it, measureTextItem(it));
    updateSelFrame();
  });
  el.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); commitEditing(); }
  });
  el.addEventListener('paste', (ev) => {
    if (PLAINTEXT_OK) return;
    ev.preventDefault();
    const t = ev.clipboardData?.getData('text/plain') || '';
    document.execCommand('insertText', false, t);
  });
  el.addEventListener('blur', () => { if (ed.editing?.id === id) commitEditing(); });
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  updateEditorUI();
}

function commitEditing() {
  const st = ed.editing;
  if (!st) return;
  ed.editing = null;
  const p = edPage();
  const it = p?.items.find((x) => x.id === st.id);
  if (it) {
    it.text = it.text.replace(/\n+$/, '');
    if (!it.text.trim()) {
      p.items = p.items.filter((x) => x !== it);
      if (ed.sel?.id === it.id) ed.sel = null;
      if (st.created) { state.history.pop(); updateUndoUI(); } else pushHistorySnap(st.snap);
    } else {
      Object.assign(it, measureTextItem(it));
      if (!st.created && it.text !== st.before) pushHistorySnap(st.snap);
    }
  }
  window.getSelection()?.removeAllRanges();
  if (ed.open) { renderOverlay(); updateEditorUI(); }
}

function deleteSelectedEl() {
  const p = edPage();
  if (!ed.sel || !p) return;
  pushHistory();
  if (ed.sel.kind === 'r') p.redactions = p.redactions.filter((r) => r.id !== ed.sel.id);
  else p.items = p.items.filter((x) => x.id !== ed.sel.id);
  selectEl(null);
}
function duplicateSelectedEl() {
  const p = edPage();
  if (!ed.sel || !p) return;
  const [ox, oy] = screenDeltaToUser(14, 14);
  pushHistory();
  if (ed.sel.kind === 'r') {
    const r = p.redactions.find((x) => x.id === ed.sel.id);
    const c = { ...r, id: uid('r'), x1: r.x1 + ox, x2: r.x2 + ox, y1: r.y1 + oy, y2: r.y2 + oy };
    p.redactions.push(c);
    selectEl('r', c.id);
  } else {
    const it = p.items.find((x) => x.id === ed.sel.id);
    const c = { ...it, id: uid('i'), ax: it.ax + ox, ay: it.ay + oy };
    p.items.push(c);
    selectEl('i', c.id);
  }
}
function nudgeSelected(dx, dy) {
  const p = edPage();
  if (!ed.sel || !p) return;
  const [ux, uy] = screenDeltaToUser(dx, dy);
  pushHistory();
  if (ed.sel.kind === 'r') {
    const r = p.redactions.find((x) => x.id === ed.sel.id);
    Object.assign(r, { x1: r.x1 + ux, x2: r.x2 + ux, y1: r.y1 + uy, y2: r.y2 + uy });
  } else {
    const it = p.items.find((x) => x.id === ed.sel.id);
    it.ax += ux;
    it.ay += uy;
  }
  renderOverlay();
}

function applyTextProp(key, value) {
  ed.textProps[key] = value;
  const p = edPage();
  const it = ed.sel?.kind === 'i' ? p?.items.find((x) => x.id === ed.sel.id) : null;
  if (it?.type === 'text' && it[key] !== value) {
    pushHistory();
    it[key] = value;
    Object.assign(it, measureTextItem(it));
    renderOverlay();
  }
}

function setZoom(z) {
  ed.zoom = clamp(z, 0.25, 8);
  edRender();
}

/** Places an image asset centred on the visible part of the current editor page. */
function addImageItem(asset, maxWidthPt) {
  const p = edPage();
  if (!p || !ed.vp) return;
  const vp = ed.vp;
  const ov = $('#ed-overlay').getBoundingClientRect();
  const st = $('#ed-stage').getBoundingClientRect();
  const cx = clamp((Math.max(ov.left, st.left) + Math.min(ov.right, st.right)) / 2 - ov.left, 0, ov.width);
  const cy = clamp((Math.max(ov.top, st.top) + Math.min(ov.bottom, st.bottom)) / 2 - ov.top, 0, ov.height);
  const pageWpt = vp.width / vp.scale;
  const w = Math.min(maxWidthPt, pageWpt * 0.6, (asset.w * 72) / 96);
  const hgt = (w * asset.h) / asset.w;
  const [ax, ay] = vp.convertToPdfPoint(cx - (w * vp.scale) / 2, cy - (hgt * vp.scale) / 2);
  pushHistory();
  const it = { id: uid('i'), type: 'image', assetId: asset.id, ax, ay, theta: totalRot(p), w, h: hgt };
  p.items.push(it);
  setTool('select');
  selectEl('i', it.id);
}

function setupEditor() {
  $('#ed-overlay').addEventListener('pointerdown', onOverlayPointerDown);
  $('#ed-overlay').addEventListener('dblclick', (e) => {
    const t = e.target.closest('.item.text');
    if (t && !ed.editing) startEditing(t.dataset.id);
  });
  $('#ed-close').addEventListener('click', closeEditor);
  $('#ed-done').addEventListener('click', closeEditor);
  $('#ed-prev').addEventListener('click', () => gotoPage(-1));
  $('#ed-next').addEventListener('click', () => gotoPage(1));
  $('#ed-undo').addEventListener('click', undo);
  $('#ed-redo').addEventListener('click', redo);
  $('#ed-zoom-in').addEventListener('click', () => setZoom(ed.zoom * 1.25));
  $('#ed-zoom-out').addEventListener('click', () => setZoom(ed.zoom / 1.25));
  $('#ed-zoom-fit').addEventListener('click', () => setZoom(1));
  for (const b of $$('.tool[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('#ed-sign').addEventListener('click', async () => {
    commitEditing();
    const asset = await openSignDialog();
    if (asset) addImageItem(asset, 170);
  });
  $('#ed-image').addEventListener('click', () => { commitEditing(); $('#image-input').click(); });
  $('#image-input').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await insertImageFile(f);
  });
  $('#p-font').addEventListener('change', (e) => applyTextProp('font', e.target.value));
  $('#p-size').addEventListener('change', (e) => applyTextProp('size', clamp(Number(e.target.value) || 12, 4, 200)));
  $('#p-color').addEventListener('change', (e) => applyTextProp('color', e.target.value));
  $('#p-bold').addEventListener('change', (e) => applyTextProp('bold', e.target.checked));
  $('#p-del').addEventListener('click', deleteSelectedEl);
  $('#p-dup').addEventListener('click', duplicateSelectedEl);
  $('#ed-stage').addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(ed.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
  $('#ed-stage').addEventListener('pointerdown', (e) => {
    if (e.target === e.currentTarget) { commitEditing(); selectEl(null); }
  });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (ed.open) edRender(); }, 150); });
}

async function insertImageFile(file) {
  try {
    const asset = await importImageFile(file, { removeWhite: false });
    addImageItem(asset, 220);
  } catch (err) {
    toast(`No se pudo usar la imagen: ${err?.message || err}`, 'error');
  }
}

function editorKeydown(e) {
  if (ed.editing) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key;
  if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
  if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); duplicateSelectedEl(); return; }
  if (mod && (k === 's' || k === 'S')) { e.preventDefault(); closeEditor(); openExportDialog(); return; }
  if (mod) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (k === 'Escape') { e.preventDefault(); if (ed.sel) selectEl(null); else closeEditor(); return; }
  if (k === 'Delete' || k === 'Backspace') { if (ed.sel) { e.preventDefault(); deleteSelectedEl(); } return; }
  if (k === 'Enter' && ed.sel?.kind === 'i') {
    const it = edPage().items.find((x) => x.id === ed.sel.id);
    if (it?.type === 'text') { e.preventDefault(); startEditing(it.id); }
    return;
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[k] && ed.sel) { e.preventDefault(); const m = e.shiftKey ? 10 : 1; nudgeSelected(arrows[k][0] * m, arrows[k][1] * m); return; }
  if (k === 'PageDown') { e.preventDefault(); gotoPage(1); return; }
  if (k === 'PageUp') { e.preventDefault(); gotoPage(-1); return; }
  const lower = k.toLowerCase();
  if (lower === 'v') setTool('select');
  else if (lower === 'c') setTool('redact');
  else if (lower === 't') setTool('text');
  else if (lower === 'f') $('#ed-sign').click();
  else if (lower === 'i') $('#ed-image').click();
  else if (k === '+' || k === '=') setZoom(ed.zoom * 1.25);
  else if (k === '-') setZoom(ed.zoom / 1.25);
  else if (k === '0') setZoom(1);
}

/* ============================== Images & signatures ============================== */
function sniffImage(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  return 'other';
}

/** Reads the EXIF orientation of a JPEG (1 = normal). */
function jpegOrientation(b) {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xda) break;
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10;
      const le = b[t] === 0x49;
      const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
      const ifd = t + u32(t + 4);
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > b.length) break;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}

/** Removes EXIF/XMP/IPTC/comments (GPS, camera, author…) from a JPEG without re-encoding it. */
function stripJpegMetadata(b) {
  const out = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error('JPEG no válido');
    const marker = b[i + 1];
    if (marker === 0xda) { out.push(b.subarray(i)); break; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const seg = b.subarray(i, i + 2 + len);
    const isIcc = marker === 0xe2 && String.fromCharCode(...b.subarray(i + 4, i + 15)) === 'ICC_PROFILE';
    const drop = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !isIcc) || marker === 0xfe;
    if (!drop) out.push(seg);
    i += 2 + len;
  }
  const total = out.reduce((a, s) => a + s.length, 0);
  const res = new Uint8Array(total);
  let o = 0;
  for (const s of out) { res.set(s, o); o += s.length; }
  return res;
}

async function createAsset(bytes, mime) {
  const blob = new Blob([bytes], { type: mime });
  const bitmap = await createImageBitmap(blob);
  const asset = { id: uid('a'), bytes, mime, w: bitmap.width, h: bitmap.height, bitmap, url: URL.createObjectURL(blob) };
  state.assets.set(asset.id, asset);
  return asset;
}

function trimCanvas(src, alphaMin = 8, pad = 6) {
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const { width: w, height: hh } = src;
  const d = ctx.getImageData(0, 0, w, hh).data;
  let x1 = w;
  let y1 = hh;
  let x2 = -1;
  let y2 = -1;
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > alphaMin) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        if (y > y2) y2 = y;
      }
    }
  }
  if (x2 < 0) return null;
  x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad);
  x2 = Math.min(w - 1, x2 + pad); y2 = Math.min(hh - 1, y2 + pad);
  const out = document.createElement('canvas');
  out.width = x2 - x1 + 1;
  out.height = y2 - y1 + 1;
  out.getContext('2d').drawImage(src, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Imports a user image. JPEGs keep their bytes (minus metadata); everything else is re-encoded as PNG. */
async function importImageFile(file, { removeWhite = false } = {}) {
  let bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (kind === 'jpeg' && !removeWhite && jpegOrientation(bytes) === 1) {
    try { return await createAsset(stripJpegMetadata(bytes), 'image/jpeg'); } catch { /* fall through to re-encode */ }
  }
  const bmp = await createImageBitmap(new Blob([bytes], { type: file.type || '' }));
  const maxSide = 3000;
  const sc = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * sc));
  c.height = Math.max(1, Math.round(bmp.height * sc));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  let out = c;
  if (removeWhite) {
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const a = lum >= 215 ? 0 : lum <= 150 ? 255 : Math.round(((215 - lum) / 65) * 255);
      d[i + 3] = Math.min(d[i + 3], a);
    }
    ctx.putImageData(img, 0, 0);
    out = trimCanvas(c, 8, 4) || c;
  }
  bytes = await canvasToBytes(out, 'image/png');
  return createAsset(bytes, 'image/png');
}

const sign = { resolve: null, tab: 'draw', dirty: false, chosen: null, uploaded: null, uploadFile: null, color: '#111111', width: 2.5, ctx: null, dpr: 1 };

function setupSignPad() {
  const c = $('#sign-pad');
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const r = c.getBoundingClientRect();
  c.width = Math.max(1, Math.round(r.width * dpr));
  c.height = Math.max(1, Math.round(r.height * dpr));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  sign.ctx = ctx;
  sign.dpr = dpr;
  sign.dirty = false;
}

function setupSignature() {
  const c = $('#sign-pad');
  let drawing = false;
  let last = null;
  let lastMid = null;
  const pt = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const widthFor = (e) => sign.width * (e.pointerType === 'pen' && e.pressure > 0 ? 0.45 + e.pressure : 1);
  c.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    drawing = true;
    last = pt(e);
    lastMid = last;
    const ctx = sign.ctx;
    ctx.fillStyle = sign.color;
    ctx.beginPath();
    ctx.arc(last.x, last.y, widthFor(e) / 2, 0, Math.PI * 2);
    ctx.fill();
    sign.dirty = true;
    sign.chosen = null;
    renderSavedSigs();
  });
  c.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const ctx = sign.ctx;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      const q = pt(ev);
      const mid = { x: (last.x + q.x) / 2, y: (last.y + q.y) / 2 };
      ctx.strokeStyle = sign.color;
      ctx.lineWidth = widthFor(ev);
      ctx.beginPath();
      ctx.moveTo(lastMid.x, lastMid.y);
      ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y);
      ctx.stroke();
      last = q;
      lastMid = mid;
    }
  });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    const ctx = sign.ctx;
    ctx.beginPath();
    ctx.moveTo(lastMid.x, lastMid.y);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  $('#sign-clear').addEventListener('click', () => {
    sign.ctx.clearRect(0, 0, c.width, c.height);
    sign.dirty = false;
  });
  for (const sw of $$('#sign-colors .swatch')) {
    sw.addEventListener('click', () => {
      sign.color = sw.dataset.color;
      for (const o of $$('#sign-colors .swatch')) o.classList.toggle('active', o === sw);
    });
  }
  $('#sign-width').addEventListener('input', (e) => { sign.width = Number(e.target.value); });
  for (const tab of $$('#dlg-sign .tab')) {
    tab.addEventListener('click', () => {
      sign.tab = tab.dataset.tab;
      for (const t of $$('#dlg-sign .tab')) t.classList.toggle('active', t === tab);
      for (const pnl of $$('#dlg-sign .tab-panel')) pnl.hidden = pnl.dataset.panel !== sign.tab;
      if (sign.tab === 'draw' && !sign.ctx) setupSignPad();
    });
  }
  $('#sign-upload-btn').addEventListener('click', () => $('#sign-image-input').click());
  const processUpload = async () => {
    if (!sign.uploadFile) return;
    try {
      sign.uploaded = await importImageFile(sign.uploadFile, { removeWhite: $('#sign-rmbg').checked });
      $('#sign-preview').replaceChildren(h('img', { src: sign.uploaded.url, alt: 'Vista previa de la firma' }));
    } catch (err) {
      toast(`No se pudo leer la imagen: ${err?.message || err}`, 'error');
    }
  };
  $('#sign-image-input').addEventListener('change', async (e) => {
    sign.uploadFile = e.target.files?.[0] || null;
    e.target.value = '';
    await processUpload();
  });
  $('#sign-rmbg').addEventListener('change', processUpload);
  $('#sign-insert').addEventListener('click', async () => {
    let asset = null;
    if (sign.tab === 'upload') {
      asset = sign.uploaded;
      if (!asset) { toast('Elige primero una imagen.', 'warn'); return; }
    } else if (sign.dirty) {
      const trimmed = trimCanvas($('#sign-pad'), 8, Math.round(6 * sign.dpr));
      if (!trimmed) { toast('Dibuja tu firma primero.', 'warn'); return; }
      asset = await createAsset(await canvasToBytes(trimmed, 'image/png'), 'image/png');
    } else if (sign.chosen) {
      asset = state.assets.get(sign.chosen);
    } else {
      toast('Dibuja tu firma o elige una guardada.', 'warn');
      return;
    }
    if (!state.savedSignatures.includes(asset.id)) state.savedSignatures.push(asset.id);
    const res = sign.resolve;
    sign.resolve = null;
    $('#dlg-sign').close('ok');
    res?.(asset);
  });
  $('#dlg-sign').addEventListener('close', () => { const res = sign.resolve; sign.resolve = null; res?.(null); });
}

function renderSavedSigs() {
  const list = $('#saved-sigs');
  const ids = state.savedSignatures.filter((id) => state.assets.has(id));
  $('#saved-sigs-wrap').hidden = !ids.length;
  list.replaceChildren(...ids.map((id) => h('button', {
    type: 'button', class: `saved-sig${sign.chosen === id ? ' active' : ''}`, title: 'Usar esta firma',
    onclick: () => { sign.chosen = id; sign.tab = 'draw'; if (sign.ctx) { sign.ctx.clearRect(0, 0, 99999, 99999); sign.dirty = false; } renderSavedSigs(); },
  }, h('img', { src: state.assets.get(id).url, alt: 'Firma guardada' }))));
}

function openSignDialog() {
  return new Promise((resolve) => {
    sign.resolve = resolve;
    sign.chosen = state.savedSignatures.length ? state.savedSignatures[state.savedSignatures.length - 1] : null;
    sign.uploaded = null;
    sign.uploadFile = null;
    sign.tab = 'draw';
    $('#sign-preview').replaceChildren();
    for (const t of $$('#dlg-sign .tab')) t.classList.toggle('active', t.dataset.tab === 'draw');
    for (const pnl of $$('#dlg-sign .tab-panel')) pnl.hidden = pnl.dataset.panel !== 'draw';
    $('#dlg-sign').showModal();
    setupSignPad();
    renderSavedSigs();
  });
}

/* ============================== Search & redact ============================== */
const PRESETS = {
  email: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
  dni: '\\b(?:\\d{8}|[XYZxyz][-\\s]?\\d{7})[-\\s]?[A-Za-z]\\b',
  phone: '(?:\\+\\d{1,3}[\\s.-]?)?\\(?\\d{2,4}\\)?(?:[\\s.-]?\\d{2,4}){2,4}',
  iban: '\\b[A-Z]{2}\\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\\b',
  card: '\\b(?:\\d[ -]?){13,19}\\b',
  money: '(?:[€$£]\\s?\\d[\\d.,]*|\\d[\\d.,]*\\s?(?:€|EUR|USD|\\$|euros?))',
};
let searchResults = [];

async function getPageText(src, idx) {
  let c = src.textCache.get(idx);
  if (c) return c;
  const tc = await src.proxies[idx].getTextContent();
  let str = '';
  const segs = [];
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    const start = str.length;
    str += it.str;
    segs.push({ start, end: str.length, it });
    if (it.hasEOL) str += '\n';
  }
  c = { str, segs, styles: tc.styles || {} };
  src.textCache.set(idx, c);
  return c;
}

function itemSubRect(item, styles, from, to) {
  const [a, b, c, d, e, f] = item.transform;
  const str = item.str;
  const fam = styles[item.fontName]?.fontFamily || 'sans-serif';
  measureCtx.font = `100px ${fam}`;
  const wAll = measureCtx.measureText(str).width;
  let t0;
  let t1;
  if (wAll > 0 && item.width > 0) {
    t0 = (item.width * measureCtx.measureText(str.slice(0, from)).width) / wAll;
    t1 = (item.width * measureCtx.measureText(str.slice(0, to)).width) / wAll;
  } else {
    const per = (item.width || Math.hypot(a, b) * str.length * 0.5) / Math.max(1, str.length);
    t0 = per * from;
    t1 = per * to;
  }
  const fh = item.height || Math.hypot(c, d) || 10;
  let dl = Math.hypot(a, b);
  const dir = dl ? [a / dl, b / dl] : [1, 0];
  dl = Math.hypot(c, d);
  const up = dl ? [c / dl, d / dl] : [-dir[1], dir[0]];
  const pad = Math.max(0.8, fh * 0.06);
  const pts = [[t0 - pad, -0.32 * fh], [t1 + pad, -0.32 * fh], [t0 - pad, 1.02 * fh], [t1 + pad, 1.02 * fh]]
    .map(([s, t]) => [e + dir[0] * s + up[0] * t, f + dir[1] * s + up[1] * t]);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

function rectsForRange(t, s, e) {
  const rects = [];
  for (const seg of t.segs) {
    if (seg.end <= s || seg.start >= e) continue;
    const from = Math.max(s, seg.start) - seg.start;
    const to = Math.min(e, seg.end) - seg.start;
    if (to > from && seg.it.str.slice(from, to).trim()) rects.push(itemSubRect(seg.it, t.styles, from, to));
  }
  return rects;
}

function buildSearchRegex() {
  const q = $('#s-query').value;
  if (!q.trim()) throw new UserError('Escribe un texto o elige un patrón.');
  const flags = `g${$('#s-case').checked ? '' : 'i'}u`;
  const src = $('#s-regex').checked ? q : q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  try { return new RegExp(src, flags); } catch (err) { throw new UserError(`Expresión regular no válida: ${err.message}`); }
}

async function runSearch() {
  let re;
  try { re = buildSearchRegex(); } catch (err) { toast(err.message, 'error'); return; }
  const onlySel = $('#s-onlysel').checked && state.selection.size > 0;
  const box = $('#s-results');
  box.replaceChildren(h('p', { class: 'note', text: 'Buscando…' }));
  searchResults = [];
  for (let n = 0; n < state.pages.length; n++) {
    const p = state.pages[n];
    if (onlySel && !state.selection.has(p.id)) continue;
    let t;
    try { t = await getPageText(srcOf(p), p.srcIndex); } catch { continue; }
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(t.str))) {
      if (!m[0].length) { re.lastIndex++; continue; }
      const rects = rectsForRange(t, m.index, m.index + m[0].length);
      if (rects.length) {
        searchResults.push({
          pageId: p.id, pageNum: n + 1, text: m[0], rects,
          before: t.str.slice(Math.max(0, m.index - 28), m.index).replace(/\s+/g, ' '),
          after: t.str.slice(m.index + m[0].length, m.index + m[0].length + 28).replace(/\s+/g, ' '),
        });
      }
      if (searchResults.length >= 5000) break;
    }
  }
  renderSearchResults();
}

function renderSearchResults() {
  const box = $('#s-results');
  if (!searchResults.length) {
    box.replaceChildren(h('p', { class: 'note', text: 'Sin coincidencias. Si el PDF es un escaneo sin texto, censura a mano desde el editor.' }));
    $('#s-apply').disabled = true;
    $('#s-all-wrap').hidden = true;
    return;
  }
  const pagesN = new Set(searchResults.map((r) => r.pageId)).size;
  const rows = searchResults.slice(0, 1500).map((r, i) => h('label', { class: 's-hit' },
    h('input', { type: 'checkbox', checked: true, dataset: { i: String(i) } }),
    h('span', { class: 's-pg', text: `Pág. ${r.pageNum}` }),
    h('span', {}, `…${r.before}`, h('mark', { text: r.text }), `${r.after}…`)));
  box.replaceChildren(h('p', { class: 'note', text: `${plural(searchResults.length, 'coincidencia', 'coincidencias')} en ${plural(pagesN, 'página', 'páginas')}${searchResults.length > 1500 ? ' (se muestran 1500)' : ''}.` }), ...rows);
  $('#s-all').checked = true;
  $('#s-all-wrap').hidden = false;
  $('#s-apply').disabled = false;
  $('#s-apply').lastChild.textContent = ` Censurar ${searchResults.length}`;
}

function applySearchRedactions() {
  const checked = new Set($$('#s-results input[type="checkbox"]').filter((c) => c.checked).map((c) => Number(c.dataset.i)));
  const chosen = searchResults.filter((_, i) => checked.has(i) || i >= 1500);
  if (!chosen.length) { toast('No hay coincidencias marcadas.', 'warn'); return; }
  pushHistory();
  const pagesTouched = new Set();
  let added = 0;
  for (const r of chosen) {
    const p = pageById(r.pageId);
    if (!p) continue;
    for (const rc of r.rects) {
      const dup = p.redactions.some((x) => Math.abs(x.x1 - rc.x1) < 0.5 && Math.abs(x.y1 - rc.y1) < 0.5 && Math.abs(x.x2 - rc.x2) < 0.5 && Math.abs(x.y2 - rc.y2) < 0.5);
      if (!dup) { p.redactions.push({ id: uid('r'), ...rc }); added++; pagesTouched.add(p.id); }
    }
  }
  $('#dlg-search').close();
  renderAll();
  toast(`${plural(added, 'área censurada', 'áreas censuradas')} en ${plural(pagesTouched.size, 'página', 'páginas')}. Revísalas en el editor antes de exportar.`, 'ok', { ms: 6000 });
}

function setupSearch() {
  $('#tb-search').addEventListener('click', () => {
    $('#s-onlysel').checked = state.selection.size > 0;
    $('#s-onlysel').disabled = state.selection.size === 0;
    openDialog($('#dlg-search'));
    $('#s-query').focus();
  });
  $('#s-run').addEventListener('click', runSearch);
  $('#s-query').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
  for (const chip of $$('#s-presets [data-preset]')) {
    chip.addEventListener('click', () => {
      $('#s-query').value = PRESETS[chip.dataset.preset];
      $('#s-regex').checked = true;
      $('#s-case').checked = chip.dataset.preset === 'iban';
      runSearch();
    });
  }
  $('#s-all').addEventListener('change', (e) => { for (const c of $$('#s-results input[type="checkbox"]')) c.checked = e.target.checked; });
  $('#s-apply').addEventListener('click', applySearchRedactions);
}

/* ============================== Metadata ============================== */
const META_KEYS = [['title', 'Title', '#m-title'], ['author', 'Author', '#m-author'], ['subject', 'Subject', '#m-subject'], ['keywords', 'Keywords', '#m-keywords'], ['creator', 'Creator', '#m-creator'], ['producer', 'Producer', '#m-producer']];

function initMetaFrom(src) {
  const i = src.info || {};
  const fields = {};
  for (const [k, pdfKey] of META_KEYS) fields[k] = typeof i[pdfKey] === 'string' ? i[pdfKey] : '';
  state.meta = { clean: false, fields, creationDate: i.CreationDate || null, modDate: i.ModDate || null, sourceName: src.name };
}
function pdfDateLabel(s) {
  try {
    const d = pdfjsLib.PDFDateString.toDateObject(s);
    return d ? d.toLocaleString() : null;
  } catch { return null; }
}
function openMetaDialog() {
  if (!state.meta) { toast('Abre primero un PDF.', 'warn'); return; }
  const m = state.meta;
  for (const [k, , sel] of META_KEYS) $(sel).value = m.fields[k];
  const renderStatus = () => {
    $('#meta-status').textContent = m.clean
      ? 'Modo limpio: el PDF exportado no tendrá diccionario Info ni XMP (ni fechas, autor o aplicación).'
      : `Valores tomados de «${m.sourceName}». Se aplicarán al PDF exportado; puedes editarlos.`;
  };
  renderStatus();
  const dates = [];
  if (m.creationDate && !m.clean) dates.push(`Creado: ${pdfDateLabel(m.creationDate) || m.creationDate}`);
  if (m.modDate && !m.clean) dates.push(`Modificado: ${pdfDateLabel(m.modDate) || m.modDate} (se actualizará al exportar)`);
  $('#meta-dates').textContent = dates.join(' · ');
  const d = $('#dlg-meta');
  d.dataset.clean = m.clean ? '1' : '';
  openDialog(d).then((rv) => {
    if (rv !== 'ok') return;
    for (const [k, , sel] of META_KEYS) m.fields[k] = $(sel).value.trim();
    m.clean = d.dataset.clean === '1' && META_KEYS.every(([k]) => !m.fields[k]);
    toast(m.clean ? 'Metadatos limpiados: se exportará sin metadatos.' : 'Metadatos guardados.', 'ok');
  });
}

function applyMetadata(doc) {
  const m = state.meta;
  if (!m || m.clean) {
    doc.context.trailerInfo.Info = undefined;
    return;
  }
  const f = m.fields;
  if (f.title) doc.setTitle(f.title, { showInWindowTitleBar: false });
  if (f.author) doc.setAuthor(f.author);
  if (f.subject) doc.setSubject(f.subject);
  if (f.keywords) doc.setKeywords(f.keywords.split(/[,;]\s*/).filter(Boolean));
  if (f.creator) doc.setCreator(f.creator);
  if (f.producer) doc.setProducer(f.producer);
  const cd = m.creationDate ? (() => { try { return pdfjsLib.PDFDateString.toDateObject(m.creationDate); } catch { return null; } })() : null;
  if (cd) doc.setCreationDate(cd);
  doc.setModificationDate(new Date());
}

/* ============================== Export pipeline ============================== */
const DANGEROUS_ACTIONS = new Set(['JavaScript', 'Launch', 'SubmitForm', 'ImportData', 'Rendition', 'RichMediaExecute', 'GoToE']);

/** Encodes canvas pixels losslessly as a Flate image XObject (PNG "Up" predictor, gray when possible). */
async function embedCanvasLossless(doc, canvas) {
  const { width: w, height: hh } = canvas;
  const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, hh).data;
  let gray = true;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== data[i + 1] || data[i + 1] !== data[i + 2]) { gray = false; break; }
  }
  const comps = gray ? 1 : 3;
  const row = w * comps;
  const raw = new Uint8Array(hh * (row + 1));
  let o = 0;
  let si = 0;
  for (let y = 0; y < hh; y++) {
    raw[o++] = 2; // PNG filter "Up"
    if (gray) for (let x = 0; x < w; x++, si += 4) raw[o++] = data[si];
    else for (let x = 0; x < w; x++, si += 4) { raw[o++] = data[si]; raw[o++] = data[si + 1]; raw[o++] = data[si + 2]; }
  }
  for (let y = hh - 1; y > 0; y--) {
    const cur = y * (row + 1) + 1;
    const prev = cur - (row + 1);
    for (let i = 0; i < row; i++) raw[cur + i] = (raw[cur + i] - raw[prev + i]) & 255;
  }
  const compressed = await deflateBytes(raw);
  const stream = doc.context.stream(compressed, {
    Type: 'XObject', Subtype: 'Image', Width: w, Height: hh, ColorSpace: gray ? 'DeviceGray' : 'DeviceRGB', BitsPerComponent: 8,
    Filter: 'FlateDecode', DecodeParms: { Predictor: 15, Colors: comps, BitsPerComponent: 8, Columns: w },
  });
  return doc.context.register(stream);
}

/**
 * The core of the redaction guarantee: the page is rendered to pixels, black boxes are burnt
 * into those pixels, and ONLY the image goes into the output. The original page object, its
 * content stream, fonts and annotations are never copied.
 */
async function rasterizePageInto(doc, p, opts) {
  const proxy = proxyOf(p);
  const [vx1, vy1, vx2, vy2] = proxy.view;
  const W = vx2 - vx1;
  const H = vy2 - vy1;
  let scale = opts.dpi / 72;
  const maxPx = 40e6;
  if (W * H * scale * scale > maxPx) scale = Math.sqrt(maxPx / (W * H));
  scale = Math.min(scale, 16000 / W, 16000 / H);
  const vp = proxy.getViewport({ scale, rotation: 0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await proxy.render({ canvasContext: ctx, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE }).promise;
  ctx.fillStyle = '#000000';
  for (const r of p.redactions) {
    const [a, b, c, d] = toViewportRect(vp, r);
    const x = Math.floor(Math.min(a, c)) - 1;
    const y = Math.floor(Math.min(b, d)) - 1;
    ctx.fillRect(x, y, Math.ceil(Math.max(a, c)) + 1 - x, Math.ceil(Math.max(b, d)) + 1 - y);
  }
  const page = doc.addPage([W, H]);
  if (vx1 || vy1) page.setMediaBox(vx1, vy1, W, H); // same coordinate system as the original page
  if (opts.format === 'jpeg') {
    const img = await doc.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.92));
    page.drawImage(img, { x: vx1, y: vy1, width: W, height: H });
  } else if (typeof CompressionStream === 'function') {
    const ref = await embedCanvasLossless(doc, canvas);
    const name = page.node.newXObject('Im', ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(W, 0, 0, H, vx1, vy1), drawObject(name), popGraphicsState());
  } else {
    const img = await doc.embedPng(await canvasToBytes(canvas, 'image/png'));
    page.drawImage(img, { x: vx1, y: vy1, width: W, height: H });
  }
  canvas.width = 0;
  canvas.height = 0;
  return page;
}

/** Gives a copied page its own /Contents array so drawing on it never affects a duplicate. */
function isolateContents(doc, page) {
  const node = page.node;
  const raw = node.get(PDFName.of('Contents'));
  if (raw instanceof PDFRef) {
    const obj = doc.context.lookup(raw);
    if (obj instanceof PDFArray) node.set(PDFName.of('Contents'), doc.context.obj(obj.asArray()));
  }
}

async function rasterizeTextItem(it) {
  const k = 6;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(it.w * k) + 4);
  c.height = Math.max(1, Math.ceil(it.h * k) + 4);
  const ctx = c.getContext('2d');
  ctx.scale(k, k);
  ctx.font = `${it.bold ? 'bold ' : ''}${it.size}px ${FONTS[it.font].css}`;
  ctx.fillStyle = it.color;
  const b = baselineRatio(it.font, it.bold);
  it.text.split('\n').forEach((ln, i) => ctx.fillText(ln, 0, it.size * (b + LINE_H * i)));
  return { bytes: await canvasToBytes(c, 'image/png'), w: c.width / k, h: c.height / k };
}

async function drawItemsPdf(doc, page, p, fonts, images) {
  for (const it of p.items) {
    const rotate = degrees(((it.theta % 360) + 360) % 360);
    if (it.type === 'text') {
      const key = FONTS[it.font].std[it.bold ? 1 : 0];
      let font = fonts.get(key);
      if (!font) { font = await doc.embedFont(StandardFonts[key]); fonts.set(key, font); }
      const lines = it.text.split('\n');
      let encodable = true;
      try { for (const ln of lines) font.encodeText(ln); } catch { encodable = false; }
      if (encodable) {
        const b = baselineRatio(it.font, it.bold);
        lines.forEach((ln, i) => {
          if (!ln) return;
          const [x, y] = localToUser(it, 0, it.size * (b + LINE_H * i));
          page.drawText(ln, { x, y, size: it.size, font, color: hexToRgb01(it.color), rotate });
        });
      } else {
        // Characters outside WinAnsi (e.g. CJK, emoji): draw the text as a high-resolution image.
        const r = await rasterizeTextItem(it);
        const img = await doc.embedPng(r.bytes);
        const [x, y] = localToUser(it, 0, r.h);
        page.drawImage(img, { x, y, width: r.w, height: r.h, rotate });
      }
    } else if (it.type === 'image') {
      const a = state.assets.get(it.assetId);
      if (!a) continue;
      let img = images.get(a.id);
      if (!img) { img = a.mime === 'image/jpeg' ? await doc.embedJpg(a.bytes) : await doc.embedPng(a.bytes); images.set(a.id, img); }
      const [x, y] = localToUser(it, 0, it.h);
      page.drawImage(img, { x, y, width: it.w, height: it.h, rotate });
    }
  }
}

const N = (n) => PDFName.of(n);
const nameStr = (v) => (v instanceof PDFName ? v.decodeText?.() ?? v.asString().slice(1) : null);

const latin1 = new TextDecoder('latin1');
const decodeNameToken = (t) => t.replace(/#([0-9a-fA-F]{2})/g, (_, hx) => String.fromCharCode(parseInt(hx, 16)));

/** Decoded text of a content stream (or array of streams); null when a filter is not supported. */
function contentStreamText(ctx, contents) {
  const obj = ctx.lookup(contents);
  const streams = obj instanceof PDFArray ? obj.asArray().map((r) => ctx.lookup(r)) : [obj];
  let out = '';
  for (const st of streams) {
    if (!st) continue;
    if (!(st instanceof PDFRawStream)) return null;
    try { out += `${latin1.decode(decodePDFRawStream(st).decode())}\n`; } catch { return null; }
  }
  return out;
}

function usedXObjectNames(text) {
  const used = new Set();
  const re = /\/([^\s\/\[\]<>(){}%]+)\s+Do(?![^\s\/\[\]<>(){}%])/g;
  let m;
  while ((m = re.exec(text))) used.add(decodeNameToken(m[1]));
  return used;
}

/**
 * Drops XObjects that a resource dictionary lists but the content never paints. Many producers
 * share ONE /Resources dictionary between all pages, so copying a single page would otherwise
 * also copy the images and forms of every other page — including pages the user redacted.
 * Returns false when the content cannot be decoded (the caller then rasterizes the page).
 */
function pruneXObjects(ctx, holder, contentText, seen = new Set()) {
  if (contentText === null) return false;
  const resRaw = holder.get(N('Resources'));
  const res = ctx.lookup(resRaw);
  if (!(res instanceof PDFDict)) return true;
  const xo = ctx.lookup(res.get(N('XObject')));
  if (!(xo instanceof PDFDict)) return true;
  const used = usedXObjectNames(contentText);
  const kept = ctx.obj({});
  for (const [k, v] of xo.entries()) if (used.has(k.decodeText())) kept.set(k, v);
  if (kept.keys().length !== xo.keys().length) {
    const newRes = res.clone(ctx);
    newRes.set(N('XObject'), kept);
    holder.set(N('Resources'), newRes);
  }
  let ok = true;
  for (const v of kept.values()) {
    const ref = v instanceof PDFRef ? v : null;
    if (ref && seen.has(ref)) continue;
    if (ref) seen.add(ref);
    const form = ctx.lookup(v);
    if (form instanceof PDFRawStream && nameStr(form.dict.get(N('Subtype'))) === 'Form') {
      ok = pruneXObjects(ctx, form.dict, contentStreamText(ctx, v), seen) && ok;
    }
  }
  return ok;
}

/**
 * Hardening pass over the output document:
 *  - drops references to pages that are not part of the output (e.g. a redacted page reached
 *    through a link annotation) and to annotations not listed on an output page;
 *  - removes JavaScript / launch / submit actions and /AA triggers, embedded thumbnails and,
 *    when requested, XMP metadata and /PieceInfo private data;
 *  - deletes every object not reachable from the catalog, so nothing orphaned is written.
 */
function sanitizeDocument(doc, { stripMeta }) {
  const ctx = doc.context;
  const pages = doc.getPages();
  const pageRefs = new Set(pages.map((pg) => pg.ref));
  const allowedAnnots = new Set();
  const stats = { removedRefs: 0, removedActions: 0, removedObjects: 0 };
  const deadDest = (dest) => {
    const arr = dest instanceof PDFRef ? ctx.lookup(dest) : dest;
    if (!(arr instanceof PDFArray) || arr.size() === 0) return false;
    const first = arr.get(0);
    return first instanceof PDFRef && !pageRefs.has(first);
  };
  for (const pg of pages) {
    const annots = ctx.lookup(pg.node.get(N('Annots')));
    if (!(annots instanceof PDFArray)) continue;
    for (const a of annots.asArray()) {
      if (a instanceof PDFRef) allowedAnnots.add(a);
      const ad = ctx.lookup(a);
      if (!(ad instanceof PDFDict)) continue;
      if (deadDest(ad.get(N('Dest')))) { ad.delete(N('Dest')); stats.removedRefs++; }
      const act = ctx.lookup(ad.get(N('A')));
      if (act instanceof PDFDict && nameStr(act.get(N('S'))) === 'GoTo' && deadDest(act.get(N('D')))) { ad.delete(N('A')); stats.removedRefs++; }
    }
  }
  const metaKeys = new Set(['Metadata', 'PieceInfo', 'LastModified']);
  const isDead = (ref) => {
    const obj = ctx.lookup(ref);
    if (!(obj instanceof PDFDict)) return false;
    const type = nameStr(obj.get(N('Type')));
    if (type === 'Page' && !pageRefs.has(ref)) return true;
    const isAnnot = type === 'Annot' || (obj.has(N('Subtype')) && obj.has(N('Rect')));
    if (isAnnot && !allowedAnnots.has(ref)) return true;
    return DANGEROUS_ACTIONS.has(nameStr(obj.get(N('S'))));
  };
  const isDangerousDirect = (v) => v instanceof PDFDict && DANGEROUS_ACTIONS.has(nameStr(v.get(N('S'))));
  const visited = new Set();
  const stack = [];
  const scan = (obj) => {
    if (obj instanceof PDFStream) obj = obj.dict;
    if (obj instanceof PDFDict) {
      for (const [k, v] of obj.entries()) {
        const key = k.decodeText ? k.decodeText() : k.asString().slice(1);
        if (key === 'AA' || key === 'Thumb' || (stripMeta && metaKeys.has(key))) { obj.delete(k); stats.removedActions += key === 'AA' ? 1 : 0; continue; }
        if (v instanceof PDFRef) {
          if (isDead(v)) { obj.delete(k); stats.removedRefs++; } else stack.push(v);
        } else if (isDangerousDirect(v)) { obj.delete(k); stats.removedActions++; }
        else if (v instanceof PDFDict || v instanceof PDFArray) scan(v);
      }
    } else if (obj instanceof PDFArray) {
      for (let i = obj.size() - 1; i >= 0; i--) {
        const v = obj.get(i);
        if (v instanceof PDFRef) {
          if (isDead(v)) { obj.remove(i); stats.removedRefs++; } else stack.push(v);
        } else if (isDangerousDirect(v)) { obj.remove(i); stats.removedActions++; }
        else if (v instanceof PDFDict || v instanceof PDFArray) scan(v);
      }
    }
  };
  const roots = [ctx.trailerInfo.Root];
  if (!stripMeta && ctx.trailerInfo.Info) roots.push(ctx.trailerInfo.Info);
  stack.push(...roots.filter((r) => r instanceof PDFRef));
  while (stack.length) {
    const ref = stack.pop();
    if (visited.has(ref)) continue;
    visited.add(ref);
    const obj = ctx.lookup(ref);
    if (obj) scan(obj);
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) {
    if (!visited.has(ref)) { ctx.delete(ref); stats.removedObjects++; }
  }
  return stats;
}

/**
 * Builds a PDF from an ordered page list.
 * shared: cache of parsed pdf-lib source documents, reused between the parts of a split.
 */
async function buildPdf(list, opts, onProgress, shared = {}) {
  const libDocs = shared.libDocs || (shared.libDocs = new Map());
  const failed = shared.failed || (shared.failed = new Set());
  const out = await PDFDocument.create({ updateMetadata: false });
  const plan = list.map((p) => ({ p, raster: needsRaster(p), reason: p.redactions.length ? 'redact' : (srcOf(p).rasterOnly ? 'encrypted' : null) }));
  for (const srcId of new Set(plan.filter((x) => !x.raster).map((x) => x.p.srcId))) {
    if (libDocs.has(srcId) || failed.has(srcId)) continue;
    try {
      libDocs.set(srcId, await PDFDocument.load(state.sources.get(srcId).bytes, { updateMetadata: false, throwOnInvalidObject: false }));
    } catch {
      failed.add(srcId);
    }
  }
  for (const x of plan) if (!x.raster && failed.has(x.p.srcId)) { x.raster = true; x.reason = 'fallback'; }
  const bySrc = new Map();
  plan.forEach((x, i) => {
    if (x.raster) return;
    if (!bySrc.has(x.p.srcId)) bySrc.set(x.p.srcId, []);
    bySrc.get(x.p.srcId).push(i);
  });
  for (const [srcId, idxs] of bySrc) {
    const copies = await out.copyPages(libDocs.get(srcId), idxs.map((i) => plan[i].p.srcIndex));
    idxs.forEach((i, k) => { plan[i].copy = copies[k]; });
  }
  const fonts = new Map();
  const images = new Map();
  const redactedSrc = new Set(plan.filter((x) => x.p.redactions.length).map((x) => x.p.srcId));
  for (let i = 0; i < plan.length; i++) {
    const x = plan[i];
    onProgress?.(i / plan.length, x.raster ? `Rasterizando página ${i + 1} de ${plan.length}…` : `Página ${i + 1} de ${plan.length}…`);
    await nextTick();
    if (!x.raster) {
      const node = x.copy.node;
      const safe = pruneXObjects(out.context, node, contentStreamText(out.context, node.get(N('Contents'))));
      // A page whose content cannot be analysed is rasterized when its document has redactions.
      if (!safe && redactedSrc.has(x.p.srcId)) { x.raster = true; x.reason = 'safety'; }
    }
    let page;
    if (x.raster) page = await rasterizePageInto(out, x.p, opts);
    else { page = out.addPage(x.copy); isolateContents(out, page); }
    page.setRotation(degrees(totalRot(x.p)));
    if (x.p.items.length) await drawItemsPdf(out, page, x.p, fonts, images);
  }
  onProgress?.(1, 'Limpiando y empaquetando…');
  await out.flush();
  const stats = sanitizeDocument(out, { stripMeta: !state.meta || state.meta.clean });
  applyMetadata(out);
  const bytes = await out.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  return { bytes, plan, stats };
}

/** Re-opens the exported file and checks that rasterized pages expose no text besides the user's own. */
async function verifyExport(bytes, plan) {
  const task = pdfjsLib.getDocument({ ...PDFJS_PARAMS, data: bytes.slice(), worker: state.pdfWorker });
  const pdf = await task.promise;
  const res = { pages: pdf.numPages, checked: 0, leaks: [] };
  try {
    for (let i = 0; i < plan.length; i++) {
      if (!plan[i].raster) continue;
      const tc = await (await pdf.getPage(i + 1)).getTextContent();
      let txt = tc.items.map((it) => it.str || '').join('').replace(/\s+/g, '');
      for (const it of plan[i].p.items) {
        if (it.type !== 'text') continue;
        for (const ln of it.text.split('\n')) { const s = ln.replace(/\s+/g, ''); if (s) txt = txt.replace(s, ''); }
      }
      res.checked++;
      if (txt.length) res.leaks.push({ page: i + 1, sample: txt.slice(0, 40) });
    }
  } finally {
    await task.destroy();
  }
  return res;
}

function exportOptions() {
  return {
    dpi: Number($('#exp-dpi').value) || 300,
    format: $('#exp-format').value === 'jpeg' ? 'jpeg' : 'flate',
  };
}

function updateExportSummary() {
  const scope = $('input[name="exp-scope"]:checked').value;
  const list = scope === 'selected' ? state.pages.filter((p) => state.selection.has(p.id)) : state.pages;
  const red = list.filter((p) => p.redactions.length).length;
  const enc = list.filter((p) => !p.redactions.length && srcOf(p).rasterOnly).length;
  const parts = [];
  if (red) parts.push(`${plural(red, 'página censurada se convertirá', 'páginas censuradas se convertirán')} en imagen con los bloques quemados en los píxeles; su texto original no se copia.`);
  if (enc) parts.push(`${plural(enc, 'página de un PDF cifrado se exportará', 'páginas de PDF cifrados se exportarán')} como imagen.`);
  $('#exp-redact-summary').textContent = parts.join(' ') || 'No hay páginas censuradas: el contenido se copia sin rasterizar (texto seleccionable).';
  $('#exp-dpi').disabled = !(red || enc);
  $('#exp-format').disabled = !(red || enc);
}

function openExportDialog(scope) {
  if (!state.pages.length) return;
  $('#exp-count-all').textContent = String(state.pages.length);
  $('#exp-count-sel').textContent = String(state.selection.size);
  $('#exp-scope-sel').disabled = state.selection.size === 0;
  const want = scope === 'selected' && state.selection.size ? 'selected' : 'all';
  $(`input[name="exp-scope"][value="${want}"]`).checked = true;
  $('#exp-clean').checked = !!state.meta?.clean;
  if (scope === 'selected') $('#exp-name').value = 'paginas_extraidas.pdf';
  else if ($('#exp-name').value === 'paginas_extraidas.pdf') $('#exp-name').value = 'documento_editado.pdf';
  updateExportSummary();
  openDialog($('#dlg-export')).then((rv) => {
    if (rv !== 'ok') return;
    if (state.meta) state.meta.clean = $('#exp-clean').checked;
    runExport({
      ...exportOptions(),
      scope: $('input[name="exp-scope"]:checked').value,
      name: safeFileName($('#exp-name').value),
    });
  });
}

async function runExport(opts) {
  const list = opts.scope === 'selected' ? state.pages.filter((p) => state.selection.has(p.id)) : state.pages.slice();
  if (!list.length) { toast('No hay páginas que exportar.', 'warn'); return; }
  showProgress('Generando PDF…');
  const t0 = performance.now();
  try {
    const { bytes, plan, stats } = await buildPdf(list, opts, (f, label) => setProgress(f * 0.85, label));
    setProgress(0.92, 'Verificando el resultado…');
    const verify = await verifyExport(bytes, plan);
    if (state.lastExport) state.lastExport.bytes.fill(0);
    state.lastExport = { bytes, name: opts.name };
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), opts.name);
    hideProgress();
    showResult({ bytes, plan, verify, stats, name: opts.name, ms: performance.now() - t0 });
  } catch (err) {
    hideProgress();
    toast(`No se pudo exportar: ${err?.message || err}`, 'error');
  }
}

function showResult({ bytes, plan, verify, stats, name, ms }) {
  const lines = [];
  const line = (kind, ico, ...content) => lines.push(h('div', { class: `res-line ${kind}` }, icon(ico), h('div', {}, ...content)));
  line('ok', 'check', h('b', { text: name }), ` · ${plural(verify.pages, 'página', 'páginas')} · ${fmtBytes(bytes.length)} · ${(ms / 1000).toFixed(1)} s`);
  const red = plan.filter((x) => x.reason === 'redact').length;
  if (verify.checked) {
    if (verify.leaks.length) {
      line('warn', 'alert', h('b', { text: 'Atención: ' }), `se encontró texto extraíble en páginas rasterizadas (${verify.leaks.map((l) => l.page).join(', ')}). Revisa el documento antes de compartirlo.`);
    } else if (red) {
      line('ok', 'shield', h('b', { text: 'Censura verificada. ' }),
        `${plural(verify.checked, 'página rasterizada', 'páginas rasterizadas')} (${red} con censura): 0 caracteres del texto original extraíbles. El contenido bajo los bloques negros no existe en el archivo.`);
    }
  }
  const enc = plan.filter((x) => x.reason === 'encrypted').length;
  if (enc) line('info', 'lock', `${plural(enc, 'página de un PDF protegido se exportó', 'páginas de PDF protegidos se exportaron')} como imagen: el resultado ya no tiene contraseña ni texto seleccionable.`);
  const safety = plan.filter((x) => x.reason === 'safety').length;
  if (safety) line('info', 'shield', `${plural(safety, 'página adicional se rasterizó', 'páginas adicionales se rasterizaron')} por seguridad (contenido que no se pudo analizar en un documento con censuras).`);
  const fb = plan.filter((x) => x.reason === 'fallback').length;
  if (fb) line('info', 'info', `${plural(fb, 'página no se pudo copiar', 'páginas no se pudieron copiar')} como vector (estructura PDF no compatible) y se exportaron como imagen.`);
  line('info', 'tag', state.meta?.clean ? 'Metadatos eliminados: sin Info, sin XMP, sin fechas ni autor.' : 'Metadatos conservados (puedes limpiarlos en el botón de Metadatos).');
  const extra = [];
  if (stats.removedActions) extra.push(`${plural(stats.removedActions, 'acción/JavaScript eliminada', 'acciones/JavaScript eliminadas')}`);
  if (stats.removedObjects) extra.push(`${plural(stats.removedObjects, 'objeto huérfano descartado', 'objetos huérfanos descartados')}`);
  if (extra.length) line('info', 'eraser', `Saneado: ${extra.join(', ')}.`);
  $('#res-content').replaceChildren(...lines);
  openDialog($('#dlg-result'));
}

/* ============================== Split (ZIP) ============================== */
function parseRanges(str, total) {
  const parts = [];
  for (const tok of str.split(/[,;]+/)) {
    const t = tok.trim();
    if (!t) continue;
    let a;
    let b;
    const m = /^(\d+)?\s*-\s*(\d+)?$/.exec(t);
    if (m && (m[1] || m[2])) { a = m[1] ? Number(m[1]) : 1; b = m[2] ? Number(m[2]) : total; }
    else if (/^\d+$/.test(t)) { a = Number(t); b = a; }
    else throw new UserError(`Rango no válido: «${t}»`);
    if (a < 1 || b > total || a > b) throw new UserError(`Rango fuera de límites: «${t}» (hay ${total} páginas)`);
    parts.push([a, b]);
  }
  if (!parts.length) throw new UserError('Indica al menos un rango, p. ej. 1-3, 4-6');
  return parts;
}
function splitParts() {
  const total = state.pages.length;
  if ($('input[name="split-mode"]:checked').value === 'every') {
    const n = Math.max(1, Math.floor(Number($('#split-n').value) || 1));
    const parts = [];
    for (let a = 1; a <= total; a += n) parts.push([a, Math.min(total, a + n - 1)]);
    return parts;
  }
  return parseRanges($('#split-ranges').value, total);
}
function updateSplitPreview() {
  try {
    const parts = splitParts();
    $('#split-preview').textContent = `${plural(parts.length, 'archivo', 'archivos')}: ${parts.slice(0, 8).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')}${parts.length > 8 ? '…' : ''}`;
  } catch (err) {
    $('#split-preview').textContent = err.message;
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** Minimal ZIP writer (stored entries, UTF-8 names, fixed 1980-01-01 timestamps). */
function makeZip(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const size = f.bytes.length;
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true); lv.setUint32(14, crc, true); lv.setUint32(18, size, true);
    lv.setUint32(22, size, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
    local.set(name, 30);
    chunks.push(local, f.bytes);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true); cv.setUint32(24, size, true); cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += local.length + size;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cenSize, true); ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}

function openSplitDialog() {
  if (!state.pages.length) return;
  $('#split-total').textContent = String(state.pages.length);
  updateSplitPreview();
  openDialog($('#dlg-split')).then(async (rv) => {
    if (rv !== 'ok') return;
    let parts;
    try { parts = splitParts(); } catch (err) { toast(err.message, 'error'); return; }
    const prefix = safeFileName($('#split-prefix').value || 'parte', '').replace(/\.$/, '') || 'parte';
    const opts = exportOptions();
    showProgress('Dividiendo…');
    try {
      const shared = {};
      const files = [];
      const pad = String(parts.length).length;
      for (let k = 0; k < parts.length; k++) {
        const [a, b] = parts[k];
        const { bytes } = await buildPdf(state.pages.slice(a - 1, b), opts,
          (f, label) => setProgress((k + f) / parts.length, `Parte ${k + 1} de ${parts.length}`, label), shared);
        files.push({ name: `${prefix}_${String(k + 1).padStart(Math.max(2, pad), '0')}_pags_${a}-${b}.pdf`, bytes });
      }
      hideProgress();
      if (files.length === 1) downloadBlob(new Blob([files[0].bytes], { type: 'application/pdf' }), files[0].name);
      else downloadBlob(makeZip(files), `${prefix}_dividido.zip`);
      toast(`${plural(files.length, 'archivo generado', 'archivos generados')}.`, 'ok');
    } catch (err) {
      hideProgress();
      toast(`No se pudo dividir: ${err?.message || err}`, 'error');
    }
  });
}

/* ============================== Theme ============================== */
const THEMES = ['auto', 'light', 'dark'];
const THEME_LABEL = { auto: 'automático', light: 'claro', dark: 'oscuro' };
const THEME_ICON = { auto: 'contrast', light: 'sun', dark: 'moon' };
function setTheme(t) {
  state.theme = t;
  document.documentElement.dataset.theme = t;
  const b = $('#btn-theme');
  b.title = `Tema: ${THEME_LABEL[t]}`;
  b.replaceChildren(icon(THEME_ICON[t]));
}

/* ============================== Wiring ============================== */
function setupGlobal() {
  hydrateIcons();
  // In <form method="dialog">, Enter submits the first submit button: make "cancel" buttons non-submitting.
  for (const b of $$('dialog button[value="cancel"]')) {
    b.type = 'button';
    b.addEventListener('click', () => b.closest('dialog').close('cancel'));
  }
  $('#btn-open').addEventListener('click', () => $('#file-input').click());
  $('#tb-add').addEventListener('click', () => $('#file-input').click());
  $('#dropzone').addEventListener('click', () => $('#file-input').click());
  $('#dropzone').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file-input').click(); } });
  $('#file-input').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await addFiles(files);
  });
  $('#btn-export').addEventListener('click', () => openExportDialog('all'));
  $('#tb-extract').addEventListener('click', () => openExportDialog('selected'));
  $('#tb-split').addEventListener('click', openSplitDialog);
  for (const el of ['#split-n', '#split-ranges']) $(el).addEventListener('input', updateSplitPreview);
  $('#split-ranges').addEventListener('focus', () => { $('input[name="split-mode"][value="ranges"]').checked = true; updateSplitPreview(); });
  $('#split-n').addEventListener('focus', () => { $('input[name="split-mode"][value="every"]').checked = true; updateSplitPreview(); });
  for (const r of $$('input[name="split-mode"]')) r.addEventListener('change', updateSplitPreview);
  for (const r of $$('input[name="exp-scope"]')) r.addEventListener('change', updateExportSummary);
  $('#tb-close').addEventListener('click', closeAll);
  $('#tb-select-all').addEventListener('click', () => { state.selection = new Set(state.pages.map((p) => p.id)); updateSelectionUI(); });
  $('#tb-select-none').addEventListener('click', () => { state.selection.clear(); updateSelectionUI(); });
  for (const b of $$('[data-bulk]')) {
    b.addEventListener('click', () => {
      const ids = selectedIds();
      const act = b.dataset.bulk;
      if (act === 'rotl') rotatePages(ids, -90);
      else if (act === 'rotr') rotatePages(ids, 90);
      else if (act === 'left') moveSelection(-1);
      else if (act === 'right') moveSelection(1);
      else if (act === 'dup') duplicatePages(ids);
      else if (act === 'del') deletePages(ids);
    });
  }
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-redo').addEventListener('click', redo);
  $('#btn-meta').addEventListener('click', openMetaDialog);
  $('#meta-clean').addEventListener('click', () => {
    for (const [, , sel] of META_KEYS) $(sel).value = '';
    $('#dlg-meta').dataset.clean = '1';
    $('#meta-status').textContent = 'Todos los campos vacíos: al guardar, el PDF se exportará sin diccionario Info, sin XMP y sin fechas.';
    $('#meta-dates').textContent = '';
  });
  $('#btn-theme').addEventListener('click', () => setTheme(THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length]));
  $('#btn-help').addEventListener('click', () => openDialog($('#dlg-help')));
  $('#res-again').type = 'button';
  $('#res-again').addEventListener('click', () => {
    if (state.lastExport) downloadBlob(new Blob([state.lastExport.bytes], { type: 'application/pdf' }), state.lastExport.name);
  });

  // Drag & drop of files anywhere in the window
  let depth = 0;
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const overlay = $('#drop-overlay');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e) || anyModalOpen()) return; e.preventDefault(); depth++; overlay.hidden = false; $('#dropzone').classList.add('drag'); });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) { overlay.hidden = true; $('#dropzone').classList.remove('drag'); } });
  window.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = anyModalOpen() ? 'none' : 'copy'; });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    $('#dropzone').classList.remove('drag');
    if (!anyModalOpen()) addFiles(e.dataTransfer.files);
  });

  document.addEventListener('keydown', (e) => {
    if (anyModalOpen()) return;
    if (ed.open) { editorKeydown(e); return; }
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || e.target.isContentEditable;
    if (mod && (k === 'o' || k === 'O')) { e.preventDefault(); $('#file-input').click(); return; }
    if (mod && (k === 's' || k === 'S')) { e.preventDefault(); openExportDialog('all'); return; }
    if (typing) return;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (!state.pages.length) return;
    if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); state.selection = new Set(state.pages.map((p) => p.id)); updateSelectionUI(); return; }
    if (mod) return;
    if (k === 'Escape') { state.selection.clear(); updateSelectionUI(); }
    else if (k === 'Delete' || (k === 'Backspace' && state.selection.size)) { e.preventDefault(); deletePages(selectedIds()); }
    else if (k === 'r' || k === 'R') rotatePages(selectedIds(), e.shiftKey ? -90 : 90);
    else if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); }
    else if (e.altKey && k === 'ArrowRight') { e.preventDefault(); moveSelection(1); }
    else if (k === 'Enter' && state.selection.size && !e.target.closest?.('.card')) { e.preventDefault(); openEditor(selectedIds()[0]); }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.pages.length) { e.preventDefault(); e.returnValue = ''; }
  });
}

async function main() {
  setupGlobal();
  setupGrid();
  setupEditor();
  setupSignature();
  setupSearch();
  setTheme('auto');
  renderAll();
  engineReady = initEngine().catch((err) => {
    toast(`No se pudo iniciar el motor PDF: ${err?.message || err}`, 'error', { ms: 15000 });
    throw err;
  });
  await engineReady;
  document.documentElement.dataset.ready = '1';
}

// Expose a tiny read-only hook for automated tests (no data leaves the page).
Object.defineProperty(window, '__localpdf', { value: Object.freeze({ state, ed, version: '1.0.0' }) });

main();
})();
