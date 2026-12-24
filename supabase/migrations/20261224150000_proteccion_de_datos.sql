-- Fase B6 · Protección de datos (PRD §16, RF-15 a RF-21).
--
-- Aviso de privacidad con constancia de lectura, "Mis datos" (acceso y copia), solicitudes de derechos con
-- su plazo legal, exportación de investigación sin nombres y bitácora de quién consulta o saca datos.
-- Aparece un encargo nuevo, el contacto de datos: lo asigna el administrador, no es un rol del juego.

-- Versión del aviso vigente. Al cambiar el texto se cambia aquí y en src/datos/privacidad.ts: todos lo
-- vuelven a leer y la autorización de difusión, que era para el texto anterior, deja de valer.
create function app.version_aviso()
returns text
language sql
immutable
set search_path = ''
as $$
  select
  -- version-aviso:inicio
  '2027-1-borrador'
  -- version-aviso:fin
  ::text;
$$;

grant execute on function app.version_aviso() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Contacto de datos: responde solicitudes, ve la bitácora y saca la exportación de investigación.
--   select app.hacer_contacto_de_datos('persona@uct.cl');

create table app.contactos_datos (
  usuario_id uuid primary key references app.perfiles (id) on delete cascade,
  desde timestamptz not null default now()
);

alter table app.contactos_datos enable row level security;
grant all on app.contactos_datos to service_role;

create function app.es_contacto_de_datos()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.contactos_datos c join app.perfiles p on p.id = c.usuario_id
                 where c.usuario_id = (select auth.uid()) and p.rol = 'docente');
$$;

grant execute on function app.es_contacto_de_datos() to authenticated;

create function app.hacer_contacto_de_datos(p_correo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select p.id into v_id from auth.users u join app.perfiles p on p.id = u.id
   where lower(u.email) = lower(btrim(p_correo)) and p.rol = 'docente';
  if v_id is null then
    raise exception 'No hay ninguna cuenta docente con ese correo' using errcode = 'P0001';
  end if;
  insert into app.contactos_datos (usuario_id) values (v_id) on conflict do nothing;
  return v_id;
end;
$$;

grant execute on function app.hacer_contacto_de_datos(text) to service_role;

create function app.exigir_contacto_de_datos()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.es_contacto_de_datos() then
    raise exception 'Solo el contacto de datos' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Constancia de que la persona recibió el aviso. No es un consentimiento.

create table app.avisos_leidos (
  usuario_id uuid not null default auth.uid() references app.perfiles (id) on delete cascade,
  version text not null check (char_length(version) between 1 and 40),
  leido_en timestamptz not null default now(),
  primary key (usuario_id, version)
);

alter table app.avisos_leidos enable row level security;
grant select, insert (version) on app.avisos_leidos to authenticated;
grant all on app.avisos_leidos to service_role;

create policy "cada cual ve los suyos" on app.avisos_leidos
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy "cada cual deja constancia del vigente" on app.avisos_leidos
  for insert to authenticated with check (usuario_id = (select auth.uid()) and version = app.version_aviso());

-- Se decide sobre el texto vigente, nunca sobre otro.
create or replace function app.consentimiento_hora_del_servidor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.version_aviso is distinct from app.version_aviso() then
    raise exception 'aviso_desactualizado' using errcode = 'check_violation';
  end if;
  new.registrado_en := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Bitácora: quién consultó o sacó datos personales por la aplicación. Nadie la escribe ni la edita
-- desde la aplicación: solo las funciones de abajo.

create type app.accion_datos as enum (
  'panel', 'evidencia', 'exportacion-curso', 'exportacion-investigacion', 'solicitud-respondida', 'solicitud-prorrogada', 'cuenta-suprimida'
);

create table app.bitacora (
  id bigint generated always as identity primary key,
  actor_id uuid references app.perfiles (id) on delete set null,
  accion app.accion_datos not null,
  curso_id uuid references app.cursos (id) on delete set null,
  personas integer not null check (personas >= 0),
  justificacion text check (char_length(justificacion) <= 500),
  en timestamptz not null default now()
);

comment on table app.bitacora is 'Solo lo hecho por la aplicación. Lo hecho directo en la base queda en los registros de Postgres.';
create index on app.bitacora (curso_id, en desc);

alter table app.bitacora enable row level security;
grant all on app.bitacora to service_role;

create function app.anotar_bitacora(p_accion app.accion_datos, p_curso uuid, p_personas integer, p_justificacion text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into app.bitacora (actor_id, accion, curso_id, personas, justificacion)
  values ((select auth.uid()), p_accion, p_curso, p_personas, nullif(btrim(p_justificacion), ''));
$$;

create function app.inscritos(p_curso uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from app.inscripciones where curso_id = p_curso;
$$;

-- El panel del curso queda anotado una vez al día por docente: se relee con cada cambio.
alter function app.panel_curso(uuid) rename to datos_panel;
revoke execute on function app.datos_panel(uuid) from authenticated;

create function app.panel_curso(p_curso uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_datos jsonb := app.datos_panel(p_curso);
begin
  if not exists (
    select 1 from app.bitacora
    where curso_id = p_curso and actor_id = (select auth.uid()) and accion = 'panel'
      and (en at time zone 'America/Santiago')::date = (now() at time zone 'America/Santiago')::date
  ) then
    perform app.anotar_bitacora('panel', p_curso, app.inscritos(p_curso));
  end if;
  return v_datos;
end;
$$;

-- Antes de descargar la evidencia de una defensa.
create function app.anotar_evidencia(p_evaluacion uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_curso uuid;
begin
  select i.curso_id into v_curso from app.evaluaciones e join app.intentos i on i.id = e.intento_id where e.id = p_evaluacion;
  if v_curso is null or not app.es_docente_de(v_curso) then
    raise exception 'No eres docente de ese curso' using errcode = 'insufficient_privilege';
  end if;
  perform app.anotar_bitacora('evidencia', v_curso, 1);
end;
$$;

-- Antes de descargar la planilla del curso, que lleva nombres: hay que decir para qué (RF-21).
create function app.anotar_exportacion(p_curso uuid, p_justificacion text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.es_docente_de(p_curso) then
    raise exception 'No eres docente de ese curso' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_justificacion, ''))) < 10 then
    raise exception 'falta_justificacion' using errcode = 'check_violation';
  end if;
  perform app.anotar_bitacora('exportacion-curso', p_curso, app.inscritos(p_curso), p_justificacion);
end;
$$;

grant execute on function app.panel_curso(uuid), app.anotar_evidencia(uuid), app.anotar_exportacion(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Solicitudes de derechos (Arts. 4 a 11): 30 días corridos, prorrogables una vez por otros 30.

create type app.derecho as enum ('rectificacion', 'supresion', 'bloqueo', 'otro');
create type app.resultado_solicitud as enum ('acogida', 'acogida-en-parte', 'denegada');

create table app.solicitudes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid default auth.uid() references app.perfiles (id) on delete set null,
  derecho app.derecho not null,
  detalle text not null check (char_length(btrim(detalle)) between 10 and 1000),
  ingresada_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '30 days',
  motivo_prorroga text check (char_length(btrim(motivo_prorroga)) between 10 and 500),
  resultado app.resultado_solicitud,
  respuesta text check (char_length(btrim(respuesta)) between 10 and 2000),
  respondida_en timestamptz,
  check ((resultado is null) = (respuesta is null) and (resultado is null) = (respondida_en is null))
);

-- Una abierta por derecho: repetirla no acelera la respuesta.
create unique index una_abierta_por_derecho on app.solicitudes (usuario_id, derecho) where respondida_en is null;

alter table app.solicitudes enable row level security;
grant select, insert (derecho, detalle) on app.solicitudes to authenticated;
grant all on app.solicitudes to service_role;

create policy "cada cual ve las suyas" on app.solicitudes
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy "cada cual ingresa las suyas" on app.solicitudes
  for insert to authenticated with check (usuario_id = (select auth.uid()));

create function app.responder_solicitud(p_solicitud uuid, p_resultado app.resultado_solicitud, p_respuesta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_contacto_de_datos();
  update app.solicitudes set resultado = p_resultado, respuesta = btrim(p_respuesta), respondida_en = now()
   where id = p_solicitud and respondida_en is null;
  if not found then
    raise exception 'ya_respondida' using errcode = 'check_violation';
  end if;
  perform app.anotar_bitacora('solicitud-respondida', null, 1);
end;
$$;

create function app.prorrogar_solicitud(p_solicitud uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_contacto_de_datos();
  if char_length(btrim(coalesce(p_motivo, ''))) < 10 then
    raise exception 'falta_motivo' using errcode = 'check_violation';
  end if;
  -- Una sola vez y antes de que venza.
  update app.solicitudes set motivo_prorroga = btrim(p_motivo), vence_en = vence_en + interval '30 days'
   where id = p_solicitud and respondida_en is null and motivo_prorroga is null and vence_en > now();
  if not found then
    raise exception 'sin_prorroga' using errcode = 'check_violation';
  end if;
  perform app.anotar_bitacora('solicitud-prorrogada', null, 1);
end;
$$;

grant execute on function app.responder_solicitud(uuid, app.resultado_solicitud, text), app.prorrogar_solicitud(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Mis datos (acceso y portabilidad): todo lo que la base guarda de quien consulta, y nada de otros. Los
-- compañeros que ayudaron o pidieron ayuda no se nombran: son datos de ellos.

create function app.mis_datos()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version_aviso', app.version_aviso(),
    'cuenta', (select jsonb_build_object('nombre', p.nombre, 'rol', p.rol, 'correo', u.email, 'creada_en', p.creado_en)
               from app.perfiles p join auth.users u on u.id = p.id where p.id = yo.id),
    'cursos', coalesce((
      select jsonb_agg(jsonb_build_object('curso', c.nombre, 'periodo', c.periodo, 'cuadrilla', q.nombre, 'inscrito_en', n.inscrito_en) order by n.inscrito_en)
      from app.inscripciones n join app.cursos c on c.id = n.curso_id left join app.cuadrillas q on q.id = n.cuadrilla_id
      where n.estudiante_id = yo.id), '[]'),
    'cursos_docente', coalesce((
      select jsonb_agg(jsonb_build_object('curso', c.nombre, 'periodo', c.periodo) order by c.creado_en)
      from app.curso_docentes d join app.cursos c on c.id = d.curso_id where d.docente_id = yo.id), '[]'),
    'misiones', coalesce((
      select jsonb_agg(jsonb_build_object('mision', a.mision_id, 'estado', a.estado, 'fallas', a.fallas, 'aprobada_en', a.aprobada_en) order by a.curso_id, a.mision_id)
      from app.avance a where a.estudiante_id = yo.id), '[]'),
    'intentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mision', i.mision_id, 'numero', i.numero, 'iniciado_en', i.iniciado_en, 'actualizado_en', i.actualizado_en, 'respuestas', i.estado,
        'jugo_con_otra_cuadrilla', exists (select 1 from app.encuentros x where i.id in (x.intento_a, x.intento_b)),
        'libreta', coalesce((
          select jsonb_agg(to_jsonb(f) - 'id' - 'intento_id' - 'corrige_a' || jsonb_build_object(
            'corrige_a_la_fila', (select o.numero from app.filas_libreta o where o.id = f.corrige_a),
            'tachaduras', coalesce((select jsonb_agg(to_jsonb(t) - 'id' - 'fila_id') from app.tachaduras t where t.fila_id = f.id), '[]')) order by f.parte, f.numero)
          from app.filas_libreta f where f.intento_id = i.id), '[]'),
        'linea_a_medio_escribir', coalesce((select jsonb_agg(b.datos) from app.borradores_libreta b where b.intento_id = i.id), '[]'),
        'evaluaciones', coalesce((
          select jsonb_agg(jsonb_build_object('en', e.evaluada_en, 'aprobada', e.aprobada, 'en_comision', e.en_comision, 'resultado', e.resultado,
            'veredicto', case when v.evaluacion_id is not null then jsonb_build_object('aprobada', v.aprobada, 'votos_favor', v.votos_favor,
              'votos_contra', v.votos_contra, 'puntajes', (select jsonb_agg(x -> 'puntajes') from jsonb_array_elements(v.evaluadores) x),
              'evidencia', v.evidencia_nombre, 'en', v.registrado_en) end) order by e.evaluada_en)
          from app.evaluaciones e left join app.veredictos v on v.evaluacion_id = e.id where e.intento_id = i.id), '[]')
        ) order by i.iniciado_en)
      from app.intentos i where i.estudiante_id = yo.id), '[]'),
    'xp', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'ambito', m.ambito, 'mision', m.mision_id, 'xp', m.xp, 'en', m.registrado_en) order by m.registrado_en)
      from app.movimientos_xp m where m.estudiante_id = yo.id), '[]'),
    'pedidos_de_ayuda', coalesce((
      select jsonb_agg(jsonb_build_object('mision', a.mision_id, 'mensaje', a.mensaje, 'en', a.creado_en)) from app.pedidos_ayuda a where a.estudiante_id = yo.id), '[]'),
    'ayudas', coalesce((
      select jsonb_agg(jsonb_build_object('sentido', case when a.ayudante_id = yo.id then 'enviada' else 'recibida' end, 'mision', a.mision_id,
        'mensaje', a.mensaje, 'enviada_en', a.enviada_en, 'aceptada_en', a.aceptada_en) order by a.enviada_en)
      from app.ayudas a where yo.id in (a.ayudante_id, a.companero_id)), '[]'),
    'eventos_de_investigacion', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'datos', e.datos, 'en', e.registrado_en) order by e.id)
      from research.eventos e join keys.seudonimos s using (seudonimo) where s.usuario_id = yo.id), '[]'),
    'participa_en_investigacion', app.participa_en_investigacion(yo.id),
    'autoriza_difusion', coalesce((
      select c.otorgado and c.version_aviso = app.version_aviso() from app.consentimientos c
      where c.usuario_id = yo.id and c.finalidad = 'difusion' order by c.registrado_en desc, c.id desc limit 1), false),
    'decisiones', coalesce((
      select jsonb_agg(jsonb_build_object('finalidad', c.finalidad, 'otorgado', c.otorgado, 'version_aviso', c.version_aviso, 'en', c.registrado_en) order by c.registrado_en)
      from app.consentimientos c where c.usuario_id = yo.id), '[]'),
    'avisos_leidos', coalesce((select jsonb_agg(jsonb_build_object('version', l.version, 'en', l.leido_en) order by l.leido_en) from app.avisos_leidos l where l.usuario_id = yo.id), '[]'),
    'solicitudes', coalesce((
      select jsonb_agg(to_jsonb(s) - 'usuario_id' order by s.ingresada_en desc) from app.solicitudes s where s.usuario_id = yo.id), '[]'),
    -- Quién consultó o sacó datos de sus cursos desde que se inscribió (Art. 5: a quién se comunican).
    'accesos', coalesce((
      select jsonb_agg(jsonb_build_object('accion', b.accion, 'quien', p.nombre, 'curso', c.nombre, 'motivo', b.justificacion, 'en', b.en) order by b.en desc, b.id desc)
      from app.bitacora b join app.inscripciones n on n.curso_id = b.curso_id and n.estudiante_id = yo.id and b.en >= n.inscrito_en
      join app.cursos c on c.id = b.curso_id left join app.perfiles p on p.id = b.actor_id), '[]')
  )
  from (select auth.uid() as id) yo
  where yo.id is not null;
$$;

grant execute on function app.mis_datos() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Exportación de investigación (RF-18): una fila por persona y misión, con seudónimo. Las columnas son la lista
-- blanca declarada en src/datos/privacidad.ts: una prueba avisa si dejan de coincidir. Sin fechas, cuadrilla ni
-- nombre de curso, que harían fácil reconocer a alguien. Quien se opuso no sale.

create function app.datos_investigacion(p_curso uuid)
returns table (
  -- campos-investigacion:inicio
  seudonimo uuid,
  periodo text,
  mision text,
  estado text,
  intentos integer,
  fallas integer,
  minutos_hasta_aprobar integer,
  lecturas integer,
  correcciones integer,
  tachaduras integer,
  xp integer
  -- campos-investigacion:fin
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.seudonimo, c.periodo, a.mision_id, a.estado::text,
    (select count(*)::int from app.intentos i where i.curso_id = a.curso_id and i.estudiante_id = a.estudiante_id and i.mision_id = a.mision_id),
    a.fallas,
    (select (extract(epoch from a.aprobada_en - min(i.iniciado_en)) / 60)::int from app.intentos i
      where i.curso_id = a.curso_id and i.estudiante_id = a.estudiante_id and i.mision_id = a.mision_id),
    f.lecturas, f.correcciones, f.tachaduras,
    (select coalesce(sum(m.xp), 0)::int from app.movimientos_xp m where m.curso_id = a.curso_id and m.estudiante_id = a.estudiante_id and m.mision_id = a.mision_id)
  from app.avance a
  join app.cursos c on c.id = a.curso_id
  join keys.seudonimos s on s.usuario_id = a.estudiante_id
  cross join lateral (
    select count(*)::int as lecturas, count(l.corrige_a)::int as correcciones,
      (coalesce(sum((select count(*) from app.tachaduras t where t.fila_id = l.id)), 0))::int as tachaduras
    from app.intentos i join app.filas_libreta l on l.intento_id = i.id
    where i.curso_id = a.curso_id and i.estudiante_id = a.estudiante_id and i.mision_id = a.mision_id) f
  where a.curso_id = p_curso and app.participa_en_investigacion(a.estudiante_id)
  order by s.seudonimo, a.mision_id;
$$;

create function app.participantes_investigacion(p_curso uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from app.inscripciones n where n.curso_id = p_curso and app.participa_en_investigacion(n.estudiante_id);
$$;

create function app.exportar_investigacion(p_curso uuid, p_justificacion text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_personas integer := app.participantes_investigacion(p_curso);
begin
  perform app.exigir_contacto_de_datos();
  if char_length(btrim(coalesce(p_justificacion, ''))) < 10 then
    raise exception 'falta_justificacion' using errcode = 'check_violation';
  end if;
  -- Con menos de 5 personas (k = 5), el seudónimo no protege a nadie.
  if v_personas < 5 then
    raise exception 'pocas_personas' using errcode = 'check_violation';
  end if;
  perform app.anotar_bitacora('exportacion-investigacion', p_curso, v_personas, p_justificacion);
  return (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from app.datos_investigacion(p_curso) d);
end;
$$;

-- Página del contacto de datos. No dice quién se opuso.
create function app.panel_datos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.exigir_contacto_de_datos();
  return jsonb_build_object(
    'solicitudes', coalesce((
      select jsonb_agg(to_jsonb(s) - 'usuario_id' || jsonb_build_object('nombre', p.nombre, 'correo', u.email) order by s.respondida_en nulls first, s.vence_en)
      from app.solicitudes s left join app.perfiles p on p.id = s.usuario_id left join auth.users u on u.id = s.usuario_id), '[]'),
    'cursos', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'periodo', c.periodo, 'exportable', app.participantes_investigacion(c.id) >= 5) order by c.creado_en desc)
      from app.cursos c), '[]'),
    'bitacora', coalesce((
      select jsonb_agg(x.fila) from (
        select jsonb_build_object('id', b.id, 'accion', b.accion, 'quien', p.nombre, 'curso', c.nombre, 'personas', b.personas, 'motivo', b.justificacion, 'en', b.en) as fila
        from app.bitacora b left join app.perfiles p on p.id = b.actor_id left join app.cursos c on c.id = b.curso_id
        order by b.id desc limit 200) x), '[]')
  );
end;
$$;

grant execute on function app.exportar_investigacion(uuid, text), app.panel_datos() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Supresión de una cuenta de estudiante, una vez acogida su solicitud. La ejecuta el administrador:
--   select * from app.suprimir_cuenta('persona@ejemplo.cl');
-- Borra a la persona y todo lo suyo en `app` y `keys`. Devuelve los archivos de evidencia que hay que borrar
-- aparte del almacén, porque la base no puede hacerlo.

create function app.suprimir_cuenta(p_correo text)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_archivos text[];
begin
  select p.id into v_id from auth.users u join app.perfiles p on p.id = u.id
   where lower(u.email) = lower(btrim(p_correo)) and p.rol = 'estudiante';
  if v_id is null then
    raise exception 'No hay ninguna cuenta de estudiante con ese correo' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(v.evidencia_ruta), '{}') into v_archivos
    from app.veredictos v join app.evaluaciones e on e.id = v.evaluacion_id join app.intentos i on i.id = e.intento_id
   where i.estudiante_id = v_id and v.evidencia_ruta is not null;
  delete from auth.users where id = v_id;
  perform app.anotar_bitacora('cuenta-suprimida', null, 1);
  return query select unnest(v_archivos);
end;
$$;

grant execute on function app.suprimir_cuenta(text) to service_role;
