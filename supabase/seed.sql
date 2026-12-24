-- Datos de demostración del entorno local (`supabase db reset` los carga). Todo es ficticio: los
-- mismos perfiles de la demo publicada. Las cuentas entran con correo y la clave de abajo, que solo
-- sirve en este equipo. Nunca se cargan en un servidor con datos reales.

create function pg_temp.cuenta_demo(p_id uuid, p_correo text, p_nombre text)
returns void
language sql
as $$
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_correo,
    extensions.crypt('demo-local-2027', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, 'email',
          jsonb_build_object('sub', p_id::text, 'email', p_correo, 'email_verified', true), now(), now(), now());
$$;

select pg_temp.cuenta_demo('d0000000-0000-4000-8000-000000000001', 'docente@demo.test', 'Claudio Gil');
select pg_temp.cuenta_demo('e0000000-0000-4000-8000-000000000001', 'camila@demo.test', 'Camila Reyes');
select pg_temp.cuenta_demo('e0000000-0000-4000-8000-000000000002', 'diego@demo.test', 'Diego Soto');
select pg_temp.cuenta_demo('e0000000-0000-4000-8000-000000000003', 'antonia@demo.test', 'Antonia Paz');
select pg_temp.cuenta_demo('e0000000-0000-4000-8000-000000000004', 'matias@demo.test', 'Matías Rojas');
select pg_temp.cuenta_demo('e0000000-0000-4000-8000-000000000005', 'constanza@demo.test', 'Constanza Vera');

update app.perfiles set rol = 'docente' where id = 'd0000000-0000-4000-8000-000000000001';
-- También lleva la protección de datos, para probar esa página.
select app.hacer_contacto_de_datos('docente@demo.test');

insert into app.cursos (id, nombre, periodo, creado_por)
values ('c0000000-0000-4000-8000-000000000001', 'Topografía · demo local', '2027-1', 'd0000000-0000-4000-8000-000000000001');

insert into app.cuadrillas (id, curso_id, nombre) values
  ('c1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Cuadrilla 1'),
  ('c1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Cuadrilla 2');

insert into app.inscripciones (curso_id, estudiante_id, cuadrilla_id) values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000005', 'c1000000-0000-4000-8000-000000000002');
