-- Las etapas de una OT no se borran solas, y el material comprado con otro no dice «Sin pedir».
--
-- Dos cosas que encontró la auditoría de la migración 20270111100000 y que ya
-- estaban antes:
--
-- 1. **Una pantalla vieja borraba la etapa que agregó otra persona.** Las etapas de
--    la OT se guardan todas juntas, y la que no venía en el envío se quitaba. Con
--    la OT abierta en dos pestañas, Diseño agregaba «Corte» en una y, al guardar
--    desde la otra, «Corte» desaparecía sin aviso, también con las fechas que
--    Administración ya le había puesto. Guardar por partes lo hace más probable: el
--    plan se edita varias veces. Ahora la pantalla dice qué etapas tenía a la vista
--    (`p_vistas`) y, si cambiaron entretanto, no se guarda nada y se dice qué cambió.
--    El mismo envío otra vez (la respuesta se perdió) pasa sin cambiar nada.
--
--    La función de tres datos se queda como envoltorio: la pantalla abierta desde
--    antes sigue guardando, pero para quitar una etapa tiene que volver a cargarse.
--
-- 2. **Lo comprado con otro material decía «Sin pedir».** Logística puede comprar otra
--    marca u otra medida para lo que pidió el área. La lista de Diseño contra lo
--    comprado mostraba lo pedido en cero, «Sin pedir», y lo comprado más abajo, «Fuera
--    de la lista», como si nadie lo hubiera pedido: alguien podía pedirlo otra vez. La
--    función nueva dice qué material se compró en lugar de cuál, para que la pantalla
--    los enlace. No mueve ninguna cantidad: cada fila sigue contando lo suyo.
--
-- La guarda es la de la 20270111100000: si la función que se reemplaza tiene un
-- texto que el repositorio no conoce, se detiene y lo dice.
do $$
declare
  v_actual text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_actual
    from pg_proc p where p.oid = to_regprocedure('public.guardar_etapas_libres(uuid, jsonb, uuid)');
  if v_actual is null then
    raise exception 'No existe la función public.guardar_etapas_libres: esta migración la espera.';
  end if;
  if v_actual not in ('fa1a540aac10f2138f6d2c964c25ded4', 'd84b686ce091f795fffb16089f7c20a1') then
    raise exception 'La función public.guardar_etapas_libres tiene en esta base un texto que el repositorio no conoce (md5 %). Aplicar antes la 20270111100000, o revisar.', v_actual;
  end if;
end $$;

-- 1. Las etapas se guardan sobre lo que se tenía a la vista ------------------------------------------
CREATE OR REPLACE FUNCTION public.guardar_etapas_libres(p_orden_id uuid, p_config jsonb, p_vistas jsonb, p_etapa_actividad uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_orden public.ordenes_trabajo%rowtype;
  v_item jsonb;
  v_pos integer;
  v_id uuid;
  v_nombre text;
  v_area uuid;
  v_peso numeric;
  v_total integer;
  v_etapa public.ot_etapas%rowtype;
  v_diseno uuid;
  v_actividad_area uuid;
  v_ahora jsonb;
  v_cambios text;
begin
  perform public.exigir_permiso('diseno.planos');
  select * into v_orden from public.ordenes_trabajo where id=p_orden_id for update;
  if not found then raise exception 'La OT no existe.'; end if;
  if v_orden.estado in ('ANULADA','ENTREGADA','FACTURADA','TERMINADA') then
    raise exception 'La OT % está cerrada.', v_orden.numero;
  end if;
  if jsonb_typeof(p_config) is distinct from 'array'
     or jsonb_array_length(p_config) not between 1 and 100 then
    raise exception 'Agrega entre 1 y 100 etapas.';
  end if;
  select count(*), coalesce(sum((x.item->>'peso_pct')::numeric),0)
    into v_total,v_peso from jsonb_array_elements(p_config) x(item);
  -- Diseño arma el plan por partes: guarda lo que ya sabe y completa después.
  -- Lo único que no se admite es pasarse del 100 %.
  if v_peso > 100 then
    raise exception 'Las etapas suman % %%: no pueden pasar de 100 %%. Baja el porcentaje de alguna.', trim_scale(v_peso);
  end if;
  if (select count(distinct x.item->>'id') from jsonb_array_elements(p_config) x(item)) <> v_total
    or (select count(distinct lower(btrim(x.item->>'nombre'))) from jsonb_array_elements(p_config) x(item)) <> v_total then
    raise exception 'No repitas nombres ni identificadores de etapa.';
  end if;
  for v_item in select value from jsonb_array_elements(p_config) loop
    v_id := (v_item->>'id')::uuid;
    v_nombre := btrim(v_item->>'nombre');
    v_area := (v_item->>'area_id')::uuid;
    v_peso := (v_item->>'peso_pct')::numeric;
    if v_id is null or v_nombre is null or length(v_nombre) not between 2 and 120
      or v_peso is null or v_peso <= 0 or v_peso > 100
      or not exists(select 1 from public.areas where id=v_area and activo) then
      raise exception 'Revisa el nombre, área y porcentaje de cada etapa.';
    end if;
    if exists(select 1 from public.ot_etapas where id=v_id and orden_id<>p_orden_id) then
      raise exception 'Una etapa pertenece a otra OT.';
    end if;
  end loop;
  -- Las etapas como están ahora, contra las que tenía a la vista quien guarda. Lo
  -- que cambió entretanto (la otra pestaña, la otra persona de Diseño) no se pisa:
  -- se dice qué cambió. El mismo envío otra vez no cambia nada y pasa.
  if v_orden.plan_etapas_manual then
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'area_id', e.area_id, 'peso_pct', e.peso_pct)
                              order by e.orden_secuencia, e.id), '[]'::jsonb)
      into v_ahora from public.ot_etapas e where e.orden_id=p_orden_id;
    if v_ahora is distinct from (select jsonb_agg(jsonb_build_object('id', (x.item->>'id')::uuid, 'nombre', btrim(x.item->>'nombre'),
                                                  'area_id', (x.item->>'area_id')::uuid, 'peso_pct', (x.item->>'peso_pct')::numeric(5,2)) order by x.n)
                                   from jsonb_array_elements(p_config) with ordinality x(item, n)) then
      if p_vistas is null then
        -- Una pantalla de antes de este cambio no dice qué tenía a la vista: guarda, pero no quita.
        if exists(select 1 from jsonb_array_elements(v_ahora) a(item)
                   where not exists(select 1 from jsonb_array_elements(p_config) x(item) where (x.item->>'id')::uuid=(a.item->>'id')::uuid)) then
          raise exception 'Vuelve a cargar la pantalla antes de guardar: así se ve qué etapas tiene ahora la OT % y no se quita ninguna sin querer.', v_orden.numero;
        end if;
      else
        if jsonb_typeof(p_vistas) <> 'array' then
          raise exception 'Vuelve a cargar la pantalla antes de guardar las etapas.';
        end if;
        with ahora as (
          select (a.item->>'id')::uuid as id, a.item->>'nombre' as nombre, (a.item->>'area_id')::uuid as area_id,
                 (a.item->>'peso_pct')::numeric as peso, a.n
            from jsonb_array_elements(v_ahora) with ordinality a(item, n)
        ), vista as (
          select (x.item->>'id')::uuid as id, x.item->>'nombre' as nombre, (x.item->>'area_id')::uuid as area_id,
                 (x.item->>'peso_pct')::numeric as peso, x.n
            from jsonb_array_elements(p_vistas) with ordinality x(item, n)
        ), cambio as (
          select 1 as tipo, a.n, format('se agregó «%s» (%s %%)', a.nombre, coalesce(trim_scale(a.peso), 0)) as texto
            from ahora a where not exists(select 1 from vista v where v.id=a.id)
          union all
          select 2, v.n, format('se quitó «%s»', v.nombre)
            from vista v where not exists(select 1 from ahora a where a.id=v.id)
          union all
          select 3, a.n, case
                   when a.nombre is distinct from v.nombre then format('«%s» ahora es «%s» (%s %%)', v.nombre, a.nombre, coalesce(trim_scale(a.peso), 0))
                   when a.area_id is distinct from v.area_id then format('«%s» pasó a otra área', a.nombre)
                   else format('«%s» pasó de %s a %s %%', a.nombre, coalesce(trim_scale(v.peso), 0), coalesce(trim_scale(a.peso), 0)) end
            from ahora a join vista v on v.id=a.id
           where (a.nombre, a.area_id, a.peso) is distinct from (v.nombre, v.area_id, v.peso)
        )
        select string_agg(c.texto, ', ' order by c.tipo, c.n) into v_cambios from cambio c;
        if v_cambios is null and (select jsonb_agg(a.item->'id' order by a.n) from jsonb_array_elements(v_ahora) with ordinality a(item, n))
             is distinct from (select jsonb_agg(to_jsonb((x.item->>'id')::uuid) order by x.n) from jsonb_array_elements(p_vistas) with ordinality x(item, n)) then
          v_cambios := 'cambió su orden';
        end if;
        if v_cambios is not null then
          raise exception 'Las etapas de la OT % cambiaron mientras las editabas: %. Lo tuyo no se guardó.', v_orden.numero, v_cambios;
        end if;
      end if;
    end if;
  end if;
  if not v_orden.plan_etapas_manual then
    if p_orden_id <> '78c95158-bddc-4398-b7b5-afa45cd0d8d0'::uuid then
      raise exception 'Esta OT histórica no admite cambios en sus etapas.';
    end if;
    if (select count(*) from public.ot_etapas where orden_id=p_orden_id) not in (0,14) then
      raise exception 'Revisa las etapas anteriores antes de convertir esta OT.';
    end if;
    if exists(select 1 from public.ot_etapas where orden_id=p_orden_id
       and (avance_porcentaje<>0 or horas_reales<>0 or fecha_inicio_real is not null
         or fecha_fin_real is not null))
      or exists(select 1 from public.ot_avances where orden_id=p_orden_id)
      or exists(select 1 from public.ot_etapa_reportes where orden_id=p_orden_id)
      or exists(select 1 from public.ot_actividades a join public.ot_actividad_avances av
        on av.actividad_id=a.id where a.orden_id=p_orden_id) then
      raise exception 'Esta OT ya tiene avances: sus etapas anteriores no se reemplazaron.';
    end if;
    if exists(select 1 from public.ot_planos where orden_id=p_orden_id and etapa_id is not null)
      or exists(select 1 from public.ot_actividades where orden_id=p_orden_id and etapa_id is not null) then
      raise exception 'Revisa los vínculos anteriores antes de convertir la OT.';
    end if;
    select id into v_diseno from public.areas where codigo='DIS' and activo;
    if (select count(*) from jsonb_array_elements(p_config) x(item)
        where x.item->>'area_id'=v_diseno::text) <> 1 then
      raise exception 'Agrega una etapa de Diseño para el plano existente.';
    end if;
    select area_id into v_actividad_area from public.ot_actividades where orden_id=p_orden_id;
    if (select count(*) from public.ot_actividades where orden_id=p_orden_id) <> 1
      or not exists(select 1 from jsonb_array_elements(p_config) x(item)
        where x.item->>'id'=p_etapa_actividad::text
          and x.item->>'area_id'=v_actividad_area::text) then
      raise exception 'Vincula la actividad existente a una etapa de su área.';
    end if;
  end if;
  for v_etapa in select * from public.ot_etapas e where e.orden_id=p_orden_id
    and not exists(select 1 from jsonb_array_elements(p_config) x(item)
      where x.item->>'id'=e.id::text) for update
  loop
    if v_etapa.avance_porcentaje<>0 or v_etapa.horas_reales<>0
       or v_etapa.fecha_inicio_real is not null or v_etapa.fecha_fin_real is not null
       or exists(select 1 from public.ot_avances where etapa_id=v_etapa.id)
       or exists(select 1 from public.ot_etapa_reportes where etapa_id=v_etapa.id)
       or exists(select 1 from public.ot_planos where etapa_id=v_etapa.id)
       or exists(select 1 from public.ot_actividades where etapa_id=v_etapa.id)
       or exists(select 1 from public.ot_materiales where etapa_id=v_etapa.id)
       or exists(select 1 from public.ot_bitacora where etapa_id=v_etapa.id) then
      raise exception 'La etapa % ya tiene avance o trabajo vinculado; reasígnalo antes de quitarla.', v_etapa.nombre;
    end if;
    -- Administración le puso fechas después de que se abrió la pantalla.
    if v_orden.plan_etapas_manual and p_vistas is not null
       and not exists(select 1 from jsonb_array_elements(p_vistas) x(item)
                       where (x.item->>'id')::uuid=v_etapa.id
                         and (x.item->>'inicio')::date is not distinct from v_etapa.fecha_inicio_programada
                         and (x.item->>'fin')::date is not distinct from v_etapa.fecha_fin_programada) then
      raise exception 'Las etapas de la OT % cambiaron mientras las editabas: Administración programó las fechas de «%», que ibas a quitar. Lo tuyo no se guardó.',
        v_orden.numero, v_etapa.nombre;
    end if;
    delete from public.ot_etapas where id=v_etapa.id;
  end loop;
  if not v_orden.plan_etapas_manual then
    perform set_config('metalwork.convirtiendo_etapas', p_orden_id::text, true);
    update public.ordenes_trabajo set plan_etapas_manual=true where id=p_orden_id;
  end if;
  for v_item,v_pos in select value, ordinality::integer
    from jsonb_array_elements(p_config) with ordinality
  loop
    v_id := (v_item->>'id')::uuid;
    v_nombre := btrim(v_item->>'nombre');
    v_area := (v_item->>'area_id')::uuid;
    v_peso := (v_item->>'peso_pct')::numeric;
    insert into public.ot_etapas (id,orden_id,etapa_catalogo_id,nombre,orden_secuencia,area_id,peso_pct)
      values (v_id,p_orden_id,null,v_nombre,v_pos,v_area,v_peso)
    on conflict (id) do update set nombre=excluded.nombre,
      orden_secuencia=excluded.orden_secuencia,area_id=excluded.area_id,peso_pct=excluded.peso_pct;
  end loop;
  if not v_orden.plan_etapas_manual then
    update public.ot_planos set etapa_id=(select e.id from public.ot_etapas e
      join public.areas a on a.id=e.area_id where e.orden_id=p_orden_id and a.codigo='DIS')
      where orden_id=p_orden_id;
    update public.ot_actividades set etapa_id=p_etapa_actividad where orden_id=p_orden_id;
    perform public.recalcular_etapa_desde_actividades(p_etapa_actividad);
    perform public.recalcular_etapa_desde_actividades((select etapa_id from public.ot_planos where orden_id=p_orden_id limit 1));
  end if;
  perform public.ot_recalcular_avance(p_orden_id);
  return v_total;
end;
$function$;

revoke all on function public.guardar_etapas_libres(uuid, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.guardar_etapas_libres(uuid, jsonb, jsonb, uuid) to authenticated;
comment on function public.guardar_etapas_libres(uuid, jsonb, jsonb, uuid) is
  'Diseño (diseno.planos) guarda las etapas de una OT, por partes y hasta el 100 %. p_vistas son las etapas que la pantalla tenía a la vista, con sus fechas programadas: si la OT ya no está así, no se guarda y se dice qué cambió. Vacía (null), guarda pero no quita ninguna.';

create or replace function public.guardar_etapas_libres(p_orden_id uuid, p_config jsonb, p_etapa_actividad uuid default null::uuid)
 returns integer
 language sql
 security definer
 set search_path to 'public'
as $function$
  -- La llamada de antes: sin decir qué se tenía a la vista, no quita etapas.
  select public.guardar_etapas_libres(p_orden_id, p_config, null::jsonb, p_etapa_actividad);
$function$;
comment on function public.guardar_etapas_libres(uuid, jsonb, uuid) is
  'La llamada de antes de la migración 20270111200000: guarda las etapas, pero no quita ninguna, porque no dice cuáles tenía a la vista la pantalla.';

-- 2. Qué se compró en lugar de qué -------------------------------------------------------------------
create or replace function public.codigo_interno_reemplazos_de_material(p_codigo text)
 returns table(pedido_id uuid, puesto_id uuid)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  perform public.exigir_ver_codigos_de_diseno();
  if v_codigo is null then
    return;
  end if;
  return query
  -- Las OC que cuentan como compradas en codigo_interno_materiales_comparados.
  select distinct l.material_id, d.material_id
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
    join public.orden_compra_material_detalles d on d.id = l.orden_compra_detalle_id
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
   where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo
     and d.material_id <> l.material_id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     -- Al insumo que no le faltaba nada no se le compró, salvo que a ninguno le faltara.
     and (l.cantidad > coalesce(l.cantidad_en_stock, 0)
          or not exists (select 1 from public.requerimiento_lineas o
                          where o.orden_compra_detalle_id = d.id and o.cantidad > coalesce(o.cantidad_en_stock, 0)));
end;
$function$;

revoke all on function public.codigo_interno_reemplazos_de_material(text) from public, anon;
grant execute on function public.codigo_interno_reemplazos_de_material(text) to authenticated;
comment on function public.codigo_interno_reemplazos_de_material(text) is
  'Por código interno, el material que Logística compró en lugar del que pidió el RQ: otra marca u otra medida. Sin cantidades: las lleva cada material en codigo_interno_materiales_comparados. La lee quien ve lo que Diseño carga por código.';
