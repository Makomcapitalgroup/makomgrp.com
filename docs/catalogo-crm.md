# Feed `/data/catalogo-crm.json` (Catálogo inmobiliario de MAKOM CRM)

Archivo **público** generado en cada build. Lo consume MAKOM CRM cada 10 minutos para mantener su catálogo interno.

## Regla (2026-12-03)
Loyra decide qué nombres de PH o proyecto pueden aparecer públicamente. El feed reproduce **fielmente lo que ya es público** en cada ficha:

1. **Lista explícita de campos** (`CAMPOS_PERMITIDOS` en `scripts/lib/catalogo-crm.js`). Nunca `ubicacionInterna` (incluidos «Edificio / PH» y la dirección interna), descripciones, coordenadas, contactos ni historial.
2. Título y ubicación pública (ES y EN) se copian **tal cual se publican**. Si una ficha deja un nombre en su título, el catálogo del CRM lo muestra igual. Faltantes: el inglés cae al español y los vacíos usan un texto neutro.
3. **Validación**: estructura, estados, referencias únicas, URLs coherentes con el slug, portadas dentro de `_optimizadas` y ningún campo fuera de la lista blanca. Si algo falla, el feed sale vacío con `valido: false`; el CRM lo rechaza y conserva su último catálogo válido. El build del sitio no se detiene.

Los nombres internos del CRM **no** viajan por este archivo ni se publican por registrarse en el CRM.

## Contenido
`schemaVersion`, `valido`, `generadoEn`, `total` y `propiedades[]` con: `referenciaMakom`, `slug`, `urlEs`, `urlEn` (codificadas, ASCII), `titulo`, `tituloEn`, `estado`, `operacion`, `categoriaGeneral`, `ubicacionPublica`, `ubicacionPublicaEn`, `precio {moneda, monto, periodicidad}` y `portada {archivo, ancho, alto}` (miniatura de 480 px; solo disponible y reservada). Estados incluidos: disponible, reservada, vendida, alquilada y archivada; los borradores nunca salen. Clave estable: `referenciaMakom`.

## Prueba
`npm run verificar:catalogo-crm` (sin red ni build; nombres ficticios; comprueba también el contenido real).

## Feed V2 `/data/catalogo-crm-v2.json` (2026-12-10)
Segundo endpoint, **independiente**, para Comparativas Inmobiliarias de MAKOM CRM. El V1 (`/data/catalogo-crm.json`) **no cambia** (el consumidor actual lo valida con lista blanca estricta y rechaza cualquier campo nuevo). `schemaVersion: 2`; cada ítem trae exactamente los campos del V1 más tres bloques opcionales:
- `caracteristicas`: `tipo`, `recamaras`/`banos` (`{min, max, desde}`; baños en múltiplos de 0,5), `estacionamientos`, `superficie {totalM2, interiorM2}`, `anoConstruccion`, `piso`, `entrega {condicion}`, `amenidades` y `detalles` (valor + etiqueta ES/EN).
- `precioDetalle`: `fechaReferencia` (AAAA-MM) y `modelos [{etiqueta, etiquetaEn, monto, desde}]`.
- `fotos`: `portada.variantes` (800 y 1200 px) y hasta 5 de `galeria` (600 y 1200 px), WebP, con ancho, alto y ruta de `_optimizadas`.
Reglas: lista blanca explícita en cada nivel (`CAMPOS_V2`, `scripts/lib/catalogo-crm-v2.js`); dato ausente = `null` (nunca 0); no se deduce nada de textos ambiguos; valores fuera de rango se descartan y se avisan en el build; nunca `ubicacionInterna`, descripciones, coordenadas, asesor, planos, vídeo ni SEO. Las fotos reutilizan **exactamente** las variantes que el build ya genera para cada ficha (no se crean imágenes nuevas: `_site` crece solo lo que pesa el feed, ~141 KB). Si la validación falla, el feed sale vacío con `valido: false`.

Pruebas: `npm run verificar:catalogo-crm-v2` (sin red ni build). Informe de cobertura e inconsistencias del contenido real (solo lectura): `node scripts/informe-catalogo-v2.js`.
