"use strict";
/*
 * PROTOTIPO (bloque B, no publicado): los originales de fotografías (assets/propiedades/uploads) se conservan en el repositorio y el build
 * los LEE desde allí (eleventy-img, portadas Open Graph, miniaturas del listado), pero ya no se copian completos a _site/.
 *
 * Qué se publica de uploads/ (todo automático, sin listas de fotografías):
 *   1. Los archivos que el sitio generado REFERENCIA con su ruta original (portadas de Perspectivas, videos .mp4, etc.): se detectan escaneando
 *      la salida del build después de generarla.
 *   2. Los archivos referenciados desde el contenido por campos que el panel muestra con el widget NATIVO de Decap («image» / «file»), cuya vista
 *      previa usa la ruta pública (p. ej. «Imagen social»): se derivan de admin/config.yml, no de una lista manual.
 *   3. Una miniatura WebP de 640 px de CADA fotografía (assets/propiedades/_miniaturas/<archivo>.webp) para la vista previa de los widgets
 *      «galeria-fotos» e «imagen-makom» del panel (admin/galeria-fotos.js). Son derivadas: no tocan ni recomprimen el original.
 */
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const sharp = require("sharp");

const DIR_UPLOADS = "assets/propiedades/uploads";
const DIR_MINIATURAS = "assets/propiedades/_miniaturas";
const ANCHO_MINIATURA = 640;
const EXT_IMAGEN = /\.(jpe?g|png|webp|gif|avif)$/i;
const EXT_TEXTO = new Set([".html", ".json", ".xml", ".js", ".css", ".txt", ".svg", ".webmanifest", ".mjs"]);
const RE_REFERENCIA = /\/assets\/propiedades\/uploads\/([^"'\s<>)\\,;?#]+)/g;

// Registra el passthrough de «assets» omitiendo SOLO la carpeta de originales (el resto de assets/ se copia como antes, incluidas carpetas futuras).
function copiarAssetsSinUploads(eleventyConfig, raiz) {
  const recorrer = (rel) => {
    for (const e of fs.readdirSync(path.join(raiz, rel), { withFileTypes: true })) {
      const r = rel + "/" + e.name;
      if (r === DIR_UPLOADS) continue;
      if (e.isDirectory() && DIR_UPLOADS.startsWith(r + "/")) recorrer(r); // antecesor de uploads: se recorre para copiar sus hermanos
      else eleventyConfig.addPassthroughCopy(r);
    }
  };
  recorrer("assets");
}

function listar(dir, filtroDir) {
  const out = [];
  const rec = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!filtroDir || filtroDir(p)) rec(p); } else out.push(p);
    }
  };
  if (fs.existsSync(dir)) rec(dir);
  return out;
}

function nombreDesdeReferencia(texto) {
  try { return decodeURIComponent(texto).replace(/&amp;/g, "&"); } catch { return texto; }
}

// Referencias a originales en la salida generada (HTML, JSON, JS, CSS…), excepto /admin/ (el panel no enlaza fotos concretas: sus datos usan miniaturas).
function referenciasEnSalida(salida) {
  const refs = new Set();
  const excluir = [path.join(salida, DIR_UPLOADS), path.join(salida, "assets", "propiedades", "_optimizadas"), path.join(salida, "assets", "propiedades", "_miniaturas"), path.join(salida, "admin"), path.join(salida, "node_modules")];
  for (const f of listar(salida, (d) => !excluir.includes(d))) {
    if (!EXT_TEXTO.has(path.extname(f).toLowerCase())) continue;
    const t = fs.readFileSync(f, "utf8");
    let m;
    RE_REFERENCIA.lastIndex = 0;
    while ((m = RE_REFERENCIA.exec(t))) refs.add(nombreDesdeReferencia(m[1]));
  }
  return refs;
}

// Rutas (con la misma forma que el JSON del contenido) de los campos que el panel dibuja con widgets NATIVOS de imagen/archivo.
function rutasNativas(raiz) {
  const f = path.join(raiz, "admin", "config.yml");
  if (!fs.existsSync(f)) return [];
  const cfg = yaml.load(fs.readFileSync(f, "utf8"));
  const out = [];
  const visitar = (campo, prefijo) => {
    if (!campo || typeof campo !== "object") return;
    const ruta = campo.name ? (prefijo ? prefijo + "." : "") + campo.name : prefijo;
    if (campo.widget === "image" || campo.widget === "file") { out.push(ruta); return; }
    if (campo.widget === "list") {
      if (Array.isArray(campo.fields)) campo.fields.forEach((c) => visitar(c, ruta + "[]"));
      if (campo.field) visitar(Object.assign({}, campo.field, { name: "" }), ruta + "[]");
      return;
    }
    if (Array.isArray(campo.fields)) campo.fields.forEach((c) => visitar(c, ruta));
  };
  (cfg.collections || []).forEach((c) => (c.fields || []).forEach((x) => visitar(x, "")));
  return out.map((r) => r.replace(/\.\[\]/g, "[]").replace(/\[\]\./g, "[]."));
}

function referenciasDeContenido(raiz, rutas) {
  const refs = new Set();
  if (!rutas.length) return refs;
  const set = new Set(rutas.map((r) => r.replace(/\[\]\.?$/, "[]")));
  const recorrer = (x, ruta) => {
    if (Array.isArray(x)) x.forEach((y) => recorrer(y, ruta + "[]"));
    else if (x && typeof x === "object") Object.keys(x).forEach((k) => recorrer(x[k], ruta ? (ruta.endsWith("[]") ? ruta + "." : ruta + ".") + k : k));
    else if (typeof x === "string" && set.has(ruta)) {
      const m = /^\/assets\/propiedades\/uploads\/(.+)$/.exec(x);
      if (m) refs.add(nombreDesdeReferencia(m[1]));
    }
  };
  for (const f of listar(path.join(raiz, "content"))) {
    if (!f.endsWith(".json")) continue;
    try { recorrer(JSON.parse(fs.readFileSync(f, "utf8")), ""); } catch { /* JSON ajeno al panel */ }
  }
  return refs;
}

function publicarOriginales(raiz, salida) {
  const origen = path.join(raiz, DIR_UPLOADS);
  const destino = path.join(salida, DIR_UPLOADS);
  const deSalida = referenciasEnSalida(salida);
  const deContenido = referenciasDeContenido(raiz, rutasNativas(raiz));
  const todas = new Set([...deSalida, ...deContenido]);
  let copiados = 0, bytes = 0;
  const faltan = [];
  for (const nombre of todas) {
    const src = path.join(origen, nombre);
    const dst = path.join(destino, nombre);
    // Protección contra salir de uploads/ (un nombre legítimo puede contener «..», p. ej. «…p. m..png»; lo que se rechaza es un segmento «..» o una ruta fuera de la carpeta).
    const dentro = path.resolve(src).startsWith(path.resolve(origen) + path.sep) && path.resolve(dst).startsWith(path.resolve(destino) + path.sep);
    if (!nombre || !dentro || !fs.existsSync(src) || !fs.statSync(src).isFile()) { faltan.push(nombre); continue; }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    copiados++;
    bytes += fs.statSync(src).size;
  }
  return { copiados, bytes, deSalida: deSalida.size, deContenido: deContenido.size, faltan };
}

async function generarMiniaturas(raiz, salida) {
  const origen = path.join(raiz, DIR_UPLOADS);
  const destino = path.join(salida, DIR_MINIATURAS);
  if (!fs.existsSync(origen)) return { generadas: 0, fallidas: [], bytes: 0 };
  fs.mkdirSync(destino, { recursive: true });
  const archivos = fs.readdirSync(origen).filter((n) => EXT_IMAGEN.test(n));
  let generadas = 0, bytes = 0;
  const fallidas = [];
  const hacer = async (n) => {
    try {
      const out = path.join(destino, n + ".webp");
      await sharp(path.join(origen, n), { failOn: "none" }).rotate().resize({ width: ANCHO_MINIATURA, withoutEnlargement: true }).webp({ quality: 72 }).toFile(out);
      generadas++;
      bytes += fs.statSync(out).size;
    } catch (e) {
      fallidas.push(n + ": " + String(e.message || e).slice(0, 80));
    }
  };
  for (let i = 0; i < archivos.length; i += 8) await Promise.all(archivos.slice(i, i + 8).map(hacer));
  return { generadas, fallidas, bytes };
}

module.exports = { DIR_UPLOADS, DIR_MINIATURAS, copiarAssetsSinUploads, referenciasEnSalida, rutasNativas, referenciasDeContenido, publicarOriginales, generarMiniaturas };
