-- Una pantalla vieja no borra ni pisa las etapas que puso otra persona
-- (migración 20270111200000). Dos personas de Diseño tienen abierta la misma OT:
-- lo que una guarda no se lo lleva la otra al guardar después, y el rechazo dice
-- qué cambió. Cada paso con el puesto que lo da —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cli uuid; v_ot uuid := gen_random_uuid();
begin
  foreach v in array array['DISENO:DIS', 'ADMINISTRACION:ADM', 'SUPERVISOR:PRD'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.711@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 711', lower(split_part(v, ':', 1)) || '.711@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  -- La segunda persona de Diseño.
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'diseno2.711@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'DISENO DOS', 'Check 711', 'diseno2.711@prueba.local', r.id, (select id from public.areas where codigo = 'DIS')
    from public.roles r where r.codigo = 'DISENO';
  perform set_config('prueba.diseno2', v_id::text, true);
  perform test.afirmar((select count(*) = 4 from public.usuarios where apellidos = 'Check 711'),
    'las cuatro cuentas de la prueba existen (dos de Diseño, Administración y Supervisión)');

  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999711001', 'CLIENTE DE PRUEBA 711 S.A.C.') returning id into v_cli;
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  values (v_ot, '9711-2099', v_cli, (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL',
          'Check 711 · dos pantallas', 'APROBADA');
  perform set_config('prueba.ot', v_ot::text, true);
  foreach v in array array['e1', 'e2', 'e3', 'e4'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;

-- Lo que se manda a guardar: cada elemento, «e1:Planos:DIS:40».
create or replace function pg_temp.plan(variadic p_etapas text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', current_setting('prueba.' || split_part(x, ':', 1)), 'nombre', split_part(x, ':', 2),
                                      'area_id', (select id from public.areas where codigo = split_part(x, ':', 3)),
                                      'peso_pct', split_part(x, ':', 4)::numeric) order by n), '[]'::jsonb)
    from unnest(p_etapas) with ordinality as t(x, n);
$$;

-- Abrir la pantalla: se anota lo que muestra de las etapas, como lo arma el formulario.
create or replace function pg_temp.abrir(p_pantalla text) returns void language sql as $$
  select set_config('prueba.pantalla_' || p_pantalla, (
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'area_id', e.area_id, 'peso_pct', e.peso_pct,
                                                 'inicio', e.fecha_inicio_programada, 'fin', e.fecha_fin_programada) order by e.orden_secuencia), '[]'::jsonb)
      from public.ot_etapas e where e.orden_id = current_setting('prueba.ot')::uuid)::text, true);
$$;

-- La llamada que hace «Guardar etapas» desde una pantalla abierta antes.
create or replace function pg_temp.guardar(p_pantalla text, p_plan jsonb) returns text language sql as $$
  select format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', current_setting('prueba.ot'), p_plan,
                current_setting('prueba.pantalla_' || p_pantalla));
$$;

-- Las etapas de la OT, como quedaron: «Planos 40, Habilitado 35.5».
create or replace function pg_temp.etapas() returns text language sql as $$
  select string_agg(nombre || ' ' || trim_scale(peso_pct), ', ' order by orden_secuencia)
    from public.ot_etapas where orden_id = current_setting('prueba.ot')::uuid;
$$;

create or replace function pg_temp.hacer(p_sql text) returns void language plpgsql as $$ begin execute p_sql; end $$;

-- ============================================ 1. La etapa que agregó otra persona no se borra
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('vacia');
select pg_temp.hacer(pg_temp.guardar('vacia', pg_temp.plan('e1:Planos:DIS:40')));
-- Las dos personas abren la OT con la sola etapa de Planos.
select pg_temp.abrir('a');
reset role;
select pg_temp.como('diseno2');
set local role authenticated;
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('b', pg_temp.plan('e1:Planos:DIS:40', 'e2:Habilitado:MTZ:35.5')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos 40, Habilitado 35.5', 'la segunda persona suma Habilitado');

select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('a', pg_temp.plan('e1:Planos:DIS:40', 'e3:Armado:PRD:20')),
  'la primera guarda desde su pantalla vieja: no entra, y dice qué se agregó',
  E'Las etapas de la OT 9711-2099 cambiaron mientras las editabas. Lo tuyo no se guardó.\nSe agregó «Habilitado» (35.5 %).');
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos 40, Habilitado 35.5', 'Habilitado sigue ahí, y Armado no entró');

-- Vuelta a cargar la pantalla, su cambio entra sin quitar nada.
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e1:Planos:DIS:40', 'e2:Habilitado:MTZ:35.5', 'e3:Armado:PRD:20')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos 40, Habilitado 35.5, Armado 20', 'con la pantalla al día quedan las tres');

-- El mismo envío otra vez (la respuesta se perdió) no es un conflicto.
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e1:Planos:DIS:40', 'e2:Habilitado:MTZ:35.5', 'e3:Armado:PRD:20')));

-- ============================================ 2. Quitar, cambiar y ordenar también se ven
-- La otra pantalla se abre con las tres a la vista.
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('b', pg_temp.plan('e1:Planos:DIS:40', 'e3:Armado:PRD:20')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos 40, Armado 20', 'quien tiene la etapa a la vista la quita como siempre');

select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('b', pg_temp.plan('e1:Planos:DIS:30', 'e2:Habilitado:MTZ:35.5', 'e3:Armado:PRD:20')),
  'desde la pantalla donde Habilitado seguía: no la resucita, y dice que se quitó', E'\nSe quitó «Habilitado».');

select pg_temp.abrir('a');
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:40', 'e3:Armado:MTZ:20')));
select test.debe_fallar(pg_temp.guardar('b', pg_temp.plan('e1:Planos:DIS:40', 'e3:Armado:PRD:25')),
  'el nombre y el área que cambió otra persona no se pisan',
  (select format(E'\n«Planos» ahora se llama «Planos y metrado».\n«Armado» pasó de %s a %s.', p.nombre, m.nombre)
     from public.areas p, public.areas m where p.codigo = 'PRD' and m.codigo = 'MTZ'));
select pg_temp.abrir('a');
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:30', 'e3:Armado:MTZ:20')));
select test.debe_fallar(pg_temp.guardar('b', pg_temp.plan('e1:Planos y metrado:DIS:40', 'e3:Armado:MTZ:25')),
  'ni el porcentaje', E'\n«Planos y metrado» pasó de 40 a 30 %.');
select pg_temp.abrir('a');
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e3:Armado:MTZ:20', 'e1:Planos y metrado:DIS:30')));
select test.debe_fallar(pg_temp.guardar('b', pg_temp.plan('e1:Planos y metrado:DIS:35', 'e3:Armado:MTZ:20')),
  'ni el orden', E'\nCambió el orden.');
-- Todo a la vez: se dice cada cosa, el orden también.
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('b', pg_temp.plan('e3:Armado:MTZ:25', 'e1:Planos y metrado:DIS:30', 'e4:Pintura:PRD:10')));
select test.debe_fallar(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:40', 'e3:Armado:PRD:20')),
  'lo que se dice no calla nada: lo agregado, el porcentaje y el orden',
  E'no se guardó.\nSe agregó «Pintura» (10 %).\n«Armado» pasó de 20 a 25 %.\nCambió el orden.');
select pg_temp.abrir('b');
select pg_temp.hacer(pg_temp.guardar('b', pg_temp.plan('e3:Armado:MTZ:20', 'e1:Planos y metrado:DIS:30')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Armado 20, Planos y metrado 30', 'ningún rechazo cambió nada');

-- ============================================ 3. Las fechas que puso Administración
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.programar_etapa_administracion(current_setting('prueba.e3')::uuid, current_date + 2, current_date + 9);
reset role;
select test.afirmar((select fecha_fin_programada = current_date + 9 from public.ot_etapas where id = current_setting('prueba.e3')::uuid),
  'Administración programó Armado');

select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:30')),
  'la etapa que Administración programó entretanto no se quita sin verlo',
  E'cambiaron mientras las editabas. Lo tuyo no se guardó.\nAdministración programó las fechas de «Armado», que ibas a quitar.');
-- Cambiarle el porcentaje no toca sus fechas: eso sí entra.
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e3:Armado:MTZ:25', 'e1:Planos y metrado:DIS:30')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Armado 25, Planos y metrado 30'
    and (select fecha_fin_programada = current_date + 9 from public.ot_etapas where id = current_setting('prueba.e3')::uuid),
  'corregir el porcentaje entra y conserva las fechas de Administración');
-- Mover solo el fin, o solo el inicio, también es una fecha que la pantalla no tenía.
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.programar_etapa_administracion(current_setting('prueba.e3')::uuid, current_date + 2, current_date + 12);
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:30')),
  'tampoco si Administración solo le movió el fin', 'Administración programó las fechas de «Armado», que ibas a quitar.');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.programar_etapa_administracion(current_setting('prueba.e3')::uuid, current_date + 3, current_date + 12);
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select test.debe_fallar(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:30')),
  'tampoco si Administración solo le movió el inicio', 'Administración programó las fechas de «Armado», que ibas a quitar.');
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
select pg_temp.hacer(pg_temp.guardar('a', pg_temp.plan('e1:Planos y metrado:DIS:30')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos y metrado 30', 'con las fechas a la vista, Diseño sí la quita');

-- El identificador es el mismo escrito en mayúsculas, y los porcentajes se suman como
-- se guardan, con dos decimales: tres de 33.334 son 99.99, no más de 100.
select pg_temp.como('administracion');
set local role authenticated;
select public.programar_etapa_administracion(current_setting('prueba.e1')::uuid, current_date + 1, current_date + 5);
reset role;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.abrir('a');
select pg_temp.hacer(pg_temp.guardar('a', replace(pg_temp.plan('e1:Planos y metrado:DIS:33.334', 'e3:Armado:MTZ:33.334', 'e4:Pintura:PRD:33.334')::text,
  current_setting('prueba.e1'), upper(current_setting('prueba.e1')))::jsonb));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos y metrado 33.33, Armado 33.33, Pintura 33.33', 'el identificador en mayúsculas no quita la etapa, y tres tercios entran');
select test.afirmar((select fecha_fin_programada = current_date + 5 from public.ot_etapas where id = current_setting('prueba.e1')::uuid),
  'es la misma etapa: conserva las fechas de Administración, no se quita y se vuelve a crear');
-- La respuesta se perdió y se corrigió lo mismo: lo que se tenía a la vista es lo enviado.
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.hacer(format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', current_setting('prueba.ot'),
  pg_temp.plan('e1:Planos y metrado:DIS:30'), pg_temp.plan('e1:Planos y metrado:DIS:33.334', 'e3:Armado:MTZ:33.334', 'e4:Pintura:PRD:33.334')));
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos y metrado 30', 'el envío que entró sin respuesta se corrige con lo que se mandó');

-- ============================================ 4. La llamada de antes guarda, pero no quita
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(public.guardar_etapas_libres(current_setting('prueba.ot')::uuid,
    pg_temp.plan('e1:Planos y metrado:DIS:30', 'e4:Pintura:PRD:10')) = 2,
  'una pantalla de antes del cambio todavía agrega');
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos y metrado:DIS:30')),
  'pero no quita: no dice qué tenía a la vista', 'Vuelve a cargar la pantalla antes de guardar: así se ve qué etapas tiene ahora la OT 9711-2099');
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos y metrado:DIS:30'), '{}'),
  'lo que no es una lista de etapas no se da por visto', 'Vuelve a cargar la pantalla antes de guardar las etapas.');
reset role;
select test.afirmar(pg_temp.etapas() = 'Planos y metrado 30, Pintura 10', 'quedan las dos');

-- ============================================ 5. Quién puede
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos y metrado:DIS:30'), '[]'),
  'Supervisión no arma las etapas, tampoco por la llamada nueva', 'diseno.planos');
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb, %L::jsonb, null)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos y metrado:DIS:30'), '[]'),
  'Administración tampoco', 'diseno.planos');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.guardar_etapas_libres(uuid, jsonb, jsonb, uuid)', 'execute'),
  'sin sesión no se llama');

rollback;
