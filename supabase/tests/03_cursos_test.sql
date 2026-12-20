-- Cursos: solo un docente crea cursos; cada docente ve los suyos; el estudiante ve su curso y a sus
-- compañeros, no los de otro curso, y no se inscribe ni se cambia de cuadrilla.
begin;
\ir ayudantes.inc
select plan(17);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
select pruebas.crear_cuenta('Ana Ajena') as ana \gset

-- Un estudiante no crea cursos.
select pruebas.entrar(:'camila');
select throws_ok($$ insert into app.cursos (nombre, periodo) values ('Mi curso', '2027-1') $$, '42501', null,
  'un estudiante no crea cursos');

-- El docente crea su curso y queda como su docente.
select pruebas.entrar(:'gil');
select lives_ok($$ insert into app.cursos (nombre, periodo) values ('Topografía A', '2027-1') $$, 'un docente crea su curso');
select pruebas.salir();
select id as curso_a from app.cursos where nombre = 'Topografía A' \gset
select ok(exists (select 1 from app.curso_docentes where curso_id = :'curso_a' and docente_id = :'gil'),
  'quien crea el curso queda como su docente');

select pruebas.entrar(:'gil');
select throws_ok($$ insert into app.cursos (nombre, periodo, creado_por) values ('A nombre de otra', '2027-1', '$$ || :'otra' || $$') $$,
  '42501', null, 'no se crea un curso a nombre de otro docente');
insert into app.cuadrillas (curso_id, nombre) values (:'curso_a', 'Cuadrilla 1'), (:'curso_a', 'Cuadrilla 2');
select pruebas.salir();
select id as c1 from app.cuadrillas where curso_id = :'curso_a' and nombre = 'Cuadrilla 1' \gset
select id as c2 from app.cuadrillas where curso_id = :'curso_a' and nombre = 'Cuadrilla 2' \gset

select pruebas.entrar(:'gil');
select lives_ok(format($$ insert into app.inscripciones (curso_id, estudiante_id, cuadrilla_id) values (%L, %L, %L), (%L, %L, %L) $$,
  :'curso_a', :'camila', :'c1', :'curso_a', :'diego', :'c2'), 'el docente inscribe a sus estudiantes');
select throws_ok(format($$ insert into app.inscripciones (curso_id, estudiante_id) values (%L, %L) $$, :'curso_a', :'otra'),
  '23514', null, 'solo se inscriben estudiantes');

-- La otra docente tiene su propio curso, con Ana.
select pruebas.entrar(:'otra');
insert into app.cursos (nombre, periodo) values ('Topografía B', '2027-1');
select pruebas.salir();
select id as curso_b from app.cursos where nombre = 'Topografía B' \gset
select pruebas.entrar(:'otra');
insert into app.inscripciones (curso_id, estudiante_id) values (:'curso_b', :'ana');

select results_eq($$ select nombre from app.cursos $$, $$ values ('Topografía B') $$, 'un docente ve solo sus cursos');
select is((select count(*)::int from app.inscripciones where curso_id = :'curso_a'), 0, 'un docente no ve inscritos de otro curso');
select throws_ok(format($$ insert into app.inscripciones (curso_id, estudiante_id) values (%L, %L) $$, :'curso_a', :'ana'),
  '42501', null, 'un docente no inscribe en un curso ajeno');
update app.cursos set nombre = 'Robado' where id = :'curso_a';

-- El estudiante ve su curso, su cuadrilla y a sus compañeros; nada del otro curso.
select pruebas.entrar(:'camila');
select results_eq($$ select nombre from app.cursos $$, $$ values ('Topografía A') $$, 'el estudiante ve su curso');
select results_eq($$ select nombre from app.perfiles order by nombre $$,
  $$ values ('Camila Reyes'), ('Claudio Gil'), ('Diego Soto') $$,
  'el estudiante ve a su docente y a sus compañeros, no a los de otro curso');
select is((select count(*)::int from app.cuadrillas), 2, 'el estudiante ve las cuadrillas de su curso');
select throws_ok(format($$ insert into app.inscripciones (curso_id, estudiante_id) values (%L, %L) $$, :'curso_b', :'camila'),
  '42501', null, 'el estudiante no se inscribe solo');

update app.inscripciones set cuadrilla_id = :'c2' where estudiante_id = :'camila';
update app.cursos set todas_abiertas = true where id = :'curso_a';
select pruebas.salir();
select is((select cuadrilla_id from app.inscripciones where estudiante_id = :'camila'), :'c1'::uuid,
  'el estudiante no se cambia de cuadrilla');
select is((select todas_abiertas from app.cursos where id = :'curso_a'), false, 'el estudiante no abre todas las misiones');
select is((select nombre from app.cursos where id = :'curso_a'), 'Topografía A', 'un docente no cambia un curso ajeno');

-- Borrar una cuadrilla deja a sus integrantes sin cuadrilla, en el mismo curso.
delete from app.cuadrillas where id = :'c2';
select results_eq(format($$ select curso_id, cuadrilla_id from app.inscripciones where estudiante_id = %L $$, :'diego'),
  format($$ values (%L::uuid, null::uuid) $$, :'curso_a'),
  'al borrar la cuadrilla, el estudiante sigue inscrito sin cuadrilla');

select * from finish();
rollback;
