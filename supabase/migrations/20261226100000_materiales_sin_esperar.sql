-- =============================================================================
-- MATERIALES SIN ESPERAR A OTRA ÁREA (entrega 4 del plan «áreas conectadas
-- pero independientes», aprobado por DKS con las recomendaciones el
-- 2026-12-16; decisiones 1, 2 y 5)
-- -----------------------------------------------------------------------------
-- El material se queda parado tres veces esperando a un área que no entra a
-- tiempo. En producción, el 18/12/2026, los tres RQ de operación abiertos
-- seguían sin la validación de Requerimientos, de 1 a 17 días.
--
--   · ALMACÉN ESPERA A REQUERIMIENTOS (regla 15, ESPERA 2 días hábiles). El
--     pedido de un área no le llegaba a Almacén hasta que Requerimientos lo
--     validaba. Desde ahora, pasados 2 días hábiles, Almacén lo revisa con un
--     motivo corto: pasa a Almacén «sin validar», y Requerimientos lo valida
--     después (`validar_requerimiento` acepta el pedido que ya siguió). El
--     pendiente le queda a Requerimientos y se cierra cuando lo valida.
--
--   · LOGÍSTICA ESPERA A ALMACÉN (regla 17, ESPERA 2 días hábiles). Logística
--     no podía comprar un RQ que Almacén no había revisado. Desde ahora,
--     pasados 2 días hábiles desde que llegó a Almacén, Logística lo compra con
--     un motivo, y la OC le llega a Gerencia marcada «sin revisión de stock»
--     (`compras_sin_revision_de_stock`). Almacén puede revisar el stock
--     después, con el RQ ya en compra: si tenía parte, Logística recibe el
--     aviso para revisar si la orden compra de más. El pendiente le queda a
--     Almacén y se cierra con su revisión, o cuando el RQ llega a «Listo en
--     almacén», se entrega o se anula (lo marca Almacén mismo, o ya no hay
--     stock que revisar).
--
--   · LOGÍSTICA ESPERA A ALMACÉN (regla 20, AVISA, sin motivo: decisión 5).
--     Logística no podía comprar un material del catálogo cuya unidad Almacén
--     no había confirmado. Desde ahora lo compra con la unidad «por
--     confirmar»: el pendiente le queda a Almacén y se cierra cuando la
--     confirma. Recibir la compra de ese material la confirma (Almacén lo
--     cuenta en esa unidad), como ya lo hacía el ingreso de la planilla.
--
-- Y las salidas libres (la compra directa, «Llegó material», el ingreso
-- general) pueden ver el pedido o la compra abiertos del mismo material para
-- unirse a ellos en vez de duplicarlos (`abiertos_del_material`).
--
-- Lo que sigue frenando no se toca: lo que se pasa del metrado espera el
-- visto de Requerimientos (regla 16; Almacén no lo revisa y la línea no entra a
-- la OC), el recojo (19) y la unidad de la OT para despachar (21). Si el
-- administrador vuelve una de estas reglas a «Frena», su candado frena como
-- antes, con el mensaje de siempre.
--
-- Cada candado pasa por `entre_areas_deja_seguir` (migración 20261220100000)
-- y lee la fila de su documento con `for update`, igual que cada camino que da
-- el paso que se debe. Idempotente. No borra datos.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
-- Antes de reemplazar una función que producción pudo cambiar a mano se compara
-- su texto con el que conoce el repositorio: el de antes de esta migración o el
-- de después (volver a aplicarla). Si no es ninguno, se detiene.
do $$
declare
  conocidas constant jsonb := '{
    "fn_rq_pedido_pasa_por_requerimientos()": ["18dceecf0d2117c30e3c3531e70c10f5", "5a3dbe83706fdeab0620b8d481056918"],
    "validar_requerimiento(uuid,text)": ["ea1cd85f85f09dedef922f3986b08de8", "7086d38533a805a42692f39723eeac14"],
    "rq_revisar_stock(uuid,jsonb,text)": ["cf33d63b126ec5fd11502aa8ead391f9", "a053b622d62d805a914bcf5d44eb037c"],
    "rq_marcar_sin_stock(uuid,text)": ["3f73b55b3a0aadb8922640d724972c74", "735cea5777ee7362173029ed1e209e75"],
    "rq_marcar_en_atencion(uuid,text)": ["9c02cbd19de6b287e148d0c3f72d094c", "d0126dda7e1af0b103e9e14c670d7754"],
    "emitir_compra_de_requerimientos(uuid,jsonb,uuid,text,date,text,integer,text,boolean)": ["2567464fedc4435d7ada1937f77fb5ed", "3776a5f0cd229925c6e102d12e42150d"],
    "emitir_compra_del_requerimiento(uuid,uuid,smallint[],uuid,text,jsonb,date,text,integer,text,boolean)": ["0fe9563971644df61a2b7c60ed30d964", "47fa164708e930dfe44abd3c77bae7ad"],
    "logistica_alta_material(uuid,text,uuid,uuid,text)": ["e28aa7716d451de99bcf95838df3856f", "5bfb43d7604b7dc5980a5ab631ec4a2d"],
    "fn_oc_linea_origen()": ["5ffb537a4a8fa41999e3b251774540d0", "4dfbc14e2db90022b760e1d80ccd7225"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Quién ve el RQ: con esta se comprueba el documento del motivo ----------------------------------
-- `entre_areas_seguir` corre como dueña: le pregunta a la regla si quien llama
-- ve el documento. El RQ, con la misma condición que la política
-- `ver_requerimientos`. Decide con `usuario_actual()` y los permisos, nunca con
-- el RLS de quien corre.
create or replace function public.ve_el_requerimiento(p_rq uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.requerimientos r
     where r.id = p_rq
       and (public.es_admin() or public.puede_ver_todos_los_requerimientos()
            or r.area_id = public.area_de_mis_requerimientos()));
$$;
comment on function public.ve_el_requerimiento(uuid) is
  'Si quien llama ve ese RQ, con la misma condición que la política ver_requerimientos. La usan las reglas entre áreas del RQ (funcion_que_ve).';
revoke all on function public.ve_el_requerimiento(uuid) from public, anon;
grant execute on function public.ve_el_requerimiento(uuid) to authenticated;

-- 1.1 Desde cuándo espera el RQ la revisión de stock (regla 17): desde que le
-- llegó de verdad a Almacén. Es la validación, o, si se pasaba del metrado, el
-- aviso «Ya puedes revisar» que Almacén recibe cuando deja de pasarse (por el
-- visto de Requerimientos, la cantidad corregida, el metrado ampliado o el RQ
-- anterior anulado: migración 20261203700000). Es la misma marca con que la
-- base sabe si Almacén ya lo recibió (`rq_almacen_todavia_no_lo_recibe`).
-- Mientras se pasaba del metrado, Almacén no podía revisarlo: esos días no cuentan.
-- Límite conocido: el RQ que Almacén ya había recibido y que después se pasa del
-- metrado (Diseño lo baja) y vuelve a quedar libre no recibe otro aviso
-- (`rq_avisar_los_que_quedan_libres` no repite lo ya recibido), así que su espera
-- sigue contando desde que llegó la primera vez, con los días frenados dentro.
-- Es raro, Almacén tuvo esos días antes del freno para revisarlo, y el check 583
-- lo deja escrito.
create or replace function public.rq_llego_a_almacen(p_rq uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_llego timestamptz;
begin
  select greatest(
           coalesce(r.validado_en, r.creado_en),
           (select max(n.creado_en)
              from public.notificaciones n
             where n.origen_tabla = 'requerimientos' and n.origen_id = r.id
               and n.titulo = 'Ya puedes revisar: ' || r.numero))
    into v_llego
    from public.requerimientos r
   where r.id = p_rq;
  return v_llego;
end;
$$;
comment on function public.rq_llego_a_almacen(uuid) is
  'Desde cuándo espera el RQ la revisión de stock de Almacén (regla 17): la validación, o el último aviso «Ya puedes revisar» si se pasaba del metrado. La usan los candados de la regla 17 y requerimientos_entre_areas.';
revoke all on function public.rq_llego_a_almacen(uuid) from public, anon, authenticated;

-- 1.2 Los avisos de un documento se buscan por el documento. `rq_llego_a_almacen`
-- se llama por cada RQ de la lista de Atención (`requerimientos_entre_areas`, el
-- recorrido) y `notificaciones` no se purga: sin un índice que empiece por
-- `origen_id` (el único que hay es el parcial de los planos), cada llamada la
-- recorría entera. Cumple la (b) de la regla de los índices: la base filtra de
-- verdad por esa columna, aquí y en `rq_almacen_todavia_no_lo_recibe` y
-- `rq_avisar_los_que_quedan_libres`, que buscan la misma marca.
create index if not exists ix_notificaciones_origen
  on public.notificaciones (origen_id);

-- 2. Regla 15: Almacén revisa el pedido que Requerimientos no validó en 2 días hábiles --------------
-- 2.1 El pedido pasa a Almacén sin validar solo dentro de `rq_revisar_stock`,
-- y la validación llega después solo dentro de `validar_requerimiento`: cada
-- una pone su marca, con el id del RQ, mientras escribe. Lo demás sigue igual.
CREATE OR REPLACE FUNCTION public.fn_rq_pedido_pasa_por_requerimientos()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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

  -- La validación que llega después de que Almacén revisó el pedido sin ella
  -- (regla 15): solo la pone `validar_requerimiento`, una vez, sin cambiar el estado.
  if row(new.validado_en, new.validado_por, new.nota_validacion)
     is distinct from row(old.validado_en, old.validado_por, old.nota_validacion)
     and not (old.estado = 'PEDIDO' and new.estado = 'POR_ATENDER')
     and not (old.validado_en is null and old.estado <> 'PEDIDO' and new.estado = old.estado
              and current_setting('metalwork.valida_despues', true) is not distinct from old.id::text) then
    raise exception 'El pedido % ya se validó: quién lo validó y cuándo queda como evidencia.', old.numero
      using errcode = 'check_violation';
  end if;
  if old.estado = 'PEDIDO' and new.estado not in ('PEDIDO', 'POR_ATENDER', 'ANULADO') then
    raise exception 'El requerimiento % todavía es un pedido: primero lo valida Requerimientos.', old.numero
      using errcode = 'check_violation';
  end if;
  -- Sin validar pasa solo cuando su regla lo deja (`rq_revisar_stock`).
  if old.estado = 'PEDIDO' and new.estado = 'POR_ATENDER' and (new.validado_en is null or new.validado_por is null)
     and current_setting('metalwork.pedido_sin_validar', true) is distinct from old.id::text then
    raise exception 'El pedido % pasa a Almacén cuando Requerimientos lo valida.', old.numero using errcode = 'check_violation';
  end if;
  if old.estado <> 'PEDIDO' and new.estado = 'PEDIDO' then
    raise exception 'El requerimiento % ya pasó la validación de Requerimientos: no vuelve a ser un pedido.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end $function$;

-- 2.2 Requerimientos valida después el pedido que Almacén ya revisó. Solo el
-- que siguió sin su validación (tiene su pendiente abierto); el resto, igual.
CREATE OR REPLACE FUNCTION public.validar_requerimiento(p_id uuid, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  -- Regla 15: Almacén lo revisó sin esperar la validación. Se valida igual,
  -- sin cambiar dónde está el RQ, y su pendiente se cierra solo
  -- (`fn_entre_areas_rq_cierra`).
  if v_rq.estado <> 'PEDIDO'
     and exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = 'PEDIDO_VALIDADO_PARA_ALMACEN' and p.documento_tipo = 'REQUERIMIENTO'
                    and p.documento_id = p_id and p.estado = 'ABIERTO') then
    perform set_config('metalwork.valida_despues', p_id::text, true);
    update public.requerimientos
       set validado_en = now(), validado_por = public.usuario_actual(), nota_validacion = v_nota
     where id = p_id;
    perform set_config('metalwork.valida_despues', '', true);
    perform public.fn_rq_avisar(v_rq, 'Pedido validado: ' || v_rq.numero,
      'Requerimientos validó tu pedido, que Almacén ya había revisado sin esperar la validación.'
        || coalesce(' Nota: ' || v_nota, ''),
      'EMISOR');
    return p_id;
  end if;

  if v_rq.estado <> 'PEDIDO' then
    raise exception 'El requerimiento % no es un pedido por validar: ya pasó a Almacén.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  -- El del colaborador de Diseño llega con Diseño: Requerimientos le pone el
  -- área de planta al validarlo (`completar_y_validar_pedido`, migración 20261209100000).
  if exists (select 1 from public.areas a where a.id = v_rq.area_id and a.requerimiento is distinct from v_rq.tipo) then
    raise exception 'El pedido % llegó sin el área que lo necesita: recarga la pantalla y elígela al validarlo.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  update public.requerimientos
     set estado = 'POR_ATENDER', validado_en = now(), validado_por = public.usuario_actual(), nota_validacion = v_nota
   where id = p_id;

  select * into v_rq from public.requerimientos where id = p_id;
  select a.nombre into v_area from public.areas a where a.id = v_rq.area_id;
  select count(*) into v_n from public.requerimiento_lineas l where l.requerimiento_id = p_id;
  perform public.fn_rq_avisar(v_rq, 'Pedido validado: ' || v_rq.numero,
    'Requerimientos validó tu pedido'
      || case when public.insumos_fuera_de_metrado(p_id) is null then ' y ya le llegó a Almacén para revisar el stock.'
              else ': se pasa del metrado de Diseño, así que Almacén lo revisa cuando tenga su sustento y el visto de Requerimientos.' end
      || coalesce(' Nota: ' || v_nota, ''),
    'EMISOR');
  -- Lo que se pasa del metrado espera el visto de quien autoriza: el aviso a Almacén
  -- sale cuando lo autoriza (`autorizar_insumos`).
  if public.insumos_fuera_de_metrado(p_id) is null then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento por revisar: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' · ' || v_rq.codigo_interno || ' · ' || v_n || case when v_n = 1 then ' insumo' else ' insumos' end
        || '. Requerimientos lo validó: revisa cuánto hay de cada uno.' || coalesce(' Nota: ' || v_nota, ''),
      'ALMACEN');
  end if;
  return p_id;
end $function$;

-- 2.3 Almacén revisa el stock: el pedido que esperó sus días (regla 15) y el
-- RQ que Logística ya compró sin su revisión (regla 17, revisión tardía).
CREATE OR REPLACE FUNCTION public.rq_revisar_stock(p_id uuid, p_lineas jsonb, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq       public.requerimientos%rowtype;
  v_yo       uuid := public.usuario_actual();
  v_nota     text := nullif(btrim(coalesce(p_nota, '')), '');
  v_total    int;
  v_faltan   int;
  v_detalle  text;
  v_area     text;
  v_malo     int;
  v_linea    record;
  v_elegido  text;
  v_material public.materiales%rowtype;
  v_unidad   text;
  -- Logística lo compró antes de esta revisión (regla 17): se anota lo que
  -- había, sin cambiar dónde está el RQ.
  v_tarde    boolean;
begin
  perform public.exigir_permiso('almacen.recibir');
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  if v_rq.estado = 'ANULADO' then
    raise exception 'El requerimiento % se anuló: ya no se revisa.', v_rq.numero using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' then
    raise exception 'Anota cuánto hay de cada insumo.' using errcode = 'check_violation';
  end if;

  select count(*) into v_total from public.requerimiento_lineas where requerimiento_id = p_id;
  -- Cada insumo una vez, todos los del RQ, con una cantidad de 0 a lo pedido.
  select count(*) into v_malo
    from (select (x->>'item') as item, (x->>'en_stock') as en_stock from jsonb_array_elements(p_lineas) x) e
    left join public.requerimiento_lineas l
      on l.requerimiento_id = p_id and l.item = case when e.item ~ '^[0-9]{1,3}$' then e.item::int end
   where l.id is null
      or case when e.en_stock ~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then e.en_stock::numeric > l.cantidad else true end;
  if v_malo > 0 then
    raise exception 'Revisa lo que anotaste: cada insumo va de 0 a la cantidad pedida, con hasta tres decimales.'
      using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_lineas) <> v_total
     or (select count(distinct x->>'item') from jsonb_array_elements(p_lineas) x) <> v_total then
    raise exception 'Anota cuánto hay de cada insumo del requerimiento %, una vez cada uno.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x
              where nullif(x->>'material_id', '') is not null
                and x->>'material_id' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
    raise exception 'Vuelve a elegir el material de los insumos nuevos.' using errcode = 'check_violation';
  end if;

  -- Regla 15: el pedido que Requerimientos no validó en sus días pasa a
  -- Almacén sin validar, con el motivo que Almacén acaba de dar
  -- (`entre_areas_seguir`). La validación queda pendiente.
  if v_rq.estado = 'PEDIDO' then
    if v_rq.area_id is null
       or exists (select 1 from public.areas a where a.id = v_rq.area_id and a.requerimiento is distinct from v_rq.tipo) then
      raise exception 'El pedido % llegó sin el área que lo necesita: Requerimientos la elige al validarlo.', v_rq.numero
        using errcode = 'check_violation';
    end if;
    if not public.entre_areas_deja_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', p_id, v_rq.numero,
                                          v_rq.codigo_interno, v_rq.creado_en) then
      raise exception 'El pedido % pasa a Almacén cuando Requerimientos lo valida.', v_rq.numero using errcode = 'check_violation';
    end if;
    perform set_config('metalwork.pedido_sin_validar', p_id::text, true);
    update public.requerimientos set estado = 'POR_ATENDER' where id = p_id;
    perform set_config('metalwork.pedido_sin_validar', '', true);
    select * into v_rq from public.requerimientos where id = p_id;
  end if;

  -- Solo el que se compró sin la revisión con esta regla (su pendiente sigue
  -- abierto): un RQ de antes, comprado sin revisión, no se revisa ahora.
  v_tarde := v_rq.estado = 'EN_ATENCION' and v_rq.revision_stock_en is null
             and exists (select 1 from public.pendientes_entre_areas p
                          where p.regla_codigo = 'STOCK_REVISADO_PARA_COMPRAR' and p.documento_tipo = 'REQUERIMIENTO'
                            and p.documento_id = p_id and p.estado = 'ABIERTO');

  -- Lo que se pasa del metrado sigue frenando (regla 16) también en la revisión
  -- tardía: el disparador del metrado solo mira el paso de «Por atender».
  if v_tarde then
    v_detalle := public.insumos_fuera_de_metrado(p_id);
    if v_detalle is not null then
      raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: lo revisas cuando Requerimientos lo autorice o Diseño amplíe el metrado.',
        v_rq.numero, v_detalle using errcode = 'check_violation';
    end if;
  end if;

  if v_rq.estado <> 'POR_ATENDER' and not v_tarde then
    -- Un reintento con lo mismo que ya se anotó devuelve el mismo RQ.
    if not exists (
         select 1 from public.requerimiento_lineas l
          join jsonb_array_elements(p_lineas) x on (x->>'item')::int = l.item
         where l.requerimiento_id = p_id and l.cantidad_en_stock is distinct from (x->>'en_stock')::numeric) then
      return p_id;
    end if;
    raise exception 'El requerimiento % ya pasó la revisión de stock.', v_rq.numero using errcode = 'check_violation';
  end if;

  -- Cada insumo con su material del catálogo, antes de anotar el stock.
  for v_linea in
    select l.*, nullif(x->>'material_id', '')::uuid as elegido, um.codigo as unidad_codigo
      from public.requerimiento_lineas l
      join jsonb_array_elements(p_lineas) x on (x->>'item')::int = l.item
      left join public.unidades_medida um on um.id = l.unidad_medida_id
     where l.requerimiento_id = p_id
     order by l.item
  loop
    if v_linea.material_id is null and v_linea.material_nuevo then
      if v_linea.elegido is not null then
        select * into v_material from public.materiales where id = v_linea.elegido and activo;
        if not found then
          raise exception 'El material que elegiste para el insumo % ya no está activo. Elige otro o deja que se dé de alta.', v_linea.item
            using errcode = 'check_violation';
        end if;
        if not v_material.unidad_pendiente and v_material.unidad_medida_id <> v_linea.unidad_medida_id then
          select codigo into v_unidad from public.unidades_medida where id = v_material.unidad_medida_id;
          raise exception '«%» se cuenta en % y el insumo % se pidió en %: elige otro material o deja que se dé de alta como nuevo.',
            v_material.descripcion, coalesce(v_unidad, 'otra unidad'), v_linea.item, coalesce(v_linea.unidad_codigo, 'otra unidad')
            using errcode = 'check_violation';
        end if;
      else
        -- Lo que Logística ya compró sin esta revisión va con el material de su
        -- línea de compra, si se cuenta en la misma unidad: no se da de alta otro.
        select m.* into v_material
          from public.orden_compra_material_detalles d
          join public.materiales m on m.id = d.material_id
         where v_tarde and d.id = v_linea.orden_compra_detalle_id and m.activo
           and (m.unidad_pendiente or m.unidad_medida_id = v_linea.unidad_medida_id);
        if not found then
          -- El mismo nombre en la misma unidad es el mismo material: no se duplica.
          select * into v_material from public.materiales m
           where m.activo and m.unidad_medida_id = v_linea.unidad_medida_id
             and public.nombre_de_material(m.descripcion) = public.nombre_de_material(v_linea.descripcion)
           order by m.unidad_pendiente, m.creado_en limit 1;
        end if;
        if not found then
          v_material.id := gen_random_uuid();
          insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo,
                                         creado_por, observaciones)
          values (v_material.id, 'PROV-' || upper(left(replace(v_material.id::text, '-', ''), 10)), btrim(v_linea.descripcion),
                  v_linea.categoria_id, v_linea.unidad_medida_id, false, true, v_yo,
                  left('Dado de alta por Almacén desde el requerimiento ' || v_rq.numero || '; falta revisar su código.', 500));
          select * into v_material from public.materiales where id = v_material.id;
        end if;
      end if;
      update public.requerimiento_lineas set material_id = v_material.id where id = v_linea.id;
    elsif v_linea.elegido is not null and v_linea.elegido is distinct from v_linea.material_id then
      raise exception 'El insumo % ya tiene su material del catálogo: no se cambia en la revisión.', v_linea.item
        using errcode = 'check_violation';
    else
      select * into v_material from public.materiales where id = v_linea.material_id;
    end if;

    -- Revisarlo confirma la unidad que seguía provisional, como al contarlo.
    if v_material.id is not null and v_material.unidad_pendiente then
      if v_material.unidad_medida_id <> v_linea.unidad_medida_id
         and exists (select 1 from public.movimientos_materiales where material_id = v_material.id) then
        raise exception 'El material % ya tiene movimientos en otra unidad: corrige su unidad en el catálogo antes de revisar el insumo %.',
          v_material.codigo, v_linea.item using errcode = 'check_violation';
      end if;
      update public.materiales set unidad_medida_id = v_linea.unidad_medida_id, unidad_pendiente = false
       where id = v_material.id;
    end if;
    v_material := null;
  end loop;

  update public.requerimiento_lineas l
     set cantidad_en_stock = (x->>'en_stock')::numeric, stock_revisado_en = now(), stock_revisado_por = v_yo
    from jsonb_array_elements(p_lineas) x
   where l.requerimiento_id = p_id and l.item = (x->>'item')::int;

  -- Regla 17, revisión tardía: el RQ sigue en compra. Si Almacén tenía parte,
  -- Logística lo sabe para revisar si la orden compra de más.
  if v_tarde then
    update public.requerimientos
       set revision_stock_en = now(), revision_stock_por = v_yo, nota_almacen = coalesce(v_nota, nota_almacen)
     where id = p_id;
    select string_agg(rtrim(to_char(l.cantidad_en_stock, 'FM999999990.999'), '.') || ' ' || coalesce(um.codigo, '') || ' ' || l.descripcion,
                      '; ' order by l.item)
      into v_detalle
      from public.requerimiento_lineas l
      left join public.unidades_medida um on um.id = l.unidad_medida_id
     where l.requerimiento_id = p_id and l.cantidad_en_stock > 0;
    if v_detalle is not null then
      perform public.fn_rq_avisar(v_rq, 'Almacén tenía parte: ' || v_rq.numero,
        left('Almacén revisó el stock después de tu compra y tenía ' || v_detalle
             || '. Revisa si la orden compra de más.' || coalesce(' · ' || v_nota, ''), 500),
        'LOGISTICA');
    end if;
    return p_id;
  end if;

  select count(*) filter (where l.cantidad_en_stock < l.cantidad),
         string_agg(case when l.cantidad_en_stock < l.cantidad then
                      rtrim(to_char(l.cantidad - l.cantidad_en_stock, 'FM999999990.999'), '.') || ' ' || coalesce(um.codigo, '') || ' ' || l.descripcion
                    end, '; ' order by l.item)
    into v_faltan, v_detalle
    from public.requerimiento_lineas l
    left join public.unidades_medida um on um.id = l.unidad_medida_id
   where l.requerimiento_id = p_id;

  if v_faltan = 0 then
    update public.requerimientos
       set estado = 'LISTO_EN_ALMACEN', revision_stock_en = now(), revision_stock_por = v_yo,
           listo_en_almacen_en = now(), listo_en_almacen_por = v_yo, nota_almacen = v_nota
     where id = p_id;
    select nombre into v_area from public.areas where id = v_rq.area_id;
    perform public.fn_rq_avisar(v_rq, 'Listo en almacén: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' puede recogerlo · ' || v_rq.codigo_interno, 'AREA');
    perform public.fn_rq_avisar(v_rq, 'Listo en almacén: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' ya puede recogerlo.', 'EMISOR');
  else
    update public.requerimientos
       set estado = 'SIN_STOCK', revision_stock_en = now(), revision_stock_por = v_yo, nota_almacen = v_nota
     where id = p_id;
    perform public.fn_rq_avisar(v_rq, 'Requerimiento por comprar: ' || v_rq.numero,
      left(case when not exists (select 1 from public.requerimiento_lineas x
                                     where x.requerimiento_id = p_id and x.cantidad_en_stock > 0)
                then 'Almacén no tiene nada. ' else 'Almacén tiene parte. ' end
           || 'Hay que comprar ' || v_faltan || ' de ' || v_total || case when v_total = 1 then ' insumo' else ' insumos' end
           || ' · ' || v_rq.codigo_interno || ': ' || v_detalle || coalesce(' · ' || v_nota, ''), 500),
      'LOGISTICA');
  end if;
  return p_id;
end;
$function$;

-- 2.4 «No hay nada» es la misma revisión con ceros: también para el pedido que
-- esperó sus días y para el RQ que Logística ya compró.
CREATE OR REPLACE FUNCTION public.rq_marcar_sin_stock(p_id uuid, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rq public.requerimientos%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  if v_rq.estado = 'SIN_STOCK' then return p_id; end if;
  if v_rq.estado not in ('POR_ATENDER', 'PEDIDO')
     and not (v_rq.estado = 'EN_ATENCION' and v_rq.revision_stock_en is null) then
    raise exception 'El requerimiento % ya pasó la revisión de stock.', v_rq.numero using errcode = 'check_violation';
  end if;
  return public.rq_revisar_stock(p_id,
    (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', 0) order by l.item)
       from public.requerimiento_lineas l where l.requerimiento_id = p_id),
    p_nota);
end;
$function$;

-- 3. Regla 17: Logística compra el RQ que Almacén no revisó en 2 días hábiles -----------------------
-- La espera cuenta desde que el RQ le llegó a Almacén (`rq_llego_a_almacen`,
-- 1.1): su validación (o su registro, si lo registró Requerimientos) o, si se
-- pasaba del metrado, el aviso «Ya puedes revisar».
CREATE OR REPLACE FUNCTION public.rq_marcar_en_atencion(p_id uuid, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rq public.requerimientos%rowtype;
begin
  if not (public.es_admin() or public.tiene_permiso('compras.crear')) then
    raise exception 'No tiene el permiso compras.crear para realizar esta operación' using errcode = 'insufficient_privilege';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  perform public.rq_exigir(v_rq.tipo, 'COMPRAR');
  if v_rq.estado = 'EN_ATENCION' then return p_id; end if;
  -- Lo que se pasa del metrado frena antes (regla 16): Almacén tampoco podía revisarlo.
  if v_rq.estado = 'POR_ATENDER' and public.insumos_fuera_de_metrado(p_id) is not null then
    raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: se compra cuando Almacén lo revise.',
      v_rq.numero, public.insumos_fuera_de_metrado(p_id) using errcode = 'check_violation';
  end if;
  if v_rq.estado = 'POR_ATENDER'
     and not public.entre_areas_deja_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', p_id, v_rq.numero,
                                            v_rq.codigo_interno, public.rq_llego_a_almacen(v_rq.id)) then
    raise exception 'Almacén todavía no revisó el stock del requerimiento %.', v_rq.numero using errcode = 'check_violation';
  end if;
  if v_rq.estado not in ('SIN_STOCK', 'POR_ATENDER') then
    raise exception 'El requerimiento % ya está %.', v_rq.numero, lower(replace(v_rq.estado, '_', ' '))
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  update public.requerimientos
     set estado = 'EN_ATENCION', en_atencion_en = now(), en_atencion_por = public.usuario_actual(),
         nota_logistica = nullif(btrim(coalesce(p_nota, '')), '')
   where id = p_id;
  perform public.fn_rq_avisar(v_rq, 'En compra: ' || v_rq.numero,
    case when v_rq.estado = 'POR_ATENDER'
         then case when v_rq.tipo = 'ADMINISTRACION' then 'La administradora' else 'Logística' end
              || ' lo compró sin tu revisión de stock. Cuando llegue, recepciónalo y márcalo listo en almacén; si tenías parte, revisa el stock para que '
              || case when v_rq.tipo = 'ADMINISTRACION' then 'ella' else 'Logística' end || ' lo sepa.'
         else 'Cuando el conductor lo deje, recepciónalo y márcalo listo en almacén.' end, 'ALMACEN');
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.emitir_compra_de_requerimientos(p_id uuid, p_lineas jsonb, p_proveedor_id uuid, p_referencia text, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_insumos  uuid[];
  v_tipos    text[];
  v_codigos  text[];
  v_malo     text;
  v_rqs      integer;
  v_motivo   text;
  v_codigo   text;
  v_numero   text;
  v_n        integer;
  v_rq       record;
begin
  perform public.exigir_permiso('compras.crear');
  if p_id is null or p_lineas is null or jsonb_typeof(p_lineas) <> 'array'
     or jsonb_array_length(p_lineas) not between 1 and 100 then
    raise exception 'Marca los insumos que compra esta orden: de uno a cien materiales.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x
              where jsonb_typeof(x) <> 'object' or jsonb_typeof(x->'insumos') is distinct from 'array'
                 or jsonb_array_length(x->'insumos') = 0
                 or coalesce(x->>'material_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Cada material de la orden cubre al menos un insumo de un requerimiento. Vuelve a cargar la pantalla.'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i
              where jsonb_typeof(i) <> 'string'
                 or (i #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'No se reconocieron los insumos marcados. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select array_agg((i #>> '{}')::uuid) into v_insumos
    from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i;
  if cardinality(v_insumos) > 300 then
    raise exception 'Una orden cubre hasta 300 insumos.' using errcode = 'check_violation';
  end if;
  if cardinality(v_insumos) <> (select count(distinct u) from unnest(v_insumos) u) then
    raise exception 'Un insumo va en una sola línea de la orden.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.requerimiento_lineas where id = any (v_insumos)) <> cardinality(v_insumos) then
    raise exception 'Alguno de los insumos marcados ya no está. Recarga la pantalla.' using errcode = 'check_violation';
  end if;

  -- Los RQ se bloquean en orden, para que dos órdenes a la vez no se crucen.
  perform 1 from public.requerimientos r
   where r.id in (select l.requerimiento_id from public.requerimiento_lineas l where l.id = any (v_insumos))
   order by r.id
     for update;

  -- Un tipo por orden, y lo compra quien le toca.
  select array_agg(distinct r.tipo) into v_tipos
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos);
  if cardinality(v_tipos) > 1 then
    raise exception 'Una orden junta insumos de requerimientos del mismo tipo: los de operación en una y los de Administración en otra.'
      using errcode = 'check_violation';
  end if;
  perform public.rq_exigir(v_tipos[1], 'COMPRAR');

  -- Cada RQ, revisado por Almacén o, pasados sus días, con el motivo que
  -- Logística acaba de dar (regla 17), y todavía abierto.
  v_malo := null;
  for v_rq in
    select distinct r.id, r.numero, r.codigo_interno, public.rq_llego_a_almacen(r.id) as desde
      from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
     where l.id = any (v_insumos) and r.estado = 'POR_ATENDER'
     order by r.numero
  loop
    -- Lo que se pasa del metrado frena antes (regla 16): Almacén tampoco podía revisarlo.
    if public.insumos_fuera_de_metrado(v_rq.id) is not null then
      raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: se compra cuando Almacén lo revise.',
        v_rq.numero, public.insumos_fuera_de_metrado(v_rq.id) using errcode = 'check_violation';
    end if;
    if not public.entre_areas_deja_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', v_rq.id, v_rq.numero,
                                          v_rq.codigo_interno, v_rq.desde) then
      v_malo := concat_ws(', ', v_malo, v_rq.numero);
    end if;
  end loop;
  if v_malo is not null then
    raise exception 'Almacén todavía no revisó el stock de %: la orden se genera con lo que falte.', v_malo
      using errcode = 'check_violation';
  end if;
  select string_agg(distinct r.numero || ' (' || lower(replace(r.estado, '_', ' ')) || ')', ', ') into v_malo
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos) and r.estado not in ('SIN_STOCK', 'EN_ATENCION', 'POR_ATENDER');
  if v_malo is not null then
    raise exception 'Ya no se compra para %: desmarca sus insumos.', v_malo using errcode = 'check_violation';
  end if;

  -- Lo que Almacén tiene completo no se compra.
  select string_agg(format('el %s del %s', l.item, r.numero), ', ' order by r.numero, l.item) into v_malo
    from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where l.id = any (v_insumos) and l.cantidad_en_stock is not null and l.cantidad_en_stock >= l.cantidad;
  if v_malo is not null then
    raise exception 'Almacén ya tiene completo %: no se compra. Desmárcalo.', v_malo using errcode = 'check_violation';
  end if;

  -- Un insumo que ya tiene su compra viva no se pisa; si esa compra se rechazó, queda libre.
  select string_agg(format('el %s del %s, en la %s', l.item, r.numero, public.nombre_de_oc(c.numero, c.referencia)), '; '
                    order by r.numero, l.item) into v_malo
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
    join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
   where l.id = any (v_insumos) and c.aprobacion not in ('RECHAZADA', 'ANULADA') and c.id <> p_id;
  if v_malo is not null then
    raise exception 'Ya va en otra compra: %. Desmárcalo o espera a que Gerencia la rechace o la anule.', v_malo
      using errcode = 'check_violation';
  end if;

  -- El motivo dice qué RQ atiende; el código es el de los RQ si es uno solo.
  select count(distinct r.id),
         array_agg(distinct public.normalizar_codigo_interno(r.codigo_interno))
    into v_rqs, v_codigos
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
   where l.id = any (v_insumos);
  if v_rqs = 1 then
    select 'Atiende el requerimiento ' || r.numero || ' de ' || coalesce(a.nombre, 'el área') || ': ' || r.justificacion,
           btrim(r.codigo_interno)
      into v_motivo, v_codigo
      from public.requerimientos r
      left join public.areas a on a.id = r.area_id
     where r.id = (select l.requerimiento_id from public.requerimiento_lineas l where l.id = v_insumos[1]);
  else
    select 'Atiende los requerimientos ' || string_agg(x.numero || ' (' || x.area || ')', ', ' order by x.numero) || '.',
           min(x.codigo)
      into v_motivo, v_codigo
      from (select distinct r.numero, coalesce(a.nombre, 'sin área') as area, btrim(r.codigo_interno) as codigo
              from public.requerimientos r
              join public.requerimiento_lineas l on l.requerimiento_id = r.id
              left join public.areas a on a.id = r.area_id
             where l.id = any (v_insumos)) x;
  end if;

  -- La OC es una directa más: Gerencia la aprueba y el conductor la recoge.
  perform public.emitir_compra_directa(
    p_id, p_proveedor_id, p_referencia, left(v_motivo, 500),
    (select jsonb_agg(jsonb_build_object('material_id', x->>'material_id', 'cantidad', x->'cantidad', 'precio', x->'precio',
                                         'con_igv', x->'con_igv'))
       from jsonb_array_elements(p_lineas) x),
    p_fecha, p_condicion, p_dias, p_moneda, p_con_factura, v_codigo);
  -- Con insumos de varios códigos, la orden no tiene uno propio: es el de cada insumo.
  if cardinality(v_codigos) > 1 then
    update public.ordenes_compra_materiales set codigo_interno = null where id = p_id and codigo_interno is not null;
  end if;
  select numero into v_numero from public.ordenes_compra_materiales where id = p_id;

  -- Cada insumo, a la línea de su material.
  update public.requerimiento_lineas l
     set orden_compra_id = p_id, orden_compra_detalle_id = d.id,
         atendida_en = now(), atendida_por = public.usuario_actual()
    from (select (i #>> '{}')::uuid as insumo, (x->>'material_id')::uuid as material
            from jsonb_array_elements(p_lineas) x, jsonb_array_elements(x->'insumos') i) s
    join public.orden_compra_material_detalles d
      on d.orden_compra_id = p_id and d.material_id = s.material and d.requerimiento_detalle_id is null
   where l.id = s.insumo;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_insumos) then
    raise exception 'No se pudieron enlazar todos los insumos a la orden. Recarga la pantalla.' using errcode = 'check_violation';
  end if;

  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).
  for v_rq in
    select distinct r.id from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
     where l.id = any (v_insumos) and r.estado in ('SIN_STOCK', 'POR_ATENDER')
  loop
    perform public.rq_marcar_en_atencion(v_rq.id, 'Orden ' || coalesce(v_numero, ''));
  end loop;
  return p_id;
end;
$function$;

-- La compra de un solo RQ (la de antes de las órdenes de varios RQ): la misma regla.
CREATE OR REPLACE FUNCTION public.emitir_compra_del_requerimiento(p_id uuid, p_requerimiento_id uuid, p_items smallint[], p_proveedor_id uuid, p_referencia text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq      public.requerimientos%rowtype;
  v_area    text;
  v_numero  text;
  v_ocupada text;
  v_lleno   text;
  v_n       integer;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_rq from public.requerimientos where id = p_requerimiento_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  perform public.rq_exigir(v_rq.tipo, 'COMPRAR');
  -- Lo que se pasa del metrado frena antes (regla 16): Almacén tampoco podía revisarlo.
  if v_rq.estado = 'POR_ATENDER' and public.insumos_fuera_de_metrado(v_rq.id) is not null then
    raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: se compra cuando Almacén lo revise.',
      v_rq.numero, public.insumos_fuera_de_metrado(v_rq.id) using errcode = 'check_violation';
  end if;
  if v_rq.estado = 'POR_ATENDER'
     and not public.entre_areas_deja_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', v_rq.id, v_rq.numero,
                                            v_rq.codigo_interno, public.rq_llego_a_almacen(v_rq.id)) then
    raise exception 'Almacén todavía no revisó el stock del requerimiento %: la orden se genera con lo que falte.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if v_rq.estado not in ('SIN_STOCK', 'EN_ATENCION', 'POR_ATENDER') then
    raise exception 'El requerimiento % ya está %: no se le generan más compras.', v_rq.numero,
      lower(replace(v_rq.estado, '_', ' ')) using errcode = 'check_violation';
  end if;
  if p_items is not null and exists (
       select 1 from unnest(p_items) i where not exists (
         select 1 from public.requerimiento_lineas l where l.requerimiento_id = p_requerimiento_id and l.item = i)) then
    raise exception 'Alguno de los insumos marcados no es de este requerimiento. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  -- Lo que Almacén tiene completo no se compra.
  if p_items is not null then
    select string_agg(l.item::text, ', ' order by l.item) into v_lleno
      from public.requerimiento_lineas l
     where l.requerimiento_id = p_requerimiento_id and l.item = any (p_items)
       and l.cantidad_en_stock is not null and l.cantidad_en_stock >= l.cantidad;
    if v_lleno is not null then
      raise exception '%', case when position(',' in v_lleno) = 0
        then format('Almacén ya tiene completo el insumo %s: no se compra. Desmárcalo.', v_lleno)
        else format('Almacén ya tiene completos los insumos %s: no se compran. Desmárcalos.', v_lleno) end
        using errcode = 'check_violation';
    end if;
  end if;
  -- Un insumo que ya tiene su compra viva no se pisa; si esa compra se rechazó,
  -- queda libre. Sin lista, se toman los libres y los ocupados se dejan en paz.
  if p_items is not null then
    select string_agg(l.item::text, ', ' order by l.item) into v_ocupada
      from public.requerimiento_lineas l
      join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
     where l.requerimiento_id = p_requerimiento_id and c.aprobacion not in ('RECHAZADA', 'ANULADA') and c.id <> p_id
       and l.item = any (p_items);
    if v_ocupada is not null then
      raise exception 'Los insumos % ya tienen su orden de compra: desmárcalos o espera a que Gerencia la rechace.', v_ocupada
        using errcode = 'check_violation';
    end if;
  end if;
  if not exists (
       select 1 from public.requerimiento_lineas l
       left join public.ordenes_compra_materiales c on c.id = l.orden_compra_id
      where l.requerimiento_id = p_requerimiento_id
        and (p_items is null or l.item = any (p_items))
        and coalesce(l.cantidad_en_stock, 0) < l.cantidad
        and (c.id is null or c.id = p_id or c.aprobacion in ('RECHAZADA', 'ANULADA'))) then
    raise exception 'Lo que falta del requerimiento % ya tiene su orden de compra.', v_rq.numero using errcode = 'check_violation';
  end if;
  -- La OC es una directa más: Gerencia la aprueba y el conductor la recoge. El
  -- motivo y el código interno salen del RQ. Un reintento devuelve la misma OC.
  select nombre into v_area from public.areas where id = v_rq.area_id;
  perform public.emitir_compra_directa(
    p_id, p_proveedor_id, p_referencia,
    left('Atiende el requerimiento ' || v_rq.numero || ' de ' || coalesce(v_area, 'el área') || ': ' || v_rq.justificacion, 500),
    p_detalles, p_fecha, p_condicion, p_dias, p_moneda, p_con_factura, v_rq.codigo_interno);
  select numero into v_numero from public.ordenes_compra_materiales where id = p_id;
  update public.requerimiento_lineas l
     set orden_compra_id = p_id, atendida_en = now(), atendida_por = public.usuario_actual()
   where l.requerimiento_id = p_requerimiento_id
     and (p_items is null or l.item = any (p_items))
     and coalesce(l.cantidad_en_stock, 0) < l.cantidad
     and (l.orden_compra_id is null
          or exists (select 1 from public.ordenes_compra_materiales c where c.id = l.orden_compra_id and c.aprobacion in ('RECHAZADA', 'ANULADA')));
  get diagnostics v_n = row_count;
  -- El RQ pasa a EN ATENCIÓN con la función del circuito (avisa a Almacén).
  if v_rq.estado in ('SIN_STOCK', 'POR_ATENDER') then
    perform public.rq_marcar_en_atencion(p_requerimiento_id, 'Orden ' || coalesce(v_numero, ''));
  end if;
  return p_id;
end;
$function$;

-- 3.1 La OC que llega a Gerencia «sin revisión de stock»: la que compra algún
-- RQ que se compró sin la revisión de Almacén (tiene el pendiente de la regla
-- 17). Por cada RQ, cómo está: si Almacén lo revisó después (anotó línea por
-- línea lo que tenía) y qué tenía de lo que compra esa orden, o si lo dio por
-- «Listo en almacén» o entregado sin revisarlo, que dice que la orden puede
-- sobrar. Un RQ de antes de esta entrega sin revisión no tiene pendiente: no se
-- marca. Solo de las OC que ve quien pregunta.
create or replace function public.compras_sin_revision_de_stock(p_compras uuid[])
returns table (compra uuid, requerimiento text, estado text, revisado_tarde boolean, tenia text)
language plpgsql
stable
security definer
rows 5
set search_path to 'public', 'pg_temp'
as $$
begin
  if public.usuario_actual() is null or cardinality(coalesce(p_compras, '{}'::uuid[])) = 0 then
    return;
  end if;
  if cardinality(p_compras) > 500 then
    raise exception 'Se pregunta por hasta 500 órdenes a la vez.' using errcode = 'check_violation';
  end if;
  return query
  select c.compra, r.numero, r.estado,
         exists (select 1 from public.requerimiento_lineas x
                  where x.requerimiento_id = r.id and x.stock_revisado_en is not null),
         (select string_agg(rtrim(to_char(x.cantidad_en_stock, 'FM999999990.999'), '.') || ' ' || coalesce(um.codigo, '') || ' ' || x.descripcion,
                            '; ' order by x.item)
            from public.requerimiento_lineas x
            left join public.unidades_medida um on um.id = x.unidad_medida_id
           where x.requerimiento_id = r.id and x.orden_compra_id = c.compra
             and x.stock_revisado_en is not null and x.cantidad_en_stock > 0)
    from (select distinct l.orden_compra_id as compra, l.requerimiento_id
            from public.requerimiento_lineas l
           where l.orden_compra_id = any (p_compras)) c
    join public.requerimientos r on r.id = c.requerimiento_id
   where r.estado <> 'ANULADO'
     and exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = 'STOCK_REVISADO_PARA_COMPRAR' and p.documento_tipo = 'REQUERIMIENTO'
                    and p.documento_id = r.id and p.estado in ('ABIERTO', 'CERRADO'))
     and public.ve_la_orden_de_compra(c.compra)
   order by c.compra, r.numero;
end;
$$;
comment on function public.compras_sin_revision_de_stock(uuid[]) is
  'De las OC pedidas que ve quien llama, cada RQ que compran sin la revisión de stock de Almacén (regla 17): cómo está el RQ, si Almacén lo revisó después y qué tenía de lo que compra esa orden. Gerencia la ve así al aprobar.';
revoke all on function public.compras_sin_revision_de_stock(uuid[]) from public, anon;
grant execute on function public.compras_sin_revision_de_stock(uuid[]) to authenticated;

-- 3.2 Los pendientes de las reglas 15 y 17 se cierran solos. Lo que cierra:
--   · regla 15: Requerimientos lo valida (también por `completar_y_validar_pedido`),
--     o el RQ se anula;
--   · regla 17: Almacén revisa el stock, o el RQ llega a «Listo en almacén»
--     (lo marca Almacén), se entrega o se anula: ya no hay stock que revisar.
create or replace function public.fn_entre_areas_rq_cierra()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if (old.validado_en is null and new.validado_en is not null) or new.estado = 'ANULADO' then
    perform public.entre_areas_cerrar('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', new.id);
  end if;
  if (old.revision_stock_en is null and new.revision_stock_en is not null)
     or (new.estado is distinct from old.estado and new.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO')) then
    perform public.entre_areas_cerrar('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', new.id);
  end if;
  return null;
end;
$$;
comment on function public.fn_entre_areas_rq_cierra() is
  'Cierra los pendientes de las reglas 15 y 17 del RQ cuando el área hace su paso (validar, revisar el stock) o el RQ ya no lo necesita (listo, entregado, anulado).';
revoke all on function public.fn_entre_areas_rq_cierra() from public, anon, authenticated;

create or replace trigger trg_entre_areas_rq_cierra
  after update on public.requerimientos
  for each row
  when ((old.validado_en is null and new.validado_en is not null)
        or (old.revision_stock_en is null and new.revision_stock_en is not null)
        or (new.estado is distinct from old.estado and new.estado in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO')))
  execute function public.fn_entre_areas_rq_cierra();

-- 4. Regla 20: Logística compra el material con la unidad «por confirmar» ---------------------------
-- 4.1 El alta de Logística devuelve el material que ya está, aunque su unidad
-- siga por confirmar, si la regla lo deja: queda el pendiente para Almacén.
CREATE OR REPLACE FUNCTION public.logistica_alta_material(p_id uuid, p_descripcion text, p_categoria_id uuid, p_unidad_id uuid, p_especificacion text DEFAULT NULL::text)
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
    -- Regla 20: con su unidad por confirmar se usa igual si la regla no frena.
    -- El pendiente no se abre aquí, que todavía no hay compra: lo abre la línea
    -- de la OC al guardarse (`fn_oc_linea_origen`).
    if v_material.unidad_pendiente
       and coalesce((select g.modo from public.reglas_entre_areas g where g.codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL'), 'FRENA') = 'FRENA' then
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
$function$;

-- 4.2 La línea de la OC acepta el material con la unidad por confirmar si la
-- regla lo deja. Lo demás, igual.
CREATE OR REPLACE FUNCTION public.fn_oc_linea_origen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_origen   text;
  v_codigo   text;
  v_area     uuid;
  v_material public.materiales%rowtype;
begin
  select origen, codigo_interno, area_id into v_origen, v_codigo, v_area from public.ordenes_compra_materiales where id = new.orden_compra_id;
  if new.requerimiento_detalle_id is null then
    if v_origen is distinct from 'DIRECTA' then
      raise exception 'Una línea sin requerimiento solo va en una orden de compra directa.' using errcode = 'check_violation';
    end if;
    select * into v_material from public.materiales where id = new.material_id and activo;
    if not found then
      raise exception 'Elige un material activo del catálogo de Almacén, con su unidad definida.' using errcode = 'check_violation';
    end if;
    -- Regla 20: la unidad por confirmar no frena la compra si la regla lo deja;
    -- el pendiente le queda a Almacén. Se lee con `for update`, como la que la confirma.
    -- La OC de un área administrativa no pasa por Almacén: ahí la unidad sigue frenando.
    if v_material.unidad_pendiente then
      select * into v_material from public.materiales where id = new.material_id for update;
      if v_material.unidad_pendiente and v_area is not null then
        raise exception 'Elige un material activo del catálogo de Almacén, con su unidad definida.' using errcode = 'check_violation';
      end if;
      if v_material.unidad_pendiente
         and not public.entre_areas_deja_seguir('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIAL', v_material.id,
                                                v_material.descripcion, v_codigo, null,
                                                'Logística lo compró con la unidad por confirmar.') then
        raise exception 'Elige un material activo del catálogo de Almacén, con su unidad definida.' using errcode = 'check_violation';
      end if;
    end if;
  else
    if v_origen = 'DIRECTA' then
      raise exception 'Una orden de compra directa no lleva líneas de requerimiento.' using errcode = 'check_violation';
    end if;
    select om.material_id into new.material_id
      from public.requerimiento_material_detalles d
      join public.ot_materiales om on om.id = d.ot_material_id
     where d.id = new.requerimiento_detalle_id;
  end if;
  return new;
end;
$function$;

-- 4.3 Recibir la compra de ese material confirma su unidad: Almacén lo cuenta
-- en ella, como al ingresarlo por la planilla. Solo el que se compró por
-- confirmar (tiene su pendiente abierto).
create or replace function public.fn_entre_areas_unidad_al_recibir()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.materiales m
     set unidad_pendiente = false
   where m.id = new.material_id and m.unidad_pendiente
     and exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and p.documento_tipo = 'MATERIAL'
                    and p.documento_id = new.material_id and p.estado = 'ABIERTO');
  return null;
end;
$$;
comment on function public.fn_entre_areas_unidad_al_recibir() is
  'Al recibir la compra de un material que Logística compró con la unidad por confirmar (regla 20), Almacén lo cuenta en esa unidad: queda confirmada y su pendiente se cierra.';
revoke all on function public.fn_entre_areas_unidad_al_recibir() from public, anon, authenticated;

create or replace trigger trg_entre_areas_unidad_al_recibir
  after insert on public.movimientos_materiales
  for each row
  when (new.tipo = 'INGRESO' and new.origen = 'COMPRA')
  execute function public.fn_entre_areas_unidad_al_recibir();

-- 4.4 El pendiente se cierra cuando la unidad se confirma, por el camino que
-- sea (la revisión del RQ, el kardex, el catálogo, la recepción), o cuando el
-- material se desactiva.
create or replace function public.fn_entre_areas_material_cierra()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.entre_areas_cerrar('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIAL', new.id);
  return null;
end;
$$;
comment on function public.fn_entre_areas_material_cierra() is
  'Cierra el pendiente de la regla 20 cuando la unidad del material se confirma o el material se desactiva.';
revoke all on function public.fn_entre_areas_material_cierra() from public, anon, authenticated;

create or replace trigger trg_entre_areas_material_cierra
  after update on public.materiales
  for each row
  when (old.unidad_pendiente and (not new.unidad_pendiente or not new.activo))
  execute function public.fn_entre_areas_material_cierra();

-- 4.5 Si la compra del material por confirmar se rechaza o se anula, y ninguna
-- otra compra viva lo trae, ya no llega nada que Almacén cuente: el pendiente
-- se cierra (no se borra) y la unidad sigue por confirmar, como antes de la
-- compra. Con otra compra viva del mismo material, sigue abierto.
create or replace function public.fn_entre_areas_unidad_sin_compra()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_material uuid;
begin
  -- Al rechazarla o anularla, sus líneas pasan a `lineas_rechazadas` o
  -- `lineas_anuladas` (rechazar_compra y anular_orden_compra las quitan del detalle).
  for v_material in
    select distinct m.id
      from (select d.material_id from public.orden_compra_material_detalles d where d.orden_compra_id = new.id
            union
            select (x ->> 'material_id')::uuid
              from jsonb_array_elements(coalesce(new.lineas_rechazadas, '[]'::jsonb) || coalesce(new.lineas_anuladas, '[]'::jsonb)) x) c
      join public.materiales m on m.id = c.material_id
     where m.unidad_pendiente
       and exists (select 1 from public.pendientes_entre_areas p
                    where p.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and p.documento_tipo = 'MATERIAL'
                      and p.documento_id = m.id and p.estado = 'ABIERTO')
       and not exists (select 1
                         from public.orden_compra_material_detalles o
                         join public.ordenes_compra_materiales oc on oc.id = o.orden_compra_id
                        where o.material_id = m.id and oc.id <> new.id
                          and oc.anulada_en is null and oc.aprobacion is distinct from 'RECHAZADA'
                          and oc.recibida_en is null)
  loop
    perform public.entre_areas_cerrar('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIAL', v_material);
  end loop;
  return null;
end;
$$;
comment on function public.fn_entre_areas_unidad_sin_compra() is
  'Cierra el pendiente de la regla 20 cuando se rechaza o se anula la compra del material por confirmar y no queda otra compra viva que lo traiga.';
revoke all on function public.fn_entre_areas_unidad_sin_compra() from public, anon, authenticated;

create or replace trigger trg_entre_areas_unidad_sin_compra
  after update on public.ordenes_compra_materiales
  for each row
  when ((new.aprobacion is distinct from old.aprobacion and new.aprobacion in ('RECHAZADA', 'ANULADA'))
        or (old.anulada_en is null and new.anulada_en is not null))
  execute function public.fn_entre_areas_unidad_sin_compra();

-- 5. Lo que las pantallas necesitan -----------------------------------------------------------------
-- 5.1 Cómo va la espera de cada RQ con las reglas 15 y 17: desde cuándo espera,
-- cuántos días hábiles lleva, qué día puede seguir y si ya siguió sin el paso
-- del otro área. Solo de los RQ que ve quien pregunta.
create or replace function public.requerimientos_entre_areas(p_ids uuid[])
returns table (requerimiento uuid, regla text, modo text, dias_de_espera integer, desde timestamptz,
               dias_habiles integer, sigue_el date, puede_seguir boolean, siguio boolean)
language plpgsql
stable
security definer
rows 20
set search_path to 'public', 'pg_temp'
as $$
declare
  v_hoy constant date := (now() at time zone 'America/Lima')::date;
begin
  if public.usuario_actual() is null or cardinality(coalesce(p_ids, '{}'::uuid[])) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 1000 then
    raise exception 'Se pregunta por hasta 1000 requerimientos a la vez.' using errcode = 'check_violation';
  end if;
  return query
  with rq as (
    select r.id, r.estado, r.validado_en, r.creado_en, r.revision_stock_en,
           -- Lo que igual frena: el pedido sin el área que lo necesita (Requerimientos
           -- la elige al validarlo) o lo que se pasa del metrado (regla 16).
           (r.estado = 'PEDIDO' and (r.area_id is null or exists (
              select 1 from public.areas a where a.id = r.area_id and a.requerimiento is distinct from r.tipo)))
           or (r.estado in ('PEDIDO', 'POR_ATENDER') and public.insumos_fuera_de_metrado(r.id) is not null) as frenado
      from public.requerimientos r
     where r.id = any (p_ids) and r.estado <> 'ANULADO' and public.ve_el_requerimiento(r.id)
  ),
  esperas as (
    -- El pedido que espera su validación, o el que ya siguió sin ella.
    select rq.id, 'PEDIDO_VALIDADO_PARA_ALMACEN'::text as regla, rq.creado_en as desde, rq.frenado
      from rq
     where rq.estado = 'PEDIDO'
        or (rq.validado_en is null and exists (
              select 1 from public.pendientes_entre_areas p
               where p.regla_codigo = 'PEDIDO_VALIDADO_PARA_ALMACEN' and p.documento_tipo = 'REQUERIMIENTO'
                 and p.documento_id = rq.id and p.estado = 'ABIERTO'))
    union all
    -- El RQ que espera la revisión de stock, o el que Logística compró sin ella.
    select rq.id, 'STOCK_REVISADO_PARA_COMPRAR', public.rq_llego_a_almacen(rq.id), rq.frenado
      from rq
     where rq.estado = 'POR_ATENDER'
        or (rq.revision_stock_en is null and exists (
              select 1 from public.pendientes_entre_areas p
               where p.regla_codigo = 'STOCK_REVISADO_PARA_COMPRAR' and p.documento_tipo = 'REQUERIMIENTO'
                 and p.documento_id = rq.id and p.estado = 'ABIERTO'))
  )
  select e.id, e.regla, g.modo, g.dias_de_espera::integer, e.desde,
         greatest(public.dias_habiles_entre((e.desde at time zone 'America/Lima')::date, v_hoy), 0),
         case when g.modo = 'ESPERA' and not e.frenado
              then public.sumar_dias_habiles((e.desde at time zone 'America/Lima')::date, g.dias_de_espera) end,
         case when e.frenado then false
              else case g.modo when 'AVISA' then true when 'SE_QUITA' then true
              when 'ESPERA' then public.dias_habiles_entre((e.desde at time zone 'America/Lima')::date, v_hoy) >= g.dias_de_espera
              else false end end,
         exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = e.regla and p.documento_tipo = 'REQUERIMIENTO'
                    and p.documento_id = e.id and p.estado = 'ABIERTO')
    from esperas e
    join public.reglas_entre_areas g on g.codigo = e.regla;
end;
$$;
comment on function public.requerimientos_entre_areas(uuid[]) is
  'Para cada RQ pedido que ve quien llama: cómo va su espera con la regla 15 (el pedido sin validar) y la 17 (el RQ sin revisión de stock). puede_seguir dice si la regla ya deja seguir; siguio, si ya siguió sin el paso del otro área y su pendiente sigue abierto.';
revoke all on function public.requerimientos_entre_areas(uuid[]) from public, anon;
grant execute on function public.requerimientos_entre_areas(uuid[]) to authenticated;

-- 5.2 El pedido o la compra abiertos del mismo material, para que la compra
-- directa, «Llegó material» y el ingreso general se unan a ellos en vez de
-- duplicarlos. Con el RLS de quien pregunta: cada puesto ve solo lo suyo.
create or replace function public.abiertos_del_material(p_materiales uuid[])
returns table (material uuid, tipo text, documento uuid, numero text, codigo_interno text, cantidad numeric, estado text)
language plpgsql
stable
security invoker
rows 20
set search_path to 'public'
as $$
begin
  if cardinality(coalesce(p_materiales, '{}'::uuid[])) = 0 then
    return;
  end if;
  if cardinality(p_materiales) > 200 then
    raise exception 'Se pregunta por hasta 200 materiales a la vez.' using errcode = 'check_violation';
  end if;
  return query
  (select l.material_id, 'REQUERIMIENTO'::text, r.id, r.numero, r.codigo_interno,
          (l.cantidad - coalesce(l.cantidad_en_stock, 0))::numeric, r.estado
     from public.requerimiento_lineas l
     join public.requerimientos r on r.id = l.requerimiento_id
    where l.material_id = any (p_materiales)
      and r.estado in ('POR_ATENDER', 'SIN_STOCK', 'EN_ATENCION')
      and coalesce(l.cantidad_en_stock, 0) < l.cantidad
      and (l.orden_compra_id is null
           or exists (select 1 from public.ordenes_compra_materiales c
                       where c.id = l.orden_compra_id and c.aprobacion in ('RECHAZADA', 'ANULADA')))
    order by r.creado_en
    limit 50)
  union all
  (select d.material_id, 'ORDEN_COMPRA'::text, c.id, public.nombre_de_oc(c.numero, c.referencia), c.codigo_interno,
          v.cantidad_pendiente::numeric, c.aprobacion
     from public.v_orden_compra_material_pendiente v
     join public.orden_compra_material_detalles d on d.id = v.id
     join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    where d.material_id = any (p_materiales)
      and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
      and v.cantidad_pendiente > 0
    order by c.creado_en
    limit 50);
end;
$$;
comment on function public.abiertos_del_material(uuid[]) is
  'El RQ abierto que todavía pide ese material sin compra viva, y la OC aprobada que todavía no termina de llegar. Con el RLS de quien llama. La usan la compra directa, «Llegó material» y el ingreso general para unirse a ellos.';
revoke all on function public.abiertos_del_material(uuid[]) from public, anon;
grant execute on function public.abiertos_del_material(uuid[]) to authenticated;

-- 5.3 El recorrido del RQ dice desde cuándo lo tiene Almacén con la misma hora
-- que la regla 17. Contaba desde el registro, la validación o el último visto, y
-- no veía la cantidad corregida, el metrado ampliado ni el RQ anterior anulado:
-- en Atención, Logística leía «Almacén · hace 10 días» junto a «desde el 21/12
-- puedes comprarlo sin esperar». Se cambia solo esa expresión (y su comentario)
-- dentro de `recorrido_de_requerimientos`, que es larga: con la guarda de su
-- texto, como las de la sección 0, y sin tocar nada más. Idempotente. Su texto
-- entero ya no está en un archivo: quien la redefina parte de
-- `pg_get_functiondef` de una base con esta migración, no de la 20261203400000.
do $$
declare
  antes constant text := 'bcec9cd30cf6b255f99c1e0e5c660643';
  despues constant text := '7a26570ea5e77d70acde8a4a6298edcf';
  viejo constant text := E'             -- Almacén lo tiene desde el registro o desde el último visto del metrado. Si\n'
    || E'             -- lo soltó otra cosa (una cantidad corregida, el metrado ampliado), cuenta\n'
    || E'             -- desde antes: el metrado no guarda la hora de su cambio.\n'
    || E'             when q.estado = \'POR_ATENDER\' then\n'
    || E'               greatest(q.creado_en, q.validado_en, (select max(s.decidido_en) from sustentos s where s.rq = q.id))\n';
  nuevo constant text := E'             -- Almacén lo tiene desde que le llegó: la validación o el último\n'
    || E'             -- «Ya puedes revisar», la misma hora con que cuenta la regla 17.\n'
    || E'             when q.estado = \'POR_ATENDER\' then\n'
    || E'               public.rq_llego_a_almacen(q.id)\n';
  v_oid oid := to_regprocedure('public.recorrido_de_requerimientos(uuid[])');
  huella text;
  definicion text;
begin
  if v_oid is null then
    raise exception 'Falta la función recorrido_de_requerimientos: esta base no tiene las migraciones anteriores.';
  end if;
  select md5(replace(prosrc, E'\r', '')) into huella from pg_proc where oid = v_oid;
  if huella = despues then
    return;
  end if;
  if huella <> antes then
    raise exception 'La función recorrido_de_requerimientos no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  definicion := replace(pg_get_functiondef(v_oid), E'\r', '');
  if position(viejo in definicion) = 0 then
    raise exception 'recorrido_de_requerimientos no trae la expresión que se cambia: no se toca.';
  end if;
  execute replace(definicion, viejo, nuevo);
  select md5(replace(prosrc, E'\r', '')) into huella from pg_proc where oid = v_oid;
  if huella <> despues then
    raise exception 'recorrido_de_requerimientos no quedó como se esperaba (huella %).', huella;
  end if;
end $$;

-- 6. Las reglas 15, 17 y 20 gobiernan su candado y pasan a su modo aprobado ------------------------
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = v.motivo,
       permiso_que_debe = v.debe, paso = v.paso, documento_tipo = v.tipo, documento_tabla = v.tabla,
       permiso_que_espera = v.espera, funcion_que_ve = v.ve
  from (values
    ('PEDIDO_VALIDADO_PARA_ALMACEN', true, 'requerimientos.validar',
     'Valida el pedido que Almacén revisó sin tu validación.', 'REQUERIMIENTO', 'requerimientos',
     'almacen.recibir', 've_el_requerimiento'),
    ('STOCK_REVISADO_PARA_COMPRAR', true, 'almacen.recibir',
     'Revisa el stock del requerimiento que se compró sin tu revisión.', 'REQUERIMIENTO', 'requerimientos',
     'compras.crear', 've_el_requerimiento'),
    ('UNIDAD_CONFIRMADA_DEL_MATERIAL', false, 'almacen.recibir',
     'La unidad del material que se compró por confirmar se confirma al recibir esa compra.', 'MATERIAL', 'materiales',
     null, null)
  ) as v(codigo, motivo, debe, paso, tipo, tabla, espera, ve)
 where r.codigo = v.codigo and r.modo = 'FRENA'
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, v.motivo, v.debe, v.paso, v.tipo, v.tabla, v.espera, v.ve);

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'PEDIDO_VALIDADO_PARA_ALMACEN', 'ESPERA', 2,
          'Entrega 4 del plan de áreas independientes: pasados 2 días hábiles, Almacén revisa el pedido sin validar con un motivo, y Requerimientos lo valida después.'),
      (2, 'STOCK_REVISADO_PARA_COMPRAR', 'ESPERA', 2,
          'Entrega 4 del plan de áreas independientes: pasados 2 días hábiles, Logística compra el RQ sin revisión de stock con un motivo, y la OC llega a Gerencia marcada.'),
      (3, 'UNIDAD_CONFIRMADA_DEL_MATERIAL', 'AVISA', null,
          'Entrega 4 del plan de áreas independientes: Logística compra el material con la unidad por confirmar, y Almacén la confirma al recibir.')
    ) as v(orden, codigo, modo, dias, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, r.modo, r.dias, r.motivo);
    end if;
  end loop;
end $$;
