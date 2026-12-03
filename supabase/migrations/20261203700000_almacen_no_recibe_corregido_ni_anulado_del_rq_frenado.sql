-- =============================================================================
-- ALMACÉN NO RECIBE «CORREGIDO» NI «ANULADO» DEL RQ QUE NUNCA LE LLEGÓ
-- -----------------------------------------------------------------------------
-- Desde la migración 20261203500000, el requerimiento de unidad que nace
-- pasándose del metrado de Diseño no le llega a Almacén: espera el sustento y el
-- visto de Requerimientos, y Almacén recibe «Ya puedes revisar» cuando queda
-- libre. Pero si en ese tiempo alguien lo corregía o lo anulaba,
-- `corregir_requerimiento` y `anular_requerimiento` le mandaban a Almacén
-- «Requerimiento corregido» o «Requerimiento anulado» de un RQ que nunca le
-- había llegado y que todavía no podía revisar.
--
-- Quedó anotado en el PR #340 como pendiente que venía de antes. DKS pidió
-- corregirlo el 2026-12-03 («Sí, arreglarlo»).
--
-- Ahora los dos avisos a Almacén salen solo si ya le había llegado el RQ: si
-- recibió «Requerimiento por revisar» o «Ya puedes revisar». El aviso es la
-- marca, la misma que usa `rq_avisar_los_que_quedan_libres`. Si el RQ que
-- Almacén nunca recibió ya no se pasa del metrado después de corregirlo, recibe
-- «Ya puedes revisar» en vez de «corregido»; si sigue pasándose, nada. Lo manda
-- la corrección misma, no solo el disparador diferido: un RQ puede haber quedado
-- libre sin aviso (un material que pasó de accesorios a consumibles, lo vio el
-- auditor), y así la pantalla no dice que a Almacén le llegó algo que no le
-- llegó. Al anular, se mira antes si espera el visto: si ya estaba libre,
-- Almacén lo ve en Atención y sí recibe «anulado». Lo demás no cambia:
-- Logística, quien lo pidió y Requerimientos reciben lo mismo que antes, y el RQ
-- que Almacén ya tenía le sigue avisando aunque después se pase del metrado.
--
-- Se reemplazan las dos funciones con el cuerpo que hoy está en producción y
-- esa condición; la función que la mira es nueva. Idempotente: una guarda por
-- md5 se detiene si alguna de las dos cambió desde que se escribió esta
-- migración. Sin `drop` y sin tocar datos. Para deshacerla: volver a correr las
-- definiciones de `corregir_requerimiento` (20261201100000) y
-- `anular_requerimiento` (20261201100000) que guarda el respaldo de antes de
-- aplicarla; la función nueva puede quedarse, nadie más la llama.
-- =============================================================================

do $$
declare v text;
begin
  select md5(replace(prosrc, E'\r', '')) into v from pg_proc where oid = 'public.corregir_requerimiento(uuid,uuid,text,text,text,jsonb)'::regprocedure;
  if v not in ('5ebfcddb44fcc63f540c6a2cf7aaad7a', '6880fcbab4a273fcc51f2b409b5f1b21') then
    raise exception 'corregir_requerimiento cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v;
  end if;
  select md5(replace(prosrc, E'\r', '')) into v from pg_proc where oid = 'public.anular_requerimiento(uuid,text)'::regprocedure;
  if v not in ('c140223d6ef111f4c465c1dc9792c159', '970689f1314b1b21e2e9294eb8ac9f93') then
    raise exception 'anular_requerimiento cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v;
  end if;
end $$;

-- El RQ por atender que se mide contra el metrado y al que Almacén todavía no
-- recibió: ni «Requerimiento por revisar» al registrarse o validarse, ni «Ya
-- puedes revisar» al quedar libre. El aviso es la marca de que le llegó, la
-- misma que usa `rq_avisar_los_que_quedan_libres`.
create or replace function public.rq_almacen_todavia_no_lo_recibe(p_rq public.requerimientos)
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $function$
  select p_rq.estado = 'POR_ATENDER' and coalesce(p_rq.con_metrado, false)
     and not exists (select 1 from public.notificaciones n
                      where n.origen_id = p_rq.id
                        and n.titulo in ('Requerimiento por revisar: ' || p_rq.numero, 'Ya puedes revisar: ' || p_rq.numero));
$function$;
-- La llaman funciones `security definer`; nadie la llama desde la pantalla.
revoke all on function public.rq_almacen_todavia_no_lo_recibe(public.requerimientos) from public, anon, authenticated;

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
  -- Del RQ que Almacén nunca recibió (20261203700000): si todavía se pasa del
  -- metrado, nada; si ya no, «Ya puedes revisar», igual que
  -- `rq_avisar_los_que_quedan_libres`, que al confirmarse ve esa marca y no lo repite.
  if not public.rq_almacen_todavia_no_lo_recibe(v_rq) then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento corregido: ' || v_rq.numero, left(btrim(p_motivo), 200),
                                case when v_rq.estado in ('POR_ATENDER', 'LISTO_EN_ALMACEN') then 'ALMACEN' else 'LOGISTICA' end);
  elsif public.insumos_fuera_de_metrado(p_id) is null then
    perform public.fn_rq_avisar(v_rq, 'Ya puedes revisar: ' || v_rq.numero,
      'Ya no espera el visto de Requerimientos. Revisa el stock del requerimiento.', 'ALMACEN');
  end if;
  -- También después de validado: lo que Requerimientos cambió de lo que pidió, quien lo pidió tiene que saberlo.
  if (v_rq.estado = 'PEDIDO' or v_rq.validado_en is not null) and v_rq.creado_por is distinct from public.usuario_actual() then
    perform public.fn_rq_avisar(v_rq, 'Requerimientos corrigió tu pedido: ' || v_rq.numero, left(btrim(p_motivo), 200), 'EMISOR');
  end if;
  return p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.anular_requerimiento(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rq public.requerimientos%rowtype;
        v_frenado boolean;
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
  -- Antes de anularlo: ¿espera el visto sin que Almacén lo haya recibido nunca? (20261203700000)
  v_frenado := public.rq_almacen_todavia_no_lo_recibe(v_rq) and public.insumos_fuera_de_metrado(p_id) is not null;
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
  -- A Almacén no le llega del RQ que espera el visto y que nunca le llegó.
  if not v_frenado then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento anulado: ' || v_rq.numero, btrim(p_motivo), 'ALMACEN');
  end if;
  return p_id;
end;
$function$;

-- Los permisos no cambian: `create or replace` los conserva.
do $$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.corregir_requerimiento(uuid,uuid,text,text,text,jsonb)'::regprocedure) <> '6880fcbab4a273fcc51f2b409b5f1b21' then
    raise exception 'corregir_requerimiento no quedó como esta migración la escribe.';
  end if;
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.anular_requerimiento(uuid,text)'::regprocedure) <> '970689f1314b1b21e2e9294eb8ac9f93' then
    raise exception 'anular_requerimiento no quedó como esta migración la escribe.';
  end if;
end $$;
