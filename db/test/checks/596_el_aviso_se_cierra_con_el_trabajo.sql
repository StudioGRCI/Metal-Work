-- El aviso se cierra con el trabajo (migración 20261231500000; StudioGRCI,
-- 2026-12-23: «valida en otro hilo las notificaciones»). Cada paso con la
-- cuenta que lo da —Requerimientos, Almacén, Logística, Gerencia, el Tramitador,
-- Mantenimiento y quien reporta— y `set local role authenticated`:
--   * el requerimiento y la compra: cada paso da por leído el aviso que lo pedía,
--     para todos los que lo recibieron, y el siguiente queda sin leer;
--   * lo que solo cuenta algo («Compra aprobada» a quien la hizo, la respuesta a
--     quien pidió) no se cierra solo;
--   * la avería: al atenderla se va el de Mantenimiento y no el del jefe, que
--     espera hasta que quien la reportó confirma (check 598);
--   * el aviso nuevo de lo mismo reemplaza al anterior, solo en esa cuenta, ese
--     documento y esa clase;
--   * el plano: el aviso se cierra solo a quien firmó que lo recibió;
--   * la gente no llama a estas funciones.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA596', 'Taller prueba 596') on conflict (codigo) do nothing;
do $$
declare v text; v_id uuid; v_sede uuid := (select id from public.sedes where codigo = 'QA596');
begin
  foreach v in array array['admin:ADMIN:GER', 'req:REQUERIMIENTOS:REQ', 'log:COMPRADOR:LOG', 'alm:ALMACENERO:ALM', 'ger:GERENTE:GER',
                           'ger2:GERENTE:GER', 'tra:TRAMITADOR:ADM', 'mnt:MANTENIMIENTO:MNT', 'jefe:SUPERVISOR:MTZ', 'sup2:SUPERVISOR_GENERAL:GOP',
                           'dis:DISENO:DIS', 'ven:VENDEDOR:GCO'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 596', split_part(v, ':', 1) || '596@demo.pe', split_part(v, ':', 2), v_sede);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  -- Las cuentas que traen las migraciones se apagan: los avisos les llegarían a esas.
  update public.usuarios set activo = false where activo and correo not like '%596@demo.pe';
  foreach v in array array['req:REQ', 'log:LOG', 'alm:ALM', 'ger:GER', 'ger2:GER', 'tra:ADM', 'mnt:MNT', 'jefe:MTZ', 'sup2:GOP', 'dis:DIS', 'ven:GCO'] loop
    update public.usuarios set area_id = (select id from public.areas where codigo = split_part(v, ':', 2))
     where id = current_setting('prueba.' || split_part(v, ':', 1))::uuid;
  end loop;
  update public.areas set jefe_id = current_setting('prueba.jefe')::uuid where codigo = 'MTZ';

  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK596-PLA', 'Plancha de prueba (596)', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000596' || d, 'PROVEEDOR DE PRUEBA 596', 'Av. Argentina 596, Lima', '999 596 596' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000596' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select 'AM-04-96', 'Amoladora de prueba 596', c.id, (select id from public.areas where codigo = 'MTZ'), 'Nave 2', 'OPERATIVO'
    from public.equipo_categorias c where c.prefijo = 'AM-04'
  returning id::text into v;
  perform set_config('prueba.equipo', v, true);
  foreach v in array array['rq', 'oc1', 'oc2', 'tr1', 'tr2', 'av', 'plano', 'rev'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Cómo está el aviso de esa cuenta sobre ese documento: «sin leer», «leído» o «no llegó».
create or replace function pg_temp.aviso(p_quien text, p_de text, p_titulo text) returns text language sql volatile as $$
  select case when count(*) = 0 then 'no llegó' when bool_and(leida_en is not null) then 'leído' else 'sin leer' end
    from public.notificaciones where usuario_id = pg_temp.id(p_quien) and origen_id = pg_temp.id(p_de) and titulo like p_titulo || '%';
$$;
create or replace function pg_temp.debe_estar(p_quien text, p_de text, p_titulo text, p_como text) returns void language plpgsql as $$
declare v text := pg_temp.aviso(p_quien, p_de, p_titulo);
begin
  perform test.afirmar(v = p_como, format('«%s…» de %s tiene que estar «%s» y está «%s»', p_titulo, p_quien, p_como, v));
end $$;

-- 0. Nadie las llama desde la aplicación ---------------------------------------------------
select test.afirmar(
  not has_function_privilege('authenticated', 'public.cerrar_avisos_cumplidos(text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.cerrar_avisos_cumplidos(text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.familia_del_aviso(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_avisos_cumplidos()', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_aviso_reemplaza_al_anterior()', 'execute')
  and not has_function_privilege('authenticated', 'public.oc_ya_esta_pagada(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.oc_con_devolucion_por_resolver(uuid)', 'execute'),
  'los avisos los cierra el sistema: ni la gente ni anon llaman a estas funciones');

-- 1. El requerimiento y sus compras ---------------------------------------------------------
select test.como_usuario(pg_temp.id('req'));
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq'), (select id from public.areas where codigo = 'MTZ'),
  'CHK596-UNO', 'Armado del chasis de la prueba 596', null,
  (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')))
     from generate_series(1, 2) n));
reset role;
select pg_temp.debe_estar('alm', 'rq', 'Requerimiento por revisar', 'sin leer');

select test.como_usuario(pg_temp.id('alm'));
set local role authenticated;
select test.metrado_autorizado();
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;
select pg_temp.debe_estar('alm', 'rq', 'Requerimiento por revisar', 'leído');
select pg_temp.debe_estar('log', 'rq', 'Requerimiento por comprar', 'sin leer');

select test.como_usuario(pg_temp.id('log'));
set local role authenticated;
select public.emitir_compra_del_requerimiento(pg_temp.id('oc' || n), pg_temp.id('rq'), array[n::smallint], pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, 'CONTADO', 0, 'PEN', false)
  from generate_series(1, 1) n;
set constraints all immediate;
reset role;
-- Una parte sigue por comprar: el aviso espera. Con todo en su OC, ya no le pide nada.
select pg_temp.debe_estar('log', 'rq', 'Requerimiento por comprar', 'sin leer');
set local role authenticated;
select public.emitir_compra_del_requerimiento(pg_temp.id('oc2'), pg_temp.id('rq'), array[2::smallint], pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, 'CONTADO', 0, 'PEN', false);
set constraints all immediate;
reset role;
select pg_temp.debe_estar('log', 'rq', 'Requerimiento por comprar', 'leído');
-- A quien lo pidió «Por comprar» le cuenta en qué va: ese sigue hasta que esté en almacén.
select pg_temp.debe_estar('req', 'rq', 'Por comprar', 'sin leer');
select pg_temp.debe_estar(q, o, 'Compra por aprobar', 'sin leer') from unnest(array['ger', 'ger2']) q, unnest(array['oc1', 'oc2']) o;

select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc1'));
reset role;
-- Aprobó uno: a los dos se les va, y solo el de esa compra.
select pg_temp.debe_estar(q, 'oc1', 'Compra por aprobar', 'leído') from unnest(array['ger', 'ger2']) q;
select pg_temp.debe_estar(q, 'oc2', 'Compra por aprobar', 'sin leer') from unnest(array['ger', 'ger2']) q;
-- A quien la hizo le cuenta el resultado: ese espera a que lo lea.
select test.afirmar((select count(*) from public.notificaciones where usuario_id = pg_temp.id('log') and origen_id = pg_temp.id('oc1')
                        and leida_en is null) > 0, 'Logística se entera de que se aprobó, y su aviso no se cierra solo');

select test.como_usuario(pg_temp.id('ger2'));
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc2'), 'El precio está muy por encima del mercado');
reset role;
select pg_temp.debe_estar(q, 'oc2', 'Compra por aprobar', 'leído') from unnest(array['ger', 'ger2']) q;
select pg_temp.debe_estar('log', 'oc2', 'Compra rechazada', 'sin leer');

-- Nadie ve ni toca los avisos de otro: cerrarlos no abrió ninguna puerta.
select test.como_usuario(pg_temp.id('log'));
set local role authenticated;
do $$
declare v_n integer;
begin
  perform test.afirmar((select count(*) from public.notificaciones where usuario_id <> pg_temp.id('log')) = 0, 'Logística solo lee sus avisos');
  update public.notificaciones set leida_en = null where usuario_id = pg_temp.id('ger');
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 0, 'y no toca los de Gerencia');
end $$;
reset role;

-- 2. La anulación del trámite ----------------------------------------------------------------
select test.como_usuario(pg_temp.id('tra'));
set local role authenticated;
do $$
declare v_soat uuid := (select id from public.tramite_tipos where nombre = 'SOAT');
begin
  perform * from public.tramites_registrar(pg_temp.id('tr1'), v_soat, null, null, 'SOAT de la camioneta de reparto', 'Aseguradora', null,
    (now() at time zone 'America/Lima')::date - 1, null, null);
  perform public.tramites_pedir_anulacion(pg_temp.id('tr1'), 'Se registró dos veces por error.');
end $$;
reset role;
select pg_temp.debe_estar(q, 'tr1', 'Anulación por aprobar', 'sin leer') from unnest(array['ger', 'ger2']) q;
select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select * from public.tramites_resolver_anulacion(pg_temp.id('tr1'), true, null,
  (select anulacion_pedida_en from public.tramites_visibles(pg_temp.id('tr1'))));
reset role;
select pg_temp.debe_estar(q, 'tr1', 'Anulación por aprobar', 'leído') from unnest(array['ger', 'ger2']) q;
select pg_temp.debe_estar('tra', 'tr1', 'Se anuló el trámite', 'sin leer');

-- 3. La avería: a cada uno, cuando ya no le toca ----------------------------------------------
select test.como_usuario(pg_temp.id('ven'));
set local role authenticated;
select * from public.averias_reportar(pg_temp.id('av'), pg_temp.id('equipo'), 'AVERIA', true, false, 'No enciende desde la mañana.', '[]'::jsonb);
reset role;
select pg_temp.debe_estar(q, 'av', 'Avería AV-', 'sin leer') from unnest(array['mnt', 'jefe']) q;
select test.como_usuario(pg_temp.id('mnt'));
set local role authenticated;
select public.averias_atender(pg_temp.id('av'), 'Se quemó el carbón del motor.');
reset role;
select pg_temp.debe_estar('mnt', 'av', 'Avería AV-', 'leído');
select pg_temp.debe_estar('jefe', 'av', 'Avería AV-', 'sin leer');
select test.como_usuario(pg_temp.id('mnt'));
set local role authenticated;
select public.averias_cerrar(pg_temp.id('av'), 'Se cambiaron los carbones y se probó.', 1);
reset role;
select pg_temp.debe_estar('jefe', 'av', 'Avería AV-', 'sin leer');
select pg_temp.debe_estar('ven', 'av', 'Mantenimiento cerró', 'sin leer');
select test.como_usuario(pg_temp.id('ven'));
set local role authenticated;
select * from public.averias_confirmar(pg_temp.id('av'), true, null);
reset role;
select pg_temp.debe_estar('jefe', 'av', 'Avería AV-', 'leído');
select pg_temp.debe_estar('ven', 'av', 'Mantenimiento cerró', 'leído');

-- 4. El aviso nuevo de lo mismo reemplaza al anterior ------------------------------------------
do $$
declare v_otro uuid := gen_random_uuid();
begin
  perform set_config('prueba.otro', v_otro::text, true);
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en) values
    (pg_temp.id('tra'), 'Por vencer: TR-1', 'Vence en 3 días', '/tramites/x', 'tramites', v_otro, now() - interval '2 days'),
    (pg_temp.id('ger'), 'Por vencer: TR-1', 'Vence en 3 días', '/tramites/x', 'tramites', v_otro, now() - interval '2 days'),
    (pg_temp.id('tra'), 'Trámite nuevo: TR-1', 'Lo registró otro', '/tramites/x', 'tramites', v_otro, now() - interval '2 days'),
    (pg_temp.id('tra'), 'Por vencer: TR-2', 'Vence en 3 días', '/tramites/y', 'tramites', pg_temp.id('tr2'), now() - interval '2 days');
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  values (pg_temp.id('tra'), 'Venció el trámite TR-1', 'Venció ayer', '/tramites/x', 'tramites', v_otro);
end $$;
select pg_temp.debe_estar('tra', 'otro', 'Por vencer', 'leído');
select pg_temp.debe_estar('tra', 'otro', 'Venció el trámite', 'sin leer');
select pg_temp.debe_estar('ger', 'otro', 'Por vencer', 'sin leer');
select pg_temp.debe_estar('tra', 'otro', 'Trámite nuevo', 'sin leer');
select pg_temp.debe_estar('tra', 'tr2', 'Por vencer', 'sin leer');

-- 5. El plano: firmar que se recibió cierra el aviso de quien firmó, y el de los demás no --------
-- Diseño mira quién lo leyó, y un cierre por otro diría «leído» de quien no lo abrió.
select test.como_usuario(pg_temp.id('dis'));
set local role authenticated;
do $$
declare v_ruta text := pg_temp.id('plano') || '/' || pg_temp.id('rev') || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('planos-codigo', v_ruta, pg_temp.id('dis'), pg_temp.id('dis')::text, '{"mimetype": "application/pdf", "size": 81234}');
  perform public.registrar_plano_codigo(pg_temp.id('plano'), pg_temp.id('rev'), 'CHK596 PLANO', '001', 'Estructura de prueba',
    (select id from public.areas where codigo = 'MTZ'), null, 'estructura.pdf', 40);
end $$;
reset role;
-- Otra cuenta que recibió el mismo aviso y todavía no abrió el plano.
insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
select pg_temp.id('sup2'), n.titulo, n.cuerpo, n.ruta, n.origen_tabla, n.origen_id, n.creado_en
  from public.notificaciones n where n.usuario_id = pg_temp.id('jefe') and n.origen_id = pg_temp.id('plano');
select pg_temp.debe_estar(q, 'plano', '', 'sin leer') from unnest(array['jefe', 'sup2']) q;
select test.como_usuario(pg_temp.id('jefe'));
set local role authenticated;
select public.recibir_plano_codigo(pg_temp.id('rev'));
reset role;
select pg_temp.debe_estar('jefe', 'plano', '', 'leído');
select pg_temp.debe_estar('sup2', 'plano', '', 'sin leer');

rollback;
