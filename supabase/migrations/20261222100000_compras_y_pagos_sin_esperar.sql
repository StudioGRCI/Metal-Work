-- =============================================================================
-- COMPRAS Y PAGOS SIN ESPERAR A OTRA ÁREA (entrega 3 del plan «áreas
-- conectadas pero independientes», aprobado por DKS con las recomendaciones el
-- 2026-12-16; decisiones 1 y 3)
-- -----------------------------------------------------------------------------
-- Hoy la compra se queda parada tres veces esperando a un área que no entra al
-- sistema a tiempo. En producción, el 17/12/2026, las OC aprobadas llevaban de
-- 6 a 13 días sin recibirse ni pagarse:
--
--   · ALMACÉN ESPERA A LOGÍSTICA (regla 18). La compra llegó a la planta y
--     Almacén no podía recibirla: «Logística debe marcar la entrega de la
--     compra a Almacén antes de recibirla». Desde ahora Almacén la recibe con
--     un motivo corto; la entrega se da por hecha con su recepción, la OC queda
--     «Entregada a Almacén», y Logística recibe el aviso y la ve en su «Te
--     toca» hasta que la da por revisada. La que esperaba recojo sale de la
--     lista del conductor, que recibe el aviso de no salir a recogerla.
--
--   · TESORERÍA ESPERA A CONTABILIDAD (regla 24). La OC con factura solo se
--     pagaba por su factura, cuando Contabilidad la registraba; las de contado
--     no podían pagarse. Desde ahora Tesorería registra un pago a cuenta de la
--     OC aprobada, con su voucher y un motivo. El pago es el mismo de las OC con
--     boleta (`pagos_orden_compra`, la caja se mueve igual), y cuando
--     Contabilidad registra la factura, la factura lo toma sola: en «Facturas
--     por pagar» ya figura descontado (`conciliar_pago_directo`, el mismo
--     reparto que con la boleta). Sigue habiendo un solo pago. El pendiente le
--     queda a Contabilidad y se cierra al registrar la factura. La factura que
--     cubre solo una parte de la OC toma lo que alcanza; el resto sigue a
--     cuenta, y el pendiente, abierto, hasta la factura que la complete.
--
--   · GERENCIA ESPERA A LOGÍSTICA (regla 28). Gerencia no podía aprobar una OS
--     cuyo proveedor no tenía cuenta bancaria en el padrón. Desde ahora la
--     aprueba con un motivo, y la cuenta se pide recién al pagar: Tesorería no
--     registra el pago al proveedor sin ella (el depósito de la detracción va a
--     su cuenta del Banco de la Nación y no la pide). El pendiente le queda a
--     Logística y se cierra al registrar la cuenta.
--
--   · LA FACTURA DE LA OC CON FACTURA ES LA QUE REGISTRA CONTABILIDAD. Con el
--     pago a cuenta, la OC con factura toma solo las facturas que Contabilidad
--     le registró; la que Logística le anexa queda como evidencia y no frena a
--     nadie (`facturas_de_la_compra`, como ya hacía el reparto).
--
-- Lo que sigue frenando no se toca: la aprobación de Gerencia (reglas 22 y
-- 23), las líneas sin precio (26), lo que espera reposición, el pago ya
-- cancelado. Si el administrador vuelve una de estas reglas a «Frena», su
-- candado frena como antes: `entre_areas_deja_seguir` devuelve falso y el
-- mensaje es el de siempre.
--
-- Cada candado pasa por `entre_areas_deja_seguir` (migración 20261220100000):
-- quien sigue escribe antes su motivo (`entre_areas_seguir`), el candado lo
-- usa, deja el pendiente abierto a nombre del área que debe y le avisa. El
-- candado y cada camino que da el paso que se debe leen la fila del documento
-- con `for update`, para que ningún pendiente quede abierto sin que lo cierre
-- nadie. Idempotente. No borra datos: solo suelta, para volver a crearlas, las
-- funciones `lineas_por_recibir_sin_entrega`, `lo_que_falta_a_cuenta` y
-- `compras_con_factura_sin_registrar`, que nacen en esta misma migración.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
-- Antes de reemplazar una función que producción pudo cambiar a mano se compara
-- su texto con el que conoce el repositorio: el de antes de esta migración o el
-- de después (volver a aplicarla). Si no es ninguno, se detiene.
do $$
declare
  conocidas constant jsonb := '{
    "fn_recepcion_compra_entregada()": ["fe74c29bac40f0a61e33b8078f55e5f6", "2160445c9a62fc8b31be7130fded664e"],
    "registrar_pago_compra(uuid,uuid,date,numeric,boolean,text,text,text,uuid,numeric)": ["e5f0fe3c47e18c5a76d8df13c93bd5b3", "fbc2d4d196d8dbae6618122892a1c24e"],
    "compras_del_cierre(uuid[])": ["49719c6a665b653d2c1e0d3177e2f921", "6c6a870bef87bf6574502bebe9319fce"],
    "conciliar_pago_directo(uuid[])": ["e472b8b5566e66f003e6edcd0025bc28", "effa3347b01dcf35b18b15548f5c96ee"],
    "fn_os_aprobada_con_cuenta()": ["dfd840ccff49beba07fc2395505a7ee4", "4b2f49314d8a0efe8202dde211fc7e89"],
    "fn_compra_recojo()": ["d4c24fe75bb3f36bcaa4d073c92b6d04", "8e356aa7725140d32ca0f2b0643d33ba"],
    "motivo_para_no_anular_compra(uuid)": ["8631a67638ff821205e84115b432aa05", "a1bf0708dc223e4c983a6ae82a2dd366"],
    "facturas_de_la_compra(uuid)": ["dfb37c2ffcbeb5fd7c57164c6a2c3163", "df7698783ef81eaf4cf2d9975368c73b"]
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

-- 1. Quién ve la OC y la OS: con estas se comprueba el documento del motivo ------------------------
-- `entre_areas_seguir` corre como dueña: le pregunta a la regla si quien llama
-- ve el documento. La OC, con la misma condición que la política
-- `ver_ordenes_compra_materiales`; la OS, con la de `ver_ordenes_servicio`
-- (`ve_ordenes_de_servicio`). Deciden con `usuario_actual()` y los permisos,
-- nunca con el RLS de quien corre.
create or replace function public.ve_la_orden_de_compra(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.ordenes_compra_materiales c
     where c.id = p_compra
       and (public.es_admin()
            or ((((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
                   or public.tiene_permiso('tesoreria.ver_documentos'))
                  and (public.tiene_permiso('tesoreria.ver_documentos')
                       or c.requerimiento_id is null
                       or exists (select 1 from public.requerimientos_materiales r
                                   where r.id = c.requerimiento_id and public.puede_ver_area_material(r.area_destino))))
                 or (c.area_id is not null and c.area_id = public.area_que_compra()
                     and public.tiene_permiso('compras.directa_area')))
                and (c.area_id is null
                     or public.ve_las_compras_de_las_areas()
                     or (c.area_id = public.area_que_compra() and public.tiene_permiso('compras.directa_area'))))));
$$;
comment on function public.ve_la_orden_de_compra(uuid) is
  'Si quien llama ve esa OC, con la misma condición que la política ver_ordenes_compra_materiales. La usan las reglas entre áreas de la OC (funcion_que_ve).';
revoke all on function public.ve_la_orden_de_compra(uuid) from public, anon;
grant execute on function public.ve_la_orden_de_compra(uuid) to authenticated;

create or replace function public.ve_la_orden_de_servicio(p_os uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select exists (select 1 from public.ordenes_servicio o where o.id = p_os) and public.ve_ordenes_de_servicio();
$$;
comment on function public.ve_la_orden_de_servicio(uuid) is
  'Si quien llama ve esa OS, con la misma condición que la política ver_ordenes_servicio. La usa la regla entre áreas de la OS (funcion_que_ve).';
revoke all on function public.ve_la_orden_de_servicio(uuid) from public, anon;
grant execute on function public.ve_la_orden_de_servicio(uuid) to authenticated;


-- 2. Regla 18: Almacén recibe aunque Logística no haya marcado la entrega -------------------------
-- El candado está en el movimiento de ingreso: lo usan la recepción de
-- «Llegadas pendientes» (`registrar_recepcion_material`) y los demás caminos
-- que ingresan una compra. Pasa a correr como dueño para llamar a la regla
-- (`entre_areas_deja_seguir` es interna), lee la OC con `for update` y, si la
-- regla deja seguir, da la entrega por hecha con la recepción: la OC queda
-- «Entregada a Almacén» por quien la recibió.
-- La compra aprobada sin área sale sola a recojo («Por recoger»): es el caso
-- de las que hoy esperan en producción. Si Almacén la recibe antes de que el
-- conductor salga, el proveedor la trajo: sale del recojo y de la lista del
-- conductor, que recibe el aviso. Con el conductor ya en camino, la entrega la
-- sigue marcando él al dejarla, como siempre.
CREATE OR REPLACE FUNCTION public.fn_compra_recojo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  if new.recojo is distinct from old.recojo
     and not v_no_logrado
     and not (new.recojo is null and new.aprobacion = 'ANULADA' and old.recojo in ('POR_RECOGER', 'EN_RECOJO')
              and current_setting('metalwork.anulando_oc', true) = new.id::text)
     -- Almacén la recibió antes de que el conductor saliera (regla 18): sale del recojo.
     and not (new.recojo is null and old.recojo = 'POR_RECOGER'
              and current_setting('metalwork.recibida_sin_recojo', true) = new.id::text) then
    v_antes := coalesce(array_position(v_orden, old.recojo), 0);
    v_ahora := coalesce(array_position(v_orden, new.recojo), 0);
    -- Un paso adelante; o de POR_RECOGER a RECOGIDO si no marcó la salida.
    if not (v_ahora = v_antes + 1 or (old.recojo = 'POR_RECOGER' and new.recojo = 'RECOGIDO')) then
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

create or replace function public.fn_recepcion_compra_entregada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_compra   uuid;
  v_oc       public.ordenes_compra_materiales%rowtype;
  v_en_lista boolean;
  v_cola     uuid[];
  i          integer;
begin
  if new.tipo = 'INGRESO' and new.origen = 'COMPRA' then
    select d.orden_compra_id into v_compra
      from public.orden_compra_material_detalles d where d.id = new.orden_compra_detalle_id;
    if v_compra is not null then
      -- El mismo orden que `programar_recojo` y `quitar_recojo_de_la_lista`:
      -- primero la cola del conductor, después la OC. Al revés, dos que se
      -- cruzan sobre la misma OC se esperan uno al otro.
      perform pg_advisory_xact_lock(hashtext('programacion_recojo'));
      select * into v_oc from public.ordenes_compra_materiales where id = v_compra for update;
    end if;
    if v_oc.id is null then
      raise exception 'Logística debe marcar la entrega de la compra a Almacén antes de recibirla.';
    end if;
    if v_oc.entregado_almacen_en is null then
      if v_oc.recojo in ('EN_RECOJO', 'RECOGIDO') then
        raise exception 'La % está con el conductor: la entrega a Almacén se marca cuando él la deja.',
          public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
      end if;
      if not public.entre_areas_deja_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', v_oc.id,
                                            public.nombre_de_oc(v_oc.numero, v_oc.referencia), v_oc.codigo_interno,
                                            coalesce(v_oc.aprobado_en, v_oc.creado_en)) then
        raise exception 'Logística debe marcar la entrega de la compra a Almacén antes de recibirla.';
      end if;
      if v_oc.recojo = 'POR_RECOGER' then
        -- Como `quitar_recojo_de_la_lista`: sale de la lista sin borrar su
        -- programación, y la cola del conductor se vuelve a numerar.
        v_en_lista := exists (select 1 from public.programacion_recojo p
                               where p.orden_compra_id = v_oc.id and p.posicion is not null);
        update public.programacion_recojo set posicion = null where orden_compra_id = v_oc.id and posicion is not null;
        perform set_config('metalwork.recibida_sin_recojo', v_oc.id::text, true);
        update public.ordenes_compra_materiales
           set recojo = null, entregado_almacen_en = now(), entregado_almacen_por = public.usuario_actual()
         where id = v_oc.id;
        perform set_config('metalwork.recibida_sin_recojo', '', true);
        if v_en_lista then
          select coalesce(array_agg(p.orden_compra_id order by p.posicion, p.programado_en, p.orden_compra_id), '{}')
            into v_cola
            from public.programacion_recojo p
            join public.ordenes_compra_materiales c on c.id = p.orden_compra_id
           where c.recojo = 'POR_RECOGER' and p.posicion is not null;
          for i in 1 .. coalesce(array_length(v_cola, 1), 0) loop
            update public.programacion_recojo set posicion = i where orden_compra_id = v_cola[i] and posicion <> i;
          end loop;
          perform public.avisar_a_quien_tiene('compras.recojo',
            'Recojo retirado de tu lista: ' || public.nombre_de_oc(v_oc.numero, v_oc.referencia),
            v_oc.proveedor || '. Almacén ya recibió lo que llegó de ella: no salgas a recogerla.',
            '/recojos', v_oc.id);
        end if;
      else
        update public.ordenes_compra_materiales
           set entregado_almacen_en = now(), entregado_almacen_por = public.usuario_actual()
         where id = v_oc.id;
      end if;
    end if;
  end if;
  return new;
end;
$$;
comment on function public.fn_recepcion_compra_entregada() is
  'Candado de la regla 18 («Almacén espera a Logística»): la compra se recibe si Logística marcó su entrega; si no, y la regla avisa, con el motivo de quien recibe, y la recepción da la entrega por hecha (la que esperaba recojo sale de la lista del conductor). En «Frena», como antes.';
revoke all on function public.fn_recepcion_compra_entregada() from public, anon, authenticated;

-- Lo que Logística debe: revisar la compra que Almacén recibió sin su entrega.
-- Se cierra con su paso: «Dar por revisada», en Órdenes de compra.
create or replace function public.dar_por_revisada_la_recepcion(p_compra uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_oc public.ordenes_compra_materiales%rowtype;
begin
  if not (public.es_admin() or coalesce(public.entre_areas_me_toca('compras.crear'), false)) then
    raise exception 'Solo Logística da por revisada la compra que Almacén recibió sin su entrega.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_oc from public.ordenes_compra_materiales where id = p_compra for update;
  if not found or not public.ve_la_orden_de_compra(p_compra) then
    raise exception 'Esa orden de compra no existe o no es de las que ve tu puesto: recarga la pantalla.'
      using errcode = 'no_data_found';
  end if;
  return public.entre_areas_cerrar('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', p_compra);
end;
$$;
comment on function public.dar_por_revisada_la_recepcion(uuid) is
  'Logística da por revisada la compra que Almacén recibió sin su entrega marcada (regla 18): cierra el pendiente. Devuelve cuántos cerró; cero si ya estaba cerrado.';
revoke all on function public.dar_por_revisada_la_recepcion(uuid) from public, anon;
grant execute on function public.dar_por_revisada_la_recepcion(uuid) to authenticated;

-- Lo que Almacén puede recibir sin la entrega de Logística: cada línea con algo
-- por llegar de las OC aprobadas que nadie marcó entregadas y que el conductor
-- no tiene en camino. La pantalla («Control de compras») ofrece recibirlas con
-- su motivo; la línea que el conductor ya dejó se valida en el kardex.
-- La OC que Almacén ya recibió en parte por aquí (su entrega se dio por hecha
-- con la primera recepción) sigue con lo que le falta, y eso ya no pide motivo:
-- `ya_recibida`. Sin eso, lo que no llegó la primera vez no tenía por dónde entrar.
-- Lo devuelto al proveedor que espera reposición no se recibe por aquí: lo
-- repone su propio camino, que sigue frenando.
-- La forma de la tabla cambió en esta misma entrega: se suelta antes de crearla.
drop function if exists public.lineas_por_recibir_sin_entrega();
create or replace function public.lineas_por_recibir_sin_entrega()
returns table (orden_compra_id uuid, linea uuid, descripcion text, unidad text, comprada numeric, pendiente numeric,
               ya_recibida boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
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
   where c.aprobacion = 'APROBADA' and c.anulada_en is null
     and ((c.entregado_almacen_en is null and (c.recojo is null or c.recojo = 'POR_RECOGER'))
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
$$;
comment on function public.lineas_por_recibir_sin_entrega() is
  'Regla 18: las líneas con algo por llegar de las OC aprobadas sin entrega marcada ni recojo en camino, que Almacén puede recibir con un motivo, y lo que falta de las que ya recibió en parte por aquí (ya_recibida, sin motivo). Solo Almacén (almacen.recibir) y el administrador.';
revoke all on function public.lineas_por_recibir_sin_entrega() from public, anon;
grant execute on function public.lineas_por_recibir_sin_entrega() to authenticated;



-- 3. Regla 24: Tesorería paga a cuenta la OC con factura que Contabilidad todavía no registra ------
-- 3.0 Cuándo la OC ya tiene su factura entera: una factura la cubre entera (no
-- `parcial`), o lo facturado entre sus facturas parciales llega a su total.
-- Hasta entonces Contabilidad sigue debiendo la factura del resto, y Tesorería
-- puede seguir pagando a cuenta.
create or replace function public.compra_facturada_entera(p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.facturas_de_la_compra(p_compra) f where not f.parcial)
      or coalesce((select f.facturado >= f.total - 0.005 from public.compras_facturadas(array[p_compra], null) f
                    where f.orden_compra_id = p_compra), false);
$$;
comment on function public.compra_facturada_entera(uuid) is
  'Regla 24: la OC con una factura que la cubre entera, o con lo facturado entre sus facturas parciales llegando a su total. Interna.';
revoke all on function public.compra_facturada_entera(uuid) from public, anon, authenticated;

-- 3.0a La factura parcial de varias OC: la base reparte su total entre ellas en
-- proporción al total de cada OC, no por lo que de verdad trae de cada una. Un
-- pago a cuenta no se cruza con ella (ni ella con un pago a cuenta): repartido
-- así, a una OC le quedaba plata a cuenta que su factura del resto no podía
-- tomar, o la factura del resto se pedía pagar otra vez. La salida que sí
-- existe: Tesorería anula el pago a cuenta y la OC se paga por sus facturas.
--
-- La factura de una OC con factura es la que Contabilidad le registró (su
-- vínculo), no la que Logística le anexó: el anexo es la evidencia, y el
-- reparto de la factura (`anexos_de_la_factura`) ya dejaba fuera a esas OC.
-- Con el anexo contado aquí, una OC pagada a cuenta veía una factura que no
-- podía tomar su pago: Contabilidad no registraba la factura entera de otra
-- OC, la corrección dejaba el pago sin tomar y Logística no podía anexar la
-- evidencia hasta que Tesorería anulara un pago. En producción ninguna OC con
-- factura tiene una factura solo por el anexo (consultado el 2026-12-18): no
-- cambia nada de lo que ya está. La OC con boleta sigue igual.
create or replace function public.facturas_de_la_compra(p_compra uuid)
returns table (adquisicion_id uuid, parcial boolean)
language sql
stable
security definer
rows 2
set search_path to 'public'
as $$
  select x.id, coalesce(bool_and(l.parcial), false)
    from (select a.id from public.adquisiciones a where a.orden_compra_id = p_compra
          union
          select l.adquisicion_id from public.adquisiciones_ordenes_compra l
           where l.orden_compra_id = p_compra and l.quitada_en is null
          union
          select f.adquisicion_id
            from public.documentos_compra_material d
            join public.ordenes_compra_materiales c on c.id = d.orden_compra_id and not c.con_factura
            cross join lateral public.factura_del_anexo(d.id) f
           where d.orden_compra_id = p_compra and d.tipo = 'FACTURA' and d.anulado_en is null
             and f.estado = 'REGISTRADA' and f.alcanza) x
    join public.adquisiciones a on a.id = x.id and a.estado = 'REGISTRADA'
    left join public.adquisiciones_ordenes_compra l
      on l.adquisicion_id = a.id and l.orden_compra_id = p_compra and l.quitada_en is null
   group by x.id;
$$;
comment on function public.facturas_de_la_compra(uuid) is
  'Las facturas registradas de la OC: las que Contabilidad le enlazó y, si va con boleta, la que Logística le anexó y le alcanza; con si va como parcial. La OC con factura toma solo las que Contabilidad le registró. Interna.';
revoke all on function public.facturas_de_la_compra(uuid) from public, anon, authenticated;

-- Primero, las OC que ven una factura: las que la enlazan y, con boleta, las
-- que Logística le anexó (`factura_del_anexo` con `alcanza`), como en
-- `facturas_de_la_compra`.
create or replace function public.compras_que_ven_la_factura(p_factura uuid)
returns table (orden_compra_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.orden_compra_id from public.adquisiciones a where a.id = p_factura and a.orden_compra_id is not null
  union
  select l.orden_compra_id from public.adquisiciones_ordenes_compra l where l.adquisicion_id = p_factura and l.quitada_en is null
  union
  select d.orden_compra_id
    from public.adquisiciones a
    join public.documentos_compra_material d
      on d.tipo = 'FACTURA' and d.anulado_en is null
     and (d.id = a.documento_compra_id
          or public.clave_numero_comprobante(d.numero_documento) = public.clave_numero_comprobante(a.numero_documento))
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id and not c.con_factura
    cross join lateral public.factura_del_anexo(d.id) f
   where a.id = p_factura and f.adquisicion_id = a.id and f.alcanza
$$;
comment on function public.compras_que_ven_la_factura(uuid) is
  'Regla 24: las OC de una factura, por su vínculo o, las que van con boleta, por el anexo de Logística que les alcanza. Interna.';
revoke all on function public.compras_que_ven_la_factura(uuid) from public, anon, authenticated;

-- La factura de la OC que es parcial de varias: su id, su número y las otras OC.
create or replace function public.factura_parcial_comun_de(p_compra uuid)
returns table (adquisicion_id uuid, numero text, otras text)
language sql
stable
security definer
rows 1
set search_path to 'public'
as $$
  select a.id, a.numero_documento,
         (select string_agg(public.nombre_de_oc(c.numero, c.referencia), ' y la ' order by c.numero)
            from public.compras_que_ven_la_factura(a.id) x
            join public.ordenes_compra_materiales c on c.id = x.orden_compra_id
           where x.orden_compra_id <> p_compra)
    from public.facturas_de_la_compra(p_compra) f
    join public.adquisiciones a on a.id = f.adquisicion_id
   where exists (select 1 from public.adquisiciones_ordenes_compra o
                  where o.adquisicion_id = a.id and o.quitada_en is null and o.parcial)
     and exists (select 1 from public.compras_que_ven_la_factura(a.id) x where x.orden_compra_id <> p_compra)
   order by a.fecha_emision, a.creado_en
   limit 1
$$;
comment on function public.factura_parcial_comun_de(uuid) is
  'Regla 24: la factura registrada de la OC que es también de otras OC y va como parcial para alguna, con las otras OC. Interna.';
revoke all on function public.factura_parcial_comun_de(uuid) from public, anon, authenticated;

-- La misma, dicha para un mensaje: «F001-586 (también de la OC-0002-MW)», o null.
create or replace function public.factura_parcial_comun(p_compra uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select f.numero || coalesce(' (también de la ' || f.otras || ')', '')
    from public.factura_parcial_comun_de(p_compra) f
$$;
comment on function public.factura_parcial_comun(uuid) is
  'Regla 24: la factura parcial de varias OC de `factura_parcial_comun_de`, con su número y las otras OC, para los mensajes; con ella no se paga a cuenta. Interna.';
revoke all on function public.factura_parcial_comun(uuid) from public, anon, authenticated;

-- 3.0b Cuánto se puede pagar a cuenta todavía: lo que le falta pagar a la OC.
-- Su total, menos lo pagado a cuenta (lo neto de lo que el proveedor devolvió),
-- menos lo que se pagó directo por sus facturas en «Facturas por pagar» (la
-- parte de esta OC). Se arma desde lo facturado: su total menos lo facturado,
-- menos lo pagado a cuenta que ninguna factura tomó (`libre`), más lo que sus
-- facturas parciales todavía esperan de esta OC (`debe`: de su parte, lo que
-- no tomaron de sus pagos, y nunca más de lo que la factura debe). Un pago a
-- cuenta lo toma primero la parcial que debe; lo demás queda para la factura
-- del resto. Pagarle además a cuenta lo que su factura ya cobró era pagarlo dos
-- veces. La factura parcial en otra moneda no puede tomar un pago a cuenta: se
-- dice cuál, y no se paga a cuenta. Tampoco la factura parcial que es de varias
-- OC (`comun`): la base la reparte en proporción al total de cada OC, no por lo
-- que de verdad trae de cada una, y un pago a cuenta repartido así salía dos
-- veces. Esa OC se paga por sus facturas en «Facturas por pagar».
drop function if exists public.lo_que_falta_a_cuenta(uuid);
create function public.lo_que_falta_a_cuenta(p_compra uuid)
returns table (facturado numeric, tomado numeric, libre numeric, debe numeric, por_pagar numeric, otra_moneda text, comun text)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c       public.ordenes_compra_materiales%rowtype;
  v_total   numeric;
  v_pagado  numeric;
begin
  select * into v_c from public.ordenes_compra_materiales c where c.id = p_compra;
  if not found then return; end if;
  v_total := public.total_orden_compra(p_compra);
  select coalesce(sum(p.monto), 0) into v_pagado
    from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null;
  v_pagado := v_pagado - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d
                                    where d.orden_compra_id = p_compra and d.anulado_en is null), 0);
  facturado := coalesce((select f.facturado from public.compras_facturadas(array[p_compra], null) f
                          where f.orden_compra_id = p_compra), 0);
  select coalesce(sum(x.monto), 0) into tomado
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
    join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
   where p.orden_compra_id = p_compra and x.anulado_en is null;
  libre := greatest(v_pagado - tomado, 0);
  -- Lo que cada factura en la moneda de la OC espera todavía de esta OC.
  select coalesce(sum(greatest(least(
           (e->>'parte')::numeric
             - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                          join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
                         where x.adquisicion_id = a.id and x.anulado_en is null and p.orden_compra_id = p_compra), 0),
           a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                left join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
                               where x.adquisicion_id = a.id and x.anulado_en is null
                                 and (x.pago_orden_compra_id is null or p.anulado_en is null)), 0)), 0)), 0)
    into debe
    from public.compras_facturadas(array[p_compra], null) cf
    cross join lateral jsonb_array_elements(cf.facturas) e
    join public.adquisiciones a on a.id = (e->>'id')::uuid
   where cf.orden_compra_id = p_compra and not coalesce((e->>'boleta')::boolean, false)
     and (e->>'parte') is not null and a.moneda = v_c.moneda;
  debe := round(debe, 2);
  por_pagar := greatest(round(least(v_total - facturado - libre + debe, v_total - v_pagado), 2), 0);
  select a.numero_documento || ' en ' || case when a.moneda = 'USD' then 'dólares' else 'soles' end into otra_moneda
    from public.facturas_de_la_compra(p_compra) f
    join public.adquisiciones a on a.id = f.adquisicion_id
   where a.moneda <> v_c.moneda
   order by a.fecha_emision, a.creado_en
   limit 1;
  comun := public.factura_parcial_comun(p_compra);
  return next;
end;
$$;
comment on function public.lo_que_falta_a_cuenta(uuid) is
  'Regla 24: de la OC con factura, lo facturado por sus facturas registradas, lo que tomaron de lo pagado a cuenta, lo pagado a cuenta libre, lo que sus facturas todavía esperan de esta OC (debe) y lo que se puede pagar a cuenta: lo que le falta pagar (su total menos lo facturado, menos lo libre, más lo que deben, y nunca más que su total menos lo pagado); la factura en otra moneda y la factura parcial de varias OC, si hay. Interna.';
revoke all on function public.lo_que_falta_a_cuenta(uuid) from public, anon, authenticated;

-- 3.1 El pago. Es el mismo de la OC con boleta: su voucher, su caja, su tope
-- (lo neto pagado no pasa del total) y sus guardas. Lo nuevo es que la OC con
-- factura pasa si la regla deja seguir, y que lo dice su glosa en la caja.

CREATE OR REPLACE FUNCTION public.registrar_pago_compra(p_id uuid, p_orden_compra uuid, p_fecha_pago date, p_monto numeric, p_cancela boolean, p_operacion text, p_comprobante text, p_ruta text, p_caja uuid, p_monto_cuenta numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_oc      public.ordenes_compra_materiales%rowtype;
  v_nombre  text;
  v_total   numeric;
  v_pagado  numeric;
  v_sin_completar boolean;
  v_cancela boolean;
  v_fact    text;
  v_origen  text;
  v_alcanza boolean;
  v_obj     storage.objects%rowtype;
  v_op      text := nullif(btrim(coalesce(p_operacion, '')), '');
  v_comp    text := nullif(upper(btrim(coalesce(p_comprobante, ''))), '');
  v_mon     text;
  v_cc      record;
  v_parc    text;
begin
  perform public.exigir_permiso('tesoreria.registrar_pagos');
  if p_id is null then raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation'; end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.pagos_orden_compra where id = p_id) then
    if exists (select 1 from public.pagos_orden_compra
               where id = p_id and archivo_ruta = p_ruta and registrado_por = public.usuario_actual()) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  select * into v_oc from public.ordenes_compra_materiales where id = p_orden_compra for update;
  if not found then raise exception 'Esa orden de compra no existe.' using errcode = 'check_violation'; end if;
  v_nombre := public.nombre_de_oc(v_oc.numero, v_oc.referencia);
  -- La OC con factura no mira de cuándo es su pago en Tesorería: eso es de las con boleta.
  if not v_oc.con_factura and not v_oc.pago_en_tesoreria then
    raise exception 'La % es de antes de que Tesorería registrara el pago de las OC con boleta: se pagó fuera del sistema.', v_nombre
      using errcode = 'check_violation';
  end if;
  if v_oc.aprobacion not in ('APROBADA', 'NO_REQUERIDA') then
    raise exception 'La % no está aprobada por Gerencia: no se paga.', v_nombre using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.orden_compra_material_detalles where orden_compra_id = p_orden_compra and precio_unitario is null) then
    raise exception 'La % tiene líneas sin precio: Logística tiene que completarlas antes del pago.', v_nombre using errcode = 'check_violation';
  end if;
  -- Si Contabilidad ya le registró su factura (ligada, o la del anexo que alcanza
  -- para ella), se paga por ahí: dos caminos son dos pagos. La OC con factura
  -- que solo tiene facturas parciales sigue esperando la del resto: eso se
  -- puede pagar a cuenta (regla 24).
  select a.numero_documento into v_fact
    from public.facturas_de_la_compra(p_orden_compra) f
    join public.adquisiciones a on a.id = f.adquisicion_id
   where not v_oc.con_factura or public.compra_facturada_entera(p_orden_compra)
   order by a.fecha_emision, a.creado_en
   limit 1;
  if v_fact is not null then
    raise exception 'Contabilidad ya registró el comprobante % de la %: lo que falte se paga por él en «Facturas por pagar».', v_fact, v_nombre
      using errcode = 'check_violation';
  end if;
  -- Regla 24 de «Entre áreas» (Tesorería espera a Contabilidad): la OC con
  -- factura se pagaba solo por su factura, cuando Contabilidad la registraba.
  -- Mientras la regla avisa, Tesorería la paga a cuenta con su voucher y su
  -- motivo, y el pendiente le queda a Contabilidad; al registrarse la factura,
  -- lo pagado se le descuenta solo (`conciliar_pago_directo`). En «Frena», como antes.
  if v_oc.con_factura
     and not public.entre_areas_deja_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', v_oc.id, v_nombre,
                                           v_oc.codigo_interno, coalesce(v_oc.aprobado_en, v_oc.creado_en)) then
    raise exception 'La % va con factura: se paga en Cuentas por pagar cuando Contabilidad la registra.', v_nombre using errcode = 'check_violation';
  end if;
  -- Ni si el proveedor entregó su comprobante y todavía no se registra: se paga por él.
  -- La OC con factura sí se paga a cuenta con la factura anexada o en borrador:
  -- es justo lo que Contabilidad todavía no registra, y al registrarla toma lo
  -- pagado (regla 24).
  if not v_oc.con_factura then
    select e.numero, e.origen, e.alcanza into v_fact, v_origen, v_alcanza from public.comprobante_en_camino(p_orden_compra) e;
  end if;
  if v_origen = 'BORRADOR' then
    raise exception 'Contabilidad tiene en borrador el comprobante % de la %: se paga por él en Cuentas por pagar cuando lo registre.', v_fact, v_nombre
      using errcode = 'check_violation';
  elsif v_origen = 'REGISTRADA' then
    raise exception '% anexó a la % la factura %, que Contabilidad registró para otras OC y que no alcanza para esta: si el anexo fue por error, que Logística lo anule y la OC se paga por su boleta.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact
      using errcode = 'check_violation';
  elsif v_origen = 'LOGISTICA' then
    raise exception '% anexó a la % la factura % del proveedor: Contabilidad la registra y se paga por ella en Cuentas por pagar.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact
      using errcode = 'check_violation';
  end if;
  -- Pagada: sus pagos vigentes, menos lo que el proveedor devolvió, suman el
  -- total, o lo último que dijo Tesorería (un pago o una devolución) la dio por
  -- cancelada (sección 2), como la cuentan la lista y la situación. Lo devuelto se puede
  -- volver a pagar: el tope es lo neto.
  v_total := public.total_orden_compra(p_orden_compra);
  select coalesce(sum(monto), 0) into v_pagado
    from public.pagos_orden_compra
   where orden_compra_id = p_orden_compra and anulado_en is null;
  select coalesce(x.sin_completar, false) into v_sin_completar from public.pago_que_cancela_la_compra(p_orden_compra, null) x;
  v_pagado := v_pagado - coalesce((select sum(monto) from public.devoluciones_orden_compra
                                    where orden_compra_id = p_orden_compra and anulado_en is null), 0);
  if v_pagado > 0 and (v_sin_completar or v_pagado >= v_total) then
    raise exception 'La % ya está pagada.', v_nombre using errcode = 'check_violation';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy or p_fecha_pago < v_hoy - 365 then
    raise exception 'Elige el día del pago: de hoy hacia atrás.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 999999999 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe lo que se pagó, en dos decimales.' using errcode = 'check_violation';
  end if;
  v_mon := case when v_oc.moneda = 'USD' then 'US$ ' else 'S/ ' end;
  if v_pagado + p_monto > v_total then
    raise exception 'Con ese pago la % pasaría de su total (%): le quedan % por pagar.', v_nombre,
      v_mon || to_char(v_total, 'FM999G999G990D00'), v_mon || to_char(greatest(v_total - v_pagado, 0), 'FM999G999G990D00')
      using errcode = 'check_violation';
  end if;
  -- La OC con facturas parciales: lo que ellas cubren se paga por ellas en
  -- «Facturas por pagar» (o lo toman de lo pagado a cuenta). A cuenta, solo lo
  -- que todavía no se facturó: si no, la misma plata salía dos veces.
  if v_oc.con_factura and exists (select 1 from public.facturas_de_la_compra(p_orden_compra)) then
    select * into v_cc from public.lo_que_falta_a_cuenta(p_orden_compra);
    select string_agg(a.numero_documento, ', ' order by a.fecha_emision, a.creado_en) into v_parc
      from public.facturas_de_la_compra(p_orden_compra) f join public.adquisiciones a on a.id = f.adquisicion_id;
    if v_cc.otra_moneda is not null then
      raise exception 'Contabilidad registró la factura % de la %, que va en otra moneda: un pago a cuenta no se descontaría de ella. Lo que falta se paga por sus facturas en «Facturas por pagar».',
        v_cc.otra_moneda, v_nombre using errcode = 'check_violation';
    end if;
    if v_cc.comun is not null then
      raise exception 'Contabilidad registró la factura % como parcial de la %: un pago a cuenta no se puede repartir entre las OC. Lo facturado se paga por ella en «Facturas por pagar»; lo que falte, por la factura del resto.',
        v_cc.comun, v_nombre using errcode = 'check_violation';
    end if;
    if v_cc.por_pagar <= 0.005 then
      raise exception 'A la % no le queda nada que pagar: entre lo pagado a cuenta y lo pagado por sus facturas (%) llega a su total.', v_nombre, v_parc
        using errcode = 'check_violation';
    end if;
    if p_monto > v_cc.por_pagar + 0.005 then
      raise exception 'A la %, a cuenta se puede pagar hasta %: lo que le falta pagar, contando lo pagado a cuenta y lo pagado por sus facturas (%).',
        v_nombre, v_mon || to_char(v_cc.por_pagar, 'FM999G999G990D00'), v_parc
        using errcode = 'check_violation';
    end if;
  end if;
  if v_op is not null and char_length(v_op) > 60 then
    raise exception 'El número de operación pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;
  if v_comp is not null and char_length(v_comp) not between 3 and 30 then
    raise exception 'El número de la boleta, nota de venta o recibo va de 3 a 30 caracteres.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.devoluciones_orden_compra where archivo_ruta = p_ruta) then
    raise exception 'Esa constancia es la de una devolución: adjunta el voucher del pago.' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('pagos-compras', p_ruta, p_orden_compra,
                                        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  v_cancela := coalesce(p_cancela, false) or v_pagado + p_monto >= v_total;

  insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, cancela_sin_completar,
                                         operacion, comprobante_proveedor, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_orden_compra, p_fecha_pago, v_oc.moneda, p_monto, v_cancela,
          coalesce(p_cancela, false) and v_pagado + p_monto < v_total,
          v_op, v_comp, p_ruta, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);

  -- Con una factura parcial ya registrada, el pago nuevo lo toma lo que le quede libre.
  if v_oc.con_factura and exists (select 1 from public.facturas_de_la_compra(p_orden_compra)) then
    perform public.conciliar_pago_directo(array[p_orden_compra]);
  end if;

  perform public.caja_mover_por_pago('PAGO_ORDEN_COMPRA', p_id, 'EGRESO', p_caja, p_fecha_pago, p_monto, v_oc.moneda, p_monto_cuenta,
    case when v_oc.con_factura then 'Pago a cuenta de la ' else 'Pago de la ' end || v_nombre || ' · ' || v_oc.proveedor, v_oc.codigo_interno, v_op);

  if v_oc.area_id is not null then
    perform public.notificar_al_area_de_la_compra(v_oc.id,
      case when v_cancela then 'OC pagada: ' else 'Pago a cuenta de una OC: ' end || v_nombre,
      v_oc.proveedor || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00')
        || case when v_oc.recibida_en is null then '. Cuando llegue, márcala «Recibido».' else '.' end,
      '/compras/mi-area#oc-' || v_oc.id, 'ordenes_compra_materiales', v_oc.id, v_yo);
  else
    -- La ruta ya lleva la fila de la OC: el aviso nace del pago, no de la OC.
    perform public.notificar_a_permiso('compras.crear',
      case when v_cancela then 'OC pagada: ' else 'Pago a cuenta de una OC: ' end || v_nombre,
      v_oc.proveedor || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
      '/compras/ordenes#oc-' || v_oc.id, 'pagos_orden_compra', p_id, v_yo);
  end if;
  return p_id;
end;
$function$;

revoke all on function public.registrar_pago_compra(uuid, uuid, date, numeric, boolean, text, text, text, uuid, numeric) from public, anon;


-- 3.2 Cuando llega la factura, toma lo pagado. El reparto de lo pagado directo
-- entre las facturas de la compra es el de la OC con boleta: el cierre suma la
-- OC con factura que tiene un pago directo (vigente o anulado: el anulado
-- también tiene que soltar lo que la factura le había tomado). Sin pagos
-- directos, la OC con factura sigue fuera, como hasta hoy: en producción no hay
-- ninguna con un pago así, así que el reparto de lo que ya existe no cambia.

CREATE OR REPLACE FUNCTION public.compras_del_cierre(p_compras uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cierre uuid[];
  v_nuevas uuid[];
begin
  v_cierre := array(select distinct c.id from public.ordenes_compra_materiales c
                     where c.id = any(p_compras) and (not c.con_factura or exists (select 1 from public.pagos_orden_compra pc where pc.orden_compra_id = c.id)));
  v_nuevas := v_cierre;
  while cardinality(v_nuevas) > 0 loop
    v_nuevas := array(
      select distinct c.id
        from unnest(v_nuevas) n(id)
        cross join lateral (select f.adquisicion_id as id from public.facturas_de_la_compra(n.id) f
                            union
                            select x.adquisicion_id from public.pagos_adquisicion x
                              join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
                             where p.orden_compra_id = n.id and x.anulado_en is null) fx
        join public.adquisiciones a on a.id = fx.id
        cross join lateral unnest(public.compras_de_la_factura(a)) o(id)
        join public.ordenes_compra_materiales c on c.id = o.id and (not c.con_factura or exists (select 1 from public.pagos_orden_compra pc where pc.orden_compra_id = c.id))
       where not (c.id = any(v_cierre)));
    v_cierre := v_cierre || v_nuevas;
    if cardinality(v_cierre) > 200 then
      raise exception 'Estas OC pagadas directo comparten facturas con más de 200 OC: avisa al administrador del sistema.'
        using errcode = 'check_violation';
    end if;
  end loop;
  return array(select x from unnest(v_cierre) x order by 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.conciliar_pago_directo(p_compras uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cierre   uuid[];
  v_oc       record;
  v_p        record;
  v_x        record;
  v_facturas uuid[];
  v_libres   numeric[];
  v_suyas    uuid[];
  v_f        uuid;
  v_d_pago   uuid[] := '{}';
  v_d_fact   uuid[] := '{}';
  v_d_monto  numeric[] := '{}';
  v_resto    numeric;
  v_toma     numeric;
  v_hay      boolean;
  v_pago     public.pagos_orden_compra%rowtype;
  v_nombre   text;
  v_a_cuenta boolean;
  v_ref      text;
  v_por      text := nullif(btrim(coalesce(current_setting('metalwork.conciliacion_por', true), '')), '');
  j          integer;
  k          integer;
begin
  v_cierre := public.bloquear_cierre(array(select distinct x from unnest(p_compras) x where x is not null));
  if cardinality(v_cierre) = 0 then return; end if;

  -- El pozo: las facturas de la compra de cada OC del cierre, en la moneda de esa OC.
  select coalesce(array_agg(a.id order by a.id), '{}'),
         coalesce(array_agg(a.total - coalesce((
                    select sum(x.monto) from public.pagos_adquisicion x
                     where x.adquisicion_id = a.id and x.anulado_en is null
                       and (x.pago_orden_compra_id is null
                            or exists (select 1 from public.pagos_orden_compra p
                                        where p.id = x.pago_orden_compra_id and p.anulado_en is null
                                          and (x.monto_de_la_boleta is not null or not (p.orden_compra_id = any(v_cierre)))))), 0)
                  order by a.id), '{}')
    into v_facturas, v_libres
    from public.adquisiciones a
   where a.id in (select f.adquisicion_id
                    from unnest(v_cierre) c(id)
                    join public.ordenes_compra_materiales oc on oc.id = c.id
                    cross join lateral public.facturas_de_la_compra(c.id) f
                    join public.adquisiciones b on b.id = f.adquisicion_id and b.moneda = oc.moneda);

  -- El reparto: la OC que se pagó primero toma primero.
  for v_oc in select c.id, c.moneda
                from public.ordenes_compra_materiales c
                left join lateral (select p.fecha_pago, p.creado_en from public.pagos_orden_compra p
                                    where p.orden_compra_id = c.id and p.anulado_en is null
                                    order by p.fecha_pago, p.creado_en limit 1) pp on true
               where c.id = any(v_cierre)
               order by pp.fecha_pago nulls last, pp.creado_en nulls last, c.id loop
    v_suyas := array(select a.id from public.facturas_de_la_compra(v_oc.id) f
                       join public.adquisiciones a on a.id = f.adquisicion_id
                      where a.moneda = v_oc.moneda
                      order by a.fecha_emision, a.creado_en, a.id);
    continue when cardinality(v_suyas) = 0;
    for v_p in select l.pago_id, l.para_repartir from public.libre_de_los_pagos_de_compra(v_oc.id) l
                where l.para_repartir > 0 order by l.orden loop
      v_resto := v_p.para_repartir;
      foreach v_f in array v_suyas loop
        exit when v_resto <= 0;
        j := array_position(v_facturas, v_f);
        continue when j is null or v_libres[j] <= 0;
        v_toma := least(v_resto, v_libres[j]);
        v_d_pago := v_d_pago || v_p.pago_id;
        v_d_fact := v_d_fact || v_f;
        v_d_monto := v_d_monto || v_toma;
        v_resto := v_resto - v_toma;
        v_libres[j] := v_libres[j] - v_toma;
      end loop;
    end loop;
  end loop;

  -- Lo que ya está tomado y calza se queda; lo demás se anula, en todo el cierre.
  for v_x in select x.id, x.pago_orden_compra_id, x.adquisicion_id, x.monto, x.monto_de_la_boleta, x.registrado_por,
                    p.anulado_en as pago_anulado, p.motivo_anulacion as motivo_pago, a.estado as estado_factura,
                    public.nombre_de_oc(c.numero, c.referencia) as nombre,
                    -- La OC con factura que Tesorería pagó a cuenta antes de su factura (regla 24).
                    c.con_factura as a_cuenta
               from public.pagos_adquisicion x
               join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
               join public.ordenes_compra_materiales c on c.id = p.orden_compra_id
               join public.adquisiciones a on a.id = x.adquisicion_id
              where p.orden_compra_id = any(v_cierre) and x.anulado_en is null
              order by x.creado_en, x.id loop
    if v_x.monto_de_la_boleta is not null then
      -- Lo que Tesorería pasó a mano se queda mientras su pago siga y su factura esté registrada.
      continue when v_x.pago_anulado is null and v_x.estado_factura = 'REGISTRADA';
    else
      v_hay := false;
      for k in 1 .. cardinality(v_d_pago) loop
        if v_d_monto[k] is not null and v_d_pago[k] = v_x.pago_orden_compra_id
           and v_d_fact[k] = v_x.adquisicion_id and v_d_monto[k] = v_x.monto then
          v_d_monto[k] := null;
          v_hay := true;
          exit;
        end if;
      end loop;
      continue when v_hay;
    end if;
    perform set_config('metalwork.aplica_pago_directo', v_x.pago_orden_compra_id::text, true);
    update public.pagos_adquisicion
       set anulado_en = now(), anulado_por = coalesce(public.usuario_actual(), v_x.registrado_por),
           motivo_anulacion = left(case when v_x.pago_anulado is not null
                                        then 'Se anuló el pago ' || case when v_x.a_cuenta then 'a cuenta' else 'de la boleta' end || ' de la ' || v_x.nombre || ': «' || coalesce(v_x.motivo_pago, '') || '»'
                                        when v_x.estado_factura <> 'REGISTRADA'
                                        then 'La factura ya no está registrada: deja de tomar lo pagado ' || case when v_x.a_cuenta then 'a cuenta' else 'por la boleta' end || ' de la ' || v_x.nombre || '.'
                                        else 'La factura ya no toma así el pago ' || case when v_x.a_cuenta then 'a cuenta' else 'de la boleta' end || ' de la ' || v_x.nombre || ': '
                                             || coalesce(v_por, 'cambió la factura, su anexo o sus pagos') || '.' end, 500)
     where id = v_x.id;
  end loop;

  -- Lo que falta tomar.
  for k in 1 .. cardinality(v_d_pago) loop
    continue when v_d_monto[k] is null;
    select * into v_pago from public.pagos_orden_compra where id = v_d_pago[k];
    select public.nombre_de_oc(c.numero, c.referencia), c.con_factura into v_nombre, v_a_cuenta
      from public.ordenes_compra_materiales c where c.id = v_pago.orden_compra_id;
    -- Con el sufijo cabe en los 120 de la referencia.
    v_ref := left(case when v_a_cuenta then 'Pago a cuenta de la ' else 'Pago por la boleta de la ' end || v_nombre, 108);
    -- La fecha y la operación van enteras o no van: cortadas no se leen. Si no
    -- caben las dos, la operación primero: la fecha del pago se ve a su lado.
    if char_length(v_ref || ' del DD/MM/YYYY' || coalesce(' · op. ' || btrim(v_pago.operacion), '')) <= 108 then
      v_ref := v_ref || ' del ' || to_char(v_pago.fecha_pago, 'DD/MM/YYYY') || coalesce(' · op. ' || btrim(v_pago.operacion), '');
    elsif char_length(v_ref || coalesce(' · op. ' || btrim(v_pago.operacion), '')) <= 108 then
      v_ref := v_ref || coalesce(' · op. ' || btrim(v_pago.operacion), '');
    elsif char_length(v_ref || ' del DD/MM/YYYY') <= 108 then
      v_ref := v_ref || ' del ' || to_char(v_pago.fecha_pago, 'DD/MM/YYYY');
    end if;
    if exists (select 1 from public.pagos_adquisicion x
                where x.adquisicion_id = v_d_fact[k] and x.anulado_en is null and x.referencia = v_ref) then
      v_ref := v_ref || ' · ' || left(v_pago.id::text, 8);
    end if;
    perform set_config('metalwork.aplica_pago_directo', v_pago.id::text, true);
    insert into public.pagos_adquisicion (adquisicion_id, fecha, monto, referencia, registrado_por, pago_orden_compra_id)
    values (v_d_fact[k], v_pago.fecha_pago, v_d_monto[k], v_ref, v_pago.registrado_por, v_pago.id);
  end loop;
  perform set_config('metalwork.aplica_pago_directo', '', true);
  -- Regla 24: lo pagado a cuenta de una OC con factura lo toman sus facturas.
  -- Se mira aquí, al final de cada reparto, y no solo al registrar la factura:
  -- la corrección de la factura concilia una sola vez, al final, y por ahí
  -- volvía a abrirse el doble pago (otra moneda, o menos de lo pagado).
  if current_setting('metalwork.corrigiendo', true) is distinct from 'factura' then
    perform public.pago_a_cuenta_con_su_factura(c.id)
       from public.ordenes_compra_materiales c
      where c.id = any(v_cierre) and c.con_factura and exists (select 1 from public.facturas_de_la_compra(c.id));
  end if;
  perform public.avisar_pago_directo(v_cierre);
end;
$function$;


-- 3.2b Lo pagado a cuenta frente a las facturas de la OC. La factura tiene que
-- tomarlo: si no, esa plata no se vería en ninguna pantalla y la factura se
-- pagaría entera otra vez. No se acepta la factura de la OC en otra moneda
-- (no puede tomarlo), ni la que cubre la OC entera por menos de lo pagado. La
-- que cubre solo una parte (`parcial`) toma lo que alcanza y el resto queda a
-- cuenta, para la factura que complete la OC: el pendiente de Contabilidad
-- sigue abierto hasta entonces. Cuando no queda nada a cuenta, o la OC ya
-- tiene sus facturas enteras, se cierra. La llaman la conciliación y el
-- registro de la factura; con una OC sin factura registrada no hace nada.
create or replace function public.pago_a_cuenta_con_su_factura(p_compra uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_c      public.ordenes_compra_materiales%rowtype;
  v_pagado numeric;
  v_tomado numeric;
  v_entera boolean;
  v_otra   text;
  v_mon    text;
begin
  select * into v_c from public.ordenes_compra_materiales where id = p_compra;
  if not found or not v_c.con_factura or not exists (select 1 from public.facturas_de_la_compra(p_compra)) then
    return;
  end if;
  select coalesce(sum(p.monto), 0) into v_pagado
    from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null;
  v_pagado := v_pagado - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d
                                    where d.orden_compra_id = p_compra and d.anulado_en is null), 0);
  select coalesce(sum(x.monto), 0) into v_tomado
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
    join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
   where p.orden_compra_id = p_compra and x.anulado_en is null;
  v_entera := public.compra_facturada_entera(p_compra);
  if v_pagado > 0.005 and public.factura_parcial_comun(p_compra) is not null then
    raise exception 'Tesorería pagó a cuenta de la % %, y la factura % va como parcial: el sistema la reparte entre sus OC en proporción al total de cada una y no le puede descontar ese pago. Pide a Tesorería que anule el pago a cuenta y vuelve a intentarlo: ese mismo pago, con su voucher, se registra después por la factura en «Facturas por pagar».',
      public.nombre_de_oc(v_c.numero, v_c.referencia), case when v_c.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_pagado, 'FM999G999G990D00'),
      public.factura_parcial_comun(p_compra)
      using errcode = 'check_violation';
  end if;
  if v_pagado > v_tomado + 0.005 then
    v_mon := case when v_c.moneda = 'USD' then 'US$ ' else 'S/ ' end;
    select a.numero_documento || ' va en ' || case when a.moneda = 'USD' then 'dólares' else 'soles' end into v_otra
      from public.facturas_de_la_compra(p_compra) f
      join public.adquisiciones a on a.id = f.adquisicion_id
     where a.moneda <> v_c.moneda
     order by a.fecha_emision, a.creado_en
     limit 1;
    if v_otra is not null then
      raise exception 'Tesorería pagó a cuenta de la % %, y la factura %: la factura de una OC pagada a cuenta va en la moneda de la OC, para tomar lo pagado. Corrígela, o pide a Tesorería que anule el pago a cuenta antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'), v_otra
        using errcode = 'check_violation';
    end if;
    -- Sus facturas parciales ya suman la OC entera: marcarla parcial no cambia nada, lo que no cuadra es el total.
    if v_entera and not exists (select 1 from public.facturas_de_la_compra(p_compra) f where not f.parcial) then
      raise exception 'Tesorería pagó a cuenta de la % %, y con sus facturas la OC queda facturada entera, pero toman solo %: lo facturado no va por menos de lo pagado a cuenta. Revisa el total de la factura, o pide a Tesorería que anule el pago a cuenta que sobra antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'),
        v_mon || to_char(v_tomado, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
    if v_entera then
      raise exception 'Tesorería pagó a cuenta de la % %, y sus facturas toman solo %: la factura que cubre la OC entera no va por menos de lo pagado. Si cubre solo una parte de la OC, márcala como parcial; si no, corrígela o pide a Tesorería que anule el pago a cuenta antes.',
        public.nombre_de_oc(v_c.numero, v_c.referencia), v_mon || to_char(v_pagado, 'FM999G999G990D00'),
        v_mon || to_char(v_tomado, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
    -- Factura parcial: lo que sobra sigue a cuenta y Contabilidad sigue debiendo la del resto.
    return;
  end if;
  perform public.entre_areas_cerrar('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', p_compra);
end;
$$;
comment on function public.pago_a_cuenta_con_su_factura(uuid) is
  'Regla 24: comprueba que las facturas registradas de la OC tomen lo que Tesorería pagó a cuenta (en su moneda; la que la cubre entera, no por menos) y cierra el pendiente de Contabilidad cuando ya no queda nada a cuenta o la OC tiene sus facturas enteras. Interna.';
revoke all on function public.pago_a_cuenta_con_su_factura(uuid) from public, anon, authenticated;


-- 3.3 Lo que Contabilidad debe: registrar la factura. El pendiente se cierra por
-- cada camino por el que la OC queda con su factura registrada: la factura que
-- se registra con la OC, el vínculo con la OC que se suma después y la factura
-- que Logística anexa a la OC cuando Contabilidad ya la registró. Antes de
-- cerrar se lee la OC con `for update`, la misma fila que lee el pago.
create or replace function public.fn_entre_areas_factura_registrada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_compras uuid[];
  v_adq     public.adquisiciones%rowtype;
  v_oc      uuid;
  v_c       public.ordenes_compra_materiales%rowtype;
begin
  if tg_table_name = 'adquisiciones' then
    if new.estado is distinct from 'REGISTRADA' then return null; end if;
    v_compras := public.compras_de_la_factura(new);
  elsif tg_table_name = 'adquisiciones_ordenes_compra' then
    if new.quitada_en is not null then return null; end if;
    select * into v_adq from public.adquisiciones a where a.id = new.adquisicion_id;
    if v_adq.estado is distinct from 'REGISTRADA' then return null; end if;
    -- Las demás OC de la factura también: con esta OC puede quedar parcial de varias.
    v_compras := array[new.orden_compra_id] || public.compras_de_la_factura(v_adq);
  else
    if new.tipo <> 'FACTURA' or new.anulado_en is not null then return null; end if;
    v_compras := array[new.orden_compra_id];
  end if;
  for v_oc in select distinct c.id
                from unnest(v_compras) o(id)
                join public.ordenes_compra_materiales c on c.id = o.id and c.con_factura
               order by c.id loop
    select * into v_c from public.ordenes_compra_materiales where id = v_oc for update;
    -- Mientras se corrige una factura, la conciliación corre una vez al final y
    -- mira ahí lo pagado a cuenta (`conciliar_pago_directo`). La OC sin pagos a
    -- cuenta no tiene qué conciliar: su pendiente se cierra ya.
    continue when current_setting('metalwork.corrigiendo', true) = 'factura'
              and exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = v_oc);
    perform public.pago_a_cuenta_con_su_factura(v_oc);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_entre_areas_factura_registrada() from public, anon, authenticated;
create or replace trigger trg_entre_areas_factura_registrada
  after insert or update on public.adquisiciones
  for each row execute function public.fn_entre_areas_factura_registrada();
create or replace trigger trg_entre_areas_factura_registrada
  after insert or update on public.adquisiciones_ordenes_compra
  for each row execute function public.fn_entre_areas_factura_registrada();
create or replace trigger trg_entre_areas_factura_registrada
  after insert or update on public.documentos_compra_material
  for each row execute function public.fn_entre_areas_factura_registrada();

-- 3.3b El documento anulado ya no debe nada. La OC anulada no espera su
-- entrega ni su factura, y el pago a cuenta anulado (sin otro vigente) no
-- espera factura que lo tome: sus pendientes se cierran, no se borran. Lo
-- mismo la OS anulada (regla 28), en la sección 4.
create or replace function public.fn_entre_areas_compra_anulada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_table_name = 'ordenes_compra_materiales' then
    if new.anulada_en is not null and old.anulada_en is null then
      perform public.entre_areas_cerrar('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', new.id);
      perform public.entre_areas_cerrar('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', new.id);
    end if;
  elsif new.anulado_en is not null and old.anulado_en is null
        and not exists (select 1 from public.pagos_orden_compra p
                         where p.orden_compra_id = new.orden_compra_id and p.anulado_en is null) then
    perform public.entre_areas_cerrar('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', new.orden_compra_id);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_entre_areas_compra_anulada() from public, anon, authenticated;
create or replace trigger trg_entre_areas_compra_anulada
  after update on public.ordenes_compra_materiales
  for each row execute function public.fn_entre_areas_compra_anulada();
create or replace trigger trg_entre_areas_compra_anulada
  after update on public.pagos_orden_compra
  for each row execute function public.fn_entre_areas_compra_anulada();

-- 3.3c La OC con factura pagada a cuenta se anula después de anular su pago a
-- cuenta: no lleva devoluciones (`registrar_devolucion_compra` es de las OC con
-- boleta), así que el motivo ya no manda a registrar una devolución que la base
-- rechaza. Lo demás, como está hoy en la base.
CREATE OR REPLACE FUNCTION public.motivo_para_no_anular_compra(p_compra uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_c      public.ordenes_compra_materiales%rowtype;
  v_nombre text;
  v_doc    text;
  v_neto   numeric;
begin
  select * into v_c from public.ordenes_compra_materiales where id = p_compra;
  if not found then
    return 'La compra no existe.';
  end if;
  v_nombre := public.nombre_de_oc(v_c.numero, v_c.referencia);
  if v_c.aprobacion = 'ANULADA' then
    return format('La %s ya está anulada.', v_nombre);
  end if;
  if v_c.aprobacion = 'POR_APROBAR' then
    return format('La %s espera aprobación: si no va, recházala con su motivo.', v_nombre);
  end if;
  if v_c.aprobacion = 'RECHAZADA' then
    return format('La %s ya está rechazada.', v_nombre);
  end if;
  if v_c.recibida_en is not null then
    return format('La %s ya la recibió %s: no se anula.', v_nombre,
                  coalesce((select a.nombre from public.areas a where a.id = v_c.area_id), 'su área'));
  end if;
  -- Nada entró.
  if v_c.entregado_almacen_en is not null
     or exists (select 1 from public.ingresos_pendientes_almacen i where i.orden_compra_id = p_compra)
     or exists (select 1 from public.movimientos_materiales m
                  join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                 where d.orden_compra_id = p_compra) then
    return format('La %s ya entró a Almacén: no se anula. Si el material se devuelve al proveedor, eso se registra aparte.', v_nombre);
  end if;
  if v_c.recojo in ('RECOGIDO', 'DEJADO') then
    return format('El conductor ya recogió la %s: no se anula con el material en camino.', v_nombre);
  end if;
  select g.numero into v_doc from public.guias_remision_compra g
   where g.orden_compra_id = p_compra and g.anulada_en is null order by g.cargada_en limit 1;
  if found then
    return format('El proveedor ya despachó la %s con la guía %s: si no llega, que Logística anule la guía antes.', v_nombre, v_doc);
  end if;
  -- Nada pagado: ni factura ni lo neto de la boleta.
  select a.numero_documento into v_doc
    from public.adquisiciones a
   where a.orden_compra_id = p_compra
      or exists (select 1 from public.adquisiciones_ordenes_compra l
                  where l.adquisicion_id = a.id and l.orden_compra_id = p_compra and l.quitada_en is null)
   order by a.creado_en limit 1;
  if found then
    return format('Contabilidad registró la factura %s para la %s: que la corrija para quitarle esta OC antes de anularla.',
                  coalesce(v_doc, 'sin número'), v_nombre);
  end if;
  select coalesce(d.numero_documento, d.nombre_archivo) into v_doc from public.documentos_compra_material d
   where d.orden_compra_id = p_compra and d.tipo = 'FACTURA' and d.anulado_en is null order by d.creado_en limit 1;
  if found then
    if v_c.area_id is not null then
      return format('%s le anexó a la %s la factura %s: si no corresponde, que Logística anule ese anexo antes.',
                    coalesce((select a.nombre from public.areas a where a.id = v_c.area_id), 'Su área'), v_nombre, v_doc);
    end if;
    return format('Logística le anexó a la %s la factura %s: si no corresponde, que anule ese anexo antes.', v_nombre, v_doc);
  end if;
  -- La boleta de una parte (20261022200000): primero se anula ella, y antes sus pagos.
  select d.numero_documento into v_doc from public.documentos_compra_material d
   where d.orden_compra_id = p_compra and d.monto_de_la_parte is not null and d.anulado_en is null order by d.creado_en limit 1;
  if found then
    return format('La %s tiene anexada la boleta %s de una parte: que Logística la anule antes%s.', v_nombre, v_doc,
                  case when exists (select 1 from public.pagos_parte_con_boleta x where x.orden_compra_id = p_compra and x.anulado_en is null)
                       then ', y antes Tesorería anule lo que le pagó' else '' end);
  end if;
  -- La OC con boleta que Gerencia aprobó antes del 20/10 se dio por pagada fuera del
  -- sistema (migración 20261020210000): nada en él dice que no se pagó.
  if not v_c.con_factura and not v_c.pago_en_tesoreria then
    return format('La %s va con boleta y se aprobó antes de que Tesorería pagara en el sistema: se dio por pagada fuera. Si no se pagó, que Tesorería la pase a su lista («No se pagó») y después se anula.', v_nombre);
  end if;
  v_neto := coalesce((select sum(p.monto) from public.pagos_orden_compra p where p.orden_compra_id = p_compra and p.anulado_en is null), 0)
          - coalesce((select sum(x.monto) from public.devoluciones_orden_compra x where x.orden_compra_id = p_compra and x.anulado_en is null), 0);
  -- La OC con factura pagada a cuenta (regla 24) no lleva devoluciones: lo que
  -- el proveedor devuelve se registra anulando el pago a cuenta.
  if v_neto > 0 and v_c.con_factura then
    return format('Tesorería le pagó a cuenta %s %s a la %s: cuando el proveedor lo devuelva, Tesorería anula ese pago a cuenta en Cuentas por pagar y después se anula la OC.',
                  case when v_c.moneda = 'USD' then 'US$' else 'S/' end, to_char(v_neto, 'FM999G999G990D00'), v_nombre);
  end if;
  if v_neto > 0 then
    return format('Tesorería le pagó %s %s a la %s: el proveedor tiene que devolverlo antes, y Tesorería registra esa devolución.',
                  case when v_c.moneda = 'USD' then 'US$' else 'S/' end, to_char(v_neto, 'FM999G999G990D00'), v_nombre);
  end if;
  return null;
end;
$function$;
revoke all on function public.motivo_para_no_anular_compra(uuid) from public, anon, authenticated;

-- 3.4 Lo que Tesorería ve para pagar a cuenta: cada OC con factura aprobada
-- que Contabilidad todavía no registra, con lo ya pagado a cuenta y, si la OC
-- ya siguió sin esperar, quién siguió y por qué. Lo lee Tesorería (quien paga
-- y quien consulta sus documentos): el pendiente lo ve aquí aunque lo haya
-- abierto otra cuenta de su puesto. La OC con solo facturas parciales sigue
-- aquí, con lo que esas facturas tomaron: el resto se sigue pagando a cuenta.
-- La forma de la tabla cambió en esta misma entrega: se suelta antes de crearla.
drop function if exists public.compras_con_factura_sin_registrar();
create or replace function public.compras_con_factura_sin_registrar()
returns table (
  id uuid, numero text, referencia text, proveedor_id uuid, proveedor text, proveedor_documento text,
  codigo_interno text, moneda text, total numeric, sin_precio boolean, condicion_pago text, dias_credito integer,
  creado_en timestamptz, aprobado_en timestamptz, pagado numeric, cancelada boolean, ultimo_pago date,
  factura_anexada text, siguio_puesto text, siguio_motivo text, siguio_en timestamptz,
  facturas_parciales text, tomado numeric, facturado numeric, por_pagar numeric, factura_otra_moneda text, parciales_deben numeric, factura_comun text,
  factura_comun_id uuid)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('tesoreria.registrar_pagos') or public.tiene_permiso('tesoreria.ver_documentos')) then
    raise exception 'No tienes permiso para ver las OC por pagar.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, c.numero, c.referencia, c.proveedor_id, c.proveedor, p.numero_documento, c.codigo_interno, c.moneda,
         t.total,
         exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.precio_unitario is null),
         c.condicion_pago, c.dias_credito, c.creado_en, c.aprobado_en,
         nt.neto::numeric(14, 2),
         nt.neto > 0 and (coalesce(pc.sin_completar, false) or lf.por_pagar <= 0.005),
         g.ultimo,
         (select coalesce(d.numero_documento, d.nombre_archivo) from public.documentos_compra_material d
           where d.orden_compra_id = c.id and d.tipo = 'FACTURA' and d.anulado_en is null
           order by d.creado_en desc limit 1),
         pe.avanzo_puesto, pe.motivo, pe.abierto_en,
         (select string_agg(a.numero_documento, ', ' order by a.fecha_emision, a.creado_en)
            from public.facturas_de_la_compra(c.id) f join public.adquisiciones a on a.id = f.adquisicion_id),
         lf.tomado::numeric(14, 2),
         lf.facturado::numeric(14, 2), lf.por_pagar::numeric(14, 2), lf.otra_moneda, lf.debe::numeric(14, 2), lf.comun,
         -- Solo mientras se debe algo de ella: pagada entera, ya no está en «Facturas por pagar».
         (select fc.adquisicion_id from public.factura_parcial_comun_de(c.id) fc
            join public.adquisiciones a on a.id = fc.adquisicion_id
           where lf.comun is not null
             and a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                      where x.adquisicion_id = a.id and x.anulado_en is null), 0) > 0.005)
    from public.ordenes_compra_materiales c
    left join public.proveedores p on p.id = c.proveedor_id
    cross join lateral (select public.total_orden_compra(c.id) as total) t
    left join lateral (
      select sum(x.monto) as pagado, max(x.fecha_pago) as ultimo
        from public.pagos_orden_compra x where x.orden_compra_id = c.id and x.anulado_en is null
    ) g on true
    left join lateral (
      select sum(x.monto) as devuelto from public.devoluciones_orden_compra x
       where x.orden_compra_id = c.id and x.anulado_en is null
    ) dv on true
    cross join lateral (select coalesce(g.pagado, 0) - coalesce(dv.devuelto, 0) as neto) nt
    cross join lateral public.pago_que_cancela_la_compra(c.id, null) pc
    cross join lateral public.lo_que_falta_a_cuenta(c.id) lf
    left join lateral (
      select e.avanzo_puesto, e.motivo, e.abierto_en from public.pendientes_entre_areas e
       where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_tipo = 'ORDEN_COMPRA'
         and e.documento_id = c.id and e.estado = 'ABIERTO'
       limit 1
    ) pe on true
   where c.con_factura and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
     and not public.compra_facturada_entera(c.id)
   order by coalesce(c.aprobado_en, c.creado_en), c.id;
end;
$$;
comment on function public.compras_con_factura_sin_registrar() is
  'Las OC con factura aprobadas que Contabilidad todavía no registra entera: lo que Tesorería puede pagar a cuenta mientras la regla 24 avisa, con lo ya pagado, las facturas parciales, lo facturado y lo que tomaron, lo que todavía se puede pagar a cuenta (`por_pagar`), lo que sus facturas parciales todavía esperan de ella (`parciales_deben`) y la factura en otra moneda o la parcial de varias OC (`factura_comun`, con su id en `factura_comun_id` mientras se debe algo de ella) que no lo dejan y, si siguió sin esperar, quién y por qué. Para Tesorería.';
revoke all on function public.compras_con_factura_sin_registrar() from public, anon;
grant execute on function public.compras_con_factura_sin_registrar() to authenticated;

-- 3.5 Antes de dar de alta la factura: si no puede tomar lo que Tesorería pagó
-- a cuenta de sus OC, se dice antes de crear el borrador. Sin esto la factura
-- quedaba en un borrador que no se podía completar ni marcar como parcial.
-- Devuelve el porqué, o null si la factura lo puede tomar. La base lo vuelve a
-- mirar al registrarla (`pago_a_cuenta_con_su_factura`).
create or replace function public.factura_que_no_toma_lo_pagado_a_cuenta(p_ordenes uuid[], p_parciales uuid[], p_moneda text, p_total numeric)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v       record;
  v_resto numeric := 0;
  v_nom   text[] := '{}';
  v_mon   text;
  v_completa boolean := false;
begin
  perform public.exigir_permiso('adquisiciones.registrar');
  -- La factura parcial de varias OC no se cruza con lo pagado a cuenta.
  if cardinality(coalesce(p_ordenes, '{}')) > 1 and cardinality(coalesce(p_parciales, '{}')) > 0 then
    select public.nombre_de_oc(c.numero, c.referencia) into v_mon
      from public.ordenes_compra_materiales c
     where c.id = any(p_ordenes) and c.con_factura
       and exists (select 1 from public.pagos_orden_compra p where p.orden_compra_id = c.id and p.anulado_en is null)
     order by c.numero limit 1;
    if v_mon is not null then
      return format('Tesorería pagó a cuenta de la %s, y una factura parcial de varias OC no le puede descontar ese pago (el sistema la reparte en proporción al total de cada OC). Pide a Tesorería que anule el pago a cuenta y regístrala después: ese mismo pago, con su voucher, se registra por la factura en «Facturas por pagar».', v_mon);
    end if;
  end if;
  for v in
    select c.id, c.moneda, public.nombre_de_oc(c.numero, c.referencia) as nombre,
           -- La parcial que con esta factura completa la OC (de una sola OC) la cubre entera.
           c.id = any(coalesce(p_parciales, '{}'))
             and not (cardinality(p_ordenes) = 1 and p_total is not null
                      and coalesce((select f.facturado from public.compras_facturadas(array[c.id], null) f
                                     where f.orden_compra_id = c.id), 0) + p_total >= public.total_orden_compra(c.id) - 0.005) as parcial,
           c.id = any(coalesce(p_parciales, '{}')) as marcada,
           coalesce((select sum(p.monto) from public.pagos_orden_compra p where p.orden_compra_id = c.id and p.anulado_en is null), 0)
           - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                         join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id and p.anulado_en is null
                         join public.adquisiciones a on a.id = x.adquisicion_id and a.estado = 'REGISTRADA'
                        where p.orden_compra_id = c.id and x.anulado_en is null), 0) as libre
      from public.ordenes_compra_materiales c
     where c.id = any(coalesce(p_ordenes, '{}')) and c.con_factura
     order by c.id
  loop
    continue when v.libre <= 0.005;
    v_mon := case when v.moneda = 'USD' then 'US$ ' else 'S/ ' end;
    if v.moneda is distinct from p_moneda then
      return format('Tesorería pagó a cuenta %s de la %s: la factura va en la moneda de la OC para tomarlo. Revisa la moneda.',
                    v_mon || to_char(v.libre, 'FM999G999G990D00'), v.nombre);
    end if;
    if not v.parcial then
      v_resto := v_resto + v.libre;
      v_nom := v_nom || v.nombre;
      v_completa := v_completa or v.marcada;
    end if;
  end loop;
  if p_total is not null and p_total + 0.005 < v_resto then
    v_mon := case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end;
    if v_completa then
      return format('Tesorería pagó a cuenta %s de la %s, y con esta factura de %s la OC queda facturada entera: lo facturado no va por menos de lo pagado a cuenta. Revisa el total, o pide a Tesorería que anule el pago a cuenta que sobra.',
                    v_mon || to_char(v_resto, 'FM999G999G990D00'), array_to_string(v_nom, ' y la '),
                    v_mon || to_char(p_total, 'FM999G999G990D00'));
    end if;
    return format('Tesorería pagó a cuenta %s de la %s, y la factura es por %s: si cubre solo una parte de la OC, márcala como parcial; si no, revisa el total.',
                  v_mon || to_char(v_resto, 'FM999G999G990D00'), array_to_string(v_nom, ' y la '),
                  v_mon || to_char(p_total, 'FM999G999G990D00'));
  end if;
  return null;
end;
$$;
comment on function public.factura_que_no_toma_lo_pagado_a_cuenta(uuid[], uuid[], text, numeric) is
  'Regla 24: antes de crear la factura, por qué no podría tomar lo que Tesorería pagó a cuenta de sus OC (otra moneda, o por menos sin marcarla parcial), o null. Para Contabilidad (adquisiciones.registrar).';
revoke all on function public.factura_que_no_toma_lo_pagado_a_cuenta(uuid[], uuid[], text, numeric) from public, anon;
grant execute on function public.factura_que_no_toma_lo_pagado_a_cuenta(uuid[], uuid[], text, numeric) to authenticated;


-- 4. Regla 28: Gerencia aprueba la OS aunque el proveedor no tenga cuenta -------------------------
-- 4.1 El candado de la aprobación (migración 20261212140000) pregunta a la
-- regla. La OS ya está tomada por el UPDATE que la aprueba.
create or replace function public.fn_os_aprobada_con_cuenta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.aprobacion = 'APROBADA' and old.aprobacion is distinct from 'APROBADA'
     and not exists (select 1 from public.proveedor_cuentas c
                      where c.proveedor_id = new.proveedor_id and c.activo
                        and not public.es_cuenta_de_detracciones(c.banco))
     and not public.entre_areas_deja_seguir('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', new.id, new.numero,
                                            new.codigo_interno, new.creado_en) then
    raise exception 'La % no se puede aprobar: % no tiene una cuenta bancaria registrada para el pago%. Pide a Logística que la agregue en el padrón de proveedores.',
      new.numero, coalesce(new.proveedor, 'el proveedor'),
      case when exists (select 1 from public.proveedor_cuentas c where c.proveedor_id = new.proveedor_id and c.activo)
           then ' (la del Banco de la Nación es solo para la detracción)' else '' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_os_aprobada_con_cuenta() is
  'Candado de la regla 28 («Gerencia espera a Logística»): la OS se aprueba si su proveedor tiene una cuenta para el pago; si no, y la regla avisa, con el motivo de Gerencia, y la cuenta se pide al pagar. En «Frena», como antes.';
revoke all on function public.fn_os_aprobada_con_cuenta() from public, anon, authenticated;

-- 4.2 La cuenta se pide al pagar. Lo que se paga al proveedor sale a su cuenta:
-- sin ella Tesorería no tiene adónde transferirle. El depósito de la detracción
-- va a la cuenta del Banco de la Nación y no la pide. Es un disparador propio,
-- sin tocar `registrar_pago_servicio`. En producción toda OS aprobada tiene la
-- cuenta de su proveedor (la pedía la aprobación), así que nada cambia para lo
-- que ya existe.
create or replace function public.fn_pago_servicio_con_cuenta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_os public.ordenes_servicio%rowtype;
begin
  if new.destino is distinct from 'PROVEEDOR' then return new; end if;
  -- Solo la OS que Gerencia aprobó sin la cuenta: su pendiente sigue abierto
  -- mientras falte. La de siempre se aprobó con la cuenta y se paga como antes.
  if not exists (select 1 from public.pendientes_entre_areas e
                  where e.regla_codigo = 'CUENTA_BANCARIA_PARA_APROBAR' and e.documento_tipo = 'ORDEN_SERVICIO'
                    and e.documento_id = new.orden_servicio_id and e.estado = 'ABIERTO') then
    return new;
  end if;
  select * into v_os from public.ordenes_servicio where id = new.orden_servicio_id;
  if not exists (select 1 from public.proveedor_cuentas c
                  where c.proveedor_id = v_os.proveedor_id and c.activo
                    and not public.es_cuenta_de_detracciones(c.banco)) then
    raise exception 'La % no se puede pagar todavía: % no tiene una cuenta bancaria registrada para el pago%. Pide a Logística que la agregue en el padrón de proveedores.',
      v_os.numero, coalesce(v_os.proveedor, 'el proveedor'),
      case when exists (select 1 from public.proveedor_cuentas c where c.proveedor_id = v_os.proveedor_id and c.activo)
           then ' (la del Banco de la Nación es solo para la detracción)' else '' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_pago_servicio_con_cuenta() from public, anon, authenticated;
create or replace trigger trg_pago_servicio_con_cuenta
  before insert on public.pagos_orden_servicio
  for each row execute function public.fn_pago_servicio_con_cuenta();

-- 4.3 Lo que Logística debe: registrar la cuenta. Se cierra cuando el proveedor
-- tiene una cuenta activa para el pago, al registrarla o al reactivarla. Antes
-- se toman sus OS con `for update`, la fila que toma la aprobación; recién
-- después se buscan los pendientes, para ver también el que abrió una
-- aprobación que terminó mientras tanto.
create or replace function public.fn_entre_areas_cuenta_del_proveedor()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_os uuid;
begin
  if not new.activo or public.es_cuenta_de_detracciones(new.banco) or new.proveedor_id is null then
    return null;
  end if;
  perform 1 from public.ordenes_servicio o where o.proveedor_id = new.proveedor_id order by o.id for update;
  for v_os in select distinct e.documento_id
                from public.pendientes_entre_areas e
                join public.ordenes_servicio o on o.id = e.documento_id and o.proveedor_id = new.proveedor_id
               where e.regla_codigo = 'CUENTA_BANCARIA_PARA_APROBAR' and e.documento_tipo = 'ORDEN_SERVICIO'
                 and e.estado in ('ABIERTO', 'AUTORIZADO')
               order by 1 loop
    perform public.entre_areas_cerrar('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', v_os);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_entre_areas_cuenta_del_proveedor() from public, anon, authenticated;
create or replace trigger trg_entre_areas_cuenta_del_proveedor
  after insert or update on public.proveedor_cuentas
  for each row execute function public.fn_entre_areas_cuenta_del_proveedor();

-- 4.4 La OS anulada ya no espera la cuenta de su proveedor: se cierra su pendiente.
create or replace function public.fn_entre_areas_servicio_anulado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.estado = 'ANULADA' and old.estado is distinct from 'ANULADA' then
    perform public.entre_areas_cerrar('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_entre_areas_servicio_anulado() from public, anon, authenticated;
create or replace trigger trg_entre_areas_servicio_anulado
  after update on public.ordenes_servicio
  for each row execute function public.fn_entre_areas_servicio_anulado();

-- 5. Las tres reglas gobiernan su candado y pasan a «Avisa» -------------------------------------------
-- Primero lo que las conecta (mientras frenan, se puede escribir): a quién le
-- queda el pendiente, cuál es su paso, de qué documento, quién puede seguir y
-- con qué función se sabe si ve el documento. Después, el modo aprobado, por
-- `cambiar_regla_entre_areas` y solo la primera vez: si el administrador ya
-- cambió una (tiene historial), se respeta lo que dejó.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = true,
       permiso_que_debe = v.debe, paso = v.paso, documento_tipo = v.tipo, documento_tabla = v.tabla,
       permiso_que_espera = v.espera, funcion_que_ve = v.ve
  from (values
    ('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'compras.crear',
     'Revisa la compra que Almacén recibió sin tu entrega marcada.', 'ORDEN_COMPRA', 'ordenes_compra_materiales',
     'almacen.recibir', 've_la_orden_de_compra'),
    ('FACTURA_REGISTRADA_PARA_PAGAR', 'adquisiciones.registrar',
     'Registra la factura de la compra.', 'ORDEN_COMPRA', 'ordenes_compra_materiales',
     'tesoreria.registrar_pagos', 've_la_orden_de_compra'),
    ('CUENTA_BANCARIA_PARA_APROBAR', 'compras.crear',
     'Registra la cuenta bancaria del proveedor para el pago.', 'ORDEN_SERVICIO', 'ordenes_servicio',
     'compras.configurar_aprobacion', 've_la_orden_de_servicio')
  ) as v(codigo, debe, paso, tipo, tabla, espera, ve)
 where r.codigo = v.codigo and r.modo = 'FRENA'
   and (r.gobernada, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla, r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, v.debe, v.paso, v.tipo, v.tabla, v.espera, v.ve);

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA',
          'Entrega 3 del plan de áreas independientes: Almacén recibe la compra que llegó con un motivo, y la entrega se da por hecha con su recepción.'),
      (2, 'FACTURA_REGISTRADA_PARA_PAGAR',
          'Entrega 3 del plan de áreas independientes: Tesorería paga a cuenta la OC aprobada con su voucher, y la factura lo toma al registrarse.'),
      (3, 'CUENTA_BANCARIA_PARA_APROBAR',
          'Entrega 3 del plan de áreas independientes: Gerencia aprueba la OS con un motivo, y la cuenta del proveedor se pide al pagar.')
    ) as v(orden, codigo, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, 'AVISA', null, r.motivo);
    end if;
  end loop;
end $$;
