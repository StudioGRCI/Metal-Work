-- =============================================================================
-- EL REPORTE DIARIO DICE QUÉ SE HARÁ EL DÍA SIGUIENTE
-- -----------------------------------------------------------------------------
-- StudioGRCI lo trajo de la reunión con la empresa el 2026-12-04: «en los
-- reportes que hacen producción acabados y maestranza al final poner que van
-- hacer el siguiente dia y poder descargarlo en pdf su reporte por si es que se
-- tiene que enviar fuera del sistema».
--
-- El supervisor de Producción, Maestranza o Acabados termina su reporte del día
-- escribiendo qué hará su gente el siguiente día de taller. Va una vez por
-- envío, como el asunto y la descripción, y se guarda con cada código del
-- envío (un reporte por código, migración 20261020180000), para que el PDF y el
-- detalle de cada código lo digan sin buscar a sus hermanos.
--
-- Va en una tabla propia, `reporte_diario_planes`, como los trabajos, la gente y
-- las fotos, y no en una columna de `reportes_diarios`: el reporte ya subido no
-- se corrige (`fn_reporte_diario_guardia`), y el plan entra en la misma
-- transacción que su reporte, por las funciones de siempre. Así no se reescribe
-- ninguna de las funciones que ya se probaron: las dos nuevas reciben el plan,
-- llaman a la de antes y lo anotan. Lo mismo que lo demás del reporte, no se
-- cambia ni se borra: se anula el reporte y se sube de nuevo.
--
-- Las de antes (sin el plan) siguen: una pestaña abierta antes del despliegue
-- sube su reporte como siempre, sin plan. La pantalla nueva siempre manda el
-- plan, y las nuevas no lo aceptan vacío. Las nuevas no llevan valor por
-- omisión: con él, la llamada de antes sería ambigua para la API (PGRST203,
-- skill `esquema` › Trampas).
-- =============================================================================

-- 1. Lo que se hará el día siguiente ---------------------------------------------------------
create table if not exists public.reporte_diario_planes (
  id              uuid primary key default gen_random_uuid(),
  reporte_id      uuid not null,
  plan            text not null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint reporte_diario_planes_reporte_id_fkey foreign key (reporte_id) references public.reportes_diarios(id) on delete restrict,
  -- Un plan por reporte. También es el índice de la llave hacia el reporte.
  constraint uq_reporte_diario_plan unique (reporte_id),
  constraint ck_reporte_diario_plan check (char_length(btrim(plan)) between 3 and 1000)
);
comment on table public.reporte_diario_planes is
  'Lo que el supervisor dice que hará su gente el siguiente día de taller, al final de su reporte diario. Uno por reporte; no se cambia ni se borra.';

select public.activar_timestamps('reporte_diario_planes');
select public.activar_auditoria('reporte_diario_planes');
select public.activar_registro_de_prueba('reporte_diario_planes');

-- Como los trabajos, la gente y las fotos: lo que dice el reporte no se cambia ni se borra.
create or replace trigger trg_reporte_diario_plan_guardia
  before update or delete on public.reporte_diario_planes
  for each row execute function public.fn_reporte_diario_detalle_guardia();

-- Lo ve quien ve su reporte: la consulta al reporte pasa por su política.
alter table public.reporte_diario_planes enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'reporte_diario_planes' and policyname = 'ver_reporte_diario_planes') then
    create policy ver_reporte_diario_planes on public.reporte_diario_planes for select to authenticated
      using (exists (select 1 from public.reportes_diarios r where r.id = reporte_id));
  end if;
end $$;
-- Nadie escribe directo: entra solo por las funciones del reporte.
revoke all on public.reporte_diario_planes from public, anon, authenticated;
grant select on public.reporte_diario_planes to authenticated;

-- 2. El plan, revisado igual en las dos entradas ---------------------------------------------
create or replace function public.reporte_diario_plan_valido(p_plan text)
returns text language plpgsql immutable set search_path to 'public' as $$
declare v_plan text := btrim(coalesce(p_plan, ''));
begin
  if char_length(v_plan) < 3 then
    raise exception 'Escribe qué hará tu gente el siguiente día de taller.' using errcode = 'check_violation';
  end if;
  if char_length(v_plan) > 1000 then
    raise exception 'Lo del siguiente día pasa de 1000 caracteres.' using errcode = 'check_violation';
  end if;
  return v_plan;
end;
$$;
revoke all on function public.reporte_diario_plan_valido(text) from public, anon, authenticated;

-- Anota el plan en cada reporte del envío. El reintento del mismo envío vuelve
-- con el mismo plan; con otro, ya no es el mismo envío (migración 20261022194000).
create or replace function public.reporte_diario_anotar_plan(p_ids uuid[], p_plan text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.reporte_diario_planes p where p.reporte_id = any(p_ids) and p.plan is distinct from p_plan) then
    raise exception 'Este reporte ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  insert into public.reporte_diario_planes (reporte_id, plan)
  select i, p_plan from unnest(p_ids) as i
  on conflict (reporte_id) do nothing;
end;
$$;
revoke all on function public.reporte_diario_anotar_plan(uuid[], text) from public, anon, authenticated;

-- 3. El reporte del día, con uno o varios códigos, y lo que se hará mañana -------------------
create or replace function public.registrar_reportes_diarios(
  p_fecha date, p_asunto text, p_descripcion text, p_codigos jsonb, p_plan_siguiente text
) returns uuid[] language plpgsql security definer set search_path to 'public' as $$
declare
  v_plan text;
  v_ids  uuid[];
begin
  perform public.exigir_permiso('reporte_diario.registrar');
  v_plan := public.reporte_diario_plan_valido(p_plan_siguiente);
  v_ids := public.registrar_reportes_diarios(p_fecha, p_asunto, p_descripcion, p_codigos);
  perform public.reporte_diario_anotar_plan(v_ids, v_plan);
  return v_ids;
end;
$$;
revoke all on function public.registrar_reportes_diarios(date, text, text, jsonb, text) from public, anon;
grant execute on function public.registrar_reportes_diarios(date, text, text, jsonb, text) to authenticated;
comment on function public.registrar_reportes_diarios(date, text, text, jsonb, text) is
  'El reporte diario del supervisor con lo que hará su gente el siguiente día de taller: el mismo de registrar_reportes_diarios(date, text, text, jsonb), y el plan anotado en cada código del envío. Exige reporte_diario.registrar.';

-- 4. El reporte corregido, con lo que se hará mañana -----------------------------------------
create or replace function public.registrar_reporte_corregido(
  p_reemplaza uuid, p_id uuid, p_fecha date, p_codigo_interno text, p_asunto text, p_descripcion text,
  p_trabajos jsonb, p_personal_general jsonb, p_fotos jsonb, p_plan_siguiente text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_plan text;
  v_id   uuid;
begin
  perform public.exigir_permiso('reporte_diario.registrar');
  v_plan := public.reporte_diario_plan_valido(p_plan_siguiente);
  v_id := public.registrar_reporte_corregido(p_reemplaza, p_id, p_fecha, p_codigo_interno, p_asunto, p_descripcion,
                                             p_trabajos, p_personal_general, p_fotos);
  perform public.reporte_diario_anotar_plan(array[v_id], v_plan);
  return v_id;
end;
$$;
revoke all on function public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text) from public, anon;
grant execute on function public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text) to authenticated;
comment on function public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text) is
  'El supervisor corrige su reporte observado y dice qué hará su gente el siguiente día de taller: el mismo de registrar_reporte_corregido de nueve parámetros, con el plan anotado. Exige reporte_diario.registrar.';
