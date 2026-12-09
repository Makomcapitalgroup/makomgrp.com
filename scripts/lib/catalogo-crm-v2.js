// Feed /data/catalogo-crm-v2.json — VERSIÓN 2 del insumo del «Catálogo inmobiliario» de MAKOM CRM (Comparativas Inmobiliarias, Fase 3).
//
// COMPATIBILIDAD: el feed V1 (/data/catalogo-crm.json) NO cambia. El consumidor actual del CRM valida el V1 con lista blanca estricta (rechaza cualquier campo nuevo): por eso el V2 vive en un
//   endpoint aparte. Cada ítem del V2 contiene EXACTAMENTE los campos del V1 (sin cambios) más tres bloques nuevos y opcionales: `caracteristicas`, `precioDetalle` y `fotos`.
// REGLAS DE DATOS (permanentes para este feed):
//   · Solo se publica lo que ya es público en la ficha. Lista blanca explícita en cada nivel (CAMPOS_V2); nunca «ubicacionInterna», descripciones, coordenadas, contactos, asesor ni historial.
//   · Dato ausente ⇒ null. NUNCA se convierte «desconocido» en 0 ni se interpreta la ausencia como «no existe». Una cadena vacía es «sin dato».
//   · No se deducen fechas de entrega, precios ni superficies a partir de textos ambiguos (títulos, descripciones, slugs). «Desde» solo se afirma donde la ficha lo afirma (rangos de
//     recámaras/baños con la bandera de la ficha; precios por modelo, que la ficha rotula «desde»).
//   · Valores fuera de rango razonable se descartan (null) y se registran como inconsistencia: no se corrigen ni se tocan las propiedades reales.
//   · Fotos: solo rutas de «_optimizadas» ya generadas por el build para la propia ficha (mismas variantes, mismos archivos: no se crean imágenes nuevas).
"use strict";

const base = require("./catalogo-crm.js");

const SCHEMA_VERSION_V2 = 2;
const RUTA_OPTIMIZADA = /^\/assets\/propiedades\/_optimizadas\/[A-Za-z0-9_.-]+$/;
const MAX_FOTOS_GALERIA = 5;

const CAMPOS_V2 = Object.freeze({
  raiz: base.CAMPOS_PERMITIDOS.raiz,
  propiedad: [...base.CAMPOS_PERMITIDOS.propiedad, "caracteristicas", "precioDetalle", "fotos"],
  precio: base.CAMPOS_PERMITIDOS.precio,
  portada: base.CAMPOS_PERMITIDOS.portada,
  caracteristicas: ["tipo", "recamaras", "banos", "estacionamientos", "superficie", "anoConstruccion", "piso", "entrega", "amenidades", "detalles"],
  rango: ["min", "max", "desde"],
  superficie: ["totalM2", "interiorM2"],
  entrega: ["condicion"],
  etiquetado: ["valor", "etiqueta", "etiquetaEn"],
  precioDetalle: ["fechaReferencia", "modelos"],
  modelo: ["etiqueta", "etiquetaEn", "monto", "desde"],
  fotos: ["portada", "galeria"],
  foto: ["variantes"],
  variante: ["ancho", "alto", "archivo", "formato"],
});

const TIPOS = ["apartamento", "casa", "local-comercial", "oficina", "terreno", "edificio", "finca", "otro"];
const CONDICIONES_ENTREGA = ["inmediata", "futura"];
const FORMATOS_FOTO = ["webp", "jpeg"];

// ------------------------------------------------------------------------------------------------
// Normalizadores puros (probados con datos ficticios). `aviso(mensaje)` registra una inconsistencia; nunca lanza.
// ------------------------------------------------------------------------------------------------
const esNumero = (n) => typeof n === "number" && Number.isFinite(n);

// Número opcional: acepta number o cadena numérica; vacío/ausente ⇒ null. Fuera de [min, max] ⇒ null + aviso.
function numeroOpcional(valor, { min = 0, max = 1e9, entero = false, paso = null, nombre = "valor", aviso = () => {} } = {}) {
  if (valor === null || valor === undefined || valor === "" || valor === false) return null;
  let n = valor;
  if (typeof valor === "string") {
    const t = valor.trim().replace(",", ".");
    if (t === "") return null;
    if (!/^-?\d+(\.\d+)?$/.test(t)) { aviso(`${nombre}: valor no numérico «${t.slice(0, 20)}» (se omite)`); return null; }
    n = Number(t);
  }
  if (!esNumero(n)) { aviso(`${nombre}: valor no numérico (se omite)`); return null; }
  if (n < min || n > max) { aviso(`${nombre}: ${n} fuera del rango razonable [${min}, ${max}] (se omite)`); return null; }
  if (entero && !Number.isInteger(n)) { aviso(`${nombre}: ${n} no es entero (se omite)`); return null; }
  if (paso && !Number.isInteger(Math.round((n / paso) * 1e6) / 1e6)) { aviso(`${nombre}: ${n} no es múltiplo de ${paso} (se omite)`); return null; }
  return n;
}

// Rango {min, max, desde}. Sin mínimo ⇒ null (un máximo suelto no se publica). max ≤ min o ausente ⇒ max null. `desde` solo si la ficha lo marca (=== true).
function rangoDe(minimo, maximo, desde, { nombre, aviso, max = 50, entero = true, paso = null } = {}) {
  const lo = numeroOpcional(minimo, { min: 0, max, entero, paso, nombre: nombre + " (mínimo)", aviso });
  if (lo === null) {
    if (numeroOpcional(maximo, { min: 0, max, entero, paso, nombre: nombre + " (máximo)", aviso: () => {} }) !== null) aviso(`${nombre}: hay máximo sin mínimo (no se publica)`);
    return null;
  }
  let hi = numeroOpcional(maximo, { min: 0, max, entero, paso, nombre: nombre + " (máximo)", aviso });
  if (hi !== null && hi <= lo) { if (hi < lo) aviso(`${nombre}: el máximo (${hi}) es menor que el mínimo (${lo}) (se omite el máximo)`); hi = null; }
  return { min: lo, max: hi, desde: desde === true };
}

// Año-mes de referencia del precio (YYYY-MM o YYYY-MM-DD o MM/YYYY). Cualquier otra cosa ⇒ null + aviso. No se infiere.
function fechaReferenciaDe(valor, aviso = () => {}) {
  if (valor === null || valor === undefined || valor === "") return null;
  const t = String(valor).trim();
  let m = /^(\d{4})-(\d{2})(?:-\d{2})?(?:T.*)?$/.exec(t);
  let ano, mes;
  if (m) { ano = +m[1]; mes = +m[2]; } else if ((m = /^(\d{1,2})\/(\d{4})$/.exec(t))) { mes = +m[1]; ano = +m[2]; }
  if (!ano || mes < 1 || mes > 12 || ano < 2000 || ano > 2100) { aviso(`fechaReferencia «${t.slice(0, 20)}» no válida (se omite)`); return null; }
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

const texto = (s, max = 120) => {
  const t = String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

// Lista etiquetada (amenidades / detalles) desde los valores de la ficha y el catálogo de etiquetas de la web. Valores desconocidos viajan sin etiqueta (no se inventan).
function listaEtiquetada(valores, catalogo, { nombre, aviso }) {
  if (!Array.isArray(valores)) return [];
  const mapa = new Map((catalogo || []).map((e) => [e.valor, e]));
  const vistos = new Set();
  const out = [];
  valores.forEach((v) => {
    const valor = texto(v, 60);
    if (!valor || !/^[a-z0-9][a-z0-9-]*$/.test(valor)) { if (valor) aviso(`${nombre}: valor «${valor}» con formato inesperado (se omite)`); return; }
    if (vistos.has(valor)) return;
    vistos.add(valor);
    const e = mapa.get(valor);
    if (!e) aviso(`${nombre}: «${valor}» no está en el catálogo de etiquetas (viaja sin etiqueta)`);
    out.push({ valor, etiqueta: e ? texto(e.etiqueta) : null, etiquetaEn: e ? texto(e.etiquetaEn) : null });
  });
  return out;
}

// Bloque `caracteristicas` (null si la ficha no aporta NINGÚN dato).
function caracteristicasDe(p, config, aviso = () => {}) {
  const ref = p.referenciaMakom;
  const av = (m) => aviso(`${ref}: ${m}`);
  const dq = p.detallesCuantitativos && typeof p.detallesCuantitativos === "object" ? p.detallesCuantitativos : {};
  const total = numeroOpcional(dq.metrajeTotal, { min: 1, max: 100000, nombre: "metrajeTotal", aviso: av });
  const interior = numeroOpcional(dq.metrajeInterno, { min: 1, max: 100000, nombre: "metrajeInterno", aviso: av });
  const superficie = total !== null || interior !== null ? { totalM2: total, interiorM2: interior } : null;
  if (total !== null && interior !== null && interior > total) av(`metrajeInterno (${interior}) mayor que metrajeTotal (${total}) (se publican ambos tal cual)`);
  const ano = numeroOpcional(dq.anoConstruccion, { min: 1900, max: 2100, entero: true, nombre: "anoConstruccion", aviso: av });
  const piso = texto(dq.piso, 20);
  const condicion = CONDICIONES_ENTREGA.includes(p.fechaEntrega) ? p.fechaEntrega : null;
  if (p.fechaEntrega && !condicion) av(`fechaEntrega «${String(p.fechaEntrega).slice(0, 20)}» no reconocida (se omite)`);
  const c = {
    tipo: TIPOS.includes(p.tipo) ? p.tipo : null,
    recamaras: rangoDe(dq.habitaciones, dq.habitacionesMaximo, dq.habitacionesDesde, { nombre: "habitaciones", aviso: av }),
    banos: rangoDe(dq.banos, dq.banosMaximo, dq.banosDesde, { nombre: "baños", aviso: av, entero: false, paso: 0.5 }),
    estacionamientos: numeroOpcional(dq.estacionamientos, { min: 0, max: 100, entero: true, nombre: "estacionamientos", aviso: av }),
    superficie,
    anoConstruccion: ano,
    piso,
    entrega: condicion ? { condicion } : null,
    amenidades: listaEtiquetada(p.amenidades, config && config.amenidades, { nombre: ref + " amenidades", aviso }),
    detalles: listaEtiquetada(p.detalles, config && config.detalles, { nombre: ref + " detalles", aviso }),
  };
  if (p.tipo && !c.tipo) av(`tipo «${String(p.tipo).slice(0, 30)}» no reconocido (se omite)`);
  const hayDato = c.tipo || c.recamaras || c.banos || c.estacionamientos !== null || c.superficie || c.anoConstruccion !== null || c.piso || c.entrega || c.amenidades.length || c.detalles.length;
  return hayDato ? c : null;
}

// Bloque `precioDetalle`: fecha de referencia y precios por modelo (los que la ficha rotula «<modelo> desde $X»). null si no hay ninguno.
function precioDetalleDe(p, aviso = () => {}) {
  const ref = p.referenciaMakom;
  const pr = p.precio && typeof p.precio === "object" ? p.precio : {};
  const fecha = fechaReferenciaDe(pr.fechaReferencia, (m) => aviso(`${ref}: ${m}`));
  const modelos = [];
  (Array.isArray(pr.preciosEspecificos) ? pr.preciosEspecificos : []).forEach((m, i) => {
    const monto = numeroOpcional(m && m.monto, { min: 1, max: 1e10, nombre: `preciosEspecificos[${i}].monto`, aviso: (x) => aviso(`${ref}: ${x}`) });
    const etiqueta = texto(m && m.etiqueta, 80);
    const etiquetaEn = texto(m && m.etiquetaEn, 80);
    if (monto === null) return;
    if (!etiqueta && !etiquetaEn) { aviso(`${ref}: precio por modelo sin etiqueta (la ficha no lo muestra; se omite)`); return; }
    modelos.push({ etiqueta: etiqueta || etiquetaEn, etiquetaEn: etiquetaEn || etiqueta, monto, desde: true });
    if (/^\d+$/.test(etiqueta || etiquetaEn || "")) aviso(`${ref}: la etiqueta del modelo es solo un número («${etiqueta || etiquetaEn}»): ambigua (se publica tal cual)`);
  });
  if (!fecha && modelos.length === 0) return null;
  return { fechaReferencia: fecha, modelos };
}

// Orden de fotos idéntico al de la ficha (filtro «galeriaOrdenada»): portada = la marcada (o la primera); el resto conserva su orden. Se quitan repetidas.
function seleccionDeFotos(p, aviso = () => {}) {
  const galeria = p.fotografias && Array.isArray(p.fotografias.galeria) ? p.fotografias.galeria.filter((f) => f && typeof f.archivo === "string" && f.archivo) : [];
  if (!galeria.length) return { principal: null, extras: [] };
  const principal = galeria.find((f) => f.portada) || galeria[0];
  const vistos = new Set([principal.archivo]);
  const extras = [];
  galeria.forEach((f) => {
    if (f === principal) return;
    if (vistos.has(f.archivo)) { aviso(`${p.referenciaMakom}: fotografía repetida en la galería (se publica una sola vez)`); return; }
    vistos.add(f.archivo);
    extras.push(f);
  });
  return { principal, extras: extras.slice(0, MAX_FOTOS_GALERIA) };
}

// Bloque `fotos` desde variantes YA generadas: `variantes` = Map(archivoOriginal -> [{ancho, alto, archivo, formato}]).
function fotosDe(p, variantes, aviso = () => {}) {
  if (!variantes) return null;
  const { principal, extras } = seleccionDeFotos(p, aviso);
  if (!principal) return null;
  const limpias = (arch) => (variantes.get(arch) || []).filter((v) => v && RUTA_OPTIMIZADA.test(String(v.archivo)) && FORMATOS_FOTO.includes(v.formato) && esNumero(v.ancho) && v.ancho > 0)
    .map((v) => ({ ancho: v.ancho, alto: esNumero(v.alto) && v.alto > 0 ? v.alto : null, archivo: v.archivo, formato: v.formato }))
    .sort((a, b) => a.ancho - b.ancho);
  const portada = limpias(principal.archivo);
  if (!portada.length) return null;
  const galeria = extras.map((f) => limpias(f.archivo)).filter((v) => v.length).map((v) => ({ variantes: v }));
  return { portada: { variantes: portada }, galeria };
}

// ------------------------------------------------------------------------------------------------
// Construcción y validación del feed V2.
// ------------------------------------------------------------------------------------------------
function construirFeedV2(propiedades, { portadas, variantes, config, ahora } = {}) {
  const avisos = [];
  const aviso = (m) => avisos.push(m);
  const lista = (propiedades || [])
    .filter((p) => p && base.ESTADOS_EN_FEED.includes(p.estado) && base.FORMATO_REFERENCIA.test(String(p.referenciaMakom || "")))
    .map((p) => {
      const item = base.construirItem(p, portadas);
      item.caracteristicas = caracteristicasDe(p, config, aviso);
      item.precioDetalle = precioDetalleDe(p, aviso);
      item.fotos = base.ESTADOS_CON_PORTADA.includes(p.estado) ? fotosDe(p, variantes, aviso) : null;
      return item;
    });
  lista.sort((a, b) => a.referenciaMakom.localeCompare(b.referenciaMakom));
  const generadoEn = (ahora || new Date()).toISOString();
  const feed = { schemaVersion: SCHEMA_VERSION_V2, valido: true, generadoEn, total: lista.length, propiedades: lista };
  const errores = validarFeedV2(feed);
  if (errores.length) {
    errores.forEach((e) => avisos.push("VALIDACIÓN: " + e));
    return { feed: { schemaVersion: SCHEMA_VERSION_V2, valido: false, motivo: "validacion", generadoEn, total: 0, propiedades: [] }, avisos, errores };
  }
  return { feed, avisos, errores: [] };
}

function validarFeedV2(feed) {
  const errores = base.validarFeed(feed, { schemaVersion: SCHEMA_VERSION_V2, permitidas: CAMPOS_V2 });
  const claves = (obj, permitidas, donde) => Object.keys(obj || {}).forEach((k) => { if (!permitidas.includes(k)) errores.push(`campo no permitido «${k}» en ${donde}`); });
  const enteroOpc = (v, lo, hi) => v === null || (Number.isInteger(v) && v >= lo && v <= hi);
  (feed.propiedades || []).forEach((p) => {
    const ref = p && p.referenciaMakom;
    const c = p && p.caracteristicas;
    if (c !== null && c !== undefined) {
      if (typeof c !== "object" || Array.isArray(c)) { errores.push(`${ref}: «caracteristicas» no es un objeto`); }
      else {
        claves(c, CAMPOS_V2.caracteristicas, `${ref}.caracteristicas`);
        if (c.tipo !== null && c.tipo !== undefined && !TIPOS.includes(c.tipo)) errores.push(`${ref}: tipo no permitido`);
        ["recamaras", "banos"].forEach((k) => {
          const r = c[k];
          if (r === null || r === undefined) return;
          claves(r, CAMPOS_V2.rango, `${ref}.${k}`);
          const valido = (v) => v === null || (esNumero(v) && v >= 0 && v <= 50 && (k === "banos" ? Number.isInteger(v * 2) : Number.isInteger(v)));
          if (!valido(r.min) || r.min === null || !valido(r.max) || (r.max !== null && r.max <= r.min) || typeof r.desde !== "boolean") errores.push(`${ref}: rango «${k}» inválido`);
        });
        if (!enteroOpc(c.estacionamientos === undefined ? null : c.estacionamientos, 0, 100)) errores.push(`${ref}: estacionamientos inválido`);
        if (!enteroOpc(c.anoConstruccion === undefined ? null : c.anoConstruccion, 1900, 2100)) errores.push(`${ref}: año de construcción inválido`);
        if (c.superficie) {
          claves(c.superficie, CAMPOS_V2.superficie, `${ref}.superficie`);
          ["totalM2", "interiorM2"].forEach((k) => { const v = c.superficie[k]; if (v !== null && !(esNumero(v) && v > 0 && v <= 100000)) errores.push(`${ref}: superficie.${k} inválida`); });
        }
        if (c.entrega) { claves(c.entrega, CAMPOS_V2.entrega, `${ref}.entrega`); if (!CONDICIONES_ENTREGA.includes(c.entrega.condicion)) errores.push(`${ref}: condición de entrega inválida`); }
        ["amenidades", "detalles"].forEach((k) => {
          if (!Array.isArray(c[k])) { errores.push(`${ref}: «${k}» no es una lista`); return; }
          c[k].forEach((e) => { claves(e, CAMPOS_V2.etiquetado, `${ref}.${k}`); if (!/^[a-z0-9][a-z0-9-]*$/.test(String(e && e.valor))) errores.push(`${ref}: valor de ${k} inválido`); });
        });
      }
    }
    const d = p && p.precioDetalle;
    if (d !== null && d !== undefined) {
      claves(d, CAMPOS_V2.precioDetalle, `${ref}.precioDetalle`);
      if (d.fechaReferencia !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.fechaReferencia))) errores.push(`${ref}: fechaReferencia inválida`);
      if (!Array.isArray(d.modelos)) errores.push(`${ref}: «modelos» no es una lista`);
      else d.modelos.forEach((m) => { claves(m, CAMPOS_V2.modelo, `${ref}.modelos`); if (!(esNumero(m.monto) && m.monto > 0) || typeof m.desde !== "boolean" || !m.etiqueta) errores.push(`${ref}: modelo de precio inválido`); });
    }
    const f = p && p.fotos;
    if (f !== null && f !== undefined) {
      claves(f, CAMPOS_V2.fotos, `${ref}.fotos`);
      if (!["disponible", "reservada"].includes(p.estado)) errores.push(`${ref}: fotos en una ficha no pública`);
      const revisa = (foto, donde) => {
        claves(foto, CAMPOS_V2.foto, `${ref}.${donde}`);
        if (!Array.isArray(foto && foto.variantes) || foto.variantes.length === 0) { errores.push(`${ref}: ${donde} sin variantes`); return; }
        foto.variantes.forEach((v) => {
          claves(v, CAMPOS_V2.variante, `${ref}.${donde}`);
          if (!RUTA_OPTIMIZADA.test(String(v.archivo))) errores.push(`${ref}: ${donde} fuera de «_optimizadas»`);
          if (!FORMATOS_FOTO.includes(v.formato)) errores.push(`${ref}: ${donde} formato no permitido`);
          if (!(Number.isInteger(v.ancho) && v.ancho > 0 && v.ancho <= 4000) || !(v.alto === null || (Number.isInteger(v.alto) && v.alto > 0 && v.alto <= 4000))) errores.push(`${ref}: ${donde} dimensiones inválidas`);
        });
      };
      if (f.portada) revisa(f.portada, "fotos.portada"); else errores.push(`${ref}: fotos sin portada`);
      if (!Array.isArray(f.galeria) || f.galeria.length > MAX_FOTOS_GALERIA) errores.push(`${ref}: galería inválida o con más de ${MAX_FOTOS_GALERIA} fotos`);
      else f.galeria.forEach((g, i) => revisa(g, `fotos.galeria[${i}]`));
    }
  });
  return errores;
}

module.exports = {
  SCHEMA_VERSION_V2, CAMPOS_V2, MAX_FOTOS_GALERIA, TIPOS, CONDICIONES_ENTREGA,
  numeroOpcional, rangoDe, fechaReferenciaDe, listaEtiquetada, caracteristicasDe, precioDetalleDe, seleccionDeFotos, fotosDe, construirFeedV2, validarFeedV2,
};
