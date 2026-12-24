-- Fase B5 · Entre estudiantes reales: la 2.3 entre dos cuadrillas y los pedidos de ayuda.

-- ---------------------------------------------------------------------------------------------
-- 2.3 · Encuentro. Dos estudiantes de cuadrillas distintas nivelan, cada uno en su intento y con su
-- libreta, los dos tramos de la misma línea: por eso comparten la semilla. Quien lo abre lleva el tramo A.
-- Sin encuentro, la otra cuadrilla es simulada. Ninguna sesión toca la tabla: todo pasa por funciones.

create table app.encuentros (
  id uuid primary key default gen_random_uuid(),
  intento_a uuid not null unique references app.intentos (id) on delete cascade,
  intento_b uuid unique references app.intentos (id) on delete set null,
  creado_en timestamptz not null default now(),
  check (intento_a <> intento_b)
);

comment on table app.encuentros is '2.3 entre dos cuadrillas reales. Intento B nulo: espera a la otra.';

alter table app.encuentros enable row level security;
grant select on app.encuentros to service_role;

create function app.encuentro_json(p_intento uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', id, 'tramo', case when intento_a = p_intento then 'A' else 'B' end)
  from app.encuentros where p_intento in (intento_a, intento_b);
$$;

create or replace function app.intento_json(p_intento app.intentos)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_intento.id,
    'mision_id', p_intento.mision_id,
    'numero', p_intento.numero,
    'semilla', p_intento.semilla,
    'piel', p_intento.piel,
    'encuentro', app.encuentro_json(p_intento.id),
    'estado', p_intento.estado,
    'filas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'parte', f.parte, 'numero', f.numero, 'estacion', f.estacion, 'punto', f.punto, 'tipo', f.tipo,
        'lectura_mm', f.lectura_mm, 'distancia_m', f.distancia_m, 'desnivel_mm', f.desnivel_mm, 'cota_mm', f.cota_mm,
        'observaciones', f.observaciones, 'corrige_a', f.corrige_a, 'en', app.en_ms(f.registrada_en),
        'tachaduras', coalesce((
          select jsonb_agg(jsonb_build_object('campo', t.campo, 'valor_anterior', t.valor_anterior, 'valor_nuevo', t.valor_nuevo, 'en', app.en_ms(t.en))
                           order by t.en, t.id)
          from app.tachaduras t where t.fila_id = f.id), '[]')
      ) order by f.parte, f.numero)
      from app.filas_libreta f where f.intento_id = p_intento.id), '[]'),
    'borradores', coalesce((
      select jsonb_object_agg(b.parte, b.datos) from app.borradores_libreta b where b.intento_id = p_intento.id), '{}')
  );
$$;

create function app.es_ultimo_intento(p_intento app.intentos)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_intento.numero = (
    select max(numero) from app.intentos u
    where u.curso_id = p_intento.curso_id and u.estudiante_id = p_intento.estudiante_id and u.mision_id = p_intento.mision_id);
$$;

create function app.mi_cuadrilla(p_curso uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$ select cuadrilla_id from app.inscripciones where curso_id = p_curso and estudiante_id = (select auth.uid()) $$;

-- El intento de la 2.3 de quien consulta, si todavía puede elegir con quién juega: en curso, con la
-- libreta en blanco y sin encuentro. Queda bloqueado mientras dure la operación.
create function app.intento_para_encuentro(p_curso uuid)
returns app.intentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos;
begin
  select * into v_intento from app.intentos
  where curso_id = p_curso and estudiante_id = (select auth.uid()) and mision_id = '2.3'
  order by numero desc limit 1 for update;
  if not found or not app.puede_editar_intento(v_intento.id) then
    raise exception 'mision_cerrada' using errcode = 'insufficient_privilege';
  end if;
  if app.mi_cuadrilla(p_curso) is null then
    raise exception 'sin_cuadrilla' using errcode = 'check_violation';
  end if;
  if exists (select 1 from app.filas_libreta where intento_id = v_intento.id) or app.encuentro_json(v_intento.id) is not null then
    raise exception 'ya_comenzo' using errcode = 'check_violation';
  end if;
  return v_intento;
end;
$$;

create function app.abrir_encuentro(p_curso uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos := app.intento_para_encuentro(p_curso);
begin
  insert into app.encuentros (intento_a) values (v_intento.id);
end;
$$;

-- Encuentros que esperan a otra cuadrilla: los de las demás cuadrillas del curso.
create function app.encuentros_abiertos(p_curso uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', p.nombre, 'cuadrilla', q.nombre) order by e.creado_en), '[]')
  from app.encuentros e
  join app.intentos i on i.id = e.intento_a
  join app.inscripciones n on n.curso_id = i.curso_id and n.estudiante_id = i.estudiante_id
  join app.cuadrillas q on q.id = n.cuadrilla_id
  join app.perfiles p on p.id = i.estudiante_id
  where i.curso_id = p_curso and e.intento_b is null and n.cuadrilla_id <> app.mi_cuadrilla(p_curso) and app.es_ultimo_intento(i);
$$;

create function app.unirse_encuentro(p_encuentro uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encuentro app.encuentros;
  v_otro app.intentos;
  v_mio app.intentos;
begin
  select * into v_encuentro from app.encuentros where id = p_encuentro for update;
  select * into v_otro from app.intentos where id = v_encuentro.intento_a;
  if v_otro.id is null or not app.es_estudiante_de(v_otro.curso_id) then
    raise exception 'encuentro_ocupado' using errcode = 'check_violation';
  end if;
  v_mio := app.intento_para_encuentro(v_otro.curso_id);
  if v_encuentro.intento_b is not null or not app.es_ultimo_intento(v_otro) then
    raise exception 'encuentro_ocupado' using errcode = 'check_violation';
  end if;
  if app.mi_cuadrilla(v_otro.curso_id) is not distinct from
    (select cuadrilla_id from app.inscripciones where curso_id = v_otro.curso_id and estudiante_id = v_otro.estudiante_id) then
    raise exception 'misma_cuadrilla' using errcode = 'check_violation';
  end if;
  -- La misma línea: las lecturas y el evento de los dos tramos salen de la semilla.
  update app.intentos set semilla = v_otro.semilla where id = v_mio.id;
  update app.encuentros set intento_b = v_mio.id where id = p_encuentro;
end;
$$;

-- Dejar de esperar, mientras no haya llegado nadie ni se haya anotado nada.
create function app.cancelar_encuentro(p_curso uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from app.encuentros e using app.intentos i
  where i.id = e.intento_a and i.curso_id = p_curso and i.estudiante_id = (select auth.uid()) and e.intento_b is null
    and app.es_ultimo_intento(i) and not exists (select 1 from app.filas_libreta f where f.intento_id = i.id);
  if not found then
    raise exception 'ya_comenzo' using errcode = 'check_violation';
  end if;
end;
$$;

-- La otra cuadrilla, vista desde un intento. Su libreta y su diagnóstico se entregan recién cuando la
-- propia anotó M (§14): antes, solo cuántas lecturas lleva. Nulo si nadie se ha sumado.
create function app.companero_de(p_intento uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_encuentro app.encuentros;
  v_otro app.intentos;
  v_en_m boolean;
begin
  select * into v_encuentro from app.encuentros where p_intento in (intento_a, intento_b);
  select * into v_otro from app.intentos
  where id = case when v_encuentro.intento_a = p_intento then v_encuentro.intento_b else v_encuentro.intento_a end;
  if v_otro.id is null then
    return null;
  end if;
  v_en_m := exists (
    select 1 from app.filas_libreta f
    where f.intento_id = p_intento and f.tipo = 'LA' and lower(regexp_replace(f.punto, '[\s-]', '', 'g')) = 'm'
      and not exists (select 1 from app.filas_libreta c where c.corrige_a = f.id));
  return jsonb_build_object(
    'nombre', (select nombre from app.perfiles where id = v_otro.estudiante_id),
    'cuadrilla', (select q.nombre from app.inscripciones n join app.cuadrillas q on q.id = n.cuadrilla_id
                  where n.curso_id = v_otro.curso_id and n.estudiante_id = v_otro.estudiante_id),
    'vigentes', (select count(*) from app.filas_libreta f where f.intento_id = v_otro.id
                 and not exists (select 1 from app.filas_libreta c where c.corrige_a = f.id)),
    -- Empezó otro intento sin haber aprobado este: ya no va a terminar su tramo.
    'abandono', not app.es_ultimo_intento(v_otro) and not exists (select 1 from app.evaluaciones where intento_id = v_otro.id and aprobada),
    'filas', case when v_en_m then app.intento_json(v_otro) -> 'filas' end,
    'formulario', case when v_en_m then coalesce(v_otro.estado -> 'formularios' -> (app.encuentro_json(v_otro.id) ->> 'tramo'), '{}') end
  );
end;
$$;

create function app.companero_encuentro(p_intento uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app.intentos where id = p_intento and estudiante_id = (select auth.uid())) then
    raise exception 'intento_ajeno' using errcode = 'insufficient_privilege';
  end if;
  return app.companero_de(p_intento);
end;
$$;

grant execute on function app.abrir_encuentro(uuid), app.encuentros_abiertos(uuid), app.unirse_encuentro(uuid),
  app.cancelar_encuentro(uuid), app.companero_encuentro(uuid) to authenticated;

create or replace function app.datos_entrega(p_intento uuid, p_estudiante uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos := app.intento_entregable(p_intento, p_estudiante);
  v_json jsonb := app.intento_json(v_intento);
begin
  return jsonb_build_object('intento', v_json, 'parametros', app.parametros_curso(v_intento.curso_id), 'huella', md5(v_json::text),
    'terreno', app.terreno_de(v_intento.mision_id, v_intento.piel), 'auditoria', app.auditoria_de(v_intento.mision_id),
    'companero', app.companero_de(p_intento));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Pedidos de ayuda (§14). Pide quien está atascado, con sus palabras: el curso no ve las fallas de nadie.
-- Uno a la vez; se cierra solo al aprobar la misión.

create table app.pedidos_ayuda (
  curso_id uuid not null,
  estudiante_id uuid not null default auth.uid(),
  mision_id text not null check (mision_id = any (app.misiones())),
  mensaje text not null check (char_length(btrim(mensaje)) between 10 and 500),
  creado_en timestamptz not null default now(),
  primary key (curso_id, estudiante_id),
  foreign key (curso_id, estudiante_id) references app.inscripciones (curso_id, estudiante_id) on delete cascade
);

alter table app.pedidos_ayuda enable row level security;
grant select, delete, insert (curso_id, mision_id, mensaje) on app.pedidos_ayuda to authenticated;
grant all on app.pedidos_ayuda to service_role;

-- Una misión que abrió y no ha aprobado. Las grupales no: se resuelven con la cuadrilla.
create function app.puede_pedir_ayuda(p_curso uuid, p_mision text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_mision <> all (array['2.3', '3.3']) and exists (
    select 1 from app.avance
    where curso_id = p_curso and estudiante_id = (select auth.uid()) and mision_id = p_mision
      and aprobada_en is null and estado in ('en_curso', 'a_reintentar'));
$$;
grant execute on function app.puede_pedir_ayuda(uuid, text) to authenticated;

create policy "cada uno ve su pedido, y sus docentes" on app.pedidos_ayuda
  for select to authenticated using (estudiante_id = (select auth.uid()) or app.es_docente_de(curso_id));
create policy "se pide ayuda en una misión abierta" on app.pedidos_ayuda
  for insert to authenticated with check (estudiante_id = (select auth.uid()) and app.puede_pedir_ayuda(curso_id, mision_id));
create policy "cada uno retira su pedido" on app.pedidos_ayuda
  for delete to authenticated using (estudiante_id = (select auth.uid()));

-- Ahora, además, solo a quien la pidió.
create or replace function app.puede_ayudar(p_curso uuid, p_companero uuid, p_mision text)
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
      select 1 from app.pedidos_ayuda p join app.avance a using (curso_id, estudiante_id, mision_id)
      where p.curso_id = p_curso and p.estudiante_id = p_companero and p.mision_id = p_mision and a.aprobada_en is null
    );
$$;

-- Se acepta antes de aprobar: si no, no fue esa ayuda la que sirvió.
create or replace function app.al_aceptar_ayuda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.aceptada_en is not null then
    raise exception 'Esta ayuda ya fue aceptada' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from app.avance
    where curso_id = old.curso_id and estudiante_id = old.companero_id and mision_id = old.mision_id and aprobada_en is not null
  ) then
    raise exception 'Ya aprobaste esa misión' using errcode = 'check_violation';
  end if;
  new.aceptada_en := now();
  return new;
end;
$$;

-- Al aprobar por primera vez se cierra el pedido, y cada ayuda aceptada que vino de otra cuadrilla le da
-- a esa cuadrilla el bonus (§6.2).
create or replace function app.aprobar_mision(p_intento app.intentos, p_evaluacion uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primera boolean;
begin
  select aprobada_en is null into v_primera from app.avance
  where curso_id = p_intento.curso_id and estudiante_id = p_intento.estudiante_id and mision_id = p_intento.mision_id;
  update app.avance set estado = 'aprobada', aprobada_en = coalesce(aprobada_en, now()), actualizado_en = now()
  where curso_id = p_intento.curso_id and estudiante_id = p_intento.estudiante_id and mision_id = p_intento.mision_id;
  update app.avance set estado = 'disponible', actualizado_en = now()
  where curso_id = p_intento.curso_id and estudiante_id = p_intento.estudiante_id and estado = 'bloqueada'
    and mision_id = (app.misiones())[array_position(app.misiones(), p_intento.mision_id) + 1];
  if not v_primera then
    return;
  end if;
  insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp, mision_id, evaluacion_id)
  select p_intento.curso_id, p_intento.estudiante_id, r.ambito, r.tipo, r.xp, p_intento.mision_id, p_evaluacion
  from app.evaluaciones e, jsonb_to_recordset(e.recompensa) as r (ambito app.ambito_xp, tipo app.tipo_movimiento, xp integer)
  where e.id = p_evaluacion;

  delete from app.pedidos_ayuda
  where curso_id = p_intento.curso_id and estudiante_id = p_intento.estudiante_id and mision_id = p_intento.mision_id;
  insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp, mision_id)
  select y.curso_id, y.ayudante_id, 'cuadrilla', 'bonus-ayuda', (app.parametros_curso(y.curso_id) #>> '{xp,bonusAyuda}')::integer, y.mision_id
  from app.ayudas y
  join app.inscripciones de on de.curso_id = y.curso_id and de.estudiante_id = y.ayudante_id
  join app.inscripciones a on a.curso_id = y.curso_id and a.estudiante_id = y.companero_id
  where y.curso_id = p_intento.curso_id and y.companero_id = p_intento.estudiante_id and y.mision_id = p_intento.mision_id
    and y.aceptada_en is not null and de.cuadrilla_id <> a.cuadrilla_id;
end;
$$;

-- El resumen del curso trae además los pedidos vigentes, a cuántos ayudó cada uno y el bonus por ayudas.
create or replace function app.avance_curso(p_curso uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.participa_en(p_curso) then
    raise exception 'No participas en ese curso' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'cuadrillas', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'nombre', q.nombre) order by q.nombre) from app.cuadrillas q where q.curso_id = p_curso), '[]'),
    'estudiantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.estudiante_id, 'nombre', p.nombre, 'cuadrilla_id', i.cuadrilla_id,
        'xp', greatest(0, coalesce((
          select sum(m.xp) from app.movimientos_xp m
          where m.curso_id = p_curso and m.estudiante_id = i.estudiante_id and m.ambito = 'individual'), 0)),
        'aprobadas', coalesce((
          select jsonb_agg(a.mision_id order by a.mision_id) from app.avance a
          where a.curso_id = p_curso and a.estudiante_id = i.estudiante_id and a.aprobada_en is not null), '[]'),
        'ayudados', (
          select count(distinct y.companero_id) from app.ayudas y
          join app.avance a on a.curso_id = y.curso_id and a.estudiante_id = y.companero_id and a.mision_id = y.mision_id
          where y.curso_id = p_curso and y.ayudante_id = i.estudiante_id and y.aceptada_en is not null and a.aprobada_en is not null),
        'pedido', (
          select jsonb_build_object('mision_id', d.mision_id, 'mensaje', d.mensaje) from app.pedidos_ayuda d
          where d.curso_id = p_curso and d.estudiante_id = i.estudiante_id)
      ) order by p.nombre)
      from app.inscripciones i join app.perfiles p on p.id = i.estudiante_id where i.curso_id = p_curso), '[]'),
    'bonus_ayudas', coalesce((
      select jsonb_agg(jsonb_build_object('cuadrilla_id', i.cuadrilla_id, 'mision_id', m.mision_id, 'xp', m.xp) order by m.registrado_en, m.id)
      from app.movimientos_xp m
      join app.inscripciones i on i.curso_id = m.curso_id and i.estudiante_id = m.estudiante_id
      where m.curso_id = p_curso and m.tipo = 'bonus-ayuda' and i.cuadrilla_id is not null), '[]'),
    'grupales', coalesce((
      select jsonb_agg(jsonb_build_object(
        'cuadrilla_id', g.cuadrilla_id, 'mision_id', g.mision_id, 'desempeno', e.resultado -> 'desempeno',
        'movimientos', (
          select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'xp', m.xp) order by m.id)
          from app.movimientos_xp m where m.evaluacion_id = g.evaluacion_id and m.ambito = 'cuadrilla')))
      from (
        select distinct on (i.cuadrilla_id, m.mision_id) i.cuadrilla_id, m.mision_id, m.evaluacion_id
        from app.movimientos_xp m
        join app.inscripciones i on i.curso_id = m.curso_id and i.estudiante_id = m.estudiante_id
        where m.curso_id = p_curso and m.ambito = 'cuadrilla' and m.tipo = 'mision' and i.cuadrilla_id is not null
        order by i.cuadrilla_id, m.mision_id, m.registrado_en, m.id
      ) g
      join app.evaluaciones e on e.id = g.evaluacion_id), '[]')
  );
end;
$$;
