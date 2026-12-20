-- Perfiles y seudónimos: toda cuenta nace estudiante, nadie se cambia el rol, el seudónimo es al
-- azar y la aplicación no lo ve.
begin;
\ir ayudantes.inc
select plan(12);

select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset

-- Alguien escribe "rol: docente" en los metadatos del registro: se ignora.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'astuto@prueba.invalid', '{"nombre": "Astuto", "rol": "docente"}', now(), now());

select is((select rol::text from app.perfiles where id = :'camila'), 'estudiante', 'una cuenta nueva nace estudiante');
select is((select rol::text from app.perfiles where id = '00000000-0000-0000-0000-0000000000aa'), 'estudiante',
  'un "rol" en los metadatos del registro no la hace docente');
select is((select nombre from app.perfiles where id = :'camila'), 'Camila Reyes', 'el nombre viene del registro');

select isnt((select seudonimo from keys.seudonimos where usuario_id = :'camila'), :'camila'::uuid, 'el seudónimo no es el id');
select isnt((select seudonimo from keys.seudonimos where usuario_id = :'camila'),
            (select seudonimo from keys.seudonimos where usuario_id = :'diego'), 'cada cuenta tiene su seudónimo');

select pruebas.entrar(:'camila');

select results_eq($$ select nombre from app.perfiles $$, $$ values ('Camila Reyes') $$,
  'sin curso en común, solo se ve el propio perfil');

select lives_ok($$ update app.perfiles set nombre = 'Camila R.' where id = auth.uid() $$, 'cada cual corrige su nombre');

select throws_ok($$ update app.perfiles set rol = 'docente' where id = auth.uid() $$, '42501', null,
  'nadie se cambia el rol');

update app.perfiles set nombre = 'Diego Malicioso' where id = :'diego';
select pruebas.salir();
select is((select nombre from app.perfiles where id = :'diego'), 'Diego Soto', 'no se cambia el nombre de otro');
select pruebas.entrar(:'camila');

select throws_ok($$ select * from keys.seudonimos $$, '42501', null, 'la aplicación no ve los seudónimos');
select throws_ok($$ select * from research.eventos $$, '42501', null, 'la aplicación no ve la analítica');

select pruebas.anonimo();
select throws_ok($$ select * from app.perfiles $$, '42501', null, 'sin sesión no se ve ningún perfil');

select * from finish();
rollback;
