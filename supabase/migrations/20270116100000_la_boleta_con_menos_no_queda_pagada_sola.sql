-- =============================================================================
-- LA OC CON BOLETA DADA POR PAGADA CON MENOS NO SE QUEDA PAGADA SOLA
-- -----------------------------------------------------------------------------
-- Hallazgo de la supervisión del 2026-12-23 (informe 04):
--
-- Tesorería puede dar por pagada una OC con boleta con menos de su total
-- («Sí, queda pagada»: un descuento del proveedor). Esa decisión se toma
-- contando lo que ya se pagó antes. Si después se anulaba uno de esos pagos
-- anteriores (el voucher era de otra compra), la OC seguía leyéndose pagada
-- con lo que de verdad se debe, y la base rechazaba el pago de lo que falta
-- («ya está pagada»): no había salida.
--
-- Desde aquí, la marca vale mientras sigan vigentes los pagos con los que
-- contó. Si se anula uno registrado antes que ella, deja de contar: la OC
-- vuelve a deber lo que falta, se le puede pagar, y si el descuento sigue en
-- pie Tesorería lo vuelve a decir con el pago siguiente. Se mira al leer, así
-- que vale por cualquier camino que deje la OC sin su factura (la corrección
-- que le quita la OC, el anexo anulado) y no traba ninguna anulación: la
-- primera versión, una traba al anular como en la orden de servicio
-- (20261022165000), mandaba anular pagos que sí salieron cuando la OC ya
-- tenía su factura (tres revisiones lo mostraron).
--
-- Producción, el 2026-12-23: ninguna OC tiene hoy un pago con esa marca, así
-- que no cambia cómo se lee ninguna.
--
-- La anulación del pago guarda ahora la hora en que de verdad se anuló
-- (`clock_timestamp()`), no la del comienzo de su transacción: si esperó a que
-- entrara el pago que dio la OC por pagada, queda después de él.
--
-- Idempotente. No borra datos. Sin `drop`: la función se reemplaza y
-- conserva sus permisos.
-- =============================================================================

-- 0. La guarda: la función que se redefine es la que el repositorio conoce -------------------------
do $$
declare
  conocidas constant jsonb := '{
    "pago_que_cancela_la_compra(uuid,uuid)": ["44c83deed88e021ca30156ecde9e88cd", "a4d2dfecfe24ce26ef2a5f9773fe600b"],
    "anular_pago_compra(uuid,text)": ["c13e82ac35f611fd39ee655be4ff522c", "5d952223f29d9b62f6d58154fc61c70a"]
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

-- 1. La marca deja de contar si se anula un pago con el que contó ---------------------------------
CREATE OR REPLACE FUNCTION public.pago_que_cancela_la_compra(p_compra uuid, p_sin uuid)
 RETURNS TABLE(pago_id uuid, sin_completar boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with ev as (
    -- La marca vale mientras sigan vigentes los pagos con los que contó: si
    -- después se anuló uno registrado antes que ella, deja de contar
    -- (migración 20270116100000).
    select p.id, p.creado_en, p.monto as delta,
           p.cancela_sin_completar
             and not exists (select 1 from public.pagos_orden_compra x
                              where x.orden_compra_id = p.orden_compra_id and x.anulado_en is not null
                                and (x.creado_en, -x.monto, x.id) < (p.creado_en, -p.monto, p.id)
                                and x.anulado_en > p.creado_en) as marca,
           false as devolucion
      from public.pagos_orden_compra p
     where p.orden_compra_id = p_compra and p.anulado_en is null
    union all
    select d.id, d.creado_en, -d.monto, d.deja_pagada, true
      from public.devoluciones_orden_compra d
     where d.orden_compra_id = p_compra and d.anulado_en is null and d.id is distinct from p_sin
  ),
  acum as (
    select e.*, row_number() over w as orden, sum(e.delta) over w as neto
      from ev e
    window w as (order by e.creado_en, e.delta desc, e.id rows unbounded preceding)
  ),
  -- Lo último que dijo Tesorería: un pago marcado o una devolución.
  ultima as (select a.* from acum a where a.marca or a.devolucion order by a.orden desc limit 1),
  tot as (select public.total_orden_compra(p_compra) as v),
  marcado as (select u.id, u.devolucion from ultima u cross join tot t where u.marca and u.neto > 0 and u.neto < t.v),
  llego as (
    select a.id from acum a
     cross join tot t
     where a.delta > 0 and a.neto >= t.v and a.neto - a.delta < t.v
       and (select coalesce(sum(x.delta), 0) from ev x) >= t.v
     order by a.orden desc limit 1
  )
  select case when exists (select 1 from marcado) then (select m.id from marcado m where not m.devolucion)
              else (select l.id from llego l) end,
         exists (select 1 from marcado);
$function$;

-- 2. La anulación lleva la hora en que de verdad se anuló -----------------------------------------
-- La marca se compara con la hora de la anulación. `now()` es la del comienzo de la transacción:
-- una anulación que esperó a que entrara el pago que da la OC por pagada (las dos traban la OC)
-- quedaba con una hora anterior a él y la marca seguía contando.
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
  perform public.caja_anular_por_pago('PAGO_ORDEN_COMPRA', p_id, p_motivo, 'pago');
  update public.pagos_orden_compra
     -- La hora de la anulación es la de ahora, no la del comienzo de la transacción: si esperó
     -- a que entrara un pago de la misma OC, queda después de él (migración 20270116100000).
     set anulado_por = public.usuario_actual(), anulado_en = clock_timestamp(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  perform set_config('metalwork.conciliacion_por', 'se anuló un pago por la boleta de la ' || v_nombre, true);
  perform public.conciliar_pago_directo(v_cierre);
  perform set_config('metalwork.conciliacion_por', '', true);
  return p_id;
end;
$function$;

comment on function public.pago_que_cancela_la_compra(uuid, uuid) is
  'Si una OC con boleta está cancelada sin llegar al total (lo último que dijo Tesorería: un pago que la dio por cancelada o una devolución que la dejó pagada) y el pago vigente que la cancela, o el que hizo llegar lo neto al total. El pago que la dio por cancelada deja de contar si después se anuló uno registrado antes que él (20270116100000). p_sin deja fuera una devolución. Interna: la llaman las funciones del pago de la OC.';
