#!/usr/bin/env node
// LocalPDF build script — written by Claude, an AI model by Anthropic (not by a human).
// ---------------------------------------------------------------------------
// Produces dist/local-pdf.html: ONE self-contained file with every dependency
// inlined (pdf.js legacy build + its worker, pdf-lib, the JBIG2/JPEG2000 WASM
// decoders and the Symbol/ZapfDingbats standard fonts).
//
// The resulting page never touches the network: a strict Content-Security-
// Policy (default-src 'none', scripts pinned by SHA-256 hash) is injected so
// the browser itself blocks any request even if some code tried to make one.
//
// Usage:  npm install && node build.mjs
// ---------------------------------------------------------------------------
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pdfjsDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
const pdflibDir = path.dirname(require.resolve('pdf-lib/package.json'));
const pdfjsVersion = JSON.parse(await readFile(path.join(pdfjsDir, 'package.json'), 'utf8')).version;
const pdflibVersion = JSON.parse(await readFile(path.join(pdflibDir, 'package.json'), 'utf8')).version;
const appVersion = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version;

/** Bundle an ES module entry into a minified classic IIFE script. */
async function bundle(contents, label) {
  const result = await build({
    stdin: { contents, resolveDir: root, sourcefile: `${label}.mjs`, loader: 'js' },
    bundle: true,
    format: 'iife',
    minify: true,
    target: ['es2020'],
    legalComments: 'eof',
    write: false,
    logLevel: 'error',
  });
  return result.outputFiles[0].text;
}

/** Make sure a script body can be safely embedded inside <script>…</script>. */
function assertEmbeddable(code, label) {
  for (const bad of ['</script', '<!--', '<script']) {
    if (code.toLowerCase().includes(bad)) {
      throw new Error(`${label} contains the sequence "${bad}" and cannot be inlined safely`);
    }
  }
  return code;
}

const sha256 = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

console.log(`• pdf.js ${pdfjsVersion} (legacy build) + pdf-lib ${pdflibVersion}`);

// pdf.js main library -> window.pdfjsLib
const pdfjsCode = assertEmbeddable(
  await bundle(
    "import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';\nglobalThis.pdfjsLib = pdfjsLib;\n",
    'pdfjs',
  ),
  'pdf.js',
);
// pdf.js worker (classic script, started from a Blob URL at runtime)
const workerCode = assertEmbeddable(
  await bundle("import 'pdfjs-dist/legacy/build/pdf.worker.mjs';\n", 'pdfjs-worker'),
  'pdf.js worker',
);
// pdf-lib ships a ready-made UMD bundle -> window.PDFLib
const pdflibCode = assertEmbeddable(
  (await readFile(path.join(pdflibDir, 'dist/pdf-lib.min.js'), 'utf8')).replace(/\/\/# sourceMappingURL=.*$/m, ''),
  'pdf-lib',
);

// Binary resources requested by the pdf.js worker (served by InlineBinaryDataFactory)
const binaries = [
  ['openjpeg.wasm', 'wasm/openjpeg.wasm'], // JPEG 2000 images
  ['jbig2.wasm', 'wasm/jbig2.wasm'], // JBIG2 images (scanned documents)
  ['FoxitSymbol.pfb', 'standard_fonts/FoxitSymbol.pfb'], // non-embedded Symbol font
  ['FoxitDingbats.pfb', 'standard_fonts/FoxitDingbats.pfb'], // non-embedded ZapfDingbats font
];
let binaryTags = '';
for (const [name, rel] of binaries) {
  const b64 = (await readFile(path.join(pdfjsDir, rel))).toString('base64');
  binaryTags += `<script type="application/octet-stream" data-name="${name}">${b64}</script>\n`;
}

const css = await readFile(path.join(root, 'src/app.css'), 'utf8');
const appCode = assertEmbeddable(await readFile(path.join(root, 'src/app.js'), 'utf8'), 'app.js');
let template = await readFile(path.join(root, 'src/index.html'), 'utf8');

// Content-Security-Policy: no network at all. Scripts are pinned by hash.
// The worker code hash is included too, for the main-thread fallback used when a
// browser refuses Blob workers on file:// pages.
const csp = [
  "default-src 'none'",
  `script-src ${[pdflibCode, pdfjsCode, appCode, workerCode].map(sha256).join(' ')} 'wasm-unsafe-eval'`,
  'worker-src blob:',
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "manifest-src 'none'",
].join('; ');

const licenses =
  `LocalPDF ${appVersion} — MIT. Incluye pdf.js ${pdfjsVersion} (Apache-2.0, Mozilla Foundation), ` +
  `pdf-lib ${pdflibVersion} (MIT, Andrew Dillon; incluye pako y UPNG, MIT), decodificador OpenJPEG (BSD-2), ` +
  'decodificador JBIG2 de PDFium (BSD-3) y fuentes Foxit de PDFium (BSD-3), compilados y distribuidos por pdf.js.';

const replacements = {
  '{{CSP}}': csp,
  '{{CSS}}': css,
  '{{APP_VERSION}}': appVersion,
  '{{PDFJS_VERSION}}': pdfjsVersion,
  '{{PDFLIB_VERSION}}': pdflibVersion,
  '{{LICENSES}}': licenses,
  '{{BINARIES}}': binaryTags,
  '{{WORKER}}': workerCode,
  '{{PDFLIB}}': pdflibCode,
  '{{PDFJS}}': pdfjsCode,
  '{{APP}}': appCode,
};
// Replace with a function so "$&"-style patterns inside the code are not interpreted.
let html = template;
for (const [key, value] of Object.entries(replacements)) {
  if (!html.includes(key)) throw new Error(`Template placeholder ${key} missing`);
  html = html.split(key).join(value);
}

await mkdir(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist/local-pdf.html');
await writeFile(out, html);
const digest = createHash('sha256').update(html).digest('hex');
await writeFile(out + '.sha256', `${digest}  local-pdf.html\n`);
console.log(`✓ ${path.relative(root, out)}  ${(html.length / 1024 / 1024).toFixed(2)} MB`);
console.log(`  sha256 ${digest}`);
