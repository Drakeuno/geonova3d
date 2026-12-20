-- Fase B1 · Evaluaciones, veredictos de la comisión, XP y ayudas entre compañeros (§6.2 y §14).
--
-- La aplicación no escribe evaluaciones ni XP: los escribe el servidor (la evaluación llega en la
-- B4). Así nadie se aprueba ni se suma puntos editando su navegador. La penalización por tachar
-- ya la registra aquí un disparador, en el momento en que ocurre (CP-03).

create table app.evaluaciones (
  id uuid primary key default gen_random_uuid(),
  intento_id uuid not null references app.intentos (id) on delete cascade,
  aprobada boolean not null,
  en_comision boolean not null default false,
  resultado jsonb not null check (jsonb_typeof(resultado) = 'object'),
  evaluada_en timestamptz not null default now(),
  check (aprobada or not en_comision)
);

comment on column app.evaluaciones.en_comision is '3.2 y 3.3: aprobó la parte automática y espera el veredicto de la comisión.';
comment on column app.evaluaciones.resultado is 'Evaluacion del motor: criterios, motivo, desempeño.';

create index on app.evaluaciones (intento_id);

create table app.veredictos (
  evaluacion_id uuid primary key references app.evaluaciones (id) on delete cascade,
  registrado_por uuid not null default auth.uid() references app.perfiles (id),
  aprobada boolean not null,
  votos_favor smallint not null check (votos_favor >= 0),
  votos_contra smallint not null check (votos_contra >= 0),
  desempate_docente boolean not null default false,
  evaluadores jsonb not null check (jsonb_typeof(evaluadores) = 'array'),
  evidencia_ruta text check (evidencia_ruta is null or char_length(evidencia_ruta) <= 300),
  registrado_en timestamptz not null default now()
);

comment on table app.veredictos is 'Veredicto de la comisión (CP-07). No se edita: queda como acta.';

create type app.ambito_xp as enum ('individual', 'cuadrilla');
create type app.tipo_movimiento as enum (
  'mision', 'lecturas-exactas', 'bonus-precision', 'bonus-primera-sin-errores', 'bonus-cooperativa', 'bonus-ayuda', 'penalizacion-tachadura'
);

create table app.movimientos_xp (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null,
  estudiante_id uuid not null,
  ambito app.ambito_xp not null,
  tipo app.tipo_movimiento not null,
  xp integer not null,
  mision_id text check (mision_id is null or mision_id = any (app.misiones())),
  evaluacion_id uuid references app.evaluaciones (id) on delete set null,
  tachadura_id uuid unique references app.tachaduras (id) on delete set null,
  registrado_en timestamptz not null default now(),
  foreign key (curso_id, estudiante_id) references app.inscripciones (curso_id, estudiante_id) on delete cascade
);

comment on table app.movimientos_xp is 'Cada punto de XP con su origen (motor/puntaje.ts). Ámbito cuadrilla: suma al grupo.';

create index on app.movimientos_xp (curso_id, estudiante_id);

create table app.ayudas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null,
  ayudante_id uuid not null default auth.uid(),
  companero_id uuid not null,
  mision_id text not null check (mision_id = any (app.misiones())),
  mensaje text not null check (char_length(btrim(mensaje)) between 30 and 1000),
  enviada_en timestamptz not null default now(),
  aceptada_en timestamptz,
  unique (ayudante_id, companero_id, mision_id),
  check (ayudante_id <> companero_id),
  foreign key (curso_id, ayudante_id) references app.inscripciones (curso_id, estudiante_id) on delete cascade,
  foreign key (curso_id, companero_id) references app.inscripciones (curso_id, estudiante_id) on delete cascade
);

comment on table app.ayudas is 'Ayuda válida = aceptada y el compañero aprueba esa misión (§14).';

-- ---------------------------------------------------------------------------------------------
-- Ayudas para las políticas

-- Solo un docente del curso del estudiante, y solo si la evaluación espera a la comisión.
create function app.puede_dar_veredicto(p_evaluacion uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.evaluaciones e join app.intentos i on i.id = e.intento_id
    where e.id = p_evaluacion and e.en_comision and app.es_docente_de(i.curso_id)
  );
$$;

-- Quien ayuda aprobó la misión y el compañero, del mismo curso, todavía no (motor/cuadrillas.ts,
-- puedeAyudar: no se explica lo que uno no ha resuelto).
create function app.puede_ayudar(p_curso uuid, p_companero uuid, p_mision text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from app.avance
      where curso_id = p_curso and estudiante_id = (select auth.uid()) and mision_id = p_mision and aprobada_en is not null
    )
    and exists (
      select 1 from app.avance
      where curso_id = p_curso and estudiante_id = p_companero and mision_id = p_mision and aprobada_en is null
    );
$$;

grant execute on function app.puede_dar_veredicto(uuid), app.puede_ayudar(uuid, uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reglas del servidor

-- Tachar cuesta XP en el momento (motor/puntaje.ts, penalizacionTachadura), con el valor vigente
-- del curso.
create function app.penalizar_tachadura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp, mision_id, tachadura_id)
  select i.curso_id, i.estudiante_id, 'individual', 'penalizacion-tachadura',
         -((app.parametros_curso(i.curso_id) #>> '{xp,penalizacionTachadura}')::integer), i.mision_id, new.id
  from app.filas_libreta f join app.intentos i on i.id = f.intento_id
  where f.id = new.fila_id;
  return new;
end;
$$;

create trigger penalizar_tachadura after insert on app.tachaduras
  for each row execute function app.penalizar_tachadura();

-- Aceptar una ayuda: una sola vez, con la hora del servidor.
create function app.al_aceptar_ayuda()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.aceptada_en is not null then
    raise exception 'Esta ayuda ya fue aceptada' using errcode = 'check_violation';
  end if;
  new.aceptada_en := now();
  return new;
end;
$$;

create trigger al_aceptar_ayuda before update of aceptada_en on app.ayudas
  for each row execute function app.al_aceptar_ayuda();

create function app.hora_del_servidor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'ayudas' then
    new.enviada_en := now();
  elsif tg_table_name = 'veredictos' then
    new.registrado_en := now();
  end if;
  return new;
end;
$$;

create trigger hora_del_servidor before insert on app.ayudas
  for each row execute function app.hora_del_servidor();
create trigger hora_del_servidor before insert on app.veredictos
  for each row execute function app.hora_del_servidor();

-- ---------------------------------------------------------------------------------------------
-- Permisos y políticas

alter table app.evaluaciones enable row level security;
alter table app.veredictos enable row level security;
alter table app.movimientos_xp enable row level security;
alter table app.ayudas enable row level security;

grant select on app.evaluaciones to authenticated;
grant select on app.veredictos to authenticated;
grant insert (evaluacion_id, aprobada, votos_favor, votos_contra, desempate_docente, evaluadores, evidencia_ruta)
  on app.veredictos to authenticated;
grant select on app.movimientos_xp to authenticated;
grant select on app.ayudas to authenticated;
grant insert (curso_id, companero_id, mision_id, mensaje), update (aceptada_en) on app.ayudas to authenticated;
grant all on app.evaluaciones, app.veredictos, app.movimientos_xp, app.ayudas to service_role;

create policy "se ven las evaluaciones del intento" on app.evaluaciones
  for select to authenticated using (app.puede_ver_intento(intento_id));

create policy "se ven los veredictos del intento" on app.veredictos
  for select to authenticated
  using (app.puede_ver_intento((select intento_id from app.evaluaciones e where e.id = evaluacion_id)));
create policy "un docente del curso registra el veredicto" on app.veredictos
  for insert to authenticated
  with check (registrado_por = (select auth.uid()) and app.puede_dar_veredicto(evaluacion_id));

create policy "el estudiante y sus docentes ven el XP" on app.movimientos_xp
  for select to authenticated
  using (estudiante_id = (select auth.uid()) or app.es_docente_de(curso_id));

create policy "ven la ayuda quien ayuda, quien la recibe y sus docentes" on app.ayudas
  for select to authenticated
  using (ayudante_id = (select auth.uid()) or companero_id = (select auth.uid()) or app.es_docente_de(curso_id));
create policy "se ayuda en lo que uno ya aprobó" on app.ayudas
  for insert to authenticated
  with check (ayudante_id = (select auth.uid()) and app.puede_ayudar(curso_id, companero_id, mision_id));
create policy "quien recibe la ayuda la acepta" on app.ayudas
  for update to authenticated
  using (companero_id = (select auth.uid())) with check (companero_id = (select auth.uid()));
