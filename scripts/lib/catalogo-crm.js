// Feed /data/catalogo-crm.json — insumo del módulo «Catálogo inmobiliario» de MAKOM CRM.
//
// REGLA COMERCIAL PERMANENTE: ninguna propiedad muestra públicamente el nombre real del PH o proyecto. Este archivo es público, así que:
//   1. LISTA EXPLÍCITA de campos permitidos (CAMPOS_PERMITIDOS): nunca se copia una ficha entera; ni «ubicacionInterna» ni «edificioPH» ni la
//      dirección interna, descripciones, coordenadas, contactos o historial pasan a este archivo.
//   2. Los textos que sí viajan (título y ubicación pública, en ES y EN) se SANEAN: se les quita cualquier nombre de PH ya identificado
//      (los de «ubicacionInterna.edificioPH» de las fichas, más los de la variable de entorno opcional MAKOM_NOMBRES_PROTEGIDOS) y
//      cualquier «PH Nombre» / «P.H. Nombre» con mayúscula. Si el texto queda vacío se usa un texto neutro.
//   3. VALIDACIÓN final (validarFeed): si algo prohibido sobrevive, el feed se publica vacío y marcado «valido: false»; el CRM lo rechaza y
//      conserva su último catálogo válido. No se hace fallar el build del sitio: una publicación de Loyra nunca queda bloqueada por esto.
//   4. Los mensajes de error y los avisos NUNCA incluyen los nombres detectados (los registros de Actions de un repositorio público son visibles):
//      solo la referencia MAKOM y el campo.
//   La única excepción deliberada son las direcciones públicas (slug / urlEs / urlEn): el CRM las necesita para compartir el enlace real y
//   ya son públicas. Corregirlas es decisión de contenido (campo «Enlace limpio»), no del feed.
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

// ---------- normalización con mapa de índices (sin acentos, minúsculas; conserva la posición en el texto original) ----------
function alinear(texto) {
  let norm = "";
  const idx = [];
  const s = String(texto == null ? "" : texto);
  for (let i = 0; i < s.length; i++) {
    const n = s[i].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const ch of n) {
      norm += /[a-z0-9]/.test(ch) ? ch : " ";
      idx.push(i);
    }
  }
  return { norm, idx };
}

const normalizar = (t) => alinear(t).norm.replace(/\s+/g, " ").trim();

const PREFIJOS = new Set(["ph", "p", "h", "edificio", "plaza", "torre", "building", "tower", "towers", "residences", "residencias", "residencial"]);
const SUFIJOS = ["building", "tower", "towers", "torre", "residences", "residencias"];

// Nombre protegido -> dos formas: completa y «núcleo» (sin prefijos genéricos como PH / Edificio / Plaza).
function formasDe(nombre) {
  const completo = normalizar(nombre);
  if (!completo) return [];
  const tokens = completo.split(" ");
  let i = 0;
  while (i < tokens.length - 1 && PREFIJOS.has(tokens[i])) i++;
  const nucleo = tokens.slice(i).join(" ");
  return Array.from(new Set([completo, nucleo])).filter((f) => f.length >= 3);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Regex (sobre texto normalizado) de una forma, con prefijos y sufijos genéricos opcionales alrededor y separador previo opcional.
function regexDeForma(forma) {
  const nucleo = forma.split(" ").map(esc).join("\\s+");
  const pref = "(?:(?:ph|p\\s+h|edificio|plaza|torre|building|tower|towers|residences|residencias|residencial)\\s+)*";
  const suf = "(?:\\s+(?:" + SUFIJOS.join("|") + "))*";
  return new RegExp("(?<![a-z0-9])" + pref + nucleo + suf + "(?![a-z0-9])", "g");
}

// Patrón genérico: «PH Nombre» / «P.H. Nombre» con mayúscula inicial (sobre el texto ORIGINAL).
const PATRON_PH = /(?<![A-Za-zÁÉÍÓÚÑáéíóúñ0-9])P\.?\s?[Hh]\.?\s+[A-ZÁÉÍÓÚÑ0-9][\wÁÉÍÓÚÑáéíóúñ’'.]*(?:\s+[A-ZÁÉÍÓÚÑ0-9][\wÁÉÍÓÚÑáéíóúñ’']*){0,3}/g;
const SEPARADORES = "\\s|—–\\-:,·/";

function nombresProtegidos(propiedades, env) {
  const set = new Map(); // normalizado -> original (solo en memoria)
  const agregar = (n) => {
    const k = normalizar(n);
    if (k) set.set(k, String(n).trim());
  };
  (propiedades || []).forEach((p) => agregar(p && p.ubicacionInterna && p.ubicacionInterna.edificioPH));
  String((env && env.MAKOM_NOMBRES_PROTEGIDOS) || "")
    .split(/[;\n]/)
    .forEach(agregar);
  return Array.from(set.values());
}

function unirSpans(spans) {
  const orden = spans.filter((s) => s[1] > s[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const s of orden) {
    const u = out[out.length - 1];
    if (u && s[0] <= u[1]) u[1] = Math.max(u[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

// Quita del texto todo nombre protegido y todo «PH Nombre». Devuelve { texto, cambio }.
function sanear(texto, nombres) {
  const original = String(texto == null ? "" : texto);
  const { norm, idx } = alinear(original);
  const spansNorm = [];
  const formas = nombres.flatMap(formasDe).sort((a, b) => b.length - a.length);
  for (const f of formas) {
    const re = regexDeForma(f);
    let m;
    while ((m = re.exec(norm))) {
      spansNorm.push([m.index, m.index + m[0].length]);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  const spans = spansNorm.map(([a, b]) => [idx[a], idx[b - 1] + 1]);
  let m;
  PATRON_PH.lastIndex = 0;
  while ((m = PATRON_PH.exec(original))) spans.push([m.index, m.index + m[0].length]);
  const unidos = unirSpans(spans);
  if (!unidos.length) return { texto: original, cambio: false };
  let salida = "";
  let pos = 0;
  for (const [a, b] of unidos) {
    // Se lleva también el separador que antecede al nombre (« | », « — », «, »…).
    const previo = original.slice(pos, a).replace(new RegExp("[" + SEPARADORES + "]+$"), " ");
    salida += previo;
    pos = b;
  }
  salida += original.slice(pos);
  salida = salida
    .replace(/\s+/g, " ")
    .replace(new RegExp("^[" + SEPARADORES + "]+"), "")
    .replace(new RegExp("[" + SEPARADORES + "]+$"), "")
    .replace(/\b(en|de|at|in|on)\s+[—–|:-]+\s*/gi, "$1 ")
    .replace(/\s+([,;.])/g, "$1")
    .replace(/([,;])\s*([,;])/g, "$1")
    .trim();
  return { texto: salida, cambio: true };
}

const titulo = (s) => String(s || "").split("-").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

// Construye el feed. `portadas`: Map slugArchivo -> { archivo, ancho, alto } con la miniatura ya generada (solo fichas con portada pública).
function construirFeed(propiedades, { portadas, env, ahora } = {}) {
  const nombres = nombresProtegidos(propiedades, env);
  const avisos = [];
  const lista = (propiedades || [])
    .filter((p) => p && ESTADOS_EN_FEED.includes(p.estado) && FORMATO_REFERENCIA.test(String(p.referenciaMakom || "")))
    .map((p) => {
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
        const r = sanear(textos[campo], nombres);
        let t = r.texto;
        if (!t) t = campo.startsWith("titulo") ? `Propiedad ${p.referenciaMakom}` : (p.zona ? titulo(p.zona) : "Ciudad de Panamá");
        if (r.cambio) avisos.push(`${p.referenciaMakom}: se quitó un nombre protegido de «${campo}»`);
        item[campo] = t;
      }
      const pr = p.precio || {};
      item.precio = { moneda: pr.moneda || null, monto: typeof pr.monto === "number" ? pr.monto : null, periodicidad: pr.periodicidad || null };
      const por = portadas && ESTADOS_CON_PORTADA.includes(p.estado) ? portadas.get(p.slugArchivo) : null;
      item.portada = por ? { archivo: por.archivo, ancho: por.ancho || null, alto: por.alto || null } : null;
      return item;
    });
  lista.sort((a, b) => a.referenciaMakom.localeCompare(b.referenciaMakom));
  const feed = { schemaVersion: SCHEMA_VERSION, valido: true, generadoEn: (ahora || new Date()).toISOString(), total: lista.length, propiedades: lista };
  const errores = validarFeed(feed, nombres);
  if (errores.length) {
    errores.forEach((e) => avisos.push("VALIDACIÓN: " + e));
    return { feed: { schemaVersion: SCHEMA_VERSION, valido: false, motivo: "validacion", generadoEn: feed.generadoEn, total: 0, propiedades: [] }, avisos, errores };
  }
  return { feed, avisos, errores: [] };
}

// Valida el feed ya construido. Los mensajes no incluyen nombres.
function validarFeed(feed, nombres) {
  const errores = [];
  const prohibido = (k) => /interna|edificio|direccion|coorden|descripcion|contacto|asesor/i.test(k);
  const claves = (obj, permitidas, donde) => {
    Object.keys(obj || {}).forEach((k) => {
      if (!permitidas.includes(k)) errores.push(`campo no permitido «${k}» en ${donde}`);
      if (prohibido(k)) errores.push(`campo interno «${k}» en ${donde}`);
    });
  };
  claves(feed, CAMPOS_PERMITIDOS.raiz, "la raíz");
  if (feed.schemaVersion !== SCHEMA_VERSION) errores.push("schemaVersion inesperado");
  if (!Array.isArray(feed.propiedades)) errores.push("«propiedades» no es una lista");
  if (feed.total !== (feed.propiedades || []).length) errores.push("«total» no coincide con la cantidad de propiedades");
  const formas = (nombres || []).flatMap(formasDe);
  const vistas = new Set();
  (feed.propiedades || []).forEach((p) => {
    const ref = p && p.referenciaMakom;
    claves(p, CAMPOS_PERMITIDOS.propiedad, ref || "una propiedad");
    if (!FORMATO_REFERENCIA.test(String(ref))) errores.push(`referencia inválida (${String(ref).slice(0, 20)})`);
    if (vistas.has(ref)) errores.push(`referencia duplicada ${ref}`);
    vistas.add(ref);
    if (!ESTADOS_EN_FEED.includes(p.estado)) errores.push(`${ref}: estado no permitido`);
    if (!p.slug || typeof p.slug !== "string") errores.push(`${ref}: sin slug`);
    if (p.urlEs !== `${ORIGEN}/propiedades/${encodeURIComponent(p.slug)}/` || p.urlEn !== `${ORIGEN}/en/properties/${encodeURIComponent(p.slug)}/`) errores.push(`${ref}: URL no coincide con el slug`);
    claves(p.precio, CAMPOS_PERMITIDOS.precio, `${ref}.precio`);
    if (p.portada) {
      claves(p.portada, CAMPOS_PERMITIDOS.portada, `${ref}.portada`);
      if (!/^\/assets\/propiedades\/_optimizadas\/[A-Za-z0-9_.-]+$/.test(String(p.portada.archivo))) errores.push(`${ref}: portada fuera de «_optimizadas» o con nombre no neutro`);
    }
    CAMPOS_TEXTO.forEach((campo) => {
      const t = p[campo];
      if (typeof t !== "string" || !t.trim()) {
        errores.push(`${ref}: «${campo}» vacío`);
        return;
      }
      const { norm } = alinear(t);
      if (formas.some((f) => regexDeForma(f).test(norm))) errores.push(`${ref}: «${campo}» contiene un nombre protegido`);
      PATRON_PH.lastIndex = 0;
      if (PATRON_PH.test(t)) errores.push(`${ref}: «${campo}» contiene un patrón «PH …»`);
    });
  });
  return errores;
}

module.exports = { SCHEMA_VERSION, ESTADOS_EN_FEED, ESTADOS_CON_PORTADA, CAMPOS_PERMITIDOS, nombresProtegidos, sanear, construirFeed, validarFeed };
