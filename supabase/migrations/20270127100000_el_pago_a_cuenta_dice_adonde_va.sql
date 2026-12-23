-- Regla 24, entrega 24B: el pago a cuenta dice adónde va antes y después de pagar.
--
-- Desde la 24A, lo que Tesorería paga a cuenta de una OC con factura es un
-- anticipo del RUC del proveedor: lo toman primero las facturas de esa OC y
-- después cualquier otra factura registrada del mismo RUC y moneda que tenga
-- saldo. La ventana «Pagar a cuenta» decía «lo que pagues queda a cuenta del
-- proveedor» aunque el proveedor ya tuviera facturas con saldo: en el banco, el
-- pago de la OC-A se fue entero a la factura de la OC-B y Tesorería lo supo recién
-- con el aviso de después. Y Contabilidad, al registrar la factura, no veía cuánto
-- le habían pagado a cuenta al proveedor ni de qué OC salía.
--
-- Tres lecturas nuevas, sin cambiar ninguna regla:
--   1. `facturas_que_toman_el_pago_a_cuenta(p_compra)`: las facturas del proveedor
--      que tomarían hoy un pago a cuenta de esa OC, en el orden en que la base las
--      toma (`conciliar_pago_directo`, vueltas 2 y 3): primero las de la OC, por su
--      fecha; después las demás del RUC, por su fecha. Para Tesorería.
--   2. `anticipos_sin_descontar()`: lo pagado a cuenta que ninguna factura tomó
--      todavía, por OC, con su RUC y moneda. Para Contabilidad (lo que la factura
--      que registre va a descontar) y para Tesorería.
--   3. `lo_que_falta_pagar_de_las_compras(p_compras)`: lo que falta pagar de cada
--      OC a cuenta, sin el tope del pago a cuenta. Para la fila de Por pagar.
--
-- Las tres son de lectura y exigen el mismo permiso que lo que leen: la primera,
-- el de pagar (`tesoreria.registrar_pagos`); la segunda, el de leer las facturas y
-- sus pagos (`adquisiciones.ver`); la tercera, el de la lista de Por pagar. Con la
-- regla 24 apagada no devuelven nada, como el reparto (`pago_a_cuenta_en_marcha`).

-- 1. Las facturas que tomarían un pago a cuenta de la OC ------------------------------------------
create or replace function public.facturas_que_toman_el_pago_a_cuenta(p_compra uuid)
returns table (adquisicion_id uuid, numero text, ordenes text, saldo numeric, de_su_oc boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_oc  public.ordenes_compra_materiales%rowtype;
  v_ruc text;
begin
  -- Solo quien paga: es la vista previa de su ventana. Con `tesoreria.ver_documentos` bastaba, y Costos, que no lee
  -- las facturas (la política de `adquisiciones` pide `adquisiciones.ver`), leía aquí su número, su saldo y su OC.
  -- Y quien paga, con lo que la tabla le deja leer: el puesto que reciba el permiso de pagar sin leer las facturas
  -- no las lee aquí (auditoría de realización de la 24B, cuarta vuelta).
  if not (public.es_admin() or (public.tiene_permiso('tesoreria.registrar_pagos') and public.tiene_permiso('adquisiciones.ver'))) then
    raise exception 'No tienes permiso para ver las facturas por pagar.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_oc from public.ordenes_compra_materiales c where c.id = p_compra;
  if not found or not v_oc.con_factura or not public.pago_a_cuenta_en_marcha() then return; end if;
  v_ruc := public.ruc_de_la_compra(p_compra);

  return query
  with candidatas as (
    select f.adquisicion_id as id, true as suya
      from public.facturas_de_la_compra(p_compra) f
      join public.adquisiciones a on a.id = f.adquisicion_id and a.moneda = v_oc.moneda
    union all
    select r.adquisicion_id, false from public.facturas_a_cuenta_del_ruc(v_ruc, v_oc.moneda) r
  ), unicas as (
    select c.id, bool_or(c.suya) as suya from candidatas c group by c.id
  )
  select a.id, a.numero_documento,
         -- Las OC de la factura: cabecera, vínculos y anexos. No las que solo le dieron un pago a cuenta
         -- (compras_de_la_factura también las cuenta): esa OC no es de la factura, es de donde salió el anticipo.
         (select string_agg(public.nombre_de_oc(o.numero, o.referencia), ', ' order by o.numero nulls last, o.referencia)
            from public.ordenes_compra_materiales o
           where o.id in (select a.orden_compra_id
                          union
                          select l.orden_compra_id from public.adquisiciones_ordenes_compra l
                           where l.adquisicion_id = a.id and l.quitada_en is null
                          union
                          select an.orden_compra_id from public.anexos_de_la_factura(a) an)),
         s.saldo::numeric(14, 2),
         u.suya
    from unicas u
    join public.adquisiciones a on a.id = u.id and a.estado = 'REGISTRADA'
    cross join lateral (
      select a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                  where x.adquisicion_id = a.id and x.anulado_en is null), 0) as saldo
    ) s
   where s.saldo > 0.005
   order by u.suya desc, a.fecha_emision, a.creado_en, a.id;
end;
$$;
comment on function public.facturas_que_toman_el_pago_a_cuenta(uuid) is
  'Regla 24 (entrega 24B, migración 20270127100000): las facturas registradas con saldo que tomarían hoy un pago a cuenta de la OC, en el orden del reparto: primero las de la OC y después las demás del RUC y moneda, cada grupo por su fecha. Lo que no alcancen queda a cuenta. Para la ventana «Pagar a cuenta» de Tesorería. Nada con la regla apagada.';
revoke all on function public.facturas_que_toman_el_pago_a_cuenta(uuid) from public, anon;
grant execute on function public.facturas_que_toman_el_pago_a_cuenta(uuid) to authenticated;

-- 2. Lo pagado a cuenta que ninguna factura tomó todavía, por OC --------------------------------
create or replace function public.anticipos_sin_descontar()
returns table (orden_compra_id uuid, oc text, ruc text, moneda text, monto numeric, ultimo_pago date)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  -- El mismo permiso que la política de `pagos_adquisicion`, de donde sale la cifra: quien no lee lo que tomaron
  -- las facturas no lee lo que queda sin tomar.
  if not (public.es_admin() or public.tiene_permiso('adquisiciones.ver')) then
    raise exception 'No tienes permiso para ver los pagos a cuenta.' using errcode = 'insufficient_privilege';
  end if;
  if not public.pago_a_cuenta_en_marcha() then return; end if;
  return query
  select c.id, public.nombre_de_oc(c.numero, c.referencia), public.ruc_de_la_compra(c.id), c.moneda,
         l.libre::numeric(14, 2), l.ultimo
    from public.ordenes_compra_materiales c
    cross join lateral (
      select sum(greatest(x.para_repartir - x.tomado_solo, 0)) as libre, max(x.fecha) as ultimo
        from public.libre_de_los_pagos_de_compra(c.id) x
    ) l
   where c.con_factura
     and exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = c.id and p.anulado_en is null)
     and l.libre > 0.005
   order by l.ultimo, c.id;
end;
$$;
comment on function public.anticipos_sin_descontar() is
  'Regla 24 (entrega 24B, migración 20270127100000): lo pagado a cuenta de cada OC con factura que ninguna factura tomó todavía (sin lo devuelto ni lo pasado a mano), con el RUC y la moneda con que lo toma la próxima factura del proveedor. Para Contabilidad al registrar la factura y para Tesorería. Nada con la regla apagada.';
revoke all on function public.anticipos_sin_descontar() from public, anon;
grant execute on function public.anticipos_sin_descontar() to authenticated;

-- 3. Lo que falta pagar de cada OC a cuenta ------------------------------------------------------
-- `compras_con_factura_sin_registrar().por_pagar` es el tope del pago a cuenta: lo
-- que falta facturar menos lo que sigue a cuenta, pero nunca más que lo que falta
-- pagar. Cuando otra factura del proveedor se descontó parte de lo pagado a cuenta
-- de la OC, la OC no debe menos por eso: su factura llega sin ese descuento. La
-- fila de Por pagar mostraba el tope como «Falta pagar» y la cifra salía en dos
-- filas; restarle a mano lo de las otras facturas no veía lo que entraba al revés
-- (la factura de esta OC pagada con el anticipo de otra) y Costos, que no lee las
-- tomas, veía otra cifra (auditoría de la 24B). Aquí la cuenta sin el tope, en la
-- base, igual para todos los que leen la lista.
create or replace function public.lo_que_falta_pagar_de_las_compras(p_compras uuid[])
returns table (orden_compra_id uuid, falta numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  -- El mismo permiso que `compras_con_factura_sin_registrar`, la lista que lo muestra.
  if not (public.es_admin() or public.tiene_permiso('tesoreria.registrar_pagos') or public.tiene_permiso('tesoreria.ver_documentos')) then
    raise exception 'No tienes permiso para ver las OC por pagar.' using errcode = 'insufficient_privilege';
  end if;
  -- Como las otras dos: con la regla apagada no hay pagos a cuenta que contar, y la fila sigue con `por_pagar`.
  if not public.pago_a_cuenta_en_marcha() then return; end if;
  -- Solo las que la lista puede traer (`compras_con_factura_sin_registrar`): con factura, aprobadas y de contado.
  return query
  select c.id, greatest(round(public.total_orden_compra(c.id) - lf.facturado - lf.libre + lf.debe, 2), 0)::numeric(14, 2)
    from public.ordenes_compra_materiales c
    cross join lateral public.lo_que_falta_a_cuenta(c.id) lf
   where c.id = any(coalesce(p_compras, '{}')) and c.con_factura
     and c.aprobacion in ('APROBADA', 'NO_REQUERIDA') and c.condicion_pago = 'CONTADO'
   order by c.id;
end;
$$;
comment on function public.lo_que_falta_pagar_de_las_compras(uuid[]) is
  'Regla 24 (entrega 24B, migración 20270127100000): lo que falta pagar de cada OC con factura de la lista, por su factura o a cuenta: lo que falta facturar menos lo que sigue a cuenta, más lo que sus facturas parciales todavía esperan de ella. Sin el tope del pago a cuenta (`por_pagar`). Para la fila de Por pagar.';
revoke all on function public.lo_que_falta_pagar_de_las_compras(uuid[]) from public, anon;
grant execute on function public.lo_que_falta_pagar_de_las_compras(uuid[]) to authenticated;
