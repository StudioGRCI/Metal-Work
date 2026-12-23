-- Lo comprado para un RQ va en la unidad en que se pidió (migración 20270117100000).
--
--   1. El RQ pide 110 KG de un material que figura en UND por confirmar y
--      Logística lo compra sin la revisión de Almacén: la compra va en KG, la
--      unidad sigue por confirmar y Diseño sabe que su lista dice otra cosa.
--   2. Almacén lo recibe: el kardex suma 110 KG y la unidad queda confirmada en KG.
--   3. Con algo contado o pedido en la unidad de antes, la compra no sale y dice
--      por qué; con otro material sí, y pedido en la misma unidad, también.
--   4. Con la unidad ya confirmada nada cambia, ni al comprar ni en el catálogo.
--   5. La cantidad vale en la unidad que mostraba la pantalla: si Almacén confirma
--      otra con la ventana abierta, lo mismo reenviado no sale. En la directa y en
--      la de un área, igual. El reintento de la que ya salió devuelve la misma.
--   6. Una orden viva cuenta en la unidad del material: Diseño no la cambia por
--      debajo, aunque el RQ que atiende lo haya pedido en otra.
--   7. Lo abierto del material dice su unidad: el RQ, la que pidió; la orden, la
--      del material.
--   8. Nadie llama las internas.
--
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;
create function pg_temp.unidad(p text) returns text language sql as $$
  select u.codigo || case when m.unidad_pendiente then ' por confirmar' else '' end
    from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.id = pg_temp.id(p) $$;
create function pg_temp.pedir(p_rq text, p_lineas text[]) returns void language plpgsql as $$
begin
  perform pg_temp.como('req');
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('mtz'), 'CHK663_SR_1', 'Armado de la tolva de prueba 663', null,
    (select jsonb_agg(jsonb_build_object('material_id', pg_temp.id(split_part(x, ':', 1)), 'cantidad', split_part(x, ':', 2)::numeric,
                                         'unidad_medida_id', pg_temp.id(split_part(x, ':', 3))) order by n)
       from unnest(p_lineas) with ordinality t(x, n)));
  -- Diez días atrás: su espera por Almacén ya pasó, y Logística puede seguir con un motivo (regla 17).
  set local session_replication_role = replica;
  update public.requerimientos set creado_en = now() - interval '10 days' where id = pg_temp.id(p_rq);
  set local session_replication_role = origin;
end $$;
-- `p_leida`: la unidad que la pantalla mostraba junto a la cantidad; sin ella, la línea no la trae.
create function pg_temp.comprar(p_oc text, p_rqs text[], p_material text, p_cantidad numeric, p_leida text default null) returns uuid language plpgsql as $$
declare v text;
begin
  foreach v in array p_rqs loop
    perform public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id(v), 'El proveedor cierra hoy y no llega');
  end loop;
  return public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 6,
      'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id in (select pg_temp.id(x) from unnest(p_rqs) x)))
      || case when p_leida is null then '{}' else jsonb_build_object('unidad', nullif(p_leida, 'ninguna')) end),
    pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false);
end $$;

do $$
declare v text; v_id uuid; v_cat uuid;
begin
  foreach v in array array['ALMACENERO:alm:ALM', 'DISENO:dis:DIS', 'COMPRADOR:log:LOG', 'GERENTE:ger:GGE', 'REQUERIMIENTOS:req:REQ', 'RECURSOS_HUMANOS:rh:RRH'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.663@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 663', split_part(v, ':', 2) || '.663@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.kg', (select id::text from public.unidades_medida where codigo = 'KG'), true);
  perform set_config('prueba.mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1;
  -- Los «p_…», en UND por confirmar; «fijo» y «otro», en UND confirmada.
  foreach v in array array['p_kg', 'p_contado', 'p_dos', 'p_und', 'p_abierta', 'fijo', 'otro'] loop
    v_id := gen_random_uuid();
    perform set_config('prueba.' || v, v_id::text, true);
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
    values (v_id, 'CHK663-' || upper(v), 'Material ' || v || ' del check 663', v_cat, pg_temp.id('und'), v like 'p\_%');
  end loop;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000663' || d, 'PROVEEDOR DE PRUEBA 663', 'Av. Argentina 663, Lima', '999 663 663' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000663' || d) limit 1
  returning id into v_id;
  perform set_config('prueba.proveedor', v_id::text, true);
  foreach v in array array['rq_kg', 'rq_contado', 'rq_dos_kg', 'rq_dos_und', 'rq_und', 'rq_fijo', 'rq_abierta',
                           'oc_kg', 'oc_contado', 'oc_dos', 'oc_und', 'oc_fijo', 'oc_abierta', 'oc_directa', 'oc_area', 'conteo', 'ingreso', 'mov'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por)
values ('CHK663_SR_2', pg_temp.id('p_kg'), 20, pg_temp.id('dis'));

-- El conteo de Almacén que no confirma la unidad (el de «Inventario por familia») deja 5 UND.
select pg_temp.como('alm');
set local role authenticated;
select public.registrar_conteo_almacen(pg_temp.id('conteo'), pg_temp.id('p_contado'), 5, 'Conteo del check 663');
reset role;
select test.afirmar(pg_temp.unidad('p_contado') = 'UND por confirmar', '0. contado, sigue en UND por confirmar');

select pg_temp.pedir('rq_kg', array['p_kg:110:kg']);
select pg_temp.pedir('rq_contado', array['p_contado:3:kg']);
select pg_temp.pedir('rq_dos_kg', array['p_dos:4:kg']);
select pg_temp.pedir('rq_dos_und', array['p_dos:2:und']);
select pg_temp.pedir('rq_und', array['p_und:7:und']);
select pg_temp.pedir('rq_fijo', array['fijo:6:und']);
select pg_temp.pedir('rq_abierta', array['p_abierta:110:kg']);

-- ============================================ 1. La compra va en lo que se pidió
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'COMPRADOR' and not public.es_admin(), '1. compra la cuenta de Logística, no el administrador');
select test.afirmar(pg_temp.comprar('oc_kg', array['rq_kg'], 'p_kg', 110, 'KG') = pg_temp.id('oc_kg'), '1. Logística compra el RQ que Almacén no revisó');
reset role;
select test.afirmar(pg_temp.unidad('p_kg') = 'KG por confirmar',
  '1. pedido en KG, se compra en KG, y Almacén la confirma al recibirlo (quedó ' || pg_temp.unidad('p_kg') || ')');
select test.afirmar(
  (select e.estado = 'ABIERTO' and e.permiso_que_debe = 'almacen.recibir' from public.pendientes_entre_areas e
    where e.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and e.documento_id = pg_temp.id('p_kg')),
  '1. el pendiente de Almacén sigue abierto');
select test.afirmar(
  (select count(*) = 1 and bool_and(n.titulo = 'Revisa una cantidad: «Material p_kg del check 663» va en KG'
                                    and n.cuerpo like 'Logística la compra en KG, como la pidió el RQ-%, y figuraba en UND. Está en la lista de materiales de CHK663_SR_2: revisa si la cantidad sigue bien.'
                                    and n.ruta = '/diseno/codigo?vista=materiales&codigo=CHK663_SR_2')
     from public.notificaciones n where n.usuario_id = pg_temp.id('dis') and n.origen_id = pg_temp.id('p_kg')),
  '1. Diseño sabe que su lista lo tenía en UND');

-- ============================================ 2. Recibirla la confirma en esa unidad
set constraints all immediate;
select pg_temp.como('ger');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc_kg'));
reset role;
select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(
  (select bool_and(unidad = 'KG' and pendiente = 110) from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc_kg')),
  '2. Almacén la espera en KG');
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc_kg'), 'El proveedor lo trajo a la planta');
select public.registrar_recepcion_material(pg_temp.id('mov'),
  (select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc_kg')), 110, 'GR T001-663');
select test.afirmar(
  (select unidad_medida = 'KG' and entrada = 110 and saldo = 110 from public.v_kardex_almacen where id = pg_temp.id('mov')),
  '2. el kardex suma 110 KG, no 110 UND');
reset role;
select test.afirmar(pg_temp.unidad('p_kg') = 'KG', '2. recibirla la confirma en KG');
select test.afirmar(
  (select e.estado = 'CERRADO' and e.cerrado_por = pg_temp.id('alm') from public.pendientes_entre_areas e
    where e.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and e.documento_id = pg_temp.id('p_kg')),
  '2. y cierra el pendiente de Almacén');

-- ============================================ 3. Lo que ya está en la otra unidad no se lee en esta
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.comprar('oc_contado', array['rq_contado'], 'p_contado', 3) $$,
  '3. con 5 UND contadas no se compra en KG', 'sigue en UND: hay 5 UND en el almacén. Elige otro material o pide a Almacén');
select test.debe_fallar($$ select pg_temp.comprar('oc_dos', array['rq_dos_kg'], 'p_dos', 4) $$,
  '3. ni con otro RQ que lo pide en UND', 'se pidió en KG y «Material p_dos del check 663» (CHK663-P_DOS) sigue en UND: está pedido en RQ-');
select test.debe_fallar($$ select pg_temp.comprar('oc_dos', array['rq_dos_kg'], 'p_dos', 4) $$,
  '3. y dice quién lo resuelve', 'Elige otro material o espera a que Almacén atienda ese pedido: ahí queda en qué se cuenta.');
select test.debe_fallar($$ select pg_temp.comprar('oc_dos', array['rq_dos_kg', 'rq_dos_und'], 'p_dos', 6) $$,
  '3. ni juntando los dos en una misma línea: 4 KG y 2 UND no son 6 de nada', 'se pidió en KG y en UND, y su unidad está por confirmar: pide a Almacén que confirme en qué se cuenta, o deja en la orden solo lo pedido en UND.');
select test.afirmar(pg_temp.comprar('oc_contado', array['rq_contado'], 'otro', 3) = pg_temp.id('oc_contado'), '3. con otro material, sí');
select test.afirmar(pg_temp.comprar('oc_und', array['rq_und'], 'p_und', 7) = pg_temp.id('oc_und'), '3. y pedido en su misma unidad, también');
reset role;
select test.afirmar(pg_temp.unidad('p_contado') = 'UND por confirmar' and pg_temp.unidad('p_dos') = 'UND por confirmar'
                    and pg_temp.unidad('p_und') = 'UND por confirmar', '3. lo rechazado y lo que va igual no tocan la unidad');

-- ============================================ 4. Con la unidad confirmada, como siempre
select test.afirmar(pg_temp.unidad('otro') = 'UND', '4. el material elegido para un insumo en KG se sigue contando en UND');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(pg_temp.comprar('oc_fijo', array['rq_fijo'], 'fijo', 6) = pg_temp.id('oc_fijo'), '4. y el de siempre se compra igual');

-- ============================================ 5. La cantidad vale en la unidad que se leía
reset role;
-- Logística abrió la orden leyendo «110 KG»; mientras, Almacén ingresa el material contado en UND.
select pg_temp.como('alm');
set local role authenticated;
select public.registrar_ingreso_con_unidad(p_id => pg_temp.id('ingreso'), p_material => pg_temp.id('p_abierta'), p_unidad => pg_temp.id('und'),
  p_cantidad => 5, p_origen => 'SALDO_INICIAL', p_documento => 'Inventario del check 663', p_precio => null, p_moneda => 'PEN');
reset role;
select test.afirmar(pg_temp.unidad('p_abierta') = 'UND', '5. Almacén la confirma en UND con la ventana de Logística abierta');
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.comprar('oc_abierta', array['rq_abierta'], 'p_abierta', 110, 'KG') $$,
  '5. los 110 KG de la pantalla no salen como 110 UND',
  'La orden no salió: «Material p_abierta del check 663» (CHK663-P_ABIERTA) se cuenta en UND y aquí la cantidad estaba en KG. Escribe otra vez la cantidad y el precio.');
select test.debe_fallar($$ select pg_temp.comprar('oc_abierta', array['rq_abierta'], 'p_abierta', 110, 'ninguna') $$,
  '5. ni la que se escribió sin leer ninguna', '(CHK663-P_ABIERTA) se cuenta en UND. Escribe otra vez la cantidad y el precio.');
select test.afirmar(pg_temp.comprar('oc_abierta', array['rq_abierta'], 'p_abierta', 12, 'UND') = pg_temp.id('oc_abierta'), '5. escrita en UND, sale');
-- La directa que se abrió leyendo UND, cuando ya se compró en KG para un RQ.
create function pg_temp.directa(p_unidad text) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id('oc_directa'), pg_temp.id('proveedor'), null, 'Reposición del check 663',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('p_kg'), 'cantidad', 5, 'precio', 6, 'unidad', p_unidad)),
    null, 'CONTADO', 0, 'PEN', false, 'PLANTA') $$;
select test.debe_fallar($$ select pg_temp.directa('UND') $$, '5. la directa abierta en UND tampoco sale en KG',
  '(CHK663-P_KG) se cuenta en KG y aquí la cantidad estaba en UND.');
select test.afirmar(not exists (select 1 from public.ordenes_compra_materiales where id = pg_temp.id('oc_directa')), '5. y no deja ninguna orden');
select test.afirmar(pg_temp.directa('KG') = pg_temp.id('oc_directa') and pg_temp.directa('KG') = pg_temp.id('oc_directa'),
  '5. en KG sí, y el reintento devuelve la misma');
select test.afirmar(pg_temp.comprar('oc_kg', array['rq_kg'], 'p_kg', 110, 'UND') = pg_temp.id('oc_kg'),
  '5. y el de la orden que ya salió no dice que no salió');
reset role;
select pg_temp.como('rh');
set local role authenticated;
create function pg_temp.del_area(p_unidad text) returns uuid language sql as $$
  select public.emitir_compra_del_area(pg_temp.id('oc_area'), pg_temp.id('proveedor'), null, 'Para la oficina, check 663',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('fijo'), 'cantidad', 5, 'precio', 6, 'unidad', p_unidad)),
    null, 'CONTADO', 0, 'PEN', false, 'OFICINA') $$;
select test.debe_fallar($$ select pg_temp.del_area('KG') $$, '5. la de un área tampoco sale en otra unidad',
  '(CHK663-FIJO) se cuenta en UND y aquí la cantidad estaba en KG.');
select test.debe_fallar($$ select public.emitir_compra_del_area(pg_temp.id('oc_area'), pg_temp.id('proveedor'), null, 'Para la oficina, check 663',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('fijo'), 'cantidad', 5, 'precio', 6, 'unidad', 'KG'),
                      jsonb_build_object('material_id', pg_temp.id('otro'), 'cantidad', 5, 'precio', 6, 'unidad', 'M')),
    null, 'CONTADO', 0, 'PEN', false, 'OFICINA') $$, '5. y si cambiaron varios, los nombra a todos',
  '(CHK663-FIJO) se cuenta en UND y aquí la cantidad estaba en KG; «Material otro del check 663» (CHK663-OTRO) se cuenta en UND y aquí la cantidad estaba en M. Escribe');
select test.afirmar(pg_temp.del_area('UND') = pg_temp.id('oc_area'), '5. y en la suya, sí');
reset role;

-- ============================================ 6. La orden viva cuenta en la unidad del material
-- «oc_contado» compra 3 UND de «otro» para un insumo pedido en KG.
select pg_temp.como('dis');
set local role authenticated;
select test.debe_fallar($$ update public.materiales set unidad_medida_id = pg_temp.id('kg') where id = pg_temp.id('otro') $$,
  '6. Diseño no la pasa a KG con una orden de 3 UND en camino', 'está pedido en OC-');
reset role;
select test.afirmar(pg_temp.unidad('otro') = 'UND', '6. y la orden se sigue leyendo en UND');

-- ============================================ 7. Lo abierto dice su unidad
select pg_temp.como('ger');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc_contado'));
reset role;
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(
  (select array_agg(cantidad::float8 || ' ' || unidad order by unidad) = array['4 KG', '2 UND'] and bool_and(tipo = 'REQUERIMIENTO')
     from public.abiertos_del_material(array[pg_temp.id('p_dos')])),
  '7. a Logística cada RQ le dice la unidad en que se pidió, no la que figura en el catálogo');
select test.afirmar(
  (select count(*) = 1 and bool_and(tipo = 'ORDEN_COMPRA' and cantidad = 3 and unidad = 'UND')
     from public.abiertos_del_material(array[pg_temp.id('otro')])),
  '7. y la orden, la del material, aunque el RQ lo pidiera en KG');

-- ============================================ 8. Nadie llama las internas
select test.debe_fallar(format('select public.avisar_a_diseno_de_la_unidad(%L, %L, %L)', pg_temp.id('p_dos'), pg_temp.id('kg'), 'x'),
  '8. Logística no llama la que avisa a Diseño', 'permission denied');
select test.debe_fallar(format('select public.poner_unidad_del_material(%L, %L)', pg_temp.id('p_dos'), pg_temp.id('kg')),
  '8. ni la que escribe la unidad', 'permission denied');
select test.debe_fallar($$ select public.exigir_la_unidad_de_la_pantalla('[]') $$, '8. ni la que revisa la unidad de la pantalla', 'permission denied');
reset role;

rollback;
