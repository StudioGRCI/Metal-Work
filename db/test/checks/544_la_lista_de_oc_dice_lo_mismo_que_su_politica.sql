-- La lista de órdenes de compra deja ver a cada puesto lo mismo que la política
-- de la tabla (migración 20261203600000). ordenes_compra_listado corre como su
-- dueño y dejaba ver todas las OC a quien tiene compras.crear: Administración
-- veía las OC de requerimiento que la política le esconde.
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
-- Como dueño de las tablas, tres OC:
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
                                                  origen, requerimiento_id, motivo, con_factura, creado_por, aprobacion)
    values (current_setting('prueba.' || r.clave)::uuid, v_prov, 'PROVEEDOR UNO 355', 'QA544-' || r.clave, 'CONTADO', 0, 'PEN',
            case when r.area is null then 'DIRECTA' else 'REQUERIMIENTO' end,
            nullif(current_setting('prueba.req_' || r.clave), '')::uuid,
            'Reposición de prueba 544', true, current_setting('prueba.compras')::uuid, 'NO_REQUERIDA');
    -- La lista filtra por el requerimiento de la cabecera; la línea solo da el monto.
    insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, precio_unitario, material_id)
    values (current_setting('prueba.' || r.clave)::uuid, 1, 10.00, v_mat);
  end loop;
end $$;
set local session_replication_role = origin;

-- ------------------------------------- La lista dice lo mismo que la política
-- Para cada puesto que entra a la lista: las OC de este check que le da la lista
-- son exactamente las que le deja leer la tabla.
do $$
declare
  v_puesto text;
  v_lista  text;
  v_tabla  text;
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
    reset role;
    perform test.afirmar(v_lista is not distinct from v_tabla,
      format('%s: la lista da %s y la tabla deja leer %s', v_puesto, coalesce(v_lista, 'nada'), coalesce(v_tabla, 'nada')));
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

rollback;
