# MAKOM Holiday Drones (variante experimental del Modo Navidad 2026)

Formación de luces de drones en el cielo del hero de la página principal que reproduce el logotipo horizontal de MAKOM con el saludo «FELICES FIESTAS». **Experimental, opcional y desactivada por defecto.** No modifica la V3 aprobada del Modo Navidad (nieve, destellos, acumulación, suelo): ninguno de sus archivos ha cambiado.

## Qué hace (composición «logotipo horizontal»)

La formación reproduce la estructura del logotipo horizontal de MAKOM, sustituyendo «MAKOM CAPITAL GROUP» por el saludo:

```
[símbolo]   FELICES        (EN: SEASON’S)
            FIESTAS        (EN: GREETINGS)
```

- **Símbolo** a la izquierda, tal como estaba construido (128 drones, 32 de ellos terracota en la esquina superior izquierda; ver «Fidelidad del símbolo»).
- **Dos líneas de texto** a la derecha, en mayúsculas de trazo fino hechas con puntos individuales: «FELICES» arriba y «FIESTAS» abajo, alineadas a la izquierda. En español las letras son algo más anchas (F, E y L un 20 %, T, C y S un 10 %, A un 6 %) y el espacio entre caracteres es un 28 % mayor (`CFG.es`); la versión inglesa usa la tipografía base, sin cambios. El bloque de texto tiene la altura del símbolo (la línea superior se alinea con su borde superior y la inferior con el inferior) y la separación símbolo–texto es el 26 % del lado del símbolo (28 % en el logotipo).
- **Secuencia de izquierda a derecha, una sola vez** (≈ 15,1 s): luces tenues → el símbolo se forma primero (0,1–4,8 s) y, sin desaparecer, los drones siguen formando «FELICES» y «FIESTAS» hacia la derecha (2,0–8,9 s) → toda la composición queda formada a la vez y quieta ≥ 3,5 s (≈ 8,9–12,6 s) → desvanecimiento gradual. Sin bucle ni reinicio por scroll; al terminar retira su lienzo y sus listeners.
- Mismos drones, luz, colores y movimientos (aparición tenue, viaje corto y suave con ligera curvatura, respiración casi imperceptible) que en el show aprobado. Sin fuegos artificiales, flashes, estelas, sonido ni figuras adicionales. La nieve no cambia.

## Fidelidad del símbolo

La geometría es una copia literal de `assets/logos/makom-capital-group-symbol-negativo.svg` (viewBox −4,4 3,6 168,8 × 168,8): cuatro polilíneas de trazo 12,88 con remate cuadrado y esquina recta —brazos de 46 u, abertura de 36,8 u entre ejes, lado exterior de 141,68 u—; la primera polilínea (esquina superior izquierda) es `#B5472A` y las otras tres `#F5F2EE`. El módulo no dibuja líneas ni un cuadrado cerrado: cada dron es un punto de las dos filas que rellenan el grosor del trazo y los brazos terminan donde terminan los del original. A escala máxima el símbolo mide 80 px y el paso entre drones es de 3,98 px, igual que en el show aprobado.

## Colocación

El módulo calcula el cielo libre con la geometría real del hero: proyecta la fotografía (`object-fit: cover` + `object-position`) y toma la zona de cielo **a la derecha de la punta de la torre** y por encima del skyline; descuenta la cabecera (16 px) y recorta por cualquier contenido del hero con **24 px de aire**. La composición (símbolo + dos líneas) se dimensiona con el mayor tamaño legible (hasta 2,0 px por unidad) y se centra en el hueco. **Si no cabe con la escala mínima, no dibuja nada.**

| Ventana | Resultado |
|---|---|
| ≥ 1280 px | ES ≈ 242×77 px, EN ≈ 268×77 px; símbolo de 80 px |
| 768–1024 px | Misma composición a menor escala (símbolo de 53–80 px), siempre a la izquierda del texto del hero |
| Móvil 412–430 px (vertical) y 844×390 | Símbolo de 58–67 px; ES y EN caben (en ES, algo menor que antes de ensanchar las letras) |
| Móvil 390 px | ES cabe a la escala mínima (símbolo de 53 px); EN se omite |
| Escala mínima | 1,28 px por unidad (puntos a ≈ 2,5 px). Si no cabe, no se dibuja nada |

## Desplazamiento hacia la torre

Toda la composición (a la misma altura y con las mismas posiciones relativas) se desplaza hasta **50 px a la izquierda** para acercarla a la torre. El desplazamiento se adapta al espacio real: el borde izquierdo de la formación nunca queda a menos de **72 px de la punta y la antena** (`CFG.separaTorre`), y el lienzo permanece dentro del hero. A 1440×900 el desplazamiento es de 50 px (saludo ES a 109 px de la punta, EN a 84 px); en pantallas donde el margen es menor se reduce (EN a 1366×768: 36 px; EN a 1280×720: 27 px) y, si no hubiera margen, no se mueve. `CFG.desplazar` y `CFG.separaTorre` en el módulo.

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
- `MakomHolidayDrones.geometria()` devuelve el hueco, la escala, el texto, el lado del símbolo y el ancho de la composición; `MakomHolidayDrones.estado()`, una instantánea de la reproducción (posición, brillo y color de cada dron).

## Capturas

`node scripts/capturar-drones.js` guarda en `navidad/drones/capturas/` la composición a medio construir (6 s) y completa (11 s) en B —página completa y recorte ampliado— y el mismo recorte en A sin drones, para ES/EN en escritorio, móvil y tableta.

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
- En EN el texto es más ancho (SEASON’S / GREETINGS): a 390 px de ancho se omite, aunque en ES cabe.
- `scripts/verificar-drones.js` y `scripts/capturar-drones.js` (tiempos de captura ya actualizados) describen todavía la versión anterior (saludo + transición al símbolo): hay que actualizar sus expectativas antes de publicar esta rama.
- Las medidas de CPU se tomaron con render por software, sin GPU.
