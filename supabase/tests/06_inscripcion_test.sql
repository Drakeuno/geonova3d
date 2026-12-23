-- Inscripción con código (B2): lo abre y lo ve solo el docente del curso; el estudiante se inscribe
-- a sí mismo, sin cuadrilla. El rol docente lo da solo el administrador.
begin;
\ir ayudantes.inc
select plan(20);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset

select pruebas.entrar(:'gil');
insert into app.cursos (nombre, periodo) values ('Topografía A', '2027-1');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
select app.abrir_inscripcion(:'curso') as codigo \gset
select matches(:'codigo'::text, '^[A-HJ-NP-Z2-9]{8}$', 'el código tiene 8 símbolos que no se confunden');
select is((select codigo from app.codigos_inscripcion), :'codigo'::text, 'el docente ve el código de su curso');
select throws_ok(format($$ insert into app.codigos_inscripcion values (%L, 'AAAAAAAA') $$, :'curso'), '42501', null,
  'nadie escribe un código a mano');
select throws_ok(format($$ select app.inscribirse(%L) $$, :'codigo'), '42501', null, 'un docente no se inscribe como estudiante');

select pruebas.entrar(:'otra');
select is((select count(*)::int from app.codigos_inscripcion), 0, 'otro docente no ve el código');
select throws_ok(format($$ select app.abrir_inscripcion(%L) $$, :'curso'), '42501', null, 'otro docente no abre la inscripción');
select throws_ok(format($$ select app.cerrar_inscripcion(%L) $$, :'curso'), '42501', null, 'otro docente no la cierra');

select pruebas.entrar(:'camila');
select throws_ok(format($$ select app.abrir_inscripcion(%L) $$, :'curso'), '42501', null, 'un estudiante no abre la inscripción');
select throws_ok($$ select app.inscribirse('ZZZZ-ZZZZ') $$, 'P0001', 'codigo_invalido', 'un código que no existe se rechaza');
select throws_ok($$ select app.inscribirse(null) $$, 'P0001', 'codigo_invalido', 'un código vacío se rechaza');
select is(app.inscribirse(lower(left(:'codigo', 4)) || ' - ' || right(:'codigo', 4)), :'curso'::uuid,
  'se acepta en minúsculas y con guion');
select lives_ok(format($$ select app.inscribirse(%L) $$, :'codigo'), 'repetir el código no falla');
select results_eq($$ select estudiante_id, cuadrilla_id from app.inscripciones $$,
  format($$ values (%L::uuid, null::uuid) $$, :'camila'), 'queda inscrita una vez, sin cuadrilla');
select is((select count(*)::int from app.codigos_inscripcion), 0, 'el estudiante inscrito no ve el código');
select throws_ok($$ select app.hacer_docente('x@prueba.invalid') $$, '42501', null, 'una sesión no da el rol docente');

-- Un código nuevo anula el anterior; cerrada, no sirve ninguno.
select pruebas.entrar(:'gil');
select app.abrir_inscripcion(:'curso') as nuevo \gset
select pruebas.entrar(:'diego');
select throws_ok(format($$ select app.inscribirse(%L) $$, :'codigo'), 'P0001', 'codigo_invalido', 'el código anterior deja de servir');
select pruebas.entrar(:'gil');
select app.cerrar_inscripcion(:'curso');
select pruebas.entrar(:'diego');
select throws_ok(format($$ select app.inscribirse(%L) $$, :'nuevo'), 'P0001', 'codigo_invalido', 'con la inscripción cerrada no entra nadie');

-- El administrador da el rol docente por correo.
select pruebas.salir();
select app.hacer_docente(upper(:'diego' || '@prueba.invalid'));
select is((select rol::text from app.perfiles where id = :'diego'), 'docente', 'el administrador da el rol docente');
select throws_ok(format($$ select app.hacer_docente(%L) $$, :'camila' || '@prueba.invalid'), 'P0001', null,
  'no a quien ya está inscrito como estudiante');
select throws_ok($$ select app.hacer_docente('nadie@prueba.invalid') $$, 'P0001', null, 'no a una cuenta que no existe');

select * from finish();
rollback;
