-- =============================================================================
-- LA ORDEN DE SERVICIO ANULADA SE VE EN APROBACIÓN
-- =============================================================================
-- Logística puede anular una orden de servicio que espera a Gerencia, o que ella ya
-- aprobó. `documentos_por_aprobar`, de donde sale la pantalla de Aprobación, no lo
-- decía (supervisión del 2026-12-23, punto 10):
--
--   · La que esperaba desaparecía de un momento a otro, sin quedar en ningún lado.
--     Si Gerencia tenía el dedo sobre «Aprobar», la de abajo subía a su lugar.
--   · La aprobada y después anulada seguía en «Decididas» como «Aprobada», y su
--     tarjeta, con «Logística ya puede encargar el trabajo».
--
-- Ahora sale como ANULADA treinta días, con quién la anuló, cuándo y por qué, igual
-- que la orden de compra (20261022150000). La rechazada que además se anula sigue como
-- rechazada: eso es lo que Gerencia decidió.
--
-- Y las decididas van por la fecha en que se decidieron o anularon, la última primero, no
-- por la de su pedido: la función da trescientas, y así ninguna de hoy se queda fuera.
--
-- Lo demás no cambia: ni quién puede leerla, ni qué espera, ni la parte de las OC. En
-- producción, al 2026-12-23, no hay ninguna orden de servicio anulada.
--
-- Idempotente. Sirve con la aplicación publicada antes o después.

-- Antes de reemplazarla se mira que sea la que el repositorio conoce (la de antes o la
-- de después de este cambio), para no pisar un arreglo hecho a mano en la base.
do $$
declare
  huella text := (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                   where p.oid = to_regprocedure('public.documentos_por_aprobar()'));
begin
  if huella is null then
    raise exception 'Falta la función documentos_por_aprobar: esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('e594bfc861c0ff0b920ca94c11ce57c5', '58586217e14fa585493bb99e75929239') then
    raise exception 'La función documentos_por_aprobar no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

create or replace function public.documentos_por_aprobar()
returns TABLE(tipo text, id uuid, numero text, referencia text, origen text, proveedor text, proveedor_documento text, moneda text, monto numeric, monto_pen numeric, condicion_pago text, dias_credito integer, fecha_estimada date, aprobacion text, pedida_en timestamp with time zone, emitida_por text, decidida_por text, decidida_en timestamp with time zone, motivo_rechazo text, motivo text, ordenes text[], unidades text[], lineas jsonb)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not (public.es_aprobador_compras() or public.tiene_permiso('compras.ver')
          or public.tiene_permiso('compras.configurar_aprobacion')) then
    raise exception 'No tienes permiso para ver lo que espera aprobación.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select * from (
    select 'OC'::text, c.id, c.numero, c.referencia, c.origen, c.proveedor, p.numero_documento,
           c.moneda,
           coalesce(l.total, (select sum((x->>'cantidad')::numeric * coalesce((x->>'precio_unitario')::numeric, 0))
                                from jsonb_array_elements(coalesce(c.lineas_rechazadas, c.lineas_anuladas)) x), 0),
           c.monto_pen, c.condicion_pago, c.dias_credito, public.fecha_prometida_de_compra(c.id, null), c.aprobacion as x_aprobacion,
           coalesce(c.aprobacion_pedida_en, c.creado_en) as x_pedida,
           public.puesto(uc), public.puesto(coalesce(un, ua, ur)), coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en) as x_decidida,
           coalesce(c.motivo_anulacion, c.motivo_rechazo), c.motivo,
           coalesce(nullif(l.ordenes, array[]::text[]),
                    array(select distinct x->>'orden' from jsonb_array_elements(coalesce(c.lineas_rechazadas, c.lineas_anuladas)) x
                           where x->>'orden' is not null order by 1)),
           coalesce(l.unidades, array[]::text[]),
           coalesce(l.lineas, c.lineas_rechazadas, c.lineas_anuladas, '[]'::jsonb)
      from public.ordenes_compra_materiales c
      left join public.proveedores p on p.id = c.proveedor_id
      left join public.usuarios uc on uc.id = c.creado_por
      left join public.usuarios ua on ua.id = c.aprobado_por
      left join public.usuarios ur on ur.id = c.rechazado_por
      left join public.usuarios un on un.id = c.anulada_por
      left join lateral (
        select sum(d.cantidad * coalesce(d.precio_unitario, 0)) as total,
               array_remove(array_agg(distinct o.numero), null) as ordenes,
               array_remove(array_agg(distinct public.nombre_unidad_almacen(u)) filter (where u.id is not null), null) as unidades,
               jsonb_agg(jsonb_build_object(
                 'orden', o.numero, 'area', r.area_destino,
                 'material_codigo', m.codigo, 'material', m.descripcion, 'unidad', um.codigo,
                 'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario,
                 'precio_con_igv', d.precio_con_igv) order by o.numero nulls first, m.codigo) as lineas
          from public.orden_compra_material_detalles d
          left join public.requerimientos_materiales r on r.id = d.requerimiento_id
          left join public.ordenes_trabajo o on o.id = r.orden_id
          left join public.unidades u on u.id = o.unidad_id
          left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
          left join public.ot_materiales om on om.id = rd.ot_material_id
          left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
          left join public.unidades_medida um on um.id = m.unidad_medida_id
         where d.orden_compra_id = c.id
      ) l on true
     where (c.aprobacion = 'POR_APROBAR'
        or (c.aprobacion in ('APROBADA', 'RECHAZADA', 'ANULADA')
            and coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en) > now() - interval '30 days'))
       -- Quien aprueba ve todo lo que espera; los demás, lo que les deja ver la
       -- política de la tabla (migración 20261203610000).
       and (public.es_aprobador_compras() or public.tiene_permiso('compras.configurar_aprobacion')
            or (public.puede_ver_compra(c.requerimiento_id) and public.puede_ver_compra_por_su_area(c.id)))
    union all
    select 'OS'::text, s.id, s.numero, s.referencia, 'SERVICIO'::text, s.proveedor, p.numero_documento,
           s.moneda, s.monto, s.monto_pen, s.condicion_pago, s.dias_credito, public.fecha_prometida_de_compra(null, s.id),
           case when a.anulada then 'ANULADA' else s.aprobacion end,
           s.creado_en, public.puesto(uc),
           case when a.anulada then public.puesto(un) else public.puesto(coalesce(ua, ur)) end,
           case when a.anulada then s.anulado_en else coalesce(s.aprobado_en, s.rechazado_en) end,
           case when a.anulada then s.motivo_anulacion else s.motivo_rechazo end, s.descripcion,
           case when o.numero is null then array[]::text[] else array[o.numero] end,
           case when u.id is null then array[]::text[] else array[public.nombre_unidad_almacen(u)] end,
           '[]'::jsonb
      from public.ordenes_servicio s
      left join public.proveedores p on p.id = s.proveedor_id
      left join public.usuarios uc on uc.id = s.creado_por
      left join public.usuarios ua on ua.id = s.aprobado_por
      left join public.usuarios ur on ur.id = s.rechazado_por
      left join public.usuarios un on un.id = s.anulado_por
      left join public.ordenes_trabajo o on o.id = s.orden_id
      left join public.unidades u on u.id = o.unidad_id
      -- La rechazada que después se anula sigue como rechazada: eso es lo que se decidió, y su motivo.
      cross join lateral (select s.estado = 'ANULADA' and s.aprobacion <> 'RECHAZADA' as anulada) a
     where (s.aprobacion = 'POR_APROBAR' and s.estado = 'EMITIDA')
        or (a.anulada and s.anulado_en > now() - interval '30 days')
        or (not a.anulada and s.aprobacion in ('APROBADA', 'RECHAZADA') and coalesce(s.aprobado_en, s.rechazado_en) > now() - interval '30 days')
  ) t
  -- Lo que espera, y después lo último que se decidió o anuló: con más de trescientas en
  -- el mes, la que se pidió hace tiempo y se decide hoy no entraba, y nada decía cómo quedó.
  order by t.x_aprobacion = 'POR_APROBAR' desc,
           case when t.x_aprobacion = 'POR_APROBAR' then t.x_pedida else t.x_decidida end desc
  limit 300;
end;
$$;
comment on function public.documentos_por_aprobar() is
  'Lo que espera la aprobación de Gerencia y lo decidido o anulado en los últimos 30 días: órdenes de compra y de servicio, con quién, cuándo y por qué.';
revoke all on function public.documentos_por_aprobar() from public, anon;
grant execute on function public.documentos_por_aprobar() to authenticated;
