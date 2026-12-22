-- Los materiales no se repiten, y dicen quién los vende (migración 20261230500000,
-- pedido de StudioGRCI del 2026-12-22).
--
--   1. Lo que dejó la migración: las máquinas que ya están en Equipos quedaron en
--      una, las que no están ahí esperan a Almacén con su nota, ninguna
--      cantidad cambió, y los que hay que mirar esperan a Almacén.
--   2. Unir: Almacén dice cuánto hay en total; el repetido queda inactivo, en 0 y
--      con su historial; lo que venía en camino, el mínimo y el precio pasan al
--      que queda; quien hizo la orden recibe el aviso. El mismo envío otra vez no
--      hace nada; con otra cantidad, lo dice.
--   3. Lo que se rechaza: un saldo que se movió, el que tiene la foto, un RQ
--      abierto, una compra que llegó a medias, otra unidad con compra en camino,
--      lo que el conductor dejó y nadie validó, una compra que pide los dos, la
--      lista de un código en trabajo, uno inactivo, uno de oficina, una cantidad
--      con cuatro decimales.
--   4. «Son distintos» y volver a revisarlo.
--   5. El repetido que vuelve al catálogo vuelve a «por ver», con su mínimo y sus
--      observaciones de antes.
--   6. El proveedor: el de la última orden de planta, el del Excel si nunca se
--      compró, el heredado del repetido; nunca el de la compra de un área ni el
--      de una orden anulada.
--   7. Quién entra: Gerencia ve los repetidos y no une; Logística ve el proveedor
--      y no los repetidos; Supervisión, ninguno; nadie escribe la tabla directo; `anon`, nada.
--
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;
create function pg_temp.unir(p_repetido text, p_queda text, p_total numeric, p_sr numeric, p_sq numeric) returns text language sql as $$
  select format('select * from public.almacen_unir_repetidos(%L::uuid, %L::uuid, %L::numeric, %L::numeric, %L::numeric)',
                pg_temp.id(p_repetido), pg_temp.id(p_queda), p_total, p_sr, p_sq) $$;

do $$
declare v text; v_cat uuid; v_und uuid; v_otra uuid; v_id uuid;
begin
  foreach v in array array['ALMACENERO:alm', 'ALMACENERO:alm2', 'COMPRADOR:log', 'GERENTE:ger', 'SUPERVISOR:sup', 'REQUERIMIENTOS:req', 'DISENO:dis'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 591', split_part(v, ':', 2) || '.591@prueba.local', split_part(v, ':', 1));
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1;
  select id into v_und from public.unidades_medida where codigo = 'UND';
  select id into v_otra from public.unidades_medida where activo and codigo <> 'UND' order by codigo limit 1;
  perform set_config('prueba.cat', v_cat::text, true);
  perform set_config('prueba.und', v_und::text, true);
  foreach v in array array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'p', 'q', 'r'] loop
    v_id := gen_random_uuid();
    perform set_config('prueba.' || v, v_id::text, true);
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo, compra_por_mayor, observaciones)
    values (v_id, 'CHK591-' || upper(v), 'Broca ' || v || ' del check 591', v_cat, case when v = 'g' then v_otra else v_und end,
            case v when 'a' then 4 when 'q' then 2 end, case when v = 'a' then 20 end,
            -- Las más largas que caben: a cuál se unió tiene que leerse igual.
            case when v = 'a' then repeat('x', 1000) end);
  end loop;
end $$;

-- ============================================ 1. Lo que dejó la migración
select test.afirmar(not exists (
    select 1 from public.materiales m where m.activo and m.codigo like 'EM-%'
       and not exists (select 1 from public.materiales_repetidos r where m.id in (r.repetido_id, r.queda_id) and r.estado = 'POR_VER' and r.nota like '%Equipos%')
     group by upper(btrim(m.descripcion)), m.unidad_medida_id having count(*) > 1),
  '1. ninguna máquina que ya está en Equipos queda dos veces en el catálogo');
select test.afirmar((select count(*) = 15 and bool_and(m.activo) from public.materiales_repetidos r join public.materiales m on m.id = r.repetido_id
                      where r.estado = 'POR_VER' and r.nota like '%Equipos%'),
  '1. las que no están en Equipos no se unieron solas: esperan a Almacén con su nota');
select test.afirmar((select count(*) >= 1 and bool_and(saldo_repetido = 0 and saldo_final = saldo_queda and resuelto_por is null)
                       from public.materiales_repetidos where estado = 'UNIDO'),
  '1. los que se unieron solos no tenían saldo, y el que queda no cambió');
select test.afirmar(not exists (
    select 1 from public.materiales_repetidos r join public.materiales m on m.id = r.repetido_id
     where r.estado = 'UNIDO' and (m.activo or m.observaciones not like '%Se unió a%')),
  '1. el que se unió quedó inactivo y dice a cuál');
select test.afirmar(not exists (
    select 1 from public.materiales_repetidos r where r.estado = 'UNIDO'
       and (exists (select 1 from public.movimientos_materiales m where m.material_id = r.repetido_id)
            or exists (select 1 from public.conteos_inventario c where c.material_id = r.repetido_id))),
  '1. solo se unieron solos los que nunca se movieron ni se contaron');
select test.afirmar(exists (select 1 from public.materiales_repetidos where estado = 'POR_VER'),
  '1. los que hay que mirar esperan a Almacén');

-- ============================================ El armazón: saldos, órdenes, foto y RQ
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
select gen_random_uuid(), 'INGRESO', x.n, pg_temp.id('alm'), pg_temp.id(x.m), 'SALDO_INICIAL', 'QA-591', 0
  from (values ('a', 10), ('b', 10), ('c', 3.5), ('g', 2)) as x(m, n);
insert into public.valorizaciones_material (id, material_id, precio, moneda, registrado_por)
values (gen_random_uuid(), pg_temp.id('a'), 7.5, 'PEN', pg_temp.id('log'));
do $$
declare v text;
begin
  foreach v in array array['oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc_anulada', 'oc_area'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero, creado_en)
values (pg_temp.id('oc1'), 'Aceros de prueba 591', 'REF-591-1', 'DIRECTA', 'Compra directa del check 591', pg_temp.id('log'), 'OC-9591-MW', now() - interval '9 days'),
       (pg_temp.id('oc2'), 'Brocas de prueba 591', 'REF-591-2', 'DIRECTA', 'Compra directa del check 591', pg_temp.id('log'), 'OC-9592-MW', now() - interval '5 days'),
       (pg_temp.id('oc3'), 'Parcial de prueba 591', 'REF-591-3', 'DIRECTA', 'Compra directa del check 591', pg_temp.id('log'), 'OC-9593-MW', now() - interval '3 days'),
       (pg_temp.id('oc4'), 'Conductor de prueba 591', 'REF-591-5', 'DIRECTA', 'Compra directa del check 591', pg_temp.id('log'), 'OC-9595-MW', now() - interval '2 days'),
       (pg_temp.id('oc5'), 'Los dos de prueba 591', 'REF-591-6', 'DIRECTA', 'Compra directa del check 591', pg_temp.id('log'), 'OC-9596-MW', now() - interval '1 day');
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero, aprobacion, anulada_en, anulada_por, motivo_anulacion)
values (pg_temp.id('oc_anulada'), 'Anulado de prueba 591', 'REF-591-4', 'DIRECTA', 'Compra anulada del check 591', pg_temp.id('log'), 'OC-9594-MW',
        'ANULADA', now(), pg_temp.id('log'), 'Anulada en el check 591');
insert into public.orden_compra_material_detalles (id, orden_compra_id, cantidad, material_id)
select gen_random_uuid(), pg_temp.id(x.oc), x.n, pg_temp.id(x.m)
  from (values ('oc1', 5, 'a'), ('oc2', 6, 'd'), ('oc3', 8, 'e'), ('oc_anulada', 1, 'f'), ('oc2', 2, 'g'),
               ('oc4', 7, 'l'), ('oc5', 3, 'm'), ('oc5', 2, 'n')) as x(oc, n, m);
-- El conductor dejó `l` en el almacén y nadie lo ha validado.
insert into public.ingresos_pendientes_almacen (orden_compra_id, orden_compra_detalle_id, material_id, cantidad, dejado_por, dejado_en)
select d.orden_compra_id, d.id, d.material_id, d.cantidad, pg_temp.id('log'), now()
  from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc4');
-- `p` está en la lista de un código que todavía no tiene su OT.
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por) values ('CHK591-CODIGO', pg_temp.id('p'), 2, pg_temp.id('dis'));
-- `q`, en la de una unidad que ya se entregó; `r`, en la de una que se trabaja.
set local session_replication_role = replica;
insert into public.unidades (id, codigo_interno) values (md5('chk591q')::uuid, 'CHK591-ENTREGADO'), (md5('chk591r')::uuid, 'CHK591-EN-TRABAJO');
insert into public.ordenes_trabajo (numero, unidad_id, sede_id, descripcion, estado, abierta_en_taller)
select x.numero, md5(x.unidad)::uuid, (select id from public.sedes order by codigo limit 1), 'OT del check 591', x.estado::public.estado_ot, true
  from (values ('9590-2026', 'chk591q', 'ENTREGADA'), ('9591-2026', 'chk591r', 'EN_PROCESO')) as x(numero, unidad, estado);
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por)
values ('CHK591-ENTREGADO', pg_temp.id('q'), 1, pg_temp.id('dis')), ('CHK591-EN-TRABAJO', pg_temp.id('r'), 1, pg_temp.id('dis'));
set local session_replication_role = origin;
-- De `e` llegó la mitad.
update public.ordenes_compra_materiales set entregado_almacen_en = now(), entregado_almacen_por = pg_temp.id('log') where id = pg_temp.id('oc3');
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock, orden_compra_detalle_id)
select gen_random_uuid(), 'INGRESO', 4, pg_temp.id('alm'), pg_temp.id('e'), 'COMPRA', 'OC-9593-MW', 0, d.id
  from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc3');
insert into public.catalogo_almacen_fuente (fila_excel, material_id, codigo_original, descripcion_original, familia_original, proveedor_original)
values (990590, pg_temp.id('c'), 'CHK591-C', 'Broca c', 'CONSUMIBLES', 'implementos//solutra');
alter table public.material_fotos disable trigger user;
insert into public.material_fotos (material_id, ruta, mime_type, tamano_bytes, subida_por)
values (pg_temp.id('h'), 'chk591/h.jpg', 'image/jpeg', 100, pg_temp.id('alm'));
alter table public.material_fotos enable trigger user;
-- Un RQ de planta abierto pide `i`.
do $$ begin perform set_config('prueba.rq', gen_random_uuid()::text, true); end $$;
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq'), 'OPERACION', (select id from public.areas where activo and codigo = 'PRD'), 'PLANTA',
  'Brocas para el taller, prueba 591', null, jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('i'), 'cantidad', 1)));
reset role;

-- ============================================ 7. Quién entra
set local role authenticated;
do $$
declare v text;
begin
  foreach v in array array['log', 'ger'] loop
    perform pg_temp.como(v);
    perform test.afirmar(((select count(*) from public.materiales_repetidos) > 0) = (v = 'ger'),
      '7. ' || v || case when v = 'ger' then ' ve los repetidos: consulta' else ' no ve los repetidos: son del inventario' end);
    perform test.debe_fallar(pg_temp.unir('a', 'b', 10, 10, 10), '7. ' || v || ' no une', 'permiso');
    perform test.debe_fallar(format('select public.almacen_revisar_repetidos(%L::uuid, %L::uuid, true)', pg_temp.id('a'), pg_temp.id('b')),
      '7. ' || v || ' no marca distintos', 'permiso');
  end loop;
  perform pg_temp.como('sup');
  perform test.afirmar((select count(*) from public.materiales_repetidos) = 0, '7. Supervisión no ve los repetidos');
  perform test.debe_fallar('select * from public.proveedores_de_materiales()', '7. Supervisión no ve a quién se le compra', 'permiso');
  perform pg_temp.como('alm');
  perform test.debe_fallar(format('insert into public.materiales_repetidos (repetido_id, queda_id) values (%L, %L)', pg_temp.id('a'), pg_temp.id('b')),
    '7. nadie escribe la tabla directo', 'permission denied');
  perform test.debe_fallar(format('select public.unir_repetidos_interno(%L::uuid, %L::uuid, 1, null)', pg_temp.id('a'), pg_temp.id('b')),
    '7. la función interna no se llama directo', 'permission denied');
end $$;
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.almacen_unir_repetidos(uuid, uuid, numeric, numeric, numeric)', 'execute')
  and not has_function_privilege('anon', 'public.almacen_revisar_repetidos(uuid, uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.proveedores_de_materiales()', 'execute')
  and not has_table_privilege('anon', 'public.materiales_repetidos', 'select'), '7. sin sesión no se llega a nada');

-- ============================================ 3. Lo que se rechaza
set local role authenticated;
do $$
begin
  perform pg_temp.como('alm');
  perform test.debe_fallar(pg_temp.unir('a', 'a', 10, 10, 10), '3. un material no se une consigo mismo', 'No se pudo leer');
  perform test.debe_fallar(pg_temp.unir('a', 'b', 10.1234, 10, 10), '3. el total lleva hasta tres decimales', 'hasta 3 decimales');
  perform test.debe_fallar(pg_temp.unir('a', 'b', -1, 10, 10), '3. el total no baja de 0', 'de 0 en adelante');
  perform test.debe_fallar(pg_temp.unir('a', 'b', 10, 9, 10), '3. un saldo que se movió se mira otra vez', 'cambió mientras lo mirabas');
  perform test.debe_fallar(pg_temp.unir('h', 'b', 10, 0, 10), '3. queda el que tiene la foto', 'tiene que quedar ese');
  perform test.debe_fallar(pg_temp.unir('i', 'b', 10, 0, 10), '3. con un RQ abierto se espera a que se entregue', 'sigue abierto');
  perform test.debe_fallar(pg_temp.unir('e', 'b', 14, 4, 10), '3. con una compra a medias se espera lo que falta', 'falta llegar una parte de OC-9593-MW');
  perform test.debe_fallar(pg_temp.unir('l', 'b', 10, 0, 10), '3. lo que dejó el conductor se valida antes de unir', 'llegó con OC-9595-MW y espera en «Ingresos por validar»');
  perform test.debe_fallar(pg_temp.unir('m', 'n', 0, 0, 0), '3. una compra que pide los dos dice cuál es', 'están pedidos los dos en OC-9596-MW');
  perform test.debe_fallar(pg_temp.unir('p', 'b', 10, 0, 10), '3. el de la lista de un código en trabajo lo cambia Diseño', 'está en la lista de materiales de CHK591-CODIGO');
  perform test.debe_fallar(pg_temp.unir('r', 'b', 10, 0, 10), '3. y el de la lista de una unidad con su OT abierta', 'está en la lista de materiales de CHK591-EN-TRABAJO');
  perform test.debe_fallar(pg_temp.unir('g', 'b', 10, 2, 10), '3. con otra unidad y una compra en camino se espera a que llegue', 'otra unidad');
end $$;
reset role;
update public.materiales set de_oficina = true where id = pg_temp.id('j');
set local role authenticated;
do $$
begin
  perform pg_temp.como('alm');
  perform test.debe_fallar(pg_temp.unir('j', 'b', 10, 0, 10), '3. el de la base de oficina no se une desde Almacén', 'base de oficina');
end $$;
reset role;
select test.afirmar((select bool_and(activo) from public.materiales where codigo like 'CHK591-%')
  and (select count(*) from public.materiales_repetidos r where pg_temp.id('b') in (r.repetido_id, r.queda_id)) = 0
  and not exists (select 1 from public.conteos_inventario c where c.material_id in (pg_temp.id('a'), pg_temp.id('b'))),
  '3. ningún rechazo dejó nada a medias');

-- ============================================ 6. El proveedor, antes de unir
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('log');
  select * into r from public.proveedores_de_materiales() where material_id = pg_temp.id('a');
  perform test.afirmar(r.proveedor = 'ACEROS DE PRUEBA 591' and r.orden = 'OC-9591-MW', '6. el de su última orden de compra, en mayúsculas y con cuál');
  select * into r from public.proveedores_de_materiales() where material_id = pg_temp.id('c');
  perform test.afirmar(r.proveedor is null and r.del_catalogo = 'IMPLEMENTOS / SOLUTRA', '6. el que nunca se compró, el que Almacén anotó en su Excel');
  perform test.afirmar(not exists (select 1 from public.proveedores_de_materiales() where material_id in (pg_temp.id('b'), pg_temp.id('f'))),
    '6. sin compra ni nota no se dice nada, y la orden anulada no cuenta');
  perform test.afirmar((select count(*) = count(distinct material_id) from public.proveedores_de_materiales()), '6. un material, una fila');
end $$;
reset role;

-- ============================================ 2. Unir
-- `c` también se parecía a `a`: al unir `a`, se compara con el que queda.
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('alm');
  perform test.afirmar(public.almacen_revisar_repetidos(pg_temp.id('a'), pg_temp.id('c'), false) = 'POR_VER', '2. un par nuevo queda por ver');
  execute pg_temp.unir('a', 'b', 10, 10, 10) into r;
  perform test.afirmar(r.codigo = 'CHK591-B' and r.total = 10 and r.ordenes = 1 and r.unidad = 'UND', '2. contesta con cuál quedó, cuánto hay y en cuántas órdenes cambió');
  execute pg_temp.unir('a', 'b', 10, 10, 10) into r;
  perform test.afirmar(r.total = 10 and r.ordenes = 0, '2. el mismo envío otra vez no hace nada');
  perform test.debe_fallar(pg_temp.unir('a', 'b', 20, 10, 10), '2. con otra cantidad dice que ya quedó', 'la primera vez que la enviaste');
  perform test.debe_fallar(pg_temp.unir('a', 'd', 10, 0, 0), '2. a otro material ya no se une', 'ya se unió a otro');
  perform pg_temp.como('alm2');
  perform test.debe_fallar(pg_temp.unir('a', 'b', 10, 10, 10), '2. a otra persona le dice que ya está unido', 'ya se unió a otro');
  perform test.debe_fallar(pg_temp.unir('d', 'a', 0, 0, 0), '2. nada se une a uno inactivo', 'ya no está activo');
end $$;
reset role;
select test.afirmar((select not activo and stock_minimo is null and observaciones like '%Se unió a «Broca b del check 591» (CHK591-B)%era el mismo material.'
                       from public.materiales where id = pg_temp.id('a')), '2. el repetido queda inactivo, sin mínimo y dice a cuál se unió');
select test.afirmar(public.saldo_material_interno(pg_temp.id('a')) = 0 and public.saldo_material_interno(pg_temp.id('b')) = 10,
  '2. las diez brocas dejan de contarse dos veces');
select test.afirmar((select count(*) = 1 and bool_and(clase = 'CORRECCION' and ajuste = -10 and saldo_antes = 10 and registrado_por = pg_temp.id('alm'))
                       from public.conteos_inventario where material_id = pg_temp.id('a'))
  and not exists (select 1 from public.conteos_inventario where material_id = pg_temp.id('b')),
  '2. la corrección queda en el kardex del repetido, y el que no cambió no lleva ninguna');
select test.afirmar((select stock_minimo = 4 and compra_por_mayor = 20 from public.materiales where id = pg_temp.id('b')),
  '2. el mínimo y la compra por mayor pasan al que queda si no tenía');
select test.afirmar((select p.precio = 7.5 and p.moneda = 'PEN' from public.precio_de_salida(pg_temp.id('b'), now()) p),
  '2. el precio pasa al que queda si no tenía');
select test.afirmar((select material_id = pg_temp.id('b') from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc1')),
  '2. lo que venía en camino entra con el código que queda');
select test.afirmar((select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('log') and origen_id = pg_temp.id('a')
                       and titulo = 'Almacén unió un material de tus órdenes' and cuerpo like '%OC-9591-MW%'),
  '2. quien hizo la orden recibe el aviso, una vez');
select test.afirmar((select estado = 'UNIDO' and saldo_repetido = 10 and saldo_queda = 10 and saldo_final = 10 and resuelto_por = pg_temp.id('alm')
                       from public.materiales_repetidos where repetido_id = pg_temp.id('a')), '2. la unión queda escrita: cuánto decía cada uno, cuánto quedó y quién');
select test.afirmar((select count(*) = 1 from public.materiales_repetidos where estado = 'POR_VER' and queda_id = pg_temp.id('c') and repetido_id = pg_temp.id('b')),
  '2. el otro que se parecía al repetido se compara con el que quedó');

-- Distintos saldos: Almacén dice cuánto hay de verdad. Y el que queda hereda el proveedor.
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('alm');
  execute pg_temp.unir('b', 'c', 12.5, 10, 3.5) into r;
  perform test.afirmar(r.total = 12.5, '2. con saldos distintos queda lo que Almacén contó');
  perform pg_temp.como('ger');
  select * into r from public.proveedores_de_materiales() where material_id = pg_temp.id('c');
  perform test.afirmar(r.proveedor = 'ACEROS DE PRUEBA 591' and r.del_catalogo = 'IMPLEMENTOS / SOLUTRA',
    '6. el proveedor se hereda por la cadena de repetidos, y Gerencia lo ve');
end $$;
reset role;
select test.afirmar((select ajuste = 9 and cantidad_fisica = 12.5 and saldo_antes = 3.5 from public.conteos_inventario where material_id = pg_temp.id('c'))
  and public.saldo_material_interno(pg_temp.id('b')) = 0 and public.saldo_material_interno(pg_temp.id('c')) = 12.5,
  '2. y las dos correcciones quedan a la vista');

-- Lo que Almacén observó del conductor ya no espera nada: se une, y la evidencia
-- conserva el material que trajo. Lo que falta de esa compra entra con el que queda.
update public.ingresos_pendientes_almacen
   set estado = 'OBSERVADO', validado_por = pg_temp.id('alm'), validado_en = now(), observacion = 'No llegó ninguna, prueba 591'
 where orden_compra_id = pg_temp.id('oc4');
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('alm');
  execute pg_temp.unir('l', 'n', 0, 0, 0) into r;
  perform test.afirmar(r.codigo = 'CHK591-N' and r.ordenes = 1, '2. lo observado no traba la unión');
end $$;
reset role;
select test.afirmar((select material_id = pg_temp.id('l') and estado = 'OBSERVADO' from public.ingresos_pendientes_almacen where orden_compra_id = pg_temp.id('oc4'))
  and (select material_id = pg_temp.id('n') from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc4')),
  '2. la evidencia del conductor no cambia, y lo que falta entra con el que queda');

-- La lista de una unidad entregada no traba, y sigue diciendo el código que usó.
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('alm');
  execute pg_temp.unir('q', 'n', 0, 0, 0) into r;
  perform test.afirmar(r.codigo = 'CHK591-N', '2. lo que usó una unidad ya entregada se puede unir');
end $$;
reset role;
select test.afirmar((select count(*) = 1 from public.codigo_materiales where codigo_interno = 'CHK591-ENTREGADO' and material_id = pg_temp.id('q') and quitado_en is null),
  '2. y su lista conserva el código que usó');

-- ============================================ 4. Son distintos
set local role authenticated;
do $$
begin
  perform pg_temp.como('alm');
  perform test.afirmar(public.almacen_revisar_repetidos(pg_temp.id('k'), pg_temp.id('d'), true) = 'DISTINTOS', '4. Almacén dice que son distintos');
  perform test.afirmar(public.almacen_revisar_repetidos(pg_temp.id('d'), pg_temp.id('k'), true) = 'DISTINTOS', '4. mirado al revés es el mismo par');
  perform test.afirmar((select count(*) = 1 and bool_and(resuelto_por = pg_temp.id('alm') and resuelto_en is not null) from public.materiales_repetidos
                         where pg_temp.id('k') in (repetido_id, queda_id)), '4. queda una fila, con quién y cuándo');
  perform test.afirmar(public.almacen_revisar_repetidos(pg_temp.id('d'), pg_temp.id('k'), false) = 'POR_VER', '4. y se puede volver a revisar');
  perform test.debe_fallar(format('select public.almacen_revisar_repetidos(%L::uuid, %L::uuid, true)', pg_temp.id('a'), pg_temp.id('b')),
    '4. los que ya se unieron no se marcan distintos', 'ya se unieron');
end $$;
reset role;

-- ============================================ 5. El repetido que vuelve al catálogo
select pg_temp.como('dis');
set local role authenticated;
update public.materiales set activo = true where id = pg_temp.id('a');
reset role;
select test.afirmar((select activo from public.materiales where id = pg_temp.id('a'))
  and (select estado = 'POR_VER' and resuelto_en is null and saldo_final is null from public.materiales_repetidos
        where repetido_id = pg_temp.id('a') and queda_id = pg_temp.id('c')),
  '5. el que Diseño devuelve al catálogo vuelve a «por ver», con el que quedó al final');
select test.afirmar((select stock_minimo = 4 and compra_por_mayor = 20 and observaciones = repeat('x', 1000) from public.materiales where id = pg_temp.id('a')),
  '5. y recupera su mínimo, su compra por mayor y sus observaciones: ya no dice que se unió a otro');
-- Si alguien escribió otras observaciones entretanto, valen esas.
select pg_temp.como('dis');
set local role authenticated;
update public.materiales set observaciones = 'Solo para melamina' where id = pg_temp.id('q');
update public.materiales set activo = true where id = pg_temp.id('q');
reset role;
select test.afirmar((select stock_minimo = 2 and observaciones = 'Solo para melamina' from public.materiales where id = pg_temp.id('q')),
  '5. lo que se escribió después de unirlo no se pisa, y el mínimo vuelve');

rollback;
