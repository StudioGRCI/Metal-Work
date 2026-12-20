-- =============================================================================
-- CONTABILIDAD FACTURA SIN ESPERAR A QUE ADMINISTRACIÓN CARGUE LA OT
-- (entrega 6A del plan «áreas conectadas pero independientes», aprobado por DKS
-- con las recomendaciones el 2026-12-16; decisión 1)
-- -----------------------------------------------------------------------------
-- La factura de venta cuelga del código interno de la unidad (migraciones
-- 20261015124000 y 20261126998000), y ese código lo pone Administración al
-- cargar la OT. Cuando la empresa emitía la factura en SUNAT antes —el
-- adelanto, la inicial—, Contabilidad no podía registrarla: «La cotización …
-- todavía no tiene código interno: lo pone Administración al cargar la OT».
-- La factura quedaba fuera del sistema y Tesorería no la tenía por cobrar.
--
-- Regla 2, `CODIGO_INTERNO_PARA_FACTURAR`, pasa a «Avisa». Contabilidad
-- registra la factura contra la cotización que Gerencia aprobó, de una unidad o
-- de toda la cotización, aunque falte su OT. La factura entra sin código, con
-- su unidad, y Tesorería ya la tiene por cobrar. A Administración le queda el
-- pendiente. Cuando carga la OT de esa unidad, o le da su código, la factura lo
-- toma sola, una sola vez, se cierra el pendiente y Contabilidad recibe el
-- aviso. Sin motivo escrito: la factura sin código ya dice qué falta.
--
-- Lo que sigue frenando no cambia: la cotización tiene que estar aprobada (es
-- la firma de Gerencia), la que está en corrección no se factura, la unidad que
-- pasó a otro comprador ya no se factura aquí, y la OT que se quedó sin código
-- espera a que Administración se lo devuelva. Con la regla de vuelta en
-- «Frena», todo vuelve a lo de antes.
--
-- Quién ve qué no cambia: Contabilidad (`contabilidad.facturar`) registra la
-- factura, Administración (`ordenes.crear`) carga la OT, Tesorería cobra y
-- Gerencia consulta.
-- =============================================================================

-- 0. La guarda: las funciones que se reescriben son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "registrar_factura_venta_de_unidad/11": "fb82ab6aa5c25967d25636dd90dda237",
    "fn_factura_venta_guardia/0": "cee7d41aaecdadbc708497ab4dece202",
    "fn_factura_venta_unidades_guardia/0": "0d5e42b7186f860dc6b716f3e05018c9",
    "registrar_cobro_factura/9": "6f0cc162fbd145dca632a36af1fda8d2",
    "unidades_libres_ya_facturadas/1": "15e9d269cd056685850a3506e20ca45e"
  }';
  f record;
begin
  for f in select p.proname || '/' || p.pronargs as clave, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas)) loop
    -- Volver a correr la migración encuentra su propio texto, que lleva esta marca.
    if f.huella <> conocidas->>f.clave and f.prosrc not like '%factura-antes-de-la-ot-2026-12-19%' then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
        f.clave, f.huella;
    end if;
  end loop;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas))) <> 5 then
    raise exception 'Faltan funciones de la facturación de venta: esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. La factura puede nacer sin código ---------------------------------------------------------------
-- El código de cada unidad sigue saliendo de su OT; la factura de antes de la
-- OT lo tiene vacío hasta que Administración la carga. `v_facturas_venta_por_unidad`
-- ya lee el código de hoy de la unidad (`codigo_de_la_unidad_de_cotizacion`).
alter table public.facturas_venta alter column codigo_interno drop not null;
alter table public.facturas_venta_unidades alter column codigo_interno drop not null;

comment on column public.facturas_venta.codigo_interno is
  'El código interno de la unidad (el de la primera, en la factura por toda la cotización) cuando se registró. Vacío si Contabilidad la registró antes de que Administración cargara la OT (regla 2 de «Entre áreas», migración 20261229600000): lo toma una sola vez, al cargarse la OT.';
comment on column public.facturas_venta_unidades.codigo_interno is
  'El código interno de esa unidad cuando se registró la factura. Vacío si se facturó antes de su OT (regla 2): lo toma una sola vez, cuando Administración carga la OT de esa unidad o le da su código.';

-- 2. Las guardias dejan pasar el código que llega una vez, y nada más -------------------------------
CREATE OR REPLACE FUNCTION public.fn_factura_venta_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- factura-antes-de-la-ot-2026-12-19
declare
  v_cambian constant text[] := array['anulada_por', 'anulada_en', 'motivo_anulacion', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Una factura no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulada_en is not null then
    raise exception 'La factura % está anulada: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  -- Regla 2 de «Entre áreas»: la factura registrada antes de su OT toma su
  -- código una sola vez, cuando Administración la carga
  -- (`facturas_venta_toman_su_codigo`). Nada más cambia con él.
  if old.codigo_interno is null and new.codigo_interno is not null
     and coalesce(current_setting('metalwork.factura_toma_su_codigo', true), '') = old.id::text
     -- La marca vale solo dentro de una función dueña: la sesión de la gente no la usa aunque la ponga.
     and current_user not in ('authenticated', 'anon', 'service_role')
     and (to_jsonb(new) - v_cambian - 'codigo_interno') is not distinct from (to_jsonb(old) - v_cambian - 'codigo_interno') then
    return new;
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian) then
    raise exception 'Lo que dice la factura no se corrige: anúlala con su motivo y regístrala de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_factura_venta_unidades_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- factura-antes-de-la-ot-2026-12-19
begin
  if tg_op = 'DELETE' then
    raise exception 'El reparto de una factura no se borra: la factura se anula con su motivo.' using errcode = 'check_violation';
  end if;
  -- Regla 2: la unidad facturada antes de su OT toma su código una sola vez.
  if old.codigo_interno is null and new.codigo_interno is not null
     and coalesce(current_setting('metalwork.factura_toma_su_codigo', true), '') = old.factura_id::text
     and current_user not in ('authenticated', 'anon', 'service_role')
     and (to_jsonb(new) - 'actualizado_en' - 'codigo_interno') is not distinct from (to_jsonb(old) - 'actualizado_en' - 'codigo_interno') then
    return new;
  end if;
  if (to_jsonb(new) - 'actualizado_en') is distinct from (to_jsonb(old) - 'actualizado_en') then
    raise exception 'El reparto de una factura no se corrige: anula la factura con su motivo y regístrala de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;


-- 3. Contabilidad registra la factura aunque falte la OT --------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_factura_venta_de_unidad(p_id uuid, p_cotizacion uuid, p_numero text, p_fecha_emision date, p_fecha_vencimiento date, p_moneda text, p_total numeric, p_concepto text, p_ruta text, p_nombre_archivo text, p_unidad integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- factura-antes-de-la-ot-2026-12-19
declare
  v_yo       uuid := public.usuario_actual();
  v_hoy      date := (now() at time zone 'America/Lima')::date;
  v_cot      public.cotizaciones_pdf%rowtype;
  v_unidades integer;
  v_unidad   integer := p_unidad;
  v_codigo   text;
  v_codigos  text[];
  v_con_ot   integer;
  v_numero   text := public.normalizar_numero_factura(p_numero);
  v_obj      storage.objects%rowtype;
  v_cli      text;
  v_otra     text;
  v_concepto text := nullif(btrim(coalesce(p_concepto, '')), '');
  v_ot_sin   text;
  -- Regla 2 de «Entre áreas»: se factura antes de que Administración cargue la OT.
  v_sin_ot   boolean := false;
begin
  perform public.exigir_permiso('contabilidad.facturar');
  if p_id is null then raise exception 'Vuelve a abrir el formulario de la factura.' using errcode = 'check_violation'; end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.facturas_venta where id = p_id) then
    if exists (select 1 from public.facturas_venta
               where id = p_id and ruta_storage = p_ruta and registrado_por = public.usuario_actual()) then
      return p_id;
    end if;
    raise exception 'Esta factura ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  select * into v_cot from public.cotizaciones_pdf where id = p_cotizacion for share;
  if not found then raise exception 'Esa cotización no existe.' using errcode = 'check_violation'; end if;
  if v_cot.estado::text = 'ANULADA' or not public.cotizacion_fue_aprobada(p_cotizacion) then
    raise exception 'La cotización % no está aprobada por Gerencia: no se factura.', v_cot.numero using errcode = 'check_violation';
  end if;

  -- De qué unidad es. Con una sola unidad no hay nada que elegir.
  v_unidades := v_cot.cantidad_unidades;
  if v_unidades = 1 and coalesce(v_unidad, 0) = 0 then v_unidad := 1; end if;
  if v_unidad is null then
    raise exception 'La cotización % es de % unidades: elige de cuál es la factura, o toda la cotización.', v_cot.numero, v_unidades
      using errcode = 'check_violation';
  end if;
  if v_unidad < 0 or v_unidad > v_unidades then
    raise exception 'La cotización % tiene %: la unidad % no existe.', v_cot.numero,
      case when v_unidades = 1 then 'una sola unidad' else v_unidades || ' unidades' end, v_unidad
      using errcode = 'check_violation';
  end if;
  -- El código de cada unidad: el de su OT vigente.
  select array_agg(x.codigo order by k.unidad), count(x.codigo)::integer
    into v_codigos, v_con_ot
    from generate_series(1, v_unidades) as k(unidad)
    left join lateral (
      select public.normalizar_codigo_interno(u.codigo_interno) as codigo
        from public.ordenes_trabajo o
        join public.unidades u on u.id = o.unidad_id
       where o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA'
         and coalesce(o.numero_de_unidad, 1) = k.unidad
         and public.normalizar_codigo_interno(u.codigo_interno) is not null
       order by o.creado_en desc
       limit 1) x on true;
  if v_unidad >= 1 then
    v_codigo := v_codigos[v_unidad];
    -- La unidad cuya OT pasó a otro comprador ya no se factura aquí: decía «todavía
    -- no tiene su OT … la carga Administración», y nadie la iba a cargar.
    if v_codigo is null and exists (
         select 1 from jsonb_array_elements(public.unidades_que_salieron_de_la_cotizacion(p_cotizacion)) e
          where (e->>'unidad')::integer = v_unidad) then
      raise exception 'La unidad % de la cotización % pasó a otro comprador con su OT: ya no se factura en esta cotización.', v_unidad, v_cot.numero
        using errcode = 'check_violation';
    end if;
    -- Tiene su OT, pero su unidad se quedó sin código: no es que falte cargarla.
    if v_codigo is null then
      select o.numero into v_ot_sin from public.ordenes_trabajo o
       where o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA' and coalesce(o.numero_de_unidad, 1) = v_unidad
       order by o.creado_en desc limit 1;
      if v_ot_sin is not null then
        raise exception 'La OT % de la cotización % se quedó sin código interno: Administración se lo vuelve a dar con «Editar OT», y entonces se factura.', v_ot_sin, v_cot.numero
          using errcode = 'check_violation';
      end if;
    end if;
    -- Regla 2 de «Entre áreas»: sin su OT todavía, Contabilidad la factura igual
    -- contra la cotización aprobada; la factura toma su código cuando
    -- Administración carga la OT. Con la regla en «Frena», como antes.
    if v_codigo is null then
      v_sin_ot := public.entre_areas_deja_seguir('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', p_id,
        'Factura ' || coalesce(v_numero, 'sin número') || ' · cotización ' || v_cot.numero, null, null,
        'Se registró antes de la OT' || case when v_unidades > 1 then ' de la unidad ' || v_unidad else '' end || '.');
    end if;
    if v_codigo is null and v_unidades = 1 and not v_sin_ot then
      raise exception 'La cotización % todavía no tiene código interno: lo pone Administración al cargar la OT.', v_cot.numero
        using errcode = 'check_violation';
    end if;
    if v_codigo is null and not v_sin_ot then
      raise exception 'La unidad % de la cotización % todavía no tiene su OT con código interno: la carga Administración.', v_unidad, v_cot.numero
        using errcode = 'check_violation';
    end if;
  else
    -- Toda la cotización: se reparte entre todas, así que todas tienen que tener su código.
    if v_con_ot < v_unidades and jsonb_array_length(public.unidades_que_salieron_de_la_cotizacion(p_cotizacion)) > 0 then
      raise exception 'De la cotización % ya pasaron unidades a otro comprador: factura por separado cada unidad que sigue en la venta.', v_cot.numero
        using errcode = 'check_violation';
    end if;
    if v_con_ot < v_unidades then
      v_sin_ot := public.entre_areas_deja_seguir('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', p_id,
        'Factura ' || coalesce(v_numero, 'sin número') || ' · cotización ' || v_cot.numero, null, null,
        'Se registró por toda la cotización con ' || (v_unidades - v_con_ot) || ' de sus ' || v_unidades || ' OT por cargar.');
    end if;
    -- Como con una unidad sola: la OT que ya está y se quedó sin código no es una OT por
    -- cargar, y su parte no se factura hasta que Administración le devuelva el código.
    -- Solo cuando la regla deja seguir: en «Frena» el mensaje es el de antes.
    if v_sin_ot then
      select o.numero into v_ot_sin from public.ordenes_trabajo o
       where o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA'
         and v_codigos[coalesce(o.numero_de_unidad, 1)] is null
       order by o.creado_en desc limit 1;
      if v_ot_sin is not null then
        raise exception 'La OT % de la cotización % se quedó sin código interno: Administración se lo vuelve a dar con «Editar OT», y entonces se factura.', v_ot_sin, v_cot.numero
          using errcode = 'check_violation';
      end if;
    end if;
    if v_con_ot < v_unidades and not v_sin_ot then
      raise exception 'La cotización % tiene % de sus % OT con código interno: la factura de toda la cotización se registra cuando estén todas. Mientras tanto se factura cada unidad que ya lo tiene.',
        v_cot.numero, v_con_ot, v_unidades using errcode = 'check_violation';
    end if;
    v_codigo := v_codigos[1];
  end if;

  if v_numero is null then
    raise exception 'Escribe el número de la factura como sale en SUNAT: la serie, un guion y el número (E001-626).' using errcode = 'check_violation';
  end if;
  select case when (select count(*) from public.facturas_venta_unidades x where x.factura_id = fv.id) > 1
              then 'la cotización ' || fv.cotizacion_numero || ', por todas sus unidades'
              else coalesce('el código ' || coalesce(
                     public.codigo_de_la_unidad_de_cotizacion(fv.cotizacion_pdf_id,
                       (select x.numero_de_unidad::integer from public.facturas_venta_unidades x where x.factura_id = fv.id limit 1)),
                     fv.codigo_interno), 'la cotización ' || fv.cotizacion_numero || ', antes de su OT') end
    into v_otra from public.facturas_venta fv where fv.numero = v_numero and fv.anulada_en is null;
  if found then
    raise exception 'La factura % ya está registrada en %.', v_numero, v_otra using errcode = 'unique_violation';
  end if;
  if p_fecha_emision is null or p_fecha_emision > v_hoy or p_fecha_emision < v_hoy - 730 then
    raise exception 'Elige la fecha de emisión de la factura: de hoy hacia atrás.' using errcode = 'check_violation';
  end if;
  if p_fecha_vencimiento is null or p_fecha_vencimiento < p_fecha_emision or p_fecha_vencimiento > p_fecha_emision + 730 then
    raise exception 'El vencimiento va desde la fecha de emisión hasta dos años después.' using errcode = 'check_violation';
  end if;
  if p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Elige la moneda de la factura: soles o dólares.' using errcode = 'check_violation';
  end if;
  if p_total is null or p_total <= 0 or p_total > 999999999 or p_total <> round(p_total, 2) then
    raise exception 'Escribe el total de la factura, con IGV, en dos decimales.' using errcode = 'check_violation';
  end if;
  if v_unidad = 0 and p_total < v_unidades * 0.01 then
    raise exception 'El total no alcanza para repartirlo entre las % unidades de la cotización.', v_unidades using errcode = 'check_violation';
  end if;
  if v_concepto is not null and char_length(v_concepto) not between 2 and 200 then
    raise exception 'El concepto va de 2 a 200 caracteres (por ejemplo, «Inicial 50 %%»).' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('facturas-venta', p_ruta, p_id, array['application/pdf']);

  select razon_social into v_cli from public.clientes where id = v_cot.cliente_id;
  -- Esta factura trae dicho su reparto: el disparador no le pone la parte por omisión.
  perform set_config('metalwork.factura_con_su_reparto', p_id::text, true);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero,
                                     fecha_emision, fecha_vencimiento, moneda, total, concepto, ruta_storage,
                                     nombre_archivo, tamano_bytes, registrado_por)
  values (p_id, v_codigo, p_cotizacion, v_cot.numero, v_cot.cliente_id, coalesce(v_cli, 'Cliente sin registrar'), v_numero,
          p_fecha_emision, p_fecha_vencimiento, p_moneda, p_total, v_concepto, p_ruta,
          left(coalesce(nullif(btrim(p_nombre_archivo), ''), v_numero || '.pdf'), 200),
          (v_obj.metadata->>'size')::integer, v_yo);

  -- El reparto se anota aquí y no se recalcula después.
  if v_unidad >= 1 then
    insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
    values (p_id, v_unidad, v_unidades, v_codigo, p_total);
  else
    insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
    select p_id, k, v_unidades, v_codigos[k], public.parte_de_unidad(p_total, v_unidades, k)
      from generate_series(1, v_unidades) k;
  end if;

  perform public.notificar_a_permiso('tesoreria.registrar_cobros', 'Factura por cobrar: ' || v_numero,
    coalesce(v_cli, 'Cliente sin registrar') || ' · '
      || case when v_unidad = 0 then 'toda la cotización ' || v_cot.numero || ', ' || v_unidades || ' unidades'
                || case when v_con_ot < v_unidades then ', ' || (v_unidades - v_con_ot) || ' todavía sin OT' else '' end
              when v_codigo is null then 'cotización ' || v_cot.numero
                || case when v_unidades > 1 then ', unidad ' || v_unidad || ' de ' || v_unidades else '' end
                || ', todavía sin OT ni código interno'
              when v_unidades > 1 then 'código ' || v_codigo || ', unidad ' || v_unidad || ' de ' || v_unidades
              else 'código ' || v_codigo end
      || ' · ' || case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(p_total, 'FM999G999G990D00'),
    '/tesoreria/por-cobrar#' || p_id, 'facturas_venta', p_id, v_yo);
  return p_id;
end;
$function$;

comment on function public.registrar_factura_venta_de_unidad(uuid, uuid, text, date, date, text, numeric, text, text, text, integer) is
  'Contabilidad registra la factura de venta de una unidad de la cotización (p_unidad = 1, 2, 3…) o de toda la cotización (p_unidad = 0), que se reparte en partes iguales entre sus unidades. Con la regla 2 de «Entre áreas» en «Avisa», también antes de que Administración cargue la OT: la factura entra sin código y lo toma al cargarse. Pide contabilidad.facturar. Migraciones 20261126998000, 20261127010000 y 20261229600000.';
revoke all on function public.registrar_factura_venta_de_unidad(uuid, uuid, text, date, date, text, numeric, text, text, text, integer) from public, anon;
grant execute on function public.registrar_factura_venta_de_unidad(uuid, uuid, text, date, date, text, numeric, text, text, text, integer) to authenticated;

-- 4. Al cargar la OT, la factura toma su código ------------------------------------------------------
-- Una vez por unidad: la que ya lo tiene no cambia (su guardia lo impide), y
-- la anulada no lo toma. El código es el de la OT vigente de esa unidad de la
-- cotización, como al registrar la factura. Cuando todas sus unidades lo
-- tienen, se cierra su pendiente y Contabilidad, que la registró, recibe el aviso.
create or replace function public.facturas_venta_toman_su_codigo(p_cotizacion uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
-- factura-antes-de-la-ot-2026-12-19
declare
  r          record;
  v_codigo   text;
  v_tomaron  integer := 0;
  v_cerrados integer;
begin
  if p_cotizacion is null then
    return 0;
  end if;
  for r in
    select p.id, p.factura_id, p.numero_de_unidad
      from public.facturas_venta_unidades p
      join public.facturas_venta f on f.id = p.factura_id
     where f.cotizacion_pdf_id = p_cotizacion and f.anulada_en is null and p.codigo_interno is null
     order by p.factura_id, p.numero_de_unidad
       for update of p
  loop
    select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA'
       and coalesce(o.numero_de_unidad, 1) = r.numero_de_unidad
       and public.normalizar_codigo_interno(u.codigo_interno) is not null
     order by o.creado_en desc
     limit 1;
    continue when v_codigo is null;
    perform set_config('metalwork.factura_toma_su_codigo', r.factura_id::text, true);
    update public.facturas_venta_unidades set codigo_interno = v_codigo where id = r.id;
    v_tomaron := v_tomaron + 1;
  end loop;
  if v_tomaron = 0 then
    perform set_config('metalwork.factura_toma_su_codigo', '', true);
    return 0;
  end if;

  -- La cabecera lleva el código de su primera unidad, como al registrarla.
  for r in
    select f.id, f.numero, f.registrado_por, f.cotizacion_numero, f.codigo_interno,
           (select p.codigo_interno from public.facturas_venta_unidades p
             where p.factura_id = f.id order by p.numero_de_unidad limit 1) as primero,
           not exists (select 1 from public.facturas_venta_unidades p
                        where p.factura_id = f.id and p.codigo_interno is null) as completa,
           (select string_agg(p.codigo_interno, ', ' order by p.numero_de_unidad)
              from public.facturas_venta_unidades p where p.factura_id = f.id) as codigos
      from public.facturas_venta f
     where f.cotizacion_pdf_id = p_cotizacion and f.anulada_en is null
       and (f.codigo_interno is null or exists (select 1 from public.pendientes_entre_areas pe
                    where pe.regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR' and pe.documento_tipo = 'FACTURA_VENTA'
                      and pe.documento_id = f.id and pe.estado = 'ABIERTO'))
       for update of f
  loop
    if r.codigo_interno is null and r.primero is not null then
      perform set_config('metalwork.factura_toma_su_codigo', r.id::text, true);
      update public.facturas_venta set codigo_interno = r.primero where id = r.id;
    end if;
    if r.completa then
      v_cerrados := public.entre_areas_cerrar('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', r.id);
      if v_cerrados > 0 and r.registrado_por is not null then
        insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
        values (r.registrado_por,
                left('Factura ' || r.numero || ' con su código: ' || r.codigos, 200),
                left('La factura ' || r.numero || ' de la cotización ' || r.cotizacion_numero
                     || ', que registraste antes de su OT, ya tiene '
                     || case when r.codigos like '%,%' then 'sus códigos: ' else 'su código: ' end || r.codigos || '.', 500),
                '/contabilidad/facturacion#' || p_cotizacion::text, 'facturas_venta', r.id);
      end if;
    end if;
  end loop;
  perform set_config('metalwork.factura_toma_su_codigo', '', true);
  return v_tomaron;
end;
$$;
comment on function public.facturas_venta_toman_su_codigo(uuid) is
  'Regla 2 de «Entre áreas»: las facturas de la cotización registradas antes de su OT toman el código de la OT vigente de cada unidad, una sola vez. Cierra el pendiente de la factura cuando todas sus unidades lo tienen y avisa a Contabilidad. La llaman los disparadores de la OT y de la unidad. Migración 20261229600000.';
revoke all on function public.facturas_venta_toman_su_codigo(uuid) from public, anon, authenticated;

-- La OT que se carga, se engancha o cambia de unidad en su cotización.
create or replace function public.fn_ot_da_su_codigo_a_la_factura()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- factura-antes-de-la-ot-2026-12-19
begin
  if new.cotizacion_pdf_id is not null and new.estado <> 'ANULADA' then
    perform public.facturas_venta_toman_su_codigo(new.cotizacion_pdf_id);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_ot_da_su_codigo_a_la_factura() from public, anon, authenticated;
create or replace trigger trg_ot_da_su_codigo_a_la_factura
  after insert or update of cotizacion_pdf_id, numero_de_unidad, unidad_id, estado on public.ordenes_trabajo
  for each row execute function public.fn_ot_da_su_codigo_a_la_factura();

-- La unidad que recibe su código después de cargada su OT.
create or replace function public.fn_unidad_da_su_codigo_a_la_factura()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- factura-antes-de-la-ot-2026-12-19
declare
  v_cot uuid;
begin
  if public.normalizar_codigo_interno(new.codigo_interno) is null
     or public.normalizar_codigo_interno(new.codigo_interno) is not distinct from public.normalizar_codigo_interno(old.codigo_interno) then
    return null;
  end if;
  for v_cot in
    select distinct o.cotizacion_pdf_id from public.ordenes_trabajo o
     where o.unidad_id = new.id and o.cotizacion_pdf_id is not null and o.estado <> 'ANULADA'
  loop
    perform public.facturas_venta_toman_su_codigo(v_cot);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_unidad_da_su_codigo_a_la_factura() from public, anon, authenticated;
create or replace trigger trg_unidad_da_su_codigo_a_la_factura
  after update of codigo_interno on public.unidades
  for each row execute function public.fn_unidad_da_su_codigo_a_la_factura();

-- La factura anulada ya no espera su OT: su pendiente se cierra.
create or replace function public.fn_factura_anulada_cierra_su_pendiente()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- factura-antes-de-la-ot-2026-12-19
begin
  if new.anulada_en is not null and old.anulada_en is null then
    perform public.entre_areas_cerrar('CODIGO_INTERNO_PARA_FACTURAR', 'FACTURA_VENTA', new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_factura_anulada_cierra_su_pendiente() from public, anon, authenticated;
create or replace trigger trg_factura_anulada_cierra_su_pendiente
  after update of anulada_en on public.facturas_venta
  for each row execute function public.fn_factura_anulada_cierra_su_pendiente();

-- 5. El cobro y la carga de la OT nombran la factura que todavía no tiene código ---------------------
-- El movimiento de caja de un cobro de antes de la OT se queda sin código interno
-- aunque la factura lo tome después: la caja no se corrige (fn_caja_registro_guardia),
-- y el código lo dice la factura. A propósito.
CREATE OR REPLACE FUNCTION public.registrar_cobro_factura(p_id uuid, p_factura uuid, p_fecha date, p_monto numeric, p_cancela boolean, p_operacion text, p_ruta text, p_caja uuid, p_monto_cuenta numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- factura-antes-de-la-ot-2026-12-19
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_fac     public.facturas_venta%rowtype;
  v_cobrado numeric;
  v_cancela boolean;
  v_obj     storage.objects%rowtype;
  v_op      text := nullif(btrim(coalesce(p_operacion, '')), '');
  v_mon     text;
begin
  perform public.exigir_permiso('tesoreria.registrar_cobros');
  if p_id is null then raise exception 'Vuelve a abrir el formulario del cobro.' using errcode = 'check_violation'; end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.cobros_factura_venta where id = p_id) then
    if exists (select 1 from public.cobros_factura_venta
               where id = p_id and archivo_ruta = p_ruta and registrado_por = public.usuario_actual()) then
      return p_id;
    end if;
    raise exception 'Este cobro ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  select * into v_fac from public.facturas_venta where id = p_factura for update;
  if not found then raise exception 'Esa factura no existe.' using errcode = 'check_violation'; end if;
  if v_fac.anulada_en is not null then
    raise exception 'La factura % está anulada: no se cobra.', v_fac.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.cobros_factura_venta where factura_id = p_factura and anulado_en is null and cancela) then
    raise exception 'La factura % ya está cobrada.', v_fac.numero using errcode = 'check_violation';
  end if;
  if p_fecha is null or p_fecha > v_hoy or p_fecha < v_hoy - 365 then
    raise exception 'Elige el día del cobro: de hoy hacia atrás.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 999999999 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe lo que se cobró, en dos decimales.' using errcode = 'check_violation';
  end if;
  select coalesce(sum(monto), 0) into v_cobrado from public.cobros_factura_venta
   where factura_id = p_factura and anulado_en is null;
  v_mon := case when v_fac.moneda = 'USD' then 'US$ ' else 'S/ ' end;
  if v_cobrado + p_monto > v_fac.total then
    raise exception 'Con ese cobro la factura % pasaría de su total: le quedan % por cobrar.',
      v_fac.numero, v_mon || to_char(v_fac.total - v_cobrado, 'FM999G999G990D00') using errcode = 'check_violation';
  end if;
  if v_op is not null and char_length(v_op) > 60 then
    raise exception 'El número de operación pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('cobros-venta', p_ruta, p_factura,
                                        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  v_cancela := coalesce(p_cancela, false) or v_cobrado + p_monto >= v_fac.total;

  insert into public.cobros_factura_venta (id, factura_id, fecha, moneda, monto, cancela, operacion,
                                           archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_factura, p_fecha, v_fac.moneda, p_monto, v_cancela, v_op, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);

  perform public.caja_mover_por_pago('COBRO_FACTURA_VENTA', p_id, 'INGRESO', p_caja, p_fecha, p_monto, v_fac.moneda, p_monto_cuenta,
    'Cobro de la factura ' || v_fac.numero || ' · ' || v_fac.cliente, v_fac.codigo_interno, v_op);

  perform public.notificar_a_permiso('contabilidad.facturar',
    case when v_cancela then 'Factura cobrada: ' else 'Cobro a cuenta: ' end || v_fac.numero,
    v_fac.cliente || coalesce(' · código ' || v_fac.codigo_interno, ' · cotización ' || v_fac.cotizacion_numero || ', todavía sin OT') || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
    '/contabilidad/facturacion#' || p_factura, 'cobros_factura_venta', p_id, v_yo);
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.unidades_libres_ya_facturadas(p_ids uuid[])
 RETURNS TABLE(cotizacion uuid, numero_de_unidad integer, codigo_facturado text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER ROWS 10
 SET search_path TO 'public'
AS $function$
-- factura-antes-de-la-ot-2026-12-19
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    return;
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then
    return;
  end if;
  return query
  with libres as (
    select c.id as cot, k.unidad
      from public.cotizaciones_pdf c
      cross join lateral generate_series(1, c.cantidad_unidades::integer) as k(unidad)
     where c.id = any(p_ids)
       and not exists (select 1 from public.ordenes_trabajo o
                        where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA'
                          and coalesce(o.numero_de_unidad, 1) = k.unidad)
  )
  select l.cot, l.unidad, fx.codigos
    from libres l
    join lateral (
      -- La factura registrada antes de su OT (regla 2) no tiene código: la unidad
      -- sale igual, con el código vacío, y la ventana de la OT lo dice así.
      select string_agg(distinct p.codigo_interno, ', ' order by p.codigo_interno) as codigos, count(*) as facturas
        from public.facturas_venta_unidades p
        join public.facturas_venta f on f.id = p.factura_id
       where f.cotizacion_pdf_id = l.cot and f.anulada_en is null
         and p.numero_de_unidad = l.unidad
         and (select count(*) from public.facturas_venta_unidades x where x.factura_id = f.id) = 1) fx on fx.facturas > 0
   -- Con una sola libre (o una sola unidad) no hay duda de vehículo: sale solo la
   -- factura registrada antes de su OT, para que quien la carga sepa que toma su código.
   where (select count(*) from libres m where m.cot = l.cot) > 1 or fx.codigos is null
   order by l.cot, l.unidad;
end;
$function$;

comment on function public.unidades_libres_ya_facturadas(uuid[]) is
  'Las unidades libres (sin OT) que ya tienen una factura propia, con el código con que se facturaron. Con más de una libre, todas: la OT que se cargue puede quedarse con la factura de otro vehículo. Con una sola libre, o en la cotización de una unidad, solo la que Contabilidad facturó antes de su OT (regla 2 de «Entre áreas»), con el código vacío: la OT que se cargue le da su código. Solo responde a quien carga órdenes. Migraciones 20261126998000 y 20261229600000.';

-- 6. La regla 2 gobierna su candado y pasa a su modo aprobado ---------------------------------------
-- Sin motivo escrito, como las reglas de las entregas 2 a 5 que no lo piden: la factura sin código ya dice qué falta.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = false, permiso_que_debe = 'ordenes.crear',
       paso = 'Carga la OT de la cotización con su código interno: la factura lo toma sola.',
       documento_tipo = 'FACTURA_VENTA', documento_tabla = 'facturas_venta',
       permiso_que_espera = null, funcion_que_ve = null
 where r.codigo = 'CODIGO_INTERNO_PARA_FACTURAR' and r.modo = 'FRENA'
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, false, 'ordenes.crear',
                         'Carga la OT de la cotización con su código interno: la factura lo toma sola.',
                         'FACTURA_VENTA', 'facturas_venta', null::text, null::text);

do $$
begin
  if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR') then
    perform public.cambiar_regla_entre_areas('CODIGO_INTERNO_PARA_FACTURAR', 'AVISA', null,
      'Entrega 6A del plan de áreas independientes: Contabilidad factura contra la cotización aprobada antes de que Administración cargue la OT, y la factura toma su código al cargarse.');
  end if;
end $$;
