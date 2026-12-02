-- Rendimiento de las lecturas de la docente. No cambia quién ve qué.
--
-- 1. Políticas de lectura más baratas. Las de abajo llamaban a
--    privado.es_mi_estudiante(estudiante_id) / es_mi_curso(curso_id) una vez POR
--    FILA (una función security definer no se puede expandir dentro de la
--    consulta). En resultados_actividad eso es una llamada por partida del
--    historial, y la política de rondas_resultado mira resultados_actividad, así
--    que también una por ronda. Ahora la lista de cursos / estudiantes de la
--    docente se calcula una vez por consulta y cada fila solo se busca en ella
--    (el patrón `columna in (select función())` que recomienda Supabase).
--    Mismo resultado: «x in (mis_estudiantes())» es exactamente es_mi_estudiante(x).
--    Solo se tocan las políticas de lectura que usan las pantallas que se
--    refrescan o leen historial; las de insertar o editar una fila siguen igual.
--
-- 2. ultimas_emociones_curso(p_curso): la última emoción de cada niño del curso
--    buscándola por el índice (estudiante_id, fecha desc). La vista
--    ultimas_emociones hace `distinct on` sobre todas las emociones visibles antes
--    de filtrar por curso, y Salas la pide cada 5 segundos. La vista se mantiene
--    (la app la usa si esta migración no está aplicada).
--
-- No depende de 20261103180000_metricas_banco_plan.sql: se puede aplicar antes o
-- después. Para deshacerla, ver el final del archivo.

-- ---------------------------------------------------------------------------
-- 1. Cursos y estudiantes de la docente, una vez por consulta
-- ---------------------------------------------------------------------------

create function privado.mis_cursos() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.cursos c where c.docente_id = (select auth.uid())
$$;

create function privado.mis_estudiantes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id
  from public.estudiantes e
  join public.cursos c on c.id = e.curso_id
  where c.docente_id = (select auth.uid())
$$;

revoke all on function privado.mis_cursos() from public, anon;
revoke all on function privado.mis_estudiantes() from public, anon;
grant execute on function privado.mis_cursos() to authenticated;
grant execute on function privado.mis_estudiantes() to authenticated;

-- `alter policy` cambia la condición sin dejar un instante sin política.
alter policy "docente ve sus estudiantes" on public.estudiantes
  using (curso_id in (select privado.mis_cursos()));

alter policy "docente ve emociones" on public.registros_emocion
  using (estudiante_id in (select privado.mis_estudiantes()));

alter policy "docente ve resultados" on public.resultados_actividad
  using (estudiante_id in (select privado.mis_estudiantes()));

alter policy "docente ve observaciones" on public.observaciones
  using (estudiante_id in (select privado.mis_estudiantes()));

alter policy sesiones_docente on public.sesiones_alumno
  using (estudiante_id in (select privado.mis_estudiantes()))
  with check (estudiante_id in (select privado.mis_estudiantes()));

alter policy progreso_docente on public.progreso_sala
  using (estudiante_id in (select privado.mis_estudiantes()))
  with check (estudiante_id in (select privado.mis_estudiantes()));

-- rondas_resultado no cambia: su política busca el resultado por su clave y
-- ahora la de resultados_actividad es barata.

-- ---------------------------------------------------------------------------
-- 2. Última emoción de cada niño del curso
-- ---------------------------------------------------------------------------

-- security invoker: rigen las políticas de quien llama (las mismas de la vista).
create function public.ultimas_emociones_curso(p_curso uuid)
returns table (estudiante_id uuid, emocion public.emocion, fecha timestamptz)
language sql stable security invoker set search_path = '' as $$
  select e.id, u.emocion, u.fecha
  from public.estudiantes e
  cross join lateral (
    select r.emocion, r.fecha
    from public.registros_emocion r
    where r.estudiante_id = e.id
    order by r.fecha desc
    limit 1
  ) u
  where e.curso_id = p_curso
$$;

revoke all on function public.ultimas_emociones_curso(uuid) from public, anon;
grant execute on function public.ultimas_emociones_curso(uuid) to authenticated;

-- PostgREST recarga su caché de funciones al terminar (para que la app la vea).
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Para deshacer (a mano, si hiciera falta):
--   alter policy "docente ve sus estudiantes" on public.estudiantes using (privado.es_mi_curso(curso_id));
--   alter policy "docente ve emociones" on public.registros_emocion using (privado.es_mi_estudiante(estudiante_id));
--   alter policy "docente ve resultados" on public.resultados_actividad using (privado.es_mi_estudiante(estudiante_id));
--   alter policy "docente ve observaciones" on public.observaciones using (privado.es_mi_estudiante(estudiante_id));
--   alter policy sesiones_docente on public.sesiones_alumno
--     using (privado.es_mi_estudiante(estudiante_id)) with check (privado.es_mi_estudiante(estudiante_id));
--   alter policy progreso_docente on public.progreso_sala
--     using (privado.es_mi_estudiante(estudiante_id)) with check (privado.es_mi_estudiante(estudiante_id));
--   drop function public.ultimas_emociones_curso(uuid);
--   drop function privado.mis_estudiantes();
--   drop function privado.mis_cursos();
-- (la app sigue funcionando sin la función: vuelve a la vista).
-- ---------------------------------------------------------------------------
