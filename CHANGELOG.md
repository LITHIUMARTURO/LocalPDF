# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); el proyecto sigue [versionado semántico](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-17

Primera versión, creada íntegramente por Claude (IA de Anthropic) a partir de una especificación humana.

### Añadido
- Aplicación en un único archivo `local-pdf.html` (~3 MB), 100 % offline, con CSP estricta y scripts fijados por hash SHA-256.
- Miniaturas con carga diferida; reordenar (arrastrar o botones), girar, duplicar y eliminar páginas; deshacer y rehacer.
- Unir varios PDF; extraer la selección; dividir cada *N* páginas o por rangos con descarga en ZIP.
- Censura real por rasterización (150–400 ppp, sin pérdida o JPEG) con verificación automática tras exportar.
- Buscar y censurar con texto, expresiones regulares y patrones (email, DNI/NIE, teléfono, IBAN, tarjeta, importes).
- Firma a mano alzada o desde imagen (con eliminación del fondo blanco), imágenes y cuadros de texto con fuente, tamaño, color y negrita.
- Editor y limpieza de metadatos (Info, XMP).
- Saneado al exportar: JavaScript, acciones `/AA`, miniaturas incrustadas, enlaces a páginas descartadas, recursos no usados y objetos huérfanos.
- Soporte de PDF con contraseña (se exportan como imagen).
- Tema claro, oscuro o automático; atajos de teclado.
- Compilación reproducible con `build.mjs` (pdf.js 6.5.438 legacy, pdf-lib 1.17.1, esbuild).
- Pruebas E2E con Playwright, verificación independiente con pypdf y poppler, escenarios límite (cifrado, rotación con CropBox, 300 páginas) y control negativo.
