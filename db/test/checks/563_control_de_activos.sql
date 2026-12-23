-- El control de activos (migración 20261213100000; observaciones de
-- Administración, entrega 5, pedidos 18 a 21, 2026-12-11). Con la cuenta de
-- cada puesto y `set local role authenticated`:
--   * Administración da de alta un vehículo (placa y VIN no se repiten, el
--     vehículo lleva al menos uno), lo corrige, le carga el SOAT y el seguro
--     con su vigencia y su póliza escaneada; el mismo envío otra vez no lo
--     repite y con otros datos lo dice; Tesorería recibe el aviso del SOAT;
--   * Tesorería registra el pago del SOAT con su comprobante (obligatorio, suyo
--     y entero); Administración no registra pagos ni Tesorería activos;
--   * con el pago vigente la póliza no se anula; anulado el pago, sí;
--   * Administración registra la venta (lleva precio), el activo pasa a
--     «vendido», ya no se corrige ni se le carga póliza; adjunta el documento
--     notarial, que sin venta no entra; Contabilidad, Gerencia y Tesorería
--     reciben el aviso y ven la venta, el documento y su archivo;
--   * Tesorería registra el cobro de la venta; un traspaso no se cobra;
--   * anular la venta con el cobro vigente no se puede; sin él, el activo
--     vuelve a «en uso»;
--   * Almacén no ve nada de esto, ni en la auditoría; nada se borra;
--   * la revisión diaria avisa a Gerencia y Administración a los 30, 15 y 7
--     días y al vencer, una vez cada uno, y no avisa de la póliza ya renovada.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA563', 'Oficina', 'qa-563-adm@demo.pe', 'ADMINISTRACION', :'sede_id') as adm_id \gset
select test.crear_usuario('QA563', 'Caja', 'qa-563-teso@demo.pe', 'TESORERIA', :'sede_id') as teso_id \gset
select test.crear_usuario('QA563', 'Cuentas', 'qa-563-cont@demo.pe', 'CONTABILIDAD', :'sede_id') as cont_id \gset
select test.crear_usuario('QA563', 'Gerencia', 'qa-563-ger@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('QA563', 'Almacen', 'qa-563-alm@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select set_config('prueba.adm', :'adm_id', true);
select set_config('prueba.teso', :'teso_id', true);
-- La cuenta de la caja que mueve cada pago y el cobro de la venta (migración 20270104300000; el detalle, en el check 644).
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.cont', :'cont_id', true);
select set_config('prueba.ger', :'ger_id', true);
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.activo', gen_random_uuid()::text, true);
select set_config('prueba.activo2', gen_random_uuid()::text, true);
select set_config('prueba.soat', gen_random_uuid()::text, true);
select set_config('prueba.seguro', gen_random_uuid()::text, true);
select set_config('prueba.pago', gen_random_uuid()::text, true);
select set_config('prueba.venta', gen_random_uuid()::text, true);
select set_config('prueba.doc', gen_random_uuid()::text, true);
select set_config('prueba.cobro', gen_random_uuid()::text, true);
select set_config('prueba.ruta_poliza', current_setting('prueba.soat') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.ruta_pago', current_setting('prueba.pago') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.ruta_ajena', current_setting('prueba.pago') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.ruta_doc', current_setting('prueba.doc') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.ruta_cobro', current_setting('prueba.cobro') || '/' || gen_random_uuid() || '.jpg', true);

create function pg_temp.como(p_quien text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
end $$;

-- Armazón: los archivos ya subidos, cada uno por quien lo anota; uno de
-- Administración en la carpeta del pago, que Tesorería no puede usar.
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('activos', current_setting('prueba.ruta_poliza'), :'adm_id', '{"size": 4096, "mimetype": "application/pdf"}'),
       ('activos', current_setting('prueba.ruta_pago'), :'teso_id', '{"size": 2048, "mimetype": "application/pdf"}'),
       ('activos', current_setting('prueba.ruta_ajena'), :'adm_id', '{"size": 2048, "mimetype": "application/pdf"}'),
       ('activos', current_setting('prueba.ruta_doc'), :'adm_id', '{"size": 8192, "mimetype": "application/pdf"}'),
       ('activos', current_setting('prueba.ruta_cobro'), :'teso_id', '{"size": 1024, "mimetype": "image/jpeg"}');
set local session_replication_role = origin;

-- 1. El activo -----------------------------------------------------------------------------------
select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(gen_random_uuid(), true, 'VEHICULO', 'Camioneta sin placa', 'TOYOTA', 'HILUX', 2022, null, null, null, null, null, null, null, null, null)$q$,
  'Un vehículo sin placa ni VIN no entra', 'placa o su VIN');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(gen_random_uuid(), true, 'VEHICULO', 'Camioneta', 'TOYOTA', 'HILUX', 1900, null, 'QA5-631', null, null, null, null, null, null, null)$q$,
  'El año fuera de rango no entra', 'año de fabricación');
set local role authenticated;
select public.activos_guardar(current_setting('prueba.activo')::uuid, true, 'VEHICULO', 'camioneta  pick up', 'toyota', 'hilux 4x4', 2022, 'blanco',
  'qa5 631', '8ajba3cd0n1234567', null, (current_date - 400), 145000, 'PEN', 'Logística', null) as activo \gset
select public.activos_guardar(current_setting('prueba.activo')::uuid, true, 'VEHICULO', 'camioneta  pick up', 'toyota', 'hilux 4x4', 2022, 'blanco',
  'qa5 631', '8ajba3cd0n1234567', null, (current_date - 400), 145000, 'PEN', 'Logística', null) as otra_vez \gset
reset role;
select test.afirmar(:'activo' = current_setting('prueba.activo') and :'otra_vez' = :'activo', 'Administración da de alta el vehículo, y el mismo envío no lo repite');
select test.afirmar((select descripcion = 'CAMIONETA PICK UP' and marca = 'TOYOTA' and placa = 'QA5631' and vin = '8AJBA3CD0N1234567'
                       and estado = 'EN_USO' and creado_por = current_setting('prueba.adm')::uuid
                       from public.activos where id = current_setting('prueba.activo')::uuid),
  'El activo se guarda en mayúsculas, con la placa y el VIN sin espacios');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(current_setting('prueba.activo')::uuid, true, 'VEHICULO', 'Camioneta', 'TOYOTA', 'HILUX', 2022, null, 'QA5631', null, null, null, null, null, null, null)$q$,
  'El mismo envío con otros datos lo dice', 'la primera vez que lo enviaste');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(current_setting('prueba.activo2')::uuid, true, 'VEHICULO', 'Otra camioneta', 'NISSAN', 'FRONTIER', 2021, null, 'QA5-631', null, null, null, null, null, null, null)$q$,
  'La placa no se repite, con guion o sin él', 'ya está registrada');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(current_setting('prueba.activo2')::uuid, true, 'VEHICULO', 'Otra camioneta', 'NISSAN', 'FRONTIER', 2021, null, null, '8AJBA3CD0N1234567', null, null, null, null, null, null)$q$,
  'El VIN no se repite', 'ya está registrado');
set local role authenticated;
select public.activos_guardar(current_setting('prueba.activo')::uuid, false, 'VEHICULO', 'Camioneta pick up', 'Toyota', 'Hilux 4x4', 2022, 'Plata',
  'QA5-631', '8AJBA3CD0N1234567', '2GD1234567', (current_date - 400), 145000, 'PEN', 'Logística', 'La usa el conductor') as corregido \gset
reset role;
select test.afirmar((select color = 'PLATA' and numero_motor = '2GD1234567' and placa = 'QA5-631' from public.activos where id = current_setting('prueba.activo')::uuid),
  'Administración corrige el activo en uso');

select pg_temp.como('teso');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(gen_random_uuid(), true, 'OTRO', 'Laptop de caja', null, null, null, null, null, null, null, null, null, null, null, null)$q$,
  'Tesorería no registra activos', 'Administración');

-- 2. El SOAT y el seguro -------------------------------------------------------------------------
select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_poliza(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'SOAT', 'Rimac', null, current_date, current_date - 1, null, null, null, null)$q$,
  'La póliza que vence antes de empezar no entra', 'el vencimiento va después');
set local role authenticated;
select public.activos_registrar_poliza(current_setting('prueba.soat')::uuid, current_setting('prueba.activo')::uuid, 'SOAT', 'rimac seguros', 'soat-0001',
  current_date - 335, current_date + 30, 180, 'PEN', current_setting('prueba.ruta_poliza'), 'soat.pdf') as soat \gset
select public.activos_registrar_poliza(current_setting('prueba.soat')::uuid, current_setting('prueba.activo')::uuid, 'SOAT', 'rimac seguros', 'soat-0001',
  current_date - 335, current_date + 30, 180, 'PEN', current_setting('prueba.ruta_poliza'), 'soat.pdf') as soat_otra_vez \gset
select public.activos_registrar_poliza(current_setting('prueba.seguro')::uuid, current_setting('prueba.activo')::uuid, 'SEGURO', 'Pacífico', null,
  current_date - 10, current_date + 355, null, null, null, null) as seguro \gset
reset role;
select test.afirmar(:'soat' = current_setting('prueba.soat') and :'soat_otra_vez' = :'soat', 'Administración carga el SOAT, y el mismo envío no lo repite');
select test.afirmar((select aseguradora = 'RIMAC SEGUROS' and numero = 'SOAT-0001' and documento_mime = 'application/pdf' and documento_tamano = 4096
                       from public.activo_polizas where id = current_setting('prueba.soat')::uuid),
  'La póliza guarda su archivo con el tipo y el tamaño de Storage');
select test.afirmar((select count(*) = 1 from public.notificaciones n
                       where n.usuario_id = current_setting('prueba.teso')::uuid and n.origen_id = current_setting('prueba.soat')::uuid
                         and n.titulo like 'SOAT por pagar: QA5-631%'),
  'Tesorería recibe el aviso del SOAT por pagar');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_poliza(current_setting('prueba.soat')::uuid, current_setting('prueba.activo')::uuid, 'SOAT', 'rimac seguros', 'soat-0001', current_date - 335, current_date + 60, 180, 'PEN', current_setting('prueba.ruta_poliza'), 'soat.pdf')$q$,
  'El mismo SOAT con otro vencimiento lo dice', 'la primera vez que lo enviaste');

-- 3. El pago de Tesorería ---------------------------------------------------------------------------
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(gen_random_uuid(), current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null, 'SOAT', current_date, 180, 'PEN', null, current_setting('prueba.ruta_ajena'), 'x.pdf', false, current_setting('prueba.caja')::uuid, null)$q$,
  'Administración no registra pagos', 'Tesorería');
select pg_temp.como('teso');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(current_setting('prueba.pago')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null, 'SOAT', current_date, 180, 'PEN', null, null, null, false, current_setting('prueba.caja')::uuid, null)$q$,
  'Sin comprobante el pago no entra', 'Falta el comprobante');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(current_setting('prueba.pago')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null, 'SOAT', current_date, 180, 'PEN', null, current_setting('prueba.ruta_ajena'), 'x.pdf', false, current_setting('prueba.caja')::uuid, null)$q$,
  'Con un comprobante que subió otra cuenta, no entra', 'no terminó de subir');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(current_setting('prueba.pago')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null, 'SEGURO', current_date, 180, 'PEN', null, current_setting('prueba.ruta_pago'), 'v.pdf', false, current_setting('prueba.caja')::uuid, null)$q$,
  'El pago del seguro no va con la póliza del SOAT', 'no el seguro');
set local role authenticated;
select public.activos_registrar_pago(current_setting('prueba.pago')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null,
  'SOAT', current_date, 180, 'PEN', null, current_setting('prueba.ruta_pago'), 'voucher.pdf', false, current_setting('prueba.caja')::uuid, null) as pago \gset
select public.activos_registrar_pago(current_setting('prueba.pago')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.soat')::uuid, null,
  'SOAT', current_date, 180, 'PEN', null, current_setting('prueba.ruta_pago'), 'voucher.pdf', false, current_setting('prueba.caja')::uuid, null) as pago_otra_vez \gset
reset role;
select test.afirmar(:'pago' = current_setting('prueba.pago') and :'pago_otra_vez' = :'pago', 'Tesorería registra el pago del SOAT con su comprobante, y el mismo envío no lo repite');
select test.afirmar((select comprobante_mime = 'application/pdf' and comprobante_tamano = 2048 and registrado_por = current_setting('prueba.teso')::uuid
                       from public.activo_pagos where id = current_setting('prueba.pago')::uuid),
  'El pago guarda quién lo registró y su comprobante con el tipo y el tamaño de Storage');

select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_anular_poliza(current_setting('prueba.soat')::uuid, 'Se cargó mal la fecha')$q$,
  'Con el pago vigente, la póliza no se anula', 'pídele que lo anule primero');
select pg_temp.como('teso');
set local role authenticated;
select public.activos_anular_pago(current_setting('prueba.pago')::uuid, 'Era de otro vehículo') as pago_anulado \gset
reset role;
select pg_temp.como('adm');
set local role authenticated;
select public.activos_anular_poliza(current_setting('prueba.soat')::uuid, 'Se cargó mal la fecha') as soat_anulado \gset
reset role;
select test.afirmar((select anulada_en is not null and anulada_por = current_setting('prueba.adm')::uuid and motivo_anulacion = 'Se cargó mal la fecha'
                       from public.activo_polizas where id = current_setting('prueba.soat')::uuid)
                    and (select anulado_en is not null from public.activo_pagos where id = current_setting('prueba.pago')::uuid),
  'Anulado el pago, Administración anula la póliza; las dos quedan a la vista con su motivo');

-- 4. La revisión diaria ------------------------------------------------------------------------------
-- El seguro vence en 355 días; un SOAT nuevo, en 12. Con el día de la revisión
-- se prueba sin esperar: a 12 días toca el aviso de 15.
select pg_temp.como('adm');
set local role authenticated;
select public.activos_registrar_poliza(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'SOAT', 'La Positiva', null,
  current_date - 353, current_date + 12, null, null, null, null) as soat_nuevo \gset
reset role;
select set_config('prueba.soat_nuevo', :'soat_nuevo', true);
-- El día de la revisión: el primer laborable desde hoy.
select min(d)::date as dia from generate_series(current_date, current_date + 10, interval '1 day') d where public.es_laborable(d::date) \gset
select set_config('prueba.dia', :'dia', true);
select set_config('prueba.d', ((current_date + 12) - :'dia'::date)::text, true);
reset role;
select cuentas as avisos_1 from public.revisar_activos(:'dia'::date) where tipo = 'POR_VENCER' \gset
select cuentas as avisos_2 from public.revisar_activos(:'dia'::date) where tipo = 'POR_VENCER' \gset
select test.afirmar(:'avisos_1'::int >= 2 and :'avisos_2'::int = 0, 'La revisión avisa del SOAT por vencer una vez, a Gerencia y Administración');
select test.afirmar((select count(*) = 1 from public.notificaciones n where n.usuario_id = current_setting('prueba.ger')::uuid
                       and n.origen_id = current_setting('prueba.soat_nuevo')::uuid and n.titulo like 'SOAT por vencer: QA5-631%')
                    and (select count(*) = 1 from public.notificaciones n where n.usuario_id = current_setting('prueba.adm')::uuid
                       and n.origen_id = current_setting('prueba.soat_nuevo')::uuid)
                    and (select count(*) = 0 from public.notificaciones n where n.usuario_id in (current_setting('prueba.cont')::uuid, current_setting('prueba.teso')::uuid)
                       and n.origen_id = current_setting('prueba.soat_nuevo')::uuid and n.titulo like '%por vencer%'),
  'El aviso de vencimiento llega a Gerencia y Administración, no a Contabilidad ni a Tesorería');
select test.afirmar((select count(*) = 0 from public.activo_avisos a join public.activo_polizas p on p.id = a.poliza_id
                      where p.activo_id = current_setting('prueba.activo')::uuid and p.tipo = 'SEGURO'),
  'El seguro con casi un año por delante no avisa');
-- Vencido: un día después de vencer, avisa una vez.
select cuentas as vencidos from public.revisar_activos((
  select min(d)::date from generate_series(current_date + 13, current_date + 23, interval '1 day') d where public.es_laborable(d::date))) where tipo = 'VENCIDO' \gset
select test.afirmar(:'vencidos'::int >= 2, 'Al vencer, la revisión avisa una vez más');
-- Renovado: un SOAT que vence después deja a la vieja sin aviso.
select pg_temp.como('adm');
set local role authenticated;
select public.activos_registrar_poliza(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'SOAT', 'La Positiva', null,
  current_date + 12, current_date + 377, null, null, null, null) as soat_renovado \gset
reset role;
select count(*) as antes from public.activo_avisos where poliza_id = current_setting('prueba.soat_nuevo')::uuid \gset
select polizas as renovadas from public.revisar_activos((
  select min(d)::date from generate_series(current_date + 13, current_date + 23, interval '1 day') d where public.es_laborable(d::date))) where tipo = 'VENCIDO' \gset
select test.afirmar(:'renovadas'::int = 0 and (select count(*) from public.activo_avisos where poliza_id = current_setting('prueba.soat_nuevo')::uuid) = :'antes'::int,
  'La póliza ya renovada no vuelve a avisar');

-- 5. La venta ----------------------------------------------------------------------------------------
select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_adjuntar_documento(current_setting('prueba.doc')::uuid, current_setting('prueba.activo')::uuid, null, 'NOTARIAL', 'Acta de transferencia', current_setting('prueba.ruta_doc'), 'acta.pdf')$q$,
  'Sin venta, el documento notarial no entra', 'regístralo primero');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_transferencia(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'VENTA', current_date, 'Transportes QA SAC', '20990005631', null, null, null, null)$q$,
  'La venta lleva su precio', 'precio de la venta');
set local role authenticated;
select public.activos_registrar_transferencia(current_setting('prueba.venta')::uuid, current_setting('prueba.activo')::uuid, 'VENTA', current_date,
  'transportes qa sac', '20990005631', 98000, 'PEN', 'notaría qa', null) as venta \gset
select public.activos_adjuntar_documento(current_setting('prueba.doc')::uuid, current_setting('prueba.activo')::uuid, current_setting('prueba.venta')::uuid,
  'NOTARIAL', 'Acta de transferencia vehicular', current_setting('prueba.ruta_doc'), 'acta.pdf') as doc \gset
reset role;
select test.afirmar((select estado = 'VENDIDO' from public.activos where id = current_setting('prueba.activo')::uuid)
                    and (select adquirente = 'TRANSPORTES QA SAC' and notaria = 'NOTARÍA QA' from public.activo_transferencias where id = current_setting('prueba.venta')::uuid),
  'Con la venta el activo pasa a «vendido», y el comprador va en mayúsculas');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_guardar(current_setting('prueba.activo')::uuid, false, 'VEHICULO', 'Camioneta', 'TOYOTA', 'HILUX', 2022, null, 'QA5-631', null, null, null, null, null, null, null)$q$,
  'El activo vendido ya no se corrige', 'ya no está en uso');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_poliza(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'SEGURO', 'Rimac', null, current_date, current_date + 365, null, null, null, null)$q$,
  'Al activo vendido no se le carga póliza', 'ya no está en uso');
select test.afirmar((select count(*) = 3 from public.notificaciones n
                       where n.origen_id = current_setting('prueba.venta')::uuid
                         and n.usuario_id in (current_setting('prueba.cont')::uuid, current_setting('prueba.teso')::uuid, current_setting('prueba.ger')::uuid)),
  'Contabilidad, Tesorería y Gerencia reciben el aviso de la venta');

select pg_temp.como('cont');
set local role authenticated;
select count(*) as ve_venta from public.activo_transferencias where id = current_setting('prueba.venta')::uuid \gset
select count(*) as ve_doc from public.activo_documentos where id = current_setting('prueba.doc')::uuid \gset
select count(*) as ve_archivo from storage.objects where bucket_id = 'activos' and name = current_setting('prueba.ruta_doc') \gset
reset role;
select test.afirmar(:'ve_venta' = 1 and :'ve_doc' = 1 and :'ve_archivo' = 1, 'Contabilidad ve la venta, el documento notarial y su archivo');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(gen_random_uuid(), current_setting('prueba.activo')::uuid, null, current_setting('prueba.venta')::uuid, 'COBRO_DE_VENTA', current_date, 98000, 'PEN', null, current_setting('prueba.ruta_cobro'), 'c.jpg', false, current_setting('prueba.caja')::uuid, null)$q$,
  'Contabilidad no registra pagos', 'Tesorería');

select pg_temp.como('teso');
set local role authenticated;
select public.activos_registrar_pago(current_setting('prueba.cobro')::uuid, current_setting('prueba.activo')::uuid, null, current_setting('prueba.venta')::uuid,
  'COBRO_DE_VENTA', current_date, 98000, 'PEN', 'Depósito del comprador', current_setting('prueba.ruta_cobro'), 'deposito.jpg', false, current_setting('prueba.caja')::uuid, null) as cobro \gset
reset role;
select test.afirmar((select concepto = 'COBRO_DE_VENTA' and comprobante_mime = 'image/jpeg' from public.activo_pagos where id = current_setting('prueba.cobro')::uuid),
  'Tesorería registra el cobro de la venta con su comprobante');

select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_anular_transferencia(current_setting('prueba.venta')::uuid, 'El comprador se retiró')$q$,
  'Con el cobro vigente, la venta no se anula', 'pídele que lo anule primero');
select pg_temp.como('teso');
set local role authenticated;
select public.activos_anular_pago(current_setting('prueba.cobro')::uuid, 'El depósito se devolvió') as cobro_anulado \gset
reset role;
select pg_temp.como('adm');
set local role authenticated;
select public.activos_anular_transferencia(current_setting('prueba.venta')::uuid, 'El comprador se retiró') as venta_anulada \gset
reset role;
select test.afirmar((select estado = 'EN_USO' from public.activos where id = current_setting('prueba.activo')::uuid)
                    and (select anulada_en is not null from public.activo_transferencias where id = current_setting('prueba.venta')::uuid)
                    and (select count(*) = 1 from public.activo_documentos where id = current_setting('prueba.doc')::uuid),
  'Anulada la venta, el activo vuelve a «en uso» y el documento notarial queda');

-- Un traspaso no se cobra.
set local role authenticated;
select public.activos_registrar_transferencia(gen_random_uuid(), current_setting('prueba.activo')::uuid, 'TRASPASO', current_date,
  'Metal Work Servicios SAC', null, null, null, null, null) as traspaso \gset
reset role;
select set_config('prueba.traspaso', :'traspaso', true);
select pg_temp.como('teso');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_registrar_pago(gen_random_uuid(), current_setting('prueba.activo')::uuid, null, current_setting('prueba.traspaso')::uuid, 'COBRO_DE_VENTA', current_date, 10, 'PEN', null, current_setting('prueba.ruta_cobro'), 'c.jpg', false, current_setting('prueba.caja')::uuid, null)$q$,
  'Un traspaso no se cobra', 'no se cobra');

-- 6. Quien no es del módulo no ve nada, y nada se borra -------------------------------------------------
select pg_temp.como('alm');
set local role authenticated;
select count(*) as alm_activos from public.activos \gset
select count(*) as alm_polizas from public.activo_polizas \gset
select count(*) as alm_docs from public.activo_documentos \gset
select count(*) as alm_archivos from storage.objects where bucket_id = 'activos' \gset
select count(*) as alm_auditoria from public.audit_log where tabla like 'activo%' \gset
reset role;
select test.afirmar(:'alm_activos' = 0 and :'alm_polizas' = 0 and :'alm_docs' = 0 and :'alm_archivos' = 0 and :'alm_auditoria' = 0,
  'Almacén no ve los activos, sus pólizas, sus documentos, sus archivos ni su auditoría');
select test.debe_fallar(
  $q$set local role authenticated; select public.activos_dar_de_baja(current_setting('prueba.activo')::uuid, 'Prueba de Almacén')$q$,
  'Almacén no da de baja un activo', 'Administración');

select pg_temp.como('adm');
select test.debe_fallar(
  $q$set local role authenticated; delete from public.activo_pagos where id = current_setting('prueba.pago')::uuid$q$,
  'Ni Administración borra un pago', 'permission denied');
select test.debe_fallar(
  $q$delete from public.activos where id = current_setting('prueba.activo')::uuid$q$,
  'Ni por fuera de la aplicación se borra un activo', 'no se borra');

-- La baja y la reactivación.
set local role authenticated;
select public.activos_guardar(current_setting('prueba.activo2')::uuid, true, 'MAQUINARIA', 'Compresora de aire', 'Schulz', null, null, null, null, null, null, null, null, null, 'Planta', null) as maquina \gset
select public.activos_dar_de_baja(current_setting('prueba.activo2')::uuid, 'Se malogró sin arreglo') as baja \gset
reset role;
select test.afirmar((select estado = 'DADO_DE_BAJA' and baja_por = current_setting('prueba.adm')::uuid from public.activos where id = current_setting('prueba.activo2')::uuid),
  'Administración da de baja un activo con su motivo');
set local role authenticated;
select test.debe_fallar(
  $q$select public.activos_reactivar(current_setting('prueba.activo2')::uuid, 'no')$q$,
  'Reactivar pide su motivo', 'por qué vuelve');
select public.activos_reactivar(current_setting('prueba.activo2')::uuid, 'La baja fue un error de registro') as reactivado \gset
select public.activos_reactivar(current_setting('prueba.activo2')::uuid, 'La baja fue un error de registro') as reactivado_otra_vez \gset
reset role;
select test.afirmar((select estado = 'EN_USO' and baja_en is null from public.activos where id = current_setting('prueba.activo2')::uuid),
  'Si la baja fue un error, se reactiva, y el mismo envío no falla');
select test.afirmar((select count(*) = 1 and bool_and(baja_motivo = 'Se malogró sin arreglo' and reactivacion_motivo = 'La baja fue un error de registro'
                                                       and reactivado_por = current_setting('prueba.adm')::uuid)
                       from public.activo_bajas where activo_id = current_setting('prueba.activo2')::uuid),
  'La baja de antes y su reactivación quedan a la vista en activo_bajas');
select pg_temp.como('cont');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.activo_bajas where activo_id = current_setting('prueba.activo2')::uuid),
  'Contabilidad ve la baja deshecha');
select test.debe_fallar(
  $q$select public.activos_reactivar(current_setting('prueba.activo2')::uuid, 'Intento de Contabilidad')$q$,
  'Contabilidad no reactiva', 'Administración');
reset role;

-- La póliza cargada sin escanear recibe su escaneo después, una vez.
select set_config('prueba.seguro2', gen_random_uuid()::text, true);
select set_config('prueba.ruta_seguro2', current_setting('prueba.seguro2') || '/' || gen_random_uuid() || '.pdf', true);
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('activos', current_setting('prueba.ruta_seguro2'), :'adm_id', '{"size": 3000, "mimetype": "application/pdf"}');
set local session_replication_role = origin;
select pg_temp.como('adm');
set local role authenticated;
select public.activos_registrar_poliza(current_setting('prueba.seguro2')::uuid, current_setting('prueba.activo2')::uuid, 'SEGURO', 'Pacifico', null,
  current_date, current_date + 365, 500, 'USD', null, null) as seguro2 \gset
select public.activos_adjuntar_poliza(current_setting('prueba.seguro2')::uuid, current_setting('prueba.ruta_seguro2'), 'poliza.pdf') as adjunta \gset
select public.activos_adjuntar_poliza(current_setting('prueba.seguro2')::uuid, current_setting('prueba.ruta_seguro2'), 'poliza.pdf') as adjunta_otra_vez \gset
select test.debe_fallar(
  $q$select public.activos_adjuntar_poliza(current_setting('prueba.seguro2')::uuid, current_setting('prueba.seguro2') || '/' || gen_random_uuid() || '.pdf', 'otra.pdf')$q$,
  'La póliza que ya tiene su escaneo no lo cambia', 'ya tiene su escaneo');
reset role;
select test.afirmar((select documento_ruta = current_setting('prueba.ruta_seguro2') and documento_tamano = 3000 from public.activo_polizas where id = current_setting('prueba.seguro2')::uuid),
  'Administración adjunta el escaneo de la póliza que se cargó sin él, y el mismo envío no falla');
select pg_temp.como('teso');
set local role authenticated;
select test.debe_fallar(
  $q$select public.activos_adjuntar_poliza(current_setting('prueba.seguro2')::uuid, current_setting('prueba.ruta_seguro2'), 'poliza.pdf')$q$,
  'Tesorería no adjunta pólizas', 'Administración');
-- El seguro en dólares pagado en soles: Tesorería dice que con ese pago queda pagado.
select set_config('prueba.pago2', gen_random_uuid()::text, true);
reset role;
select set_config('prueba.ruta_pago2', current_setting('prueba.pago2') || '/' || gen_random_uuid() || '.pdf', true);
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('activos', current_setting('prueba.ruta_pago2'), :'teso_id', '{"size": 2000, "mimetype": "application/pdf"}');
set local session_replication_role = origin;
select pg_temp.como('teso');
set local role authenticated;
select public.activos_registrar_pago(current_setting('prueba.pago2')::uuid, current_setting('prueba.activo2')::uuid, current_setting('prueba.seguro2')::uuid, null,
  'SEGURO', current_date, 1900, 'PEN', null, current_setting('prueba.ruta_pago2'), 'voucher.pdf', true, current_setting('prueba.caja')::uuid, null) as pago2 \gset
select test.debe_fallar(
  $q$select public.activos_registrar_pago(gen_random_uuid(), current_setting('prueba.activo2')::uuid, null, null, 'IMPUESTO', current_date, 10, 'PEN', 'Impuesto vehicular', current_setting('prueba.ruta_pago2'), 'x.pdf', true, current_setting('prueba.caja')::uuid, null)$q$,
  'Solo el pago de una póliza la deja pagada', 'Solo el pago del SOAT');
reset role;
select test.afirmar((select cancela and moneda = 'PEN' from public.activo_pagos where id = current_setting('prueba.pago2')::uuid),
  'El pago en soles de un seguro en dólares queda marcado como el que lo paga');

rollback;
