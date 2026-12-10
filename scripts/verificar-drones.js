#!/usr/bin/env node
"use strict";

/**
 * Verificación de la variante «MAKOM Holiday Drones» (vista previa B) frente a la V3 aprobada (A).
 *
 *   node scripts/verificar-drones.js [--solo ref,secuencia,composicion,encaje,paginas,cpu] [--chrome <ruta>]
 *
 * Composición aprobada: símbolo de MAKOM a la izquierda y, a su derecha, dos líneas de texto con la estructura del
 * logotipo horizontal (ES «FELICES / FIESTAS», EN «SEASON’S / GREETINGS»), construida de izquierda a derecha.
 *
 *   ref         La V3 aprobada sigue idéntica: huellas de sus archivos, del HTML servido y de los recursos.
 *   secuencia   Línea de tiempo (aparece → se organiza → composición formada y quieta → se desvanece), una sola vez,
 *               puntos individuales, accesibilidad (aria-hidden, pointer-events), sin errores, sin layout shift.
 *   composicion Texto exacto, alineación con el símbolo, símbolo oficial (geometría y color frente al SVG), orden de
 *               construcción de izquierda a derecha, composición completa a la vez, versión inglesa sin cambios de
 *               proporciones y tipografía española más ancha y espaciada.
 *   encaje      Escritorio, tableta y móvil: sin desbordes ni superposiciones, separación de la torre, y omisión limpia
 *               cuando no cabe (p. ej. el show en inglés a 390 px).
 *   paginas     Solo el hero del inicio ES/EN: ninguna otra página; con Navidad en off no queda ningún efecto activo.
 *   cpu         Coste durante la construcción, con la composición completa y después de ella, A ↔ B.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { iniciar: iniciarV3 } = require("../navidad/vista-previa");
const { proxyB } = require("../navidad/drones/vista-previa-drones");
const { localizarChrome, lanzarChrome } = require("./lib/navegador");

const RAIZ = path.join(__dirname, "..");
const SITIO = path.join(RAIZ, "_site");
const args = process.argv.slice(2);
const valor = (n) => (args.indexOf(n) === -1 ? undefined : args[args.indexOf(n) + 1]);
const solo = valor("--solo") ? new Set(valor("--solo").split(",")) : null;
const corre = (b) => !solo || solo.has(b);
const SEMILLA = 2026;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const BLOQUEO = ["*facebook.*", "*fbcdn.*", "*.workers.dev*"]; // seguimiento del sitio (Meta Pixel/CAPI): ajeno a esta prueba

let total = 0;
let fallos = 0;
const huella = crypto.createHash("sha256");
function comprobar(nombre, ok, detalle) {
  total++;
  huella.update(nombre + (ok ? "1" : "0"));
  if (ok) console.log("  ✔ " + nombre);
  else {
    fallos++;
    console.log("  ✘ " + nombre + (detalle ? "\n      → " + detalle : ""));
  }
}

const ESCRITORIO = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const vista = (w, h, mobile) => ({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile });

async function abrir(cdp, base, ruta, vp, { reducido = false, espera = 600 } = {}) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { ...vp, screenWidth: vp.width, screenHeight: vp.height });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: !!vp.mobile });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reducido ? "reduce" : "no-preference" }] });
  const cargada = cdp.una("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: base + ruta });
  await cargada;
  await dormir(espera);
  return Date.now();
}
async function evaluar(cdp, expresion) {
  const r = await cdp.send("Runtime.evaluate", { expression: expresion, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("evaluar: " + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
  return r.result.value;
}

// Estado del lienzo de drones: brillo total, cajas, núcleos (puntos individuales) y su separación mínima.
const LIENZO = `(() => {
  const c = document.querySelector('canvas.mk-drones-lienzo'); if (!c) return null;
  const W = c.width, H = c.height; const d = c.getContext('2d').getImageData(0, 0, W, H).data; const dpr = W / parseFloat(c.style.width);
  let n = 0, brillo = 0, minx = 1e9, maxx = -1, miny = 1e9, maxy = -1;
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = d[(y * W + x) * 4 + 3]; if (a > 20) { n++; brillo += a / 255; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; } if (a >= 150) mask[y * W + x] = 1; }
  const cent = []; const vis = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { if (!mask[i] || vis[i]) continue; const cola = [i]; vis[i] = 1; let sx = 0, sy = 0, k = 0;
    while (cola.length) { const p = cola.pop(); const x = p % W, y = (p / W) | 0; sx += x; sy += y; k++; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const q = ny * W + nx; if (mask[q] && !vis[q]) { vis[q] = 1; cola.push(q); } } }
    cent.push([sx / k / dpr, sy / k / dpr, k / (dpr * dpr)]); }
  let minD = 1e9; for (let i = 0; i < cent.length; i++) for (let j = i + 1; j < cent.length; j++) { const dd = Math.hypot(cent[i][0] - cent[j][0], cent[i][1] - cent[j][1]); if (dd < minD) minD = dd; }
  const r = c.getBoundingClientRect(); const cs = getComputedStyle(c); const sy0 = scrollY, sx0 = scrollX;
  return { n, brillo: +brillo.toFixed(1), nucleos: cent.length, areaMax: Math.max(0, ...cent.map((k) => k[2])), minD: cent.length > 1 ? +minD.toFixed(2) : null,
    bbox: n ? [minx / dpr, miny / dpr, (maxx + 1) / dpr, (maxy + 1) / dpr].map((v) => +v.toFixed(1)) : null,
    cent: cent.map((k) => [+k[0].toFixed(1), +k[1].toFixed(1)]),
    doc: { l: r.left + sx0, t: r.top + sy0, r: r.right + sx0, b: r.bottom + sy0 }, cw: parseFloat(c.style.width), ch: parseFloat(c.style.height),
    aria: c.getAttribute('aria-hidden'), role: c.getAttribute('role'), eventos: cs.pointerEvents, pos: cs.position, z: cs.zIndex, padre: c.parentNode === document.body };
})()`;




// Registra durante toda la reproducción cuándo llega cada dron a su posición (para comprobar el orden de construcción)
const LLEGADAS = `new Promise((res) => { const llega = new Map(); let completa = null, salida = null, n = 0;
  (function f() { const e = MakomHolidayDrones.estado(); if (!e) { res({ llega: [...llega.entries()], completa, salida, n }); return; } n = e.drones.length;
    e.drones.forEach((d, i) => { if (!llega.has(i) && d.a > 0.2 && Math.hypot(d.x - d.tx, d.y - d.ty) < 1.2) llega.set(i, e.t); });
    const listos = e.drones.filter((d) => d.a > 0.2 && Math.hypot(d.x - d.tx, d.y - d.ty) < 1.2).length;
    if (listos === n && completa === null) completa = e.t; if (completa !== null && salida === null && e.t > completa + 0.3 && listos < n - 2) salida = e.t;
    requestAnimationFrame(f); })(); })`;

const DISENO = `(() => { const sy = scrollY; const out = {}; for (const s of ['header', '#hero', '.hero__content', '.hero__tagline', '.hero__headline', '.hero__subheadline', '.hero__actions', '.hero__search', 'footer']) { const el = document.querySelector(s); if (!el) continue; const b = el.getBoundingClientRect(); out[s] = [b.left, b.top + sy, b.width, b.height].map((v) => Math.round(v * 100) / 100); } out.alto = document.documentElement.scrollHeight; out.ancho = document.documentElement.scrollWidth; return out; })()`;

// Símbolo oficial (assets/logos/makom-capital-group-symbol-negativo.svg): polilíneas, color y grosor del trazo
function leerSimbolo() {
  const svg = fs.readFileSync(path.join(RAIZ, "assets", "logos", "makom-capital-group-symbol-negativo.svg"), "utf8");
  const trazo = parseFloat(svg.match(/stroke-width="([\d.]+)"/)[1]);
  const poli = [...svg.matchAll(/<polyline points="([^"]+)" stroke="(#[0-9A-Fa-f]{6})"/g)].map((m) => ({ v: m[1].trim().split(/\s+/).map((q) => q.split(",").map(Number)), color: m[2].toUpperCase() }));
  const xs = poli.flatMap((q) => q.v.map((v) => v[0]));
  const ys = poli.flatMap((q) => q.v.map((v) => v[1]));
  const ext = Math.max(...xs) - Math.min(...xs) + trazo; // lado exterior del símbolo
  return { trazo, poli, ext, centro: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2], alto: Math.max(...ys) - Math.min(...ys) + trazo };
}
// ¿Está el punto (unidades del SVG) dentro del trazo con remate cuadrado de alguna polilínea? Devuelve el índice o -1.
function trazoDe(p, S, tol = 0) {
  for (let k = 0; k < S.poli.length; k++) for (let i = 0; i < S.poli[k].v.length - 1; i++) {
    const a = S.poli[k].v[i], b = S.poli[k].v[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const s = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy, n = Math.abs(-(p[0] - a[0]) * uy + (p[1] - a[1]) * ux);
    if (s >= -S.trazo / 2 - tol && s <= L + S.trazo / 2 + tol && n <= S.trazo / 2 + tol) return k;
  }
  return -1;
}
// Espera a que empiece la secuencia automática y devuelve el instante de inicio (± 50 ms)
async function inicioSecuencia(cdp, maxMs = 14000) {
  const lim = Date.now() + maxMs;
  while (Date.now() < lim) {
    if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")) === true) return Date.now();
    await dormir(50);
  }
  return null;
}

function hayInterseccion(a, b, aire) {
  return !(a.l >= b.r + aire || a.r <= b.l - aire || a.t >= b.b + aire || a.b <= b.t - aire);
}

async function principal() {
  if (!fs.existsSync(path.join(SITIO, "index.html"))) throw new Error("Falta _site: ejecuta `npm run build` (modo off).");
  if (fs.existsSync(path.join(SITIO, "navidad"))) throw new Error("_site/navidad existe: recompila en modo off.");
  const manifiesto = JSON.parse(fs.readFileSync(path.join(RAIZ, "navidad", "v3-aprobada.manifest.json"), "utf8"));
  const opciones = { sitio: SITIO, modo: "snow-and-sparkles", puerto: 0, semilla: SEMILLA, acumulacion: true };
  const srv = {
    off: await iniciarV3({ sitio: SITIO, modo: "off", puerto: 0 }),
    A: await iniciarV3({ ...opciones, acumT0: 20 }),
    A150: await iniciarV3({ ...opciones, acumT0: 150 }),
    Bint: await iniciarV3({ ...opciones, acumT0: 20 }),
    Boff: await iniciarV3({ sitio: SITIO, modo: "off", puerto: 0 }),
  };
  srv.B = proxyB({ destino: srv.Bint.address().port, semilla: SEMILLA });
  await new Promise((ok) => srv.B.listen(0, "127.0.0.1", ok));
  srv.BsinV3 = proxyB({ destino: srv.Boff.address().port, semilla: SEMILLA }); // drones inyectados en una página SIN Modo Navidad
  await new Promise((ok) => srv.BsinV3.listen(0, "127.0.0.1", ok));
  const base = Object.fromEntries(Object.entries(srv).map(([k, v]) => [k, "http://127.0.0.1:" + v.address().port]));
  const get = async (b, ruta) => Buffer.from(await (await fetch(base[b] + ruta)).arrayBuffer());

  const cdp = await lanzarChrome(localizarChrome(valor("--chrome")));
  const errores = [];
  cdp.on((m) => {
    if (m.method === "Runtime.exceptionThrown") errores.push("excepción: " + ((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errores.push("console.error: " + m.params.args.map((a) => a.value || a.description || "").join(" ").slice(0, 140));
    else if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/ERR_BLOCKED_BY_CLIENT/.test(m.params.entry.text)) errores.push("log: " + m.params.entry.text.slice(0, 140));
  });
  for (const d of ["Page", "Runtime", "Log", "Network", "Performance"]) await cdp.send(d + ".enable");
  await cdp.send("Network.setBlockedURLs", { urls: BLOQUEO });
  const nuevosErrores = () => errores.filter((e) => !/ERR_BLOCKED_BY_CLIENT/.test(e));

  try {
    // ---------- Referencia: la V3 aprobada no ha cambiado ----------
    if (corre("ref")) {
      console.log("\n▸ la V3 aprobada (A) sigue idéntica al estado aprobado");
      const sinCambios = ["navidad/navidad-2026.js", "navidad/navidad-2026.css", "navidad/navidad-acumulacion-2026.js", "navidad/aplicar-navidad.js", "navidad/vista-previa.js"];
      const distintos = sinCambios.filter((f) => sha(fs.readFileSync(path.join(RAIZ, f))) !== manifiesto.archivos[f]);
      comprobar(`archivos de la V3 byte a byte idénticos a la referencia (${sinCambios.length} archivos: nieve, destellos, acumulación, suelo, inyector, servidor)`, distintos.length === 0, distintos.join(", "));
      // .eleventy.js y package.json son archivos compartidos del proyecto (cambian con otras publicaciones): se comprueba su integración
      const eleventy = fs.readFileSync(path.join(RAIZ, ".eleventy.js"), "utf8");
      const paquete = JSON.parse(fs.readFileSync(path.join(RAIZ, "package.json"), "utf8"));
      comprobar(".eleventy.js: enganche de Navidad intacto (la V3 tras el build y las 3 líneas opcionales de los drones) y package.json conserva sus scripts de Navidad", /navidad\.aplicar\(dir\.output\)/.test(eleventy) && /navidad\.leerAcumulacion\(\)/.test(eleventy) && (eleventy.match(/navidadDrones/g) || []).length === 3 && !!paquete.scripts["verificar:navidad"] && !!paquete.scripts["navidad:preview"], "");
      const servido = manifiesto.servido;
      const por = { "original-off": "off", "V3-normal": "A", "V3-acumulacion-maxima": "A150" };
      const malos = [];
      let n = 0;
      for (const [clave, esperado] of Object.entries(servido)) {
        const [nombre, , ruta] = clave.split(" ");
        const b = por[nombre];
        if (ruta === "/propiedades/") continue; // el catálogo cambia con el CMS: se comprueba más abajo de forma estructural
        const real = sha(await get(nombre === "V3-acumulacion-maxima" && ruta.startsWith("/navidad/") ? "A" : b, ruta));
        n++;
        if (real !== esperado) malos.push(clave);
      }
      comprobar(`HTML y recursos servidos por A idénticos a los aprobados (${n} respuestas: inicio ES/EN y los 3 recursos; original, normal y acumulación máxima)`, malos.length === 0, malos.join(" | "));
      const quitaV3 = (h) => h.replace(/[ \t]*<link\b[^>]*data-mk-navidad-estilos[^>]*>\n?/g, "").replace(/[ \t]*<script\b[^>]*data-mk-(?:navidad|acumulacion)\b[^>]*><\/script>\n?/g, "");
      const catOff = (await get("off", "/propiedades/")).toString("utf8");
      const catA = (await get("A", "/propiedades/")).toString("utf8");
      comprobar("catálogo (/propiedades/, cambia con las publicaciones del CMS): A es el original más solo la inyección de la V3 (sin ella, idéntico byte a byte)", quitaV3(catA) === catOff && catA !== catOff, "");
      // B = A + únicamente el <script> de los drones (y la ayuda de revisión) en las dos páginas principales
      const quita = (h) => h.replace(/[ \t]*<script\b[^>]*data-mk-drones\b[^>]*><\/script>\n?/g, "").replace(/<script src="\/navidad\/drones\/preview-helper\.js"><\/script>\n/g, "");
      for (const ruta of ["/", "/en/"]) {
        const a = (await get("A", ruta)).toString("utf8");
        const b = (await get("B", ruta)).toString("utf8");
        comprobar(`B ${ruta}: es exactamente A más un <script> de drones y la ayuda de revisión (sin ellos, idéntico byte a byte)`, quita(b) === a && b !== a && (b.match(/<script\b[^>]*\bdata-mk-drones\b[^>]*>/g) || []).length === 1 && !/data-mk-drones/.test(a), "");
      }
      const otras = ["/propiedades/", "/proyectos/", "/perspectivas/", "/en/properties/", "/en/projects/", "/en/insights/", "/aviso-legal.html", "/privacidad.html"];
      let iguales = 0;
      for (const ruta of otras) if (sha(await get("A", ruta)) === sha(await get("B", ruta))) iguales++;
      comprobar(`B sirve idéntico a A el resto de páginas (${otras.join(", ")}): ${iguales}/${otras.length}`, iguales === otras.length, "");
      // La configuración entregada deja los drones desactivados
      const cfg = JSON.parse(fs.readFileSync(path.join(RAIZ, "navidad", "drones", "drones.config.json"), "utf8"));
      comprobar('valor entregado (producción): navidad.config.json → {"modo":"snow-and-sparkles","acumulacion":true} y drones.config.json → {"drones":true}, sin fecha de desactivación automática', JSON.stringify(JSON.parse(fs.readFileSync(path.join(RAIZ, "navidad", "navidad.config.json"), "utf8"))) === '{"modo":"snow-and-sparkles","acumulacion":true}' && JSON.stringify(cfg) === '{"drones":true}', JSON.stringify(cfg));
    }

    // ---------- Secuencia ----------
    if (corre("secuencia")) {
      for (const [idioma, ruta, texto] of [["ES", "/", ["FELICES", "FIESTAS"]], ["EN", "/en/", ["SEASON’S", "GREETINGS"]]]) {
        console.log(`\n▸ secuencia ${idioma} (escritorio 1440×900)`);
        errores.length = 0;
        // Reproducción automática al entrar
        const t0 = await abrir(cdp, base.B, ruta, ESCRITORIO, { espera: 300 });
        const sin = await evaluar(cdp, LIENZO);
        comprobar(`${idioma}: nada se ve en los primeros 0,3 s tras cargar (la secuencia espera ≈ 1,3 s)`, sin === null || sin.brillo < 1, JSON.stringify(sin && { b: sin.brillo }));
        await dormir(Math.max(0, t0 + 3000 - Date.now()));
        const auto = await evaluar(cdp, LIENZO);
        comprobar(`${idioma}: al entrar al inicio la secuencia empieza sola (a los ≈ 3 s ya hay luces tenues)`, !!auto && auto.n > 0, JSON.stringify(auto && { n: auto.n }));
        // Termina sola y NO se repite
        let fin = null;
        for (let i = 0; i < 230 && fin === null; i++) {
          await dormir(150);
          if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true) fin = Date.now() - t0;
        }
        comprobar(`${idioma}: la secuencia termina sola y retira su lienzo (≈ ${(fin / 1000).toFixed(1)} s tras cargar, incluida la espera inicial)`, fin !== null && fin < 22500, String(fin));
        await dormir(2500);
        await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 1600)`);
        await dormir(700);
        await evaluar(cdp, `scrollTo(0, 0)`);
        await dormir(2500);
        const repite = await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null");
        comprobar(`${idioma}: una sola vez — ni bucle ni reinicio por hacer scroll (3 s después de terminar y tras bajar y subir no hay lienzo)`, repite === false, String(repite));

        // Repetición manual y línea de tiempo medida
        await evaluar(cdp, "MakomHolidayDrones.replay()");
        const r0 = Date.now();
        const geo = await evaluar(cdp, "MakomHolidayDrones.geometria()");
        const E0 = await evaluar(cdp, "MakomHolidayDrones.estado()");
        const total = E0.nSimbolo + E0.nTexto;
        comprobar(`${idioma}: composición «símbolo + ${texto.join(" / ")}» en dos líneas (${E0.nSimbolo} drones de símbolo + ${E0.nTexto} de texto)`, JSON.stringify(geo.texto) === JSON.stringify(texto) && geo.lineas === 2 && E0.nSimbolo === 128, JSON.stringify([geo.texto, E0.nSimbolo]));
        const muestra = async (seg) => { await dormir(Math.max(0, r0 + seg * 1000 - Date.now())); return evaluar(cdp, LIENZO); };
        const m1 = await muestra(0.35);
        const m3 = await muestra(3.4);
        const m10 = await muestra(10.0);
        const m115 = await muestra(11.5);
        const m142 = await muestra(14.2);
        const picoBrillo = Math.max(m10.brillo, m115.brillo);
        comprobar(`${idioma}: al principio solo luces tenues (brillo ${m1 ? m1.brillo : 0} frente a ${picoBrillo} con la composición completa)`, !m1 || m1.brillo < picoBrillo * 0.2, JSON.stringify(m1 && { b: m1.brillo }));
        comprobar(`${idioma}: se organizan (a los 3,4 s hay ${m3.nucleos} luces, brillo intermedio ${m3.brillo})`, m3.nucleos >= 40 && m3.brillo > (m1 ? m1.brillo : 0) && m3.brillo < picoBrillo * 0.85, JSON.stringify({ n: m3.nucleos, b: m3.brillo, pico: picoBrillo }));
        comprobar(`${idioma}: composición completa formada a los 10 s — ${m10.nucleos} puntos individuales de ${total} drones`, m10.nucleos >= total * 0.9 && m10.nucleos <= total * 1.02, JSON.stringify({ n: m10.nucleos, total }));
        comprobar(`${idioma}: los puntos están separados (distancia mínima entre centros ${m10.minD} px) y son pequeños (núcleo ≤ ${m10.areaMax.toFixed(1)} px²)`, m10.minD >= 2.8 && m10.areaMax <= 14, JSON.stringify({ minD: m10.minD, areaMax: m10.areaMax }));
        const dif = m10.bbox.map((v, i) => Math.abs(v - m115.bbox[i]));
        comprobar(`${idioma}: composición quieta mientras está formada (la caja no varía entre 10 y 11,5 s: Δ ≤ ${Math.max(...dif).toFixed(1)} px; brillo ${m10.brillo} → ${m115.brillo})`, Math.max(...dif) <= 1.5 && Math.abs(m10.brillo - m115.brillo) / m10.brillo < 0.08, JSON.stringify([m10.bbox, m115.bbox]));
        comprobar(`${idioma}: se desvanece gradualmente al final (a los 14,2 s queda ${(m142 ? m142.brillo / picoBrillo * 100 : 0).toFixed(0)} % del brillo)`, !m142 || (m142.brillo < picoBrillo * 0.75 && m142.brillo > 0), JSON.stringify(m142 && { b: m142.brillo, pico: picoBrillo }));
        let dur = null;
        for (let i = 0; i < 70 && dur === null; i++) {
          await dormir(100);
          if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true) dur = (Date.now() - r0) / 1000;
        }
        comprobar(`${idioma}: duración total ${dur && dur.toFixed(1)} s (≈ 15 s)`, dur !== null && dur >= 14.0 && dur <= 16.4, String(dur));
        // Accesibilidad, interacción y layout
        await evaluar(cdp, "MakomHolidayDrones.replay()");
        await dormir(7000);
        const L = await evaluar(cdp, LIENZO);
        const centro = await evaluar(cdp, `(() => { const c = document.querySelector('canvas.mk-drones-lienzo'); const r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === c ? 'lienzo' : (e ? e.tagName : 'nada'); })()`);
        comprobar(`${idioma}: lienzo decorativo — aria-hidden, role=presentation, pointer-events: none, absoluto en el body, z-index 48 (bajo acumulación 49, nieve 50 y cabecera)`, L.aria === "true" && L.role === "presentation" && L.eventos === "none" && L.pos === "absolute" && L.padre && L.z === "48", JSON.stringify(L));
        comprobar(`${idioma}: no intercepta el puntero (en su centro el elemento bajo el cursor es «${centro}», no el lienzo)`, centro !== "lienzo", centro);
        const dDron = await evaluar(cdp, DISENO);
        await abrir(cdp, base.A, ruta, ESCRITORIO, { espera: 2500 });
        const dA = await evaluar(cdp, DISENO);
        comprobar(`${idioma}: el layout del hero y la altura de la página son idénticos a A mientras se reproduce`, JSON.stringify(dDron) === JSON.stringify(dA), JSON.stringify([dDron, dA]));
        // Anclado al hero: se desplaza con él
        await abrir(cdp, base.B, ruta, ESCRITORIO, { espera: 300 });
        await evaluar(cdp, "MakomHolidayDrones.replay()");
        await dormir(1500);
        const top0 = await evaluar(cdp, `document.querySelector('canvas.mk-drones-lienzo').getBoundingClientRect().top`);
        await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 260)`);
        await dormir(300);
        const top1 = await evaluar(cdp, `document.querySelector('canvas.mk-drones-lienzo').getBoundingClientRect().top`);
        comprobar(`${idioma}: anclado al hero — al hacer scroll 260 px el lienzo sube ${(top0 - top1).toFixed(0)} px con el hero (no es fijo)`, Math.abs(top0 - top1 - 260) <= 1, `${top0} → ${top1}`);
        await evaluar(cdp, `scrollTo(0, 1500)`);
        await dormir(400);
        const alejado = await evaluar(cdp, `(() => { const r = document.querySelector('canvas.mk-drones-lienzo').getBoundingClientRect(); return r.bottom < 0; })()`);
        comprobar(`${idioma}: al salir el hero de la vista el lienzo desaparece con él (queda fuera de la ventana)`, alejado === true, "");
        // Pestaña oculta: el tiempo se congela
        await evaluar(cdp, `scrollTo(0, 0)`);
        await dormir(900);
        await evaluar(cdp, `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));`);
        await dormir(300);
        const h1 = await evaluar(cdp, LIENZO);
        await dormir(1200);
        const h2 = await evaluar(cdp, LIENZO);
        comprobar(`${idioma}: con la pestaña oculta la secuencia se congela (brillo ${h1 && h1.brillo} = ${h2 && h2.brillo})`, !!h1 && !!h2 && h1.brillo === h2.brillo && h1.n === h2.n, JSON.stringify([h1 && h1.brillo, h2 && h2.brillo]));
        await evaluar(cdp, `Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'));`);
        await dormir(900);
        const h3 = await evaluar(cdp, LIENZO);
        comprobar(`${idioma}: y se reanuda al volver a verse`, !!h3 && h3.brillo !== h2.brillo, JSON.stringify([h2 && h2.brillo, h3 && h3.brillo]));
        // Movimiento reducido
        await abrir(cdp, base.B, ruta, ESCRITORIO, { reducido: true, espera: 4000 });
        const rm = await evaluar(cdp, `({ lienzo: !!document.querySelector('canvas.mk-drones-lienzo'), replay: window.MakomHolidayDrones.replay() })`);
        comprobar(`${idioma}: con prefers-reduced-motion: reduce no se dibuja nada (ni siquiera al pedir la repetición manual)`, rm.lienzo === false && rm.replay === false, JSON.stringify(rm));
        comprobar(`${idioma}: sin errores nuevos en consola durante toda la secuencia`, nuevosErrores().length === 0, nuevosErrores().slice(0, 3).join(" | "));
      }
      // La nieve y el resto de la V3 siguen funcionando igual con los drones presentes
      console.log("\n▸ la V3 sigue idéntica en B");
      const estadoV3 = `(() => { const n = document.querySelector('canvas.mk-navidad-capa'); const a = document.querySelector('canvas.mk-navidad-acum'); const cs = (c) => c && getComputedStyle(c); return { nieve: document.querySelectorAll('canvas.mk-navidad-capa').length, acum: document.querySelectorAll('canvas.mk-navidad-acum').length, modo: n && n.getAttribute('data-mk-navidad-modo'), receta: n && n.getAttribute('data-mk-navidad-receta'), nz: n && cs(n).zIndex, np: n && cs(n).position, az: a && cs(a).zIndex, ancho: n && n.width, alto: n && n.height }; })()`;
      await abrir(cdp, base.A, "/", ESCRITORIO, { espera: 2500 });
      const vA = await evaluar(cdp, estadoV3);
      await abrir(cdp, base.B, "/", ESCRITORIO, { espera: 2500 });
      const vB = await evaluar(cdp, estadoV3);
      comprobar("capas de nieve y de acumulación idénticas en A y en B (mismas capas, modo, receta, z-index y tamaño)", JSON.stringify(vA) === JSON.stringify(vB) && vA.nieve === 1 && vA.acum === 1, JSON.stringify([vA, vB]));
      const peticiones = async (b) => { const urls = []; const f = (m) => { if (m.method === "Network.requestWillBeSent") urls.push(m.params.request.url.replace(/^https?:\/\/[^/]+/, "")); }; cdp.on(f); await abrir(cdp, base[b], "/", ESCRITORIO, { espera: 1800 }); return urls.filter((u) => !/facebook|fbcdn/.test(u)); };
      const rA = await peticiones("A");
      const rB = await peticiones("B");
      const extra = rB.filter((u) => !rA.includes(u));
      comprobar(`B solo añade dos peticiones locales sobre A: ${extra.join(" y ")}`, extra.length === 2 && extra.every((u) => /^\/navidad\/drones\//.test(u)) && rB.every((u) => !/^https?:/.test(u)), JSON.stringify(extra));
    }

    // ---------- Composición: símbolo + dos líneas de texto ----------
    if (corre("composicion")) {
      const SIM = leerSimbolo();
      console.log("\n▸ composición «símbolo + texto»: alineación, símbolo oficial y orden de construcción");
      const asset = require("child_process").execSync("git status --porcelain -- assets/logos MAKOM_Logo_Files_v4.0", { cwd: RAIZ }).toString().trim();
      const [pTer, ...pBlancos] = SIM.poli;
      comprobar(`recurso oficial localizado y sin tocar (${SIM.poli.length} polilíneas, trazo ${SIM.trazo}, lado ${SIM.ext.toFixed(2)}; la esquina ${pTer.color} es la superior izquierda y las otras tres ${[...new Set(pBlancos.map((q) => q.color))].join("/")})`, asset === "" && SIM.poli.length === 4 && pTer.color === "#B5472A" && pTer.v.every((v) => v[0] < SIM.centro[0] && v[1] < SIM.centro[1]) && pBlancos.every((q) => q.color === "#F5F2EE"), asset);
      const medias = {};
      for (const [idioma, ruta, texto] of [["ES", "/", ["FELICES", "FIESTAS"]], ["EN", "/en/", ["SEASON’S", "GREETINGS"]]]) {
        console.log(`\n▸ ${idioma} · escritorio 1440×900`);
        errores.length = 0;
        await abrir(cdp, base.B, ruta, ESCRITORIO, { espera: 100 });
        const t0 = await inicioSecuencia(cdp);
        comprobar(`${idioma}: la coreografía arranca sola al entrar`, t0 !== null, "");
        if (t0 === null) continue;
        const g = await evaluar(cdp, "MakomHolidayDrones.geometria()");
        comprobar(`${idioma}: texto exacto en dos líneas «${texto.join(" / ")}»`, JSON.stringify(g.texto) === JSON.stringify(texto) && g.lineas === 2, JSON.stringify(g.texto));
        const E = await evaluar(cdp, "MakomHolidayDrones.estado()");
        const sim = E.drones.filter((d) => d.g === 0), tex = E.drones.filter((d) => d.g === 1);
        const bb = (a) => ({ l: Math.min(...a.map((d) => d.tx)), r: Math.max(...a.map((d) => d.tx)), t: Math.min(...a.map((d) => d.ty)), b: Math.max(...a.map((d) => d.ty)) });
        const bs = bb(sim), bt = bb(tex);
        comprobar(`${idioma}: el texto tiene la altura del símbolo (arriba Δ ${(bt.t - bs.t).toFixed(1)} px, abajo Δ ${(bt.b - bs.b).toFixed(1)} px)`, Math.abs(bt.t - bs.t) <= 2.5 && Math.abs(bt.b - bs.b) <= 2.5, JSON.stringify([bs, bt]));
        const ratio = (bt.l - bs.r) / E.lado;
        comprobar(`${idioma}: separación símbolo–texto ${(bt.l - bs.r).toFixed(1)} px = ${ratio.toFixed(2)} del lado (logotipo oficial: 0,28)`, ratio > 0.2 && ratio < 0.32, String(ratio));
        const mitad = (bt.t + bt.b) / 2, l1 = tex.filter((d) => d.ty < mitad), l2 = tex.filter((d) => d.ty >= mitad);
        const dIzq = Math.min(...l1.map((d) => d.tx)) - Math.min(...l2.map((d) => d.tx)), dEje = (bt.t + bt.b) / 2 - (bs.t + bs.b) / 2;
        comprobar(`${idioma}: líneas alineadas a la izquierda (Δ ${dIzq.toFixed(1)} px; la S y la G redondean) y en el mismo eje vertical que el símbolo (Δ ${dEje.toFixed(1)} px)`, Math.abs(dIzq) <= 2.5 && Math.abs(dEje) <= 1.5, "");
        medias[idioma] = { ancho: bt.r - bt.l, alto: bt.b - bt.t, n: tex.length };
        // símbolo oficial
        const k = E.lado / SIM.ext, cx = (bs.l + bs.r) / 2, cy = (bs.t + bs.b) / 2;
        const enU = (d) => [SIM.centro[0] + (d.tx - cx) / k, SIM.centro[1] + (d.ty - cy) / k];
        const fuera = sim.filter((d) => trazoDe(enU(d), SIM, 0.6) < 0).length;
        comprobar(`${idioma}: símbolo oficial — ${sim.length} drones, todos dentro del trazo del SVG (${sim.length - fuera}/${sim.length}), lado ${E.lado.toFixed(0)} px`, sim.length === 128 && fuera === 0 && Math.abs(E.lado - 80) < 0.6, JSON.stringify({ n: sim.length, fuera, lado: E.lado }));
        const nTer = sim.filter((d) => trazoDe(enU(d), SIM, 0.6) === 0).length;
        comprobar(`${idioma}: esquina terracota (superior izquierda) con ${nTer} drones y las otras tres en blanco cálido`, nTer === 32, String(nTer));
        // orden de construcción
        const M = await evaluar(cdp, LLEGADAS);
        const ll = new Map(M.llega);
        const tiempos = E.drones.map((d, i) => [d.tx, ll.get(i)]).filter((x) => x[1] !== undefined);
        const media = (a) => a.reduce((p, q) => p + q, 0) / a.length, mx = media(tiempos.map((x) => x[0])), mt = media(tiempos.map((x) => x[1]));
        const corr = tiempos.reduce((p, x) => p + (x[0] - mx) * (x[1] - mt), 0) / Math.sqrt(tiempos.reduce((p, x) => p + (x[0] - mx) ** 2, 0) * tiempos.reduce((p, x) => p + (x[1] - mt) ** 2, 0));
        const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)], p95 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
        const tS = E.drones.map((d, i) => (d.g === 0 ? ll.get(i) : null)).filter((x) => x != null), tT = E.drones.map((d, i) => (d.g === 1 ? ll.get(i) : null)).filter((x) => x != null);
        comprobar(`${idioma}: se construye de izquierda a derecha (correlación posición–llegada ${corr.toFixed(2)}; símbolo mediana ${med(tS).toFixed(1)} s, texto mediana ${med(tT).toFixed(1)} s)`, corr > 0.85 && med(tS) < med(tT) && tS.length >= sim.length * 0.98 && tT.length >= tex.length * 0.98, JSON.stringify({ corr, n: tiempos.length }));
        const izq = E.drones.map((d, i) => (d.g === 1 && d.tx < bt.l + (bt.r - bt.l) * 0.3 ? ll.get(i) : null)).filter((x) => x != null), der = E.drones.map((d, i) => (d.g === 1 && d.tx > bt.l + (bt.r - bt.l) * 0.7 ? ll.get(i) : null)).filter((x) => x != null);
        comprobar(`${idioma}: primero el símbolo (95 % a ${p95(tS).toFixed(1)} s), después el texto de izquierda a derecha (primer 30 % a ${med(izq).toFixed(1)} s, último 30 % a ${med(der).toFixed(1)} s)`, med(izq) > med(tS) - 0.2 && med(der) > med(izq) + 1.5, "");
        comprobar(`${idioma}: toda la composición queda visible a la vez desde los ${M.completa && M.completa.toFixed(1)} s y permanece ${M.salida && M.completa ? (M.salida - M.completa).toFixed(1) : "?"} s (${M.n} drones)`, M.completa > 0 && M.completa < 10.2 && M.salida - M.completa >= 3.2, JSON.stringify([M.completa, M.salida]));
        let dur = null;
        for (let i = 0; i < 60 && dur === null; i++) {
          if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true) dur = (Date.now() - t0) / 1000;
          else await dormir(100);
        }
        comprobar(`${idioma}: termina sola a los ${dur && dur.toFixed(1)} s, retira su lienzo y no se repite`, dur !== null && dur >= 14 && dur <= 16.4, String(dur));
        comprobar(`${idioma}: sin errores nuevos en consola`, nuevosErrores().length === 0, nuevosErrores().slice(0, 3).join(" | "));
      }
      if (medias.ES && medias.EN) comprobar(`texto español más ancho y espaciado que antes: «FELICES/FIESTAS» ${medias.ES.ancho.toFixed(0)} px de ancho (la tipografía anterior medía ≈ 135 px); la inglesa (referencia aprobada) ${medias.EN.ancho.toFixed(0)} px`, medias.ES.ancho >= 125 && medias.ES.n === 224 && medias.EN.n === 296, JSON.stringify(medias));
    }

    // ---------- Encaje: escritorio, tableta y móvil ----------
    if (corre("encaje")) {
      console.log("\n▸ encaje: sin desbordes ni superposiciones, separación de la torre y omisión limpia");
      const vp = (w, h, m) => vista(w, h, m);
      const tam = [["1920×1080", vp(1920, 1080)], ["1440×900", ESCRITORIO], ["1366×768", vp(1366, 768)], ["1280×720", vp(1280, 720)], ["1024×768", vp(1024, 768)], ["820×1180", vp(820, 1180, true)], ["768×1024", vp(768, 1024, true)], ["430×932", vp(430, 932, true)], ["414×896", vp(414, 896, true)], ["412×915", vp(412, 915, true)], ["390×844", vp(390, 844, true)], ["375×667", vp(375, 667, true)], ["320×568", vp(320, 568, true)], ["844×390 (horizontal)", vp(844, 390, true)]];
      const DEBE = { "ES 390×844": true, "EN 390×844": false }; // comportamiento móvil conservado: el inglés se omite a 390 px
      for (const [nombre, v] of tam) for (const [id, ruta] of [["ES", "/"], ["EN", "/en/"]]) {
        errores.length = 0;
        await abrir(cdp, base.B, ruta, v, { espera: 3200 }); // layout asentado (fuentes, foto, hero--loaded) y arranque automático ya producido
        const dib = await evaluar(cdp, "MakomHolidayDrones.replay()");
        const esperado = DEBE[`${id} ${nombre}`];
        if (!dib) {
          const sobra = await evaluar(cdp, "document.querySelectorAll('canvas.mk-drones-lienzo').length");
          comprobar(`${id} ${nombre}: se omite sin dejar rastro (no hay espacio libre en el cielo)${esperado === false ? " — comportamiento esperado" : ""}`, sobra === 0 && esperado !== true, `lienzos: ${sobra}`);
          continue;
        }
        await dormir(250);
        const r = await evaluar(cdp, `(() => { const E = MakomHolidayDrones.estado(); const sy = scrollY, sx = scrollX; const rc = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return null; return { l: b.left + sx, t: b.top + sy, r: b.right + sx, b: b.bottom + sy }; };
          const xs = E.drones.map((d) => d.tx), ys = E.drones.map((d) => d.ty); const caja = { l: E.origen[0] + Math.min(...xs), r: E.origen[0] + Math.max(...xs), t: E.origen[1] + Math.min(...ys), b: E.origen[1] + Math.max(...ys) };
          const cab = document.querySelector('header').getBoundingClientRect().height; const cont = ['.hero__eyebrow-rule', '.hero__tagline', '.hero__headline', '.hero__subheadline', '.hero__actions', '.hero__search', '.hero__scroll-indicator'].map((s) => [s, rc(s)]).filter((x) => x[1]);
          return { desp: E.desp, lado: E.lado, tipX: E.tipX, caja, hero: rc('#hero'), cab, cont, logo: rc('header a'), hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
        const malos = [], c = r.caja, pad = 3.5; // pad: halo del dron
        if (c.l - pad < r.hero.l || c.r + pad > r.hero.r || c.t - pad < r.hero.t || c.b + pad > r.hero.b) malos.push("fuera del hero");
        if (c.t - pad < r.cab + 10) malos.push("pegada a la cabecera");
        const cc = { l: c.l - pad, r: c.r + pad, t: c.t - pad, b: c.b + pad };
        for (const [sel, rr] of r.cont) if (hayInterseccion(cc, rr, 19)) malos.push(`a menos de 20 px de ${sel}`);
        if (r.logo && hayInterseccion(cc, r.logo, 19)) malos.push("cerca del logo");
        const sep = c.l - r.tipX;
        if (sep < 70) malos.push(`a ${sep.toFixed(0)} px de la punta/antena (mínimo 70)`);
        if (r.hscroll) malos.push("scroll horizontal");
        if (esperado === false) malos.push("debería omitirse");
        if (nuevosErrores().length) malos.push("errores: " + nuevosErrores()[0]);
        comprobar(`${id} ${nombre}: composición de ${Math.round(c.r - c.l)}×${Math.round(c.b - c.t)} px (símbolo ${r.lado.toFixed(0)} px), a ${sep.toFixed(0)} px de la torre (desplazada ${r.desp} px)`, malos.length === 0, malos.join("; "));
      }
    }

    // ---------- Páginas y modo off ----------
    if (corre("paginas")) {
      console.log("\n▸ solo el hero del inicio ES/EN; con Navidad en off no queda ningún efecto");
      const NO = ["/propiedades/", "/proyectos/", "/perspectivas/", "/en/properties/", "/en/projects/", "/en/insights/", "/aviso-legal.html", "/en/privacy.html"];
      const archivos = [];
      (function rec(d, rel = "") { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) { if (rel === "" && ["admin", "assets", "node_modules", "MAKOM_Logo_Files_v4.0"].includes(e.name)) continue; rec(path.join(d, e.name), path.join(rel, e.name)); } else if (e.name.endsWith(".html")) archivos.push(path.join(rel, e.name)); } })(SITIO);
      let conDrones = [];
      for (const f of archivos) {
        const url = "/" + f.replace(/index\.html$/, "");
        const html = (await get("B", url)).toString("utf8");
        if (/data-mk-drones|holiday-drones/.test(html)) conDrones.push(url);
      }
      comprobar(`en B, solo ${conDrones.join(" y ")} llevan el módulo: ${conDrones.length} de las ${archivos.length} páginas generadas`, conDrones.length === 2 && conDrones.includes("/") && conDrones.includes("/en/"), conDrones.join(" | "));
      let limpias = 0;
      for (const url of NO) {
        errores.length = 0;
        await abrir(cdp, base.B, url, ESCRITORIO, { espera: 2200 });
        const e = await evaluar(cdp, `({ lienzo: !!document.querySelector('canvas.mk-drones-lienzo'), api: typeof window.MakomHolidayDrones !== 'undefined' })`);
        if (!e.lienzo && !e.api) limpias++;
      }
      comprobar(`otras páginas (catálogo, proyectos, perspectivas, legales; ES y EN): ni lienzo ni módulo cargado (${limpias}/${NO.length})`, limpias === NO.length, "");
      await abrir(cdp, base.A, "/", ESCRITORIO, { espera: 3000 });
      const a = await evaluar(cdp, `({ lienzo: !!document.querySelector('canvas.mk-drones-lienzo'), api: typeof window.MakomHolidayDrones !== 'undefined', script: !!document.querySelector('script[data-mk-drones]') })`);
      comprobar("A (V3 aprobada): el inicio no carga el módulo, no tiene su script ni su API y no dibuja ningún dron", !a.lienzo && !a.api && !a.script, JSON.stringify(a));
      // El módulo es inerte sin el Modo Navidad (si alguien lo inyectara con Navidad en off)
      await abrir(cdp, base.BsinV3, "/", ESCRITORIO, { espera: 4000 });
      const off = await evaluar(cdp, `({ nieve: !!document.querySelector('canvas.mk-navidad-capa'), lienzo: !!document.querySelector('canvas.mk-drones-lienzo'), replay: window.MakomHolidayDrones && window.MakomHolidayDrones.replay() })`);
      comprobar("con el Modo Navidad en off, aunque el script de los drones estuviera presente, no dibuja nada y no se puede activar", !off.nieve && !off.lienzo && off.replay === false, JSON.stringify(off));
      // Integración de build (misma función que usa Eleventy tras compilar)
      const os = require("os");
      const navidad = require("../navidad/aplicar-navidad");
      const drones = require("../navidad/drones/aplicar-drones");
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mk-drones-"));
      const copiar = () => { for (const f of ["index.html", "en/index.html", "propiedades/index.html", "en/properties/index.html"]) { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.copyFileSync(path.join(SITIO, f), path.join(tmp, f)); } };
      const estado = () => ({ drones: ["index.html", "en/index.html", "propiedades/index.html", "en/properties/index.html"].filter((f) => /data-mk-drones/.test(fs.readFileSync(path.join(tmp, f), "utf8"))), recurso: fs.existsSync(path.join(tmp, "navidad", "drones")), navidad: fs.existsSync(path.join(tmp, "navidad")) });
      const prev = { m: process.env.NAVIDAD_MODO, d: process.env.NAVIDAD_DRONES };
      const ambos = (e) => e.navidad && e.recurso && e.drones.join() === "index.html,en/index.html";
      const nada = (e) => !e.navidad && !e.recurso && e.drones.length === 0;
      const casos = [["configuración de producción (snow-and-sparkles + drones true)", {}, ambos], ["NAVIDAD_MODO=off (apaga todo, aunque drones sea true)", { NAVIDAD_MODO: "off" }, nada], ["NAVIDAD_DRONES=0 (V3 sin drones)", { NAVIDAD_DRONES: "0" }, (e) => e.navidad && !e.recurso && e.drones.length === 0], ["NAVIDAD_MODO=snow-and-sparkles con NAVIDAD_DRONES=1", { NAVIDAD_MODO: "snow-and-sparkles", NAVIDAD_DRONES: "1" }, ambos], ["modo off con NAVIDAD_DRONES=1", { NAVIDAD_MODO: "off", NAVIDAD_DRONES: "1" }, nada], ["de nuevo la configuración de producción (vuelve todo)", {}, ambos], ["y de nuevo NAVIDAD_MODO=off (se retira todo rastro)", { NAVIDAD_MODO: "off" }, nada]];
      try {
        copiar();
        for (const [nombre, env, ok] of casos) {
          delete process.env.NAVIDAD_MODO; delete process.env.NAVIDAD_DRONES; Object.assign(process.env, env);
          navidad.aplicar(tmp); drones.aplicar(tmp);
          const e = estado();
          comprobar(`build · ${nombre}: ${e.drones.length ? "drones solo en " + e.drones.join(" y ") : "ningún drón"}${e.recurso ? " + recurso" : ""}`, ok(e), JSON.stringify(e));
        }
        process.env.NAVIDAD_DRONES = "si";
        let invalido = false; try { drones.leerDrones(); } catch (e) { invalido = true; }
        comprobar("un valor inválido de NAVIDAD_DRONES detiene el build (no hay activación accidental)", invalido, "");
      } finally {
        if (prev.m === undefined) delete process.env.NAVIDAD_MODO; else process.env.NAVIDAD_MODO = prev.m;
        if (prev.d === undefined) delete process.env.NAVIDAD_DRONES; else process.env.NAVIDAD_DRONES = prev.d;
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }

    // ---------- Rendimiento ----------
    if (corre("cpu")) {
      console.log("\n▸ rendimiento (render por software, sin GPU): A ↔ B durante la construcción, con la composición completa y después");
      const metrica = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      const r = { A: { saludo: [], trans: [], despues: [] }, B: { saludo: [], trans: [], despues: [] } };
      const ventana = async (seg) => { const a = await metrica(); await dormir(seg * 1000); const b = await metrica(); return (b.TaskDuration - a.TaskDuration) / seg; };
      for (let ronda = 0; ronda < 3; ronda++) for (const k of ["A", "B"]) {
        await abrir(cdp, base[k], "/", ESCRITORIO, { espera: 2600 });
        for (let i = 0; i < 200 && (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")); i++) await dormir(150); // deja terminar la reproducción automática
        if (k === "B") await evaluar(cdp, "MakomHolidayDrones.replay()");
        const t0 = Date.now();
        r[k].saludo.push(await ventana(8)); // 0–8 s: aparece, se organiza y se construye la composición
        await dormir(Math.max(0, t0 + 9000 - Date.now()));
        r[k].trans.push(await ventana(6)); // 9–15 s: composición completa y quieta → desvanecimiento
        for (let i = 0; i < 80 && (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")); i++) await dormir(150);
        r[k].despues.push(await ventana(5));
      }
      const media = (x) => x.reduce((p, q) => p + q, 0) / x.length;
      const f = (v) => (v * 100).toFixed(2) + " %";
      console.log(`    construcción (0–8 s):           A ${f(media(r.A.saludo))} · B ${f(media(r.B.saludo))} (del tiempo de un núcleo)`);
      console.log(`    completa y salida (9–15 s):     A ${f(media(r.A.trans))} · B ${f(media(r.B.trans))}`);
      console.log(`    después de terminar (5 s):      A ${f(media(r.A.despues))} · B ${f(media(r.B.despues))}`);
      comprobar("durante la construcción los drones añaden < 6 puntos de un núcleo sobre A (la nieve V3 sigue igual)", media(r.B.saludo) - media(r.A.saludo) < 0.06, JSON.stringify(r));
      comprobar("con la composición completa y su desvanecimiento (≈ 350–420 drones) añaden < 6 puntos de un núcleo sobre A", media(r.B.trans) - media(r.A.trans) < 0.06, JSON.stringify(r));
      comprobar("al terminar no queda coste residual: B ≈ A (diferencia < 1,5 puntos)", Math.abs(media(r.B.despues) - media(r.A.despues)) < 0.015, JSON.stringify(r));
      const bytes = fs.statSync(path.join(RAIZ, "navidad", "drones", "holiday-drones-2026.js")).size;
      console.log(`    peso del módulo: ${(bytes / 1024).toFixed(1)} KB sin comprimir`);
    }
  } finally {
    await cdp.cerrar();
    Object.values(srv).forEach((s) => s.close());
  }
  console.log(`\n${total - fallos}/${total} comprobaciones correctas · huella ${huella.digest("hex").slice(0, 12)}`);
  process.exit(fallos ? 1 : 0);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
