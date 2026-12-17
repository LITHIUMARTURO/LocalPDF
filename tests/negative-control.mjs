// Written by Claude, an AI model by Anthropic (not by a human).
// Negative control: builds a deliberately broken copy of dist/local-pdf.html with XObject pruning
// disabled, runs the E2E flow against it and expects tests/verify_output.py to FAIL (the secret image
// of the redacted page leaks through the /Resources shared with the other pages).
// Proves that the leak check is not vacuous. Usage: node tests/negative-control.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests/output/negative');
mkdirSync(OUT, { recursive: true });
const html = readFileSync(path.join(ROOT, 'dist/local-pdf.html'), 'utf8');

const CALL = "const safe = pruneXObjects(out.context, node, contentStreamText(out.context, node.get(N('Contents'))));";
const start = html.lastIndexOf('<script>') + '<script>'.length; // the app is the last inline script
const m = [null, html.slice(start, html.indexOf('</script>', start))];
if (!m[1].includes(CALL)) throw new Error('could not locate the app script / prune call');
const app = m[1].replace(CALL, 'const safe = true; /* NEGATIVE CONTROL: pruning disabled */');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const broken = html.replace(m[1], () => app).replace(hash(m[1]), hash(app)); // keep the CSP valid
const file = path.join(OUT, 'local-pdf-broken.html');
writeFileSync(file, broken);

execFileSync('node', [path.join(ROOT, 'tests/e2e.cjs')], { stdio: 'inherit', env: { ...process.env, LOCALPDF_HTML: file, LOCALPDF_OUT: OUT } });
const v = spawnSync('python3', [path.join(ROOT, 'tests/verify_output.py'), OUT], { encoding: 'utf8' });
const failed = v.stdout.split('\n').filter((l) => l.includes('✘'));
console.log(failed.join('\n'));
if (v.status !== 0 && failed.some((l) => /123x77|image/i.test(l))) {
  console.log('✔ NEGATIVE CONTROL OK: the verifier detects the leaked image when pruning is disabled');
} else {
  console.error('✘ NEGATIVE CONTROL FAILED: the broken build was not detected'); process.exit(1);
}
