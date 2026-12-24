-- =============================================================================
-- EL CONTROL DE COMPRAS CIERRA EL EXCEL
-- -----------------------------------------------------------------------------
-- Desde el lunes 28/12/2026 toda OC y OS sale del sistema y el CONTROL DE
-- FACTURAS en Excel se cierra (decisión del 23/12/2026). Al comparar el
-- Excel con el «Control de compras» faltaban tres cosas que Almacén sí anota ahí:
--
--   · Varias facturas en una orden. Una compra llega en dos o tres entregas, cada
--     una con su factura, y el control guardaba una sola. Ahora la orden lleva
--     hasta diez comprobantes; la fecha y quién recibió son los de la última que
--     llegó, y quitar una no los mueve.
--   · La compra de caja chica sin comprobante. El flete o el arenado que se paga
--     en efectivo no trae factura, y su fila se quedaba en «Pendientes» para
--     siempre. Almacén la marca «sin comprobante», queda quién y cuándo, y se
--     puede desmarcar. No va junto con un número.
--   · «Producto local o enviado», la columna del Excel: si la compra se trajo de
--     la ciudad o llegó por agencia.
--
-- `factura_numero` sigue siendo la primera factura: la leen las pantallas abiertas
-- antes de este cambio, y un CHECK la ata a la lista para que nunca digan cosas
-- distintas. La firma vieja de `anotar_documentos_recibidos` se queda por lo
-- mismo: no pisa lo que esa pantalla no enseña, y si la orden tiene varias
-- facturas y le cambian la que muestra, pide volver a cargarla.
--
-- Con varias facturas, «está en el sistema» ya no es sí o no: Contabilidad puede
-- haber registrado una y deber la otra. El control dice cuáles faltan
-- (`facturas_sin_registrar`), comparadas como las compara Adquisiciones.
--
-- El permiso no cambia: anota Almacén (`almacen.recibir`); leen los mismos.
-- Idempotente. `control_de_compras_almacen` se suelta antes de crearse porque
-- devuelve cuatro columnas más; no guarda datos.
-- =============================================================================

-- Si alguien cambió estas funciones a mano en producción, no se pisa: se dice.
do $$
declare
  v_f record;
begin
  for v_f in
    select p.oid::regprocedure::text as firma, p.proname as nombre, p.prosrc,
           md5(replace(p.prosrc, E'\r', '')) as huella
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('control_de_compras_almacen', 'anotar_documentos_recibidos')
  loop
    if v_f.huella not in ('e34ec0ba8baefea2649a5778f2893a81', 'f8c3428dc4d9fe64c79274d747c38c0c')
       and strpos(v_f.prosrc, 'sin_comprobante_en') = 0 then
      raise exception 'La función % no es la que conoce el repositorio (huella %): mira qué cambió antes de reemplazarla.', v_f.firma, v_f.huella;
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Lo que se guarda
-- -----------------------------------------------------------------------------
alter table public.recepcion_documentos_compra
  add column if not exists facturas text[] not null default '{}',
  add column if not exists sin_comprobante_en timestamptz,
  add column if not exists sin_comprobante_por uuid references public.usuarios(id),
  add column if not exists llegada text;

-- Lo ya anotado pasa a la lista antes de atarla a su primera factura. Sin mover
-- `actualizado_en`: es lo que la pantalla abierta devuelve al guardar, y se le
-- diría que otro cambió la fila cuando nadie la tocó.
alter table public.recepcion_documentos_compra disable trigger trg_timestamps;
update public.recepcion_documentos_compra
   set facturas = array[factura_numero]
 where factura_numero is not null and cardinality(facturas) = 0;
alter table public.recepcion_documentos_compra enable trigger trg_timestamps;

alter table public.recepcion_documentos_compra
  drop constraint if exists recepcion_documentos_compra_facturas,
  drop constraint if exists recepcion_documentos_compra_sin_comprobante,
  drop constraint if exists recepcion_documentos_compra_llegada;
alter table public.recepcion_documentos_compra
  add constraint recepcion_documentos_compra_facturas
    check (factura_numero is not distinct from facturas[1]
           and cardinality(facturas) <= 10 and array_position(facturas, null) is null),
  add constraint recepcion_documentos_compra_sin_comprobante
    check (sin_comprobante_en is null or cardinality(facturas) = 0),
  add constraint recepcion_documentos_compra_llegada
    check (llegada in ('LOCAL', 'ENVIADO'));

comment on column public.recepcion_documentos_compra.facturas is
  'Todos los comprobantes que llegaron con la orden, en el orden en que se anotaron (hasta 10). El primero es factura_numero.';
comment on column public.recepcion_documentos_compra.sin_comprobante_en is
  'Cuándo Almacén marcó la compra como de caja chica, sin comprobante. Vacío si no lo es. Quién, en sin_comprobante_por.';
comment on column public.recepcion_documentos_compra.llegada is
  '«Producto local o enviado» del CONTROL DE FACTURAS: LOCAL (se trajo de la ciudad) o ENVIADO (llegó por agencia). Vacío si no se anotó.';

-- -----------------------------------------------------------------------------
-- 2. Anotar lo que llegó, con varias facturas
--
-- Igual que antes: `p_mostrado` es cuándo cambió por última vez la fila que la
-- pantalla mostró, y si cambió después no se pisa lo que anotó la otra. Repetir
-- el mismo envío no cambia nada.
-- -----------------------------------------------------------------------------
create or replace function public.anotar_documentos_recibidos(
  p_orden_compra uuid,
  p_orden_servicio uuid,
  p_facturas text[],
  p_sin_comprobante boolean,
  p_guia text,
  p_llegada text,
  p_observacion text,
  p_mostrado timestamptz
)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo constant uuid := public.usuario_actual();
  v_facturas text[] := '{}';
  v_sin constant boolean := coalesce(p_sin_comprobante, false);
  v_guia text := nullif(upper(regexp_replace(btrim(coalesce(p_guia, '')), '\s+', ' ', 'g')), '');
  v_llegada text := nullif(upper(btrim(coalesce(p_llegada, ''))), '');
  v_observacion text := nullif(btrim(regexp_replace(coalesce(p_observacion, ''), '\s+', ' ', 'g')), '');
  v_escrita text;
  v_numero text;
  v_nombre text;
  v_fila public.recepcion_documentos_compra;
begin
  perform public.exigir_permiso('almacen.recibir');

  if (p_orden_compra is null) = (p_orden_servicio is null) then
    raise exception 'Elige una orden de compra o una orden de servicio.' using errcode = 'check_violation';
  end if;

  if p_orden_compra is not null then
    select public.nombre_de_oc(c.numero, c.referencia) into v_nombre
      from public.ordenes_compra_materiales c
     where c.id = p_orden_compra and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA');
    if not found then
      raise exception 'Esa orden de compra no existe, o está anulada o rechazada.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.ordenes_compra_materiales c where c.id = p_orden_compra and c.area_id is not null) then
      raise exception 'La % es de %: la recibe el área en su oficina, no pasa por Almacén.', v_nombre,
        (select a.nombre from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id where c.id = p_orden_compra)
        using errcode = 'check_violation';
    end if;
  else
    select coalesce(s.numero, 'La OS') into v_nombre
      from public.ordenes_servicio s
     where s.id = p_orden_servicio and s.anulado_en is null and s.estado <> 'ANULADA' and s.aprobacion <> 'RECHAZADA';
    if not found then
      raise exception 'Esa orden de servicio no existe, o está anulada o rechazada.' using errcode = 'check_violation';
    end if;
  end if;

  -- Cada comprobante como lo trae el proveedor (F001-123, E001-45, B002-9): la
  -- serie de cuatro y el número. El de papel lleva la serie en números
  -- (0001-123): también vale, con el número sin los ceros de adelante, como el
  -- electrónico. El que no se lee se nombra, para saber cuál es entre varios.
  foreach v_escrita in array coalesce(p_facturas, '{}'::text[]) loop
    v_escrita := nullif(upper(regexp_replace(btrim(coalesce(v_escrita, '')), '\s+', '', 'g')), '');
    continue when v_escrita is null;
    v_numero := public.normalizar_numero_factura(v_escrita);
    if v_numero is null and v_escrita ~ '^[0-9]{4}-[0-9]{1,10}$' then
      v_numero := split_part(v_escrita, '-', 1) || '-' || coalesce(nullif(ltrim(split_part(v_escrita, '-', 2), '0'), ''), '0');
    end if;
    if v_numero is null then
      raise exception 'Revisa «%»: escribe el comprobante como lo trae el proveedor, la serie de 4 y el número, por ejemplo F001-0123, o 0001-123 si es en papel.',
        left(v_escrita, 40) using errcode = 'check_violation';
    end if;
    -- El mismo número escrito dos veces es la misma factura.
    if v_numero <> all (v_facturas) then
      v_facturas := v_facturas || v_numero;
    end if;
  end loop;
  if cardinality(v_facturas) > 10 then
    raise exception 'Una orden lleva hasta 10 comprobantes y escribiste %.', cardinality(v_facturas) using errcode = 'check_violation';
  end if;
  if v_sin and cardinality(v_facturas) > 0 then
    raise exception 'La compra de caja chica va sin comprobante: borra el número o desmarca la casilla.' using errcode = 'check_violation';
  end if;
  if v_guia is not null and char_length(v_guia) not between 3 and 40 then
    raise exception 'La guía va con su serie y su número, de 3 a 40 caracteres, por ejemplo T001-0456.'
      using errcode = 'check_violation';
  end if;
  if v_llegada is not null and v_llegada not in ('LOCAL', 'ENVIADO') then
    raise exception 'Elige si el producto es local o enviado.' using errcode = 'check_violation';
  end if;
  if v_observacion is not null and char_length(v_observacion) > 500 then
    raise exception 'La observación de % pasa de 500 caracteres.', v_nombre using errcode = 'check_violation';
  end if;

  select * into v_fila from public.recepcion_documentos_compra r
   where r.orden_compra_id is not distinct from p_orden_compra
     and r.orden_servicio_id is not distinct from p_orden_servicio
   for update;

  if not found then
    if p_mostrado is not null then
      raise exception 'Lo recibido de % cambió después de que lo abriste. Mira lo de ahora y vuelve a anotarlo.', v_nombre
        using errcode = 'check_violation';
    end if;
    insert into public.recepcion_documentos_compra
      (orden_compra_id, orden_servicio_id,
       facturas, factura_numero, factura_recibida_en, factura_recibida_por,
       sin_comprobante_en, sin_comprobante_por,
       guia_numero, guia_recibida_en, guia_recibida_por, llegada, observacion, actualizado_por)
    values (p_orden_compra, p_orden_servicio,
            v_facturas, v_facturas[1],
            case when cardinality(v_facturas) > 0 then now() end, case when cardinality(v_facturas) > 0 then v_yo end,
            case when v_sin then now() end, case when v_sin then v_yo end,
            v_guia, case when v_guia is not null then now() end, case when v_guia is not null then v_yo end,
            v_llegada, v_observacion, v_yo)
    on conflict do nothing
    returning * into v_fila;
    if v_fila.id is not null then
      return v_fila.id;
    end if;
    -- Otra pantalla la creó en el mismo instante: abajo se mira si dice lo mismo.
    select * into v_fila from public.recepcion_documentos_compra r
     where r.orden_compra_id is not distinct from p_orden_compra
       and r.orden_servicio_id is not distinct from p_orden_servicio
     for update;
  end if;

  -- Lo mismo otra vez (la respuesta se perdió, o dos toques): ya está.
  if (v_fila.facturas, v_fila.sin_comprobante_en is not null, v_fila.guia_numero, v_fila.llegada, v_fila.observacion)
     is not distinct from (v_facturas, v_sin, v_guia, v_llegada, v_observacion) then
    return v_fila.id;
  end if;
  if p_mostrado is distinct from v_fila.actualizado_en then
    raise exception 'Lo recibido de % cambió después de que lo abriste: ahora dice % y guía %. Mira lo de ahora y vuelve a anotarlo.',
      v_nombre,
      case when v_fila.sin_comprobante_en is not null then 'caja chica, sin comprobante,'
           else 'factura ' || coalesce(nullif(array_to_string(v_fila.facturas, ' / '), ''), 'sin anotar') end,
      coalesce(v_fila.guia_numero, 'sin anotar')
      using errcode = 'check_violation';
  end if;

  -- La fecha y quién recibió cambian solo si llegó otro número: corregir la nota,
  -- o quitar una factura de la lista, no mueve cuándo llegaron las demás.
  update public.recepcion_documentos_compra r set
    facturas = v_facturas,
    factura_numero = v_facturas[1],
    factura_recibida_en = case when cardinality(v_facturas) = 0 then null
                               when v_facturas <@ v_fila.facturas then r.factura_recibida_en
                               else now() end,
    factura_recibida_por = case when cardinality(v_facturas) = 0 then null
                                when v_facturas <@ v_fila.facturas then r.factura_recibida_por
                                else v_yo end,
    sin_comprobante_en = case when v_sin then coalesce(r.sin_comprobante_en, now()) end,
    sin_comprobante_por = case when not v_sin then null
                               when r.sin_comprobante_en is not null then r.sin_comprobante_por
                               else v_yo end,
    guia_numero = v_guia,
    guia_recibida_en = case when v_guia is null then null
                            when v_guia is distinct from v_fila.guia_numero then now()
                            else r.guia_recibida_en end,
    guia_recibida_por = case when v_guia is null then null
                             when v_guia is distinct from v_fila.guia_numero then v_yo
                             else r.guia_recibida_por end,
    llegada = v_llegada,
    observacion = v_observacion,
    actualizado_por = v_yo
   where r.id = v_fila.id;

  return v_fila.id;
end;
$$;

comment on function public.anotar_documentos_recibidos(uuid, uuid, text[], boolean, text, text, text, timestamptz) is
  'Almacén anota lo que llegó de una OC u OS: hasta 10 comprobantes, o que es de caja chica sin comprobante, la guía, si es local o enviado y la nota. p_mostrado es cuándo cambió la fila que se mostró (recepcion_actualizada_en): si cambió después, no se pisa.';

revoke all on function public.anotar_documentos_recibidos(uuid, uuid, text[], boolean, text, text, text, timestamptz) from public, anon;
grant execute on function public.anotar_documentos_recibidos(uuid, uuid, text[], boolean, text, text, text, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- La firma de antes, para la pantalla que se abrió antes de este cambio. Esa
-- pantalla enseña solo la primera factura y no sabe de la caja chica ni de cómo
-- llegó: lo que no enseña no se toca. Si la orden tiene varias facturas y le
-- cambian o le borran la que muestra, no se adivina qué hacer con las demás: se
-- pide volver a cargarla.
-- -----------------------------------------------------------------------------
create or replace function public.anotar_documentos_recibidos(
  p_orden_compra uuid,
  p_orden_servicio uuid,
  p_factura text,
  p_guia text,
  p_observacion text,
  p_mostrado timestamptz
)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_escrita text := nullif(upper(regexp_replace(btrim(coalesce(p_factura, '')), '\s+', '', 'g')), '');
  v_fila public.recepcion_documentos_compra;
begin
  perform public.exigir_permiso('almacen.recibir');
  select * into v_fila from public.recepcion_documentos_compra r
   where r.orden_compra_id is not distinct from p_orden_compra
     and r.orden_servicio_id is not distinct from p_orden_servicio;
  v_escrita := coalesce(public.normalizar_numero_factura(v_escrita), v_escrita);
  if cardinality(v_fila.facturas) > 1 and v_escrita is distinct from v_fila.factura_numero then
    raise exception 'Esta orden tiene % facturas anotadas y tu pantalla, de antes de la última actualización, muestra solo la primera. Vuelve a cargarla para corregirlas.',
      cardinality(v_fila.facturas) using errcode = 'check_violation';
  end if;
  return public.anotar_documentos_recibidos(
    p_orden_compra, p_orden_servicio,
    case when v_escrita is null then '{}'::text[]
         when v_escrita = v_fila.factura_numero then v_fila.facturas
         else array[v_escrita] end,
    v_escrita is null and v_fila.sin_comprobante_en is not null,
    p_guia, v_fila.llegada, p_observacion, p_mostrado);
end;
$$;

revoke all on function public.anotar_documentos_recibidos(uuid, uuid, text, text, text, timestamptz) from public, anon;
grant execute on function public.anotar_documentos_recibidos(uuid, uuid, text, text, text, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. El control: lo de siempre y, al final, todas las facturas, la caja chica sin
-- comprobante, si fue local o enviado y qué facturas no están en el sistema.
-- -----------------------------------------------------------------------------
drop function if exists public.control_de_compras_almacen(date, date);
create function public.control_de_compras_almacen(p_desde date, p_hasta date)
returns table (
  tipo text,
  id uuid,
  numero text,
  referencia text,
  fecha date,
  descripcion text,
  proveedor text,
  destino text,
  moneda text,
  total numeric,
  peso_kg numeric,
  aprobacion text,
  material text,
  material_en timestamptz,
  factura_numero text,
  factura_recibida_en timestamptz,
  guia_numero text,
  guia_recibida_en timestamptz,
  observacion text,
  recibio text,
  recepcion_actualizada_en timestamptz,
  comprobante_registrado text,
  facturas text[],
  sin_comprobante_en timestamptz,
  llegada text,
  facturas_sin_registrar text[]
)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  -- Sin sesión es una conexión directa a la base (una migración, una consulta
  -- de mantenimiento), como en `exigir_permiso`; `anon` no la ejecuta.
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('almacen.ver') or public.tiene_permiso('adquisiciones.ver')
              or public.tiene_permiso('tesoreria.ver_documentos')) then
    raise exception 'No tienes permiso para ver el control de compras de Almacén.' using errcode = 'insufficient_privilege';
  end if;

  return query
  select 'OC'::text, c.id, c.numero, c.referencia,
         (c.creado_en at time zone 'America/Lima')::date,
         d.descripcion,
         c.proveedor,
         coalesce(nullif(c.codigo_interno, ''), rq.codigos, rv.ordenes, 'STOCK'),
         c.moneda,
         public.total_orden_compra(c.id),
         pr.peso_kg,
         c.aprobacion,
         case when c.aprobacion = 'POR_APROBAR' then 'POR_APROBAR'
              when ln.lineas > 0 and ln.completas = ln.lineas and ln.ultimo is null then 'NO_LLEGO'
              when ln.lineas > 0 and ln.completas = ln.lineas
                   and exists (select 1 from public.orden_compra_material_detalles y where y.orden_compra_id = c.id and y.no_llega > 0) then 'CERRADA'
              when ln.lineas > 0 and ln.completas = ln.lineas then 'LLEGO'
              when ln.alguna then 'PARCIAL'
              when ig.pendiente then 'POR_VALIDAR'
              -- Observar no borra que se dejó: lo observado va antes que «dejada».
              when ig.observado then 'OBSERVADO'
              when c.entregado_almacen_en is not null then 'POR_VALIDAR'
              else 'EN_CAMINO' end,
         case when ln.lineas > 0 and ln.completas = ln.lineas then ln.ultimo end,
         r.factura_numero, r.factura_recibida_en, r.guia_numero, r.guia_recibida_en, r.observacion,
         nullif(btrim(split_part(coalesce(u.nombres, ''), ' ', 1) || ' ' || split_part(coalesce(u.apellidos, ''), ' ', 1)), ''),
         r.actualizado_en,
         cp.numeros,
         coalesce(r.facturas, '{}'::text[]), r.sin_comprobante_en, r.llegada,
         -- Las que anotó Almacén y no están entre las registradas: el mismo número
         -- aunque uno lleve ceros o espacios (`clave_numero_comprobante`).
         (select coalesce(array_agg(x.numero order by x.orden), '{}'::text[])
            from unnest(r.facturas) with ordinality x(numero, orden)
           where public.clave_numero_comprobante(x.numero) <> all (coalesce(cp.claves, '{}'::text[])))
    from public.ordenes_compra_materiales c
    left join public.recepcion_documentos_compra r on r.orden_compra_id = c.id
    left join public.usuarios u on u.id = coalesce(r.factura_recibida_por, r.sin_comprobante_por, r.guia_recibida_por, r.actualizado_por)
    left join public.programacion_recojo pr on pr.orden_compra_id = c.id
    left join lateral (
      -- Una descripción por línea de la OC, aunque la línea atienda varios RQ.
      select left(string_agg(coalesce(m.descripcion, l.descripcion, 'Material sin nombre'), ' · '
                             order by coalesce(m.descripcion, l.descripcion)), 400) as descripcion
        from public.orden_compra_material_detalles x
        left join public.materiales m on m.id = x.material_id
        left join lateral (
          select rl.descripcion from public.requerimiento_lineas rl
           where rl.orden_compra_detalle_id = x.id and rl.descripcion is not null
           order by rl.descripcion limit 1
        ) l on true
       where x.orden_compra_id = c.id
    ) d on true
    -- Cada línea, con lo que entró por ella (ingreso verificado o recepción
    -- directa) menos lo devuelto al proveedor.
    left join lateral (
      select count(*) as lineas,
             -- Lo devuelto sin reposición (con nota de crédito) ya no va a llegar:
             -- cuenta como cerrado, como en la validación del ingreso.
             count(*) filter (where k.neto + k.sin_reponer >= x.cantidad) as completas,
             coalesce(bool_or(k.neto > 0), false) as alguna,
             (select max(m.registrado_en) from public.movimientos_materiales m
               join public.orden_compra_material_detalles y on y.id = m.orden_compra_detalle_id
              where y.orden_compra_id = c.id and m.tipo = 'INGRESO') as ultimo
        from public.orden_compra_material_detalles x
        cross join lateral public.cuenta_de_la_linea_de_compra(x.id) k
       where x.orden_compra_id = c.id
    ) ln on true
    -- El código interno de los RQ que atiende (PLANTA es el suyo: va a planta).
    left join lateral (
      select string_agg(distinct q.codigo_interno, ', ') as codigos
        from public.requerimiento_lineas l
        join public.requerimientos q on q.id = l.requerimiento_id
       where l.orden_compra_id = c.id and nullif(q.codigo_interno, '') is not null
    ) rq on true
    -- El RQ de antes iba por OT.
    left join lateral (
      select string_agg(distinct o.numero, ', ') as ordenes
        from public.requerimientos_materiales rm
        join public.ordenes_trabajo o on o.id = rm.orden_id
       where rm.id = c.requerimiento_id
          or rm.id in (select x.requerimiento_id from public.orden_compra_material_detalles x where x.orden_compra_id = c.id)
    ) rv on true
    left join lateral (
      select coalesce(bool_or(i.estado = 'PENDIENTE'), false) as pendiente,
             coalesce(bool_or(i.estado = 'OBSERVADO'), false) as observado
        from public.ingresos_pendientes_almacen i where i.orden_compra_id = c.id
    ) ig on true
    -- El comprobante registrado de la OC: ligado, anexado o el suyo propio,
    -- como lo cuenta Adquisiciones.
    left join lateral (
      select string_agg(distinct a.numero_documento, ', ') as numeros,
             array_agg(public.clave_numero_comprobante(a.numero_documento))
               filter (where public.clave_numero_comprobante(a.numero_documento) is not null) as claves
        from public.facturas_de_la_compra(c.id) f
        join public.adquisiciones a on a.id = f.adquisicion_id
    ) cp on true
   where c.anulada_en is null
     and c.area_id is null  -- la OC de un área la recibe el área (20261204800000)
     and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and (p_desde is null or (c.creado_en at time zone 'America/Lima')::date >= p_desde)
     and (p_hasta is null or (c.creado_en at time zone 'America/Lima')::date <= p_hasta)

  union all

  select 'OS'::text, s.id, s.numero, s.referencia,
         (s.creado_en at time zone 'America/Lima')::date,
         left(s.descripcion, 400),
         s.proveedor,
         coalesce(nullif(s.codigo_interno, ''), o.numero, ar.nombre, 'PLANTA'),
         s.moneda,
         round(s.monto * 1.18, 2),
         null::numeric,
         s.aprobacion,
         case when s.aprobacion = 'POR_APROBAR' then 'POR_APROBAR' else 'NO_APLICA' end,
         null::timestamptz,
         r.factura_numero, r.factura_recibida_en, r.guia_numero, r.guia_recibida_en, r.observacion,
         nullif(btrim(split_part(coalesce(u.nombres, ''), ' ', 1) || ' ' || split_part(coalesce(u.apellidos, ''), ' ', 1)), ''),
         r.actualizado_en,
         cp.numeros,
         coalesce(r.facturas, '{}'::text[]), r.sin_comprobante_en, r.llegada,
         -- Las que anotó Almacén y no están entre las registradas: el mismo número
         -- aunque uno lleve ceros o espacios (`clave_numero_comprobante`).
         (select coalesce(array_agg(x.numero order by x.orden), '{}'::text[])
            from unnest(r.facturas) with ordinality x(numero, orden)
           where public.clave_numero_comprobante(x.numero) <> all (coalesce(cp.claves, '{}'::text[])))
    from public.ordenes_servicio s
    left join public.recepcion_documentos_compra r on r.orden_servicio_id = s.id
    left join public.usuarios u on u.id = coalesce(r.factura_recibida_por, r.sin_comprobante_por, r.guia_recibida_por, r.actualizado_por)
    left join public.ordenes_trabajo o on o.id = s.orden_id
    left join public.areas ar on ar.id = s.area_id
    -- El comprobante que se adjuntó a la OS (Logística o Tesorería).
    left join lateral (
      select string_agg(distinct x.numero, ', ') as numeros,
             array_agg(public.clave_numero_comprobante(x.numero))
               filter (where public.clave_numero_comprobante(x.numero) is not null) as claves
        from public.documentos_orden_servicio x
       where x.orden_servicio_id = s.id and x.anulado_en is null and x.tipo in ('FACTURA', 'BOLETA', 'RECIBO')
    ) cp on true
   where s.anulado_en is null
     and s.estado <> 'ANULADA'
     and s.aprobacion <> 'RECHAZADA'
     and (p_desde is null or (s.creado_en at time zone 'America/Lima')::date >= p_desde)
     and (p_hasta is null or (s.creado_en at time zone 'America/Lima')::date <= p_hasta);
end;
$$;

comment on function public.control_de_compras_almacen(date, date) is
  'El CONTROL DE FACTURAS de Almacén: cada OC y OS no rechazada ni anulada, del día de su emisión (Lima), con lo que Almacén recibió. numero y referencia van aparte: la pantalla nombra la OC con nombreDeOc. material: POR_APROBAR, EN_CAMINO, POR_VALIDAR, OBSERVADO, PARCIAL, LLEGO o NO_APLICA (la OS). facturas trae todas; factura_numero es la primera. sin_comprobante_en dice que es de caja chica, sin comprobante. llegada: LOCAL, ENVIADO o vacío. facturas_sin_registrar: las que anotó Almacén y no están entre las de comprobante_registrado. recepcion_actualizada_en es lo que la pantalla devuelve a anotar_documentos_recibidos. Sin el estado del pago, que es de trazabilidad_de_compras.';

revoke all on function public.control_de_compras_almacen(date, date) from public, anon;
grant execute on function public.control_de_compras_almacen(date, date) to authenticated;
