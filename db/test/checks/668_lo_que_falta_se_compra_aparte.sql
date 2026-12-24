-- El insumo comprado a medias se completa con otra OC (migración 20270122120000, supervisión del
-- 23/12/2026). Antes las UND que la primera OC no compraba no se podían pedir a otro proveedor: «Ya va en
-- otra compra». Requerimientos pide, Almacén revisa, Logística compra y Gerencia aprueba, cada uno con su cuenta.
--   1. A pide 10 y Logística compra 7: las otras 3 quedan por comprar en el mismo requerimiento, van en
--      otra OC, llegan las dos y el requerimiento queda listo con sus 10. El mismo envío repetido no lo parte dos veces.
--   2. Con «alcanza», o desde una pantalla de antes, el insumo va entero en la OC, como siempre.
--   3. Con tres requerimientos en la línea, lo comprado va a los primeros en el orden que manda la pantalla;
--      al que no le toca nada no entra en la OC ni pasa a «En compra».
--   4. Lo que Almacén tenía se le cuenta una sola vez.
--   5. Comprado en otra unidad, no se parte: el sistema no sabe cuánto falta.
--   6. Lo que se pasa del metrado no se cuela partiéndolo.
--   7. Si Gerencia anula la primera OC, las dos partes se compran juntas.
--   8. Al corregir la cantidad de la OC, lo mismo.
--   9. Lo que ya no llega de la primera OC se cuenta sobre lo que compró, no sobre lo pedido.
--  10. El material con la unidad por confirmar (20270117100000) se cuenta en la que se pidió; pedido en dos, no sale.
--  11. Subir la cantidad de la OC compra primero lo que había quedado aparte: no se compra dos veces. Bajarla
--      dos veces no deja dos renglones.
--  12. Lo que se eligió se cambia después, también con la OC ya recibida, y lo ya entregado no se reparte otra vez.
--  13. La parte de un insumo no crece al corregir el requerimiento, y Almacén no lo cierra callado con ella por comprar.
--  14. El mismo envío con otra respuesta sobre lo que falta no dice que quedó.
--  15. El requerimiento de Administración lo compra Administración: si Logística corrige su OC, se entera.
--  16. El código de la orden es el de sus requerimientos si es uno solo, también cuando uno entra o sale.
--      Y al subir la cantidad no se le quita a uno lo que ya se le compraba para dárselo a otro que pidió antes.
--  17. Al insumo que se queda fuera se le exige lo mismo que al que entra: abierto y sin otra compra.
--  18. Lo que se le guarda a un requerimiento listo, sin recoger, no cuenta como libre para los demás de la línea,
--      aunque ellos hayan pedido antes. Y del que quedó listo sin algo que no se compró se separa lo que había.
--  19. La orden que ya compra de más para lo que quedó aparte lo dice con su cantidad de verdad.
--  20. Las funciones de apoyo no se llaman desde la aplicación, y solo quien compra emite la orden o cambia lo elegido.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create temp table claves (clave text primary key, id uuid not null default gen_random_uuid());
create or replace function pg_temp.id(p_clave text) returns uuid language plpgsql security definer as $$
declare v uuid;
begin
  insert into pg_temp.claves (clave) values (p_clave) on conflict do nothing;
  select c.id into v from pg_temp.claves c where c.clave = p_clave;
  return v;
end $$;

do $$
declare v text;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'DISENO:DIS', 'ADMINISTRACION:ADM'] loop
    insert into auth.users (id, email) values (pg_temp.id(lower(split_part(v, ':', 1))), lower(replace(v, ':', '.')) || '.668@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select pg_temp.id(lower(split_part(v, ':', 1))), split_part(v, ':', 1), 'Check 668', lower(replace(v, ':', '.')) || '.668@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
  end loop;
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  select pg_temp.id(clave), 'CHK668-' || clave, 'Disco de prueba 668 ' || clave,
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = unidad)
    from (values ('m1', 'UND'), ('caja', 'CAJA')) m(clave, unidad);
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  values ('CHK-668', 'CAMION', 'Volvo', 'CHK668_A', true), ('CHK-669', 'CAMION', 'Volvo', 'CHK668_B', true), ('CHK-670', 'CAMION', 'Volvo', 'CHK668_C', true);
  insert into public.proveedores (id, numero_documento, razon_social, direccion, telefono)
  select pg_temp.id('proveedor'), '2060000668' || d, 'PROVEEDOR DE PRUEBA 668', 'Av. Argentina 668, Lima', '999 668 668' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000668' || d) limit 1;
end $$;

-- Pasa una hora y entra la cuenta del puesto: en una transacción todo lleva la misma hora.
create or replace function pg_temp.pasa_una_hora() returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.notificaciones set creado_en = creado_en - interval '1 hour' where creado_en = now();
  update public.movimientos_materiales set registrado_en = registrado_en - interval '1 hour', cargado_en = cargado_en - interval '1 hour',
         reposicion_cancelada_en = reposicion_cancelada_en - interval '1 hour'
   where material_id = pg_temp.id('m1');
  perform set_config('session_replication_role', 'origin', true);
end $$;
create or replace function pg_temp.entra(p_puesto text) returns void language plpgsql as $$
begin
  reset role;
  perform pg_temp.pasa_una_hora();
  perform set_config('request.jwt.claim.sub', pg_temp.id(p_puesto)::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_puesto), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create or replace function pg_temp.linea(p_rq text, p_item integer default 1) returns uuid language sql security definer as $$
  select id from public.requerimiento_lineas where requerimiento_id = pg_temp.id(p_rq) and item = p_item;
$$;

-- Los pasos: cada uno, con la cuenta del puesto que lo da.
create or replace function pg_temp.pide(p_rq text, p_material text, p_cantidad numeric, p_en_stock numeric default 0)
returns void language plpgsql as $$
begin
  perform pg_temp.entra('requerimientos');
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK668_' || upper(p_rq), 'Discos para la prueba 668', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad)));
  if p_en_stock is not null then
    perform pg_temp.entra('almacenero');
    perform public.rq_revisar_stock(pg_temp.id(p_rq), jsonb_build_array(jsonb_build_object('item', 1, 'en_stock', p_en_stock)), null);
  end if;
  reset role;
end $$;
create or replace function pg_temp.detalle(p_oc text) returns uuid language sql security definer as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc);
$$;
-- Logística compra en una línea los insumos que se le dicen («a», «b2»: el requerimiento y su ítem).
create or replace function pg_temp.insumos(p_cuales text[]) returns jsonb language sql security definer as $$
  select jsonb_agg(pg_temp.linea(left(x, 1), coalesce(nullif(substr(x, 2), ''), '1')::integer) order by n) from unnest(p_cuales) with ordinality u(x, n);
$$;
create or replace function pg_temp.compra(p_oc text, p_cantidad numeric, p_insumos text[], p_resto text default 'DESPUES', p_material text default 'm1')
returns void language plpgsql as $$
declare v_insumos constant jsonb := pg_temp.insumos(p_insumos);
begin
  perform pg_temp.entra('comprador');
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 40, 'insumos', v_insumos, 'resto', p_resto))),
    pg_temp.id('proveedor'), 'COT-668-' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  set constraints all immediate;
  set constraints all deferred;
  reset role;
end $$;
-- Gerencia la aprueba y el conductor la deja en Almacén.
create or replace function pg_temp.la_deja(p_oc text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('gerente');
  perform public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id = pg_temp.id(p_oc) and c.aprobacion = 'POR_APROBAR';
  perform pg_temp.entra('comprador');
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  perform pg_temp.entra('conductor');
  perform public.marcar_compra_recogida(pg_temp.id(p_oc));
  perform public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
  reset role;
end $$;
create or replace function pg_temp.llegan(p_oc text, p_cantidad numeric) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.validar_ingresos_compra(pg_temp.id(p_oc), (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'movimiento_id', pg_temp.id('llegada ' || p_oc),
      'cantidad', p_cantidad, 'observacion', case when p_cantidad < i.cantidad then 'Llegaron ' || p_cantidad end)))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-668');
  -- El aviso de lo que llegó sale al cerrar la recepción, en un disparador diferido.
  set constraints all immediate;
  set constraints all deferred;
  reset role;
end $$;

-- Cada insumo del requerimiento: «pedido» y la OC en que va, o «por comprar»; «+» si se compra aparte.
create or replace function pg_temp.esta(p_rq text) returns text language sql security definer as $$
  select r.estado || ' ' || string_agg(case when l.va_aparte_de is not null and l.va_aparte_de is distinct from l.orden_compra_detalle_id then '+' else '' end || trim_scale(l.cantidad::numeric) || ' '
           || coalesce((select c.clave from pg_temp.claves c where c.id = l.orden_compra_id and o.aprobacion not in ('RECHAZADA', 'ANULADA')), 'por comprar'), ', ' order by l.item)
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
    left join public.ordenes_compra_materiales o on o.id = l.orden_compra_id
   where r.id = pg_temp.id(p_rq) group by r.estado;
$$;
create or replace function pg_temp.motivo(p_oc text) returns text language sql security definer as $$
  select motivo from public.ordenes_compra_materiales where id = pg_temp.id(p_oc);
$$;
create or replace function pg_temp.codigo(p_oc text) returns text language sql security definer as $$
  select codigo_interno from public.ordenes_compra_materiales where id = pg_temp.id(p_oc);
$$;
create or replace function pg_temp.numero(p_rq text) returns text language sql security definer as $$
  select numero from public.requerimientos where id = pg_temp.id(p_rq);
$$;

create or replace function pg_temp.corrige(p_cantidad numeric, p_resto text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('comprador');
  perform public.corregir_orden_compra(pg_temp.id('corrección a ' || p_cantidad), pg_temp.id('oc1'), 'El proveedor confirmó que solo tiene una parte', null, null,
    jsonb_build_object('lineas', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('detalle_id', pg_temp.detalle('oc1'), 'cantidad', p_cantidad, 'resto', p_resto)))));
  reset role;
end $$;

-- Logística cambia lo que eligió para lo que la OC no compra.
create or replace function pg_temp.cambia(p_oc text, p_resto text, p_puesto text default 'comprador') returns integer language plpgsql as $$
declare v integer;
begin
  perform pg_temp.entra(p_puesto);
  v := public.cambiar_lo_que_no_se_compra(pg_temp.id(p_oc), jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('detalle_id', pg_temp.detalle(p_oc), 'resto', p_resto))));
  reset role;
  return v;
end $$;
-- Lo que «Órdenes de compra» dice de la OC: lo corto y cada insumo abierto, «+» el que quedó aparte.
create or replace function pg_temp.dice(p_oc text, p_solo_a_medias boolean default true, p_puesto text default 'comprador') returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.entra(p_puesto);
  select min('corto ' || coalesce(trim_scale(i.corto)::text, '?')) || ': ' || string_agg(case when i.aparte then '+' else '' end || trim_scale(i.falta), ', ' order by i.aparte, i.falta desc)
    into v from public.insumos_de_las_compras(array[pg_temp.id(p_oc)], p_solo_a_medias) i;
  reset role;
  return coalesce(v, 'nada');
end $$;
-- Almacén le entrega al área.
create or replace function pg_temp.sale(p_rq text, p_cantidad numeric, p_item integer default 1) returns void language plpgsql as $$
declare v_id constant uuid := gen_random_uuid(); v_foto constant text := pg_temp.id('almacenero') || '/' || v_id || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, pg_temp.id('almacenero'), pg_temp.id('almacenero')::text, '{"mimetype": "image/jpeg", "size": 2048}');
  perform pg_temp.entra('almacenero');
  perform public.registrar_salida_material(v_id, pg_temp.id('m1'), p_cantidad, null, null, 'Salida de prueba', 'Operario', v_foto, pg_temp.linea(p_rq, p_item));
  reset role;
end $$;
create or replace function pg_temp.corrige_rq(p_rq text, p_item integer, p_cantidad numeric) returns void language plpgsql as $$
declare v_id constant uuid := gen_random_uuid(); v_ruta constant text := pg_temp.id(p_rq) || '/' || v_id || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata) values ('justificantes-correccion', v_ruta, pg_temp.id('requerimientos')::text, '{"mimetype": "application/pdf", "size": 1000}');
  perform pg_temp.entra('requerimientos');
  perform public.corregir_requerimiento(v_id, pg_temp.id(p_rq), 'El área cambió lo que necesita', v_ruta, 'justificante.pdf',
    jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('item', p_item, 'cantidad', p_cantidad))));
  reset role;
end $$;

-- Lo que llegó para el requerimiento y no ha recogido, y lo que Almacén le tiene separado.
create or replace function pg_temp.para_recoger(p_rq text) returns text language sql security definer as $$
  select trim_scale(sum(coalesce(e.llegado, 0) - coalesce(e.entregado, 0))) || ' · separado '
         || trim_scale(coalesce((select sum(s.cantidad) from public.separado_de_cada_linea(array[pg_temp.id('m1')]) s where s.numero = pg_temp.numero(p_rq)), 0))
    from public.requerimiento_lineas l
    left join lateral (select x.llegado, x.entregado from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k
                         cross join lateral public.llegado_de_la_linea_de_compra(l.orden_compra_detalle_id, k.neto) x where x.linea_id = l.id) e on true
   where l.requerimiento_id = pg_temp.id(p_rq);
$$;

savepoint nada;

-- ============================================ 1. Comprado a medias, y completado con otra OC
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 por comprar', 'de 10 se compran 7: las otras 3 quedan por comprar — ' || pg_temp.esta('a'));
create or replace function pg_temp.por_comprar(p_rq text) returns boolean language sql security definer as $$
  select bool_or(n.leida_en is null) from public.notificaciones n
   where n.usuario_id = pg_temp.id('comprador') and n.origen_id = pg_temp.id(p_rq) and n.titulo = 'Requerimiento por comprar: ' || pg_temp.numero(p_rq);
$$;
select test.afirmar(pg_temp.por_comprar('a'), 'y a Logística no se le cierra el aviso de que está por comprar');
select pg_temp.compra('oc1', 7, '{a}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 por comprar', 'el mismo envío repetido no la parte otra vez — ' || pg_temp.esta('a'));
select pg_temp.compra('oc2', 3, '{a2}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 oc2', 'las 3 van en otra OC — ' || pg_temp.esta('a'));
select test.afirmar(not pg_temp.por_comprar('a'), 'y ahora sí se cierra');
select pg_temp.la_deja('oc1');
select pg_temp.la_deja('oc2');
select pg_temp.llegan('oc1', 7);
select pg_temp.llegan('oc2', 3);
select pg_temp.entra('almacenero');
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), null);
reset role;
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 7 oc1, +3 oc2', 'llegan las dos: listo, completo y sin pedir una nota de faltante — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 2. Con esto alcanza
select pg_temp.pide('a', 'm1', 10);
savepoint pedido;
select pg_temp.compra('oc1', 7, '{a}', 'ALCANZA');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 10 oc1', 'con «alcanza» va entero, como siempre — ' || pg_temp.esta('a'));
rollback to pedido;
select pg_temp.compra('oc1', 7, '{a}', null);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 10 oc1', 'una pantalla de antes no lo dice: igual — ' || pg_temp.esta('a'));
rollback to pedido;
select test.debe_fallar($$select pg_temp.compra('oc1', 7, '{a}', 'QUIZAS')$$, 'otra respuesta no entra', 'Di si lo que falta se compra después');
rollback to pedido;
select pg_temp.compra('oc1', 12, '{a}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 10 oc1', 'comprar de más no parte nada — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 3. Tres requerimientos en la misma línea
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.pide('c', 'm1', 4);
savepoint tres;
select pg_temp.compra('oc1', 7, '{a,b,c}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 5 oc1' and pg_temp.esta('b') = 'EN_ATENCION 2 oc1, +3 por comprar' and pg_temp.esta('c') = 'SIN_STOCK +4 por comprar',
  '7 de 14: A entero, B a medias y C sigue por comprar — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('c'));
select test.afirmar(position(pg_temp.numero('b') in pg_temp.motivo('oc1')) > 0 and position(pg_temp.numero('c') in pg_temp.motivo('oc1')) = 0,
  'la OC dice que atiende a A y a B, no a C — ' || pg_temp.motivo('oc1'));
select pg_temp.compra('oc2', 7, '{b2,c}');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 2 oc1, +3 oc2' and pg_temp.esta('c') = 'EN_ATENCION +4 oc2', 'lo demás va junto en otra — ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('c'));
rollback to tres;
select pg_temp.compra('oc1', 7, '{c,b,a}');
select test.afirmar(pg_temp.esta('c') = 'EN_ATENCION 4 oc1' and pg_temp.esta('b') = 'EN_ATENCION 3 oc1, +2 por comprar' and pg_temp.esta('a') = 'SIN_STOCK +5 por comprar',
  'en el orden que manda la pantalla — ' || pg_temp.esta('c') || ' · ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 4. Almacén tenía una parte
select pg_temp.pide('a', 'm1', 10, 4);
select pg_temp.compra('oc1', 2, '{a}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 6 oc1, +4 por comprar', 'de 10 había 4 y se compran 2: 6 cubiertas y 4 por comprar — ' || pg_temp.esta('a'));
select test.afirmar((select string_agg(coalesce(l.cantidad_en_stock::numeric::int::text, '-'), ',' order by l.item) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('a')) = '4,0',
  'las 4 del almacén se cuentan una vez');
rollback to nada;

-- ============================================ 5. Comprado en otra unidad
select pg_temp.pide('a', 'm1', 10);
savepoint en_und;
select test.debe_fallar($$select pg_temp.compra('oc1', 1, '{a}', 'DESPUES', 'caja')$$, '1 caja por 10 UND: no se sabe cuánto falta', 'se compra en otra unidad');
rollback to en_und;
select pg_temp.compra('oc1', 1, '{a}', 'ALCANZA', 'caja');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 10 oc1', 'y con «alcanza» va entero — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 6. Lo que se pasa del metrado
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por) values ('CHK668_A', pg_temp.id('m1'), 8, pg_temp.id('diseno'));
select pg_temp.pide('a', 'm1', 10, null);
savepoint pasado;
select test.debe_fallar($$select pg_temp.compra('oc1', 7, '{a}')$$, 'pide 10 y el metrado dice 8: comprar 7 no lo salta', 'metrado');
rollback to nada;

-- ============================================ 7. Gerencia anula la primera OC
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
select pg_temp.entra('gerente');
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc1') and c.aprobacion = 'POR_APROBAR';
select public.anular_orden_compra(pg_temp.id('oc1'), 'El proveedor cerró su local');
reset role;
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 por comprar, +3 por comprar', 'las dos partes quedan libres — ' || pg_temp.esta('a'));
select pg_temp.compra('oc2', 10, '{a,a2}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc2, +3 oc2', 'y se compran juntas — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 8. Se corrige la cantidad de la OC
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.compra('oc1', 10, '{a,b}');
savepoint entera;
select pg_temp.corrige(4, 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 4 oc1, +1 por comprar' and pg_temp.esta('b') = 'EN_ATENCION +5 por comprar', 'baja de 10 a 4: de A falta 1 y de B todo — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to entera;
select pg_temp.corrige(4, null);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 5 oc1' and pg_temp.esta('b') = 'EN_ATENCION 5 oc1', 'sin decirlo, como siempre — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 9. Y lo que ya no llega de la primera
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 6);
select pg_temp.entra('comprador');
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle('oc1'), 'El proveedor ya no tiene stock');
reset role;
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 6 oc1, +3 por comprar, 1 por comprar', 'llegaron 6 de 7: falta 1 más, no 4 — ' || pg_temp.esta('a'));
select test.afirmar((select cuerpo from public.notificaciones where usuario_id = pg_temp.id('requerimientos') and origen_id = pg_temp.id('a') and titulo like 'Por comprar otra vez: %') like '1 UND de%', 'y el aviso dice 1');
rollback to nada;

-- ============================================ 10. El material con la unidad por confirmar se compra en la que se pidió
insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente)
select pg_temp.id('pend'), 'CHK668-pend', 'Plancha de prueba 668', m.categoria_id, m.unidad_medida_id, true from public.materiales m where m.id = pg_temp.id('m1');
create or replace function pg_temp.pide_sin_revisar(p_rq text, p_cantidad numeric, p_unidad text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('requerimientos');
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK668_' || upper(p_rq), 'Planchas para la prueba 668', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pend'), 'cantidad', p_cantidad, 'unidad_medida_id', (select id from public.unidades_medida where codigo = p_unidad))));
  reset role;
  -- Ya pasó el plazo de Almacén: Logística sigue con su motivo (regla 17).
  set local session_replication_role = replica;
  update public.requerimientos set creado_en = now() - interval '10 days' where id = pg_temp.id(p_rq);
  set local session_replication_role = origin;
  perform pg_temp.entra('comprador');
  perform public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id(p_rq), 'El proveedor cierra hoy y no llega');
  reset role;
end $$;
create or replace function pg_temp.compra_en(p_oc text, p_cantidad numeric, p_insumos text[], p_unidad text) returns void language plpgsql as $$
declare v_insumos constant jsonb := pg_temp.insumos(p_insumos);
begin
  perform pg_temp.entra('comprador');
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pend'), 'cantidad', p_cantidad, 'precio', 6, 'insumos', v_insumos, 'resto', 'DESPUES', 'unidad', p_unidad)),
    pg_temp.id('proveedor'), 'COT-668-' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  reset role;
end $$;
create or replace function pg_temp.unidad() returns text language sql security definer as $$
  select u.codigo || case when m.unidad_pendiente then ' por confirmar' else '' end
    from public.materiales m join public.unidades_medida u on u.id = m.unidad_medida_id where m.id = pg_temp.id('pend');
$$;
select pg_temp.pide_sin_revisar('a', 10, 'KG');
savepoint por_confirmar;
select pg_temp.compra_en('oc1', 7, '{a}', 'KG');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 por comprar' and pg_temp.unidad() = 'KG por confirmar',
  'pedido en KG y figuraba en UND por confirmar: se compran 7 KG y quedan 3 — ' || pg_temp.esta('a') || ' · ' || pg_temp.unidad());
select pg_temp.compra_en('oc2', 3, '{a2}', 'KG');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 oc2', 'y las otras 3, en otra — ' || pg_temp.esta('a'));
rollback to por_confirmar;
select pg_temp.pide_sin_revisar('b', 4, 'KG');
select pg_temp.compra_en('oc1', 7, '{b,a}', 'KG');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 4 oc1' and pg_temp.esta('a') = 'EN_ATENCION 3 oc1, +7 por comprar', 'con dos requerimientos en la misma unidad, igual — ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('a'));
rollback to por_confirmar;
select pg_temp.pide_sin_revisar('b', 4, 'UND');
savepoint en_dos;
select test.debe_fallar($$select pg_temp.compra_en('oc1', 7, '{b,a}', 'KG')$$, 'pedido en KG y en UND no se suma', 'se pidió en KG y en UND');
rollback to en_dos;
select test.debe_fallar($$select pg_temp.compra_en('oc1', 3, '{a,b}', 'KG')$$, 'ni aunque la cantidad solo alcance para el primero', 'se pidió en KG y en UND');
rollback to por_confirmar;
update public.materiales set unidad_pendiente = false where id = pg_temp.id('pend');
savepoint confirmada;
select test.debe_fallar($$select pg_temp.compra_en('oc1', 7, '{a}', 'KG')$$, 'Almacén la confirmó en UND con la ventana abierta: se lo dice', 'La orden no salió');
rollback to nada;

-- ============================================ 11. La cantidad de la OC vuelve a subir, o baja dos veces
select pg_temp.pide('a', 'm1', 10);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.compra('oc1', 7, '{a,b}');
savepoint a_medias;
select pg_temp.corrige(12, 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, 3 oc1' and pg_temp.esta('b') = 'EN_ATENCION 2 oc1, +3 por comprar',
  'de 7 a 12: compra primero las 3 de A, que pidió antes, y 2 de B — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
select test.afirmar(position(pg_temp.numero('b') in pg_temp.motivo('oc1')) > 0, 'y la OC dice que también atiende a B — ' || pg_temp.motivo('oc1'));
rollback to a_medias;
select pg_temp.corrige(15, null);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, 3 oc1' and pg_temp.esta('b') = 'EN_ATENCION 5 oc1' and pg_temp.dice('oc1') = 'nada',
  'de 7 a 15: alcanza para todo y nada queda por comprar dos veces — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b') || ' · ' || pg_temp.dice('oc1'));
rollback to a_medias;
select pg_temp.compra('oc2', 3, '{a2}');
select pg_temp.corrige(12, 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 oc2' and pg_temp.esta('b') = 'EN_ATENCION 5 oc1', 'lo que ya va en otra OC no vuelve — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to a_medias;
select pg_temp.corrige(5, 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 5 oc1, +5 por comprar', 'baja otra vez: se suma a lo que ya estaba aparte — ' || pg_temp.esta('a'));
rollback to nada;

-- B quedó entero para otra compra, el área pide más y se pasa del metrado: espera a Requerimientos, y la OC se corrige igual.
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por) values ('CHK668_B', pg_temp.id('m1'), 5, pg_temp.id('diseno'));
select pg_temp.pide('a', 'm1', 10);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.compra('oc1', 7, '{a,b}');
select pg_temp.corrige_rq('b', 1, 8);
select pg_temp.corrige(18, null);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, 3 oc1' and pg_temp.esta('b') = 'SIN_STOCK +8 por comprar', 'el que se pasa del metrado sigue aparte, sin frenar la corrección — '
  || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 12. Cambiar lo que se eligió
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}', 'ALCANZA');
select test.afirmar(pg_temp.dice('oc1') = 'corto 3: 10', 'compró 7 de las 10 que piden: la lista lo dice — ' || pg_temp.dice('oc1'));
select test.afirmar(pg_temp.cambia('oc1', 'DESPUES') = 1 and pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 por comprar' and pg_temp.dice('oc1') = 'corto 0: 7, +3',
  'era por error: las otras 3 vuelven a «por comprar» — ' || pg_temp.esta('a') || ' · ' || pg_temp.dice('oc1'));
select test.afirmar(pg_temp.cambia('oc1', 'DESPUES') = 0, 'repetirlo no cambia nada, y se sabe');
select test.afirmar(pg_temp.cambia('oc1', 'ALCANZA') = 1 and pg_temp.esta('a') = 'EN_ATENCION 7 oc1, 3 oc1', 'y al revés: con esto alcanza — ' || pg_temp.esta('a'));
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 7);
savepoint recibida;
select test.afirmar(pg_temp.cambia('oc1', 'DESPUES') = 1 and pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +3 por comprar', 'también con la OC ya recibida — ' || pg_temp.esta('a'));
rollback to recibida;
select test.debe_fallar($$select pg_temp.cambia('oc1', null)$$, 'sin decir qué, no', 'Di si lo que falta');
rollback to recibida;
select pg_temp.entra('comprador');
select test.debe_fallar(format('select public.cambiar_lo_que_no_se_compra(%L, %L)', pg_temp.id('oc1'), jsonb_build_array(jsonb_build_object('detalle_id', gen_random_uuid(), 'resto', 'DESPUES'))),
  'una línea de otra OC no entra', 'ya no está en la');
reset role;
rollback to nada;
-- Lo que B ya se llevó es suyo: no pasa a A, que pidió antes.
select pg_temp.pide('a', 'm1', 10);
select pg_temp.pide('b', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a,b}', 'ALCANZA');
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 7);
select pg_temp.sale('b', 5);
select test.afirmar(pg_temp.dice('oc1') = 'corto 13: 10, 5', 'llegaron 7 y B se llevó 5: faltan 13 — ' || pg_temp.dice('oc1'));
select pg_temp.cambia('oc1', 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 2 oc1, +8 por comprar' and pg_temp.esta('b') = 'EN_ATENCION 5 oc1, +5 por comprar', 'B se queda con sus 5 y a A le tocan las otras 2 — '
  || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;
-- De las 7 llegaron 4 y las otras 3 ya no llegan: con «alcanza», lo corto se cuenta sobre 4.
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}', 'ALCANZA');
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 4);
select pg_temp.entra('comprador');
select public.dejar_de_esperar_lo_que_falta(pg_temp.detalle('oc1'), 'El proveedor ya no tiene stock');
reset role;
select pg_temp.cambia('oc1', 'DESPUES');
select test.afirmar((select sum(l.cantidad) filter (where l.orden_compra_id is null) = 6 and sum(l.cantidad) = 10 from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('a')),
  'llegaron 4 de 10: quedan 6 por comprar, ni una más — ' || pg_temp.esta('a'));
rollback to nada;
-- La anulada ya no compra nada.
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
select pg_temp.entra('gerente');
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc1') and c.aprobacion = 'POR_APROBAR';
select set_config('prueba.detalle', pg_temp.detalle('oc1')::text, true);
select public.anular_orden_compra(pg_temp.id('oc1'), 'El proveedor cerró su local');
select pg_temp.entra('comprador');
select test.debe_fallar(format('select public.cambiar_lo_que_no_se_compra(%L, %L)', pg_temp.id('oc1'), jsonb_build_array(jsonb_build_object('detalle_id', current_setting('prueba.detalle'), 'resto', 'DESPUES'))),
  'de la anulada no se cambia nada', 'está anulada');
reset role;
rollback to nada;

-- ============================================ 13. La parte no crece ni se cierra callada
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
savepoint parte;
select test.debe_fallar($$select pg_temp.corrige_rq('a', 2, 20)$$, 'la parte que quedó por comprar no crece', 'su cantidad solo puede bajar');
rollback to parte;
select pg_temp.corrige_rq('a', 2, 1);
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, +1 por comprar', 'pero sí baja — ' || pg_temp.esta('a'));
rollback to parte;
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 7);
select pg_temp.entra('almacenero');
savepoint listo;
select test.debe_fallar(format('select public.rq_marcar_listo_en_almacen(%L, null)', pg_temp.id('a')), 'quedan 3 por comprar: listo, solo diciendo por qué', 'todavía queda por comprar');
select test.debe_fallar(format('select public.rq_marcar_listo_en_almacen(%L, ''ya está'')', pg_temp.id('a')), 'con dos palabras tampoco', 'todavía queda por comprar');
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), 'El área dice que con 7 termina la unidad');
reset role;
select test.afirmar(pg_temp.esta('a') = 'LISTO_EN_ALMACEN 7 oc1, +3 por comprar', 'con la nota sí queda listo — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 14. El mismo envío, con otra respuesta
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}', 'ALCANZA');
select test.debe_fallar($$select pg_temp.compra('oc1', 7, '{a}', 'DESPUES')$$, 'cambió de respuesta y volvió a enviar: no dice que quedó así', 'ya quedó registrada como OC-');
rollback to nada;

-- ============================================ 15. El requerimiento de Administración
insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, de_oficina)
select pg_temp.id('papel'), 'CHK668-papel', 'Papel de prueba 668', m.categoria_id, m.unidad_medida_id, true from public.materiales m where m.id = pg_temp.id('m1');
select pg_temp.entra('administracion');
select public.emitir_requerimiento(pg_temp.id('a'), 'ADMINISTRACION', (select id from public.areas where codigo = 'ADM'), 'OFICINA', 'Papel para la oficina del mes', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('papel'), 'cantidad', 10)));
select pg_temp.entra('almacenero');
select public.rq_revisar_stock(pg_temp.id('a'), jsonb_build_array(jsonb_build_object('item', 1, 'en_stock', 0)), null);
select pg_temp.entra('administracion');
select public.emitir_compra_de_requerimientos(pg_temp.id('oc1'),
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('papel'), 'cantidad', 10, 'precio', 40, 'insumos', pg_temp.insumos('{a}'))),
  pg_temp.id('proveedor'), 'COT-668-oc1', null, 'CONTADO', 0, 'PEN', true);
reset role;
select pg_temp.corrige(9, 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 9 oc1, +1 por comprar', 'Logística corrige la OC de Administración — ' || pg_temp.esta('a'));
select test.afirmar((select cuerpo like 'Queda por comprar 1 UND de Papel de prueba 668: en la OC-% no alcanzó.' from public.notificaciones
   where usuario_id = pg_temp.id('administracion') and origen_id = pg_temp.id('a') and titulo = 'Requerimiento por comprar: ' || pg_temp.numero('a') and leida_en is null
   order by creado_en desc limit 1), 'y Administración, que es quien lo compra, se entera');
select test.afirmar(pg_temp.dice('oc1') = 'nada' and pg_temp.dice('oc1', true, 'administracion') = 'corto 0: 9, +1', 'la lista se lo dice a Administración y no a Logística, que no puede comprarlo — '
  || pg_temp.dice('oc1') || ' · ' || pg_temp.dice('oc1', true, 'administracion'));
select test.afirmar(pg_temp.dice('oc1', false) = 'corto 0: 9, +1', 'pero al corregir la OC, Logística sí ve para quién compra: si no, la bajaba sin que nadie le preguntara — '
  || coalesce(pg_temp.dice('oc1', false), 'nada'));
select test.debe_fallar($$select pg_temp.cambia('oc1', 'ALCANZA')$$, 'ni lo cambia Logística', 'permiso');
select pg_temp.cambia('oc1', 'ALCANZA', 'administracion');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 9 oc1, 1 oc1', 'Administración sí — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 16. El código de la orden es el de sus requerimientos
-- Entró solo A: el código es el suyo. Si después alcanza para B, es de los dos y no tiene uno propio.
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.compra('oc1', 5, '{a,b}');
select test.afirmar(pg_temp.codigo('oc1') = 'CHK668_A' and pg_temp.motivo('oc1') like 'Atiende el requerimiento %', 'con 5 compra solo para A — ' || coalesce(pg_temp.codigo('oc1'), 'sin código'));
savepoint uno;
select pg_temp.corrige(10, null);
select test.afirmar(pg_temp.codigo('oc1') is null and pg_temp.motivo('oc1') like 'Atiende los requerimientos %', 'con 10 compra para los dos: sin código propio — ' || coalesce(pg_temp.codigo('oc1'), 'sin código'));
rollback to uno;
select pg_temp.cambia('oc1', 'ALCANZA');
select test.afirmar(pg_temp.codigo('oc1') is null, 'y con «alcanza», también — ' || coalesce(pg_temp.codigo('oc1'), 'sin código'));
rollback to uno;
select pg_temp.corrige(10, null);
update pg_temp.claves set id = gen_random_uuid() where clave = 'corrección a 5';
select pg_temp.corrige(5, 'DESPUES');
select test.afirmar(pg_temp.codigo('oc1') = 'CHK668_A' and pg_temp.esta('b') like '% +5 por comprar',
  'si vuelve a comprar solo para A, vuelve a ser el de A — ' || coalesce(pg_temp.codigo('oc1'), 'sin código') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 16b. El reparto no se da vuelta al subir la cantidad
-- A pidió antes, pero la orden compró primero para B. Subirla a 8 le da a A lo que sobra: a B no se le quita nada.
select pg_temp.pide('a', 'm1', 6);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 7, '{b,a}');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 3 oc1, +3 por comprar' and pg_temp.esta('b') = 'EN_ATENCION 4 oc1', 'compra 4 para B y 3 para A — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
savepoint reparto;
select pg_temp.corrige(8, 'DESPUES');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 4 oc1' and (select sum(l.cantidad) filter (where l.orden_compra_id is null) = 2 and sum(l.cantidad) = 6 from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('a')),
  'con 8, a B no se le quita nada y a A le quedan 2 — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to reparto;
select pg_temp.cambia('oc1', 'ALCANZA');
select pg_temp.cambia('oc1', 'DESPUES');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 3 oc1, +3 por comprar' and pg_temp.esta('b') = 'EN_ATENCION 4 oc1', 'ir y volver deja lo mismo — ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('b'));
rollback to nada;

-- ============================================ 17. Al que se queda fuera se le exige lo mismo
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.compra('oc2', 5, '{b}');
select test.debe_fallar($$select pg_temp.compra('oc1', 5, '{a,b}')$$, 'B ya se compró con la ventana abierta: no queda marcado como si no hubiera alcanzado', 'Ya va en otra compra');
rollback to nada;
select pg_temp.pide('a', 'm1', 5);
select pg_temp.pide('b', 'm1', 5);
select pg_temp.entra('requerimientos');
select public.anular_requerimiento(pg_temp.id('b'), 'El área ya no lo necesita');
reset role;
select test.debe_fallar($$select pg_temp.compra('oc1', 5, '{a,b}')$$, 'B se anuló: queda congelado', 'Ya no se compra para');
rollback to nada;

-- ============================================ 18. Lo que se le guarda al que ya está listo no es de los demás
-- Compró 7 para A (6) y B (4) y se dijo que alcanzaba. A está listo y no ha recogido: a B le siguen faltando 3.
select pg_temp.pide('a', 'm1', 6);
select pg_temp.pide('b', 'm1', 4);
select pg_temp.compra('oc1', 7, '{a,b}', 'ALCANZA');
select test.afirmar(pg_temp.dice('oc1') = 'corto 3: 6, 4', 'compró 7 de 10 — ' || coalesce(pg_temp.dice('oc1'), 'nada'));
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 7);
select pg_temp.entra('almacenero');
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), 'Están los 6 en la entrada');
reset role;
select test.afirmar(pg_temp.dice('oc1') = 'corto 3: 4', 'listo A y sin recoger, a B le faltan 3 y se siguen pudiendo comprar — ' || coalesce(pg_temp.dice('oc1'), 'nada'));
select pg_temp.cambia('oc1', 'DESPUES');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION 1 oc1, +3 por comprar' and pg_temp.esta('a') = 'LISTO_EN_ALMACEN 6 oc1', 'quedan 3 por comprar y a A no se le toca nada — ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('a'));
rollback to nada;

-- Y si el listo es el que pidió después, también: lo que llegó se le guarda a él, y al otro le falta lo suyo.
select pg_temp.pide('b', 'm1', 6);
select pg_temp.pide('a', 'm1', 6);
select pg_temp.compra('oc1', 6, '{b,a}', 'ALCANZA');
select pg_temp.la_deja('oc1');
select pg_temp.llegan('oc1', 6);
select pg_temp.entra('almacenero');
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), 'Están los 6 en la entrada');
reset role;
select test.afirmar(pg_temp.dice('oc1') = 'corto 6: 6', 'los 6 son de A, que está listo: a B le faltan 6 — ' || coalesce(pg_temp.dice('oc1'), 'nada'));
select pg_temp.cambia('oc1', 'DESPUES');
select test.afirmar(pg_temp.esta('b') = 'EN_ATENCION +6 por comprar' and pg_temp.esta('a') = 'LISTO_EN_ALMACEN 6 oc1', 'y se pueden comprar — ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('a'));
rollback to nada;
-- Listo sin lo que no se compró: se le separa lo que había, no lo pedido.
select pg_temp.pide('b', 'm1', 6);
select pg_temp.pide('a', 'm1', 10, 4);
select pg_temp.compra('oc1', 6, '{b,a}', 'DESPUES');
select pg_temp.entra('almacenero');
select public.rq_marcar_listo_en_almacen(pg_temp.id('a'), 'El área se arregla con las 4 que hay');
reset role;
select test.afirmar(pg_temp.para_recoger('a') = '0 · separado 4', 'se separan las 4 que había — ' || pg_temp.para_recoger('a'));
rollback to nada;

-- ============================================ 19. La orden que ya compra de más para lo que quedó aparte
-- La primera sube a 10 cuando los otros 3 ya van en la segunda; si Gerencia rechaza la segunda, caben en la primera.
select pg_temp.pide('a', 'm1', 10);
select pg_temp.compra('oc1', 7, '{a}');
select pg_temp.compra('oc2', 3, '{a2}');
select pg_temp.corrige(10, null);
select pg_temp.entra('gerente');
select public.rechazar_compra(pg_temp.id('oc2'), 'Ya lo compra la otra orden');
select pg_temp.entra('comprador');
select test.afirmar((select min(i.compra) = 10 and min(i.corto) = 0 and sum(i.falta) filter (where i.aparte) = 3 from public.insumos_de_las_compras(array[pg_temp.id('oc1')], true) i),
  'dice que compra 10, y no 7, con los 3 todavía por comprar');
reset role;
select pg_temp.cambia('oc1', 'ALCANZA');
select test.afirmar(pg_temp.esta('a') = 'EN_ATENCION 7 oc1, 3 oc1', 'y con «alcanza» los toma — ' || pg_temp.esta('a'));
rollback to nada;

-- ============================================ 20. Las puertas
select test.afirmar(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f || ' no se llama desde la aplicación')
  from unnest(array['public.separar_lo_que_se_compra_despues(uuid, uuid[])', 'public.compra_con_lo_que_alcanza(jsonb)', 'public.lo_comprado_que_ya_es_suyo(uuid)',
                    'public.juntar_lo_que_va_aparte(uuid, boolean)', 'public.repartir_lo_que_compra(uuid, text)', 'public.rehacer_para_quien_es_la_compra(uuid)']) f;
select test.afirmar(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f || ' la llama una sesión, no anon')
  from unnest(array['public.cambiar_lo_que_no_se_compra(uuid, jsonb)', 'public.insumos_de_las_compras(uuid[], boolean)']) f;
select pg_temp.pide('a', 'm1', 10);
select pg_temp.entra('almacenero');
select test.debe_fallar(format('select public.emitir_compra_de_requerimientos(%L, %L, %L, ''COT'', null, ''CONTADO'', 0, ''PEN'', true)', pg_temp.id('oc1'),
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 7, 'precio', 40, 'insumos', pg_temp.insumos('{a}'), 'resto', 'DESPUES')), pg_temp.id('proveedor')),
  'Almacén no emite órdenes de compra', 'permiso');
select test.debe_fallar(format('select public.cambiar_lo_que_no_se_compra(%L, ''[]'')', pg_temp.id('oc1')), 'ni cambia lo que no compran', 'permiso');
select test.debe_fallar(format('select * from public.insumos_de_las_compras(array[%L]::uuid[], true)', pg_temp.id('oc1')), 'ni las mira por aquí', 'permiso');
reset role;

rollback;
