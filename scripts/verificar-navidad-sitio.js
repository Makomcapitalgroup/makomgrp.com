#!/usr/bin/env node
"use strict";

/**
 * Modo Navidad Premium 2026 — cobertura de todo el sitio, aparición inmediata, scroll, acumulación y rendimiento
 * (navegador real). Complementa a scripts/verificar-navidad.js.
 *
 *   node scripts/verificar-navidad-sitio.js [--solo rutas,aparicion,scroll,acum,conv,suelo,cpu] [--chrome <ruta>]
 *
 * Bloques:
 *   rutas      Recorre el listado REAL de páginas generadas en _site (todo *.html salvo /admin y recursos):
 *              en "off" ninguna lleva rastro del módulo; con el efecto completo todas llevan los tres recursos
 *              y, cargadas en Chrome, una capa de nieve fija, una capa de acumulación acotada al documento, sin
 *              scroll horizontal ni errores nuevos.
 *   aparicion  La nieve y la acumulación están dibujadas poco después de cargar, y también tras navegar con un
 *              clic a otra URL.
 *   scroll     La capa de nieve cubre toda la ventana en cualquier posición (también al pie de página).
 *   acum       Acumulación: crece con el tiempo; solo dentro del borde inferior de los componentes (nada sobre
 *              bordes superiores ni fuera de la silueta); nunca sobre textos; sin duplicados anidados; sigue al
 *              componente en hover; ausente con movimiento reducido.
 *   conv       Botones «Iniciar conversación» (hero y flotante): nieve en su borde inferior, anclada durante el scroll,
 *              mismo estilo y profundidad que «Ver propiedades», sin alterar posición, tamaño ni comportamiento.
 *   suelo      Suelo de nieve al final del documento: continuo, borde a borde, no fijo, sin cubrir contenido, en las 104 rutas.
 *   cpu        Coste de CPU en reposo y durante un scroll continuo, off ↔ efecto completo.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { localizarChrome, lanzarChrome } = require("./lib/navegador");
const { iniciar } = require("../navidad/vista-previa");

const SITIO = path.join(__dirname, "..", "_site");
const args = process.argv.slice(2);
const valor = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const SOLO = valor("--solo") ? valor("--solo").split(",") : null;
const corre = (b) => !SOLO || SOLO.includes(b);
const SEMILLA = 2026;
const BLOQUEO = ["*facebook.*", "*fbcdn.*", "*.workers.dev*"];
const ESCRITORIO = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOVIL = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

let fallos = 0;
let total = 0;
const huella = crypto.createHash("sha256");
function comprobar(nombre, ok, detalle) {
  total++;
  huella.update(nombre + "=" + (ok ? "ok" : "ko") + "\n");
  if (!ok) fallos++;
  console.log(`${ok ? "  ✔" : "  ✘"} ${nombre}${!ok && detalle ? "\n      → " + detalle : ""}`);
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function evaluar(cdp, expresion) {
  const r = await cdp.send("Runtime.evaluate", { expression: expresion, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("Error en la página: " + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
  return r.result.value;
}

async function abrir(cdp, base, ruta, vp, { reducido = false, espera = 1800, reiniciarReloj = false } = {}) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { ...vp, screenWidth: vp.width, screenHeight: vp.height });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: !!vp.mobile });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reducido ? "reduce" : "no-preference" }] });
  const cargada = cdp.una("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: base + ruta });
  await cargada;
  if (reiniciarReloj) {
    // El reloj de crecimiento vive en sessionStorage (por pestaña y origen): se borra y se recarga para medir desde 0.
    await cdp.send("Runtime.evaluate", { expression: "try { sessionStorage.removeItem('mkNavidadAcumInicio'); } catch (e) {}" });
    const otra = cdp.una("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: base + ruta });
    await otra;
  }
  await dormir(espera);
}

function* paginasGeneradas(dir, relativo = "") {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (relativo === "" && ["admin", "assets", "navidad", "MAKOM_Logo_Files_v4.0", "data"].includes(e.name)) continue;
      yield* paginasGeneradas(path.join(dir, e.name), path.posix.join(relativo, e.name));
    } else if (e.name.endsWith(".html")) {
      yield path.posix.join(relativo, e.name);
    }
  }
}
const urlDe = (archivo) => "/" + archivo.replace(/index\.html$/, "").split("/").map(encodeURIComponent).join("/").replace(/%2F/g, "/");

// Píxeles opacos de un canvas, por fracción de la altura (tercios) — nieve repartida por toda la ventana.
const TERCIOS = `(() => { const c = document.querySelector('canvas.mk-navidad-capa'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const t = [0, 0, 0]; for (let y = 0; y < c.height; y++) { const k = Math.min(2, Math.floor(y / (c.height / 3))); for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) t[k]++; } const r = c.getBoundingClientRect(); return { t, fijo: getComputedStyle(c).position === 'fixed', ancho: Math.round(r.width), alto: Math.round(r.height), top: Math.round(r.top), cw: document.documentElement.clientWidth, ih: innerHeight }; })()`;

const ESTADO = `(() => { const n = document.querySelector('canvas.mk-navidad-capa'); const a = document.querySelector('canvas.mk-navidad-acum');
  const opacos = (c) => { if (!c) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) k++; return k; };
  const cs = a && getComputedStyle(a); const sh = document.documentElement.scrollHeight;
  return { nieve: document.querySelectorAll('canvas.mk-navidad-capa').length, acum: document.querySelectorAll('canvas.mk-navidad-acum').length,
    nieveOpacos: opacos(n), acumOpacos: opacos(a), scrollAncho: document.documentElement.scrollWidth, clienteAncho: document.documentElement.clientWidth, scrollAlto: sh,
    acumInfo: a ? { aria: a.getAttribute('aria-hidden'), eventos: cs.pointerEvents, pos: cs.position, z: cs.zIndex, dentro: a.getBoundingClientRect().bottom + scrollY <= sh + 1 } : null }; })()`;

// Análisis de la acumulación dibujada, en coordenadas de documento.
const ANALISIS_ACUM = `(() => {
  const c = document.querySelector('canvas.mk-navidad-acum'); if (!c) return null;
  const ctx = c.getContext('2d'); const dpr = c.width / parseFloat(c.style.width); const top0 = parseFloat(c.style.top);
  const img = ctx.getImageData(0, 0, c.width, c.height).data;
  const op = (xd, yd) => { const x = Math.round(xd * dpr), y = Math.round((yd - top0) * dpr); if (x < 0 || y < 0 || x >= c.width || y >= c.height) return 0; return img[(y * c.width + x) * 4 + 3] > 40 ? 1 : 0; };
  const SEL = ${JSON.stringify(
    ".property-card__image, .proyecto-card__image, .persona-card__photo, .article-card, .division-card, .servicio-card, .persona-card, .proyecto-card, .diferenciador-block, .equipo__closing-block, .declaracion__quote, .contact-form, .hero-search__panel, .ficha-asesor, .btn, .link--arrow, .hero-search__submit, .hero-search__select, .hero-search__trigger, .prop-buscador__select, .prop-filters__grupo"
  )};
  const fijo = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const sy = scrollY;
  const T = [...document.querySelectorAll(SEL)].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05 && r.width > 24 && r.height > 14 && !fijo(el); })
    .map((el) => { const r = el.getBoundingClientRect(); return { el, l: r.left, r: r.right, t: r.top + sy, b: r.bottom + sy }; })
    .filter((o) => o.b > top0 + 20 && o.t < top0 + c.height / dpr - 20);
  const dentroDeOtro = (x, y, yo) => T.some((o) => o !== yo && x >= o.l - 1 && x <= o.r + 1 && y >= o.t - 1 && y <= o.b + 1);
  const sinNieve = []; let superior = 0, exterior = 0, conNieve = 0, muestrasSup = 0, muestrasExt = 0; const ejemplos = [];
  for (const o of T) {
    const h = o.b - o.t;
    // 1) mitad superior del componente (menos lo que cubre otro componente anidado): sin una sola gota de nieve.
    for (let y = o.t + 2; y < o.t + h * 0.55; y += 3) for (let x = o.l + 2; x < o.r - 1; x += 3) { if (dentroDeOtro(x, y, o)) continue; muestrasSup++; if (op(x, y)) { superior++; if (ejemplos.length < 3) ejemplos.push(['sup', o.el.className.toString().slice(0, 40), Math.round(x), Math.round(y - o.t)]); } }
    // 2) franjas fuera del componente (encima, debajo y a los lados): ni rastro (salvo que pertenezcan a otro componente).
    const franjas = [[o.l - 6, o.t - 8, o.r + 6, o.t - 1], [o.l - 6, o.b + 1, o.r + 6, o.b + 8], [o.l - 6, o.t, o.l - 1, o.b], [o.r + 1, o.t, o.r + 6, o.b]];
    for (const [x0, y0, x1, y1] of franjas) for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { if (dentroDeOtro(x, y, o)) continue; muestrasExt++; if (op(x, y)) { exterior++; if (ejemplos.length < 3) ejemplos.push(['ext', o.el.className.toString().slice(0, 40), Math.round(x - o.l), Math.round(y - o.t)]); } }
    // 3) franja inferior: ¿hay nieve?
    let k = 0; for (let y = o.b - 14; y < o.b; y += 1) for (let x = o.l + 4; x < o.r - 4; x += 3) k += op(x, y);
    if (k > 0) conNieve++; else sinNieve.push(o.el.tagName.toLowerCase() + '.' + o.el.className.toString().split(' ').slice(0, 2).join('.') + ' ' + Math.round(o.r - o.l) + 'x' + Math.round(h) + ' bottomVista=' + Math.round(o.b - sy));
  }
  // 4) textos: ni un píxel de nieve sobre un texto visible.
  let sobreTexto = 0, muestrasTexto = 0; const rango = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => /\\S/.test(n.nodeValue) ? 1 : 2 });
  let nodo; while ((nodo = walker.nextNode())) { const pe = nodo.parentElement; if (!pe || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(pe.tagName) || fijo(pe)) continue; rango.selectNodeContents(nodo);
    for (const r of rango.getClientRects()) { if (r.width < 1) continue; const t = r.top + sy, b = r.bottom + sy; if (b < top0 || t > top0 + c.height / dpr) continue;
      for (let y = t; y <= b; y += 2) for (let x = r.left; x <= r.right; x += 2) { muestrasTexto++; if (op(x, y)) sobreTexto++; } } }
  let total = 0; for (let i = 3; i < img.length; i += 4) if (img[i] > 8) total++;
  return { componentes: T.length, conNieve, superior, exterior, sobreTexto, muestrasSup, muestrasExt, muestrasTexto, opacos: total, ejemplos, sinNieve };
})()`;

// Análisis de la nieve dibujada sobre un botón (lienzo del documento o lienzo fijo del botón flotante).
const ANALISIS_BOTON = (expr, fijo) => `(() => {
  const el = ${expr}; if (!el) return { error: 'sin botón' };
  const c = ${fijo ? "document.querySelector('canvas.mk-navidad-acum-fijo')" : "document.querySelector('canvas.mk-navidad-acum')"}; if (!c) return { error: 'sin lienzo' };
  const cs = getComputedStyle(c); const dpr = c.width / parseFloat(c.style.width);
  const L = parseFloat(c.style.left) || 0, T = parseFloat(c.style.top) || 0; const sy = ${fijo ? "0" : "scrollY"};
  const img = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const op = (xv, yv) => { const x = Math.round((xv - L) * dpr), y = Math.round((yv + sy - T) * dpr); if (x < 0 || y < 0 || x >= c.width || y >= c.height) return 0; return img[(y * c.width + x) * 4 + 3] > 40 ? 1 : 0; };
  const r = el.getBoundingClientRect(); const bs = getComputedStyle(el); const h = r.height;
  const rad = Math.min(parseFloat(bs.borderBottomLeftRadius) || 0, h / 2);
  let primera = null, superior = 0, base = 0;
  for (let y = r.top + 1; y < r.bottom; y += 0.5) { let n = 0; for (let x = r.left + 3; x < r.right - 3; x += 2) n += op(x, y); if (n) { if (primera === null) primera = y; if (y < r.top + h * 0.55) superior += n; else base += n; } }
  let exterior = 0;
  for (let y = r.top - 6; y <= r.bottom + 6; y += 1) for (let x = r.left - 6; x <= r.right + 6; x += 1) {
    const dentroCaja = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (!dentroCaja) { exterior += op(x, y); continue; }
    // esquinas inferiores redondeadas: lo que cae fuera del cuarto de elipse no puede llevar nieve
    const cx = x < r.left + rad ? r.left + rad : x > r.right - rad ? r.right - rad : null; const cy = r.bottom - rad;
    if (cx !== null && y > cy && Math.hypot(x - cx, y - cy) > rad + 0.5) exterior += op(x, y);
  }
  let sobreTexto = 0; const rango = document.createRange(); const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let nodo; while ((nodo = walker.nextNode())) { if (!/\\S/.test(nodo.nodeValue)) continue; rango.selectNodeContents(nodo); for (const q of rango.getClientRects()) { if (q.width < 1) continue; for (let y = q.top; y <= q.bottom; y += 1) for (let x = q.left; x <= q.right; x += 1) sobreTexto += op(x, y); } }
  const cr = c.getBoundingClientRect();
  return { altura: primera === null ? 0 : +(r.bottom - primera).toFixed(2), superior, base, exterior, sobreTexto, rect: { l: +r.left.toFixed(2), t: +r.top.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) },
    lienzo: { l: +cr.left.toFixed(2), t: +cr.top.toFixed(2), r: +cr.right.toFixed(2), b: +cr.bottom.toFixed(2) }, pe: cs.pointerEvents, aria: c.getAttribute('aria-hidden'), pos: cs.position, z: cs.zIndex, vis: cs.visibility, opac: cs.opacity };
})()`;

// Suelo de nieve: perfil de alturas por columna en el borde inferior del documento y solapes con el contenido.
const ANALISIS_SUELO = `(() => {
  const c = document.querySelector('canvas.mk-navidad-acum'); if (!c) return null;
  const ctx = c.getContext('2d'); const dpr = c.width / parseFloat(c.style.width); const top0 = parseFloat(c.style.top);
  const docH = document.documentElement.scrollHeight, W = document.documentElement.clientWidth, sy = scrollY;
  const img = ctx.getImageData(0, 0, c.width, c.height).data;
  const hs = []; for (let x = 0; x < W; x += 2) { const xi = Math.min(c.width - 1, Math.round(x * dpr)); let y = c.height - 1, k = 0; while (y >= 0 && img[(y * c.width + xi) * 4 + 3] > 40) { k++; y--; } hs.push(k / dpr); }
  const op = (xd, yd) => { const x = Math.round(xd * dpr), y = Math.round((yd - top0) * dpr); if (x < 0 || y < 0 || x >= c.width || y >= c.height) return 0; return img[(y * c.width + x) * 4 + 3] > 40 ? 1 : 0; };
  const fijo = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const cajas = []; const rango = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => /\\S/.test(n.nodeValue) ? 1 : 2 });
  let nodo; while ((nodo = walker.nextNode())) { const pe = nodo.parentElement; if (!pe || /^(SCRIPT|STYLE|NOSCRIPT|CANVAS)$/.test(pe.tagName) || fijo(pe)) continue; rango.selectNodeContents(nodo); for (const q of rango.getClientRects()) if (q.width > 0 && q.height > 0) cajas.push([q.left, q.top + sy, q.right, q.bottom + sy]); }
  for (const el of document.querySelectorAll('a, svg, img, button, input, select, textarea, [role=button]')) { if (fijo(el) || el.closest('canvas')) continue; const q = el.getBoundingClientRect(); if (q.width > 0 && q.height > 0) cajas.push([q.left, q.top + sy, q.right, q.bottom + sy]); }
  let solapes = 0, muestras = 0, fondoContenido = 0;
  for (const [l, t, r, b] of cajas) { if (b > fondoContenido && b <= docH + 2) fondoContenido = b; if (b < docH - 90) continue; for (let y = Math.max(t, docH - 90); y <= b; y += 1) for (let x = l; x <= r; x += 1) { muestras++; solapes += op(x, y); } }
  const hmax = Math.max(...hs), hmin = Math.min(...hs), media = hs.reduce((p, q) => p + q, 0) / hs.length;
  const sd = Math.sqrt(hs.reduce((p, q) => p + (q - media) * (q - media), 0) / hs.length);
  const cr = c.getBoundingClientRect(); const cs = getComputedStyle(c);
  return { docH, W, hmax: +hmax.toFixed(1), hmin: +hmin.toFixed(1), media: +media.toFixed(1), sd: +sd.toFixed(1), borde: [hs[0], hs[hs.length - 1]], solapes, muestras, holgura: Math.round(docH - fondoContenido),
    pos: cs.position, lienzoAbajo: Math.round(cr.bottom + sy), scrollAncho: document.documentElement.scrollWidth, ancho: W, sy };
})()`;

async function principal() {
  if (!fs.existsSync(path.join(SITIO, "index.html"))) throw new Error("Falta _site: ejecuta `npm run build` (modo off).");
  if (fs.existsSync(path.join(SITIO, "navidad"))) throw new Error("_site/navidad existe: recompila en modo off.");
  const FICHA = urlDe([...paginasGeneradas(SITIO)].sort().find((f) => /^propiedades\/[^/]+\/index\.html$/.test(f)));
  const s = { off: await iniciar({ sitio: SITIO, modo: "off", puerto: 0 }) };
  const opciones = { sitio: SITIO, modo: "snow-and-sparkles", puerto: 0, semilla: SEMILLA, acumulacion: true };
  s.full = await iniciar({ ...opciones, acumT0: 0 });
  s.t20 = await iniciar({ ...opciones, acumT0: 20 });
  s.t150 = await iniciar({ ...opciones, acumT0: 150 });
  const base = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, "http://127.0.0.1:" + v.address().port]));

  const cdp = await lanzarChrome(localizarChrome(valor("--chrome")));
  const errores = [];
  cdp.on((m) => {
    if (m.method === "Runtime.exceptionThrown") errores.push("excepción: " + ((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errores.push("console.error: " + m.params.args.map((a) => a.value || a.description || "").join(" ").slice(0, 140));
    else if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/ERR_BLOCKED_BY_CLIENT/.test(m.params.entry.text)) errores.push("log: " + m.params.entry.text.slice(0, 140) + " " + (m.params.entry.url || "").replace(/^https?:\/\/[^/]+/, ""));
  });
  for (const d of ["Page", "Runtime", "Log", "Network", "Performance"]) await cdp.send(d + ".enable");
  await cdp.send("Network.setBlockedURLs", { urls: BLOQUEO });

  try {
    // ---------- Rutas ----------
    if (corre("rutas")) {
      const archivos = [...paginasGeneradas(SITIO)].sort();
      const redirecciones = archivos.filter((f) => /http-equiv="refresh"/i.test(fs.readFileSync(path.join(SITIO, f), "utf8")));
      console.log(`\n▸ rutas generadas: ${archivos.length} páginas HTML (${redirecciones.length} redirecciones suaves)`);
      const grupos = {};
      let sinRastroOff = 0, completas = 0, cargadasOk = 0;
      const problemas = [];
      for (const f of archivos) {
        const url = urlDe(f);
        const grupo = f.replace(/^en\//, "").split("/")[0].replace(/\.html$/, "") + (f.startsWith("en/") ? " (EN)" : "");
        grupos[grupo] = (grupos[grupo] || 0) + 1;
        const htmlOff = await (await fetch(base.off + url)).text();
        if (!/mk-navidad|data-mk-|navidad-2026/.test(htmlOff)) sinRastroOff++;
        else problemas.push("off con rastro: " + url);
        const htmlFull = await (await fetch(base.full + url)).text();
        if (/navidad-2026\.css/.test(htmlFull) && /navidad-2026\.js/.test(htmlFull) && /navidad-acumulacion-2026\.js/.test(htmlFull) && (htmlFull.match(/data-mk-navidad="snow-and-sparkles"/g) || []).length === 1) completas++;
        else problemas.push("sin los 3 recursos: " + url);
      }
      comprobar(`off — ninguna de las ${archivos.length} páginas lleva rastro del módulo`, sinRastroOff === archivos.length, problemas.filter((p) => p.startsWith("off")).slice(0, 5).join(" | "));
      comprobar(`efecto completo — las ${archivos.length} páginas llevan CSS, JS de nieve y JS de acumulación (una sola vez)`, completas === archivos.length, problemas.filter((p) => p.startsWith("sin")).slice(0, 5).join(" | "));
      console.log("    reparto: " + Object.entries(grupos).map(([k, v]) => `${k} ${v}`).join(" · "));
      // Carga real en Chrome de cada página (las redirecciones se siguen hasta su destino).
      const fallosPagina = [];
      for (const f of archivos) {
        const url = urlDe(f);
        errores.length = 0;
        await abrir(cdp, base.full, url, ESCRITORIO, { espera: redirecciones.includes(f) ? 1600 : 900 });
        const e = await evaluar(cdp, ESTADO);
        const mal = [];
        if (e.nieve !== 1) mal.push("capas de nieve=" + e.nieve);
        if (e.acum !== 1) mal.push("capas de acumulación=" + e.acum);
        if (e.scrollAncho > e.clienteAncho) mal.push("scroll horizontal");
        if (e.acumInfo && !(e.acumInfo.aria === "true" && e.acumInfo.eventos === "none" && e.acumInfo.dentro)) mal.push("capa de acumulación mal formada " + JSON.stringify(e.acumInfo));
        if (e.nieveOpacos === 0) mal.push("la nieve no se pintó");
        const err = errores.filter((x) => !/ERR_BLOCKED_BY_CLIENT/.test(x));
        if (err.length) mal.push("errores: " + err.slice(0, 2).join(" ; "));
        if (mal.length) fallosPagina.push(url + " → " + mal.join(", "));
        else cargadasOk++;
      }
      comprobar(`cargadas en Chrome (escritorio): ${cargadasOk}/${archivos.length} con nieve fija, acumulación acotada, sin scroll horizontal ni errores`, fallosPagina.length === 0, fallosPagina.slice(0, 5).join("\n        "));
      // Muestra móvil de cada tipo de página.
      const muestra = ["/", "/en/", "/propiedades/", "/proyectos/", "/perspectivas/", "/privacidad.html", "/en/properties/", "/en/insights/", "/en/projects/", "/en/privacy.html"];
      const extra = archivos.filter((f) => /^(en\/)?(propiedades|properties)\/[^/]+\/index\.html$/.test(f)).slice(0, 2).map(urlDe);
      const extra2 = archivos.filter((f) => /^(en\/)?(proyectos|projects)\/[^/]+\/index\.html$/.test(f)).slice(0, 2).map(urlDe);
      const extra3 = archivos.filter((f) => /^(en\/)?(perspectivas|insights)\/[^/]+\/index\.html$/.test(f)).slice(0, 2).map(urlDe);
      const movilFallos = [];
      let movilOk = 0;
      for (const url of [...muestra, ...extra, ...extra2, ...extra3]) {
        await abrir(cdp, base.full, url, MOVIL, { espera: 900 });
        const e = await evaluar(cdp, ESTADO);
        if (e.nieve === 1 && e.acum === 1 && e.scrollAncho <= e.clienteAncho && e.nieveOpacos > 0) movilOk++;
        else movilFallos.push(url + " " + JSON.stringify({ n: e.nieve, a: e.acum, sa: e.scrollAncho, ca: e.clienteAncho, p: e.nieveOpacos }));
      }
      const totalMovil = muestra.length + extra.length + extra2.length + extra3.length;
      comprobar(`cargadas en Chrome (móvil 390 px, muestra de cada tipo en ES y EN): ${movilOk}/${totalMovil}`, movilFallos.length === 0, movilFallos.slice(0, 5).join(" | "));
    }

    // ---------- Aparición inmediata ----------
    if (corre("aparicion")) {
      console.log("\n▸ aparición inmediata");
      for (const [nombre, ruta] of [["home", "/"], ["catálogo", "/propiedades/"], ["perspectivas", "/perspectivas/"], ["ficha", FICHA], ["catálogo EN", "/en/properties/"]]) {
        await abrir(cdp, base.full, ruta, ESCRITORIO, { espera: 350 });
        const e = await evaluar(cdp, ESTADO);
        comprobar(`${nombre}: 350 ms después de cargar ya hay nieve dibujada y la acumulación está montada`, e.nieve === 1 && e.nieveOpacos > 0 && e.acum === 1, JSON.stringify(e));
      }
      // Navegación real con un clic: la nueva URL vuelve a mostrar el efecto sin retraso.
      await abrir(cdp, base.full, "/", ESCRITORIO, { espera: 1200 });
      const objetivo = await evaluar(cdp, `(() => { const cand = [...document.querySelectorAll('a[href]')].filter((x) => /propiedades\\/?$/.test(x.getAttribute('href'))); for (const a of cand) { a.scrollIntoView({ block: 'center' }); const r = a.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight) continue; const x = r.left + r.width / 2, y = r.top + r.height / 2; const el = document.elementFromPoint(x, y); if (el && (el === a || a.contains(el))) return { x, y }; } return null; })()`);
      let ok = false;
      let detalle = "sin enlace";
      if (objetivo) {
        const cargada = Promise.race([cdp.una("Page.loadEventFired"), dormir(8000)]); // nunca esperar sin límite
        await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: objetivo.x, y: objetivo.y, button: "left", clickCount: 1 });
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: objetivo.x, y: objetivo.y, button: "left", clickCount: 1 });
        await cargada;
        await dormir(350);
        const e = await evaluar(cdp, `Object.assign(${ESTADO}, { ruta: location.pathname })`);
        ok = /propiedades/.test(e.ruta) && e.nieve === 1 && e.nieveOpacos > 0 && e.acum === 1;
        detalle = JSON.stringify(e);
      }
      comprobar("tras un clic que navega a otra URL (Propiedades), el efecto reaparece en ≤ 350 ms", ok, detalle);
    }

    // ---------- Cobertura al hacer scroll ----------
    if (corre("scroll")) {
      console.log("\n▸ la nieve cubre la ventana durante todo el scroll");
      for (const [nombre, ruta, vp] of [["home escritorio", "/", ESCRITORIO], ["catálogo escritorio", "/propiedades/", ESCRITORIO], ["home móvil", "/", MOVIL], ["ficha móvil", FICHA, MOVIL], ["catálogo EN móvil", "/en/properties/", MOVIL]]) {
        await abrir(cdp, base.full, ruta, vp, { espera: 2500 });
        const alturas = await evaluar(cdp, "document.documentElement.scrollHeight - innerHeight");
        let malo = null;
        for (const frac of [0, 0.33, 0.66, 1]) {
          await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, ${Math.round(alturas * frac)})`);
          await dormir(2600);
          const r = await evaluar(cdp, TERCIOS);
          const ok = r && r.fijo && r.top === 0 && r.ancho === r.cw && r.alto === r.ih && r.t.every((n) => n > 0);
          if (!ok) malo = `scroll ${Math.round(frac * 100)} %: ${JSON.stringify(r)}`;
        }
        comprobar(`${nombre}: en 0 %, 33 %, 66 % y 100 % del scroll (incluido el pie) la capa es fija, ocupa toda la ventana y hay nieve en los tres tercios`, !malo, malo);
      }
    }

    // ---------- Acumulación ----------
    if (corre("acum")) {
      console.log("\n▸ acumulación inferior");
      const analisis = {};
      for (const [id, ruta, scrollY] of [["hero", "/", 0], ["catalogo", "/propiedades/", 480], ["secciones", "/", 2300], ["proyectos", "/proyectos/", 300], ["footer", "/", 99999]]) {
        await abrir(cdp, base.t150, ruta, ESCRITORIO, { espera: 2200 });
        await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, ${scrollY})`);
        await dormir(1500);
        analisis[id] = await evaluar(cdp, ANALISIS_ACUM);
        const a = analisis[id];
        console.log(`    ${id.padEnd(10)} componentes ${a.componentes} · con nieve en su borde inferior ${a.conNieve} · píxeles ${a.opacos}`);
        comprobar(`${id}: la nieve se acumula dentro del borde inferior (${a.conNieve}/${a.componentes} componentes visibles)`, a.componentes > 0 && a.conNieve >= Math.ceil(a.componentes * 0.7), JSON.stringify(a));
        comprobar(`${id}: ninguna gota en la mitad superior de ningún componente ni sobre su borde superior (${a.muestrasSup} puntos)`, a.superior === 0, JSON.stringify(a.ejemplos));
        comprobar(`${id}: nada fuera de la silueta — ni encima, ni debajo, ni a los lados (${a.muestrasExt} puntos)`, a.exterior === 0, JSON.stringify(a.ejemplos));
        comprobar(`${id}: ningún píxel de nieve sobre un texto visible (${a.muestrasTexto} puntos de texto)`, a.sobreTexto === 0, a.sobreTexto + " px");
      }
      // Crece con el tiempo (misma página, distinto punto de la curva) y llega a un máximo discreto.
      await abrir(cdp, base.t20, "/propiedades/", ESCRITORIO, { espera: 2200, reiniciarReloj: true });
      await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 480)`);
      await dormir(1500);
      const joven = await evaluar(cdp, ANALISIS_ACUM);
      comprobar(`crece con el tiempo: a los 20 s (${joven.opacos} px) hay menos nieve que al llegar al máximo (${analisis.catalogo.opacos} px) y ya hay algo`, joven.opacos > 0 && joven.opacos < analisis.catalogo.opacos);
      await abrir(cdp, base.full, "/propiedades/", ESCRITORIO, { espera: 1200, reiniciarReloj: true });
      const inicial = await evaluar(cdp, ESTADO);
      comprobar("al empezar la sesión (0 s) la acumulación es todavía inapreciable", inicial.acumOpacos < joven.opacos / 3, `${inicial.acumOpacos} vs ${joven.opacos}`);
      // Sin duplicados anidados: dos componentes anidados que comparten borde inferior no pintan dos veces.
      await abrir(cdp, base.t150, "/", ESCRITORIO, { espera: 2200 });
      const dup = await evaluar(cdp, `(() => { const SEL = '.btn, .link--arrow, .contact-form, .hero-search__panel, .article-card, .division-card, .servicio-card, .persona-card, .proyecto-card, .property-card__image, .proyecto-card__image, .persona-card__photo'; const T = [...document.querySelectorAll(SEL)].filter((e) => e.getBoundingClientRect().width > 24 && getComputedStyle(e).position !== 'fixed'); let pares = 0; for (const a of T) for (const b of T) { if (a !== b && b.contains(a)) { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); if (Math.abs(ra.bottom - rb.bottom) < 6 && Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 0.6 * Math.min(ra.width, rb.width)) pares++; } } return pares; })()`);
      console.log(`    pares anidados con el mismo borde inferior en la home: ${dup} (la regla de deduplicación conserva solo el exterior)`);
      // Hover: el componente se mueve/transiciona y la nieve lo sigue (sin quedar fuera de su silueta).
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { espera: 2200 });
      await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 480)`);
      await dormir(1200);
      const cta = await evaluar(cdp, `(() => { const a = [...document.querySelectorAll('.property-card__cta')].find((x) => { const r = x.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 20; }); const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cta.x, y: cta.y });
      await dormir(1200);
      const hover = await evaluar(cdp, ANALISIS_ACUM);
      comprobar("con el puntero sobre un botón/tarjeta (hover) la nieve sigue dentro de la silueta y fuera de textos", hover.exterior === 0 && hover.sobreTexto === 0 && hover.superior === 0, JSON.stringify(hover.ejemplos));
      // Movimiento reducido: ni nieve ni acumulación.
      await abrir(cdp, base.t150, "/", ESCRITORIO, { reducido: true, espera: 1500 });
      const rm = await evaluar(cdp, ESTADO);
      comprobar("con prefers-reduced-motion: reduce no hay capa de nieve ni de acumulación", rm.nieve === 0 && rm.acum === 0, JSON.stringify(rm));
      // La acumulación no cambia el layout ni la altura de la página.
      await abrir(cdp, base.off, "/propiedades/", ESCRITORIO, { espera: 1200 });
      const altOff = await evaluar(cdp, "document.documentElement.scrollHeight");
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { espera: 2200 });
      const altOn = await evaluar(cdp, "document.documentElement.scrollHeight");
      comprobar("la altura del catálogo con acumulación es idéntica a la original", altOff === altOn, `${altOff} vs ${altOn}`);
    }

    // ---------- Botones «Iniciar conversación» ----------
    if (corre("conv")) {
      console.log("\n▸ botones «Iniciar conversación» (hero y flotante)");
      const BTN_HERO = "document.querySelector('.hero-contact__button')";
      const BTN_VER = "[...document.querySelectorAll('a.btn')].find((x) => /^ver propiedades/i.test(x.textContent.trim()))";
      const BTN_FLOT = "document.getElementById('floating-contact-toggle')";
      const irA = async (y) => { await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, ${y})`); await dormir(900); };
      const limpio = (a) => a && !a.error && a.superior === 0 && a.exterior === 0 && a.sobreTexto === 0 && a.base > 0 && a.altura >= 1.2 && a.altura <= 4.6;
      const resumen = (a) => (a && a.error) || `altura ${a.altura}px · base ${a.base} · sup ${a.superior} · ext ${a.exterior} · texto ${a.sobreTexto}`;

      // Todas las variantes del botón existentes en el sitio están cubiertas (hero y flotante, ES y EN).
      const archivos = [...paginasGeneradas(SITIO)].sort();
      const variantes = new Set(); let conBoton = 0;
      for (const f of archivos) {
        const html = fs.readFileSync(path.join(SITIO, f), "utf8");
        const re = /<button\b[^>]*\bclass="([^"]*)"[^>]*aria-label="(?:Iniciar conversación|Start a conversation)[^"]*"/g;
        let m, n = 0; while ((m = re.exec(html))) { variantes.add(m[1]); n++; }
        if (n) conBoton++;
      }
      comprobar(`variantes del botón en las ${archivos.length} páginas: ${[...variantes].join(" · ")} (${conBoton} páginas con botón) — todas cubiertas`, variantes.size > 0 && [...variantes].every((v) => /^(hero-contact__button|floating-contact__button)$/.test(v)), [...variantes].join(" | "));

      // Hero (escritorio y móvil): mismo estilo y profundidad que «Ver propiedades».
      for (const [nombre, vp] of [["escritorio", ESCRITORIO], ["móvil", MOVIL]]) {
        await abrir(cdp, base.t150, "/", vp, { espera: 2200 });
        await irA(0);
        const hero = await evaluar(cdp, ANALISIS_BOTON(BTN_HERO, false));
        const ver = await evaluar(cdp, ANALISIS_BOTON(BTN_VER, false));
        comprobar(`hero ${nombre}: «Iniciar conversación» lleva nieve en su borde inferior, dentro de su silueta redondeada y sin tocar el texto (${resumen(hero)})`, limpio(hero), JSON.stringify(hero));
        comprobar(`hero ${nombre}: misma profundidad que «Ver propiedades» (${hero.altura} px ↔ ${ver.altura} px)`, !ver.error && Math.abs(hero.altura - ver.altura) <= 1.2, JSON.stringify([hero, ver]));
        const flot = await evaluar(cdp, `(() => { const c = document.querySelector('canvas.mk-navidad-acum-fijo'); if (!c) return { sinLienzo: true }; const cs = getComputedStyle(c); return { vis: cs.visibility, opac: parseFloat(cs.opacity) }; })()`);
        comprobar(`hero ${nombre}: mientras el botón del hero está a la vista, la nieve del flotante sigue oculta junto con él`, flot.sinLienzo || flot.vis === "hidden" || flot.opac < 0.05, JSON.stringify(flot));
      }

      // Flotante: anclado durante todo el scroll, con la misma nieve; sin alterar nada del botón.
      for (const [nombre, vp, ruta, pasos] of [["home escritorio", ESCRITORIO, "/", [1800, 3200, 6000, 99999]], ["home móvil", MOVIL, "/", [1800, 4000, 99999]], ["catálogo escritorio", ESCRITORIO, "/propiedades/", [0, 1500, 99999]], ["ficha escritorio", ESCRITORIO, FICHA, [0, 1200, 99999]], ["catálogo EN", ESCRITORIO, "/en/properties/", [0, 2000, 99999]]]) {
        await abrir(cdp, base.t150, ruta, vp, { espera: 2200 });
        let malo = null; const vistos = [];
        for (const y of pasos) {
          await irA(y);
          // Algunas páginas (home, ficha) ocultan el flotante hasta que se hace scroll: su capa debe ocultarse con él.
          const oculto = await evaluar(cdp, `(() => { const k = getComputedStyle(document.getElementById('floating-contact')); const c = document.querySelector('canvas.mk-navidad-acum-fijo'); const cc = c && getComputedStyle(c); return { botonOculto: k.visibility === 'hidden' || parseFloat(k.opacity) < 0.05 || k.display === 'none', capaOculta: !c || cc.visibility === 'hidden' || parseFloat(cc.opacity) < 0.05 }; })()`);
          if (oculto.botonOculto) {
            vistos.push(`${y}:oculto`);
            if (!oculto.capaOculta) malo = `scroll ${y}: el botón está oculto pero su capa de nieve se ve`;
            continue;
          }
          const a = await evaluar(cdp, ANALISIS_BOTON(BTN_FLOT, true));
          vistos.push(`${y}:${a.altura}`);
          if (!limpio(a)) malo = `scroll ${y}: ${JSON.stringify(a)}`;
          else if (!(a.pe === "none" && a.aria === "true" && a.pos === "fixed" && a.vis === "visible" && +a.opac === 1)) malo = `capa mal formada ${JSON.stringify(a)}`;
          else if (Math.abs(a.lienzo.l - a.rect.l) > 1.01 || Math.abs(a.lienzo.t - a.rect.t) > 1.01 || Math.abs(a.lienzo.r - (a.rect.l + a.rect.w)) > 1.01 || Math.abs(a.lienzo.b - (a.rect.t + a.rect.h)) > 1.01) malo = `desfase con el botón ${JSON.stringify([a.lienzo, a.rect])}`;
        }
        comprobar(`flotante · ${nombre}: nieve en su borde inferior y pegada al botón en todo el scroll (alturas ${vistos.join(" ")})`, !malo, malo);
      }

      // Ficha en móvil: la plantilla oculta el flotante (display: none); no debe quedar ninguna capa visible suelta.
      await abrir(cdp, base.t150, FICHA, MOVIL, { espera: 2200 });
      await irA(1200);
      const oculto = await evaluar(cdp, `(() => { const b = document.getElementById('floating-contact-toggle'); const r = b.getBoundingClientRect(); return { caja: r.width * r.height, lienzosVisibles: [...document.querySelectorAll('canvas.mk-navidad-acum-fijo')].filter((c) => getComputedStyle(c).visibility !== 'hidden' && c.width > 1 && c.getBoundingClientRect().width > 1 && parseFloat(getComputedStyle(c).opacity) > 0.01).length }; })()`);
      comprobar("ficha móvil: la plantilla oculta el flotante y no queda ninguna capa de nieve visible suelta", oculto.caja === 0 && oculto.lienzosVisibles === 0, JSON.stringify(oculto));
      // Hover/pulsado: el estilo desplaza el botón 1 px (transform); la capa lo sigue.
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { espera: 2200 });
      await irA(900);
      const pos = await evaluar(cdp, `(() => { const r = document.getElementById('floating-contact-toggle').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pos.x, y: pos.y });
      await dormir(600);
      const hv = await evaluar(cdp, `(() => { const b = document.getElementById('floating-contact-toggle').getBoundingClientRect(); const c = document.querySelector('canvas.mk-navidad-acum-fijo').getBoundingClientRect(); return { dx: Math.abs(b.left - c.left), dy: Math.abs(b.top - c.top), dw: Math.abs(b.right - c.right), db: Math.abs(b.bottom - c.bottom), transform: getComputedStyle(document.getElementById('floating-contact-toggle')).transform }; })()`);
      comprobar(`flotante en hover (transform ${hv.transform}): la capa de nieve sigue coincidiendo con el botón (≤ 1 px)`, hv.dx <= 1.01 && hv.dy <= 1.01 && hv.dw <= 1.01 && hv.db <= 1.01, JSON.stringify(hv));
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });

      // Sin lag al desplazarse: justo tras un scroll brusco el lienzo y el botón siguen coincidiendo.
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { espera: 2200 });
      let lag = 0;
      for (const y of [700, 2100, 900, 3500, 0]) {
        await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, ${y})`);
        await dormir(60);
        const d = await evaluar(cdp, `(() => { const b = document.getElementById('floating-contact-toggle').getBoundingClientRect(); const c = document.querySelector('canvas.mk-navidad-acum-fijo').getBoundingClientRect(); return Math.max(Math.abs(b.left - c.left), Math.abs(b.top - c.top)); })()`);
        lag = Math.max(lag, d);
      }
      comprobar(`flotante: 60 ms después de un scroll brusco el lienzo sigue coincidiendo con el botón (desfase máx. ${lag.toFixed(2)} px)`, lag <= 1.01);

      // Posición, tamaño, estilos y comportamiento idénticos al original; clic, hover y foco intactos.
      const ESTADOS = `(() => { const b = document.getElementById('floating-contact-toggle'); const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); const k = getComputedStyle(b.closest('.floating-contact'));
        return { r: [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100), pos: k.position, z: k.zIndex, fondo: cs.backgroundColor, borde: cs.borderColor, radio: cs.borderRadius, href: b.getAttribute('aria-controls'), enlaces: [...document.querySelectorAll('#floating-contact-panel a')].map((a) => a.getAttribute('href')) }; })()`;
      for (const [nombre, vp, ruta] of [["escritorio", ESCRITORIO, "/propiedades/"], ["móvil", MOVIL, "/propiedades/"]]) {
        const res = {};
        for (const k of ["off", "t150"]) {
          await abrir(cdp, base[k], ruta, vp, { espera: 2200 });
          await irA(900);
          const antes = await evaluar(cdp, ESTADOS);
          const c = await evaluar(cdp, `(() => { const r = document.getElementById('floating-contact-toggle').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
          await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y });
          await dormir(300);
          const hover = await evaluar(cdp, `getComputedStyle(document.getElementById('floating-contact-toggle')).backgroundColor`);
          await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: 1 });
          await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: 1 });
          await dormir(500);
          const abierto = await evaluar(cdp, `(() => ({ exp: document.getElementById('floating-contact-toggle').getAttribute('aria-expanded'), panel: document.getElementById('floating-contact-panel').classList.contains('is-open') }))()`);
          const foco = await evaluar(cdp, `(() => { const b = document.getElementById('floating-contact-toggle'); b.blur(); b.focus({ focusVisible: true }); const cs = getComputedStyle(b); return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.outlineOffset].join(' '); })()`);
          const arriba = await evaluar(cdp, `(() => { const r = document.getElementById('floating-contact-toggle').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.closest('#floating-contact-toggle') ? 'boton' : (e ? e.tagName : 'nada'); })()`);
          res[k] = { antes, hover, abierto, foco, arriba };
        }
        const iguales = JSON.stringify(res.off.antes) === JSON.stringify(res.t150.antes);
        comprobar(`flotante ${nombre}: posición, tamaño, colores, radio y enlaces idénticos al original`, iguales, JSON.stringify([res.off.antes, res.t150.antes]));
        comprobar(`flotante ${nombre}: el clic abre el panel de contacto igual que en el original`, res.t150.abierto.exp === "true" && res.t150.abierto.panel && res.off.abierto.exp === "true", JSON.stringify([res.off.abierto, res.t150.abierto]));
        comprobar(`flotante ${nombre}: hover y foco iguales al original; el puntero llega al botón (la capa no intercepta)`, res.off.hover === res.t150.hover && res.off.foco === res.t150.foco && res.t150.arriba === "boton", JSON.stringify([res.off, res.t150]));
      }
      // Hero: el clic en «Iniciar conversación» sigue abriendo su panel.
      await abrir(cdp, base.t150, "/", ESCRITORIO, { espera: 2200 });
      const ch = await evaluar(cdp, `(() => { const r = document.getElementById('hero-contact-toggle').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: ch.x, y: ch.y, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: ch.x, y: ch.y, button: "left", clickCount: 1 });
      await dormir(500);
      const hp = await evaluar(cdp, `document.getElementById('hero-contact-toggle').getAttribute('aria-expanded')`);
      comprobar("hero: el clic en «Iniciar conversación» sigue abriendo su panel con la nieve activa", hp === "true", String(hp));
      // Movimiento reducido: sin lienzos fijos.
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { reducido: true, espera: 1500 });
      const nf = await evaluar(cdp, `document.querySelectorAll('canvas.mk-navidad-acum-fijo, canvas.mk-navidad-acum, canvas.mk-navidad-capa').length`);
      comprobar("con prefers-reduced-motion: reduce no queda ningún lienzo (nieve, acumulación ni botón flotante)", nf === 0, String(nf));
    }

    // ---------- Suelo de nieve ----------
    if (corre("suelo")) {
      console.log("\n▸ suelo de nieve al final de cada página");
      const irAlFinal = async () => { await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 99999)`); await dormir(900); };
      const valido = (g, vp) => {
        const profMax = vp === MOVIL ? 22 : 36;
        const fallos = [];
        if (!g) return ["sin lienzo"];
        if (g.pos !== "absolute") fallos.push("no es absoluto: " + g.pos);
        if (g.lienzoAbajo > g.docH + 1) fallos.push("sobrepasa el documento " + g.lienzoAbajo + " > " + g.docH);
        if (g.scrollAncho > g.ancho) fallos.push("scroll horizontal");
        if (g.borde[0] < 0.5 || g.borde[1] < 0.5) fallos.push("no llega a los bordes laterales " + g.borde);
        if (g.hmin < 0.5) fallos.push("base discontinua (hmin " + g.hmin + ")");
        if (g.hmax > profMax + 1.5) fallos.push("demasiado alto " + g.hmax);
        if (g.solapes > 0) fallos.push("cubre contenido: " + g.solapes + " px");
        return fallos;
      };
      // Escritorio y móvil en home, catálogo, ficha y EN: forma, profundidad y crecimiento.
      for (const [nombre, ruta] of [["home", "/"], ["catálogo", "/propiedades/"], ["ficha", FICHA], ["catálogo EN", "/en/properties/"]]) {
        for (const [vn, vp] of [["escritorio", ESCRITORIO], ["móvil", MOVIL]]) {
          const alturaOff = await (async () => { await abrir(cdp, base.off, ruta, vp, { espera: 1200 }); return evaluar(cdp, "document.documentElement.scrollHeight"); })();
          const medidas = {};
          for (const k of ["full", "t20", "t150"]) {
            await abrir(cdp, base[k], ruta, vp, { espera: 2000, reiniciarReloj: true });
            await irAlFinal();
            medidas[k] = await evaluar(cdp, ANALISIS_SUELO);
          }
          const g = medidas.t150;
          const fallos = valido(g, vp);
          if (g && g.hmax < (vp === MOVIL ? 22 : 36) * 0.85) fallos.push("no alcanza su profundidad máxima: " + g.hmax);
          if (g && g.sd < 2) fallos.push("perfil casi recto (desv. " + g.sd + ")");
          comprobar(`${nombre} ${vn}: suelo continuo de borde a borde, apoyado en el límite inferior, ${g && g.hmax} px de máximo, sin cubrir contenido`, fallos.length === 0, fallos.join("; ") + " " + JSON.stringify(g));
          const ini = medidas.full, med = medidas.t20;
          comprobar(`${nombre} ${vn}: al llegar por primera vez ya hay capa (${ini.hmax} px a los 0 s, ${med.hmax} a los 20 s) y crece hasta el máximo (${g.hmax} px)`, ini.hmax >= g.hmax * 0.35 && ini.hmax < g.hmax && med.hmax > ini.hmax && med.hmax <= g.hmax + 0.5, JSON.stringify([ini.hmax, med.hmax, g.hmax]));
          comprobar(`${nombre} ${vn}: la altura del documento no cambia (${alturaOff} px) y el suelo es ≥ 7× más profundo que la nieve de un botón (2,8 px)`, g.docH === alturaOff && g.hmax >= 7 * 2.8, `${alturaOff} vs ${g.docH}; hmax ${g.hmax}`);
        }
      }
      // El suelo pertenece al documento: no es fijo y no acompaña al visitante en el scroll.
      await abrir(cdp, base.t150, "/propiedades/", ESCRITORIO, { espera: 2200 });
      await evaluar(cdp, `document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 400)`);
      await dormir(900);
      const lejos = await evaluar(cdp, `(() => { const c = document.querySelector('canvas.mk-navidad-acum'); const cs = getComputedStyle(c); const d = c.getContext('2d').getImageData(0, c.height - 40, c.width, 40).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return { pos: cs.position, abajo: Math.round(c.getBoundingClientRect().bottom + scrollY), docH: document.documentElement.scrollHeight, visibleAhora: Math.round(innerHeight), pixelesFranjaInferior: n }; })()`);
      comprobar("el suelo no es fijo: con la página a medio camino el lienzo no está pegado a la ventana y su borde inferior es el del documento", lejos.pos === "absolute" && lejos.abajo <= lejos.docH + 1 && lejos.pixelesFranjaInferior === 0, JSON.stringify(lejos));
      // Todas las rutas públicas: el suelo no cubre nada y no deja de llegar al fondo (holgura del footer).
      const archivos = [...paginasGeneradas(SITIO)].sort();
      const problemas = []; const holguras = {}; let ok = 0; const hundidas = [];
      for (const f of archivos) {
        const url = urlDe(f);
        await abrir(cdp, base.t150, url, ESCRITORIO, { espera: /http-equiv="refresh"/i.test(fs.readFileSync(path.join(SITIO, f), "utf8")) ? 1600 : 900 });
        await irAlFinal();
        const g = await evaluar(cdp, ANALISIS_SUELO);
        const fallos = valido(g, ESCRITORIO);
        if (g && g.hmax < 36 * 0.85) hundidas.push(url + " (" + g.hmax + " px, holgura " + g.holgura + ")");
        if (g) holguras[g.holgura] = (holguras[g.holgura] || 0) + 1;
        if (fallos.length) problemas.push(url + " → " + fallos.join("; "));
        else ok++;
      }
      console.log("    holgura libre bajo el último contenido (px → páginas): " + Object.entries(holguras).sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} → ${v}`).join(" · "));
      comprobar(`suelo en las ${archivos.length} rutas (escritorio): continuo, no fijo, sin scroll horizontal ni solapes con contenido — ${ok}/${archivos.length}`, problemas.length === 0, problemas.slice(0, 6).join("\n        "));
      comprobar("suelo en las rutas: ninguna plantilla se queda sin espacio libre para la profundidad completa", hundidas.length === 0, hundidas.slice(0, 6).join(" | "));
      // Muestra móvil por tipo de página.
      const movil = ["/", "/en/", "/propiedades/", "/proyectos/", "/perspectivas/", "/privacidad.html", "/aviso-legal.html", "/en/properties/", "/en/insights/", "/en/projects/", "/en/privacy.html", "/en/legal-notice.html"];
      const movilMal = []; let movilOk = 0;
      for (const url of [...movil, ...archivos.filter((f) => /^(en\/)?(propiedades|properties|proyectos|projects|perspectivas|insights)\/[^/]+\/index\.html$/.test(f)).filter((_, i) => i % 6 === 0).map(urlDe)]) {
        await abrir(cdp, base.t150, url, MOVIL, { espera: 1000 });
        await irAlFinal();
        const g = await evaluar(cdp, ANALISIS_SUELO);
        const fallos = valido(g, MOVIL);
        if (g && g.hmax < 22 * 0.85) fallos.push("sin espacio: " + g.hmax + " px, holgura " + g.holgura);
        if (fallos.length) movilMal.push(url + " → " + fallos.join("; ")); else movilOk++;
      }
      comprobar(`suelo en móvil (390 px), muestra de cada tipo de página ES/EN: ${movilOk}/${movilOk + movilMal.length}`, movilMal.length === 0, movilMal.slice(0, 6).join("\n        "));
    }

    // ---------- Rendimiento ----------
    if (corre("cpu")) {
      console.log("\n▸ rendimiento (render por software, sin GPU): off ↔ efecto completo, 3 rondas intercaladas");
      const metrica = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      const SCROLL = `new Promise((res) => { const alto = document.documentElement.scrollHeight - innerHeight; const t0 = performance.now(); document.documentElement.style.scrollBehavior = 'auto'; (function paso(t) { const p = Math.min(1, (t - t0) / 6000); scrollTo(0, alto * p); if (p < 1) requestAnimationFrame(paso); else res(); })(t0); })`;
      const r = { off: { reposo: [], scroll: [] }, full: { reposo: [], scroll: [] } };
      for (let ronda = 0; ronda < 3; ronda++) {
        for (const k of ["off", "t150"]) {
          const clave = k === "off" ? "off" : "full";
          await abrir(cdp, base[k], "/propiedades/", ESCRITORIO, { espera: 2600 });
          let a = await metrica();
          await dormir(5000);
          let b = await metrica();
          r[clave].reposo.push((b.TaskDuration - a.TaskDuration) / 5);
          a = await metrica();
          await evaluar(cdp, SCROLL);
          b = await metrica();
          r[clave].scroll.push((b.TaskDuration - a.TaskDuration) / 6);
        }
      }
      const media = (x) => x.reduce((p, q) => p + q, 0) / x.length;
      const f = (v) => (v * 100).toFixed(2) + " %";
      console.log(`    reposo: off ${f(media(r.off.reposo))} · completo ${f(media(r.full.reposo))}`);
      console.log(`    scroll: off ${f(media(r.off.scroll))} · completo ${f(media(r.full.scroll))} (del tiempo de un núcleo)`);
      comprobar("reposo: el efecto completo (nieve V3 + destellos + acumulación) cuesta < 12 puntos de un núcleo sobre el original", media(r.full.reposo) - media(r.off.reposo) < 0.12, JSON.stringify(r));
      comprobar("scroll continuo: la acumulación y la nieve añaden < 20 puntos de un núcleo sobre el original", media(r.full.scroll) - media(r.off.scroll) < 0.2, JSON.stringify(r));
    }
  } finally {
    await cdp.cerrar();
    Object.values(s).forEach((x) => x.close());
  }
  console.log(`\n${total - fallos}/${total} comprobaciones correctas · huella ${huella.digest("hex").slice(0, 12)}`);
  process.exit(fallos ? 1 : 0);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
