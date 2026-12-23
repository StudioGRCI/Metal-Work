-- =============================================================================
-- LAS COMPRAS NO SE QUEDAN ATASCADAS (supervisión del 23/12/2026, punto 05)
-- -----------------------------------------------------------------------------
-- Cinco errores que dejaban una orden de compra sin salida, o que mandaban a la
-- persona equivocada. Cada uno se volvió a comprobar con la cuenta del puesto:
--
--   1. LO QUE FALTA DE UNA COMPRA QUE TRAJO EL CONDUCTOR NO SE PODÍA RECIBIR.
--      El conductor la deja, Almacén valida que llegaron 150 de 200 y, cuando
--      llegan los otros 50, no había dónde anotarlos: «Ingresos por validar» ya
--      no la tiene, y «Recibir» del Control de compras (regla 18) solo ofrecía
--      las que no fueron con el conductor. La base sí los aceptaba; faltaba la
--      puerta. `lineas_por_recibir_sin_entrega` ofrece también lo que falta de
--      la compra que el conductor ya dejó. Lo que espera su validación sigue
--      saliendo solo en «Ingresos por validar».
--
--   2. GERENCIA PODÍA RECHAZAR UNA COMPRA QUE YA ESTABA EN MANOS DEL CONDUCTOR.
--      Logística corrige el precio de una OC aprobada, la OC vuelve a «Por
--      aprobar» sin salir de la lista del conductor y Gerencia la rechaza: se
--      borraban sus líneas y nada más. Por recoger, el conductor la seguía
--      viendo, vacía, y podía salir por ella; ya recogida, no la podía dejar ni
--      Almacén recibir; con la factura registrada, la factura quedaba por pagar
--      contra una OC sin líneas. Ahora:
--        · por recoger, o con el conductor en camino: se rechaza, sale de la
--          lista y al conductor le llega el aviso de no recogerla, igual que al
--          anularla;
--        · ya recogida o ya en Almacén, con su guía vigente, con la factura de
--          Contabilidad, con la boleta de una parte o con un pago de Tesorería:
--          no se rechaza, y el mensaje dice la salida. Siempre queda una: Logística corrige y
--          Gerencia la aprueba.
--      Y el conductor no sale a recoger (ni marca recogida) una compra que
--      volvió a esperar a Gerencia. Si ya había salido cuando cambió el precio,
--      termina de recogerla: el material ya viene.
--      De paso, `fn_compra_recojo` deja de saltarse sus guardas cuando una
--      compra por recoger se queda sin recojo sin ninguna de sus señales (una
--      comparación con null): lo vio el check nuevo. Ninguna pantalla lo hacía.
--
--   3. REPOSICIÓN MANDABA COMPRAR LO QUE EL PROVEEDOR DEBE REPONER. «En camino»
--      era lo comprado menos lo que entró, sin mirar lo devuelto. Se lee de
--      `cuenta_de_la_linea_de_compra`, la misma cuenta de la validación del
--      ingreso, los plazos y el Control de compras: lo devuelto con reposición
--      vuelve a estar en camino, y lo que el proveedor no repone, no.
--
--   4. EL TEXTO QUE MANDABA A LOGÍSTICA A ANULAR LA GUÍA. La guía de remisión la
--      carga y la anula Contabilidad, en Adquisiciones (20261020171000).
--
--   5. EL REQUERIMIENTO SEGUÍA «OBSERVADO» CON TODO YA RECIBIDO. Llegó lo que
--      faltaba y el RQ decía que Almacén no lo recibió completo, y que le tocaba a
--      Logística traerlo. Lo observado deja de contar cuando a la línea de la OC
--      ya no le falta llegar nada; la observación queda en el kardex.
--
--   6. EL CONDUCTOR NO SABÍA QUE YA PODÍA. Se le dice que espere a Gerencia y,
--      aprobada, nadie le avisaba; a Logística se le pedía programar la que ya
--      estaba en la lista. Y la rechazada con una factura anexada le recuerda a
--      Logística que la anule, porque Contabilidad la sigue viendo por registrar.
--
-- Ninguna función cambia de forma: los tipos de la aplicación no cambian, y los
-- permisos de cada una quedan como estaban. No borra ni corrige datos: el
-- 23/12/2026 producción no tenía ninguna compra en estos estados. Idempotente.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
-- Antes de reemplazar una función que producción pudo cambiar a mano se compara
-- su texto con el de antes de esta migración o el de después (volver a
-- aplicarla). Si no es ninguno, se detiene.
do $$
declare
  conocidas constant jsonb := '{
    "lineas_por_recibir_sin_entrega()": ["9677ae829b875aa458f6ac27d6dc93e7", "54b017f5b451378dc74528d32afbed39"],
    "rechazar_compra(uuid,text)": ["9d568e3c2745de959caf968332ee2979", "e774ab6cfa50df96b0021a91f7107385"],
    "fn_compra_recojo()": ["8e356aa7725140d32ca0f2b0643d33ba", "0bd6e280e82e8fe0d1c0146b5a09b25f"],
    "en_camino_por_material(uuid)": ["c2f72da5969e1e9bf5395fc23116baf6", "92dcd43ed46da51ed3f02d307e0f535c"]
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

-- 1. Lo que falta de la compra que trajo el conductor también se recibe -----------------------------
-- `recojo = 'DEJADO'` va siempre con su entrega marcada (la marca el conductor
-- al dejarla): por eso sale con `ya_recibida`, y entra sin otro motivo y aunque
-- la regla 18 esté en «Frena». Lo que todavía espera validarse no sale aquí: se
-- valida en el kardex, y si saliera en las dos partes se recibiría dos veces.
create or replace function public.lineas_por_recibir_sin_entrega()
 returns table(orden_compra_id uuid, linea uuid, descripcion text, unidad text, comprada numeric, pendiente numeric, ya_recibida boolean)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not (public.es_admin() or coalesce(public.tiene_permiso('almacen.recibir'), false)) then
    raise exception 'Solo Almacén recibe las compras.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, x.id,
         coalesce(m.descripcion, l.descripcion, 'Material sin nombre')::text,
         u.codigo::text,
         x.cantidad::numeric,
         greatest(x.cantidad::numeric - k.sin_reponer - k.por_reponer - k.neto, 0),
         c.entregado_almacen_en is not null
    from public.ordenes_compra_materiales c
    join public.orden_compra_material_detalles x on x.orden_compra_id = c.id
    cross join lateral public.cuenta_de_la_linea_de_compra(x.id) k
    left join public.materiales m on m.id = x.material_id
    left join lateral (
      select rl.descripcion, rl.unidad_medida_id from public.requerimiento_lineas rl
       where rl.orden_compra_detalle_id = x.id and rl.descripcion is not null
       order by rl.descripcion limit 1
    ) l on true
    left join public.unidades_medida u on u.id = coalesce(m.unidad_medida_id, l.unidad_medida_id)
   where c.aprobacion in ('APROBADA', 'NO_REQUERIDA') and c.anulada_en is null
     and ((c.entregado_almacen_en is null and (c.recojo is null or c.recojo = 'POR_RECOGER'))
          -- La que el conductor ya dejó: lo que faltó llega después, lo traiga quien lo traiga.
          or c.recojo = 'DEJADO'
          or (c.recojo is null
              and exists (select 1 from public.pendientes_entre_areas e
                           where e.regla_codigo = 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA'
                             and e.documento_tipo = 'ORDEN_COMPRA' and e.documento_id = c.id
                             and e.estado in ('ABIERTO', 'CERRADO'))))
     and public.puede_ver_compra_por_su_area(c.id)
     and x.cantidad::numeric - k.sin_reponer - k.por_reponer - k.neto > 0
     and not exists (select 1 from public.ingresos_pendientes_almacen i
                      where i.orden_compra_detalle_id = x.id and i.estado = 'PENDIENTE')
   order by c.id, 3;
end;
$function$;
comment on function public.lineas_por_recibir_sin_entrega() is
  'Lo que Almacén puede recibir en el Control de compras, por línea: lo de las OC aprobadas (o que no pedían aprobación) sin entrega marcada ni conductor en camino, con un motivo (regla 18); y lo que falta de las que ya se entregaron, por aquí o por el conductor (ya_recibida, sin motivo). Lo que espera validarse en el kardex no sale. Solo Almacén (almacen.recibir) y el administrador.';

-- 2. Rechazar una compra que ya había salido ---------------------------------------------------------
create or replace function public.rechazar_compra(p_compra uuid, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_compra   public.ordenes_compra_materiales%rowtype;
  v_lineas   jsonb;
  v_nombre   text;
  v_doc      text;
  v_borrador boolean;
  v_en_lista boolean;
begin
  if not public.es_aprobador_compras() then
    raise exception 'Solo el puesto que aprueba las compras puede rechazarlas.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Escribe el motivo del rechazo (de 10 a 500 caracteres): Logística lo necesita para corregir la compra.'
      using errcode = 'check_violation';
  end if;
  select * into v_compra from public.ordenes_compra_materiales where id = p_compra for update;
  if not found then
    raise exception 'La compra no existe.';
  end if;
  if v_compra.aprobacion = 'RECHAZADA' then
    return p_compra;
  end if;
  if v_compra.aprobacion <> 'POR_APROBAR' then
    raise exception 'La % no está esperando aprobación.', public.nombre_de_oc(v_compra.numero, v_compra.referencia) using errcode = 'check_violation';
  end if;
  v_nombre := public.nombre_de_oc(v_compra.numero, v_compra.referencia);

  -- La OC aprobada que Logística corrigió vuelve aquí con lo que ya le pasó. Si
  -- rechazarla dejara algo sin salida, no se rechaza y se dice qué hacer. El
  -- mismo orden de `motivo_para_no_anular_compra`, que no sirve tal cual: a la
  -- que espera aprobación le responde «recházala», y frena por la factura que
  -- Logística le anexó. Aquí ese anexo no frena: la OC recién emitida ya puede
  -- traerlo, y rechazada no se factura. Pero Contabilidad lo sigue viendo por
  -- registrar: el aviso le dice a Logística que lo anule.
  if v_compra.entregado_almacen_en is not null
     or exists (select 1 from public.ingresos_pendientes_almacen i where i.orden_compra_id = p_compra)
     or exists (select 1 from public.movimientos_materiales m
                  join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                 where d.orden_compra_id = p_compra) then
    raise exception 'La % ya se dejó en Almacén: no se rechaza. Tu motivo no se guardó: si lo que cambió no va, pídele a Logística que la corrija y después apruébala.', v_nombre
      using errcode = 'check_violation';
  end if;
  if v_compra.recojo in ('RECOGIDO', 'DEJADO') then
    raise exception 'El conductor ya recogió la %: no se rechaza con el material en camino. Tu motivo no se guardó: si lo que cambió no va, pídele a Logística que la corrija y después apruébala.', v_nombre
      using errcode = 'check_violation';
  end if;
  select g.numero into v_doc from public.guias_remision_compra g
   where g.orden_compra_id = p_compra and g.anulada_en is null order by g.cargada_en limit 1;
  if found then
    raise exception 'La % ya tiene su guía %: todavía no se rechaza y tu motivo no se guardó. Pídele a Contabilidad que anule antes la guía, en Adquisiciones; o a Logística que corrija la compra, y después apruébala.', v_nombre, v_doc
      using errcode = 'check_violation';
  end if;
  select a.numero_documento, a.estado = 'BORRADOR' into v_doc, v_borrador
    from public.adquisiciones a
   where a.orden_compra_id = p_compra
      or exists (select 1 from public.adquisiciones_ordenes_compra l
                  where l.adquisicion_id = a.id and l.orden_compra_id = p_compra and l.quitada_en is null)
   order by a.creado_en limit 1;
  if found then
    -- El borrador no se corrige (se completa): a Contabilidad no se le puede pedir que le quite la OC.
    raise exception 'Contabilidad % la factura % para la %. Todavía no se rechaza y tu motivo no se guardó. %',
      case when v_borrador then 'tiene en borrador' else 'registró' end, coalesce(v_doc, 'sin número'), v_nombre,
      case when v_borrador then 'Pídele a Logística que corrija la compra y después apruébala.'
           else 'Pídele a Contabilidad que corrija antes la factura y le quite esta OC; o a Logística que corrija la compra, y después apruébala.' end
      using errcode = 'check_violation';
  end if;
  -- La boleta de una parte (20261022200000) ya no dejaba borrar las líneas: aquí se dice la salida entera.
  select d.numero_documento into v_doc from public.documentos_compra_material d
   where d.orden_compra_id = p_compra and d.monto_de_la_parte is not null and d.anulado_en is null order by d.creado_en limit 1;
  if found then
    raise exception 'La % tiene anexada la boleta % de una parte: todavía no se rechaza y tu motivo no se guardó. Pídele a Logística que la anule antes%; o que corrija la compra, y después apruébala.', v_nombre, v_doc,
      case when exists (select 1 from public.pagos_parte_con_boleta x where x.orden_compra_id = p_compra and x.anulado_en is null)
           then ', cuando Tesorería anule lo que le pagó' else '' end using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null) then
    raise exception 'Tesorería ya le registró un pago a la %: no se rechaza. Tu motivo no se guardó: si lo que cambió no va, pídele a Logística que la corrija y después apruébala.', v_nombre
      using errcode = 'check_violation';
  end if;
  v_en_lista := exists (select 1 from public.programacion_recojo p where p.orden_compra_id = p_compra and p.posicion is not null);

  select coalesce(jsonb_agg(jsonb_build_object(
           'requerimiento_detalle_id', d.requerimiento_detalle_id,
           'material_id', coalesce(d.material_id, om.material_id),
           'orden', o.numero, 'area', r.area_destino,
           'material_codigo', m.codigo, 'material', m.descripcion,
           'cantidad', d.cantidad, 'precio_unitario', d.precio_unitario,
           'precio_con_igv', d.precio_con_igv) order by o.numero nulls first, m.codigo), '[]'::jsonb)
    into v_lineas
    from public.orden_compra_material_detalles d
    left join public.requerimientos_materiales r on r.id = d.requerimiento_id
    left join public.ordenes_trabajo o on o.id = r.orden_id
    left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
    left join public.ot_materiales om on om.id = rd.ot_material_id
    left join public.materiales m on m.id = coalesce(d.material_id, om.material_id)
   where d.orden_compra_id = p_compra;

  select string_agg(coalesce(d.numero_documento, d.nombre_archivo), ', ' order by d.creado_en) into v_doc
    from public.documentos_compra_material d
   where d.orden_compra_id = p_compra and d.tipo = 'FACTURA' and d.anulado_en is null;

  delete from public.programacion_recojo where orden_compra_id = p_compra;
  delete from public.orden_compra_material_detalles where orden_compra_id = p_compra;
  -- `fn_compra_recojo` reconoce este rechazo y ningún otro. No es la señal de la
  -- anulación (`metalwork.anulando_oc`): esa apaga además la guarda de los pagos.
  perform set_config('metalwork.rechazando_oc', p_compra::text, true);
  update public.ordenes_compra_materiales
     set aprobacion = 'RECHAZADA', rechazado_por = public.usuario_actual(), rechazado_en = now(),
         motivo_rechazo = btrim(p_motivo), lineas_rechazadas = v_lineas,
         recojo = case when recojo in ('POR_RECOGER', 'EN_RECOJO') then null else recojo end
   where id = p_compra;
  perform set_config('metalwork.rechazando_oc', '', true);

  perform public.notificar_a_usuario(v_compra.creado_por, 'Compra rechazada: ' || v_nombre,
    btrim(p_motivo) || case when right(btrim(p_motivo), 1) in ('.', '!', '?') then '' else '.' end
      || case when v_compra.origen = 'DIRECTA' then ' Emite otra orden si todavía hace falta.'
                            else ' Sus líneas volvieron a quedar pendientes de compra.' end
      || case when v_doc is null then ''
              when v_compra.area_id is null then ' Tiene anexada la factura ' || v_doc || ': anúlala en Adquisiciones, para que Contabilidad no la registre.'
              else ' Tiene anexada la factura ' || v_doc || ': pídele a Logística que la anule en Adquisiciones.' end,
    case when v_compra.area_id is not null then '/compras/mi-area' else '/compras/ordenes' end,
    'ordenes_compra_materiales', p_compra, public.usuario_actual());
  if v_compra.recojo = 'EN_RECOJO' or v_en_lista then
    perform public.avisar_a_quien_tiene('compras.recojo', 'No recojas la ' || v_nombre,
      'Gerencia la rechazó: ' || btrim(p_motivo), '/recojos', p_compra, public.usuario_actual());
  end if;
  return p_compra;
end;
$function$;

create or replace function public.fn_compra_recojo()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_orden constant text[] := array['POR_RECOGER', 'EN_RECOJO', 'RECOGIDO', 'DEJADO'];
  v_antes int; v_ahora int;
  -- El conductor avisó que no se pudo recoger: la función puso la señal para esta compra.
  -- Sin la señal, current_setting da null: el coalesce lo vuelve falso, o el
  -- «not v_no_logrado» de abajo saltaría todas las guardas.
  v_no_logrado constant boolean := coalesce(old.recojo = 'EN_RECOJO' and new.recojo = 'POR_RECOGER'
    and current_setting('metalwork.recojo_no_logrado', true) = new.id::text, false);
begin
  -- La compra aprobada sale sola hacia el recojo.
  if new.aprobacion = 'APROBADA' and old.aprobacion is distinct from 'APROBADA'
     and new.recojo is null and new.entregado_almacen_en is null and new.area_id is null then
    new.recojo := 'POR_RECOGER';
    new.recojo_pedido_en := now();
    new.recojo_pedido_por := coalesce(new.aprobado_por, public.usuario_actual());
  end if;

  -- La que Logística corrigió con el conductor de por medio: se le dijo que espere
  -- a Gerencia, y al aprobarse se le avisa que ya puede. Al que iba en camino nada
  -- lo detuvo.
  if new.aprobacion = 'APROBADA' and old.aprobacion = 'POR_APROBAR' and new.recojo is not distinct from old.recojo
     and (new.recojo = 'RECOGIDO'
          or (new.recojo = 'POR_RECOGER' and exists (select 1 from public.programacion_recojo p
                                                      where p.orden_compra_id = new.id and p.posicion is not null))) then
    perform public.avisar_a_quien_tiene('compras.recojo',
      case when new.recojo = 'RECOGIDO' then 'Ya puedes dejar la ' else 'Ya puedes recoger la ' end || public.nombre_de_oc(new.numero, new.referencia),
      rtrim(new.proveedor, '.') || '. Gerencia ya aprobó lo que Logística corrigió.', '/recojos', new.id, null);
  end if;

  -- Las señales y el recojo que queda en nulo se comparan con «is not distinct
  -- from»: «not (… and null)» no es verdadero, y con «=» una compra por recoger
  -- se quedaba sin recojo, sin ninguna señal, saltándose las guardas de abajo.
  if new.recojo is distinct from old.recojo
     and not v_no_logrado
     and not (new.recojo is null and new.aprobacion = 'ANULADA' and old.recojo in ('POR_RECOGER', 'EN_RECOJO')
              and current_setting('metalwork.anulando_oc', true) is not distinct from new.id::text)
     -- Gerencia rechazó la que Logística corrigió después de aprobada: sale del recojo.
     and not (new.recojo is null and new.aprobacion = 'RECHAZADA' and old.recojo in ('POR_RECOGER', 'EN_RECOJO')
              and current_setting('metalwork.rechazando_oc', true) is not distinct from new.id::text)
     -- Almacén la recibió antes de que el conductor saliera (regla 18): sale del recojo.
     and not (new.recojo is null and old.recojo = 'POR_RECOGER'
              and current_setting('metalwork.recibida_sin_recojo', true) is not distinct from new.id::text) then
    v_antes := coalesce(array_position(v_orden, old.recojo), 0);
    v_ahora := coalesce(array_position(v_orden, new.recojo), 0);
    -- Un paso adelante; o de POR_RECOGER a RECOGIDO si no marcó la salida.
    if not (v_ahora = v_antes + 1 or (old.recojo = 'POR_RECOGER' and new.recojo is not distinct from 'RECOGIDO')) then
      raise exception 'El recojo de la % no puede pasar de % a %.',
        public.nombre_de_oc(new.numero, new.referencia), coalesce(old.recojo, 'sin recojo'), coalesce(new.recojo, 'sin recojo')
        using errcode = 'check_violation';
    end if;
    if new.recojo = 'POR_RECOGER' then
      if new.aprobacion in ('POR_APROBAR', 'RECHAZADA', 'ANULADA') then
        raise exception '%', public.mensaje_compra_sin_aprobar(new) using errcode = 'check_violation';
      end if;
      perform public.avisar_a_quien_tiene('compras.programar_recojo',
        'Programa el recojo: ' || public.nombre_de_oc(new.numero, new.referencia),
        new.proveedor || '. Ponle su peso y su lugar en la lista del conductor.',
        '/compras/gestion', new.id,
        case when new.aprobacion = 'APROBADA' and old.aprobacion is distinct from 'APROBADA' then new.creado_por end);
    end if;
    -- El conductor no sale por la que Logística corrigió y volvió a esperar a
    -- Gerencia. Va aquí y no en cada función: «Ya la recogí» pasa directo de por
    -- recoger a recogida. La que ya estaba en camino se termina de recoger.
    if old.recojo = 'POR_RECOGER' and new.recojo in ('EN_RECOJO', 'RECOGIDO')
       and new.aprobacion in ('POR_APROBAR', 'RECHAZADA', 'ANULADA') then
      raise exception '%', case when new.aprobacion = 'POR_APROBAR'
          then 'Logística corrigió la ' || public.nombre_de_oc(new.numero, new.referencia)
               || ' y ahora espera la aprobación de Gerencia: déjala en tu lista y recógela cuando esté aprobada.'
          else public.mensaje_compra_sin_aprobar(new) end using errcode = 'check_violation';
    end if;
    -- El conductor sale a recoger lo que Logística le puso en su lista.
    if old.recojo = 'POR_RECOGER' and new.recojo in ('EN_RECOJO', 'RECOGIDO')
       and not exists (select 1 from public.programacion_recojo p
                        where p.orden_compra_id = new.id and p.posicion is not null) then
      raise exception 'Logística todavía no programa el recojo de la %: espera a que la ponga en tu lista.',
        public.nombre_de_oc(new.numero, new.referencia) using errcode = 'check_violation';
    end if;
  end if;

  -- Lo que el conductor marcó queda como evidencia. La hora de «Salgo a
  -- recoger» de un recojo que no se pudo hacer se suelta aquí y queda en
  -- recojos_no_logrados: la compra tiene que poder salir otra vez.
  if (old.recogido_en is not null and (new.recogido_en is distinct from old.recogido_en or new.recogido_por is distinct from old.recogido_por))
     or (old.dejado_en is not null and (new.dejado_en is distinct from old.dejado_en or new.dejado_por is distinct from old.dejado_por))
     or (old.en_recojo_en is not null and (new.en_recojo_en is distinct from old.en_recojo_en or new.en_recojo_por is distinct from old.en_recojo_por)
         and not (v_no_logrado and new.en_recojo_en is null and new.en_recojo_por is null))
     or (old.recojo_pedido_en is not null and new.recojo_pedido_en is distinct from old.recojo_pedido_en) then
    raise exception 'El recojo de la % ya quedó registrado y no se corrige.', public.nombre_de_oc(new.numero, new.referencia)
      using errcode = 'check_violation';
  end if;

  -- Mientras está con el conductor, la entrega a Almacén la marca él al dejarla.
  if new.entregado_almacen_en is not null and old.entregado_almacen_en is null
     and new.recojo in ('POR_RECOGER', 'EN_RECOJO', 'RECOGIDO') then
    raise exception 'La % está con el conductor: la entrega a Almacén se marca cuando él la deja.',
      public.nombre_de_oc(new.numero, new.referencia) using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

-- 3. Lo que el proveedor debe reponer está en camino -------------------------------------------------
-- La leen la Reposición de stock y la aprobación de compras. Lo devuelto con
-- reposición no está en `neto` ni en `sin_reponer`: sigue en camino. Lo devuelto
-- sin reposición sí está en `sin_reponer`: ya no va a llegar.
create or replace function public.en_camino_por_material(p_sin uuid default null::uuid)
 returns table(material_id uuid, en_camino numeric, ocs text, por_aprobar numeric, ocs_por_aprobar text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with pendiente as (
    select d.material_id, c.id as oc, public.nombre_de_oc(c.numero, c.referencia) as nombre, c.creado_en,
           c.aprobacion = 'POR_APROBAR' as espera,
           greatest(d.cantidad::numeric - k.sin_reponer - k.neto, 0) as falta
      from public.orden_compra_material_detalles d
      join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
     cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
     where c.aprobacion in ('NO_REQUERIDA', 'POR_APROBAR', 'APROBADA')
       and d.material_id is not null and c.area_id is null
       and (p_sin is null or c.id <> p_sin)
  )
  select p.material_id,
         coalesce(sum(p.falta) filter (where not p.espera), 0), string_agg(distinct p.nombre, ', ') filter (where not p.espera),
         coalesce(sum(p.falta) filter (where p.espera), 0), string_agg(distinct p.nombre, ', ') filter (where p.espera)
    from pendiente p
   where p.falta > 0
   group by p.material_id;
$function$;

-- 4. La guía la anula Contabilidad ---------------------------------------------------------------------
-- Solo cambia una frase, y otras entregas también tocan esta función: se cambia
-- la frase y no la función entera, para no pisar lo que otra le haya puesto. Si
-- la frase vieja ya no está ni está la nueva, la función cambió y se detiene.
do $$
declare
  v_def   text := pg_get_functiondef('public.motivo_para_no_anular_compra(uuid)'::regprocedure);
  v_vieja constant text := 'si no llega, que Logística anule la guía antes.';
  v_nueva constant text := 'si no llega, que Contabilidad anule la guía antes, en Adquisiciones.';
begin
  if position(v_nueva in v_def) > 0 then
    return;
  end if;
  if (char_length(v_def) - char_length(replace(v_def, v_vieja, ''))) / char_length(v_vieja) <> 1 then
    raise exception 'motivo_para_no_anular_compra(uuid) cambió: no tiene la frase de la guía que conoce el repositorio. Revisarla a mano antes de seguir.';
  end if;
  execute replace(v_def, v_vieja, v_nueva);
end $$;

-- 5. Lo observado que ya se completó no detiene el requerimiento -----------------------------------------
-- También una frase y no la función entera, por lo mismo. Vale igual para lo que
-- llegó completo con una nota («dos llegaron rayadas») y para lo devuelto que el
-- proveedor repone, que tiene su propio paso (POR_REPONER) más abajo.
do $$
declare
  v_def   text := replace(pg_get_functiondef('public.avance_de_requerimientos(uuid[])'::regprocedure), E'\r', '');
  v_vieja constant text := $f$when bool_or(i.estado = 'OBSERVADO') then 'OBSERVADO'$f$;
  v_nueva constant text := $f$when bool_or(case when i.estado = 'OBSERVADO' then
                               -- Lo observado cuenta mientras a su línea de la OC le falte llegar algo (20270105100000).
                               (select k.neto + k.sin_reponer + k.por_reponer < d.cantidad::numeric
                                  from public.orden_compra_material_detalles d
                                 cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
                                 where d.id = i.orden_compra_detalle_id) end) then 'OBSERVADO'$f$;
begin
  if position(v_nueva in v_def) > 0 then
    return;
  end if;
  if (char_length(v_def) - char_length(replace(v_def, v_vieja, ''))) / char_length(v_vieja) <> 1 then
    raise exception 'avance_de_requerimientos(uuid[]) cambió: no tiene la frase de lo observado que conoce el repositorio. Revisarla a mano antes de seguir.';
  end if;
  execute replace(v_def, v_vieja, v_nueva);
end $$;

-- 6. Al aprobarla, a Logística no se le pide programar la que el conductor ya tiene en su lista ------------
do $$
declare
  v_def   text := replace(pg_get_functiondef('public.aprobar_compra(uuid)'::regprocedure), E'\r', '');
  v_vieja constant text := $f$v_compra.proveedor || '. Prográmala en Gestión de compras: su peso y su lugar en la lista del conductor.',$f$;
  v_nueva constant text := $f$v_compra.proveedor || case when exists (select 1 from public.programacion_recojo p where p.orden_compra_id = p_compra and p.posicion is not null)
                                 then '. El conductor ya la tiene en su lista y se le avisó que puede recogerla.'
                                 else '. Prográmala en Gestión de compras: su peso y su lugar en la lista del conductor.' end,$f$;
begin
  if position(v_nueva in v_def) > 0 then
    return;
  end if;
  if (char_length(v_def) - char_length(replace(v_def, v_vieja, ''))) / char_length(v_vieja) <> 1 then
    raise exception 'aprobar_compra(uuid) cambió: no tiene la frase que conoce el repositorio. Revisarla a mano antes de seguir.';
  end if;
  execute replace(v_def, v_vieja, v_nueva);
end $$;
