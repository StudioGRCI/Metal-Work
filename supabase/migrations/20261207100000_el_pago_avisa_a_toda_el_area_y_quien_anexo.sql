-- =============================================================================
-- EL PAGO DE LA OC DEL ÁREA SE LE AVISA A TODA EL ÁREA, Y LOS MENSAJES DICEN QUIÉN ANEXÓ
-- -----------------------------------------------------------------------------
-- El PR #352 dejó anotadas dos cosas de la OC directa de las áreas, y
-- StudioGRCI pidió el 2026-12-07 corregir las dos («Sí, los dos»):
--
--   1. El aviso de que Tesorería pagó la OC del área le llegaba solo a quien la
--      emitió. Si esa persona falta o cambia de puesto, nadie del área se entera
--      de que ya puede ir por lo comprado. Ahora le llega a todos los del área que
--      emiten OC directas (`compras.directa_area`), menos a quien registró el pago.
--      Si en el área no queda nadie así, le llega a quien la emitió, como antes.
--   2. Contabilidad y Tesorería leían «Logística anexó la factura…» también
--      cuando la anexó el área. Los mensajes de Adquisiciones (registrar la
--      boleta de una parte, la factura que ya tiene la OC, corregir la factura de
--      un anexo) dicen ahora el área que la anexó. `pasar_compra_a_tesoreria`
--      cambia igual por si una OC del área llega ahí, aunque hoy nace ya en
--      Tesorería y la función sale antes de esos mensajes. Quien anula un anexo sigue
--      siendo Logística (`anular_documento_compra` pide `compras.crear`), y eso no
--      cambia. Además, el mensaje que mandaba a «Factura que anexó Logística»
--      nombra el campo como se llama hoy: «Factura anexada a la OC».
--
-- El área de una cuenta se saca de un solo lugar, `area_del_usuario`, que también
-- usa `area_que_compra`: la de su ficha y, si no tiene, la que va con su puesto.
--
-- Sin DROP ni DELETE. Las funciones se cambian frase por frase sobre la definición
-- vigente, y la migración se detiene si la frase no está. Volver a correrla deja
-- lo mismo.
-- =============================================================================

-- 1. El área de una cuenta, en un solo lugar -------------------------------------------------------
create or replace function public.area_del_usuario(p_usuario uuid)
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $$
  select coalesce(u.area_id,
                  (select a.id from public.areas a
                    where a.codigo = case r.codigo when 'ADMINISTRACION' then 'ADM'
                                                   when 'RECURSOS_HUMANOS' then 'RRH'
                                                   when 'CONTABILIDAD' then 'CON' end))
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
   where u.id = p_usuario and u.activo;
$$;
-- Solo la llaman otras funciones de la base: nadie pregunta por el área de otra cuenta.
revoke all on function public.area_del_usuario(uuid) from public, anon, authenticated;
comment on function public.area_del_usuario(uuid) is
  'El área de una cuenta activa: la de su ficha o, si no tiene, la que va con su puesto (20261207100000).';

-- `area_que_compra` pasa a llamarla. Solo si es la que dejó la 20261204420000: si
-- alguien la cambió a mano en producción, la migración se detiene.
do $$
declare
  v_def text := replace(pg_get_functiondef('public.area_que_compra()'::regprocedure), E'\r', '');
begin
  if position('public.area_del_usuario(public.usuario_actual())' in v_def) > 0 then
    return;  -- ya está
  end if;
  if position($a$when 'CONTABILIDAD' then 'CON' end))$a$ in v_def) = 0
     or position('where u.id = public.usuario_actual() and u.activo' in v_def) = 0 then
    raise exception 'La función area_que_compra no es la que conoce el repositorio: revísala antes de aplicar esta migración.';
  end if;
  execute $f$
create or replace function public.area_que_compra()
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $b$
  select public.area_del_usuario(public.usuario_actual());
$b$
$f$;
end $$;

-- 2. El aviso para toda el área -------------------------------------------------------------------
create or replace function public.notificar_al_area_de_la_compra(p_compra uuid, p_titulo text, p_cuerpo text, p_ruta text,
                                                                 p_tabla text, p_id uuid, p_excepto uuid default null)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v_area    uuid;
  v_creador uuid;
  v_filas   integer;
begin
  select c.area_id, c.creado_por into v_area, v_creador
    from public.ordenes_compra_materiales c where c.id = p_compra;
  if v_area is null then
    return 0;
  end if;

  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id, p_titulo, p_cuerpo, p_ruta, p_tabla, p_id
    from public.usuarios u
   where u.activo
     and u.id is distinct from p_excepto
     and public.area_del_usuario(u.id) = v_area
     and exists (select 1 from public.roles_permisos rp
                  where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.directa_area');
  get diagnostics v_filas = row_count;

  -- Si en el área ya no queda nadie que emita OC, se entera quien la emitió.
  if v_filas = 0 then
    v_filas := public.notificar_a_usuario(v_creador, p_titulo, p_cuerpo, p_ruta, p_tabla, p_id, p_excepto);
  end if;
  return v_filas;
end;
$$;
revoke all on function public.notificar_al_area_de_la_compra(uuid, text, text, text, text, uuid, uuid) from public, anon, authenticated;
comment on function public.notificar_al_area_de_la_compra(uuid, text, text, text, text, uuid, uuid) is
  'Avisa a todos los del área que emitió la OC y que emiten OC directas (compras.directa_area); si no queda nadie, a quien la emitió (20261207100000).';

-- 3. Los pagos avisan al área, y los mensajes dicen quién anexó -----------------------------------
do $$
declare
  v_cambio  record;
  v_def     text;
  v_antes   text;
  v_despues text;
begin
  for v_cambio in
    select * from (values
      -- El pago de la OC del área: a toda el área.
      ('public.registrar_pago_compra(uuid, uuid, date, numeric, boolean, text, text, text, uuid, numeric)'::regprocedure,
       $a$    perform public.notificar_a_usuario(v_oc.creado_por,
      case when v_cancela then 'OC pagada: ' else 'Pago a cuenta de una OC: ' end || v_nombre,$a$,
       $b$    perform public.notificar_al_area_de_la_compra(v_oc.id,
      case when v_cancela then 'OC pagada: ' else 'Pago a cuenta de una OC: ' end || v_nombre,$b$),
      ('public.registrar_pago_parte_con_boleta'::regproc::regprocedure,
       $a$    perform public.notificar_a_usuario(v_oc.creado_por,
      case when v_pagado + p_monto >= v_doc.monto_de_la_parte then 'Boleta de una parte pagada: ' else 'Pago a cuenta de la boleta de una parte: ' end$a$,
       $b$    perform public.notificar_al_area_de_la_compra(v_oc.id,
      case when v_pagado + p_monto >= v_doc.monto_de_la_parte then 'Boleta de una parte pagada: ' else 'Pago a cuenta de la boleta de una parte: ' end$b$),
      -- Pasar a Tesorería la OC con boleta: quién anexó la factura.
      ('public.pasar_compra_a_tesoreria(uuid)'::regprocedure,
       $a$    raise exception 'Logística anexó a la % la factura %, que Contabilidad registró para otras OC y que no alcanza para esta: si el anexo fue por error, que Logística lo anule.', v_nombre, v_fact$a$,
       $b$    raise exception '% anexó a la % la factura %, que Contabilidad registró para otras OC y que no alcanza para esta: si el anexo fue por error, que Logística lo anule.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact$b$),
      ('public.pasar_compra_a_tesoreria(uuid)'::regprocedure,
       $a$    raise exception 'Logística anexó a la % la factura % del proveedor: Contabilidad la registra y se paga por ella en Cuentas por pagar.', v_nombre, v_fact$a$,
       $b$    raise exception '% anexó a la % la factura % del proveedor: Contabilidad la registra y se paga por ella en Cuentas por pagar.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact$b$),
      -- Adquisiciones: la factura que ya tiene la OC con boleta.
      ('public.fn_adquisicion_factura_unica()'::regprocedure,
       $a$      select coalesce(d.numero_documento, d.nombre_archivo) as numero, public.nombre_de_oc(c.numero, c.referencia) as compra,
             coalesce(x.numero_documento, y.numero_documento) as suya into v_otra$a$,
       $b$      select coalesce(d.numero_documento, d.nombre_archivo) as numero, public.nombre_de_oc(c.numero, c.referencia) as compra,
             coalesce(x.numero_documento, y.numero_documento) as suya,
             coalesce((select ar.nombre from public.areas ar where ar.id = c.area_id), 'Logística') as anexa into v_otra$b$),
      ('public.fn_adquisicion_factura_unica()'::regprocedure,
       $a$        raise exception 'Logística anexó la factura % a la %, que ya tiene su factura % en Adquisiciones: si es la misma con el número o el proveedor corregido, corrige esa en vez de registrarla otra vez; si es otra parte de la compra, corrige esa para marcar la OC como parcial y registra esta eligiéndola en «Factura que anexó Logística».',
          v_otra.numero, v_otra.compra, v_otra.suya using errcode = 'unique_violation';$a$,
       $b$        raise exception '% anexó la factura % a la %, que ya tiene su factura % en Adquisiciones: si es la misma con el número o el proveedor corregido, corrige esa en vez de registrarla otra vez; si es otra parte de la compra, corrige esa para marcar la OC como parcial y registra esta eligiéndola en «Factura anexada a la OC».',
          v_otra.anexa, v_otra.numero, v_otra.compra, v_otra.suya using errcode = 'unique_violation';$b$),
      -- Adquisiciones: la factura de un anexo anulado. Anula Logística, pero pudo anexarla el área.
      ('public.fn_adquisicion_factura_unica()'::regprocedure,
       $a$      raise exception 'Logística anuló la factura % que había anexado a la %: elige otra o adjunta el PDF.', v_doc.numero, v_doc.compra$a$,
       $b$      raise exception 'Logística anuló la factura % que se había anexado a la %: elige otra o adjunta el PDF.', v_doc.numero, v_doc.compra$b$),
      -- Adquisiciones: corregir una factura registrada que es la de un anexo.
      ('public.fn_adquisicion_factura_unica()'::regprocedure,
       $a$    select coalesce(d.numero_documento, d.nombre_archivo) as numero, public.nombre_de_oc(c.numero, c.referencia) as compra into v_doc
      from public.anexos_de_la_factura(old) x$a$,
       $b$    select coalesce(d.numero_documento, d.nombre_archivo) as numero, public.nombre_de_oc(c.numero, c.referencia) as compra,
           coalesce((select ar.nombre from public.areas ar where ar.id = c.area_id), 'Logística') as anexa into v_doc
      from public.anexos_de_la_factura(old) x$b$),
      ('public.fn_adquisicion_factura_unica()'::regprocedure,
       $a$      raise exception 'Esta factura es la % que Logística anexó a la %: si el número está mal escrito también en el anexo, que Logística anexe primero a esa OC la factura con el número bueno; si no es de esa OC, que anule ese anexo antes de corregirla.',
        v_doc.numero, v_doc.compra using errcode = 'check_violation';$a$,
       $b$      raise exception 'Esta factura es la % que % anexó a la %: si el número está mal escrito también en el anexo, que % anexe primero a esa OC la factura con el número bueno; si no es de esa OC, que Logística anule ese anexo antes de corregirla.',
        v_doc.numero, v_doc.anexa, v_doc.compra, v_doc.anexa using errcode = 'check_violation';$b$),
      -- Adquisiciones: la boleta de una parte.
      ('public.fn_adquisicion_no_es_boleta_de_una_parte()'::regprocedure,
       $a$  select d.numero_documento, public.nombre_de_oc(c.numero, c.referencia) as compra into v_doc$a$,
       $b$  select d.numero_documento, public.nombre_de_oc(c.numero, c.referencia) as compra,
         coalesce((select ar.nombre from public.areas ar where ar.id = c.area_id), 'Logística') as anexa into v_doc$b$),
      ('public.fn_adquisicion_no_es_boleta_de_una_parte()'::regprocedure,
       $a$    raise exception 'El comprobante % es la boleta de una parte que Logística anexó a la %: Tesorería la paga ahí, en «Boletas de una parte». No se registra otra vez.',
      v_doc.numero_documento, v_doc.compra using errcode = 'check_violation';$a$,
       $b$    raise exception 'El comprobante % es la boleta de una parte que % anexó a la %: Tesorería la paga ahí, en «Boletas de una parte». No se registra otra vez.',
      v_doc.numero_documento, v_doc.anexa, v_doc.compra using errcode = 'check_violation';$b$)
    ) as t(fn, antes, despues)
  loop
    -- Sin los \r que el editor de Supabase deja en una función guardada desde Windows,
    -- ni los del archivo, si se sacó del repositorio en Windows.
    v_def := replace(pg_get_functiondef(v_cambio.fn), E'\r', '');
    v_antes := replace(v_cambio.antes, E'\r', '');
    v_despues := replace(v_cambio.despues, E'\r', '');
    if position(v_despues in v_def) > 0 then
      continue;  -- ya está
    end if;
    if position(v_antes in v_def) = 0 then
      raise exception 'La función % no es la que conoce el repositorio: revísala antes de aplicar esta migración.', v_cambio.fn;
    end if;
    execute replace(v_def, v_antes, v_despues);
  end loop;
end $$;
