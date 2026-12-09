const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const crypto = require("crypto");
const yaml = require("js-yaml");
const { eleventyImageTransformPlugin } = require("@11ty/eleventy-img");
const Image = require("@11ty/eleventy-img").default;
const { validarZonas } = require("./scripts/verificar-zonas");
const ficha = require("./scripts/ficha-propiedad");
const navidad = require("./navidad/aplicar-navidad");
const navidadDrones = require("./navidad/drones/aplicar-drones"); // experimental, desactivado por defecto
const almacenamiento = require("./scripts/almacenamiento-sitio");

// Milestone 9: fecha real de última modificación de un archivo, tomada
// del historial de git (fecha del último commit que lo tocó) — nunca
// la fecha del build. Google trata <lastmod> del sitemap como señal de
// confianza solo si es consistentemente real; una fecha fabricada en
// cada build (ej. "hoy") sería peor que no incluir <lastmod>. Devuelve
// null si el archivo no tiene historial de git todavía (ej. contenido
// nuevo sin commitear) — la plantilla debe omitir <lastmod> en ese caso,
// nunca inventar un valor de respaldo.
function fechaModificacionGit(rutaRelativaDesdeRaiz) {
  try {
    const salida = execSync(`git log -1 --format=%cI -- "${rutaRelativaDesdeRaiz}"`, {
      cwd: __dirname,
      encoding: "utf8",
    }).trim();
    return salida || null;
  } catch {
    return null;
  }
}

// Compara las opciones de los campos "detalles" y "amenidades" en
// admin/config.yml contra las listas canónicas de
// _data/propiedadesConfig.json. Lanza un error de build (detiene
// `npm run build`) si divergen, para que una lista nunca quede
// desincronizada de la otra sin que alguien lo note.
function validarConfigCmsContraFuenteCentral(raiz) {
  const rutaConfigYml = path.join(raiz, "admin", "config.yml");
  const rutaConfigCentral = path.join(raiz, "_data", "propiedadesConfig.json");
  if (!fs.existsSync(rutaConfigYml) || !fs.existsSync(rutaConfigCentral)) return;

  const configYml = yaml.load(fs.readFileSync(rutaConfigYml, "utf8"));
  const configCentral = JSON.parse(fs.readFileSync(rutaConfigCentral, "utf8"));

  const campos = configYml.collections?.[0]?.fields || [];
  const errores = [];

  ["detalles", "amenidades"].forEach((nombreCampo) => {
    const campo = campos.find((f) => f.name === nombreCampo);
    if (!campo) {
      errores.push(`admin/config.yml no tiene un campo "${nombreCampo}".`);
      return;
    }
    const valoresYml = (campo.options || []).map((o) => o.value).sort();
    const valoresCentral = (configCentral[nombreCampo] || []).map((o) => o.valor).sort();
    if (JSON.stringify(valoresYml) !== JSON.stringify(valoresCentral)) {
      errores.push(
        `"${nombreCampo}" difiere entre admin/config.yml (${valoresYml.length} opciones) y ` +
          `_data/propiedadesConfig.json (${valoresCentral.length} opciones).`
      );
    }
  });

  // Galería de fotografías y video: los límites del panel (admin/config.yml) deben ser los de la fuente central, que son
  // los que admite la ficha pública. Un solo campo de video (videoRecorrido), no dos.
  const limites = configCentral.limitesMedia;
  const fotografias = campos.find((f) => f.name === "fotografias");
  const galeriaCampo = fotografias && (fotografias.fields || []).find((f) => f.name === "galeria");
  if (!limites || !Number.isInteger(limites.fotosMax) || !Number.isInteger(limites.fotosMin)) {
    errores.push('_data/propiedadesConfig.json no define "limitesMedia" (fotosMin / fotosMax).');
  } else if (!galeriaCampo) {
    errores.push('admin/config.yml no tiene "Fotografías → galeria".');
  } else {
    if (galeriaCampo.max !== limites.fotosMax) errores.push(`La galería del panel admite max=${galeriaCampo.max} fotografías y la fuente central dice ${limites.fotosMax}.`);
    if (galeriaCampo.min !== limites.fotosMin) errores.push(`La galería del panel exige min=${galeriaCampo.min} fotografías y la fuente central dice ${limites.fotosMin}.`);
  }
  const camposVideo = campos.filter((f) => /video/i.test(f.name));
  if (camposVideo.length !== 1 || camposVideo[0].name !== "videoRecorrido") {
    errores.push(`Debe existir un único campo de video ("videoRecorrido"); hay: ${camposVideo.map((f) => f.name).join(", ") || "ninguno"}.`);
  }

  if (errores.length > 0) {
    throw new Error(
      "Validación de configuración del CMS falló:\n" +
        errores.map((e) => `  - ${e}`).join("\n") +
        "\nActualiza admin/config.yml y _data/propiedadesConfig.json para que coincidan."
    );
  }
}

// Milestone 13 — Etapa 3: convierte el Markdown básico que guarda el
// widget "richtext" del CMS (**bold**, _italic_, listas "- ") a texto
// plano — para los contextos que EXIGEN texto sin marcado: meta
// description, Open Graph, Twitter Card y "description" de JSON-LD.
// Nunca se usa para el HTML visible de la ficha (eso sigue resuelto
// por "descripcionHtml", que sí debe mostrar negrita/cursiva reales) —
// cada uno parte del mismo campo de origen pero para una necesidad
// distinta.
function textoPlanoDesdeMarkdown(texto, opciones) {
  if (!texto) return "";
  const sinNegritas = texto.replace(/\*\*(.+?)\*\*/g, "$1");
  if (opciones && opciones.soloEnfasis) {
    // Extractos de tarjeta/listado (texto editorial corto): solo se retiran las marcas
    // de énfasis (**negrita**, __negrita__, *cursiva*). No se tocan guiones, guiones
    // bajos ni saltos de línea: la versión completa de abajo convertiría "Obarrio - Panamá"
    // en "Obarrio Panamá" o "archivo_final_v2" en "archivofinalv2".
    return sinNegritas
      .replace(/__(.+?)__/g, "$1")
      .replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s).,;:!?]|$)/g, "$1$2")
      .trim();
  }
  return sinNegritas
    .replace(/_(.+?)_/g, "$1")
    .replace(/\n+/g, " ")
    .replace(/[-*]\s+/g, "")
    .trim();
}

// Perspectivas: presentación ES/EN de las categorías. El valor que guarda el CMS (texto libre
// en español) NO cambia; solo se traduce al mostrarlo en inglés usando _data/categoriasPerspectivas.json.
// Admite listas separadas por comas ("Mercado, Construcción, Inversión"). Una categoría sin
// traducción se muestra tal cual y se avisa una sola vez en el build.
const categoriasSinTraducir = new Set();
function normalizarCategoria(c) {
  return String(c).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}
function categoriaPerspectivaPresentada(categoria, lang, mapa) {
  if (!categoria || lang !== "en") return categoria;
  return String(categoria)
    .split(",")
    .map((parte) => {
      const traducida = mapa && mapa[normalizarCategoria(parte)];
      if (!traducida) {
        const clave = normalizarCategoria(parte);
        if (clave && !categoriasSinTraducir.has(clave)) {
          categoriasSinTraducir.add(clave);
          console.warn(`[categorías] Sin traducción al inglés: "${parte.trim()}" — agrégala en _data/categoriasPerspectivas.json (clave: "${clave}").`);
        }
        return parte.trim();
      }
      return traducida;
    })
    .join(", ");
}

// Ficha de propiedad: valida en cada build los datos nuevos que, si estuvieran mal,
// producirían enlaces rotos o contactos erróneos. Los errores detienen el build; los
// avisos (video sin formato válido, asesor inexistente) se imprimen y la ficha cae a su
// comportamiento seguro (sin video / contacto corporativo).
function validarFichas(raiz) {
  const dir = path.join(raiz, "content", "propiedades");
  if (!fs.existsSync(dir)) return;
  const dirAsesores = path.join(raiz, "content", "asesores");
  const asesores = new Set(
    fs.existsSync(dirAsesores) ? fs.readdirSync(dirAsesores).filter((a) => a.endsWith(".json")).map((a) => path.basename(a, ".json")) : []
  );
  const errores = [];
  const avisos = [];
  const rutaCentral = path.join(raiz, "_data", "propiedadesConfig.json");
  const limitesMedia = (fs.existsSync(rutaCentral) && JSON.parse(fs.readFileSync(rutaCentral, "utf8")).limitesMedia) || { fotosMax: Infinity };
  const archivos = fs.readdirSync(dir).filter((a) => a.endsWith(".json"));
  const nombresArchivo = new Set(archivos.map((a) => path.basename(a, ".json")));
  const publicos = new Map();
  archivos.forEach((archivo) => {
    const base = path.basename(archivo, ".json");
    const d = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
    if (d.slugPublico !== undefined && d.slugPublico !== null && d.slugPublico !== "") {
      if (!ficha.slugPublicoValido(d.slugPublico)) {
        errores.push(`"slugPublico" no válido en ${archivo}: "${d.slugPublico}" (solo minúsculas, números y guiones simples).`);
      } else {
        if (nombresArchivo.has(d.slugPublico) && d.slugPublico !== base) errores.push(`"slugPublico" de ${archivo} ("${d.slugPublico}") coincide con el nombre de archivo de OTRA propiedad.`);
        if (publicos.has(d.slugPublico)) errores.push(`"slugPublico" duplicado: "${d.slugPublico}" en ${archivo} y ${publicos.get(d.slugPublico)}.`);
        publicos.set(d.slugPublico, archivo);
      }
    }
    // Privacidad: el repositorio es público; las coordenadas del mapa solo pueden guardarse con ≤ 3 decimales (zona aproximada).
    if (d.mapa && typeof d.mapa === "object") {
      ["latitud", "longitud"].forEach((campo) => {
        const valor = d.mapa[campo];
        if (valor !== undefined && valor !== null && valor !== "" && ficha.coordenadaGuardada(valor) === null) {
          errores.push(`"mapa.${campo}" de ${archivo} no es una coordenada aproximada válida: use como máximo ${ficha.MAX_DECIMALES_COORDENADA} decimales (el repositorio del sitio es público).`);
        }
      });
    }
    // Galería (avisos, nunca bloquean la publicación: la ficha pública muestra lo que haya).
    const galeria = d.fotografias && Array.isArray(d.fotografias.galeria) ? d.fotografias.galeria : [];
    if (galeria.length > limitesMedia.fotosMax) avisos.push(`${archivo}: tiene ${galeria.length} fotografías y el panel admite como máximo ${limitesMedia.fotosMax}; la ficha las muestra todas, pero el panel no permitirá volver a guardarla hasta quitar ${galeria.length - limitesMedia.fotosMax}.`);
    if (galeria.some((f) => !f || !f.archivo)) avisos.push(`${archivo}: hay una fila de la galería sin archivo (se vería una imagen rota).`);
    if (galeria.filter((f) => f && f.portada === true).length > 1) avisos.push(`${archivo}: hay más de una fotografía marcada como portada (la ficha usa la primera marcada).`);
    const vistos = new Set();
    galeria.forEach((f) => {
      if (f && f.archivo && vistos.has(f.archivo)) avisos.push(`${archivo}: la fotografía ${f.archivo} está repetida en la galería.`);
      if (f && f.archivo) vistos.add(f.archivo);
    });
    if (d.asesor && !asesores.has(d.asesor)) avisos.push(`${archivo}: el asesor "${d.asesor}" no existe en content/asesores/ — la ficha usará el contacto corporativo.`);
    const v = d.videoRecorrido;
    if (v && (v.url || v.archivo) && !ficha.videoDe(v)) avisos.push(`${archivo}: el video del recorrido no es válido (solo https de YouTube/Vimeo o un .mp4/.webm) — no se mostrará.`);
  });
  avisos.forEach((a) => console.warn(`[ficha] ${a}`));
  if (errores.length > 0) throw new Error("Validación de fichas de propiedades falló:\n" + errores.map((e) => `  - ${e}`).join("\n"));
}

// Milestone 12 — Etapa 8A: valida en cada build que "referenciaMakom"
// de cada propiedad sea real, única y tenga el formato correcto
// (MKW-RE-### o superior), y que el contador persistente
// (_data/referenciaMakomSecuencia.json) nunca esté por debajo del
// número más alto ya asignado. Esta función SOLO valida — la
// asignación automática real (Etapa 8B/8C, todavía no implementada)
// vivirá en GitHub Actions, el único punto donde es posible serializar
// la asignación sin riesgo de que dos administradores obtengan la
// misma referencia (ver diseño de la Etapa 7).
const FORMATO_REFERENCIA_MAKOM = /^MKW-RE-(\d{3,})$/;

function validarReferenciasMakom(raiz) {
  const dirPropiedades = path.join(raiz, "content", "propiedades");
  const rutaSecuencia = path.join(raiz, "_data", "referenciaMakomSecuencia.json");
  if (!fs.existsSync(dirPropiedades)) return;

  const errores = [];
  const numerosVistos = new Map(); // numero (int) -> [archivos]
  let numeroMaximoAsignado = 0;

  const archivos = fs.readdirSync(dirPropiedades).filter((a) => a.endsWith(".json"));

  archivos.forEach((archivo) => {
    const rutaRelativa = path.join("content", "propiedades", archivo);
    const datos = JSON.parse(fs.readFileSync(path.join(dirPropiedades, archivo), "utf8"));
    const referencia = datos.referenciaMakom;

    if (referencia === undefined || referencia === null || referencia === "") {
      errores.push(`Referencia MAKOM faltante en:\n    ${rutaRelativa}`);
      return;
    }
    if (referencia === "PENDIENTE-ASIGNACION") {
      errores.push(
        `Referencia MAKOM pendiente de asignación en:\n    ${rutaRelativa}\n` +
          `    (todavía no se ha asignado un número real — la asignación automática` +
          ` se implementará en una etapa posterior)`
      );
      return;
    }

    const coincidencia = FORMATO_REFERENCIA_MAKOM.exec(referencia);
    if (!coincidencia) {
      errores.push(
        `Referencia MAKOM inválida:\n    ${referencia}\n    Archivo:\n    ${rutaRelativa}\n` +
          `    Formato esperado: MKW-RE-### (3 o más dígitos, ej. MKW-RE-001)`
      );
      return;
    }

    const numero = parseInt(coincidencia[1], 10);
    numeroMaximoAsignado = Math.max(numeroMaximoAsignado, numero);

    if (!numerosVistos.has(numero)) numerosVistos.set(numero, []);
    numerosVistos.get(numero).push(rutaRelativa);
  });

  numerosVistos.forEach((archivosConEsteNumero, numero) => {
    if (archivosConEsteNumero.length > 1) {
      errores.push(
        `Referencia MAKOM duplicada:\n    MKW-RE-${String(numero).padStart(3, "0")}\n    Archivos:\n` +
          archivosConEsteNumero.map((a) => `      ${a}`).join("\n")
      );
    }
  });

  // Coherencia del contador persistente — solo se exige si existe al
  // menos una propiedad con referencia válida que verificar contra él.
  if (fs.existsSync(rutaSecuencia)) {
    let secuencia;
    try {
      secuencia = JSON.parse(fs.readFileSync(rutaSecuencia, "utf8"));
    } catch {
      errores.push(`_data/referenciaMakomSecuencia.json no es un JSON válido.`);
      secuencia = null;
    }
    if (secuencia) {
      const { ultimoNumero } = secuencia;
      if (!Number.isInteger(ultimoNumero)) {
        errores.push(
          `_data/referenciaMakomSecuencia.json: "ultimoNumero" debe ser un entero (valor actual: ${JSON.stringify(
            ultimoNumero
          )}).`
        );
      } else if (ultimoNumero < 1) {
        errores.push(`_data/referenciaMakomSecuencia.json: "ultimoNumero" debe ser >= 1 (valor actual: ${ultimoNumero}).`);
      } else if (ultimoNumero < numeroMaximoAsignado) {
        errores.push(
          `_data/referenciaMakomSecuencia.json: "ultimoNumero" (${ultimoNumero}) es menor que el número más alto ` +
            `ya asignado en las propiedades (${numeroMaximoAsignado}). El contador nunca debe estar por debajo ` +
            `de una referencia ya existente.`
        );
      }
      // ultimoNumero > numeroMaximoAsignado es válido a propósito: puede
      // reflejar referencias históricas de propiedades ya eliminadas,
      // que nunca deben reutilizarse.
    }
  } else if (numeroMaximoAsignado > 0) {
    errores.push(
      `_data/referenciaMakomSecuencia.json no existe, pero ya hay propiedades con referencias asignadas ` +
        `(la más alta: MKW-RE-${String(numeroMaximoAsignado).padStart(3, "0")}).`
    );
  }

  if (errores.length > 0) {
    throw new Error(
      "Validación de Referencia MAKOM falló:\n\n" +
        errores.map((e) => `  - ${e}`).join("\n\n") +
        "\n"
    );
  }
}

// Clave del listado del administrador: hash cyrb53 (dominio público) del nombre de archivo normalizado NFC, en hexadecimal de 14 dígitos.
// admin/listado-propiedades.js usa EXACTAMENTE el mismo algoritmo.
function claveListado(texto) {
  const t = String(texto == null ? "" : texto).normalize("NFC");
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

module.exports = function (eleventyConfig) {
  // Modo Navidad Premium 2026 (vista previa): configuración única en navidad/navidad.config.json
  // ("off" | "snow" | "snow-and-sparkles"). Con "off" no se inyecta nada y la salida queda como estaba.
  navidad.leerModo(); // falla el build pronto si el valor es inválido
  navidad.leerAcumulacion();
  navidadDrones.leerDrones();
  eleventyConfig.on("eleventy.after", ({ dir }) => {
    navidad.aplicar(dir.output);
    navidadDrones.aplicar(dir.output);
  });

  // Originales de fotografías: se publican solo los referenciados por el sitio generado o por campos de imagen nativos del panel, más una miniatura por foto.
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    const salida = path.resolve(__dirname, dir.output);
    const pub = almacenamiento.publicarOriginales(__dirname, salida);
    const min = await almacenamiento.generarMiniaturas(__dirname, salida);
    console.log(`[almacenamiento] originales publicados: ${pub.copiados} (${(pub.bytes / 1048576).toFixed(1)} MB; ${pub.deSalida} referenciados por el sitio, ${pub.deContenido} por campos nativos); miniaturas del panel: ${min.generadas} (${(min.bytes / 1048576).toFixed(1)} MB)`);
    if (pub.faltan.length) console.warn(`[almacenamiento] referencias a originales que no existen en el repositorio (${pub.faltan.length}): ${pub.faltan.slice(0, 5).join(", ")}`);
    if (min.fallidas.length) console.warn(`[almacenamiento] miniaturas no generadas (${min.fallidas.length}): ${min.fallidas.slice(0, 5).join("; ")}`);
  });

  // Milestone 1: andamiaje delimitado. Eleventy solo copia el sitio actual
  // tal cual (passthrough), sin procesarlo como plantilla. Nada se
  // transforma, reestructura ni recibe front matter todavía.
  // Milestone 9: "sitemap.xml" deja de copiarse tal cual — pasa a
  // generarse dinámicamente en cada build (ver content/sitemap.njk),
  // por lo que ya no aparece en esta lista de passthrough.
  eleventyConfig.addPassthroughCopy("index.html");
  eleventyConfig.addPassthroughCopy("aviso-legal.html");
  eleventyConfig.addPassthroughCopy("privacidad.html");
  // Milestone 13: home y legales en inglés — misma lógica que sus
  // equivalentes en español (HTML estático, servido tal cual). Las
  // rutas GENERADAS en inglés (/en/properties/, /en/properties/<slug>/)
  // viven aparte, en content/propiedades-catalogo-en.njk y
  // content/propiedades-en.njk — Eleventy no tiene problema en que
  // ambos (passthrough + plantillas) escriban dentro de "_site/en/",
  // porque son archivos distintos.
  eleventyConfig.addPassthroughCopy("en");
  eleventyConfig.addPassthroughCopy("styles.css");
  eleventyConfig.addPassthroughCopy("script.js");
  eleventyConfig.addPassthroughCopy("robots.txt");
  eleventyConfig.addPassthroughCopy("CNAME");
  // «assets» se copia entero MENOS los originales de fotografías (assets/propiedades/uploads, ~800 MB): siguen en el repositorio y el build los lee de ahí,
  // pero a _site/ solo llegan los que el sitio referencia y las miniaturas del panel (ver scripts/almacenamiento-sitio.js y el evento «eleventy.after»).
  almacenamiento.copiarAssetsSinUploads(eleventyConfig, __dirname);
  eleventyConfig.addPassthroughCopy("MAKOM_Logo_Files_v4.0");

  // Milestone 6: /admin/ se sirve tal cual (Decap CMS se carga por CDN
  // dentro de admin/index.html) — nunca se procesa como plantilla ni se
  // referencia desde ninguna página pública.
  eleventyConfig.addPassthroughCopy("admin");

  // Milestone 8: Leaflet servido localmente (npm), no desde un CDN —
  // preferencia técnica explícita para minimizar dominios externos de
  // JS/CSS. Los tiles de OpenStreetMap siguen siendo necesariamente
  // externos (no se pueden auto-alojar en este alcance). Solo se carga
  // en páginas de ficha individual con mapa.activo=true — ver
  // _includes/propiedad.njk.
  eleventyConfig.addPassthroughCopy({
    "node_modules/leaflet/dist/leaflet.js": "assets/vendor/leaflet/leaflet.js",
    "node_modules/leaflet/dist/leaflet.css": "assets/vendor/leaflet/leaflet.css",
    "node_modules/leaflet/dist/images": "assets/vendor/leaflet/images",
  });

  // Milestone 7: optimización automática de fotografías de propiedades.
  // "Image HTML Transform" (recomendado por la documentación oficial de
  // @11ty/eleventy-img) post-procesa cualquier <img> presente en el HTML
  // ya generado por Eleventy — nunca toca páginas servidas por
  // passthrough copy (index.html, aviso-legal.html, privacidad.html),
  // porque esas nunca pasan por el motor de plantillas. Solo afecta las
  // páginas que SÍ genera Eleventy: ficha individual y catálogo de
  // propiedades. Las imágenes de marca (logos SVG en header/footer) se
  // excluyen explícitamente con el atributo eleventy:ignore en las
  // plantillas — de lo contrario el plugin intentaría rasterizarlas.
  eleventyConfig.addPlugin(eleventyImageTransformPlugin, {
    formats: ["webp", "jpeg"],
    // Ancho por defecto para tarjetas (Home/catálogo) y miniaturas. La
    // portada de la ficha individual pide anchos mayores explícitamente
    // vía el atributo eleventy:widths en su propia plantilla.
    widths: [400, 800],
    htmlOptions: {
      imgAttributes: {
        loading: "lazy",
        decoding: "async",
      },
    },
    outputDir: "_site/assets/propiedades/_optimizadas/",
    urlPath: "/assets/propiedades/_optimizadas/",
  });

  // Milestone 3: colección de propiedades leída directamente de
  // content/propiedades/*.json. Son archivos de datos puros (no
  // plantillas Eleventy), por lo que se leen a mano con fs — esto es
  // lo que permite generar una página por propiedad sin convertir esos
  // JSON en archivos con front matter.
  //
  // Milestone 6: "slug" ya NO se confía al valor que trae el JSON — se
  // deriva siempre del nombre de archivo real. Investigado durante este
  // milestone: el valor por defecto "{{slug}}" en un campo widget:hidden
  // de Decap CMS es conocido por no interpolarse de forma fiable (bug
  // reportado: decaporg/decap-cms#4022, #4787), mientras que el nombre
  // de archivo que Decap sí genera de forma fiable mediante `slug:
  // "{{slug}}"` a nivel de colección. Derivarlo del nombre de archivo
  // elimina esa fuente de datos inconsistente en vez de depender de un
  // campo que podría no coincidir con la URL real generada.
  // Milestone 9: se vuelve asíncrona para poder precalcular, una sola
  // vez por propiedad, la variante optimizada de la imagen social
  // (Open Graph) — igual que ya se hace para el feed de destacadas del
  // Home. También adjunta "_archivoRelativo" (ruta del JSON fuente,
  // relativa a la raíz del repo) para poder consultar su fecha real de
  // modificación en git al construir sitemap.xml. Ambos campos llevan
  // un guion bajo inicial para señalar que son de uso interno de build
  // — nunca se vuelcan tal cual a un feed público (los feeds públicos
  // siempre construyen su propio objeto explícito, campo por campo).
  eleventyConfig.addCollection("propiedades", async () => {
    const dir = path.join(__dirname, "content", "propiedades");
    if (!fs.existsSync(dir)) return [];
    const archivos = fs.readdirSync(dir).filter((archivo) => archivo.endsWith(".json"));
    const portadasPequenas = [];
    const lista = await Promise.all(
      archivos.map(async (archivo) => {
        const datos = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
        // "slugArchivo" es la dirección histórica (nombre del archivo). Si la propiedad tiene
        // un «Enlace limpio» (slugPublico) válido, ESA es la dirección pública y la histórica
        // queda como redirección (ver colección "propiedadesRedireccion").
        datos.slugArchivo = path.basename(archivo, ".json");
        datos.slug = ficha.slugPublicoValido(datos.slugPublico) || datos.slugArchivo;
        datos._archivoRelativo = path.join("content", "propiedades", archivo);
        const galeria = (datos.fotografias && datos.fotografias.galeria) || [];
        const portada = galeria.find((f) => f.portada) || galeria[0] || null;
        const origenImagenSocial = (datos.seo && datos.seo.imagenSocial) || (portada && portada.archivo) || null;
        const social = await generarImagenSocial(origenImagenSocial);
        datos._imagenOgUrl = social ? social.archivo : null;
        datos._imagenOgAncho = social ? social.ancho : null;
        datos._imagenOgAlto = social ? social.alto : null;
        // Auditoría (solo aviso): la foto principal de la ficha debería medir 1600 px de ancho o más. Nunca se amplía una imagen pequeña.
        const ancho = await anchoDeImagen(portada && portada.archivo);
        if (ancho && ancho < 1600) portadasPequenas.push(`${datos.referenciaMakom} (${ancho} px)`);
        return datos;
      })
    );
    if (portadasPequenas.length) {
      console.warn(`[ficha] Portadas de menos de 1600 px de ancho (se usan tal cual, sin ampliar): ${portadasPequenas.join(", ")}`);
    }
    return lista;
  });

  // Direcciones históricas que cambiaron al asignar un «Enlace limpio». GitHub Pages es
  // hosting estático: no puede responder con un HTTP 301 real. Cada dirección antigua se
  // sirve como una página mínima con redirección inmediata (meta refresh + JS), enlace
  // canónico a la dirección nueva y noindex. Es una redirección «suave»: conserva los
  // enlaces compartidos, pero NO es un 301 (ver informe). Un 301 real exige un proxy
  // delante del dominio (p. ej. Cloudflare) o mover el hosting.
  eleventyConfig.addCollection("propiedadesRedireccion", async () => {
    const dir = path.join(__dirname, "content", "propiedades");
    if (!fs.existsSync(dir)) return [];
    const salida = [];
    fs.readdirSync(dir)
      .filter((archivo) => archivo.endsWith(".json"))
      .forEach((archivo) => {
        const d = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
        const antiguo = path.basename(archivo, ".json");
        const nuevo = ficha.slugPublicoValido(d.slugPublico);
        if (nuevo && nuevo !== antiguo) salida.push({ slugAntiguo: antiguo, slugNuevo: nuevo, referenciaMakom: d.referenciaMakom });
      });
    return salida;
  });

  // Perfiles de asesores (content/asesores/*.json), mismo patrón que propiedades.
  eleventyConfig.addCollection("asesores", () => {
    const dir = path.join(__dirname, "content", "asesores");
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((archivo) => archivo.endsWith(".json"))
      .map((archivo) => {
        const datos = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
        datos.slug = path.basename(archivo, ".json");
        return datos;
      });
  });

  // Milestone 14 — Etapa 2: colección de proyectos, mismo patrón que
  // "propiedades" (JSON puro leído a mano, slug derivado del nombre de
  // archivo real — nunca de un campo interno).
  eleventyConfig.addCollection("proyectos", () => {
    const dir = path.join(__dirname, "content", "proyectos");
    if (!fs.existsSync(dir)) return [];
    const archivos = fs.readdirSync(dir).filter((archivo) => archivo.endsWith(".json"));
    return archivos.map((archivo) => {
      const datos = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
      datos.slug = path.basename(archivo, ".json");
      datos._archivoRelativo = path.join("content", "proyectos", archivo);
      return datos;
    });
  });

  // Milestone 14 — Etapa 2: colección de perspectivas (artículos),
  // mismo patrón.
  eleventyConfig.addCollection("perspectivas", () => {
    const dir = path.join(__dirname, "content", "perspectivas");
    if (!fs.existsSync(dir)) return [];
    const archivos = fs.readdirSync(dir).filter((archivo) => archivo.endsWith(".json"));
    return archivos.map((archivo) => {
      const datos = JSON.parse(fs.readFileSync(path.join(dir, archivo), "utf8"));
      datos.slug = path.basename(archivo, ".json");
      datos._archivoRelativo = path.join("content", "perspectivas", archivo);
      return datos;
    });
  });

  // Milestone 6: valida, en cada build, que las listas de "detalles" y
  // "amenidades" del panel administrativo (admin/config.yml) no hayan
  // divergido de la fuente central (_data/propiedadesConfig.json). Son
  // dos archivos que Decap CMS no puede compartir de forma nativa (ver
  // reporte del Milestone 6) — esta validación es la mitigación acordada
  // en vez de una solución más compleja.
  eleventyConfig.on("eleventy.before", () => {
    validarConfigCmsContraFuenteCentral(__dirname);
    validarZonas(__dirname);
    validarReferenciasMakom(__dirname);
    validarFichas(__dirname);
  });

  // Resuelve una clave técnica (ej. "vista-mar") a su etiqueta pública
  // (ej. "Vista al mar") contra un catálogo de _data/propiedadesConfig.json.
  eleventyConfig.addFilter("etiqueta", (valor, catalogo) => {
    const item = (catalogo || []).find((i) => i.valor === valor);
    return item ? item.etiqueta : valor;
  });

  // Milestone 13 — bilingüe: misma resolución que "etiqueta" pero en
  // inglés ("etiquetaEn" del catálogo). Nunca deja un valor sin
  // traducir de forma silenciosa ni distinta a como ya se comporta
  // "etiqueta": si el catálogo no tiene el valor, cae al valor técnico
  // crudo — igual que el filtro en español.
  eleventyConfig.addFilter("etiquetaEn", (valor, catalogo) => {
    const item = (catalogo || []).find((i) => i.valor === valor);
    return item ? item.etiquetaEn || item.etiqueta : valor;
  });

  // Formatea el precio numérico almacenado según la operación.
  // Venta: "$485,000". Alquiler: "$2,500 / mes" ("$2,500 / month" en
  // inglés, vía el parámetro opcional "lang" — Milestone 13).
  eleventyConfig.addFilter("precioFormato", (precio, operacion, lang) => {
    if (!precio || typeof precio.monto !== "number") return "";
    const monto = precio.monto.toLocaleString("en-US");
    if (operacion === "alquiler") {
      const sufijos =
        lang === "en"
          ? { mensual: "month", quincenal: "two weeks", otra: "period" }
          : { mensual: "mes", quincenal: "quincena", otra: "período" };
      return `$${monto} / ${sufijos[precio.periodicidad] || sufijos.otra}`;
    }
    return `$${monto}`;
  });

  // Resumen automático para meta description SEO cuando no hay una
  // personalizada: primeros ~155 caracteres de la descripción, sin
  // marcado (incluye **bold**/_italic_ — Milestone 13), cortado en el
  // último espacio para no partir una palabra.
  eleventyConfig.addFilter("resumenSeo", (texto, maxLen = 155) => {
    const plano = textoPlanoDesdeMarkdown(texto);
    if (!plano) return "";
    if (plano.length <= maxLen) return plano;
    return plano.slice(0, plano.lastIndexOf(" ", maxLen)) + "…";
  });

  // Convierte el campo "descripcion" (Markdown básico que guarda el
  // widget "richtext" de Decap CMS — botones: bold, italic,
  // bulleted-list, numbered-list) en HTML: <p>/<br>, <ul>/<ol><li> y
  // <strong>/<em>. Siempre escapa el texto ANTES de envolverlo en esas
  // etiquetas — nunca interpreta HTML arbitrario del CMS, solo el
  // subconjunto de marcado que el propio editor puede producir.
  eleventyConfig.addFilter("descripcionHtml", (texto) => {
    if (!texto) return "";
    const escapar = (s) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const enLinea = (s) =>
      escapar(s)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/_(.+?)_/g, "<em>$1</em>");
    const bloques = texto.split(/\n\s*\n/);
    return bloques
      .map((bloque) => {
        const lineas = bloque.split("\n").filter((l) => l.trim() !== "");
        const esViñetas = lineas.length > 0 && lineas.every((l) => /^-\s+/.test(l.trim()));
        const esNumerada = lineas.length > 0 && lineas.every((l) => /^\d+\.\s+/.test(l.trim()));
        if (esViñetas) {
          const items = lineas.map((l) => `<li>${enLinea(l.trim().replace(/^-\s+/, ""))}</li>`).join("");
          return `<ul class="ficha-propiedad__lista">${items}</ul>`;
        }
        if (esNumerada) {
          const items = lineas.map((l) => `<li>${enLinea(l.trim().replace(/^\d+\.\s+/, ""))}</li>`).join("");
          return `<ol class="ficha-propiedad__lista">${items}</ol>`;
        }
        return `<p>${lineas.map(enLinea).join("<br>")}</p>`;
      })
      .join("\n");
  });

  // Presentación editorial de los artículos de Perspectivas ("Editorial Signature").
  // El CMS guarda Markdown básico; "descripcionHtml" (Propiedades) lo interpreta solo a medias y, en
  // artículos, dejaba asteriscos y enlaces sin activar a la vista. Este filtro es exclusivo de los
  // artículos: no cambia ni una palabra del texto, solo cómo se dibuja:
  //   - párrafo solo en negrita y corto, sin punto final  → subtítulo <h2>
  //   - párrafo solo en negrita y largo o con punto final → frase destacada
  //   - «Fuente(s):» / «Source(s):» y «FUENTES CONSULTADAS»  → nota de fuente
  //   - "- ", "* ", "+ " y "1. "                            → listas; "> " → cita; "#" → subtítulo
  //   - un punto "* 1. Título" suelto (un solo elemento numerado, sin punto final) → subtítulo
  //   - [texto](https://…) y URL sueltas                    → enlaces (solo http/https, rel seguro)
  //   - una barra invertida al final de línea (salto del editor) separa párrafos
  // El primer párrafo del artículo lleva la clase de entradilla. Siempre se escapa el texto ANTES de
  // envolverlo en etiquetas: nunca se interpreta HTML arbitrario del CMS.
  eleventyConfig.addFilter("articuloHtml", (texto) => {
    if (!texto) return "";
    const escapar = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const enLinea = (crudo) => {
      const piezas = [];
      const guardar = (html) => `\u0000${piezas.push(html) - 1}\u0000`;
      let t = String(crudo);
      t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, etiqueta, url) =>
        guardar(`<a href="${escapar(url)}" target="_blank" rel="noopener noreferrer">${escapar(etiqueta)}</a>`));
      t = t.replace(/https?:\/\/[^\s<>"]+/g, (url) => {
        const m = /[.,;:!?)”"]+$/.exec(url);
        const cola = m ? m[0] : "";
        const limpia = cola ? url.slice(0, -cola.length) : url;
        return guardar(`<a href="${escapar(limpia)}" target="_blank" rel="noopener noreferrer">${escapar(limpia)}</a>`) + escapar(cola);
      });
      t = escapar(t).replace(/\u0000(\d+)\u0000/g, (_, i) => `\u0000${i}\u0000`);
      t = t
        .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(¿¡])\*(?!\s)([^*]+?)(?<!\s)\*(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>")
        .replace(/(^|[\s(¿¡])_(?!\s)(.+?)(?<!\s)_(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>");
      return t.replace(/\u0000(\d+)\u0000/g, (_, i) => piezas[Number(i)]);
    };
    const soloNegrita = (l) => {
      const m = /^\*\*(?!\*)(.+?)\*\*$/.exec(l);
      return m && !m[1].includes("**") ? m[1].trim() : null;
    };
    const textoSinMarcas = (l) => l.replace(/[*_]/g, "").trim();
    const esFuente = (l) => /^(fuentes?|sources?)\s*:/i.test(textoSinMarcas(l));
    const esTituloFuentes = (l) => /^(fuentes?|sources?)\b[^.:]{0,30}$/i.test(textoSinMarcas(l)) && textoSinMarcas(l) === textoSinMarcas(l).toUpperCase();

    // 1) bloques y líneas; la barra invertida final marca un corte de párrafo
    const lineas = [];
    texto.replace(/\r/g, "").split("\n").forEach((cruda) => {
      let l = cruda.trim();
      const corte = /\\$/.test(l);
      l = l.replace(/\\+$/, "").trim();
      if (l === "") { lineas.push(null); return; }
      lineas.push(l);
      if (corte) lineas.push(null);
    });

    // 2) agrupa líneas contiguas del mismo tipo
    const bloques = [];
    let actual = null;
    const cerrar = () => { if (actual) bloques.push(actual); actual = null; };
    lineas.forEach((l) => {
      if (l === null) { cerrar(); return; }
      let tipo = "p", cuerpo = l;
      let m;
      if ((m = /^#{1,6}\s+(.+)$/.exec(l))) { tipo = "h"; cuerpo = m[1]; }
      else if ((m = /^>\s?(.*)$/.exec(l))) { tipo = "q"; cuerpo = m[1]; }
      else if ((m = /^[-*+]\s+(.+)$/.exec(l))) { tipo = "ul"; cuerpo = m[1]; }
      else if ((m = /^\d+[.)]\s+(.+)$/.exec(l))) { tipo = "ol"; cuerpo = m[1]; }
      else if (soloNegrita(l) !== null && !esFuente(l)) { tipo = "b"; cuerpo = l; }
      const separado = tipo === "h" || tipo === "b";   // subtítulos y frases en negrita: siempre su propio bloque
      if (actual && actual.tipo === tipo && !separado) actual.lineas.push(cuerpo);
      else { cerrar(); actual = { tipo, lineas: [cuerpo] }; }
    });
    cerrar();

    // 3) HTML
    let primerParrafo = true;
    let enFuentes = false;   // tras «FUENTES CONSULTADAS», lo que sigue son notas de fuente
    return bloques.map((b) => {
      if (b.tipo === "h") return `<h2 class="articulo__subtitulo">${enLinea(b.lineas[0])}</h2>`;
      if (b.tipo === "b") {
        const t = soloNegrita(b.lineas[0]);
        if (esTituloFuentes(t)) { enFuentes = true; return `<p class="articulo__fuentes-titulo">${enLinea(t)}</p>`; }
        if (esFuente(b.lineas[0])) return `<p class="articulo__fuente">${enLinea(b.lineas[0])}</p>`;
        const corto = t.length <= 110 && !/[.:;]$/.test(t);
        primerParrafo = false;
        return corto ? `<h2 class="articulo__subtitulo">${enLinea(t)}</h2>` : `<p class="articulo__destacado">${enLinea(t)}</p>`;
      }
      if (b.tipo === "ul" || b.tipo === "ol") {
        if (b.tipo === "ul" && b.lineas.length === 1 && /^\d+\.\s/.test(b.lineas[0]) && b.lineas[0].length <= 110 && !/[.:;!?]$/.test(b.lineas[0])) {
          primerParrafo = false;
          return `<h2 class="articulo__subtitulo">${enLinea(b.lineas[0])}</h2>`;
        }
        const items = b.lineas.map((l) => `<li>${enLinea(l)}</li>`).join("");
        primerParrafo = false;
        return `<${b.tipo} class="articulo__lista">${items}</${b.tipo}>`;
      }
      if (b.tipo === "q") { primerParrafo = false; return `<blockquote class="articulo__cita"><p>${b.lineas.map(enLinea).join("<br>")}</p></blockquote>`; }
      // párrafo
      const crudo = b.lineas.join(" ");
      if (enFuentes || esFuente(b.lineas[0])) return `<p class="articulo__fuente">${b.lineas.map(enLinea).join("<br>")}</p>`;
      if (esTituloFuentes(b.lineas[0])) { enFuentes = true; return `<p class="articulo__fuentes-titulo">${enLinea(b.lineas[0])}</p>`; }
      const clase = primerParrafo && crudo.length <= 380 ? ' class="articulo__entradilla"' : "";   // una entradilla es breve: un primer párrafo largo queda como texto normal
      primerParrafo = false;
      return `<p${clase}>${b.lineas.map(enLinea).join("<br>")}</p>`;
    }).join("\n");
  });

  // Hasta tres artículos distintos del actual para "Continuar explorando". Primero los que comparten
  // categoría (la categoría admite varias separadas por comas), luego el orden editorial habitual
  // (ordenHome ascendente y, si no, fecha descendente). Sale del mismo contenido del CMS: nada inventado.
  eleventyConfig.addFilter("perspectivasRelacionadas", (lista, actual, max) => {
    const tope = max || 3;
    const claves = (c) => String(c || "").split(",").map((x) => normalizarCategoria(x)).filter(Boolean);
    const mias = new Set(claves(actual && actual.categoria));
    const ordenadas = (lista || []).slice().sort((a, b) => {
      const aOrden = typeof a.ordenHome === "number" ? a.ordenHome : null;
      const bOrden = typeof b.ordenHome === "number" ? b.ordenHome : null;
      if (aOrden !== null && bOrden !== null && aOrden !== bOrden) return aOrden - bOrden;
      if (aOrden !== null && bOrden === null) return -1;
      if (aOrden === null && bOrden !== null) return 1;
      return (b.fecha || "").localeCompare(a.fecha || "");
    });
    const otras = ordenadas.filter((p) => p.slug && p.slug !== (actual && actual.slug));
    const comparten = (p) => claves(p.categoria).filter((k) => mias.has(k)).length;
    return otras
      .map((p, i) => ({ p, i, c: comparten(p) }))
      .sort((a, b) => (b.c - a.c) || (a.i - b.i))
      .slice(0, tope)
      .map((x) => x.p);
  });

  // Determina la foto de portada de una galería: la marcada
  // explícitamente con portada:true (la PRIMERA marcada, si hubiera más
  // de una por error — .find() ya es determinista en ese sentido), o
  // la primera de la lista si ninguna está marcada.
  eleventyConfig.addFilter("portadaDe", (galeria) => {
    if (!galeria || galeria.length === 0) return null;
    return galeria.find((foto) => foto.portada) || galeria[0];
  });

  // Milestone 7: alt automático — si Loyra/Yurlio no escriben un texto
  // alternativo, se genera a partir del título y la ubicación pública
  // en vez de dejar el atributo alt vacío o repetir solo el título.
  eleventyConfig.addFilter("altAuto", (alt, titulo, ubicacionPublica) => {
    if (alt) return alt;
    return [titulo, ubicacionPublica].filter(Boolean).join(", ");
  });

  // Milestone 7: reordena la galería para la ficha individual — portada
  // primero (misma regla determinista de portadaDe: la marcada, o si
  // ninguna lo está, la primera), el resto conserva su orden original.
  // Separa "principal" (para la foto grande) de "miniaturas" (el resto)
  // para que la plantilla no tenga que hacer aritmética de índices.
  eleventyConfig.addFilter("galeriaOrdenada", (galeria) => {
    if (!galeria || galeria.length === 0) return { principal: null, miniaturas: [], todas: [] };
    const principal = galeria.find((f) => f.portada) || galeria[0];
    const miniaturas = galeria.filter((f) => f !== principal);
    return { principal, miniaturas, todas: [principal, ...miniaturas] };
  });

  // Zona aproximada del mapa (Mejora 7). Devuelve null si el mapa no debe mostrarse o
  // faltan datos. NUNCA publica la ubicación exacta: el centro se desplaza de forma
  // determinista (según la referencia de la propiedad) y se redondea; la página dibuja un
  // círculo de radio fijo, sin marcador. Ver scripts/ficha-propiedad.js.
  eleventyConfig.addFilter("mapaPublico", (mapa, semilla) => ficha.mapaPublico(mapa, semilla));

  // Mejoras de la ficha (Fase B): filtros de presentación. Lógica en scripts/ficha-propiedad.js.
  eleventyConfig.addFilter("rangoDetalle", (min, max, desde, lang) => ficha.rangoDetalle(min, max, desde, lang));
  eleventyConfig.addFilter("fechaReferenciaTexto", (precio, lang) => ficha.fechaReferenciaTexto(precio, lang));
  eleventyConfig.addFilter("preciosEspecificosTexto", (precio, lang) => ficha.preciosEspecificosTexto(precio, lang));
  eleventyConfig.addFilter("videoDe", (video) => ficha.videoDe(video));
  eleventyConfig.addFilter("planosValidos", (planos) => ficha.planosValidos(planos));
  eleventyConfig.addFilter("iconoDe", (valor, mapa) => ficha.iconoDe(valor, mapa));
  eleventyConfig.addFilter("asesorDe", (lista, slug, lang) => {
    if (!slug) return null;
    return ficha.asesorPublico((lista || []).find((a) => a.slug === slug), lang);
  });

  // Milestone 9: regla definitiva de indexabilidad de una propiedad.
  // Solo "disponible" y sin seo.noIndex forzado. "Reservada" queda
  // deliberadamente FUERA de esta regla (cambio respecto al Milestone 3,
  // que sí la incluía): es un estado transitorio — la propiedad puede
  // volver a "disponible" o pasar a "vendida"/"alquilada" en cualquier
  // momento — indexar temporalmente algo que pronto deja de poder
  // transaccionarse introduce ruido de posicionamiento sin beneficio
  // real. La página sigue siendo generada y accesible (nunca se borra
  // ni se redirige), solo no se ofrece a los buscadores mientras dure
  // ese estado. "Vendida"/"alquilada"/"borrador"/"archivada" tampoco
  // son indexables por la misma regla (no son "disponible").
  eleventyConfig.addFilter("esPropiedadIndexable", (propiedad) => {
    return propiedad.estado === "disponible" && !(propiedad.seo && propiedad.seo.noIndex);
  });

  // Milestone 9 (ajuste de cierre): valor completo de <meta name="robots">
  // por propiedad. No es un simple index/noindex binario — "reservada",
  // "vendida" y "alquilada" siguen siendo páginas públicas válidas con
  // navegación interna útil (CTA, enlaces al catálogo, etc.), así que se
  // les permite "follow" aunque no sean indexables. "Disponible" con
  // seo.noIndex forzado y "borrador"/"archivada" sí bloquean "follow" —
  // son estados sin intención de exposición pública real.
  eleventyConfig.addFilter("robotsMetaDe", (propiedad) => {
    const esIndexable = propiedad.estado === "disponible" && !(propiedad.seo && propiedad.seo.noIndex);
    if (esIndexable) return "index, follow";
    const permiteFollow = ["reservada", "vendida", "alquilada"].includes(propiedad.estado);
    return permiteFollow ? "noindex, follow" : "noindex, nofollow";
  });

  // Milestone 9: propiedades indexables reales, para sitemap.xml.
  eleventyConfig.addFilter("propiedadesIndexables", (lista) => {
    return (lista || []).filter((p) => p.estado === "disponible" && !(p.seo && p.seo.noIndex));
  });

  // Milestone 9: el catálogo (/propiedades/) se vuelve indexable de
  // forma automática en cuanto exista AL MENOS UNA propiedad indexable
  // real — Loyra/Yurlio nunca necesitan alternar esto a mano. Mientras
  // el inventario público sea exclusivamente contenido de prueba (todo
  // con seo.noIndex:true) o no exista ninguna propiedad "disponible"
  // publicable, el catálogo permanece noindex.
  eleventyConfig.addFilter("catalogoEsIndexable", (lista) => {
    return (lista || []).some((p) => p.estado === "disponible" && !(p.seo && p.seo.noIndex));
  });

  // Milestone 9: fecha real de última modificación de un archivo
  // (ruta relativa a la raíz del repo), para <lastmod> del sitemap.
  // Devuelve null si no hay historial de git — la plantilla omite
  // <lastmod> en ese caso en vez de fabricar una fecha.
  eleventyConfig.addFilter("lastmodDeArchivo", (rutaRelativa) => {
    if (!rutaRelativa) return null;
    return fechaModificacionGit(rutaRelativa);
  });

  // Milestone 9: JSON-LD schema.org para la ficha de propiedad —
  // RealEstateListing con una Offer anidada. Se investigó si existe un
  // "rich result" dedicado de Google para listados inmobiliarios: no lo
  // hay (2026); RealEstateListing/RealEstateAgent son tipos válidos de
  // schema.org que buscadores y sistemas de IA sí pueden leer para
  // entender el contenido, pero no producen ninguna presentación
  // especial garantizada en el SERP. Se agrega de todos modos por ser
  // información real, correcta y sin costo de mantenimiento — nunca
  // para perseguir un resultado enriquecido inexistente.
  // "businessFunction" distingue explícitamente venta de alquiler para
  // no representar un alquiler como una venta. La dirección solo usa
  // ubicacionPublica (nunca direccionInterna) y, si hay mapa activo,
  // "geo" usa EXACTAMENTE las mismas coordenadas ya redondeadas/públicas
  // que ve el mapa Leaflet — nunca coordenadas más precisas.
  // Milestone 13: "tituloMostrado"/"descripcionMostrada"/"ubicacionMostrada"
  // son opcionales — cuando se pasan (ficha en inglés), reemplazan a los
  // campos ES del objeto "propiedad" ya con su fallback aplicado por
  // quien llama al filtro. El resto del structured data (precio,
  // referencia, geo) es siempre el mismo dato compartido.
  eleventyConfig.addFilter("jsonLdPropiedad", (propiedad, mapaPublico, urlCanonica, imagenAbsoluta, tituloMostrado, descripcionMostrada, ubicacionMostrada) => {
    const esAlquiler = propiedad.operacion === "alquiler";
    const ld = {
      "@context": "https://schema.org",
      "@type": "RealEstateListing",
      name: tituloMostrado || propiedad.titulo,
      url: urlCanonica,
      // Milestone 13 — Etapa 3: texto plano, sin **/_ literales — el
      // HTML visible de la ficha sigue mostrando negrita/cursiva reales
      // vía "descripcionHtml"; JSON-LD exige texto plano.
      description:
        (propiedad.seo && propiedad.seo.descripcion) ||
        textoPlanoDesdeMarkdown(descripcionMostrada || propiedad.descripcion) ||
        undefined,
      address: {
        "@type": "PostalAddress",
        addressLocality: ubicacionMostrada || propiedad.ubicacionPublica,
        addressCountry: "PA",
      },
    };
    if (imagenAbsoluta) ld.image = imagenAbsoluta;
    if (mapaPublico) {
      ld.geo = {
        "@type": "GeoCoordinates",
        latitude: mapaPublico.lat,
        longitude: mapaPublico.lng,
      };
    }
    if (propiedad.precio && typeof propiedad.precio.monto === "number") {
      ld.offers = {
        "@type": "Offer",
        price: propiedad.precio.monto,
        priceCurrency: propiedad.precio.moneda || "USD",
        businessFunction: esAlquiler
          ? "http://purl.org/goodrelations/v1#LeaseOut"
          : "http://purl.org/goodrelations/v1#Sell",
        availability: "https://schema.org/InStock",
      };
    }
    return ld;
  });

  // Milestone 9: BreadcrumbList JSON-LD acompañando al breadcrumb visual
  // "Propiedades / [Título]" de la ficha. Milestone 13: variante en
  // inglés vía "lang" — apunta a /en/properties/ y usa el título EN
  // (con el mismo fallback ya aplicado por quien llama al filtro).
  eleventyConfig.addFilter("jsonLdBreadcrumb", (propiedad, urlCanonica, lang, tituloMostrado) => {
    const esEn = lang === "en";
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: esEn ? "Properties" : "Propiedades",
          item: esEn ? "https://makomgrp.com/en/properties/" : "https://makomgrp.com/propiedades/",
        },
        { "@type": "ListItem", position: 2, name: tituloMostrado || propiedad.titulo, item: urlCanonica },
      ],
    };
  });

  // Milestone 4: propiedades visibles en el catálogo público —
  // solo "disponible" y "reservada" — ordenadas por fechaPublicacion
  // descendente (fechaCreacion como respaldo si aún no tiene fecha
  // de publicación asignada).
  eleventyConfig.addFilter("propiedadesPublicas", (lista) => {
    const fechaOrden = (p) =>
      (p.metadatos && (p.metadatos.fechaPublicacion || p.metadatos.fechaCreacion)) || "";
    return (lista || [])
      .filter((p) => p.estado === "disponible" || p.estado === "reservada")
      .sort((a, b) => fechaOrden(b).localeCompare(fechaOrden(a)));
  });

  // UX-2: hasta 3 propiedades relacionadas para la ficha individual.
  // Se aplica sobre una lista ya pasada por "propiedadesPublicas" (la
  // plantilla encadena ambos filtros) — nunca recomienda una propiedad
  // vendida/alquilada/archivada/borrador. Regla aprobada: misma
  // operación obligatoria (venta con venta, alquiler con alquiler),
  // excluye siempre la propia propiedad, puntúa por afinidad (mismo
  // tipo +2, misma zona +2, precio dentro de ±20% +1) y desempata por
  // fecha real de modificación en git — "metadatos.fecha*" no está
  // poblado todavía en ninguna propiedad real (ver "lastmodDeArchivo"
  // más abajo, misma fuente que ya usa el sitemap). Los campos que
  // faltan en registros antiguos (tipo, ubicacionInterna.sector,
  // precio.monto) simplemente no suman puntos — nunca rompen el build.
  eleventyConfig.addFilter("propiedadesRelacionadas", (lista, actual) => {
    if (!actual) return [];
    const candidatas = (lista || []).filter(
      (p) => p.slug !== actual.slug && p.operacion === actual.operacion
    );
    const montoActual =
      actual.precio && typeof actual.precio.monto === "number" ? actual.precio.monto : null;
    const zonaActual = actual.ubicacionInterna && actual.ubicacionInterna.sector;

    const puntuar = (p) => {
      let score = 0;
      if (p.tipo && p.tipo === actual.tipo) score += 2;
      const zonaP = p.ubicacionInterna && p.ubicacionInterna.sector;
      if (zonaActual && zonaP && zonaP === zonaActual) score += 2;
      if (montoActual != null && p.precio && typeof p.precio.monto === "number") {
        const diferencia = Math.abs(p.precio.monto - montoActual) / montoActual;
        if (diferencia <= 0.2) score += 1;
      }
      return score;
    };

    return candidatas
      .map((p) => ({
        propiedad: p,
        score: puntuar(p),
        fecha: fechaModificacionGit(p._archivoRelativo) || "",
      }))
      .sort((a, b) => b.score - a.score || b.fecha.localeCompare(a.fecha))
      .slice(0, 3)
      .map((x) => x.propiedad);
  });

  // Texto breve de specs para la tarjeta de catálogo (ej. "3 hab ·
  // 2 baños · 125 m²" / "3 bed · 2 bath · 125 m²" en inglés — Milestone
  // 13), omitiendo cualquier valor no aplicable (null).
  eleventyConfig.addFilter("specsTexto", (d, lang) => {
    if (!d) return "";
    const partes = [];
    const hab = ficha.rangoDetalle(d.habitaciones, d.habitacionesMaximo, d.habitacionesDesde, lang);
    const ban = ficha.rangoDetalle(d.banos, d.banosMaximo, d.banosDesde, lang);
    if (lang === "en") {
      if (hab != null) partes.push(`${hab} bed`);
      if (ban != null) partes.push(`${ban} bath`);
      if (d.estacionamientos != null) partes.push(`${d.estacionamientos} parking`);
      if (d.metrajeInterno != null) partes.push(`${d.metrajeInterno} m²`);
      return partes.join(" · ");
    }
    if (hab != null) partes.push(`${hab} hab`);
    if (ban != null) partes.push(`${ban} baños`);
    if (d.estacionamientos != null) partes.push(`${d.estacionamientos} est.`);
    if (d.metrajeInterno != null) partes.push(`${d.metrajeInterno} m²`);
    return partes.join(" · ");
  });

  // Milestone 4: qué pestañas de filtro tienen al menos una propiedad
  // — para no generar una pestaña "inútil" (ej. "Comercial") mientras
  // ninguna propiedad pública coincida con esa categoría.
  eleventyConfig.addFilter("filtrosDisponibles", (lista) => {
    const l = lista || [];
    return {
      venta: l.some((p) => p.operacion === "venta"),
      alquiler: l.some((p) => p.operacion === "alquiler"),
      comercial: l.some((p) => p.categoriaGeneral === "comercial"),
      residencial: l.some((p) => p.categoriaGeneral === "residencial"),
    };
  });

  // Milestone 7 (ampliado en Milestone 9): genera una única variante
  // optimizada de una imagen original, para los casos en que la imagen
  // NO pasa por el "Image HTML Transform" (que solo post-procesa <img>
  // dentro del HTML que Eleventy ya generó). Dos consumidores comparten
  // esta misma función: el feed /data/propiedades-destacadas.json que
  // lee script.js (WebP 800px, Milestone 7) y la imagen Open Graph de
  // cada ficha (JPEG 1200px, Milestone 9 — og:image no es un <img>, es
  // el valor de un <meta content="...">, así que el transform tampoco
  // lo alcanzaría aunque estuviera en una página generada).
  async function anchoDeImagen(rutaPublica) {
    if (!rutaPublica) return null;
    const ruta = path.join(__dirname, rutaPublica.replace(/^\//, ""));
    if (!fs.existsSync(ruta)) return null;
    try {
      const meta = await require("sharp")(ruta).metadata();
      return meta.width || null;
    } catch {
      return null;
    }
  }

  // Imagen social (Open Graph / WhatsApp): 1200 × 630 px (relación 1,91:1). Reglas:
  //  - fuente ≥ 1200 × 630: recorte centrado a 1200 × 630;
  //  - fuente más pequeña (≥ 600 px de ancho): se recorta a 1,91:1 al TAMAÑO NATIVO, sin ampliar;
  //  - fuente < 600 px o sin fuente: null (la plantilla usa la imagen corporativa).
  // Nunca se amplía una imagen pequeña. Si "sharp" no está disponible, se vuelve al comportamiento
  // anterior (variante JPEG de 1200 px de ancho).
  async function generarImagenSocial(rutaPublica) {
    if (!rutaPublica) return null;
    const rutaOriginal = path.join(__dirname, rutaPublica.replace(/^\//, ""));
    if (!fs.existsSync(rutaOriginal)) return null;
    let sharp = null;
    try {
      sharp = require("sharp");
    } catch {
      sharp = null;
    }
    if (!sharp) {
      const v = await generarVarianteOptimizada(rutaPublica, { formatos: ["jpeg"], anchos: [1200] });
      return v ? { archivo: v.archivo, ancho: v.ancho, alto: v.alto } : null;
    }
    const meta = await sharp(rutaOriginal).metadata();
    if (!meta.width || !meta.height || meta.width < 600) return null;
    let ancho = 1200;
    let alto = 630;
    if (meta.width < 1200 || meta.height < 630) {
      ancho = meta.width;
      alto = Math.round(meta.width / (1200 / 630));
      if (alto > meta.height) {
        alto = meta.height;
        ancho = Math.round(meta.height * (1200 / 630));
      }
    }
    const huella = crypto
      .createHash("sha1")
      .update(fs.readFileSync(rutaOriginal))
      .update(`og-${ancho}x${alto}`)
      .digest("hex")
      .slice(0, 10);
    const nombre = `og-${path.basename(rutaOriginal).replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 40)}-${huella}.jpg`;
    const dirSalida = path.join(__dirname, "_site", "assets", "propiedades", "_optimizadas");
    const destino = path.join(dirSalida, nombre);
    if (!fs.existsSync(destino)) {
      fs.mkdirSync(dirSalida, { recursive: true });
      await sharp(rutaOriginal)
        .resize({ width: ancho, height: alto, fit: "cover", position: "centre" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(destino);
    }
    return { archivo: `/assets/propiedades/_optimizadas/${nombre}`, ancho, alto };
  }

  async function generarVarianteOptimizada(rutaPublica, { formatos, anchos }) {
    if (!rutaPublica) return null;
    const rutaOriginal = path.join(__dirname, rutaPublica.replace(/^\//, ""));
    if (!fs.existsSync(rutaOriginal)) return null;
    const stats = await Image(rutaOriginal, {
      formats: formatos,
      widths: anchos,
      outputDir: "_site/assets/propiedades/_optimizadas/",
      urlPath: "/assets/propiedades/_optimizadas/",
    });
    const variante = stats[formatos[0]][0];
    return { archivo: variante.url, ancho: variante.width, alto: variante.height };
  }

  // Listado del administrador (Decap): datos mínimos para que el panel muestre en cada tarjeta del listado la portada y el estado (admin/listado-propiedades.js).
  // Se publica en /admin/listado-propiedades.json (mismo origen y despliegue que el panel; sin servicios externos).
  // MINIMIZACIÓN de lo expuesto (revisión de privacidad):
  //   · Ninguna fila lleva título, nombre de archivo, referencia, operación, tipo, dirección, precios, descripciones, contacto ni coordenadas. El sobretítulo de la tarjeta
  //     sale del texto que Decap ya dibuja con los datos del panel autenticado, no de este archivo.
  //   · Cada fila es una CLAVE derivada del nombre de archivo (hash) y el estado. Solo las propiedades PÚBLICAS (las mismas del catálogo del sitio: «disponible» y
  //     «reservada», ver «propiedadesPublicas») llevan además su portada (con una miniatura de 480 px); esa foto ya es pública en el sitio.
  //   · Las demás (borrador, alquilada, vendida, archivada) solo llevan estado y clave: sin portada ni miniatura (no se genera ninguna miniatura de propiedades no públicas).
  // La clave es un hash NO criptográfico (no oculta nada frente a quien ya conozca el nombre exacto del archivo, que además está en el repositorio público): evita que el
  // archivo sirva para DESCUBRIR propiedades no públicas. Mismo algoritmo en admin/listado-propiedades.js (las pruebas comprueban que coinciden).
  const ESTADOS_PUBLICOS = ["disponible", "reservada"];
  eleventyConfig.addFilter("listadoAdminPropiedades", async (lista) => {
    const filas = await Promise.all(
      (lista || []).map(async (p) => {
        const fila = { k: claveListado(p.slugArchivo), estado: p.estado || null };
        if (!ESTADOS_PUBLICOS.includes(p.estado)) return fila;
        const galeria = (p.fotografias && p.fotografias.galeria) || [];
        const portada = galeria.find((f) => f.portada) || galeria[0] || null;
        const miniatura = portada ? await generarVarianteOptimizada(portada.archivo, { formatos: ["webp"], anchos: [480] }) : null;
        fila.portada = portada
          ? { original: portada.archivo, miniatura: miniatura ? miniatura.archivo : null, ancho: miniatura ? miniatura.ancho : null, alto: miniatura ? miniatura.alto : null }
          : null;
        return fila;
      })
    );
    filas.sort((a, b) => a.k.localeCompare(b.k));
    return { version: 2, total: filas.length, propiedades: filas };
  });

  // Milestone 5: selecciona hasta 3 propiedades destacadas para el
  // Home (disponible/reservada + mostrarEnHome=true), ordenadas por
  // ordenHome ascendente (las que no lo tienen quedan al final,
  // ordenadas entre sí por fechaPublicacion descendente — fechaCreacion
  // como respaldo). Devuelve únicamente los campos públicos que
  // consume la tarjeta del Home — nunca datos internos/administrativos.
  // Es async (Milestone 7) porque genera la portada optimizada antes
  // de escribir el feed.
  eleventyConfig.addFilter("propiedadesDestacadas", async (lista) => {
    const fechaOrden = (p) =>
      (p.metadatos && (p.metadatos.fechaPublicacion || p.metadatos.fechaCreacion)) || "";
    const destacadas = (lista || []).filter(
      (p) => (p.estado === "disponible" || p.estado === "reservada") && p.mostrarEnHome === true
    );
    destacadas.sort((a, b) => {
      const aOrden = typeof a.ordenHome === "number" ? a.ordenHome : null;
      const bOrden = typeof b.ordenHome === "number" ? b.ordenHome : null;
      if (aOrden !== null && bOrden !== null && aOrden !== bOrden) return aOrden - bOrden;
      if (aOrden !== null && bOrden === null) return -1;
      if (aOrden === null && bOrden !== null) return 1;
      return fechaOrden(b).localeCompare(fechaOrden(a));
    });
    return Promise.all(
      destacadas.slice(0, 3).map(async (p) => {
        const galeria = (p.fotografias && p.fotografias.galeria) || [];
        const portadaOriginal = galeria.find((f) => f.portada) || galeria[0] || null;
        const d = p.detallesCuantitativos || {};
        const alt = portadaOriginal
          ? portadaOriginal.alt || [p.titulo, p.ubicacionPublica].filter(Boolean).join(", ")
          : null;
        const altEn = portadaOriginal
          ? portadaOriginal.alt || [p.tituloEn || p.titulo, p.ubicacionPublicaEn || p.ubicacionPublica].filter(Boolean).join(", ")
          : null;
        const portadaOptimizada = await generarVarianteOptimizada(portadaOriginal && portadaOriginal.archivo, {
          formatos: ["webp"],
          anchos: [800],
        });
        return {
          referenciaMakom: p.referenciaMakom,
          slug: p.slug,
          titulo: p.titulo,
          // Milestone 13: campos EN con fallback ya resuelto en el build
          // — el Home en inglés (script.js) nunca necesita adivinar ni
          // mostrar un mensaje de "traducción pendiente".
          tituloEn: p.tituloEn || p.titulo,
          estado: p.estado,
          operacion: p.operacion,
          categoriaGeneral: p.categoriaGeneral,
          ubicacionPublica: p.ubicacionPublica,
          ubicacionPublicaEn: p.ubicacionPublicaEn || p.ubicacionPublica,
          precio: p.precio,
          detalles: {
            habitaciones: d.habitaciones != null ? d.habitaciones : null,
            banos: d.banos != null ? d.banos : null,
            estacionamientos: d.estacionamientos != null ? d.estacionamientos : null,
            metrajeInterno: d.metrajeInterno != null ? d.metrajeInterno : null,
          },
          portada: portadaOptimizada ? { archivo: portadaOptimizada.archivo, alt, altEn } : null,
        };
      })
    );
  });

  // Feed /data/catalogo-crm.json para el módulo «Catálogo inmobiliario» de MAKOM CRM. Lista explícita de campos públicos, textos copiados tal cual se publican y
  // validación final: ver scripts/lib/catalogo-crm.js (aquí solo se generan las miniaturas de 480 px, que son las mismas del listado del administrador).
  // Si la validación falla el feed sale vacío con «valido: false» (el CRM lo rechaza y conserva su último catálogo válido) y el build NO se detiene.
  eleventyConfig.addFilter("catalogoCrm", async (lista) => {
    const { construirFeed, ESTADOS_CON_PORTADA } = require("./scripts/lib/catalogo-crm.js");
    const portadas = new Map();
    await Promise.all(
      (lista || [])
        .filter((p) => ESTADOS_CON_PORTADA.includes(p.estado))
        .map(async (p) => {
          const galeria = (p.fotografias && p.fotografias.galeria) || [];
          const portada = galeria.find((f) => f.portada) || galeria[0] || null;
          const mini = portada ? await generarVarianteOptimizada(portada.archivo, { formatos: ["webp"], anchos: [480] }) : null;
          if (mini) portadas.set(p.slugArchivo, mini);
        })
    );
    const { feed, avisos } = construirFeed(lista, { portadas });
    avisos.forEach((a) => console.warn("[catalogo-crm] " + a));
    return feed;
  });

  // Feed /data/catalogo-crm-v2.json (VERSIÓN 2 del insumo de MAKOM CRM; el V1 NO cambia: el consumidor actual lo valida con lista blanca estricta). Ver scripts/lib/catalogo-crm-v2.js.
  // Fotografías: se reutilizan EXACTAMENTE las variantes que el build ya genera para la propia ficha (portada 800/1200 px; fotos de galería 600/1200 px; formato WebP). Mismas
  // opciones de eleventy-img ⇒ mismos archivos «_optimizadas/<hash>-<ancho>.webp»: NO se crean imágenes nuevas ni se copia nada. Si una variante no existe (original más pequeño) simplemente no se lista.
  eleventyConfig.addFilter("catalogoCrmV2", async (lista) => {
    const { construirFeedV2, seleccionDeFotos } = require("./scripts/lib/catalogo-crm-v2.js");
    const { ESTADOS_CON_PORTADA } = require("./scripts/lib/catalogo-crm.js");
    const config = require("./_data/propiedadesConfig.json");
    const portadas = new Map();
    const variantes = new Map();
    const variantesWebp = async (rutaPublica, anchos) => {
      const rutaOriginal = path.join(__dirname, String(rutaPublica || "").replace(/^\//, ""));
      if (!rutaPublica || !fs.existsSync(rutaOriginal)) return [];
      const stats = await Image(rutaOriginal, { formats: ["webp"], widths: anchos, outputDir: "_site/assets/propiedades/_optimizadas/", urlPath: "/assets/propiedades/_optimizadas/" });
      return (stats.webp || []).map((v) => ({ ancho: v.width, alto: v.height, archivo: v.url, formato: "webp" }));
    };
    await Promise.all(
      (lista || [])
        .filter((p) => ESTADOS_CON_PORTADA.includes(p.estado))
        .map(async (p) => {
          const galeria = (p.fotografias && p.fotografias.galeria) || [];
          const portada = galeria.find((f) => f.portada) || galeria[0] || null;
          const mini = portada ? await generarVarianteOptimizada(portada.archivo, { formatos: ["webp"], anchos: [480] }) : null;
          if (mini) portadas.set(p.slugArchivo, mini);
          const sel = seleccionDeFotos(p);
          if (sel.principal) variantes.set(sel.principal.archivo, await variantesWebp(sel.principal.archivo, [800, 1200]));
          for (const f of sel.extras) variantes.set(f.archivo, await variantesWebp(f.archivo, [600, 1200]));
        })
    );
    const { feed, avisos } = construirFeedV2(lista, { portadas, variantes, config });
    avisos.forEach((a) => console.warn("[catalogo-crm-v2] " + a));
    return feed;
  });

  // Milestone 14 — Etapa 3: hasta 3 proyectos destacados para el Home
  // (mostrarEnHome=true), ordenados por ordenHome ascendente (sin
  // ordenHome, al final, en el orden en que ya vienen — sin fecha que
  // usar de respaldo, a diferencia de propiedades/perspectivas). Mismo
  // criterio de campos públicos únicamente que "propiedadesDestacadas".
  eleventyConfig.addFilter("proyectosDestacados", async (lista) => {
    const destacados = (lista || []).filter((p) => p.mostrarEnHome === true);
    destacados.sort((a, b) => {
      const aOrden = typeof a.ordenHome === "number" ? a.ordenHome : null;
      const bOrden = typeof b.ordenHome === "number" ? b.ordenHome : null;
      if (aOrden !== null && bOrden !== null && aOrden !== bOrden) return aOrden - bOrden;
      if (aOrden !== null && bOrden === null) return -1;
      if (aOrden === null && bOrden !== null) return 1;
      return 0;
    });
    return Promise.all(
      destacados.slice(0, 3).map(async (p) => {
        const imagenOptimizada = await generarVarianteOptimizada(p.imagenPrincipal, { formatos: ["webp"], anchos: [800] });
        return {
          slug: p.slug,
          titulo: p.titulo,
          tituloEn: p.tituloEn || p.titulo,
          estado: p.estado,
          ubicacion: p.ubicacion,
          ubicacionEn: p.ubicacionEn || p.ubicacion,
          extracto: p.extracto,
          extractoEn: p.extractoEn || p.extracto,
          ctaTexto: p.ctaTexto,
          ctaTextoEn: p.ctaTextoEn || p.ctaTexto,
          ctaUrl: p.ctaUrl,
          imagen: imagenOptimizada ? imagenOptimizada.archivo : null,
        };
      })
    );
  });

  // Milestone 14 — Etapa 3: hasta 4 perspectivas destacadas (antes 2; ampliado
  // con la composición editorial Signature Liquid Glass) para el
  // Home. Orden: ordenHome ascendente si existe; si no, fecha
  // descendente (la más reciente primero) — igual criterio pedido
  // para el listado completo.
  // Extractos de Perspectivas sin marcas Markdown literales (protección para futuras publicaciones).
  eleventyConfig.addFilter("extractoPlano", (texto) => textoPlanoDesdeMarkdown(texto, { soloEnfasis: true }));
  eleventyConfig.addFilter("categoriaPerspectiva", categoriaPerspectivaPresentada);

  eleventyConfig.addFilter("perspectivasDestacadas", (lista, mapaCategorias) => {
    const destacadas = (lista || []).filter((p) => p.mostrarEnHome === true);
    destacadas.sort((a, b) => {
      const aOrden = typeof a.ordenHome === "number" ? a.ordenHome : null;
      const bOrden = typeof b.ordenHome === "number" ? b.ordenHome : null;
      if (aOrden !== null && bOrden !== null && aOrden !== bOrden) return aOrden - bOrden;
      if (aOrden !== null && bOrden === null) return -1;
      if (aOrden === null && bOrden !== null) return 1;
      return (b.fecha || "").localeCompare(a.fecha || "");
    });
    return destacadas.slice(0, 4).map((p) => ({
      slug: p.slug,
      titulo: p.titulo,
      tituloEn: p.tituloEn || p.titulo,
      categoria: p.categoria,
      categoriaEn: categoriaPerspectivaPresentada(p.categoria, "en", mapaCategorias),
      extracto: textoPlanoDesdeMarkdown(p.extracto, { soloEnfasis: true }),
      extractoEn: textoPlanoDesdeMarkdown(p.extractoEn || p.extracto, { soloEnfasis: true }),
    }));
  });

  // Milestone 14 — Etapa 4: mismo criterio de indexabilidad ya usado
  // para propiedades — indexable salvo que seo.noIndex esté forzado.
  // Proyectos y Perspectivas no tienen un estado tipo "borrador" que
  // los oculte del todo (ver admin/config.yml): toda entrada creada es
  // pública, "seo.noIndex" es la única forma de excluir una de
  // buscadores sin dejar de publicarla.
  eleventyConfig.addFilter("esIndexable", (item) => {
    return !(item.seo && item.seo.noIndex);
  });

  // Milestone 14 — Etapa 5: para el sitemap. Mismo criterio que
  // "catalogoEsIndexable"/"propiedadesIndexables": las listas completas
  // filtradas por indexabilidad, y un booleano para decidir si la
  // página de listado en sí entra al sitemap (al menos una entrada
  // indexable).
  eleventyConfig.addFilter("proyectosIndexables", (lista) => {
    return (lista || []).filter((p) => !(p.seo && p.seo.noIndex));
  });
  eleventyConfig.addFilter("proyectosEsIndexable", (lista) => {
    return (lista || []).some((p) => !(p.seo && p.seo.noIndex));
  });
  eleventyConfig.addFilter("perspectivasIndexables", (lista) => {
    return (lista || []).filter((p) => !(p.seo && p.seo.noIndex));
  });
  eleventyConfig.addFilter("perspectivasEsIndexable", (lista) => {
    return (lista || []).some((p) => !(p.seo && p.seo.noIndex));
  });

  // Milestone 14: listado completo de perspectivas, ordenado igual que
  // el criterio de destacadas (ordenHome asc si existe, si no fecha
  // desc) — pero SIN el tope de 2 (eso es solo para el teaser del Home).
  eleventyConfig.addFilter("perspectivasOrdenadas", (lista) => {
    const l = (lista || []).slice();
    l.sort((a, b) => {
      const aOrden = typeof a.ordenHome === "number" ? a.ordenHome : null;
      const bOrden = typeof b.ordenHome === "number" ? b.ordenHome : null;
      if (aOrden !== null && bOrden !== null && aOrden !== bOrden) return aOrden - bOrden;
      if (aOrden !== null && bOrden === null) return -1;
      if (aOrden === null && bOrden !== null) return 1;
      return (b.fecha || "").localeCompare(a.fecha || "");
    });
    return l;
  });

  // Milestone 14: JSON-LD schema.org "Article" para la ficha de
  // Perspectiva — tipo estándar reconocido para contenido editorial
  // (a diferencia de Proyectos, que no tiene un tipo schema.org
  // específico razonable, así que no se fuerza uno ahí).
  eleventyConfig.addFilter("jsonLdArticulo", (perspectiva, urlCanonica, imagenAbsoluta, lang, tituloMostrado, extractoMostrado) => {
    return {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: tituloMostrado || perspectiva.titulo,
      description: textoPlanoDesdeMarkdown(extractoMostrado || perspectiva.extracto) || undefined,
      url: urlCanonica,
      image: imagenAbsoluta || undefined,
      datePublished: perspectiva.fecha || undefined,
      author: { "@type": "Organization", name: perspectiva.autor || "MAKOM CAPITAL GROUP" },
      publisher: {
        "@type": "Organization",
        name: "MAKOM CAPITAL GROUP",
        logo: { "@type": "ImageObject", url: "https://makomgrp.com/assets/logos/makom-capital-group-logo-positivo.svg" },
      },
      inLanguage: lang === "en" ? "en" : "es",
    };
  });

  // Milestone 14: formatea "YYYY-MM-DD" (tal cual lo guarda el widget
  // "datetime" del CMS) a fecha legible, ES o EN — sin depender de
  // Intl/locale del sistema del runner (evita inconsistencias entre
  // entornos), con una tabla de meses fija.
  const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MESES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  eleventyConfig.addFilter("fechaFormato", (fecha, lang) => {
    if (!fecha) return "";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha));
    if (!m) return fecha;
    const [, anio, mes, dia] = m;
    const diaNum = parseInt(dia, 10);
    const mesIdx = parseInt(mes, 10) - 1;
    if (lang === "en") return `${MESES_EN[mesIdx]} ${diaNum}, ${anio}`;
    return `${diaNum} de ${MESES_ES[mesIdx]} de ${anio}`;
  });

  return {
    // Sin formatos de plantilla activos todavía: no hay .njk/.md en el
    // proyecto en este milestone, por lo que ningún .html existente es
    // interpretado como plantilla (Nunjucks, Liquid, etc.) — todo pasa
    // por passthrough copy, verbatim.
    templateFormats: ["njk"],
    dir: {
      input: ".",
      output: "_site",
      includes: "_includes",
    },
  };
};

// Solo para las pruebas (scripts/verificar-ficha.js): la validación de datos de fichas.
module.exports.validarFichas = validarFichas;
module.exports.claveListado = claveListado;
