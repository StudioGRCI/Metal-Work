-- =============================================================================
-- LO QUE FALTABA DE LA OC DIRECTA DE LAS ÁREAS
-- -----------------------------------------------------------------------------
-- La 20261204420000 dejó a las áreas administrativas emitir su OC. Su PR (#348)
-- listó lo que quedó pendiente, y StudioGRCI pidió el 2026-12-04 cerrarlo
-- («aún faltan cosas, todas»). Esta migración cierra la parte de la base:
--
--   1. Cada puesto ve solo lo suyo. Administración veía, con su `compras.ver`, las
--      OC de Recursos Humanos y de Contabilidad, con sus líneas, sus documentos y
--      sus pagos; y Almacén, Requerimientos, Costos y Materiales y Supervisión
--      general, igual. La OC de un área la ven ahora el área misma, Gerencia,
--      Contabilidad y Tesorería (`adquisiciones.ver`, `tesoreria.…`) y Logística
--      (`compras.crear` sin `compras.directa_area`), que la consulta. La de
--      Logística y la del RQA siguen como estaban.
--   2. El aviso del pago de la OC del área le llega al área (a quien la emitió),
--      no a Logística, y lleva a su fila en «Mis órdenes de compra».
--   3. Los mensajes que decían «Logística anexó…», «sin requerimiento» o
--      «escribe PLANTA» en la OC de un área dicen el área y OFICINA.
--   4. La moneda de una OC que Gerencia aprobó ya no cambia, para ninguna OC:
--      `fijar_condicion_pago_compra` la pasaba de soles a dólares sin volver a
--      Gerencia. Si hay un error, Gerencia la anula y se emite otra.
--   5. Las listas que corren como su dueño (Órdenes de compra, sus plazos y su
--      recorrido, la bandeja de aprobación y los documentos de Tesorería) siguen
--      la misma regla del punto 1: el banco mostró que Administración seguía
--      viendo ahí la OC de RR. HH.
--   6. Lo que encontró la auditoría: Almacén no ve ni anota la OC del área,
--      Logística no le fija pago ni moneda, y Gerencia y el aviso de la factura
--      anulada dicen el área.
--   7. El costeo de cada código lista solo las OC de área que la cuenta puede
--      ver (Administración y Requerimientos, en el código OFICINA).
--
-- Sin DROP ni DELETE. Las funciones se cambian frase por frase sobre la definición
-- vigente, y la migración se detiene si la frase no está. Volver a correrla deja
-- lo mismo.
-- =============================================================================

-- 1. Quién ve la OC de un área --------------------------------------------------------------------
-- Gerencia, Contabilidad y Tesorería la ven para aprobarla, registrar su factura y
-- pagarla; Logística, para consultarla. Administración tiene `compras.crear` por su
-- RQA, pero también `compras.directa_area`: ve las de su área, no las de las otras.
create or replace function public.ve_las_compras_de_las_areas()
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $$
  select public.es_admin()
      or public.tiene_permiso('adquisiciones.ver')
      or public.tiene_permiso('tesoreria.ver_documentos')
      or public.tiene_permiso('tesoreria.registrar_pagos')
      or (public.tiene_permiso('compras.crear') and not public.tiene_permiso('compras.directa_area'));
$$;
revoke all on function public.ve_las_compras_de_las_areas() from public, anon;
grant execute on function public.ve_las_compras_de_las_areas() to authenticated;
comment on function public.ve_las_compras_de_las_areas() is
  'Si la cuenta ve las OC de todas las áreas: Gerencia, Contabilidad, Tesorería y Logística (20261204430000). Va en las políticas de la OC y de lo que cuelga de ella.';

-- Lo que cuelga de una OC (sus líneas, documentos, pagos, devoluciones y
-- correcciones) se ve si la OC no es de un área, o si la cuenta ve las de todas,
-- o si es de la suya. Lee el área de la OC por encima del RLS: la política de la
-- OC no puede decidir sobre sí misma.
create or replace function public.puede_ver_compra_por_su_area(p_compra uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'public'
as $$
  select not exists (select 1 from public.ordenes_compra_materiales c where c.id = p_compra and c.area_id is not null)
      or public.ve_las_compras_de_las_areas()
      or public.es_compra_de_mi_area(p_compra);
$$;
revoke all on function public.puede_ver_compra_por_su_area(uuid) from public, anon;
grant execute on function public.puede_ver_compra_por_su_area(uuid) to authenticated;
comment on function public.puede_ver_compra_por_su_area(uuid) is
  'Si la cuenta puede ver lo que cuelga de esa OC según el área que la compró (20261204430000). La OC de Logística y la del RQA, siempre; la de un área, la ven el área, Gerencia, Contabilidad, Tesorería y Logística.';

-- Se suma la condición a la política vigente, sin reescribirla: lo de siempre sigue igual.
do $$
declare
  v_pol record;
  v_expr text;
begin
  for v_pol in
    select * from (values
      -- En la OC misma, con su columna: la parte de la sesión se calcula una vez.
      ('ordenes_compra_materiales', 'ver_ordenes_compra_materiales',
       '(area_id is null or (select public.ve_las_compras_de_las_areas())'
       || ' or (area_id = (select public.area_que_compra()) and (select public.tiene_permiso(''compras.directa_area''))))'),
      ('orden_compra_material_detalles', 'ver_orden_compra_material_detalles', 'public.puede_ver_compra_por_su_area(orden_compra_id)'),
      ('documentos_compra_material', 'ver_documentos_compra_material', 'public.puede_ver_compra_por_su_area(orden_compra_id)'),
      ('pagos_orden_compra', 'ver_pagos_orden_compra', 'public.puede_ver_compra_por_su_area(orden_compra_id)'),
      ('pagos_parte_con_boleta', 'ver_pagos_parte_con_boleta', 'public.puede_ver_compra_por_su_area(orden_compra_id)'),
      ('devoluciones_orden_compra', 'ver_devoluciones_orden_compra', 'public.puede_ver_compra_por_su_area(orden_compra_id)'),
      ('correcciones', 'ver_correcciones', '(documento <> ''ORDEN_COMPRA'' or public.puede_ver_compra_por_su_area(documento_id))')
    ) as t(tabla, politica, suma)
  loop
    select p.qual into v_expr
      from pg_policies p
     where p.schemaname = 'public' and p.tablename = v_pol.tabla and p.policyname = v_pol.politica;
    if v_expr is null then
      raise exception 'Falta la política % de %: revísala antes de aplicar esta migración.', v_pol.politica, v_pol.tabla;
    end if;
    if position('ve_las_compras_de_las_areas' in v_expr) > 0 or position('puede_ver_compra_por_su_area' in v_expr) > 0 then
      continue;  -- ya está
    end if;
    execute format('alter policy %I on public.%I using ((%s) and %s)', v_pol.politica, v_pol.tabla, v_expr, v_pol.suma);
  end loop;
end $$;

-- 2 y 3. Avisos y textos, frase por frase -----------------------------------------------------
do $$
declare
  v_cambio  record;
  v_def     text;
  v_antes   text;
  v_despues text;
begin
  for v_cambio in
    select * from (values
      -- El pago de la OC del área se le avisa a quien la emitió, en su pantalla.
      ('public.registrar_pago_compra(uuid, uuid, date, numeric, boolean, text, text, text, uuid, numeric)'::regprocedure,
       $a$  perform public.notificar_a_permiso('compras.crear',
    case when v_cancela then 'OC pagada: ' else 'Pago a cuenta de una OC: ' end || v_nombre,
    v_oc.proveedor || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
    '/compras/ordenes', 'pagos_orden_compra', p_id, v_yo);$a$,
       $b$  if v_oc.area_id is not null then
    perform public.notificar_a_usuario(v_oc.creado_por,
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
  end if;$b$),
      -- Quien anexó la factura a la OC del área es el área, no Logística.
      ('public.registrar_pago_compra(uuid, uuid, date, numeric, boolean, text, text, text, uuid, numeric)'::regprocedure,
       $a$    raise exception 'Logística anexó a la % la factura %, que Contabilidad registró para otras OC y que no alcanza para esta: si el anexo fue por error, que Logística lo anule y la OC se paga por su boleta.', v_nombre, v_fact$a$,
       $b$    raise exception '% anexó a la % la factura %, que Contabilidad registró para otras OC y que no alcanza para esta: si el anexo fue por error, que Logística lo anule y la OC se paga por su boleta.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact$b$),
      ('public.registrar_pago_compra(uuid, uuid, date, numeric, boolean, text, text, text, uuid, numeric)'::regprocedure,
       $a$    raise exception 'Logística anexó a la % la factura % del proveedor: Contabilidad la registra y se paga por ella en Cuentas por pagar.', v_nombre, v_fact$a$,
       $b$    raise exception '% anexó a la % la factura % del proveedor: Contabilidad la registra y se paga por ella en Cuentas por pagar.',
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'Logística'), v_nombre, v_fact$b$),
      ('public.registrar_pago_parte_con_boleta'::regproc::regprocedure,
       $a$  perform public.notificar_a_permiso('compras.crear',
    case when v_pagado + p_monto >= v_doc.monto_de_la_parte then 'Boleta de una parte pagada: ' else 'Pago a cuenta de la boleta de una parte: ' end
      || v_nombre,
    v_oc.proveedor || ' · ' || v_doc.numero_documento || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
    '/compras/ordenes', 'pagos_parte_con_boleta', p_id, v_yo);$a$,
       $b$  if v_oc.area_id is not null then
    perform public.notificar_a_usuario(v_oc.creado_por,
      case when v_pagado + p_monto >= v_doc.monto_de_la_parte then 'Boleta de una parte pagada: ' else 'Pago a cuenta de la boleta de una parte: ' end
        || v_nombre,
      v_oc.proveedor || ' · ' || v_doc.numero_documento || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
      '/compras/mi-area#oc-' || v_oc.id, 'ordenes_compra_materiales', v_oc.id, v_yo);
  else
    perform public.notificar_a_permiso('compras.crear',
      case when v_pagado + p_monto >= v_doc.monto_de_la_parte then 'Boleta de una parte pagada: ' else 'Pago a cuenta de la boleta de una parte: ' end
        || v_nombre,
      v_oc.proveedor || ' · ' || v_doc.numero_documento || ' · ' || v_mon || to_char(p_monto, 'FM999G999G990D00'),
      '/compras/ordenes#oc-' || v_oc.id, 'pagos_parte_con_boleta', p_id, v_yo);
  end if;$b$),
      ('public.avisar_pago_directo(uuid[])'::regprocedure,
       $a$      v_cuerpo := 'Logística anexó a la ' || v_oc.nombre$a$,
       $b$      v_cuerpo := coalesce((select a.nombre from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id
                             where c.id = v_oc.id), 'Logística') || ' anexó a la ' || v_oc.nombre$b$),
      -- El motivo y el código de la OC del área, con las palabras del área.
      ('public.emitir_compra_del_area(uuid, uuid, text, text, jsonb, date, text, integer, text, boolean, text)'::regprocedure,
       $a$  perform public.validar_datos_de_compra(p_con_factura, p_codigo_interno);$a$,
       $b$  if char_length(btrim(coalesce(p_motivo, ''))) not between 5 and 500 then
    raise exception 'Cuenta para qué se compra (de 5 a 500 caracteres): Gerencia lo lee al aprobar.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_codigo_interno, ''))) not between 2 and 60 then
    raise exception 'Escribe el código interno (de 2 a 60 caracteres): OFICINA si es para tu oficina, o el de la unidad.' using errcode = 'check_violation';
  end if;
  perform public.validar_datos_de_compra(p_con_factura, p_codigo_interno);$b$)
    ) as t(fn, antes, despues)
  loop
    -- Sin los \r que el editor de Supabase deja en una función guardada desde Windows.
    v_def := replace(pg_get_functiondef(v_cambio.fn), E'\r', '');
    -- Y sin los del archivo, si se sacó del repositorio en Windows.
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

-- 4. La moneda de la OC aprobada no cambia ---------------------------------------------------------
-- Gerencia aprobó un importe en una moneda: pasarla de soles a dólares es otra
-- compra. Vale para toda OC, también la de Logística y la del RQA. La OC del área
-- ya tenía congelados sus datos aprobados (`fn_compra_del_area`); esta guarda va
-- para todas y con su frase.
create or replace function public.fn_moneda_de_la_compra_aprobada()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $$
begin
  if old.aprobacion = 'APROBADA' and new.aprobacion = 'APROBADA' and new.moneda is distinct from old.moneda then
    raise exception 'Gerencia aprobó la % en %: la moneda ya no cambia. Si hay un error, que Gerencia la anule y se emita otra.',
      public.nombre_de_oc(old.numero, old.referencia), case when old.moneda = 'USD' then 'dólares' else 'soles' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_moneda_de_la_compra_aprobada() from public, anon, authenticated;

create or replace trigger trg_moneda_de_la_compra_aprobada
  before update of moneda on public.ordenes_compra_materiales
  for each row execute function public.fn_moneda_de_la_compra_aprobada();

-- 5. Las listas que leen por encima del RLS ------------------------------------------------------------
-- El listado de Órdenes de compra, sus plazos (y con ellos el recorrido), la
-- bandeja de aprobación y los documentos de Tesorería corren como su dueño: la
-- política de la tabla no las alcanza. Cada una suma la misma condición del área.
do $$
declare
  v_cambio  record;
  v_def     text;
  v_antes   text;
  v_despues text;
begin
  for v_cambio in
    select * from (values
      -- Un solo cambio por función: cada vuelta compila la función entera.
      ('public.ordenes_compra_listado'::regproc::regprocedure,
       $a$   where public.es_admin()
      or ((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
           or public.tiene_permiso('tesoreria.ver_documentos'))
          and (public.tiene_permiso('tesoreria.ver_documentos')
               or c.requerimiento_id is null
               or exists (select 1 from public.requerimientos_materiales r
                           where r.id = c.requerimiento_id
                             and (public.tiene_permiso('requerimientos.ver') or public.tiene_permiso('adquisiciones.ver'))
                             and public.puede_ver_area_material(r.area_destino))))
   order by c.creado_en desc$a$,
       $b$   where (c.area_id is null or public.ve_las_compras_de_las_areas() or public.es_compra_de_mi_area(c.id))
     and (public.es_admin()
      or ((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
           or public.tiene_permiso('tesoreria.ver_documentos'))
          and (public.tiene_permiso('tesoreria.ver_documentos')
               or c.requerimiento_id is null
               or exists (select 1 from public.requerimientos_materiales r
                           where r.id = c.requerimiento_id
                             and (public.tiene_permiso('requerimientos.ver') or public.tiene_permiso('adquisiciones.ver'))
                             and public.puede_ver_area_material(r.area_destino)))))
   order by c.creado_en desc$b$),
      ('public.plazos_de_compras(uuid[])'::regprocedure,
       $a$              and public.puede_ver_compra(c.requerimiento_id))) p;$a$,
       $b$              and public.puede_ver_compra(c.requerimiento_id)
              and public.puede_ver_compra_por_su_area(c.id))) p;$b$),
      ('public.compras_para_aprobar'::regproc::regprocedure,
       $a$          or public.puede_ver_compra(c.requerimiento_id))
   order by (c.aprobacion$a$,
       $b$          or (public.puede_ver_compra(c.requerimiento_id) and public.puede_ver_compra_por_su_area(c.id)))
   order by (c.aprobacion$b$),
      ('public.documentos_por_aprobar'::regproc::regprocedure,
       $a$            or public.puede_ver_compra(c.requerimiento_id))
    union all$a$,
       $b$            or (public.puede_ver_compra(c.requerimiento_id) and public.puede_ver_compra_por_su_area(c.id)))
    union all$b$),
      ('public.documentos_compra_tesoreria'::regproc::regprocedure,
       $a$   where public.es_admin() or public.tiene_permiso('compras.ver') or public.tiene_permiso('tesoreria.ver_documentos')$a$,
       $b$   where (public.es_admin() or public.tiene_permiso('compras.ver') or public.tiene_permiso('tesoreria.ver_documentos'))
     and public.puede_ver_compra_por_su_area(oc.id)$b$)
    ) as t(fn, antes, despues)
  loop
    -- Sin los \r que el editor de Supabase deja en una función guardada desde Windows.
    v_def := replace(pg_get_functiondef(v_cambio.fn), E'\r', '');
    -- Y sin los del archivo, si se sacó del repositorio en Windows.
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

-- 6. Lo que encontró la auditoría --------------------------------------------------------------------
-- · Almacén veía la OC del área «En camino» en su Control de compras y le anotaba
--   la factura y la guía: la recibe el área en su oficina, no pasa por Almacén.
-- · Logística le cambiaba la condición de pago y la moneda a la OC del área por
--   aprobar: la consulta, no la corrige. La fija el área que la emitió.
-- · Gerencia leía «Directa, sin requerimiento» al aprobar la OC de un área: dice
--   de qué área es.
-- · Al anular la factura anexada a la OC de un área, el aviso decía que la había
--   anexado Logística.
do $$
declare
  v_cambio  record;
  v_def     text;
  v_antes   text;
  v_despues text;
begin
  for v_cambio in
    select * from (values
      ('public.control_de_compras_almacen(date, date)'::regprocedure,
       $a$   where c.anulada_en is null
     and c.aprobacion not in ('RECHAZADA', 'ANULADA')$a$,
       $b$   where c.anulada_en is null
     and c.area_id is null  -- la OC de un área la recibe el área (20261204430000)
     and c.aprobacion not in ('RECHAZADA', 'ANULADA')$b$),
      ('public.anotar_documentos_recibidos(uuid, uuid, text, text, text, timestamp with time zone)'::regprocedure,
       $a$      raise exception 'Esa orden de compra no existe, o está anulada o rechazada.' using errcode = 'check_violation';
    end if;$a$,
       $b$      raise exception 'Esa orden de compra no existe, o está anulada o rechazada.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.ordenes_compra_materiales c where c.id = p_orden_compra and c.area_id is not null) then
      raise exception 'La % es de %: la recibe el área en su oficina, no pasa por Almacén.', v_nombre,
        (select a.nombre from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id where c.id = p_orden_compra)
        using errcode = 'check_violation';
    end if;$b$),
      ('public.fijar_condicion_pago_compra(uuid, text, integer, text)'::regprocedure,
       $a$  perform public.exigir_permiso('compras.crear');$a$,
       $b$  perform public.exigir_permiso('compras.crear');
  if exists (select 1 from public.ordenes_compra_materiales c where c.id = p_compra and c.area_id is not null)
     and not public.es_compra_de_mi_area(p_compra) then
    raise exception 'La % es de %: su condición de pago y su moneda las fijó el área al emitirla. Si hay un error, que Gerencia la rechace o la anule.',
      (select public.nombre_de_oc(c.numero, c.referencia) from public.ordenes_compra_materiales c where c.id = p_compra),
      (select a.nombre from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id where c.id = p_compra)
      using errcode = 'insufficient_privilege';
  end if;$b$),
      ('public.evaluar_aprobacion_compra(uuid)'::regprocedure,
       $a$then ' · Directa, sin requerimiento' else '' end$a$,
       $b$then coalesce(' · Directa de ' || (select a.nombre from public.areas a where a.id = v_compra.area_id), ' · Directa, sin requerimiento') else '' end$b$),
      ('public.anular_documento_compra(uuid, text)'::regprocedure,
       $a$      'Logística anuló una factura que anexó: ' || v_nombre,$a$,
       $b$      coalesce('Se anuló una factura que anexó ' || (select a.nombre from public.areas a where a.id = v_oc.area_id) || ': ',
               'Logística anuló una factura que anexó: ') || v_nombre,$b$),
      ('public.anular_documento_compra(uuid, text)'::regprocedure,
       $a$      'Logística anuló la factura ' || v_numero || ' que había anexado a la ' || v_nombre$a$,
       $b$      coalesce('Se anuló la factura ' || v_numero || ' que ' || (select a.nombre from public.areas a where a.id = v_oc.area_id)
                 || ' había anexado a la ' || v_nombre,
               'Logística anuló la factura ' || v_numero || ' que había anexado a la ' || v_nombre)$b$)
    ) as t(fn, antes, despues)
  loop
    v_def := replace(pg_get_functiondef(v_cambio.fn), E'\r', '');
    -- Y sin los del archivo, si se sacó del repositorio en Windows.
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

-- 7. El costeo de cada código ------------------------------------------------------------------------
-- Códigos internos (Administración, `codigos_internos.ver`) y Gasto por código
-- (Requerimientos, `codigos_internos.gasto`) listaban, en el código OFICINA, cada
-- OC de las otras áreas con su número, proveedor y monto. La lista muestra ahora
-- solo las que la cuenta puede ver; el costo del código no cambia: lo calcula
-- `codigo_interno_lineas`, que no pasa por aquí. Sin sesión (un cálculo interno)
-- sigue dando todas.
do $$
declare
  v_cambio  record;
  v_def     text;
  v_antes   text;
  v_despues text;
begin
  for v_cambio in
    select * from (values
      ('public.codigo_interno_compras(text)'::regprocedure,
       $a$   where k.fuente = 'COMPRAS'$a$,
       $b$   where k.fuente = 'COMPRAS'
     and (public.usuario_actual() is null or public.puede_ver_compra_por_su_area(c.id))$b$),
      ('public.compras_del_area_del_codigo(text)'::regprocedure,
       $a$   where public.normalizar_codigo_interno(c.codigo_interno) = public.normalizar_codigo_interno(p_codigo);$a$,
       $b$   where public.normalizar_codigo_interno(c.codigo_interno) = public.normalizar_codigo_interno(p_codigo)
     and public.puede_ver_compra_por_su_area(c.id);$b$)
    ) as t(fn, antes, despues)
  loop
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
