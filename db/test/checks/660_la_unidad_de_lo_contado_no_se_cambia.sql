-- La unidad de un material con saldo no se cambia, y Almacén la confirma
-- (migración 20270106100000).
--
--   1. Diseño: no retira un material con saldo ni pedido, ni le cambia la unidad;
--      sí retira y corrige el que nadie usa, y vuelve a poner en uso el retirado.
--      El administrador, igual.
--   2. La unidad por confirmar: con conteos y saldo no cambia; en 0, sí. Lo
--      pedido en otra unidad la ata. Lo ya contado lo confirma Almacén, no
--      Diseño. Confirmada por error, un conteo de 0 deja corregirla. Si Almacén
--      la cambia y el material está en una lista en trabajo, Diseño recibe un aviso.
--   3. Almacén la confirma al ingresar y al contar. Contar 0 no la confirma. El
--      mismo envío otra vez no hace nada; con otra unidad, lo dice.
--   4. El material escrito a mano: es el que está en el catálogo; con varios
--      iguales, se pide elegir.
--   5. La planilla y la revisión de un RQ no cambian la unidad de lo contado ni
--      de lo que otro RQ u otra OC pide.
--   6. Quién entra: Logística y Supervisión no confirman; nadie llama las internas.
--
-- Cada paso con el rol que lo da —nunca ADMIN, salvo el que lo dice— y
-- `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;
create function pg_temp.unidad(p text) returns text language sql as $$
  select u.codigo || case when m.unidad_pendiente then ' por confirmar' else '' end
    from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.id = pg_temp.id(p) $$;
create function pg_temp.saldo(p text) returns numeric language sql as $$
  select existencia::numeric from public.v_existencias_materiales where material_id = pg_temp.id(p) $$;
create function pg_temp.contar(p_id text, p_material text, p_unidad text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_conteo_con_unidad(pg_temp.id(p_id), pg_temp.id(p_material), pg_temp.id(p_unidad), p_cantidad, 'Conteo del check 660') $$;
create function pg_temp.ingresar(p_id text, p_material text, p_unidad text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_ingreso_con_unidad(pg_temp.id(p_id), pg_temp.id(p_material), pg_temp.id(p_unidad), p_cantidad,
                                             'INGRESO_GENERAL', 'GR-660', null, 'PEN') $$;
create function pg_temp.escrito(p_id text, p_nuevo text, p_nombre text, p_unidad text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_ingreso_material_libre(pg_temp.id(p_id), pg_temp.id(p_nuevo), p_nombre, pg_temp.id(p_unidad), p_cantidad,
                                                 'INGRESO_GENERAL', 'GR-660', null, 'PEN') $$;
create function pg_temp.planilla(p_id text, p_material text, p_unidad text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_ingreso_planilla_libre(pg_temp.id(p_id), pg_temp.id(p_material), null, null, pg_temp.id(p_unidad), p_cantidad,
                                                 'INGRESO_GENERAL', 'Planilla 660', null, 'PEN', now()) $$;

insert into public.empresa (ruc, razon_social)
select '20100000046', 'PRUEBAS RQ S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid; v_cat uuid;
begin
  foreach v in array array['ALMACENERO:alm:ALM', 'DISENO:dis:DIS', 'COMPRADOR:log:LOG', 'SUPERVISOR:sup:MTZ', 'REQUERIMIENTOS:req:REQ', 'ADMIN:adm:ADM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.660@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 660', split_part(v, ':', 2) || '.660@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.kg', (select id::text from public.unidades_medida where codigo = 'KG'), true);
  perform set_config('prueba.mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1;
  -- fijo: con saldo y su unidad confirmada. libre: sin uso. pedido: en un RQ abierto.
  -- comprado: en una OC abierta. Los «p_…»: con la unidad por confirmar.
  foreach v in array array['fijo', 'libre', 'vuelto', 'pedido', 'comprado', 'p_libre', 'p_contado', 'p_ingreso', 'p_conteo', 'p_cero',
                           'p_nombre', 'p_doble1', 'p_doble2', 'p_planilla', 'p_rq', 'p_rq_ok', 'p_pedido', 'p_confirmado', 'p_dos', 'p_error', 'p_lista', 'p_lista_dis', 'p_lista_und', 'prestado'] loop
    v_id := gen_random_uuid();
    perform set_config('prueba.' || v, v_id::text, true);
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
    values (v_id, 'CHK660-' || upper(v), case when v like 'p\_doble%' then 'Perno repetido del check 660'
                                              when v = 'p_nombre' then 'Ángulo de  prueba 660' else 'Material ' || v || ' del check 660' end,
            v_cat, pg_temp.id('und'), v like 'p\_%');
  end loop;
  foreach v in array array['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i10', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'n1', 'n2', 'n3',
                           'rq1', 'rq2', 'rq3', 'rq4', 'rq5', 'rq6', 'oc1', 'l1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

-- El armazón: el saldo de `fijo`, una OC abierta de `comprado`, los `p_lista…` y
-- `p_rq` en la lista de una unidad, `prestado` con un préstamo por reponer y los RQ.
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por)
select 'CHK660_SR_2', pg_temp.id(v), 20, pg_temp.id('dis') from unnest(array['p_lista', 'p_lista_dis', 'p_lista_und', 'p_rq']) v;
set local session_replication_role = replica;
insert into public.prestamos_entre_codigos (material_id, cantidad, codigo_dueno, codigo_destino, movimiento_id, de_accesorios, motivo, registrado_por)
values (pg_temp.id('prestado'), 2, 'CHK660_SR_1', 'CHK660_SR_2', gen_random_uuid(), false, 'Préstamo de prueba del check 660', pg_temp.id('alm'));
set local session_replication_role = origin;
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
values (gen_random_uuid(), 'INGRESO', 33, pg_temp.id('alm'), pg_temp.id('fijo'), 'SALDO_INICIAL', 'QA-660', 0);
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero)
values (pg_temp.id('oc1'), 'Aceros de prueba 660', 'REF-660-1', 'DIRECTA', 'Compra directa del check 660', pg_temp.id('log'), 'OC-9660-MW');
insert into public.orden_compra_material_detalles (id, orden_compra_id, cantidad, material_id)
values (gen_random_uuid(), pg_temp.id('oc1'), 5, pg_temp.id('comprado'));

select pg_temp.como('req');
set local role authenticated;
do $$
begin
  perform public.emitir_requerimiento(pg_temp.id('rq1'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pedido'), 'cantidad', 4),
                      jsonb_build_object('material_id', pg_temp.id('p_pedido'), 'cantidad', 4, 'unidad_medida_id', pg_temp.id('und'))));
  perform public.emitir_requerimiento(pg_temp.id('rq2'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('p_rq'), 'cantidad', 10, 'unidad_medida_id', pg_temp.id('kg'))));
  perform public.emitir_requerimiento(pg_temp.id('rq3'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('p_rq_ok'), 'cantidad', 10, 'unidad_medida_id', pg_temp.id('kg')),
                      jsonb_build_object('material_id', pg_temp.id('p_confirmado'), 'cantidad', 3, 'unidad_medida_id', pg_temp.id('kg'))));
  -- El mismo material por confirmar, pedido en UND y en KG.
  perform public.emitir_requerimiento(pg_temp.id('rq4'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('p_dos'), 'cantidad', 5, 'unidad_medida_id', pg_temp.id('und'))));
  perform public.emitir_requerimiento(pg_temp.id('rq5'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('p_dos'), 'cantidad', 2, 'unidad_medida_id', pg_temp.id('kg'))));
  -- Un material nuevo en KG, que Almacén va a buscar en el catálogo.
  perform public.emitir_requerimiento(pg_temp.id('rq6'), 'OPERACION', pg_temp.id('mtz'), 'CHK660_SR_1', 'Armado de la tolva de prueba 660', null,
    jsonb_build_array(jsonb_build_object('descripcion', 'Insumo nuevo del check 660', 'cantidad', 2, 'unidad_medida_id', pg_temp.id('kg'),
                                         'categoria_id', (select categoria_id from public.materiales where id = pg_temp.id('fijo')))));
end $$;
reset role;

-- ============================================ 1. Diseño corrige el catálogo, no lo que está en uso
select pg_temp.como('dis');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'DISENO' and not public.es_admin(), '1. corrige con la cuenta de Diseño, no como administrador');
select test.debe_fallar(format('update public.materiales set activo = false where id = %L', pg_temp.id('fijo')),
  '1. Diseño no retira un material con saldo', 'hay 33 UND en el almacén');
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L where id = %L', pg_temp.id('kg'), pg_temp.id('fijo')),
  '1. ni le cambia la unidad con saldo adentro', 'hay 33 UND en el almacén');
select test.debe_fallar(format('update public.materiales set activo = false where id = %L', pg_temp.id('pedido')),
  '1. ni retira uno pedido en un RQ abierto', 'está pedido en RQ');
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L where id = %L', pg_temp.id('kg'), pg_temp.id('pedido')),
  '1. ni le cambia la unidad a lo pedido', 'está pedido en RQ');
select test.debe_fallar(format('update public.materiales set activo = false where id = %L', pg_temp.id('comprado')),
  '1. ni retira uno que viene en una OC', 'está pedido en OC-9660-MW');
select test.debe_fallar(format('update public.materiales set activo = false where id = %L', pg_temp.id('prestado')),
  '1. ni uno con un préstamo por reponer', 'tiene un préstamo entre códigos por reponer');
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L where id = %L', pg_temp.id('kg'), pg_temp.id('comprado')),
  '1. ni le cambia la unidad: la OC se lee en ella', 'OC-9660-MW con otra unidad');
do $$
declare v integer;
begin
  update public.materiales set descripcion = 'Material fijo del check 660, corregido', unidad_medida_id = pg_temp.id('und') where id = pg_temp.id('fijo');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, '1. el nombre se corrige aunque tenga saldo');
  update public.materiales set unidad_medida_id = pg_temp.id('kg') where id = pg_temp.id('libre');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1 and pg_temp.unidad('libre') = 'KG', '1. la unidad del que nadie usa sí cambia');
  update public.materiales set activo = false where id in (pg_temp.id('libre'), pg_temp.id('vuelto'));
  get diagnostics v = row_count;
  perform test.afirmar(v = 2, '1. y el que nadie usa se retira');
  update public.materiales set activo = true where id = pg_temp.id('vuelto');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, '1. y se devuelve al catálogo');
end $$;
reset role;
select pg_temp.como('adm');
set local role authenticated;
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L where id = %L', pg_temp.id('kg'), pg_temp.id('fijo')),
  '1. el administrador tampoco reinterpreta un saldo', 'hay 33 UND en el almacén');
reset role;

-- ============================================ 2 y 3. La unidad por confirmar
select pg_temp.como('dis');
set local role authenticated;
do $$
begin
  update public.materiales set unidad_medida_id = pg_temp.id('kg'), unidad_pendiente = false where id = pg_temp.id('p_libre');
  perform test.afirmar(pg_temp.unidad('p_libre') = 'KG', '2. Diseño confirma la unidad del que nadie contó ni pidió');
end $$;
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L, unidad_pendiente = false where id = %L', pg_temp.id('kg'), pg_temp.id('p_pedido')),
  '2. la pedida en otra unidad en un RQ no', 'con otra unidad');
reset role;

select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'ALMACENERO' and not public.es_admin(), '3. ingresa y cuenta con la cuenta de Almacén');
-- Al ingresar, en la unidad que elige.
do $$
begin
  perform test.afirmar(pg_temp.ingresar('i1', 'p_ingreso', 'kg', 12.5) = pg_temp.id('i1'), '3. el ingreso entra');
  perform test.afirmar(pg_temp.unidad('p_ingreso') = 'KG' and pg_temp.saldo('p_ingreso') = 12.5, '3. y su unidad queda confirmada en KG, con 12.5');
  perform pg_temp.ingresar('i1', 'p_ingreso', 'kg', 12.5);
  perform test.afirmar(pg_temp.saldo('p_ingreso') = 12.5, '3. el mismo envío otra vez no suma');
end $$;
select test.debe_fallar($$select pg_temp.ingresar('i1', 'p_ingreso', 'und', 12.5)$$, '3. el mismo envío con otra unidad lo dice', 'la primera vez que lo enviaste');
select test.debe_fallar($$select pg_temp.ingresar('i2', 'p_ingreso', 'und', 1)$$, '3. confirmada, ya no se cambia', 'ya se cuenta en KG');
select test.debe_fallar($$select pg_temp.ingresar('i2', 'p_pedido', 'kg', 1)$$, '3. ni la que un RQ abierto pide en otra', 'con otra unidad');
select test.debe_fallar(format('select public.registrar_ingreso_con_unidad(%L, %L, %L, 1, %L, %L, null, %L)', pg_temp.id('i2'), pg_temp.id('p_conteo'), pg_temp.id('kg'), 'DEVOLUCION', 'GR-660', 'PEN'),
  '3. una devolución no confirma la unidad', 'ingreso general o un saldo inicial');
-- Al contar.
do $$
begin
  perform pg_temp.contar('c1', 'p_conteo', 'kg', 7);
  perform test.afirmar(pg_temp.unidad('p_conteo') = 'KG' and pg_temp.saldo('p_conteo') = 7, '3. el conteo confirma la unidad en KG, con 7');
  perform pg_temp.contar('c1', 'p_conteo', 'kg', 7);
  perform test.afirmar(pg_temp.saldo('p_conteo') = 7, '3. el mismo conteo otra vez no hace nada');
end $$;
select test.debe_fallar($$select pg_temp.contar('c1', 'p_conteo', 'und', 7)$$, '3. con otra unidad lo dice', 'la primera vez que lo enviaste');
-- Lo que Diseño puso en la lista de una unidad: entra en lo que dice Almacén, y Diseño lo sabe.
do $$
begin
  perform pg_temp.ingresar('i9', 'p_lista', 'kg', 1);
  perform pg_temp.ingresar('i10', 'p_lista_und', 'und', 1);
  perform test.afirmar(pg_temp.unidad('p_lista') = 'KG' and pg_temp.unidad('p_lista_und') = 'UND', '2. lo que está en una lista de Diseño entra en la unidad que dice Almacén');
end $$;
-- Contado en UND desde el inventario por familia, que no pregunta la unidad.
do $$
begin
  perform public.registrar_ajustes_de_inventario(gen_random_uuid(), 'CONTEO', 'Conteo del check 660', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'material', pg_temp.id('p_contado'), 'saldo_visto', 0, 'cantidad', 20),
    jsonb_build_object('id', gen_random_uuid(), 'material', pg_temp.id('p_planilla'), 'saldo_visto', 0, 'cantidad', 20),
    jsonb_build_object('id', gen_random_uuid(), 'material', pg_temp.id('p_rq'), 'saldo_visto', 0, 'cantidad', 20)));
  perform test.afirmar(pg_temp.unidad('p_contado') = 'UND por confirmar' and pg_temp.saldo('p_contado') = 20, '3. contado en el inventario: 20 UND por confirmar');
end $$;
select test.debe_fallar($$select pg_temp.contar('c2', 'p_contado', 'kg', 100)$$, '2. con 20 UND contadas no pasa a KG', 'registra primero un conteo de 0');
select test.debe_fallar($$select pg_temp.ingresar('i3', 'p_contado', 'kg', 100)$$, '2. tampoco con un ingreso', 'hay 20 UND en el almacén');
reset role;
select pg_temp.como('dis');
set local role authenticated;
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L, unidad_pendiente = false where id = %L', pg_temp.id('kg'), pg_temp.id('p_contado')),
  '2. ni Diseño, mientras haya saldo', 'La confirma Almacén');
select test.debe_fallar(format('update public.materiales set unidad_pendiente = false where id = %L', pg_temp.id('p_contado')),
  '2. ni la confirma en la misma: lo contado lo confirma Almacén', 'la confirma Almacén al contarlo');
do $$
declare v integer;
begin
  update public.materiales set descripcion = 'Material p_contado, corregido' where id = pg_temp.id('p_contado');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1 and pg_temp.unidad('p_contado') = 'UND por confirmar', '2. su nombre sí lo corrige');
end $$;
reset role;
select pg_temp.como('alm');
set local role authenticated;
do $$
begin
  perform pg_temp.contar('c3', 'p_contado', 'kg', 0);
  perform test.afirmar(pg_temp.unidad('p_contado') = 'UND por confirmar' and pg_temp.saldo('p_contado') = 0, '3. contar 0 no confirma la unidad');
  perform pg_temp.contar('c4', 'p_contado', 'kg', 100);
  perform test.afirmar(pg_temp.unidad('p_contado') = 'KG' and pg_temp.saldo('p_contado') = 100, '3. y en 0, el siguiente conteo la confirma en KG');
end $$;
-- La que ya está bien, sin cambiarla: con saldo también se confirma.
do $$
begin
  perform public.registrar_ajustes_de_inventario(gen_random_uuid(), 'CONTEO', 'Conteo del check 660', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'material', pg_temp.id('p_cero'), 'saldo_visto', 0, 'cantidad', 8)));
  perform pg_temp.contar('c5', 'p_cero', 'und', 9);
  perform test.afirmar(pg_temp.unidad('p_cero') = 'UND' and pg_temp.saldo('p_cero') = 9, '3. con saldo, la misma unidad queda confirmada al volver a contar');
  -- Confirmada por error: Almacén la cuenta en 0 y Diseño corrige la unidad.
  perform pg_temp.contar('c8', 'p_error', 'und', 7);
end $$;
reset role;
select pg_temp.como('dis');
set local role authenticated;
select test.debe_fallar(format('update public.materiales set unidad_medida_id = %L where id = %L', pg_temp.id('kg'), pg_temp.id('p_error')),
  '2. confirmada por error y con saldo, no se cambia', 'hay 7 UND en el almacén');
reset role;
select pg_temp.como('alm');
set local role authenticated;
select pg_temp.contar('c9', 'p_error', 'und', 0);
reset role;
select pg_temp.como('dis');
set local role authenticated;
do $$
begin
  update public.materiales set unidad_medida_id = pg_temp.id('kg') where id = pg_temp.id('p_error');
  perform test.afirmar(pg_temp.unidad('p_error') = 'KG', '2. contada en 0, Diseño corrige la unidad');
  update public.materiales set unidad_medida_id = pg_temp.id('kg'), unidad_pendiente = false where id = pg_temp.id('p_lista_dis');
  perform test.afirmar(pg_temp.unidad('p_lista_dis') = 'KG', '2. y la de lo que puso en su propia lista');
end $$;
reset role;
select pg_temp.como('alm');
set local role authenticated;

-- ============================================ 4. El material escrito a mano
do $$
declare v_material uuid;
begin
  perform pg_temp.escrito('i4', 'n1', 'angulo de prueba 660', 'kg', 5);
  select material_id into v_material from public.movimientos_materiales where id = pg_temp.id('i4');
  perform test.afirmar(v_material = pg_temp.id('p_nombre') and not exists (select 1 from public.materiales where id = pg_temp.id('n1')),
                       '4. escrito sin tilde es el del catálogo: no nace otro');
  perform test.afirmar(pg_temp.unidad('p_nombre') = 'KG' and pg_temp.saldo('p_nombre') = 5, '4. y queda en la unidad elegida');
  perform pg_temp.escrito('i4', 'n1', 'angulo de prueba 660', 'kg', 5);
  perform test.afirmar(pg_temp.saldo('p_nombre') = 5, '4. el mismo envío otra vez no suma');
  perform pg_temp.escrito('i5', 'n2', 'Material que no está 660', 'kg', 2);
  perform test.afirmar(exists (select 1 from public.materiales where id = pg_temp.id('n2') and codigo like 'PROV-%' and not unidad_pendiente),
                       '4. el que no está sí se da de alta');
end $$;
select test.debe_fallar($$select pg_temp.escrito('i4', 'n1', 'angulo de prueba 660', 'und', 5)$$, '4. el mismo envío con otra unidad lo dice', 'la primera vez que lo enviaste');
select test.debe_fallar($$select pg_temp.escrito('i6', 'n3', 'PERNO REPETIDO DEL CHECK 660', 'und', 5)$$,
  '4. con dos iguales por confirmar no se elige por quien escribe', 'CHK660-P_DOBLE1, CHK660-P_DOBLE2');

-- ============================================ 5. La planilla y la revisión del RQ
select test.debe_fallar($$select pg_temp.planilla('i7', 'p_planilla', 'kg', 100)$$, '5. la planilla no suma 100 KG a 20 UND', 'hay 20 UND en el almacén');
do $$
begin
  perform pg_temp.planilla('i7', 'p_planilla', 'und', 5);
  perform test.afirmar(pg_temp.unidad('p_planilla') = 'UND' and pg_temp.saldo('p_planilla') = 25, '5. en su unidad entra, y la confirma');
end $$;
select test.debe_fallar(format($$select public.rq_revisar_stock(%L, '[{"item":1,"en_stock":10}]', null)$$, pg_temp.id('rq2')),
  '5. 20 UND contadas no son los 10 KG del RQ', 'registra antes un conteo de 0');
select test.debe_fallar(format($$select public.rq_revisar_stock(%L, '[{"item":1,"en_stock":2,"material_id":"%s"}]', null)$$, pg_temp.id('rq6'), pg_temp.id('p_rq')),
  '5. ni las del material que se elige para un insumo nuevo: que elija otro', 'Elige otro material o deja que se dé de alta');
do $$
begin
  perform pg_temp.contar('c6', 'p_rq', 'und', 0);
  perform public.rq_revisar_stock(pg_temp.id('rq2'), '[{"item":1,"en_stock":0}]', null);
  perform test.afirmar(pg_temp.unidad('p_rq') = 'KG', '5. en 0, revisarlo confirma la unidad del RQ');
  -- Almacén contó en UND lo que un RQ de antes pide en KG.
  perform pg_temp.contar('c7', 'p_confirmado', 'und', 3);
end $$;
select test.debe_fallar(format($$select public.rq_revisar_stock(%L, '[{"item":1,"en_stock":0},{"item":2,"en_stock":3}]', null)$$, pg_temp.id('rq3')),
  '5. lo confirmado en UND no se revisa como 3 KG', 'se cuenta en UND');
select test.debe_fallar(format($$select public.rq_revisar_stock(%L, '[{"item":1,"en_stock":0}]', null)$$, pg_temp.id('rq5')),
  '5. lo que otro RQ pide en UND no pasa a KG al revisar este', 'con otra unidad');
do $$
begin
  perform public.rq_revisar_stock(pg_temp.id('rq4'), '[{"item":1,"en_stock":0}]', null);
  perform test.afirmar(pg_temp.unidad('p_dos') = 'UND', '5. y el que lo pide en la suya sí se revisa y la confirma');
end $$;
reset role;

do $$
declare v text;
begin
  select string_agg(split_part(m.codigo, '-', 2) || ' ' || n.ruta, ' | ' order by m.codigo) into v
    from public.notificaciones n join public.materiales m on m.id = n.origen_id
   where n.usuario_id = pg_temp.id('dis') and n.origen_tabla = 'materiales' and m.codigo like 'CHK660-%';
  perform test.afirmar(v = 'P_LISTA /diseno/codigo?vista=materiales&codigo=CHK660_SR_2 | P_RQ /diseno/codigo?vista=materiales&codigo=CHK660_SR_2',
    '2. Diseño recibe un aviso por cada uno que Almacén cambió —al ingresar y al revisar el RQ—, y ninguno por los demás: ' || coalesce(v, 'nada'));
  perform test.afirmar(exists (select 1 from public.notificaciones where origen_id = pg_temp.id('p_lista') and cuerpo like '%en KG y figuraba en UND%CHK660_SR_2: revisa si la cantidad sigue bien.'),
    '2. y dice de qué unidad a cuál y en qué lista');
  perform test.afirmar((select unidad_desde from public.materiales where id = pg_temp.id('p_lista')) = now()
    and (select unidad_desde from public.materiales where id = pg_temp.id('p_error')) = now()
    and (select unidad_desde from public.materiales where id = pg_temp.id('p_lista_und')) is null,
    '2. queda desde cuándo se cuenta así, solo si la unidad cambió');
end $$;
select pg_temp.como('dis');
set local role authenticated;
do $$
begin
  update public.materiales set unidad_desde = null where id = pg_temp.id('p_error');
  perform test.afirmar((select unidad_desde from public.materiales where id = pg_temp.id('p_error')) is not null, '2. y nadie borra esa fecha a mano');
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_desde)
  select 'CHK660-CON_FECHA', 'Material con fecha del check 660', categoria_id, unidad_medida_id, '2099-01-01' from public.materiales where id = pg_temp.id('p_error');
  perform test.afirmar((select unidad_desde is null from public.materiales where codigo = 'CHK660-CON_FECHA'), '2. ni la trae puesta un material nuevo');
end $$;
reset role;

-- ============================================ 6. Quién entra
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$select pg_temp.ingresar('i8', 'p_doble1', 'und', 1)$$, '6. Logística no confirma con un ingreso', 'almacen.recibir');
select test.debe_fallar($$select pg_temp.contar('i8', 'p_doble1', 'und', 1)$$, '6. ni con un conteo', 'almacen.recibir');
select test.debe_fallar(format('select public.por_que_sigue_el_material(%L, null, true)', pg_temp.id('fijo')), '6. ni pregunta lo que ata a un material', 'diseno.planos');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar($$select pg_temp.contar('i8', 'p_doble1', 'und', 1)$$, '6. Supervisión tampoco', 'almacen.recibir');
select test.debe_fallar(format('select public.confirmar_unidad_del_material(%L, %L)', pg_temp.id('p_doble1'), pg_temp.id('kg')), '6. nadie llama la que confirma', 'permission denied');
select test.debe_fallar(format('select public.lo_que_ata_la_unidad(%L, %L)', pg_temp.id('fijo'), pg_temp.id('kg')), '6. ni la que mira el saldo', 'permission denied');
select test.debe_fallar(format('select * from public.pedidos_abiertos_del_material(%L)', pg_temp.id('fijo')), '6. ni la que mira los pedidos', 'permission denied');
reset role;
select test.afirmar(pg_temp.unidad('p_doble1') = 'UND por confirmar', '6. lo rechazado no tocó nada');

rollback;
