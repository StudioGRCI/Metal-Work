-- =============================================================================
-- LAS ETAPAS Y LOS MATERIALES DE DISEÑO DICEN LO QUE HAY
-- -----------------------------------------------------------------------------
-- Tres cuentas de Diseño que no decían lo que pasa (supervisión del 23/12/2026,
-- punto 11). No toca ningún dato, ningún permiso ni ninguna pantalla.
--
-- 1. Las etapas de una OT se guardan por partes. La pantalla lo promete («Puedes
--    guardar por partes: lo que falte para el 100 % queda por contemplar») desde
--    la 20261001220000, pero esa migración nunca entró a producción: solo entró
--    su otra mitad, el avance que cuenta lo no contemplado. Allá
--    `guardar_etapas_libres` seguía exigiendo que los porcentajes sumaran 100 y
--    Diseño no podía guardar un plan a medias. Aquí va la misma función, letra
--    por letra, para que producción y el repositorio queden iguales.
--
-- 2. Lo comprado de una OC que junta varios códigos. Logística compra en una sola
--    OC los insumos de varios requerimientos, y esa OC no lleva código propio
--    (migración 20261016700000). La comparación de Diseño miraba solo el código de
--    la OC, así que la compra no salía en ninguno: «comprado 0» de algo ya
--    comprado, con riesgo de pedirlo dos veces. Ahora cada línea se reparte entre
--    los códigos de sus insumos con la misma cuenta del costeo
--    (`codigo_interno_lineas`): en proporción a lo que faltaba y, si nada
--    faltaba, a partes iguales. La línea sin insumos va entera al código de la OC,
--    como antes. El check 383 compara las dos cuentas: si una cambia sin la otra,
--    falla.
--
-- 3. Una etapa vencida se cuenta una vez. Las actividades del cronograma del área
--    van dentro de su etapa, y la lista de Diseño y Seguimiento las sumaba como si
--    fueran etapas: «0 de 1 etapas, 5 vencidas», cuando Tiempos de entrega decía 1.
--    Ahora la etapa vencida cuenta una vez, ella y lo que lleva dentro, que es la
--    regla de Tiempos de entrega (check 461).
--
-- Idempotente. Checks 383 y 710.
-- =============================================================================

-- Guarda: acepta el texto que cada función tiene hoy y el de esta migración. Con
-- cualquier otro (un arreglo pegado a mano en el editor), se detiene y lo dice.
do $$
declare
  v record;
  v_actual text;
begin
  for v in
    select * from (values
      -- La de producción (20260929228000) y la de la 20261001220000, que es la de aquí.
      ('guardar_etapas_libres', 'c4d76f35112f79fa59ccd4fb7a3e89e2', 'fa1a540aac10f2138f6d2c964c25ded4'),
      ('codigo_interno_materiales_comparados', '8e8fc2bb0052ac18d114da46bb21900c', 'dc302130ccf126b19ef5c2369ffd3a2c'),
      ('codigos_internos_de_diseno', 'fd80b28afec327cb49a5635f5839a2a6', '91bbd5b2349d898a807a212826ec5a5c')
    ) as t(nombre, antes, despues)
  loop
    select md5(replace(p.prosrc, E'\r', '')) into v_actual
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = v.nombre;
    if v_actual is null then
      raise exception 'No existe la función public.%: esta migración la espera.', v.nombre;
    end if;
    if v_actual not in (v.antes, v.despues) then
      raise exception 'La función public.% tiene en esta base un texto que el repositorio no conoce (md5 %). Revisar antes de reemplazarla.', v.nombre, v_actual;
    end if;
  end loop;
end $$;

-- 1. Las etapas de la OT se guardan por partes -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guardar_etapas_libres(p_orden_id uuid, p_config jsonb, p_etapa_actividad uuid DEFAULT NULL::uuid)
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

-- 2. Lo comprado, repartido entre los códigos de la OC -----------------------------------------------
CREATE OR REPLACE FUNCTION public.codigo_interno_materiales_comparados(p_codigo text)
 RETURNS TABLE(material_id uuid, material_codigo text, material text, unidad text, disenado numeric, comprado numeric, salido numeric, en_la_lista boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  perform public.exigir_ver_codigos_de_diseno();
  if v_codigo is null then
    return;
  end if;
  return query
  with lista as (
    select m.material_id, sum(m.cantidad) as cantidad
      from public.codigo_materiales m
     where m.codigo_interno = v_codigo and m.quitado_en is null
     group by m.material_id
  ), porcion as (
    -- Lo que faltaba de los insumos que cubre cada línea de OC, por el código de su
    -- RQ. Es la misma cuenta de codigo_interno_lineas: si cambia allá, cambia aquí.
    select rl.orden_compra_detalle_id as detalle_id, public.normalizar_codigo_interno(rq.codigo_interno) as codigo,
           sum(greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0))::numeric as falta
      from public.requerimiento_lineas rl
      join public.requerimientos rq on rq.id = rl.requerimiento_id
     where rl.orden_compra_detalle_id is not null
     group by 1, 2
  ), reparto as (
    -- La parte de la línea que va a cada código; si nada faltaba, a partes iguales.
    select p.detalle_id, p.codigo,
           coalesce(p.falta / nullif(sum(p.falta) over (partition by p.detalle_id), 0),
                    1.0 / count(*) over (partition by p.detalle_id))::numeric as parte
      from porcion p
  ), compra as (
    -- La línea sin insumos (la directa, o la OC de antes) va entera al código de la OC.
    select d.material_id, round(sum(d.cantidad * coalesce(r.parte, 1)), 3) as cantidad
      from public.ordenes_compra_materiales c
      join public.orden_compra_material_detalles d on d.orden_compra_id = c.id
      left join reparto r on r.detalle_id = d.id
     where coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno)) = v_codigo
       -- Al código que no le faltaba nada no le toca parte: no sale con «Comprado 0».
       and coalesce(r.parte, 1) > 0
       and c.aprobacion not in ('RECHAZADA', 'ANULADA')
       and d.material_id is not null
     group by d.material_id
  ), salida as (
    select mv.material_id, sum(l.cantidad) as cantidad
      from public.codigo_interno_lineas(v_codigo, false) l
      join public.movimientos_materiales mv on mv.id = l.referencia_id
     where l.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO')
     group by mv.material_id
  ), todos as (
    select x.material_id from lista x union select c.material_id from compra c union select s.material_id from salida s
  )
  select t.material_id, mat.codigo::text, mat.descripcion::text, um.codigo::text,
         l.cantidad, coalesce(c.cantidad, 0), coalesce(s.cantidad, 0), l.material_id is not null
    from todos t
    join public.materiales mat on mat.id = t.material_id
    left join public.unidades_medida um on um.id = mat.unidad_medida_id
    left join lista l on l.material_id = t.material_id
    left join compra c on c.material_id = t.material_id
    left join salida s on s.material_id = t.material_id
   order by (l.material_id is null), mat.descripcion;
end;
$function$;

comment on function public.codigo_interno_materiales_comparados(text) is
  'Material por material de un código interno: lo que puso Diseño en su lista, lo comprado y lo salido del almacén menos lo devuelto. Comprado es lo pedido en las OC que no están rechazadas ni anuladas; la línea que junta insumos de varios códigos se reparte entre ellos con la misma cuenta de codigo_interno_lineas (migración 20270111100000).';

-- 3. La etapa vencida cuenta una vez -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.codigos_internos_de_diseno()
 RETURNS TABLE(codigo text, unidad text, planos integer, planos_por_recibir integer, materiales integer, etapas integer, etapas_terminadas integer, etapas_vencidas integer, etapa_actual text, etapa_actual_area text, etapa_actual_fin date, ultimo_cambio timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
-- obs-diseno-2026-11-06
declare
  v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('diseno.codigos') or public.tiene_permiso('codigos_internos.ver')
              or public.tiene_permiso('codigos_internos.seguimiento')
              or public.tiene_permiso('diseno.materiales')) then
    raise exception 'No tienes permiso para ver los códigos internos de Diseño.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with conocido as (
    select public.normalizar_codigo_interno(u.codigo_interno) as codigo from public.unidades u where u.activo and u.codigo_interno is not null
    union select public.normalizar_codigo_interno(r.codigo_interno) from public.requerimientos r where r.estado <> 'ANULADO'
    union select public.normalizar_codigo_interno(c.codigo_interno) from public.ordenes_compra_materiales c
           where c.codigo_interno is not null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
    union select public.normalizar_codigo_interno(s.codigo_interno) from public.ordenes_servicio s
           where s.codigo_interno is not null and s.estado <> 'ANULADA'
    union select public.normalizar_codigo_interno(d.codigo_interno) from public.reportes_diarios d where d.anulado_en is null
    union select public.normalizar_codigo_interno(v.codigo_interno) from public.registro_vehiculos v
           where v.codigo_interno is not null and v.anulado_en is null
    union select p.codigo_interno from public.codigo_planos p
    union select m.codigo_interno from public.codigo_materiales m where m.quitado_en is null
    union select e.codigo_interno from public.codigo_etapas e where e.quitada_en is null
    union select x.codigo_interno from public.codigo_dxf x where x.quitado_en is null
  ), unidad as (
    select public.normalizar_codigo_interno(u.codigo_interno) as codigo,
           string_agg(distinct nullif(concat_ws(' · ', nullif(btrim(u.placa), ''), nullif(btrim(concat_ws(' ', u.marca, u.modelo)), '')), ''), ', ') as texto
      from public.unidades u where u.codigo_interno is not null group by 1
  ), plano as (
    select p.codigo_interno as codigo, count(*)::integer as planos,
           count(*) filter (where r.recibido_en is null)::integer as por_recibir,
           max(greatest(p.actualizado_en, r.subido_en, r.recibido_en)) as cambio
      from public.codigo_planos p
      left join lateral (select x.* from public.codigo_plano_revisiones x where x.plano_id = p.id order by x.revision desc limit 1) r on true
     where p.anulado_en is null
     group by p.codigo_interno
  ), material as (
    select m.codigo_interno as codigo, count(*)::integer as materiales, max(m.actualizado_en) as cambio
      from public.codigo_materiales m where m.quitado_en is null group by m.codigo_interno
  ), etapa as (
    select e.codigo_interno as codigo, (count(*) filter (where e.padre_id is null))::integer as etapas,
           (count(*) filter (where e.padre_id is null and e.fin_real is not null))::integer as terminadas,
           -- La etapa vencida cuenta una vez, ella y las actividades que lleva dentro.
           (count(distinct coalesce(e.padre_id, e.id)) filter (where e.fin_real is null and e.fin_plan < v_hoy))::integer as vencidas,
           max(e.actualizado_en) as cambio
      from public.codigo_etapas e where e.quitada_en is null group by e.codigo_interno
  ), actual as (
    select distinct on (e.codigo_interno) e.codigo_interno as codigo, e.nombre, a.nombre as area, e.fin_plan
      from public.codigo_etapas e
      left join public.areas a on a.id = e.area_id
     where e.quitada_en is null and e.fin_real is null and e.padre_id is null
     order by e.codigo_interno, e.orden
  ), dxf as (
    select x.codigo_interno as codigo, max(x.actualizado_en) as cambio
      from public.codigo_dxf x where x.quitado_en is null group by x.codigo_interno
  )
  select c.codigo, u.texto, coalesce(p.planos, 0), coalesce(p.por_recibir, 0), coalesce(m.materiales, 0),
         coalesce(e.etapas, 0), coalesce(e.terminadas, 0), coalesce(e.vencidas, 0), ac.nombre::text, ac.area::text, ac.fin_plan,
         nullif(greatest(coalesce(p.cambio, '-infinity'), coalesce(m.cambio, '-infinity'), coalesce(e.cambio, '-infinity'),
                         coalesce(x.cambio, '-infinity')), '-infinity')
    from conocido c
    left join unidad u on u.codigo = c.codigo
    left join plano p on p.codigo = c.codigo
    left join material m on m.codigo = c.codigo
    left join etapa e on e.codigo = c.codigo
    left join actual ac on ac.codigo = c.codigo
    left join dxf x on x.codigo = c.codigo
   where c.codigo is not null and c.codigo <> 'PLANTA'
   order by 12 desc nulls last, 1;
end;
$function$;
