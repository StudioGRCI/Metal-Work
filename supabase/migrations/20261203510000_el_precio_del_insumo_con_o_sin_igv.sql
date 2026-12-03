-- El precio del insumo se escribe como lo da el proveedor: con IGV o sin IGV.
--
-- Logística pone el precio unitario de cada insumo al emitir la orden de
-- compra. Hasta hoy tenía que ser sin IGV y con dos decimales. Casi todos los
-- proveedores cotizan con IGV, así que Logística dividía entre 1.18 a mano,
-- redondeaba, y el total de la OC ya no era el de la factura: 7 unidades a
-- S/ 25.00 con IGV son S/ 175.00, pero con el precio sin IGV redondeado a
-- 21.19 la OC decía S/ 175.03. Lo pidió Logística el 2026-12-03: más
-- decimales, y poder decir si el precio que escribe ya trae el IGV, para no
-- hacer la cuenta aparte.
--
-- Qué cambia:
--
-- 1. El precio unitario acepta hasta diez decimales (los que admite el valor
--    unitario de la factura electrónica), en la línea de la OC, en el kardex
--    que lo hereda al entrar al almacén y en la valorización del almacén.
--    Los importes siguen a dos decimales.
-- 2. Cada línea de la OC puede guardar su precio CON IGV (`precio_con_igv`),
--    tal como se escribió. El precio sin IGV —el que usan la aprobación, el
--    kardex y el costeo— lo saca la base: precio con IGV ÷ 1.18, a diez
--    decimales. Nadie lo calcula a mano.
-- 3. El total de la OC sale de una sola cuenta (`montos_de_compras`). La
--    línea escrita con IGV parte de lo que cobra el proveedor (cantidad ×
--    precio con IGV, a dos decimales) y de ahí baja a su base y su IGV; la
--    escrita sin IGV se calcula como siempre. `total_orden_compra`, que usan
--    Tesorería y Contabilidad, da exactamente lo de antes en toda OC que no
--    tenga líneas con IGV. La guarda de la OC pagada (`fn_compra_pagada_total_fijo`)
--    compara ese total, no el importe sin IGV de la línea que cambia.
-- 4. Sin factura (boleta) no hay IGV que separar: el precio es el final. Si
--    una OC pasa a «sin factura», el precio con IGV de sus líneas queda como
--    su precio final, y el total no se mueve. Si una de esas líneas ya entró
--    al almacén, la OC ya no se pasa a «sin factura»: el kardex la tiene con
--    su precio sin IGV.
-- 5. La valorización del almacén (el precio que fija Logística a lo que nunca
--    se compró por el sistema) ofrece lo mismo: con IGV, la base le quita el
--    18 % y guarda también el precio escrito.
--
-- Lo que no cambia: la regla de aprobación sigue mirando el monto sin IGV;
-- los ingresos que Almacén registra por su cuenta siguen con cuatro
-- decimales; la orden de servicio no se toca.
--
-- No cambia datos. Al 2026-12-03 producción tiene una sola OC, con dos
-- líneas, y ninguna queda con otro precio ni otro total: ampliar los
-- decimales no reescribe lo guardado. Las funciones de la versión de la
-- aplicación que está en el aire siguen aceptando lo que envía (precio sin
-- IGV), así que la migración entra antes de unir el PR sin romper nada.
--
-- Antes de reemplazar cada función se compara su texto con el que conoce el
-- repositorio, para no pisar un arreglo pegado a mano en producción.

do $guarda$
declare
  v record;
  v_md5 text;
begin
  for v in
    select * from (values
      ('public.total_orden_compra(uuid)', array['e2747ac218ef7f73f3a13f1eb96c4de8', '783089e5034a62fc284b58efb9ca947b', '7b0016d606f7d0944b60cfd6c0f81338']),
      ('public.emitir_compra_directa(uuid,uuid,text,text,jsonb,date,text,integer,text)', array['d2a9899dc64e60fa447ddad9069ce38a', '4d23cb1e472b6ab139cef4109ddc2d7a', '0e45fbb5f97ef5c1ab29052955d95be8']),
      ('public.emitir_compra_directa(uuid,uuid,text,text,jsonb,date,text,integer,text,boolean,text)', array['08913b4593574875f1d5a4b2b65e72fb', '97c6c259b7ab4d7482490a844d006cbd', '6250827354b24b26c0bd77628264e896']),
      ('public.emitir_compra_de_requerimientos(uuid,jsonb,uuid,text,date,text,integer,text,boolean)', array['d06f4a869e8f4ff6841f8e051c7416f1', '2567464fedc4435d7ada1937f77fb5ed', '2567464fedc4435d7ada1937f77fb5ed']),
      ('public.corregir_orden_compra(uuid,uuid,text,text,text,jsonb)', array['c65b4c4244f549d59a2da65ead49c895', '756887a14f408d3743d4c6efb62604b6', '756887a14f408d3743d4c6efb62604b6']),
      ('public.fijar_precio_compra_material(uuid,numeric)', array['c0956798afceaf6521f35c9129c75ef1', 'a3f5175fa07e3784cfd264a22419364c', 'a3f5175fa07e3784cfd264a22419364c']),
      ('public.valorizar_material(uuid,uuid,numeric,text,text)', array['28cf796f291de1b256bf4a9bbdf7daf4', '72e6d723960fd76b626d640e5c83931c', '72e6d723960fd76b626d640e5c83931c']),
      ('public.anular_orden_compra(uuid,text)', array['3948ec8789b8fcb40d7397f6dc957d0d', '225007b260104c0e6fd3c52a747dc2e7', '225007b260104c0e6fd3c52a747dc2e7']),
      ('public.rechazar_compra(uuid,text)', array['3e9faedd26a295fac0d12f699c4d7e38', '094bdfe925a5b26a1c73e10e0229aae5', '094bdfe925a5b26a1c73e10e0229aae5']),
      ('public.documentos_por_aprobar()', array['cb14cc5d9e5abb06e6470ee2c3f76d49', '66207748c6c993c3299eeb1a8b6916a8', '6ebac6b409ce8fd32e818bd621cfc08b', '6ebac6b409ce8fd32e818bd621cfc08b']),
      ('public.crear_compra_agrupada(uuid,text,text,jsonb,date,text,integer,text)', array['26e67ba9bf217a77e1d143a59d8e7292', '8941e08cbd2eda524dc37679532d5c55', 'b2b0cd6745f9200dfc3ff0183918f5e3']),
      ('public.emitir_compra_agrupada(uuid,uuid,text,jsonb,date,text,integer,text,boolean,text)', array['4e5e2e77363f61f4cc53328b7062c5c0', 'd1712ddeaf32ab1f1b65a54cb90f80ef', '8fa09d1a941a98e065d08631b8b0ac78']),
      ('public.fn_compra_pagada_total_fijo()', array['4711771d1aa0e06389df4e53349473ec', '2590de35d6fa6c9299a3ec8a4c9da989', '2f8474a71def9278dab0b7eef928796c']),
      ('public.fn_compra_con_partes_total()', array['b7ee02e524a6fa15c9edc1964e83da90', '35bc6dff458348085eb74765e36cee68', 'd8498eb926190ba91eac0b31e0b197c1'])
    ) as t(firma, conocidos)
  loop
    select md5(replace(p.prosrc, E'\r', '')) into v_md5
      from pg_proc p where p.oid = v.firma::regprocedure;
    if v_md5 <> all (v.conocidos) then
      raise exception '% cambió fuera del repositorio (md5 %): revisarla antes de reemplazarla.', v.firma, v_md5;
    end if;
  end loop;
end;
$guarda$;

-- ---------------------------------------------------------------------------
-- 1. Las columnas
-- ---------------------------------------------------------------------------

alter table public.orden_compra_material_detalles add column if not exists precio_con_igv numeric;
alter table public.valorizaciones_material add column if not exists precio_con_igv numeric;

-- Ampliar los decimales es cambiar el tipo de la columna, y Postgres no lo
-- deja mientras una vista o un disparador la nombren: se sueltan, se cambia
-- y se rehacen iguales. La vista vuelve con su `security_invoker` y sus
-- permisos; el disparador de la aprobación se rehace abajo. Solo corre la
-- primera vez (después el tipo ya no tiene tope).
do $tipos$
declare
  v_vista text;
begin
  if (select a.atttypmod from pg_attribute a
       where a.attrelid = 'public.orden_compra_material_detalles'::regclass and a.attname = 'precio_unitario') <> -1 then
    v_vista := pg_get_viewdef('public.v_compras_credito_sin_comprobante'::regclass);
    drop view public.v_compras_credito_sin_comprobante;
    drop trigger if exists trg_compra_evaluar_aprobacion on public.orden_compra_material_detalles;
    alter table public.orden_compra_material_detalles alter column precio_unitario type numeric;
    execute 'create view public.v_compras_credito_sin_comprobante with (security_invoker = true) as ' || v_vista;
    revoke all on public.v_compras_credito_sin_comprobante from public, anon;
    grant select on public.v_compras_credito_sin_comprobante to authenticated;
  end if;

  -- El kardex hereda el precio de la línea de la OC: con cuatro decimales,
  -- 7 × 21.1864 daba 148.30 en el costeo y la OC decía 148.31.
  if (select a.atttypmod from pg_attribute a
       where a.attrelid = 'public.movimientos_materiales'::regclass and a.attname = 'precio_unitario') <> -1 then
    v_vista := pg_get_viewdef('public.v_kardex_almacen'::regclass);
    drop view public.v_kardex_almacen;
    alter table public.movimientos_materiales alter column precio_unitario type numeric;
    execute 'create view public.v_kardex_almacen with (security_invoker = true) as ' || v_vista;
    revoke all on public.v_kardex_almacen from public, anon;
    grant select on public.v_kardex_almacen to authenticated;
  end if;

  if (select a.atttypmod from pg_attribute a
       where a.attrelid = 'public.valorizaciones_material'::regclass and a.attname = 'precio') <> -1 then
    alter table public.valorizaciones_material alter column precio type numeric;
  end if;
end;
$tipos$;

comment on column public.orden_compra_material_detalles.precio_unitario is
  'Precio unitario de compra SIN IGV, con hasta diez decimales. Si la línea se escribió con IGV (precio_con_igv), lo saca la base: precio con IGV ÷ 1.18.';
comment on column public.orden_compra_material_detalles.precio_con_igv is
  'El precio unitario CON IGV, tal como lo escribió Logística; vacío si lo escribió sin IGV o si la compra es sin factura. De él sale precio_unitario.';
comment on column public.valorizaciones_material.precio_con_igv is
  'El precio CON IGV que escribió Logística, si lo escribió así; `precio` guarda siempre el que valoriza el almacén, sin IGV.';

-- El precio lleva hasta diez decimales, y el precio con IGV manda sobre el
-- sin IGV: si está, el sin IGV es exactamente el suyo entre 1.18.
alter table public.orden_compra_material_detalles drop constraint if exists ck_compra_material_precio_decimales;
alter table public.orden_compra_material_detalles add constraint ck_compra_material_precio_decimales
  check (precio_unitario is null or precio_unitario = round(precio_unitario, 10));
alter table public.orden_compra_material_detalles drop constraint if exists ck_compra_material_precio_con_igv;
alter table public.orden_compra_material_detalles add constraint ck_compra_material_precio_con_igv
  check (precio_con_igv is null
         or (precio_con_igv >= 0 and precio_con_igv = round(precio_con_igv, 10)
             and precio_unitario is not null
             and precio_unitario = round(precio_con_igv::numeric(40, 20) / 1.18, 10)));

alter table public.valorizaciones_material drop constraint if exists valorizaciones_material_precio_decimales;
alter table public.valorizaciones_material add constraint valorizaciones_material_precio_decimales
  check (precio = round(precio, 10));
alter table public.valorizaciones_material drop constraint if exists valorizaciones_material_precio_con_igv;
alter table public.valorizaciones_material add constraint valorizaciones_material_precio_con_igv
  check (precio_con_igv is null
         or (precio_con_igv >= 0 and precio_con_igv = round(precio_con_igv, 10)
             and precio = round(precio_con_igv::numeric(40, 20) / 1.18, 10)));

-- ---------------------------------------------------------------------------
-- 2. La línea saca su precio sin IGV del precio con IGV
-- ---------------------------------------------------------------------------

-- Corre antes que `trg_compra_pagada_total_fijo` (los disparadores van por
-- orden alfabético), que ya necesita el precio sin IGV de la línea.
create or replace function public.fn_compra_linea_precio_con_igv()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  -- Quien cambia el precio sin IGV sin tocar el precio con IGV (la corrección
  -- de siempre, «Falta el precio») deja atrás el precio con IGV: ya no vale.
  if tg_op = 'UPDATE' and new.precio_con_igv is not distinct from old.precio_con_igv
     and new.precio_unitario is distinct from old.precio_unitario then
    new.precio_con_igv := null;
  end if;
  if new.precio_con_igv is not null then
    if (select c.con_factura from public.ordenes_compra_materiales c where c.id = new.orden_compra_id) then
      new.precio_unitario := round(new.precio_con_igv::numeric(40, 20) / 1.18, 10);
    else
      -- Sin factura no hay IGV que separar: el precio escrito es el final.
      new.precio_unitario := new.precio_con_igv;
      new.precio_con_igv := null;
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_compra_linea_precio_con_igv() from public, anon, authenticated;

create or replace trigger trg_compra_linea_precio_con_igv
  before insert or update on public.orden_compra_material_detalles
  for each row execute function public.fn_compra_linea_precio_con_igv();

-- La aprobación se vuelve a evaluar cuando cambia la cantidad o el precio. Se
-- suma el precio con IGV a la lista: un disparador `update of` mira las
-- columnas que nombra la sentencia, no las que cambia otro disparador.
drop trigger if exists trg_compra_evaluar_aprobacion on public.orden_compra_material_detalles;
create constraint trigger trg_compra_evaluar_aprobacion
  after insert or update of cantidad, precio_unitario, precio_con_igv on public.orden_compra_material_detalles
  deferrable initially deferred
  for each row execute function public.fn_compra_evaluar_aprobacion();

-- Si la OC pasa a «sin factura», el precio con IGV de sus líneas queda como
-- precio final: lo que se le paga al proveedor es lo mismo, y ya no hay IGV
-- que separar. Va `after update` a secas y decide adentro.
--
-- Menos cuando una de esas líneas ya entró al almacén: el kardex la tiene con
-- su precio sin IGV, y si la línea pasara a su precio con IGV la OC y el
-- kardex dirían dos precios para lo mismo. Es la misma regla que no deja
-- corregir el precio de lo recibido; va aquí para que valga por cualquier
-- camino que cambie el comprobante.
create or replace function public.fn_compra_sin_factura_precio_final()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if old.con_factura and not new.con_factura then
    if exists (select 1 from public.orden_compra_material_detalles d
                where d.orden_compra_id = new.id and d.precio_con_igv is not null
                  and exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = d.id)) then
      raise exception 'Una línea de la % ya entró al almacén con su precio sin IGV, y ese precio quedó en el kardex: la orden ya no se pasa a «sin factura».',
        public.nombre_de_oc(new.numero, new.referencia) using errcode = 'check_violation';
    end if;
    update public.orden_compra_material_detalles
       set precio_unitario = precio_con_igv, precio_con_igv = null
     where orden_compra_id = new.id and precio_con_igv is not null;
  end if;
  return null;
end;
$function$;

revoke all on function public.fn_compra_sin_factura_precio_final() from public, anon, authenticated;

create or replace trigger trg_compra_sin_factura_precio_final
  after update on public.ordenes_compra_materiales
  for each row execute function public.fn_compra_sin_factura_precio_final();

-- ---------------------------------------------------------------------------
-- 3. Una sola cuenta para el subtotal, el IGV y el total de la OC
-- ---------------------------------------------------------------------------

-- La guarda de la OC pagada (`fn_compra_pagada_total_fijo`, más abajo) repite
-- esta cuenta con la línea como va a quedar: si una cambia, cambia la otra.
--
-- Lee con los permisos de quien llama: la usan las pantallas que ya leen las
-- líneas de la OC (la orden, su PDF, la aprobación). Tesorería y Contabilidad
-- reciben el total por sus propias funciones, vía `total_orden_compra`.
create or replace function public.montos_de_compras(p_ids uuid[])
 returns table (compra uuid, subtotal numeric, igv numeric, total numeric)
 language plpgsql
 stable
 set search_path to 'public'
 rows 50
as $function$
begin
  return query
  select c.id,
         -- A dos decimales con `round`, sin tope de cifras: con el tope, una OC
         -- escrita por error con un monto enorme tumbaba la lista de todas.
         round(s.base_sin + s.base_con, 2),
         round(case when c.con_factura then round(s.base_sin * 0.18, 2) + s.total_con - s.base_con else 0 end, 2),
         round(s.base_sin + case when c.con_factura then round(s.base_sin * 0.18, 2) + s.total_con else s.base_con end, 2)
    from public.ordenes_compra_materiales c
    cross join lateral (
      select
        -- La línea escrita sin IGV: su importe, y el IGV se saca del subtotal de todas.
        coalesce(sum(round(d.cantidad::numeric * coalesce(d.precio_unitario, 0), 2))
                   filter (where not (c.con_factura and d.precio_con_igv is not null)), 0) as base_sin,
        -- La escrita con IGV parte de lo que cobra el proveedor y baja a su base.
        coalesce(sum(round(d.cantidad::numeric * d.precio_con_igv, 2))
                   filter (where c.con_factura and d.precio_con_igv is not null), 0) as total_con,
        coalesce(sum(round(round(d.cantidad::numeric * d.precio_con_igv, 2) / 1.18, 2))
                   filter (where c.con_factura and d.precio_con_igv is not null), 0) as base_con
        from public.orden_compra_material_detalles d
       where d.orden_compra_id = c.id) s
   where c.id = any (p_ids);
end;
$function$;

revoke all on function public.montos_de_compras(uuid[]) from public, anon;
grant execute on function public.montos_de_compras(uuid[]) to authenticated;

comment on function public.montos_de_compras(uuid[]) is
  'Subtotal sin IGV, IGV y total de cada OC, a dos decimales. La línea escrita con IGV parte de cantidad × precio con IGV; la escrita sin IGV, de su importe, y su IGV sale del subtotal. Sin factura no hay IGV.';

create or replace function public.total_orden_compra(p_compra uuid)
 returns numeric
 language plpgsql
 stable
 set search_path to 'public'
as $function$
begin
  -- La cuenta vive en `montos_de_compras` (20261203510000): una sola para la
  -- pantalla, el PDF, Tesorería y Contabilidad.
  return (select m.total from public.montos_de_compras(array[p_compra]) m);
end;
$function$;

-- Tesorería ve en «Compras a crédito sin comprobante» lo que va a pagar: el
-- total con IGV de la misma cuenta, no una suma propia. La vista sumaba
-- cantidad × precio sin IGV, y con la línea escrita con IGV esa suma ya no
-- es la de la factura. Lo demás de la vista queda como estaba.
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
            else (select m.total from public.montos_de_compras(array[c.id]) m)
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
  group by c.id, r.orden_id, o.numero;

revoke all on public.v_compras_credito_sin_comprobante from public, anon;
grant select on public.v_compras_credito_sin_comprobante to authenticated;

-- Con un pago de Tesorería, el total de la OC puede bajar pero no subir. La
-- guarda comparaba el importe sin IGV de la línea que cambia: con el precio
-- escrito con IGV, ese importe puede quedar igual mientras el total sube un
-- céntimo (7 × 25.00 = 175.00; 7 × 25.001 = 175.01, y los dos dan 148.31 sin
-- IGV). Ahora compara el total de la OC, antes y después, y con ese mismo
-- total mira que no baje de lo pagado.

create or replace function public.fn_compra_pagada_total_fijo()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_compra  uuid;
  v_nombre  text;
  v_moneda  text;
  v_antes   numeric;
  v_despues numeric;
  v_total   numeric;
  v_neto    numeric;
  v_mon     text;
  v_factura boolean;
begin
  if tg_op = 'UPDATE' and (new.orden_compra_id, new.cantidad, new.precio_unitario, new.precio_con_igv)
                          is not distinct from (old.orden_compra_id, old.cantidad, old.precio_unitario, old.precio_con_igv) then
    return new;
  end if;
  foreach v_compra in array case tg_op when 'INSERT' then array[new.orden_compra_id]
                                       when 'DELETE' then array[old.orden_compra_id]
                                       else array[new.orden_compra_id, old.orden_compra_id] end loop
    continue when not exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = v_compra and p.anulado_en is null);
    continue when current_setting('metalwork.anulando_oc', true) = v_compra::text;
    select public.nombre_de_oc(c.numero, c.referencia), c.moneda, c.con_factura into v_nombre, v_moneda, v_factura
      from public.ordenes_compra_materiales c where c.id = v_compra;
    -- El total de la OC antes y después de este cambio (20261203510000). Se
    -- compara el total y no el importe sin IGV de la línea: la línea escrita
    -- con IGV pesa por lo que cobra el proveedor, y mirando solo su importe el
    -- total de una OC pagada podía subir un céntimo sin que esto lo viera. El
    -- de antes lo da `total_orden_compra`, que aquí todavía ve la línea como
    -- estaba; el de después es la misma cuenta de `montos_de_compras`, con la
    -- línea como va a quedar.
    -- La misma cuenta que `montos_de_compras` (sección 3 de esta migración):
    -- si una cambia, cambia la otra. El check 543 las compara con líneas con y
    -- sin IGV.
    v_antes := coalesce(public.total_orden_compra(v_compra), 0);
    select s.base_sin + case when v_factura then round(s.base_sin * 0.18, 2) + s.total_con else 0 end
      into v_despues
      from (select coalesce(sum(round(x.cantidad::numeric * coalesce(x.precio_unitario, 0), 2))
                              filter (where not (v_factura and x.precio_con_igv is not null)), 0) as base_sin,
                   coalesce(sum(round(x.cantidad::numeric * x.precio_con_igv, 2))
                              filter (where v_factura and x.precio_con_igv is not null), 0) as total_con
              from (select d.cantidad, d.precio_unitario, d.precio_con_igv
                      from public.orden_compra_material_detalles d
                     where d.orden_compra_id = v_compra and (tg_op = 'INSERT' or d.id <> old.id)
                    union all
                    select new.cantidad, new.precio_unitario, new.precio_con_igv
                     where tg_op <> 'DELETE' and new.orden_compra_id = v_compra) x) s;
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.orden_compra_id is distinct from old.orden_compra_id) or v_despues > v_antes then
      raise exception 'Tesorería ya le registró un pago a la %: su total puede bajar, pero no subir. Si ese pago no salió o se registró mal, Tesorería lo anula primero, con su motivo.',
        v_nombre using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.facturas_de_la_compra(v_compra))
       or exists (select 1 from public.comprobante_en_camino(v_compra) e where e.origen is not null) then
      raise exception 'Tesorería ya le registró un pago a la % y el proveedor ya entregó su factura: su total no cambia, lo dice la factura. Si ese pago no salió o se registró mal, Tesorería lo anula primero, con su motivo.',
        v_nombre using errcode = 'check_violation';
    end if;
    v_total := v_despues;
    v_neto := coalesce((select sum(p.monto) from public.pagos_orden_compra p where p.orden_compra_id = v_compra and p.anulado_en is null), 0)
            - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d where d.orden_compra_id = v_compra and d.anulado_en is null), 0);
    if v_neto <= 0 and v_total <= 0 then
      raise exception 'El proveedor le devolvió a Tesorería todo lo pagado por la %: su total puede bajar, pero no a cero.',
        v_nombre using errcode = 'check_violation';
    end if;
    if v_total < v_neto then
      v_mon := case when v_moneda = 'USD' then 'US$ ' else 'S/ ' end;
      raise exception 'Tesorería ya le pagó % a la %: su total no baja de eso. Si el proveedor cobró de más o entregó menos, Tesorería registra primero lo que devuelva y después se corrige la OC.',
        v_mon || to_char(v_neto, 'FM999G999G990D00'), v_nombre using errcode = 'check_violation';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;

-- Su hermana, la que no deja que el total baje de las boletas de una parte, se
-- saltaba el cambio que solo toca el precio con IGV.

create or replace function public.fn_compra_con_partes_total()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_compra uuid;
  v_partes numeric;
  v_oc     record;
begin
  -- El precio con IGV también mueve el total (20261203510000): pasar una línea
  -- de 21.1864406780 sin IGV a 25.00 con IGV deja igual el precio sin IGV.
  if tg_op = 'UPDATE' and (new.orden_compra_id, new.cantidad, new.precio_unitario, new.precio_con_igv)
                          is not distinct from (old.orden_compra_id, old.cantidad, old.precio_unitario, old.precio_con_igv) then
    return null;
  end if;
  foreach v_compra in array case tg_op when 'INSERT' then array[new.orden_compra_id]
                                       when 'DELETE' then array[old.orden_compra_id]
                                       else array[new.orden_compra_id, old.orden_compra_id] end loop
    select x.monto into v_partes from public.partes_con_boleta_de_la_compra(v_compra) x;
    continue when coalesce(v_partes, 0) = 0;
    -- Después de la fila, el total ya trae el cambio con su IGV: no se recalcula aparte.
    if public.total_orden_compra(v_compra) < v_partes + 1 then
      select public.nombre_de_oc(c.numero, c.referencia) as nombre, c.moneda into v_oc
        from public.ordenes_compra_materiales c where c.id = v_compra;
      raise exception 'Las boletas de una parte de la % suman %: su total no baja de eso y tiene que quedar algo para la factura. Si la boleta estaba mal, Logística la anula primero, con su motivo.',
        v_oc.nombre, case when v_oc.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_partes, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
  end loop;
  return null;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Emitir la orden: cada línea dice si su precio trae el IGV
-- ---------------------------------------------------------------------------

create or replace function public.emitir_compra_directa(p_id uuid, p_proveedor_id uuid, p_referencia text, p_motivo text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_proveedor public.proveedores%rowtype;
  v_actual    public.ordenes_compra_materiales%rowtype;
  v_linea     record;
  v_numero    text;
begin
  perform public.exigir_permiso('compras.crear');
  if p_id is null or jsonb_typeof(p_detalles) is distinct from 'array' then
    raise exception 'Completa el proveedor y las líneas de la compra.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 5 and 500 then
    raise exception 'Cuenta por qué se compra sin requerimiento (de 5 a 500 caracteres): Gerencia lo lee al aprobar.'
      using errcode = 'check_violation';
  end if;
  if nullif(btrim(p_referencia), '') is not null and char_length(btrim(p_referencia)) not between 2 and 100 then
    raise exception 'La referencia del proveedor va de 2 a 100 caracteres.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_detalles) not between 1 and 100 then
    raise exception 'La compra lleva entre una y cien líneas.' using errcode = 'check_violation';
  end if;
  if p_condicion is null or p_condicion not in ('CONTADO', 'CREDITO') or p_dias is null or p_dias not between 0 and 365
     or (p_condicion = 'CONTADO' and p_dias <> 0) or (p_condicion = 'CREDITO' and p_dias = 0)
     or p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Indica la moneda y el plazo de pago válidos.' using errcode = 'check_violation';
  end if;
  if (select count(distinct x.material_id) from jsonb_to_recordset(p_detalles) x(material_id uuid)) <> jsonb_array_length(p_detalles) then
    raise exception 'No repitas un material en la misma compra: suma las cantidades en una línea.' using errcode = 'check_violation';
  end if;

  select * into v_proveedor from public.proveedores where id = p_proveedor_id;
  if not found then
    raise exception 'Elige un proveedor del padrón.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.ordenes_compra_materiales where id = p_id;
  if found then
    if v_actual.creado_por is distinct from public.usuario_actual() then
      raise exception 'Esta compra ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    -- Un reintento de la misma compra devuelve la misma compra. Con algo
    -- cambiado ya no es el mismo envío: el primero quedó y lo nuevo no se guarda.
    if v_actual.origen = 'DIRECTA'
       and v_actual.proveedor_id = p_proveedor_id and v_actual.motivo = btrim(p_motivo)
       and v_actual.referencia = coalesce(nullif(btrim(p_referencia), ''), v_actual.numero)
       and v_actual.fecha_estimada is not distinct from p_fecha and v_actual.condicion_pago = p_condicion
       and v_actual.dias_credito = p_dias and v_actual.moneda = p_moneda
       -- El precio se compara como se escribió: con IGV o sin IGV (20261203510000).
       and (select jsonb_agg(jsonb_build_object('m', d.material_id, 'c', d.cantidad,
                                                'p', coalesce(d.precio_con_igv, d.precio_unitario),
                                                'i', d.precio_con_igv is not null) order by d.material_id)
              from public.orden_compra_material_detalles d where d.orden_compra_id = p_id)
         = (select jsonb_agg(jsonb_build_object('m', x.material_id, 'c', x.cantidad, 'p', x.precio,
                                                'i', coalesce(x.con_igv, false)) order by x.material_id)
              from jsonb_to_recordset(p_detalles) x(material_id uuid, cantidad numeric, precio numeric, con_igv boolean)) then
      return p_id;
    end if;
    raise exception 'Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
      coalesce(' como ' || v_actual.numero, '');
  end if;
  if not v_proveedor.activo then
    raise exception 'El proveedor % está dado de baja. Reactívalo en Proveedores o elige otro.', v_proveedor.razon_social;
  end if;
  -- El precio lleva hasta diez decimales, los del valor unitario de la factura electrónica (20261203510000).
  for v_linea in select * from jsonb_to_recordset(p_detalles) x(material_id uuid, cantidad numeric, precio numeric) loop
    if v_linea.material_id is null or v_linea.cantidad is null or v_linea.cantidad <= 0 or v_linea.cantidad <> round(v_linea.cantidad, 3)
       or v_linea.precio is null or v_linea.precio < 0 or v_linea.precio > 999999999
       or v_linea.precio <> round(v_linea.precio, 10) then
      raise exception 'Cada línea necesita material, cantidad y precio unitario válidos (el precio, con hasta diez decimales).'
        using errcode = 'check_violation';
    end if;
  end loop;

  v_numero := public.siguiente_correlativo('ORDEN_COMPRA', '001', null);
  insert into public.ordenes_compra_materiales
    (id, requerimiento_id, origen, numero, proveedor, proveedor_id, referencia, motivo,
     fecha_estimada, creado_por, condicion_pago, dias_credito, moneda)
  values
    (p_id, null, 'DIRECTA', v_numero, v_proveedor.razon_social, p_proveedor_id,
     coalesce(nullif(btrim(p_referencia), ''), v_numero), btrim(p_motivo),
     p_fecha, public.usuario_actual(), p_condicion, p_dias, p_moneda);
  -- El precio escrito con IGV se guarda como se escribió, y la línea saca de él
  -- su precio sin IGV al guardarse (fn_compra_linea_precio_con_igv).
  insert into public.orden_compra_material_detalles (orden_compra_id, material_id, cantidad, precio_unitario, precio_con_igv)
  select p_id, x.material_id, x.cantidad, x.precio, case when coalesce(x.con_igv, false) then x.precio end
    from jsonb_to_recordset(p_detalles) x(material_id uuid, cantidad numeric, precio numeric, con_igv boolean)
   order by x.material_id;
  return p_id;
end;
$function$;

create or replace function public.emitir_compra_directa(p_id uuid, p_proveedor_id uuid, p_referencia text, p_motivo text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean, p_codigo_interno text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.exigir_permiso('compras.crear');
  perform public.validar_datos_de_compra(p_con_factura, p_codigo_interno);
  -- Un reintento con el comprobante o el código cambiados ya no es el mismo
  -- envío: antes se cambiaban en la orden que ya había quedado, sin decirlo.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists (select 1 from public.ordenes_compra_materiales c
              where c.id = p_id and c.creado_por = public.usuario_actual()
                and (c.con_factura is distinct from p_con_factura
                     or (c.codigo_interno is not null and c.codigo_interno is distinct from btrim(p_codigo_interno)))) then
    raise exception 'Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
      coalesce(' como ' || (select c.numero from public.ordenes_compra_materiales c where c.id = p_id), '');
  end if;
  -- Sin factura no hay IGV que separar: el precio de cada línea es el final (20261203510000).
  if not p_con_factura and jsonb_typeof(p_detalles) = 'array' then
    p_detalles := coalesce((select jsonb_agg(case when jsonb_typeof(x) = 'object' then x - 'con_igv' else x end)
                              from jsonb_array_elements(p_detalles) x), '[]'::jsonb);
  end if;
  perform public.emitir_compra_directa(p_id, p_proveedor_id, p_referencia, p_motivo, p_detalles,
                                       p_fecha, p_condicion, p_dias, p_moneda);
  update public.ordenes_compra_materiales
     set con_factura = p_con_factura, codigo_interno = btrim(p_codigo_interno)
   where id = p_id
     and (con_factura is distinct from p_con_factura or codigo_interno is distinct from btrim(p_codigo_interno));
  return p_id;
end;
$function$;

create or replace function public.emitir_compra_de_requerimientos(p_id uuid, p_lineas jsonb, p_proveedor_id uuid, p_referencia text, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_insumos  uuid[];
  v_tipos    text[];
  v_codigos  text[];
  v_malo     text;
  v_rqs      integer;
  v_motivo   text;
  v_codigo   text;
  v_numero   text;
  v_n        integer;
  v_rq       record;
begin
  perform public.exigir_permiso('compras.crear');
  if p_id is null or p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or jsonb_array_length(p_lineas) not between 1 and 100 then
    raise exception 'Marca los insumos que compra esta orden: de uno a cien materiales.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x
              where jsonb_typeof(x) <> 'object' or jsonb_typeof(x->'insumos') is distinct from 'array'
                 or jsonb_array_length(x->'insumos') = 0
                 or coalesce(x->>'material_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Cada material de la orden cubre al menos un insumo de un requerimiento. Vuelve a cargar la pantalla.'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i
              where jsonb_typeof(i) <> 'string'
                 or (i #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'No se reconocieron los insumos marcados. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select array_agg((i #>> '{}')::uuid) into v_insumos
    from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i;
  if cardinality(v_insumos) > 300 then
    raise exception 'Una orden cubre hasta 300 insumos.' using errcode = 'check_violation';
  end if;
  if cardinality(v_insumos) <> (select count(distinct u) from unnest(v_insumos) u) then
    raise exception 'Un insumo va en una sola línea de la orden.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.requerimiento_lineas where id = any (v_insumos)) <> cardinality(v_insumos) then
    raise exception 'Alguno de los insumos marcados ya no está. Recarga la pantalla.' using errcode = 'check_violation';
  end if;

  -- Los RQ se bloquean en orden, para que dos órdenes a la vez no se crucen.
  perform 1 from public.requerimientos r
   where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where l.id = any (v_insumos))
   order by r.id
     for update;

  -- Un tipo por orden, y lo compra quien le toca.
  select array_agg(distinct r.tipo) into v_tipos
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos);
  if cardinality(v_tipos) > 1 then
    raise exception 'Una orden junta insumos de requerimientos del mismo tipo: los de operación en una y los de Administración en otra.'
      using errcode = 'check_violation';
  end if;
  perform public.rq_exigir(v_tipos[1], 'COMPRAR');

  -- Cada RQ, revisado por Almacén y todavía abierto.
  select string_agg(distinct r.numero, ', ') into v_malo
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos) and r.estado = 'POR_ATENDER';
  if v_malo is not null then
    raise exception 'Almacén todavía no revisó el stock de %: la orden se genera con lo que falte.', v_malo
      using errcode = 'check_violation';
  end if;
  select string_agg(distinct r.numero || ' (' || lower(replace(r.estado, '_', ' ')) || ')', ', ') into v_malo
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos) and r.estado not in ('SIN_STOCK', 'EN_ATENCION');
  if v_malo is not null then
    raise exception 'Ya no se compra para %: desmarca sus insumos.', v_malo using errcode = 'check_violation';
  end if;

  -- Lo que Almacén tiene completo no se compra.
  select string_agg(format('el %s del %s', l.item, r.numero), ', ' order by r.numero, l.item) into v_malo
    from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where l.id = any (v_insumos) and l.cantidad_en_stock is not null and l.cantidad_en_stock >= l.cantidad;
  if v_malo is not null then
    raise exception 'Almacén ya tiene completo %: no se compra. Desmárcalo.', v_malo using errcode = 'check_violation';
  end if;

  -- Un insumo que ya tiene su compra viva no se pisa; si esa compra se rechazó, queda libre.
  select string_agg(format('el %s del %s, en la %s', l.item, r.numero, public.nombre_de_oc(c.numero, c.referencia)), '; '
                    order by r.numero, l.item) into v_malo
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
    join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
   where l.id = any (v_insumos) and c.aprobacion not in ('RECHAZADA', 'ANULADA') and c.id <> p_id;
  if v_malo is not null then
    raise exception 'Ya va en otra compra: %. Desmárcalo o espera a que Gerencia la rechace o la anule.', v_malo
      using errcode = 'check_violation';
  end if;

  -- El motivo dice qué RQ atiende; el código es el de los RQ si es uno solo.
  select count(distinct r.id),
         array_agg(distinct public.normalizar_codigo_interno(r.codigo_interno))
    into v_rqs, v_codigos
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos);
  if v_rqs = 1 then
    select 'Atiende el requerimiento ' || r.numero || ' de ' || coalesce(a.nombre, 'el área') || ': ' || r.justificacion,
           btrim(r.codigo_interno)
      into v_motivo, v_codigo
      from public.requerimientos r
      left join public.areas a on a.id = r.area_id
     where r.id = (select l.requerimiento_id from public.requerimiento_lineas l where l.id = v_insumos[1]);
  else
    select 'Atiende los requerimientos ' || string_agg(x.numero || ' (' || x.area || ')', ', ' order by x.numero) || '.',
           min(x.codigo)
      into v_motivo, v_codigo
      from (select distinct r.numero, coalesce(a.nombre, 'sin área') as area, btrim(r.codigo_interno) as codigo
              from public.requerimientos r
              join public.requerimiento_lineas l on l.requerimiento_id = r.id
              left join public.areas a on a.id = r.area_id
             where l.id = any (v_insumos)) x;
  end if;

  -- La OC es una directa más: Gerencia la aprueba y el conductor la recoge.
  perform public.emitir_compra_directa(
    p_id, p_proveedor_id, p_referencia, left(v_motivo, 500),
    (select jsonb_agg(jsonb_build_object('material_id', x->>'material_id', 'cantidad', x->'cantidad', 'precio', x->'precio',
                                         'con_igv', x->'con_igv'))
       from jsonb_array_elements(p_lineas) x),
    p_fecha, p_condicion, p_dias, p_moneda, p_con_factura, v_codigo);
  -- Con insumos de varios códigos, la orden no tiene uno propio: es el de cada insumo.
  if cardinality(v_codigos) > 1 then
    update public.ordenes_compra_materiales set codigo_interno = null where id = p_id and codigo_interno is not null;
  end if;
  select numero into v_numero from public.ordenes_compra_materiales where id = p_id;

  -- Cada insumo, a la línea de su material.
  update public.requerimiento_lineas l
     set orden_compra_id = p_id, orden_compra_detalle_id = d.id,
         atendida_en = now(), atendida_por = public.usuario_actual()
    from (select (i #>> '{}')::uuid as insumo, (x->>'material_id')::uuid as material
            from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i) s
    join public.orden_compra_material_detalles d
      on d.orden_compra_id = p_id and d.material_id = s.material and d.requerimiento_detalle_id is null
   where l.id = s.insumo;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_insumos) then
    raise exception 'No se pudieron enlazar todos los insumos a la orden. Recarga la pantalla.' using errcode = 'check_violation';
  end if;

  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).
  for v_rq in
    select distinct r.id from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
     where l.id = any (v_insumos) and r.estado = 'SIN_STOCK'
  loop
    perform public.rq_marcar_en_atencion(v_rq.id, 'Orden ' || coalesce(v_numero, ''));
  end loop;
  return p_id;
end;
$function$;

-- La orden de compra que Logística arma desde los materiales de una OT.

create or replace function public.crear_compra_agrupada(p_id uuid, p_proveedor text, p_referencia text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_ancla uuid; v_actual public.ordenes_compra_materiales%rowtype; v_linea record; v_req uuid;
begin
 perform public.exigir_permiso('compras.crear');
 if p_id is null or length(btrim(coalesce(p_proveedor,''))) not between 2 and 160
 or length(btrim(coalesce(p_referencia,''))) not between 2 and 100
 or jsonb_typeof(p_detalles) is distinct from 'array' then raise exception 'Completa proveedor, referencia y líneas de compra.'; end if;
 if jsonb_array_length(p_detalles) not between 1 and 100 then raise exception 'Selecciona entre una y cien líneas.'; end if;
 if p_condicion is null or p_condicion not in('CONTADO','CREDITO') or p_dias is null or p_dias not between 0 and 365
 or (p_condicion='CONTADO' and p_dias<>0) or (p_condicion='CREDITO' and p_dias=0)
 or p_moneda is null or p_moneda not in('PEN','USD') then raise exception 'Indica la moneda y el plazo de pago válidos.'; end if;
 if (select count(distinct x.id) from jsonb_to_recordset(p_detalles) x(id uuid,cantidad numeric,precio numeric))<>jsonb_array_length(p_detalles)
 then raise exception 'No repitas un material de la misma solicitud.'; end if;
 -- Serializa los reintentos antes de consultar cabecera y las líneas en orden.
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into v_actual from public.ordenes_compra_materiales where id=p_id;
 if found then
   if v_actual.creado_por is distinct from public.usuario_actual() then
     raise exception 'Esta compra ya existe con otros datos. Recarga antes de intentar de nuevo.';
   end if;
   -- Con algo cambiado ya no es el mismo envío: el primero quedó y lo nuevo no se guarda.
   if v_actual.proveedor=btrim(p_proveedor) and v_actual.referencia=btrim(p_referencia)
   and v_actual.fecha_estimada is not distinct from p_fecha and v_actual.condicion_pago=p_condicion and v_actual.dias_credito=p_dias and v_actual.moneda=p_moneda
   -- El precio se compara como se escribió: con IGV o sin IGV (20261203510000).
   and (select jsonb_agg(jsonb_build_object('id',d.requerimiento_detalle_id,'cantidad',d.cantidad,'precio',coalesce(d.precio_con_igv,d.precio_unitario),'con_igv',d.precio_con_igv is not null) order by d.requerimiento_detalle_id) from public.orden_compra_material_detalles d where d.orden_compra_id=p_id)
     =(select jsonb_agg(jsonb_build_object('id',x.id,'cantidad',x.cantidad,'precio',x.precio,'con_igv',coalesce(x.con_igv,false)) order by x.id) from jsonb_to_recordset(p_detalles) x(id uuid,cantidad numeric,precio numeric,con_igv boolean))
   then return p_id; end if;
   raise exception 'Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
      coalesce(' como ' || (select c.numero from public.ordenes_compra_materiales c where c.id = p_id), '');
 end if;
 for v_linea in select * from jsonb_to_recordset(p_detalles) x(id uuid,cantidad numeric,precio numeric) order by id loop
   if v_linea.cantidad is null or v_linea.cantidad<=0 or v_linea.cantidad<>round(v_linea.cantidad,3)
   -- El precio lleva hasta diez decimales, los del valor unitario de la factura electrónica (20261203510000).
   or v_linea.precio is null or v_linea.precio<0 or v_linea.precio>999999999 or v_linea.precio<>round(v_linea.precio,10)
   then raise exception 'Cada línea necesita cantidad y precio unitario válidos (el precio, con hasta diez decimales).'; end if;
   select d.requerimiento_id into v_req from public.requerimiento_material_detalles d join public.requerimientos_materiales r on r.id=d.requerimiento_id
   where d.id=v_linea.id and public.puede_ver_area_material(r.area_destino) for update of d;
   if not found then raise exception 'La solicitud no está disponible para tu perfil.'; end if;
   v_ancla:=coalesce(v_ancla,v_req);
 end loop;
 insert into public.ordenes_compra_materiales(id,requerimiento_id,proveedor,referencia,fecha_estimada,creado_por,condicion_pago,dias_credito,moneda)
 values(p_id,v_ancla,btrim(p_proveedor),btrim(p_referencia),p_fecha,public.usuario_actual(),p_condicion,p_dias,p_moneda);
 -- El precio escrito con IGV se guarda como se escribió, y la línea saca de él
 -- su precio sin IGV al guardarse (fn_compra_linea_precio_con_igv).
 insert into public.orden_compra_material_detalles(orden_compra_id,requerimiento_id,requerimiento_detalle_id,cantidad,precio_unitario,precio_con_igv)
 select p_id,d.requerimiento_id,x.id,x.cantidad,x.precio,case when coalesce(x.con_igv,false) then x.precio end
 from jsonb_to_recordset(p_detalles) x(id uuid,cantidad numeric,precio numeric,con_igv boolean)
 join public.requerimiento_material_detalles d on d.id=x.id order by x.id;
 return p_id;
end $function$;

create or replace function public.emitir_compra_agrupada(p_id uuid, p_proveedor_id uuid, p_referencia text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean, p_codigo_interno text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.exigir_permiso('compras.crear');
  perform public.validar_datos_de_compra(p_con_factura, p_codigo_interno);
  -- Un reintento con el comprobante o el código cambiados ya no es el mismo
  -- envío: antes se cambiaban en la orden que ya había quedado, sin decirlo.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists (select 1 from public.ordenes_compra_materiales c
              where c.id = p_id and c.creado_por = public.usuario_actual()
                and (c.con_factura is distinct from p_con_factura
                     or (c.codigo_interno is not null and c.codigo_interno is distinct from btrim(p_codigo_interno)))) then
    raise exception 'Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
      coalesce(' como ' || (select c.numero from public.ordenes_compra_materiales c where c.id = p_id), '');
  end if;
  -- Sin factura no hay IGV que separar: el precio de cada línea es el final (20261203510000).
  if not p_con_factura and jsonb_typeof(p_detalles) = 'array' then
    p_detalles := coalesce((select jsonb_agg(case when jsonb_typeof(x) = 'object' then x - 'con_igv' else x end)
                              from jsonb_array_elements(p_detalles) x), '[]'::jsonb);
  end if;
  perform public.emitir_compra_agrupada(p_id, p_proveedor_id, p_referencia, p_detalles,
                                        p_fecha, p_condicion, p_dias, p_moneda);
  update public.ordenes_compra_materiales
     set con_factura = p_con_factura, codigo_interno = btrim(p_codigo_interno)
   where id = p_id
     and (con_factura is distinct from p_con_factura or codigo_interno is distinct from btrim(p_codigo_interno));
  return p_id;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Corregir la orden y ponerle el precio que faltaba
-- ---------------------------------------------------------------------------

create or replace function public.corregir_orden_compra(p_correccion uuid, p_id uuid, p_motivo text, p_justificante text, p_nombre text, p_cambios jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_oc      public.ordenes_compra_materiales%rowtype;
  v_antes   jsonb;
  v_despues jsonb;
  v_x       jsonb;
  v_det     public.orden_compra_material_detalles%rowtype;
  v_cant    numeric;
  v_precio  numeric;
  v_con_igv boolean;
  v_factura boolean;
  v_codigo  text;
  v_tiene_precio boolean;
  v_por_insumo boolean;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_oc from public.ordenes_compra_materiales where id = p_id for update;
  if not found then raise exception 'La compra no existe.'; end if;
  if exists (select 1 from public.correcciones where id = p_correccion and documento_id = p_id) then
    -- El mismo envío repetido (la respuesta se perdió) se reconoce por todo lo
    -- que dice: el justificante, quién corrige, el motivo y los cambios. Otro
    -- envío con el mismo id (otro archivo, otro motivo, otros datos) no.
    if exists (select 1 from public.correcciones
                where id = p_correccion and documento_id = p_id
                  and justificante_ruta = p_justificante and corregido_por = public.usuario_actual()
                  and huella_del_envio = public.huella_del_envio_de_correccion(p_motivo, p_cambios)) then
      return p_id;
    end if;
    raise exception 'Esta corrección ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  perform set_config('metalwork.envio_correccion', public.huella_del_envio_de_correccion(p_motivo, p_cambios), true);
  if v_oc.aprobacion = 'RECHAZADA' then
    raise exception 'La % está rechazada: no se corrige. Genera otra.', public.nombre_de_oc(v_oc.numero, v_oc.referencia)
      using errcode = 'check_violation';
  end if;
  if v_oc.aprobacion = 'ANULADA' then
    raise exception 'La % está anulada: queda como evidencia y no se corrige. Genera otra.', public.nombre_de_oc(v_oc.numero, v_oc.referencia)
      using errcode = 'check_violation';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then
    raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;

  v_antes := jsonb_build_object('con_factura', v_oc.con_factura, 'codigo_interno', v_oc.codigo_interno, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('detalle_id', d.id, 'material_id', d.material_id, 'cantidad', d.cantidad,
                                                  'precio_unitario', d.precio_unitario,
                                                  'precio_con_igv', d.precio_con_igv) order by d.creado_en, d.id), '[]'::jsonb)
       from public.orden_compra_material_detalles d where d.orden_compra_id = p_id));

  v_factura := coalesce((p_cambios->>'con_factura')::boolean, v_oc.con_factura);
  v_codigo := coalesce(btrim(p_cambios->>'codigo_interno'), v_oc.codigo_interno);
  v_por_insumo := exists (select 1 from public.requerimiento_lineas rl
                            join public.orden_compra_material_detalles d on d.id = rl.orden_compra_detalle_id
                           where d.orden_compra_id = p_id);
  if v_por_insumo then
    if v_codigo is distinct from v_oc.codigo_interno then
      raise exception 'Cada insumo de la % lleva el código interno de su requerimiento: si está mal, corrige el requerimiento.',
        public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
    end if;
    if v_factura is null then
      raise exception 'Indica si la compra viene con factura o sin factura.' using errcode = 'check_violation';
    end if;
  else
    perform public.validar_datos_de_compra(v_factura, v_codigo);
  end if;
  if v_factura is distinct from v_oc.con_factura and public.compra_tiene_comprobante(v_oc) then
    raise exception 'La % ya tiene su comprobante adjunto: ya no se cambia si viene con factura.',
      public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
  end if;
  update public.ordenes_compra_materiales set con_factura = v_factura, codigo_interno = v_codigo
   where id = p_id and (con_factura is distinct from v_factura or codigo_interno is distinct from v_codigo);

  for v_x in select value from jsonb_array_elements(coalesce(p_cambios->'lineas', '[]'::jsonb)) loop
    begin
      select * into v_det from public.orden_compra_material_detalles
       where id = (v_x->>'detalle_id')::uuid and orden_compra_id = p_id for update;
      v_cant := nullif(v_x->>'cantidad', '')::numeric;
      -- El precio llega como se escribe: `precio_unitario` si es sin IGV y
      -- `precio_con_igv` si ya lo trae.
      v_con_igv := v_x ? 'precio_con_igv';
      v_tiene_precio := v_con_igv or v_x ? 'precio_unitario';
      v_precio := nullif(case when v_con_igv then v_x->>'precio_con_igv' else v_x->>'precio_unitario' end, '')::numeric;
    exception when others then
      raise exception 'Revisa las líneas que corriges.' using errcode = 'check_violation';
    end;
    -- Los dos a la vez no dicen cuál vale. Va fuera del bloque de arriba, que
    -- cambia cualquier error por «Revisa las líneas que corriges».
    if v_x ? 'precio_unitario' and v_x ? 'precio_con_igv' then
      raise exception 'Un precio va con IGV o sin IGV, no de las dos formas.' using errcode = 'check_violation';
    end if;
    if v_det.id is null then
      raise exception 'Esa línea no es de esta orden. Recarga la pantalla.' using errcode = 'check_violation';
    end if;
    -- Sin factura no hay IGV que separar: el precio escrito es el final.
    if v_con_igv and not coalesce(v_factura, false) then
      v_con_igv := false;
    end if;
    if (v_cant is not null and v_cant is distinct from v_det.cantidad)
       or (v_tiene_precio and (v_precio is distinct from coalesce(v_det.precio_con_igv, v_det.precio_unitario)
                               or v_con_igv is distinct from (v_det.precio_con_igv is not null))) then
      if exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = v_det.id) then
        raise exception 'Una línea de la % ya entró al almacén: su cantidad y su precio quedaron en el kardex.',
          public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
      end if;
      if v_cant is not null and (v_cant <= 0 or v_cant > 999999999 or v_cant <> round(v_cant, 3)) then
        raise exception 'Cada cantidad debe ser mayor que cero, con hasta tres decimales.' using errcode = 'check_violation';
      end if;
      if v_tiene_precio and (v_precio is null or v_precio < 0 or v_precio > 999999999 or v_precio <> round(v_precio, 10)) then
        raise exception 'Cada precio va en soles o dólares, de 0 en adelante, con hasta diez decimales.' using errcode = 'check_violation';
      end if;
      -- El precio con IGV se guarda como se escribió y la línea saca de él su
      -- precio sin IGV (fn_compra_linea_precio_con_igv); el sin IGV va directo.
      update public.orden_compra_material_detalles
         set cantidad = coalesce(v_cant, cantidad),
             precio_unitario = case when v_tiene_precio and not v_con_igv then v_precio else precio_unitario end,
             precio_con_igv = case when not v_tiene_precio then precio_con_igv when v_con_igv then v_precio end
       where id = v_det.id;
    end if;
    v_det := null;
  end loop;

  select * into v_oc from public.ordenes_compra_materiales where id = p_id;
  v_despues := jsonb_build_object('con_factura', v_oc.con_factura, 'codigo_interno', v_oc.codigo_interno, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('detalle_id', d.id, 'material_id', d.material_id, 'cantidad', d.cantidad,
                                                  'precio_unitario', d.precio_unitario,
                                                  'precio_con_igv', d.precio_con_igv) order by d.creado_en, d.id), '[]'::jsonb)
       from public.orden_compra_material_detalles d where d.orden_compra_id = p_id));
  perform public.registrar_correccion(p_correccion, 'ORDEN_COMPRA', p_id, left(public.nombre_de_oc(v_oc.numero, v_oc.referencia), 80), p_motivo,
                                      p_justificante, p_nombre, v_antes, v_despues);
  return p_id;
end $function$;

-- La de tres argumentos es la nueva. La de dos queda para la versión de la
-- aplicación que esté en el aire mientras se une el PR: escribe el precio sin
-- IGV a dos decimales, como siempre.
create or replace function public.fijar_precio_compra_material(p_detalle uuid, p_precio numeric, p_con_igv boolean)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_id      uuid;
  v_con_igv boolean := coalesce(p_con_igv, false);
begin
  perform public.exigir_permiso('compras.crear');
  if p_precio is null or p_precio < 0 or p_precio > 999999999 or p_precio <> round(p_precio, 10) then
    raise exception 'Indica el precio unitario válido, con hasta diez decimales.' using errcode = 'check_violation';
  end if;
  -- Con IGV se guarda como se escribió y la línea saca su precio sin IGV
  -- (o lo deja como precio final si la compra es sin factura).
  update public.orden_compra_material_detalles
     set precio_unitario = case when v_con_igv then precio_unitario else p_precio end,
         precio_con_igv = case when v_con_igv then p_precio end
   where id = p_detalle and precio_unitario is null returning id into v_id;
  if v_id is null then
    raise exception 'El precio ya está registrado o la compra no existe.' using errcode = 'check_violation';
  end if;
  return v_id;
end;
$function$;

revoke all on function public.fijar_precio_compra_material(uuid, numeric, boolean) from public, anon;
grant execute on function public.fijar_precio_compra_material(uuid, numeric, boolean) to authenticated;

create or replace function public.fijar_precio_compra_material(p_detalle uuid, p_precio numeric)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  return public.fijar_precio_compra_material(p_detalle, round(p_precio, 2), false);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. La valorización del almacén
-- ---------------------------------------------------------------------------

create or replace function public.valorizar_material(p_id uuid, p_material uuid, p_precio numeric, p_moneda text,
                                                     p_observacion text, p_con_igv boolean)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v         public.valorizaciones_material%rowtype;
  v_escrito_con_igv numeric;
  v_precio  numeric;
begin
  perform public.exigir_permiso('almacen.valorizar');
  if p_id is null or p_material is null or p_precio is null or p_precio < 0 or p_precio > 999999999
     or p_precio <> round(p_precio, 10)
     or p_moneda is null or p_moneda not in ('PEN','USD') or length(coalesce(p_observacion, '')) > 300 then
    raise exception 'Indica el material, su precio unitario (con hasta diez decimales) y la moneda.';
  end if;
  -- El almacén se valoriza sin IGV: al precio escrito con IGV se le quita el 18 %.
  v_escrito_con_igv := case when coalesce(p_con_igv, false) then p_precio end;
  v_precio := case when v_escrito_con_igv is null then p_precio else round(v_escrito_con_igv::numeric(40, 20) / 1.18, 10) end;
  select * into v from public.valorizaciones_material where id = p_id;
  if found then
    if v.material_id = p_material and v.precio = v_precio and v.precio_con_igv is not distinct from v_escrito_con_igv
       and v.moneda = p_moneda and v.registrado_por = public.usuario_actual() then
      return p_id;
    end if;
    raise exception 'Ese precio ya se registró con otros datos. Recarga la pantalla.';
  end if;
  perform 1 from public.materiales where id = p_material and activo;
  if not found then raise exception 'El material no está activo.'; end if;
  insert into public.valorizaciones_material(id, material_id, precio, precio_con_igv, moneda, observacion)
  values (p_id, p_material, v_precio, v_escrito_con_igv, p_moneda, btrim(coalesce(p_observacion, '')));
  return p_id;
end;
$function$;

revoke all on function public.valorizar_material(uuid, uuid, numeric, text, text, boolean) from public, anon;
grant execute on function public.valorizar_material(uuid, uuid, numeric, text, text, boolean) to authenticated;

-- La de siempre queda para la versión de la aplicación que esté en el aire:
-- el precio va tal cual, sin IGV.
create or replace function public.valorizar_material(p_id uuid, p_material uuid, p_precio numeric, p_moneda text,
                                                     p_observacion text default ''::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  return public.valorizar_material(p_id, p_material, p_precio, p_moneda, p_observacion, false);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. La OC anulada o rechazada guarda sus líneas como estaban
-- ---------------------------------------------------------------------------

-- La foto de las líneas lleva también el precio con IGV: el PDF de la OC
-- anulada tiene que decir el mismo total que decía.

create or replace function public.anular_orden_compra(p_compra uuid, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_c        public.ordenes_compra_materiales%rowtype;
  v_motivo   text := btrim(coalesce(p_motivo, ''));
  v_no       text;
  v_lineas   jsonb;
  v_en_lista boolean;
  v_nombre   text;
begin
  if not public.es_aprobador_compras() then
    raise exception 'Solo el puesto que aprueba las compras puede anularlas.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from public.ordenes_compra_materiales where id = p_compra for update;
  if not found then
    raise exception 'La compra no existe.' using errcode = 'no_data_found';
  end if;
  if v_c.aprobacion = 'ANULADA' then
    return p_compra;
  end if;
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Escribe el motivo de la anulación (de 10 a 500 caracteres): queda en la OC y le llega a Logística.'
      using errcode = 'check_violation';
  end if;
  v_no := public.motivo_para_no_anular_compra(p_compra);
  if v_no is not null then
    raise exception '%', v_no using errcode = 'check_violation';
  end if;
  v_nombre := public.nombre_de_oc(v_c.numero, v_c.referencia);

  select coalesce(jsonb_agg(jsonb_build_object(
           'requerimiento_detalle_id', d.requerimiento_detalle_id,
           'material_id', coalesce(d.material_id, om.material_id),
           'orden', o.numero, 'area', r.area_destino,
           'material_codigo', m.codigo, 'material', m.descripcion, 'unidad', um.codigo,
           'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario, 'precio_con_igv', d.precio_con_igv,
           -- El destino que decía su PDF: «CÓDIGO · RQ-…» por cada código de los insumos que compraba.
           'destino', (select string_agg(x.codigo || ' · ' || x.rqs, '; ' order by x.codigo)
                         from (select btrim(rq.codigo_interno) as codigo, string_agg(distinct rq.numero::text, ', ') as rqs
                                 from public.requerimiento_lineas rl
                                 join public.requerimientos rq on rq.id = rl.requerimiento_id
                                where (rl.orden_compra_detalle_id = d.id
                                       or (rl.orden_compra_detalle_id is null and rl.orden_compra_id = d.orden_compra_id))
                                  and nullif(btrim(rq.codigo_interno), '') is not null
                                group by btrim(rq.codigo_interno)) x)) order by o.numero nulls first, m.codigo), '[]'::jsonb)
    into v_lineas
    from public.orden_compra_material_detalles d
    left join public.requerimientos_materiales r on r.id = d.requerimiento_id
    left join public.ordenes_trabajo o on o.id = r.orden_id
    left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
    left join public.ot_materiales om on om.id = rd.ot_material_id
    left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
    left join public.unidades_medida um on um.id = m.unidad_medida_id
   where d.orden_compra_id = p_compra;
  v_en_lista := exists (select 1 from public.programacion_recojo p where p.orden_compra_id = p_compra and p.posicion is not null);

  -- Los disparadores de la OC y de sus líneas reconocen esta anulación y ninguna otra.
  perform set_config('metalwork.anulando_oc', p_compra::text, true);
  delete from public.programacion_recojo where orden_compra_id = p_compra;
  delete from public.orden_compra_material_detalles where orden_compra_id = p_compra;
  update public.ordenes_compra_materiales
     set aprobacion = 'ANULADA', anulada_por = public.usuario_actual(), anulada_en = now(),
         motivo_anulacion = v_motivo, lineas_anuladas = v_lineas,
         recojo = case when recojo in ('POR_RECOGER', 'EN_RECOJO') then null else recojo end
   where id = p_compra;
  perform set_config('metalwork.anulando_oc', '', true);

  perform public.notificar_a_usuario(v_c.creado_por, 'Compra anulada: ' || v_nombre,
    v_motivo || case when v_c.origen = 'DIRECTA' and not exists (select 1 from public.requerimiento_lineas rl where rl.orden_compra_id = p_compra)
                     then ' Emite otra orden si todavía hace falta.'
                     else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    '/compras/ordenes', 'ordenes_compra_materiales', p_compra, public.usuario_actual());
  if v_c.recojo = 'EN_RECOJO' or v_en_lista then
    perform public.avisar_a_quien_tiene('compras.recojo', 'No recojas la ' || v_nombre,
      'Gerencia la anuló: ' || v_motivo, '/recojos', p_compra, public.usuario_actual());
  end if;
  return p_compra;
end;
$function$;

create or replace function public.rechazar_compra(p_compra uuid, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_compra public.ordenes_compra_materiales%rowtype; v_lineas jsonb;
begin
  if not public.es_aprobador_compras() then
    raise exception 'Solo el puesto que aprueba las compras puede rechazarlas.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Escribe el motivo del rechazo (de 10 a 500 caracteres): Logística lo necesita para corregir la compra.'
      using errcode = 'check_violation';
  end if;
  select * into v_compra from public.ordenes_compra_materiales where id = p_compra for update;
  if not found then
    raise exception 'La compra no existe.';
  end if;
  if v_compra.aprobacion = 'RECHAZADA' then
    return p_compra;
  end if;
  if v_compra.aprobacion <> 'POR_APROBAR' then
    raise exception 'La % no está esperando aprobación.', public.nombre_de_oc(v_compra.numero, v_compra.referencia) using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'requerimiento_detalle_id', d.requerimiento_detalle_id,
           'material_id', coalesce(d.material_id, om.material_id),
           'orden', o.numero, 'area', r.area_destino,
           'material_codigo', m.codigo, 'material', m.descripcion,
           'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario,
           'precio_con_igv', d.precio_con_igv) order by o.numero nulls first, m.codigo), '[]'::jsonb)
    into v_lineas
    from public.orden_compra_material_detalles d
    left join public.requerimientos_materiales r on r.id = d.requerimiento_id
    left join public.ordenes_trabajo o on o.id = r.orden_id
    left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
    left join public.ot_materiales om on om.id = rd.ot_material_id
    left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
   where d.orden_compra_id = p_compra;

  delete from public.orden_compra_material_detalles where orden_compra_id = p_compra;
  update public.ordenes_compra_materiales
     set aprobacion = 'RECHAZADA', rechazado_por = public.usuario_actual(), rechazado_en = now(),
         motivo_rechazo = btrim(p_motivo), lineas_rechazadas = v_lineas
   where id = p_compra;
  perform public.notificar_a_usuario(v_compra.creado_por, 'Compra rechazada: ' || public.nombre_de_oc(v_compra.numero, v_compra.referencia),
    btrim(p_motivo) || case when v_compra.origen = 'DIRECTA' then ' Emite otra orden si todavía hace falta.'
                            else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    '/compras/ordenes', 'ordenes_compra_materiales', p_compra, public.usuario_actual());
  return p_compra;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Lo que espera aprobación dice el precio con IGV de cada línea
-- ---------------------------------------------------------------------------

-- Gerencia aprueba mirando el mismo subtotal, IGV y total que saldrán en el
-- PDF: para eso la línea trae también su precio con IGV. No cambia quién la ve.

-- La bandeja de Aprobación le da a cada puesto solo las OC que la política de
-- la tabla le deja ver (migración 20261203610000, de otro PR, ya aplicada en
-- producción). Esta función se reemplaza entera para sumar el precio con IGV,
-- así que trae ese filtro y su ayudante, igual que allá: si no, lo borraría.
create or replace function public.puede_ver_compra(p_requerimiento uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select public.es_admin()
      or ((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
           or public.tiene_permiso('tesoreria.ver_documentos'))
          and (public.tiene_permiso('tesoreria.ver_documentos')
               or p_requerimiento is null
               or exists (select 1 from public.requerimientos_materiales r
                           where r.id = p_requerimiento
                             and (public.tiene_permiso('requerimientos.ver') or public.tiene_permiso('adquisiciones.ver'))
                             and public.puede_ver_area_material(r.area_destino))));
$$;
revoke all on function public.puede_ver_compra(uuid) from public, anon, authenticated;
comment on function public.puede_ver_compra(uuid) is
  'La condición de la política ver_ordenes_compra_materiales para una OC con ese requerimiento (nulo: directa), para las funciones security definer que listan OC (migración 20261203610000).';

create or replace function public.documentos_por_aprobar()
 returns TABLE(tipo text, id uuid, numero text, referencia text, origen text, proveedor text, proveedor_documento text, moneda text, monto numeric, monto_pen numeric, condicion_pago text, dias_credito integer, fecha_estimada date, aprobacion text, pedida_en timestamp with time zone, emitida_por text, decidida_por text, decidida_en timestamp with time zone, motivo_rechazo text, motivo text, ordenes text[], unidades text[], lineas jsonb)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (public.es_aprobador_compras() or public.tiene_permiso('compras.ver')
          or public.tiene_permiso('compras.configurar_aprobacion')) then
    raise exception 'No tienes permiso para ver lo que espera aprobación.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select * from (
    select 'OC'::text, c.id, c.numero, c.referencia, c.origen, c.proveedor, p.numero_documento,
           c.moneda,
           coalesce(l.total, (select sum((x->>'cantidad')::numeric * coalesce((x->>'precio_unitario')::numeric, 0))
                                from jsonb_array_elements(coalesce(c.lineas_rechazadas, c.lineas_anuladas)) x), 0),
           c.monto_pen, c.condicion_pago, c.dias_credito, public.fecha_prometida_de_compra(c.id, null), c.aprobacion as x_aprobacion,
           coalesce(c.aprobacion_pedida_en, c.creado_en) as x_pedida,
           public.puesto(uc), public.puesto(coalesce(un, ua, ur)), coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en),
           coalesce(c.motivo_anulacion, c.motivo_rechazo), c.motivo,
           coalesce(nullif(l.ordenes, array[]::text[]),
                    array(select distinct x->>'orden' from jsonb_array_elements(coalesce(c.lineas_rechazadas, c.lineas_anuladas)) x
                           where x->>'orden' is not null order by 1)),
           coalesce(l.unidades, array[]::text[]),
           coalesce(l.lineas, c.lineas_rechazadas, c.lineas_anuladas, '[]'::jsonb)
      from public.ordenes_compra_materiales c
      left join public.proveedores p on p.id = c.proveedor_id
      left join public.usuarios uc on uc.id = c.creado_por
      left join public.usuarios ua on ua.id = c.aprobado_por
      left join public.usuarios ur on ur.id = c.rechazado_por
      left join public.usuarios un on un.id = c.anulada_por
      left join lateral (
        select sum(d.cantidad * coalesce(d.precio_unitario, 0)) as total,
               array_remove(array_agg(distinct o.numero), null) as ordenes,
               array_remove(array_agg(distinct public.nombre_unidad_almacen(u)) filter (where u.id is not null), null) as unidades,
               jsonb_agg(jsonb_build_object(
                 'orden', o.numero, 'area', r.area_destino,
                 'material_codigo', m.codigo, 'material', m.descripcion, 'unidad', um.codigo,
                 'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario,
                 'precio_con_igv', d.precio_con_igv) order by o.numero nulls first, m.codigo) as lineas
          from public.orden_compra_material_detalles d
          left join public.requerimientos_materiales r on r.id = d.requerimiento_id
          left join public.ordenes_trabajo o on o.id = r.orden_id
          left join public.unidades u on u.id = o.unidad_id
          left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
          left join public.ot_materiales om on om.id = rd.ot_material_id
          left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
          left join public.unidades_medida um on um.id = m.unidad_medida_id
         where d.orden_compra_id = c.id
      ) l on true
     where (c.aprobacion = 'POR_APROBAR'
        or (c.aprobacion in ('APROBADA', 'RECHAZADA', 'ANULADA')
            and coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en) > now() - interval '30 days'))
       -- Quien aprueba ve todo lo que espera; los demás, lo que les deja ver la
       -- política de la tabla (migración 20261203610000).
       and (public.es_aprobador_compras() or public.tiene_permiso('compras.configurar_aprobacion')
            or public.puede_ver_compra(c.requerimiento_id))
    union all
    select 'OS'::text, s.id, s.numero, s.referencia, 'SERVICIO'::text, s.proveedor, p.numero_documento,
           s.moneda, s.monto, s.monto_pen, s.condicion_pago, s.dias_credito, public.fecha_prometida_de_compra(null, s.id), s.aprobacion,
           s.creado_en, public.puesto(uc), public.puesto(coalesce(ua, ur)), coalesce(s.aprobado_en, s.rechazado_en),
           s.motivo_rechazo, s.descripcion,
           case when o.numero is null then array[]::text[] else array[o.numero] end,
           case when u.id is null then array[]::text[] else array[public.nombre_unidad_almacen(u)] end,
           '[]'::jsonb
      from public.ordenes_servicio s
      left join public.proveedores p on p.id = s.proveedor_id
      left join public.usuarios uc on uc.id = s.creado_por
      left join public.usuarios ua on ua.id = s.aprobado_por
      left join public.usuarios ur on ur.id = s.rechazado_por
      left join public.ordenes_trabajo o on o.id = s.orden_id
      left join public.unidades u on u.id = o.unidad_id
     where (s.aprobacion = 'POR_APROBAR' and s.estado = 'EMITIDA')
        or (s.aprobacion in ('APROBADA', 'RECHAZADA') and coalesce(s.aprobado_en, s.rechazado_en) > now() - interval '30 days')
  ) t
  order by t.x_aprobacion = 'POR_APROBAR' desc, t.x_pedida desc
  limit 300;
end;
$function$;

notify pgrst, 'reload schema';
