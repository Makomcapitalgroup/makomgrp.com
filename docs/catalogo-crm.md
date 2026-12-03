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
