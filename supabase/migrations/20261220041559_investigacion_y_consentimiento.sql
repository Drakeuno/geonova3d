-- Fase B1 · Consentimiento y analítica de investigación seudonimizada (RF-17, PRD §11.1).
--
-- La analítica va a `research`, ligada a un seudónimo y no a la persona. La aplicación no ve ni
-- el seudónimo ni la tabla: solo llama a `app.registrar_evento`, que respeta la oposición.
-- El aviso de privacidad, "Mis datos" y la exportación controlada llegan en la B6.

create type app.finalidad as enum ('investigacion', 'difusion');

create table app.consentimientos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references app.perfiles (id) on delete cascade,
  finalidad app.finalidad not null,
  otorgado boolean not null,
  version_aviso text not null check (char_length(btrim(version_aviso)) between 1 and 40),
  registrado_en timestamptz not null default now()
);

comment on table app.consentimientos is 'Historial: cada cambio es una fila nueva; vale la última por finalidad.';

create index on app.consentimientos (usuario_id, finalidad, registrado_en desc);

-- ¿Participa en la investigación? Por defecto sí, salvo que se haya opuesto (RF-17: oposición a la
-- investigación con efecto inmediato). Si el Comité de Ética exige consentimiento previo, se cambia
-- aquí el valor por defecto a `false`.
create function app.participa_en_investigacion(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select otorgado from app.consentimientos
     where usuario_id = p_usuario and finalidad = 'investigacion'
     order by registrado_en desc, id desc limit 1),
    true
  );
$$;

grant execute on function app.participa_en_investigacion(uuid) to service_role;

create table research.eventos (
  id bigint generated always as identity primary key,
  seudonimo uuid not null,
  curso_id uuid,
  tipo text not null check (tipo ~ '^[a-z0-9_.:-]{1,60}$'),
  datos jsonb not null default '{}' check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) <= 4096),
  registrado_en timestamptz not null default now()
);

comment on table research.eventos is 'Sin usuario_id ni nombre. Quien es cada seudónimo está solo en keys.seudonimos.';

alter table research.eventos enable row level security;
grant all on research.eventos to service_role;

-- Registra un evento del juego para la investigación. Devuelve false (y no guarda nada) si la
-- persona se opuso. Solo para estudiantes inscritos en ese curso.
create function app.registrar_evento(p_curso uuid, p_tipo text, p_datos jsonb default '{}')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo uuid := (select auth.uid());
begin
  if not app.es_estudiante_de(p_curso) then
    raise exception 'Solo estudiantes inscritos en el curso registran eventos' using errcode = 'insufficient_privilege';
  end if;
  if not app.participa_en_investigacion(v_yo) then
    return false;
  end if;
  insert into research.eventos (seudonimo, curso_id, tipo, datos)
  select seudonimo, p_curso, p_tipo, coalesce(p_datos, '{}') from keys.seudonimos where usuario_id = v_yo;
  return true;
end;
$$;

grant execute on function app.registrar_evento(uuid, text, jsonb) to authenticated;

create function app.consentimiento_hora_del_servidor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.registrado_en := now();
  return new;
end;
$$;

create trigger hora_del_servidor before insert on app.consentimientos
  for each row execute function app.consentimiento_hora_del_servidor();

alter table app.consentimientos enable row level security;

grant select on app.consentimientos to authenticated;
grant insert (finalidad, otorgado, version_aviso) on app.consentimientos to authenticated;
grant all on app.consentimientos to service_role;

create policy "cada cual ve sus consentimientos" on app.consentimientos
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy "cada cual otorga o retira el suyo" on app.consentimientos
  for insert to authenticated with check (usuario_id = (select auth.uid()));
