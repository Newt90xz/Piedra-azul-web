# Nueva cabeza chibi y limpieza de la tienda

Contexto para Claude Code. Encargado: Mati. Leer entero antes de tocar código.

## Qué queremos

El personaje actual (formas geométricas, 131 dibujos en `frontend/src/assets/personaje/`) no gusta y se reemplaza entero. Partimos de cero con una **cabeza chibi nueva**, de frente, que será la base de todas las caras. Después Mati irá agregando ojos, cejas, bocas y pelos de a poco.

Esta tarea es **solo el primer paso**:

1. Instalar la cabeza nueva y las tres partes iniciales.
2. Limpiar la tienda: sacar todos los artículos actuales del catálogo y de la base de datos.
3. Dejar la estructura lista para agregar partes nuevas fácilmente.

El parque y el cuerpo quedan para después.

## Archivos que vienen en esta carpeta

| Archivo | Qué es |
|---|---|
| `cabeza_base.svg` | Cabeza y orejas, sin cuello. Usa `var(--piel)` |
| `ojos_basicos.svg` | Ojos iniciales, gratis |
| `cejas_basicas.svg` | Cejas iniciales, gratis |
| `boca_basica.svg` | Boca y nariz iniciales, gratis |
| `vista_previa.png` | Cómo se ve armada, en tres tonos de piel |
| `plantilla_dibujo.png` | Hoja para que Mati dibuje partes nuevas encima |

Todos usan el mismo lienzo y se superponen en este orden: pelo de atrás → cabeza → ojos → cejas → boca → pelo de adelante.

## Especificación de las partes nuevas

Reemplaza a `docs/avatares-tienda-playground/imagenes.md` en lo que toca a la cabeza.

| Parámetro | Valor |
|---|---|
| Lienzo | `viewBox="0 0 512 512"`, fondo transparente |
| Contorno | `#4d3a3c`, grosor 4.5, puntas y uniones redondeadas |
| Colores que cambian | `var(--piel)` y `var(--pelo)`; lo comprado lleva colores fijos |
| Prohibido | `<script>`, `<style>`, degradados, filtros y atributos `id` (salvo los grupos `atras`/`adelante` del pelo) |
| Cabeza | De x=94 a x=418 y de y=58 a y=430. Mentón en (256, 430) |
| Orejas | Llegan hasta x≈58 y x≈454, entre y=236 y y=376 |
| Ojos | Línea de ojos en y=280. Centros en (176, 280) y (336, 280), unos 62 × 66 cada uno |
| Cejas | Alrededor de y=194 |
| Nariz | (256, 342) |
| Boca | Centro en (256, 371) |
| Pelo | Dos grupos: `<g id="atras">` (detrás de la cabeza) y `<g id="adelante">` (flequillo y lo que tapa la frente). Mismo mecanismo que hoy en `Personaje.tsx` |

## Decisiones que debes preguntarle a Mati antes de programar

1. **Cómo se ve el personaje mientras no hay cuerpo.** Propuesta: en toda la app (entrada, encabezado del niño, panel de la docente y tienda) se muestra solo la cabeza. En el parque, mostrar solo la cabeza provisoriamente o esconder el parque hasta tener cuerpo. Mati elige.
2. **Pelo sin artículos todavía.** Hoy `pelo` es obligatorio y `guardar_personaje` lo valida. Propuesta: permitir que no haya pelo (campo opcional o un artículo `pelo_ninguno` gratis) hasta que existan pelos nuevos.
3. **Expresiones.** El campo `expresion` (`feliz`, `tranquilo`, `triste`, `enojado`) lo usan la app y la base. Propuesta: mantener el campo y sus cuatro valores. Mientras no haya dibujos de expresiones, las cuatro usan `boca_basica` y `cejas_basicas`. Más adelante cada expresión cambiará boca y cejas.
4. **Qué se borra del disco.** Propuesta: borrar todos los SVG viejos de `frontend/src/assets/personaje/` excepto lo que todavía use el parque, si Mati decide mantenerlo.

## Base de datos

Crear **una migración nueva** con fecha posterior a la última de `supabase/migrations/`. No editar migraciones anteriores.

Ojo: `20261103120000_salas_conectadas_recreo.sql` figura como **pendiente de aplicar** en `docs/avatares-tienda-playground/README.md`. Confirmar con Mati el estado real de la base antes de escribir la nueva.

La migración debe:

1. **Devolver las monedas** gastadas a cada estudiante: la suma de `privado.articulos.precio` de lo que tiene en `public.articulos_comprados`. Se hizo igual con los avatares de emoji en `20261102120000_personaje_y_parque.sql`.
2. **Vaciar** `public.articulos_comprados` y `privado.articulos`.
3. **Insertar el catálogo nuevo**, con el formato exacto que revisa `tienda.test.ts`:
   `insert into privado.articulos (id, espacio, precio) values ('ojos_basicos', 'ojos', 0), ...`
4. **Reiniciar `estudiantes.personaje`** al personaje por defecto nuevo, para que nadie quede apuntando a artículos borrados.
5. **Actualizar `public.guardar_personaje`** a los campos nuevos (ojos, cejas, boca, y pelo según la decisión 2). Mantener la validación campo a campo y `privado.puede_usar`.

Es una migración de un solo sentido: aplicarla **al mismo tiempo** que se publica el código. Después regenerar `frontend/src/datos/baseDatos.ts`.

## Código

- `frontend/src/contenido/tienda.ts`: `ARTICULOS` queda solo con las partes nuevas. Agregar los espacios `cejas` y `boca` al tipo `Espacio`.
- `frontend/src/contenido/personaje.ts`: un solo personaje base por ahora. `PIELES` y `COLORES_PELO` se mantienen.
- `frontend/src/ui/Personaje.tsx`: armar con el orden nuevo de capas. Agregar una vista `cabeza` con un `viewBox` que encuadre la cabeza y las orejas, más o menos `40 40 432 400`.
- `frontend/src/dominio/tipos.ts`: tipo `Personaje` con los campos nuevos.
- `frontend/src/paginas/aula/Tienda.tsx`: que funcione con un catálogo casi vacío y muestre las pestañas de ojos, cejas, boca y pelo.
- `frontend/src/contenido/tienda.test.ts`: ajustar las pruebas a los espacios nuevos. Deben seguir comprobando que cada artículo tiene su dibujo y que el precio coincide con la migración.
- Repositorio demo (`VITE_DEMO=si`): que también parta limpio.

## Para agregar una parte nueva después

Esto queda como receta en `docs/avatares-tienda-playground/tecnico.md`:

1. Guardar el SVG en `frontend/src/assets/personaje/<espacio>/<id>.svg`, cumpliendo la especificación de arriba.
2. Sumarlo a `ARTICULOS` en `tienda.ts`.
3. Crear una migración con su `insert into privado.articulos`.
4. Correr `pnpm test`.

## Documentación que actualizar

- `docs/avatares-tienda-playground/README.md`: nuevo estado y decisiones.
- `docs/avatares-tienda-playground/imagenes.md`: especificación nueva de la cabeza.
- `docs/avatares-tienda-playground/catalogo.md`: catálogo nuevo.
- Inventario RNF-11 (en `imagenes.md`): cabeza y partes iniciales hechas por el equipo con asistencia de Claude, código SVG propio, noviembre de 2026. Las proporciones se tomaron de una referencia chibi genérica; no se calcó ni se incluyó ninguna imagen ajena.

## Antes de terminar

- `pnpm test` y build de producción.
- Probar en modo demo: entrar como niño, ver la cabeza, abrir la tienda y cambiar ojos, cejas y boca.
- Revisar con `git status` que no entre nada de `.claude/` al commit (ver `CLAUDE.local.md`).
