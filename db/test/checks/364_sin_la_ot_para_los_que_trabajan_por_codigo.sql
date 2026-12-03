\set ON_ERROR_STOP on
-- Desde la migración 20261016120000 la base tampoco les da la OT a los puestos
-- que trabajan por código interno (decisión 15 de Gerencia: la OT es un
-- documento de Diseño). Con los roles reales y `set local role authenticated`:
--   · Supervisión general, Almacén y Requerimientos no leen la OT, ni su
--     resumen, ni sus etapas, y no tienen ningún permiso `ordenes.*`;
--   · la Supervisión de área volvió a CONSULTARLA el 2026-12-02 (migración
--     20261202100000, pedido del puesto de Producción): solo `ordenes.listar`
--     y `ordenes.ver`; no abre una OT desde el taller, no cambia su estado y no
--     lee sus importes;
--   · Diseño sigue leyendo la OT, y Gerencia también.
-- Termina en rollback.
begin;

select test.crear_usuario('QA','Admin','qa-364-admin@demo.pe','ADMIN',
  (select id from public.sedes order by nombre limit 1)) as admin_id \gset
select test.crear_usuario('QA','Supervisión','qa-364-sup@demo.pe','SUPERVISOR',
  (select id from public.sedes order by nombre limit 1)) as sup_id \gset
select test.crear_usuario('QA','General','qa-364-general@demo.pe','SUPERVISOR_GENERAL',
  (select id from public.sedes order by nombre limit 1)) as general_id \gset
select test.crear_usuario('QA','Almacén','qa-364-almacen@demo.pe','ALMACENERO',
  (select id from public.sedes order by nombre limit 1)) as almacen_id \gset
select test.crear_usuario('QA','Requerimientos','qa-364-req@demo.pe','REQUERIMIENTOS',
  (select id from public.sedes order by nombre limit 1)) as req_id \gset
select test.crear_usuario('QA','Diseño','qa-364-diseno@demo.pe','DISENO',
  (select id from public.sedes order by nombre limit 1)) as diseno_id \gset
select test.crear_usuario('QA','Gerencia','qa-364-gerencia@demo.pe','GERENTE',
  (select id from public.sedes order by nombre limit 1)) as gerente_id \gset
select gen_random_uuid() as orden_id \gset

-- La OT de la prueba, como dueño.
select test.como_usuario(:'admin_id');
insert into public.clientes(tipo_documento,numero_documento,razon_social)
values ('RUC','20990000364','QA sin la OT por código');
insert into public.ordenes_trabajo(id,numero,cliente_id,sede_id,tipo_trabajo,
  prioridad,descripcion,estado)
select :'orden_id','9364-2099',c.id,s.id,'FABRICACION','NORMAL',
  'Orden QA de los puestos sin OT','APROBADA'
from public.clientes c cross join public.sedes s
where c.numero_documento='20990000364' order by s.nombre limit 1;

select set_config('prueba.orden', :'orden_id', true);
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.sup', :'sup_id', true);
select set_config('prueba.general', :'general_id', true);
select set_config('prueba.almacen', :'almacen_id', true);
select set_config('prueba.req', :'req_id', true);
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.gerente', :'gerente_id', true);

-- ===================================== 1. LOS TRES PUESTOS NO TIENEN LA OT
do $$
declare
  v_puesto text;
  v_id uuid;
begin
  perform test.afirmar(not exists (
    select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
     where r.codigo in ('SUPERVISOR_GENERAL', 'ALMACENERO', 'REQUERIMIENTOS')
       and rp.permiso_codigo like 'ordenes.%'),
    'ninguno de los tres puestos tiene un permiso de la OT');
  perform test.afirmar((select array_agg(rp.permiso_codigo order by rp.permiso_codigo)
                          from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                         where r.codigo = 'SUPERVISOR' and rp.permiso_codigo like 'ordenes.%')
                       = array['ordenes.listar', 'ordenes.ver'],
    'la Supervisión de área solo consulta la OT: ordenes.listar y ordenes.ver, nada más');

  foreach v_puesto in array array['general', 'almacen', 'req'] loop
    v_id := current_setting('prueba.' || v_puesto)::uuid;
    perform test.como_usuario(v_id);
    set local role authenticated;
    perform test.afirmar(not public.puede_ver_orden(current_setting('prueba.orden')::uuid),
      format('%s no puede ver la OT', v_puesto));
    perform test.afirmar((select count(*) from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid) = 0,
      format('%s no lee la OT', v_puesto));
    perform test.afirmar((select count(*) from public.ot_resumen where id = current_setting('prueba.orden')::uuid) = 0,
      format('%s no lee su resumen', v_puesto));
    perform test.afirmar((select count(*) from public.ot_etapas where orden_id = current_setting('prueba.orden')::uuid) = 0,
      format('%s no lee sus etapas', v_puesto));
    reset role;
  end loop;
end $$;

-- ============================== 2. EL SUPERVISOR CONSULTA LA OT, PERO NO TRABAJA EN ELLA
do $$
begin
  perform test.como_usuario(current_setting('prueba.sup')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid) = 1,
    'el supervisor lee la OT');
  -- Los importes de la OT piden además `costos.ver` o `cotizaciones.ver_pdf_comercial`
  -- (políticas de ot_presupuestos, ot_cierres_costo y ot_ventas_anteriores): sin
  -- esos permisos no los lee aunque vea la OT. Se mira el permiso y no las filas,
  -- que en una OT de prueba sin importes saldrían en cero aunque la política dejara pasar.
  perform test.afirmar(not public.tiene_permiso('costos.ver') and not public.tiene_permiso('cotizaciones.ver_pdf_comercial')
    and not public.tiene_permiso('ordenes.crear') and not public.tiene_permiso('ordenes.editar')
    and not public.tiene_permiso('ordenes.cambiar_estado') and not public.tiene_permiso('ordenes.abrir_taller'),
    'el supervisor no tiene permiso de costos, de importes ni para trabajar la OT');
  perform test.debe_fallar(
    $q$select public.abrir_orden_del_taller('QA-364', 'CAMION', 'Marca', 'Modelo', 'Tolva de prueba', 'FABRICACION', 'NORMAL')$q$,
    'el supervisor no abre una OT desde el taller');
  reset role;
end $$;

-- ===== 2b. LO QUE LA CONSULTA NO LE DEVUELVE: CONFIRMAR LA SALIDA NI SUBIR EL PDF
-- (migración 20261202110000). Pedir `ordenes.ver` reabría, por la API, dos
-- escrituras de la OT que piden además `produccion.actividades`, que el
-- supervisor sí tiene por su trabajo. Mirar los permisos no basta (ahí salía
-- verde): cada escritura se intenta con el rol real y se espera su rechazo.
do $$
begin
  perform test.como_usuario(current_setting('prueba.sup')::uuid);
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('produccion.actividades'),
    'el supervisor sigue teniendo produccion.actividades: el cierre es por su puesto, no por el permiso');
  perform test.afirmar(public.es_supervision_de_area(), 'es_supervision_de_area dice que sí para la Supervisión');
  perform test.debe_fallar(
    format($q$select public.confirmar_salida_porteria(%L::uuid)$q$, gen_random_uuid()),
    'el supervisor no confirma la salida de una unidad',
    'quien coordina la entrega');
  perform test.debe_fallar(
    format($q$insert into public.ot_adjuntos(orden_id, tipo, nombre_archivo, ruta_storage)
              values (%L::uuid, 'ORDEN', 'orden.pdf', 'ot/' || %L || '/orden.pdf')$q$,
           current_setting('prueba.orden'), current_setting('prueba.orden')),
    'el supervisor no sube el PDF de la OT',
    'row-level security');
  reset role;

  -- La jefatura de taller ya no se puede crear (la reemplazó la Supervisión), así que
  -- el control es el administrador: sigue pasando el permiso de confirmar la salida:
  -- el error que da con una entrega que no existe ya no es el de «no puede».
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform test.afirmar(not public.es_supervision_de_area(), 'el administrador no es de la Supervisión de área');
  begin
    perform public.confirmar_salida_porteria(gen_random_uuid());
    raise exception 'FALLA: se esperaba que la entrega no existiera' using errcode = 'assert_failure';
  exception when assert_failure then raise;
  when others then
    perform test.afirmar(position('quien coordina la entrega' in sqlerrm) = 0,
      'el administrador sí pasa el permiso de confirmar la salida (falla después, por la entrega: ' || sqlerrm || ')');
  end;
  reset role;

  -- Y el administrador sigue pudiendo subir el PDF por la misma política.
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  insert into public.ot_adjuntos(orden_id, tipo, nombre_archivo, ruta_storage)
  values (current_setting('prueba.orden')::uuid, 'ORDEN', 'orden.pdf',
          'ot/' || current_setting('prueba.orden') || '/orden.pdf');
  reset role;
end $$;

-- ===== 2c. LAS DEMÁS ESCRITURAS DE LA OT, CERRADAS TAMBIÉN EN LA BASE (20261203100000)
-- Gerencia decidió el 2026-12-03 que la OT, para la Supervisión, solo se consulta.
-- Cada escritura se prueba dos veces: con la política restrictiva puesta no pasa
-- y, quitándola en una subtransacción que se deshace, sí pasa. Sin esa segunda
-- mitad, un permiso que faltara por otra razón daría un verde falso.
-- El supervisor es de Producción para que las políticas que piden su área lo dejen pasar.
update public.usuarios set area_id = (select id from public.areas where codigo = 'PRD')
 where id = current_setting('prueba.sup')::uuid;
insert into public.ot_verificaciones(orden_id, numero, descripcion)
  values (current_setting('prueba.orden')::uuid, 1, 'QA PASO DE LA FICHA');
insert into public.ot_etapas(orden_id, orden_secuencia, nombre, area_id)
  values (current_setting('prueba.orden')::uuid, 1, 'QA etapa de la OT', (select id from public.areas where codigo = 'PRD'));
insert into public.ot_avances(orden_id, descripcion, registrado_por)
  values (current_setting('prueba.orden')::uuid, 'QA avance de la OT', current_setting('prueba.admin')::uuid);
select set_config('prueba.avance', (select id::text from public.ot_avances
                                     where orden_id = current_setting('prueba.orden')::uuid limit 1), true);

create function pg_temp.escritura_cerrada(p_politica text, p_tabla text, p_sql text, p_esperado text, p_mensaje text)
returns void language plpgsql as $$
declare
  n int;
begin
  -- 1. Con la política: el supervisor no escribe.
  perform test.como_usuario(current_setting('prueba.sup')::uuid);
  set local role authenticated;
  if p_esperado = 'error' then
    perform test.debe_fallar(p_sql, p_mensaje, 'row-level security');
  else
    execute p_sql;
    get diagnostics n = row_count;
    perform test.afirmar(n = 0, p_mensaje || ': no toca ninguna fila');
  end if;
  reset role;
  -- 2. Sin la política (subtransacción que se deshace): el permiso de siempre sí lo dejaba pasar.
  begin
    execute format('drop policy %I on public.%I', p_politica, p_tabla);
    set local role authenticated;
    execute p_sql;
    get diagnostics n = row_count;
    reset role;
    if n < 1 then
      raise exception 'FALLA: % · sin la política tampoco escribía: la prueba no probaba nada', p_mensaje
        using errcode = 'assert_failure';
    end if;
    raise exception 'control';
  exception
    when assert_failure then raise;
    when others then
      reset role;
      if sqlerrm <> 'control' then
        raise exception 'FALLA: % · sin la política tampoco pasaba (%): la prueba no probaba nada', p_mensaje, sqlerrm
          using errcode = 'assert_failure';
      end if;
  end;
  raise notice '  ok · % (y sin la política sí pasaba)', p_mensaje;
end $$;

-- Con la sesión del supervisor, para que el reporte nazca pendiente y no aprobado.
select test.como_usuario(current_setting('prueba.sup')::uuid);
insert into public.ot_avances(orden_id, descripcion, registrado_por)
  values (current_setting('prueba.orden')::uuid, 'QA avance del supervisor', current_setting('prueba.sup')::uuid);
select set_config('prueba.avance_sup', (select id::text from public.ot_avances
                                         where descripcion = 'QA avance del supervisor'), true);
select set_config('prueba.gasto', gen_random_uuid()::text, true);

do $$
declare
  v_orden text := current_setting('prueba.orden');
begin
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_update', 'ot_verificaciones',
    format($q$update public.ot_verificaciones set avance_1 = true where orden_id = %L$q$, v_orden),
    'filas', 'el supervisor no edita los pasos de la ficha de la OT por la tabla');
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_update', 'ot_etapas',
    format($q$update public.ot_etapas set observaciones = 'QA' where orden_id = %L$q$, v_orden),
    'filas', 'el supervisor no cambia las etapas de la OT');
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_insert', 'ot_avances',
    format($q$insert into public.ot_avances(orden_id, descripcion) values (%L, 'QA otro avance')$q$, v_orden),
    'error', 'el supervisor no anota avances en la OT');
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_update', 'ot_avances',
    format($q$update public.ot_avances set descripcion = 'QA corregido' where id = %L$q$, current_setting('prueba.avance_sup')),
    'filas', 'el supervisor no corrige avances de la OT');
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_insert', 'ot_avance_fotos',
    format($q$insert into public.ot_avance_fotos(avance_id, bucket, ruta_storage, nombre_archivo)
              values (%L, 'fotos-avance', 'ot/qa/foto.jpg', 'foto.jpg')$q$, current_setting('prueba.avance_sup')),
    'error', 'el supervisor no sube fotos de avance a la OT');
  perform pg_temp.escritura_cerrada('supervision_solo_consulta_insert', 'ot_gastos_areas',
    format($q$insert into public.ot_gastos_areas(id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda,
                                                 comprobante_ruta, comprobante_nombre, registrado_por)
              values (%L, %L, (select id from public.areas where codigo = 'PRD'), 'OTRO', 'QA gasto del área por OT',
                      current_date, 10, 'PEN', 'ot/' || %L || '/gastos/' || %L || '.pdf', 'gasto.pdf', %L)$q$,
           current_setting('prueba.gasto'), v_orden, v_orden, current_setting('prueba.gasto'), current_setting('prueba.sup')),
    'error', 'el supervisor no registra gastos del área por la OT');
end $$;

-- Las funciones: el supervisor las intenta con su rol real y la guarda lo detiene.
do $$
begin
  perform test.como_usuario(current_setting('prueba.sup')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format($q$select public.recibir_version_plano(%L::uuid)$q$, gen_random_uuid()),
    'el supervisor no recibe una versión de plano desde la OT', 'Planos y etapas');
  perform test.debe_fallar(format($q$select public.revisar_version_plano(%L::uuid, true, null)$q$, gen_random_uuid()),
    'el supervisor no revisa una versión de plano desde la OT', 'Planos y etapas');
  perform test.debe_fallar(
    format($q$select public.proponer_material_de_area(%L::uuid, %L::uuid, %L::uuid, 1, null)$q$,
           current_setting('prueba.orden'), gen_random_uuid(), gen_random_uuid()),
    'el supervisor no propone materiales desde la OT', 'requerimiento');
  perform test.debe_fallar(
    format($q$select public.ot_registrar_evento(%L::uuid, 'COMENTARIO', 'QA comentario')$q$, current_setting('prueba.orden')),
    'el supervisor no comenta en la bitácora de la OT', 'no anota comentarios');
  reset role;
  -- Quien sí comenta (el administrador) sigue pudiendo.
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform public.ot_registrar_evento(current_setting('prueba.orden')::uuid, 'COMENTARIO', 'QA comentario del administrador');
  reset role;
end $$;

-- ===================================== 3. DISEÑO Y GERENCIA SIGUEN LEYENDO LA OT
do $$
declare
  v_puesto text;
begin
  foreach v_puesto in array array['diseno', 'gerente'] loop
    perform test.como_usuario(current_setting('prueba.' || v_puesto)::uuid);
    set local role authenticated;
    perform test.afirmar((select count(*) from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid) = 1,
      format('%s sigue leyendo la OT', v_puesto));
    reset role;
  end loop;
end $$;

rollback;
