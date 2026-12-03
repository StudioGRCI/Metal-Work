-- =============================================================================
-- ALMACÉN NO RECIBE «POR REVISAR» DEL RQ QUE ESPERA EL VISTO
-- -----------------------------------------------------------------------------
-- Cuando el puesto Requerimientos registra un requerimiento de unidad, nace
-- «por atender» y `emitir_requerimiento` le avisaba a Almacén «Requerimiento por
-- revisar», aunque algún insumo se pasara del metrado de Diseño. Ese RQ todavía
-- espera el sustento y el visto de Requerimientos: Almacén no puede revisar su
-- stock (`fn_rq_metrado_al_revisar` lo rechaza) y Atención le dice que espera el
-- visto. El aviso lo mandaba a un trabajo que no podía hacer, y después le
-- llegaba otro, «Ya puedes revisar», cuando Requerimientos lo autorizaba.
--
-- Lo vieron los auditores del PR #337 (migración 20261203400000), que pasó el
-- visto de Diseño a Requerimientos; venía de antes. DKS pidió corregirlo el
-- 2026-12-03 («El video y el aviso de Almacén»).
--
-- Ahora es como al validar un pedido (`validar_requerimiento`, migración
-- 20261203400000): si nada se pasa del metrado, Almacén recibe «Requerimiento
-- por revisar» al registrarse; si algo se pasa, no recibe nada mientras espere
-- el visto. El pedido de un área no cambia: le llega a Requerimientos para
-- validarlo.
--
-- Y el RQ frenado que queda libre le avisa a Almacén «Ya puedes revisar»,
-- salga como salga del freno. Hasta hoy solo lo decía `autorizar_insumos`, al
-- autorizarse. Pero también queda libre si Diseño amplía el metrado del código,
-- si se anula o se corrige hacia abajo un RQ anterior del mismo código (lo
-- pedido antes cuenta), si se corrige el suyo o si cambia de código. Antes de
-- esta migración Almacén ya tenía el «por revisar» del registro; sin él, en esos
-- caminos no se enteraba (lo vio el auditor de realización; con los pedidos
-- validados pasaba desde la 20261203400000).
--
-- `rq_avisar_los_que_quedan_libres(codigo)` mira los RQ por atender de ese
-- código que se miden contra el metrado y a los que Almacén todavía no recibió
-- ni «Requerimiento por revisar» ni «Ya puedes revisar»: si ya nada se pasa del
-- metrado, le avisa. Lo llaman disparadores diferidos (corren al confirmar la
-- transacción, con todo ya escrito, y no ven los pasos a medias de una
-- corrección) sobre el metrado (`codigo_materiales`), el RQ (estado y código) y
-- sus insumos (cantidad y material). El aviso mismo es la marca de que ya se
-- dijo: no se repite.
--
-- Se reemplaza `emitir_requerimiento`, con su mismo cuerpo y el aviso a Almacén
-- dentro de esa condición; lo demás es nuevo. Idempotente: una guarda por md5 se
-- detiene si la función cambió desde que se escribió esta migración. Sin `drop`
-- y sin tocar datos. Para deshacerla: volver a correr la definición de
-- `emitir_requerimiento` de la migración 20261201100000 (el respaldo de antes de
-- aplicarla la guarda) y, desde el SQL Editor de Supabase, quitar los tres
-- disparadores `trg_rq_libre_avisa_*` y las dos funciones nuevas.
-- =============================================================================

do $$
declare v text;
begin
  select md5(replace(prosrc, E'\r', '')) into v
    from pg_proc where oid = 'public.emitir_requerimiento(uuid,text,uuid,text,text,date,jsonb)'::regprocedure;
  if v not in ('cfa65d372dddd2ad16ea05a4088dcd5f', 'dcfd7b0f60d6826d3f635a2ebe3fb4a1') then
    raise exception 'emitir_requerimiento cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v;
  end if;
end $$;

create or replace function public.emitir_requerimiento(p_id uuid, p_tipo text, p_area_id uuid, p_codigo_interno text, p_justificacion text, p_fecha_requerida date, p_lineas jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actual   public.requerimientos%rowtype;
  v_numero   text;
  v_area     public.areas%rowtype;
  v_areas    text;
  v_linea    jsonb;
  v_item     int := 0;
  v_desc     text;
  v_cant     numeric;
  v_unidad   uuid;
  v_cat      uuid;
  v_material public.materiales%rowtype;
  v_mat_id   uuid;
  v_nuevo    boolean;
  v_vistos   uuid[] := array[]::uuid[];
  v_nuevos   int := 0;
  v_hoy      date := (now() at time zone 'America/Lima')::date;
begin
  if p_tipo is null or p_tipo not in ('OPERACION', 'ADMINISTRACION') then
    raise exception 'Vuelve a abrir el formulario del requerimiento.' using errcode = 'check_violation';
  end if;
  perform public.rq_exigir_del_area(p_tipo, 'REGISTRAR', p_area_id, null);
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del requerimiento.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_codigo_interno, ''))) not between 2 and 60 then
    raise exception 'Escribe el código interno de la unidad (de 2 a 60 caracteres). Si no es para una unidad, escribe PLANTA.'
      using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_justificacion, ''))) not between 10 and 1000 then
    raise exception 'Explica para qué se necesita, en al menos 10 caracteres: Almacén y quien compra lo leen para priorizar.'
      using errcode = 'check_violation';
  end if;
  if p_fecha_requerida is not null and p_fecha_requerida < v_hoy then
    raise exception 'La fecha en que se necesita no puede ser anterior a hoy.' using errcode = 'check_violation';
  end if;
  select * into v_area from public.areas where id = p_area_id and activo;
  if not found then
    raise exception 'Elige el área que necesita los insumos.' using errcode = 'check_violation';
  end if;
  if v_area.requerimiento is distinct from p_tipo then
    select string_agg(nombre, ', ' order by orden_secuencia) into v_areas
      from public.areas where activo and requerimiento = p_tipo;
    raise exception '%', case p_tipo
      when 'OPERACION' then format('%s no pide por el requerimiento de operación: ese lo piden %s. Lo de la oficina va por el requerimiento de Administración.',
                                   v_area.nombre, coalesce(v_areas, 'las áreas de planta'))
      else format('%s no pide por el requerimiento de Administración: ese es de %s. Lo de planta va por el requerimiento de operación.',
                  v_area.nombre, coalesce(v_areas, 'las áreas de oficina'))
      end using errcode = 'check_violation';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Agrega al menos un insumo al requerimiento.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_lineas) > 100 then
    raise exception 'Un requerimiento lleva hasta 100 insumos. Divídelo en dos.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.requerimientos where id = p_id;
  if found then
    if v_actual.creado_por is distinct from public.usuario_actual() then
      raise exception 'Este requerimiento ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    -- Un reintento del mismo formulario no duplica el requerimiento. Con algo
    -- cambiado ya no es el mismo envío: el primero quedó y lo nuevo no se guarda.
    -- Cada insumo se mira con lo que se escribió: el del catálogo, por su
    -- material; el nuevo, por su nombre y su unidad (la base pudo reconocerlo
    -- en el catálogo al registrarlo).
    if v_actual.tipo = p_tipo and v_actual.area_id = p_area_id
       and v_actual.codigo_interno = btrim(p_codigo_interno) and v_actual.justificacion = btrim(p_justificacion)
       and v_actual.fecha_requerida is not distinct from p_fecha_requerida
       and (select count(*) from public.requerimiento_lineas l where l.requerimiento_id = p_id) = jsonb_array_length(p_lineas)
       and not exists (
         select 1
           from jsonb_array_elements(p_lineas) with ordinality as x(linea, item)
           left join public.requerimiento_lineas l on l.requerimiento_id = p_id and l.item = x.item
          where l.id is null
             or l.cantidad is distinct from
                  case when x.linea->>'cantidad' ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' then (x.linea->>'cantidad')::numeric end
             or case when nullif(x.linea->>'material_id', '') is not null
                     then l.material_id::text is distinct from lower(btrim(x.linea->>'material_id'))
                          -- Con la unidad por confirmar vale la que eligió quien pide (abajo).
                          or (nullif(btrim(x.linea->>'unidad_medida_id'), '') is not null
                              and exists (select 1 from public.materiales m where m.id = l.material_id and m.unidad_pendiente)
                              and l.unidad_medida_id::text is distinct from lower(btrim(x.linea->>'unidad_medida_id')))
                     else public.nombre_de_material(l.descripcion)
                            is distinct from public.nombre_de_material(btrim(coalesce(x.linea->>'descripcion', '')))
                          or l.unidad_medida_id::text is distinct from lower(nullif(btrim(x.linea->>'unidad_medida_id'), ''))
                          or (l.material_nuevo and l.categoria_id::text is distinct from lower(nullif(btrim(x.linea->>'categoria_id'), '')))
                end) then
      return p_id;
    end if;
    raise exception 'Este requerimiento ya quedó registrado% la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.',
      coalesce(' como ' || v_actual.numero, '');
  end if;

  v_numero := public.siguiente_correlativo('REQUERIMIENTO', case p_tipo when 'ADMINISTRACION' then '002' else '001' end, null);
  insert into public.requerimientos (id, numero, tipo, area_id, codigo_interno, justificacion, fecha_requerida, creado_por)
  values (p_id, v_numero, p_tipo, p_area_id, btrim(p_codigo_interno), btrim(p_justificacion), p_fecha_requerida,
          public.usuario_actual());

  for v_linea in select value from jsonb_array_elements(p_lineas) loop
    v_item := v_item + 1;
    if jsonb_typeof(v_linea) <> 'object' then
      raise exception 'Revisa el insumo %.', v_item using errcode = 'check_violation';
    end if;
    begin
      v_cant := (v_linea->>'cantidad')::numeric;
      v_unidad := nullif(v_linea->>'unidad_medida_id', '')::uuid;
      v_mat_id := nullif(v_linea->>'material_id', '')::uuid;
      v_cat := nullif(v_linea->>'categoria_id', '')::uuid;
    exception when others then
      raise exception 'Revisa el material, la cantidad y la unidad del insumo %.', v_item using errcode = 'check_violation';
    end;
    if v_cant is null or v_cant <= 0 or v_cant > 999999999 or v_cant <> round(v_cant, 3) then
      raise exception 'La cantidad del insumo % debe ser mayor que cero, con hasta tres decimales.', v_item
        using errcode = 'check_violation';
    end if;

    v_nuevo := v_mat_id is null;
    if v_nuevo then
      -- Lo que no está en el catálogo: nombre, unidad y categoría de quien pide.
      v_desc := btrim(coalesce(v_linea->>'descripcion', ''));
      if char_length(v_desc) not between 3 and 300 then
        raise exception 'Escribe el nombre del material nuevo del insumo % (de 3 a 300 caracteres).', v_item
          using errcode = 'check_violation';
      end if;
      if v_unidad is null or not exists (select 1 from public.unidades_medida where id = v_unidad and activo) then
        raise exception 'Elige la unidad del insumo %.', v_item using errcode = 'check_violation';
      end if;
      if v_cat is null or not exists (select 1 from public.categorias_material
                                       where id = v_cat and activo and codigo <> 'ALM_POR_CLASIFICAR') then
        raise exception 'Elige la categoría del insumo %.', v_item using errcode = 'check_violation';
      end if;
      -- Escrito igual que uno del catálogo y en su unidad: es ese material.
      select * into v_material from public.materiales m
       where m.activo and m.unidad_medida_id = v_unidad
         and public.nombre_de_material(m.descripcion) = public.nombre_de_material(v_desc)
       order by m.unidad_pendiente, m.creado_en limit 1;
      if found then
        v_nuevo := false;
        v_mat_id := v_material.id;
        v_desc := left(btrim(v_material.descripcion), 300);
        v_cat := v_material.categoria_id;
      end if;
    else
      select * into v_material from public.materiales where id = v_mat_id;
      if not found or not v_material.activo then
        raise exception 'El material del insumo % ya no está en el catálogo de Almacén. Vuelve a elegirlo.', v_item
          using errcode = 'check_violation';
      end if;
      -- El nombre, la categoría y la unidad son los del catálogo. Si la unidad del
      -- material es provisional, vale la que dice quien pide.
      v_desc := left(btrim(v_material.descripcion), 300);
      if char_length(v_desc) < 3 then
        v_desc := left(v_material.codigo || ' · ' || v_desc, 300);
      end if;
      v_cat := v_material.categoria_id;
      if not v_material.unidad_pendiente or v_unidad is null then
        v_unidad := v_material.unidad_medida_id;
      elsif not exists (select 1 from public.unidades_medida where id = v_unidad and activo) then
        raise exception 'Elige la unidad del insumo %.', v_item using errcode = 'check_violation';
      end if;
    end if;

    if v_mat_id is not null then
      if v_mat_id = any (v_vistos) then
        raise exception '«%» está dos veces en el requerimiento: suma las cantidades en un solo insumo.', v_desc
          using errcode = 'check_violation';
      end if;
      v_vistos := v_vistos || v_mat_id;
    end if;
    if v_nuevo then
      v_nuevos := v_nuevos + 1;
    end if;

    insert into public.requerimiento_lineas
      (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, material_nuevo)
    values (p_id, v_item, v_desc, v_cant, v_unidad, v_cat, v_mat_id, v_nuevo);
  end loop;

  -- El pedido de un área (lo registró quien no valida) le llega primero a
  -- Requerimientos; lo demás pasa por Almacén, que revisa el stock de cada
  -- insumo. El estado lo pone `fn_rq_pedido_pasa_por_requerimientos`.
  select * into v_actual from public.requerimientos where id = p_id;
  if v_actual.estado = 'PEDIDO' then
    perform public.fn_rq_avisar(v_actual, 'Pedido por validar: ' || v_numero,
      v_area.nombre || ' · ' || btrim(p_codigo_interno) || ' · ' || v_item || case when v_item = 1 then ' insumo' else ' insumos' end
        || case when v_nuevos = 0 then '' when v_nuevos = 1 then ', uno es un material nuevo' else ', ' || v_nuevos || ' son materiales nuevos' end
        || '. Valídalo para que pase a Almacén, corrígelo o recházalo con su motivo.', 'REQUERIMIENTOS');
    return p_id;
  end if;
  -- Lo que se pasa del metrado espera el sustento y el visto de Requerimientos:
  -- Almacén no lo puede revisar todavía. El aviso le llega cuando queda libre
  -- («Ya puedes revisar»: al autorizarse, o si deja de pasarse del metrado), como
  -- al validar un pedido (`validar_requerimiento`, migración 20261203400000).
  if public.insumos_fuera_de_metrado(p_id) is null then
    perform public.fn_rq_avisar(v_actual, 'Requerimiento por revisar: ' || v_numero,
      v_area.nombre || ' · ' || btrim(p_codigo_interno) || ' · ' || v_item || case when v_item = 1 then ' insumo' else ' insumos' end
        || case when v_nuevos = 0 then '' when v_nuevos = 1 then ', uno es un material nuevo' else ', ' || v_nuevos || ' son materiales nuevos' end
        || '. Revisa cuánto hay de cada uno.', 'ALMACEN');
  end if;
  return p_id;
end;
$function$;

-- El RQ frenado que queda libre le avisa a Almacén ---------------------------------
create or replace function public.rq_avisar_los_que_quedan_libres(p_codigo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rq public.requerimientos%rowtype;
begin
  if p_codigo is null then
    return;
  end if;
  for v_rq in
    select r.* from public.requerimientos r
     where public.normalizar_codigo_interno(r.codigo_interno) = public.normalizar_codigo_interno(p_codigo)
       and r.estado = 'POR_ATENDER' and r.con_metrado
       -- Lo que Almacén ya recibió no se repite.
       and not exists (select 1 from public.notificaciones n
                        where n.origen_id = r.id
                          and n.titulo in ('Requerimiento por revisar: ' || r.numero, 'Ya puedes revisar: ' || r.numero))
     order by r.creado_en
  loop
    if public.insumos_fuera_de_metrado(v_rq.id) is null then
      perform public.fn_rq_avisar(v_rq, 'Ya puedes revisar: ' || v_rq.numero,
        'Ya no se pasa del metrado de Diseño, así que no espera el visto. Revisa el stock del requerimiento.', 'ALMACEN');
    end if;
  end loop;
end;
$function$;
revoke all on function public.rq_avisar_los_que_quedan_libres(text) from public, anon, authenticated;

create or replace function public.fn_rq_libre_avisa()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if tg_table_name = 'codigo_materiales' then
    if tg_op <> 'DELETE' then
      perform public.rq_avisar_los_que_quedan_libres(new.codigo_interno);
    end if;
    if tg_op <> 'INSERT' and old.codigo_interno is distinct from new.codigo_interno then
      perform public.rq_avisar_los_que_quedan_libres(old.codigo_interno);
    end if;
  elsif tg_table_name = 'requerimientos' then
    -- Validar un pedido no libera nada: lo que pidió ya contaba. Y su aviso lo da
    -- `validar_requerimiento`, que lo manda después de cambiar el estado; si se
    -- mirara aquí, con los disparadores adelantados (`set constraints all
    -- immediate`, como en la demostración), le llegaría también «Ya puedes revisar».
    if (old.estado is distinct from new.estado and not (old.estado = 'PEDIDO' and new.estado = 'POR_ATENDER'))
       or old.codigo_interno is distinct from new.codigo_interno
       or old.codigo_desde is distinct from new.codigo_desde then
      perform public.rq_avisar_los_que_quedan_libres(new.codigo_interno);
      if old.codigo_interno is distinct from new.codigo_interno then
        perform public.rq_avisar_los_que_quedan_libres(old.codigo_interno);
      end if;
    end if;
  elsif tg_table_name = 'requerimiento_lineas' then
    perform public.rq_avisar_los_que_quedan_libres(
      (select r.codigo_interno from public.requerimientos r
        where r.id = coalesce(new.requerimiento_id, old.requerimiento_id)));
  end if;
  return null;
end;
$function$;
revoke all on function public.fn_rq_libre_avisa() from public, anon, authenticated;

do $$
declare
  v record;
begin
  for v in select * from (values
             ('trg_rq_libre_avisa_metrado', 'public.codigo_materiales', 'insert or update or delete'),
             ('trg_rq_libre_avisa_rq', 'public.requerimientos', 'update of estado, codigo_interno, codigo_desde'),
             ('trg_rq_libre_avisa_insumo', 'public.requerimiento_lineas', 'update of cantidad, material_id or delete')) t(nombre, tabla, cuando) loop
    if not exists (select 1 from pg_trigger where tgname = v.nombre and tgrelid = v.tabla::regclass) then
      execute format('create constraint trigger %I after %s on %s deferrable initially deferred '
                     'for each row execute function public.fn_rq_libre_avisa()', v.nombre, v.cuando, v.tabla);
    end if;
  end loop;
end $$;

-- El permiso no cambia: la sigue llamando quien registra requerimientos.
revoke all on function public.emitir_requerimiento(uuid, text, uuid, text, text, date, jsonb) from public, anon;
grant execute on function public.emitir_requerimiento(uuid, text, uuid, text, text, date, jsonb) to authenticated;

do $$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc
       where oid = 'public.emitir_requerimiento(uuid,text,uuid,text,text,date,jsonb)'::regprocedure)
     <> 'dcfd7b0f60d6826d3f635a2ebe3fb4a1' then
    raise exception 'emitir_requerimiento no quedó como esta migración la escribe.';
  end if;
end $$;
