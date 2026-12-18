# Estrategia de pruebas

> Pruebas diseñadas, escritas y ejecutadas por Claude (IA de Anthropic) antes de publicar el proyecto. Ver [AUTORIA-IA.md](AUTORIA-IA.md).

La especificación original exigía **no entregar código sin probar**. Las pruebas siguen tres principios:

1. **Navegador real, archivo real.** Se prueba `dist/local-pdf.html` compilado, abierto desde `file://` en Chromium y manejado con ratón y teclado, como lo usaría una persona. No hay *mocks* ni pruebas unitarias de funciones aisladas.
2. **Verificación independiente.** Los PDF generados no se comprueban con las mismas librerías que los crearon (pdf.js y pdf-lib), sino con **pypdf** (en modo estricto) y **poppler** (`pdftotext`, `pdftoppm`).
3. **Pruebas que pueden fallar.** Un control negativo demuestra que el verificador detecta una fuga real cuando se rompe la protección.

## Cómo ejecutarlas

Requisitos: Node.js 18+, Python 3.9+ y poppler-utils.

```bash
npm ci
```

```bash
pip install reportlab pypdf pillow cryptography
```

```bash
npx playwright install --with-deps chromium
```

```bash
npm run build && npm run fixtures && npm test
```

`npm test` ejecuta en orden: `e2e.cjs` → `verify_output.py` → `e2e-extra.cjs` → `verify_extra.py` → `negative-control.mjs`. Los resultados (PDF, ZIP, capturas y renders) se guardan en `tests/output/`.

## Datos de prueba

Los PDF se **generan** con ReportLab y pypdf ([`make_test_pdfs.py`](../tests/make_test_pdfs.py) y [`make_extra_pdfs.py`](../tests/make_extra_pdfs.py)), así que no hay binarios opacos en el repositorio. Todos los datos son ficticios.

| Archivo | Contenido | Por qué es difícil |
|---|---|---|
| `contrato.pdf` | 3 páginas Carta. La 2 tiene datos personales (DNI, salario, dirección, IBAN, email) y una imagen «secreta» de 123×77 px | **Todas las páginas comparten un único `/Resources`**, la página 1 tiene un **enlace a la página 2** y la página 3 tiene una acción **JavaScript** `/AA`. Los metadatos contienen cadenas sensibles |
| `anexo.pdf` | 2 páginas A4; la segunda con `/Rotate 90` intrínseco | Unir tamaños distintos y rotaciones que se suman |
| `protegido.pdf` | Cifrado **AES-256**, contraseña `1234` | Flujo de contraseña; pdf-lib no puede descifrarlo |
| `girado_crop.pdf` | `/Rotate 90` y **CropBox `[50 60 560 760]`** que no empieza en el origen | Errores clásicos de geometría al pasar de pantalla a PDF |
| `grande.pdf` | 300 páginas | Rendimiento, carga diferida y memoria |

## Suite 1: flujo completo ([`e2e.cjs`](../tests/e2e.cjs))

Playwright abre la aplicación y ejecuta:

1. Cargar `contrato.pdf` y `anexo.pdf` (**unir** → 5 páginas).
2. **Girar** la página 1 con el botón de su miniatura.
3. **Reordenar** arrastrando la página 5 delante de la 4, mover con ←/→, duplicar, eliminar, `Ctrl`+`Z` y `Ctrl`+`Y`.
4. Abrir el editor en la página 2 y **dibujar dos censuras** (salario + dirección e imagen secreta), con coordenadas calculadas desde el *viewport* de pdf.js.
5. En la página 3, escribir **texto** («Firmado: Juan P. García»), **texto Unicode** («Revisado ✓ 東京»), dibujar una **firma** en el lienzo y arrastrarla.
6. Comprobar que ninguna miniatura ha fallado al renderizarse.
7. **Buscar y censurar** con los patrones DNI, email e IBAN.
8. **Limpiar los metadatos** y **exportar** → `documento_editado.pdf`; el resumen debe decir «Censura verificada».
9. **Extraer** las páginas 1 y 3 → `paginas_extraidas.pdf`.
10. **Dividir** cada 2 páginas → `parte_dividido.zip`.
11. Hacer capturas en tema claro y oscuro.
12. **Fallar** si hubo alguna petición fuera de `file:`/`blob:`/`data:`, algún error o aviso de consola (incluido el worker) o alguna excepción de página.

### Verificación ([`verify_output.py`](../tests/verify_output.py))

| Comprobación | Herramienta |
|---|---|
| 5 páginas con rotaciones `[90, 0, 0, 90, 0]` | pypdf (estricto) |
| Los 7 datos sensibles no aparecen en el texto extraído | `pdftotext` |
| Los 7 datos sensibles no aparecen en **ningún byte** del archivo, ni en los streams descomprimidos, en Latin-1, UTF-16BE ni hexadecimal | zlib |
| El texto de las páginas sin censura se conserva como vector | `pdftotext` |
| La página censurada no tiene ningún texto | `pdftotext` |
| Ningún metadato original (autor, creador, productor, título, asunto, palabras clave) | bytes |
| Sin `/JavaScript`, `/JS`, `/AA` ni `/Metadata`, y sin diccionario `/Info` | pypdf + bytes |
| **La imagen secreta de 123×77 no está en el archivo** (fuga por recursos compartidos) | pypdf |
| La página 2 es una imagen de 2550×3300 px (300 ppp en Carta) | pypdf |
| Los enlaces solo apuntan a páginas de la salida | pypdf |
| El texto escrito está donde se hizo clic (x ≈ 80 pt, línea base ≈ 172 pt) | `pdftotext -bbox` |
| El PDF extraído tiene 2 páginas y ningún dato sensible | pypdf + `pdftotext` |
| El ZIP tiene CRC válidos, 3 entradas con `[2, 2, 1]` páginas | zipfile + pypdf |

## Suite 2: escenarios difíciles ([`e2e-extra.cjs`](../tests/e2e-extra.cjs) + [`verify_extra.py`](../tests/verify_extra.py))

**PDF cifrado:** se introduce una contraseña errónea (debe mostrarse «Contraseña incorrecta») y luego la correcta. El resultado no está cifrado, no contiene texto extraíble y el secreto `ZX-998877` no aparece en ningún byte.

**Página girada con CropBox desplazado:** se censura a mano el título y por búsqueda el número de cuenta, y se añade un texto. El verificador renderiza el original y el resultado con `pdftoppm` y mide la proporción de píxeles oscuros en cada región:

```
title (manual box)         original dark 23.0% → output dark 100.0%   ✔ tapado
account number (search)    original dark 20.8% → output dark 100.0%   ✔ tapado
"Cuenta:" label            original dark 23.3% → output dark  23.3%   ✔ intacto
legible line               original dark 24.6% → output dark  24.3%   ✔ intacto
```

También comprueba que se conservan `/Rotate 90` y la caja visible original como MediaBox, y que el texto añadido sigue siendo texto real.

**300 páginas:** la carga tarda unos 0,1–0,2 s, porque las miniaturas se renderizan solo al hacerse visibles (unas 15 al principio). Desplazarse hasta el final pinta la última, la exportación tarda unos 2–2,5 s y el resultado conserva las 300 páginas como vector.

## Suite 3: control negativo ([`negative-control.mjs`](../tests/negative-control.mjs))

Una prueba que siempre pasa no demuestra nada. Este script:

1. copia `dist/local-pdf.html` y **desactiva la poda de recursos** (`pruneXObjects`), recalculando el hash de la CSP para que la página siga funcionando;
2. ejecuta la suite 1 completa contra esa versión rota (la interfaz sigue diciendo «Censura verificada», porque esa comprobación solo mira el texto);
3. ejecuta `verify_output.py` y **exige que falle** precisamente en la comprobación de la imagen de 123×77.

Salida esperada:

```
  ✘ secret image (123x77) from the redacted page did not leak via shared resources
✔ NEGATIVE CONTROL OK: the verifier detects the leaked image when pruning is disabled
```

## Integración continua

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta en cada *push* y *pull request*:

1. `npm ci` y `npm run build`;
2. **compilación reproducible**: `git diff --exit-code dist/` falla si el HTML publicado no coincide byte a byte con el que genera el código fuente;
3. generación de los PDF de prueba y `npm test` completo;
4. publicación de `tests/output/` (PDF, capturas y renders) como artefacto para revisarlo a mano.

## Errores que encontraron estas pruebas

Durante el desarrollo, las pruebas detectaron problemas reales que se corrigieron antes de publicar. Están detallados en [AUTORIA-IA.md](AUTORIA-IA.md#errores-encontrados-y-corregidos).

## Qué no cubren

- Navegadores distintos de Chromium (Firefox y Safari no se prueban automáticamente).
- Dispositivos táctiles.
- PDF malformados o maliciosos a gran escala (no hay *fuzzing*).
- Accesibilidad con lectores de pantalla.

Cualquier contribución en estas áreas es bienvenida: ver [CONTRIBUTING.md](../CONTRIBUTING.md).
