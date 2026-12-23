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
--     a quién deja fuera y con cuántas horas (`planilla_diaria_fuera_por_recibo`, en
--     la 20270107140000, con sus domingos).
--   * Nada se le resta por tardanzas ni permisos, sea del taller o de la oficina: no
--     tiene planilla que lo reste, y el pago de la oficina de quien cobra con recibo
--     se registra solo para el costeo.
--   * Sus horas extras no se pagan en la planilla, y lo que la planilla le restó de
--     más antes de pasar al recibo ya no se lo devuelve ninguna: las dos cosas se
--     suman al monto de su recibo. Al cargarlo, la ventana las lista
--     (`rxh_personal_por_sumar`) y quien lo carga dice si el monto ya las lleva. Queda
--     anotado con el número del recibo: dejan de esperar, la planilla no las vuelve a
--     pagar si la persona deja de emitir, y si el recibo se anula vuelven a esperar.
--   * El recibo no se registra por días que ya están en una planilla diaria vigente.
--     Con los dos lados cerrados, la planilla diaria y el recibo no pagan el mismo día.
--     (En la oficina, el pago del sueldo y el recibo conviven, como desde la
--     20261214200000.)
--
-- Redefine siete funciones con la guarda de su texto. Se puede repetir hasta que se
-- aplica la 20270107140000, que vuelve a cambiar una de ellas; después se detiene
-- sola y lo dice. No toca datos.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
do $$
declare
  conocidas constant jsonb := '{
    "planilla_diaria_pendiente()": ["034b17b758532f7ba939f738d90e28cb", "12bd6f4a8f1044b1c64ac8c2e679e345"],
    "horas_extras_por_decidir()": ["82523d70672cf3a845b42ad4dd8fa2e7", "729722492f0208486ff1a5ef437e5fa4"],
    "rrhh_decidir_horas_extras(uuid,uuid,date,text)": ["aa2a7eaf34627a28cf63cdb32b7c7371", "91be9a5b207ad2c937a964dd8c68c6d3"],
    "rrhh_descuentos_de_tardanzas(date)": ["518d7e4fc3e1521d118d8435886c41bd", "c1283d438c8abd7baa16e9c8efd98068"],
    "descuentos_vigentes()": ["ac03c932a76b9e08d4cdb0d1211fac82", "dae0d6497182a6a2473193febb72e8e6"],
    "descuentos_pendientes(date)": ["d67dab3833afe5de0eac7f1d9a4bab29", "6faa090a12c059a55cfcd3d51665f14f"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if firma = 'planilla_diaria_pendiente()' and to_regprocedure('public.descansos_sin_pagar(boolean)') is not null then
      raise exception 'Esta migración ya está aplicada, y la 20270107140000 encima: repetirla le quitaría a la planilla los domingos y feriados. No hay nada que hacer.';
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
  -- El registro del recibo recibe un dato más (sección 6): el de antes queda como envoltorio.
  select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p
   where p.oid = to_regprocedure('public.rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text)');
  if huella is distinct from '1c01f60ce225da016e82b60e9085e586' and to_regprocedure('public.rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text,text[])') is null then
    raise exception 'La función rrhh_registrar_rxh_personal no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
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

-- Lo que un recibo suma además del periodo que paga queda anotado con su número: sus
-- horas extras, como una decisión de pagarlas en ese recibo, y lo que se le devuelve,
-- como un descuento en negativo. Las dos cuentan mientras el recibo no se anule.
alter table public.horas_extras_decisiones
  add column if not exists rxh_personal_id uuid references public.rxh_personal (id) on delete restrict;
alter table public.descuentos_del_pago
  add column if not exists rxh_personal_id uuid references public.rxh_personal (id) on delete restrict;
comment on column public.horas_extras_decisiones.rxh_personal_id is
  'El recibo por honorarios que paga estas horas. Si ese recibo se anula, vuelven a esperar.';
comment on column public.descuentos_del_pago.rxh_personal_id is
  'El recibo por honorarios que devuelve lo que la planilla o el pago de la oficina le restó de más. Siempre en negativo.';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.horas_extras_decisiones'::regclass and conname = 'ck_horas_extras_en_su_recibo') then
    alter table public.horas_extras_decisiones add constraint ck_horas_extras_en_su_recibo check (rxh_personal_id is null or decision = 'PAGAR');
  end if;
end $$;
alter table public.descuentos_del_pago drop constraint if exists ck_descuento_del_pago;
alter table public.descuentos_del_pago add constraint ck_descuento_del_pago check (
  concepto in ('TARDANZAS', 'PERMISO') and monto <> 0 and base > 0 and char_length(btrim(detalle)) between 5 and 300
  and num_nonnulls(planilla_persona_id, oficina_pago_id, rxh_personal_id) = 1
  and (rxh_personal_id is null or monto < 0)
  and (concepto <> 'TARDANZAS' or fecha = date_trunc('month', fecha)::date)
);
alter policy ver_descuentos_del_pago on public.descuentos_del_pago using (
  (select public.es_admin())
  or (planilla_persona_id is not null and (select public.puede_ver_planilla_diaria()))
  or ((oficina_pago_id is not null or rxh_personal_id is not null) and (select public.tiene_permiso('rrhh.personal')))
);

CREATE OR REPLACE FUNCTION public.descuentos_vigentes()
 RETURNS SETOF descuentos_del_pago
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select d.*
    from public.descuentos_del_pago d
   where (d.planilla_persona_id is not null
          and exists (select 1 from public.planilla_diaria_personas pp
                        join public.planillas_diarias p on p.id = pp.planilla_id
                       where pp.id = d.planilla_persona_id and p.anulado_en is null))
      or (d.oficina_pago_id is not null
          and exists (select 1 from public.oficina_pagos o where o.id = d.oficina_pago_id and o.anulado_en is null))
      or (d.rxh_personal_id is not null
          and exists (select 1 from public.rxh_personal x where x.id = d.rxh_personal_id and x.anulado_en is null))
$function$;
comment on function public.descuentos_vigentes() is
  'Lo que la planilla diaria o los pagos de la oficina restaron o devolvieron, y lo que devolvió el recibo por honorarios que lo sumó, sin lo de una planilla, un pago o un recibo anulado. No pide permiso: la llaman los cálculos de abajo.';
revoke all on function public.descuentos_vigentes() from public, anon, authenticated;

-- Lo anotado en un recibo vigente se suelta anulando el recibo, no la decisión.
create or replace function public.fn_horas_extras_en_su_recibo()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_numero text;
begin
  select x.numero into v_numero from public.rxh_personal x where x.id = old.rxh_personal_id and x.anulado_en is null;
  if found then
    raise exception 'Esas horas extras ya van en su recibo por honorarios %: si no las lleva, anula el recibo.', v_numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_horas_extras_en_su_recibo() from public, anon, authenticated;
create or replace trigger trg_horas_extras_en_su_recibo
  before update of anulado_en on public.horas_extras_decisiones
  for each row when (old.rxh_personal_id is not null and new.anulado_en is not null)
  execute function public.fn_horas_extras_en_su_recibo();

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
     and not exists (select 1 from public.rxh_personal r where r.id = x.rxh_personal_id and r.anulado_en is null)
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
  -- Lo que paga un recibo por honorarios no lo paga también la planilla diaria. Las
  -- extras no van por día: las paga el recibo que dice que las suma, y mientras cobre
  -- así esperan a uno.
  select v.trabajador_id, v.fecha, v.concepto, v.horas, v.horas_tramo1, v.horas_tramo2, v.decision_id
    from public.planilla_diaria_validado_sin_pagar() v
   where not exists (select 1 from public.dias_que_paga_un_recibo() q
                      where q.trabajador_id = v.trabajador_id
                        and case when v.concepto = 'EXTRAS' then q.desde = '-infinity' else v.fecha between q.desde and q.hasta end);
$function$;
revoke all on function public.planilla_diaria_pendiente() from public, anon, authenticated;

-- 3. Sus horas extras: no se pagan en la planilla ---------------------------------------------------
-- La lista dice quién cobra con recibo: la pantalla no ofrece «Pagar». Cambia lo que
-- devuelve, así que se suelta y se crea de nuevo.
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
-- La cuenta de siempre, con dos salidas: lo que resta o devuelve el próximo pago
-- (`descuentos_pendientes`) y, de quien cobra con recibo, lo que se le restó de más
-- cuando cobraba por la planilla y le toca a su recibo (sección 5).
create or replace function public.descuentos_sin_aplicar(p_hasta date)
 RETURNS TABLE(trabajador_id uuid, concepto text, fecha date, horas numeric, tardanzas integer, porcentaje numeric, base numeric, monto numeric, detalle text, regla_cada integer, regla_porcentaje numeric, en_su_recibo boolean)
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
  ), ficha as (
    -- Quien cobra con recibo no tiene planilla ni pago que le reste: solo se le devuelve.
    select f.trabajador_id from public.trabajador_rxh f where f.activo
  ), recibo as (
    -- Los días que pagó un recibo quedan fuera, también si después deja de emitir.
    select x.trabajador_id, x.periodo_desde as desde, x.periodo_hasta as hasta from public.rxh_personal x where x.anulado_en is null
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
       and not exists (select 1 from recibo q where q.trabajador_id = a.trabajador_id and a.fecha between q.desde and q.hasta)
       -- De quien hoy cobra con recibo, las de los días que le pagó la planilla o la oficina.
       and (a.trabajador_id not in (select f.trabajador_id from ficha f)
            or exists (select 1 from public.planilla_diaria_detalle d
                         join public.planilla_diaria_personas pp on pp.id = d.persona_id
                         join public.planillas_diarias p on p.id = pp.planilla_id
                        where d.trabajador_id = a.trabajador_id and d.fecha = a.fecha and p.anulado_en is null)
            or exists (select 1 from public.oficina_pagos o
                        where o.trabajador_id = a.trabajador_id and o.anulado_en is null and a.fecha between o.desde and o.hasta))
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
         t.regla_cada, t.regla_porcentaje, f.trabajador_id is not null
    from tardanza_monto t
    left join ficha f on f.trabajador_id = t.trabajador_id
   where t.falta <> 0 and (f.trabajador_id is null or t.falta < 0)
  union all
  select p.trabajador_id, 'PERMISO'::text, p.fecha, p.a_descontar - p.horas_aplicadas, null::integer, null::numeric, p.base, p.falta,
         case when p.falta > 0
              then 'Permiso del ' || to_char(p.fecha, 'DD/MM/YYYY') || ': ' || public.horas_en_texto(p.a_descontar - p.horas_aplicadas)
                   || case when p.taller then ' de permiso que el reporte contó como trabajadas' else ' sin justificar' end
              else 'Se devuelve lo descontado por el permiso del ' || to_char(p.fecha, 'DD/MM/YYYY')
         end,
         null::integer, null::numeric, f.trabajador_id is not null
    from permiso_monto p
    left join ficha f on f.trabajador_id = p.trabajador_id
   -- El permiso de un día que paga un recibo no se resta; lo que ya se restó por uno que se
   -- anuló sí se devuelve, aunque un recibo cubra ese día.
   where p.falta < 0
      or (p.falta > 0 and f.trabajador_id is null
          and not exists (select 1 from recibo q where q.trabajador_id = p.trabajador_id and p.fecha between q.desde and q.hasta))
$function$;
revoke all on function public.descuentos_sin_aplicar(date) from public, anon, authenticated;
comment on function public.descuentos_sin_aplicar(date) is
  'Lo que falta restar o devolver a cada persona hasta p_hasta. en_su_recibo: cobra con recibo por honorarios, y es lo que se le devuelve sumándolo a él. No pide permiso: la llaman descuentos_pendientes y lo_que_suma_el_recibo.';

CREATE OR REPLACE FUNCTION public.descuentos_pendientes(p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(trabajador_id uuid, concepto text, fecha date, horas numeric, tardanzas integer, porcentaje numeric, base numeric, monto numeric, detalle text, regla_cada integer, regla_porcentaje numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- A quien cobra con recibo, sea del taller o de la oficina, ningún pago le resta ni le devuelve.
  select d.trabajador_id, d.concepto, d.fecha, d.horas, d.tardanzas, d.porcentaje, d.base, d.monto, d.detalle, d.regla_cada, d.regla_porcentaje
    from public.descuentos_sin_aplicar(p_hasta) d
   where not d.en_su_recibo
$function$;

-- La página de Tardanzas nombra dónde se restó o se devolvió: también el recibo.
CREATE OR REPLACE FUNCTION public.rrhh_descuentos_de_tardanzas(p_mes date)
 RETURNS TABLE(trabajador_id uuid, descontado numeric, por_descontar numeric, documentos text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_mes date := date_trunc('month', p_mes)::date;
begin
  if not (public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('planilla_diaria.preparar')) then
    raise exception 'No tienes permiso para consultar los descuentos del personal.' using errcode = 'insufficient_privilege';
  end if;
  if p_mes is null then
    raise exception 'Elige el mes.' using errcode = 'check_violation';
  end if;
  return query
    with ap as (
      select v.trabajador_id, sum(v.monto) as monto,
             string_agg(distinct coalesce(p.numero, 'pago de la oficina del ' || to_char(o.desde, 'DD/MM') || ' al ' || to_char(o.hasta, 'DD/MM'),
                                          'recibo ' || x.numero), ', ') as documentos
        from public.descuentos_vigentes() v
        left join public.planilla_diaria_personas pp on pp.id = v.planilla_persona_id
        left join public.planillas_diarias p on p.id = pp.planilla_id
        left join public.oficina_pagos o on o.id = v.oficina_pago_id
        left join public.rxh_personal x on x.id = v.rxh_personal_id
       where v.concepto = 'TARDANZAS' and v.fecha = v_mes
       group by v.trabajador_id
    ), pend as (
      select d.trabajador_id, d.monto from public.descuentos_pendientes(null) d
       where d.concepto = 'TARDANZAS' and d.fecha = v_mes
    )
    select coalesce(a.trabajador_id, x.trabajador_id), coalesce(a.monto, 0), coalesce(x.monto, 0), a.documentos
      from ap a
      full join pend x on x.trabajador_id = a.trabajador_id;
end;
$function$;

comment on function public.descuentos_pendientes(date) is
  'Lo que falta restar (o devolver, en negativo) a cada persona hasta p_hasta por las tardanzas de cada mes y los permisos descontados: lo aplican la planilla diaria y los pagos de la oficina. Sin quien cobra con recibo por honorarios: lo que se le devuelve va en su recibo (rxh_personal_por_sumar). No pide permiso.';
comment on function public.rrhh_descuentos_de_tardanzas(date) is
  'Lo que ya se le restó a cada persona por las tardanzas de un mes, neto de lo devuelto, y lo que falta restar o devolver, con en qué planilla diaria, pago de la oficina o recibo por honorarios. Exige rrhh.personal o planilla_diaria.preparar.';

-- 5. Lo que su recibo tiene que sumar ----------------------------------------------------------------
-- Las horas extras que nadie reservó ni pagó, y lo que la planilla (o un pago de la
-- oficina) le restó de más antes de que cobrara con recibo.
create or replace function public.lo_que_suma_el_recibo()
returns table (trabajador_id uuid, concepto text, fecha date, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric,
               decision_id uuid, monto numeric, base numeric, detalle text, regla_cada integer, regla_porcentaje numeric)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_tramo    numeric := 2;
  v_recargo1 numeric := 25;
  v_recargo2 numeric := 35;
begin
  select g.horas_tramo1, g.recargo_tramo1, g.recargo_tramo2 into v_tramo, v_recargo1, v_recargo2
    from public.rrhh_regla_horas_extras g where g.id;
  return query
    with extras as (
      -- Sin decidir, y las que se mandaron a pagar antes de marcar la ficha y ninguna planilla pagó.
      select j.trabajador_id, j.fecha, j.extras - j.extras_decididas as horas,
             least(j.extras - j.extras_decididas, greatest(v_tramo - j.extras_decididas, 0)) as tramo1, null::uuid as decision_id
        from public.jornadas_validadas() j
       where j.extras - j.extras_decididas > 0
      union all
      select v.trabajador_id, v.fecha, v.horas, v.horas_tramo1, v.decision_id
        from public.planilla_diaria_validado_sin_pagar() v
       where v.concepto = 'EXTRAS'
    )
    select e.trabajador_id, 'EXTRAS'::text, e.fecha, e.horas, e.tramo1, e.horas - e.tramo1, e.decision_id,
           round(round(w.remuneracion_mensual / 240, 4)
                 * (e.tramo1 * (1 + v_recargo1 / 100) + (e.horas - e.tramo1) * (1 + v_recargo2 / 100)), 2),
           w.remuneracion_mensual, public.horas_en_texto(e.horas) || ' extras del ' || to_char(e.fecha, 'DD/MM/YYYY'), null::integer, null::numeric
      from extras e
      join public.trabajador_rxh f on f.trabajador_id = e.trabajador_id and f.activo
      left join public.trabajador_remuneraciones w on w.trabajador_id = e.trabajador_id
    union all
    select d.trabajador_id, d.concepto, d.fecha, d.horas, null::numeric, null::numeric, null::uuid, -d.monto, d.base,
           d.detalle, d.regla_cada, d.regla_porcentaje
      from public.descuentos_sin_aplicar(null) d
     where d.en_su_recibo;
end;
$$;
revoke all on function public.lo_que_suma_el_recibo() from public, anon, authenticated;

-- Para la ventana que carga el recibo. Contabilidad, que carga el que falta, ve qué hay
-- por sumar; cuánto vale sale de la remuneración y solo lo ve quien prepara la
-- planilla. `clave` es lo que la ventana manda de vuelta: dice qué vio quien lo cargó,
-- también cuántas tardanzas quedaban.
create or replace function public.rxh_personal_por_sumar()
returns table (trabajador_id uuid, concepto text, fecha date, horas numeric, monto numeric, detalle text, clave text)
language plpgsql
stable security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_ve_sueldo boolean := public.es_admin() or public.tiene_permiso('planilla_diaria.preparar');
begin
  if not (public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('contabilidad.cargar_rxh')) then
    raise exception 'No tienes permiso para cargar recibos por honorarios del personal.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.trabajador_id, s.concepto, s.fecha, case when s.concepto = 'EXTRAS' then s.horas end, case when v_ve_sueldo then s.monto end, s.detalle,
           concat_ws(' ', s.concepto, s.fecha, trim_scale(s.horas), s.decision_id, case when v_ve_sueldo then trim_scale(s.monto) end,
                     case when s.concepto = 'TARDANZAS' then s.detalle end)
      from public.lo_que_suma_el_recibo() s
     order by s.fecha, s.concepto;
end;
$$;
revoke all on function public.rxh_personal_por_sumar() from public, anon;
grant execute on function public.rxh_personal_por_sumar() to authenticated;
comment on function public.rxh_personal_por_sumar() is
  'Lo que hay por sumar al recibo por honorarios de cada persona que cobra así: sus horas extras sin reservar ni pagar y lo que se le restó de más cuando cobraba por la planilla. El monto, solo a quien prepara la planilla.';

-- 6. El recibo no paga lo que ya está en una planilla, y anota lo que suma ------------------------
-- `p_suma`: las claves de lo que el monto ya lleva (`rxh_personal_por_sumar`), o vacío si
-- no lleva nada de eso.
CREATE OR REPLACE FUNCTION public.rrhh_registrar_rxh_personal(p_id uuid, p_trabajador_id uuid, p_numero text, p_fecha_emision date, p_periodo_desde date, p_periodo_hasta date, p_monto_bruto numeric, p_retencion boolean, p_concepto text, p_ruta text, p_suma text[])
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
  v_suma    boolean := cardinality(coalesce(p_suma, '{}')) > 0;
  v_lo      jsonb;
  v_oficina record;
  v_s       record;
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
       and v_ya.concepto is not distinct from v_conc
       and v_suma = (exists (select 1 from public.horas_extras_decisiones h where h.rxh_personal_id = p_id)
                     or exists (select 1 from public.descuentos_del_pago d where d.rxh_personal_id = p_id)) then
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
  -- Con el fijo tal cual, lo marcado quedaba como pagado y nadie lo cobraba.
  if v_suma and p_monto_bruto = v_ficha.monto_fijo then
    raise exception 'El monto es solo su fijo: no lleva lo que marcaste que suma. Escribe el monto que dice el recibo o quita la marca.'
      using errcode = 'check_violation';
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
  -- Ni lo que ya le paga la planilla diaria, pagada o por pagar (las extras no: van
  -- aparte de su día). Con su misma llave: una planilla que se está enviando a la vez se
  -- espera y se ve.
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  select p.numero, min(d.fecha) as desde, max(d.fecha) as hasta into v_planilla
    from public.planilla_diaria_detalle d
    join public.planilla_diaria_personas pp on pp.id = d.persona_id
    join public.planillas_diarias p on p.id = pp.planilla_id
   where d.trabajador_id = p_trabajador_id and p.anulado_en is null and d.concepto <> 'EXTRAS'
     and d.fecha between p_periodo_desde and p_periodo_hasta
   group by p.id, p.numero order by max(d.fecha) desc limit 1;
  if found then
    raise exception '% ya cobra % en la planilla diaria %: el recibo no paga los mismos días. Pon un periodo que no los incluya o, si esa planilla está mal, que se anule antes.',
      v_nombre,
      case when v_planilla.desde = v_planilla.hasta then 'el ' || to_char(v_planilla.desde, 'DD/MM/YYYY')
           else 'días del ' || to_char(v_planilla.desde, 'DD/MM/YYYY') || ' al ' || to_char(v_planilla.hasta, 'DD/MM/YYYY') end,
      v_planilla.numero using errcode = 'check_violation';
  end if;
  -- Lo que dice que suma tiene que ser lo que hay hasta su último día: si cambió
  -- mientras lo llenaba, el monto ya no es el que vio.
  perform pg_advisory_xact_lock(hashtextextended('extras:' || p_trabajador_id::text, 0));
  if v_suma and array(select s.clave from public.rxh_personal_por_sumar() s
                       where s.trabajador_id = p_trabajador_id and s.fecha <= p_periodo_hasta order by s.clave)
                is distinct from array(select c from unnest(p_suma) c order by c) then
    raise exception 'Lo que hay por sumar al recibo de % cambió mientras lo llenabas: recarga la pantalla y revisa el monto.', v_nombre
      using errcode = 'check_violation';
  end if;
  -- Se lee antes de guardar el recibo, que cambia la cuenta: se anota lo que se vio.
  select coalesce(jsonb_agg(to_jsonb(s) order by s.fecha, s.concepto), '[]'::jsonb) into v_lo
    from public.lo_que_suma_el_recibo() s where s.trabajador_id = p_trabajador_id;
  v_obj := public.rxh_personal_archivo(p_trabajador_id, p_ruta);

  insert into public.rxh_personal (id, trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, concepto,
                                   monto_fijo, monto_bruto, retencion_porcentaje, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_trabajador_id, v_nombre, v_ficha.ruc, v_numero, p_fecha_emision, p_periodo_desde, p_periodo_hasta, v_conc,
          v_ficha.monto_fijo, p_monto_bruto, case when p_retencion then 8 else 0 end, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);

  if v_suma then
    for v_s in select s.* from jsonb_to_recordset(v_lo) as s(concepto text, fecha date, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric,
                                                             decision_id uuid, monto numeric, base numeric, detalle text,
                                                             regla_cada integer, regla_porcentaje numeric)
                where s.fecha <= p_periodo_hasta loop
      if v_s.concepto = 'EXTRAS' then
        -- La que se había mandado a pagar en la planilla se cambia por la del recibo.
        update public.horas_extras_decisiones
           set anulado_por = v_yo, anulado_en = now(), motivo_anulacion = 'Va en su recibo por honorarios ' || v_numero || '.'
         where id = v_s.decision_id;
        insert into public.horas_extras_decisiones (trabajador_id, fecha, horas, horas_tramo1, horas_tramo2, decision, rxh_personal_id)
        values (p_trabajador_id, v_s.fecha, v_s.horas, v_s.horas_tramo1, v_s.horas_tramo2, 'PAGAR', p_id);
      else
        insert into public.descuentos_del_pago (trabajador_id, concepto, fecha, horas, base, monto, detalle, rxh_personal_id, regla_cada, regla_porcentaje)
        values (p_trabajador_id, v_s.concepto, v_s.fecha, v_s.horas, v_s.base, -v_s.monto, left(v_s.detalle, 300), p_id, v_s.regla_cada, v_s.regla_porcentaje);
      end if;
    end loop;
  end if;
  -- Los días de un recibo no restan tardanzas ni permisos. Si un pago de la oficina ya le pagó
  -- esos mismos días, el recibo haría devolver lo que se le restó por ellos, en ese pago o en el
  -- que cerró el mes. El pago de antes de que emitiera recibos se los pagó, haya restado o no;
  -- el de después es solo para el costeo, salvo que haya restado.
  select o.desde, o.hasta into v_oficina from public.oficina_pagos o
   where o.trabajador_id = p_trabajador_id and o.anulado_en is null and o.desde <= p_periodo_hasta and o.hasta >= p_periodo_desde
     and (o.creado_en < v_ficha.creado_en
          or exists (select 1 from public.descuentos_del_pago d where d.oficina_pago_id = o.id and d.monto > 0))
   order by o.hasta desc limit 1;
  if found and exists (
      select 1 from public.lo_que_suma_el_recibo() s
       where s.trabajador_id = p_trabajador_id and s.concepto <> 'EXTRAS'
         and not exists (select 1 from jsonb_to_recordset(v_lo) as a(concepto text, fecha date, monto numeric)
                          where a.concepto = s.concepto and a.fecha = s.fecha and a.monto = s.monto
                            -- Marcado, lo que había hasta su último día ya se anotó: si vuelve a haber, es nuevo.
                            and (not v_suma or a.fecha > p_periodo_hasta))) then
    raise exception '% ya cobró del % al % en un pago de la oficina: el recibo no paga los mismos días. Pon un periodo que no los incluya o, si ese pago está mal, que se anule antes.',
      v_nombre, to_char(v_oficina.desde, 'DD/MM/YYYY'), to_char(v_oficina.hasta, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;

  perform public.notificar_a_permiso('rrhh.aprobar_rxh', 'Recibo por honorarios por aprobar: ' || v_nombre,
    'Recibo ' || v_numero || ' por S/ ' || to_char(p_monto_bruto, 'FM999G999G990D00')
      || case when p_monto_bruto <> v_ficha.monto_fijo
              then ' (su monto fijo es S/ ' || to_char(v_ficha.monto_fijo, 'FM999G999G990D00') || ')' else ', su monto fijo' end
      || '. Tesorería lo paga cuando lo apruebes.',
    '/rrhh/recibos-por-honorarios?ver=por-aprobar', 'rxh_personal', p_id, v_yo);
  return p_id;
end;
$function$;
revoke all on function public.rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text,text[]) from public, anon;
grant execute on function public.rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text,text[]) to authenticated;

-- Como la llama la aplicación de antes de este cambio: no dice que sume nada.
CREATE OR REPLACE FUNCTION public.rrhh_registrar_rxh_personal(p_id uuid, p_trabajador_id uuid, p_numero text, p_fecha_emision date, p_periodo_desde date, p_periodo_hasta date, p_monto_bruto numeric, p_retencion boolean, p_concepto text, p_ruta text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  select public.rrhh_registrar_rxh_personal(p_id, p_trabajador_id, p_numero, p_fecha_emision, p_periodo_desde, p_periodo_hasta,
                                            p_monto_bruto, p_retencion, p_concepto, p_ruta, null::text[]);
$function$;
