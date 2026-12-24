-- Lo que Almacén le presta a otro código ya salió del almacén: lo que después vuelve al proveedor sale
-- de lo que queda, que es de los demás (migración 20270126103000, supervisión del 23/12/2026). Antes
-- se separaba más de lo que había, y a quien le faltaba le decía que ya le había llegado todo.
--   1. Se presta lo de B y vuelve parte: se le dice a A, que deja de estar listo. Con reposición del
--      proveedor, del préstamo, y sin ninguna.
--   2. Lo mismo al revés, prestado lo de A, que pidió antes.
--   3. Almacén no puede devolver de la compra lo que está prestado; lo que el otro regresa, sí.
--   4. El dueño ya se cerró cuando llega la reposición: sale con su propio requerimiento.
--   5. Un préstamo ya repuesto: lo que el dueño recogió antes cuenta, y si ya se cerró no se le
--      guarda nada. Con dos préstamos, igual.
--   6. Una salida que tomó de dos códigos.
--   7. Lo que sale con otro requerimiento de la misma compra: con la compra completa o corta, con el
--      dueño listo o no, y con dos dueños (20270126104000).
--   8. Lo prestado era del stock de Almacén y no de la compra.
--   9. Anular lo que ya salió otra vez, reponer lo de un requerimiento abierto y otro cerrado, lo
--      prestado de cada insumo y lo que dice el recorrido (20270126104000).
--  10. Las cuentas de dentro siguen cerradas.
-- A es de la unidad CHK665_A y B, más nuevo, de la CHK665_B; se presta a la CHK665_C. Entre paso y
-- paso pasa una hora, como en el taller. Con la cuenta de cada puesto —nunca ADMIN— y
-- `set local role authenticated`. Termina en rollback.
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
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG'] loop
    insert into auth.users (id, email) values (pg_temp.id(lower(split_part(v, ':', 1))), lower(replace(v, ':', '.')) || '.665@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select pg_temp.id(lower(split_part(v, ':', 1))), split_part(v, ':', 1), 'Check 665', lower(replace(v, ':', '.')) || '.665@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
  end loop;
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  select pg_temp.id('m1'), 'CHK665-1', 'Disco de prueba 665',
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND');
  -- Otra marca, para cuando no se compra lo pedido.
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  select pg_temp.id('m2'), 'CHK665-2', 'Disco de otra marca 665',
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND');
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  values ('CHK-665', 'CAMION', 'Volvo', 'CHK665_A', true), ('CHK-666', 'CAMION', 'Volvo', 'CHK665_B', true),
         ('CHK-667', 'CAMION', 'Volvo', 'CHK665_C', true);
  insert into public.proveedores (id, numero_documento, razon_social, direccion, telefono)
  select pg_temp.id('proveedor'), '2060000665' || d, 'PROVEEDOR DE PRUEBA 665', 'Av. Argentina 665, Lima', '999 665 665' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000665' || d) limit 1;
end $$;

-- Pasa una hora y entra la cuenta del puesto. En una transacción todo lleva la misma hora, y qué fue
-- antes y qué después es lo que aquí se prueba.
create or replace function pg_temp.pasa_una_hora() returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.notificaciones set creado_en = creado_en - interval '1 hour' where creado_en = now();
  update public.movimientos_materiales set registrado_en = registrado_en - interval '1 hour', cargado_en = cargado_en - interval '1 hour',
         reposicion_cancelada_en = reposicion_cancelada_en - interval '1 hour'
   where material_id in (pg_temp.id('m1'), pg_temp.id('m2'));
  update public.requerimientos set entregado_en = entregado_en - interval '1 hour', listo_en_almacen_en = listo_en_almacen_en - interval '1 hour'
   where id in (select c.id from pg_temp.claves c);
  update public.requerimiento_lineas set atendida_en = atendida_en - interval '1 hour' where requerimiento_id in (select c.id from pg_temp.claves c);
  update public.prestamos_entre_codigos set registrado_en = registrado_en - interval '1 hour', repuesto_en = repuesto_en - interval '1 hour'
   where material_id in (pg_temp.id('m1'), pg_temp.id('m2'));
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
create or replace function pg_temp.pide(p_rq text, p_cantidad numeric, p_en_stock numeric default 0, p_codigo text default null) returns void language plpgsql as $$
begin
  perform pg_temp.entra('requerimientos');
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK665_' || upper(coalesce(p_codigo, p_rq)), 'Discos para la prueba 665', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', p_cantidad)));
  perform pg_temp.entra('almacenero');
  perform public.rq_revisar_stock(pg_temp.id(p_rq), jsonb_build_array(jsonb_build_object('item', 1, 'en_stock', p_en_stock)), null);
  reset role;
end $$;
-- Logística compra lo que está por comprar en una sola línea, y el conductor la deja en Almacén.
create or replace function pg_temp.compra(p_oc text, p_cantidad numeric, p_material text default 'm1') returns void language plpgsql as $$
declare v_insumos jsonb;
begin
  select jsonb_agg(l.id order by r.numero, l.item) into v_insumos from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where r.id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'), pg_temp.id('a2'), pg_temp.id('repone b')) and l.orden_compra_detalle_id is null;
  perform pg_temp.entra('comprador');
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 40, 'insumos', v_insumos)),
    pg_temp.id('proveedor'), 'COT-665-' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  set constraints all immediate;
  set constraints all deferred;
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
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-665');
  -- El aviso de lo que llegó sale al cerrar la recepción, en un disparador diferido.
  set constraints all immediate;
  set constraints all deferred;
  reset role;
end $$;
create or replace function pg_temp.foto(p_clave text) returns text language plpgsql as $$
declare v_foto constant text := pg_temp.id('almacenero') || '/' || pg_temp.id(p_clave) || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, pg_temp.id('almacenero'), pg_temp.id('almacenero')::text, '{"mimetype": "image/jpeg", "size": 2048}');
  return v_foto;
end $$;
create or replace function pg_temp.recoge(p_rq text, p_cantidad numeric) returns void language plpgsql as $$
declare v_foto constant text := pg_temp.foto('salida ' || p_rq);
begin
  perform pg_temp.entra('almacenero');
  perform public.registrar_salida_material(pg_temp.id('salida ' || p_rq), pg_temp.id('m1'), p_cantidad, null, null, 'Salida de prueba 665', 'Operario 665', v_foto, pg_temp.linea(p_rq));
  reset role;
end $$;
create or replace function pg_temp.vuelven(p_cantidad numeric, p_repone boolean) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.devolver_al_proveedor(pg_temp.id('devolución'), pg_temp.id('llegada oc1'), p_cantidad, 'GR-665-1', 'Llegaron rajados', p_repone);
  reset role;
end $$;
create or replace function pg_temp.repuesto(p_cantidad numeric) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.recibir_reposicion(pg_temp.id('repuesto'), pg_temp.id('devolución'), p_cantidad, 'GR-665-2');
  reset role;
end $$;
create or replace function pg_temp.lista(p_rq text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(p_rq), 'Lo que hay');
  reset role;
end $$;
create or replace function pg_temp.cierra(p_rq text) returns void language plpgsql as $$
begin
  perform pg_temp.entra('almacenero');
  perform public.rq_entregar_con_faltante(pg_temp.id(p_rq), 'Lo recogió el operario 665', 'Con eso avanza el taller');
  reset role;
end $$;
-- Almacén le presta a CHK665_C lo que tenían separado otros: «b:5», «a:3,b:2». Con `p_rq`, sale con ese
-- requerimiento.
create or replace function pg_temp.presta(p_dueno text, p_cantidad numeric, p_clave text default null, p_de text default null, p_rq text default null, p_sale numeric default null, p_material text default 'm1') returns void language plpgsql as $$
declare v_clave constant text := 'préstamo ' || coalesce(p_clave, p_dueno);
        v_foto constant text := pg_temp.foto(v_clave);
        v_de jsonb;
begin
  select jsonb_agg(jsonb_build_object('codigo', 'CHK665_' || upper(split_part(x, ':', 1)), 'cantidad', split_part(x, ':', 2)::numeric)) into v_de
    from regexp_split_to_table(coalesce(p_de, p_dueno || ':' || p_cantidad), ',') x;
  perform pg_temp.entra('almacenero');
  perform public.registrar_prestamo_entre_codigos(pg_temp.id(v_clave), pg_temp.id(p_material), coalesce(p_sale, p_cantidad), null, case when p_rq is null then 'CHK665_C' end,
    'Salida de prueba 665', 'Operario 665', v_foto, case when p_rq is not null then pg_temp.linea(p_rq) end, v_de, 'La unidad C sale hoy y lo necesita');
  reset role;
end $$;
-- Requerimientos pide la reposición, llega de otra compra y Almacén la deja lista.
create or replace function pg_temp.repone(p_dueno text, p_cantidad numeric, p_clave text default null) returns void language plpgsql as $$
declare v_rq constant text := 'repone ' || coalesce(p_clave, p_dueno);
begin
  perform pg_temp.entra('requerimientos');
  perform public.registrar_rq_de_reposicion(pg_temp.prestamo(coalesce(p_clave, p_dueno)), pg_temp.id(v_rq), (select id from public.areas where codigo = 'MTZ'), 'Reposición de lo prestado', null);
  perform pg_temp.entra('almacenero');
  perform public.rq_revisar_stock(pg_temp.id(v_rq), '[{"item": 1, "en_stock": 0}]', null);
  perform public.registrar_ingreso_almacen(pg_temp.id('entra ' || v_rq), pg_temp.id('m1'), p_cantidad, 'INGRESO_GENERAL', 'GR 665-9 ' || v_rq, null, 'PEN', null);
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(v_rq), null);
  -- El préstamo se cierra al final de la transacción: aquí se adelanta.
  set constraints all immediate;
  set constraints all deferred;
  reset role;
end $$;
create or replace function pg_temp.prestamo(p_dueno text) returns uuid language sql security definer as $$
  select id from public.prestamos_entre_codigos where movimiento_id = pg_temp.id('préstamo ' || p_dueno);
$$;

-- Lo que se mira: lo que hay en el almacén, lo separado para cada código como lo lee Almacén, y de
-- cada requerimiento su estado y «pedido/llegado».
create or replace function pg_temp.almacen() returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.entra('almacenero');
  select 'hay ' || trim_scale(s.existencia) || ', separado ' || trim_scale(s.separado) || coalesce(' (' ||
           (select string_agg(right(c ->> 'codigo', 1) || ' ' || trim_scale((c ->> 'cantidad')::numeric), ', ' order by c ->> 'codigo') from jsonb_array_elements(s.por_codigo) c) || ')', '')
    into v from public.stock_libre_en_almacen(array[pg_temp.id('m1')]) s;
  reset role;
  return v;
end $$;
create or replace function pg_temp.esta(p_rq text) returns text language sql security definer as $$
  select r.estado || ' ' || string_agg(trim_scale(l.cantidad::numeric) || '/' || case when l.orden_compra_detalle_id is null then 'por comprar' else trim_scale(x.llegado)::text end, ', ' order by l.item)
    from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
    left join lateral (select y.llegado from public.llegado_de_la_linea_de_compra(l.orden_compra_detalle_id,
                                (select k.neto from public.cuenta_de_la_linea_de_compra(l.orden_compra_detalle_id) k)) y where y.linea_id = l.id) x on true
   where r.id = pg_temp.id(p_rq) group by r.estado;
$$;
-- Quién lo tiene en su recorrido, y qué espera.
create or replace function pg_temp.espera(p_rq text) returns text language sql as $$
  select x.puesto || ' ' || x.espera from public.recorrido_de_requerimientos(array[pg_temp.id(p_rq)]) x where x.situacion = 'AHORA';
$$;
create or replace function pg_temp.espera_quien(p_rq text) returns text language sql as $$
  select x.puesto from public.recorrido_de_requerimientos(array[pg_temp.id(p_rq)]) x where x.situacion = 'AHORA';
$$;
create or replace function pg_temp.avisos(p_rq text) returns text language sql security definer as $$
  select coalesce(string_agg(split_part(n.titulo, ':', 1), ' | ' order by n.titulo), 'nada')
    from public.notificaciones n where n.usuario_id = pg_temp.id('requerimientos') and n.origen_id = pg_temp.id(p_rq) and n.creado_en = now();
$$;
create or replace function pg_temp.igual(p_es text, p_debe text, p_que text) returns void language plpgsql as $$
begin
  perform test.afirmar(p_es = p_debe, p_que || case when p_es = p_debe then '' else format(' (es «%s», debe ser «%s»)', p_es, p_debe) end);
end $$;

savepoint nada;
-- A y B piden 5 cada uno, van en la misma línea de la OC y llegan los 10.
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.igual(pg_temp.almacen(), 'hay 10, separado 10 (A 5, B 5)', 'Llegaron los 10: 5 para cada uno');
savepoint llegaron;

-- ================================ 1. Se presta lo de B y vuelve parte: lo que se va es de A
select pg_temp.lista('a');
select pg_temp.presta('b', 5);
select pg_temp.igual(pg_temp.almacen(), 'hay 5, separado 5 (A 5)', 'Prestado lo de B, quedan los 5 de A');
savepoint prestado;
select pg_temp.vuelven(3, true);
select pg_temp.igual(pg_temp.avisos('a') || ' / ' || pg_temp.avisos('b'), 'Ya no está listo / nada', 'A quien se le fueron 3 se le dice que su requerimiento ya no está listo, y a B no');
select pg_temp.igual(pg_temp.almacen(), 'hay 2, separado 2 (A 2)', 'Vuelven 3 al proveedor: no se separan más de los 2 que hay');
select pg_temp.igual(pg_temp.esta('a') || ' · ' || pg_temp.esta('b'), 'EN_ATENCION 5/2 · EN_ATENCION 5/5', 'A espera los 3 que el proveedor repone');
savepoint vueltos;
-- El proveedor repone, y A vuelve a tener lo suyo.
select pg_temp.repuesto(3);
select pg_temp.igual(pg_temp.almacen(), 'hay 5, separado 5 (A 5)', 'Repuestos por el proveedor, los 3 son de A');
select pg_temp.igual(pg_temp.esta('a'), 'EN_ATENCION 5/5', 'Y a A ya le llegó todo');
rollback to vueltos;

-- Se repone el préstamo antes que el proveedor: B recupera sus 5, y a A le siguen faltando 3.
select pg_temp.lista('b');
select pg_temp.repone('b', 5);
select pg_temp.igual((select estado from public.prestamos_entre_codigos where id = pg_temp.prestamo('b')), 'REPUESTO', 'El préstamo quedó repuesto');
select pg_temp.igual(pg_temp.almacen(), 'hay 7, separado 7 (A 2, B 5)', 'Con la reposición, B tiene sus 5 y A sigue con 2: tampoco se separa de más');
select pg_temp.igual(pg_temp.esta('a') || ' · ' || pg_temp.esta('b'), 'EN_ATENCION 5/2 · LISTO_EN_ALMACEN 5/5', 'B sigue listo y A espera');

-- Sin reposición del proveedor, los 3 que faltan los vuelve a comprar A.
rollback to prestado;
select pg_temp.vuelven(3, false);
select pg_temp.igual(pg_temp.esta('a') || ' · ' || pg_temp.esta('b'), 'EN_ATENCION 2/2, 3/por comprar · EN_ATENCION 5/5', 'Sin reposición, A vuelve a comprar los 3; a B no se le quita nada');
select pg_temp.igual(pg_temp.almacen(), 'hay 2, separado 2 (A 2)', 'Y en el almacén, 2 separados de 2');

-- ================================ 2. Se presta lo de A, que pidió antes: lo que se va es de B
rollback to llegaron;
select pg_temp.presta('a', 5);
select pg_temp.vuelven(3, false);
select pg_temp.igual(pg_temp.almacen(), 'hay 2, separado 2 (B 2)', 'Al revés: prestado lo de A, a B le quedan los 2 que hay');
select pg_temp.igual(pg_temp.esta('a') || ' · ' || pg_temp.esta('b'), 'EN_ATENCION 5/5 · EN_ATENCION 2/2, 3/por comprar', 'Y es B quien vuelve a comprar 3');

-- ================================ 3. Lo prestado no se devuelve al proveedor desde aquí
rollback to llegaron;
-- Hay 4 más, que no vinieron de esta compra.
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('otros 4'), pg_temp.id('m1'), 4, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
-- Salen 9 para C: los 4 libres y 5 prestados de B. Entran otros 4 libres.
do $$ declare v_foto constant text := pg_temp.foto('préstamo b'); begin
  perform pg_temp.entra('almacenero');
  perform public.registrar_prestamo_entre_codigos(pg_temp.id('préstamo b'), pg_temp.id('m1'), 9, null, 'CHK665_C', 'Salida de prueba 665', 'Operario 665', v_foto, null,
    '[{"codigo": "CHK665_B", "cantidad": 5}]', 'La unidad C sale hoy y lo necesita');
end $$;
select public.registrar_ingreso_almacen(pg_temp.id('y otros 4'), pg_temp.id('m1'), 4, 'INGRESO_GENERAL', 'GR 665-4', null, 'PEN', null);
select pg_temp.igual((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '5',
  'De la compra quedan 5 por devolver, aunque en el almacén haya 9: lo prestado ya salió');
select test.debe_fallar(format($q$select public.devolver_al_proveedor('%s', '%s', 6, 'GR-665-1', 'Llegaron rajados', true)$q$, pg_temp.id('devolución'), pg_temp.id('llegada oc1')),
  'No se devuelven 6', 'se prestó a otro código');
-- Si C regresa todo, no hay nada prestado: otra vez se pueden devolver los 10.
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 9, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo b'));
select pg_temp.igual((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '10',
  'Lo que C regresó sí se puede devolver');
-- Y el préstamo, anulado, no cuenta más: lo que vuelve es de B, que pidió último, como siempre.
select public.anular_prestamo_entre_codigos(pg_temp.prestamo('b'), 'La unidad C no salió hoy');
reset role;
select pg_temp.vuelven(3, true);
select pg_temp.igual(pg_temp.esta('a') || ' · ' || pg_temp.esta('b'), 'EN_ATENCION 5/5 · EN_ATENCION 5/2', 'Anulado el préstamo, los 3 que vuelven son de B');

-- ================================ 4. El dueño ya se cerró cuando llega la reposición
rollback to llegaron;
select pg_temp.presta('b', 3);
select pg_temp.lista('b');
select pg_temp.recoge('b', 2);
select pg_temp.cierra('b');
select pg_temp.repone('b', 3);
select pg_temp.vuelven(1, true);
select pg_temp.igual(pg_temp.almacen(), 'hay 7, separado 7 (A 4, B 3)', 'La reposición sale con su propio requerimiento, y lo que vuelve es de A');

-- ================================ 5. Un préstamo ya repuesto
-- B, listo, recogió 2 entre el préstamo y la reposición: de la compra ya habían salido 5 por él.
rollback to llegaron;
select pg_temp.lista('b');
select pg_temp.presta('b', 3);
select pg_temp.recoge('b', 2);
select pg_temp.vuelven(3, true);
select pg_temp.repone('b', 3);
select pg_temp.igual(pg_temp.almacen(), 'hay 5, separado 5 (A 2, B 3)', 'Lo que B recogió antes de que le repusieran también cuenta: no se separa de más');

-- Dos préstamos de B que se reponen uno por uno.
rollback to llegaron;
select pg_temp.presta('b', 2, 'b1');
select pg_temp.presta('b', 3, 'b2');
select pg_temp.vuelven(3, true);
select pg_temp.repone('b', 2, 'b1');
select pg_temp.igual(pg_temp.almacen(), 'hay 4, separado 4 (A 2, B 2)', 'Repuesto el primero de dos préstamos, lo repuesto es de B');
select pg_temp.lista('b');
select pg_temp.repone('b', 3, 'b2');
select pg_temp.igual(pg_temp.almacen(), 'hay 7, separado 7 (A 2, B 5)', 'Y repuesto el segundo, B tiene sus 5');

-- B se cierra con faltante sin recoger lo repuesto: ya no se le guarda nada, y A sigue con lo suyo.
rollback to llegaron;
select pg_temp.presta('b', 3);
select pg_temp.repone('b', 3);
select pg_temp.lista('a');
select pg_temp.lista('b');
select pg_temp.recoge('b', 1);
select pg_temp.cierra('b');
select pg_temp.vuelven(3, false);
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a'), 'hay 6, separado 5 (A 5) · LISTO_EN_ALMACEN 5/5', 'Al requerimiento ya cerrado no se le guarda nada: A sigue listo');

-- C regresa una parte después de repuesto el préstamo: B no pierde lo que ya tenía.
rollback to llegaron;
select pg_temp.presta('b', 5);
select pg_temp.vuelven(3, true);
select pg_temp.repone('b', 5);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 2, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo b'));
reset role;
select pg_temp.igual(pg_temp.almacen(), 'hay 9, separado 7 (A 2, B 5)', 'Lo que C regresa después queda libre, y B sigue con sus 5');

-- ================================ 6. Una salida que tomó de dos códigos
-- Salen 3 de A y 2 de B; C regresa 3. Siguen fuera 2, no 2 de cada uno.
rollback to llegaron;
select pg_temp.presta('a', 5, 'los dos', 'a:3,b:2');
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 3, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo los dos'));
select pg_temp.igual((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '8',
  'Si C regresó 3 de los 5 que tomó de dos códigos, se pueden devolver los 8 que hay');
reset role;

-- Salen 4 libres y 5 de B, y C regresa 4: lo que regresó puede ser lo prestado, y se devuelve.
rollback to llegaron;
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('otros 4'), pg_temp.id('m1'), 4, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
reset role;
select pg_temp.recoge('a', 5);
select pg_temp.presta('b', 9, p_de => 'b:5');
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 4, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo b'));
reset role;
select pg_temp.vuelven(4, true);
select pg_temp.igual(pg_temp.almacen(), 'hay 0, separado 0', 'Si con lo prestado salió algo libre, lo que C regresa se puede devolver al proveedor');

-- ================================ 7. Una salida con otro requerimiento de la misma compra
-- C pidió en la misma compra, que llega incompleta, y se lleva con su requerimiento lo separado de A.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 15);
select pg_temp.llegan('oc1', 10);
select pg_temp.presta('a', 5, p_rq => 'c');
select pg_temp.entra('almacenero');
select pg_temp.igual((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '5',
  'Lo que salió con el requerimiento de C se cuenta una sola vez: se pueden devolver los 5 que hay');
reset role;
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('b') || ' · ' || pg_temp.esta('c'), 'hay 5, separado 5 (B 5) · EN_ATENCION 5/5 · EN_ATENCION 5/5',
  'Los 5 que quedan son de B, y C ya no espera nada de la compra');
savepoint llevado;
select pg_temp.vuelven(3, true);
select pg_temp.igual(pg_temp.almacen(), 'hay 2, separado 2 (B 2)', 'Si vuelven 3 al proveedor, son de B: a A no le queda nada en el almacén');
rollback to llevado;
select pg_temp.repone('a', 5);
select pg_temp.igual(pg_temp.almacen(), 'hay 10, separado 10 (A 5, B 5)', 'La reposición es de A');

-- La compra fue corta: no falta llegar nada, y lo que C se llevó se le repone a A.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 8);
select pg_temp.llegan('oc1', 8);
select pg_temp.presta('a', 2, p_rq => 'c', p_sale => 5);
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('c'), 'hay 3, separado 3 (A 3) · EN_ATENCION 5/5 · EN_ATENCION 5/5',
  'Compra corta: a A se le deben 2 y le quedan sus 3');
select pg_temp.repone('a', 2);
select pg_temp.igual(pg_temp.almacen(), 'hay 5, separado 5 (A 5)', 'Repuestos, A tiene los 5');

-- A ya estaba listo, y después llega el resto de la compra: queda libre, y con eso se le repone.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 5);
savepoint llegaron;
select pg_temp.lista('a');
select pg_temp.presta('a', 5, p_rq => 'c');
select pg_temp.igual(pg_temp.almacen(), 'hay 0, separado 0', 'Listo o no, lo prestado no queda separado');
rollback to llegaron;
select pg_temp.presta('a', 5, p_rq => 'c');
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a') || ' · ' || pg_temp.esta('c'), 'hay 0, separado 0 · EN_ATENCION 5/5 · EN_ATENCION 5/5', 'A no pierde nada más que lo prestado');
-- C lo regresa entero: vuelve a ser de A, y C espera lo que falta llegar.
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 5, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo a'));
select public.anular_prestamo_entre_codigos(pg_temp.prestamo('a'), 'La unidad C no salió hoy');
reset role;
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('c'), 'hay 5, separado 5 (A 5) · EN_ATENCION 5/0', 'Si C lo regresa y se anula, todo queda como antes');

-- Dos dueños: A, de la misma compra, y B, de lo que Almacén separó del stock.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 3);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('saldo'), pg_temp.id('m1'), 2, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
select pg_temp.pide('b', 2, 2);
savepoint dos;
select pg_temp.presta('x', 5, p_de => 'a:3,b:2', p_rq => 'c');
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a'), 'hay 0, separado 0 · EN_ATENCION 5/3', 'Con dos dueños sale igual');
rollback to dos;
select pg_temp.presta('x', 2, p_de => 'b:2', p_rq => 'c');
select pg_temp.igual(pg_temp.almacen(), 'hay 3, separado 3 (A 3)', 'Si todo es de B, a A no se le quita nada de la compra');

-- B ya prestó lo suyo y después se lleva con su requerimiento lo de A: sus dos cuentas valen, y C, que
-- espera en la misma compra, no recibe lo que no hay.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 15);
select pg_temp.llegan('oc1', 10);
select pg_temp.presta('b', 5);
select pg_temp.presta('a', 5, p_rq => 'b');
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('c'), 'hay 0, separado 0 · EN_ATENCION 5/0', 'Quien ya prestó lo suyo y recibe de otro no hace aparecer nada para C');

-- A prestó a C lo suyo y después recoge de lo que llegó y C ya no necesita: de la compra no queda nada, y
-- lo que hay es de B.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('c', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 5);
select pg_temp.presta('a', 5, p_rq => 'c');
select pg_temp.entra('almacenero');
select public.registrar_recepcion_material(pg_temp.id('el resto'), (select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc1')), 5, 'T001-666');
set constraints all immediate;
set constraints all deferred;
select public.registrar_ingreso_almacen(pg_temp.id('stock b'), pg_temp.id('m1'), 5, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
reset role;
select pg_temp.pide('b', 5, 5);
select pg_temp.recoge('a', 5);
select pg_temp.igual(pg_temp.almacen(), 'hay 5, separado 5 (B 5)', 'A se llevó lo que C dejó libre, y quedan los 5 de B');
select pg_temp.entra('almacenero');
select pg_temp.igual(coalesce((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '0'), '0',
  'De esa compra ya no hay nada que devolver al proveedor');
select pg_temp.entra('requerimientos');
select pg_temp.igual(pg_temp.espera('a'), 'Almacén YA_LLEGO_TODO', 'Y A, que ya se llevó todo, no espera ninguna reposición');
reset role;

-- B presta 5, recibe 3 de A y todavía le falta material. Al reponerle los 5 no se le guarda además lo que
-- recibió: A sigue con sus 2.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 10);
select pg_temp.compra('oc1', 15);
select pg_temp.llegan('oc1', 10);
select pg_temp.lista('a');
select pg_temp.presta('b', 5);
select pg_temp.presta('a', 3, p_rq => 'b');
select pg_temp.repone('b', 5);
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a'), 'hay 7, separado 7 (A 2, B 5) · LISTO_EN_ALMACEN 5/5', 'Reponer un préstamo en cadena no separa lo que no hay');

-- A presta lo suyo y después recoge de lo que entró por otro lado: lo de B sigue siendo de esta compra, y se
-- puede devolver al proveedor.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.presta('a', 5);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('otros 5'), pg_temp.id('m1'), 5, 'INGRESO_GENERAL', 'GR 665-5', null, 'PEN', null);
reset role;
select pg_temp.recoge('a', 5);
select pg_temp.entra('almacenero');
select pg_temp.igual((select trim_scale(i.se_puede)::text from public.ingresos_para_devolver() i where i.ingreso_id = pg_temp.id('llegada oc1')), '5',
  'Lo de B se puede devolver al proveedor aunque A haya recogido de otro lado');
reset role;

-- Listo con todo prestado no avisó; cuando el otro lo regresa y se anula, sí.
rollback to nada;
select pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 5);
select pg_temp.llegan('oc1', 5);
select pg_temp.presta('b', 5);
select pg_temp.lista('b');
select pg_temp.igual((select count(*)::text from public.notificaciones n where n.origen_id = pg_temp.id('b') and n.cuerpo like '%ya puede recogerlo%'), '0', 'Con todo prestado, nadie dice que lo recojan');
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa x'), pg_temp.id('m1'), 5, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo b'));
select public.anular_prestamo_entre_codigos(pg_temp.prestamo('b'), 'La unidad C no salió hoy');
reset role;
select pg_temp.igual((select count(*)::text from public.notificaciones n where n.usuario_id = pg_temp.id('requerimientos') and n.origen_id = pg_temp.id('b') and n.cuerpo like 'Volvió%ya puede recogerlo%'), '1', 'Al anular el préstamo se avisa que ya puede recogerlo');

-- Dos préstamos repuestos por separado: queda un solo aviso sin leer.
rollback to nada;
select pg_temp.pide('b', 6);
select pg_temp.compra('oc1', 6);
select pg_temp.llegan('oc1', 6);
select pg_temp.presta('b', 3, 'b1');
select pg_temp.presta('b', 3, 'b2');
select pg_temp.lista('b');
select pg_temp.repone('b', 3, 'b1');
select pg_temp.repone('b', 3, 'b2');
select pg_temp.igual((select count(*) || ' de ' || count(*) filter (where n.leida_en is null) from public.notificaciones n where n.usuario_id = pg_temp.id('requerimientos') and n.origen_id = pg_temp.id('b') and n.cuerpo like 'Volvió%'), '2 de 1', 'Repuestos dos préstamos, queda un aviso sin leer');

-- B pide 2: Almacén pone 1 y se compra 1 de otra marca. Si saca 2 de esa marca, 1 prestado de C, se llevó el
-- suyo de la compra: no queda nada para C.
rollback to nada;
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('saldo'), pg_temp.id('m1'), 1, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
select pg_temp.pide('b', 2, 1), pg_temp.pide('c', 2);
select pg_temp.compra('oc1', 3, 'm2');
select pg_temp.llegan('oc1', 2);
select pg_temp.presta('c', 1, p_rq => 'b', p_sale => 2, p_material => 'm2');
select pg_temp.entra('almacenero');
select pg_temp.igual((select trim_scale(s.existencia) || ' y ' || trim_scale(s.separado) from public.stock_libre_en_almacen(array[pg_temp.id('m2')]) s), '0 y 0',
  'Con otra marca y parte del stock, tampoco queda separado lo que no hay');
reset role;

-- La reposición de B se compra junto con lo de A y llega primero: es de B, y no se le separa también a A.
rollback to nada;
select pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 5);
select pg_temp.llegan('oc1', 5);
select pg_temp.presta('b', 5);
select pg_temp.entra('requerimientos');
select public.registrar_rq_de_reposicion(pg_temp.prestamo('b'), pg_temp.id('repone b'), (select id from public.areas where codigo = 'MTZ'), 'Reposición de lo prestado', null);
select pg_temp.entra('almacenero');
select public.rq_revisar_stock(pg_temp.id('repone b'), '[{"item": 1, "en_stock": 0}]', null);
select pg_temp.pide('a', 5);
select pg_temp.compra('oc2', 10);
select pg_temp.llegan('oc2', 5);
select pg_temp.lista('repone b');
set constraints all immediate;
set constraints all deferred;
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a'), 'hay 5, separado 5 (B 5) · EN_ATENCION 5/0', 'La reposición comprada junto con otro RQ se separa una sola vez');

-- Se repone un préstamo, y lo que a B le falta sigue en otro: todavía no hay nada que recoger.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.lista('b');
select pg_temp.presta('b', 3, 'b1');
select pg_temp.presta('b', 2, 'b2');
select pg_temp.presta('a', 3, 'a1', null, 'b');
select pg_temp.repone('b', 3, 'b1');
select pg_temp.igual((select count(*)::text from public.notificaciones n where n.origen_id = pg_temp.id('b') and n.cuerpo like 'Volvió%'), '0', 'Si lo que falta sigue prestado, no se dice que lo recoja');

-- ================================ 8. Lo prestado era del stock de Almacén, no de la compra
rollback to nada;
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('saldo'), pg_temp.id('m1'), 2, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
select pg_temp.pide('a', 1), pg_temp.pide('b', 5, 2);
select pg_temp.compra('oc1', 4);
select pg_temp.llegan('oc1', 4);
select pg_temp.presta('b', 3);
select pg_temp.vuelven(1, true);
select pg_temp.igual(pg_temp.almacen(), 'hay 2, separado 2 (A 1, B 1)', 'De los 3 prestados, 2 eran del stock: de la compra solo salió 1');
select pg_temp.recoge('b', 1);
select pg_temp.repone('b', 3);
select pg_temp.igual(pg_temp.almacen(), 'hay 4, separado 4 (A 1, B 3)', 'Repuesto el préstamo, A conserva el suyo');

-- Lo mismo sin que nada vuelva al proveedor: B recoge lo repuesto, y a A, que ya está listo, no se le
-- quita nada de la compra.
rollback to nada;
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('saldo'), pg_temp.id('m1'), 1, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
select pg_temp.pide('a', 6), pg_temp.pide('b', 3, 1);
select pg_temp.compra('oc1', 8);
select pg_temp.llegan('oc1', 6);
select pg_temp.presta('b', 1);
select pg_temp.repone('b', 1);
select pg_temp.lista('a');
select pg_temp.recoge('b', 1);
select pg_temp.igual(pg_temp.almacen(), 'hay 6, separado 6 (A 6)', 'B recogió lo que se le repuso, y a A le quedan sus 6');
select pg_temp.igual(pg_temp.esta('a'), 'LISTO_EN_ALMACEN 6/6', 'A sigue listo, con todo lo suyo');

-- Tampoco lo que se prestó antes de que la compra llegara.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('saldo'), pg_temp.id('m1'), 5, 'SALDO_INICIAL', 'Saldo 665', null, 'PEN', null);
reset role;
select pg_temp.lista('b');
select pg_temp.presta('b', 5);
select pg_temp.llegan('oc1', 5);
select pg_temp.igual(pg_temp.almacen() || ' · ' || pg_temp.esta('a'), 'hay 5, separado 5 (A 5) · EN_ATENCION 5/5', 'B prestó del stock, antes de la compra: los 5 que llegan son de A');

-- ================================ 9. Los cabos sueltos del préstamo (20270126104000)
-- Lo que C regresó salió otra vez como libre: anular el préstamo separaría lo que no hay.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.presta('b', 5);
-- Lo prestado de cada insumo lo lee Requerimientos con lo entregado.
select pg_temp.entra('requerimientos');
select pg_temp.igual((select string_agg(x.item || ': ' || trim_scale(x.prestado), ', ') from public.prestado_de_requerimientos(array[pg_temp.id('a'), pg_temp.id('b')]) x
    where x.requerimiento_id = pg_temp.id('b')) || ' · ' || (select count(*) from public.prestado_de_requerimientos(array[pg_temp.id('a')])), '1: 5 · 0', 'El requerimiento de B dice que sus 5 están prestados, y el de A no dice nada');
select pg_temp.igual(pg_temp.espera('a') || ', ' || pg_temp.espera('b'), 'Almacén YA_LLEGO_TODO, Requerimientos PRESTADO_POR_PEDIR',
  'Y su recorrido espera el RQ de reposición, no que lo marquen listo');
savepoint prestado;
select pg_temp.lista('b'), pg_temp.lista('a');
select pg_temp.igual((select string_agg(right(r.codigo_interno, 1), '') from public.requerimientos r where r.id in (pg_temp.id('a'), pg_temp.id('b'))
    and exists (select 1 from public.notificaciones n where n.origen_id = r.id and n.cuerpo ilike '%puede recogerlo%')), 'A', 'Con todo prestado, al área no se le dice que lo recoja');
rollback to prestado;
select pg_temp.entra('requerimientos');
select public.registrar_rq_de_reposicion(pg_temp.prestamo('b'), pg_temp.id('repone b'), (select id from public.areas where codigo = 'MTZ'), 'Reposición de lo prestado', null);
select pg_temp.igual(pg_temp.espera('b'), 'Almacén PRESTADO', 'Registrado el RQ de reposición, lo tiene Almacén, que revisa el stock');
select pg_temp.igual((select x.detalle from public.recorrido_de_requerimientos(array[pg_temp.id('b')]) x where x.situacion = 'AHORA'),
  (select r.numero from public.requerimientos r where r.id = pg_temp.id('repone b')), 'Y dice cuál es');
select pg_temp.entra('almacenero');
select public.rq_revisar_stock(pg_temp.id('repone b'), '[{"item": 1, "en_stock": 0}]', null);
select pg_temp.igual(pg_temp.espera('b'), 'Logística PRESTADO', 'Si hay que comprarlo, Logística');
select pg_temp.entra('comprador');
select public.emitir_compra_de_requerimientos(pg_temp.id('oc repone'), jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 5, 'precio', 40,
    'insumos', jsonb_build_array(pg_temp.linea('repone b')))), pg_temp.id('proveedor'), 'COT-665-repone', null, 'CONTADO', 0, 'PEN', true);
set constraints all immediate;
set constraints all deferred;
select pg_temp.entra('requerimientos');
select pg_temp.igual(pg_temp.espera('b'), pg_temp.espera_quien('repone b') || ' PRESTADO', 'Con su orden emitida, lo tiene quien tenga el RQ de reposición');
select pg_temp.igual(pg_temp.espera_quien('repone b'), 'Gerencia', 'Que es Gerencia, mientras no aprueba la orden');
rollback to prestado;
-- El que ya estaba listo tampoco dice que lo recoja el área, y cuenta desde el préstamo.
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.lista('b');
select pg_temp.presta('b', 3);
select pg_temp.entra('requerimientos');
select pg_temp.igual(pg_temp.espera('b'), (select r.area || ' RECOJO_DEL_AREA' from (select a.nombre as area from public.areas a where a.codigo = 'MTZ') r), 'Con una parte prestada, el área recoge el resto');
reset role;
select pg_temp.presta('b', 2, 'b2');
select pg_temp.entra('requerimientos');
select pg_temp.igual(pg_temp.espera('b'), 'Requerimientos PRESTADO_POR_PEDIR', 'Con todo prestado, espera el RQ de reposición');
select pg_temp.igual((select (x.en = (select min(p.registrado_en) from public.prestamos_entre_codigos p where p.codigo_dueno = 'CHK665_B'))::text
    from public.recorrido_de_requerimientos(array[pg_temp.id('b')]) x where x.situacion = 'AHORA'), 'true', 'Desde el día del préstamo');
reset role;
-- El requerimiento que ya estaba listo vuelve a tener qué recoger, y se le avisa a quien lo pidió.
create or replace function pg_temp.vuelve_a_tener() returns text language sql security definer as $$
  select count(*)::text from public.notificaciones n where n.origen_id = pg_temp.id('b') and n.titulo like 'Listo en almacén: %' and n.cuerpo like 'Volvió lo que Almacén había prestado%';
$$;
select pg_temp.repone('b', 3);
select pg_temp.igual(pg_temp.vuelve_a_tener(), '1', 'Al reponerse, quien pidió el requerimiento que ya estaba listo sabe que puede recogerlo');
rollback to nada;
select pg_temp.pide('a', 5), pg_temp.pide('b', 5);
select pg_temp.compra('oc1', 10);
select pg_temp.llegan('oc1', 10);
select pg_temp.presta('b', 5);
select pg_temp.entra('almacenero');
select public.registrar_ingreso_almacen(pg_temp.id('regresa C'), pg_temp.id('m1'), 5, 'DEVOLUCION', 'Vale 665', null, 'PEN', pg_temp.id('préstamo b'));
savepoint regreso;
do $$ declare v_foto constant text := pg_temp.foto('salen libres'); begin
  perform pg_temp.entra('almacenero');
  perform public.registrar_salida_material(pg_temp.id('salen libres'), pg_temp.id('m1'), 4, null, 'CHK665_C', 'Salida de prueba 665', 'Operario 665', v_foto, null);
end $$;
select test.debe_fallar(format($q$select public.anular_prestamo_entre_codigos('%s', 'La unidad C no salió hoy')$q$, pg_temp.prestamo('b')), 'No se anula si lo que volvió ya salió otra vez', 'ya no está libre');
rollback to regreso;
select public.anular_prestamo_entre_codigos(pg_temp.prestamo('b'), 'La unidad C no salió hoy');
select pg_temp.igual(pg_temp.almacen(), 'hay 10, separado 10 (A 5, B 5)', 'Si sigue en el almacén, se anula y vuelve a ser de B');

-- A tiene dos requerimientos y se prestó de los dos; uno ya se cerró cuando llega la reposición.
rollback to nada;
select pg_temp.pide('a', 2), pg_temp.pide('a2', 4, 0, 'A');
select pg_temp.compra('oc1', 6);
select pg_temp.llegan('oc1', 6);
select pg_temp.presta('a', 6);
select pg_temp.lista('a2');
select pg_temp.cierra('a2');
select pg_temp.repone('a', 6);
select pg_temp.igual(pg_temp.almacen(), 'hay 6, separado 2 (A 2)', 'Se separa una sola vez lo del requerimiento que sigue abierto, y el resto queda libre');
select pg_temp.igual((select r.estado || ' ' || (r.nota_entrega like '%2 separados para CHK665_A y 4 libres%') from public.requerimientos r where r.id = pg_temp.id('repone a')), 'ENTREGADO true',
  'El de reposición se cierra y dice cómo quedó');

-- ================================ 10. Nadie de fuera lee la cuenta de lo prestado
select test.afirmar(not has_function_privilege('authenticated', 'public.prestado_de_la_linea_de_compra(uuid,timestamptz)', 'execute')
    and not has_function_privilege('anon', 'public.prestado_de_la_linea_de_compra(uuid,timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'public.reparto_de_la_linea_de_compra(uuid,numeric,boolean,timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'public.en_mano_de_la_linea_de_compra(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.avisar_que_volvio_lo_prestado(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.avisar_que_volvio_lo_prestado(jsonb)', 'execute'),
  'Las cuentas de dentro siguen cerradas');
select test.afirmar(not has_function_privilege('anon', 'public.prestado_de_requerimientos(uuid[])', 'execute'), 'Sin sesión no se lee lo prestado');

rollback;
