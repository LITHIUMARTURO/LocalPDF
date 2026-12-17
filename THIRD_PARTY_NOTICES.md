# Software de terceros

`dist/local-pdf.html` incluye, incrustado y sin modificar (salvo el empaquetado y la minificación con esbuild), el siguiente software de terceros. Cada componente conserva su licencia y a sus autores. Los textos completos están en la carpeta [`licenses/`](licenses/).

| Componente | Versión | Autores | Licencia | Texto |
|---|---|---|---|---|
| [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`, build *legacy*, librería y worker) | 6.5.438 | Mozilla Foundation y colaboradores | Apache-2.0 | [pdfjs-Apache-2.0.txt](licenses/pdfjs-Apache-2.0.txt) |
| Decodificador JPEG 2000 (OpenJPEG compilado a WebAssembly por pdf.js) | incluido en pdf.js | Université catholique de Louvain y colaboradores; Mozilla Foundation | BSD-2-Clause | [openjpeg-BSD-2.txt](licenses/openjpeg-BSD-2.txt), [pdfjs-openjpeg-wasm-BSD-2.txt](licenses/pdfjs-openjpeg-wasm-BSD-2.txt) |
| Decodificador JBIG2 (PDFium compilado a WebAssembly por pdf.js) | incluido en pdf.js | The PDFium Authors; Mozilla Foundation | BSD-3-Clause / Apache-2.0 | [pdfium-jbig2-BSD-3.txt](licenses/pdfium-jbig2-BSD-3.txt), [pdfjs-jbig2-wasm-Apache-2.0.txt](licenses/pdfjs-jbig2-wasm-Apache-2.0.txt) |
| Fuentes FoxitSymbol y FoxitDingbats | incluidas en pdf.js | PDFium Authors (Foxit) | BSD-3-Clause | [foxit-fonts-BSD-3.txt](licenses/foxit-fonts-BSD-3.txt) |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | Andrew Dillon | MIT | [pdf-lib-MIT.txt](licenses/pdf-lib-MIT.txt) |
| @pdf-lib/standard-fonts (incluido en pdf-lib) | — | Andrew Dillon | MIT | [pdf-lib-standard-fonts-MIT.txt](licenses/pdf-lib-standard-fonts-MIT.txt) |
| [UPNG](https://github.com/photopea/UPNG.js) (incluido en pdf-lib) | — | Photopea | MIT | [upng-MIT.txt](licenses/upng-MIT.txt) |
| [pako](https://github.com/nodeca/pako) (incluido en pdf-lib) | — | Vitaly Puzrin, Andrei Tuputcyn | MIT | [pako-MIT.txt](licenses/pako-MIT.txt) |

Herramientas usadas solo para compilar o probar (no se distribuyen en el HTML): [esbuild](https://esbuild.github.io/) (MIT), [Playwright](https://playwright.dev/) (Apache-2.0), [ReportLab](https://www.reportlab.com/) (BSD), [pypdf](https://github.com/py-pdf/pypdf) (BSD-3), [Pillow](https://python-pillow.org/) (MIT-CMU) y [poppler](https://poppler.freedesktop.org/) (GPL, ejecutado como herramienta externa).

Los comentarios de licencia originales de pdf.js se conservan al final de cada bloque de script del HTML compilado (`legalComments: 'eof'`), y el diálogo de ayuda de la aplicación muestra estos créditos.
