// Feed /data/catalogo-crm.json — insumo del módulo «Catálogo inmobiliario» de MAKOM CRM.
//
// REGLA (2026-12-03): Loyra decide qué nombres de PH o proyecto pueden aparecer públicamente. Este feed reproduce FIELMENTE lo que ya es público en cada ficha:
//   1. LISTA EXPLÍCITA de campos permitidos (CAMPOS_PERMITIDOS): nunca se copia una ficha entera; ni «ubicacionInterna» (incluido «Edificio / PH» y la dirección interna),
//      ni descripciones, coordenadas, contactos o historial pasan a este archivo.
//   2. Los textos que sí viajan (título y ubicación pública, en ES y EN) se copian TAL CUAL se publican: si Loyra deja un nombre en un título, el catálogo del CRM lo muestra igual.
//   3. VALIDACIÓN final (validarFeed): estructura, estados, referencias únicas, URLs coherentes, portadas neutras y ningún campo fuera de la lista blanca. Si algo falla, el feed se
//      publica vacío y marcado «valido: false»; el CRM lo rechaza y conserva su último catálogo válido. El build del sitio nunca se detiene por esto.
"use strict";

const SCHEMA_VERSION = 1;
const ORIGEN = "https://makomgrp.com";
// «borrador» nunca se publicó: no se revela ni su existencia.
const ESTADOS_EN_FEED = ["disponible", "reservada", "vendida", "alquilada", "archivada"];
// Solo estas fichas tienen portada en el feed (las mismas con foto pública en el sitio); las demás viajan sin foto.
const ESTADOS_CON_PORTADA = ["disponible", "reservada"];

const CAMPOS_PERMITIDOS = Object.freeze({
  raiz: ["schemaVersion", "valido", "generadoEn", "total", "propiedades", "motivo"],
  propiedad: ["referenciaMakom", "slug", "urlEs", "urlEn", "titulo", "tituloEn", "estado", "operacion", "categoriaGeneral", "ubicacionPublica", "ubicacionPublicaEn", "precio", "portada"],
  precio: ["moneda", "monto", "periodicidad"],
  portada: ["archivo", "ancho", "alto"],
});
const CAMPOS_TEXTO = ["titulo", "tituloEn", "ubicacionPublica", "ubicacionPublicaEn"];
const FORMATO_REFERENCIA = /^MKW-RE-\d{3,}$/;

const titulo = (s) => String(s || "").split("-").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

// Ítem base (campos de la versión 1). Compartido por el feed V1 y el V2: V2 conserva TODOS estos campos sin cambios.
function construirItem(p, portadas) {
  const item = {
    referenciaMakom: p.referenciaMakom,
    slug: p.slug,
    urlEs: `${ORIGEN}/propiedades/${encodeURIComponent(p.slug)}/`,
    urlEn: `${ORIGEN}/en/properties/${encodeURIComponent(p.slug)}/`,
    estado: p.estado,
    operacion: p.operacion || null,
    categoriaGeneral: p.categoriaGeneral || null,
  };
  const textos = {
    titulo: p.titulo,
    tituloEn: p.tituloEn || p.titulo,
    ubicacionPublica: p.ubicacionPublica,
    ubicacionPublicaEn: p.ubicacionPublicaEn || p.ubicacionPublica,
  };
  for (const campo of CAMPOS_TEXTO) {
    const t = String(textos[campo] == null ? "" : textos[campo]).replace(/\s+/g, " ").trim();
    item[campo] = t || (campo.startsWith("titulo") ? `Propiedad ${p.referenciaMakom}` : (p.zona ? titulo(p.zona) : "Ciudad de Panamá"));
  }
  const pr = p.precio || {};
  item.precio = { moneda: pr.moneda || null, monto: typeof pr.monto === "number" ? pr.monto : null, periodicidad: pr.periodicidad || null };
  const por = portadas && ESTADOS_CON_PORTADA.includes(p.estado) ? portadas.get(p.slugArchivo) : null;
  item.portada = por ? { archivo: por.archivo, ancho: por.ancho || null, alto: por.alto || null } : null;
  return item;
}

// Construye el feed. `portadas`: Map slugArchivo -> { archivo, ancho, alto } con la miniatura ya generada (solo fichas con portada pública).
function construirFeed(propiedades, { portadas, ahora } = {}) {
  const avisos = [];
  const lista = (propiedades || [])
    .filter((p) => p && ESTADOS_EN_FEED.includes(p.estado) && FORMATO_REFERENCIA.test(String(p.referenciaMakom || "")))
    .map((p) => construirItem(p, portadas));
  lista.sort((a, b) => a.referenciaMakom.localeCompare(b.referenciaMakom));
  const feed = { schemaVersion: SCHEMA_VERSION, valido: true, generadoEn: (ahora || new Date()).toISOString(), total: lista.length, propiedades: lista };
  const errores = validarFeed(feed);
  if (errores.length) {
    errores.forEach((e) => avisos.push("VALIDACIÓN: " + e));
    return { feed: { schemaVersion: SCHEMA_VERSION, valido: false, motivo: "validacion", generadoEn: feed.generadoEn, total: 0, propiedades: [] }, avisos, errores };
  }
  return { feed, avisos, errores: [] };
}

// Valida el feed ya construido.
function validarFeed(feed, opciones) {
  const errores = [];
  const permitidas = (opciones && opciones.permitidas) || CAMPOS_PERMITIDOS;
  const version = (opciones && opciones.schemaVersion) || SCHEMA_VERSION;
  const prohibido = (k) => /interna|edificio|direccion|coorden|descripcion|contacto|asesor/i.test(k);
  const claves = (obj, permitidas, donde) => {
    Object.keys(obj || {}).forEach((k) => {
      if (!permitidas.includes(k)) errores.push(`campo no permitido «${k}» en ${donde}`);
      if (prohibido(k)) errores.push(`campo interno «${k}» en ${donde}`);
    });
  };
  claves(feed, permitidas.raiz, "la raíz");
  if (feed.schemaVersion !== version) errores.push("schemaVersion inesperado");
  if (!Array.isArray(feed.propiedades)) errores.push("«propiedades» no es una lista");
  if (feed.total !== (feed.propiedades || []).length) errores.push("«total» no coincide con la cantidad de propiedades");
  const vistas = new Set();
  (feed.propiedades || []).forEach((p) => {
    const ref = p && p.referenciaMakom;
    claves(p, permitidas.propiedad, ref || "una propiedad");
    if (!FORMATO_REFERENCIA.test(String(ref))) errores.push(`referencia inválida (${String(ref).slice(0, 20)})`);
    if (vistas.has(ref)) errores.push(`referencia duplicada ${ref}`);
    vistas.add(ref);
    if (!ESTADOS_EN_FEED.includes(p.estado)) errores.push(`${ref}: estado no permitido`);
    if (!p.slug || typeof p.slug !== "string") errores.push(`${ref}: sin slug`);
    if (p.urlEs !== `${ORIGEN}/propiedades/${encodeURIComponent(p.slug)}/` || p.urlEn !== `${ORIGEN}/en/properties/${encodeURIComponent(p.slug)}/`) errores.push(`${ref}: URL no coincide con el slug`);
    claves(p.precio, permitidas.precio, `${ref}.precio`);
    if (p.portada) {
      claves(p.portada, permitidas.portada, `${ref}.portada`);
      if (!/^\/assets\/propiedades\/_optimizadas\/[A-Za-z0-9_.-]+$/.test(String(p.portada.archivo))) errores.push(`${ref}: portada fuera de «_optimizadas»`);
    }
    CAMPOS_TEXTO.forEach((campo) => {
      if (typeof p[campo] !== "string" || !p[campo].trim()) errores.push(`${ref}: «${campo}» vacío`);
    });
  });
  return errores;
}

module.exports = { SCHEMA_VERSION, ORIGEN, ESTADOS_EN_FEED, ESTADOS_CON_PORTADA, CAMPOS_PERMITIDOS, FORMATO_REFERENCIA, construirItem, construirFeed, validarFeed };
