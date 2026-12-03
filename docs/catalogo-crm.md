# Feed `/data/catalogo-crm.json` (Catálogo inmobiliario de MAKOM CRM)

Archivo **público** generado en cada build. Lo consume MAKOM CRM cada 10 minutos para mantener su catálogo interno. No contiene nada privado.

## Regla comercial permanente
Ninguna propiedad muestra públicamente el nombre real del PH o proyecto. Por eso el feed:

1. Copia solo una **lista explícita de campos** (`CAMPOS_PERMITIDOS` en `scripts/lib/catalogo-crm.js`). Nunca `ubicacionInterna`, `edificioPH`, dirección interna, descripciones, coordenadas ni contactos.
2. **Sanea** título y ubicación pública (ES y EN): quita los nombres de PH ya identificados (los de `ubicacionInterna.edificioPH` de las fichas y, opcionalmente, los de la variable de entorno `MAKOM_NOMBRES_PROTEGIDOS`, separados por `;` o salto de línea) y cualquier «PH Nombre» / «P.H. Nombre» con mayúscula. Si el texto queda vacío usa uno neutro.
3. **Valida** el resultado. Si algo prohibido sobrevive, el feed sale vacío con `valido: false`; el CRM lo rechaza y conserva su último catálogo válido. El build del sitio **no** se detiene.
4. Los avisos del build solo nombran la referencia MAKOM y el campo, nunca el nombre (los registros de Actions de un repositorio público son visibles).

Excepción deliberada: `slug`, `urlEs` y `urlEn` (direcciones públicas, ya expuestas). El CRM las necesita para compartir el enlace real. Si un enlace contiene un nombre, se corrige con el campo «Enlace limpio» de la ficha; es una decisión de contenido.

## Contenido
`schemaVersion`, `valido`, `generadoEn`, `total` y `propiedades[]` con: `referenciaMakom`, `slug`, `urlEs`, `urlEn` (codificadas para ser ASCII), `titulo`, `tituloEn`, `estado`, `operacion`, `categoriaGeneral`, `ubicacionPublica`, `ubicacionPublicaEn`, `precio {moneda, monto, periodicidad}` y `portada {archivo, ancho, alto}` (miniatura de 480 px; solo disponible y reservada).

Estados incluidos: disponible, reservada, vendida, alquilada y archivada. Los borradores nunca salen. La clave estable es `referenciaMakom`.

## Prueba
`npm run verificar:catalogo-crm` (sin red ni build; usa nombres ficticios y comprueba también el contenido real sin imprimir nombres).

## Pendiente (bloque aparte)
Cuando se retire `ubicacionInterna.edificioPH` del repositorio, la lista de nombres protegidos dejará de salir de las fichas: pasará a la variable de entorno `MAKOM_NOMBRES_PROTEGIDOS` (secreto de Actions, nunca en el repositorio).
