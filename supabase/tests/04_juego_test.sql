-- El juego en la base: avance que solo mueve el servidor, semilla del servidor, libreta de solo
-- agregar, tachadura con costo de XP, y nadie se aprueba ni se suma puntos solo.
begin;
\ir ayudantes.inc
select plan(31);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset

insert into app.cursos (nombre, periodo, creado_por, ajustes) values ('Topografía A', '2027-1', :'gil', '{"xp.penalizacionTachadura": 25}');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.cursos (nombre, periodo, creado_por) values ('Topografía B', '2027-1', :'otra');
insert into app.inscripciones (curso_id, estudiante_id) values (:'curso', :'camila'), (:'curso', :'diego');

-- Al inscribirse: las nueve misiones, la primera disponible.
select results_eq(format($$ select mision_id, estado::text from app.avance where estudiante_id = %L order by mision_id limit 2 $$, :'camila'),
  $$ values ('1.1', 'disponible'), ('1.2', 'bloqueada') $$, 'al inscribirse, la 1.1 queda disponible y la 1.2 bloqueada');
select is((select count(*)::int from app.avance where estudiante_id = :'camila'), 9, 'al inscribirse, las nueve misiones');

select pruebas.entrar(:'camila');

-- El avance no se escribe a mano.
select throws_ok($$ update app.avance set estado = 'aprobada', aprobada_en = now() $$, '42501', null,
  'el estudiante no escribe su avance');
select throws_ok($$ insert into app.evaluaciones (intento_id, aprobada, resultado) values (gen_random_uuid(), true, '{}') $$,
  '42501', null, 'el estudiante no escribe evaluaciones');
select throws_ok(format($$ insert into app.movimientos_xp (curso_id, estudiante_id, ambito, tipo, xp) values (%L, auth.uid(), 'individual', 'mision', 9999) $$, :'curso'),
  '42501', null, 'el estudiante no se suma XP');

-- Abrir misiones.
select throws_ok(format($$ select app.comenzar_mision(%L, '1.2') $$, :'curso'), '23514', null, 'una misión bloqueada no se abre');
select lives_ok(format($$ select app.comenzar_mision(%L, '1.1') $$, :'curso'), 'la 1.1 se abre');
select is((select estado::text from app.avance where mision_id = '1.1'), 'en_curso', 'al abrirla queda en curso');
select is((select count(*)::int from app.intentos where mision_id = '1.1'), 1, 'abrirla crea el primer intento');
select (select id from app.intentos where mision_id = '1.1') as intento \gset
select (select semilla from app.intentos where mision_id = '1.1') as semilla \gset
select is((select (app.comenzar_mision(:'curso', '1.1')).id), :'intento'::uuid, 'abrirla de nuevo devuelve el mismo intento');
select throws_ok(format($$ select app.comenzar_mision(%L, '1.1') $$, gen_random_uuid()), '42501', null,
  'no se juega en un curso donde no se está inscrito');

-- El estado del intento se guarda; la semilla no se cambia.
select lives_ok(format($$ update app.intentos set estado = '{"burbujas": {"E1": {"a": 0}}}' where id = %L $$, :'intento'),
  'el estudiante guarda su intento en curso');
select throws_ok(format($$ update app.intentos set semilla = 1 where id = %L $$, :'intento'), '42501', null,
  'la semilla no se cambia');

-- Libreta de solo agregar.
select lives_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm) values (%L, 'E1', 'PR-1', 'LT', 1598) $$, :'intento'),
  'se anota una lectura');
insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm, distancia_m)
values (:'intento', 'E1', 'P1', 'LA', 1611, 31);
select throws_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm, numero) values (%L, 'E1', 'X', 'LT', 1000, 99) $$, :'intento'),
  '42501', null, 'el número de línea no lo manda la aplicación');
select results_eq($$ select numero from app.filas_libreta order by numero $$, $$ values (1), (2) $$,
  'el número de línea lo pone el servidor');
select (select id from app.filas_libreta where numero = 1) as fila1 \gset
select (select id from app.filas_libreta where numero = 2) as fila2 \gset

select throws_ok(format($$ update app.filas_libreta set lectura_mm = 1600 where id = %L $$, :'fila1'), '42501', null,
  'lo registrado no se edita');
select throws_ok(format($$ delete from app.filas_libreta where id = %L $$, :'fila1'), '42501', null,
  'lo registrado no se borra');

-- Corregir en línea nueva: una sola vez por fila.
select lives_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm, distancia_m, corrige_a) values (%L, 'E1', 'P1', 'LA', 1161, 31, %L) $$, :'intento', :'fila2'),
  'se corrige en línea nueva');
select throws_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm, corrige_a) values (%L, 'E1', 'P1', 'LA', 1162, %L) $$, :'intento', :'fila2'),
  '23505', null, 'una fila anulada no se corrige otra vez');

-- Tachar: el valor anterior lo pone el servidor y cuesta el XP del curso (25, ajustado por el docente).
select throws_ok(format($$ insert into app.tachaduras (fila_id, campo, valor_nuevo) values (%L, 'lecturaMm', 1160) $$, :'fila2'),
  '23514', null, 'no se tacha una fila anulada');
select throws_ok(format($$ insert into app.tachaduras (fila_id, campo, valor_anterior, valor_nuevo) values (%L, 'lecturaMm', 7777, 1597) $$, :'fila1'),
  '42501', null, 'el valor anterior no lo manda la aplicación');
insert into app.tachaduras (fila_id, campo, valor_nuevo) values (:'fila1', 'lecturaMm', 1597);
select is((select valor_anterior from app.tachaduras where fila_id = :'fila1'), 1598::numeric, 'el valor tachado lo pone el servidor');
select results_eq($$ select tipo::text, xp, mision_id from app.movimientos_xp $$, $$ values ('penalizacion-tachadura', -25, '1.1') $$,
  'tachar cuesta el XP que fija el curso, en el momento');

-- Otro estudiante no ve ni toca nada de esto.
select pruebas.entrar(:'diego');
select is((select count(*)::int from app.intentos), 0, 'otro estudiante no ve el intento');
select is((select count(*)::int from app.filas_libreta), 0, 'otro estudiante no ve la libreta');
select is((select count(*)::int from app.movimientos_xp), 0, 'otro estudiante no ve el XP ajeno');
select throws_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm) values (%L, 'E1', 'X', 'LT', 1000) $$, :'intento'),
  '42501', null, 'otro estudiante no anota en una libreta ajena');

-- Su docente ve todo; la docente de otro curso, nada.
select pruebas.entrar(:'gil');
select is((select count(*)::int from app.filas_libreta), 3, 'su docente ve la libreta');
select pruebas.entrar(:'otra');
select is((select count(*)::int from app.avance) + (select count(*)::int from app.intentos) + (select count(*)::int from app.filas_libreta), 0,
  'la docente de otro curso no ve nada');

-- Entregada la misión (lo hará el servidor en la B4), el intento ya no cambia.
select pruebas.salir();
update app.avance set estado = 'en_evaluacion' where estudiante_id = :'camila' and mision_id = '1.1';
select pruebas.entrar(:'camila');
select throws_ok(format($$ insert into app.filas_libreta (intento_id, estacion, punto, tipo, lectura_mm) values (%L, 'E1', 'X', 'LT', 1000) $$, :'intento'),
  '42501', null, 'un intento entregado ya no admite filas');

select * from finish();
rollback;
