-- Gerencia ve, y aprueba, el código interno de la orden de compra (migración 20270110130000).
--
-- El de la orden misma se compara al decidir: el de la OC directa, el de la de un
-- área y el de la OC de antes del 2026-10-16, que enlaza el requerimiento sin
-- decir qué insumo cubre cada línea. La que compra insumos de requerimientos no lo
-- lleva: el suyo va en cada requerimiento. Todo con la sesión del puesto que lo hace.
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000702', 'PRUEBAS 702 S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'ADMINISTRACION:ADM', 'REQUERIMIENTOS:REQ', 'ALMACENERO:ALM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.702@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Prueba 702', lower(replace(v, ':', '.')) || '.702@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  foreach v in array array['dir', 'area', 'rq_oc', 'rq_rech', 'rq1', 'rq2', 'cor_rq'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(current_setting('prueba.' || p)::uuid); end $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;

do $$
declare
  v_cat uuid := (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1);
  v_um uuid := (select id from public.unidades_medida where codigo = 'UND');
  v_m uuid; v text;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ('P702-DISCO', 'Disco de prueba 702', v_cat, v_um) returning id into v_m;
  perform set_config('prueba.disco', v_m::text, true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 702'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(702000, 702200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) order by r limit 1 returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  update public.regla_aprobacion_compras set activa = true, monto_desde = 1, rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE') where unica;
end $$;

-- Lo que manda la tarjeta (`loQueSeVe`), leído con la sesión de Gerencia; el código de la orden se suma en `mirar`.
create function pg_temp.ve(p text) returns jsonb language sql as $$
  select jsonb_build_object('monto', (select m.subtotal from public.montos_de_compras(array[pg_temp.id(p)]) m), 'moneda', d.moneda,
           'con_factura', (select c.con_factura from public.ordenes_compra_materiales c where c.id = d.id),
           'condicion', d.condicion_pago, 'dias', d.dias_credito, 'fecha', d.fecha_estimada,
           'codigos', (select coalesce(jsonb_agg(distinct i.codigo_interno), '[]') from public.insumos_de_compras(array[d.id]) i),
           'lineas', (select jsonb_agg(jsonb_build_array(l->>'material_codigo', (l->>'cantidad')::float8, (l->>'precio_unitario')::float8,
                                                         (l->>'precio_con_igv')::float8, l->>'material', l->>'unidad')) from jsonb_array_elements(d.lineas) l))
    from public.documentos_por_aprobar() d where d.id = pg_temp.id(p)
$$;
create function pg_temp.vista(p text) returns jsonb language sql as $$ select current_setting('prueba.vista_' || p)::jsonb $$;
-- `propio`: la orden que lleva su código. La que compra insumos de RQ no lo manda.
create function pg_temp.mirar(p text, propio boolean default true) returns void language plpgsql as $$
begin
  perform set_config('prueba.vista_' || p, (pg_temp.ve(p) || case when propio
    then jsonb_build_object('codigo', (select coalesce(c.codigo_interno, '') from public.ordenes_compra_materiales c where c.id = pg_temp.id(p))) else '{}' end)::text, true);
end $$;
create function pg_temp.corregir(p text, p_codigo text) returns uuid language sql as $$
  select public.corregir_orden_compra(gen_random_uuid(), pg_temp.id(p), 'Era para la otra unidad', null, null, jsonb_build_object('codigo_interno', p_codigo)) $$;

select pg_temp.como('comprador'); set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('dir'), pg_temp.id('proveedor'), 'COT-702-1', 'Discos para la tolva',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 10, 'precio', 5, 'con_igv', false)),
  null, 'CONTADO', 0, 'PEN', true, 'CHK702_A');
reset role;
select pg_temp.como('administracion'); set local role authenticated;
select public.emitir_compra_del_area(pg_temp.id('area'), pg_temp.id('proveedor'), 'COT-702-2', 'Útiles para la oficina',
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 2, 'precio', 5, 'con_igv', false)),
  null, 'CONTADO', 0, 'PEN', true, 'OFICINA');
reset role;
select pg_temp.como('requerimientos'); set local role authenticated;
select public.emitir_requerimiento(pg_temp.id(x), 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'CHK702_RQ',
  'Discos para la tolva de prueba 702', null, jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4))) from unnest(array['rq1', 'rq2']) x;
reset role;
select pg_temp.como('almacenero'); set local role authenticated;
select test.metrado_autorizado();
select public.rq_revisar_stock(pg_temp.id(x), '[{"item": 1, "en_stock": 0}]', null) from unnest(array['rq1', 'rq2']) x;
reset role;
select pg_temp.como('comprador');
-- La de antes del 2026-10-16: enlaza el RQ sin decir qué insumo cubre cada línea. Va con la
-- sesión de Logística pero sin su rol: ninguna pantalla llama ya a esa función.
select public.emitir_compra_del_requerimiento(pg_temp.id('rq_oc'), pg_temp.id('rq1'), null, pg_temp.id('proveedor'), null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4, 'precio', 20)), null, 'CONTADO', 0, 'PEN', true);
set local role authenticated;
select public.emitir_compra_de_requerimientos(pg_temp.id('rq_rech'),
  (select jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4, 'precio', 20, 'insumos', jsonb_build_array(l.id)))
     from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq2')),
  pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', true);
reset role;

select pg_temp.como('gerente'); set local role authenticated;
select pg_temp.mirar('dir'), pg_temp.mirar('area'), pg_temp.mirar('rq_oc'), pg_temp.mirar('rq_rech', false);
select test.afirmar(pg_temp.vista('dir')->>'codigo' = 'CHK702_A' and pg_temp.vista('area')->>'codigo' = 'OFICINA' and pg_temp.vista('rq_oc')->>'codigo' = 'CHK702_RQ',
  'Gerencia lee con su sesión el código de la directa, de la del área y de la de antes');
reset role;

select pg_temp.como('comprador'); set local role authenticated;
select test.afirmar(pg_temp.corregir('dir', 'CHK702_B') = pg_temp.id('dir') and pg_temp.corregir('rq_oc', 'CHK702_B') = pg_temp.id('rq_oc'), 'Logística corrige el código de la directa y el de la de antes');
select test.debe_fallar($$ select pg_temp.corregir('rq_rech', 'CHK702_B') $$, 'el de la OC de requerimientos no se corrige en ella', 'corrige el requerimiento');
select test.debe_fallar($$ select pg_temp.corregir('area', 'CHK702_B') $$, 'ni Logística el de la del área', 'la consultas, no la corriges');
reset role;
select pg_temp.como('administracion'); set local role authenticated;
select test.afirmar(pg_temp.corregir('area', 'CHK702_B') = pg_temp.id('area'), 'Administración corrige el de la suya');
reset role;

select pg_temp.como('gerente'); set local role authenticated;
do $$
declare v record;
begin
  for v in select * from (values ('dir', 'CHK702_A'), ('area', 'OFICINA'), ('rq_oc', 'CHK702_RQ')) x(oc, antes) loop
    perform test.debe_fallar(format('select public.decidir_compra_segun_lo_visto(pg_temp.id(%L), true, null, pg_temp.vista(%L))', v.oc, v.oc),
      'con el código de antes no se aprueba la ' || v.oc, format('mientras la mirabas: el código interno pasó de %s a CHK702_B. Mira', v.antes));
    perform test.debe_fallar(format('select public.decidir_compra_segun_lo_visto(pg_temp.id(%L), false, %L, pg_temp.vista(%L))', v.oc, 'Para esa unidad ya se compró', v.oc),
      'ni se rechaza', format('el código interno pasó de %s a CHK702_B. Mira', v.antes));
  end loop;
end $$;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('dir'), true, null, pg_temp.vista('dir') || '{"codigo": ""}') $$, 'vista sin código', 'pasó de ninguno a CHK702_B');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('rq_oc'), true, null, pg_temp.vista('rq_oc') - 'codigo') = pg_temp.id('rq_oc'), 'una pestaña de antes no manda el código y no se traba');
select pg_temp.mirar('dir'), pg_temp.mirar('area');
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id(x), true, null, pg_temp.vista(x)) = pg_temp.id(x), 'con lo de ahora, sí: ' || x) from unnest(array['dir', 'area']) x;
select test.afirmar(public.decidir_compra_segun_lo_visto(pg_temp.id('rq_rech'), true, null, pg_temp.vista('rq_rech')) = pg_temp.id('rq_rech'), 'la de requerimientos, solo con sus códigos');
reset role;
select pg_temp.como('comprador'); set local role authenticated;
select test.afirmar(pg_temp.corregir('dir', 'CHK702_C') = pg_temp.id('dir'), 'Logística cambia el de la ya aprobada');
reset role;
select pg_temp.como('gerente'); set local role authenticated;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('dir'), true, null, pg_temp.vista('dir')) $$, 'el envío repetido sobre la aprobada que cambió lo dice', 'ya está aprobada, pero cambió mientras la mirabas: el código interno pasó de CHK702_B a CHK702_C');
reset role;
select test.afirmar(not has_function_privilege('authenticated', 'public.que_cambio_en_la_compra(uuid, jsonb)', 'execute')
  and not has_column_privilege('authenticated', 'public.ordenes_compra_materiales', 'codigo_interno', 'update'), 'las puertas siguen cerradas');
rollback;
