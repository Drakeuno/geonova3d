-- Fase B2 · Inscripción con código y rol docente.
--
-- El docente abre la inscripción de su curso y obtiene un código; cada estudiante entra con su cuenta
-- y lo escribe. Así el docente no necesita conocer el id de nadie ni cargar una lista con correos.
-- El código va en su propia tabla porque los estudiantes leen `app.cursos`, y no tienen por qué verlo.

create table app.codigos_inscripcion (
  curso_id uuid primary key references app.cursos (id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[A-HJ-NP-Z2-9]{8}$'),
  creado_en timestamptz not null default now()
);

comment on table app.codigos_inscripcion is 'Código vigente de cada curso. Sin fila, la inscripción está cerrada.';

alter table app.codigos_inscripcion enable row level security;
grant select on app.codigos_inscripcion to authenticated;
grant all on app.codigos_inscripcion to service_role;

create policy "sus docentes ven el código" on app.codigos_inscripcion
  for select to authenticated using (app.es_docente_de(curso_id));

-- Abre la inscripción con un código nuevo; si ya había uno, deja de servir. 32 símbolos sin los que se
-- confunden (I, O, 0, 1): 8 al azar son 2^40 combinaciones.
create function app.abrir_inscripcion(p_curso uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_simbolos constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_azar bytea := extensions.gen_random_bytes(8);
  v_codigo text;
begin
  if not app.es_docente_de(p_curso) then
    raise exception 'Solo un docente del curso abre la inscripción' using errcode = 'insufficient_privilege';
  end if;
  select string_agg(substr(c_simbolos, get_byte(v_azar, i) % 32 + 1, 1), '' order by i)
    into v_codigo from generate_series(0, 7) i;
  insert into app.codigos_inscripcion (curso_id, codigo) values (p_curso, v_codigo)
  on conflict (curso_id) do update set codigo = excluded.codigo, creado_en = now();
  return v_codigo;
end;
$$;

create function app.cerrar_inscripcion(p_curso uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.es_docente_de(p_curso) then
    raise exception 'Solo un docente del curso cierra la inscripción' using errcode = 'insufficient_privilege';
  end if;
  delete from app.codigos_inscripcion where curso_id = p_curso;
end;
$$;

-- La persona se inscribe a sí misma, sin cuadrilla (la asigna el docente). Acepta el código en
-- minúsculas, con guion o espacios. Repetirlo no cambia nada.
create function app.inscribirse(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo uuid := auth.uid();
  v_curso uuid;
begin
  if not exists (select 1 from app.perfiles where id = v_yo and rol = 'estudiante') then
    raise exception 'solo_estudiantes' using errcode = 'insufficient_privilege';
  end if;
  select curso_id into v_curso from app.codigos_inscripcion
   where codigo = upper(regexp_replace(p_codigo, '[^A-Za-z0-9]', '', 'g'));
  if v_curso is null then
    raise exception 'codigo_invalido' using errcode = 'P0001';
  end if;
  insert into app.inscripciones (curso_id, estudiante_id) values (v_curso, v_yo) on conflict do nothing;
  return v_curso;
end;
$$;

grant execute on function app.abrir_inscripcion(uuid), app.cerrar_inscripcion(uuid), app.inscribirse(text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Rol docente: lo da el administrador, por el correo de una cuenta que ya existe:
--   select app.hacer_docente('persona@uct.cl');
-- Ninguna sesión de la aplicación puede llamarla.
create function app.hacer_docente(p_correo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_correo));
  if v_id is null then
    raise exception 'No hay ninguna cuenta con ese correo: la persona debe ingresar una vez primero' using errcode = 'P0001';
  end if;
  if exists (select 1 from app.inscripciones where estudiante_id = v_id) then
    raise exception 'Esa cuenta está inscrita como estudiante en un curso' using errcode = 'P0001';
  end if;
  update app.perfiles set rol = 'docente' where id = v_id;
  return v_id;
end;
$$;

grant execute on function app.hacer_docente(text) to service_role;
