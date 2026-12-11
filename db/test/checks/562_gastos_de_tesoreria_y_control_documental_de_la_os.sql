-- Los gastos del mes los registra Tesorería con su comprobante, y la OS no se
-- aprueba sin la cuenta del proveedor y lleva su control documental
-- (migraciones 20261212130000 y 20261212140000; observaciones de
-- Administración, entrega 4, 2026-12-11). Con la cuenta de cada puesto y
-- `set local role authenticated`:
--   * Tesorería registra un gasto con su comprobante; sin comprobante no entra,
--     salvo la depreciación; el mismo envío otra vez devuelve el mismo; con otros
--     datos lo dice; lo anula con motivo;
--   * Administración ya no registra gastos (ni por la función de antes) y sí los ve;
--   * Gerencia no aprueba una OS sin cuenta del proveedor; con la cuenta, sí;
--   * Logística marca la guía como «no aplica» y la desmarca; RR. HH. no;
--   * el control documental dice en qué va cada punto.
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
select set_config('prueba.teso', :'teso_id', true);
select set_config('prueba.adm', :'adm_id', true);
select set_config('prueba.ger', :'ger_id', true);
select set_config('prueba.log', :'log_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.gasto', gen_random_uuid()::text, true);
select set_config('prueba.prov', gen_random_uuid()::text, true);
select set_config('prueba.os', gen_random_uuid()::text, true);

create function pg_temp.como(p_quien text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
end $$;

-- Armazón: el comprobante ya subido por Tesorería, un proveedor sin cuenta y su OS.
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('gastos-del-mes', current_setting('prueba.gasto') || '/voucher.pdf', :'teso_id', '{"size": 2048, "mimetype": "application/pdf"}');
insert into public.proveedores (id, tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito)
values (current_setting('prueba.prov')::uuid, 'RUC', '20990005649', 'QA SERVICIOS 562 S.A.C.', 'CONTADO', 0);
insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, creado_por)
values (current_setting('prueba.os')::uuid, 'OS-9562-MW', current_setting('prueba.prov')::uuid, 'QA SERVICIOS 562 S.A.C.', 'Prueba 562', 500, :'log_id');
set local session_replication_role = origin;

-- 1. Gastos del mes ----------------------------------------------------------------------
select pg_temp.como('teso');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN', null, null, null, null)$q$,
  'Sin comprobante, el pago no entra', 'Falta el comprobante');
set local role authenticated;
select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN',
  current_setting('prueba.gasto') || '/voucher.pdf', 'voucher.pdf', 'application/pdf', 2048) as gasto \gset
select public.registrar_gasto_del_mes(current_setting('prueba.gasto')::uuid, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 120.50, 'PEN',
  current_setting('prueba.gasto') || '/voucher.pdf', 'voucher.pdf', 'application/pdf', 2048) as otra_vez \gset
select public.registrar_gasto_del_mes(gen_random_uuid(), current_date, 'DEPRECIACION_MAQUINARIA', 'Depreciación de prueba 562', 80, 'PEN', null, null, null, null) as depreciacion \gset
reset role;
select test.afirmar(:'gasto' = current_setting('prueba.gasto') and :'otra_vez' = :'gasto', 'Tesorería registra el gasto con su comprobante, y el mismo envío no lo repite');
select test.afirmar((select periodo = date_trunc('month', current_date)::date and fecha_pago = current_date and comprobante_ruta is not null
                       and registrado_por = current_setting('prueba.teso')::uuid
                       from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid),
  'El gasto toma su mes del día del pago y guarda quién lo pagó y su comprobante');
select test.afirmar((select comprobante_ruta is null from public.gastos_generales_mes where id = :'depreciacion'::uuid),
  'La depreciación no es un pago: entra sin comprobante');
select test.debe_fallar(
  format($q$set local role authenticated; select public.registrar_gasto_del_mes(%L::uuid, current_date, 'ELECTRICIDAD', 'Luz de prueba 562', 999, 'PEN', %L, 'voucher.pdf', 'application/pdf', 2048)$q$,
         current_setting('prueba.gasto'), current_setting('prueba.gasto') || '/voucher.pdf'),
  'El mismo envío con otro importe lo dice', 'la primera vez que lo enviaste');

select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_del_mes(gen_random_uuid(), current_date, 'AGUA', 'Agua de prueba 562', 50, 'PEN', null, null, null, null)$q$,
  'Administración ya no registra gastos del mes', 'tesoreria.gastos_del_mes');
select test.debe_fallar(
  $q$set local role authenticated; select public.registrar_gasto_general(gen_random_uuid(), current_date, 'AGUA', 'Agua de prueba 562', 50, 'PEN', 'HORAS', null)$q$,
  'Ni por la función de antes', 'permission denied');
set local role authenticated;
select count(*) as ve_adm from public.gastos_generales_mes where id = current_setting('prueba.gasto')::uuid \gset
select count(*) as ve_voucher from storage.objects where bucket_id = 'gastos-del-mes' and name = current_setting('prueba.gasto') || '/voucher.pdf' \gset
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

select pg_temp.como('rrhh');
select test.debe_fallar(
  $q$set local role authenticated; select public.documento_de_servicio_no_aplica(current_setting('prueba.os')::uuid, 'INFORME', true)$q$,
  'RR. HH. no marca documentos de la OS', 'No tienes permiso');
set local role authenticated;
select count(*) as rrhh_ve_os from public.control_documental_de_servicios(array[current_setting('prueba.os')::uuid]) \gset
reset role;
select test.afirmar(:'rrhh_ve_os' = 0, 'El control documental no responde por una OS que RR. HH. no ve');

rollback;
