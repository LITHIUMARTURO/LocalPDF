<div align="center">

# 🔒 LocalPDF

**Editor y censurador de PDF que funciona 100 % en tu navegador.**<br>
Un solo archivo HTML · sin conexión · sin servidores · sin rastreo.

[![CI](https://github.com/LITHIUMARTURO/LocalPDF/actions/workflows/ci.yml/badge.svg)](https://github.com/LITHIUMARTURO/LocalPDF/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
![Offline](https://img.shields.io/badge/red-0%20peticiones-success)
![Un archivo](https://img.shields.io/badge/entrega-1%20archivo%20HTML-informational)
[![Creado por IA](https://img.shields.io/badge/creado%20por-Claude%20(IA%20de%20Anthropic)-d97757)](docs/AUTORIA-IA.md)

[**⬇️ Descargar `local-pdf.html`**](https://github.com/LITHIUMARTURO/LocalPDF/raw/main/dist/local-pdf.html) ·
[Cómo funciona la censura](docs/CENSURA.md) ·
[Arquitectura](docs/ARQUITECTURA.md) ·
[Pruebas](docs/PRUEBAS.md) ·
[Autoría IA](docs/AUTORIA-IA.md)

<img src="docs/img/cuadricula.png" alt="Vista de páginas de LocalPDF con dos PDF unidos" width="860">

</div>

> [!IMPORTANT]
> ### 🤖 Este proyecto lo ha creado una inteligencia artificial, no una persona
> Todo lo que hay en este repositorio lo escribió **Claude, un modelo de IA de Anthropic**, en una sesión de *Claude Code*: el código de la aplicación, el script de compilación, los PDF de prueba, las pruebas automáticas, esta documentación y los propios *commits*. Una persona escribió la especificación inicial y pidió publicarlo; **ningún humano escribió ni editó el código**.
>
> El código se ha verificado con pruebas automáticas exhaustivas, pero **ninguna persona lo ha auditado**. Léelo con ese contexto en [docs/AUTORIA-IA.md](docs/AUTORIA-IA.md).

---

## Índice

- [¿Qué es LocalPDF?](#qué-es-localpdf)
- [Características](#características)
- [Empezar en 30 segundos](#empezar-en-30-segundos)
- [Guía de uso](#guía-de-uso)
- [Atajos de teclado](#atajos-de-teclado)
- [¿Por qué la censura es real?](#por-qué-la-censura-es-real)
- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Arquitectura en un vistazo](#arquitectura-en-un-vistazo)
- [Compilar desde el código](#compilar-desde-el-código)
- [Pruebas](#pruebas)
- [Limitaciones conocidas](#limitaciones-conocidas)
- [Preguntas frecuentes](#preguntas-frecuentes)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Autoría y transparencia](#autoría-y-transparencia)
- [Licencia y créditos](#licencia-y-créditos)

## ¿Qué es LocalPDF?

LocalPDF es una aplicación web para **organizar, unir, dividir, firmar y censurar PDF** que cabe en **un único archivo `local-pdf.html`** de unos 3 MB. Lo descargas, le haces doble clic y funciona, incluso con el ordenador desconectado de Internet.

Está pensado para documentos sensibles (contratos, nóminas, expedientes, facturas) que **no deberían subirse a ningún servicio web**:

- **Nada sale de tu equipo.** No hay servidor. Una política de seguridad (CSP) impide al navegador hacer cualquier petición de red.
- **Nada se guarda.** Todo vive en la memoria RAM de la pestaña: al cerrarla o recargarla, desaparece.
- **La censura es de verdad.** No es un rectángulo negro encima del texto: la página se convierte en imagen con el negro grabado en los píxeles, y el texto original **deja de existir** en el archivo.

## Características

| Función | Qué puedes hacer |
|---|---|
| 📄 **Visor de páginas** | Miniaturas de todas las páginas de uno o varios PDF, con tamaño ajustable y carga diferida (probado con 300 páginas) |
| 🔀 **Organizar** | Reordenar arrastrando o con botones ←/→, girar 90° a la izquierda o a la derecha, duplicar, eliminar y deshacer/rehacer ilimitado |
| ➕ **Unir** | Abre varios PDF a la vez o añádelos después: se unen en el orden de la cuadrícula. Cada documento tiene su color |
| ✂️ **Extraer y dividir** | Extrae la selección a un PDF nuevo. Divide cada *N* páginas o por rangos (`1-3, 4-6, 7-`); las partes se descargan en un ZIP |
| ⬛ **Censura real** | Dibuja rectángulos negros. Al exportar, la página se rasteriza a 150–400 ppp con los bloques quemados en los píxeles |
| 🔍 **Buscar y censurar** | Busca texto o expresiones regulares en todas las páginas y censura todas las coincidencias de golpe. Incluye patrones listos: email, DNI/NIE, teléfono, IBAN, tarjeta e importes |
| ✍️ **Firmar** | Firma a mano alzada (con color y grosor) o desde una foto o un PNG, con opción de quitar el fondo blanco. Las firmas se reutilizan durante la sesión |
| 🔤 **Texto e imágenes** | Cuadros de texto con fuente, tamaño, color y negrita, e imágenes PNG/JPEG. Se mueven, se redimensionan y se duplican |
| 🏷️ **Metadatos** | Edita título, autor, asunto, palabras clave, creador y productor, o **elimínalos todos** (Info y XMP) con un clic |
| 🛡️ **Saneado automático** | Cada exportación elimina JavaScript, acciones automáticas, miniaturas incrustadas, enlaces a páginas descartadas y objetos huérfanos |
| ✅ **Verificación** | Tras exportar, LocalPDF vuelve a abrir el archivo generado y comprueba que las páginas censuradas no tienen texto extraíble |
| 🔐 **PDF protegidos** | Pide la contraseña al abrir y exporta esas páginas como imagen, ya sin contraseña |
| 🌗 **Tema** | Claro, oscuro o automático según el sistema |

<table>
  <tr>
    <td width="50%"><img src="docs/img/editor-censura.png" alt="Editor con dos bloques de censura"><br><sub><b>Editor:</b> censura manual sobre el salario, la dirección y una imagen</sub></td>
    <td width="50%"><img src="docs/img/buscar-censurar.png" alt="Diálogo Buscar y censurar"><br><sub><b>Buscar y censurar:</b> patrones listos (DNI, email, IBAN…) o expresiones regulares</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/editor-firma.png" alt="Editor con texto y firma"><br><sub><b>Firmar y anotar:</b> texto (también Unicode) y una firma dibujada a mano</sub></td>
    <td><img src="docs/img/resultado.png" alt="Resultado de la exportación"><br><sub><b>Exportación:</b> censura verificada, metadatos eliminados y documento saneado</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/tema-oscuro.png" alt="Tema oscuro"><br><sub><b>Tema oscuro</b> automático o manual</sub></td>
    <td><img src="docs/img/pagina-girada.png" alt="Censura en una página girada"><br><sub><b>Páginas giradas y recortadas:</b> la censura cae exactamente donde la dibujas</sub></td>
  </tr>
</table>

## Empezar en 30 segundos

1. **Descarga** [`local-pdf.html`](https://github.com/LITHIUMARTURO/LocalPDF/raw/main/dist/local-pdf.html): haz clic derecho en el enlace y elige «Guardar enlace como…». También puedes abrir [`dist/local-pdf.html`](dist/local-pdf.html) y pulsar el botón de descarga (*Download raw file*).
2. **Ábrelo** con doble clic. Funciona desde `file://` en Chrome, Edge, Firefox y Safari actuales.
3. **Arrastra** tus PDF a la ventana.

No hay nada que instalar, ninguna cuenta que crear y ninguna dependencia externa. Puedes copiarlo en un USB y usarlo en un ordenador sin Internet.

> [!TIP]
> Para comprobar que tu copia es idéntica a la publicada, compara su huella con la de [`dist/local-pdf.html.sha256`](dist/local-pdf.html.sha256):
> ```bash
> sha256sum local-pdf.html
> ```

## Guía de uso

### 1. Abrir y unir documentos

Arrastra uno o varios PDF a cualquier parte de la ventana, o pulsa **Abrir PDF** (`Ctrl`+`O`). Todos los documentos abiertos se muestran en una única cuadrícula y **se exportan unidos en ese orden**. La barra inferior muestra los documentos cargados; desde ahí puedes quitar uno entero.

### 2. Organizar páginas

- **Seleccionar:** clic, `Ctrl`+clic (añadir o quitar), `Shift`+clic (rango) o `Ctrl`+`A`.
- **Reordenar:** arrastra las miniaturas o usa ← → en la barra de herramientas (`Alt`+flechas).
- **Girar:** botones ⟲ ⟳ de cada miniatura o de la barra (`R` / `Shift`+`R`).
- **Duplicar o eliminar:** barra de herramientas o `Supr`. `Ctrl`+`Z` lo deshace todo.

### 3. Censurar

**A mano:** haz doble clic en una página para abrir el editor. Con la herramienta **Censurar** (`C`) arrastra un rectángulo sobre lo que quieras ocultar. Puedes moverlo y redimensionarlo.

**Por búsqueda:** pulsa **Buscar y censurar** en la barra. Escribe un texto o elige un patrón (email, DNI/NIE, teléfono, IBAN, tarjeta, importe), revisa las coincidencias y pulsa **Censurar**. Admite expresiones regulares, distinción de mayúsculas y búsqueda solo en las páginas seleccionadas.

Las páginas con censura llevan una insignia en la miniatura y un aviso en el editor: **se exportarán como imagen**.

### 4. Firmar, escribir y añadir imágenes

En el editor:

- **Texto** (`T`): haz clic donde quieras escribir. Elige fuente (Helvetica, Times o Courier), tamaño, color y negrita.
- **Firma** (`F`): dibuja tu firma o sube una foto. «Quitar fondo blanco» la deja transparente.
- **Imagen** (`I`): inserta un PNG o JPEG. Los datos EXIF y GPS de los JPEG se eliminan.
- **Mover** (`V`): selecciona, arrastra, redimensiona desde la esquina, mueve con las flechas, duplica o borra con `Supr`.

### 5. Metadatos

El botón 🏷️ abre el editor de metadatos. **Limpiar todos los metadatos** quita título, autor, asunto, palabras clave, creador, productor, fechas y el bloque XMP. También puedes activarlo en el diálogo de exportación.

### 6. Exportar

**Exportar PDF** (`Ctrl`+`S`) abre las opciones:

| Opción | Valores |
|---|---|
| Nombre | `documento_editado.pdf` por defecto |
| Alcance | Todas las páginas o solo la selección |
| Metadatos | Conservar o eliminar todos |
| Resolución de las páginas censuradas | 150, 200, **300** o 400 ppp |
| Formato de esas páginas | **Sin pérdida** (nitidez máxima) o JPEG (más ligero) |

Tras descargar el archivo, LocalPDF **lo vuelve a abrir y verifica** la censura. El resumen indica cuántas páginas se rasterizaron, si se encontró texto extraíble (no debería), qué metadatos se eliminaron y qué se saneó.

**Extraer selección** genera `paginas_extraidas.pdf` con las páginas seleccionadas. **Dividir** genera un ZIP con un PDF por parte.

## Atajos de teclado

| Atajo | Acción |
|---|---|
| `Ctrl`+`O` / `Ctrl`+`S` | Abrir / exportar |
| `Ctrl`+`Z` / `Ctrl`+`Y` | Deshacer / rehacer |
| `Ctrl`+`A` | Seleccionar todas las páginas |
| Clic / `Ctrl`+clic / `Shift`+clic | Seleccionar páginas |
| `R` / `Shift`+`R` | Girar a la derecha / izquierda |
| `Alt`+`←` `→` | Mover la selección |
| `Supr` | Eliminar la selección |
| `Intro` o doble clic | Abrir el editor |
| `V` `C` `T` `F` `I` | Editor: mover, censurar, texto, firma, imagen |
| Flechas (+`Shift`) | Editor: desplazar el elemento seleccionado (1 o 10 píxeles) |
| `+` `-` `0` | Editor: zoom |
| `RePág` `AvPág` | Editor: página anterior / siguiente |
| `Esc` | Cerrar diálogo, terminar de escribir o salir del editor |

## ¿Por qué la censura es real?

Muchas herramientas «censuran» dibujando un rectángulo negro **encima** del texto: el texto sigue en el archivo y basta con copiarlo y pegarlo. LocalPDF hace otra cosa:

<div align="center">
<img src="docs/img/antes-despues.png" alt="Antes y después de censurar: el texto original desaparece del archivo" width="900">
</div>

```mermaid
flowchart LR
    A[Página con<br>bloques de censura] --> B[Renderizar a imagen<br>150–400 ppp]
    B --> C[Pintar los bloques negros<br>en los píxeles]
    C --> D[Guardar la imagen en una<br>página nueva y vacía]
    D --> E[(PDF exportado)]
    A -. la página original<br>NUNCA se copia .-x E
    E --> F{Verificación:<br>¿texto extraíble?}
    F -- 0 caracteres --> G[✅ Censura verificada]
```

1. La página censurada **no se copia** al PDF final. Se crea una página nueva que solo contiene una imagen.
2. La imagen se genera a alta resolución (300 ppp por defecto) y los rectángulos negros se pintan **en los píxeles**, con un píxel de margen.
3. Se cierran las vías de fuga menos obvias: imágenes y fuentes compartidas con otras páginas, enlaces, anotaciones, miniaturas incrustadas, JavaScript, XMP y objetos huérfanos.
4. El archivo se escribe **desde cero**, no como actualización incremental, así que no quedan revisiones anteriores dentro del PDF.
5. Al terminar, el resultado se vuelve a abrir y se comprueba que las páginas rasterizadas no exponen texto.

Los detalles técnicos y lo que la censura **no** protege están en [docs/CENSURA.md](docs/CENSURA.md).

## Privacidad y seguridad

| Garantía | Cómo se consigue |
|---|---|
| **Cero peticiones de red** | CSP `default-src 'none'; connect-src 'none'`. Todas las dependencias (pdf.js, pdf-lib, WASM, fuentes) van incrustadas en el HTML. Las pruebas E2E comprueban que no se hace ninguna petición fuera de `file:`/`blob:`/`data:` |
| **Solo se ejecuta el código publicado** | Cada `<script>` está fijado por su hash SHA-256 en la CSP. Se bloquean `eval`, los scripts externos, los iframes y los formularios |
| **Cero persistencia** | No se usa `localStorage`, `sessionStorage`, `IndexedDB`, cookies ni service workers. Al cerrar o recargar, todo desaparece (y se avisa si hay cambios sin exportar) |
| **Cero telemetría** | No hay analítica, informes de errores ni comprobación de actualizaciones |
| **Aislamiento** | Los PDF se analizan en un Web Worker independiente |
| **Contenido activo** | El JavaScript de los PDF nunca se ejecuta (pdf.js sin scripting y sin XFA) y se elimina al exportar |

Consulta [SECURITY.md](SECURITY.md) para ver el modelo de amenazas y cómo informar de una vulnerabilidad.

## Arquitectura en un vistazo

```mermaid
flowchart TB
    subgraph build["Compilación (Node.js, una vez)"]
        S1[src/index.html<br>src/app.css<br>src/app.js] --> B[build.mjs<br>esbuild]
        L1[pdfjs-dist 6.5.438<br>build legacy + worker] --> B
        L2[pdf-lib 1.17.1] --> B
        L3[WASM JBIG2/JPEG2000<br>fuentes Foxit] --> B
        B --> H[dist/local-pdf.html<br>CSP con hashes SHA-256]
    end
    subgraph runtime["Ejecución (navegador, sin red)"]
        H --> UI[Interfaz<br>cuadrícula · editor · diálogos]
        UI --> M[(Estado en RAM<br>páginas, censuras, elementos)]
        UI <--> W[Web Worker<br>pdf.js: análisis y render]
        M --> X[Exportación<br>pdf-lib]
        W --> X
        X --> V[Verificación<br>pdf.js]
        V --> D[⬇️ documento_editado.pdf]
    end
```

- **Interfaz:** HTML, CSS y JavaScript sin frameworks, unas 2.700 líneas en [`src/app.js`](src/app.js).
- **Lectura y render:** [pdf.js](https://github.com/mozilla/pdf.js) en su *build legacy* (máxima compatibilidad), ejecutado en un Web Worker creado desde un Blob.
- **Escritura:** [pdf-lib](https://github.com/Hopding/pdf-lib) copia las páginas sin censura como vector (sin pérdida) y construye las censuradas desde cero.
- **Empaquetado:** [`build.mjs`](build.mjs) compila todo con esbuild, incrusta los binarios en base64 y genera la CSP con los hashes. La compilación es **reproducible**: la CI comprueba que `dist/local-pdf.html` coincide byte a byte con el código fuente.

Más detalles en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Compilar desde el código

Requisitos: **Node.js 18 o superior**.

```bash
git clone https://github.com/LITHIUMARTURO/LocalPDF.git
```

```bash
cd LocalPDF && npm ci
```

```bash
npm run build
```

Se generan `dist/local-pdf.html` y `dist/local-pdf.html.sha256`. Si no cambias nada, el hash coincide con el publicado.

## Pruebas

El proyecto se probó **antes de publicarse**, con navegador real y verificación independiente de los PDF generados:

| Suite | Qué demuestra |
|---|---|
| [`tests/e2e.cjs`](tests/e2e.cjs) + [`verify_output.py`](tests/verify_output.py) | Flujo completo en Chromium desde `file://`: unir, girar, reordenar, duplicar, deshacer, censurar a mano y por búsqueda, texto Unicode, firma, metadatos, exportar, extraer y dividir. Después, `pypdf` y poppler comprueban que ningún dato censurado aparece **ni en el texto extraíble ni en los bytes descomprimidos**, que no quedan metadatos ni JavaScript, que no hay errores de consola y que no hay **ninguna petición de red** |
| [`tests/e2e-extra.cjs`](tests/e2e-extra.cjs) + [`verify_extra.py`](tests/verify_extra.py) | PDF cifrado con AES-256, censura en una página **girada 90° con CropBox desplazado** (verificada píxel a píxel: 100 % negro sobre lo censurado, texto vecino intacto) y un documento de **300 páginas** |
| [`tests/negative-control.mjs`](tests/negative-control.mjs) | **Control negativo:** compila una versión deliberadamente rota y exige que el verificador **detecte la fuga**. Demuestra que las pruebas no pasan por defecto |

Para ejecutarlas, instala estas dependencias (Python 3, poppler-utils):

```bash
pip install reportlab pypdf pillow cryptography
```

```bash
npx playwright install --with-deps chromium
```

Después, genera los PDF de prueba y lanza las suites:

```bash
npm run fixtures && npm test
```

La CI de GitHub Actions ejecuta todo esto en cada *push*. Toda la información está en [docs/PRUEBAS.md](docs/PRUEBAS.md).

## Limitaciones conocidas

- **Las páginas censuradas pierden el texto seleccionable y los enlaces.** Es el precio de la censura real; el texto que añades tú sigue siendo texto. Las páginas sin censura se copian como vector, sin pérdida.
- **Los PDF protegidos con contraseña** se exportan como imagen y sin contraseña.
- **La búsqueda solo encuentra texto real.** En documentos escaneados (imágenes) hay que censurar a mano.
- **Los textos añadidos** usan las fuentes estándar del PDF (Helvetica, Times y Courier). Los caracteres que no admiten (emoji, CJK…) se insertan como imagen.
- **Fuentes CJK no incrustadas:** no se incluyen los CMaps para no inflar el archivo, así que esos PDF pueden mostrar caracteres de sustitución.
- **No se conservan** los marcadores (índice), los formularios rellenables ni las capas del documento original.
- **Memoria:** todo vive en la RAM de la pestaña. Se ha probado con 300 páginas; con documentos enormes, el límite lo pone el navegador.
- **Navegadores:** las pruebas automáticas se ejecutan en Chromium. pdf.js se incluye en su *build legacy* para maximizar la compatibilidad con Firefox y Safari, pero en esos navegadores no hay pruebas automáticas.

## Preguntas frecuentes

<details>
<summary><b>¿De verdad no envía nada a Internet?</b></summary>

No. Además de no haber código de red, la CSP del archivo prohíbe al navegador cualquier conexión (`connect-src 'none'`, `default-src 'none'`). Puedes comprobarlo abriendo las herramientas de desarrollo (pestaña Red) o desconectando el equipo: todo sigue funcionando. Las pruebas automáticas fallan si se detecta una sola petición externa.
</details>

<details>
<summary><b>¿Por qué ocupa 3 MB?</b></summary>

Incluye pdf.js y su worker (~1,8 MB), pdf-lib (~0,5 MB), los decodificadores WebAssembly de JBIG2 y JPEG 2000 para PDF escaneados y dos fuentes estándar. A cambio, no depende de nada externo.
</details>

<details>
<summary><b>¿Puedo recuperar el texto de una página censurada?</b></summary>

No. Esa página del archivo exportado solo contiene una imagen, y bajo los rectángulos negros solo hay píxeles negros. Si necesitas el original, conserva tu copia sin censurar.
</details>

<details>
<summary><b>¿Por qué la página censurada pesa más que antes?</b></summary>

Porque pasa de ser texto vectorial a ser una imagen. Para reducir el tamaño, baja la resolución a 150–200 ppp o elige JPEG en el diálogo de exportación.
</details>

<details>
<summary><b>¿Se guardan mis firmas?</b></summary>

Solo durante la sesión, en memoria. Al cerrar la pestaña se pierden, y es intencionado.
</details>

<details>
<summary><b>¿Funciona en el móvil?</b></summary>

La interfaz está pensada para escritorio, con ratón y teclado. No se ha probado en móviles ni en tabletas.
</details>

<details>
<summary><b>¿Quién ha escrito esto?</b></summary>

Una IA: Claude, de Anthropic. Lo explica la sección siguiente y [docs/AUTORIA-IA.md](docs/AUTORIA-IA.md).
</details>

## Estructura del repositorio

```
.
├── dist/
│   ├── local-pdf.html          ← la aplicación (un solo archivo, ~3 MB)
│   └── local-pdf.html.sha256   ← huella para verificar la descarga
├── src/
│   ├── index.html              ← plantilla: marcado, diálogos y marcadores {{CSP}}, {{APP}}…
│   ├── app.css                 ← estilos (tema claro/oscuro con variables CSS)
│   └── app.js                  ← toda la lógica de la aplicación
├── build.mjs                   ← compila e incrusta todo en dist/local-pdf.html
├── tests/
│   ├── make_test_pdfs.py       ← genera contrato.pdf y anexo.pdf (datos ficticios)
│   ├── make_extra_pdfs.py      ← genera PDF cifrado, girado con CropBox y de 300 páginas
│   ├── e2e.cjs                 ← prueba E2E principal (Playwright)
│   ├── e2e-extra.cjs           ← escenarios difíciles (Playwright)
│   ├── verify_output.py        ← verificación independiente (pypdf + poppler)
│   ├── verify_extra.py         ← verificación de los escenarios difíciles
│   └── negative-control.mjs    ← demuestra que las pruebas detectan fugas
├── docs/
│   ├── ARQUITECTURA.md         ← diseño interno
│   ├── CENSURA.md              ← la censura en detalle y sus límites
│   ├── PRUEBAS.md              ← estrategia de pruebas
│   ├── AUTORIA-IA.md           ← cómo y por quién se creó este proyecto
│   └── img/                    ← capturas generadas por las pruebas
├── .github/workflows/ci.yml    ← compilación reproducible + pruebas en cada push
├── SECURITY.md · CONTRIBUTING.md · CHANGELOG.md · THIRD_PARTY_NOTICES.md
└── LICENSE
```

## Autoría y transparencia

<img src="docs/img/ayuda-creditos.png" alt="Diálogo de ayuda con los créditos de autoría IA" width="420" align="right">

**LocalPDF lo ha creado Claude, un modelo de IA de Anthropic.** Una persona escribió la especificación en un único mensaje (qué funciones quería, que fuera un solo HTML offline y que se probara antes de entregarlo) y después pidió publicarlo en GitHub. Todo lo demás lo hizo la IA de forma autónoma en una sesión de Claude Code:

- diseñó la arquitectura y escribió ~4.400 líneas de código, pruebas y documentación;
- compiló, ejecutó un navegador real y depuró los errores que encontró (una función eliminada en pdf.js 6, una violación de la CSP, un bucle que bloqueaba la interfaz…);
- escribió este README, la documentación y los *commits*.

Para que sea fácil de comprobar, la autoría está marcada en:

- el **autor de los commits**: `Claude <noreply@anthropic.com>`;
- la **cabecera de cada archivo** de código;
- la etiqueta `<meta name="author">` del HTML;
- el **diálogo de ayuda** de la propia aplicación (imagen de la derecha).

El relato completo, con los errores cometidos y corregidos, está en [docs/AUTORIA-IA.md](docs/AUTORIA-IA.md).

<br clear="right">

## Licencia y créditos

LocalPDF se publica con licencia [MIT](LICENSE). El archivo compilado incluye software de terceros con sus propias licencias, recogidas en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md):

- [pdf.js](https://github.com/mozilla/pdf.js), de la Mozilla Foundation: Apache-2.0;
- [pdf-lib](https://github.com/Hopding/pdf-lib), de Andrew Dillon: MIT, con [pako](https://github.com/nodeca/pako) (MIT);
- OpenJPEG (BSD-2) y el decodificador JBIG2 y las fuentes Foxit de PDFium (BSD-3), compilados y distribuidos por pdf.js.

<div align="center"><sub>Creado por <b>Claude</b> (IA de Anthropic) · sin servidores · sin rastreo · sin humanos en el teclado</sub></div>
