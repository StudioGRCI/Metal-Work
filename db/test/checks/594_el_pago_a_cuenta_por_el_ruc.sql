-- Regla 24 del plan «áreas conectadas pero independientes» (entrega 24A,
-- migración 20261231100000): Tesorería paga a cuenta la OC de contado con
-- factura sin esperar a que Contabilidad registre la factura. El pago a cuenta
-- es un anticipo del RUC del proveedor: lo toma cualquier factura de ese RUC y
-- de esa moneda, enlace Contabilidad la OC que enlace. Aquí, los dos pagos
-- dobles que la entrega 3 dejó abiertos (la factura registrada sin OC y la de
-- una OC registrada con el total de dos), cada uno con su prueba; el freno donde
-- sale la plata; la OC a crédito que no se paga a cuenta; la corrección que
-- cambia el RUC; y la regla gobernada en «Avisa». Cada proveedor es de un solo
-- caso, para que no se crucen. Cada paso con el rol que lo da (Tesorería paga,
-- Contabilidad registra) y `set local role authenticated`. Termina en rollback.
begin;

-- En Supabase el bucket ya trae RLS y el permiso; el shim no.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid; n integer;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'COMPRADOR:LOG', 'ALMACENERO:ALM', 'GERENTE:GGE', 'CONTABILIDAD:CON',
                           'TESORERIA:TES', 'ADMIN:TIC'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.594@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 594', lower(replace(v, ':', '.')) || '.594@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  -- Otra persona de Contabilidad: el aviso no le llega a quien hizo el cambio.
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'contabilidad2.594@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'CONTABILIDAD 2', 'Check 594', 'contabilidad2.594@prueba.local', r.id, (select id from public.areas where codigo = 'CON')
    from public.roles r where r.codigo = 'CONTABILIDAD';
  perform set_config('prueba.contabilidad2', v_id::text, true);
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK594-PLA', 'Plancha LAF 3 mm 4x8 (594)', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  -- Once proveedores de prueba, cada uno con su RUC válido: pv1 … pv6 y pv8 … pv12.
  foreach n in array array[1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12] loop
    insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
    select '20600059' || lpad(n::text, 2, '0') || d, 'PROVEEDOR DE PRUEBA 594-' || n, 'Av. Argentina 594, Lima', '999 594 ' || lpad(n::text, 3, '0')
      from generate_series(0, 9) d
     where public.ruc_es_valido('20600059' || lpad(n::text, 2, '0') || d) limit 1
    returning id::text into v;
    perform set_config('prueba.pv' || n, v, true);
    perform set_config('prueba.ruc' || n, (select numero_documento from public.proveedores where id = v::uuid), true);
  end loop;
  -- Y uno sin RUC: una persona con DNI.
  insert into public.proveedores (tipo_documento, numero_documento, razon_social, direccion, telefono)
  values ('DNI', '40594594', 'PERSONA DE PRUEBA 594', 'Jr. Huallaga 594, Lima', '999 594 597')
  returning id::text into v;
  perform set_config('prueba.pv7', v, true);
  foreach v in array array['rq', 'rq2', 'oj', 'ok', 'ol', 'om', 'on', 'pj2', 'pk2', 'pl', 'pm', 'pn', 'pn2', 'pn3',
                           'fj', 'fk', 'fm', 'fr', 'fv', 'op', 'oq', 'os', 'pp', 'pq', 'ps', 'fp', 'fq', 'c8', 'c9',
                           'oa', 'ob', 'oc', 'od', 'oe', 'og', 'oh', 'oi',
                           'pa', 'pb', 'pc', 'pe', 'pg', 'ph', 'pi', 'f1', 'fa', 'f2', 'f3', 'f6', 'f7', 'c7',
                           'x1', 'x2', 'x3', 'x6'] loop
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
create or replace function pg_temp.total(p_oc text) returns numeric language sql as $$
  select public.total_orden_compra(pg_temp.id(p_oc));
$$;
-- Una OC con factura por insumo del RQ: tres planchas a S/ 120.50, de contado o a crédito.
create or replace function pg_temp.generar(p_oc text, p_item smallint, p_proveedor text, p_condicion text default 'CONTADO',
                                           p_rq text default 'rq')
returns uuid language sql as $$
  select public.emitir_compra_del_requerimiento(pg_temp.id(p_oc), pg_temp.id(p_rq),
    array[p_item], pg_temp.id(p_proveedor), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, p_condicion, case when p_condicion = 'CREDITO' then 30 else 0 end, 'PEN', true);
$$;
-- Contabilidad registra una factura del proveedor, con su OC o sin ella, como en «Registrar comprobante».
create or replace function pg_temp.registrar_factura(p_fact text, p_proveedor text, p_oc text, p_numero text, p_total numeric,
                                                     p_emision date default null)
returns uuid language plpgsql as $$
begin
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
  select pg_temp.id(p_fact), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, p_numero, coalesce(p_emision, current_setting('prueba.hoy')::date),
         coalesce(p_emision, current_setting('prueba.hoy')::date), 'PEN', p_total, 'CONTADO'
    from public.proveedores p where p.id = pg_temp.id(p_proveedor);
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_fact) || '/comprobante.pdf', pg_temp.id('contabilidad'),
          pg_temp.id('contabilidad')::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  if p_oc is not null then
    insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial)
    values (pg_temp.id(p_fact), pg_temp.id(p_oc), false);
  end if;
  update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf'
   where id = pg_temp.id(p_fact);
  return pg_temp.id(p_fact);
end $$;
-- El voucher, subido con la sesión de quien paga: pasa por la política del bucket.
create or replace function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_carpeta) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return v_ruta;
end $$;
-- Tesorería paga a cuenta: primero su motivo, después el pago con su voucher.
create or replace function pg_temp.pagar(p_pago text, p_oc text, p_monto numeric) returns uuid language plpgsql as $$
begin
  if not exists (select 1 from public.pendientes_entre_areas e
                  where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id(p_oc) and e.estado = 'ABIERTO') then
    perform public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id(p_oc),
      'El proveedor no despacha sin el adelanto');
  end if;
  return public.registrar_pago_compra(pg_temp.id(p_pago), pg_temp.id(p_oc), current_setting('prueba.hoy')::date,
    p_monto, false, 'OP-594', null, pg_temp.subir('pagos-compras', p_oc), current_setting('prueba.caja')::uuid, null);
end $$;
-- Tesorería paga la factura en «Facturas por pagar».
create or replace function pg_temp.pagar_factura(p_pago text, p_fact text, p_monto numeric) returns uuid language sql as $$
  select public.registrar_pago_factura(pg_temp.id(p_pago), pg_temp.id(p_fact), current_setting('prueba.hoy')::date, p_monto,
    'OP-594-F', pg_temp.subir('pagos-facturas', p_fact), current_setting('prueba.caja')::uuid, null);
$$;
-- Lo que la factura tomó de un pago a cuenta.
create or replace function pg_temp.tomado(p_fact text, p_pago text) returns numeric language sql as $$
  select coalesce(sum(x.monto), 0) from public.pagos_adquisicion x
   where x.adquisicion_id = pg_temp.id(p_fact) and x.pago_orden_compra_id = pg_temp.id(p_pago) and x.anulado_en is null;
$$;
-- Lo que le falta pagar a la factura.
create or replace function pg_temp.saldo(p_fact text) returns numeric language sql as $$
  select a.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x where x.adquisicion_id = a.id and x.anulado_en is null), 0)
    from public.adquisiciones a where a.id = pg_temp.id(p_fact);
$$;
create or replace function pg_temp.pendiente(p_doc text) returns text language sql as $$
  select e.estado from public.pendientes_entre_areas e
   where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id(p_doc)
   order by (e.estado = 'ABIERTO') desc, e.creado_en desc limit 1;
$$;

-- ============================================ 0. Lo que quedó al aplicar
select test.afirmar(
  (select gobernada and modo = 'AVISA' and pide_motivo and permiso_que_debe = 'adquisiciones.registrar'
          and permiso_que_espera = 'tesoreria.registrar_pagos' and documento_tipo = 'ORDEN_COMPRA'
          and funcion_que_ve = 've_la_orden_de_compra' and que_pasara like '%RUC%'
     from public.reglas_entre_areas where codigo = 'FACTURA_REGISTRADA_PARA_PAGAR'),
  'la regla 24 gobierna su candado y avisa: Tesorería sigue con un motivo y a Contabilidad le queda registrar la factura');
select test.afirmar(
  (select count(*) = 1 and bool_and(c.cambiado_por is null and c.modo_antes = 'FRENA' and c.modo_despues = 'AVISA')
     from public.reglas_entre_areas_cambios c where c.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR'),
  'con su fila en el historial, como entrega del sistema');
select test.afirmar(public.pago_a_cuenta_en_marcha(), 'y el pago a cuenta está en marcha');

-- ============================================ 1. Un RQ con ocho OC con factura, aprobadas
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq'), pg_temp.id('area_mtz'),
  'PLA_SR_O4_1_26/23', 'Armado del chasis de la plataforma 23', null,
  (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')))
     from generate_series(1, 8) n));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.metrado_autorizado();
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.generar('oa', 1::smallint, 'pv1'), pg_temp.generar('oc', 2::smallint, 'pv1', 'CREDITO'),
       pg_temp.generar('ob', 3::smallint, 'pv2'), pg_temp.generar('od', 4::smallint, 'pv2'),
       pg_temp.generar('oe', 5::smallint, 'pv3'), pg_temp.generar('og', 6::smallint, 'pv4'),
       pg_temp.generar('oh', 7::smallint, 'pv5'), pg_temp.generar('oi', 8::smallint, 'pv7');
set constraints all immediate;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oa', 'oc', 'ob', 'od', 'oe', 'og', 'oh', 'oi']) x;
reset role;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);

-- ============================================ 2. A cuenta, solo la OC de contado de un proveedor con RUC
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select array_agg(id order by id) from public.compras_con_factura_sin_registrar()
    where id in (select pg_temp.id(x) from unnest(array['oa', 'oc', 'ob', 'od']) x))
  = (select array_agg(x order by x) from unnest(array[pg_temp.id('oa'), pg_temp.id('ob'), pg_temp.id('od')]) x),
  'Tesorería ve para pagar a cuenta las OC de contado, no la de crédito');
select test.debe_fallar($$ select pg_temp.pagar('pc', 'oc', 100) $$,
  'la OC a crédito no se paga a cuenta: se paga por su factura, a su plazo', 'a crédito');
select test.debe_fallar($$ select pg_temp.pagar('pi', 'oi', 100) $$,
  'ni la del proveedor sin RUC: sin RUC, ninguna factura sabría tomar lo pagado', 'RUC');
select test.afirmar(pg_temp.pagar('pa', 'oa', 200) = pg_temp.id('pa'), 'la de contado sí, con su motivo y su voucher');
reset role;
select test.afirmar(pg_temp.pendiente('oa') = 'ABIERTO', 'y a Contabilidad le queda registrar su factura');

-- ============================================ 3. El pago doble 1: la factura registrada sin OC
-- Contabilidad registra la factura del proveedor sin enlazarla a la OC. Antes,
-- lo pagado a cuenta quedaba sin tomar y la factura se pagaba entera otra vez.
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('f1', 'pv1', null, 'F594-001', 300);
reset role;
select test.afirmar(pg_temp.tomado('f1', 'pa') = 200 and pg_temp.saldo('f1') = 100,
  'la factura sin OC toma los S/ 200 pagados a cuenta al proveedor: le quedan S/ 100');
select test.afirmar(pg_temp.pendiente('oa') = 'CERRADO',
  'y con lo pagado a cuenta ya tomado, el pendiente de Contabilidad se cierra');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar_factura('x1', 'f1', 300) $$,
  'en «Facturas por pagar» la factura ya no se paga entera', 'saldo');
select test.afirmar(pg_temp.pagar_factura('x2', 'f1', 100) = pg_temp.id('x2'),
  'se paga lo que falta: al proveedor le salen S/ 300 por su factura de S/ 300');
reset role;
-- Después llega la factura de la OC, enlazada a ella. Lo pagado a cuenta ya lo
-- tomó la primera: no se mueve (la primera ya se pagó contando con él), y esta
-- se paga entera. Al proveedor le sale lo que suman sus dos facturas.
select set_config('prueba.total_oa', pg_temp.total('oa')::text, true);
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fa', 'pv1', 'oa', 'F594-002', current_setting('prueba.total_oa')::numeric);
reset role;
select test.afirmar(pg_temp.tomado('f1', 'pa') = 200 and pg_temp.tomado('fa', 'pa') = 0
                    and pg_temp.saldo('f1') = 0 and pg_temp.saldo('fa') = pg_temp.total('oa'),
  'la factura de la OC no vuelve a tomar lo que ya tomó la otra, ni la otra vuelve a deberse');
select test.afirmar(pg_temp.pendiente('oa') = 'CERRADO', 'y el pendiente sigue cerrado');
-- La fila de la OC en Por pagar no dice que su factura tomó lo que tomó la otra.
select test.afirmar((select tomado = 0 and libre = 0 from public.lo_que_falta_a_cuenta(pg_temp.id('oa'))),
  'lo que tomó la factura sin OC no figura como tomado por la factura de la OC A, ni queda libre');

-- ============================================ 4. El pago doble 2: la factura de una OC con el total de dos
-- Tesorería paga a cuenta la OC B; la factura llega enlazada solo a la OC D,
-- con el total de las dos. Antes, lo de B quedaba sin tomar y la factura se
-- pagaba entera.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar('pb', 'ob', 150) = pg_temp.id('pb'), 'Tesorería paga a cuenta la OC B');
reset role;
select set_config('prueba.total2', (pg_temp.total('od') + pg_temp.total('ob'))::text, true);
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('f2', 'pv2', 'od', 'F594-003', current_setting('prueba.total2')::numeric);
reset role;
select test.afirmar(pg_temp.tomado('f2', 'pb') = 150 and pg_temp.saldo('f2') = pg_temp.total('od') + pg_temp.total('ob') - 150,
  'la factura enlazada a la OC D toma lo pagado a cuenta de la B, del mismo proveedor');
select test.afirmar(pg_temp.pendiente('ob') = 'CERRADO', 'y el pendiente de la B se cierra');
select test.afirmar((select tomado = 0 and libre = 0 and por_pagar = pg_temp.total('ob') - 150
                      from public.lo_que_falta_a_cuenta(pg_temp.id('ob'))),
  'la B no tiene factura propia que lo tomara, y lo que le falta sigue contando lo que ya se le pagó');
select set_config('prueba.total2', (pg_temp.total('od') + pg_temp.total('ob'))::text, true);
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar(format($q$ select pg_temp.pagar_factura('x3', 'f2', %s) $q$, current_setting('prueba.total2')),
  'la factura no se paga entera', 'saldo');
reset role;

-- ============================================ 5. El pago a cuenta que llega después de la factura sin OC
-- La factura sin OC ya estaba registrada y sin pagar; Tesorería paga a cuenta
-- una OC del mismo proveedor: el pago se descuenta de ella en el acto.
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('f6', 'pv4', null, 'F594-006', 250);
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar('pg', 'og', 100) = pg_temp.id('pg'), 'Tesorería paga a cuenta la OC G');
reset role;
select test.afirmar(pg_temp.tomado('f6', 'pg') = 100 and pg_temp.saldo('f6') = 150,
  'la factura del proveedor, ya registrada, toma el pago a cuenta: le quedan S/ 150');
select test.afirmar(pg_temp.pendiente('og') = 'CERRADO', 'y el pendiente de la G se cierra');

-- ============================================ 6. La corrección que le pone a la factura el RUC del anticipo
-- Contabilidad registró la factura con el RUC de otro proveedor y la corrige.
-- Con el RUC bueno, toma lo pagado a cuenta. La corrección concilia al final,
-- como al confirmar la transacción.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar('ph', 'oh', 120) = pg_temp.id('ph'), 'Tesorería paga a cuenta la OC H');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('f7', 'pv6', null, 'F594-007', 200);
reset role;
select test.afirmar(pg_temp.tomado('f7', 'ph') = 0, 'con el RUC de otro proveedor, la factura no toma nada');
select pg_temp.como('contabilidad');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', pg_temp.id('f7') || '/' || pg_temp.id('c7') || '.pdf', pg_temp.id('contabilidad')::text,
        '{"mimetype": "application/pdf", "size": 3072}'::jsonb);
set constraints all deferred;
select public.corregir_factura_compra(pg_temp.id('c7'), pg_temp.id('f7'), 'El RUC de la factura se anotó mal',
  pg_temp.id('f7') || '/' || pg_temp.id('c7') || '.pdf', 'factura.pdf',
  jsonb_build_object('ruc_proveedor', current_setting('prueba.ruc5'), 'proveedor', 'PROVEEDOR DE PRUEBA 594-5'));
set constraints all immediate;
reset role;
select test.afirmar(pg_temp.tomado('f7', 'ph') = 120 and pg_temp.saldo('f7') = 80,
  'corregido el RUC, la factura toma los S/ 120 pagados a cuenta a ese proveedor');
select test.afirmar(pg_temp.pendiente('oh') = 'CERRADO', 'y el pendiente de la H se cierra');

-- ============================================ 7. El freno donde sale la plata
-- Si un pago a cuenta quedara sin descontar de una factura del mismo proveedor
-- que sí podía tomarlo, la factura no se paga: la plata saldría dos veces. Se
-- arma ese estado saltándose los disparadores, como lo dejaría un error.
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('f3', 'pv3', null, 'F594-004', 400);
reset role;
set local session_replication_role = replica;
insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, registrado_por,
                                       archivo_ruta, archivo_mime, archivo_tamano)
values (pg_temp.id('pe'), pg_temp.id('oe'), current_setting('prueba.hoy')::date, 'PEN', 100, false, pg_temp.id('tesoreria'),
        pg_temp.id('oe') || '/voucher.pdf', 'application/pdf', 2048);
set local session_replication_role = origin;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar_factura('x6', 'f3', 50) $$,
  'con S/ 100 pagados a cuenta al proveedor sin descontar, su factura no se paga', 'sin descontar');
reset role;

-- ============================================ 8. Anular el pago a cuenta lo suelta de la factura sin OC
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_compra(pg_temp.id('pg'), 'El banco devolvió la transferencia');
reset role;
select test.afirmar(pg_temp.tomado('f6', 'pg') = 0 and pg_temp.saldo('f6') = 250,
  'anulado el pago a cuenta, la factura sin OC vuelve a deberse entera');

-- ============================================ 9. Anular el pago de la factura sin OC con un anticipo libre
-- Tesorería paga entera la F6; después paga a cuenta la OC G (sin factura con
-- saldo: queda libre); después anula el pago de la F6. La F6 vuelve a deber y
-- toma el anticipo; antes quedaba sin descontar y el freno no la dejaba pagar.
select set_config('prueba.x7', gen_random_uuid()::text, true), set_config('prueba.x8', gen_random_uuid()::text, true),
       set_config('prueba.pj', gen_random_uuid()::text, true);
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar_factura('x7', 'f6', 250);
select pg_temp.pagar('pj', 'og', 100);
reset role;
select test.afirmar((select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc4'), 'PEN')) = 100,
  'con la F6 pagada, el pago a cuenta de la G queda libre');
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_factura(pg_temp.id('x7'), 'Se adjuntó el voucher de otra operación');
reset role;
select test.afirmar(pg_temp.tomado('f6', 'pj') = 100 and pg_temp.saldo('f6') = 150,
  'anulado su pago, la F6 toma los S/ 100 pagados a cuenta y le quedan S/ 150');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar_factura('x8', 'f6', 150) = pg_temp.id('x8'),
  'y Tesorería paga lo que de verdad falta, sin que el freno la pare');
reset role;

-- ============================================ 10. La factura de una OC que espera a Gerencia
-- La OC D vuelve a «por aprobar» (como la deja evaluar_aprobacion_compra cuando
-- su total pasa lo aprobado); su factura F2 sigue registrada con saldo. La F2 no
-- se paga, así que suelta lo que tomaba y no toma el anticipo, y el pago a
-- cuenta de la B (aprobada) entra; antes caía con «espera la aprobación de Gerencia».
update public.ordenes_compra_materiales set aprobacion = 'POR_APROBAR', aprobado_por = null, aprobado_en = null
 where id = pg_temp.id('od');
select set_config('prueba.pk', gen_random_uuid()::text, true);
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar('pk', 'ob', 10) = pg_temp.id('pk'),
  'con la factura de una OC por aprobar en el RUC, Tesorería paga a cuenta otra OC aprobada');
reset role;
select test.afirmar(pg_temp.tomado('f2', 'pk') = 0 and pg_temp.tomado('f2', 'pb') = 0
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc2'), 'PEN')) = 160,
  'la factura de la OC por aprobar no toma lo pagado a cuenta: los S/ 160 quedan libres para otra factura del proveedor');
-- Gerencia la aprueba: la F2 vuelve a tomar el anticipo del RUC.
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('od'));
reset role;
select test.afirmar(pg_temp.tomado('f2', 'pb') = 150 and pg_temp.tomado('f2', 'pk') = 10
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc2'), 'PEN')) = 0,
  'aprobada la OC D, su factura vuelve a tomar los S/ 160 pagados a cuenta');

-- ============================================ 11. La OC ya repartida no vuelve a entrar en cada reparto
-- Con toda la historia del proveedor el cierre pasaba de 200 OC. La OC A ya no
-- tiene nada por repartir: no entra; la G, con su pago anulado sin tomas, tampoco.
select test.afirmar(not (pg_temp.id('oa') = any(public.compras_a_cuenta_del_ruc(current_setting('prueba.ruc1'), 'PEN')))
                    and not (pg_temp.id('og') = any(public.compras_a_cuenta_del_ruc(current_setting('prueba.ruc4'), 'PEN'))),
  'las OC sin nada por repartir quedan fuera del reparto del RUC');

-- ============================================ 12. Dos OC del mismo proveedor, y llega primero la factura de la segunda
-- Tesorería paga enteras a cuenta la OC J y después la K, las dos del mismo
-- proveedor. Contabilidad registra primero la factura de la K. Antes, el
-- reparto iba OC por OC: el pago de la J se comía la factura de la K, la K no
-- encontraba dónde descontar lo suyo y la factura no se podía registrar («la
-- factura que cubre la OC entera no va por menos de lo pagado»).
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq2'), pg_temp.id('area_mtz'),
  'PLA_SR_O4_1_26/23', 'Armado de la baranda de la plataforma 23', null,
  (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')))
     from generate_series(1, 8) n));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_marcar_sin_stock(pg_temp.id('rq2'), 'No hay nada de esto');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.generar('oj', 1::smallint, 'pv8', 'CONTADO', 'rq2'), pg_temp.generar('ok', 2::smallint, 'pv8', 'CONTADO', 'rq2'),
       pg_temp.generar('ol', 3::smallint, 'pv9', 'CONTADO', 'rq2'), pg_temp.generar('om', 4::smallint, 'pv9', 'CONTADO', 'rq2'),
       pg_temp.generar('on', 5::smallint, 'pv10', 'CONTADO', 'rq2'), pg_temp.generar('op', 6::smallint, 'pv11', 'CONTADO', 'rq2'),
       pg_temp.generar('oq', 7::smallint, 'pv12', 'CONTADO', 'rq2'), pg_temp.generar('os', 8::smallint, 'pv12', 'CONTADO', 'rq2');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oj', 'ok', 'ol', 'om', 'on', 'op', 'oq', 'os']) x;
reset role;
select set_config('prueba.total_' || x, pg_temp.total(x)::text, true) from unnest(array['oj', 'ok', 'ol', 'om', 'oq', 'os']) x;
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pj2', 'oj', current_setting('prueba.total_oj')::numeric),
       pg_temp.pagar('pk2', 'ok', current_setting('prueba.total_ok')::numeric);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(pg_temp.registrar_factura('fk', 'pv8', 'ok', 'F594-012', current_setting('prueba.total_ok')::numeric) = pg_temp.id('fk'),
  'Contabilidad registra la factura de la K aunque la J se pagó a cuenta antes');
reset role;
select test.afirmar(pg_temp.tomado('fk', 'pk2') = current_setting('prueba.total_ok')::numeric and pg_temp.tomado('fk', 'pj2') = 0
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc8'), 'PEN'))
                        = current_setting('prueba.total_oj')::numeric,
  'la factura de la K toma lo pagado a cuenta de la K, y lo de la J espera su factura');
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fj', 'pv8', 'oj', 'F594-013', current_setting('prueba.total_oj')::numeric);
reset role;
select test.afirmar(pg_temp.tomado('fj', 'pj2') = current_setting('prueba.total_oj')::numeric
                    and pg_temp.saldo('fj') = 0 and pg_temp.saldo('fk') = 0
                    and pg_temp.pendiente('oj') = 'CERRADO' and pg_temp.pendiente('ok') = 'CERRADO',
  'llega la de la J y toma lo suyo: las dos facturas pagadas, cada una con su pago, y los dos pendientes cerrados');

-- ============================================ 13. Gerencia aprueba la OC cuya factura ya tomaba su pago
-- La L pagada entera a cuenta y la M en parte, del mismo proveedor. La M vuelve
-- a «por aprobar» (su total pasó lo aprobado) y Contabilidad registra su
-- factura, que toma lo pagado a cuenta de la M. Al aprobarla Gerencia, antes el
-- pago de la L se comía la factura entera y la aprobación caía con «sus
-- facturas toman solo S/ 0.00».
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pl', 'ol', current_setting('prueba.total_ol')::numeric), pg_temp.pagar('pm', 'om', 100);
reset role;
update public.ordenes_compra_materiales set aprobacion = 'POR_APROBAR', aprobado_por = null, aprobado_en = null
 where id = pg_temp.id('om');
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fm', 'pv9', 'om', 'F594-014', current_setting('prueba.total_om')::numeric);
reset role;
select test.afirmar(pg_temp.tomado('fm', 'pm') = 100 and pg_temp.tomado('fm', 'pl') = 0,
  'mientras la M espera a Gerencia, su factura toma solo el pago de la M');
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('om'));
reset role;
select test.afirmar((select aprobacion = 'APROBADA' from public.ordenes_compra_materiales where id = pg_temp.id('om'))
                    and pg_temp.tomado('fm', 'pm') = 100
                    and pg_temp.tomado('fm', 'pl') = current_setting('prueba.total_om')::numeric - 100 and pg_temp.saldo('fm') = 0
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc9'), 'PEN')) = 100,
  'aprobada, la factura de la M conserva el pago de la M y toma de la L lo que le falta; a la L le quedan S/ 100 a cuenta');

-- ============================================ 14. La factura emitida antes y registrada después no se lleva lo ya tomado
-- La factura R (sin OC, de hoy) toma entero lo pagado a cuenta de la N y queda
-- pagada. Después Contabilidad registra la V (sin OC, emitida hace diez días).
-- Tesorería paga a cuenta dos veces más la N. Antes, la V pasaba delante por su
-- fecha, se llevaba lo que ya tenía la R, y la R, ya pagada, volvía a deberse.
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pn', 'on', 100);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fr', 'pv10', null, 'F594-015', 100);
select pg_temp.registrar_factura('fv', 'pv10', null, 'F594-016', 100, current_setting('prueba.hoy')::date - 10);
reset role;
select test.afirmar(pg_temp.saldo('fr') = 0 and pg_temp.saldo('fv') = 100,
  'la R toma los S/ 100 pagados a cuenta y queda pagada; la V llega debiéndose entera');
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pn2', 'on', 20);
select pg_temp.pagar('pn3', 'on', 5);
reset role;
select test.afirmar(pg_temp.tomado('fr', 'pn') = 100 and pg_temp.saldo('fr') = 0
                    and pg_temp.tomado('fv', 'pn2') = 20 and pg_temp.tomado('fv', 'pn3') = 5 and pg_temp.saldo('fv') = 75,
  'lo que tomó la R se queda en la R, que sigue pagada; lo nuevo va a la V, que debe S/ 75');
select test.afirmar((select count(*) = 0 from public.pagos_adquisicion x
                      where x.adquisicion_id = pg_temp.id('fr') and x.anulado_en is not null),
  'y a la R no se le anuló ninguna toma');

-- ============================================ 15. El pendiente vuelve a abrirse si lo tomado se suelta
-- La factura sin OC toma lo pagado a cuenta de la P y el pendiente se cierra.
-- Contabilidad le corrige el RUC: era de otro proveedor. Lo de la P queda sin
-- descontar; antes el pendiente seguía cerrado y Contabilidad no veía que le
-- falta la factura de la P.
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pp', 'op', 100);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fp', 'pv11', null, 'F594-017', 150);
reset role;
select test.afirmar(pg_temp.tomado('fp', 'pp') = 100 and pg_temp.pendiente('op') = 'CERRADO',
  'la factura sin OC toma lo pagado a cuenta de la P y el pendiente se cierra');
select pg_temp.como('contabilidad');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', pg_temp.id('fp') || '/' || pg_temp.id('c8') || '.pdf', pg_temp.id('contabilidad')::text,
        '{"mimetype": "application/pdf", "size": 3072}'::jsonb);
set constraints all deferred;
select public.corregir_factura_compra(pg_temp.id('c8'), pg_temp.id('fp'), 'El RUC de la factura se anotó mal',
  pg_temp.id('fp') || '/' || pg_temp.id('c8') || '.pdf', 'factura.pdf',
  jsonb_build_object('ruc_proveedor', current_setting('prueba.ruc5'), 'proveedor', 'PROVEEDOR DE PRUEBA 594-5'));
set constraints all immediate;
reset role;
select test.afirmar(pg_temp.tomado('fp', 'pp') = 0
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc11'), 'PEN')) = 100
                    and pg_temp.pendiente('op') = 'ABIERTO',
  'con el RUC de otro proveedor, la factura suelta lo de la P y el pendiente de Contabilidad vuelve a abrirse');
select test.afirmar(
  (select count(*) from public.pendientes_entre_areas e
    where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'CERRADO') = 1
  and (select count(*) from public.pendientes_entre_areas e
        where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'ABIERTO') = 1
  and exists (select 1 from public.pendientes_entre_areas e
                join public.notificaciones n on n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = e.id
                                            and n.usuario_id = current_setting('prueba.contabilidad2')::uuid
               where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'ABIERTO'
                 and n.leida_en is null and n.titulo like '%vuelve a esperar tu paso')
  and exists (select 1 from public.pendientes_entre_areas e
                join public.notificaciones n on n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = e.id
                                            and n.usuario_id = current_setting('prueba.contabilidad')::uuid
               where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'ABIERTO'
                 and n.leida_en is null)
  and (select e.abierto_en from public.pendientes_entre_areas e
        where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'ABIERTO')
      = (select e.abierto_en from public.pendientes_entre_areas e
          where e.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and e.documento_id = pg_temp.id('op') and e.estado = 'CERRADO'),
  'el cierre de antes se queda como estaba; el pendiente nuevo conserva cuándo siguió Tesorería y llega a Contabilidad, también a quien corrigió, con un aviso que dice por qué volvió');

-- ============================================ 16. La factura corregida de una OC a otra del mismo proveedor
-- La Q y la S, del mismo proveedor, pagadas enteras a cuenta. Contabilidad
-- enlazó la factura a la Q y era de la S. Antes, la corrección caía con «sus
-- facturas toman solo S/ 0.00» aunque la factura y el pago eran iguales.
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pq', 'oq', current_setting('prueba.total_oq')::numeric),
       pg_temp.pagar('ps', 'os', current_setting('prueba.total_os')::numeric);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.registrar_factura('fq', 'pv12', 'oq', 'F594-018', current_setting('prueba.total_oq')::numeric);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', pg_temp.id('fq') || '/' || pg_temp.id('c9') || '.pdf', pg_temp.id('contabilidad')::text,
        '{"mimetype": "application/pdf", "size": 3072}'::jsonb);
set constraints all deferred;
select test.afirmar(public.corregir_factura_compra(pg_temp.id('c9'), pg_temp.id('fq'), 'La factura es de la otra OC del proveedor',
  pg_temp.id('fq') || '/' || pg_temp.id('c9') || '.pdf', 'factura.pdf',
  jsonb_build_object('ordenes', jsonb_build_array(pg_temp.id('os')))) is not null,
  'Contabilidad corrige la OC de la factura');
set constraints all immediate;
reset role;
select test.afirmar(pg_temp.saldo('fq') = 0
                    and pg_temp.tomado('fq', 'ps') = current_setting('prueba.total_os')::numeric
                    and pg_temp.tomado('fq', 'pq') = 0
                    and (select monto from public.anticipo_sin_descontar_del_ruc(current_setting('prueba.ruc12'), 'PEN'))
                        = current_setting('prueba.total_oq')::numeric
                    and pg_temp.pendiente('os') = 'CERRADO'
                    and pg_temp.pendiente('oq') = 'ABIERTO',
  'la factura toma ahora lo pagado por la S; lo de la Q queda a cuenta y su pendiente vuelve a abrirse, porque le falta su factura');

rollback;
