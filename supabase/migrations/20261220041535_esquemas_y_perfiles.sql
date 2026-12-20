-- Fase B1 · Esquemas, perfiles y seudónimos (PRD §11.1 y §16.3).
--
-- Tres esquemas con permisos distintos:
--   app       datos identificados del juego (curso, avance, libretas, XP). Siempre detrás de RLS.
--   research  analítica seudonimizada: nunca guarda quién es la persona.
--   keys      correspondencia persona ↔ seudónimo. Nadie la lee desde la aplicación.
-- `anon` (sin sesión) no tiene acceso a ninguno. `authenticated` entra solo a `app`, y ahí cada
-- tabla dice qué puede hacer y cada política de RLS, sobre qué filas.

create schema app;
create schema research;
create schema keys;

comment on schema app is 'Datos identificados del juego. Toda tabla con RLS.';
comment on schema research is 'Analítica seudonimizada (finalidad investigación). Sin acceso desde la aplicación.';
comment on schema keys is 'Correspondencia persona ↔ seudónimo. Acceso restringido al contacto de datos.';

revoke all on schema app, research, keys from public;
grant usage on schema app to authenticated, service_role;
grant usage on schema research, keys to service_role;

-- Postgres deja ejecutar cualquier función nueva a PUBLIC (y así a anon y authenticated). Aquí no:
-- cada función se habilita a mano con GRANT. Ese permiso de fábrica es global y no se puede quitar
-- esquema por esquema; por eso se quita para todas las funciones que cree este rol.
alter default privileges for role postgres revoke execute on functions from public;

-- ---------------------------------------------------------------------------------------------
-- Perfiles

create type app.rol as enum ('estudiante', 'docente');

create table app.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  rol app.rol not null default 'estudiante',
  creado_en timestamptz not null default now()
);

comment on table app.perfiles is 'Una fila por cuenta. El rol lo asigna el servidor, nunca la persona.';
comment on column app.perfiles.rol is 'Toda cuenta nace estudiante. Solo service_role (o SQL del administrador) la hace docente.';

alter table app.perfiles enable row level security;

-- La persona ve y corrige su nombre; el rol no se puede tocar desde la aplicación.
grant select on app.perfiles to authenticated;
grant update (nombre) on app.perfiles to authenticated;
grant all on app.perfiles to service_role;

create policy "cada cual ve su perfil" on app.perfiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "cada cual corrige su nombre" on app.perfiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Seudónimos (Art. 14 quinquies): al azar, nunca derivados del id ni del nombre. Una lista de 70
-- estudiantes se revierte por fuerza bruta si el seudónimo se calcula a partir de algo conocido.

create table keys.seudonimos (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  seudonimo uuid not null unique default gen_random_uuid(),
  asignado_en timestamptz not null default now(),
  check (seudonimo <> usuario_id)
);

comment on table keys.seudonimos is 'Si se suprime la cuenta, la fila se borra y lo de research queda anónimo.';

-- Segunda barrera: aunque alguien le diera permisos por error, sin políticas nadie más que
-- service_role lee una fila.
alter table keys.seudonimos enable row level security;

grant all on keys.seudonimos to service_role;

-- ---------------------------------------------------------------------------------------------
-- Alta de una cuenta: crea su perfil (siempre estudiante) y su seudónimo.
-- El nombre viene de los metadatos del registro; un "rol" en esos metadatos se ignora, porque la
-- persona los escribe al registrarse.

create function app.al_crear_cuenta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.perfiles (id, nombre)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nombre'), ''), 'Sin nombre'));
  insert into keys.seudonimos (usuario_id) values (new.id);
  return new;
end;
$$;

create trigger al_crear_cuenta
  after insert on auth.users
  for each row execute function app.al_crear_cuenta();

-- ---------------------------------------------------------------------------------------------
-- Ayudas para las políticas. SECURITY DEFINER para que una política no dispare las políticas de
-- otra tabla (recursión) y para que lean siempre la verdad. Solo responden sobre quien consulta.

create function app.es_docente()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.perfiles where id = (select auth.uid()) and rol = 'docente');
$$;

grant execute on function app.es_docente() to authenticated, service_role;
