-- La función de antes para comprar un solo RQ quedó cerrada (migración 20270122100000).
--
--   1. Las dos cuentas que compran —Logística y la administradora— no la pueden
--      llamar por fuera de la pantalla, y el RQ queda como estaba.
--   2. Ninguna cuenta la puede llamar, ni quien no entró.
--   3. «Generar OC» sigue igual con la función de hoy: la orden sale y el insumo
--      queda enlazado a su línea, que es lo que la de antes no hacía.
--
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:log:LOG', 'ADMINISTRACION:adm:ADM', 'ALMACENERO:alm:ALM', 'REQUERIMIENTOS:req:REQ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.664@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 664', split_part(v, ':', 2) || '.664@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  v_id := gen_random_uuid();
  perform set_config('prueba.mat', v_id::text, true);
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  select v_id, 'CHK664-MAT', 'Material del check 664',
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND');
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000664' || d, 'PROVEEDOR DE PRUEBA 664', 'Av. Argentina 664, Lima', '999 664 664' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000664' || d) limit 1
  returning id into v_id;
  perform set_config('prueba.proveedor', v_id::text, true);
  foreach v in array array['rq', 'oc'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

-- El RQ de operación, ya revisado por Almacén: no hay nada de lo pedido.
select pg_temp.como('req');
select public.emitir_requerimiento(pg_temp.id('rq'), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK664_SR_1',
  'Armado de la tolva de prueba 664', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', 3,
                                       'unidad_medida_id', (select id from public.unidades_medida where codigo = 'UND'))));
select pg_temp.como('alm');
set local role authenticated;
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;

-- ============================================ 1. Quien compra ya no la puede llamar
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'COMPRADOR' and public.tiene_permiso('compras.crear') and not public.es_admin(),
  '1. prueba la cuenta de Logística, que sí compra');
select test.debe_fallar($$ select public.emitir_compra_del_requerimiento(pg_temp.id('oc'), pg_temp.id('rq'), null, pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', 3, 'precio', 10)), null, 'CONTADO', 0, 'PEN', false) $$,
  '1. Logística no llama la función de antes', 'permission denied for function emitir_compra_del_requerimiento');
reset role;
select pg_temp.como('adm');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'ADMINISTRACION' and public.tiene_permiso('compras.crear') and not public.es_admin(),
  '1. y la de la administradora, que también compra');
select test.debe_fallar($$ select public.emitir_compra_del_requerimiento(pg_temp.id('oc'), pg_temp.id('rq'), null, pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', 3, 'precio', 10)), null, 'CONTADO', 0, 'PEN', false) $$,
  '1. la administradora tampoco', 'permission denied for function emitir_compra_del_requerimiento');
reset role;
select test.afirmar(
  (select r.estado = 'SIN_STOCK' from public.requerimientos r where r.id = pg_temp.id('rq'))
  and not exists (select 1 from public.ordenes_compra_materiales where id = pg_temp.id('oc')),
  '1. el RQ sigue por comprar y no nació ninguna orden');

-- ============================================ 2. Ninguna cuenta, ni quien no entró
select test.afirmar(
  not exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) x(rol)
               where p.pronamespace = 'public'::regnamespace and p.proname = 'emitir_compra_del_requerimiento'
                 and has_function_privilege(x.rol, p.oid, 'execute'))
  and exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'emitir_compra_del_requerimiento'),
  '2. sigue en la base, cerrada a las cuentas');

-- ============================================ 3. «Generar OC» sigue igual
select pg_temp.como('log');
set local role authenticated;
select public.emitir_compra_de_requerimientos(pg_temp.id('oc'),
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', 3, 'precio', 10, 'unidad', 'UND',
    'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq')))),
  pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false);
reset role;
select test.afirmar(
  (select r.estado = 'EN_ATENCION' from public.requerimientos r where r.id = pg_temp.id('rq'))
  and (select bool_and(l.orden_compra_id = pg_temp.id('oc') and d.material_id = pg_temp.id('mat') and d.cantidad = 3)
         from public.requerimiento_lineas l left join public.orden_compra_material_detalles d on d.id = l.orden_compra_detalle_id
        where l.requerimiento_id = pg_temp.id('rq')),
  '3. con la de hoy la orden sale y el insumo queda en su línea');

rollback;
