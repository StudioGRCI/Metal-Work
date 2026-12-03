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
--   * Las salidas que no congelaron su precio lo toman del último ingreso
--     (`precio_de_salida`), así que el costeo de los códigos que usaron ese
--     material sube a lo que de verdad costó. Las salidas con precio congelado y
--     los cierres de código ya registrados no cambian: son evidencia.
--   * El total de la OC no cambia en las líneas con IGV (7 × 25.00 = 175.00 con
--     factura y con boleta); las líneas sin IGV pierden su IGV y el total baja.
--   * Con el comprobante ya adjunto no se cambia (corregir_orden_compra).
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
  if v_md5 is null or not (v_md5 = any (array['20e9716a4a44185c1b7d501dfa6a8c15', '541daa7ea72d2ad5cc1edb018b26647f'])) then
    raise exception 'fn_compra_sin_factura_precio_final cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v_md5;
  end if;
end $guarda$;

create or replace function public.fn_compra_sin_factura_precio_final()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if old.con_factura and not new.con_factura then
    -- Sin factura el IGV no se recupera: es costo. Lo que ya entró al almacén
    -- con el precio sin IGV de la línea pasa al precio final (20261203520000).
    update public.movimientos_materiales m
       set precio_unitario = d.precio_con_igv
      from public.orden_compra_material_detalles d
     where d.orden_compra_id = new.id
       and d.precio_con_igv is not null
       and m.orden_compra_detalle_id = d.id
       and m.tipo = 'INGRESO'
       and m.precio_unitario is not distinct from d.precio_unitario;
    update public.orden_compra_material_detalles
       set precio_unitario = precio_con_igv, precio_con_igv = null
     where orden_compra_id = new.id and precio_con_igv is not null;
  end if;
  return null;
end;
$function$;

revoke all on function public.fn_compra_sin_factura_precio_final() from public, anon, authenticated;

comment on function public.fn_compra_sin_factura_precio_final() is
  'Al pasar una OC a «sin factura», la línea escrita con IGV queda con ese precio como final, y su ingreso al almacén pasa al mismo precio (migración 20261203520000).';
