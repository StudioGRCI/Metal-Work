-- Logística da de alta el material que no está en el catálogo (2026-12-02).
--
-- Lo dijo Logística: al hacer una orden de compra el material a veces no está en el
-- catálogo, y no había cómo crearlo —el catálogo lo escribe Diseño (`diseno.planos`) y
-- Almacén solo lo da de alta al revisar el stock de un requerimiento—. La compra se
-- frenaba esperando a otro puesto. La orden de compra tiene que seguir ligada al
-- catálogo (es lo que deja a Almacén recibirla por material en el kardex), así que no
-- se escribe el material a mano en la orden: se da de alta aquí, en el acto.
--
-- Como el requerimiento (`rq_revisar_stock`), el material nace con un código
-- provisional (PROV-…) y una nota que dice quién lo dio de alta, y a Almacén le llega
-- un aviso para que revise su código y su unidad. No se duplica: el mismo nombre en la
-- misma unidad es el mismo material y se devuelve el que ya estaba.
--
-- Es una función y no un permiso nuevo sobre la tabla: Logística no corrige ni retira
-- materiales ni abre el catálogo de Diseño, solo da de alta el que le falta. El permiso
-- es `compras.crear` y, como el resto de lo que Logística hace para el taller, no lo
-- tiene Administración (su `compras.crear` es solo para la OC de su RQA y el material
-- de su RQ lo resuelve Almacén).

create or replace function public.logistica_alta_material(
  p_id            uuid,
  p_descripcion   text,
  p_categoria_id  uuid,
  p_unidad_id     uuid,
  p_especificacion text default null
)
returns table (material_id uuid, ya_estaba boolean, codigo text, descripcion text)
language plpgsql
security definer
set search_path to 'public'
as $$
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
       or v_material.unidad_medida_id <> p_unidad_id then
      raise exception 'Ese material ya quedó registrado la primera vez que lo enviaste con otros datos: busca "%" en el catálogo.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    return query select v_material.id, false, v_material.codigo, v_material.descripcion;
    return;
  end if;

  -- El mismo nombre en la misma unidad es el mismo material: no se duplica.
  select * into v_material from public.materiales m
   where m.activo and m.unidad_medida_id = p_unidad_id
     and public.nombre_de_material(m.descripcion) = public.nombre_de_material(v_desc)
   order by m.unidad_pendiente, m.creado_en limit 1;
  if found then
    if v_material.unidad_pendiente then
      raise exception '«%» ya está en el catálogo, pero Almacén todavía no confirma su unidad: pídele que la confirme y vuelve a elegirlo.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    return query select v_material.id, true, v_material.codigo, v_material.descripcion;
    return;
  end if;

  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, especificacion_tecnica,
                                 unidad_pendiente, activo, creado_por, observaciones)
  values (p_id, 'PROV-' || upper(left(replace(p_id::text, '-', ''), 10)), v_desc, p_categoria_id, p_unidad_id, v_espec,
          false, true, v_yo,
          'Dado de alta por Logística desde una orden de compra; Almacén revisa su código y su unidad.')
  returning * into v_material;

  perform public.avisar_a_permiso('almacen.recibir', 'Material nuevo por revisar',
    left(v_material.descripcion || ' (' || v_unidad || ') lo dio de alta Logística para una orden de compra. Revisa su código y su unidad.', 500),
    '/almacen/stock', 'materiales', v_material.id);

  return query select v_material.id, false, v_material.codigo, v_material.descripcion;
end;
$$;
revoke all on function public.logistica_alta_material(uuid, text, uuid, uuid, text) from public, anon;
grant execute on function public.logistica_alta_material(uuid, text, uuid, uuid, text) to authenticated;
comment on function public.logistica_alta_material(uuid, text, uuid, uuid, text) is
  'Logística (compras.crear, no Administración) da de alta el material que no está en el catálogo, con código PROV-… y aviso a Almacén. El mismo nombre en la misma unidad devuelve el que ya estaba.';
