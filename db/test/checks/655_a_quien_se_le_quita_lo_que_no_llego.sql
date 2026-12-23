-- Lo que vuelve al proveedor sin reposición, o ya no llega, se le quita a quien de
-- verdad le falta (migración 20270122100000, supervisión del 23/12/2026). Una OC con
-- dos RQ de Maestranza: A pide 2 y se le entregan, B pide 3 y los tiene listos en
-- Almacén. El taller regresa los 2 de A.
--   1. Vuelven al proveedor, que no los repone: B sigue listo, con sus 3 y su
--      compra entera; no se compra nada, y a quien pidió A se le dice.
--   2. Si el proveedor los repone, B tampoco deja de estar listo.
--   3. Si vuelven 3, uno sí era de B: se compra ese, y solo ese.
--   4. Si lo que no llega son los 3 de B, los 2 que A regresó son suyos: se compra
--      1, y a quien pidió A no se le dice que le faltó.
--   5. Lo que A no regresó, aunque se entregara con faltante, se avisa como antes; si
--      además regresó algo, se avisa solo lo que nunca tuvo.
--   6. Si los 2 que A regresó ya salieron para otro, B no los tiene: se compran.
--   7. Si A los regresó antes de que Almacén lo marcara entregado, se le quitan a A.
--   8. Cada devolución avisa lo suyo: ni repite lo de antes ni le cuenta a A lo de B.
--   9. B se entregó con faltante: lo que no llega es de B, y A sigue listo con lo suyo.
--  10. Almacén completó a B de su stock: lo que no llega ya no le falta.
--  11. Diseño lee lo comprado de cada código sin quitarle a uno lo que no le llegó al otro.
--  12. Al RQ de cien insumos también le vuelve a «por comprar» lo que no llegó.
--  13. Lo que A regresó y volvió a recoger no cuenta: si uno nunca llegó, se le dice.
--  14. Lo que se compró otra vez en otra OC no pierde su turno por lo que pasó con la primera.
--  15. Lo que A regresó y sigue en el almacén es suyo, esté o no marcado listo.
--  16. Dos insumos del mismo RQ en una línea de OC: el aviso dice lo de los dos.
--  17. Lo que se entregó, se regresó y volvió al proveedor, Diseño lo lee como comprado.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'SUPERVISOR:MTZ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'DISENO:DIS'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.655@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 655', lower(replace(v, ':', '.')) || '.655@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select 'CHK655', 'Válvula de prueba 655',
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo) values ('CHK-655', 'CAMION', 'Volvo', 'CHK655_A', true),
    ('CHK-656', 'CAMION', 'Volvo', 'CHK655_B', true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000655' || d, 'PROVEEDOR DE PRUEBA 655', 'Av. Argentina 655, Lima', '999 655 655' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000655' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['a', 'b', 'c', 'oc', 'oc2', 'ing', 'ing2', 'sal', 'sal2', 'reg', 'dev', 'dev2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  -- La foto de cada salida, ya subida por Almacén.
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  select 'evidencias-almacen', current_setting('prueba.almacenero') || '/' || current_setting('prueba.' || x) || '.jpg',
         current_setting('prueba.almacenero')::uuid, current_setting('prueba.almacenero'), '{"mimetype": "image/jpeg", "size": 2048}'
    from unnest(array['sal', 'sal2']) x;
  perform set_config('prueba.area', (select id::text from public.areas where codigo = 'MTZ'), true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create or replace function pg_temp.pide(p_rq text, p_cantidad numeric, p_codigo text default 'CHK655_A') returns uuid language sql as $$
  select public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area'), p_codigo, 'Válvulas para la prueba 655', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', p_cantidad)));
$$;
-- La línea de la OC, y la del RQ que nació de lo que pidió (la partida es otra).
create or replace function pg_temp.detalle() returns uuid language sql as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc');
$$;
create or replace function pg_temp.recibe(p_cantidad numeric) returns void language sql as $$
  select public.validar_ingresos_compra(pg_temp.id('oc'), (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', i.id, 'movimiento_id', pg_temp.id('ing'), 'cantidad', p_cantidad, 'observacion', case when p_cantidad < i.cantidad then 'Llegaron ' || p_cantidad end)))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id('oc')), 'T001-655');
$$;
-- Cómo está el RQ: su estado, y de cada insumo lo pedido, lo llegado y si espera compra.
create or replace function pg_temp.esta(p_rq text) returns text language sql security definer as $$
  select r.estado || ' ' || string_agg(l.cantidad::numeric(12, 0) || '/' || coalesce(x.llegado::numeric(12, 0)::text, '-')
           || case when l.orden_compra_detalle_id is null then ' por comprar' else '' end, ', ' order by l.item)
    from public.requerimientos r
    join public.requerimiento_lineas l on l.requerimiento_id = r.id
    left join lateral (select y.llegado from public.llegado_de_la_linea_de_compra(l.orden_compra_detalle_id,
                                                (select k.neto from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k)) y
                        where y.linea_id = l.id) x on true
   where r.id = pg_temp.id(p_rq) group by r.estado;
$$;
create or replace function pg_temp.separado(p_rq text) returns numeric language sql security definer as $$
  select coalesce(sum(s.cantidad), 0) from public.separado_de_cada_linea(array[pg_temp.id('mat')]) s
    join public.requerimiento_lineas l on l.id = s.linea where l.requerimiento_id = pg_temp.id(p_rq);
$$;
create or replace function pg_temp.avisos(p_rq text, p_titulo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones where usuario_id = pg_temp.id('requerimientos') and origen_id = pg_temp.id(p_rq) and titulo like p_titulo || ': %';
$$;
create or replace function pg_temp.devuelve(p_cantidad numeric, p_repone boolean, p_dev text default 'dev') returns uuid language sql as $$
  select public.devolver_al_proveedor(pg_temp.id(p_dev), pg_temp.id('ing'), p_cantidad, 'GR-655-1', 'Llegaron con el asiento rayado', p_repone);
$$;
-- Sale para el insumo de un RQ o, sin RQ, para la unidad.
create or replace function pg_temp.sale(p_sal text, p_rq text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_salida_material(pg_temp.id(p_sal), pg_temp.id('mat'), p_cantidad, null, case when p_rq is null then 'CHK655_A' end, 'Salida de prueba 655',
    'Operario 655', current_setting('prueba.almacenero') || '/' || current_setting('prueba.' || p_sal) || '.jpg',
    case when p_rq is not null then (select l.id from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id(p_rq) and l.item = 1) end);
$$;
create or replace function pg_temp.lo_ultimo(p_rq text, p_titulo text) returns text language sql security definer as $$
  select cuerpo from public.notificaciones where usuario_id = pg_temp.id('requerimientos') and origen_id = pg_temp.id(p_rq) and titulo like p_titulo || ': %'
   order by creado_en desc limit 1;
$$;
-- Lo de antes, de hace una hora: en la misma transacción un aviso no se repite, y lo que sale y
-- vuelve queda con la misma hora, que en el taller no pasa.
create or replace function pg_temp.pasa_una_hora() returns void language plpgsql security definer as $$
begin
  update public.notificaciones set creado_en = creado_en - interval '1 hour' where origen_id in (pg_temp.id('a'), pg_temp.id('b'));
  perform set_config('session_replication_role', 'replica', true);
  update public.movimientos_materiales set registrado_en = registrado_en - interval '1 hour', cargado_en = cargado_en - interval '1 hour' where material_id = pg_temp.id('mat');
  update public.requerimiento_lineas set atendida_en = atendida_en - interval '1 hour' where requerimiento_id in (pg_temp.id('a'), pg_temp.id('b'));
  perform set_config('session_replication_role', 'origin', true);
end $$;

-- Almacén no tiene nada, Logística compra el material en una sola línea de OC para todos los RQ que
-- lo piden, Gerencia la aprueba y el conductor la deja en Almacén.
create or replace function pg_temp.compra_y_deja(p_cantidad numeric, p_todos boolean default false) returns void language plpgsql as $$
declare v_insumos jsonb;
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.rq_revisar_stock(r.id, (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', 0)) from public.requerimiento_lineas l where l.requerimiento_id = r.id), null)
     from public.requerimientos r where r.id in (pg_temp.id('a'), pg_temp.id('b'))
      and exists (select 1 from public.requerimiento_lineas l where l.requerimiento_id = r.id and l.stock_revisado_en is null);
  reset role;
  select jsonb_agg(l.id order by r.numero) into v_insumos from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id where r.id in (pg_temp.id('a'), pg_temp.id('b')) and l.orden_compra_detalle_id is null and (p_todos or l.material_id = pg_temp.id('mat'));
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.emitir_compra_de_requerimientos(pg_temp.id('oc'),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', p_cantidad, 'precio', 40, 'insumos', v_insumos)),
    pg_temp.id('proveedor'), 'COT-655-' || left(current_setting('prueba.oc'), 8), null, 'CONTADO', 0, 'PEN', true);
  set constraints all immediate;
  set constraints all deferred;
  perform pg_temp.como('gerente');
  perform public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc') and c.aprobacion = 'POR_APROBAR';
  perform pg_temp.como('comprador');
  perform public.programar_recojo(pg_temp.id('oc'), 25, null);
  perform pg_temp.como('conductor');
  perform public.marcar_compra_recogida(pg_temp.id('oc'));
  perform public.marcar_compra_dejada_almacen(pg_temp.id('oc'));
  reset role;
end $$;

-- Llegan los 5: A recibe sus 2 y se cierra, B queda listo, y el taller regresa los 2 de A.
create or replace function pg_temp.llegan_y_a_los_regresa() returns void language plpgsql as $$
begin
  perform pg_temp.recibe(5);
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(x), null) from unnest(array['a', 'b']) x;
  perform pg_temp.sale('sal', 'a', 2);
  perform public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', null);
  perform public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
end $$;

savepoint antes_de_pedir;
-- Requerimientos pide 2 (A) y 3 (B).
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 2);
select pg_temp.pide('b', 3);
reset role;
select pg_temp.compra_y_deja(5);

savepoint por_validar;
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.llegan_y_a_los_regresa();
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/3' and pg_temp.separado('b') = 3, 'antes: los 3 de B están en Almacén, separados');
savepoint regresados;

-- ============================================ 1. El proveedor no los repone
select pg_temp.devuelve(2, false);
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/3' and pg_temp.separado('b') = 3,
  'los 2 que volvieron eran de A: B sigue listo, con sus 3 y su compra entera — ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('b', 'Por comprar otra vez') = 0 and pg_temp.avisos('b', 'Ya no está listo') = 0, 'a quien pidió B no se le dice nada');
select test.afirmar(pg_temp.avisos('a', 'Devuelto sin reponer') = 1, 'a quien pidió A, que si le hacen falta pida otro requerimiento');
rollback to regresados;

-- ============================================ 2. El proveedor los repone
select pg_temp.devuelve(2, true);
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/3' and pg_temp.avisos('b', 'Ya no está listo') = 0,
  'mientras los repone, B tampoco deja de estar listo — ' || pg_temp.esta('b'));
rollback to regresados;

-- ============================================ 3. Vuelven 3: uno era de B
select pg_temp.devuelve(3, false);
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/- por comprar', 'de B se compra solo el que era suyo — ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('b', 'Por comprar otra vez') = 1, 'y se le dice');
rollback to por_validar;

-- ============================================ 4. Los 3 de B son los que no llegan
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(2);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
select pg_temp.sale('sal', 'a', 2);
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', null);
savepoint entregado_a;
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 3/2' and pg_temp.separado('b') = 2, 'los 2 que A regresó son de B, que los espera — ' || pg_temp.esta('b'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/- por comprar', 'de los 3 que no llegan se compra 1 — ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('a', 'No llegó todo') = 0, 'y a quien pidió A no se le dice que le faltó: lo tuvo y lo regresó');
rollback to entregado_a;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 3/- por comprar', 'si A se los quedó, B compra los 3 — ' || pg_temp.esta('b'));
rollback to por_validar;

-- ============================================ 5. A se entregó con faltante
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(4);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
select pg_temp.sale('sal', 'a', 1);
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', 'Con una le alcanzó al taller');
select test.afirmar(pg_temp.esta('b') like '% 3/3', 'lo que A dejó de recoger es de B — ' || pg_temp.esta('b'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') like '% 3/3', 'el que no llega era el de A: a B no le falta nada — ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('a', 'No llegó todo') = 1, 'y se le dice a quien pidió A');
rollback to por_validar;
-- A recoge 1 de sus 2, se cierra, y ese lo regresa: el que no llega es el otro.
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(4);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
select pg_temp.sale('sal', 'a', 1);
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', 'Con una le alcanzó al taller');
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 1, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') like '% 3/3' and pg_temp.lo_ultimo('a', 'No llegó todo') like '1 UND de Válvula%', 'a quien pidió A se le dice el que nunca tuvo — '
  || coalesce(pg_temp.lo_ultimo('a', 'No llegó todo'), 'nada'));
rollback to por_validar;

-- ============================================ 6. Lo que A regresó ya salió para otro
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.llegan_y_a_los_regresa();
select pg_temp.sale('sal2', null, 2);
savepoint sin_los_de_a;
select pg_temp.devuelve(2, false);
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 1/1, 2/- por comprar' and pg_temp.separado('b') = 1 and public.saldo_registrado_material(pg_temp.id('mat')) = 1,
  'en el almacén queda 1: a B se le compran los otros 2 — ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('b', 'Por comprar otra vez') = 1 and pg_temp.avisos('b', 'Ya no está listo') = 1 and pg_temp.avisos('a', 'Devuelto sin reponer') = 0,
  'se le dice a quien pidió B, y a quien pidió A no: los suyos no son los que volvieron');
rollback to sin_los_de_a;
select pg_temp.devuelve(2, true);
select test.afirmar(pg_temp.esta('b') like 'EN_ATENCION 3/%', 'si el proveedor los repone, B los espera y no sigue listo — ' || pg_temp.esta('b'));
rollback to por_validar;

-- ============================================ 7. A regresa antes de que lo marquen entregado
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(5);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), null) from unnest(array['a', 'b']) x;
select pg_temp.sale('sal', 'a', 2);
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 2/2' and pg_temp.separado('a') = 2, 'lo que A regresó lo espera en Almacén mientras siga listo');
savepoint sin_entregar;
select pg_temp.devuelve(2, false);
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/3' and pg_temp.esta('a') = 'EN_ATENCION 2/- por comprar',
  'se le quitan a A, que los regresó, y no a B — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to sin_entregar;
select pg_temp.devuelve(2, true);
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/3' and pg_temp.esta('a') = 'EN_ATENCION 2/0',
  'y si los repone, A los espera — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to por_validar;
-- Los 3 de B ya estaban con el proveedor cuando A regresó los suyos: esos no eran de A.
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(5);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), null) from unnest(array['a', 'b']) x;
select pg_temp.sale('sal', 'a', 2);
select pg_temp.pasa_una_hora();
select pg_temp.devuelve(3, true);
select pg_temp.pasa_una_hora();
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 2/2' and pg_temp.esta('b') = 'EN_ATENCION 3/0', 'los 2 que A regresó siguen siendo de A — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
select pg_temp.pasa_una_hora();
select pg_temp.devuelve(2, true, 'dev2');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/0' and pg_temp.separado('a') = 0, 'y si también vuelven, A deja de estar listo — ' || pg_temp.esta('a'));
rollback to por_validar;

-- ============================================ 8. Cada devolución avisa lo suyo
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.llegan_y_a_los_regresa();
savepoint regresados_otra_vez;
select pg_temp.devuelve(1, false);
select test.afirmar(pg_temp.lo_ultimo('a', 'Devuelto sin reponer') like '1 UND de%', 'vuelve 1 de los de A: se le dice 1');
select pg_temp.pasa_una_hora();
select pg_temp.devuelve(1, false, 'dev2');
select test.afirmar(pg_temp.avisos('a', 'Devuelto sin reponer') = 2 and pg_temp.lo_ultimo('a', 'Devuelto sin reponer') like '1 UND de%',
  'vuelve el otro: se le dice 1, no 2 — ' || pg_temp.lo_ultimo('a', 'Devuelto sin reponer'));
rollback to regresados_otra_vez;
select pg_temp.devuelve(2, false);
select pg_temp.pasa_una_hora();
select pg_temp.devuelve(1, false, 'dev2');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/- por comprar' and pg_temp.avisos('a', 'Devuelto sin reponer') = 1,
  'vuelve 1 de B: a quien pidió A no se le repite lo suyo — ' || pg_temp.esta('b'));
rollback to por_validar;

-- ============================================ 9. El que se quedó corto ya se entregó
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(3);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), 'El área solo necesita una') from unnest(array['a', 'b']) x;
select pg_temp.sale('sal', 'b', 1);
select public.rq_entregar_con_faltante(pg_temp.id('b'), 'Lo recogió el operario 655', 'Las otras dos ya no hacen falta');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 2/2' and pg_temp.separado('a') = 2, 'A tiene sus 2: sigue listo y no se le compra nada — ' || pg_temp.esta('a'));
select test.afirmar(pg_temp.avisos('a', 'Por comprar otra vez') = 0 and pg_temp.lo_ultimo('b', 'No llegó todo') like '2 UND de%', 'a quien pidió B se le dice que no llegaron 2');
rollback to por_validar;

-- ============================================ 10. Almacén completó a B de su stock
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(4);
select public.registrar_ingreso_almacen(pg_temp.id('ing2'), pg_temp.id('mat'), 1, 'INGRESO_GENERAL', 'Vale 655 del almacén', null, 'PEN', null);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), 'El que faltó lo puso Almacén') from unnest(array['a', 'b']) x;
savepoint completado;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') = 'LISTO_EN_ALMACEN 3/2' and pg_temp.separado('b') = 3, 'B sigue listo con sus 3, 2 de la compra y 1 del almacén — ' || pg_temp.esta('b'));
reset role;
select test.afirmar((select l.cantidad_en_stock from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('b')) = 1
  and pg_temp.avisos('b', 'Por comprar otra vez') + pg_temp.avisos('b', 'Ya no está listo') + pg_temp.avisos('b', 'No llegó todo') = 0,
  'queda anotado que 1 lo puso Almacén, y a quien pidió B no se le dice nada');
rollback to completado;
-- El del almacén ya no está (lo tomó el conteo): entonces sí le falta.
reset role;
delete from public.movimientos_materiales where id = pg_temp.id('ing2');
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/- por comprar', 'si en el almacén no está, se compra — ' || pg_temp.esta('b'));
rollback to por_validar;

-- ============================================ 11. Lo comprado de cada código, para Diseño
reset role;
-- B es de otro código: se arma en su propia OC.
rollback to antes_de_pedir;
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 6);
select pg_temp.pide('b', 4, 'CHK655_B');
reset role;
select pg_temp.compra_y_deja(10);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(7);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), 'El área solo necesita una') from unnest(array['a', 'b']) x;
select pg_temp.sale('sal', 'a', 6);
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', null);
select pg_temp.sale('sal2', 'b', 1);
select public.rq_entregar_con_faltante(pg_temp.id('b'), 'Lo recogió el operario 655', 'Las otras tres ya no hacen falta');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar((select c.comprado = 6 from public.codigo_interno_materiales_comparados('CHK655_A') c where c.material_id = pg_temp.id('mat')), 'a A le llegaron sus 6: comprado 6');
select test.afirmar((select c.comprado = 1 from public.codigo_interno_materiales_comparados('CHK655_B') c where c.material_id = pg_temp.id('mat')), 'a B le llegó 1: comprado 1');

-- ============================================ 12. Un RQ de cien insumos
rollback to antes_de_pedir;
reset role;
insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
select 'CHK655-' || n, 'Insumo de prueba 655 número ' || n, m.categoria_id, m.unidad_medida_id from public.materiales m, generate_series(2, 100) n where m.id = pg_temp.id('mat');
select set_config('prueba.cien', (select jsonb_agg(jsonb_build_object('material_id', m.id, 'cantidad', 5) order by m.codigo)::text from public.materiales m where m.codigo like 'CHK655%'), true);
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('a'), 'OPERACION', pg_temp.id('area'), 'CHK655_A', 'Cien insumos para la prueba 655', null, current_setting('prueba.cien')::jsonb);
select test.debe_fallar(format('select public.emitir_requerimiento(gen_random_uuid(), ''OPERACION'', %L, ''CHK655_A'', ''Ciento uno para la prueba 655'', null, %L::jsonb)', pg_temp.id('area'),
  (current_setting('prueba.cien')::jsonb || jsonb_build_array(current_setting('prueba.cien')::jsonb -> 0))::text), 'al pedir, siguen siendo hasta cien');
reset role;
select pg_temp.compra_y_deja(5);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(3);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
reset role;
select test.afirmar((select l.cantidad = 2 and l.orden_compra_id is null and l.recompra_de is not null from public.requerimiento_lineas l
                      where l.requerimiento_id = pg_temp.id('a') and l.item = 101), 'los 2 que no llegaron son su insumo 101, por comprar');

-- ============================================ 13. Lo que A regresó y volvió a recoger
rollback to antes_de_pedir;
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 5);
reset role;
select pg_temp.compra_y_deja(5);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(4);
select pg_temp.sale('sal', 'a', 2);
select pg_temp.pasa_una_hora();
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select pg_temp.pasa_una_hora();
select pg_temp.sale('sal2', 'a', 4);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), 'El quinto todavía no llega');
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', 'Con cuatro avanza el taller');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.lo_ultimo('a', 'No llegó todo') like '1 UND de Válvula%', 'tuvo los 4 que llegaron: se le dice del quinto — ' || coalesce(pg_temp.lo_ultimo('a', 'No llegó todo'), 'nada'));

-- ============================================ 14. Lo que se compró otra vez en otra OC
rollback to antes_de_pedir;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 2);
reset role;
select pg_temp.compra_y_deja(2);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(2);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
select pg_temp.sale('sal', 'a', 2);
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select pg_temp.devuelve(2, false);
reset role;
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/- por comprar', 'los 2 de A se compran otra vez — ' || pg_temp.esta('a'));
-- La compra siguiente es de después.
select pg_temp.pasa_una_hora();
select set_config('prueba.oc', current_setting('prueba.oc2'), true), set_config('prueba.ing', current_setting('prueba.ing2'), true);
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('b', 3);
reset role;
select pg_temp.compra_y_deja(5);
savepoint otra_oc;
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(3);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/2' and pg_temp.esta('b') = 'EN_ATENCION 3/1', 'llegan 3: los primeros son de A, que pidió antes — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to otra_oc;
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(5);
select public.rq_marcar_listo_en_almacen(pg_temp.id(x), null) from unnest(array['a', 'b']) x;
select pg_temp.devuelve(1, true, 'dev2');
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 2/2' and pg_temp.esta('b') = 'EN_ATENCION 3/2', 'el que vuelve no es de A, que de esta OC no tocó nada — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));

-- ============================================ 15. Lo que A regresó y sigue en el almacén
rollback to antes_de_pedir;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 2);
select pg_temp.pide('b', 3);
reset role;
select pg_temp.compra_y_deja(5);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(2);
select pg_temp.sale('sal', 'a', 2);
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/2' and pg_temp.separado('a') = 2 and pg_temp.separado('b') = 0,
  'los 2 siguen siendo de A aunque nadie lo haya marcado listo — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/2' and pg_temp.esta('b') = 'EN_ATENCION 3/- por comprar', 'y lo que no llega es de B — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));

-- ============================================ 16. Dos insumos del mismo RQ en una línea de OC
rollback to antes_de_pedir;
reset role;
insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
select 'CHK655-2', 'Válvula de otra marca 655', m.categoria_id, m.unidad_medida_id from public.materiales m where m.id = pg_temp.id('mat');
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('a'), 'OPERACION', pg_temp.id('area'), 'CHK655_A', 'Dos insumos para la prueba 655', null,
  (select jsonb_agg(jsonb_build_object('material_id', m.id, 'cantidad', case m.codigo when 'CHK655' then 3 else 4 end) order by m.codigo) from public.materiales m where m.codigo in ('CHK655', 'CHK655-2')));
reset role;
select pg_temp.compra_y_deja(7, true);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(2);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
select test.afirmar(pg_temp.avisos('a', 'Por comprar otra vez') = 1 and pg_temp.lo_ultimo('a', 'Por comprar otra vez') like '5 UND de%',
  'llegaron 2 de 7: un aviso, que dice 5 — ' || coalesce(pg_temp.lo_ultimo('a', 'Por comprar otra vez'), 'nada'));

-- ============================================ 17. Se entregó, se regresó y volvió al proveedor
rollback to antes_de_pedir;
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.pide('a', 6);
select pg_temp.pide('b', 4, 'CHK655_B');
reset role;
select pg_temp.compra_y_deja(10);
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.recibe(7);
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
select pg_temp.sale('sal', 'a', 6);
select public.rq_entregar_con_faltante(pg_temp.id('a'), 'Lo recogió el operario 655', null);
select public.registrar_ingreso_almacen(pg_temp.id('reg'), pg_temp.id('mat'), 2, 'DEVOLUCION', 'Vale 655', null, 'PEN', pg_temp.id('sal'));
select pg_temp.devuelve(2, false);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle(), 'El proveedor ya no tiene stock');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar((select c.comprado = 4 from public.codigo_interno_materiales_comparados('CHK655_A') c where c.material_id = pg_temp.id('mat')), 'a A, sus 6 menos los 2 que volvieron al proveedor: comprado 4');
select test.afirmar((select c.comprado = 1 from public.codigo_interno_materiales_comparados('CHK655_B') c where c.material_id = pg_temp.id('mat')), 'a B, el que le llegó: comprado 1, entero');

rollback;
