# Modo Navidad Premium 2026 (vista previa)

Ambiente navideño sutil sobre la web existente. **No es un rediseño**: no cambia textos, fotografías, colores, tipografías, espaciados, navegación, catálogo, formularios ni datos.

## Qué hace

| Parte | Efecto |
|---|---|
| Nieve ambiental (V3) | Nevada reconocible a primera vista pero lenta y elegante: ~85 copos por 1280×720 en escritorio (tope 118; ~25 en móvil), tamaños mezclados (mayoría de 1–2 px, algunos de 3–4 px y muy pocos de hasta ~6 px), distinta opacidad y velocidad según el tamaño (los grandes son más suaves y caen algo más rápido), balanceo lateral suave. Sobre fondos oscuros, blanco; sobre fondos claros, copo blanco hielo con borde azulado fino (sin halo gris), con transición suave en el límite de cada sección. |
| Destellos (`snow-and-sparkles`) | Puntos champán muy tenues y esporádicos en los márgenes de las secciones oscuras. Sin cambios respecto a versiones anteriores. |
| Botones «Iniciar conversación» | Todas las variantes (hero y flotante, ES y EN) llevan la misma nieve que «Ver propiedades»: mismo estilo, color, crecimiento y profundidad (≈ 2,8 px), recortada por su silueta redondeada. El flotante es `position: fixed`, así que tiene un lienzo fijo propio, del tamaño exacto del botón, que lo sigue sin desfase, copia su opacidad/visibilidad (aparece y desaparece con él) y queda por encima de él (`z-index: 151`). Nunca cubre el icono ni el texto. En la ficha de propiedad en móvil la plantilla oculta el flotante (`display: none`), y su capa se oculta con él. |
| Suelo de nieve | Capa más profunda en el límite inferior real de cada página (de borde a borde, base blanca continua apoyada exactamente en el final del documento). Dos dunas superpuestas de contorno orgánico y alturas desiguales; profundidad máxima 36 px (escritorio ≥ 1024 px), 30 px (tablet) y 22 px (móvil). Ya hay capa al llegar (≈ 45 % del máximo desde el primer segundo) y crece hasta el máximo en 150 s. No es fija: es parte del lienzo anclado al documento, no cambia la altura, no crea scroll horizontal y se hunde alrededor de cualquier contenido que llegara a su franja (ninguna plantilla lo necesita: todas dejan ≥ 110 px libres bajo el último contenido). |
| Acumulación inferior | Pequeñas dunas de nieve **dentro del borde inferior** de botones, fotografías, tarjetas y cajas, recortadas por la silueta (esquinas redondeadas y borde incluidos). Crecen despacio hasta un máximo discreto (150 s, curva suave). Profundidad: botones ≈ 2,8 px · tarjetas/cajas ≈ 9 px · fotografías ≈ 12 px. Nunca sobre bordes superiores, nunca sobre textos, iconos, etiquetas ni campos (la duna se hunde alrededor). |

## Configuración única

`navidad/navidad.config.json`:

```json
{ "modo": "off", "acumulacion": true }
```

- `modo`: `off` | `snow` | `snow-and-sparkles`. Con `off` no se inyecta nada y la salida del build es idéntica byte a byte a la original.
- `acumulacion`: `true`/`false`; solo cuenta con `snow` o `snow-and-sparkles`.
- Las variables `NAVIDAD_MODO` y `NAVIDAD_ACUMULACION` (`0`/`1`) tienen prioridad sobre el archivo. Un valor inválido detiene el build.
- **El valor entregado es `off`**: no hay fechas automáticas ni nada publicado.

## Integración global (todas las páginas, ES y EN)

El inyector (`navidad/aplicar-navidad.js`, evento `eleventy.after` en `.eleventy.js`) añade `<link>` y los `<script>` a **todo** HTML generado (salvo `/admin`), sin tocar el HTML fuente: catálogo, fichas, proyectos, perspectivas, servicios (home), legales, redirecciones suaves… Una sola implementación compartida; ninguna página la lleva por separado.

## Archivos

- `navidad/navidad-2026.js` + `.css` — nieve y destellos. Único selector CSS: `.mk-navidad-capa`. Parámetros en `CFG` (`nieveV3`, `destellos`…). Recetas anteriores (`data-mk-receta="v1|v2"`) disponibles solo para comparar.
- `navidad/navidad-acumulacion-2026.js` — acumulación (lista curada de componentes en `SEL`).
- `navidad/aplicar-navidad.js` — configuración + inyección. `navidad/vista-previa.js` — servidor de vista previa.

## Garantías

- Capas `pointer-events: none`, `aria-hidden="true"`, sin scroll horizontal, sin cambiar dimensiones ni layout. Nieve: `position: fixed`, `z-index: 50` (cubre siempre toda la ventana, también al pie de página). Acumulación: `position: absolute` anclada al documento (se desplaza con la página sin desfase), `z-index: 49`, ventana de 2 pantallas siempre dentro de la altura del documento; bajo el header y los menús.
- La acumulación en el documento excluye elementos fijos o sticky (header, panel lateral sticky de la ficha, barra inferior de la ficha en móvil) y los campos de texto (el botón flotante «Iniciar conversación» tiene su lienzo fijo propio); si dos contenedores anidados comparten borde inferior, solo el exterior.
- `prefers-reduced-motion: reduce` → no se dibuja nada (y se adapta en caliente). Pestaña oculta → sin trabajo. Móvil: menos copos y destellos, 30 fps, DPR ≤ 1,5.
- La nieve aparece en cada carga en ≈ 0,35 s; la acumulación continúa donde iba durante la sesión (`sessionStorage`).
- Sin dependencias ni peticiones externas; solo `/navidad/navidad-2026.css`, `/navidad/navidad-2026.js` y `/navidad/navidad-acumulacion-2026.js`.
- Listeners (solo con modo ≠ `off`): `resize`, `visibilitychange`, `load`, cambio de `prefers-reduced-motion`; la acumulación añade `scroll` (pasivo, solo reposiciona la ventana), transiciones/animaciones y `click/change/input` (para remedir tras filtros) un `ResizeObserver` del `body` y un `MutationObserver` del contenedor del botón flotante (atributos `class`, `style`, `inert`, `aria-hidden`).

## Abrir las vistas previas

```bash
npm run build                                   # una vez (modo off = sitio original)
node navidad/vista-previa.js todas --semilla 2026 --t0 20
```

- <http://localhost:8090/> — sitio original (`off`).
- <http://localhost:8095/> — efecto completo: nieve V3 + destellos + acumulación (`--t0 20`: empieza con 20 s de acumulación y crece hasta el máximo en ~130 s más).
- Referencia de acumulación al máximo: `node navidad/vista-previa.js completo --semilla 2026 --t0 150 --puerto 8096`.

`--receta v1|v2|v3`, `--acumulacion 0|1`, `--t0 <s>`, `--puerto <n>` y `--semilla <n>` ajustan la variante. Para ver el modo en el build real: `NAVIDAD_MODO=snow-and-sparkles npm run build` y servir `_site`; volver a compilar sin la variable restaura la salida original.

## Verificación

```bash
npm run build
node scripts/verificar-navidad.js --capturas navidad/capturas   # 7 páginas × 2 viewports × 3 modos, píxeles, movimiento reducido, pausa, navegación, CPU, capturas
node scripts/verificar-navidad-sitio.js                          # todas las rutas generadas, aparición, scroll, acumulación, botones «Iniciar conversación», suelo, rendimiento
node scripts/verificar-navidad-sitio.js --solo conv,suelo         # solo los botones de conversación y el suelo
```

Las capturas (`navidad/capturas*/`, con `comparar.html` para verlas lado a lado) no se versionan.
