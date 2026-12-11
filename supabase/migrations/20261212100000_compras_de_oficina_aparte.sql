-- =============================================================================
-- Las compras de oficina, aparte de las de planta (observaciones de
-- Administración, entrega 3, pedidos 22 a 30; 2026-12-11).
--
-- Administración pidió no mezclar lo de su oficina con lo que pide Ingeniería:
--
--   * Su propia base de insumos (pedido 24): la hoja bond, el tóner y el café
--     no se buscan entre las planchas y los perfiles. Un material es «de
--     oficina» con una marca (`materiales.de_oficina`). Solo Administración
--     agrega uno nuevo a esa base o suma uno del catálogo que ya existe
--     (`requerimientos.administracion`, el permiso con que registra su RQA).
--   * Su propio padrón de proveedores (pedido 30, decisión D6): una marca en
--     cada proveedor, de Administración, de Logística o de ambos, sin duplicar
--     el padrón. En «Mis órdenes de compra» salen solo los de Administración, y
--     en las OC de Logística solo los de Logística. Administración registra
--     los suyos (`proveedores.oficina`, nuevo) y suma a su base uno que ya
--     está; los de Logística los sigue llevando quien lleva el padrón.
--   * El indicador de precios (pedido 28): cada insumo de una OC contra la
--     última compra del mismo insumo, al mismo proveedor y a otro.
--   * El visor de documentos de la OC (pedido 29): la guía de remisión la
--     abría solo Logística, el conductor, Contabilidad y Adquisiciones; ahora
--     también quien consulta las compras (`compras.ver`, Administración).
--
-- En producción, al escribir esto, no había ningún RQA ni ninguna OC de área
-- (medido el 2026-12-11): nada que marcar de antes. Igual, la migración marca
-- lo que ya se compró para una oficina, por si corre en otra base.
--
-- Sin DROP ni borrados: el conector de producción no deja pasar ninguno.
-- =============================================================================

-- 1. El proveedor de Administración, de Logística o de ambos ----------------------
alter table public.proveedores add column if not exists de_administracion boolean not null default false;
alter table public.proveedores add column if not exists de_logistica boolean not null default true;
comment on column public.proveedores.de_administracion is
  'Está en el padrón de Administración: sale al elegir el proveedor de una OC de oficina (decisión D6, 2026-12-11).';
comment on column public.proveedores.de_logistica is
  'Está en el padrón de Logística: sale al elegir el proveedor de una OC de planta o de servicio (decisión D6, 2026-12-11).';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_proveedores_de_alguien') then
    alter table public.proveedores add constraint ck_proveedores_de_alguien check (de_administracion or de_logistica);
  end if;
end $$;

-- Lo ya comprado para una oficina (una OC de área, o de un RQA): de Administración;
-- y si además se le compró para planta, de los dos.
with oficina as (
  select distinct o.proveedor_id
    from public.ordenes_compra_materiales o
   where o.proveedor_id is not null
     and (o.area_id is not null
          or exists (select 1 from public.requerimiento_lineas l
                       join public.requerimientos r on r.id = l.requerimiento_id
                      where l.orden_compra_id = o.id and r.tipo = 'ADMINISTRACION'))
), planta as (
  select distinct o.proveedor_id
    from public.ordenes_compra_materiales o
   where o.proveedor_id is not null
     and o.area_id is null
     and not exists (select 1 from public.requerimiento_lineas l
                       join public.requerimientos r on r.id = l.requerimiento_id
                      where l.orden_compra_id = o.id and r.tipo = 'ADMINISTRACION')
)
update public.proveedores p
   set de_administracion = true,
       de_logistica = p.id in (select proveedor_id from planta)
 where p.id in (select proveedor_id from oficina)
   and not p.de_administracion;

-- El permiso de Administración para su padrón.
insert into public.permisos (codigo, modulo, descripcion) values
  ('proveedores.oficina', 'Proveedores',
   'Registrar y corregir los proveedores de Administración, y sumar a su base uno que ya está en el padrón')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'proveedores.oficina' from public.roles r where r.codigo = 'ADMINISTRACION'
on conflict do nothing;

-- Administración escribe solo los proveedores que son solo suyos: los de Logística
-- (y los de ambos) los corrige quien lleva el padrón (`proveedores.editar`).
alter policy crear_proveedores on public.proveedores
  with check (
    (select public.es_admin())
    or (select public.tiene_permiso('proveedores.editar'))
    or ((select public.tiene_permiso('proveedores.oficina')) and de_administracion and not de_logistica)
  );
alter policy editar_proveedores on public.proveedores
  using (
    (select public.es_admin())
    or (select public.tiene_permiso('proveedores.editar'))
    or ((select public.tiene_permiso('proveedores.oficina')) and de_administracion and not de_logistica)
  )
  with check (
    (select public.es_admin())
    or (select public.tiene_permiso('proveedores.editar'))
    or ((select public.tiene_permiso('proveedores.oficina')) and de_administracion and not de_logistica)
  );

-- Sumar a la base de Administración un proveedor que ya está en el padrón, o
-- sacarlo de ella. No toca nada más del proveedor: sus datos y sus cuentas los
-- sigue llevando el padrón. Uno que es solo de Administración no se saca: se
-- da de baja, para que sus compras lo sigan nombrando.
create or replace function public.proveedor_de_oficina(p_proveedor uuid, p_de_oficina boolean)
returns table (id uuid, razon_social text, de_administracion boolean, de_logistica boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.proveedores%rowtype;
begin
  if not (public.es_admin() or public.tiene_permiso('proveedores.oficina') or public.tiene_permiso('proveedores.editar')) then
    raise exception 'Tu puesto no lleva el padrón de proveedores de Administración.' using errcode = 'insufficient_privilege';
  end if;
  if p_de_oficina is null then
    raise exception 'Di si el proveedor entra o sale de la base de Administración.' using errcode = 'check_violation';
  end if;
  select * into v from public.proveedores pr where pr.id = p_proveedor for update;
  if not found then
    raise exception 'Ese proveedor no está en el padrón.' using errcode = 'no_data_found';
  end if;
  if not p_de_oficina and not v.de_logistica then
    raise exception '% es solo de Administración: si ya no le compras, dalo de baja.', v.razon_social using errcode = 'check_violation';
  end if;
  if p_de_oficina and not v.activo then
    raise exception '% está dado de baja: pide que lo reactiven antes de sumarlo.', v.razon_social using errcode = 'check_violation';
  end if;
  if v.de_administracion is distinct from p_de_oficina then
    update public.proveedores pr set de_administracion = p_de_oficina where pr.id = p_proveedor returning * into v;
  end if;
  return query select v.id, v.razon_social, v.de_administracion, v.de_logistica;
end;
$$;
revoke all on function public.proveedor_de_oficina(uuid, boolean) from public, anon;
grant execute on function public.proveedor_de_oficina(uuid, boolean) to authenticated;

-- 2. Los insumos de oficina ---------------------------------------------------------
alter table public.materiales add column if not exists de_oficina boolean not null default false;
comment on column public.materiales.de_oficina is
  'Es un insumo de la base de Administración (lo de oficina): sale en el RQA y en la OC de un área, y no en el requerimiento de planta (pedido 24, 2026-12-11).';

-- Lo que ya se pidió en un RQA o se compró para una oficina, y nunca para planta.
update public.materiales m
   set de_oficina = true
 where not m.de_oficina
   and (exists (select 1 from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
                 where l.material_id = m.id and r.tipo = 'ADMINISTRACION')
        or exists (select 1 from public.orden_compra_material_detalles d join public.ordenes_compra_materiales o on o.id = d.orden_compra_id
                    where d.material_id = m.id and o.area_id is not null))
   and not exists (select 1 from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
                    where l.material_id = m.id and r.tipo <> 'ADMINISTRACION')
   and not exists (select 1 from public.orden_compra_material_detalles d join public.ordenes_compra_materiales o on o.id = d.orden_compra_id
                    where d.material_id = m.id and o.area_id is null
                      and not exists (select 1 from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
                                       where l.orden_compra_id = o.id and r.tipo = 'ADMINISTRACION'));

-- La codificación de Administración (hoja «Control» de su base de insumos):
-- ADM-<tipo>-<categoría>-<correlativo>, como ADM-MAT-PAP-001 (papel bond A4) o
-- ADM-EQP-TIC-001 (laptop de gerencia). El tipo dice qué es (material, útil,
-- equipo…) y la categoría, de qué familia de la oficina; cada categoría es una
-- fila de `categorias_material` con el código ADM_<categoría>, para que el
-- insumo de oficina tenga su categoría como cualquier material.
insert into public.categorias_material (codigo, nombre, descripcion, orden_visual, activo)
values
  ('ADM_PAP', 'Papelería', 'Oficina: papel bond, membretado, cartulina, sobres, notas adhesivas.', 901, true),
  ('ADM_ESC', 'Escritorio', 'Oficina: lapiceros, lápices, borradores, resaltadores, plumones.', 902, true),
  ('ADM_ARC', 'Archivo', 'Oficina: folders, archivadores, micas, separadores, cajas archivadoras.', 903, true),
  ('ADM_ACC', 'Accesorios de oficina', 'Oficina: grapadoras, perforadores, tijeras, reglas, bandejas.', 904, true),
  ('ADM_ADH', 'Adhesivos', 'Oficina: cintas, goma, pegamento.', 905, true),
  ('ADM_IMP', 'Impresión', 'Oficina: tóner, tintas, cartuchos.', 906, true),
  ('ADM_SEL', 'Sellos', 'Oficina: sellos, almohadillas, tinta para sellos.', 907, true),
  ('ADM_LIB', 'Libros de la empresa', 'Oficina: libro de actas, de matrícula de acciones y demás libros.', 908, true),
  ('ADM_TIC', 'Tecnología', 'Oficina: laptops, PC, monitores, teclados, mouse, USB, cables.', 909, true),
  ('ADM_OFI', 'Mobiliario de oficina', 'Oficina: escritorios, sillas, mesas, estantes, archivadores metálicos.', 910, true),
  ('ADM_LIM', 'Limpieza de oficina', 'Oficina: paños, limpiavidrios, alcohol, desinfectante, papel toalla.', 911, true)
on conflict (codigo) do nothing;

-- Los tipos de la codificación de Administración, con lo que comprende cada uno.
create or replace function public.tipo_de_insumo_de_oficina(p_tipo text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case p_tipo
    when 'MAT' then 'Material'
    when 'UTL' then 'Útil'
    when 'EQP' then 'Equipo'
    when 'MOB' then 'Mobiliario'
    when 'ACT' then 'Activo'
    when 'ACC' then 'Accesorio'
    when 'INS' then 'Insumo'
    when 'OTR' then 'Otros'
  end
$$;
revoke all on function public.tipo_de_insumo_de_oficina(text) from public, anon;
grant execute on function public.tipo_de_insumo_de_oficina(text) to authenticated;

-- El código que sigue en la serie de ese tipo y esa categoría: ADM-MAT-PAP-005
-- tras el 004. Se llama con el candado de su serie ya tomado.
create or replace function public.siguiente_codigo_de_oficina(p_tipo text, p_categoria text)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_prefijo text := 'ADM-' || p_tipo || '-' || p_categoria || '-';
  v_ultimo  integer;
begin
  select coalesce(max(substring(m.codigo from char_length(v_prefijo) + 1)::integer), 0)
    into v_ultimo
    from public.materiales m
   where m.codigo like v_prefijo || '%'
     and substring(m.codigo from char_length(v_prefijo) + 1) ~ '^\d{1,6}$';
  return v_prefijo || lpad((v_ultimo + 1)::text, 3, '0');
end;
$$;
revoke all on function public.siguiente_codigo_de_oficina(text, text) from public, anon, authenticated;

-- Administración da de alta un insumo de oficina, con su código ADM. Si el mismo
-- nombre en la misma unidad ya está en el catálogo, lo suma a su base en vez de
-- crear otro, y conserva el código que tenía.
create or replace function public.registrar_insumo_de_oficina(
  p_id           uuid,
  p_descripcion  text,
  p_tipo         text,
  p_categoria_id uuid,
  p_unidad_id    uuid
)
returns table (material_id uuid, ya_estaba boolean, codigo text, descripcion text, unidad text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo        uuid := public.usuario_actual();
  v_desc      text := btrim(coalesce(p_descripcion, ''));
  v_material  public.materiales%rowtype;
  v_unidad    text;
  v_categoria text;
  v_codigo    text;
begin
  perform public.exigir_permiso('requerimientos.administracion');
  if p_id is null then
    raise exception 'No se pudo identificar el envío. Vuelve a abrir la ventana.' using errcode = 'check_violation';
  end if;
  if char_length(v_desc) < 3 or char_length(v_desc) > 300 then
    raise exception 'Escribe cómo se llama el insumo, de 3 a 300 letras.' using errcode = 'check_violation';
  end if;
  if public.tipo_de_insumo_de_oficina(p_tipo) is null then
    raise exception 'Elige qué es el insumo: material, útil, equipo, mobiliario, activo, accesorio, insumo u otros.' using errcode = 'check_violation';
  end if;
  select substring(c.codigo from 5) into v_categoria
    from public.categorias_material c
   where c.id = p_categoria_id and c.activo and c.codigo like 'ADM\_%';
  if not found then
    raise exception 'Elige la categoría de oficina del insumo (papelería, escritorio, tecnología…).' using errcode = 'check_violation';
  end if;
  select um.codigo into v_unidad from public.unidades_medida um where um.id = p_unidad_id and um.activo;
  if not found then
    raise exception 'Elige la unidad en que se cuenta el insumo.' using errcode = 'check_violation';
  end if;

  -- El mismo envío otra vez (la respuesta se perdió): el mismo insumo si trae lo mismo.
  select * into v_material from public.materiales m where m.id = p_id;
  if found then
    if v_material.creado_por is distinct from v_yo
       or public.nombre_de_material(v_material.descripcion) <> public.nombre_de_material(v_desc)
       or v_material.unidad_medida_id <> p_unidad_id
       or v_material.categoria_id <> p_categoria_id
       or v_material.codigo not like 'ADM-' || p_tipo || '-%' then
      raise exception 'Ese insumo ya quedó registrado la primera vez que lo enviaste con otros datos: busca "%" en los insumos de oficina.',
        v_material.descripcion using errcode = 'check_violation';
    end if;
    return query select v_material.id, false, v_material.codigo, v_material.descripcion, v_unidad;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(public.unaccent(public.nombre_de_material(v_desc)) || '|' || p_unidad_id::text, 0));

  select * into v_material from public.materiales m
   where m.activo and m.unidad_medida_id = p_unidad_id
     and public.unaccent(public.nombre_de_material(m.descripcion)) = public.unaccent(public.nombre_de_material(v_desc))
   order by m.de_oficina desc, m.unidad_pendiente, m.creado_en limit 1;
  if found then
    if not v_material.de_oficina then
      update public.materiales m set de_oficina = true where m.id = v_material.id returning * into v_material;
    end if;
    return query select v_material.id, true, v_material.codigo, v_material.descripcion, v_unidad;
    return;
  end if;

  -- El correlativo de su serie, de a uno: dos altas a la vez no se llevan el mismo número.
  perform pg_advisory_xact_lock(hashtextextended('ADM-' || p_tipo || '-' || v_categoria, 0));
  v_codigo := public.siguiente_codigo_de_oficina(p_tipo, v_categoria);

  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id,
                                 unidad_pendiente, activo, creado_por, observaciones, de_oficina)
  values (p_id, v_codigo, v_desc, p_categoria_id, p_unidad_id,
          false, true, v_yo, 'Insumo de oficina dado de alta por Administración.', true)
  returning * into v_material;

  return query select v_material.id, false, v_material.codigo, v_material.descripcion, v_unidad;
end;
$$;
revoke all on function public.registrar_insumo_de_oficina(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.registrar_insumo_de_oficina(uuid, text, text, uuid, uuid) to authenticated;

-- Sumar a la base de oficina un material del catálogo, o sacarlo de ella. El
-- material sigue en el catálogo: lo que ya se pidió o compró lo sigue nombrando.
create or replace function public.insumo_de_oficina(p_material uuid, p_de_oficina boolean)
returns table (id uuid, descripcion text, de_oficina boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.materiales%rowtype;
begin
  perform public.exigir_permiso('requerimientos.administracion');
  if p_de_oficina is null then
    raise exception 'Di si el insumo entra o sale de la base de oficina.' using errcode = 'check_violation';
  end if;
  select * into v from public.materiales m where m.id = p_material for update;
  if not found then
    raise exception 'Ese material no está en el catálogo.' using errcode = 'no_data_found';
  end if;
  if p_de_oficina and not v.activo then
    raise exception '% está dado de baja en el catálogo: no se puede sumar.', v.descripcion using errcode = 'check_violation';
  end if;
  if v.de_oficina is distinct from p_de_oficina then
    update public.materiales m set de_oficina = p_de_oficina where m.id = p_material returning * into v;
  end if;
  return query select v.id, v.descripcion, v.de_oficina;
end;
$$;
revoke all on function public.insumo_de_oficina(uuid, boolean) from public, anon;
grant execute on function public.insumo_de_oficina(uuid, boolean) to authenticated;

-- 3. La guía de remisión, también para quien consulta las compras -------------------
-- Su PDF lo deja ver la política de Storage si quien mira ve la fila
-- (`guia_remision_ver`), así que basta con esta. Con `compras.ver`, solo la de
-- una OC de oficina (de un área o de un RQ de Administración) que esa persona
-- ve: la política de la OC le esconde las de otras áreas, y la guía no puede
-- dejar ver lo que la OC tapa. Las de planta siguen como estaban (Almacén no
-- las ve, check 403).
alter policy ver_guias_remision_compra on public.guias_remision_compra
  using (
    (select public.es_admin())
    or (select public.tiene_permiso('compras.programar_recojo'))
    or (select public.tiene_permiso('compras.guia_remision'))
    or (select public.tiene_permiso('compras.recojo'))
    or (select public.tiene_permiso('adquisiciones.ver'))
    or ((select public.tiene_permiso('compras.ver'))
        and exists (
          select 1 from public.ordenes_compra_materiales o
           where o.id = guias_remision_compra.orden_compra_id
             and (o.area_id is not null
                  or exists (select 1 from public.requerimiento_lineas l
                               join public.requerimientos r on r.id = l.requerimiento_id
                              where l.orden_compra_id = o.id and r.tipo = 'ADMINISTRACION'))))
  );

-- 4. El precio de cada insumo contra las compras de antes ---------------------------
-- Para cada insumo de las OC pedidas: su precio sin IGV, y el de la última OC
-- vigente de antes con el mismo insumo en la misma moneda, al mismo proveedor y
-- a otro. Corre con los permisos de quien pregunta: compara con lo que puede ver.
create or replace function public.precios_anteriores_de_compras(p_ids uuid[])
returns table (
  orden_compra_id uuid,
  material_id uuid,
  descripcion text,
  unidad text,
  moneda text,
  precio numeric,
  mismo_precio numeric,
  mismo_oc text,
  mismo_en timestamptz,
  otro_precio numeric,
  otro_oc text,
  otro_proveedor text,
  otro_en timestamptz
)
language plpgsql
stable
set search_path to 'public'
as $$
begin
  return query
  with lineas as (
    select distinct on (d.orden_compra_id, d.material_id)
           d.orden_compra_id, d.material_id, d.precio_unitario as precio,
           o.moneda, o.proveedor_id, o.proveedor, o.creado_en
      from public.orden_compra_material_detalles d
      join public.ordenes_compra_materiales o on o.id = d.orden_compra_id
     where d.orden_compra_id = any(p_ids)
       and d.material_id is not null
       and d.precio_unitario > 0
     order by d.orden_compra_id, d.material_id, d.precio_unitario desc
  ), antes as (
    select d.material_id, d.precio_unitario as precio, o.moneda, o.proveedor_id, o.proveedor,
           o.creado_en, public.nombre_de_oc(o.numero, o.referencia) as oc
      from public.orden_compra_material_detalles d
      join public.ordenes_compra_materiales o on o.id = d.orden_compra_id
     where d.material_id in (select l.material_id from lineas l)
       and d.precio_unitario > 0
       and o.aprobacion not in ('RECHAZADA', 'ANULADA')
  )
  select l.orden_compra_id, l.material_id, m.descripcion, um.codigo, l.moneda, l.precio,
         mismo.precio, mismo.oc, mismo.creado_en,
         otro.precio, otro.oc, otro.proveedor, otro.creado_en
    from lineas l
    join public.materiales m on m.id = l.material_id
    left join public.unidades_medida um on um.id = m.unidad_medida_id
    left join lateral (
      select a.precio, a.oc, a.creado_en from antes a
       where a.material_id = l.material_id and a.moneda = l.moneda and a.creado_en < l.creado_en
         and coalesce(a.proveedor_id::text, upper(a.proveedor)) = coalesce(l.proveedor_id::text, upper(l.proveedor))
       order by a.creado_en desc limit 1
    ) mismo on true
    left join lateral (
      select a.precio, a.oc, a.proveedor, a.creado_en from antes a
       where a.material_id = l.material_id and a.moneda = l.moneda and a.creado_en < l.creado_en
         and coalesce(a.proveedor_id::text, upper(a.proveedor)) <> coalesce(l.proveedor_id::text, upper(l.proveedor))
       order by a.creado_en desc limit 1
    ) otro on true;
end;
$$;
revoke all on function public.precios_anteriores_de_compras(uuid[]) from public, anon;
grant execute on function public.precios_anteriores_de_compras(uuid[]) to authenticated;
comment on function public.precios_anteriores_de_compras(uuid[]) is
  'mismo_oc y otro_oc: el nombre armado con nombre_de_oc(numero, referencia), no el número: la OC de antes de la serie se nombra por la referencia del proveedor. Para el precio de cada insumo frente a las compras de antes (pedido 28 de Administración).';
