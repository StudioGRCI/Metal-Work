-- =============================================================================
-- LA OT SE CREA EN EL SISTEMA
-- -----------------------------------------------------------------------------
-- Pedido de Administración (notas del 2026-12-14, plan aprobado por
-- StudioGRCI el 2026-12-15, entrega 1): «quiero hacer las OT en el sistema; no
-- subir el PDF, pero igual deja la opción en caso pase algo».
--
-- Hasta aquí la OT de una cotización aprobada se cargaba subiendo su PDF y
-- escribiendo a mano el número del papel (`cargar_codigo_y_ot_de_cotizacion`,
-- migración 20261027200000). Desde aquí Administración también la puede crear
-- en el sistema:
--
--   · El número lo da el sistema: el siguiente de la serie de OT, global y
--     continuo (2952-2026 después de la 2951-2026). Se ve antes de registrarla
--     (`numero_de_la_proxima_ot`) y la base lo vuelve a mirar al registrarla:
--     si mientras tanto se emitió otra, no la registra con un número que ya no
--     es el que se mostró.
--   · La ficha técnica (lo que se fabrica, sección por sección) y sus
--     accesorios con «incluye / no incluye» salen de las plantillas de la
--     carrocería que ya están en el sistema (38 plantillas transcritas de las
--     OT reales, migraciones 071 y 072). Administración la ajusta a lo que dice
--     la cotización aprobada. La ficha queda en `ot_ficha_tecnica` y los
--     accesorios en `ot_accesorios`, los mismos que el taller marca con su
--     visto bueno. Ninguna de las dos lleva precio ni forma de pago: las ve
--     quien ve la OT, también la planta.
--   · El PDF de la OT lo arma el sistema con el formato de Metal Work y queda
--     como «PDF de la orden», igual que el que se subía: todo lo que ya lo lee
--     (Diseño, los supervisores, el visor de la OT) lo sigue leyendo igual.
--   · Lo demás es la misma carga de siempre: la base crea la unidad con su
--     código interno, la OT aprobada con su PDF y los avisos a Diseño, al
--     taller y a Ventas, todo junto o nada (se llama a
--     `cargar_codigo_y_ot_de_cotizacion`, que no cambia).
--
-- «Subir el PDF de la OT» con el número del papel sigue como estaba: es la
-- opción por si algo falla.
--
-- No borra ni cambia datos: suma dos tablas, cuatro funciones y nada más.
-- =============================================================================

-- 0. Lo que esta migración necesita de antes -----------------------------------
do $$
begin
  if to_regprocedure('public.cargar_codigo_y_ot_de_cotizacion(uuid,uuid,text,text,public.tipo_unidad_carroceria,date,text,text,bigint,text,text,integer)') is null then
    raise exception 'Falta cargar_codigo_y_ot_de_cotizacion con la unidad (migración 20261127010000): esta base no tiene las migraciones anteriores.';
  end if;
  if to_regclass('public.plantillas_ficha') is null or to_regclass('public.ot_accesorios') is null then
    raise exception 'Faltan las plantillas de la ficha o los accesorios de la OT: esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. La ficha técnica de la OT -------------------------------------------------
-- Lo que se fabrica, sección por sección, como en la cotización y en el papel
-- de la OT: «EJES · TRES (03) ejes nuevos de 77.5”…». Sin montos.
create table if not exists public.ot_ficha_tecnica (
  id             uuid primary key default gen_random_uuid(),
  orden_id       uuid not null references public.ordenes_trabajo (id),
  seccion        text not null check (char_length(btrim(seccion)) between 1 and 120),
  orden_seccion  smallint not null check (orden_seccion >= 0),
  orden_linea    smallint not null check (orden_linea >= 0),
  etiqueta       text check (etiqueta is null or char_length(etiqueta) <= 120),
  detalle        text not null check (char_length(btrim(detalle)) between 1 and 2000),
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
-- (b): la OT y su PDF leen la ficha por su orden, y no hay otro índice que empiece por ella.
create index if not exists ix_ot_ficha_tecnica_orden on public.ot_ficha_tecnica (orden_id, orden_seccion, orden_linea);

alter table public.ot_ficha_tecnica enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ot_ficha_tecnica' and policyname = 'ver_ot_ficha_tecnica') then
    -- La ve quien ve la OT: no lleva precio ni forma de pago.
    create policy ver_ot_ficha_tecnica on public.ot_ficha_tecnica
      for select to authenticated using (public.puede_ver_orden(orden_id));
  end if;
end $$;
-- Se escribe solo al crear la OT (`crear_ot_de_cotizacion_en_el_sistema`).
revoke all on public.ot_ficha_tecnica from public, anon, authenticated;
grant select on public.ot_ficha_tecnica to authenticated;
select public.activar_timestamps('ot_ficha_tecnica');
select public.activar_auditoria('ot_ficha_tecnica');
select public.activar_registro_de_prueba('ot_ficha_tecnica');

comment on table public.ot_ficha_tecnica is
  'La ficha técnica de la OT creada en el sistema, sección por sección (migración 20261217100000). Sin montos: la ve quien ve la OT.';

-- 2. Qué OT se crearon en el sistema -------------------------------------------
-- Para decir en la OT «Emitida en el sistema» y desde qué plantilla, sin tocar
-- `ordenes_trabajo` (sus disparadores piden permisos de edición que la carga no pide).
create table if not exists public.ot_emitidas_en_sistema (
  id                 uuid primary key default gen_random_uuid(),
  orden_id           uuid not null unique references public.ordenes_trabajo (id),
  plantilla_ficha_id uuid references public.plantillas_ficha (id) on delete set null,
  emitida_por        uuid references public.usuarios (id) on delete set null,
  emitida_en         timestamptz not null default now(),
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now()
);
alter table public.ot_emitidas_en_sistema enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ot_emitidas_en_sistema' and policyname = 'ver_ot_emitidas_en_sistema') then
    create policy ver_ot_emitidas_en_sistema on public.ot_emitidas_en_sistema
      for select to authenticated using (public.puede_ver_orden(orden_id));
  end if;
end $$;
revoke all on public.ot_emitidas_en_sistema from public, anon, authenticated;
grant select on public.ot_emitidas_en_sistema to authenticated;
select public.activar_timestamps('ot_emitidas_en_sistema');
select public.activar_auditoria('ot_emitidas_en_sistema');
select public.activar_registro_de_prueba('ot_emitidas_en_sistema');

-- 3. El número que tendrá la próxima OT ----------------------------------------
-- El siguiente de la serie, global y continuo, con el año de hoy en Lima. Si
-- una OT subida en papel ya usó ese número (de cualquier año), el que sigue.
create or replace function public.numero_de_la_proxima_ot()
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_n    bigint;
  v_anio constant text := to_char((now() at time zone 'America/Lima')::date, 'YYYY');
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para crear la OT.' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(max(s.correlativo_actual), 0) + 1 into v_n
    from public.series_documentarias s
   where s.tipo = 'ORDEN_TRABAJO' and s.activo;
  -- Lo que ya existe manda sobre la serie: una OT del papel puede ir por delante.
  v_n := greatest(v_n, coalesce((
    select max(case when o.numero ~ '^\d{1,9}-\d{4}$' then split_part(o.numero, '-', 1)::bigint end) + 1
      from public.ordenes_trabajo o), 0));
  return (case when char_length(v_n::text) < 4 then lpad(v_n::text, 4, '0') else v_n::text end) || '-' || v_anio;
end;
$$;
revoke all on function public.numero_de_la_proxima_ot() from public, anon;
grant execute on function public.numero_de_la_proxima_ot() to authenticated;

-- 4. Las plantillas de ficha, para quien crea la OT ----------------------------
-- Administración no lee las plantillas (son de Configuración y de Diseño): las
-- toma por aquí, solo para llenar la OT.
create or replace function public.plantillas_de_ficha_para_la_ot()
returns table (id uuid, nombre text, descripcion text, predeterminada boolean,
               tipo_carroceria_id uuid, carroceria text, tipo_unidad text, lineas integer, accesorios integer)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para crear la OT.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select p.id, p.nombre, p.descripcion, p.predeterminada, p.tipo_carroceria_id, tc.nombre::text,
           p.tipo_unidad::text,
           (select count(*)::integer from public.plantilla_ficha_lineas l where l.plantilla_id = p.id),
           (select count(*)::integer from public.plantilla_ficha_accesorios a where a.plantilla_id = p.id)
      from public.plantillas_ficha p
      join public.tipos_carroceria tc on tc.id = p.tipo_carroceria_id
     where p.activa
     order by tc.nombre, p.predeterminada desc, p.nombre;
end;
$$;
revoke all on function public.plantillas_de_ficha_para_la_ot() from public, anon;
grant execute on function public.plantillas_de_ficha_para_la_ot() to authenticated;

create or replace function public.ficha_de_la_plantilla_para_la_ot(p_plantilla uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v jsonb;
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para crear la OT.' using errcode = 'insufficient_privilege';
  end if;
  select jsonb_build_object(
           'id', p.id,
           'nombre', p.nombre,
           'lineas', coalesce((
             select jsonb_agg(jsonb_build_object('seccion', l.seccion, 'etiqueta', l.etiqueta, 'detalle', l.detalle)
                              order by l.orden_seccion, l.orden_linea)
               from public.plantilla_ficha_lineas l
              where l.plantilla_id = p.id and btrim(coalesce(l.detalle, '')) <> ''), '[]'::jsonb),
           'accesorios', coalesce((
             select jsonb_agg(jsonb_build_object('descripcion', a.descripcion, 'cantidad', a.cantidad, 'unidad', a.unidad,
                                                 'incluye', a.incluye_el_accesorio)
                              order by a.orden)
               from public.plantilla_ficha_accesorios a
              where a.plantilla_id = p.id), '[]'::jsonb))
    into v
    from public.plantillas_ficha p
   where p.id = p_plantilla and p.activa;
  return v;
end;
$$;
revoke all on function public.ficha_de_la_plantilla_para_la_ot(uuid) from public, anon;
grant execute on function public.ficha_de_la_plantilla_para_la_ot(uuid) to authenticated;

-- 5. Crear la OT de la cotización en el sistema --------------------------------
create or replace function public.crear_ot_de_cotizacion_en_el_sistema(
  p_cotizacion     uuid,
  p_orden          uuid,
  p_numero         text,
  p_codigo_interno text,
  p_tipo_unidad    public.tipo_unidad_carroceria,
  p_fecha_entrega  date,
  p_ruta_pdf       text,
  p_nombre_pdf     text,
  p_tamano_pdf     bigint,
  p_marca          text,
  p_modelo         text,
  p_unidad         integer,
  p_plantilla      uuid,
  p_ficha          jsonb,
  p_accesorios     jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_esperado text;
  v_e        jsonb;
  v_seccion  text;
  v_anterior text;
  v_ns       integer := -1;
  v_nl       integer := 0;
  v_i        integer := 0;
  v_cantidad numeric;
  v_cot_numero text;
  v_cliente  text;
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para crear la OT de la cotización.' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.ordenes_trabajo where id = p_orden) then
    raise exception 'Esa OT ya quedó registrada la primera vez que la enviaste.' using errcode = 'unique_violation';
  end if;

  -- Lo que se fabrica: sin ficha la OT no dice nada al taller.
  if p_ficha is null or jsonb_typeof(p_ficha) <> 'array' or jsonb_array_length(p_ficha) = 0 then
    raise exception 'La ficha técnica está vacía: elige una plantilla o escribe al menos una línea de lo que se fabrica.'
      using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_ficha) > 400 then
    raise exception 'La ficha técnica pasa de 400 líneas: júntalas por sección.' using errcode = 'check_violation';
  end if;
  if p_accesorios is not null and jsonb_typeof(p_accesorios) <> 'array' then
    raise exception 'Los accesorios no llegaron bien: vuelve a intentar.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(coalesce(p_accesorios, '[]'::jsonb)) > 200 then
    raise exception 'Los accesorios pasan de 200: revisa la lista.' using errcode = 'check_violation';
  end if;
  for v_e in select value from jsonb_array_elements(p_ficha) loop
    if jsonb_typeof(v_e) <> 'object' or btrim(coalesce(v_e->>'seccion', '')) = '' then
      raise exception 'Cada línea de la ficha técnica va en una sección: escribe su título.' using errcode = 'check_violation';
    end if;
    if btrim(coalesce(v_e->>'detalle', '')) = '' then
      raise exception 'Hay una línea sin detalle en la sección %: escríbelo o quita la línea.', upper(btrim(v_e->>'seccion'))
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(v_e->>'seccion')) > 120 or char_length(coalesce(v_e->>'etiqueta', '')) > 120 then
      raise exception 'El título de una sección o de una línea pasa de 120 caracteres: acórtalo.' using errcode = 'check_violation';
    end if;
    if char_length(v_e->>'detalle') > 2000 then
      raise exception 'Una línea de la sección % pasa de 2000 caracteres: pártela en dos.', upper(btrim(v_e->>'seccion'))
        using errcode = 'check_violation';
    end if;
  end loop;
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    if jsonb_typeof(v_e) <> 'object' or btrim(coalesce(v_e->>'descripcion', '')) = '' then
      raise exception 'Hay un accesorio sin descripción: escríbela o quítalo.' using errcode = 'check_violation';
    end if;
    if char_length(v_e->>'descripcion') > 300 or char_length(coalesce(v_e->>'unidad', '')) > 20 then
      raise exception 'El accesorio «%» es demasiado largo: acórtalo.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
    if coalesce(v_e->>'cantidad', '') <> '' and (v_e->>'cantidad') !~ '^\d{1,6}(\.\d{1,2})?$' then
      raise exception 'La cantidad del accesorio «%» va con hasta dos decimales, como 1 o 2.50.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
    if coalesce(v_e->>'cantidad', '') <> '' and (v_e->>'cantidad')::numeric <= 0 then
      raise exception 'La cantidad del accesorio «%» tiene que ser mayor que cero.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
  end loop;
  if p_plantilla is not null and not exists (select 1 from public.plantillas_ficha where id = p_plantilla) then
    raise exception 'La plantilla elegida ya no está: elige otra.' using errcode = 'foreign_key_violation';
  end if;

  -- El número: el que se mostró tiene que seguir siendo el siguiente. La serie
  -- se toma para que dos cargas no se lleven el mismo.
  perform 1 from public.series_documentarias where tipo = 'ORDEN_TRABAJO' and activo for update;
  v_esperado := public.numero_de_la_proxima_ot();
  if p_numero is distinct from v_esperado then
    raise exception 'Mientras preparabas la OT se emitió otra: la tuya sale con el número %.', v_esperado
      using errcode = 'serialization_failure';
  end if;

  -- La carga de siempre, con el número del sistema y su PDF: la unidad, la OT
  -- aprobada, su PDF y los avisos, todo junto o nada.
  perform public.cargar_codigo_y_ot_de_cotizacion(
    p_cotizacion, p_orden, p_codigo_interno, v_esperado, p_tipo_unidad, p_fecha_entrega,
    p_ruta_pdf, p_nombre_pdf, p_tamano_pdf, p_marca, p_modelo, p_unidad);

  -- La ficha, en el orden en que llegó: cada sección nueva, un número más.
  for v_e in select value from jsonb_array_elements(p_ficha) loop
    v_seccion := upper(btrim(v_e->>'seccion'));
    if v_seccion is distinct from v_anterior then
      v_ns := v_ns + 1;
      v_nl := 0;
      v_anterior := v_seccion;
    end if;
    insert into public.ot_ficha_tecnica (orden_id, seccion, orden_seccion, orden_linea, etiqueta, detalle)
    values (p_orden, v_seccion, v_ns, v_nl, nullif(upper(btrim(coalesce(v_e->>'etiqueta', ''))), ''), btrim(v_e->>'detalle'));
    v_nl := v_nl + 1;
  end loop;

  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    v_i := v_i + 1;
    -- Sin cantidad escrita, una: como en el papel, «01».
    v_cantidad := coalesce(nullif(v_e->>'cantidad', '')::numeric, 1);
    insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion, incluye_el_accesorio)
    values (p_orden, v_i, v_cantidad, coalesce(nullif(btrim(coalesce(v_e->>'unidad', '')), ''), 'unid'), btrim(v_e->>'descripcion'),
            coalesce((v_e->>'incluye')::boolean, true));
  end loop;

  insert into public.ot_emitidas_en_sistema (orden_id, plantilla_ficha_id, emitida_por)
  values (p_orden, p_plantilla, public.usuario_actual());

  -- Nace aprobada y va directo a planta (decisión 5 del plan): Gerencia no la
  -- aprueba, pero se entera, con el número, la cotización y el cliente.
  -- Por `notificar_a_permiso`, como el resto del circuito: a quien aprueba las
  -- OT y al administrador, menos a quien la emitió.
  select c.numero, cl.razon_social into v_cot_numero, v_cliente
    from public.cotizaciones_pdf c
    left join public.clientes cl on cl.id = c.cliente_id
   where c.id = p_cotizacion;
  perform public.notificar_a_permiso(
    'ordenes.aprobar',
    'OT ' || v_esperado || ' emitida en el sistema',
    'Administración emitió la OT ' || v_esperado || ' de la cotización ' || coalesce(v_cot_numero, '') ||
      coalesce(' (' || upper(v_cliente) || ')', '') || '. Ya está en planta.',
    '/ordenes/' || p_orden, 'ordenes_trabajo', p_orden, public.usuario_actual());

  return p_orden;
end;
$$;
revoke all on function public.crear_ot_de_cotizacion_en_el_sistema(uuid, uuid, text, text, public.tipo_unidad_carroceria, date, text, text, bigint, text, text, integer, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.crear_ot_de_cotizacion_en_el_sistema(uuid, uuid, text, text, public.tipo_unidad_carroceria, date, text, text, bigint, text, text, integer, uuid, jsonb, jsonb) to authenticated;

comment on function public.crear_ot_de_cotizacion_en_el_sistema(uuid, uuid, text, text, public.tipo_unidad_carroceria, date, text, text, bigint, text, text, integer, uuid, jsonb, jsonb) is
  'Administración crea la OT de una cotización aprobada en el sistema: número de la serie, ficha técnica, accesorios y el PDF que arma el sistema (migración 20261217100000).';
