/*!
 * MAKOM CAPITAL GROUP — Modo Navidad Premium 2026 (vista previa)
 *
 * Capa puramente decorativa: nieve ambiental muy sutil y, opcionalmente, destellos champán
 * esporádicos en los márgenes de las secciones oscuras. No toca el DOM de la página (solo añade
 * un <canvas> propio al final de <body>), no lee ni cambia textos, enlaces, formularios ni datos.
 *
 * Modo: lo fija el atributo data-mk-navidad de la etiqueta <script> que carga este archivo
 * (la inyecta el build a partir de navidad/navidad.config.json; nunca está en el HTML fuente).
 *   "off"                → este archivo ni siquiera se carga; si se cargara, no hace nada.
 *   "snow"               → solo nieve.
 *   "snow-and-sparkles"  → nieve + destellos.
 *
 * Sin dependencias, sin peticiones de red, sin controles visibles. Se pausa con la pestaña oculta
 * y no arranca con prefers-reduced-motion: reduce.
 */
(function () {
  'use strict';

  var tag = document.currentScript;
  var modo = tag && tag.getAttribute('data-mk-navidad');
  if (modo !== 'snow' && modo !== 'snow-and-sparkles') return; // "off", ausente o desconocido: inerte
  if (window.__mkNavidadCargado) return; // una sola instancia por página
  window.__mkNavidadCargado = true;

  var conDestellos = modo === 'snow-and-sparkles';
  var TAU = Math.PI * 2;

  // Todos los números de la receta están aquí para poder afinarlos tras la aprobación visual.
  var CFG = {
    intervaloMs: 31, // 30 fps
    dprMax: 1.5, // los copos son diminutos: más resolución solo costaría CPU
    nieve: {
      densidadEscritorio: 42, // copos por cada 1280×720 px
      densidadMovil: 19,
      minimo: 10,
      maximo: 56,
      radio: [0.55, 2.0], // px (finos; la mayoría de los copos cerca del mínimo)
      velocidad: [16, 46], // px/s (los copos más grandes caen un poco más rápido)
      opacidad: [0.22, 0.7],
      derivaAmp: [6, 22], // px de balanceo lateral
      derivaFrec: [0.25, 0.7], // rad/s
      vientoAmp: 5, // px/s, oscilación global muy lenta
      vientoFrec: 0.09
    },
    // V2 (vista previa): +60 % de copos y mezcla de tamaños. Diámetros: 1–2 px (mayoría), 3–4 px (algunos), hasta 5 px (muy pocos).
    // Los destellos y el halo sobre fondos claros no cambian respecto a V1.
    nieveV2: {
      densidadEscritorio: 67, // V1: 42
      densidadMovil: 30, // V1: 19
      minimo: 16, // V1: 10
      maximo: 90, // V1: 56
      clases: [
        { p: 0.68, radio: [0.5, 1.0], velocidad: [14, 30], opacidad: [0.25, 0.5], deriva: [6, 16] }, // pequeños
        { p: 0.27, radio: [1.5, 2.0], velocidad: [24, 40], opacidad: [0.45, 0.68], deriva: [8, 20] }, // medianos
        { p: 0.05, radio: [2.25, 2.5], velocidad: [34, 50], opacidad: [0.55, 0.75], deriva: [10, 24] } // grandes (muy pocos)
      ],
      derivaFrec: [0.25, 0.65],
      vientoAmp: 4,
      vientoFrec: 0.09,
      haloMax: 0.3 // tope del halo gris (V1 llegaba a 0,35): no se intensifica con los copos más opacos
    },
    // V3 (propuesta vigente): nevada reconocible a primera vista en escritorio y móvil, aún lenta y elegante.
    // Más copos que V2 (+~30 %), más variedad de tamaño (hasta ~6 px, pocos), más opacidad y profundidad
    // (los grandes son más suaves y caen más rápido). Sobre fondos claros el copo se pinta en blanco hielo
    // con borde azulado muy fino (sin halo gris); sobre fondos oscuros, blanco puro.
    nieveV3: {
      densidadEscritorio: 84,
      densidadMovil: 70,
      minimo: 24,
      maximo: 118,
      clases: [
        { p: 0.56, radio: [0.65, 1.1], velocidad: [14, 28], opacidad: [0.38, 0.62], deriva: [6, 16] },
        { p: 0.35, radio: [1.4, 2.1], velocidad: [22, 38], opacidad: [0.58, 0.82], deriva: [8, 20] },
        { p: 0.09, radio: [2.3, 3.0], velocidad: [32, 50], opacidad: [0.7, 0.9], deriva: [10, 24] }
      ],
      derivaFrec: [0.25, 0.65],
      vientoAmp: 4,
      vientoFrec: 0.09
    },
    destellos: {
      maxEscritorio: 5,
      maxMovil: 3,
      cadaEscritorio: [1.3, 3.2], // s entre apariciones
      cadaMovil: [2.2, 4.8],
      vida: [4.5, 7.5], // s (entrada y salida graduales)
      radio: [5, 10], // px del resplandor
      pico: [0.26, 0.48], // opacidad máxima: muy tenue
      margen: 0.08, // fracción del ancho de la sección que cuenta como "margen"
      margenMax: 110 // px
    }
  };

  // Receta de nieve: "v3" (vigente, por defecto), "v2" o "v1" (anteriores, solo para comparar en la vista previa).
  var receta = tag.getAttribute('data-mk-receta');
  receta = receta === 'v1' || receta === 'v2' ? receta : 'v3';
  var v2 = receta === 'v2';
  var v3 = receta === 'v3';
  var NIEVE = v3 ? CFG.nieveV3 : v2 ? CFG.nieveV2 : CFG.nieve;

  // PRNG con semilla opcional (solo la vista previa la usa, para capturas comparables).
  var semilla = parseInt(tag.getAttribute('data-mk-semilla'), 10);
  var rand = Math.random;
  if (!isNaN(semilla)) {
    var s = semilla >>> 0;
    rand = function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function entre(par) {
    return par[0] + rand() * (par[1] - par[0]);
  }

  var mqMovimiento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqMovil = window.matchMedia ? window.matchMedia('(max-width: 767px), (pointer: coarse)') : null;

  var canvas = null;
  var ctx = null;
  var activo = false;
  var raf = 0;
  var ultimo = 0;
  var reloj = 0; // tiempo acumulado (s), solo avanza con la animación corriendo
  var w = 0;
  var h = 0;
  var dpr = 1;
  var movil = false;
  var copos = [];
  var destellos = [];
  var oscuras = [];
  var proximoDestello = 0;
  var tempResize = 0;

  /* ---------- Nieve ---------- */

  function nuevoCopoV2(inicial) {
    var N = NIEVE;
    var u = rand();
    var cl = u < N.clases[0].p ? N.clases[0] : u < N.clases[0].p + N.clases[1].p ? N.clases[1] : N.clases[2];
    var r = entre(cl.radio);
    return {
      x0: rand() * w,
      y: inicial ? rand() * h : -r * 2 - rand() * 40,
      r: r,
      vy: entre(cl.velocidad),
      vx: (rand() - 0.5) * 5,
      a: entre(cl.opacidad),
      amp: entre(cl.deriva),
      frec: entre(N.derivaFrec),
      fase: rand() * TAU
    };
  }

  function nuevoCopo(inicial) {
    if (v2 || v3) return nuevoCopoV2(inicial);
    var N = NIEVE;
    var prof = Math.pow(rand(), 2.2); // 0..1 sesgado a copos pequeños
    var r = N.radio[0] + prof * (N.radio[1] - N.radio[0]);
    return {
      x0: rand() * w,
      y: inicial ? rand() * h : -r * 2 - rand() * 40,
      r: r,
      vy: N.velocidad[0] + prof * (N.velocidad[1] - N.velocidad[0]) * 0.8 + rand() * 7,
      vx: (rand() - 0.5) * 6,
      a: N.opacidad[0] + prof * (N.opacidad[1] - N.opacidad[0]) * 0.8 + rand() * 0.1,
      amp: entre(N.derivaAmp),
      frec: entre(N.derivaFrec),
      fase: rand() * TAU
    };
  }

  function cantidadObjetivo() {
    var N = NIEVE;
    var base = (w * h) / (1280 * 720) * (movil ? N.densidadMovil : N.densidadEscritorio);
    return Math.max(N.minimo, Math.min(N.maximo, Math.round(base)));
  }

  function ajustarCantidad() {
    var n = cantidadObjetivo();
    while (copos.length < n) copos.push(nuevoCopo(true));
    if (copos.length > n) copos.length = n;
  }

  function dibujarNieve(dt) {
    var N = NIEVE;
    var viento = Math.sin(reloj * N.vientoFrec) * N.vientoAmp;
    for (var i = 0; i < copos.length; i++) {
      var c = copos[i];
      c.y += c.vy * dt;
      c.x0 += (c.vx + viento) * dt;
      if (c.x0 < -30) c.x0 += w + 60;
      else if (c.x0 > w + 30) c.x0 -= w + 60;
      if (c.y > h + 6) {
        copos[i] = c = nuevoCopo(false);
      }
      var x = c.x0 + Math.sin(reloj * c.frec + c.fase) * c.amp;
      if (v3) {
        dibujarCopoV3(x, c);
        continue;
      }
      // Halo apenas perceptible: el copo blanco sigue leyéndose sobre fondos claros sin volverse gris.
      ctx.fillStyle = 'rgba(120,130,145,' + (v2 ? Math.min(N.haloMax, c.a * 0.5) : Math.min(0.45, c.a * 0.5)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, c.y, c.r + 0.9, 0, TAU);
      ctx.fill();
      if (v2 && c.r >= 1.4) {
        // Los copos medianos y grandes tienen el borde suave: se distinguen sin parecer bolas.
        var g = ctx.createRadialGradient(x, c.y, 0, x, c.y, c.r);
        g.addColorStop(0, 'rgba(255,255,255,' + c.a.toFixed(3) + ')');
        g.addColorStop(0.6, 'rgba(255,255,255,' + (c.a * 0.85).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,255,255,' + (c.a * 0.25).toFixed(3) + ')');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,' + c.a.toFixed(3) + ')';
      }
      ctx.beginPath();
      ctx.arc(x, c.y, c.r, 0, TAU);
      ctx.fill();
    }
  }

  // V3: el aspecto del copo se adapta al fondo (claro u oscuro) con una transición suave en los límites de sección.
  function mezcla(a, b, t) {
    return Math.round(a + (b - a) * t);
  }

  function dibujarCopoV3(x, c) {
    var oscuro = oscuridad(x, c.y); // 1 = sobre fondo oscuro, 0 = sobre fondo claro
    var L = 1 - oscuro;
    var a = c.a;
    if (c.r < 1.3) {
      // Copos pequeños: punto limpio (blanco sobre oscuro; azul hielo, más opaco, sobre claro).
      ctx.fillStyle =
        'rgba(' + mezcla(255, 170, L * 0.9) + ',' + mezcla(255, 194, L * 0.9) + ',' + mezcla(255, 228, L * 0.9) + ',' +
        Math.min(0.95, a * (1 + 0.55 * L)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, c.y, c.r + 0.3 * L, 0, TAU);
      ctx.fill();
      return;
    }
    // Medianos y grandes. Sobre oscuro: blanco con borde suave. Sobre claro: cuerpo sólido blanco hielo con la luz
    // algo desplazada y el borde azulado más hondo (volumen de copo, no de burbuja); sin halo gris.
    var rad = c.r + 0.5 * L;
    var g = ctx.createRadialGradient(x - 0.28 * rad * L, c.y - 0.28 * rad * L, 0, x, c.y, rad);
    g.addColorStop(0, 'rgba(255,255,255,' + Math.min(1, a * (1 + 0.15 * L)).toFixed(3) + ')');
    g.addColorStop(0.55, 'rgba(' + mezcla(255, 218, L) + ',' + mezcla(255, 230, L) + ',' + mezcla(255, 247, L) + ',' + Math.min(1, a * (0.95 + 0.1 * L)).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + mezcla(255, 158, L) + ',' + mezcla(255, 184, L) + ',' + mezcla(255, 220, L) + ',' + Math.min(0.92, a * (0.1 + 0.85 * L)).toFixed(3) + ')');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, c.y, rad, 0, TAU);
    ctx.fill();
  }

  /* ---------- Destellos champán (márgenes de secciones oscuras) ---------- */

  var fondosOscuros = []; // elementos de fondo oscuro (secciones y tarjetas oscuras): para el aspecto adaptativo (V3)
  var rectsOscuros = []; // [arriba, abajo, izquierda, derecha] en coordenadas de ventana, por fotograma

  function actualizarRectsOscuros() {
    rectsOscuros.length = 0;
    for (var i = 0; i < fondosOscuros.length; i++) {
      var r = fondosOscuros[i].getBoundingClientRect();
      if (r.bottom > 0 && r.top < h && r.right > 0 && r.left < w) rectsOscuros.push(r.top, r.bottom, r.left, r.right);
    }
  }

  function oscuridad(x, y) {
    var k = 0;
    for (var i = 0; i < rectsOscuros.length; i += 4) {
      if (x < rectsOscuros[i + 2] || x > rectsOscuros[i + 3]) continue;
      var d = Math.min(y - rectsOscuros[i], rectsOscuros[i + 1] - y);
      if (d > 0) {
        var v = d >= 18 ? 1 : d / 18;
        if (v > k) k = v;
        if (k === 1) break;
      }
    }
    return k;
  }

  function esOscuro(el) {
    var m = /rgba?\(([^)]+)\)/.exec(window.getComputedStyle(el).backgroundColor || '');
    if (!m) return false;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
    var alfa = p.length > 3 ? p[3] : 1;
    if (alfa < 0.6) return false;
    return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 < 0.2;
  }

  function medirOscuras() {
    oscuras = [];
    fondosOscuros = [];
    var lista = document.querySelectorAll('section, footer, .hero');
    for (var i = 0; i < lista.length; i++) {
      if (esOscuro(lista[i])) {
        oscuras.push(lista[i]);
        fondosOscuros.push(lista[i]);
      }
    }
    if (v3) {
      var tarjetas = document.querySelectorAll('[class*="--dark"]');
      for (var j = 0; j < tarjetas.length; j++) if (esOscuro(tarjetas[j])) fondosOscuros.push(tarjetas[j]);
    }
  }

  function crearDestello() {
    var D = CFG.destellos;
    var tramos = [];
    var total = 0;
    for (var i = 0; i < oscuras.length; i++) {
      var r = oscuras[i].getBoundingClientRect();
      var arriba = Math.max(r.top, 28);
      var abajo = Math.min(r.bottom, h - 28);
      if (abajo - arriba < 80 || r.width < 260) continue;
      tramos.push({ r: r, arriba: arriba, abajo: abajo });
      total += abajo - arriba;
    }
    if (!tramos.length) return;
    var punto = rand() * total;
    var t = tramos[0];
    for (var j = 0; j < tramos.length; j++) {
      if (punto < tramos[j].abajo - tramos[j].arriba) {
        t = tramos[j];
        break;
      }
      punto -= tramos[j].abajo - tramos[j].arriba;
    }
    var banda = Math.max(24, Math.min(t.r.width * D.margen, D.margenMax));
    var x = rand() < 0.5 ? t.r.left + 8 + rand() * (banda - 8) : t.r.right - 8 - rand() * (banda - 8);
    x = Math.max(8, Math.min(w - 8, x));
    destellos.push({
      x: x,
      yDoc: t.arriba + rand() * (t.abajo - t.arriba) + window.pageYOffset,
      rad: entre(D.radio),
      pico: entre(D.pico),
      vida: entre(D.vida),
      edad: 0
    });
  }

  function dibujarDestellos(dt) {
    var D = CFG.destellos;
    var sy = window.pageYOffset;
    proximoDestello -= dt;
    if (proximoDestello <= 0) {
      if (destellos.length < (movil ? D.maxMovil : D.maxEscritorio)) crearDestello();
      proximoDestello = entre(movil ? D.cadaMovil : D.cadaEscritorio);
    }
    for (var i = destellos.length - 1; i >= 0; i--) {
      var d = destellos[i];
      d.edad += dt;
      if (d.edad >= d.vida) {
        destellos.splice(i, 1);
        continue;
      }
      var y = d.yDoc - sy;
      if (y < -20 || y > h + 20) continue; // sigue envejeciendo fuera de pantalla
      var e = Math.sin(Math.PI * (d.edad / d.vida));
      var a = d.pico * e * e; // entrada y salida suaves, sin parpadeo
      var g = ctx.createRadialGradient(d.x, y, 0, d.x, y, d.rad);
      g.addColorStop(0, 'rgba(252,241,216,' + a.toFixed(3) + ')');
      g.addColorStop(0.16, 'rgba(240,221,176,' + (a * 0.6).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(228,203,146,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(d.x, y, d.rad, 0, TAU);
      ctx.fill();
    }
  }

  /* ---------- Ciclo de vida ---------- */

  function cuadro(ts) {
    raf = 0;
    if (!activo || document.hidden) return;
    raf = window.requestAnimationFrame(cuadro);
    if (ultimo && ts - ultimo < CFG.intervaloMs) return; // ~30 fps: la caída es lenta, 60 fps no aporta nada
    var dt = ultimo ? Math.min((ts - ultimo) / 1000, 0.1) : 1 / 60;
    ultimo = ts;
    reloj += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (v3) actualizarRectsOscuros();
    dibujarNieve(dt);
    if (conDestellos) dibujarDestellos(dt);
  }

  function reanudar() {
    ultimo = 0;
    if (activo && !raf && !document.hidden) raf = window.requestAnimationFrame(cuadro);
  }

  function pausar() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  }

  function medirLienzo() {
    movil = !!(mqMovil && mqMovil.matches);
    var nw = document.documentElement.clientWidth || window.innerWidth;
    var nh = window.innerHeight;
    var ndpr = Math.min(window.devicePixelRatio || 1, CFG.dprMax);
    if (nw === w && nh === h && ndpr === dpr) return;
    var kx = w ? nw / w : 1;
    var ky = h ? nh / h : 1;
    w = nw;
    h = nh;
    dpr = ndpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    for (var i = 0; i < copos.length; i++) {
      copos[i].x0 *= kx;
      copos[i].y *= ky;
    }
    ajustarCantidad();
  }

  function alCambiarTamano() {
    window.clearTimeout(tempResize);
    tempResize = window.setTimeout(function () {
      if (!activo) return;
      medirLienzo();
      if (conDestellos || v3) medirOscuras();
    }, 180);
  }

  function alCambiarVisibilidad() {
    if (document.hidden) pausar();
    else reanudar();
  }

  function alCargar() {
    if (activo && (conDestellos || v3)) medirOscuras();
  }

  function iniciar() {
    if (activo) return;
    canvas = document.createElement('canvas');
    canvas.className = 'mk-navidad-capa';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('role', 'presentation');
    canvas.setAttribute('data-mk-navidad-modo', modo);
    canvas.setAttribute('data-mk-navidad-receta', receta);
    ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas = null;
      return;
    }
    document.body.appendChild(canvas);
    activo = true;
    w = 0;
    h = 0;
    copos = [];
    destellos = [];
    reloj = 0;
    proximoDestello = 1.5;
    medirLienzo();
    if (conDestellos || v3) {
      medirOscuras();
      window.addEventListener('load', alCargar);
    }
    window.addEventListener('resize', alCambiarTamano);
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    reanudar();
  }

  function detener() {
    if (!activo) return;
    activo = false;
    pausar();
    window.clearTimeout(tempResize);
    window.removeEventListener('resize', alCambiarTamano);
    window.removeEventListener('load', alCargar);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas = null;
    ctx = null;
    copos = [];
    destellos = [];
    oscuras = [];
    fondosOscuros = [];
    rectsOscuros.length = 0;
  }

  function alCambiarMovimiento() {
    if (mqMovimiento && mqMovimiento.matches) detener();
    else iniciar();
  }

  // Con "reducir movimiento" no se dibuja nada; si la preferencia cambia en caliente, se adapta.
  if (mqMovimiento) {
    if (mqMovimiento.addEventListener) mqMovimiento.addEventListener('change', alCambiarMovimiento);
    else if (mqMovimiento.addListener) mqMovimiento.addListener(alCambiarMovimiento);
  }
  if (!(mqMovimiento && mqMovimiento.matches)) iniciar();
})();
