"use strict";
/*
 * Protección automática del almacenamiento de GitHub Pages.
 *
 * Mide el tamaño EFECTIVO de _site/ al terminar el build (suma en bytes de todos sus archivos; unidades DECIMALES: 1 MB = 1.000.000 bytes) y lo compara con
 * el límite de 1.000 MB que GitHub Pages admite para un sitio publicado:
 *
 *   · menos de   750 MB → funcionamiento normal
 *   · desde      750 MB → advertencia visible en los registros de CI
 *   · desde      900 MB → advertencia CRÍTICA
 *   · desde    1.000 MB → el build falla (y con él el despliegue) con un mensaje explicativo
 *
 * Solo MIDE e INFORMA: no modifica contenido ni elimina archivos. Se ejecuta al final de `npm run build`.
 *
 * Uso:  node scripts/verificar-tamano-sitio.js [--dir _site]      (mide una carpeta)
 *       node scripts/verificar-tamano-sitio.js --bytes 760000000  (solo evalúa un tamaño, sin leer nada: para probar los umbrales)
 */
const fs = require("fs");
const path = require("path");

const MB = 1000 * 1000; // unidades decimales, coherentes en todos los mensajes
const LIMITE_BYTES = 1000 * MB;
const UMBRAL_AVISO = 750 * MB;
const UMBRAL_CRITICO = 900 * MB;

function evaluar(bytes) {
  const nivel = bytes >= LIMITE_BYTES ? "bloqueo" : bytes >= UMBRAL_CRITICO ? "critico" : bytes >= UMBRAL_AVISO ? "aviso" : "normal";
  return { nivel, bytes, porcentaje: (bytes / LIMITE_BYTES) * 100, margen: LIMITE_BYTES - bytes };
}

// Miles con punto y decimales con coma (es), sin depender de los datos de idioma de Node.
function entero(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (neg ? "-" : "") + s;
}
function mb(bytes, dec) {
  const v = (bytes / MB).toFixed(dec === undefined ? 1 : dec);
  const [i, d] = v.split(".");
  return entero(Number(i)) + (d ? "," + d : "") + " MB";
}

// Recorre la carpeta sin seguir enlaces simbólicos y devuelve bytes totales, número de archivos y los más grandes.
function medir(dir) {
  let bytes = 0, archivos = 0;
  const grandes = [];
  const porCarpeta = new Map();
  const rec = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (e.isFile()) {
        const t = fs.lstatSync(p).size;
        bytes += t;
        archivos++;
        grandes.push({ ruta: path.relative(dir, p), t });
        const clave = path.relative(dir, p).split(path.sep).slice(0, 3).join("/");
        porCarpeta.set(clave, (porCarpeta.get(clave) || 0) + t);
      }
    }
  };
  rec(dir);
  grandes.sort((a, b) => b.t - a.t);
  return { bytes, archivos, masGrandes: grandes.slice(0, 5), porCarpeta: [...porCarpeta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5) };
}

function lineaResumen(r, archivos) {
  return `Tamaño de _site/: ${entero(r.bytes)} bytes (${mb(r.bytes)})${archivos != null ? ` en ${entero(archivos)} archivos` : ""} · ${r.porcentaje.toFixed(1).replace(".", ",")} % del límite de 1.000 MB · ` + (r.margen >= 0 ? `margen disponible: ${mb(r.margen)}` : `EXCEDE el límite por ${mb(-r.margen)}`);
}

function informe(r, detalle) {
  const lineas = [lineaResumen(r, detalle && detalle.archivos)];
  const explicacion = {
    normal: "Estado: normal (menos de 750 MB).",
    aviso: "ADVERTENCIA: _site/ superó los 750 MB. GitHub Pages admite 1.000 MB por sitio publicado: conviene revisar qué crece (fotografías sin optimizar, videos) antes de seguir agregando contenido.",
    critico: "ADVERTENCIA CRÍTICA: _site/ superó los 900 MB. Quedan pocas propiedades de margen: hay que reducir el tamaño antes del próximo contenido grande. Si llega a 1.000 MB el despliegue se bloquea.",
    bloqueo: "DESPLIEGUE BLOQUEADO: _site/ alcanzó o superó los 1.000 MB, el máximo que GitHub Pages admite para un sitio publicado (el despliegue fallaría o se rechazaría). Este control NO elimina ni modifica ningún archivo. Qué hacer: revisar abajo qué ocupa más (videos y archivos grandes en assets/) y reducirlo —por ejemplo usar enlaces de YouTube/Vimeo en lugar de archivos de video— y volver a ejecutar el build."
  }[r.nivel];
  lineas.push(explicacion);
  if (detalle && r.nivel !== "normal") {
    lineas.push("Mayores consumos: " + detalle.porCarpeta.map(([c, t]) => `${c} (${mb(t)})`).join(" · "));
    lineas.push("Archivos más grandes: " + detalle.masGrandes.map((g) => `${g.ruta} (${mb(g.t, 2)})`).join(" · "));
  }
  return lineas;
}

function emitir(r, detalle) {
  const lineas = informe(r, detalle);
  const ci = !!process.env.GITHUB_ACTIONS;
  const titulo = { normal: "", aviso: "Tamaño del sitio: advertencia", critico: "Tamaño del sitio: ADVERTENCIA CRÍTICA", bloqueo: "Tamaño del sitio: despliegue bloqueado" }[r.nivel];
  const prefijo = { normal: "[tamaño-sitio]", aviso: "[tamaño-sitio] ⚠ ADVERTENCIA", critico: "[tamaño-sitio] ⚠⚠ CRÍTICO", bloqueo: "[tamaño-sitio] ✖ BLOQUEO" }[r.nivel];
  for (const l of lineas) console.log(`${prefijo}: ${l}`);
  if (ci && r.nivel !== "normal") {
    const tipo = r.nivel === "bloqueo" ? "error" : "warning";
    console.log(`::${tipo} title=${titulo}::${lineas.slice(0, 2).join(" ").replace(/\r?\n/g, " ")}`);
  }
  if (ci && process.env.GITHUB_STEP_SUMMARY) {
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Tamaño de \`_site/\`\n\n| Medida | Valor |\n|---|---|\n| Bytes | ${entero(r.bytes)} |\n| Tamaño | ${mb(r.bytes)} |\n| Uso del límite (1.000 MB) | ${r.porcentaje.toFixed(1).replace(".", ",")} % |\n| Margen | ${r.margen >= 0 ? mb(r.margen) : "excedido por " + mb(-r.margen)} |\n| Estado | ${r.nivel} |\n\n`);
    } catch { /* el resumen es opcional */ }
  }
}

function principal(argv) {
  const iBytes = argv.indexOf("--bytes");
  if (iBytes !== -1) {
    const r = evaluar(Number(argv[iBytes + 1]));
    emitir(r, null);
    return r.nivel === "bloqueo" ? 1 : 0;
  }
  const iDir = argv.indexOf("--dir");
  const dir = path.resolve(iDir !== -1 ? argv[iDir + 1] : path.join(__dirname, "..", "_site"));
  if (!fs.existsSync(dir)) {
    console.error(`[tamaño-sitio] No existe la carpeta ${dir}: no se pudo medir el sitio.`);
    return 1;
  }
  const d = medir(dir);
  const r = evaluar(d.bytes);
  emitir(r, d);
  return r.nivel === "bloqueo" ? 1 : 0;
}

if (require.main === module) process.exit(principal(process.argv.slice(2)));

module.exports = { MB, LIMITE_BYTES, UMBRAL_AVISO, UMBRAL_CRITICO, evaluar, medir, informe, mb, entero, principal };
