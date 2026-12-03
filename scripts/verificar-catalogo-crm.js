// Prueba del feed /data/catalogo-crm.json (scripts/lib/catalogo-crm.js). Sin red y sin construir el sitio.
// Los nombres de PH de los casos son FICTICIOS a propósito: este archivo es público.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { construirFeed, sanear, validarFeed, nombresProtegidos, CAMPOS_PERMITIDOS } = require("./lib/catalogo-crm.js");

let n = 0;
const ok = (d, f) => { f(); n++; console.log("  ✓ " + d); };
const base = (o) => ({ referenciaMakom: "MKW-RE-900", slug: "apto-demo", slugArchivo: "apto-demo", estado: "disponible", operacion: "venta", categoriaGeneral: "residencial",
  titulo: "Apartamento de 2 recámaras en venta en Zona Demo, Panamá", tituloEn: "2-bedroom apartment for sale in Zona Demo", ubicacionPublica: "Zona Demo, Ciudad de Panamá",
  precio: { moneda: "USD", monto: 100000 }, zona: "zona-demo", ubicacionInterna: { provincia: "P", distrito: "D", sector: "S", edificioPH: "PH Alfa Demo", direccionInterna: "Calle secreta 1" },
  descripcion: "texto privado", ...o });

console.log("Saneamiento");
ok("quita « | PH Nombre» del título y conserva el resto", () => {
  assert.strictEqual(sanear("Apartamento en venta en Zona Demo | PH Alfa Demo", ["PH Alfa Demo"]).texto, "Apartamento en venta en Zona Demo");
});
ok("insensible a mayúsculas y acentos y quita el sufijo «Building»/«Tower»", () => {
  assert.strictEqual(sanear("Locales en alquiler | Edificio Bétá", ["Edificio Beta"]).texto, "Locales en alquiler");
  assert.strictEqual(sanear("Offices | Beta Building", ["Edificio Beta"]).texto, "Offices");
  assert.strictEqual(sanear("Apto — Gamma Tower, Zona Demo", ["PH Gamma"]).texto, "Apto, Zona Demo");
});
ok("quita nombres entre comas y al inicio", () => {
  assert.strictEqual(sanear("PH Alfa Demo, Calle 50, Ciudad de Panamá", ["PH Alfa Demo"]).texto, "Calle 50, Ciudad de Panamá");
  assert.strictEqual(sanear("Apto en Bella Vista - Delta", ["PH Delta"]).texto, "Apto en Bella Vista");
});
ok("detecta «PH Nombre» y «P.H. Nombre» aunque no esté registrado", () => {
  assert.strictEqual(sanear("Apartamento en venta | PH Desconocido", []).texto, "Apartamento en venta");
  assert.strictEqual(sanear("Apartamento en P.H. Otro Nombre — Villa X, Betania", []).texto, "Apartamento en Villa X, Betania");
  assert.ok(!/Otro Nombre/.test(sanear("Apartamento en P.H. Otro Nombre — Villa X, Betania", []).texto));
});
ok("no toca texto sin nombres y no confunde palabras parecidas", () => {
  assert.strictEqual(sanear("Apartamento en Barrio del Rey", ["Plaza Mi Barrio"]).texto, "Apartamento en Barrio del Rey");
  assert.strictEqual(sanear("Oficina para alquilar", ["PH Alfa Demo"]).cambio, false);
  assert.strictEqual(sanear("phone ph en venta", []).cambio, false);
});

console.log("Feed");
const lista = [
  base({}),
  base({ referenciaMakom: "MKW-RE-901", slug: "apto-b", slugArchivo: "apto-b", titulo: "PH Alfa Demo", tituloEn: "PH Alfa Demo", ubicacionPublica: "PH Alfa Demo" }),
  base({ referenciaMakom: "MKW-RE-902", slug: "apto-c", slugArchivo: "apto-c", estado: "borrador" }),
  base({ referenciaMakom: "MKW-RE-903", slug: "apto-d", slugArchivo: "apto-d", estado: "archivada", ubicacionInterna: undefined }),
  base({ referenciaMakom: "PENDIENTE-ASIGNACION", slug: "apto-e", slugArchivo: "apto-e" }),
];
const portadas = new Map([["apto-demo", { archivo: "/assets/propiedades/_optimizadas/abc123-480.webp", ancho: 480, alto: 320 }], ["apto-d", { archivo: "/assets/propiedades/_optimizadas/zzz-480.webp", ancho: 480, alto: 320 }]]);
const { feed, errores } = construirFeed(lista, { portadas, env: {}, ahora: new Date("2026-01-01T00:00:00Z") });
const texto = JSON.stringify(feed);
ok("sin errores de validación y con schemaVersion 1", () => { assert.deepStrictEqual(errores, []); assert.strictEqual(feed.valido, true); assert.strictEqual(feed.schemaVersion, 1); });
ok("excluye borradores y referencias pendientes; incluye archivadas", () => { assert.deepStrictEqual(feed.propiedades.map((p) => p.referenciaMakom), ["MKW-RE-900", "MKW-RE-901", "MKW-RE-903"]); assert.strictEqual(feed.total, 3); });
ok("solo campos permitidos y ningún dato interno", () => {
  feed.propiedades.forEach((p) => Object.keys(p).forEach((k) => assert.ok(CAMPOS_PERMITIDOS.propiedad.includes(k), k)));
  assert.ok(!/ubicacionInterna|edificioPH|direccionInterna|Calle secreta|texto privado|descripcion/.test(texto));
});
ok("el nombre registrado no aparece en ningún texto (ES/EN) aunque la ficha lo tuviera como título completo", () => {
  assert.ok(!/Alfa Demo/i.test(texto));
  const b = feed.propiedades.find((p) => p.referenciaMakom === "MKW-RE-901");
  assert.strictEqual(b.titulo, "Propiedad MKW-RE-901"); assert.strictEqual(b.ubicacionPublica, "Zona Demo");
});
ok("URL codificada para WhatsApp y portada solo en fichas con foto pública", () => {
  const a = feed.propiedades[0];
  assert.strictEqual(a.urlEs, "https://makomgrp.com/propiedades/apto-demo/");
  assert.strictEqual(a.portada.archivo, "/assets/propiedades/_optimizadas/abc123-480.webp");
  assert.strictEqual(feed.propiedades.find((p) => p.referenciaMakom === "MKW-RE-903").portada, null); // archivada: sin portada aunque exista miniatura
  const raro = construirFeed([base({ slug: "recámaras-—-m²", slugArchivo: "x" })], { env: {} }).feed.propiedades[0];
  assert.ok(/^[\x20-\x7e]+$/.test(raro.urlEs) && /^[\x20-\x7e]+$/.test(raro.urlEn));
});
ok("nombres extra por variable de entorno (sin registrarlos en las fichas)", () => {
  const r = construirFeed([base({ titulo: "Apto en venta | Proyecto Omega", ubicacionInterna: undefined })], { env: { MAKOM_NOMBRES_PROTEGIDOS: "Proyecto Omega; Otro" } });
  assert.strictEqual(r.feed.propiedades[0].titulo, "Apto en venta");
  assert.deepStrictEqual(nombresProtegidos([], { MAKOM_NOMBRES_PROTEGIDOS: "A1b; Zeta" }).sort(), ["A1b", "Zeta"]);
});
ok("los avisos no contienen el nombre", () => {
  const r = construirFeed(lista, { portadas, env: {} });
  assert.ok(r.avisos.length > 0); assert.ok(!/Alfa/i.test(r.avisos.join("\n")));
});

console.log("Validación (el feed falla cerrado)");
ok("un campo interno o un nombre que sobreviva produce errores y el feed sale vacío y no válido", () => {
  const malo = JSON.parse(JSON.stringify(feed)); malo.propiedades[0].titulo = "Apto | PH Alfa Demo"; malo.propiedades[0].edificioPH = "X";
  const e = validarFeed(malo, ["PH Alfa Demo"]);
  assert.ok(e.some((x) => /campo (interno|no permitido)/.test(x)) && e.some((x) => /nombre protegido|patrón/.test(x)));
  assert.ok(!/Alfa/.test(e.join("\n")));
  const pasa = JSON.parse(JSON.stringify(feed)); pasa.total = 99;
  assert.ok(validarFeed(pasa, []).length > 0);
});
ok("portada con nombre no neutro o fuera de _optimizadas se rechaza", () => {
  const m = JSON.parse(JSON.stringify(feed)); m.propiedades[0].portada.archivo = "/assets/propiedades/uploads/ph-alfa-demo_1.jpg";
  assert.ok(validarFeed(m, []).some((x) => /portada/.test(x)));
});

console.log("Contenido real del repositorio (si existe content/propiedades)");
const dir = path.join(__dirname, "..", "content", "propiedades");
if (fs.existsSync(dir)) {
  const props = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => { const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); d.slugArchivo = f.slice(0, -5); d.slug = d.slugPublico || d.slugArchivo; return d; });
  const r = construirFeed(props, { env: {} });
  ok("el feed real es válido, no deja ningún nombre registrado en los textos y cubre todas las fichas publicables", () => {
    assert.deepStrictEqual(r.errores, []);
    const nombres = nombresProtegidos(props, {});
    assert.ok(nombres.length > 0);
    const textos = r.feed.propiedades.flatMap((p) => [p.titulo, p.tituloEn, p.ubicacionPublica, p.ubicacionPublicaEn]).join("\n");
    assert.deepStrictEqual(validarFeed(r.feed, nombres), []);
    const esperadas = props.filter((p) => ["disponible", "reservada", "vendida", "alquilada", "archivada"].includes(p.estado) && /^MKW-RE-\d+$/.test(p.referenciaMakom)).length;
    assert.strictEqual(r.feed.total, esperadas);
    assert.ok(textos.length > 0);
    console.log(`    (${r.feed.total} fichas; ${r.avisos.length} avisos de saneamiento; sin imprimir nombres)`);
  });
}
console.log(`\n${n} comprobaciones correctas.`);
