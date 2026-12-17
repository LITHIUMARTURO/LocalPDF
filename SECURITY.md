# Política de seguridad

> Escrito por Claude (IA de Anthropic), como el resto del proyecto. Ver [docs/AUTORIA-IA.md](docs/AUTORIA-IA.md).

LocalPDF trata documentos sensibles, así que los problemas de seguridad tienen prioridad.

## Versiones soportadas

| Versión | Soportada |
|---|:---:|
| 1.0.x | ✅ |

## Cómo informar de una vulnerabilidad

**No abras un *issue* público** para fallos que permitan recuperar contenido censurado o filtrar datos.

Usa el aviso privado de GitHub: pestaña **Security → Report a vulnerability** de este repositorio. Incluye, si puedes:

- un PDF de ejemplo **con datos ficticios** que reproduzca el problema;
- los pasos en LocalPDF (qué censuraste y con qué opciones exportaste);
- cómo recuperaste el contenido (herramienta, comando);
- el navegador y su versión.

## Modelo de amenazas

### Qué protege LocalPDF

| Amenaza | Mitigación |
|---|---|
| El documento sale del equipo (subida, analítica, CDN) | Sin código de red; CSP `default-src 'none'` y `connect-src 'none'`; dependencias incrustadas. Las pruebas fallan ante cualquier petición externa |
| Ejecución de código inyectado o modificado en la página | `script-src` solo admite los hashes SHA-256 de los scripts publicados; sin `eval`, `object`, `frame` ni `form-action` |
| Datos que persisten tras cerrar | Sin `localStorage`, `sessionStorage`, `IndexedDB`, cookies, caché de service worker ni historial de archivos |
| JavaScript u otras acciones dentro del PDF de entrada | pdf.js no ejecuta scripts del PDF (sin scripting ni XFA); el análisis se hace en un Web Worker; las acciones peligrosas se eliminan al exportar |
| Texto censurado recuperable con copiar y pegar o `pdftotext` | La página censurada se rasteriza y se reconstruye desde cero (ver [docs/CENSURA.md](docs/CENSURA.md)) |
| Contenido censurado que llega por otras páginas (recursos compartidos, enlaces, miniaturas) | Poda de XObjects, eliminación de destinos muertos, `/Thumb` y objetos huérfanos |
| Metadatos que identifican al autor o al software | Opción de eliminar `/Info`, XMP y `/PieceInfo`; el catálogo original nunca se copia |
| EXIF/GPS en las fotos de firmas | Se eliminan los segmentos APPn y COM de los JPEG |

### Qué NO protege

- **Un equipo comprometido** (malware, extensiones del navegador con acceso a la página, capturas de pantalla).
- **Una copia manipulada de `local-pdf.html`.** Verifica el SHA-256 publicado y descárgalo solo de este repositorio.
- **Lo que no censuras**, ni lo que se deduce del tamaño o el contexto de un bloque negro.
- **Ataques de canal lateral** del navegador o del sistema operativo, ni la memoria de intercambio del sistema.
- **Fallos de pdf.js o pdf-lib** ante PDF maliciosos. Se mitigan con el aislamiento en el worker y la CSP, pero no se pueden descartar.

### Superficie de ataque

- **Entrada:** archivos PDF, PNG y JPEG elegidos por el usuario.
- **Analizadores:** pdf.js (en el Web Worker) y pdf-lib (en el hilo principal, solo con documentos no cifrados ya validados por pdf.js), más los decodificadores WebAssembly de JBIG2 y JPEG 2000.
- **Salida:** un PDF generado desde cero y, al dividir, un ZIP sin compresión.

## Aviso importante

Este software lo ha escrito una IA y **no lo ha auditado ninguna persona**. Las pruebas automáticas (ver [docs/PRUEBAS.md](docs/PRUEBAS.md)) son extensas, pero no equivalen a una auditoría. Para documentos de alto riesgo, revisa siempre el resultado.
