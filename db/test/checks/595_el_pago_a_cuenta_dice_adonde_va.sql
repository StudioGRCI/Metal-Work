-- Regla 24, entrega 24B (migración 20270127100000): las pantallas dicen adónde
-- va lo que Tesorería paga a cuenta. Tres lecturas:
--   · facturas_que_toman_el_pago_a_cuenta(oc): antes de pagar, las facturas
--     del proveedor con saldo que tomarían el pago, en el orden en que la base
--     las toma (primero las de esa OC, después las demás del RUC por emisión),
--     con sus OC y su saldo. Solo quien paga (Tesorería).
--   · anticipos_sin_descontar(): lo pagado a cuenta que ninguna factura tomó
--     todavía, por OC. Lo lee quien tiene adquisiciones.ver: Contabilidad (su
--     pendiente), Tesorería, Gerencia y Logística; Costos no.
--   · lo_que_falta_pagar_de_las_compras(ocs): lo que falta pagar de cada OC sin el
--     tope del pago a cuenta, igual para todos los que leen Por pagar.
-- Cada paso con el rol que lo da y `set local role authenticated`. Termina en rollback.
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'COMPRADOR:LOG', 'ALMACENERO:ALM', 'GERENTE:GGE', 'CONTABILIDAD:CON', 'TESORERIA:TES', 'COSTOS:CON'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.595@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 595', lower(replace(v, ':', '.')) || '.595@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK595-PLA', 'Plancha LAF 3 mm 4x8 (595)', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060005995' || d, 'PROVEEDOR DE PRUEBA 595', 'Av. Argentina 595, Lima', '999 595 001'
    from generate_series(0, 9) d where public.ruc_es_valido('2060005995' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.pv', v, true);
  foreach v in array array['rq', 'oa', 'ob', 'oc', 'od', 'fa', 'fb', 'pc', 'pd', 'xa'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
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
create or replace function pg_temp.nombre(p_oc text) returns text language sql as $$
  select public.nombre_de_oc(o.numero, o.referencia) from public.ordenes_compra_materiales o where o.id = pg_temp.id(p_oc);
$$;
create or replace function pg_temp.generar(p_oc text, p_item smallint) returns uuid language sql as $$
  select test.compra_de_un_rq(pg_temp.id(p_oc), pg_temp.id('rq'), array[p_item], pg_temp.id('pv'), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, 'CONTADO', 0, 'PEN', true);
$$;
create or replace function pg_temp.registrar_factura(p_fact text, p_oc text, p_numero text, p_emision date) returns uuid language plpgsql as $$
begin
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
  select pg_temp.id(p_fact), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, p_numero, p_emision, p_emision, 'PEN',
         current_setting('prueba.total')::numeric, 'CONTADO'  -- las cuatro OC valen lo mismo (total_orden_compra es interna)
    from public.proveedores p where p.id = pg_temp.id('pv');
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_fact) || '/comprobante.pdf', pg_temp.id('contabilidad'),
          pg_temp.id('contabilidad')::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values (pg_temp.id(p_fact), pg_temp.id(p_oc), false);
  update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf' where id = pg_temp.id(p_fact);
  return pg_temp.id(p_fact);
end $$;
create or replace function pg_temp.pagar(p_pago text, p_oc text, p_monto numeric) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('pagos-compras', v_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  perform public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id(p_oc), 'El proveedor no despacha sin el adelanto');
  return public.registrar_pago_compra(pg_temp.id(p_pago), pg_temp.id(p_oc), current_setting('prueba.hoy')::date,
    p_monto, false, 'OP-595', null, v_ruta, current_setting('prueba.caja')::uuid, null);
end $$;
-- Tesorería paga parte de una factura en «Facturas por pagar».
create or replace function pg_temp.pagar_factura(p_pago text, p_fact text, p_monto numeric) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_fact) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('pagos-facturas', v_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return public.registrar_pago_factura(pg_temp.id(p_pago), pg_temp.id(p_fact), current_setting('prueba.hoy')::date, p_monto,
    'OP-595-F', v_ruta, current_setting('prueba.caja')::uuid, null);
end $$;
create or replace function pg_temp.tomarian(p_oc text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.adquisicion_id, 'ordenes', f.ordenes, 'saldo', f.saldo, 'suya', f.de_su_oc)), '[]')
    from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id(p_oc)) f;
$$;

-- ============================================ 1. Cuatro OC de contado del mismo proveedor, aprobadas
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq'), pg_temp.id('area_mtz'), 'PLA_SR_O4_1_26/23', 'Armado del chasis (595)', null,
  (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')))
     from generate_series(1, 4) n));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.metrado_autorizado();
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.generar('oa', 1::smallint), pg_temp.generar('ob', 2::smallint), pg_temp.generar('oc', 3::smallint), pg_temp.generar('od', 4::smallint);
set constraints all immediate;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oa', 'ob', 'oc', 'od']) x;
reset role;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.total', public.total_orden_compra(pg_temp.id('oa'))::text, true);
-- Contabilidad registra las facturas de la A (emitida antes) y de la B.
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fa', 'oa', 'F595-001', current_setting('prueba.hoy')::date - 3);
select pg_temp.registrar_factura('fb', 'ob', 'F595-002', current_setting('prueba.hoy')::date - 1);
reset role;

-- ============================================ 2. Antes de pagar: qué facturas lo tomarían y en qué orden
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select jsonb_agg(e->'id') from jsonb_array_elements(pg_temp.tomarian('oc')) e)
    = jsonb_build_array(pg_temp.id('fa'), pg_temp.id('fb')),
  'para la OC C, la ventana nombra las dos facturas del proveedor, la emitida antes primero (el orden de la base)');
select test.afirmar(
  (select bool_and(not (e->>'suya')::boolean) and bool_and((e->>'saldo')::numeric = current_setting('prueba.total')::numeric)
     from jsonb_array_elements(pg_temp.tomarian('oc')) e),
  'ninguna es de la OC C, y cada una con su saldo entero');
select test.afirmar(
  (pg_temp.tomarian('oc')->0->>'ordenes') = pg_temp.nombre('oa') and (pg_temp.tomarian('oc')->1->>'ordenes') = pg_temp.nombre('ob'),
  'cada una dice su OC');
select test.afirmar(
  (pg_temp.tomarian('ob')->0->>'id')::uuid = pg_temp.id('fb') and (pg_temp.tomarian('ob')->0->>'suya')::boolean,
  'para la OC B, su propia factura va primero aunque se emitió después');
select test.afirmar(jsonb_array_length((select coalesce(jsonb_agg(a), '[]') from public.anticipos_sin_descontar() a
                                         where a.orden_compra_id in (pg_temp.id('oc'), pg_temp.id('od')))) = 0,
  'sin pagos, nada a cuenta sin descontar');

-- ============================================ 3. Paga la C: la toman las dos facturas, en ese orden
-- A la de la A le quedan S/ 26.57 (Tesorería pagó el resto por ella): los S/ 100 se reparten entre las dos.
select pg_temp.pagar_factura('xa', 'fa', current_setting('prueba.total')::numeric - 26.57);
select test.afirmar((pg_temp.tomarian('oc')->0->>'saldo')::numeric = 26.57, 'la ventana ve el saldo que le queda a la de la A');
select test.afirmar(pg_temp.pagar('pc', 'oc', 100) = pg_temp.id('pc'), 'Tesorería paga a cuenta S/ 100 de la OC C');
reset role;
select test.afirmar(
  (select coalesce(sum(x.monto), 0) from public.pagos_adquisicion x where x.pago_orden_compra_id = pg_temp.id('pc') and x.adquisicion_id = pg_temp.id('fa') and x.anulado_en is null)
    = 26.57
  and (select coalesce(sum(x.monto), 0) from public.pagos_adquisicion x where x.pago_orden_compra_id = pg_temp.id('pc') and x.adquisicion_id = pg_temp.id('fb') and x.anulado_en is null)
    = 73.43,
  'la base reparte como dijo la ventana: lo que le quedaba a la de la A, y S/ 73.43 a la de la B');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  jsonb_array_length(pg_temp.tomarian('od')) = 1 and (pg_temp.tomarian('od')->0->>'id')::uuid = pg_temp.id('fb')
  and (pg_temp.tomarian('od')->0->>'saldo')::numeric = current_setting('prueba.total')::numeric - 73.43,
  'para la OC D queda solo la factura de la B, con su saldo menor');
select test.afirmar((pg_temp.tomarian('od')->0->>'ordenes') = pg_temp.nombre('ob'),
  'y la factura sigue nombrando solo su OC: la C le dio un anticipo, no es de ella');

-- ============================================ 4. Paga la D de más: 7 quedan a cuenta, el pendiente de Contabilidad
select test.afirmar(pg_temp.pagar('pd', 'od', current_setting('prueba.total')::numeric - 73.43 + 7) = pg_temp.id('pd'), 'Tesorería paga a cuenta la OC D');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(a.monto = 7 and a.oc = pg_temp.nombre('od') and a.moneda = 'PEN'
                                    and a.ruc = (select numero_documento from public.proveedores where id = pg_temp.id('pv')))
     from public.anticipos_sin_descontar() a where a.orden_compra_id in (pg_temp.id('oc'), pg_temp.id('od'))),
  'Contabilidad lee su pendiente con su rol: S/ 7.00 de la OC D, con el RUC y la moneda que la próxima factura descuenta');
select test.debe_fallar($$ select * from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id('od')) $$,
  'la vista previa del pago es de Tesorería: Contabilidad no la lee', 'permiso');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.anticipos_sin_descontar() a where a.orden_compra_id = pg_temp.id('od')),
  'Gerencia lo consulta');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.anticipos_sin_descontar() a where a.orden_compra_id = pg_temp.id('od')),
  'Tesorería también');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.anticipos_sin_descontar() a where a.orden_compra_id = pg_temp.id('od')),
  'Logística, que anexa la factura, también: tiene `adquisiciones.ver`');
select test.debe_fallar($$ select * from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id('od')) $$, 'pero no la vista previa del pago', 'permiso');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($$ select * from public.anticipos_sin_descontar() $$, 'Almacén no lee lo pagado a los proveedores', 'permiso');
select test.debe_fallar($$ select * from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id('od')) $$, 'ni la vista previa del pago', 'permiso');
reset role;
-- Costos tiene `tesoreria.ver_documentos` y no `adquisiciones.ver`: no lee las facturas ni sus pagos en las tablas, y
-- tampoco por estas dos funciones (la puerta que vio la auditoría de la 24B).
select pg_temp.como('costos');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.pagos_adquisicion where pago_orden_compra_id = pg_temp.id('pc')),
  'Costos no lee en la tabla lo que tomaron las facturas');
select test.debe_fallar($$ select * from public.anticipos_sin_descontar() $$, 'ni lo que sigue sin tomar, por la función', 'permiso');
select test.debe_fallar($$ select * from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id('od')) $$, 'ni la vista previa del pago', 'permiso');
reset role;

-- ============================================ 4b. Lo que falta pagar de cada OC, sin el tope del pago a cuenta
-- La C pagó 100 y se los llevaron las facturas de la A y la B: no debe menos por eso, su factura llega entera.
-- La D pagó lo que le quedaba a la de la B y 7 más: falta lo que falta facturar menos esos 7. El tope (`por_pagar`)
-- es otro: lo que todavía se puede pagar a cuenta. Tesorería y Costos leen la misma cifra.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc')]) f) = current_setting('prueba.total')::numeric
  and (select c.por_pagar from public.compras_con_factura_sin_registrar() c where c.id = pg_temp.id('oc')) = current_setting('prueba.total')::numeric - 100,
  'a la OC C le falta su total aunque pagó 100 a cuenta (otras facturas se los llevaron); su tope a cuenta es el total menos 100');
select test.afirmar(
  (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('od')]) f) = current_setting('prueba.total')::numeric - 7,
  'a la OC D le falta su total menos los 7 que siguen a cuenta');
reset role;
select pg_temp.como('costos');
set local role authenticated;
select test.afirmar(
  (select array_agg(f.falta order by f.falta) from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc'), pg_temp.id('od')]) f)
    = array[current_setting('prueba.total')::numeric - 7, current_setting('prueba.total')::numeric],
  'Costos, que consulta Por pagar, lee la misma cifra sin leer las tomas');
reset role;
-- Logística dice que 1 de las 3 planchas de la C ya no llega (PR 456): lo que falta pagar baja lo que vale esa
-- plancha con IGV (120.50 + 21.69 = 142.19), como todas las cuentas de lo que se paga. Partía del total de la
-- OC y pedía pagar lo que no llegó (migración 20270130110000). Se marca saltando los disparadores: la función
-- solo mira `no_llega` (cómo se marca y qué exige, en los checks 653 y 656), y después se devuelve.
set local session_replication_role = replica;
update public.orden_compra_material_detalles
   set no_llega = 1, no_llega_en = now(), no_llega_por = pg_temp.id('comprador'), no_llega_motivo = 'El proveedor ya no tiene esa plancha'
 where orden_compra_id = pg_temp.id('oc');
set local session_replication_role = origin;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc')]) f) = current_setting('prueba.total')::numeric - 142.19
  and (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc')]) f) = public.lo_que_se_paga_de_la_compra(pg_temp.id('oc')),
  'con una plancha que ya no llega, a la OC C le falta su total menos esa plancha (142.19), no el total');
select test.afirmar(
  (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('od')]) f) = current_setting('prueba.total')::numeric - 7,
  'y la D, a la que le llega todo, sigue igual');
-- La fila resta el tope de lo que falta para decir cuánto se paga por su factura: el tope también baja esa plancha.
select test.afirmar(
  (select c.por_pagar from public.compras_con_factura_sin_registrar() c where c.id = pg_temp.id('oc')) = current_setting('prueba.total')::numeric - 142.19 - 100,
  'y su tope a cuenta también: el total menos esa plancha y menos los 100 que pagó');
reset role;
select pg_temp.como('costos');
set local role authenticated;
select test.afirmar(
  (select f.falta from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc')]) f) = current_setting('prueba.total')::numeric - 142.19,
  'Costos, que consulta Por pagar, lee la misma cifra sin esa plancha');
reset role;
set local session_replication_role = replica;
update public.orden_compra_material_detalles set no_llega = 0, no_llega_en = null, no_llega_por = null, no_llega_motivo = null
 where orden_compra_id = pg_temp.id('oc');
set local session_replication_role = origin;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($$ select * from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc')]) $$, 'Almacén no lee lo que falta pagar de las OC', 'permiso');
reset role;
-- Solo las que la lista puede traer: la de crédito no se paga a cuenta, y por ella no se lee nada. Se cambia
-- saltando los disparadores, solo para ver que calla, y se devuelve.
set local session_replication_role = replica;
update public.ordenes_compra_materiales set condicion_pago = 'CREDITO', dias_credito = 30 where id = pg_temp.id('od');
set local session_replication_role = origin;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select array_agg(f.orden_compra_id) from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc'), pg_temp.id('od')]) f) = array[pg_temp.id('oc')],
  'la OC de crédito no sale en lo que falta pagar a cuenta: solo las de contado');
reset role;
set local session_replication_role = replica;
update public.ordenes_compra_materiales set condicion_pago = 'CONTADO', dias_credito = 0 where id = pg_temp.id('od');
set local session_replication_role = origin;

-- ============================================ 5. Sin sesión, y con la regla apagada
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
set local role authenticated;
select test.debe_fallar($$ select * from public.anticipos_sin_descontar() $$, 'sin sesión no se lee nada', 'permiso');
select test.debe_fallar($$ select * from public.facturas_que_toman_el_pago_a_cuenta(pg_temp.id('od')) $$, 'ni la vista previa', 'permiso');
select test.debe_fallar($$ select * from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('od')]) $$, 'ni lo que falta pagar', 'permiso');
reset role;
-- La regla no se apaga escribiendo en la tabla (su disparador lo impide): aquí, saltándolo, solo para ver que callan.
set local session_replication_role = replica;
update public.reglas_entre_areas set gobernada = false, modo = 'FRENA' where codigo = 'FACTURA_REGISTRADA_PARA_PAGAR';
set local session_replication_role = origin;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(jsonb_array_length(pg_temp.tomarian('od')) = 0 and not exists (select 1 from public.anticipos_sin_descontar())
  and not exists (select 1 from public.lo_que_falta_pagar_de_las_compras(array[pg_temp.id('oc'), pg_temp.id('od')])),
  'con la regla apagada, ninguna de las tres dice nada: el pago a cuenta no corre, y la fila sigue con su tope');
reset role;
select test.afirmar(
  not has_function_privilege('anon', 'public.anticipos_sin_descontar()', 'execute')
  and not has_function_privilege('anon', 'public.facturas_que_toman_el_pago_a_cuenta(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.lo_que_falta_pagar_de_las_compras(uuid[])', 'execute'),
  'anon no ejecuta ninguna de las tres');

rollback;
