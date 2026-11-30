#!/usr/bin/env node
"use strict";

/**
 * Regresión del Modo Navidad Premium 2026 (navegador real, sin dependencias nuevas).
 *
 * Sirve _site (compilado con `npm run build`, modo off) con navidad/vista-previa.js, un servidor por
 * modo, y en Chrome compara cada modo contra "off" (el sitio original) en escritorio y móvil:
 *
 *   1. off: ninguna etiqueta, canvas, ni recurso del módulo; cero peticiones nuevas.
 *   2. snow / snow-and-sparkles: una sola capa, aria-hidden, pointer-events: none, position: fixed,
 *      sin desplazamiento horizontal, sin cambiar la altura de la página.
 *   3. El layout (rectángulos de header/secciones/títulos/enlaces/campos/imágenes), los textos, los
 *      enlaces y los campos de formulario son idénticos a "off".
 *   4. Ningún punto de la página devuelve la capa en elementFromPoint (no intercepta clics).
 *   5. Sin errores de consola ni excepciones nuevas respecto a "off"; las únicas peticiones nuevas
 *      son /navidad/navidad-2026.css y .js (ninguna a terceros).
 *   6. La capa pinta (píxeles con alfa) y los destellos son cálidos (champán) solo en snow-and-sparkles.
 *   7. prefers-reduced-motion: reduce → no hay capa. Pestaña oculta → la animación se congela.
 *   8. Navegación y formulario siguen funcionando con el efecto activo (sin enviar el formulario).
 *   9. Coste de CPU del efecto (TaskDuration) en reposo.
 * Meta Pixel / CAPI: las peticiones a facebook.*, fbcdn.* y *.workers.dev se bloquean en el navegador.
 *
 * Uso: node scripts/verificar-navidad.js [--capturas <carpeta>] [--chrome <ruta>] [--rapido]
 *   --capturas  además guarda capturas comparables (mismo encuadre, semilla fija) de los tres modos.
 *   --rapido    espera menos para los destellos (no recomendado en CI).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { localizarChrome, lanzarChrome } = require("./lib/navegador");
const { iniciar } = require("../navidad/vista-previa");
const { MODOS } = require("../navidad/aplicar-navidad");

const SITIO = path.join(__dirname, "..", "_site");
const args = process.argv.slice(2);
const valor = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const RAPIDO = args.includes("--rapido");
const CARPETA_CAPTURAS = valor("--capturas") ? path.resolve(valor("--capturas")) : null;
const SEMILLA = 2026;
const RECETA = valor("--receta") || "v3"; // receta de nieve que se verifica (v3 = vigente; v1/v2 anteriores)
const ACUM = valor("--acumulacion") !== "0"; // acumulación inferior activa en snow y snow-and-sparkles (como en la config)

const BLOQUEO = ["*facebook.*", "*fbcdn.*", "*.workers.dev*"];
const VIEWPORTS = {
  escritorio: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  movil: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
};
const PAGINAS = [
  { id: "home-es", ruta: "/" },
  { id: "home-en", ruta: "/en/" },
  { id: "catalogo", ruta: "/propiedades/" },
  { id: "ficha", ruta: "/propiedades/" + encodeURIComponent("apartamento-—-p-h-colonial-towers") + "/" },
  { id: "perspectivas", ruta: "/perspectivas/" },
  { id: "proyectos", ruta: "/proyectos/" },
  { id: "legal", ruta: "/privacidad.html" },
];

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
  if (r.exceptionDetails) throw new Error("Error evaluando en la página: " + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
  return r.result.value;
}

// Toda la información de una página cargada, sin modificarla.
const SONDEO = `(() => {
  const capas = document.querySelectorAll('canvas.mk-navidad-capa');
  const capa = capas[0];
  const sinCapa = (el) => !(el.classList && el.classList.contains('mk-navidad-capa'));
  const redondeo = (n) => Math.round(n * 10) / 10;
  const elementos = [...document.querySelectorAll('header, main, section, footer, h1, h2, h3, a, button, input, select, textarea, img')].filter(sinCapa);
  const layout = elementos.map((el) => { const r = el.getBoundingClientRect(); return [el.tagName, el.id || '', (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0, 40), redondeo(r.left), redondeo(r.top + scrollY), redondeo(r.width), redondeo(r.height)].join('|'); });
  const textos = [...document.body.childNodes].filter(sinCapa).map((n) => (n.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).join('~');
  const enlaces = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
  const campos = [...document.querySelectorAll('form, input, select, textarea')].map((c) => c.tagName + ':' + (c.getAttribute('name') || c.getAttribute('action') || c.id || ''));
  const cs = capa ? getComputedStyle(capa) : null;
  const puntos = [];
  for (let fx = 0.04; fx < 1; fx += 0.12) for (let fy = 0.04; fy < 1; fy += 0.12) puntos.push([fx, fy]);
  const interceptado = puntos.filter(([fx, fy]) => { const e = document.elementFromPoint(fx * innerWidth, fy * innerHeight); return e && e.classList && (e.classList.contains('mk-navidad-capa') || e.classList.contains('mk-navidad-acum')); }).length;
  return {
    capas: capas.length,
    etiquetasModulo: document.querySelectorAll('script[data-mk-navidad], link[data-mk-navidad-estilos]').length,
    globalModulo: !!window.__mkNavidadCargado,
    capa: capa ? { ariaHidden: capa.getAttribute('aria-hidden'), role: capa.getAttribute('role'), posicion: cs.position, eventos: cs.pointerEvents, z: cs.zIndex, modo: capa.getAttribute('data-mk-navidad-modo'), ancho: capa.getBoundingClientRect().width, alto: capa.getBoundingClientRect().height, enBody: capa.parentNode === document.body } : null,
    scrollAncho: document.documentElement.scrollWidth, clienteAncho: document.documentElement.clientWidth,
    scrollAlto: document.documentElement.scrollHeight,
    layoutHash: layout.length + ':' + layout.join('\\n'),
    layoutN: layout.length,
    textos, enlaces, campos, interceptado,
  };
})()`;

// Estadísticas de píxeles de la capa: cobertura y píxeles "cálidos" (champán: más rojo que azul).
const PIXELES = `(() => {
  const c = document.querySelector('canvas.mk-navidad-capa'); if (!c) return null;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let con = 0, calidos = 0, blancos = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 3) continue; con++;
    if (d[i] - d[i + 2] > 14) calidos++; else blancos++;
  }
  return { total: d.length / 4, con, calidos, blancos, cobertura: con / (d.length / 4) };
})()`;

async function abrir(cdp, base, ruta, vp, opciones = {}) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { ...vp, screenWidth: vp.width, screenHeight: vp.height });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: !!vp.mobile });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: opciones.reducido ? "reduce" : "no-preference" }] });
  const cargada = cdp.una("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: base + ruta });
  await cargada;
  await dormir(opciones.espera !== undefined ? opciones.espera : 2800);
}

async function principal() {
  if (!fs.existsSync(path.join(SITIO, "index.html"))) throw new Error("Falta _site: ejecuta primero `npm run build` (con NAVIDAD_MODO sin definir / off).");
  if (fs.existsSync(path.join(SITIO, "navidad"))) throw new Error("_site/navidad existe: el build no está en modo off. Recompila con el modo off.");

  const servidores = {};
  const bases = {};
  for (const modo of MODOS) {
    servidores[modo] = await iniciar({ sitio: SITIO, modo, puerto: 0, semilla: SEMILLA, receta: RECETA, acumulacion: modo !== "off" && ACUM, acumT0: 150 }); // acumulación en su máximo para medir el peor caso y capturarla
    bases[modo] = "http://127.0.0.1:" + servidores[modo].address().port;
  }
  // Control para comparar rendimiento: con receta ≠ v1 se levanta además un servidor con la nieve actual (V1).
  if (RECETA === "v3") {
    servidores.v2 = await iniciar({ sitio: SITIO, modo: "snow-and-sparkles", puerto: 0, semilla: SEMILLA, receta: "v2", acumulacion: false });
    bases.v2 = "http://127.0.0.1:" + servidores.v2.address().port;
  }
  console.log("Receta de nieve verificada: " + RECETA);
  const cdp = await lanzarChrome(localizarChrome(valor("--chrome")));
  const errores = [];
  const peticiones = [];
  cdp.on((m) => {
    if (m.method === "Runtime.exceptionThrown") errores.push("excepción: " + ((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errores.push("console.error: " + m.params.args.map((a) => a.value || a.description || "").join(" ").slice(0, 160));
    else if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/ERR_BLOCKED_BY_CLIENT/.test(m.params.entry.text)) errores.push("log: " + m.params.entry.text.slice(0, 160) + " " + (m.params.entry.url || "").replace(/^https?:\/\/[^/]+/, ""));
    else if (m.method === "Network.requestWillBeSent") peticiones.push(m.params.request.url.replace(/^https?:\/\/127\.0\.0\.1:\d+/, ""));
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");
  await cdp.send("Network.setBlockedURLs", { urls: BLOQUEO });

  try {
    // ---------- Núcleo: cada página, cada viewport, cada modo ----------
    for (const [nombreVp, vp] of Object.entries(VIEWPORTS)) {
      for (const pagina of PAGINAS) {
        console.log(`\n▸ ${pagina.id} · ${nombreVp}`);
        const resultado = {};
        for (const modo of MODOS) {
          errores.length = 0;
          peticiones.length = 0;
          await abrir(cdp, bases[modo], pagina.ruta, vp);
          resultado[modo] = { sondeo: await evaluar(cdp, SONDEO), errores: errores.slice(), peticiones: peticiones.slice() };
        }
        const off = resultado.off;
        const nombre = (t) => `${pagina.id}/${nombreVp}: ${t}`;
        comprobar(nombre("off — sin canvas, etiquetas ni módulo"), off.sondeo.capas === 0 && off.sondeo.etiquetasModulo === 0 && !off.sondeo.globalModulo);
        comprobar(nombre("off — sin peticiones al módulo"), !off.peticiones.some((u) => u.includes("/navidad/")));
        comprobar(nombre("la página original carga (hay layout)"), off.sondeo.layoutN > 5, "elementos medidos: " + off.sondeo.layoutN);
        for (const modo of ["snow", "snow-and-sparkles"]) {
          const r = resultado[modo];
          const s = r.sondeo;
          const c = s.capa;
          const t = (x) => nombre(`${modo} — ${x}`);
          comprobar(t("una sola capa decorativa, aria-hidden, no interactiva y fija"), s.capas === 1 && !!c && c.ariaHidden === "true" && c.role === "presentation" && c.eventos === "none" && c.posicion === "fixed" && c.z === "50" && c.enBody && c.modo === modo, JSON.stringify(c));
          comprobar(t("la capa cubre exactamente la ventana"), !!c && Math.round(c.ancho) === s.clienteAncho && Math.round(c.alto) === vp.height, JSON.stringify(c));
          comprobar(t("sin desplazamiento horizontal"), s.scrollAncho <= s.clienteAncho, `scrollWidth ${s.scrollAncho} > ${s.clienteAncho}`);
          comprobar(t("la altura de la página no cambia"), s.scrollAlto === off.sondeo.scrollAlto, `${s.scrollAlto} vs ${off.sondeo.scrollAlto}`);
          comprobar(t("layout idéntico a off (header, secciones, títulos, enlaces, campos, imágenes)"), s.layoutHash === off.sondeo.layoutHash, s.layoutHash === off.sondeo.layoutHash ? "" : primeraDiferencia(off.sondeo.layoutHash, s.layoutHash));
          comprobar(t("textos idénticos a off"), s.textos === off.sondeo.textos);
          comprobar(t("enlaces y campos de formulario idénticos a off"), JSON.stringify(s.enlaces) === JSON.stringify(off.sondeo.enlaces) && JSON.stringify(s.campos) === JSON.stringify(off.sondeo.campos));
          comprobar(t("la capa no intercepta ningún punto (elementFromPoint)"), s.interceptado === 0, s.interceptado + " puntos");
          const nuevosErrores = r.errores.filter((e) => !off.errores.includes(e));
          comprobar(t("sin errores de consola nuevos (off: " + off.errores.length + ")"), nuevosErrores.length === 0, nuevosErrores.join(" | "));
          const nuevas = r.peticiones.filter((u) => !off.peticiones.includes(u));
          comprobar(t(`solo ${ACUM ? 3 : 2} peticiones nuevas, todas locales del módulo`), nuevas.length === (ACUM ? 3 : 2) && nuevas.every((u) => /^\/navidad\/navidad(-acumulacion)?-2026\.(css|js)$/.test(u)), nuevas.join(", "));
        }
      }
    }

    // ---------- Píxeles: la nieve se ve, los destellos solo en su modo ----------
    console.log("\n▸ píxeles de la capa (home ES, escritorio)");
    const px = {};
    for (const modo of ["snow", "snow-and-sparkles"]) {
      await abrir(cdp, bases[modo], "/", VIEWPORTS.escritorio, { espera: RAPIDO ? 9000 : 14000 });
      px[modo] = await evaluar(cdp, PIXELES);
    }
    comprobar("snow — la nieve pinta y es de baja densidad (cobertura < 1,5 %)", px.snow.con > 0 && px.snow.cobertura < 0.015, JSON.stringify(px.snow));
    comprobar("snow — sin destellos cálidos", px.snow.calidos === 0, JSON.stringify(px.snow));
    comprobar("snow-and-sparkles — hay destellos champán visibles", px["snow-and-sparkles"].calidos > 0, JSON.stringify(px["snow-and-sparkles"]));
    comprobar("snow-and-sparkles — los destellos son esporádicos (< 0,15 % de la pantalla)", px["snow-and-sparkles"].calidos / px["snow-and-sparkles"].total < 0.0015, JSON.stringify(px["snow-and-sparkles"]));
    console.log(`    (cobertura nieve ${(px.snow.cobertura * 100).toFixed(3)} %; destellos ${px["snow-and-sparkles"].calidos} px de ${px["snow-and-sparkles"].total})`);

    // ---------- prefers-reduced-motion ----------
    console.log("\n▸ prefers-reduced-motion: reduce");
    for (const modo of ["snow", "snow-and-sparkles"]) {
      await abrir(cdp, bases[modo], "/", VIEWPORTS.escritorio, { reducido: true });
      const s = await evaluar(cdp, `({ capas: document.querySelectorAll('canvas.mk-navidad-capa').length })`);
      comprobar(`${modo} — con movimiento reducido no hay capa ni animación`, s.capas === 0, JSON.stringify(s));
    }
    // El cambio en caliente también se respeta.
    await abrir(cdp, bases.snow, "/", VIEWPORTS.escritorio);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await dormir(400);
    comprobar("snow — al activar «reducir movimiento» con la página abierta, la capa se retira", (await evaluar(cdp, `document.querySelectorAll('canvas.mk-navidad-capa').length`)) === 0);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await dormir(400);
    comprobar("snow — y reaparece al desactivarlo", (await evaluar(cdp, `document.querySelectorAll('canvas.mk-navidad-capa').length`)) === 1);

    // ---------- Pausa con la pestaña oculta ----------
    console.log("\n▸ pestaña oculta");
    await abrir(cdp, bases["snow-and-sparkles"], "/", VIEWPORTS.escritorio);
    const instantanea = `document.querySelector('canvas.mk-navidad-capa').toDataURL().length + ':' + document.querySelector('canvas.mk-navidad-capa').toDataURL().slice(-120)`;
    await evaluar(cdp, `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));`);
    await dormir(300);
    const oculta1 = await evaluar(cdp, instantanea);
    await dormir(700);
    const oculta2 = await evaluar(cdp, instantanea);
    comprobar("con la pestaña oculta la animación se congela", oculta1 === oculta2);
    await evaluar(cdp, `Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'));`);
    await dormir(700);
    const visible = await evaluar(cdp, instantanea);
    comprobar("y se reanuda al volver a verse", visible !== oculta2);

    // ---------- Navegación y formulario con el efecto activo ----------
    console.log("\n▸ navegación y formulario con el efecto activo");
    for (const [nombreVp, vp] of Object.entries(VIEWPORTS)) {
      // Enlace interno real («Contacto»): clic real en su centro. El sitio hace scroll suave hasta #contacto;
      // se mide igual en "off" (control) y con el efecto activo.
      const llegada = {};
      for (const modo of ["off", "snow-and-sparkles"]) {
        await abrir(cdp, bases[modo], "/", vp);
        const destino = await evaluar(cdp, `(() => { for (const a of document.querySelectorAll('a[href="#contacto"]')) { const cs = getComputedStyle(a); if (cs.visibility !== 'visible' || cs.pointerEvents === 'none') continue; a.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = a.getBoundingClientRect(); if (r.width === 0 || r.height === 0 || r.top < 0 || r.bottom > innerHeight) continue; const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (e && a.contains(e)) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } return null; })()`);
        if (!destino) { llegada[modo] = null; continue; }
        await dormir(300);
        await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: destino.x, y: destino.y, button: "left", clickCount: 1 });
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: destino.x, y: destino.y, button: "left", clickCount: 1 });
        // El sitio usa scroll-behavior: smooth: se espera a que el scroll se estabilice (máx. 12 s).
        let previo = -1;
        for (let i = 0; i < 48; i++) {
          await dormir(250);
          const y = await evaluar(cdp, "Math.round(scrollY)");
          if (y === previo && i > 3) break;
          previo = y;
        }
        llegada[modo] = await evaluar(cdp, `Math.round(document.getElementById('contacto').getBoundingClientRect().top)`);
      }
      comprobar(`${nombreVp}: un clic real sobre un enlace interno navega igual que en off (la capa no lo bloquea)`, llegada.off !== null && llegada.off === llegada["snow-and-sparkles"] && llegada.off <= 120, JSON.stringify(llegada));
      // Campo del formulario: foco, escritura real. NO se envía el formulario.
      await evaluar(cdp, `document.getElementById('field-nombre').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await dormir(500);
      const campo = await evaluar(cdp, `(() => { const r = document.getElementById('field-nombre').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: campo.x, y: campo.y, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: campo.x, y: campo.y, button: "left", clickCount: 1 });
      await cdp.send("Input.insertText", { text: "Prueba visual" });
      const escrito = await evaluar(cdp, `({ valor: document.getElementById('field-nombre').value, activo: document.activeElement && document.activeElement.id })`);
      comprobar(`${nombreVp}: se puede escribir en el formulario de contacto con el efecto activo (sin enviarlo)`, escrito.valor === "Prueba visual" && escrito.activo === "field-nombre", JSON.stringify(escrito));
    }

    // ---------- Coste de CPU en reposo ----------
    console.log("\n▸ coste de CPU en reposo (home ES, escritorio, 6 s)");
    const cpu = {};
    for (const modo of MODOS) {
      await abrir(cdp, bases[modo], "/", VIEWPORTS.escritorio, { espera: 2500 });
      const metrica = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      const a = await metrica();
      await dormir(6000);
      const b = await metrica();
      cpu[modo] = { tarea: (b.TaskDuration - a.TaskDuration) / 6, script: (b.ScriptDuration - a.ScriptDuration) / 6 };
      console.log(`    ${modo.padEnd(18)} tareas ${(cpu[modo].tarea * 100).toFixed(2)} % · script ${(cpu[modo].script * 100).toFixed(2)} % de un núcleo`);
    }
    // Referencia medida en este mismo Chrome sin GPU (--disable-gpu): un <canvas> de pantalla completa vacío ya cuesta ~4,5 %
    // (copia del lienzo por fotograma). Con aceleración por GPU el coste real es bastante menor. Es una guarda contra regresiones.
    if (RECETA === "v3") {
      // A/B intercalado V2 ↔ receta actual (3 rondas) para anular la deriva de la máquina.
      const ab = { v2: [], [RECETA]: [] };
      const metrica = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      for (let ronda = 0; ronda < 3; ronda++) {
        for (const [nombre, base] of [["v2", bases.v2], [RECETA, bases["snow-and-sparkles"]]]) {
          await abrir(cdp, base, "/", VIEWPORTS.escritorio, { espera: 2500 });
          const a = await metrica();
          await dormir(6000);
          const b = await metrica();
          ab[nombre].push((b.TaskDuration - a.TaskDuration) / 6);
        }
      }
      const media = (x) => x.reduce((p, q) => p + q, 0) / x.length;
      console.log(`    A/B (3 rondas, snow-and-sparkles): V2 (sin acumulación) ${(media(ab.v2) * 100).toFixed(2)} % · ${RECETA} ${(media(ab[RECETA]) * 100).toFixed(2)} % de un núcleo`);
      comprobar(`${RECETA} (con acumulación) no empeora apreciablemente el rendimiento frente a V2 (diferencia < 3 puntos de un núcleo)`, media(ab[RECETA]) - media(ab.v2) < 0.03, JSON.stringify(ab));
    }
    comprobar("el efecto consume < 12 % de un núcleo en reposo (escritorio, render por software)", cpu["snow-and-sparkles"].tarea - cpu.off.tarea < 0.12, JSON.stringify(cpu));

    // ---------- Capturas comparables ----------
    if (CARPETA_CAPTURAS) {
      console.log("\n▸ capturas → " + CARPETA_CAPTURAS);
      fs.mkdirSync(CARPETA_CAPTURAS, { recursive: true });
      const escenas = [
        { id: "01-home-hero-oscuro", ruta: "/", vp: "escritorio", seccion: null },
        { id: "02-home-propiedades-claro", ruta: "/", vp: "escritorio", seccion: "#propiedades" },
        { id: "03-home-contacto-oscuro", ruta: "/", vp: "escritorio", seccion: "#contacto" },
        { id: "04-ficha-propiedad", ruta: PAGINAS[3].ruta, vp: "escritorio", seccion: null },
        { id: "05-catalogo", ruta: "/propiedades/", vp: "escritorio", seccion: null },
        { id: "06-movil-hero", ruta: "/", vp: "movil", seccion: null },
        { id: "07-movil-propiedades-claro", ruta: "/", vp: "movil", seccion: "#propiedades" },
        { id: "08-movil-contacto-oscuro", ruta: "/", vp: "movil", seccion: "#contacto" },
      ];
      for (const e of escenas) {
        for (const modo of MODOS) {
          await abrir(cdp, bases[modo], e.ruta, VIEWPORTS[e.vp], { espera: 500 });
          if (e.seccion) await evaluar(cdp, `document.querySelector(${JSON.stringify(e.seccion)}).scrollIntoView({ behavior: 'instant', block: 'start' }); scrollBy(0, ${e.seccion === "#contacto" ? 0 : -72})`);
          await dormir(RAPIDO ? 4000 : 9000);
          const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
          fs.writeFileSync(path.join(CARPETA_CAPTURAS, `${e.id}__${modo}.png`), Buffer.from(data, "base64"));
        }
        console.log("    " + e.id);
      }
    }
  } finally {
    await cdp.cerrar();
    Object.values(servidores).forEach((s) => s.close());
  }

  console.log(`\n${total - fallos}/${total} comprobaciones correctas · huella ${huella.digest("hex").slice(0, 12)}`);
  process.exit(fallos ? 1 : 0);
}

function primeraDiferencia(a, b) {
  const la = a.split("\n");
  const lb = b.split("\n");
  for (let i = 0; i < Math.max(la.length, lb.length); i++) if (la[i] !== lb[i]) return `elemento ${i}: «${la[i]}» vs «${lb[i]}»`;
  return "";
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
