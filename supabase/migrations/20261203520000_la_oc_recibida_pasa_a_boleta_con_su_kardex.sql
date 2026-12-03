-- =============================================================================
-- La OC que ya llegó al almacén con precios con IGV se puede pasar a boleta
-- =============================================================================
-- Logística emite una OC «con factura» y escribe los precios como los cotiza
-- el proveedor, con IGV. El material llega, Almacén valida el ingreso y el
-- kardex guarda el precio sin IGV (7 × 25.00 con IGV → 21.1864406780), porque
-- con factura el IGV se recupera. Si al final el proveedor entrega BOLETA, ese
-- IGV ya no se recupera: es costo, y el material costó 25.00.
--
-- Hasta la 20261203510000 la base no dejaba pasar esa OC a «sin factura» (el
-- kardex se habría quedado con el precio sin IGV y la OC con el final), y la
-- OC quedaba sin salida. DKS decidió el 2026-12-03 permitirlo: al pasar a
-- «sin factura», la línea escrita con IGV queda con ese precio como final, y el
-- ingreso al almacén que trajo esa línea pasa al mismo precio.
--
-- Qué se mueve y qué no:
--   * El ingreso de la línea (movimientos_materiales con su
--     orden_compra_detalle_id) toma el precio final, solo si todavía tenía el
--     precio sin IGV de la línea: un precio que alguien corrigió aparte no se pisa.
--   * El despacho que congeló el precio de ese ingreso al salir (el mismo
--     criterio de `identificar_material_movimiento`: primero el ingreso de su
--     propia solicitud, si no el último) y la devolución al proveedor de ese
--     ingreso pasan al mismo precio: el costeo de la OT y del código que
--     recibieron el material sube a lo que costó. Las salidas generales no
--     congelan precio y lo toman del ingreso al leerse (`precio_de_salida`).
--     Los cierres de código ya registrados no cambian: son evidencia.
--   * Lo que se paga no sube (7 × 25.00 = 175.00 con factura y sin ella; la
--     línea escrita sin IGV pierde su IGV y baja). La OC aprobada no vuelve a
--     Aprobación: el monto aprobado acompaña al nuevo monto sin IGV.
--   * Con el comprobante ya adjunto no se cambia (corregir_orden_compra).
--   * El kardex no tiene historial propio: el precio de antes queda en la
--     corrección de la OC (antes y después de cada línea), y la bitácora de la
--     OT anota «Ingreso a almacén actualizado» a nombre de quien lo registró.
--
-- Sin `drop`, sin borrar filas, idempotente. Para deshacerla: el respaldo de
-- antes de aplicarla trae la función como estaba.
-- =============================================================================

-- La función se reemplaza entera: si cambió desde que se escribió esta
-- migración, se detiene sin tocar nada.
do $guarda$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.oid = 'public.fn_compra_sin_factura_precio_final()'::regprocedure;
  if v_md5 is null or not (v_md5 = any (array['20e9716a4a44185c1b7d501dfa6a8c15', '3c0f61083be2682949c00bfbeb637747'])) then
    raise exception 'fn_compra_sin_factura_precio_final cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v_md5;
  end if;
end $guarda$;

create or replace function public.fn_compra_sin_factura_precio_final()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_ing record;
  v_pen numeric;
  v_tc  numeric;
begin
  if old.con_factura and not new.con_factura then
    -- Sin factura el IGV no se recupera: es costo. Lo que ya entró al almacén
    -- con el precio sin IGV de la línea pasa al precio final (20261203520000),
    -- y con él lo que tomó ese precio del ingreso: el despacho que lo congeló
    -- al salir (el mismo criterio de `identificar_material_movimiento`) y la
    -- devolución al proveedor de ese ingreso.
    for v_ing in
      select m.id, m.material_id, m.precio_unitario as viejo, d.precio_con_igv as nuevo
        from public.movimientos_materiales m
        join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
       where d.orden_compra_id = new.id
         and d.precio_con_igv is not null
         and m.tipo = 'INGRESO'
         and m.precio_unitario is not distinct from d.precio_unitario
    loop
      update public.movimientos_materiales s
         set precio_unitario = v_ing.nuevo
       where s.tipo = 'DESPACHO'
         and s.material_id = v_ing.material_id
         and s.precio_unitario = v_ing.viejo
         and (select i.id
                from public.movimientos_materiales i
               where i.material_id = s.material_id and i.tipo = 'INGRESO' and i.precio_unitario is not null
                 and i.moneda in ('PEN', 'USD') and i.registrado_en <= s.registrado_en
               order by case when i.requerimiento_detalle_id = s.requerimiento_detalle_id then 0 else 1 end,
                        i.registrado_en desc, i.id
               limit 1) = v_ing.id;
      update public.movimientos_materiales s
         set precio_unitario = v_ing.nuevo
       where s.tipo = 'DEVOLUCION_PROVEEDOR'
         and s.devuelve_ingreso = v_ing.id
         and s.precio_unitario = v_ing.viejo;
      update public.movimientos_materiales
         set precio_unitario = v_ing.nuevo
       where id = v_ing.id;
    end loop;

    update public.orden_compra_material_detalles
       set precio_unitario = precio_con_igv, precio_con_igv = null
     where orden_compra_id = new.id and precio_con_igv is not null;

    -- Lo que se paga no sube (7 × 25.00 = 175.00 con factura y sin ella; la
    -- línea sin IGV pierde su IGV y baja), así que lo que Gerencia aprobó
    -- sigue valiendo: el monto aprobado acompaña al nuevo monto sin IGV, y la
    -- OC no vuelve a Aprobación (`evaluar_aprobacion_compra` compara con él).
    if new.aprobacion = 'APROBADA' then
      select coalesce(sum(d.cantidad * coalesce(d.precio_unitario, 0)), 0) into v_pen
        from public.orden_compra_material_detalles d where d.orden_compra_id = new.id;
      if new.moneda = 'USD' then
        v_tc := public.tipo_cambio_venta(current_date);
        v_pen := case when v_tc is null then null else round(v_pen * v_tc, 2) end;
      else
        v_pen := round(v_pen, 2);
      end if;
      if v_pen is not null then
        update public.ordenes_compra_materiales
           set monto_aprobado_pen = greatest(coalesce(monto_aprobado_pen, 0), v_pen)
         where id = new.id and monto_aprobado_pen is distinct from greatest(coalesce(monto_aprobado_pen, 0), v_pen);
      end if;
    end if;
  end if;
  return null;
end;
$function$;

revoke all on function public.fn_compra_sin_factura_precio_final() from public, anon, authenticated;

comment on function public.fn_compra_sin_factura_precio_final() is
  'Al pasar una OC a «sin factura», la línea escrita con IGV queda con ese precio como final, y su ingreso al almacén pasa al mismo precio (migración 20261203520000).';
