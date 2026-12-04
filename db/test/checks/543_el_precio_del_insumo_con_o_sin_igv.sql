-- El precio del insumo se escribe con IGV o sin IGV, con hasta diez decimales
-- (migración 20261203510000). Con la cuenta de cada puesto —nunca ADMIN— y
-- `set local role authenticated`. Termina en rollback.
--
-- Las cuentas están hechas a mano, no con la fórmula de la base:
--
--   OC 1, con factura:
--     plancha  7   × 25.00        con IGV → cobra 175.00 · base 148.31 · IGV 26.69
--     perno    3   × 10.123456789 sin IGV →              base  30.37 · IGV  5.47
--     disco    2.5 ×  4.20        con IGV → cobra  10.50 · base   8.90 · IGV  1.60
--     subtotal 187.58 · IGV 33.76 · total 221.34
--     El precio sin IGV de la plancha es 25 ÷ 1.18 = 21.1864406780, y con él
--     7 × 21.1864406780 = 148.31: el costeo dice lo mismo que la OC.
--     Con el precio sin IGV a dos decimales (21.19) la OC decía 175.03.
--   Se corrige el perno a 11.95 con IGV → cobra 35.85 · base 30.38 · IGV 5.47
--     subtotal 187.59 · IGV 33.76 · total 221.35
--   Se corrige la plancha a 8 unidades (sin tocar el precio) → cobra 200.00 ·
--     base 169.49 · IGV 30.51 → subtotal 208.77 · IGV 37.58 · total 246.35
--   Pasa a «sin factura»: los precios con IGV quedan como precio final y el
--     total no se mueve: 246.35, sin IGV que separar.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000543', 'PRUEBAS PRECIO CON IGV S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'ALMACENERO:ALM', 'VENDEDOR:VEN', 'TESORERIA:ADM', 'CONTABILIDAD:CON'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.543@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 543', lower(replace(v, ':', '.')) || '.543@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 543') = 7,
    'se crearon los siete usuarios del check, uno por puesto');
  foreach v in array array['oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6', 'oc7', 'oc8', 'oc9', 'c1', 'c2', 'c3', 'c4',
                           'mov', 'val1', 'val2', 'val3'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create or replace function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Lima')::date $$;
-- La línea de una OC por su material.
create or replace function pg_temp.linea(p_oc text, p_material text) returns uuid language sql as $$
  select d.id from public.orden_compra_material_detalles d
   where d.orden_compra_id = pg_temp.id(p_oc) and d.material_id = pg_temp.id(p_material)
$$;
-- El justificante de una corrección, subido por quien corrige: <documento>/<corrección>.pdf
create or replace function pg_temp.justificante(p_documento text, p_correccion text) returns text language plpgsql as $$
declare v_ruta text := current_setting('prueba.' || p_documento) || '/' || current_setting('prueba.' || p_correccion) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('justificantes-correccion', v_ruta, public.usuario_actual()::text, '{"mimetype": "application/pdf", "size": 3072}');
  return v_ruta;
end $$;

-- Armazón, como dueño: tres materiales, un proveedor con un RUC inventado y
-- dos OC «de antes» con líneas sin precio (hoy nacen todas con precio).
do $$
declare
  v_cat uuid := (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1);
  v_um  uuid := (select id from public.unidades_medida where codigo = 'UND');
  v_m uuid; v text;
begin
  foreach v in array array['plancha', 'perno', 'disco'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    values ('CHK543-' || v, initcap(v) || ' de prueba 543', v_cat, v_um) returning id into v_m;
    perform set_config('prueba.' || v, v_m::text, true);
  end loop;
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 543'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(543000, 543200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r)
   order by r limit 1
  on conflict (tipo_documento, numero_documento) do update set activo = true;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 543'), true);

  insert into public.ordenes_compra_materiales (id, proveedor_id, proveedor, referencia, condicion_pago, dias_credito, moneda, origen,
                                                motivo, con_factura, codigo_interno, creado_por, aprobacion)
  select pg_temp.id(k), pg_temp.id('proveedor'), 'PROVEEDOR DE PRUEBA 543', 'QA543-' || k, 'CONTADO', 0, 'PEN', 'DIRECTA',
         'Compra de antes, prueba 543', k = 'oc5', 'PLANTA', pg_temp.id('comprador'), 'NO_REQUERIDA'
    from unnest(array['oc5', 'oc6']) k;
  insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, precio_unitario, material_id) values
    (pg_temp.id('oc5'), 2, null, pg_temp.id('plancha')),
    (pg_temp.id('oc5'), 3, null, pg_temp.id('perno')),
    (pg_temp.id('oc5'), 1, null, pg_temp.id('disco')),
    (pg_temp.id('oc6'), 2, null, pg_temp.id('plancha'));
end $$;

-- ============================================ 0. Lo que cambió en el esquema
select test.afirmar(
  (select count(*) from pg_attribute a
    where (a.attrelid, a.attname) in (('public.orden_compra_material_detalles'::regclass, 'precio_unitario'),
                                      ('public.movimientos_materiales'::regclass, 'precio_unitario'),
                                      ('public.valorizaciones_material'::regclass, 'precio'))
      and a.atttypmod = -1) = 3,
  'el precio de la línea, el del kardex y el de la valorización ya no tienen tope de decimales en su columna');
select test.afirmar(
  (select count(*) from pg_class c
    where c.oid in ('public.v_compras_credito_sin_comprobante'::regclass, 'public.v_kardex_almacen'::regclass)
      and c.reloptions @> array['security_invoker=true']
      and has_table_privilege('authenticated', c.oid, 'select') and not has_table_privilege('anon', c.oid, 'select')) = 2,
  'las dos vistas que se rehicieron conservan su security_invoker y sus permisos');
select test.afirmar(
  not has_function_privilege('anon', 'public.montos_de_compras(uuid[])', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_compra_linea_precio_con_igv()', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_compra_sin_factura_precio_final()', 'execute')
  and not has_function_privilege('authenticated', 'public.total_orden_compra(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_compra_pagada_total_fijo()', 'execute'),
  'los montos no los ejecuta anon, y los disparadores y el total interno no los llama la gente');

-- ============================================ 1. Logística emite con IGV y sin IGV
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc1'), pg_temp.id('proveedor'), 'COT-543-1', 'Planchas, pernos y discos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', '25.00', 'con_igv', true),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 3, 'precio', '10.123456789', 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 2.5, 'precio', 4.2, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');

select test.afirmar(
  (select d.precio_con_igv = 25 and d.precio_unitario = 21.1864406780
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'plancha'))
  and (select d.precio_con_igv is null and d.precio_unitario = 10.123456789
         from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'perno'))
  and (select d.precio_con_igv = 4.2 and d.precio_unitario = 3.5593220339
         from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'disco')),
  'la línea con IGV guarda el precio como se escribió y su precio sin IGV a diez decimales; la sin IGV, sus nueve decimales');
select test.afirmar(
  (select (m.subtotal, m.igv, m.total) = (187.58, 33.76, 221.34) from public.montos_de_compras(array[pg_temp.id('oc1')]) m),
  format('la OC suma lo que cobra el proveedor: subtotal 187.58, IGV 33.76, total 221.34 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc1')]) m)));
select test.afirmar(
  (select round(d.cantidad::numeric * d.precio_unitario, 2) = 148.31
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'plancha')),
  'con diez decimales, cantidad × precio sin IGV da la misma base que la OC (148.31): el costeo no se aparta un céntimo');

-- El mismo envío otra vez devuelve la misma orden; con el IGV cambiado ya no es el mismo.
select public.emitir_compra_directa(pg_temp.id('oc1'), pg_temp.id('proveedor'), 'COT-543-1', 'Planchas, pernos y discos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', '25.00', 'con_igv', true),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 3, 'precio', '10.123456789', 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 2.5, 'precio', 4.2, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select test.afirmar((select count(*) from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc1')) = 3,
  'el reintento del mismo envío no duplica las líneas');
select test.debe_fallar(format($q$select public.emitir_compra_directa('%s', '%s', 'COT-543-1', 'Planchas, pernos y discos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', '%s', 'cantidad', 7, 'precio', '25.00', 'con_igv', false),
                    jsonb_build_object('material_id', '%s', 'cantidad', 3, 'precio', '10.123456789', 'con_igv', false),
                    jsonb_build_object('material_id', '%s', 'cantidad', 2.5, 'precio', 4.2, 'con_igv', true)),
  '%s', 'CONTADO', 0, 'PEN', true, 'PLANTA')$q$, pg_temp.id('oc1'), pg_temp.id('proveedor'), pg_temp.id('plancha'), pg_temp.id('perno'),
  pg_temp.id('disco'), pg_temp.hoy() + 3),
  'el mismo id con la plancha ahora sin IGV no es el mismo envío', 'ya quedó registrada');

-- Once decimales no entran; diez sí.
select test.debe_fallar(format($q$select public.emitir_compra_directa('%s', '%s', 'COT-543-X', 'Pernos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', '%s', 'cantidad', 1, 'precio', '1.12345678901')),
  '%s', 'CONTADO', 0, 'PEN', true, 'PLANTA')$q$, gen_random_uuid(), pg_temp.id('proveedor'), pg_temp.id('perno'), pg_temp.hoy() + 3),
  'un precio con once decimales no entra', 'diez decimales');

-- La de siempre, todo sin IGV: el total es el de la cuenta de antes.
--   3 × 33.335 = 100.005 → 100.01 · IGV 18.00 · total 118.01
select public.emitir_compra_directa(pg_temp.id('oc4'), pg_temp.id('proveedor'), 'COT-543-4', 'Pernos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 3, 'precio', 33.335)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select test.afirmar(
  (select (m.subtotal, m.igv, m.total) = (100.01, 18.00, 118.01) from public.montos_de_compras(array[pg_temp.id('oc4')]) m)
  and (select m.total = s.subtotal + round(s.subtotal * 0.18, 2)
         from public.montos_de_compras(array[pg_temp.id('oc4')]) m,
              (select sum(round(d.cantidad::numeric * d.precio_unitario, 2)) as subtotal
                 from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc4')) s),
  'la OC escrita sin IGV da lo mismo que la cuenta de antes: 100.01 + 18.00 = 118.01');

-- Sin factura no hay IGV que separar: aunque el envío diga «con IGV», el precio es el final.
select public.emitir_compra_directa(pg_temp.id('oc3'), pg_temp.id('proveedor'), 'COT-543-3', 'Planchas con boleta para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 2, 'precio', 59, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', false, 'PLANTA');
select public.emitir_compra_directa(pg_temp.id('oc3'), pg_temp.id('proveedor'), 'COT-543-3', 'Planchas con boleta para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 2, 'precio', 59, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', false, 'PLANTA');
select test.afirmar(
  (select d.precio_con_igv is null and d.precio_unitario = 59
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc3', 'plancha'))
  and (select (m.subtotal, m.igv, m.total) = (118.00, 0.00, 118.00) from public.montos_de_compras(array[pg_temp.id('oc3')]) m),
  'sin factura el precio es el final: 2 × 59.00 = 118.00, sin IGV aparte, y su reintento se reconoce');

-- Las tres que siguen su camino: al almacén, anulada y rechazada.
select public.emitir_compra_directa(pg_temp.id(k), pg_temp.id('proveedor'), 'COT-543-' || k, 'Planchas para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', 25, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA')
  from unnest(array['oc2', 'oc7', 'oc8']) k;
reset role;
set constraints all immediate;
set constraints all deferred;

select test.afirmar((select c.monto_pen = 187.57 from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc1')),
  format('la aprobación sigue mirando el monto sin IGV: 148.305… + 30.370… + 8.898… = 187.57 (dice %s)',
         (select c.monto_pen from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc1'))));
select test.afirmar(public.total_orden_compra(pg_temp.id('oc1')) = 221.34 and public.total_orden_compra(pg_temp.id('oc4')) = 118.01
                    and public.total_orden_compra(gen_random_uuid()) is null,
  'el total que usan Tesorería y Contabilidad es el mismo de la pantalla, y no existe para una compra que no existe');

-- ============================================ 2. Quien no compra no pone precios ni ve los montos
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format($q$select public.emitir_compra_directa('%s', '%s', 'COT-543-A', 'Pernos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', '%s', 'cantidad', 1, 'precio', 1, 'con_igv', true)),
  '%s', 'CONTADO', 0, 'PEN', true, 'PLANTA')$q$, pg_temp.id('oc9'), pg_temp.id('proveedor'), pg_temp.id('perno'), pg_temp.hoy() + 3),
  'Almacén no emite órdenes de compra', 'permiso');
select test.debe_fallar(format($q$select public.fijar_precio_compra_material('%s', 59, true)$q$, pg_temp.linea('oc5', 'disco')),
  'Almacén no le pone precio a la línea de una compra', 'permiso');
select test.debe_fallar(format($q$select public.valorizar_material('%s', '%s', 11.80, 'PEN', 'Proforma', true)$q$,
  pg_temp.id('val3'), pg_temp.id('disco')),
  'Almacén no valoriza el almacén', 'permiso');
reset role;
select pg_temp.como('vendedor');
set local role authenticated;
select test.afirmar((select count(*) from public.montos_de_compras(array[pg_temp.id('oc1'), pg_temp.id('oc4')])) = 0,
  'Ventas no ve las compras y tampoco recibe sus montos');
reset role;

-- ============================================ 3. Logística corrige: el precio, la cantidad y el comprobante
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc1', 'c1');
select public.corregir_orden_compra(pg_temp.id('c1'), pg_temp.id('oc1'),
  'El proveedor cotizó el perno a 11.95 con IGV en su proforma', current_setting('prueba.oc1') || '/' || current_setting('prueba.c1') || '.pdf',
  'proforma.pdf', format('{"lineas": [{"detalle_id": "%s", "precio_con_igv": "11.95"}]}', pg_temp.linea('oc1', 'perno'))::jsonb);
select test.afirmar(
  (select d.precio_con_igv = 11.95 and d.precio_unitario = 10.1271186441
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'perno'))
  and (select (m.subtotal, m.igv, m.total) = (187.59, 33.76, 221.35) from public.montos_de_compras(array[pg_temp.id('oc1')]) m),
  format('el perno pasa a 11.95 con IGV: subtotal 187.59, IGV 33.76, total 221.35 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc1')]) m)));
select test.afirmar(
  (select (a.value ->> 'precio_con_igv') is null and (a.value ->> 'precio_unitario')::numeric = 10.123456789
          and (d.value ->> 'precio_con_igv')::numeric = 11.95 and (d.value ->> 'precio_unitario')::numeric = 10.1271186441
     from public.correcciones k
    cross join lateral jsonb_array_elements(k.antes -> 'lineas') a
    cross join lateral jsonb_array_elements(k.despues -> 'lineas') d
    where k.id = pg_temp.id('c1')
      and a.value ->> 'detalle_id' = pg_temp.linea('oc1', 'perno')::text
      and d.value ->> 'detalle_id' = pg_temp.linea('oc1', 'perno')::text),
  'la corrección guarda el antes y el después con el precio con IGV y el sin IGV');

-- Solo la cantidad: el precio con IGV de la línea se queda como estaba.
select pg_temp.justificante('oc1', 'c2');
select public.corregir_orden_compra(pg_temp.id('c2'), pg_temp.id('oc1'),
  'El proveedor entrega ocho planchas, una más de las pedidas', current_setting('prueba.oc1') || '/' || current_setting('prueba.c2') || '.pdf',
  'proforma.pdf', format('{"lineas": [{"detalle_id": "%s", "cantidad": 8}]}', pg_temp.linea('oc1', 'plancha'))::jsonb);
select test.afirmar(
  (select d.cantidad = 8 and d.precio_con_igv = 25 and d.precio_unitario = 21.1864406780
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'plancha'))
  and (select (m.subtotal, m.igv, m.total) = (208.77, 37.58, 246.35) from public.montos_de_compras(array[pg_temp.id('oc1')]) m),
  format('ocho planchas a 25.00 con IGV: subtotal 208.77, IGV 37.58, total 246.35 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc1')]) m)));

-- Un precio va de una forma o de la otra, y con diez decimales como mucho.
select pg_temp.justificante('oc1', 'c3');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor confirmó otro precio para el disco',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_unitario": 4, "precio_con_igv": 4.72}]}'::jsonb)$q$,
  pg_temp.id('c3'), pg_temp.id('oc1'), pg_temp.id('oc1'), pg_temp.id('c3'), pg_temp.linea('oc1', 'disco')),
  'un precio con IGV y sin IGV a la vez no se acepta, y lo dice', 'no de las dos formas');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor confirmó otro precio para el disco',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_con_igv": "4.12345678901"}]}'::jsonb)$q$,
  pg_temp.id('c3'), pg_temp.id('oc1'), pg_temp.id('oc1'), pg_temp.id('c3'), pg_temp.linea('oc1', 'disco')),
  'un precio con once decimales no se acepta al corregir', 'diez decimales');
-- El precio sin IGV escrito encima deja atrás el precio con IGV de la línea.
select public.corregir_orden_compra(pg_temp.id('c3'), pg_temp.id('oc1'),
  'El proveedor confirmó el disco a 3.56 sin IGV en su proforma', current_setting('prueba.oc1') || '/' || current_setting('prueba.c3') || '.pdf',
  'proforma.pdf', format('{"lineas": [{"detalle_id": "%s", "precio_unitario": 3.56}]}', pg_temp.linea('oc1', 'disco'))::jsonb);
select test.afirmar(
  (select d.precio_con_igv is null and d.precio_unitario = 3.56
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc1', 'disco')),
  'la línea corregida con su precio sin IGV ya no guarda precio con IGV');
-- Vuelve a 4.20 con IGV para la cuenta que sigue.
select pg_temp.justificante('oc1', 'c4');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'Sin justificante subido',
  '%s/%s.pdf', 'proforma.pdf', '{"con_factura": false}'::jsonb)$q$,
  gen_random_uuid(), pg_temp.id('oc1'), pg_temp.id('oc1'), gen_random_uuid()),
  'sin el justificante subido la OC no se corrige');
select public.corregir_orden_compra(pg_temp.id('c4'), pg_temp.id('oc1'),
  'El proveedor entrega boleta y no factura; el disco va a 4.20', current_setting('prueba.oc1') || '/' || current_setting('prueba.c4') || '.pdf',
  'boleta.pdf', format('{"con_factura": false, "lineas": [{"detalle_id": "%s", "precio_con_igv": 4.2}]}', pg_temp.linea('oc1', 'disco'))::jsonb);
select test.afirmar(
  (select count(*) from public.orden_compra_material_detalles d
    where d.orden_compra_id = pg_temp.id('oc1') and d.precio_con_igv is null
      and d.precio_unitario = case d.material_id when pg_temp.id('plancha') then 25 when pg_temp.id('perno') then 11.95 else 4.2 end) = 3
  and (select (m.subtotal, m.igv, m.total) = (246.35, 0.00, 246.35) from public.montos_de_compras(array[pg_temp.id('oc1')]) m),
  format('al pasar a «sin factura» los precios con IGV quedan como precio final y el total no se mueve: 246.35 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc1')]) m)));
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select c.monto_pen = 246.35 from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc1')),
  'la aprobación se vuelve a evaluar con el monto corregido (246.35)');

-- ============================================ 4. El precio que faltaba en una compra de antes
select pg_temp.como('comprador');
set local role authenticated;
select public.fijar_precio_compra_material(pg_temp.linea('oc5', 'plancha'), 59, true);
select public.fijar_precio_compra_material(pg_temp.linea('oc5', 'perno'), '0.123456789'::numeric, false);
select public.fijar_precio_compra_material(pg_temp.linea('oc5', 'disco'), 10.126);   -- la de siempre: sin IGV, a dos decimales
select public.fijar_precio_compra_material(pg_temp.linea('oc6', 'plancha'), 59, true);
select test.afirmar(
  (select d.precio_con_igv = 59 and d.precio_unitario = 50 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc5', 'plancha'))
  and (select d.precio_con_igv is null and d.precio_unitario = 0.123456789 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc5', 'perno'))
  and (select d.precio_con_igv is null and d.precio_unitario = 10.13 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc5', 'disco'))
  and (select d.precio_con_igv is null and d.precio_unitario = 59 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc6', 'plancha')),
  'el precio que faltaba se pone con IGV (59 → 50 sin IGV), sin IGV con sus decimales, o como precio final si la compra es sin factura');
select test.debe_fallar(format($q$select public.fijar_precio_compra_material('%s', 60, true)$q$, pg_temp.linea('oc5', 'plancha')),
  'el precio ya puesto no se pisa por aquí', 'ya está registrado');
--   oc5, con factura: 2 × 59.00 con IGV → 118.00 · base 100.00 · IGV 18.00
--                     3 × 0.123456789 = 0.37 y 1 × 10.13 → base 10.50 · IGV 1.89
select test.afirmar(
  (select (m.subtotal, m.igv, m.total) = (110.50, 19.89, 130.39) from public.montos_de_compras(array[pg_temp.id('oc5')]) m),
  format('la compra de antes con sus precios puestos: subtotal 110.50, IGV 19.89, total 130.39 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc5')]) m)));

-- ============================================ 5. La valorización del almacén
select public.valorizar_material(pg_temp.id('val1'), pg_temp.id('disco'), 11.80, 'PEN', 'Proforma del proveedor', true);
select public.valorizar_material(pg_temp.id('val1'), pg_temp.id('disco'), 11.80, 'PEN', 'Proforma del proveedor', true);
select public.valorizar_material(pg_temp.id('val2'), pg_temp.id('perno'), '0.0012345678'::numeric, 'USD', 'Precio de mercado');
select test.afirmar(
  (select v.precio = 10 and v.precio_con_igv = 11.80 from public.valorizaciones_material v where v.id = pg_temp.id('val1'))
  and (select count(*) from public.valorizaciones_material v where v.material_id = pg_temp.id('disco')) = 1
  and (select v.precio = 0.0012345678 and v.precio_con_igv is null from public.valorizaciones_material v where v.id = pg_temp.id('val2')),
  'Logística valoriza con IGV (11.80 → 10.00 sin IGV, guardando lo escrito) o sin IGV con diez decimales, y su reintento se reconoce');
select test.debe_fallar(format($q$select public.valorizar_material('%s', '%s', 11.80, 'PEN', 'Proforma del proveedor', false)$q$,
  pg_temp.id('val1'), pg_temp.id('disco')),
  'el mismo id con el precio ahora sin IGV no es el mismo envío', 'otros datos');
select test.debe_fallar(format($q$select public.valorizar_material('%s', '%s', '1.12345678901'::numeric, 'PEN', '', false)$q$,
  pg_temp.id('val3'), pg_temp.id('disco')),
  'la valorización tampoco acepta once decimales', 'diez decimales');
reset role;

-- ============================================ 6. El kardex hereda el precio con sus diez decimales
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc2'));
select public.aprobar_compra(pg_temp.id('oc7'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id('oc2'), 25, null);
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_recogida(pg_temp.id('oc2'));
select public.marcar_compra_dejada_almacen(pg_temp.id('oc2'));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.validar_ingresos_compra(pg_temp.id('oc2'),
  (select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', pg_temp.id('mov'), 'cantidad', 7, 'observacion', null))
     from public.ingresos_pendientes_almacen i where i.orden_compra_id = pg_temp.id('oc2')), null);
select test.afirmar(
  (select m.precio_unitario = 21.1864406780 and round(m.cantidad::numeric * m.precio_unitario, 2) = 148.31
     from public.movimientos_materiales m where m.id = pg_temp.id('mov')),
  'el ingreso al almacén lleva el precio sin IGV con sus diez decimales: 7 × 21.1864406780 = 148.31, lo mismo que la OC');
select test.afirmar(
  (select k.precio_unitario = 21.1864406780 from public.v_kardex_almacen k where k.id = pg_temp.id('mov')),
  'el kardex que se rehízo muestra ese precio');
reset role;

-- Lo que tomó el precio de ese ingreso: un despacho a una OT, que lo congela al
-- salir (`identificar_material_movimiento`), y una devolución al proveedor de 1
-- plancha. Se cargan a mano y sin disparadores: no es lo que se prueba aquí.
do $despacho$
declare
  v_cliente uuid := gen_random_uuid(); v_orden uuid := gen_random_uuid(); v_om uuid := gen_random_uuid();
  v_req uuid := gen_random_uuid(); v_det uuid := gen_random_uuid();
begin
  perform set_config('prueba.despacho', gen_random_uuid()::text, true);
  perform set_config('prueba.devolucion', gen_random_uuid()::text, true);
  perform set_config('prueba.mov_perno', gen_random_uuid()::text, true);
  perform set_config('prueba.vuelve_del_taller', gen_random_uuid()::text, true);
  set local session_replication_role = replica;
  -- Y una segunda línea ya recibida, escrita sin IGV: 3 pernos × 10.00 (con
  -- factura cobra 35.40). Copia la línea y el ingreso de la plancha.
  insert into public.orden_compra_material_detalles
  select (jsonb_populate_record(d, jsonb_build_object('id', gen_random_uuid(), 'material_id', pg_temp.id('perno'),
                                                      'cantidad', 3, 'precio_unitario', 10, 'precio_con_igv', null))).*
    from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc2', 'plancha');
  insert into public.movimientos_materiales
  select (jsonb_populate_record(m, jsonb_build_object('id', pg_temp.id('mov_perno'), 'material_id', pg_temp.id('perno'),
                                                      'orden_compra_detalle_id', pg_temp.linea('oc2', 'perno'),
                                                      'cantidad', 3, 'precio_unitario', 10))).*
    from public.movimientos_materiales m where m.id = pg_temp.id('mov');
  -- Gerencia la aprobó con las dos líneas: 148.31 + 30.00 sin IGV.
  update public.ordenes_compra_materiales set monto_pen = 178.31, monto_aprobado_pen = 178.31 where id = pg_temp.id('oc2');
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social) values (v_cliente, 'RUC', '20990000543', 'QA 543');
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  select v_orden, '9543-2099', v_cliente, s.id, 'FABRICACION', 'NORMAL', 'Orden QA 543', 'EN_PROCESO' from public.sedes s order by s.nombre limit 1;
  insert into public.ot_materiales (id, orden_id, material_id, cantidad, area_destino) values (v_om, v_orden, pg_temp.id('plancha'), 2, 'MTZ');
  insert into public.requerimientos_materiales (id, orden_id, area_destino, solicitado_por) values (v_req, v_orden, 'MTZ', pg_temp.id('almacenero'));
  insert into public.requerimiento_material_detalles (id, requerimiento_id, ot_material_id, cantidad_solicitada, aprobacion_diseno, decision_almacen)
  values (v_det, v_req, v_om, 2, 'APROBADO', 'STOCK');
  insert into public.movimientos_materiales (id, tipo, requerimiento_detalle_id, cantidad, responsable_id, registrado_por, registrado_en,
                                             material_id, origen, cantidad_de_stock, precio_unitario, moneda, documento_referencia, codigo_unidad)
  values (pg_temp.id('despacho'), 'DESPACHO', v_det, 2, pg_temp.id('almacenero'), pg_temp.id('almacenero'), now(),
          pg_temp.id('plancha'), 'COMPRA', 0, 21.1864406780, 'PEN', 'VS-QA-543', 'QA-543');
  insert into public.movimientos_materiales (id, tipo, orden_compra_detalle_id, cantidad, registrado_por, registrado_en, material_id, origen,
                                             precio_unitario, moneda, documento_referencia, devuelve_ingreso, se_repone, motivo_devolucion)
  values (pg_temp.id('devolucion'), 'DEVOLUCION_PROVEEDOR', pg_temp.linea('oc2', 'plancha'), 1, pg_temp.id('almacenero'), now(),
          pg_temp.id('plancha'), 'DEVOLUCION_PROVEEDOR', 21.1864406780, 'PEN', 'GR-QA-543', pg_temp.id('mov'), false, 'Llegó con una esquina doblada');
  -- El taller devuelve 1 plancha de ese despacho, un rato después, con su precio.
  insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, registrado_en, material_id, origen,
                                             documento_referencia, cantidad_de_stock, precio_unitario, moneda, devolucion_de)
  values (pg_temp.id('vuelve_del_taller'), 'INGRESO', 1, pg_temp.id('almacenero'), now() + interval '1 minute', pg_temp.id('plancha'),
          'DEVOLUCION', 'DEV-QA-543', 0, 21.1864406780, 'PEN', pg_temp.id('despacho'));
  set local session_replication_role = origin;
end $despacho$;

select test.afirmar(
  (select m.total = 210.40 from public.montos_de_compras(array[pg_temp.id('oc2')]) m),
  'con factura la OC cobra 7 × 25.00 + 3 × 10.00 + IGV 5.40 = 210.40');

-- Lo recibido quedó en el kardex con su precio sin IGV (21.1864406780 y
-- 10.00). Si el proveedor entrega boleta, el IGV ya no se recupera: es costo.
-- La OC pasa a «sin factura», cada línea recibida queda con lo que se paga con
-- IGV como precio final (25.00 y 11.80) y su ingreso al almacén pasa al mismo
-- precio (migración 20261203520000). El total no cambia.
select set_config('prueba.c9', gen_random_uuid()::text, true);
select set_config('prueba.c10', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc2', 'c9');
select public.corregir_orden_compra(pg_temp.id('c9'), pg_temp.id('oc2'), 'El proveedor entrega boleta y no factura',
  current_setting('prueba.oc2') || '/' || current_setting('prueba.c9') || '.pdf', 'boleta.pdf', '{"con_factura": false}'::jsonb);
select test.afirmar(
  (select bool_and(not c.con_factura and d.precio_con_igv is null)
          and bool_and(d.precio_unitario = case when d.material_id = pg_temp.id('plancha') then 25 else 11.80 end)
          and count(*) = 2
     from public.orden_compra_material_detalles d join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    where d.orden_compra_id = pg_temp.id('oc2')),
  'la OC recibida pasa a «sin factura»: la plancha queda en 25.00 y el perno escrito sin IGV en 11.80, lo que se paga');
select test.afirmar(
  (select m.subtotal = 210.40 and m.igv = 0 and m.total = 210.40
     from public.montos_de_compras(array[pg_temp.id('oc2')]) m),
  'el total de la OC no cambia: 7 × 25.00 + 3 × 11.80 = 210.40, ahora sin IGV aparte; Tesorería paga lo que cobra la boleta');
reset role;
-- La aprobación se decide en un disparador diferido: se fuerza aquí para verla.
set constraints all immediate;
select test.afirmar(
  (select c.aprobacion = 'APROBADA' and c.monto_pen = 210.40 and c.monto_aprobado_pen >= c.monto_pen
     from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc2')),
  format('lo que se paga no sube, así que la OC sigue aprobada y no vuelve a Gerencia (dice %s)',
    (select row(c.aprobacion, c.monto_pen, c.monto_aprobado_pen)::text from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc2'))));
select test.afirmar(
  (select bool_and(m.precio_unitario = 25) and count(*) = 3
     from public.movimientos_materiales m
    where m.id in (pg_temp.id('despacho'), pg_temp.id('devolucion'), pg_temp.id('vuelve_del_taller'))),
  'el despacho que congeló el precio de ese ingreso, lo que el taller devolvió de él y la devolución al proveedor pasan a 25.00: el costeo de la OT sube a lo que costó');
select test.afirmar(
  exists (select 1 from public.notificaciones n
           where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('tesoreria')
             and (n.titulo like 'Págala sin lo devuelto:%' or n.titulo like 'Pide el reembolso:%')
             and n.cuerpo like 'Lo devuelto vale S/ 25.00 %'),
  'la plancha devuelta sin reposición ya no espera nota de crédito: a Tesorería le llega que no la pague (S/ 25.00, al precio nuevo)');
-- El kardex lo mira Almacén, con su rol.
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar(
  (select m.precio_unitario = 25 from public.movimientos_materiales m where m.id = pg_temp.id('mov'))
  and (select k.precio_unitario = 25 from public.v_kardex_almacen k where k.id = pg_temp.id('mov'))
  and (select m.precio_unitario = 11.80 from public.movimientos_materiales m where m.id = pg_temp.id('mov_perno')),
  'y su ingreso al almacén pasa al mismo precio: el kardex que lee Almacén (v_kardex_almacen) lo da en 25.00, y el perno en 11.80');
reset role;
select test.afirmar(
  (select p.precio = 25 from public.precio_de_salida(pg_temp.id('plancha'), now()) p),
  'la salida que no congeló su precio toma 25.00 del ingreso: el costeo sube a lo que costó');

-- «Corregir» traba las líneas que entraron: Logística, que no lee el kardex,
-- sabe cuáles son; Almacén no corrige compras y no lo pregunta por aquí.
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(
  (select count(*) = 2 and bool_and(x.detalle_id in (pg_temp.linea('oc2', 'plancha'), pg_temp.linea('oc2', 'perno')))
     from public.lineas_de_la_compra_que_entraron(pg_temp.id('oc2')) x)
  and not exists (select 1 from public.movimientos_materiales m where m.id = pg_temp.id('mov')),
  'Logística sabe qué líneas entraron al almacén (las dos de la OC) sin leer el kardex');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format($q$select * from public.lineas_de_la_compra_que_entraron('%s')$q$, pg_temp.id('oc2')),
  'quien no corrige compras no lo pregunta', 'compras.crear');
reset role;

-- Y de vuelta: el clic equivocado, o el proveedor que al final sí factura. Lo
-- que se pagaba pasa a ser el precio con IGV y el kardex vuelve al sin IGV; el
-- total sigue en 210.40 (antes subía un 18 % y no había cómo deshacerlo).
-- Como en producción: la aprobación se decide al final, en el disparador diferido.
set constraints all deferred;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc2', 'c10');
select public.corregir_orden_compra(pg_temp.id('c10'), pg_temp.id('oc2'), 'El proveedor al final sí entrega factura',
  current_setting('prueba.oc2') || '/' || current_setting('prueba.c10') || '.pdf', 'factura.pdf', '{"con_factura": true}'::jsonb);
select test.afirmar(
  (select bool_and(c.con_factura)
          and bool_and((d.precio_con_igv, d.precio_unitario) = case when d.material_id = pg_temp.id('plancha')
                                                                    then (25::numeric, 21.1864406780::numeric)
                                                                    else (11.80::numeric, 10::numeric) end)
     from public.orden_compra_material_detalles d join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    where d.orden_compra_id = pg_temp.id('oc2')),
  'de vuelta con factura, lo que se pagaba es el precio con IGV: 25.00 (21.1864406780 sin IGV) y 11.80 (10.00)');
select test.afirmar(
  (select m.total = 210.40 from public.montos_de_compras(array[pg_temp.id('oc2')]) m),
  'y el total sigue en 210.40');
reset role;
set constraints all immediate;
select test.afirmar(
  (select bool_and(m.precio_unitario = case when m.id = pg_temp.id('mov_perno') then 10 else 21.1864406780 end) and count(*) = 5
     from public.movimientos_materiales m
    where m.id in (pg_temp.id('mov'), pg_temp.id('mov_perno'), pg_temp.id('despacho'), pg_temp.id('devolucion'),
                   pg_temp.id('vuelve_del_taller')))
  and (select c.aprobacion = 'APROBADA' from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc2')),
  'el ingreso, el despacho y la devolución vuelven al precio sin IGV, y la OC sigue aprobada');
select test.afirmar(
  (select c.monto_aprobado_pen = 178.31 and c.monto_pen = 178.31 from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc2')),
  format('la ida y vuelta deja el monto aprobado donde estaba, 178.31: no se puede subir lo aprobado yendo y viniendo (dice %s)',
    (select row(c.monto_pen, c.monto_aprobado_pen)::text from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc2'))));
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select x.importe = 21.19 from public.devoluciones_sin_nota_credito() x where x.devolucion_id = pg_temp.id('devolucion')),
  'con factura, la plancha devuelta vuelve a esperar su nota de crédito, por 21.19 sin IGV');
reset role;

-- Los avisos de lo devuelto no se multiplican: con cada cambio de lado, el que
-- no se leyó queda leído y llega el nuevo al que le toca. Antes, tras dos idas
-- y vueltas Tesorería tenía «págale sin eso» y Contabilidad «espera la nota de
-- crédito» por la misma plancha, y lo devuelto se podía descontar dos veces.
select test.afirmar(
  not exists (select 1 from public.notificaciones n
               where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('tesoreria') and n.leida_en is null
                 and (n.titulo like 'Págala sin lo devuelto:%' or n.titulo like 'Pide el reembolso:%'))
  and exists (select 1 from public.notificaciones n
               where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('tesoreria') and n.leida_en is not null
                 and (n.titulo like 'Págala sin lo devuelto:%' or n.titulo like 'Pide el reembolso:%')),
  'de vuelta con factura, el aviso a Tesorería de no pagar lo devuelto queda leído, en su historial');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones n
    where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('contabilidad') and n.leida_en is null
      and n.titulo like 'Espera la nota de crédito:%'),
  'y a Contabilidad le llega uno: que espere la nota de crédito');
set constraints all deferred;
select set_config('prueba.c12', gen_random_uuid()::text, true);
select set_config('prueba.c13', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc2', 'c12');
select public.corregir_orden_compra(pg_temp.id('c12'), pg_temp.id('oc2'), 'El proveedor entrega boleta y no factura',
  current_setting('prueba.oc2') || '/' || current_setting('prueba.c12') || '.pdf', 'boleta.pdf', '{"con_factura": false}'::jsonb);
select pg_temp.justificante('oc2', 'c13');
select public.corregir_orden_compra(pg_temp.id('c13'), pg_temp.id('oc2'), 'El proveedor al final sí entrega factura',
  current_setting('prueba.oc2') || '/' || current_setting('prueba.c13') || '.pdf', 'factura.pdf', '{"con_factura": true}'::jsonb);
reset role;
set constraints all immediate;
select test.afirmar(
  not exists (select 1 from public.notificaciones n
               where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('tesoreria') and n.leida_en is null
                 and (n.titulo like 'Págala sin lo devuelto:%' or n.titulo like 'Pide el reembolso:%'))
  and (select count(*) = 1 from public.notificaciones n
        where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('contabilidad') and n.leida_en is null
          and n.titulo like 'Espera la nota de crédito:%'),
  format('tras otra ida y vuelta queda un solo aviso sin leer, el de Contabilidad, y ninguno a Tesorería (Tesorería %s, Contabilidad %s)',
    (select count(*) from public.notificaciones n where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('tesoreria') and n.leida_en is null),
    (select count(*) from public.notificaciones n where n.origen_id = pg_temp.id('oc2') and n.usuario_id = pg_temp.id('contabilidad') and n.leida_en is null)));

-- Con la factura ya registrada por Contabilidad la OC no pasa a boleta: la
-- factura sigue registrada y su IGV se recupera. Contabilidad la registra con
-- su propio PDF, sin anexo en la OC (así entraba antes: la traba de
-- `corregir_orden_compra` solo miraba el anexo), y la misma factura cubre otra
-- OC, la oc11: tampoco pasa.
select set_config('prueba.oc11', gen_random_uuid()::text, true);
select set_config('prueba.adq', gen_random_uuid()::text, true);
select set_config('prueba.c14', gen_random_uuid()::text, true);
select set_config('prueba.c15', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc11'), pg_temp.id('proveedor'), 'COT-543-oc11', 'Planchas para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 2, 'precio', 25, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select test.afirmar(public.factura_de_la_compra_en_contabilidad(pg_temp.id('oc2')) is null,
  'sin factura registrada, «Corregir» no traba el comprobante');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc11'));
reset role;
select set_config('prueba.total_adq',
  (public.total_orden_compra(pg_temp.id('oc2')) + public.total_orden_compra(pg_temp.id('oc11')))::text, true);
select pg_temp.como('contabilidad');
set local role authenticated;
insert into public.adquisiciones (id, tipo, proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id)
values (pg_temp.id('adq'), 'FACTURA_COMPRA', 'PROVEEDOR DE PRUEBA 543', 'F543-1001', pg_temp.hoy(), pg_temp.hoy(), 'PEN',
        current_setting('prueba.total_adq')::numeric, 'CONTADO', pg_temp.id('oc2'));
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values (pg_temp.id('adq'), pg_temp.id('oc11'));
reset role;
-- Todavía en borrador (así queda si el PDF no sube) ya cuenta: al completarlo
-- quedaría registrada sobre una OC sin factura, con el IGV como costo.
select set_config('prueba.c16', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(public.factura_de_la_compra_en_contabilidad(pg_temp.id('oc2')) = 'F543-1001',
  'con la factura de Contabilidad en borrador, «Corregir» ya traba el comprobante');
select pg_temp.justificante('oc2', 'c16');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor entrega boleta y no factura', '%s', 'boleta.pdf', '{"con_factura": false}'::jsonb)$q$,
    pg_temp.id('c16'), pg_temp.id('oc2'), current_setting('prueba.oc2') || '/' || current_setting('prueba.c16') || '.pdf'),
  'y la OC no pasa a boleta con la factura en borrador', 'Contabilidad ya tiene la factura F543-1001');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('comprobantes-financieros', 'adquisiciones/' || current_setting('prueba.adq') || '/comprobante.pdf', current_setting('prueba.contabilidad'),
        '{"mimetype": "application/pdf", "size": 3072}');
update public.adquisiciones set ruta_storage = 'adquisiciones/' || current_setting('prueba.adq') || '/comprobante.pdf', estado = 'REGISTRADA'
 where id = pg_temp.id('adq');
reset role;
select test.afirmar(public.compra_con_factura_registrada(pg_temp.id('oc2')) and public.compra_con_factura_registrada(pg_temp.id('oc11')),
  'la factura de Contabilidad quedó registrada para las dos OC');
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(public.factura_de_la_compra_en_contabilidad(pg_temp.id('oc2')) = 'F543-1001'
                    and public.factura_de_la_compra_en_contabilidad(pg_temp.id('oc11')) = 'F543-1001',
  'Logística sabe que las dos tienen su factura registrada, para trabar «Sin factura» en «Corregir»');
select pg_temp.justificante('oc2', 'c14');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor entrega boleta y no factura', '%s', 'boleta.pdf', '{"con_factura": false}'::jsonb)$q$,
    pg_temp.id('c14'), pg_temp.id('oc2'), current_setting('prueba.oc2') || '/' || current_setting('prueba.c14') || '.pdf'),
  'la OC con su factura registrada en Adquisiciones no pasa a boleta', 'Contabilidad ya tiene la factura F543-1001');
select pg_temp.justificante('oc11', 'c15');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor entrega boleta y no factura', '%s', 'boleta.pdf', '{"con_factura": false}'::jsonb)$q$,
    pg_temp.id('c15'), pg_temp.id('oc11'), current_setting('prueba.oc11') || '/' || current_setting('prueba.c15') || '.pdf'),
  'ni la otra OC que cubre la misma factura', 'Contabilidad ya tiene la factura F543-1001');
reset role;
select test.afirmar(
  (select bool_and(c.con_factura) from public.ordenes_compra_materiales c where c.id in (pg_temp.id('oc2'), pg_temp.id('oc11')))
  and (select m.precio_unitario = 21.1864406780 from public.movimientos_materiales m where m.id = pg_temp.id('mov')),
  'las dos siguen con factura y el kardex con el precio sin IGV');
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format($q$select public.factura_de_la_compra_en_contabilidad('%s')$q$, pg_temp.id('oc2')),
  'quien no corrige compras no pregunta por la factura', 'compras.crear');
reset role;

-- Lo que todavía no entró no se lleva la aprobación: una OC aprobada sin nada
-- en el almacén que pasa a boleta sube su monto sin IGV (7 × 25.00 en vez de
-- 7 × 21.19) y vuelve a Gerencia, como siempre.
select set_config('prueba.oc10', gen_random_uuid()::text, true);
select set_config('prueba.c11', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc10'), pg_temp.id('proveedor'), 'COT-543-oc10', 'Planchas para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', 25, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc10'));
reset role;
set constraints all deferred;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc10', 'c11');
select public.corregir_orden_compra(pg_temp.id('c11'), pg_temp.id('oc10'), 'El proveedor entrega boleta y no factura',
  current_setting('prueba.oc10') || '/' || current_setting('prueba.c11') || '.pdf', 'boleta.pdf', '{"con_factura": false}'::jsonb);
reset role;
set constraints all immediate;
select test.afirmar(
  (select c.aprobacion = 'POR_APROBAR' and c.monto_pen = 175.00 and c.monto_aprobado_pen = 148.31
     from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc10')),
  format('la OC aprobada que no recibió nada y pasa a boleta vuelve a Gerencia: lo aprobado no sube solo (dice %s)',
    (select row(c.aprobacion, c.monto_pen, c.monto_aprobado_pen)::text from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc10'))));

-- ============================================ 7. La anulada y la rechazada guardan sus líneas como estaban
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc7'), 'El proveedor ya no tiene stock de las planchas');
select public.rechazar_compra(pg_temp.id('oc8'), 'No se compra este mes, hay stock en planta');
select test.afirmar(
  (select (c.lineas_anuladas #>> '{0,precio_con_igv}')::numeric = 25 and (c.lineas_anuladas #>> '{0,precio_unitario}')::numeric = 21.1864406780
          and c.aprobacion = 'ANULADA'
     from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc7'))
  and (select (c.lineas_rechazadas #>> '{0,precio_con_igv}')::numeric = 25 and c.aprobacion = 'RECHAZADA'
         from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc8'))
  and (select count(*) from public.orden_compra_material_detalles d where d.orden_compra_id in (pg_temp.id('oc7'), pg_temp.id('oc8'))) = 0,
  'la OC anulada y la rechazada guardan en su foto el precio con IGV de cada línea');
select test.afirmar(
  (select (m.subtotal, m.igv, m.total) = (0.00, 0.00, 0.00) from public.montos_de_compras(array[pg_temp.id('oc7')]) m),
  'la OC anulada ya no tiene líneas: sus montos vivos son cero y su total sale de la foto');
reset role;

-- ============================================ 8. La OC que Logística arma desde los materiales de una OT
--   Con factura:  4 × 29.50 con IGV → cobra 118.00 · base 100.00 · IGV 18.00
--                 (el precio sin IGV es 29.50 ÷ 1.18 = 25 exacto)
--   Sin factura:  2 × 29.50 marcado «con IGV» → el precio es el final: 59.00
-- El armazón (la OT y su línea derivada a compra) se arma como dueño y sin
-- sesión, como en el check 329: no es lo que se prueba.
do $$
declare v_ot uuid; v_req uuid; v_om uuid; v_det uuid;
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  insert into public.ordenes_trabajo (cliente_id, abierta_en_taller, sede_id, descripcion)
  values (null, true, (select id from public.sedes order by creado_en limit 1), 'Prueba del precio con IGV · check 543')
  returning id into v_ot;
  insert into public.requerimientos_materiales (orden_id, area_destino, solicitado_por)
  values (v_ot, 'PRD', pg_temp.id('comprador')) returning id into v_req;
  insert into public.ot_materiales (orden_id, material_id, cantidad, area_destino)
  values (v_ot, pg_temp.id('plancha'), 10, 'PRD') returning id into v_om;
  insert into public.requerimiento_material_detalles
    (requerimiento_id, ot_material_id, cantidad_solicitada, aprobacion_diseno, decision_almacen, cantidad_stock)
  values (v_req, v_om, 10, 'APROBADO', 'COMPRA', 0) returning id into v_det;
  update public.requerimiento_material_detalles
     set aprobacion_diseno = 'APROBADO', decision_almacen = 'COMPRA', cantidad_stock = 0
   where id = v_det;
  perform set_config('prueba.det', v_det::text, true);
  perform set_config('prueba.oc10', gen_random_uuid()::text, true);
  perform set_config('prueba.oc11', gen_random_uuid()::text, true);
end $$;

select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_agrupada(pg_temp.id('oc10'), pg_temp.id('proveedor'), 'COT-543-OT',
  jsonb_build_array(jsonb_build_object('id', current_setting('prueba.det'), 'cantidad', 4, 'precio', 29.50, 'con_igv', true)),
  null, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select test.afirmar(
  public.emitir_compra_agrupada(pg_temp.id('oc10'), pg_temp.id('proveedor'), 'COT-543-OT',
    jsonb_build_array(jsonb_build_object('id', current_setting('prueba.det'), 'cantidad', 4, 'precio', 29.5, 'con_igv', true)),
    null, 'CONTADO', 0, 'PEN', true, 'PLANTA') = pg_temp.id('oc10')
  and (select count(*) from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc10')) = 1,
  'el reintento de la OC de la OT con el mismo precio con IGV se reconoce y no duplica la línea');
select test.afirmar(
  (select d.precio_con_igv = 29.50 and d.precio_unitario = 25
     from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc10'))
  and (select (m.subtotal, m.igv, m.total) = (100.00, 18.00, 118.00) from public.montos_de_compras(array[pg_temp.id('oc10')]) m),
  format('la OC de la OT con el precio con IGV: 4 × 29.50 = 118.00, base 100.00, IGV 18.00 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc10')]) m)));
select test.debe_fallar(format($q$select public.emitir_compra_agrupada('%s', '%s', 'COT-543-OT',
    jsonb_build_array(jsonb_build_object('id', '%s', 'cantidad', 4, 'precio', 29.50)),
    null, 'CONTADO', 0, 'PEN', true, 'PLANTA')$q$, pg_temp.id('oc10'), pg_temp.id('proveedor'), current_setting('prueba.det')),
  'el mismo envío con el precio ahora sin IGV ya no es el mismo: no se guarda encima', 'ya quedó registrada');
select test.debe_fallar(format($q$select public.emitir_compra_agrupada('%s', '%s', 'COT-543-OT3',
    jsonb_build_array(jsonb_build_object('id', '%s', 'cantidad', 1, 'precio', '1.12345678901'::numeric)),
    null, 'CONTADO', 0, 'PEN', true, 'PLANTA')$q$, gen_random_uuid(), pg_temp.id('proveedor'), current_setting('prueba.det')),
  'la OC de la OT tampoco acepta once decimales', 'diez decimales');

select public.emitir_compra_agrupada(pg_temp.id('oc11'), pg_temp.id('proveedor'), 'COT-543-OT2',
  jsonb_build_array(jsonb_build_object('id', current_setting('prueba.det'), 'cantidad', 2, 'precio', 29.50, 'con_igv', true)),
  null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
select test.afirmar(
  public.emitir_compra_agrupada(pg_temp.id('oc11'), pg_temp.id('proveedor'), 'COT-543-OT2',
    jsonb_build_array(jsonb_build_object('id', current_setting('prueba.det'), 'cantidad', 2, 'precio', 29.50, 'con_igv', true)),
    null, 'CONTADO', 0, 'PEN', false, 'PLANTA') = pg_temp.id('oc11')
  and (select d.precio_con_igv is null and d.precio_unitario = 29.50
         from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc11'))
  and (select (m.subtotal, m.igv, m.total) = (59.00, 0.00, 59.00) from public.montos_de_compras(array[pg_temp.id('oc11')]) m),
  format('sin factura, la OC de la OT guarda el precio como final aunque llegue marcado con IGV, y su reintento se reconoce (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc11')]) m)));
set constraints all immediate;
reset role;

-- ============================================ 9. Con un pago de Tesorería, el total de la OC no sube ni un céntimo
--   oc12, con factura: 7 × 25.00 con IGV → 175.00. Tesorería le pagó S/ 100.00 a cuenta.
--   · a 25.001 con IGV: 7 × 25.001 = 175.007 → 175.01. Sube un céntimo: no entra.
--     Su importe sin IGV no se mueve (7 × 21.1872881356 = 148.31, como antes):
--     mirando solo ese importe, la guarda lo dejaba pasar.
--   · a 21.19 sin IGV: 148.33 + IGV 26.70 = 175.03. Sube: no entra.
--   · a 14.28 con IGV: 7 × 14.28 = 99.96. Baja de los S/ 100.00 pagados: no entra.
--   · a 24.999 con IGV: 7 × 24.999 = 174.993 → 174.99. Baja, y no de lo pagado: entra.
-- El pago es armazón y se pone como dueño: registrarlo por su función pide la
-- caja del día y su constancia, que es lo que prueba el check 421. Por la
-- pantalla Tesorería solo paga OC sin factura, y con un pago vigente la OC ya
-- no cambia de comprobante; la guarda igual vale para la que tenga factura.
select set_config('prueba.oc12', gen_random_uuid()::text, true), set_config('prueba.c12', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc12'), pg_temp.id('proveedor'), 'COT-543-12', 'Planchas para el almacén, con pago a cuenta',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', 25, 'con_igv', true)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
reset role;
set constraints all immediate;
set constraints all deferred;
insert into public.pagos_orden_compra (orden_compra_id, fecha_pago, moneda, monto, cancela, registrado_por, pagado_fuera)
values (pg_temp.id('oc12'), pg_temp.hoy(), 'PEN', 100.00, false, pg_temp.id('gerente'), 'Pago a cuenta de la prueba 543');
select test.afirmar(public.total_orden_compra(pg_temp.id('oc12')) = 175.00, 'la OC con su pago a cuenta suma 175.00');

select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc12', 'c12');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor subió un milésimo el precio de la plancha',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_con_igv": "25.001"}]}'::jsonb)$q$,
  pg_temp.id('c12'), pg_temp.id('oc12'), pg_temp.id('oc12'), pg_temp.id('c12'), pg_temp.linea('oc12', 'plancha')),
  'con un pago vigente, el total no sube ni un céntimo: 175.00 no pasa a 175.01 aunque el importe sin IGV sea el mismo',
  'su total puede bajar, pero no subir');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor cotizó la plancha a 21.19 sin IGV',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_unitario": "21.19"}]}'::jsonb)$q$,
  pg_temp.id('c12'), pg_temp.id('oc12'), pg_temp.id('oc12'), pg_temp.id('c12'), pg_temp.linea('oc12', 'plancha')),
  'ni al pasar la línea a su precio sin IGV redondeado: 148.33 + 26.70 = 175.03',
  'su total puede bajar, pero no subir');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor rebajó la plancha a 14.28 con IGV',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_con_igv": "14.28"}]}'::jsonb)$q$,
  pg_temp.id('c12'), pg_temp.id('oc12'), pg_temp.id('oc12'), pg_temp.id('c12'), pg_temp.linea('oc12', 'plancha')),
  'y no baja de lo pagado: 7 × 14.28 = 99.96 con S/ 100.00 pagados',
  'Tesorería ya le pagó S/ 100.00 a la');
select public.corregir_orden_compra(pg_temp.id('c12'), pg_temp.id('oc12'),
  'El proveedor rebajó un milésimo el precio de la plancha', current_setting('prueba.oc12') || '/' || current_setting('prueba.c12') || '.pdf',
  'proforma.pdf', format('{"lineas": [{"detalle_id": "%s", "precio_con_igv": "24.999"}]}', pg_temp.linea('oc12', 'plancha'))::jsonb);
select test.afirmar(
  (select d.precio_con_igv = 24.999 and d.precio_unitario = 21.1855932203
     from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc12', 'plancha'))
  and (select (m.subtotal, m.igv, m.total) = (148.30, 26.69, 174.99) from public.montos_de_compras(array[pg_temp.id('oc12')]) m),
  format('lo que baja sin pasar de lo pagado sí entra: 7 × 24.999 con IGV = 174.99 (dice %s)',
         (select row(m.subtotal, m.igv, m.total)::text from public.montos_de_compras(array[pg_temp.id('oc12')]) m)));

-- Sin líneas con IGV la guarda compara el total entero, con su IGV. Antes restaba
-- el importe sin IGV de la línea al total con IGV y dejaba bajar de lo pagado:
--   oc14, con factura: 1 × 100.00 sin IGV → 100.00 + 18.00 = 118.00, con S/ 100.00 pagados.
--   · a 84.00: 84.00 + 15.12 = 99.12, menos de lo pagado: no entra (antes 118 − 100 + 84 = 102, y pasaba).
--   · a 85.00: 85.00 + 15.30 = 100.30: entra.
select set_config('prueba.oc14', gen_random_uuid()::text, true), set_config('prueba.c14', gen_random_uuid()::text, true);
select public.emitir_compra_directa(pg_temp.id('oc14'), pg_temp.id('proveedor'), 'COT-543-14', 'Pernos para el almacén, con pago a cuenta',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 1, 'precio', 100)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
reset role;
set constraints all immediate;
set constraints all deferred;
insert into public.pagos_orden_compra (orden_compra_id, fecha_pago, moneda, monto, cancela, registrado_por, pagado_fuera)
values (pg_temp.id('oc14'), pg_temp.hoy(), 'PEN', 100.00, false, pg_temp.id('gerente'), 'Pago a cuenta de la prueba 543');
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.justificante('oc14', 'c14');
select test.debe_fallar(format($q$select public.corregir_orden_compra('%s', '%s', 'El proveedor rebajó el perno a 84',
  '%s/%s.pdf', 'proforma.pdf', '{"lineas": [{"detalle_id": "%s", "precio_unitario": "84"}]}'::jsonb)$q$,
  pg_temp.id('c14'), pg_temp.id('oc14'), pg_temp.id('oc14'), pg_temp.id('c14'), pg_temp.linea('oc14', 'perno')),
  'sin líneas con IGV tampoco baja de lo pagado: 84.00 + IGV = 99.12 con S/ 100.00 pagados',
  'Tesorería ya le pagó S/ 100.00 a la');
select public.corregir_orden_compra(pg_temp.id('c14'), pg_temp.id('oc14'),
  'El proveedor rebajó el perno a 85', current_setting('prueba.oc14') || '/' || current_setting('prueba.c14') || '.pdf',
  'proforma.pdf', format('{"lineas": [{"detalle_id": "%s", "precio_unitario": "85"}]}', pg_temp.linea('oc14', 'perno'))::jsonb);
select test.afirmar((select m.total = 100.30 from public.montos_de_compras(array[pg_temp.id('oc14')]) m),
  'y lo que baja sin pasar de lo pagado entra: 85.00 + 15.30 = 100.30');

-- ============================================ 10. Una OC con un monto enorme no tumba la lista de todas
--   1000 × 900 000 000.00 sin IGV → subtotal 900 000 000 000.00 · IGV 162 000 000 000.00
--   · total 1 062 000 000 000.00, que pasa de doce cifras enteras. Un cero de más
--   al escribir bastaba para que la cuenta de todas las OC diera error.
select set_config('prueba.oc13', gen_random_uuid()::text, true);
select public.emitir_compra_directa(pg_temp.id('oc13'), pg_temp.id('proveedor'), 'COT-543-13', 'Pernos para el almacén, con un precio mal escrito',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 1000, 'precio', 900000000)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select test.afirmar(
  (select count(*) = 2
          and bool_or(m.compra = pg_temp.id('oc13')
                      and (m.subtotal, m.igv, m.total) = (900000000000.00, 162000000000.00, 1062000000000.00))
          and bool_or(m.compra = pg_temp.id('oc4') and m.total = 118.01)
     from public.montos_de_compras(array[pg_temp.id('oc13'), pg_temp.id('oc4')]) m),
  'la OC con un total de más de doce cifras da su monto, y las demás siguen dando el suyo');
set constraints all immediate;
reset role;

-- ============================================ 11. Tesorería ve lo que va a pagar
--   «Compras a crédito sin comprobante» sumaba cantidad × precio sin IGV:
--   7 × 21.1864406780 = 148.31, cuando la factura de 7 × 25.00 con IGV es de
--   175.00. Ahora el total sale de `montos_de_compras`, el mismo de la OC.
select set_config('prueba.oc15', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc15'), pg_temp.id('proveedor'), 'COT-543-15', 'Planchas a crédito con precio con IGV',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', '25.00', 'con_igv', true),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 3, 'precio', '10.123456789', 'con_igv', false)),
  pg_temp.hoy() + 3, 'CREDITO', 30, 'PEN', true, 'PLANTA');
set constraints all immediate;
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select v.total_estimado = m.total and v.total_estimado = 210.84
     from public.v_compras_credito_sin_comprobante v, public.montos_de_compras(array[pg_temp.id('oc15')]) m
    where v.orden_compra_id = pg_temp.id('oc15')),
  'Tesorería ve en las compras a crédito el total de la OC con IGV: 175.00 + 30.37 + 5.47 = 210.84');
reset role;

rollback;
