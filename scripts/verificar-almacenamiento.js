"use strict";
/*
 * Pruebas del almacenamiento del sitio: (1) la protección de tamaño de _site/ (scripts/verificar-tamano-sitio.js) y (2) la publicación selectiva de los
 * originales de fotografías (scripts/almacenamiento-sitio.js). Todo en carpetas temporales: no toca el repositorio ni _site/.
 *   node scripts/verificar-almacenamiento.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const sharp = require("sharp");
const tam = require("./verificar-tamano-sitio");
const alm = require("./almacenamiento-sitio");

let total = 0, fallos = 0;
const ok = (nombre, cond, detalle) => {
  total++;
  if (!cond) { fallos++; console.log("  FALLO | " + nombre + (detalle !== undefined ? "  →  " + (typeof detalle === "string" ? detalle : JSON.stringify(detalle)) : "")); }
};
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "makom-almacenamiento-"));
const MB = tam.MB;
const huella = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const arbol = (d) => { const o = []; const r = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); if (e.isDirectory()) r(p); else o.push(path.relative(d, p) + ":" + fs.statSync(p).size + ":" + fs.statSync(p).mtimeMs); } }; r(d); return o.sort().join("|"); };

(async () => {
  /* ---------------- 1. Umbrales (en bytes, decimales) ---------------- */
  const n = (b) => tam.evaluar(b).nivel;
  ok("umbrales: 0 bytes y justo debajo de 750 MB son «normal»", n(0) === "normal" && n(750 * MB - 1) === "normal");
  ok("umbrales: desde 750 MB exactos es «aviso» (hasta 899.999.999)", n(750 * MB) === "aviso" && n(900 * MB - 1) === "aviso");
  ok("umbrales: desde 900 MB exactos es «crítico» (hasta 999.999.999)", n(900 * MB) === "critico" && n(1000 * MB - 1) === "critico");
  ok("umbrales: desde 1.000 MB exactos es «bloqueo»", n(1000 * MB) === "bloqueo" && n(1500 * MB) === "bloqueo");
  ok("unidades decimales coherentes: 1 MB = 1.000.000 bytes y el límite es 1.000.000.000", tam.MB === 1000000 && tam.LIMITE_BYTES === 1000000000 && tam.UMBRAL_AVISO === 750000000 && tam.UMBRAL_CRITICO === 900000000);
  const r1 = tam.evaluar(169415074);
  ok("porcentaje y margen: 169.415.074 bytes → 16,9 % y margen de 830.584.926 bytes", Math.abs(r1.porcentaje - 16.9415074) < 1e-9 && r1.margen === 830584926, r1);
  ok("formato: números con punto de miles y coma decimal, siempre en MB decimales", tam.entero(967268843) === "967.268.843" && tam.mb(169415074) === "169,4 MB" && tam.mb(1000 * MB, 0) === "1.000 MB", [tam.entero(967268843), tam.mb(169415074), tam.mb(1000 * MB, 0)]);
  const textoNormal = tam.informe(tam.evaluar(169415074), { archivos: 2016, masGrandes: [], porCarpeta: [] }).join(" ");
  ok("el informe indica tamaño total, porcentaje utilizado y margen disponible", /169\.415\.074 bytes/.test(textoNormal) && /16,9 %/.test(textoNormal) && /margen disponible: 830,6 MB/.test(textoNormal), textoNormal);
  const textoBloqueo = tam.informe(tam.evaluar(1010 * MB), { archivos: 1, masGrandes: [{ ruta: "assets/x.mp4", t: 5 * MB }], porCarpeta: [["assets/propiedades/uploads", 900 * MB]] }).join(" ");
  ok("el mensaje de bloqueo explica el motivo, que no se borra nada y qué hacer", /DESPLIEGUE BLOQUEADO/.test(textoBloqueo) && /NO elimina ni modifica/.test(textoBloqueo) && /EXCEDE el límite por 10,0 MB/.test(textoBloqueo) && /Qué hacer/.test(textoBloqueo) && /assets\/x\.mp4/.test(textoBloqueo), textoBloqueo);

  /* ---------------- 2. Sobre carpetas reales (archivos dispersos: sin ocupar disco) ---------------- */
  const sitio = path.join(raiz, "sitio");
  fs.mkdirSync(path.join(sitio, "assets"), { recursive: true });
  fs.writeFileSync(path.join(sitio, "index.html"), "<html></html>");
  const grande = path.join(sitio, "assets", "video.mp4");
  fs.writeFileSync(grande, "");
  const correr = (...a) => spawnSync(process.execPath, [path.join(__dirname, "verificar-tamano-sitio.js"), ...a], { encoding: "utf8", env: Object.assign({}, process.env, { GITHUB_ACTIONS: "", GITHUB_STEP_SUMMARY: "" }) });
  const casos = [[700, "normal", 0, /\[tamaño-sitio\]: Tamaño/], [760, "aviso", 0, /ADVERTENCIA: Tamaño|ADVERTENCIA: .*750 MB/], [910, "crítico", 0, /CRÍTICO/], [1000, "bloqueo", 1, /BLOQUEO/]];
  for (const [mbs, etiqueta, codigo, re] of casos) {
    fs.truncateSync(grande, 0);
    fs.truncateSync(grande, mbs * MB - 13); // + 13 bytes de index.html = mbs MB exactos
    const antes = arbol(sitio);
    const r = correr("--dir", sitio);
    ok(`carpeta de ${mbs} MB: nivel «${etiqueta}», código de salida ${codigo} y mensaje visible`, r.status === codigo && re.test(r.stdout) && new RegExp(`${tam.entero(mbs * MB)} bytes`).test(r.stdout), { status: r.status, out: r.stdout.slice(0, 240) });
    ok(`carpeta de ${mbs} MB: la comprobación no modifica ni elimina ningún archivo`, arbol(sitio) === antes);
  }
  const rCi = spawnSync(process.execPath, [path.join(__dirname, "verificar-tamano-sitio.js"), "--bytes", String(1000 * MB)], { encoding: "utf8", env: Object.assign({}, process.env, { GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: path.join(raiz, "resumen.md") }) });
  ok("en GitHub Actions: el bloqueo emite una anotación de error y escribe el resumen del paso", /::error title=/.test(rCi.stdout) && rCi.status === 1 && /\| Estado \| bloqueo \|/.test(fs.readFileSync(path.join(raiz, "resumen.md"), "utf8")), rCi.stdout.slice(0, 200));
  const rAv = spawnSync(process.execPath, [path.join(__dirname, "verificar-tamano-sitio.js"), "--bytes", String(800 * MB)], { encoding: "utf8", env: Object.assign({}, process.env, { GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: "" }) });
  ok("en GitHub Actions: la advertencia emite una anotación «warning» y NO falla", /::warning title=/.test(rAv.stdout) && rAv.status === 0);
  ok("una carpeta inexistente falla con un mensaje claro (no se da por buena)", correr("--dir", path.join(raiz, "no-existe")).status === 1);

  /* ---------------- 3. Publicación selectiva de originales ---------------- */
  const repo = path.join(raiz, "repo");
  const up = path.join(repo, "assets", "propiedades", "uploads");
  fs.mkdirSync(up, { recursive: true });
  fs.mkdirSync(path.join(repo, "admin"), { recursive: true });
  fs.mkdirSync(path.join(repo, "content", "propiedades"), { recursive: true });
  const foto = (nombre, w, h, formato) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 120, g: 80, b: 60 } } })[formato || "jpeg"]().toFile(path.join(up, nombre));
  await foto("usada.jpg", 2400, 1600);
  await foto("sin-uso.jpg", 1800, 1200);
  await foto("captura de pantalla 1. m..png", 900, 600, "png");
  await foto("pequena.jpg", 300, 200);
  await foto("vertical-giro.jpg", 800, 1200);
  fs.writeFileSync(path.join(up, "video.mp4"), Buffer.alloc(2048, 7));
  fs.writeFileSync(path.join(up, "rota.jpg"), "esto no es una imagen");
  fs.writeFileSync(path.join(up, "borrador.jpg"), "x");
  fs.writeFileSync(path.join(repo, "admin", "config.yml"), [
    "collections:",
    "  - name: propiedades",
    "    fields:",
    '      - { name: seo, widget: object, fields: [ { name: imagenSocial, widget: image } ] }',
    '      - { name: planos, widget: list, fields: [ { name: archivo, widget: image }, { name: etiqueta, widget: string } ] }',
    '      - { name: fotografias, widget: object, fields: [ { name: galeria, widget: galeria-fotos } ] }',
    '      - { name: videoRecorrido, widget: object, fields: [ { name: archivo, widget: file } ] }'
  ].join("\n"));
  fs.writeFileSync(path.join(repo, "content", "propiedades", "casa.json"), JSON.stringify({
    seo: { imagenSocial: "/assets/propiedades/uploads/captura de pantalla 1. m..png" },
    planos: [{ archivo: "/assets/propiedades/uploads/pequena.jpg", etiqueta: "A" }],
    fotografias: { galeria: [{ archivo: "/assets/propiedades/uploads/sin-uso.jpg" }, { archivo: "/assets/propiedades/uploads/borrador.jpg" }] },
    videoRecorrido: { archivo: "/assets/propiedades/uploads/video.mp4" }
  }));
  const rutas = alm.rutasNativas(repo);
  ok("campos nativos: se derivan de admin/config.yml (imagen social, planos[].archivo, video) y NO incluyen la galería ni el «archivo» de sus filas", ["seo.imagenSocial", "planos[].archivo", "videoRecorrido.archivo"].every((r) => rutas.includes(r)) && !rutas.some((r) => /galeria/.test(r)), rutas);
  const deContenido = alm.referenciasDeContenido(repo, rutas);
  ok("campos nativos del contenido: se detectan los originales de imagen social, planos y video; la galería (miniaturas) no cuenta", deContenido.has("captura de pantalla 1. m..png") && deContenido.has("pequena.jpg") && deContenido.has("video.mp4") && !deContenido.has("sin-uso.jpg") && !deContenido.has("borrador.jpg"), [...deContenido]);

  const salida = path.join(raiz, "salida");
  fs.mkdirSync(path.join(salida, "propiedades", "casa"), { recursive: true });
  fs.mkdirSync(path.join(salida, "admin"), { recursive: true });
  fs.mkdirSync(path.join(salida, "assets", "propiedades", "_optimizadas"), { recursive: true });
  fs.writeFileSync(path.join(salida, "propiedades", "casa", "index.html"), '<img src="/assets/propiedades/uploads/usada.jpg"><meta property="og:image" content="https://makomgrp.com/assets/propiedades/uploads/captura%20de%20pantalla%201.%20m..png"><img srcset="/assets/propiedades/uploads/pequena.jpg 300w">');
  fs.writeFileSync(path.join(salida, "admin", "listado.json"), '{"original":"/assets/propiedades/uploads/borrador.jpg"}'); // el panel no cuenta
  fs.writeFileSync(path.join(salida, "assets", "propiedades", "_optimizadas", "x.html"), "/assets/propiedades/uploads/sin-uso.jpg"); // derivadas: no cuentan
  const refs = alm.referenciasEnSalida(salida);
  ok("referencias del sitio generado: se detectan rutas normales, codificadas (%20) y en srcset; se ignoran /admin/ y las derivadas", refs.has("usada.jpg") && refs.has("captura de pantalla 1. m..png") && refs.has("pequena.jpg") && !refs.has("borrador.jpg") && !refs.has("sin-uso.jpg"), [...refs]);

  const antesOriginales = fs.readdirSync(up).sort().map((f) => f + ":" + huella(path.join(up, f))).join("|");
  const pub = alm.publicarOriginales(repo, salida);
  const publicados = fs.readdirSync(path.join(salida, "assets", "propiedades", "uploads")).sort();
  ok("se publican SOLO los originales referenciados (sitio o campos nativos), incluido uno cuyo nombre contiene «..»", JSON.stringify(publicados) === JSON.stringify(["captura de pantalla 1. m..png", "pequena.jpg", "usada.jpg", "video.mp4"]) && pub.faltan.length === 0, { publicados, faltan: pub.faltan });
  ok("las fotos sin referencia (galerías, borradores) NO se copian al sitio", !publicados.includes("sin-uso.jpg") && !publicados.includes("borrador.jpg") && !publicados.includes("rota.jpg"));
  fs.writeFileSync(path.join(repo, "content", "propiedades", "traversal.json"), JSON.stringify({ seo: { imagenSocial: "/assets/propiedades/uploads/../../../admin/config.yml" } }));
  const pub2 = alm.publicarOriginales(repo, salida);
  ok("una referencia con «../» no puede copiar archivos de fuera de uploads/ (se informa como no encontrada)", pub2.faltan.some((x) => /config\.yml/.test(x)) && !fs.existsSync(path.join(salida, "assets", "config.yml")) && !fs.existsSync(path.join(salida, "admin", "config.yml")), pub2.faltan);
  const min = await alm.generarMiniaturas(repo, salida);
  const dm = path.join(salida, "assets", "propiedades", "_miniaturas");
  const anchos = {};
  for (const f of fs.readdirSync(dm)) anchos[f] = (await sharp(path.join(dm, f)).metadata());
  ok("miniaturas: una WebP por imagen (jpg y png), nunca mayor de 640 px de ancho y sin ampliar las pequeñas", anchos["usada.jpg.webp"].width === 640 && anchos["sin-uso.jpg.webp"].width === 640 && anchos["pequena.jpg.webp"].width === 300 && anchos["captura de pantalla 1. m..png.webp"].width === 640, Object.fromEntries(Object.entries(anchos).map(([k, v]) => [k, v.width])));
  ok("miniaturas: respetan la orientación (vertical sigue siendo vertical) y los videos no generan miniatura", anchos["vertical-giro.jpg.webp"].height > anchos["vertical-giro.jpg.webp"].width && !fs.existsSync(path.join(dm, "video.mp4.webp")));
  ok("miniaturas: un archivo dañado se informa pero no detiene el proceso ni las demás miniaturas", min.fallidas.length === 2 && min.fallidas.some((x) => /^rota\.jpg/.test(x)) && min.generadas === 5, min); // «rota.jpg» y «borrador.jpg» no son imágenes válidas en este escenario
  const despuesOriginales = fs.readdirSync(up).sort().map((f) => f + ":" + huella(path.join(up, f))).join("|");
  ok("los originales del repositorio quedan INTACTOS (mismo contenido byte a byte) tras publicar y generar miniaturas", antesOriginales === despuesOriginales);

  /* ---------------- 4. Passthrough de assets sin uploads ---------------- */
  const raizAssets = path.join(raiz, "raiz-assets");
  for (const d of ["assets/email", "assets/hero", "assets/propiedades/ph-nuevo", "assets/propiedades/uploads", "assets/futura-carpeta"]) fs.mkdirSync(path.join(raizAssets, d), { recursive: true });
  fs.writeFileSync(path.join(raizAssets, "assets", "suelto.txt"), "x");
  const registrados = [];
  alm.copiarAssetsSinUploads({ addPassthroughCopy: (r) => registrados.push(r) }, raizAssets);
  ok("passthrough: se copia todo assets/ MENOS uploads/ (incluidas carpetas y archivos futuros)", ["assets/email", "assets/hero", "assets/propiedades/ph-nuevo", "assets/futura-carpeta", "assets/suelto.txt"].every((r) => registrados.includes(r)) && !registrados.some((r) => r === "assets" || r === "assets/propiedades" || r.includes("uploads")), registrados);

  fs.rmSync(raiz, { recursive: true, force: true });
  console.log(`\nTotal: ${total} comprobaciones, ${fallos} fallos`);
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); try { fs.rmSync(raiz, { recursive: true, force: true }); } catch { /* temporal */ } process.exit(1); });
