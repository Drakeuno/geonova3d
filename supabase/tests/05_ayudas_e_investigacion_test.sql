-- Ayudas entre compañeros y analítica de investigación seudonimizada.
begin;
\ir ayudantes.inc
select plan(12);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
select pruebas.crear_cuenta('Antonia Paz') as antonia \gset

insert into app.cursos (nombre, periodo, creado_por) values ('Topografía A', '2027-1', :'gil');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.cursos (nombre, periodo, creado_por) values ('Topografía B', '2027-1', :'otra');
insert into app.inscripciones (curso_id, estudiante_id) values (:'curso', :'camila'), (:'curso', :'diego'), (:'curso', :'antonia');

-- Camila aprobó la 1.1 (lo hará el servidor al evaluar, en la B4); Diego no.
update app.avance set estado = 'aprobada', aprobada_en = now() where estudiante_id = :'camila' and mision_id = '1.1';
-- Los pedidos se prueban en 09_entre_estudiantes_test.sql.
insert into app.pedidos_ayuda (curso_id, estudiante_id, mision_id, mensaje) values (:'curso', :'diego', '1.1', 'No me calza la cota de P1.');

-- Ayudas -------------------------------------------------------------------------------------
select pruebas.entrar(:'diego');
select throws_ok(format($$ insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (%L, %L, '1.1', repeat('x', 40)) $$, :'curso', :'antonia'),
  '42501', null, 'no se ayuda en una misión que uno no aprobó');

select pruebas.entrar(:'camila');
select throws_ok(format($$ insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (%L, %L, '1.1', 'corto') $$, :'curso', :'diego'),
  '23514', null, 'el mensaje de ayuda tiene al menos 30 caracteres');
select lives_ok(format($$ insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (%L, %L, '1.1', 'Revisa la burbuja antes de leer: la cruz se corre si no está calada.') $$, :'curso', :'diego'),
  'se ayuda en lo que uno ya aprobó');
select throws_ok(format($$ insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (%L, %L, '1.1', repeat('y', 40)) $$, :'curso', :'diego'),
  '23505', null, 'una sola ayuda por compañero y misión');
select (select id from app.ayudas) as ayuda \gset

update app.ayudas set aceptada_en = now() where id = :'ayuda';
select pruebas.entrar(:'antonia');
select is((select count(*)::int from app.ayudas), 0, 'una ayuda ajena no se ve');
update app.ayudas set aceptada_en = now() where id = :'ayuda';
select pruebas.salir();
select is((select aceptada_en from app.ayudas where id = :'ayuda'), null, 'solo la acepta quien la recibe');

select pruebas.entrar(:'diego');
select lives_ok(format($$ update app.ayudas set aceptada_en = '2000-01-01' where id = %L $$, :'ayuda'), 'quien la recibe la acepta');
select cmp_ok((select aceptada_en from app.ayudas where id = :'ayuda'), '>', '2026-01-01'::timestamptz, 'con la hora del servidor');
select throws_ok(format($$ update app.ayudas set aceptada_en = now() where id = %L $$, :'ayuda'), '23514', null, 'se acepta una sola vez');

-- La comisión se prueba en 08_docente_test.sql.
select pruebas.salir();

-- Investigación ------------------------------------------------------------------------------
select pruebas.entrar(:'camila');
select is(app.registrar_evento(:'curso', 'mision.abierta', '{"mision": "1.1"}'), true, 'se registra un evento de investigación');
insert into app.consentimientos (finalidad, otorgado, version_aviso) values ('investigacion', false, app.version_aviso());
select is(app.registrar_evento(:'curso', 'mision.abierta', '{"mision": "1.2"}'), false, 'quien se opone deja de registrar eventos');
select pruebas.salir();
select results_eq($$ select seudonimo, tipo, datos ->> 'mision' from research.eventos $$,
  format($$ select seudonimo, 'mision.abierta'::text, '1.1'::text from keys.seudonimos where usuario_id = %L $$, :'camila'),
  'el evento queda con el seudónimo, no con la persona, y solo antes de oponerse');

select * from finish();
rollback;
