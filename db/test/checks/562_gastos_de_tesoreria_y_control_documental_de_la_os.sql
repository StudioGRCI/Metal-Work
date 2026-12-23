-- Los gastos del mes los registra Tesorería con su comprobante, y la OS no se
-- aprueba sin la cuenta del proveedor y lleva su control documental
-- (migraciones 20261212130000 y 20261212140000; observaciones de
-- Administración, entrega 4, 2026-12-11). Con la cuenta de cada puesto y
-- `set local role authenticated`:
--   * Tesorería registra un gasto con su comprobante y el mes del consumo; sin
--     comprobante no entra, salvo la depreciación; el comprobante tiene que ser
--     suyo y haber subido entero; el mismo envío otra vez devuelve el mismo; con
--     otros datos lo dice; el mes no se va a más de un año del pago; lo anula con
--     motivo;
--   * Administración ya no registra gastos (ni por la función de antes) y sí los
--     ve; ve la cuenta del proveedor;
--   * Gerencia no aprueba una OS sin cuenta del proveedor, ni con solo la del
--     Banco de la Nación (la de detracciones); con la cuenta, sí;
--   * Logística marca la guía como «no aplica» y la desmarca; RR. HH. no;
--   * el control documental dice en qué va cada punto, también a quien ve la OS
--     pero no lee sus archivos (Almacén); la conformidad es el acta subida.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA562', 'Caja', 'qa-562-teso@demo.pe', 'TESORERIA', :'sede_id') as teso_id \gset
select test.crear_usuario('QA562', 'Oficina', 'qa-562-adm@demo.pe', 'ADMINISTRACION', :'sede_id') as adm_id \gset
select test.crear_usuario('QA562', 'Gerencia', 'qa-562-ger@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('QA562', 'Compras', 'qa-562-log@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select test.crear_usuario('QA562', 'Personal', 'qa-562-rrhh@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('QA562', 'Almacen', 'qa-562-alm@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select set_config('prueba.teso', :'teso_id', true);
-- La cuenta de la caja de la que sale cada gasto (migración 20270104300000; el detalle, en el check 644).
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.adm', :'adm_id', true);
select set_config('prueba.ger', :'ger_id', true);
select set_config('prueba.log', :'log_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.gasto', gen_random_uuid()::text, true);
select set_config('prueba.prov', gen_random_uuid()::text, true);
select set_config('prueba.os', gen_random_uuid()::text, true);
select set_config('prueba.prov_bn', gen_random_uuid()::text, true);
select set_config('prueba.os_bn', gen_random_uuid()::text, true);
select set_config('prueba.prov_ib', gen_random_uuid()::text, true);
select set_config('prueba.voucher', current_setting('prueba.gasto') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.gasto2', gen_random_uuid()::text, true);
select set_config('prueba.ajeno', current_setting('prueba.gasto2') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.vacio', current_setting('prueba.gasto2') || '/' || gen_random_uuid() || '.pdf', true);

create function pg_temp.como(p_quien text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
end $$;

-- Armazón: el comprobante ya subido por Tesorería, uno subido por otra cuenta y
-- uno vacío; un proveedor sin cuenta y su OS.
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('gastos-del-mes', current_setting('prueba.voucher'), :'teso_id', '{"size": 2048, "mimetype": "application/pdf"}'),
       ('gastos-del-mes', current_setting('prueba.ajeno'), :'adm_id', '{"size": 2048, "mimetype": "application/pdf"}'),
       ('gastos-del-mes', current_setting('prueba.vacio'), :'teso_id', '{"size": 0, "mimetype": "application/pdf"}');
insert into public.proveedores (id, tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito)
values (current_setting('prueba.prov')::uuid, 'RUC', '20990005649', 'QA SERVICIOS 562 S.A.C.', 'CONTADO', 0);
insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, creado_por)
values (current_setting('prueba.os')::uuid, 'OS-9562-MW', current_setting('prueba.prov')::uuid, 'QA SERVICIOS 562 S.A.C.', 'Prueba 562', 500, :'log_id');
-- Otro proveedor con solo la cuenta del Banco de la Nación: la de detracciones.
insert into public.proveedores (id, tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito)
values (current_setting('prueba.prov_bn')::uuid, 'RUC', '20990005657', 'QA DETRACCIONES 562 S.A.C.', 'CONTADO', 0);
insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda, activo)
values (current_setting('prueba.prov_bn')::uuid, 'BANCO DE LA NACIÓN', '00056200562', 'QA DETRACCIONES 562 S.A.C.', 'PEN', true);
insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, creado_por)
values (current_setting('prueba.os_bn')::uuid, 'OS-9563-MW', current_setting('prueba.prov_bn')::uuid, 'QA DETRACCIONES 562 S.A.C.', 'Prueba 562 BN', 500, :'log_id');
set local session_replication_role = origin;

-- 1. Gastos del mes ----------------------------------------------------------------------
select pg_temp.como('teso');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), null, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN', null, null, current_setting('prueba.caja')::uuid, null)$q$,
  'Sin comprobante, el pago no entra', 'Falta el comprobante');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(current_setting('prueba.gasto2')::uuid, null, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN', current_setting('prueba.ajeno'), 'ajeno.pdf', current_setting('prueba.caja')::uuid, null)$q$,
  'Con un comprobante que subió otra cuenta, no entra', 'no terminó de subir');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(current_setting('prueba.gasto2')::uuid, null, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN', current_setting('prueba.vacio'), 'vacio.pdf', current_setting('prueba.caja')::uuid, null)$q$,
  'Con un comprobante vacío, no entra', 'no terminó de subir');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), (current_date - interval '14 months')::date, current_date, 'DEPRECIACION_MAQUINARIA', 'Depreciación de prueba 562', 80, 'PEN', null, null, null, null)$q$,
  'El mes del gasto no va a más de un año antes del pago', 'El mes del gasto va de un año antes');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), null, current_date + 1, 'DEPRECIACION_MAQUINARIA', 'Depreciación de prueba 562', 80, 'PEN', null, null, null, null)$q$,
  'El día del pago no es después de hoy', 'no puede ser después de hoy');
-- El mes del consumo es el anterior al del pago (la luz de noviembre se paga en diciembre).
select set_config('prueba.mes', (date_trunc('month', current_date) - interval '1 month')::date::text, true);
set local role authenticated;
select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_setting('prueba.mes')::date, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN',
  current_setting('prueba.voucher'), 'voucher.pdf', current_setting('prueba.caja')::uuid, null) as gasto \gset
select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_setting('prueba.mes')::date, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN',
  current_setting('prueba.voucher'), 'voucher.pdf', current_setting('prueba.caja')::uuid, null) as otra_vez \gset
select public.registrar_gasto_del_mes(gen_random_uuid(), null, current_date, 'DEPRECIACION_MAQUINARIA', 'Depreciación de prueba 562', 80, 'PEN', null, null, null, null) as depreciacion \gset
reset role;
select test.afirmar(:'gasto' = current_setting('prueba.gasto') and :'otra_vez' = :'gasto', 'Tesorería registra el gasto con su comprobante, y el mismo envío no lo repite');
select test.afirmar((select periodo = current_setting('prueba.mes')::date and fecha_pago = current_date
                       and comprobante_ruta = current_setting('prueba.voucher')
                       and comprobante_mime = 'application/pdf' and comprobante_tamano = 2048
                       and registrado_por = current_setting('prueba.teso')::uuid
                       from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid),
  'El gasto guarda el mes del consumo, el día del pago, quién lo pagó y su comprobante con el tipo y el tamaño de Storage');
select test.afirmar((select periodo = date_trunc('month', current_date)::date from public.gastos_generales_mes where id = :'depreciacion'::uuid),
  'Sin mes elegido, el gasto toma el del día del pago');
select test.afirmar((select comprobante_ruta is null from public.gastos_generales_mes where id = :'depreciacion'::uuid),
  'La depreciación no es un pago: entra sin comprobante');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_setting('prueba.mes')::date, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 999, 'PEN', current_setting('prueba.voucher'), 'voucher.pdf', current_setting('prueba.caja')::uuid, null)$q$,
  'El mismo envío con otro importe lo dice', 'la primera vez que lo enviaste');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_date, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN', current_setting('prueba.voucher'), 'voucher.pdf', current_setting('prueba.caja')::uuid, null)$q$,
  'El mismo envío con otro mes lo dice', 'la primera vez que lo enviaste');

select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), null, current_date, 'AGUA', 'Agua de prueba 562', 50, 'PEN', null, null, current_setting('prueba.caja')::uuid, null)$q$,
  'Administración ya no registra gastos del mes', 'tesoreria.gastos_del_mes');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_general(gen_random_uuid(), current_date, 'AGUA', 'Agua de prueba 562', 50, 'PEN', 'HORAS', null)$q$,
  'Ni por la función de antes', 'permission denied');
set local role authenticated;
select count(*) as ve_adm from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid \gset
select count(*) as ve_voucher from storage.objects where bucket_id = 'gastos-del-mes' and name = current_setting('prueba.voucher') \gset
reset role;
select test.afirmar(:'ve_adm' = 1 and :'ve_voucher' = 1, 'Administración ve el gasto y su comprobante');

select pg_temp.como('rrhh');
set local role authenticated;
select count(*) as ve_rrhh from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid \gset
reset role;
select test.afirmar(:'ve_rrhh' = 0, 'RR. HH. no ve los gastos del mes');

select pg_temp.como('teso');
set local role authenticated;
select public.anular_gasto_del_mes(current_setting('prueba.gasto')::uuid, 'Se registró dos veces') as anulado \gset
reset role;
select test.afirmar((select estado = 'ANULADO' and anulado_por = current_setting('prueba.teso')::uuid
                       from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid),
  'Tesorería anula el gasto con motivo, quién y cuándo');

-- 2. La OS no se aprueba sin la cuenta del proveedor --------------------------------------
select pg_temp.como('ger');
select test.debe_fallar(
  $q$set local role authenticated; select public.aprobar_orden_servicio(current_setting('prueba.os')::uuid)$q$,
  'Gerencia no aprueba la OS sin cuenta del proveedor', 'cuenta bancaria');
select test.debe_fallar(
  $q$set local role authenticated; select public.aprobar_orden_servicio(current_setting('prueba.os_bn')::uuid)$q$,
  'Ni con solo la cuenta del Banco de la Nación, que es la de detracciones', 'Banco de la Nación es solo para la detracción');
set local role authenticated;
select public.proveedor_tiene_cuenta(current_setting('prueba.prov_bn')::uuid) as bn_tiene \gset
reset role;
select test.afirmar(not :'bn_tiene'::boolean, 'Con solo la cuenta del Banco de la Nación, el proveedor no tiene cuenta para el pago');
-- «Banco Internacional del Perú» (Interbank) no es el de la Nación aunque lleve «nacion» dentro.
set local session_replication_role = replica;
insert into public.proveedores (id, tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito)
values (current_setting('prueba.prov_ib')::uuid, 'RUC', '20990005665', 'QA INTERBANK 562 S.A.C.', 'CONTADO', 0);
insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda, activo)
values (current_setting('prueba.prov_ib')::uuid, 'BANCO INTERNACIONAL DEL PERU', '20000562056200', 'QA INTERBANK 562 S.A.C.', 'PEN', true);
set local session_replication_role = origin;
select pg_temp.como('ger');
set local role authenticated;
select public.proveedor_tiene_cuenta(current_setting('prueba.prov_ib')::uuid) as ib_tiene \gset
reset role;
select test.afirmar(:'ib_tiene'::boolean, 'La cuenta del Banco Internacional del Perú sí es una cuenta para el pago');
select pg_temp.como('ger');
set local session_replication_role = replica;
insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda, activo)
values (current_setting('prueba.prov')::uuid, 'BCP', '19100005620620', 'QA SERVICIOS 562 S.A.C.', 'PEN', true);
set local session_replication_role = origin;
select pg_temp.como('ger');
set local role authenticated;
select public.aprobar_orden_servicio(current_setting('prueba.os')::uuid);
reset role;
select test.afirmar((select aprobacion = 'APROBADA' from public.ordenes_servicio where id = current_setting('prueba.os')::uuid),
  'Con la cuenta registrada, Gerencia la aprueba');
select pg_temp.como('adm');
set local role authenticated;
select count(*) as adm_ve_cuenta from public.proveedor_cuentas where proveedor_id = current_setting('prueba.prov')::uuid \gset
reset role;
select test.afirmar(:'adm_ve_cuenta' = 1, 'Administración ve la cuenta del proveedor, la que va en la OS');

-- 3. Control documental -------------------------------------------------------------------
select pg_temp.como('log');
set local role authenticated;
select public.documento_de_servicio_no_aplica(current_setting('prueba.os')::uuid, 'GUIA', true);
select tiene_cuenta, aprobada, conformidad, comprobante, guia, informe, detraccion
  from public.control_documental_de_servicios(array[current_setting('prueba.os')::uuid]) \gset c_
reset role;
select test.afirmar(:'c_tiene_cuenta'::boolean and :'c_aprobada' = 'TIENE' and :'c_conformidad' = 'FALTA' and :'c_comprobante' = 'FALTA'
                    and :'c_guia' = 'NO_APLICA' and :'c_informe' = 'FALTA' and :'c_detraccion' = 'NO_APLICA',
  'El control documental dice en qué va cada punto, con la guía marcada como «no aplica»');
select pg_temp.como('log');
set local role authenticated;
select public.documento_de_servicio_no_aplica(current_setting('prueba.os')::uuid, 'GUIA', false);
select guia as guia_otra_vez from public.control_documental_de_servicios(array[current_setting('prueba.os')::uuid]) \gset
reset role;
select test.afirmar(:'guia_otra_vez' = 'FALTA', 'Desmarcada, la guía vuelve a faltar');

-- La conformidad es el acta firmada subida a la OS, no el «Conforme» del avance.
-- Almacén ve la OS pero no lee sus archivos: el control le dice lo mismo.
set local session_replication_role = replica;
insert into public.documentos_orden_servicio (orden_servicio_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (current_setting('prueba.os')::uuid, 'CONFORMIDAD', 'acta.pdf', current_setting('prueba.os') || '/acta.pdf', 'application/pdf', 2048, :'log_id');
set local session_replication_role = origin;
select pg_temp.como('log');
set local role authenticated;
select public.documento_de_servicio_no_aplica(current_setting('prueba.os')::uuid, 'INFORME', true);
reset role;
select pg_temp.como('alm');
set local role authenticated;
select count(*) as alm_lee_docs from public.documentos_orden_servicio where orden_servicio_id = current_setting('prueba.os')::uuid \gset
select conformidad as alm_conformidad, informe as alm_informe, comprobante as alm_comprobante
  from public.control_documental_de_servicios(array[current_setting('prueba.os')::uuid]) \gset
reset role;
select test.afirmar(:'alm_lee_docs' = 0, 'Almacén no lee los archivos de la OS');
select test.afirmar(:'alm_conformidad' = 'TIENE' and :'alm_informe' = 'NO_APLICA' and :'alm_comprobante' = 'FALTA',
  'A Almacén el control le dice lo mismo que a Logística: la conformidad subida, el informe que no aplica, la factura que falta');

select pg_temp.como('rrhh');
select test.debe_fallar(
  $q$set local role authenticated; select public.documento_de_servicio_no_aplica(current_setting('prueba.os')::uuid, 'INFORME', true)$q$,
  'RR. HH. no marca documentos de la OS', 'No tienes permiso');
set local role authenticated;
select count(*) as rrhh_ve_os from public.control_documental_de_servicios(array[current_setting('prueba.os')::uuid]) \gset
reset role;
select test.afirmar(:'rrhh_ve_os' = 0, 'El control documental no responde por una OS que RR. HH. no ve');
set local role authenticated;
select coalesce(public.proveedor_tiene_cuenta(current_setting('prueba.prov')::uuid)::text, 'nada') as rrhh_tiene \gset
reset role;
select test.afirmar(:'rrhh_tiene' = 'nada', 'A quien no ve las OS no le dice si el proveedor tiene cuenta');

rollback;
