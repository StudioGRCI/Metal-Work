-- =============================================================================
-- EL INSUMO COMPRADO A MEDIAS SE COMPLETA CON OTRA OC (supervisión del 23/12/2026, punto 05)
-- -----------------------------------------------------------------------------
-- El proveedor solo tiene 7 de las 10 UND que faltan de un insumo. Logística baja la
-- cantidad de la orden, y las otras 3 se quedaban sin salida: el insumo entero quedaba
-- enlazado a esa OC, salía de «Por comprar», y al pedirlas a otro proveedor el sistema
-- decía «Ya va en otra compra». Al requerimiento le faltaban para siempre.
--
--   1. Al generar la OC con menos de lo que falta, Logística dice qué pasa con lo demás:
--      «Se compra después» (`resto` = DESPUES en la línea) o «Con esto alcanza»
--      (`resto` = ALCANZA, lo que se hacía siempre). La pantalla pone la primera.
--   2. Lo que se compra después vuelve a «por comprar» como otro insumo del mismo
--      requerimiento, con su propia compra (`separar_lo_que_se_compra_despues`). Es el
--      camino de lo que el proveedor no repone (`recompra_de`). `va_aparte_de` guarda la
--      línea de la OC a la que no le alcanzó: la pantalla no dice «se compra otra vez»,
--      porque nunca se compró, y si esa OC sube de cantidad, vuelve a ella.
--   3. Con varios requerimientos en la línea, lo que se compra va a los primeros, en el
--      orden en que la pantalla los muestra; el que no alcanza a nada no entra en la OC.
--   4. Corregir la cantidad de una OC que todavía no llega pregunta lo mismo. Si sube,
--      compra primero lo que había quedado aparte (`juntar_lo_que_va_aparte`): si no, se
--      compraba dos veces.
--   5. Lo que se eligió se puede cambiar después, también con la OC ya recibida
--      (`cambiar_lo_que_no_se_compra`): con «con esto alcanza» puesto por error, el insumo
--      volvía a quedar sin salida.
--   6. Lo que quedó aparte no se pierde sin decirlo: Almacén no deja el requerimiento
--      listo con eso por comprar si no anota por qué. Y no crece al corregir el
--      requerimiento: el metrado no mide las partes de un insumo.
--   7. El mismo envío de la orden, repetido con otra respuesta sobre lo que falta, decía
--      que había quedado y no quedaba: se compara entero (`huellas_de_envio`).
--
-- Solo cuando se compra en la misma unidad en que se pidió: «1 CAJA» por «100 UND» no
-- dice cuánto falta, y ahí se sigue como siempre.
--
-- `emitir_compra_de_requerimientos`, `corregir_orden_compra`, `corregir_requerimiento`,
-- `rq_marcar_listo_en_almacen`, `separado_de_cada_linea` y `fn_rq_linea_cantidad_desde` se
-- cambian por su trozo, como en la 20270115510000: si el trozo no está una sola vez, se
-- detiene. Una pantalla abierta antes del despliegue no manda `resto` y hace lo de siempre.
-- Idempotente. Va después de 20270122100500. Check 668.
-- =============================================================================

do $$ begin
  if to_regprocedure('public.dejar_de_esperar_lo_que_falta(uuid,text)') is null then
    raise exception 'A la base le falta la migración 20270122100500: aplícala antes.';
  end if;
end $$;

create or replace function pg_temp.corregir(p_funcion text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  v_def text;
  v_veces integer;
begin
  select replace(pg_get_functiondef(p.oid), E'\r', '') into v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion;
  if v_def is null then
    raise exception 'A la base le falta la función %.', p_funcion;
  end if;
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_veces := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_veces <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_funcion, left(p_viejo, 60), v_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

-- 1. La marca de lo que se compra aparte ------------------------------------------------------

alter table public.requerimiento_lineas add column if not exists va_aparte_de uuid;
comment on column public.requerimiento_lineas.va_aparte_de is
  'La línea de la OC a la que no le alcanzó este insumo, entero o la parte que salió de otro (`recompra_de`). Sin llave: la OC anulada o rechazada borra sus líneas, y la marca queda. Migración 20270122120000.';

-- La parte de un insumo no la mide el metrado: sumarle lo que otra corrección dejó aparte no es
-- pedir más, y no la pone detrás de lo que pidieron los demás.
select pg_temp.corregir('fn_rq_linea_cantidad_desde',
  E'  if new.cantidad > old.cantidad\n',
  E'  if (new.cantidad > old.cantidad and old.recompra_de is null)\n');

-- 2. Lo que alcanza y lo que no ---------------------------------------------------------------

-- Las líneas de la orden, sin los insumos a los que no les alcanza nada: esos no entran en ella y
-- siguen por comprar (van en `fuera`). Se reparte en el orden en que vienen.
create or replace function public.compra_con_lo_que_alcanza(p_lineas jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_x         jsonb;
  v_salida    jsonb := '[]'::jsonb;
  v_falta     numeric;
  v_otra      boolean;
  v_mezcla    boolean;
  v_insumos   jsonb;
  v_fuera     jsonb;
  v_material  text;
  v_unidad    text;
  v_malo      text;
begin
  for v_x in select value from jsonb_array_elements(p_lineas) loop
    if coalesce(v_x->>'resto', 'ALCANZA') not in ('DESPUES', 'ALCANZA') then
      raise exception 'Di si lo que falta se compra después o si con esto alcanza. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    v_x := v_x - 'fuera';
    -- Una cantidad que no es un número la rechaza `emitir_compra_directa`, con sus palabras.
    if v_x->>'resto' = 'DESPUES' and coalesce(v_x->>'cantidad', '') ~ '^[0-9]{1,12}(\.[0-9]+)?$' then
      -- El de unidad por confirmar toma la del insumo al enlazarse (`fn_rq_linea_unidad_al_comprar`):
      -- cuenta si se pidió en una sola; en dos, esa función rechaza la orden.
      select coalesce(sum(f.falta), 0), coalesce(bool_or(not m.unidad_pendiente and l.unidad_medida_id is distinct from m.unidad_medida_id), false),
             coalesce(bool_or(m.unidad_pendiente), false) and count(distinct l.unidad_medida_id) > 1, min(m.descripcion), min(u.codigo),
             coalesce(jsonb_agg(f.insumo order by f.orden) filter (where f.antes < (v_x->>'cantidad')::numeric), '[]'::jsonb),
             coalesce(jsonb_agg(f.insumo order by f.orden) filter (where f.antes >= (v_x->>'cantidad')::numeric), '[]'::jsonb)
        into v_falta, v_otra, v_mezcla, v_material, v_unidad, v_insumos, v_fuera
        from (select i.value #>> '{}' as insumo, i.ordinality as orden, l.id,
                     greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta,
                     coalesce(sum(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)) over (order by i.ordinality
                                                                      rows between unbounded preceding and 1 preceding), 0)::numeric as antes
                from jsonb_array_elements(v_x->'insumos') with ordinality i
                join public.requerimiento_lineas l on l.id = (i.value #>> '{}')::uuid) f
        join public.requerimiento_lineas l on l.id = f.id
        left join public.materiales m on m.id = (v_x->>'material_id')::uuid
        left join public.unidades_medida u on u.id = m.unidad_medida_id;
      if v_falta > (v_x->>'cantidad')::numeric and not v_mezcla then
        -- Si la pantalla leyó otra unidad, lo dice `exigir_la_unidad_de_la_pantalla`, al enlazar.
        if v_otra and coalesce(v_x->>'unidad', v_unidad) = v_unidad then
          raise exception '% se compra en otra unidad que la que se pidió: el sistema no sabe cuánto queda por comprar. Pon toda la cantidad, o di que con esto alcanza.',
            v_material using errcode = 'check_violation';
        end if;
        if not v_otra then
          -- El que se queda fuera también tiene que poder comprarse: `emitir_compra_de_requerimientos` ya no lo mira.
          select string_agg(r.numero || ' (' || lower(replace(r.estado, '_', ' ')) || ')', ', ' order by r.numero) into v_malo
            from public.requerimientos r
           where r.id in (select l.requerimiento_id from public.requerimiento_lineas l join jsonb_array_elements_text(v_fuera) f on l.id = f::uuid)
             and r.estado not in ('SIN_STOCK', 'EN_ATENCION', 'POR_ATENDER');
          if v_malo is not null then
            raise exception 'Ya no se compra para %: desmarca sus insumos.', v_malo using errcode = 'check_violation';
          end if;
          select string_agg(format('el %s del %s, en la %s', l.item, r.numero, public.nombre_de_oc(c.numero, c.referencia)), '; '
                            order by r.numero, l.item) into v_malo
            from public.requerimiento_lineas l
            join jsonb_array_elements_text(v_fuera) f on l.id = f::uuid
            join public.requerimientos r on r.id = l.requerimiento_id
            join public.ordenes_compra_materiales c on c.id = l.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA');
          if v_malo is not null then
            raise exception 'Ya va en otra compra: %. Recarga la pantalla y vuelve a marcar lo que falta.', v_malo using errcode = 'check_violation';
          end if;
          if (select count(distinct r.tipo) from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
               where l.id::text in (select jsonb_array_elements_text(v_insumos || v_fuera))) > 1 then
            raise exception 'Una orden junta insumos de requerimientos del mismo tipo: los de operación en una y los de Administración en otra.'
              using errcode = 'check_violation';
          end if;
          v_x := v_x || jsonb_build_object('insumos', v_insumos, 'fuera', v_fuera);
        end if;
      end if;
    end if;
    v_salida := v_salida || jsonb_build_array(v_x);
  end loop;
  return v_salida;
end;
$$;
comment on function public.compra_con_lo_que_alcanza(jsonb) is
  'Las líneas de una orden sin los insumos que se quedan enteros para otra compra, que van en «fuera». Solo la usa emitir_compra_de_requerimientos. Migración 20270122120000.';
revoke all on function public.compra_con_lo_que_alcanza(jsonb) from public, anon, authenticated;

-- Lo que esta línea de OC no alcanza a comprar vuelve a «por comprar» como otro insumo del mismo
-- requerimiento. Primero compra para los que siguen abiertos, en el orden que se le da y, sin él,
-- para los que ya iban en ella, del que pidió antes al último, y al final lo que había quedado aparte. Lo que Almacén tenía no se toca, y lo que ya se le entregó a un insumo
-- es suyo (la misma regla de `llegado_de_la_linea_de_compra`).
create or replace function public.separar_lo_que_se_compra_despues(p_detalle uuid, p_orden uuid[] default null)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_queda    numeric;
  v_unidad   uuid;
  v_material public.materiales%rowtype;
  v_compra   text;
  v_l        record;
  v_va       numeric;
  v_deja     numeric;
  v_parte    uuid;
  v_item     integer;
  v_hechas   integer := 0;
begin
  select m.* into v_material from public.orden_compra_material_detalles d join public.materiales m on m.id = d.material_id where d.id = p_detalle;
  v_unidad := v_material.unidad_medida_id;
  select d.cantidad::numeric - k.sin_reponer, public.nombre_de_oc(c.numero, c.referencia) into v_queda, v_compra
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
   cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
   where d.id = p_detalle;
  -- Los RQ en orden, como al emitir la OC, para no cruzarse con otra compra.
  perform 1 from public.requerimientos r
   where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where l.orden_compra_detalle_id = p_detalle)
   order by r.id
     for update;
  -- Lo que ya se entregó, o se guarda para un requerimiento listo, no se vuelve a repartir.
  select greatest(v_queda - coalesce(sum(s.suyo), 0), 0) into v_queda
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id and r.estado <> 'ANULADO'
   cross join lateral public.lo_comprado_que_ya_es_suyo(l.id) s
   where l.orden_compra_detalle_id = p_detalle;
  for v_l in
    select l.*, greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta, s.suyo,
           r.estado in ('SIN_STOCK', 'POR_ATENDER', 'EN_ATENCION') as abierto, r.tipo
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
     cross join lateral public.lo_comprado_que_ya_es_suyo(l.id) s
     where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO'
     order by r.estado in ('SIN_STOCK', 'POR_ATENDER', 'EN_ATENCION') desc, array_position(p_orden, l.id),
              l.va_aparte_de is not distinct from p_detalle, r.creado_en, r.numero, l.item
  loop
    v_va := least(v_l.falta - v_l.suyo, v_queda);
    v_queda := v_queda - v_va;
    v_deja := v_l.falta - v_l.suyo - v_va;
    -- Al que ya se entregó, o ya está listo, no le falta nada que comprar.
    continue when v_deja <= 0 or not v_l.abierto;
    if v_l.unidad_medida_id is distinct from v_unidad then
      raise exception '% se compra en otra unidad que la que se pidió: el sistema no sabe cuánto queda por comprar. Pon toda la cantidad, o di que con esto alcanza.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    perform set_config('metalwork.corrigiendo', 'requerimiento', true);
    if v_deja >= v_l.falta then
      update public.requerimiento_lineas
         set orden_compra_id = null, orden_compra_detalle_id = null, atendida_en = null, atendida_por = null, va_aparte_de = p_detalle
       where id = v_l.id;
    else
      update public.requerimiento_lineas set cantidad = cantidad - v_deja where id = v_l.id;
      -- Si otra corrección ya había dejado una parte suya para después, se le suma: un renglón, no dos.
      -- También la que había vuelto a esta orden y viene detrás en la lista: ya no le queda nada, y sale entera.
      select x.id into v_parte from public.requerimiento_lineas x
       cross join lateral public.lo_comprado_que_ya_es_suyo(x.id) s
       where x.requerimiento_id = v_l.requerimiento_id and x.recompra_de = v_l.id
         and (x.va_aparte_de = p_detalle and x.orden_compra_id is null
              or x.orden_compra_detalle_id = p_detalle and s.suyo = 0 and x.item > v_l.item and coalesce(x.cantidad_en_stock, 0) = 0
                 and array_position(p_orden, x.id) is null)
       order by x.orden_compra_id is null desc, x.item limit 1;
      if v_parte is not null then
        update public.requerimiento_lineas set cantidad = cantidad + v_deja where id = v_parte;
      else
        select max(item) + 1 into v_item from public.requerimiento_lineas where requerimiento_id = v_l.requerimiento_id;
        -- Lo que Almacén tenía ya se le contó a la primera parte: de esta no hay nada. El pedido como
        -- material nuevo ya tiene el suyo: el que compró esta orden.
        insert into public.requerimiento_lineas
          (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, material_nuevo,
           cantidad_en_stock, stock_revisado_en, stock_revisado_por, recompra_de, va_aparte_de)
        values (v_l.requerimiento_id, v_item, v_l.descripcion, v_deja, v_l.unidad_medida_id, v_l.categoria_id,
                coalesce(v_l.material_id, v_material.id), false,
                case when v_l.stock_revisado_en is not null then 0 end, v_l.stock_revisado_en, v_l.stock_revisado_por, v_l.id, p_detalle);
      end if;
    end if;
    perform set_config('metalwork.corrigiendo', '', true);
    -- El aviso «Requerimiento por comprar» se cerró al enlazarlo entero: sigue por comprar.
    update public.notificaciones set leida_en = null
     where origen_tabla = 'requerimientos' and origen_id = v_l.requerimiento_id and leida_en = now() and titulo like 'Requerimiento por comprar: %';
    -- El de Administración lo compra Administración: si la orden la corrigió Logística, se entera.
    if v_l.tipo = 'ADMINISTRACION' and not public.tiene_permiso('requerimientos.administracion') then
      perform public.fn_rq_avisar(r, 'Requerimiento por comprar: ' || r.numero,
                format('%s por comprar %s %s de %s: en la %s no alcanzó.', case when v_deja = 1 then 'Queda' else 'Quedan' end,
                       public.cantidad_en_texto(v_deja), (select u.codigo from public.unidades_medida u where u.id = v_l.unidad_medida_id),
                       v_l.descripcion, v_compra), 'LOGISTICA')
         from public.requerimientos r where r.id = v_l.requerimiento_id;
    end if;
    v_hechas := v_hechas + 1;
  end loop;
  return v_hechas;
end;
$$;
comment on function public.separar_lo_que_se_compra_despues(uuid, uuid[]) is
  'Lo que una línea de OC no alcanza a comprar vuelve a «por comprar» como otro insumo del mismo requerimiento. Migración 20270122120000.';

-- Del que Almacén dejó listo sin lo que faltaba comprar, se le separa lo que de verdad había, no todo lo
-- pedido: si no, la pantalla de la salida decía que lo del almacén ya tenía dueño.
select pg_temp.corregir('separado_de_cada_linea',
$v$           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock,
$v$,
$n$           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock,
           -- Quedó aparte y ninguna orden lo compra (20270122120000).
           l.va_aparte_de is not null and not exists (
             select 1 from public.ordenes_compra_materiales o
              where o.id = l.orden_compra_id and o.aprobacion not in ('RECHAZADA', 'ANULADA')) as sin_comprar,
$n$);
select pg_temp.corregir('separado_de_cada_linea',
$v$case when c.estado = 'LISTO_EN_ALMACEN' then c.cantidad - c.llegado else c.en_stock end$v$,
$n$case when c.estado = 'LISTO_EN_ALMACEN' and not c.sin_comprar then c.cantidad - c.llegado else c.en_stock end$n$);

-- De lo que se compra para un insumo, lo que ya es suyo y no se reparte otra vez: lo entregado por encima de
-- lo que Almacén tenía y, si su requerimiento está listo, lo que llegó y se le guarda hasta que lo recoja. Lo
-- que llegó es primero de los listos, aunque otro de la misma línea haya pedido antes: así lo dijo Almacén.
create or replace function public.lo_comprado_que_ya_es_suyo(p_linea uuid)
returns table (suyo numeric)
language sql
stable
security definer
set search_path to 'public'
as $$
  select greatest(least(greatest(coalesce((
           select sum(greatest(m.cantidad::numeric - coalesce((select sum(d.cantidad::numeric) from public.movimientos_materiales d
                                                                where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0), 0))
             from public.movimientos_materiales m where m.requerimiento_linea_id = l.id and m.tipo = 'SALIDA'), 0)
           - coalesce(l.cantidad_en_stock, 0), 0), greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)),
         coalesce((
           select y.entregado + least(y.espera, greatest(k.neto - y.entregados - y.antes, 0))
             from (select z.*, sum(z.entregado) over () as entregados,
                          coalesce(sum(z.espera) over (order by z.creado_en, z.numero, z.item
                                                       rows between unbounded preceding and 1 preceding), 0) as antes
                     from (select x.linea_id, x.entregado, r.creado_en, r.numero, o.item,
                                  case when r.estado = 'LISTO_EN_ALMACEN'
                                       then greatest(x.falta - x.entregado - coalesce(o.devuelto_sin_reponer, 0) - coalesce(o.sin_llegar, 0), 0) else 0 end as espera
                             from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) q
                            cross join lateral public.reparto_de_la_linea_de_compra(l.orden_compra_detalle_id, q.neto, false, null) x
                             join public.requerimiento_lineas o on o.id = x.linea_id
                             join public.requerimientos r on r.id = o.requerimiento_id) z) y
            cross join lateral public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k
            where y.linea_id = l.id
              and exists (select 1 from public.requerimientos r where r.id = l.requerimiento_id and r.estado = 'LISTO_EN_ALMACEN')), 0))::numeric
    from public.requerimiento_lineas l where l.id = p_linea;
$$;
comment on function public.lo_comprado_que_ya_es_suyo(uuid) is
  'De lo que se compra para un insumo, lo que ya se le entregó o se le guarda listo. La usan separar_lo_que_se_compra_despues e insumos_de_las_compras. Migración 20270122120000.';

-- Al revés: lo que había quedado aparte de esta línea y todavía no compró nadie vuelve a ella, hasta
-- donde alcance o, con «con esto alcanza», todo. Lo que entra a medias lo parte después `separar…`.
create or replace function public.juntar_lo_que_va_aparte(p_detalle uuid, p_todo boolean)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_oc     uuid;
  v_unidad uuid;
  v_queda  numeric;
  v_numero text;
  v_l      record;
  v_hechas integer := 0;
begin
  select d.orden_compra_id, d.cantidad::numeric - k.sin_reponer, m.unidad_medida_id, c.numero into v_oc, v_queda, v_unidad, v_numero
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    join public.materiales m on m.id = d.material_id
   cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
   where d.id = p_detalle;
  perform 1 from public.requerimientos r
   where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where p_detalle in (l.orden_compra_detalle_id, l.va_aparte_de))
   order by r.id
     for update;
  select v_queda - coalesce(sum(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)), 0) into v_queda
    from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO';
  for v_l in
    select l.id, l.requerimiento_id, r.estado, greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
      left join public.ordenes_compra_materiales c on c.id = l.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     where l.va_aparte_de = p_detalle and c.id is null and l.unidad_medida_id = v_unidad
       and l.cantidad > coalesce(l.cantidad_en_stock, 0)
       -- El que espera el visto de Requerimientos no se compra todavía: sigue aparte, sin frenar la corrección.
       and not exists (select 1 from public.metrado_por_linea(array[l.requerimiento_id]) m
                        where m.linea_id = l.id and m.estado in ('SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO'))
       -- El que todavía no pasó a «En compra» entra si quien corrige puede comprarlo; el que Almacén no revisó, no.
       and (r.estado = 'EN_ATENCION' or (r.estado = 'SIN_STOCK' and (r.tipo <> 'ADMINISTRACION' or public.es_admin()
                                                                      or public.tiene_permiso('requerimientos.administracion'))))
     order by r.creado_en, r.numero, l.item
  loop
    exit when not p_todo and v_queda <= 0;
    -- `va_aparte_de` se queda: sin ella, esta parte se leería como la de algo que el proveedor ya no trajo.
    update public.requerimiento_lineas
       set orden_compra_id = v_oc, orden_compra_detalle_id = p_detalle, atendida_en = now(), atendida_por = public.usuario_actual()
     where id = v_l.id;
    if v_l.estado = 'SIN_STOCK' then
      perform public.rq_marcar_en_atencion(v_l.requerimiento_id, 'Orden ' || coalesce(v_numero, ''));
    end if;
    v_queda := v_queda - v_l.falta;
    v_hechas := v_hechas + 1;
  end loop;
  return v_hechas;
end;
$$;
comment on function public.juntar_lo_que_va_aparte(uuid, boolean) is
  'Lo que había quedado aparte de una línea de OC vuelve a ella, hasta donde alcance o todo. Migración 20270122120000.';

-- Una línea de OC cuya cantidad cambió, o de la que se cambió qué pasa con lo que no compra. Sin
-- `resto` (una pantalla de antes), solo junta lo que ahora alcanza. Dice si movió algo.
create or replace function public.repartir_lo_que_compra(p_detalle uuid, p_resto text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_juntas integer;
  v_partes integer := 0;
begin
  if coalesce(p_resto, 'ALCANZA') not in ('DESPUES', 'ALCANZA') then
    raise exception 'Di si lo que falta se compra después o si con esto alcanza. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  v_juntas := public.juntar_lo_que_va_aparte(p_detalle, p_resto is not distinct from 'ALCANZA');
  if p_resto = 'DESPUES' or (p_resto is null and v_juntas > 0) then
    v_partes := public.separar_lo_que_se_compra_despues(p_detalle);
  end if;
  return v_juntas + v_partes > 0;
end;
$$;
comment on function public.repartir_lo_que_compra(uuid, text) is
  'Reparte otra vez lo que compra una línea de OC entre sus requerimientos. La usan corregir_orden_compra y cambiar_lo_que_no_se_compra. Migración 20270122120000.';

-- El motivo de la OC dice a qué requerimientos atiende, y su código es el de ellos si es uno solo
-- (`emitir_compra_de_requerimientos`): si uno sale o entra al corregirla, los dos se vuelven a escribir igual.
create or replace function public.rehacer_para_quien_es_la_compra(p_compra uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_rqs     integer;
  v_motivo  text;
  v_codigos integer;
  v_codigo  text;
begin
  with rq as (
    select distinct r.id, r.numero, r.justificacion, a.nombre as area, btrim(r.codigo_interno) as codigo
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
      left join public.areas a on a.id = r.area_id
     where l.orden_compra_id = p_compra)
  select count(*), case when count(*) = 1
           then 'Atiende el requerimiento ' || min(numero) || ' de ' || coalesce(min(area), 'el área') || ': ' || min(justificacion)
           else 'Atiende los requerimientos ' || string_agg(numero || ' (' || coalesce(area, 'sin área') || ')', ', ' order by numero) || '.' end,
         count(distinct coalesce(public.normalizar_codigo_interno(codigo), '')), min(codigo)
    into v_rqs, v_motivo, v_codigos, v_codigo from rq;
  if v_rqs > 0 then
    update public.ordenes_compra_materiales set motivo = left(v_motivo, 500)
     where id = p_compra and motivo like 'Atiende %requerimiento%' and motivo is distinct from left(v_motivo, 500);
    -- Con insumos de varios códigos, la orden no tiene uno propio: es el de cada insumo. Uno corregido a mano se respeta.
    update public.ordenes_compra_materiales set codigo_interno = case when v_codigos = 1 then v_codigo end
     where id = p_compra and (v_codigos > 1 and codigo_interno is not null or v_codigos = 1 and codigo_interno is null and v_codigo is not null);
  end if;
end;
$$;
comment on function public.rehacer_para_quien_es_la_compra(uuid) is
  'El motivo y el código de la OC vuelven a decir para qué requerimientos compra. Migración 20270122120000.';

revoke all on function public.separar_lo_que_se_compra_despues(uuid, uuid[]), public.lo_comprado_que_ya_es_suyo(uuid),
  public.juntar_lo_que_va_aparte(uuid, boolean), public.repartir_lo_que_compra(uuid, text),
  public.rehacer_para_quien_es_la_compra(uuid) from public, anon, authenticated;

-- 3. Al generar la OC --------------------------------------------------------------------------

do $$ begin
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por todo lo que dice, también por lo
  -- que se eligió para lo que falta: con otra respuesta, contestaba que quedó sin guardarla.
  perform pg_temp.corregir('emitir_compra_de_requerimientos',
    E'  v_ya       boolean := exists (select 1 from public.ordenes_compra_materiales where id = p_id);\nbegin\n  perform public.exigir_permiso(''compras.crear'');\n',
    E'  v_ya       boolean := exists (select 1 from public.ordenes_compra_materiales where id = p_id);\n'
    || E'  -- Sin la unidad que leyó la pantalla: con lo mismo pedido, si Almacén la confirmó entre tanto es el mismo envío.\n'
    || E'  v_envio    constant jsonb := jsonb_build_array(public.usuario_actual(), case when jsonb_typeof(p_lineas) = ''array'' then (select jsonb_agg(t.x - ''unidad'' order by t.o) from jsonb_array_elements(p_lineas) with ordinality t(x, o)) end, p_proveedor_id, p_referencia, p_fecha, p_condicion, p_dias, p_moneda, p_con_factura);\n'
    || E'begin\n  perform public.exigir_permiso(''compras.crear'');\n'
    || E'  -- El mismo envío repetido se reconoce entero (20270122120000); la orden de antes no dejó su huella.\n'
    || E'  if v_ya and exists (select 1 from public.huellas_de_envio h where h.registro = p_id and h.momento = ''COMPRA_DE_RQ'') then\n'
    || E'    if public.mismo_envio(p_id, ''COMPRA_DE_RQ'', v_envio) then\n'
    || E'      return p_id;\n'
    || E'    end if;\n'
    || E'    raise exception ''Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.'',\n'
    || E'      coalesce('' como '' || (select numero from public.ordenes_compra_materiales where id = p_id), '''');\n'
    || E'  end if;\n');
  -- Con los RQ ya bloqueados: el insumo al que no le alcanza nada no entra en la orden.
  perform pg_temp.corregir('emitir_compra_de_requerimientos',
    E'   order by r.id\n     for update;\n\n  -- Un tipo por orden, y lo compra quien le toca.\n',
    E'   order by r.id\n     for update;\n\n'
    || E'  -- Con menos de lo que falta y el resto para otra compra, el insumo al que no le alcanza nada no\n'
    || E'  -- entra en esta (20270122120000).\n'
    || E'  p_lineas := public.compra_con_lo_que_alcanza(p_lineas);\n'
    || E'  select array_agg((i #>> ''{}'')::uuid) into v_insumos\n'
    || E'    from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->''insumos'') i;\n\n'
    || E'  -- Un tipo por orden, y lo compra quien le toca.\n');
  -- Lo que se buscaba en otra orden puede haberse comprado mientras la ventana estaba abierta.
  perform pg_temp.corregir('emitir_compra_de_requerimientos',
    E'    raise exception ''Ya va en otra compra: %. Desmárcalo o espera a que Gerencia la rechace o la anule.'', v_malo\n',
    E'    raise exception ''Ya va en otra compra: %. Recarga la pantalla: si esa orden compra menos de lo que falta, lo demás se pone por comprar desde ella, en Órdenes de compra.'', v_malo\n');
  -- Después de enlazarlo entero: así el metrado se mira sobre lo que se pidió, no sobre la parte.
  perform pg_temp.corregir('emitir_compra_de_requerimientos',
    E'  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).\n',
    E'  -- Del insumo que alcanza a medias, lo demás queda por comprar en otra orden; el que no entró\n'
    || E'  -- recuerda a cuál no le alcanzó (20270122120000).\n'
    || E'  perform public.separar_lo_que_se_compra_despues(d.id, v_insumos)\n'
    || E'     from jsonb_array_elements(p_lineas) x\n'
    || E'     join public.orden_compra_material_detalles d on d.orden_compra_id = p_id and d.material_id = (x->>''material_id'')::uuid\n'
    || E'    where x->>''resto'' = ''DESPUES'';\n'
    || E'  update public.requerimiento_lineas l set va_aparte_de = d.id\n'
    || E'    from jsonb_array_elements(p_lineas) x\n'
    || E'    join public.orden_compra_material_detalles d on d.orden_compra_id = p_id and d.material_id = (x->>''material_id'')::uuid,\n'
    || E'         jsonb_array_elements_text(coalesce(x->''fuera'', ''[]''::jsonb)) f\n'
    || E'   where l.id = f::uuid;\n'
    || E'  if not v_ya then\n'
    || E'    perform public.anotar_envio(p_id, ''COMPRA_DE_RQ'', v_envio);\n'
    || E'  end if;\n\n'
    || E'  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).\n');
end $$;

-- 4. Al corregir la cantidad de una OC que no ha llegado ----------------------------------------

do $$ begin
  perform pg_temp.corregir('corregir_orden_compra',
    E'       where id = v_det.id;\n    end if;\n    v_det := null;\n',
    E'       where id = v_det.id;\n'
    || E'      -- Subió y alcanza para lo que había quedado aparte, o bajó y lo demás se compra después (20270122120000).\n'
    || E'      if v_cant is distinct from v_det.cantidad and v_cant is not null\n'
    || E'         and public.repartir_lo_que_compra(v_det.id, v_x->>''resto'') then\n'
    || E'        perform public.rehacer_para_quien_es_la_compra(p_id);\n'
    || E'      end if;\n    end if;\n    v_det := null;\n');
end $$;

-- 5. Cambiar después lo que se eligió ----------------------------------------------------------

-- También con la OC ya recibida: con «con esto alcanza» puesto por error, o con una orden de antes de esta
-- migración, lo que falta no tenía cómo volver a «por comprar». La cantidad de la OC no se toca.
create or replace function public.cambiar_lo_que_no_se_compra(p_compra uuid, p_lineas jsonb)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_c      public.ordenes_compra_materiales%rowtype;
  v_compra text;
  v_tipo   text;
  v_x      jsonb;
  v_det    uuid;
  v_hechas integer := 0;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_c from public.ordenes_compra_materiales where id = p_compra for update;
  if not found or p_lineas is null or jsonb_typeof(p_lineas) <> 'array' then
    raise exception 'No se reconoció la orden de compra. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  v_compra := public.nombre_de_oc(v_c.numero, v_c.referencia);
  if v_c.aprobacion in ('RECHAZADA', 'ANULADA') then
    raise exception 'La % está %: lo que compraba ya está por comprar.', v_compra, lower(v_c.aprobacion) using errcode = 'check_violation';
  end if;
  if v_c.area_id is not null then
    raise exception 'La % es de su área y no atiende requerimientos.', v_compra using errcode = 'check_violation';
  end if;
  -- Lo cambia quien puede comprar esos requerimientos: el de Administración, solo Administración.
  for v_tipo in
    select distinct r.tipo from public.orden_compra_material_detalles d
      join public.requerimiento_lineas l on d.id in (l.orden_compra_detalle_id, l.va_aparte_de)
      join public.requerimientos r on r.id = l.requerimiento_id
     where d.orden_compra_id = p_compra
  loop
    perform public.rq_exigir(v_tipo, 'COMPRAR');
  end loop;
  for v_x in select value from jsonb_array_elements(p_lineas) loop
    select d.id into v_det from public.orden_compra_material_detalles d where d.orden_compra_id = p_compra and d.id::text = v_x->>'detalle_id';
    if v_det is null then
      raise exception 'Ese material ya no está en la %. Vuelve a cargar la pantalla.', v_compra using errcode = 'check_violation';
    end if;
    if v_x->>'resto' is null then
      raise exception 'Di si lo que falta se compra después o si con esto alcanza.' using errcode = 'check_violation';
    end if;
    if public.repartir_lo_que_compra(v_det, v_x->>'resto') then
      v_hechas := v_hechas + 1;
    end if;
  end loop;
  if v_hechas > 0 then
    perform public.rehacer_para_quien_es_la_compra(p_compra);
  end if;
  return v_hechas;
end;
$$;
comment on function public.cambiar_lo_que_no_se_compra(uuid, jsonb) is
  'Quien compra dice, después de generada la OC, si lo que ella no alcanza a comprar se compra aparte o con eso alcanza. Devuelve cuántas líneas cambiaron. Migración 20270122120000.';
revoke all on function public.cambiar_lo_que_no_se_compra(uuid, jsonb) from public, anon;
grant execute on function public.cambiar_lo_que_no_se_compra(uuid, jsonb) to authenticated;

-- Para quién compra cada línea de esas OC, con lo que quedó aparte de ella y todavía no compra nadie.
-- `turno`: en qué orden les compra (`separar_lo_que_se_compra_despues`). `compra`: lo que la línea compra para los que siguen esperando. `corto`: lo que piden los que van en la línea y ella no compra (vacío si se pidió en otra unidad).
create or replace function public.insumos_de_las_compras(p_compras uuid[], p_solo_a_medias boolean)
returns table (orden_compra_id uuid, detalle_id uuid, material text, unidad text, compra numeric, corto numeric,
               linea_id uuid, item integer, requerimiento text, area text, tipo text, falta numeric, aparte boolean, turno integer)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('compras.crear');
  return query
  with d as (
    select x.id, x.orden_compra_id as oc, m.descripcion, u.codigo as unidad, m.unidad_medida_id, x.cantidad::numeric as cantidad
      from public.orden_compra_material_detalles x
      join public.ordenes_compra_materiales c on c.id = x.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA') and c.area_id is null
      join public.materiales m on m.id = x.material_id
      left join public.unidades_medida u on u.id = m.unidad_medida_id
     where x.orden_compra_id = any (p_compras)
  ), van as (
    select d.id as detalle, l.id as linea, false as aparte
      from d join public.requerimiento_lineas l on l.orden_compra_detalle_id = d.id
    union all
    select d.id, l.id, true
      from d join public.requerimiento_lineas l on l.va_aparte_de = d.id
      left join public.ordenes_compra_materiales o on o.id = l.orden_compra_id and o.aprobacion not in ('RECHAZADA', 'ANULADA')
     where o.id is null
  ), suyos as (
    select v.detalle, v.aparte, l.id, l.item::integer as item, r.numero, r.creado_en, a.nombre as area, r.tipo, l.unidad_medida_id, s.suyo,
           r.estado in ('SIN_STOCK', 'POR_ATENDER', 'EN_ATENCION') as abierto,
           greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0) - s.suyo as falta,
           row_number() over (partition by v.detalle order by v.aparte, l.va_aparte_de is not distinct from v.detalle, r.creado_en, r.numero, l.item) as turno
      from van v
      join public.requerimiento_lineas l on l.id = v.linea
      join public.requerimientos r on r.id = l.requerimiento_id and r.estado <> 'ANULADO'
      left join public.areas a on a.id = r.area_id
     cross join lateral public.lo_comprado_que_ya_es_suyo(l.id) s
  ), cuenta as (
    select d.id as detalle, greatest(d.cantidad - k.sin_reponer - coalesce(sum(s.suyo) filter (where not s.aparte), 0), 0) as compra,
           case when bool_and(s.unidad_medida_id is not distinct from d.unidad_medida_id)
                then greatest(coalesce(sum(s.falta) filter (where s.abierto and not s.aparte), 0)
                              - greatest(d.cantidad - k.sin_reponer - coalesce(sum(s.suyo) filter (where not s.aparte), 0), 0), 0) end as corto,
           bool_or(s.abierto and s.aparte and s.falta > 0) as con_aparte
      from d
      join suyos s on s.detalle = d.id
     cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
     group by d.id, d.cantidad, d.unidad_medida_id, k.sin_reponer
  )
  select d.oc, d.id, d.descripcion, d.unidad, k.compra::numeric, k.corto::numeric, s.id, s.item, s.numero, s.area, s.tipo, s.falta::numeric, s.aparte, s.turno::integer
    from d
    join cuenta k on k.detalle = d.id
    join suyos s on s.detalle = d.id and s.abierto and s.falta > 0
   where (not p_solo_a_medias or k.corto > 0 or k.con_aparte)
     -- Lo que se ofrece comprar es lo que esta persona puede comprar, como en `rq_exigir`. Al corregir una
     -- orden se ven todos: a la de Administración también la corrige Logística, y al bajarla se pregunta igual.
     and (not p_solo_a_medias or public.es_admin() or (s.tipo = 'ADMINISTRACION') = public.tiene_permiso('requerimientos.administracion'))
   order by d.oc, d.descripcion, s.aparte, s.creado_en, s.numero, s.item;
end;
$$;
comment on function public.insumos_de_las_compras(uuid[], boolean) is
  'Para qué requerimientos abiertos compra cada línea de esas OC, con lo que quedó aparte de ella sin comprar; o solo las líneas que compran menos de lo que piden. Migración 20270122120000.';
revoke all on function public.insumos_de_las_compras(uuid[], boolean) from public, anon;
grant execute on function public.insumos_de_las_compras(uuid[], boolean) to authenticated;

-- 6. Lo que quedó aparte no crece ni se cierra callado ------------------------------------------

do $$ begin
  -- El metrado no mide las partes de un insumo (`metrado_por_linea`): subirlas pasaba lo que Diseño dejó pedir.
  perform pg_temp.corregir('corregir_requerimiento',
    E'    -- Un RQ listo en almacén tiene separado todo lo pedido: lo de más no lo\n',
    E'    -- La parte de un insumo es lo que falta de él, no un pedido nuevo, y el metrado no la mide (20270122120000).\n'
    || E'    if v_cant is not null and v_cant > v_linea.cantidad and v_linea.recompra_de is not null then\n'
    || E'      raise exception ''El insumo % sale de otro insumo del % (lo que faltó comprar, lo devuelto o lo que ya no llega): su cantidad solo puede bajar. Para pedir más, registra otro requerimiento.'',\n'
    || E'        v_linea.item, v_rq.numero using errcode = ''check_violation'';\n'
    || E'    end if;\n'
    || E'    -- Un RQ listo en almacén tiene separado todo lo pedido: lo de más no lo\n');
  perform pg_temp.corregir('rq_marcar_listo_en_almacen',
    E'    raise exception ''La nota pasa de 500 caracteres.'' using errcode = ''check_violation'';\n  end if;\n',
    E'    raise exception ''La nota pasa de 500 caracteres.'' using errcode = ''check_violation'';\n  end if;\n'
    || E'  -- Listo, lo que quedó aparte ya no se compra (20270122120000): no se cierra sin decir por qué.\n'
    || E'  if char_length(btrim(coalesce(p_nota, ''''))) < 10 and exists (\n'
    || E'    select 1 from public.requerimiento_lineas l\n'
    || E'      left join public.ordenes_compra_materiales c on c.id = l.orden_compra_id and c.aprobacion not in (''RECHAZADA'', ''ANULADA'')\n'
    || E'     where l.requerimiento_id = p_id and l.va_aparte_de is not null and c.id is null and l.cantidad > coalesce(l.cantidad_en_stock, 0)) then\n'
    || E'    raise exception ''Del % todavía queda por comprar lo que no alcanzó en una orden, y listo ya no se compra. Si igual está listo, cuenta por qué en la nota, en al menos 10 caracteres.'',\n'
    || E'      v_rq.numero using errcode = ''check_violation'';\n'
    || E'  end if;\n');
end $$;
