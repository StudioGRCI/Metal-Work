-- El material que Logística compró en otra marca se enlaza con el que pidió el
-- área: no dice «Sin pedir» (migración 20270111200000). Cada paso con el puesto
-- que lo da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000046', 'PRUEBAS RQ S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'DISENO:DIS'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.712@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 712', lower(split_part(v, ':', 1)) || '.712@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) = 6 from public.usuarios where apellidos = 'Check 712'), 'las seis cuentas de la prueba existen');
  foreach v in array array['rqa', 'rqb', 'rqc', 'rqd', 'rqe', 'oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);

  perform set_config('request.jwt.claim.sub', '', true);
  -- Lo que pone Diseño (plancha, disco) y lo que compra Logística en su lugar.
  foreach v in array array['pla:Plancha de prueba 712', 'dis:Disco de prueba 712', 'otra:Plancha de otra marca 712', 'fino:Disco fino 712'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    select 'CHK712-' || upper(split_part(v, ':', 1)), split_part(v, ':', 2),
           (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND')
    returning id into v_id;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  values ('CHK-712', 'CAMION', 'Volvo', 'CHK712_A', true), ('CHL-712', 'CAMION', 'Volvo', 'CHK712_B', true), ('CHM-712', 'CAMION', 'Volvo', 'CHK712_C', true),
         ('CHN-712', 'CAMION', 'Volvo', 'CHK712_D', true), ('CHO-712', 'CAMION', 'Volvo', 'CHK712_E', true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select r, 'PROVEEDOR DE PRUEBA 712', 'Av. Argentina 457, Lima', '999 333 447'
    from (select '20999712' || lpad(n::text, 3, '0') as r from generate_series(0, 999) n) x
   where public.ruc_es_valido(r) order by r limit 1;
  perform set_config('prueba.prov', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 712'), true);
  -- Gerencia aprueba todas las compras, desde S/ 0.
  update public.regla_aprobacion_compras set activa = true, monto_desde = 0,
         rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE') where unica;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid; $$;

create or replace function pg_temp.insumo(p_rq text, p_item int) returns text language sql as $$
  select id::text from public.requerimiento_lineas where requerimiento_id = pg_temp.id(p_rq) and item = p_item;
$$;

-- Una OC de una línea: el material, la cantidad y los insumos que cubre.
create or replace function pg_temp.comprar(p_oc text, p_material text, p_cantidad numeric, variadic p_insumos text[]) returns void language sql as $$
  select public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 10, 'insumos', to_jsonb(p_insumos))),
    pg_temp.id('prov'), null, null, 'CONTADO', 0, 'PEN', true);
$$;

-- Lo que lee la pantalla de Diseño: «Plancha de prueba 712: 0 · Plancha de otra marca 712: 4».
create or replace function pg_temp.comprado(p_codigo text) returns text language sql as $$
  select string_agg(m.material || ': ' || trim_scale(m.comprado), ' · ' order by m.material)
    from public.codigo_interno_materiales_comparados(p_codigo) m;
$$;

-- «Plancha de prueba 712 → 4 Plancha de otra marca 712»; vacío si nada va en lugar de otro.
create or replace function pg_temp.reemplazos(p_codigo text) returns text language sql as $$
  select coalesce(string_agg(a.descripcion || ' → ' || trim_scale(p.cantidad) || ' ' || b.descripcion, ' · ' order by a.descripcion, b.descripcion), '')
    from public.codigo_interno_reemplazos_de_material(p_codigo) p
    join public.materiales a on a.id = p.pedido_id
    join public.materiales b on b.id = p.puesto_id;
$$;

-- La aprobación de cada OC se decide al cerrar la transacción; aquí, en el acto.
set constraints all immediate;

-- ============================================ 1. Diseño pone su lista y el área pide
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(null, 'CHK712_A', pg_temp.id('pla'), 4, null, null);
select public.guardar_material_codigo(null, 'CHK712_A', pg_temp.id('dis'), 5, null, null);
select public.guardar_material_codigo(null, 'CHK712_B', pg_temp.id('pla'), 3, null, null);
select public.guardar_material_codigo(null, 'CHK712_C', pg_temp.id('pla'), 2, null, null);
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rqa'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK712_A', 'Piso de la prueba 712', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pla'), 'cantidad', 4), jsonb_build_object('material_id', pg_temp.id('dis'), 'cantidad', 5)));
select public.emitir_requerimiento(pg_temp.id('rqb'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK712_B', 'Techo de la prueba 712', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pla'), 'cantidad', 3)));
select public.emitir_requerimiento(pg_temp.id('rqc'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK712_C', 'Puerta de la prueba 712', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pla'), 'cantidad', 2)));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rqa'), '[{"item": 1, "en_stock": 0}, {"item": 2, "en_stock": 0}]', null);
select public.rq_revisar_stock(pg_temp.id('rqb'), '[{"item": 1, "en_stock": 0}]', null);
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(pg_temp.reemplazos('CHK712_A') = '' and pg_temp.comprado('CHK712_A') = 'Disco de prueba 712: 0 · Plancha de prueba 712: 0',
  'sin compra, nada va en lugar de nada');
reset role;

-- ============================================ 2. Logística compra otra marca para dos códigos
-- El de C también entra en la compra: pasados sus dos días se compra sin la revisión
-- de stock, y Almacén la hace después y lo tenía todo.
set local session_replication_role = replica;
update public.requerimientos set creado_en = now() - interval '10 days' where id = pg_temp.id('rqc');
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rqc'), 'El área para la puerta sin la plancha');
select pg_temp.comprar('oc1', 'otra', 9, pg_temp.insumo('rqa', 1), pg_temp.insumo('rqb', 1), pg_temp.insumo('rqc', 1));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rqc'), '[{"item": 1, "en_stock": 2}]', 'Había todo');
reset role;
-- La compra que cubre a los que sí les faltaba queda en 7.
update public.orden_compra_material_detalles set cantidad = 7 where orden_compra_id = pg_temp.id('oc1');

select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(pg_temp.reemplazos('CHK712_A') = 'Plancha de prueba 712 → 4 Plancha de otra marca 712',
  'la plancha de otra marca se enlaza con la que puso Diseño');
select test.afirmar(pg_temp.reemplazos(' chk712_b ') = 'Plancha de prueba 712 → 3 Plancha de otra marca 712', 'también en el otro código, se escriba como se escriba');
select test.afirmar(pg_temp.reemplazos('CHK712_C') = '', 'al que Almacén tenía todo no se le compró nada: nada va en su lugar');
select test.afirmar(pg_temp.comprado('CHK712_A') = 'Disco de prueba 712: 0 · Plancha de otra marca 712: 4 · Plancha de prueba 712: 0',
  'cada material sigue contando lo suyo: 4 de la otra marca y 0 de la pedida');
reset role;

-- ============================================ 3. La compra rechazada no reemplaza nada
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.comprar('oc2', 'fino', 5, pg_temp.insumo('rqa', 2));
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(pg_temp.reemplazos('CHK712_A') = 'Disco de prueba 712 → 5 Disco fino 712 · Plancha de prueba 712 → 4 Plancha de otra marca 712',
  'Gerencia ve los dos reemplazos, también el de la compra que tiene por aprobar');
select public.rechazar_compra(pg_temp.id('oc2'), 'El disco fino no sirve para el piso');
select test.afirmar(pg_temp.reemplazos('CHK712_A') = 'Plancha de prueba 712 → 4 Plancha de otra marca 712', 'rechazada, el disco vuelve a estar sin pedir');
reset role;
-- La OC directa, sin RQ, cuenta entera para el código; rechazada o anulada, deja de contar.
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id(oc), pg_temp.id('prov'), 'COT-712-' || oc, 'Discos de la prueba 712',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('fino'), 'cantidad', 3, 'precio', 10)), current_date, 'CONTADO', 0, 'PEN', true, 'CHK712_A')
  from unnest(array['oc5', 'oc6']) oc;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(pg_temp.comprado('CHK712_A') = 'Disco de prueba 712: 0 · Disco fino 712: 6 · Plancha de otra marca 712: 4 · Plancha de prueba 712: 0'
    and pg_temp.reemplazos('CHK712_A') = 'Plancha de prueba 712 → 4 Plancha de otra marca 712',
  'las dos directas cuentan enteras para el código y no van en lugar de nada');
select public.rechazar_compra(pg_temp.id('oc5'), 'No hacen falta');
select test.afirmar(pg_temp.comprado('CHK712_A') like '%Disco fino 712: 3 ·%', 'la rechazada deja de contar');
select public.aprobar_compra(pg_temp.id('oc6'));
select public.anular_orden_compra(pg_temp.id('oc6'), 'Se emitió dos veces');
select test.afirmar(pg_temp.comprado('CHK712_A') = 'Disco de prueba 712: 0 · Plancha de otra marca 712: 4 · Plancha de prueba 712: 0', 'la anulada también');
reset role;

-- ============================================ 4. El reemplazo que también se pidió por sí mismo
-- El código D pide 2 planchas y 5 de la otra marca, y Logística compra 7 de la otra:
-- 2 van en lugar de la plancha y 5 son las que se pidieron.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rqd'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK712_D', 'Costado de la prueba 712', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pla'), 'cantidad', 2), jsonb_build_object('material_id', pg_temp.id('otra'), 'cantidad', 5)));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rqd'), '[{"item": 1, "en_stock": 0}, {"item": 2, "en_stock": 0}]', null);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.comprar('oc3', 'otra', 7, pg_temp.insumo('rqd', 1), pg_temp.insumo('rqd', 2));
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(pg_temp.reemplazos('CHK712_D') = 'Plancha de prueba 712 → 2 Plancha de otra marca 712'
    and pg_temp.comprado('CHK712_D') = 'Plancha de otra marca 712: 7',
  'de los 7 comprados, solo 2 van en lugar de la plancha');
reset role;

-- ============================================ 5. Lo comprado se cuenta una sola vez
-- El código E pide dos materiales y Logística los compra juntos, 6 de la otra marca, antes
-- de la revisión; Almacén tenía los dos. Son 6, no 6 por cada uno de los dos.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rqe'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK712_E', 'Baranda de la prueba 712', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('pla'), 'cantidad', 2), jsonb_build_object('material_id', pg_temp.id('dis'), 'cantidad', 4)));
reset role;
set local session_replication_role = replica;
update public.requerimientos set creado_en = now() - interval '10 days' where id = pg_temp.id('rqe');
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rqe'), 'El área para la baranda sin los dos');
select pg_temp.comprar('oc4', 'otra', 6, pg_temp.insumo('rqe', 1), pg_temp.insumo('rqe', 2));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rqe'), '[{"item": 1, "en_stock": 2}, {"item": 2, "en_stock": 4}]', 'Había de los dos');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(pg_temp.comprado('CHK712_E') = 'Plancha de otra marca 712: 6', 'dos insumos del mismo código en una compra suman lo comprado una vez');

-- ============================================ 6. Quién lo ve
select test.debe_fallar($q$select * from public.codigo_interno_compra_por_insumo('CHK712_A')$q$,
  'la cuenta interna no se llama desde la aplicación', 'permission denied');
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select test.debe_fallar($q$select * from public.codigo_interno_reemplazos_de_material('CHK712_A')$q$,
  'el conductor no ve lo que Diseño carga por código', 'No tienes permiso para ver los planos');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.codigo_interno_reemplazos_de_material(text)', 'execute'), 'sin sesión no se llama');

rollback;
