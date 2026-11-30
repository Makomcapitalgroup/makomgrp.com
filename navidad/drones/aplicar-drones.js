"use strict";

/**
 * MAKOM Holiday Drones — integración opcional (variante experimental, desactivada por defecto).
 *
 * Configuración: navidad/drones/drones.config.json → { "drones": false }. La variable NAVIDAD_DRONES (0/1) tiene
 * prioridad sobre el archivo. Solo tiene efecto con el Modo Navidad activo (snow / snow-and-sparkles): con
 * "off" no se inyecta nada y con "drones": false (valor entregado) el sitio queda exactamente como la V3 aprobada.
 *
 * Solo se añade UN <script> al final del <body> de las dos páginas principales (/index.html y /en/index.html).
 * Ninguna otra página y ningún archivo de la V3 se toca. El HTML fuente no se modifica (se actúa sobre _site).
 */

const fs = require("fs");
const path = require("path");
const navidad = require("../aplicar-navidad");

const RECURSO = "holiday-drones-2026.js";
const RUTA_RECURSO = `/navidad/drones/${RECURSO}`;
const PAGINAS = ["index.html", path.join("en", "index.html")]; // solo el inicio ES/EN
const RE_SCRIPT_DRONES = /[ \t]*<script\b[^>]*data-mk-drones\b[^>]*><\/script>\n?/gi;

function leerDrones() {
  const env = process.env.NAVIDAD_DRONES;
  if (env !== undefined && env !== "") {
    if (!["0", "1"].includes(env)) throw new Error(`NAVIDAD_DRONES inválida: ${JSON.stringify(env)} (usa 0 o 1).`);
    return env === "1";
  }
  let valor;
  try {
    valor = JSON.parse(fs.readFileSync(path.join(__dirname, "drones.config.json"), "utf8")).drones;
  } catch (e) {
    throw new Error(`No se pudo leer navidad/drones/drones.config.json: ${e.message}`);
  }
  if (valor !== undefined && typeof valor !== "boolean") throw new Error('drones.config.json: "drones" debe ser true o false.');
  return valor === true;
}

// Devuelve el HTML con el script de los drones (o sin él). Idempotente. `opciones.semilla` solo para capturas.
function inyectarDrones(html, activo, opciones) {
  const limpio = html.replace(RE_SCRIPT_DRONES, "");
  if (!activo) return limpio;
  const cierreBody = limpio.toLowerCase().lastIndexOf("</body>");
  if (cierreBody === -1) return limpio;
  const semilla = opciones && opciones.semilla !== undefined ? ` data-mk-drones-semilla="${Number(opciones.semilla)}"` : "";
  const una = opciones && opciones.unaVez ? " data-mk-drones-una-vez" : "";
  return limpio.slice(0, cierreBody) + `<script src="${RUTA_RECURSO}" data-mk-drones${semilla}${una} defer></script>\n` + limpio.slice(cierreBody);
}

// Aplica la configuración sobre la carpeta de salida del build (tras navidad.aplicar). Idempotente.
function aplicar(salida) {
  const modo = navidad.leerModo();
  const drones = leerDrones();
  const destino = path.resolve(salida);
  const activo = drones && modo !== "off";
  const dirRecurso = path.join(destino, "navidad", "drones");
  if (!fs.existsSync(destino)) return { activo, paginas: 0 };
  if (activo) {
    fs.mkdirSync(dirRecurso, { recursive: true });
    fs.copyFileSync(path.join(__dirname, RECURSO), path.join(dirRecurso, RECURSO));
  } else {
    fs.rmSync(dirRecurso, { recursive: true, force: true });
  }
  let paginas = 0;
  for (const rel of PAGINAS) {
    const archivo = path.join(destino, rel);
    if (!fs.existsSync(archivo)) continue;
    const original = fs.readFileSync(archivo, "utf8");
    const nuevo = inyectarDrones(original, activo);
    if (nuevo !== original) {
      fs.writeFileSync(archivo, nuevo);
      paginas++;
    }
  }
  return { activo, paginas };
}

module.exports = { RECURSO, RUTA_RECURSO, PAGINAS, leerDrones, inyectarDrones, aplicar };
