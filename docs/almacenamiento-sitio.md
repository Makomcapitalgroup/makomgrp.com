# Almacenamiento del sitio (GitHub Pages)

GitHub Pages admite como máximo **1.000 MB** por sitio publicado. Hasta diciembre de 2026 `_site/` pesaba **967.268.843 bytes** porque copiaba
completos los ~300 originales de `assets/propiedades/uploads/` aunque las páginas solo usan sus versiones optimizadas. Desde esta intervención
`_site/` pesa ≈ **169,4 MB** y el margen pasó de ~33 MB a ~830 MB. Los originales **siguen en el repositorio, intactos**.

## Cómo funciona

| Qué | Dónde | Resultado en `_site/` |
|---|---|---|
| Originales (`assets/propiedades/uploads/*`) | repositorio (los lee el build: eleventy-img, portadas Open Graph, miniaturas del listado) | **No se copian**, salvo los que se indican abajo |
| Versiones optimizadas de las páginas | `_optimizadas/` (eleventy-img) | Igual que antes |
| Originales que el sitio generado **referencia** (portadas de Perspectivas, imagen Open Graph de un proyecto, videos `.mp4`) | se detectan escaneando la salida del build | Se copian (como antes) |
| Originales de campos **nativos** de Decap (Imagen social, Planos, Póster, archivos de video), cuya vista previa del panel usa la ruta pública | se derivan de `admin/config.yml` y del contenido | Se copian |
| Miniatura WebP de 640 px de **cada** foto | `_miniaturas/<archivo>.webp` | Se generan en cada build (≈ 9 MB las 300) |

Todo es automático: una propiedad, proyecto o asesor nuevo no requiere tocar ninguna lista. El código está en
[`scripts/almacenamiento-sitio.js`](../scripts/almacenamiento-sitio.js) y se engancha en [`.eleventy.js`](../.eleventy.js) (`copiarAssetsSinUploads` y el
evento `eleventy.after`).

### El panel administrativo

Decap dibuja las fotos ya guardadas con su **ruta pública**. Como el original ya no se publica, `admin/galeria-fotos.js` (`miniaturaDe`) pide la
miniatura `/assets/propiedades/_miniaturas/<archivo>.webp` y, si falla o aún no existe, vuelve **una sola vez** a la ruta original (nunca en bucle).
Las fotos nuevas de la sesión de edición se ven con su copia local (`blob:`) mientras la propiedad está abierta. Tras publicar, la miniatura aparece
cuando termina el despliegue (≈ 3 minutos): hasta entonces, reabrir la propiedad puede mostrar la foto sin vista previa (con el sitio anterior ocurría
igual, porque el original tampoco estaba publicado antes del despliegue).

### Qué no se hace

- No se elimina, mueve ni recomprime ninguna fotografía original. No se reescribe el historial.
- Las miniaturas nunca son mayores de 640 px ni aparecen para archivos que antes no fueran públicos: todos los originales de `uploads/` ya se
  publicaban completos y el repositorio es público.

## Limitación: URLs antiguas de los originales

Antes, cualquier original era accesible en `https://makomgrp.com/assets/propiedades/uploads/<archivo>`. Ahora esa URL **responde 404** para los
originales que el sitio no usa. Se evaluó redirigirlas a su versión optimizada y **no es viable** con la infraestructura actual:

- El sitio se sirve directamente desde GitHub Pages (`server: GitHub.com`, registros A de GitHub, DNS en el registrador). Pages **no admite redirecciones
  del servidor** (ni `_redirects`, ni reglas de reescritura).
- Una `404.html` con JavaScript solo ayudaría a quien abra la URL en el navegador; **no** a etiquetas `<img>` de otros sitios, buscadores, WhatsApp ni
  redes sociales, que son los usos realistas de un enlace directo a una foto.
- Una redirección real exigiría un CDN o proxy externo (p. ej. Cloudflare) delante del dominio: un servicio nuevo que no se justifica solo para esto.
- Los archivos que la web **sí** usa (portadas de Perspectivas, Open Graph, videos) mantienen su URL de siempre.

Las páginas del sitio y sus datos estructurados/Open Graph no enlazan a originales no publicados (se verificó que no hay referencias rotas nuevas).

## Protección automática del tamaño

[`scripts/verificar-tamano-sitio.js`](../scripts/verificar-tamano-sitio.js) corre al final de `npm run build` (también en CI) y mide el tamaño efectivo de
`_site/` **en bytes y unidades decimales** (1 MB = 1.000.000 bytes; límite = 1.000 MB):

| Tamaño de `_site/` | Estado | Efecto |
|---|---|---|
| menos de 750 MB | normal | una línea informativa |
| desde 750 MB | advertencia | anotación `warning` en los registros de CI |
| desde 900 MB | advertencia crítica | anotación `warning` crítica |
| desde 1.000 MB | **bloqueo** | el build falla (y con él el despliegue) con un mensaje explicativo |

Informa tamaño total, porcentaje utilizado y margen disponible (más los mayores consumos cuando hay advertencia) y escribe un resumen en el paso de
GitHub Actions. **Solo mide: nunca modifica contenido ni elimina archivos.** Para ver el estado sin construir: `npm run verificar:tamano`.

## Pruebas

- `npm run verificar:almacenamiento` — umbrales, formato, publicación selectiva de originales, miniaturas, protección contra rutas fuera de `uploads/`,
  originales intactos (31 comprobaciones; solo usa carpetas temporales).
- `node scripts/verificar-galeria-widget.js` — Decap real; con `SERVIR_SITIO=1` sirve `/assets` desde `_site/` (sin originales) y ejecuta el grupo 20
  (el panel con miniaturas y el respaldo al original). Requiere un build previo.
