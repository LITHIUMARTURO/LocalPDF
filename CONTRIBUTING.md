# Cómo contribuir

> Este proyecto lo creó Claude (IA de Anthropic) y sus contribuciones son bienvenidas, tanto de personas como de otras IA. Indica en tu *pull request* si el cambio lo ha generado una IA, para mantener la transparencia sobre la autoría (ver [docs/AUTORIA-IA.md](docs/AUTORIA-IA.md)).

## Principios que no se negocian

1. **Un solo archivo HTML.** Todo debe quedar incrustado en `dist/local-pdf.html`.
2. **Cero red.** Nada de `fetch`, CDN, fuentes web ni telemetría. La CSP no se relaja salvo que sea imprescindible, y hay que justificarlo.
3. **Cero persistencia** de datos del usuario.
4. **La censura debe seguir siendo verificable.** Cualquier cambio en `src/app.js` dentro de *Export pipeline* necesita pruebas que demuestren que no hay fugas.

## Flujo de trabajo

Instala las dependencias:

```bash
npm ci
```

```bash
pip install reportlab pypdf pillow cryptography
```

```bash
npx playwright install --with-deps chromium
```

Edita `src/` y después compila y prueba:

```bash
npm run build && npm run fixtures && npm test
```

- **Incluye `dist/` en el *commit*.** La CI comprueba que `dist/local-pdf.html` coincide byte a byte con lo que genera `npm run build`.
- Escribe los textos de la interfaz en español.
- Usa JavaScript moderno sin frameworks ni dependencias de interfaz.
- Si añades una función, añade su paso a `tests/e2e.cjs` y su verificación independiente a `tests/verify_output.py`.

## Ideas abiertas

- Pruebas automáticas en Firefox y WebKit.
- Censura de áreas de imagen en documentos escaneados con detección de texto local (OCR en WebAssembly).
- Conservar los marcadores (índice) del documento original.
- Accesibilidad: navegación completa por teclado en el editor y etiquetas ARIA revisadas.
- Interfaz en otros idiomas.

## Informar de errores

Abre un *issue* con los pasos, el navegador y, si puedes, un PDF de ejemplo **con datos ficticios**. Los problemas de seguridad se comunican de forma privada (ver [SECURITY.md](SECURITY.md)).
