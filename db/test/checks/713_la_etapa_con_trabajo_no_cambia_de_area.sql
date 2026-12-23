-- La etapa que ya tiene actividades o materiales de un área no pasa a otra (migración
-- 20270111300000). Producción carga su trabajo en «Corte» y Diseño intenta pasar
-- «Corte» a Maestranza: no entra, y dice de quién es el trabajo. Cada paso con el
-- puesto que lo da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
-- Que dos que guardan a la vez se esperen se prueba con dos sesiones, aparte:
-- herramientas/banco/probar-etapa-con-trabajo-y-lo-pedido.mjs.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cli uuid; v_ot uuid := gen_random_uuid();
begin
  foreach v in array array['DISENO:DIS', 'ADMINISTRACION:ADM', 'SUPERVISOR:PRD'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.713@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 713', lower(split_part(v, ':', 1)) || '.713@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) = 3 from public.usuarios where apellidos = 'Check 713'),
    'las tres cuentas de la prueba existen (Diseño, Administración y Supervisión de Producción)');

  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999713001', 'CLIENTE DE PRUEBA 713 S.A.C.') returning id into v_cli;
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  values (v_ot, '9713-2099', v_cli, (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL',
          'Check 713 · el área de la etapa', 'APROBADA');
  perform set_config('prueba.ot', v_ot::text, true);
  foreach v in array array['e1', 'e2', 'e3', 'soldar', 'pulir'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  foreach v in array array['MTZ', 'PRD'] loop
    perform set_config('prueba.area_' || lower(v), (select id::text from public.areas where codigo = v), true);
    perform set_config('prueba.nombre_' || lower(v), (select nombre from public.areas where codigo = v), true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select 'CHK713-PLA', 'Plancha de prueba 713',
         (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
  returning id into v_id;
  perform set_config('prueba.plancha', v_id::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid; $$;

-- «Guardar etapas» con la pantalla al día: lo que se ve es lo que hay.
create or replace function pg_temp.guardar(variadic p_etapas text[]) returns text language sql as $$
  select format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', pg_temp.id('ot'),
    (select coalesce(jsonb_agg(jsonb_build_object('id', current_setting('prueba.' || split_part(x, ':', 1)), 'nombre', split_part(x, ':', 2),
                                                  'area_id', (select id from public.areas where codigo = split_part(x, ':', 3)),
                                                  'peso_pct', split_part(x, ':', 4)::numeric) order by n), '[]'::jsonb)
       from unnest(p_etapas) with ordinality as t(x, n)),
    (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'area_id', e.area_id, 'peso_pct', e.peso_pct,
                                                  'inicio', e.fecha_inicio_programada, 'fin', e.fecha_fin_programada) order by e.orden_secuencia), '[]'::jsonb)
       from public.ot_etapas e where e.orden_id = pg_temp.id('ot')));
$$;
create or replace function pg_temp.hacer(p_sql text) returns void language plpgsql as $$ begin execute p_sql; end $$;

-- «Corte PRD 40, Pintura MTZ 30»
create or replace function pg_temp.etapas() returns text language sql as $$
  select string_agg(e.nombre || ' ' || a.codigo || ' ' || trim_scale(e.peso_pct), ', ' order by e.orden_secuencia)
    from public.ot_etapas e join public.areas a on a.id = e.area_id where e.orden_id = pg_temp.id('ot');
$$;
create or replace function pg_temp.actividad(p_id text, p_etapa text, p_area text) returns text language sql as $$
  select format('insert into public.ot_actividades (id, orden_id, etapa_id, area_id, orden_secuencia, nombre, peso_pct, creado_por) values (%L, %L, %L, %L, %s, %L, 10, %L)',
    pg_temp.id(p_id), pg_temp.id('ot'), pg_temp.id(p_etapa), pg_temp.id(p_area),
    (select count(*) + 1 from public.ot_actividades where orden_id = pg_temp.id('ot')), initcap(p_id), auth.uid());
$$;

create or replace function pg_temp.material(p_etapa text, p_destino text) returns text language sql as $$
  select format('insert into public.ot_materiales (orden_id, etapa_id, material_id, cantidad, area_destino, creado_por) values (%L, %L, %L, 4, %L, %L)',
    pg_temp.id('ot'), pg_temp.id(p_etapa), pg_temp.id('plancha'), p_destino, auth.uid());
$$;

-- ============================================ 1. Con actividades de Producción, no pasa a Maestranza
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e1:Corte:PRD:40', 'e2:Pintura:PRD:30'));
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select pg_temp.hacer(pg_temp.actividad('soldar', 'e1', 'area_prd'));
reset role;

select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('e1:Corte:MTZ:40', 'e2:Pintura:PRD:30'),
  'Diseño no pasa a Maestranza la etapa donde Producción ya cargó su trabajo, y dice de quién es',
  format('La etapa «Corte» ya tiene actividades de %1$s: no puede pasar a %2$s. Déjala en %1$s y agrega otra etapa para %2$s.',
         current_setting('prueba.nombre_prd'), current_setting('prueba.nombre_mtz')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Corte PRD 40, Pintura PRD 30', 'el rechazo no cambió nada');

-- Lo demás de esa etapa sí se corrige, y la etapa sin trabajo cambia de área como siempre.
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:PRD:35'));
reset role;
select test.afirmar(pg_temp.etapas() = 'Pintura MTZ 30, Corte y doblez PRD 35', 'cambia el nombre, el peso y el orden; la etapa vacía pasa a Maestranza');

-- El supervisor sigue corrigiendo lo suyo.
select pg_temp.como('supervisor');
set local role authenticated;
update public.ot_actividades set nombre = 'Soldar la base' where id = pg_temp.id('soldar');
select test.afirmar((select nombre = 'Soldar la base' from public.ot_actividades where id = pg_temp.id('soldar')), 'Supervisión corrige su actividad');
select test.debe_fallar(pg_temp.actividad('pulir', 'e2', 'area_prd'),
  'y no carga trabajo de Producción en la etapa que ya es de Maestranza',
  format('La etapa «Pintura» es de %s: esta actividad va en una etapa de %s. Si Diseño la acaba de cambiar, vuelve a cargar la pantalla.',
         current_setting('prueba.nombre_mtz'), current_setting('prueba.nombre_prd')));
-- Pasada su actividad a otra etapa de Producción, la primera queda libre.
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:PRD:35', 'e3:Armado:PRD:20'));
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
update public.ot_actividades set etapa_id = pg_temp.id('e3') where id = pg_temp.id('soldar');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:MTZ:35', 'e3:Armado:PRD:20'));
reset role;
select test.afirmar(pg_temp.etapas() = 'Pintura MTZ 30, Corte y doblez MTZ 35, Armado PRD 20', 'sin actividades de otra área, la etapa sí pasa a Maestranza');

-- ============================================ 2. Los materiales pedidos para la etapa, igual
select pg_temp.como('diseno');
set local role authenticated;
insert into public.ot_materiales (orden_id, etapa_id, material_id, cantidad, area_destino, creado_por)
values (pg_temp.id('ot'), pg_temp.id('e1'), pg_temp.id('plancha'), 4, 'MTZ', auth.uid());
select test.debe_fallar(pg_temp.material('e3', 'MTZ'), 'un material de Maestranza no va en una etapa de Producción, y dice de quién es',
  format('La etapa «Armado» es de %s: este material va en una etapa de %s. Si Diseño la acaba de cambiar, vuelve a cargar la pantalla.',
         current_setting('prueba.nombre_prd'), current_setting('prueba.nombre_mtz')));
select test.debe_fallar(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:PRD:35', 'e3:Armado:PRD:20'),
  'la etapa con materiales de Maestranza no vuelve a Producción',
  format('La etapa «Corte y doblez» ya tiene materiales de %s: no puede pasar a %s.', current_setting('prueba.nombre_mtz'), current_setting('prueba.nombre_prd')));
reset role;

-- ============================================ 3. La etapa que quedó cruzada antes de esta regla
-- «Armado» figura en Maestranza con «Soldar la base» de Producción adentro, como la
-- dejaba el cambio de antes.
set local session_replication_role = replica;
update public.ot_etapas set area_id = pg_temp.id('area_mtz') where id = pg_temp.id('e3');
set local session_replication_role = origin;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:MTZ:35', 'e3:Armado:MTZ:25'));
reset role;
select test.afirmar(pg_temp.etapas() like '%Armado MTZ 25', 'cruzada y todo, el resto de la etapa se sigue corrigiendo');
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e2:Pintura:MTZ:30', 'e1:Corte y doblez:MTZ:35', 'e3:Armado:PRD:25'));
reset role;
select test.afirmar(pg_temp.etapas() like '%Armado PRD 25', 'y Diseño la endereza: vuelve al área de su trabajo');

-- ============================================ 4. Los avisos cuando Diseño quitó la etapa
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('e1:Corte y doblez:MTZ:35', 'e3:Armado:PRD:25'));
select test.debe_fallar(pg_temp.material('e2', 'MTZ'), 'a quien pide un material para una etapa quitada en otra pestaña se le dice qué pasó',
  'Esa etapa no está en esta OT. Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar(pg_temp.actividad('pulir', 'e2', 'area_prd'),
  'a quien registra en una etapa quitada se le dice qué hacer', 'Si Diseño la acaba de quitar, vuelve a cargar la pantalla y elige otra.');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select test.debe_fallar(format('select public.programar_etapa_administracion(%L, current_date + 1, current_date + 3)', pg_temp.id('e2')),
  'y a Administración, al programarla', 'Esa etapa ya no está: Diseño la quitó. Vuelve a cargar la pantalla.');
select public.programar_etapa_administracion(pg_temp.id('e3'), current_date + 1, current_date + 3);
select test.afirmar((select fecha_fin_programada = current_date + 3 from public.ot_etapas where id = pg_temp.id('e3')), 'la que sigue ahí se programa como siempre');
reset role;
select test.afirmar(not has_function_privilege('authenticated', 'public.fn_etapa_conserva_su_area()', 'execute'), 'el disparador no se llama desde la aplicación');

rollback;
