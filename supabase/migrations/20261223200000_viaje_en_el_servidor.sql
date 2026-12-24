-- Fase B3 · El viaje en el servidor: leerlo de una vez, entregar una misión y el avance del curso.
--
-- Quien evalúa es la función `entregar` (supabase/functions), con el mismo motor del juego. Lee aquí lo
-- que hay guardado (`datos_entrega`) y registra el resultado (`registrar_entrega`); ninguna sesión de la
-- aplicación puede llamar a esas dos. El navegador solo dice qué intento entrega, nunca cómo le fue.

-- Tras una entrega fallida el jugador corrige sobre el mismo intento (motor/progreso.ts): "a reintentar"
-- también se edita. Aprobado o en manos de la comisión, ya no cambia.
create or replace function app.puede_editar_intento(p_intento uuid)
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
      and a.estado in ('en_curso', 'a_reintentar')
      and i.numero = (
        select max(numero) from app.intentos u
        where u.curso_id = i.curso_id and u.estudiante_id = i.estudiante_id and u.mision_id = i.mision_id
      )
  );
$$;

-- El identificador lo elige la aplicación: si se corta la red justo después de guardar, repetir el envío
-- choca con la clave primaria en vez de anotar (o cobrar) dos veces.
grant insert (id) on app.filas_libreta to authenticated;
grant insert (id) on app.tachaduras to authenticated;
-- "Guardar o reemplazar" el borrador escribe también su clave; la política exige que siga siendo suyo.
grant update (intento_id, parte) on app.borradores_libreta to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Formas comunes (internas: sin permiso para la aplicación)

create function app.en_ms(p timestamptz)
returns bigint
language sql
immutable
set search_path = ''
as $$ select (extract(epoch from p) * 1000)::bigint $$;

create function app.intento_json(p_intento app.intentos)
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

-- ---------------------------------------------------------------------------------------------
-- El viaje de quien consulta, en una sola lectura coherente.

create function app.mi_viaje(p_curso uuid)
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
        'mision_id', i.mision_id, 'intento', i.numero, 'en', app.en_ms(e.evaluada_en), 'resultado', e.resultado,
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

grant execute on function app.mi_viaje(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Entregar una misión. Solo las llama la función `entregar`, con la persona ya identificada.

-- Bloquea y devuelve el intento si esa persona puede entregarlo ahora.
create function app.intento_entregable(p_intento uuid, p_estudiante uuid)
returns app.intentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos;
  v_estado app.estado_mision;
begin
  select * into v_intento from app.intentos where id = p_intento and estudiante_id = p_estudiante for update;
  if not found then
    raise exception 'intento_ajeno' using errcode = 'insufficient_privilege';
  end if;
  select estado into v_estado from app.avance
  where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and mision_id = v_intento.mision_id for update;
  if v_estado not in ('en_curso', 'a_reintentar') or exists (
    select 1 from app.intentos u
    where u.curso_id = v_intento.curso_id and u.estudiante_id = p_estudiante and u.mision_id = v_intento.mision_id and u.numero > v_intento.numero
  ) then
    raise exception 'intento_cerrado' using errcode = 'check_violation';
  end if;
  return v_intento;
end;
$$;

-- Lo que se evalúa, con su huella: al registrar se comprueba que nada cambió entre medio.
create function app.datos_entrega(p_intento uuid, p_estudiante uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intento app.intentos := app.intento_entregable(p_intento, p_estudiante);
  v_json jsonb := app.intento_json(v_intento);
begin
  return jsonb_build_object('intento', v_json, 'parametros', app.parametros_curso(v_intento.curso_id), 'huella', md5(v_json::text));
end;
$$;

-- Resultado de la entrega (motor/progreso.ts, entregar y resolver). En la primera aprobación otorga la
-- recompensa y abre la misión siguiente; si espera a la comisión, la recompensa queda para el veredicto.
create function app.registrar_entrega(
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
  v_primera boolean;
begin
  if md5(app.intento_json(v_intento)::text) <> p_huella then
    raise exception 'intento_cambio' using errcode = 'serialization_failure';
  end if;

  insert into app.evaluaciones (intento_id, aprobada, en_comision, resultado)
  values (p_intento, v_aprobada, v_aprobada and p_evaluacion_docente, p_resultado)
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

  select aprobada_en is null into v_primera from app.avance
  where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and mision_id = v_intento.mision_id;
  update app.avance set estado = 'aprobada', aprobada_en = coalesce(aprobada_en, now()), actualizado_en = now()
  where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and mision_id = v_intento.mision_id;
  update app.avance set estado = 'disponible', actualizado_en = now()
  where curso_id = v_intento.curso_id and estudiante_id = p_estudiante and estado = 'bloqueada'
    and mision_id = (app.misiones())[array_position(app.misiones(), v_intento.mision_id) + 1];
  if v_primera then
    insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp, mision_id, evaluacion_id)
    select v_intento.curso_id, p_estudiante, r.ambito, r.tipo, r.xp, v_intento.mision_id, v_evaluacion
    from jsonb_to_recordset(p_recompensa) as r (ambito app.ambito_xp, tipo app.tipo_movimiento, xp integer);
  end if;
end;
$$;

grant execute on function app.datos_entrega(uuid, uuid),
  app.registrar_entrega(uuid, uuid, text, jsonb, boolean, jsonb) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Avance del curso para la cuadrilla y la clasificación. De los demás se ve solo el resumen: nombre,
-- XP total y misiones aprobadas. Nunca sus fallas, sus libretas ni el detalle de su XP.
--
-- Las misiones grupales las aprueba la cuadrilla: valen una vez, con la primera aprobación de alguno de
-- sus integrantes. Si no, cuatro integrantes sumarían cuatro veces el mismo bonus.

create function app.avance_curso(p_curso uuid)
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
          where a.curso_id = p_curso and a.estudiante_id = i.estudiante_id and a.aprobada_en is not null), '[]')
      ) order by p.nombre)
      from app.inscripciones i join app.perfiles p on p.id = i.estudiante_id where i.curso_id = p_curso), '[]'),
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

grant execute on function app.avance_curso(uuid) to authenticated;
