-- =============================================================================
-- LOS DÍAS DE TALLER DE QUIEN PASÓ A LA OFICINA
-- (supervisión del 23/12/2026, punto 07)
-- -----------------------------------------------------------------------------
-- La ficha guarda la planilla de hoy (TALLER o ADMINISTRATIVA), no desde cuándo. A
-- quien pasaba del taller a la oficina, sus días de antes le quedaban en el aire:
-- «Pagos de la oficina» los pedía como días sin pago, y un permiso de esos días se
-- cerraba con la regla de la oficina aunque los pagara la planilla diaria.
--
-- El reporte diario solo acepta a gente de planilla de taller, así que cada día con
-- horas reportadas prueba que ese día era del taller. `dias_de_taller_de_la_oficina`
-- junta esos días en tramos: puede haber varios, si volvió al taller y otra vez a la
-- oficina. De ahí leen las tres cuentas que lo preguntan:
--
--   * El costeo y Gastos generales: esos días no le faltan a la oficina, esté enviada
--     o no su planilla diaria.
--   * Pagos de la oficina: no los pide, y dice si todavía esperan en la planilla.
--   * Los permisos: el de un día de taller lo cierra la planilla diaria.
--
-- Lo que no se puede saber por los reportes: un permiso posterior a su último día con
-- horas cuenta como de la oficina, y una semana entera sin un solo reporte ni permiso
-- parte el tramo en dos.
--
-- La pantalla de Permisos lee con qué regla cuenta cada día (`del_taller`): deducirlo ahí
-- decía «no hay nada que restar» de un día de taller que ya había pagado la oficina, y el
-- pago siguiente lo restaba.
--
-- Redefine tres funciones con la guarda de su texto. Idempotente. No toca datos.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "permisos_por_dia()": ["ac7d2327edd16a4e36edb719247d36a4", "854f7ba83985bfe9bfb600b575828246"],
    "sueldos_oficina_del_mes(date)": ["5a6213c199628fa14f33635d182c9998", "938df2a29a12814a6ac522a0d40949de"],
    "rrhh_permisos_con_estado(date)": ["3008d9a325e1c4f46e1f52427c26c1d0", "fc0558bbd12082c778720155f10f0997"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. De qué día a qué día fue del taller -------------------------------------------------------------
create or replace function public.dias_de_taller_de_la_oficina()
returns table (trabajador_id uuid, desde date, hasta date)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  with oficina as (
    select w.id, w.fecha_ingreso from public.trabajadores w where w.planilla = 'ADMINISTRATIVA'
  ), reporte as materialized (
    select distinct l.trabajador_id, l.fecha
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id and r.anulado_en is null
      join oficina o on o.id = l.trabajador_id
  ), semana as (
    -- Un permiso no prueba que era del taller, pero une dos semanas que sí lo fueron.
    select x.trabajador_id, date_trunc('week', x.fecha)::date as lunes
      from (select r.trabajador_id, r.fecha from reporte r
            union
            select q.trabajador_id, q.fecha from public.permisos_personal q join oficina o on o.id = q.trabajador_id
             where q.anulado_en is null) x
     group by x.trabajador_id, date_trunc('week', x.fecha)
  ), corte as (
    -- El tramo se corta con una semana entera sin nada, salvo que el taller cerrara.
    select a.trabajador_id, a.lunes,
           case when a.lunes - a.anterior > 7
                     and exists (select 1 from generate_series(a.anterior + 7, a.lunes - 1, interval '1 day') g(d) where public.es_laborable(g.d::date))
                then 1 else 0 end as corta
      from (select s.trabajador_id, s.lunes, lag(s.lunes) over (partition by s.trabajador_id order by s.lunes) as anterior from semana s) a
  ), racha as (
    select r.trabajador_id, min(r.fecha) as primero, max(r.fecha) as ultimo
      from reporte r
      join (select c.trabajador_id, c.lunes, sum(c.corta) over (partition by c.trabajador_id order by c.lunes) as n from corte c) n
        on n.trabajador_id = r.trabajador_id and n.lunes = date_trunc('week', r.fecha)
     group by r.trabajador_id, n.n
  ), tramo as materialized (
    select a.trabajador_id,
           case
             -- Antes del primer reporte del sistema no hay cómo saberlo: ese mes es suyo entero.
             -- Solo su primer tramo: si fue y volvió, lo de en medio lo estuvo en la oficina.
             when a.primero = min(a.primero) over (partition by a.trabajador_id)
                  and date_trunc('month', a.primero) = (select date_trunc('month', min(r.fecha)) from public.reportes_diarios r where r.anulado_en is null)
               then date_trunc('month', a.primero)::date
             -- Entró esa semana y faltó sus primeros días: también eran del taller.
             when o.fecha_ingreso between date_trunc('week', a.primero)::date and a.primero then o.fecha_ingreso
             -- El feriado con que empezó su primera semana.
             else (select max(g.d)::date from generate_series(date_trunc('week', a.primero), a.primero, interval '1 day') g(d)
                    where g.d::date = date_trunc('week', a.primero)::date or public.es_laborable(g.d::date - 1))
           end as desde,
           -- Hasta la víspera del día de taller que sigue: el domingo de esa semana es suyo.
           coalesce((select min(g.d)::date - 1 from generate_series(a.ultimo + 1, a.ultimo + 31, interval '1 day') g(d) where public.es_laborable(g.d::date)), a.ultimo) as hasta
      from racha a
      join oficina o on o.id = a.trabajador_id
  )
  select t.trabajador_id, t.desde, t.hasta from tramo t
  union all
  -- Y lo que una planilla le pagó fuera de esos tramos.
  select distinct d.trabajador_id, d.fecha, d.fecha
    from public.planilla_diaria_detalle d
    join public.planilla_diaria_personas pp on pp.id = d.persona_id
    join public.planillas_diarias p on p.id = pp.planilla_id and p.anulado_en is null
    join oficina o on o.id = d.trabajador_id
   where d.concepto <> 'EXTRAS'
     and not exists (select 1 from tramo t where t.trabajador_id = d.trabajador_id and d.fecha between t.desde and t.hasta);
end;
$$;
revoke all on function public.dias_de_taller_de_la_oficina() from public, anon, authenticated;
comment on function public.dias_de_taller_de_la_oficina() is
  'De quien hoy es de planilla administrativa, los tramos en que fue del taller: los días con horas en un reporte diario, que solo acepta gente del taller, y lo que le pagó una planilla diaria. Esos días son de la planilla diaria, no de la oficina.';

-- 2. Lo que lee la pantalla --------------------------------------------------------------------------
create or replace function public.rrhh_dias_de_taller_de_la_oficina()
returns table (trabajador_id uuid, desde date, hasta date, por_enviar boolean, con_recibo boolean, sin_horas date[])
language plpgsql
stable security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  perform public.exigir_permiso('rrhh.personal');
  return query
  with espera as materialized (
    select v.trabajador_id, v.fecha from public.planilla_diaria_pendiente() v where v.concepto <> 'EXTRAS'
  ), reporte as materialized (
    select distinct l.trabajador_id, l.fecha
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id and r.anulado_en is null
  ), recibo as materialized (
    select q.trabajador_id, q.desde, q.hasta from public.dias_que_paga_un_recibo() q
  )
  select t.trabajador_id, t.desde, t.hasta,
         exists (select 1 from espera e where e.trabajador_id = t.trabajador_id and e.fecha between t.desde and t.hasta),
         -- De esos días, los que paga un recibo no los paga la planilla.
         exists (select 1 from recibo q where q.trabajador_id = t.trabajador_id and q.desde <= t.hasta and q.hasta >= t.desde),
         -- Entre su primer y su último reporte del tramo, los días de taller en que no hay nada
         -- suyo: o faltó, o estuvo en la oficina y ese pago no está registrado.
         coalesce((select array_agg(g.d::date order by g.d)
                     from (select min(x.fecha) as de, max(x.fecha) as a from reporte x
                            where x.trabajador_id = t.trabajador_id and x.fecha between t.desde and t.hasta) b
                     cross join lateral generate_series(b.de, b.a, interval '1 day') g(d)
                    where public.es_laborable(g.d::date)
                      and not exists (select 1 from reporte x where x.trabajador_id = t.trabajador_id and x.fecha = g.d::date)
                      and not exists (select 1 from public.permisos_personal q
                                       where q.trabajador_id = t.trabajador_id and q.anulado_en is null and q.fecha = g.d::date)
                      and not exists (select 1 from public.oficina_pagos o
                                       where o.trabajador_id = t.trabajador_id and o.anulado_en is null and g.d::date between o.desde and o.hasta)
                      and not exists (select 1 from recibo q
                                       where q.trabajador_id = t.trabajador_id and g.d::date between q.desde and q.hasta)), '{}')
    from public.dias_de_taller_de_la_oficina() t
   order by t.trabajador_id, t.desde;
end;
$$;
revoke all on function public.rrhh_dias_de_taller_de_la_oficina() from public, anon;
grant execute on function public.rrhh_dias_de_taller_de_la_oficina() to authenticated;
comment on function public.rrhh_dias_de_taller_de_la_oficina() is
  'Los tramos en que fue del taller cada persona de planilla administrativa, y si algo de ellos espera en la planilla diaria: Pagos de la oficina no los pide. con_recibo: un recibo por honorarios paga algunos de esos días. sin_horas: los días de taller de ese tramo sin horas, permiso, pago ni recibo, que nadie le paga. Exige rrhh.personal.';

-- 3. Los permisos de esos días los cierra la planilla diaria ----------------------------------------
CREATE OR REPLACE FUNCTION public.permisos_por_dia()
 RETURNS TABLE(trabajador_id uuid, fecha date, taller boolean, horas_permiso numeric, justificadas numeric, descontadas numeric, ordinarias numeric, pagadas numeric, a_pagar numeric, por_pagar numeric, a_descontar numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with lim as (
    select public.rrhh_descuentos_desde() as desde, (now() at time zone 'America/Lima')::date as hoy
  ), perm as (
    select q.trabajador_id, q.fecha, sum(q.horas) as horas,
           sum(coalesce((select sum(c.horas) from public.horas_compensadas c
                          where c.permiso_id = q.id and c.anulado_en is null), 0)) as justificadas,
           sum(coalesce((select sum(x.horas) from public.permisos_descontados x
                          where x.permiso_id = q.id and x.anulado_en is null), 0)) as descontadas
      from public.permisos_personal q
      cross join lim
     where q.anulado_en is null and q.fecha >= lim.desde and q.fecha <= lim.hoy
     group by q.trabajador_id, q.fecha
  ), pagado as (
    select d.trabajador_id, d.fecha, sum(d.horas) as horas
      from public.planilla_diaria_detalle d
      join public.planilla_diaria_personas pp on pp.id = d.persona_id
      join public.planillas_diarias p on p.id = pp.planilla_id
     where d.concepto = 'PERMISO' and p.anulado_en is null
     group by d.trabajador_id, d.fecha
  ), dia as (
    select x.trabajador_id, x.fecha from perm x
    union
    select g.trabajador_id, g.fecha from pagado g
    union
    select v.trabajador_id, v.fecha from public.descuentos_vigentes() v where v.concepto = 'PERMISO'
  ), jornada as (
    select j.trabajador_id, j.fecha, j.ordinarias
      from public.jornadas_validadas() j
     where exists (select 1 from dia d where d.trabajador_id = j.trabajador_id and d.fecha = j.fecha)
  ), donde as (
    -- Dónde se restó ya: en la planilla diaria (taller) o en un pago de la oficina.
    select v.trabajador_id, v.fecha, bool_or(v.planilla_persona_id is not null) as taller
      from public.descuentos_vigentes() v
     where v.concepto = 'PERMISO'
     group by v.trabajador_id, v.fecha
  ), tramo as materialized (
    select y.trabajador_id, y.desde, y.hasta from public.dias_de_taller_de_la_oficina() y
  ), base as (
    -- Cada día se cuenta con la regla de lo que fue ese día, y no con la de hoy ni con la
    -- del pago que lo restó: si lo restó la oficina, el permiso de un día de taller sigue
    -- siendo del taller, o el pago siguiente lo restaba otra vez.
    select d.trabajador_id, d.fecha,
           case when g.horas > 0 then true
                when exists (select 1 from public.oficina_pagos c
                              where c.trabajador_id = d.trabajador_id and c.anulado_en is null and d.fecha between c.desde and c.hasta) then false
                -- Quien volvió al taller: el día con horas en su reporte era del taller, lo haya restado quien lo haya restado.
                when w.planilla = 'TALLER' then coalesce(j.ordinarias, 0) > 0 or coalesce(o.taller, true)
                else exists (select 1 from tramo y where y.trabajador_id = d.trabajador_id and d.fecha between y.desde and y.hasta) end as taller,
           coalesce(x.horas, 0) as horas_permiso, coalesce(x.justificadas, 0) as justificadas,
           coalesce(x.descontadas, 0) as descontadas, coalesce(j.ordinarias, 0) as ordinarias,
           coalesce(g.horas, 0) as pagadas
      from dia d
      join public.trabajadores w on w.id = d.trabajador_id
      left join perm x on x.trabajador_id = d.trabajador_id and x.fecha = d.fecha
      left join pagado g on g.trabajador_id = d.trabajador_id and g.fecha = d.fecha
      left join jornada j on j.trabajador_id = d.trabajador_id and j.fecha = d.fecha
      left join donde o on o.trabajador_id = d.trabajador_id and o.fecha = d.fecha
  ), cuenta as (
    select b.*, greatest(b.ordinarias + b.horas_permiso - 8, 0) as solape,
           case when b.taller then greatest(b.justificadas - greatest(b.ordinarias + b.horas_permiso - 8, 0), 0) else 0 end as a_pagar
      from base b
  )
  select c.trabajador_id, c.fecha, c.taller, c.horas_permiso, c.justificadas, c.descontadas, c.ordinarias, c.pagadas,
         c.a_pagar, greatest(c.a_pagar - c.pagadas, 0),
         case when c.taller
              then greatest(least(c.descontadas, c.solape - c.justificadas), 0) + greatest(c.pagadas - c.a_pagar, 0)
              else c.descontadas end
    from cuenta c
$function$;

-- 4. Y no le faltan a la oficina -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sueldos_oficina_del_mes(p_periodo date DEFAULT NULL::date)
 RETURNS TABLE(periodo date, personas integer, monto numeric, sin_pago integer)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  with mes as (
    select date_trunc('month', p_periodo)::date as periodo where p_periodo is not null
    union
    select distinct h.periodo from public.horas_por_codigo_del_mes(null) h where p_periodo is null
  ), pago as (
    -- Los días que el pago cubre dentro del mes: de ahí se restan las horas.
    select m.periodo, p.trabajador_id,
           greatest(p.desde, m.periodo) as desde,
           least(p.hasta, (m.periodo + interval '1 month' - interval '1 day')::date) as hasta,
           round((p.monto + p.aportes) * (least(p.hasta, (m.periodo + interval '1 month' - interval '1 day')::date) - p.desde + 1) / (p.hasta - p.desde + 1), 2)
           - round((p.monto + p.aportes) * greatest(0, least(p.hasta, m.periodo - 1) - p.desde + 1) / (p.hasta - p.desde + 1), 2) as parte
      from mes m
      join public.oficina_pagos p on p.anulado_en is null
                                 and p.desde < (m.periodo + interval '1 month')::date and p.hasta >= m.periodo
     where not exists (select 1 from public.pruebas_filas f where f.tabla = 'oficina_pagos' and f.fila_id = p.id)
  ), neto as (
    -- A lo pagado a cada persona en el mes se le resta lo que cargó en horas,
    -- a una unidad o a PLANTA, OFICINA o TODOS LOS ACTIVOS, en los días que sus
    -- pagos cubren, y solo en esos: si pasó a planilla de taller a mitad de mes,
    -- sus horas de después no se comen lo que se le pagó antes. Esas horas ya
    -- van en la mano de obra del código al que se cargaron (20261128110000).
    select g.periodo, g.trabajador_id,
           greatest(sum(g.parte) - coalesce((select sum(t.costo) from public.tareos t
                                               where t.trabajador_id = g.trabajador_id and t.anulado_en is null
                                                 and exists (select 1 from pago c
                                                              where c.periodo = g.periodo and c.trabajador_id = g.trabajador_id
                                                                and t.fecha between c.desde and c.hasta)), 0), 0) as monto
      from pago g
     group by g.periodo, g.trabajador_id
  ), horas as (
    -- El primer mes con horas por código: desde ahí también faltan los pagos.
    select min(h.periodo) as desde from public.horas_por_codigo_del_mes(null) h
  ), planilla as materialized (
    select y.trabajador_id, y.desde, y.hasta from public.dias_de_taller_de_la_oficina() y
  ), falta as (
    -- Los días que trabajó en el mes hasta hoy (en el periodo de ahora o en uno
    -- anterior, si volvió a entrar) y que ningún pago cubre.
    select m.periodo, w.id
      from mes m
      cross join horas hh
      join public.trabajadores w on (w.activo or w.fecha_baja is not null) and w.planilla = 'ADMINISTRATIVA'
     where not exists (select 1 from public.pruebas_filas f where f.tabla = 'trabajadores' and f.fila_id = w.id)
       and exists (select 1
                     from generate_series(greatest(m.periodo, least(public.inicio_registro_pagos_oficina(w.id), hh.desde)),
                                          least((m.periodo + interval '1 month' - interval '1 day')::date,
                                                (now() at time zone 'America/Lima')::date),
                                          interval '1 day') d(dia)
                    where ((w.fecha_ingreso is null or d.dia::date >= w.fecha_ingreso)
                           and (w.fecha_baja is null or d.dia::date <= w.fecha_baja)
                           or exists (select 1 from public.trabajador_periodos q
                                       where q.trabajador_id = w.id and (q.ingreso is null or d.dia::date >= q.ingreso)
                                         and d.dia::date <= q.baja))
                      and not exists (select 1 from public.oficina_pagos p
                                       where p.trabajador_id = w.id and p.anulado_en is null
                                         and d.dia::date between p.desde and p.hasta
                                         and not exists (select 1 from public.pruebas_filas f
                                                          where f.tabla = 'oficina_pagos' and f.fila_id = p.id))
                      -- Ni los de cuando era del taller, que son de la planilla diaria.
                      and not exists (select 1 from planilla y
                                       where y.trabajador_id = w.id and d.dia::date between y.desde and y.hasta))
  )
  select m.periodo,
         (select count(*) from neto n where n.periodo = m.periodo)::integer,
         coalesce((select round(sum(n.monto), 2) from neto n where n.periodo = m.periodo), 0),
         (select count(*) from falta f where f.periodo = m.periodo)::integer
    from mes m;
end;
$function$;
revoke all on function public.sueldos_oficina_del_mes(date) from public, anon, authenticated;
comment on function public.sueldos_oficina_del_mes(date) is
  'El sueldo de la oficina de cada mes (o del mes de p_periodo): la parte, por días, de cada pago de oficina_pagos que cae en el mes (con aportes), menos lo que esa persona cargó en horas, a cualquier código (una unidad, PLANTA, OFICINA o TODOS LOS ACTIVOS), en los días que ese pago cubre (20261128110000); y cuántas personas de planilla administrativa tienen días trabajados del mes, desde inicio_registro_pagos_oficina(persona) y hasta hoy, sin pago de la oficina, fuera de los días en que era del taller (dias_de_taller_de_la_oficina). No pide permiso: la llaman el costeo y gastos_del_mes_oficina.';

-- 5. Con qué regla cuenta el día de cada permiso ----------------------------------------------------
-- Cambia sus columnas, así que se vuelve a crear, con sus permisos de siempre.
drop function if exists public.rrhh_permisos_con_estado(date);
create function public.rrhh_permisos_con_estado(p_mes date default null)
returns table (id uuid, trabajador_id uuid, nombre text, cargo text, activo boolean, planilla text, fecha date, horas numeric,
               motivo text, justificadas numeric, descontadas numeric, por_justificar numeric, saldo numeric, reportado boolean,
               ingreso time, salida time, horas_reporte numeric, horas_pagadas numeric, descontado numeric,
               valor_hora numeric, por_restar numeric, del_taller boolean,
               creado_en timestamptz, anulado_en timestamptz, motivo_anulacion text)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
declare
  v_desde     date := date_trunc('month', p_mes)::date;
  v_ve_sueldo boolean := public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('planilla_diaria.preparar');
begin
  if not (public.es_admin() or public.tiene_permiso('rrhh.permisos') or public.tiene_permiso('asistencia.ver')) then
    raise exception 'No tienes permiso para consultar los permisos del personal.' using errcode = 'insufficient_privilege';
  end if;
  return query
    with p as (
      select q.*, coalesce((select sum(c.horas) from public.horas_compensadas c
                             where c.permiso_id = q.id and c.anulado_en is null), 0) as hechas,
                  coalesce((select sum(x.horas) from public.permisos_descontados x
                             where x.permiso_id = q.id and x.anulado_en is null), 0) as descontadas
        from public.permisos_personal q
       where (p_mes is null and q.anulado_en is null)
          or (p_mes is not null and q.fecha >= v_desde and q.fecha < (v_desde + interval '1 month')::date)
    ), dia as (
      select d.* from public.permisos_por_dia() d
    ), restado as (
      select v.trabajador_id, v.fecha, sum(v.monto) as monto
        from public.descuentos_vigentes() v
       where v.concepto = 'PERMISO'
       group by v.trabajador_id, v.fecha
    ), falta as (
      -- Lo que el próximo pago va a restar (o devolver) por el permiso de ese día.
      select f.trabajador_id, f.fecha, sum(f.monto) as monto
        from public.descuentos_pendientes(null) f
       where v_ve_sueldo and f.concepto = 'PERMISO'
       group by f.trabajador_id, f.fecha
    )
    select p.id, p.trabajador_id, t.nombres || ' ' || t.apellidos, t.cargo, t.activo, t.planilla, p.fecha, p.horas, p.motivo,
           p.hechas, p.descontadas,
           case when p.anulado_en is null then greatest(p.horas - p.hechas - p.descontadas, 0) else 0 end,
           public.saldo_horas_de(p.trabajador_id),
           exists (select 1 from public.observaciones_personal o where o.permiso_id = p.id and o.anulado_en is null),
           (select a.hora from public.asistencias a
             where a.trabajador_id = p.trabajador_id and a.fecha = p.fecha and a.tipo = 'INGRESO' and a.anulado_en is null
             order by a.marcado_en limit 1),
           (select a.hora from public.asistencias a
             where a.trabajador_id = p.trabajador_id and a.fecha = p.fecha and a.tipo = 'SALIDA' and a.anulado_en is null
             order by a.marcado_en desc limit 1),
           (select sum(l.horas) from public.reporte_diario_personal l
              join public.reportes_diarios r on r.id = l.reporte_id
             where l.trabajador_id = p.trabajador_id and l.fecha = p.fecha and r.anulado_en is null and r.observado_en is null),
           coalesce(d.pagadas, 0),
           case when v_ve_sueldo then coalesce(rs.monto, 0) end,
           case when v_ve_sueldo then round(w.remuneracion_mensual / 240, 4) end,
           case when v_ve_sueldo then coalesce(fa.monto, 0) end,
           -- Con qué regla cuenta ese día: es lo que decide cuánto resta el descuento.
           coalesce(d.taller, t.planilla = 'TALLER'),
           p.creado_en, p.anulado_en, p.motivo_anulacion
      from p
      join public.trabajadores t on t.id = p.trabajador_id
      left join public.trabajador_remuneraciones w on w.trabajador_id = p.trabajador_id
      left join dia d on d.trabajador_id = p.trabajador_id and d.fecha = p.fecha
      left join restado rs on rs.trabajador_id = p.trabajador_id and rs.fecha = p.fecha
      left join falta fa on fa.trabajador_id = p.trabajador_id and fa.fecha = p.fecha
     where p_mes is not null or p.horas - p.hechas - p.descontadas > 0
     order by p.fecha desc, p.creado_en desc;
end;
$$;
comment on function public.rrhh_permisos_con_estado(date) is
  'Los permisos del mes (o los vigentes por justificar, sin p_mes) con lo justificado, lo descontado, si se reportó, la marca de ingreso y salida de portería y las horas del reporte de ese día, las horas de permiso que la planilla diaria pagó ese día, y para quien ve el sueldo: lo restado en soles ese día, la hora de su remuneración (entre 240) y lo que falta restar o devolver por ese día. del_taller: ese día cuenta con las horas de su reporte (la regla de permisos_por_dia), y no con las del permiso. Lo ven RR. HH., Gerencia y Administración.';
revoke all on function public.rrhh_permisos_con_estado(date) from public, anon;
grant execute on function public.rrhh_permisos_con_estado(date) to authenticated;
