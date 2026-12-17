-- La cotización aprobada va unida a su OT, y cada puesto ve lo suyo (plan de las
-- OT en el sistema, entrega 2; notas de Administración del 14/12/2026: «Si ahí la
-- cotización aprobada quiero que se una con la OT, se visualice en planta sin el
-- precio final ni forma de pago, solo le aparezca al área de Gerencias, Admi y
-- conta y tesorería»).
--
-- Hasta hoy la planta no veía nada de la cotización de su OT: la tabla se le
-- esconde entera, porque lleva el precio. Con eso tampoco sabía qué cotización
-- se aprobó ni cuándo. Y la forma de pago no se guardaba en ningún lado: había
-- que abrir el PDF para leerla.
--
--   1. La cotización guarda su **forma de pago**. La escribe Ventas al subirla y
--      al corregirla; Gerencia la lee al aprobar. Cambiarla es corregir la
--      cotización: versión nueva, y vuelve a Gerencia. Vive en la misma fila que
--      el precio, así que la tapa la misma política, y su copia en la auditoría
--      ya pide `cotizaciones.ver_pdf_comercial` (migración 20261020150000).
--   2. Cada versión que se archiva al corregir guarda también su precio, su
--      moneda, su IGV y su forma de pago (`cotizaciones_pdf_versiones`). Hasta
--      hoy solo guardaba el archivo: al corregir, la fila se quedaba con lo de la
--      corrección, y mientras Gerencia no la revisaba —o para siempre si la
--      rechazaba— nadie veía en el sistema el precio ni la forma de pago que sí
--      se aprobaron. La tabla de versiones ya se lee solo con permiso comercial,
--      y su copia en la auditoría también.
--   3. `cotizacion_aprobada_de_la_ot(orden)` le dice a quien ve la OT qué
--      cotización se aprobó, en qué versión, cuándo y quién, y cuántas unidades
--      lleva. El precio, la moneda, el IGV y la forma de pago salen vacíos para
--      quien no ve lo comercial de la OT (`ve_lo_comercial_de_la_ot()`, la misma
--      regla que tapa la OC del cliente): el corte está en la base, no en la
--      pantalla. El PDF de la cotización y la OC del cliente siguen con sus
--      políticas, que ya los tapaban.
--
-- No borra ni cambia filas: suma columnas vacías, una función y una columna a la
-- vista, y vuelve a escribir `fn_cotizacion_pdf_revision` (la forma de pago entre
-- lo que una corrección puede cambiar) y `fn_cotizacion_pdf_guarda_version` (lo
-- comercial de la versión que se archiva). Las versiones archivadas antes no se
-- completan: hoy (17/12/2026) las 24 cotizaciones de producción están aprobadas,
-- y la próxima corrección de cada una archivará la suya con todo.
--
-- Índices: ninguno. La columna nueva no es llave ni se filtra por ella.
-- =============================================================================

-- 0. Las guardas -----------------------------------------------------------------
do $$
declare
  huella text;
begin
  if to_regprocedure('public.ve_lo_comercial_de_la_ot()') is null
     or to_regprocedure('public.puede_ver_orden(uuid)') is null
     or to_regclass('public.cotizaciones_pdf_versiones') is null
     or to_regclass('public.cotizaciones_pdf_igv') is null then
    raise exception 'Faltan las migraciones anteriores (ve_lo_comercial_de_la_ot, puede_ver_orden, las versiones o el IGV de la cotización): esta base no está al día.';
  end if;
  -- Se reescribe entera: si alguien la cambió a mano, este reemplazo se llevaría
  -- ese cambio sin aviso. La primera huella es la de producción el 2026-12-17
  -- (la que dejó la 20261210600000); la segunda, la de esta migración.
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_cotizacion_pdf_revision()');
  if huella is null or not (huella = any (array['387b24101ea37772775affc21c9e74c2', '534083337abc5530e697be1edb9f5c3d'])) then
    raise exception 'La función fn_cotizacion_pdf_revision() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  -- Lo mismo con la que archiva cada versión: la primera huella es la de
  -- producción el 2026-12-17 (la que dejó la 20260929220000).
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_cotizacion_pdf_guarda_version()');
  if huella is null or not (huella = any (array['ef74c212a97b84d5fe6ee9e93eef0c37', '81419e4429d2ba27d9484010e7a27aa3'])) then
    raise exception 'La función fn_cotizacion_pdf_guarda_version() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. La forma de pago de la cotización -------------------------------------------
alter table public.cotizaciones_pdf add column if not exists forma_pago text;
comment on column public.cotizaciones_pdf.forma_pago is
  'Cómo paga el cliente, en palabras de Ventas («50 % de adelanto y 50 % contra entrega»). La escribe Ventas al subir o corregir la cotización; vacía en las anteriores al 2026-12-17. La lee quien lee la cotización; en la OT, solo quien ve lo comercial (cotizacion_aprobada_de_la_ot).';
-- Vacía o entre 3 y 300 letras. La regla se vuelve a mirar en cada UPDATE de las
-- filas de antes, y las de antes la cumplen: están vacías.
alter table public.cotizaciones_pdf drop constraint if exists ck_cotizacion_pdf_forma_pago;
alter table public.cotizaciones_pdf add constraint ck_cotizacion_pdf_forma_pago
  check (forma_pago is null or char_length(btrim(forma_pago)) between 3 and 300);

-- 1b. La versión archivada guarda lo comercial con que se aprobó o se rechazó -----
alter table public.cotizaciones_pdf_versiones
  add column if not exists monto_venta numeric,
  add column if not exists moneda public.moneda,
  add column if not exists incluye_igv boolean,
  add column if not exists forma_pago text;
comment on column public.cotizaciones_pdf_versiones.forma_pago is
  'La forma de pago que tenía la cotización en esta versión. Vacía en las versiones archivadas antes de la migración 20261220100000 (también el monto, la moneda y el IGV).';

-- Copiada tal cual de la 20260929220000, con lo comercial de la versión que se
-- archiva. El IGV se toma de `cotizaciones_pdf_igv` solo si es de esa versión.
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
      monto_venta, moneda, incluye_igv, forma_pago)
    values (
      old.id, old.version, old.nombre_archivo, old.ruta_storage, old.mime_type, old.tamano_bytes,
      old.archivo_subido_en,
      case when old.estado = 'RECHAZADA' then coalesce(old.observacion, new.motivo_correccion, 'Corrección')
        else 'Corrección: ' || new.motivo_correccion end,
      old.revisado_por, old.revisado_en, old.estado::text,
      old.monto_venta, old.moneda,
      (select i.incluye_igv from public.cotizaciones_pdf_igv i
        where i.cotizacion_id = old.id and i.version = old.version),
      old.forma_pago);
  end if;
  return null;
end;
$function$;
revoke all on function public.fn_cotizacion_pdf_guarda_version() from public, anon, authenticated;

-- 2. Cambiar la forma de pago es corregir la cotización ---------------------------
-- Copiada tal cual de la 20261210600000, con dos cambios: la forma de pago entra
-- sin espacios de sobra (en blanco queda vacía), y va entre lo que una corrección
-- puede cambiar junto con el archivo. Sin archivo nuevo sigue sin poder
-- cambiarse: «adjunta una nueva versión», como el precio.
create or replace function public.fn_cotizacion_pdf_revision()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_revisa constant boolean := public.es_admin() or public.tiene_permiso('cotizaciones.revisar');
  v_autor boolean;
  v_cambia boolean;
  v_archivo_nuevo boolean;
  v_ignorar constant text[] := array['estado','observacion','revisado_por','revisado_en','actualizado_en',
                                      'archivada_en','archivada_por','motivo_archivo'];
  v_campos_correccion constant text[] := array[
    'cliente_id','tipo_carroceria_id','nombre_archivo','ruta_storage','mime_type',
    'tamano_bytes','monto_venta','moneda','motivo_correccion','estado','observacion',
    'revisado_por','revisado_en','version','archivo_subido_en','actualizado_en','cantidad_unidades',
    'forma_pago'
  ];
begin
  -- La forma de pago, sin espacios de sobra; en blanco es «no se escribió».
  new.forma_pago := nullif(btrim(new.forma_pago), '');
  if tg_op = 'INSERT' then
    new.estado := 'POR_REVISAR';
    new.observacion := null;
    new.revisado_por := null;
    new.revisado_en := null;
    new.version := 1;
    new.archivo_subido_en := now();
    return new;
  end if;

  v_autor := public.es_admin() or old.registrado_por = public.usuario_actual();
  v_archivo_nuevo := new.ruta_storage is distinct from old.ruta_storage;
  new.numero := old.numero;
  new.registrado_por := old.registrado_por;
  new.version := old.version;
  new.archivo_subido_en := case when v_archivo_nuevo then now() else old.archivo_subido_en end;

  if v_archivo_nuevo then
    if not v_autor or not public.tiene_permiso('cotizaciones.crear') then
      raise exception 'Solo quien registró la cotización puede subir su corrección.' using errcode = 'insufficient_privilege';
    end if;
    if old.estado = 'ANULADA' then
      raise exception 'Una cotización anulada no se puede corregir.';
    end if;
    if length(btrim(coalesce(new.motivo_correccion,''))) < 5 then
      raise exception 'Indica por qué corriges la cotización.';
    end if;
    if (to_jsonb(new) - v_campos_correccion) is distinct from (to_jsonb(old) - v_campos_correccion) then
      raise exception 'La corrección solo admite datos comerciales y el archivo; no cambia la identidad de la cotización.';
    end if;
    new.version := old.version + 1;
    new.estado := 'POR_REVISAR';
    new.observacion := null;
    new.revisado_por := null;
    new.revisado_en := null;
    return new;
  end if;

  if new.estado is distinct from old.estado or new.observacion is distinct from old.observacion then
    -- Ventas cancela la venta que se reabrió porque su OT pasó a otro comprador y
    -- se anuló: solo esa, y solo quien la registró (20261126988000).
    if not v_revisa and not (new.estado = 'ANULADA' and public.puede_cancelar_la_venta(old.id)) then
      raise exception 'No tienes permiso para aprobar ni rechazar la cotización.' using errcode = 'insufficient_privilege';
    end if;
    if new.estado in ('APROBADA','RECHAZADA') and old.estado <> 'POR_REVISAR' then
      raise exception 'Gerencia solo revisa una versión pendiente; Ventas debe subir una corrección primero.';
    end if;
    if new.estado = 'POR_REVISAR' then
      new.revisado_por := null;
      new.revisado_en := null;
    else
      new.revisado_por := public.usuario_actual();
      new.revisado_en := now();
    end if;
  else
    new.revisado_por := old.revisado_por;
    new.revisado_en := old.revisado_en;
  end if;

  v_cambia := (to_jsonb(new) - v_ignorar) is distinct from (to_jsonb(old) - v_ignorar);
  if v_cambia then
    raise exception 'Para corregir la cotización %, adjunta una nueva versión e indica el motivo.', old.numero;
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_cotizacion_pdf_revision() from public, anon, authenticated;

-- 3. La lista de cotizaciones trae la forma de pago --------------------------------
-- La columna nueva va al final: `create or replace view` no deja moverlas. Con su
-- `security_invoker`, que sin él la vista correría como su dueño.
create or replace view public.v_cotizaciones_pdf
with (security_invoker = on) as
select c.id,
       c.numero,
       c.estado::text as estado,
       c.observacion,
       c.cliente_id,
       cl.razon_social as cliente,
       c.tipo_carroceria_id,
       tc.nombre as carroceria,
       c.nombre_archivo,
       c.ruta_storage,
       c.tamano_bytes,
       c.creado_en,
       c.registrado_por,
       public.puesto_de(c.registrado_por) as registrado_por_nombre,
       c.revisado_en,
       public.puesto_de(c.revisado_por) as revisado_por_nombre,
       o.id as orden_id,
       o.numero as orden_numero,
       o.estado::text as orden_estado,
       (exists (select 1 from public.ordenes_trabajo t where t.cotizacion_pdf_id = c.id)
        or cardinality(ss.salieron) > 0) as tuvo_orden,
       c.version,
       c.mime_type,
       c.archivo_subido_en,
       c.monto_venta,
       c.moneda,
       public.codigo_interno_de_cotizacion(c.id) as codigo_interno,
       c.cantidad_unidades,
       oc.ordenes,
       jsonb_array_length(oc.ordenes) as ordenes_vigentes,
       greatest(c.cantidad_unidades - jsonb_array_length(oc.ordenes) - cardinality(ss.salieron), 0) as ordenes_faltantes,
       ss.salieron as ordenes_a_otro_comprador,
       public.unidades_que_salieron_de_la_cotizacion(c.id) as unidades_a_otro_comprador,
       public.venta_reabierta(c.id) as reabierta_por_ot_anulada,
       c.archivada_en,
       public.puesto_de(c.archivada_por) as archivada_por_nombre,
       c.motivo_archivo,
       c.forma_pago
  from public.cotizaciones_pdf c
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
  left join lateral (
    select ot.id, ot.numero, ot.estado
      from public.ordenes_trabajo ot
     where ot.cotizacion_pdf_id = c.id and ot.estado <> 'ANULADA'::public.estado_ot
     -- Con varias, la última: la misma OT del código que da `codigo_interno_de_cotizacion`.
     order by ot.creado_en desc, ot.numero desc
     limit 1
  ) o on true
  cross join lateral (select public.ordenes_de_cotizacion(c.id) as ordenes) oc
  cross join lateral (select public.ordenes_que_salieron_de_la_cotizacion(c.id, null) as salieron) ss;

-- 4. Lo que la OT dice de su cotización aprobada -----------------------------------
-- A quien ve la OT: qué cotización se aprobó, la versión que vale, cuándo y quién
-- la aprobó y cuántas unidades lleva. A quien además ve lo comercial: el precio,
-- la moneda, si incluye IGV y la forma de pago de esa versión. Si Ventas subió una
-- corrección, vale la última versión aprobada hasta que Gerencia apruebe la nueva,
-- y `estado_de_la_correccion` dice si la corrección espera (POR_REVISAR) o Gerencia
-- ya la rechazó (RECHAZADA); lo comercial que se da es el de la versión aprobada,
-- archivado al corregir (vacío si se archivó antes de esta migración).
-- La OT anulada ya no muestra su cotización, como hasta hoy.
-- `security definer` porque la planta no lee `cotizaciones_pdf`: por eso devuelve
-- solo estas columnas y mira adentro quién llama. En plpgsql y con `rows 1`: da
-- una fila o ninguna.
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
         c.cantidad_unidades::integer,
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
    left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
    -- Una fila por cotización, con la versión en que se confirmó: vale solo si
    -- es la de ahora.
    left join public.cotizaciones_pdf_igv i on i.cotizacion_id = c.id and i.version = c.version
    left join lateral (
      select v.version, v.rechazado_en, v.rechazado_por, v.monto_venta, v.moneda, v.incluye_igv, v.forma_pago
        from public.cotizaciones_pdf_versiones v
       where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
       order by v.version desc
       limit 1
    ) a on true
   where o.id = p_orden
     and o.estado <> 'ANULADA'
     and c.estado <> 'ANULADA'
     and (c.estado = 'APROBADA' or a.version is not null);
end;
$function$;

comment on function public.cotizacion_aprobada_de_la_ot(uuid) is
  'La cotización aprobada de una OT, para quien ve la OT: número, versión que vale, cuándo y quién la aprobó, unidades y si hay una corrección por revisar o rechazada. El precio, la moneda, el IGV y la forma de pago de la versión aprobada, solo a quien ve lo comercial (ve_lo_comercial_de_la_ot): a la planta le llegan vacíos. Una fila o ninguna (OT sin cotización, anulada, o que quien llama no ve). Migración 20261220100000.';

revoke all on function public.cotizacion_aprobada_de_la_ot(uuid) from public, anon;
grant execute on function public.cotizacion_aprobada_de_la_ot(uuid) to authenticated;
