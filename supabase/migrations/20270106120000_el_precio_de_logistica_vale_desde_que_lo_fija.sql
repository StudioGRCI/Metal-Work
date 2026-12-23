-- El precio que fija Logística vale desde el día en que lo fija (2026-12-23).
--
-- Decisión 14 de la supervisión del código del 23/12/2026, aceptada por la
-- empresa ese día: si Almacén anotó a mano un ingreso con su precio y después
-- Logística pone otro, vale el de Logística desde que lo fija, sin tocar lo que
-- ya salió; la compra con OC manda siempre.
--
-- Hasta hoy ganaba el último ingreso con precio, viniera de donde viniera:
-- Logística corregía en Valorización un precio mal tecleado, la ventana decía
-- «Rige desde ahora» y el costeo seguía con el de antes. No había cómo corregirlo.
--
-- El precio de una salida queda así:
--   1. el congelado en la salida;
--   2. el del último ingreso de hasta ese día. Si ese ingreso no es de una OC y
--      Logística fijó un precio después de él, el de Logística;
--   3. el de la OC de la línea del RQ que esa salida entrega, si no hay un
--      ingreso con precio;
--   4. el que fijó Logística.
-- Un ingreso a mano posterior, con su precio, vuelve a valer hasta que Logística
-- fije otro: es una compra más nueva. Lo devuelto por el taller trae el precio
-- con el que salió, que no es un precio nuevo: solo cuenta si no hay otro.
--
-- Si la unidad del material cambió, el precio que Logística fijó antes era por la
-- otra y no vale (`materiales.unidad_desde`, `20270106100000`): sale «sin precio»
-- hasta que lo fije de nuevo.
--
-- Valorización enseña los dos: la última compra (también la escrita a mano, y
-- cuál es) y el de Logística, con el que usa el costeo. Antes, al ganar el de
-- Logística, el de la compra desaparecía de la pantalla.
--
-- `identificar_material_movimiento` congela el precio del despacho de una OT con
-- la misma regla. No toca datos: ningún precio guardado cambia. Idempotente.

do $$
declare
  v record;
  huella text;
begin
  for v in select * from (values
    ('public.precio_de_salida(uuid,timestamptz,numeric,text,uuid)', 'ced708f9fb76616e97b5ac6c72ee3497', '877126d49282c1db763a3562d83c1ee0'),
    ('public.identificar_material_movimiento()', 'f4c99fedee18c883e16056e6278bda5a', '7f3fa6dc37d5799173b1ba9ff95c5f28'),
    ('public.materiales_para_valorizar()', '3a03cd9ba9102ea9cc5fe97f2bc5b43c', '8c1071e0d2df5e728f1f9ff91d622125')
  ) as t(funcion, antes, despues)
  loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure(v.funcion);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', v.funcion;
    end if;
    if huella not in (v.antes, v.despues) then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', v.funcion;
    end if;
  end loop;
end $$;

create or replace function public.precio_de_salida(p_material uuid, p_en timestamp with time zone, p_precio numeric DEFAULT NULL::numeric, p_moneda text DEFAULT NULL::text, p_salida uuid DEFAULT NULL::uuid)
 RETURNS TABLE(precio numeric, moneda text, origen text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  select coalesce(p_precio, ing.precio_unitario, oc.precio_unitario, val.precio)::numeric,
         case when p_precio is not null then coalesce(p_moneda, ing.moneda, oc.moneda, val.moneda)
              when ing.precio_unitario is not null then ing.moneda
              when oc.precio_unitario is not null then oc.moneda
              else val.moneda end::text,
         case when p_precio is not null then 'SALIDA'
              when ing.precio_unitario is not null or oc.precio_unitario is not null then 'COMPRA'
              when val.precio is not null then 'LOGISTICA' end
    from (select coalesce((select m.unidad_desde from public.materiales m where m.id = p_material), '-infinity') as unidad_desde) hoy
    left join lateral (
      -- Primero se elige el último ingreso y después se mira si cede: al revés,
      -- se colaría una compra más vieja que los dos. `corregido`: lo escrito a
      -- mano ya lo corrigió Logística, y la OC del RQ no vuelve a pasar delante.
      select case when not c.cede then u.precio_unitario end as precio_unitario,
             case when not c.cede then u.moneda end as moneda,
             c.cede and u.origen <> 'DEVOLUCION' as corregido
        from (select i.precio_unitario, i.moneda, i.origen, i.registrado_en
                from public.movimientos_materiales i
               where i.material_id = p_material and i.tipo = 'INGRESO' and i.precio_unitario is not null
                 and i.moneda in ('PEN', 'USD') and i.registrado_en <= p_en
               order by (i.origen = 'DEVOLUCION'), i.registrado_en desc, i.id
               limit 1) u
        cross join lateral (
          select u.origen <> 'COMPRA' and exists (
            select 1 from public.valorizaciones_material x
             where x.material_id = p_material and x.vigente_desde <= p_en and x.vigente_desde > hoy.unidad_desde
               and (u.origen = 'DEVOLUCION' or x.vigente_desde > u.registrado_en)) as cede) c) ing on true
    left join lateral (
      -- Solo la OC de la línea de RQ que esta salida entrega: otra OC del material
      -- puede no haber llegado nunca.
      select cd.precio_unitario, c.moneda
        from public.movimientos_materiales m
        left join public.requerimiento_lineas rl on rl.id = m.requerimiento_linea_id
        join public.orden_compra_material_detalles cd
          on cd.requerimiento_detalle_id = m.requerimiento_detalle_id or cd.id = rl.orden_compra_detalle_id
        join public.ordenes_compra_materiales c on c.id = cd.orden_compra_id
       where m.id = p_salida and not coalesce(ing.corregido, false)
         and cd.precio_unitario >= 0 and c.moneda in ('PEN', 'USD') and c.creado_en <= p_en
         and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
       order by c.creado_en desc, cd.id
       limit 1) oc on true
    left join lateral (
      select v.precio, v.moneda
        from public.valorizaciones_material v
       where v.material_id = p_material and v.vigente_desde > hoy.unidad_desde
       order by (v.vigente_desde > p_en),
                case when v.vigente_desde <= p_en then v.vigente_desde end desc nulls last,
                v.vigente_desde, v.id
       limit 1) val on true;
end;
$function$;
comment on function public.precio_de_salida(uuid, timestamptz, numeric, text, uuid) is
  'El precio de una salida del almacén: el congelado, el del último ingreso (si no es de una OC, cede ante el que Logística fijó después), el de la OC de su línea de RQ o el que fijó Logística, hasta ese día y en la unidad de hoy. Lo usan el costeo del código, el de la OT y la Valorización (20270106120000).';
revoke all on function public.precio_de_salida(uuid, timestamptz, numeric, text, uuid) from public, anon, authenticated;

create or replace function public.identificar_material_movimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_material uuid; v_origen text; v_desde timestamptz; v_precio numeric; v_moneda text;
begin
  if new.requerimiento_detalle_id is not null then
    select om.material_id into v_material from public.requerimiento_material_detalles d
      join public.ot_materiales om on om.id=d.ot_material_id where d.id=new.requerimiento_detalle_id;
    if new.material_id is not null and new.material_id<>v_material then raise exception 'El material no coincide con la solicitud.'; end if;
    new.material_id:=v_material;
  end if;
  if new.material_id is null then raise exception 'Identifica el material del movimiento.'; end if;
  perform 1 from public.materiales where id=new.material_id for update;
  if new.tipo='INGRESO' and new.origen='COMPRA' then
    select d.precio_unitario,c.moneda into new.precio_unitario,new.moneda
      from public.orden_compra_material_detalles d join public.ordenes_compra_materiales c on c.id=d.orden_compra_id
      where d.id=new.orden_compra_detalle_id;
  end if;
  if new.tipo='DESPACHO' then
    -- Mantiene el criterio histórico: última entrada valorizada, priorizando la solicitud propia.
    -- Se congela al despachar, para que una compra posterior no cambie el costo de una OT.
    select m.precio_unitario,m.moneda,m.origen,m.registrado_en into new.precio_unitario,new.moneda,v_origen,v_desde
      from public.movimientos_materiales m
      where m.material_id=new.material_id and m.tipo='INGRESO' and m.precio_unitario is not null
        and m.moneda in('PEN','USD') and m.registrado_en<=new.registrado_en
      order by case when m.requerimiento_detalle_id=new.requerimiento_detalle_id then 0 else 1 end,
               (m.origen='DEVOLUCION'),m.registrado_en desc,m.id
      limit 1;
    -- La misma regla de `precio_de_salida`: lo que no vino de una OC cede ante el
    -- precio que Logística fijó después, si lo fijó en la unidad de hoy.
    if v_origen<>'COMPRA' then
      select v.precio,v.moneda into v_precio,v_moneda
        from public.valorizaciones_material v
        where v.material_id=new.material_id and v.vigente_desde<=new.registrado_en
          and v.vigente_desde>coalesce((select m.unidad_desde from public.materiales m where m.id=new.material_id),'-infinity')
          and (v_origen='DEVOLUCION' or v.vigente_desde>v_desde)
        order by v.vigente_desde desc,v.id
        limit 1;
      if found then new.precio_unitario:=v_precio; new.moneda:=v_moneda; end if;
    end if;
  end if;
  return new;
end $function$;
revoke all on function public.identificar_material_movimiento() from public, anon, authenticated;

-- Devuelve cuatro columnas más: hay que quitarla para cambiar lo que devuelve.
drop function if exists public.materiales_para_valorizar();
create function public.materiales_para_valorizar()
 RETURNS TABLE(material_id uuid, codigo text, descripcion text, unidad text, existencia numeric, ultima_compra numeric, moneda_compra text, precio numeric, moneda text, valorizado_en timestamp with time zone,
               compra_con_oc boolean, precio_costeo numeric, moneda_costeo text, origen_costeo text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.es_admin() or public.tiene_permiso('almacen.valorizar') or public.tiene_permiso('almacen.ver') or public.tiene_permiso('costos.ver')) then
    raise exception 'No tienes permiso para ver la valorización del almacén.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select e.material_id, e.codigo, e.descripcion, e.unidad, e.existencia::numeric,
         c.precio_unitario, c.moneda,
         v.precio, v.moneda, v.vigente_desde,
         c.origen = 'COMPRA', p.precio, p.moneda, p.origen
    from public.v_existencias_materiales e
    left join lateral public.precio_de_salida(e.material_id, now()) p on true
    left join lateral (
      -- La última compra, con OC o escrita a mano; lo devuelto no es una compra.
      select i.precio_unitario, i.moneda, i.origen
        from public.movimientos_materiales i
       where i.material_id = e.material_id and i.tipo = 'INGRESO' and i.origen <> 'DEVOLUCION'
         and i.precio_unitario is not null and i.moneda in ('PEN', 'USD') and i.registrado_en <= now()
       order by i.registrado_en desc, i.id limit 1) c on true
    left join lateral (
      select x.precio, x.moneda, x.vigente_desde from public.valorizaciones_material x
       where x.material_id = e.material_id
         and x.vigente_desde > coalesce((select m.unidad_desde from public.materiales m where m.id = e.material_id), '-infinity')
       order by x.vigente_desde desc, x.id limit 1) v on true
   order by e.descripcion;
end $function$;
comment on function public.materiales_para_valorizar() is
  'Lo que hay en almacén con su última compra (y si fue con OC), el precio que fijó Logística y el que usa el costeo. Pide almacen.valorizar, almacen.ver o costos.ver (20270106120000).';
revoke all on function public.materiales_para_valorizar() from public, anon;
grant execute on function public.materiales_para_valorizar() to authenticated;
