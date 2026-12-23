-- =============================================================================
-- LOS DÍAS SIN CAMBIO DEL DÓLAR SE DICEN
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-23: revisar el código y la base, y arreglar cada error en
-- su hilo (punto 09 de la supervisión). El cambio del dólar lo registran a mano
-- Contabilidad o Administración, y nada les decía de qué días faltaba. Sin él,
-- la factura en dólares no entra a Resultados, la unidad vendida en dólares no
-- muestra su margen ni puede cerrar su costeo, y lo gastado en dólares queda
-- «sin cambio» en el costo de su código. Esas pantallas lo dicen, pero las mira
-- Gerencia, no quien lo registra.
--
-- `dias_sin_cambio()` da los días pasados que esperan su cambio, con cuántos
-- documentos los esperan. Un día espera si `cambio_del_dia` no encuentra nada:
-- ni el suyo ni el de los nueve anteriores. Así, registrar un día quita de la
-- lista también los nueve que siguen. Hoy no va aquí: tiene su propio aviso.
--
-- Cada documento cuenta en el día que mira su cálculo:
--   * la factura de venta vigente en dólares, o en soles con su cotización en
--     dólares: el de su emisión (`resultados_facturas_calculado`);
--   * la cotización aprobada en dólares: el de su aprobación
--     (`codigos_internos_costo_calculado`, el presupuesto y el margen del
--     código). La archivada no se vendió y no cuenta;
--   * la OT sin código interno de una cotización en dólares: el de su registro
--     (`margen_ot`). La que tiene código toma el cambio de la cotización;
--   * el servicio en dólares sin su monto en soles: el de la factura de la OS o,
--     sin ella, el de su emisión (`codigo_interno_lineas_servicio`);
--   * los demás gastos en dólares: el de la fecha de su línea en el Costeo
--     (`codigo_interno_lineas`): la salida del almacén con precio en dólares y
--     su merma, el recibo y lo pactado con un subcontratista, el egreso de caja
--     sin su propio cambio, el gasto de la OT, la nota de crédito y el IGV de la
--     boleta de una parte. El gasto del mes se lee de su tabla, con el día en que
--     se registró: el que ningún código lleva todavía no tiene línea, y
--     Resultados igual lo espera;
--   * los gastos y las salidas de la OT cuya unidad no tiene código, que se
--     costea sola en el Dashboard y en la ficha de su unidad (`detalle_costeo_ot`).
--     La de mantenimiento o garantía va también: tiene el código de su número,
--     pero la salida hecha a su vehículo no lo lleva y no está en sus líneas.
-- Así, con la lista vacía el Costeo por código no le pide a Contabilidad ningún
-- cambio de un día pasado: sale de las mismas líneas, no de una copia de sus
-- reglas.
--
-- No cuentan, a propósito:
--   * la orden de compra: lo comprado pesa al salir del almacén, con el día de
--     esa salida, y ningún cálculo mira después el cambio del día de la OC;
--   * la caja diaria de un día pasado con saldo en dólares: lo pediría casi todos
--     los días. De hoy en adelante la cubre el recordatorio del cambio de hoy;
--   * la planilla y los gastos del mes que el costeo de una OT sin código
--     reparte con la fecha del día 1.
--
-- Corre como dueña (`security definer`) para que Administración, que registra
-- el cambio y no lee todas las facturas, reciba la misma lista que Contabilidad.
-- Por eso da solo días y cuentas: ningún número de documento, cliente ni monto.
-- Exige `tesoreria.tipo_cambio`, el mismo permiso que piden la acción y las
-- políticas de `tipos_de_cambio` para registrar.
--
-- No toca ningún dato. Idempotente. Check 690 y
-- herramientas/banco/probar-cambio-que-falta.mjs.
-- =============================================================================

create or replace function public.dias_sin_cambio()
returns table (fecha date, facturas integer, cotizaciones integer, ordenes integer, servicios integer, gastos integer)
language plpgsql
stable
security definer
rows 30
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  perform public.exigir_permiso('tesoreria.tipo_cambio');
  return query
  with suelta as (
    -- La OT cuya unidad no tiene código interno: se costea sola. `sin_codigo` es
    -- la que tampoco tiene el de su número: su margen sale de ella misma.
    select o.id, o.fecha_registro, o.cotizacion_pdf_id,
           public.codigo_de_costeo_de_la_ot(o.tipo_trabajo::text, o.numero, u.codigo_interno) is null as sin_codigo
      from public.ordenes_trabajo o
      left join public.unidades u on u.id = o.unidad_id
     where o.estado::text <> 'ANULADA'
       and nullif(public.normalizar_codigo_interno(u.codigo_interno), 'PLANTA') is null
  ), salida_suelta as (
    -- Lo que salió para ella, con el precio de `precio_de_salida`, sin lo que volvió.
    select s.id as orden_id, m.id, (m.registrado_en at time zone 'America/Lima')::date as dia
      from public.movimientos_materiales m
      left join public.requerimiento_material_detalles d on d.id = m.requerimiento_detalle_id
      left join public.requerimientos_materiales r on r.id = d.requerimiento_id
      join suelta s on s.id = case when m.tipo = 'DESPACHO' then r.orden_id else m.orden_id end
     cross join lateral public.precio_de_salida(m.material_id, m.registrado_en, m.precio_unitario, m.moneda, m.id) p
     where m.tipo in ('SALIDA', 'DESPACHO') and p.moneda = 'USD' and p.precio is not null
       and m.cantidad > coalesce((select sum(x.cantidad) from public.movimientos_materiales x where x.devolucion_de = m.id), 0)
  ), documento as (
    select f.fecha_emision as dia, 'FACTURA'::text as tipo, null::uuid as cotizacion, null::uuid as gasto
      from public.facturas_venta f
      join public.cotizaciones_pdf c on c.id = f.cotizacion_pdf_id
     where f.anulada_en is null and (f.moneda = 'USD' or c.moneda = 'USD')
    union all
    select (coalesce(c.revisado_en, c.creado_en) at time zone 'America/Lima')::date, 'COTIZACION', c.id, null
      from public.cotizaciones_pdf c
     where c.moneda = 'USD' and c.monto_venta is not null and c.estado::text <> 'ANULADA' and c.archivada_en is null
    union all
    select o.fecha_registro, 'OT', null, null
      from suelta o
      join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
     where o.sin_codigo and c.moneda = 'USD' and c.monto_venta is not null and c.estado::text <> 'ANULADA'
    union all
    select coalesce(s.fecha_cambio, (s.creado_en at time zone 'America/Lima')::date), 'SERVICIO', null, null
      from public.ordenes_servicio s
     where s.moneda = 'USD' and s.monto_pen is null and s.estado <> 'ANULADA' and s.aprobacion <> 'RECHAZADA'
    union all
    select k.fecha, 'GASTO', null, k.referencia_id
      from public.codigo_interno_lineas(null, true) k
     where k.moneda = 'USD' and k.monto is not null and k.codigo is not null
       and k.fuente not in ('COMPRAS', 'SERVICIOS', 'SERVICIOS_POR_APROBAR', 'GASTOS_DEL_MES')
    union all
    select (g.creado_en at time zone 'America/Lima')::date, 'GASTO', null, g.id
      from public.gastos_generales_mes g
     where g.moneda = 'USD' and g.estado = 'ACTIVO'
    union all
    select g.fecha, 'GASTO', null, g.id
      from public.ot_gastos_areas g
      join suelta s on s.id = g.orden_id
     where g.moneda = 'USD' and g.estado = 'APROBADO'
    union all
    select v.dia, 'GASTO', null, v.id from salida_suelta v
    union all
    select (mm.registrado_en at time zone 'America/Lima')::date, 'GASTO', null, mm.id
      from public.ot_mermas mm
     where mm.porcentaje > 0 and exists (select 1 from salida_suelta v where v.orden_id = mm.orden_id)
  ), falta as (
    -- Primero los días, una vez cada uno: con todo registrado no queda ninguno y
    -- ya no se mira qué cotización se aprobó.
    select x.dia
      from (select distinct d.dia from documento d where d.dia < v_hoy) x
     where public.cambio_del_dia(x.dia, 'COMPRA') is null
  )
  select d.dia,
         count(*) filter (where d.tipo = 'FACTURA')::integer,
         count(*) filter (where d.tipo = 'COTIZACION')::integer,
         count(*) filter (where d.tipo = 'OT')::integer,
         count(*) filter (where d.tipo = 'SERVICIO')::integer,
         -- Una vez cada uno: lo cargado a TODOS LOS ACTIVOS tiene una línea por código,
         -- y lo de una OT que se costea sola puede estar también en el de un código.
         count(distinct d.gasto)::integer
    from documento d
    join falta q on q.dia = d.dia
   where d.cotizacion is null or public.cotizacion_fue_aprobada(d.cotizacion)
   group by d.dia
   order by d.dia;
end;
$$;

comment on function public.dias_sin_cambio() is
  'Los días pasados con documentos en dólares y sin cambio propio ni de los nueve días anteriores: cuántas facturas de venta, cotizaciones aprobadas, OT sin código, órdenes de servicio, y gastos o salidas del almacén lo esperan. Solo días y cuentas. Exige tesoreria.tipo_cambio. Migración 20270109100000.';

revoke all on function public.dias_sin_cambio() from public, anon;
grant execute on function public.dias_sin_cambio() to authenticated;
