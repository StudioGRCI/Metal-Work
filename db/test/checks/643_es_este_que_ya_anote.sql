-- «Es este que ya anoté» (migración 20270104200000; decisión 6 del informe de la
-- supervisión del 2026-12-23, «Ok, toma todas»).
--
-- Tesorería anotó a mano lo que vio en el estado de cuenta y después registra el
-- cobro o el pago de ese mismo dinero. Antes tenía que reabrir los cierres,
-- anular el de a mano y volver a registrarlo; ahora el documento lo toma.
--
-- Con la cuenta de Tesorería y `set local role authenticated`:
--   1. Un cobro toma el ingreso de un día cerrado: ni otro movimiento, ni otro
--      saldo, ni otro cierre.
--   2. Un depósito de varias facturas: cada una toma su parte y ninguna se pasa.
--   3. Lo que no se puede tomar: anulado, del otro lado, de otro monto, del
--      sistema.
--   4. El movimiento que ya es de un cobro no se anula suelto; al anular el
--      cobro se suelta, y ahí sí.
--   5. En dólares, lo que se compara es lo que entró en la cuenta.
--   6. El costeo no cuenta dos veces el egreso con código interno, ni lo pierde
--      cuando el documento que lo tomó no suma a ningún código.
--   7. El mismo número de operación: qué dice cuando ya es de otro documento, y
--      el que solo lleva el documento, que no se vuelve a anotar a mano.
--   8. Quién lo lee y quién no; nadie lo escribe a mano.
--   9. El mismo envío repetido con otra cuenta no es el mismo, tampoco si el
--      pago tomó lo anotado a mano (tributos, RxH del personal y boleta de una
--      parte de la OC, que no lo distinguían).
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA643', 'Taller prueba 643') on conflict (codigo) do nothing;
select set_config('prueba.sede', (select id::text from public.sedes where codigo = 'QA643'), true);
select set_config('prueba.teso', test.crear_usuario('Tea', 'Tesoro', 'tesoreria643@demo.pe', 'TESORERIA', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.conta', test.crear_usuario('Coni', 'Contable', 'contabilidad643@demo.pe', 'CONTABILIDAD', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.gerente', test.crear_usuario('Gema', 'Gerente', 'gerencia643@demo.pe', 'GERENTE', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.supervisor', test.crear_usuario('Sara', 'Supervisora', 'supervision643@demo.pe', 'SUPERVISOR_GENERAL', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.admin', test.crear_usuario('Ada', 'Admin', 'admin643@demo.pe', 'ADMIN', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.usd', test.crear_caja('USD')::text, true);

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date; $$;

-- Cinco facturas de venta en soles, una factura de compra y una orden de servicio, como dueño de las tablas.
do $$
declare v_cli uuid; v_prov uuid; v_cot uuid := gen_random_uuid(); v text; n integer := 0;
begin
  foreach v in array array['f1', 'f2', 'f3', 'f4', 'f5', 'adq', 'os', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'mos',
                           'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'p1', 'p2', 'pos', 'pos2', 'k1', 'k2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.clientes (tipo_documento, numero_documento, razon_social, direccion_fiscal, distrito)
  select 'RUC', '2099064300' || d, 'QA CLIENTE 643', 'Av. de Prueba 643', 'Trujillo' from generate_series(0, 9) d
   where public.ruc_es_valido('2099064300' || d) limit 1
  returning id into v_cli;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, nombre_archivo, ruta_storage, mime_type,
                                       tamano_bytes, registrado_por, monto_venta, moneda)
  values (v_cot, 'QA-643-1', v_cli, (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1),
          'POR_REVISAR', 'qa-643-1.pdf', 'cot/' || v_cot || '/qa-643-1.pdf', 'application/pdf', 120, pg_temp.id('conta'), 30000, 'PEN');
  perform test.como_usuario(pg_temp.id('admin'));
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  perform test.como_usuario(pg_temp.id('conta'));
  foreach v in array array['f1', 'f2', 'f3', 'f4', 'f5'] loop
    n := n + 1;
    insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                       fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
    values (pg_temp.id(v), 'QA643-V', v_cot, 'QA-643-1', 'QA CLIENTE 643', 'E643-' || n, pg_temp.hoy() - 20, pg_temp.hoy(), 'PEN',
            1000, 'fv/qa-643-' || n || '.pdf', 'qa-643.pdf', 120, pg_temp.id('conta'));
  end loop;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                    condicion_pago)
  values (pg_temp.id('adq'), 'FACTURA_COMPRA', 'PROVEEDOR 643', '20600003985', 'F001-643', pg_temp.hoy() - 20, pg_temp.hoy() - 20, 'PEN', 1180, 'CONTADO');
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('adq') || '/comprobante.pdf', pg_temp.id('conta')::text,
          '{"mimetype": "application/pdf", "size": 2048}');
  update public.adquisiciones set ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf', estado = 'REGISTRADA' where id = pg_temp.id('adq');
  insert into public.proveedores (numero_documento, razon_social)
  select '2010064300' || d, 'PROVEEDOR 643' from generate_series(0, 9) d where public.ruc_es_valido('2010064300' || d) limit 1
  returning id into v_prov;
  insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, moneda, codigo_interno,
                                       aprobacion, aprobado_por, aprobado_en)
  values (pg_temp.id('os'), 'QA-OS-643', v_prov, 'PROVEEDOR 643', 'Servicio de prueba del check 643', 500, 'PEN', 'QA643-OS',
          'APROBADA', pg_temp.id('gerente'), now());
end $$;

create or replace function pg_temp.voucher(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;
-- `p_cuenta`: la clave de una cuenta o la del movimiento que ya se anotó.
create or replace function pg_temp.cobrar(p_factura text, p_cobro text, p_monto numeric, p_cuenta text, p_operacion text default null,
                                          p_dia integer default 0, p_en_la_cuenta numeric default null) returns uuid language sql as $$
  select public.registrar_cobro_factura(pg_temp.id(p_cobro), pg_temp.id(p_factura), pg_temp.hoy() - p_dia, p_monto, false,
    coalesce(p_operacion, 'OP-643-' || p_cobro), pg_temp.voucher('cobros-venta', pg_temp.id(p_factura)::text), pg_temp.id(p_cuenta), p_en_la_cuenta);
$$;
create or replace function pg_temp.anotar(p_mov text, p_caja text, p_tipo text, p_monto numeric, p_dia integer, p_codigo text default null,
                                          p_operacion text default null, p_cambio numeric default null) returns uuid language sql as $$
  select public.registrar_movimiento_caja(pg_temp.id(p_mov), pg_temp.id(p_caja), pg_temp.hoy() - p_dia, p_tipo, p_monto,
    'Lo que dice el banco ' || p_mov, p_codigo, p_operacion, p_cambio);
$$;
create or replace function pg_temp.saldo(p_caja text) returns numeric language sql as $$
  select coalesce(sum(case when tipo = 'INGRESO' then monto else -monto end), 0) from public.movimientos_caja
   where caja_id = pg_temp.id(p_caja) and anulado_en is null;
$$;
create or replace function pg_temp.es_de(p_mov text) returns text[] language sql as $$
  select array_agg(origen || ' ' || monto order by creado_en, monto) from public.caja_movimientos_reconocidos
   where movimiento_id = pg_temp.id(p_mov) and anulado_en is null;
$$;
create or replace function pg_temp.dia(p_dia integer) returns text language sql as $$ select to_char(pg_temp.hoy() - p_dia, 'DD/MM/YYYY'); $$;

select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;

-- ============================================ 1. El ingreso de un día cerrado
select pg_temp.anotar('m1', 'caja', 'INGRESO', 1000, 5);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('cierre-caja', pg_temp.id('caja') || '/' || pg_temp.id('k1') || '.jpg', auth.uid()::text, '{"mimetype": "image/jpeg", "size": 2048}');
select public.cerrar_dia_caja(pg_temp.id('k1'), pg_temp.id('caja'), pg_temp.hoy() - 5, 1000, null, pg_temp.id('caja') || '/' || pg_temp.id('k1') || '.jpg');
-- Antes la única puerta era esta: el día cerrado no lo toma y la caja sumaría otros S/ 1,000 con un día posterior.
select test.debe_fallar($$ select pg_temp.cobrar('f1', 'c1', 1000, 'caja', null, 5) $$, 'el día cerrado sigue sin aceptar otro movimiento', 'está cerrada hasta el');
select test.afirmar(pg_temp.cobrar('f1', 'c1', 1000, 'm1', null, 5) = pg_temp.id('c1'), 'el cobro toma el ingreso que ya estaba anotado, con su día cerrado');
select test.afirmar(pg_temp.es_de('m1') = array['COBRO_FACTURA_VENTA 1000.00'], 'el ingreso dice de qué cobro es');
select test.afirmar((select detalle from public.caja_movimientos_reconocidos where origen_id = pg_temp.id('c1')) = 'Cobro de la factura E643-1 · QA CLIENTE 643',
  'y con qué factura, para decirlo en la caja');
select test.afirmar(pg_temp.saldo('caja') = 1000
    and (select count(*) from public.movimientos_caja where caja_id = pg_temp.id('caja')) = 1,
  'la caja no se mueve: el mismo saldo y un solo movimiento');
select test.afirmar((select anulado_en is null and saldo_final = 1000 from public.cierres_caja where id = pg_temp.id('k1')), 'el cierre del día no se toca');
select test.afirmar((select cancelada and cobrado = 1000 from public.v_facturas_venta where id = pg_temp.id('f1')), 'y la factura queda cobrada');
-- El mismo envío repetido (la respuesta se perdió) no toma dos veces.
do $$
declare v_c public.cobros_factura_venta%rowtype;
begin
  select * into v_c from public.cobros_factura_venta where id = pg_temp.id('c1');
  perform test.afirmar(public.registrar_cobro_factura(v_c.id, v_c.factura_id, v_c.fecha, v_c.monto, false, v_c.operacion, v_c.archivo_ruta,
      pg_temp.id('m1'), null) = v_c.id, 'el envío repetido devuelve su cobro');
end $$;
select test.afirmar(pg_temp.es_de('m1') = array['COBRO_FACTURA_VENTA 1000.00'], 'y el ingreso sigue con uno solo');

-- ============================================ 2. Un depósito de varias facturas
select pg_temp.anotar('m2', 'caja', 'INGRESO', 1500, 1);
select pg_temp.cobrar('f2', 'c2', 900, 'm2');
select pg_temp.cobrar('f3', 'c3', 500, 'm2');
select test.afirmar(pg_temp.es_de('m2') = array['COBRO_FACTURA_VENTA 900.00', 'COBRO_FACTURA_VENTA 500.00']
    or pg_temp.es_de('m2') = array['COBRO_FACTURA_VENTA 500.00', 'COBRO_FACTURA_VENTA 900.00'], 'cada factura toma su parte del mismo depósito');
select test.debe_fallar($$ select pg_temp.cobrar('f4', 'c4', 100.01, 'm2') $$, 'entre todas no pasan de lo que entró',
  'es de S/ 1,500.00, de los que quedan S/ 100.00 porque lo demás ya es de «Cobro de la factura E643-2 · QA CLIENTE 643», y el cobro es de S/ 100.01');
select pg_temp.cobrar('f4', 'c4', 100, 'm2');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c5', 1, 'm2') $$, 'y tomado entero, no da para más', ' ya es de «Cobro de la factura E643-2 · QA CLIENTE 643». Si el cobro es otro, elige la cuenta y regístralo aparte.');
select test.afirmar(pg_temp.saldo('caja') = 2500, 'la caja sigue con lo que dice el banco');

-- ============================================ 3. Lo que no se puede tomar
select pg_temp.anotar('m3', 'caja', 'INGRESO', 800, 1);
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c5', 1000, 'm3') $$, 'de otro monto no es el mismo',
  'El ingreso del ' || pg_temp.dia(1) || ' en ' || (select nombre from public.cajas where id = pg_temp.id('caja')) || ' es de S/ 800.00, y el cobro es de S/ 1,000.00: no es el mismo');
select public.anular_movimiento_caja(pg_temp.id('m3'), 'Lo anoté en la cuenta que no era');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c5', 800, 'm3') $$, 'el anulado no', 'ya está anulado en la caja');
select pg_temp.anotar('m4', 'caja', 'EGRESO', 70, 1);
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c5', 70, 'm4') $$, 'un egreso no es un cobro', 'uno entra y el otro sale');
select pg_temp.cobrar('f5', 'c5', 250, 'caja');
select set_config('prueba.delsistema', (select id::text from public.movimientos_caja where origen_id = pg_temp.id('c5')), true);
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c6', 250, 'delsistema') $$, 'el que dejó otro cobro no está anotado a mano', 'no lo anotaste a mano');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c6', 250, 'f5') $$, 'ni algo que no es de la caja', 'Esa cuenta no existe');
select test.afirmar(not exists (select 1 from public.cobros_factura_venta where id = pg_temp.id('c6')), 'el cobro rechazado no queda a medias');

-- ============================================ 4. Anular
select test.debe_fallar($$ select public.anular_movimiento_caja(pg_temp.id('m2'), 'No entró, rebotó en el banco') $$,
  'el que ya es de tres cobros no se anula suelto', 'y de otros 2 documentos: anula primero esos registros y después este');
select test.debe_fallar($$ select public.anular_movimiento_caja(pg_temp.id('m1'), 'No entró, rebotó en el banco') $$,
  'con el día cerrado dice lo mismo, y no manda a reabrirlo para nada',
  'Este ingreso es de «Cobro de la factura E643-1 · QA CLIENTE 643»: anula primero el cobro y después este');
select public.anular_cobro_factura(pg_temp.id('c1'), 'Era de otra factura del cliente');
select test.afirmar(pg_temp.es_de('m1') is null and pg_temp.saldo('caja') = 2500 - 70 + 250
    and (select anulado_en is null from public.movimientos_caja where id = pg_temp.id('m1')),
  'al anular el cobro se suelta, y el ingreso se queda: ese dinero sí entró');
select test.afirmar((select motivo_anulacion = 'Era de otra factura del cliente' and anulado_por = pg_temp.id('teso')
                       from public.caja_movimientos_reconocidos where origen_id = pg_temp.id('c1')), 'queda quién lo soltó y por qué');
select test.afirmar((select count(*) from public.movimientos_caja where origen = 'COBRO_FACTURA_VENTA' and origen_id = pg_temp.id('c1')) = 0,
  'sin extorno: el cobro no había dejado movimiento');
select pg_temp.cobrar('f1', 'c7', 1000, 'm1', null, 5);
select test.afirmar(pg_temp.es_de('m1') = array['COBRO_FACTURA_VENTA 1000.00'], 'y lo puede tomar otro cobro');

-- ============================================ 5. En dólares
select pg_temp.anotar('m5', 'usd', 'EGRESO', 200, 2);
select test.debe_fallar($$ select public.registrar_pago_factura(pg_temp.id('p1'), pg_temp.id('adq'), pg_temp.hoy() - 2, 740, 'OP-643-p1',
    pg_temp.voucher('pagos-facturas', pg_temp.id('adq')::text), pg_temp.id('m5'), null) $$, 'la cuenta en dólares pide cuánto salió en dólares', 'escribe cuánto salió en dólares');
select test.debe_fallar($$ select public.registrar_pago_factura(pg_temp.id('p1'), pg_temp.id('adq'), pg_temp.hoy() - 2, 740, 'OP-643-p1',
    pg_temp.voucher('pagos-facturas', pg_temp.id('adq')::text), pg_temp.id('m5'), 210) $$, 'y se compara en dólares', 'es de US$ 200.00, y el pago es de US$ 210.00');
select public.registrar_pago_factura(pg_temp.id('p1'), pg_temp.id('adq'), pg_temp.hoy() - 2, 740, 'OP-643-p1',
  pg_temp.voucher('pagos-facturas', pg_temp.id('adq')::text), pg_temp.id('m5'), 200);
select test.afirmar(pg_temp.es_de('m5') = array['PAGO_ADQUISICION 200.00'] and pg_temp.saldo('usd') = -200, 'S/ 740 de la factura, US$ 200 de la cuenta');

-- ============================================ 6. El costeo
select pg_temp.anotar('mos', 'caja', 'EGRESO', 700, 1, 'QA643-OS');
reset role;
create or replace function pg_temp.por_la_caja() returns numeric language sql as $$
  select coalesce(sum(monto), 0) from public.codigo_interno_lineas_caja('QA643-OS');
$$;
select test.afirmar(pg_temp.por_la_caja() = 700, 'el egreso a mano con código suma al costeo de la unidad');
set local role authenticated;
select public.registrar_pago_servicio(pg_temp.id('pos'), pg_temp.id('os'), pg_temp.hoy() - 1, 500, true, 'OP-643-os', null,
  pg_temp.voucher('pagos-servicio', pg_temp.id('os')::text), pg_temp.id('mos'), null, 'PROVEEDOR');
reset role;
select test.afirmar(pg_temp.por_la_caja() = 200, 'lo que tomó la orden de servicio ya lo cuenta la orden: quedan S/ 200');
select test.afirmar((select detalle like '%de S/ 700.00, lo demás ya está en su documento' from public.codigo_interno_lineas_caja('QA643-OS')), 'y la línea lo dice');
set local role authenticated;
select public.anular_pago_servicio(pg_temp.id('pos'), 'Se pagó por otro servicio');
reset role;
select test.afirmar(pg_temp.por_la_caja() = 700, 'anulado el pago, vuelve a contarse entero por la caja');
-- La factura sin OC no suma a ningún código: lo que Tesorería cargó a la unidad en la caja es lo único que lo cuenta.
set local role authenticated;
select set_config('prueba.mf', gen_random_uuid()::text, true);
select pg_temp.anotar('mf', 'caja', 'EGRESO', 440, 1, 'QA643-F');
select public.registrar_pago_factura(pg_temp.id('p2'), pg_temp.id('adq'), pg_temp.hoy() - 1, 440, 'OP-643-p2',
  pg_temp.voucher('pagos-facturas', pg_temp.id('adq')::text), pg_temp.id('mf'), null);
reset role;
select test.afirmar(pg_temp.es_de('mf') = array['PAGO_ADQUISICION 440.00']
    and (select sum(monto) = 440 and bool_and(detalle not like '%lo demás%') from public.codigo_interno_lineas_caja('QA643-F')),
  'el costo de la unidad no desaparece porque lo tome una factura sin OC');
do $$
declare v text; v_con uuid := gen_random_uuid(); v_sin uuid := gen_random_uuid(); v_adq uuid := gen_random_uuid(); v_pago uuid := gen_random_uuid();
begin
  foreach v in array array['PAGO_TRIBUTO', 'PAGO_ACTIVO'] loop
    perform test.afirmar(not public.caja_su_documento_suma_al_costeo(v, gen_random_uuid()), v || ' no suma al costeo');
  end loop;
  foreach v in array array['PAGO_PLANILLA_DIARIA', 'PAGO_RXH_PERSONAL', 'PAGO_RECIBO_HONORARIOS', 'GASTO_DEL_MES'] loop
    perform test.afirmar(public.caja_su_documento_suma_al_costeo(v, gen_random_uuid()), v || ' suma por su cuenta');
  end loop;
  -- La OC suma por su código; sin código, no. Y la factura, por sus OC.
  set local session_replication_role = replica;
  insert into public.ordenes_compra_materiales (id, numero, referencia, proveedor, codigo_interno, creado_por, origen, motivo)
  values (v_con, 'QA-OC-643-1', 'QA643-1', 'PROVEEDOR 643', 'QA643-OC', pg_temp.id('teso'), 'DIRECTA', 'Compra de prueba'),
         (v_sin, 'QA-OC-643-2', 'QA643-2', 'PROVEEDOR 643', null, pg_temp.id('teso'), 'DIRECTA', 'Compra de prueba');
  insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  select x, x, pg_temp.hoy(), 'PEN', 10, false, 'qa643/' || x || '.pdf', 'application/pdf', 10, pg_temp.id('teso') from unnest(array[v_con, v_sin]) x;
  insert into public.adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id, registrado_por)
  values (v_adq, 'FACTURA_COMPRA', 'PROVEEDOR 643', 'F001-644', pg_temp.hoy(), pg_temp.hoy(), 'PEN', 10, 'CONTADO', v_con, pg_temp.id('conta'));
  insert into public.pagos_adquisicion (id, adquisicion_id, fecha, monto, referencia, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (v_pago, v_adq, pg_temp.hoy(), 10, 'OP-643-a', 'qa643/adq.pdf', 'application/pdf', 10, pg_temp.id('teso'));
  set local session_replication_role = origin;
  perform test.afirmar(public.caja_su_documento_suma_al_costeo('PAGO_ORDEN_COMPRA', v_con), 'la OC con código suma');
  perform test.afirmar(not public.caja_su_documento_suma_al_costeo('PAGO_ORDEN_COMPRA', v_sin), 'la OC sin código, no');
  perform test.afirmar(public.caja_su_documento_suma_al_costeo('PAGO_ADQUISICION', v_pago), 'la factura de una OC con código suma por su OC');
  -- La OC de un área no entra al almacén: mientras Gerencia no la aprueba, su costo lo cuenta solo la caja.
  set local session_replication_role = replica;
  update public.ordenes_compra_materiales set area_id = (select id from public.areas order by nombre limit 1) where id = v_con;
  set local session_replication_role = origin;
  perform test.afirmar(not public.caja_su_documento_suma_al_costeo('PAGO_ORDEN_COMPRA', v_con)
      and not public.caja_su_documento_suma_al_costeo('PAGO_ADQUISICION', v_pago), 'lo que compró un área sin aprobar, ni por su OC ni por su factura');
  -- Aprobada, la suma su OC (20270123100000): la caja ya no.
  set local session_replication_role = replica;
  update public.ordenes_compra_materiales set aprobacion = 'APROBADA', aprobado_en = now(), aprobado_por = pg_temp.id('conta') where id = v_con;
  set local session_replication_role = origin;
  perform test.afirmar(public.caja_su_documento_suma_al_costeo('PAGO_ORDEN_COMPRA', v_con)
      and public.caja_su_documento_suma_al_costeo('PAGO_ADQUISICION', v_pago), 'aprobada, por su OC y por su factura');
end $$;
select test.debe_fallar($$ set local role authenticated; select public.caja_su_documento_suma_al_costeo('PAGO_TRIBUTO', gen_random_uuid()) $$,
  'y no se llama suelta', 'permission denied');
set local role authenticated;

-- ============================================ 7. El mismo número de operación
select pg_temp.anotar('m6', 'caja', 'INGRESO', 300, 1, null, 'OP-643-X');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c8', 300, 'caja', 'op-643-x') $$,
  'el que ya está anotado con esa operación no se suma: dice cómo se toma',
  'es este mismo cobro. Elige «Es este que ya anoté», debajo de la cuenta');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c8', 300, 'm6', 'OP-643-X'), pg_temp.cobrar('f5', 'c6', 300, 'caja', 'OP-643-X') $$,
  'y si ya es de otro documento, el número está mal escrito', 'es de «Cobro de la factura E643-5 · QA CLIENTE 643»: revisa el número de operación.');
-- Anotado sin número, el número lo lleva solo el cobro que lo tomó: con él tampoco se vuelve a anotar.
select set_config('prueba.' || v, gen_random_uuid()::text, true) from unnest(array['c9', 'c10', 'n1', 'n2', 'n3', 'n4']) v;
select pg_temp.anotar('n1', 'caja', 'INGRESO', 640, 1);
select pg_temp.cobrar('f5', 'c9', 640, 'n1', 'OP-643-Y');
select test.debe_fallar($$ select pg_temp.anotar('n2', 'caja', 'INGRESO', 640, 0, null, ' op-643-y ') $$,
  'ese ingreso ya está en la caja, aunque se anotó sin su número',
  'Ese ingreso ya está en la caja: lo anotaste a mano el ' || pg_temp.dia(1) || ', y con la operación op-643-y es de «Cobro de la factura E643-5 · QA CLIENTE 643».');
select public.anular_cobro_factura(pg_temp.id('c9'), 'Era de otra factura del cliente');
select pg_temp.anotar('n2', 'caja', 'INGRESO', 640, 0, null, 'OP-643-Y');
-- Dos iguales con el mismo número, uno ya tomado: ofrece el libre, no culpa al número.
select pg_temp.anotar('n3', 'caja', 'INGRESO', 110, 0, null, 'OP-643-Z');
select pg_temp.anotar('n4', 'caja', 'INGRESO', 110, 1, null, 'OP-643-Z');
select pg_temp.cobrar('f5', 'c10', 110, 'n3', 'OP-643-Z');
select test.debe_fallar($$ select pg_temp.cobrar('f5', 'c8', 110, 'caja', 'OP-643-Z') $$,
  'queda otro igual libre: dice cómo se toma', 'Elige «Es este que ya anoté», debajo de la cuenta');

-- ============================================ 8. Quién lo lee y quién no
select test.debe_fallar($$ insert into public.caja_movimientos_reconocidos (movimiento_id, origen, origen_id, monto, detalle)
  values (pg_temp.id('m6'), 'COBRO_FACTURA_VENTA', gen_random_uuid(), 1, 'A mano, por la API') $$, 'nadie lo escribe por la API', 'permission denied');
select test.debe_fallar($$ update public.caja_movimientos_reconocidos set monto = 1 $$, 'ni lo corrige', 'permission denied');
select test.debe_fallar($$ select public.caja_tomar_lo_anotado('COBRO_FACTURA_VENTA', gen_random_uuid(), 'INGRESO', pg_temp.id('m6'), 1, 'PEN', null, 'Suelto', null) $$,
  'ni llama a la función suelta', 'permission denied');
reset role;
select test.debe_fallar($$ delete from public.caja_movimientos_reconocidos $$, 'no se borra ni desde la base', 'no se borran');
select test.debe_fallar($$ update public.caja_movimientos_reconocidos set monto = monto + 1 where anulado_en is null $$, 'ni se corrige', 'no se corrige');

select test.como_usuario(pg_temp.id('gerente'));
set local role authenticated;
select test.afirmar((select count(*) from public.caja_movimientos_reconocidos where origen_id = pg_temp.id('c2')) = 1, 'Gerencia, que consulta la caja, lo ve');
select test.afirmar((select count(*) from public.audit_log where tabla = 'caja_movimientos_reconocidos') = 0, 'pero no por la auditoría, como el resto de la caja');
reset role;
select test.como_usuario(pg_temp.id('supervisor'));
set local role authenticated;
select test.afirmar((select count(*) from public.caja_movimientos_reconocidos) = 0
    and (select count(*) from public.audit_log where tabla = 'caja_movimientos_reconocidos') = 0, 'el Supervisor General no lo ve, ni por la auditoría');
reset role;
select test.como_usuario(pg_temp.id('conta'));
set local role authenticated;
select test.afirmar((select count(*) from public.caja_movimientos_reconocidos) = 0, 'Contabilidad, que no lleva la caja, tampoco');
reset role;
select test.afirmar((select count(*) from public.audit_log where tabla = 'caja_movimientos_reconocidos') > 0, 'y queda auditado');

-- ============================================ 9. El mismo envío, con otra cuenta
-- El pago se siembra ya registrado y con lo suyo tomado: lo que se prueba es qué contesta el reenvío.
select set_config('prueba.' || v, gen_random_uuid()::text, true) from unnest(array['doc', 'pt', 'pr', 'pb', 'mt', 'mr', 'mb', 'mu']) v;
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select pg_temp.anotar(m, 'caja', 'EGRESO', 77, 1) from unnest(array['mt', 'mr', 'mb', 'mu']) m;
reset role;
set local session_replication_role = replica;
insert into public.ordenes_tributo_pagos (id, orden_id, fecha_pago, monto, operacion, constancia_ruta, constancia_mime, constancia_tamano, registrado_por)
values (pg_temp.id('pt'), pg_temp.id('doc'), pg_temp.hoy(), 77, 'OP-T', 'qa643/t.pdf', 'application/pdf', 10, pg_temp.id('teso'));
insert into public.rxh_personal_pagos (id, rxh_id, fecha_pago, monto, operacion, voucher_ruta, voucher_mime, voucher_tamano, registrado_por)
values (pg_temp.id('pr'), pg_temp.id('doc'), pg_temp.hoy(), 77, 'OP-R', 'qa643/r.pdf', 'application/pdf', 10, pg_temp.id('teso'));
insert into public.pagos_parte_con_boleta (id, documento_compra_id, orden_compra_id, fecha_pago, moneda, monto, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
values (pg_temp.id('pb'), pg_temp.id('doc'), pg_temp.id('doc'), pg_temp.hoy(), 'PEN', 77, 'OP-B', 'qa643/b.pdf', 'application/pdf', 10, pg_temp.id('teso'));
insert into public.caja_movimientos_reconocidos (movimiento_id, origen, origen_id, monto, detalle, registrado_por)
values (pg_temp.id('mt'), 'PAGO_TRIBUTO', pg_temp.id('pt'), 77, 'Pago de la orden QA643', pg_temp.id('teso')),
       (pg_temp.id('mr'), 'PAGO_RXH_PERSONAL', pg_temp.id('pr'), 77, 'Pago del recibo QA643', pg_temp.id('teso')),
       (pg_temp.id('mb'), 'PAGO_PARTE_BOLETA', pg_temp.id('pb'), 77, 'Pago de la boleta QA643', pg_temp.id('teso'));
set local session_replication_role = origin;
create or replace function pg_temp.reenviar(p_pago text, p_cuenta text) returns uuid language sql as $$
  select case p_pago
    when 'pt' then public.tributos_pagar(pg_temp.id('pt'), pg_temp.id('doc'), pg_temp.hoy(), 'OP-T', 'qa643/t.pdf', pg_temp.id(p_cuenta), null)
    when 'pr' then public.tesoreria_pagar_rxh_personal(pg_temp.id('pr'), pg_temp.id('doc'), pg_temp.hoy(), 'OP-R', 'qa643/r.pdf', pg_temp.id(p_cuenta), null)
    when 'pb' then public.registrar_pago_parte_con_boleta(pg_temp.id('pb'), pg_temp.id('doc'), pg_temp.hoy(), 77, 'OP-B', 'qa643/b.pdf', pg_temp.id(p_cuenta), null)
  end;
$$;
set local role authenticated;
select test.afirmar(pg_temp.reenviar(pago, mov) = pg_temp.id(pago), 'el mismo envío repetido devuelve su pago (' || pago || ')')
  from (values ('pt', 'mt'), ('pr', 'mr'), ('pb', 'mb')) x(pago, mov);
select test.debe_fallar(format('select pg_temp.reenviar(%L, %L)', pago, otra), 'con otra cuenta, u otro movimiento, ya no es el mismo (' || pago || ', ' || otra || ')',
    'la primera vez que lo enviaste')
  from unnest(array['pt', 'pr', 'pb']) pago, unnest(array['caja', 'mu']) otra;
reset role;

rollback;
