"use strict";

/**
 * Modo Navidad Premium 2026 — configuración única y aplicación al HTML generado.
 *
 * Una sola configuración (navidad/navidad.config.json → "modo" y "acumulacion"), tres valores de modo:
 *   off                → no se inyecta nada: el sitio queda byte a byte como estaba.
 *   snow               → nieve ambiental.
 *   snow-and-sparkles  → nieve + destellos champán.
 * "acumulacion" (true/false) añade la nieve depositada en el borde inferior de los componentes; solo tiene efecto
 * con "snow" o "snow-and-sparkles" (con "off" nunca se inyecta nada).
 * Las variables de entorno NAVIDAD_MODO y NAVIDAD_ACUMULACION (0/1) tienen prioridad sobre el archivo.
 *
 * El HTML fuente nunca se modifica: la inyección ocurre sobre la salida (_site), después del build
 * (evento eleventy.after, ver .eleventy.js) o al vuelo en navidad/vista-previa.js.
 */

const fs = require("fs");
const path = require("path");

const MODOS = ["off", "snow", "snow-and-sparkles"];
const RAIZ = path.join(__dirname, "..");
const DIR_SALIDA_RECURSOS = "navidad"; // /navidad/navidad-2026.{css,js} en el sitio
const RECURSOS = ["navidad-2026.css", "navidad-2026.js", "navidad-acumulacion-2026.js"];
const SALTAR = new Set(["admin", "assets", "navidad", "node_modules", "MAKOM_Logo_Files_v4.0"]);

const RE_ESTILOS = /[ \t]*<link\b[^>]*data-mk-navidad-estilos[^>]*>\n?/gi;
const RE_SCRIPT = /[ \t]*<script\b[^>]*data-mk-navidad\b[^>]*><\/script>\n?/gi;
const RE_SCRIPT_ACUM = /[ \t]*<script\b[^>]*data-mk-acumulacion\b[^>]*><\/script>\n?/gi;

function validarModo(modo, origen) {
  if (!MODOS.includes(modo)) {
    throw new Error(
      `Modo Navidad inválido en ${origen}: ${JSON.stringify(modo)}. Valores permitidos: ${MODOS.join(", ")}.`
    );
  }
  return modo;
}

function leerArchivo() {
  const archivo = path.join(__dirname, "navidad.config.json");
  try {
    return JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch (e) {
    throw new Error(`No se pudo leer navidad/navidad.config.json: ${e.message}`);
  }
}

function leerModo() {
  if (process.env.NAVIDAD_MODO !== undefined && process.env.NAVIDAD_MODO !== "") {
    return validarModo(process.env.NAVIDAD_MODO, "la variable NAVIDAD_MODO");
  }
  return validarModo(leerArchivo().modo, "navidad/navidad.config.json");
}

function leerAcumulacion() {
  const env = process.env.NAVIDAD_ACUMULACION;
  if (env !== undefined && env !== "") {
    if (!["0", "1"].includes(env)) throw new Error(`NAVIDAD_ACUMULACION inválida: ${JSON.stringify(env)} (usa 0 o 1).`);
    return env === "1";
  }
  const valor = leerArchivo().acumulacion;
  if (valor !== undefined && typeof valor !== "boolean") throw new Error('navidad.config.json: "acumulacion" debe ser true o false.');
  return valor === true;
}

// Devuelve el HTML con el efecto inyectado (o limpio si modo === "off"). Idempotente.
function inyectar(html, modo, opciones) {
  const limpio = html.replace(RE_ESTILOS, "").replace(RE_SCRIPT, "").replace(RE_SCRIPT_ACUM, "");
  if (modo === "off") return limpio;
  const cierreHead = limpio.search(/<\/head>/i);
  const cierreBody = limpio.toLowerCase().lastIndexOf("</body>");
  if (cierreHead === -1 || cierreBody === -1) return limpio; // fragmento / redirección: se deja intacto
  const semilla = opciones && opciones.semilla !== undefined ? ` data-mk-semilla="${Number(opciones.semilla)}"` : "";
  const receta = opciones && opciones.receta ? ` data-mk-receta="${String(opciones.receta).replace(/[^\w-]/g, "")}"` : "";
  const estilos = `  <link rel="stylesheet" href="/${DIR_SALIDA_RECURSOS}/navidad-2026.css" data-mk-navidad-estilos />\n`;
  const script = `<script src="/${DIR_SALIDA_RECURSOS}/navidad-2026.js" data-mk-navidad="${modo}"${receta}${semilla} defer></script>\n`;
  const t0 = opciones && opciones.acumT0 ? ` data-mk-acum-t0="${Number(opciones.acumT0)}"` : "";
  const acumulacion =
    opciones && opciones.acumulacion
      ? `<script src="/${DIR_SALIDA_RECURSOS}/navidad-acumulacion-2026.js" data-mk-acumulacion${t0} defer></script>\n`
      : "";
  return limpio.slice(0, cierreHead) + estilos + limpio.slice(cierreHead, cierreBody) + script + acumulacion + limpio.slice(cierreBody);
}

function* archivosHtml(dir, relativo = "") {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entrada.isDirectory()) {
      if (relativo === "" && SALTAR.has(entrada.name)) continue;
      yield* archivosHtml(path.join(dir, entrada.name), path.join(relativo, entrada.name));
    } else if (entrada.name.endsWith(".html")) {
      yield path.join(dir, entrada.name);
    }
  }
}

// Aplica el modo configurado sobre la carpeta de salida del build. Con "off" limpia cualquier rastro.
function aplicar(salida) {
  const modo = leerModo();
  const acumulacion = leerAcumulacion();
  const destino = path.resolve(salida);
  const dirRecursos = path.join(destino, DIR_SALIDA_RECURSOS);
  if (!fs.existsSync(destino)) return { modo, paginas: 0 };

  if (modo === "off") {
    fs.rmSync(dirRecursos, { recursive: true, force: true });
  } else {
    fs.mkdirSync(dirRecursos, { recursive: true });
    for (const nombre of RECURSOS) {
      if (nombre.includes("acumulacion") && !acumulacion) {
        fs.rmSync(path.join(dirRecursos, nombre), { force: true });
        continue;
      }
      fs.copyFileSync(path.join(__dirname, nombre), path.join(dirRecursos, nombre));
    }
  }

  let paginas = 0;
  for (const archivo of archivosHtml(destino)) {
    const original = fs.readFileSync(archivo, "utf8");
    const nuevo = inyectar(original, modo, { acumulacion });
    if (nuevo !== original) {
      fs.writeFileSync(archivo, nuevo);
      paginas++;
    }
  }
  return { modo, acumulacion, paginas };
}

module.exports = { MODOS, RAIZ, RECURSOS, leerModo, leerAcumulacion, validarModo, inyectar, aplicar };
