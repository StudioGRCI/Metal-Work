-- =============================================================================
-- LO QUE COMPRA UN ÁREA SUMA AL COSTO DE SU CÓDIGO
-- (sigue al punto 02 de la supervisión del código y de la base, pedida por
-- StudioGRCI el 2026-12-23; lo encontró el hilo de cobros, servicios y caja)
-- -----------------------------------------------------------------------------
-- El costo de un código suma lo comprado cuando sale del almacén para él. La OC
-- directa de Administración, Recursos Humanos o Contabilidad (20261204420000) no
-- pasa por el almacén: la recibe el área. Entonces no sumaba nunca: ni al
-- emitirla, ni aprobada, ni pagada, ni recibida. Una compra de mil soles que
-- Administración hacía para una unidad no se veía en su costo, y el margen salía
-- más alto. Lo mismo con OFICINA, donde docs/PERMISOS.md ya decía que sumaban.
--
-- Desde ahora:
-- * La OC de un área suma a su código desde que Gerencia la aprueba, como la orden
--   de servicio, que tampoco pasa por el almacén: con factura, sin el IGV, que se
--   recupera; con boleta, entera. La que espera a Gerencia, la rechazada y la
--   anulada no suman.
-- * En dólares, al cambio del día en que se aprobó. Lo que devuelve el proveedor va al del
--   día de la última devolución: la compra en dólares devuelta entera puede dejar unos
--   soles, de más o de menos, que son diferencia de cambio, y la pantalla lo dice.
-- * Lo que el proveedor devolvió se resta: la nota de crédito por lo devuelto y, con
--   boleta, la devolución que dejó la OC pagada con menos o que la devolvió entera. El
--   descuento de una nota de crédito y el IGV de la boleta de una parte, que ya se
--   contaban en «Materiales» (codigo_interno_lineas_nota_credito y
--   codigo_interno_lineas_igv_de_parte), van con su compra: si no, la compra iba en una
--   parte del costo y su descuento en otra, y en PLANTA a otra área.
-- * Va en la línea `COMPRAS_AREA` del costeo, en las mismas cuentas que las demás:
--   el costo, el cierre, el gasto operativo de PLANTA (al área que compró) y los
--   resultados de Metal Work (lo de OFICINA). La línea `COMPRAS` sigue siendo la lista
--   de todas las OC del código, y no suma.
-- * Quien no ve las compras de esa área (Administración, las de Recursos Humanos)
--   ve cuánto costó y qué área compró, sin el proveedor ni el número de la OC, también
--   en la línea `COMPRAS`, que por la API los daba. Y el gasto por código de
--   Requerimientos ya no trae ni cuenta las compras de un área que su propia lista no le
--   muestra (codigo_interno_gasto y codigos_internos_gasto).
-- * Aprobar la OC de un área la carga a su código. Si el área lo cambia mientras
--   Gerencia la mira, la aprobación no entra (lo compara desde la 20270110130000).
-- * Lo que se anotó a mano en la caja y después tomó el pago de esa OC deja de
--   contarse por la caja: ya lo cuenta la OC (`caja_su_documento_suma_al_costeo`, 20270104200000).
--
-- Las funciones grandes se corrigen sobre la que hay en la base, por el trozo exacto
-- que cambia: si alguien la corrigió a mano y el trozo ya no está, se detiene con el
-- nombre de la función en vez de pisarla. No borra ni cambia ninguna fila, y nadie
-- gana ni pierde un permiso. Idempotente. La pantalla lee la parte nueva
-- (`compras_area` de `codigos_internos_lista`): esta migración se aplica antes de
-- publicar el código. Check 624.
-- =============================================================================

-- 0. El orden, donde se lleva la cuenta de lo aplicado (en las bases de prueba no hay historial) ------
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    if not exists (select 1 from supabase_migrations.schema_migrations m where m.version = '20270104200000') then
      raise exception 'Antes de esta migración se aplica la 20270104200000 (PR 452): trae la función de la caja que aquí se corrige.';
    end if;
  end if;
end $$;

-- 1. Las líneas de lo que compró un área -------------------------------------------------------------
create or replace function public.codigo_interno_lineas_compra_area(p_codigo text)
returns table(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  return query
  with oc as (
    select c.id, public.normalizar_codigo_interno(c.codigo_interno) as codigo, c.moneda, c.con_factura, c.proveedor, c.motivo,
           public.nombre_de_oc(c.numero, c.referencia) as nombre, a.nombre as area,
           (c.aprobado_en at time zone 'America/Lima')::date as aprobada,
           -- Quien ve las de todas las áreas se pregunta una vez, no por cada OC.
           (select public.usuario_actual() is null or public.ve_las_compras_de_las_areas())
             or public.puede_ver_compra_por_su_area(c.id) as la_ve
      from public.ordenes_compra_materiales c
      join public.areas a on a.id = c.area_id
     where c.aprobacion = 'APROBADA'
       and public.normalizar_codigo_interno(c.codigo_interno) is not null
       and (v_codigo is null or public.normalizar_codigo_interno(c.codigo_interno) = v_codigo)
  ), monto as (
    -- La misma cuenta del PDF, de Tesorería y de Contabilidad (20261203510000).
    select m.compra, m.subtotal, m.total from public.montos_de_compras(array(select o.id from oc o)) m
  ), ajuste as (
    -- La nota de crédito, por lo devuelto o por un descuento: su parte del total de la factura,
    -- sobre lo de la OC sin IGV. Se parte de las notas, que son pocas. La ligada a una devolución
    -- del almacén no es de aquí: lo que compra un área no pasa por él. Con dos OC en una factura
    -- (dos de áreas, o una de un área y otra de Logística), la nota no dice de cuál es, y se
    -- reparte en proporción. compras_de_la_factura trae también la OC que Contabilidad quitó
    -- después de la factura: como en codigo_interno_lineas_nota_credito, a esa también le toca.
    select o.id, n.fecha_emision as fecha, -round(m.subtotal * n.monto / greatest(f.total, t.de_las_oc), 2) as monto,
           'Nota de crédito ' || n.numero || case n.tipo when 'DESCUENTO' then ' (descuento)' else ' (devolución)' end as que,
           case n.tipo when 'DESCUENTO' then 'Descuento del proveedor' else 'Devuelto al proveedor' end as sin_verla
      from public.notas_credito_compra n
      join public.adquisiciones f on f.id = n.adquisicion_id and f.estado = 'REGISTRADA' and f.total > 0
      cross join lateral (select public.compras_de_la_factura(f) as ids) k
      cross join lateral unnest(k.ids) z(id)
      join oc o on o.id = z.id
      join monto m on m.compra = o.id
      cross join lateral (
        -- Con las OC en otra moneda no se comparan: va sobre el total de la factura.
        select case when bool_and(x.moneda = f.moneda) then sum(public.total_orden_compra(x.id)) else 0 end as de_las_oc
          from public.ordenes_compra_materiales x
         where x.id = any (k.ids) and x.aprobacion not in ('RECHAZADA', 'ANULADA')) t
     where n.anulado_en is null and n.tipo in ('DEVOLUCION', 'DESCUENTO') and n.devolucion_id is null
    union all
    -- Con boleta, lo que devolvió el proveedor: la OC costó lo que quedó pagado cuando Tesorería
    -- dijo que con eso queda pagada, y nada cuando devolvió todo y no hay factura que la vuelva
    -- a cobrar (la misma regla de Tesorería: «la OC queda devuelta»). Si después llegó su
    -- factura, manda lo facturado, y lo devuelto que ella trae va en su nota de crédito: con
    -- factura ya no se pregunta si queda pagada, y la devolución de lo pagado de más no dice nada.
    -- Dos casos raros quedan como están: la factura de una sola parte con todo devuelto cuesta
    -- entera, y la factura en otra moneda con su nota resta también lo devuelto antes.
    select o.id, v.ultima, -(m.total - greatest(p.pagado - v.devuelto, q.facturado)), 'Devolución del proveedor', 'Devuelto al proveedor'
      from oc o
      join monto m on m.compra = o.id
      cross join lateral (
        select max(d.fecha) as ultima, coalesce(sum(d.monto), 0) as devuelto
          from public.devoluciones_orden_compra d where d.orden_compra_id = o.id and d.anulado_en is null) v
      cross join lateral (
        -- Vale lo último que dijo Tesorería: si después de otra devolución la OC debe lo que falta, cuesta entera.
        select case when v.devuelto > 0 then (select k.sin_completar from public.pago_que_cancela_la_compra(o.id) k) else false end as queda_pagada) u
      cross join lateral (
        select coalesce(sum(p.monto), 0) as pagado
          from public.pagos_orden_compra p where p.orden_compra_id = o.id and p.anulado_en is null) p
      cross join lateral (
        select coalesce(max(f.facturado), 0) as facturado, coalesce(bool_or(f.completa and f.facturado > 0), false) as completa
          from public.compras_facturadas(array[o.id], null) f) q
     where not o.con_factura and v.devuelto > 0
       and (u.queda_pagada or q.completa
            or (p.pagado - v.devuelto <= 0
                and not exists (select 1 from public.facturas_de_la_compra(o.id))
                and not exists (select 1 from public.comprobante_en_camino(o.id) e where e.origen is not null)))
       and m.total > greatest(p.pagado - v.devuelto, q.facturado)
    union all
    -- Con factura, la boleta de una parte trae dentro un IGV que no se recupera (20261022200000).
    select o.id, b.fecha_emision, b.monto_de_la_parte - round(b.monto_de_la_parte / 1.18, 2),
           'IGV de la boleta ' || b.numero_documento || ' (una parte)', 'IGV de una boleta, que no se recupera'
      from oc o
      join public.documentos_compra_material b on b.orden_compra_id = o.id
     where o.con_factura and b.monto_de_la_parte is not null and b.parte_trae_igv and b.anulado_en is null
  )
  select o.codigo, 'COMPRAS_AREA'::text, o.aprobada,
         ('Compra de ' || o.area)::text,
         concat_ws(' · ', case when o.la_ve then o.motivo end, case when o.la_ve then o.proveedor end,
                   case when o.con_factura then 'Sin IGV' else 'Con boleta' end)::text,
         1::numeric, 'OC'::text, null::numeric, m.subtotal, o.moneda::text, m.subtotal, 0,
         case when o.la_ve then o.nombre end::text, o.id
    from oc o
    join monto m on m.compra = o.id
   where m.subtotal > 0
  union all
  select o.codigo, 'COMPRAS_AREA'::text, d.fecha,
         (case when o.la_ve then d.que else d.sin_verla end)::text,
         concat_ws(' · ', 'De la compra de ' || o.area, case when o.la_ve then o.proveedor end)::text,
         1::numeric, null::text, null::numeric, d.monto, o.moneda::text, d.monto, 0,
         case when o.la_ve then o.nombre end::text, o.id
    from ajuste d
    join oc o on o.id = d.id
   where d.monto <> 0;
end $$;
comment on function public.codigo_interno_lineas_compra_area(text) is
  'Las OC directas de las áreas que Gerencia aprobó, con su código interno (o todos), como líneas del costeo: no pasan por el almacén. Sin IGV las de factura, enteras las de boleta, menos lo devuelto y lo descontado, más el IGV de la boleta de una parte. El proveedor y el número, solo para quien ve las compras de esa área. No pide permiso: la llama codigo_interno_lineas.';
revoke all on function public.codigo_interno_lineas_compra_area(text) from public, anon, authenticated;

-- 2. Cuánto compraron las áreas para cada código, y cuánto espera a Gerencia -------------------------
create or replace function public.codigos_internos_compras_area()
returns table(codigo text, compras integer, pen numeric, usd numeric, ajustes integer, en_dolares integer, por_aprobar integer, por_aprobar_pen numeric, por_aprobar_usd numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  perform public.exigir_permiso('codigos_internos.ver');
  return query
  with lineas as (
    -- La línea de la OC lleva su unidad; lo devuelto, lo descontado y el IGV de una parte, no.
    select k.codigo, k.referencia_id as compra, k.moneda, k.monto, k.unidad is null as ajuste, false as espera
      from public.codigo_interno_lineas_compra_area(null) k
    union all
    select public.normalizar_codigo_interno(c.codigo_interno), c.id, c.moneda::text, m.subtotal, false, true
      from public.ordenes_compra_materiales c
      join public.montos_de_compras(array(select x.id from public.ordenes_compra_materiales x
                                           where x.area_id is not null and x.aprobacion = 'POR_APROBAR')) m on m.compra = c.id
     where public.normalizar_codigo_interno(c.codigo_interno) is not null
  )
  select l.codigo, (count(distinct l.compra) filter (where not l.espera))::integer,
         coalesce(sum(l.monto) filter (where not l.espera and l.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(l.monto) filter (where not l.espera and l.moneda = 'USD'), 0)::numeric,
         (count(*) filter (where l.ajuste))::integer,
         (count(distinct l.compra) filter (where not l.espera and l.moneda = 'USD'))::integer,
         (count(distinct l.compra) filter (where l.espera))::integer,
         coalesce(sum(l.monto) filter (where l.espera and l.moneda = 'PEN'), 0)::numeric,
         coalesce(sum(l.monto) filter (where l.espera and l.moneda = 'USD'), 0)::numeric
    from lineas l
   group by l.codigo
   order by 1;
end $$;
comment on function public.codigos_internos_compras_area() is
  'De cada código interno, cuántas OC directas de las áreas suman a su costo y cuánto, cuántos ajustes llevan (lo devuelto, lo descontado, el IGV de una parte), cuántas son en dólares y cuántas esperan todavía a Gerencia: la parte `compras_area` de codigos_internos_lista. Pide codigos_internos.ver.';
revoke all on function public.codigos_internos_compras_area() from public, anon;
grant execute on function public.codigos_internos_compras_area() to authenticated;

-- 3. Las funciones que ya existen, por el trozo que cambia --------------------------------------------
do $$
declare
  c_suma_antes constant text := $t$'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA')$t$;
  c_suma_ahora constant text := $t$'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA', 'COMPRAS_AREA')$t$;
  x record;
  v_def text;
begin
  for x in
    select * from (values
      -- El costeo lleva las líneas; el gasto por código de Requerimientos, que no ve costos, no.
      ('public.codigo_interno_lineas(text, boolean)',
       $t$  select * from public.codigo_interno_lineas_gastos_ot(v_codigo) where p_mano_obra
  union all
$t$,
       $t$  select * from public.codigo_interno_lineas_gastos_ot(v_codigo) where p_mano_obra
  union all
  -- Lo que compró un área no pasa por el almacén: suma desde que Gerencia lo aprueba (20270123100000).
  select * from public.codigo_interno_lineas_compra_area(v_codigo) where p_mano_obra
  union all
$t$),
      -- La lista de compras del código dice qué área compró, sin proveedor ni número, a quien no ve las de esa área.
      ('public.codigo_interno_lineas(text, boolean)',
       $t$           count(l.detalle_id)::numeric as lineas, bool_or(l.con_devuelto) as con_devuelto
      from compra_linea l$t$,
       $t$           count(l.detalle_id)::numeric as lineas, bool_or(l.con_devuelto) as con_devuelto,
           case when c.area_id is not null and not (select public.usuario_actual() is null or public.ve_las_compras_de_las_areas())
                     and not public.puede_ver_compra_por_su_area(c.id)
                then 'Compra de ' || (select a.nombre from public.areas a where a.id = c.area_id) end as ajena
      from compra_linea l$t$),
      ('public.codigo_interno_lineas(text, boolean)',
       $t$  select c.codigo, 'COMPRAS', c.fecha, c.proveedor::text,$t$,
       $t$  select c.codigo, 'COMPRAS', c.fecha, coalesce(c.ajena, c.proveedor)::text,$t$),
      ('public.codigo_interno_lineas(text, boolean)',
       $t$         round(c.monto, 2), c.sin_precio, c.numero::text, c.id
    from compra c$t$,
       $t$         round(c.monto, 2), c.sin_precio, case when c.ajena is null then c.numero end::text, c.id
    from compra c$t$),
      -- El descuento y el IGV de la boleta de una parte van con la compra del área, no en «Materiales».
      ('public.codigo_interno_lineas_nota_credito(text)',
       $t$      join public.ordenes_compra_materiales c on c.id = o.id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
$t$,
       $t$      join public.ordenes_compra_materiales c on c.id = o.id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
                                                 and c.area_id is null  -- la de un área, en codigo_interno_lineas_compra_area
$t$),
      ('public.codigo_interno_lineas_igv_de_parte(text)',
       $t$       and c.con_factura and c.aprobacion not in ('RECHAZADA', 'ANULADA')
$t$,
       $t$       and c.con_factura and c.aprobacion not in ('RECHAZADA', 'ANULADA')
       and c.area_id is null  -- la de un área, en codigo_interno_lineas_compra_area
$t$),
      -- El gasto por código de Requerimientos no trae ni cuenta las compras de un área que no ve: su lista tampoco las trae.
      ('public.codigos_internos_gasto()',
       $t$     where k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO', 'COMPRAS')
$t$,
       $t$     where k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO')
        or (k.fuente = 'COMPRAS' and public.puede_ver_compra_por_su_area(k.referencia_id))
$t$),
      ('public.codigo_interno_gasto(text)',
       $t$                where k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO', 'COMPRAS');
$t$,
       $t$                where k.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO')
                   or (k.fuente = 'COMPRAS' and public.puede_ver_compra_por_su_area(k.referencia_id));
$t$),
      -- Qué suma: la misma lista en el costo, el cierre, el gasto operativo y los resultados.
      ('public.codigos_internos_costo_calculado(text)', c_suma_antes, c_suma_ahora),
      ('public.cerrar_costeo_codigo(text, text)', c_suma_antes, c_suma_ahora),
      ('public.gasto_operativo_lineas_calculado(date, date)', c_suma_antes, c_suma_ahora),
      ('public.resultados_metal_work(date, date)', c_suma_antes, c_suma_ahora),
      -- Lo que se compró para PLANTA es del área que lo compró.
      ('public.gasto_operativo_lineas_calculado(date, date)',
       $t$             (select s.area_id from public.subcontratos s where s.id = k.referencia_id)
         end,$t$,
       $t$             (select s.area_id from public.subcontratos s where s.id = k.referencia_id)
           when k.fuente = 'COMPRAS_AREA' then
             (select c.area_id from public.ordenes_compra_materiales c where c.id = k.referencia_id)
         end,$t$),
      ('public.gasto_operativo_lineas_calculado(date, date)',
       $t$           when k.fuente = 'CAJA' then 'CAJA'
           else 'OTROS'$t$,
       $t$           when k.fuente = 'CAJA' then 'CAJA'
           when k.fuente = 'COMPRAS_AREA' then 'COMPRAS_AREA'
           else 'OTROS'$t$),
      ('public.resultados_metal_work(date, date)',
       $t$             when k.fuente = 'GASTOS_DEL_MES' then 'GASTOS_DEL_MES'
             else 'OTROS'$t$,
       $t$             when k.fuente = 'GASTOS_DEL_MES' then 'GASTOS_DEL_MES'
             when k.fuente = 'COMPRAS_AREA' then 'COMPRAS_AREA'
             else 'OTROS'$t$),
      ('public.codigos_internos_lista()',
       $t$    'costo', (select coalesce($t$,
       $t$    'compras_area', (select coalesce(jsonb_agg(to_jsonb(ca) order by ca.codigo), '[]'::jsonb)
                       from public.codigos_internos_compras_area() ca),
    'costo', (select coalesce($t$)
    ) v(funcion, antes, ahora)
  loop
    v_def := replace(pg_get_functiondef(x.funcion::regprocedure), E'\r', '');
    continue when position(x.ahora in v_def) > 0;
    if (char_length(v_def) - char_length(replace(v_def, x.antes, ''))) / char_length(x.antes) <> 1 then
      raise exception 'La función % no es la que esta migración conoce: alguien la cambió. Compárala antes de aplicarla.', x.funcion;
    end if;
    execute replace(v_def, x.antes, x.ahora);
  end loop;
end $$;

-- 4. Lo anotado a mano en la caja que tomó el pago de una OC -------------------------------------------
-- La de un área quedaba fuera porque nada más la sumaba; ahora la suma ella. (En una base sin el PR 452,
-- la función todavía no existe y no hay nada que corregir.)
do $$
declare
  c_antes constant text := $t$       where c.area_id is null
         and c.id = any ($t$;
  c_ahora constant text := $t$       where (c.area_id is null or (c.aprobacion = 'APROBADA' and c.codigo_interno is not null))
         and c.id = any ($t$;
  c_nota_antes constant text := $t$    -- cada línea: contarlo también por la caja lo sumaría dos veces. Lo que compró un área no pasa
    -- por el almacén y ninguna otra cuenta lo suma: ahí sigue valiendo lo de la caja. La factura,
    -- por sus OC.$t$;
  c_nota_ahora constant text := $t$    -- cada línea: contarlo también por la caja lo sumaría dos veces. Lo que compró un área no pasa
    -- por el almacén: suma por su OC desde que Gerencia la aprueba (20270123100000); la que no está
    -- aprobada no la suma nadie, y ahí sigue valiendo lo de la caja. La factura, por sus OC.$t$;
  v_def text;
begin
  if to_regprocedure('public.caja_su_documento_suma_al_costeo(text, uuid)') is null then
    return;
  end if;
  v_def := replace(pg_get_functiondef('public.caja_su_documento_suma_al_costeo(text, uuid)'::regprocedure), E'\r', '');
  if position(c_nota_ahora in v_def) > 0 then
    return;
  end if;
  if position(c_antes in v_def) = 0 or position(c_nota_antes in v_def) = 0 then
    raise exception 'La función caja_su_documento_suma_al_costeo no es la que esta migración conoce: alguien la cambió. Compárala antes de aplicarla.';
  end if;
  execute replace(replace(v_def, c_antes, c_ahora), c_nota_antes, c_nota_ahora);
end $$;

-- 5. Lo que dice cada función de sí misma ---------------------------------------------------------------
do $$
declare
  x record;
  v_dice text;
begin
  for x in
    select * from (values
      ('public.codigo_interno_lineas(text, boolean)',
       'Con la mano de obra, también lo que compró un área desde que Gerencia lo aprueba (COMPRAS_AREA); a quien no ve las compras de esa área, sin proveedor ni número'),
      ('public.codigo_interno_costeo(text)', 'También lo que compró un área, desde que Gerencia lo aprueba (COMPRAS_AREA)'),
      ('public.codigo_interno_lineas_nota_credito(text)', 'La OC de un área no va aquí: su descuento va con ella, en codigo_interno_lineas_compra_area'),
      ('public.codigo_interno_lineas_igv_de_parte(text)', 'La OC de un área no va aquí: su IGV va con ella, en codigo_interno_lineas_compra_area'),
      ('public.codigo_interno_gasto(text)', 'Sin las compras de un área que quien mira no ve'),
      ('public.codigos_internos_gasto()', 'Sin las compras de un área que quien mira no ve'),
      ('public.codigos_internos_lista()', 'Trae también codigos_internos_compras_area, en `compras_area`')
    ) v(funcion, agrega)
  loop
    v_dice := coalesce(obj_description(x.funcion::regprocedure, 'pg_proc'), '');
    continue when position(x.agrega in v_dice) > 0;
    execute format('comment on function %s is %L', x.funcion, btrim(v_dice || ' ' || x.agrega || ' (migración 20270123100000).'));
  end loop;
end $$;
