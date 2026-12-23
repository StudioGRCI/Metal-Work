-- =============================================================================
-- LA OC CON BOLETA DADA POR PAGADA CON MENOS NO SE QUEDA PAGADA SOLA
-- -----------------------------------------------------------------------------
-- Hallazgo de la supervisión del 2026-12-23 (informe 04):
--
-- Tesorería puede dar por pagada una OC con boleta con menos de su total
-- («Sí, queda pagada»: un descuento del proveedor). Esa decisión se toma
-- contando lo que ya se pagó antes. Si después se anula uno de esos pagos
-- anteriores (el voucher era de otra compra), la OC seguía leyéndose pagada
-- con lo que de verdad se debe, y la base rechazaba el pago de lo que falta
-- («ya está pagada»): no había salida.
--
-- Desde aquí, ese pago anterior no se anula mientras esté vigente el que dio
-- la OC por pagada contando con él: primero se anula ese y se vuelve a
-- registrar con lo que de verdad quedó pagado. Es la misma regla de la orden
-- de servicio (migración 20261022165000). Si la OC ya tiene su comprobante
-- registrado o en camino, ya no se paga por la boleta: el aviso dice que lo
-- que falte se paga por él. Si una factura registrada la cubre entera, la
-- marca ya no cuenta y no se traba nada. El pago que completa el total no
-- cambia: anulado uno anterior, la OC vuelve a deber lo que falta, como ya
-- hacía.
--
-- La anulación ya bloquea la OC (`bloquear_cierre`) igual que el pago que la
-- registra: los dos no se cruzan.
--
-- Idempotente. No borra datos. Sin `drop`: la función se reemplaza.
-- =============================================================================

-- 0. La guarda: la función que se redefine es la que el repositorio conoce -------------------------
do $$
declare
  conocidas constant jsonb := '{
    "anular_pago_compra(uuid,text)": ["c13e82ac35f611fd39ee655be4ff522c", "99cf2c79a9bca8e1592fa6a31756c845"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. El pago anterior al que la dio por pagada con menos no se anula antes que ese -----------------
CREATE OR REPLACE FUNCTION public.anular_pago_compra(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_pago   public.pagos_orden_compra%rowtype;
  v_cierre uuid[];
  v_nombre text;
  v_n      integer;
  v_dev    record;
  v_marca  record;
  v_comp   text;
  v_entera boolean;
  v_camino boolean := false;
begin
  perform public.exigir_permiso('tesoreria.registrar_pagos');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_pago from public.pagos_orden_compra where id = p_id;
  if not found then raise exception 'Ese pago no existe.' using errcode = 'check_violation'; end if;
  v_cierre := public.bloquear_cierre(array[v_pago.orden_compra_id]);
  select * into v_pago from public.pagos_orden_compra where id = p_id for update;
  if v_pago.anulado_en is not null then return p_id; end if;
  select public.nombre_de_oc(c.numero, c.referencia) into v_nombre
    from public.ordenes_compra_materiales c where c.id = v_pago.orden_compra_id;
  select count(*) into v_n from public.devoluciones_orden_compra
   where orden_compra_id = v_pago.orden_compra_id and anulado_en is null;
  if v_n > 0 then
    select d.monto, d.moneda, d.fecha, d.operacion into v_dev
      from public.devoluciones_orden_compra d
     where d.orden_compra_id = v_pago.orden_compra_id and d.anulado_en is null
     order by d.fecha desc, d.creado_en desc limit 1;
    raise exception '%', 'La ' || v_nombre
      || case when v_n = 1
              then ' tiene registrada la devolución de ' || case when v_dev.moneda = 'USD' then 'US$ ' else 'S/ ' end
                   || to_char(v_dev.monto, 'FM999G999G990D00') || ' del ' || to_char(v_dev.fecha, 'DD/MM/YYYY')
                   || coalesce(' (op. ' || v_dev.operacion || ')', '')
              else ' tiene registradas ' || v_n || ' devoluciones del proveedor (la última, de '
                   || case when v_dev.moneda = 'USD' then 'US$ ' else 'S/ ' end
                   || to_char(v_dev.monto, 'FM999G999G990D00') || ' del ' || to_char(v_dev.fecha, 'DD/MM/YYYY') || ')' end
      || ': lo que el proveedor devolvió ya está contado. Si este pago además no salió, anula antes '
      || case when v_n = 1 then 'la devolución' else 'las devoluciones' end || ' en «OC con boleta» y después este pago.'
      using errcode = 'check_violation';
  end if;
  -- El pago que dio la OC por pagada con menos de su total se registró contando
  -- este (después de ese ya no entra ningún pago): sin este, la OC seguiría
  -- leyéndose pagada con lo que de verdad se debe, y no se le podría pagar lo
  -- que falta. Primero se anula ese, como en la orden de servicio.
  select x.monto, x.moneda, x.fecha_pago into v_marca
    from public.pagos_orden_compra x
   where x.orden_compra_id = v_pago.orden_compra_id and x.anulado_en is null
     and x.cancela_sin_completar and x.id <> p_id
     and (x.creado_en, -x.monto, x.id) > (v_pago.creado_en, -v_pago.monto, v_pago.id)
   order by x.creado_en desc limit 1;
  -- Si una factura registrada la cubre entera, la marca ya no cuenta para la
  -- OC (`compras_con_boleta_por_pagar`): anular este no la deja pagada sin
  -- deberlo, la factura toma lo que quede. Ahí no se traba nada.
  if found then
    select pd.factura, coalesce(pd.entera, false) into v_comp, v_entera
      from public.pago_directo_de_la_compra(v_pago.orden_compra_id) pd;
    if v_comp is null then
      select e.numero, true into v_comp, v_camino from public.comprobante_en_camino(v_pago.orden_compra_id) e
       where e.origen in ('LOGISTICA', 'BORRADOR');
    end if;
    -- Con su comprobante registrado o en camino, la OC ya no se paga por la
    -- boleta: «vuelve a registrarlo» no se podría, y se dice por dónde se paga.
    if not (v_comp is not null and not v_camino and v_entera) then
      raise exception 'El pago de % % del % dio por pagada la % con menos de su total contando este: %',
        case when v_marca.moneda = 'USD' then 'US$' else 'S/' end, to_char(v_marca.monto, 'FM999G999G990D00'),
        to_char(v_marca.fecha_pago, 'DD/MM/YYYY'), v_nombre,
        case when v_comp is null then 'anula primero ese y vuelve a registrarlo con lo que de verdad quedó pagado.'
             when v_camino then 'anula primero ese. Lo que de verdad falte se paga por su comprobante ' || v_comp
                                || ' en Cuentas por pagar cuando Contabilidad lo registre.'
             else 'anula primero ese. Lo que de verdad falte se paga por su comprobante ' || v_comp || ' en «Facturas por pagar».' end
        using errcode = 'check_violation';
    end if;
  end if;
  perform public.caja_anular_por_pago('PAGO_ORDEN_COMPRA', p_id, p_motivo, 'pago');
  update public.pagos_orden_compra
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  perform set_config('metalwork.conciliacion_por', 'se anuló un pago por la boleta de la ' || v_nombre, true);
  perform public.conciliar_pago_directo(v_cierre);
  perform set_config('metalwork.conciliacion_por', '', true);
  return p_id;
end;
$function$;

comment on function public.anular_pago_compra(uuid, text) is
  'Tesorería anula, con su motivo, un pago directo de una OC con boleta que no salió o que se registró mal: su egreso sale de la caja y, si una factura lo había tomado, deja de tomarlo. No mientras la OC tenga una devolución vigente, ni antes del pago vigente que dio la OC por pagada con menos de su total contando este: primero se anula ese (20270116100000). Exige tesoreria.registrar_pagos.';
