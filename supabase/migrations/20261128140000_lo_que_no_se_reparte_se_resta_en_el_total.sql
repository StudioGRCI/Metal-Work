-- =============================================================================
-- LO QUE NO SE REPARTE SE RESTA EN EL TOTAL: TAMBIÉN LA PLANILLA DE TALLER Y LOS
-- GASTOS ANTIGUOS
-- -----------------------------------------------------------------------------
-- DKS, 2026-11-28 («Sí, restarlo como 'sin repartir'»), tras la auditoría de las
-- horas de la oficina contadas dos veces.
--
-- El total de Metal Work (20261128130000) ya restaba lo que no llega a ninguna
-- unidad: lo cargado a TODOS LOS ACTIVOS, los gastos del mes por horas de un mes
-- sin horas y el sueldo de la oficina de ese mes. Faltaban dos cosas que tampoco
-- llegan a ningún código y por eso salían de la ganancia:
--
--   · El ajuste de la planilla de taller de quien no cargó horas propias (o no
--     tiene ficha): se reparte por las horas de todos, y en un mes en que nadie
--     cargó horas a una unidad no lo lleva nadie. Va como «sin repartir» con la
--     fecha de su línea del costeo, el 1 del mes.
--   · Los gastos del mes registrados antes con tasa o en partes iguales (ya no se
--     registran así): se reparten entre los códigos que trabajaron ese mes, y en
--     un mes en que ninguno trabajó se quedaban sin dueño. Con tasa, además, cada
--     código lleva solo su tasa y el resto no lo llevaba nadie. Lo que de cada uno
--     no llegó a ningún código se suma a «Gastos del mes sin horas», con el día en
--     que se registró, como su línea: así cada gasto se resta una vez y entero.
--
-- Cuando alguien reporta horas de ese mes, el costeo los reparte solo y dejan de
-- salir aquí: nada se cuenta dos veces.
--
-- Producción hoy no tiene gastos del mes con tasa o en partes iguales, y su única
-- planilla de taller es un borrador de agosto, de antes de que la planilla ajuste
-- el costo (consultado el 2026-11-28): no cambia ningún número ya visto.
--
-- Solo lectura. Sin DROP. Idempotente. Guarda md5: la función tiene que ser la de
-- la 130000 o esta.
-- =============================================================================

do $$
declare v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'resultados_metal_work';
  if v_md5 is null or v_md5 not in ('7f30f39a7f666e0ecd1a4f297a137bc7', 'e5705f7787a28105bef74eab44f34adc') then
    raise exception 'resultados_metal_work no es la que esta migración espera (md5 %): revisar antes de aplicar', v_md5;
  end if;
end $$;

create or replace function public.resultados_metal_work(p_desde date, p_hasta date)
returns table (tipo text, clave text, nombre text, cliente text, facturas integer,
               facturado_soles numeric, facturado_usd_sin_cambio numeric, facturas_sin_cambio integer,
               parte_del_costo numeric, costo_del_codigo numeric, costo_cerrado boolean, sin_precio_de_venta boolean,
               costo_incompleto integer, soles numeric, ganancia numeric, lineas integer, lineas_sin_cambio integer,
               pendientes integer)
language plpgsql stable security definer rows 100 set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not (public.usuario_actual() is null or public.es_admin() or public.tiene_permiso('resultados.ver')) then
    raise exception 'No tienes permiso para ver los resultados de Metal Work.' using errcode = 'insufficient_privilege';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'Elige el día, el mes o el año del reporte.';
  end if;
  if p_hasta < p_desde then
    raise exception 'El periodo termina antes de empezar: revisa las fechas.';
  end if;
  if p_hasta - p_desde > 366 then
    raise exception 'El reporte llega hasta un año a la vez: elige un año, un mes o un día.';
  end if;

  return query
  with fx as (
    select * from public.resultados_facturas_calculado(p_hasta)
  ), del_periodo as (
    select f.codigo,
           string_agg(distinct f.cliente, ' · ') as cliente,
           -- De qué cotización y unidad: «3568-2026 · unidad 1 de 2».
           string_agg(distinct coalesce(f.cotizacion, 'Sin cotización')
                               || case when f.unidades > 1 and f.unidad is not null then ' · unidad ' || f.unidad || ' de ' || f.unidades else '' end,
                      ' · ') as unidad,
           count(distinct f.factura_id)::integer as facturas,
           coalesce(sum(f.soles), 0)::numeric as soles,
           coalesce(sum(f.sin_igv) filter (where f.soles is null), 0)::numeric as usd_sin_cambio,
           -- Sin cambio: no se puede pasar a soles, o no se puede medir contra la cotización.
           count(distinct f.factura_id) filter (where f.soles is null or f.sin_medida)::integer as sin_cambio,
           sum(f.parte_del_costo)::numeric as parte,
           bool_or(f.sin_precio_de_venta) as sin_precio
      from fx f
     where f.fecha between p_desde and p_hasta
     group by f.codigo
  ), costo as (
    select k.codigo,
           -- Cerrado, el costo que Gerencia congeló; abierto, el de hoy.
           case when k.cierre_id is not null then k.costo_cerrado_pen else k.costo_pen end as costo,
           k.cierre_id is not null as cerrado,
           case when k.cierre_id is not null then 0
                else k.materiales_sin_precio + k.lineas_sin_cambio + case when k.horas_sin_costo > 0 then 1 else 0 end end as incompleto
      from public.codigos_internos_costo_calculado(null) k
     where k.codigo in (select d.codigo from del_periodo d)
  ), codigos as (
    select d.*, coalesce(k.costo, 0) as costo, coalesce(k.cerrado, false) as cerrado, coalesce(k.incompleto, 0) as incompleto,
           round(coalesce(k.costo, 0) * d.parte, 2) as costo_del_periodo
      from del_periodo d
      left join costo k on k.codigo = d.codigo
  ), operativo as (
    select g.area_id, coalesce(sum(g.soles) filter (where g.suma), 0)::numeric as soles,
           count(*) filter (where g.suma)::integer as lineas,
           count(*) filter (where g.suma and g.soles is null and g.monto is not null)::integer as sin_cambio,
           count(*) filter (where g.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR'))::integer as pendientes
      from public.gasto_operativo_lineas_calculado(p_desde, p_hasta) g
     group by g.area_id
    having count(*) filter (where g.suma) > 0
        or count(*) filter (where g.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR')) > 0
  ), lineas_de as (
    -- Lo cargado a OFICINA y a TODOS LOS ACTIVOS, con la regla de qué suma del costeo
    -- (`codigos_internos_costo_calculado`) y lo comprado fuera. Lo que todavía no
    -- suma (sin precio, sin costo, por aprobar) se trae solo para contarlo.
    select c.codigo, k.fuente, k.moneda, k.monto, k.referencia_id, k.fecha,
           k.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR') as pendiente,
           case
             when k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO', 'MERMA') then 'MATERIALES'
             when k.fuente in ('MANO_OBRA', 'MANO_OBRA_SIN_COSTO', 'RECARGO_EXTRAS') then 'MANO_OBRA'
             when k.fuente in ('SERVICIOS', 'SERVICIOS_POR_APROBAR') then 'SERVICIOS'
             when k.fuente in ('SUBCONTRATOS', 'SUBCONTRATOS_POR_PAGAR') then 'SUBCONTRATOS'
             when k.fuente = 'CAJA' then 'CAJA'
             when k.fuente = 'GASTOS_DEL_MES' then 'GASTOS_DEL_MES'
             else 'OTROS'
           end as grupo
      from unnest(array['OFICINA', 'TODOS LOS ACTIVOS']) as c(codigo)
      cross join lateral public.codigo_interno_lineas(c.codigo, true) k
     where k.fecha between p_desde and p_hasta
       and (k.fuente in ('MATERIALES_SIN_PRECIO', 'MANO_OBRA_SIN_COSTO', 'SERVICIOS_POR_APROBAR')
            or (k.fuente in ('MANO_OBRA', 'RECARGO_EXTRAS', 'MATERIALES', 'SERVICIOS', 'SUBCONTRATOS',
                             'SUBCONTRATOS_POR_PAGAR', 'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA')
                and k.monto is not null))
  ), en_soles as (
    select l.*,
           case when l.pendiente then null
                when l.moneda = 'PEN' then l.monto
                when l.moneda = 'USD' then public.soles_de_la_linea_del_costeo(l.fuente, l.referencia_id, l.fecha, l.monto) end as soles
      from lineas_de l
  ), gasto_sin_horas as (
    -- Un gasto del mes POR HORAS de un mes en que ninguna unidad tiene horas: no
    -- lo lleva nadie todavía. Con el día en que se registró, como su línea del costeo.
    select g.monto, g.moneda::text as moneda, g.periodo, (g.creado_en at time zone 'America/Lima')::date as fecha
      from public.gastos_generales_mes g
     where g.estado = 'ACTIVO' and g.reparto = 'HORAS'
       and (g.creado_en at time zone 'America/Lima')::date between p_desde and p_hasta
       and not exists (select 1 from public.horas_por_codigo_del_mes(g.periodo) h)
  ), oficina_sin_horas as (
    -- El sueldo de la oficina de cada mes del periodo en que ninguna unidad tiene
    -- horas, con la fecha de su línea (el 1 del mes). Mes por mes: con `null`,
    -- `sueldos_oficina_del_mes` solo da los meses que sí tienen horas.
    select o.monto, o.periodo
      -- Hasta el mes de hoy: un pago adelantado no resta un mes que todavía no empieza.
      from generate_series(date_trunc('month', p_desde)::date,
                           least(p_hasta, (now() at time zone 'America/Lima')::date), interval '1 month') as m(mes)
      cross join lateral public.sueldos_oficina_del_mes(m.mes::date) o
     where o.monto > 0 and o.periodo between p_desde and p_hasta
       and not exists (select 1 from public.horas_por_codigo_del_mes(o.periodo) h)
  ), gasto_antiguo as (
    -- Los gastos del mes registrados antes con tasa o en partes iguales (ya no se
    -- registran así): se reparten entre los códigos que trabajaron ese mes, cada
    -- uno con su tasa o su parte (DKS, 2026-11-28, 20261128140000).
    select g.id, g.monto, g.moneda::text as moneda, g.periodo, (g.creado_en at time zone 'America/Lima')::date as fecha
      from public.gastos_generales_mes g
     where g.estado = 'ACTIVO' and g.reparto <> 'HORAS'
       and (g.creado_en at time zone 'America/Lima')::date between p_desde and p_hasta
  ), repartido_de_gastos_antiguos as materialized (
    -- Lo que el costeo les dio, a cualquier código (OFICINA también: eso ya lo
    -- resta el gasto de oficina), en la moneda del gasto. El costeo entero se arma
    -- una sola vez y solo si hay alguno de esos gastos en el periodo (hoy no hay).
    select k.referencia_id, sum(k.monto) as monto
      from public.codigo_interno_lineas(null, true) k
     where k.fuente = 'GASTOS_DEL_MES' and exists (select 1 from gasto_antiguo)
     group by k.referencia_id
  ), gasto_antiguo_sin_repartir as (
    -- Lo que de cada uno no llegó a ningún código: entero si ese mes no trabajó
    -- ninguno, y con tasa lo que las tasas no cubren. Así el total resta cada
    -- gasto una sola vez y entero, trabaje uno, varios o ningún código.
    select g.monto - coalesce(k.monto, 0) as monto, g.moneda, g.periodo, g.fecha
      from gasto_antiguo g
      left join repartido_de_gastos_antiguos k on k.referencia_id = g.id
     where g.monto - coalesce(k.monto, 0) <> 0
  ), planilla_sin_horas as (
    -- El ajuste de la planilla de taller de quien no cargó horas propias (o no
    -- tiene ficha), en un mes en que ninguna unidad tiene horas: se reparte por
    -- las horas de todos, y ese mes no hay ninguna (DKS, 2026-11-28). Con la fecha
    -- de su línea del costeo, el 1 del mes.
    select a.ajuste, a.periodo
      from public.planilla_al_costo(null) a
     where a.como in ('SIN_FICHA', 'SIN_HORAS') and a.ajuste <> 0 and not a.mes_con_horas
       and a.periodo between p_desde and p_hasta
  ), gasto_del_mes_sin_repartir as (
    select g.monto, g.moneda, g.periodo, g.fecha from gasto_sin_horas g
    union all
    select g.monto, g.moneda, g.periodo, g.fecha from gasto_antiguo_sin_repartir g
  )
  select 'CODIGO'::text, c.codigo, c.unidad, c.cliente, c.facturas,
         c.soles, c.usd_sin_cambio, c.sin_cambio,
         round(c.parte, 4), c.costo, c.cerrado, c.sin_precio, c.incompleto,
         c.costo_del_periodo,
         -- Con una factura sin cambio no se sabe el ingreso: la ganancia no se adivina.
         case when c.sin_cambio = 0 then c.soles - c.costo_del_periodo end,
         null::integer, null::integer, null::integer
    from codigos c
  union all
  select 'GASTO_OPERATIVO', o.area_id::text, coalesce(a.nombre, 'Planta, sin área')::text, null, null,
         null, null, null, null, null, null, null, null,
         o.soles, null, o.lineas, o.sin_cambio, o.pendientes
    from operativo o
    left join public.areas a on a.id = o.area_id
  union all
  select 'OFICINA', s.grupo, null, null, null, null, null, null, null, null, null, null, null,
         coalesce(sum(s.soles), 0), null, count(*) filter (where not s.pendiente)::integer,
         count(*) filter (where not s.pendiente and s.soles is null)::integer,
         count(*) filter (where s.pendiente)::integer
    from en_soles s
   where s.codigo = 'OFICINA'
   group by s.grupo
  union all
  select 'SIN_REPARTIR', 'TODOS_LOS_ACTIVOS', null, null, null, null, null, null, null, null, null, null, null,
         coalesce(sum(s.soles), 0), null, count(*) filter (where not s.pendiente)::integer,
         count(*) filter (where not s.pendiente and s.soles is null)::integer,
         count(*) filter (where s.pendiente)::integer
    from en_soles s
   where s.codigo = 'TODOS LOS ACTIVOS'
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'GASTOS_DEL_MES', string_agg(distinct to_char(g.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(sum(case when g.moneda = 'PEN' then g.monto
                           else round(g.monto * public.cambio_del_dia(g.fecha, 'VENTA'), 2) end), 0),
         null, count(*)::integer,
         count(*) filter (where g.moneda <> 'PEN' and public.cambio_del_dia(g.fecha, 'VENTA') is null)::integer, 0
    from gasto_del_mes_sin_repartir g
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'SUELDOS_OFICINA', string_agg(distinct to_char(o.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(sum(o.monto), 0), null, count(*)::integer, 0, 0
    from oficina_sin_horas o
  having count(*) > 0
  union all
  select 'SIN_REPARTIR', 'PLANILLA_TALLER', string_agg(distinct to_char(p.periodo, 'YYYY-MM'), ','), null, null,
         null, null, null, null, null, null, null, null,
         coalesce(round(sum(p.ajuste), 2), 0), null, count(*)::integer, 0, 0
    from planilla_sin_horas p
  having count(*) > 0
  order by 1, 2;
end $$;

revoke all on function public.resultados_metal_work(date, date) from public, anon;
grant execute on function public.resultados_metal_work(date, date) to authenticated;

comment on function public.resultados_metal_work(date, date) is
  'Los resultados de Metal Work entre dos fechas (hasta un año): cada código interno facturado con su ingreso sin IGV en soles, la parte de su costo que le toca por lo facturado y su ganancia; y lo que el total resta al final: el gasto operativo por área, el gasto de oficina y lo que no se repartió a ninguna unidad (TODOS LOS ACTIVOS, gastos del mes y sueldo de la oficina de un mes sin horas, y el ajuste de la planilla de taller de ese mes), con lo que todavía no suma. Exige resultados.ver (Gerencia y Contabilidad). Migraciones 20261128130000 y 20261128140000.';

notify pgrst, 'reload schema';
