-- Regla 24 y lo que ya no va a llegar (PR 472 y PR 456): Por pagar no pide pagar lo que
-- Logística dijo que no llega.
--
-- Por qué existe: la fila de una OC de contado con factura, en «OC con factura que
-- Contabilidad no registra», dice cuánto falta pagar por su factura o a cuenta. Esa
-- cifra sale de `lo_que_falta_pagar_de_las_compras` (migración 20270127100000), que
-- partía del total de la OC (`total_orden_compra`). Desde el PR 456 Logística puede
-- decir que parte de una OC ya no va a llegar, y todas las demás cuentas de lo que se
-- paga parten de `lo_que_se_paga_de_la_compra`, que descuenta esa parte. Esta no: en el
-- banco, una OC de S/ 295.00 a la que ya no le llegan S/ 221.25 decía «De los S/ 295.00
-- que faltan, S/ 221.25 se pagan por la factura de esta OC», y pedía pagar lo que no
-- llegó. Debe decir S/ 73.75. Lo encontró `probar-ya-no-va-a-llegar.mjs`, en el paso
-- «La OC con factura que se paga a cuenta». En producción no había ninguna línea de OC con
-- parte que no llega (`no_llega > 0`: cero, leído el 2026-12-24), así que ninguna cifra salió mal.
--
-- El cambio es uno solo: la cuenta parte de `lo_que_se_paga_de_la_compra` en vez de
-- `total_orden_compra`. Permiso, filtros y columnas siguen iguales.
--
-- Producción pudo cambiar la función a mano: antes de reemplazarla se mira que su
-- texto sea el de la 20270127100000 o el de esta, y si no, se detiene.

do $$
declare
  v_huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_huella
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'lo_que_falta_pagar_de_las_compras';
  if v_huella is null then
    raise exception 'Falta la función lo_que_falta_pagar_de_las_compras: aplica antes la migración 20270127100000.';
  end if;
  if v_huella not in ('9a0d0acaa2c69a4b51ab3fdcec8a50a3', '1b1779e2a48e080a106dcfc5e7ca64fb') then
    raise exception 'La función lo_que_falta_pagar_de_las_compras no tiene el texto que conoce el repositorio (huella %): alguien la cambió a mano. Revísala antes de aplicar esta migración.', v_huella;
  end if;
end $$;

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
  -- Parte de lo que se paga de la OC, sin lo que Logística dijo que ya no llega (PR 456), como las demás cuentas.
  return query
  select c.id, greatest(round(public.lo_que_se_paga_de_la_compra(c.id) - lf.facturado - lf.libre + lf.debe, 2), 0)::numeric(14, 2)
    from public.ordenes_compra_materiales c
    cross join lateral public.lo_que_falta_a_cuenta(c.id) lf
   where c.id = any(coalesce(p_compras, '{}')) and c.con_factura
     and c.aprobacion in ('APROBADA', 'NO_REQUERIDA') and c.condicion_pago = 'CONTADO'
   order by c.id;
end;
$$;
comment on function public.lo_que_falta_pagar_de_las_compras(uuid[]) is
  'Regla 24 (entrega 24B, migraciones 20270127100000 y 20270130110000): lo que falta pagar de cada OC con factura de la lista, por su factura o a cuenta: lo que se paga de la OC (sin lo que ya no llega) menos lo facturado y lo que sigue a cuenta, más lo que sus facturas parciales todavía esperan de ella. Sin el tope del pago a cuenta (`por_pagar`). Para la fila de Por pagar.';
revoke all on function public.lo_que_falta_pagar_de_las_compras(uuid[]) from public, anon;
grant execute on function public.lo_que_falta_pagar_de_las_compras(uuid[]) to authenticated;
