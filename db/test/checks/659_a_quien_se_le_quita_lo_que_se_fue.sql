-- A quién se le quita, a quién se le avisa y a qué código se le carga cuando lo de una línea de OC con
-- dos RQ vuelve al proveedor o ya no llega (migración 20270122100500, supervisión del 23/12/2026). Los
-- casos que encontró la segunda revisión; el 655 y el 658 tienen los demás. A es de la unidad CHK659_A
-- y B, más nuevo, de la CHK659_B. Entre paso y paso pasa una hora, como en el taller.
--   1. El Costeo no cambia por lo que uno ya cerrado deja o regresa después: ni sin devolución nueva, ni
--      con lo que ya no llega.
--   2. La reposición que llega se le dice a quien la esperaba, no a otro que ya tenía lo suyo.
--   3. Lo que A regresó y ya se compró en otra OC está resuelto: lo que ya no llega de la primera se le
--      dice, y lo que vuelve después es de quien pidió último.
--   4. Lo que A regresó y se fue lo vuelve a comprar A, aunque a B todavía no le llegue nada.
--   5. Con dos insumos del mismo RQ, el aviso nombra el material que se compró.
--   6. Diseño lee lo comprado de cada código, entero, también con el RQ abierto.
--   7. Lo que A regresó de otro material no vino de esta compra: no se le quita por eso.
--   8. Con los dos ya entregados, a cada uno se le avisa lo que él regresó, también en la segunda devolución.
--      Lo que ya se le dijo a uno no se le dice otra vez en lugar de a quien le toca: ni al cancelar la
--      reposición de lo que regresó el otro, ni con un tercero (C) que sigue abierto.
--   9. Diseño también cuenta lo que A regresó y volvió a comprar cuando su RQ ya se entregó.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create temp table claves (clave text primary key, id uuid not null default gen_random_uuid());
create or replace function pg_temp.id(p_clave text) returns uuid language plpgsql security definer as $$
declare v uuid;
begin
  insert into pg_temp.claves (clave) values (p_clave) on conflict do nothing;
  select c.id into v from pg_temp.claves c where c.clave = p_clave;
  return v;
end $$;

do $$
declare v text;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'DISENO:DIS'] loop
    insert into auth.users (id, email) values (pg_temp.id(lower(split_part(v, ':', 1))), lower(replace(v, ':', '.')) || '.659@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select pg_temp.id(lower(split_part(v, ':', 1))), split_part(v, ':', 1), 'Check 659', lower(replace(v, ':', '.')) || '.659@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
  end loop;
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  select pg_temp.id('m' || n), 'CHK659-' || n, 'Disco de prueba 659 marca ' || n,
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
    from generate_series(1, 3) n;
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  values ('CHK-659', 'CAMION', 'Volvo', 'CHK659_A', true), ('CHK-660', 'CAMION', 'Volvo', 'CHK659_B', true),
         ('CHK-661', 'CAMION', 'Volvo', 'CHK659_C', true);
  insert into public.proveedores (id, numero_documento, razon_social, direccion, telefono)
  select pg_temp.id('proveedor'), '2060000659' || d, 'PROVEEDOR DE PRUEBA 659', 'Av. Argentina 659, Lima', '999 659 659' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000659' || d) limit 1;
end $$;

-- Pasa una hora y entra la cuenta del puesto. En una transacción todo lleva la misma hora, y qué fue
-- antes y qué después es lo que aquí se prueba.
create or replace function pg_temp.pasa_una_hora() returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.notificaciones set creado_en = creado_en - interval '1 hour' where creado_en = now();
  update public.movimientos_materiales set registrado_en = registrado_en - interval '1 hour', cargado_en = cargado_en - interval '1 hour',
         reposicion_cancelada_en = reposicion_cancelada_en - interval '1 hour'
   where material_id in (pg_temp.id('m1'), pg_temp.id('m2'), pg_temp.id('m3'));
  update public.requerimientos set entregado_en = entregado_en - interval '1 hour', listo_en_almacen_en = listo_en_almacen_en - interval '1 hour'
   where id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'));
  update public.requerimiento_lineas set atendida_en = atendida_en - interval '1 hour' where requerimiento_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'));
  update public.orden_compra_material_detalles set no_llega_en = no_llega_en - interval '1 hour' where orden_compra_id in (pg_temp.id('oc1'), pg_temp.id('oc2'));
  perform set_config('session_replication_role', 'origin', true);
end $$;
create or replace function pg_temp.entra(p_puesto text) returns void language plpgsql as $$
begin
  reset role;
  perform pg_temp.pasa_una_hora();
  perform set_config('request.jwt.claim.sub', pg_temp.id(p_puesto)::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_puesto), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create or replace function pg_temp.linea(p_rq text, p_item integer default 1) returns uuid language sql security definer as $$
  select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id(p_rq) and item = p_item;
$$;

-- Los pasos: cada uno, con la cuenta del puesto que lo da.
create or replace function pg_temp.pide(p_rq text, p_material text, p_cantidad numeric, p_otro text default null, p_del_otro numeric default null)
returns void language plpgsql as $$
begin
  perform pg_temp.entra('requerimientos');
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK659_' || upper(p_rq), 'Discos para la prueba 659', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad))
    || case when p_otro is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_otro), 'cantidad', p_del_otro)) end);
  perform pg_temp.entra('almacenero');
  perform public.rq_revisar_stock(pg_temp.id(p_rq), (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', 0)) from public.requerimiento_lineas l
                                                      where l.requerimiento_id = pg_temp.id(p_rq)), null);
  reset role;
end $$;
create or replace function pg_temp.detalle(p_oc text) returns uuid language sql security definer as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc);
$$;
-- Logística compra lo que está por comprar en una sola línea, y el conductor la deja en Almacén.
create or replace function pg_temp.compra(p_oc text, p_material text, p_cantidad numeric) returns void language plpgsql as $$
declare v_insumos jsonb;
begin
  select jsonb_agg(l.id order by r.numero, l.item) into v_insumos from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where r.id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c')) and l.orden_compra_detalle_id is null;
  perform pg_temp.entra('comprador');
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 40, 'insumos', v_insumos)),
    pg_temp.id('proveedor'), 'COT-659-' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  set constraints all immediate;
  set constraints all deferred;
  perform pg_temp.entra('gerente');
  perform public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id = pg_temp.id(p_oc) and c.aprobacion = 'POR_APROBAR';
  perform pg_temp.entra('comprador');
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  perform pg_temp.entra('conductor');
  perform public.marcar_compra_recogida(pg_temp.id(p_oc));
  perform public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
  reset role;
end $$;
create or replace function pg_temp.llegan(p_oc text, p_cantidad numeric) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.validar_ingresos_compra(pg_temp.id(p_oc), (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'movimiento_id', pg_temp.id('llegada ' || p_oc),
      'cantidad', p_cantidad, 'observacion', case when p_cantidad < i.cantidad then 'Llegaron ' || p_cantidad end)))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-659');
  -- El aviso de lo que llegó sale al cerrar la recepción, en un disparador diferido.
  set constraints all immediate;
  set constraints all deferred;
  reset role;
end $$;
create or replace function pg_temp.recoge(p_rq text, p_cantidad numeric, p_material text default 'm1', p_item integer default 1) returns void language plpgsql as $$
declare v_foto constant text := pg_temp.id('almacenero') || '/' || pg_temp.id('salida ' || p_rq || p_item) || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, pg_temp.id('almacenero'), pg_temp.id('almacenero')::text, '{"mimetype": "image/jpeg", "size": 2048}');
  perform pg_temp.entra('almacenero');
  perform public.registrar_salida_material(pg_temp.id('salida ' || p_rq || p_item), pg_temp.id(p_material), p_cantidad, null, null, 'Salida de prueba 659', 'Operario 659', v_foto, pg_temp.linea(p_rq, p_item));
  reset role;
end $$;
create or replace function pg_temp.regresa(p_rq text, p_cantidad numeric, p_material text default 'm1') returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.registrar_ingreso_almacen(pg_temp.id('regreso ' || p_rq), pg_temp.id(p_material), p_cantidad, 'DEVOLUCION', 'Vale 659', null, 'PEN', pg_temp.id('salida ' || p_rq || '1'));
  reset role;
end $$;
create or replace function pg_temp.vuelven(p_cantidad numeric, p_repone boolean default false, p_cual text default 'devolución') returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.devolver_al_proveedor(pg_temp.id(p_cual), pg_temp.id('llegada oc1'), p_cantidad, 'GR-659-1', 'Llegaron rajados', p_repone);
  reset role;
end $$;
create or replace function pg_temp.lista(p_rq text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(p_rq), 'Lo que hay');
  reset role;
end $$;
create or replace function pg_temp.cierra(p_rq text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.rq_entregar_con_faltante(pg_temp.id(p_rq), 'Lo recogió el operario 659', 'Con eso avanza el taller');
  reset role;
end $$;
create or replace function pg_temp.ya_no_llega() returns void language plpgsql as $$
begin
  perform pg_temp.entra('comprador');
  perform public.dejar_de_esperar_lo_que_falta(pg_temp.detalle('oc1'), 'El proveedor ya no tiene stock');
  reset role;
end $$;

-- Lo que se mira: cada insumo del RQ («pedido/llegado»), sus avisos de ahora y las unidades que el
-- Costeo le lee a cada código en la primera OC.
create or replace function pg_temp.esta(p_rq text) returns text language sql security definer as $$
  select r.estado || ' ' || string_agg(trim_scale(l.cantidad::numeric) || '/' || case when l.orden_compra_detalle_id is null then 'por comprar' else trim_scale(x.llegado)::text end, ', ' order by l.item)
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
    left join lateral (select y.llegado from public.llegado_de_la_linea_de_compra(l.orden_compra_detalle_id,
                                (select k.neto from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k)) y where y.linea_id = l.id) x on true
   where r.id = pg_temp.id(p_rq) group by r.estado;
$$;
create or replace function pg_temp.avisos(p_rq text) returns text language sql security definer as $$
  select coalesce(string_agg(split_part(n.titulo, ':', 1) || ' · ' || split_part(n.cuerpo, ' de la OC', 1), ' | ' order by n.titulo), 'nada')
    from public.notificaciones n where n.usuario_id = pg_temp.id('requerimientos') and n.origen_id = pg_temp.id(p_rq) and n.creado_en = now();
$$;
create or replace function pg_temp.costeo() returns text language sql security definer as $$
  select string_agg(u.codigo || ' ' || (select trim_scale(round(coalesce(sum(l.monto), 0) / 40, 3)) from public.codigo_interno_lineas('CHK659_' || u.codigo, false) l
                                         where l.fuente = 'COMPRAS' and l.referencia_id = pg_temp.id('oc1')), ', ' order by u.codigo)
    from unnest(array['A', 'B']) u(codigo);
$$;

savepoint nada;
select pg_temp.pide('a', 'm1', 4);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 7);
savepoint comprado;

-- ============================================ 1. El Costeo no cambia por lo que pasa después
-- A deja 1 al cerrarse, y ese vuelve al proveedor.
select pg_temp.llegan('oc1', 7);
select pg_temp.lista('a');
select pg_temp.lista('b');
select pg_temp.recoge('a', 3);
select pg_temp.cierra('a');
select pg_temp.vuelven(1);
select test.afirmar(pg_temp.costeo() = 'A 3, B 3', 'vuelve el que dejó A: es de A — ' || pg_temp.costeo());
select pg_temp.recoge('b', 2);
select pg_temp.cierra('b');
select test.afirmar(pg_temp.costeo() = 'A 3, B 3', 'B se cierra dejando 1 en el almacén: el que se fue sigue siendo de A — ' || pg_temp.costeo());
rollback to comprado;
-- El que no llega, con los dos cerrados: era de A, y no cambia cuando B regresa uno bueno.
select pg_temp.llegan('oc1', 6);
select pg_temp.recoge('a', 3);
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.recoge('b', 3);
select pg_temp.lista('b');
select pg_temp.cierra('b');
select pg_temp.ya_no_llega();
select test.afirmar(pg_temp.costeo() = 'A 3, B 3', 'el que no llegó era de A — ' || pg_temp.costeo());
select pg_temp.regresa('b', 1);
select test.afirmar(pg_temp.costeo() = 'A 3, B 3', 'B regresa uno bueno: lo de cada uno no cambia — ' || pg_temp.costeo());
rollback to nada;

-- ============================================ 2. La reposición, a quien la esperaba
select pg_temp.pide('a', 'm1', 2);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 5);
select pg_temp.llegan('oc1', 5);
select pg_temp.recoge('a', 2);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2, true);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/0' and pg_temp.esta('b') = 'EN_ATENCION 3/3', 'mientras los repone, los espera A — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
select pg_temp.entra('almacenero');
select public.recibir_reposicion(pg_temp.id('reposición'), pg_temp.id('devolución'), 2, 'GR-659-2');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2/2' and pg_temp.avisos('a') like 'Llegó a almacén · Entró al almacén, para CHK659_A: 2 UND%', 'llega la reposición: se le dice a A — ' || pg_temp.avisos('a'));
select test.afirmar(pg_temp.avisos('b') = 'nada', 'y a B, que ya tenía sus 3, no — ' || pg_temp.avisos('b'));
rollback to nada;

-- ============================================ 3. Lo que ya se compró en otra OC está resuelto
select pg_temp.pide('a', 'm1', 6);
select pg_temp.compra('oc1', 'm1', 6);
select pg_temp.llegan('oc1', 4);
select pg_temp.recoge('a', 4);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 4/2, 2/por comprar', 'los 2 que volvieron se compran otra vez — ' || pg_temp.esta('a'));
select pg_temp.compra('oc2', 'm1', 2);
select pg_temp.llegan('oc2', 2);
select pg_temp.recoge('a', 2, 'm1', 2);
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.ya_no_llega();
select test.afirmar(pg_temp.avisos('a') like 'No llegó todo · 2 UND%', 'los otros 2 de la primera OC ya no llegan: se le dice — ' || pg_temp.avisos('a'));
rollback to nada;
-- Y lo que vuelve después no es de A, que ya resolvió lo que regresó.
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 8);
select pg_temp.llegan('oc1', 8);
select pg_temp.recoge('a', 3);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select pg_temp.compra('oc2', 'm1', 2);
select pg_temp.llegan('oc2', 2);
select pg_temp.lista('a');
select pg_temp.lista('b');
savepoint resuelto;
select pg_temp.vuelven(1, true, 'otra devolución');
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 3/3, 2/2' and pg_temp.esta('b') = 'EN_ATENCION 3/2', 'con reposición, la espera B, que pidió último — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to resuelto;
select pg_temp.vuelven(1, false, 'otra devolución');
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 3/3, 2/2' and pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/por comprar', 'sin ella, la vuelve a comprar B — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 4. Lo que A regresó y se fue lo compra A
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 8);
select pg_temp.llegan('oc1', 5);
select pg_temp.recoge('a', 3);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 3/3, 2/por comprar' and pg_temp.esta('b') = 'EN_ATENCION 3/0', 'los 2 rajados eran de A; B sigue esperando sus 3 — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
select test.afirmar(pg_temp.avisos('a') like 'Por comprar otra vez · 2 UND%' and pg_temp.avisos('b') = 'nada', 'y se le dice a A, no a B — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
select pg_temp.ya_no_llega();
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 3/3, 2/por comprar' and pg_temp.esta('b') = 'EN_ATENCION 3/por comprar', 'los 3 que faltaban tampoco llegan: son los de B — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 5. Dos insumos, comprados como un tercer material
select pg_temp.pide('a', 'm1', 3, 'm2', 4);
select pg_temp.compra('oc1', 'm3', 7);
select pg_temp.llegan('oc1', 2);
select pg_temp.ya_no_llega();
select test.afirmar(pg_temp.avisos('a') like 'Por comprar otra vez · 5 UND de Disco de prueba 659 marca 3 %', 'el aviso nombra lo que se compró — ' || pg_temp.avisos('a'));
rollback to nada;

-- ============================================ 6. Lo que Diseño lee como comprado
select pg_temp.pide('a', 'm1', 6);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 10);
select pg_temp.llegan('oc1', 7);
select pg_temp.recoge('a', 6);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select pg_temp.ya_no_llega();
select pg_temp.entra('diseno');
select test.afirmar((select c.comprado = 4 from public.codigo_interno_materiales_comparados('CHK659_A') c where c.material_id = pg_temp.id('m1')), 'a A, sus 6 menos los 2 que volvieron: comprado 4, aunque siga abierto');
select test.afirmar((select c.comprado = 1 from public.codigo_interno_materiales_comparados('CHK659_B') c where c.material_id = pg_temp.id('m1')), 'a B, el que le llegó: comprado 1, entero');
reset role;
rollback to nada;

-- ============================================ 7. Lo que A regresó no vino de esta compra
select pg_temp.pide('a', 'm1', 2);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm2', 5);
select pg_temp.llegan('oc1', 5);
select pg_temp.lista('a');
select pg_temp.lista('b');
-- Almacén le da 2 de los que había del material pedido, y A los regresa.
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('general'), pg_temp.id('m1'), 2, 'INGRESO_GENERAL', 'Vale general 659', null, 'PEN', null);
reset role;
select pg_temp.recoge('a', 2);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(1);
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 2/2' and pg_temp.esta('b') = 'EN_ATENCION 2/2, 1/por comprar', 'el rajado nadie lo había tocado: es de B, que pidió último — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));

rollback to nada;

-- ============================================ 8. Con los dos ya entregados, a cada uno lo suyo
select pg_temp.pide('a', 'm1', 4);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 7);
select pg_temp.llegan('oc1', 7);
select pg_temp.lista('a');
select pg_temp.lista('b');
select pg_temp.recoge('a', 4);
select pg_temp.recoge('b', 3);
select pg_temp.cierra('a');
select pg_temp.cierra('b');
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('b') = 'nada', 'los 2 que regresó A se le dicen a A — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
-- B regresa uno después. Pidió último, y pasa delante de A en la cuenta: lo ya dicho a A no se
-- puede dar por dicho a B.
select pg_temp.regresa('b', 1);
select pg_temp.vuelven(1, false, 'otra devolución');
select test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 1 UND%', 'el que regresó B se le dice a B — ' || pg_temp.avisos('b'));
select test.afirmar(pg_temp.avisos('a') = 'nada', 'y a A no se le dice otra vez — ' || pg_temp.avisos('a'));
select test.afirmar(pg_temp.costeo() = 'A 2, B 2', 'como en el costeo — ' || pg_temp.costeo());
rollback to nada;
-- Lo que ya no llega lo vuelve a comprar B, que sigue abierto: a A no se le dijo nada, y no se le
-- da por dicho cuando después le falta lo suyo.
select pg_temp.pide('a', 'm1', 1);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 5);
select pg_temp.llegan('oc1', 2);
select pg_temp.ya_no_llega();
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 1/1, 3/por comprar' and pg_temp.avisos('a') = 'nada', 'los 3 que no llegan son de B — ' || pg_temp.esta('b') || ' · ' || pg_temp.avisos('a'));
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.vuelven(1);
select test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 1 UND%', 'el que vuelve es el que A no recogió — ' || pg_temp.avisos('a'));
rollback to nada;
-- Lo de A ya se le dijo. Lo que regresó B volvió para que lo repongan, y después ya no se repone: es
-- todo de B, aunque se le hubiera ido antes de saberlo.
select pg_temp.pide('a', 'm1', 3);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 7);
select pg_temp.llegan('oc1', 7);
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.vuelven(1);
select test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 1 UND%', 'primero vuelve uno de los que dejó A — ' || pg_temp.avisos('a'));
select pg_temp.recoge('b', 4);
select pg_temp.lista('b');
select pg_temp.cierra('b');
select pg_temp.regresa('b', 2);
select pg_temp.vuelven(2, true, 'otra devolución');
select pg_temp.entra('comprador');
select public.dejar_de_esperar_reposicion(pg_temp.id('otra devolución'), 'El proveedor ya no tiene stock');
reset role;
select test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('a') = 'nada', 'ya no los reponen: los 2 son de B — ' || pg_temp.avisos('b') || ' · ' || pg_temp.avisos('a'));
select test.afirmar(pg_temp.costeo() = 'A 2, B 2', 'como en el costeo — ' || pg_temp.costeo());
rollback to nada;
-- Lo que se le dijo a A cuando B seguía abierto se queda con A: cerrarse B no lo vuelve de B.
create or replace function pg_temp.dejan(p_de_a numeric, p_de_b numeric, p_que_no_llega boolean default false) returns void language plpgsql as $$
begin
  perform pg_temp.pide('a', 'm1', 4);
  perform pg_temp.pide('b', 'm1', 3);
  perform pg_temp.compra('oc1', 'm1', 7);
  perform pg_temp.llegan('oc1', case when p_que_no_llega then 6 else 7 end);
  perform pg_temp.recoge('a', 4 - p_de_a);
  if p_que_no_llega then
    -- El séptimo lo puso Almacén de su stock para marcarlo listo, y A lo dejó.
    perform pg_temp.entra('almacenero');
    perform public.registrar_ingreso_almacen(pg_temp.id('general'), pg_temp.id('m1'), 1, 'INGRESO_GENERAL', 'Vale general 659', null, 'PEN', null);
    reset role;
  end if;
  perform pg_temp.lista('a');
  perform pg_temp.cierra('a');
  if p_que_no_llega then perform pg_temp.ya_no_llega(); else perform pg_temp.vuelven(1); end if;
  perform test.afirmar(pg_temp.avisos('a') like case when p_que_no_llega then 'No llegó todo · 1 UND%' else 'Devuelto sin reponer · 1 UND%' end, 'a A, que dejó uno, se le dice — ' || pg_temp.avisos('a'));
  perform pg_temp.recoge('b', 3 - p_de_b);
  perform pg_temp.lista('b');
  perform pg_temp.cierra('b');
  perform pg_temp.vuelven(1, false, 'otra devolución');
  perform test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 1 UND%' and pg_temp.avisos('a') = 'nada', 'y después el que dejó B se le dice a B — ' || pg_temp.avisos('b') || ' · ' || pg_temp.avisos('a'));
  perform test.afirmar(pg_temp.costeo() = 'A 3, B 2', 'como en el costeo — ' || pg_temp.costeo());
end $$;
savepoint dejan;
select pg_temp.dejan(1, 1);
rollback to dejan;
select pg_temp.dejan(1, 2);
rollback to dejan;
select pg_temp.dejan(1, 1, true);
rollback to nada;
-- B recogió y regresó antes de cerrarse; A no recogió nada.
select pg_temp.pide('a', 'm1', 2);
select pg_temp.pide('b', 'm1', 2);
select pg_temp.compra('oc1', 'm1', 4);
select pg_temp.llegan('oc1', 4);
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.recoge('b', 2);
select pg_temp.regresa('b', 2);
select pg_temp.vuelven(2);
select test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('b') = 'nada', 'con B esperando los suyos, los 2 que vuelven son de A — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
select pg_temp.lista('b');
select pg_temp.cierra('b');
select pg_temp.vuelven(2, false, 'otra devolución');
select test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('a') = 'nada', 'y los otros 2, de B — ' || pg_temp.avisos('b') || ' · ' || pg_temp.avisos('a'));
rollback to nada;
-- Lo que B regresó todavía lo repone el proveedor; lo que regresa A después, no.
select pg_temp.pide('a', 'm1', 3);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 7);
select pg_temp.llegan('oc1', 7);
select pg_temp.lista('a');
select pg_temp.lista('b');
select pg_temp.recoge('a', 3);
select pg_temp.recoge('b', 4);
select pg_temp.cierra('a');
select pg_temp.cierra('b');
select pg_temp.regresa('b', 2);
select pg_temp.vuelven(2, true);
select pg_temp.regresa('a', 1);
select pg_temp.vuelven(1, false, 'otra devolución');
select test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 1 UND%' and pg_temp.avisos('b') = 'nada', 'el que no se repone es el de A — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
select test.afirmar(pg_temp.costeo() = 'A 2, B 4', 'los de B vienen: su costeo no baja — ' || pg_temp.costeo());
rollback to nada;
-- A espera la reposición de sus 2; los 2 de B no se reponen y se le dice. Después el proveedor tampoco
-- repone los de A: es a A a quien se le dice, y a B no se le repite. Pida quien pida primero.
create or replace function pg_temp.ya_no_repone(p_primero text) returns void language plpgsql as $$
begin
  perform pg_temp.pide(p_primero, 'm1', 2);
  perform pg_temp.pide(case p_primero when 'a' then 'b' else 'a' end, 'm1', 2);
  perform pg_temp.compra('oc1', 'm1', 4);
  perform pg_temp.llegan('oc1', 4);
  perform pg_temp.recoge('a', 2);
  perform pg_temp.recoge('b', 2);
  perform pg_temp.lista('a');
  perform pg_temp.lista('b');
  perform pg_temp.cierra('a');
  perform pg_temp.cierra('b');
  perform pg_temp.regresa('a', 2);
  perform pg_temp.vuelven(2, true);
  perform pg_temp.regresa('b', 2);
  perform pg_temp.vuelven(2, false, 'otra devolución');
  perform test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('a') = 'nada', 'primero, los 2 de B — ' || pg_temp.avisos('b') || ' · ' || pg_temp.avisos('a'));
  perform pg_temp.entra('comprador');
  perform public.dejar_de_esperar_reposicion(pg_temp.id('devolución'), 'El proveedor ya no tiene stock');
  reset role;
  perform test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('b') = 'nada', 'ya no reponen los de A: se le dice a A, no otra vez a B — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
  perform test.afirmar(pg_temp.costeo() = 'A 0, B 0', 'como en el costeo — ' || pg_temp.costeo());
  perform test.afirmar((select max(l.devuelto_sin_reponer + l.sin_llegar) from public.requerimiento_lineas l where l.requerimiento_id in (pg_temp.id('a'), pg_temp.id('b'))) = 2,
    'a nadie se le anota más de lo que pidió');
end $$;
savepoint repone;
select pg_temp.ya_no_repone('b');
rollback to repone;
select pg_temp.ya_no_repone('a');
rollback to nada;
-- A cerrado sin recoger sus 2; B regresó malos los suyos y se le dijo; C, abierto, regresa 1 de 3.
-- Vuelven 3: uno es de C, que lo compra otra vez, y los otros 2 son los que dejó A.
create or replace function pg_temp.con_c(p_orden text[]) returns void language plpgsql as $$
declare v text;
begin
  foreach v in array p_orden loop
    perform pg_temp.pide(v, 'm1', case v when 'c' then 3 else 2 end);
  end loop;
  perform pg_temp.compra('oc1', 'm1', 7);
  perform pg_temp.llegan('oc1', 7);
  perform pg_temp.lista('a');
  perform pg_temp.cierra('a');
  perform pg_temp.lista('b');
  perform pg_temp.recoge('b', 2);
  perform pg_temp.cierra('b');
  perform pg_temp.regresa('b', 2);
  perform pg_temp.vuelven(2);
  perform test.afirmar(pg_temp.avisos('b') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('a') = 'nada', 'vuelven los 2 de B — ' || pg_temp.avisos('b') || ' · ' || pg_temp.avisos('a'));
  perform pg_temp.recoge('c', 1);
  perform pg_temp.regresa('c', 1);
  perform pg_temp.vuelven(3, false, 'otra devolución');
  perform test.afirmar(pg_temp.avisos('c') like 'Por comprar otra vez · 1 UND%', 'C compra otra vez el suyo — ' || pg_temp.avisos('c'));
  perform test.afirmar(pg_temp.avisos('a') like 'Devuelto sin reponer · 2 UND%' and pg_temp.avisos('b') = 'nada', 'y los otros 2 son los de A, no de B otra vez — ' || pg_temp.avisos('a') || ' · ' || pg_temp.avisos('b'));
end $$;
savepoint tres;
select pg_temp.con_c(array['a', 'b', 'c']);
rollback to tres;
select pg_temp.con_c(array['c', 'b', 'a']);
rollback to nada;
-- Uno de cada uno volvió y uno no llegó: a cada código le quedan 2, en el costeo y en la lista de Diseño.
select pg_temp.pide('b', 'm1', 3);
select pg_temp.pide('a', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 7);
select pg_temp.llegan('oc1', 6);
select pg_temp.recoge('a', 3);
select pg_temp.recoge('b', 3);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('general'), pg_temp.id('m1'), 1, 'INGRESO_GENERAL', 'Vale general 659', null, 'PEN', null);
reset role;
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.lista('b');
select pg_temp.cierra('b');
select pg_temp.regresa('a', 1);
select pg_temp.vuelven(1, true);
select pg_temp.regresa('b', 1);
select pg_temp.vuelven(1, false, 'otra devolución');
select pg_temp.ya_no_llega();
select pg_temp.entra('comprador');
select public.dejar_de_esperar_reposicion(pg_temp.id('devolución'), 'El proveedor ya no tiene stock');
reset role;
select test.afirmar(pg_temp.costeo() = 'A 2, B 2', 'el costeo, con lo que le quedó a cada uno — ' || pg_temp.costeo());
select pg_temp.entra('diseno');
select test.afirmar((select c.comprado = 2 from public.codigo_interno_materiales_comparados('CHK659_A') c where c.material_id = pg_temp.id('m1')), 'y Diseño lee lo mismo: a A le quedan 2');
select test.afirmar((select c.comprado = 2 from public.codigo_interno_materiales_comparados('CHK659_B') c where c.material_id = pg_temp.id('m1')), 'y a B, 2');
reset role;
rollback to nada;

-- ============================================ 9. Diseño, con A ya entregado y lo suyo comprado otra vez
select pg_temp.pide('a', 'm1', 6);
select pg_temp.pide('b', 'm1', 3);
select pg_temp.compra('oc1', 'm1', 9);
select pg_temp.llegan('oc1', 7);
select pg_temp.recoge('b', 3);
select pg_temp.lista('b');
select pg_temp.cierra('b');
select pg_temp.recoge('a', 4);
select pg_temp.regresa('a', 2);
select pg_temp.vuelven(2);
select pg_temp.compra('oc2', 'm1', 2);
select pg_temp.llegan('oc2', 2);
select pg_temp.recoge('a', 2, 'm1', 2);
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.ya_no_llega();
select pg_temp.entra('diseno');
select test.afirmar((select c.comprado = 4 from public.codigo_interno_materiales_comparados('CHK659_A') c where c.material_id = pg_temp.id('m1')), 'a A le quedan 2 de la primera y 2 de la segunda: comprado 4');
select test.afirmar((select c.comprado = 3 from public.codigo_interno_materiales_comparados('CHK659_B') c where c.material_id = pg_temp.id('m1')), 'y a B sus 3');
reset role;
rollback to nada;
-- Lo que A dejó: uno volvió al proveedor y otro nunca llegó. Ninguno de los dos cuenta como comprado.
select pg_temp.pide('a', 'm1', 4);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 'm1', 8);
select pg_temp.llegan('oc1', 7);
select pg_temp.recoge('a', 2);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('general'), pg_temp.id('m1'), 1, 'INGRESO_GENERAL', 'Vale general 659', null, 'PEN', null);
reset role;
select pg_temp.lista('a');
select pg_temp.cierra('a');
select pg_temp.vuelven(1);
select pg_temp.ya_no_llega();
select pg_temp.entra('diseno');
select test.afirmar((select c.comprado = 2 from public.codigo_interno_materiales_comparados('CHK659_A') c where c.material_id = pg_temp.id('m1')), 'a A le quedan los 2 que recogió');
select test.afirmar((select c.comprado = 4 from public.codigo_interno_materiales_comparados('CHK659_B') c where c.material_id = pg_temp.id('m1')), 'y a B sus 4, no más de lo que pidió');
reset role;

rollback;
