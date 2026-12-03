-- Las mejoras de Almacén del 20/11/2026 (migraciones 20261120400000, 410000 y
-- 420000):
--
--   1. Cada insumo de un RQ de unidad se mide contra el metrado de Diseño, menos
--      lo pedido antes. El que se pasa espera el sustento de quien pidió y el
--      visto de Requerimientos (hasta la 20261203400000 lo daba Diseño, que
--      ahora solo consulta); Almacén no revisa el RQ, Logística no lo compra y
--      Almacén no lo entrega hasta entonces. PLANTA, la OT de garantía y los RQ
--      de antes no se miden.
--   2. La salida de un insumo es del material pedido o del comprado para él; la
--      materia prima y los accesorios no salen sin RQ, salvo por la planilla sin
--      internet.
--   3. La compra por mayor y la lista de reposición; el aviso de stock bajo dice
--      cuánto comprar.
--   4. Gerencia ve lo que hay y lo que viene en otras OC al aprobar.
--   5. El supervisor que pide por unidad (20261120300000) sustenta los suyos y
--      no los de otro supervisor.
--
-- Cada paso con el puesto que lo hace —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000457', 'PRUEBAS 457 S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid; v_und uuid := (select id from public.unidades_medida where codigo = 'UND');
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'DISENO:DIS', 'GERENTE:GGE', 'VENDEDOR:GCO',
                           'DISENO_COLABORADOR:DIS'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.457@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 457', lower(replace(v, ':', '.')) || '.457@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  -- Una segunda cuenta del puesto Requerimientos, que da el visto: el aviso «Por
  -- autorizar» no se le manda a quien escribió el sustento, y con una sola cuenta
  -- no se vería llegar. El caso de la misma cuenta va más abajo (RQ5).
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'visto.req.457@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'REQUERIMIENTOS VISTO', 'Check 457', 'visto.req.457@prueba.local', r.id,
         (select id from public.areas where codigo = 'REQ')
    from public.roles r where r.codigo = 'REQUERIMIENTOS';
  perform set_config('prueba.visto', v_id::text, true);
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.und', v_und::text, true);
  foreach v in array array['rq1', 'rq2', 'rq3', 'rq4', 'rq5', 'rq7a', 'rq7b', 'corr7', 'rqp', 'rqot', 'rqp8', 'oc1', 'oc2', 'oc8a', 'oc8b', 's1', 's2', 's3', 's4', 's5', 's7', 's8', 'rq9a', 'rq9b', 'rq9c', 'rq9d', 'rq9f'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;

  -- Dos planchas, un faro y un disco, con stock.
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK457-PLA', 'Plancha LAF 3 mm (prueba 457)',
     (select id from public.categorias_material where activo and almacen = 'MATERIA_PRIMA' order by codigo limit 1), v_und),
    ('CHK457-PL6', 'Plancha LAF 6 mm (prueba 457)',
     (select id from public.categorias_material where activo and almacen = 'MATERIA_PRIMA' order by codigo limit 1), v_und),
    ('CHK457-FAR', 'Faro LED (prueba 457)',
     (select id from public.categorias_material where activo and almacen = 'ACCESORIOS' order by codigo limit 1), v_und),
    ('CHK457-DIS', 'Disco de corte (prueba 457)',
     (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1), v_und);
  foreach v in array array['PLA', 'PL6', 'FAR', 'DIS'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.materiales where codigo = 'CHK457-' || v), true);
  end loop;
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
  select gen_random_uuid(), 'INGRESO', current_setting('prueba.' || x.m)::uuid, x.c, 'INGRESO_GENERAL', 'GR 457-' || x.m,
         current_setting('prueba.almacenero')::uuid
    from (values ('pla', 20), ('pl6', 20), ('far', 5), ('dis', 12)) x(m, c);

  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  values ('20990004570', 'Proveedor de prueba 457', 'Av. Argentina 457, Lima', '999 457 457')
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);

  -- Las fotos de las salidas, ya subidas por Almacén.
  foreach v in array array['s1', 's2', 's3', 's4', 's5', 's7', 's8'] loop
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('evidencias-almacen', current_setting('prueba.almacenero') || '/' || current_setting('prueba.' || v) || '.jpg',
            current_setting('prueba.almacenero'), '{"mimetype":"image/jpeg","size":100}'::jsonb);
  end loop;

  -- Un RQ de antes de la regla, del mismo código: cuenta como pedido y no se mide.
  insert into public.requerimientos (id, numero, area_id, codigo_interno, justificacion, creado_por, con_metrado, creado_en)
  values (gen_random_uuid(), 'RQ-CHK457-ANT', current_setting('prueba.area_mtz')::uuid, 'CHK_457_U1',
          'Pedido de antes de la regla del metrado', current_setting('prueba.requerimientos')::uuid, false, now() - interval '2 days')
  returning id::text into v;
  perform set_config('prueba.rq_antes', v, true);
  insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id)
  select v::uuid, 1, m.descripcion, 2, m.unidad_medida_id, m.categoria_id, m.id from public.materiales m where m.codigo = 'CHK457-PLA';

  -- Una OT de garantía registrada (su RQ va por «OT 9457-2026», migración
  -- 20261120500000). El armazón entra sin disparadores: lo que se prueba es el
  -- metrado, no la OT.
  set local session_replication_role = replica;
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
  values (gen_random_uuid(), 'RUC', '20990000457', 'QA metrado 457') returning id::text into v;
  insert into public.ordenes_trabajo (numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  select '9457-2026', v::uuid, s.id, 'GARANTIA', 'NORMAL', 'Garantía QA del metrado', 'APROBADA'
    from public.sedes s order by s.codigo limit 1;
  set local session_replication_role = origin;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.linea(p_material text, p_cantidad numeric) returns jsonb language sql as $$
  select jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'cantidad', p_cantidad);
$$;
-- El estado de un insumo, leído como lo lee la pantalla.
create or replace function pg_temp.estado(p_rq text, p_item int) returns text language sql as $$
  select estado from public.metrado_de_requerimientos(array[current_setting('prueba.' || p_rq)::uuid]) where item = p_item;
$$;
create or replace function pg_temp.avisos(p_clave text, p_titulo text) returns int language sql as $$
  select count(*)::int from public.notificaciones
   where usuario_id = current_setting('prueba.' || p_clave)::uuid and titulo like p_titulo;
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Diseño carga el metrado: 10 planchas de 3 mm para la unidad -----------------------
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'chk_457_u1', pg_temp.id('pla'), 10, null, 'Metrado del plano de piso');
end $$;
reset role;

-- Requerimientos pide -----------------------------------------------------------------
select pg_temp.como('requerimientos');
set local role authenticated;
do $$
declare v text;
begin
  -- RQ1: 6 planchas (2 de antes + 6 = 8 de 10) y 5 discos (consumible, sin metrado).
  perform public.emitir_requerimiento(pg_temp.id('rq1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Planchas y discos para el piso de la unidad', null, jsonb_build_array(pg_temp.linea('pla', 6), pg_temp.linea('dis', 5)));
  -- RQ2: 5 planchas (8 + 5 = 13: se pasa en 3) y 2 faros (no están en el metrado).
  perform public.emitir_requerimiento(pg_temp.id('rq2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Más planchas y los faros de la unidad', null, jsonb_build_array(pg_temp.linea('pla', 5), pg_temp.linea('far', 2)));
  -- RQ3: un faro más, solo.
  perform public.emitir_requerimiento(pg_temp.id('rq3'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Un faro de repuesto para la unidad', null, jsonb_build_array(pg_temp.linea('far', 1)));
  -- PLANTA y la OT de garantía no se miden.
  perform public.emitir_requerimiento(pg_temp.id('rqp'), 'OPERACION', pg_temp.id('area_mtz'), 'PLANTA',
    'Planchas para una mesa de trabajo', null, jsonb_build_array(pg_temp.linea('pla', 4)));
  perform public.emitir_requerimiento(pg_temp.id('rqot'), 'OPERACION', pg_temp.id('area_mtz'), 'OT 9457-2026',
    'Faro para la garantía de la unidad', null, jsonb_build_array(pg_temp.linea('far', 1)));

  perform test.afirmar(pg_temp.estado('rq1', 1) = 'EN_METRADO', 'RQ1: 2 de antes + 6 entra en las 10 del metrado');
  perform test.afirmar(pg_temp.estado('rq1', 2) = 'NO_APLICA', 'RQ1: el disco no está en el metrado y es consumible: no se mide');
  perform test.afirmar(pg_temp.estado('rq2', 1) = 'SIN_SUSTENTO', 'RQ2: la plancha se pasa y espera su sustento');
  perform test.afirmar((select exceso from public.metrado_de_requerimientos(array[pg_temp.id('rq2')]) where item = 1) = 3
                       and (select pedido_antes from public.metrado_de_requerimientos(array[pg_temp.id('rq2')]) where item = 1) = 8,
                       'RQ2: lo pedido antes es 8 (el RQ de antes y el RQ1) y se pasa en 3');
  perform test.afirmar(pg_temp.estado('rq2', 2) = 'SIN_SUSTENTO'
                       and (select exceso from public.metrado_de_requerimientos(array[pg_temp.id('rq2')]) where item = 2) = 2,
                       'RQ2: el faro no está en el metrado y se pasa entero');
  perform test.afirmar(pg_temp.estado('rqp', 1) = 'NO_APLICA', 'PLANTA no se mide');
  perform test.afirmar(pg_temp.estado('rqot', 1) = 'NO_APLICA', 'La OT de garantía no se mide');
  perform test.afirmar(pg_temp.estado('rq_antes', 1) = 'NO_APLICA', 'El RQ de antes de la regla no se mide');
  -- Un código en el que Diseño todavía no cargó nada no tiene contra qué medirse.
  perform set_config('prueba.rqsm', gen_random_uuid()::text, true);
  perform public.emitir_requerimiento(pg_temp.id('rqsm'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U9',
    'Faros para una unidad sin metrado todavía', null, jsonb_build_array(pg_temp.linea('far', 2)));
  perform test.afirmar(pg_temp.estado('rqsm', 1) = 'NO_APLICA', 'Un código sin metrado cargado no se mide');

  -- El sustento: corto no entra; el de un insumo que entra en el metrado, tampoco.
  begin
    perform public.sustentar_insumos(pg_temp.id('rq2'), '[{"item": 1, "sustento": "corto"}]');
    raise exception 'FALLA: entró un sustento de menos de 10 caracteres';
  exception when check_violation then null;
  end;
  begin
    perform public.sustentar_insumos(pg_temp.id('rq1'), '[{"item": 1, "sustento": "Hace falta más plancha para el piso"}]');
    raise exception 'FALLA: se sustentó un insumo que entra en el metrado';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%entra en el metrado%', 'Lo que entra en el metrado no se sustenta');
  end;
  perform public.sustentar_insumos(pg_temp.id('rq2'),
    '[{"item": 1, "sustento": "El plano de piso se corrigió: van tres planchas más en el refuerzo"}]');
  perform test.afirmar(pg_temp.estado('rq2', 1) = 'POR_AUTORIZAR' and pg_temp.estado('rq2', 2) = 'SIN_SUSTENTO',
                       'Sustentada la plancha, espera el visto; el faro sigue sin sustento');
  perform public.sustentar_insumos(pg_temp.id('rq3'), '[{"item": 1, "sustento": "Repuesto por el faro que llegó roto"}]');
end $$;
reset role;

select test.afirmar(pg_temp.avisos('visto', 'Por autorizar: %') = 2,
                    'A la otra cuenta de Requerimientos, que autoriza, le llegó un aviso por cada RQ sustentado');
-- Lo que registra Requerimientos nace por atender, y Almacén recibe «por revisar»
-- solo si nada se pasa del metrado: lo que se pasa espera el visto y le llega con
-- «Ya puedes revisar» (migración 20261203500000).
select test.afirmar((select count(*) from public.notificaciones
                      where usuario_id = pg_temp.id('almacenero') and origen_id = pg_temp.id('rq1')
                        and titulo like 'Requerimiento por revisar: %') = 1,
                    'RQ1 entra en el metrado: a Almacén le llegó «Requerimiento por revisar»');
select test.afirmar(not exists (select 1 from public.notificaciones
                                 where usuario_id = pg_temp.id('almacenero') and origen_id in (pg_temp.id('rq2'), pg_temp.id('rq3'))
                                   and titulo like 'Requerimiento por revisar: %'),
                    'RQ2 y RQ3 se pasan del metrado y esperan el visto: a Almacén no le llegó «por revisar»');
select test.afirmar((select count(*) from public.notificaciones
                      where usuario_id = pg_temp.id('almacenero') and origen_id in (pg_temp.id('rqp'), pg_temp.id('rqsm'))
                        and titulo like 'Requerimiento por revisar: %') = 2,
                    'PLANTA y el código sin metrado no se miden: a Almacén le llegó «por revisar» de los dos');
select test.afirmar(pg_temp.avisos('requerimientos', 'Por autorizar: %') = 0, 'A quien escribió el sustento no se le avisa del suyo');
select test.afirmar(pg_temp.avisos('diseno', 'Por autorizar: %') = 0, 'A Diseño ya no le llega: no autoriza');

-- Almacén no revisa lo que se pasa sin visto, ni sustenta por otro ----------------------
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rq1'), '[{"item": 1, "en_stock": 6}, {"item": 2, "en_stock": 5}]', null);
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('rq1')) = 'LISTO_EN_ALMACEN',
                       'El RQ1, en el metrado, se revisa como siempre');
  begin
    perform public.rq_revisar_stock(pg_temp.id('rq2'), '[{"item": 1, "en_stock": 5}, {"item": 2, "en_stock": 2}]', null);
    raise exception 'FALLA: Almacén revisó un RQ que se pasa del metrado sin visto';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%los insumos 1 y 2 se pasan del metrado%', 'Almacén no revisa el RQ2 y el mensaje dice qué insumos');
  end;
  begin
    perform public.rq_marcar_sin_stock(pg_temp.id('rq2'), null);
    raise exception 'FALLA: la marca vieja «sin stock» saltó la regla';
  exception when check_violation then null;
  end;
  begin
    perform public.sustentar_insumos(pg_temp.id('rq2'), '[{"item": 2, "sustento": "Almacén no sustenta lo que pidió otro"}]');
    raise exception 'FALLA: Almacén sustentó el insumo de otra área';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.autorizar_insumos(pg_temp.id('rq2'), '{1}', true, null);
    raise exception 'FALLA: Almacén autorizó un insumo';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Ventas no ve nada de esto --------------------------------------------------------------
select pg_temp.como('vendedor');
set local role authenticated;
do $$ begin
  perform test.afirmar((select count(*) from public.requerimiento_sustentos) = 0, 'Ventas no lee los sustentos');
  begin
    perform public.metrado_de_requerimientos(array[pg_temp.id('rq2')]);
    raise exception 'FALLA: Ventas leyó el metrado de un RQ';
  exception when insufficient_privilege then null;
  end;
  perform test.afirmar((select count(*) from public.requerimientos_por_autorizar()) = 0, 'Ventas no tiene nada por autorizar');
end $$;
reset role;

-- Diseño consulta y ya no autoriza (20261203400000) ------------------------------------------
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform test.afirmar(public.tiene_permiso('requerimientos.ver_metrado') and not public.tiene_permiso('requerimientos.autorizar_metrado'),
                       'Diseño tiene la consulta del metrado y no el visto');
  perform test.afirmar((select count(*) from public.requerimientos_por_autorizar()) = 2, 'Diseño ve los dos RQ que esperan el visto');
  perform test.afirmar((select count(*) from public.requerimiento_sustentos) = 2, 'Diseño lee los sustentos');
  begin
    perform public.autorizar_insumos(pg_temp.id('rq2'), '{1}', true, 'Diseño ya no firma la cantidad');
    raise exception 'FALLA: Diseño autorizó un insumo que se pasa del metrado';
  exception when insufficient_privilege then
    perform test.afirmar(pg_temp.estado('rq2', 1) = 'POR_AUTORIZAR', 'Diseño no autoriza: el insumo sigue esperando el visto');
  end;
  begin
    perform public.autorizar_insumos(pg_temp.id('rq2'), '{1}', false, 'Diseño tampoco dice que no');
    raise exception 'FALLA: Diseño rechazó un insumo que se pasa del metrado';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.requerimiento_sustentos set decision = 'AUTORIZADO' where decision is null;
    raise exception 'FALLA: Diseño puso el visto a mano en la tabla';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Requerimientos da su visto -------------------------------------------------------------------
select pg_temp.como('visto');
set local role authenticated;
do $$ begin
  perform test.afirmar((select count(*) from public.requerimientos_por_autorizar()) = 2, 'Requerimientos ve dos RQ por autorizar');
  perform test.afirmar((select count(*) from public.requerimiento_sustentos) = 2, 'Requerimientos lee los sustentos');
  begin
    perform public.autorizar_insumos(pg_temp.id('rq2'), '{2}', true, null);
    raise exception 'FALLA: Requerimientos autorizó un insumo sin sustento';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%ya no espera tu visto%', 'Lo que no tiene sustento no se autoriza');
  end;
  perform public.autorizar_insumos(pg_temp.id('rq2'), '{1}', true, 'Va con la revisión del plano de piso');
  perform test.afirmar(pg_temp.estado('rq2', 1) = 'AUTORIZADO', 'La plancha del RQ2 quedó autorizada');
  begin
    perform public.autorizar_insumos(pg_temp.id('rq3'), '{1}', false, 'no');
    raise exception 'FALLA: Requerimientos dijo que no sin decir por qué';
  exception when check_violation then null;
  end;
  perform public.autorizar_insumos(pg_temp.id('rq3'), '{1}', true, null);
  begin
    update public.requerimiento_sustentos set sustento = 'Cambiado a mano por quien autoriza' where decision is not null;
    raise exception 'FALLA: quien autoriza cambió un sustento a mano';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select test.afirmar(pg_temp.avisos('requerimientos', 'Autorizado: %') = 2, 'A quien pidió le llegó el visto de cada RQ');
select test.afirmar(pg_temp.avisos('almacenero', 'Ya puedes revisar: %') = 1,
                    'A Almacén le llegó «Ya puedes revisar» solo del RQ3, que quedó en regla; el RQ2 sigue con el faro');

-- El faro del RQ2: Requerimientos dice que no, y después Diseño lo mete en el metrado ---------
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.sustentar_insumos(pg_temp.id('rq2'), '[{"item": 2, "sustento": "Los faros van en la parte trasera según el cliente"}]');
end $$;
reset role;
select pg_temp.como('visto');
set local role authenticated;
do $$ begin
  perform public.autorizar_insumos(pg_temp.id('rq2'), '{2}', false, 'Falta ver el plano eléctrico antes de pedirlos');
  perform test.afirmar(pg_temp.estado('rq2', 2) = 'RECHAZADO', 'El faro quedó sin autorizar, con su nota');
end $$;
reset role;
select test.afirmar(pg_temp.avisos('requerimientos', 'No autorizado: %') = 1, 'A quien pidió le llegó el «no» con su nota');

select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  begin
    perform public.rq_revisar_stock(pg_temp.id('rq2'), '[{"item": 1, "en_stock": 5}, {"item": 2, "en_stock": 2}]', null);
    raise exception 'FALLA: Almacén revisó con el faro rechazado';
  exception when check_violation then null;
  end;
end $$;
reset role;

select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U1', pg_temp.id('far'), 4, null, 'Faros del plano eléctrico');
  perform test.afirmar(pg_temp.estado('rq2', 2) = 'EN_METRADO', 'Con el faro en el metrado, el insumo entra solo');
  perform test.afirmar(pg_temp.estado('rq3', 1) = 'EN_METRADO', 'Y el del RQ3 también (2 + 1 de 4)');
end $$;
reset role;

-- Almacén revisa y entrega lo que pidió el RQ -----------------------------------------------------
select pg_temp.como('almacenero');
set local role authenticated;
do $$
declare v_uid text := auth.uid()::text; v_linea uuid;
begin
  perform public.rq_revisar_stock(pg_temp.id('rq2'), '[{"item": 1, "en_stock": 5}, {"item": 2, "en_stock": 2}]', null);
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('rq2')) = 'LISTO_EN_ALMACEN',
                       'Autorizado y en el metrado, Almacén revisa el RQ2');
  select id into v_linea from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq1') and item = 1;
  -- Otra plancha del mismo almacén contra el insumo de 3 mm: no sale.
  begin
    perform public.registrar_salida_material(pg_temp.id('s1'), pg_temp.id('pl6'), 2, null, null, 'Salida de prueba 457',
      'Persona de prueba', v_uid || '/' || current_setting('prueba.s1') || '.jpg', v_linea);
    raise exception 'FALLA: salió la plancha de 6 mm contra el pedido de 3 mm';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%sale ese material o el que se compró para él%', 'Sale lo pedido, no otro del mismo almacén');
  end;
  perform public.registrar_salida_material(pg_temp.id('s2'), pg_temp.id('pla'), 2, null, null, 'Salida de prueba 457',
    'Persona de prueba', v_uid || '/' || current_setting('prueba.s2') || '.jpg', v_linea);
  -- Materia prima y accesorio sin RQ: no salen. El disco sí.
  begin
    perform public.registrar_salida_material(pg_temp.id('s3'), pg_temp.id('pl6'), 1, null, 'CHK_457_U1', 'Salida sin RQ 457',
      'Persona de prueba', v_uid || '/' || current_setting('prueba.s3') || '.jpg', null);
    raise exception 'FALLA: salió materia prima sin RQ';
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'La materia prima sale solo con el requerimiento%', 'La materia prima no sale sin RQ');
  end;
  begin
    perform public.registrar_salida_material(pg_temp.id('s4'), pg_temp.id('far'), 1, null, 'CHK_457_U1', 'Salida sin RQ 457',
      'Persona de prueba', v_uid || '/' || current_setting('prueba.s4') || '.jpg', null);
    raise exception 'FALLA: salió un accesorio sin RQ';
  exception when check_violation then null;
  end;
  perform public.registrar_salida_material(pg_temp.id('s5'), pg_temp.id('dis'), 1, null, 'CHK_457_U1', 'Salida sin RQ 457',
    'Persona de prueba', v_uid || '/' || current_setting('prueba.s5') || '.jpg', null);
end $$;
reset role;

-- La planilla sin internet sí anota la materia prima que ya salió (la marca de la función).
do $$
declare v_id uuid := gen_random_uuid();
begin
  perform set_config('metalwork.desde_planilla', 'si', true);
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por,
                                             recibido_por_nombre, codigo_unidad, cantidad_de_stock)
  values (v_id, 'SALIDA', pg_temp.id('pl6'), 1, 'SALIDA_GENERAL', 'Vale 457', pg_temp.id('almacenero'), 'Persona de prueba',
          'CHK_457_U1', 1);
  perform set_config('metalwork.desde_planilla', '', true);
  perform test.afirmar(exists (select 1 from public.movimientos_materiales where id = v_id), 'La planilla sin internet anota la salida');
end $$;
select test.afirmar(position('set_config(''metalwork.desde_planilla'', ''si'', true)' in prosrc) > 0,
                    'registrar_salida_planilla pone la marca de la planilla')
  from pg_proc where proname = 'registrar_salida_planilla';

-- Logística no compra lo que se pasó después de la revisión ---------------------------------------
-- RQ4: 1 faro, en el metrado (3 de 4), con el almacén sin faros libres: va a compra.
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq4'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Un faro más para la unidad', null, jsonb_build_array(pg_temp.linea('far', 1)));
  perform test.afirmar(pg_temp.estado('rq4', 1) = 'EN_METRADO', 'RQ4: 2 + 1 + 1 = 4 de 4');
end $$;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rq4'), '[{"item": 1, "en_stock": 0}]', null);
end $$;
reset role;
-- Diseño baja el metrado del faro a 3 después de la revisión: lo que Almacén ya
-- revisó en regla no se vuelve a frenar (se congela en la revisión).
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo((select id from public.codigo_materiales where codigo_interno = 'CHK_457_U1'
                                            and material_id = pg_temp.id('far') and quitado_en is null),
                                         null, pg_temp.id('far'), 3, null, 'Se corrigió el plano eléctrico');
  perform test.afirmar(pg_temp.estado('rq4', 1) = 'REVISADO',
    'Con el metrado más bajo después de la revisión, el RQ4 queda revisado y no se frena: ' || coalesce(pg_temp.estado('rq4', 1), '?'));
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$ begin
  perform public.emitir_compra_del_requerimiento(pg_temp.id('oc1'), pg_temp.id('rq4'), null, pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('far'), 'cantidad', 1, 'precio', 80)),
    null, 'CONTADO', 0, 'PEN', true);
  perform test.afirmar((select orden_compra_id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq4')) = pg_temp.id('oc1'),
    'Logística compra lo que Almacén revisó en regla aunque Diseño bajara el metrado después');
end $$;
reset role;

-- Un insumo nuevo, pedido sin material: el visto que se da por su descripción
-- sigue valiendo cuando Almacén lo asocia al material del catálogo al revisar.
-- Aquí el visto lo da la misma cuenta de Requerimientos que registró el RQ y
-- escribió el sustento: el puesto responde por la cantidad que pide, y quedan
-- escritos el porqué y quién lo autorizó ------------------------------------------
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq5'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Una plancha que no está en el catálogo', null,
    jsonb_build_array(jsonb_build_object('descripcion', 'Plancha estriada 1/8 (prueba 457)', 'cantidad', 2,
      'unidad_medida_id', current_setting('prueba.und'),
      'categoria_id', (select categoria_id from public.materiales where id = pg_temp.id('pl6')))));
  perform test.afirmar(pg_temp.estado('rq5', 1) = 'SIN_SUSTENTO', 'El insumo nuevo de materia prima no está en el metrado: se pasa entero');
  perform public.sustentar_insumos(pg_temp.id('rq5'),
    '[{"item": 1, "sustento": "La rampa lleva plancha estriada y no está en el metrado"}]');
end $$;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.autorizar_insumos(pg_temp.id('rq5'), '{1}', true, null);
  perform test.afirmar(pg_temp.estado('rq5', 1) = 'AUTORIZADO'
                       and (select count(*) from public.requerimiento_sustentos s
                              join public.requerimiento_lineas l on l.id = s.requerimiento_linea_id
                             where l.requerimiento_id = pg_temp.id('rq5') and s.decision = 'AUTORIZADO'
                               and s.sustentado_por = pg_temp.id('requerimientos') and s.decidido_por = pg_temp.id('requerimientos')) = 1,
                       'Requerimientos autoriza el que él mismo sustentó, y queda quién sustentó y quién autorizó');
end $$;
reset role;
select test.afirmar((select count(*) from public.notificaciones
                      where usuario_id = pg_temp.id('almacenero') and origen_id = pg_temp.id('rq5')
                        and titulo like 'Ya puedes revisar: %') = 1
                    and not exists (select 1 from public.notificaciones
                                     where usuario_id = pg_temp.id('almacenero') and origen_id = pg_temp.id('rq5')
                                       and titulo like 'Requerimiento por revisar: %'),
                    'El RQ5 de Requerimientos le llega a Almacén una vez, con «Ya puedes revisar» cuando se autoriza');
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rq5'),
    format('[{"item": 1, "en_stock": 2, "material_id": "%s"}]', pg_temp.id('pl6'))::jsonb, null);
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('rq5')) = 'LISTO_EN_ALMACEN'
                       and pg_temp.estado('rq5', 1) = 'AUTORIZADO',
                       'Almacén asocia el insumo nuevo a la plancha del catálogo al revisar, y el visto sigue valiendo');
end $$;
reset role;

-- Corregir hacia arriba un RQ anterior no empuja fuera del metrado a uno que ya
-- estaba en regla y listo: el corregido carga con el exceso ------------------------
-- (U7, metrado de 10: RQ7A pide 6 y RQ7B pide 4; Almacén deja listo el RQ7B; el RQ7A
-- sube a 9 y se pasa en 3; el RQ7B sigue en regla y sale.)
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U7', pg_temp.id('pl6'), 10, null, 'Metrado del techo');
end $$;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq7a'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U7',
    'Planchas del techo, primera parte', null, jsonb_build_array(pg_temp.linea('pl6', 6)));
  perform public.emitir_requerimiento(pg_temp.id('rq7b'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U7',
    'Planchas del techo, segunda parte', null, jsonb_build_array(pg_temp.linea('pl6', 4)));
  perform test.afirmar(pg_temp.estado('rq7a', 1) = 'EN_METRADO' and pg_temp.estado('rq7b', 1) = 'EN_METRADO',
                       '6 y 4 de 10: los dos entran en el metrado');
end $$;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rq7b'), '[{"item": 1, "en_stock": 4}]', null);
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('rq7b')) = 'LISTO_EN_ALMACEN',
                       'Almacén deja listo el RQ7B');
end $$;
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rq7a') || '/' || current_setting('prueba.corr7') || '.pdf',
        current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('corr7'), pg_temp.id('rq7a'), 'Tres planchas más por el cambio del plano del techo',
    pg_temp.id('rq7a') || '/' || pg_temp.id('corr7') || '.pdf', 'justificante.pdf', '{"lineas":[{"item":1,"cantidad":9}]}'::jsonb);
  perform test.afirmar(pg_temp.estado('rq7b', 1) = 'EN_METRADO',
                       'el RQ7B, ya listo, sigue en regla aunque el RQ7A se corrigió hacia arriba');
  perform test.afirmar(pg_temp.estado('rq7a', 1) = 'SIN_SUSTENTO'
                       and (select exceso from public.metrado_de_requerimientos(array[pg_temp.id('rq7a')]) where item = 1) = 3,
                       'el RQ7A corregido carga con el exceso de 3 y espera su sustento');
end $$;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.registrar_salida_material(pg_temp.id('s7'), pg_temp.id('pl6'), 4, null, null, 'Entrega del RQ7B',
    'Operario de prueba', pg_temp.id('almacenero') || '/' || pg_temp.id('s7') || '.jpg',
    (select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq7b') and item = 1));
  perform test.afirmar((select count(*) from public.movimientos_materiales where id = pg_temp.id('s7')) = 1,
                       'el RQ7B sale del almacén');
end $$;
reset role;

-- La OC anulada no abre la puerta: el insumo corregido hacia arriba no va en otra
-- OC sin el visto de Requerimientos -----------------------------------------------------------
-- (U8, metrado de 10: el RQ pide 10, Logística lo compra, Gerencia anula la OC,
-- Requerimientos lo sube a 14; la segunda OC se frena.)
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U8', pg_temp.id('pl6'), 10, null, 'Metrado del piso');
end $$;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rqp8'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U8',
    'Planchas del piso', null, jsonb_build_array(pg_temp.linea('pl6', 10)));
end $$;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rqp8'), '[{"item": 1, "en_stock": 0}]', null);
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$ begin
  perform public.emitir_compra_de_requerimientos(pg_temp.id('oc8a'),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pl6'), 'cantidad', 10, 'precio', 50,
      'insumos', jsonb_build_array((select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rqp8') and item = 1)))),
    pg_temp.id('proveedor'), 'COT-457-8A', current_date + 5, 'CONTADO', 0, 'PEN', false);
end $$;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
do $$ begin
  perform public.anular_orden_compra(pg_temp.id('oc8a'), 'El proveedor no tiene la plancha, se compra a otro');
end $$;
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rqp8') || '/' || current_setting('prueba.oc8b') || '.pdf',
        current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('oc8b'), pg_temp.id('rqp8'), 'Cuatro planchas más por el cambio del plano del piso',
    pg_temp.id('rqp8') || '/' || pg_temp.id('oc8b') || '.pdf', 'justificante.pdf', '{"lineas":[{"item":1,"cantidad":14}]}'::jsonb);
  perform test.afirmar(pg_temp.estado('rqp8', 1) = 'SIN_SUSTENTO', 'subido a 14, se pasa del metrado y espera su sustento');
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$ begin
  begin
    perform public.emitir_compra_de_requerimientos(gen_random_uuid(),
      jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pl6'), 'cantidad', 14, 'precio', 50,
        'insumos', jsonb_build_array((select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rqp8') and item = 1)))),
      pg_temp.id('proveedor'), 'COT-457-8B', current_date + 5, 'CONTADO', 0, 'PEN', false);
    raise exception 'FALLO: Logística compró sin el visto de Requerimientos un insumo cuya primera OC se anuló';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%Requerimientos todavía no lo autoriza: no va en la orden de compra%',
                         'la segunda OC se frena y dice quién falta: ' || sqlerrm);
  end;
end $$;
reset role;

-- Un RQ de PLANTA no lleva materia prima a una unidad con metrado ------------------------------
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('rqp'), '[{"item": 1, "en_stock": 4}]', null);
  begin
    perform public.registrar_salida_material(pg_temp.id('s8'), pg_temp.id('pla'), 1, null, 'CHK_457_U1', 'Planchas de planta para la unidad',
      'Operario de prueba', pg_temp.id('almacenero') || '/' || pg_temp.id('s8') || '.jpg',
      (select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rqp') and item = 1));
    raise exception 'FALLO: un RQ de PLANTA sacó materia prima hacia una unidad con metrado';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%no sale hacia CHK_457_U1, que tiene su metrado%', 'el RQ de PLANTA no lleva plancha a la unidad: ' || sqlerrm);
  end;
end $$;
reset role;

-- con_metrado no cambia -------------------------------------------------------------------------
do $$ begin
  begin
    update public.requerimientos set con_metrado = false where id = pg_temp.id('rq4');
    raise exception 'FALLA: se le quitó la regla a un RQ';
  exception when check_violation then null;
  end;
end $$;

-- Reposición: Almacén fija mínimo y compra por mayor; Logística la ve ----------------------------
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.fijar_stock_de_seguridad(pg_temp.id('dis'), 20, 50);
  begin
    perform public.fijar_stock_de_seguridad(pg_temp.id('dis'), 20, 0);
    raise exception 'FALLA: entró una compra por mayor de cero';
  exception when check_violation then null;
  end;
end $$;
reset role;
select pg_temp.como('vendedor');
set local role authenticated;
do $$ begin
  begin
    perform public.fijar_stock_de_seguridad(pg_temp.id('dis'), 1, null);
    raise exception 'FALLA: Ventas fijó un mínimo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reposicion_de_stock();
    raise exception 'FALLA: Ventas vio la reposición';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$
declare r record;
begin
  -- 12 discos, salió 1: quedan 11, mínimo 20, sin nada en camino: se compran 50 (por mayor).
  select * into r from public.reposicion_de_stock() where material_id = pg_temp.id('dis');
  perform test.afirmar(r.existencia = 11 and r.stock_minimo = 20 and r.compra_por_mayor = 50 and r.en_camino = 0
                       and r.salio_90_dias = 1 and r.comprar = 50,
                       format('Logística ve el disco: quedan %s, mínimo %s, salió %s, comprar %s', r.existencia, r.stock_minimo, r.salio_90_dias, r.comprar));
  -- Una OC directa de 30 discos: espera a Gerencia, y ya cuenta para no comprarla otra vez.
  perform public.emitir_compra_directa(pg_temp.id('oc2'), pg_temp.id('proveedor'), null, 'Reposición de discos de corte',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('dis'), 'cantidad', 30, 'precio', 3.5)),
    null, 'CONTADO', 0, 'PEN', true, 'PLANTA');
end $$;
reset role;
-- La aprobación que pide cada OC se decide en un disparador diferido: se dispara aquí.
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select aprobacion from public.ordenes_compra_materiales where id = pg_temp.id('oc2')) = 'POR_APROBAR',
                    'La OC directa de discos espera a Gerencia');
select pg_temp.como('comprador');
set local role authenticated;
do $$
declare r record;
begin
  select * into r from public.reposicion_de_stock() where material_id = pg_temp.id('dis');
  perform test.afirmar(r.en_camino = 0 and r.por_aprobar = 30 and r.comprar = 0 and r.por_aprobar_ocs is not null,
                       'Con 30 esperando a Gerencia ya no pide comprar, y lo dice aparte de lo que ya viene');
end $$;
reset role;

-- Gerencia ve lo que hay, lo que ya viene y lo que espera su aprobación -------------------------------
select pg_temp.como('gerente');
set local role authenticated;
do $$
declare r record;
begin
  select * into r from public.stock_al_aprobar_compras(array[pg_temp.id('oc2')]) where material_id = pg_temp.id('dis');
  perform test.afirmar(r.existencia = 11 and r.en_camino = 0 and r.por_aprobar = 0,
                       'Al aprobar la OC de discos: hay 11 y no viene nada en otras OC (la propia no cuenta)');
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$ begin
  perform set_config('prueba.oc3', gen_random_uuid()::text, true);
  perform public.emitir_compra_directa(pg_temp.id('oc3'), pg_temp.id('proveedor'), null, 'Otra caja de discos de corte',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('dis'), 'cantidad', 20, 'precio', 3.5)),
    null, 'CONTADO', 0, 'PEN', true, 'PLANTA');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
do $$
declare r record;
begin
  -- Si se leyeran juntas, cada OC diría que la otra «ya viene» y Gerencia podría rechazar las dos.
  select * into r from public.stock_al_aprobar_compras(array[pg_temp.id('oc3')]) where material_id = pg_temp.id('dis');
  perform test.afirmar(r.en_camino = 0 and r.en_camino_ocs is null and r.por_aprobar = 30 and r.por_aprobar_ocs is not null,
                       'La otra OC de 30 se dice «por aprobar», no «ya viene»');
  perform public.aprobar_compra(pg_temp.id('oc2'));
  select * into r from public.stock_al_aprobar_compras(array[pg_temp.id('oc3')]) where material_id = pg_temp.id('dis');
  perform test.afirmar(r.en_camino = 30 and r.en_camino_ocs is not null and r.por_aprobar = 0,
                       'Aprobada, la de 30 ya viene');
end $$;
reset role;

-- El aviso de stock bajo dice cuánto comprar ---------------------------------------------------------
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.fijar_stock_de_seguridad(pg_temp.id('pla'), 15, 40);
end $$;
reset role;
-- 20 planchas, salieron 2: quedan 18. Una salida de 4 cruza el mínimo de 15.
do $$ begin
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por,
                                             recibido_por_nombre, codigo_unidad, cantidad_de_stock, requerimiento_linea_id)
  values (gen_random_uuid(), 'SALIDA', pg_temp.id('pla'), 4, 'SALIDA_GENERAL', 'Vale 457-2', pg_temp.id('almacenero'),
          'Persona de prueba', 'CHK_457_U1', 4,
          (select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq1') and item = 1));
  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('comprador') and titulo = 'Stock bajo: CHK457-PLA'
                                  and cuerpo like '%Se compra por mayor: 40.%' and ruta like '/almacen/reposicion?vista=todos&q=%'),
                       'Logística recibe el aviso con la compra por mayor y la lista de reposición');
end $$;


-- El supervisor que pide por unidad sustenta los suyos, no los de otro ---------------------------
do $$
declare v text; v_id uuid;
begin
  -- Una sola supervisión activa por área: la que hubiera se aparta mientras dura la prueba.
  set local session_replication_role = replica;
  update public.usuarios u set activo = false
   where u.activo and u.rol_id = (select id from public.roles where codigo = 'SUPERVISOR')
     and u.area_id in (select id from public.areas where codigo in ('MTZ', 'ACB'));
  set local session_replication_role = origin;
  foreach v in array array['MTZ', 'ACB'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, 'sup.' || lower(v) || '.457@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, 'SUPERVISOR ' || v, 'Check 457', 'sup.' || lower(v) || '.457@prueba.local', r.id,
           (select id from public.areas where codigo = v)
      from public.roles r where r.codigo = 'SUPERVISOR';
    perform set_config('prueba.sup_' || lower(v), v_id::text, true);
  end loop;
  perform set_config('prueba.rqsup', gen_random_uuid()::text, true);
end $$;
select pg_temp.como('sup_mtz');
set local role authenticated;
do $$ begin
  -- 2 de antes + 6 + 5 = 13 de 10: dos planchas más se pasan enteras.
  perform public.emitir_requerimiento(pg_temp.id('rqsup'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U1',
    'Planchas para el refuerzo del piso, pedidas por el supervisor', null, jsonb_build_array(pg_temp.linea('pla', 2)));
  perform test.afirmar(pg_temp.estado('rqsup', 1) = 'SIN_SUSTENTO', 'El RQ del supervisor también se mide contra el metrado');
end $$;
reset role;
-- Quien da el visto no escribe el sustento del pedido de un área (migración 20261203400000):
-- ni mientras espera su validación ni después. Lo valida, y el aviso al que pidió no dice que
-- ya le llegó a Almacén, porque espera el sustento y el visto.
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('rqsup')) = 'PEDIDO', 'El pedido del supervisor espera la validación');
  begin
    perform public.sustentar_insumos(pg_temp.id('rqsup'), '[{"item": 1, "sustento": "Requerimientos no explica lo que pidió Maestranza"}]');
    raise exception 'FALLA: Requerimientos sustentó el pedido de un área antes de validarlo';
  exception when insufficient_privilege then null;
  end;
  perform public.validar_requerimiento(pg_temp.id('rqsup'), null);
  begin
    perform public.sustentar_insumos(pg_temp.id('rqsup'), '[{"item": 1, "sustento": "Requerimientos no explica lo que pidió Maestranza"}]');
    raise exception 'FALLA: Requerimientos sustentó el pedido de un área ya validado, y después lo autorizaría él mismo';
  exception when insufficient_privilege then
    perform test.afirmar(sqlerrm like 'El sustento del requerimiento % lo escribe quien lo pidió: a ti te toca autorizarlo o no.', 'El rechazo dice de quién es el sustento: ' || sqlerrm);
  end;
  perform test.afirmar(pg_temp.estado('rqsup', 1) = 'SIN_SUSTENTO', 'El insumo del supervisor sigue sin sustento');
end $$;
reset role;
select test.afirmar(
  exists (select 1 from public.notificaciones
           where usuario_id = pg_temp.id('sup_mtz') and titulo like 'Pedido validado: %'
             and cuerpo like 'Requerimientos validó tu pedido: se pasa del metrado de Diseño, así que Almacén lo revisa cuando tenga su sustento y el visto de Requerimientos.%'),
  'El aviso de «Pedido validado» no dice que ya le llegó a Almacén cuando el pedido se pasa del metrado');
select test.afirmar(not exists (select 1 from public.notificaciones
                                 where usuario_id = pg_temp.id('almacenero') and origen_id = pg_temp.id('rqsup')
                                   and titulo like 'Requerimiento por revisar: %'),
                    'Y a Almacén no le llegó «por revisar» de ese pedido');
select pg_temp.como('sup_acb');
set local role authenticated;
do $$ begin
  begin
    perform public.sustentar_insumos(pg_temp.id('rqsup'), '[{"item": 1, "sustento": "Acabados no sustenta lo que pidió Maestranza"}]');
    raise exception 'FALLA: el supervisor de otra área sustentó el RQ de Maestranza';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.como('sup_mtz');
set local role authenticated;
do $$ begin
  perform public.sustentar_insumos(pg_temp.id('rqsup'), '[{"item": 1, "sustento": "El refuerzo del piso lleva dos planchas más que el plano"}]');
  perform test.afirmar(pg_temp.estado('rqsup', 1) = 'POR_AUTORIZAR', 'El supervisor sustentó el suyo y espera el visto de Requerimientos');
end $$;
reset role;
select test.afirmar(pg_temp.avisos('requerimientos', 'Por autorizar: %') = 1 and pg_temp.avisos('visto', 'Por autorizar: %') >= 3,
                    'El sustento del supervisor avisa a las dos cuentas de Requerimientos, y a Diseño no: '
                    || pg_temp.avisos('requerimientos', 'Por autorizar: %') || ' / ' || pg_temp.avisos('visto', 'Por autorizar: %'));
select test.afirmar(pg_temp.avisos('diseno', 'Por autorizar: %') = 0, 'A Diseño no le llegó ningún «Por autorizar» en todo el circuito');

-- La recompra cuenta como ya pedido -------------------------------------------------------------
-- Metrado de 10 planchas de 6 mm en CHK_457_U9. El RQ9A pide 10; el proveedor no
-- repone 3 (20261022185000): su insumo baja a 7 y nace la recompra de 3. El RQ9B
-- que pide 3 más se pasa entero: la unidad ya pidió las 10.
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U9', pg_temp.id('pl6'), 10, null, 'Metrado del techo');
  perform public.guardar_material_codigo(null, 'CHK_457_U9', pg_temp.id('pla'), 10, null, 'Metrado del piso');
end $$;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq9a'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U9',
    'Planchas del techo de la unidad', null, jsonb_build_array(pg_temp.linea('pl6', 10)));
  perform test.afirmar(pg_temp.estado('rq9a', 1) = 'EN_METRADO', 'RQ9A: 10 de 10');
end $$;
reset role;
do $$
declare v_linea uuid := (select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq9a') and item = 1);
begin
  -- Como lo hace la devolución sin reposición: baja el insumo y crea la recompra.
  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimiento_lineas set cantidad = 7 where id = v_linea;
  perform set_config('metalwork.corrigiendo', '', true);
  set local session_replication_role = replica;
  insert into public.requerimiento_lineas
    (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, material_nuevo,
     cantidad_en_stock, stock_revisado_en, stock_revisado_por, recompra_de, recompra_por)
  select l.requerimiento_id, 2, l.descripcion, 3, l.unidad_medida_id, l.categoria_id, l.material_id, false, 0, now(),
         pg_temp.id('almacenero'), l.id, gen_random_uuid()
    from public.requerimiento_lineas l where l.id = v_linea;
  set local session_replication_role = origin;
end $$;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform test.afirmar(pg_temp.estado('rq9a', 2) = 'NO_APLICA', 'La recompra no se mide');
  perform public.emitir_requerimiento(pg_temp.id('rq9b'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U9',
    'Tres planchas más para el techo', null, jsonb_build_array(pg_temp.linea('pl6', 3)));
  perform test.afirmar(pg_temp.estado('rq9b', 1) = 'SIN_SUSTENTO'
                       and (select pedido_antes from public.metrado_de_requerimientos(array[pg_temp.id('rq9b')]) where item = 1) = 10,
    'Con la recompra contada, el RQ9B ve 10 pedidas antes y se pasa');
end $$;
reset role;

-- El colaborador de Diseño sustenta solo los suyos -------------------------------------------------
select pg_temp.como('diseno_colaborador');
set local role authenticated;
do $$ begin
  begin
    perform public.sustentar_insumos(pg_temp.id('rq9b'), '[{"item": 1, "sustento": "El colaborador no sustenta lo que pidió otro"}]');
    raise exception 'FALLA: el colaborador de Diseño sustentó un RQ que registró Requerimientos';
  exception when insufficient_privilege then
    perform test.afirmar(sqlerrm like '%lo registró otra persona%', 'El colaborador de Diseño no sustenta el RQ de otro');
  end;
end $$;
reset role;

-- El RQ que cambia de código va al final de ese código ---------------------------------------------
-- El RQ9C pide 10 planchas para CHK_457_U6, sin metrado. Después el RQ9D pide 10
-- para CHK_457_U9 (metrado 10): en regla. Si el RQ9C se corrige a CHK_457_U9,
-- es él el que se pasa, no el RQ9D, aunque se registró antes.
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq9c'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U6',
    'Planchas del piso de otra unidad', null, jsonb_build_array(pg_temp.linea('pla', 10)));
  perform public.emitir_requerimiento(pg_temp.id('rq9d'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U9',
    'Planchas del piso de la unidad', null, jsonb_build_array(pg_temp.linea('pla', 10)));
  perform test.afirmar(pg_temp.estado('rq9c', 1) = 'NO_APLICA' and pg_temp.estado('rq9d', 1) = 'EN_METRADO',
    'RQ9C sin metrado; RQ9D 10 de 10');
end $$;
reset role;
do $$ begin
  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimientos set codigo_interno = 'CHK_457_U9' where id = pg_temp.id('rq9c');
  perform set_config('metalwork.corrigiendo', '', true);
end $$;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform test.afirmar(pg_temp.estado('rq9d', 1) = 'EN_METRADO' and pg_temp.estado('rq9c', 1) = 'SIN_SUSTENTO',
    'Corregido hacia CHK_457_U9, el RQ9C va al final y se pasa; el RQ9D sigue en regla: '
    || coalesce(pg_temp.estado('rq9c', 1), '?') || ' / ' || coalesce(pg_temp.estado('rq9d', 1), '?'));
end $$;
reset role;

-- Lo pedido antes del primer metrado del código no se mide -----------------------------------------
-- El RQ9E se registró hace una hora para CHK_457_U7, que no tenía metrado; Diseño
-- carga ahora su primer material. El RQ9E no se mide; el RQ9F, pedido después, sí.
do $$
declare v uuid := gen_random_uuid();
begin
  insert into public.requerimientos (id, numero, area_id, codigo_interno, justificacion, creado_por, con_metrado, creado_en)
  values (v, 'RQ-CHK457-9E', current_setting('prueba.area_mtz')::uuid, 'CHK_457_U7',
          'Faros pedidos antes de que Diseño cargara el metrado', current_setting('prueba.requerimientos')::uuid, true, now() - interval '1 hour');
  insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id)
  select v, 1, m.descripcion, 4, m.unidad_medida_id, m.categoria_id, m.id from public.materiales m where m.codigo = 'CHK457-FAR';
  perform set_config('prueba.rq9e', v::text, true);
end $$;
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U7', pg_temp.id('far'), 2, null, 'Faros del plano eléctrico');
end $$;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('rq9f'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U7',
    'Un faro más para la unidad', null, jsonb_build_array(pg_temp.linea('far', 1)));
  perform test.afirmar(pg_temp.estado('rq9e', 1) = 'NO_APLICA', 'El RQ pedido antes del primer metrado no se mide');
  perform test.afirmar(pg_temp.estado('rq9f', 1) = 'SIN_SUSTENTO'
                       and (select pedido_antes from public.metrado_de_requerimientos(array[pg_temp.id('rq9f')]) where item = 1) = 4,
    'Pero cuenta como pedido: el RQ9F ve 4 antes y se pasa del metrado de 2');
end $$;
reset role;

-- El RQ frenado que queda libre sin el visto también le avisa a Almacén
-- (migración 20261203500000): si se anula uno anterior del mismo código o si
-- Diseño amplía el metrado. El aviso sale al confirmar la transacción; aquí se
-- adelanta con `set constraints all immediate`. Una sola vez por RQ.
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U10', pg_temp.id('pl6'), 10, null, 'Planchas del techo');
end $$;
reset role;
do $$ begin
  perform set_config('prueba.l0', gen_random_uuid()::text, true);
  perform set_config('prueba.l1', gen_random_uuid()::text, true);
  perform set_config('prueba.l2', gen_random_uuid()::text, true);
end $$;
create or replace function pg_temp.a_almacen(p_rq text, p_titulo text) returns int language sql as $$
  select count(*)::int from public.notificaciones
   where usuario_id = current_setting('prueba.almacenero')::uuid and origen_id = current_setting('prueba.' || p_rq)::uuid
     and titulo like p_titulo || '%';
$$;
grant execute on function pg_temp.a_almacen(text, text) to authenticated;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  -- L0 entra (6 de 10); L1 se pasa (6 + 6 = 12); L2 se pasa (12 + 8 = 20).
  perform public.emitir_requerimiento(pg_temp.id('l0'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U10',
    'Planchas para el techo', null, jsonb_build_array(pg_temp.linea('pl6', 6)));
  perform public.emitir_requerimiento(pg_temp.id('l1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U10',
    'Más planchas para el techo', null, jsonb_build_array(pg_temp.linea('pl6', 6)));
  perform public.emitir_requerimiento(pg_temp.id('l2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U10',
    'Planchas para el piso del techo', null, jsonb_build_array(pg_temp.linea('pl6', 8)));
end $$;
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.a_almacen('l0', 'Requerimiento por revisar: ') = 1
                    and pg_temp.a_almacen('l1', '') = 0 and pg_temp.a_almacen('l2', '') = 0,
                    'L0 entra y le llegó «por revisar»; L1 y L2 se pasan y no le llegó nada');
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.anular_requerimiento(pg_temp.id('l0'), 'Se pidió para otro techo, no para esta unidad');
  perform test.afirmar(pg_temp.estado('l1', 1) = 'EN_METRADO' and pg_temp.estado('l2', 1) = 'SIN_SUSTENTO',
                       'Anulado L0, L1 entra en el metrado (6 de 10) y L2 todavía se pasa (6 + 8 = 14)');
end $$;
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.a_almacen('l1', 'Ya puedes revisar: ') = 1 and pg_temp.a_almacen('l1', 'Requerimiento por revisar: ') = 0
                    and pg_temp.a_almacen('l2', '') = 0,
                    'Al anular L0, a Almacén le llegó «Ya puedes revisar» de L1, y de L2 nada');
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(
    (select c.id from public.codigo_materiales c where c.codigo_interno = 'CHK_457_U10' and c.material_id = pg_temp.id('pl6') and c.quitado_en is null),
    'CHK_457_U10', pg_temp.id('pl6'), 15, null, 'Planchas del techo, con el refuerzo');
  perform test.afirmar(pg_temp.estado('l2', 1) = 'EN_METRADO', 'Con 15 en el metrado, L2 ya entra (6 + 8 = 14)');
end $$;
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.a_almacen('l2', 'Ya puedes revisar: ') = 1 and pg_temp.a_almacen('l1', 'Ya puedes revisar: ') = 1,
                    'Diseño amplía el metrado: a Almacén le llegó «Ya puedes revisar» de L2, y el de L1 no se repitió');
select pg_temp.como('almacenero');
set local role authenticated;
do $$ begin
  perform public.rq_revisar_stock(pg_temp.id('l2'),
    '[{"item": 1, "en_stock": 8}]', null);
  perform test.afirmar((select estado from public.requerimientos where id = pg_temp.id('l2')) = 'LISTO_EN_ALMACEN',
                       'Y Almacén revisa L2 sin esperar ningún visto');
end $$;
reset role;
-- Validar el pedido de un área que entra en el metrado le manda a Almacén
-- «por revisar», y nada más, aunque los disparadores corran en el acto.
do $$ begin perform set_config('prueba.l3', gen_random_uuid()::text, true); end $$;
select pg_temp.como('sup_mtz');
set local role authenticated;
do $$ begin
  -- 6 + 8 + 1 = 15 de 15: entra justo.
  perform public.emitir_requerimiento(pg_temp.id('l3'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U10',
    'Una plancha para el remate del techo', null, jsonb_build_array(pg_temp.linea('pl6', 1)));
end $$;
reset role;
set constraints all immediate;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.validar_requerimiento(pg_temp.id('l3'), null);
  perform test.afirmar(pg_temp.estado('l3', 1) = 'EN_METRADO', 'El pedido L3 entra en el metrado (15 de 15)');
end $$;
reset role;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('l3', 'Requerimiento por revisar: ') = 1 and pg_temp.a_almacen('l3', 'Ya puedes revisar: ') = 0,
                    'Validado L3, a Almacén le llegó «Requerimiento por revisar» una vez y no «Ya puedes revisar»');
-- También queda libre si un RQ anterior del mismo código se pasa a otro código
-- (F1 deja libre a F2), o si el suyo se corrige hacia abajo (F3).
do $$ begin
  perform set_config('prueba.' || x, gen_random_uuid()::text, true) from unnest(array['f1', 'f2', 'f3', 'c3', 'c4']) x;
end $$;
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_457_U11', pg_temp.id('pla'), 10, null, 'Planchas del piso');
  perform public.guardar_material_codigo(null, 'CHK_457_U12', pg_temp.id('pla'), 10, null, 'Planchas del piso');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  -- F1 entra (8 de 10); F2 se pasa (8 + 5 = 13); F3 se pasa solo (12 de 10).
  perform public.emitir_requerimiento(pg_temp.id('f1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U11',
    'Planchas para el piso', null, jsonb_build_array(pg_temp.linea('pla', 8)));
  perform public.emitir_requerimiento(pg_temp.id('f2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U11',
    'Más planchas para el piso', null, jsonb_build_array(pg_temp.linea('pla', 5)));
  perform public.emitir_requerimiento(pg_temp.id('f3'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U12',
    'Planchas para el piso de la otra unidad', null, jsonb_build_array(pg_temp.linea('pla', 12)));
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('f1', 'Requerimiento por revisar: ') = 1
                    and pg_temp.a_almacen('f2', '') = 0 and pg_temp.a_almacen('f3', '') = 0,
                    'F1 entra y le llegó «por revisar»; F2 y F3 se pasan y no le llegó nada');
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('justificantes-correccion', current_setting('prueba.f1') || '/' || current_setting('prueba.c3') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb),
 ('justificantes-correccion', current_setting('prueba.f3') || '/' || current_setting('prueba.c4') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('c3'), pg_temp.id('f1'), 'Era para la otra unidad, no para esta',
    pg_temp.id('f1') || '/' || pg_temp.id('c3') || '.pdf', 'justificante.pdf', '{"codigo_interno":"CHK_457_U13"}'::jsonb);
  perform public.corregir_requerimiento(pg_temp.id('c4'), pg_temp.id('f3'), 'Se pidió de más: son nueve',
    pg_temp.id('f3') || '/' || pg_temp.id('c4') || '.pdf', 'justificante.pdf', '{"lineas":[{"item":1,"cantidad":9}]}'::jsonb);
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('f2', 'Ya puedes revisar: ') = 1,
                    'F1 pasó a otro código: a Almacén le llegó «Ya puedes revisar» de F2');
select test.afirmar(pg_temp.a_almacen('f3', 'Ya puedes revisar: ') = 1,
                    'F3 se corrigió a 9 de 10: a Almacén le llegó «Ya puedes revisar»');
-- «Requerimiento corregido» y «anulado» le llegan a Almacén solo del RQ que ya
-- le había llegado (migración 20261203700000).
select test.afirmar(pg_temp.a_almacen('f1', 'Requerimiento corregido: ') = 1 and pg_temp.a_almacen('l0', 'Requerimiento anulado: ') = 1,
                    'F1 y L0 ya le habían llegado: a Almacén le llegó «Requerimiento corregido» de F1 y «anulado» de L0');
select test.afirmar(pg_temp.a_almacen('f3', 'Requerimiento corregido: ') = 0,
                    'F3 nunca le había llegado: al corregirse, solo «Ya puedes revisar», sin «Requerimiento corregido»');
-- G1 se pasa (9 + 5 = 14 de 10): se corrige sin dejar de pasarse y después se anula.
do $$ begin
  perform set_config('prueba.' || x, gen_random_uuid()::text, true) from unnest(array['g1', 'c5']) x;
end $$;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('g1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U12',
    'Planchas para el refuerzo del piso', null, jsonb_build_array(pg_temp.linea('pla', 5)));
end $$;
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('justificantes-correccion', current_setting('prueba.g1') || '/' || current_setting('prueba.c5') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('c5'), pg_temp.id('g1'), 'Se aclara para qué parte del piso es',
    pg_temp.id('g1') || '/' || pg_temp.id('c5') || '.pdf', 'justificante.pdf',
    '{"justificacion":"Planchas para el refuerzo del piso, lado del conductor"}'::jsonb);
  perform test.afirmar(pg_temp.estado('g1', 1) = 'SIN_SUSTENTO', 'G1 corregido sigue pasándose del metrado (9 + 5 = 14 de 10)');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('g1', '') = 0,
                    'G1 sigue frenado: a Almacén no le llegó «Requerimiento corregido» ni ningún otro aviso');
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.anular_requerimiento(pg_temp.id('g1'), 'Ya no hace falta el refuerzo del piso');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('g1', '') = 0,
                    'G1 se anuló sin haberle llegado nunca: a Almacén no le llegó «Requerimiento anulado»');
-- Desde la 20261203800000 tampoco a Logística: nunca le llegó ni se pudo comprar.
select test.afirmar((select count(*) from public.notificaciones
                      where origen_id = current_setting('prueba.g1')::uuid and titulo like 'Requerimiento anulado: %') = 0,
                    'G1 anulado mientras esperaba el visto: «Requerimiento anulado» no le llegó a nadie, tampoco a Logística');
-- El RQ que Almacén ya recibió le sigue avisando aunque la corrección lo haga
-- pasarse del metrado: L1 (con su «Ya puedes revisar») sube de 6 a 16 de 15.
do $$ begin perform set_config('prueba.c6', gen_random_uuid()::text, true); end $$;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('justificantes-correccion', current_setting('prueba.l1') || '/' || current_setting('prueba.c6') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('c6'), pg_temp.id('l1'), 'El techo lleva diez planchas más por el refuerzo',
    pg_temp.id('l1') || '/' || pg_temp.id('c6') || '.pdf', 'justificante.pdf', '{"lineas":[{"item":1,"cantidad":16}]}'::jsonb);
  perform test.afirmar(pg_temp.estado('l1', 1) = 'SIN_SUSTENTO', 'L1 corregido a 16 se pasa del metrado de 15');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('l1', 'Requerimiento corregido: ') = 1,
                    'L1 ya le había llegado: a Almacén le llegó «Requerimiento corregido» aunque ahora se pase del metrado');
-- Un RQ pudo quedar libre sin aviso: el faro (accesorio, fuera del metrado)
-- pasó a consumibles y dejó de medirse. Desde la 20261203800000 eso avisa (check
-- 545); aquí se reproduce el RQ que quedó así antes, con el cambio de categoría
-- sin disparadores. Al corregirlo, Almacén recibe «Ya puedes revisar» y no
-- «corregido»; al anular otro igual, sí recibe «anulado», porque ya lo ve en
-- Atención.
do $$ begin
  perform set_config('prueba.' || x, gen_random_uuid()::text, true) from unnest(array['h1', 'h2', 'c7']) x;
end $$;
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('h1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U12',
    'Faros para la unidad', null, jsonb_build_array(pg_temp.linea('far', 2)));
  perform public.emitir_requerimiento(pg_temp.id('h2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_457_U12',
    'Faros de repuesto para la unidad', null, jsonb_build_array(pg_temp.linea('far', 1)));
  perform test.afirmar(pg_temp.estado('h1', 1) = 'SIN_SUSTENTO' and pg_temp.estado('h2', 1) = 'SIN_SUSTENTO',
                       'H1 y H2 piden un faro que no está en el metrado: se pasan');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
set local session_replication_role = replica;
update public.materiales
   set categoria_id = (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1)
 where id = current_setting('prueba.far')::uuid;
set local session_replication_role = origin;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.estado('h1', 1) = 'NO_APLICA' and pg_temp.a_almacen('h1', '') = 0 and pg_temp.a_almacen('h2', '') = 0,
                    'El faro pasa a consumibles: H1 y H2 quedan libres sin ningún aviso a Almacén');
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('justificantes-correccion', current_setting('prueba.h1') || '/' || current_setting('prueba.c7') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('c7'), pg_temp.id('h1'), 'Se aclara para qué lado son los faros',
    pg_temp.id('h1') || '/' || pg_temp.id('c7') || '.pdf', 'justificante.pdf', '{"justificacion":"Faros del lado del conductor"}'::jsonb);
  perform public.anular_requerimiento(pg_temp.id('h2'), 'Ya no hace falta el faro de repuesto');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a_almacen('h1', 'Ya puedes revisar: ') = 1 and pg_temp.a_almacen('h1', 'Requerimiento corregido: ') = 0,
                    'H1 corregido: a Almacén le llegó «Ya puedes revisar» una vez, y no «Requerimiento corregido»');
select test.afirmar(pg_temp.a_almacen('h2', 'Requerimiento anulado: ') = 1,
                    'H2 ya estaba libre y Almacén lo veía en Atención: le llegó «Requerimiento anulado»');

rollback;
