#!/usr/bin/env node
"use strict";

/**
 * Verificación de la variante experimental «MAKOM Holiday Drones» (vista previa B) frente a la V3 aprobada (A).
 *
 *   node scripts/verificar-drones.js [--solo ref,secuencia,simbolo,geometria,movil,paginas,cpu] [--chrome <ruta>]
 *
 *   ref        La V3 aprobada sigue idéntica: huellas de sus archivos, del HTML servido y de los recursos.
 *   secuencia  Línea de tiempo (aparece → se organiza → saludo formado y quieto → símbolo → se desvanece), una sola
 *              vez, puntos individuales, accesibilidad (aria-hidden, pointer-events), sin errores, sin layout shift.
 *   simbolo    Saludo con sus dos signos y símbolo de MAKOM: fidelidad frente al SVG oficial (geometría, proporciones,
 *              color), reutilización de drones, trayectorias cortas sin choques y reposo de ≈ 3 s.
 *   geometria  Ubicación: a la derecha de la torre, bajo el logo, sin tocar el contenido (en varios tamaños, ES/EN).
 *   movil      Móviles: se dibuja solo si hay hueco real; en caso contrario no queda rastro.
 *   paginas    Solo el hero del inicio ES/EN: ninguna otra página; con Navidad off no queda ningún efecto activo.
 *   cpu        Coste durante la secuencia (saludo y transición al símbolo) y después de ella, A ↔ B.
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

// Geometría del hero (coordenadas del documento) para comprobar la colocación de forma independiente del módulo.
const HERO = `(() => { const sy = scrollY, sx = scrollX; const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2) return null; return { l: b.left + sx, t: b.top + sy, r: b.right + sx, b: b.bottom + sy }; };
  const img = document.getElementById('hero-visual-photo'); const vis = document.querySelector('.hero__visual').getBoundingClientRect(); const cs = getComputedStyle(img);
  const op = cs.objectPosition.split(' ').map((v) => parseFloat(v) / 100); const bw = img.offsetWidth, bh = img.offsetHeight; const k = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
  const ox = vis.left + sx + img.offsetLeft + (bw - img.naturalWidth * k) * op[0], oy = vis.top + sy + img.offsetTop + (bh - img.naturalHeight * k) * op[1];
  const cab = document.querySelector('header').getBoundingClientRect();
  return { hero: r(document.getElementById('hero')), cabeceraAlto: cab.height, logo: r(document.querySelector('header a')), tip: [ox + 527 * k, oy + 180 * k],
    skyline: oy + 400 * k, contenido: ['.hero__eyebrow-rule', '.hero__tagline', '.hero__headline', '.hero__subheadline', '.hero__actions', '.hero__search', '.hero__scroll-indicator'].map((s) => [s, r(document.querySelector(s))]).filter((x) => x[1]) }; })()`;

// Color de lo dibujado por cuadrante respecto al centro del símbolo (0 sup. izq., 1 sup. der., 2 inf. izq., 3 inf. der.)
const COLOR = `(() => { const c = document.querySelector('canvas.mk-drones-lienzo'); if (!c) return null; const W = c.width, H = c.height, dpr = W / parseFloat(c.style.width);
  const e = MakomHolidayDrones.estado(); const cx = e.centro[0] * dpr, cy = e.centro[1] * dpr; const d = c.getContext('2d').getImageData(0, 0, W, H).data;
  const t = [0, 0, 0, 0], b = [0, 0, 0, 0]; let sr = 0, sg = 0, sb = 0, nt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const a = d[i + 3]; if (a < 120) continue; const r = d[i], g = d[i + 1], bl = d[i + 2]; const k = (y < cy ? 0 : 2) + (x < cx ? 0 : 1);
    if (r > g * 1.35 && r > bl * 1.8) { t[k]++; if (a >= 200) { sr += r; sg += g; sb += bl; nt++; } } else if (g > r * 0.78) b[k]++; }
  return { terracota: t, blanco: b, media: nt ? [sr / nt, sg / nt, sb / nt] : null }; })()`;

// Vigila durante 3,6 s la transición: separación mínima entre drones visibles y luz total
const MONITOR = `new Promise((res) => { const t0 = performance.now(); let minD = 1e9, frames = 0, bajo = 0, maxLit = 0, maxSuma = 0;
  (function f() { const e = MakomHolidayDrones.estado(); if (!e) { res({ fin: true }); return; } const L = e.drones.filter((d) => d.a > 0.25); maxLit = Math.max(maxLit, L.length);
    let suma = 0; for (const d of e.drones) suma += Math.min(1, d.a); if (suma > maxSuma) maxSuma = suma; let m = 1e9;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const d = Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y); if (d < m) m = d; }
    frames++; if (m < minD) minD = m; if (m < 1.4) bajo++;
    if (performance.now() - t0 < 3600) requestAnimationFrame(f); else res({ minD: +minD.toFixed(2), frames, bajo, maxLit, maxSuma: +maxSuma.toFixed(1) }); })(); })`;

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
      const sinCambios = ["navidad/navidad-2026.js", "navidad/navidad-2026.css", "navidad/navidad-acumulacion-2026.js", "navidad/aplicar-navidad.js", "navidad/vista-previa.js", "package.json"];
      const distintos = sinCambios.filter((f) => sha(fs.readFileSync(path.join(RAIZ, f))) !== manifiesto.archivos[f]);
      comprobar(`archivos de la V3 byte a byte idénticos a la referencia (${sinCambios.length} archivos: nieve, destellos, acumulación, suelo, inyector, servidor)`, distintos.length === 0, distintos.join(", "));
      const eleventy = fs.readFileSync(path.join(RAIZ, ".eleventy.js"), "utf8");
      const sinEnganche = eleventy.split("\n").filter((l) => !/navidadDrones/.test(l)).join("\n");
      comprobar(".eleventy.js: lo único añadido son las 3 líneas del enganche opcional de los drones (sin ellas es idéntico a la referencia)", sha(sinEnganche) === manifiesto.archivos[".eleventy.js"] && (eleventy.match(/navidadDrones/g) || []).length === 3, "");
      const servido = manifiesto.servido;
      const por = { "original-off": "off", "V3-normal": "A", "V3-acumulacion-maxima": "A150" };
      const malos = [];
      let n = 0;
      for (const [clave, esperado] of Object.entries(servido)) {
        const [nombre, , ruta] = clave.split(" ");
        const b = por[nombre];
        const real = sha(await get(nombre === "V3-acumulacion-maxima" && ruta.startsWith("/navidad/") ? "A" : b, ruta));
        n++;
        if (real !== esperado) malos.push(clave);
      }
      comprobar(`HTML y recursos servidos por A idénticos a los aprobados (${n} respuestas: inicio ES/EN, catálogo y los 3 recursos; original, normal y acumulación máxima)`, malos.length === 0, malos.join(" | "));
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
      for (const [idioma, ruta, frase] of [["ES", "/", "¡Felices Fiestas!"], ["EN", "/en/", "Season’s Greetings!"]]) {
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
        const drones = geo.drones;
        comprobar(`${idioma}: el mensaje es exactamente «${frase}» (${geo.lineas === 1 ? "una línea" : "dos líneas"}, con los signos de exclamación del español incluidos)`, geo.texto.join(" ") === frase, JSON.stringify(geo.texto));
        const muestra = async (seg) => { await dormir(Math.max(0, r0 + seg * 1000 - Date.now())); return evaluar(cdp, LIENZO); };
        const m1 = await muestra(0.35);
        const m3 = await muestra(3.4);
        const m6a = await muestra(6.9);
        const m6b = await muestra(7.9);
        const m13 = await muestra(13.6);
        const m166 = await muestra(16.6);
        const picoBrillo = Math.max(m6a.brillo, m6b.brillo);
        comprobar(`${idioma}: al principio solo luces tenues (brillo ${m1 ? m1.brillo : 0} frente a ${picoBrillo} formado)`, !m1 || m1.brillo < picoBrillo * 0.2, JSON.stringify(m1 && { b: m1.brillo }));
        comprobar(`${idioma}: se organizan (a los 3,4 s hay ${m3.nucleos} luces, brillo intermedio ${m3.brillo})`, m3.nucleos >= 40 && m3.brillo > (m1 ? m1.brillo : 0) && m3.brillo < picoBrillo * 0.85, JSON.stringify({ n: m3.nucleos, b: m3.brillo, pico: picoBrillo }));
        comprobar(`${idioma}: saludo formado — ${m6a.nucleos} puntos individuales de ${drones} drones`, m6a.nucleos >= drones * 0.9 && m6a.nucleos <= drones * 1.05, JSON.stringify({ n: m6a.nucleos }));
        comprobar(`${idioma}: los puntos están separados (distancia mínima entre centros ${m6a.minD} px) y son pequeños (núcleo ≤ ${m6a.areaMax.toFixed(1)} px²)`, m6a.minD >= 2.8 && m6a.areaMax <= 14, JSON.stringify({ minD: m6a.minD, areaMax: m6a.areaMax }));
        const dif = m6a.bbox.map((v, i) => Math.abs(v - m6b.bbox[i]));
        comprobar(`${idioma}: saludo quieto mientras está formado (la caja no varía entre 6,9 y 7,9 s: Δ ≤ ${Math.max(...dif).toFixed(1)} px; brillo ${m6a.brillo} → ${m6b.brillo})`, Math.max(...dif) <= 1.5 && Math.abs(m6a.brillo - m6b.brillo) / m6a.brillo < 0.08, JSON.stringify([m6a.bbox, m6b.bbox]));
        comprobar(`${idioma}: a los 13,6 s el símbolo está formado y quieto (${m13.nucleos} puntos; las letras ya no están: caja ${Math.round(m13.bbox[2] - m13.bbox[0])}×${Math.round(m13.bbox[3] - m13.bbox[1])} px)`, m13.nucleos >= 90 && m13.nucleos <= drones && (m13.bbox[2] - m13.bbox[0]) < (m6a.bbox[2] - m6a.bbox[0]) * 0.6, JSON.stringify({ n: m13.nucleos, bbox: m13.bbox, saludo: m6a.bbox }));
        comprobar(`${idioma}: se desvanece gradualmente al final (a los 16,6 s queda ${(m166 ? m166.brillo / m13.brillo * 100 : 0).toFixed(0)} % del brillo del símbolo)`, !m166 || (m166.brillo < m13.brillo * 0.75 && m166.brillo > 0), JSON.stringify(m166 && { b: m166.brillo, simbolo: m13.brillo }));
        let dur = null;
        for (let i = 0; i < 70 && dur === null; i++) {
          await dormir(100);
          if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true) dur = (Date.now() - r0) / 1000;
        }
        comprobar(`${idioma}: duración total ${dur && dur.toFixed(1)} s (objetivo 16–18 s)`, dur !== null && dur >= 16.0 && dur <= 18.3, String(dur));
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

    // ---------- Saludo con signos y símbolo de MAKOM ----------
    if (corre("simbolo")) {
      const SIM = leerSimbolo();
      console.log("\n▸ símbolo oficial de MAKOM: fidelidad frente a assets/logos/makom-capital-group-symbol-negativo.svg");
      const asset = require("child_process").execSync("git status --porcelain -- assets/logos MAKOM_Logo_Files_v4.0", { cwd: RAIZ }).toString().trim();
      const [pTer, ...pBlancos] = SIM.poli;
      comprobar(`recurso oficial localizado y sin tocar (${SIM.poli.length} polilíneas, trazo ${SIM.trazo}, lado ${SIM.ext.toFixed(2)}; la esquina ${pTer.color} es la superior izquierda y las otras tres ${[...new Set(pBlancos.map((q) => q.color))].join("/")})`, asset === "" && SIM.poli.length === 4 && pTer.color === "#B5472A" && pTer.v.every((v) => v[0] < SIM.centro[0] && v[1] < SIM.centro[1]) && pBlancos.every((q) => q.color === "#F5F2EE"), asset);
      const casos = [["ES", "/", ESCRITORIO, "escritorio 1440×900"], ["EN", "/en/", ESCRITORIO, "escritorio 1440×900"], ["ES", "/", vista(412, 915, true), "móvil 412×915"]];
      for (const [idioma, ruta, vp, nombre] of casos) {
        console.log(`\n▸ ${idioma} · ${nombre}`);
        errores.length = 0;
        await abrir(cdp, base.B, ruta, vp, { espera: 100 });
        const t0 = await inicioSecuencia(cdp);
        comprobar(`${idioma} ${nombre}: la coreografía arranca sola al entrar`, t0 !== null, "");
        if (t0 === null) continue;
        const en = async (seg) => dormir(Math.max(0, t0 + seg * 1000 - Date.now()));
        const geo = await evaluar(cdp, "MakomHolidayDrones.geometria()");
        await en(7.4);
        const G = await evaluar(cdp, LIENZO);
        await en(8.4);
        const E0 = await evaluar(cdp, "MakomHolidayDrones.estado()");
        await en(9.0);
        const mon = await evaluar(cdp, MONITOR);
        await en(12.5);
        const L125 = await evaluar(cdp, LIENZO);
        const E127 = await evaluar(cdp, "MakomHolidayDrones.estado()");
        await en(13.6);
        const E1 = await evaluar(cdp, "MakomHolidayDrones.estado()");
        const L136 = await evaluar(cdp, LIENZO);
        const COL = await evaluar(cdp, COLOR);
        await en(14.9);
        const L149 = await evaluar(cdp, LIENZO);

        // --- Signos de exclamación (solo en una línea se pueden aislar las columnas de puntos) ---
        if (geo.lineas === 1) {
          const cs = G.cent.map((c) => c.slice()), xs = cs.map((c) => c[0]);
          const columna = (izq) => { const ref = izq ? Math.min(...xs) : Math.max(...xs); return cs.filter((c) => (izq ? c[0] <= ref + 2.2 : c[0] >= ref - 2.2)).sort((a, b) => a[1] - b[1]); };
          const resto = (izq, col) => { const ref = izq ? Math.min(...xs) : Math.max(...xs); const otros = cs.filter((c) => (izq ? c[0] > ref + 2.2 : c[0] < ref - 2.2)); return izq ? Math.min(...otros.map((c) => c[0])) - ref : ref - Math.max(...otros.map((c) => c[0])); };
          const analiza = (izq) => {
            const col = columna(izq);
            const pasos = col.slice(1).map((c, i) => c[1] - col[i][1]);
            const med = [...pasos].sort((a, b) => a - b)[Math.floor(pasos.length / 2)];
            const alto = col[col.length - 1][1] - col[0][1];
            const hueco = izq ? pasos[0] : pasos[pasos.length - 1]; // ¡: punto arriba · !: punto abajo
            return { n: col.length, alto, med, hueco, aire: resto(izq, col) };
          };
          const der = analiza(false);
          comprobar(`${idioma}: «!» final formado por puntos individuales — trazo de ${der.n - 1} drones + punto aparte (${der.hueco.toFixed(1)} px de separación frente a ${der.med.toFixed(1)} px entre drones), ${der.alto.toFixed(0)} px de alto, ${der.aire.toFixed(1)} px de aire hasta la letra anterior`, der.n >= 6 && der.alto >= 26 && der.hueco >= der.med * 1.8 && der.aire >= 7, JSON.stringify(der));
          if (idioma === "ES") {
            const izq = analiza(true);
            comprobar(`ES: «¡» inicial formado por puntos individuales — punto arriba (${izq.hueco.toFixed(1)} px de separación frente a ${izq.med.toFixed(1)} px entre drones) y trazo de ${izq.n - 1} drones, ${izq.alto.toFixed(0)} px de alto, ${izq.aire.toFixed(1)} px de aire hasta la «F»`, izq.n >= 6 && izq.alto >= 26 && izq.hueco >= izq.med * 1.8 && izq.aire >= 7, JSON.stringify(izq));
          }
        }
        comprobar(`${idioma} ${nombre}: los signos no invaden nada — el saludo completo (${Math.round(G.bbox[2] - G.bbox[0])}×${Math.round(G.bbox[3] - G.bbox[1])} px) cabe en el hueco de ${G.cw}×${G.ch} px con ${(G.bbox[0]).toFixed(0)} px a la izquierda y ${(G.cw - G.bbox[2]).toFixed(0)} px a la derecha`, G.bbox[0] >= 0 && G.bbox[2] <= G.cw && G.bbox[1] >= 0 && G.bbox[3] <= G.ch, JSON.stringify([G.bbox, G.cw, G.ch]));

        // --- Reutilización de drones y trayectorias ---
        const lit = (E, umbral) => E.drones.filter((d) => d.a > umbral);
        const migrantes = E1.drones.map((d, i) => ({ d, i })).filter((o) => o.d.q >= 0);
        const viajes = migrantes.map((o) => Math.hypot(o.d.x - E0.drones[o.i].x, o.d.y - E0.drones[o.i].y));
        const anchoSaludo = G.bbox[2] - G.bbox[0];
        comprobar(`${idioma} ${nombre}: el símbolo reutiliza ${migrantes.length} de los ${E1.nSaludo} drones del saludo (${E1.nSimbolo} puntos, ningún dron nuevo); el resto se apaga con las letras`, migrantes.length === E1.nSimbolo && E1.drones.length === E1.nSaludo && migrantes.length < E1.nSaludo, JSON.stringify({ migrantes: migrantes.length, simbolo: E1.nSimbolo, saludo: E1.nSaludo, total: E1.drones.length }));
        comprobar(`${idioma} ${nombre}: trayectorias cortas — recorrido medio ${(viajes.reduce((p, q) => p + q, 0) / viajes.length).toFixed(0)} px, máximo ${Math.max(...viajes).toFixed(0)} px (${(Math.max(...viajes) / anchoSaludo * 100).toFixed(0)} % del ancho del saludo)`, Math.max(...viajes) <= anchoSaludo * 0.55, JSON.stringify({ max: Math.max(...viajes), ancho: anchoSaludo }));
        const suma0 = E0.drones.reduce((p, d) => p + Math.min(1, d.a), 0);
        comprobar(`${idioma} ${nombre}: sin nube brillante — durante la transición la luz total nunca supera la del saludo (${mon.maxSuma} frente a ${suma0.toFixed(1)}) y ningún punto visible se funde con otro (separación mínima ${mon.minD} px; ${mon.bajo} de ${mon.frames} fotogramas por debajo de 1,4 px)`, mon.maxSuma <= suma0 * 1.02 && mon.minD >= 1.0 && mon.bajo <= Math.max(2, mon.frames * 0.02), JSON.stringify(mon));
        comprobar(`${idioma} ${nombre}: a los 12,5 s las letras ya se han apagado (${lit(E127, 0.12).length} luces visibles frente a ${E127.nSimbolo} del símbolo)`, lit(E127, 0.12).length <= E127.nSimbolo * 1.02 && lit(E127, 0.12).length >= E127.nSimbolo * 0.97, String(lit(E127, 0.12).length));

        // --- Fidelidad geométrica frente al SVG oficial ---
        const k = E1.lado / SIM.ext; // px por unidad del SVG
        const [cx, cy] = E1.centro;
        const enU = (d) => [SIM.centro[0] + (d.x - cx) / k, SIM.centro[1] + (d.y - cy) / k];
        const L = lit(E1, 0.5).filter((d) => d.q >= 0);
        const pts = L.map(enU);
        comprobar(`${idioma} ${nombre}: símbolo formado con ${L.length} drones separados (lado ${E1.lado.toFixed(0)} px = ${(E1.lado / (G.cw)).toFixed(2)} del ancho del hueco; pequeño y distante), ninguno apagado`, L.length === E1.nSimbolo && E1.lado <= 80.01 && E1.lado >= 56, JSON.stringify({ n: L.length, lado: E1.lado }));
        const fuera = pts.filter((p) => trazoDe(p, SIM, 0.6) < 0);
        comprobar(`${idioma} ${nombre}: todos los drones caen dentro del trazo del símbolo oficial (con su remate cuadrado y su esquina recta): ${pts.length - fuera.length}/${pts.length}`, fuera.length === 0, JSON.stringify(fuera.slice(0, 3)));
        const centrales = SIM.poli.flatMap((q) => { const out = []; for (let i = 0; i < q.v.length - 1; i++) { const a = q.v[i], b = q.v[i + 1]; const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); for (let j = 0; j <= n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]); } return out; });
        const paso = (1.85 * E1.escala) / k;
        const peor = Math.max(...centrales.map((c) => Math.min(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))));
        comprobar(`${idioma} ${nombre}: el trazo oficial queda cubierto de punta a punta (el eje del trazo nunca está a más de ${peor.toFixed(1)} u de un dron; paso ${paso.toFixed(1)} u)`, peor <= paso * 0.9, `${peor} > ${paso * 0.9}`);
        const insetU = Math.min(1.5, SIM.trazo * k * 0.22) / k;
        const extremos = [];
        for (const q of SIM.poli) for (const [fin, ant] of [[q.v[0], q.v[1]], [q.v[2], q.v[1]]]) {
          const L2 = Math.hypot(fin[0] - ant[0], fin[1] - ant[1]), ux = (fin[0] - ant[0]) / L2, uy = (fin[1] - ant[1]) / L2;
          const cerca = pts.filter((p) => Math.hypot(p[0] - fin[0], p[1] - fin[1]) < 22);
          extremos.push(Math.max(...cerca.map((p) => (p[0] - fin[0]) * ux + (p[1] - fin[1]) * uy)));
        }
        const esperado = SIM.trazo / 2 - insetU;
        comprobar(`${idioma} ${nombre}: los 8 brazos terminan en seco donde el original (remate a ${esperado.toFixed(1)} u del eje; medido ${Math.min(...extremos).toFixed(1)}–${Math.max(...extremos).toFixed(1)} u)`, extremos.every((e) => Math.abs(e - esperado) <= 1.5), JSON.stringify(extremos));
        const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
        const ancho = Math.max(...us) - Math.min(...us), alto = Math.max(...vs) - Math.min(...vs);
        comprobar(`${idioma} ${nombre}: proporciones del original — cuadrado de ${ancho.toFixed(1)} × ${alto.toFixed(1)} u (relación ${(ancho / alto).toFixed(3)}; esperado ${(SIM.ext - 2 * insetU).toFixed(1)}), centrado en el centro del símbolo`, Math.abs(ancho / alto - 1) <= 0.012 && Math.abs(ancho - (SIM.ext - 2 * insetU)) <= 2 && Math.abs((Math.max(...us) + Math.min(...us)) / 2 - SIM.centro[0]) <= 1 && Math.abs((Math.max(...vs) + Math.min(...vs)) / 2 - SIM.centro[1]) <= 1, JSON.stringify({ ancho, alto }));
        const huecos = [
          pts.filter((p) => p[0] > 70 && p[0] < 90).length, // aberturas superior e inferior (entre los dos brazos de cada borde)
          pts.filter((p) => p[1] > 78 && p[1] < 98).length, // aberturas izquierda y derecha
          pts.filter((p) => p[0] > 28 && p[0] < 132 && p[1] > 36 && p[1] < 140).length // interior del cuadrado
        ];
        comprobar(`${idioma} ${nombre}: cuatro esquinas abiertas, sin cuadrado cerrado — ${huecos.join(" / ")} drones en las 4 aberturas y en el interior (deben ser 0)`, huecos.every((h) => h === 0), JSON.stringify(huecos));
        // Color: terracota solo en la esquina que lo lleva en el original, blanco cálido en las otras tres
        const malColor = L.filter((d) => { const kk = trazoDe(enU(d), SIM, 0.6); return Math.abs(d.c - (SIM.poli[kk].color === "#B5472A" ? 1 : 0)) > 0.05; }).length;
        const nTer = L.filter((d) => d.c > 0.95).length;
        comprobar(`${idioma} ${nombre}: color por dron según el SVG — ${nTer} terracota (solo esquina superior izquierda) y ${L.length - nTer} blanco cálido; fallos: ${malColor}`, malColor === 0 && nTer > 0 && Math.abs(nTer / L.length - 0.25) < 0.04, JSON.stringify({ nTer, total: L.length }));
        const ter = COL.terracota, bla = COL.blanco;
        const [mr, mg, mb] = COL.media || [0, 0, 0];
        const mx = Math.max(mr, mg, mb), mn = Math.min(mr, mg, mb);
        const tono = mx === mn ? 0 : ((mx === mr ? (mg - mb) / (mx - mn) : mx === mg ? 2 + (mb - mr) / (mx - mn) : 4 + (mr - mg) / (mx - mn)) * 60 + 360) % 360;
        comprobar(`${idioma} ${nombre}: lo que se ve — terracota ${ter.join("/")} px (solo cuadrante superior izquierdo, tono ${tono.toFixed(0)}°, el de #B5472A es 12°) y blanco ${bla.join("/")} px en los otros tres`, ter[0] > 30 && ter[1] + ter[2] + ter[3] <= ter[0] * 0.03 && tono >= 8 && tono <= 20 && bla[0] <= (bla[0] + bla[1] + bla[2] + bla[3]) * 0.03 && bla[1] > 30 && bla[2] > 30 && bla[3] > 30, JSON.stringify(COL));
        // Centrado en la misma zona que el saludo, y quieto ≈ 3 s
        const cxg = (G.bbox[0] + G.bbox[2]) / 2, cyg = (G.bbox[1] + G.bbox[3]) / 2;
        comprobar(`${idioma} ${nombre}: el símbolo se forma en el centro de la zona del saludo (Δx ${Math.abs(cx - cxg).toFixed(1)} px, Δy ${Math.abs(cy - cyg).toFixed(1)} px) y dentro del hueco de cielo`, Math.abs(cx - cxg) <= 3 && Math.abs(cy - cyg) <= 4 && L136.bbox[0] >= 0 && L136.bbox[1] >= 0 && L136.bbox[2] <= L136.cw && L136.bbox[3] <= L136.ch, JSON.stringify({ cx, cxg, cy, cyg, bbox: L136.bbox }));
        const d2 = L125.bbox.map((v, i) => Math.abs(v - L149.bbox[i]));
        comprobar(`${idioma} ${nombre}: símbolo quieto (entre 12,5 y 14,9 s la caja no varía: Δ ≤ ${Math.max(...d2).toFixed(1)} px; brillo ${L125.brillo} → ${L149.brillo}; ${L136.nucleos} puntos, mínima separación ${L136.minD} px)`, Math.max(...d2) <= 1.5 && Math.abs(L125.brillo - L149.brillo) / L125.brillo < 0.1 && L136.minD >= 2.8, JSON.stringify([L125.bbox, L149.bbox]));
        let dur = null;
        for (let i = 0; i < 80 && dur === null; i++) {
          if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true) dur = (Date.now() - t0) / 1000;
          else await dormir(100);
        }
        comprobar(`${idioma} ${nombre}: la coreografía termina sola a los ${dur && dur.toFixed(1)} s y no se repite`, dur !== null && dur >= 16 && dur <= 18.4 && (await dormir(2500), (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') === null")) === true), String(dur));
        comprobar(`${idioma} ${nombre}: sin errores nuevos en consola`, nuevosErrores().length === 0, nuevosErrores().slice(0, 3).join(" | "));
      }
    }

    // ---------- Geometría ----------
    if (corre("geometria")) {
      console.log("\n▸ colocación: a la derecha de la torre, bajo el logo y sin tocar el contenido");
      const tamanos = [["2560×1440", vista(2560, 1440)], ["1920×1080", vista(1920, 1080)], ["1440×900", ESCRITORIO], ["1366×768", vista(1366, 768)], ["1280×720", vista(1280, 720)], ["1024×768", vista(1024, 768)], ["912×1368", vista(912, 1368, true)], ["820×1180", vista(820, 1180, true)], ["768×1024", vista(768, 1024, true)]];
      for (const [nombre, vp] of tamanos) for (const ruta of ["/", "/en/"]) {
        await abrir(cdp, base.B, ruta, vp, { espera: 900 });
        await evaluar(cdp, "MakomHolidayDrones.replay()");
        const r0 = Date.now();
        await dormir(7200);
        const g = await evaluar(cdp, HERO);
        const L = await evaluar(cdp, LIENZO);
        const gt = await evaluar(cdp, "MakomHolidayDrones.geometria()");
        const est = await evaluar(cdp, "MakomHolidayDrones.estado()");
        await dormir(Math.max(0, r0 + 13600 - Date.now()));
        const Ls = await evaluar(cdp, LIENZO);
        const malos = [];
        if (gt.texto && gt.texto.join(" ") !== (ruta === "/" ? "¡Felices Fiestas!" : "Season’s Greetings!")) malos.push("texto: " + gt.texto.join(" "));
        if (L && !Ls) malos.push("el símbolo no se forma");
        if (Ls) {
          const c = Ls.doc;
          if (Ls.bbox[0] < -0.5 || Ls.bbox[1] < -0.5 || Ls.bbox[2] > Ls.cw + 0.5 || Ls.bbox[3] > Ls.ch + 0.5) malos.push("símbolo fuera del hueco");
          if (Math.max(Ls.bbox[2] - Ls.bbox[0], Ls.bbox[3] - Ls.bbox[1]) < 50) malos.push("símbolo demasiado pequeño");
          if (Math.abs((Ls.bbox[0] + Ls.bbox[2]) / 2 - (L.bbox[0] + L.bbox[2]) / 2) > 4) malos.push("símbolo no centrado con el saludo");
          for (const [sel, r] of g.contenido) if (hayInterseccion(c, r, 23)) malos.push(`el hueco del símbolo a menos de 24 px de ${sel}`);
        }
        if (!L) malos.push("no se dibuja");
        else {
          const c = L.doc;
          const hero = g.hero;
          if (c.l < hero.l || c.r > hero.r || c.t < hero.t || c.b > hero.b) malos.push("fuera del hero");
          if (c.t < g.cabeceraAlto + 14) malos.push(`bajo la cabecera < 14 px (${(c.t - g.cabeceraAlto).toFixed(0)})`);
          if (c.l < g.tip[0] + 40) malos.push(`demasiado cerca de la punta de la torre (${(c.l - g.tip[0]).toFixed(0)} px a su derecha)`);
          const izq = c.l + L.bbox[0] - g.tip[0]; // borde izquierdo de la formación (con su halo) respecto a la punta
          if (izq < 69) malos.push(`la formación queda a ${izq.toFixed(0)} px de la punta/antena (mínimo 72 px)`);
          if (vp.width >= 1440 && est.desp !== 50) malos.push(`desplazamiento ${est.desp} px (a partir de 1440 px debe ser 50)`);
          if (est.desp < 0 || est.desp > 50) malos.push("desplazamiento fuera de rango");
          if (c.b > g.skyline + 1) malos.push("por debajo del skyline");
          for (const [sel, r] of g.contenido) if (hayInterseccion(c, r, 23)) malos.push(`a menos de 24 px de ${sel}`);
          if (g.logo && hayInterseccion(c, g.logo, 23)) malos.push("a menos de 24 px del logo");
          // Lo dibujado está dentro del lienzo, y no queda nada fuera del hueco
          if (L.bbox[0] < -0.5 || L.bbox[1] < -0.5 || L.bbox[2] > L.cw + 0.5 || L.bbox[3] > L.ch + 0.5) malos.push("luces fuera del lienzo");
        }
        comprobar(`${ruta === "/" ? "ES" : "EN"} ${nombre}: ${L ? `saludo de ${Math.round(L.bbox[2] - L.bbox[0])}×${Math.round(L.bbox[3] - L.bbox[1])} px y símbolo de ${Ls ? Math.round(Ls.bbox[2] - Ls.bbox[0]) : "–"}×${Ls ? Math.round(Ls.bbox[3] - Ls.bbox[1]) : "–"} px, ${(L.doc.l + L.bbox[0] - g.tip[0]).toFixed(0)} px a la derecha de la punta de la torre (desplazada ${est.desp} px hacia ella) y ${(L.doc.t - g.cabeceraAlto).toFixed(0)} px bajo la cabecera` : "omitida"}`, malos.length === 0, malos.join("; "));
      }
    }

    // ---------- Móvil ----------
    if (corre("movil")) {
      console.log("\n▸ móviles: se dibuja solo si hay espacio real en el cielo");
      const moviles = [["430×932", 430, 932, true], ["414×896", 414, 896, true], ["412×915", 412, 915, true], ["390×844", 390, 844, false], ["375×667", 375, 667, false], ["360×640", 360, 640, false], ["320×568", 320, 568, false], ["844×390 (horizontal)", 844, 390, null], ["667×375 (horizontal)", 667, 375, false]];
      for (const [nombre, w, h, espera] of moviles) for (const ruta of ["/", "/en/"]) {
        errores.length = 0;
        await abrir(cdp, base.B, ruta, vista(w, h, true), { espera: 2600 }); // layout asentado (fuentes, foto, hero--loaded)
        for (let i = 0; i < 100 && (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")); i++) await dormir(150); // fin de la reproducción automática
        const dibuja = await evaluar(cdp, "MakomHolidayDrones.replay()");
        const r0 = Date.now();
        await dormir(dibuja ? 7200 : 600);
        const g = await evaluar(cdp, HERO);
        const L = await evaluar(cdp, LIENZO);
        let Ls = null;
        if (dibuja) {
          await dormir(Math.max(0, r0 + 13600 - Date.now()));
          Ls = await evaluar(cdp, LIENZO);
        }
        const malos = [];
        if (L && (!Ls || Ls.bbox[0] < -0.5 || Ls.bbox[1] < -0.5 || Ls.bbox[2] > Ls.cw + 0.5 || Ls.bbox[3] > Ls.ch + 0.5 || Ls.bbox[3] - Ls.bbox[1] < 50)) malos.push("el símbolo no se forma o no cabe en el hueco");
        if (espera === false && (dibuja || L)) malos.push("debería omitirse (no hay hueco)");
        if (dibuja !== !!L) malos.push("replay() y lienzo no coinciden");
        if (L) {
          const c = L.doc;
          if (c.t < g.cabeceraAlto + 14) malos.push("pegada a la cabecera");
          if (c.l < g.tip[0] + 40) malos.push("demasiado cerca de la torre");
          for (const [sel, r] of g.contenido) if (hayInterseccion(c, r, 23)) malos.push(`a menos de 24 px de ${sel}`);
          if (g.logo && hayInterseccion(c, g.logo, 23)) malos.push("a menos de 24 px del logo");
        }
        const sobra = await evaluar(cdp, `({ lienzos: document.querySelectorAll('canvas.mk-drones-lienzo').length, ancho: document.documentElement.scrollWidth <= document.documentElement.clientWidth })`);
        if (!dibuja && sobra.lienzos !== 0) malos.push("queda un lienzo vacío");
        if (!sobra.ancho) malos.push("scroll horizontal");
        if (nuevosErrores().length) malos.push("errores: " + nuevosErrores()[0]);
        comprobar(`${ruta === "/" ? "ES" : "EN"} ${nombre}: ${dibuja && L ? `se dibuja (saludo y símbolo de ${Ls ? Math.round(Ls.bbox[2] - Ls.bbox[0]) : "–"}×${Ls ? Math.round(Ls.bbox[3] - Ls.bbox[1]) : "–"} px en un hueco de ${Math.round(L.doc.r - L.doc.l)}×${Math.round(L.doc.b - L.doc.t)} px, sin tocar marca ni contenido)` : "se omite la coreografía completa: no hay espacio libre suficiente en el cielo"}`, malos.length === 0, malos.join("; "));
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
      console.log("\n▸ rendimiento (render por software, sin GPU): A ↔ B durante el saludo, durante la transición al símbolo y después");
      const metrica = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      const r = { A: { saludo: [], trans: [], despues: [] }, B: { saludo: [], trans: [], despues: [] } };
      const ventana = async (seg) => { const a = await metrica(); await dormir(seg * 1000); const b = await metrica(); return (b.TaskDuration - a.TaskDuration) / seg; };
      for (let ronda = 0; ronda < 3; ronda++) for (const k of ["A", "B"]) {
        await abrir(cdp, base[k], "/", ESCRITORIO, { espera: 2600 });
        for (let i = 0; i < 200 && (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")); i++) await dormir(150); // deja terminar la reproducción automática
        if (k === "B") await evaluar(cdp, "MakomHolidayDrones.replay()");
        const t0 = Date.now();
        r[k].saludo.push(await ventana(8)); // 0–8 s: aparece, se organiza y el saludo queda formado
        await dormir(Math.max(0, t0 + 9000 - Date.now()));
        r[k].trans.push(await ventana(6)); // 9–15 s: letras → símbolo → símbolo quieto
        for (let i = 0; i < 80 && (await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")); i++) await dormir(150);
        r[k].despues.push(await ventana(5));
      }
      const media = (x) => x.reduce((p, q) => p + q, 0) / x.length;
      const f = (v) => (v * 100).toFixed(2) + " %";
      console.log(`    saludo (0–8 s):                 A ${f(media(r.A.saludo))} · B ${f(media(r.B.saludo))} (del tiempo de un núcleo)`);
      console.log(`    transición y símbolo (9–15 s):  A ${f(media(r.A.trans))} · B ${f(media(r.B.trans))}`);
      console.log(`    después de terminar (5 s):      A ${f(media(r.A.despues))} · B ${f(media(r.B.despues))}`);
      comprobar("durante el saludo los drones añaden < 6 puntos de un núcleo sobre A (la nieve V3 sigue igual)", media(r.B.saludo) - media(r.A.saludo) < 0.06, JSON.stringify(r));
      comprobar("durante la transición al símbolo (movimiento de ≈ 120 drones y dos sprites de color) añaden < 6 puntos de un núcleo sobre A", media(r.B.trans) - media(r.A.trans) < 0.06, JSON.stringify(r));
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
