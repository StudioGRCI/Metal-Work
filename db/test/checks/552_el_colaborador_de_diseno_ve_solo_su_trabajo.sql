-- El colaborador de Diseño ve solo su trabajo (migración 20261207100000,
-- observaciones de los colaboradores de Diseño del 2026-12-07).
--
--   1. Ya no tiene Gestión de materiales (`diseno.materiales`) ni el stock de
--      Almacén (`almacen.stock`); conserva el catálogo en consulta.
--   2. La lista de OT se ordena por la hora en que se cargó cada una:
--      `ot_resumen` trae `creado_en` y sigue con `security_invoker`.
--   3. En esa lista lee la razón social del cliente y el nombre de la unidad
--      de cada OT (`datos_de_ordenes_para_diseno`) sin leer las tablas de
--      clientes ni de unidades; quien no prepara el informe no los recibe por
--      esa puerta.
--   4. Busca su OT por cliente, placa o código (`ordenes_que_busca_diseno`),
--      que la vista de la lista le da vacíos.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA552', 'Colaborador', 'qa-552-colab@demo.pe', 'DISENO_COLABORADOR', :'sede_id') as colab_id \gset
select test.crear_usuario('QA552', 'Almacén', 'qa-552-almacen@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('QA552', 'Calidad', 'qa-552-calidad@demo.pe', 'CALIDAD', :'sede_id') as calidad_id \gset
select set_config('prueba.ot', gen_random_uuid()::text, true);
select set_config('prueba.cliente', gen_random_uuid()::text, true);
select set_config('prueba.unidad', gen_random_uuid()::text, true);

-- 1. Sus permisos ------------------------------------------------------------
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo in ('diseno.materiales', 'almacen.stock', 'clientes.ver'))
  and exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo = 'diseno.ver_materiales'),
  'el colaborador no tiene Gestión de materiales, stock ni clientes; el catálogo sí, en consulta');

-- 2. La vista de la lista trae la hora de carga y sigue respetando el RLS ----
select test.afirmar(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ot_resumen' and column_name = 'creado_en'),
  'ot_resumen trae creado_en para ordenar por ingreso');
select test.afirmar(
  (select coalesce(reloptions, '{}') @> array['security_invoker=true'] from pg_class where oid = 'public.ot_resumen'::regclass),
  'ot_resumen sigue con security_invoker: no corre como su dueño');

-- Armazón: una OT con cliente, sin pasar por las reglas de esas tablas.
set local session_replication_role = replica;
insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
values (current_setting('prueba.cliente')::uuid, 'RUC', '20990000552', 'QA CLIENTE DEL COLABORADOR S.A.C.');
insert into public.unidades (id, cliente_id, placa, codigo_interno, marca, modelo)
values (current_setting('prueba.unidad')::uuid, current_setting('prueba.cliente')::uuid, 'QAX-552', 'QA_SR_552', 'VOLVO', 'FH');
insert into public.ordenes_trabajo (id, numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro)
values (current_setting('prueba.ot')::uuid, '9552-2099', current_setting('prueba.cliente')::uuid, current_setting('prueba.unidad')::uuid, :'sede_id',
        'FABRICACION', 'NORMAL', 'Orden QA del colaborador', 'APROBADA', current_date);
set local session_replication_role = origin;

set local role authenticated;

-- 3. El cliente, solo su nombre y solo para quien prepara el informe ---------
select test.como_usuario(:'colab_id');
select test.afirmar(
  (select cliente = 'QA CLIENTE DEL COLABORADOR S.A.C.'
     from public.datos_de_ordenes_para_diseno(array[current_setting('prueba.ot')::uuid])),
  'el colaborador lee la razón social del cliente de la OT');
select test.afirmar(
  (select placa = 'QAX-552' and codigo_interno = 'QA_SR_552' and marca = 'VOLVO'
     from public.datos_de_ordenes_para_diseno(array[current_setting('prueba.ot')::uuid])),
  'y el nombre de la unidad: la lista ya no dice «Unidad sin placa»');
select test.afirmar(
  (select count(*) = 0 from public.unidades where id = current_setting('prueba.unidad')::uuid),
  'sin leer la tabla de unidades');
select test.afirmar(
  current_setting('prueba.ot')::uuid in (select * from public.ordenes_que_busca_diseno(array['cliente', 'colaborador'])),
  'encuentra su OT buscando por el cliente');
select test.afirmar(
  current_setting('prueba.ot')::uuid in (select * from public.ordenes_que_busca_diseno(array['qax-552']))
  and current_setting('prueba.ot')::uuid in (select * from public.ordenes_que_busca_diseno(array['qa_sr_552']))
  and current_setting('prueba.ot')::uuid in (select * from public.ordenes_que_busca_diseno(array['9552'])),
  'y por la placa, el código o el número');
select test.afirmar(
  current_setting('prueba.ot')::uuid not in (select * from public.ordenes_que_busca_diseno(array['colaborador', 'palabra-que-no-esta'])),
  'cada palabra tiene que estar: con una que no está, no sale');
select test.afirmar(
  (select count(*) = 0 from public.clientes where id = current_setting('prueba.cliente')::uuid),
  'pero no lee la tabla de clientes (ni RUC ni teléfono)');
select test.afirmar(
  (select cliente is null from public.ot_resumen where id = current_setting('prueba.ot')::uuid),
  'la vista de la lista tampoco le da el cliente: la puerta es la función');
select test.afirmar(
  (select count(*) = 1 from public.ot_resumen where id = current_setting('prueba.ot')::uuid and creado_en is not null),
  'y le da la hora en que se cargó la OT');
select test.afirmar(
  (select not public.tiene_permiso('almacen.stock') and not public.tiene_permiso('diseno.materiales')),
  'con su sesión, sin stock ni Gestión de materiales');
select test.debe_fallar(
  $$select public.guardar_material_codigo(null, 'QA_552', (select id from public.materiales limit 1), 1, null, null)$$,
  'el colaborador no carga la lista de materiales de un código', 'permiso');

select test.como_usuario(:'calidad_id');
select test.afirmar(
  (select count(*) = 0 from public.datos_de_ordenes_para_diseno(array[current_setting('prueba.ot')::uuid])),
  'Calidad no recibe el cliente por esa puerta');
select test.afirmar(
  (select count(*) = 0 from public.ordenes_que_busca_diseno(array['colaborador'])),
  'ni busca por cliente por la de Diseño');
select test.como_usuario(:'almacen_id');
select test.afirmar(
  (select count(*) = 0 from public.datos_de_ordenes_para_diseno(array[current_setting('prueba.ot')::uuid])),
  'Almacén tampoco');

reset role;
select test.afirmar(
  not has_function_privilege('anon', 'public.datos_de_ordenes_para_diseno(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.ordenes_que_busca_diseno(text[])', 'execute'),
  'anon no ejecuta las funciones');

rollback;
