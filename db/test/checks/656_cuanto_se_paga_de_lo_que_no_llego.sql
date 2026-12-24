-- Cuánto se paga y cuánto se reclama cuando algo de la compra ya no llega
-- (migración 20270122100500; lo halló la auditoría del punto 05, 23/12/2026).
-- Cada faro vale 100 en la OC (118 con IGV) y cada OC trae 10. Las cifras
-- esperadas están hechas a mano.
--   1. La factura que cobra el total de sus OC: a Tesorería se le dice cuánto pagar de
--      toda la factura, con todas sus OC. La que cobra lo que llegó calza.
--   2. Dos facturas de la misma OC: no se sabe cuál cobra lo que no llegó, y no se
--      dice un monto. Con su nota de crédito, las dos calzan.
--   3. Qué nota de crédito es por lo que no llegó lo dice Contabilidad. Con otra nota, o con
--      algo devuelto, no se adivina por los montos: se pide revisar la factura.
--   4. Donde el sistema no puede saberlo —entera de una OC y en parte de otra, otro
--      precio, otra moneda— pide revisar la factura, y nunca propone un monto.
--   5. La OC con boleta: lo que el proveedor devolvió de lo que se le regresó no
--      tapa lo que tiene que devolver por lo que no llegó, y el aviso, la fila y el pago
--      cuentan lo mismo: lo que llegó sin lo que se le regresó. Y si se anula un pago con el
--      que contaba el «Sí, queda pagada» (20270122100000), vuelve a deber solo hasta eso.
--   6. Pagada por la boleta y con factura: lo que sobra se reclama, con IGV o sin él,
--      y con la factura de solo una parte.
--   7. El borrador de Contabilidad, la boleta de una parte y la pagada fuera.
--   8. Qué se sigue esperando: la que tiene facturado más de lo que llegó, sí. Y cuánto
--      falta facturar, sin contar lo que una nota de crédito ya bajó.
--   9. Quién lee qué no llegó: los mismos que leen la OC, ni uno más ni uno menos.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cat uuid; v_um uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'CONTABILIDAD:CON',
                           'TESORERIA:TES', 'ADMINISTRACION:ADM', 'COSTOS:CON', 'REQUERIMIENTOS:REQ', 'RECURSOS_HUMANOS:RRH'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.656@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 656', lower(replace(v, ':', '.')) || '.656@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 656' and area_id is not null) = 10, 'se crearon los diez usuarios del check, uno por puesto');
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1;
  select id into v_um from public.unidades_medida where codigo = 'UND';
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo)
  values ('CHK656-1', 'Faro de prueba 656', v_cat, v_um, 0), ('CHK656-2', 'Broca de prueba 656', v_cat, v_um, 0);
  perform set_config('prueba.m' || right(m.codigo, 1), m.id::text, true) from public.materiales m where m.codigo like 'CHK656-_';
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000656' || d, 'PROVEEDOR DE PRUEBA 656', 'Av. Argentina 656, Lima', '999 656 656' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000656' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  -- El de la compra pagada a cuenta (sección 8): lo que se le adelanta no toca las facturas del otro.
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000756' || d, 'OTRO PROVEEDOR DE PRUEBA 656', 'Av. Argentina 657, Lima', '999 656 657' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000756' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.otro_proveedor', v, true);
  -- Y el de las que otra factura suya ya descontó en parte.
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000856' || d, 'TERCER PROVEEDOR DE PRUEBA 656', 'Av. Argentina 658, Lima', '999 656 658' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000856' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.tercer_proveedor', v, true);
  perform set_config('prueba.el_de_siempre', current_setting('prueba.proveedor'), true);
  foreach v in array array['a1', 'a2', 'fa', 'b1', 'fb', 'c1', 'c2', 'fc', 'w', 'w1', 'w2', 'v', 'v1', 'v2', 'n', 'fn', 'k', 'fk', 'j1', 'j2', 'fj',
                           'd', 'x', 'i', 'fi', 'i2', 'fi2', 'u', 'bo', 'fbo', 'p', 's', 'del_area',
                           'q1', 'q2', 'fq', 'o', 'fo', 'us', 'fus', 'z', 'fz1', 'fz2', 't', 'ft', 'i3', 'fi3', 'i4', 'fi4', 'g', 'fg', 'g2', 'fg2',
                           'pp', 'h', 'fh', 'ac', 'fac', 'ac2', 'ac3', 'fac2', 'ad1', 'ad2', 'bo2', 'fad1', 'fad2', 'fad3', 'fad4', 'fad5', 'fad6', 'ad3', 'ad4', 'ad5', 'fad7', 'fad8', 'fad9',
                           'n1', 'fn1', 'n2', 'fn2', 'n3', 'fn3', 'n4', 'n5', 'fn4', 'r1', 'r2', 'r3', 'r4', 'i5', 'fi5', 'i6', 'fi6', 'corr', 'y', 'fy', 'e1', 'fe1', 'e2', 'e3', 'fe2', 'e4', 'fe4'] loop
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
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-656-' || p_oc, 'Faros para el almacén, prueba 656',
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
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-656');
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
  perform public.registrar_pago_compra(gen_random_uuid(), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto, p_queda_pagada, 'OP-656', null,
    pg_temp.subir('pagos-compras', pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
end $$;
create or replace function pg_temp.reembolsa(p_oc text, p_monto numeric, p_queda_pagada boolean default null) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  perform public.registrar_devolucion_compra(gen_random_uuid(), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto, 'DEV-656',
    pg_temp.subir('pagos-compras', pg_temp.id(p_oc) || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null, p_queda_pagada);
end $$;
-- Almacén regresa faros de esa OC al proveedor, que no los repone.
create or replace function pg_temp.regresa(p_oc text, p_cantidad numeric) returns uuid language plpgsql as $$
declare v_ingreso uuid; v_id uuid := gen_random_uuid();
begin
  perform pg_temp.como('almacenero');
  select m.id into v_ingreso from public.movimientos_materiales m where m.orden_compra_detalle_id = pg_temp.linea(p_oc, 'm1') and m.tipo = 'INGRESO' limit 1;
  perform public.devolver_al_proveedor(v_id, v_ingreso, p_cantidad, 'GR-656', 'Llegaron rotos los faros', false);
  return v_id;
end $$;
-- Tesorería paga esa factura.
create or replace function pg_temp.pagar_factura(p_factura text, p_monto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  perform public.registrar_pago_factura(gen_random_uuid(), pg_temp.id(p_factura), current_setting('prueba.hoy')::date, p_monto, 'OP-656',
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
-- Los avisos sin leer de una persona por esa OC, por título y texto.
create or replace function pg_temp.le_dicen(p_quien text, p_oc text, p_cuerpo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n where n.usuario_id = pg_temp.id(p_quien) and n.origen_id = pg_temp.id(p_oc) and n.leida_en is null and n.cuerpo like p_cuerpo; $$;
-- El control de una factura: cómo queda, lo que se paga de sus OC y lo que sobra o falta.
create or replace function pg_temp.calza(p_factura text) returns text language plpgsql as $$
begin
  perform pg_temp.como('contabilidad');
  return (select c.control || ' ' || c.total_oc::integer || ' ' || c.diferencia::integer from public.adquisiciones_control(array[pg_temp.id(p_factura)]) c);
end $$;
-- Lo que dice la pantalla de esa OC a quien ve los documentos de pago: lo devuelto, lo facturado y si pasa de lo que llegó.
create or replace function pg_temp.de_la_oc(p_quien text, p_oc text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  return (select coalesce(f.devuelto::integer::text, '-') || ' ' || coalesce(f.facturado::integer::text, '-') || ' ' || coalesce(f.facturado_pasa::text, '-')
            from public.lo_que_no_llego_de_las_compras(array[pg_temp.id(p_oc)]) f limit 1);
end $$;
-- Lo que falta facturar de esa OC, como lo resta la pantalla: lo que se paga, menos lo facturado sin sus notas.
create or replace function pg_temp.falta_facturar(p_oc text) returns integer language plpgsql as $$
begin
  perform pg_temp.como('contabilidad');
  return (select (x.total - coalesce(f.facturado - f.notas, 0))::integer from public.compras_sin_factura() x
            left join public.facturado_de_compras(array[pg_temp.id(p_oc)]) f on true where x.orden_compra_id = pg_temp.id(p_oc));
end $$;
-- La OC con boleta en Tesorería: lo pagado, si ya no debe nada, y lo pagado de más.
create or replace function pg_temp.en_tesoreria(p_oc text) returns text language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  return (select x.pagado::integer || ' ' || x.cancelada || ' ' || x.de_mas::integer from public.compras_con_boleta_por_pagar() x where x.id = pg_temp.id(p_oc));
end $$;

-- Lo que la base cuenta como pagado para cerrar los avisos, y como resuelto de lo que se regresó.
create or replace function pg_temp.pagada(p_oc text) returns boolean language sql security definer as $$ select public.oc_ya_esta_pagada(pg_temp.id(p_oc)); $$;
create or replace function pg_temp.lo_regresado_resuelto(p_oc text) returns boolean language sql security definer as $$
  select bool_and(public.devolucion_reembolsada(m.id)) from public.movimientos_materiales m where m.orden_compra_detalle_id = pg_temp.linea(p_oc, 'm1') and m.tipo = 'DEVOLUCION_PROVEEDOR'; $$;

set local role authenticated;
select pg_temp.como('comprador');
select pg_temp.emitir(x, true) from unnest(array['a1', 'a2', 'c1', 'c2', 'w', 'v', 'n', 'k', 'j1', 'j2', 'q1', 'q2', 'o', 'us', 'z', 't', 'h', 'bo', 'p', 'pp',
                                                 'n1', 'n2', 'n3', 'n4', 'n5', 'y', 'e1', 'e2', 'e3', 'e4']) x;
select pg_temp.emitir('b1', true, true);
select set_config('prueba.proveedor', current_setting('prueba.otro_proveedor'), true);
select pg_temp.emitir(x, true) from unnest(array['ac', 'ac2', 'ac3']) x;
select set_config('prueba.proveedor', current_setting('prueba.tercer_proveedor'), true);
select pg_temp.emitir('ad1', true), pg_temp.emitir('ad2', true, true), pg_temp.emitir('ad3', true), pg_temp.emitir('ad4', true), pg_temp.emitir('ad5', true, true), pg_temp.emitir('bo2', false, true);
select set_config('prueba.proveedor', current_setting('prueba.el_de_siempre'), true);
select pg_temp.emitir(x, false) from unnest(array['d', 'x', 'i', 'i2', 'i3', 'i4', 'g', 'g2', 'u', 's', 'del_area', 'r1', 'r2', 'r3', 'r4', 'i5', 'i6']) x;
set constraints all immediate;
set constraints all deferred;
select pg_temp.llega(x, 4) from unnest(array['a1', 'a2', 'c1', 'w', 'n', 'k', 'j1', 'q1', 'o', 'us', 'z', 'h', 'i', 'i2', 'i3', 'i4', 'g', 'g2', 'u', 'p', 'pp', 'ac', 'ac2', 'n1', 'n4', 'n5', 'y', 'e2', 'e4', 'i6']) x;
select pg_temp.llega('c2', 10), pg_temp.llega('v', 8), pg_temp.llega('t', 8), pg_temp.llega('j2', 5), pg_temp.llega('q2', 5), pg_temp.llega('b1', 4, 4), pg_temp.llega('d', 6), pg_temp.llega('x', 6),
       pg_temp.llega('ad1', 4), pg_temp.llega('ad2', 4, 2), pg_temp.llega('ad3', 4), pg_temp.llega('ad4', 4), pg_temp.llega('ad5', 4, 5), pg_temp.llega('bo2', 4, 2),
       pg_temp.llega('bo', 0), pg_temp.llega('s', 0), pg_temp.llega('ac3', 0), pg_temp.llega('n2', 8), pg_temp.llega('n3', 9), pg_temp.llega('e1', 8), pg_temp.llega('e3', 10),
       pg_temp.llega('r1', 6), pg_temp.llega('r2', 6), pg_temp.llega('r3', 6), pg_temp.llega('r4', 6), pg_temp.llega('i5', 9);

-- ============================================ 1. Cuánto se paga de toda la factura
-- 2360 por dos OC de 1180; de cada una llegaron 4: se deben 944.
select pg_temp.factura('fa', 'F656-1', 2360, array['a1', 'a2']);
select pg_temp.cerrar('a1');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'a1', '%su factura F656-1 lo cobra. Paga solo S/ 1,652.00 mientras%') = 1, 'cerrada la primera, se pagan 1652 de la factura');
select pg_temp.cerrar('a2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'a2', '%su factura F656-1 lo cobra. Paga solo S/ 944.00 mientras%') = 1, 'cerrada la segunda, 944');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'a1', '%Paga solo S/ 1,652.00%') = 0, 'y el aviso de antes, con la otra cifra, queda leído');
select test.afirmar(pg_temp.calza('fa') = 'COBRA_NO_LLEGO 944 1416', 'el control dice lo mismo');
-- 1770 por 10 faros y 5 brocas; llegan 4 y 4. Cerrados los faros, nota de 708; cerrada la broca, se deben 944.
select pg_temp.factura('fb', 'F656-2', 1770, array['b1']);
select pg_temp.cerrar('b1', 'm1'), pg_temp.nota('fb', 'FC56-1', 708, 'NO_LLEGO'), pg_temp.cerrar('b1', 'm2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'b1', '%Paga solo S/ 944.00 mientras%') = 1 and pg_temp.calza('fb') = 'COBRA_NO_LLEGO 944 118',
  'con la nota de lo primero ya registrada, solo falta la de lo segundo');
-- 1652 por lo que sí llegó de dos OC (472 + 1180): calza, y a Tesorería no se le pide pagar menos.
select pg_temp.factura('fc', 'F656-3', 1652, array['c1', 'c2']);
select pg_temp.cerrar('c1');
select test.afirmar(pg_temp.calza('fc') = 'CALZA 1652 0' and pg_temp.le_dicen('tesoreria', 'c1', '%no llegó%') = 0, 'la que ya cobra solo lo que llegó se paga entera');

-- ============================================ 2. Dos facturas de la misma OC
-- 472 por lo que llegó y 708 por el resto, que ya no viene: por los montos se adivina, pero no se sabe.
select pg_temp.factura('w1', 'F656-4', 472, array['w'], array['w']), pg_temp.factura('w2', 'F656-5', 708, array['w'], array['w']);
select pg_temp.cerrar('w');
select test.afirmar(pg_temp.calza('w1') like 'REVISA_NO_LLEGO %' and pg_temp.calza('w2') like 'REVISA_NO_LLEGO %', 'entre las dos cobran más de lo que llegó: se revisan las dos');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'w', '%Lo que sí llegó vale S/ 472.00, con IGV. Antes de pagar la F656-5 y la F656-4, revisa que no cobren lo que no llegó: si lo cobran, espera la nota de crédito.%') = 1
    and pg_temp.le_dicen('tesoreria', 'w', '%Paga solo%') = 0, 'y a Tesorería se le dice el hecho, no un monto');
select pg_temp.nota('w2', 'FC56-2', 708, 'NO_LLEGO');
select test.afirmar(pg_temp.calza('w1') = 'CALZA 472 0' and pg_temp.calza('w2') = 'CALZA 0 0', 'con su nota de crédito, las dos calzan');
-- 590 y 590; llegan 8 (944). La nota de 236 va en una de las dos.
select pg_temp.factura('v1', 'F656-6', 590, array['v'], array['v']), pg_temp.factura('v2', 'F656-7', 590, array['v'], array['v']);
select pg_temp.cerrar('v'), pg_temp.nota('v2', 'FC56-5', 236, 'NO_LLEGO');
select test.afirmar(pg_temp.calza('v1') = 'CALZA 590 0' and pg_temp.calza('v2') = 'CALZA 354 0', 'entre las dos se pagan 944, ni más ni menos');
-- Una nota por el total, que no dice de qué es, y otra factura por lo que llegó: se paga la nueva.
select pg_temp.factura('fz1', 'F656-14', 1180, array['z'], array['z']);
select pg_temp.cerrar('z'), pg_temp.nota('fz1', 'FC56-6', 1180, 'DEVOLUCION'), pg_temp.factura('fz2', 'F656-15', 472, array['z'], array['z']);
select test.afirmar(pg_temp.calza('fz2') = 'CALZA 472 0', 'la factura que reemplaza a la que cobraba todo se paga entera');

-- ============================================ 3. Qué nota es por lo que no llegó
select pg_temp.factura('fn', 'F656-8', 472, array['n']);
select pg_temp.cerrar('n'), pg_temp.nota('fn', 'FC56-3', 50, 'DESCUENTO');
select test.afirmar(pg_temp.calza('fn') = 'CALZA 472 0', 'un descuento no descuadra la que cobra lo que llegó');
-- La que solo cobra lo que no llegó, con lo que llegó ya pagado, no se le cuenta a Tesorería: espera su nota de crédito.
select pg_temp.como('tesoreria');
select test.afirmar(not exists (select 1 from public.facturas_que_solo_cobran_lo_que_no_llego()), 'mientras quede algo por pagar, se cuenta');
select pg_temp.pagar_factura('fa', 944), pg_temp.como('tesoreria');
select test.afirmar((select array_agg(x.adquisicion_id) from public.facturas_que_solo_cobran_lo_que_no_llego() x) = array[pg_temp.id('fa')], 'pagado lo que llegó, ya no');
-- El globo del menú y «Te toca» la descuentan igual: tiene saldo y no espera a Contabilidad, así que solo esta regla la saca.
select test.afirmar(
  (select (c.dato->>'vencidas')::int + (c.dato->>'resto')::int from public.cuentas_de_mi_puesto(array['facturas_por_pagar']) c)
    = (select count(*) from public.v_cuentas_pagar v where v.saldo > 0
         and v.id not in (select e.adquisicion_id from public.facturas_en_espera() e)) - 1, 'y el menú tampoco la cuenta');
select pg_temp.como('comprador');
select test.debe_fallar($$ select * from public.facturas_que_solo_cobran_lo_que_no_llego() $$, 'solo quien paga pregunta qué no se paga', 'No tienes permiso');
-- 1180 con un descuento de 100: puede ser por lo que no llegó o por otra cosa. No se dice un monto.
select pg_temp.factura('fk', 'F656-9', 1180, array['k']);
select pg_temp.nota('fk', 'FC56-4', 100, 'DESCUENTO'), pg_temp.cerrar('k');
select test.afirmar(pg_temp.calza('fk') = 'REVISA_NO_LLEGO 472 708' and pg_temp.le_dicen('tesoreria', 'k', '%Paga solo%') = 0
    and pg_temp.le_dicen('tesoreria', 'k', '%Ya hay una nota de crédito registrada: pregúntale a Contabilidad si es por eso.%') = 1,
  'con otra nota de crédito se pide revisar, sin un monto');
-- Llegan 8 de 10 y se regresa 1 (118), con su nota sin decir de qué devolución es. La de lo que no llegó (236) la deja en lo que llegó.
select pg_temp.factura('ft', 'F656-16', 1180, array['t']);
select pg_temp.regresa('t', 1), pg_temp.nota('ft', 'FC56-7', 118, 'DEVOLUCION'), pg_temp.cerrar('t');
select test.afirmar(pg_temp.calza('ft') = 'REVISA_NO_LLEGO 944 236' and pg_temp.le_dicen('tesoreria', 't', '%Paga solo%') = 0, 'la nota de lo devuelto no pasa por la de lo que no llegó');
select pg_temp.nota('ft', 'FC56-8', 236, 'NO_LLEGO');
select test.afirmar(pg_temp.calza('ft') = 'CALZA 944 0', 'y con la de lo que no llegó, calza');
-- La nota de antes, de cuando no se decía: cubre justo lo que no llegó y aun así se pide revisar. Contabilidad la anula, la registra
-- como lo que es, y calza.
select pg_temp.factura('fn1', 'F656-26', 1180, array['n1']);
select pg_temp.nota('fn1', 'FC56-10', 708, 'DEVOLUCION'), pg_temp.cerrar('n1');
select test.afirmar(pg_temp.calza('fn1') = 'REVISA_NO_LLEGO 472 708', 'la nota que no dice de qué es no cuenta como la de lo que no llegó');
select pg_temp.como('contabilidad');
select public.anular_nota_credito((select x.id from public.notas_credito_compra x where x.numero = 'FC56-10'), 'Se registró sin decir que era por lo que no llegó');
select pg_temp.nota('fn1', 'FC56-10', 708, 'NO_LLEGO');
select test.afirmar(pg_temp.calza('fn1') = 'CALZA 472 0', 'anulada y registrada como lo que no llegó, calza');
-- Una sola nota por lo devuelto (118) y lo que no llegó (236), ligada a la devolución.
select pg_temp.factura('fn2', 'F656-27', 1180, array['n2']);
select pg_temp.nota('fn2', 'FC56-11', 354, 'DEVOLUCION', pg_temp.regresa('n2', 1)), pg_temp.cerrar('n2');
select test.afirmar(pg_temp.calza('fn2') = 'REVISA_NO_LLEGO 944 236' and pg_temp.le_dicen('tesoreria', 'n2', '%Paga solo%') = 0, 'la nota que cubre las dos cosas se revisa');
-- Se regresó 1 y su nota no ha llegado: lo que cobra de más ya no es solo lo que no llegó.
select pg_temp.factura('fn3', 'F656-28', 1180, array['n3']);
select pg_temp.regresa('n3', 1), pg_temp.cerrar('n3');
select test.afirmar(pg_temp.calza('fn3') = 'REVISA_NO_LLEGO 1062 118' and pg_temp.le_dicen('tesoreria', 'n3', '%Paga solo%') = 0, 'con algo devuelto sin su nota, también');
-- 1652: los 1180 de una OC de la que llegaron 4, y 472 de otra en parte. Son los mismos 1652 de lo que llegó de una (472) y la otra entera.
select pg_temp.factura('fn4', 'F656-29', 1652, array['n4', 'n5'], array['n5']);
select pg_temp.cerrar('n4');
select test.afirmar(pg_temp.calza('fn4') like 'REVISA_NO_LLEGO %', 'entera de una y en parte de otra no calza aunque la suma cuadre');
select test.debe_fallar($$ select pg_temp.nota('fn2', 'FC56-12', 10, 'NO_LLEGO', (select x.devolucion_id from public.notas_credito_compra x where x.numero = 'FC56-11')) $$,
  'la nota por lo que no llegó no va ligada a una devolución', 'quita la devolución');

-- ============================================ 4. Donde no se sabe, se pide revisar
-- 1770: los 1180 de una OC, de la que llegaron 472, y 590 de la otra, que sigue llegando.
select pg_temp.factura('fj', 'F656-10', 1770, array['j1', 'j2'], array['j2']);
select pg_temp.cerrar('j1');
-- 1062: los mismos, pero la primera ya va por lo que llegó.
select pg_temp.cerrar('q1');
select pg_temp.factura('fq', 'F656-17', 1062, array['q1', 'q2'], array['q2']);
select test.afirmar(pg_temp.calza('fj') like 'REVISA_NO_LLEGO %' and pg_temp.calza('fq') like 'REVISA_NO_LLEGO %', 'entera de una y en parte de otra: no se sabe cuánto es de cada una');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'j1', '%Lo que sí llegó vale S/ 472.00, con IGV. Antes de pagar la F656-10, revisa que no cobre lo que no llegó: si lo cobra, espera la nota de crédito.%') = 1
    and pg_temp.le_dicen('tesoreria', 'j1', '%Paga solo%') = 0, 'y no se propone un monto');
-- 500 por los 472 que llegaron: puede ser el flete.
select pg_temp.factura('fo', 'F656-18', 500, array['o']);
select pg_temp.cerrar('o');
select test.afirmar(pg_temp.calza('fo') = 'REVISA_NO_LLEGO 472 28', 'con otro precio tampoco se dice que cobra lo que no llegó');
-- En dólares, por una OC en soles: el sistema no convierte.
select pg_temp.factura('fus', 'F656-19', 125, array['us'], '{}', 'USD');
select pg_temp.cerrar('us');
select pg_temp.como('contabilidad');
select test.afirmar((select c.control from public.adquisiciones_control(array[pg_temp.id('fus')]) c) = 'OTRA_MONEDA'
    and pg_temp.le_dicen('tesoreria', 'us', '%Antes de pagar la F656-19, revisa que no cobre lo que no llegó%') = 1, 'en otra moneda se pide revisarla');
select pg_temp.nota('fus', 'FC56-15', 75, 'NO_LLEGO'), pg_temp.como('contabilidad');
select test.afirmar((select c.control = 'OTRA_MONEDA' and (c.ordenes -> 0 ->> 'con_su_nota')::boolean from public.adquisiciones_control(array[pg_temp.id('fus')]) c),
  'hasta que tiene su nota de crédito por lo que no llegó');
-- La OC que espera todo lo que compró no cambia: la misma cuenta de siempre.
select test.afirmar((select bool_and((o ->> 'no_llego_todo')::boolean = (o ->> 'id' = pg_temp.id('c1')::text)
                                      and (o ->> 'se_paga')::numeric = case when o ->> 'id' = pg_temp.id('c1')::text then 472 else 1180 end
                                      and (o ->> 'falta_facturar' is null) = (o ->> 'id' = pg_temp.id('c2')::text))
      from public.adquisiciones_control(array[pg_temp.id('fc')]) c, jsonb_array_elements(c.ordenes) o), 'y de las dos OC de una factura, solo la cerrada se paga por menos');

-- ============================================ 5. La OC con boleta y lo que se regresó
-- Pagada (1000); llegan 6, se regresan 2 y el proveedor devuelve sus 200. Faltan 4: tiene que devolver 400.
select pg_temp.pagar('d', 1000), pg_temp.regresa('d', 2), pg_temp.reembolsa('d', 200, true), pg_temp.cerrar('d');
select test.afirmar(pg_temp.en_tesoreria('d') = '800 true 400', 'lo que devolvió de lo regresado no tapa lo que no llegó');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'd', '%Se le pagaron S/ 400.00 de eso: pídele al proveedor que los devuelva%') = 1, 'y a Tesorería se le dice esa cifra');
select pg_temp.reembolsa('d', 200);
select test.afirmar(pg_temp.en_tesoreria('d') = '600 true 200', 'devueltos 200 más, faltan 200');
select pg_temp.reembolsa('d', 200);
select test.afirmar(pg_temp.en_tesoreria('d') = '400 true 0', 'y con los otros 200, nada');
-- Tesorería ya la dio por pagada con 400 (6 llegados menos 2 regresados): no se le pide un pago que la base rechaza.
select pg_temp.regresa('x', 2), pg_temp.pagar('x', 400, true), pg_temp.cerrar('x');
select test.afirmar(pg_temp.en_tesoreria('x') = '400 true 0' and pg_temp.le_dicen('tesoreria', 'x', '%la OC queda pagada%') = 1
    and pg_temp.le_dicen('tesoreria', 'x', '%falta pagar%') = 0, 'la que Tesorería dio por pagada sigue pagada');
-- Llegan 6 y se regresan 2: se deben 400. Con 100 pagados faltan 300; con 400, nada; sin pagar, los 400.
select pg_temp.regresa(x, 2) from unnest(array['r1', 'r2', 'r3']) x;
select pg_temp.pagar('r1', 100), pg_temp.pagar('r2', 400), pg_temp.cerrar('r1'), pg_temp.cerrar('r2'), pg_temp.cerrar('r3');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'r1', '%Por lo que sí llegó, sin lo que se le devolvió, faltan S/ 300.00: págale solo eso.%') = 1 and pg_temp.en_tesoreria('r1') = '100 false 0',
  'con algo pagado, el aviso dice lo que falta sin lo devuelto');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'r2', '%la OC queda pagada%') = 1 and pg_temp.en_tesoreria('r2') = '400 true 0', 'pagado justo lo que se debe, queda pagada');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'r3', '%págale sin eso y sin lo que se le devolvió%') = 1 and pg_temp.en_tesoreria('r3') = '0 false 0', 'y sin pagar, se paga sin las dos cosas');
select pg_temp.pagar('r1', 300);
select test.afirmar(pg_temp.en_tesoreria('r1') = '400 true 0', 'pagados los 300, no se debe más');
select test.afirmar(pg_temp.de_la_oc('tesoreria', 'r1') = '200 0 false' and pg_temp.de_la_oc('comprador', 'r1') = '- - -', 'la fila descuenta los mismos 200, que solo lee quien ve los documentos de pago');
-- Lo regresado que ya no se le paga está resuelto, aunque nadie la diera por pagada con menos.
select test.afirmar(pg_temp.lo_regresado_resuelto('r2'), 'lo que se regresó y no se le paga no espera que el proveedor lo devuelva');
-- De los 400 se pagan 100 y 200, y con el segundo Tesorería la da por pagada. Anulado el primero, eso ya no vale:
-- debe 200, no los 800 que faltan para su total.
select pg_temp.regresa('r4', 2), pg_temp.cerrar('r4'), pg_temp.pagar('r4', 100);
select test.afirmar(not pg_temp.pagada('r4') and pg_temp.en_tesoreria('r4') = '100 false 0', 'con 100 de 400, debe');
select pg_temp.pagar('r4', 200, true);
select test.afirmar(pg_temp.pagada('r4') and pg_temp.en_tesoreria('r4') = '300 true 0', 'dada por pagada con 300');
select test.afirmar((select not (x.sin_completar_al_anular ->> p.id::text)::boolean from public.compras_con_boleta_por_pagar() x
      join public.pagos_orden_compra p on p.orden_compra_id = x.id and p.monto = 100 where x.id = pg_temp.id('r4')), 'la ventana sabe que sin el primero deja de estarlo');
select public.anular_pago_compra((select id from public.pagos_orden_compra where orden_compra_id = pg_temp.id('r4') and monto = 100), 'Ese voucher era de otra compra');
select test.afirmar(not pg_temp.pagada('r4') and pg_temp.en_tesoreria('r4') = '200 false 0' and (select s.saldo from public.situacion_de_pago_de_compra(pg_temp.id('r4')) s) = 200,
  'anulado el primero, faltan 200 de lo que se le debe');
select test.debe_fallar($$ select pg_temp.pagar('r4', 801) $$, 'el tope sigue siendo su total', 'S/');
select pg_temp.pagar('r4', 200);
select test.afirmar(pg_temp.pagada('r4') and pg_temp.en_tesoreria('r4') = '400 true 0', 'y pagados, queda pagada sin que nadie la dé por cancelada');
-- El proveedor devolvió todo lo pagado: no se le debe hasta que la vuelva a cobrar.
select pg_temp.pagar('u', 1000), pg_temp.reembolsa('u', 1000), pg_temp.cerrar('u');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'u', '%ya devolvió todo lo que se le pagó: no se le debe nada%') = 1, 'devuelto todo, no se le debe nada');

-- ============================================ 6. Pagada por la boleta y con factura
select pg_temp.pagar('i', 1000), pg_temp.factura('fi', 'F656-11', 400, array['i'], array['i']);
select pg_temp.cerrar('i');
select test.afirmar(pg_temp.en_tesoreria('i') = '1000 true 600', 'con la factura registrada antes de cerrar, sobran 600');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'i', '%se pagaron S/ 600.00 de más%') = 1, 'y Tesorería se entera');
select pg_temp.pagar('i2', 1000), pg_temp.cerrar('i2');
select test.afirmar(pg_temp.en_tesoreria('i2') = '1000 true 600', 'sin factura todavía, también');
select pg_temp.factura('fi2', 'F656-12', 400, array['i2'], array['i2']);
select test.afirmar(pg_temp.en_tesoreria('i2') = '1000 true 600', 'y al registrarla no desaparecen');
-- La factura trae IGV: 472 por los 400 que llegaron.
select pg_temp.pagar('i3', 1000), pg_temp.factura('fi3', 'F656-20', 472, array['i3'], array['i3']), pg_temp.cerrar('i3');
select test.afirmar(pg_temp.en_tesoreria('i3') = '1000 true 528', 'con su IGV, sobran 528');
-- 200 de los 400 que llegaron: falta facturar el resto, que puede venir con IGV (272), y de más van 528: lo que es seguro.
select pg_temp.pagar('i4', 1000), pg_temp.factura('fi4', 'F656-21', 200, array['i4'], array['i4']), pg_temp.cerrar('i4');
select test.afirmar(pg_temp.en_tesoreria('i4') = '1000 true 528', 'con la factura de una parte, lo de más no espera a la del resto');
-- Sin pagar, y su factura con IGV: 472 por lo que llegó se paga entera; 1180 cobra lo que no llegó.
select pg_temp.factura('fg', 'F656-22', 472, array['g']), pg_temp.factura('fg2', 'F656-23', 1180, array['g2']), pg_temp.cerrar('g'), pg_temp.cerrar('g2');
select test.afirmar(pg_temp.calza('fg') = 'NO_CALZA 400 72' and pg_temp.le_dicen('tesoreria', 'g', '%no llegó%') = 0, 'los 72 son el IGV, no lo que no llegó');
select test.afirmar(pg_temp.calza('fg2') like 'REVISA_NO_LLEGO %' and pg_temp.le_dicen('tesoreria', 'g2', '%Lo que sí llegó vale S/ 400.00, sin IGV. Antes de pagar la F656-23, revisa%') = 1,
  'y la que cobra todo se revisa');
-- La que cobra todo sin IGV: 1000 por 9 que llegaron.
select pg_temp.factura('fi5', 'F656-30', 1000, array['i5']), pg_temp.cerrar('i5');
select test.afirmar(pg_temp.calza('fi5') = 'REVISA_NO_LLEGO 900 100', 'también si su factura vino sin IGV');
-- Los 600 pagados de más se descuentan en otra factura del proveedor. Aunque la suya salga de la OC, no se reclaman otra vez.
select pg_temp.pagar('i6', 1000), pg_temp.factura('fi6', 'F656-35', 400, array['i6']), pg_temp.cerrar('i6');
select test.afirmar(pg_temp.en_tesoreria('i6') = '1000 true 600', 'pagados 1000 y facturados 400, sobran 600');
select public.tomar_pago_de_la_boleta(gen_random_uuid(), pg_temp.id('i6'), pg_temp.id('fg2'), 600, 600, pg_temp.subir('pagos-facturas', pg_temp.id('fg2') || '/' || gen_random_uuid() || '.pdf'));
select test.afirmar(pg_temp.en_tesoreria('i6') = '1000 true 0', 'descontados en otra factura, no sobra nada');
select pg_temp.como('contabilidad');
select public.corregir_factura_compra(pg_temp.id('corr'), pg_temp.id('fi6'), 'La factura no es de esta orden de compra',
  pg_temp.subir('justificantes-correccion', pg_temp.id('fi6') || '/' || pg_temp.id('corr') || '.pdf'), 'correo.pdf', '{"ordenes": []}'::jsonb);
select test.afirmar(pg_temp.en_tesoreria('i6') = '1000 true 0', 'y sin su factura, tampoco');

-- ============================================ 7. El borrador, la boleta de una parte y la pagada fuera
select pg_temp.como('contabilidad');
insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id)
select pg_temp.id('fbo'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F656-13', current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date,
       'PEN', 1180, 'CONTADO', pg_temp.id('bo') from public.proveedores p where p.id = pg_temp.id('proveedor');
select pg_temp.cerrar('bo');
select pg_temp.como('contabilidad');
select test.afirmar(pg_temp.le_dicen('contabilidad', 'bo', '%Cuando registres su factura, revisa que no lo cobre.%') = 1
    and exists (select 1 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id('bo')),
  'de la que Contabilidad ya tiene en borrador no se dice que no hay nada que pagar');
reset role;
do $$
begin
  set local session_replication_role = replica;
  insert into public.documentos_compra_material (orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id('p'), 'COMPROBANTE', 'boleta.pdf', 'compras/' || pg_temp.id('p') || '/x.pdf', 'application/pdf', 900, pg_temp.id('comprador'), 'B656-1', current_setting('prueba.hoy')::date, 472, true),
         (pg_temp.id('pp'), 'COMPROBANTE', 'boleta.pdf', 'compras/' || pg_temp.id('pp') || '/x.pdf', 'application/pdf', 900, pg_temp.id('comprador'), 'B656-2', current_setting('prueba.hoy')::date, 354, true),
         (pg_temp.id('pp'), 'COMPROBANTE', 'boleta.pdf', 'compras/' || pg_temp.id('pp') || '/y.pdf', 'application/pdf', 900, pg_temp.id('comprador'), 'B656-3', current_setting('prueba.hoy')::date, 236, true);
  update public.ordenes_compra_materiales set pago_en_tesoreria = false where id = pg_temp.id('s');
  set local session_replication_role = origin;
end $$;
set local role authenticated;
select pg_temp.cerrar('p'), pg_temp.cerrar('s'), pg_temp.cerrar('pp');
select test.afirmar(pg_temp.le_dicen('contabilidad', 'p', '%Lo que llegó ya vino con su boleta: no esperes su factura.%') = 1, 'lo que llegó con su boleta no espera factura');
select pg_temp.como('contabilidad');
select test.afirmar(not exists (select 1 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id('p')), 'ni sale en lo que falta facturar');
select test.afirmar(pg_temp.le_dicen('tesoreria', 's', '%La OC se pagó fuera del sistema: pídele al proveedor que lo devuelva.%') = 1, 'de la pagada fuera del sistema se pide la devolución');

select test.afirmar(pg_temp.le_dicen('tesoreria', 'p', '%boletas de una parte suman%') = 0
    and pg_temp.le_dicen('tesoreria', 'pp', '%Lo que sí llegó vale S/ 472.00, con IGV. Sus boletas de una parte suman S/ 590.00: antes de pagar lo que falta, revisa que no cobren lo que no llegó.%') = 1,
  'si las boletas de una parte pasan de lo que llegó, Tesorería lo sabe');
-- 472 ya pagados por la factura de lo que llegó, y la boleta de otra parte, de 354: la boleta sola no pasa, juntas sí.
select pg_temp.factura('fy', 'F656-31', 472, array['y'], array['y']), pg_temp.pagar_factura('fy', 472);
select pg_temp.como('comprador');
select pg_temp.boleta('y', 'B656-5', 354), pg_temp.cerrar('y');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'y', '%Lo que sí llegó vale S/ 472.00, con IGV. Sus facturas y sus boletas de una parte suman S/ 826.00: antes de pagar lo que falta, revisa%') = 1
    and pg_temp.de_la_oc('tesoreria', 'y') = '0 826 true', 'la boleta se compara junto con las facturas de su OC, en el aviso y en la fila');
-- Y desde que Logística la cierra, no entra una boleta que pase de lo que sí llegó: ya hay 472 facturados.
select pg_temp.como('comprador');
select test.debe_fallar($$ select pg_temp.boleta('w', 'B656-4', 100) $$, 'la boleta por lo que no llegó no se anexa', 'lo que sí llegó vale S/ 472.00');

-- ============================================ 8. Qué se sigue esperando
-- 708 facturados en parte y 472 por lo que llegó: puede faltar la factura de lo que llegó, y no se dice que no.
select pg_temp.factura('fh', 'F656-24', 708, array['h'], array['h']), pg_temp.cerrar('h');
select pg_temp.como('contabilidad');
select test.afirmar(pg_temp.le_dicen('contabilidad', 'h', '%no esperes otra factura%') = 0 and exists (select 1 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id('h')),
  'con facturado más de lo que llegó, su factura se sigue esperando');
select pg_temp.nota('fh', 'FC56-9', 236, 'NO_LLEGO');
select pg_temp.como('contabilidad');
select test.afirmar(not exists (select 1 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id('h')) and pg_temp.calza('fh') = 'CALZA 472 0',
  'con la nota de crédito que la deja en lo que llegó, ya no');
-- 590 de 1180, con nota de 118 por lo que no llegó. Llegaron 8 (944): faltan 472, no 354.
select pg_temp.factura('fe1', 'F656-32', 590, array['e1'], array['e1']), pg_temp.nota('fe1', 'FC56-13', 118, 'NO_LLEGO'), pg_temp.cerrar('e1');
select test.afirmar(pg_temp.falta_facturar('e1') = 472 and pg_temp.calza('fe1') = 'PARCIAL 944 -472', 'lo que falta facturar no cuenta lo que la nota ya bajó');
-- 1416: 236 de una OC en parte y 1180 de otra entera. A la primera, con 4 llegados, le faltan 236: puede pasar, pero no pasa.
select pg_temp.factura('fe2', 'F656-33', 1416, array['e2', 'e3'], array['e2']), pg_temp.cerrar('e2');
select pg_temp.como('contabilidad');
select test.afirmar((select (o ->> 'falta_facturar')::numeric = 236 and not (o ->> 'facturado_pasa')::boolean and (o ->> 'cobra_de_mas')::boolean
      from public.adquisiciones_control(array[pg_temp.id('fe2')]) c, jsonb_array_elements(c.ordenes) o where o ->> 'id' = pg_temp.id('e2')::text)
    and pg_temp.falta_facturar('e2') = 236 and pg_temp.de_la_oc('tesoreria', 'e2') = '0 - true', 'Compras dice que falta facturar, no que ya pasa');
-- La nota no es un pago: 1180 sin pagar, con 708 de nota por lo que no llegó, y después se cierra. No se dice que ya está pagado.
select pg_temp.factura('fe4', 'F656-34', 1180, array['e4']), pg_temp.nota('fe4', 'FC56-14', 708, 'NO_LLEGO'), pg_temp.cerrar('e4');
select test.afirmar(pg_temp.calza('fe4') = 'CALZA 472 0' and pg_temp.le_dicen('tesoreria', 'e4', '%pagado%') = 0, 'la nota de crédito baja la factura, no la paga');

-- La OC con factura pagada a cuenta (regla 24, en «Avisa» desde la 20270112100000): Tesorería lee cuánto le falta por lo que
-- llegó o cuánto sobra. Lo que sobra es un adelanto y lo descuenta otra factura suya: aquí no se registra devolución.
select pg_temp.como('tesoreria');
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id(x), 'El proveedor no despacha sin el adelanto') from unnest(array['ac', 'ac2', 'ac3']) x;
select set_config('prueba.proveedor', current_setting('prueba.otro_proveedor'), true);
select pg_temp.pagar('ac', 1180), pg_temp.cerrar('ac');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ac', '%Se le pagaron S/ 1,180.00 a cuenta y lo que sí llegó vale S/ 472.00: los S/ 708.00 que sobran los descuenta la primera factura suya con saldo.%') = 1,
  'pagada entera a cuenta, Tesorería lee cuánto sobra');
-- La factura de lo que llegó entra, y lo pagado a cuenta de más no desaparece de su lista ni de sus avisos.
select pg_temp.factura('fac', 'F656-25', 472, array['ac'], array['ac']);
select pg_temp.como('tesoreria');
select test.afirmar((select x.pagado = 1180 and x.tomado = 472 and x.por_pagar = 0 from public.compras_con_factura_sin_registrar() x where x.id = pg_temp.id('ac'))
    and pg_temp.le_dicen('tesoreria', 'ac', '%S/ 708.00 que sobran%') = 1,
  'lo pagado a cuenta por lo que no llegó sigue a la vista, y no se le pide más');
select pg_temp.pagar('ac2', 100), pg_temp.cerrar('ac2');
select pg_temp.como('tesoreria');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ac2', '%Se le pagaron S/ 100.00 a cuenta: por lo que sí llegó le faltan S/ 372.00, no el total de la OC.%') = 1
    and (select x.por_pagar = 372 from public.compras_con_factura_sin_registrar() x where x.id = pg_temp.id('ac2')), 'pagada en parte, cuánto falta por lo que sí llegó');
select pg_temp.pagar('ac2', 372);
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ac2', '%Se le pagaron%') = 0, 'pagado eso, el aviso se cierra');
select pg_temp.pagar('ac3', 200), pg_temp.cerrar('ac3');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ac3', '%Se le pagaron S/ 200.00 a cuenta y no llegó nada: los S/ 200.00 que sobran los descuenta la primera factura suya con saldo.%') = 1,
  'de la que no llegó nada, sobra todo lo adelantado');
-- Otra factura del mismo proveedor se lleva los 472 de la segunda, los 708 y los 200: ya no sobra nada.
select pg_temp.factura('fac2', 'F656-40', 1500, array[]::text[]);
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ac', '%que sobran%') = 0 and pg_temp.le_dicen('tesoreria', 'ac3', '%que sobran%') = 0,
  'descontado de otra factura, los dos avisos se cierran');
-- Lo que otra factura suya ya descontó no sobra: ni en el aviso ni en la pantalla. Se pagaron 1180, otra tomó 500 y llegaron 472.
create or replace function pg_temp.sobra(p_quien text, p_oc text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  return (select coalesce(f.sobra_a_cuenta::integer::text, '-') || ' ' || coalesce(f.tomado_por_otras::integer::text, '-')
            from public.lo_que_no_llego_de_las_compras(array[pg_temp.id(p_oc)]) f limit 1);
end $$;
select pg_temp.como('tesoreria');
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id(x), 'El proveedor no despacha sin el adelanto') from unnest(array['ad1', 'ad2', 'ad3', 'ad4']) x;
select set_config('prueba.proveedor', current_setting('prueba.tercer_proveedor'), true);
select pg_temp.pagar('ad1', 1180), pg_temp.factura('fad1', 'F656-41', 500, array[]::text[]), pg_temp.cerrar('ad1');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad1', '%Se le pagaron S/ 1,180.00 a cuenta, de los que otra factura suya ya descontó S/ 500.00, y lo que sí llegó vale S/ 472.00: los S/ 208.00 que sobran los descuenta%') = 1
    and pg_temp.sobra('tesoreria', 'ad1') = '208 500', 'de lo que sobra se resta lo que otra factura ya tomó — ' || pg_temp.sobra('tesoreria', 'ad1'));
select test.afirmar(pg_temp.sobra('almacenero', 'ad1') = '- -', 'y Almacén, que no ve los pagos, no lo lee');
select test.afirmar(pg_temp.le_dicen('contabilidad', 'ad1', '%Si es solo por lo que llegó, marca que cubre una parte de la OC: Tesorería ya le pagó más a cuenta.%') = 1,
  'Contabilidad lee cómo registrar la factura de lo que llegó');
select test.debe_fallar($$select pg_temp.factura('fad2', 'F656-42', 472, array['ad1'])$$, 'sin marcarla, la que va por menos de lo pagado a cuenta no entra');
select pg_temp.factura('fad3', 'F656-43', 208, array[]::text[]);
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad1', '%que sobran%') = 0 and pg_temp.sobra('tesoreria', 'ad1') = '0 708', 'tomado también eso, el aviso se cierra aunque su factura no haya entrado');
select pg_temp.factura('fad2', 'F656-42', 472, array['ad1'], array['ad1']);
select pg_temp.como('tesoreria');
select test.afirmar(not exists (select 1 from public.compras_con_factura_sin_registrar() x where x.id = pg_temp.id('ad1')), 'y con su factura sale de la lista');
-- Dos materiales, dos cierres (S/ 1,770.00 con IGV): el segundo aviso reemplaza al primero, que decía otro importe.
select pg_temp.pagar('ad2', 1000), pg_temp.cerrar('ad2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad2', '%a cuenta: por lo que sí llegó le faltan S/ 62.00, no el total de la OC.%') = 1, 'sin los faros faltan 62');
select pg_temp.cerrar('ad2', 'm2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad2', '%lo que sí llegó vale S/ 708.00: los S/ 292.00 que sobran%') = 1 and pg_temp.le_dicen('tesoreria', 'ad2', '%Se le pagaron%') = 1,
  'sin las brocas tampoco, sobran 292: queda un aviso, el que vale');
-- Entran su factura y otra de 100: lo que sobra baja con cada una.
select pg_temp.factura('fad4', 'F656-44', 708, array['ad2'], array['ad2']);
select test.afirmar(pg_temp.sobra('tesoreria', 'ad2') = '292 0', 'su factura toma lo suyo: sobra lo mismo — ' || pg_temp.sobra('tesoreria', 'ad2'));
select pg_temp.factura('fad5', 'F656-45', 100, array[]::text[]);
select test.afirmar(pg_temp.sobra('tesoreria', 'ad2') = '192 100' and pg_temp.le_dicen('tesoreria', 'ad2', '%que sobran%') = 1, 'la otra toma 100: quedan 192 — ' || pg_temp.sobra('tesoreria', 'ad2'));
select pg_temp.factura('fad6', 'F656-46', 192, array[]::text[]);
select test.afirmar(pg_temp.sobra('tesoreria', 'ad2') = '0 292' and pg_temp.le_dicen('tesoreria', 'ad2', '%que sobran%') = 0, 'y sin nada que sobre, el aviso se cierra');
-- Con boleta, lo mismo: S/ 1,500.00, pagados 500.
select pg_temp.pagar('bo2', 500), pg_temp.cerrar('bo2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'bo2', '%Por lo que sí llegó faltan S/ 400.00: págale solo eso.%') = 1, 'con boleta, sin los faros faltan 400');
select pg_temp.cerrar('bo2', 'm2');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'bo2', '%Por lo que sí llegó faltan S/ 100.00: págale solo eso.%') = 1 and pg_temp.le_dicen('tesoreria', 'bo2', '%faltan S/%') = 1,
  'y sin las brocas, 100: queda un aviso');
-- Lo que llegó ya se pagó por su factura, aparte: de lo adelantado por el resto sobra lo que pasa de lo que falta, y se dice.
select pg_temp.factura('fad7', 'F656-47', 472, array['ad3'], array['ad3']), pg_temp.pagar_factura('fad7', 472);
select pg_temp.factura('fad8', 'F656-48', 236, array['ad4'], array['ad4']), pg_temp.pagar_factura('fad8', 236);
select pg_temp.factura('fad9', 'F656-49', 1180, array['ad5'], array['ad5']), pg_temp.nota('fad9', 'FC56-49', 708, 'NO_LLEGO'), pg_temp.pagar_factura('fad9', 472);
select pg_temp.como('tesoreria');
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id(x), 'El proveedor no despacha sin el adelanto') from unnest(array['ad3', 'ad4', 'ad5']) x;
select pg_temp.pagar('ad3', 300), pg_temp.cerrar('ad3');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad3', '%Se le pagaron S/ 300.00 a cuenta y lo que sí llegó vale S/ 472.00, que ya se pagó por su factura: los S/ 300.00 que sobran los descuenta%') = 1
    and pg_temp.sobra('tesoreria', 'ad3') = '300 0', 'pagada por su factura, sobra lo adelantado — ' || pg_temp.sobra('tesoreria', 'ad3'));
select pg_temp.pagar('ad4', 300), pg_temp.cerrar('ad4');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad4', '%y lo que sí llegó vale S/ 472.00, de los que S/ 236.00 ya se pagaron por su factura: los S/ 64.00 que sobran los descuenta%') = 1
    and pg_temp.sobra('tesoreria', 'ad4') = '64 0', 'pagada en parte por su factura, sobra lo que pasa de lo que falta — ' || pg_temp.sobra('tesoreria', 'ad4'));
-- La factura de los faros con su nota por los que no llegaron (paga 472) y las brocas, 590, a cuenta: no sobra nada.
select pg_temp.pagar('ad5', 590), pg_temp.cerrar('ad5');
select test.afirmar(pg_temp.le_dicen('tesoreria', 'ad5', '%que sobran%') = 0 and pg_temp.le_dicen('tesoreria', 'ad5', '%lo que sí llegó ya está pagado%') = 1
    and pg_temp.sobra('tesoreria', 'ad5') = '0 0', 'con la nota por lo que no llegó, lo adelantado por las brocas no sobra — ' || pg_temp.sobra('tesoreria', 'ad5'));

-- ============================================ 9. Quién lee qué no llegó
reset role;
do $$
begin
  -- Una compra directa de Recursos Humanos, con algo que no llegó.
  set local session_replication_role = replica;
  update public.ordenes_compra_materiales set area_id = (select u.area_id from public.usuarios u where u.id = pg_temp.id('recursos_humanos')), recojo = null, entregado_almacen_en = null
   where id = pg_temp.id('del_area');
  update public.orden_compra_material_detalles set no_llega = 6, no_llega_motivo = 'El proveedor ya no lo tiene', no_llega_en = now(), no_llega_por = pg_temp.id('comprador')
   where orden_compra_id = pg_temp.id('del_area');
  set local session_replication_role = origin;
  perform set_config('prueba.cerradas', (select array_agg(distinct d.orden_compra_id)::text from public.orden_compra_material_detalles d where d.no_llega > 0), true);
end $$;
set local role authenticated;
do $$
declare v text; v_oc uuid[]; v_fn uuid[]; v_cuantas integer := 0; v_ven_la_del_area text := '';
begin
  foreach v in array array['almacenero', 'comprador', 'gerente', 'contabilidad', 'tesoreria', 'administracion', 'costos', 'requerimientos', 'recursos_humanos'] loop
    perform pg_temp.como(v);
    select array_agg(c.id order by c.id) into v_oc from public.ordenes_compra_materiales c where c.id = any (current_setting('prueba.cerradas')::uuid[]);
    select array_agg(distinct f.orden_compra_id order by f.orden_compra_id) into v_fn from public.lo_que_no_llego_de_las_compras(current_setting('prueba.cerradas')::uuid[]) f;
    perform test.afirmar(v_oc is not distinct from v_fn, 'lee lo que no llegó de las mismas OC que lee: ' || v);
    v_cuantas := v_cuantas + coalesce(cardinality(v_fn), 0);
    if pg_temp.id('del_area') = any (v_fn) then v_ven_la_del_area := v_ven_la_del_area || ' ' || v; end if;
  end loop;
  perform test.afirmar(v_cuantas > 100, 'y la comparación tenía qué comparar');
  perform test.afirmar(btrim(v_ven_la_del_area) = 'comprador gerente contabilidad tesoreria costos recursos_humanos',
    'la compra directa del área la leen ella y quien lleva las de todas; ni Almacén ni Administración (' || btrim(v_ven_la_del_area) || ')');
end $$;
select pg_temp.como('costos');
select test.afirmar((select f.material = 'Faro de prueba 656' and f.unidad = 'UND' and f.comprado = 10 and f.cantidad = 4 and f.precio_unitario = 100
      and f.motivo = 'El proveedor ya no tiene ese material' and f.por = 'COMPRADOR Check' from public.lo_que_no_llego_de_las_compras(array[pg_temp.id('d')]) f),
  'Costos lee qué no llegó, cuánto, por qué y quién lo dijo');
select pg_temp.como('conductor');
select test.debe_fallar($$ select * from public.lo_que_no_llego_de_las_compras(array[pg_temp.id('d')]) $$, 'el conductor no ve las compras', 'No tienes permiso');

rollback;
