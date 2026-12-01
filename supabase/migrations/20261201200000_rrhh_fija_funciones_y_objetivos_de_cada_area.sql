-- =============================================================================
-- RR. HH. FIJA LAS FUNCIONES Y LOS OBJETIVOS DE CADA ÁREA
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-01: «me pidieron para recursos humanos una gestión de
-- informes mensuales de logro de objetivos para los diferentes jefes de áreas
-- que están en el sistema; la idea es que ella identifique sus objetivos o sus
-- MOF que deben realizar». Plan «Informes mensuales de objetivos por jefe de
-- área», aprobado con las recomendaciones el mismo día. Esta es la entrega 1:
-- lo que cada área tiene que cumplir. El informe del jefe (entrega 2) y la
-- revisión de RR. HH. con la aprobación de Gerencia (entrega 3) se apoyan aquí.
--
-- Dos clases de renglón por área, como el Manual de Organización y Funciones
-- (MW-MAN-RRH-01, docs/ANALISIS-ONEDRIVE.md, sección 4):
--
--   * FUNCION: lo que el área hace según el MOF. Sin meta ni puntaje
--     (decisión 3): en el informe se dirá si se cumplió, en parte o no.
--   * OBJETIVO: lo que se mide cada mes. Lleva indicador, meta, unidad, sentido
--     (más es mejor o menos es mejor) y peso; el % de logro del área sale de
--     los objetivos ponderados por su peso.
--
-- Reglas:
--
--   * Las registra, corrige y retira solo Recursos Humanos, con un permiso de
--     escritura propio (`rrhh.objetivos`) y sin el atajo del administrador
--     (`exigir_permiso_del_puesto`, como todo lo que escribe RR. HH. desde la
--     20261020167000): el administrador mira.
--   * Leen: RR. HH.; Gerencia General con `rrhh.objetivos_ver` (consulta y
--     aprueba los informes); el administrador; y el jefe de cada área, solo las
--     de las áreas que tiene a su cargo (`areas.jefe_id`, la cuenta responsable
--     que se asigna en Configuración, migración 20261125205000). Lo del jefe no
--     es un permiso de rol: si cambia el responsable en Configuración, lo ve el
--     nuevo, sin tocar permisos.
--   * Gerencia General no tiene objetivos (es quien aprueba) ni TI / Soporte (es
--     la cuenta del administrador del sistema): decisión 1 del plan, que habla
--     de las áreas con jefe. Tampoco Servicios de apoyo, la bolsa de los RQ, que
--     no tiene jefe ni presenta informe.
--   * Cada renglón rige desde un mes (`vigente_desde`, el día 1). Se registra
--     para el mes en curso o uno siguiente, nunca para atrás. Dejar de aplicarlo
--     es retirarlo desde un mes, con motivo, quién y cuándo
--     (`retirado_desde`); lo retirado queda en el historial. Retirarlo desde el
--     mismo mes en que empezaba es «nunca rigió»: así se deshace uno
--     registrado por error. No se borra nunca: el informe del jefe lo va a
--     nombrar.
--   * Corregir el texto, la meta o el peso se puede mientras no esté retirado:
--     el informe de cada mes copiará los valores con que se presentó
--     (entrega 2), así que una corrección no cambia un informe ya enviado.
--   * El id lo trae el envío (`useIdDelEnvio('objetivo_area')`): el mismo
--     envío repetido tras «No llegó la respuesta» devuelve lo que ya quedó; con
--     algo cambiado, dice que quedó la primera vez.
-- =============================================================================

-- 1. Los permisos ----------------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('rrhh.objetivos', 'Recursos Humanos',
   'Registrar, corregir y retirar las funciones (MOF) y los objetivos mensuales de cada área'),
  ('rrhh.objetivos_ver', 'Recursos Humanos',
   'Consultar las funciones y los objetivos mensuales de todas las áreas, sin cambiarlos')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, p.codigo
  from public.roles r
  join (values ('RECURSOS_HUMANOS', 'rrhh.objetivos'),
               ('GERENTE', 'rrhh.objetivos_ver')) as p(rol, codigo) on p.rol = r.codigo
on conflict do nothing;

-- 2. Qué áreas tienen objetivos --------------------------------------------------------
create or replace function public.area_tiene_objetivos(p_codigo text)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(upper(btrim(p_codigo)) not in ('GGE', 'TIC', 'SAP'), false);
$$;
comment on function public.area_tiene_objetivos(text) is
  'Si un área lleva funciones y objetivos mensuales: todas menos Gerencia General (aprueba los informes), TI / Soporte (la cuenta del administrador del sistema) y Servicios de apoyo (la bolsa de los RQ, sin jefe que informe). Decisión 1 del plan de informes mensuales, migración 20261201200000.';
revoke all on function public.area_tiene_objetivos(text) from public, anon;
grant execute on function public.area_tiene_objetivos(text) to authenticated;

-- El mes en curso en Lima, como su día 1.
create or replace function public.mes_en_curso_lima()
returns date language sql stable set search_path to 'public' as $$
  select date_trunc('month', now() at time zone 'America/Lima')::date;
$$;
comment on function public.mes_en_curso_lima() is
  'El día 1 del mes en curso en Lima. Migración 20261201200000.';
revoke all on function public.mes_en_curso_lima() from public, anon;
grant execute on function public.mes_en_curso_lima() to authenticated;

-- 3. La tabla -------------------------------------------------------------------------
create table if not exists public.area_objetivos (
  id              uuid primary key,
  area_id         uuid not null references public.areas(id) on delete restrict,
  tipo            text not null,
  descripcion     text not null,
  indicador       text,
  meta            numeric(14, 2),
  unidad          text,
  sentido         text,
  peso            numeric(5, 2),
  orden           integer not null default 0,
  vigente_desde   date not null,
  retirado_desde  date,
  motivo_retiro   text,
  retirado_por    uuid references public.usuarios(id) on delete restrict,
  retirado_en     timestamptz,
  registrado_por  uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  registrado_en   timestamptz not null default now(),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_area_objetivo_tipo check (tipo in ('FUNCION', 'OBJETIVO')),
  constraint ck_area_objetivo_descripcion check (char_length(descripcion) between 5 and 500),
  -- La función no se mide; el objetivo lleva todo lo que lo mide.
  constraint ck_area_objetivo_medida check (
    (tipo = 'FUNCION' and indicador is null and meta is null and unidad is null and sentido is null and peso is null)
    or (tipo = 'OBJETIVO' and char_length(indicador) between 3 and 300 and meta >= 0
        and unidad in ('PORCENTAJE', 'UNIDADES', 'DIAS', 'HORAS', 'SOLES', 'VECES')
        and sentido in ('MAS', 'MENOS') and peso between 1 and 100)),
  constraint ck_area_objetivo_mes check (extract(day from vigente_desde) = 1
    and (retirado_desde is null or (extract(day from retirado_desde) = 1 and retirado_desde >= vigente_desde))),
  constraint ck_area_objetivo_retiro check (
    (retirado_desde is null and motivo_retiro is null and retirado_por is null and retirado_en is null)
    or (retirado_desde is not null and char_length(motivo_retiro) between 10 and 500
        and retirado_por is not null and retirado_en is not null))
);
comment on table public.area_objetivos is
  'Las funciones (MOF) y los objetivos mensuales de cada área, con el mes desde el que rigen y, si se retiraron, desde cuándo y por qué. Los registra Recursos Humanos; el jefe del área los presenta en su informe mensual. No se borran. Migración 20261201200000.';

-- La pantalla lee por área, en su orden. Cumple (a) y (b): no hay índice que
-- empiece por area_id, y cada consulta filtra por área.
create index if not exists ix_area_objetivos_area on public.area_objetivos (area_id, tipo, orden);

alter table public.area_objetivos enable row level security;
revoke all on public.area_objetivos from public, anon, authenticated;
grant select on public.area_objetivos to authenticated;

-- Quién lee los de un área. Nunca devuelve null (un null en una política no corta).
create or replace function public.puede_ver_objetivos_del_area(p_area uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    public.usuario_actual() is not null and public.es_usuario_activo()
    and (public.es_admin()
         or public.tiene_permiso('rrhh.objetivos')
         or public.tiene_permiso('rrhh.objetivos_ver')
         or exists (select 1 from public.areas a
                     where a.id = p_area and a.jefe_id = public.usuario_actual())),
    false);
$$;
comment on function public.puede_ver_objetivos_del_area(uuid) is
  'Quién lee las funciones y objetivos de un área: Recursos Humanos, Gerencia General, el administrador y el jefe de esa área (su cuenta responsable). Migración 20261201200000.';
revoke all on function public.puede_ver_objetivos_del_area(uuid) from public, anon;
grant execute on function public.puede_ver_objetivos_del_area(uuid) to authenticated;

-- Sin DROP (cuelga el conector de Supabase, skill `datos`): se crea si falta y
-- se fija con ALTER, así queda igual aunque ya existiera con otra condición.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'area_objetivos'
                    and policyname = 'ver_area_objetivos') then
    create policy ver_area_objetivos on public.area_objetivos for select to authenticated
      using (public.puede_ver_objetivos_del_area(area_id));
  end if;
end $$;
alter policy ver_area_objetivos on public.area_objetivos to authenticated
  using (public.puede_ver_objetivos_del_area(area_id));
-- Nadie escribe directo: se registra, corrige y retira por las funciones de
-- abajo, que exigen el permiso. Sin grant de insert, update ni delete.

do $$ begin
  perform public.activar_timestamps('area_objetivos');
  perform public.activar_auditoria('area_objetivos');
  perform public.activar_registro_de_prueba('area_objetivos');
end $$;

-- No se borra: el informe del jefe lo nombra. Se retira con su motivo.
create or replace function public.fn_area_objetivo_no_se_borra()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'Una función u objetivo del área no se borra: se retira desde un mes, con su motivo, y queda en el historial.'
    using errcode = 'restrict_violation';
end;
$$;
revoke all on function public.fn_area_objetivo_no_se_borra() from public, anon, authenticated;
create or replace trigger trg_area_objetivo_no_se_borra
  before delete on public.area_objetivos
  for each row execute function public.fn_area_objetivo_no_se_borra();

-- 4. Revisar lo escrito ------------------------------------------------------------------
-- Lo mismo para registrar y corregir. Interno: no se le da a nadie.
create or replace function public.revisar_objetivo_de_area(
  p_tipo text, p_descripcion text, p_indicador text, p_meta numeric, p_unidad text, p_sentido text, p_peso numeric)
returns void language plpgsql immutable set search_path to 'public' as $$
begin
  if p_tipo is null or p_tipo not in ('FUNCION', 'OBJETIVO') then
    raise exception 'Elige si es una función del MOF o un objetivo del mes.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_descripcion, ''))) not between 5 and 500 then
    raise exception 'Escribe la función u objetivo en 5 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'OBJETIVO' then
    if char_length(btrim(coalesce(p_indicador, ''))) not between 3 and 300 then
      raise exception 'Escribe cómo se mide el objetivo (el indicador), en 3 a 300 caracteres.' using errcode = 'check_violation';
    end if;
    if p_meta is null or p_meta < 0 then
      raise exception 'Pon la meta del mes: un número de 0 para arriba.' using errcode = 'check_violation';
    end if;
    if p_meta >= 1000000000000 then
      raise exception 'La meta es demasiado grande.' using errcode = 'check_violation';
    end if;
    if p_unidad is null or p_unidad not in ('PORCENTAJE', 'UNIDADES', 'DIAS', 'HORAS', 'SOLES', 'VECES') then
      raise exception 'Elige en qué se mide la meta.' using errcode = 'check_violation';
    end if;
    if p_unidad = 'PORCENTAJE' and p_meta > 100 then
      raise exception 'Una meta en porcentaje va de 0 a 100.' using errcode = 'check_violation';
    end if;
    if p_sentido is null or p_sentido not in ('MAS', 'MENOS') then
      raise exception 'Elige si se busca llegar al menos a la meta o no pasarla.' using errcode = 'check_violation';
    end if;
    if p_peso is null or p_peso < 1 or p_peso > 100 then
      raise exception 'El peso del objetivo va de 1 a 100.' using errcode = 'check_violation';
    end if;
  end if;
end;
$$;
revoke all on function public.revisar_objetivo_de_area(text, text, text, numeric, text, text, numeric) from public, anon, authenticated;

-- 5. Registrar ------------------------------------------------------------------------
create or replace function public.rrhh_registrar_objetivo_area(
  p_id uuid, p_area uuid, p_tipo text, p_descripcion text, p_indicador text, p_meta numeric,
  p_unidad text, p_sentido text, p_peso numeric, p_desde date)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_previo  public.area_objetivos%rowtype;
  v_area    public.areas%rowtype;
  v_objetivo boolean := p_tipo = 'OBJETIVO';
  v_desc    text := btrim(coalesce(p_descripcion, ''));
  v_ind     text := case when p_tipo = 'OBJETIVO' then btrim(coalesce(p_indicador, '')) end;
  v_meta    numeric := case when p_tipo = 'OBJETIVO' then round(p_meta, 2) end;
  v_peso    numeric := case when p_tipo = 'OBJETIVO' then round(p_peso, 2) end;
  v_orden   integer;
begin
  perform public.exigir_permiso_del_puesto('rrhh.objetivos');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_previo from public.area_objetivos where id = p_id;
  if found then
    if v_previo.registrado_por is distinct from public.usuario_actual() then
      raise exception 'Esta función u objetivo ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    if v_previo.area_id = p_area and v_previo.tipo = p_tipo and v_previo.descripcion = v_desc
       and v_previo.indicador is not distinct from v_ind and v_previo.meta is not distinct from v_meta
       and v_previo.unidad is not distinct from (case when v_objetivo then p_unidad end)
       and v_previo.sentido is not distinct from (case when v_objetivo then p_sentido end)
       and v_previo.peso is not distinct from v_peso and v_previo.vigente_desde = p_desde then
      return p_id;
    end if;
    raise exception 'Esta función u objetivo ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.';
  end if;

  select * into v_area from public.areas where id = p_area;
  if not found or not v_area.activo then
    raise exception 'Esa área no está activa en el organigrama. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if not public.area_tiene_objetivos(v_area.codigo) then
    raise exception '% no lleva funciones ni objetivos en el informe mensual: %.', v_area.nombre,
      case v_area.codigo when 'GGE' then 'es quien aprueba los informes'
                         when 'SAP' then 'es la bolsa de los requerimientos, no un área que presente informe'
                         else 'es la cuenta del administrador del sistema' end
      using errcode = 'check_violation';
  end if;
  perform public.revisar_objetivo_de_area(p_tipo, v_desc, v_ind, v_meta, p_unidad, p_sentido, v_peso);
  if p_desde is null or extract(day from p_desde) <> 1 then
    raise exception 'Elige el mes desde el que rige.' using errcode = 'check_violation';
  end if;
  if p_desde < public.mes_en_curso_lima() then
    raise exception 'Rige desde este mes o uno siguiente: un mes que ya pasó no se cambia.' using errcode = 'check_violation';
  end if;
  if p_desde > public.mes_en_curso_lima() + interval '12 months' then
    raise exception 'Rige como mucho desde dentro de un año.' using errcode = 'check_violation';
  end if;

  select coalesce(max(orden), 0) + 1 into v_orden
    from public.area_objetivos where area_id = p_area and tipo = p_tipo;

  insert into public.area_objetivos (id, area_id, tipo, descripcion, indicador, meta, unidad, sentido, peso, orden, vigente_desde)
  values (p_id, p_area, p_tipo, v_desc, v_ind, v_meta,
          case when v_objetivo then p_unidad end, case when v_objetivo then p_sentido end, v_peso, v_orden, p_desde);
  return p_id;
end;
$$;
comment on function public.rrhh_registrar_objetivo_area(uuid, uuid, text, text, text, numeric, text, text, numeric, date) is
  'Recursos Humanos registra una función (MOF) o un objetivo mensual de un área, desde el mes en curso o uno siguiente. El id es el del envío: el mismo envío repetido devuelve lo que ya quedó. Exige rrhh.objetivos sin el atajo del administrador. Migración 20261201200000.';
revoke all on function public.rrhh_registrar_objetivo_area(uuid, uuid, text, text, text, numeric, text, text, numeric, date) from public, anon;
grant execute on function public.rrhh_registrar_objetivo_area(uuid, uuid, text, text, text, numeric, text, text, numeric, date) to authenticated;

-- 6. Corregir -------------------------------------------------------------------------
-- El área, la clase y el mes desde el que rige no cambian: si eso está mal, se
-- retira desde su mismo mes («nunca rigió») y se registra otro.
create or replace function public.rrhh_corregir_objetivo_area(
  p_id uuid, p_descripcion text, p_indicador text, p_meta numeric, p_unidad text, p_sentido text, p_peso numeric)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_fila public.area_objetivos%rowtype;
  v_desc text := btrim(coalesce(p_descripcion, ''));
  v_ind  text;
  v_meta numeric;
  v_peso numeric;
begin
  perform public.exigir_permiso_del_puesto('rrhh.objetivos');
  select * into v_fila from public.area_objetivos where id = p_id for update;
  if not found then
    raise exception 'No se encontró esa función u objetivo. Recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_fila.retirado_desde is not null then
    raise exception 'Ya se retiró desde %: no se corrige. Registra otro si hace falta.',
      to_char(v_fila.retirado_desde, 'MM/YYYY') using errcode = 'check_violation';
  end if;
  v_ind  := case when v_fila.tipo = 'OBJETIVO' then btrim(coalesce(p_indicador, '')) end;
  v_meta := case when v_fila.tipo = 'OBJETIVO' then round(p_meta, 2) end;
  v_peso := case when v_fila.tipo = 'OBJETIVO' then round(p_peso, 2) end;
  perform public.revisar_objetivo_de_area(v_fila.tipo, v_desc, v_ind, v_meta, p_unidad, p_sentido, v_peso);

  update public.area_objetivos
     set descripcion = v_desc,
         indicador = v_ind,
         meta = v_meta,
         unidad = case when v_fila.tipo = 'OBJETIVO' then p_unidad end,
         sentido = case when v_fila.tipo = 'OBJETIVO' then p_sentido end,
         peso = v_peso
   where id = p_id;
  return p_id;
end;
$$;
comment on function public.rrhh_corregir_objetivo_area(uuid, text, text, numeric, text, text, numeric) is
  'Recursos Humanos corrige el texto, el indicador, la meta o el peso de una función u objetivo que no se retiró. El cambio queda en audit_log; el informe de cada mes guarda los valores con que se presentó. Migración 20261201200000.';
revoke all on function public.rrhh_corregir_objetivo_area(uuid, text, text, numeric, text, text, numeric) from public, anon;
grant execute on function public.rrhh_corregir_objetivo_area(uuid, text, text, numeric, text, text, numeric) to authenticated;

-- 7. Retirar --------------------------------------------------------------------------
create or replace function public.rrhh_retirar_objetivo_area(p_id uuid, p_desde date, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_fila   public.area_objetivos%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  perform public.exigir_permiso_del_puesto('rrhh.objetivos');
  select * into v_fila from public.area_objetivos where id = p_id for update;
  if not found then
    raise exception 'No se encontró esa función u objetivo. Recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_fila.retirado_desde is not null then
    -- El mismo retiro repetido (respuesta perdida) devuelve lo que ya quedó.
    if v_fila.retirado_desde = p_desde and v_fila.motivo_retiro = v_motivo
       and v_fila.retirado_por = public.usuario_actual() then
      return p_id;
    end if;
    raise exception 'Ya se retiró desde %. Recarga la pantalla para ver cómo quedó.',
      to_char(v_fila.retirado_desde, 'MM/YYYY') using errcode = 'check_violation';
  end if;
  if p_desde is null or extract(day from p_desde) <> 1 then
    raise exception 'Elige el mes desde el que deja de regir.' using errcode = 'check_violation';
  end if;
  if p_desde < greatest(v_fila.vigente_desde, public.mes_en_curso_lima()) then
    raise exception 'Deja de regir desde este mes o uno siguiente, y no antes de %: un mes que ya pasó no se cambia.',
      to_char(v_fila.vigente_desde, 'MM/YYYY') using errcode = 'check_violation';
  end if;
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué se retira, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;

  update public.area_objetivos
     set retirado_desde = p_desde, motivo_retiro = v_motivo,
         retirado_por = public.usuario_actual(), retirado_en = now()
   where id = p_id;
  return p_id;
end;
$$;
comment on function public.rrhh_retirar_objetivo_area(uuid, date, text) is
  'Recursos Humanos retira una función u objetivo desde un mes (el en curso o uno siguiente), con motivo; queda en el historial. Retirarlo desde su mismo mes de inicio es «nunca rigió». Migración 20261201200000.';
revoke all on function public.rrhh_retirar_objetivo_area(uuid, date, text) from public, anon;
grant execute on function public.rrhh_retirar_objetivo_area(uuid, date, text) to authenticated;
