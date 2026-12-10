/*!
 * MAKOM CAPITAL GROUP — Modo Navidad Premium 2026 · variante «MAKOM Holiday Drones»
 *
 * Una pequeña formación de drones luminosos, vista a lo lejos sobre el cielo nocturno del hero de la página
 * principal (ES/EN). Reproduce la estructura del logotipo horizontal de MAKOM, sustituyendo «MAKOM CAPITAL GROUP»
 * por el saludo:
 *
 *      [símbolo]   FELICES            (EN: SEASON’S)
 *                  FIESTAS            (EN: GREETINGS)
 *
 *  - Se construye de izquierda a derecha como una única formación: primero se forma el símbolo y, mientras
 *    permanece visible, los drones siguen formando las dos líneas de texto hacia la derecha. Al terminar, toda la
 *    composición permanece visible a la vez unos segundos y se desvanece gradualmente. Una sola vez, sin bucle ni
 *    reinicio por scroll; al terminar retira su lienzo y sus listeners.
 *  - El símbolo usa la geometría exacta de assets/logos/makom-capital-group-symbol-negativo.svg (cuatro polilíneas,
 *    trazo 12,88, la esquina superior izquierda en terracota #B5472A): cada dron es un punto de las filas que
 *    rellenan el trazo; no hay líneas sólidas ni un cuadrado cerrado. El bloque de texto tiene la altura del símbolo
 *    (línea superior alineada con su borde superior y línea inferior con el inferior) y la separación del logotipo.
 *  - Módulo independiente y opcional: solo lo carga la vista previa B, o el build cuando
 *    navidad/drones/drones.config.json tiene "drones": true (o NAVIDAD_DRONES=1) y el Modo Navidad no es «off».
 *    Solo se inyecta en las dos páginas principales. No toca la nieve, los destellos ni la acumulación.
 *  - Las letras son puntos individuales (no hay texto sólido ni filtros de brillo): trazos finos muestreados a paso
 *    fijo a partir de una tipografía de línea propia (mayúsculas).
 *  - Anclado al hero: un único <canvas> absoluto en las coordenadas del documento, del tamaño del hueco de cielo
 *    libre; se desplaza y desaparece con el hero. Pointer-events: none, aria-hidden, sin cambiar el layout.
 *  - El hueco se calcula con la geometría real: a la derecha de la punta de la torre (proyectada desde la
 *    fotografía), bajo la cabecera/logo, por encima del skyline y sin tocar ningún contenido del hero (24 px de
 *    aire). Si la composición no cabe con un tamaño legible, no se dibuja nada.
 *  - prefers-reduced-motion: reduce → nada. Pestaña oculta o hero fuera de la vista → el tiempo no avanza.
 *
 * API de revisión (consola, sin controles en la web): MakomHolidayDrones.replay() · .geometria() · .estado()
 */
(function () {
  'use strict';

  var tag = document.currentScript;
  if (!tag || !tag.hasAttribute('data-mk-drones')) return;
  if (window.MakomHolidayDrones) return;

  var CFG = {
    zIndex: 48, // bajo la acumulación (49), la nieve que cae (50) y la cabecera/menús (≥ 90)
    retardoInicioMs: 1000, // desde que el hero está cargado
    pasoPuntos: 2.0, // unidades de la tipografía entre dos drones consecutivos (= 4 px a escala máxima)
    pasoSimbolo: 1.98875, // ídem para el símbolo: 3,98 px a escala máxima, el mismo paso que el show aprobado (128 drones)
    escalaMax: 2.0, // px por unidad: la formación se mantiene pequeña y distante
    escalaMin: 1.28, // por debajo, los puntos quedan a menos de 2,6 px y las letras dejan de leerse
    aire: 24, // px de separación respecto a cualquier contenido del hero
    margenCabecera: 16,
    // Cielo libre en coordenadas de la fotografía (1535 × 1024): a la derecha de la punta de la torre
    // (527, 180) y por encima del skyline (≈ y 420).
    cielo: { x0: 640, y0: 50, x1: 1535, y1: 380 },
    // Toda la coreografía se acerca a la torre (misma altura): hasta 50 px a la izquierda, sin que el borde
    // izquierdo de la formación quede a menos de 72 px de la punta/antena.
    torre: { x: 527, y: 180 },
    desplazar: 50,
    separaTorre: 72,
    // Estructura del logotipo horizontal: el bloque de texto (cap 16 + interlínea 22,5 = 38,5 unidades) tiene la
    // altura del símbolo; la separación símbolo–texto es el 26 % del lado del símbolo (28 % en el logotipo).
    logo: { interlinea: 22.5, separacion: 0.26, margenPx: 3 },
    fps: 40,
    dprMax: 2,
    // Línea de tiempo (s): el símbolo se forma primero (0,1–4,8 s) y el texto avanza hacia la derecha (2,0–8,9 s);
    // toda la composición queda formada y quieta ≥ 3,7 s; salida gradual hasta ≈ 15,1 s.
    t: { simbolo: { entra0: 0.1, span: 0.7, ruido: 0.3 }, texto: { entra0: 2.0, span: 2.9, ruido: 0.35 }, espera: [1.2, 1.6], moverDur: [1.5, 2.1], salir0: [12.6, 13.4], salirDur: [1.2, 1.7] },
    alfa: { tenue: [0.2, 0.34], formado: [0.88, 1] },
    // Solo español: letras algo más anchas (las estrechas F, E y L ganan un 20 %) y un 28 % más de espacio entre
    // caracteres. La versión inglesa usa la tipografía base sin cambios.
    es: { ancho: { F: 1.2, E: 1.2, L: 1.2, T: 1.1, C: 1.1, S: 1.1, A: 1.06 }, espaciado: 1.28 }
  };

  // Símbolo oficial de MAKOM: copia literal de assets/logos/makom-capital-group-symbol-negativo.svg
  // (viewBox -4.4 3.6 168.8 168.8; cuatro polilíneas de trazo 12,88 con remate cuadrado; c = 1 → terracota #B5472A)
  var SIMBOLO = {
    trazo: 12.88,
    centro: [80, 88],
    mitad: 70.84, // (128,8 de lado entre ejes + 12,88 de trazo) / 2
    esquinas: [
      { v: [[61.6, 23.6], [15.6, 23.6], [15.6, 69.6]], c: 1 },
      { v: [[98.4, 23.6], [144.4, 23.6], [144.4, 69.6]], c: 0 },
      { v: [[15.6, 106.4], [15.6, 152.4], [61.6, 152.4]], c: 0 },
      { v: [[144.4, 106.4], [144.4, 152.4], [98.4, 152.4]], c: 0 }
    ]
  };

  var CONTENIDO = ['.hero__eyebrow-rule', '.hero__tagline', '.hero__headline', '.hero__subheadline', '.hero__actions', '.hero__search', '.hero__scroll-indicator'];
  var mqMovimiento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mapaLetras = null;
  var mapaLetrasEs = null;
  var sesion = null; // reproducción en curso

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
  function entre(r, a, b) {
    return a + (b - a) * r();
  }
  function acota(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function suave(u) {
    u = acota(u, 0, 1);
    return u * u * (3 - 2 * u);
  }
  function suavisimo(u) {
    u = acota(u, 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  /* ---------- tipografía de línea (unidades: ascendente/mayúscula 16, altura de x 10, descendente −6) ---------- */

  function arco(cx, cy, rx, ry, a0, a1) {
    var pts = [];
    var n = Math.max(8, Math.round(Math.abs(a1 - a0) / 8));
    for (var i = 0; i <= n; i++) {
      var a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
      pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
    }
    return pts;
  }

  // Catmull-Rom (centrípeta aproximada) → polilínea fina
  function curva(pts) {
    if (pts.length < 3) return pts;
    var out = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (var k = 0; k < 10; k++) {
        var t = k / 10;
        var t2 = t * t;
        var t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function letras(es) {
    if (es) return letrasEs();
    if (mapaLetras) return mapaLetras;
    mapaLetras = {
      A: { av: 11.4, tr: [[[0, 0], [4.6, 16], [9.2, 0]], [[1.7, 5.4], [7.5, 5.4]]] },
      C: { av: 11, tr: [arco(5, 8, 4.8, 8, 38, 322)] },
      E: { av: 8.7, tr: [[[0, 0], [0, 16]], [[0, 16], [6.5, 16]], [[0, 8.3], [5.6, 8.3]], [[0, 0], [6.5, 0]]] },
      F: { av: 8.7, tr: [[[0, 0], [0, 16]], [[0, 16], [6.5, 16]], [[0, 8.5], [5.5, 8.5]]] },
      G: { av: 11.8, tr: [arco(5, 8, 5, 8, 40, 330).concat([[9.6, 7.7], [5.6, 7.7]])] },
      I: { av: 4, tr: [[[1, 0], [1, 16]]] },
      L: { av: 8.4, tr: [[[0, 16], [0, 0]], [[0, 0], [6.2, 0]]] },
      N: { av: 10.6, tr: [[[0, 0], [0, 16], [8.4, 0], [8.4, 16]]] },
      O: { av: 12.6, tr: [arco(5.2, 8, 5.2, 8, 0, 360)] },
      R: { av: 10.2, tr: [[[0, 0], [0, 16]], [[0, 16], [4.6, 16]].concat(arco(4.6, 12.1, 3.9, 3.9, 90, -90).slice(1)).concat([[0, 8.2]]), [[3.6, 8.2], [8, 0]]] },
      S: {
        av: 10.4,
        tr: [curva([[8.2, 13.2], [6.6, 15.4], [4.4, 16], [2.2, 15.4], [1, 13.4], [1.9, 11], [4.6, 9.2], [7.2, 7.4], [8.2, 5], [7.2, 2.2], [4.8, 0.5], [2.2, 0.6], [0.5, 2.6]])]
      },
      T: { av: 10.2, tr: [[[0, 16], [8, 16]], [[4, 16], [4, 0]]] },
      '’': { av: 3.5, tr: [[[1.3, 16], [0.3, 12.2]]] },
      ' ': { av: 5.5, tr: [] }
    };
    return mapaLetras;
  }

  // Variante española: mismas formas con las proporciones horizontales de CFG.es y el espacio entre caracteres ampliado.
  function letrasEs() {
    if (mapaLetrasEs) return mapaLetrasEs;
    var base = letras(false);
    mapaLetrasEs = {};
    Object.keys(base).forEach(function (k) {
      var g = base[k];
      var f = CFG.es.ancho[k] || 1;
      var xmax = 0;
      g.tr.forEach(function (t) {
        t.forEach(function (q) {
          if (q[0] > xmax) xmax = q[0];
        });
      });
      (g.pt || []).forEach(function (q) {
        if (q[0] > xmax) xmax = q[0];
      });
      var esc = function (q) {
        return [q[0] * f, q[1]];
      };
      mapaLetrasEs[k] = {
        av: k === ' ' ? g.av * CFG.es.espaciado : xmax * f + (g.av - xmax) * CFG.es.espaciado,
        tr: g.tr.map(function (t) {
          return t.map(esc);
        }),
        pt: g.pt ? g.pt.map(esc) : undefined
      };
    });
    return mapaLetrasEs;
  }

  // Muestrea una polilínea a paso fijo (incluye los dos extremos).
  function muestrear(poli, paso) {
    var out = [poli[0]];
    var acum = 0;
    for (var i = 1; i < poli.length; i++) {
      var dx = poli[i][0] - poli[i - 1][0];
      var dy = poli[i][1] - poli[i - 1][1];
      var d = Math.sqrt(dx * dx + dy * dy);
      var pos = 0;
      while (acum + (d - pos) >= paso) {
        pos += paso - acum;
        acum = 0;
        out.push([poli[i - 1][0] + (dx * pos) / d, poli[i - 1][1] + (dy * pos) / d]);
      }
      acum += d - pos;
    }
    var u = out[out.length - 1];
    var f = poli[poli.length - 1];
    if (Math.abs(u[0] - f[0]) + Math.abs(u[1] - f[1]) > paso * 0.45) out.push(f);
    return out;
  }

  // Dispone las líneas de texto (alineadas a la izquierda, como en el logotipo) y devuelve los puntos (unidades, y hacia
  // arriba) y su caja.
  function componer(lineas, es) {
    var L = letras(es);
    var puntos = [];
    var anchos = [];
    var ymin = 1e9;
    var ymax = -1e9;
    var interlinea = CFG.logo.interlinea;
    for (var li = 0; li < lineas.length; li++) {
      var texto = lineas[li];
      var x = 0;
      var linea = [];
      for (var ci = 0; ci < texto.length; ci++) {
        var g = L[texto.charAt(ci)];
        if (!g) continue;
        for (var s = 0; s < g.tr.length; s++) {
          var m = muestrear(g.tr[s], CFG.pasoPuntos);
          for (var q = 0; q < m.length; q++) linea.push([x + m[q][0], m[q][1]]);
        }
        if (g.pt) for (var p = 0; p < g.pt.length; p++) linea.push([x + g.pt[p][0], g.pt[p][1]]);
        x += g.av;
      }
      anchos.push(x - 2);
      // Quita los puntos que quedan demasiado cerca (cruces de trazos, bucles cerrados)
      var minD = CFG.pasoPuntos * 0.8; // sin racimos en los cruces de trazo
      var unicos = [];
      for (var a = 0; a < linea.length; a++) {
        var dup = false;
        for (var b = 0; b < unicos.length; b++) {
          var ddx = unicos[b][0] - linea[a][0];
          var ddy = unicos[b][1] - linea[a][1];
          if (ddx * ddx + ddy * ddy < minD * minD) {
            dup = true;
            break;
          }
        }
        if (!dup) unicos.push(linea[a]);
      }
      linea = unicos;
      linea.base = -li * interlinea;
      puntos.push(linea);
    }
    var ancho = Math.max.apply(null, anchos);
    var todos = [];
    for (var l2 = 0; l2 < puntos.length; l2++) {
      var desp = 0; // líneas alineadas a la izquierda
      for (var k = 0; k < puntos[l2].length; k++) {
        var px = puntos[l2][k][0] + desp;
        var py = puntos[l2][k][1] + puntos[l2].base;
        todos.push([px, py]);
        if (py < ymin) ymin = py;
        if (py > ymax) ymax = py;
      }
    }
    return { pts: todos, w: ancho, h: ymax - ymin, ymax: ymax };
  }

  function textoDe(en) {
    return en ? ['SEASON’S', 'GREETINGS'] : ['FELICES', 'FIESTAS'];
  }

  /* ---------- símbolo de MAKOM: puntos de luz sobre la geometría oficial ---------- */

  function unitario(a, b) {
    var dx = b[0] - a[0];
    var dy = b[1] - a[1];
    var n = Math.sqrt(dx * dx + dy * dy);
    return [dx / n, dy / n, n];
  }

  // Puntos (unidades del SVG, relativos al centro del símbolo) que rellenan cada trazo en filas paralelas al eje:
  // las esquinas son rectas y los brazos terminan en seco, como el remate cuadrado del original. k: px por unidad.
  function simboloPuntos(k, pasoPx) {
    var sw = SIMBOLO.trazo;
    var inset = Math.min(1.5, sw * k * 0.22) / k; // la fila queda un radio de dron por dentro del borde
    var semi = sw / 2 - inset;
    var filas = sw * k >= 2.3 * pasoPx ? 3 : 2;
    var c0 = SIMBOLO.centro;
    var pts = [];
    for (var e = 0; e < SIMBOLO.esquinas.length; e++) {
      var esq = SIMBOLO.esquinas[e];
      var C = esq.v[1];
      var u1 = unitario(C, esq.v[0]);
      var u2 = unitario(C, esq.v[2]);
      for (var f = 0; f < filas; f++) {
        var o = -semi + (2 * semi * f) / (filas - 1); // > 0: hacia el exterior de la esquina
        var qx = C[0] - o * (u1[0] + u2[0]);
        var qy = C[1] - o * (u1[1] + u2[1]);
        var brazos = [u1, u2];
        for (var b = 0; b < 2; b++) {
          var u = brazos[b];
          var fin = u[2] + sw / 2 - inset + o; // longitud de la fila hasta el extremo del brazo (con su remate)
          var n = Math.max(1, Math.round(fin / paso(pasoPx, k)));
          for (var i = b ? 1 : 0; i <= n; i++) {
            var t = (fin * i) / n;
            pts.push({ u: qx + u[0] * t - c0[0], v: qy + u[1] * t - c0[1], c: esq.c });
          }
        }
      }
    }
    return pts;
  }
  function paso(pasoPx, k) {
    return pasoPx / k;
  }

  /* ---------- geometría: hueco de cielo libre del hero (coordenadas del documento) ---------- */

  function rectDoc(el) {
    var r = el.getBoundingClientRect();
    return { l: r.left + window.pageXOffset, t: r.top + window.pageYOffset, r: r.right + window.pageXOffset, b: r.bottom + window.pageYOffset };
  }

  function medirHueco() {
    var hero = document.getElementById('hero');
    var img = document.getElementById('hero-visual-photo');
    var vis = document.querySelector('.hero__visual');
    var cab = document.querySelector('header');
    if (!hero || !img || !vis || !img.naturalWidth) return null;
    var H = rectDoc(hero);
    var V = rectDoc(vis);
    // Proyección de la fotografía (object-fit: cover + object-position), con el layout, sin transformaciones.
    var cs = window.getComputedStyle(img);
    var op = String(cs.objectPosition || '50% 50%').split(/\s+/);
    var px = /%/.test(op[0]) ? parseFloat(op[0]) / 100 : 0.5;
    var py = /%/.test(op[1] || op[0]) ? parseFloat(op[1] || op[0]) / 100 : 0.5;
    var bw = img.offsetWidth;
    var bh = img.offsetHeight;
    var k = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
    var ox = V.l + img.offsetLeft + (bw - img.naturalWidth * k) * px;
    var oy = V.t + img.offsetTop + (bh - img.naturalHeight * k) * py;
    var c = CFG.cielo;
    var F = { l: ox + c.x0 * k, t: oy + c.y0 * k, r: ox + c.x1 * k, b: oy + c.y1 * k };
    // Límites del hero, de la columna fotográfica y de la cabecera
    var altoCab = cab ? cab.getBoundingClientRect().height : 72;
    F.l = Math.max(F.l, H.l + 12);
    F.r = Math.min(F.r, H.r - 16, V.r + 48);
    F.t = Math.max(F.t, H.t + altoCab + CFG.margenCabecera);
    F.b = Math.min(F.b, H.b - 16);
    // Ningún contenido del hero (24 px de aire): se recorta por la derecha o por abajo, lo que deje más cielo
    for (var pasada = 0; pasada < 6; pasada++) {
      var cambio = false;
      for (var i = 0; i < CONTENIDO.length; i++) {
        var el = document.querySelector(CONTENIDO[i]);
        if (!el) continue;
        var cr = el.getBoundingClientRect();
        if (cr.width < 2 || cr.height < 2) continue;
        var C = rectDoc(el);
        C = { l: C.l - CFG.aire, t: C.t - CFG.aire, r: C.r + CFG.aire, b: C.b + CFG.aire };
        if (F.l >= C.r || F.r <= C.l || F.t >= C.b || F.b <= C.t) continue;
        var porDerecha = C.l > F.l + 40 ? (C.l - F.l) * (F.b - F.t) : -1;
        var porAbajo = C.t > F.t + 20 ? (F.r - F.l) * (C.t - F.t) : -1;
        if (porDerecha < 0 && porAbajo < 0) return null;
        if (porDerecha >= porAbajo) F.r = C.l;
        else F.b = C.t;
        cambio = true;
      }
      if (!cambio) break;
    }
    if (F.r - F.l < 60 || F.b - F.t < 30) return null;
    return { l: F.l, t: F.t, w: F.r - F.l, h: F.b - F.t, hero: H, tipX: ox + CFG.torre.x * k };
  }

  // Dimensiona la composición horizontal (símbolo + dos líneas) para que quepa en el hueco con el mayor tamaño legible.
  // lado = alto del símbolo = alto del bloque de texto (+ el margen del radio de dron de la fila exterior).
  function ajustar(hueco, en) {
    var L = CFG.logo;
    var texto = textoDe(en);
    var comp = componer(texto, !en);
    var hu = 16 + L.interlinea; // alto del bloque de texto (unidades)
    var unidades = hu * (1 + L.separacion) + comp.w; // ancho de la composición (unidades), sin el margen fijo
    var fijo = L.margenPx * (1 + L.separacion);
    var esc = Math.min(CFG.escalaMax, (hueco.w * 0.94 - fijo) / unidades, (hueco.h * 0.92 - L.margenPx) / hu);
    if (esc < CFG.escalaMin) return null;
    var lado = hu * esc + L.margenPx;
    var sep = L.separacion * lado;
    return { comp: comp, escala: esc, lineas: 2, texto: texto, lado: lado, sep: sep, ancho: lado + sep + comp.w * esc, alto: lado };
  }

  /* ---------- reproducción ---------- */

  // terracota = false: blanco cálido · true: terracota de marca (#B5472A) algo aclarada en el núcleo para que se lea como luz
  function spriteLuz(dpr, terracota) {
    var n = 64 * dpr;
    var cv = document.createElement('canvas');
    cv.width = cv.height = n;
    var c = cv.getContext('2d');
    var g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    var K = terracota
      ? ['rgba(232,116,78,1)', 'rgba(216,98,60,0.97)', 'rgba(196,80,46,0.36)', 'rgba(181,71,42,0.08)', 'rgba(181,71,42,0)']
      : ['rgba(255,247,230,1)', 'rgba(255,244,222,0.96)', 'rgba(255,232,190,0.32)', 'rgba(255,222,165,0.06)', 'rgba(255,222,165,0)'];
    g.addColorStop(0, K[0]); // núcleo
    g.addColorStop(0.2, K[1]);
    g.addColorStop(0.3, K[2]); // halo muy corto, sin estela
    g.addColorStop(0.62, K[3]);
    g.addColorStop(1, K[4]);
    c.fillStyle = g;
    c.fillRect(0, 0, n, n);
    return cv;
  }

  function crearSesion(opciones) {
    var en = /^en/i.test(document.documentElement.lang || '');
    var hueco = medirHueco();
    if (!hueco) return null;
    var ajuste = ajustar(hueco, en);
    if (!ajuste) return null;

    var semilla = opciones.semilla;
    var rnd = prng(semilla);
    var dpr = Math.min(window.devicePixelRatio || 1, CFG.dprMax);
    var S = {
      en: en,
      hueco: hueco,
      ajuste: ajuste,
      drones: [],
      canvas: null,
      ctx: null,
      sprite: spriteLuz(dpr, false),
      spriteT: spriteLuz(dpr, true),
      dpr: dpr,
      t: 0,
      duracion: 0,
      ultimo: 0,
      visible: true,
      raf: 0,
      obs: null,
      obsRes: null,
      cerrada: false,
      semilla: semilla
    };

    // Un dron por punto: primero los del símbolo (izquierda) y después los de las dos líneas de texto
    var T = CFG.t;
    var sim = simboloPuntos(ajuste.lado / (2 * SIMBOLO.mitad), CFG.pasoSimbolo * ajuste.escala);
    var pts = ajuste.comp.pts;
    S.nSimbolo = sim.length;
    S.nTexto = pts.length;
    for (var i = 0; i < sim.length + pts.length; i++) {
      var esSim = i < sim.length;
      var p = esSim ? sim[i] : pts[i - sim.length];
      // Posición normalizada de izquierda a derecha dentro de su grupo: ordena la construcción de la composición
      var pos = esSim ? (p.u + SIMBOLO.mitad) / (2 * SIMBOLO.mitad) : p[0] / ajuste.comp.w;
      var G = esSim ? T.simbolo : T.texto;
      var entra = G.entra0 + pos * G.span + rnd() * G.ruido;
      var d = {
        grupo: esSim ? 0 : 1,
        ux: esSim ? p.u : p[0],
        uy: esSim ? p.v : ajuste.comp.ymax - p[1], // símbolo: unidades del SVG · texto: unidades, y hacia abajo desde la parte alta
        col: esSim ? p.c : 0,
        ang: rnd() * Math.PI * 2,
        dist: 26 + rnd() * 40,
        curv: (rnd() - 0.5) * 12,
        fase: rnd() * Math.PI * 2,
        entra: entra,
        mueve: entra + entre(rnd, T.espera[0], T.espera[1]),
        dur: entre(rnd, T.moverDur[0], T.moverDur[1]),
        sale: entre(rnd, T.salir0[0], T.salir0[1]),
        salDur: entre(rnd, T.salirDur[0], T.salirDur[1]),
        a0: entre(rnd, CFG.alfa.tenue[0], CFG.alfa.tenue[1]),
        a1: entre(rnd, CFG.alfa.formado[0], CFG.alfa.formado[1]),
        tam: 0.88 + rnd() * 0.26,
        tx: 0,
        ty: 0,
        sx: 0,
        sy: 0,
        x: 0,
        y: 0,
        a: 0,
        cc: 0
      };
      S.drones.push(d);
      var fin = d.sale + d.salDur;
      if (fin > S.duracion) S.duracion = fin;
    }

    // Lienzo anclado al documento (hueco del hero)
    var cv = document.createElement('canvas');
    cv.className = 'mk-drones-lienzo';
    cv.setAttribute('aria-hidden', 'true');
    cv.setAttribute('role', 'presentation');
    var st = cv.style;
    st.position = 'absolute';
    st.margin = '0';
    st.padding = '0';
    st.border = '0';
    st.pointerEvents = 'none';
    st.userSelect = 'none';
    st.contain = 'strict';
    st.zIndex = String(CFG.zIndex);
    S.canvas = cv;
    S.ctx = cv.getContext('2d');
    if (!S.ctx) return null;
    document.body.appendChild(cv);
    posicionar(S);
    return S;
  }

  // Coloca el lienzo sobre el hueco y calcula posiciones finales y de partida (px del lienzo).
  function posicionar(S) {
    var hz = S.hueco;
    var aj = S.ajuste;
    var esc = aj.escala;
    var cw = Math.round(hz.w);
    var ch = Math.round(hz.h);
    // Composición centrada en horizontal y algo por encima del centro vertical del hueco
    var x0 = (cw - aj.ancho) / 2;
    var y0 = (ch - aj.alto) * 0.38;
    // Desplazamiento hacia la torre según el espacio real: nunca más de 50 px, con la formación a ≥ 72 px de la punta
    // y el lienzo a ≥ 40 px de ella y dentro del hero; si no hay margen (tableta, móvil) no se mueve.
    var desp = 0;
    if (hz.tipX !== undefined) {
      desp = Math.floor(Math.min(CFG.desplazar, hz.l + x0 - (hz.tipX + CFG.separaTorre), hz.l - (hz.tipX + 40), hz.l - (hz.hero.l + 12)));
      if (!(desp > 0)) desp = 0;
    }
    S.desp = desp;
    var st = S.canvas.style;
    st.left = Math.round(hz.l) - desp + 'px';
    st.top = Math.round(hz.t) + 'px';
    st.width = cw + 'px';
    st.height = ch + 'px';
    S.canvas.width = Math.round(cw * S.dpr);
    S.canvas.height = Math.round(ch * S.dpr);
    S.w = cw;
    S.h = ch;
    // El radio del dron sigue al paso entre drones (4 px a escala máxima): misma luminosidad que el show aprobado
    S.radio = acota(CFG.pasoPuntos * esc * 0.27, 0.9, 1.5);
    // Símbolo a la izquierda; texto a su derecha con la altura del símbolo (línea superior con su borde superior)
    var ks = aj.lado / (2 * SIMBOLO.mitad);
    var csx = x0 + aj.lado / 2;
    var csy = y0 + aj.lado / 2;
    var tx0 = x0 + aj.lado + aj.sep;
    var ty0 = y0 + (aj.lado - aj.comp.h * esc) / 2;
    var r = prng(S.semilla ^ 0x51ed270b);
    var m = S.radio * 4;
    for (var i = 0; i < S.drones.length; i++) {
      var d = S.drones[i];
      if (d.grupo === 0) {
        d.tx = csx + d.ux * ks;
        d.ty = csy + d.uy * ks;
      } else {
        d.tx = tx0 + d.ux * esc;
        d.ty = ty0 + d.uy * esc;
      }
      var dist = d.dist * (esc / 2.2);
      d.sx = acota(d.tx + Math.cos(d.ang) * dist, m, cw - m);
      d.sy = acota(d.ty + Math.sin(d.ang) * dist * 0.8, m, ch - m);
      r();
    }
  }

  function dibujar(S) {
    var c = S.ctx;
    c.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    c.clearRect(0, 0, S.w, S.h);
    var t = S.t;
    var R = S.radio * 3.4;
    for (var i = 0; i < S.drones.length; i++) {
      var d = S.drones[i];
      var uEnt = suave((t - d.entra) / 0.9);
      if (uEnt <= 0) {
        d.a = 0;
        continue;
      }
      var e = suavisimo((t - d.mueve) / d.dur); // 0 → 1: viaje corto y suave
      // Deriva lenta antes de moverse; el desvío lateral da trayectorias levemente curvas
      var deriva = (1 - e) * 2.2;
      var x = d.sx + (d.tx - d.sx) * e + Math.sin(t * 0.55 + d.fase) * deriva - Math.sin(Math.PI * e) * d.curv * 0.6;
      var y = d.sy + (d.ty - d.sy) * e + Math.cos(t * 0.47 + d.fase) * deriva + Math.sin(Math.PI * e) * d.curv * 0.4;
      var a = (d.a0 * (1 - e) + d.a1 * e) * uEnt;
      if (e >= 1) a *= 1 + 0.045 * Math.sin(t * 1.1 + d.fase); // respiración casi imperceptible
      a *= 1 - suave((t - d.sale) / d.salDur);
      var col = d.col ? suave((e - 0.35) / 0.65) : 0; // la esquina terracota enciende su color al llegar a su sitio
      d.x = x;
      d.y = y;
      d.cc = col;
      if (a <= 0.004) {
        d.a = 0;
        continue;
      }
      d.a = a;
      var rad = R * d.tam;
      var al = a > 1 ? 1 : a;
      if (col < 0.02) {
        c.globalAlpha = al;
        c.drawImage(S.sprite, x - rad, y - rad, rad * 2, rad * 2);
      } else if (col > 0.98) {
        c.globalAlpha = al;
        c.drawImage(S.spriteT, x - rad, y - rad, rad * 2, rad * 2);
      } else {
        c.globalAlpha = al * (1 - col);
        c.drawImage(S.sprite, x - rad, y - rad, rad * 2, rad * 2);
        c.globalAlpha = al * col;
        c.drawImage(S.spriteT, x - rad, y - rad, rad * 2, rad * 2);
      }
    }
    c.globalAlpha = 1;
  }

  function bucle(S, ahora) {
    S.raf = 0;
    if (S.cerrada) return;
    if (document.hidden || !S.visible) {
      S.ultimo = 0; // sin trabajo ni avance del tiempo
      return;
    }
    if (!S.ultimo) S.ultimo = ahora;
    var dt = ahora - S.ultimo;
    if (dt >= 1000 / CFG.fps) {
      S.t += Math.min(dt, 100) / 1000;
      S.ultimo = ahora;
      dibujar(S);
      if (S.t >= S.duracion + 0.05) {
        terminar(S);
        return;
      }
    }
    S.raf = window.requestAnimationFrame(function (n) {
      bucle(S, n);
    });
  }

  function reanudar(S) {
    if (S.cerrada || S.raf || document.hidden || !S.visible) return;
    S.raf = window.requestAnimationFrame(function (n) {
      bucle(S, n);
    });
  }

  function alVisibilidad() {
    if (sesion) {
      sesion.ultimo = 0;
      reanudar(sesion);
    }
  }

  var recolocar = 0;
  function alRedimensionar() {
    if (!sesion || recolocar) return;
    recolocar = window.setTimeout(function () {
      recolocar = 0;
      var S = sesion;
      if (!S || S.cerrada) return;
      var hueco = medirHueco();
      var ajuste = hueco && ajustar(hueco, S.en);
      if (!ajuste) return terminar(S); // ya no cabe: se retira sin dejar rastro
      S.hueco = hueco;
      S.ajuste = ajuste;
      // Las posiciones de los puntos dependen de la composición: se recalculan (mismo orden de drones)
      if (ajuste.comp.pts.length === S.nTexto) {
        for (var i = 0; i < S.nTexto; i++) {
          var dt = S.drones[S.nSimbolo + i];
          dt.ux = ajuste.comp.pts[i][0];
          dt.uy = ajuste.comp.ymax - ajuste.comp.pts[i][1];
        }
        posicionar(S);
        dibujar(S);
      } else {
        terminar(S);
      }
    }, 150);
  }

  function alCambiarMovimiento() {
    if (mqMovimiento && mqMovimiento.matches && sesion) terminar(sesion);
  }

  function terminar(S) {
    if (!S || S.cerrada) return;
    S.cerrada = true;
    if (S.raf) window.cancelAnimationFrame(S.raf);
    if (S.obs) S.obs.disconnect();
    if (S.obsRes) S.obsRes.disconnect();
    window.clearTimeout(recolocar);
    recolocar = 0;
    window.removeEventListener('resize', alRedimensionar);
    document.removeEventListener('visibilitychange', alVisibilidad);
    if (S.canvas && S.canvas.parentNode) S.canvas.parentNode.removeChild(S.canvas);
    S.canvas = null;
    S.ctx = null;
    S.drones = [];
    if (sesion === S) sesion = null;
  }

  function arrancar(opciones) {
    if (sesion) terminar(sesion);
    if (mqMovimiento && mqMovimiento.matches) return false;
    var S = crearSesion(opciones);
    if (!S) return false;
    sesion = S;
    if (typeof IntersectionObserver === 'function') {
      S.visible = false;
      S.obs = new IntersectionObserver(function (es) {
        S.visible = es[es.length - 1].isIntersecting;
        if (S.visible) {
          S.ultimo = 0;
          reanudar(S);
        }
      });
      S.obs.observe(S.canvas);
    }
    if (typeof ResizeObserver === 'function') {
      var primero = true;
      S.obsRes = new ResizeObserver(function () {
        if (primero) {
          primero = false;
          return;
        }
        alRedimensionar();
      });
      S.obsRes.observe(document.getElementById('hero'));
    }
    window.addEventListener('resize', alRedimensionar);
    document.addEventListener('visibilitychange', alVisibilidad);
    dibujar(S);
    reanudar(S);
    return true;
  }

  /* ---------- puesta en marcha ---------- */

  function modoNavidadActivo() {
    var s = document.querySelector('script[data-mk-navidad]');
    var m = s && s.getAttribute('data-mk-navidad');
    return m === 'snow' || m === 'snow-and-sparkles';
  }

  function semillaInicial() {
    var v = tag.getAttribute('data-mk-drones-semilla') || (document.querySelector('script[data-mk-navidad]') || tag).getAttribute('data-mk-semilla');
    var n = parseInt(v, 10);
    return isFinite(n) ? n >>> 0 : (Math.random() * 4294967296) >>> 0;
  }

  var unaVezPorSesion = tag.hasAttribute('data-mk-drones-una-vez');
  function yaVista() {
    try {
      return unaVezPorSesion && window.sessionStorage.getItem('mkDronesVisto') === '1';
    } catch (e) {
      return false;
    }
  }
  function marcarVista() {
    try {
      if (unaVezPorSesion) window.sessionStorage.setItem('mkDronesVisto', '1');
    } catch (e) {}
  }

  function cuandoListo(fn) {
    var intentos = 0;
    (function esperar() {
      var img = document.getElementById('hero-visual-photo');
      var cargado = img && img.complete && img.naturalWidth > 0;
      var hero = document.body.classList.contains('hero--loaded') || intentos > 40;
      if (cargado && hero) return fn();
      if (intentos++ > 80) return; // 8 s: la foto no llega, no se dibuja nada
      window.setTimeout(esperar, 100);
    })();
  }

  function iniciar() {
    if (!modoNavidadActivo() || !document.getElementById('hero')) return; // solo con Navidad activa y en el hero
    if (yaVista()) return;
    cuandoListo(function () {
      window.setTimeout(function () {
        if (arrancar({ semilla: semillaInicial() })) marcarVista();
      }, CFG.retardoInicioMs);
    });
  }

  if (mqMovimiento) {
    if (mqMovimiento.addEventListener) mqMovimiento.addEventListener('change', alCambiarMovimiento);
    else if (mqMovimiento.addListener) mqMovimiento.addListener(alCambiarMovimiento);
  }

  // Revisión manual (vista previa): repite la secuencia sin recargar. No añade ningún control a la web.
  window.MakomHolidayDrones = {
    replay: function () {
      if (!modoNavidadActivo()) return false;
      return arrancar({ semilla: semillaInicial() });
    },
    geometria: function () {
      var h = medirHueco();
      var aj = h && ajustar(h, /^en/i.test(document.documentElement.lang || ''));
      return { hueco: h, escala: aj && aj.escala, lineas: aj && aj.lineas, texto: aj && aj.texto, lado: aj && aj.lado, ancho: aj && aj.ancho, drones: aj && aj.comp.pts.length, activa: !!sesion };
    },
    // Instantánea de la reproducción en curso (revisión y pruebas): posiciones en px del lienzo, brillo y color de cada dron
    estado: function () {
      var S = sesion;
      if (!S) return null;
      var b = S.canvas.getBoundingClientRect();
      return {
        t: S.t,
        duracion: S.duracion,
        origen: [b.left + window.pageXOffset, b.top + window.pageYOffset],
        lado: S.ajuste.lado,
        ancho: S.ajuste.ancho,
        desp: S.desp,
        tipX: S.hueco.tipX,
        nSimbolo: S.nSimbolo,
        nTexto: S.nTexto,
        escala: S.ajuste.escala,
        drones: S.drones.map(function (d) {
          return { x: d.x, y: d.y, a: d.a, c: d.cc, g: d.grupo, tx: d.tx, ty: d.ty };
        })
      };
    }
  };

  if (document.readyState === 'complete') iniciar();
  else window.addEventListener('load', iniciar, { once: true });
})();
