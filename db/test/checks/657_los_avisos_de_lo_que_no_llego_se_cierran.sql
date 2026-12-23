-- Los avisos de lo que ya no va a llegar se cierran con su trabajo, ni antes ni nunca
-- (migración 20270122100000, con la regla de la 20270115500000).
-- Cada faro vale 100 en la OC (118 con IGV) y cada OC trae 10.
--   1. «No pagues lo que no llegó»: hasta que la nota de crédito baja la factura. Pagar lo que sí
--      llegó no lo cierra: la factura todavía cobra el resto. Anulada la nota, se vuelve a pedir.
--   2. «No llegó todo», a Contabilidad: hasta que registra la factura de lo que llegó o la nota.
--   3. «No llegó todo», a Tesorería: hasta que paga lo que llegó, o le devuelven lo que pagó de más.
--   4. «Falta pagar» se cierra cuando lo pagado ya cubre lo que sí llegó, y si no llegó nada.
--   5. «Revisa sus boletas»: hasta que ya no pasan de lo que llegó, o se pagan.
--   6. Lo que solo cuenta algo espera a que lo lean, y el de Almacén abre el día de su OC.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cat uuid; v_um uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'CONTABILIDAD:CON', 'TESORERIA:TES'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.657@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 657', lower(replace(v, ':', '.')) || '.657@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 657' and area_id is not null) = 6, 'se crearon los seis usuarios del check, uno por puesto');
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1;
  select id into v_um from public.unidades_medida where codigo = 'UND';
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo)
  values ('CHK657-1', 'Faro de prueba 657', v_cat, v_um, 0), ('CHK657-2', 'Broca de prueba 657', v_cat, v_um, 0);
  perform set_config('prueba.m' || right(m.codigo, 1), m.id::text, true) from public.materiales m where m.codigo like 'CHK657-_';
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000657' || d, 'PROVEEDOR DE PRUEBA 657', 'Av. Argentina 657, Lima', '999 657 657' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000657' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['a', 'fa', 'a2', 'fa2', 'f', 'ff', 'b1', 'b2', 'b3', 'n0', 'p1', 'p2', 'us', 'fus', 'dd', 'fd1', 'fd2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create or replace function pg_temp.linea(p_oc text, p_material text) returns uuid language sql security definer as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc) and material_id = pg_temp.id(p_material); $$;
-- Una OC de 10 faros a 100; con brocas, además 5 a 100.
create or replace function pg_temp.emitir(p_oc text, p_con_factura boolean, p_brocas boolean default false) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-657-' || p_oc, 'Faros para el almacén, prueba 657',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 10, 'precio', 100))
      || case when p_brocas then jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m2'), 'cantidad', 5, 'precio', 100)) else '[]'::jsonb end,
    current_setting('prueba.hoy')::date + 3, 'CONTADO', 0, 'PEN', p_con_factura, 'STOCK'); $$;
create or replace function pg_temp.llega(p_oc text, p_faros numeric, p_brocas numeric default 0) returns void language plpgsql as $$
begin
  perform pg_temp.como('gerente');
  perform public.aprobar_compra(pg_temp.id(p_oc)) where (select aprobacion = 'POR_APROBAR' from public.ordenes_compra_materiales where id = pg_temp.id(p_oc));
  perform pg_temp.como('comprador');
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  perform pg_temp.como('conductor');
  perform public.marcar_compra_recogida(pg_temp.id(p_oc)), public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
  perform pg_temp.como('almacenero');
  perform public.validar_ingresos_compra(pg_temp.id(p_oc), (select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(),
      'cantidad', case when i.material_id = pg_temp.id('m1') then p_faros else p_brocas end, 'observacion', 'El resto no llegó'))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-657');
end $$;
create or replace function pg_temp.cerrar(p_oc text, p_material text default 'm1') returns void language plpgsql as $$
begin
  perform pg_temp.como('comprador');
  perform public.dejar_de_esperar_lo_que_falta(pg_temp.linea(p_oc, p_material), 'El proveedor ya no tiene ese material');
end $$;
create or replace function pg_temp.subir(p_bucket text, p_ruta text) returns text language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata) values (p_bucket, p_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return p_ruta;
end $$;
-- Contabilidad registra una factura de esas OC; las de `p_en_parte`, como parcial.
create or replace function pg_temp.factura(p_factura text, p_numero text, p_total numeric, p_ocs text[], p_en_parte text[] default '{}', p_moneda text default 'PEN') returns void language plpgsql as $$
declare o text; v_ruta text := 'adquisiciones/' || pg_temp.id(p_factura) || '/comprobante.pdf';
begin
  perform pg_temp.como('contabilidad');
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
  select pg_temp.id(p_factura), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, p_numero, current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, p_moneda, p_total, 'CONTADO' from public.proveedores p where p.id = pg_temp.id('proveedor');
  perform pg_temp.subir('comprobantes-financieros', v_ruta);
  foreach o in array p_ocs loop
    insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values (pg_temp.id(p_factura), pg_temp.id(o), o = any (p_en_parte));
  end loop;
  update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = v_ruta where id = pg_temp.id(p_factura);
  set constraints all immediate;
  set constraints all deferred;
end $$;
create or replace function pg_temp.nota(p_factura text, p_numero text, p_monto numeric, p_tipo text, p_devolucion uuid default null) returns void language plpgsql as $$
begin
  perform pg_temp.como('contabilidad');
  perform public.registrar_nota_credito(gen_random_uuid(), pg_temp.id(p_factura), p_numero, current_setting('prueba.hoy')::date, p_monto, p_tipo, p_devolucion,
    'Lo que dice la nota del proveedor', pg_temp.subir('notas-credito', pg_temp.id(p_factura) || '/' || gen_random_uuid() || '.pdf'));
end $$;
create or replace function pg_temp.pagar(p_oc text, p_monto numeric, p_queda_pagada boolean default false) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  perform public.registrar_pago_compra(gen_random_uuid(), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto, p_queda_pagada, 'OP-657', null,
    pg_temp.subir('pagos-compras', pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
end $$;
create or replace function pg_temp.reembolsa(p_oc text, p_monto numeric, p_queda_pagada boolean default null) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  perform public.registrar_devolucion_compra(gen_random_uuid(), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto, 'DEV-657',
    pg_temp.subir('pagos-compras', pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null, p_queda_pagada);
end $$;
-- Tesorería paga esa factura.
create or replace function pg_temp.pagar_factura(p_factura text, p_monto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  perform public.registrar_pago_factura(gen_random_uuid(), pg_temp.id(p_factura), current_setting('prueba.hoy')::date, p_monto, 'OP-657',
    pg_temp.subir('pagos-facturas', pg_temp.id(p_factura) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
end $$;
-- Logística anexa la boleta de una parte.
create or replace function pg_temp.boleta(p_oc text, p_numero text, p_monto numeric) returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (v, pg_temp.id(p_oc), 'COMPROBANTE', 'boleta.pdf', pg_temp.subir('documentos-compras', 'compra/' || pg_temp.id(p_oc) || '/' || v || '.pdf'), 'application/pdf', 2048, pg_temp.id('comprador'),
          p_numero, current_setting('prueba.hoy')::date, p_monto, true);
end $$;
-- Cuántos avisos sin leer de esa clase tiene esa persona por esa OC.
create or replace function pg_temp.quedan(p_quien text, p_oc text, p_titulo text, p_cuantos bigint, p_cuando text) returns void language plpgsql security definer as $$
declare v bigint;
begin
  select count(*) into v from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_quien) and n.origen_tabla = 'ordenes_compra_materiales' and n.origen_id = pg_temp.id(p_oc)
     and n.leida_en is null and n.titulo like p_titulo || '%';
  perform test.afirmar(v = p_cuantos, format('%s: a %s le quedan %s «%s…» sin leer (tiene %s)', p_cuando, p_quien, p_cuantos, p_titulo, v));
end $$;
-- El aviso de siempre de que falta pagar esa OC. Lo manda `confirmar_pago_de_la_boleta`.
create or replace function pg_temp.falta_pagar(p_oc text) returns void language sql security definer as $$
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  values (pg_temp.id('tesoreria'), 'Falta pagar: ' || p_oc, 'Lo pone el check 657.', '/tesoreria/por-pagar', 'ordenes_compra_materiales', pg_temp.id(p_oc)); $$;
create or replace function pg_temp.pagar_boletas(p_oc text) returns void language plpgsql as $$
declare v record;
begin
  perform pg_temp.como('tesoreria');
  for v in select x.id, x.monto_de_la_parte as monto from public.documentos_compra_material x
            where x.orden_compra_id = pg_temp.id(p_oc) and x.monto_de_la_parte is not null and x.anulado_en is null loop
    perform public.registrar_pago_parte_con_boleta(gen_random_uuid(), v.id, current_setting('prueba.hoy')::date, v.monto, 'OP-657',
      pg_temp.subir('pagos-compras', pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
  end loop;
end $$;

set local role authenticated;
select pg_temp.como('comprador');
select pg_temp.emitir(x, true) from unnest(array['a', 'a2', 'f', 'p1', 'p2', 'us', 'dd']) x;
select pg_temp.emitir(x, false) from unnest(array['b1', 'b2', 'b3', 'n0']) x;
set constraints all immediate;
set constraints all deferred;
select pg_temp.llega(x, 4) from unnest(array['a', 'f', 'p1', 'p2', 'us', 'dd']) x;
select pg_temp.llega(x, 6) from unnest(array['b1', 'b2', 'b3']) x;
select pg_temp.llega('a2', 4), pg_temp.llega('n0', 0);

-- ============================================ 1. La factura que cobra lo que no llegó
select pg_temp.factura('fa', 'F657-1', 1180, array['a']), pg_temp.cerrar('a');
select pg_temp.quedan('tesoreria', 'a', 'No pagues lo que no llegó: ', 1, 'cerrada la OC');
select pg_temp.quedan('contabilidad', 'a', 'No llegó todo: ', 1, 'cerrada la OC');
select pg_temp.pagar_factura('fa', 472);
select pg_temp.quedan('tesoreria', 'a', 'No pagues lo que no llegó: ', 1, 'pagado lo que sí llegó, la factura todavía cobra el resto');
select pg_temp.quedan('contabilidad', 'a', 'No llegó todo: ', 1, 'pagado lo que sí llegó, falta la nota de crédito');
select pg_temp.nota('fa', 'FC57-1', 708, 'NO_LLEGO');
select pg_temp.quedan('tesoreria', 'a', 'No pagues lo que no llegó: ', 0, 'con la nota de crédito');
select pg_temp.quedan('contabilidad', 'a', 'No llegó todo: ', 0, 'con la nota de crédito');
-- La misma, sin pagar nada: anulada la nota, la factura vuelve a cobrar lo que no llegó.
select pg_temp.factura('fa2', 'F657-2', 1180, array['a2']), pg_temp.cerrar('a2'), pg_temp.nota('fa2', 'FC57-2', 708, 'NO_LLEGO');
select pg_temp.quedan('tesoreria', 'a2', 'No pagues lo que no llegó: ', 0, 'con su nota, aunque falte pagarla');
select pg_temp.como('contabilidad');
select public.anular_nota_credito((select x.id from public.notas_credito_compra x where x.numero = 'FC57-2'), 'El proveedor la emitió con otro monto');
select pg_temp.quedan('tesoreria', 'a2', 'No pagues lo que no llegó: ', 1, 'anulada la nota, se vuelve a pedir');
reset role;
select test.afirmar((select n.cuerpo like 'Contabilidad anuló la nota de crédito FC57-2, que era por lo que no llegó: la factura F657-2 vuelve a cobrarlo.%Motivo: El proveedor la emitió con otro monto.'
                            and n.ruta = '/tesoreria/por-pagar#factura-' || pg_temp.id('fa2')
                       from public.notificaciones n where n.usuario_id = pg_temp.id('tesoreria') and n.origen_id = pg_temp.id('a2') and n.leida_en is null and n.titulo like 'No pagues lo que no llegó: %'),
  'y dice por qué, sin un monto que pudo cambiar');
set local role authenticated;
select pg_temp.nota('fa2', 'FC57-3', 708, 'NO_LLEGO');
select pg_temp.quedan('tesoreria', 'a2', 'No pagues lo que no llegó: ', 0, 'con la nota buena');
-- Anular la que era un descuento no avisa de lo que no llegó.
select pg_temp.nota('fa2', 'FC57-4', 50, 'DESCUENTO'), pg_temp.como('contabilidad');
select public.anular_nota_credito((select x.id from public.notas_credito_compra x where x.numero = 'FC57-4'), 'El descuento era de otra factura');
select pg_temp.quedan('tesoreria', 'a2', 'No pagues lo que no llegó: ', 0, 'anulado un descuento');
-- Dos facturas: con la nota de una sola, la otra ya calza. En otra moneda, hasta su nota.
select pg_temp.factura('fd1', 'F657-3', 472, array['dd'], array['dd']), pg_temp.factura('fd2', 'F657-4', 708, array['dd'], array['dd']), pg_temp.cerrar('dd');
select pg_temp.quedan('tesoreria', 'dd', 'No pagues lo que no llegó: ', 1, 'entre dos facturas');
select pg_temp.pagar_factura('fd1', 472);
select pg_temp.quedan('tesoreria', 'dd', 'No pagues lo que no llegó: ', 1, 'pagada una de las dos');
select pg_temp.nota('fd2', 'FC57-5', 708, 'NO_LLEGO');
select pg_temp.quedan('tesoreria', 'dd', 'No pagues lo que no llegó: ', 0, 'con la nota de la otra');
select pg_temp.quedan('contabilidad', 'dd', 'No llegó todo: ', 0, 'con la nota de la otra');
select pg_temp.factura('fus', 'F657-5', 300, array['us'], '{}', 'USD'), pg_temp.cerrar('us');
select pg_temp.quedan('tesoreria', 'us', 'No pagues lo que no llegó: ', 1, 'en otra moneda');
select pg_temp.nota('fus', 'FC57-6', 180, 'NO_LLEGO');
select pg_temp.quedan('tesoreria', 'us', 'No pagues lo que no llegó: ', 0, 'en otra moneda, con su nota');

-- ============================================ 2. La factura que todavía no llega
select pg_temp.cerrar('f');
select pg_temp.quedan('contabilidad', 'f', 'No llegó todo: ', 1, 'sin su factura');
select pg_temp.factura('ff', 'F657-6', 472, array['f']);
select pg_temp.quedan('contabilidad', 'f', 'No llegó todo: ', 0, 'registrada por lo que sí llegó');

-- ============================================ 3 y 4. La OC con boleta
-- Sin pagar: llegaron 6, se deben 600.
select pg_temp.falta_pagar('b1'), pg_temp.cerrar('b1');
select pg_temp.quedan('tesoreria', 'b1', 'No llegó todo: ', 1, 'sin pagar');
select pg_temp.quedan('tesoreria', 'b1', 'Falta pagar: ', 1, 'sin pagar');
select pg_temp.pagar('b1', 200);
select pg_temp.quedan('tesoreria', 'b1', 'No llegó todo: ', 1, 'pagados 200 de 600');
select pg_temp.quedan('tesoreria', 'b1', 'Falta pagar: ', 1, 'pagados 200 de 600');
select pg_temp.pagar('b1', 400);
select pg_temp.quedan('tesoreria', 'b1', 'No llegó todo: ', 0, 'pagado lo que sí llegó');
select pg_temp.quedan('tesoreria', 'b1', 'Falta pagar: ', 0, 'pagado lo que sí llegó');
-- Pagados 600 antes de cerrarla: faltaban 400, y ya no. El aviso nuevo se queda hasta que lo lean.
select pg_temp.pagar('b2', 600), pg_temp.falta_pagar('b2');
select pg_temp.quedan('tesoreria', 'b2', 'Falta pagar: ', 1, 'pagados 600 de 1000');
select pg_temp.cerrar('b2');
select pg_temp.quedan('tesoreria', 'b2', 'Falta pagar: ', 0, 'cerrada por los 600 que llegaron');
select pg_temp.quedan('tesoreria', 'b2', 'No llegó todo: ', 1, 'cerrada por los 600 que llegaron');
-- Pagada entera: el proveedor devuelve 400.
select pg_temp.pagar('b3', 1000), pg_temp.cerrar('b3'), pg_temp.reembolsa('b3', 150);
select pg_temp.quedan('tesoreria', 'b3', 'No llegó todo: ', 1, 'devueltos 150 de 400');
select pg_temp.reembolsa('b3', 250);
select pg_temp.quedan('tesoreria', 'b3', 'No llegó todo: ', 0, 'devueltos los 400');
-- De la que no llegó nada no falta pagar nada.
select pg_temp.falta_pagar('n0'), pg_temp.cerrar('n0');
select pg_temp.quedan('tesoreria', 'n0', 'Falta pagar: ', 0, 'no llegó nada');
select pg_temp.quedan('tesoreria', 'n0', 'No llegó nada: ', 1, 'no llegó nada');

-- ============================================ 5. Las boletas de una parte
-- De cada una llegaron 4 (472 con IGV) y sus dos boletas suman 590.
select pg_temp.como('comprador');
select pg_temp.boleta(x, 'B657-1' || x, 354), pg_temp.boleta(x, 'B657-2' || x, 236) from unnest(array['p1', 'p2']) x;
select pg_temp.cerrar('p1'), pg_temp.cerrar('p2');
reset role;
-- El aviso, de ayer: se pagan después.
update public.notificaciones set creado_en = now() - interval '1 day' where titulo like 'Revisa sus boletas: %' and origen_id in (pg_temp.id('p1'), pg_temp.id('p2'));
set local role authenticated;
select pg_temp.quedan('tesoreria', 'p1', 'Revisa sus boletas: ', 1, 'suman más de lo que llegó');
select pg_temp.como('comprador');
select public.anular_documento_compra((select x.id from public.documentos_compra_material x where x.orden_compra_id = pg_temp.id('p1') and x.monto_de_la_parte = 236), 'Esa boleta cobraba lo que no llegó');
select pg_temp.quedan('tesoreria', 'p1', 'Revisa sus boletas: ', 0, 'anulada la que sobraba');
select pg_temp.quedan('tesoreria', 'p2', 'Revisa sus boletas: ', 1, 'la otra OC no cambia');
select pg_temp.pagar_boletas('p2');
select pg_temp.quedan('tesoreria', 'p2', 'Revisa sus boletas: ', 0, 'pagadas las dos');

-- ============================================ 6. Lo que solo cuenta algo
select pg_temp.quedan('almacenero', x, 'Ya no lo esperes: ', 1, 'con todo lo demás hecho') from unnest(array['a', 'a2', 'b1', 'b3', 'f']) x;
reset role;
select test.afirmar((select bool_and(n.ruta = '/almacen/compras?fecha=' || current_setting('prueba.hoy')) and count(*) = 11
                       from public.notificaciones n join public.ordenes_compra_materiales c on c.id = n.origen_id
                      where n.usuario_id = pg_temp.id('almacenero') and n.titulo like 'Ya no lo esperes: %' and c.referencia like 'COT-657-%'),
  'y el de Almacén abre el día en que salió su OC');
-- Por dentro, nadie los llama.
select test.afirmar(not exists (select 1 from unnest(array['facturas_que_cobran_lo_que_no_llego(uuid)', 'avisos_hechos_de_lo_que_no_llego(uuid)', 'oc_ya_esta_pagada(uuid)',
                                                            'fn_nota_por_lo_que_no_llego_anulada()']) f
                                 cross join unnest(array['anon', 'authenticated']) r where has_function_privilege(r, 'public.' || f, 'execute')),
  'las cuentas de adentro no se llaman por la API');

rollback;
