-- El jefe de cada área elabora su informe mensual de logro de objetivos
-- (plan de informes mensuales, entrega 2; DKS, 2026-12-01: «la idea es que
-- ella identifique sus objetivos o sus moff que deben realizar y elaborarlo»).
--
-- RR. HH. ya fija las funciones del MOF y los objetivos de cada área
-- (migración 20261201200000). Ahora, cada mes, el jefe del área anota cuánto
-- logró de cada objetivo, si cumplió cada función, las dificultades y el plan
-- del mes siguiente, adjunta su evidencia y lo envía a RR. HH. Lo que se
-- decidió en el plan:
--   * Uno por área y mes, sin correlativo: IM-<ÁREA>-AAAA-MM (decisión 6). El
--     primer mes es diciembre de 2026 (decisión 8).
--   * Lo elabora quien es responsable del área (`areas.jefe_id`), no un permiso
--     de rol: si cambia el jefe en Configuración, el informe pasa solo al nuevo.
--     La acción y la política usan la misma función, `es_responsable_del_area`.
--     El administrador mira y no cambia.
--   * El objetivo da su % de logro contra su meta, hasta 100; el del área es el
--     promedio por peso. La función del MOF se marca cumplida, parcial o no
--     cumplida, sin puntaje; parcial o no cumplida lleva su comentario
--     (decisión 3).
--   * Vence el día 5 del mes siguiente; se envía igual después, con sus días
--     de atraso (decisión 4). RR. HH. ajusta el plazo en la entrega 3.
--   * Se abre solo: cada mañana para el mes en curso y en el acto cuando RR. HH.
--     registra el primer renglón que rige este mes. Al abrirse le avisa al
--     jefe; al enviarse, a RR. HH.
--   * Mientras está en borrador muestra los renglones que rigen en el mes; al
--     enviarse copia lo que decía cada uno, para que un cambio posterior de
--     RR. HH. no reescriba un informe ya enviado.
--   * No se borra nada. La revisión, la aprobación y la anulación llegan en la
--     entrega 3.

-- 1. Quién es el responsable del área ------------------------------------------------
create or replace function public.es_responsable_del_area(p_area uuid)
returns boolean language sql stable set search_path to 'public' as $$
  select coalesce((select a.jefe_id = public.usuario_actual() from public.areas a where a.id = p_area), false)
     and public.es_usuario_activo();
$$;
comment on function public.es_responsable_del_area(uuid) is
  'Si la cuenta de la sesión es la responsable (jefe) de esa área, y está activa. La usan las funciones que escriben el informe mensual y las políticas de su archivo. Migración 20261201300000.';
revoke all on function public.es_responsable_del_area(uuid) from public, anon;
grant execute on function public.es_responsable_del_area(uuid) to authenticated;

-- Si un renglón de un área rige en ese mes (`mes` es el día 1).
create or replace function public.renglon_rige_en(p_vigente_desde date, p_retirado_desde date, p_mes date)
returns boolean language sql immutable set search_path to 'public' as $$
  select p_vigente_desde <= p_mes and (p_retirado_desde is null or p_retirado_desde > p_mes);
$$;
comment on function public.renglon_rige_en(date, date, date) is
  'Si una función u objetivo de un área (area_objetivos) rige en el mes que empieza ese día. Migración 20261201300000.';
revoke all on function public.renglon_rige_en(date, date, date) from public, anon;
grant execute on function public.renglon_rige_en(date, date, date) to authenticated;

-- El % de logro de un objetivo contra su meta, de 0 a 100. «Más es mejor»:
-- resultado entre meta. «Menos es mejor»: 100 si no pasó la meta; si la pasó,
-- meta entre resultado. Una meta de 0 con «más es mejor» se cumple con lo que sea.
create or replace function public.logro_del_objetivo(p_resultado numeric, p_meta numeric, p_sentido text)
returns numeric language sql immutable set search_path to 'public' as $$
  select case
    when p_resultado is null or p_meta is null or p_sentido is null then null
    when p_sentido = 'MENOS' then
      case when p_resultado <= p_meta then 100::numeric
           else round(least(100, greatest(0, p_meta / p_resultado * 100)), 2) end
    when p_meta = 0 then 100::numeric
    else round(least(100, greatest(0, p_resultado / p_meta * 100)), 2)
  end;
$$;
comment on function public.logro_del_objetivo(numeric, numeric, text) is
  'El % de logro de un objetivo, de 0 a 100. Más es mejor: resultado / meta. Menos es mejor: 100 si no pasó la meta, si no meta / resultado. Gemelo de logroDelObjetivo (src/lib/dominio/informes.ts). Migración 20261201300000.';
revoke all on function public.logro_del_objetivo(numeric, numeric, text) from public, anon;
grant execute on function public.logro_del_objetivo(numeric, numeric, text) to authenticated;

-- 2. El informe -----------------------------------------------------------------------
create table if not exists public.informes_mensuales (
  id              uuid primary key default gen_random_uuid(),
  area_id         uuid not null constraint informes_mensuales_area_id_fkey references public.areas(id) on delete restrict,
  mes             date not null,
  version         smallint not null default 1,
  codigo          text not null,
  estado          text not null default 'BORRADOR',
  vence_el        date not null,
  dificultades    text,
  plan_siguiente  text,
  logro_pct       numeric(5,2),
  dias_de_atraso  integer,
  enviado_por     uuid constraint informes_mensuales_enviado_por_fkey references public.usuarios(id) on delete restrict,
  enviado_en      timestamptz,
  -- Quién lo abrió: vacío si lo abrió la revisión de cada mañana.
  abierto_por     uuid constraint informes_mensuales_abierto_por_fkey references public.usuarios(id) on delete restrict,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_informe_mensual_mes check (extract(day from mes) = 1 and mes >= date '2026-12-01'),
  constraint ck_informe_mensual_version check (version >= 1),
  constraint ck_informe_mensual_estado check (estado in ('BORRADOR', 'ENVIADO')),
  constraint ck_informe_mensual_textos check (
    char_length(coalesce(dificultades, '')) <= 2000 and char_length(coalesce(plan_siguiente, '')) <= 2000),
  constraint ck_informe_mensual_logro check (logro_pct is null or logro_pct between 0 and 100),
  constraint ck_informe_mensual_envio check (
    (estado = 'BORRADOR' and enviado_en is null and enviado_por is null and dias_de_atraso is null)
    or (estado <> 'BORRADOR' and enviado_en is not null and enviado_por is not null and dias_de_atraso >= 0)),
  constraint uq_informe_mensual unique (area_id, mes, version)
);
-- `uq_informe_mensual` empieza por el área: cubre su llave. Las de quién lo
-- envió y quién lo abrió no llevan índice: ninguna pantalla filtra por ellas y
-- una cuenta no se borra.
comment on table public.informes_mensuales is
  'El informe mensual de logro de objetivos de cada área: uno por área y mes (IM-<ÁREA>-AAAA-MM). Lo elabora y envía el jefe del área (areas.jefe_id); lo leen RR. HH., Gerencia, el administrador y el jefe. No se borra. Migración 20261201300000.';

-- Lo que el jefe anota de cada renglón, y lo que decía el renglón al enviarse.
create table if not exists public.informe_mensual_renglones (
  id              uuid primary key default gen_random_uuid(),
  informe_id      uuid not null constraint informe_mensual_renglones_informe_id_fkey references public.informes_mensuales(id) on delete restrict,
  objetivo_id     uuid not null constraint informe_mensual_renglones_objetivo_id_fkey references public.area_objetivos(id) on delete restrict,
  resultado       numeric(14,2),
  cumplimiento    text,
  comentario      text,
  -- Lo que decía el renglón al enviarse (vacío mientras está en borrador).
  en_el_informe   boolean not null default false,
  tipo            text,
  descripcion     text,
  indicador       text,
  meta            numeric(14,2),
  unidad          text,
  sentido         text,
  peso            numeric(5,2),
  orden           integer,
  logro_pct       numeric(5,2),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_informe_renglon_resultado check (resultado is null or resultado >= 0),
  constraint ck_informe_renglon_cumplimiento check (cumplimiento is null or cumplimiento in ('CUMPLIDA', 'PARCIAL', 'NO_CUMPLIDA')),
  constraint ck_informe_renglon_comentario check (char_length(coalesce(comentario, '')) <= 1000),
  constraint ck_informe_renglon_logro check (logro_pct is null or logro_pct between 0 and 100),
  constraint uq_informe_renglon unique (informe_id, objetivo_id)
);
-- `uq_informe_renglon` empieza por el informe: cubre su llave. La del objetivo
-- no lleva índice: un renglón de área no se borra y nadie filtra por él aquí.
comment on table public.informe_mensual_renglones is
  'Lo que el jefe anota de cada función u objetivo en su informe mensual (resultado, cumplimiento, comentario) y, al enviarse, lo que decía el renglón y su % de logro. Migración 20261201300000.';

-- La evidencia: archivos en el bucket informes-mensuales.
create table if not exists public.informe_mensual_archivos (
  id              uuid primary key default gen_random_uuid(),
  informe_id      uuid not null constraint informe_mensual_archivos_informe_id_fkey references public.informes_mensuales(id) on delete restrict,
  descripcion     text not null,
  archivo_ruta    text not null constraint uq_informe_mensual_archivo_ruta unique,
  archivo_nombre  text,
  archivo_mime    text not null,
  archivo_tamano  integer not null,
  subido_por      uuid not null default public.usuario_actual() constraint informe_mensual_archivos_subido_por_fkey references public.usuarios(id) on delete restrict,
  retirado_por    uuid constraint informe_mensual_archivos_retirado_por_fkey references public.usuarios(id) on delete restrict,
  retirado_en     timestamptz,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_informe_archivo_descripcion check (char_length(descripcion) between 3 and 200),
  constraint ck_informe_archivo_retiro check ((retirado_en is null) = (retirado_por is null))
);
-- La pantalla lista la evidencia de un informe: por él y en su orden.
create index if not exists ix_informe_mensual_archivos_informe on public.informe_mensual_archivos (informe_id, creado_en);
comment on table public.informe_mensual_archivos is
  'La evidencia del informe mensual: archivos en el bucket informes-mensuales que sube el jefe mientras el informe está en borrador. No se borran: la que subió por error se retira. Migración 20261201300000.';

do $$ begin
  perform public.activar_timestamps('informes_mensuales');
  perform public.activar_auditoria('informes_mensuales');
  perform public.activar_registro_de_prueba('informes_mensuales');
  perform public.activar_timestamps('informe_mensual_renglones');
  perform public.activar_auditoria('informe_mensual_renglones');
  perform public.activar_registro_de_prueba('informe_mensual_renglones');
  perform public.activar_timestamps('informe_mensual_archivos');
  perform public.activar_auditoria('informe_mensual_archivos');
  perform public.activar_registro_de_prueba('informe_mensual_archivos');
end $$;

-- Nada de esto se borra: el informe es un documento con nombre, y lo que lo
-- forma es su evidencia.
create or replace function public.fn_informe_mensual_no_se_borra()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'El informe mensual y lo que lo forma no se borran: quedan como evidencia.' using errcode = 'check_violation';
end $$;
revoke all on function public.fn_informe_mensual_no_se_borra() from public, anon, authenticated;
drop trigger if exists trg_informe_mensual_no_se_borra on public.informes_mensuales;
create trigger trg_informe_mensual_no_se_borra before delete on public.informes_mensuales
  for each row execute function public.fn_informe_mensual_no_se_borra();
drop trigger if exists trg_informe_renglon_no_se_borra on public.informe_mensual_renglones;
create trigger trg_informe_renglon_no_se_borra before delete on public.informe_mensual_renglones
  for each row execute function public.fn_informe_mensual_no_se_borra();
drop trigger if exists trg_informe_archivo_no_se_borra on public.informe_mensual_archivos;
create trigger trg_informe_archivo_no_se_borra before delete on public.informe_mensual_archivos
  for each row execute function public.fn_informe_mensual_no_se_borra();

-- 3. Quién lee ------------------------------------------------------------------------
-- Los mismos que leen las funciones y objetivos del área: RR. HH., Gerencia,
-- el administrador y el jefe del área. Nadie escribe directo: todo pasa por
-- las funciones de abajo.
alter table public.informes_mensuales enable row level security;
alter table public.informe_mensual_renglones enable row level security;
alter table public.informe_mensual_archivos enable row level security;
revoke all on public.informes_mensuales from public, anon, authenticated;
revoke all on public.informe_mensual_renglones from public, anon, authenticated;
revoke all on public.informe_mensual_archivos from public, anon, authenticated;
grant select on public.informes_mensuales to authenticated;
grant select on public.informe_mensual_renglones to authenticated;
grant select on public.informe_mensual_archivos to authenticated;

-- Sin DROP (cuelga el conector de Supabase, skill `datos`): se crean si faltan
-- y se fijan con ALTER.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informes_mensuales' and policyname = 'ver_informes_mensuales') then
    create policy ver_informes_mensuales on public.informes_mensuales for select to authenticated
      using (public.puede_ver_objetivos_del_area(area_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informe_mensual_renglones' and policyname = 'ver_informe_mensual_renglones') then
    create policy ver_informe_mensual_renglones on public.informe_mensual_renglones for select to authenticated
      using (exists (select 1 from public.informes_mensuales i where i.id = informe_mensual_renglones.informe_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'informe_mensual_archivos' and policyname = 'ver_informe_mensual_archivos') then
    create policy ver_informe_mensual_archivos on public.informe_mensual_archivos for select to authenticated
      using (exists (select 1 from public.informes_mensuales i where i.id = informe_mensual_archivos.informe_id));
  end if;
end $$;
alter policy ver_informes_mensuales on public.informes_mensuales to authenticated
  using (public.puede_ver_objetivos_del_area(area_id));
alter policy ver_informe_mensual_renglones on public.informe_mensual_renglones to authenticated
  using (exists (select 1 from public.informes_mensuales i where i.id = informe_mensual_renglones.informe_id));
alter policy ver_informe_mensual_archivos on public.informe_mensual_archivos to authenticated
  using (exists (select 1 from public.informes_mensuales i where i.id = informe_mensual_archivos.informe_id));

-- 4. Abrir el informe del mes -----------------------------------------------------------
-- Lo abre el sistema, nunca la gente: cada mañana para el mes en curso, y en
-- el acto cuando RR. HH. registra un renglón que rige este mes. Se abre si el
-- área está activa, lleva objetivos, tiene jefe y algo rige en ese mes. Al
-- abrirse le avisa al jefe, salvo que lo haya abierto él mismo.
create or replace function public.informe_mensual_abrir(p_area uuid, p_mes date)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_area public.areas%rowtype;
  v_id   uuid;
  v_vence date;
begin
  if p_mes is null or extract(day from p_mes) <> 1 or p_mes < date '2026-12-01' or p_mes > public.mes_en_curso_lima() then
    return null;
  end if;
  select * into v_area from public.areas where id = p_area;
  if not found or not v_area.activo or v_area.jefe_id is null or not public.area_tiene_objetivos(v_area.codigo) then
    return null;
  end if;
  if not exists (select 1 from public.area_objetivos o
                  where o.area_id = p_area and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, p_mes)) then
    return null;
  end if;
  v_vence := ((p_mes + interval '1 month')::date + 4);
  insert into public.informes_mensuales (area_id, mes, version, codigo, vence_el, abierto_por)
  values (p_area, p_mes, 1, 'IM-' || v_area.codigo || '-' || to_char(p_mes, 'YYYY-MM'), v_vence, public.usuario_actual())
  on conflict (area_id, mes, version) do nothing
  returning id into v_id;
  if v_id is null then return null; end if;

  if v_area.jefe_id is distinct from public.usuario_actual() then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select u.id, 'Tu informe mensual ya está abierto',
           v_area.nombre || ' · ' || public.mes_en_palabras(p_mes) || '. Vence el ' || to_char(v_vence, 'DD/MM/YYYY') || '.',
           '/mi-informe/' || v_id, 'informes_mensuales', v_id
      from public.usuarios u
     where u.id = v_area.jefe_id and u.activo;
  end if;
  return v_id;
end $$;
comment on function public.informe_mensual_abrir(uuid, date) is
  'Abre el informe mensual de un área para ese mes si corresponde (área activa que lleva objetivos, con jefe y algo que rige ese mes) y le avisa al jefe. No hace nada si ya estaba abierto. La llaman la revisión de cada mañana y el registro de un renglón; cerrada a la gente. Migración 20261201300000.';
revoke all on function public.informe_mensual_abrir(uuid, date) from public, anon, authenticated;

-- «diciembre de 2026», para los avisos.
create or replace function public.mes_en_palabras(p_mes date)
returns text language sql immutable set search_path to 'public' as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'])[extract(month from p_mes)::int]
         || ' de ' || extract(year from p_mes)::int;
$$;
comment on function public.mes_en_palabras(date) is 'El mes de esa fecha en palabras, como «diciembre de 2026». Migración 20261201300000.';
revoke all on function public.mes_en_palabras(date) from public, anon;
grant execute on function public.mes_en_palabras(date) to authenticated;

-- La revisión de cada mañana: abre el del mes en curso de cada área que corresponda.
create or replace function public.abrir_informes_mensuales()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  v_mes date := public.mes_en_curso_lima();
  v_n   integer := 0;
  r     record;
begin
  for r in select a.id from public.areas a where a.activo and a.jefe_id is not null loop
    if public.informe_mensual_abrir(r.id, v_mes) is not null then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;
comment on function public.abrir_informes_mensuales() is
  'Abre el informe mensual del mes en curso de cada área que corresponda y le avisa a su jefe; devuelve cuántos abrió. La corre pg_cron cada mañana; cerrada a la gente. Migración 20261201300000.';
revoke all on function public.abrir_informes_mensuales() from public, anon, authenticated;

-- Un renglón que RR. HH. registra y rige este mes abre el informe en el acto.
create or replace function public.fn_area_objetivo_abre_el_informe()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.renglon_rige_en(new.vigente_desde, new.retirado_desde, public.mes_en_curso_lima()) then
    perform public.informe_mensual_abrir(new.area_id, public.mes_en_curso_lima());
  end if;
  return new;
end $$;
revoke all on function public.fn_area_objetivo_abre_el_informe() from public, anon, authenticated;
drop trigger if exists trg_area_objetivo_abre_el_informe on public.area_objetivos;
create trigger trg_area_objetivo_abre_el_informe after insert on public.area_objetivos
  for each row execute function public.fn_area_objetivo_abre_el_informe();

-- 5. Guardar el borrador -------------------------------------------------------------
-- Lo que pide el jefe sobre su informe: que sea suyo y siga en borrador.
create or replace function public.informe_mensual_del_jefe(p_informe uuid)
returns public.informes_mensuales language plpgsql security definer set search_path to 'public' as $$
declare
  v_i    public.informes_mensuales%rowtype;
  v_area text;
begin
  if public.usuario_actual() is null or not public.es_usuario_activo() then
    raise exception 'Tu cuenta no está activa.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_i from public.informes_mensuales where id = p_informe for update;
  if not found then
    raise exception 'Ese informe no existe. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if not public.es_responsable_del_area(v_i.area_id) then
    select nombre into v_area from public.areas where id = v_i.area_id;
    if public.es_admin() then
      raise exception 'El administrador ve el informe, pero no lo elabora: lo hace el jefe de %.', v_area using errcode = 'insufficient_privilege';
    end if;
    raise exception 'Solo el jefe de % elabora su informe mensual.', v_area using errcode = 'insufficient_privilege';
  end if;
  return v_i;
end $$;
revoke all on function public.informe_mensual_del_jefe(uuid) from public, anon, authenticated;

create or replace function public.informe_mensual_guardar(
  p_informe uuid, p_renglones jsonb, p_dificultades text, p_plan text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_i      public.informes_mensuales%rowtype;
  v_o      public.area_objetivos%rowtype;
  v_r      jsonb;
  v_obj    uuid;
  v_res    numeric;
  v_cum    text;
  v_com    text;
  v_dif    text := nullif(btrim(coalesce(p_dificultades, '')), '');
  v_plan   text := nullif(btrim(coalesce(p_plan, '')), '');
begin
  v_i := public.informe_mensual_del_jefe(p_informe);
  if v_i.estado <> 'BORRADOR' then
    raise exception 'El informe % ya se envió el %: no se cambia.', v_i.codigo, to_char(v_i.enviado_en at time zone 'America/Lima', 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_dif, '')) > 2000 then
    raise exception 'Las dificultades pasan de 2000 caracteres.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_plan, '')) > 2000 then
    raise exception 'El plan del mes siguiente pasa de 2000 caracteres.' using errcode = 'check_violation';
  end if;
  if p_renglones is null or jsonb_typeof(p_renglones) <> 'array' then
    raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;

  for v_r in select * from jsonb_array_elements(p_renglones) loop
    begin
      v_obj := (v_r->>'objetivo')::uuid;
    exception when others then
      raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end;
    select * into v_o from public.area_objetivos where id = v_obj;
    if not found or v_o.area_id <> v_i.area_id then
      raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    -- RR. HH. lo retiró con la pantalla abierta: se guarda lo demás y ese se
    -- salta. Rechazarlo todo dejaba al jefe sin guardar, y recargar le borraba
    -- lo escrito (auditoría de la entrega 2).
    if not public.renglon_rige_en(v_o.vigente_desde, v_o.retirado_desde, v_i.mes) then
      continue;
    end if;
    v_com := nullif(btrim(regexp_replace(coalesce(v_r->>'comentario', ''), '[ \t]+', ' ', 'g')), '');
    if char_length(coalesce(v_com, '')) > 1000 then
      raise exception 'El comentario de «%» pasa de 1000 caracteres.', left(v_o.descripcion, 60) using errcode = 'check_violation';
    end if;
    v_res := null;
    v_cum := null;
    if v_o.tipo = 'OBJETIVO' then
      if nullif(btrim(coalesce(v_r->>'resultado', '')), '') is not null then
        begin
          v_res := round((v_r->>'resultado')::numeric, 2);
        exception when others then
          raise exception 'El resultado de «%» es un número.', left(v_o.descripcion, 60) using errcode = 'check_violation';
        end;
        if v_res < 0 or v_res > 999999999999.99 then
          raise exception 'El resultado de «%» va de 0 para arriba.', left(v_o.descripcion, 60) using errcode = 'check_violation';
        end if;
      end if;
    else
      v_cum := nullif(btrim(coalesce(v_r->>'cumplimiento', '')), '');
      if v_cum is not null and v_cum not in ('CUMPLIDA', 'PARCIAL', 'NO_CUMPLIDA') then
        raise exception 'Elige si «%» se cumplió, en parte o no.', left(v_o.descripcion, 60) using errcode = 'check_violation';
      end if;
    end if;
    insert into public.informe_mensual_renglones (informe_id, objetivo_id, resultado, cumplimiento, comentario)
    values (v_i.id, v_o.id, v_res, v_cum, v_com)
    on conflict (informe_id, objetivo_id) do update
      set resultado = excluded.resultado, cumplimiento = excluded.cumplimiento, comentario = excluded.comentario
      where (informe_mensual_renglones.resultado, informe_mensual_renglones.cumplimiento, informe_mensual_renglones.comentario)
            is distinct from (excluded.resultado, excluded.cumplimiento, excluded.comentario);
  end loop;

  update public.informes_mensuales
     set dificultades = v_dif, plan_siguiente = v_plan
   where id = v_i.id and (dificultades, plan_siguiente) is distinct from (v_dif, v_plan);
  return v_i.id;
end $$;
comment on function public.informe_mensual_guardar(uuid, jsonb, text, text) is
  'El jefe del área guarda el borrador de su informe mensual: el resultado de cada objetivo, si cumplió cada función, sus comentarios, las dificultades y el plan del mes siguiente. Lo que no manda queda como estaba. Solo en borrador. Migración 20261201300000.';
revoke all on function public.informe_mensual_guardar(uuid, jsonb, text, text) from public, anon;
grant execute on function public.informe_mensual_guardar(uuid, jsonb, text, text) to authenticated;

-- 6. Enviar -------------------------------------------------------------------------
-- Completo: cada objetivo con su resultado, cada función con su cumplimiento
-- (y comentario si no se cumplió del todo) y el plan del mes siguiente. Copia
-- lo que decía cada renglón, calcula el logro y los días de atraso y le avisa
-- a RR. HH. El mismo envío repetido devuelve el informe.
create or replace function public.informe_mensual_enviar(p_informe uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_i      public.informes_mensuales%rowtype;
  v_area   public.areas%rowtype;
  v_falta  text;
  v_n      integer;
  v_logro  numeric;
  v_atraso integer;
  v_cuerpo text;
begin
  v_i := public.informe_mensual_del_jefe(p_informe);
  if v_i.estado = 'ENVIADO' then
    if v_i.enviado_por = v_yo then return v_i.id; end if;
    raise exception 'El informe % ya lo envió otra cuenta el %.', v_i.codigo, to_char(v_i.enviado_en at time zone 'America/Lima', 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  if v_i.estado <> 'BORRADOR' then
    raise exception 'El informe % no está en borrador.', v_i.codigo using errcode = 'check_violation';
  end if;
  select * into v_area from public.areas where id = v_i.area_id;

  select count(*) into v_n from public.area_objetivos o
   where o.area_id = v_i.area_id and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, v_i.mes);
  if v_n = 0 then
    raise exception 'Este mes no rige ninguna función ni objetivo de %: RR. HH. tiene que registrarlos antes.', v_area.nombre
      using errcode = 'check_violation';
  end if;

  select string_agg('«' || left(o.descripcion, 60) || '»', ', ' order by o.orden) into v_falta
    from public.area_objetivos o
    left join public.informe_mensual_renglones r on r.informe_id = v_i.id and r.objetivo_id = o.id
   where o.area_id = v_i.area_id and o.tipo = 'OBJETIVO'
     and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, v_i.mes) and r.resultado is null;
  if v_falta is not null then
    raise exception 'Falta el resultado de %.', v_falta using errcode = 'check_violation';
  end if;
  select string_agg('«' || left(o.descripcion, 60) || '»', ', ' order by o.orden) into v_falta
    from public.area_objetivos o
    left join public.informe_mensual_renglones r on r.informe_id = v_i.id and r.objetivo_id = o.id
   where o.area_id = v_i.area_id and o.tipo = 'FUNCION'
     and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, v_i.mes) and r.cumplimiento is null;
  if v_falta is not null then
    raise exception 'Falta decir si se cumplió %.', v_falta using errcode = 'check_violation';
  end if;
  select string_agg('«' || left(o.descripcion, 60) || '»', ', ' order by o.orden) into v_falta
    from public.area_objetivos o
    join public.informe_mensual_renglones r on r.informe_id = v_i.id and r.objetivo_id = o.id
   where o.area_id = v_i.area_id and o.tipo = 'FUNCION'
     and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, v_i.mes)
     and r.cumplimiento in ('PARCIAL', 'NO_CUMPLIDA') and r.comentario is null;
  if v_falta is not null then
    raise exception 'Cuenta por qué no se cumplió del todo %.', v_falta using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_i.plan_siguiente, '')) < 10 then
    raise exception 'Escribe el plan del mes siguiente, en al menos 10 caracteres.' using errcode = 'check_violation';
  end if;

  -- Lo que decía cada renglón al enviarse, con su logro.
  update public.informe_mensual_renglones r
     set en_el_informe = true, tipo = o.tipo, descripcion = o.descripcion, indicador = o.indicador,
         meta = o.meta, unidad = o.unidad, sentido = o.sentido, peso = o.peso, orden = o.orden,
         logro_pct = case when o.tipo = 'OBJETIVO' then public.logro_del_objetivo(r.resultado, o.meta, o.sentido) end
    from public.area_objetivos o
   where r.informe_id = v_i.id and o.id = r.objetivo_id
     and public.renglon_rige_en(o.vigente_desde, o.retirado_desde, v_i.mes);

  select round(sum(r.logro_pct * r.peso) / nullif(sum(r.peso), 0), 2) into v_logro
    from public.informe_mensual_renglones r
   where r.informe_id = v_i.id and r.en_el_informe and r.tipo = 'OBJETIVO';
  v_atraso := greatest(0, (now() at time zone 'America/Lima')::date - v_i.vence_el);

  update public.informes_mensuales
     set estado = 'ENVIADO', enviado_por = v_yo, enviado_en = now(), logro_pct = v_logro, dias_de_atraso = v_atraso
   where id = v_i.id;

  v_cuerpo := v_i.codigo || ' · ' || v_area.nombre
           || case when v_logro is not null then ' · logro ' || trim(to_char(v_logro, 'FM990.##')) || ' %' else '' end
           || case when v_atraso = 1 then ' · 1 día de atraso' when v_atraso > 1 then ' · ' || v_atraso || ' días de atraso' else '' end;
  perform public.notificar_a_permiso('rrhh.objetivos', 'Informe mensual recibido', v_cuerpo,
    '/rrhh/informes/' || v_i.id, 'informes_mensuales', v_i.id, v_yo);
  return v_i.id;
end $$;
comment on function public.informe_mensual_enviar(uuid) is
  'El jefe del área envía su informe mensual completo a RR. HH.: copia lo que decía cada renglón, calcula el logro por peso y los días de atraso contra el plazo, y avisa a RR. HH. El mismo envío repetido devuelve el informe. Migración 20261201300000.';
revoke all on function public.informe_mensual_enviar(uuid) from public, anon;
grant execute on function public.informe_mensual_enviar(uuid) to authenticated;

-- 7. La evidencia en Storage ---------------------------------------------------------
-- Privado, hasta 20 MB: PDF, foto o Excel. La ruta es {informe}/{archivo}: sube
-- el jefe del área, solo a su informe en borrador. Lo ve quien lo subió
-- mientras está suelto y, una vez anotado, quien ve el informe. Uno suelto lo
-- quita su dueño.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('informes-mensuales', 'informes-mensuales', false, 20971520,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create or replace function public.informe_ruta_adjunta(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.informe_mensual_archivos a where a.archivo_ruta = p_ruta);
$$;
revoke all on function public.informe_ruta_adjunta(text) from public, anon;
grant execute on function public.informe_ruta_adjunta(text) to authenticated;
comment on function public.informe_ruta_adjunta(text) is
  'Si la evidencia de un informe mensual nombra esa ruta del bucket informes-mensuales. Solo responde sí o no: la usan las políticas del bucket. Migración 20261201300000.';

-- Si esa ruta es de un informe en borrador del que la sesión es jefe.
create or replace function public.informe_ruta_del_jefe(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.informes_mensuales i
                  where i.id::text = split_part(p_ruta, '/', 1) and i.estado = 'BORRADOR'
                    and public.es_responsable_del_area(i.area_id));
$$;
revoke all on function public.informe_ruta_del_jefe(text) from public, anon;
grant execute on function public.informe_ruta_del_jefe(text) to authenticated;
comment on function public.informe_ruta_del_jefe(text) is
  'Si esa ruta del bucket informes-mensuales es de un informe en borrador del que la sesión es jefe. La usa la política de subida. Migración 20261201300000.';

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'informes_mensuales_subir') then
    create policy informes_mensuales_subir on storage.objects for insert to authenticated with check (
      bucket_id = 'informes-mensuales' and owner_id = (select auth.uid())::text and public.informe_ruta_del_jefe(objects.name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'informes_mensuales_ver') then
    create policy informes_mensuales_ver on storage.objects for select to authenticated using (
      bucket_id = 'informes-mensuales'
      and ((owner_id = (select auth.uid())::text and not public.informe_ruta_adjunta(objects.name))
           or exists (select 1 from public.informe_mensual_archivos a where a.archivo_ruta = objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'informes_mensuales_quitar_suelto') then
    create policy informes_mensuales_quitar_suelto on storage.objects for delete to authenticated using (
      bucket_id = 'informes-mensuales' and owner_id = (select auth.uid())::text
      and not public.informe_ruta_adjunta(objects.name));
  end if;
end $$;

alter policy informes_mensuales_subir on storage.objects to authenticated with check (
  bucket_id = 'informes-mensuales' and owner_id = (select auth.uid())::text and public.informe_ruta_del_jefe(objects.name));
alter policy informes_mensuales_ver on storage.objects to authenticated using (
  bucket_id = 'informes-mensuales'
  and ((owner_id = (select auth.uid())::text and not public.informe_ruta_adjunta(objects.name))
       or exists (select 1 from public.informe_mensual_archivos a where a.archivo_ruta = objects.name)));
alter policy informes_mensuales_quitar_suelto on storage.objects to authenticated using (
  bucket_id = 'informes-mensuales' and owner_id = (select auth.uid())::text
  and not public.informe_ruta_adjunta(objects.name));

create or replace function public.informe_archivo_subido(p_informe uuid, p_ruta text)
returns storage.objects language plpgsql stable set search_path to 'public' as $$
declare v_obj storage.objects%rowtype;
begin
  if p_ruta is null or p_ruta !~ ('^' || p_informe::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp|xlsx)$') then
    raise exception 'Vuelve a adjuntar el archivo.' using errcode = 'check_violation';
  end if;
  select * into v_obj from storage.objects where bucket_id = 'informes-mensuales' and name = p_ruta;
  if not found or v_obj.owner_id is distinct from public.usuario_actual()::text
     or v_obj.metadata->>'mimetype' not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp',
                                            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
     or coalesce((v_obj.metadata->>'size')::bigint, 0) not between 1 and 20971520 then
    raise exception 'El archivo no terminó de subir: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  return v_obj;
end $$;
revoke all on function public.informe_archivo_subido(uuid, text) from public, anon, authenticated;

create or replace function public.informe_mensual_adjuntar(
  p_id uuid, p_informe uuid, p_descripcion text, p_ruta text, p_nombre text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_desc   text := nullif(btrim(regexp_replace(coalesce(p_descripcion, ''), '\s+', ' ', 'g')), '');
  v_nombre text := nullif(left(btrim(coalesce(p_nombre, '')), 200), '');
  v_i      public.informes_mensuales%rowtype;
  v_a      public.informe_mensual_archivos%rowtype;
  v_obj    storage.objects%rowtype;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir la ventana para subir el archivo.' using errcode = 'check_violation';
  end if;
  v_i := public.informe_mensual_del_jefe(p_informe);
  select * into v_a from public.informe_mensual_archivos where id = p_id;
  if found then
    if v_a.informe_id = p_informe and v_a.subido_por = v_yo then
      if v_a.archivo_ruta = p_ruta and v_a.descripcion = v_desc then return p_id; end if;
      raise exception 'Esa evidencia ya quedó en el informe la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    raise exception 'Vuelve a abrir la ventana para subir el archivo.' using errcode = 'check_violation';
  end if;
  if v_i.estado <> 'BORRADOR' then
    raise exception 'El informe % ya se envió: su evidencia no cambia.', v_i.codigo using errcode = 'check_violation';
  end if;
  if v_desc is null or char_length(v_desc) not between 3 and 200 then
    raise exception 'Cuenta qué muestra el archivo, en 3 a 200 caracteres.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.informe_mensual_archivos where archivo_ruta = p_ruta) then
    raise exception 'Ese archivo ya está en un informe: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  v_obj := public.informe_archivo_subido(p_informe, p_ruta);
  insert into public.informe_mensual_archivos (id, informe_id, descripcion, archivo_ruta, archivo_nombre, archivo_mime, archivo_tamano, subido_por)
  values (p_id, p_informe, v_desc, p_ruta, v_nombre, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);
  return p_id;
end $$;
comment on function public.informe_mensual_adjuntar(uuid, uuid, text, text, text) is
  'El jefe del área suma a su informe mensual en borrador un archivo de evidencia ya subido a Storage, con qué muestra. El mismo envío repetido devuelve el que ya entró. Migración 20261201300000.';
revoke all on function public.informe_mensual_adjuntar(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.informe_mensual_adjuntar(uuid, uuid, text, text, text) to authenticated;

create or replace function public.informe_mensual_retirar_evidencia(p_archivo uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_a public.informe_mensual_archivos%rowtype;
  v_i public.informes_mensuales%rowtype;
begin
  select * into v_a from public.informe_mensual_archivos where id = p_archivo for update;
  if not found then
    raise exception 'Esa evidencia no existe. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  v_i := public.informe_mensual_del_jefe(v_a.informe_id);
  if v_a.retirado_en is not null then return v_a.id; end if;
  if v_i.estado <> 'BORRADOR' then
    raise exception 'El informe % ya se envió: su evidencia no cambia.', v_i.codigo using errcode = 'check_violation';
  end if;
  update public.informe_mensual_archivos set retirado_en = now(), retirado_por = public.usuario_actual() where id = v_a.id;
  return v_a.id;
end $$;
comment on function public.informe_mensual_retirar_evidencia(uuid) is
  'El jefe del área quita de su informe en borrador un archivo de evidencia: no se borra, queda retirado con quién y cuándo. Repetido, devuelve el mismo. Migración 20261201300000.';
revoke all on function public.informe_mensual_retirar_evidencia(uuid) from public, anon;
grant execute on function public.informe_mensual_retirar_evidencia(uuid) to authenticated;

-- 8. Al asignar el jefe, el informe se abre en el acto ------------------------------
-- Sin esto el área que recibe jefe esperaba a la revisión de la mañana siguiente,
-- y si se asignaba el último día del mes después de las 7:05, ese mes no se
-- abría nunca (auditoría de la entrega 2). Lo mismo al reactivar un área.
-- `after update` a secas y la decisión adentro: la columna la puede poner otro
-- disparador (skill `esquema`, «after update of columna mira el SET»).
create or replace function public.fn_area_abre_su_informe()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.jefe_id is not null and new.activo
     and (new.jefe_id is distinct from old.jefe_id or (new.activo and not old.activo)) then
    perform public.informe_mensual_abrir(new.id, public.mes_en_curso_lima());
  end if;
  return new;
end $$;
revoke all on function public.fn_area_abre_su_informe() from public, anon, authenticated;
drop trigger if exists trg_area_abre_su_informe on public.areas;
create trigger trg_area_abre_su_informe after update on public.areas
  for each row execute function public.fn_area_abre_su_informe();

-- 9. Corregir la meta con el informe de un mes pasado en elaboración ------------------
-- El informe guarda lo que decía cada renglón al enviarse. Si RR. HH. corrige la
-- meta, el peso, la unidad o el sentido entre el día 1 y el 5, el informe del
-- mes anterior —que todavía no se envía— saldría medido contra la meta nueva:
-- con 85 de meta daba 94 %, con 100 da 80 % (auditoría de la entrega 2). El
-- texto sí se corrige: es una errata y no cambia el logro. Para cambiar la meta
-- desde este mes, se retira y se registra otro.
create or replace function public.rrhh_corregir_objetivo_area(
  p_id uuid, p_descripcion text, p_indicador text, p_meta numeric, p_unidad text, p_sentido text, p_peso numeric)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_fila public.area_objetivos%rowtype;
  v_desc text := btrim(coalesce(p_descripcion, ''));
  v_ind  text;
  v_meta numeric;
  v_peso numeric;
  v_inf  public.informes_mensuales%rowtype;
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

  if v_fila.tipo = 'OBJETIVO'
     and (v_meta is distinct from v_fila.meta or v_peso is distinct from v_fila.peso
          or p_unidad is distinct from v_fila.unidad or p_sentido is distinct from v_fila.sentido) then
    select * into v_inf from public.informes_mensuales i
     where i.area_id = v_fila.area_id and i.estado = 'BORRADOR' and i.mes < public.mes_en_curso_lima()
       and public.renglon_rige_en(v_fila.vigente_desde, v_fila.retirado_desde, i.mes)
     order by i.mes limit 1;
    if found then
      raise exception 'El informe % todavía no se envía y se mide con esta meta y este peso: cámbialos cuando el jefe lo envíe (vence el %), o retira este objetivo desde este mes y registra otro con lo nuevo. El texto sí se corrige.',
        v_inf.codigo, to_char(v_inf.vence_el, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
  end if;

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
  'Recursos Humanos corrige el texto, el indicador, la meta o el peso de una función u objetivo que no se retiró. La meta, el peso, la unidad y el sentido no se cambian mientras el informe de un mes pasado que lo mide siga en elaboración (migración 20261201300000). El cambio queda en audit_log; el informe de cada mes guarda los valores con que se presentó. Migración 20261201200000.';
revoke all on function public.rrhh_corregir_objetivo_area(uuid, text, text, numeric, text, text, numeric) from public, anon;
grant execute on function public.rrhh_corregir_objetivo_area(uuid, text, text, numeric, text, text, numeric) to authenticated;

-- 10. La revisión de cada mañana ---------------------------------------------------

-- pg_cron corre en UTC: las 12:05 son las 7:05 de Lima. Volver a programar con
-- el mismo nombre reemplaza el horario. Donde no hay pg_cron, solo se avisa.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('abrir-informes-mensuales', '5 12 * * *', 'select public.abrir_informes_mensuales()');
  else
    raise notice 'Sin pg_cron en esta base: los informes mensuales no se abren solos cada mañana.';
  end if;
end $$;

-- Y los de este mes, ya.
select public.abrir_informes_mensuales();
