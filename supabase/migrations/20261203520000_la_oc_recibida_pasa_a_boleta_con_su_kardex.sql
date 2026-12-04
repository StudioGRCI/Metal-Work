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
-- OC quedaba sin salida. DKS decidió el 2026-12-03 permitirlo y que el kardex y
-- el costeo de esa OC se recalculen.
--
-- La regla: lo que ya entró al almacén no se corrige a mano (su cantidad y su
-- precio quedaron en el kardex), así que al cambiar el comprobante la base lo
-- pasa sola y **lo que se paga no cambia**, en los dos sentidos:
--   * a «sin factura»: el precio final de la línea recibida es lo que se paga
--     con IGV (el escrito con IGV, o el sin IGV × 1.18). Sin esto, la línea
--     escrita sin IGV perdía su IGV, la OC bajaba y Tesorería no podía pagar lo
--     que cobra la boleta.
--   * a «con factura» (el clic equivocado, o el proveedor que al final sí
--     factura): lo que se pagaba pasa a ser el precio con IGV y la línea saca
--     de él su precio sin IGV. Sin esto el total subía un 18 % y no había
--     cómo deshacerlo.
--   Lo que todavía no entró sigue como antes y se corrige en la misma ventana.
--
-- Qué se mueve y qué no:
--   * El ingreso de la línea, el despacho que congeló su precio al salir (el
--     mismo criterio de `identificar_material_movimiento`: primero el ingreso
--     de su propia solicitud, si no el último) y la devolución al proveedor de
--     ese ingreso pasan al precio nuevo, solo si tenían el de la línea: un
--     precio que alguien corrigió aparte no se pisa. Las salidas generales no
--     congelan precio y lo toman del ingreso al leerse (`precio_de_salida`,
--     el último ingreso del material antes de la salida). Los cierres de
--     código ya registrados no cambian: son evidencia.
--   * Lo devuelto sin reposición que todavía espera su dinero cambia de quien
--     lo pide: con boleta, Tesorería (`avisar_reembolso_a_tesoreria`); con
--     factura, Contabilidad con la nota de crédito. El aviso de cuando se
--     devolvió le llegó al otro, así que sale uno nuevo, con lo que vale ahora.
--   * La OC aprobada no vuelve a Aprobación por lo que ya entró: el monto
--     aprobado se mueve lo mismo que el monto sin IGV de esas líneas, con su
--     signo, así que una ida y vuelta lo deja donde estaba. Lo que no entró
--     pasa por Aprobación como siempre.
--   * Lo que el taller devolvió de un despacho que se movió vuelve con el
--     mismo precio: si no, sería el último ingreso del material con el precio
--     viejo y la salida siguiente lo tomaría.
--   * Con el comprobante ya adjunto no se cambia (corregir_orden_compra).
--   * El kardex no tiene historial propio: el precio de antes queda en la
--     corrección de la OC (antes y después de cada línea), y la bitácora de la
--     OT anota «Ingreso a almacén actualizado» a nombre de quien lo registró.
--   * Con líneas sin IGV, × 1.18 y ÷ 1.18 redondean a diez decimales y el
--     total se redondea por línea: puede moverse hasta medio céntimo por
--     línea (seis líneas de 0.85 sin IGV: 6.02 con factura, 6.00 con boleta).
--   * El aviso que ya le llegó a Tesorería o a Contabilidad por lo devuelto y
--     que todavía no leyó se da por leído cuando la OC cambia de lado: queda en
--     su historial y le llega el nuevo al que le toca. Sin eso, tras una ida y
--     vuelta Tesorería tenía «págale sin eso» y Contabilidad «espera la nota de
--     crédito» por lo mismo, y lo devuelto se podía descontar dos veces.
--   * La OC cuya factura ya tiene Contabilidad, registrada o en borrador (con
--     su propio PDF, o una factura de varias OC), no pasa a «sin factura»: la
--     factura queda y el IGV se recupera con ella. Con el borrador también,
--     porque al completarlo quedaría registrada sobre una OC sin factura.
--     `corregir_orden_compra` solo mira el anexo de la propia OC, así que la
--     traba va aquí, y la pantalla lo sabe por
--     `factura_de_la_compra_en_contabilidad`.
--   * El despacho que congeló el precio de lo que volvió del taller, y no el
--     del ingreso de la OC, no se mueve.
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
  if v_md5 is null or not (v_md5 = any (array['20e9716a4a44185c1b7d501dfa6a8c15', '6bef428d9d91a0d1bf55e5f16c124fa2'])) then
    raise exception 'fn_compra_sin_factura_precio_final cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v_md5;
  end if;
end $guarda$;

create or replace function public.fn_compra_sin_factura_precio_final()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_lin    record;
  v_ing    record;
  v_dev    record;
  v_nombre text;
  v_antes  numeric;
  v_cambia numeric := 0;
  v_tc     numeric;
  v_m0     numeric;
  v_m1     numeric;
  v_retirados boolean := false;
  v_factura   text;
begin
  if old.con_factura is not distinct from new.con_factura then
    return null;
  end if;
  v_nombre := public.nombre_de_oc(new.numero, new.referencia);
  -- Con su factura en Contabilidad, registrada o en borrador, el IGV se
  -- recupera: no pasa a boleta. `corregir_orden_compra` solo mira el anexo de
  -- la propia OC, y la factura que Contabilidad registra con su PDF, o la de
  -- varias OC, no lo es. El borrador cuenta: al completarlo quedaría
  -- registrado sobre una OC sin factura, con el IGV como costo en el kardex.
  if not new.con_factura then
    v_factura := public.factura_de_la_compra_en_contabilidad_sin_permiso(new.id);
    if v_factura is not null then
      raise exception 'Contabilidad ya tiene la factura % de la %: ya no pasa a sin factura. Si el proveedor la cambió por una boleta, consúltalo con Contabilidad: mientras esa factura siga en Adquisiciones, la OC va con factura.',
        v_factura, v_nombre using errcode = 'check_violation';
    end if;
  end if;
  select coalesce(sum(d.cantidad * coalesce(d.precio_unitario, 0)), 0) into v_antes
    from public.orden_compra_material_detalles d where d.orden_compra_id = new.id;

  -- Lo que ya entró al almacén ya no se corrige (corregir_orden_compra), así
  -- que la base lo pasa sola y lo que se paga no cambia (20261203520000):
  --   * a «sin factura», el IGV ya no se recupera y es costo: la línea queda
  --     con lo que se paga con IGV como precio final (el escrito con IGV, o el
  --     sin IGV × 1.18);
  --   * a «con factura», el IGV se recupera: lo que se pagaba pasa a ser el
  --     precio con IGV, y la línea saca de él su precio sin IGV.
  -- Con el precio de la línea se mueve lo que lo tomó del ingreso: el ingreso,
  -- el despacho que lo congeló al salir (el mismo criterio de
  -- `identificar_material_movimiento`), lo que el taller devolvió de ese
  -- despacho y la devolución al proveedor de ese ingreso. Un precio que
  -- alguien corrigió aparte no se pisa.
  for v_lin in
    select d.id, d.cantidad, d.precio_unitario as viejo,
           case when new.con_factura then round(d.precio_unitario::numeric(40, 20) / 1.18, 10)
                else coalesce(d.precio_con_igv, round(d.precio_unitario * 1.18, 10)) end as nuevo,
           case when new.con_factura then d.precio_unitario end as con_igv
      from public.orden_compra_material_detalles d
     where d.orden_compra_id = new.id
       and d.precio_unitario is not null
       and exists (select 1 from public.movimientos_materiales m
                    where m.orden_compra_detalle_id = d.id and m.tipo = 'INGRESO')
  loop
    for v_ing in
      select m.id, m.material_id
        from public.movimientos_materiales m
       where m.orden_compra_detalle_id = v_lin.id and m.tipo = 'INGRESO'
         and m.precio_unitario = v_lin.viejo
    loop
      with despachos as (
        update public.movimientos_materiales s
           set precio_unitario = v_lin.nuevo
         where s.tipo = 'DESPACHO'
           and s.material_id = v_ing.material_id
           and s.precio_unitario = v_lin.viejo
           and (select i.id
                  from public.movimientos_materiales i
                 where i.material_id = s.material_id and i.tipo = 'INGRESO' and i.precio_unitario is not null
                   and i.moneda in ('PEN', 'USD') and i.registrado_en <= s.registrado_en
                 order by case when i.requerimiento_detalle_id = s.requerimiento_detalle_id then 0 else 1 end,
                          i.registrado_en desc, i.id
                 limit 1) = v_ing.id
        returning s.id)
      -- Lo que el taller devolvió de ese despacho vuelve con su precio
      -- (`registrar_ingreso_almacen`): si no, sería el último ingreso del
      -- material con el precio viejo, y la salida siguiente lo tomaría.
      update public.movimientos_materiales r
         set precio_unitario = v_lin.nuevo
        from despachos x
       where r.tipo = 'INGRESO' and r.devolucion_de = x.id and r.precio_unitario = v_lin.viejo;
      update public.movimientos_materiales s
         set precio_unitario = v_lin.nuevo
       where s.tipo = 'DEVOLUCION_PROVEEDOR'
         and s.devuelve_ingreso = v_ing.id
         and s.precio_unitario = v_lin.viejo;
      update public.movimientos_materiales
         set precio_unitario = v_lin.nuevo
       where id = v_ing.id;
    end loop;
    update public.orden_compra_material_detalles
       set precio_unitario = v_lin.nuevo, precio_con_igv = v_lin.con_igv
     where id = v_lin.id;
    v_cambia := v_cambia + v_lin.cantidad * (v_lin.nuevo - v_lin.viejo);
  end loop;

  if not new.con_factura then
    -- Lo que todavía no entró se corrige en la misma ventana: el precio
    -- escrito con IGV queda como precio final (20261203510000).
    update public.orden_compra_material_detalles
       set precio_unitario = precio_con_igv, precio_con_igv = null
     where orden_compra_id = new.id and precio_con_igv is not null;
  end if;

  -- Lo que Almacén devolvió sin reposición y todavía espera su dinero: con
  -- factura lo pide Contabilidad con la nota de crédito; con boleta, Tesorería
  -- (20261126975000). El aviso salió al devolverlo, según cómo era la OC
  -- entonces: ahora le toca al otro, con lo que vale al precio nuevo.
  for v_dev in
    select m.id, coalesce(m.moneda, new.moneda)::text as moneda,
           round(x.falta * m.precio_unitario, 2) as vale,
           format('Almacén devolvió %s de %s y el proveedor no lo repone; la OC pasó a %s.',
                  concat_ws(' ', public.cantidad_en_texto(x.falta), um.codigo), mt.descripcion,
                  case when new.con_factura then 'con factura' else 'sin factura' end) as texto
      from public.movimientos_materiales m
      join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
      join public.materiales mt on mt.id = m.material_id
      left join public.unidades_medida um on um.id = mt.unidad_medida_id
      cross join lateral (
        select m.cantidad::numeric - coalesce((select sum(r.cantidad::numeric) from public.movimientos_materiales r
                                                 where r.repone_devolucion = m.id), 0) as falta) x
     where d.orden_compra_id = new.id
       and m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone and x.falta > 0
       and not exists (select 1 from public.notas_credito_compra n where n.devolucion_id = m.id and n.anulado_en is null)
       and not public.devolucion_reembolsada(m.id)
     order by m.registrado_en, m.id
  loop
    if not v_retirados then
      -- El aviso de antes era para el otro lado, o es el mismo que va a salir
      -- de nuevo: el que no se leyó se da por leído, y queda en el historial.
      update public.notificaciones
         set leida_en = now()
       where origen_tabla = 'ordenes_compra_materiales' and origen_id = new.id and leida_en is null
         and (titulo like 'Espera la nota de crédito: %'
              or (ruta like '/tesoreria/por-pagar%'
                  and (titulo like 'Pide el reembolso: %' or titulo like 'Págala sin lo devuelto: %'
                       or titulo like 'Devuelto al proveedor: %')));
      v_retirados := true;
    end if;
    -- A boleta no llega la OC con su factura en Contabilidad (la traba de
    -- arriba): sin factura, lo devuelto lo pide Tesorería.
    if new.con_factura then
      perform public.avisar_a_permiso('adquisiciones.registrar', 'Espera la nota de crédito: ' || v_nombre,
        v_dev.texto || ' Registra su nota de crédito contra la factura.', '/adquisiciones?vista=facturas#notas-credito',
        'ordenes_compra_materiales', new.id);
    else
      perform public.avisar_reembolso_a_tesoreria(new.id, v_nombre, v_dev.vale, v_dev.moneda, v_dev.texto);
    end if;
  end loop;

  -- Lo que se paga por lo que ya entró no cambia, así que lo que Gerencia
  -- aprobó sigue valiendo para eso: el monto aprobado se mueve lo mismo que el
  -- monto sin IGV de esas líneas, con su signo (sube al ir a boleta y baja lo
  -- mismo al volver: una ida y vuelta lo deja donde estaba). Se parte del
  -- monto de antes si es mayor, y los dos se pasan a soles con el cambio de
  -- hoy: que suba el dólar no la manda a Gerencia por el comprobante. Lo que
  -- todavía no entró pasa por Aprobación como siempre
  -- (`evaluar_aprobacion_compra` compara con el monto aprobado).
  if new.aprobacion = 'APROBADA' and v_cambia <> 0 then
    v_tc := case when new.moneda = 'USD' then public.tipo_cambio_venta(current_date) else 1 end;
    if v_tc is not null then
      v_m0 := round(v_antes * v_tc, 2);
      v_m1 := round((v_antes + v_cambia) * v_tc, 2);
      update public.ordenes_compra_materiales
         set monto_aprobado_pen = greatest(coalesce(monto_aprobado_pen, 0), v_m0) + v_m1 - v_m0
       where id = new.id;
    end if;
  end if;
  return null;
end;
$function$;

revoke all on function public.fn_compra_sin_factura_precio_final() from public, anon, authenticated;

comment on function public.fn_compra_sin_factura_precio_final() is
  'Al cambiar si la OC va con factura, lo que ya entró al almacén conserva lo que se paga: la línea, su ingreso, el despacho que congeló su precio y su devolución al proveedor pasan al precio nuevo; lo devuelto sin reposición se le pide a quien toca, y la OC aprobada sigue aprobada (migración 20261203520000).';

-- El número de la factura que Contabilidad tiene de la OC, registrada (la
-- misma cuenta de `compra_con_factura_registrada`) o en borrador, para decirlo
-- al rechazar el paso a boleta. Interna.
create or replace function public.factura_de_la_compra_en_contabilidad_sin_permiso(p_compra uuid)
 returns text
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select x.numero
    from (select a.numero_documento as numero, 1 as orden
            from public.facturas_de_la_compra(p_compra) f
            join public.adquisiciones a on a.id = f.adquisicion_id
           where a.tipo not in ('RECIBO_HONORARIOS', 'OTRO')
          union all
          select a.numero_documento, 2
            from public.adquisiciones a
           where a.estado = 'BORRADOR' and a.tipo not in ('RECIBO_HONORARIOS', 'OTRO')
             and (a.orden_compra_id = p_compra
                  or exists (select 1 from public.adquisiciones_ordenes_compra l
                              where l.adquisicion_id = a.id and l.orden_compra_id = p_compra and l.quitada_en is null))) x
   order by x.orden, x.numero
   limit 1;
$function$;

revoke all on function public.factura_de_la_compra_en_contabilidad_sin_permiso(uuid) from public, anon, authenticated;

comment on function public.factura_de_la_compra_en_contabilidad_sin_permiso(uuid) is
  'El número de la factura que Contabilidad tiene de la OC, registrada (la misma cuenta de `compra_con_factura_registrada`) o en borrador, o nada. La llama la base, no la gente (migración 20261203520000).';

-- «Corregir» traba «Sin factura» si Contabilidad ya tiene la factura de la
-- OC, registrada o en borrador. Se lo dice la base con la misma cuenta de la
-- traba (la factura propia, la de varias OC y el borrador), solo el número y
-- de la OC que la política le deja ver.
create or replace function public.factura_de_la_compra_en_contabilidad(p_compra uuid)
 returns text
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.exigir_permiso('compras.crear');
  if not exists (select 1 from public.ordenes_compra_materiales c
                  where c.id = p_compra and public.puede_ver_compra(c.requerimiento_id)) then
    return null;
  end if;
  return public.factura_de_la_compra_en_contabilidad_sin_permiso(p_compra);
end;
$function$;

revoke all on function public.factura_de_la_compra_en_contabilidad(uuid) from public, anon;
grant execute on function public.factura_de_la_compra_en_contabilidad(uuid) to authenticated;

comment on function public.factura_de_la_compra_en_contabilidad(uuid) is
  'El número de la factura que Contabilidad ya tiene de la OC, registrada o en borrador, o nada: con ella la OC ya no pasa a sin factura, y «Corregir» lo dice antes. La lee quien corrige compras (compras.crear) (migración 20261203520000).';

-- Qué líneas de la OC ya entraron al almacén: «Corregir» las traba y dice qué
-- precio les va a quedar si cambia el comprobante. Logística no lee el kardex
-- (`movimientos_materiales` pide `almacen.ver`), así que se lo dice la base:
-- solo los ids de las líneas, nada del movimiento.
create or replace function public.lineas_de_la_compra_que_entraron(p_compra uuid)
 returns table (detalle_id uuid)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.exigir_permiso('compras.crear');
  return query
  select d.id
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
   where d.orden_compra_id = p_compra
     -- Solo de la OC que la política le deja ver (como las demás de OC, 20261203610000).
     and public.puede_ver_compra(c.requerimiento_id)
     and exists (select 1 from public.movimientos_materiales m
                  where m.orden_compra_detalle_id = d.id and m.tipo = 'INGRESO');
end;
$function$;

revoke all on function public.lineas_de_la_compra_que_entraron(uuid) from public, anon;
grant execute on function public.lineas_de_la_compra_que_entraron(uuid) to authenticated;

comment on function public.lineas_de_la_compra_que_entraron(uuid) is
  'Las líneas de la OC que ya tienen ingreso al almacén, para que «Corregir» las trabe y diga qué precio les queda al cambiar el comprobante. La lee quien corrige compras (compras.crear); no dice nada del movimiento (migración 20261203520000).';
