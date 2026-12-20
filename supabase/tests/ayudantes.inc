-- Ayudantes de las pruebas de la base de datos. Cada archivo de prueba lo incluye dentro de su
-- transacción (\ir ayudantes.inc) y todo se deshace al final con ROLLBACK. La extensión .inc evita
-- que `supabase test db` lo corra como una prueba más.

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;

-- Crea una cuenta como lo haría el registro: el disparador le da perfil de estudiante y seudónimo.
create function pruebas.crear_cuenta(p_nombre text, p_rol app.rol default 'estudiante')
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          v_id || '@prueba.invalid', jsonb_build_object('nombre', p_nombre), now(), now());
  if p_rol <> 'estudiante' then
    update app.perfiles set rol = p_rol where id = v_id;
  end if;
  return v_id;
end;
$$;

-- Actúa como esa cuenta, con sesión iniciada (rol authenticated y su id en el JWT).
create function pruebas.entrar(p_usuario uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

-- Sin sesión.
create function pruebas.anonimo()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
end;
$$;

-- Vuelve al administrador de la base (para preparar datos entre pasos).
create function pruebas.salir()
returns void
language plpgsql
as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end;
$$;

grant execute on all functions in schema pruebas to authenticated, anon;
