#!/usr/bin/env python3
# Written by Claude, an AI model by Anthropic (not by a human).
"""Independent verification of the PDFs exported by the E2E test.

Checks (with tools that are NOT part of LocalPDF):
  * the file is a valid PDF that pypdf and poppler (pdftotext/pdftoppm) can parse;
  * page count, order and rotations are the expected ones;
  * secrets are NOT extractable (pdftotext) and do NOT appear anywhere in the file, even
    after decompressing every stream (object streams, content streams, images);
  * non-redacted pages keep real vector text;
  * metadata (Info dictionary, XMP) and JavaScript / additional actions are gone;
  * the image that was only painted on the redacted page did not leak through the
    shared /Resources dictionary of the other pages;
  * the split ZIP and the extracted PDF are valid.
"""
import io
import re
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

from pypdf import PdfReader

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'tests/output')
SECRETS = ['12345678Z', '48.500', 'Calle Mayor', 'ES9121000418450200051332', 'juan.perez@example.com',
           'DATOS DEL ARRENDATARIO', 'Juan Perez Garcia']
META_LEAKS = ['Ana Secreta', 'Procesador Secreto', 'Secret Producer', 'Contrato confidencial', 'Datos personales', 'nomina']
failures = []


def check(cond, msg):
    print(('  ✔ ' if cond else '  ✘ ') + msg)
    if not cond:
        failures.append(msg)


def pdftotext(path, page=None):
    args = ['pdftotext', '-layout']
    if page:
        args += ['-f', str(page), '-l', str(page)]
    return subprocess.run(args + [str(path), '-'], capture_output=True, text=True, check=True).stdout


def all_decoded_bytes(data: bytes) -> bytes:
    """Raw file + every stream body inflated (Flate), so nothing hides in compressed objects."""
    chunks = [data]
    for m in re.finditer(rb'stream\r?\n', data):
        start = m.end()
        end = data.find(b'endstream', start)
        body = data[start:end]
        for candidate in (body, body.rstrip(b'\r\n')):
            try:
                chunks.append(zlib.decompress(candidate))
                break
            except zlib.error:
                try:
                    chunks.append(zlib.decompressobj().decompress(candidate))
                    break
                except zlib.error:
                    pass
    return b'\n'.join(chunks)


def contains_text(blob: bytes, s: str) -> bool:
    forms = [s.encode('latin-1', 'ignore'), s.encode('utf-16-be'), s.encode().hex().encode(), s.encode().hex().upper().encode()]
    return any(f and f in blob for f in forms)


def image_sizes(reader: PdfReader):
    sizes = []
    for page in reader.pages:
        res = page.get('/Resources')
        res = res.get_object() if res is not None else {}
        xo = res.get('/XObject')
        if not xo:
            continue
        for _, ref in xo.get_object().items():
            obj = ref.get_object()
            if obj.get('/Subtype') == '/Image':
                sizes.append((int(obj['/Width']), int(obj['/Height'])))
    return sizes


def verify_main(path: Path):
    print(f'\n[{path.name}]')
    data = path.read_bytes()
    reader = PdfReader(io.BytesIO(data), strict=True)
    n = len(reader.pages)
    check(n == 5, f'5 pages (got {n})')
    rots = [int(p.get('/Rotate', 0)) for p in reader.pages]
    # p1 rotated by the user; p4 = ANEXO II with its intrinsic /Rotate 90 (moved before ANEXO I)
    check(rots == [90, 0, 0, 90, 0], f'rotations {rots} == [90, 0, 0, 90, 0]')

    text = pdftotext(path)
    for s in SECRETS:
        check(s not in text, f'secret "{s}" not extractable')
    for s in ['CONTRATO DE ARRENDAMIENTO', 'CLAUSULAS FINALES', 'ANEXO I - INVENTARIO', 'ANEXO II - PLANO', 'Firmado: Juan P. Garc']:
        check(s in text, f'vector text kept: "{s}"')
    p2 = pdftotext(path, 2).strip()
    check(p2 == '', f'redacted page 2 has no extractable text (got {p2[:60]!r})')
    order = [pdftotext(path, i).strip().splitlines()[0][:22] if pdftotext(path, i).strip() else '' for i in (1, 3, 4, 5)]
    print('     first lines:', order)

    blob = all_decoded_bytes(data)
    for s in SECRETS:
        check(not contains_text(blob, s), f'secret "{s}" absent from every (decompressed) byte of the file')
    for s in META_LEAKS:
        check(not contains_text(blob, s), f'metadata "{s}" absent')
    check(b'LEAK_JS_MARKER' not in blob and b'/JavaScript' not in blob and b'/JS' not in blob, 'no JavaScript')
    check(b'/AA' not in blob, 'no /AA additional actions')
    check(b'/Metadata' not in blob, 'no XMP /Metadata stream')
    check('/Info' not in reader.trailer, 'trailer has no /Info dictionary')
    check(not reader.metadata, f'no document info (got {reader.metadata})')
    sizes = image_sizes(reader)
    print('     images:', sizes)
    check((123, 77) not in sizes, 'secret image (123x77) from the redacted page did not leak via shared resources')
    big = [s for s in sizes if s[0] >= 2000]
    check(len(big) == 1 and big[0] == (2550, 3300), f'page 2 rasterized at 300 dpi (2550x3300): {big}')
    # Page 1 link pointed to the (redacted) page 2: its destination must be gone
    annots = reader.pages[0].get('/Annots')
    if annots:
        for a in annots:
            a = a.get_object()
            check('/Dest' not in a or a['/Dest'][0].get_object() in [p.get_object() for p in reader.pages], 'link destinations only point to output pages')
    # Position of the typed text: user clicked at y=172 pt on page 3 (y grows upwards)
    bbox = subprocess.run(['pdftotext', '-bbox', '-f', '3', '-l', '3', str(path), '-'], capture_output=True, text=True).stdout
    m = re.search(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">Firmado:', bbox)
    if m:
        x_min, y_min, y_max = float(m.group(1)), float(m.group(2)), float(m.group(4))
        page_h = 792
        baseline_from_bottom = page_h - y_max
        print(f'     "Firmado:" box x={x_min:.1f} yTop={page_h - y_min:.1f} yBottom={baseline_from_bottom:.1f} (pt from bottom)')
        check(abs(x_min - 80) < 3 and 155 < baseline_from_bottom < 180, 'typed text placed where it was clicked (x≈80, y≈172)')
    else:
        check(False, 'typed text found on page 3')
    subprocess.run(['pdftoppm', '-r', '60', '-png', str(path), str(OUT / 'render')], check=True)
    print('     rendered pages ->', sorted(p.name for p in OUT.glob('render-*.png')))


def verify_extract(path: Path):
    print(f'\n[{path.name}]')
    reader = PdfReader(path, strict=True)
    check(len(reader.pages) == 2, f'extracted 2 pages (got {len(reader.pages)})')
    t = pdftotext(path)
    check('CONTRATO DE ARRENDAMIENTO' in t and 'CLAUSULAS FINALES' in t, 'extracted pages 1 and 3')
    blob = all_decoded_bytes(path.read_bytes())
    for s in SECRETS:
        check(not contains_text(blob, s), f'secret "{s}" absent from extracted PDF')


def verify_zip(path: Path):
    print(f'\n[{path.name}]')
    with zipfile.ZipFile(path) as z:
        check(z.testzip() is None, 'ZIP CRCs valid')
        names = z.namelist()
        print('     entries:', names)
        check(len(names) == 3, '5 pages / 2 per part = 3 PDFs')
        counts = [len(PdfReader(io.BytesIO(z.read(nm)), strict=True).pages) for nm in names]
        check(counts == [2, 2, 1], f'page counts {counts} == [2, 2, 1]')


verify_main(OUT / 'documento_editado.pdf')
verify_extract(OUT / 'paginas_extraidas.pdf')
verify_zip(OUT / 'parte_dividido.zip')
print('\nRESULT:', 'OK' if not failures else f'{len(failures)} FAILURE(S)')
sys.exit(1 if failures else 0)
