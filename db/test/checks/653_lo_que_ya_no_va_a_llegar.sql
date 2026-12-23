-- Lo que ya no va a llegar de una compra (migración 20270122100000, supervisión
-- del 23/12/2026, punto 05; decisión 11 del dueño). La compra llegó en parte y
-- el proveedor ya no trae el resto: Logística lo dice por material, con su motivo.
--   1. Mientras no se sabe cuánto llegó, no se dice: ni sin nada recibido, ni con
--      el conductor, ni antes de que Almacén valide.
--   2. Logística ve lo que falta de cada compra, con para quién es; los demás
--      puestos no lo ven ni lo cierran, y Administración tampoco.
--   3. Cerrado con su motivo, la OC, los plazos, la Reposición y Almacén dejan de
--      esperarlo; lo pedido y el total de la OC no cambian. Lo que le falta a cada
--      RQ vuelve a «por comprar», quien lo pidió se entera con el motivo, y se
--      compra en otra OC.
--   4. No vuelve atrás: ni se corrige la línea, ni se recibe, ni se cierra otra vez.
--   5. La compra de la que Almacén validó cero y se cierra entera no «Llegó».
--   6. La que el proveedor trajo a medias, sin conductor, también se cierra.
--   7. «Observada» queda solo en la que llegó entera con un reparo o a la que le falta algo.
--   8. El dinero: con factura registrada, la nota de crédito; con boleta, Tesorería.
--   9. De la que no llegó nada, sin pago ni papel, no se pide pago, factura ni boleta.
--  10. Cerrada una línea, la OC todavía pasa entre factura y boleta.
--  11. El proveedor que no trajo todo no llegó a tiempo, y la recibida sin el
--      conductor también dice cómo quedó.
--  12. El RQA: quien lo pidió lee el motivo, y que lo compra Administración. La
--      directa para una unidad dice para cuál es.
--  13. Lo que se paga es el total sin lo que no llegó: pagada o facturada por eso, no
--      se le pide más; lo pagado de más sale primero hasta que vuelve, y a la factura
--      que cobra lo que no llegó le sobra hasta que tiene su nota de crédito.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cat uuid; v_um uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG',
                           'CONTABILIDAD:CON', 'TESORERIA:TES', 'ADMINISTRACION:ADM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.653@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 653', lower(replace(v, ':', '.')) || '.653@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 653') = 8, 'se crearon los ocho usuarios del check, uno por puesto');
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1;
  select id into v_um from public.unidades_medida where codigo = 'UND';
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, stock_minimo)
  values ('CHK653-1', 'Disco de prueba 653', v_cat, v_um, 0), ('CHK653-2', 'Broca de prueba 653', v_cat, v_um, 0),
         ('CHK653-3', 'Faro de prueba 653', v_cat, v_um, 20);
  perform set_config('prueba.m' || right(m.codigo, 1), m.id::text, true) from public.materiales m where m.codigo like 'CHK653-_';
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo) values ('CHK-653', 'CAMION', 'Volvo', 'CHK653_A', true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000653' || d, 'PROVEEDOR DE PRUEBA 653', 'Av. Argentina 653, Lima', '999 653 653' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000653' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  foreach v in array array['rq_a', 'rq_b', 'oc', 'oc2', 'cero', 'resto', 'boleta', 'pagada', 'nada', 'p1', 'ing1', 'ing2', 'ing3', 'ing4', 'ing5', 'f1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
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
create or replace function pg_temp.emitir(p_oc text, p_con_factura boolean) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-653-' || p_oc, 'Faros para el almacén, prueba 653',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m3'), 'cantidad', 10, 'precio', 100)),
    current_setting('prueba.hoy')::date + 3, 'CONTADO', 0, 'PEN', p_con_factura, 'STOCK'); $$;
create or replace function pg_temp.cerrar(p_oc text, p_material text, p_motivo text default 'El proveedor ya no tiene ese material')
returns uuid language sql as $$ select public.dejar_de_esperar_lo_que_falta(pg_temp.linea(p_oc, p_material), p_motivo); $$;
create or replace function pg_temp.validar(p_oc text, p_cantidades jsonb) returns void language sql as $$
  select public.validar_ingresos_compra(pg_temp.id(p_oc), (select jsonb_agg(jsonb_build_object(
      'id', i.id, 'movimiento_id', gen_random_uuid(), 'cantidad', (p_cantidades ->> i.material_id::text)::numeric, 'observacion', 'El resto no llegó'))
    from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc)), 'T001-653'); $$;
create or replace function pg_temp.dejar(p_oc text) returns void language plpgsql as $$
begin
  perform pg_temp.como('conductor');
  perform public.marcar_compra_recogida(pg_temp.id(p_oc)), public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
end $$;
-- Los avisos de una persona, por título y texto.
create or replace function pg_temp.le_dicen(p_quien text, p_titulo text, p_cuerpo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n where n.usuario_id = pg_temp.id(p_quien) and n.titulo like p_titulo and n.cuerpo like p_cuerpo; $$;
-- Lo que se ofrece para cerrar: «OC material falta» de las compras del check.
create or replace function pg_temp.faltan(p_oc text) returns text language sql as $$
  select string_agg(f.material || ':' || f.falta::numeric(12, 0), ', ' order by f.material)
    from public.compras_que_llegaron_incompletas() f where f.orden_compra_id = pg_temp.id(p_oc); $$;
create or replace function pg_temp.dice_el_control(p_oc text) returns text language sql security definer as $$
  select c.material from public.control_de_compras_almacen(current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date) c where c.id = pg_temp.id(p_oc); $$;

-- Cómo dicen Adquisiciones y Códigos internos que quedó el ingreso, y el último paso del recorrido.
create or replace function pg_temp.dice_adquisiciones(p_oc text) returns text language sql as $$
  select t.ingreso from public.trazabilidad_de_compras() t where t.tipo = 'OC' and t.id = pg_temp.id(p_oc); $$;
create or replace function pg_temp.termina(p_oc text) returns text language sql as $$
  select x.puesto || '/' || coalesce(x.detalle, '-') from public.recorrido_de_ordenes_compra(array[pg_temp.id(p_oc)]) x where x.paso = 'COMPLETA'; $$;

-- Dos RQ piden discos (6 y 4) y el primero también 5 brocas. Van en una OC con factura.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_a'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK653_A', 'Discos y brocas para la prueba 653', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 6), jsonb_build_object('material_id', pg_temp.id('m2'), 'cantidad', 5)));
select public.emitir_requerimiento(pg_temp.id('rq_b'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK653_A', 'Más discos para la prueba 653', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 4)));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rq_a'), '[{"item": 1, "en_stock": 0}, {"item": 2, "en_stock": 0}]'::jsonb, null);
select public.rq_revisar_stock(pg_temp.id('rq_b'), '[{"item": 1, "en_stock": 0}]'::jsonb, null);
reset role;
select set_config('prueba.insumos_m1', (select jsonb_agg(l.id order by r.numero)::text from public.requerimiento_lineas l
   join public.requerimientos r on r.id = l.requerimiento_id where r.id in (pg_temp.id('rq_a'), pg_temp.id('rq_b')) and l.material_id = pg_temp.id('m1')), true),
       set_config('prueba.insumos_m2', (select jsonb_agg(l.id)::text from public.requerimiento_lineas l
   where l.requerimiento_id = pg_temp.id('rq_a') and l.material_id = pg_temp.id('m2')), true);
select pg_temp.como('comprador');
set local role authenticated;
select public.emitir_compra_de_requerimientos(pg_temp.id('oc'), jsonb_build_array(
    jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 10, 'precio', 8, 'insumos', current_setting('prueba.insumos_m1')::jsonb),
    jsonb_build_object('material_id', pg_temp.id('m2'), 'cantidad', 5, 'precio', 20, 'insumos', current_setting('prueba.insumos_m2')::jsonb)),
  pg_temp.id('proveedor'), 'COT-653', null, 'CONTADO', 0, 'PEN', true);
select pg_temp.emitir('cero', true), pg_temp.emitir('resto', true), pg_temp.emitir('boleta', false), pg_temp.emitir('pagada', false), pg_temp.emitir('nada', true);
set constraints all immediate;
set constraints all deferred;

-- ============================================ 1. Todavía no se sabe cuánto llegó
select test.debe_fallar($$ select pg_temp.cerrar('nada', 'm3') $$, 'la que espera a Gerencia no se cierra', 'espera la aprobación de Gerencia');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(c.id) from public.ordenes_compra_materiales c
 where c.id in (pg_temp.id('oc'), pg_temp.id('cero'), pg_temp.id('resto'), pg_temp.id('boleta'), pg_temp.id('pagada'), pg_temp.id('nada')) and c.aprobacion = 'POR_APROBAR';
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id(x), 25, null) from unnest(array['oc', 'cero', 'boleta', 'pagada', 'resto']) x;
select test.debe_fallar($$ select pg_temp.cerrar('oc', 'm1') $$, 'de la que no llegó nada, la salida es anularla', 'todavía no llegó nada: si ya no viene, pídele a Gerencia que la anule');
select test.afirmar(pg_temp.faltan('oc') is null and pg_temp.faltan('nada') is null, 'ni se ofrece cerrarla');
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_en_recojo(pg_temp.id('oc'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.cerrar('oc', 'm1') $$, 'con el conductor en camino, tampoco', 'El conductor tiene la OC-');
reset role;
set local role authenticated;
select pg_temp.dejar(x) from unnest(array['oc', 'cero', 'boleta', 'pagada']) x;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.cerrar('oc', 'm1') $$, 'ni antes de que Almacén diga cuánto llegó', 'Almacén todavía no valida');
select test.afirmar(pg_temp.faltan('oc') is null, 'y mientras tanto no se ofrece');
reset role;

-- Llegaron 7 de 10 discos y ninguna de las 5 brocas; de «cero», nada; de la boleta, 4 de 10.
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.validar('oc', jsonb_build_object(pg_temp.id('m1'), 7, pg_temp.id('m2'), 0)),
       pg_temp.validar('cero', jsonb_build_object(pg_temp.id('m3'), 0)), pg_temp.validar('boleta', jsonb_build_object(pg_temp.id('m3'), 4)),
       pg_temp.validar('pagada', jsonb_build_object(pg_temp.id('m3'), 4));
reset role;

-- ============================================ 2. Quién lo ve y quién lo dice
select set_config('prueba.total_antes', public.total_orden_compra(pg_temp.id('oc'))::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.faltan('oc') = 'Broca de prueba 653:5, Disco de prueba 653:3' and pg_temp.faltan('cero') = 'Faro de prueba 653:10'
  and pg_temp.faltan('boleta') = 'Faro de prueba 653:6', 'Logística ve lo que falta de cada compra que empezó a llegar');
select test.afirmar(
  (select f.comprado = 10 and f.para = (select string_agg(r.numero, ', ' order by r.numero) from public.requerimientos r where r.id in (pg_temp.id('rq_a'), pg_temp.id('rq_b')))
          and f.nota_almacen = 'El resto no llegó' and f.ultima_llegada is not null and f.unidad = 'UND'
          and f.de_requerimiento and f.por_comprar = f.para
     from public.compras_que_llegaron_incompletas() f where f.linea = pg_temp.linea('oc', 'm1')),
  'con lo comprado, para qué requerimientos es y lo que anotó Almacén');
select test.debe_fallar($$ select pg_temp.cerrar('oc', 'm1', 'no viene') $$, 'sin un motivo que se entienda no se cierra', 'de 10 a 500 letras');
reset role;
do $$
declare v text;
begin
  foreach v in array array['almacenero', 'gerente', 'conductor', 'contabilidad', 'tesoreria', 'requerimientos', 'administracion'] loop
    perform pg_temp.como(v);
    set local role authenticated;
    perform test.debe_fallar($q$ select pg_temp.cerrar('oc', 'm1') $q$, v || ' no dice que ya no llega');
    if v = 'administracion' then
      perform test.afirmar((select count(*) from public.compras_que_llegaron_incompletas()) = 0, 'Administración, que solo compra para su RQA, no ve la lista');
    else
      perform test.debe_fallar('select * from public.compras_que_llegaron_incompletas()', v || ' no lee la lista');
    end if;
    reset role;
  end loop;
end $$;
select test.afirmar((select sum(no_llega) = 0 from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc')), 'y nada cambió');
select test.afirmar(not has_function_privilege('anon', 'public.dejar_de_esperar_lo_que_falta(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.compras_que_llegaron_incompletas()', 'execute')
  and not has_function_privilege('authenticated', 'public.recomprar_lo_devuelto(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_que_ya_no_le_llega(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_que_falta_en_el_almacen(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_que_regreso_y_se_fue(uuid, numeric, timestamptz, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.compra_ya_empezo_a_llegar(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_oc_linea_cerrada()', 'execute')
  and not has_function_privilege('authenticated', 'public.reparto_de_la_linea_de_compra(uuid, numeric, boolean, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.de_donde_se_quedo_sin(numeric, numeric, numeric, numeric, numeric)', 'execute')
  and not has_function_privilege('authenticated', 'public.compra_cerrada_sin_nada(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.como_se_cerro_la_compra(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.compra_sin_nada_que_pagar(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.pagado_por_lo_que_no_llego(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_que_se_debe_de_la_compra(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_que_sobra_a_cuenta(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.notas_por_lo_que_no_llego(uuid, jsonb, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.lo_facturado_frente_a_lo_que_llego(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.facturas_frente_a_sus_compras(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.lo_que_se_paga_de_la_compra(uuid)', 'execute'),
  'sin sesión no se entra, y lo interno no se llama');
select pg_temp.como('comprador');
set local role authenticated;
do $$
declare v_filas integer := 0;
begin
  update public.orden_compra_material_detalles set no_llega = 3 where id = pg_temp.linea('oc', 'm1');
  get diagnostics v_filas = row_count;
  perform test.afirmar(v_filas = 0, 'ni Logística lo escribe a mano');
exception when insufficient_privilege or check_violation then null;
end $$;

-- ============================================ 3. Logística dice que ya no llegan los 3 discos
select test.afirmar(pg_temp.cerrar('oc', 'm1') = pg_temp.linea('oc', 'm1'), 'Logística lo dice');
select test.afirmar(pg_temp.cerrar('oc', 'm1') = pg_temp.linea('oc', 'm1'), 'el mismo envío otra vez no hace nada');
select test.debe_fallar($$ select pg_temp.cerrar('oc', 'm1', 'Otro motivo cualquiera, después') $$, 'y con otro motivo ya no', 'ya quedó cerrado la primera vez que lo enviaste');
select test.afirmar(pg_temp.faltan('oc') = 'Broca de prueba 653:5', 'los discos ya no se ofrecen; las brocas sí');
reset role;
select test.afirmar(
  (select d.cantidad = 10 and d.no_llega = 3 and d.no_llega_por = pg_temp.id('comprador') and d.no_llega_en is not null
          and d.no_llega_motivo = 'El proveedor ya no tiene ese material' from public.orden_compra_material_detalles d where d.id = pg_temp.linea('oc', 'm1'))
  and public.total_orden_compra(pg_temp.id('oc'))::text = current_setting('prueba.total_antes')
  and (select aprobacion = 'APROBADA' from public.ordenes_compra_materiales where id = pg_temp.id('oc')),
  'queda cuánto, por qué, quién y cuándo; lo pedido, el total y la aprobación no cambian');
-- El primero en pedir ya tenía sus 6: los 3 le faltan al segundo.
select test.afirmar(
  (select count(*) = 1 and sum(l.cantidad) = 6 and bool_and(l.orden_compra_detalle_id is not null) from public.requerimiento_lineas l
    where l.requerimiento_id = pg_temp.id('rq_a') and l.material_id = pg_temp.id('m1')), 'al primer RQ no le falta nada');
select set_config('prueba.recompra', (select l.id::text from public.requerimiento_lineas l
  where l.requerimiento_id = pg_temp.id('rq_b') and l.recompra_de is not null), true);
select test.afirmar(
  (select l.cantidad = 3 and l.recompra_por is null and l.orden_compra_detalle_id is null and l.cantidad_en_stock = 0 and l.stock_revisado_en is not null
     from public.requerimiento_lineas l where l.id = pg_temp.id('recompra'))
  and (select l.cantidad = 1 and l.orden_compra_detalle_id = pg_temp.linea('oc', 'm1') from public.requerimiento_lineas l
        where l.requerimiento_id = pg_temp.id('rq_b') and l.recompra_de is null),
  'al segundo le quedan el que llegó y una línea nueva por los 3, por comprar');
select test.afirmar(
  pg_temp.le_dicen('requerimientos', 'Por comprar otra vez: %', '3 UND de Disco de prueba 653 no llegaron: el proveedor de la OC-% ya no los trae. Logística los compra otra vez. Motivo: El proveedor ya no tiene ese material.') = 1,
  'a quien lo pidió le llega cuánto, por qué y qué sigue');
select test.afirmar(
  pg_temp.le_dicen('almacenero', 'Ya no lo esperes: OC-%', 'El proveedor ya no trae 3 UND de Disco de prueba 653. Si llega de todas formas, no lo recibas: avísale a Logística, que emite otra OC. Motivo: El proveedor ya no tiene ese material.') = 1
  and pg_temp.le_dicen('contabilidad', 'No llegó todo: OC-%', 'Lo que no llegó vale S/ 24.00 a su precio en la OC, sin IGV. Cuando registres su factura, revisa que no lo cobre.%') = 1
  and pg_temp.le_dicen('tesoreria', 'No llegó todo: OC-%', '%') = 0,
  'a Almacén, que no lo espere; a Contabilidad, que su factura no lo cobre; a Tesorería, nada: va con factura');
-- Almacén ya no lo recibe.
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar(
  (select array_agg(l.linea) from public.lineas_por_recibir_sin_entrega() l where l.orden_compra_id = pg_temp.id('oc')) = array[pg_temp.linea('oc', 'm2')],
  'Almacén solo tiene por recibir las brocas');
select test.debe_fallar($$ select public.registrar_recepcion_material(gen_random_uuid(), pg_temp.linea('oc', 'm1'), 1, 'T001-654') $$,
  'un disco más no entra contra esa OC, y dice por qué', 'Logística ya dijo que lo que falta de este material no va a llegar');
reset role;

-- Las 5 brocas no llegaron: el insumo entero vuelve a «por comprar», y todo junto se compra en otra OC.
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.cerrar('oc', 'm2', 'El proveedor cerró su tienda');
reset role;
select test.afirmar(
  (select l.cantidad = 5 and l.orden_compra_detalle_id is null and l.orden_compra_id is null and l.recompra_de is null
     from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq_a') and l.material_id = pg_temp.id('m2')),
  'lo que no llegó nada vuelve entero, sin partir la línea');
select test.afirmar(pg_temp.dice_el_control('oc') = 'CERRADA', 'la OC ya no espera nada, y el control no dice que llegó entera');
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.dice_adquisiciones('oc') = 'CERRADO' and pg_temp.termina('oc') = 'Logística/NO_LLEGO',
  'Adquisiciones ya no la da por observada, y el recorrido termina en Logística, que la cerró');
select test.afirmar(
  (select p.completa_en is not null from public.plazos_de_compras(array[pg_temp.id('oc')]) p), 'y sus plazos la dan por completa');
select public.emitir_compra_de_requerimientos(pg_temp.id('oc2'), jsonb_build_array(
    jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 3, 'precio', 9, 'insumos', jsonb_build_array(pg_temp.id('recompra'))),
    jsonb_build_object('material_id', pg_temp.id('m2'), 'cantidad', 5, 'precio', 21, 'insumos', current_setting('prueba.insumos_m2')::jsonb)),
  pg_temp.id('proveedor'), 'COT-653-B', null, 'CONTADO', 0, 'PEN', true);
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select count(*) = 2 from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id('oc2')),
  'y Logística los compra en otra OC sin «ya va en otra compra»');

-- ============================================ 4. No vuelve atrás
select test.debe_fallar($$ select public.corregir_orden_compra(gen_random_uuid(), pg_temp.id('oc'), 'Le bajo lo que no llegó', null, null,
    jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', pg_temp.linea('oc', 'm2'), 'cantidad', 2)))) $$,
  'la línea cerrada no se corrige', 'su cantidad en la OC no se corrige');
reset role;
select test.debe_fallar($$ update public.orden_compra_material_detalles set no_llega = 0, no_llega_en = null, no_llega_por = null, no_llega_motivo = null where id = pg_temp.linea('oc', 'm1') $$,
  'ni se vuelve a esperar', 'su cantidad en la OC no se corrige');
select test.debe_fallar($$ update public.orden_compra_material_detalles set no_llega = 11 where id = pg_temp.linea('oc', 'm1') $$, 'ni se pasa de lo comprado');

-- ============================================ 5. La que Almacén validó en cero y se cierra entera
-- La factura de esa OC ya registrada, y el pago de la de boleta, puestos como quedan en el sistema.
do $$
begin
  set local session_replication_role = replica;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, estado, registrado_por, ruta_storage)
  select pg_temp.id('f1'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-653', current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', 1180, 'CONTADO', 'REGISTRADA', pg_temp.id('contabilidad'),
         'adquisiciones/' || pg_temp.id('f1') || '/comprobante.pdf'
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values (pg_temp.id('f1'), pg_temp.id('cero'), false);
  insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('p1'), pg_temp.id('pagada'), current_setting('prueba.hoy')::date, 'PEN', 1000, true, 'OP-653',
          pg_temp.id('pagada') || '/x.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  set local session_replication_role = origin;
end $$;
select test.afirmar(pg_temp.dice_el_control('cero') = 'OBSERVADO', 'antes, el control dice lo que Almacén anotó');
-- La que llegó entera con un reparo sigue observada; la que se completó después, no.
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('cero'), 'El proveedor no trajo nada') $$,
  'Gerencia no la anula porque ya pasó por Almacén, y lee quién la cierra', 'Si lo que falta ya no llega, Logística lo dice en Órdenes de compra');
select test.afirmar((select en_camino >= 10 from public.reposicion_de_stock() where material_id = pg_temp.id('m3')), 'antes, la Reposición la cuenta en camino');
reset role;
select set_config('prueba.camino', (select en_camino::text from public.en_camino_por_material() where material_id = pg_temp.id('m3')), true);
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.cerrar('cero', 'm3', 'El proveedor se quedó sin faros');
reset role;
select test.afirmar(pg_temp.dice_adquisiciones('cero') = 'NO_LLEGO', 'ni Adquisiciones que llegó una parte');
select test.afirmar(pg_temp.dice_el_control('cero') = 'NO_LLEGO', 'cerrada entera sin que entrara nada, el control no dice «Llegó»');
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('cero'), 'El proveedor no trajo nada') $$,
  'y Gerencia lee que ya está cerrada, no que la cierre Logística', 'no llegó nada y Logística ya la cerró');
reset role;
select test.afirmar(
  (select en_camino from public.en_camino_por_material() where material_id = pg_temp.id('m3')) = current_setting('prueba.camino')::numeric - 10,
  'y la Reposición deja de contarla en camino: se puede volver a comprar');

-- ============================================ 6. La que trajo el proveedor, sin conductor
select pg_temp.como('almacenero');
set local role authenticated;
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('resto'), 'El proveedor trajo una parte al taller');
select public.registrar_recepcion_material(pg_temp.id('ing4'), pg_temp.linea('resto', 'm3'), 6, 'T001-655');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.faltan('resto') = 'Faro de prueba 653:4', 'recibida una parte sin el conductor, faltan 4');
select pg_temp.cerrar('resto', 'm3', 'El proveedor ya no tiene los cuatro que faltan');
select test.afirmar(pg_temp.faltan('resto') is null, 'y también se cierra');
reset role;
select test.afirmar(pg_temp.dice_el_control('resto') = 'CERRADA', 'la que sí recibió algo no dice que no llegó nada');

-- ============================================ 7. Lo observado, según cómo quedó
do $$
declare v text;
begin
  foreach v in array array['reparo', 'despues'] loop perform set_config('prueba.' || v, gen_random_uuid()::text, true); end loop;
end $$;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir(x, true) from unnest(array['reparo', 'despues']) x;
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['reparo', 'despues']) x;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id(x), 25, null) from unnest(array['reparo', 'despues']) x;
reset role;
set local role authenticated;
select pg_temp.dejar(x) from unnest(array['reparo', 'despues']) x;
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.validar('reparo', jsonb_build_object(pg_temp.id('m3'), 10)), pg_temp.validar('despues', jsonb_build_object(pg_temp.id('m3'), 8));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.dice_adquisiciones('reparo') = 'OBSERVADO' and pg_temp.dice_adquisiciones('despues') = 'OBSERVADO', 'las dos salen observadas');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.registrar_recepcion_material(pg_temp.id('ing5'), pg_temp.linea('despues', 'm3'), 2, 'T001-656');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(pg_temp.dice_adquisiciones('despues') = 'COMPLETADO' and pg_temp.termina('despues') = 'Almacén/-',
  'la que se completó después ya no está observada, y la cierra Almacén');
select test.afirmar(pg_temp.dice_adquisiciones('reparo') = 'OBSERVADO', 'la que llegó entera con un reparo sigue observada');
select test.debe_fallar($$ select pg_temp.cerrar('reparo', 'm3') $$, 'y de esa no hay nada que dejar de esperar', 'ya no falta llegar nada');
reset role;

-- ============================================ 8. El dinero
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.cerrar('boleta', 'm3', 'El proveedor ya no tiene los seis que faltan'), pg_temp.cerrar('pagada', 'm3', 'El proveedor ya no trae los seis pagados');
reset role;
select test.afirmar(
  pg_temp.le_dicen('contabilidad', 'No llegó todo: OC-%', 'Lo que no llegó vale S/ 1,000.00 a su precio en la OC, sin IGV. Si su factura lo cobra, pídele al proveedor la nota de crédito y regístrala como «Lo que se compró y no llegó»%se quedó sin faros.') = 1,
  'con la factura ya registrada, a Contabilidad le llega que pida la nota de crédito');
select test.afirmar(
  pg_temp.le_dicen('tesoreria', 'No llegó todo: OC-%', 'Lo que no llegó vale S/ 600.00%Se le pagaron S/ 600.00 de eso: pídele al proveedor que los devuelva%ya no trae los seis pagados.') = 1,
  'con la boleta ya pagada, a Tesorería le llega que pida la devolución');
select test.afirmar(
  pg_temp.le_dicen('tesoreria', 'No llegó todo: OC-%', 'Lo que no llegó vale S/ 600.00 a su precio en la OC: págale sin eso.%') = 1,
  'con boleta y sin pagar, a Tesorería le llega que la pague sin eso');

-- ============================================ 9. De la que no llegó nada, no se paga ni se pide papel
do $$
declare v text;
begin
  foreach v in array array['vacia_b', 'vacia_f', 'vacia_p', 'cambia_b', 'cambia_f', 'directa', 'rqa', 'oc_rqa', 'p2', 'sola', 'ing6'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area_adm', (select id::text from public.areas where activo and requerimiento = 'ADMINISTRACION' order by codigo limit 1), true);
end $$;
-- De emitida a validada, con la sesión de cada puesto.
create or replace function pg_temp.llega(p_oc text, p_cantidades jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.como('gerente');
  perform public.aprobar_compra(pg_temp.id(p_oc)) where (select aprobacion = 'POR_APROBAR' from public.ordenes_compra_materiales where id = pg_temp.id(p_oc));
  perform pg_temp.como('comprador');
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  perform pg_temp.dejar(p_oc);
  perform pg_temp.como('almacenero');
  perform pg_temp.validar(p_oc, p_cantidades);
end $$;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('vacia_b', false), pg_temp.emitir('vacia_f', true), pg_temp.emitir('vacia_p', false),
       pg_temp.emitir('cambia_b', false), pg_temp.emitir('cambia_f', true),
       public.emitir_compra_directa(pg_temp.id('directa'), pg_temp.id('proveedor'), 'COT-653-D', 'Faros para la unidad, prueba 653',
         jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m3'), 'cantidad', 10, 'precio', 100)),
         current_setting('prueba.hoy')::date + 3, 'CONTADO', 0, 'PEN', true, 'CHK653_A');
set constraints all immediate;
set constraints all deferred;
select pg_temp.llega(x, jsonb_build_object(pg_temp.id('m3'), 0)) from unnest(array['vacia_b', 'vacia_f', 'vacia_p']) x;
select pg_temp.llega(x, jsonb_build_object(pg_temp.id('m3'), 4)) from unnest(array['cambia_b', 'cambia_f', 'directa']) x;
reset role;
do $$
begin
  set local session_replication_role = replica;
  insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('p2'), pg_temp.id('vacia_p'), current_setting('prueba.hoy')::date, 'PEN', 1000, true, 'OP-653-2',
          pg_temp.id('vacia_p') || '/x.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  set local session_replication_role = origin;
end $$;
-- Dónde se le pide algo a una OC: pagarla con su boleta, con su factura, registrar su factura y sus papeles.
create or replace function pg_temp.le_piden(p_oc text) returns text language plpgsql as $$
declare v text := '';
begin
  perform pg_temp.como('tesoreria');
  if exists (select 1 from public.compras_con_boleta_por_pagar() x where x.id = pg_temp.id(p_oc)) then v := v || ' boleta'; end if;
  if exists (select 1 from public.compras_con_factura_sin_registrar() x where x.id = pg_temp.id(p_oc)) then v := v || ' pago'; end if;
  perform pg_temp.como('contabilidad');
  if exists (select 1 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id(p_oc)) then v := v || ' factura'; end if;
  if exists (select 1 from public.documentos_de_las_compras() x where x.compra = pg_temp.id(p_oc) and x.situacion <> 'ESTA') then v := v || ' papeles'; end if;
  return btrim(v || ' ' || coalesce((select t.pago from public.trazabilidad_de_compras() t where t.tipo = 'OC' and t.id = pg_temp.id(p_oc)), '-'));
end $$;
set local role authenticated;
select test.afirmar(pg_temp.le_piden('vacia_b') = 'boleta papeles POR_PAGAR' and pg_temp.le_piden('vacia_f') = 'pago factura papeles POR_FACTURAR',
  'validada en cero, todavía se le pide el pago, la factura y los papeles');
select pg_temp.como('comprador');
select pg_temp.cerrar(x, 'm3', 'El proveedor se quedó sin faros') from unnest(array['vacia_b', 'vacia_f', 'vacia_p']) x;
select test.afirmar(pg_temp.le_piden('vacia_b') = 'NO_SE_PAGA' and pg_temp.le_piden('vacia_f') = 'NO_SE_PAGA', 'cerrada, ya no se le pide nada a nadie');
select test.afirmar(pg_temp.le_piden('vacia_p') like 'boleta%PAGADA_DE_MAS', 'la que ya se pagó sigue a la vista: ese dinero tiene que volver');
select test.afirmar(pg_temp.dice_adquisiciones('vacia_b') = 'NO_LLEGO', 'y Adquisiciones dice que no llegó, no que llegó una parte');
reset role;
select test.afirmar(
  pg_temp.le_dicen('tesoreria', 'No llegó nada: OC-%', 'No se paga: la OC ya no sale en Cuentas por pagar. El proveedor ya no trae 10 UND de Faro de prueba 653. Motivo: %') = 1
  and pg_temp.le_dicen('contabilidad', 'No llegó nada: OC-%', 'No esperes su factura: %') = 1,
  'a Tesorería y a Contabilidad les llega que esa no se paga');

-- ============================================ 10. Entre factura y boleta, con una línea cerrada
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.cerrar(x, 'm3', 'El proveedor ya no tiene los seis que faltan') from unnest(array['cambia_b', 'cambia_f', 'directa']) x where x <> 'directa';
select public.corregir_orden_compra(gen_random_uuid(), pg_temp.id('cambia_f'), 'El proveedor entregó boleta y no factura', null, null, '{"con_factura": false}'),
       public.corregir_orden_compra(gen_random_uuid(), pg_temp.id('cambia_b'), 'El proveedor sí entregó factura', null, null, '{"con_factura": true}');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(
  (select d.no_llega = 6 and d.precio_unitario = 118 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('cambia_f', 'm3'))
  and (select d.no_llega = 6 and d.precio_con_igv = 100 from public.orden_compra_material_detalles d where d.id = pg_temp.linea('cambia_b', 'm3')),
  'la OC pasa de factura a boleta y de boleta a factura, y lo que no llega sigue cerrado');

-- ============================================ 11. No cumplió, y la que recibió Almacén sin el conductor
create or replace function pg_temp.cumplio() returns text language sql as $$
  select f.a_tiempo || ' de ' || f.medidas from public.cumplimiento_de_proveedores(array[pg_temp.id('proveedor')]) f; $$;
select pg_temp.como('gerente');
set local role authenticated;
select set_config('prueba.a_tiempo', pg_temp.cumplio(), true);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('sola', false);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('sola')) where (select aprobacion = 'POR_APROBAR' from public.ordenes_compra_materiales where id = pg_temp.id('sola'));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('sola'), 'El proveedor la trajo sin esperar al conductor');
select public.registrar_recepcion_material(pg_temp.id('ing6'), pg_temp.linea('sola', 'm3'), 6, 'T001-658');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
-- La fecha se corrió por causa nuestra: eso perdona el atraso, no lo que nunca trajo.
select public.corregir_fecha_esperada(gen_random_uuid(), 'OC', pg_temp.id('sola'), public.fecha_de_lima(now()) + 5, 'PAGO', 'El adelanto sale el lunes');
select pg_temp.cerrar('sola', 'm3', 'El proveedor ya no tiene los cuatro que faltan');
select test.afirmar(pg_temp.dice_adquisiciones('sola') = 'CERRADO', 'recibida sin el conductor y cerrada, Adquisiciones dice que llegó una parte');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(split_part(pg_temp.cumplio(), ' de ', 1) = split_part(current_setting('prueba.a_tiempo'), ' de ', 1)
    and split_part(pg_temp.cumplio(), ' de ', 2)::integer = split_part(current_setting('prueba.a_tiempo'), ' de ', 2)::integer + 1,
  'cerrar la que no trajo todo no le suma una llegada a tiempo al proveedor, y se mide aunque la fecha se corriera por causa nuestra');
reset role;

-- ============================================ 12. Para quién es
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar((select f.para = 'CHK653_A' and not f.de_requerimiento and f.por_comprar is null
    from public.compras_que_llegaron_incompletas() f where f.linea = pg_temp.linea('directa', 'm3')), 'la directa para una unidad dice para cuál es, y no «para el almacén»');
select pg_temp.cerrar('directa', 'm3', 'El proveedor ya no tiene los seis que faltan');
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select 'CERRADO' = all(f.validaciones) and cardinality(f.validaciones) > 0 from public.codigo_interno_compras('CHK653_A') f where f.id = pg_temp.id('directa')),
  'y Códigos internos dice que llegó una parte y el resto no viene');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rqa'), 'ADMINISTRACION', pg_temp.id('area_adm'), 'PLANTA', 'Discos para la oficina, prueba 653', null,
  jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 5)));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rqa'), '[{"item": 1, "en_stock": 0}]'::jsonb, null);
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.emitir_compra_de_requerimientos(pg_temp.id('oc_rqa'), jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m1'), 'cantidad', 5, 'precio', 8,
    'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rqa')))),
  pg_temp.id('proveedor'), 'COT-653-RQA', null, 'CONTADO', 0, 'PEN', true);
set constraints all immediate;
set constraints all deferred;
select pg_temp.llega('oc_rqa', jsonb_build_object(pg_temp.id('m1'), 2));
select pg_temp.como('comprador');
select pg_temp.cerrar('oc_rqa', 'm1', 'El proveedor ya no tiene los tres que faltan');
reset role;
select test.afirmar(
  pg_temp.le_dicen('administracion', 'Por comprar otra vez: RQA-%', '3 UND de Disco de prueba 653 no llegaron: el proveedor de la OC-% ya no los trae. Administración los compra otra vez. Motivo: El proveedor ya no tiene los tres que faltan.') = 1
  and pg_temp.le_dicen('administracion', 'Por comprar otra vez: RQA-%', '%') = 1,
  'en un RQA, quien lo pidió lee el motivo y que lo compra Administración, una sola vez');
select test.afirmar((select n.ruta like '/requerimientos/atencion%' from public.notificaciones n
    where n.usuario_id = pg_temp.id('administracion') and n.titulo like 'Por comprar otra vez: RQA-%'), 'y el aviso lo lleva a donde se compra');

-- ============================================ 13. Lo que se paga es lo que sí llegó
-- Todas de 10 faros a S/ 100. `mitad` con boleta, pagada por lo que llegó; `partes`, con
-- la boleta de una parte; `anexa`, con la cotización anexada; `entera` y `justa`, con su
-- factura registrada; `espera`, sin ella; `cred_n` y `cred_m`, a crédito; `dos`, con dos
-- materiales y en plazo.
do $$
declare v text;
begin
  foreach v in array array['mitad', 'partes', 'anexa', 'entera', 'justa', 'espera', 'cred_n', 'cred_m', 'dos', 'f2', 'f3', 'd1', 'nc1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
create or replace function pg_temp.dice_el_pago(p_oc text) returns text language sql as $$
  select t.pago from public.trazabilidad_de_compras() t where t.tipo = 'OC' and t.id = pg_temp.id(p_oc); $$;
-- El control de una factura: cómo queda, lo que suman sus OC y lo que sobra o falta.
create or replace function pg_temp.calza(p_factura text) returns text language sql as $$
  select c.control || ' ' || c.total_oc::integer || ' ' || c.diferencia::integer from public.adquisiciones_control(array[pg_temp.id(p_factura)]) c; $$;
-- En qué puesto de la lista de Tesorería sale la OC con boleta, y si ya no debe nada.
create or replace function pg_temp.en_tesoreria(p_oc text) returns text language sql as $$
  select (x.n <= (select count(*) from public.compras_con_boleta_por_pagar() y where not y.cancelada or y.id in (pg_temp.id('pagada'), pg_temp.id('vacia_p'))))::text
         || '/' || x.cancelada
    from (select b.id, b.cancelada, row_number() over () as n from public.compras_con_boleta_por_pagar() b) x where x.id = pg_temp.id(p_oc); $$;

select pg_temp.como('gerente');
set local role authenticated;
select set_config('prueba.a_tiempo', pg_temp.cumplio(), true);
select pg_temp.como('comprador');
select pg_temp.emitir(x, x in ('entera', 'justa', 'espera')) from unnest(array['mitad', 'partes', 'anexa', 'entera', 'justa', 'espera']) x;
select public.emitir_compra_directa(pg_temp.id(x), pg_temp.id('proveedor'), 'COT-653-' || x, 'Faros a crédito, prueba 653',
         jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m3'), 'cantidad', 10, 'precio', 100)),
         current_setting('prueba.hoy')::date + 3, 'CREDITO', 30, 'PEN', true, 'STOCK') from unnest(array['cred_n', 'cred_m']) x;
select public.emitir_compra_directa(pg_temp.id('dos'), pg_temp.id('proveedor'), 'COT-653-DOS', 'Faros y brocas, prueba 653',
         jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('m3'), 'cantidad', 10, 'precio', 100),
                           jsonb_build_object('material_id', pg_temp.id('m2'), 'cantidad', 5, 'precio', 20)),
         current_setting('prueba.hoy')::date + 3, 'CONTADO', 0, 'PEN', true, 'STOCK');
set constraints all immediate;
set constraints all deferred;
select pg_temp.llega(x, jsonb_build_object(pg_temp.id('m3'), 0)) from unnest(array['anexa', 'cred_n']) x;
select pg_temp.llega(x, jsonb_build_object(pg_temp.id('m3'), 4)) from unnest(array['mitad', 'partes', 'entera', 'justa', 'espera', 'cred_m']) x;
select pg_temp.llega('dos', jsonb_build_object(pg_temp.id('m3'), 4, pg_temp.id('m2'), 2));
reset role;
-- Los pagos, las facturas y los papeles, puestos como quedan en el sistema.
do $$
declare v_hoy date := current_setting('prueba.hoy')::date;
begin
  set local session_replication_role = replica;
  insert into public.pagos_orden_compra (orden_compra_id, fecha_pago, moneda, monto, cancela, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('mitad'), v_hoy, 'PEN', 400, false, 'OP-653-3', pg_temp.id('mitad') || '/x.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (gen_random_uuid(), pg_temp.id('anexa'), 'COTIZACION', 'cotizacion.pdf', 'compras/' || pg_temp.id('anexa') || '/x.pdf', 'application/pdf', 900, pg_temp.id('comprador'), 'COT-653-9', v_hoy, null, null),
         (pg_temp.id('d1'), pg_temp.id('partes'), 'COMPROBANTE', 'boleta.pdf', 'compras/' || pg_temp.id('partes') || '/x.pdf', 'application/pdf', 900, pg_temp.id('comprador'), 'B001-653', v_hoy, 400, true);
  insert into public.pagos_parte_con_boleta (documento_compra_id, orden_compra_id, fecha_pago, moneda, monto, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('d1'), pg_temp.id('partes'), v_hoy, 'PEN', 400, pg_temp.id('partes') || '/y.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, estado, registrado_por, ruta_storage)
  select pg_temp.id(x.f), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, x.numero, v_hoy, v_hoy, 'PEN', x.total, 'CONTADO', 'REGISTRADA',
         pg_temp.id('contabilidad'), 'adquisiciones/' || pg_temp.id(x.f) || '/comprobante.pdf'
    from public.proveedores p cross join (values ('f2', 'F001-654', 1180), ('f3', 'F001-655', 472)) x(f, numero, total) where p.id = pg_temp.id('proveedor');
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial)
  values (pg_temp.id('f2'), pg_temp.id('entera'), false), (pg_temp.id('f3'), pg_temp.id('justa'), true);
  set local session_replication_role = origin;
end $$;

select test.afirmar((select bool_and(public.lo_que_se_paga_de_la_compra(c.id) = public.total_orden_compra(c.id)) and count(*) > 0
    from public.ordenes_compra_materiales c
   where not exists (select 1 from public.orden_compra_material_detalles d where d.orden_compra_id = c.id and d.no_llega > 0)),
  'mientras nadie diga que algo no llega, lo que se paga de cada OC es su total');
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(pg_temp.dice_el_pago('mitad') = 'PAGO_PARCIAL' and pg_temp.calza('f2') = 'CALZA 1180 0' and pg_temp.calza('f3') = 'PARCIAL 1180 -708'
    and pg_temp.le_piden('justa') like '%factura%', 'antes de cerrarlas, todo se mira contra el total');
select pg_temp.como('comprador');
select pg_temp.cerrar(x, 'm3', 'El proveedor ya no tiene esos faros') from unnest(array['mitad', 'partes', 'anexa', 'entera', 'justa', 'espera', 'cred_n', 'cred_m', 'dos']) x;
select pg_temp.como('contabilidad');
select test.afirmar(public.lo_que_se_paga_de_la_compra(pg_temp.id('mitad')) = 400 and public.lo_que_se_paga_de_la_compra(pg_temp.id('entera')) = 472
    and public.lo_que_se_paga_de_la_compra(pg_temp.id('anexa')) = 0
    and (select t.total = 1180 from public.trazabilidad_de_compras() t where t.tipo = 'OC' and t.id = pg_temp.id('entera')),
  'cerradas, se paga lo que llegó, con su IGV si va con factura, y el total de la OC sigue siendo lo que se compró');

-- La OC con boleta.
select test.afirmar(pg_temp.dice_el_pago('mitad') = 'PAGADA', 'pagado lo que llegó, la OC queda pagada');
select test.afirmar(pg_temp.dice_el_pago('partes') = 'PAGADA', 'la que se paga por partes, también');
select test.afirmar(pg_temp.dice_el_pago('pagada') = 'PAGADA_DE_MAS', 'la que se pagó entera se pagó de más');
select test.afirmar(pg_temp.le_piden('anexa') = 'NO_SE_PAGA', 'la cotización anexada no hace que se pague lo que no llegó');
select pg_temp.como('tesoreria');
select test.afirmar(pg_temp.en_tesoreria('mitad') like '%/true' and pg_temp.en_tesoreria('pagada') = 'true/true' and pg_temp.en_tesoreria('vacia_p') = 'true/true',
  'Tesorería la ve cancelada, y las pagadas de más, primero');
select test.afirmar((select array_agg(x.de_mas order by x.de_mas) = array[0, 600, 1000]::numeric[] from public.compras_con_boleta_por_pagar() x
                      where x.id in (pg_temp.id('mitad'), pg_temp.id('pagada'), pg_temp.id('vacia_p'))), 'con lo que el proveedor tiene que devolver de cada una');
select test.debe_fallar($$ select public.registrar_pago_compra(gen_random_uuid(), pg_temp.id('mitad'), current_setting('prueba.hoy')::date, 600, false, null, null,
    pg_temp.id('mitad') || '/z.pdf', null, null) $$, 'y lo que no llegó no se paga', 'ya está pagada');
reset role;
select test.afirmar(pg_temp.le_dicen('tesoreria', 'No llegó todo: OC-%', '%Con lo que ya se le pagó, la OC queda pagada.%') = 1, 'y se lo dice a Tesorería');
-- El proveedor devuelve lo que no trajo.
do $$
begin
  set local session_replication_role = replica;
  insert into public.devoluciones_orden_compra (orden_compra_id, fecha, moneda, monto, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  select pg_temp.id(x.oc), current_setting('prueba.hoy')::date, 'PEN', x.monto, pg_temp.id(x.oc) || '/dev.pdf', 'application/pdf', 900, pg_temp.id('tesoreria')
    from (values ('pagada', 600), ('vacia_p', 1000)) x(oc, monto);
  set local session_replication_role = origin;
end $$;
select test.afirmar(public.pagado_por_lo_que_no_llego(pg_temp.id('pagada')) = 0, 'devuelto lo que no llegó, no queda nada pagado de más');
set local role authenticated;
select test.afirmar(pg_temp.en_tesoreria('vacia_p') is not null, 'la que devolvieron entera sigue a la vista, por si esa devolución se anotó mal');
select pg_temp.como('contabilidad');
select test.afirmar(pg_temp.dice_el_pago('pagada') = 'PAGADA' and pg_temp.dice_el_pago('vacia_p') = 'NO_SE_PAGA', 'una queda pagada y la otra no se paga');

-- La OC con factura.
select test.afirmar(pg_temp.calza('f2') = 'COBRA_NO_LLEGO 472 708', 'a la factura que cobra lo que no llegó le sobra eso');
select test.afirmar(pg_temp.calza('f3') = 'CALZA 472 0' and pg_temp.le_piden('justa') not like '%factura%'
    and (select x.situacion from public.documentos_de_las_compras() x where x.compra = pg_temp.id('justa') and x.documento = 'FACTURA') = 'ESTA',
  'la que cobra solo lo que llegó calza, y no se espera otra');
select pg_temp.como('contabilidad');
select test.afirmar((select x.total = 472 from public.compras_sin_factura() x where x.orden_compra_id = pg_temp.id('espera')), 'de la que no tiene factura falta facturar lo que llegó');
select test.afirmar((select array_agg(x.total_estimado) = array[472]::numeric[] from public.v_compras_credito_sin_comprobante x
                      where x.orden_compra_id in (pg_temp.id('cred_n'), pg_temp.id('cred_m'))),
  'a crédito se debe lo que llegó, y la que no trajo nada no es una deuda');
reset role;
select test.afirmar(
  pg_temp.le_dicen('tesoreria', 'No pagues lo que no llegó: OC-%', 'Lo que no llegó vale S/ 600.00%su factura F001-654 lo cobra. Paga solo S/ 472.00 mientras Contabilidad consigue la nota de crédito%') = 1
  and pg_temp.le_dicen('tesoreria', 'No pagues lo que no llegó: OC-%', '%F001-655%') = 0
  and pg_temp.le_dicen('contabilidad', 'No llegó todo: OC-%', '%Lo que llegó ya está facturado: no esperes otra factura.%') = 1,
  'a Tesorería le llega que pague solo lo que llegó, y a Contabilidad que no espere otra factura');
do $$
begin
  set local session_replication_role = replica;
  insert into public.notas_credito_compra (id, adquisicion_id, numero, proveedor, ruc_proveedor, fecha_emision, moneda, monto, tipo, por_lo_que_no_llego, motivo, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  select pg_temp.id('nc1'), a.id, 'FC01-653', a.proveedor, a.ruc_proveedor, a.fecha_emision, 'PEN', 708, 'DEVOLUCION', true, 'Lo que se compró y no llegó',
         a.id || '/nota.pdf', 'application/pdf', 900, pg_temp.id('contabilidad') from public.adquisiciones a where a.id = pg_temp.id('f2');
  set local session_replication_role = origin;
end $$;
set local role authenticated;
select test.afirmar(pg_temp.calza('f2') = 'CALZA 472 0', 'con su nota de crédito, la factura calza');

-- Cerrado un material de la que todavía está en plazo, al proveedor no se le cuenta nada.
select pg_temp.como('gerente');
select test.afirmar((select f.atrasadas from public.cumplimiento_de_proveedores(array[pg_temp.id('proveedor')]) f) = 0,
  'la que espera otro material y está en plazo no cuenta como atrasada');
reset role;

-- Diseño y el requerimiento.
select test.afirmar((select x.comprado from public.codigo_interno_materiales_comparados('CHK653_A') x where x.material_id = pg_temp.id('m3')) = 4,
  'Diseño cuenta como comprado lo que llegó, no lo que se pidió');
select test.afirmar((select bool_and(l.no_llego_con = pg_temp.linea('oc', 'm2')) and count(*) > 0 from public.requerimiento_lineas l
    where l.requerimiento_id = pg_temp.id('rq_a') and l.material_id = pg_temp.id('m2')),
  'el insumo que vuelve entero a «por comprar» guarda con qué compra no llegó');

rollback;
