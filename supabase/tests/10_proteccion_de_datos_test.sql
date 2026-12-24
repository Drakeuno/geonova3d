-- Fase B6: aviso, participación, Mis datos, solicitudes, bitácora y exportación sin nombres.
begin;
\ir ayudantes.inc
select plan(47);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
select pruebas.crear_cuenta('Antonia Paz') as antonia \gset
select pruebas.crear_cuenta('Matías Rojas') as matias \gset
select pruebas.crear_cuenta('Constanza Vera') as constanza \gset

insert into app.cursos (nombre, periodo, creado_por) values ('Topografía A', '2027-1', :'gil');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.inscripciones (curso_id, estudiante_id) values (:'curso', :'camila'), (:'curso', :'diego'), (:'curso', :'antonia'), (:'curso', :'matias'), (:'curso', :'constanza');

-- Aviso y decisiones ---------------------------------------------------------------------------
select pruebas.entrar(:'camila');
select throws_ok($$ insert into app.avisos_leidos (version) values ('otra') $$, '42501', null, 'solo se da por leído el aviso vigente');
select lives_ok($$ insert into app.avisos_leidos (version) values (app.version_aviso()) $$, 'queda constancia de la lectura');
select throws_ok($$ insert into app.consentimientos (finalidad, otorgado, version_aviso) values ('difusion', true, 'otra') $$, '23514', 'aviso_desactualizado', 'no se decide sobre otro texto');
select is((app.mis_datos() ->> 'participa_en_investigacion')::boolean, true, 'por defecto participa en la investigación');
select is((app.mis_datos() ->> 'autoriza_difusion')::boolean, false, 'por defecto no autoriza la difusión');
insert into app.consentimientos (finalidad, otorgado, version_aviso) values ('difusion', true, app.version_aviso());
select is((app.mis_datos() ->> 'autoriza_difusion')::boolean, true, 'la autoriza');
insert into app.consentimientos (finalidad, otorgado, version_aviso) values ('difusion', false, app.version_aviso());
select is((app.mis_datos() ->> 'autoriza_difusion')::boolean, false, 'y la retira, con efecto inmediato');
select pruebas.entrar(:'diego');
select is((select count(*)::int from app.avisos_leidos), 0, 'nadie ve la constancia de otro');
select is((select count(*)::int from app.consentimientos), 0, 'ni sus decisiones');
select pruebas.entrar(:'gil');
select is((select count(*)::int from app.consentimientos), 0, 'el docente tampoco');

-- Mis datos ------------------------------------------------------------------------------------
select pruebas.entrar(:'camila');
select (app.comenzar_mision(:'curso', '1.1')).id as intento \gset
insert into app.filas_libreta (id, intento_id, estacion, punto, tipo, lectura_mm) values (gen_random_uuid(), :'intento', 'E1', 'PR-1', 'LT', 1500);
select is(app.mis_datos() #>> '{cuenta,nombre}', 'Camila Reyes', 've su cuenta');
select is(app.mis_datos() #>> '{intentos,0,libreta,0,lectura_mm}', '1500', 'y su libreta');
select ok(not (app.mis_datos()::text like '%Diego%' or app.mis_datos()::text like '%Antonia%'), 'sin nombres de compañeros');
select is(app.mis_datos() #>> '{intentos,0,semilla}', null, 'sin la semilla, que revela las lecturas');
select pruebas.entrar(:'diego');
select is(jsonb_array_length(app.mis_datos() -> 'intentos'), 0, 'nadie recibe los intentos de otro');

-- Bitácora -------------------------------------------------------------------------------------
select pruebas.entrar(:'gil');
select lives_ok(format('select app.panel_curso(%L)', :'curso'), 'el docente abre el panel');
select app.panel_curso(:'curso') is not null as otra_vez \gset
select throws_ok(format('select app.datos_panel(%L)', :'curso'), '42501', null, 'no hay forma de abrirlo sin que quede anotado');
select throws_ok(format('select app.anotar_exportacion(%L, %L)', :'curso', 'corto'), '23514', 'falta_justificacion', 'sacar nombres exige decir para qué');
select lives_ok(format('select app.anotar_exportacion(%L, %L)', :'curso', 'Acta de notas de la unidad 2'), 'con motivo, se anota');
select throws_ok($$ select * from app.bitacora $$, '42501', null, 'la bitácora no se lee directo');
select throws_ok($$ select app.anotar_bitacora('panel', null, 0) $$, '42501', null, 'ni se escribe a mano');
select pruebas.entrar(:'otra');
select throws_ok(format('select app.panel_curso(%L)', :'curso'), '42501', null, 'otra docente no abre el panel');
select throws_ok(format('select app.anotar_exportacion(%L, %L)', :'curso', 'Quiero ver las notas'), '42501', null, 'ni exporta el curso');
select pruebas.salir();
select results_eq($$ select accion::text, personas from app.bitacora order by id $$, $$ values ('panel', 5), ('exportacion-curso', 5) $$, 'el panel se anota una vez al día; la exportación, siempre');
select pruebas.entrar(:'camila');
select is(app.mis_datos() #>> '{accesos,0,quien}', 'Claudio Gil', 'el estudiante ve quién consultó los datos de su curso');
select is(app.mis_datos() #>> '{accesos,0,motivo}', 'Acta de notas de la unidad 2', 'y para qué');

-- Solicitudes ----------------------------------------------------------------------------------
select lives_ok($$ insert into app.solicitudes (derecho, detalle) values ('rectificacion', 'Mi apellido está mal escrito.') $$, 'se pide una rectificación');
select throws_ok($$ insert into app.solicitudes (derecho, detalle) values ('rectificacion', 'Insisto con mi apellido.') $$, '23505', null, 'una abierta por derecho');
select throws_ok($$ insert into app.solicitudes (derecho, detalle, vence_en) values ('otro', 'Con el plazo cambiado.', now()) $$, '42501', null, 'el plazo no lo pone quien pide');
select is((select (vence_en - ingresada_en) = interval '30 days' from app.solicitudes), true, 'vence en 30 días corridos');
select id as solicitud from app.solicitudes \gset
select pruebas.entrar(:'gil');
select throws_ok($$ select app.panel_datos() $$, '42501', null, 'un docente que no es contacto no ve las solicitudes');
select throws_ok(format($$ select app.responder_solicitud(%L, 'acogida', 'Corregido, gracias.') $$, :'solicitud'), '42501', null, 'ni las responde');
select throws_ok($$ select app.hacer_contacto_de_datos('x') $$, '42501', null, 'nadie se nombra contacto desde la aplicación');
select pruebas.salir();
select throws_ok(format('select app.hacer_contacto_de_datos(%L)', :'camila' || '@prueba.invalid'), 'P0001', null, 'un estudiante no es contacto de datos');
select is(app.hacer_contacto_de_datos(:'gil' || '@prueba.invalid'), :'gil'::uuid, 'el administrador lo nombra');
select pruebas.entrar(:'gil');
select is(app.panel_datos() #>> '{solicitudes,0,nombre}', 'Camila Reyes', 'el contacto ve quién pide');
select lives_ok(format($$ select app.prorrogar_solicitud(%L, 'Falta confirmar con Registro Académico.') $$, :'solicitud'), 'puede prorrogar una vez');
select throws_ok(format($$ select app.prorrogar_solicitud(%L, 'Otra prórroga más, por favor.') $$, :'solicitud'), '23514', 'sin_prorroga', 'no dos');
select app.responder_solicitud(:'solicitud', 'acogida', 'Tu apellido quedó corregido.');
select throws_ok(format($$ select app.responder_solicitud(%L, 'denegada', 'Lo pensé mejor y no.') $$, :'solicitud'), '23514', 'ya_respondida', 'la respuesta no se cambia');
select pruebas.entrar(:'camila');
select is(app.mis_datos() #>> '{solicitudes,0,respuesta}', 'Tu apellido quedó corregido.', 'quien pidió lee la respuesta');

-- Exportación de investigación -----------------------------------------------------------------
select throws_ok(format('select app.exportar_investigacion(%L, %L)', :'curso', 'Análisis de impacto'), '42501', null, 'un estudiante no exporta');
select pruebas.entrar(:'gil');
select app.exportar_investigacion(:'curso', 'Análisis de impacto 2027') as datos \gset
select ok(not exists (select 1 from unnest(array['Camila', 'Diego', :'camila', 'Topografía A']) x where :'datos' like '%' || x || '%'), 'no salen nombres, ids ni el curso');
select is((select count(distinct x ->> 'seudonimo')::int from jsonb_array_elements(:'datos'::jsonb) x), 5, 'una persona, un seudónimo');
select pruebas.entrar(:'diego');
insert into app.consentimientos (finalidad, otorgado, version_aviso) values ('investigacion', false, app.version_aviso());
select pruebas.entrar(:'gil');
select throws_ok(format('select app.exportar_investigacion(%L, %L)', :'curso', 'Análisis de impacto 2027'), '23514', 'pocas_personas', 'quien se opone deja de salir; con menos de 5, no se exporta');
select pruebas.salir();
select is((select count(distinct seudonimo)::int from app.datos_investigacion(:'curso')), 4, 'quedan los otros cuatro');

-- Supresión ------------------------------------------------------------------------------------
select is((select count(*)::int from app.suprimir_cuenta(:'camila' || '@prueba.invalid')), 0, 'el administrador suprime la cuenta (sin evidencias que borrar aparte)');
select is((select count(*)::int from app.perfiles where id = :'camila') + (select count(*)::int from app.intentos where estudiante_id = :'camila')
  + (select count(*)::int from keys.seudonimos where usuario_id = :'camila') + (select count(*)::int from app.solicitudes where usuario_id = :'camila'), 0, 'no queda nada que lleve a la persona');

select * from finish();
rollback;
