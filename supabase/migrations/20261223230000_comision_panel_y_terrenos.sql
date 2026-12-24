-- Fase B4 · Lo del docente: veredicto de la comisión con su evidencia, seguimiento y configuración del
-- curso. Y los terrenos: con cuentas viven aquí, no en el sitio.

-- ---------------------------------------------------------------------------------------------
-- Terrenos. Son la respuesta de las misiones (traen las cotas verdaderas): ninguna sesión lee la tabla.
-- Cada estudiante recibe el de una misión solo después de abrirla. Los carga el administrador con el
-- archivo que genera `pnpm terrenos`, que no va al repositorio.

create table app.terrenos (
  id text primary key,
  datos jsonb not null check (jsonb_typeof(datos) = 'object')
);

comment on table app.terrenos is 'Escenarios y perfil de la 3.1 ("auditoria"), con sus cotas verdaderas. Sin acceso desde la aplicación.';

alter table app.terrenos enable row level security;
grant select on app.terrenos to service_role;

-- Terreno de cada misión (src/misiones/definiciones.ts; lo revisa src/datos/baseDeDatos.test.ts).
create function app.terreno_por_mision()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  -- terrenos:inicio
  select '{
    "1.1": "campus-uct", "1.2": "campus-uct", "1.3": "campus-uct",
    "2.1": { "red-del-agua": "rural-red-del-agua", "camino-pehuen": "rural-pehuen", "cero-cota": "rural-cero-cota" },
    "2.2": "rural-estanque", "2.3": "rural-conduccion",
    "3.1": "nielol", "3.2": "nielol", "3.3": "nielol"
  }'::jsonb
  -- terrenos:fin
$$;

-- La 3.1 y la 3.2 ocurren en el Ñielol pero no se nivelan: se entregan solo sus puntos de cota conocida,
-- para no adelantar las cotas de la 3.3.
create function app.terreno_de(p_mision text, p_piel text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_mision in ('3.1', '3.2') then jsonb_build_object(
      'escenario', t.datos -> 'escenario', 'nombre', t.datos -> 'nombre',
      'puntos', (select jsonb_agg(p) from jsonb_array_elements(t.datos -> 'puntos') p where (p ->> 'pr')::boolean))
    else t.datos end
  from app.terrenos t
  where t.id = coalesce(app.terreno_por_mision() -> p_mision ->> p_piel, app.terreno_por_mision() ->> p_mision);
$$;

create function app.auditoria_de(p_mision text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$ select datos from app.terrenos where id = 'auditoria' and p_mision in ('3.1', '3.2') $$;

-- Lo que recibe el estudiante, con la piel del intento que tiene abierto.
create function app.terreno_mision(p_curso uuid, p_mision text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos;
begin
  select * into v_intento from app.intentos
  where curso_id = p_curso and estudiante_id = (select auth.uid()) and mision_id = p_mision
  order by numero desc limit 1;
  if not found then
    raise exception 'Primero hay que abrir la misión' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object('terreno', app.terreno_de(p_mision, v_intento.piel), 'auditoria', app.auditoria_de(p_mision));
end;
$$;

grant execute on function app.terreno_mision(uuid, text) to authenticated;

-- Solo el administrador. Con intentos en curso no se cambian: las libretas quedarían sobre otro terreno.
create function app.cargar_terrenos(p_terrenos jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from app.intentos) then
    raise exception 'Ya hay intentos: cambiar los terrenos invalidaría sus libretas' using errcode = 'check_violation';
  end if;
  delete from app.terrenos;
  insert into app.terrenos (id, datos) select key, value from jsonb_each(p_terrenos);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Entrega: evalúa contra el terreno de la base y guarda la recompensa, que en la 3.2 y la 3.3 espera el
-- veredicto.

alter table app.evaluaciones add column recompensa jsonb not null default '[]' check (jsonb_typeof(recompensa) = 'array');
comment on column app.evaluaciones.recompensa is 'XP que corresponde a esta entrega si es la primera aprobación (motor/puntaje.ts).';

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
    'terreno', app.terreno_de(v_intento.mision_id, v_intento.piel), 'auditoria', app.auditoria_de(v_intento.mision_id));
end;
$$;

-- La misión queda aprobada, se abre la siguiente y, si es la primera vez, se otorga el XP de la entrega.
create function app.aprobar_mision(p_intento app.intentos, p_evaluacion uuid)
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
  if v_primera then
    insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp, mision_id, evaluacion_id)
    select p_intento.curso_id, p_intento.estudiante_id, r.ambito, r.tipo, r.xp, p_intento.mision_id, p_evaluacion
    from app.evaluaciones e, jsonb_to_recordset(e.recompensa) as r (ambito app.ambito_xp, tipo app.tipo_movimiento, xp integer)
    where e.id = p_evaluacion;
  end if;
end;
$$;

create or replace function app.registrar_entrega(
  p_intento uuid, p_estudiante uuid, p_huella text, p_resultado jsonb, p_evaluacion_docente boolean, p_recompensa jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos := app.intento_entregable(p_intento, p_estudiante);
  v_aprobada boolean := (p_resultado ->> 'aprobada')::boolean;
  v_evaluacion uuid;
begin
  if md5(app.intento_json(v_intento)::text) <> p_huella then
    raise exception 'intento_cambio' using errcode = 'serialization_failure';
  end if;

  insert into app.evaluaciones (intento_id, aprobada, en_comision, resultado, recompensa)
  values (p_intento, v_aprobada, v_aprobada and p_evaluacion_docente, p_resultado, case when v_aprobada then p_recompensa else '[]' end)
  returning id into v_evaluacion;

  if not v_aprobada then
    update app.avance set estado = 'a_reintentar', fallas = fallas + 1, actualizado_en = now()
    where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and mision_id = v_intento.mision_id;
    return;
  end if;
  if p_evaluacion_docente then
    update app.avance set estado = 'en_evaluacion', actualizado_en = now()
    where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and mision_id = v_intento.mision_id;
    return;
  end if;

  perform app.aprobar_mision(v_intento, v_evaluacion);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Comisión (CP-07). El docente manda los puntajes; el porcentaje de cada evaluador, la mayoría y el
-- desempate los calcula el servidor (motor/evaluacionOral.ts).

drop policy "un docente del curso registra el veredicto" on app.veredictos;
revoke insert on app.veredictos from authenticated;
revoke insert (evaluacion_id, aprobada, votos_favor, votos_contra, desempate_docente, evaluadores, evidencia_ruta) on app.veredictos from authenticated;
alter table app.veredictos add column evidencia_nombre text check (char_length(evidencia_nombre) <= 200);

-- La evidencia es una grabación, una presentación o un acta: dato personal. Almacén privado; la ven solo
-- los docentes del curso, y no se cambia después del veredicto. Ruta: <evaluación>/<nombre al azar>.
insert into storage.buckets (id, name, public, file_size_limit) values ('evidencias', 'evidencias', false, 52428800);

create function app.puede_ver_evidencia(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$' and exists (
    select 1 from app.evaluaciones e join app.intentos i on i.id = e.intento_id
    where e.id::text = split_part(p_ruta, '/', 1) and app.es_docente_de(i.curso_id));
$$;

create function app.puede_cargar_evidencia(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.puede_ver_evidencia(p_ruta) and exists (
    select 1 from app.evaluaciones e
    where e.id::text = split_part(p_ruta, '/', 1) and e.en_comision
      and not exists (select 1 from app.veredictos v where v.evaluacion_id = e.id));
$$;

grant execute on function app.puede_ver_evidencia(text), app.puede_cargar_evidencia(text) to authenticated;

create policy "sus docentes ven la evidencia" on storage.objects
  for select to authenticated using (bucket_id = 'evidencias' and app.puede_ver_evidencia(name));
create policy "sus docentes cargan la evidencia antes del veredicto" on storage.objects
  for insert to authenticated with check (bucket_id = 'evidencias' and app.puede_cargar_evidencia(name));
create policy "sus docentes descartan la que no se usó" on storage.objects
  for delete to authenticated using (bucket_id = 'evidencias' and app.puede_cargar_evidencia(name));

create function app.registrar_veredicto(p_evaluacion uuid, p_evaluadores jsonb, p_evidencia_ruta text, p_evidencia_nombre text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_evaluacion app.evaluaciones;
  v_intento app.intentos;
  v_parametros jsonb;
  v_evaluadores jsonb;
  v_favor integer;
  v_contra integer;
  v_docente boolean;
  v_aprobada boolean;
begin
  if not app.puede_dar_veredicto(p_evaluacion) then
    raise exception 'No puedes evaluar esta defensa' using errcode = 'insufficient_privilege';
  end if;
  select * into v_evaluacion from app.evaluaciones where id = p_evaluacion for update;
  if exists (select 1 from app.veredictos where evaluacion_id = p_evaluacion) then
    raise exception 'ya_registrado' using errcode = 'unique_violation';
  end if;
  select * into v_intento from app.intentos where id = v_evaluacion.intento_id;
  v_parametros := app.parametros_curso(v_intento.curso_id) -> 'evaluacionOral';

  if jsonb_typeof(p_evaluadores) is distinct from 'array'
    or jsonb_array_length(p_evaluadores) <> (v_parametros ->> 'evaluadores')::integer
    or (select count(*) from jsonb_array_elements(p_evaluadores) e where e -> 'esDocente' = 'true') <> 1
    or exists (
      select 1 from jsonb_array_elements(p_evaluadores) e
      where char_length(btrim(coalesce(e ->> 'nombre', ''))) not between 1 and 120
        or exists (select 1 from unnest(array['claridad', 'justificacion', 'preguntas', 'terminologia']) c
                   where coalesce(e #>> array['puntajes', c], '') !~ '^[1-4]$'))
  then
    raise exception 'rubrica_incompleta' using errcode = 'check_violation';
  end if;
  if not app.puede_cargar_evidencia(p_evidencia_ruta) or split_part(p_evidencia_ruta, '/', 1) <> p_evaluacion::text
    or not exists (select 1 from storage.objects where bucket_id = 'evidencias' and name = p_evidencia_ruta) then
    raise exception 'falta_evidencia' using errcode = 'check_violation';
  end if;

  -- Porcentaje: promedio de los 4 criterios sobre el máximo (4).
  select jsonb_agg(jsonb_build_object('nombre', btrim(e ->> 'nombre'), 'esDocente', e -> 'esDocente' = 'true', 'puntajes', p.puntajes, 'porcentaje', p.suma * 100.0 / 16) order by n)
  into v_evaluadores
  from jsonb_array_elements(p_evaluadores) with ordinality x (e, n),
    lateral (select jsonb_object_agg(c, (e #>> array['puntajes', c])::integer) as puntajes, sum((e #>> array['puntajes', c])::integer) as suma
             from unnest(array['claridad', 'justificacion', 'preguntas', 'terminologia']) c) p;
  select count(*) filter (where aprueba), count(*) filter (where not aprueba), bool_or(aprueba) filter (where docente)
  into v_favor, v_contra, v_docente
  from (select (e ->> 'porcentaje')::numeric >= (v_parametros ->> 'aprobacionMinimaPct')::numeric as aprueba, (e ->> 'esDocente')::boolean as docente
        from jsonb_array_elements(v_evaluadores) e) v;
  v_aprobada := case when v_favor = v_contra then v_docente else v_favor > v_contra end;

  insert into app.veredictos (evaluacion_id, registrado_por, aprobada, votos_favor, votos_contra, desempate_docente, evaluadores, evidencia_ruta, evidencia_nombre)
  values (p_evaluacion, auth.uid(), v_aprobada, v_favor, v_contra, v_favor = v_contra, v_evaluadores, p_evidencia_ruta, left(p_evidencia_nombre, 200));

  if v_aprobada then
    perform app.aprobar_mision(v_intento, p_evaluacion);
  else
    update app.avance set estado = 'a_reintentar', fallas = fallas + 1, actualizado_en = now()
    where curso_id = v_intento.curso_id and estudiante_id = v_intento.estudiante_id and mision_id = v_intento.mision_id;
  end if;
end;
$$;

grant execute on function app.registrar_veredicto(uuid, jsonb, text, text) to authenticated;

-- El viaje del estudiante trae además el veredicto de sus defensas.
create or replace function app.mi_viaje(p_curso uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_yo uuid := auth.uid();
begin
  if not app.es_estudiante_de(p_curso) then
    raise exception 'No estás inscrito en ese curso' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'todas_abiertas', (select todas_abiertas from app.cursos where id = p_curso),
    'parametros', app.parametros_curso(p_curso),
    'avance', (
      select jsonb_object_agg(a.mision_id, jsonb_build_object('estado', a.estado, 'fallas', a.fallas, 'aprobada_en', app.en_ms(a.aprobada_en)))
      from app.avance a where a.curso_id = p_curso and a.estudiante_id = v_yo),
    'intentos', coalesce((
      select jsonb_agg(app.intento_json(i)) from app.intentos i
      where i.curso_id = p_curso and i.estudiante_id = v_yo
        and i.numero = (select max(u.numero) from app.intentos u
                        where u.curso_id = p_curso and u.estudiante_id = v_yo and u.mision_id = i.mision_id)), '[]'),
    -- Todas las evaluaciones, de la más antigua a la más nueva: la última es la que se muestra y la
    -- primera aprobada es el logro.
    'evaluaciones', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mision_id', i.mision_id, 'intento', i.numero, 'en', app.en_ms(coalesce(v.registrado_en, e.evaluada_en)), 'resultado', e.resultado,
        'veredicto', case when v.evaluacion_id is not null then jsonb_build_object(
          'aprobada', v.aprobada, 'favor', v.votos_favor, 'contra', v.votos_contra, 'desempate', v.desempate_docente) end,
        'en_comision', e.en_comision and v.evaluacion_id is null,
        'aprobada', case when e.en_comision then coalesce(v.aprobada, false) else e.aprobada end,
        'recompensa', coalesce((
          select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'xp', m.xp, 'ambito', m.ambito, 'mision_id', m.mision_id) order by m.registrado_en, m.id)
          from app.movimientos_xp m where m.evaluacion_id = e.id), '[]')
      ) order by e.evaluada_en, e.id)
      from app.evaluaciones e
      join app.intentos i on i.id = e.intento_id
      left join app.veredictos v on v.evaluacion_id = e.id
      where i.curso_id = p_curso and i.estudiante_id = v_yo), '[]'),
    'movimientos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'xp', m.xp, 'ambito', m.ambito, 'mision_id', m.mision_id) order by m.registrado_en, m.id)
      from app.movimientos_xp m where m.curso_id = p_curso and m.estudiante_id = v_yo), '[]')
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Panel del curso, en una sola lectura. Solo para sus docentes.

create function app.panel_curso(p_curso uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.es_docente_de(p_curso) then
    raise exception 'No eres docente de ese curso' using errcode = 'insufficient_privilege';
  end if;
  return (
    select jsonb_build_object(
      'nombre', c.nombre, 'periodo', c.periodo, 'ajustes', c.ajustes, 'todas_abiertas', c.todas_abiertas,
      'avance', coalesce((
        select jsonb_object_agg(x.estudiante_id, x.misiones) from (
          select a.estudiante_id, jsonb_object_agg(a.mision_id, jsonb_build_object('estado', a.estado, 'fallas', a.fallas, 'aprobada_en', app.en_ms(a.aprobada_en))) as misiones
          from app.avance a where a.curso_id = p_curso group by a.estudiante_id) x), '{}'),
      'defensas', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id, 'estudiante', p.nombre, 'cuadrilla', q.nombre, 'mision_id', i.mision_id, 'en', app.en_ms(e.evaluada_en),
          'criterios', e.resultado -> 'criterios',
          'veredicto', case when v.evaluacion_id is not null then jsonb_build_object(
            'aprobada', v.aprobada, 'favor', v.votos_favor, 'contra', v.votos_contra, 'desempate', v.desempate_docente,
            'en', app.en_ms(v.registrado_en), 'evidencia_ruta', v.evidencia_ruta, 'evidencia_nombre', v.evidencia_nombre) end
        ) order by e.evaluada_en, e.id)
        from app.evaluaciones e
        join app.intentos i on i.id = e.intento_id
        join app.inscripciones n on n.curso_id = i.curso_id and n.estudiante_id = i.estudiante_id
        join app.perfiles p on p.id = i.estudiante_id
        left join app.cuadrillas q on q.id = n.cuadrilla_id
        left join app.veredictos v on v.evaluacion_id = e.id
        where i.curso_id = p_curso and e.en_comision), '[]'))
    from app.cursos c where c.id = p_curso);
end;
$$;

grant execute on function app.panel_curso(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Configuración: la base acepta solo los parámetros que ofrece el panel, con sus rangos
-- (src/datos/configuracion.ts; lo revisa src/datos/baseDeDatos.test.ts). Número: [mínimo, máximo,
-- entero]. Opción: la lista.

create function app.parametros_editables()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  -- editables:inicio
  select '{
    "toleranciaCierre.coeficienteMm": [1, 50, false],
    "montaje.errorMaximoMm": [0, 5, false],
    "reintentos.fallasAntesDePista": [1, 5, true],
    "acto2.pendienteMinimaGravedadPct": [0.1, 5, false],
    "acto2.pendienteMaximaTransitablePct": [1, 20, false],
    "acto2.presionMinimaMca": [1, 50, false],
    "perfil.escalaHorizontal": [10, 5000, true],
    "perfil.escalaVertical": [1, 1000, true],
    "evaluacionOral.aprobacionMinimaPct": [1, 100, true],
    "evaluacionOral.evaluadores": [2, 3, true],
    "xp.lecturaExacta": [0, 5000, true],
    "xp.porInsignia.bronce": [0, 5000, true],
    "xp.porInsignia.plata": [0, 5000, true],
    "xp.porInsignia.oro": [0, 5000, true],
    "xp.porInsignia.integrador": [0, 5000, true],
    "xp.bonusPrecision.bajo5mm": [0, 5000, true],
    "xp.bonusPrecision.bajo10mm": [0, 5000, true],
    "xp.bonusPrimeraSinErrores": [0, 5000, true],
    "xp.bonusCooperativa": [0, 5000, true],
    "xp.bonusAyuda": [0, 5000, true],
    "xp.penalizacionTachadura": [0, 5000, true],
    "modoDesnivel.acto0": ["automatico", "asistido", "manual"],
    "modoDesnivel.acto2": ["automatico", "asistido", "manual"],
    "modoDesnivel.acto3": ["automatico", "asistido", "manual"],
    "acto2.piel": ["red-del-agua", "camino-pehuen", "cero-cota"]
  }'::jsonb
  -- editables:fin
$$;

create function app.revisar_ajustes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ajuste record;
  v_regla jsonb;
  v_vale boolean;
begin
  for v_ajuste in select key, value from jsonb_each(new.ajustes) loop
    v_regla := app.parametros_editables() -> v_ajuste.key;
    v_vale := case
      when v_regla is null then false
      when jsonb_typeof(v_regla -> 0) = 'string' then v_regla @> jsonb_build_array(v_ajuste.value) and jsonb_typeof(v_ajuste.value) = 'string'
      when jsonb_typeof(v_ajuste.value) = 'number' then (v_ajuste.value #>> '{}')::numeric between (v_regla ->> 0)::numeric and (v_regla ->> 1)::numeric
        and (not (v_regla ->> 2)::boolean or (v_ajuste.value #>> '{}')::numeric % 1 = 0)
      else false end;
    if not v_vale then
      raise exception 'Ajuste no válido: %', v_ajuste.key using errcode = 'check_violation';
    end if;
  end loop;
  return new;
end;
$$;

create trigger revisar_ajustes before insert or update of ajustes on app.cursos
  for each row execute function app.revisar_ajustes();
