// Informe de cobertura e inconsistencias de datos para el feed /data/catalogo-crm-v2.json. SOLO LECTURA: lee content/propiedades y no escribe nada.
// Uso: node scripts/informe-catalogo-v2.js
"use strict";
const fs = require("fs");
const path = require("path");
const v2 = require("./lib/catalogo-crm-v2.js");
const config = require("../_data/propiedadesConfig.json");

const dir = path.join(__dirname, "..", "content", "propiedades");
const props = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => { const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); d.slugArchivo = f.slice(0, -5); d.slug = d.slugPublico || d.slugArchivo; return d; });
const { feed, avisos, errores } = v2.construirFeedV2(props, { config });
const ps = feed.propiedades;
const pct = (n, t) => `${n}/${t}`;
const c = (p) => p.caracteristicas || {};
const filas = [
  ["recámaras", (p) => c(p).recamaras], ["baños", (p) => c(p).banos], ["estacionamientos", (p) => c(p).estacionamientos !== null && c(p).estacionamientos !== undefined],
  ["superficie total (m²)", (p) => c(p).superficie && c(p).superficie.totalM2], ["superficie interior (m²)", (p) => c(p).superficie && c(p).superficie.interiorM2], ["año de construcción", (p) => c(p).anoConstruccion],
  ["condición de entrega", (p) => c(p).entrega], ["amenidades", (p) => c(p).amenidades && c(p).amenidades.length], ["detalles de la propiedad", (p) => c(p).detalles && c(p).detalles.length],
  ["fecha de referencia del precio", (p) => p.precioDetalle && p.precioDetalle.fechaReferencia], ["precios por modelo", (p) => p.precioDetalle && p.precioDetalle.modelos.length],
];
console.log(`Fichas en el feed: ${ps.length} (errores de validación: ${errores.length})\nCobertura (sobre todas las fichas del feed):`);
filas.forEach(([n, f]) => console.log(`  ${n}: ${pct(ps.filter(f).length, ps.length)}`));
console.log(`\nInconsistencias o datos ambiguos detectados en el ORIGEN (no se modificó ninguna ficha): ${avisos.length}`);
avisos.forEach((a) => console.log("  - " + a));
// Solo informativo (NO afecta al feed): textos de título/slug con cifras o «desde», que son ambiguos y por eso nunca se interpretan como precio, rango ni superficie.
const ambiguos = props.filter((p) => /desde|\d[\d.,]*\s*(m²|m2)|\d\s*a\s*\d\s*rec/i.test(`${p.titulo || ""} ${p.slugArchivo}`) && ["disponible", "reservada"].includes(p.estado));
console.log(`\nTítulos o enlaces con cifras/«desde» (texto ambiguo, no usado por el feed): ${ambiguos.length}`);
ambiguos.forEach((p) => console.log(`  - ${p.referenciaMakom}: precio estructurado ${p.precio && p.precio.monto != null ? p.precio.monto : "sin dato"}; modelos ${(p.precio && p.precio.preciosEspecificos || []).length}`));
