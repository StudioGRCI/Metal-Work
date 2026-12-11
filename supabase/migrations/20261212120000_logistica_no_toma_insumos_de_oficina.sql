-- =============================================================================
-- Logística no toma un insumo de oficina al dar de alta un material (observaciones
-- de Administración, entrega 3, pedido 24; 2026-12-11).
--
-- «Darlo de alta» en la OC de planta busca primero si el material ya está en el
-- catálogo con el mismo nombre y la misma unidad, y si está lo elige. Con la base
-- de Administración cargada (20261212110000), «Cinta masking» o «Plumón
-- permanente» encontraban el insumo ADM y la OC de planta quedaba comprando un
-- útil de oficina, que el RQ de planta y el desglose de la OT ya no ofrecen. Lo
-- vio la auditoría de funcionamiento con la cuenta de Logística.
--
-- Ahora la búsqueda por nombre salta las categorías ADM_, y la categoría que se
-- elige para el alta no puede ser una de la oficina (por la RPC se podía).
-- El resto de la función es el de la 20261203100000, sin cambios.
--
-- Producción pudo tener la función cambiada a mano: antes de reemplazarla se
-- compara su texto con el que el repositorio conoce, antes o después de este
-- cambio, y se detiene si no es ninguno. Idempotente. Sin borrados.
-- =============================================================================

do $$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.oid = 'public.logistica_alta_material(uuid, text, uuid, uuid, text)'::regprocedure;
  if v_md5 not in ('aa532f3ae87c3f6e13fb758f9911dc9c', 'e28aa7716d451de99bcf95838df3856f') then
    raise exception 'logistica_alta_material en esta base no es la que conoce el repositorio (md5 %): revísala antes de reemplazarla.', v_md5;
  end if;
end $$;

create or replace function public.logistica_alta_material(p_id uuid, p_descripcion text, p_categoria_id uuid, p_unidad_id uuid, p_especificacion text DEFAULT NULL::text)
 RETURNS TABLE(material_id uuid, ya_estaba boolean, codigo text, descripcion text, unidad text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo       uuid := public.usuario_actual();
  v_desc     text := btrim(coalesce(p_descripcion, ''));
  v_espec    text := nullif(btrim(coalesce(p_especificacion, '')), '');
  v_material public.materiales%rowtype;
  v_unidad   text;
begin
  perform public.exigir_permiso('compras.crear');
  if public.tiene_permiso('requerimientos.administracion') and not public.es_admin() then
    raise exception 'Dar de alta un material nuevo es de Logística: Almacén lo da de alta al revisar el requerimiento.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'No se pudo identificar el envío. Vuelve a abrir la ventana.' using errcode = 'check_violation';
  end if;
  if char_length(v_desc) < 3 or char_length(v_desc) > 300 then
    raise exception 'Escribe cómo se llama el material, de 3 a 300 letras.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_espec, '')) > 300 then
    raise exception 'La especificación pasa de 300 letras.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.categorias_material c where c.id = p_categoria_id and c.activo) then
    raise exception 'Elige la categoría del material.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.categorias_material c where c.id = p_categoria_id and c.codigo like 'ADM\_%') then
    raise exception 'Esa categoría es de la base de insumos de Administración: elige una del taller.' using errcode = 'check_violation';
  end if;
  select um.codigo into v_unidad from public.unidades_medida um where um.id = p_unidad_id and um.activo;
  if not found then
    raise exception 'Elige la unidad en que se cuenta el material.' using errcode = 'check_violation';
  end if;

  -- El mismo envío otra vez (la respuesta se perdió): devuelve el mismo material si
  -- trae lo mismo, y si trae otra cosa lo dice en vez de darlo por guardado.
  select * into v_material from public.materiales m where m.id = p_id;
  if found then
    if v_material.creado_por is distinct from v_yo
       or public.nombre_de_material(v_material.descripcion) <> public.nombre_de_material(v_desc)
       or v_material.unidad_medida_id <> p_unidad_id
       or v_material.categoria_id <> p_categoria_id
       or v_material.especificacion_tecnica is distinct from v_espec then
      raise exception 'Ese material ya quedó registrado la primera vez que lo enviaste con otros datos: busca "%" en el catálogo.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    return query select v_material.id, false, v_material.codigo, v_material.descripcion, v_unidad;
    return;
  end if;

  -- Dos altas del mismo nombre al mismo tiempo se turnan: sin esto las dos no ven la
  -- otra y quedan dos materiales (no hay índice único: el catálogo ya tiene pares repetidos).
  perform pg_advisory_xact_lock(hashtextextended(public.unaccent(public.nombre_de_material(v_desc)) || '|' || p_unidad_id::text, 0));

  -- El mismo nombre en la misma unidad es el mismo material: no se duplica. Un
  -- insumo de la base de Administración (categoría ADM_) no cuenta: la OC de
  -- planta no compra útiles de oficina (pedido 24).
  select * into v_material from public.materiales m
   where m.activo and m.unidad_medida_id = p_unidad_id
     and public.unaccent(public.nombre_de_material(m.descripcion)) = public.unaccent(public.nombre_de_material(v_desc))
     and not exists (select 1 from public.categorias_material c where c.id = m.categoria_id and c.codigo like 'ADM\_%')
   order by m.unidad_pendiente, m.creado_en limit 1;
  if found then
    if v_material.unidad_pendiente then
      raise exception '«%» ya está en el catálogo, pero Almacén todavía no confirma su unidad: pídele que la confirme y vuelve a elegirlo.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    return query select v_material.id, true, v_material.codigo, v_material.descripcion, v_unidad;
    return;
  end if;

  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, especificacion_tecnica,
                                 unidad_pendiente, activo, creado_por, observaciones, revision_almacen_pendiente)
  values (p_id, 'PROV-' || upper(left(replace(p_id::text, '-', ''), 10)), v_desc, p_categoria_id, p_unidad_id, v_espec,
          false, true, v_yo,
          'Dado de alta por Logística desde una orden de compra; falta que Almacén lo revise.', true)
  returning * into v_material;

  perform public.avisar_a_permiso('almacen.recibir', 'Material nuevo en el catálogo',
    left(v_material.descripcion || ' (' || v_unidad || ') lo dio de alta Logística para una orden de compra. Revísalo en el kardex: puedes corregir su nombre, unidad y código.', 500),
    '/almacen/kardex#materiales-por-revisar', 'materiales', v_material.id);

  return query select v_material.id, false, v_material.codigo, v_material.descripcion, v_unidad;
end;
$function$
;

revoke all on function public.logistica_alta_material(uuid, text, uuid, uuid, text) from public, anon;
grant execute on function public.logistica_alta_material(uuid, text, uuid, uuid, text) to authenticated;
