-- =============================================================================
-- EL RQ DE LAS ÁREAS PASA PRIMERO POR REQUERIMIENTOS, COMO UN PEDIDO
-- -----------------------------------------------------------------------------
-- En Metal Work el material lo pide el área a Requerimientos, y Requerimientos
-- lo registra («Diseño coordina y pide material a Requerimientos →
-- Requerimientos registra materiales; Logística descarga», del flujograma de la
-- empresa en docs/ANALISIS-ONEDRIVE.md). El sistema dejó que la supervisión de
-- cada área (20261120300000), Mantenimiento (20261126996000) y el colaborador
-- de Diseño (20261106100000) registraran su RQ, y ese RQ le llegaba directo a
-- Almacén y a Logística sin que Requerimientos se enterara.
--
-- Decisión de DKS (2026-12-01, «Ok, con las recomendaciones»): todo RQ de
-- operación que no registre Requerimientos le llega primero a Requerimientos
-- como un PEDIDO; Requerimientos lo valida y recién entonces sigue el circuito
-- de siempre: Almacén revisa el stock y Logística compra solo lo que falta.
--
--   * El RQ nace con su número, como hoy (no deja huecos en la serie), en el
--     estado nuevo PEDIDO. Lo decide la base al registrarlo
--     (`fn_rq_pedido_pasa_por_requerimientos`): quien no tiene
--     `requerimientos.validar` registra un pedido; Requerimientos y el
--     administrador siguen directo a Almacén.
--   * `requerimientos.validar` es del puesto Requerimientos.
--   * `validar_requerimiento(id, nota)` lo pasa a POR_ATENDER y deja quién,
--     cuándo y su nota. A Almacén le llega «por revisar» y a quien lo pidió,
--     que ya pasó.
--   * Antes de validarlo, Requerimientos puede corregir los insumos y las
--     cantidades con su justificante (`corregir_requerimiento`, también el
--     material, como Almacén antes de revisar). A quien lo pidió le llega qué
--     le cambiaron.
--   * Si no procede, Requerimientos lo rechaza anulándolo con su motivo
--     (`anular_requerimiento`): queda anulado como evidencia, nunca se borra, y
--     a quien lo pidió le llega el motivo.
--   * Mientras es un pedido, Almacén y Logística no lo atienden: no se revisa,
--     no se compra y no sale nada del kardex por él
--     (`fn_salida_espera_la_validacion`). Lo que les avisaría (que se corrigió,
--     que se anuló) le llega a Requerimientos (`fn_rq_avisar`).
--   * El RQ de Administración (RQA) no cambia: es lo de la oficina y lo lleva
--     la administradora.
--   * El recorrido y el avance de cada RQ dicen que lo tiene Requerimientos.
--
-- En producción había un solo RQ al escribir esta migración, registrado por
-- Requerimientos y ya listo en almacén: ningún RQ en curso cambia de camino.
-- =============================================================================

-- Las funciones que se reemplazan tienen que estar como se las conoce: la de
-- antes o la de esta migración. Si alguien las cambió a mano, se detiene.
do $$
declare
  v text;
  r record;
begin
  for r in
    select * from (values
      ('public.fn_rq_avisar(public.requerimientos,text,text,text)', '29b9f19b5b329000371c87a4844faab2', '0d519363d2b60da1d8bdad16eea28819'),
      ('public.emitir_requerimiento(uuid,text,uuid,text,text,date,jsonb)', '1bc381d7302a250239334f7669d3847e', 'cfa65d372dddd2ad16ea05a4088dcd5f'),
      ('public.anular_requerimiento(uuid,text)', '5b18bc6a774e85ce954773081b4f2259', 'c140223d6ef111f4c465c1dc9792c159'),
      ('public.corregir_requerimiento(uuid,uuid,text,text,text,jsonb)', 'bddf2492d43fe67ee89f3d748e1da8f6', '5ebfcddb44fcc63f540c6a2cf7aaad7a'),
      ('public.avance_de_requerimientos(uuid[])', '03e1446b2fb178c6bd4516a571d20ce1', '32b7dda83f10d03b924edbfe21ba1ae3'),
      ('public.recorrido_de_requerimientos(uuid[])', '48f71e4188ae7798592004ab58e2dadf', '4f2e00d6d39c90a3a2b60450fac4e858')
    ) as x(firma, antes, despues)
  loop
    select md5(replace(prosrc, E'\r', '')) into v from pg_proc where oid = r.firma::regprocedure;
    if v not in (r.antes, r.despues) then
      raise exception '% cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', r.firma, v;
    end if;
  end loop;
end $$;

-- ── El permiso de validar, para el puesto Requerimientos ─────────────────────
insert into public.permisos (codigo, modulo, descripcion)
values ('requerimientos.validar', 'Requerimientos',
        'Validar el pedido de material de un área antes de que pase a Almacén y a Logística, corregirlo o rechazarlo con su motivo')
on conflict (codigo) do update set descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'requerimientos.validar' from public.roles r where r.codigo = 'REQUERIMIENTOS'
on conflict do nothing;

do $$
begin
  if not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                  where r.codigo = 'REQUERIMIENTOS' and rp.permiso_codigo = 'requerimientos.validar') then
    raise exception 'El puesto Requerimientos quedó sin requerimientos.validar: nadie validaría los pedidos.';
  end if;
end $$;

-- ── El estado PEDIDO y quién lo validó ───────────────────────────────────────
alter table public.requerimientos
  add column if not exists validado_en timestamptz,
  add column if not exists validado_por uuid references public.usuarios(id) on delete restrict,
  add column if not exists nota_validacion text;

comment on column public.requerimientos.validado_en is
  'Cuándo Requerimientos validó el pedido del área y lo pasó a Almacén. Vacío en el RQ que registró Requerimientos (20261201100000).';
comment on column public.requerimientos.validado_por is 'Quién de Requerimientos validó el pedido.';
comment on column public.requerimientos.nota_validacion is 'Lo que Requerimientos anotó al validarlo, para Almacén y quien lo pidió.';

alter table public.requerimientos drop constraint if exists ck_rq_estado;
alter table public.requerimientos add constraint ck_rq_estado check (
  estado in ('PEDIDO', 'POR_ATENDER', 'SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO')
  and (estado <> 'ANULADO' or (anulado_por is not null and anulado_en is not null
       and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
  and (estado <> 'LISTO_EN_ALMACEN' or listo_en_almacen_en is not null)
  and (estado <> 'ENTREGADO' or (listo_en_almacen_en is not null and entregado_en is not null and entregado_por is not null))
);

alter table public.requerimientos drop constraint if exists ck_rq_validacion;
alter table public.requerimientos add constraint ck_rq_validacion check (
  (validado_en is null) = (validado_por is null)
  and (estado <> 'PEDIDO' or validado_en is null)
  and char_length(coalesce(nota_validacion, '')) <= 500
);

-- ── Quién registra un pedido y qué puede pasarle ─────────────────────────────
create or replace function public.fn_rq_pedido_pasa_por_requerimientos()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    -- El RQ de operación que registra quien no valida (la supervisión del área,
    -- Mantenimiento, el colaborador de Diseño) es un pedido para Requerimientos.
    if new.tipo = 'OPERACION' and public.usuario_actual() is not null
       and not public.es_admin() and not public.tiene_permiso('requerimientos.validar') then
      new.estado := 'PEDIDO';
    end if;
    if new.estado = 'PEDIDO' and new.tipo is distinct from 'OPERACION' then
      raise exception 'Solo el requerimiento de operación pasa por Requerimientos como pedido.' using errcode = 'check_violation';
    end if;
    new.validado_en := null;
    new.validado_por := null;
    new.nota_validacion := null;
    return new;
  end if;

  if row(new.validado_en, new.validado_por, new.nota_validacion)
     is distinct from row(old.validado_en, old.validado_por, old.nota_validacion)
     and not (old.estado = 'PEDIDO' and new.estado = 'POR_ATENDER') then
    raise exception 'El pedido % ya se validó: quién lo validó y cuándo queda como evidencia.', old.numero
      using errcode = 'check_violation';
  end if;
  if old.estado = 'PEDIDO' and new.estado not in ('PEDIDO', 'POR_ATENDER', 'ANULADO') then
    raise exception 'El requerimiento % todavía es un pedido: primero lo valida Requerimientos.', old.numero
      using errcode = 'check_violation';
  end if;
  if old.estado = 'PEDIDO' and new.estado = 'POR_ATENDER' and (new.validado_en is null or new.validado_por is null) then
    raise exception 'El pedido % pasa a Almacén cuando Requerimientos lo valida.', old.numero using errcode = 'check_violation';
  end if;
  if old.estado <> 'PEDIDO' and new.estado = 'PEDIDO' then
    raise exception 'El requerimiento % ya pasó la validación de Requerimientos: no vuelve a ser un pedido.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end $function$;

revoke all on function public.fn_rq_pedido_pasa_por_requerimientos() from public, anon, authenticated;

create or replace trigger trg_rq_pedido_pasa_por_requerimientos
  before insert or update on public.requerimientos
  for each row execute function public.fn_rq_pedido_pasa_por_requerimientos();

-- Nada sale del kardex por un pedido que Requerimientos todavía no valida.
create or replace function public.fn_salida_espera_la_validacion()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_numero text;
begin
  if new.requerimiento_linea_id is null
     or (tg_op = 'UPDATE' and new.requerimiento_linea_id is not distinct from old.requerimiento_linea_id) then
    return new;
  end if;
  select r.numero into v_numero
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
   where l.id = new.requerimiento_linea_id and r.estado = 'PEDIDO';
  if found then
    raise exception 'El requerimiento % todavía es un pedido que Requerimientos no valida: no sale nada del kardex por él.', v_numero
      using errcode = 'check_violation';
  end if;
  return new;
end $function$;

revoke all on function public.fn_salida_espera_la_validacion() from public, anon, authenticated;

create or replace trigger trg_salida_espera_la_validacion
  before insert or update on public.movimientos_materiales
  for each row execute function public.fn_salida_espera_la_validacion();

-- ── Los avisos: Requerimientos recibe el pedido ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_rq_avisar(p_rq requerimientos, p_titulo text, p_cuerpo text, p_a text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- El pedido que todavía no valida Requerimientos no le llega a Almacén ni a
  -- quien compra: lo que les tocaría saber (que se corrigió, que se anuló) le
  -- llega a Requerimientos, que es quien lo tiene (20261201100000).
  if p_rq.estado = 'PEDIDO' and p_a in ('ALMACEN', 'LOGISTICA') then
    p_a := 'REQUERIMIENTOS';
  end if;
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id, p_titulo, p_cuerpo,
         case when p_a in ('LOGISTICA', 'ALMACEN') then '/requerimientos/atencion'
              -- Al pedido mismo, no a «Por validar»: el que quien pidió anuló ya no está en esa lista.
              when p_a = 'REQUERIMIENTOS' then '/requerimientos?rq=' || p_rq.id
              else '/requerimientos' end,
         'requerimientos', p_rq.id
    from public.usuarios u
    left join public.areas a on a.id = u.area_id
   where u.activo
     and u.id is distinct from public.usuario_actual()
     and not exists (select 1 from public.notificaciones n
                      where n.usuario_id = u.id and n.origen_id = p_rq.id and n.titulo = p_titulo and n.creado_en = now())
     and case p_a
           when 'LOGISTICA' then
             case when p_rq.tipo = 'ADMINISTRACION'
                  then exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.administracion')
                  else a.codigo = 'LOG' and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.crear')
             end
           when 'ALMACEN'   then exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'almacen.recibir')
           when 'AREA'      then u.area_id = p_rq.area_id and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'produccion.actividades')
           when 'EMISOR'    then u.id = p_rq.creado_por
           when 'REQUERIMIENTOS' then exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.validar')
           else false
         end;
end;
$function$;

-- ── Registrar: el pedido le llega a Requerimientos ──────────────────────────
CREATE OR REPLACE FUNCTION public.emitir_requerimiento(p_id uuid, p_tipo text, p_area_id uuid, p_codigo_interno text, p_justificacion text, p_fecha_requerida date, p_lineas jsonb)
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
  perform public.fn_rq_avisar(v_actual, 'Requerimiento por revisar: ' || v_numero,
    v_area.nombre || ' · ' || btrim(p_codigo_interno) || ' · ' || v_item || case when v_item = 1 then ' insumo' else ' insumos' end
      || case when v_nuevos = 0 then '' when v_nuevos = 1 then ', uno es un material nuevo' else ', ' || v_nuevos || ' son materiales nuevos' end
      || '. Revisa cuánto hay de cada uno.', 'ALMACEN');
  return p_id;
end;
$function$;

-- ── Anular: Requerimientos rechaza el pedido con su motivo ──────────────────
CREATE OR REPLACE FUNCTION public.anular_requerimiento(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rq public.requerimientos%rowtype;
begin
  if not (public.es_admin() or public.tiene_permiso('requerimientos.emitir') or public.tiene_permiso('requerimientos.administracion') or public.tiene_permiso('requerimientos.area')) then
    raise exception 'No tienes permiso: los requerimientos los anula quien los registra.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  perform public.rq_exigir_del_area(v_rq.tipo, 'ANULAR', v_rq.area_id, v_rq.creado_por);
  -- El mismo envío repetido (la respuesta se perdió) devuelve lo de antes; el
  -- que anuló otra persona, u otro motivo, no: el motivo escrito no quedaría.
  if v_rq.estado = 'ANULADO' then
    if v_rq.anulado_por = public.usuario_actual() and v_rq.motivo_anulacion = btrim(p_motivo) then
      return p_id;
    end if;
    raise exception 'El requerimiento % ya estaba anulado, con el motivo de quien lo anuló: recarga la pantalla.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if v_rq.estado not in ('PEDIDO', 'POR_ATENDER', 'SIN_STOCK') then
    raise exception 'El requerimiento % ya está %: ya no se anula.', v_rq.numero, lower(replace(v_rq.estado, '_', ' '))
      using errcode = 'check_violation';
  end if;
  -- Lo que salió y volvió entero no cuenta: es lo entregado de la vista.
  if exists (select 1 from public.v_rq_lineas_para_salida v where v.requerimiento_id = p_id and v.entregado > 0) then
    raise exception 'Del requerimiento % ya salió material del kardex: ya no se anula. Si lo demás ya no hace falta, pídele a Almacén que lo deje listo y lo entregue con faltante.',
      v_rq.numero using errcode = 'check_violation';
  end if;
  update public.requerimientos
     set estado = 'ANULADO', anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  -- El pedido que Requerimientos no valida se rechaza: queda anulado con su
  -- motivo, y a quien lo pidió le llega por qué. Si lo anula quien lo pidió, a
  -- Requerimientos (`fn_rq_avisar` lo manda allí mientras es un pedido).
  if v_rq.estado = 'PEDIDO' then
    if v_rq.creado_por is distinct from public.usuario_actual() then
      perform public.fn_rq_avisar(v_rq, 'Pedido rechazado: ' || v_rq.numero, btrim(p_motivo), 'EMISOR');
    else
      perform public.fn_rq_avisar(v_rq, 'Pedido anulado: ' || v_rq.numero, btrim(p_motivo), 'REQUERIMIENTOS');
    end if;
    return p_id;
  end if;
  perform public.fn_rq_avisar(v_rq, 'Requerimiento anulado: ' || v_rq.numero, btrim(p_motivo), 'LOGISTICA');
  perform public.fn_rq_avisar(v_rq, 'Requerimiento anulado: ' || v_rq.numero, btrim(p_motivo), 'ALMACEN');
  return p_id;
end;
$function$;

-- ── Corregir: también el pedido, y quien lo pidió se entera ─────────────────
CREATE OR REPLACE FUNCTION public.corregir_requerimiento(p_correccion uuid, p_id uuid, p_motivo text, p_justificante text, p_nombre text, p_cambios jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq       public.requerimientos%rowtype;
  v_hoy      date := (now() at time zone 'America/Lima')::date;
  v_antes    jsonb;
  v_despues  jsonb;
  v_x        jsonb;
  v_linea    public.requerimiento_lineas%rowtype;
  v_material public.materiales%rowtype;
  v_cant     numeric;
  v_mat      uuid;
  v_codigo   text;
  v_just     text;
  v_fecha    date;
  v_oc       text;
  v_cargado  text;
  v_validado boolean;
begin
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  perform public.rq_exigir_del_area(v_rq.tipo, 'CORREGIR', v_rq.area_id, v_rq.creado_por);
  if exists (select 1 from public.correcciones where id = p_correccion and documento_id = p_id) then
    -- El mismo envío repetido (la respuesta se perdió) se reconoce por todo lo
    -- que dice: el justificante, quién corrige, el motivo y los cambios. Otro
    -- envío con el mismo id (otro archivo, otro motivo, otros datos) no.
    if exists (select 1 from public.correcciones
                where id = p_correccion and documento_id = p_id
                  and justificante_ruta = p_justificante and corregido_por = public.usuario_actual()
                  and huella_del_envio = public.huella_del_envio_de_correccion(p_motivo, p_cambios)) then
      return p_id;
    end if;
    raise exception 'Esta corrección ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  perform set_config('metalwork.envio_correccion', public.huella_del_envio_de_correccion(p_motivo, p_cambios), true);
  if v_rq.estado in ('ENTREGADO', 'ANULADO') then
    raise exception 'El requerimiento % ya está %: queda como evidencia.', v_rq.numero,
      case v_rq.estado when 'ENTREGADO' then 'entregado' else 'anulado' end using errcode = 'check_violation';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then
    raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;

  v_antes := jsonb_build_object('codigo_interno', v_rq.codigo_interno, 'justificacion', v_rq.justificacion,
                                'fecha_requerida', v_rq.fecha_requerida, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('item', l.item, 'descripcion', l.descripcion, 'cantidad', l.cantidad,
                                                  'material_id', l.material_id) order by l.item), '[]'::jsonb)
       from public.requerimiento_lineas l where l.requerimiento_id = p_id));

  v_codigo := coalesce(btrim(p_cambios->>'codigo_interno'), v_rq.codigo_interno);
  v_just := coalesce(btrim(p_cambios->>'justificacion'), v_rq.justificacion);
  begin
    v_fecha := case when p_cambios ? 'fecha_requerida' then nullif(p_cambios->>'fecha_requerida', '')::date else v_rq.fecha_requerida end;
  exception when others then
    raise exception 'Revisa la fecha en que se necesita.' using errcode = 'check_violation';
  end;
  if char_length(v_codigo) not between 2 and 60 then
    raise exception 'Escribe el código interno de la unidad (de 2 a 60 caracteres). Si no es para una unidad, escribe PLANTA u OFICINA.'
      using errcode = 'check_violation';
  end if;
  -- Lo que salió del kardex con el RQ y no volvió quedó cargado al código de su
  -- salida: pasar el RQ a otro código dejaba el costo de lo que salió en uno y
  -- lo que falta en otro. Juntar espacios o pasar a mayúsculas sí se puede: es
  -- el mismo código. Lo que volvió entero ya no está cargado a nadie (como al
  -- anular), y un RQ de PLANTA cuya salida fue a una unidad sí puede pasar al
  -- código de esa unidad: es donde quedó el costo.
  -- El pedido que Requerimientos ya validó, corregido por quien no valida.
  v_validado := v_rq.validado_en is not null and not (public.es_admin() or public.tiene_permiso('requerimientos.validar'));
  -- Lo que Requerimientos validó no pasa a otra unidad sin que lo vea.
  if v_validado and public.normalizar_codigo_interno(v_codigo) is distinct from public.normalizar_codigo_interno(v_rq.codigo_interno) then
    raise exception 'Requerimientos ya validó el pedido % para %: el código interno ya no cambia. Si es para otra unidad, anúlalo y registra otro.',
      v_rq.numero, v_rq.codigo_interno using errcode = 'check_violation';
  end if;
  if public.normalizar_codigo_interno(v_codigo) is distinct from public.normalizar_codigo_interno(v_rq.codigo_interno) then
    select min(m.codigo_interno) into v_cargado
      from public.movimientos_materiales m
      join public.requerimiento_lineas l on l.id = m.requerimiento_linea_id
     where l.requerimiento_id = p_id and m.tipo = 'SALIDA' and m.codigo_interno is not null
       and public.normalizar_codigo_interno(m.codigo_interno) is distinct from public.normalizar_codigo_interno(v_codigo)
       and m.cantidad > coalesce((select sum(d.cantidad) from public.movimientos_materiales d
                                   where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0);
    if v_cargado is not null then
      raise exception 'Del requerimiento % ya salió material del kardex para %: el código interno ya no cambia. Si lo que falta es para otra unidad, registra otro requerimiento.',
        v_rq.numero, v_cargado using errcode = 'check_violation';
    end if;
  end if;
  if char_length(v_just) not between 10 and 1000 then
    raise exception 'La justificación va de 10 a 1000 caracteres.' using errcode = 'check_violation';
  end if;
  if v_fecha is distinct from v_rq.fecha_requerida and v_fecha < v_hoy then
    raise exception 'La fecha en que se necesita no puede ser anterior a hoy.' using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimientos set codigo_interno = v_codigo, justificacion = v_just, fecha_requerida = v_fecha
   where id = p_id
     and row(codigo_interno, justificacion, fecha_requerida) is distinct from row(v_codigo, v_just, v_fecha);

  for v_x in select value from jsonb_array_elements(coalesce(p_cambios->'lineas', '[]'::jsonb)) loop
    begin
      select * into v_linea from public.requerimiento_lineas
       where requerimiento_id = p_id and item = (v_x->>'item')::int for update;
      v_cant := nullif(v_x->>'cantidad', '')::numeric;
      v_mat := nullif(v_x->>'material_id', '')::uuid;
    exception when others then
      raise exception 'Revisa los insumos que corriges.' using errcode = 'check_violation';
    end;
    if v_linea.id is null then
      raise exception 'Ese insumo no es de este requerimiento. Recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if v_linea.orden_compra_id is not null then
      select public.nombre_de_oc(c.numero, c.referencia) into v_oc from public.ordenes_compra_materiales c
       where c.id = v_linea.orden_compra_id and c.aprobacion not in ('RECHAZADA', 'ANULADA');
      if v_oc is not null then
        raise exception 'El insumo % ya va en la %: corrige la orden de compra.', v_linea.item, v_oc using errcode = 'check_violation';
      end if;
    end if;
    if exists (select 1 from public.movimientos_materiales m where m.requerimiento_linea_id = v_linea.id) then
      raise exception 'Del insumo % ya salió material del almacén: lo que salió queda en el kardex.', v_linea.item
        using errcode = 'check_violation';
    end if;
    if v_cant is not null and (v_cant <= 0 or v_cant > 999999999 or v_cant <> round(v_cant, 3)) then
      raise exception 'La cantidad del insumo % debe ser mayor que cero, con hasta tres decimales.', v_linea.item
        using errcode = 'check_violation';
    end if;
    -- Lo que Requerimientos validó no crece ni cambia de material sin que lo
    -- vea: quien lo pidió solo puede bajar la cantidad. Para más, otro RQ, que
    -- nace como pedido (auditoría del 2026-12-01: se saltaba la validación).
    if v_validado and v_cant is not null and v_cant > v_linea.cantidad then
      raise exception 'Requerimientos ya validó el pedido % con lo pedido del insumo %: la cantidad solo puede bajar. Para pedir más, registra otro requerimiento.',
        v_rq.numero, v_linea.item using errcode = 'check_violation';
    end if;
    if v_validado and v_mat is not null and v_mat is distinct from v_linea.material_id then
      raise exception 'Requerimientos ya validó el pedido %: el material del insumo % ya no cambia. Corrige la cantidad, o anúlalo y registra otro.',
        v_rq.numero, v_linea.item using errcode = 'check_violation';
    end if;
    -- Un RQ listo en almacén tiene separado todo lo pedido: lo de más no lo
    -- separó nadie. Se pide en otro RQ, y lo listo se entrega sin esperar.
    if v_cant is not null and v_cant > v_linea.cantidad and v_rq.estado = 'LISTO_EN_ALMACEN' then
      raise exception 'El requerimiento % ya está listo en almacén con lo pedido del insumo %: la cantidad solo puede bajar. Para pedir más, registra otro requerimiento.',
        v_rq.numero, v_linea.item using errcode = 'check_violation';
    end if;
    if v_mat is not null and v_mat is distinct from v_linea.material_id then
      if v_rq.estado not in ('PEDIDO', 'POR_ATENDER') then
        raise exception 'Almacén ya revisó el stock del requerimiento %: el material del insumo % ya no cambia. Corrige la cantidad, o anúlalo y registra otro.',
          v_rq.numero, v_linea.item using errcode = 'check_violation';
      end if;
      select * into v_material from public.materiales where id = v_mat and activo;
      if not found then
        raise exception 'El material del insumo % ya no está en el catálogo de Almacén. Elige otro.', v_linea.item using errcode = 'check_violation';
      end if;
      update public.requerimiento_lineas
         set material_id = v_material.id, descripcion = left(btrim(v_material.descripcion), 300),
             categoria_id = v_material.categoria_id,
             unidad_medida_id = case when v_material.unidad_pendiente then unidad_medida_id else v_material.unidad_medida_id end
       where id = v_linea.id;
    end if;
    if v_cant is not null and v_cant <> v_linea.cantidad then
      -- Lo que Almacén anotó que tenía no puede pasar de lo pedido.
      update public.requerimiento_lineas
         set cantidad = v_cant,
             cantidad_en_stock = case when cantidad_en_stock is null then null else least(cantidad_en_stock, v_cant) end
       where id = v_linea.id;
    end if;
    v_linea := null;
    v_oc := null;
  end loop;
  perform set_config('metalwork.corrigiendo', '', true);

  if exists (select 1 from public.requerimiento_lineas l where l.requerimiento_id = p_id and l.material_id is not null
              group by l.material_id having count(*) filter (where l.recompra_de is null) > 1) then
    raise exception 'Un material quedaría dos veces en el requerimiento %: suma las cantidades en un solo insumo.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  select * into v_rq from public.requerimientos where id = p_id;
  v_despues := jsonb_build_object('codigo_interno', v_rq.codigo_interno, 'justificacion', v_rq.justificacion,
                                  'fecha_requerida', v_rq.fecha_requerida, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('item', l.item, 'descripcion', l.descripcion, 'cantidad', l.cantidad,
                                                  'material_id', l.material_id) order by l.item), '[]'::jsonb)
       from public.requerimiento_lineas l where l.requerimiento_id = p_id));
  perform public.registrar_correccion(p_correccion, 'REQUERIMIENTO', p_id, v_rq.numero, p_motivo, p_justificante, p_nombre,
                                      v_antes, v_despues);
  -- A Almacén y a quien compra les llega que cambió, con el motivo. Mientras
  -- es un pedido, a Requerimientos (`fn_rq_avisar`); y si lo corrigió
  -- Requerimientos, a quien lo pidió, que tiene que saber qué le cambiaron.
  perform public.fn_rq_avisar(v_rq, 'Requerimiento corregido: ' || v_rq.numero, left(btrim(p_motivo), 200),
                              case when v_rq.estado in ('POR_ATENDER', 'LISTO_EN_ALMACEN') then 'ALMACEN' else 'LOGISTICA' end);
  -- También después de validado: lo que Requerimientos cambió de lo que pidió, quien lo pidió tiene que saberlo.
  if (v_rq.estado = 'PEDIDO' or v_rq.validado_en is not null) and v_rq.creado_por is distinct from public.usuario_actual() then
    perform public.fn_rq_avisar(v_rq, 'Requerimientos corrigió tu pedido: ' || v_rq.numero, left(btrim(p_motivo), 200), 'EMISOR');
  end if;
  return p_id;
end $function$;

-- ── El avance: el pedido va antes de la revisión del stock ──────────────────
CREATE OR REPLACE FUNCTION public.avance_de_requerimientos(p_ids uuid[])
 RETURNS TABLE(requerimiento_id uuid, porcentaje integer, etapa text, lineas jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not public.puede_ver_requerimientos() then
    raise exception 'No tienes permiso para ver los requerimientos.' using errcode = 'insufficient_privilege';
  end if;
  -- Quien lee solo los RQ de su área recibe solo los de su área (20261126996500).
  p_ids := public.rq_que_leo(p_ids);
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide el avance de hasta 500 requerimientos a la vez.' using errcode = 'check_violation';
  end if;

  return query
  with etapas (codigo, pct, orden) as (
    values ('PEDIDO', 5, 0), ('POR_REVISAR', 10, 1), ('POR_COMPRAR', 20, 2), ('OC_POR_APROBAR', 30, 3),
           ('PENDIENTE_RECOJO', 45, 4), ('EN_RECOJO', 60, 5), ('RECOGIDO', 70, 6),
           ('OBSERVADO', 80, 7), ('POR_VALIDAR', 80, 8), ('POR_REPONER', 80, 8), ('EN_KARDEX', 85, 9), ('EN_STOCK', 85, 9),
           ('LISTO_EN_ALMACEN', 90, 10), ('ENTREGADO', 100, 11)
  ),
  validacion as (
    select i.orden_compra_id as compra,
           case when bool_or(i.estado = 'PENDIENTE') then 'PENDIENTE'
                when bool_or(i.estado = 'OBSERVADO') then 'OBSERVADO'
                else 'VALIDADO' end as estado
      from public.ingresos_pendientes_almacen i
     where i.orden_compra_id in (select rl.orden_compra_id from public.requerimiento_lineas rl
                                  where rl.requerimiento_id = any(p_ids) and rl.orden_compra_id is not null)
     group by i.orden_compra_id
  ),
  llegado as (
    select e.requerimiento_id, e.item, e.llegado from public.entregado_de_requerimientos(p_ids) e
  ),
  por_linea as (
    select r.id as rq, l.item as item,
           case when c.id is not null then public.nombre_de_oc(c.numero, c.referencia) end as compra,
           coalesce(c.aprobacion in ('RECHAZADA', 'ANULADA'), false) as rechazada,
           coalesce(c.aprobacion = 'ANULADA', false) as anulada,
           l.cantidad_en_stock as en_stock,
           case when l.cantidad_en_stock is not null then greatest(l.cantidad - l.cantidad_en_stock, 0) end as por_comprar,
           case
             when r.estado = 'ENTREGADO' then 'ENTREGADO'
             when r.estado = 'LISTO_EN_ALMACEN' then 'LISTO_EN_ALMACEN'
             when r.estado = 'PEDIDO' then 'PEDIDO'
             when r.estado = 'POR_ATENDER' then 'POR_REVISAR'
             when l.cantidad_en_stock is not null and l.cantidad_en_stock >= l.cantidad then 'EN_STOCK'
             when c.id is null or c.aprobacion in ('RECHAZADA', 'ANULADA') then 'POR_COMPRAR'
             when c.aprobacion = 'POR_APROBAR' then 'OC_POR_APROBAR'
             -- Almacén devolvió parte y el proveedor la repone: al insumo todavía le falta (migración 20261022185000).
             when (c.recojo = 'DEJADO' or (c.recojo is null and c.entregado_almacen_en is not null)) and v.estado = 'VALIDADO'
                  and l.orden_compra_detalle_id is not null
                  and (select k.por_reponer from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k) > 0
                  and coalesce(ll.llegado, 0) < coalesce(greatest(l.cantidad - l.cantidad_en_stock, 0), l.cantidad) then 'POR_REPONER'
             when c.recojo = 'DEJADO' or (c.recojo is null and c.entregado_almacen_en is not null) then
               case v.estado when 'VALIDADO' then 'EN_KARDEX' when 'OBSERVADO' then 'OBSERVADO' else 'POR_VALIDAR' end
             when c.recojo = 'RECOGIDO' then 'RECOGIDO'
             when c.recojo = 'EN_RECOJO' then 'EN_RECOJO'
             else 'PENDIENTE_RECOJO'
           end as paso,
           case
             when r.estado in ('ENTREGADO', 'LISTO_EN_ALMACEN', 'POR_ATENDER', 'PEDIDO') or c.aprobacion in ('RECHAZADA', 'ANULADA') then null
             when l.cantidad_en_stock is not null and l.cantidad_en_stock >= l.cantidad then l.stock_revisado_en
             when c.recojo = 'DEJADO' then c.dejado_en
             when c.recojo = 'RECOGIDO' then c.recogido_en
             when c.recojo = 'EN_RECOJO' then c.en_recojo_en
             when c.recojo = 'POR_RECOGER' then c.recojo_pedido_en
           end as desde
      from public.requerimientos r
      join public.requerimiento_lineas l on l.requerimiento_id = r.id
      left join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
      left join validacion v on v.compra = c.id
      left join llegado ll on ll.requerimiento_id = r.id and ll.item = l.item
     where r.id = any(p_ids) and r.estado <> 'ANULADO'
  )
  select p.rq,
         round(avg(e.pct))::integer,
         (array_agg(p.paso order by e.orden, p.item))[1],
         jsonb_agg(jsonb_build_object('item', p.item, 'orden_compra', p.compra, 'rechazada', p.rechazada, 'anulada', p.anulada,
                                      'etapa', p.paso, 'porcentaje', e.pct, 'desde', p.desde,
                                      'en_stock', p.en_stock, 'por_comprar', p.por_comprar) order by p.item)
    from por_linea p
    join etapas e on e.codigo = p.paso
   group by p.rq;
end;
$function$;

-- ── El recorrido: lo tiene Requerimientos, y quién lo validó ────────────────
CREATE OR REPLACE FUNCTION public.recorrido_de_requerimientos(p_ids uuid[])
 RETURNS TABLE(documento uuid, orden integer, paso text, situacion text, puesto text, en timestamp with time zone, dias integer, espera text, detalle text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not public.puede_ver_requerimientos() then
    raise exception 'No tienes permiso para ver los requerimientos.' using errcode = 'insufficient_privilege';
  end if;
  -- Quien lee solo los RQ de su área recibe solo los de su área (20261126996500).
  p_ids := public.rq_que_leo(p_ids);
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide el recorrido de hasta 500 requerimientos a la vez.' using errcode = 'check_violation';
  end if;

  return query
  with rq as (
    select r.id, r.tipo, r.estado, r.creado_por, r.creado_en, r.codigo_desde,
           r.revision_stock_por, r.revision_stock_en, r.en_atencion_por, r.en_atencion_en,
           r.listo_en_almacen_por, r.listo_en_almacen_en, r.entregado_por, r.entregado_en,
           r.faltante_al_entregar, r.anulado_por, r.anulado_en, r.validado_por, r.validado_en,
           r.estado not in ('ENTREGADO', 'ANULADO') as abierto,
           a.nombre as area
      from public.requerimientos r
      left join public.areas a on a.id = r.area_id
     where r.id = any(p_ids)
  ),
  -- Cada vez que quien pidió sustentó lo que se pasa del metrado, y cada visto de Diseño.
  sustentos as (
    select l.requerimiento_id as rq, l.item, s.sustentado_por, s.sustentado_en, s.decidido_por, s.decidido_en, s.decision
      from public.requerimiento_sustentos s
      join public.requerimiento_lineas l on l.id = s.requerimiento_linea_id
     where l.requerimiento_id = any(p_ids)
  ),
  -- Lo que hoy frena el RQ por el metrado: falta el sustento, o lo tiene Diseño.
  -- Y desde cuándo, insumo por insumo: lo que le pasa a uno no les cambia los
  -- días a los demás (20261126160000). El que falta sustentar espera desde lo
  -- último que se lo pidió a él: el registro, el código del RQ, su cantidad
  -- corregida o el último visto de Diseño sobre él. Si su último sustento quedó
  -- sin visto porque la cantidad bajó y se sigue pasando, desde ese sustento: la
  -- hora de la baja no se guarda, así que es lo más cerca que se sabe. El que
  -- tiene Diseño, desde que se sustentó. El RQ, desde el que más espera.
  freno as (
    select m.requerimiento_id as rq,
           bool_or(m.estado in ('SIN_SUSTENTO', 'RECHAZADO')) as falta_sustento,
           bool_or(m.estado = 'POR_AUTORIZAR') as espera_diseno,
           min(greatest(r.creado_en, r.codigo_desde, l.cantidad_desde, s.sustentado_en, s.decidido_en))
             filter (where m.estado in ('SIN_SUSTENTO', 'RECHAZADO')) as sustento_desde,
           min(s.sustentado_en) filter (where m.estado = 'POR_AUTORIZAR') as diseno_desde
      from public.metrado_por_linea(p_ids) m
      join public.requerimiento_lineas l on l.id = m.linea_id
      join public.requerimientos r on r.id = m.requerimiento_id
      left join public.requerimiento_sustentos s on s.id = m.sustento_id
     group by m.requerimiento_id
  ),
  -- Lo que a cada insumo le falta llegar al almacén, con la misma cuenta que
  -- hace la tarjeta del RQ (`partesDelInsumo`): lo pedido menos lo que ya está
  -- en almacén o ya se entregó. Si a ninguno le falta, el RQ ya no lo tiene quien
  -- compra aunque su orden de compra siga abierta: lo tiene Almacén.
  insumos as (
    select a.requerimiento_id as rq, l.item, l.orden_compra_id,
           x ->> 'etapa' as etapa,
           (x ->> 'porcentaje')::integer as porcentaje,
           nullif(x ->> 'desde', '')::timestamptz as desde,
           greatest(
             greatest(l.cantidad, 0)
             - greatest(
                 case
                   when e.llegado is not null then
                     least(least(greatest(coalesce(l.cantidad_en_stock, 0), 0), greatest(l.cantidad, 0)) + greatest(e.llegado, 0), greatest(l.cantidad, 0))
                   when x ->> 'etapa' in ('EN_KARDEX', 'EN_STOCK', 'LISTO_EN_ALMACEN', 'ENTREGADO') then greatest(l.cantidad, 0)
                   else least(greatest(coalesce(l.cantidad_en_stock, 0), 0), greatest(l.cantidad, 0))
                 end,
                 least(greatest(coalesce(e.entregado, 0), 0), greatest(l.cantidad, 0))),
             0) as por_llegar
      from public.avance_de_requerimientos(p_ids) a
      cross join lateral jsonb_array_elements(a.lineas) x
      join public.requerimiento_lineas l on l.requerimiento_id = a.requerimiento_id and l.item = (x ->> 'item')::integer
      left join public.entregado_de_requerimientos(p_ids) e on e.requerimiento_id = a.requerimiento_id and e.item = l.item
  ),
  -- De los insumos que todavía no llegan, el más atrasado y su orden de compra, si ya va en una.
  atrasado as (
    -- La OC aprobada que Logística todavía no programó con el conductor es de
    -- Logística (`POR_PROGRAMAR`): el conductor no la ve en sus recojos hasta
    -- que está en su lista, con posición, en `programacion_recojo`. La que
    -- Logística sacó de la lista (`quitar_recojo_de_la_lista` deja la fila sin
    -- posición) vuelve a ser de Logística. Con varias OC en el mismo punto, la
    -- que falta programar va primero: mientras quede una, el RQ es de Logística
    -- aunque el conductor ya tenga otra. Igual lo observado antes que lo que
    -- Almacén tiene por validar.
    select distinct on (i.rq) i.rq,
           case when i.etapa = 'PENDIENTE_RECOJO' and pr.programado_en is null then 'POR_PROGRAMAR' else i.etapa end as etapa,
           case when c.id is not null then public.nombre_de_oc(c.numero, c.referencia) end as oc,
           case i.etapa
             when 'POR_COMPRAR' then case c.aprobacion when 'RECHAZADA' then c.rechazado_en when 'ANULADA' then c.anulada_en end
             when 'OC_POR_APROBAR' then coalesce(c.aprobacion_pedida_en, c.creado_en)
             when 'PENDIENTE_RECOJO' then coalesce(pr.programado_en, c.recojo_pedido_en, c.aprobado_en, c.creado_en)
             when 'EN_RECOJO' then c.en_recojo_en
             when 'RECOGIDO' then c.recogido_en
             when 'EN_STOCK' then null
             -- Lo observado lo tiene quien compra desde que Almacén lo observó, no desde que se dejó.
             when 'OBSERVADO' then coalesce(
               (select max(ip.validado_en) from public.ingresos_pendientes_almacen ip
                 where ip.orden_compra_id = c.id and ip.estado = 'OBSERVADO'),
               c.dejado_en, c.entregado_almacen_en)
             else coalesce(c.dejado_en, c.entregado_almacen_en)
           end as desde
      from insumos i
      left join public.ordenes_compra_materiales c on c.id = i.orden_compra_id
      left join lateral (select max(p.programado_en) as programado_en from public.programacion_recojo p
                          where p.orden_compra_id = c.id and p.posicion is not null) pr on true
     where i.por_llegar > 0
     order by i.rq, i.porcentaje,
              (i.etapa = 'PENDIENTE_RECOJO' and pr.programado_en is not null),
              -- Al mismo punto (80 %), lo observado antes que lo que Almacén tiene por validar, como la tarjeta.
              (i.etapa is distinct from 'OBSERVADO'),
              i.item
  ),
  -- El RQ en compra al que ya no le falta llegar nada, y desde cuándo: lo último que se supo de sus insumos.
  llego as (
    select i.rq, max(i.desde) as desde
      from insumos i
     group by i.rq
    having bool_and(i.por_llegar = 0)
  ),
  -- El único paso sin columna: el RQ listo en almacén que volvió a compra porque
  -- Almacén devolvió parte al proveedor (`reabrir_rq_por_lo_devuelto` borra la
  -- firma de «listo»). La bitácora guarda cuándo, desde qué cuenta, y la firma
  -- del «listo» que se borró.
  vueltas as (
    select b.registro_id as rq, b.usuario_id, b.creado_en,
           nullif(b.datos_antes ->> 'listo_en_almacen_por', '')::uuid as listo_por,
           nullif(b.datos_antes ->> 'listo_en_almacen_en', '')::timestamptz as listo_en
      from public.audit_log b
     where b.tabla = 'requerimientos' and b.registro_id = any(p_ids) and b.accion = 'UPDATE'
       and b.datos_antes ->> 'estado' = 'LISTO_EN_ALMACEN'
       and b.datos_despues ->> 'estado' = 'EN_ATENCION'
  ),
  -- Lo que a cada RQ listo le falta sacar del kardex, con la cuenta de la
  -- bandeja (`v_rq_lineas_para_salida`), y su última salida (20261126170000).
  salidas as (
    select v.requerimiento_id as rq,
           bool_or(v.pendiente > 0) as falta_sacar,
           (select max(m.registrado_en)
              from public.movimientos_materiales m
              join public.requerimiento_lineas l on l.id = m.requerimiento_linea_id
             where l.requerimiento_id = v.requerimiento_id and m.tipo = 'SALIDA') as ultima_salida
      from public.v_rq_lineas_para_salida v
     where v.requerimiento_id = any(p_ids) and v.estado = 'LISTO_EN_ALMACEN'
     group by v.requerimiento_id
  ),
  -- Quién lo tiene ahora, qué se espera de él y desde cuándo.
  ahora as (
    select q.id as rq,
           case
             when q.estado = 'PEDIDO' then 'VALIDACION'
             when coalesce(f.falta_sustento, false) then 'SUSTENTO'
             when coalesce(f.espera_diseno, false) then 'VISTO_DISENO'
             when q.estado = 'POR_ATENDER' then 'REVISION_STOCK'
             when q.estado = 'SIN_STOCK' and g.rq is null then 'COMPRA'
             when q.estado in ('SIN_STOCK', 'EN_ATENCION') then 'LISTO'
             else 'ENTREGA'
           end as paso,
           case
             when q.estado = 'PEDIDO' then 'Requerimientos'
             when coalesce(f.falta_sustento, false) then coalesce(public.puesto_de(q.creado_por), 'Quien lo pidió')
             when coalesce(f.espera_diseno, false) then 'Diseño'
             when q.estado = 'POR_ATENDER' then 'Almacén'
             -- Ya salió todo del kardex: falta que Almacén lo marque entregado.
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then 'Almacén'
             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
             when g.rq is not null then 'Almacén'
             -- La compra entró y no alcanzó: el resto no va en ninguna orden y lo pide de nuevo quien hizo el RQ.
             when t.etapa in ('EN_KARDEX', 'EN_STOCK') then coalesce(public.puesto_de(q.creado_por), 'Quien lo pidió')
             when t.etapa = 'OC_POR_APROBAR' then 'Gerencia'
             -- Programar el recojo es solo de Logística (compras.programar_recojo), también el de un RQA.
             when t.etapa = 'POR_PROGRAMAR' then 'Logística'
             when t.etapa in ('PENDIENTE_RECOJO', 'EN_RECOJO', 'RECOGIDO') then 'Conductor de Logística'
             when t.etapa = 'POR_VALIDAR' then 'Almacén'
             -- Lo observado (no llegó completo) lo trae quien compra, como dice la tarjeta.
             when q.tipo = 'ADMINISTRACION' then 'Administración'
             else 'Logística'
           end as puesto,
           case
             when q.estado = 'PEDIDO' then 'VALIDACION'
             when coalesce(f.falta_sustento, false) then 'SUSTENTO'
             when coalesce(f.espera_diseno, false) then 'VISTO_DISENO'
             when q.estado = 'POR_ATENDER' then 'REVISION_STOCK'
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then 'POR_ENTREGAR'
             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
             when g.rq is not null then 'YA_LLEGO_TODO'
             when t.etapa in ('EN_KARDEX', 'EN_STOCK') then 'COMPRA_CORTA'
             else coalesce(t.etapa, 'POR_COMPRAR')
           end as espera,
           case
             -- El pedido, desde que se registró: Requerimientos lo tiene desde entonces.
             when q.estado = 'PEDIDO' then q.creado_en
             -- Desde el insumo que más espera, contado en `freno`.
             when coalesce(f.falta_sustento, false) then coalesce(f.sustento_desde, q.creado_en)
             when coalesce(f.espera_diseno, false) then coalesce(f.diseno_desde, q.creado_en)
             -- Almacén lo tiene desde el registro o desde el último visto de Diseño. Si
             -- lo soltó otra cosa (una cantidad corregida, el metrado ampliado), cuenta
             -- desde antes: el metrado no guarda la hora de su cambio.
             when q.estado = 'POR_ATENDER' then
               greatest(q.creado_en, q.validado_en, (select max(s.decidido_en) from sustentos s where s.rq = q.id))
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then
               greatest(q.listo_en_almacen_en, x.ultima_salida)
             when q.estado = 'LISTO_EN_ALMACEN' then q.listo_en_almacen_en
             else coalesce(t.desde, g.desde,
                           (select max(v.creado_en) from vueltas v where v.rq = q.id),
                           case when q.estado = 'EN_ATENCION' then q.en_atencion_en end,
                           q.revision_stock_en, q.creado_en)
           end as desde,
           case when q.estado in ('SIN_STOCK', 'EN_ATENCION') and not coalesce(f.falta_sustento, false)
                     and not coalesce(f.espera_diseno, false) then t.oc end as detalle
      from rq q
      left join freno f on f.rq = q.id
      left join atrasado t on t.rq = q.id
      left join llego g on g.rq = q.id and q.estado in ('SIN_STOCK', 'EN_ATENCION')
      left join salidas x on x.rq = q.id
     where q.abierto
  ),
  pasos as (
    -- 10 · Registro
    select q.id as rq, 10 as canon, 'REGISTRO' as paso, 'HECHO' as situacion, q.creado_por as quien, null::text as puesto_fijo,
           q.creado_en as en, null::text as espera, q.area as detalle
      from rq q
    union all
    -- 20 · Cada sustento de lo que se pasa del metrado, con los insumos que
    -- sustentó en ese momento (detalle: «1,2»). Lo de un mismo minuto es un envío.
    select s.rq, 20, 'SUSTENTO', 'HECHO', s.sustentado_por, null, min(s.sustentado_en), null,
           string_agg(distinct s.item::text, ',')
      from sustentos s
     group by s.rq, s.sustentado_por, date_trunc('minute', s.sustentado_en)
    union all
    -- 30 · Cada visto de Diseño, autorizado o no, con sus insumos (detalle:
    -- «AUTORIZADO:1,2»): dos vistos del mismo minuto sobre insumos distintos no
    -- se leen como si el RQ se hubiera autorizado y rechazado a la vez.
    select s.rq, 30, 'VISTO_DISENO', 'HECHO', s.decidido_por, null, min(s.decidido_en), null,
           s.decision || ':' || string_agg(distinct s.item::text, ',')
      from sustentos s
     where s.decidido_en is not null
     group by s.rq, s.decidido_por, s.decision, date_trunc('minute', s.decidido_en)
    union all
    -- 15 · Requerimientos validó el pedido del área (20261201100000)
    select q.id, 15, 'VALIDACION', 'HECHO', q.validado_por, null, q.validado_en, null, null
      from rq q where q.validado_en is not null
    union all
    -- 40 · Almacén revisó el stock
    select q.id, 40, 'REVISION_STOCK', 'HECHO', q.revision_stock_por, null, q.revision_stock_en, null, null
      from rq q where q.revision_stock_en is not null
    union all
    -- 50 · Quien compra lo tomó
    select q.id, 50, 'COMPRA', 'HECHO', q.en_atencion_por, null, q.en_atencion_en, null, null
      from rq q where q.en_atencion_en is not null
    union all
    -- 55 · Volvió a compra (de la bitácora)
    select v.rq, 55, 'VUELTA_A_COMPRA', 'HECHO', v.usuario_id, null, v.creado_en, null, null
      from vueltas v
    union all
    -- 60 · Listo en almacén; y el de antes de cada vuelta a compra, que la vuelta borró (de la bitácora)
    select q.id, 60, 'LISTO', 'HECHO', q.listo_en_almacen_por, null, q.listo_en_almacen_en, null, null
      from rq q where q.listo_en_almacen_en is not null
    union all
    select v.rq, 60, 'LISTO', 'HECHO', v.listo_por, null, v.listo_en, null, null
      from vueltas v where v.listo_en is not null
    union all
    -- 70 · Entregado al área
    select q.id, 70, 'ENTREGA', 'HECHO', q.entregado_por, null, q.entregado_en, null,
           case when q.faltante_al_entregar is not null then 'CON_FALTANTE' end
      from rq q where q.entregado_en is not null
    union all
    -- 80 · Anulado
    select q.id, 80, 'ANULACION', 'HECHO', q.anulado_por, null, q.anulado_en, null, null
      from rq q where q.estado = 'ANULADO' and q.anulado_en is not null
    union all
    -- Lo que espera ahora
    select h.rq, case h.paso when 'VALIDACION' then 15 when 'SUSTENTO' then 20 when 'VISTO_DISENO' then 30 when 'REVISION_STOCK' then 40
                             when 'COMPRA' then 50 when 'LISTO' then 60 else 70 end,
           h.paso, 'AHORA', null, h.puesto, h.desde, h.espera, h.detalle
      from ahora h
    union all
    -- Lo que todavía no le toca a nadie, en el orden del circuito. La compra no
    -- se anuncia antes de la revisión: no se sabe si hará falta.
    select q.id, p.canon, p.paso, 'PENDIENTE', null, null, null, null, null
      from rq q
      join ahora h on h.rq = q.id
      cross join (values (40, 'REVISION_STOCK'), (60, 'LISTO'), (70, 'ENTREGA')) p(canon, paso)
     where p.canon > (case h.paso when 'VALIDACION' then 15 when 'SUSTENTO' then 20 when 'VISTO_DISENO' then 30 when 'REVISION_STOCK' then 40
                                  when 'COMPRA' then 50 when 'LISTO' then 60 else 70 end)
       and not (p.paso = 'REVISION_STOCK' and q.revision_stock_en is not null)
       and not (p.paso = 'LISTO' and q.listo_en_almacen_en is not null)
  )
  select p.rq,
         (row_number() over (
            partition by p.rq
            order by case p.situacion when 'HECHO' then 0 when 'AHORA' then 1 else 2 end,
                     case when p.situacion = 'HECHO' then p.en end, p.canon))::integer,
         p.paso, p.situacion,
         case when p.situacion = 'HECHO' then public.puesto(u) else p.puesto_fijo end,
         p.en,
         case when p.situacion = 'AHORA' then public.dias_en_espera(p.en) end,
         p.espera, p.detalle
    from pasos p
    left join public.usuarios u on u.id = p.quien;
end;
$function$;

-- ── Validar el pedido ────────────────────────────────────────────────────────
create or replace function public.validar_requerimiento(p_id uuid, p_nota text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rq    public.requerimientos%rowtype;
  v_nota  text := nullif(btrim(coalesce(p_nota, '')), '');
  v_area  text;
  v_n     integer;
begin
  if not (public.es_admin() or public.tiene_permiso('requerimientos.validar')) then
    raise exception 'No tienes permiso: el pedido de material de un área lo valida Requerimientos.'
      using errcode = 'insufficient_privilege';
  end if;
  if char_length(coalesce(v_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'El requerimiento no existe.';
  end if;
  if v_rq.validado_en is not null then
    -- El mismo envío repetido (la respuesta se perdió) devuelve lo de antes.
    if v_rq.validado_por = public.usuario_actual() and v_rq.nota_validacion is not distinct from v_nota then
      return p_id;
    end if;
    if v_rq.validado_por = public.usuario_actual() then
      raise exception 'El pedido % ya quedó validado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.', v_rq.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'El pedido % ya lo validó otra persona de Requerimientos: recarga la pantalla.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if v_rq.estado = 'ANULADO' then
    raise exception 'El pedido % se anuló: ya no se valida.', v_rq.numero using errcode = 'check_violation';
  end if;
  if v_rq.estado <> 'PEDIDO' then
    raise exception 'El requerimiento % no es un pedido por validar: ya pasó a Almacén.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  update public.requerimientos
     set estado = 'POR_ATENDER', validado_en = now(), validado_por = public.usuario_actual(), nota_validacion = v_nota
   where id = p_id;

  select * into v_rq from public.requerimientos where id = p_id;
  select a.nombre into v_area from public.areas a where a.id = v_rq.area_id;
  select count(*) into v_n from public.requerimiento_lineas l where l.requerimiento_id = p_id;
  perform public.fn_rq_avisar(v_rq, 'Pedido validado: ' || v_rq.numero,
    'Requerimientos validó tu pedido y ya le llegó a Almacén para revisar el stock.' || coalesce(' Nota: ' || v_nota, ''),
    'EMISOR');
  -- Lo que se pasa del metrado espera el visto de Diseño: el aviso a Almacén
  -- sale cuando Diseño lo autoriza (`autorizar_insumos`).
  if public.insumos_fuera_de_metrado(p_id) is null then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento por revisar: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' · ' || v_rq.codigo_interno || ' · ' || v_n || case when v_n = 1 then ' insumo' else ' insumos' end
        || '. Requerimientos lo validó: revisa cuánto hay de cada uno.' || coalesce(' Nota: ' || v_nota, ''),
      'ALMACEN');
  end if;
  return p_id;
end $function$;

revoke all on function public.validar_requerimiento(uuid, text) from public, anon;
grant execute on function public.validar_requerimiento(uuid, text) to authenticated;

comment on function public.validar_requerimiento(uuid, text) is
  'Requerimientos valida el pedido de material de un área (estado PEDIDO) y lo pasa a Almacén (POR_ATENDER), con su nota. Exige requerimientos.validar (20261201100000).';
