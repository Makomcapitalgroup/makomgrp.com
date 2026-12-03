// Prueba del feed /data/catalogo-crm.json (scripts/lib/catalogo-crm.js). Sin red y sin construir el sitio.
// Los nombres de los casos son FICTICIOS a propósito: este archivo es público.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { construirFeed, validarFeed, CAMPOS_PERMITIDOS } = require("./lib/catalogo-crm.js");

let n = 0;
const ok = (d, f) => { f(); n++; console.log("  ✓ " + d); };
const base = (o) => ({ referenciaMakom: "MKW-RE-900", slug: "apto-demo", slugArchivo: "apto-demo", estado: "disponible", operacion: "venta", categoriaGeneral: "residencial",
  titulo: "Apartamento de 2 recámaras en venta en Zona Demo, Panamá | PH Alfa Demo", tituloEn: "2-bedroom apartment for sale in Zona Demo | PH Alfa Demo", ubicacionPublica: "PH Alfa Demo, Zona Demo", zona: "zona-demo",
  precio: { moneda: "USD", monto: 100000 }, ubicacionInterna: { provincia: "P", distrito: "D", sector: "S", edificioPH: "PH Alfa Demo", direccionInterna: "Calle secreta 1" },
  descripcion: "texto privado", ...o });

console.log("Feed fiel a los campos públicos");
const lista = [
  base({}),
  base({ referenciaMakom: "MKW-RE-901", slug: "apto-b", slugArchivo: "apto-b", titulo: "Apartamento limpio", tituloEn: "", ubicacionPublica: "", ubicacionInterna: undefined }),
  base({ referenciaMakom: "MKW-RE-902", slug: "apto-c", slugArchivo: "apto-c", estado: "borrador" }),
  base({ referenciaMakom: "MKW-RE-903", slug: "apto-d", slugArchivo: "apto-d", estado: "archivada" }),
  base({ referenciaMakom: "PENDIENTE-ASIGNACION", slug: "apto-e", slugArchivo: "apto-e" }),
];
const portadas = new Map([["apto-demo", { archivo: "/assets/propiedades/_optimizadas/abc123-480.webp", ancho: 480, alto: 320 }], ["apto-d", { archivo: "/assets/propiedades/_optimizadas/zzz-480.webp", ancho: 480, alto: 320 }]]);
const { feed, errores } = construirFeed(lista, { portadas, ahora: new Date("2026-01-01T00:00:00Z") });
const texto = JSON.stringify(feed);
ok("sin errores de validación y con schemaVersion 1", () => { assert.deepStrictEqual(errores, []); assert.strictEqual(feed.valido, true); assert.strictEqual(feed.schemaVersion, 1); });
ok("los textos públicos se copian TAL CUAL, incluidos los nombres que Loyra decidió dejar", () => {
  const a = feed.propiedades[0];
  assert.strictEqual(a.titulo, "Apartamento de 2 recámaras en venta en Zona Demo, Panamá | PH Alfa Demo");
  assert.strictEqual(a.tituloEn, "2-bedroom apartment for sale in Zona Demo | PH Alfa Demo");
  assert.strictEqual(a.ubicacionPublica, "PH Alfa Demo, Zona Demo");
});
ok("faltantes: el inglés cae al español y los vacíos usan un texto neutro", () => {
  const b = feed.propiedades.find((p) => p.referenciaMakom === "MKW-RE-901");
  assert.strictEqual(b.tituloEn, "Apartamento limpio"); assert.strictEqual(b.ubicacionPublica, "Zona Demo"); assert.strictEqual(b.ubicacionPublicaEn, "Zona Demo");
});
ok("excluye borradores y referencias pendientes; incluye archivadas", () => { assert.deepStrictEqual(feed.propiedades.map((p) => p.referenciaMakom), ["MKW-RE-900", "MKW-RE-901", "MKW-RE-903"]); assert.strictEqual(feed.total, 3); });
ok("lista blanca estricta: solo campos permitidos y NINGÚN dato interno (ubicacionInterna, Edificio / PH, dirección interna, descripción)", () => {
  feed.propiedades.forEach((p) => Object.keys(p).forEach((k) => assert.ok(CAMPOS_PERMITIDOS.propiedad.includes(k), k)));
  assert.ok(!/ubicacionInterna|edificioPH|direccionInterna|Calle secreta|texto privado|descripcion/.test(texto));
});
ok("portada solo en fichas con foto pública", () => {
  assert.strictEqual(feed.propiedades[0].portada.archivo, "/assets/propiedades/_optimizadas/abc123-480.webp");
  assert.strictEqual(feed.propiedades.find((p) => p.referenciaMakom === "MKW-RE-903").portada, null);
});
ok("URL codificada para WhatsApp (solo ASCII)", () => {
  const raro = construirFeed([base({ slug: "recámaras-—-m²", slugArchivo: "x" })], {}).feed.propiedades[0];
  assert.ok(/^[\x20-\x7e]+$/.test(raro.urlEs) && /^[\x20-\x7e]+$/.test(raro.urlEn));
});

console.log("Validación (el feed falla cerrado)");
ok("un campo interno o fuera de la lista blanca produce errores", () => {
  const malo = JSON.parse(JSON.stringify(feed)); malo.propiedades[0].edificioPH = "X"; malo.propiedades[0].ubicacionInterna = { sector: "S" };
  const e = validarFeed(malo);
  assert.ok(e.some((x) => /campo (interno|no permitido)/.test(x)));
});
ok("total inconsistente, referencias repetidas y portada fuera de _optimizadas se rechazan", () => {
  const a = JSON.parse(JSON.stringify(feed)); a.total = 99; assert.ok(validarFeed(a).length > 0);
  const b = JSON.parse(JSON.stringify(feed)); b.propiedades[1].referenciaMakom = "MKW-RE-900"; assert.ok(validarFeed(b).some((x) => /duplicada/.test(x)));
  const c = JSON.parse(JSON.stringify(feed)); c.propiedades[0].portada.archivo = "/assets/propiedades/uploads/x.jpg"; assert.ok(validarFeed(c).some((x) => /portada/.test(x)));
});
ok("si la validación falla, el feed sale vacío y marcado no válido (sin detener el build)", () => {
  const r = construirFeed([base({ estado: "disponible", precio: { moneda: "USD", monto: 1 } })], { portadas: new Map([["apto-demo", { archivo: "/uploads/malo.jpg" }]]) });
  assert.strictEqual(r.feed.valido, false); assert.strictEqual(r.feed.total, 0); assert.deepStrictEqual(r.feed.propiedades, []);
});

console.log("Contenido real del repositorio (si existe content/propiedades)");
const dir = path.join(__dirname, "..", "content", "propiedades");
if (fs.existsSync(dir)) {
  const props = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => { const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); d.slugArchivo = f.slice(0, -5); d.slug = d.slugPublico || d.slugArchivo; return d; });
  const r = construirFeed(props, {});
  ok("el feed real es válido, cubre todas las fichas publicables y no incluye ningún campo interno", () => {
    assert.deepStrictEqual(r.errores, []);
    const esperadas = props.filter((p) => ["disponible", "reservada", "vendida", "alquilada", "archivada"].includes(p.estado) && /^MKW-RE-\d+$/.test(p.referenciaMakom)).length;
    assert.strictEqual(r.feed.total, esperadas);
    assert.ok(!/ubicacionInterna|edificioPH|direccionInterna/.test(JSON.stringify(r.feed)));
    console.log(`    (${r.feed.total} fichas)`);
  });
}
console.log(`\n${n} comprobaciones correctas.`);
