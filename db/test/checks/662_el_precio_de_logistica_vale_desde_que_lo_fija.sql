-- El precio que fija Logística vale desde el día en que lo fija
-- (migración 20270106120000).
--
--   1. Almacén ingresó a mano a 118 y Logística fija 100: vale 100 desde ese
--      momento, en la Valorización y en la salida; lo que salió antes sigue a 118.
--   2. La compra con OC manda siempre: antes y después del precio de Logística.
--   3. Un ingreso a mano posterior vuelve a valer; lo devuelto no pone precio.
--   4. Una compra con OC más vieja que el ingreso a mano no se cuela, tampoco la
--      de la línea del RQ que la salida entrega.
--   5. El despacho de una OT congela con la misma regla.
--   6. Quién fija: Logística. Almacén no.
--   7. Si la unidad del material cambia, el precio de antes era por la otra y no vale.
--
-- Con las cuentas de Almacén y Logística y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;
create function pg_temp.precio(p text, p_en timestamptz default now()) returns text language sql as $$
  select trim_scale(x.precio)::text || ' ' || x.moneda || ' ' || x.origen from public.precio_de_salida(pg_temp.id(p), p_en) x $$;
-- Un ingreso puesto en una fecha: con OC (`COMPRA`) o a mano.
create function pg_temp.ingreso(p_material text, p_origen text, p_precio numeric, p_hace interval, p_de uuid default null) returns void language plpgsql as $$
begin
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, precio_unitario, moneda, registrado_en, devolucion_de)
  values (gen_random_uuid(), 'INGRESO', pg_temp.id(p_material), 10, p_origen, 'QA-662', pg_temp.id('alm'), p_precio, 'PEN', now() - p_hace, p_de);
end $$;
create function pg_temp.logistica(p_material text, p_precio numeric, p_hace interval) returns void language sql as $$
  insert into public.valorizaciones_material (id, material_id, precio, moneda, registrado_por, vigente_desde)
  values (gen_random_uuid(), pg_temp.id(p_material), p_precio, 'PEN', pg_temp.id('log'), now() - p_hace) $$;

do $$
declare v text; v_id uuid; v_cat uuid; v_und uuid;
begin
  foreach v in array array['ALMACENERO:alm:ALM', 'COMPRADOR:log:LOG'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.662@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 662', split_part(v, ':', 2) || '.662@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  select id into v_und from public.unidades_medida where codigo = 'UND';
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1;
  foreach v in array array['mano', 'con_oc', 'despues', 'devuelto', 'vieja', 'despacho', 'del_rq', 'sin_ingreso', 'cambia'] loop
    v_id := gen_random_uuid();
    perform set_config('prueba.' || v, v_id::text, true);
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
    values (v_id, 'CHK662-' || upper(v), 'Material ' || v || ' del check 662', v_cat, v_und);
  end loop;
  foreach v in array array['i1', 'v1', 'v2', 'salida', 'oc', 'd_del_rq', 'd_sin_ingreso', 'l_del_rq', 'l_sin_ingreso', 's_del_rq', 's_sin_ingreso'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

-- ============================================ 1. El precio tecleado a mano cede ante el de Logística
select pg_temp.como('alm');
set local role authenticated;
select public.registrar_ingreso_almacen(pg_temp.id('i1'), pg_temp.id('mano'), 10, 'INGRESO_GENERAL', 'Factura 662', 118, 'PEN', null);
select test.debe_fallar(format('select public.valorizar_material(%L, %L, 100, %L, %L)', pg_temp.id('v1'), pg_temp.id('mano'), 'PEN', 'Sin IGV'),
  '6. Almacén no fija el precio de Logística', 'permiso');
reset role;
-- La hora del check no avanza dentro de la transacción: el ingreso queda en la víspera.
update public.movimientos_materiales set registrado_en = now() - interval '1 day' where id = pg_temp.id('i1');
select test.afirmar(pg_temp.precio('mano') = '118 PEN COMPRA', '1. antes de que Logística fije, vale el del ingreso: 118');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'COMPRADOR' and not public.es_admin(), '1. fija con la cuenta de Logística');
select public.valorizar_material(pg_temp.id('v1'), pg_temp.id('mano'), 100, 'PEN', 'El ingreso iba con IGV');
do $$
declare r record;
begin
  select * into r from public.materiales_para_valorizar() where material_id = pg_temp.id('mano');
  perform test.afirmar(r.precio_costeo = 100 and r.origen_costeo = 'LOGISTICA' and r.ultima_compra = 118 and not r.compra_con_oc and r.precio = 100,
                       '1. Valorización usa 100 y sigue enseñando los 118 escritos a mano');
end $$;
select test.debe_fallar(format('select * from public.precio_de_salida(%L, now())', pg_temp.id('mano')), '6. la regla del precio es interna', 'permission denied');
reset role;
select test.afirmar(pg_temp.precio('mano') = '100 PEN LOGISTICA', '1. la salida de hoy vale 100');
select test.afirmar(pg_temp.precio('mano', now() - interval '1 hour') = '118 PEN COMPRA', '1. y la que salió antes sigue a 118');

-- El armazón de lo demás entra sin disparadores: se prueba el precio, no las compras.
alter table public.movimientos_materiales drop constraint ck_movimiento_material_origen;
set local session_replication_role = replica;
-- ============================================ 2 a 4. Quién manda
select pg_temp.ingreso('con_oc', 'COMPRA', 40, '5 days'), pg_temp.logistica('con_oc', 55, '3 days');
select test.afirmar(pg_temp.precio('con_oc') = '40 PEN COMPRA', '2. la compra con OC manda aunque Logística fije después');
select pg_temp.logistica('despues', 50, '3 days'), pg_temp.ingreso('despues', 'INGRESO_GENERAL', 62, '1 day');
select test.afirmar(pg_temp.precio('despues') = '62 PEN COMPRA', '3. un ingreso a mano posterior al de Logística vuelve a valer');
select pg_temp.logistica('despues', 60, '2 hours');
select test.afirmar(pg_temp.precio('despues') = '60 PEN LOGISTICA', '3. hasta que Logística fija otro');
select pg_temp.ingreso('devuelto', 'INGRESO_GENERAL', 59, '5 days'), pg_temp.logistica('devuelto', 50, '3 days'),
       pg_temp.ingreso('devuelto', 'DEVOLUCION', 59, '1 day', pg_temp.id('i1'));
select test.afirmar(pg_temp.precio('devuelto') = '50 PEN LOGISTICA', '3. lo que vuelve del taller no trae de vuelta el precio viejo');
select pg_temp.ingreso('vieja', 'COMPRA', 40, '5 days'), pg_temp.ingreso('vieja', 'INGRESO_GENERAL', 59, '4 days'), pg_temp.logistica('vieja', 50, '3 days');
select test.afirmar(pg_temp.precio('vieja') = '50 PEN LOGISTICA', '4. la compra de antes no se cuela: vale 50, no 40');
select test.afirmar(pg_temp.precio('vieja', now() - interval '84 hours') = '59 PEN COMPRA', '4. y la salida de antes del precio de Logística sigue a 59');
select pg_temp.ingreso('vieja', 'COMPRA', 45, '1 day');
select test.afirmar(pg_temp.precio('vieja') = '45 PEN COMPRA', '4. la compra nueva con OC vuelve a mandar');
-- La salida de un RQ cuya línea se compró con una OC a 40: Logística ya corrigió
-- lo escrito a mano, y la Valorización y el costo de esa salida dicen lo mismo.
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero, moneda, aprobacion, creado_en)
values (pg_temp.id('oc'), 'Proveedor de prueba 662', 'REF-662', 'DIRECTA', 'Compra del check 662', pg_temp.id('log'), 'OC-9662-MW', 'PEN', 'NO_REQUERIDA', now() - interval '6 days');
insert into public.orden_compra_material_detalles (id, orden_compra_id, cantidad, material_id, precio_unitario)
select pg_temp.id('d_' || v), pg_temp.id('oc'), 5, pg_temp.id(v), 40 from unnest(array['del_rq', 'sin_ingreso']) v;
insert into public.requerimiento_lineas (id, requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, orden_compra_detalle_id)
select pg_temp.id('l_' || m.v), gen_random_uuid(), 1, 'Insumo del check 662', 5, x.unidad_medida_id, x.categoria_id, x.id, pg_temp.id('d_' || m.v)
  from unnest(array['del_rq', 'sin_ingreso']) m(v) join public.materiales x on x.id = pg_temp.id(m.v);
insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, requerimiento_linea_id, codigo_unidad, recibido_por_nombre, registrado_en)
select pg_temp.id('s_' || v), 'SALIDA', pg_temp.id(v), 1, 'SALIDA_GENERAL', 'QA-662', pg_temp.id('alm'), pg_temp.id('l_' || v), 'PLANTA', 'Prueba 662', now()
  from unnest(array['del_rq', 'sin_ingreso']) v;
select pg_temp.ingreso('del_rq', 'INGRESO_GENERAL', 59, '5 days');
select test.afirmar((select precio = 59 and origen = 'COMPRA' from public.precio_de_salida(pg_temp.id('del_rq'), now(), null, null, pg_temp.id('s_del_rq'))),
                    '4. la salida del RQ vale lo del último ingreso: 59');
select pg_temp.logistica('del_rq', 50, '3 days'), pg_temp.logistica('sin_ingreso', 50, '3 days');
select test.afirmar((select precio = 50 and origen = 'LOGISTICA' from public.precio_de_salida(pg_temp.id('del_rq'), now(), null, null, pg_temp.id('s_del_rq'))),
                    '4. corregido por Logística, 50 como en la Valorización, no los 40 de la OC de su línea');
select test.afirmar((select precio = 40 and origen = 'COMPRA' from public.precio_de_salida(pg_temp.id('sin_ingreso'), now(), null, null, pg_temp.id('s_sin_ingreso'))),
                    '4. sin ningún ingreso con precio, la OC de su línea sigue antes que Logística');

-- ============================================ 5. El despacho congela lo mismo
select pg_temp.ingreso('despacho', 'INGRESO_GENERAL', 59, '5 days'), pg_temp.logistica('despacho', 50, '3 days');
set local session_replication_role = origin;
do $$
begin
  -- Solo el disparador que congela: el despacho de verdad pide RQ, OT y foto.
  create temp table despacho_662 (like public.movimientos_materiales including defaults) on commit drop;
  create trigger t before insert on despacho_662 for each row execute function public.identificar_material_movimiento();
  insert into despacho_662 (id, tipo, material_id, cantidad, origen, registrado_por, registrado_en)
  values (gen_random_uuid(), 'DESPACHO', pg_temp.id('despacho'), 1, 'DESPACHO', pg_temp.id('alm'), now()),
         (gen_random_uuid(), 'DESPACHO', pg_temp.id('despacho'), 1, 'DESPACHO', pg_temp.id('alm'), now() - interval '4 days'),
         (gen_random_uuid(), 'DESPACHO', pg_temp.id('con_oc'), 1, 'DESPACHO', pg_temp.id('alm'), now()),
         (gen_random_uuid(), 'DESPACHO', pg_temp.id('devuelto'), 1, 'DESPACHO', pg_temp.id('alm'), now());
  perform test.afirmar((select precio_unitario from despacho_662 where material_id = pg_temp.id('despacho') order by registrado_en desc limit 1) = 50,
                       '5. el despacho de hoy congela el precio de Logística');
  perform test.afirmar((select precio_unitario from despacho_662 where material_id = pg_temp.id('despacho') order by registrado_en limit 1) = 59,
                       '5. el de antes, el del ingreso');
  perform test.afirmar((select precio_unitario from despacho_662 where material_id = pg_temp.id('con_oc')) = 40, '5. con OC, el de la compra');
  perform test.afirmar((select precio_unitario from despacho_662 where material_id = pg_temp.id('devuelto')) = 50, '5. y lo devuelto tampoco lo cambia');
end $$;

-- ============================================ 7. S/ 5 por UND no son S/ 5 por KG
select pg_temp.logistica('cambia', 5, '3 days');
select test.afirmar(pg_temp.precio('cambia') = '5 PEN LOGISTICA', '7. contado en UND, vale 5');
select pg_temp.como('alm');
set local role authenticated;
select public.registrar_conteo_almacen(gen_random_uuid(), pg_temp.id('cambia'), 3, 'Conteo del check 662');
reset role;
update public.materiales set unidad_medida_id = (select id from public.unidades_medida where codigo = 'KG') where id = pg_temp.id('cambia');
select test.afirmar(pg_temp.precio('cambia') is null or pg_temp.precio('cambia') not like '5 %', '7. en KG ya no vale: era por UND');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar((select precio is null and precio_costeo is null from public.materiales_para_valorizar() where material_id = pg_temp.id('cambia')), '7. y Valorización lo enseña sin precio');
reset role;
-- La planilla puede anotar un ingreso de hace días: ese sí va en KG.
set local session_replication_role = replica;
select pg_temp.ingreso('cambia', 'INGRESO_GENERAL', 59, '5 days');
set local session_replication_role = origin;
select test.afirmar(pg_temp.precio('cambia') = '59 PEN COMPRA', '7. un ingreso en KG con fecha de antes no cede ante el precio por UND');
insert into despacho_662 (id, tipo, material_id, cantidad, origen, registrado_por, registrado_en)
values (gen_random_uuid(), 'DESPACHO', pg_temp.id('cambia'), 1, 'DESPACHO', pg_temp.id('alm'), now());
select test.afirmar((select precio_unitario from despacho_662 where material_id = pg_temp.id('cambia')) = 59, '7. y el despacho de una OT congela lo mismo');
select pg_temp.logistica('cambia', 8, '-1 minutes');
select test.afirmar((select x.precio = 8 from public.precio_de_salida(pg_temp.id('cambia'), now() + interval '2 minutes') x), '7. hasta que Logística lo fija en KG');

rollback;
