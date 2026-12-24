-- El viaje en el servidor (B3): entregar solo por la función del servidor, recompensa una sola vez,
-- reintentos, comisión, y qué se ve de los compañeros.
begin;
\ir ayudantes.inc
select plan(34);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
select pruebas.crear_cuenta('Persona Ajena') as ajena \gset
insert into app.cursos (nombre, periodo, creado_por, ajustes) values ('Topografía A', '2027-1', :'gil', '{"xp.penalizacionTachadura": 25}');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.cuadrillas (curso_id, nombre) values (:'curso', 'Cuadrilla 1');
select id as cuadrilla from app.cuadrillas where curso_id = :'curso' \gset
insert into app.inscripciones (curso_id, estudiante_id, cuadrilla_id) values (:'curso', :'camila', :'cuadrilla'), (:'curso', :'diego', :'cuadrilla');

-- Lo que hace la función `entregar`: leer, evaluar (aquí, el resultado que se le dé) y registrar.
create function pruebas.entregar(p_intento uuid, p_estudiante uuid, p_aprobada boolean, p_docente boolean default false, p_recompensa jsonb default '[]')
returns void language sql as $$
  select app.registrar_entrega(p_intento, p_estudiante, app.datos_entrega(p_intento, p_estudiante) ->> 'huella',
    jsonb_build_object('aprobada', p_aprobada, 'criterios', '[]'::jsonb, 'motivo', null, 'desempeno', '{"lecturasExactas": 2, "errorCierreMm": 3}'::jsonb), p_docente, p_recompensa);
$$;

-- Guardar: identificador de la aplicación, sin duplicar al repetir el envío.
select pruebas.entrar(:'camila');
select (app.comenzar_mision(:'curso', '1.1')).id as intento \gset
select lives_ok(format($$ insert into app.filas_libreta (id, intento_id, estacion, punto, tipo, lectura_mm) values ('f0000000-0000-4000-8000-000000000001', %L, 'E1', 'PR-1', 'LT', 1598) $$, :'intento'),
  'se anota con el identificador que manda la aplicación');
select throws_ok(format($$ insert into app.filas_libreta (id, intento_id, estacion, punto, tipo, lectura_mm) values ('f0000000-0000-4000-8000-000000000001', %L, 'E1', 'PR-1', 'LT', 1598) $$, :'intento'),
  '23505', null, 'repetir el envío no anota dos veces');
insert into app.tachaduras (id, fila_id, campo, valor_nuevo) values (gen_random_uuid(), 'f0000000-0000-4000-8000-000000000001', 'lecturaMm', 1597);
select lives_ok(format($$ insert into app.borradores_libreta (intento_id, parte, datos) values (%L, '_', '{"lectura": "1,"}')
  on conflict (intento_id, parte) do update set intento_id = excluded.intento_id, parte = excluded.parte, datos = excluded.datos $$, :'intento'), 'se guarda el borrador');
select lives_ok(format($$ insert into app.borradores_libreta (intento_id, parte, datos) values (%L, '_', '{"lectura": "1,5"}')
  on conflict (intento_id, parte) do update set intento_id = excluded.intento_id, parte = excluded.parte, datos = excluded.datos $$, :'intento'), 'y se reemplaza');

-- Leer el viaje.
select app.mi_viaje(:'curso') as viaje \gset
select is(:'viaje'::jsonb #>> '{avance,1.1,estado}', 'en_curso', 'el viaje trae el avance');
select is(:'viaje'::jsonb #>> '{parametros,xp,penalizacionTachadura}', '25', 'y los parámetros del curso con sus ajustes');
select is(:'viaje'::jsonb #>> '{intentos,0,filas,0,tachaduras,0,valor_nuevo}', '1597', 'y la libreta con sus tachaduras');
select is(:'viaje'::jsonb #>> '{intentos,0,borradores,_,lectura}', '1,5', 'y la línea a medio escribir');
select is(:'viaje'::jsonb #>> '{movimientos,0,xp}', '-25', 'y el XP');

-- El estudiante no evalúa ni registra.
select throws_ok(format($$ select app.datos_entrega(%L, %L) $$, :'intento', :'camila'), '42501', null, 'la aplicación no lee los datos de evaluación');
select throws_ok(format($$ select app.registrar_entrega(%L, %L, '', '{"aprobada": true}', false, '[]') $$, :'intento', :'camila'), '42501', null,
  'la aplicación no registra una entrega: nadie se aprueba solo');

-- Entrega fallida: cuenta la falla, no da XP y se puede corregir sobre el mismo intento.
select pruebas.salir();
select lives_ok(format($$ select pruebas.entregar(%L, %L, false, false, '[{"tipo":"mision","xp":100,"ambito":"individual"}]') $$, :'intento', :'camila'), 'entrega rechazada');
select results_eq(format($$ select estado::text, fallas from app.avance where estudiante_id = %L and mision_id = '1.1' $$, :'camila'), $$ values ('a_reintentar', 1) $$, 'queda por reintentar, con una falla');
select is((select count(*)::int from app.movimientos_xp where curso_id = :'curso' and tipo = 'mision'), 0, 'sin recompensa');
select throws_ok(format($$ select app.datos_entrega(%L, %L) $$, :'intento', :'diego'), '42501', 'intento_ajeno', 'nadie entrega un intento ajeno');
select pruebas.entrar(:'camila');
select lives_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm, distancia_m) values (%L, 'E1', 'P1', 'LA', 1161, 31) $$, :'intento'),
  'tras el rechazo se sigue anotando en el mismo intento');

-- Si algo cambió mientras se evaluaba, no se registra.
select pruebas.salir();
select throws_ok(format($$ select app.registrar_entrega(%L, %L, 'huella-vieja', '{"aprobada": true}', false, '[]') $$, :'intento', :'camila'), '40001', 'intento_cambio',
  'no se aprueba con una libreta distinta de la evaluada');

-- Aprobada: XP y misión siguiente, una sola vez.
select lives_ok(format($$ select pruebas.entregar(%L, %L, true, false, '[{"tipo":"mision","xp":100,"ambito":"individual"},{"tipo":"lecturas-exactas","xp":200,"ambito":"individual"}]') $$, :'intento', :'camila'), 'entrega aprobada');
select results_eq(format($$ select mision_id, estado::text from app.avance where estudiante_id = %L order by mision_id limit 3 $$, :'camila'),
  $$ values ('1.1', 'aprobada'), ('1.2', 'disponible'), ('1.3', 'bloqueada') $$, 'se aprueba y abre solo la siguiente');
select is((select sum(xp)::int from app.movimientos_xp where curso_id = :'curso'), 275, 'otorga la recompensa');
select throws_ok(format($$ select pruebas.entregar(%L, %L, true) $$, :'intento', :'camila'), '23514', 'intento_cerrado', 'una entrega aprobada no se repite');
select pruebas.entrar(:'camila');
select throws_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm) values (%L, 'E1', 'X', 'LT', 1000) $$, :'intento'), '42501', null,
  'la libreta aprobada ya no cambia');
select (app.nuevo_intento(:'curso', '1.1')).id as segundo \gset
select pruebas.salir();
select throws_ok(format($$ select pruebas.entregar(%L, %L, true) $$, :'intento', :'camila'), '23514', 'intento_cerrado', 'solo se entrega el último intento');
select pruebas.entregar(:'segundo', :'camila', true, false, '[{"tipo":"mision","xp":100,"ambito":"individual"}]');
select is((select sum(xp)::int from app.movimientos_xp where curso_id = :'curso'), 275, 'volver a aprobar no repite la recompensa');

-- Defensa oral: espera a la comisión, sin XP ni misión siguiente.
update app.avance set estado = 'disponible' where estudiante_id = :'camila' and mision_id = '3.2';
select pruebas.entrar(:'camila');
select (app.comenzar_mision(:'curso', '3.2')).id as defensa \gset
select pruebas.salir();
select pruebas.entregar(:'defensa', :'camila', true, true, '[{"tipo":"mision","xp":150,"ambito":"individual"}]');
select results_eq(format($$ select mision_id, estado::text from app.avance where estudiante_id = %L and mision_id >= '3.2' order by 1 $$, :'camila'),
  $$ values ('3.2', 'en_evaluacion'), ('3.3', 'bloqueada') $$, 'la 3.2 espera a la comisión');
select is((select sum(xp)::int from app.movimientos_xp where curso_id = :'curso'), 275, 'sin XP hasta el veredicto');
select pruebas.entrar(:'camila');
select is((select e ->> 'aprobada' || '/' || (e ->> 'en_comision') from jsonb_array_elements(app.mi_viaje(:'curso') -> 'evaluaciones') e where e ->> 'mision_id' = '3.2'), 'false/true',
  'en el viaje aparece en comisión, no aprobada');

-- Misión grupal: vale una vez por cuadrilla, aunque la aprueben dos integrantes.
select pruebas.salir();
update app.avance set estado = 'disponible' where mision_id = '2.3';
select pruebas.entrar(:'camila');
select (app.comenzar_mision(:'curso', '2.3')).id as grupal1 \gset
select pruebas.entrar(:'diego');
select (app.comenzar_mision(:'curso', '2.3')).id as grupal2 \gset
select pruebas.salir();
select pruebas.entregar(:'grupal1', :'camila', true, false, '[{"tipo":"mision","xp":150,"ambito":"cuadrilla"},{"tipo":"bonus-cooperativa","xp":100,"ambito":"cuadrilla"}]');
select pruebas.entregar(:'grupal2', :'diego', true, false, '[{"tipo":"mision","xp":150,"ambito":"cuadrilla"},{"tipo":"bonus-cooperativa","xp":100,"ambito":"cuadrilla"}]');
select pruebas.entrar(:'diego');
select app.avance_curso(:'curso') as avance \gset
select is(jsonb_array_length(:'avance'::jsonb -> 'grupales'), 1, 'la grupal cuenta una vez por cuadrilla');
select is(jsonb_array_length(:'avance'::jsonb #> '{grupales,0,movimientos}'), 2, 'con su XP y su bonus');
select results_eq(format($$ select e ->> 'nombre', (e ->> 'xp')::int, e -> 'aprobadas' from jsonb_array_elements(%L::jsonb -> 'estudiantes') e $$, :'avance'),
  $$ values ('Camila Reyes', 275, '["1.1", "2.3"]'::jsonb), ('Diego Soto', 0, '["2.3"]'::jsonb) $$, 'de cada compañero, XP total y misiones aprobadas');
select is((select count(*)::int from (select distinct k from jsonb_array_elements(:'avance'::jsonb -> 'estudiantes') e, jsonb_object_keys(e) k) x), 7,
  'y nada más que a cuántos ayudó y si pide ayuda: ni fallas ni detalle');

-- Quien no participa no ve nada; el docente del curso sí.
select pruebas.entrar(:'ajena');
select throws_ok(format($$ select app.mi_viaje(%L) $$, :'curso'), '42501', null, 'sin inscripción no hay viaje');
select throws_ok(format($$ select app.avance_curso(%L) $$, :'curso'), '42501', null, 'ni avance del curso');
select pruebas.entrar(:'gil');
select lives_ok(format($$ select app.avance_curso(%L) $$, :'curso'), 'el docente ve el avance de su curso');

select * from finish();
rollback;
