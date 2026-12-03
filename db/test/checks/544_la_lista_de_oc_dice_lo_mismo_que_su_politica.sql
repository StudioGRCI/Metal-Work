-- La lista de órdenes de compra deja ver a cada puesto lo mismo que la política
-- de la tabla (migración 20261203600000). ordenes_compra_listado corre como su
-- dueño y dejaba ver todas las OC a quien tiene compras.crear: Administración
-- veía las OC de requerimiento que la política le esconde. Lo mismo la bandeja
-- de aprobación (compras_para_aprobar, documentos_por_aprobar) y los plazos y
-- el recorrido de las OC, lo devuelto al proveedor y los recojos (migraciones
-- 20261203610000 y 20261203620000); quien aprueba y el conductor siguen viendo
-- lo suyo.
--
-- Cada paso con la cuenta del puesto (nunca como ADMIN) y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000544', 'PRUEBAS LISTA DE OC S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA544', 'Taller prueba lista de OC') on conflict (codigo) do nothing;

-- Los puestos que entran a la lista (compras.ver o compras.crear), y uno que no.
do $$
declare v text;
begin
  foreach v in array array['ADMINISTRACION:administracion', 'COMPRADOR:compras', 'TESORERIA:teso', 'GERENTE:gerente',
                           'ALMACENERO:almacen', 'CONTABILIDAD:conta', 'REQUERIMIENTOS:requerimientos',
                           'SUPERVISOR:supervisor'] loop
    perform set_config('prueba.' || split_part(v, ':', 2),
      test.crear_usuario(initcap(split_part(v, ':', 2)), 'Check 544', split_part(v, ':', 2) || '544@demo.pe',
                         split_part(v, ':', 1), (select id from public.sedes where codigo = 'QA544'))::text, true);
  end loop;
end $$;

-- ------------------------------------------------------------------ armazón
-- Como dueño de las tablas, tres OC que esperan la aprobación de Gerencia:
--   d1  directa
--   r1  del circuito de requerimientos de material, para Producción (PRD)
--   r2  del mismo circuito, para Maestranza (MTZ)
-- Las del circuito de requerimientos de material ya no nacen desde la pantalla
-- (las compras de hoy salen como directas, también las de un RQ): se siembran
-- sin disparadores, como quedaron en la base. Aquí se prueba quién las ve, no
-- cómo nacen.
set local session_replication_role = replica;
do $$
declare
  v_mat  uuid;
  v_prov uuid;
  v_ot   uuid;
  v_det  uuid;
  v_ing  uuid;
  r      record;
begin
  insert into public.proveedores (numero_documento, razon_social) values ('20100055008', 'PROVEEDOR UNO 355')
  on conflict (tipo_documento, numero_documento) do update set activo = true
  returning id into v_prov;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK544', 'Material del check 544',
          (select id from public.categorias_material order by 1 limit 1),
          (select id from public.unidades_medida order by 1 limit 1))
  returning id into v_mat;

  insert into public.ordenes_trabajo (cliente_id, abierta_en_taller, sede_id, descripcion)
  values (null, true, (select id from public.sedes where codigo = 'QA544'), 'Prueba del check 544')
  returning id into v_ot;

  for r in select * from (values ('d1', null::text), ('r1', 'PRD'), ('r2', 'MTZ')) as t(clave, area) loop
    perform set_config('prueba.' || r.clave, gen_random_uuid()::text, true);
    perform set_config('prueba.req_' || r.clave, '', true);
    if r.area is not null then
      perform set_config('prueba.req_' || r.clave, gen_random_uuid()::text, true);
      insert into public.requerimientos_materiales (id, orden_id, area_destino, solicitado_por)
      values (current_setting('prueba.req_' || r.clave)::uuid, v_ot, r.area, current_setting('prueba.compras')::uuid);
    end if;
    insert into public.ordenes_compra_materiales (id, proveedor_id, proveedor, referencia, condicion_pago, dias_credito, moneda,
                                                  origen, requerimiento_id, motivo, con_factura, creado_por, aprobacion,
                                                  recojo, recojo_pedido_en)
    values (current_setting('prueba.' || r.clave)::uuid, v_prov, 'PROVEEDOR UNO 355', 'QA544-' || r.clave, 'CONTADO', 0, 'PEN',
            case when r.area is null then 'DIRECTA' else 'REQUERIMIENTO' end,
            nullif(current_setting('prueba.req_' || r.clave), '')::uuid,
            'Reposición de prueba 544', true, current_setting('prueba.compras')::uuid, 'POR_APROBAR',
            'POR_RECOGER', now());
    -- La lista filtra por el requerimiento de la cabecera; la línea solo da el monto.
    insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, precio_unitario, material_id)
    values (current_setting('prueba.' || r.clave)::uuid, 1, 10.00, v_mat) returning id into v_det;
    -- Llegó y se devolvió al proveedor para que la reponga: sale en «Devuelto al proveedor».
    insert into public.movimientos_materiales (id, tipo, origen, orden_compra_detalle_id, material_id, cantidad, documento_referencia, registrado_por)
    values (gen_random_uuid(), 'INGRESO', 'COMPRA', v_det, v_mat, 1, 'GR-544-' || r.clave,
            current_setting('prueba.almacen')::uuid) returning id into v_ing;
    insert into public.movimientos_materiales (id, tipo, origen, orden_compra_detalle_id, material_id, cantidad, documento_referencia, registrado_por,
                                               devuelve_ingreso, se_repone, motivo_devolucion)
    values (gen_random_uuid(), 'DEVOLUCION_PROVEEDOR', 'DEVOLUCION_PROVEEDOR', v_det, v_mat, 1, 'GR-544-' || r.clave,
            current_setting('prueba.almacen')::uuid, v_ing, true, 'Llegó doblado, el proveedor lo repone');
  end loop;
end $$;
set local session_replication_role = origin;

-- Las referencias de las OC de este check entre los ids que se le pasan, sin leer la tabla.
create or replace function pg_temp.nombres(p_ids uuid[]) returns text language sql as $$
  select string_agg(t.k, ',' order by t.k)
    from (values ('QA544-d1', current_setting('prueba.d1')::uuid), ('QA544-r1', current_setting('prueba.r1')::uuid),
                 ('QA544-r2', current_setting('prueba.r2')::uuid)) as t(k, id)
   where t.id = any (p_ids);
$$;

-- ------------------------------------- La lista dice lo mismo que la política
-- Para cada puesto que entra a la lista: las OC de este check que le da la lista
-- son exactamente las que le deja leer la tabla.
do $$
declare
  v_puesto text;
  v_lista  text;
  v_tabla  text;
  v_bandeja    text;
  v_documentos text;
  v_plazos     text;
  v_recorrido  text;
  v_devueltas  text;
  v_recojos    text;
  v_ids    uuid[] := array[current_setting('prueba.d1')::uuid, current_setting('prueba.r1')::uuid,
                           current_setting('prueba.r2')::uuid];
begin
  foreach v_puesto in array array['administracion', 'compras', 'teso', 'gerente', 'almacen', 'conta', 'requerimientos'] loop
    perform test.como_usuario(current_setting('prueba.' || v_puesto)::uuid);
    set local role authenticated;
    select string_agg(referencia, ',' order by referencia) into v_lista
      from public.ordenes_compra_listado() where id = any (v_ids);
    select string_agg(referencia, ',' order by referencia) into v_tabla
      from public.ordenes_compra_materiales where id = any (v_ids);
    select string_agg(referencia, ',' order by referencia) into v_bandeja
      from public.compras_para_aprobar() where id = any (v_ids);
    select string_agg(referencia, ',' order by referencia) into v_documentos
      from public.documentos_por_aprobar() where tipo = 'OC' and id = any (v_ids);
    -- Lo que dan por id se nombra con pg_temp.nombres, no uniendo con la tabla:
    -- su RLS escondería justo lo que se quiere ver.
    select pg_temp.nombres(array(select p.documento from public.plazos_de_compras(v_ids) p)) into v_plazos;
    select pg_temp.nombres(array(select x.documento from public.recorrido_de_ordenes_compra(v_ids) x)) into v_recorrido;
    -- «Devuelto al proveedor» lo piden Almacén (almacen.ver) y quien compra (compras.crear).
    v_devueltas := null;
    if public.tiene_permiso('almacen.ver') or public.tiene_permiso('compras.crear') then
      select pg_temp.nombres(array(select x.orden_compra_id from public.devoluciones_por_reponer() x)) into v_devueltas;
    end if;
    reset role;
    perform test.afirmar(v_lista is not distinct from v_tabla,
      format('%s: la lista da %s y la tabla deja leer %s', v_puesto, coalesce(v_lista, 'nada'), coalesce(v_tabla, 'nada')));
    perform test.afirmar(v_bandeja is not distinct from v_tabla and v_documentos is not distinct from v_tabla,
      format('%s: la bandeja de aprobación da %s / %s y la tabla deja leer %s', v_puesto,
             coalesce(v_bandeja, 'nada'), coalesce(v_documentos, 'nada'), coalesce(v_tabla, 'nada')));
    perform test.afirmar(v_plazos is not distinct from v_tabla and v_recorrido is not distinct from v_tabla,
      format('%s: los plazos dan %s, el recorrido %s y la tabla deja leer %s', v_puesto,
             coalesce(v_plazos, 'nada'), coalesce(v_recorrido, 'nada'), coalesce(v_tabla, 'nada')));
    if v_puesto in ('administracion', 'compras', 'gerente', 'almacen', 'conta') then
      perform test.afirmar(v_devueltas is not distinct from v_tabla,
        format('%s: lo devuelto al proveedor da %s y la tabla deja leer %s', v_puesto,
               coalesce(v_devueltas, 'nada'), coalesce(v_tabla, 'nada')));
    end if;
  end loop;
end $$;

-- ------------------------------------------------ Lo que ve cada uno, a mano
do $$
declare
  v_ve text;
begin
  -- Administración: compras.crear para sus RQA (salen como directas), sin requerimientos.ver.
  perform test.como_usuario(current_setting('prueba.administracion')::uuid);
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('compras.crear') and not public.tiene_permiso('requerimientos.ver')
                       and not public.tiene_permiso('adquisiciones.ver'),
    'Administración tiene compras.crear sin requerimientos.ver ni adquisiciones.ver (si cambia, revisar este check)');
  select string_agg(referencia, ',' order by referencia) into v_ve
    from public.ordenes_compra_listado() where referencia like 'QA544-%';
  reset role;
  perform test.afirmar(v_ve = 'QA544-d1',
    format('Administración ve en la lista solo la directa, no las de requerimiento (vio %s)', coalesce(v_ve, 'nada')));
  perform test.como_usuario(current_setting('prueba.administracion')::uuid);
  set local role authenticated;
  select string_agg(referencia, ',' order by referencia) into v_ve
    from public.compras_para_aprobar() where referencia like 'QA544-%';
  reset role;
  perform test.afirmar(v_ve = 'QA544-d1',
    format('y en la bandeja de aprobación, solo la directa (vio %s)', coalesce(v_ve, 'nada')));

  -- Logística, Tesorería y Gerencia siguen viendo todas.
  foreach v_ve in array array['compras', 'teso', 'gerente'] loop
    perform test.como_usuario(current_setting('prueba.' || v_ve)::uuid);
    set local role authenticated;
    perform test.afirmar((select count(*) from public.ordenes_compra_listado() where referencia like 'QA544-%') = 3,
      format('%s sigue viendo las tres OC', v_ve));
    reset role;
  end loop;

  -- Quien no tiene compras.ver ni compras.crear sigue sin entrar.
  perform test.como_usuario(current_setting('prueba.supervisor')::uuid);
  set local role authenticated;
  perform test.debe_fallar('select * from public.ordenes_compra_listado()', 'Supervisión no entra a la lista de OC',
    'No tienes permiso para ver las órdenes de compra');
  reset role;
end $$;

-- ------------------------------------- Quien aprueba sigue viendo lo que espera
do $$
begin
  -- Quien aprueba ve todo lo que espera, aunque no leyera requerimientos: se le
  -- quita a Gerencia el permiso de Tesorería y el de requerimientos, solo aquí.
  delete from public.roles_permisos rp using public.roles r
   where r.id = rp.rol_id and r.codigo = 'GERENTE'
     and rp.permiso_codigo in ('tesoreria.ver_documentos', 'requerimientos.ver', 'adquisiciones.ver');
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.afirmar(public.es_aprobador_compras() and not public.tiene_permiso('requerimientos.ver'),
    'Gerencia aprueba las compras (sin requerimientos.ver en esta prueba)');
  perform test.afirmar((select count(*) from public.compras_para_aprobar() where referencia like 'QA544-%') = 3
                       and (select count(*) from public.documentos_por_aprobar() where referencia like 'QA544-%') = 3,
    'quien aprueba ve en la bandeja las tres OC que esperan su visto');
  reset role;
end $$;

-- --------------------------------------------- Los recojos: el conductor, todos
do $$
declare
  v_ve text;
  v_conductor uuid := test.crear_usuario('Conductor', 'Check 544', 'conductor544@demo.pe', 'CONDUCTOR',
                                         (select id from public.sedes where codigo = 'QA544'));
begin
  perform test.como_usuario(current_setting('prueba.administracion')::uuid);
  set local role authenticated;
  select string_agg(referencia, ',' order by referencia) into v_ve
    from public.compras_para_recojo() where referencia like 'QA544-%';
  reset role;
  perform test.afirmar(v_ve = 'QA544-d1',
    format('Administración ve en los recojos solo la directa (vio %s)', coalesce(v_ve, 'nada')));
  perform test.como_usuario(current_setting('prueba.administracion')::uuid);
  set local role authenticated;
  -- Por id, no uniendo con la tabla: su RLS escondería lo que se quiere ver.
  select string_agg(k, ',' order by k) into v_ve
    from (values ('QA544-d1', current_setting('prueba.d1')::uuid), ('QA544-r1', current_setting('prueba.r1')::uuid),
                 ('QA544-r2', current_setting('prueba.r2')::uuid)) as t(k, id)
   where t.id in (select x.id from public.datos_de_recojo() x);
  reset role;
  perform test.afirmar(v_ve = 'QA544-d1',
    format('y en los datos del recojo, solo la directa (vio %s; migración 20261203620000)', coalesce(v_ve, 'nada')));

  perform test.como_usuario(v_conductor);
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('compras.recojo') and not public.tiene_permiso('compras.ver'),
    'el conductor recoge sin leer las compras');
  select string_agg(referencia, ',' order by referencia) into v_ve
    from public.compras_para_recojo() where referencia like 'QA544-%';
  reset role;
  perform test.afirmar(v_ve = 'QA544-d1,QA544-r1,QA544-r2',
    format('el conductor sigue viendo todo lo que tiene que recoger (vio %s)', coalesce(v_ve, 'nada')));
  perform test.como_usuario(v_conductor);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.datos_de_recojo() x
                         where x.id in (current_setting('prueba.d1')::uuid, current_setting('prueba.r1')::uuid,
                                        current_setting('prueba.r2')::uuid)) = 3,
    'y sus datos de recojo, de las tres');
  reset role;
end $$;

rollback;
