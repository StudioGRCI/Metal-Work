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
-- vuelve a deber lo que falta, se le puede pagar, y si el proveedor mantiene
-- la rebaja Tesorería lo vuelve a decir con el pago siguiente. Se mira al
-- leer, así que vale por cualquier camino que deje la OC sin su factura (la
-- corrección que le quita la OC, el anexo anulado) y no traba ninguna
-- anulación: la primera versión, una traba al anular como en la
-- orden de servicio (20261022165000), mandaba anular pagos que sí salieron
-- cuando la OC ya tenía su factura (tres revisiones lo mostraron).
--
-- Con la misma regla: la ventana «Anular el pago» lee de la base lo que
-- quedaría (`compras_con_boleta_por_pagar.sin_completar_al_anular`); la
-- devolución de material cuenta lo que Tesorería dejó de pagar con la marca
-- que vale, sea de un pago o de la devolución en dinero que la dejó pagada
-- (`devolucion_reembolsada`); y los avisos de la OC se cierran con lo que la
-- base cuenta como pagado (`oc_ya_esta_pagada`).
--
-- La anulación del pago guarda ahora la hora en que de verdad se anuló
-- (`clock_timestamp()`), no la del comienzo de su transacción: si esperó a que
-- entrara el pago que dio la OC por pagada, queda después de él.
--
-- Producción, el 2026-12-23: ninguna OC tiene hoy un pago con esa marca, ni
-- un pago que la cancele, ni una devolución: no cambia cómo se lee ninguna.
--
-- Idempotente. No borra datos. Sin `drop`: las funciones se reemplazan y
-- conservan sus permisos.
-- =============================================================================

-- 0. La guarda: la función que se redefine es la que el repositorio conoce -------------------------
do $$
declare
  conocidas constant jsonb := '{
    "pago_que_cancela_la_compra(uuid,uuid)": ["44c83deed88e021ca30156ecde9e88cd", "1830a23c069f293b7b63f7829a991557"],
    "anular_pago_compra(uuid,text)": ["c13e82ac35f611fd39ee655be4ff522c", "5d952223f29d9b62f6d58154fc61c70a"],
    "compras_con_boleta_por_pagar()": ["ee36f014d248d76e91fc06289abaf2cf", "97654bb60686485995f7cc5e69cb9841"],
    "devolucion_reembolsada(uuid)": ["4e8d04d271d9912ee10af5059a2012e6", "7576c1ce4b42c74ceb994ca6cc3c1478"],
    "oc_ya_esta_pagada(uuid)": ["595df5f859ece77a0faefc662ff1ebef", "b65d772dac997343af50bfc962220053"]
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
-- La devolución que dejó la OC pagada no la necesita: con una devolución vigente, la base no deja
-- anular ningún pago de la OC (`anular_pago_compra`).
-- `p_sin` deja fuera una devolución vigente, como antes, o ahora también un pago vigente: lo que
-- diría la OC si se anulara (la ventana «Anular» lo lee de `compras_con_boleta_por_pagar`).
CREATE OR REPLACE FUNCTION public.pago_que_cancela_la_compra(p_compra uuid, p_sin uuid)
 RETURNS TABLE(pago_id uuid, sin_completar boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 1
 SET search_path TO 'public'
AS $function$
  -- Los pagos anulados, con cuándo; el de `p_sin`, como si se anulara ahora.
  with anulados as (
    select x.id, x.creado_en, x.monto, x.anulado_en as cuando
      from public.pagos_orden_compra x
     where x.orden_compra_id = p_compra and x.anulado_en is not null
    union all
    select x.id, x.creado_en, x.monto, 'infinity'::timestamptz
      from public.pagos_orden_compra x
     where x.orden_compra_id = p_compra and x.anulado_en is null and x.id = p_sin
  ),
  -- Una marca vale mientras sigan vigentes los pagos con los que contó: ninguno registrado antes que
  -- ella se anuló después (en el orden de abajo, a la misma hora, el de más monto primero).
  ev as (
    select p.id, p.creado_en, p.monto as delta,
           p.cancela_sin_completar
             and not exists (select 1 from anulados a
                              where (a.creado_en, -a.monto, a.id) < (p.creado_en, -p.monto, p.id) and a.cuando > p.creado_en) as marca,
           false as devolucion
      from public.pagos_orden_compra p
     where p.orden_compra_id = p_compra and p.anulado_en is null and p.id is distinct from p_sin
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
     -- a que entrara un pago de la misma OC, queda después de él (migración 20270122100000).
     set anulado_por = public.usuario_actual(), anulado_en = clock_timestamp(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  perform set_config('metalwork.conciliacion_por', 'se anuló un pago por la boleta de la ' || v_nombre, true);
  perform public.conciliar_pago_directo(v_cierre);
  perform set_config('metalwork.conciliacion_por', '', true);
  return p_id;
end;
$function$;

-- 3. La ventana «Anular el pago» lee de la base lo que quedaría -----------------------------------
-- Antes la pantalla lo adivinaba con los pagos que tenía a la vista. Ahora `sin_completar_al_anular`
-- trae también, para cada pago vigente de la OC dada por pagada con menos, si seguiría así sin él.
CREATE OR REPLACE FUNCTION public.compras_con_boleta_por_pagar()
 RETURNS TABLE(id uuid, numero text, referencia text, proveedor_id uuid, proveedor text, proveedor_documento text, codigo_interno text, moneda text, total numeric, sin_precio boolean, condicion_pago text, dias_credito integer, creado_en timestamp with time zone, vence date, recojo text, pagado numeric, cancelada boolean, ultimo_pago date, comprobante_en_camino text, comprobante_en_camino_origen text, comprobante_en_camino_bucket text, comprobante_en_camino_ruta text, comprobante_en_camino_alcanza boolean, estuvo_en_factura text, factura text, factura_id uuid, factura_saldo numeric, aplicado numeric, de_mas numeric, otra_moneda boolean, devuelto numeric, sin_tomar numeric, otra_factura_id uuid, otra_factura text, otra_saldo numeric, a_mano numeric, a_otras numeric, a_otras_facturas text, entera boolean, pago_que_cancela uuid, sin_completar boolean, facturado numeric, sin_completar_al_anular jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('tesoreria.registrar_pagos') or public.tiene_permiso('tesoreria.ver_documentos')) then
    raise exception 'No tienes permiso para ver las OC con boleta por pagar.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with filas as (
    select c.id, c.numero, c.referencia, c.proveedor_id, c.proveedor, p.numero_documento as ruc, c.codigo_interno, c.moneda,
           t.total,
           exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.precio_unitario is null) as sin_precio,
           c.condicion_pago, c.dias_credito, c.creado_en,
           ((c.creado_en at time zone 'America/Lima')::date + coalesce(c.dias_credito, 0)) as vence,
           c.recojo, coalesce(g.n, 0) as n, nt.neto::numeric(14, 2) as pagado,
           case when pd.factura is null then nt.base
                -- Con factura: ni ella ni las demás de la compra deben nada, en ninguna moneda (sección 6).
                else coalesce(pd.factura_saldo, 0) + coalesce(pd.otra_saldo, 0) <= 0 and not coalesce(pd.otra_moneda, false)
                     and (pd.entera or nt.base) end as cancelada,
           greatest(g.ultimo, dv.ultimo) as ultimo,
           e.numero as en_camino, e.origen as en_camino_origen, e.bucket as en_camino_bucket, e.ruta as en_camino_ruta,
           e.alcanza as en_camino_alcanza,
           -- Una factura ya pagada la cubría y una corrección se la quitó: que Tesorería lo vea antes de pagarla.
           (select a.numero_documento from public.adquisiciones a
              join public.adquisiciones_ordenes_compra l on l.adquisicion_id = a.id
             where l.orden_compra_id = c.id and l.quitada_en is not null and a.estado = 'REGISTRADA'
               and exists (select 1 from public.pagos_adquisicion x where x.adquisicion_id = a.id and x.anulado_en is null)
               and not exists (select 1 from public.facturas_de_la_compra(c.id) y where y.adquisicion_id = a.id)
             order by a.fecha_emision desc limit 1) as estuvo_en,
           pd.factura, pd.factura_id, pd.factura_saldo, coalesce(pd.aplicado, 0)::numeric(14, 2) as aplicado,
           coalesce(pd.de_mas, 0)::numeric(14, 2) as de_mas, coalesce(pd.otra_moneda, false) as otra_moneda,
           coalesce(dv.devuelto, 0)::numeric(14, 2) as devuelto, coalesce(pd.sin_tomar, 0)::numeric(14, 2) as sin_tomar,
           pd.otra_factura_id, pd.otra_factura, coalesce(pd.otra_saldo, 0)::numeric(14, 2) as otra_saldo,
           coalesce(pd.a_mano, 0)::numeric(14, 2) as a_mano, coalesce(pd.a_otras, 0)::numeric(14, 2) as a_otras,
           -- Las otras facturas del proveedor en las que se descontó lo pagado de más.
           case when coalesce(pd.a_otras, 0) > 0 then
             (select string_agg(distinct a.numero_documento, ', ')
                from public.pagos_orden_compra y
                join public.pagos_adquisicion x on x.pago_orden_compra_id = y.id and x.anulado_en is null
                join public.adquisiciones a on a.id = x.adquisicion_id
               where y.orden_compra_id = c.id
                 and not exists (select 1 from public.facturas_de_la_compra(c.id) f where f.adquisicion_id = a.id))
           end as a_otras_facturas,
           -- Alguna factura la cubre entera: lo que sobra es de más, no espera otra factura.
           coalesce(pd.entera, false) as entera,
           -- El pago que la cancela (la etiqueta «cancela la OC») y si fue dándola por cancelada con menos.
           pc.pago_id as pago_que_cancela, coalesce(pc.sin_completar, false) as sin_completar,
           -- Con factura, lo que facturan sus facturas registradas (en la moneda de la OC): lo que falta facturar.
           case when pd.factura is not null then
             coalesce((select x.facturado from public.compras_facturadas(array[c.id], null) x), 0)::numeric(14, 2)
           end as facturado,
           -- Sin factura, lo que diría `sin_completar` si se anula cada devolución vigente: la ventana «Anular la devolución».
           -- Y, si la OC está dada por pagada con menos o algún pago vigente lo dijo, si se anula cada pago vigente:
           -- la ventana «Anular el pago» (la marca que contaba con él deja de valer, o vuelve a valer una de antes;
           -- 20270122100000).
           case when pd.factura is null and (coalesce(dv.devuelto, 0) > 0 or coalesce(pc.sin_completar, false) or coalesce(g.alguna_marca, false)) then
             (select jsonb_object_agg(z.id, z.sin_completar)
                from (select d.id, x.sin_completar
                        from public.devoluciones_orden_compra d
                        cross join lateral public.pago_que_cancela_la_compra(c.id, d.id) x
                       where d.orden_compra_id = c.id and d.anulado_en is null
                      union all
                      select p.id, x.sin_completar
                        from public.pagos_orden_compra p
                        cross join lateral public.pago_que_cancela_la_compra(c.id, p.id) x
                       where p.orden_compra_id = c.id and p.anulado_en is null and (coalesce(pc.sin_completar, false) or coalesce(g.alguna_marca, false))) z)
           end as sin_completar_al_anular
      from public.ordenes_compra_materiales c
      left join public.proveedores p on p.id = c.proveedor_id
      cross join lateral (select public.total_orden_compra(c.id) as total) t
      left join lateral (
        select count(*) as n, sum(x.monto) as pagado, max(x.fecha_pago) as ultimo,
               coalesce(bool_or(x.cancela_sin_completar), false) as alguna_marca
          from public.pagos_orden_compra x where x.orden_compra_id = c.id and x.anulado_en is null
      ) g on true
      cross join lateral public.pago_que_cancela_la_compra(c.id, null) pc
      left join lateral (
        select sum(x.monto) as devuelto, max(x.fecha) as ultimo
          from public.devoluciones_orden_compra x where x.orden_compra_id = c.id and x.anulado_en is null
      ) dv on true
      -- Pagos netos que la cubren (sección 2): lo que suman, o lo último que dijo Tesorería la dio por cancelada.
      cross join lateral (
        select coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) as neto,
               coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) > 0
               and (coalesce(pc.sin_completar, false) or coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) >= t.total) as base
      ) nt
      left join lateral public.comprobante_en_camino(c.id) e on true
      left join lateral public.pago_directo_de_la_compra(c.id) pd on true
     where not c.con_factura and c.pago_en_tesoreria and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
       -- La que llegó en partes paga cada boleta en «Boletas de una parte» (20261022200000).
       and not exists (select 1 from public.documentos_compra_material x
                        where x.orden_compra_id = c.id and x.monto_de_la_parte is not null and x.anulado_en is null)
  ),
  -- La que se paga por su factura registrada, sin pagos directos, está en las facturas.
  visibles as (select * from filas f where f.n > 0 or f.factura is null),
  -- Lo que pide algo o todavía debe; lo demás, las 60 últimas.
  pendientes as (
    select f.*, f.de_mas > 0 or f.otra_moneda or not f.cancelada or f.en_camino is not null as pide from visibles f
  )
  select * from (
    select f.id, f.numero, f.referencia, f.proveedor_id, f.proveedor, f.ruc, f.codigo_interno, f.moneda, f.total, f.sin_precio,
           f.condicion_pago, f.dias_credito, f.creado_en, f.vence, f.recojo, f.pagado, f.cancelada, f.ultimo,
           f.en_camino, f.en_camino_origen, f.en_camino_bucket, f.en_camino_ruta, f.en_camino_alcanza, f.estuvo_en,
           f.factura, f.factura_id, f.factura_saldo, f.aplicado, f.de_mas, f.otra_moneda,
           f.devuelto, f.sin_tomar, f.otra_factura_id, f.otra_factura, f.otra_saldo, f.a_mano, f.a_otras, f.a_otras_facturas, f.entera,
           f.pago_que_cancela, f.sin_completar, f.facturado, f.sin_completar_al_anular
      from pendientes f where f.pide
    union all
    (select f.id, f.numero, f.referencia, f.proveedor_id, f.proveedor, f.ruc, f.codigo_interno, f.moneda, f.total, f.sin_precio,
            f.condicion_pago, f.dias_credito, f.creado_en, f.vence, f.recojo, f.pagado, f.cancelada, f.ultimo,
            f.en_camino, f.en_camino_origen, f.en_camino_bucket, f.en_camino_ruta, f.en_camino_alcanza, f.estuvo_en,
            f.factura, f.factura_id, f.factura_saldo, f.aplicado, f.de_mas, f.otra_moneda,
            f.devuelto, f.sin_tomar, f.otra_factura_id, f.otra_factura, f.otra_saldo, f.a_mano, f.a_otras, f.a_otras_facturas, f.entera,
            f.pago_que_cancela, f.sin_completar, f.facturado, f.sin_completar_al_anular
       from pendientes f where not f.pide order by f.ultimo desc nulls last, f.creado_en desc limit 60)
  ) x
  -- Primero lo que le pide algo a Tesorería: lo pagado de más y lo que espera la
  -- factura en otra moneda. El anexo por revisar no le pide nada (lo revisa
  -- Logística) y va con las demás.
  order by (x.de_mas > 0 or x.otra_moneda) desc, x.cancelada, x.vence, x.creado_en;
end;
$function$;

-- 4. La devolución de material cuenta lo que Tesorería dejó de pagar con la marca que vale ---------
-- Leía la marca cruda: una que ya no vale contaba como dinero que el proveedor ya no cobró, y el
-- aviso de la devolución por resolver se cerraba mientras la OC volvía a deber.
CREATE OR REPLACE FUNCTION public.devolucion_reembolsada(p_devolucion uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Lo que el proveedor ya devolvió en dinero de esa OC (las devoluciones vigentes, en la moneda de lo
  -- devuelto) alcanza para cubrir esta devolución y las de antes que todavía esperaban su nota: cada una
  -- a su precio en la OC, por lo que no se repuso. «Antes» es desde cuándo espera, como en «Lo que falta»:
  -- la que se iba a reponer, desde que se dejó de esperar; si no, el dinero de otra la cubriría.
  with esta as (
    select m.id, coalesce(m.reposicion_cancelada_en, m.registrado_en) as desde, d.orden_compra_id as compra, coalesce(m.moneda, c.moneda)::text as moneda
      from public.movimientos_materiales m
      join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
      join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
     where m.id = p_devolucion and m.tipo = 'DEVOLUCION_PROVEEDOR'),
  hasta_esta as (
    select coalesce(sum(round(greatest(m.cantidad::numeric
                                       - coalesce((select sum(r.cantidad::numeric) from public.movimientos_materiales r
                                                    where r.repone_devolucion = m.id), 0), 0) * m.precio_unitario, 2)), 0) as vale
      from esta e
      join public.orden_compra_material_detalles d on d.orden_compra_id = e.compra
      join public.movimientos_materiales m on m.orden_compra_detalle_id = d.id
      join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
     where m.tipo = 'DEVOLUCION_PROVEEDOR' and coalesce(m.moneda, c.moneda)::text = e.moneda
       and (m.id = e.id
            or (not m.se_repone and (coalesce(m.reposicion_cancelada_en, m.registrado_en), m.id) < (e.desde, e.id)
                and not exists (select 1 from public.notas_credito_compra n where n.devolucion_id = m.id and n.anulado_en is null))))
  -- También cuenta lo que Tesorería dejó de pagarle: si dio la OC por pagada con menos que su total
  -- («págala sin lo devuelto», DKS, 2026-11-26), esa diferencia es dinero que el proveedor ya no cobró.
  select coalesce((select h.vale > 0
                          and (select coalesce(sum(r.monto), 0) from public.devoluciones_orden_compra r
                                where r.orden_compra_id = e.compra and r.anulado_en is null and r.moneda = e.moneda)
                              -- La marca que vale, como la cuenta la base: la que contaba con un pago que se anuló ya no (20270122100000).
                              + (select case when c.moneda::text = e.moneda
                                              and exists (select 1 from public.pago_que_cancela_la_compra(c.id, null) x
                                                           where x.sin_completar)
                                             then greatest(public.total_orden_compra(c.id)
                                                           - coalesce((select sum(x.monto) from public.pagos_orden_compra x
                                                                        where x.orden_compra_id = c.id and x.anulado_en is null), 0), 0)
                                             else 0 end
                                   from public.ordenes_compra_materiales c where c.id = e.compra) >= h.vale - 0.005
                     from esta e, hasta_esta h), false);
$function$;

-- 5. Los avisos de la OC se cierran con lo que la base cuenta como pagado ------------------------
-- `oc_ya_esta_pagada` (la usa `cerrar_avisos_cumplidos`: «Falta pagar», «OC de … aprobada», «Págala sin lo
-- devuelto») leía la marca guardada en cada pago: con la marca que dejó de valer seguía dando la OC por pagada.
CREATE OR REPLACE FUNCTION public.oc_ya_esta_pagada(p_compra uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Pagada por sus pagos como la cuenta la base (20270122100000): el «Sí, queda pagada» que dejó de valer, o el
  -- pago que llegaba al total antes de que se anulara otro o subiera el total, ya no la dan por pagada.
  select exists (select 1 from public.pago_que_cancela_la_compra(p_compra, null) x
                  where x.pago_id is not null or x.sin_completar)
      or (public.compra_facturada_entera(p_compra)
          and exists (select 1 from public.facturas_de_la_compra(p_compra) f)
          and not exists (select 1 from public.facturas_de_la_compra(p_compra) f
                            join public.adquisiciones a on a.id = f.adquisicion_id
                           where a.total > coalesce((select sum(p.monto) from public.pagos_adquisicion p
                                                      where p.adquisicion_id = a.id and p.anulado_en is null), 0)));
$function$;

comment on column public.pagos_orden_compra.cancela_sin_completar is
  'Tesorería dio la OC por cancelada con este pago sin que sus pagos llegaran al total. Mientras siga vigente, sea lo último que dijo Tesorería (no hay una devolución posterior) y no se haya anulado después ninguno de los pagos con los que contó (20270122100000), la OC está pagada.';

comment on function public.pago_que_cancela_la_compra(uuid, uuid) is
  'Si una OC con boleta está cancelada sin llegar al total (lo último que dijo Tesorería: un pago que la dio por cancelada o una devolución que la dejó pagada) y el pago vigente que la cancela, o el que hizo llegar lo neto al total. El pago que la dio por cancelada deja de contar si después se anuló un pago registrado antes que él (20270122100000). p_sin deja fuera una devolución o un pago vigente: lo que diría si se anulara. Interna: la llaman las funciones del pago de la OC.';
