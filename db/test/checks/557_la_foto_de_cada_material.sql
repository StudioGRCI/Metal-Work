-- La foto de cada material del almacén (migración 20261210400000, entrega aparte
-- del inventario por familia, aprobada por StudioGRCI el 2026-12-10: «Sí, como
-- entrega aparte»).
--
--   1. Almacén sube una foto a su carpeta y la pone: queda vigente, con el tipo y
--      el tamaño que guardó Storage. El mismo envío otra vez no duplica.
--   2. La cambia: la anterior queda quitada (por quién y cuándo), no se borra, y
--      sigue sin poder quitarse de Storage.
--   3. Lo que se rechaza: la foto vista vieja (otra persona la cambió), una ruta
--      de otra cuenta o de otro material, una foto que no está en Storage, una
--      ya usada, un material inactivo.
--   4. Quitar: solo la que la pantalla mostraba; repetido, lo de antes.
--   5. Quién ve y quién escribe: toda cuenta activa ve la tabla y la foto
--      anotada; la suelta, solo su dueño, que la quita. Gerencia y un
--      supervisor no suben ni ponen; `anon` no ejecuta. Solo ALMACENERO tiene
--      `almacen.recibir`. Nadie escribe la tabla directo.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Storage, como en Supabase: con RLS y con lo que `authenticated` puede hacer ahí.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid; i int; v_m uuid;
begin
  foreach v in array array['ALMACENERO:almacenero', 'ALMACENERO:almacenero2', 'GERENTE:gerente', 'SUPERVISOR:supervisor'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 557', split_part(v, ':', 2) || '.557@prueba.local', split_part(v, ':', 1));
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  for i in 1..3 loop
    v_m := gen_random_uuid();
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
    values (v_m, 'CHK557-' || i, 'Llanta ' || i || ' del check 557',
            (select id from public.categorias_material where activo order by codigo limit 1),
            (select id from public.unidades_medida where codigo = 'UND'));
    perform set_config('prueba.m' || i, v_m::text, true);
  end loop;
  update public.materiales set activo = false where id = current_setting('prueba.m3')::uuid;
  foreach v in array array['f1', 'f2', 'f3', 'f4', 'suelta', 'ajena'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.m(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
-- La ruta de una foto: {cuenta}/{material}/{foto}.jpg
create or replace function pg_temp.ruta(p_dueno text, p_mat text, p_foto text) returns text language sql as $$
  select current_setting('prueba.' || p_dueno) || '/' || current_setting('prueba.' || p_mat) || '/' || current_setting('prueba.' || p_foto) || '.jpg';
$$;
-- Lo que hace Storage al subir, con la sesión puesta: pasa por la política de subir.
create or replace function pg_temp.subir(p_dueno text, p_mat text, p_foto text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('fotos-materiales', pg_temp.ruta(p_dueno, p_mat, p_foto),
          current_setting('prueba.' || p_dueno)::uuid, current_setting('prueba.' || p_dueno),
          jsonb_build_object('mimetype', 'image/jpeg', 'size', 184113));
$$;
create or replace function pg_temp.vigente(p_mat text) returns text language sql as $$
  select ruta from public.material_fotos where material_id = pg_temp.m(p_mat) and quitada_en is null;
$$;

-- ============================================ 5a. Nadie más sube ni pone (antes de todo)
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.subir('gerente', 'm1', 'ajena')$q$, 'Gerencia no sube fotos de materiales', 'row-level security');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, null)', pg_temp.m('m1'), pg_temp.ruta('gerente', 'm1', 'ajena')),
  'ni pone la foto de un material', 'almacen.recibir');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.subir('supervisor', 'm1', 'ajena')$q$, 'un supervisor no sube', 'row-level security');
select test.debe_fallar(format('select public.almacen_quitar_foto_material(%L, %L)', pg_temp.m('m1'), 'x'),
  'ni quita', 'almacen.recibir');
reset role;
select test.afirmar(
  not has_function_privilege('anon', 'public.almacen_poner_foto_material(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.almacen_quitar_foto_material(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.foto_de_material_anotada(text)', 'execute')
  and (select array_agg(r.codigo::text order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
        where rp.permiso_codigo = 'almacen.recibir') = array['ALMACENERO'],
  'anon no ejecuta las funciones, y solo ALMACENERO tiene almacen.recibir');

-- ============================================ 1. Almacén pone la foto
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.subir('almacenero', 'm1', 'f1');
select test.debe_fallar($q$select pg_temp.subir('almacenero2', 'm1', 'ajena')$q$, 'no sube a la carpeta de otra cuenta', 'row-level security');
select test.afirmar(public.almacen_poner_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f1'), null) = pg_temp.m('m1'),
  'Almacén pone la primera foto');
select test.afirmar(public.almacen_poner_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f1'), null) = pg_temp.m('m1'),
  'el mismo envío otra vez devuelve lo de antes');
select test.afirmar(
  (select count(*) from public.material_fotos where material_id = pg_temp.m('m1')) = 1
  and pg_temp.vigente('m1') = pg_temp.ruta('almacenero', 'm1', 'f1')
  and (select mime_type = 'image/jpeg' and tamano_bytes = 184113 and subida_por = pg_temp.m('almacenero')
         from public.material_fotos where material_id = pg_temp.m('m1')),
  'una sola fila, vigente, con el tipo y el tamaño de Storage y quién la puso');

-- ============================================ 3. Lo que se rechaza
select pg_temp.subir('almacenero', 'm1', 'f2');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, null)', pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f2')),
  'con la foto vista vieja (la pantalla creía que no tenía) no la pisa', 'la foto de «');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, %L)', pg_temp.m('m2'), pg_temp.ruta('almacenero', 'm1', 'f2'), null),
  'una foto de la carpeta de otro material no va', 'Vuelve a elegir la foto');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, null)', pg_temp.m('m2'), pg_temp.ruta('almacenero', 'm2', 'f4')),
  'una foto que no está en Storage no va', 'no terminó de subir');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, null)', pg_temp.m('m3'), pg_temp.ruta('almacenero', 'm3', 'f4')),
  'un material inactivo no lleva foto', 'no está activo');
reset role;

-- La ruta de otra cuenta: almacenero2 sube la suya y almacenero quiere ponerla a su nombre.
select pg_temp.como('almacenero2');
set local role authenticated;
select pg_temp.subir('almacenero2', 'm2', 'ajena');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, null)', pg_temp.m('m2'), pg_temp.ruta('almacenero2', 'm2', 'ajena')),
  'la foto subida por otra cuenta no la pone esta', 'Vuelve a elegir la foto');

-- ============================================ 2. La cambia
select test.afirmar(public.almacen_poner_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f2'), pg_temp.ruta('almacenero', 'm1', 'f1')) = pg_temp.m('m1'),
  'con la foto vista vigente, la cambia');
select test.afirmar(
  pg_temp.vigente('m1') = pg_temp.ruta('almacenero', 'm1', 'f2')
  and (select quitada_en is not null and quitada_por = pg_temp.m('almacenero')
         from public.material_fotos where ruta = pg_temp.ruta('almacenero', 'm1', 'f1'))
  and (select count(*) from public.material_fotos where material_id = pg_temp.m('m1')) = 2,
  'la nueva vigente; la anterior queda quitada, con quién y cuándo, sin borrarse');
select test.debe_fallar(format('select public.almacen_poner_foto_material(%L, %L, %L)', pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f1'), pg_temp.ruta('almacenero', 'm1', 'f2')),
  'la foto ya reemplazada no vuelve como nueva', 'la primera vez que la enviaste');
with q as (delete from storage.objects where bucket_id = 'fotos-materiales' and name = pg_temp.ruta('almacenero', 'm1', 'f1') returning 1)
select test.afirmar((select count(*) from q) = 0, 'la reemplazada no se quita de Storage, ni su dueño');
select pg_temp.subir('almacenero', 'm1', 'suelta');
with q as (delete from storage.objects where bucket_id = 'fotos-materiales' and name = pg_temp.ruta('almacenero', 'm1', 'suelta') returning 1)
select test.afirmar((select count(*) from q) = 1, 'la suelta sí la quita su dueño');
select pg_temp.subir('almacenero', 'm1', 'suelta');
reset role;

-- ============================================ 5b. Quién ve
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select count(*) from public.material_fotos where material_id = pg_temp.m('m1')) = 2
  and (select count(*) from storage.objects where bucket_id = 'fotos-materiales'
         and name in (pg_temp.ruta('almacenero', 'm1', 'f1'), pg_temp.ruta('almacenero', 'm1', 'f2'))) = 2
  and (select count(*) from storage.objects where bucket_id = 'fotos-materiales'
         and name in (pg_temp.ruta('almacenero', 'm1', 'suelta'), pg_temp.ruta('almacenero2', 'm2', 'ajena'))) = 0,
  'Gerencia ve las fotos anotadas, en la tabla y en Storage, y no las sueltas');
with q as (delete from storage.objects where bucket_id = 'fotos-materiales' returning 1)
select test.afirmar((select count(*) from q) = 0, 'y no quita ninguna');
select test.debe_fallar($q$update public.material_fotos set quitada_en = now()$q$, 'ni cambia la tabla', 'permission denied');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($q$insert into public.material_fotos (material_id, ruta, mime_type, tamano_bytes) values (pg_temp.m('m2'), 'x', 'image/jpeg', 1)$q$,
  'ni Almacén escribe la tabla directo', 'permission denied');
select test.debe_fallar($q$delete from public.material_fotos$q$, 'ni la borra', 'permission denied');

-- ============================================ 4. Quitar
select test.debe_fallar(format('select public.almacen_quitar_foto_material(%L, %L)', pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f1')),
  'no quita con la foto vista vieja', 'la foto de «');
select test.afirmar(public.almacen_quitar_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f2')) = pg_temp.m('m1'),
  'quita la que la pantalla mostraba');
select test.afirmar(public.almacen_quitar_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f2')) = pg_temp.m('m1'),
  'el mismo envío otra vez devuelve lo de antes');
select test.afirmar(pg_temp.vigente('m1') is null
  and (select count(*) from public.material_fotos where material_id = pg_temp.m('m1') and quitada_en is not null) = 2,
  'sin foto vigente, y las dos quedan como registro');
select pg_temp.subir('almacenero', 'm1', 'f3');
select test.afirmar(public.almacen_poner_foto_material(pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f3'), null) = pg_temp.m('m1'),
  'sin foto, pone otra con la vista vacía');
reset role;

-- El registro no se cambia ni se borra, ni sin sesión.
select test.debe_fallar(format('update public.material_fotos set ruta = %L where ruta = %L', 'x', pg_temp.ruta('almacenero', 'm1', 'f1')),
  'la ruta de una foto del registro no se cambia', 'queda como registro');
select test.debe_fallar(format('update public.material_fotos set quitada_en = null where ruta = %L', pg_temp.ruta('almacenero', 'm1', 'f1')),
  'la quitada no vuelve a vigente', 'queda como registro');
select test.debe_fallar(format('delete from public.material_fotos where ruta = %L', pg_temp.ruta('almacenero', 'm1', 'f1')),
  'ni se borra', 'queda como registro');

-- Otra cuenta de Almacén, con la pantalla de antes de quitarla, no la quita de nuevo ni pisa la nueva.
select pg_temp.como('almacenero2');
set local role authenticated;
select test.debe_fallar(format('select public.almacen_quitar_foto_material(%L, %L)', pg_temp.m('m1'), pg_temp.ruta('almacenero', 'm1', 'f2')),
  'otra cuenta con la pantalla vieja no da por quitada la foto nueva', 'la foto de «');
reset role;
select test.afirmar(pg_temp.vigente('m1') = pg_temp.ruta('almacenero', 'm1', 'f3'), 'la nueva sigue vigente');

rollback;
