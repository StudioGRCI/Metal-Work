-- Gerencia aprueba lo que tiene en la pantalla (migración 20270110100000;
-- supervisión del 23/12/2026, punto 10). Cada paso con el rol que lo da —nunca
-- ADMIN— y `set local role authenticated`:
--   1. OC: Logística corrige el precio, las cantidades, la moneda, la factura, el
--      pago o la fecha mientras Gerencia mira; con lo que vio no se aprueba ni se
--      rechaza, y se dice qué cambió; con lo de ahora, sí. Lo mismo si
--      Requerimientos pasa el requerimiento de la OC a otra unidad, o si Almacén
--      revisa el material nuevo y le cambia el código, el nombre o la unidad.
--   2. OS: igual con su código interno, su detracción y su fecha.
--   3. Lo que no se manda no se compara, y el mismo envío repetido no molesta.
--   4. Cotización: la decisión lleva su versión, y Gerencia recibe el aviso de
--      la que Ventas corrige antes de que la revise.
--
-- Las cuentas de la OC 1, a mano: 7 planchas a 25.00 CON IGV cobran 175.00, que
-- son 148.31 sin IGV; 3 pernos a 10.123456789 sin IGV son 30.37. Subtotal
-- 178.68: lo que la pantalla muestra. La suma simple de cantidad × precio sin
-- IGV da 178.6754 (178.68 también), así que la OC 4 separa las dos cuentas:
-- 3 líneas de 1 × 0.335, que a dos decimales cada una son 0.34 × 3 = 1.02 y
-- sumadas de golpe, 1.005 → 1.01. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000700', 'PRUEBAS 700 S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'VENDEDOR:VEN', 'REQUERIMIENTOS:REQ', 'ALMACENERO:ALM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.700@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 700', lower(replace(v, ':', '.')) || '.700@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 700') = 5,
    'se crearon Logística, Gerencia, Ventas, Requerimientos y Almacén');
  foreach v in array array['oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6', 'oc7', 'oc8', 'oc9', 'oc10', 'remache', 'rq1', 'os1', 'os2', 'os3', 'os4', 'c1', 'c2', 'c3', 'c4', 'cot'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create or replace function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Lima')::date $$;
create or replace function pg_temp.linea(p_oc text, p_material text) returns uuid language sql as $$
  select d.id from public.orden_compra_material_detalles d
   where d.orden_compra_id = pg_temp.id(p_oc) and d.material_id = pg_temp.id(p_material)
$$;
create or replace function pg_temp.justificante(p_documento text, p_correccion text) returns text language plpgsql as $$
declare v_ruta text := current_setting('prueba.' || p_documento) || '/' || current_setting('prueba.' || p_correccion) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('justificantes-correccion', v_ruta, public.usuario_actual()::text, '{"mimetype": "application/pdf", "size": 3072}');
  return v_ruta;
end $$;
-- Los avisos de Gerencia sobre un documento.
create or replace function pg_temp.avisos(p_documento text, p_titulo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n
   where n.usuario_id = current_setting('prueba.gerente')::uuid and n.origen_id = current_setting('prueba.' || p_documento)::uuid
     and n.titulo = p_titulo
$$;

do $$
declare
  v_cat uuid := (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1);
  v_um  uuid := (select id from public.unidades_medida where codigo = 'UND');
  v_m uuid; v text;
begin
  foreach v in array array['plancha', 'perno', 'disco'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    values ('CHK700-' || v, initcap(v) || ' de prueba 700', v_cat, v_um) returning id into v_m;
    perform set_config('prueba.' || v, v_m::text, true);
  end loop;
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 700'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(700000, 700200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r)
   order by r limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  -- Sin cuenta bancaria la OS no se aprueba (20261212140000).
  insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular)
  values (v::uuid, 'BCP', '1910000700', 'PROVEEDOR DE PRUEBA 700');
  insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000700', 'QA CLIENTE 700')
  returning id::text into v;
  perform set_config('prueba.cliente', v, true);
  perform set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true);
  -- Todo lo que pase de S/ 1 espera a Gerencia. La prende quien la fija.
  update public.regla_aprobacion_compras
     set activa = true, monto_desde = 1, rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE') where unica;
end $$;

-- ============================================ 0. Las puertas
select test.afirmar(
  has_function_privilege('authenticated', 'public.decidir_compra_segun_lo_visto(uuid, boolean, text, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.decidir_servicio_segun_lo_visto(uuid, boolean, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.decidir_compra_segun_lo_visto(uuid, boolean, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.decidir_servicio_segun_lo_visto(uuid, boolean, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.que_cambio_en_la_compra(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.que_cambio_en_el_servicio(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_cotizacion_pdf_avisa_correccion_por_revisar()', 'execute'),
  'decide quien entra al sistema, no anon; las que comparan y el disparador del aviso no los llama la gente');

-- ============================================ 1. Logística emite y Gerencia mira
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc1'), pg_temp.id('proveedor'), 'COT-700-1', 'Planchas y pernos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 7, 'precio', '25.00', 'con_igv', true),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 3, 'precio', '10.123456789', 'con_igv', false)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select public.emitir_compra_directa(pg_temp.id(x), pg_temp.id('proveedor'), 'COT-700-' || x, 'Discos para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 10, 'precio', 5, 'con_igv', false)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA') from unnest(array['oc2', 'oc3', 'oc5', 'oc6', 'oc8']) x;
select public.emitir_compra_directa(pg_temp.id('oc4'), pg_temp.id('proveedor'), 'COT-700-4', 'Una muestra de cada uno',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 1, 'precio', 0.335, 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 1, 'precio', 0.335, 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 1, 'precio', 0.335, 'con_igv', false)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
select public.emitir_compra_directa(pg_temp.id('oc7'), pg_temp.id('proveedor'), 'COT-700-7', 'Planchas y pernos al mismo precio',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 10, 'precio', 20, 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 5, 'precio', 20, 'con_igv', false)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
reset role;

select test.afirmar((select count(*) from public.ordenes_compra_materiales where referencia like 'COT-700-%' and aprobacion = 'POR_APROBAR') = 8,
  'las ocho OC esperan a Gerencia');
select test.afirmar((select subtotal from public.montos_de_compras(array[pg_temp.id('oc1')])) = 178.68
                    and (select subtotal from public.montos_de_compras(array[pg_temp.id('oc4')])) = 1.02,
  'los subtotales son los de la cuenta a mano: 178.68 y 1.02');

-- Lo que la pantalla de Gerencia muestra de una OC, leído con su sesión y de las mismas
-- funciones: los números pasan por `float8`, como en el navegador.
create function pg_temp.ve(p_oc text) returns jsonb language sql as $$
  select jsonb_build_object('monto', (select m.subtotal from public.montos_de_compras(array[pg_temp.id(p_oc)]) m), 'moneda', d.moneda,
           'con_factura', (select c.con_factura from public.ordenes_compra_materiales c where c.id = d.id),
           'condicion', d.condicion_pago, 'dias', d.dias_credito, 'fecha', d.fecha_estimada,
           'codigos', (select coalesce(jsonb_agg(distinct i.codigo_interno), '[]') from public.insumos_de_compras(array[d.id]) i),
           'lineas', (select jsonb_agg(jsonb_build_array(l->>'material_codigo', (l->>'cantidad')::float8, (l->>'precio_unitario')::float8,
                                                         (l->>'precio_con_igv')::float8, l->>'material', l->>'unidad')) from jsonb_array_elements(d.lineas) l))
    from public.documentos_por_aprobar() d where d.id = pg_temp.id(p_oc)
$$;
create function pg_temp.vista(p text) returns jsonb language sql as $$ select current_setting('prueba.vista_' || p)::jsonb $$;
create function pg_temp.mirar(variadic p text[]) returns void language plpgsql as $$
declare v text;
begin
  foreach v in array p loop perform set_config('prueba.vista_' || v, pg_temp.ve(v)::text, true); end loop;
end $$;

select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.mirar('oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6', 'oc7', 'oc8');
select test.afirmar((pg_temp.vista('oc1')->>'monto')::numeric = 178.68 and pg_temp.vista('oc1')->>'moneda' = 'PEN'
                    and jsonb_array_length(pg_temp.vista('oc1')->'lineas') = 2, 'Gerencia ve la OC 1 con su monto y sus dos líneas');
reset role;

-- Mientras Gerencia mira, Logística corrige:
select pg_temp.como('comprador');
set local role authenticated;
-- 1: el perno, a 90.00.
select public.corregir_orden_compra(pg_temp.id('c1'), pg_temp.id('oc1'), 'El proveedor confirmó otro precio para el perno',
  pg_temp.justificante('oc1', 'c1'), 'precio.pdf',
  jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', pg_temp.linea('oc1', 'perno'), 'precio_unitario', 90))));
-- 2: de soles a dólares, con los mismos números.
select public.fijar_condicion_pago_compra(pg_temp.id('oc2'), 'CONTADO', 0, 'USD');
-- 3: de factura a boleta; el subtotal no se mueve, lo que se paga sí.
select public.corregir_orden_compra(pg_temp.id('c2'), pg_temp.id('oc3'), 'El proveedor solo emite boleta de venta',
  pg_temp.justificante('oc3', 'c2'), 'boleta.pdf', jsonb_build_object('con_factura', false));
-- 5: de contado a crédito de 60 días.
select public.fijar_condicion_pago_compra(pg_temp.id('oc5'), 'CREDITO', 60, 'PEN');
-- 6: la entrega, dos meses después.
select public.corregir_fecha_esperada(gen_random_uuid(), 'OC', pg_temp.id('oc6'), pg_temp.hoy() + 60, 'PROVEEDOR', 'El proveedor avisó que llega después');
-- 7: 10 planchas y 5 pernos pasan a 5 planchas y 10 pernos: el mismo monto.
select public.corregir_orden_compra(pg_temp.id('c3'), pg_temp.id('oc7'), 'Las cantidades estaban cambiadas entre sí',
  pg_temp.justificante('oc7', 'c3'), 'cantidades.pdf',
  jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', pg_temp.linea('oc7', 'plancha'), 'cantidad', 5),
                                                 jsonb_build_object('detalle_id', pg_temp.linea('oc7', 'perno'), 'cantidad', 10))));
reset role;
select test.afirmar(
  (select count(*) from public.ordenes_compra_materiales where referencia like 'COT-700-%' and aprobacion = 'POR_APROBAR') = 8
  and (select subtotal from public.montos_de_compras(array[pg_temp.id('oc3')])) = 50.00
  and (select subtotal from public.montos_de_compras(array[pg_temp.id('oc7')])) = 300.00,
  'corregidas, siguen por aprobar; la de boleta conserva sus 50.00 y la de las cantidades, sus 300.00');

-- ============================================ 2. Gerencia decide sobre lo que vio
select pg_temp.como('gerente');
set local role authenticated;
do $$
declare v record;
begin
  for v in
    select * from (values
      ('oc1', 'el monto sin IGV pasó de S/ 178.68 a S/ 418.31. Mira lo de ahora antes de decidir.'),
      ('oc2', 'el monto sin IGV pasó de S/ 50.00 a US$ 50.00. Mira'),
      ('oc3', 'mientras la mirabas: ahora va con boleta. Mira'),
      ('oc5', 'el pago pasó de contado a crédito a 60 días. Mira'),
      ('oc6', 'la entrega pasó del ' || to_char(pg_temp.hoy() + 3, 'DD/MM/YYYY') || ' al ' || to_char(pg_temp.hoy() + 60, 'DD/MM/YYYY') || '. Mira'),
      ('oc7', 'cambiaron sus insumos, sus cantidades o sus precios, por el mismo monto. Mira')) x(oc, dice)
  loop
    perform test.debe_fallar(format('select public.decidir_compra_segun_lo_visto(pg_temp.id(%L), true, null, pg_temp.vista(%L))', v.oc, v.oc),
      'con lo de antes no se aprueba la ' || v.oc || ', y dice qué cambió', v.dice);
    perform test.debe_fallar(format('select public.decidir_compra_segun_lo_visto(pg_temp.id(%L), false, %L, pg_temp.vista(%L))', v.oc, 'Está por encima de lo que cuesta', v.oc),
      'ni se rechaza: el motivo hablaría de otra', v.dice);
  end loop;
end $$;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc4'), true, null, '{"monto": 1.01, "moneda": "PEN"}') $$,
  'la suma sin redondear cada línea no es el monto de la pantalla', 'pasó de S/ 1.01 a S/ 1.02');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc4'), true, null, pg_temp.vista('oc4') || '{"moneda": "USD"}') $$,
  'las mismas líneas en otra moneda no son la misma orden', 'pasó de US$ 1.02 a S/ 1.02');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc4'), true, null, null) $$,
  'sin decir qué se vio no se decide', 'vuelve a cargar la pantalla');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc4'), true, null, '{"con_factura": true}') $$,
  'ni sin el monto', 'vuelve a cargar la pantalla');
reset role;
select test.afirmar((select count(*) from public.ordenes_compra_materiales where referencia like 'COT-700-%'
                       and aprobacion = 'POR_APROBAR' and aprobado_en is null and rechazado_en is null) = 8, 'ninguna quedó decidida a medias');

-- Recargada la pantalla, con lo de ahora: 148.31 + 3 × 90.00 = 418.31.
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.mirar('oc1', 'oc2', 'oc3', 'oc5', 'oc6', 'oc7');
select test.afirmar((pg_temp.vista('oc1')->>'monto')::numeric = 418.31, 'recargada, la OC 1 dice 418.31');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id(x), true, null, pg_temp.vista(x)) = pg_temp.id(x), 'con lo de ahora, Gerencia aprueba la ' || x)
  from unnest(array['oc1', 'oc2', 'oc5', 'oc6', 'oc7']) x;
-- Lo que la pantalla no pudo leer no llega y no se compara; lo demás sí.
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc3'), true, null, '{"monto": 51, "moneda": "PEN"}') $$,
  'lo que sí llega se compara aunque lo otro falte', 'pasó de S/ 51.00 a S/ 50.00');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc3'), true, null, '{"monto": 50, "moneda": "PEN"}') = pg_temp.id('oc3'),
  'la que no dice si va con factura entra con su monto y su moneda');
-- Como la llama la aplicación de antes: solo con el id, sin comparar nada.
select test.afirmar(public.aprobar_compra(pg_temp.id('oc4')) = pg_temp.id('oc4'), 'solo con el id sigue entrando');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc4'), true, null, pg_temp.vista('oc4') || '{"monto": 1.01}') = pg_temp.id('oc4'),
  'con las mismas líneas, un céntimo de la suma de la pantalla no la traba');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc8'), false, 'corto', pg_temp.vista('oc8')) $$,
  'las reglas del rechazo siguen siendo las suyas', 'de 10 a 500 caracteres');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc8'), false, 'Está por encima de la última compra', pg_temp.vista('oc8')) = pg_temp.id('oc8'),
  'la que nadie corrigió se rechaza con lo que se vio');
-- El mismo envío otra vez (la respuesta se perdió) contesta igual; con otro monto, lo dice.
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc1'), true, null, pg_temp.vista('oc1')) = pg_temp.id('oc1')
                    and public.decidir_compra_segun_lo_visto(pg_temp.id('oc8'), false, 'Está por encima de la última compra', pg_temp.vista('oc8')) = pg_temp.id('oc8'),
  'el mismo envío repetido no molesta, tampoco el rechazo, que ya soltó sus líneas');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc1'), true, null, pg_temp.vista('oc1') - 'lineas' || '{"monto": 178.68}') $$,
  'la ya aprobada con otro monto no dice «aprobada» a secas a quien vio el de antes', 'ya está aprobada, pero cambió mientras la mirabas: el monto sin IGV pasó');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc8'), true, null, pg_temp.vista('oc8')) $$,
  'la rechazada no se aprueba: lo dice con sus palabras', 'no está esperando aprobación');
reset role;
select test.afirmar(
  (select count(*) from public.ordenes_compra_materiales where referencia like 'COT-700-%' and aprobacion = 'APROBADA' and aprobado_por = pg_temp.id('gerente')) = 7
  and (select aprobacion = 'RECHAZADA' and rechazado_por = pg_temp.id('gerente') and motivo_rechazo = 'Está por encima de la última compra'
         from public.ordenes_compra_materiales where id = pg_temp.id('oc8')),
  'siete quedaron aprobadas por Gerencia y una rechazada, con su motivo');
select test.afirmar(
  (select count(*) from public.notificaciones where usuario_id = pg_temp.id('comprador') and origen_id = pg_temp.id('oc1') and titulo like 'Compra aprobada:%') = 1,
  'Logística recibe un solo aviso de la aprobada, aunque el envío se repitió');

-- La OC que compra un requerimiento: su unidad la dice el RQ, y Requerimientos lo pasa a otra.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq1'), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK700_A',
  'Planchas para la tolva de prueba 700', null, jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 4)));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.metrado_autorizado();
select public.rq_revisar_stock(pg_temp.id('rq1'), '[{"item": 1, "en_stock": 0}]', null);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_de_requerimientos(pg_temp.id('oc9'),
  (select jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('plancha'), 'cantidad', 4, 'precio', 20, 'insumos', jsonb_build_array(l.id)))
     from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq1')),
  pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', true);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.mirar('oc9');
select test.afirmar(pg_temp.vista('oc9')->'codigos' = '["CHK700_A"]', 'Gerencia ve para qué unidad es la OC del requerimiento');
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select public.corregir_requerimiento(pg_temp.id('c4'), pg_temp.id('rq1'), 'Era para la otra unidad',
  pg_temp.justificante('rq1', 'c4'), 'correo.pdf', '{"codigo_interno": "CHK700_B"}');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc9'), true, null, pg_temp.vista('oc9')) $$,
  'la OC cuyo requerimiento pasó a otra unidad no se aprueba con lo de antes', 'el código interno pasó de CHK700_A a CHK700_B. Mira');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc9'), false, 'Para esa unidad ya se compró', pg_temp.vista('oc9')) $$,
  'ni se rechaza', 'el código interno pasó de CHK700_A a CHK700_B. Mira');
select pg_temp.mirar('oc9');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc9'), true, null, pg_temp.vista('oc9')) = pg_temp.id('oc9'), 'con lo de ahora, sí');
reset role;

-- El material que Logística da de alta en la compra lo revisa Almacén: 100 UND de un remache
-- pasan a ser 100 CJA de un perno, con la misma cantidad y el mismo precio. El código también
-- cambia: el que nace con el alta es provisional, y Almacén le pone el suyo.
select pg_temp.como('comprador');
set local role authenticated;
select public.logistica_alta_material(pg_temp.id('remache'), 'Remache de prueba 700',
  (select categoria_id from public.materiales where id = pg_temp.id('disco')),
  (select id from public.unidades_medida where codigo = 'UND'), null);
select public.emitir_compra_directa(pg_temp.id('oc10'), pg_temp.id('proveedor'), 'COT-CHK700-10', 'Remaches para el almacén',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('remache'), 'cantidad', 100, 'precio', 60, 'con_igv', false),
                    jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 2, 'precio', 50, 'con_igv', false)),
  pg_temp.hoy() + 3, 'CONTADO', 0, 'PEN', true, 'PLANTA');
reset role;
select set_config('prueba.otra_unidad', (select codigo from public.unidades_medida where activo and codigo <> 'UND' order by codigo limit 1), true);
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.mirar('oc10');
select test.afirmar(exists (select 1 from jsonb_array_elements(pg_temp.vista('oc10')->'lineas') l
                             where l->>0 like 'PROV-%' and l->>4 = 'Remache de prueba 700' and l->>5 = 'UND'),
  'Gerencia ve el código provisional, el nombre y la unidad del insumo');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.almacen_revisar_material(m.id, 'Perno de prueba 700', m.categoria_id,
  (select id from public.unidades_medida where codigo = current_setting('prueba.otra_unidad')), 'CHK700-PER', null)
  from public.materiales m where m.id = pg_temp.id('remache');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc10'), true, null, pg_temp.vista('oc10')) $$,
  'la OC cuyo insumo ya es otro no se aprueba con lo de antes',
  'mientras la mirabas: cambió un insumo, que ahora dice «Perno de prueba 700» (' || current_setting('prueba.otra_unidad') || ', código CHK700-PER). Mira');
-- El céntimo de la suma de la pantalla tampoco se lee como un cambio de monto cuando lo que cambió es el insumo.
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc10'), true, null, pg_temp.vista('oc10') || '{"monto": 6100.01}') $$,
  'con las mismas cantidades y precios, el monto no cambió', 'mientras la mirabas: cambió un insumo, que ahora dice «Perno de prueba 700»');
select pg_temp.mirar('oc10');
-- Si Almacén le cambió solo el código, o a dos insumos a la vez, tampoco habla de cantidades ni de precios.
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc10'), true, null, jsonb_set(pg_temp.vista('oc10'), '{lineas,0,0}', '"PROV-700"')) $$,
  'con solo el código distinto, dice qué insumo es', 'mientras la mirabas: cambió un insumo, que ahora dice «');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc10'), true, null,
    jsonb_set(jsonb_set(pg_temp.vista('oc10'), '{lineas,0,0}', '"PROV-700"'), '{lineas,1,0}', '"PROV-701"')) $$,
  'con dos, los nombra a los dos', 'mientras la mirabas: cambiaron 2 insumos, que ahora dicen «');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('oc10'), true, null, pg_temp.vista('oc10')) = pg_temp.id('oc10'), 'con lo de ahora, sí');
reset role;

-- Quien no aprueba las compras no entra, mande lo que mande, y no se entera de qué cambió.
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc1'), true, null, '{"monto": 1, "moneda": "PEN"}') $$, 'Logística no aprueba', 'Solo el puesto que aprueba');
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('os1'), false, 'No hace falta este servicio', '{}') $$, 'ni rechaza una OS', 'Solo el puesto que aprueba');

-- ============================================ 3. La orden de servicio
select public.emitir_orden_servicio(pg_temp.id(x), pg_temp.id('proveedor'), null, (select id from public.areas where codigo = 'ACB'),
  'CHK700_A_26/01', 'Arenado y fondo del chasis completo', null, null, null, 'PEN', 1000, 'CONTADO', 0, 'NO_SUJETA', 'El proveedor no cobra IGV')
  from unnest(array['os1', 'os3', 'os4']) x;
reset role;
-- La OS de antes de la regla del código, sin código.
insert into public.ordenes_servicio (id, creado_por, numero, proveedor_id, proveedor, descripcion, monto)
values (pg_temp.id('os2'), pg_temp.id('comprador'), 'OS-CHK700', pg_temp.id('proveedor'), 'PROVEEDOR DE PRUEBA 700', 'Servicio de antes, sin código', 500);

create function pg_temp.ve_os(p_os text) returns jsonb language sql as $$
  select jsonb_build_object('codigo', coalesce(s.codigo_interno, ''), 'fecha', d.fecha_estimada,
           'detraccion', jsonb_build_object('afecta', s.detraccion_afecta, 'codigo', s.detraccion_codigo, 'motivo', s.detraccion_motivo))
    from public.documentos_por_aprobar() d join public.ordenes_servicio s on s.id = d.id where d.id = pg_temp.id(p_os)
$$;
create function pg_temp.mirar_os(variadic p text[]) returns void language plpgsql as $$
declare v text;
begin
  foreach v in array p loop perform set_config('prueba.vista_' || v, pg_temp.ve_os(v)::text, true); end loop;
end $$;
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.mirar_os('os1', 'os2', 'os3', 'os4');
reset role;

select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('os1'), 'CHK700_B_26/02', null, null);
select public.corregir_orden_servicio(pg_temp.id('os3'), null, (select codigo from public.detracciones_servicio where activo order by codigo limit 1), null);
select public.corregir_fecha_esperada(gen_random_uuid(), 'OS', pg_temp.id('os4'), pg_temp.hoy() + 45, 'PROVEEDOR', 'El proveedor avisó que termina después');
reset role;

select pg_temp.como('gerente');
set local role authenticated;
do $$
declare v record;
begin
  for v in
    select * from (values
      ('os1', 'el código interno pasó de CHK700_A_26/01 a CHK700_B_26/02. Mira lo de ahora antes de decidir.'),
      ('os3', 'ahora lleva la detracción '),
      ('os4', 'la entrega pasó de no tener fecha al ' || to_char(pg_temp.hoy() + 45, 'DD/MM/YYYY') || '. Mira')) x(os, dice)
  loop
    perform test.debe_fallar(format('select public.decidir_servicio_segun_lo_visto(pg_temp.id(%L), true, null, pg_temp.vista(%L))', v.os, v.os),
      'con lo de antes no se aprueba la ' || v.os || ', y dice qué cambió', v.dice);
    perform test.debe_fallar(format('select public.decidir_servicio_segun_lo_visto(pg_temp.id(%L), false, %L, pg_temp.vista(%L))', v.os, 'Ese servicio no va en esa unidad', v.os),
      'ni se rechaza', v.dice);
  end loop;
end $$;
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('os1'), true, null, '{"codigo": ""}') $$,
  'si se vio sin código y ya lo tiene, tampoco', 'pasó de ninguno a CHK700_B_26/02');
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('os2'), true, null, '{"codigo": "PLANTA"}') $$,
  'la que no tiene código no es la que se vio con uno', 'pasó de PLANTA a ninguno');
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('os1'), true, null, null) $$,
  'sin decir qué se vio no se decide', 'vuelve a cargar la pantalla');
select test.afirmar((select count(*) from public.ordenes_servicio where id in (pg_temp.id('os1'), pg_temp.id('os2'), pg_temp.id('os3'), pg_temp.id('os4'))
                       and aprobacion = 'POR_APROBAR') = 4, 'las cuatro OS siguen por aprobar');
select pg_temp.mirar_os('os1', 'os3', 'os4');
select test.afirmar(public.decidir_servicio_segun_lo_visto(pg_temp.id(x), true, null, pg_temp.vista(x)) = pg_temp.id(x), 'con lo de ahora, Gerencia aprueba la ' || x)
  from unnest(array['os1', 'os2', 'os3']) x;
select test.afirmar(public.decidir_servicio_segun_lo_visto(pg_temp.id('os1'), true, null, pg_temp.vista('os1')) = pg_temp.id('os1'), 'el mismo envío repetido no molesta');
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('os1'), true, null, '{"codigo": "CHK700_A_26/01"}') $$,
  'la OS ya aprobada con otro código dice que está aprobada y qué cambió', 'ya está aprobada, pero cambió mientras la mirabas: el código interno pasó de CHK700_A_26/01 a CHK700_B_26/02');
select test.afirmar(public.decidir_servicio_segun_lo_visto(pg_temp.id('os4'), false, 'Ese plazo no nos sirve', pg_temp.vista('os4')) = pg_temp.id('os4'),
  'y la que ya no conviene se rechaza con lo de ahora');
select test.afirmar((select aprobacion from public.ordenes_servicio where id = pg_temp.id('os4')) = 'RECHAZADA', 'queda rechazada');
reset role;

-- ============================================ 4. La cotización que Ventas corrige mientras espera
create function pg_temp.pdf(p_version integer) returns text language plpgsql as $$
declare v_ruta text := 'cot/' || pg_temp.id('cot') || '/v' || p_version || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('cotizaciones-pdf', v_ruta, public.usuario_actual()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

select pg_temp.como('vendedor');
set local role authenticated;
insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                     registrado_por, monto_venta, moneda, cantidad_unidades)
values (pg_temp.id('cot'), 'CHK700-2026', pg_temp.id('cliente'), pg_temp.id('carroceria'), 'v1.pdf', pg_temp.pdf(1), 'application/pdf', 2048,
        pg_temp.id('vendedor'), 10000, 'PEN', 1);
reset role;
select test.afirmar(pg_temp.avisos('cot', 'Cotización por revisar') = 1 and pg_temp.avisos('cot', 'Cotización corregida') = 0,
  'Gerencia recibe el aviso de la cotización por revisar');

select pg_temp.como('vendedor');
set local role authenticated;
update public.cotizaciones_pdf
   set estado = 'POR_REVISAR', nombre_archivo = 'v2.pdf', ruta_storage = pg_temp.pdf(2), monto_venta = 30000, motivo_correccion = 'El monto estaba mal escrito'
 where id = pg_temp.id('cot');
reset role;
select test.afirmar((select version = 2 and estado = 'POR_REVISAR' from public.cotizaciones_pdf where id = pg_temp.id('cot')),
  'corregida, sigue por revisar y va en la versión 2');
select test.afirmar(
  (select count(*) from public.notificaciones where usuario_id = pg_temp.id('gerente') and origen_id = pg_temp.id('cot')
      and titulo = 'Cotización corregida' and cuerpo like '% corrigió la CHK700-2026 de QA CLIENTE 700 antes de que la revisaras: ahora va en la versión 2.') = 1,
  'Gerencia recibe el aviso de que cambió antes de que la revisara');

-- Lo mismo que hace la acción de la pantalla: decide por el id Y la versión que se vio.
do $$
declare v integer;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot') and version = 1;
  get diagnostics v = row_count;
  perform test.afirmar(v = 0, 'con la versión 1 en la pantalla, aprobar no toca la 2');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot') and version = 2;
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'con la 2, sí');
  reset role;
end $$;
select test.afirmar(pg_temp.avisos('cot', 'Cotización corregida') = 1, 'aprobarla no repite el aviso de corregida');

-- Corregir la aprobada la devuelve a revisar: ese aviso ya lo daba `fn_cotizacion_pdf_avisa`, y sale uno solo.
select pg_temp.como('vendedor');
set local role authenticated;
update public.cotizaciones_pdf
   set estado = 'POR_REVISAR', nombre_archivo = 'v3.pdf', ruta_storage = pg_temp.pdf(3), monto_venta = 31000, motivo_correccion = 'El cliente pidió otra baranda'
 where id = pg_temp.id('cot');
reset role;
select test.afirmar(pg_temp.avisos('cot', 'Cotización corregida') = 2, 'la aprobada que se corrige avisa una vez, no dos');

rollback;
