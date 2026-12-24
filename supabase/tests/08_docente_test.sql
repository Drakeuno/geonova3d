-- Lo del docente (B4): veredicto de la comisión, evidencia, panel, configuración y terrenos.
begin;
\ir ayudantes.inc
select plan(46);

select pruebas.crear_cuenta('Claudio Gil', 'docente') as gil \gset
select pruebas.crear_cuenta('Otra Docente', 'docente') as otra \gset
select pruebas.crear_cuenta('Camila Reyes') as camila \gset
select pruebas.crear_cuenta('Diego Soto') as diego \gset
insert into app.cursos (nombre, periodo, creado_por) values ('Topografía A', '2027-1', :'gil');
select id as curso from app.cursos where nombre = 'Topografía A' \gset
insert into app.cursos (nombre, periodo, creado_por) values ('Topografía B', '2027-1', :'otra');
insert into app.inscripciones (curso_id, estudiante_id) values (:'curso', :'camila'), (:'curso', :'diego');

-- Rúbrica con los puntajes de cada evaluador; el primero es el docente.
create function pruebas.rubrica(variadic p_puntajes integer[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('nombre', 'Evaluador ' || n, 'esDocente', n = 1,
    'puntajes', jsonb_build_object('claridad', x, 'justificacion', x, 'preguntas', x, 'terminologia', x)) order by n)
  from unnest(p_puntajes) with ordinality u (x, n);
$$;
-- Una defensa pedida, tal como la deja la función `entregar`. Devuelve la evaluación.
create function pruebas.pedir_defensa(p_curso uuid, p_estudiante uuid, p_mision text) returns uuid language plpgsql as $$
declare v_intento app.intentos;
begin
  v_intento := app.crear_intento(p_curso, p_estudiante, p_mision);
  update app.avance set estado = 'en_curso' where curso_id = p_curso and estudiante_id = p_estudiante and mision_id = p_mision;
  perform app.registrar_entrega(v_intento.id, p_estudiante, app.datos_entrega(v_intento.id, p_estudiante) ->> 'huella',
    '{"aprobada": true, "criterios": [{"id": "materiales", "ok": true, "texto": "Listo"}], "desempeno": {"lecturasExactas": 0}}', true,
    '[{"tipo": "mision", "xp": 150, "ambito": "individual"}]');
  return (select id from app.evaluaciones where intento_id = v_intento.id);
end $$;
create function pruebas.veredicto(p_evaluacion uuid, p_rubrica jsonb) returns text language sql as $$
  select format('select app.registrar_veredicto(%L, %L, %L, %L)', p_evaluacion, p_rubrica, p_evaluacion || '/aaaaaaaa-0000-4000-8000-000000000001', 'defensa.pdf');
$$;
create function pruebas.sube(p_evaluacion uuid) returns text language sql as $$
  select format('insert into storage.objects (bucket_id, name) values (''evidencias'', %L)', p_evaluacion || '/aaaaaaaa-0000-4000-8000-000000000001');
$$;
grant execute on all functions in schema pruebas to authenticated;

select pruebas.pedir_defensa(:'curso', :'camila', '3.2') as e32 \gset

-- Quién evalúa ---------------------------------------------------------------------------------
select pruebas.entrar(:'camila');
select throws_ok(pruebas.sube(:'e32'), '42501', null, 'el estudiante no carga evidencia');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 4)), '42501', null, 'el estudiante no se da el veredicto');
select throws_ok(format($$ insert into app.veredictos (evaluacion_id, aprobada, votos_favor, votos_contra, evaluadores) values (%L, true, 3, 0, '[]') $$, :'e32'),
  '42501', null, 'ni escribe en la tabla');
select pruebas.entrar(:'otra');
select throws_ok(pruebas.sube(:'e32'), '42501', null, 'la docente de otro curso no carga evidencia');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 4)), '42501', null, 'ni da el veredicto');
select pruebas.entrar(:'gil');
select throws_ok(format($$ insert into app.veredictos (evaluacion_id, aprobada, votos_favor, votos_contra, evaluadores) values (%L, true, 3, 0, '[]') $$, :'e32'),
  '42501', null, 'ni su docente escribe un veredicto sin rúbrica');

-- Qué se exige ---------------------------------------------------------------------------------
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 4)), '23514', 'falta_evidencia', 'sin evidencia no hay veredicto');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('evidencias', 'suelto.pdf') $$), '42501', null, 'la evidencia va siempre con su defensa');
select lives_ok(pruebas.sube(:'e32'), 'su docente carga la evidencia');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4)), '23514', 'rubrica_incompleta', 'faltan evaluadores');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 5)), '23514', 'rubrica_incompleta', 'un puntaje fuera de escala no vale');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 4) #- '{2,puntajes,claridad}'), '23514', 'rubrica_incompleta', 'ni un criterio sin puntaje');
select throws_ok(pruebas.veredicto(:'e32', jsonb_set(pruebas.rubrica(4, 4, 4), '{1,esDocente}', 'true')), '23514', 'rubrica_incompleta', 'el docente es uno solo');

-- Rechazo: queda por reintentar, con una falla y sin XP ----------------------------------------
select lives_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 2, 2)), 'su docente registra el veredicto');
select results_eq(format($$ select aprobada, votos_favor::int, votos_contra::int, desempate_docente, (evaluadores #>> '{1,porcentaje}')::numeric from app.veredictos where evaluacion_id = %L $$, :'e32'),
  $$ values (false, 1, 2, false, 50::numeric) $$, 'cada evaluador aprueba con 60 % y decide la mayoría');
select results_eq(format($$ select estado::text, fallas from app.avance where estudiante_id = %L and mision_id = '3.2' $$, :'camila'), $$ values ('a_reintentar', 1) $$, 'la misión queda por reintentar');
select is((select count(*)::int from app.movimientos_xp where curso_id = :'curso'), 0, 'sin XP');
select throws_ok(pruebas.veredicto(:'e32', pruebas.rubrica(4, 4, 4)), '23505', 'ya_registrado', 'el veredicto se da una vez');
select throws_ok(format($$ update app.veredictos set aprobada = true where evaluacion_id = %L $$, :'e32'), '42501', null, 'y no se edita');
select throws_ok(format('insert into storage.objects (bucket_id, name) values (''evidencias'', %L)', :'e32' || '/bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'ni se agrega evidencia después');
select is((select count(*)::int from storage.objects where bucket_id = 'evidencias' and name like :'e32' || '%'), 1, 'su docente ve la evidencia');
select pruebas.entrar(:'camila');
select is((select count(*)::int from storage.objects where bucket_id = 'evidencias'), 0, 'el estudiante no la ve');
select is((select e -> 'veredicto' ->> 'favor' || '/' || (e ->> 'aprobada') || '/' || (e ->> 'en_comision') from jsonb_array_elements(app.mi_viaje(:'curso') -> 'evaluaciones') e), '1/false/false', 'pero sí su veredicto');
select pruebas.entrar(:'otra');
select is((select count(*)::int from storage.objects where bucket_id = 'evidencias' and name like :'e32' || '%'), 0, 'ni la docente de otro curso');

-- Aprobación: XP guardado en la entrega y misión siguiente --------------------------------------
select pruebas.salir();
select pruebas.pedir_defensa(:'curso', :'camila', '3.2') as e32b \gset
select pruebas.entrar(:'gil');
select lives_ok(pruebas.sube(:'e32b'), 'segunda defensa, con su propia evidencia');
select lives_ok(pruebas.veredicto(:'e32b', pruebas.rubrica(2, 3, 3)), 'aprueban los pares');
select results_eq(format($$ select mision_id, estado::text from app.avance where estudiante_id = %L and mision_id >= '3.2' order by 1 $$, :'camila'),
  $$ values ('3.2', 'aprobada'), ('3.3', 'disponible') $$, 'aprueba y abre la 3.3');
select is((select sum(xp)::int from app.movimientos_xp where curso_id = :'curso'), 150, 'con el XP que calculó la entrega');

-- Empate con dos evaluadores: decide el docente.
update app.cursos set ajustes = '{"evaluacionOral.evaluadores": 2}' where id = :'curso';
select pruebas.salir();
select pruebas.pedir_defensa(:'curso', :'diego', '3.2') as empate \gset
select pruebas.entrar(:'gil');
select pruebas.sube(:'empate') as sube \gset
:sube;
select lives_ok(pruebas.veredicto(:'empate', pruebas.rubrica(4, 1)), 'dos evaluadores, si el curso lo pide');
select results_eq(format($$ select aprobada, desempate_docente from app.veredictos where evaluacion_id = %L $$, :'empate'), $$ values (true, true) $$, 'el empate lo resuelve el docente');

-- Panel ----------------------------------------------------------------------------------------
select app.panel_curso(:'curso') as panel \gset
select is(jsonb_array_length(:'panel'::jsonb -> 'defensas'), 3, 'el panel trae las defensas');
select is(:'panel'::jsonb #>> array['avance', :'camila', '3.2', 'fallas'], '1', 'y las fallas de cada estudiante');
select pruebas.entrar(:'camila');
select throws_ok(format('select app.panel_curso(%L)', :'curso'), '42501', null, 'el estudiante no ve el panel');
select pruebas.entrar(:'otra');
select throws_ok(format('select app.panel_curso(%L)', :'curso'), '42501', null, 'ni la docente de otro curso');

-- Configuración --------------------------------------------------------------------------------
select pruebas.entrar(:'gil');
select lives_ok(format($$ update app.cursos set ajustes = '{"xp.lecturaExacta": 50, "acto2.piel": "cero-cota", "montaje.errorMaximoMm": 2.5}', todas_abiertas = true where id = %L $$, :'curso'), 'el docente ajusta su curso');
select throws_ok(format($$ update app.cursos set ajustes = '{"lectura.minimaM": 0.1}' where id = %L $$, :'curso'), '23514', null, 'no un parámetro fijo');
select throws_ok(format($$ update app.cursos set ajustes = '{"xp.lecturaExacta": -5}' where id = %L $$, :'curso'), '23514', null, 'ni fuera de rango');
select throws_ok(format($$ update app.cursos set ajustes = '{"xp.lecturaExacta": 1.5}' where id = %L $$, :'curso'), '23514', null, 'ni decimal donde va un entero');
select throws_ok(format($$ update app.cursos set ajustes = '{"acto2.piel": "otra"}' where id = %L $$, :'curso'), '23514', null, 'ni una opción que no existe');

-- Terrenos -------------------------------------------------------------------------------------
select pruebas.salir();
delete from app.terrenos;
insert into app.terrenos (id, datos) values
  ('campus-uct', '{"escenario": "campus-uct"}'), ('rural-cero-cota', '{"escenario": "rural-cero-cota"}'), ('auditoria', '{"sendero": "Prueba"}'),
  ('nielol', '{"escenario": "nielol", "puntos": [{"id": "E", "cota": 112.4, "pr": true}, {"id": "S01", "cota": 112.48}]}');
select pruebas.entrar(:'diego');
select throws_ok($$ select * from app.terrenos $$, '42501', null, 'nadie lee la tabla de terrenos');
select throws_ok(format($$ select app.terreno_mision(%L, '2.1') $$, :'curso'), '42501', null, 'sin abrir la misión no hay terreno');
select app.comenzar_mision(:'curso', '2.1');
select is(app.terreno_mision(:'curso', '2.1') -> 'terreno' ->> 'escenario', 'rural-cero-cota', 'al abrirla llega el de su piel');
select is(app.terreno_mision(:'curso', '2.1') ->> 'auditoria', null, 'y nada más');
select results_eq(format($$ select jsonb_array_length(r #> '{terreno,puntos}'), r #>> '{auditoria,sendero}' from app.terreno_mision(%L, '3.2') r $$, :'curso'),
  $$ values (1, 'Prueba') $$, 'la 3.2 no adelanta las cotas de la 3.3');
select throws_ok($$ select app.cargar_terrenos('{}') $$, '42501', null, 'una sesión no carga terrenos');
select pruebas.salir();
select throws_ok($$ select app.cargar_terrenos('{}') $$, '23514', null, 'ni el administrador, con intentos en curso');

select * from finish();
rollback;
