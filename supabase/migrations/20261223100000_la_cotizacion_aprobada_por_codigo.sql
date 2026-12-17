-- La cotización aprobada, sin lo comercial, para quien trabaja por código.
--
-- Plan de las OT en el sistema, entrega 2 (Administración, 14/12/2026: «la
-- cotización aprobada quiero que se una con la OT, se visualice en planta sin
-- el precio final ni forma de pago»). La 20261222100000 la puso en la OT, pero
-- Almacén, Requerimientos, la Supervisión general, la Gerencia de Producción y
-- el Tramitador no abren la OT: siguen cada unidad por su código interno
-- (decisión de Gerencia del 2026-10-15, migraciones 20261016110000 y
-- 20261016120000). StudioGRCI eligió el 2026-12-17 «Sí, en su pantalla por
-- código» para Almacén, Requerimientos y el Tramitador: cada uno la ve donde ya
-- trabaja, sin abrirle la OT. La Supervisión general y la Gerencia de
-- Producción, que siguen los códigos con el mismo permiso que Almacén, la ven
-- por eso mismo («que se visualice en planta»); se le preguntó a StudioGRCI el
-- mismo día, junto con unir este cambio.
--
-- Lo que se da es lo de la planta y nada más: qué cotización se aprobó, la
-- versión que vale, cuándo y qué puesto la aprobó, si hay una corrección por
-- revisar o rechazada, la carrocería, cuántas unidades y cuál es esta, la OT,
-- la entrega comprometida, la ficha técnica de la OT y sus accesorios. Nunca
-- el precio, la moneda, el IGV, la forma de pago, el PDF, la OC ni el cliente:
-- esta función no los lee. La regla de la versión que vale es la misma de
-- `cotizacion_aprobada_de_la_ot` (la última aprobada mientras una corrección
-- espera o fue rechazada).
--
-- Quién la pide:
--   · `codigos_internos.seguimiento`: Almacén, la Supervisión general, la
--     Gerencia de Producción, Calidad y Gerencia, en «Seguimiento por código»;
--   · `codigos_internos.area`: los supervisores de área, en la misma pantalla
--     (ya la veían en la OT);
--   · `codigos_internos.gasto`: Requerimientos, en «Gasto por código»;
--   · `tramites.gestionar`: el Tramitador, en el trámite de una unidad, y solo
--     para el código de una unidad que tiene un trámite vigente (no anulado).
-- Sin ninguno de esos, no devuelve nada.
--
-- Además arregla lo que la auditoría de este trabajo encontró en la
-- 20261222100000: una corrección puede cambiar la carrocería y las unidades
-- (`fn_cotizacion_pdf_revision`), y la versión archivada no las guardaba. La
-- pestaña de la OT mostraba, junto a «vale la versión 1, la que se ve aquí», la
-- carrocería y las unidades de la corrección que Gerencia todavía no revisó (o
-- que rechazó). Desde aquí la versión archivada las guarda, y mientras una
-- corrección espera o fue rechazada se leen de la versión aprobada. Las
-- versiones archivadas antes de hoy se completan una vez, aquí mismo, con lo
-- que la auditoría guardó de la cotización al corregirla (`audit_log`, la fila
-- que pasó de esa versión a la siguiente): en producción, las 9 que había el
-- 2026-12-17 la tienen. La que no la tenga queda vacía, y entonces la
-- carrocería se toma de la OT y las unidades no se dicen (la pantalla dice solo
-- cuál es esta unidad).
--
-- `security definer` porque esos puestos no leen `cotizaciones_pdf`,
-- `ordenes_trabajo`, `ot_ficha_tecnica` ni `ot_accesorios`; por eso devuelve
-- solo estas columnas y mira adentro quién llama. No toca datos. Idempotente.

-- 0. Las guardas -----------------------------------------------------------------
do $$
declare
  huella text;
begin
  if to_regprocedure('public.cotizacion_aprobada_de_la_ot(uuid)') is null
     or to_regclass('public.cotizaciones_pdf_versiones') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'cotizaciones_pdf_versiones'
                       and column_name = 'forma_pago') then
    raise exception 'Falta la migración 20261222100000 (la cotización aprobada en la OT): esta base no está al día.';
  end if;
  -- Las dos se reescriben enteras: si alguien las cambió a mano, este reemplazo
  -- se llevaría ese cambio sin aviso. La primera huella es la de producción el
  -- 2026-12-17 (la que dejó la 20261222100000); la segunda, la de esta migración.
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_cotizacion_pdf_guarda_version()');
  if huella is null or not (huella = any (array['81419e4429d2ba27d9484010e7a27aa3', '9bdffc181e5d5b252dad2a0e79ae6cee'])) then
    raise exception 'La función fn_cotizacion_pdf_guarda_version() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.cotizacion_aprobada_de_la_ot(uuid)');
  if huella is null or not (huella = any (array['480c0b00da6fce146b2c474df74475f5', '36d3ce9688659369438200bbe0156239'])) then
    raise exception 'La función cotizacion_aprobada_de_la_ot(uuid) no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. La versión archivada guarda también la carrocería y las unidades ------------
-- Sin índice en la llave: `tipos_carroceria` es un catálogo que no se borra en
-- ningún flujo y nadie filtra las versiones por carrocería (skill `datos`).
alter table public.cotizaciones_pdf_versiones
  add column if not exists tipo_carroceria_id uuid references public.tipos_carroceria(id),
  add column if not exists cantidad_unidades integer;
comment on column public.cotizaciones_pdf_versiones.tipo_carroceria_id is
  'La carrocería que tenía la cotización en esta versión. Vacía en las versiones archivadas antes de la migración 20261223100000.';
comment on column public.cotizaciones_pdf_versiones.cantidad_unidades is
  'Cuántas unidades llevaba la cotización en esta versión. Vacía en las versiones archivadas antes de la migración 20261223100000.';

-- Las archivadas antes: lo que la cotización tenía al pasar de esa versión a la
-- siguiente, según la auditoría. Una sola vez (solo las que siguen vacías) y sin
-- tocar `cotizaciones_pdf`. Dice cuántas completó y cuántas quedan sin poder.
do $$
declare
  v_completadas int;
  v_sin_poder int;
begin
  update public.cotizaciones_pdf_versiones v
     set tipo_carroceria_id = (a.datos_antes->>'tipo_carroceria_id')::uuid,
         cantidad_unidades = (a.datos_antes->>'cantidad_unidades')::integer
    from public.audit_log a
   where v.tipo_carroceria_id is null and v.cantidad_unidades is null
     and a.tabla = 'cotizaciones_pdf' and a.accion = 'UPDATE' and a.registro_id = v.cotizacion_id
     and (a.datos_antes->>'version')::int = v.version
     and (a.datos_despues->>'version')::int = v.version + 1
     and exists (select 1 from public.tipos_carroceria tc where tc.id = (a.datos_antes->>'tipo_carroceria_id')::uuid);
  get diagnostics v_completadas = row_count;
  select count(*) into v_sin_poder from public.cotizaciones_pdf_versiones
   where tipo_carroceria_id is null or cantidad_unidades is null;
  raise notice 'Versiones archivadas completadas con la auditoría: %; sin poder completarse: %', v_completadas, v_sin_poder;
end $$;

-- Copiada tal cual de la 20261222100000, con la carrocería y las unidades.
create or replace function public.fn_cotizacion_pdf_guarda_version()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.version = old.version + 1 and new.ruta_storage is distinct from old.ruta_storage then
    insert into public.cotizaciones_pdf_versiones (
      cotizacion_id, version, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
      subido_en, observacion, rechazado_por, rechazado_en, estado_al_archivar,
      monto_venta, moneda, incluye_igv, forma_pago, tipo_carroceria_id, cantidad_unidades)
    values (
      old.id, old.version, old.nombre_archivo, old.ruta_storage, old.mime_type, old.tamano_bytes,
      old.archivo_subido_en,
      case when old.estado = 'RECHAZADA' then coalesce(old.observacion, new.motivo_correccion, 'Corrección')
        else 'Corrección: ' || new.motivo_correccion end,
      old.revisado_por, old.revisado_en, old.estado::text,
      old.monto_venta, old.moneda,
      (select i.incluye_igv from public.cotizaciones_pdf_igv i
        where i.cotizacion_id = old.id and i.version = old.version),
      old.forma_pago, old.tipo_carroceria_id, old.cantidad_unidades);
  end if;
  return null;
end;
$function$;
revoke all on function public.fn_cotizacion_pdf_guarda_version() from public, anon, authenticated;

-- 2. La OT dice la carrocería y las unidades de la versión que vale ---------------
-- Copiada tal cual de la 20261222100000; cambian solo las unidades y la
-- carrocería, que con una corrección por revisar o rechazada salen de la versión
-- aprobada (o de la OT, si se archivó antes de esta migración).
create or replace function public.cotizacion_aprobada_de_la_ot(p_orden uuid)
returns table (
  cotizacion_id uuid,
  numero text,
  version integer,
  aprobada_en timestamptz,
  aprobada_por text,
  estado_de_la_correccion text,
  cantidad_unidades integer,
  numero_de_unidad integer,
  carroceria text,
  ve_lo_comercial boolean,
  monto_venta numeric,
  moneda text,
  incluye_igv boolean,
  forma_pago text
)
language plpgsql stable security definer set search_path to 'public' rows 1
as $function$
declare
  v_comercial constant boolean := coalesce(public.ve_lo_comercial_de_la_ot(), false);
begin
  if p_orden is null or not coalesce(public.puede_ver_orden(p_orden), false) then
    return;
  end if;
  return query
  select c.id,
         c.numero,
         case when c.estado = 'APROBADA' then c.version else a.version end,
         case when c.estado = 'APROBADA' then c.revisado_en else a.rechazado_en end,
         public.puesto_de(case when c.estado = 'APROBADA' then c.revisado_por else a.rechazado_por end),
         case when c.estado = 'APROBADA' then null else c.estado::text end,
         case when c.estado = 'APROBADA' then c.cantidad_unidades else a.cantidad_unidades end::integer,
         o.numero_de_unidad::integer,
         tc.nombre,
         v_comercial,
         case when v_comercial then
           case when c.estado = 'APROBADA' then c.monto_venta else a.monto_venta end::numeric end,
         case when v_comercial then
           case when c.estado = 'APROBADA' then c.moneda::text else a.moneda::text end end,
         case when v_comercial then
           case when c.estado = 'APROBADA' then i.incluye_igv else a.incluye_igv end end,
         case when v_comercial then
           case when c.estado = 'APROBADA' then c.forma_pago else a.forma_pago end end
    from public.ordenes_trabajo o
    join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    -- Una fila por cotización, con la versión en que se confirmó: vale solo si
    -- es la de ahora.
    left join public.cotizaciones_pdf_igv i on i.cotizacion_id = c.id and i.version = c.version
    left join lateral (
      select v.version, v.rechazado_en, v.rechazado_por, v.monto_venta, v.moneda, v.incluye_igv, v.forma_pago,
             v.tipo_carroceria_id, v.cantidad_unidades
        from public.cotizaciones_pdf_versiones v
       where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
       order by v.version desc
       limit 1
    ) a on true
    left join public.tipos_carroceria tc
      on tc.id = case when c.estado = 'APROBADA' then c.tipo_carroceria_id
                      else coalesce(a.tipo_carroceria_id, o.tipo_carroceria_id) end
   where o.id = p_orden
     and o.estado <> 'ANULADA'
     and c.estado <> 'ANULADA'
     and (c.estado = 'APROBADA' or a.version is not null);
end;
$function$;

comment on function public.cotizacion_aprobada_de_la_ot(uuid) is
  'La cotización aprobada de una OT, para quien ve la OT: número, versión que vale, cuándo y quién la aprobó, carrocería, unidades y si hay una corrección por revisar o rechazada (entonces la carrocería y las unidades son las de la versión aprobada; las unidades, vacías si se archivó antes de la 20261223100000). El precio, la moneda, el IGV y la forma de pago de la versión aprobada, solo a quien ve lo comercial (ve_lo_comercial_de_la_ot): a la planta le llegan vacíos. Una fila o ninguna (OT sin cotización, anulada, o que quien llama no ve). Migraciones 20261222100000 y 20261223100000.';

revoke all on function public.cotizacion_aprobada_de_la_ot(uuid) from public, anon;
grant execute on function public.cotizacion_aprobada_de_la_ot(uuid) to authenticated;

-- 3. La cotización aprobada por código ----------------------------------------------
create or replace function public.cotizacion_aprobada_del_codigo(p_codigo text)
returns table (
  orden_numero text,
  cotizacion_numero text,
  version integer,
  aprobada_en timestamptz,
  aprobada_por text,
  estado_de_la_correccion text,
  cantidad_unidades integer,
  numero_de_unidad integer,
  carroceria text,
  fecha_entrega date,
  ficha jsonb,
  accesorios jsonb
)
language plpgsql stable security definer set search_path to 'public' rows 1
as $function$
declare
  -- La misma normalización que `ordenes_de_codigo_interno`.
  v_codigo constant text := upper(regexp_replace(btrim(coalesce(p_codigo, '')), '\s+', ' ', 'g'));
begin
  if v_codigo = '' then
    return;
  end if;
  if not (
    public.es_admin()
    or public.tiene_permiso('codigos_internos.seguimiento')
    or public.tiene_permiso('codigos_internos.area')
    or public.tiene_permiso('codigos_internos.gasto')
    or (
      public.tiene_permiso('tramites.gestionar')
      and exists (
        select 1
          from public.tramites t
          join public.unidades u on u.id = t.unidad_id
         where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '\s+', ' ', 'g')) = v_codigo
           and t.estado <> 'ANULADO'
      )
    )
  ) then
    return;
  end if;

  return query
  select o.numero,
         c.numero,
         case when c.estado = 'APROBADA' then c.version else a.version end,
         case when c.estado = 'APROBADA' then c.revisado_en else a.rechazado_en end,
         public.puesto_de(case when c.estado = 'APROBADA' then c.revisado_por else a.rechazado_por end),
         case when c.estado = 'APROBADA' then null else c.estado::text end,
         case when c.estado = 'APROBADA' then c.cantidad_unidades else a.cantidad_unidades end::integer,
         o.numero_de_unidad::integer,
         tc.nombre,
         o.fecha_entrega_comprometida,
         coalesce((
           select jsonb_agg(jsonb_build_object('seccion', f.seccion, 'etiqueta', f.etiqueta, 'detalle', f.detalle)
                            order by f.orden_seccion, f.orden_linea)
             from public.ot_ficha_tecnica f
            where f.orden_id = o.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('cantidad', x.cantidad, 'unidad', x.unidad, 'descripcion', x.descripcion,
                                               'incluye_el_accesorio', x.incluye_el_accesorio)
                            order by x.orden)
             from public.ot_accesorios x
            where x.orden_id = o.id
         ), '[]'::jsonb)
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
    join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    left join lateral (
      select v.version, v.rechazado_en, v.rechazado_por, v.tipo_carroceria_id, v.cantidad_unidades
        from public.cotizaciones_pdf_versiones v
       where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
       order by v.version desc
       limit 1
    ) a on true
    left join public.tipos_carroceria tc
      on tc.id = case when c.estado = 'APROBADA' then c.tipo_carroceria_id
                      else coalesce(a.tipo_carroceria_id, o.tipo_carroceria_id) end
   where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '\s+', ' ', 'g')) = v_codigo
     and o.estado <> 'ANULADA'
     and c.estado <> 'ANULADA'
     and (c.estado = 'APROBADA' or a.version is not null)
   -- Con varias, la última: la misma OT del código que da `codigo_interno_de_cotizacion`.
   order by o.creado_en desc, o.numero desc
   limit 1;
end;
$function$;

comment on function public.cotizacion_aprobada_del_codigo(text) is
  'La cotización aprobada de la unidad de un código interno, sin lo comercial, para quien trabaja por código sin abrir la OT (Almacén, Requerimientos, Supervisión general, Gerencia de Producción, Calidad, el Tramitador con un trámite vigente de esa unidad, los supervisores de área y Gerencia): número, versión que vale, cuándo y qué puesto la aprobó, si hay una corrección por revisar o rechazada, carrocería y unidades de esa versión, la OT, la entrega comprometida, la ficha técnica y los accesorios. Nunca precio, moneda, IGV, forma de pago, PDF, OC ni cliente. Una fila o ninguna. Migración 20261223100000.';

revoke all on function public.cotizacion_aprobada_del_codigo(text) from public, anon;
grant execute on function public.cotizacion_aprobada_del_codigo(text) to authenticated;
