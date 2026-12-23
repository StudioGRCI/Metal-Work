-- El área de una etapa con trabajo no cambia, y la lista de Diseño dice lo que ya se pidió y lo que se devolvió.
--
-- Lo que encontró la auditoría de la 20270111200000 y que ya estaba antes, y lo que
-- quedó pendiente de la 20270102100000 (la 4):
--
-- 1. **Cambiar el área de una etapa dejaba a la supervisión sin sus actividades.**
--    Producción crea «Soldar» en la etapa «Corte»; Diseño pasa «Corte» a Maestranza
--    y se guarda sin aviso. «Soldar» queda en Producción dentro de una etapa de
--    Maestranza: su supervisor ya no la puede corregir, porque el formulario solo le
--    ofrece las etapas de su área, y su avance mueve la etapa de otro. La regla ya
--    estaba del lado de la actividad (`validar_vinculo_etapa`); faltaba del lado de
--    la etapa. Lo mismo con los materiales pedidos para la etapa.
--
-- 2. **Dos que guardaban a la vez chocaban, o se cruzaban.** «Programar fechas»
--    tomaba primero la etapa y después la OT; «Guardar etapas», al revés: a uno de los
--    dos le salía que había que repetir. Lo mismo dos supervisores que creaban una
--    tarea en la misma etapa a la vez. Ahora todos empiezan por la OT, también el
--    avance del taller, y uno espera al otro. La actividad, el plano y el material que
--    se registran también esperan a que Diseño termine de guardar: si no, entraban en
--    la etapa que en ese momento cambiaba de área, o salía un aviso que no decía qué
--    pasó.
--
-- 3. **Lo ya pedido decía «Sin pedir».** La lista de Diseño contra lo comprado mira las
--    OC y el almacén, no los requerimientos: el material que ya va en un RQ y
--    todavía no se compra salía igual que el que nadie pidió, y alguien podía
--    pedirlo otra vez. La función da ahora cuánto va en requerimientos vivos sin
--    estar en una OC ni haber salido. Lo que Almacén prestó a otro código de lo que
--    tenía separado y ya se pidió reponer cuenta una vez, no dos.
--
-- 4. **Lo devuelto al proveedor sin reposición seguía contando como comprado.** La
--    20270102100000 ya lo descuenta del costeo; aquí, la misma regla para la lista
--    de Diseño, con sus dos funciones: cuánto volvió de cada línea de OC y cuánto le
--    quedó a cada insumo.
--
-- 5. **Un plano con materiales no se podía quitar, y lo decía en inglés.** Al borrarlo,
--    la llave de `ot_materiales` vaciaba también la OT de cada línea, que es
--    obligatoria. Ahora vacía solo el plano: el material se queda en la lista de la
--    OT, sin plano. Y si no se puede quitar (ya tiene PDF, un material suyo ya va en
--    un requerimiento, o quedaría repetido), se dice cuál es el motivo.
-- 6. La lista de materiales de la OT no decía de qué etapa es cada uno cuando la
--    etapa la puso Diseño, y no se entendía por qué no se le podía cambiar el área.
--
-- Va después de la 20270102100000 y de la 20270111200000. La guarda es la misma de
-- siempre: si una función que se reemplaza tiene un texto que el repositorio no
-- conoce, se detiene y lo dice.
do $$
declare
  v record;
begin
  if to_regprocedure('public.compras_devueltas_sin_reponer()') is null or to_regprocedure('public.insumos_que_quedan_tras_devolver()') is null then
    raise exception 'Falta aplicar antes la 20270102100000 (lo devuelto al proveedor sin reposición).';
  end if;
  for v in
    select f.firma, f.conocidas, (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = to_regprocedure('public.' || f.firma)) as actual
      from (values
        ('validar_vinculo_etapa()', array['824abf52932cc6088e966bdbc7648577', '23d3fa2e87f4198264bca6f3b3e31902']),
        ('validar_area_material_etapa()', array['5c8824af3bb8d014671af823073427ee', '889a7ca1da51a1739643d2fdca071b29']),
        ('programar_etapa_administracion(uuid, date, date)', array['f63df8109fc05a953c6039964c47149a', '26c0213ddcc44add7efb0937c3fb8422']),
        ('recalcular_etapa_desde_actividades(uuid)', array['de398a4b36964e906667cb2fca7c174e', 'efe7b0751be465fe4b61fa65e0ba9ccc']),
        ('fn_avance_mueve_etapa()', array['f6249e26e1310d105553aabe92feda63', '3d6b127fe6b7eef78dff62f8a0a2e89f']),
        ('fn_plano_no_se_borra_con_trabajo()', array['f610e82fa7528b23d66a4c4f698a97ea', '1a5a2756d04224bed53c34aea9c8b40b']),
        ('asignar_equipo_diseno(uuid, text, jsonb)', array['bb22482110b7583bc359b80f533d5846', 'e53ed8549dcaa1853f335d98a2ccfbb4']),
        ('codigo_interno_compra_por_insumo(text)', array['3617d1419f5fac203b92380f86697dc1', '9ef280c403d12022bd6089334627f2aa']),
        ('codigo_interno_materiales_comparados(text)', array['7ddfd28c726754dc99515daac2bd6159', 'eff3dce43763373bf3a33c22ec018171'])
      ) as f(firma, conocidas)
  loop
    if v.actual is null then
      raise exception 'No existe la función public.%: esta migración la espera. Aplicar antes la 20270111200000.', v.firma;
    end if;
    if v.actual <> all (v.conocidas) then
      raise exception 'La función public.% tiene en esta base un texto que el repositorio no conoce (md5 %). Aplicar antes la 20270111200000, o revisar.', v.firma, v.actual;
    end if;
  end loop;
end $$;

-- 1. La etapa con trabajo de un área se queda en esa área --------------------------------------------
create or replace function public.fn_etapa_conserva_su_area()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v_nueva public.areas%rowtype;
  v_que text;
  v_de text;
begin
  if new.area_id is not distinct from old.area_id then
    return new;
  end if;
  select * into v_nueva from public.areas where id = new.area_id;
  -- Lo que quedaría en una etapa de otra área. Lo que ya es del área nueva no
  -- estorba: así se endereza una etapa que quedó cruzada antes de esta regla.
  select 'actividades', string_agg(distinct ar.nombre, ' y ') into v_que, v_de
    from public.ot_actividades a join public.areas ar on ar.id = a.area_id
   where a.etapa_id = old.id and a.area_id is distinct from new.area_id;
  if v_de is null then
    select 'materiales', string_agg(distinct coalesce(ar.nombre, m.area_destino), ' y ') into v_que, v_de
      from public.ot_materiales m left join public.areas ar on ar.codigo = m.area_destino
     where m.etapa_id = old.id and m.area_destino is distinct from v_nueva.codigo;
  end if;
  if v_de is not null then
    raise exception 'La etapa «%» ya tiene % de %: no puede pasar a %. Déjala en % y agrega otra etapa para %.',
      old.nombre, v_que, v_de, coalesce(v_nueva.nombre, 'otra área'),
      coalesce((select a.nombre from public.areas a where a.id = old.area_id), 'su área'), coalesce(v_nueva.nombre, 'esa área');
  end if;
  return new;
end;
$$;
revoke all on function public.fn_etapa_conserva_su_area() from public, anon, authenticated;
comment on function public.fn_etapa_conserva_su_area() is
  'Disparador de ot_etapas: el área de una etapa no cambia mientras tenga actividades o materiales de otra área. Migración 20270111300000.';
create or replace trigger trg_etapa_conserva_su_area
  before update of area_id on public.ot_etapas
  for each row execute function public.fn_etapa_conserva_su_area();

-- 2. Todos empiezan por la OT: uno espera al otro ----------------------------------------------------
create or replace function public.validar_vinculo_etapa()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_manual boolean; v_area uuid; v_etapa text; v_de text;
begin
  -- Espera a que Diseño termine de guardar las etapas (guardar_etapas_libres toma la
  -- OT): lo que sigue mira la etapa como quedó. Es el candado más suave, el de quien
  -- registra algo de la OT: no detiene a nadie más.
  select plan_etapas_manual into v_manual from public.ordenes_trabajo where id = new.orden_id for key share;
  if tg_table_name = 'ot_planos' and new.etapa_id is null then
    raise exception 'Primero crea y elige una etapa de esta OT para este plano.';
  end if;
  if tg_table_name = 'ot_actividades' and v_manual and new.etapa_id is null then
    raise exception 'Elige la etapa de esta OT antes de registrar el trabajo.';
  end if;
  if new.etapa_id is not null then
    select e.area_id, e.nombre, ar.nombre into v_area, v_etapa, v_de
      from public.ot_etapas e left join public.areas ar on ar.id = e.area_id
     where e.id = new.etapa_id and e.orden_id = new.orden_id;
    if not found then raise exception 'Esa etapa no está en esta OT. Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.'; end if;
    if tg_table_name = 'ot_actividades' then
      if v_area is distinct from new.area_id then
        raise exception 'La etapa «%» es de %: esta actividad va en una etapa de %. Si Diseño la acaba de cambiar, vuelve a cargar la pantalla.',
          v_etapa, coalesce(v_de, 'ningún área'), coalesce((select a.nombre from public.areas a where a.id = new.area_id), 'su área');
      end if;
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.validar_area_material_etapa()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_area text; v_etapa text; v_de text;
begin
  -- Como la actividad: espera a que Diseño termine de guardar las etapas, y dice qué pasó.
  perform 1 from public.ordenes_trabajo where id = new.orden_id for key share;
  if new.etapa_id is not null then
    select a.codigo, e.nombre, a.nombre into v_area, v_etapa, v_de
      from public.ot_etapas e left join public.areas a on a.id = e.area_id
     where e.id = new.etapa_id and e.orden_id = new.orden_id;
    if not found then raise exception 'Esa etapa no está en esta OT. Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.'; end if;
    if v_area is distinct from new.area_destino then
      raise exception 'La etapa «%» es de %: este material va en una etapa de %. Si Diseño la acaba de cambiar, vuelve a cargar la pantalla.',
        v_etapa, coalesce(v_de, 'ningún área'), coalesce((select a.nombre from public.areas a where a.codigo = new.area_destino), 'su área');
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.programar_etapa_administracion(p_etapa_id uuid, p_inicio date, p_fin date)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_orden text;
  v_orden_id uuid;
  v_estado public.estado_ot;
  v_inicio date;
  v_fin date;
begin
  perform public.exigir_permiso('ordenes.editar');
  if public.mi_rol() is distinct from 'ADMINISTRACION' then
    raise exception 'Solo Administración programa las fechas de las etapas.';
  end if;
  -- Primero la OT y después la etapa, como guardar_etapas_libres: al revés, los dos
  -- se esperaban uno al otro y a uno le tocaba repetir.
  perform 1 from public.ordenes_trabajo o
    where o.id = (select e.orden_id from public.ot_etapas e where e.id = p_etapa_id) for no key update;
  select o.numero, o.id, o.estado into v_orden, v_orden_id, v_estado
    from public.ot_etapas e join public.ordenes_trabajo o on o.id = e.orden_id
   where e.id = p_etapa_id for no key update of e;
  if not found then raise exception 'Esa etapa ya no está: Diseño la quitó. Vuelve a cargar la pantalla.'; end if;
  if v_estado in ('ANULADA', 'ENTREGADA', 'FACTURADA', 'TERMINADA') then
    raise exception 'La OT % ya está cerrada; no se puede programar', v_orden;
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio then
    raise exception 'Indique inicio y fin válidos para la etapa de la OT %', v_orden;
  end if;
  update public.ot_etapas
     set fecha_inicio_programada = p_inicio, fecha_fin_programada = p_fin
   where id = p_etapa_id
     and (fecha_inicio_programada, fecha_fin_programada)
         is distinct from (p_inicio, p_fin);
  if not exists (select 1 from public.ot_etapas where orden_id = v_orden_id
      and (fecha_inicio_programada is null or fecha_fin_programada is null)) then
    select min(fecha_inicio_programada), max(fecha_fin_programada)
      into v_inicio, v_fin from public.ot_etapas where orden_id = v_orden_id;
    update public.ordenes_trabajo set
      fecha_inicio_programada = v_inicio, fecha_fin_programada = v_fin
    where id = v_orden_id
      and (fecha_inicio_programada, fecha_fin_programada)
          is distinct from (v_inicio, v_fin);
  end if;
  return p_etapa_id;
end;
$function$;

create or replace function public.recalcular_etapa_desde_actividades(p_etapa_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_manual boolean;
  v_peso numeric;
  v_avance numeric;
  v_estado public.estado_etapa_ot;
  v_inicio_antes timestamptz;
  v_fin_antes timestamptz;
  v_por_tareas boolean;
  v_primer date;
  v_ultimo date;
  v_inicio timestamptz;
  v_fin timestamptz;
begin
  -- Primero la OT y después la etapa, como todos los que escriben las dos: el avance
  -- de la etapa mueve el de la OT, y al revés chocaba con quien programa las fechas.
  -- Los candados son los de un cambio que no toca la llave: el que registra otra
  -- tarea en la misma etapa ya la tiene nombrada, y con uno más fuerte se esperaban
  -- los dos.
  perform 1 from public.ordenes_trabajo o
    where o.id = (select e.orden_id from public.ot_etapas e where e.id = p_etapa_id) and o.plan_etapas_manual for no key update;
  select o.plan_etapas_manual, e.peso_pct, e.estado, e.fecha_inicio_real, e.fecha_fin_real
    into v_manual, v_peso, v_estado, v_inicio_antes, v_fin_antes
    from public.ot_etapas e join public.ordenes_trabajo o on o.id = e.orden_id
   where e.id = p_etapa_id for no key update of e;
  if not found or not v_manual or v_peso is null or v_estado = 'OMITIDA' then return; end if;
  select coalesce(round(sum(a.peso_pct * least(100, coalesce(av.avance,0)))
                    / nullif(sum(a.peso_pct),0),2),0)
    into v_avance
    from public.ot_actividades a
    left join lateral (
      select sum(x.avance_pct) as avance from public.ot_actividad_avances x
       where x.actividad_id = a.id
    ) av on true
   where a.etapa_id = p_etapa_id;
  -- Si todas las actividades tienen peso cero, cada una pesa igual.
  if exists (select 1 from public.ot_actividades where etapa_id=p_etapa_id)
     and not exists (select 1 from public.ot_actividades where etapa_id=p_etapa_id and peso_pct>0) then
    select round(avg(least(100, coalesce(av.avance,0))),2) into v_avance
      from public.ot_actividades a
      left join lateral (
        select sum(x.avance_pct) as avance from public.ot_actividad_avances x
         where x.actividad_id=a.id
      ) av on true where a.etapa_id=p_etapa_id;
  end if;
  -- Una etapa de Diseño sin tareas de taller se mide por las revisiones de
  -- sus planos: cada área cuenta una sola vez, con su versión más reciente.
  if not exists (select 1 from public.ot_actividades where etapa_id=p_etapa_id)
     and exists (select 1 from public.ot_planos where etapa_id=p_etapa_id) then
    select coalesce(round(sum(coalesce(nullif(p.peso_pct,0),1) *
      case when p.fecha_entrega is null then 0
           else coalesce(v.aprobadas * 100.0 / nullif(v.total,0),0) end)
      / nullif(sum(coalesce(nullif(p.peso_pct,0),1)),0),2),0)
      into v_avance
      from public.ot_planos p
      left join lateral (
        select count(*) as total,
          count(*) filter (where ultimo.estado in ('APROBADO','RECIBIDO')) as aprobadas
          from (select distinct on (area_id) estado
                  from public.ot_plano_versiones where plano_id=p.id
                 order by area_id,revision desc) ultimo
      ) v on true
     where p.etapa_id=p_etapa_id;
  end if;

  -- Las fechas reales salen de los días que dicen los reportes.
  v_por_tareas := exists (select 1 from public.ot_actividades where etapa_id = p_etapa_id);
  if v_por_tareas then
    select min(x.fecha), max(x.fecha) into v_primer, v_ultimo
      from public.ot_actividad_avances x
      join public.ot_actividades a on a.id = x.actividad_id
     where a.etapa_id = p_etapa_id;
    v_inicio := (v_primer + time '12:00') at time zone 'America/Lima';
    v_fin := case when v_avance >= 100 then (v_ultimo + time '12:00') at time zone 'America/Lima' end;
  else
    -- Por planos: la fecha en que cambió de estado, que pone el trigger.
    v_inicio := v_inicio_antes;
    v_fin := case when v_avance >= 100 then v_fin_antes end;
  end if;

  update public.ot_etapas set
    avance_porcentaje = v_avance,
    estado = case when v_avance >= 100 then 'TERMINADA'::public.estado_etapa_ot
                  when v_avance > 0 or estado = 'TERMINADA'
                    then 'EN_PROCESO'::public.estado_etapa_ot
                  else estado end,
    fecha_inicio_real = v_inicio,
    fecha_fin_real = v_fin
   where id=p_etapa_id and
    (avance_porcentaje is distinct from v_avance
      or (v_avance >= 100 and estado <> 'TERMINADA')
      or (v_avance < 100 and estado = 'TERMINADA')
      or fecha_inicio_real is distinct from v_inicio
      or fecha_fin_real is distinct from v_fin);
end;
$function$;
revoke all on function public.recalcular_etapa_desde_actividades(uuid) from public, anon, authenticated;

create or replace function public.fn_avance_mueve_etapa()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.avance_porcentaje is not null and exists (
    select 1 from public.ordenes_trabajo o
     where o.id = new.orden_id and o.plan_etapas_manual) then
    raise exception 'El avance de esta OT se reporta en Avance de Taller con tarea y foto.';
  end if;
  if new.avance_porcentaje is not null and new.etapa_id is not null
     and not exists (select 1 from public.ot_etapas e
       join public.ordenes_trabajo o on o.id=e.orden_id
       where e.id=new.etapa_id and o.plan_etapas_manual) then
    -- Primero la OT: el avance de la etapa la mueve.
    perform 1 from public.ordenes_trabajo o where o.id=new.orden_id for no key update;
    update public.ot_etapas set
      avance_porcentaje=new.avance_porcentaje,
      estado=case when estado='PENDIENTE' and new.avance_porcentaje>0
        then 'EN_PROCESO' else estado end,
      fecha_inicio_real=coalesce(fecha_inicio_real,now())
    where id=new.etapa_id and estado not in ('TERMINADA','OMITIDA')
      and avance_porcentaje is distinct from new.avance_porcentaje;
  end if;
  perform public.ot_registrar_evento(new.orden_id,'AVANCE',left(new.descripcion,200),
    jsonb_build_object('avance',new.avance_porcentaje,'impedimento',new.impedimento,
      'fecha',new.fecha),new.etapa_id,new.registrado_por);
  return new;
end;
$function$;

create or replace function public.asignar_equipo_diseno(p_orden uuid, p_lider text, p_responsables jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v record;
begin
  perform public.exigir_permiso('diseno.asignar');
  if not public.puede_ver_orden(p_orden) then raise exception 'La orden no está dentro de tu alcance.' using errcode = 'insufficient_privilege'; end if;
  if p_responsables is null or jsonb_typeof(p_responsables) <> 'object'
     or (select count(*) from jsonb_object_keys(p_responsables)) > 100 then raise exception 'La lista de responsables no es válida.' using errcode = 'check_violation'; end if;
  if p_lider <> '' and p_lider !~ '^[0-9a-fA-F-]{36}$' then raise exception 'El líder seleccionado no es válido.' using errcode = 'check_violation'; end if;
  -- Primero los planos y después la OT, como quien corrige un plano: su avance llega a
  -- la OT por `recalcular_etapa_desde_actividades`.
  perform 1 from public.ot_planos p where p.orden_id = p_orden order by p.id for no key update;
  update public.ordenes_trabajo set diseno_lider_id = nullif(p_lider, '')::uuid where id = p_orden;
  if not found then raise exception 'La orden no existe.' using errcode = 'foreign_key_violation'; end if;
  for v in select key as plano_id, value as usuario_id from jsonb_each_text(p_responsables) loop
    if v.plano_id !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Hay un plano no válido.' using errcode = 'check_violation'; end if;
    if v.usuario_id = '' then
      update public.ot_planos set responsable_diseno_id = null
       where id = v.plano_id::uuid and orden_id = p_orden;
    else
      if v.usuario_id !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Hay un responsable no válido.' using errcode = 'check_violation'; end if;
      update public.ot_planos set responsable_diseno_id = v.usuario_id::uuid
       where id = v.plano_id::uuid and orden_id = p_orden;
    end if;
    if not found then raise exception 'Uno de los planos no pertenece a esta orden.' using errcode = 'foreign_key_violation'; end if;
  end loop;
end;
$function$;

-- 3. Lo comprado, sin lo que volvió al proveedor y no se repone ---------------------------------------
create or replace function public.codigo_interno_compra_por_insumo(p_codigo text)
 returns table(pedido_id uuid, puesto_id uuid, cantidad numeric)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  return query
  with insumo as (
    -- Lo que faltaba de los insumos que cubre cada línea de OC, por el código de su
    -- RQ, y lo que le quedó a cada uno si algo volvió al proveedor y no se repone. Es
    -- la misma cuenta de codigo_interno_lineas: si cambia allá, cambia aquí.
    select x.*, coalesce(q.quedo, x.falta)::numeric as quedo
      from (select rl.id, rl.orden_compra_detalle_id as detalle_id, public.normalizar_codigo_interno(rq.codigo_interno) as codigo, rl.material_id,
                   greatest(rl.cantidad - coalesce(rl.cantidad_en_stock, 0), 0)::numeric as falta
              from public.requerimiento_lineas rl
              join public.requerimientos rq on rq.id = rl.requerimiento_id
             where rl.orden_compra_detalle_id is not null) x
      left join public.insumos_que_quedan_tras_devolver() q on q.linea_id = x.id
  ), porcion as (
    select i.detalle_id, i.codigo, sum(i.falta) as falta, sum(i.quedo) as quedo, count(*) as insumos from insumo i group by 1, 2
  ), reparto as (
    -- La parte de la línea que va a cada código; si nada faltaba, a partes iguales.
    select p.*,
           coalesce(p.quedo / nullif(sum(p.quedo) over (partition by p.detalle_id), 0),
                    p.falta / nullif(sum(p.falta) over (partition by p.detalle_id), 0),
                    1.0 / count(*) over (partition by p.detalle_id))::numeric as parte
      from porcion p
  )
  -- La línea sin insumos (la directa, o la OC de antes) va entera al código de la OC,
  -- y no va en lugar de nada. Dentro del código, cada insumo lleva lo que le quedó o,
  -- si no quedó nada para el código, lo que le faltaba.
  select i.material_id, d.material_id,
         (d.cantidad - coalesce(v.cantidad, 0))
              * case when r.detalle_id is null then 1
                     when r.quedo > 0 then r.parte * i.quedo / r.quedo
                     when r.falta > 0 then r.parte * i.falta / r.falta
                     else r.parte / r.insumos end
    from public.ordenes_compra_materiales c
    join public.orden_compra_material_detalles d on d.orden_compra_id = c.id
    left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
    left join reparto r on r.detalle_id = d.id
    left join insumo i on i.detalle_id = d.id and i.codigo is not distinct from r.codigo
   where coalesce(r.codigo, public.normalizar_codigo_interno(c.codigo_interno)) = v_codigo
     -- La línea que volvió entera ya no es compra de nadie.
     and d.cantidad > coalesce(v.cantidad, 0)
     -- Al insumo que no le faltaba nada no le toca parte: no sale con «Comprado 0».
     and (r.detalle_id is null or (r.parte > 0 and case when r.quedo > 0 then i.quedo > 0 when r.falta > 0 then i.falta > 0 else true end))
     and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and d.material_id is not null;
end;
$function$;
revoke all on function public.codigo_interno_compra_por_insumo(text) from public, anon, authenticated;
comment on function public.codigo_interno_compra_por_insumo(text) is
  'Interna. Por código interno, qué parte de cada línea de OC le toca a cada insumo de RQ: el material que se pidió, el que se compró y cuánto, sin lo que volvió al proveedor y no se repone. Sin insumo (la OC directa), pedido_id va vacío. De ella salen codigo_interno_materiales_comparados y codigo_interno_reemplazos_de_material, que son las que miran el permiso.';

-- 4. La lista de Diseño, también con lo que ya va en un requerimiento ---------------------------------
-- Una columna más en lo que devuelve: Postgres pide soltarla y crearla.
drop function if exists public.codigo_interno_materiales_comparados(text);
create function public.codigo_interno_materiales_comparados(p_codigo text)
 returns table(material_id uuid, material_codigo text, material text, unidad text, disenado numeric, comprado numeric, salido numeric, en_la_lista boolean, pedido numeric)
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
  with lista as (
    select m.material_id, sum(m.cantidad) as cantidad
      from public.codigo_materiales m
     where m.codigo_interno = v_codigo and m.quitado_en is null
     group by m.material_id
  ), compra as (
    select i.puesto_id as material_id, round(sum(i.cantidad), 3) as cantidad
      from public.codigo_interno_compra_por_insumo(v_codigo) i
     group by i.puesto_id
  ), salida as (
    select mv.material_id, sum(l.cantidad) as cantidad
      from public.codigo_interno_lineas(v_codigo, false) l
      join public.movimientos_materiales mv on mv.id = l.referencia_id
     where l.fuente in ('MATERIALES', 'MATERIALES_SIN_PRECIO')
     group by mv.material_id
  ), prestado as (
    -- Lo que Almacén prestó de un insumo a otro código y ya se pidió reponer: lo trae el
    -- RQ de reposición, o su compra, y no se cuenta dos veces. Repuesto con lo que había
    -- en almacén no lo trae nadie más: sigue siendo del insumo. Si se prestó la otra
    -- marca que se compró, lo pedido que Almacén tiene separado no cambia: por eso va
    -- con su material.
    select x.linea, p.material_id, sum(x.cantidad * case when p.estado = 'REPOSICION_PEDIDA' then 1 else least(r.comprado / p.cantidad, 1) end) as cantidad
      from public.prestamos_entre_codigos p
      cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
      cross join lateral (
        select coalesce(sum(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)), 0) as comprado
          from public.requerimiento_lineas l
          join public.ordenes_compra_materiales c on c.id = l.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
         where l.requerimiento_id = p.requerimiento_reposicion_id) r
     where p.codigo_dueno = v_codigo and p.estado in ('REPOSICION_PEDIDA', 'REPUESTO')
     group by x.linea, p.material_id
  ), pide as (
    -- Lo que va en un RQ vivo, no está en una OC viva y no ha salido para él: el insumo
    -- sin compra, entero; del que ya se compró, lo que Almacén tenía, que es lo primero
    -- que sale mientras la compra llega (salvo que salga lo comprado, si es otro
    -- material). El insumo guarda la OC que le rechazaron o anularon: por eso se mira
    -- cómo está. El RQ entregado o anulado ya no trae nada.
    select rl.material_id,
           sum(greatest(least(rl.cantidad - sl.cantidad,
                              case when c.id is null then rl.cantidad
                                   else greatest(coalesce(rl.cantidad_en_stock, 0) - (sl.cantidad - sl.de_lo_comprado), 0) end)
                        - coalesce(pr.cantidad, 0), 0)) as cantidad
      from public.requerimientos rq
      join public.requerimiento_lineas rl on rl.requerimiento_id = rq.id
      left join public.ordenes_compra_materiales c on c.id = rl.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA')
      left join public.orden_compra_material_detalles d on d.id = rl.orden_compra_detalle_id
      left join prestado pr on pr.linea = rl.id and pr.material_id = rl.material_id
      cross join lateral (
        -- Lo entregado para el insumo menos lo que devolvieron, como en v_rq_lineas_para_salida.
        select coalesce(sum(e.neto), 0) as cantidad,
               coalesce(sum(e.neto) filter (where e.material_id = d.material_id and d.material_id <> rl.material_id), 0) as de_lo_comprado
          from (select mv.material_id, mv.cantidad - coalesce((select sum(dv.cantidad) from public.movimientos_materiales dv
                                                                where dv.devolucion_de = mv.id and dv.tipo = 'INGRESO'), 0) as neto
                  from public.movimientos_materiales mv
                 where mv.requerimiento_linea_id = rl.id and mv.tipo = 'SALIDA') e
      ) sl
     where public.normalizar_codigo_interno(rq.codigo_interno) = v_codigo
       and rq.estado not in ('ANULADO', 'ENTREGADO')
     group by rl.material_id
  ), todos as (
    select x.material_id from lista x union select c.material_id from compra c union select s.material_id from salida s
  )
  select t.material_id, mat.codigo::text, mat.descripcion::text, um.codigo::text,
         l.cantidad, coalesce(c.cantidad, 0), coalesce(s.cantidad, 0), l.material_id is not null, round(coalesce(p.cantidad, 0), 3)
    from todos t
    join public.materiales mat on mat.id = t.material_id
    left join public.unidades_medida um on um.id = mat.unidad_medida_id
    left join lista l on l.material_id = t.material_id
    left join compra c on c.material_id = t.material_id
    left join salida s on s.material_id = t.material_id
    left join pide p on p.material_id = t.material_id
   order by (l.material_id is null), mat.descripcion;
end;
$function$;
revoke all on function public.codigo_interno_materiales_comparados(text) from public, anon;
grant execute on function public.codigo_interno_materiales_comparados(text) to authenticated;
comment on function public.codigo_interno_materiales_comparados(text) is
  'La lista de Diseño de un código contra lo comprado y lo salido del almacén, en cantidades. Lo comprado sale de las OC vivas, sin lo que volvió al proveedor y no se repone. «pedido»: lo que va en requerimientos vivos y todavía no está en una OC ni salió para ellos. Lo comprado o salido que Diseño no puso también sale (en_la_lista = false).';

-- 5. El plano que se quita deja sus materiales en la lista --------------------------------------------
-- La OT de la línea es obligatoria: la llave vacía solo la columna que apunta a lo que
-- se quitó, como la de los avances. La de la etapa, igual.
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ot_materiales'::regclass and conname = 'fk_ot_material_plano'
                  and pg_get_constraintdef(oid) like '%SET NULL (plano_id)') then
    alter table public.ot_materiales drop constraint if exists fk_ot_material_plano;
    alter table public.ot_materiales add constraint fk_ot_material_plano foreign key (plano_id, orden_id)
      references public.ot_planos(id, orden_id) on delete set null (plano_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ot_materiales'::regclass and conname = 'fk_ot_material_etapa'
                  and pg_get_constraintdef(oid) like '%SET NULL (etapa_id)') then
    alter table public.ot_materiales drop constraint if exists fk_ot_material_etapa;
    alter table public.ot_materiales add constraint fk_ot_material_etapa foreign key (etapa_id, orden_id)
      references public.ot_etapas(id, orden_id) on delete set null (etapa_id);
  end if;
end $$;

create or replace function public.fn_plano_no_se_borra_con_trabajo()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v record;
begin
  -- Primero el plano (el que se borra) y después la OT, como quien corrige un plano: así
  -- quien quita otro a la vez espera, y ve los materiales que este dejó sin plano.
  select o.numero, o.estado into v from public.ordenes_trabajo o where o.id = old.orden_id for no key update;
  if v.estado in ('ANULADA', 'ENTREGADA', 'FACTURADA') then
    raise exception 'La orden % ya está cerrada: sus planos no se quitan.', v.numero;
  end if;
  if exists (
    select 1 from public.ot_piezas p
     where p.plano_id = old.id
       and (p.mtz_inicio is not null or p.prd_recepcion is not null or p.prd_inicio is not null)
  ) then
    raise exception 'El plano % («%») ya tiene trabajo reportado por el taller y no se puede quitar.',
      old.numero_plano, old.nombre;
  end if;
  if exists (select 1 from public.ot_piezas p where p.plano_id = old.id) then
    raise exception 'El plano % («%») tiene piezas registradas y no se puede quitar.', old.numero_plano, old.nombre;
  end if;
  if exists (select 1 from public.ot_plano_versiones x where x.plano_id = old.id) then
    raise exception 'El plano % («%») ya tiene PDF y no se puede quitar. Una corrección se adjunta como nueva versión del mismo plano.',
      old.numero_plano, old.nombre;
  end if;
  select mat.descripcion as material into v
    from public.ot_materiales m
    join public.materiales mat on mat.id = m.material_id
   where m.plano_id = old.id and exists (select 1 from public.requerimiento_material_detalles d where d.ot_material_id = m.id)
   order by mat.descripcion limit 1;
  if found then
    raise exception 'El plano % («%») no se puede quitar: su material «%» ya está en un requerimiento. Si el plano cambió, corrígelo o adjunta una nueva versión.',
      old.numero_plano, old.nombre, v.material;
  end if;
  -- Sus materiales se quedan en la lista, sin plano, y ahí el mismo no va en dos líneas.
  select mat.descripcion as material, u.codigo as unidad, trim_scale(m.cantidad) as aqui, trim_scale(suelto.cantidad) as aparte,
         exists (select 1 from public.requerimiento_material_detalles d where d.ot_material_id = suelto.id) as aparte_pedido
    into v
    from public.ot_materiales m
    join public.materiales mat on mat.id = m.material_id
    join public.unidades_medida u on u.id = mat.unidad_medida_id
    join public.ot_materiales suelto on suelto.orden_id = m.orden_id and suelto.material_id = m.material_id and suelto.plano_id is null
   where m.plano_id = old.id
   order by mat.descripcion limit 1;
  if found and v.aparte_pedido then
    raise exception 'El material «%» está en el plano % (% %) y también en la lista sin plano (% %), que ya está en un requerimiento y no se cambia. En la pestaña Materiales pasa lo de este plano a otro (si no hay, agrégalo) y vuelve a quitarlo.',
      v.material, old.numero_plano, v.aqui, v.unidad, v.aparte, v.unidad;
  elsif found then
    raise exception 'El material «%» está en el plano % (% %) y también en la lista sin plano (% %). En la pestaña Materiales deja una sola línea con el total y vuelve a quitar el plano.',
      v.material, old.numero_plano, v.aqui, v.unidad, v.aparte, v.unidad;
  end if;
  return old;
end;
$function$;

-- 6. La lista de materiales dice de qué etapa es cada uno --------------------------------------------
-- El nombre salía del catálogo, y las etapas que pone Diseño no están ahí: la fila
-- quedaba sin etapa, y el aviso de que «Armado» ya tiene materiales no se entendía.
create or replace view public.v_ot_materiales with (security_invoker = on) as
select m.id, m.orden_id, m.plano_id, p.numero_plano, p.nombre as plano_nombre, m.etapa_id,
       coalesce(nullif(btrim(e.nombre), ''), ec.nombre) as etapa, a.nombre as area, m.material_id, mat.codigo as material_codigo,
       mat.descripcion as material, mat.especificacion_tecnica, um.codigo as unidad, m.cantidad, m.observacion,
       m.creado_por, m.creado_en, m.area_destino
  from public.ot_materiales m
  join public.materiales mat on mat.id = m.material_id
  left join public.unidades_medida um on um.id = mat.unidad_medida_id
  left join public.ot_planos p on p.id = m.plano_id
  left join public.ot_etapas e on e.id = m.etapa_id
  left join public.etapas_catalogo ec on ec.id = e.etapa_catalogo_id
  left join public.areas a on a.id = coalesce(e.area_id, ec.area_id);
