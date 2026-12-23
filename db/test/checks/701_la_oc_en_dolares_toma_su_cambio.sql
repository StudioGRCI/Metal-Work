-- La OC en dólares toma su monto en soles cuando cambia de moneda y cuando se
-- registra su tipo de cambio (migración 20270110120000; supervisión del
-- 2026-12-23, punto 10). Con la cuenta de cada puesto —nunca ADMIN— y
-- `set local role authenticated`. La regla de aprobación, desde S/ 5,000.
-- Termina en rollback. Las cuentas, a mano: US$ 4,000 × 3.75 = S/ 15,000.
--
--   1. Sin ningún tipo de cambio, una OC en dólares por cada estado: todas sin
--      monto en soles. Administración registra el de mañana (nadie se completa)
--      y el de hoy, mal tecleado (37.50); Contabilidad lo corrige a 3.75. Cada
--      una toma su cifra, la aprobada también su monto aprobado; ninguna cambia
--      de estado, la rechazada y la anulada quedan igual y no sale un aviso.
--   2. La aprobada así completada baja de precio y no vuelve a Gerencia.
--   3. De soles a dólares: la que en soles no pasaba de S/ 5,000 y en dólares
--      sí, espera a Gerencia, con un aviso que no se repite. De vuelta a soles
--      la cifra baja y sigue esperando. La chica sigue sin pedir aprobación.
--   4. Lo que ya no cambiaba de moneda sigue sin cambiar (aprobada, recibida,
--      pagada, con factura), y corregir solo el crédito de una aprobada con el
--      dólar más caro no la devuelve.
--   5. Corregir un cambio alcanza también a la OC que lo tomó de un día viejo y a
--      la que nació en soles otro día; y no mueve la de otro día con igual valor.
--   6. Administración no toca la OC de Logística, ni la moneda ni el precio, y
--      las funciones están cerradas.
--   7. La migración, puesta sobre compras que cambiaron de moneda antes de ella: las
--      corrige y manda a Gerencia la que llega al monto, y no toca la aprobada, la
--      pagada ni la que tiene factura o boleta.
\set ON_ERROR_STOP on
begin;

-- ------------------------------------------------ armazón
do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'CONTABILIDAD:CON', 'ADMINISTRACION:ADM', 'SUPERVISOR:PRD', 'ALMACENERO:ALM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.701@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 701', lower(split_part(v, ':', 1)) || '.701@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 701') = 6,
    'se crearon los seis usuarios del check, uno por puesto');
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create or replace function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Lima')::date $$;

do $$
declare v_ot uuid; v_req uuid; v_mat uuid; v_om uuid; v_det uuid; i int; v text;
begin
  insert into public.ordenes_trabajo (cliente_id, abierta_en_taller, sede_id, descripcion)
  values (null, true, (select id from public.sedes order by creado_en limit 1), 'Prueba de compras · check 701') returning id into v_ot;
  insert into public.requerimientos_materiales (orden_id, area_destino, solicitado_por)
  values (v_ot, 'PRD', pg_temp.id('supervisor')) returning id into v_req;
  for i in 1..16 loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    values ('CHK701-' || i, 'Material de prueba 701 ' || i,
            (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
            (select id from public.unidades_medida where codigo = 'UND')) returning id into v_mat;
    perform set_config('prueba.mat' || i, v_mat::text, true);
    insert into public.ot_materiales (orden_id, material_id, cantidad, area_destino) values (v_ot, v_mat, 10, 'PRD') returning id into v_om;
    insert into public.requerimiento_material_detalles (requerimiento_id, ot_material_id, cantidad_solicitada, aprobacion_diseno, decision_almacen, cantidad_stock)
    values (v_req, v_om, 10, 'APROBADO', 'COMPRA', 0) returning id into v_det;
    update public.requerimiento_material_detalles set aprobacion_diseno = 'APROBADO', decision_almacen = 'COMPRA', cantidad_stock = 0 where id = v_det;
    perform set_config('prueba.det' || i, v_det::text, true);
  end loop;
  -- Un RUC inventado que pasa el dígito verificador.
  insert into public.proveedores (numero_documento, razon_social, creado_por)
  select r, 'PROVEEDOR DE PRUEBA 701', pg_temp.id('comprador')
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(701000, 701200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores p where p.numero_documento = x.r)
   order by r limit 1
  returning id into v_mat;
  perform set_config('prueba.prov', v_mat::text, true);
  update public.regla_aprobacion_compras
     set activa = true, monto_desde = 5000, rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE')
   where unica;
  foreach v in array array['mil', 'aprobada', 'rechazada', 'anulada', 'recibida', 'pagada', 'pasa', 'sin_regla', 'grande', 'directa', 'chica', 'vuelve',
                           'factura', 'dia_viejo', 'nacio_soles', 'otro_dia', 'sin_precio', 'correccion',
                           'antes_usd', 'antes_pen', 'antes_aprobada', 'antes_pagada', 'antes_enlace', 'antes_boleta'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

-- Diez unidades a ese precio. La del requerimiento de una OT pasa por la regla del monto; la directa va siempre a Gerencia.
create or replace function pg_temp.de_rq(p text, p_det int, p_precio numeric, p_moneda text) returns uuid language sql as $$
  select public.emitir_compra_agrupada(pg_temp.id(p), pg_temp.id('prov'), 'COT-701-' || p,
    jsonb_build_array(jsonb_build_object('id', current_setting('prueba.det' || p_det), 'cantidad', 10, 'precio', p_precio)),
    null, 'CONTADO', 0, p_moneda, true, 'PLANTA') $$;
create or replace function pg_temp.directa(p text, p_mat int, p_precio numeric, p_moneda text) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p), pg_temp.id('prov'), null, 'Compra de prueba del check 701',
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat' || p_mat), 'cantidad', 10, 'precio', p_precio)),
    null, 'CONTADO', 0, p_moneda, true, 'PLANTA') $$;
create or replace function pg_temp.moneda(p text, p_moneda text, p_condicion text default 'CONTADO') returns uuid language sql as $$
  select public.fijar_condicion_pago_compra(pg_temp.id(p), p_condicion, case p_condicion when 'CREDITO' then 30 else 0 end, p_moneda) $$;
-- Cómo está: moneda, monto en soles, monto aprobado en soles y aprobación.
create or replace function pg_temp.fila(p text) returns text language sql security definer as $$
  select concat_ws(' ', c.moneda, coalesce(c.monto_pen::text, 'vacío'), coalesce(c.monto_aprobado_pen::text, 'vacío'), c.aprobacion)
    from public.ordenes_compra_materiales c where c.id = pg_temp.id(p) $$;
create or replace function pg_temp.es(p text, p_esperado text, p_mensaje text) returns void language plpgsql as $$
begin
  perform test.afirmar(pg_temp.fila(p) = p_esperado, format('%s (%s: «%s»)', p_mensaje, p, pg_temp.fila(p)));
end $$;
create or replace function pg_temp.avisos() returns bigint language sql security definer as $$ select count(*) from public.notificaciones $$;
create or replace function pg_temp.dias_atras(p text, n int) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.ordenes_compra_materiales
     set creado_en = creado_en - make_interval(days => n), aprobacion_pedida_en = aprobacion_pedida_en - make_interval(days => n)
   where id = pg_temp.id(p);
  set local session_replication_role = origin;
end $$;
set constraints all immediate;

-- ------------------------------------------------ 1. Sin ningún tipo de cambio
select test.afirmar((select count(*) from public.tipos_de_cambio) = 0, 'no hay ningún tipo de cambio registrado');
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('mil', 1, 100, 'USD'), pg_temp.directa('aprobada', 1, 200, 'USD'), pg_temp.directa('rechazada', 2, 10, 'USD'),
       pg_temp.directa('anulada', 3, 10, 'USD'), pg_temp.directa('recibida', 4, 30, 'USD'), pg_temp.directa('pagada', 5, 40, 'USD'),
       pg_temp.de_rq('pasa', 2, 50, 'PEN');
reset role;
select pg_temp.es('pasa', 'PEN 500.00 vacío NO_REQUERIDA', 'la de S/ 500 no pide aprobación');
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.moneda('pasa', 'USD');
reset role;
select pg_temp.es('pasa', 'USD vacío vacío POR_APROBAR', 'en dólares y sin tipo de cambio no se sabe cuánto vale: espera a Gerencia');
update public.regla_aprobacion_compras set activa = false where unica;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('sin_regla', 3, 900, 'USD');
reset role;
update public.regla_aprobacion_compras set activa = true where unica;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['aprobada', 'anulada', 'recibida', 'pagada']) x;
select public.rechazar_compra(pg_temp.id('rechazada'), 'Rechazada por la prueba 701.');
select public.anular_orden_compra(pg_temp.id('anulada'), 'Anulada por la prueba 701.');
reset role;
-- Almacén recibió una y Tesorería pagó otra: solo su marca, que es lo que mira la base.
select set_config('metalwork.recibida_sin_recojo', pg_temp.id('recibida')::text, true);
update public.ordenes_compra_materiales
   set recojo = null, entregado_almacen_en = now(), entregado_almacen_por = pg_temp.id('almacenero')
 where id = pg_temp.id('recibida');
set local session_replication_role = replica;
insert into public.pagos_orden_compra (orden_compra_id, fecha_pago, moneda, monto, pagado_fuera, archivo_mime, archivo_tamano, registrado_por)
values (pg_temp.id('pagada'), pg_temp.hoy(), 'USD', 400, 'Pago de prueba 701', 'application/pdf', 100, pg_temp.id('contabilidad'));
set local session_replication_role = origin;
select test.afirmar((select count(*) from public.ordenes_compra_materiales where moneda = 'USD' and monto_pen is null) >= 8
                    and not exists (select 1 from public.ordenes_compra_materiales where moneda = 'USD' and monto_pen is not null),
  'sin tipo de cambio, ninguna de las OC en dólares tiene monto en soles');
select set_config('prueba.avisos', pg_temp.avisos()::text, true);

select pg_temp.como('administracion');
set local role authenticated;
insert into public.tipos_de_cambio (fecha, compra, venta, registrado_por) values (pg_temp.hoy() + 1, 3.80, 3.90, public.usuario_actual());
reset role;
select pg_temp.es('mil', 'USD vacío vacío POR_APROBAR', 'el cambio de mañana no completa a nadie');
select pg_temp.como('administracion');
set local role authenticated;
insert into public.tipos_de_cambio (fecha, compra, venta, registrado_por) values (pg_temp.hoy(), 3.70, 37.50, public.usuario_actual());
reset role;
select pg_temp.es('mil', 'USD 37500.00 vacío POR_APROBAR', 'Administración registra el de hoy y la que espera toma su monto en soles');
select pg_temp.es('aprobada', 'USD 75000.00 75000.00 APROBADA', 'la aprobada, también su monto aprobado');
select pg_temp.como('contabilidad');
set local role authenticated;
update public.tipos_de_cambio set venta = 3.75 where fecha = pg_temp.hoy();
reset role;
select pg_temp.es('mil', 'USD 3750.00 vacío POR_APROBAR', 'Contabilidad corrige 37.50 a 3.75 y se recalcula; sigue esperando aunque no llegue a S/ 5,000');
select pg_temp.es('pasa', 'USD 1875.00 vacío POR_APROBAR', 'la que pasó a dólares sin cambio, igual');
select pg_temp.es('aprobada', 'USD 7500.00 7500.00 APROBADA', 'la aprobada se recalcula con su monto aprobado y sigue aprobada');
select pg_temp.es('recibida', 'USD 1125.00 1125.00 APROBADA', 'la recibida, igual');
select pg_temp.es('pagada', 'USD 1500.00 1500.00 APROBADA', 'la pagada, igual');
select pg_temp.es('sin_regla', 'USD 33750.00 vacío NO_REQUERIDA', 'la emitida con la regla apagada toma la cifra y no va a Gerencia');
select pg_temp.es('rechazada', 'USD vacío vacío RECHAZADA', 'la rechazada queda como estaba');
select pg_temp.es('anulada', 'USD vacío vacío ANULADA', 'la anulada queda como estaba');
select test.afirmar(pg_temp.avisos() = current_setting('prueba.avisos')::bigint, 'y nada de eso avisa a nadie');
select test.afirmar(coalesce(current_setting('metalwork.completando_monto_pen', true), '') = '', 'la marca de la transacción queda apagada');

-- ------------------------------------------------ 2. La aprobada baja de precio
select pg_temp.como('comprador');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', pg_temp.id('aprobada') || '/' || pg_temp.id('correccion') || '.pdf', public.usuario_actual()::text, '{"mimetype":"application/pdf","size":3072}');
select public.corregir_orden_compra(pg_temp.id('correccion'), pg_temp.id('aprobada'), 'El proveedor bajó el precio',
  pg_temp.id('aprobada') || '/' || pg_temp.id('correccion') || '.pdf', 'j.pdf',
  jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object(
    'detalle_id', (select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('aprobada')), 'precio_unitario', 190))));
reset role;
select pg_temp.es('aprobada', 'USD 7125.00 7500.00 APROBADA', 'aprobada sin tipo de cambio y ya completada: bajar el precio no la devuelve a Gerencia');

-- ------------------------------------------------ 3. La moneda, con el cambio registrado
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('grande', 5, 400, 'PEN'), pg_temp.directa('directa', 6, 400, 'PEN'), pg_temp.de_rq('chica', 6, 10, 'PEN'), pg_temp.de_rq('vuelve', 7, 400, 'USD');
reset role;
select pg_temp.es('grande', 'PEN 4000.00 vacío NO_REQUERIDA', 'la de S/ 4,000 no pide aprobación');
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.moneda(x, 'USD') from unnest(array['grande', 'directa', 'chica']) x;
reset role;
select pg_temp.es('grande', 'USD 15000.00 vacío POR_APROBAR', 'pasada a US$ 4,000 vale S/ 15,000 y espera a Gerencia');
select pg_temp.es('directa', 'USD 15000.00 vacío POR_APROBAR', 'la directa, que ya esperaba, dice lo que vale');
select pg_temp.es('chica', 'USD 375.00 vacío NO_REQUERIDA', 'la de US$ 100 no llega al monto y sigue sin pedirla');
select test.afirmar((select count(*) from public.notificaciones where origen_id = pg_temp.id('grande') and usuario_id = pg_temp.id('gerente') and cuerpo like '%S/ 15,000.00%') = 1,
  'Gerencia recibe un aviso, con el monto en soles');
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.moneda('grande', 'USD');
select pg_temp.moneda('vuelve', 'PEN');
reset role;
select test.afirmar((select count(*) from public.notificaciones where origen_id = pg_temp.id('grande') and usuario_id = pg_temp.id('gerente')) = 1, 'guardarla otra vez no lo repite');
select pg_temp.es('vuelve', 'PEN 4000.00 vacío POR_APROBAR', 'de vuelta a soles la cifra baja, y la que esperaba sigue esperando');
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select monto_pen from public.documentos_por_aprobar() where id = pg_temp.id('grande')) = 15000, 'la bandeja de Gerencia dice S/ 15,000');
select public.aprobar_compra(pg_temp.id('grande'));
reset role;
select pg_temp.es('grande', 'USD 15000.00 15000.00 APROBADA', 'y la aprueba por lo que vale');

-- ------------------------------------------------ 4. Lo que ya no cambiaba de moneda
set local session_replication_role = replica;
update public.tipos_de_cambio set venta = 4.10 where fecha = pg_temp.hoy();
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.moneda('grande', 'USD', 'CREDITO');
reset role;
select pg_temp.es('grande', 'USD 15000.00 15000.00 APROBADA', 'con el dólar más caro, corregir solo el crédito de la aprobada no la devuelve a Gerencia');
set local session_replication_role = replica;
update public.tipos_de_cambio set venta = 3.75 where fecha = pg_temp.hoy();
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('factura', 8, 10, 'PEN');
reset role;
set local session_replication_role = replica;
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values (gen_random_uuid(), pg_temp.id('factura'));
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''PEN'')', pg_temp.id('grande')), 'la aprobada no cambia de moneda');
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''PEN'')', pg_temp.id('recibida')), 'la recibida, tampoco');
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''PEN'')', pg_temp.id('pagada')), 'la pagada, tampoco', 'ya tiene un pago de Tesorería');
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''USD'')', pg_temp.id('factura')), 'la que ya tiene factura, tampoco', 'ya tiene factura en Adquisiciones');
-- La que Gerencia rechazó con Logística mirando: guardar le cambiaba el pago y la moneda.
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CREDITO'', 30, ''PEN'')', pg_temp.id('rechazada')), 'la rechazada, tampoco', 'está rechazada');
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CREDITO'', 30, ''USD'')', pg_temp.id('rechazada')), 'ni siquiera su plazo', 'está rechazada');
reset role;
select pg_temp.es('rechazada', 'USD vacío vacío RECHAZADA', 'y queda como la vio Gerencia');
select pg_temp.es('factura', 'PEN 100.00 vacío NO_REQUERIDA', 'y queda como estaba');

-- ------------------------------------------------ 5. Corregir un cambio de otro día
set local session_replication_role = replica;
delete from public.tipos_de_cambio;
set local session_replication_role = origin;
insert into public.tipos_de_cambio (fecha, compra, venta, registrado_por) values (pg_temp.hoy() - 20, 3.70, 37.50, pg_temp.id('contabilidad'));
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('dia_viejo', 9, 100, 'USD'), pg_temp.de_rq('nacio_soles', 10, 100, 'PEN');
reset role;
select pg_temp.dias_atras('dia_viejo', 5), pg_temp.dias_atras('nacio_soles', 8);
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.moneda('nacio_soles', 'USD');
reset role;
select pg_temp.es('dia_viejo', 'USD 37500.00 vacío POR_APROBAR', 'sin cambio reciente, la OC toma el último, de hace veinte días');
select pg_temp.como('contabilidad');
set local role authenticated;
update public.tipos_de_cambio set venta = 3.75 where fecha = pg_temp.hoy() - 20;
reset role;
select pg_temp.es('dia_viejo', 'USD 3750.00 vacío POR_APROBAR', 'corregido ese cambio, la alcanza aunque sea de más de diez días antes');
select pg_temp.es('nacio_soles', 'USD 3750.00 vacío POR_APROBAR', 'y a la que nació en soles hace ocho días y hoy pasó a dólares');
insert into public.tipos_de_cambio (fecha, compra, venta, registrado_por)
values (pg_temp.hoy() - 1, 3.70, 3.80, pg_temp.id('contabilidad')), (pg_temp.hoy(), 3.70, 3.80, pg_temp.id('contabilidad'));
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('otro_dia', 11, 200, 'USD');
reset role;
select pg_temp.es('otro_dia', 'USD 7600.00 vacío POR_APROBAR', 'la de hoy, con el cambio de hoy');
select pg_temp.como('contabilidad');
set local role authenticated;
update public.tipos_de_cambio set venta = 3.90 where fecha = pg_temp.hoy() - 1;
reset role;
select pg_temp.es('otro_dia', 'USD 7600.00 vacío POR_APROBAR', 'corregir el de ayer, que tenía el mismo valor, no la mueve');

-- ------------------------------------------------ 6. Administración y las funciones
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('sin_precio', 12, 10, 'PEN');
reset role;
set local session_replication_role = replica;
update public.orden_compra_material_detalles set precio_unitario = null where orden_compra_id = pg_temp.id('sin_precio');
set local session_replication_role = origin;
select set_config('prueba.linea', (select id::text from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('sin_precio')), true);
select pg_temp.como('administracion');
set local role authenticated;
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''PEN'')', pg_temp.id('chica')), 'Administración no cambia la moneda de una OC de Logística', 'no nace de un RQA');
select test.debe_fallar(format('select public.fijar_precio_compra_material(%L, 5, false)', pg_temp.id('linea')), 'ni le pone precio', 'no nace de un RQA');
select test.debe_fallar('select public.completar_monto_pen_de_compras()', 'completar está cerrada para quien tiene sesión', 'permission denied');
select test.debe_fallar('select public.recalcular_monto_pen_de_compras(current_date, 1, 2)', 'recalcular, también', 'permission denied');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar(format('select public.fijar_condicion_pago_compra(%L, ''CONTADO'', 0, ''USD'')', pg_temp.id('sin_precio')), 'Contabilidad no cambia la moneda de una compra');
reset role;
select test.afirmar(not exists (
  select 1 from unnest(array['fn_compra_cambia_de_moneda', 'completar_monto_pen_de_compras', 'recalcular_monto_pen_de_compras', 'fn_tipo_de_cambio_completa_compras']) f
    join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
   where has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')),
  'ninguna de las cuatro la llama la gente: las llama la base');

-- ------------------------------------------------ 7. Las que cambiaron de moneda antes de la migración
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.de_rq('antes_usd', 13, 400, 'PEN'), pg_temp.de_rq('antes_pen', 14, 400, 'USD'), pg_temp.directa('antes_aprobada', 7, 400, 'PEN'),
       pg_temp.directa('antes_pagada', 8, 400, 'PEN'), pg_temp.directa('antes_enlace', 9, 400, 'PEN'), pg_temp.directa('antes_boleta', 10, 400, 'PEN');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('antes_aprobada'));
reset role;
select pg_temp.es('antes_usd', 'PEN 4000.00 vacío NO_REQUERIDA', 'S/ 4,000 no pide aprobación');
-- Como quedaban antes: la moneda cambiaba y la cifra no.
set local session_replication_role = replica;
update public.ordenes_compra_materiales set moneda = case moneda when 'PEN' then 'USD' else 'PEN' end
 where id in (pg_temp.id('antes_usd'), pg_temp.id('antes_pen'), pg_temp.id('antes_aprobada'), pg_temp.id('antes_pagada'), pg_temp.id('antes_enlace'), pg_temp.id('antes_boleta'));
insert into public.pagos_orden_compra (orden_compra_id, fecha_pago, moneda, monto, pagado_fuera, archivo_mime, archivo_tamano, registrado_por)
values (pg_temp.id('antes_pagada'), pg_temp.hoy(), 'USD', 4000, 'Pago de prueba 701', 'application/pdf', 100, pg_temp.id('contabilidad'));
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values (gen_random_uuid(), pg_temp.id('antes_enlace'));
insert into public.documentos_compra_material (orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
values (pg_temp.id('antes_boleta'), 'COMPROBANTE', 'boleta.pdf', 'prueba-701/boleta.pdf', 'application/pdf', 100, pg_temp.id('comprador'), 'B001-701', pg_temp.hoy(), 100, true);
set local session_replication_role = origin;
select pg_temp.es('antes_usd', 'USD 4000.00 vacío NO_REQUERIDA', 'antes, US$ 4,000 contaban S/ 4,000');
-- Quien aplica la migración no tiene sesión de nadie.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
\ir ../../../supabase/migrations/20270110120000_la_oc_en_dolares_toma_su_cambio.sql
select pg_temp.es('antes_usd', 'USD 15200.00 vacío POR_APROBAR', 'la que pasó a dólares cuenta lo que vale y espera a Gerencia');
select test.afirmar((select count(*) from public.notificaciones where origen_id = pg_temp.id('antes_usd') and usuario_id = pg_temp.id('gerente')) = 1, 'con su aviso');
select pg_temp.es('antes_pen', 'PEN 4000.00 vacío POR_APROBAR', 'la que volvió a soles deja de contar sus dólares, y sigue esperando');
select pg_temp.es('antes_aprobada', 'USD 4000.00 4000.00 APROBADA', 'la aprobada queda como la aprobó Gerencia');
select pg_temp.es('antes_pagada', 'USD 4000.00 vacío POR_APROBAR', 'la pagada no se toca');
select pg_temp.es('antes_enlace', 'USD 4000.00 vacío POR_APROBAR', 'ni la que tiene su factura en Adquisiciones');
select pg_temp.es('antes_boleta', 'USD 4000.00 vacío POR_APROBAR', 'ni la que tiene la boleta de una parte');
select set_config('prueba.avisos', pg_temp.avisos()::text, true);
\ir ../../../supabase/migrations/20270110120000_la_oc_en_dolares_toma_su_cambio.sql
select test.afirmar(pg_temp.avisos() = current_setting('prueba.avisos')::bigint, 'y puesta otra vez no avisa de nuevo');

rollback;
