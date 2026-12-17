#!/usr/bin/env python3
# Written by Claude, an AI model by Anthropic (not by a human).
"""Generates the test PDFs used by the end-to-end test.

contrato.pdf (3 pages, letter):
  p1  public text + an internal link to page 2
  p2  SECRET data (DNI, salary, address, IBAN, email) + an image XObject only painted on p2
  p3  public text + a signature line + a page-level JavaScript /AA action
  All pages share ONE /Resources dictionary (common in the wild): copying p1 naively would
  also copy p2's image. Metadata: author/creator/title that must be removable.
anexo.pdf (2 pages, A4): p2 has an intrinsic /Rotate 90.
"""
import io
import sys
from pathlib import Path

from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (DictionaryObject, NameObject, TextStringObject, ArrayObject)

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures')
OUT.mkdir(parents=True, exist_ok=True)

SECRETS = {
    'dni': '12345678Z',
    'salary': '48.500 EUR',
    'address': 'Calle Mayor 12, Madrid',
    'iban': 'ES9121000418450200051332',
    'email': 'juan.perez@example.com',
}


def secret_png() -> bytes:
    """A small, distinctive 123x77 image (only painted on page 2)."""
    from PIL import Image
    img = Image.new('RGB', (123, 77), (200, 30, 30))
    for x in range(123):
        for y in range(0, 77, 7):
            img.putpixel((x, y), (20, 20, 200))
    buf = io.BytesIO()
    img.save(buf, 'PNG')
    return buf.getvalue()


def make_contrato(path: Path):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.setTitle('Contrato confidencial')
    c.setAuthor('Ana Secreta Autora')
    c.setSubject('Datos personales')
    c.setCreator('Procesador Secreto 9000')
    c.setKeywords('confidencial, nomina')
    # Page 1
    c.setFont('Helvetica-Bold', 20)
    c.drawString(72, 700, 'CONTRATO DE ARRENDAMIENTO')
    c.setFont('Helvetica', 12)
    c.drawString(72, 660, 'Entre las partes firmantes se acuerda lo siguiente.')
    c.drawString(72, 640, 'Texto publico de la primera pagina: clausula primera.')
    c.drawString(72, 600, 'Ver datos del arrendatario en la pagina 2 (enlace).')
    c.linkRect('', 'pagina2', (72, 595, 380, 612), relative=0)
    c.showPage()
    # Page 2 (secret)
    c.bookmarkPage('pagina2')
    c.setFont('Helvetica-Bold', 16)
    c.drawString(72, 700, 'DATOS DEL ARRENDATARIO')
    c.setFont('Helvetica', 12)
    c.drawString(72, 660, 'Nombre: Juan Perez Garcia')
    c.drawString(72, 640, f"DNI: {SECRETS['dni']}")
    c.drawString(72, 620, f"Salario anual: {SECRETS['salary']}")
    c.drawString(72, 600, f"Direccion: {SECRETS['address']}")
    c.drawString(72, 580, f"IBAN: {SECRETS['iban']}")
    c.drawString(72, 560, f"Email: {SECRETS['email']}")
    c.drawImage(ImageReader(io.BytesIO(secret_png())), 360, 560, width=123, height=77)
    c.showPage()
    # Page 3
    c.setFont('Helvetica', 12)
    c.drawString(72, 700, 'CLAUSULAS FINALES. Texto publico de la tercera pagina.')
    c.drawString(72, 200, 'Firma del arrendatario:')
    c.line(72, 150, 300, 150)
    c.showPage()
    c.save()

    # Post-process with pypdf: share one /Resources dict between all pages and add a JS action.
    reader = PdfReader(io.BytesIO(buf.getvalue()))
    writer = PdfWriter(clone_from=reader)
    pages = writer.pages
    shared = DictionaryObject()
    fonts = DictionaryObject()
    xobjects = DictionaryObject()
    for pg in pages:
        res = pg['/Resources'].get_object()
        for k, v in res.get('/Font', {}).items():
            fonts[NameObject(k)] = v
        for k, v in res.get('/XObject', {}).items():
            xobjects[NameObject(k)] = v
        for k in ('/ProcSet',):
            if k in res:
                shared[NameObject(k)] = res[k]
    shared[NameObject('/Font')] = fonts
    shared[NameObject('/XObject')] = xobjects
    shared_ref = writer._add_object(shared)
    for pg in pages:
        pg[NameObject('/Resources')] = shared_ref
    js = DictionaryObject({
        NameObject('/S'): NameObject('/JavaScript'),
        NameObject('/JS'): TextStringObject("app.alert('LEAK_JS_MARKER');"),
    })
    pages[2][NameObject('/AA')] = DictionaryObject({NameObject('/O'): writer._add_object(js)})
    writer.add_metadata({'/Producer': 'Secret Producer 1.0'})
    with open(path, 'wb') as fh:
        writer.write(fh)


def make_anexo(path: Path):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setAuthor('Otro Autor')
    c.setFont('Helvetica-Bold', 18)
    c.drawString(72, 760, 'ANEXO I - INVENTARIO')
    c.setFont('Helvetica', 12)
    c.drawString(72, 730, 'Mesa, sillas y lampara.')
    c.showPage()
    c.setFont('Helvetica-Bold', 18)
    c.drawString(72, 760, 'ANEXO II - PLANO')
    c.setFont('Helvetica', 12)
    c.drawString(72, 730, 'Pagina con rotacion intrinseca de 90 grados.')
    c.showPage()
    c.save()
    reader = PdfReader(io.BytesIO(buf.getvalue()))
    writer = PdfWriter(clone_from=reader)
    writer.pages[1].rotate(90)
    with open(path, 'wb') as fh:
        writer.write(fh)


if __name__ == '__main__':
    make_contrato(OUT / 'contrato.pdf')
    make_anexo(OUT / 'anexo.pdf')
    for name in ('contrato.pdf', 'anexo.pdf'):
        r = PdfReader(OUT / name)
        print(name, len(r.pages), 'pages', [p.get('/Rotate', 0) for p in r.pages], dict(r.metadata or {}))
