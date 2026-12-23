-- =============================================================================
-- LOS DÍAS DE TALLER RIGEN DESDE EL DÍA EN QUE SE CAMBIAN
-- (supervisión del 23/12/2026, punto 07; lo encontró la revisión del mes completo)
-- -----------------------------------------------------------------------------
-- La empresa guarda qué días de la semana hay taller y `es_laborable` los usaba
-- para cualquier fecha, también las pasadas. Hasta ahora eso solo movía plazos. Con
-- la planilla diaria pagando los domingos y feriados (20270107140000) movería plata:
-- quitar el sábado en diciembre convertía en descanso los sábados de octubre, ya
-- pagados como trabajados, y la siguiente planilla los pagaba otra vez.
--
-- Al cambiarlos, los de antes quedan anotados con el último día en que rigieron, y
-- cada fecha se juzga con los suyos. Un feriado sigue siendo de su fecha: declarado
-- tarde, suma ese día y nada más.
--
-- Redefine `es_laborable` con la guarda de su texto. Idempotente. No toca datos.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.es_laborable(date)');
  if huella is null then
    raise exception 'Falta la función es_laborable(date): esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('61083b2fdbebfcf6c7395efc774905dd', '33814dd4b220b79b8a77cd5132a536a4') then
    raise exception 'La función es_laborable(date) no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. Los de antes ----------------------------------------------------------------------------------
create table if not exists public.dias_de_taller_anteriores (
  hasta       date primary key,
  dias        smallint[] not null,
  cambiado_en timestamptz not null default now(),
  constraint ck_dias_de_taller_anteriores check (
    coalesce(array_length(dias, 1), 0) between 1 and 7 and dias <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  )
);
comment on table public.dias_de_taller_anteriores is
  'Los días de la semana con taller que rigieron hasta una fecha, antes de cambiarlos en la empresa. Los escribe el sistema al cambiar empresa.dias_laborables; quién lo cambió está en la auditoría de la empresa.';

alter table public.dias_de_taller_anteriores enable row level security;
drop policy if exists ver_dias_de_taller_anteriores on public.dias_de_taller_anteriores;
create policy ver_dias_de_taller_anteriores on public.dias_de_taller_anteriores for select to authenticated
  using (public.es_admin() or public.tiene_permiso('configuracion.ver'));
revoke all on public.dias_de_taller_anteriores from public, anon, authenticated;
grant select on public.dias_de_taller_anteriores to authenticated;

-- 2. Al cambiarlos, los de antes quedan hasta ayer ----------------------------------------------------
create or replace function public.fn_empresa_dias_de_taller()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.dias_laborables is distinct from old.dias_laborables then
    -- Dos cambios el mismo día: hasta ayer rigió lo que había al empezar el día.
    insert into public.dias_de_taller_anteriores (hasta, dias)
    values ((now() at time zone 'America/Lima')::date - 1, old.dias_laborables)
    on conflict (hasta) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_empresa_dias_de_taller() from public, anon, authenticated;
create or replace trigger trg_empresa_dias_de_taller
  after update on public.empresa
  for each row execute function public.fn_empresa_dias_de_taller();

-- 3. Cada fecha, con los suyos --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.es_laborable(p_fecha date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    extract(isodow from p_fecha)::smallint = any(
      coalesce(
        (select a.dias from public.dias_de_taller_anteriores a where a.hasta >= p_fecha order by a.hasta limit 1),
        (select dias_laborables from public.empresa limit 1),
        '{1,2,3,4,5,6}'::smallint[]
      )
    )
    and coalesce((select laborable from public.feriados where fecha = p_fecha), true);
$function$;

-- 4. Para decir en la planilla por qué un día no hubo taller ----------------------------------------------
-- La planilla ya enviada no guarda si un día fue de taller: la pantalla lo pregunta aquí, con
-- la misma regla, y no lo deduce del domingo y la lista de feriados.
create or replace function public.dias_sin_taller(p_desde date, p_hasta date)
returns table (fecha date, feriado boolean)
language sql
stable
set search_path to 'public'
as $$
  select d.fecha, exists (select 1 from public.feriados f where f.fecha = d.fecha and not f.laborable)
    from (select g::date as fecha from generate_series(p_desde, least(p_hasta, p_desde + 400), interval '1 day') g) d
   where not public.es_laborable(d.fecha);
$$;
revoke all on function public.dias_sin_taller(date, date) from public, anon;
grant execute on function public.dias_sin_taller(date, date) to authenticated;
comment on function public.dias_sin_taller(date, date) is
  'Los días sin taller entre dos fechas, y si fue por feriado. Hasta 400 días.';
