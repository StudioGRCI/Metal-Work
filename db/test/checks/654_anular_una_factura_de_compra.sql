-- Contabilidad anula una factura de compra mal registrada (supervisión del 23/12/2026, punto 05;
-- migración 20270122110000). Con la cuenta de cada puesto —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
--
-- Cuatro OC directas de un proveedor: tres con factura y una con boleta.
--   1. Solo Contabilidad la anula, con su motivo y sin pagos. Anulada: sale de lo que se paga,
--      suelta su OC, deja libre su número y queda como evidencia que nadie mueve.
--   2. El borrador también, sin avisarle a Tesorería. Con él, Gerencia no podía anular la OC.
--   3. La que tiene una nota de crédito no se anula mientras la nota siga.
--   4. La que había tomado sola lo pagado por una boleta lo suelta, y al registrar la buena lo
--      vuelve a tomar: nada se paga dos veces.
--   5. Lo mismo con lo pagado a cuenta de una OC con factura (regla 24).
--   6. De dos facturas parciales de una OC, se anula una y la otra sigue.
--   7. La que tomó lo pagado a cuenta de otra OC del mismo proveedor también lo suelta.
--   8. Si era una parte y otra completaba la OC, esa queda como parcial, la OC vuelve a esperar y la buena entra.
--      Si lo pagado de más en otra OC se queda sin factura, no se anula y se dice cuál revisar.
--   9. Si lo soltado pasa a otra factura con saldo, a Tesorería se le dice a cuál.
--  10. La que completaba dos OC también queda como parcial en la suya. La que ya cobra todo lo que
--      sí llegó de una OC cerrada, no.
--  11. No la borra ni quien entra directo a la base.
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'CONTABILIDAD:CON', 'TESORERIA:TES', 'CONDUCTOR:LOG', 'ALMACENERO:ALM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.654@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 654', lower(replace(v, ':', '.')) || '.654@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select 'CHK654-1', 'Material de prueba 654', c.id, u.id
    from (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1) c,
         (select id from public.unidades_medida where codigo = 'UND') u
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social)
  select '2060000654' || d, 'PROVEEDOR DE PRUEBA 654 S.A.C.' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000654' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  insert into public.proveedores (numero_documento, razon_social)
  select '2060000754' || d, 'OTRO PROVEEDOR DE PRUEBA 654 S.A.C.' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000754' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.otro_proveedor', v, true);
  foreach v in array array['oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6', 'oc7', 'oc8', 'oc9', 'oc10', 'oc11', 'oc12', 'f1', 'f1b', 'f1c', 'f2', 'f3', 'f3b', 'f4', 'f4b', 'f5', 'f5b', 'f6', 'f7', 'f8', 'f9', 'f10', 'f10b', 'f11', 'f12', 'f13', 'f14', 'f14b', 'f15', 'f16', 'f17', 'm12',
                           'd3', 'p1', 'p3', 'p4', 'p6', 'p8', 'p9', 'nc'] loop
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
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.subir(p_bucket text, p_ruta text) returns text language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, p_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return p_ruta;
end $$;
-- Contabilidad registra una factura, como en «Registrar comprobante»; en borrador si se dice.
create or replace function pg_temp.factura(p_fact text, p_oc text, p_numero text, p_total numeric,
                                           p_estado text default 'REGISTRADA', p_parcial boolean default false, p_anexo text default null)
returns uuid language plpgsql as $$
begin
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                    condicion_pago, orden_compra_id, documento_compra_id)
  select pg_temp.id(p_fact), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, p_numero, current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', p_total, 'CONTADO',
         case when p_anexo is not null then pg_temp.id(p_oc) end, case when p_anexo is not null then pg_temp.id(p_anexo) end
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  if p_anexo is null and p_oc is not null then
    insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial)
    values (pg_temp.id(p_fact), pg_temp.id(p_oc), p_parcial);
  end if;
  if p_estado = 'REGISTRADA' then
    perform pg_temp.subir('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_fact) || '/comprobante.pdf');
    update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf'
     where id = pg_temp.id(p_fact);
  end if;
  return pg_temp.id(p_fact);
end $$;
create or replace function pg_temp.tomado(p_fact text) returns numeric language sql as $$
  select coalesce(sum(x.monto), 0) from public.pagos_adquisicion x where x.adquisicion_id = pg_temp.id(p_fact) and x.anulado_en is null;
$$;
create or replace function pg_temp.espera_factura(p_oc text) returns boolean language sql as $$
  select exists (select 1 from public.compras_sin_factura() c where c.orden_compra_id = pg_temp.id(p_oc));
$$;

select test.afirmar(
  has_function_privilege('authenticated', 'public.anular_adquisicion(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.anular_adquisicion(uuid,text)', 'execute'),
  'anular_adquisicion la llama una sesión, no anon');

-- Logística emite cinco OC directas para el almacén, 2 a 50 cada una; la tercera, con boleta.
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id(x), pg_temp.id('proveedor'), 'COT-654-' || x, 'Reposición del almacén (654)',
         jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 2, 'precio', 50)),
         current_setting('prueba.hoy')::date + 5, 'CONTADO', 0, 'PEN', x <> 'oc3', 'STOCK')
  from unnest(array['oc1', 'oc2', 'oc3', 'oc4', 'oc5']) x;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c
 where c.id in (select pg_temp.id(x) from unnest(array['oc1', 'oc2', 'oc3', 'oc4', 'oc5']) x) and c.aprobacion = 'POR_APROBAR';
reset role;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.total', public.total_orden_compra(pg_temp.id('oc1'))::text, true);

-- ============================================ 1. La registrada
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f1', 'oc1', 'F001-6541', current_setting('prueba.total')::numeric);
select test.afirmar(not pg_temp.espera_factura('oc1'), 'con su factura registrada, la OC ya no la espera');
select test.debe_fallar($$ select pg_temp.factura('f1b', 'oc1', 'F001-6541', 100) $$, 'la misma factura no entra dos veces', 'ya está registrado');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.registrar_pago_factura(pg_temp.id('p1'), pg_temp.id('f1'), current_setting('prueba.hoy')::date, 20, 'OP-654',
  pg_temp.subir('pagos-facturas', pg_temp.id('f1') || '/' || pg_temp.id('p1') || '.pdf'), current_setting('prueba.caja')::uuid, null);
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'La registraron dos veces') $$,
  'Tesorería no anula facturas', 'permiso');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'La registraron dos veces') $$,
  'ni Logística', 'permiso');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'La registraron dos veces') $$,
  'ni Gerencia, que consulta', 'permiso');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'Mal hecha') $$, 'sin un motivo que diga algo no pasa', '10 a 500');
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'La registramos dos veces') $$,
  'con un pago de Tesorería tampoco: primero se anula el pago', 'S/ 20.00');
select test.afirmar((select estado = 'REGISTRADA' from public.adquisiciones where id = pg_temp.id('f1')), 'y sigue registrada');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_factura(pg_temp.id('p1'), 'La factura estaba mal registrada');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('oc1'), 'El proveedor ya no la atiende') $$,
  'mientras la factura siga, Gerencia no anula la OC, y sabe a quién pedírselo', 'que la anule si no va');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(public.anular_adquisicion(pg_temp.id('f1'), '  La registramos dos veces ') = pg_temp.id('f1'), 'sin pagos, Contabilidad la anula');
select test.afirmar(
  (select estado = 'ANULADA' and anulada_por = pg_temp.id('contabilidad') and anulada_en is not null
          and motivo_anulacion = 'La registramos dos veces' and orden_compra_id is null
          and numero_documento = 'F001-6541' and total = current_setting('prueba.total')::numeric and ruta_storage is not null
     from public.adquisiciones where id = pg_temp.id('f1')),
  'queda con quién, cuándo y por qué, con su número, su total y su PDF');
select test.afirmar(
  (select count(*) = 1 and bool_and(quitada_en is not null and quitada_por = pg_temp.id('contabilidad'))
     from public.adquisiciones_ordenes_compra where adquisicion_id = pg_temp.id('f1')),
  'y anotado de qué OC era');
select test.afirmar(pg_temp.espera_factura('oc1'), 'la OC vuelve a esperar su factura');
select test.afirmar(public.anular_adquisicion(pg_temp.id('f1'), 'La registramos dos veces') = pg_temp.id('f1'), 'el mismo envío repetido no molesta');
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1'), 'Otro motivo de otra pestaña') $$,
  'otro motivo no se guarda, y se dice', 'ya está anulado');
select test.debe_fallar($$ select public.corregir_factura_compra(gen_random_uuid(), pg_temp.id('f1'), 'Le cambio el total', null, null, '{"total": 5}') $$,
  'la anulada no se corrige', 'ya está anulado');
reset role;
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('f1')
      and titulo = 'Ya no se paga: F001-6541' and cuerpo like '%La registramos dos veces%'),
  'a Tesorería le llega que ya no se paga, con el motivo');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.v_cuentas_pagar where id = pg_temp.id('f1')), 'y sale de lo que se paga');
select test.debe_fallar($$ select public.registrar_pago_factura(gen_random_uuid(), pg_temp.id('f1'), current_setting('prueba.hoy')::date, 20, 'OP-654',
  pg_temp.subir('pagos-facturas', pg_temp.id('f1') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null) $$,
  'no se le paga a la anulada', 'Contabilidad la anuló');
reset role;
-- Ni el dueño de la base la mueve: queda congelada.
select test.debe_fallar($$ update public.adquisiciones set estado = 'REGISTRADA', anulada_en = null, anulada_por = null, motivo_anulacion = null where id = pg_temp.id('f1') $$,
  'la anulada no vuelve atrás', 'queda como evidencia');
select test.debe_fallar($$ update public.adquisiciones set total = 1 where id = pg_temp.id('f1') $$, 'ni cambia de total', 'queda como evidencia');

-- El número quedó libre: se registra la buena, y otra vez no entra dos veces.
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f1b', 'oc1', 'F001-6541', current_setting('prueba.total')::numeric);
select test.afirmar((select estado = 'REGISTRADA' from public.adquisiciones where id = pg_temp.id('f1b')) and not pg_temp.espera_factura('oc1'),
  'la misma factura se registra de nuevo, ahora bien');
select test.debe_fallar($$ select pg_temp.factura('f1c', 'oc2', 'F001-6541', 100) $$, 'y sigue sin entrar dos veces', 'ya está registrado');
-- Y si la compra no va, anulada la factura Gerencia anula la OC.
select public.anular_adquisicion(pg_temp.id('f1b'), 'El proveedor la dio de baja en SUNAT');
select test.afirmar((select count(*) = 2 from public.adquisiciones where numero_documento = 'F001-6541' and estado = 'ANULADA'), 'las dos quedan a la vista, anuladas');
reset role;
select test.afirmar(public.motivo_para_no_anular_compra(pg_temp.id('oc1')) is null, 'sin factura que la sujete, Gerencia ya puede anular la OC');
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc1'), 'El proveedor dio de baja la venta');
reset role;
select test.afirmar((select aprobacion = 'ANULADA' from public.ordenes_compra_materiales where id = pg_temp.id('oc1')), 'y la anula');

-- ============================================ 2. El borrador
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f2', 'oc2', 'F001-6542', 90, 'BORRADOR');
select test.debe_fallar($$ update public.adquisiciones set estado = 'ANULADA', orden_compra_id = null, anulada_en = now(), anulada_por = public.usuario_actual(),
  motivo_anulacion = 'Anulado por fuera de la puerta' where id = pg_temp.id('f2') $$, 'ni quien lo registró lo anula por fuera de su función', 'se anula con su motivo');
select set_config('metalwork.anulando_adquisicion', pg_temp.id('f2')::text, true);
select test.debe_fallar($$ update public.adquisiciones set estado = 'ANULADA', orden_compra_id = null, anulada_en = now(), anulada_por = public.usuario_actual(),
  motivo_anulacion = 'Anulado por fuera de la puerta' where id = pg_temp.id('f2') $$, 'ni poniendo a mano la marca de la función', 'se anula con su motivo');
select set_config('metalwork.anulando_adquisicion', '', true);
select test.debe_fallar($$ insert into public.adquisiciones (tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, estado,
  anulada_en, anulada_por, motivo_anulacion) values ('OTRO', 'PROVEEDOR', 'X-1234', current_date, current_date, 'PEN', 1, 'CONTADO', 'ANULADA', now(), public.usuario_actual(), 'Nace anulado de una vez') $$,
  'ni nace anulado');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('oc2'), 'El proveedor ya no la atiende') $$, 'el borrador también sujeta la OC', 'F001-6542');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select public.anular_adquisicion(pg_temp.id('f2'), 'Este borrador era de otra compra');
select test.afirmar((select estado = 'ANULADA' and ruta_storage is null from public.adquisiciones where id = pg_temp.id('f2')), 'el borrador se anula aunque no tenga PDF');
reset role;
select test.afirmar(not exists (select 1 from public.notificaciones where origen_id = pg_temp.id('f2') and usuario_id = pg_temp.id('tesoreria')),
  'sin avisarle a Tesorería, que nunca lo tuvo por pagar');
select test.afirmar(public.motivo_para_no_anular_compra(pg_temp.id('oc2')) is null, 'y la OC queda suelta');

-- ============================================ 3. Con una nota de crédito
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f1c', 'oc2', 'F001-6543', current_setting('prueba.total')::numeric);
select public.registrar_nota_credito(pg_temp.id('nc'), pg_temp.id('f1c'), 'FC01-654', current_setting('prueba.hoy')::date, 10, 'DESCUENTO', null,
  'Descuento por la demora', pg_temp.subir('notas-credito', pg_temp.id('f1c') || '/' || pg_temp.id('nc') || '.pdf'));
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f1c'), 'La registramos con otro número') $$,
  'con su nota de crédito vigente no se anula', 'FC01-654');
select public.anular_nota_credito(pg_temp.id('nc'), 'La nota era de otra factura');
select test.afirmar(public.anular_adquisicion(pg_temp.id('f1c'), 'La registramos con otro número') = pg_temp.id('f1c'), 'anulada la nota, sí');
reset role;

-- ============================================ 4. La que tomó sola lo pagado por la boleta
select pg_temp.como('tesoreria');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('p3'), pg_temp.id('oc3'), current_setting('prueba.hoy')::date, 100, true, 'OP-654B', 'B001-654',
  pg_temp.subir('pagos-compras', pg_temp.id('oc3') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.subir('documentos-compras', 'compra/' || pg_temp.id('oc3') || '/' || pg_temp.id('d3') || '.pdf');
insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision)
values (pg_temp.id('d3'), pg_temp.id('oc3'), 'FACTURA', 'factura.pdf', 'compra/' || pg_temp.id('oc3') || '/' || pg_temp.id('d3') || '.pdf', 'application/pdf', 2048,
        pg_temp.id('comprador'), 'F001-6544', current_setting('prueba.hoy')::date);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f3', 'oc3', 'F001-6544', 100, 'REGISTRADA', false, 'd3');
select test.afirmar(pg_temp.tomado('f3') = 100, 'la factura anexada a la OC con boleta toma sola lo que ya se pagó');
select test.afirmar((select registrada from public.situacion_de_facturas_anexadas(array[pg_temp.id('d3')])), 'y su anexo sale registrado');
select test.afirmar(public.anular_adquisicion(pg_temp.id('f3'), 'Se registró con el proveedor equivocado') = pg_temp.id('f3'),
  'lo que tomó sola no es un pago suyo: se anula');
select test.afirmar(pg_temp.tomado('f3') = 0 and not (select registrada from public.situacion_de_facturas_anexadas(array[pg_temp.id('d3')])),
  'suelta lo que había tomado, y el anexo de Logística vuelve a esperar que se registre');
reset role;
select test.afirmar(
  (select anulado_en is null and monto = 100 from public.pagos_orden_compra where id = pg_temp.id('p3')) and
  (select count(*) = 1 from public.movimientos_caja where origen = 'PAGO_ORDEN_COMPRA' and origen_id = pg_temp.id('p3') and anulado_en is null),
  'el pago de la boleta sigue en su sitio, una sola vez en la caja');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('f3')
      and titulo = 'Comprobante anulado: F001-6544' and cuerpo like '%Los S/ 100.00 que ya pagaste de la OC-% siguen pagados en ella%'),
  'y a Tesorería no se le dice «ya no se paga» de algo que ya pagó');
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f3b', 'oc3', 'F001-6544', 100, 'REGISTRADA', false, 'd3');
select test.afirmar(pg_temp.tomado('f3b') = 100, 'registrada la buena con el mismo anexo, toma lo pagado: no se paga otra vez');
reset role;

-- ============================================ 5. La que tomó lo pagado a cuenta (regla 24, en «Avisa» desde la 20270112100000)
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc4'), 'El proveedor no despacha sin el adelanto');
select public.registrar_pago_compra(pg_temp.id('p4'), pg_temp.id('oc4'), current_setting('prueba.hoy')::date, 60, false, 'OP-654C', null,
  pg_temp.subir('pagos-compras', pg_temp.id('oc4') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f4', 'oc4', 'F001-6545', current_setting('prueba.total')::numeric);
select test.afirmar(pg_temp.tomado('f4') = 60, 'la factura toma lo pagado a cuenta');
select public.anular_adquisicion(pg_temp.id('f4'), 'Se registró con la fecha de otra');
select test.afirmar(pg_temp.tomado('f4') = 0 and pg_temp.espera_factura('oc4'), 'anulada, lo suelta y la OC vuelve a esperar su factura');
reset role;
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('f4')
      and titulo = 'Ya no se paga: F001-6545' and cuerpo like '%Los S/ 60.00 que ya pagaste de la OC-% siguen a cuenta del proveedor: los descuenta la primera factura suya con saldo.%'),
  'de la pagada en parte, ya no se paga lo que faltaba y se dice qué sigue pagado');
set local role authenticated;
select pg_temp.factura('f4b', 'oc4', 'F001-6545', current_setting('prueba.total')::numeric);
select test.afirmar(pg_temp.tomado('f4b') = 60, 'y la buena lo toma otra vez');
reset role;

-- ============================================ 6. Una de dos parciales
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f5', 'oc5', 'F001-6546', 40, 'REGISTRADA', true);
reset role;
insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
values (pg_temp.id('tesoreria'), 'No pagues lo que no llegó: OC-654', 'De la F001-6546 paga solo S/ 10.00', '/tesoreria/por-pagar#factura-' || pg_temp.id('f5'),
        'ordenes_compra_materiales', pg_temp.id('oc5'));
set local role authenticated;
select pg_temp.factura('f5b', 'oc5', 'F001-6547', 30, 'REGISTRADA', true);
select public.anular_adquisicion(pg_temp.id('f5'), 'Esa parte no la entregaron');
reset role;
select test.afirmar(
  (select facturado = 30 from public.compras_facturadas(array[pg_temp.id('oc5')], null))
  and (select estado = 'REGISTRADA' from public.adquisiciones where id = pg_temp.id('f5b')),
  'la otra parcial sigue, y la OC cuenta solo lo suyo');
select test.afirmar((select leida_en is not null from public.notificaciones where ruta = '/tesoreria/por-pagar#factura-' || pg_temp.id('f5')),
  'y el aviso que mandaba a pagarle una parte queda leído');

-- ============================================ 7. La que tomó lo pagado a cuenta de otra OC del mismo proveedor
select set_config('prueba.proveedor', current_setting('prueba.otro_proveedor'), true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id(x), pg_temp.id('proveedor'), 'COT-654-' || x, 'Reposición del almacén (654)',
         jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 2, 'precio', 50)),
         current_setting('prueba.hoy')::date + 5, 'CONTADO', 0, 'PEN', true, 'STOCK')
  from unnest(array['oc6', 'oc7', 'oc8', 'oc9']) x;
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id in (pg_temp.id('oc6'), pg_temp.id('oc7'), pg_temp.id('oc8'), pg_temp.id('oc9')) and c.aprobacion = 'POR_APROBAR';
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc6'), 'El proveedor no despacha sin el adelanto');
select public.registrar_pago_compra(pg_temp.id('p6'), pg_temp.id('oc6'), current_setting('prueba.hoy')::date, 50, false, 'OP-654D', null,
  pg_temp.subir('pagos-compras', pg_temp.id('oc6') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
-- Una sin OC, y después la de otra OC: la primera factura con saldo descuenta lo de la oc6.
select pg_temp.factura('f6', null, 'F001-6548', 80);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.tomado('f6') = 50, 'la factura sin OC descuenta lo pagado a cuenta de la otra compra');
select public.anular_adquisicion(pg_temp.id('f6'), 'Era de otro proveedor, se registró aquí por error');
select test.afirmar(pg_temp.tomado('f6') = 0 and (select estado = 'ANULADA' from public.adquisiciones where id = pg_temp.id('f6')), 'anulada, lo suelta');
select pg_temp.factura('f7', 'oc7', 'F001-6549', current_setting('prueba.total')::numeric);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.tomado('f7') = 50, 'y lo descuenta la siguiente, que es de otra OC');
select public.anular_adquisicion(pg_temp.id('f7'), 'La registramos con el total de otra');
select test.afirmar(pg_temp.tomado('f7') = 0, 'que también lo suelta al anularse');
reset role;
set constraints all immediate;
select test.afirmar(
  (select anulado_en is null and monto = 50 from public.pagos_orden_compra where id = pg_temp.id('p6'))
  and not exists (select 1 from public.pagos_adquisicion x where x.pago_orden_compra_id = pg_temp.id('p6') and x.anulado_en is null),
  'el pago a cuenta sigue en su OC, sin factura que lo tenga');
select test.afirmar(
  (select count(*) = 2 from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id in (pg_temp.id('f6'), pg_temp.id('f7'))
      and cuerpo like '%Los S/ 50.00 que ya pagaste de la ' || (select public.nombre_de_oc(numero, referencia) from public.ordenes_compra_materiales where id = pg_temp.id('oc6'))
                      || ' siguen a cuenta del proveedor: los descuenta la primera factura suya con saldo.%'),
  'y a Tesorería se le dice de qué OC son');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('f7')
      and ruta = '/adquisiciones?vista=facturas#' || pg_temp.id('f7')), 'y el aviso lleva a la fila tachada');

-- ============================================ 8. La parte que otra completaba
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc8'), 'El proveedor no despacha sin el pago');
select public.registrar_pago_compra(pg_temp.id('p8'), pg_temp.id('oc8'), current_setting('prueba.hoy')::date, current_setting('prueba.total')::numeric, true, 'OP-654E', null,
  pg_temp.subir('pagos-compras', pg_temp.id('oc8') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f10', 'oc8', 'F001-6552', 20, 'REGISTRADA', true);
select pg_temp.factura('f11', 'oc8', 'F001-6553', current_setting('prueba.total')::numeric - 20);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(not pg_temp.espera_factura('oc8') and pg_temp.tomado('f10') = 20, 'con la parte y la que completa, la OC ya no espera factura');
select public.anular_adquisicion(pg_temp.id('f10'), 'Esa parte se registró con otro total');
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select l.parcial from public.adquisiciones_ordenes_compra l where l.adquisicion_id = pg_temp.id('f11')) and pg_temp.espera_factura('oc8')
  and pg_temp.tomado('f11') = current_setting('prueba.total')::numeric - 20, 'anulada la parte, la que completaba queda como parcial y la OC vuelve a esperar');
select pg_temp.factura('f10b', 'oc8', 'F001-6552', 20);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(not pg_temp.espera_factura('oc8') and pg_temp.tomado('f10b') = 20, 'y la buena entra, la completa y toma lo pagado a cuenta');

-- La que tomó lo que sobraba de otra OC, cubierta entera por menos de lo pagado: lo que está mal es eso, y se dice.
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc9'), 'El proveedor no despacha sin el pago');
select public.registrar_pago_compra(pg_temp.id('p9'), pg_temp.id('oc9'), current_setting('prueba.hoy')::date, current_setting('prueba.total')::numeric, true, 'OP-654F', null,
  pg_temp.subir('pagos-compras', pg_temp.id('oc9') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
-- 50 de la OC del caso 7, que siguen a cuenta, y los 18 que la factura de esta OC no cubre.
select pg_temp.factura('f12', null, 'F001-6554', 68);
set constraints all immediate;
set constraints all deferred;
select pg_temp.factura('f13', 'oc9', 'F001-6555', current_setting('prueba.total')::numeric - 18);
set constraints all immediate;
set constraints all deferred;
select test.debe_fallar($$ select public.anular_adquisicion(pg_temp.id('f12'), 'Esa no era de este proveedor') $$,
  'lo pagado de más en otra OC no se queda sin factura callado: dice cuál hay que revisar', 'La factura F001-6554 no se anuló: sin ese comprobante, lo que Tesorería ya pagó a cuenta no calza con la F001-6555. Antes, revisa esa factura o pídele que anule el pago a cuenta. Anulado, quedaría así: Tesorería pagó a cuenta');
select test.afirmar((select estado = 'REGISTRADA' from public.adquisiciones where id = pg_temp.id('f12')) and pg_temp.tomado('f12') = 68, 'y no se tocó');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_compra(pg_temp.id('p9'), 'Se pagó de más: el proveedor devuelve');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select public.anular_adquisicion(pg_temp.id(x), 'Esa no era de este proveedor') from unnest(array['f12', 'f13']) x;
select test.afirmar((select bool_and(estado = 'ANULADA') from public.adquisiciones where id in (pg_temp.id('f12'), pg_temp.id('f13'))),
  'con la salida que dice (Tesorería anula lo que pagó de más), sí se anula');
reset role;

-- ============================================ 9. Lo soltado pasa a otra factura con saldo
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f8', 'oc7', 'F001-6550', current_setting('prueba.total')::numeric);
set constraints all immediate;
set constraints all deferred;
select pg_temp.factura('f9', 'oc6', 'F001-6551', current_setting('prueba.total')::numeric);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.tomado('f8') = 50 and pg_temp.tomado('f9') = 0, 'la que llegó primero descuenta los 50 de la otra OC');
select public.anular_adquisicion(pg_temp.id('f8'), rpad('El proveedor la dio de baja', 230, ' porque la emitió mal'));
select test.afirmar(pg_temp.tomado('f8') = 0 and pg_temp.tomado('f9') = 50, 'anulada, pasan a la otra factura con saldo');
reset role;
select test.afirmar(
  (select cuerpo like '%Los S/ 50.00 que ya pagaste de la OC-% pasan a la F001-6551. Contabilidad anuló el comprobante: El proveedor%…' and cuerpo not like '%siguen%'
     from public.notificaciones where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('f8')),
  'y a Tesorería se le dice a cuál, con el motivo largo cortado donde termina una palabra');

-- ============================================ 10. La que completaba dos OC, y la de una OC cerrada
-- La que completa dos OC: lo que falta en la chica se le reparte a la grande, y su parte sola parecía completa.
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id(x), pg_temp.id('proveedor'), 'COT-654-' || x, 'Reposición del almacén (654)',
         jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 2, 'precio', case x when 'oc11' then 2000 else 50 end)),
         current_setting('prueba.hoy')::date + 5, 'CONTADO', 0, 'PEN', true, 'STOCK')
  from unnest(array['oc10', 'oc11', 'oc12']) x;
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id in (pg_temp.id('oc10'), pg_temp.id('oc11'), pg_temp.id('oc12')) and c.aprobacion = 'POR_APROBAR';
reset role;
select set_config('prueba.grande', public.total_orden_compra(pg_temp.id('oc11'))::text, true);
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f14', 'oc10', 'F001-6556', 40, 'REGISTRADA', true);
select pg_temp.factura('f15', 'oc10', 'F001-6557', current_setting('prueba.total')::numeric + current_setting('prueba.grande')::numeric - 40, 'BORRADOR');
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values (pg_temp.id('f15'), pg_temp.id('oc11'));
select pg_temp.subir('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('f15') || '/comprobante.pdf');
update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf' where id = pg_temp.id('f15');
set constraints all immediate;
set constraints all deferred;
select test.afirmar(not pg_temp.espera_factura('oc10') and not pg_temp.espera_factura('oc11')
  and (select k.control = 'CALZA' from public.adquisiciones_control(array[pg_temp.id('f15')]) k), 'la parte y la que completa las dos OC calzan');
select public.anular_adquisicion(pg_temp.id('f14'), 'Esa parte era de otro cliente del proveedor');
select test.afirmar(
  (select bool_and(l.parcial = (l.orden_compra_id = pg_temp.id('oc10'))) and count(*) = 2 from public.adquisiciones_ordenes_compra l where l.adquisicion_id = pg_temp.id('f15'))
  and pg_temp.espera_factura('oc10') and not pg_temp.espera_factura('oc11'),
  'anulada la parte, la que completaba dos OC queda como parcial en la suya, esa vuelve a esperar y la otra no');
select pg_temp.factura('f14b', 'oc10', 'F001-6556', 40);
set constraints all immediate;
set constraints all deferred;
select test.afirmar(not pg_temp.espera_factura('oc10')
  and (select k.control = 'CALZA' from public.adquisiciones_control(array[pg_temp.id('f14b')]) k), 'y la buena, por lo que faltaba, entra y calza');

-- De la OC llegó la mitad y lo demás ya no llega: la que cobra lo que llegó no espera otra factura.
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id('oc12'), 30, null);
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_en_recojo(pg_temp.id('oc12'));
select public.marcar_compra_recogida(pg_temp.id('oc12'));
select public.marcar_compra_dejada_almacen(pg_temp.id('oc12'));
reset role;
select set_config('prueba.linea12', (select id::text from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc12')), true);
select set_config('prueba.ingreso12', (select id::text from public.ingresos_pendientes_almacen where orden_compra_id = pg_temp.id('oc12')), true);
select pg_temp.como('almacenero');
set local role authenticated;
select public.validar_ingresos_compra(pg_temp.id('oc12'), jsonb_build_array(jsonb_build_object('id', current_setting('prueba.ingreso12'), 'movimiento_id', pg_temp.id('m12'),
  'cantidad', 1, 'observacion', 'El proveedor trajo solo uno')), 'T001-654');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_lo_que_falta(current_setting('prueba.linea12')::uuid, 'El proveedor ya no tiene el otro');
select set_config('prueba.llego', public.lo_que_se_paga_de_la_compra(pg_temp.id('oc12'))::text, true);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.factura('f16', 'oc12', 'F001-6558', 20, 'REGISTRADA', true);
select pg_temp.factura('f17', 'oc12', 'F001-6559', current_setting('prueba.llego')::numeric);
set constraints all immediate;
set constraints all deferred;
select public.anular_adquisicion(pg_temp.id('f16'), 'El proveedor la dio de baja: estaba de más');
select test.afirmar(current_setting('prueba.llego')::numeric between 1 and current_setting('prueba.total')::numeric - 2
  and not (select l.parcial from public.adquisiciones_ordenes_compra l where l.adquisicion_id = pg_temp.id('f17')) and not pg_temp.espera_factura('oc12')
  and (select k.control = 'CALZA' from public.adquisiciones_control(array[pg_temp.id('f17')]) k),
  'anulada la que sobraba, la que cobra todo lo que sí llegó no queda como parcial ni la OC espera otra');
reset role;

-- ============================================ 11. No se borra
select test.debe_fallar(format($$ delete from public.adquisiciones where id = %L $$, pg_temp.id(x)), 'el comprobante no lo borra ni la dueña de la base: ' || x, 'no se borra')
  from unnest(array['f6', 'f2', 'f9']) x;

rollback;
