/*!
 * MAKOM CAPITAL GROUP — Modo Navidad Premium 2026 · acumulación de nieve (variante de vista previa)
 *
 * La nieve se deposita DENTRO de cada componente, en su borde inferior: pequeñas dunas blancas de contorno
 * orgánico, recortadas por la silueta (esquinas redondeadas incluidas). Nunca sobre bordes superiores ni fuera
 * del componente. Crece despacio hasta un máximo discreto.
 *
 * Decoración independiente: un único <canvas> propio (pointer-events: none, aria-hidden) anclado al documento
 * —se desplaza con la página, sin desfase— que cubre solo una ventana de ±½ pantalla alrededor de la vista.
 * No modifica el DOM, los estilos, las dimensiones, los clics, el hover ni los formularios de la página.
 *
 *  - Componentes: lista curada de selectores (SEL). Se excluyen los elementos fijos/sticky (header, botón
 *    flotante) y los campos de texto. Si dos contenedores anidados comparten borde inferior, solo el exterior.
 *  - Contenido protegido: textos, iconos, etiquetas, botones y campos que caen en la franja inferior limitan la
 *    altura de la duna columna a columna (la nieve se hunde alrededor, nunca los cubre).
 *  - Profundidad según el componente: botones muy fina, tarjetas/cajas discreta, fotografías algo más visible.
 *  - Botones «Iniciar conversación»: el del hero entra como cualquier botón; el flotante (position: fixed) lleva un
 *    lienzo fijo propio, del tamaño exacto del botón, que lo sigue sin desfase y copia su opacidad/visibilidad.
 *  - Suelo: una capa más profunda en el límite inferior real del documento (de borde a borde), dentro del mismo
 *    lienzo anclado al documento; no es fija ni cambia la altura. Aparece ya con una base y crece hasta su máximo.
 *  - Coste: dibuja solo al medir, al crecer (cada ~2 s hasta el máximo), al acercarse al borde de la ventana y
 *    mientras dura una transición/hover o un scroll interno (≈0,6 s). Sin animación continua.
 *  - prefers-reduced-motion: reduce → no se dibuja nada. Pestaña oculta → sin trabajo.
 *
 * Solo la carga la vista previa (atributo data-mk-acumulacion en su <script>); no forma parte de los tres modos.
 */
(function () {
  'use strict';

  var tag = document.currentScript;
  if (!tag || !tag.hasAttribute('data-mk-acumulacion')) return;
  if (window.__mkNavidadAcumCargado) return;
  window.__mkNavidadAcumCargado = true;

  var TAU = Math.PI * 2;

  var CFG = {
    crecimientoSeg: 150, // tiempo hasta el máximo (curva de salida suave)
    refrescoMs: 2000, // cadencia de redibujado mientras crece
    paso: 4, // px entre columnas del perfil
    profundidad: { boton: 2.8, caja: 9, foto: 12 }, // px en el máximo
    relativaMax: 0.16, // la duna nunca supera esta fracción del alto del componente
    margenProteccion: 3, // px de aire entre la duna y el contenido protegido
    ventana: 2, // alto del lienzo en pantallas (la vista queda centrada: ½ de margen a cada lado)
    umbralVentana: 0.15, // se reposiciona al acercarse a este margen (en pantallas)
    dprMax: 1.5,
    seguimientoMs: 700, // redibujado continuo tras una transición/hover o un scroll interno
    // Suelo de nieve al final del documento (profundidad máxima en px según el ancho de la ventana).
    suelo: { escritorio: 36, tablet: 30, movil: 22, inicial: 0.45, margenProteccion: 4 }
  };

  // Componentes reales de la web (inspeccionados en home, catálogo, proyectos, perspectivas y ficha).
  var SEL = {
    foto: '.property-card__image, .proyecto-card__image, .persona-card__photo',
    caja:
      '.article-card, .division-card, .servicio-card, .persona-card, .proyecto-card, .diferenciador-block, ' +
      '.equipo__closing-block, .declaracion__quote, .contact-form, .hero-search__panel, .ficha-asesor',
    boton:
      '.btn, .link--arrow, .hero-search__submit, .hero-search__select, .hero-search__trigger, ' +
      '.prop-buscador__select, .prop-filters__grupo, .hero-contact__button'
  };
  // Botones fijos en la ventana (no pueden dibujarse en el lienzo del documento): lienzo fijo propio.
  var SEL_FIJO = '.floating-contact__button';
  var SEL_TODO = SEL.foto + ', ' + SEL.caja + ', ' + SEL.boton;
  // Contenido que la nieve nunca debe cubrir (además de todo texto): iconos, etiquetas, campos, botones.
  var SEL_PROTEGIDO =
    'svg, input, select, textarea, button, .btn, .link--arrow, [class*="badge"], [class*="__category"], ' +
    '[class*="__type"], [class*="chip"], [class*="__number"], [class*="__tag"], [class*="etiqueta"]';

  var mqMovimiento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var t0 = parseFloat(tag.getAttribute('data-mk-acum-t0')) || 0; // segundos ya acumulados al empezar (vista previa)

  var activo = false;
  var canvas = null;
  var ctx = null;
  var dpr = 1;
  var w = 0;
  var vh = 0;
  var docH = 0;
  var winTop = 0;
  var winH = 0;
  var objetivos = [];
  var proteg = [];
  var inicio = 0;
  var progreso = 0;
  var tempMedir = 0;
  var tempCrecer = 0;
  var rafScroll = 0;
  var rafSeguir = 0;
  var hastaSeguir = 0;
  var observador = null;
  var ids = typeof WeakMap === 'function' ? new WeakMap() : null;
  var contadorIds = 0;
  var fijos = []; // botones fijos: { el, cont, canvas, ctx, o, dpr }
  var observadorFijos = null;
  var suelo = null; // perfil del suelo de nieve al final del documento
  var hayOcultos = false; // hay componentes aún sin revelar (opacidad 0): se vuelven a medir cuando termine su transición

  /* ---------- utilidades ---------- */

  function prng(semilla) {
    var s = semilla >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function idDe(el) {
    var id = ids && ids.get(el);
    if (id === undefined) {
      id = ++contadorIds;
      if (ids) ids.set(el, id);
    }
    return id;
  }

  function px(v, ref) {
    // "28px", "50%", "9999px" → px
    if (!v) return 0;
    var n = parseFloat(v) || 0;
    return /%/.test(v) ? (n / 100) * ref : n;
  }

  function radio(cs, prop, W, H) {
    var partes = String(cs[prop] || '0').split(/\s+/);
    return [px(partes[0], W), px(partes[partes.length > 1 ? 1 : 0], H)];
  }

  /* ---------- progreso (curva de salida suave, persiste en la sesión) ---------- */

  function iniciarReloj() {
    var guardado = 0;
    try {
      guardado = parseFloat(window.sessionStorage.getItem('mkNavidadAcumInicio')) || 0;
    } catch (e) {}
    if (guardado) {
      inicio = guardado;
    } else {
      inicio = Date.now() - t0 * 1000;
      try {
        window.sessionStorage.setItem('mkNavidadAcumInicio', String(inicio));
      } catch (e) {}
    }
  }

  function calcularProgreso() {
    var u = Math.max(0, Math.min(1, (Date.now() - inicio) / 1000 / CFG.crecimientoSeg));
    progreso = 1 - (1 - u) * (1 - u);
    return u;
  }

  /* ---------- medición (al cargar, cambiar de tamaño o de contenido) ---------- */

  function esFijo(el, cache) {
    for (var n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var c = cache.get(n);
      if (c === undefined) {
        var p = window.getComputedStyle(n).position;
        c = p === 'fixed' || p === 'sticky';
        cache.set(n, c);
      }
      if (c) return true;
    }
    return false;
  }

  // Rectángulo (documento) que recorta al componente por contenedores con overflow; detecta scrolls internos.
  function recorteAncestros(el, sy) {
    var rec = null;
    var scroller = false;
    for (var n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var cs = window.getComputedStyle(n);
      var ox = cs.overflowX;
      var oy = cs.overflowY;
      if ((ox === 'visible' || ox === '') && (oy === 'visible' || oy === '')) continue;
      var r = n.getBoundingClientRect();
      var b = { l: r.left, t: r.top + sy, r: r.right, b: r.bottom + sy };
      rec = rec
        ? { l: Math.max(rec.l, b.l), t: Math.max(rec.t, b.t), r: Math.min(rec.r, b.r), b: Math.min(rec.b, b.b) }
        : b;
      if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) scroller = true;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) scroller = true;
    }
    return { rect: rec, scroller: scroller };
  }

  function recolectarProtegido(sy) {
    var out = [];
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return /\S/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var rango = document.createRange();
    var n;
    while ((n = walker.nextNode())) {
      var pe = n.parentElement;
      if (!pe || /^(SCRIPT|STYLE|NOSCRIPT|CANVAS)$/.test(pe.tagName)) continue;
      rango.selectNodeContents(n);
      var rs = rango.getClientRects();
      for (var i = 0; i < rs.length; i++) {
        if (rs[i].width > 0 && rs[i].height > 0) {
          out.push({ el: pe, l: rs[i].left, r: rs[i].right, t: rs[i].top + sy, b: rs[i].bottom + sy });
        }
      }
    }
    var otros = document.querySelectorAll(SEL_PROTEGIDO);
    for (var k = 0; k < otros.length; k++) {
      var el = otros[k];
      if (el.closest('.mk-navidad-acum')) continue;
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.width < 700) {
        out.push({ el: el, l: r.left, r: r.right, t: r.top + sy, b: r.bottom + sy });
      }
    }
    return out;
  }

  function construirObjetivo(el, tipo, sy, cacheFijo, fijo) {
    var r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 14) return null;
    var cs = window.getComputedStyle(el);
    if (cs.display === 'none') return null;
    if (!fijo) {
      if (cs.visibility === 'hidden') return null;
      if (parseFloat(cs.opacity) < 0.05) {
        hayOcultos = true; // p. ej. tarjetas con animación de revelado al hacer scroll
        return null;
      }
      if (esFijo(el, cacheFijo)) return null;
    }
    var W = r.width;
    var H = r.height;
    var bl = parseFloat(cs.borderLeftWidth) || 0;
    var br = parseFloat(cs.borderRightWidth) || 0;
    var bt = parseFloat(cs.borderTopWidth) || 0;
    var bb = parseFloat(cs.borderBottomWidth) || 0;
    // Caja de relleno (dentro del borde): la nieve respeta el borde del componente.
    var x = r.left + bl;
    var cw = W - bl - br;
    var ch = H - bt - bb;
    if (cw < 16 || ch < 10) return null;
    // Radios por esquina, reducidos como hace CSS si no caben, y por el grosor del borde.
    var rad = [
      radio(cs, 'borderTopLeftRadius', W, H),
      radio(cs, 'borderTopRightRadius', W, H),
      radio(cs, 'borderBottomRightRadius', W, H),
      radio(cs, 'borderBottomLeftRadius', W, H)
    ];
    var f = Math.min(
      1,
      W / Math.max(1, rad[0][0] + rad[1][0]),
      W / Math.max(1, rad[3][0] + rad[2][0]),
      H / Math.max(1, rad[0][1] + rad[3][1]),
      H / Math.max(1, rad[1][1] + rad[2][1])
    );
    var inset = [
      [bl, bt],
      [br, bt],
      [br, bb],
      [bl, bb]
    ];
    for (var i = 0; i < 4; i++) {
      rad[i] = [Math.max(0, rad[i][0] * f - inset[i][0]), Math.max(0, rad[i][1] * f - inset[i][1])];
    }
    var rec = recorteAncestros(el, sy);
    var prof = CFG.profundidad[tipo];
    var depth = Math.min(prof, ch * CFG.relativaMax);
    var rnd = prng(idDe(el) * 2654435761);
    // Perfil orgánico: suelo fino continuo + montículos de anchos y alturas desiguales.
    var cols = Math.ceil(cw / CFG.paso) + 1;
    var perfil = new Array(cols);
    var nBultos = Math.max(2, Math.round(cw / 52));
    var bultos = [];
    for (var b = 0; b < nBultos; b++) {
      bultos.push({
        c: rnd() * cw,
        s: Math.min(cw * 0.2, 12 + rnd() * 30),
        a: 0.3 + rnd() * 0.7
      });
    }
    var fase1 = rnd() * TAU;
    var fase2 = rnd() * TAU;
    var maxp = 0;
    for (var j = 0; j < cols; j++) {
      var cx = j * CFG.paso;
      var v = 0.34; // suelo continuo de nieve: nunca queda un borde "pelado"
      for (var q = 0; q < bultos.length; q++) {
        var d = (cx - bultos[q].c) / bultos[q].s;
        v += bultos[q].a * Math.exp(-d * d);
      }
      v *= 1 + 0.07 * Math.sin(cx * 0.21 + fase1) + 0.04 * Math.sin(cx * 0.53 + fase2);
      perfil[j] = v;
      if (v > maxp) maxp = v;
    }
    for (var m = 0; m < cols; m++) perfil[m] /= maxp;
    return {
      el: el,
      tipo: tipo,
      x: x,
      yDoc: r.top + sy + bt,
      cw: cw,
      ch: ch,
      bottomDoc: r.bottom + sy - bb,
      rad: rad,
      depth: depth,
      perfil: perfil,
      cap: null,
      escala: 0.85 + rnd() * 0.15,
      recorte: rec.rect,
      scroller: rec.scroller,
      crudo: { l: r.left, t: r.top + sy, r: r.right, b: r.bottom + sy }
    };
  }

  // Altura máxima de la duna en cada columna: la nieve se hunde alrededor del contenido protegido.
  function calcularTopes(o) {
    var cols = o.perfil.length;
    var cap = new Array(cols);
    for (var i = 0; i < cols; i++) cap[i] = o.depth;
    var bandaTop = o.bottomDoc - o.depth - 2;
    for (var p = 0; p < proteg.length; p++) {
      var P = proteg[p];
      if (P.b < bandaTop || P.t > o.bottomDoc || P.r < o.x || P.l > o.x + o.cw) continue;
      if (P.el === o.el || P.el.contains(o.el)) continue;
      var tope = Math.max(0, o.bottomDoc - P.b - CFG.margenProteccion);
      var i0 = Math.max(0, Math.floor((P.l - CFG.margenProteccion - o.x) / CFG.paso));
      var i1 = Math.min(cols - 1, Math.ceil((P.r + CFG.margenProteccion - o.x) / CFG.paso));
      for (var c = i0; c <= i1; c++) if (tope < cap[c]) cap[c] = tope;
    }
    o.cap = cap;
  }

  function medir() {
    if (!activo) return;
    var sy = window.pageYOffset;
    hayOcultos = false;
    canvas.style.display = 'none'; // la altura del documento se mide sin el lienzo
    w = document.documentElement.clientWidth;
    vh = window.innerHeight;
    docH = Math.max(document.documentElement.scrollHeight, vh);
    canvas.style.display = '';
    proteg = recolectarProtegido(sy);
    var cacheFijo = new Map();
    var lista = [];
    var tipos = ['foto', 'caja', 'boton'];
    var vistos = typeof Set === 'function' ? new Set() : null;
    for (var t = 0; t < tipos.length; t++) {
      var els = document.querySelectorAll(SEL[tipos[t]]);
      for (var i = 0; i < els.length; i++) {
        if (vistos) {
          if (vistos.has(els[i])) continue;
          vistos.add(els[i]);
        }
        var o = construirObjetivo(els[i], tipos[t], sy, cacheFijo);
        if (o) lista.push(o);
      }
    }
    // Contenedores anidados que comparten borde inferior: solo el exterior (sin nieve duplicada).
    var conservar = [];
    for (var a = 0; a < lista.length; a++) {
      var A = lista[a];
      var duplicado = false;
      for (var b = 0; b < lista.length && !duplicado; b++) {
        if (a === b) continue;
        var B = lista[b];
        if (B.el !== A.el && B.el.contains(A.el) && Math.abs(B.bottomDoc - A.bottomDoc) < 6) {
          var solape = Math.min(A.x + A.cw, B.x + B.cw) - Math.max(A.x, B.x);
          if (solape > 0.6 * Math.min(A.cw, B.cw)) duplicado = true;
        }
      }
      if (!duplicado) conservar.push(A);
    }
    objetivos = conservar;
    for (var k = 0; k < objetivos.length; k++) calcularTopes(objetivos[k]);
    construirSuelo(cacheFijo);
    ajustarLienzo(true);
    medirFijos();
    dibujar();
  }

  /* ---------- lienzo anclado al documento ---------- */

  function ajustarLienzo(forzar) {
    var sy = window.pageYOffset;
    var ventanaH = Math.min(docH, Math.round(vh * CFG.ventana));
    var margen = vh * CFG.umbralVentana;
    var bajoTope = winTop > 0 && sy < winTop + margen;
    var sobreTope = winTop + winH < docH && sy + vh > winTop + winH - margen;
    if (!forzar && !bajoTope && !sobreTope && ventanaH === winH) return false;
    winH = ventanaH;
    winTop = Math.max(0, Math.min(docH - winH, Math.round(sy + vh / 2 - winH / 2)));
    var ndpr = Math.min(window.devicePixelRatio || 1, CFG.dprMax);
    dpr = ndpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(winH * dpr);
    canvas.style.top = winTop + 'px';
    canvas.style.width = w + 'px';
    canvas.style.height = winH + 'px';
    return true;
  }

  function rutaRedondeada(c, x, y, W, H, rad) {
    c.beginPath();
    c.moveTo(x + rad[0][0], y);
    c.lineTo(x + W - rad[1][0], y);
    c.ellipse(x + W - rad[1][0], y + rad[1][1], rad[1][0], rad[1][1], 0, -Math.PI / 2, 0);
    c.lineTo(x + W, y + H - rad[2][1]);
    c.ellipse(x + W - rad[2][0], y + H - rad[2][1], rad[2][0], rad[2][1], 0, 0, Math.PI / 2);
    c.lineTo(x + rad[3][0], y + H);
    c.ellipse(x + rad[3][0], y + H - rad[3][1], rad[3][0], rad[3][1], 0, Math.PI / 2, Math.PI);
    c.lineTo(x, y + rad[0][1]);
    c.ellipse(x + rad[0][0], y + rad[0][1], rad[0][0], rad[0][1], 0, Math.PI, Math.PI * 1.5);
    c.closePath();
  }

  // Dibuja la duna de un componente. (ox, oy): origen del lienzo en las coordenadas del objetivo.
  function pintarObjetivo(c, o, ox, oy, alto) {
    var yb = o.bottomDoc - oy; // borde inferior (coordenadas del lienzo)
    if (yb < -4 || yb - o.depth > alto + 4) return;
    var hs = o.depth * progreso * o.escala;
    var cols = o.perfil.length;
    var alt = new Array(cols);
    var hmax = 0;
    for (var k0 = 0; k0 < cols; k0++) {
      var h = o.perfil[k0] * hs;
      if (h > o.cap[k0]) h = o.cap[k0];
      alt[k0] = h;
    }
    // Suaviza un poco el contorno y vuelve a respetar los topes (nunca por encima del contenido).
    for (var s = 1; s < cols - 1; s++) {
      var hv = (alt[s - 1] + 2 * alt[s] + alt[s + 1]) / 4;
      alt[s] = Math.min(hv, o.cap[s]);
      if (alt[s] > hmax) hmax = alt[s];
    }
    if (hmax < 0.45) return;
    var X = o.x - ox;
    c.save();
    rutaRedondeada(c, X, o.yDoc - oy, o.cw, o.ch, o.rad);
    c.clip();
    if (o.recorte) {
      c.beginPath();
      c.rect(o.recorte.l - ox, o.recorte.t - oy, o.recorte.r - o.recorte.l, o.recorte.b - o.recorte.t);
      c.clip();
    }
    c.beginPath();
    c.moveTo(X, yb + 1);
    for (var k = 1; k < cols - 1; k++) c.lineTo(X + k * CFG.paso, yb - alt[k]);
    c.lineTo(X + o.cw, yb + 1);
    c.closePath();
    var g = c.createLinearGradient(0, yb - hmax, 0, yb);
    g.addColorStop(0, 'rgba(255,255,255,0.97)');
    g.addColorStop(1, 'rgba(224,232,243,0.95)'); // volumen muy sutil: base apenas azulada
    c.fillStyle = g;
    c.fill();
    // Cresta: línea clara con una sombra fría casi imperceptible (para que se lea sobre fondos blancos).
    c.beginPath();
    for (var m = 1; m < cols - 1; m++) {
      var cx = X + m * CFG.paso;
      if (m === 1) c.moveTo(cx, yb - alt[m]);
      else c.lineTo(cx, yb - alt[m]);
    }
    c.lineWidth = 0.8;
    c.strokeStyle = 'rgba(140,156,178,0.32)';
    c.stroke();
    c.translate(0, -0.7);
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.stroke();
    c.restore();
  }

  /* ---------- suelo de nieve (límite inferior real del documento) ---------- */

  function hashRuta() {
    var t = String(location.pathname);
    var h = 2166136261;
    for (var i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // Perfil orgánico y suave (0..1): base continua + montículos anchos de alturas desiguales + ondulación lenta.
  function perfilSuelo(rnd, ancho, cols, base, anchoBulto) {
    var n = Math.max(4, Math.round(ancho / 150));
    var bultos = [];
    for (var b = 0; b < n; b++) {
      bultos.push({
        c: rnd() * ancho,
        s: Math.min(ancho * 0.22, anchoBulto * (0.55 + rnd() * 0.9)),
        a: 0.25 + rnd() * 0.75
      });
    }
    var f1 = rnd() * TAU;
    var f2 = rnd() * TAU;
    var perfil = new Array(cols);
    var maxp = 0;
    for (var j = 0; j < cols; j++) {
      var x = j * CFG.paso;
      var v = base;
      for (var q = 0; q < bultos.length; q++) {
        var d = (x - bultos[q].c) / bultos[q].s;
        v += bultos[q].a * Math.exp(-d * d);
      }
      v *= 1 + 0.07 * Math.sin(x * 0.0113 + f1) + 0.04 * Math.sin(x * 0.0271 + f2);
      perfil[j] = v;
      if (v > maxp) maxp = v;
    }
    for (var m = 0; m < cols; m++) perfil[m] /= maxp;
    return perfil;
  }

  function construirSuelo(cacheFijo) {
    var S = CFG.suelo;
    var depth = w >= 1024 ? S.escritorio : w >= 640 ? S.tablet : S.movil;
    var cols = Math.ceil(w / CFG.paso) + 1;
    var rnd = prng(hashRuta() ^ 0x9e3779b9);
    var cap = new Array(cols);
    for (var i = 0; i < cols; i++) cap[i] = depth;
    // La nieve se hunde alrededor de cualquier contenido que llegue a la franja del suelo (nunca lo cubre).
    var banda = docH - depth - 4;
    for (var p = 0; p < proteg.length; p++) {
      var P = proteg[p];
      if (P.b < banda || P.t > docH) continue;
      if (esFijo(P.el, cacheFijo)) continue; // lo fijo (botón flotante) vive por encima, no en el documento
      var tope = Math.max(0, docH - P.b - S.margenProteccion);
      var i0 = Math.max(0, Math.floor((P.l - S.margenProteccion) / CFG.paso));
      var i1 = Math.min(cols - 1, Math.ceil((P.r + S.margenProteccion) / CFG.paso));
      for (var c = i0; c <= i1; c++) if (tope < cap[c]) cap[c] = tope;
    }
    suelo = {
      depth: depth,
      cols: cols,
      atras: perfilSuelo(rnd, w, cols, 0.46, Math.min(120, w * 0.2)), // duna trasera, la más alta
      frente: perfilSuelo(rnd, w, cols, 0.36, Math.min(90, w * 0.16)), // duna delantera, más baja y blanca pura
      cap: cap
    };
  }

  function alturasSuelo(perfil, escala, cap, cols) {
    var alt = new Array(cols);
    for (var i = 0; i < cols; i++) alt[i] = Math.min(perfil[i] * escala, cap[i]);
    for (var pasada = 0; pasada < 2; pasada++) {
      for (var s = 1; s < cols - 1; s++) alt[s] = Math.min((alt[s - 1] + 2 * alt[s] + alt[s + 1]) / 4, cap[s]);
    }
    return alt;
  }

  function dibujarSuelo() {
    if (!suelo) return;
    var yb = docH - winTop; // el límite inferior del documento, en coordenadas del lienzo
    if (yb - suelo.depth > winH + 2) return; // la ventana aún no llega al final del documento
    var g = CFG.suelo.inicial + (1 - CFG.suelo.inicial) * progreso; // ya hay capa al llegar; crece hasta el máximo
    var capas = [
      { perfil: suelo.atras, k: 1, c0: 'rgba(250,251,253,1)', c1: 'rgba(230,236,245,1)', cresta: true },
      { perfil: suelo.frente, k: 0.74, c0: 'rgba(255,255,255,1)', c1: 'rgba(244,247,251,1)', cresta: false }
    ];
    for (var l = 0; l < capas.length; l++) {
      var C = capas[l];
      var alt = alturasSuelo(C.perfil, suelo.depth * g * C.k, suelo.cap, suelo.cols);
      var hmax = 0;
      for (var i = 0; i < suelo.cols; i++) if (alt[i] > hmax) hmax = alt[i];
      if (hmax < 0.5) continue;
      ctx.beginPath();
      ctx.moveTo(0, yb + 1);
      for (var k = 0; k < suelo.cols; k++) ctx.lineTo(Math.min(w, k * CFG.paso), yb - alt[k]);
      ctx.lineTo(w, yb + 1);
      ctx.closePath();
      var gr = ctx.createLinearGradient(0, yb - hmax, 0, yb);
      gr.addColorStop(0, C.c0);
      gr.addColorStop(1, C.c1);
      ctx.fillStyle = gr;
      ctx.fill();
      if (C.cresta) {
        ctx.beginPath();
        for (var m = 0; m < suelo.cols; m++) {
          var cx = Math.min(w, m * CFG.paso);
          if (m === 0) ctx.moveTo(cx, yb - alt[m]);
          else ctx.lineTo(cx, yb - alt[m]);
        }
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = 'rgba(140,156,178,0.30)';
        ctx.stroke();
      }
    }
  }

  /* ---------- botones fijos (flotante «Iniciar conversación») ---------- */

  function crearLienzoFijo() {
    var cv = document.createElement('canvas');
    cv.className = 'mk-navidad-acum-fijo';
    cv.setAttribute('aria-hidden', 'true');
    cv.setAttribute('role', 'presentation');
    var st = cv.style;
    st.position = 'fixed';
    st.margin = '0';
    st.padding = '0';
    st.border = '0';
    st.pointerEvents = 'none';
    st.userSelect = 'none';
    st.contain = 'strict';
    st.zIndex = '151'; // justo por encima del contenedor del botón flotante (150); bajo menús y diálogos (≥ 200)
    document.body.appendChild(cv);
    return cv;
  }

  function quitarFijos() {
    for (var i = 0; i < fijos.length; i++) {
      if (fijos[i].canvas && fijos[i].canvas.parentNode) fijos[i].canvas.parentNode.removeChild(fijos[i].canvas);
    }
    fijos = [];
  }

  function medirFijos() {
    quitarFijos();
    var els = document.querySelectorAll(SEL_FIJO);
    for (var i = 0; i < els.length; i++) {
      var cv = crearLienzoFijo();
      var cx = cv.getContext('2d');
      if (!cx) {
        if (cv.parentNode) cv.parentNode.removeChild(cv);
        continue;
      }
      fijos.push({ el: els[i], cont: els[i].closest('.floating-contact') || els[i], canvas: cv, ctx: cx, o: null, clave: '' });
    }
    dibujarFijos(true);
  }

  // Reposiciona (si hace falta) y vuelve a pintar cada botón fijo; sincroniza opacidad/visibilidad con su contenedor.
  function dibujarFijos(forzar) {
    for (var i = 0; i < fijos.length; i++) {
      var f = fijos[i];
      var cs = window.getComputedStyle(f.cont);
      var visible = cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01;
      f.canvas.style.opacity = cs.opacity;
      f.canvas.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      var r = f.el.getBoundingClientRect();
      var clave = [r.left, r.top, r.width, r.height, window.innerWidth, progreso.toFixed(3)].join('|');
      if (!forzar && clave === f.clave) continue;
      f.clave = clave;
      var o = construirObjetivo(f.el, 'boton', 0, null, true);
      if (!o) {
        f.ctx.clearRect(0, 0, f.canvas.width, f.canvas.height);
        continue;
      }
      o.cap = new Array(o.perfil.length);
      for (var q = 0; q < o.cap.length; q++) o.cap[q] = o.depth;
      var L = Math.floor(r.left);
      var T = Math.floor(r.top);
      var cw = Math.ceil(r.right) - L;
      var ch = Math.ceil(r.bottom) - T;
      var dp = Math.min(window.devicePixelRatio || 1, CFG.dprMax);
      if (f.canvas.width !== Math.round(cw * dp) || f.canvas.height !== Math.round(ch * dp)) {
        f.canvas.width = Math.round(cw * dp);
        f.canvas.height = Math.round(ch * dp);
      }
      f.canvas.style.left = L + 'px';
      f.canvas.style.top = T + 'px';
      f.canvas.style.width = cw + 'px';
      f.canvas.style.height = ch + 'px';
      f.ctx.setTransform(dp, 0, 0, dp, 0, 0);
      f.ctx.clearRect(0, 0, cw, ch);
      if (progreso < 0.01) continue;
      pintarObjetivo(f.ctx, o, L, T, ch);
    }
  }

  function dibujar() {
    if (!activo || !ctx) return;
    calcularProgreso();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, winH);
    if (progreso >= 0.01) {
      for (var i = 0; i < objetivos.length; i++) pintarObjetivo(ctx, objetivos[i], 0, winTop, winH);
    }
    dibujarSuelo();
    dibujarFijos(false);
  }

  /* ---------- crecimiento, seguimiento y eventos ---------- */

  function programarCrecimiento() {
    window.clearTimeout(tempCrecer);
    if (!activo || document.hidden) return;
    var u = calcularProgreso();
    if (u >= 1) return;
    tempCrecer = window.setTimeout(function () {
      dibujar();
      programarCrecimiento();
    }, CFG.refrescoMs);
  }

  // Remedición ligera (solo posiciones) mientras dura una transición/hover o un scroll interno.
  function remedirPosiciones() {
    var sy = window.pageYOffset;
    for (var i = 0; i < objetivos.length; i++) {
      var o = objetivos[i];
      var r = o.el.getBoundingClientRect();
      var dx = r.left - o.crudo.l;
      var dy = r.top + sy - o.crudo.t;
      if (Math.abs(r.width - (o.crudo.r - o.crudo.l)) > 1 || Math.abs(r.height - (o.crudo.b - o.crudo.t)) > 1) {
        // Cambió de tamaño (p. ej. escala): se recalcula completo en la próxima medición.
        programarMedicion(60);
        continue;
      }
      if (dx || dy) {
        o.x += dx;
        o.yDoc += dy;
        o.bottomDoc += dy;
        o.crudo.l += dx;
        o.crudo.r += dx;
        o.crudo.t += dy;
        o.crudo.b += dy;
        if (o.recorte && o.scroller) {
          var rc = recorteAncestros(o.el, sy);
          o.recorte = rc.rect;
        }
      }
    }
  }

  function seguir() {
    rafSeguir = 0;
    if (!activo || document.hidden) return;
    remedirPosiciones();
    dibujar();
    if (Date.now() < hastaSeguir) rafSeguir = window.requestAnimationFrame(seguir);
  }

  function pedirSeguimiento() {
    hastaSeguir = Date.now() + CFG.seguimientoMs;
    if (!rafSeguir && activo && !document.hidden) rafSeguir = window.requestAnimationFrame(seguir);
  }

  function programarMedicion(ms) {
    window.clearTimeout(tempMedir);
    tempMedir = window.setTimeout(medir, ms === undefined ? 180 : ms);
  }

  function alScroll(e) {
    if (!activo) return;
    if (e.target !== document && e.target !== document.documentElement && e.target !== document.body) {
      // scroll interno (carrusel, lista): sus componentes se desplazan con él.
      if (e.target.closest && e.target.closest(SEL_TODO)) return;
      pedirSeguimiento();
      return;
    }
    if (rafScroll) return;
    rafScroll = window.requestAnimationFrame(function () {
      rafScroll = 0;
      if (ajustarLienzo(false)) dibujar();
      else if (fijos.length) dibujarFijos(false); // el botón fijo no se mueve con el scroll: solo se comprueba
    });
  }

  function alTransicion(e) {
    var t = e.target;
    if (!activo || !t || !t.closest) return;
    if (!t.closest(SEL_TODO)) {
      // aparición/desaparición del botón flotante (fundido): se sigue su posición y opacidad
      if (fijos.length && t.closest('.floating-contact')) pedirSeguimiento();
      return;
    }
    // Al terminar el revelado de un componente (opacidad 0 → 1) hay que medirlo por primera vez.
    if (hayOcultos && (e.type === 'transitionend' || e.type === 'animationend')) programarMedicion(120);
    pedirSeguimiento();
  }

  function alInteractuar() {
    programarMedicion(260); // filtros, desplegables, formularios: el contenido pudo cambiar
  }

  function alVisibilidad() {
    if (document.hidden) {
      window.clearTimeout(tempCrecer);
    } else {
      dibujar();
      programarCrecimiento();
    }
  }

  function iniciar() {
    if (activo) return;
    canvas = document.createElement('canvas');
    canvas.className = 'mk-navidad-acum';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('role', 'presentation');
    var s = canvas.style;
    s.position = 'absolute';
    s.left = '0';
    s.top = '0';
    s.margin = '0';
    s.padding = '0';
    s.border = '0';
    s.pointerEvents = 'none';
    s.userSelect = 'none';
    s.zIndex = '49'; // bajo la nieve que cae (50) y bajo el header y los menús (≥ 90)
    s.contain = 'strict';
    ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas = null;
      return;
    }
    document.body.appendChild(canvas);
    activo = true;
    iniciarReloj();
    window.addEventListener('resize', programarMedicion.bind(null, 220));
    window.addEventListener('load', programarMedicion.bind(null, 120));
    document.addEventListener('scroll', alScroll, { capture: true, passive: true });
    document.addEventListener('visibilitychange', alVisibilidad);
    ['transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend'].forEach(function (n) {
      document.addEventListener(n, alTransicion, { capture: true, passive: true });
    });
    ['click', 'change', 'input', 'toggle'].forEach(function (n) {
      document.addEventListener(n, alInteractuar, { capture: true, passive: true });
    });
    if (typeof ResizeObserver === 'function') {
      var primero = true;
      observador = new ResizeObserver(function () {
        if (primero) {
          primero = false;
          return;
        }
        programarMedicion(200);
      });
      observador.observe(document.body);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { programarMedicion(60); });
    if (typeof MutationObserver === 'function') {
      // el botón flotante cambia de estado con clases/atributos (p. ej. aparece al salir el del hero de la vista)
      observadorFijos = new MutationObserver(pedirSeguimiento);
      var conts = document.querySelectorAll('.floating-contact');
      for (var q = 0; q < conts.length; q++) {
        observadorFijos.observe(conts[q], { attributes: true, attributeFilter: ['class', 'style', 'inert', 'aria-hidden'] });
      }
    }
    medir();
    programarCrecimiento();
  }

  function detener() {
    if (!activo) return;
    activo = false;
    window.clearTimeout(tempMedir);
    window.clearTimeout(tempCrecer);
    if (rafScroll) window.cancelAnimationFrame(rafScroll);
    if (rafSeguir) window.cancelAnimationFrame(rafSeguir);
    rafScroll = rafSeguir = 0;
    if (observador) observador.disconnect();
    observador = null;
    if (observadorFijos) observadorFijos.disconnect();
    observadorFijos = null;
    quitarFijos();
    suelo = null;
    document.removeEventListener('scroll', alScroll, true);
    document.removeEventListener('visibilitychange', alVisibilidad);
    ['transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend'].forEach(function (n) {
      document.removeEventListener(n, alTransicion, true);
    });
    ['click', 'change', 'input', 'toggle'].forEach(function (n) {
      document.removeEventListener(n, alInteractuar, true);
    });
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas = null;
    ctx = null;
    objetivos = [];
    proteg = [];
  }

  function alCambiarMovimiento() {
    if (mqMovimiento && mqMovimiento.matches) detener();
    else iniciar();
  }

  if (mqMovimiento) {
    if (mqMovimiento.addEventListener) mqMovimiento.addEventListener('change', alCambiarMovimiento);
    else if (mqMovimiento.addListener) mqMovimiento.addListener(alCambiarMovimiento);
  }
  if (!(mqMovimiento && mqMovimiento.matches)) {
    if (document.readyState === 'complete') iniciar();
    else window.addEventListener('load', function () { iniciar(); }, { once: true });
  }
})();
