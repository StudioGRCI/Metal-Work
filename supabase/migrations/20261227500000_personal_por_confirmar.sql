-- =============================================================================
-- LA PERSONA «POR CONFIRMAR» (entrega 5A del plan «áreas conectadas pero
-- independientes», aprobado por DKS con las recomendaciones el 2026-12-16;
-- decisiones 1 y 5)
-- -----------------------------------------------------------------------------
-- Dos puestos se quedaban parados esperando a que Recursos Humanos registre a
-- una persona:
--
--   · PORTERÍA ESPERA A RR. HH. (regla 30, AVISA, sin motivo: decisión 5). La
--     persona nueva que llegaba a la puerta sin ficha en Personal no se podía
--     marcar («pídele a Recursos Humanos que la registre»), y su ingreso de ese
--     día no quedaba en ningún lado. Desde ahora Portería escribe su nombre y la
--     marca «por confirmar» (`marcar_asistencia_por_confirmar`).
--
--   · SUPERVISIÓN ESPERA A RR. HH. (regla 11, AVISA, sin motivo: decisión 5). El
--     supervisor no podía poner en su reporte diario a quien no estaba en la
--     lista del taller, y las horas de ese día se perdían para el costeo.
--     Desde ahora la escribe en el reporte «por confirmar»
--     (`reporte_diario_agregar_persona` con `nombres` o `persona_id`).
--
-- Lo provisional no entra a planilla ni a costos hasta que el área dueña lo
-- confirme (decisión 5): la marca y las horas por confirmar viven en sus
-- propias tablas (`asistencias_por_confirmar`, `reporte_diario_por_confirmar`),
-- y ninguna tardanza, descuento, planilla ni costeo las lee. Cuando RR. HH.
-- dice quién es en el personal (`confirmar_persona_por_confirmar`), sus marcas
-- pasan a `asistencias` con la hora de la puerta y sus horas entran al reporte
-- con su ficha (y al tareo si tiene costo), por el mismo camino de siempre. Si
-- no es del personal, la descarta con su motivo (`descartar_persona_por_confirmar`)
-- y lo marcado queda como evidencia, sin pasar. El pendiente le queda a RR. HH.
-- y se cierra solo con cualquiera de las dos.
--
-- Si el administrador vuelve una de las dos reglas a «Frena», su candado frena
-- como antes, con el mensaje de siempre, también para la persona que ya estaba
-- por confirmar. Idempotente. No borra datos.
-- =============================================================================

-- 0. La guarda: la función que se redefine es la que el repositorio conoce -------------------------
do $$
declare
  conocidas constant jsonb := '{
    "reporte_diario_agregar_persona(reportes_diarios,uuid,text,jsonb)": ["e83bb9e311b06b07c238fbe016958860", "051db359ecd15fded1df3addbae98861"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Lo que queda por confirmar ---------------------------------------------------------------------
-- 1.1 La persona que Portería o un supervisor registró sin ficha en Personal.
-- Es una por persona: la que vuelve al día siguiente se elige de la lista, no se
-- escribe otra vez. Guarda solo su nombre: el DNI, el sueldo y la cuenta los
-- pone RR. HH. en la ficha.
create table if not exists public.personas_por_confirmar (
  id              uuid primary key default gen_random_uuid(),
  nombres         text not null check (char_length(btrim(nombres)) between 2 and 80),
  apellidos       text not null check (char_length(btrim(apellidos)) between 2 and 80),
  origen          text not null check (origen in ('PORTERIA', 'REPORTE_DIARIO')),
  area_id         uuid references public.areas (id),
  registrada_por  uuid not null default public.usuario_actual() references public.usuarios (id),
  trabajador_id   uuid references public.trabajadores (id) on delete set null,
  confirmada_por  uuid references public.usuarios (id),
  confirmada_en   timestamptz,
  descartada_por  uuid references public.usuarios (id),
  descartada_en   timestamptz,
  motivo_descarte text check (char_length(btrim(motivo_descarte)) between 10 and 300),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_persona_por_confirmar_estado check (
    (trabajador_id is null and confirmada_en is null and confirmada_por is null
       and ((descartada_en is null) = (motivo_descarte is null)))
    -- Confirmada, con su ficha; sin ella solo si la ficha se borró, y eso lo hace
    -- únicamente `pruebas_limpiar` (ver las llaves de abajo).
    or (confirmada_en is not null and descartada_en is null and motivo_descarte is null))
);
comment on table public.personas_por_confirmar is
  'La persona que Portería (regla 30) o un supervisor (regla 11) registró sin ficha en Personal. RR. HH. la confirma con su ficha o la descarta; mientras, lo que tiene marcado no entra a planilla ni a costos.';

-- 1.2 La marca de la puerta de quien está por confirmar. Misma forma que
-- `asistencias`, sin tardanza: el horario sale de la ficha, que todavía no hay.
create table if not exists public.asistencias_por_confirmar (
  id               uuid primary key default gen_random_uuid(),
  persona_id       uuid not null references public.personas_por_confirmar (id),
  fecha            date not null,
  tipo             text not null check (tipo in ('INGRESO', 'SALIDA')),
  marcado_en       timestamptz not null default now(),
  hora             time not null,
  observacion      text check (char_length(observacion) <= 300),
  registrado_por   uuid not null default public.usuario_actual() references public.usuarios (id),
  -- La marca del personal en que quedó al confirmarla.
  asistencia_id    uuid references public.asistencias (id) on delete set null,
  anulado_por      uuid references public.usuarios (id),
  anulado_en       timestamptz,
  motivo_anulacion text,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  constraint ck_asistencia_por_confirmar_anulada check ((anulado_en is null) = (motivo_anulacion is null)),
  constraint ck_asistencia_por_confirmar_pasada check (asistencia_id is null or anulado_en is null)
);
-- Una marca de cada tipo por persona y día, como en `asistencias`; la confirmación
-- y la pantalla la buscan por la persona (b), así que el índice sirve a su llave.
create unique index if not exists uq_asistencias_por_confirmar_del_dia
  on public.asistencias_por_confirmar (persona_id, fecha, tipo) where anulado_en is null;
-- La pantalla de la puerta lee las del día (b).
create index if not exists ix_asistencias_por_confirmar_fecha on public.asistencias_por_confirmar (fecha);
-- La llave de la persona: el índice de arriba es parcial (solo las no anuladas)
-- y la integridad no puede usarlo; la confirmación y el descarte buscan todas
-- las marcas de la persona (b).
create index if not exists ix_asistencias_por_confirmar_persona on public.asistencias_por_confirmar (persona_id);

-- 1.3 Las horas del reporte diario de quien está por confirmar.
create table if not exists public.reporte_diario_por_confirmar (
  id             uuid primary key default gen_random_uuid(),
  reporte_id     uuid not null references public.reportes_diarios (id),
  trabajo_id     uuid references public.reporte_diario_trabajos (id),
  persona_id     uuid not null references public.personas_por_confirmar (id),
  nombre         text not null,
  fecha          date not null,
  horas          numeric(4, 2) not null check (horas >= 0.25 and horas <= 16),
  labor          text,
  -- La línea del reporte en que quedó al confirmarla, o por qué no pasó.
  linea_id       uuid references public.reporte_diario_personal (id) on delete set null,
  sin_pasar      text,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_reporte_por_confirmar_paso check (linea_id is null or sin_pasar is null)
);
-- Una vez por trabajo (o en el personal general) de cada reporte; la pantalla
-- del reporte lee por él (b).
create unique index if not exists uq_reporte_diario_por_confirmar
  on public.reporte_diario_por_confirmar (reporte_id, coalesce(trabajo_id, '00000000-0000-0000-0000-000000000000'::uuid), persona_id);
-- La confirmación y la bandeja de RR. HH. buscan por la persona (b).
create index if not exists ix_reporte_diario_por_confirmar_persona on public.reporte_diario_por_confirmar (persona_id);

-- La ficha, la marca y la línea a las que pasó lo confirmado nacen después que
-- lo por confirmar, y nadie las borra (sus guardas lo impiden). Solo
-- `pruebas_limpiar` borra, de lo más nuevo a lo más viejo: por eso esas tres
-- llaves sueltan el enlace en vez de frenar la limpieza de un lote de prueba.
-- El `set null` es un UPDATE que la guarda (1.4) rechazaría: pasa porque
-- `pruebas_limpiar` apaga los disparadores BEFORE DELETE de las tablas del lote,
-- y la guarda es uno solo, `before update or delete`. Si se parte en dos, la
-- limpieza de un lote con una confirmación vuelve a fallar (check 584, 6b).

-- 1.4 Lo que queda por confirmar es evidencia: no se borra, y lo que dice no
-- cambia. Solo se anota cómo terminó (confirmada, descartada, pasada, anulada).
create or replace function public.fn_por_confirmar_guardia()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Lo registrado por confirmar no se borra: queda como evidencia.' using errcode = 'check_violation';
  end if;
  if tg_table_name = 'personas_por_confirmar' then
    if row(new.nombres, new.apellidos, new.origen, new.area_id, new.registrada_por, new.creado_en)
       is distinct from row(old.nombres, old.apellidos, old.origen, old.area_id, old.registrada_por, old.creado_en)
       or (old.trabajador_id is not null and new.trabajador_id is distinct from old.trabajador_id)
       or (old.descartada_en is not null
           and row(new.descartada_en, new.descartada_por, new.motivo_descarte, new.trabajador_id)
               is distinct from row(old.descartada_en, old.descartada_por, old.motivo_descarte, old.trabajador_id))
       or (old.trabajador_id is not null
           and row(new.confirmada_en, new.confirmada_por) is distinct from row(old.confirmada_en, old.confirmada_por)) then
      raise exception 'La persona por confirmar ya registrada no se corrige: RR. HH. la confirma con su ficha o la descarta.' using errcode = 'check_violation';
    end if;
  elsif tg_table_name = 'asistencias_por_confirmar' then
    if row(new.persona_id, new.fecha, new.tipo, new.marcado_en, new.hora, new.observacion, new.registrado_por)
       is distinct from row(old.persona_id, old.fecha, old.tipo, old.marcado_en, old.hora, old.observacion, old.registrado_por)
       or old.anulado_en is not null
       or (old.asistencia_id is not null and new.asistencia_id is distinct from old.asistencia_id) then
      raise exception 'Una marca ya hecha no se corrige: anúlala con su motivo y vuelve a marcar.' using errcode = 'check_violation';
    end if;
  else
    if row(new.reporte_id, new.trabajo_id, new.persona_id, new.nombre, new.fecha, new.horas, new.labor)
       is distinct from row(old.reporte_id, old.trabajo_id, old.persona_id, old.nombre, old.fecha, old.horas, old.labor)
       or old.linea_id is not null or old.sin_pasar is not null then
      raise exception 'Lo que dice un reporte diario no se cambia ni se borra: anula el reporte y súbelo de nuevo.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_por_confirmar_guardia() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['personas_por_confirmar', 'asistencias_por_confirmar', 'reporte_diario_por_confirmar'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    -- Se escribe solo por las funciones de esta migración: la gente lee.
    execute format('grant select on public.%I to authenticated', t);
    execute format('create or replace trigger trg_%s_guardia before update or delete on public.%I for each row execute function public.fn_por_confirmar_guardia()', t, t);
    perform public.activar_timestamps(t);
    perform public.activar_auditoria(t);
    perform public.activar_registro_de_prueba(t);
  end loop;
end $$;

-- Quién lee: el nombre lo ven quienes lo registran (Portería, Supervisión) y
-- RR. HH.; la supervisión, solo a quien sigue por confirmar (para elegirla en su
-- reporte), no lo que RR. HH. resolvió. Las marcas, los mismos que ven las de
-- `asistencias`; las horas, quien ve su reporte.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'personas_por_confirmar' and policyname = 'ver_personas_por_confirmar') then
    create policy ver_personas_por_confirmar on public.personas_por_confirmar for select to authenticated
      using ((select public.puede_ver_trabajadores())
             or (((select public.tiene_permiso('reporte_diario.registrar')) or (select public.tiene_permiso('reporte_diario.ver')))
                 and trabajador_id is null and confirmada_en is null and descartada_en is null));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asistencias_por_confirmar' and policyname = 'ver_asistencias_por_confirmar') then
    create policy ver_asistencias_por_confirmar on public.asistencias_por_confirmar for select to authenticated
      using ((select public.puede_ver_trabajadores()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'reporte_diario_por_confirmar' and policyname = 'ver_reporte_diario_por_confirmar') then
    create policy ver_reporte_diario_por_confirmar on public.reporte_diario_por_confirmar for select to authenticated
      using (exists (select 1 from public.reportes_diarios r where r.id = reporte_diario_por_confirmar.reporte_id));
  end if;
end $$;

-- 2. La persona por confirmar de una regla --------------------------------------------------------
-- La que se eligió de la lista, la que ya estaba con el mismo nombre o una
-- nueva. El candado de la regla decide si se sigue (abre su pendiente para
-- RR. HH.); si la regla frena, se dice lo de siempre (`p_si_frena`, donde
-- `{nombre}` es el de la persona). Quien ya está en la lista de quien la
-- registra con ese nombre no se registra de nuevo: se elige de la lista. Para
-- Portería la lista es todo el personal activo; para el reporte diario, la que
-- le da `reporte_diario_personal_disponible` (planilla de taller de Maestranza,
-- Producción, Acabados o Mantenimiento): quien tiene ficha en otra área entra
-- por confirmar, y RR. HH. corrige su ficha antes de confirmarla. El nombre se
-- compara sin tildes, mayúsculas ni orden de las palabras
-- (`clave_nombre_planilla`), como la carga de la planilla.
create or replace function public.persona_por_confirmar_para(
  p_regla text, p_persona uuid, p_nombres text, p_apellidos text, p_origen text, p_area uuid,
  p_motivo text, p_codigo_interno text, p_si_frena text)
returns public.personas_por_confirmar
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_nombres   constant text := regexp_replace(btrim(coalesce(p_nombres, '')), '\s+', ' ', 'g');
  v_apellidos constant text := regexp_replace(btrim(coalesce(p_apellidos, '')), '\s+', ' ', 'g');
  v_clave     text;
  v_p         public.personas_por_confirmar%rowtype;
  v_id        uuid;
  v_ya        text;
begin
  if p_persona is not null then
    select * into v_p from public.personas_por_confirmar where id = p_persona for update;
    if not found then
      raise exception 'Esa persona por confirmar ya no está en la lista: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if v_p.descartada_en is not null then
      raise exception '% no es del personal: Recursos Humanos la descartó («%»).', v_p.nombres || ' ' || v_p.apellidos, v_p.motivo_descarte
        using errcode = 'check_violation';
    end if;
    -- Ya confirmada: quien llama la registra con su ficha.
    if v_p.trabajador_id is not null then
      return v_p;
    end if;
    if not public.entre_areas_deja_seguir(p_regla, 'PERSONA', v_p.id, v_p.nombres || ' ' || v_p.apellidos,
                                          p_codigo_interno, null, p_motivo) then
      raise exception '%', replace(p_si_frena, '{nombre}', v_p.nombres || ' ' || v_p.apellidos) using errcode = 'check_violation';
    end if;
    return v_p;
  end if;

  if char_length(v_nombres) not between 2 and 80 or char_length(v_apellidos) not between 2 and 80 then
    raise exception 'Escribe los nombres y los apellidos de la persona (de 2 a 80 letras cada uno).' using errcode = 'check_violation';
  end if;
  v_clave := public.clave_nombre_planilla(v_nombres || ' ' || v_apellidos);
  if v_clave = '' then
    raise exception 'Escribe los nombres y los apellidos de la persona con letras.' using errcode = 'check_violation';
  end if;
  select t.nombres || ' ' || t.apellidos into v_ya
    from public.trabajadores t
    left join public.areas a on a.id = t.area_id
   where t.activo and public.clave_nombre_planilla(t.nombres || ' ' || t.apellidos) = v_clave
     and (p_origen <> 'REPORTE_DIARIO' or (t.planilla = 'TALLER' and a.codigo in ('MTZ', 'PRD', 'ACB', 'MNT')))
   limit 1;
  if v_ya is not null then
    raise exception '% ya está en el personal de Recursos Humanos: búscala en la lista y elígela ahí.', v_ya using errcode = 'check_violation';
  end if;

  -- Dos pestañas con el mismo nombre nuevo no registran dos personas.
  perform pg_advisory_xact_lock(hashtextextended('persona_por_confirmar:' || v_clave, 0));
  select * into v_p from public.personas_por_confirmar
   where trabajador_id is null and confirmada_en is null and descartada_en is null
     and public.clave_nombre_planilla(nombres || ' ' || apellidos) = v_clave
   order by creado_en
   limit 1
   for update;
  if found then
    if not public.entre_areas_deja_seguir(p_regla, 'PERSONA', v_p.id, v_p.nombres || ' ' || v_p.apellidos,
                                          p_codigo_interno, null, p_motivo) then
      raise exception '%', replace(p_si_frena, '{nombre}', v_p.nombres || ' ' || v_p.apellidos) using errcode = 'check_violation';
    end if;
    return v_p;
  end if;

  v_id := gen_random_uuid();
  if not public.entre_areas_deja_seguir(p_regla, 'PERSONA', v_id, v_nombres || ' ' || v_apellidos,
                                        p_codigo_interno, null, p_motivo) then
    raise exception '%', replace(p_si_frena, '{nombre}', v_nombres || ' ' || v_apellidos) using errcode = 'check_violation';
  end if;
  insert into public.personas_por_confirmar (id, nombres, apellidos, origen, area_id)
  values (v_id, v_nombres, v_apellidos, p_origen, p_area)
  returning * into v_p;
  return v_p;
end;
$$;
revoke all on function public.persona_por_confirmar_para(text, uuid, text, text, text, uuid, text, text, text) from public, anon, authenticated;

-- 3. Regla 30: Portería marca a la persona por confirmar ------------------------------------------
-- Como `marcar_asistencia`: la hora la pone la base, una marca de cada tipo por
-- día, la salida después del ingreso, y el mismo envío otra vez devuelve la
-- misma marca. Sin tardanza: el horario sale de su ficha, al confirmarla.
create or replace function public.marcar_asistencia_por_confirmar(
  p_id uuid, p_persona uuid, p_nombres text, p_apellidos text, p_tipo text, p_observacion text default null)
returns table (marca uuid, persona uuid, hora time)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo     constant uuid := public.usuario_actual();
  v_fecha  constant date := (now() at time zone 'America/Lima')::date;
  v_hora   constant time := (now() at time zone 'America/Lima')::time;
  v_obs    constant text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_previa public.asistencias_por_confirmar%rowtype;
  v_p      public.personas_por_confirmar%rowtype;
  v_nombre text;
begin
  perform public.exigir_permiso_del_puesto('asistencia.marcar');
  if p_id is null then
    raise exception 'Vuelve a cargar la pantalla de asistencia.' using errcode = 'check_violation';
  end if;
  if p_tipo is null or p_tipo not in ('INGRESO', 'SALIDA') then
    raise exception 'Elige si marca ingreso o salida.' using errcode = 'check_violation';
  end if;
  if v_obs is not null and char_length(v_obs) > 300 then
    raise exception 'La observación pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;

  -- El mismo envío otra vez: la misma cuenta, el mismo día, el mismo tipo y la
  -- misma persona (elegida, o con el mismo nombre escrito). Si no, ese envío ya
  -- fue otra marca.
  select * into v_previa from public.asistencias_por_confirmar where id = p_id;
  if found then
    select * into v_p from public.personas_por_confirmar where id = v_previa.persona_id;
    if v_previa.registrado_por = v_yo and v_previa.tipo = p_tipo and v_previa.fecha = v_fecha
       and coalesce(v_previa.observacion, '') = coalesce(v_obs, '') and v_previa.anulado_en is null
       and (v_previa.persona_id = p_persona
            or (p_persona is null and public.clave_nombre_planilla(v_p.nombres || ' ' || v_p.apellidos)
                                      = public.clave_nombre_planilla(coalesce(p_nombres, '') || ' ' || coalesce(p_apellidos, '')))) then
      return query select v_previa.id, v_previa.persona_id, v_previa.hora;
      return;
    end if;
    raise exception 'Esa marca ya había entrado con otros datos: esta no entró. Recarga la pantalla.' using errcode = 'unique_violation';
  end if;

  v_p := public.persona_por_confirmar_para(
    'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', p_persona, p_nombres, p_apellidos, 'PORTERIA', null,
    'Portería marcó su asistencia sin ficha en Personal.', null,
    'Esa persona no está en el personal activo: pídele a Recursos Humanos que la registre.');
  v_nombre := v_p.nombres || ' ' || v_p.apellidos;
  if v_p.trabajador_id is not null then
    raise exception '% ya está en el personal: Recursos Humanos la confirmó. Búscala en la lista y márcala ahí.', v_nombre
      using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('asistencia_por_confirmar:' || v_p.id::text, 0));
  select * into v_previa from public.asistencias_por_confirmar
   where persona_id = v_p.id and fecha = v_fecha and tipo = p_tipo and anulado_en is null;
  if found then
    raise exception '% ya marcó % hoy a las %.', v_nombre,
      case p_tipo when 'INGRESO' then 'su ingreso' else 'su salida' end, to_char(v_previa.hora, 'HH24:MI')
      using errcode = 'unique_violation';
  end if;
  if p_tipo = 'SALIDA' and not exists (
      select 1 from public.asistencias_por_confirmar
       where persona_id = v_p.id and fecha = v_fecha and tipo = 'INGRESO' and anulado_en is null) then
    raise exception '% no tiene ingreso marcado hoy: marca primero el ingreso.', v_nombre using errcode = 'check_violation';
  end if;

  insert into public.asistencias_por_confirmar (id, persona_id, fecha, tipo, marcado_en, hora, observacion)
  values (p_id, v_p.id, v_fecha, p_tipo, now(), v_hora, v_obs);
  return query select p_id, v_p.id, v_hora;
end;
$$;
revoke all on function public.marcar_asistencia_por_confirmar(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.marcar_asistencia_por_confirmar(uuid, uuid, text, text, text, text) to authenticated;

-- La marca por confirmar equivocada se anula con su motivo, como en `anular_asistencia`:
-- RR. HH. cualquier día, Portería las de hoy. La que ya pasó al personal se anula allá.
create or replace function public.anular_asistencia_por_confirmar(p_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_marca public.asistencias_por_confirmar%rowtype;
  v_hoy   constant date := (now() at time zone 'America/Lima')::date;
  v_rrhh  constant boolean := public.tiene_permiso('rrhh.personal');
begin
  if not (v_rrhh or public.tiene_permiso('asistencia.marcar')) then
    if public.es_admin() then
      raise exception 'No tienes permiso para cambiar esto: el administrador lo ve, pero no lo cambia.'
        using errcode = 'insufficient_privilege';
    end if;
    raise exception 'No tienes permiso para anular marcas de asistencia.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_marca from public.asistencias_por_confirmar where id = p_id for update;
  if not found then
    raise exception 'La marca no existe.' using errcode = 'no_data_found';
  end if;
  if v_marca.anulado_en is not null then
    return p_id;
  end if;
  if v_marca.asistencia_id is not null then
    raise exception 'Esa marca ya pasó al personal cuando Recursos Humanos confirmó a la persona: anúlala desde su lista.'
      using errcode = 'check_violation';
  end if;
  if not v_rrhh and v_marca.fecha <> v_hoy then
    raise exception 'La portería solo anula marcas de hoy: las de otros días las anula Recursos Humanos.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_marca.tipo = 'INGRESO' and exists (
      select 1 from public.asistencias_por_confirmar
       where persona_id = v_marca.persona_id and fecha = v_marca.fecha and tipo = 'SALIDA' and anulado_en is null) then
    raise exception 'Primero anula la salida de ese día; después el ingreso.' using errcode = 'check_violation';
  end if;
  update public.asistencias_por_confirmar
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  return p_id;
end;
$$;
revoke all on function public.anular_asistencia_por_confirmar(uuid, text) from public, anon;
grant execute on function public.anular_asistencia_por_confirmar(uuid, text) to authenticated;

-- 4. Regla 11: el supervisor pone en su reporte a la persona por confirmar -------------------------
-- 4.1 La línea por confirmar: las mismas horas (0,25 a 16, y hasta 16 en el día
-- sumando sus otros reportes vigentes) y una vez por trabajo. Si RR. HH. ya la
-- confirmó, entra con su ficha, como todos. Al corregir un reporte observado,
-- quien ya iba en él se queda aunque la regla frene, como la gente que no es
-- de taller (`fn_reporte_diario_solo_gente_del_taller`); sus horas del
-- observado no se cuentan dos veces.
create or replace function public.reporte_diario_agregar_por_confirmar(
  p_reporte public.reportes_diarios, p_trabajo_id uuid, p_labor text, p_persona jsonb)
returns void
language plpgsql
set search_path to 'public'
as $$
declare
  v_pid    uuid;
  v_horas  numeric;
  v_p      public.personas_por_confirmar%rowtype;
  v_nombre text;
  v_ya     numeric;
begin
  begin
    v_pid := nullif(p_persona->>'persona_id', '')::uuid;
    v_horas := round((p_persona->>'horas')::numeric, 2);
  exception when others then
    raise exception 'Revisa el personal: cada persona va con sus horas.' using errcode = 'check_violation';
  end;
  if v_pid is not null and p_reporte.reemplaza_a is not null and exists (
      select 1 from public.reporte_diario_por_confirmar
       where reporte_id = p_reporte.reemplaza_a and persona_id = v_pid) then
    -- Con candado: un descarte o una confirmación a la vez espera a este reporte.
    select * into v_p from public.personas_por_confirmar where id = v_pid for update;
    if v_p.descartada_en is not null then
      raise exception '% no es del personal: Recursos Humanos la descartó («%»). Quítala del reporte.',
        v_p.nombres || ' ' || v_p.apellidos, v_p.motivo_descarte using errcode = 'check_violation';
    end if;
  else
    v_p := public.persona_por_confirmar_para(
      'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', v_pid, p_persona->>'nombres', p_persona->>'apellidos', 'REPORTE_DIARIO',
      p_reporte.area_id, 'Supervisión la puso en su reporte diario sin ficha de taller.', p_reporte.codigo_interno,
      '{nombre} no tiene ficha de taller, y hoy el reporte diario lleva solo al personal de la lista de Recursos Humanos: quítala o pídele a RR. HH. su ficha.');
  end if;
  if v_p.trabajador_id is not null then
    perform public.reporte_diario_agregar_persona(p_reporte, p_trabajo_id, p_labor,
      jsonb_build_object('trabajador_id', v_p.trabajador_id, 'horas', v_horas));
    return;
  end if;

  v_nombre := v_p.nombres || ' ' || v_p.apellidos;
  if v_horas is null or v_horas < 0.25 or v_horas > 16 then
    raise exception 'Las horas de % van de 0,25 a 16.', v_nombre using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.reporte_diario_por_confirmar
              where reporte_id = p_reporte.id and persona_id = v_p.id and trabajo_id is not distinct from p_trabajo_id) then
    raise exception '% está dos veces en el mismo %.', v_nombre,
      case when p_trabajo_id is null then 'personal general' else 'trabajo' end using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('horas_por_confirmar:' || v_p.id::text, 0));
  select coalesce(sum(l.horas), 0) into v_ya
    from public.reporte_diario_por_confirmar l
    join public.reportes_diarios r on r.id = l.reporte_id
   where l.persona_id = v_p.id and l.fecha = p_reporte.fecha and r.anulado_en is null
     and r.id is distinct from p_reporte.reemplaza_a
     and not exists (select 1 from public.reportes_diarios c where c.reemplaza_a = r.id and c.anulado_en is null);
  if v_ya + v_horas > 16 then
    raise exception '% ya tiene % h el %: con estas pasaría de 16 horas en el día.',
      v_nombre, rtrim(rtrim(to_char(v_ya, 'FM990.00'), '0'), '.'), to_char(p_reporte.fecha, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  insert into public.reporte_diario_por_confirmar (reporte_id, trabajo_id, persona_id, nombre, fecha, horas, labor)
  values (p_reporte.id, p_trabajo_id, v_p.id, v_nombre, p_reporte.fecha, v_horas, left(p_labor, 200));
end;
$$;
revoke all on function public.reporte_diario_agregar_por_confirmar(public.reportes_diarios, uuid, text, jsonb) from public, anon, authenticated;

-- 4.2 La persona del reporte llega con su ficha (`trabajador_id`) o por confirmar
-- (`persona_id` de la lista, o `nombres` y `apellidos` nuevos). Lo demás, igual.
create or replace function public.reporte_diario_agregar_persona(p_reporte reportes_diarios, p_trabajo_id uuid, p_labor text, p_persona jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_id       uuid;
  v_nombres  text;
  v_apellidos text;
  v_cargo    text;
  v_activo   boolean;
  v_nombre   text;
  v_horas    numeric;
  v_ya       numeric;
  v_costo    numeric(10, 2);
  v_hora     numeric(10, 4);
  v_linea    uuid;
begin
  -- Por confirmar (regla 11): su línea espera a RR. HH., fuera del costeo.
  if jsonb_typeof(p_persona) = 'object' and (p_persona ? 'persona_id' or p_persona ? 'nombres') then
    perform public.reporte_diario_agregar_por_confirmar(p_reporte, p_trabajo_id, p_labor, p_persona);
    return;
  end if;
  begin
    v_id := (p_persona->>'trabajador_id')::uuid;
    v_horas := round((p_persona->>'horas')::numeric, 2);
  exception when others then
    raise exception 'Revisa el personal: cada persona va con sus horas.' using errcode = 'check_violation';
  end;
  select t.nombres, t.apellidos, t.cargo, t.activo into v_nombres, v_apellidos, v_cargo, v_activo
    from public.trabajadores t where t.id = v_id;
  if not found then
    raise exception 'Elige al personal de la lista de Recursos Humanos.' using errcode = 'check_violation';
  end if;
  v_nombre := v_nombres || ' ' || v_apellidos;
  if not v_activo then
    raise exception '% ya no está en el personal activo.', v_nombre using errcode = 'check_violation';
  end if;
  if v_horas is null or v_horas < 0.25 or v_horas > 16 then
    raise exception 'Las horas de % van de 0,25 a 16.', v_nombre using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.reporte_diario_personal
              where reporte_id = p_reporte.id and trabajador_id = v_id and trabajo_id is not distinct from p_trabajo_id) then
    raise exception '% está dos veces en el mismo %.', v_nombre,
      case when p_trabajo_id is null then 'personal general' else 'trabajo' end using errcode = 'check_violation';
  end if;

  -- El mismo candado que el tareo a mano: las dos cosas suman al tope del día.
  perform pg_advisory_xact_lock(hashtextextended('tareo:' || v_id::text, 0));
  v_ya := public.rrhh_horas_del_dia(v_id, p_reporte.fecha);
  if v_ya + v_horas > 16 then
    raise exception '% ya tiene % h el %: con estas pasaría de 16 horas en el día.',
      v_nombre, rtrim(rtrim(to_char(v_ya, 'FM990.00'), '0'), '.'), to_char(p_reporte.fecha, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;

  insert into public.reporte_diario_personal (reporte_id, trabajo_id, trabajador_id, nombre, cargo, fecha, horas)
  values (p_reporte.id, p_trabajo_id, v_id, v_nombre, v_cargo, p_reporte.fecha, v_horas)
  returning id into v_linea;

  -- Sin costo mensual la línea espera: entra al tareo cuando RR. HH. lo ponga.
  select costo_mensual into v_costo from public.trabajador_costos where trabajador_id = v_id;
  if v_costo is not null then
    v_hora := round(v_costo / 240, 4);
    insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo, registrado_por, reporte_linea_id)
    values (v_id, p_reporte.fecha, p_reporte.codigo_interno, v_horas, left(p_labor, 200), v_hora, round(v_horas * v_hora, 2),
            p_reporte.registrado_por, v_linea);
  end if;
end;
$function$;

-- 4.3 El reporte que lleva solo a personas por confirmar también lleva gente con
-- sus horas: «Pon al menos a una persona» las cuenta. Se cambia solo esa
-- condición dentro de `reporte_diario_insertar`, que es larga: con la guarda de
-- su texto, como la de la sección 0, y sin tocar nada más. Quien la redefina
-- parte de `pg_get_functiondef` de una base con esta migración.
do $$
declare
  antes   constant text := 'fdfcfc90dc5aeba94fb737b613f2570e';
  despues constant text := '66b1202f4b2eea74de5cef38308990d2';
  viejo   constant text := E'  if not v_solo_sub and not exists (select 1 from public.reporte_diario_personal where reporte_id = p_id) then\n';
  nuevo   constant text := E'  -- La persona por confirmar también cuenta (regla 11): sus horas esperan a RR. HH.\n'
    || E'  if not v_solo_sub and not exists (select 1 from public.reporte_diario_personal where reporte_id = p_id)\n'
    || E'     and not exists (select 1 from public.reporte_diario_por_confirmar where reporte_id = p_id) then\n';
  v_oid oid := to_regprocedure('public.reporte_diario_insertar(uuid,date,text,text,text,jsonb,jsonb,jsonb,uuid)');
  huella text;
  definicion text;
begin
  if v_oid is null then
    raise exception 'Falta la función reporte_diario_insertar: esta base no tiene las migraciones anteriores.';
  end if;
  select md5(replace(prosrc, E'\r', '')) into huella from pg_proc where oid = v_oid;
  if huella = despues then
    return;
  end if;
  if huella <> antes then
    raise exception 'La función reporte_diario_insertar no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  definicion := replace(pg_get_functiondef(v_oid), E'\r', '');
  if position(viejo in definicion) = 0 then
    raise exception 'reporte_diario_insertar no trae la condición que se cambia: no se toca.';
  end if;
  execute replace(definicion, viejo, nuevo);
  select md5(replace(prosrc, E'\r', '')) into huella from pg_proc where oid = v_oid;
  if huella <> despues then
    raise exception 'reporte_diario_insertar no quedó como se esperaba (huella %).', huella;
  end if;
end $$;

-- 5. RR. HH. confirma o descarta ---------------------------------------------------------------------
-- 5.1 Confirmar es decir quién es en el personal (una ficha activa). Sus marcas
-- pasan a `asistencias` con la hora de la puerta y quien la marcó, y la
-- tardanza que da su horario; la del día en que ya tenía su marca queda anulada
-- («vale esa»). Sus horas entran a cada reporte vigente con su ficha, por
-- `reporte_diario_agregar_persona` (el tope de 16 horas, la planilla de taller y
-- el tareo, si tiene costo); la del reporte anulado o ya corregido, donde ya
-- estaba o que pasaría de 16 horas en el día no pasa, y dice por qué, sin
-- frenar las demás. Se cierran los pendientes de las reglas 30 y 11. Repetir la
-- misma confirmación no pasa nada otra vez y lo dice (`repetida`).
create or replace function public.confirmar_persona_por_confirmar(p_persona uuid, p_trabajador uuid)
returns table (marcas_pasadas integer, lineas_pasadas integer, ya_estaban integer, no_pasaron integer, repetida boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_p       public.personas_por_confirmar%rowtype;
  v_nombre  text;
  v_activo  boolean;
  v_entrada time;
  v_taller  boolean;
  v_regla   public.rrhh_regla_tardanza%rowtype;
  m         public.asistencias_por_confirmar%rowtype;
  l         public.reporte_diario_por_confirmar%rowtype;
  v_r       public.reportes_diarios%rowtype;
  v_min     integer;
  v_tarde   boolean;
  v_marca   uuid;
  v_linea   uuid;
  v_marcas  integer := 0;
  v_lineas  integer := 0;
  v_sin     integer := 0;
  v_no      integer := 0;
  v_restriccion text;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if p_persona is null or p_trabajador is null then
    raise exception 'Elige a la persona del personal que es.' using errcode = 'check_violation';
  end if;
  select * into v_p from public.personas_por_confirmar where id = p_persona for update;
  if not found then
    raise exception 'Esa persona por confirmar ya no está: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_p.trabajador_id = p_trabajador then
    -- La misma confirmación otra vez: ya quedó.
    return query select 0, 0, 0, 0, true;
    return;
  end if;
  if v_p.trabajador_id is not null then
    raise exception 'Ya se confirmó con otra ficha: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if v_p.descartada_en is not null then
    raise exception 'Ya se descartó («%»): recarga la pantalla.', v_p.motivo_descarte using errcode = 'check_violation';
  end if;

  select t.nombres || ' ' || t.apellidos, t.activo, t.hora_entrada,
         (t.planilla = 'TALLER' and a.codigo in ('MTZ', 'PRD', 'ACB', 'MNT'))
    into v_nombre, v_activo, v_entrada, v_taller
    from public.trabajadores t left join public.areas a on a.id = t.area_id
   where t.id = p_trabajador;
  if not found or not v_activo then
    raise exception 'Elige a una persona activa del personal.' using errcode = 'check_violation';
  end if;
  if not coalesce(v_taller, false) and exists (
      select 1 from public.reporte_diario_por_confirmar x join public.reportes_diarios r on r.id = x.reporte_id
       where x.persona_id = v_p.id and x.linea_id is null and x.sin_pasar is null and r.anulado_en is null) then
    raise exception 'Sus horas del reporte diario entran con una ficha de la planilla de taller de Maestranza, Producción, Acabados o Mantenimiento, y la de % no lo es: corrige primero su ficha.', v_nombre
      using errcode = 'check_violation';
  end if;

  -- El mismo candado que la marca de la puerta y el tareo de esa persona.
  perform pg_advisory_xact_lock(hashtextextended(p_trabajador::text, 0));
  select * into v_regla from public.rrhh_regla_tardanza where id;
  for m in
    select * from public.asistencias_por_confirmar
     where persona_id = v_p.id and anulado_en is null and asistencia_id is null
     order by marcado_en
  loop
    if exists (select 1 from public.asistencias
                where trabajador_id = p_trabajador and fecha = m.fecha and tipo = m.tipo and anulado_en is null) then
      update public.asistencias_por_confirmar
         set anulado_por = v_yo, anulado_en = now(),
             motivo_anulacion = 'Ya tenía su marca de ese día en el personal: vale esa.'
       where id = m.id;
      v_sin := v_sin + 1;
      continue;
    end if;
    v_min := 0;
    v_tarde := false;
    if m.tipo = 'INGRESO' and m.hora > v_entrada then
      v_min := floor(extract(epoch from (m.hora - v_entrada)) / 60)::int;
      v_tarde := v_min > coalesce(v_regla.tolerancia_minutos, 0);
    end if;
    insert into public.asistencias (trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, descuento, es_tardanza,
                                    observacion, registrado_por)
    values (p_trabajador, m.fecha, m.tipo, m.marcado_en, m.hora, v_min, 0, v_tarde,
            left(concat_ws(' · ', m.observacion, 'Marcada por confirmar'), 300), m.registrado_por)
    returning id into v_marca;
    update public.asistencias_por_confirmar set asistencia_id = v_marca where id = m.id;
    v_marcas := v_marcas + 1;
  end loop;

  for l in
    select * from public.reporte_diario_por_confirmar
     where persona_id = v_p.id and linea_id is null and sin_pasar is null
     order by fecha, creado_en
  loop
    -- Con candado compartido: si el supervisor anula o corrige el reporte a la vez,
    -- uno espera al otro y esta vuelta lee cómo quedó.
    select * into v_r from public.reportes_diarios where id = l.reporte_id for share;
    -- Corregido primero: la corrección anula el observado, y lo que pasa es lo de la corrección.
    if exists (select 1 from public.reportes_diarios c where c.reemplaza_a = l.reporte_id and c.anulado_en is null) then
      update public.reporte_diario_por_confirmar set sin_pasar = 'El reporte se corrigió: pasan las horas de la corrección.' where id = l.id;
      continue;
    end if;
    if v_r.anulado_en is not null then
      update public.reporte_diario_por_confirmar set sin_pasar = 'El reporte se anuló antes de confirmarla.' where id = l.id;
      continue;
    end if;
    if exists (select 1 from public.reporte_diario_personal
                where reporte_id = l.reporte_id and trabajador_id = p_trabajador and trabajo_id is not distinct from l.trabajo_id) then
      update public.reporte_diario_por_confirmar set sin_pasar = 'Ya estaba en ese trabajo con su ficha.' where id = l.id;
      v_sin := v_sin + 1;
      continue;
    end if;
    begin
      perform public.reporte_diario_agregar_persona(v_r, l.trabajo_id, l.labor,
        jsonb_build_object('trabajador_id', p_trabajador, 'horas', l.horas));
    exception when check_violation then
      -- El tope del día u otra regla del reporte: esa línea no pasa, las demás sí.
      -- Los mensajes de las funciones se leen tal cual; el de una restricción de
      -- tabla es del motor, y no va a la pantalla.
      get stacked diagnostics v_restriccion = constraint_name;
      update public.reporte_diario_por_confirmar
         set sin_pasar = case when coalesce(v_restriccion, '') = '' then left(sqlerrm, 300)
                              else 'Una regla del reporte diario no la dejó pasar: revísala con quien registra el personal.' end
       where id = l.id;
      v_no := v_no + 1;
      continue;
    end;
    select x.id into v_linea from public.reporte_diario_personal x
     where x.reporte_id = l.reporte_id and x.trabajador_id = p_trabajador and x.trabajo_id is not distinct from l.trabajo_id;
    update public.reporte_diario_por_confirmar set linea_id = v_linea where id = l.id;
    v_lineas := v_lineas + 1;
  end loop;

  update public.personas_por_confirmar
     set trabajador_id = p_trabajador, confirmada_por = v_yo, confirmada_en = now()
   where id = v_p.id;
  perform public.entre_areas_cerrar('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'PERSONA', v_p.id);
  perform public.entre_areas_cerrar('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'PERSONA', v_p.id);
  return query select v_marcas, v_lineas, v_sin, v_no, false;
end;
$$;
revoke all on function public.confirmar_persona_por_confirmar(uuid, uuid) from public, anon;
grant execute on function public.confirmar_persona_por_confirmar(uuid, uuid) to authenticated;

-- 5.2 Descartar: no es del personal (un visitante, alguien que no se quedó). Lo
-- marcado queda como evidencia, sin pasar a planilla ni a costos, y sus horas
-- del reporte dicen por qué no pasaron.
create or replace function public.descartar_persona_por_confirmar(p_persona uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_p public.personas_por_confirmar%rowtype;
  v_motivo constant text := btrim(coalesce(p_motivo, ''));
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if char_length(v_motivo) not between 10 and 300 then
    raise exception 'Cuenta por qué no es del personal, en 10 a 300 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_p from public.personas_por_confirmar where id = p_persona for update;
  if not found then
    raise exception 'Esa persona por confirmar ya no está: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_p.descartada_en is not null then
    return p_persona;
  end if;
  if v_p.trabajador_id is not null then
    raise exception 'Ya se confirmó con su ficha: lo marcado ya pasó al personal.' using errcode = 'check_violation';
  end if;
  update public.personas_por_confirmar
     set descartada_por = public.usuario_actual(), descartada_en = now(), motivo_descarte = v_motivo
   where id = p_persona;
  -- Sus horas de los reportes quedan dichas como que no pasaron, con el porqué.
  update public.reporte_diario_por_confirmar
     set sin_pasar = left('Recursos Humanos la descartó: ' || v_motivo, 300)
   where persona_id = p_persona and linea_id is null and sin_pasar is null;
  perform public.entre_areas_cerrar('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'PERSONA', p_persona);
  perform public.entre_areas_cerrar('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'PERSONA', p_persona);
  return p_persona;
end;
$$;
revoke all on function public.descartar_persona_por_confirmar(uuid, text) from public, anon;
grant execute on function public.descartar_persona_por_confirmar(uuid, text) to authenticated;

-- 6. Lo que la pantalla de RR. HH. necesita: cada persona por confirmar, con lo
-- que espera (las marcas y las horas sin pasar) y quién la registró. RR. HH. la
-- gestiona; quien consulta la asistencia (Gerencia, Administración) la ve, sin
-- botones: Gerencia consulta, y su «Abrir» de Entre áreas lleva aquí.
create or replace function public.personas_por_confirmar_de_rrhh()
returns table (
  id uuid, nombres text, apellidos text, origen text, area text, registrada_por text, registrada_puesto text,
  creado_en timestamptz, marcas integer, primera_marca date, ultima_marca date,
  lineas integer, horas numeric, reportes integer, primer_reporte date, ultimo_reporte date)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('asistencia.ver')) then
    raise exception 'No tiene el permiso rrhh.personal ni asistencia.ver para ver lo que está por confirmar.'
      using errcode = 'insufficient_privilege';
  end if;
  return query
    select p.id, p.nombres, p.apellidos, p.origen, a.nombre,
           nullif(btrim(coalesce(u.nombres, '') || ' ' || coalesce(u.apellidos, '')), ''),
           public.puesto_de(p.registrada_por), p.creado_en,
           coalesce(m.marcas, 0), m.primera, m.ultima,
           coalesce(h.lineas, 0), coalesce(h.horas, 0), coalesce(h.reportes, 0), h.primera, h.ultima
      from public.personas_por_confirmar p
      left join public.areas a on a.id = p.area_id
      left join public.usuarios u on u.id = p.registrada_por
      left join lateral (
        select count(*)::integer as marcas, min(x.fecha) as primera, max(x.fecha) as ultima
          from public.asistencias_por_confirmar x
         where x.persona_id = p.id and x.anulado_en is null and x.asistencia_id is null) m on true
      left join lateral (
        select count(*)::integer as lineas, sum(x.horas) as horas, count(distinct x.reporte_id)::integer as reportes,
               min(x.fecha) as primera, max(x.fecha) as ultima
          from public.reporte_diario_por_confirmar x
          join public.reportes_diarios r on r.id = x.reporte_id
         where x.persona_id = p.id and x.linea_id is null and x.sin_pasar is null and r.anulado_en is null) h on true
     where p.trabajador_id is null and p.confirmada_en is null and p.descartada_en is null
     order by p.creado_en;
end;
$$;
revoke all on function public.personas_por_confirmar_de_rrhh() from public, anon;
grant execute on function public.personas_por_confirmar_de_rrhh() to authenticated;

-- 7. Las reglas 30 y 11 gobiernan su candado y pasan a su modo aprobado ----------------------------
-- Sin motivo escrito (decisión 5): la persona «por confirmar» ya dice qué falta.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = false, permiso_que_debe = 'rrhh.personal', paso = v.paso,
       documento_tipo = 'PERSONA', documento_tabla = 'personas_por_confirmar',
       permiso_que_espera = null, funcion_que_ve = null
  from (values
    ('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA',
     'Confirma en Personal a la persona que Portería marcó por confirmar, o descártala si no es del personal.'),
    ('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO',
     'Confirma en Personal a la persona que Supervisión puso por confirmar en su reporte diario, o descártala.')
  ) as v(codigo, paso)
 where r.codigo = v.codigo and r.modo = 'FRENA'
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, false, 'rrhh.personal', v.paso, 'PERSONA', 'personas_por_confirmar', null::text, null::text);

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'AVISA', null::integer,
          'Entrega 5 del plan de áreas independientes: Portería marca a la persona sin ficha «por confirmar», y Recursos Humanos la confirma con su ficha o la descarta.'),
      (2, 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'AVISA', null::integer,
          'Entrega 5 del plan de áreas independientes: el supervisor pone en su reporte a la persona sin ficha de taller «por confirmar», y sus horas entran al costeo cuando Recursos Humanos la confirma.')
    ) as v(orden, codigo, modo, dias, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, r.modo, r.dias, r.motivo);
    end if;
  end loop;
end $$;
