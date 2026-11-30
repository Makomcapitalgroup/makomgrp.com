#!/usr/bin/env node
"use strict";

/**
 * Vistas previas para comparar la V3 aprobada con la variante experimental «MAKOM Holiday Drones».
 *
 *   node navidad/drones/vista-previa-drones.js [--t0 20] [--semilla 2026] [--sitio <carpeta>]
 *
 *   A · V3 aprobada, sin drones .......... http://localhost:8095/   (se reutiliza si ya está en marcha)
 *   B · la misma V3 + drones en el hero .. http://localhost:8097/   (solo / y /en/ llevan el módulo)
 *   Original (modo off) .................. http://localhost:8090/   (se reutiliza si ya está en marcha)
 *   Página de comparación ................ http://localhost:8099/
 *
 * B es un proxy de una copia de A: sirve exactamente lo mismo y solo añade, en las dos páginas principales,
 * el <script> de los drones (más una ayuda de revisión: Alt+Shift+D repite la secuencia; no existe en el build
 * ni en el sitio público). Escucha únicamente en 127.0.0.1, sin red externa ni escritura de archivos.
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const { iniciar: iniciarV3 } = require("../vista-previa");
const { inyectarDrones, RECURSO, RUTA_RECURSO } = require("./aplicar-drones");

const PUERTOS = { original: 8090, A: 8095, B: 8097, comparar: 8099 };
const INICIOS = new Set(["/", "/index.html", "/en/", "/en/index.html"]);
const AYUDA = `/* Solo vista previa B: Alt+Shift+D (Opción+Mayús+D) repite la secuencia. */
addEventListener('keydown', function (e) {
  if (e.altKey && e.shiftKey && e.code === 'KeyD' && window.MakomHolidayDrones) { e.preventDefault(); window.MakomHolidayDrones.replay(); }
});
`;

function proxyB({ destino, semilla }) {
  return http.createServer((req, res) => {
    const ruta = (() => {
      try {
        return decodeURIComponent(new URL(req.url, "http://x").pathname);
      } catch (e) {
        return null;
      }
    })();
    if (ruta === null) return res.writeHead(400).end();
    if (ruta === RUTA_RECURSO) {
      return res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" }).end(fs.readFileSync(path.join(__dirname, RECURSO)));
    }
    if (ruta === "/navidad/drones/preview-helper.js") {
      return res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" }).end(AYUDA);
    }
    const salida = http.request({ host: "127.0.0.1", port: destino, path: req.url, method: req.method, headers: { ...req.headers, "accept-encoding": "identity" } }, (r) => {
      if (INICIOS.has(ruta) && /text\/html/.test(r.headers["content-type"] || "")) {
        const trozos = [];
        r.on("data", (c) => trozos.push(c));
        r.on("end", () => {
          let html = Buffer.concat(trozos).toString("utf8");
          html = inyectarDrones(html, true, { semilla });
          html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/navidad/drones/preview-helper.js"></script>\n</body>');
          const cab = { ...r.headers };
          delete cab["content-length"];
          res.writeHead(r.statusCode, cab).end(html);
        });
      } else {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      }
    });
    salida.on("error", () => res.writeHead(502).end("502"));
    req.pipe(salida);
  });
}

function paginaComparar() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MAKOM · Comparación de vistas previas</title>
<style>
 body{margin:0;background:#0A0A0A;color:#F5F2EE;font:16px/1.55 "Public Sans",system-ui,sans-serif;padding:48px 24px}
 main{max-width:880px;margin:0 auto}
 h1{font-weight:400;font-size:28px;margin:0 0 6px}
 p.sub{color:#bdb7ae;margin:0 0 32px}
 .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px}
 a.card{display:block;padding:24px;border:1px solid #3a3733;color:inherit;text-decoration:none}
 a.card:hover{border-color:#B5472A}
 .tag{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#B5472A}
 h2{font-weight:400;font-size:20px;margin:6px 0 8px}
 small{color:#bdb7ae;display:block}
 ul{color:#bdb7ae;padding-left:20px} code{color:#F5F2EE}
</style></head><body><main>
<h1>Modo Navidad Premium 2026 · comparación</h1>
<p class="sub">Vistas previas locales (solo en este equipo). No son el sitio público.</p>
<div class="grid">
 <a class="card" href="http://localhost:${PUERTOS.A}/"><span class="tag">A</span><h2>V3 aprobada, sin drones</h2><small>Español · puerto ${PUERTOS.A}</small><small><a href="http://localhost:${PUERTOS.A}/en/" style="color:#E8876A">English</a></small></a>
 <a class="card" href="http://localhost:${PUERTOS.B}/"><span class="tag">B</span><h2>La misma V3 + Holiday Drones: «¡Felices Fiestas!» y el símbolo de MAKOM (solo en el hero)</h2><small>Español · puerto ${PUERTOS.B}</small><small><a href="http://localhost:${PUERTOS.B}/en/" style="color:#E8876A">English</a></small></a>
</div>
<h2 style="margin-top:40px">Repetir la secuencia en B</h2>
<ul>
 <li>Recargar la página principal (⌘R): la secuencia se reproduce una vez al entrar.</li>
 <li>Sin recargar: pulsar <code>Alt+Shift+D</code> (Opción+Mayús+D) con la página principal abierta, o escribir <code>MakomHolidayDrones.replay()</code> en la consola.</li>
 <li>Tras ≈ 1,5 s empieza a aparecer: el saludo queda formado hacia los 6 s, las letras se apagan y parte de los drones forma el símbolo de MAKOM hacia los 12 s (quieto ≈ 3 s), y todo se desvanece. Dura ≈ 17,5 s. En móviles y ventanas donde no cabe, no se dibuja nada.</li>
</ul>
<p class="sub">Original sin efectos: <a href="http://localhost:${PUERTOS.original}/" style="color:#E8876A">puerto ${PUERTOS.original}</a></p>
</main></body></html>`;
}

async function intentar(nombre, arrancar) {
  try {
    await arrancar();
    return "iniciado";
  } catch (e) {
    if (e && e.code === "EADDRINUSE") return "ya estaba en marcha";
    throw e;
  }
}

async function principal() {
  const args = process.argv.slice(2);
  const valor = (n) => (args.indexOf(n) === -1 ? undefined : args[args.indexOf(n) + 1]);
  const sitio = path.resolve(valor("--sitio") || path.join(__dirname, "..", "..", "_site"));
  const semilla = valor("--semilla") !== undefined ? parseInt(valor("--semilla"), 10) : 2026;
  const acumT0 = valor("--t0") !== undefined ? parseFloat(valor("--t0")) : 20;
  if (!fs.existsSync(path.join(sitio, "index.html"))) {
    console.error(`No hay sitio compilado en ${sitio}. Ejecuta primero: npm run build`);
    process.exit(1);
  }
  const opciones = { sitio, modo: "snow-and-sparkles", semilla, acumulacion: true, acumT0 };
  console.log("Original (modo off)        →", `http://localhost:${PUERTOS.original}/`, "·", await intentar("original", () => iniciarV3({ sitio, modo: "off", puerto: PUERTOS.original })));
  console.log("A · V3 aprobada, sin drones →", `http://localhost:${PUERTOS.A}/`, "·", await intentar("A", () => iniciarV3({ ...opciones, puerto: PUERTOS.A })));
  // B: copia interna de A (puerto efímero) + proxy que solo añade el módulo a las dos páginas principales
  const interno = await iniciarV3({ ...opciones, puerto: 0 });
  const b = proxyB({ destino: interno.address().port, semilla });
  await new Promise((ok, ko) => {
    b.once("error", ko);
    b.listen(PUERTOS.B, "127.0.0.1", ok);
  }).then(
    () => console.log("B · V3 + Holiday Drones     →", `http://localhost:${PUERTOS.B}/`, "· iniciado"),
    (e) => {
      if (e.code === "EADDRINUSE") {
        console.log("B · V3 + Holiday Drones     →", `http://localhost:${PUERTOS.B}/`, "· ya estaba en marcha");
        interno.close();
        return;
      }
      throw e;
    }
  );
  const c = http.createServer((req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(paginaComparar()));
  console.log("Comparación                 →", `http://localhost:${PUERTOS.comparar}/`, "·", await intentar("comparar", () => new Promise((ok, ko) => { c.once("error", ko); c.listen(PUERTOS.comparar, "127.0.0.1", ok); })));
  console.log("Repetir la secuencia en B: Alt+Shift+D, o MakomHolidayDrones.replay() en la consola. Ctrl+C para detener.");
}

if (require.main === module) {
  principal().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { proxyB, PUERTOS, INICIOS };
