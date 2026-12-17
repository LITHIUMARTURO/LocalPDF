# Arquitectura

> Diseñada y escrita por Claude (IA de Anthropic). Ver [AUTORIA-IA.md](AUTORIA-IA.md).

LocalPDF tiene dos piezas: un **script de compilación** que se ejecuta una vez en Node.js y una **aplicación de una sola página** que se ejecuta en el navegador sin red. El resultado es un único archivo, `dist/local-pdf.html`.

## Objetivos de diseño

1. **Un solo archivo, sin red.** Ni CDN, ni `fetch`, ni fuentes web, ni recursos externos. Debe funcionar desde `file://`.
2. **Privacidad por construcción.** Nada persiste fuera de la RAM de la pestaña, y la propia página no *puede* conectarse a Internet (CSP).
3. **Censura demostrable.** Lo censurado no debe existir en el archivo de salida, y debe poder comprobarse automáticamente.
4. **Sin pérdida cuando no hace falta.** Las páginas sin censura se copian como vector.
5. **Sin frameworks.** JavaScript moderno sin dependencias de interfaz: menos código incrustado y menos superficie de ataque.

## Compilación (`build.mjs`)

```mermaid
flowchart LR
    subgraph npm["node_modules (versiones exactas)"]
        P1["pdfjs-dist/legacy/build/pdf.mjs"]
        P2["pdfjs-dist/legacy/build/pdf.worker.mjs"]
        P3["pdf-lib/dist/pdf-lib.min.js"]
        P4["wasm/openjpeg.wasm · wasm/jbig2.wasm<br>standard_fonts/FoxitSymbol.pfb · FoxitDingbats.pfb"]
    end
    P1 -- "esbuild → IIFE<br>globalThis.pdfjsLib" --> T
    P2 -- "esbuild → IIFE clásico" --> T
    P3 -- "UMD tal cual<br>(sin sourceMappingURL)" --> T
    P4 -- "base64 en<br>&lt;script type=application/octet-stream&gt;" --> T
    S["src/index.html<br>src/app.css · src/app.js"] --> T["plantilla<br>{{CSP}} {{CSS}} {{APP}}…"]
    T --> H["dist/local-pdf.html<br>+ .sha256"]
```

Pasos:

1. **Empaquetar pdf.js** (build *legacy*, con polyfills para navegadores menos recientes) y su **worker** con esbuild en formato IIFE minificado (`target: es2020`, comentarios legales al final).
2. **Leer pdf-lib** desde su UMD minificado.
3. **Comprobar** que ningún bloque contiene `</script`, `<!--` ni `<script`, porque romperían el HTML al incrustarlo.
4. **Incrustar los binarios** que pide el worker de pdf.js (decodificadores WebAssembly de JPEG 2000 y JBIG2 y las fuentes Symbol y ZapfDingbats) en base64.
5. **Calcular la CSP**: el SHA-256 de cada script (pdf-lib, pdf.js, app y worker) entra en `script-src`. Ningún otro script puede ejecutarse.
6. **Sustituir los marcadores** de la plantilla con `split/join`, no con `replace`, para que secuencias como `$&` del código minificado no se interpreten.
7. **Escribir** el HTML y su huella SHA-256.

La compilación es **determinista**: con el mismo `package-lock.json` produce byte a byte el mismo archivo. La CI lo comprueba en cada *push* (`git diff --exit-code dist/`).

### La política de seguridad (CSP)

```
default-src 'none';
script-src 'sha256-…' 'sha256-…' 'sha256-…' 'sha256-…' 'wasm-unsafe-eval';
worker-src blob:;  style-src 'unsafe-inline';  img-src data: blob:;  font-src data:;
connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none';
form-action 'none'; base-uri 'none'; manifest-src 'none'
```

- `connect-src 'none'` bloquea `fetch`, `XMLHttpRequest`, WebSocket y `sendBeacon`.
- `'wasm-unsafe-eval'` solo permite compilar WebAssembly (los decodificadores de imagen), **no** `eval` de JavaScript.
- `worker-src blob:` es necesario porque el worker se crea desde un Blob con el código incrustado.
- `style-src 'unsafe-inline'` es necesario para los estilos incrustados y los que genera pdf.js. Los estilos no pueden hacer peticiones, porque `img-src` y `font-src` solo aceptan `data:`/`blob:`.

## Ejecución en el navegador

### Arranque del motor PDF

```mermaid
flowchart TD
    A[main] --> B["Leer el código del worker<br>de &lt;script type=text/plain&gt;"]
    B --> C["new Worker(blob:)"]
    C --> D{"¿Responde en 10 s?"}
    D -- sí --> E["PDFWorker compartido<br>«motor en un Web Worker aislado»"]
    D -- no --> F["Inyectar el worker como script<br>(su hash está en la CSP)<br>pdf.js en el hilo principal"]
    E --> G["html[data-ready=1]"]
    F --> G
```

- Se crea **un único `PDFWorker`** y se pasa como `worker:` a todos los `getDocument`. Así, cerrar un documento no destruye el worker que usan los demás.
- Algunos navegadores restringen los workers en `file://`. En ese caso se usa el modo sin worker de pdf.js; la CSP ya incluye el hash del código del worker para permitirlo.
- `InlineBinaryDataFactory` sustituye la carga por red de pdf.js: cuando el worker pide `openjpeg.wasm` o `FoxitSymbol.pfb`, se los sirve desde los bloques base64 incrustados.
- Parámetros relevantes de pdf.js: `standardFontDataUrl: null` (si no, pdf.js genera `@font-face url(...)` que la CSP bloquea), `enableXfa: false`, `disableWorkerRendering: true` y `verbosity: 0`.

### Modelo de datos (solo en RAM)

```js
state = {
  sources: Map<srcId, { name, bytes, pdf /* pdf.js */, proxies[], info, rasterOnly, color, textCache }>,
  pages:   [ { id, srcId, srcIndex, rot, redactions: [], items: [] } ],  // orden = orden de exportación
  assets:  Map<assetId, { bytes, mime, w, h, bitmap, url }>,             // firmas e imágenes
  selection: Set<pageId>, history: [], future: [],                       // selección, deshacer/rehacer
  meta: { title, author, …, clean },                                     // metadatos de salida
}
```

- **Unir** es simplemente concatenar páginas de varias fuentes en `pages`. Una página no copia bytes: referencia `srcId` + `srcIndex`.
- **Girar** suma a `rot`. La rotación final es la intrínseca (`/Rotate`) más `rot`.
- **Censuras**: rectángulos `{x1, y1, x2, y2}` en **coordenadas PDF de usuario**, independientes del zoom y la rotación.
- **Elementos** (texto o imagen): ancla `(ax, ay)` en coordenadas de usuario, ángulo `theta` (la rotación de la página al crearlos, para que se vean derechos), tamaño `w × h` en puntos y propiedades (fuente, color…). Una función `localToUser` convierte el sistema local del elemento (x hacia la derecha, y hacia abajo) al de la página, tanto para la pantalla como para el PDF.
- **Deshacer/rehacer**: instantáneas de `pages` con `structuredClone`; las fuentes y los recursos no se duplican.

### Interfaz

| Módulo (sección de `app.js`) | Responsabilidad |
|---|---|
| *Loading PDFs* | Validar la cabecera `%PDF`, pedir la contraseña (`onPassword`), cargar las páginas en lotes y marcar los PDF cifrados como `rasterOnly` |
| *Thumbnails* | Renderizado diferido con `IntersectionObserver`, caché LRU de lienzos base y superposición de rotación, censuras y elementos |
| *Grid* | Selección (clic, Ctrl, Shift y teclado), arrastrar y soltar con indicador, acciones por tarjeta y en bloque |
| *Editor* | Página a tamaño completo, zoom y herramientas Mover/Censurar/Texto/Firma/Imagen con puntero, redimensionado y teclado |
| *Images & signatures* | Detección del formato, limpieza EXIF, orientación, recorte automático y eliminación del fondo blanco |
| *Search & redact* | Extracción de texto con caché, búsqueda (literal, patrones o regex) y cálculo de rectángulos por subcadena midiendo el texto |
| *Metadata* | Diálogo de metadatos y su aplicación al exportar |
| *Export pipeline* | Plan, copia vectorial, rasterización, poda, saneado, guardado y verificación |
| *Split (ZIP)* | Rangos, construcción de las partes y escritor ZIP propio (*store* + CRC-32) |

### Cálculo de la posición del texto buscado

pdf.js devuelve el texto en *items* (fragmentos con una matriz de transformación y un ancho). Para censurar solo «12345678Z» dentro de «DNI: 12345678Z»:

1. se busca en la concatenación del texto de la página, guardando a qué item pertenece cada carácter;
2. para cada item afectado se mide con `canvas.measureText` la proporción de anchura antes y dentro de la coincidencia, escalada al ancho real del item;
3. se calcula el rectángulo con un margen vertical (ascendente 1,02·h y descendente 0,32·h del tamaño de fuente) para cubrir acentos y descendentes;
4. el rectángulo se transforma al espacio de usuario con la matriz del item, así que funciona con texto girado.

### Exportación

```mermaid
flowchart TD
    A[Lista de páginas] --> B{¿Censura o<br>PDF cifrado?}
    B -- no --> C["copyPages (pdf-lib)<br>vector, sin pérdida"]
    C --> D{"pruneXObjects:<br>¿content stream analizable?"}
    D -- sí --> E[Página vectorial<br>solo con los XObjects que pinta]
    D -- "no, y el documento<br>tiene censuras" --> R
    B -- sí --> R["rasterizePageInto<br>imagen + bloques quemados"]
    E --> F[setRotation · dibujar textos/firmas/imágenes]
    R --> F
    F --> G["sanitizeDocument<br>enlaces muertos · JS · /AA · /Thumb · XMP · huérfanos"]
    G --> H[Metadatos: limpiar o escribir]
    H --> I["save()<br>archivo completo nuevo, object streams"]
    I --> J["verifyExport (pdf.js)<br>¿texto en páginas rasterizadas?"]
    J --> K[⬇️ Descarga + resumen]
```

Cada página lleva un **motivo** en el plan: `redact` (tiene censura), `encrypted` (su PDF estaba cifrado y pdf-lib no puede copiarlo), `fallback` (pdf-lib no pudo leer el documento) o `safety` (contenido no analizable en un documento con censuras). El resumen final informa de cada caso.

La explicación completa de la censura está en [CENSURA.md](CENSURA.md).

## Decisiones y alternativas descartadas

| Decisión | Alternativa | Por qué |
|---|---|---|
| Rasterizar las páginas censuradas | Eliminar operadores de texto (redacción «nativa») | Más simple de razonar y de verificar. Ver [CENSURA.md](CENSURA.md#por-qué-no-se-usa-la-redacción-nativa-de-pdf) |
| pdf.js *legacy* | Build moderno (más pequeño) | Compatibilidad con navegadores menos recientes en un archivo que se usa sin conexión durante años |
| pdf-lib para escribir | Usar solo pdf.js | pdf.js no escribe PDF; pdf-lib copia páginas entre documentos y construye objetos |
| Escritor ZIP propio | Incluir JSZip | El modo *store* con CRC-32 son ~40 líneas, y los PDF ya van comprimidos |
| Flate con `CompressionStream` nativo | PNG vía `canvas.toBlob` | Permite escala de grises y predictor PNG sin pasar por un PNG intermedio. Si el navegador no tiene `CompressionStream`, se usa PNG |
| Sin frameworks | React, Vue… | Menos código incrustado, menos superficie de ataque y ningún paso de compilación de la interfaz |
| Sin persistencia, ni siquiera de preferencias | Guardar el tema o las firmas | El requisito era no persistir nada. El tema sigue al sistema por defecto |
