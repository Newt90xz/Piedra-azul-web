-- Clave de emojis del alumno: para entrar a su perfil, el niño toca su foto y
-- luego sus 3 emojis, en orden, en una grilla fija de 9 (sin escribir nada).
-- La docente ve la clave de cada niño, la regenera y la imprime en una tarjeta.
-- 3 errores seguidos bloquean el perfil 5 minutos (la docente puede desbloquearlo
-- antes): así un compañero no puede probar combinaciones hasta acertar.
--
-- OPCIONAL POR CURSO (cursos.pide_clave, apagado por defecto). Mientras un curso
-- no la active, sus niños entran como antes: entrar_alumno(uuid) sigue igual y
-- las versiones de la app sin claves funcionan sin cambios. Al activarla, ese
-- curso solo deja entrar con entrar_alumno(uuid, text[]) y la clave correcta.
--
-- Mismos emojis que frontend/src/contenido/claves.ts.

create function privado.emojis_clave() returns text[]
language sql immutable set search_path = '' as $$
  select array['perro', 'gato', 'pez', 'manzana', 'flor', 'estrella', 'sol', 'auto', 'pelota']
$$;
revoke all on function privado.emojis_clave() from public, anon, authenticated;

-- 3 emojis distintos al azar. gen_random_uuid usa el generador seguro de
-- Postgres; los bytes 6 y 8 del UUID tienen bits fijos y no se usan.
create function privado.nueva_clave() returns text[]
language plpgsql volatile set search_path = '' as $$
declare
  v_emojis text[] := privado.emojis_clave();
  v_n integer := cardinality(v_emojis);
  v_clave text[] := '{}';
  v_azar bytea;
  v_byte integer;
  v_emoji text;
begin
  while cardinality(v_clave) < 3 loop
    v_azar := uuid_send(gen_random_uuid());
    for i in 0..15 loop
      continue when i in (6, 8);
      v_byte := get_byte(v_azar, i);
      -- Descarta el resto para que todos los emojis salgan con la misma probabilidad.
      continue when v_byte >= 256 - 256 % v_n;
      v_emoji := v_emojis[1 + v_byte % v_n];
      continue when v_emoji = any (v_clave);
      v_clave := v_clave || v_emoji;
      exit when cardinality(v_clave) = 3;
    end loop;
  end loop;
  return v_clave;
end;
$$;
revoke all on function privado.nueva_clave() from public, anon, authenticated;

create table public.claves_alumno (
  estudiante_id uuid primary key references public.estudiantes (id) on delete cascade,
  clave text[] not null check (cardinality(clave) = 3 and clave <@ privado.emojis_clave()),
  generada_en timestamptz not null default now(),
  -- Errores seguidos desde la última entrada correcta.
  fallos smallint not null default 0 check (fallos >= 0),
  bloqueada_hasta timestamptz
);

alter table public.claves_alumno enable row level security;
create policy claves_docente on public.claves_alumno
  for select to authenticated using (privado.es_mi_estudiante(estudiante_id));
revoke all on public.claves_alumno from anon, authenticated;
-- La docente solo lee: la clave cambia con regenerar_clave_alumno.
grant select on public.claves_alumno to authenticated;

-- Todo perfil nuevo nace con su clave.
create function privado.clave_de_estudiante_nuevo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.claves_alumno (estudiante_id, clave) values (new.id, privado.nueva_clave())
  on conflict (estudiante_id) do nothing;
  return new;
end;
$$;
revoke all on function privado.clave_de_estudiante_nuevo() from public, anon, authenticated;

create trigger estudiantes_clave after insert on public.estudiantes
  for each row execute function privado.clave_de_estudiante_nuevo();

-- Los perfiles que ya existen.
insert into public.claves_alumno (estudiante_id, clave)
select id, privado.nueva_clave() from public.estudiantes
on conflict (estudiante_id) do nothing;

-- ---------------------------------------------------------------------------
-- Entrar (rol anon)
-- ---------------------------------------------------------------------------

-- La docente decide si su curso pide clave. Apagado: todo sigue como antes.
alter table public.cursos add column pide_clave boolean not null default false;

-- Abre la sesión del dispositivo (lo común a entrar con y sin clave). Quien
-- llama ya tomó el candado del niño y revisó que el perfil existe.
create function privado.abrir_sesion_alumno(p_estudiante uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_token uuid := gen_random_uuid();
  v_visto timestamptz;
begin
  select visto_en into v_visto from public.sesiones_alumno where estudiante_id = p_estudiante;
  if found and v_visto > now() - interval '10 minutes' then
    raise exception 'perfil_ocupado';
  end if;
  insert into public.sesiones_alumno (estudiante_id, token_hash)
  values (p_estudiante, privado.hash_token(v_token))
  on conflict (estudiante_id) do update
    set token_hash = excluded.token_hash, iniciada_en = now(), visto_en = now();
  -- La anterior quedó abierta si el dispositivo se apagó sin salir.
  update public.sesiones_registro set fin = visto_en where estudiante_id = p_estudiante and fin is null;
  insert into public.sesiones_registro (estudiante_id) values (p_estudiante);
  return v_token;
end;
$$;
revoke all on function privado.abrir_sesion_alumno(uuid) from public, anon, authenticated;

-- Sin clave: igual que antes (20261103180000), salvo en un curso que pide clave.
create or replace function public.entrar_alumno(p_estudiante uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_pide boolean;
begin
  -- Dos dispositivos que eligen al mismo niño a la vez.
  perform pg_advisory_xact_lock(hashtextextended(p_estudiante::text, 0));
  select c.pide_clave into v_pide
  from public.estudiantes e join public.cursos c on c.id = e.curso_id
  where e.id = p_estudiante and e.activo;
  if not found then
    raise exception 'perfil_invalido';
  end if;
  if v_pide then
    raise exception 'clave_requerida';
  end if;
  return privado.abrir_sesion_alumno(p_estudiante);
end;
$$;

-- Con clave. Devuelve el token del dispositivo, o null si la clave no es la del
-- niño (no lanza error: un error desharía la cuenta de fallos). La clave se
-- revisa aunque el curso no la pida.
-- Errores: perfil_invalido, perfil_bloqueado, perfil_ocupado.
create function public.entrar_alumno(p_estudiante uuid, p_clave text[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c public.claves_alumno;
begin
  -- Mismo candado que sin clave: además, los intentos se cuentan uno a uno.
  perform pg_advisory_xact_lock(hashtextextended(p_estudiante::text, 0));
  if not exists (select 1 from public.estudiantes where id = p_estudiante and activo) then
    raise exception 'perfil_invalido';
  end if;

  select * into c from public.claves_alumno where estudiante_id = p_estudiante;
  if not found then
    insert into public.claves_alumno (estudiante_id, clave) values (p_estudiante, privado.nueva_clave())
    returning * into c;
  end if;
  if c.bloqueada_hasta > now() then
    raise exception 'perfil_bloqueado';
  end if;
  if p_clave is distinct from c.clave then
    update public.claves_alumno
    set fallos = case when fallos + 1 >= 3 then 0 else fallos + 1 end,
        bloqueada_hasta = case when fallos + 1 >= 3 then now() + interval '5 minutes' else bloqueada_hasta end
    where estudiante_id = p_estudiante;
    return null;
  end if;

  update public.claves_alumno set fallos = 0, bloqueada_hasta = null where estudiante_id = p_estudiante;
  return privado.abrir_sesion_alumno(p_estudiante);
end;
$$;

revoke execute on function public.entrar_alumno(uuid), public.entrar_alumno(uuid, text[]) from public;
grant execute on function public.entrar_alumno(uuid), public.entrar_alumno(uuid, text[]) to anon, authenticated;

-- La lista de perfiles avisa si cada niño debe tocar su clave. Las versiones de
-- la app sin claves ignoran la columna nueva.
drop function public.perfiles_alumnos();
create function public.perfiles_alumnos()
returns table (id uuid, nombre text, personaje jsonb, color text, ocupado boolean, pide_clave boolean)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.nombre, e.personaje, e.color,
         coalesce(s.visto_en > now() - interval '10 minutes', false),
         c.pide_clave
  from public.estudiantes e
  join public.cursos c on c.id = e.curso_id
  left join public.sesiones_alumno s on s.estudiante_id = e.id
  where e.activo
  order by e.nombre, e.id;
$$;
revoke execute on function public.perfiles_alumnos() from public;
grant execute on function public.perfiles_alumnos() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Docente
-- ---------------------------------------------------------------------------

-- Clave nueva (la anterior deja de servir). También quita el bloqueo.
create function public.regenerar_clave_alumno(p_estudiante uuid)
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_clave text[] := privado.nueva_clave();
begin
  if not privado.es_mi_estudiante(p_estudiante) then
    raise exception 'perfil_invalido';
  end if;
  insert into public.claves_alumno (estudiante_id, clave) values (p_estudiante, v_clave)
  on conflict (estudiante_id) do update
    set clave = excluded.clave, generada_en = now(), fallos = 0, bloqueada_hasta = null;
  return v_clave;
end;
$$;

create function public.desbloquear_clave_alumno(p_estudiante uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not privado.es_mi_estudiante(p_estudiante) then
    raise exception 'perfil_invalido';
  end if;
  update public.claves_alumno set fallos = 0, bloqueada_hasta = null where estudiante_id = p_estudiante;
end;
$$;

revoke execute on function public.regenerar_clave_alumno(uuid), public.desbloquear_clave_alumno(uuid) from public, anon;
grant execute on function public.regenerar_clave_alumno(uuid), public.desbloquear_clave_alumno(uuid) to authenticated;
