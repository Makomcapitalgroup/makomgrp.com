/*!
 * MAKOM CAPITAL GROUP — Modo Navidad Premium 2026 · variante experimental «MAKOM Holiday Drones»
 *
 * Una pequeña formación de drones luminosos, vista a lo lejos sobre el cielo nocturno del hero de la página
 * principal (ES/EN), que dibuja un saludo con puntos de luz individuales y lo cierra con el símbolo de MAKOM:
 *    ES · «¡Felices Fiestas!»      EN · «Season’s Greetings!»      →  símbolo oficial (cuatro esquinas abiertas)
 *
 *  - Módulo independiente y opcional (desactivado por defecto): solo lo carga la vista previa B, o el build
 *    cuando navidad/drones/drones.config.json tiene "drones": true (o NAVIDAD_DRONES=1) y el Modo Navidad no es
 *    «off». Solo se inyecta en las dos páginas principales. No toca la nieve, los destellos ni la acumulación.
 *  - Secuencia de ~17,5 s que se reproduce UNA sola vez: luces tenues → movimientos cortos y suaves hacia sus
 *    posiciones → saludo formado y quieto → las letras se apagan y parte de sus drones viaja (trayectorias cortas,
 *    asignación de coste mínimo, sin cruces) hasta formar el símbolo → símbolo quieto ≈ 3 s → desvanecimiento
 *    gradual. Sin bucle, sin reinicio por scroll; al terminar retira su lienzo y todos sus listeners.
 *  - El símbolo usa la geometría exacta de assets/logos/makom-capital-group-symbol-negativo.svg (cuatro polilíneas,
 *    trazo 12,88, la esquina superior izquierda en terracota #B5472A): cada dron es un punto de las filas que
 *    rellenan el trazo; no hay líneas sólidas ni un cuadrado cerrado.
 *  - Las letras son puntos individuales (no hay texto sólido ni filtros de brillo): trazos finos muestreados a
 *    paso fijo a partir de una tipografía de línea propia.
 *  - Anclado al hero: un único <canvas> absoluto en las coordenadas del documento, del tamaño del hueco de cielo
 *    libre; se desplaza y desaparece con el hero. Pointer-events: none, aria-hidden, sin cambiar el layout.
 *  - El hueco se calcula con la geometría real: a la derecha de la punta de la torre (proyectada desde la
 *    fotografía), bajo la cabecera/logo, por encima del skyline y sin tocar ningún contenido del hero (24 px de
 *    aire). Si no cabe con un tamaño legible, no se dibuja nada (es lo que ocurre en la mayoría de móviles).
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
    pasoPuntos: 1.85, // unidades de la tipografía entre dos drones consecutivos
    escalaMax: 2.15, // px por unidad: la formación se mantiene pequeña y distante
    escalaMin: 1.75, // por debajo, los puntos quedan a menos de ~3,2 px y las letras dejan de leerse
    aire: 24, // px de separación respecto a cualquier contenido del hero
    margenCabecera: 16,
    // Cielo libre en coordenadas de la fotografía (1535 × 1024): a la derecha de la punta de la torre
    // (527, 180) y por encima del skyline (≈ y 420).
    cielo: { x0: 640, y0: 50, x1: 1535, y1: 380 },
    // Toda la coreografía se acerca a la torre (mismo desplazamiento para saludo, transición y símbolo, misma altura):
    // hasta 50 px a la izquierda, sin que el borde izquierdo de la formación quede a menos de 72 px de la punta/antena.
    torre: { x: 527, y: 180 },
    desplazar: 50,
    separaTorre: 72,
    fps: 40,
    dprMax: 2,
    // Línea de tiempo (s)
    // saludo formado hacia los 5,8 s → letras que no viajan se apagan (8,9–11,0 s) y el resto viaja casi a la vez
    // (9,0–12,0 s, mismo tempo para que las trayectorias no se crucen) → símbolo quieto ≥ 3 s → salida hasta ≈ 17,5 s
    t: { aparecerMax: 1.6, mover0: [2.2, 3.6], moverDur: [1.5, 2.2], apaga0: [8.9, 9.5], apagaDur: [1.0, 1.5], trans0: [9.0, 9.4], transDur: [2.3, 2.4], salir0: [15.2, 16.0], salirDur: [1.1, 1.5] },
    alfa: { tenue: [0.2, 0.34], formado: [0.88, 1], travesia: 0.42 },
    simbolo: { ladoMax: 80, ladoMin: 56, porEscala: 38 } // lado del símbolo (px): pequeño y distante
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

  function letras() {
    if (mapaLetras) return mapaLetras;
    mapaLetras = {
      F: { av: 11.5, tr: [[[0, 0], [0, 16]], [[0, 16], [9, 16]], [[0, 9], [7, 9]]] },
      e: { av: 10, tr: [[[0, 5], [8, 5]].concat(arco(4, 5, 4, 5, 0, 315).slice(1))] },
      l: { av: 4, tr: [[[1, 0], [1, 16]]] },
      i: { av: 4, tr: [[[1, 0], [1, 10]]], pt: [[1, 14.2]] },
      c: { av: 9.5, tr: [arco(4, 5, 4, 5, 40, 320)] },
      s: {
        av: 9.5,
        tr: [curva([[7.2, 8.6], [5.6, 10], [3.6, 10.1], [1.6, 9.2], [1, 7.5], [2.2, 5.9], [4, 5.1], [5.9, 4.2], [6.9, 2.8], [6.3, 1], [4.3, 0], [2.2, 0.1], [0.7, 1.4]])]
      },
      t: { av: 8.5, tr: [curva([[3, 14], [3, 3], [3.5, 1], [5, 0], [7, 1.1]]), [[0.5, 10], [6.8, 10]]] },
      a: { av: 10, tr: [arco(4, 5, 4, 5, 0, 360), [[8, 10], [8, 0]]] },
      o: { av: 10, tr: [arco(4, 5, 4, 5, 0, 360)] },
      n: { av: 9, tr: [[[0, 0], [0, 10]], curva([[0, 6.5], [1.5, 9.2], [3.7, 10], [6, 9.2], [7, 6.8], [7, 0]])] },
      r: { av: 6.5, tr: [[[0, 0], [0, 10]], curva([[0, 6.2], [1.4, 9], [3.4, 10], [5, 9.8]])] },
      g: { av: 10, tr: [arco(4, 5, 4, 5, 0, 360), curva([[8, 10], [8, -2.5], [7, -5], [4.6, -6], [2, -5.2], [0.8, -3.8]])] },
      S: {
        av: 11,
        tr: [curva([[8.2, 13.2], [6.6, 15.4], [4.4, 16], [2.2, 15.4], [1, 13.4], [1.9, 11], [4.6, 9.2], [7.2, 7.4], [8.2, 5], [7.2, 2.2], [4.8, 0.5], [2.2, 0.6], [0.5, 2.6]])]
      },
      G: { av: 12, tr: [arco(5, 8, 5, 8, 40, 330).concat([[9.6, 7.7], [5.6, 7.7]])] },
      '’': { av: 3.5, tr: [[[1.3, 16], [0.3, 12.2]]] },
      // Signos de exclamación: trazo + punto separado, con aire a ambos lados
      // (el «¡» baja por debajo de la línea base, como en la tipografía, para no confundirse con una «i»)
      '¡': { av: 4.2, tr: [[[0, 10.6], [0, -3.4]]], pt: [[0, 15.4]] },
      '!': { av: 3.6, tr: [[[1.6, 16], [1.6, 5.4]]], pt: [[1.6, 0.8]] },
      ' ': { av: 5.5, tr: [] }
    };
    return mapaLetras;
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

  // Dispone las líneas de texto y devuelve los puntos (unidades, y hacia arriba) y su caja.
  function componer(lineas) {
    var L = letras();
    var puntos = [];
    var anchos = [];
    var ymin = 1e9;
    var ymax = -1e9;
    var interlinea = 25;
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
      var desp = (ancho - anchos[l2]) / 2; // líneas centradas entre sí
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
    return en
      ? { una: ['Season’s Greetings!'], dos: ['Season’s', 'Greetings!'] }
      : { una: ['¡Felices Fiestas!'], dos: ['¡Felices', 'Fiestas!'] };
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

  // Asignación de coste mínimo (húngaro, filas ≤ columnas): devuelve la columna de cada fila.
  function asignar(coste, nf, nc) {
    var INF = 1e18;
    var u = [];
    var v = [];
    var p = [];
    var via = [];
    var i;
    var j;
    for (i = 0; i <= nf; i++) u.push(0);
    for (j = 0; j <= nc; j++) {
      v.push(0);
      p.push(0);
      via.push(0);
    }
    for (i = 1; i <= nf; i++) {
      p[0] = i;
      var j0 = 0;
      var minv = [];
      var usado = [];
      for (j = 0; j <= nc; j++) {
        minv.push(INF);
        usado.push(false);
      }
      do {
        usado[j0] = true;
        var i0 = p[j0];
        var delta = INF;
        var j1 = 0;
        for (j = 1; j <= nc; j++) {
          if (usado[j]) continue;
          var cur = coste[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            via[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
        for (j = 0; j <= nc; j++) {
          if (usado[j]) {
            u[p[j]] += delta;
            v[j] -= delta;
          } else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do {
        var jp = via[j0];
        p[j0] = p[jp];
        j0 = jp;
      } while (j0);
    }
    var res = [];
    for (i = 0; i < nf; i++) res.push(-1);
    for (j = 1; j <= nc; j++) if (p[j]) res[p[j] - 1] = j - 1;
    return res;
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

  // Elige la disposición (una o dos líneas) que da la formación más grande y legible dentro del hueco.
  function ajustar(hueco, en) {
    var tx = textoDe(en);
    var opciones = [componer(tx.una), componer(tx.dos)];
    var mejor = null;
    for (var i = 0; i < opciones.length; i++) {
      var o = opciones[i];
      var esc = Math.min(CFG.escalaMax, (hueco.w * 0.94) / o.w, (hueco.h * 0.92) / o.h);
      if (!mejor || esc > mejor.escala * 1.12) mejor = { comp: o, escala: esc, lineas: i + 1, texto: i ? tx.dos : tx.una };
    }
    if (!mejor || mejor.escala < CFG.escalaMin) return null;
    // El símbolo se forma en el centro de la misma zona, pequeño y distante; si no cabe con un tamaño legible, no hay coreografía
    var S2 = CFG.simbolo;
    mejor.lado = Math.min(S2.ladoMax, mejor.escala * S2.porEscala, hueco.h * 0.9, hueco.w * 0.9);
    if (mejor.lado < S2.ladoMin) return null;
    return mejor;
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
      sim: [],
      nSaludo: 0,
      mapeado: false,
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

    // Un dron por punto de la letra
    var T = CFG.t;
    var pts = ajuste.comp.pts;
    for (var i = 0; i < pts.length; i++) {
      var d = {
        ux: pts[i][0],
        uy: ajuste.comp.ymax - pts[i][1], // unidades, y hacia abajo desde la parte alta
        ang: rnd() * Math.PI * 2,
        dist: 26 + rnd() * 40,
        curv: (rnd() - 0.5) * 12,
        fase: rnd() * Math.PI * 2,
        entra: rnd() * T.aparecerMax,
        mueve: entre(rnd, T.mover0[0], T.mover0[1]),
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
        q: -1, // punto del símbolo que le toca (-1: se apaga con las letras)
        col: 0,
        solo: false,
        x: 0,
        y: 0,
        a: 0,
        cc: 0
      };
      S.drones.push(d);
    }
    S.nSaludo = S.drones.length;
    // Puntos del símbolo, con el mismo paso entre drones que las letras
    S.sim = simboloPuntos(ajuste.lado / (2 * SIMBOLO.mitad), CFG.pasoPuntos * ajuste.escala);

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
    var esc = S.ajuste.escala;
    var cw = Math.round(hz.w);
    var ch = Math.round(hz.h);
    // Formación centrada en horizontal y algo por encima del centro vertical del hueco
    var fw = S.ajuste.comp.w * esc;
    var fh = S.ajuste.comp.h * esc;
    var x0 = (cw - fw) / 2;
    var y0 = (ch - fh) * 0.38;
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
    S.radio = acota(esc * 0.5, 0.9, 1.5);
    var r = prng(S.semilla ^ 0x51ed270b);
    var m = S.radio * 4;
    for (var i = 0; i < S.nSaludo; i++) {
      var d = S.drones[i];
      d.tx = x0 + d.ux * esc;
      d.ty = y0 + d.uy * esc;
      var dist = d.dist * (esc / 2.2);
      d.sx = acota(d.tx + Math.cos(d.ang) * dist, m, cw - m);
      d.sy = acota(d.ty + Math.sin(d.ang) * dist * 0.8, m, ch - m);
      r();
    }
    // Símbolo: centrado en el mismo punto que el saludo (dentro del hueco)
    var lado = S.ajuste.lado;
    var ks = lado / (2 * SIMBOLO.mitad);
    var cx = cw / 2;
    var cy = acota(y0 + fh / 2, lado / 2 + 2, ch - lado / 2 - 2);
    for (var j = 0; j < S.sim.length; j++) {
      S.sim[j].x = cx + S.sim[j].u * ks;
      S.sim[j].y = cy + S.sim[j].v * ks;
    }
    if (!S.mapeado) {
      mapear(S);
      programar(S);
      S.mapeado = true;
    }
    for (var q = 0; q < S.drones.length; q++) {
      var dq = S.drones[q];
      if (dq.q < 0) continue;
      dq.qx = S.sim[dq.q].x;
      dq.qy = S.sim[dq.q].y;
      dq.col = S.sim[dq.q].c;
    }
  }

  // Reparte los puntos del símbolo entre los drones del saludo con coste mínimo (suma de distancias²): cada dron
  // viaja lo menos posible, las trayectorias no se cruzan y los que quedan sin destino se apagan con las letras.
  function mapear(S) {
    var n = S.sim.length;
    var m = S.nSaludo;
    var i;
    var j;
    var coste = [];
    var dd = function (a, b) {
      var dx = a.x - b.tx;
      var dy = a.y - b.ty;
      return dx * dx + dy * dy;
    };
    if (n <= m) {
      for (i = 0; i < n; i++) {
        coste.push([]);
        for (j = 0; j < m; j++) coste[i].push(dd(S.sim[i], S.drones[j]));
      }
      var porFila = asignar(coste, n, m);
      for (i = 0; i < n; i++) S.drones[porFila[i]].q = i;
    } else {
      for (j = 0; j < m; j++) {
        coste.push([]);
        for (i = 0; i < n; i++) coste[j].push(dd(S.sim[i], S.drones[j]));
      }
      var porDron = asignar(coste, m, n);
      var usado = {};
      for (j = 0; j < m; j++) {
        S.drones[j].q = porDron[j];
        usado[porDron[j]] = true;
      }
      var rn = prng(S.semilla ^ 0x7a31c5);
      for (i = 0; i < n; i++) {
        if (usado[i]) continue; // dron nuevo: se enciende junto a su punto durante la transición
        S.drones.push({ solo: true, q: i, col: 0, tam: 0.9 + rn() * 0.2, ex: (rn() - 0.5) * 14, ey: (rn() - 0.5) * 14, x: 0, y: 0, a: 0, cc: 0 });
      }
    }
  }

  // Tiempos de la segunda parte (saludo → símbolo → salida) y duración total
  function programar(S) {
    var T = CFG.t;
    var r = prng(S.semilla ^ 0x2f6e2b1);
    S.duracion = 0;
    var xmin = 1e9;
    var xmax = -1e9;
    for (var g = 0; g < S.nSaludo; g++) {
      xmin = Math.min(xmin, S.drones[g].tx);
      xmax = Math.max(xmax, S.drones[g].tx);
    }
    for (var i = 0; i < S.drones.length; i++) {
      var d = S.drones[i];
      // Los drones vecinos comparten tempo (la salida depende de la posición, no del azar): sus trayectos no se pisan.
      // Hay una ligera ola de izquierda a derecha y apenas un 10 % de variación individual.
      var ola = d.solo ? 0.5 : (d.tx - xmin) / Math.max(1, xmax - xmin);
      d.m2 = T.trans0[0] + ola * (T.trans0[1] - T.trans0[0] - 0.06) + r() * 0.06;
      d.m2d = entre(r, T.transDur[0], T.transDur[1]);
      d.apaga = entre(r, T.apaga0[0], T.apaga0[1]);
      d.apagaDur = entre(r, T.apagaDur[0], T.apagaDur[1]);
      d.sale = entre(r, T.salir0[0], T.salir0[1]);
      d.salDur = entre(r, T.salirDur[0], T.salirDur[1]);
      d.a2 = entre(r, CFG.alfa.formado[0], CFG.alfa.formado[1]);
      d.curv2 = 0.9 + r() * 0.2; // curvatura del viaje: siempre hacia el mismo lado (flujo coherente) y casi recta
      var fin = d.q >= 0 ? d.sale + d.salDur : d.apaga + d.apagaDur;
      if (fin > S.duracion) S.duracion = fin;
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
      var a = 0;
      var x;
      var y;
      var col = 0;
      if (d.solo) {
        var us = suavisimo((t - d.m2) / d.m2d); // dron nuevo del símbolo: se enciende junto a su punto
        if (us <= 0) {
          d.a = 0;
          continue;
        }
        x = d.qx + (1 - us) * d.ex;
        y = d.qy + (1 - us) * d.ey;
        a = d.a2 * suave(us) * (1 - suave((t - d.sale) / d.salDur));
        col = d.col ? suave((us - 0.35) / 0.65) : 0;
      } else {
        var uEnt = suave((t - d.entra) / 0.9);
        if (uEnt <= 0) {
          d.a = 0;
          continue;
        }
        var e = suavisimo((t - d.mueve) / d.dur); // 0 → 1: viaje corto y suave
        // Deriva lenta antes de moverse; el desvío lateral da trayectorias levemente curvas
        var deriva = (1 - e) * 2.2;
        x = d.sx + (d.tx - d.sx) * e + Math.sin(t * 0.55 + d.fase) * deriva - Math.sin(Math.PI * e) * d.curv * 0.6;
        y = d.sy + (d.ty - d.sy) * e + Math.cos(t * 0.47 + d.fase) * deriva + Math.sin(Math.PI * e) * d.curv * 0.4;
        a = (d.a0 * (1 - e) + d.a1 * e) * uEnt;
        var resp = e >= 1 ? 1 + 0.045 * Math.sin(t * 1.1 + d.fase) : 1; // respiración casi imperceptible
        if (d.q >= 0) {
          var e2 = suavisimo((t - d.m2) / d.m2d); // saludo → símbolo
          if (e2 > 0) {
            var dx = d.qx - d.tx;
            var dy = d.qy - d.ty;
            var nn = Math.sqrt(dx * dx + dy * dy) || 1;
            var lat = Math.sin(Math.PI * e2) * d.curv2 * 0.07 * nn; // desvío lateral ≤ 7 % del recorrido
            x = d.tx + dx * e2 - (dy / nn) * lat;
            y = d.ty + dy * e2 + (dx / nn) * lat;
            a = (d.a1 * resp * (1 - e2) + d.a2 * e2) * (1 - CFG.alfa.travesia * Math.sin(Math.PI * e2));
            if (d.col) col = suave((e2 - 0.35) / 0.65);
          } else a *= resp;
          a *= 1 - suave((t - d.sale) / d.salDur);
        } else {
          a *= resp * (1 - suave((t - d.apaga) / d.apagaDur)); // las letras que no viajan se apagan suavemente
        }
      }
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
      // Las posiciones de los puntos dependen de la composición: se recalculan (mismo orden de drones y mismo reparto)
      if (ajuste.comp.pts.length === S.nSaludo) {
        for (var i = 0; i < S.nSaludo; i++) {
          S.drones[i].ux = ajuste.comp.pts[i][0];
          S.drones[i].uy = ajuste.comp.ymax - ajuste.comp.pts[i][1];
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
      return { hueco: h, escala: aj && aj.escala, lineas: aj && aj.lineas, texto: aj && aj.texto, lado: aj && aj.lado, drones: aj && aj.comp.pts.length, activa: !!sesion };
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
        desp: S.desp,
        tipX: S.hueco.tipX,
        centro: [S.sim.reduce(function (p, q) { return p + q.x; }, 0) / S.sim.length, S.sim.reduce(function (p, q) { return p + q.y; }, 0) / S.sim.length],
        nSaludo: S.nSaludo,
        nSimbolo: S.sim.length,
        escala: S.ajuste.escala,
        drones: S.drones.map(function (d) {
          return { x: d.x, y: d.y, a: d.a, c: d.cc, q: d.q };
        }),
        destinos: S.sim.map(function (p) {
          return { x: p.x, y: p.y, c: p.c };
        })
      };
    }
  };

  if (document.readyState === 'complete') iniciar();
  else window.addEventListener('load', iniciar, { once: true });
})();
