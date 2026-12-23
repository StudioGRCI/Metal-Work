-- =============================================================================
-- LO QUE YA NO VA A LLEGAR DE UNA COMPRA (supervisión del 23/12/2026, punto 05)
-- -----------------------------------------------------------------------------
-- La compra llegó en parte y el proveedor avisa que el resto ya no lo trae. No
-- había salida: Gerencia no la anula («ya entró a Almacén»), Logística no le
-- corrige la cantidad (la línea ya está en el kardex) ni compra lo que falta a
-- otro proveedor («ya va en otra compra»), y la OC se quedaba esperando para
-- siempre. La única forma era mentir en el kardex: recibir lo que no llegó y
-- devolverlo.
--
-- Decisión 11 del dueño (23/12/2026): lo dice Logística, por material, con su
-- motivo, y le avisa a quien lo pidió. Es el «No lo repone» de las devoluciones
-- (20261022185000), para lo que nunca llegó:
--
--   1. Queda en la línea de la OC: cuánto, por qué, quién y cuándo. Lo pedido, su
--      precio y el total de la OC no cambian: lo que se compró sigue diciendo lo
--      que se compró.
--   2. `cuenta_de_la_linea_de_compra` lo suma a lo que ya no se espera. De ahí
--      leen el Control de compras, los plazos, la Reposición de stock, lo que
--      Almacén puede recibir y el avance del requerimiento: todos la dan por
--      cerrada sin tocarlos uno por uno.
--   3. Lo que todavía le falta a cada requerimiento vuelve a «por comprar», y a
--      quien lo pidió le llega el aviso (`recomprar_lo_devuelto`, la misma cuenta
--      de lo devuelto sin reponer). Esa cuenta se rehace (sección 3): cuando varios
--      requerimientos comparten la compra, se le quitaba a uno que ya tenía lo suyo.
--   4. A Almacén le llega que ya no lo espere, y a quien lleva el dinero, que la
--      factura o el pago no son por el total. El total de la OC no cambia, pero lo
--      que se le paga sí (`lo_que_se_paga_de_la_compra`): pagado lo que llegó, la
--      OC queda pagada, y facturado lo que llegó, no espera otra factura. A la factura
--      que cobra lo que no llegó el sistema le dice a Tesorería cuánto pagar solo si no
--      hay duda; si la hay, le pide revisarla (`facturas_frente_a_sus_compras`).
--   5. El proveedor que no trajo todo no cumplió: su OC cerrada no cuenta como
--      llegada a tiempo (sección 7).
--   6. En el costeo y en la lista de Diseño contra lo comprado, lo que no llegó no cuenta como
--      comprado por el código (sección 3a): las dos leen la misma cuenta desde la 20270111300000.
--   7. Los avisos que piden algo se cierran con el trabajo hecho (sección 3c), y la nota
--      de crédito anulada lo vuelve a pedir.
--
-- Solo se dice de una compra de la que ya llegó algo, o que Almacén validó en
-- cero: la que nunca llegó la anula Gerencia, que es su salida de siempre. La que
-- Almacén validó en cero no la puede anular (la validación es evidencia y apunta a
-- su línea): cerrada entera y sin nada pagado ni facturado, sale de las listas que
-- le pedían la factura, la boleta o el pago (sección 7).
--
-- No borra ni corrige datos. Idempotente.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
do $$
declare
  conocidas constant jsonb := '{
    "cuenta_de_la_linea_de_compra(uuid)": ["6784531be9044a4e7ba0fcf17c84cfed", "42ed2eee0756bdd738e3adb78a505114"],
    "llegado_de_la_linea_de_compra(uuid,numeric)": ["ccb3980fa5cb7be264dc014a0c8aa111", "0d187fc8912f5cbd6b6c68c494ef42e6"],
    "reabrir_rq_por_lo_devuelto(uuid,numeric,numeric,text)": ["a73371b127590ae9976bf4094542c9d2", "4aa97e775189c83e385642f0532161bf"],
    "recomprar_lo_devuelto(uuid,uuid)": ["a8b81252736e4c38621e624ab519839a", "ffc86a4d74fc1a81cd166da35b6022e8"],
    "oc_ya_esta_pagada(uuid)": ["9f1aa8e497a0fa23ec3232fad95bfa31", "384b935eadcc625ca801ea499ca6b723"],
    "adquisiciones_control(uuid[])": ["83cc17a49ca365cc6493528d3cbbd66d", "75db4992ce28a6d23a4e4241d624087c"],
    "facturado_de_compras(uuid[])": ["a1d1a827bf6197c3f118f076e55e7a8d", "33e158daf8e7088147add0c0f4cb7f0b"],
    "pago_directo_de_la_compra(uuid)": ["12d434762188e2a45b19765e235c2fae", "5ef1487bd49d6e48c2aa0facb53242de"],
    "compras_devueltas_sin_reponer()": ["4b4fe8106e71523012dd7f9a50ac2020", "4e1489719d0f991d2991ac0be6a07553"],
    "insumos_que_quedan_tras_devolver()": ["14fbf0be49d190f1db6549ef56fd7f68", "f0a5b00c82e9e7f121384d01f49c8027"]
  }';
  firma text;
  huella text;
begin
  if to_regprocedure('public.cerrar_avisos_cumplidos(text,uuid)') is null or to_regprocedure('public.resumen_para_aviso(text,integer)') is null then
    raise exception 'Primero la 20270115500000 (el aviso se cierra con el trabajo): los avisos de aquí se cierran con ella.';
  end if;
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

-- 1. Lo que ya no llega queda en la línea de la OC ----------------------------------------------------
alter table public.orden_compra_material_detalles
  add column if not exists no_llega numeric(14, 4) not null default 0;
alter table public.orden_compra_material_detalles
  add column if not exists no_llega_en timestamptz;
-- Sin índice: es quién lo dijo, no se busca ni se junta por esta columna, y no se
-- borra a un usuario.
alter table public.orden_compra_material_detalles
  add column if not exists no_llega_por uuid references public.usuarios (id) on delete restrict;
alter table public.orden_compra_material_detalles
  add column if not exists no_llega_motivo text;
comment on column public.orden_compra_material_detalles.no_llega is
  'Lo que Logística dijo que el proveedor ya no trae de esta línea (dejar_de_esperar_lo_que_falta). No cambia lo pedido ni el total de la OC: solo deja de esperarse.';
comment on column public.orden_compra_material_detalles.no_llega_motivo is
  'Por qué ya no llega, como lo escribió Logística. Le llega a quien pidió el material.';

alter table public.orden_compra_material_detalles drop constraint if exists ck_oc_linea_no_llega;
alter table public.orden_compra_material_detalles
  add constraint ck_oc_linea_no_llega check (
    no_llega >= 0 and no_llega <= cantidad::numeric
    and (no_llega > 0) = (no_llega_en is not null)
    and (no_llega > 0) = (no_llega_motivo is not null)
    and (no_llega_motivo is null or char_length(btrim(no_llega_motivo)) between 10 and 500));

-- La línea que se cerró no vuelve a esperar: con otra cantidad volvería a faltarle
-- algo que Logística ya dijo que no viene. La que no recibió nada no tiene kardex
-- que la proteja, y «Corregir» la dejaba pasar. El precio sí cambia: pasar la OC
-- entre factura y boleta lo mueve en todas sus líneas (20261203520000).
create or replace function public.fn_oc_linea_cerrada()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if old.no_llega > 0
     and (new.cantidad, new.no_llega, new.no_llega_en, new.no_llega_por, new.no_llega_motivo)
         is distinct from
         (old.cantidad, old.no_llega, old.no_llega_en, old.no_llega_por, old.no_llega_motivo) then
    raise exception 'Logística ya dijo que lo que falta de este material no va a llegar: su cantidad en la OC no se corrige.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;
revoke all on function public.fn_oc_linea_cerrada() from public, anon, authenticated;
create or replace trigger trg_oc_linea_cerrada before update on public.orden_compra_material_detalles
  for each row when (old.no_llega > 0) execute function public.fn_oc_linea_cerrada();

-- 2. La cuenta de la línea: lo que ya no llega se cierra como lo devuelto sin reponer ----------------
create or replace function public.cuenta_de_la_linea_de_compra(p_detalle uuid)
 returns table(neto numeric, sin_reponer numeric, por_reponer numeric)
 language sql
 stable
 set search_path to 'public'
as $function$
  select coalesce(sum(case when m.tipo = 'INGRESO' then m.cantidad::numeric else -m.cantidad::numeric end), 0),
         -- Lo que ya no se espera: lo devuelto que el proveedor no repone y lo que
         -- Logística dijo que no va a llegar (20270122100500).
         coalesce(sum(m.cantidad::numeric - r.repuesto) filter (where m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone), 0)
           + coalesce((select d.no_llega from public.orden_compra_material_detalles d where d.id = p_detalle), 0),
         coalesce(sum(m.cantidad::numeric - r.repuesto) filter (where m.tipo = 'DEVOLUCION_PROVEEDOR' and m.se_repone), 0)
    from public.movimientos_materiales m
    cross join lateral (
      select coalesce(sum(x.cantidad::numeric), 0) as repuesto
        from public.movimientos_materiales x
       where m.tipo = 'DEVOLUCION_PROVEEDOR' and x.repone_devolucion = m.id) r
   where m.orden_compra_detalle_id = p_detalle
     and m.tipo in ('INGRESO', 'DEVOLUCION_PROVEEDOR')
$function$;

-- 2b. Lo que se paga de la compra: su total sin lo que ya no llega -------------------------------------
-- El total de la OC sigue siendo lo que se compró. Pero contra él se decidía si ya
-- está pagada o facturada, y la OC pagada por lo que sí llegó pedía el resto para
-- siempre. La cuenta es la de `montos_de_compras`, con lo que no llega de cada
-- línea: si una cambia, cambia la otra (el check 653 las compara).
create or replace function public.lo_que_se_paga_de_la_compra(p_compra uuid)
returns numeric
language sql
stable
set search_path to 'public'
as $function$
  select greatest(m.total - round(v.base_sin + case when c.con_factura then round(v.base_sin * 0.18, 2) + v.total_con else 0 end, 2), 0)
    from public.ordenes_compra_materiales c
    cross join lateral public.montos_de_compras(array[c.id]) m
    cross join lateral (
      select coalesce(sum(round(d.no_llega * coalesce(d.precio_unitario, 0), 2))
                        filter (where not (c.con_factura and d.precio_con_igv is not null)), 0) as base_sin,
             coalesce(sum(round(d.no_llega * d.precio_con_igv, 2))
                        filter (where c.con_factura and d.precio_con_igv is not null), 0) as total_con
        from public.orden_compra_material_detalles d
       where d.orden_compra_id = c.id and d.no_llega > 0) v
   where c.id = p_compra;
$function$;
comment on function public.lo_que_se_paga_de_la_compra(uuid) is
  'El total de la OC sin lo que Logística dijo que ya no llega: contra esto se mira si ya está pagada o facturada.';
revoke all on function public.lo_que_se_paga_de_la_compra(uuid) from public, anon;
-- Como `montos_de_compras`: la vista de las compras a crédito la llama con la sesión
-- de quien la lee, y solo cuenta las OC que esa sesión puede ver.
grant execute on function public.lo_que_se_paga_de_la_compra(uuid) to authenticated;

-- Lo que Almacén devolvió al proveedor y no se repone, a su precio en la OC. Va con
-- boleta: con factura, eso lo baja la nota de crédito de la devolución.
create or replace function public.vale_lo_devuelto_sin_reponer(p_compra uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(sum(round(greatest(m.cantidad::numeric - coalesce((select sum(r.cantidad::numeric) from public.movimientos_materiales r
                                                                      where r.repone_devolucion = m.id), 0), 0) * m.precio_unitario, 2)), 0)
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    join public.movimientos_materiales m on m.orden_compra_detalle_id = d.id
   where d.orden_compra_id = p_compra and m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone
     and coalesce(m.moneda, c.moneda)::text = c.moneda::text;
$function$;
revoke all on function public.vale_lo_devuelto_sin_reponer(uuid) from public, anon, authenticated;

-- Lo que se le debe al proveedor por una OC: lo que sí llegó y, si va con boleta, sin lo que
-- Almacén le devolvió y no repone. Solo en la que Logística cerró: en las demás, lo devuelto se
-- resuelve como siempre («Págala sin lo devuelto», 20261126975000). De aquí leen la pantalla,
-- el pago, la devolución y el aviso: con dos cuentas, el aviso decía un monto y la fila otro.
create or replace function public.lo_que_se_debe_de_la_compra(p_compra uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select greatest(public.lo_que_se_paga_de_la_compra(c.id)
                  - case when not c.con_factura
                              and exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.no_llega > 0)
                         then public.vale_lo_devuelto_sin_reponer(c.id) else 0 end, 0)
    from public.ordenes_compra_materiales c where c.id = p_compra;
$function$;
revoke all on function public.lo_que_se_debe_de_la_compra(uuid) from public, anon, authenticated;

-- Lo pagado por la boleta de más por lo que no llegó: el proveedor lo devuelve. Lo
-- devuelto a él sin reposición tampoco se le debe, y su reembolso no salda lo que no
-- llegó: por eso se resta de lo que se paga. Lo que ya se descontó en otra factura del proveedor
-- (`tomar_pago_de_la_boleta`) es dinero que devolvió. Con factura, registrada o en camino, no se
-- cuenta aquí: ella toma el pago, y lo que sobre lo dice `pago_directo_de_la_compra`.
-- Desde S/ 1, como allá.
create or replace function public.pagado_por_lo_que_no_llego(p_compra uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce((
    select case when y.sobra >= 1 then y.sobra end
      from public.ordenes_compra_materiales c
      cross join lateral (
        select coalesce((select sum(g.monto) from public.pagos_orden_compra g where g.orden_compra_id = c.id and g.anulado_en is null), 0)
             - coalesce((select sum(v.monto) from public.devoluciones_orden_compra v where v.orden_compra_id = c.id and v.anulado_en is null), 0)
             - coalesce((select sum(coalesce(t.monto_de_la_boleta, t.monto)) from public.pagos_orden_compra g
                           join public.pagos_adquisicion t on t.pago_orden_compra_id = g.id and t.anulado_en is null
                          where g.orden_compra_id = c.id), 0) as neto,
               public.lo_que_se_paga_de_la_compra(c.id) as se_paga) x
      cross join lateral (
        select least(x.neto - public.lo_que_se_debe_de_la_compra(c.id),
                     public.total_orden_compra(c.id) - x.se_paga) as sobra) y
     where c.id = p_compra and not c.con_factura
       and exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.no_llega > 0)
       and not exists (select 1 from public.facturas_de_la_compra(c.id))
       and not exists (select 1 from public.comprobante_en_camino(c.id) e where e.origen is not null)), 0)::numeric(14, 2);
$function$;
comment on function public.pagado_por_lo_que_no_llego(uuid) is
  'Lo que Tesorería pagó por la boleta de una OC de más, porque Logística dijo que una parte ya no llega y todavía no lo devuelven.';
revoke all on function public.pagado_por_lo_que_no_llego(uuid) from public, anon, authenticated;

-- 2c. La factura frente a lo que sí llegó ------------------------------------------------------------
-- La factura puede llevar varias OC, y la OC ir en varias facturas y boletas: qué cobra cada
-- una no siempre se sabe. El sistema dice un monto solo cuando no hay duda; si la hay, dice lo
-- que sí llegó y pide revisar la factura antes de pagarla. El pago nunca se cierra.

-- La nota de crédito dice si es por lo que se compró y no llegó. Sigue siendo material de menos,
-- como la de lo devuelto (el costeo no la toma como descuento), pero deducir cuál es cuál por
-- sus montos fallaba: se le quitaba a la factura lo que era de otra cosa. Las registradas
-- antes no lo dicen, y con ellas la factura se manda a revisar.
alter table public.notas_credito_compra
  add column if not exists por_lo_que_no_llego boolean not null default false;
comment on column public.notas_credito_compra.por_lo_que_no_llego is
  'La nota es por lo que se compró y no llegó, como lo dijo Contabilidad al registrarla. Va con tipo DEVOLUCION y sin devolución: es material de menos, no un descuento.';
alter table public.notas_credito_compra drop constraint if exists ck_nota_credito_no_llego;
alter table public.notas_credito_compra
  add constraint ck_nota_credito_no_llego check (not por_lo_que_no_llego or (tipo = 'DEVOLUCION' and devolucion_id is null));

-- Las notas por lo que no llegó de esas facturas (las que da `compras_facturadas`), en la parte
-- que le toca a la OC, si Logística la cerró. La factura que sus notas anulan entera ya no cobra
-- nada, digan lo que digan. Con `p_dudosas` cuenta también las que no dicen de qué son: sirve
-- para no rechazar una boleta por una nota vieja, nunca para decir un monto.
create or replace function public.notas_por_lo_que_no_llego(p_compra uuid, p_facturas jsonb, p_dudosas boolean)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select case when exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = p_compra and d.no_llega > 0)
              then coalesce((select sum(round(x.monto * coalesce((f ->> 'parte')::numeric / nullif((f ->> 'total')::numeric, 0), 0), 2))
                               from jsonb_array_elements(coalesce(p_facturas, '[]'::jsonb)) f
                               join public.notas_credito_compra x on x.adquisicion_id = (f ->> 'id')::uuid
                              where not (f ->> 'boleta')::boolean and x.anulado_en is null
                                and (x.por_lo_que_no_llego or (p_dudosas and x.devolucion_id is null)
                                     or (select sum(y.monto) from public.notas_credito_compra y
                                          where y.adquisicion_id = x.adquisicion_id and y.anulado_en is null) >= (f ->> 'total')::numeric)), 0)
              else 0 end;
$function$;
revoke all on function public.notas_por_lo_que_no_llego(uuid, jsonb, boolean) from public, anon, authenticated;

-- Lo facturado de la OC es justo lo que sí llegó, y el resto no viene: no espera otra factura
-- aunque las suyas sean parciales. La OC con boleta va sin IGV y su factura lo trae: vale con
-- él o sin él. Si cobran más que eso no se sabe qué falta, y se sigue esperando.
create or replace function public.lo_facturado_es_lo_que_llego(p_compra uuid, p_facturado numeric)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce((
    select abs(p_facturado - x.se_paga) <= 1 or (not c.con_factura and abs(p_facturado - round(x.se_paga * 1.18, 2)) <= 1)
      from public.ordenes_compra_materiales c
      cross join lateral (select public.lo_que_se_paga_de_la_compra(c.id) as se_paga) x
     where c.id = p_compra
       and exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.no_llega > 0)), false);
$function$;
revoke all on function public.lo_facturado_es_lo_que_llego(uuid, numeric) from public, anon, authenticated;

-- La OC ya no espera otra factura: una la completa, o las parciales ya son lo que sí llegó.
-- `compra_facturada_entera` sigue siendo contra el total: de ella dependen los pagos a cuenta
-- de la regla 24, y lo pagado a cuenta de más tiene que seguir a la vista.
create or replace function public.compra_no_espera_factura(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select public.compra_facturada_entera(p_compra)
      or coalesce((select f.completa from public.compras_facturadas(array[p_compra], null) f where f.orden_compra_id = p_compra), false);
$function$;
revoke all on function public.compra_no_espera_factura(uuid) from public, anon, authenticated;

-- Lo facturado de la OC de la que no llegó todo, frente a lo que sí llegó, con sus facturas y sus
-- boletas de una parte y sin sus notas por lo que no llegó:
--   · `facturado`, como lo reparte `compras_facturadas`. `se_sabe` es falso si alguna de sus
--     facturas lleva otra OC: ella no dice cuánto es de cada una, y el reparto es una cuenta.
--   · `pasa`, lo más que pueden cobrar por encima de lo que llegó: de la factura de varias OC se
--     cuenta lo más que podría ser de esta.
-- La OC con boleta va sin IGV y su factura puede traerlo: lo que llegó con su IGV no pasa.
create or replace function public.lo_facturado_frente_a_lo_que_llego(p_compra uuid)
returns table(se_paga numeric, facturado numeric, notas numeric, se_sabe boolean, pasa numeric)
language sql
stable
security definer
rows 1
set search_path to 'public'
as $function$
  select x.se_paga, x.facturado, x.notas, x.se_sabe,
         case when x.mas <= x.se_paga or (not c.con_factura and abs(x.mas - round(x.se_paga * 1.18, 2)) <= 1) then 0 else x.mas - x.se_paga end
    from public.ordenes_compra_materiales c
    cross join lateral (
      select public.lo_que_se_paga_de_la_compra(c.id) as se_paga, coalesce(k.facturado, 0) - n.notas as facturado, n.notas,
             coalesce(v.se_sabe, true) as se_sabe, coalesce(v.mas, 0) - n.notas as mas
        from (select 1) uno
        left join lateral public.compras_facturadas(array[c.id], null) k on true
        cross join lateral (select public.notas_por_lo_que_no_llego(c.id, k.facturas, false) as notas) n
        left join lateral (
          select bool_and(not y.varias) as se_sabe,
                 sum(case when y.varias then least((f ->> 'total')::numeric, k.total) else (f ->> 'parte')::numeric end) as mas
            from jsonb_array_elements(k.facturas) f
            cross join lateral (select not (f ->> 'boleta')::boolean
                                       and exists (select 1 from public.adquisiciones_ordenes_compra z
                                                    where z.adquisicion_id = (f ->> 'id')::uuid and z.orden_compra_id <> c.id and z.quitada_en is null) as varias) y) v on true) x
   where c.id = p_compra;
$function$;
revoke all on function public.lo_facturado_frente_a_lo_que_llego(uuid) from public, anon, authenticated;

-- El control de las facturas, sin pedir permiso: lo leen la pantalla (`adquisiciones_control`) y
-- el aviso a Tesorería. La factura sin nada cerrado por Logística se mira como siempre. La que
-- lleva una OC de la que no llegó todo:
--   · CALZA si, sin sus notas por lo que no llegó, cobra lo que sí llegó.
--   · COBRA_NO_LLEGO si cobra el total de sus OC, no van en otra factura ni boleta, no tiene otra
--     nota de crédito y no se devolvió nada de ellas: `diferencia` es lo que cobra de lo que no
--     llegó, y el resto de su saldo es lo que se paga.
--   · REVISA_NO_LLEGO si lo facturado de alguna pasa, o puede pasar, de lo que sí llegó y no se
--     sabe por qué (otra factura, otra OC, otro precio, el flete, otra nota de crédito, algo
--     devuelto): se dice el hecho y no un monto.
-- `falta_facturar` y `facturado_pasa`, en cada OC, son contra lo que sí llegó, como en «Sin factura».
create or replace function public.facturas_frente_a_sus_compras(p_ids uuid[])
returns table(adquisicion_id uuid, ordenes jsonb, total_oc numeric, diferencia numeric, control text)
language sql
stable
security definer
set search_path to 'public'
as $function$
    with oc as (
      select l.adquisicion_id as adq, l.parcial, c.id, c.numero, c.referencia, c.moneda, c.con_factura, c.aprobacion,
             t.total, t.cerrada, coalesce(z.se_paga, t.total) as se_paga, coalesce(z.pasa, 0) as pasa,
             case when t.cerrada then greatest(z.se_paga - z.facturado, 0) end as falta_facturar, coalesce(z.pasa > 1 and z.facturado > z.se_paga + 1, false) as facturado_pasa,
             exists (select 1 from public.orden_compra_material_detalles d
                      where d.orden_compra_id = c.id and d.precio_unitario is null) as sin_precio,
             o.numero as numero_ot,
             f.facturas as otras,
             coalesce(f.facturado, 0) - case when t.cerrada then public.notas_por_lo_que_no_llego(c.id, f.facturas, false) else 0 end as facturado_otras,
             exists (select 1 from public.movimientos_materiales m
                       join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                      where d.orden_compra_id = c.id and m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone) as con_devuelto,
             exists (select 1 from public.notas_credito_compra x
                      where x.adquisicion_id = l.adquisicion_id and x.anulado_en is null and not x.por_lo_que_no_llego) as con_otra_nota,
             exists (select 1 from public.notas_credito_compra x
                      where x.adquisicion_id = l.adquisicion_id and x.anulado_en is null and x.por_lo_que_no_llego) as con_su_nota
        from public.adquisiciones_ordenes_compra l
        join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
        cross join lateral (select public.total_orden_compra(c.id) as total,
                                   exists (select 1 from public.orden_compra_material_detalles d
                                            where d.orden_compra_id = c.id and d.no_llega > 0) as cerrada) t
        left join lateral public.lo_facturado_frente_a_lo_que_llego(case when t.cerrada then c.id end) z on true
        left join public.requerimientos_materiales r on r.id = c.requerimiento_id
        left join public.ordenes_trabajo o on o.id = r.orden_id
        left join lateral public.compras_facturadas(array[c.id], l.adquisicion_id) f on true
       where l.adquisicion_id = any (p_ids) and l.quitada_en is null
    ), cuenta as (
      select a.id, a.total as total_factura,
             coalesce(jsonb_agg(jsonb_build_object('id', oc.id, 'numero', oc.numero, 'referencia', oc.referencia,
                                                   'moneda', oc.moneda, 'total', oc.total, 'sin_precio', oc.sin_precio,
                                                   'con_factura', oc.con_factura, 'numero_ot', oc.numero_ot,
                                                   'parcial', oc.parcial, 'facturado_otras', oc.facturado_otras,
                                                   'otras_facturas', coalesce(oc.otras, '[]'::jsonb),
                                                   'aprobacion', oc.aprobacion,
                                                   'no_llego_todo', oc.cerrada, 'se_paga', oc.se_paga, 'cobra_de_mas', oc.pasa > 1,
                                                   'falta_facturar', oc.falta_facturar, 'facturado_pasa', oc.facturado_pasa,
                                                   'con_devuelto', oc.con_devuelto, 'con_otra_nota', oc.con_otra_nota, 'con_su_nota', oc.con_su_nota)
                                order by oc.numero) filter (where oc.id is not null), '[]'::jsonb) as ordenes,
             count(oc.id) as n,
             bool_or(oc.moneda <> a.moneda) as otra_moneda,
             bool_or(oc.sin_precio) as sin_precio,
             bool_or(oc.parcial) as parcial,
             bool_or(oc.cerrada) as cerrada,
             -- Sus OC no van en ninguna otra factura ni boleta: todo lo facturado de ellas es esta. Con
             -- varias, además, ninguna en parte: de esa no se sabe cuánto lleva.
             bool_and(oc.con_factura and jsonb_array_length(coalesce(oc.otras, '[]'::jsonb)) = 0)
               and (count(oc.id) = 1 or not bool_or(oc.parcial)) as sola,
             bool_or(oc.con_devuelto) as con_devuelto,
             sum(oc.total) as compradas,
             sum(oc.se_paga) as llego,
             max(oc.pasa) as pasa,
             sum(greatest(oc.se_paga - oc.facturado_otras, 0)) as pendiente,
             case when bool_or(oc.cerrada)
                  then coalesce((select case when sum(x.monto) >= a.total then a.total else sum(x.monto) filter (where x.por_lo_que_no_llego) end
                                   from public.notas_credito_compra x
                                  where x.adquisicion_id = a.id and x.anulado_en is null), 0)
                  else 0 end as notas,
             bool_or(oc.con_otra_nota) as con_otra_nota
        from public.adquisiciones a
        left join oc on oc.adq = a.id
       where a.id = any (p_ids)
       group by a.id
    )
    select k.id, k.ordenes,
           case when k.n = 0 or k.sin_precio or k.otra_moneda then null else k.pendiente::numeric(14, 2) end,
           case when k.n = 0 or k.sin_precio or k.otra_moneda then null else (k.total_factura - k.notas - k.pendiente)::numeric(14, 2) end,
           case when k.n = 0 then 'SIN_OC'
                when k.otra_moneda then 'OTRA_MONEDA'
                when k.sin_precio then 'SIN_PRECIO'
                when k.cerrada and k.sola and abs(k.total_factura - k.notas - k.llego) <= 1 then 'CALZA'
                when k.cerrada and k.sola and abs(k.total_factura - k.compradas) <= 1 and k.total_factura - k.notas - k.llego > 1
                     and not k.con_otra_nota and not k.con_devuelto then 'COBRA_NO_LLEGO'
                when k.cerrada and k.pasa > 1 then 'REVISA_NO_LLEGO'
                when k.parcial and k.total_factura - k.notas <= k.pendiente + 1 and k.total_factura - k.notas < k.pendiente - 1 then 'PARCIAL'
                when abs(k.total_factura - k.notas - k.pendiente) <= 1 then 'CALZA'
                else 'NO_CALZA' end
      from cuenta k;
$function$;
comment on function public.facturas_frente_a_sus_compras(uuid[]) is
  'El control de cada factura frente a sus OC y a lo que sí llegó de ellas. Sin pedir permiso: por la API se lee con adquisiciones_control.';
revoke all on function public.facturas_frente_a_sus_compras(uuid[]) from public, anon, authenticated;

create or replace function public.adquisiciones_control(p_ids uuid[])
returns table(adquisicion_id uuid, ordenes jsonb, total_oc numeric, diferencia numeric, control text)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not (public.es_admin() or public.tiene_permiso('adquisiciones.ver')) then
    raise exception 'No tienes permiso para ver Adquisiciones.' using errcode = 'insufficient_privilege';
  end if;
  -- La cuenta vive en `facturas_frente_a_sus_compras` (20270122100500).
  return query select f.adquisicion_id, f.ordenes, f.total_oc, f.diferencia, f.control from public.facturas_frente_a_sus_compras(p_ids) f;
end;
$function$;
revoke all on function public.adquisiciones_control(uuid[]) from public, anon;
grant execute on function public.adquisiciones_control(uuid[]) to authenticated;

-- Las facturas con saldo que solo cobran lo que no llegó: hoy no se paga nada de ellas, esperan la
-- nota de crédito que consigue Contabilidad. Los pendientes de Tesorería no las cuentan como por
-- pagar ni vencidas; la pantalla lo saca de `adquisiciones_control`. Mira solo las que llevan una
-- OC con algo cerrado: es una lista corta.
create or replace function public.facturas_que_solo_cobran_lo_que_no_llego()
returns table(adquisicion_id uuid)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not (public.es_admin() or public.tiene_permiso('tesoreria.registrar_pagos')) then
    raise exception 'No tienes permiso para ver las cuentas por pagar.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select f.adquisicion_id
      from public.facturas_frente_a_sus_compras(array(
             select distinct l.adquisicion_id
               from public.orden_compra_material_detalles d
               join public.adquisiciones_ordenes_compra l on l.orden_compra_id = d.orden_compra_id and l.quitada_en is null
               join public.adquisiciones a on a.id = l.adquisicion_id and a.estado = 'REGISTRADA'
              where d.no_llega > 0)) f
      join public.adquisiciones a on a.id = f.adquisicion_id
     where f.control = 'COBRA_NO_LLEGO'
       and a.total - coalesce((select sum(p.monto) from public.pagos_adquisicion p where p.adquisicion_id = a.id and p.anulado_en is null), 0)
           between 0.01 and f.diferencia;
end;
$function$;
comment on function public.facturas_que_solo_cobran_lo_que_no_llego() is
  'Las facturas con saldo que solo cobran lo que Logística dijo que ya no llega: esperan su nota de crédito, no un pago. Con tesoreria.registrar_pagos.';
revoke all on function public.facturas_que_solo_cobran_lo_que_no_llego() from public, anon;
grant execute on function public.facturas_que_solo_cobran_lo_que_no_llego() to authenticated;

-- De lo pagado a cuenta de una OC con factura (regla 24), cuánto sobra: lo que ninguna factura tomó,
-- sin lo que todavía se le va a facturar de lo que llegó ni lo que sus facturas esperan. Y cuánto
-- descontó ya la factura de otra compra del mismo proveedor: eso no sobra, ya se usó. `por_factura` es
-- lo de su propia factura que se pagó aparte, sin tocar el adelanto. Lo que una nota de crédito le
-- quitó a esa factura por lo que no llegó no cuenta como facturado: eso no se pagó ni se va a pagar.
create or replace function public.lo_que_sobra_a_cuenta(p_compra uuid, out sobra numeric, out de_otras numeric, out por_factura numeric)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select greatest(round(a.libre - greatest(f.se_paga - f.facturado, 0) - a.debe, 2), 0),
         greatest(round(coalesce((select sum(p.monto) from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null), 0)
                        - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d where d.orden_compra_id = p_compra and d.anulado_en is null), 0)
                        - a.libre - a.tomado, 2), 0),
         greatest(round(least(f.facturado, f.se_paga) - a.debe - a.tomado, 2), 0)
    from public.lo_que_falta_a_cuenta(p_compra) a
    cross join lateral (select public.lo_que_se_paga_de_la_compra(p_compra) as se_paga,
                               a.facturado - coalesce((select k.notas from public.lo_facturado_frente_a_lo_que_llego(p_compra) k), 0) as facturado) f;
$function$;
revoke all on function public.lo_que_sobra_a_cuenta(uuid) from public, anon, authenticated;

-- Lo que no llega de cada OC, para las pantallas que ya muestran esa OC. La línea de la
-- compra la leen Compras y Almacén; Tesorería y Costos ven la OC pero no sus líneas, y la
-- tabla les contestaba vacío sin error. El alcance es, uno a uno, el de leer la OC
-- (la política `ver_ordenes_compra_materiales`): también la que el área compró directo,
-- que solo ven ella y quien lleva las compras de todas. El check 656 compara las dos.
create or replace function public.lo_que_no_llego_de_las_compras(p_compras uuid[])
returns table(linea uuid, orden_compra_id uuid, material text, unidad text, comprado numeric, cantidad numeric, motivo text,
              en timestamptz, por text, precio_unitario numeric, precio_con_igv numeric,
              devuelto numeric, facturado numeric, facturado_pasa boolean, sobra_a_cuenta numeric, tomado_por_otras numeric, pagado_por_su_factura numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
          or public.tiene_permiso('tesoreria.ver_documentos') or public.tiene_permiso('compras.directa_area')) then
    raise exception 'No tienes permiso para ver las compras.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with yo as (
    select public.tiene_permiso('tesoreria.ver_documentos') as documentos,
           public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir') as compras,
           public.ve_las_compras_de_las_areas() as todas,
           case when public.tiene_permiso('compras.directa_area') then public.area_que_compra() end as mi_area)
  select d.id, d.orden_compra_id, m.descripcion::text, um.codigo::text, d.cantidad::numeric, d.no_llega, d.no_llega_motivo, d.no_llega_en,
         nullif(btrim(split_part(btrim(u.nombres), ' ', 1) || ' ' || split_part(btrim(u.apellidos), ' ', 1)), ''),
         d.precio_unitario::numeric, d.precio_con_igv::numeric,
         case when yo.documentos then k.devuelto end, case when yo.documentos then k.facturado end, case when yo.documentos then k.pasa end,
         case when yo.documentos then s.sobra end, case when yo.documentos then s.de_otras end, case when yo.documentos then s.por_factura end
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    cross join yo
    -- De la OC entera, solo para quien ve sus documentos: lo que se le devolvió y va sin pagar (con
    -- boleta), y lo que suman sus facturas y boletas, vacío si no se sabe cuánto es de esta OC.
    left join lateral (
      select case when c.con_factura then 0 else public.vale_lo_devuelto_sin_reponer(c.id) end as devuelto,
             case when f.se_sabe then f.facturado end as facturado, f.pasa > 1 as pasa
        from public.lo_facturado_frente_a_lo_que_llego(c.id) f where yo.documentos) k on true
    -- Con factura y pagada a cuenta: lo que sobra de ese pago.
    left join lateral (
      select z.sobra, z.de_otras, z.por_factura from public.lo_que_sobra_a_cuenta(c.id) z
       where yo.documentos and c.con_factura
         and exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = c.id and p.anulado_en is null)) s on true
    left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
    left join public.ot_materiales om on om.id = rd.ot_material_id
    left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
    left join public.unidades_medida um on um.id = m.unidad_medida_id
    left join public.usuarios u on u.id = d.no_llega_por
   where d.orden_compra_id = any (p_compras) and d.no_llega > 0
     and (yo.documentos or c.area_id = yo.mi_area
          or (yo.compras and (c.requerimiento_id is null
                              or exists (select 1 from public.requerimientos_materiales r
                                          where r.id = c.requerimiento_id and public.puede_ver_area_material(r.area_destino)))))
     and (c.area_id is null or yo.todas or c.area_id = yo.mi_area)
   order by d.orden_compra_id, d.no_llega_en, m.descripcion, d.id;
end;
$function$;
comment on function public.lo_que_no_llego_de_las_compras(uuid[]) is
  'Lo que Logística dijo que ya no llega de esas OC, con su motivo, quién y cuándo, solo de las OC que esa persona ve (ver_ordenes_compra_materiales). Las seis últimas columnas son de la OC entera y van solo para quien ve los documentos de pago.';

-- Lo que está facturado de cada OC, para Adquisiciones, con sus notas por lo que no llegó aparte:
-- sin ellas, lo que falta facturar salía de menos. Se rehace porque suma una columna.
drop function if exists public.facturado_de_compras(uuid[]);
create or replace function public.facturado_de_compras(p_ids uuid[])
returns table(orden_compra_id uuid, total numeric, facturado numeric, completa boolean, facturas jsonb, notas numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not (public.es_admin() or public.tiene_permiso('adquisiciones.ver')) then
    raise exception 'No tienes permiso para ver Adquisiciones.' using errcode = 'insufficient_privilege';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  return query select f.orden_compra_id, f.total, f.facturado, f.completa, f.facturas,
                      public.notas_por_lo_que_no_llego(f.orden_compra_id, f.facturas, false)
                 from public.compras_facturadas(p_ids, null) f;
end;
$function$;
comment on function public.facturado_de_compras(uuid[]) is
  'Lo que está facturado de cada OC en sus facturas registradas y boletas de una parte, y las notas de crédito por lo que no llegó, que lo bajan.';
revoke all on function public.facturado_de_compras(uuid[]) from public, anon;
grant execute on function public.facturado_de_compras(uuid[]) to authenticated;
revoke all on function public.lo_que_no_llego_de_las_compras(uuid[]) from public, anon;
grant execute on function public.lo_que_no_llego_de_las_compras(uuid[]) to authenticated;

-- Lo pagado por la boleta frente a la factura que llegó después. En la OC de la que no llegó
-- todo cambian dos cosas: si lo facturado, aunque sea en parte, ya es lo que sí llegó, no viene
-- otra factura (`entera`) y lo que ninguna tomó se pagó de más; y si todavía falta facturar una
-- parte, de más es lo que pasa de eso, contado con IGV: la OC va con boleta y no se sabe si la
-- factura que falta lo trae. Así lo que se reclama nunca es más de lo que sobra.
create or replace function public.pago_directo_de_la_compra(p_compra uuid)
returns table(factura_id uuid, factura text, factura_saldo numeric, aplicado numeric, de_mas numeric, otra_moneda boolean,
              entera boolean, pagado numeric, devuelto numeric, a_mano numeric, a_otras numeric, sin_tomar numeric,
              otra_factura_id uuid, otra_factura text, otra_saldo numeric)
language sql
stable
security definer
rows 1
set search_path to 'public'
as $function$
  with f as (
    select a.id, a.numero_documento, a.moneda, a.fecha_emision, a.creado_en, x.parcial,
           a.total - coalesce((select sum(p.monto) from public.pagos_adquisicion p
                                where p.adquisicion_id = a.id and p.anulado_en is null), 0) as saldo
      from public.facturas_de_la_compra(p_compra) x
      join public.adquisiciones a on a.id = x.adquisicion_id
  ),
  d as (select coalesce(sum(p.monto), 0) as pagado
          from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null),
  v as (select coalesce(sum(x.monto), 0) as devuelto
          from public.devoluciones_orden_compra x where x.orden_compra_id = p_compra and x.anulado_en is null),
  t as (select coalesce(sum(coalesce(x.monto_de_la_boleta, x.monto)) filter (where fx.id is not null), 0) as aplicado,
               coalesce(sum(coalesce(x.monto_de_la_boleta, x.monto)) filter (where fx.id is null), 0) as a_otras,
               coalesce(sum(x.monto_de_la_boleta), 0) as a_mano
          from public.pagos_orden_compra p
          join public.pagos_adquisicion x on x.pago_orden_compra_id = p.id and x.anulado_en is null
          left join f fx on fx.id = x.adquisicion_id
         where p.orden_compra_id = p_compra)
  select (select f.id from f order by f.fecha_emision, f.creado_en, f.id limit 1),
         (select f.numero_documento from f order by f.fecha_emision, f.creado_en, f.id limit 1),
         (select sum(greatest(f.saldo, 0)) from f where f.moneda = c.moneda)::numeric(14, 2),
         t.aplicado::numeric(14, 2),
         case when s.sin_tomar >= 1 and not s.otra_moneda and s.sin_tomar - e.por_facturar >= 1
              then s.sin_tomar - e.por_facturar else 0 end::numeric(14, 2),
         s.otra_moneda,
         e.entera,
         d.pagado::numeric(14, 2), v.devuelto::numeric(14, 2), t.a_mano::numeric(14, 2), t.a_otras::numeric(14, 2),
         s.sin_tomar::numeric(14, 2),
         (select f.id from f where f.moneda <> c.moneda and f.saldo > 0 order by f.fecha_emision, f.creado_en, f.id limit 1),
         (select f.numero_documento from f where f.moneda <> c.moneda and f.saldo > 0
           order by f.fecha_emision, f.creado_en, f.id limit 1),
         s.otra_saldo::numeric(14, 2)
    from public.ordenes_compra_materiales c cross join d cross join v cross join t
    cross join lateral (
      select greatest(d.pagado - v.devuelto - t.aplicado - t.a_otras, 0) as sin_tomar,
             coalesce((select sum(greatest(f.saldo, 0)) from f where f.moneda <> c.moneda), 0) as otra_saldo
    ) b
    cross join lateral (select b.sin_tomar, b.otra_saldo, b.sin_tomar >= 1 and b.otra_saldo > 0 as otra_moneda) s
    cross join lateral (
      select exists (select 1 from f) and exists (select 1 from public.orden_compra_material_detalles y
                                                    where y.orden_compra_id = c.id and y.no_llega > 0) as no_llego_todo
    ) n
    cross join lateral (
      select case when exists (select 1 from f where not f.parcial) then true
                  when n.no_llego_todo then public.compra_no_espera_factura(c.id)
                  else false end as entera
    ) y
    cross join lateral (
      -- Lo que todavía puede venir en otra factura: con parciales de una OC que espera todo, no se sabe.
      select y.entera,
             case when y.entera then 0
                  when n.no_llego_todo then greatest(round(public.lo_que_se_paga_de_la_compra(c.id) * 1.18, 2)
                                                     - coalesce((select k.facturado from public.compras_facturadas(array[c.id], null) k), 0), 0)
                  else s.sin_tomar end as por_facturar
    ) e
   where c.id = p_compra and not c.con_factura;
$function$;
revoke all on function public.pago_directo_de_la_compra(uuid) from public, anon, authenticated;

-- 3. Lo que le falta a cada requerimiento vuelve a «por comprar» --------------------------------------
-- El insumo que vuelve entero se queda en su línea: sin esto, el requerimiento decía
-- «Por comprar» a secas y el porqué quedaba solo en el aviso.
alter table public.requerimiento_lineas add column if not exists no_llego_con uuid;
comment on column public.requerimiento_lineas.no_llego_con is
  'La línea de la OC con la que este insumo no llegó, cuando volvió entero a «por comprar» (el que vuelve en parte lo dice con `recompra_de`). Sin llave foránea a propósito: con dos hacia la misma tabla, la API ya no sabría por cuál leer la compra del insumo.';
alter table public.requerimiento_lineas add column if not exists recomprado numeric not null default 0;
comment on column public.requerimiento_lineas.recomprado is
  'De lo que se regresó al almacén de este insumo y se fue al proveedor sin reposición, lo que ya volvió a «por comprar» en otro insumo. La cuenta de lo que regresó (`lo_que_regreso_y_se_fue`) ya no lo mira. Lo escribe `recomprar_lo_devuelto`.';
-- Al ya entregado solo se le avisa: nada vuelve a «por comprar» que lo recuerde. Cuánto se quedó sin
-- él queda guardado en su insumo al avisarle, y no se vuelve a deducir después con quién está
-- entregado ese día: al cerrarse otro requerimiento, lo que ya se le dijo a uno se daba por dicho al
-- otro. Lo leen el aviso siguiente, el Costeo y Diseño.
do $$
begin
  -- Lo de antes se anota una sola vez, más abajo, cuando nace la columna: al repetir la migración, lo que
  -- a alguien no se le dijo es porque no era suyo.
  perform set_config('metalwork.anotar_lo_devuelto_de_antes', case when exists (
    select 1 from pg_attribute where attrelid = 'public.requerimiento_lineas'::regclass and attname = 'devuelto_sin_reponer' and not attisdropped)
    then '' else 'si' end, false);
end $$;
alter table public.requerimiento_lineas add column if not exists devuelto_sin_reponer numeric not null default 0;
comment on column public.requerimiento_lineas.devuelto_sin_reponer is
  'De este insumo, ya entregado su requerimiento, lo que volvió al proveedor y no se repone. Se le avisó a quien lo pidió. Lo escribe `recomprar_lo_devuelto`.';
alter table public.requerimiento_lineas add column if not exists sin_llegar numeric not null default 0;
comment on column public.requerimiento_lineas.sin_llegar is
  'De este insumo, ya entregado su requerimiento, lo que Logística dijo que ya no va a llegar. Se le avisó a quien lo pidió. Lo escribe `recomprar_lo_devuelto`.';
-- La recompra por algo devuelto dice por cuál devolución; la de lo que nunca
-- llegó no tiene devolución que nombrar, solo el insumo del que sale.
alter table public.requerimiento_lineas drop constraint if exists ck_rq_linea_recompra;
alter table public.requerimiento_lineas
  add constraint ck_rq_linea_recompra check (recompra_por is null or recompra_de is not null);

-- 3a. A quién se le quita -------------------------------------------------------------------------------
-- Una OC con dos requerimientos: A ya recogió sus 2 y se cerró, B tiene sus 3 listos en
-- Almacén. El taller regresa los 2 de A, malos, y vuelven al proveedor, que no los repone. El
-- sistema se los quitaba a B: «Ya no está listo», 2 «por comprar», y Logística recompraba lo que
-- no faltaba. Con lo que ya no llega pasaba lo mismo. Tres cambios:
--   1. Lo que hay en el almacén de una línea de OC es primero de los requerimientos abiertos.
--      Lo que uno ya cerrado regresó o no recogió no lo espera nadie: va al final. Y entre los
--      abiertos, lo que uno regresó y se fue al proveedor es lo de él, no lo de otro que no lo
--      ha tocado: va después. Lo que regresó y sigue en el almacén es suyo como siempre.
--   2. A un requerimiento abierto se le quita solo lo que de verdad no tiene: ni lo que ya le
--      llegó, ni lo que Almacén puso de su stock al marcarlo listo.
--   3. Lo que uno cerrado dejó, si ya salió para otro, no está: se mira el almacén antes de
--      contar con ello.

-- De cada insumo de una línea de OC, lo que tuvo y ya no tiene porque lo regresó, y cuánto de eso se
-- fue al proveedor.
--   · Lo que regresó es lo más que llegó a tener menos lo que tiene hoy: lo que volvió a recoger no
--     cuenta. Lo primero que recoge es lo que Almacén puso de su stock, y por eso es lo último que
--     regresa. Cuenta desde esta compra: lo que regresó de una anterior ya se resolvió con ella. Y lo
--     que ya volvió a «por comprar» (`recomprado`) también está resuelto.
--   · Lo que vuelve al proveedor, y no ha repuesto, es primero lo que alguien ya había regresado del
--     material de la compra: lo que se devolvió antes de que lo regresara no podía ser suyo. Con
--     varios, primero de los ya entregados, que no lo esperan, y después del que pidió último.
-- Con el neto de antes del último movimiento (`p_neto`), cómo estaba entonces: así se ve a quién le
-- tocó lo que se acaba de ir o de reponer. Con una fecha (`p_hasta`), con lo entregado, lo regresado
-- y lo cerrado hasta ahí. Con una devolución (`p_sin_contar`), como si no se hubiera hecho.
create or replace function public.lo_que_regreso_y_se_fue(p_detalle uuid, p_neto numeric default null, p_hasta timestamptz default null,
                                                            p_sin_contar uuid default null)
returns table(linea_id uuid, regreso numeric, se_fue numeric)
-- En plpgsql, que guarda el plan: en sql se volvía a planear en cada línea de OC.
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  return query
  with x as (
    select l.id, r.estado <> 'ENTREGADO' or coalesce(r.entregado_en > p_hasta, false) as abierto, r.creado_en, r.numero, l.item, l.recomprado,
           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock, coalesce(l.atendida_en, '-infinity') as desde,
           (select d.material_id from public.orden_compra_material_detalles d where d.id = p_detalle) as material
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
     where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO'
  ), k as (
    -- Lo que hoy hay de más o de menos que en ese neto: lo último que se devolvió o que entró.
    select p_neto - coalesce(sum(case when m.tipo = 'INGRESO' then m.cantidad::numeric else -m.cantidad::numeric end), 0) as falta
      from public.movimientos_materiales m
     where p_neto is not null and m.orden_compra_detalle_id = p_detalle and m.tipo in ('INGRESO', 'DEVOLUCION_PROVEEDOR')
  ), i as (
    select m.repone_devolucion, m.cantidad::numeric as cantidad,
           coalesce(sum(m.cantidad::numeric) over (order by m.cargado_en desc, m.registrado_en desc, m.id
                                                   rows between unbounded preceding and 1 preceding), 0) as despues
      from public.movimientos_materiales m
     where m.orden_compra_detalle_id = p_detalle and m.tipo = 'INGRESO'
  ), d as (
    select z.id, z.cargado_en, z.registrado_en,
           greatest(z.fuera - greatest(greatest(coalesce(k.falta, 0), 0)
                                       - coalesce(sum(z.fuera) over (order by z.cargado_en desc, z.registrado_en desc, z.id rows between unbounded preceding and 1 preceding), 0), 0), 0) as fuera
      from (select m.id, m.cargado_en, m.registrado_en,
                   m.cantidad::numeric - coalesce((select sum(greatest(i.cantidad - greatest(-coalesce(k.falta, 0) - i.despues, 0), 0))
                                                     from i cross join k where i.repone_devolucion = m.id), 0) as fuera
              from public.movimientos_materiales m
             where m.orden_compra_detalle_id = p_detalle and m.tipo = 'DEVOLUCION_PROVEEDOR'
               and (p_hasta is null or m.registrado_en <= p_hasta) and m.id is distinct from p_sin_contar) z
     cross join k
  ), e as (
    -- Lo que salió para cada insumo, lo que volvió, y lo que se devolvió al proveedor, en el orden
    -- en que entró al sistema; lo que entró junto (la planilla de Almacén), por su fecha.
    select x.id as linea, m.cargado_en, m.registrado_en, 1 as paso, m.id, m.cantidad::numeric as mueve, 0::numeric as fuera, 0::numeric as del_material
      from x join public.movimientos_materiales m on m.requerimiento_linea_id = x.id and m.tipo = 'SALIDA'
     where p_hasta is null or m.registrado_en <= p_hasta
    union all
    select x.id, v.cargado_en, v.registrado_en, 2, v.id, -v.cantidad::numeric, 0, case when v.material_id = x.material then v.cantidad::numeric else 0 end
      from x join public.movimientos_materiales m on m.requerimiento_linea_id = x.id and m.tipo = 'SALIDA'
             join public.movimientos_materiales v on v.devolucion_de = m.id and v.tipo = 'INGRESO'
     where p_hasta is null or v.registrado_en <= p_hasta
    union all
    select x.id, d.cargado_en, d.registrado_en, 3, d.id, 0, d.fuera, 0 from x cross join d where d.fuera > 0
  ), t as (
    select e.linea, e.cargado_en, e.registrado_en, e.paso, e.id, e.del_material,
           greatest(sum(e.mueve) over (partition by e.linea order by e.cargado_en, e.registrado_en, e.paso, e.id rows unbounded preceding) - x.en_stock, 0) as tenia,
           coalesce(sum(e.fuera) over (partition by e.linea order by e.cargado_en desc, e.registrado_en desc, e.paso desc, e.id desc
                                       rows between unbounded preceding and 1 preceding), 0) as despues
      from e join x on x.id = e.linea
  ), h as (
    select t.linea, t.paso, t.id, t.despues, t.del_material,
           coalesce(max(t.tenia) filter (where t.cargado_en >= x.desde) over (partition by t.linea order by t.cargado_en, t.registrado_en, t.paso, t.id rows unbounded preceding), 0)
             - t.tenia as regresado,
           row_number() over (partition by t.linea order by t.cargado_en desc, t.registrado_en desc, t.paso desc, t.id desc) = 1 as hoy
      from t join x on x.id = t.linea
  ), s as (
    -- En cada momento no se pudo ir más de lo que tenía regresado hasta ahí y lo devuelto después.
    select x.id, x.abierto, x.creado_en, x.numero, x.item,
           greatest(coalesce(max(h.regresado) filter (where h.hoy), 0) - x.recomprado, 0) as regreso,
           greatest(coalesce(least(min(greatest(h.regresado, 0) + h.despues), sum(h.del_material)), 0) - x.recomprado, 0) as cabe
      from x left join h on h.linea = x.id
     group by x.id, x.abierto, x.creado_en, x.numero, x.item, x.recomprado
  ), j as (
    -- Y entre todos, tampoco: al devolver, no más de lo que todos tenían regresado.
    select greatest(least((select coalesce(sum(d.fuera), 0) from d), min(q.cabe)) - (select coalesce(sum(x.recomprado), 0) from x), 0) as fuera
      from (select sum(greatest(h.regresado, 0)) + min(h.despues) as cabe from h where h.paso = 3 group by h.id) q
  )
  select s.id, s.regreso,
         least(s.cabe, greatest(coalesce(j.fuera, 0)
                                - coalesce(sum(s.cabe) over (order by s.abierto, s.creado_en desc, s.numero desc, s.item desc
                                                             rows between unbounded preceding and 1 preceding), 0), 0))
    from s cross join j;
end;
$function$;
revoke all on function public.lo_que_regreso_y_se_fue(uuid, numeric, timestamptz, uuid) from public, anon, authenticated;

-- Lo que ya se le dijo a uno entregado que no tendrá, de dónde salió: lo devuelto, primero de lo que
-- regresó y se fue; lo que no llegó, de lo que no recogió.
create or replace function public.de_donde_se_quedo_sin(p_devuelto numeric, p_sin_llegar numeric, p_se_fue numeric, p_no_recogio numeric, p_sigue numeric,
                                                         out de_lo_que_se_fue numeric, out de_lo_que_no_recogio numeric, out de_lo_que_sigue numeric)
language plpgsql
immutable
set search_path to 'public'
as $function$
begin
  de_lo_que_se_fue := least(p_devuelto, p_se_fue);
  de_lo_que_no_recogio := greatest(least(p_devuelto - de_lo_que_se_fue + p_sin_llegar, p_no_recogio), 0);
  de_lo_que_sigue := greatest(least(p_devuelto - de_lo_que_se_fue + p_sin_llegar - de_lo_que_no_recogio, p_sigue), 0);
end;
$function$;
revoke all on function public.de_donde_se_quedo_sin(numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;

-- Cuánto de lo que se queda en la casa le toca a cada insumo de la línea de OC. Con `p_antes`, el
-- neto es el de antes del último movimiento, y lo regresado, como estaba entonces.
create or replace function public.reparto_de_la_linea_de_compra(p_detalle uuid, p_neto numeric, p_antes boolean, p_hasta timestamptz)
returns table(linea_id uuid, requerimiento_id uuid, falta numeric, entregado numeric, llegado numeric)
language plpgsql
stable
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  with l as (
    select l.id, l.requerimiento_id, r.estado = 'ENTREGADO' and coalesce(r.entregado_en <= p_hasta, true) as cerrado,
           r.estado = 'LISTO_EN_ALMACEN' as listo, r.creado_en, r.numero, l.item,
           greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta,
           least(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0),
                 greatest(coalesce(v.salio, 0) - coalesce(l.cantidad_en_stock, 0), 0))::numeric as entregado,
           coalesce(v.vuelto, 0) as vuelto, l.devuelto_sin_reponer, l.sin_llegar
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
      -- Lo que salió para el insumo sin lo que volvió, y si volvió algo.
      cross join lateral (
        select sum(greatest(m.cantidad::numeric - d.vuelto, 0)) as salio, sum(d.vuelto) as vuelto
          from public.movimientos_materiales m
          cross join lateral (select coalesce(sum(x.cantidad::numeric), 0) as vuelto from public.movimientos_materiales x
                               where x.devolucion_de = m.id and x.tipo = 'INGRESO' and (p_hasta is null or x.registrado_en <= p_hasta)) d
         where m.requerimiento_linea_id = l.id and m.tipo = 'SALIDA' and (p_hasta is null or m.registrado_en <= p_hasta)) v
     where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO'
  ), v as (
    -- Casi siempre nadie regresó nada, y entonces no se llama: esta cuenta se hace por cada línea
    -- de OC al pintar «Stock en almacén».
    select x.linea_id, x.regreso, x.se_fue
      from (select p_detalle as detalle from l where l.vuelto > 0 and l.falta > l.entregado limit 1) q
     cross join lateral public.lo_que_regreso_y_se_fue(q.detalle, case when p_antes then p_neto end, p_hasta) x
  ), partes as (
    -- Lo que a cada insumo le falta recoger, en cuatro: lo que regresó y sigue en el almacén (si su
    -- requerimiento está listo, lo espera), lo que nunca recogió, lo que regresó y se fue al
    -- proveedor, y lo que ya se le dijo que no tendrá. Los ya entregados, en el mismo orden, después
    -- de todos los que esperan.
    select l.id, l.creado_en, l.numero, l.item, x.turno + case when l.cerrado then 4 else 0 end as turno,
           case x.turno when 1 then case when l.listo or l.cerrado then y.regreso - y.se_fue - z.de_lo_que_sigue else 0 end
                        when 3 then y.se_fue - z.de_lo_que_se_fue
                        when 4 then z.de_lo_que_se_fue + z.de_lo_que_no_recogio + z.de_lo_que_sigue
                        else l.falta - l.entregado - y.se_fue - z.de_lo_que_no_recogio
                             - case when l.listo or l.cerrado then y.regreso - y.se_fue else 0 end end as cuanto
      from l
      left join v on v.linea_id = l.id
      cross join lateral (select least(l.falta - l.entregado, coalesce(v.regreso, 0)) as regreso,
                                 least(l.falta - l.entregado, coalesce(v.regreso, 0), coalesce(v.se_fue, 0)) as se_fue) y
      cross join lateral public.de_donde_se_quedo_sin(l.devuelto_sin_reponer, l.sin_llegar, y.se_fue, l.falta - l.entregado - y.regreso, y.regreso - y.se_fue) z
      cross join (values (1), (2), (3), (4)) x(turno)
  ), c as (
    select p.id, p.cuanto,
           coalesce(sum(p.cuanto) over (order by p.turno, p.creado_en, p.numero, p.item
                                        rows between unbounded preceding and 1 preceding), 0) as antes
      from partes p
  )
  select l.id, l.requerimiento_id, l.falta, l.entregado,
         l.entregado + (select sum(least(c.cuanto, greatest(greatest(coalesce(p_neto, 0) - (select sum(y.entregado) from l y), 0) - c.antes, 0)))
                          from c where c.id = l.id)
    from l;
end;
$function$;
revoke all on function public.reparto_de_la_linea_de_compra(uuid, numeric, boolean, timestamptz) from public, anon, authenticated;

create or replace function public.llegado_de_la_linea_de_compra(p_detalle uuid, p_neto numeric)
 returns table(linea_id uuid, requerimiento_id uuid, falta numeric, entregado numeric, llegado numeric)
 language plpgsql
 stable
 set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query select * from public.reparto_de_la_linea_de_compra(p_detalle, p_neto, false, null);
end;
$function$;

-- El costeo (20270102100000) no cuenta como comprado lo que volvió al proveedor y no se repone.
-- Lo que no llegó, tampoco: si no, las compras del código contaban la OC entera y otra vez la que
-- compra lo que faltó, y el IGV que no se recupera y los descuentos se repartían con lo que nadie
-- recibió. Es la misma suma que `sin_reponer` de `cuenta_de_la_linea_de_compra`.
create or replace function public.compras_devueltas_sin_reponer()
returns table (detalle_id uuid, cantidad numeric, hasta timestamptz)
language plpgsql
stable
rows 50
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  select x.detalle, sum(x.cuanto), max(x.cuando)
    from (select m.orden_compra_detalle_id as detalle, m.cantidad::numeric - r.repuesto as cuanto,
                 greatest(m.registrado_en, m.reposicion_cancelada_en) as cuando
            from public.movimientos_materiales m
            cross join lateral (
              select coalesce(sum(y.cantidad::numeric), 0) as repuesto
                from public.movimientos_materiales y
               where y.repone_devolucion = m.id) r
           where m.tipo = 'DEVOLUCION_PROVEEDOR' and not m.se_repone and m.orden_compra_detalle_id is not null
          union all
          select d.id, d.no_llega, d.no_llega_en from public.orden_compra_material_detalles d where d.no_llega > 0) x
   group by x.detalle
  having sum(x.cuanto) > 0;
end;
$function$;
comment on function public.compras_devueltas_sin_reponer() is
  'Cuánto de cada línea de OC no se queda en la casa: lo que volvió al proveedor y no se repone, y lo que Logística dijo que ya no llega. Sin pedir permiso: la llaman las líneas del costeo, que solo leen funciones con el suyo. Migraciones 20270102100000 y 20270122100500.';
revoke all on function public.compras_devueltas_sin_reponer() from public, anon, authenticated;

-- Y lo que quedó se reparte como la compra: al que regresó lo suyo y se fue al proveedor se le
-- quita a él, y no al otro código. Con lo entregado y lo cerrado al momento de la última devolución,
-- como ya era: lo que el taller entregue o regrese después no es una compra y no mueve las cuentas.
create or replace function public.insumos_que_quedan_tras_devolver()
returns table (linea_id uuid, quedo numeric)
language plpgsql
stable
rows 50
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  select x.linea_id, x.llegado
    from public.compras_devueltas_sin_reponer() v
    join public.orden_compra_material_detalles d on d.id = v.detalle_id
    cross join lateral public.reparto_de_la_linea_de_compra(d.id, d.cantidad::numeric - v.cantidad, false, v.hasta) x;
end;
$function$;
comment on function public.insumos_que_quedan_tras_devolver() is
  'En las líneas de OC de las que algo volvió al proveedor sin reposición o ya no llega, cuánto le queda a cada insumo de los RQ cuando llegue lo que falta (`reparto_de_la_linea_de_compra`, al momento de la última devolución o del cierre). Las demás líneas no salen: valen por lo que pidieron. Sin pedir permiso: la llaman las líneas del costeo. Migraciones 20270102100000 y 20270122100500.';
revoke all on function public.insumos_que_quedan_tras_devolver() from public, anon, authenticated;

-- Cuánto hay separado de un material que en el almacén no está: es la cuenta de lo libre de
-- `stock_libre_en_almacen`, cuando da menos de cero.
create or replace function public.lo_que_falta_en_el_almacen(p_material uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select greatest(
    coalesce((select sum(c.cantidad)
                from (select greatest(coalesce(max(u.del_kardex), 0), coalesce(sum(u.del_rq), 0)) as cantidad
                        from (select k.codigo, k.saldo as del_kardex, null::numeric as del_rq
                                from public.accesorios_de_cada_unidad(array[p_material]) k where k.saldo > 0
                              union all
                              select s.codigo, null, s.cantidad from public.separado_de_cada_linea(array[p_material]) s where s.cantidad > 0) u
                       group by u.codigo) c), 0)
      + coalesce((select e.reservado from public.v_existencias_materiales e where e.material_id = p_material), 0)
      - public.saldo_material_interno(p_material), 0);
$function$;
revoke all on function public.lo_que_falta_en_el_almacen(uuid) from public, anon, authenticated;

-- Lo que a cada insumo de un requerimiento abierto ya no le va a llegar de esa línea de OC, con lo
-- que hay en el almacén y lo que todavía viene: cuánto pierde; cuánto no está y sí viene; y cuánto
-- no pierde porque Almacén lo puso de su stock al marcarlo listo. Un insumo puede salir en varias
-- filas: se suman.
create or replace function public.lo_que_ya_no_le_llega(p_detalle uuid)
returns table(linea_id uuid, pierde numeric, espera numeric, lo_puso_almacen numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_d      public.orden_compra_material_detalles%rowtype;
  v_k      record;
  v_l      record;
  v_sobran numeric;           -- lo que piden los abiertos y ya no viene
  v_viene  numeric;           -- lo que viene y ningún abierto espera todavía
  v_usan   numeric;           -- lo que los abiertos toman de lo que dejaron los cerrados
  v_cortos jsonb := '{}';     -- de cada material, lo separado que no está
  v_corto  numeric;
  v_x      numeric;
  v_suyo   jsonb := '{}';     -- lo que ya se le quitó a quien lo regresó
  v_cabe   numeric;
begin
  select * into v_d from public.orden_compra_material_detalles where id = p_detalle;
  select * into v_k from public.cuenta_de_la_linea_de_compra(p_detalle);
  select coalesce(sum(x.falta - x.llegado) filter (where r.estado <> 'ENTREGADO'), 0)
                  - greatest(v_d.cantidad::numeric - v_k.sin_reponer - v_k.neto, 0),
         greatest(coalesce(sum(x.llegado - x.entregado) filter (where r.estado <> 'ENTREGADO'), 0)
                  - greatest(v_k.neto - coalesce(sum(x.entregado), 0)
                             - coalesce(sum(x.falta - x.entregado) filter (where r.estado = 'ENTREGADO'), 0), 0), 0)
    into v_sobran, v_usan
    from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
    join public.requerimientos r on r.id = x.requerimiento_id;
  v_viene := greatest(-v_sobran, 0);
  espera := 0;

  -- Lo que alguien regresó y se fue al proveedor se le quita a él, aunque otro haya pedido después.
  -- Menos lo que se resuelve sin quitarle a nadie: lo que Almacén completó de su stock y está de verdad.
  if v_sobran > 0 and exists (select 1 from public.lo_que_regreso_y_se_fue(p_detalle) v where v.se_fue > 0) then
    v_cabe := v_sobran;
    for v_l in
      select x.falta - x.llegado as hueco, l.material_id
        from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
        join public.requerimiento_lineas l on l.id = x.linea_id and l.material_id is not null
        join public.requerimientos r on r.id = x.requerimiento_id and r.estado = 'LISTO_EN_ALMACEN'
       where x.falta > x.llegado
       order by r.creado_en desc, r.numero desc, l.item desc
    loop
      v_corto := coalesce((v_cortos ->> v_l.material_id::text)::numeric, public.lo_que_falta_en_el_almacen(v_l.material_id));
      v_x := least(v_l.hueco, v_corto);
      v_cabe := v_cabe - (v_l.hueco - v_x);
      v_cortos := v_cortos || jsonb_build_object(v_l.material_id::text, v_corto - v_x);
    end loop;
    v_cortos := '{}';
    for v_l in
      select x.linea_id as id, least(x.falta - x.llegado, v.se_fue) as hueco
        from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
        join public.lo_que_regreso_y_se_fue(p_detalle) v on v.linea_id = x.linea_id and v.se_fue > 0
        join public.requerimiento_lineas l on l.id = x.linea_id
        join public.requerimientos r on r.id = x.requerimiento_id
       where r.estado not in ('ENTREGADO', 'LISTO_EN_ALMACEN') and x.falta > x.llegado
       order by r.creado_en desc, r.numero desc, l.item desc
    loop
      exit when v_cabe <= 0;
      linea_id := v_l.id;
      pierde := least(v_l.hueco, v_cabe);
      lo_puso_almacen := 0;
      v_cabe := v_cabe - pierde;
      v_sobran := v_sobran - pierde;
      v_suyo := v_suyo || jsonb_build_object(v_l.id::text, pierde);
      return next;
    end loop;
  end if;

  -- Lo demás: primero al que Almacén completó de su stock, que si está de verdad no pierde nada;
  -- después, del último al primero.
  if v_sobran > 0 then
    for v_l in
      select x.linea_id as id, x.falta - x.llegado - coalesce((v_suyo ->> x.linea_id::text)::numeric, 0) as hueco, l.material_id,
             r.estado = 'LISTO_EN_ALMACEN' and l.material_id is not null as listo
        from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
        join public.requerimiento_lineas l on l.id = x.linea_id
        join public.requerimientos r on r.id = x.requerimiento_id
       where r.estado <> 'ENTREGADO' and x.falta - x.llegado > coalesce((v_suyo ->> x.linea_id::text)::numeric, 0)
       order by (r.estado = 'LISTO_EN_ALMACEN' and l.material_id is not null) desc, r.creado_en desc, r.numero desc, l.item desc
    loop
      exit when v_sobran <= 0;
      v_x := least(v_l.hueco, v_sobran);
      v_sobran := v_sobran - v_x;
      linea_id := v_l.id;
      if v_l.listo then
        v_corto := coalesce((v_cortos ->> v_l.material_id::text)::numeric, public.lo_que_falta_en_el_almacen(v_l.material_id));
        pierde := least(v_x, v_corto);
        lo_puso_almacen := v_x - pierde;
        v_cortos := v_cortos || jsonb_build_object(v_l.material_id::text, v_corto - pierde);
      else
        pierde := v_x;
        lo_puso_almacen := 0;
      end if;
      return next;
    end loop;
  end if;

  -- Lo que dejó uno cerrado y ya salió para otro no está para los abiertos.
  if v_usan > 0 and v_d.material_id is not null then
    v_usan := least(v_usan, coalesce((v_cortos ->> v_d.material_id::text)::numeric, public.lo_que_falta_en_el_almacen(v_d.material_id)));
    for v_l in
      select x.linea_id as id, x.llegado - x.entregado as tiene
        from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
        join public.requerimiento_lineas l on l.id = x.linea_id
        join public.requerimientos r on r.id = x.requerimiento_id
       where r.estado <> 'ENTREGADO' and x.llegado > x.entregado
       order by r.creado_en desc, r.numero desc, l.item desc
    loop
      exit when v_usan <= 0;
      linea_id := v_l.id;
      v_x := least(v_l.tiene, v_usan);
      v_usan := v_usan - v_x;
      -- Lo que viene cubre primero al que pidió antes: el último es el que pierde.
      espera := greatest(v_x - greatest(v_x + v_usan - v_viene, 0), 0);
      pierde := v_x - espera;
      v_viene := v_viene - espera;
      lo_puso_almacen := 0;
      return next;
    end loop;
  end if;
end;
$function$;
comment on function public.lo_que_ya_no_le_llega(uuid) is
  'Lo que cada insumo de un requerimiento abierto pierde de esa línea de OC, por lo devuelto sin reponer o lo que ya no llega. La usa `recomprar_lo_devuelto`; un insumo puede salir en varias filas.';
revoke all on function public.lo_que_ya_no_le_llega(uuid) from public, anon, authenticated;

create or replace function public.reabrir_rq_por_lo_devuelto(p_detalle uuid, p_neto_antes numeric, p_neto_despues numeric, p_compra text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rq    public.requerimientos%rowtype;
  v_id    uuid;
  v_ids   uuid[];
begin
  loop
    -- Los que tienen menos que antes, de uno en uno: al que deja de estar listo ya no se le guarda
    -- lo que regresó, y con eso puede que a otro no le falte nada.
    select array_agg(x.id) into v_ids
      from (select r.id
              from public.reparto_de_la_linea_de_compra(p_detalle, p_neto_antes, true, null) a
              join public.llegado_de_la_linea_de_compra(p_detalle, p_neto_despues) d on d.linea_id = a.linea_id and d.llegado < a.llegado
              join public.requerimientos r on r.id = a.requerimiento_id and r.estado = 'LISTO_EN_ALMACEN'
             order by r.creado_en desc, r.numero desc limit 1) x;
    -- Y los que contaban con lo que dejó otro ya cerrado, si eso ya salió del almacén. Se mira al
    -- final y todos juntos: es la cuenta que recorre todo lo separado.
    if v_ids is null then
      select array_agg(x.id order by x.creado_en desc, x.numero desc) into v_ids
        from (select distinct r.id, r.creado_en, r.numero
                from public.lo_que_ya_no_le_llega(p_detalle) q
                join public.requerimiento_lineas l on l.id = q.linea_id
                join public.requerimientos r on r.id = l.requerimiento_id and r.estado = 'LISTO_EN_ALMACEN'
               where q.pierde + q.espera > 0) x;
    end if;
    exit when v_ids is null;
    foreach v_id in array v_ids loop
      select * into v_rq from public.requerimientos where id = v_id for update;
      -- Otro lo movió mientras se esperaba: la vuelta siguiente ya lo ve como está.
      continue when v_rq.estado <> 'LISTO_EN_ALMACEN';
      update public.requerimientos
         set estado = 'EN_ATENCION', listo_en_almacen_en = null, listo_en_almacen_por = null
       where id = v_rq.id;
      perform public.fn_rq_avisar(v_rq, 'Ya no está listo: ' || v_rq.numero,
        'Almacén devolvió al proveedor parte de lo que llegó de la ' || p_compra || ': espera que llegue.', 'AREA');
      perform public.fn_rq_avisar(v_rq, 'Ya no está listo: ' || v_rq.numero,
        'Almacén devolvió al proveedor parte de lo que llegó de la ' || p_compra || ': espera que llegue.', 'EMISOR');
    end loop;
  end loop;
end;
$function$;

-- Lo que vuelve a «por comprar» de un requerimiento de cien insumos lleva el 101: con el tope en
-- cien, ni la devolución ni lo que ya no llega se podían registrar. Al pedir sigue siendo cien
-- (`emitir_requerimiento`).
do $$
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.requerimiento_lineas'::regclass and conname = 'ck_rq_linea'
               and pg_get_constraintdef(oid) like '%item <= 100)%') then
    alter table public.requerimiento_lineas drop constraint ck_rq_linea;
    alter table public.requerimiento_lineas add constraint ck_rq_linea check (
      item between 1 and 999
      and char_length(btrim(descripcion)) between 3 and 300
      and cantidad > 0 and cantidad <= 999999999);
  end if;
end $$;

create or replace function public.recomprar_lo_devuelto(p_detalle uuid, p_devolucion uuid)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
-- Sin devolución (p_devolucion nulo), es lo que el proveedor ya no trajo: la misma
-- cuenta, con sus palabras (20270122100500).
declare
  v_d       public.orden_compra_material_detalles%rowtype;
  v_c       public.ordenes_compra_materiales%rowtype;
  v_k       record;
  v_ahora   numeric;   -- lo que dejó de venir con esto
  v_deuda   numeric;   -- lo que piden todos menos todo lo que viene o vino
  v_antes   numeric;   -- de eso, lo que ya se sabía antes
  v_nuevo   numeric;
  v_l       record;
  v_x       numeric;
  v_rq      public.requerimientos%rowtype;
  v_item    integer;
  v_compra  text;
  v_unidad  text;
  v_hechas  integer := 0;
  v_devuelto constant boolean := p_devolucion is not null;
  v_paso    text;
  v_motivo  text := '';
  v_quien   text;
  v_a       text;
  v_nombre  text;
begin
  select * into v_d from public.orden_compra_material_detalles where id = p_detalle;
  select * into v_c from public.ordenes_compra_materiales where id = v_d.orden_compra_id;
  v_compra := public.nombre_de_oc(v_c.numero, v_c.referencia);
  -- «3 UND de Perno volvieron al proveedor de la OC…, que no los repone.»
  v_paso := case when v_devuelto then 'volvieron al proveedor de la ' || v_compra || ', que no los repone'
                 else 'no llegaron: el proveedor de la ' || v_compra || ' ya no los trae' end;
  -- A quien lo pidió se le dice por qué, como lo escribió Logística.
  if not v_devuelto then
    v_motivo := ' Motivo: ' || public.con_punto_final(v_d.no_llega_motivo);
  end if;
  -- Los RQ en orden, como al emitir la OC, para no cruzarse con otra compra.
  perform 1 from public.requerimientos r
   where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where l.orden_compra_detalle_id = p_detalle)
   order by r.id
     for update;
  select * into v_k from public.cuenta_de_la_linea_de_compra(p_detalle);
  if v_devuelto then
    select m.cantidad::numeric - coalesce((select sum(x.cantidad::numeric) from public.movimientos_materiales x where x.repone_devolucion = m.id), 0)
      into v_ahora from public.movimientos_materiales m where m.id = p_devolucion;
  else
    v_ahora := v_d.no_llega;
  end if;
  select coalesce(sum(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)), 0) - (v_d.cantidad - v_k.sin_reponer)
    into v_deuda
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
   where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO';
  v_antes := greatest(v_deuda - v_ahora, 0);

  -- Los abiertos: lo que de verdad no tienen vuelve a «por comprar».
  for v_l in
    select l.*, q.pierde, q.lo_puso_almacen,
           -- El aviso es uno por requerimiento: si dos de sus insumos van en la misma línea, dice la suma
           -- y el material que se compró, que es el de los dos.
           sum(q.pierde) over (partition by l.requerimiento_id) as pierde_el_rq,
           count(*) filter (where q.pierde > 0) over (partition by l.requerimiento_id) as sus_insumos, coalesce(v.se_fue, 0) as se_fue
      from (select x.linea_id, sum(x.pierde) as pierde, sum(x.lo_puso_almacen) as lo_puso_almacen
              from public.lo_que_ya_no_le_llega(p_detalle) x group by x.linea_id) q
      join public.requerimiento_lineas l on l.id = q.linea_id
      join public.requerimientos r on r.id = l.requerimiento_id
      left join public.lo_que_regreso_y_se_fue(p_detalle) v on v.linea_id = l.id
     order by r.creado_en desc, r.numero desc, l.item desc
  loop
    v_x := v_l.pierde;
    v_deuda := v_deuda - v_l.pierde - v_l.lo_puso_almacen;
    perform set_config('metalwork.corrigiendo', 'requerimiento', true);
    -- Lo que Almacén puso de su stock para completarlo ya no es de la compra: queda anotado como
    -- de su stock, o la próxima cuenta lo volvería a dar por faltante.
    if v_l.lo_puso_almacen > 0 then
      update public.requerimiento_lineas
         set cantidad_en_stock = coalesce(cantidad_en_stock, 0) + v_l.lo_puso_almacen,
             stock_revisado_en = coalesce(stock_revisado_en, now()), stock_revisado_por = coalesce(stock_revisado_por, public.usuario_actual())
       where id = v_l.id;
    end if;
    if v_x <= 0 then
      perform set_config('metalwork.corrigiendo', '', true);
      continue;
    end if;
    select * into v_rq from public.requerimientos where id = v_l.requerimiento_id;
    -- El RQA lo compra Administración: la base no deja que Logística le emita la OC.
    v_quien := case when v_rq.tipo = 'ADMINISTRACION' then 'Administración' else 'Logística' end;
    select um.codigo into v_unidad from public.unidades_medida um where um.id = v_l.unidad_medida_id;
    v_nombre := coalesce((select m.descripcion from public.materiales m where m.id = v_d.material_id and v_l.sus_insumos > 1), v_l.descripcion);
    if v_x >= v_l.cantidad then
      update public.requerimiento_lineas
         set orden_compra_id = null, orden_compra_detalle_id = null, atendida_en = null, atendida_por = null,
             no_llego_con = case when v_devuelto then null else p_detalle end, recomprado = 0
       where id = v_l.id;
    else
      -- Lo suyo que se fue al proveedor queda resuelto: la próxima cuenta ya no lo mira.
      update public.requerimiento_lineas set cantidad = cantidad - v_x, recomprado = recomprado + least(v_x, v_l.se_fue) where id = v_l.id;
      select max(item) + 1 into v_item from public.requerimiento_lineas where requerimiento_id = v_rq.id;
      insert into public.requerimiento_lineas
        (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, material_nuevo,
         cantidad_en_stock, stock_revisado_en, stock_revisado_por, recompra_de, recompra_por)
      values (v_rq.id, v_item, v_l.descripcion, v_x, v_l.unidad_medida_id, v_l.categoria_id, v_l.material_id, false,
              0, now(), public.usuario_actual(), v_l.id, p_devolucion);
    end if;
    perform set_config('metalwork.corrigiendo', '', true);
    if v_rq.estado = 'LISTO_EN_ALMACEN' then
      update public.requerimientos
         set estado = 'EN_ATENCION', listo_en_almacen_en = null, listo_en_almacen_por = null
       where id = v_rq.id;
      perform public.fn_rq_avisar(v_rq, 'Ya no está listo: ' || v_rq.numero,
        'El proveedor de la ' || v_compra || case when v_devuelto then ' no repone lo devuelto' else ' ya no trae lo que faltaba' end
        || ': ' || v_quien || ' lo compra otra vez.', 'AREA');
    end if;
    -- A quien lo pidió, con el motivo. En el RQA es también quien lo compra, y `fn_rq_avisar` no le
    -- repite un título: el suyo sale primero como a quien compra, que lo lleva a comprarlo.
    foreach v_a in array case when v_rq.tipo = 'ADMINISTRACION' then array['LOGISTICA', 'EMISOR'] else array['EMISOR', 'LOGISTICA'] end loop
      perform public.fn_rq_avisar(v_rq, 'Por comprar otra vez: ' || v_rq.numero,
        case when v_a = 'EMISOR' or v_rq.tipo = 'ADMINISTRACION'
             then format('%s %s de %s %s. %s los compra otra vez.',
                         public.cantidad_en_texto(v_l.pierde_el_rq), coalesce(v_unidad, ''), v_nombre, v_paso, v_quien) || v_motivo
             else format('%s %s de %s: el proveedor de la %s %s.', public.cantidad_en_texto(v_l.pierde_el_rq), coalesce(v_unidad, ''),
                         v_nombre, v_compra, case when v_devuelto then 'no repone lo devuelto' else 'ya no los trae' end) end, v_a);
    end loop;
    v_hechas := v_hechas + 1;
  end loop;

  -- Lo que queda era de los ya entregados: a esos solo se les avisa. Lo devuelto es primero de quien
  -- lo regresó y se le fue con esta devolución, después de quien no lo recogió; lo que no llegó, de
  -- quien no lo recogió, y a quien lo tuvo y lo regresó no se le dice que le faltó. De lo que ya se
  -- le dijo a cada uno (`devuelto_sin_reponer` y `sin_llegar`) no se le quita otra vez.
  v_nuevo := greatest(v_deuda, 0) - v_antes;
  if v_nuevo > 0 then
    for v_l in
      with p as (
        select x.linea_id, r.creado_en, r.numero, l.item, x.falta - x.entregado - y.regreso - z.de_lo_que_no_recogio as no_recogio,
               y.se_fue - z.de_lo_que_se_fue as se_le_fue, y.regreso - y.se_fue - z.de_lo_que_sigue as sigue,
               -- Lo que se le fue con esta devolución, sin pasar de lo que todavía no se le dijo: lo que ya
               -- sabe no se le repite, aunque el reparto de antes se lo contara a otro.
               greatest(least(y.se_fue - y.se_fue_antes, x.falta - x.entregado - l.devuelto_sin_reponer - l.sin_llegar), 0) as con_esta
          from public.llegado_de_la_linea_de_compra(p_detalle, v_k.neto) x
          join public.requerimiento_lineas l on l.id = x.linea_id
          join public.requerimientos r on r.id = x.requerimiento_id and r.estado = 'ENTREGADO'
          join public.lo_que_regreso_y_se_fue(p_detalle) v on v.linea_id = x.linea_id
          -- Lo que se le había ido sin contar esta devolución: la nueva, o la que ya no se repone.
          join public.lo_que_regreso_y_se_fue(p_detalle, null, null, p_devolucion) a on a.linea_id = x.linea_id
         cross join lateral (select least(x.falta - x.entregado, v.regreso) as regreso, least(x.falta - x.entregado, v.regreso, v.se_fue) as se_fue,
                                    least(x.falta - x.entregado, v.regreso, v.se_fue, a.se_fue) as se_fue_antes) y
         cross join lateral public.de_donde_se_quedo_sin(l.devuelto_sin_reponer, l.sin_llegar, y.se_fue, x.falta - x.entregado - y.regreso, y.regreso - y.se_fue) z
      ), partes as (
        select p.linea_id, p.creado_en, p.numero, p.item, t.turno,
               -- Lo de esta devolución va primero; si pasa de lo que se le fue, sale de lo que sigue en la fila.
               case t.turno when 1 then p.con_esta
                            when 2 then greatest(p.no_recogio - greatest(p.con_esta - p.se_le_fue, 0), 0)
                            when 3 then greatest(p.se_le_fue - p.con_esta, 0)
                            else greatest(p.sigue - greatest(p.con_esta - p.se_le_fue - p.no_recogio, 0), 0) end as cuanto
          from p cross join (values (1), (2), (3), (4)) t(turno)
         where v_devuelto or t.turno = 2
      ), o as (
        select q.*, coalesce(sum(q.cuanto) over (order by q.turno, q.creado_en desc, q.numero desc, q.item desc
                                                 rows between unbounded preceding and 1 preceding), 0) as desde
          from partes q
      )
      select l.*, z.cuanto as se_quedo_sin, sum(z.cuanto) over (partition by l.requerimiento_id) as quedo, count(*) over (partition by l.requerimiento_id) as sus_insumos
        from (select o.linea_id, sum(least(o.cuanto, greatest(v_nuevo - o.desde, 0))) as cuanto from o group by o.linea_id) z
        join public.requerimiento_lineas l on l.id = z.linea_id
        join public.requerimientos r on r.id = l.requerimiento_id
       where z.cuanto > 0
       order by r.creado_en desc, r.numero desc, l.item desc
    loop
      update public.requerimiento_lineas
         set devuelto_sin_reponer = devuelto_sin_reponer + case when v_devuelto then v_l.se_quedo_sin else 0 end,
             sin_llegar = sin_llegar + case when v_devuelto then 0 else v_l.se_quedo_sin end
       where id = v_l.id;
      select * into v_rq from public.requerimientos where id = v_l.requerimiento_id;
      select um.codigo into v_unidad from public.unidades_medida um where um.id = v_l.unidad_medida_id;
      v_nombre := coalesce((select m.descripcion from public.materiales m where m.id = v_d.material_id and v_l.sus_insumos > 1), v_l.descripcion);
      -- Primero a quien lo pidió, con el motivo: en un RQA es la misma persona que lo
      -- compra, y `fn_rq_avisar` no le repite un aviso con el mismo título.
      perform public.fn_rq_avisar(v_rq, case when v_devuelto then 'Devuelto sin reponer: ' else 'No llegó todo: ' end || v_rq.numero,
        format('%s %s de %s %s. Si todavía hace falta, pide otro requerimiento.',
               public.cantidad_en_texto(v_l.quedo), coalesce(v_unidad, ''), v_nombre, v_paso) || v_motivo, 'EMISOR');
      perform public.fn_rq_avisar(v_rq, case when v_devuelto then 'Devuelto sin reponer: ' else 'No llegó todo: ' end || v_rq.numero,
        format('%s %s de %s %s. El %s ya se entregó: si todavía hace falta, pide otro requerimiento.',
               public.cantidad_en_texto(v_l.quedo), coalesce(v_unidad, ''), v_nombre, v_paso, v_rq.numero), 'LOGISTICA');
    end loop;
  end if;
  return v_hechas;
end;
$function$;

-- Lo que se devolvió sin reposición antes de esta migración también queda guardado, como lo contaba
-- el Costeo: lo que le quedaba a cada ya entregado sin la devolución, menos lo que le quedó con ella.
-- Lo comprado de menos no es de la devolución. (Al escribir esto, en producción no hay ninguna.)
update public.requerimiento_lineas l
   set devuelto_sin_reponer = q.cuanto
  from (select a.linea_id, a.llegado - b.llegado as cuanto
          from public.compras_devueltas_sin_reponer() v
          join public.orden_compra_material_detalles d on d.id = v.detalle_id and d.no_llega = 0
         cross join lateral public.reparto_de_la_linea_de_compra(d.id, d.cantidad::numeric, false, v.hasta) a
          join lateral public.reparto_de_la_linea_de_compra(d.id, d.cantidad::numeric - v.cantidad, false, v.hasta) b on b.linea_id = a.linea_id
          join public.requerimientos r on r.id = a.requerimiento_id and r.estado = 'ENTREGADO' and r.entregado_en <= v.hasta
         -- Una sola vez: después lo escribe `recomprar_lo_devuelto` al avisar.
         where current_setting('metalwork.anotar_lo_devuelto_de_antes', true) = 'si') q
 where l.id = q.linea_id and q.cuanto > 0;
do $$ begin perform set_config('metalwork.anotar_lo_devuelto_de_antes', '', false); end $$;

-- 3b. La compra de la que no llegó nada -----------------------------------------------------------------
-- Almacén la validó en cero y Logística cerró todas sus líneas. Si nadie le pagó, ni
-- trae factura, boleta o borrador, no hay nada que pagar ni papel que pedir. Con algo
-- de eso sigue en sus listas: ese dinero o ese papel todavía hay que resolverlo. La
-- cotización o la OC firmada que Logística le anexó no cuentan: nadie paga por ellas,
-- y no se anulan para sacarla de ahí.
create or replace function public.compra_cerrada_sin_nada(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(bool_and(d.no_llega >= d.cantidad::numeric), false)
    from public.orden_compra_material_detalles d where d.orden_compra_id = p_compra;
$function$;
revoke all on function public.compra_cerrada_sin_nada(uuid) from public, anon, authenticated;

create or replace function public.compra_sin_nada_que_pagar(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select case when not public.compra_cerrada_sin_nada(p_compra) then false
              else coalesce((select sum(p.monto) from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null), 0)
                     <= coalesce((select sum(v.monto) from public.devoluciones_orden_compra v where v.orden_compra_id = p_compra and v.anulado_en is null), 0)
                   and not exists (select 1 from public.documentos_compra_material x where x.orden_compra_id = p_compra and x.anulado_en is null
                                     and x.tipo in ('FACTURA', 'COMPROBANTE'))
                   and not exists (select 1 from public.facturas_de_la_compra(p_compra))
                   and not exists (select 1 from public.comprobante_en_camino(p_compra))
                   -- El borrador de Contabilidad: de la OC con factura no lo dice `comprobante_en_camino`.
                   and not exists (select 1 from public.adquisiciones a
                                    where a.estado = 'BORRADOR'
                                      and (a.orden_compra_id = p_compra
                                           or exists (select 1 from public.adquisiciones_ordenes_compra l
                                                       where l.adquisicion_id = a.id and l.orden_compra_id = p_compra and l.quitada_en is null)))
                   -- La que se pagó fuera del sistema: ese dinero tiene que volver.
                   and exists (select 1 from public.ordenes_compra_materiales c where c.id = p_compra and (c.con_factura or c.pago_en_tesoreria))
         end;
$function$;
comment on function public.compra_sin_nada_que_pagar(uuid) is
  'La OC de la que no llegó nada, cerrada entera por Logística y sin pago, factura (registrada o en borrador) ni boleta: no se paga ni se le pide papel.';
revoke all on function public.compra_sin_nada_que_pagar(uuid) from public, anon, authenticated;

-- 3c. Los avisos de lo que no llegó se cierran con su trabajo --------------------------------------------
-- Las facturas de la OC que cobran, o pueden cobrar, lo que no llegó: de aquí sale el aviso a
-- Tesorería y cuándo se da por hecho. En otra moneda o sin precio no hay cuenta que hacer: se
-- piden mirar hasta que Contabilidad registra su nota (`sin_su_nota`), como en la pantalla.
create or replace function public.facturas_que_cobran_lo_que_no_llego(p_compra uuid)
returns table(id uuid, numero_documento text, moneda text, control text, diferencia numeric, saldo numeric, pagado numeric,
              con_otra_nota boolean, sin_su_nota boolean)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select a.id, a.numero_documento::text, a.moneda::text, k.control, coalesce(k.diferencia, 0),
         a.total - coalesce(g.abonado, 0), coalesce(g.pagado, 0),
         coalesce((k.ordenes -> 0 ->> 'con_otra_nota')::boolean, false),
         exists (select 1 from jsonb_array_elements(k.ordenes) o where (o ->> 'no_llego_todo')::boolean and not (o ->> 'con_su_nota')::boolean)
    from public.facturas_frente_a_sus_compras(array(select f.adquisicion_id from public.facturas_de_la_compra(p_compra) f)) k
    join public.adquisiciones a on a.id = k.adquisicion_id
    -- Su propia nota de crédito baja lo que debe, y no es un pago.
    left join lateral (select sum(p.monto) as abonado,
                              sum(p.monto) filter (where not exists (select 1 from public.notas_credito_compra x
                                                                      where x.id = p.nota_credito_id and x.adquisicion_id = a.id)) as pagado
                         from public.pagos_adquisicion p where p.adquisicion_id = a.id and p.anulado_en is null) g on true
   where k.control in ('COBRA_NO_LLEGO', 'REVISA_NO_LLEGO', 'OTRA_MONEDA', 'SIN_PRECIO');
$function$;
revoke all on function public.facturas_que_cobran_lo_que_no_llego(uuid) from public, anon, authenticated;

-- La OC ya está pagada, también la que se pagó por lo que sí llegó y la que no tiene nada que
-- pagar. Con la cuenta de antes, «Falta pagar» esperaba el total de lo que nunca vino.
create or replace function public.oc_ya_esta_pagada(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  -- Pagada por sus pagos como la cuenta la base (20270122100000), contra lo que se le debe: la que
  -- se cerró después de pagarle lo que llegó no guarda en ese pago que la canceló.
  select exists (select 1 from public.pago_que_cancela_la_compra(p_compra, null) x
                  where x.pago_id is not null or x.sin_completar)
      or (public.compra_no_espera_factura(p_compra)
          and exists (select 1 from public.facturas_de_la_compra(p_compra) f)
          and not exists (select 1 from public.facturas_de_la_compra(p_compra) f
                            join public.adquisiciones a on a.id = f.adquisicion_id
                           where a.total > coalesce((select sum(p.monto) from public.pagos_adquisicion p
                                                      where p.adquisicion_id = a.id and p.anulado_en is null), 0)))
      or public.compra_sin_nada_que_pagar(p_compra);
$function$;
revoke all on function public.oc_ya_esta_pagada(uuid) from public, anon, authenticated;

-- Cuáles, de los avisos sin leer de la OC, ya no piden nada. El mismo título le llega a
-- Contabilidad por la factura y a Tesorería por el pago: se distinguen por su pantalla. Los que
-- solo cuentan algo («Ya no lo esperes», «No llegó nada») esperan a que los lean.
create or replace function public.avisos_hechos_de_lo_que_no_llego(p_compra uuid)
returns uuid[]
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(array_agg(n.id), '{}')
    from public.notificaciones n
   where n.origen_tabla = 'ordenes_compra_materiales' and n.origen_id = p_compra and n.leida_en is null
     and case
           when n.titulo like 'No pagues lo que no llegó: %' then
             not exists (select 1 from public.facturas_que_cobran_lo_que_no_llego(p_compra) f
                          where f.saldo > 0.005 and (f.control in ('COBRA_NO_LLEGO', 'REVISA_NO_LLEGO') or f.sin_su_nota))
           -- Contabilidad espera la factura o la nota de crédito, aunque ya se haya pagado.
           when n.titulo like 'No llegó todo: %' and n.ruta like '/adquisiciones%' then
             public.compra_no_espera_factura(p_compra)
             and not exists (select 1 from public.facturas_que_cobran_lo_que_no_llego(p_compra) f
                              where f.control in ('COBRA_NO_LLEGO', 'REVISA_NO_LLEGO') or f.sin_su_nota)
           -- Tesorería, pagar solo lo que llegó o que le devuelvan lo que pagó de más.
           -- La pagada a cuenta: que le paguen lo que falta, que una factura descuente lo que sobra,
           -- o que se registre la suya, que desde ahí dice cuánto se paga.
           when n.titulo like 'No llegó todo: %' and n.ruta like '/tesoreria/por-pagar#a-cuenta-%' then
             public.compra_facturada_entera(p_compra)
             or coalesce((select a.por_pagar <= 0.005 and s.sobra < 1
                            from public.lo_que_falta_a_cuenta(p_compra) a cross join public.lo_que_sobra_a_cuenta(p_compra) s), true)
           when n.titulo like 'No llegó todo: %' and n.ruta like '/tesoreria/%' then
             public.oc_ya_esta_pagada(p_compra) and public.pagado_por_lo_que_no_llego(p_compra) = 0
           -- Ya no pasan de lo que llegó (se anuló una, o vino su nota), o se pagaron después del aviso.
           when n.titulo like 'Revisa sus boletas: %' then
             coalesce((select k.pasa <= 1 from public.lo_facturado_frente_a_lo_que_llego(p_compra) k), true)
             or (exists (select 1 from public.pagos_parte_con_boleta g
                          where g.orden_compra_id = p_compra and g.anulado_en is null and g.creado_en > n.creado_en)
                 and not exists (select 1 from public.documentos_compra_material x
                                  where x.orden_compra_id = p_compra and x.monto_de_la_parte is not null and x.anulado_en is null
                                    and x.monto_de_la_parte > coalesce((select sum(p.monto) from public.pagos_parte_con_boleta p
                                                                         where p.documento_compra_id = x.id and p.anulado_en is null), 0) + 0.005))
           else false end;
$function$;
revoke all on function public.avisos_hechos_de_lo_que_no_llego(uuid) from public, anon, authenticated;

-- Contabilidad anuló la nota que era por lo que no llegó: la factura vuelve a cobrarlo, y el
-- aviso a Tesorería ya se había cerrado con esa nota. Se vuelve a pedir, sin decir un monto:
-- pudo pagarse algo en el medio, y el de hoy está en la tarjeta.
create or replace function public.fn_nota_por_lo_que_no_llego_anulada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v record;
begin
  select c.id as compra, public.nombre_de_oc(c.numero, c.referencia) as nombre, f.numero_documento as factura
    into v
    from public.adquisiciones_ordenes_compra l
    join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
    join lateral public.facturas_que_cobran_lo_que_no_llego(c.id) f on f.id = l.adquisicion_id
   where l.adquisicion_id = new.adquisicion_id and l.quitada_en is null and f.saldo > 0.005
     and exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.no_llega > 0)
   order by c.creado_en, c.id limit 1;
  if found then
    update public.notificaciones set leida_en = now()
     where leida_en is null and titulo like 'No pagues lo que no llegó: %' and ruta = '/tesoreria/por-pagar#factura-' || new.adquisicion_id;
    perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No pagues lo que no llegó: ' || v.nombre,
      'Contabilidad anuló la nota de crédito ' || new.numero || ', que era por lo que no llegó: la factura ' || v.factura
        || ' vuelve a cobrarlo. Antes de pagarla, mira en su tarjeta cuánto corresponde. Motivo: ' || public.resumen_para_aviso(new.motivo_anulacion),
      '/tesoreria/por-pagar#factura-' || new.adquisicion_id, 'ordenes_compra_materiales', v.compra);
  end if;
  return null;
end;
$function$;
revoke all on function public.fn_nota_por_lo_que_no_llego_anulada() from public, anon, authenticated;
-- El nombre va después de `trg_avisos_cumplidos`: primero se cierra lo hecho, después se avisa.
create or replace trigger trg_nota_por_lo_que_no_llego_anulada after update on public.notas_credito_compra
  for each row when (new.por_lo_que_no_llego and old.anulado_en is null and new.anulado_en is not null)
  execute function public.fn_nota_por_lo_que_no_llego_anulada();

-- 4. Logística dice que ya no llega -------------------------------------------------------------------
create or replace function public.dejar_de_esperar_lo_que_falta(p_detalle uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_c       public.ordenes_compra_materiales%rowtype;
  v_d       public.orden_compra_material_detalles%rowtype;
  v_oc      uuid;
  v_falta   numeric;
  v_compra  text;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_material text;
  v_unidad  text;
  v_texto   text;
  v_porque  text;
  v_vale    text;
  v_llego   text;
  v_neto    numeric;
  v_paga    numeric;
  v_de_mas  numeric;
  v_registrada boolean;
  v_a       record;
  v_s       record;
  v_f       record;
  v_b       record;
  v_k       record;
begin
  perform public.exigir_permiso('compras.crear');
  -- Lo dice Logística (decisión 11), también de la OC de un RQA: Administración tiene
  -- `compras.crear` solo para emitirla, y con quien habla el proveedor es Logística.
  if public.compra_solo_su_rqa() then
    raise exception 'Lo que falta de una compra lo cierra Logística.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué ya no va a llegar (de 10 a 500 letras): le llega a quien lo pidió.' using errcode = 'check_violation';
  end if;
  -- Primero la OC y después su línea, en el mismo orden que la validación del ingreso.
  select d.orden_compra_id into v_oc from public.orden_compra_material_detalles d where d.id = p_detalle;
  select * into v_c from public.ordenes_compra_materiales where id = v_oc for update;
  if not found then
    raise exception 'Esa línea ya no está en la compra. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_d from public.orden_compra_material_detalles where id = p_detalle for update;
  if not found then
    raise exception 'Esa línea ya no está en la compra. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  v_compra := public.nombre_de_oc(v_c.numero, v_c.referencia);
  -- El mismo envío repetido (la respuesta se perdió).
  if v_d.no_llega > 0 then
    if v_d.no_llega_por is not distinct from public.usuario_actual() and v_d.no_llega_motivo = v_motivo then
      return p_detalle;
    end if;
    -- Quien lo reenvía con otro motivo se entera de que lo suyo ya había entrado.
    if v_d.no_llega_por is not distinct from public.usuario_actual() then
      raise exception 'Lo que falta de ese material de la % ya quedó cerrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.',
        v_compra using errcode = 'check_violation';
    end if;
    raise exception 'Ya se dijo que lo que falta de ese material de la % no va a llegar: recarga la pantalla.', v_compra using errcode = 'check_violation';
  end if;
  if v_c.area_id is not null then
    raise exception 'La % la recibe su área, no el almacén: no se cierra aquí.', v_compra using errcode = 'check_violation';
  end if;
  if v_c.aprobacion = 'POR_APROBAR' then
    raise exception 'La % espera la aprobación de Gerencia: cuando la apruebe, dilo aquí.', v_compra using errcode = 'check_violation';
  end if;
  if v_c.aprobacion not in ('APROBADA', 'NO_REQUERIDA') then
    raise exception 'La % ya está %: no hay nada que esperar de ella.', v_compra,
      case v_c.aprobacion when 'ANULADA' then 'anulada' else 'rechazada' end using errcode = 'check_violation';
  end if;
  if v_c.recojo in ('EN_RECOJO', 'RECOGIDO') then
    raise exception 'El conductor tiene la %: espera a que la deje y Almacén diga cuánto llegó.', v_compra using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ingresos_pendientes_almacen i where i.orden_compra_detalle_id = p_detalle and i.estado = 'PENDIENTE') then
    raise exception 'Almacén todavía no valida lo que el conductor dejó de la %: espera a que diga cuánto llegó.', v_compra using errcode = 'check_violation';
  end if;
  if not public.compra_ya_empezo_a_llegar(v_c.id) then
    raise exception 'De la % todavía no llegó nada: si ya no viene, pídele a Gerencia que la anule.', v_compra using errcode = 'check_violation';
  end if;
  select v_d.cantidad::numeric - k.sin_reponer - k.por_reponer - k.neto into v_falta
    from public.cuenta_de_la_linea_de_compra(p_detalle) k;
  if v_falta <= 0 then
    raise exception 'De ese material de la % ya no falta llegar nada: recarga la pantalla.', v_compra using errcode = 'check_violation';
  end if;

  update public.orden_compra_material_detalles
     set no_llega = v_falta, no_llega_en = now(), no_llega_por = public.usuario_actual(), no_llega_motivo = v_motivo
   where id = p_detalle;
  perform public.recomprar_lo_devuelto(p_detalle, null);
  -- Con lo que falta cerrado, la OC puede quedar pagada o facturada: los avisos que lo pedían se
  -- cierran aquí, porque esta tabla no los mira sola (`trg_avisos_cumplidos`), y antes de los nuevos.
  perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', v_c.id);

  select mt.descripcion, um.codigo into v_material, v_unidad
    from public.materiales mt left join public.unidades_medida um on um.id = mt.unidad_medida_id
   where mt.id = coalesce(v_d.material_id,
           (select om.material_id from public.requerimiento_material_detalles rd join public.ot_materiales om on om.id = rd.ot_material_id
             where rd.id = v_d.requerimiento_detalle_id));
  v_texto := format('El proveedor ya no trae %s de %s.',
                    public.cantidad_en_texto(v_falta) || coalesce(' ' || v_unidad, ''), coalesce(v_material, 'un material'));
  -- El motivo va al final y resumido: entero lo leen en la OC, y a quien lo pidió le llega completo.
  v_porque := ' Motivo: ' || public.resumen_para_aviso(v_motivo);
  perform public.avisar_a_permiso('almacen.recibir', 'Ya no lo esperes: ' || v_compra,
    v_texto || ' Si llega de todas formas, no lo recibas: avísale a Logística, que emite otra OC.' || v_porque,
    -- El día en que salió la OC: la lista abre en hoy, y ahí no está.
    '/almacen/compras?fecha=' || to_char(v_c.creado_en at time zone 'America/Lima', 'YYYY-MM-DD'), 'ordenes_compra_materiales', v_c.id);
  v_texto := v_texto || v_porque;

  -- El dinero, a quien lo lleva: con factura, Contabilidad; con boleta, Tesorería.
  v_vale := case when v_d.precio_unitario is null then 'Lo que no llegó'
                 else 'Lo que no llegó vale ' || public.texto_monto(v_c.moneda::text, round(v_falta * v_d.precio_unitario, 2))
                      || ' a su precio en la OC' || case when v_c.con_factura then ', sin IGV' else '' end end;
  v_paga := public.lo_que_se_paga_de_la_compra(v_c.id);
  v_llego := 'Lo que sí llegó vale ' || public.texto_monto(v_c.moneda::text, v_paga) || case when v_c.con_factura then ', con IGV.' else ', sin IGV.' end;
  v_registrada := public.compra_con_factura_registrada(v_c.id);
  if not v_c.con_factura and not v_c.pago_en_tesoreria and not v_registrada
     and not exists (select 1 from public.comprobante_en_camino(v_c.id)) then
    perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No llegó todo: ' || v_compra,
      v_vale || '. La OC se pagó fuera del sistema: pídele al proveedor que lo devuelva. ' || v_texto,
      '/tesoreria/por-pagar', 'ordenes_compra_materiales', v_c.id);
  -- De la que no llegó nada y nadie pagó ni facturó, no hay nada que pagar: sale de
  -- las listas de quien la esperaba, y se lo dice.
  elsif public.compra_sin_nada_que_pagar(v_c.id) then
    perform public.avisar_a_permiso(case when v_c.con_factura then 'adquisiciones.registrar' else 'tesoreria.registrar_pagos' end,
      'No llegó nada: ' || v_compra,
      case when v_c.con_factura then 'No esperes su factura: la OC ya no sale entre las que la esperan. '
           when exists (select 1 from public.devoluciones_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null)
           then 'No se paga: el proveedor ya devolvió lo que se le había pagado. '
           else 'No se paga: la OC ya no sale en Cuentas por pagar. ' end || v_texto,
      case when v_c.con_factura then '/adquisiciones' else '/tesoreria/por-pagar' end, 'ordenes_compra_materiales', v_c.id);
  elsif v_registrada then
    perform public.avisar_a_permiso('adquisiciones.registrar', 'No llegó todo: ' || v_compra,
      v_vale || '. '
        -- La parcial por lo que sí llegó ya es toda su factura.
        || case when public.compra_no_espera_factura(v_c.id) and not exists (select 1 from public.facturas_de_la_compra(v_c.id) f where not f.parcial)
                then 'Lo que llegó ya está facturado: no esperes otra factura. ' else '' end
        || 'Si su factura lo cobra, pídele al proveedor la nota de crédito y regístrala como «Lo que se compró y no llegó». ' || v_texto,
      '/adquisiciones?vista=facturas', 'ordenes_compra_materiales', v_c.id);
    -- La que cobra lo que no llegó y todavía debe: que Tesorería no la pague entera mientras
    -- llega la nota de crédito, que después baja lo que debe. El monto, el mismo de la pantalla
    -- (`facturas_frente_a_sus_compras`), va solo cuando es seguro; si no, se pide revisarla.
    select count(*) as cuantas, (array_agg(y.id order by y.saldo desc, y.id))[1] as id,
           string_agg(y.numero_documento, ' y la ' order by y.saldo desc, y.id) as numeros,
           count(*) = 1 and bool_and(y.control = 'COBRA_NO_LLEGO') as se_sabe, bool_or(y.con_otra_nota) as con_otra_nota,
           min(y.moneda) as moneda, sum(y.saldo - y.diferencia) as paga, sum(y.pagado) as pagado
      into v_f
      from public.facturas_que_cobran_lo_que_no_llego(v_c.id) y
     where y.saldo > 0.005;
    if v_f.cuantas > 0 then
      -- El de la misma factura por otra OC, o por otro material, dice un monto que ya no es.
      update public.notificaciones set leida_en = now()
       where leida_en is null and titulo like 'No pagues lo que no llegó: %' and ruta = '/tesoreria/por-pagar#factura-' || v_f.id;
      perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No pagues lo que no llegó: ' || v_compra,
        v_vale || case when v_f.se_sabe
                       then ', y su factura ' || v_f.numeros || ' lo cobra. '
                            || case when v_f.paga > 0.005 then 'Paga solo ' || public.texto_monto(v_f.moneda, v_f.paga)
                                    when v_f.pagado > 0 then 'Lo que sí llegó ya está pagado: no pagues más'
                                    else 'Cobra solo lo que no llegó: no la pagues' end
                            || ' mientras Contabilidad consigue la nota de crédito, que baja lo que debe. '
                       else '. ' || case when v_d.precio_unitario is null then '' else v_llego || ' ' end
                            || 'Antes de pagar la ' || v_f.numeros || ', revisa que no '
                            || case when v_f.cuantas = 1 then 'cobre lo que no llegó: si lo cobra' else 'cobren lo que no llegó: si lo cobran' end
                            || ', espera la nota de crédito. '
                            || case when v_f.con_otra_nota then 'Ya hay una nota de crédito registrada: pregúntale a Contabilidad si es por eso. ' else '' end end || v_texto,
        '/tesoreria/por-pagar#factura-' || v_f.id, 'ordenes_compra_materiales', v_c.id);
    end if;
    -- Pagada por su boleta y facturada solo por lo que llegó: lo demás se pagó de más.
    if not v_c.con_factura then
      perform public.avisar_pago_directo(array[v_c.id]);
    end if;
  elsif v_c.con_factura or exists (select 1 from public.comprobante_en_camino(v_c.id)) then
    perform public.avisar_a_permiso('adquisiciones.registrar', 'No llegó todo: ' || v_compra,
      v_vale || '. ' || case when public.compra_no_espera_factura(v_c.id) then 'Lo que llegó ya vino con su boleta: no esperes su factura. '
                             else 'Cuando registres su factura, revisa que no lo cobre'
                                  -- Sin eso, la que va por menos de lo pagado a cuenta no entra (`factura_que_no_toma_lo_pagado_a_cuenta`).
                                  || case when v_c.con_factura and v_paga > 0
                                               and (select sum(x.monto) from public.pagos_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null) > v_paga
                                          then '. Si es solo por lo que llegó, marca que cubre una parte de la OC: Tesorería ya le pagó más a cuenta. ' else '. ' end end || v_texto,
      '/adquisiciones', 'ordenes_compra_materiales', v_c.id);
  elsif exists (select 1 from public.documentos_compra_material x
                 where x.orden_compra_id = v_c.id and x.monto_de_la_parte is not null and x.anulado_en is null) then
    -- La que llegó en partes se paga en «Boletas de una parte»: lo que no llegó no trae boleta.
    perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No llegó todo: ' || v_compra,
      v_vale || '. La OC se paga por partes, en «Boletas de una parte»: esa parte ya no viene. ' || v_texto,
      '/tesoreria/por-pagar', 'ordenes_compra_materiales', v_c.id);
  elsif exists (select 1 from public.pagos_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null) then
    v_neto := coalesce((select sum(x.monto) from public.pagos_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null), 0)
            - coalesce((select sum(x.monto) from public.devoluciones_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null), 0);
    -- Lo que se le debe: lo que llegó, sin lo que se le devolvió y no repone. Lo mismo que la pantalla.
    v_paga := public.lo_que_se_debe_de_la_compra(v_c.id);
    v_de_mas := public.pagado_por_lo_que_no_llego(v_c.id);
    -- El de otro material de la misma OC dice un importe que con este cierre ya no es.
    update public.notificaciones set leida_en = now()
     where leida_en is null and titulo = 'No llegó todo: ' || v_compra and ruta = '/tesoreria/por-pagar#compra-' || v_c.id;
    perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No llegó todo: ' || v_compra,
      v_vale || '. '
        || case when v_de_mas > 0
                then 'Se le pagaron ' || public.texto_monto(v_c.moneda::text, v_de_mas)
                     || ' de eso: pídele al proveedor que los devuelva y regístralos como devolución de la OC. '
                when v_neto <= 0 then 'El proveedor ya devolvió todo lo que se le pagó: no se le debe nada mientras no la vuelva a cobrar. '
                when v_neto >= v_paga or coalesce((select k.sin_completar from public.pago_que_cancela_la_compra(v_c.id, null) k), false)
                then 'Con lo que ya se le pagó, la OC queda pagada. '
                else 'Por lo que sí llegó' || case when public.vale_lo_devuelto_sin_reponer(v_c.id) > 0 then ', sin lo que se le devolvió,' else '' end
                     || ' faltan ' || public.texto_monto(v_c.moneda::text, v_paga - v_neto) || ': págale solo eso. ' end
        || v_texto,
      '/tesoreria/por-pagar#compra-' || v_c.id, 'ordenes_compra_materiales', v_c.id);
  else
    perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No llegó todo: ' || v_compra,
      v_vale || ': págale sin eso' || case when public.vale_lo_devuelto_sin_reponer(v_c.id) > 0 then ' y sin lo que se le devolvió. ' else '. ' end || v_texto,
      '/tesoreria/por-pagar#compra-' || v_c.id, 'ordenes_compra_materiales', v_c.id);
  end if;
  -- La OC con factura que Tesorería ya pagó a cuenta (regla 24): cuánto se le puede pagar todavía, o
  -- cuánto sobra. Lo que sobra es un adelanto al proveedor, y lo descuenta su próxima factura; no se
  -- registra como devolución, que es de lo pagado por la boleta.
  if v_c.con_factura and not public.compra_facturada_entera(v_c.id) then
    v_neto := coalesce((select sum(x.monto) from public.pagos_orden_compra x where x.orden_compra_id = v_c.id and x.anulado_en is null), 0);
    if v_neto > 0 then
      select * into v_a from public.lo_que_falta_a_cuenta(v_c.id);
      select * into v_s from public.lo_que_sobra_a_cuenta(v_c.id);
      v_paga := public.lo_que_se_paga_de_la_compra(v_c.id);
      -- El de otro material de la misma OC dice un importe que con este cierre ya no es.
      update public.notificaciones set leida_en = now()
       where leida_en is null and titulo = 'No llegó todo: ' || v_compra and ruta = '/tesoreria/por-pagar#a-cuenta-' || v_c.id;
      perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'No llegó todo: ' || v_compra,
        v_vale || '. Se le pagaron ' || public.texto_monto(v_c.moneda::text, v_neto) || ' a cuenta'
          || case when v_neto - v_paga >= 1 or v_s.sobra >= 1
                  then case when v_s.sobra >= 1 and v_s.de_otras > 0
                            then ', de los que otra factura suya ya descontó ' || public.texto_monto(v_c.moneda::text, v_s.de_otras) || ',' else '' end
                       || case when v_paga > 0 then ' y lo que sí llegó vale ' || public.texto_monto(v_c.moneda::text, v_paga) else ' y no llegó nada' end
                       || case when v_s.sobra >= 1 and v_s.por_factura >= v_paga and v_paga > 0 then ', que ya se pagó por su factura'
                               when v_s.sobra >= 1 and v_s.por_factura > 0
                               then ', de los que ' || public.texto_monto(v_c.moneda::text, v_s.por_factura) || ' ya se pagaron por su factura' else '' end
                       || case when v_s.sobra < 1 then ': lo que sobraba ya se descontó de ' || case when v_s.de_otras > 0 then 'otra' else 'una' end || ' factura suya. '
                               else ': los ' || public.texto_monto(v_c.moneda::text, v_s.sobra) || ' que sobran los descuenta la primera factura suya con saldo. ' end
                  when v_a.por_pagar > 0.005
                  then ': por lo que sí llegó le faltan ' || public.texto_monto(v_c.moneda::text, v_a.por_pagar) || ', no el total de la OC. '
                  else ': lo que sí llegó ya está pagado. ' end || v_texto,
        '/tesoreria/por-pagar#a-cuenta-' || v_c.id, 'ordenes_compra_materiales', v_c.id);
    end if;
  end if;
  -- Las boletas de una parte se anexan y se pagan aparte: si con las facturas de la OC pasan de
  -- lo que sí llegó, alguna cobra lo que no llegó.
  select count(*) as cuantas,
         coalesce(sum(x.monto_de_la_parte - coalesce((select sum(p.monto) from public.pagos_parte_con_boleta p
                                                       where p.documento_compra_id = x.id and p.anulado_en is null), 0)), 0) as deben
    into v_b
    from public.documentos_compra_material x
   where x.orden_compra_id = v_c.id and x.monto_de_la_parte is not null and x.anulado_en is null;
  if v_b.cuantas > 0 then
    select * into v_k from public.lo_facturado_frente_a_lo_que_llego(v_c.id);
    if v_k.pasa > 1 then
      perform public.avisar_a_permiso('tesoreria.registrar_pagos', 'Revisa sus boletas: ' || v_compra,
        v_llego || case when v_registrada then ' Sus facturas y sus boletas de una parte' else ' Sus boletas de una parte' end
          || case when v_k.se_sabe then ' suman ' || public.texto_monto(v_c.moneda::text, v_k.facturado) else ' pueden pasar de eso' end
          || case when v_b.deben > 0.005 then ': antes de pagar lo que falta, revisa que no cobren lo que no llegó. '
                  when v_registrada then '. Las boletas ya se pagaron: si cobraron lo que no llegó, pídele al proveedor que lo devuelva. '
                  else ' y ya se pagaron: si cobraron lo que no llegó, pídele al proveedor que lo devuelva. ' end || v_texto,
        '/tesoreria/por-pagar', 'ordenes_compra_materiales', v_c.id);
    end if;
  end if;
  return p_detalle;
end;
$function$;
comment on function public.dejar_de_esperar_lo_que_falta(uuid, text) is
  'Logística dice que lo que falta de una línea de la OC ya no va a llegar, con su motivo. Cierra la línea, devuelve a «por comprar» lo que le falte a cada requerimiento y avisa a quien lo pidió, a Almacén y a quien lleva el dinero. No vuelve atrás.';
revoke all on function public.dejar_de_esperar_lo_que_falta(uuid, text) from public, anon;
grant execute on function public.dejar_de_esperar_lo_que_falta(uuid, text) to authenticated;

-- 5. De qué compras falta una parte -------------------------------------------------------------------
-- Empezó a llegar si algo entró, o si el conductor la dejó y Almacén ya dijo cuánto
-- (aunque dijera cero). La OC de antes del conductor, con la entrega marcada y sin
-- ningún ingreso, se da por completa en los plazos: no se ofrece.
create or replace function public.compra_ya_empezo_a_llegar(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (select 1 from public.ingresos_pendientes_almacen i where i.orden_compra_id = p_compra and i.estado <> 'PENDIENTE')
      or exists (select 1 from public.movimientos_materiales m
                   join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                  where d.orden_compra_id = p_compra and m.tipo = 'INGRESO');
$function$;
revoke all on function public.compra_ya_empezo_a_llegar(uuid) from public, anon, authenticated;

create or replace function public.compras_que_llegaron_incompletas()
returns table(linea uuid, orden_compra_id uuid, compra text, proveedor text, material text, unidad text,
              comprado numeric, falta numeric, para text, nota_almacen text, ultima_llegada timestamptz,
              de_requerimiento boolean, por_comprar text)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  perform public.exigir_permiso('compras.crear');
  if public.compra_solo_su_rqa() then
    return;
  end if;
  return query
  select x.id, c.id, public.nombre_de_oc(c.numero, c.referencia), c.proveedor::text,
         coalesce(m.descripcion, l.descripcion, 'Material sin nombre')::text, u.codigo::text,
         x.cantidad::numeric, x.cantidad::numeric - k.sin_reponer - k.por_reponer - k.neto,
         -- Para quién es: sus requerimientos o, sin ellos, el código o la OT de la compra directa.
         coalesce(rq.numeros, nullif(btrim(c.codigo_interno), 'STOCK'), ot.numero::text),
         i.observacion, mv.ultimo,
         -- A cuáles les vuelve a «por comprar»: a los ya entregados solo se les avisa.
         rq.numeros is not null, rq.abiertos
    from public.ordenes_compra_materiales c
    join public.orden_compra_material_detalles x on x.orden_compra_id = c.id
    cross join lateral public.cuenta_de_la_linea_de_compra(x.id) k
    left join public.requerimiento_material_detalles rd on rd.id = x.requerimiento_detalle_id
    left join public.ot_materiales om on om.id = rd.ot_material_id
    left join public.materiales m on m.id = coalesce(x.material_id, om.material_id)
    left join lateral (
      select rl.descripcion, rl.unidad_medida_id from public.requerimiento_lineas rl
       where rl.orden_compra_detalle_id = x.id and rl.descripcion is not null
       order by rl.descripcion limit 1) l on true
    left join public.unidades_medida u on u.id = coalesce(m.unidad_medida_id, l.unidad_medida_id)
    left join public.ingresos_pendientes_almacen i on i.orden_compra_detalle_id = x.id
    left join lateral (
      select max(y.registrado_en) as ultimo from public.movimientos_materiales y
        join public.orden_compra_material_detalles z on z.id = y.orden_compra_detalle_id
       where z.orden_compra_id = c.id and y.tipo = 'INGRESO') mv on true
    left join lateral (
      select string_agg(distinct q.numero, ', ') as numeros,
             string_agg(distinct q.numero, ', ') filter (where q.estado <> 'ENTREGADO') as abiertos
        from public.requerimiento_lineas rl join public.requerimientos q on q.id = rl.requerimiento_id
       where rl.orden_compra_detalle_id = x.id and q.estado <> 'ANULADO') rq on true
    -- El circuito de antes de los RQ, por orden de trabajo.
    left join lateral (
      select o.numero from public.requerimientos_materiales rm join public.ordenes_trabajo o on o.id = rm.orden_id
       where rm.id = coalesce(x.requerimiento_id, c.requerimiento_id)) ot on true
   where c.aprobacion in ('APROBADA', 'NO_REQUERIDA') and c.anulada_en is null and c.area_id is null
     and (c.recojo is null or c.recojo = 'DEJADO')
     and x.cantidad::numeric - k.sin_reponer - k.por_reponer - k.neto > 0
     and (i.id is null or i.estado <> 'PENDIENTE')
     and public.compra_ya_empezo_a_llegar(c.id)
     and public.puede_ver_compra(c.requerimiento_id)
   order by 11, 3, 5;
end;
$function$;
comment on function public.compras_que_llegaron_incompletas() is
  'Los materiales que faltan de las compras que ya empezaron a llegar, para que Logística los siga o diga que ya no llegan (dejar_de_esperar_lo_que_falta). Solo compras.crear, y no quien compra solo para su RQA.';
revoke all on function public.compras_que_llegaron_incompletas() from public, anon;
grant execute on function public.compras_que_llegaron_incompletas() to authenticated;

-- 6. Cómo quedó lo que Almacén observó -----------------------------------------------------------------
-- «Observada por Almacén» servía para la que llegó de menos y para la que llegó
-- entera con un reparo. Lo primero se termina: cuando ya llegó lo que faltaba, o
-- cuando se dijo que no llega. Lo segundo no lo arregla ninguna llegada, y sigue
-- observado. La leen Adquisiciones, Códigos internos y Gasto por código; Órdenes
-- de compra ya lo distinguía con sus plazos (20270105100000).
create or replace function public.como_quedo_lo_observado(p_detalle uuid, p_dejado numeric, p_validado numeric)
returns text
language sql
stable
set search_path to 'public'
as $function$
  select case when coalesce(p_validado, 0) >= p_dejado then 'OBSERVADO'
              when k.neto + k.sin_reponer + k.por_reponer < d.cantidad::numeric then 'OBSERVADO'
              when d.no_llega >= d.cantidad::numeric then 'NO_LLEGO'
              when d.no_llega > 0 then 'CERRADO'
              else 'COMPLETADO' end
    from public.orden_compra_material_detalles d
   cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
   where d.id = p_detalle
$function$;
comment on function public.como_quedo_lo_observado(uuid, numeric, numeric) is
  'Lo observado por Almacén, hoy: OBSERVADO (falta algo, o llegó entero con un reparo), COMPLETADO (llegó lo que faltaba), CERRADO (Logística dijo que el resto no llega) o NO_LLEGO (no llegó nada y no viene).';
revoke all on function public.como_quedo_lo_observado(uuid, numeric, numeric) from public, anon, authenticated;

-- La OC entera, cuando ya no le falta llegar nada porque Logística dijo que el
-- resto no viene. Sirve también para la que Almacén recibió sin el conductor, que
-- no tiene nada en «Ingresos por validar» y decía «Entregada a Almacén».
create or replace function public.como_se_cerro_la_compra(p_compra uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select case when not exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = p_compra and d.no_llega > 0) then null
              when public.compra_cerrada_sin_nada(p_compra) then 'NO_LLEGO'
              when not exists (select 1 from public.orden_compra_material_detalles d
                                cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
                                where d.orden_compra_id = p_compra
                                  and k.neto + k.sin_reponer + k.por_reponer < d.cantidad::numeric) then 'CERRADO' end;
$function$;
comment on function public.como_se_cerro_la_compra(uuid) is
  'NO_LLEGO si no llegó nada de la OC y Logística la cerró, CERRADO si llegó una parte y cerró el resto; null si todavía espera algo o llegó todo.';
revoke all on function public.como_se_cerro_la_compra(uuid) from public, anon, authenticated;

-- 6b. La compra a crédito de la que no llegó nada no es una deuda, y de la que llegó en parte se debe eso.
-- Lo demás de la vista queda como en la 20261203510000.
create or replace view public.v_compras_credito_sin_comprobante with (security_invoker = true) as
 select c.id as orden_compra_id,
    r.orden_id,
    o.numero as numero_ot,
    c.proveedor,
    c.referencia,
    (c.creado_en)::date as fecha_compra,
    ((c.creado_en)::date + c.dias_credito) as fecha_vencimiento,
        case
            when bool_or((d.precio_unitario is null)) then null::numeric
            else public.lo_que_se_paga_de_la_compra(c.id)
        end as total_estimado,
    c.moneda,
    c.numero
   from (((public.ordenes_compra_materiales c
     left join public.requerimientos_materiales r on ((r.id = c.requerimiento_id)))
     left join public.ordenes_trabajo o on ((o.id = r.orden_id)))
     join public.orden_compra_material_detalles d on ((d.orden_compra_id = c.id)))
  where ((c.condicion_pago = 'CREDITO'::text) and c.con_factura and ((c.requerimiento_id is null) or (o.id is not null)) and (not (exists ( select 1
           from (public.adquisiciones_ordenes_compra l
             join public.adquisiciones a on ((a.id = l.adquisicion_id)))
          where ((l.orden_compra_id = c.id) and (a.estado = 'REGISTRADA'::text) and (l.quitada_en is null))))))
  group by c.id, r.orden_id, o.numero
 having not bool_and(d.no_llega >= d.cantidad::numeric);
revoke all on public.v_compras_credito_sin_comprobante from public, anon;
grant select on public.v_compras_credito_sin_comprobante to authenticated;

-- 7. Las frases que cambian en funciones que también tocan otras entregas -------------------------------
-- Se cambia la frase y no la función entera, para no pisar lo que otra le haya puesto.
do $$
declare
  v record;
  v_def text;
begin
  for v in
    select * from (values
      -- Los avisos de lo que no llegó, uno por uno (sección 3c).
      ('public.cerrar_avisos_cumplidos(text,uuid)',
       $f$      case when v_devuelto then 'Espera la nota de crédito: %' end
    ];
$f$,
       $f$      case when v_devuelto then 'Espera la nota de crédito: %' end
    ];
    -- Lo que ya no va a llegar (20270122100500).
    v_sueltos := public.avisos_hechos_de_lo_que_no_llego(p_id);
$f$),
      -- Lo pagado a cuenta de una OC lo puede descontar la factura de otra: el aviso es de la OC que se pagó.
      ('public.fn_avisos_cumplidos()',
       $f$    if tg_table_name = 'pagos_adquisicion' then
      perform public.cerrar_avisos_cumplidos('notas_credito_compra', f.nota_credito_id);
$f$,
       $f$    if tg_table_name = 'pagos_adquisicion' then
      perform public.cerrar_avisos_cumplidos('notas_credito_compra', f.nota_credito_id);
      perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', p.orden_compra_id)
         from public.pagos_orden_compra p where p.id = f.pago_orden_compra_id;
$f$),
      -- Lo que el proveedor repone es de quien lo había regresado: se compara con cómo estaba antes.
      ('public.fn_rq_avisar_lo_que_llego()',
       $f$from public.llegado_de_la_linea_de_compra(new.orden_compra_detalle_id, v_neto - new.cantidad) a
$f$,
       $f$from public.reparto_de_la_linea_de_compra(new.orden_compra_detalle_id, v_neto - new.cantidad, true, null) a
$f$),
      -- El costeo dice por qué la compra no va entera.
      ('public.codigo_interno_lineas(text,boolean)',
       $f$v.cantidad is not null as con_devuelto,
$f$,
       $f$v.cantidad is not null as con_devuelto, coalesce(d.no_llega, 0) as no_llega,
           coalesce(v.cantidad, 0) > coalesce(d.no_llega, 0) as volvio,
$f$),
      ('public.codigo_interno_lineas(text,boolean)',
       $f$bool_or(l.con_devuelto) as con_devuelto
$f$,
       $f$bool_or(l.con_devuelto) as con_devuelto,
           bool_or(l.no_llega > 0) as no_llego, bool_or(l.volvio) as volvio
$f$),
      ('public.codigo_interno_lineas(text,boolean)',
       $f$         case when c.con_devuelto then 'Sin lo devuelto al proveedor que no se repone' end::text,$f$,
       $f$         case when c.no_llego and c.volvio then 'Sin lo que no llegó ni lo devuelto al proveedor que no se repone'
              when c.no_llego then 'Sin lo que ya no va a llegar'
              when c.con_devuelto then 'Sin lo devuelto al proveedor que no se repone' end::text,$f$),
      ('public.codigo_interno_lineas_nota_credito(text)',
       $f$             over (partition by x.id, c.id)::numeric as quedo_en_todo
$f$,
       $f$             over (partition by x.id, c.id)::numeric as quedo_en_todo,
           bool_or(bool_or(d.no_llega > 0)) over (partition by x.id, c.id) as no_llego
$f$),
      ('public.codigo_interno_lineas_nota_credito(text)',
       $f$then ', más su parte de lo devuelto al proveedor' else '' end$f$,
       $f$then case when l.no_llego then ', más su parte de lo que volvió al proveedor o no llegó'
                                         else ', más su parte de lo devuelto al proveedor' end else '' end$f$),
      ('public.codigo_interno_lineas_igv_de_parte(text)',
       $f$             over (partition by x.id)::numeric as quedo_en_todo
$f$,
       $f$             over (partition by x.id)::numeric as quedo_en_todo,
           bool_or(bool_or(d.no_llega > 0)) over (partition by x.id) as no_llego
$f$),
      ('public.codigo_interno_lineas_igv_de_parte(text)',
       $f$then ', sin lo devuelto al proveedor' else '' end end)$f$,
       $f$then case when l.no_llego then ', sin lo que volvió al proveedor o no llegó'
                                              else ', sin lo devuelto al proveedor' end else '' end end)$f$),
      -- La OC de la que no llegó todo y ya está facturada por lo que sí llegó no espera otra factura.
      ('public.compras_facturadas(uuid[],uuid)',
       $f$         coalesce(f.completa, false),
$f$,
       $f$         coalesce(f.completa, false)
           or public.lo_facturado_es_lo_que_llego(coalesce(f.orden_compra_id, b.orden_compra_id),
                coalesce(f.facturado, 0) + coalesce(b.monto, 0) - public.notas_por_lo_que_no_llego(f.orden_compra_id, f.facturas, false)),
$f$),
      -- La boleta de una parte de esa OC: hasta lo que sí llegó. Lo demás no se le compró. Aquí
      -- cuentan también las notas que no dicen de qué son: por una duda no se rechaza una boleta.
      ('public.fn_parte_con_boleta_valida()',
       $f$  if v_factur + new.monto_de_la_parte > v_total + 1 then
$f$,
       $f$  if exists (select 1 from public.orden_compra_material_detalles where orden_compra_id = v_oc.id and no_llega > 0)
     and coalesce((select f.facturado - public.notas_por_lo_que_no_llego(v_oc.id, f.facturas, true) from public.compras_facturadas(array[v_oc.id], null) f), v_partes)
         + new.monto_de_la_parte > public.lo_que_se_paga_de_la_compra(v_oc.id) + 1 then
    raise exception 'De la % no llegó todo: lo que sí llegó vale %, y con esa boleta sus facturas y boletas pasarían de eso. Pídele al proveedor la boleta solo por lo que llegó.',
      v_nombre, v_mon || to_char(public.lo_que_se_paga_de_la_compra(v_oc.id), 'FM999G999G990D00') using errcode = 'check_violation';
  end if;
  if v_factur + new.monto_de_la_parte > v_total + 1 then
$f$),
      -- La OC cerrada sin que llegara todo no dice «Llegó».
      ('public.control_de_compras_almacen(date,date)',
       $f$when ln.lineas > 0 and ln.completas = ln.lineas then 'LLEGO'$f$,
       $f$when ln.lineas > 0 and ln.completas = ln.lineas and ln.ultimo is null then 'NO_LLEGO'
              when ln.lineas > 0 and ln.completas = ln.lineas
                   and exists (select 1 from public.orden_compra_material_detalles y where y.orden_compra_id = c.id and y.no_llega > 0) then 'CERRADA'
              when ln.lineas > 0 and ln.completas = ln.lineas then 'LLEGO'$f$),
      ('public.motivo_para_no_anular_compra(uuid)',
       'no se anula. Si el material se devuelve al proveedor, eso se registra aparte.',
       'no se anula. Si lo que falta ya no llega, Logística lo dice en Órdenes de compra; si el material se devuelve al proveedor, eso se registra aparte.'),
      ('public.trazabilidad_de_compras()',
       $f$      select case when bool_or(i.estado = 'OBSERVADO') then 'OBSERVADO'
                  when bool_or(i.estado = 'PENDIENTE') then 'PENDIENTE'
                  when count(*) > 0 then 'VALIDADO' end as ingreso
        from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id$f$,
       $f$      select case when bool_or(i.como = 'OBSERVADO') then 'OBSERVADO'
                  when bool_or(i.como = 'PENDIENTE') then 'PENDIENTE'
                  when public.como_se_cerro_la_compra(c.id) is not null then public.como_se_cerro_la_compra(c.id)
                  when bool_or(i.como in ('CERRADO', 'NO_LLEGO')) then 'CERRADO'
                  when bool_or(i.como = 'COMPLETADO') then 'COMPLETADO'
                  when count(*) > 0 then 'VALIDADO' end as ingreso
        from (select case when x.estado = 'OBSERVADO'
                          then public.como_quedo_lo_observado(x.orden_compra_detalle_id, x.cantidad, x.cantidad_validada)
                          else x.estado end as como
                from public.ingresos_pendientes_almacen x where x.orden_compra_id = c.id) i$f$),
      -- La que no llegó nada, ni nadie pagó ni facturó: no se anula (la validación en cero es
      -- evidencia), y deja de pedir el pago, la factura y los papeles.
      ('public.motivo_para_no_anular_compra(uuid)',
       $f$  -- Nada entró.
  if v_c.entregado_almacen_en is not null$f$,
       $f$  if public.compra_cerrada_sin_nada(p_compra) then
    return format('De la %s no llegó nada y Logística ya la cerró: no se espera nada de ella y queda como evidencia. Si se le pagó algo, Tesorería registra lo que el proveedor devuelva.', v_nombre);
  end if;
  -- Nada entró.
  if v_c.entregado_almacen_en is not null$f$),
      ('public.trazabilidad_de_compras()',
       $f$           when c.aprobacion in ('RECHAZADA', 'ANULADA') then 'NO_SE_PAGA'
$f$,
       $f$           when c.aprobacion in ('RECHAZADA', 'ANULADA') then 'NO_SE_PAGA'
           when public.compra_sin_nada_que_pagar(c.id) then 'NO_SE_PAGA'
$f$),
      ('public.compras_con_boleta_por_pagar()',
       $f$     where not c.con_factura and c.pago_en_tesoreria and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
$f$,
       $f$     where not c.con_factura and c.pago_en_tesoreria and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
       -- La que tuvo un pago y el proveedor lo devolvió sigue a la vista, sin pedir
       -- nada: ahí se anula esa devolución si se registró mal.
       and (not public.compra_sin_nada_que_pagar(c.id)
            or exists (select 1 from public.devoluciones_orden_compra x where x.orden_compra_id = c.id and x.anulado_en is null))
$f$),
      -- Pagada o facturada, contra lo que sí llegó y no contra el total de la OC (sección 2b). La
      -- que va con boleta, contra lo que se le debe: tampoco lo que se le devolvió y no repone.
      ('public.compras_con_boleta_por_pagar()',
       $f$coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) >= t.total) as base$f$,
       $f$coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) >= public.lo_que_se_debe_de_la_compra(c.id)) as base$f$),
      ('public.pago_que_cancela_la_compra(uuid,uuid)',
       'tot as (select public.total_orden_compra(p_compra) as v)',
       'tot as (select public.lo_que_se_debe_de_la_compra(p_compra) as v)'),
      ('public.situacion_de_pago_de_compra(uuid)',
       'cross join lateral (select public.total_orden_compra(c.id) as total) t',
       'cross join lateral (select public.lo_que_se_debe_de_la_compra(c.id) as total) t'),
      ('public.trazabilidad_de_compras()',
       $f$and (coalesce(pc.sin_completar, false) or pd.neto >= tt.total) then 'PAGADA'$f$,
       $f$and (coalesce(pc.sin_completar, false) or pd.neto >= public.lo_que_se_debe_de_la_compra(c.id)) then 'PAGADA'$f$),
      -- Pagada entera antes de saber que una parte no venía: el proveedor devuelve esa parte. Y
      -- la que se paga por partes ya no espera nada: pagadas sus boletas, está pagada.
      ('public.trazabilidad_de_compras()',
       $f$           -- Sin factura registrada que tome sus pagos directos: pagada si lo neto
$f$,
       $f$           when not c.con_factura and coalesce(pd.neto, 0) > 0 and public.pagado_por_lo_que_no_llego(c.id) > 0 then 'PAGADA_DE_MAS'
           -- Sin factura registrada que tome sus pagos directos: pagada si lo neto
$f$),
      ('public.trazabilidad_de_compras()',
       $f$           when not c.con_factura and coalesce(fa.registradas, 0) = 0 and fe.origen is null then 'POR_PAGAR'
$f$,
       $f$           when coalesce(fa.registradas, 0) = 0 and fe.origen is null and coalesce(pt.monto, 0) > 0 and coalesce(pt.pagado, 0) >= pt.monto
                and coalesce(fd.completa or fd.facturado >= fd.total - 1, false) then 'PAGADA'
           when not c.con_factura and coalesce(fa.registradas, 0) = 0 and fe.origen is null then 'POR_PAGAR'
$f$),
      ('public.compras_con_boleta_por_pagar()',
       $f$coalesce(pd.de_mas, 0)::numeric(14, 2) as de_mas,$f$,
       $f$greatest(coalesce(pd.de_mas, 0), public.pagado_por_lo_que_no_llego(c.id))::numeric(14, 2) as de_mas,$f$),
      -- Lo que falta facturar de la OC es sin lo que no llegó.
      ('public.compras_sin_factura()',
       $f$c.moneda, public.total_orden_compra(c.id),
$f$,
       $f$c.moneda, public.lo_que_se_paga_de_la_compra(c.id),
$f$),
      -- El tope del pago sigue siendo el total: si ya se le había pagado todo, se registra lo que salió.
      ('public.registrar_pago_compra(uuid,uuid,date,numeric,boolean,text,text,text,uuid,numeric)',
       'if v_pagado > 0 and (v_sin_completar or v_pagado >= v_total) then',
       'if v_pagado > 0 and (v_sin_completar or v_pagado >= public.lo_que_se_debe_de_la_compra(p_orden_compra)) then'),
      ('public.registrar_pago_compra(uuid,uuid,date,numeric,boolean,text,text,text,uuid,numeric)',
       'v_cancela := coalesce(p_cancela, false) or v_pagado + p_monto >= v_total;',
       'v_cancela := coalesce(p_cancela, false) or v_pagado + p_monto >= public.lo_que_se_debe_de_la_compra(p_orden_compra);'),
      ('public.registrar_pago_compra(uuid,uuid,date,numeric,boolean,text,text,text,uuid,numeric)',
       'coalesce(p_cancela, false) and v_pagado + p_monto < v_total,',
       'coalesce(p_cancela, false) and v_pagado + p_monto < public.lo_que_se_debe_de_la_compra(p_orden_compra),'),
      ('public.registrar_devolucion_compra(uuid,uuid,date,numeric,text,text,uuid,numeric,boolean)',
       'v_total := public.total_orden_compra(p_orden_compra);',
       'v_total := public.lo_que_se_debe_de_la_compra(p_orden_compra);'),
      ('public.devolucion_reembolsada(uuid)',
       'then greatest(public.total_orden_compra(c.id)',
       'then greatest(public.lo_que_se_paga_de_la_compra(c.id)'),
      -- De la cerrada que va por su boleta, pagado justo lo que se le debe, nadie la dio «por
      -- cancelada»: igual se dejó de pagarle lo devuelto.
      ('public.devolucion_reembolsada(uuid)',
       $f$                                              and exists (select 1 from public.pago_que_cancela_la_compra(c.id, null) x
                                                           where x.sin_completar)
$f$,
       $f$                                              and (exists (select 1 from public.pago_que_cancela_la_compra(c.id, null) x
                                                            where x.sin_completar)
                                                   or (not c.con_factura
                                                       and exists (select 1 from public.pagos_orden_compra x
                                                                    where x.orden_compra_id = c.id and x.anulado_en is null)
                                                       and not exists (select 1 from public.facturas_de_la_compra(c.id))
                                                       and exists (select 1 from public.orden_compra_material_detalles y
                                                                    where y.orden_compra_id = c.id and y.no_llega > 0)))
$f$),
      -- La nota de crédito dice si es por lo que no llegó (sección 2c).
      ('public.registrar_nota_credito(uuid,uuid,text,date,numeric,text,uuid,text,text)',
       $f$  if p_tipo is null or p_tipo not in ('DEVOLUCION', 'DESCUENTO') then
    raise exception 'Di si la nota es por lo que se devolvió o por un descuento.'$f$,
       $f$  if p_tipo is null or p_tipo not in ('DEVOLUCION', 'NO_LLEGO', 'DESCUENTO') then
    raise exception 'Di si la nota es por lo que se devolvió, por lo que no llegó o por un descuento.'$f$),
      ('public.registrar_nota_credito(uuid,uuid,text,date,numeric,text,uuid,text,text)',
       'Un descuento no va ligado a lo devuelto: elige «Por lo devuelto» o quita la devolución.',
       'Solo la nota por lo que se devolvió va ligada a una devolución: elige «Lo que se devolvió al proveedor» o quita la devolución.'),
      ('public.registrar_nota_credito(uuid,uuid,text,date,numeric,text,uuid,text,text)',
       'archivo_ruta, archivo_mime, archivo_tamano, registrado_por)',
       'archivo_ruta, archivo_mime, archivo_tamano, registrado_por, por_lo_que_no_llego)'),
      ('public.registrar_nota_credito(uuid,uuid,text,date,numeric,text,uuid,text,text)',
       $f$          p_tipo, p_devolucion, v_motivo, p_ruta, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);$f$,
       $f$          case when p_tipo = 'NO_LLEGO' then 'DEVOLUCION' else p_tipo end, p_devolucion, v_motivo, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo, p_tipo = 'NO_LLEGO');$f$),
      ('public.lo_que_falta_a_cuenta(uuid)',
       'v_total := public.total_orden_compra(p_compra);',
       'v_total := public.lo_que_se_paga_de_la_compra(p_compra);'),
      ('public.compras_con_factura_sin_registrar()',
       $f$     and not public.compra_facturada_entera(c.id)
$f$,
       $f$     and not public.compra_facturada_entera(c.id)
     and not public.compra_sin_nada_que_pagar(c.id)
     -- La que ya se facturó por lo que llegó, mientras no quede nada pagado a cuenta de más.
     and not (lf.libre <= 0.005 and public.compra_no_espera_factura(c.id))
$f$),
      ('public.compras_sin_factura()',
       $f$     where c.con_factura and c.aprobacion in ('NO_REQUERIDA', 'APROBADA')
$f$,
       $f$     where c.con_factura and c.aprobacion in ('NO_REQUERIDA', 'APROBADA')
       and not public.compra_sin_nada_que_pagar(c.id)
$f$),
      ('public.documentos_de_las_compras()',
       $f$     where c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
  ),$f$,
       $f$     where c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
       and not public.compra_sin_nada_que_pagar(c.id)
  ),$f$),
      ('public.codigo_interno_compras(text)',
       $f$select array_agg(i.estado::text) from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id$f$,
       $f$select array_agg(case when i.estado = 'OBSERVADO'
                                            then public.como_quedo_lo_observado(i.orden_compra_detalle_id, i.cantidad, i.cantidad_validada)
                                            else i.estado::text end)
                    from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id$f$),
      ('public.codigo_interno_compras(text)',
       $f$from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id),
                  '{}'::text[]),$f$,
       $f$from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id),
                  '{}'::text[]) || array_remove(array[public.como_se_cerro_la_compra(c.id)], null),$f$),
      -- La OC cerrada porque el proveedor no trajo todo no llegó a tiempo: sin esto,
      -- cerrar la atrasada le mejoraba el cumplimiento. Mientras todavía espera otro
      -- material y está en plazo, no se le cuenta nada.
      ('public.cumplimiento_de_proveedores(uuid[])',
       $f$                    where d.orden_compra_id = o.id and m.tipo = 'DEVOLUCION_PROVEEDOR') as devuelta
$f$,
       $f$                    where d.orden_compra_id = o.id and m.tipo = 'DEVOLUCION_PROVEEDOR') as devuelta,
           exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = o.id and d.no_llega > 0) as no_trajo_todo
$f$),
      ('public.cumplimiento_de_proveedores(uuid[])',
       $f$           false as devuelta
$f$,
       $f$           false as devuelta, false as no_trajo_todo
$f$),
      ('public.cumplimiento_de_proveedores(uuid[])',
       $f$             and (case when t.llego is null then$f$,
       $f$             and (case when t.no_trajo_todo and t.llego is not null then true
                       when t.llego is null then$f$),
      -- Y es del proveedor, aunque la última fecha corregida haya sido por causa nuestra.
      ('public.cumplimiento_de_proveedores(uuid[])',
       $f$           coalesce((select s.motivo in ('PAGO', 'TRANSPORTE', 'APROBACION')$f$,
       $f$           not (t.no_trajo_todo and t.llego is not null) and coalesce((select s.motivo in ('PAGO', 'TRANSPORTE', 'APROBACION')$f$),
      -- Almacén con la pantalla de antes: le dice por qué no entra, y no «lo pendiente (0)».
      ('public.registrar_recepcion_material(uuid,uuid,cantidad,text)',
       $f$  if p_cantidad > v_pendiente then
$f$,
       $f$  if p_cantidad > v_pendiente and exists (select 1 from public.orden_compra_material_detalles d
                                              where d.id = p_orden_compra_detalle_id and d.no_llega > 0) then
    raise exception 'Logística ya dijo que lo que falta de este material no va a llegar: recarga la pantalla. Si llegó de todas formas, avísale para que emita otra OC.'
      using errcode = 'check_violation';
  end if;
  if p_cantidad > v_pendiente then
$f$),
      -- El último paso del recorrido: la cerrada la cierra Logística, el día que lo dijo.
      ('public.recorrido_de_ordenes_compra(uuid[])',
       $f$    select o.id, 90, 'COMPLETA', 'HECHO', null, 'Almacén', o.completa_en, null, null
      from oc o where o.completa_en is not null and o.area_id is null$f$,
       $f$    select o.id, 90, 'COMPLETA', 'HECHO', null, case when y.cerrada_en is null then 'Almacén' else 'Logística' end,
           greatest(o.completa_en, y.cerrada_en), null, case when y.cerrada_en is not null then 'NO_LLEGO' end
      from oc o
      left join lateral (select max(z.no_llega_en) as cerrada_en from public.orden_compra_material_detalles z where z.orden_compra_id = o.id) y on true
     where o.completa_en is not null and o.area_id is null$f$)
    ) x(firma, vieja, nueva)
  loop
    v_def := replace(pg_get_functiondef(v.firma::regprocedure), E'\r', '');
    continue when position(v.nueva in v_def) > 0;
    if (char_length(v_def) - char_length(replace(v_def, v.vieja, ''))) / char_length(v.vieja) <> 1 then
      raise exception '% cambió: no tiene la frase que conoce el repositorio. Revisarla a mano antes de seguir.', v.firma;
    end if;
    execute replace(v_def, v.vieja, v.nueva);
  end loop;
end $$;
