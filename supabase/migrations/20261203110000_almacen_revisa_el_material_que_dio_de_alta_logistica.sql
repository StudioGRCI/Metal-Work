-- Almacén revisa el material que Logística dio de alta (2026-12-02).
--
-- Logística da de alta el material que no está en el catálogo (migración
-- 20261203100000) con un código provisional PROV-… y su unidad. Quien lo ve primero
-- después es Almacén, que recibe la compra y sabe cómo se cuenta de verdad, pero el
-- catálogo se escribe con `diseno.planos` y Almacén no lo tiene. DKS decidió que
-- Almacén lo corrija (2026-12-02): el código y la unidad, y con ellos el nombre, la
-- categoría y la especificación, que es lo que Logística también escribió de memoria.
--
-- Son funciones y no un permiso nuevo sobre la tabla: solo tocan el material que
-- Logística dejó por revisar (`revision_almacen_pendiente`), nunca el resto del
-- catálogo, que sigue siendo de Diseño. Almacén tiene dos salidas:
--
--   · `almacen_revisar_material`: lo confirma tal cual o lo corrige. La unidad no cambia
--     si ya hay movimientos, conteos o valorizaciones (el saldo está en esa unidad) ni si
--     un requerimiento, una OT o un código interno ya lo piden en ella.
--   · `almacen_unir_material`: «es el mismo que…». Logística lo dio de alta porque no
--     encontró el que ya existía con otro nombre; Almacén apunta las órdenes de compra al
--     que ya estaba y el provisional queda dado de baja (no se borra: queda con la nota de
--     a cuál se unió). Solo si todavía no se movió ni lo pide nadie y la unidad es la misma.
--
-- Cuando lo corregido ya está en una orden de compra viva (ni anulada ni rechazada), avisa
-- a quien hizo cada orden —y a quien lo dio de alta—, con el número de la orden y lo que
-- cambió: el PDF de una OC lee el material al momento, así que la unidad nueva se vería
-- ahí. El nombre, la unidad y el código de antes quedan en las observaciones del material.

-- ============================================ lo que las dos funciones se preguntan
create or replace function public.material_con_movimientos(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.movimientos_materiales x where x.material_id = p_id)
      or exists (select 1 from public.conteos_inventario x where x.material_id = p_id)
      or exists (select 1 from public.valorizaciones_material x where x.material_id = p_id)
      or exists (select 1 from public.ssoma_epp_entregas x where x.material_id = p_id)
      or exists (select 1 from public.catalogo_almacen_fuente x where x.material_id = p_id)
      or exists (select 1 from public.ingresos_pendientes_almacen x where x.material_id = p_id and x.movimiento_id is not null);
$$;

create or replace function public.material_con_pedidos(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.requerimiento_lineas x where x.material_id = p_id)
      or exists (select 1 from public.requerimiento_sustentos x where x.material_id = p_id)
      or exists (select 1 from public.ot_materiales x where x.material_id = p_id)
      or exists (select 1 from public.codigo_materiales x where x.material_id = p_id);
$$;

-- Las órdenes de compra vivas —ni anuladas ni rechazadas— donde está el material.
create or replace function public.material_ordenes_vivas(p_id uuid)
returns table (orden_id uuid, nombre text, creado_por uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select o.id,
         coalesce(nullif(btrim(o.numero), ''), 'OC sin número (ref. ' || o.referencia || ')'),
         o.creado_por
    from public.ordenes_compra_materiales o
   where o.anulada_en is null
     and o.aprobacion not in ('RECHAZADA', 'ANULADA')
     and exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = o.id and d.material_id = p_id);
$$;

-- ============================================================ la bandeja
create or replace function public.materiales_por_revisar()
returns table (
  id uuid, codigo text, descripcion text, especificacion text,
  categoria_id uuid, categoria text, unidad_id uuid, unidad text,
  dado_de_alta_por text, dado_de_alta_en timestamptz,
  en_ordenes integer, con_movimientos boolean, con_pedidos boolean
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('almacen.recibir');
  return query
    select m.id, m.codigo, m.descripcion, m.especificacion_tecnica,
           m.categoria_id, c.nombre, m.unidad_medida_id, um.codigo,
           nullif(btrim(coalesce(u.nombres, '') || ' ' || coalesce(u.apellidos, '')), ''), m.creado_en,
           (select count(*)::integer from public.material_ordenes_vivas(m.id)),
           public.material_con_movimientos(m.id),
           public.material_con_pedidos(m.id)
      from public.materiales m
      join public.categorias_material c on c.id = m.categoria_id
      join public.unidades_medida um on um.id = m.unidad_medida_id
      left join public.usuarios u on u.id = m.creado_por
     where m.revision_almacen_pendiente and m.activo
     order by m.creado_en;
end;
$$;

-- Avisa a quien hizo cada orden viva donde está el material, y a quien lo dio de alta,
-- con el número de sus órdenes. Devuelve a cuántas personas les llegó el aviso.
create or replace function public.avisar_material_corregido(p_id uuid, p_titulo text, p_cuerpo text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_yo uuid := public.usuario_actual();
  v_creador uuid;
  v_total integer := 0;
begin
  select m.creado_por into v_creador from public.materiales m where m.id = p_id;
  for r in
    select x.usuario, x.ordenes
      from (
        select v.creado_por as usuario, string_agg(v.nombre, ', ' order by v.nombre) as ordenes
          from public.material_ordenes_vivas(p_id) v
         where v.creado_por is not null
         group by v.creado_por
        union all
        select v_creador, (select string_agg(v.nombre, ', ' order by v.nombre) from public.material_ordenes_vivas(p_id) v)
         where v_creador is not null
           and not exists (select 1 from public.material_ordenes_vivas(p_id) v where v.creado_por = v_creador)
      ) x
  loop
    v_total := v_total + public.notificar_a_usuario(r.usuario, p_titulo,
      left(p_cuerpo || ' Está en ' || r.ordenes || ': revisa que la cantidad y el precio pedidos sigan bien.', 500),
      '/compras/ordenes', 'materiales', p_id, v_yo);
  end loop;
  return v_total;
end;
$$;

-- ======================================================== la corrección
create or replace function public.almacen_revisar_material(
  p_id             uuid,
  p_descripcion    text,
  p_categoria_id   uuid,
  p_unidad_id      uuid,
  p_codigo         text,
  p_especificacion text default null
)
returns table (material_id uuid, codigo text, descripcion text, unidad text, en_ordenes integer, cambio boolean, avisados integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo       uuid := public.usuario_actual();
  v_m        public.materiales%rowtype;
  v_desc     text := btrim(coalesce(p_descripcion, ''));
  v_espec    text := nullif(btrim(coalesce(p_especificacion, '')), '');
  v_codigo   text := upper(btrim(coalesce(p_codigo, '')));
  v_unidad   text;
  v_antes    text;
  v_otro     public.materiales%rowtype;
  v_revisor  text;
  v_cambia_nombre boolean;
  v_cambia_unidad boolean;
  v_cambia_codigo boolean;
  v_ordenes  integer;
  v_avisados integer := 0;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null then
    raise exception 'No se pudo identificar el material. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if char_length(v_desc) < 3 or char_length(v_desc) > 300 then
    raise exception 'Escribe cómo se llama el material, de 3 a 300 letras.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_espec, '')) > 300 then
    raise exception 'La especificación pasa de 300 letras.' using errcode = 'check_violation';
  end if;
  if v_codigo !~ '^[A-ZÑ0-9][A-ZÑ0-9._-]{2,39}$' then
    raise exception 'El código lleva de 3 a 40 letras, números o guiones, sin espacios (por ejemplo MP-PL-AC-LA-0123).'
      using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.categorias_material c where c.id = p_categoria_id and c.activo) then
    raise exception 'Elige la categoría del material.' using errcode = 'check_violation';
  end if;
  select um.codigo into v_unidad from public.unidades_medida um where um.id = p_unidad_id and um.activo;
  if not found then
    raise exception 'Elige la unidad en que se cuenta el material.' using errcode = 'check_violation';
  end if;

  -- Una sola persona a la vez por material: dos revisiones juntas no se pisan.
  select * into v_m from public.materiales m where m.id = p_id for update;
  if not found or not v_m.activo then
    raise exception 'El material no existe o está dado de baja.' using errcode = 'check_violation';
  end if;
  if not v_m.revision_almacen_pendiente then
    if v_m.revisado_por is null then
      raise exception 'Este material no es de los que Logística dio de alta: el catálogo es de Diseño y no se corrige desde aquí.'
        using errcode = 'check_violation';
    end if;
    -- El mismo envío otra vez (la respuesta se perdió): devuelve lo mismo si trae lo mismo.
    if v_m.revisado_por = v_yo
       and public.nombre_de_material(v_m.descripcion) = public.nombre_de_material(v_desc)
       and v_m.categoria_id = p_categoria_id and v_m.unidad_medida_id = p_unidad_id
       and upper(v_m.codigo) = v_codigo and v_m.especificacion_tecnica is not distinct from v_espec then
      select count(*)::integer into v_ordenes from public.material_ordenes_vivas(p_id);
      return query select v_m.id, v_m.codigo, v_m.descripcion, v_unidad, v_ordenes, false, 0;
      return;
    end if;
    if v_m.revisado_por = v_yo then
      raise exception 'Este material ya quedó revisado la primera vez que lo enviaste, con otros datos: búscalo en el kardex para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    select nullif(btrim(coalesce(u.nombres, '') || ' ' || coalesce(u.apellidos, '')), '') into v_revisor
      from public.usuarios u where u.id = v_m.revisado_por;
    raise exception 'Este material ya lo revisó % el %: vuelve a cargar la pantalla.',
      coalesce(v_revisor, 'otra persona de Almacén'), to_char(v_m.revisado_en at time zone 'America/Lima', 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;

  v_cambia_nombre := public.nombre_de_material(v_m.descripcion) <> public.nombre_de_material(v_desc);
  v_cambia_unidad := v_m.unidad_medida_id <> p_unidad_id;
  v_cambia_codigo := upper(v_m.codigo) <> v_codigo;

  -- La unidad es lo que ata el saldo: con movimientos o con pedidos en otra unidad no se cambia.
  -- El nombre, la categoría, la especificación y el código son etiquetas: se corrigen siempre.
  if v_cambia_unidad and public.material_con_movimientos(p_id) then
    raise exception '«%» ya tiene movimientos en el almacén: su unidad ya no se cambia, porque el saldo está en ella. Confírmalo con la unidad que tiene.',
      v_m.descripcion using errcode = 'check_violation';
  end if;
  if v_cambia_unidad and public.material_con_pedidos(p_id) then
    raise exception '«%» ya está en un requerimiento, una OT o un código interno con su unidad: no se puede cambiar. Confírmalo con la unidad que tiene.',
      v_m.descripcion using errcode = 'check_violation';
  end if;

  if v_cambia_nombre or v_cambia_unidad then
    perform pg_advisory_xact_lock(hashtextextended(public.unaccent(public.nombre_de_material(v_desc)) || '|' || p_unidad_id::text, 0));
    select * into v_otro from public.materiales m
     where m.id <> p_id and m.activo and m.unidad_medida_id = p_unidad_id
       and public.unaccent(public.nombre_de_material(m.descripcion)) = public.unaccent(public.nombre_de_material(v_desc))
     order by m.creado_en limit 1;
    if found then
      raise exception '«%» ya está en el catálogo en esa unidad, con el código %. No se duplica: si es el mismo material, usa «Ya está en el catálogo» para unirlos.',
        v_otro.descripcion, v_otro.codigo using errcode = 'check_violation';
    end if;
  end if;
  if v_cambia_codigo then
    perform pg_advisory_xact_lock(hashtextextended('codigo-material|' || v_codigo, 0));
    if exists (select 1 from public.materiales m where upper(m.codigo) = v_codigo and m.id <> p_id) then
      raise exception 'El código % ya lo tiene otro material.', v_codigo using errcode = 'unique_violation';
    end if;
  end if;

  select um.codigo into v_antes from public.unidades_medida um where um.id = v_m.unidad_medida_id;
  update public.materiales
     set descripcion = v_desc,
         categoria_id = p_categoria_id,
         unidad_medida_id = p_unidad_id,
         especificacion_tecnica = v_espec,
         codigo = v_codigo,
         revision_almacen_pendiente = false,
         revisado_por = v_yo,
         revisado_en = now(),
         observaciones = left('Dado de alta por Logística desde una orden de compra; revisado por Almacén.'
           || case when v_cambia_nombre or v_cambia_unidad or v_cambia_codigo
                   then ' Antes: ' || v_m.descripcion || ' (' || v_antes || ', ' || v_m.codigo || ').' else '' end, 500)
   where id = p_id;

  -- Lo leído como «pendiente» por los demás almaceneros ya está atendido.
  update public.notificaciones n set leida_en = now()
   where n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null;

  select count(*)::integer into v_ordenes from public.material_ordenes_vivas(p_id);
  if (v_cambia_nombre or v_cambia_unidad or v_cambia_codigo) and v_ordenes > 0 then
    v_avisados := public.avisar_material_corregido(p_id, 'Almacén corrigió un material de tus órdenes',
      'Almacén corrigió «' || v_m.descripcion || '»: ahora es «' || v_desc || '» (' || v_unidad || ', código ' || v_codigo || ').'
      || case when v_cambia_unidad then ' La unidad pasó de ' || v_antes || ' a ' || v_unidad || '.' else '' end);
  end if;

  return query select p_id, v_codigo, v_desc, v_unidad, v_ordenes, (v_cambia_nombre or v_cambia_unidad or v_cambia_codigo), v_avisados;
end;
$$;

-- ======================================================== «es el mismo que…»
create or replace function public.almacen_unir_material(p_id uuid, p_con uuid)
returns table (material_id uuid, codigo text, descripcion text, unidad text, en_ordenes integer, avisados integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo       uuid := public.usuario_actual();
  v_m        public.materiales%rowtype;
  v_destino  public.materiales%rowtype;
  v_unidad   text;
  v_ordenes  integer;
  v_avisados integer := 0;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null or p_con is null or p_id = p_con then
    raise exception 'Elige el material del catálogo con el que se une.' using errcode = 'check_violation';
  end if;

  -- Los dos, en el mismo orden para que dos uniones a la vez no se esperen una a la otra.
  perform 1 from public.materiales m where m.id in (p_id, p_con) order by m.id for update;
  select * into v_m from public.materiales m where m.id = p_id;
  if not found or not v_m.activo or not v_m.revision_almacen_pendiente then
    raise exception 'Ese material ya no está por revisar: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_destino from public.materiales m where m.id = p_con;
  if not found or not v_destino.activo then
    raise exception 'El material del catálogo no existe o está dado de baja.' using errcode = 'check_violation';
  end if;
  if v_destino.revision_almacen_pendiente then
    raise exception '«%» también está por revisar: confírmalo primero y únelo después.', v_destino.descripcion
      using errcode = 'check_violation';
  end if;
  if v_destino.unidad_medida_id <> v_m.unidad_medida_id then
    raise exception '«%» se cuenta en otra unidad que «%»: corrige primero la unidad del nuevo para que coincida.',
      v_destino.descripcion, v_m.descripcion using errcode = 'check_violation';
  end if;
  if public.material_con_movimientos(p_id) or public.material_con_pedidos(p_id) then
    raise exception '«%» ya tiene movimientos o lo pide un requerimiento, una OT o un código interno: no se puede unir a otro. Confírmalo como está.',
      v_m.descripcion using errcode = 'check_violation';
  end if;

  select um.codigo into v_unidad from public.unidades_medida um where um.id = v_destino.unidad_medida_id;
  select count(*)::integer into v_ordenes from public.material_ordenes_vivas(p_id);

  -- Quien hizo cada orden se entera antes de que la línea cambie de material.
  if v_ordenes > 0 then
    v_avisados := public.avisar_material_corregido(p_id, 'Almacén unió un material de tus órdenes',
      '«' || v_m.descripcion || '» ya estaba en el catálogo como «' || v_destino.descripcion || '» (código ' || v_destino.codigo
      || '): tus órdenes ahora lo llevan con ese nombre.');
  end if;

  update public.orden_compra_material_detalles d set material_id = p_con where d.material_id = p_id;
  update public.ingresos_pendientes_almacen i set material_id = p_con where i.material_id = p_id and i.movimiento_id is null;
  update public.materiales
     set activo = false,
         revision_almacen_pendiente = false,
         revisado_por = v_yo,
         revisado_en = now(),
         observaciones = left('Dado de alta por Logística desde una orden de compra; Almacén lo unió a «' || v_destino.descripcion
           || '» (' || v_destino.codigo || '): era el mismo material.', 500)
   where id = p_id;
  update public.notificaciones n set leida_en = now()
   where n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null;

  return query select p_con, v_destino.codigo, v_destino.descripcion, v_unidad, v_ordenes, v_avisados;
end;
$$;

revoke all on function public.materiales_por_revisar() from public, anon;
grant execute on function public.materiales_por_revisar() to authenticated;
revoke all on function public.material_con_movimientos(uuid) from public, anon, authenticated;
revoke all on function public.material_con_pedidos(uuid) from public, anon, authenticated;
revoke all on function public.material_ordenes_vivas(uuid) from public, anon, authenticated;
revoke all on function public.avisar_material_corregido(uuid, text, text) from public, anon, authenticated;
revoke all on function public.almacen_revisar_material(uuid, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.almacen_revisar_material(uuid, text, uuid, uuid, text, text) to authenticated;
revoke all on function public.almacen_unir_material(uuid, uuid) from public, anon;
grant execute on function public.almacen_unir_material(uuid, uuid) to authenticated;

comment on function public.materiales_por_revisar() is
  'Almacén (almacen.recibir): los materiales que Logística dio de alta y falta revisar, con las órdenes de compra vivas donde están y si ya se movieron o los piden.';
comment on function public.almacen_revisar_material(uuid, text, uuid, uuid, text, text) is
  'Almacén (almacen.recibir) corrige y confirma el material que Logística dio de alta: nombre, categoría, unidad, especificación y código. La unidad no cambia con movimientos o pedidos. Avisa a quien tiene el material en una orden de compra. No toca el resto del catálogo, que es de Diseño.';
comment on function public.almacen_unir_material(uuid, uuid) is
  'Almacén (almacen.recibir): el material que Logística dio de alta es el mismo que otro del catálogo; apunta las órdenes de compra al que ya estaba y da de baja el provisional. Solo si no se movió, nadie lo pide y la unidad es la misma.';
