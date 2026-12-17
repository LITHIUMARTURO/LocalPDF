#!/usr/bin/env python3
# Written by Claude, an AI model by Anthropic (not by a human).
"""Independent checks for tests/e2e-extra.cjs outputs (pypdf + poppler)."""
import subprocess, sys, zlib, re, tempfile
from pathlib import Path
from pypdf import PdfReader
from PIL import Image

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'tests/output')
FIX = Path('tests/fixtures')
fails = []
def check(cond, msg):
    print(('  ✔ ' if cond else '  ✘ ') + msg)
    if not cond: fails.append(msg)

def text(pdf, first=None, last=None):
    args = ['pdftotext', '-layout']
    if first: args += ['-f', str(first), '-l', str(last or first)]
    return subprocess.run(args + [str(pdf), '-'], capture_output=True, text=True, check=True).stdout

def all_bytes(pdf):
    raw = Path(pdf).read_bytes()
    chunks = [raw]
    for m in re.finditer(rb'stream\r?\n', raw):
        try: chunks.append(zlib.decompressobj().decompress(raw[m.end():m.end() + 5_000_000]))
        except Exception: pass
    return b'\n'.join(chunks)

def render(pdf, dpi=144):
    d = tempfile.mkdtemp()
    subprocess.run(['pdftoppm', '-r', str(dpi), '-cropbox', '-png', '-singlefile', str(pdf), f'{d}/p'], check=True)
    return Image.open(f'{d}/p.png').convert('L')

def dark_fraction(img, box_pt, scale=2):
    x0, y0, x1, y1 = [round(v * scale) for v in box_pt]
    region = img.crop((x0, y0, x1, y1))
    hist = region.histogram()
    return sum(hist[:100]) / sum(hist)

print('· protegido_export.pdf')
p = OUT / 'protegido_export.pdf'
r = PdfReader(p, strict=True)
check(not r.is_encrypted, 'output is not encrypted (opens without password)')
check(len(r.pages) == 1, '1 page')
t = text(p)
check('ZX-998877' not in t and 'protegido' not in t, f'no extractable text from protected source ({t.strip()!r})')
b = all_bytes(p)
check(b'ZX-998877' not in b and 'ZX-998877'.encode('utf-16-be') not in b, 'secret absent from all (decompressed) bytes')
img = render(p)
check(dark_fraction(img, (95, 85, 260, 140)) > 0.02, 'page content is visible in the render')

print('· girado_export.pdf (rotate 90 + CropBox [50 60 560 760])')
src, p = FIX / 'girado_crop.pdf', OUT / 'girado_export.pdf'
r = PdfReader(p, strict=True)
pg = r.pages[0]
check(int(pg.get('/Rotate', 0)) % 360 == 90, f"rotation kept (/Rotate {pg.get('/Rotate')})")
check([round(float(v)) for v in pg.mediabox] == [50, 60, 560, 760], f'MediaBox = original visible box ({list(pg.mediabox)})')
t = text(p)
check('0049' not in t and 'TITULO' not in t and 'Cuenta' not in t, 'original text not extractable')
check('Nota girada' in t, f'typed text kept as real text ({t.strip()!r})')
b = all_bytes(p)
check(b'1234567890' not in b and b'TITULO' not in b, 'secrets absent from all (decompressed) bytes')

# Display coordinates for a page rotated 90° with CropBox (x0=50, y0=60, y1=760):
#   display_x = user_y - 60 ; display_y = user_x - 50   (points, top-left origin)
def ubox(ux0, uy0, ux1, uy1):
    return (uy0 - 60, ux0 - 50, uy1 - 60, ux1 - 50)
regions = {
    'title (manual box)': ubox(101, 699, 220, 710),
    'account number (search)': ubox(147, 598, 289, 607),
    '"Cuenta:" label': ubox(101, 598, 141, 607),
    'legible line': ubox(101, 499, 261, 508),
}
orig, out = render(src), render(p)
check(orig.size == out.size, f'same display size {out.size}')
for name, box in regions.items():
    fo, fx = dark_fraction(orig, box), dark_fraction(out, box)
    print(f'     {name:26s} original dark {fo:5.1%} → output dark {fx:5.1%}')
    check(0.03 < fo < 0.7, f'{name}: mapping sanity (original has text there)')
    if name in ('title (manual box)', 'account number (search)'):
        check(fx > 0.97, f'{name}: fully covered by black in output')
    else:
        check(0.03 < fx < 0.7, f'{name}: still legible (not covered)')
out.save(OUT / 'render-girado.png')

print('· grande_export.pdf (300 pages)')
p = OUT / 'grande_export.pdf'
r = PdfReader(p, strict=True)
check(len(r.pages) == 300, f'{len(r.pages)} pages')
check('Pagina 150 de 300' in text(p, 150), 'vector text kept (page 150)')
check(not any('/XObject' in (pg.get('/Resources') or {}) for pg in r.pages[:5]), 'no rasterized pages (pure vector copy)')

print('RESULT:', 'OK' if not fails else f'FAIL ({len(fails)})')
sys.exit(1 if fails else 0)
