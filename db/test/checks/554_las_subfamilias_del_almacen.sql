-- Las subfamilias del almacén (migración 20261210100000, plan del inventario
-- por familia, entrega 1, aprobado por StudioGRCI el 2026-12-09).
--
--   1. El relleno: cada material que vino en el Excel del catálogo tiene la
--      subfamilia de su primera fila, dentro de su familia de hoy.
--   2. Toda cuenta activa las lee; la lista de «Stock en almacén» las usa.
--   3. Almacén fija, cambia y quita la subfamilia de un material, solo una de
--      su misma familia, y crea una subfamilia nueva sin repetir.
--   4. Si el material cambia de familia, la subfamilia anterior se suelta; fijar
--      a mano una de otra familia se rechaza, también por fuera de la función.
--   5. Nadie más: Gerencia (que lee el kardex con `almacen.ver`), un supervisor y
--      `anon` no fijan ni crean; Almacén no escribe directo en las tablas.
--   6. Diseño, dueño del catálogo (`diseno.planos`), la puede fijar al corregir
--      el material, y el disparador le exige lo mismo: una de su familia.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Los valores esperados salen del catálogo. Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA554', 'Almacén', 'qa-554-alm@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select test.crear_usuario('QA554', 'Gerencia', 'qa-554-ger@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('QA554', 'Supervisor', 'qa-554-sup@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset
select test.crear_usuario('QA554', 'Diseño', 'qa-554-dis@demo.pe', 'DISENO', :'sede_id') as dis_id \gset
select set_config('prueba.dis', :'dis_id', true);
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.ger', :'ger_id', true);
select set_config('prueba.sup', :'sup_id', true);

-- Dos familias con subfamilias del Excel: la de PERNERIA y otra cualquiera.
select set_config('prueba.sub_a', (select s.id::text from public.subfamilias_material s where s.nombre = 'PERNERIA' limit 1), true);
select set_config('prueba.fam_a', (select s.categoria_id::text from public.subfamilias_material s where s.id = current_setting('prueba.sub_a')::uuid), true);
select set_config('prueba.sub_b', (select s.id::text from public.subfamilias_material s
                                     where s.categoria_id <> current_setting('prueba.fam_a')::uuid order by s.nombre limit 1), true);
select set_config('prueba.fam_b', (select s.categoria_id::text from public.subfamilias_material s where s.id = current_setting('prueba.sub_b')::uuid), true);
insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
values ('CHK554-PER', 'Perno del check 554', current_setting('prueba.fam_a')::uuid,
        (select id from public.unidades_medida where codigo = 'UND'));
select set_config('prueba.material', (select id::text from public.materiales where codigo = 'CHK554-PER'), true);

-- 1. El relleno ---------------------------------------------------------------
select test.afirmar(
  (select count(*) > 0 from public.materiales where subfamilia_id is not null),
  'el relleno dejó materiales con su subfamilia');
select test.afirmar(
  (select count(*) = 0
     from (select distinct on (f.material_id) f.material_id,
                  upper(btrim(regexp_replace(f.subfamilia_original, '\s+', ' ', 'g'))) as nombre
             from public.catalogo_almacen_fuente f
            where f.material_id is not null
              and char_length(btrim(regexp_replace(coalesce(f.subfamilia_original, ''), '\s+', ' ', 'g'))) between 2 and 60
            order by f.material_id, f.fila_excel) x
     join public.materiales m on m.id = x.material_id
     left join public.subfamilias_material s on s.id = m.subfamilia_id
    where s.id is null or s.nombre <> x.nombre or s.categoria_id <> m.categoria_id),
  'cada material del Excel tiene la subfamilia de su primera fila, dentro de su familia');
select test.afirmar(
  (select count(*) = 0 from public.materiales m join public.subfamilias_material s on s.id = m.subfamilia_id
    where s.categoria_id <> m.categoria_id),
  'ninguna subfamilia es de otra familia que la de su material');

-- 2. Toda cuenta activa las lee ------------------------------------------------
select test.como_usuario(current_setting('prueba.sup')::uuid);
set local role authenticated;
select test.afirmar(
  (select count(*) = (select count(*) from public.subfamilias_material) from public.subfamilias_material),
  'un supervisor lee todas las subfamilias');
select test.afirmar(
  (select count(*) > 0 from public.materiales where subfamilia_id is not null),
  'un supervisor lee la subfamilia de cada material');
reset role;

-- 3. Almacén fija, cambia, quita y crea ------------------------------------------
select test.como_usuario(current_setting('prueba.alm')::uuid);
set local role authenticated;
select public.almacen_fijar_subfamilia(current_setting('prueba.material')::uuid, current_setting('prueba.sub_a')::uuid);
select test.afirmar(
  (select subfamilia_id = current_setting('prueba.sub_a')::uuid from public.materiales where id = current_setting('prueba.material')::uuid),
  'Almacén fija la subfamilia de un material');
select public.almacen_fijar_subfamilia(current_setting('prueba.material')::uuid, current_setting('prueba.sub_a')::uuid);
select test.afirmar(true, 'fijar la misma otra vez no falla');
select test.debe_fallar(
  format('select public.almacen_fijar_subfamilia(%L, %L)', current_setting('prueba.material'), current_setting('prueba.sub_b')),
  'Almacén no pone una subfamilia de otra familia', 'no es de la familia');
select public.almacen_fijar_subfamilia(current_setting('prueba.material')::uuid, null);
select test.afirmar(
  (select subfamilia_id is null from public.materiales where id = current_setting('prueba.material')::uuid),
  'Almacén quita la subfamilia');

select set_config('prueba.nueva', gen_random_uuid()::text, true);
select public.almacen_crear_subfamilia(current_setting('prueba.nueva')::uuid, current_setting('prueba.fam_a')::uuid, '  llantas   del  check ');
select test.afirmar(
  (select nombre = 'LLANTAS DEL CHECK' and categoria_id = current_setting('prueba.fam_a')::uuid and creado_por = current_setting('prueba.alm')::uuid
     from public.subfamilias_material where id = current_setting('prueba.nueva')::uuid),
  'Almacén crea una subfamilia, en MAYÚSCULAS y con quién la creó');
select test.afirmar(
  (select public.almacen_crear_subfamilia(current_setting('prueba.nueva')::uuid, current_setting('prueba.fam_a')::uuid, 'Llantas del check')
          = current_setting('prueba.nueva')::uuid),
  'el mismo envío otra vez devuelve la misma subfamilia');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', current_setting('prueba.nueva'), current_setting('prueba.fam_a'), 'AROS DEL CHECK'),
  'el mismo id con otro nombre, de la misma persona, dice que ya entró la primera vez', 'la primera vez que la enviaste');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_a'), E'a\t'),
  'un nombre de una letra con tabulador se rechaza con su motivo, no con la regla de la tabla', 'de 2 a 60');
select public.almacen_crear_subfamilia(gen_random_uuid(), current_setting('prueba.fam_a')::uuid, E'\tAros\n del  check\t');
select test.afirmar(
  exists (select 1 from public.subfamilias_material where categoria_id = current_setting('prueba.fam_a')::uuid and nombre = 'AROS DEL CHECK'),
  'tabuladores y saltos de línea se vuelven un espacio, sin espacios al borde');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_a'), 'llantas del check'),
  'no se repite el nombre en la misma familia', 'ya tiene la subfamilia');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_a'), 'x'),
  'el nombre corto se rechaza', 'de 2 a 60');
select public.almacen_fijar_subfamilia(current_setting('prueba.material')::uuid, current_setting('prueba.nueva')::uuid);
select test.afirmar(
  (select subfamilia_id = current_setting('prueba.nueva')::uuid from public.materiales where id = current_setting('prueba.material')::uuid),
  'Almacén clasifica el material en la subfamilia que creó');

-- Almacén no escribe directo: ni la tabla de subfamilias ni la columna.
select test.debe_fallar(
  format('insert into public.subfamilias_material (categoria_id, nombre) values (%L, %L)', current_setting('prueba.fam_a'), 'DIRECTA'),
  'Almacén no inserta subfamilias por fuera de la función', 'permission denied');
update public.materiales set subfamilia_id = null where id = current_setting('prueba.material')::uuid;
reset role;
select test.afirmar(
  (select subfamilia_id = current_setting('prueba.nueva')::uuid from public.materiales where id = current_setting('prueba.material')::uuid),
  'el update directo de Almacén no cambia la subfamilia (el material es de Diseño)');

-- 4. La subfamilia sigue a la familia ---------------------------------------------
-- Almacén cambia la familia al revisar el material que dio de alta Logística
-- (`almacen_revisar_material`, migración 20261203110000).
update public.materiales set revision_almacen_pendiente = true where id = current_setting('prueba.material')::uuid;
select test.como_usuario(current_setting('prueba.alm')::uuid);
set local role authenticated;
select * from public.almacen_revisar_material(
  current_setting('prueba.material')::uuid, 'Perno del check 554', current_setting('prueba.fam_b')::uuid,
  (select id from public.unidades_medida where codigo = 'UND'), 'CHK554-PER');
reset role;
select test.afirmar(
  (select categoria_id = current_setting('prueba.fam_b')::uuid and subfamilia_id is null
     from public.materiales where id = current_setting('prueba.material')::uuid),
  'Almacén cambia la familia al revisar el material y la subfamilia anterior se suelta');
select test.debe_fallar(
  format('update public.materiales set subfamilia_id = %L where id = %L', current_setting('prueba.sub_a'), current_setting('prueba.material')),
  'fijar por fuera una subfamilia de otra familia se rechaza', 'no es de la familia');
select test.debe_fallar(
  format('update public.materiales set categoria_id = %L, subfamilia_id = %L where id = %L',
         current_setting('prueba.fam_b'), current_setting('prueba.sub_a'), current_setting('prueba.material')),
  'cambiar familia y poner una subfamilia ajena a la vez se rechaza', 'no es de la familia');

-- 5. Nadie más ---------------------------------------------------------------------
select test.como_usuario(current_setting('prueba.ger')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select public.almacen_fijar_subfamilia(%L, %L)', current_setting('prueba.material'), current_setting('prueba.sub_b')),
  'Gerencia no fija la subfamilia', 'almacen.recibir');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_b'), 'DE GERENCIA'),
  'Gerencia no crea subfamilias', 'almacen.recibir');
reset role;

select test.como_usuario(current_setting('prueba.sup')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select public.almacen_fijar_subfamilia(%L, %L)', current_setting('prueba.material'), current_setting('prueba.sub_b')),
  'un supervisor no fija la subfamilia', 'almacen.recibir');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_b'), 'DEL SUPERVISOR'),
  'un supervisor no crea subfamilias', 'almacen.recibir');
reset role;

-- `anon` no puede entrar al esquema `test`: se le pregunta a Postgres.
select test.afirmar(
  not has_function_privilege('anon', 'public.almacen_fijar_subfamilia(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.almacen_crear_subfamilia(uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_subfamilia_de_su_familia()', 'execute'),
  'anon no ejecuta las funciones, y el disparador no lo llama nadie a mano');
select test.afirmar(
  not has_table_privilege('anon', 'public.subfamilias_material', 'select')
  and not has_table_privilege('authenticated', 'public.subfamilias_material', 'insert')
  and not has_table_privilege('authenticated', 'public.subfamilias_material', 'update')
  and not has_table_privilege('authenticated', 'public.subfamilias_material', 'delete'),
  'anon no lee las subfamilias y nadie las escribe directo');

select test.afirmar(
  (select subfamilia_id is null from public.materiales where id = current_setting('prueba.material')::uuid),
  'nada de lo rechazado cambió el material');

-- 6. Diseño, dueño del catálogo -------------------------------------------------------
select test.como_usuario(current_setting('prueba.dis')::uuid);
set local role authenticated;
update public.materiales set subfamilia_id = current_setting('prueba.sub_b')::uuid where id = current_setting('prueba.material')::uuid;
select test.debe_fallar(
  format('update public.materiales set subfamilia_id = %L where id = %L', current_setting('prueba.sub_a'), current_setting('prueba.material')),
  'Diseño tampoco pone una subfamilia de otra familia', 'no es de la familia');
select test.debe_fallar(
  format('select public.almacen_crear_subfamilia(%L, %L, %L)', gen_random_uuid(), current_setting('prueba.fam_b'), 'DE DISENO'),
  'Diseño no crea subfamilias', 'almacen.recibir');
reset role;
select test.afirmar(
  (select subfamilia_id = current_setting('prueba.sub_b')::uuid from public.materiales where id = current_setting('prueba.material')::uuid),
  'Diseño fija al corregir el material una subfamilia de su familia');

rollback;
