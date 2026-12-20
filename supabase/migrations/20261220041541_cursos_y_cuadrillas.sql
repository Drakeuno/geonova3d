-- Fase B1 · Cursos, docentes, cuadrillas e inscripciones; parámetros del docente (§11, RF-08).
--
-- Un docente crea su curso, inscribe estudiantes y los reparte en cuadrillas. Cada persona ve solo
-- los cursos donde participa; un docente no ve los cursos de otro docente.

-- Las nueve misiones de la Parte 1, en orden. Debe coincidir con `src/datos/misiones.ts` (lo revisa
-- `src/datos/baseDeDatos.test.ts`).
create function app.misiones()
returns text[]
language sql
immutable
set search_path = ''
as $$
  -- misiones:inicio
  select array['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3']
  -- misiones:fin
$$;

grant execute on function app.misiones() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Parámetros: los de `public/datos/parametros.json` como base, y por curso los ajustes del docente
-- (ruta → valor, como los guarda hoy el panel docente en el navegador).

create table app.parametros_base (
  unica boolean primary key default true check (unica),
  valor jsonb not null check (jsonb_typeof(valor) = 'object')
);

comment on table app.parametros_base is 'Copia de public/datos/parametros.json (lo revisa src/datos/baseDeDatos.test.ts).';

alter table app.parametros_base enable row level security;
grant select on app.parametros_base to authenticated;
grant all on app.parametros_base to service_role;
create policy "todos leen la base" on app.parametros_base for select to authenticated using (true);

insert into app.parametros_base (valor) values (
-- parametros:inicio
$json${
  "version": 1,
  "toleranciaCierre": { "coeficienteMm": 12 },
  "lectura": { "minimaM": 0.5, "maximaM": 2.5, "largoMiraM": 3, "toleranciaExactaMm": 1 },
  "comparacion": { "toleranciaMm": 1, "compensacionMm": 2 },
  "montaje": { "errorMaximoMm": 5 },
  "perfil": { "estacionamientoM": 20, "escalaHorizontal": 100, "escalaVertical": 20 },
  "acto2": {
    "piel": "red-del-agua",
    "pendienteMinimaGravedadPct": 0.5,
    "pendienteMaximaTransitablePct": 8,
    "presionMinimaMca": 10
  },
  "modoDesnivel": { "acto0": "manual", "acto2": "asistido", "acto3": "asistido" },
  "xp": {
    "lecturaExacta": 100,
    "porInsignia": { "bronce": 100, "plata": 100, "oro": 150, "integrador": 300 },
    "bonusPrecision": { "bajo5mm": 200, "bajo10mm": 100 },
    "bonusPrimeraSinErrores": 50,
    "bonusCooperativa": 100,
    "bonusAyuda": 50,
    "penalizacionTachadura": 20
  },
  "reintentos": { "fallasAntesDePista": 2 },
  "evaluacionOral": { "aprobacionMinimaPct": 60, "evaluadores": 3 },
  "errorGroseroMm": 30
}$json$::jsonb
-- parametros:fin
);

-- ---------------------------------------------------------------------------------------------
-- Cursos

create table app.cursos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  periodo text not null check (periodo ~ '^[0-9]{4}-[12]$'),
  ajustes jsonb not null default '{}' check (jsonb_typeof(ajustes) = 'object'),
  todas_abiertas boolean not null default false,
  creado_por uuid not null default auth.uid() references app.perfiles (id),
  creado_en timestamptz not null default now()
);

comment on column app.cursos.ajustes is 'Ajustes del docente sobre la base: {"xp.penalizacionTachadura": 25, ...}.';
comment on column app.cursos.todas_abiertas is 'Interruptor de demostración: abre todas las misiones del curso.';

create table app.curso_docentes (
  curso_id uuid not null references app.cursos (id) on delete cascade,
  docente_id uuid not null references app.perfiles (id) on delete cascade,
  primary key (curso_id, docente_id)
);

create table app.cuadrillas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references app.cursos (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  unique (curso_id, nombre),
  unique (id, curso_id)
);

create table app.inscripciones (
  curso_id uuid not null references app.cursos (id) on delete cascade,
  estudiante_id uuid not null references app.perfiles (id) on delete cascade,
  cuadrilla_id uuid,
  inscrito_en timestamptz not null default now(),
  primary key (curso_id, estudiante_id),
  -- La cuadrilla debe ser del mismo curso. Si se borra la cuadrilla, la persona queda sin cuadrilla.
  foreign key (cuadrilla_id, curso_id) references app.cuadrillas (id, curso_id) on delete set null (cuadrilla_id)
);

create index on app.curso_docentes (docente_id);
create index on app.inscripciones (estudiante_id);
create index on app.inscripciones (cuadrilla_id);

-- ---------------------------------------------------------------------------------------------
-- Ayudas para las políticas (ver la nota en la migración anterior).

create function app.es_docente_de(p_curso uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.curso_docentes where curso_id = p_curso and docente_id = (select auth.uid()));
$$;

create function app.es_estudiante_de(p_curso uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.inscripciones where curso_id = p_curso and estudiante_id = (select auth.uid()));
$$;

create function app.participa_en(p_curso uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.es_docente_de(p_curso) or app.es_estudiante_de(p_curso);
$$;

-- ¿Quien consulta comparte algún curso con esta persona (como docente o estudiante)?
create function app.comparte_curso_con(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with mios as (
    select curso_id from app.curso_docentes where docente_id = (select auth.uid())
    union select curso_id from app.inscripciones where estudiante_id = (select auth.uid())
  )
  select exists (
    select 1 from mios m
    where exists (select 1 from app.curso_docentes d where d.curso_id = m.curso_id and d.docente_id = p_usuario)
       or exists (select 1 from app.inscripciones i where i.curso_id = m.curso_id and i.estudiante_id = p_usuario)
  );
$$;

-- ¿Quien consulta es docente de algún curso donde está inscrito este estudiante?
create function app.es_docente_del_estudiante(p_estudiante uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.curso_docentes d join app.inscripciones i on i.curso_id = d.curso_id
    where d.docente_id = (select auth.uid()) and i.estudiante_id = p_estudiante
  );
$$;

grant execute on function app.es_docente_de(uuid), app.es_estudiante_de(uuid), app.participa_en(uuid),
  app.comparte_curso_con(uuid), app.es_docente_del_estudiante(uuid) to authenticated, service_role;

-- Parámetros vigentes de un curso: la base con los ajustes del docente encima. Solo la usan
-- funciones del servidor (disparadores y, más adelante, la evaluación).
create function app.parametros_curso(p_curso uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_valor jsonb := (select valor from app.parametros_base);
  v_ajuste record;
begin
  for v_ajuste in select key, value from jsonb_each((select ajustes from app.cursos where id = p_curso)) loop
    v_valor := jsonb_set(v_valor, string_to_array(v_ajuste.key, '.'), v_ajuste.value, false);
  end loop;
  return v_valor;
end;
$$;

grant execute on function app.parametros_curso(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Reglas que no caben en una política

-- Quien crea el curso queda como su docente.
create function app.al_crear_curso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.curso_docentes (curso_id, docente_id) values (new.id, new.creado_por);
  return new;
end;
$$;

create trigger al_crear_curso after insert on app.cursos
  for each row execute function app.al_crear_curso();

-- Solo se inscriben estudiantes; solo se suman docentes como docentes.
create function app.exigir_rol()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_persona uuid;
  v_rol app.rol;
begin
  if tg_table_name = 'inscripciones' then
    v_persona := new.estudiante_id;
    v_rol := 'estudiante';
  else
    v_persona := new.docente_id;
    v_rol := 'docente';
  end if;
  if not exists (select 1 from app.perfiles where id = v_persona and rol = v_rol) then
    raise exception 'Solo una cuenta con rol % puede ir en %', v_rol, tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger exigir_estudiante before insert or update of estudiante_id on app.inscripciones
  for each row execute function app.exigir_rol();
create trigger exigir_docente before insert or update of docente_id on app.curso_docentes
  for each row execute function app.exigir_rol();

-- ---------------------------------------------------------------------------------------------
-- Permisos y políticas

alter table app.cursos enable row level security;
alter table app.curso_docentes enable row level security;
alter table app.cuadrillas enable row level security;
alter table app.inscripciones enable row level security;

grant select, insert on app.cursos to authenticated;
grant update (nombre, periodo, ajustes, todas_abiertas) on app.cursos to authenticated;
grant select, insert on app.curso_docentes to authenticated;
grant select, insert, update (nombre), delete on app.cuadrillas to authenticated;
grant select, insert on app.inscripciones to authenticated;
grant update (cuadrilla_id) on app.inscripciones to authenticated;
grant all on app.cursos, app.curso_docentes, app.cuadrillas, app.inscripciones to service_role;

-- `creado_por`: quien crea el curso lo ve en la misma operación (antes de quedar como su docente).
create policy "participantes ven su curso" on app.cursos
  for select to authenticated using (app.participa_en(id) or creado_por = (select auth.uid()));
create policy "un docente crea cursos a su nombre" on app.cursos
  for insert to authenticated with check (app.es_docente() and creado_por = (select auth.uid()));
create policy "sus docentes ajustan el curso" on app.cursos
  for update to authenticated using (app.es_docente_de(id)) with check (app.es_docente_de(id));

create policy "participantes ven a los docentes" on app.curso_docentes
  for select to authenticated using (app.participa_en(curso_id));
create policy "un docente suma colegas a su curso" on app.curso_docentes
  for insert to authenticated with check (app.es_docente_de(curso_id));

create policy "participantes ven las cuadrillas" on app.cuadrillas
  for select to authenticated using (app.participa_en(curso_id));
create policy "sus docentes crean cuadrillas" on app.cuadrillas
  for insert to authenticated with check (app.es_docente_de(curso_id));
create policy "sus docentes renombran cuadrillas" on app.cuadrillas
  for update to authenticated using (app.es_docente_de(curso_id)) with check (app.es_docente_de(curso_id));
create policy "sus docentes borran cuadrillas" on app.cuadrillas
  for delete to authenticated using (app.es_docente_de(curso_id));

create policy "participantes ven quién está inscrito" on app.inscripciones
  for select to authenticated using (app.participa_en(curso_id));
create policy "sus docentes inscriben" on app.inscripciones
  for insert to authenticated with check (app.es_docente_de(curso_id));
create policy "sus docentes cambian la cuadrilla" on app.inscripciones
  for update to authenticated using (app.es_docente_de(curso_id)) with check (app.es_docente_de(curso_id));

-- Perfiles: además del propio, los de quienes comparten curso (nombre para la cuadrilla y la
-- clasificación). Quien no comparte curso no aparece.
create policy "se ve a quien comparte curso" on app.perfiles
  for select to authenticated using (app.comparte_curso_con(id));
