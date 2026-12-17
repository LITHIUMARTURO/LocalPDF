# La censura en detalle

> Documento escrito por Claude (IA de Anthropic), igual que el resto del proyecto. Ver [AUTORIA-IA.md](AUTORIA-IA.md).

La censura es la función principal de LocalPDF y la que más cuidado requiere. Este documento explica qué hace exactamente, por qué, qué vías de fuga cierra y qué **no** puede garantizar.

## El problema: la «censura» que no censura

Un PDF no es una imagen. Una página es un programa de dibujo (*content stream*) que coloca glifos de fuentes, imágenes y vectores. Si dibujas un rectángulo negro encima de un texto:

- el texto **sigue en el content stream**: se selecciona, se copia y se busca;
- herramientas como `pdftotext`, cualquier lector de pantalla o un `Ctrl`+`A`, `Ctrl`+`C` lo recuperan;
- quien edite el PDF puede borrar el rectángulo.

Hay casos reales muy conocidos de documentos judiciales y gubernamentales filtrados exactamente así.

## La solución de LocalPDF: rasterizar y reconstruir

Cada página que tiene al menos un bloque de censura pasa por este proceso al exportar (`rasterizePageInto` en [`src/app.js`](../src/app.js)):

```mermaid
sequenceDiagram
    participant UI as Estado en RAM
    participant JS as pdf.js (Worker)
    participant C as Canvas (memoria)
    participant L as pdf-lib (PDF nuevo)
    UI->>JS: renderizar la página original<br>(rotación 0, escala = ppp/72)
    JS->>C: píxeles de la página
    UI->>C: fillRect negro por cada bloque<br>(+1 px de margen por lado)
    C->>L: imagen sin pérdida (Flate + predictor PNG)<br>o JPEG 92 %
    L->>L: addPage() VACÍA del mismo tamaño<br>MediaBox = caja visible original
    L->>L: dibujar solo la imagen + /Rotate original
    UI->>L: dibujar encima tus textos, firmas e imágenes
    Note over L: La página original (texto, fuentes,<br>anotaciones) NUNCA se copia
```

Detalles importantes:

| Aspecto | Decisión | Motivo |
|---|---|---|
| Resolución | 300 ppp por defecto (150–400 seleccionable), con un tope de 40 megapíxeles y 16.000 px por lado | Nitidez de impresión sin agotar la memoria con páginas enormes |
| Geometría | Los bloques se guardan en **coordenadas PDF** (espacio de usuario), no de pantalla | Siguen siendo exactos con zoom, rotación o CropBox desplazado |
| Rotación | Se renderiza sin rotar y la nueva página recibe el mismo `/Rotate` total | La imagen conserva el sistema de coordenadas del original |
| Margen | Cada bloque se amplía 1 píxel hacia fuera y se redondea al píxel completo | Evita bordes antialias que dejen entrever trazos |
| Compresión | *Sin pérdida*: Flate con predictor PNG «Up» (escala de grises automática si la página no tiene color) mediante el `CompressionStream` nativo. *JPEG*: calidad 0,92 | Sin pérdida no deja artefactos de compresión alrededor del negro |
| Anotaciones | Se renderizan en la imagen (sus apariencias), pero los objetos anotación no se copian | Lo que ves es lo que se exporta, sin objetos ocultos |
| Tus añadidos | Texto, firmas e imágenes se dibujan **después**, como objetos nuevos | El texto que escribes sigue siendo seleccionable |

## Vías de fuga que se cierran

Rasterizar la página no basta: un PDF es un grafo de objetos, y un dato puede llegar al archivo final por caminos indirectos. LocalPDF cierra estos:

### 1. Recursos compartidos entre páginas

Muchos generadores (como ReportLab) usan **un único diccionario `/Resources`** para todas las páginas. Si se copia la página 1 (sin censura) tal cual, arrastra las imágenes y los formularios de **todas** las páginas, incluida la imagen secreta de la página 2 censurada.

**Solución:** `pruneXObjects` descomprime el content stream de cada página copiada, encuentra los operadores `/Nombre Do` que realmente se pintan y deja en `/XObject` solo esos. Lo hace de forma recursiva dentro de los *Form XObjects*. Si un content stream no se puede analizar (filtro no soportado) y el documento tiene páginas censuradas, esa página también se rasteriza por seguridad (motivo `safety`).

> La prueba [`negative-control.mjs`](../tests/negative-control.mjs) desactiva esta poda y comprueba que el verificador detecta la imagen secreta filtrada. Así se demuestra que la protección es necesaria y que el test funciona.

### 2. Enlaces y anotaciones que apuntan a páginas descartadas

Un enlace de la página 1 a la página 2 contiene una referencia al objeto página 2 **original**. Al copiar la página 1, pdf-lib copiaría también la página 2 original, con todo su texto, aunque no aparezca en el índice de páginas.

**Solución:** `sanitizeDocument` elimina los destinos `/Dest` y las acciones `GoTo` que apuntan a páginas que no están en la salida, las referencias a objetos `/Page` ajenos y las anotaciones que no figuran en el `/Annots` de ninguna página de salida.

### 3. Contenido activo

Se eliminan siempre, en todo el grafo:

- acciones `JavaScript`, `Launch`, `SubmitForm`, `ImportData`, `Rendition`, `RichMediaExecute` y `GoToE`;
- disparadores automáticos `/AA` (al abrir, al cerrar, al pasar el ratón…);
- miniaturas incrustadas `/Thumb`, que son una imagen de la página original.

### 4. Metadatos

El documento de salida se crea desde cero, así que el catálogo original (con su XMP, sus marcadores y su `/Info`) **nunca se copia**. Si eliges eliminar los metadatos, además:

- no se escribe el diccionario `/Info` (título, autor, creador, productor, fechas);
- se eliminan `/Metadata` (XMP), `/PieceInfo` (datos privados de aplicaciones) y `/LastModified` de cualquier objeto copiado.

### 5. Objetos huérfanos y revisiones anteriores

- Después de copiar se recorre el grafo desde la raíz y **se borra todo objeto inalcanzable**, para no escribir objetos que nadie referencia y que podrían contener restos.
- El archivo se escribe **completo y nuevo**, no como actualización incremental, así que no contiene versiones anteriores del documento.

### 6. Imágenes que subes

Los JPEG pierden sus segmentos APP1–APP15 (EXIF, GPS, XMP, miniaturas) y COM; se conservan solo el perfil de color ICC y el marcador Adobe. Los demás formatos se recodifican a PNG mediante un canvas.

## Verificación automática

Después de cada exportación, `verifyExport` vuelve a abrir el archivo generado con pdf.js y extrae el texto de cada página rasterizada. Si queda algún carácter que no sea texto añadido por ti, el resultado muestra una **advertencia en rojo** con las páginas afectadas. Si no, muestra «Censura verificada».

Las pruebas del repositorio van más allá (ver [PRUEBAS.md](PRUEBAS.md)): descomprimen **todos** los streams del archivo y buscan los secretos en Latin-1, UTF-16 y hexadecimal, comprueban que la imagen secreta no está y miden píxel a píxel que el negro cae donde debe.

## Lo que la censura NO protege

Ninguna herramienta puede censurar lo que no se le indica. Ten en cuenta:

- **Lo que no tapes.** Revisa todas las páginas. Usa *Buscar y censurar* para datos que se repiten (un DNI suele aparecer varias veces).
- **Coincidencias que la búsqueda no encuentra:** texto en imágenes o escaneos, palabras partidas en varias líneas, texto con codificaciones de fuente sin Unicode.
- **El tamaño del bloque.** Un rectángulo deja ver la longitud aproximada de lo que tapa, y a veces el contexto basta para adivinarlo. Si importa, tapa la línea entera.
- **El nombre del archivo**, que eliges tú al exportar.
- **Las páginas sin censura**, que se copian tal cual, con todo su texto (es lo esperado).
- **Tu copia original.** LocalPDF no modifica el archivo de entrada: genera uno nuevo.

## Por qué no se usa la «redacción» nativa de PDF

El estándar PDF define anotaciones `/Redact` que algunos editores aplican eliminando operadores de texto del content stream. Es una técnica elegante pero frágil: requiere interpretar correctamente fuentes, codificaciones, Form XObjects anidados, patrones e imágenes parcialmente cubiertas, y cualquier error deja datos en el archivo. La rasterización es **más simple de razonar y de verificar**: después de ella, en la página solo hay píxeles. A cambio, esas páginas pierden el texto seleccionable.
