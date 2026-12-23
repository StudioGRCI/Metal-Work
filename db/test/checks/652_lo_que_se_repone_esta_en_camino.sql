-- Lo que el proveedor debe reponer está en camino (migración 20270105100000,
-- supervisión del 23/12/2026, punto 05). Almacén devuelve material malo y marca
-- que el proveedor lo repone: «Reposición de stock» no lo manda comprar otra vez,
-- ni la aprobación de compras lo esconde. Si el proveedor ya no lo repone, sí.
--   1. Con el mínimo cubierto no hay nada que comprar; devueltos 6 con
--      reposición, siguen en camino.
--   2. Repone 4: quedan 2 en camino. «No lo repone»: 2 por comprar.
--   3. Devueltos 3 más sin reposición: esos también se compran.
--   4. La compra que llegó en parte sigue contando lo que falta, y lo que entró
--      por una reposición no se lo descuenta.
--   5. Gerencia lee lo mismo al aprobar otra OC del material.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.652@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 652', lower(replace(v, ':', '.')) || '.652@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo)
  select c, d, (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND'), m
    from (values ('CHK652-FAR', 'Faro de prueba 652', 55), ('CHK652-CAB', 'Cable de prueba 652', 100)) x(c, d, m);
  perform set_config('prueba.far', (select id::text from public.materiales where codigo = 'CHK652-FAR'), true);
  perform set_config('prueba.cab', (select id::text from public.materiales where codigo = 'CHK652-CAB'), true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000652' || d, 'PROVEEDOR DE PRUEBA 652', 'Av. Argentina 652, Lima', '999 652 652' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000652' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['oc', 'ocp', 'otra', 'm1', 'm2', 'dev1', 'dev2', 'dev3', 'rep1', 'rep3'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create or replace function pg_temp.emitir(p_oc text, p_material text, p_cantidad numeric) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-652-' || p_oc, 'Material para el almacén, prueba 652',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 4)),
    (now() at time zone 'America/Lima')::date + 3, 'CONTADO', 0, 'PEN', true, 'STOCK');
$$;
create or replace function pg_temp.validar(p_oc text, p_mov text, p_cantidad numeric, p_nota text) returns void language sql as $$
  select public.validar_ingresos_compra(pg_temp.id(p_oc), (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', i.id, 'movimiento_id', pg_temp.id(p_mov), 'cantidad', p_cantidad, 'observacion', p_nota)))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-652');
$$;
-- Lo que dice «Reposición de stock» del material: existencia/en camino/comprar.
create or replace function pg_temp.dice(p_material text) returns text language sql as $$
  select r.existencia::numeric(12, 0) || '/' || r.en_camino::numeric(12, 0) || '/' || r.comprar::numeric(12, 0)
    from public.reposicion_de_stock() r where r.material_id = pg_temp.id(p_material);
$$;

select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('oc', 'far', 55), pg_temp.emitir('ocp', 'cab', 100);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oc', 'ocp']) x;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id(x), 30, null) from unnest(array['oc', 'ocp']) x;
select test.afirmar(pg_temp.dice('far') = '0/55/0', 'comprados 55 que todavía no llegan: en camino, nada que comprar');
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_recogida(pg_temp.id(x)) from unnest(array['oc', 'ocp']) x;
select public.marcar_compra_dejada_almacen(pg_temp.id(x)) from unnest(array['oc', 'ocp']) x;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.validar('oc', 'm1', 55, null), pg_temp.validar('ocp', 'm2', 60, 'Llegaron 60 de 100');

-- ============================================ 1. Devueltos 6 que el proveedor repone
select test.afirmar(pg_temp.dice('far') = '55/0/0', 'con los 55 en el almacén el mínimo está cubierto');
select public.devolver_al_proveedor(pg_temp.id('dev1'), pg_temp.id('m1'), 6, 'GR-652-1', 'Llegaron con la luna rota', true);
select test.afirmar(pg_temp.dice('far') = '49/6/0', 'devueltos 6 con reposición, están en camino y no se mandan comprar');
select test.afirmar(
  (select en_camino_ocs like '%OC-%' from public.reposicion_de_stock() where material_id = pg_temp.id('far')),
  'y dice de qué OC vienen');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.dice('far') = '49/6/0', 'Logística lee lo mismo');
reset role;

-- ============================================ 2. Repone 4 y ya no repone 2
select pg_temp.como('almacenero');
set local role authenticated;
select public.recibir_reposicion(pg_temp.id('rep1'), pg_temp.id('dev1'), 4, 'GR-652-2');
select test.afirmar(pg_temp.dice('far') = '53/2/0', 'repuestos 4, quedan 2 en camino');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.dejar_de_esperar_reposicion(pg_temp.id('dev1'), 'El proveedor ya no manda los dos que faltan');
select test.afirmar(pg_temp.dice('far') = '53/0/2', 'si el proveedor ya no los repone, esos 2 sí hay que comprarlos');
reset role;

-- ============================================ 3. Devueltos 3 sin reposición
select pg_temp.como('almacenero');
set local role authenticated;
select public.devolver_al_proveedor(pg_temp.id('dev2'), pg_temp.id('m1'), 3, 'GR-652-3', 'No son del voltaje pedido', false);
select test.afirmar(pg_temp.dice('far') = '50/0/5', 'lo devuelto sin reposición no está en camino: se compra');

-- ============================================ 4. La compra que llegó en parte
select test.afirmar(pg_temp.dice('cab') = '60/40/0', 'llegaron 60 de 100: los 40 que faltan siguen en camino');
select public.devolver_al_proveedor(pg_temp.id('dev3'), pg_temp.id('m2'), 10, 'GR-652-4', 'Diez tramos vinieron pelados', true);
select test.afirmar(pg_temp.dice('cab') = '50/50/0', 'más los 10 devueltos que se reponen');
select public.recibir_reposicion(pg_temp.id('rep3'), pg_temp.id('dev3'), 10, 'GR-652-5');
select test.afirmar(pg_temp.dice('cab') = '60/40/0', 'repuestos los 10, faltan los mismos 40 y no 30');
reset role;

-- ============================================ 5. Lo mismo, al aprobar otra compra del material
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('otra', 'cab', 20);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select s.existencia = 60 and s.en_camino = 40 from public.stock_al_aprobar_compras(array[pg_temp.id('otra')]) s where s.material_id = pg_temp.id('cab')),
  'Gerencia ve al aprobar otra OC que ya hay 60 y vienen 40');
reset role;
select test.afirmar(not has_function_privilege('authenticated', 'public.en_camino_por_material(uuid)', 'execute'),
  'la cuenta sigue siendo interna: la gente la lee por la Reposición y la aprobación');

rollback;
