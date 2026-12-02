-- El recreo es siempre el patio: el dibujo y los globos ahora son zonas dentro
-- de él (frontend/src/contenido/parque.ts) y la docente ya no elige actividad.
-- parque_alumno y enviar_mensaje solo atienden recreos con actividad 'parque'
-- (20261103120000_salas_conectadas_recreo.sql): sin esto, un recreo que estaba
-- en «dibujo», «globos» o «juegos» quedaría sin compañeros ni saludos.
-- La columna se mantiene (con su valor por defecto 'parque') para no romper
-- versiones anteriores de la app mientras se actualizan.

update public.salas
set actividad = 'parque', juegos = '{}'
where tipo = 'recreo' and (actividad <> 'parque' or juegos <> '{}');
