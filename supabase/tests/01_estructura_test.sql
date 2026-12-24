-- Estructura y permisos generales: los tres esquemas, RLS en cada tabla, nada para quien no
-- inició sesión y nada de `research` ni `keys` para la aplicación.
begin;
select plan(11);

select has_schema('app');
select has_schema('research');
select has_schema('keys');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('app', 'research', 'keys') and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'toda tabla de app, research y keys tiene RLS'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema in ('app', 'research', 'keys') and grantee in ('anon', 'PUBLIC')),
  0,
  'anon y PUBLIC no tienen permisos sobre ninguna tabla'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema in ('research', 'keys') and grantee = 'authenticated'),
  0,
  'una sesión de la aplicación no tiene permisos en research ni keys'
);

select ok(not has_schema_privilege('authenticated', 'research', 'usage'), 'authenticated no entra al esquema research');
select ok(not has_schema_privilege('authenticated', 'keys', 'usage'), 'authenticated no entra al esquema keys');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'research', 'keys') and has_function_privilege('anon', p.oid, 'execute')),
  0,
  'anon no ejecuta ninguna función de los tres esquemas'
);

-- Lista cerrada: una función nueva no queda al alcance de la aplicación sin pasar por aquí.
select results_eq(
  $$ select p.proname::text collate "default" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('app', 'research', 'keys') and has_function_privilege('authenticated', p.oid, 'execute')
     order by 1 $$,
  $$ values ('abrir_encuentro'), ('abrir_inscripcion'), ('anotar_evidencia'), ('anotar_exportacion'), ('avance_curso'), ('cancelar_encuentro'), ('cerrar_inscripcion'), ('comenzar_mision'),
            ('companero_encuentro'), ('comparte_curso_con'), ('encuentros_abiertos'), ('es_contacto_de_datos'), ('es_docente'), ('es_docente_de'), ('es_docente_del_estudiante'), ('es_estudiante_de'),
            ('exportar_investigacion'), ('inscribirse'), ('mi_viaje'), ('mis_datos'), ('misiones'), ('nuevo_intento'), ('panel_curso'), ('panel_datos'),
            ('participa_en'), ('prorrogar_solicitud'), ('puede_ayudar'), ('puede_cargar_evidencia'), ('puede_dar_veredicto'), ('puede_editar_intento'), ('puede_pedir_ayuda'), ('puede_ver_evidencia'),
            ('puede_ver_intento'), ('registrar_evento'), ('registrar_veredicto'), ('responder_solicitud'), ('terreno_mision'), ('unirse_encuentro'), ('version_aviso') $$,
  'una sesión solo llama las funciones previstas'
);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.prosecdef
     and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  0,
  'toda función SECURITY DEFINER fija su search_path'
);

select * from finish();
rollback;
