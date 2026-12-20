-- Fase B1 · Avance del viaje, intentos y libreta de campo (§9 y §14).
--
-- El estudiante no escribe su avance: lo mueven funciones del servidor (empezar una misión aquí; la
-- entrega y la evaluación en la B4). La semilla de cada intento la elige el servidor.
-- La libreta es de solo agregar, como una de papel: lo registrado no se edita ni se borra; se
-- corrige en una línea nueva o se tacha (y la tachadura queda a la vista).

create type app.estado_mision as enum ('bloqueada', 'disponible', 'en_curso', 'en_evaluacion', 'aprobada', 'a_reintentar');

create table app.avance (
  curso_id uuid not null,
  estudiante_id uuid not null,
  mision_id text not null check (mision_id = any (app.misiones())),
  estado app.estado_mision not null,
  fallas integer not null default 0 check (fallas >= 0),
  aprobada_en timestamptz,
  actualizado_en timestamptz not null default now(),
  primary key (curso_id, estudiante_id, mision_id),
  foreign key (curso_id, estudiante_id) references app.inscripciones (curso_id, estudiante_id) on delete cascade,
  check (estado <> 'aprobada' or aprobada_en is not null)
);

comment on column app.avance.aprobada_en is 'Primera aprobación: se conserva aunque se vuelva a jugar la misión.';

create table app.intentos (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null,
  estudiante_id uuid not null,
  mision_id text not null,
  numero integer not null check (numero >= 1),
  semilla integer not null check (semilla >= 0),
  piel text,
  estado jsonb not null default '{}' check (jsonb_typeof(estado) = 'object' and pg_column_size(estado) <= 262144),
  iniciado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (curso_id, estudiante_id, mision_id, numero),
  foreign key (curso_id, estudiante_id, mision_id) references app.avance (curso_id, estudiante_id, mision_id) on delete cascade
);

comment on column app.intentos.semilla is 'La elige el servidor: fija las lecturas del intento (el docente ve lo mismo que vio el estudiante).';
comment on column app.intentos.piel is '2.1: piel del Acto 2 con que empezó el intento.';
comment on column app.intentos.estado is 'Burbujas, estaciones niveladas, compensación, perfil, formularios y modo de la 2.3.';

create type app.tipo_visada as enum ('LT', 'LA');

create table app.filas_libreta (
  id uuid primary key default gen_random_uuid(),
  intento_id uuid not null references app.intentos (id) on delete cascade,
  parte text not null default '_' check (parte ~ '^[_a-z0-9-]{1,20}$'),
  numero integer not null,
  estacion text not null check (char_length(btrim(estacion)) between 1 and 20),
  punto text not null check (char_length(btrim(punto)) between 1 and 20),
  tipo app.tipo_visada not null,
  lectura_mm integer not null check (lectura_mm between 0 and 5000),
  distancia_m numeric(8, 2) check (distancia_m is null or distancia_m between 0 and 10000),
  desnivel_mm integer check (desnivel_mm is null or abs(desnivel_mm) <= 100000),
  cota_mm integer check (cota_mm is null or cota_mm between -100000 and 10000000),
  observaciones text not null default '' check (char_length(observaciones) <= 500),
  corrige_a uuid references app.filas_libreta (id) on delete cascade,
  registrada_en timestamptz not null default now(),
  unique (intento_id, parte, numero)
);

comment on column app.filas_libreta.parte is '"_" en las misiones de un recorrido; la 3.3 tiene "circuito" y "perfil".';
comment on column app.filas_libreta.corrige_a is 'Fila que esta corrige. La corregida queda anulada; cada fila se corrige una sola vez.';

-- Una fila se corrige una sola vez: la anulada no admite otra corrección (se corrige la nueva).
create unique index filas_libreta_una_correccion on app.filas_libreta (corrige_a) where corrige_a is not null;
create index on app.filas_libreta (intento_id);

create type app.campo_corregible as enum ('lecturaMm', 'distanciaM', 'desnivelMm', 'cotaMm');

create table app.tachaduras (
  id uuid primary key default gen_random_uuid(),
  fila_id uuid not null references app.filas_libreta (id) on delete cascade,
  campo app.campo_corregible not null,
  valor_anterior numeric,
  valor_nuevo numeric,
  en timestamptz not null default now()
);

comment on column app.tachaduras.valor_anterior is 'Lo pone el servidor: el valor vigente del campo al tacharlo.';

create index on app.tachaduras (fila_id);

-- La línea que se está escribiendo: si se corta la sesión, al volver sigue ahí.
create table app.borradores_libreta (
  intento_id uuid not null references app.intentos (id) on delete cascade,
  parte text not null default '_' check (parte ~ '^[_a-z0-9-]{1,20}$'),
  datos jsonb not null check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) <= 8192),
  actualizado_en timestamptz not null default now(),
  primary key (intento_id, parte)
);

-- ---------------------------------------------------------------------------------------------
-- Ayudas para las políticas

-- El estudiante dueño del intento, o un docente de su curso.
create function app.puede_ver_intento(p_intento uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.intentos i
    where i.id = p_intento and (i.estudiante_id = (select auth.uid()) or app.es_docente_de(i.curso_id))
  );
$$;

-- Solo el dueño, solo el último intento y solo con la misión en curso: un intento entregado,
-- aprobado o en manos de la comisión ya no cambia.
create function app.puede_editar_intento(p_intento uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from app.intentos i
    join app.avance a using (curso_id, estudiante_id, mision_id)
    where i.id = p_intento
      and i.estudiante_id = (select auth.uid())
      and a.estado = 'en_curso'
      and i.numero = (
        select max(numero) from app.intentos u
        where u.curso_id = i.curso_id and u.estudiante_id = i.estudiante_id and u.mision_id = i.mision_id
      )
  );
$$;

grant execute on function app.puede_ver_intento(uuid), app.puede_editar_intento(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reglas del servidor

-- Al inscribirse: la primera misión disponible, el resto bloqueadas (motor/progreso.ts, viajeInicial).
create function app.al_inscribir()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.avance (curso_id, estudiante_id, mision_id, estado)
  select new.curso_id, new.estudiante_id, m.id, case when m.orden = 1 then 'disponible' else 'bloqueada' end::app.estado_mision
  from unnest(app.misiones()) with ordinality as m (id, orden);
  return new;
end;
$$;

create trigger al_inscribir after insert on app.inscripciones
  for each row execute function app.al_inscribir();

create function app.crear_intento(p_curso uuid, p_estudiante uuid, p_mision text)
returns app.intentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos;
begin
  insert into app.intentos (curso_id, estudiante_id, mision_id, numero, semilla, piel)
  values (
    p_curso, p_estudiante, p_mision,
    coalesce((select max(numero) from app.intentos where curso_id = p_curso and estudiante_id = p_estudiante and mision_id = p_mision), 0) + 1,
    floor(random() * 1000000000)::integer,
    case when p_mision = '2.1' then app.parametros_curso(p_curso) #>> '{acto2,piel}' end
  )
  returning * into v_intento;
  return v_intento;
end;
$$;

-- Avance de quien consulta en una misión, bloqueado para actualizarlo. Con el interruptor de
-- demostración del curso, una misión bloqueada cuenta como disponible.
create function app.avance_para_jugar(p_curso uuid, p_mision text)
returns app.avance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avance app.avance;
begin
  select * into v_avance from app.avance
  where curso_id = p_curso and estudiante_id = (select auth.uid()) and mision_id = p_mision
  for update;
  if not found then
    raise exception 'No estás inscrito en ese curso, o la misión % no existe', p_mision using errcode = 'insufficient_privilege';
  end if;
  if v_avance.estado = 'bloqueada' and (select todas_abiertas from app.cursos where id = p_curso) then
    v_avance.estado := 'disponible';
  end if;
  if v_avance.estado = 'bloqueada' then
    raise exception 'La misión % todavía está bloqueada', p_mision using errcode = 'check_violation';
  end if;
  return v_avance;
end;
$$;

-- Abrir una misión (estado/viaje.ts, comenzar): la pasa a "en curso" si estaba disponible o por
-- reintentar y devuelve el último intento (crea el primero si no hay). Una misión aprobada se abre
-- sin cambiar de estado; para volver a jugarla, nuevo_intento.
create function app.comenzar_mision(p_curso uuid, p_mision text)
returns app.intentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avance app.avance := app.avance_para_jugar(p_curso, p_mision);
  v_intento app.intentos;
begin
  if v_avance.estado in ('disponible', 'a_reintentar') then
    update app.avance set estado = 'en_curso', actualizado_en = now()
    where curso_id = p_curso and estudiante_id = v_avance.estudiante_id and mision_id = p_mision;
  end if;
  select * into v_intento from app.intentos
  where curso_id = p_curso and estudiante_id = v_avance.estudiante_id and mision_id = p_mision
  order by numero desc limit 1;
  if not found then
    v_intento := app.crear_intento(p_curso, v_avance.estudiante_id, p_mision);
  end if;
  return v_intento;
end;
$$;

-- Intento nuevo (estado/viaje.ts, nuevoIntento): otra semilla y libreta en blanco. No mientras la
-- comisión evalúa.
create function app.nuevo_intento(p_curso uuid, p_mision text)
returns app.intentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avance app.avance := app.avance_para_jugar(p_curso, p_mision);
begin
  if v_avance.estado = 'en_evaluacion' then
    raise exception 'La misión % está en evaluación: espera el veredicto', p_mision using errcode = 'check_violation';
  end if;
  update app.avance set estado = 'en_curso', actualizado_en = now()
  where curso_id = p_curso and estudiante_id = v_avance.estudiante_id and mision_id = p_mision;
  return app.crear_intento(p_curso, v_avance.estudiante_id, p_mision);
end;
$$;

grant execute on function app.comenzar_mision(uuid, text), app.nuevo_intento(uuid, text) to authenticated;

create function app.marcar_actualizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

create trigger marcar_actualizado before update on app.intentos
  for each row execute function app.marcar_actualizado();
create trigger marcar_actualizado before insert or update on app.borradores_libreta
  for each row execute function app.marcar_actualizado();

-- Fila nueva: número correlativo y hora del servidor. Una corrección debe ser del mismo intento y
-- de la misma parte que la fila que corrige.
create function app.al_registrar_fila()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from app.intentos where id = new.intento_id for update;
  new.numero := coalesce((select max(numero) from app.filas_libreta where intento_id = new.intento_id and parte = new.parte), 0) + 1;
  new.registrada_en := now();
  if new.corrige_a is not null and not exists (
    select 1 from app.filas_libreta where id = new.corrige_a and intento_id = new.intento_id and parte = new.parte
  ) then
    raise exception 'La fila que se corrige no es de esta libreta' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger al_registrar_fila before insert on app.filas_libreta
  for each row execute function app.al_registrar_fila();

-- Tachadura: no en una fila anulada (se corrige la que la reemplaza). El valor anterior lo pone el
-- servidor: el último tachado de ese campo o, si no hay, el registrado.
create function app.al_tachar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila app.filas_libreta;
begin
  select * into v_fila from app.filas_libreta where id = new.fila_id;
  if exists (select 1 from app.filas_libreta where corrige_a = new.fila_id) then
    raise exception 'La fila % está anulada: corrige la fila que la reemplaza', v_fila.numero using errcode = 'check_violation';
  end if;
  new.valor_anterior := coalesce(
    (select valor_nuevo from app.tachaduras where fila_id = new.fila_id and campo = new.campo order by en desc, id desc limit 1),
    case new.campo
      when 'lecturaMm' then v_fila.lectura_mm::numeric
      when 'distanciaM' then v_fila.distancia_m
      when 'desnivelMm' then v_fila.desnivel_mm::numeric
      when 'cotaMm' then v_fila.cota_mm::numeric
    end
  );
  new.en := now();
  return new;
end;
$$;

create trigger al_tachar before insert on app.tachaduras
  for each row execute function app.al_tachar();

-- ---------------------------------------------------------------------------------------------
-- Permisos y políticas. Las filas y tachaduras se insertan, nunca se actualizan ni se borran.

alter table app.avance enable row level security;
alter table app.intentos enable row level security;
alter table app.filas_libreta enable row level security;
alter table app.tachaduras enable row level security;
alter table app.borradores_libreta enable row level security;

grant select on app.avance to authenticated;
grant select on app.intentos to authenticated;
grant update (estado) on app.intentos to authenticated;
grant select on app.filas_libreta to authenticated;
grant insert (intento_id, parte, estacion, punto, tipo, lectura_mm, distancia_m, desnivel_mm, cota_mm, observaciones, corrige_a)
  on app.filas_libreta to authenticated;
grant select on app.tachaduras to authenticated;
grant insert (fila_id, campo, valor_nuevo) on app.tachaduras to authenticated;
grant select, delete on app.borradores_libreta to authenticated;
grant insert (intento_id, parte, datos), update (datos) on app.borradores_libreta to authenticated;
grant all on app.avance, app.intentos, app.filas_libreta, app.tachaduras, app.borradores_libreta to service_role;

create policy "el estudiante y sus docentes ven el avance" on app.avance
  for select to authenticated
  using (estudiante_id = (select auth.uid()) or app.es_docente_de(curso_id));

create policy "el estudiante y sus docentes ven los intentos" on app.intentos
  for select to authenticated
  using (estudiante_id = (select auth.uid()) or app.es_docente_de(curso_id));
create policy "el estudiante guarda su intento en curso" on app.intentos
  for update to authenticated
  using (app.puede_editar_intento(id)) with check (app.puede_editar_intento(id));

create policy "se ve la libreta del intento" on app.filas_libreta
  for select to authenticated using (app.puede_ver_intento(intento_id));
create policy "se anota en la libreta del intento en curso" on app.filas_libreta
  for insert to authenticated with check (app.puede_editar_intento(intento_id));

create policy "se ven las tachaduras del intento" on app.tachaduras
  for select to authenticated
  using (app.puede_ver_intento((select intento_id from app.filas_libreta f where f.id = fila_id)));
create policy "se tacha en la libreta del intento en curso" on app.tachaduras
  for insert to authenticated
  with check (app.puede_editar_intento((select intento_id from app.filas_libreta f where f.id = fila_id)));

create policy "se ve el borrador del intento" on app.borradores_libreta
  for select to authenticated using (app.puede_ver_intento(intento_id));
create policy "se escribe el borrador del intento en curso" on app.borradores_libreta
  for insert to authenticated with check (app.puede_editar_intento(intento_id));
create policy "se cambia el borrador del intento en curso" on app.borradores_libreta
  for update to authenticated using (app.puede_editar_intento(intento_id)) with check (app.puede_editar_intento(intento_id));
create policy "se borra el borrador del intento en curso" on app.borradores_libreta
  for delete to authenticated using (app.puede_editar_intento(intento_id));
