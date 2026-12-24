-- Entre estudiantes reales (B5): encuentros de la 2.3 y pedidos de ayuda.
begin;
\ir ayudantes.inc
select plan(45);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
select pruebas.crear_cuenta('Antonia Paz') as antonia \gset
select pruebas.crear_cuenta('Matías Rojas') as matias \gset
select pruebas.crear_cuenta('Sin Cuadrilla') as sola \gset
select pruebas.crear_cuenta('De Otro Curso') as ajena \gset
insert into app.cursos (nombre, periodo, creado_por, todas_abiertas) values ('Topografía A', '2027-1', :'gil', true);
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.cuadrillas (curso_id, nombre) values (:'curso', 'Uno'), (:'curso', 'Dos');
select id as uno from app.cuadrillas where curso_id = :'curso' and nombre = 'Uno' \gset
select id as dos from app.cuadrillas where curso_id = :'curso' and nombre = 'Dos' \gset
insert into app.inscripciones (curso_id, estudiante_id, cuadrilla_id) values
  (:'curso', :'camila', :'uno'), (:'curso', :'diego', :'uno'), (:'curso', :'antonia', :'dos'), (:'curso', :'matias', :'dos'), (:'curso', :'sola', null);

create function pruebas.fila(p_intento uuid, p_parte text, p_punto text, p_tipo text) returns void language sql as $$
  insert into app.filas_libreta (intento_id, parte, estacion, punto, tipo, lectura_mm) values (p_intento, p_parte, 'S1', p_punto, p_tipo::app.tipo_visada, 1500);
$$;
create function pruebas.aprobar(p_curso uuid, p_estudiante uuid, p_mision text) returns void language plpgsql as $$
declare v_intento app.intentos;
begin
  select * into v_intento from app.intentos where curso_id = p_curso and estudiante_id = p_estudiante and mision_id = p_mision order by numero desc limit 1;
  if not found then v_intento := app.crear_intento(p_curso, p_estudiante, p_mision); end if;
  update app.avance set estado = 'en_curso' where curso_id = p_curso and estudiante_id = p_estudiante and mision_id = p_mision;
  perform app.registrar_entrega(v_intento.id, p_estudiante, app.datos_entrega(v_intento.id, p_estudiante) ->> 'huella',
    '{"aprobada": true, "criterios": [], "desempeno": {"lecturasExactas": 0}}', false, '[{"tipo": "mision", "xp": 100, "ambito": "individual"}]');
end $$;
grant execute on all functions in schema pruebas to authenticated;

-- Encuentro: quién y cuándo --------------------------------------------------------------------
select pruebas.entrar(:'camila');
select throws_ok(format('select app.abrir_encuentro(%L)', :'curso'), '42501', 'mision_cerrada', 'primero hay que abrir la 2.3');
select id as ic from app.comenzar_mision(:'curso', '2.3') \gset
select lives_ok(format('select app.abrir_encuentro(%L)', :'curso'), 'Camila abre un encuentro');
select throws_ok(format('select app.abrir_encuentro(%L)', :'curso'), '23514', 'ya_comenzo', 'uno por intento');
select is(app.encuentros_abiertos(:'curso'), '[]'::jsonb, 'el propio no aparece en su lista');
select is(app.companero_encuentro(:'ic'), null, 'todavía no hay nadie');
select throws_ok('select * from app.encuentros', '42501', null, 'la tabla no se lee desde la aplicación');

select pruebas.entrar(:'diego');
select is(app.encuentros_abiertos(:'curso'), '[]'::jsonb, 'su cuadrilla no lo ve: es entre cuadrillas distintas');
select id as idi from app.comenzar_mision(:'curso', '2.3') \gset
select pruebas.salir();
select id as enc from app.encuentros \gset
select pruebas.entrar(:'diego');
select throws_ok(format('select app.unirse_encuentro(%L)', :'enc'), '23514', 'misma_cuadrilla', 'ni se suma aunque sepa cuál es');
select pruebas.entrar(:'ajena');
select throws_ok(format('select app.unirse_encuentro(%L)', :'enc'), '23514', 'encuentro_ocupado', 'alguien de otro curso tampoco');
select is(app.encuentros_abiertos(:'curso'), '[]'::jsonb, 'ni ve la lista');
select pruebas.entrar(:'sola');
select is((select count(*)::int from app.comenzar_mision(:'curso', '2.3')), 1, 'sin cuadrilla se abre la misión');
select throws_ok(format('select app.abrir_encuentro(%L)', :'curso'), '23514', 'sin_cuadrilla', 'pero no un encuentro');

-- Camila puede partir mientras espera.
select pruebas.entrar(:'camila');
select pruebas.fila(:'ic', 'a', 'C', 'LT');
select throws_ok(format('select app.cancelar_encuentro(%L)', :'curso'), '23514', 'ya_comenzo', 'con la libreta empezada no se cancela');

select pruebas.entrar(:'antonia');
select is(app.encuentros_abiertos(:'curso') #>> '{0,nombre}' || ' · ' || (app.encuentros_abiertos(:'curso') #>> '{0,cuadrilla}'), 'Camila Reyes · Uno', 'la otra cuadrilla ve quién espera');
select throws_ok(format('select app.unirse_encuentro(%L)', :'enc'), '42501', 'mision_cerrada', 'para sumarse hay que abrir la 2.3');
select id as ia from app.comenzar_mision(:'curso', '2.3') \gset
select lives_ok(format('select app.unirse_encuentro(%L)', :'enc'), 'Antonia se suma');
select pruebas.salir();
select is((select semilla from app.intentos where id = :'ia'), (select semilla from app.intentos where id = :'ic'), 'los dos nivelan la misma línea');
select is(app.encuentro_json(:'ic') ->> 'tramo' || (app.encuentro_json(:'ia') ->> 'tramo'), 'AB', 'cada uno su tramo');
select pruebas.entrar(:'matias');
select is((select count(*)::int from app.comenzar_mision(:'curso', '2.3')), 1, 'Matías abre la 2.3');
select throws_ok(format('select app.unirse_encuentro(%L)', :'enc'), '23514', 'encuentro_ocupado', 'pero ese encuentro ya está completo');

-- Lo que se ve de la otra cuadrilla --------------------------------------------------------------
select throws_ok(format('select app.companero_encuentro(%L)', :'ic'), '42501', 'intento_ajeno', 'un tercero no mira un encuentro ajeno');
select pruebas.entrar(:'antonia');
select pruebas.fila(:'ia', 'b', 'R', 'LT');
select is(app.companero_encuentro(:'ia') -> 'vigentes', '1'::jsonb, 'antes de M se sabe cuántas lecturas lleva la otra');
select is(app.companero_encuentro(:'ia') ->> 'filas', null, 'pero no cuáles');
select throws_ok(format($$ select pruebas.fila(%L, 'a', 'M', 'LA') $$, :'ic'), '42501', null, 'nadie escribe en la libreta de la otra');
select is((select count(*)::int from app.filas_libreta where intento_id = :'ic'), 0, 'ni la lee por la tabla');
select pruebas.fila(:'ia', 'b', ' m ', 'LA');
select is(jsonb_array_length(app.companero_encuentro(:'ia') -> 'filas'), 1, 'con M anotada se confrontan las libretas');
select pruebas.entrar(:'camila');
update app.intentos set estado = '{"formularios": {"A": {"cotaComun": "101,000"}, "B": {"cotaComun": "trampa"}}}' where id = :'ic';
select pruebas.entrar(:'antonia');
select is(app.companero_encuentro(:'ia') -> 'formulario', '{"cotaComun": "101,000"}'::jsonb, 'y el diagnóstico del tramo de la otra');
select pruebas.salir();
select is(app.datos_entrega(:'ia', :'antonia') -> 'companero' -> 'filas', app.companero_de(:'ia') -> 'filas', 'la entrega se evalúa con la libreta de las dos');
select pruebas.entrar(:'camila');
select is((select numero from app.nuevo_intento(:'curso', '2.3')), 2, 'Camila empieza otro intento');
select pruebas.entrar(:'antonia');
select is(app.companero_encuentro(:'ia') -> 'abandono', 'true'::jsonb, 'Antonia se entera de que quedó sola');

-- Pedir y dar ayuda ------------------------------------------------------------------------------
select pruebas.salir();
select pruebas.aprobar(:'curso', :'antonia', '1.1');
select pruebas.aprobar(:'curso', :'camila', '1.1');
select pruebas.entrar(:'diego');
select throws_ok(format($$ insert into app.pedidos_ayuda (curso_id, mision_id, mensaje) values (%L, '1.1', 'No me calza la cota.') $$, :'curso'), '42501', null, 'no se pide ayuda en una misión sin abrir');
select throws_ok(format($$ insert into app.pedidos_ayuda (curso_id, mision_id, mensaje) values (%L, '2.3', 'No me calza la cota.') $$, :'curso'), '42501', null, 'ni en una grupal');
select is((select count(*)::int from app.comenzar_mision(:'curso', '1.1')), 1, 'Diego abre la 1.1');
select pruebas.entrar(:'antonia');
select throws_ok(format($$ insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (%L, %L, '1.1', repeat('x', 40)) $$, :'curso', :'diego'), '42501', null, 'no se ayuda a quien no lo pidió');
select pruebas.entrar(:'diego');
select lives_ok(format($$ insert into app.pedidos_ayuda (curso_id, mision_id, mensaje) values (%L, '1.1', 'No me calza la cota.') $$, :'curso'), 'Diego pide ayuda');
select pruebas.entrar(:'antonia');
select is((select e -> 'pedido' ->> 'mensaje' from jsonb_array_elements(app.avance_curso(:'curso') -> 'estudiantes') e where e ->> 'nombre' = 'Diego Soto'), 'No me calza la cota.', 'el curso ve el pedido');
select is((select count(*)::int from app.pedidos_ayuda), 0, 'por el resumen, no por la tabla');
insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (:'curso', :'diego', '1.1', 'Revisa la burbuja antes de leer la mira.');
select pruebas.entrar(:'camila');
insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (:'curso', :'diego', '1.1', 'Nivela de nuevo y repite la lectura atrás.');
select pruebas.entrar(:'diego');
select is((select count(*)::int from app.ayudas), 2, 'Diego lee las dos ayudas');
update app.ayudas set aceptada_en = now();
select pruebas.salir();
select pruebas.aprobar(:'curso', :'diego', '1.1');
select results_eq(format($$ select estudiante_id, ambito::text, xp from app.movimientos_xp where curso_id = %L and tipo = 'bonus-ayuda' $$, :'curso'),
  format($$ values (%L::uuid, 'cuadrilla'::text, 50) $$, :'antonia'), 'al aprobar, el bonus es solo para quien ayudó desde otra cuadrilla');
select is((select count(*)::int from app.pedidos_ayuda), 0, 'el pedido se cierra solo');
select pruebas.entrar(:'gil');
select is((select string_agg(e ->> 'ayudados', '' order by e ->> 'nombre') from jsonb_array_elements(app.avance_curso(:'curso') -> 'estudiantes') e), '11000', 'cuentan las dos como compañeros ayudados');
select is(app.avance_curso(:'curso') -> 'bonus_ayudas' -> 0 ->> 'cuadrilla_id', :'dos', 'y el bonus suma a la cuadrilla de Antonia');

-- Una ayuda sin aceptar a tiempo no vale.
select pruebas.salir();
select pruebas.aprobar(:'curso', :'antonia', '1.2');
select pruebas.entrar(:'diego');
select is((select count(*)::int from app.comenzar_mision(:'curso', '1.2')), 1, 'Diego sigue con la 1.2');
insert into app.pedidos_ayuda (curso_id, mision_id, mensaje) values (:'curso', '1.2', 'No sé compensar el circuito.');
select pruebas.entrar(:'antonia');
insert into app.ayudas (curso_id, companero_id, mision_id, mensaje) values (:'curso', :'diego', '1.2', 'Reparte el error según la distancia acumulada.');
select pruebas.salir();
select pruebas.aprobar(:'curso', :'diego', '1.2');
select pruebas.entrar(:'diego');
select throws_ok($$ update app.ayudas set aceptada_en = now() where mision_id = '1.2' $$, '23514', null, 'después de aprobar ya no se acepta');
select pruebas.salir();
select is((select count(*)::int from app.movimientos_xp where curso_id = :'curso' and tipo = 'bonus-ayuda'), 1, 'y no da bonus');

select * from finish();
rollback;
