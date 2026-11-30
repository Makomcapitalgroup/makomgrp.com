# MAKOM Holiday Drones (variante experimental del Modo Navidad 2026)

Coreografía de luces de drones en el cielo del hero de la página principal: un saludo y, como cierre, el símbolo de MAKOM. **Experimental, opcional y desactivada por defecto.** No modifica la V3 aprobada del Modo Navidad (nieve, destellos, acumulación, suelo): ninguno de sus archivos ha cambiado.

## Qué hace

1. **Saludo.** ES: «¡Felices Fiestas!» · EN: «Season’s Greetings!», formado por puntos de luz individuales (202 drones en ES, 251 en EN), en blanco cálido, pequeños y separados. Las letras y los signos son trazos finos de una tipografía de línea propia muestreados a paso fijo; no hay texto sólido ni filtro de brillo. Los dos signos del español (¡ al principio, ! al final) son un trazo de drones más un punto aparte, con ≈ 9 px de aire respecto a la letra vecina; el ¡ baja de la línea base para no confundirse con una «i».
2. **Símbolo de MAKOM.** Cuando el saludo ha estado formado unos 3 s, las letras se apagan suavemente y **128 de esos mismos drones** (los más cercanos al centro, por asignación de coste mínimo) viajan por trayectorias cortas y sin cruces hasta formar el símbolo oficial: las cuatro esquinas abiertas, con la esquina superior izquierda en terracota. Las letras que no viajan se apagan donde están.
3. **Cierre.** El símbolo queda quieto ≥ 3 s y todas las luces se desvanecen gradualmente. Una sola vez, sin bucle ni reinicio por scroll; al terminar retira su lienzo y sus listeners.

Duración total ≈ 17,5 s: aparece (0–1,6 s) → se organiza (2,2–5,8 s) → saludo formado y quieto (hasta ≈ 8,9 s) → letras que se apagan y drones que viajan (8,9–12 s) → símbolo quieto (≈ 12–15,2 s) → desvanecimiento (15,2–17,5 s). Empieza ≈ 1 s después de que el hero está cargado.

Sin fuegos artificiales, flashes, estelas, sonido ni figuras adicionales. La nieve no cambia.

## Fidelidad del símbolo

La geometría es una copia literal de `assets/logos/makom-capital-group-symbol-negativo.svg` (viewBox −4,4 3,6 168,8 × 168,8): cuatro polilíneas de trazo 12,88 con remate cuadrado y esquina recta —brazos de 46 u, abertura de 36,8 u entre ejes, lado exterior de 141,68 u—; la primera polilínea (esquina superior izquierda) es `#B5472A` y las otras tres `#F5F2EE`. El módulo no dibuja líneas ni un cuadrado cerrado: cada dron es un punto de las dos filas que rellenan el grosor del trazo, con el mismo paso que las letras, y los brazos terminan donde terminan los del original.

- **Color:** blanco cálido para las tres esquinas claras; terracota para los 32 drones de la esquina superior izquierda. Su luz es el terracota de marca algo aclarado en el núcleo (tono medido 15°; el de #B5472A es 12°) para que se lea como luz y no como un punto apagado.
- **Tamaño:** lado de 56–80 px (80 px en escritorio, ≈ ⅕ del ancho del cielo libre), centrado en el mismo punto que el saludo y dentro de la misma zona de cielo. Se siente como una formación lejana, no como un segundo logotipo.
- Si el recurso oficial cambiara, hay que actualizar la constante `SIMBOLO` del módulo; `node scripts/verificar-drones.js --solo simbolo` compara lo dibujado con el SVG del repositorio y falla si divergen.

## Colocación

El módulo calcula el cielo libre con la geometría real del hero: proyecta la fotografía (`object-fit: cover` + `object-position`) y toma la zona de cielo **a la derecha de la punta de la torre** y por encima del skyline; descuenta la cabecera (16 px) y recorta por cualquier contenido del hero con **24 px de aire**. Dentro del hueco elige una o dos líneas (la que dé el saludo más grande y legible, entre 1,75 y 2,15 px por unidad) y el símbolo se forma en el centro del saludo. **Si no cabe la coreografía completa (saludo legible y símbolo de ≥ 56 px), no dibuja nada.**

| Ventana | Resultado |
|---|---|
| ≥ 1280 px | Una línea: ES ≈ 291×39 px, EN ≈ 344×52 px; símbolo de 80 px. A 1440×900, ≥ 112 px a la derecha de la punta de la torre |
| 768–1024 px | Una o dos líneas, siempre a la izquierda del texto del hero |
| Móvil 412–430 px (vertical) y 844×390 | Se dibuja en dos líneas con símbolo de 70–80 px |
| Móvil 414 px en EN, ≤ 390 px y 667×375 horizontal | Se omite: el hueco entre la cabecera y el texto no admite saludo y símbolo legibles |

## Desplazamiento hacia la torre

Toda la coreografía (saludo, transición y símbolo, a la misma altura y con las mismas posiciones relativas) se desplaza hasta **50 px a la izquierda** para acercarla a la torre. El desplazamiento se adapta al espacio real: el borde izquierdo de la formación nunca queda a menos de **72 px de la punta y la antena** (`CFG.separaTorre`), y el lienzo permanece dentro del hero. A 1440×900 el desplazamiento es de 50 px (saludo ES a 109 px de la punta, EN a 84 px); en pantallas donde el margen es menor se reduce (EN a 1366×768: 36 px; EN a 1280×720: 27 px) y, si no hubiera margen, no se mueve. `CFG.desplazar` y `CFG.separaTorre` en el módulo.

## Integración

- Un único `<canvas>` absoluto en las coordenadas del documento, del tamaño del hueco: se desplaza y desaparece con el hero. `pointer-events: none`, `aria-hidden`, `z-index: 48` (bajo la acumulación 49, la nieve 50 y la cabecera). No cambia el layout ni la altura de la página.
- `prefers-reduced-motion: reduce` → nada. Pestaña oculta o hero fuera de la vista → el tiempo no avanza.
- Solo se inyecta un `<script>` en `/` y `/en/`. Con Navidad en `off` no se inyecta nada, y el módulo es inerte aunque se cargara sin el Modo Navidad.

## Configuración (desactivada por defecto)

`navidad/drones/drones.config.json` → `{ "drones": false }`. La variable `NAVIDAD_DRONES` (`0`/`1`) tiene prioridad; un valor inválido detiene el build. Solo tiene efecto con `NAVIDAD_MODO` ≠ `off`. Enganche en `.eleventy.js`: tres líneas (`require`, validación y `aplicar` tras la V3). Opcional para producción: atributo `data-mk-drones-una-vez` en el `<script>` para reproducirlo una sola vez por sesión del navegador. No hay fechas automáticas.

## Vistas previas

```bash
node navidad/drones/vista-previa-drones.js
```

- **A · V3 aprobada, nieve sin drones:** <http://localhost:8095/> (ES) · <http://localhost:8095/en/> (EN)
- **B · la misma V3 + saludo y símbolo de MAKOM en el hero:** <http://localhost:8097/> · <http://localhost:8097/en/>
- Comparación: <http://localhost:8099/> · Original (off): <http://localhost:8090/>

B es un proxy de una copia de A que solo añade el `<script>` de los drones (y una ayuda de revisión) en las dos páginas principales.

### Repetir la secuencia (solo vista previa)

- Recargar la página principal, o pulsar **Alt+Shift+D** (Opción+Mayús+D) con ella abierta, o escribir `MakomHolidayDrones.replay()` en la consola. La tecla vive solo en el servidor de vista previa; el sitio público no tiene ningún control.
- `MakomHolidayDrones.geometria()` devuelve el hueco, la escala, el texto y el lado del símbolo; `MakomHolidayDrones.estado()`, una instantánea de la reproducción (posición, brillo y color de cada dron).

## Capturas

`node scripts/capturar-drones.js` guarda en `navidad/drones/capturas/` el saludo (7,4 s) y el símbolo (13,6 s) ya formados en B —página completa y recorte ampliado— y el mismo recorte en A sin drones, para ES/EN en escritorio, móvil y tableta.

## Referencia de la V3 aprobada

`navidad/v3-aprobada.manifest.json` guarda las huellas SHA-256 de los archivos de la V3 y del HTML/recursos que sirven las vistas previas. Son solo huellas (no copias). `node scripts/verificar-drones.js --solo ref` comprueba que sigue idéntica.

## Archivos

Nuevos: `navidad/drones/holiday-drones-2026.js`, `aplicar-drones.js`, `drones.config.json`, `vista-previa-drones.js`; `navidad/v3-aprobada.manifest.json`; `scripts/verificar-drones.js`, `scripts/capturar-drones.js`; este documento. Modificado: `.eleventy.js` (+3 líneas del enganche). El logo oficial (`assets/logos/`) no se toca.

## Verificación

```bash
node scripts/verificar-drones.js    # referencia V3, secuencia ES/EN, símbolo oficial, geometría, móviles, páginas, build, rendimiento
```

## Limitaciones

- El cielo libre está definido en coordenadas de la fotografía actual (`CFG.cielo` en el módulo): si se cambia la imagen del hero o su encuadre, hay que revisarlo.
- Con hueco justo (414 px) la coreografía puede aparecer en ES y omitirse en EN, porque el texto en inglés ocupa más.
- Con el símbolo en el centro del saludo, solo viajan los drones cercanos al centro; las letras de los extremos se apagan en su sitio (por eso los trayectos son cortos, ≤ 21 % del ancho del saludo).
- Las medidas de CPU se tomaron con render por software, sin GPU.
