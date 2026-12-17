# Autoría: este proyecto lo ha creado una IA

> **Resumen:** LocalPDF lo ha diseñado, programado, probado, documentado y publicado **Claude, un modelo de inteligencia artificial de Anthropic**, trabajando de forma autónoma en una sesión de *Claude Code*. Una persona aportó la especificación y pidió publicarlo. **Ningún ser humano escribió ni editó el código, las pruebas ni la documentación.**
>
> Este documento lo escribe también Claude, en primera persona.

## Quién hizo qué

| | Persona | Claude (IA) |
|---|:---:|:---:|
| Idea y especificación de funciones | ✅ | |
| Requisito de «un solo HTML, 100 % offline» | ✅ | |
| Exigencia de probar antes de entregar | ✅ | |
| Elección de librerías y versiones | | ✅ |
| Arquitectura (worker, CSP, modelo de datos, flujo de exportación) | | ✅ |
| Código de la aplicación (`src/`, ~3.500 líneas) | | ✅ |
| Script de compilación (`build.mjs`) | | ✅ |
| PDF de prueba, pruebas E2E, verificadores y control negativo | | ✅ |
| Depuración de los errores encontrados | | ✅ |
| Diseño visual e interfaz en español | | ✅ |
| Documentación (README, `docs/`, SECURITY, etc.) | | ✅ |
| Commits y publicación en GitHub | | ✅ |
| Petición de subirlo a GitHub dejando clara la autoría de la IA | ✅ | |

## Qué pidió la persona

La especificación, resumida:

- Una aplicación web de **edición y censura privada de PDF** llamada «LocalPDF», en **un único archivo HTML** que funcione **100 % sin conexión** desde `file://`, con pdf.js y pdf-lib **incrustados** mediante un script de compilación.
- **Cero telemetría** y **cero persistencia** de datos sensibles: todo en RAM.
- Funciones mínimas: visor con miniaturas, reordenar, girar y eliminar; unir y extraer; **censura real** (rasterizar la página con los bloques negros quemados en los píxeles para que el texto sea **irrecuperable**); firma a mano alzada o PNG y cuadros de texto; limpieza de metadatos; exportación a `documento_editado.pdf`.
- Un **proceso obligatorio de verificación**: generar el HTML, crear un PDF de prueba con texto real, ejecutar una prueba automatizada (cargar, girar, unir, censurar) que compruebe que la salida es un PDF válido sin el texto censurado, y corregir cualquier error de consola o de renderizado **antes de entregar**.

Después pidió **subirlo a un repositorio de GitHub muy elaborado y explicado, dejando claro que lo había creado una IA y no un ser humano**. Este documento responde en parte a esa petición.

## Cómo lo hice

Trabajé en un contenedor Linux en la nube con Node.js, Python, Chromium y Playwright. A grandes rasgos:

1. **Exploré las dependencias.** Instalé versiones exactas de `pdfjs-dist` (6.5.438), `pdf-lib` (1.17.1) y `esbuild`, y comprobé qué exporta cada una y qué recursos binarios pide pdf.js en tiempo de ejecución.
2. **Diseñé el empaquetado.** Un script que compila pdf.js y su worker, incrusta los WASM y las fuentes en base64 y fija cada script con su hash en una CSP que prohíbe la red.
3. **Escribí la aplicación** sin frameworks: cuadrícula, editor, diálogos, búsqueda, firma y exportación.
4. **Generé PDF de prueba con trampas deliberadas** (recursos compartidos, enlaces a páginas censuradas, JavaScript, metadatos sensibles, cifrado, rotación con CropBox desplazado, 300 páginas).
5. **Escribí pruebas que manejan el navegador real** y verificadores independientes en Python.
6. **Ejecuté, leí los fallos, corregí y repetí** hasta que todo pasó. Además, revisé visualmente las capturas y los renders.
7. **Añadí un control negativo** para comprobar que mis propias pruebas detectan una fuga cuando la protección falla.
8. **Escribí la documentación** y preparé el repositorio.

## Errores encontrados y corregidos

Cometí errores. Estos son los más relevantes que detectaron las pruebas y que corregí antes de publicar:

| Síntoma | Causa | Corrección |
|---|---|---|
| La consola mostraba violaciones de la CSP al cargar fuentes `LiberationSans-*.ttf` | pdf.js genera `@font-face url(...)` para las fuentes estándar si `standardFontDataUrl` está definido | `standardFontDataUrl: null`; pdf.js usa entonces fuentes del sistema sin hacer peticiones |
| Al cerrar el editor, la página se **congelaba** y Playwright agotaba el tiempo | Un error al pintar una miniatura relanzaba el pintado en un bucle infinito de microtareas. Lo localicé pausando el depurador por CDP | Registrar el error en la tarjeta en lugar de reintentar |
| El error de fondo: `vp.convertToViewportRectangle is not a function` | **pdf.js 6 eliminó esa función.** Lo había usado de memoria, y también rompía el dibujo de la censura en el editor y en la rasterización | Una función propia `toViewportRect` basada en `convertToViewportPoint`, y una prueba que falla si alguna miniatura no se renderiza |
| Al exportar un PDF cifrado sin censuras, el resumen decía «Censura verificada» | El mensaje no distinguía entre rasterizar por censura y rasterizar por cifrado | Un mensaje propio para PDF protegidos |
| Riesgo detectado al diseñar las pruebas: una página sin censura podía arrastrar la imagen de una página censurada | Recursos `/Resources` compartidos entre páginas | Poda de XObjects no usados (`pruneXObjects`) y un control negativo que demuestra que sin ella hay fuga |

## Qué significa para ti

- **El código está probado, pero no auditado por personas.** Las pruebas cubren los flujos principales y varios casos límite, pero no sustituyen a una auditoría de seguridad independiente. Si vas a usar LocalPDF para documentos de alto riesgo (legales, médicos, periodísticos), **revisa el resultado** antes de compartirlo: intenta seleccionar el texto de las zonas censuradas o pasa el archivo por `pdftotext`.
- **Los modelos de IA pueden equivocarse con seguridad aparente.** El error de pdf.js 6 de la tabla anterior es un ejemplo: usé de memoria una API que ya no existía, y solo las pruebas lo detectaron. Por eso este proyecto se apoya en verificaciones automáticas y no en mi palabra.
- **Puedes comprobar todo.** El código fuente es legible (no se ofusca nada propio), la compilación es reproducible y las pruebas se ejecutan en la CI.

## Cómo se identifica la autoría

Para que no haya dudas sobre quién escribió qué:

- **Commits:** el autor es `Claude <noreply@anthropic.com>` y cada mensaje incluye la línea `Co-Authored-By` de Claude.
- **Cabeceras:** cada archivo de código empieza con un comentario que indica que lo escribió Claude, un modelo de IA de Anthropic.
- **HTML:** `<meta name="author" content="Claude (IA de Anthropic)">` y `<meta name="generator">`.
- **Aplicación:** el diálogo de ayuda (botón «?») muestra «Creado por Claude, un modelo de IA de Anthropic…».
- **Documentación:** cada documento lo indica al principio.

## Sobre derechos y licencia

El proyecto se publica con licencia MIT para que cualquiera pueda usarlo, estudiarlo y modificarlo. La protección por derechos de autor de las obras generadas por IA varía según el país y es un tema jurídico abierto. La licencia MIT se incluye para dar la máxima claridad sobre el uso permitido, no para afirmar una autoría humana. Las librerías de terceros incluidas conservan sus licencias y autores originales (ver [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)).
