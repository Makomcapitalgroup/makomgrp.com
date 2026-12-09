// Prueba del feed /data/catalogo-crm-v2.json (scripts/lib/catalogo-crm-v2.js). Sin red y sin construir el sitio. Nombres y datos FICTICIOS: este archivo es público.
// Todo corre en memoria: NO escribe en content/ ni en _site (solo LEE el contenido real al final, para comprobar que el feed real es válido).
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const v1 = require("./lib/catalogo-crm.js");
const v2 = require("./lib/catalogo-crm-v2.js");
const config = require("../_data/propiedadesConfig.json");

let n = 0;
const ok = (d, f) => { f(); n++; console.log("  ✓ " + d); };
const prop = (o) => ({ referenciaMakom: "MKW-RE-900", slug: "apto-demo", slugArchivo: "apto-demo", estado: "disponible", operacion: "venta", categoriaGeneral: "residencial", tipo: "apartamento",
  titulo: "Apartamento demo en Zona Demo", tituloEn: "Demo apartment in Zona Demo", ubicacionPublica: "Zona Demo", precio: { moneda: "USD", monto: 100000 },
  detallesCuantitativos: { habitaciones: 2, banos: 2, estacionamientos: 1, metrajeTotal: 85.5, metrajeInterno: 70, anoConstruccion: 2030, piso: "6", habitacionesDesde: false, banosDesde: false },
  amenidades: ["piscina", "gimnasio", "valor-inventado"], detalles: ["balcon"], fechaEntrega: "futura",
  ubicacionInterna: { sector: "S", edificioPH: "PH Alfa Demo", direccionInterna: "Calle secreta 1" }, descripcion: "texto privado", asesor: "asesor-demo", mapa: { activo: true, lat: 1.23, lng: 4.56 },
  seo: { noIndex: false }, planos: [{ archivo: "/assets/propiedades/uploads/plano.png" }], videoRecorrido: { url: "https://example.test/v" },
  fotografias: { galeria: [{ archivo: "/assets/propiedades/uploads/a.jpg", portada: false }, { archivo: "/assets/propiedades/uploads/b.jpg", portada: true }, { archivo: "/assets/propiedades/uploads/b.jpg" },
    ...[1, 2, 3, 4, 5, 6].map((i) => ({ archivo: `/assets/propiedades/uploads/x${i}.jpg` }))] }, ...o });
const variante = (h, w, h2) => ({ ancho: w, alto: h2, archivo: `/assets/propiedades/_optimizadas/${h}-${w}.webp`, formato: "webp" });
const variantes = new Map();
["a", "b", "x1", "x2", "x3", "x4", "x5", "x6"].forEach((k) => variantes.set(`/assets/propiedades/uploads/${k}.jpg`, [variante(k, 1200, 800), variante(k, 800, 533)]));
const portadas = new Map([["apto-demo", { archivo: "/assets/propiedades/_optimizadas/b-480.webp", ancho: 480, alto: 320 }]]);
const construir = (lista, extra) => v2.construirFeedV2(lista, { portadas, variantes, config, ahora: new Date("2026-01-01T00:00:00Z"), ...extra });

console.log("Compatibilidad con la versión 1");
const lista = [prop({}), prop({ referenciaMakom: "MKW-RE-901", slug: "b", slugArchivo: "b", estado: "vendida" }), prop({ referenciaMakom: "MKW-RE-902", slug: "c", slugArchivo: "c", estado: "borrador" }), prop({ referenciaMakom: "PENDIENTE", slug: "d", slugArchivo: "d" })];
const r1 = v1.construirFeed(lista, { portadas, ahora: new Date("2026-01-01T00:00:00Z") });
const r2 = construir(lista);
ok("el V2 es válido y tiene schemaVersion 2; el V1 sigue con schemaVersion 1 y sin campos nuevos", () => {
  assert.deepStrictEqual(r2.errores, []); assert.strictEqual(r2.feed.schemaVersion, 2); assert.strictEqual(r2.feed.valido, true);
  assert.strictEqual(r1.feed.schemaVersion, 1);
  r1.feed.propiedades.forEach((p) => v1.CAMPOS_PERMITIDOS.propiedad.includes("caracteristicas") && assert.fail("el V1 no debe aceptar campos nuevos"));
  assert.ok(!JSON.stringify(r1.feed).includes("caracteristicas"));
});
ok("cada ítem del V2 contiene EXACTAMENTE los campos y valores del V1 (más los tres bloques nuevos)", () => {
  assert.strictEqual(r2.feed.total, r1.feed.total);
  r1.feed.propiedades.forEach((a, i) => {
    const b = r2.feed.propiedades[i];
    Object.keys(a).forEach((k) => assert.deepStrictEqual(b[k], a[k], k));
    assert.deepStrictEqual(Object.keys(b).filter((k) => !(k in a)).sort(), ["caracteristicas", "fotos", "precioDetalle"]);
  });
});
ok("un feed V2 es RECHAZADO por el validador del V1 (por eso va en un endpoint aparte) y un V1 sigue válido", () => {
  assert.ok(v1.validarFeed(JSON.parse(JSON.stringify(r2.feed))).length > 0);
  assert.deepStrictEqual(v1.validarFeed(r1.feed), []);
});
ok("mismas propiedades, estados y referencias (borradores y referencias pendientes fuera; vendida incluida sin fotos)", () => {
  assert.deepStrictEqual(r2.feed.propiedades.map((p) => p.referenciaMakom), ["MKW-RE-900", "MKW-RE-901"]);
  assert.strictEqual(r2.feed.propiedades[1].fotos, null); assert.notStrictEqual(r2.feed.propiedades[0].fotos, null);
});

console.log("Características");
const a = r2.feed.propiedades[0];
ok("recámaras, baños, estacionamientos, superficie, año, piso, tipo y entrega con sus tipos y unidades", () => {
  assert.deepStrictEqual(a.caracteristicas.recamaras, { min: 2, max: null, desde: false }); assert.deepStrictEqual(a.caracteristicas.banos, { min: 2, max: null, desde: false });
  assert.strictEqual(a.caracteristicas.estacionamientos, 1); assert.deepStrictEqual(a.caracteristicas.superficie, { totalM2: 85.5, interiorM2: 70 });
  assert.strictEqual(a.caracteristicas.anoConstruccion, 2030); assert.strictEqual(a.caracteristicas.piso, "6"); assert.strictEqual(a.caracteristicas.tipo, "apartamento");
  assert.deepStrictEqual(a.caracteristicas.entrega, { condicion: "futura" });
});
ok("amenidades y detalles con etiquetas ES/EN de la web; un valor desconocido viaja SIN etiqueta (no se inventa) y se avisa", () => {
  assert.strictEqual(a.caracteristicas.amenidades[0].etiqueta, "Piscina"); assert.strictEqual(a.caracteristicas.amenidades[0].etiquetaEn, "Pool");
  const x = a.caracteristicas.amenidades.find((e) => e.valor === "valor-inventado"); assert.deepStrictEqual(x, { valor: "valor-inventado", etiqueta: null, etiquetaEn: null });
  assert.ok(r2.avisos.some((m) => /valor-inventado/.test(m)));
  assert.strictEqual(a.caracteristicas.detalles[0].etiqueta, "Balcón");
});
ok("rangos y «desde» solo cuando la ficha lo marca (proyecto con modelos variables)", () => {
  const p = v2.caracteristicasDe(prop({ detallesCuantitativos: { habitaciones: 1, habitacionesMaximo: 3, habitacionesDesde: true, banos: 1, banosMaximo: "", banosDesde: true } }), config);
  assert.deepStrictEqual(p.recamaras, { min: 1, max: 3, desde: true }); assert.deepStrictEqual(p.banos, { min: 1, max: null, desde: true });
  assert.strictEqual(v2.rangoDe(2, 2, false, { nombre: "x", aviso() {} }).max, null);
  assert.strictEqual(v2.rangoDe(null, 3, true, { nombre: "x", aviso() {} }), null);
});
ok("baños con medio baño (2.5) se publican; otros decimales se omiten; recámaras siguen siendo enteras", () => {
  const av = [];
  const c = v2.caracteristicasDe(prop({ detallesCuantitativos: { habitaciones: 2, banos: 2.5, banosMaximo: 3.5, banosDesde: true } }), config, (m) => av.push(m));
  assert.deepStrictEqual(c.banos, { min: 2.5, max: 3.5, desde: true }); assert.ok(!av.some((m) => /baños/.test(m)));
  const d = v2.caracteristicasDe(prop({ detallesCuantitativos: { habitaciones: 2.5, banos: 1.3 } }), config, (m) => av.push(m));
  assert.strictEqual(d.recamaras, null); assert.strictEqual(d.banos, null); assert.ok(av.length >= 2);
  const f = construir([prop({ detallesCuantitativos: { habitaciones: 1, banos: 2.5 } })]).feed; assert.deepStrictEqual(f.propiedades[0].caracteristicas.banos, { min: 2.5, max: null, desde: false });
});
ok("datos AUSENTES ⇒ null, nunca 0; cadenas vacías = sin dato; 0 explícito se conserva (estudio)", () => {
  const c = v2.caracteristicasDe(prop({ detallesCuantitativos: { habitaciones: 0, banos: 1, estacionamientos: "", metrajeTotal: "", metrajeInterno: undefined, piso: "" }, amenidades: undefined, detalles: undefined, fechaEntrega: undefined }), config);
  assert.deepStrictEqual(c.recamaras, { min: 0, max: null, desde: false }); assert.strictEqual(c.estacionamientos, null); assert.strictEqual(c.superficie, null); assert.strictEqual(c.piso, null);
  assert.strictEqual(c.entrega, null); assert.deepStrictEqual(c.amenidades, []);
  assert.strictEqual(v2.caracteristicasDe({ referenciaMakom: "MKW-RE-900", detallesCuantitativos: {} }, config), null);
});
ok("no se deduce nada de textos ambiguos: títulos con «desde 155-185» o «2 a 3 recámaras» no generan precios, rangos ni superficies", () => {
  const p = prop({ titulo: "Apartamentos de 2 a 3 recámaras desde 155-185 en Zona Demo, 90 m²", slug: "desde-155-185", detallesCuantitativos: { habitaciones: 2 }, fechaEntrega: undefined, precio: { moneda: "USD", monto: 203255 } });
  const f = construir([p]).feed.propiedades[0];
  assert.deepStrictEqual(f.caracteristicas.recamaras, { min: 2, max: null, desde: false }); assert.strictEqual(f.caracteristicas.superficie, null); assert.strictEqual(f.caracteristicas.entrega, null); assert.strictEqual(f.precioDetalle, null);
  assert.strictEqual(f.precio.monto, 203255);
});
ok("valores absurdos o no numéricos se descartan (no se corrigen) y se registran como inconsistencia", () => {
  const av = [];
  const c = v2.caracteristicasDe(prop({ detallesCuantitativos: { habitaciones: 99, banos: "tres", estacionamientos: -1, metrajeTotal: 0, anoConstruccion: 1800, metrajeInterno: 120 } , fechaEntrega: "pronto", tipo: "nave"}), config, (m) => av.push(m));
  assert.strictEqual(c.recamaras, null); assert.strictEqual(c.banos, null); assert.strictEqual(c.estacionamientos, null); assert.strictEqual(c.anoConstruccion, null); assert.strictEqual(c.entrega, null); assert.strictEqual(c.tipo, null);
  assert.deepStrictEqual(c.superficie, { totalM2: null, interiorM2: 120 }); assert.ok(av.length >= 6, av.join("|"));
});

console.log("Precios: fijo, desde y por modelo");
ok("precio fijo (V1 intacto) sin bloque de detalle; fecha de referencia válida; precios por modelo con «desde»; etiquetas ambiguas se avisan", () => {
  assert.strictEqual(a.precio.monto, 100000); assert.strictEqual(a.precioDetalle, null);
  const av = [];
  const d = v2.precioDetalleDe(prop({ precio: { moneda: "USD", monto: 331200, periodicidad: null, fechaReferencia: "2026-12", preciosEspecificos: [{ etiqueta: "2 recámaras", etiquetaEn: "2-bedroom", monto: 648450 }, { etiqueta: "1", monto: 272420 }, { etiqueta: "sin monto", monto: 0 }, { monto: 5 }] } }), (m) => av.push(m));
  assert.strictEqual(d.fechaReferencia, "2026-12"); assert.deepStrictEqual(d.modelos[0], { etiqueta: "2 recámaras", etiquetaEn: "2-bedroom", monto: 648450, desde: true });
  assert.strictEqual(d.modelos.length, 2); assert.ok(av.some((m) => /solo un número/.test(m)) && av.some((m) => /sin etiqueta/.test(m)));
});
ok("fechas de referencia: formatos válidos se normalizan a AAAA-MM; inválidas se omiten sin inventar", () => {
  assert.strictEqual(v2.fechaReferenciaDe("2026-12-15"), "2026-12"); assert.strictEqual(v2.fechaReferenciaDe("3/2027"), "2027-03");
  assert.strictEqual(v2.fechaReferenciaDe("dic 2026"), null); assert.strictEqual(v2.fechaReferenciaDe("2026-13"), null); assert.strictEqual(v2.fechaReferenciaDe(""), null);
});
ok("periodicidad y moneda del V1 se respetan (alquiler mensual conserva su periodicidad)", () => {
  const f = construir([prop({ operacion: "alquiler", precio: { moneda: "USD", monto: 1500, periodicidad: "mensual" } })]).feed.propiedades[0];
  assert.deepStrictEqual(f.precio, { moneda: "USD", monto: 1500, periodicidad: "mensual" });
});

console.log("Fotografías");
ok("portada con variantes 800/1200 ordenadas; galería de hasta 5 fotos distintas (sin repetidas), en el orden de la ficha", () => {
  assert.deepStrictEqual(a.fotos.portada.variantes.map((v) => v.ancho), [800, 1200]);
  assert.ok(a.fotos.portada.variantes[0].archivo.includes("/b-")); assert.strictEqual(a.fotos.galeria.length, 5);
  assert.ok(a.fotos.galeria[0].variantes[0].archivo.includes("/a-")); assert.ok(r2.avisos.some((m) => /repetida/.test(m)));
  const tod = JSON.stringify(a.fotos); assert.ok(!/uploads/.test(tod), "ninguna ruta de originales");
});
ok("sin variantes disponibles (original inexistente) no hay bloque de fotos; con 1 sola foto no hay galería", () => {
  assert.strictEqual(construir([prop({})], { variantes: new Map() }).feed.propiedades[0].fotos, null);
  const f = construir([prop({ fotografias: { galeria: [{ archivo: "/assets/propiedades/uploads/a.jpg" }] } })]).feed.propiedades[0];
  assert.strictEqual(f.fotos.galeria.length, 0);
});
ok("solo fichas públicas (disponible/reservada) llevan fotos; vendida, alquilada y archivada no", () => {
  ["vendida", "alquilada", "archivada"].forEach((e) => assert.strictEqual(construir([prop({ estado: e })]).feed.propiedades[0].fotos, null));
  assert.notStrictEqual(construir([prop({ estado: "reservada" })]).feed.propiedades[0].fotos, null);
});

console.log("Privacidad y validación (falla cerrado)");
ok("ningún dato privado ni de la ficha fuera de lista blanca (ubicación interna, PH, dirección, descripción, asesor, mapa/coordenadas, planos, video, SEO)", () => {
  const t = JSON.stringify(r2.feed);
  assert.ok(!/ubicacionInterna|edificioPH|direccionInterna|Calle secreta|PH Alfa|texto privado|asesor|mapa|lat|lng|planos|plano\.png|video|example\.test|seo/i.test(t.replace(/Apartamento|variantes|etiqueta/g, "")), "fuga");
  r2.feed.propiedades.forEach((p) => Object.keys(p).forEach((k) => assert.ok(v2.CAMPOS_V2.propiedad.includes(k), k)));
});
const mala = (fn) => { const f = JSON.parse(JSON.stringify(r2.feed)); fn(f.propiedades[0]); return v2.validarFeedV2(f); };
ok("el validador rechaza: campo extra en cualquier nivel, rutas fuera de _optimizadas, más de 5 fotos, formato/dimensiones inválidas, rangos incoherentes, modelos sin monto, fotos en fichas no públicas", () => {
  assert.ok(mala((p) => { p.caracteristicas.descripcion = "x"; }).length);
  assert.ok(mala((p) => { p.caracteristicas.amenidades[0].extra = 1; }).length);
  assert.ok(mala((p) => { p.fotos.portada.variantes[0].archivo = "/assets/propiedades/uploads/a.jpg"; }).some((e) => /_optimizadas/.test(e)));
  assert.ok(mala((p) => { p.fotos.galeria.push(p.fotos.galeria[0]); }).some((e) => /galería/.test(e)));
  assert.ok(mala((p) => { p.fotos.portada.variantes[0].formato = "gif"; }).length);
  assert.ok(mala((p) => { p.fotos.portada.variantes[0].ancho = 0; }).length);
  assert.ok(mala((p) => { p.caracteristicas.recamaras = { min: 3, max: 2, desde: false }; }).length);
  assert.ok(mala((p) => { p.precioDetalle = { fechaReferencia: "2026-13", modelos: [] }; }).length);
  assert.ok(mala((p) => { p.precioDetalle = { fechaReferencia: null, modelos: [{ etiqueta: "x", monto: 0, desde: true }] }; }).length);
  assert.ok(mala((p) => { p.estado = "vendida"; }).some((e) => /no pública/.test(e)));
  assert.ok(mala((p) => { p.caracteristicas.entrega = { condicion: "pronto" }; }).length);
});
ok("si la validación falla el feed sale vacío y «valido: false» (el CRM lo rechaza y conserva su catálogo); el build no se detiene", () => {
  const malo = new Map([["/assets/propiedades/uploads/b.jpg", [{ ancho: 800, alto: 500, archivo: "/assets/propiedades/uploads/b.jpg", formato: "webp" }]]]);
  const r = v2.construirFeedV2([prop({ fotografias: { galeria: [{ archivo: "/assets/propiedades/uploads/b.jpg", portada: true }] } })], { portadas, variantes: malo, config });
  assert.strictEqual(r.feed.schemaVersion, 2);
  assert.ok(r.feed.valido === true && r.feed.propiedades[0].fotos === null, "las variantes inválidas se filtran antes de publicar");
  const r3 = v2.construirFeedV2([prop({})], { portadas: new Map([["apto-demo", { archivo: "/uploads/malo.jpg" }]]), variantes, config });
  assert.strictEqual(r3.feed.valido, false); assert.strictEqual(r3.feed.total, 0); assert.deepStrictEqual(r3.feed.propiedades, []); assert.strictEqual(r3.feed.schemaVersion, 2);
  const forzado = v2.validarFeedV2({ schemaVersion: 2, valido: true, generadoEn: "x", total: 1, propiedades: [{ referenciaMakom: "MKW-RE-900", slug: "a", urlEs: "x", urlEn: "y", estado: "disponible", precio: {}, hack: 1 }] });
  assert.ok(forzado.length > 0);
});

console.log("Contenido real del repositorio (solo lectura)");
const dir = path.join(__dirname, "..", "content", "propiedades");
if (fs.existsSync(dir)) {
  const props = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => { const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); d.slugArchivo = f.slice(0, -5); d.slug = d.slugPublico || d.slugArchivo; return d; });
  const r = v2.construirFeedV2(props, { config });
  ok("el feed V2 real es válido, cubre las mismas fichas que el V1 y no contiene ningún campo interno", () => {
    assert.deepStrictEqual(r.errores, []);
    assert.strictEqual(r.feed.total, v1.construirFeed(props, {}).feed.total);
    assert.ok(!/ubicacionInterna|edificioPH|direccionInterna|descripcion/.test(JSON.stringify(r.feed)));
    console.log(`    (${r.feed.total} fichas; ${r.avisos.length} inconsistencias registradas en los datos de origen)`);
  });
}
console.log(`\n${n} comprobaciones correctas.`);
