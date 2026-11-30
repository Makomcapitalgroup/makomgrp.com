#!/usr/bin/env node
"use strict";

/**
 * Vista previa local del Modo Navidad Premium 2026 — sin tocar _site ni el HTML fuente.
 *
 * Sirve la carpeta _site (compilada con `npm run build`, modo off) y añade el efecto al vuelo en cada
 * respuesta HTML, con el mismo inyector que usa el build real (aplicar-navidad.js).
 *
 *   node navidad/vista-previa.js todas      → original (8090) + efecto completo (8095): nieve V3, destellos y acumulación
 *   node navidad/vista-previa.js off        → http://localhost:8090  (sitio original)
 *   node navidad/vista-previa.js completo   → http://localhost:8095  (snow-and-sparkles + acumulación)
 *   node navidad/vista-previa.js snow | snow-and-sparkles   → solo ese modo, sin acumulación (puerto 8091 / 8092)
 *
 * Opciones: --receta <v1|v2|v3> (nieve; v3 por defecto), --acumulacion <0|1>, --t0 <s> (segundos de acumulación
 * ya hechos al empezar la sesión; 0 por defecto), --puerto <n> (solo con un modo), --sitio <carpeta>,
 * --semilla <n> (copos y destellos reproducibles, útil para capturas comparables).
 * Escucha únicamente en 127.0.0.1. No hace peticiones de red ni escribe archivos.
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const { inyectar, MODOS, RECURSOS, validarModo } = require("./aplicar-navidad");

// Un puerto por variante. "completo" = snow-and-sparkles + acumulación inferior (la propuesta actual).
const PUERTOS = { off: 8090, snow: 8091, "snow-and-sparkles": 8092, completo: 8095 };
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
};

function crearServidor({ sitio, modo, semilla, receta, acumulacion, acumT0 }) {
  return http.createServer((req, res) => {
    let ruta;
    try {
      ruta = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch (e) {
      return res.writeHead(400).end();
    }
    // Recursos del módulo: salen de navidad/ (en el build real los copia aplicar-navidad.js).
    const recurso = /^\/navidad\/([\w.-]+)$/.exec(ruta);
    if (recurso && RECURSOS.includes(recurso[1])) {
      return res
        .writeHead(200, { "Content-Type": TIPOS[path.extname(recurso[1])], "Cache-Control": "no-store" })
        .end(fs.readFileSync(path.join(__dirname, recurso[1])));
    }
    let archivo = path.normalize(path.join(sitio, ruta));
    if (!archivo.startsWith(sitio)) return res.writeHead(403).end();
    if (fs.existsSync(archivo) && fs.statSync(archivo).isDirectory()) archivo = path.join(archivo, "index.html");
    if (!fs.existsSync(archivo)) return res.writeHead(404, { "Content-Type": "text/plain" }).end("404");
    const ext = path.extname(archivo).toLowerCase();
    const cabeceras = { "Content-Type": TIPOS[ext] || "application/octet-stream", "Cache-Control": "no-store" };
    if (ext === ".html" && !ruta.startsWith("/admin/")) {
      const html = fs.readFileSync(archivo, "utf8");
      return res.writeHead(200, cabeceras).end(inyectar(html, modo, { semilla, receta, acumulacion, acumT0 }));
    }
    res.writeHead(200, cabeceras);
    fs.createReadStream(archivo).pipe(res);
  });
}

function iniciar({ sitio, modo, puerto, semilla, receta, acumulacion, acumT0 }) {
  return new Promise((resolve, reject) => {
    const servidor = crearServidor({ sitio, modo, semilla, receta, acumulacion, acumT0 });
    servidor.once("error", reject);
    servidor.listen(puerto, "127.0.0.1", () => resolve(servidor));
  });
}

async function principal() {
  const args = process.argv.slice(2);
  const valor = (nombre) => {
    const i = args.indexOf(nombre);
    return i === -1 ? undefined : args[i + 1];
  };
  const pedido = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
  const sitio = path.resolve(valor("--sitio") || path.join(__dirname, "..", "_site"));
  const semilla = valor("--semilla") !== undefined ? parseInt(valor("--semilla"), 10) : undefined;
  if (!fs.existsSync(path.join(sitio, "index.html"))) {
    console.error(`No hay sitio compilado en ${sitio}. Ejecuta primero: npm run build`);
    process.exit(1);
  }
  const receta = valor("--receta");
  const acumT0 = valor("--t0") !== undefined ? parseFloat(valor("--t0")) : 0;
  const flagAcum = valor("--acumulacion");
  const lista =
    pedido === "todas"
      ? [{ clave: "off", modo: "off" }, { clave: "completo", modo: "snow-and-sparkles", acumulacion: true }]
      : pedido === "completo"
        ? [{ clave: "completo", modo: "snow-and-sparkles", acumulacion: true }]
        : [{ clave: pedido || "snow-and-sparkles", modo: validarModo(pedido || "snow-and-sparkles", "el argumento"), acumulacion: flagAcum === "1" }];
  for (const v of lista) {
    const acumulacion = flagAcum !== undefined ? flagAcum === "1" : !!v.acumulacion;
    const puerto = lista.length === 1 && valor("--puerto") ? parseInt(valor("--puerto"), 10) : PUERTOS[v.clave];
    if (!puerto) throw new Error(`Sin puerto asignado para ${v.clave}; usa --puerto.`);
    await iniciar({ sitio, modo: v.modo, puerto, semilla, receta: v.modo === "off" ? undefined : receta, acumulacion: v.modo === "off" ? false : acumulacion, acumT0 });
    const etiqueta = v.modo === "off" ? "original" : `nieve ${receta || "v3"}${acumulacion ? " + acumulación" : ""}`;
    console.log(`Navidad [${v.clave.padEnd(17)}] ${etiqueta.padEnd(24)} → http://localhost:${puerto}/`);
  }
  console.log("Ctrl+C para detener.");
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { iniciar, PUERTOS };
