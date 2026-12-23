-- El Control de compras cierra el Excel (migración 20270118100000).
--
--   1. Varias facturas en una orden: se guardan todas, cada una con la forma del
--      proveedor y sin repetir; factura_numero es la primera. Sumar otra mueve
--      la fecha y quién recibió; quitar una, no.
--   2. El que no se lee se nombra; más de diez no entran.
--   3. La compra de caja chica sin comprobante: queda quién y cuándo, no va con
--      un número, no se mueve al corregir la nota, y se desmarca.
--   4. Local o enviado, y nada más.
--   5. La pantalla abierta antes del cambio (la firma vieja) no pisa las demás
--      facturas, ni la caja chica, ni cómo llegó.
--   6. No se pisa lo que anotó otra pantalla, y el motivo dice todo lo de ahora.
--   7. Contabilidad y Tesorería lo leen y no lo anotan; Ventas, ninguna de las dos.
--   8. Qué facturas de las anotadas no están todavía en el sistema.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000740', 'PRUEBAS 740 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA740', 'Taller prueba del control sin Excel') on conflict (codigo) do nothing;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'CONTABILIDAD:CON', 'TESORERIA:TES', 'VENDEDOR:GCO', 'COMPRADOR:LOG'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.740@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id, sede_id)
    select v_id, initcap(split_part(v, ':', 1)) || ' Prueba', 'Check 740', lower(replace(v, ':', '.')) || '.740@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2)),
           (select id from public.sedes where codigo = 'QA740')
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  -- Otra persona de Almacén: para ver que quién recibió no se mueve solo.
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'almacen.dos.740@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id, sede_id)
  select v_id, 'Segundo Prueba', 'Check 740', 'almacen.dos.740@prueba.local', r.id,
         (select id from public.areas where codigo = 'ALM'), (select id from public.sedes where codigo = 'QA740')
    from public.roles r where r.codigo = 'ALMACENERO';
  perform set_config('prueba.segundo', v_id::text, true);
  foreach v in array array['oc1', 'oc2', 'os1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.proveedores (numero_documento, razon_social)
  select '2060000740' || d, 'PROVEEDOR DE PRUEBA 740' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000740' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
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
-- Lo que ve la pantalla de una orden, y la versión que devuelve al anotar.
create or replace function pg_temp.ve(p_clave text) returns public.recepcion_documentos_compra language sql as $$
  select r from public.recepcion_documentos_compra r where pg_temp.id(p_clave) in (r.orden_compra_id, r.orden_servicio_id);
$$;
create or replace function pg_temp.version(p_clave text) returns timestamptz language sql as $$
  select c.recepcion_actualizada_en from public.control_de_compras_almacen(null, null) c where c.id = pg_temp.id(p_clave);
$$;
grant execute on function pg_temp.como(text), pg_temp.id(text), pg_temp.ve(text), pg_temp.version(text) to authenticated;

set local session_replication_role = replica;
insert into public.ordenes_compra_materiales (id, numero, proveedor, proveedor_id, referencia, creado_por, origen, motivo, condicion_pago, dias_credito, con_factura, moneda, aprobacion)
select pg_temp.id(k), 'OC-' || n || '-MW', 'PROVEEDOR DE PRUEBA 740', pg_temp.id('proveedor'), 'Cotización 740-' || n, pg_temp.id('comprador'), 'DIRECTA', 'Prueba del check 740',
       'CONTADO', 0, true, 'PEN', 'NO_REQUERIDA'
  from (values ('oc1', 9740), ('oc2', 9731)) x(k, n);
insert into public.ordenes_servicio (id, numero, proveedor, proveedor_id, descripcion, monto, moneda, codigo_interno, aprobacion, aprobado_por, aprobado_en, estado, creado_por)
values (pg_temp.id('os1'), 'OS-9740-MW', 'PROVEEDOR DE PRUEBA 740', pg_temp.id('proveedor'), 'TRASLADO DE PLANCHAS', 100, 'PEN', 'PLANTA', 'APROBADA',
        pg_temp.id('comprador'), now(), 'EMITIDA', pg_temp.id('comprador'));
set local session_replication_role = origin;

-- La fecha de una recepción se atrasa a mano: dentro de una transacción now() no
-- avanza, y sin esto no se vería si la fecha se movió o no.
create or replace function pg_temp.atrasar(p_clave text) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.recepcion_documentos_compra r
     set factura_recibida_en = r.factura_recibida_en - interval '2 days',
         sin_comprobante_en = r.sin_comprobante_en - interval '2 days',
         actualizado_en = r.actualizado_en - interval '2 days'
   where pg_temp.id(p_clave) in (r.orden_compra_id, r.orden_servicio_id);
  perform set_config('session_replication_role', 'origin', true);
end $$;

-- ============================================ 1. Varias facturas
select pg_temp.como('almacenero');
set local role authenticated;
do $$
declare v_id uuid; r record;
begin
  v_id := public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, array[' f001-000740 ', 'F002-731', 'F001-740', '  ', '0001-0099'], false,
                                             't001-0456', 'local', '  Llegó   en dos viajes ', null);
  perform test.afirmar(v_id is not null, '1. Anotar devuelve la fila');
  select * into r from public.control_de_compras_almacen(null, null) where id = pg_temp.id('oc1');
  perform test.afirmar(r.facturas = array['F001-740', 'F002-731', '0001-99'],
                       '1. Las tres facturas, con la forma del proveedor, sin la repetida ni la vacía: ' || array_to_string(r.facturas, ' / '));
  perform test.afirmar(r.factura_numero = 'F001-740', '1. factura_numero es la primera');
  perform test.afirmar(r.guia_numero = 'T001-0456' and r.observacion = 'Llegó en dos viajes', '1. La guía y la nota, como siempre');
  perform test.afirmar(r.llegada = 'LOCAL', '4. Queda que fue local');
  perform test.afirmar(r.sin_comprobante_en is null and r.recibio = 'Almacenero Check', '1. Con quién la recibió');
  perform test.afirmar(public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, array['F001-740', 'F002-731', '0001-99'], false,
                                                          'T001-0456', 'LOCAL', 'Llegó en dos viajes', null) = v_id,
                       '1. Repetir el mismo envío no falla ni crea otra fila');
end $$;
reset role;
select pg_temp.atrasar('oc1');
select set_config('prueba.llego', (pg_temp.ve('oc1')).factura_recibida_en::text, true);

-- Otra persona quita una de la lista: ni la fecha ni quién recibió se mueven.
select pg_temp.como('segundo');
set local role authenticated;
select public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, array['F002-731', 'F001-740'], false, 'T001-0456', 'LOCAL', null, pg_temp.version('oc1'));
select test.afirmar((pg_temp.ve('oc1')).facturas = array['F002-731', 'F001-740'] and (pg_temp.ve('oc1')).factura_numero = 'F002-731',
                    '1. Quitar una y cambiar el orden: queda la lista nueva, con su primera');
select test.afirmar((pg_temp.ve('oc1')).factura_recibida_en::text = current_setting('prueba.llego')
                    and (pg_temp.ve('oc1')).factura_recibida_por = pg_temp.id('almacenero'),
                    '1. Quitar una no mueve cuándo llegaron las demás ni quién las recibió');
-- Llega otra: ahora sí.
select public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, array['F002-731', 'F001-740', 'F003-5'], false, 'T001-0456', 'LOCAL', null, pg_temp.version('oc1'));
select test.afirmar((pg_temp.ve('oc1')).factura_recibida_en > current_setting('prueba.llego')::timestamptz
                    and (pg_temp.ve('oc1')).factura_recibida_por = pg_temp.id('segundo'),
                    '1. Al llegar otra, la fecha y quién son los de la última');

-- ============================================ 2. Lo que se rechaza
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, array[%L, %L], false, null, null, null, null)', pg_temp.id('oc2'), 'F001-1', 'factura 12'),
  '2. El comprobante que no se lee se nombra', 'Revisa «FACTURA12»: escribe el comprobante como lo trae el proveedor');
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, (select array_agg(''F001-'' || n) from generate_series(1, 11) n), false, null, null, null, null)', pg_temp.id('oc2')),
  '2. Once comprobantes no entran', 'hasta 10 comprobantes y escribiste 11');
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, array[%L], true, null, null, null, null)', pg_temp.id('oc2'), 'F001-1'),
  '3. Caja chica sin comprobante y con un número a la vez, no', 'va sin comprobante');
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, null, false, null, %L, null, null)', pg_temp.id('oc2'), 'POR LA AGENCIA'),
  '4. Otra forma de llegar que no sea local o enviado, no', 'local o enviado');
select test.afirmar(pg_temp.version('oc2') is null, '2. Nada de lo rechazado quedó anotado');

-- ============================================ 3. Caja chica sin comprobante
select pg_temp.como('almacenero');
do $$
declare r record;
begin
  perform public.anotar_documentos_recibidos(null, pg_temp.id('os1'), null, true, null, null, null, null);
  select * into r from public.control_de_compras_almacen(null, null) where id = pg_temp.id('os1');
  perform test.afirmar(r.sin_comprobante_en is not null and r.facturas = '{}' and r.factura_numero is null,
                       '3. La OS de caja chica queda sin comprobante, sin número');
  perform test.afirmar(r.recibio = 'Almacenero Check', '3. Dice quién la marcó');
end $$;
reset role;
select pg_temp.atrasar('os1');
select set_config('prueba.marco', (pg_temp.ve('os1')).sin_comprobante_en::text, true);
select pg_temp.como('segundo');
set local role authenticated;
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), '{}', true, null, 'enviado', 'Pagado en efectivo', pg_temp.version('os1'));
select test.afirmar((pg_temp.ve('os1')).sin_comprobante_en::text = current_setting('prueba.marco')
                    and (pg_temp.ve('os1')).sin_comprobante_por = pg_temp.id('almacenero')
                    and (pg_temp.ve('os1')).llegada = 'ENVIADO',
                    '3. Corregir la nota no mueve quién ni cuándo la marcó');

-- ============================================ 5. La pantalla de antes del cambio
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), '', null, 'Pagado en efectivo, con recibo simple', pg_temp.version('os1'));
select test.afirmar((pg_temp.ve('os1')).sin_comprobante_en::text = current_setting('prueba.marco') and (pg_temp.ve('os1')).llegada = 'ENVIADO',
                    '5. La pantalla vieja, sin factura, no quita la caja chica ni cómo llegó');
select public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, 'F002-731', 'T001-0457', null, pg_temp.version('oc1'));
select test.afirmar((pg_temp.ve('oc1')).facturas = array['F002-731', 'F001-740', 'F003-5'] and (pg_temp.ve('oc1')).guia_numero = 'T001-0457'
                    and (pg_temp.ve('oc1')).llegada = 'LOCAL',
                    '5. La pantalla vieja corrige la guía y las otras facturas se quedan');
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, %L, %L, null, %L::timestamptz)', pg_temp.id('oc1'), v.factura, 'T001-0457', pg_temp.version('oc1')),
  '5. ' || v.que, 'tiene 3 facturas anotadas y tu pantalla')
  from (values ('F002-732', 'La pantalla vieja que cambia la que muestra no se lleva las otras dos'),
               ('', 'Ni la que la borra')) as v(factura, que);
select public.anotar_documentos_recibidos(pg_temp.id('oc1'), null, 'f002-00731', 'T001-0457', null, pg_temp.version('oc1'));
select test.afirmar(cardinality((pg_temp.ve('oc1')).facturas) = 3, '5. La misma escrita con ceros es la misma');
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), 'e001-0045', null, null, pg_temp.version('os1'));
select test.afirmar((pg_temp.ve('os1')).facturas = array['E001-45'] and (pg_temp.ve('os1')).sin_comprobante_en is null,
                    '3. Si después llega el comprobante, la marca de caja chica se va');
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), null, true, null, null, null, pg_temp.version('os1'));
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), null, false, null, null, null, pg_temp.version('os1'));
select test.afirmar((pg_temp.ve('os1')).sin_comprobante_en is null and (pg_temp.ve('os1')).sin_comprobante_por is null,
                    '3. Desmarcarla la devuelve a pendiente');

-- ============================================ 6. Lo de otra pantalla no se pisa
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, array[%L], false, null, null, null, %L::timestamptz)',
         pg_temp.id('oc1'), 'F009-1', pg_temp.version('oc1') - interval '1 minute'),
  '6. Con lo que mostró una pantalla vieja no se pisa, y dice todas las facturas', 'ahora dice factura F002-731 / F001-740 / F003-5 y guía T001-0457');
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), null, true, null, null, null, pg_temp.version('os1'));
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(null, %L::uuid, array[%L], false, null, null, null, null)', pg_temp.id('os1'), 'F009-1'),
  '6. Y si era de caja chica, lo dice', 'ahora dice caja chica, sin comprobante, y guía sin anotar');
select test.debe_fallar(
  format('update public.recepcion_documentos_compra set facturas = %L where orden_compra_id = %L', '{F009-1}', pg_temp.id('oc1')),
  '6. Almacén no escribe la tabla directo', 'permission denied');
reset role;
select test.debe_fallar(
  format('update public.recepcion_documentos_compra set facturas = %L where orden_compra_id = %L', '{F009-1}', pg_temp.id('oc1')),
  '1. La lista y factura_numero no pueden decir cosas distintas', 'recepcion_documentos_compra_facturas');

-- ============================================ 7. Los demás puestos
do $$
declare v_puesto text;
begin
  foreach v_puesto in array array['contabilidad', 'tesoreria'] loop
    perform pg_temp.como(v_puesto);
    set local role authenticated;
    perform test.afirmar((select cardinality(facturas) from public.control_de_compras_almacen(null, null) where id = pg_temp.id('oc1')) = 3,
                         '7. ' || v_puesto || ' lee las tres facturas');
    perform test.debe_fallar(
      format('select public.anotar_documentos_recibidos(%L::uuid, null, array[%L], false, null, null, null, null)', pg_temp.id('oc2'), 'F001-1'),
      '7. ' || v_puesto || ' no anota', 'almacen.recibir');
    reset role;
  end loop;
end $$;
select pg_temp.como('vendedor');
set local role authenticated;
select test.debe_fallar(
  format('select public.anotar_documentos_recibidos(%L::uuid, null, array[%L], false, null, null, null, null)', pg_temp.id('oc2'), 'F001-1'),
  '7. Ventas no anota', 'almacen.recibir');
select test.afirmar((select count(*) from public.recepcion_documentos_compra) = 0, '7. Ventas no lee la tabla');
reset role;

-- ============================================ 8. Cuáles faltan en el sistema
-- Una OS con dos facturas y una adjuntada, escrita con espacios y ceros; una OC
-- con tres y una registrada, y la otra sin nada registrado.
select pg_temp.como('almacenero');
set local role authenticated;
select public.anotar_documentos_recibidos(null, pg_temp.id('os1'), array['F001-740', 'E001-45'], false, null, null, null, pg_temp.version('os1'));
select test.afirmar((select facturas_sin_registrar from public.control_de_compras_almacen(null, null) where id = pg_temp.id('os1')) = array['F001-740', 'E001-45'],
                    '8. Sin nada en el sistema faltan todas');
reset role;
set local session_replication_role = replica;
insert into public.documentos_orden_servicio (orden_servicio_id, tipo, numero, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (pg_temp.id('os1'), 'FACTURA', 'e001 - 00045', 'factura.pdf', 'servicios/740/factura.pdf', 'application/pdf', 1000, pg_temp.id('comprador'));
insert into public.adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                  condicion_pago, orden_compra_id, estado, ruta_storage, registrado_por)
values (gen_random_uuid(), 'FACTURA_COMPRA', 'PROVEEDOR DE PRUEBA 740', 'F003-00000005', current_date, current_date, 'PEN', 100,
        'CONTADO', pg_temp.id('oc1'), 'REGISTRADA', 'prueba/740.pdf', pg_temp.id('comprador'));
set local session_replication_role = origin;
select pg_temp.como('contabilidad');
set local role authenticated;
do $$
declare r record;
begin
  select * into r from public.control_de_compras_almacen(null, null) where id = pg_temp.id('os1');
  perform test.afirmar(r.comprobante_registrado = 'e001 - 00045' and r.facturas_sin_registrar = array['F001-740'],
                       '8. Con una adjuntada a la OS falta la otra, aunque se escribieran distinto');
  select * into r from public.control_de_compras_almacen(null, null) where id = pg_temp.id('oc1');
  perform test.afirmar(r.comprobante_registrado = 'F003-00000005' and r.facturas_sin_registrar = array['F002-731', 'F001-740'],
                       '8. De las tres de la OC, las dos que Contabilidad no registró, en su orden');
  select * into r from public.control_de_compras_almacen(null, null) where id = pg_temp.id('oc2');
  perform test.afirmar(r.facturas_sin_registrar = '{}', '8. Sin facturas anotadas no falta ninguna');
end $$;
reset role;

rollback;
