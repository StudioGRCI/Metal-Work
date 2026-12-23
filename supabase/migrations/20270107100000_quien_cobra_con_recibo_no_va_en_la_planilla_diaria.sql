-- =============================================================================
-- QUIEN COBRA CON RECIBO POR HONORARIOS NO VA TAMBIÉN EN LA PLANILLA DIARIA
-- (supervisión del 23/12/2026, punto 07)
-- -----------------------------------------------------------------------------
-- El recibo por honorarios del personal sirve también para la gente de taller
-- (decisión del 2026-12-12), pero la planilla diaria no miraba quién cobra así:
-- con el recibo de la quincena aprobado y pagado, el supervisor reportaba sus
-- horas de esos mismos días, Recursos Humanos enviaba la planilla y Tesorería le
-- pagaba otra vez. Ninguna de las tres pantallas lo avisaba.
--
--   * La planilla diaria deja fuera a quien tiene la ficha marcada, y los días que
--     ya paga un recibo cargado, también si después deja de emitir. La pantalla dice
--     a quién deja fuera y con cuántas horas (`planilla_diaria_fuera_por_recibo`).
--   * Sus horas extras no se pagan en la planilla: si las hubo, Recursos Humanos las
--     suma al monto del recibo, o las reserva para sus permisos. Al cargar el recibo,
--     la ventana dice las que nadie sumó (`rxh_personal_extras_sin_sumar`): cargado,
--     esos días quedan cubiertos y las horas dejan de esperar.
--   * A la gente de taller que cobra así no le queda esperando ningún descuento por
--     tardanzas ni permisos: no tiene planilla que lo reste. A la de la oficina se le
--     sigue restando en su pago, como hasta hoy.
--   * El recibo no se registra por días que ya están en una planilla diaria vigente.
--     Con los dos lados cerrados, la planilla diaria y el recibo no pagan el mismo día.
--     (En la oficina, el pago del sueldo y el recibo conviven, como desde la
--     20261214200000.)
--
-- Redefine cinco funciones con la guarda de su texto. Se puede repetir hasta que se
-- aplica la 20270107140000, que vuelve a cambiar una de ellas; después se detiene
-- sola y lo dice. No toca datos.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
do $$
declare
  conocidas constant jsonb := '{
    "planilla_diaria_pendiente()": ["034b17b758532f7ba939f738d90e28cb", "4c4d84bec5760e3ab374ddd7e41d8534"],
    "horas_extras_por_decidir()": ["82523d70672cf3a845b42ad4dd8fa2e7", "72485f29dd3c4a64f53e22f6f4127c04"],
    "rrhh_decidir_horas_extras(uuid,uuid,date,text)": ["aa2a7eaf34627a28cf63cdb32b7c7371", "5cf7a3206d030cb9c8a47706cc514a0d"],
    "descuentos_pendientes(date)": ["d67dab3833afe5de0eac7f1d9a4bab29", "2eb9cd13dcb56caa858eac1d44d6f469"],
    "rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text)": ["1c01f60ce225da016e82b60e9085e586", "e47a3bc4f418100b9c7b7909bde67cca"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if firma = 'planilla_diaria_pendiente()' and huella = '34bb0c58e097fb02d03bcecbf55e84a3' then
      raise exception 'Esta migración ya está aplicada, y la 20270107140000 encima: repetirla le quitaría a la planilla los domingos y feriados. No hay nada que hacer.';
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Qué días paga un recibo ------------------------------------------------------------------------
-- Una sola regla, en un solo sitio. Con la ficha marcada, todos: sus horas van en
-- su recibo. Y los días de cada recibo que no se anuló, también cuando la persona
-- deja de emitir: si no, al quitarle la marca, los meses que ya cobró por recibo
-- volvían enteros a la planilla.
create or replace function public.dias_que_paga_un_recibo()
returns table (trabajador_id uuid, desde date, hasta date)
language sql
stable
rows 50
set search_path to 'public'
as $$
  select f.trabajador_id, '-infinity'::date, 'infinity'::date from public.trabajador_rxh f where f.activo
  union all
  select x.trabajador_id, x.periodo_desde, x.periodo_hasta from public.rxh_personal x where x.anulado_en is null;
$$;
revoke all on function public.dias_que_paga_un_recibo() from public, anon, authenticated;
comment on function public.dias_que_paga_un_recibo() is
  'Los días que cada persona cobra con recibo por honorarios: todos con la ficha marcada, y los de sus recibos vigentes. Esos días no los paga ni les resta la planilla diaria.';

-- 2. La planilla diaria no los paga -----------------------------------------------------------------
-- Lo validado sin pagar, como se calculaba hasta hoy, con su nombre: de ahí sale lo
-- que paga la planilla y lo que queda fuera.
CREATE OR REPLACE FUNCTION public.planilla_diaria_validado_sin_pagar()
 RETURNS TABLE(trabajador_id uuid, fecha date, concepto text, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric, decision_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select j.trabajador_id, j.fecha, 'ORDINARIAS', j.ordinarias - j.ordinarias_en_planilla, 0::numeric, 0::numeric, null::uuid
    from public.jornadas_validadas() j
   where j.ordinarias - j.ordinarias_en_planilla > 0
  union all
  select x.trabajador_id, x.fecha, 'EXTRAS', x.horas, x.horas_tramo1, x.horas_tramo2, x.id
    from public.horas_extras_decisiones x
   where x.decision = 'PAGAR' and x.anulado_en is null
     and not exists (select 1 from public.planilla_diaria_detalle d
                       join public.planilla_diaria_personas pp on pp.id = d.persona_id
                       join public.planillas_diarias p on p.id = pp.planilla_id
                      where d.decision_id = x.id and p.anulado_en is null)
  union all
  -- Las horas de permiso justificadas con extras reservadas, a la hora ordinaria.
  select x.trabajador_id, x.fecha, 'PERMISO', x.por_pagar, 0::numeric, 0::numeric, null::uuid
    from public.permisos_por_dia() x
   where x.por_pagar > 0;
$function$;
revoke all on function public.planilla_diaria_validado_sin_pagar() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.planilla_diaria_pendiente()
 RETURNS TABLE(trabajador_id uuid, fecha date, concepto text, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric, decision_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- Lo que paga un recibo por honorarios no lo paga también la planilla diaria.
  select v.trabajador_id, v.fecha, v.concepto, v.horas, v.horas_tramo1, v.horas_tramo2, v.decision_id
    from public.planilla_diaria_validado_sin_pagar() v
   where not exists (select 1 from public.dias_que_paga_un_recibo() q
                      where q.trabajador_id = v.trabajador_id and v.fecha between q.desde and q.hasta);
$function$;
revoke all on function public.planilla_diaria_pendiente() from public, anon, authenticated;

-- A quién deja fuera, para decirlo en la pantalla: quien tiene la ficha marcada y
-- horas validadas que ningún recibo cargado cubre todavía. Cargado el recibo de
-- esos días, sale de la lista.
create or replace function public.planilla_diaria_fuera_por_recibo()
returns table (trabajador_id uuid, nombre text, horas numeric, desde date, hasta date)
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('planilla_diaria.preparar');
  return query
    select v.trabajador_id, t.nombres || ' ' || t.apellidos, sum(v.horas), min(v.fecha), max(v.fecha)
      from public.planilla_diaria_validado_sin_pagar() v
      join public.trabajador_rxh f on f.trabajador_id = v.trabajador_id and f.activo
      join public.trabajadores t on t.id = v.trabajador_id
     where not exists (select 1 from public.rxh_personal x
                        where x.trabajador_id = v.trabajador_id and x.anulado_en is null
                          and v.fecha between x.periodo_desde and x.periodo_hasta)
     group by v.trabajador_id, t.nombres, t.apellidos
     order by t.apellidos, t.nombres;
end;
$$;
revoke all on function public.planilla_diaria_fuera_por_recibo() from public, anon;
grant execute on function public.planilla_diaria_fuera_por_recibo() to authenticated;
comment on function public.planilla_diaria_fuera_por_recibo() is
  'Quién queda fuera de la planilla diaria porque cobra con recibo por honorarios, con las horas validadas que ningún recibo cubre todavía.';

-- 3. Sus horas extras: no se pagan en la planilla ---------------------------------------------------
-- La lista dice quién cobra con recibo (la pantalla no ofrece «Pagar») y deja fuera
-- los días que ya paga un recibo cargado. Cambia lo que devuelve, así que se suelta
-- y se crea de nuevo.
drop function if exists public.horas_extras_por_decidir();
create function public.horas_extras_por_decidir()
 RETURNS TABLE(trabajador_id uuid, nombre text, cargo text, fecha date, horas_del_dia numeric, extras numeric, por_decidir numeric, horas_tramo1 numeric, horas_tramo2 numeric, remuneracion_mensual numeric, cobra_con_recibo boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ve_sueldo boolean := public.es_admin() or public.tiene_permiso('planilla_diaria.preparar');
  v_tramo     numeric := coalesce((select g.horas_tramo1 from public.rrhh_regla_horas_extras g where g.id), 2);
begin
  if not (v_ve_sueldo or public.tiene_permiso('planilla_diaria.ver')) then
    raise exception 'No tiene permiso para consultar las horas extras.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select j.trabajador_id, t.nombres || ' ' || t.apellidos, t.cargo, j.fecha, j.horas, j.extras,
           j.extras - j.extras_decididas,
           least(j.extras - j.extras_decididas, greatest(v_tramo - j.extras_decididas, 0)),
           (j.extras - j.extras_decididas) - least(j.extras - j.extras_decididas, greatest(v_tramo - j.extras_decididas, 0)),
           case when v_ve_sueldo then r.remuneracion_mensual end,
           coalesce(f.activo, false)
      from public.jornadas_validadas() j
      join public.trabajadores t on t.id = j.trabajador_id
      left join public.trabajador_remuneraciones r on r.trabajador_id = j.trabajador_id
      left join public.trabajador_rxh f on f.trabajador_id = j.trabajador_id
     where j.extras - j.extras_decididas > 0
       -- El día que ya paga un recibo cargado no espera ninguna decisión.
       and not exists (select 1 from public.rxh_personal x
                        where x.trabajador_id = j.trabajador_id and x.anulado_en is null
                          and j.fecha between x.periodo_desde and x.periodo_hasta)
     order by j.fecha, t.apellidos, t.nombres;
end;
$function$;
revoke all on function public.horas_extras_por_decidir() from public, anon;
grant execute on function public.horas_extras_por_decidir() to authenticated;

CREATE OR REPLACE FUNCTION public.rrhh_decidir_horas_extras(p_id uuid, p_trabajador_id uuid, p_fecha date, p_decision text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_previo  public.horas_extras_decisiones%rowtype;
  v_j      record;
  v_tramo  numeric := coalesce((select g.horas_tramo1 from public.rrhh_regla_horas_extras g where g.id), 2);
  v_pend   numeric;
  v_t1     numeric;
  v_recibo text;
begin
  perform public.exigir_permiso_del_puesto('planilla_diaria.preparar');
  if p_id is null then
    raise exception 'Vuelve a cargar la pantalla de horas extras.' using errcode = 'check_violation';
  end if;
  -- Las horas no las escribe nadie: salen de lo que faltaba decidir ese día.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_previo from public.horas_extras_decisiones where id = p_id;
  if found then
    if v_previo.registrado_por is distinct from public.usuario_actual() then
      raise exception 'Esta decisión ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    -- Anulado después, lo repetido no lo revive ni dice que quedó como está.
    if v_previo.anulado_en is not null then
      raise exception 'Esta decisión ya quedó registrada la primera vez que la enviaste, y después se anuló: recarga la pantalla para ver cómo quedó.';
    end if;
    -- El mismo envío repetido devuelve lo que ya quedó. Con algo cambiado ya no
    -- es el mismo: el primero quedó y lo nuevo no se guarda.
    if v_previo.trabajador_id = p_trabajador_id and v_previo.fecha = p_fecha and v_previo.decision = p_decision then
      return p_id;
    end if;
    raise exception 'Esta decisión ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.';
  end if;
  if p_decision not in ('RESERVAR', 'PAGAR') then
    raise exception 'Elige si las horas extras se reservan o se pagan.' using errcode = 'check_violation';
  end if;
  -- Quien cobra con recibo por honorarios no sale en la planilla diaria: pagarlas
  -- ahí las dejaba decididas y sin planilla que las pague.
  select x.numero into v_recibo from public.rxh_personal x
   where x.trabajador_id = p_trabajador_id and x.anulado_en is null and p_fecha between x.periodo_desde and x.periodo_hasta
   limit 1;
  if found then
    raise exception 'Ese día ya lo paga su recibo por honorarios %: no hay horas extras por decidir. Recarga la pantalla.', v_recibo
      using errcode = 'check_violation';
  end if;
  if p_decision = 'PAGAR' and exists (select 1 from public.trabajador_rxh f where f.trabajador_id = p_trabajador_id and f.activo) then
    raise exception 'Esa persona cobra con recibo por honorarios: sus horas extras no salen en la planilla diaria. Súmalas al monto de su recibo, o resérvalas para sus permisos.'
      using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('extras:' || p_trabajador_id::text, 0));
  select * into v_j from public.jornadas_validadas() j where j.trabajador_id = p_trabajador_id and j.fecha = p_fecha;
  v_pend := coalesce(v_j.extras - v_j.extras_decididas, 0);
  if v_pend <= 0 then
    raise exception 'Esa persona no tiene horas extras por decidir ese día: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  v_t1 := least(v_pend, greatest(v_tramo - v_j.extras_decididas, 0));
  insert into public.horas_extras_decisiones (id, trabajador_id, fecha, horas, horas_tramo1, horas_tramo2, decision)
  values (p_id, p_trabajador_id, p_fecha, v_pend, v_t1, v_pend - v_t1, p_decision);
  return p_id;
end;
$function$;

-- 4. Lo que se resta por tardanzas y permisos -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.descuentos_pendientes(p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(trabajador_id uuid, concepto text, fecha date, horas numeric, tardanzas integer, porcentaje numeric, base numeric, monto numeric, detalle text, regla_cada integer, regla_porcentaje numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with lim as (
    select public.rrhh_descuentos_desde() as desde,
           (now() at time zone 'America/Lima')::date as hoy,
           least(coalesce(p_hasta, (now() at time zone 'America/Lima')::date), (now() at time zone 'America/Lima')::date) as hasta
  ), regla as (
    select greatest(coalesce((select g.tardanzas_por_descuento from public.rrhh_regla_tardanza g where g.id), 3), 1)::int as por,
           coalesce((select g.porcentaje_descuento from public.rrhh_regla_tardanza g where g.id), 5)::numeric as pct
  ), por_recibo as (
    -- A la gente de taller que cobra con recibo por honorarios la planilla diaria no
    -- le paga, así que tampoco le resta: con la ficha marcada, nada; dejada la marca,
    -- los días que pagó un recibo siguen fuera. A la oficina se le resta en su pago,
    -- como siempre.
    select d.trabajador_id, d.desde, d.hasta
      from public.dias_que_paga_un_recibo() d
      join public.trabajadores w on w.id = d.trabajador_id
     where w.planilla = 'TALLER'
  ), aplicado as (
    select v.trabajador_id, v.concepto, v.fecha, sum(v.monto) as monto, sum(coalesce(v.horas, 0)) as horas,
           (array_agg(v.base order by v.creado_en, v.id))[1] as base,
           (array_agg(v.regla_cada order by v.creado_en, v.id) filter (where v.regla_cada is not null))[1] as regla_cada,
           (array_agg(v.regla_porcentaje order by v.creado_en, v.id) filter (where v.regla_porcentaje is not null))[1] as regla_porcentaje
      from public.descuentos_vigentes() v
     group by v.trabajador_id, v.concepto, v.fecha
  ), marcas as (
    -- Las tardanzas de cada mes se cuentan hasta hoy aunque el pago cubra menos
    -- días: un pago de la primera quincena registrado tarde no devuelve lo que
    -- otro pago ya restó por las del mes entero.
    select a.trabajador_id, date_trunc('month', a.fecha)::date as mes, (count(*) filter (where a.es_tardanza))::int as veces
      from public.asistencias a
      cross join lim
     where a.tipo = 'INGRESO' and a.anulado_en is null
       and a.fecha >= lim.desde and a.fecha <= lim.hoy
       and a.fecha < (date_trunc('month', lim.hasta) + interval '1 month')::date
       and not exists (select 1 from por_recibo q where q.trabajador_id = a.trabajador_id and a.fecha between q.desde and q.hasta)
     group by a.trabajador_id, date_trunc('month', a.fecha)
  ), mes as (
    select coalesce(m.trabajador_id, ap.trabajador_id) as trabajador_id, coalesce(m.mes, ap.fecha) as mes,
           coalesce(m.veces, 0) as veces, coalesce(ap.monto, 0) as aplicado, ap.base as base_aplicada,
           ap.regla_cada, ap.regla_porcentaje
      from marcas m
      full join (select x.* from aplicado x cross join lim where x.concepto = 'TARDANZAS' and x.fecha <= lim.hasta) ap
        on ap.trabajador_id = m.trabajador_id and ap.fecha = m.mes
  ), tardanza as (
    -- La regla de un mes es la de la primera vez que se restó; si nunca se restó, la de hoy.
    select t.trabajador_id, t.mes, t.veces,
           least((t.veces / coalesce(t.regla_cada, r.por)) * coalesce(t.regla_porcentaje, r.pct), 100) as pct,
           coalesce(t.base_aplicada, w.remuneracion_mensual) as base, t.aplicado,
           coalesce(t.regla_cada, r.por) as regla_cada, coalesce(t.regla_porcentaje, r.pct) as regla_porcentaje
      from mes t
      cross join regla r
      left join public.trabajador_remuneraciones w on w.trabajador_id = t.trabajador_id
  ), tardanza_monto as (
    select t.*, round(t.base * t.pct / 100, 2) - t.aplicado as falta from tardanza t where t.base is not null
  ), permiso as (
    select x.trabajador_id, x.fecha, x.taller, x.a_descontar, coalesce(ap.base, w.remuneracion_mensual) as base,
           coalesce(ap.monto, 0) as aplicado, coalesce(ap.horas, 0) as horas_aplicadas
      from public.permisos_por_dia() x
      cross join lim
      left join aplicado ap on ap.trabajador_id = x.trabajador_id and ap.concepto = 'PERMISO' and ap.fecha = x.fecha
      left join public.trabajador_remuneraciones w on w.trabajador_id = x.trabajador_id
     where x.fecha <= lim.hasta
       and not exists (select 1 from por_recibo q where q.trabajador_id = x.trabajador_id and x.fecha between q.desde and q.hasta)
  ), permiso_monto as (
    select p.*, round(p.a_descontar * round(p.base / 240, 4), 2) - p.aplicado as falta from permiso p where p.base is not null
  )
  select t.trabajador_id, 'TARDANZAS'::text, t.mes, null::numeric, t.veces, t.pct, t.base, t.falta,
         case when t.falta > 0
              then t.veces || case when t.veces = 1 then ' tardanza' else ' tardanzas' end || ' en ' || public.mes_en_texto(t.mes)
                   || ': ' || rtrim(rtrim(to_char(t.pct, 'FM990.00'), '0'), '.') || ' % de la remuneración'
                   || case when t.aplicado > 0 then ' (ya se restaron S/ ' || to_char(t.aplicado, 'FM999G999G990D00') || ')' else '' end
              else 'Se devuelve lo restado de más por las tardanzas de ' || public.mes_en_texto(t.mes) || ': ahora son ' || t.veces
         end,
         t.regla_cada, t.regla_porcentaje
    from tardanza_monto t
   where t.falta <> 0
     -- Con la ficha marcada tampoco se devuelve: ya no hay planilla que lo haga.
     and not exists (select 1 from por_recibo q where q.trabajador_id = t.trabajador_id and q.desde = '-infinity')
  union all
  select p.trabajador_id, 'PERMISO'::text, p.fecha, p.a_descontar - p.horas_aplicadas, null::integer, null::numeric, p.base, p.falta,
         case when p.falta > 0
              then 'Permiso del ' || to_char(p.fecha, 'DD/MM/YYYY') || ': ' || public.horas_en_texto(p.a_descontar - p.horas_aplicadas)
                   || case when p.taller then ' de permiso que el reporte contó como trabajadas' else ' sin justificar' end
              else 'Se devuelve lo descontado por el permiso del ' || to_char(p.fecha, 'DD/MM/YYYY')
         end,
         null::integer, null::numeric
    from permiso_monto p
   where p.falta <> 0
$function$;

-- 5. Las horas extras que el recibo todavía no suma -------------------------------------------------
-- Para decirlas al cargar el recibo: cargado, sus días quedan cubiertos y esas horas
-- dejan de esperar en Horas extras. Cuenta las que nadie decidió y las que se
-- mandaron a pagar antes de marcar la ficha y ninguna planilla pagó. Contabilidad,
-- que carga el recibo que falta, ve las horas; lo que valen sale de la remuneración
-- y solo lo ve quien prepara la planilla.
create or replace function public.rxh_personal_extras_sin_sumar()
returns table (trabajador_id uuid, fecha date, horas numeric, monto numeric)
language plpgsql
stable security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_ve_sueldo boolean := public.es_admin() or public.tiene_permiso('planilla_diaria.preparar');
  v_tramo     numeric := 2;
  v_recargo1  numeric := 25;
  v_recargo2  numeric := 35;
begin
  if not (public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('contabilidad.cargar_rxh')) then
    raise exception 'No tienes permiso para cargar recibos por honorarios del personal.' using errcode = 'insufficient_privilege';
  end if;
  select g.horas_tramo1, g.recargo_tramo1, g.recargo_tramo2 into v_tramo, v_recargo1, v_recargo2
    from public.rrhh_regla_horas_extras g where g.id;
  return query
    with sin_sumar as (
      select j.trabajador_id, j.fecha, j.extras - j.extras_decididas as horas,
             least(j.extras - j.extras_decididas, greatest(v_tramo - j.extras_decididas, 0)) as tramo1
        from public.jornadas_validadas() j
       where j.extras - j.extras_decididas > 0
      union all
      select v.trabajador_id, v.fecha, v.horas, v.horas_tramo1
        from public.planilla_diaria_validado_sin_pagar() v
       where v.concepto = 'EXTRAS'
    )
    select s.trabajador_id, s.fecha, sum(s.horas),
           case when v_ve_sueldo then
             sum(round(round(w.remuneracion_mensual / 240, 4)
                       * (s.tramo1 * (1 + v_recargo1 / 100) + (s.horas - s.tramo1) * (1 + v_recargo2 / 100)), 2)) end
      from sin_sumar s
      join public.trabajador_rxh f on f.trabajador_id = s.trabajador_id and f.activo
      left join public.trabajador_remuneraciones w on w.trabajador_id = s.trabajador_id
     where not exists (select 1 from public.rxh_personal x
                        where x.trabajador_id = s.trabajador_id and x.anulado_en is null
                          and s.fecha between x.periodo_desde and x.periodo_hasta)
     group by s.trabajador_id, s.fecha
     order by s.fecha;
end;
$$;
revoke all on function public.rxh_personal_extras_sin_sumar() from public, anon;
grant execute on function public.rxh_personal_extras_sin_sumar() to authenticated;
comment on function public.rxh_personal_extras_sin_sumar() is
  'Las horas extras de quien cobra con recibo por honorarios que ningún recibo cubre y nadie reservó, por día, para decirlas al cargarlo. El monto, solo a quien prepara la planilla.';

-- 6. El recibo no paga lo que ya está en una planilla -----------------------------------------------
CREATE OR REPLACE FUNCTION public.rrhh_registrar_rxh_personal(p_id uuid, p_trabajador_id uuid, p_numero text, p_fecha_emision date, p_periodo_desde date, p_periodo_hasta date, p_monto_bruto numeric, p_retencion boolean, p_concepto text, p_ruta text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_numero  text := upper(regexp_replace(coalesce(p_numero, ''), '\s', '', 'g'));
  v_conc    text := nullif(btrim(coalesce(p_concepto, '')), '');
  v_ficha   public.trabajador_rxh%rowtype;
  v_ya      public.rxh_personal%rowtype;
  v_choca   public.rxh_personal%rowtype;
  v_obj     storage.objects%rowtype;
  v_nombre  text;
  v_planilla record;
begin
  perform public.exigir_carga_de_rxh_personal();
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del recibo.' using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo, quién lo anotó y lo que dice; otro envío con el mismo id, no.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_ya from public.rxh_personal where id = p_id;
  if found then
    if v_ya.registrado_por is distinct from v_yo then
      raise exception 'Ese recibo ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_ya.anulado_en is not null then
      raise exception 'Este recibo se cargó y después se anuló: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    if v_ya.archivo_ruta = p_ruta and v_ya.trabajador_id = p_trabajador_id
       and v_ya.numero = v_numero and v_ya.fecha_emision = p_fecha_emision and v_ya.monto_bruto = p_monto_bruto
       and v_ya.periodo_desde = p_periodo_desde and v_ya.periodo_hasta = p_periodo_hasta
       and v_ya.retencion_porcentaje = (case when p_retencion then 8 else 0 end)
       and v_ya.concepto is not distinct from v_conc then
      return p_id;
    end if;
    raise exception 'Este recibo ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;

  select * into v_ficha from public.trabajador_rxh where trabajador_id = p_trabajador_id for update;
  v_nombre := public.rxh_nombre_de(p_trabajador_id);
  if v_nombre is null then
    raise exception 'Esa persona no está en el personal: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_ficha.trabajador_id is null or not v_ficha.activo then
    raise exception '% no está marcada en su ficha como quien emite recibos por honorarios: márcalo en su ficha, con su monto fijo.', v_nombre
      using errcode = 'check_violation';
  end if;
  if v_numero !~ '^[A-Z0-9]{1,4}-[0-9]{1,8}$' then
    raise exception 'Escribe el número del recibo como sale en él: la serie, un guion y el número (E001-123).' using errcode = 'check_violation';
  end if;
  if p_fecha_emision is null or p_fecha_emision > v_hoy then
    raise exception 'Pon la fecha de emisión del recibo, hasta hoy.' using errcode = 'check_violation';
  end if;
  if p_periodo_desde is null or p_periodo_hasta is null or p_periodo_hasta < p_periodo_desde then
    raise exception 'Pon desde qué día y hasta qué día paga el recibo.' using errcode = 'check_violation';
  end if;
  if p_periodo_hasta - p_periodo_desde > 62 then
    raise exception 'El periodo de un recibo va hasta dos meses: revisa las fechas.' using errcode = 'check_violation';
  end if;
  if p_monto_bruto is null or p_monto_bruto <= 0 or p_monto_bruto > 100000 or p_monto_bruto <> round(p_monto_bruto, 2) then
    raise exception 'Escribe el monto del recibo, en soles y mayor que cero, como dice el recibo.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_conc, '')) > 300 then
    raise exception 'El concepto pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rxh_personal where numero = v_numero and ruc = v_ficha.ruc and anulado_en is null) then
    raise exception 'El recibo % de % ya está cargado.', v_numero, v_nombre using errcode = 'unique_violation';
  end if;
  -- El mismo periodo no se paga dos veces.
  select * into v_choca from public.rxh_personal
   where trabajador_id = p_trabajador_id and anulado_en is null
     and daterange(periodo_desde, periodo_hasta, '[]') && daterange(p_periodo_desde, p_periodo_hasta, '[]')
   order by periodo_desde limit 1;
  if found then
    raise exception '% ya tiene el recibo % por los días del % al %: si este lo reemplaza, anula aquel con su motivo.',
      v_nombre, v_choca.numero, to_char(v_choca.periodo_desde, 'DD/MM/YYYY'), to_char(v_choca.periodo_hasta, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  -- Ni lo que ya le paga la planilla diaria, pagada o por pagar. Con su misma
  -- llave: una planilla que se está enviando a la vez se espera y se ve.
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  select p.numero, min(d.fecha) as desde, max(d.fecha) as hasta into v_planilla
    from public.planilla_diaria_detalle d
    join public.planilla_diaria_personas pp on pp.id = d.persona_id
    join public.planillas_diarias p on p.id = pp.planilla_id
   where d.trabajador_id = p_trabajador_id and p.anulado_en is null
     and d.fecha between p_periodo_desde and p_periodo_hasta
   group by p.id, p.numero order by max(d.fecha) desc limit 1;
  if found then
    raise exception '% ya cobra % en la planilla diaria %: el recibo no paga los mismos días. Pon un periodo que no los incluya o, si esa planilla está mal, que se anule antes.',
      v_nombre,
      case when v_planilla.desde = v_planilla.hasta then 'el ' || to_char(v_planilla.desde, 'DD/MM/YYYY')
           else 'días del ' || to_char(v_planilla.desde, 'DD/MM/YYYY') || ' al ' || to_char(v_planilla.hasta, 'DD/MM/YYYY') end,
      v_planilla.numero using errcode = 'check_violation';
  end if;
  v_obj := public.rxh_personal_archivo(p_trabajador_id, p_ruta);

  insert into public.rxh_personal (id, trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, concepto,
                                   monto_fijo, monto_bruto, retencion_porcentaje, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_trabajador_id, v_nombre, v_ficha.ruc, v_numero, p_fecha_emision, p_periodo_desde, p_periodo_hasta, v_conc,
          v_ficha.monto_fijo, p_monto_bruto, case when p_retencion then 8 else 0 end, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);

  perform public.notificar_a_permiso('rrhh.aprobar_rxh', 'Recibo por honorarios por aprobar: ' || v_nombre,
    'Recibo ' || v_numero || ' por S/ ' || to_char(p_monto_bruto, 'FM999G999G990D00')
      || case when p_monto_bruto <> v_ficha.monto_fijo
              then ' (su monto fijo es S/ ' || to_char(v_ficha.monto_fijo, 'FM999G999G990D00') || ')' else ', su monto fijo' end
      || '. Tesorería lo paga cuando lo apruebes.',
    '/rrhh/recibos-por-honorarios?ver=por-aprobar', 'rxh_personal', p_id, v_yo);
  return p_id;
end;
$function$;
