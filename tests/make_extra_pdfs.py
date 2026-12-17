#!/usr/bin/env python3
# Written by Claude, an AI model by Anthropic (not by a human).
"""Extra fixtures: password-protected PDF, rotated page with CropBox offset, 300-page document."""
import io, sys
from pathlib import Path
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures')

def doc(pages):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=letter)
    for lines in pages:
        for y, size, txt in lines:
            c.setFont('Helvetica', size); c.drawString(100, y, txt)
        c.showPage()
    c.save(); return buf.getvalue()

# 1) Password protected (user password "1234")
w = PdfWriter(clone_from=PdfReader(io.BytesIO(doc([[(700, 14, 'Documento protegido'), (660, 12, 'Clave secreta: ZX-998877')]]))))
w.encrypt(user_password='1234', owner_password='owner-pw', algorithm='AES-256')
w.write(OUT / 'protegido.pdf')

# 2) Rotated page (+90) whose CropBox does not start at the origin
r = PdfReader(io.BytesIO(doc([[(700, 16, 'TITULO VISIBLE'), (600, 12, 'Cuenta: 0049-1500-05-1234567890'), (500, 12, 'Texto que debe quedar legible')]])))
w = PdfWriter(clone_from=r)
pg = w.pages[0]
pg.cropbox = RectangleObject([50, 60, 560, 760])
pg.rotate(90)
w.write(OUT / 'girado_crop.pdf')

# 3) Large document
big = [[(700, 18, f'Pagina {i + 1} de 300'), (660, 11, 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.' * 2)] for i in range(300)]
(OUT / 'grande.pdf').write_bytes(doc(big))
print('ok')
