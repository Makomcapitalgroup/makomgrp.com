#!/usr/bin/env node
"use strict";

/**
 * Capturas de la variante B (Holiday Drones): composición a medio construir (6 s) y completa (11 s), y de A (V3 sin drones) en el
 * mismo instante, para la revisión visual.
 *
 *   node scripts/capturar-drones.js [--salida navidad/drones/capturas] [--b 8097] [--a 8095]
 *
 * Requiere las vistas previas en marcha (node navidad/drones/vista-previa-drones.js). Solo lee de ellas.
 * Para cada caso guarda: página completa (viewport) y un recorte ampliado (×2 o ×3) del cielo con la formación.
 */

const fs = require("fs");
const path = require("path");
const { localizarChrome, lanzarChrome } = require("./lib/navegador");

const args = process.argv.slice(2);
const valor = (n, def) => (args.indexOf(n) === -1 ? def : args[args.indexOf(n) + 1]);
const SALIDA = path.resolve(valor("--salida", path.join(__dirname, "..", "navidad", "drones", "capturas")));
const A = "http://localhost:" + valor("--a", "8095");
const B = "http://localhost:" + valor("--b", "8097");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOQUEO = ["*facebook.*", "*fbcdn.*", "*.workers.dev*"];

const CASOS = [
  { id: "es-escritorio-1440", ruta: "/", vp: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, zoom: 2.5 },
  { id: "en-escritorio-1440", ruta: "/en/", vp: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, zoom: 2.5 },
  { id: "es-movil-412", ruta: "/", vp: { width: 412, height: 915, deviceScaleFactor: 2, mobile: true }, zoom: 2 },
  { id: "en-tableta-820", ruta: "/en/", vp: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true }, zoom: 2 }
];

async function evaluar(cdp, expresion) {
  const r = await cdp.send("Runtime.evaluate", { expression: expresion, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
  return r.result.value;
}

async function abrir(cdp, url, vp) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { ...vp, screenWidth: vp.width, screenHeight: vp.height });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: !!vp.mobile });
  const cargada = cdp.una("Page.loadEventFired");
  await cdp.send("Page.navigate", { url });
  await cargada;
}

async function foto(cdp, archivo, clip) {
  const op = { format: "png" };
  if (clip) op.clip = clip;
  const { data } = await cdp.send("Page.captureScreenshot", op);
  fs.writeFileSync(archivo, Buffer.from(data, "base64"));
  console.log("  " + path.relative(process.cwd(), archivo));
}

async function principal() {
  fs.mkdirSync(SALIDA, { recursive: true });
  const cdp = await lanzarChrome(localizarChrome(valor("--chrome")));
  for (const d of ["Page", "Runtime", "Network"]) await cdp.send(d + ".enable");
  await cdp.send("Network.setBlockedURLs", { urls: BLOQUEO });
  try {
    for (const caso of CASOS) {
      console.log(`▸ ${caso.id}`);
      // B: espera a que empiece la secuencia automática y captura la composición a medio construir (6 s) y completa (11 s)
      await abrir(cdp, B + caso.ruta, caso.vp);
      const lim = Date.now() + 14000;
      let t0 = null;
      while (Date.now() < lim && t0 === null) {
        if ((await evaluar(cdp, "document.querySelector('canvas.mk-drones-lienzo') !== null")) === true) t0 = Date.now();
        else await dormir(50);
      }
      if (t0 === null) {
        console.log("  (no se dibuja en este tamaño: se omite, como está previsto)");
        continue;
      }
      const caja = async () => evaluar(cdp, "(() => { const r = document.querySelector('canvas.mk-drones-lienzo').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; })()");
      const c = await caja();
      const margen = 14;
      const clip = { x: Math.max(0, c.x - margen), y: Math.max(0, c.y - margen), width: c.w + margen * 2, height: c.h + margen * 2, scale: caso.zoom };
      for (const [nombre, seg] of [["construccion", 6.0], ["completa", 11.0]]) {
        await dormir(Math.max(0, t0 + seg * 1000 - Date.now()));
        await foto(cdp, path.join(SALIDA, `B-${caso.id}-${nombre}-pagina.png`), null);
        await foto(cdp, path.join(SALIDA, `B-${caso.id}-${nombre}-zoom.png`), clip);
      }
      // A: la V3 aprobada, mismo recorte y mismo instante, sin drones
      await abrir(cdp, A + caso.ruta, caso.vp);
      await dormir(8000);
      await foto(cdp, path.join(SALIDA, `A-${caso.id}-sin-drones-zoom.png`), clip);
    }
  } finally {
    await cdp.cerrar();
  }
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
