-- =============================================================================
-- EL PAGO A CUENTA ES UN ANTICIPO DEL RUC DEL PROVEEDOR (entrega 24A del plan
-- «áreas conectadas pero independientes»: la regla 24, Tesorería espera a
-- Contabilidad; plan aprobado por DKS el 2026-12-23 con sus recomendaciones)
-- -----------------------------------------------------------------------------
-- En producción, el 23/12/2026, había siete OC con factura aprobadas y sin
-- pagar (cuatro de contado) y ninguna factura de compra registrada: Tesorería
-- no podía pagar ninguna, porque la OC con factura solo se pagaba por su
-- factura, cuando Contabilidad la registraba, y el proveedor de contado no
-- despacha sin el pago.
--
-- La entrega 3 (migración 20261225100000) dejó escrito el pago a cuenta, pero
-- apagado (`pago_a_cuenta_en_marcha`): lo pagado a cuenta se cruzaba con la
-- factura POR LA OC, y la OC la enlaza Contabilidad a mano. Quedaron dos
-- maneras de pagar dos veces lo mismo: la factura registrada sin OC, y la
-- factura de una OC registrada con el total de dos. En las dos, lo pagado a
-- cuenta quedaba sin tomar y la factura se pagaba entera otra vez.
--
-- Desde aquí, lo que DKS aprobó:
--   · El pago a cuenta se cruza POR EL RUC: lo toma cualquier factura de compra
--     registrada de ese RUC y esa moneda, con OC, sin OC o enlazada a otra OC del
--     mismo proveedor (`facturas_a_cuenta_del_ruc`). Es el criterio que DKS
--     decidió el 22/10 («la factura se liga por el RUC», migración
--     20261022170000), y la factura de compra ya no se registra sin RUC. Lo que
--     una factura ya tomó se queda en ella (pudo pagarse contando con eso);
--     lo nuevo va primero a las facturas de su OC y, cuando todas las OC
--     tomaron las suyas, a las demás del RUC (2.3).
--   · Solo las OC de contado se pagan a cuenta, y solo las de un proveedor con
--     RUC en el padrón (`fn_pago_a_cuenta_de_contado`): la de crédito se paga por
--     su factura, a su plazo, y sin RUC ninguna factura sabría tomar lo pagado.
--   · La base aplica sola el anticipo: al pagar a cuenta, al registrar, corregir
--     o anular la factura (`fn_factura_toma_el_anticipo_del_ruc`, al confirmar
--     la transacción, cuando la corrección ya terminó), al anular el pago a
--     cuenta o un pago propio de la factura (4.2), y cuando Gerencia aprueba,
--     rechaza o anula la OC de la factura (4.1): la factura de una OC que traba
--     su pago no toma el anticipo. El reparto mira solo las OC con algo por
--     repartir (`compra_a_cuenta_viva`), no toda la historia del proveedor.
--   · El freno va donde sale la plata (`fn_pago_factura_descuenta_el_anticipo`):
--     mientras al RUC le quede algo pagado a cuenta sin descontar, su factura no
--     se paga en «Facturas por pagar».
--   · El pendiente de Contabilidad se cierra cuando lo pagado a cuenta queda
--     tomado entero, por la factura de su OC o por otra del mismo RUC: es la
--     consecuencia de la primera decisión (lo pagado ya está descontado de una
--     factura del proveedor y no queda nada que esperar). Si después llega la
--     factura propia de la OC, se paga por ella en «Facturas por pagar». Si lo
--     tomado se suelta (la factura se anula o se corrige), se vuelve a abrir (2.4).
--   · La regla 24 gobierna su candado y pasa a «Avisa», con su fila en el
--     historial; si el administrador la vuelve a «Frena», todo como antes.
--
-- No se tocan, porque no abren un pago doble: la factura parcial de varias OC
-- sigue sin cruzarse con un pago a cuenta (ni entra en el reparto por el RUC),
-- la factura de una OC con boleta la sigue tomando el pago de la boleta, y la
-- factura en otra moneda no toma nada.
--
-- Riesgo aceptado en el plan: la factura de una OC puede tomar el anticipo de
-- otra OC del mismo RUC. La cuenta del proveedor queda bien; de qué OC vino cada
-- anticipo lo dice la pantalla (entrega 24B).
--
-- Idempotente. No borra datos. Sin `drop`: las funciones se reemplazan y los
-- disparadores nuevos se crean solo si no están, o con `create or replace trigger`.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
do $$
declare
  conocidas constant jsonb := '{
    "compras_del_cierre(uuid[])": ["11b78cfc0ce1db0e5f216f61cae887dc", "94b754f3380238d73142a759d35d863e"],
    "bloquear_cierre(uuid[],uuid)": ["314959d7bb33c19d5782a638fd547b76", "79086d77c54d642ab0585d61211dfcee"],
    "conciliar_pago_directo(uuid[])": ["a520abfdbdf802851f47d88fb49764f4", "4348b05ff2e43a4f50a9089c26b87103"],
    "pago_a_cuenta_con_su_factura(uuid)": ["8c5f2b9499ed1a91334b21634d90312e", "b9355305e5b4f3780cfaf0437d8f8cdb"],
    "compras_con_factura_sin_registrar()": ["4226f95a6d31e8ba4c0bf54a6d503738", "9e4ee2588774f0b39c6a42c4d21956fe"],
    "lo_que_falta_a_cuenta(uuid)": ["9053879d4040a3d57ab52b498a4b536f", "10719c714a3be1e3b3c2561a0c1c87bc"]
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


-- 1. Lo que es del RUC ---------------------------------------------------------------------------
-- 1.1 Las facturas que toman lo pagado a cuenta a un RUC: las de compra
-- registradas de ese RUC y esa moneda, menos la de una OC con boleta (esa la
-- toma el pago de su boleta) y la parcial de varias OC (la base la reparte en
-- proporción al total de cada OC, y un pago a cuenta repartido así salía dos
-- veces: entrega 3). Tampoco la factura de una OC que traba su pago (por
-- aprobar, rechazada o anulada, `oc_que_traba_el_pago`): esa no se paga, y si
-- tomara el anticipo, el pago a cuenta de cualquier OC del RUC caía con «espera
-- la aprobación de Gerencia» (lo vio el auditor en el banco). Cuando Gerencia la
-- aprueba, entra (3.3). Con la regla 24 apagada, ninguna.
create or replace function public.facturas_a_cuenta_del_ruc(p_ruc text, p_moneda text)
returns table (adquisicion_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.id
    from public.adquisiciones a
   where public.pago_a_cuenta_en_marcha() and p_ruc is not null
     and a.ruc_proveedor = p_ruc and a.moneda = p_moneda
     and a.tipo = 'FACTURA_COMPRA' and a.estado = 'REGISTRADA'
     and not exists (select 1 from unnest(public.compras_de_la_factura(a)) o(id)
                       join public.ordenes_compra_materiales c on c.id = o.id and not c.con_factura)
     and not exists (select 1 from public.adquisiciones_ordenes_compra l
                      where l.adquisicion_id = a.id and l.quitada_en is null and l.parcial
                        and exists (select 1 from public.adquisiciones_ordenes_compra m
                                     where m.adquisicion_id = a.id and m.quitada_en is null
                                       and m.orden_compra_id <> l.orden_compra_id))
     and not exists (select 1 from public.oc_que_traba_el_pago(a))
$$;
comment on function public.facturas_a_cuenta_del_ruc(text, text) is
  'Regla 24 (entrega 24A): las facturas de compra registradas de un RUC y una moneda que toman lo pagado a cuenta a ese proveedor; no la de una OC con boleta, ni la parcial de varias OC, ni la de una OC que traba su pago. Ninguna con la regla apagada. Interna.';
revoke all on function public.facturas_a_cuenta_del_ruc(text, text) from public, anon, authenticated;

-- 1.2 Las OC con factura de un RUC y una moneda con algo por repartir: un pago
-- a cuenta vigente que las facturas no tomaron entero (descontado lo que el
-- proveedor devolvió y lo pasado a mano), o uno anulado que todavía tiene lo
-- que tomó. La OC ya repartida no entra: sus tomas quedan como están
-- (la conciliación las cuenta fijas), y con toda la historia del proveedor el
-- cierre pasaba de 200 OC y todo pago y toda factura de ese RUC caía (lo vieron
-- los auditores con 201 OC). La OC que se toca a propósito (su pago, su factura)
-- entra igual: la conciliación la recibe por nombre.
create or replace function public.compra_a_cuenta_viva(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.libre_de_los_pagos_de_compra(p_compra) l
                  where l.para_repartir - l.tomado_solo > 0.005)
      or exists (select 1 from public.pagos_orden_compra p
                   join public.pagos_adquisicion x on x.pago_orden_compra_id = p.id and x.anulado_en is null
                  where p.orden_compra_id = p_compra and p.anulado_en is not null)
$$;
comment on function public.compra_a_cuenta_viva(uuid) is
  'Regla 24 (entrega 24A): la OC tiene algo por repartir: un pago a cuenta vigente que las facturas no tomaron entero (sin lo devuelto ni lo pasado a mano), o uno anulado con tomas vigentes. Interna.';
revoke all on function public.compra_a_cuenta_viva(uuid) from public, anon, authenticated;

create or replace function public.compras_a_cuenta_del_ruc(p_ruc text, p_moneda text)
returns uuid[]
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(array_agg(c.id order by c.id), '{}')
    from public.ordenes_compra_materiales c
    join public.proveedores p on p.id = c.proveedor_id
   where public.pago_a_cuenta_en_marcha() and p_ruc is not null
     and c.con_factura and c.moneda = p_moneda and btrim(p.numero_documento) = p_ruc
     and public.compra_a_cuenta_viva(c.id)
$$;
comment on function public.compras_a_cuenta_del_ruc(text, text) is
  'Regla 24 (entrega 24A): las OC con factura de un RUC y una moneda con algo por repartir (compra_a_cuenta_viva). Ninguna con la regla apagada. Interna.';
revoke all on function public.compras_a_cuenta_del_ruc(text, text) from public, anon, authenticated;

-- 1.3 Lo pagado a cuenta a un RUC que ninguna factura tomó todavía, con las OC de donde sale.
create or replace function public.anticipo_sin_descontar_del_ruc(p_ruc text, p_moneda text)
returns table (monto numeric, compras text)
language sql
stable
security definer
rows 1
set search_path to 'public'
as $$
  select coalesce(sum(s.libre), 0), string_agg(s.nombre, ', ' order by s.nombre)
    from (select public.nombre_de_oc(c.numero, c.referencia) as nombre,
                 sum(greatest(l.para_repartir - l.tomado_solo, 0)) as libre
            from unnest(public.compras_a_cuenta_del_ruc(p_ruc, p_moneda)) o(id)
            join public.ordenes_compra_materiales c on c.id = o.id
            cross join lateral public.libre_de_los_pagos_de_compra(o.id) l
           group by c.id, c.numero, c.referencia
          having sum(greatest(l.para_repartir - l.tomado_solo, 0)) > 0.005) s
$$;
comment on function public.anticipo_sin_descontar_del_ruc(text, text) is
  'Regla 24 (entrega 24A): lo pagado a cuenta a un RUC en una moneda que ninguna factura tomó todavía, y de qué OC sale. Interna.';
revoke all on function public.anticipo_sin_descontar_del_ruc(text, text) from public, anon, authenticated;


-- 2. El reparto mira el RUC --------------------------------------------------------------------
-- 2.1 El cierre: además de las facturas de cada OC, las OC a cuenta del mismo
-- RUC y las facturas que pueden tomar lo suyo. Lo demás, como estaba.
CREATE OR REPLACE FUNCTION public.compras_del_cierre(p_compras uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cierre uuid[];
  v_nuevas uuid[];
begin
  v_cierre := array(select distinct c.id from public.ordenes_compra_materiales c
                     where c.id = any(p_compras) and (not c.con_factura or (public.pago_a_cuenta_en_marcha() and exists (select 1 from public.pagos_orden_compra pc where pc.orden_compra_id = c.id))));
  -- Regla 24: las OC pagadas a cuenta del mismo RUC comparten sus facturas.
  v_cierre := v_cierre || array(select distinct x
                                  from (select distinct public.ruc_de_la_compra(oc.id) as ruc, oc.moneda
                                          from unnest(v_cierre) n(id)
                                          join public.ordenes_compra_materiales oc on oc.id = n.id and oc.con_factura) pr
                                  cross join lateral unnest(public.compras_a_cuenta_del_ruc(pr.ruc, pr.moneda)) x
                                 where not (x = any(v_cierre)));
  v_nuevas := v_cierre;
  -- El pozo de cada RUC y moneda se mira una vez por vuelta, no una vez por
  -- cada OC o cada factura: con 400 facturas de un proveedor, un pago a cuenta
  -- tardaba 10 s (lo midió el auditor).
  while cardinality(v_nuevas) > 0 loop
    v_nuevas := array(
      with n as (select x as id from unnest(v_nuevas) x),
      pares as (select distinct public.ruc_de_la_compra(o2.id) as ruc, o2.moneda
                  from n join public.ordenes_compra_materiales o2 on o2.id = n.id and o2.con_factura),
      fx as (select f.adquisicion_id as id from n cross join lateral public.facturas_de_la_compra(n.id) f
             union
             select x.adquisicion_id from public.pagos_adquisicion x
               join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
              where p.orden_compra_id in (select id from n) and x.anulado_en is null
             union
             select r.adquisicion_id from pares cross join lateral public.facturas_a_cuenta_del_ruc(pares.ruc, pares.moneda) r),
      pares_f as (select distinct a.ruc_proveedor, a.moneda from public.adquisiciones a where a.id in (select id from fx)),
      oc as (select o.id from public.adquisiciones a cross join lateral unnest(public.compras_de_la_factura(a)) o(id)
              where a.id in (select id from fx)
             union
             select o.id from pares_f cross join lateral unnest(public.compras_a_cuenta_del_ruc(pares_f.ruc_proveedor, pares_f.moneda)) o(id))
      select distinct c.id
        from oc
        join public.ordenes_compra_materiales c on c.id = oc.id and (not c.con_factura or (public.pago_a_cuenta_en_marcha() and public.compra_a_cuenta_viva(c.id)))
       where not (c.id = any(v_cierre)));
    v_cierre := v_cierre || v_nuevas;
    if cardinality(v_cierre) > 200 then
      raise exception 'Estas OC comparten facturas con más de 200 OC: avisa al administrador del sistema.'
        using errcode = 'check_violation';
    end if;
  end loop;
  return array(select x from unnest(v_cierre) x order by 1);
end;
$function$;

-- 2.2 El bloqueo: también las facturas del RUC que pueden tomar lo pagado a cuenta.
CREATE OR REPLACE FUNCTION public.bloquear_cierre(p_compras uuid[], p_factura uuid DEFAULT NULL::uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cierre uuid[];
  v_adq    public.adquisiciones%rowtype;
begin
  if p_factura is not null then
    select * into v_adq from public.adquisiciones where id = p_factura;
  end if;
  v_cierre := public.compras_del_cierre(coalesce(p_compras, '{}')
                                        || case when v_adq.id is not null then public.compras_de_la_factura(v_adq) else '{}'::uuid[] end);
  perform 1 from public.adquisiciones a
   where a.id = p_factura
      or a.id in (select f.adquisicion_id from unnest(v_cierre) c(id) cross join lateral public.facturas_de_la_compra(c.id) f
                  union
                  select x.adquisicion_id from public.pagos_adquisicion x
                    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
                   where p.orden_compra_id = any(v_cierre) and x.anulado_en is null
                  union
                  select r.adquisicion_id
                    from (select distinct public.ruc_de_la_compra(oc.id) as ruc, oc.moneda
                            from unnest(v_cierre) c(id)
                            join public.ordenes_compra_materiales oc on oc.id = c.id and oc.con_factura) pr
                    cross join lateral public.facturas_a_cuenta_del_ruc(pr.ruc, pr.moneda) r)
   order by a.id
     for update;
  perform 1 from public.ordenes_compra_materiales c where c.id = any(v_cierre) order by c.id for no key update;
  return v_cierre;
end;
$function$;

-- 2.3 La conciliación: el pozo de la OC con factura suma las facturas de su
-- RUC, y el reparto va en tres vueltas (lo ya tomado, las de su OC, las demás
-- del RUC). Al final, mira el
-- pendiente de toda OC con factura que tiene un pago a cuenta, aunque no tenga
-- factura suya.
CREATE OR REPLACE FUNCTION public.conciliar_pago_directo(p_compras uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cierre   uuid[];
  v_oc       record;
  v_p        record;
  v_x        record;
  v_facturas uuid[];
  v_libres   numeric[];
  v_f        uuid;
  v_marcha   boolean := public.pago_a_cuenta_en_marcha();
  v_pg_id    uuid[] := '{}';
  v_pg_oc    uuid[] := '{}';
  v_pg_mon   text[] := '{}';
  v_pg_resto numeric[] := '{}';
  v_pg_cta   boolean[] := '{}';
  i          integer;
  n          integer;
  v_d_pago   uuid[] := '{}';
  v_d_fact   uuid[] := '{}';
  v_d_monto  numeric[] := '{}';
  v_resto    numeric;
  v_toma     numeric;
  v_hay      boolean;
  v_pago     public.pagos_orden_compra%rowtype;
  v_nombre   text;
  v_a_cuenta boolean;
  v_ref      text;
  v_por      text := nullif(btrim(coalesce(current_setting('metalwork.conciliacion_por', true), '')), '');
  j          integer;
  k          integer;
begin
  v_cierre := public.bloquear_cierre(array(select distinct x from unnest(p_compras) x where x is not null));
  if cardinality(v_cierre) = 0 then return; end if;

  -- El pozo: las facturas de la compra de cada OC del cierre, en la moneda de esa OC.
  select coalesce(array_agg(a.id order by a.id), '{}'),
         coalesce(array_agg(a.total - coalesce((
                    select sum(x.monto) from public.pagos_adquisicion x
                     where x.adquisicion_id = a.id and x.anulado_en is null
                       and (x.pago_orden_compra_id is null
                            or exists (select 1 from public.pagos_orden_compra p
                                        where p.id = x.pago_orden_compra_id and p.anulado_en is null
                                          and (x.monto_de_la_boleta is not null or not (p.orden_compra_id = any(v_cierre)))))), 0)
                  order by a.id), '{}')
    into v_facturas, v_libres
    from public.adquisiciones a
   where a.id in (select f.adquisicion_id
                    from unnest(v_cierre) c(id)
                    join public.ordenes_compra_materiales oc on oc.id = c.id
                    cross join lateral public.facturas_de_la_compra(c.id) f
                    join public.adquisiciones b on b.id = f.adquisicion_id and b.moneda = oc.moneda
                  union
                  -- Regla 24: lo pagado a cuenta de una OC con factura lo toma
                  -- cualquier factura de su RUC y su moneda (`facturas_a_cuenta_del_ruc`).
                  select r.adquisicion_id
                    from (select distinct public.ruc_de_la_compra(oc.id) as ruc, oc.moneda
                            from unnest(v_cierre) c(id)
                            join public.ordenes_compra_materiales oc on oc.id = c.id and oc.con_factura) pr
                    cross join lateral public.facturas_a_cuenta_del_ruc(pr.ruc, pr.moneda) r);

  -- El reparto. La OC que se pagó primero toma primero, en tres vueltas:
  --   1. Regla 24: lo que cada pago a cuenta ya tenía tomado se queda donde
  --      está, toma por toma y en el orden en que se tomó, mientras esa factura
  --      todavía pueda tomarlo (es de su OC o del pozo de su RUC) y le quepa: la
  --      factura pudo pagarse contando con eso. Ordenado por la fecha de la
  --      factura, lo ya tomado se iba a la factura emitida antes y registrada
  --      después, y las ya pagadas volvían a deberse (lo vio el auditor).
  --      Pero si esa factura es de otra OC que tiene su propio pago a cuenta,
  --      la toma pasa a ese pago, por el mismo monto.
  --   2. Cada pago, en las facturas de su OC, por su fecha.
  --   3. Regla 24: lo que sobra de cada pago a cuenta, en las demás facturas
  --      del RUC, por su fecha, después de la vuelta 2 de todas las OC. En una
  --      sola vuelta, el pago de la OC B se comía la factura de la OC D antes
  --      de que D llegara a la suya, y la factura de D no se podía registrar
  --      (lo vio el auditor).
  -- Con la regla apagada, o en la OC con boleta, solo la vuelta 2, como antes.
  for v_oc in select c.id, c.moneda, c.con_factura
                from public.ordenes_compra_materiales c
                left join lateral (select p.fecha_pago, p.creado_en from public.pagos_orden_compra p
                                    where p.orden_compra_id = c.id and p.anulado_en is null
                                    order by p.fecha_pago, p.creado_en limit 1) pp on true
               where c.id = any(v_cierre)
               order by pp.fecha_pago nulls last, pp.creado_en nulls last, c.id loop
    for v_p in select l.pago_id, l.para_repartir from public.libre_de_los_pagos_de_compra(v_oc.id) l
                where l.para_repartir > 0 order by l.orden loop
      v_pg_id    := v_pg_id || v_p.pago_id;
      v_pg_oc    := v_pg_oc || v_oc.id;
      v_pg_mon   := v_pg_mon || v_oc.moneda;
      v_pg_resto := v_pg_resto || v_p.para_repartir;
      v_pg_cta   := v_pg_cta || (v_oc.con_factura and v_marcha);
    end loop;
  end loop;

  -- Vuelta 1: lo ya tomado se queda.
  if v_marcha then
    for v_x in select x.pago_orden_compra_id as pago, x.adquisicion_id as factura, x.monto
                 from public.pagos_adquisicion x
                where x.pago_orden_compra_id = any(v_pg_id) and x.anulado_en is null and x.monto_de_la_boleta is null
                order by x.creado_en, x.id loop
      i := array_position(v_pg_id, v_x.pago);
      continue when not v_pg_cta[i] or v_pg_resto[i] <= 0;
      j := array_position(v_facturas, v_x.factura);
      continue when j is null or v_libres[j] <= 0;
      continue when not exists (select 1 from public.facturas_de_la_compra(v_pg_oc[i]) f
                                  join public.adquisiciones a on a.id = f.adquisicion_id and a.moneda = v_pg_mon[i]
                                 where f.adquisicion_id = v_x.factura)
                and not exists (select 1 from public.facturas_a_cuenta_del_ruc(public.ruc_de_la_compra(v_pg_oc[i]), v_pg_mon[i]) r
                                 where r.adquisicion_id = v_x.factura);
      v_toma := least(v_x.monto, v_pg_resto[i], v_libres[j]);
      v_d_pago := v_d_pago || v_x.pago;
      v_d_fact := v_d_fact || v_x.factura;
      v_d_monto := v_d_monto || v_toma;
      v_pg_resto[i] := v_pg_resto[i] - v_toma;
      v_libres[j] := v_libres[j] - v_toma;
    end loop;
    -- La factura de una OC que tiene su propio pago a cuenta por repartir no
    -- se queda con lo de otra OC del RUC: cambia esa toma por la de su pago,
    -- por el mismo monto. La factura sigue pagada igual y lo de la otra OC
    -- vuelve a quedar a cuenta, con su pendiente abierto. Sin esto, la factura
    -- corregida de la OC A a la B seguía tomando lo de la A: la B quedaba con
    -- su plata sin descontar, la A sin su factura y los dos pendientes
    -- cerrados (lo vieron los dos auditores).
    for n in 1 .. coalesce(cardinality(v_d_pago), 0) loop
      i := array_position(v_pg_id, v_d_pago[n]);
      continue when exists (select 1 from public.facturas_de_la_compra(v_pg_oc[i]) f where f.adquisicion_id = v_d_fact[n]);
      for k in 1 .. cardinality(v_pg_id) loop
        exit when v_d_monto[n] <= 0;
        continue when k = i or not v_pg_cta[k] or v_pg_resto[k] <= 0 or v_pg_mon[k] <> v_pg_mon[i];
        continue when not exists (select 1 from public.facturas_de_la_compra(v_pg_oc[k]) f where f.adquisicion_id = v_d_fact[n]);
        v_toma := least(v_d_monto[n], v_pg_resto[k]);
        v_d_monto[n] := v_d_monto[n] - v_toma;
        v_pg_resto[i] := v_pg_resto[i] + v_toma;
        v_d_pago := v_d_pago || v_pg_id[k];
        v_d_fact := v_d_fact || v_d_fact[n];
        v_d_monto := v_d_monto || v_toma;
        v_pg_resto[k] := v_pg_resto[k] - v_toma;
      end loop;
    end loop;
  end if;

  -- Vuelta 2: las facturas de su OC.
  for i in 1 .. coalesce(cardinality(v_pg_id), 0) loop
    continue when v_pg_resto[i] <= 0;
    for v_f in select a.id from public.facturas_de_la_compra(v_pg_oc[i]) f
                 join public.adquisiciones a on a.id = f.adquisicion_id
                where a.moneda = v_pg_mon[i]
                order by a.fecha_emision, a.creado_en, a.id loop
      exit when v_pg_resto[i] <= 0;
      j := array_position(v_facturas, v_f);
      continue when j is null or v_libres[j] <= 0;
      v_toma := least(v_pg_resto[i], v_libres[j]);
      v_d_pago := v_d_pago || v_pg_id[i];
      v_d_fact := v_d_fact || v_f;
      v_d_monto := v_d_monto || v_toma;
      v_pg_resto[i] := v_pg_resto[i] - v_toma;
      v_libres[j] := v_libres[j] - v_toma;
    end loop;
  end loop;

  -- Vuelta 3: lo que sobra de cada pago a cuenta, en las demás facturas del RUC.
  for i in 1 .. coalesce(cardinality(v_pg_id), 0) loop
    continue when not v_pg_cta[i] or v_pg_resto[i] <= 0;
    for v_f in select r.adquisicion_id
                 from public.facturas_a_cuenta_del_ruc(public.ruc_de_la_compra(v_pg_oc[i]), v_pg_mon[i]) r
                 join public.adquisiciones a on a.id = r.adquisicion_id
                order by a.fecha_emision, a.creado_en, a.id loop
      exit when v_pg_resto[i] <= 0;
      j := array_position(v_facturas, v_f);
      continue when j is null or v_libres[j] <= 0;
      v_toma := least(v_pg_resto[i], v_libres[j]);
      v_d_pago := v_d_pago || v_pg_id[i];
      v_d_fact := v_d_fact || v_f;
      v_d_monto := v_d_monto || v_toma;
      v_pg_resto[i] := v_pg_resto[i] - v_toma;
      v_libres[j] := v_libres[j] - v_toma;
    end loop;
  end loop;

  -- Una toma por pago y factura, en el orden en que salió; sin las que quedaron en cero.
  select coalesce(array_agg(u.pago order by u.primero), '{}'),
         coalesce(array_agg(u.factura order by u.primero), '{}'),
         coalesce(array_agg(u.monto order by u.primero), '{}')
    into v_d_pago, v_d_fact, v_d_monto
    from (select d.pago, d.factura, sum(d.monto) as monto, min(d.n) as primero
            from unnest(v_d_pago, v_d_fact, v_d_monto) with ordinality d(pago, factura, monto, n)
           group by d.pago, d.factura
          having sum(d.monto) > 0) u;

  -- Lo que ya está tomado y calza se queda; lo demás se anula, en todo el cierre.
  for v_x in select x.id, x.pago_orden_compra_id, x.adquisicion_id, x.monto, x.monto_de_la_boleta, x.registrado_por,
                    p.anulado_en as pago_anulado, p.motivo_anulacion as motivo_pago, a.estado as estado_factura,
                    public.nombre_de_oc(c.numero, c.referencia) as nombre,
                    -- La OC con factura que Tesorería pagó a cuenta antes de su factura (regla 24).
                    c.con_factura as a_cuenta
               from public.pagos_adquisicion x
               join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
               join public.ordenes_compra_materiales c on c.id = p.orden_compra_id
               join public.adquisiciones a on a.id = x.adquisicion_id
              where p.orden_compra_id = any(v_cierre) and x.anulado_en is null
              order by x.creado_en, x.id loop
    if v_x.monto_de_la_boleta is not null then
      -- Lo que Tesorería pasó a mano se queda mientras su pago siga y su factura esté registrada.
      continue when v_x.pago_anulado is null and v_x.estado_factura = 'REGISTRADA';
    else
      v_hay := false;
      for k in 1 .. cardinality(v_d_pago) loop
        if v_d_monto[k] is not null and v_d_pago[k] = v_x.pago_orden_compra_id
           and v_d_fact[k] = v_x.adquisicion_id and v_d_monto[k] = v_x.monto then
          v_d_monto[k] := null;
          v_hay := true;
          exit;
        end if;
      end loop;
      continue when v_hay;
    end if;
    perform set_config('metalwork.aplica_pago_directo', v_x.pago_orden_compra_id::text, true);
    update public.pagos_adquisicion
       set anulado_en = now(), anulado_por = coalesce(public.usuario_actual(), v_x.registrado_por),
           motivo_anulacion = left(case when v_x.pago_anulado is not null
                                        then 'Se anuló el pago ' || case when v_x.a_cuenta then 'a cuenta' else 'de la boleta' end || ' de la ' || v_x.nombre || ': «' || coalesce(v_x.motivo_pago, '') || '»'
                                        when v_x.estado_factura <> 'REGISTRADA'
                                        then 'La factura ya no está registrada: deja de tomar lo pagado ' || case when v_x.a_cuenta then 'a cuenta' else 'por la boleta' end || ' de la ' || v_x.nombre || '.'
                                        else 'La factura ya no toma así el pago ' || case when v_x.a_cuenta then 'a cuenta' else 'de la boleta' end || ' de la ' || v_x.nombre || ': '
                                             || coalesce(v_por, 'cambió la factura, su anexo o sus pagos') || '.' end, 500)
     where id = v_x.id;
  end loop;

  -- Lo que falta tomar.
  for k in 1 .. cardinality(v_d_pago) loop
    continue when v_d_monto[k] is null;
    select * into v_pago from public.pagos_orden_compra where id = v_d_pago[k];
    select public.nombre_de_oc(c.numero, c.referencia), c.con_factura into v_nombre, v_a_cuenta
      from public.ordenes_compra_materiales c where c.id = v_pago.orden_compra_id;
    -- Con el sufijo cabe en los 120 de la referencia.
    v_ref := left(case when v_a_cuenta then 'Pago a cuenta de la ' else 'Pago por la boleta de la ' end || v_nombre, 108);
    -- La fecha y la operación van enteras o no van: cortadas no se leen. Si no
    -- caben las dos, la operación primero: la fecha del pago se ve a su lado.
    if char_length(v_ref || ' del DD/MM/YYYY' || coalesce(' · op. ' || btrim(v_pago.operacion), '')) <= 108 then
      v_ref := v_ref || ' del ' || to_char(v_pago.fecha_pago, 'DD/MM/YYYY') || coalesce(' · op. ' || btrim(v_pago.operacion), '');
    elsif char_length(v_ref || coalesce(' · op. ' || btrim(v_pago.operacion), '')) <= 108 then
      v_ref := v_ref || coalesce(' · op. ' || btrim(v_pago.operacion), '');
    elsif char_length(v_ref || ' del DD/MM/YYYY') <= 108 then
      v_ref := v_ref || ' del ' || to_char(v_pago.fecha_pago, 'DD/MM/YYYY');
    end if;
    if exists (select 1 from public.pagos_adquisicion x
                where x.adquisicion_id = v_d_fact[k] and x.anulado_en is null and x.referencia = v_ref) then
      v_ref := v_ref || ' · ' || left(v_pago.id::text, 8);
    end if;
    perform set_config('metalwork.aplica_pago_directo', v_pago.id::text, true);
    insert into public.pagos_adquisicion (adquisicion_id, fecha, monto, referencia, registrado_por, pago_orden_compra_id)
    values (v_d_fact[k], v_pago.fecha_pago, v_d_monto[k], v_ref, v_pago.registrado_por, v_pago.id);
  end loop;
  perform set_config('metalwork.aplica_pago_directo', '', true);
  -- Regla 24: lo pagado a cuenta de una OC con factura lo toman sus facturas.
  -- Se mira aquí, al final de cada reparto, y no solo al registrar la factura:
  -- la corrección de la factura concilia una sola vez, al final, y por ahí
  -- volvía a abrirse el doble pago (otra moneda, o menos de lo pagado).
  if current_setting('metalwork.corrigiendo', true) is distinct from 'factura' and public.pago_a_cuenta_en_marcha() then
    perform public.pago_a_cuenta_con_su_factura(c.id)
       from public.ordenes_compra_materiales c
      where c.id = any(v_cierre) and c.con_factura
        and (exists (select 1 from public.facturas_de_la_compra(c.id))
             or exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = c.id));
  end if;
  perform public.avisar_pago_directo(v_cierre);
end;
$function$;

-- 2.4 El pendiente de Contabilidad vuelve a abrirse si lo pagado a cuenta que
-- ya estaba tomado se suelta (la factura que lo tomaba se anuló, cambió de RUC o
-- de OC, o su OC dejó de estar aprobada): quedaba CERRADO con plata sin
-- descontar, y Contabilidad dejaba de ver que le falta la factura (lo vieron los
-- dos auditores). Se abre uno nuevo con lo del último cerrado, que se queda
-- como estaba: lo que un área quedó debiendo y cuándo lo hizo es evidencia. El
-- nuevo conserva cuándo siguió Tesorería (Por pagar lo muestra como la fecha
-- del pago) y los días se cuentan desde que vuelve a esperar. El aviso es nuevo
-- y dice por qué volvió: el viejo, marcado sin leer otra vez, quedaba debajo de
-- los veinte más recientes de la campana y no llegaba al celular. Le llega
-- también a quien hizo el cambio: quien corrige una factura no ve que otra OC
-- vuelve a esperar, y con una sola persona en Contabilidad no le llegaba a nadie.
create or replace function public.pago_a_cuenta_reabre_el_pendiente(p_compra uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_c  public.pendientes_entre_areas%rowtype;
  v_id uuid;
begin
  -- Con la regla quitada no se abren pendientes; la OC anulada, o sin pago
  -- vigente, no tiene nada a cuenta que descontar.
  if coalesce((select r.modo from public.reglas_entre_areas r where r.codigo = 'FACTURA_REGISTRADA_PARA_PAGAR'), 'SE_QUITA') = 'SE_QUITA'
     or exists (select 1 from public.ordenes_compra_materiales c where c.id = p_compra and c.anulada_en is not null)
     or not exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null) then
    return;
  end if;
  -- En la misma fila que el candado que abre y el que cierra.
  perform pg_advisory_xact_lock(hashtextextended('entre_areas:FACTURA_REGISTRADA_PARA_PAGAR:' || p_compra::text, 0));
  if exists (select 1 from public.pendientes_entre_areas e
              where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_tipo = 'ORDEN_COMPRA'
                and e.documento_id = p_compra and e.estado = 'ABIERTO') then
    return;
  end if;
  select * into v_c from public.pendientes_entre_areas c
   where c.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and c.documento_tipo = 'ORDEN_COMPRA'
     and c.documento_id = p_compra and c.estado = 'CERRADO'
   order by c.cerrado_en desc, c.id
   limit 1;
  if not found then
    return;
  end if;
  insert into public.pendientes_entre_areas
    (regla_codigo, documento_tipo, documento_id, documento_nombre, codigo_interno, motivo, estado,
     avanzo_por, avanzo_puesto, debe, paso, permiso_que_debe, esperaba_desde, abierto_en)
  values
    (v_c.regla_codigo, v_c.documento_tipo, v_c.documento_id, v_c.documento_nombre, v_c.codigo_interno, v_c.motivo, 'ABIERTO',
     v_c.avanzo_por, v_c.avanzo_puesto, v_c.debe, v_c.paso, v_c.permiso_que_debe, now(), v_c.abierto_en)
  returning id into v_id;
  -- Como `avisar_a_permiso`, sin dejar fuera a quien hizo el cambio.
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id,
         left((case when char_length(v_c.documento_nombre) > 171 then left(v_c.documento_nombre, 170) || '…' else v_c.documento_nombre end)
              || ' vuelve a esperar tu paso', 200),
         left(v_c.paso || ' Lo que Tesorería pagó a cuenta de esta OC volvió a quedar sin descontar: la factura que lo tomaba se anuló o se corrigió, o su OC dejó de estar aprobada.', 500),
         '/entre-areas', 'pendientes_entre_areas', v_id
    from public.usuarios u
   where u.activo
     and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = v_c.permiso_que_debe);
end;
$$;
comment on function public.pago_a_cuenta_reabre_el_pendiente(uuid) is
  'Regla 24 (entrega 24A): cuando lo pagado a cuenta de la OC deja de estar tomado entero, abre otra vez su pendiente de Contabilidad (uno nuevo, con lo del último cerrado) y le avisa por qué. No hace nada con la regla quitada, la OC anulada o sin pago vigente. Interna.';
revoke all on function public.pago_a_cuenta_reabre_el_pendiente(uuid) from public, anon, authenticated;

comment on table public.pendientes_entre_areas is
  'Lo que quedó debiendo un área cuando otra siguió sin esperarla: qué documento, quién siguió (su puesto), por qué, qué paso debía el área y cuánto tardó en hacerlo. Se cierra solo y no se borra. Lo escriben entre_areas_seguir, entre_areas_deja_seguir y entre_areas_cerrar, y para la regla 24 pago_a_cuenta_reabre_el_pendiente, que abre uno nuevo si lo pagado a cuenta se suelta.';

-- 2.5 El pendiente de Contabilidad se cierra también cuando lo pagado a cuenta
-- lo tomaron facturas del mismo RUC, aunque la OC no tenga factura suya; y se
-- vuelve a abrir si lo tomado se suelta.
create or replace function public.pago_a_cuenta_con_su_factura(p_compra uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_c      public.ordenes_compra_materiales%rowtype;
  v_pagado numeric;
  v_tomado numeric;
  v_entera boolean;
  v_otra   text;
  v_mon    text;
  v_cabe   numeric;
begin
  select * into v_c from public.ordenes_compra_materiales where id = p_compra;
  if not found or not v_c.con_factura then
    return;
  end if;
  select coalesce(sum(p.monto), 0) into v_pagado
    from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null;
  v_pagado := v_pagado - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d
                                    where d.orden_compra_id = p_compra and d.anulado_en is null), 0);
  select coalesce(sum(x.monto), 0) into v_tomado
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
    join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
   where p.orden_compra_id = p_compra and x.anulado_en is null;
  -- Sin factura suya registrada: lo pagado a cuenta lo pueden haber tomado las
  -- facturas de su RUC (regla 24). Tomado entero, ya no queda nada que
  -- descontar y el pendiente de Contabilidad se cierra; si no, sigue abierto.
  if not exists (select 1 from public.facturas_de_la_compra(p_compra)) then
    if v_pagado > 0.005 and v_tomado >= v_pagado - 0.005 then
      perform public.entre_areas_cerrar('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', p_compra);
    elsif v_pagado > v_tomado + 0.005 then
      perform public.pago_a_cuenta_reabre_el_pendiente(p_compra);
    end if;
    return;
  end if;
  v_entera := public.compra_facturada_entera(p_compra);
  if v_pagado > 0.005 and public.factura_parcial_comun(p_compra) is not null then
    raise exception 'Tesorería pagó a cuenta de la % %, y la factura % va como parcial: el sistema la reparte entre sus OC en proporción al total de cada una y no le puede descontar ese pago. Pide a Tesorería que anule el pago a cuenta y vuelve a intentarlo: ese mismo pago, con su voucher, se registra después por la factura en «Facturas por pagar».',
      public.nombre_de_oc(v_c.numero, v_c.referencia), case when v_c.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_pagado, 'FM999G999G990D00'),
      public.factura_parcial_comun(p_compra)
      using errcode = 'check_violation';
  end if;
  -- Lo que sus facturas pueden tomar por su total, sin lo que Tesorería les
  -- pagó aparte. Si lo pagado cabe ahí y no lo tomaron, la factura está bien:
  -- no se rechaza, y lo que quedó sin descontar sigue a cuenta con el
  -- pendiente abierto, hasta que otra factura del RUC lo tome. El reparto ya
  -- le pasa a su pago lo que esa factura tomaba de otra OC (2.3), así que no
  -- debería pasar; si pasa, no se cierra con plata suelta. Sin esto, la factura
  -- corregida de una OC a otra del mismo proveedor no se podía guardar (lo vio
  -- el auditor).
  select coalesce(sum(a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                           where x.adquisicion_id = a.id and x.anulado_en is null
                                             and x.pago_orden_compra_id is null), 0)), 0)
    into v_cabe
    from public.facturas_de_la_compra(p_compra) f
    join public.adquisiciones a on a.id = f.adquisicion_id and a.moneda = v_c.moneda;
  if v_pagado > v_tomado + 0.005 and v_pagado <= v_cabe + 0.005 then
    perform public.pago_a_cuenta_reabre_el_pendiente(p_compra);
    return;
  end if;
  if v_pagado > v_tomado + 0.005 then
    v_mon := case when v_c.moneda = 'USD' then 'US$ ' else 'S/ ' end;
    select a.numero_documento || ' va en ' || case when a.moneda = 'USD' then 'dólares' else 'soles' end into v_otra
      from public.facturas_de_la_compra(p_compra) f
      join public.adquisiciones a on a.id = f.adquisicion_id
     where a.moneda <> v_c.moneda
     order by a.fecha_emision, a.creado_en
     limit 1;
    if v_otra is not null then
      raise exception 'Tesorería pagó a cuenta de la % %, y la factura %: la factura de una OC pagada a cuenta va en la moneda de la OC, para tomar lo pagado. Corrígela, o pide a Tesorería que anule el pago a cuenta antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'), v_otra
        using errcode = 'check_violation';
    end if;
    -- Sus facturas parciales ya suman la OC entera: marcarla parcial no cambia nada, lo que no cuadra es el total.
    if v_entera and not exists (select 1 from public.facturas_de_la_compra(p_compra) f where not f.parcial) then
      raise exception 'Tesorería pagó a cuenta de la % %, y con sus facturas la OC queda facturada entera, pero toman solo %: lo facturado no va por menos de lo pagado a cuenta. Revisa el total de la factura, o pide a Tesorería que anule el pago a cuenta que sobra antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'),
        v_mon || to_char(v_tomado, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
    if v_entera then
      raise exception 'Tesorería pagó a cuenta de la % %, y sus facturas toman solo %: la factura que cubre la OC entera no va por menos de lo pagado. Si cubre solo una parte de la OC, márcala como parcial; si no, corrígela o pide a Tesorería que anule el pago a cuenta antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'),
        v_mon || to_char(v_tomado, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
    -- Factura parcial: lo que sobra sigue a cuenta y Contabilidad sigue debiendo la del resto.
    perform public.pago_a_cuenta_reabre_el_pendiente(p_compra);
    return;
  end if;
  perform public.entre_areas_cerrar('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', p_compra);
end;
$$;
comment on function public.pago_a_cuenta_con_su_factura(uuid) is
  'Regla 24: mira lo pagado a cuenta de la OC contra lo que tomaron las facturas. Tomado entero (por las suyas o por las de su RUC), cierra el pendiente de Contabilidad; si lo tomado se soltó, lo abre otra vez (pago_a_cuenta_reabre_el_pendiente). Rechaza la factura que cubre la OC entera y no alcanza para lo pagado, la parcial común y la de otra moneda. Interna.';


-- 3. Solo la OC de contado, de un proveedor con RUC -----------------------------------------------
-- La de crédito se paga por su factura, a su plazo: pagarla antes es adelantar
-- plata que todavía no se debe. Sin el RUC del proveedor en el padrón, ninguna
-- factura sabría tomar lo pagado. Disparador propio: `registrar_pago_compra`
-- no se reescribe.
create or replace function public.fn_pago_a_cuenta_de_contado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_c public.ordenes_compra_materiales%rowtype;
begin
  select * into v_c from public.ordenes_compra_materiales where id = new.orden_compra_id;
  if not v_c.con_factura or not public.pago_a_cuenta_en_marcha() then
    return new;
  end if;
  if v_c.condicion_pago is distinct from 'CONTADO' then
    raise exception 'La % es a crédito: se paga por su factura en «Facturas por pagar», a su plazo. A cuenta se pagan solo las OC de contado.',
      public.nombre_de_oc(v_c.numero, v_c.referencia) using errcode = 'check_violation';
  end if;
  if public.ruc_de_la_compra(v_c.id) is null then
    raise exception 'El proveedor de la % no tiene su RUC en el padrón: sin él, su factura no sabría descontar lo pagado a cuenta. Pide a Logística que lo registre y vuelve a intentarlo.',
      public.nombre_de_oc(v_c.numero, v_c.referencia) using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_pago_a_cuenta_de_contado() from public, anon, authenticated;
create or replace trigger trg_pago_a_cuenta_de_contado
  before insert on public.pagos_orden_compra
  for each row execute function public.fn_pago_a_cuenta_de_contado();

-- 3.1 El pago a cuenta se descuenta en el acto de la factura del RUC que ya
-- esté registrada. `registrar_pago_compra` concilia solo si la OC tiene factura
-- suya; la del RUC la mira este disparador.
create or replace function public.fn_pago_a_cuenta_se_descuenta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if public.pago_a_cuenta_en_marcha()
     and exists (select 1 from public.ordenes_compra_materiales c where c.id = new.orden_compra_id and c.con_factura) then
    perform public.conciliar_pago_directo(array[new.orden_compra_id]);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_pago_a_cuenta_se_descuenta() from public, anon, authenticated;
create or replace trigger trg_pago_a_cuenta_se_descuenta
  after insert on public.pagos_orden_compra
  for each row execute function public.fn_pago_a_cuenta_se_descuenta();


-- 4. La factura del RUC toma el anticipo al registrarse, corregirse o anularse -----------------------
-- La factura sin OC, o enlazada a otra OC, no trae en `compras_de_la_factura`
-- las OC que pagaron a cuenta a su proveedor: este disparador las busca por su
-- RUC. Corre al confirmar la transacción (diferido): la corrección de una
-- factura deja la conciliación para el final, y aquí ya terminó.
create or replace function public.fn_factura_toma_el_anticipo_del_ruc()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_adq     public.adquisiciones%rowtype;
  v_compras uuid[] := '{}';
begin
  if current_setting('metalwork.corrigiendo', true) = 'factura' or not public.pago_a_cuenta_en_marcha() then
    return null;
  end if;
  if tg_table_name = 'adquisiciones' then
    if tg_op = 'UPDATE' then
      if (new.estado, new.total, new.moneda, new.ruc_proveedor, new.tipo, new.orden_compra_id, new.documento_compra_id)
         is not distinct from (old.estado, old.total, old.moneda, old.ruc_proveedor, old.tipo, old.orden_compra_id, old.documento_compra_id) then
        return null;
      end if;
      if old.tipo = 'FACTURA_COMPRA' then
        v_compras := public.compras_a_cuenta_del_ruc(old.ruc_proveedor, old.moneda);
      end if;
    end if;
    select * into v_adq from public.adquisiciones where id = new.id;
  else
    if tg_op = 'UPDATE' and (new.quitada_en, new.orden_compra_id, new.adquisicion_id, new.parcial)
                            is not distinct from (old.quitada_en, old.orden_compra_id, old.adquisicion_id, old.parcial) then
      return null;
    end if;
    select * into v_adq from public.adquisiciones where id = new.adquisicion_id;
  end if;
  if v_adq.tipo = 'FACTURA_COMPRA' then
    -- Y las OC cuyos pagos ya toma (`compras_de_la_factura`): una OC repartida
    -- no está en `compras_a_cuenta_del_ruc`, y anulada la factura, lo suyo no se soltaba.
    v_compras := v_compras || public.compras_a_cuenta_del_ruc(v_adq.ruc_proveedor, v_adq.moneda)
                 || public.compras_de_la_factura(v_adq);
  end if;
  if cardinality(v_compras) > 0 then
    perform public.conciliar_pago_directo(v_compras);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_factura_toma_el_anticipo_del_ruc() from public, anon, authenticated;
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_factura_toma_el_anticipo_del_ruc'
                                            and tgrelid = 'public.adquisiciones'::regclass) then
    create constraint trigger trg_factura_toma_el_anticipo_del_ruc
      after insert or update on public.adquisiciones
      deferrable initially deferred
      for each row execute function public.fn_factura_toma_el_anticipo_del_ruc();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_factura_toma_el_anticipo_del_ruc'
                                            and tgrelid = 'public.adquisiciones_ordenes_compra'::regclass) then
    create constraint trigger trg_factura_toma_el_anticipo_del_ruc
      after insert or update on public.adquisiciones_ordenes_compra
      deferrable initially deferred
      for each row execute function public.fn_factura_toma_el_anticipo_del_ruc();
  end if;
end $$;


-- 4.1 Cuando Gerencia aprueba, rechaza o anula la OC de una factura, la factura
-- entra o sale de las que toman el anticipo (1.1): se vuelve a repartir el RUC.
-- Sin esto, la factura recién aprobada se quedaba sin tomar lo pagado a cuenta,
-- y el freno no dejaba pagarla.
create or replace function public.fn_aprobacion_reparte_el_anticipo_del_ruc()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_compras uuid[] := '{}';
begin
  if not public.pago_a_cuenta_en_marcha() then return null; end if;
  select coalesce(array_agg(distinct x), '{}') into v_compras
    from public.facturas_de_la_compra(new.id) f
    join public.adquisiciones a on a.id = f.adquisicion_id and a.tipo = 'FACTURA_COMPRA'
    cross join lateral unnest(public.compras_a_cuenta_del_ruc(a.ruc_proveedor, a.moneda) || public.compras_de_la_factura(a)) x;
  if cardinality(v_compras) > 0 then
    perform public.conciliar_pago_directo(v_compras);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_aprobacion_reparte_el_anticipo_del_ruc() from public, anon, authenticated;
create or replace trigger trg_aprobacion_reparte_el_anticipo_del_ruc
  after update on public.ordenes_compra_materiales
  for each row
  when (old.aprobacion is distinct from new.aprobacion or old.anulada_en is distinct from new.anulada_en)
  execute function public.fn_aprobacion_reparte_el_anticipo_del_ruc();

-- 4.2 Cuando se anula un pago propio de la factura (o el descuento de una nota
-- de crédito), la factura vuelve a deber y toma el anticipo del RUC. El
-- disparador de antes (`fn_conciliar_por_pago_de_factura`) mira solo las OC de
-- la factura: la factura sin OC volvía a deber con el anticipo sin descontar, y
-- el freno no la dejaba pagar (lo vieron los dos auditores).
create or replace function public.fn_pago_anulado_toma_el_anticipo_del_ruc()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_adq public.adquisiciones%rowtype;
begin
  if new.pago_orden_compra_id is not null or old.anulado_en is not null or new.anulado_en is null
     or current_setting('metalwork.corrigiendo', true) = 'factura' or not public.pago_a_cuenta_en_marcha() then
    return null;
  end if;
  select * into v_adq from public.adquisiciones where id = new.adquisicion_id;
  if v_adq.tipo = 'FACTURA_COMPRA'
     and exists (select 1 from public.facturas_a_cuenta_del_ruc(v_adq.ruc_proveedor, v_adq.moneda) r where r.adquisicion_id = v_adq.id) then
    perform public.conciliar_pago_directo(public.compras_a_cuenta_del_ruc(v_adq.ruc_proveedor, v_adq.moneda));
  end if;
  return null;
end;
$$;
revoke all on function public.fn_pago_anulado_toma_el_anticipo_del_ruc() from public, anon, authenticated;
create or replace trigger trg_pago_anulado_toma_el_anticipo_del_ruc
  after update on public.pagos_adquisicion
  for each row execute function public.fn_pago_anulado_toma_el_anticipo_del_ruc();


-- 5. El freno donde sale la plata ------------------------------------------------------------------
-- Mientras al RUC le quede algo pagado a cuenta sin descontar, su factura no
-- se paga en «Facturas por pagar»: la plata saldría dos veces. Con todo lo de
-- arriba no debería pasar nunca; si pasa, se detiene aquí y no en la caja.
create or replace function public.fn_pago_factura_descuenta_el_anticipo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_adq public.adquisiciones%rowtype;
  v_ant record;
begin
  if new.pago_orden_compra_id is not null or new.nota_credito_id is not null or new.anulado_en is not null
     or not public.pago_a_cuenta_en_marcha() then
    return new;
  end if;
  select * into v_adq from public.adquisiciones where id = new.adquisicion_id;
  if not exists (select 1 from public.facturas_a_cuenta_del_ruc(v_adq.ruc_proveedor, v_adq.moneda) f
                  where f.adquisicion_id = v_adq.id) then
    return new;
  end if;
  select * into v_ant from public.anticipo_sin_descontar_del_ruc(v_adq.ruc_proveedor, v_adq.moneda);
  if v_ant.monto > 0.005 then
    raise exception 'Tesorería pagó a cuenta % a este proveedor (%) y todavía no está descontado de sus facturas: la % no se paga sin descontarlo antes, o la plata saldría dos veces. Avisa al administrador del sistema.',
      case when v_adq.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_ant.monto, 'FM999G999G990D00'),
      v_ant.compras, v_adq.numero_documento
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_pago_factura_descuenta_el_anticipo() from public, anon, authenticated;
create or replace trigger trg_pago_factura_descuenta_el_anticipo
  before insert on public.pagos_adquisicion
  for each row execute function public.fn_pago_factura_descuenta_el_anticipo();


-- 6. Lo que Tesorería ve para pagar a cuenta: solo las de contado -------------------------------------
-- 6.0 Lo que le falta a la OC a cuenta. Con el anticipo del RUC, lo pagado a
-- cuenta de una OC puede tomarlo la factura de otra OC del mismo proveedor:
-- esa plata pagó la otra factura y no está libre.
-- «tomado» es ahora solo lo que tomaron sus facturas: la fila decía «la parcial
-- de S/ 40 tomó S/ 80», sumando lo que tomó la de otra OC (lo vio el banco). Lo
-- que falta pagar sigue contando todo lo pagado a la OC: no invita a pagar de
-- nuevo lo que ya salió, y de qué OC tomó cada factura lo dice la entrega 24B.
create or replace function public.lo_que_falta_a_cuenta(p_compra uuid)
returns table (facturado numeric, tomado numeric, libre numeric, debe numeric, por_pagar numeric, otra_moneda text, comun text)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c       public.ordenes_compra_materiales%rowtype;
  v_total   numeric;
  v_pagado  numeric;
  v_todo    numeric;
begin
  select * into v_c from public.ordenes_compra_materiales c where c.id = p_compra;
  if not found then return; end if;
  v_total := public.total_orden_compra(p_compra);
  select coalesce(sum(p.monto), 0) into v_pagado
    from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null;
  v_pagado := v_pagado - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d
                                    where d.orden_compra_id = p_compra and d.anulado_en is null), 0);
  facturado := coalesce((select f.facturado from public.compras_facturadas(array[p_compra], null) f
                          where f.orden_compra_id = p_compra), 0);
  -- Lo que tomaron de sus pagos todas las facturas, de esta OC o de otra del RUC.
  select coalesce(sum(x.monto), 0) into v_todo
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
    join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
   where p.orden_compra_id = p_compra and x.anulado_en is null;
  -- Lo que tomaron sus facturas.
  select coalesce(sum(x.monto), 0) into tomado
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
    join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
   where p.orden_compra_id = p_compra and x.anulado_en is null
     and x.adquisicion_id in (select f.adquisicion_id from public.facturas_de_la_compra(p_compra) f);
  libre := greatest(v_pagado - v_todo, 0);
  -- Lo que cada factura en la moneda de la OC espera todavía de esta OC.
  select coalesce(sum(greatest(least(
           (e->>'parte')::numeric
             - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                          join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
                         where x.adquisicion_id = a.id and x.anulado_en is null and p.orden_compra_id = p_compra), 0),
           a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                left join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
                               where x.adquisicion_id = a.id and x.anulado_en is null
                                 and (x.pago_orden_compra_id is null or p.anulado_en is null)), 0)), 0)), 0)
    into debe
    from public.compras_facturadas(array[p_compra], null) cf
    cross join lateral jsonb_array_elements(cf.facturas) e
    join public.adquisiciones a on a.id = (e->>'id')::uuid
   where cf.orden_compra_id = p_compra and not coalesce((e->>'boleta')::boolean, false)
     and (e->>'parte') is not null and a.moneda = v_c.moneda;
  debe := round(debe, 2);
  por_pagar := greatest(round(least(v_total - facturado - libre + debe, v_total - v_pagado), 2), 0);
  select a.numero_documento || ' en ' || case when a.moneda = 'USD' then 'dólares' else 'soles' end into otra_moneda
    from public.facturas_de_la_compra(p_compra) f
    join public.adquisiciones a on a.id = f.adquisicion_id
   where a.moneda <> v_c.moneda
   order by a.fecha_emision, a.creado_en
   limit 1;
  comun := public.factura_parcial_comun(p_compra);
  return next;
end;
$$;

create or replace function public.compras_con_factura_sin_registrar()
returns table (
  id uuid, numero text, referencia text, proveedor_id uuid, proveedor text, proveedor_documento text,
  codigo_interno text, moneda text, total numeric, sin_precio boolean, condicion_pago text, dias_credito integer,
  creado_en timestamptz, aprobado_en timestamptz, pagado numeric, cancelada boolean, ultimo_pago date,
  factura_anexada text, siguio_puesto text, siguio_motivo text, siguio_en timestamptz,
  facturas_parciales text, tomado numeric, facturado numeric, por_pagar numeric, factura_otra_moneda text, parciales_deben numeric, factura_comun text,
  factura_comun_id uuid)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('tesoreria.registrar_pagos') or public.tiene_permiso('tesoreria.ver_documentos')) then
    raise exception 'No tienes permiso para ver las OC por pagar.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, c.numero, c.referencia, c.proveedor_id, c.proveedor, p.numero_documento, c.codigo_interno, c.moneda,
         t.total,
         exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.precio_unitario is null),
         c.condicion_pago, c.dias_credito, c.creado_en, c.aprobado_en,
         nt.neto::numeric(14, 2),
         nt.neto > 0 and (coalesce(pc.sin_completar, false) or lf.por_pagar <= 0.005),
         g.ultimo,
         (select coalesce(d.numero_documento, d.nombre_archivo) from public.documentos_compra_material d
           where d.orden_compra_id = c.id and d.tipo = 'FACTURA' and d.anulado_en is null
           order by d.creado_en desc limit 1),
         pe.avanzo_puesto, pe.motivo, pe.abierto_en,
         (select string_agg(a.numero_documento, ', ' order by a.fecha_emision, a.creado_en)
            from public.facturas_de_la_compra(c.id) f join public.adquisiciones a on a.id = f.adquisicion_id),
         lf.tomado::numeric(14, 2),
         lf.facturado::numeric(14, 2), lf.por_pagar::numeric(14, 2), lf.otra_moneda, lf.debe::numeric(14, 2), lf.comun,
         -- Solo mientras se debe algo de ella: pagada entera, ya no está en «Facturas por pagar».
         (select fc.adquisicion_id from public.factura_parcial_comun_de(c.id) fc
            join public.adquisiciones a on a.id = fc.adquisicion_id
           where lf.comun is not null
             and a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                      where x.adquisicion_id = a.id and x.anulado_en is null), 0) > 0.005)
    from public.ordenes_compra_materiales c
    left join public.proveedores p on p.id = c.proveedor_id
    cross join lateral (select public.total_orden_compra(c.id) as total) t
    left join lateral (
      select sum(x.monto) as pagado, max(x.fecha_pago) as ultimo
        from public.pagos_orden_compra x where x.orden_compra_id = c.id and x.anulado_en is null
    ) g on true
    left join lateral (
      select sum(x.monto) as devuelto from public.devoluciones_orden_compra x
       where x.orden_compra_id = c.id and x.anulado_en is null
    ) dv on true
    cross join lateral (select coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) as neto) nt
    cross join lateral public.pago_que_cancela_la_compra(c.id, null) pc
    cross join lateral public.lo_que_falta_a_cuenta(c.id) lf
    left join lateral (
      select e.avanzo_puesto, e.motivo, e.abierto_en from public.pendientes_entre_areas e
       where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_tipo = 'ORDEN_COMPRA'
         and e.documento_id = c.id and e.estado = 'ABIERTO'
       limit 1
    ) pe on true
   where c.con_factura and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
     -- A cuenta se pagan solo las de contado (entrega 24A): la de crédito se paga por su factura, a su plazo.
     and c.condicion_pago = 'CONTADO'
     and not public.compra_facturada_entera(c.id)
   order by coalesce(c.aprobado_en, c.creado_en), c.id;
end;
$$;


-- 7. La regla 24 gobierna su candado y pasa a «Avisa» ----------------------------------------------
-- Lo que la conecta (mientras frena, se puede escribir) y lo que dice que pasará.
-- Después el modo, por `cambiar_regla_entre_areas` y solo la primera vez: si el
-- administrador ya la cambió (tiene historial), se respeta lo que dejó.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = true,
       permiso_que_debe = 'adquisiciones.registrar', paso = 'Registra la factura de la compra.',
       documento_tipo = 'ORDEN_COMPRA', documento_tabla = 'ordenes_compra_materiales',
       permiso_que_espera = 'tesoreria.registrar_pagos', funcion_que_ve = 've_la_orden_de_compra',
       que_pasara = 'Tesorería registra un pago a cuenta de la OC de contado aprobada, con su voucher y un motivo. Es un anticipo del proveedor: cualquier factura de su RUC lo toma al registrarse, y en «Facturas por pagar» ya figura descontado.'
 where r.codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and r.modo = 'FRENA'
   and (r.gobernada, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla, r.permiso_que_espera, r.funcion_que_ve, r.que_pasara)
       is distinct from (true, 'adquisiciones.registrar', 'Registra la factura de la compra.', 'ORDEN_COMPRA', 'ordenes_compra_materiales',
                         'tesoreria.registrar_pagos', 've_la_orden_de_compra',
                         'Tesorería registra un pago a cuenta de la OC de contado aprobada, con su voucher y un motivo. Es un anticipo del proveedor: cualquier factura de su RUC lo toma al registrarse, y en «Facturas por pagar» ya figura descontado.');

do $$
begin
  if exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR') then
    raise notice 'La regla 24 ya tiene historial: se deja en el modo que dejó el administrador (%).',
      (select r.modo from public.reglas_entre_areas r where r.codigo = 'FACTURA_REGISTRADA_PARA_PAGAR');
  else
    perform public.cambiar_regla_entre_areas('FACTURA_REGISTRADA_PARA_PAGAR', 'AVISA', null,
      'Entrega 24A del plan de áreas independientes: Tesorería paga a cuenta la OC de contado con un motivo, y cualquier factura del RUC del proveedor lo descuenta.');
  end if;
end $$;

comment on function public.pago_a_cuenta_en_marcha() is
  'Regla 24: verdadero cuando su candado está gobernado (desde la entrega 24A, migración 20270112100000). Con ella apagada, lo del pago a cuenta no corre. Interna.';
