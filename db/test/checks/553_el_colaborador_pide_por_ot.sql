-- El colaborador de Diseño pide el material de cada OT y no lo corrige ni lo
-- anula (migración 20261207510000, observaciones de los colaboradores de
-- Diseño del 2026-12-07, láminas 3 y 4).
--
--   1. Emite su RQ para el código de la OT: la cabecera y los insumos entran.
--   2. Lee lo que se pidió para ese código, con el grupo, la unidad y la
--      especificación del material: es la tabla de su pantalla.
--   3. Ya registrado, no lo corrige, no lo anula ni le agrega insumos, aunque
--      sea suyo: si algo cambió, pide otro.
--   4. Lo que se pasa del metrado lo sigue sustentando, ya registrado: el
--      sustento va a otra tabla. Si Requerimientos no lo autoriza, el aviso
--      le dice que sustente otra vez o pida otro RQ, no que corrija o anule.
--   5. Solo pide material de una OT: ni el gasto operativo del área ni un
--      RQ con PLANTA u OFICINA, tampoco por la API.
--   6. Las reglas están puestas y nadie las llama a mano.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`. El
-- check es una sola transacción: para que «ya registrado» sea de verdad, el RQ
-- se corre una hora atrás (sin disparadores) antes de probar la corrección.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA553', 'Colaborador', 'qa-553-colab@demo.pe', 'DISENO_COLABORADOR', :'sede_id') as colab_id \gset
select set_config('prueba.colab', :'colab_id', true);
select set_config('prueba.rq', gen_random_uuid()::text, true);
select set_config('prueba.area', (select id::text from public.areas where codigo = 'MTZ'), true);
insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, especificacion_tecnica)
values ('CHK553-PLA', 'Plancha del check 553',
        (select id from public.categorias_material where activo order by codigo limit 1),
        (select id from public.unidades_medida where codigo = 'UND'),
        'LAF 3 mm, 4 x 8 pies');
select set_config('prueba.material', (select id::text from public.materiales where codigo = 'CHK553-PLA'), true);
-- El metrado de Diseño para ese código: 1 plancha. Pedir 4 se pasa en 3. Va
-- cargado antes que el RQ, que más abajo se corre una hora atrás: lo pedido
-- antes del metrado no se mide.
insert into public.codigo_materiales (codigo_interno, material_id, cantidad, creado_por, creado_en)
values ('CHK553_SR_O4_1_26/53', current_setting('prueba.material')::uuid, 1, :'colab_id', now() - interval '2 hours');
select test.crear_usuario('QA553', 'Requerimientos', 'qa-553-req@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
select set_config('prueba.req', :'req_id', true);

create or replace function pg_temp.como_colaborador() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.colab'), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.colab'), 'role', 'authenticated')::text, true);
end $$;
grant execute on function pg_temp.como_colaborador() to authenticated;

-- 1. Pide para el código de la OT --------------------------------------------
select pg_temp.como_colaborador();
set local role authenticated;
select public.emitir_requerimiento(current_setting('prueba.rq')::uuid, 'OPERACION', current_setting('prueba.area')::uuid, 'CHK553_SR_O4_1_26/53',
  'Material para la OT del check 553', null,
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 4)));
select test.afirmar(
  (select count(*) = 1 from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.rq')::uuid),
  'el colaborador emite su RQ con sus insumos');

-- 2. Lee lo pedido para ese código, como su tabla ----------------------------
select test.afirmar(
  (select l.cantidad = 4 and m.codigo = 'CHK553-PLA' and m.especificacion_tecnica = 'LAF 3 mm, 4 x 8 pies' and u.codigo = 'UND' and c.nombre is not null
     from public.requerimientos r
     join public.requerimiento_lineas l on l.requerimiento_id = r.id
     join public.materiales m on m.id = l.material_id
     join public.unidades_medida u on u.id = l.unidad_medida_id
     join public.categorias_material c on c.id = l.categoria_id
    where r.codigo_interno = 'CHK553_SR_O4_1_26/53'),
  'lee el insumo con su código, grupo, unidad y especificación');
reset role;

-- Ya registrado: una hora atrás, sin disparadores.
set local session_replication_role = replica;
update public.requerimientos set creado_en = now() - interval '1 hour' where id = current_setting('prueba.rq')::uuid;
set local session_replication_role = origin;

-- 3. Ya registrado no lo corrige ni lo anula ---------------------------------
select pg_temp.como_colaborador();
set local role authenticated;
select test.debe_fallar(
  $q$select public.corregir_requerimiento(gen_random_uuid(), current_setting('prueba.rq')::uuid, 'Cambió la cantidad del plano', null, null,
     jsonb_build_object('justificacion', 'La corrige el colaborador después'))$q$,
  'no lo corrige aunque sea suyo', 'añade otro requerimiento');
select test.debe_fallar(
  $q$select public.anular_requerimiento(current_setting('prueba.rq')::uuid, 'Ya no hace falta este material')$q$,
  'no lo anula', 'añade otro requerimiento');
-- Cualquier función que escriba los insumos con su sesión pasa por la misma regla.
reset role;
select test.debe_fallar(
  $q$insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad) values (current_setting('prueba.rq')::uuid, 9, 'Algo más', 1)$q$,
  'no le agrega insumos', 'añade otro requerimiento');
select test.debe_fallar(
  $q$update public.requerimiento_lineas set cantidad = 8 where requerimiento_id = current_setting('prueba.rq')::uuid$q$,
  'no cambia la cantidad', 'añade otro requerimiento');
set local role authenticated;
-- Y pide otro, que entra.
select set_config('prueba.rq2', gen_random_uuid()::text, true);
select public.emitir_requerimiento(current_setting('prueba.rq2')::uuid, 'OPERACION', current_setting('prueba.area')::uuid, 'CHK553_SR_O4_1_26/53',
  'Material que faltó para la OT del check 553', null,
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 2)));
select test.afirmar(
  (select count(*) = 2 from public.requerimientos where codigo_interno = 'CHK553_SR_O4_1_26/53'),
  'si algo cambió, pide otro RQ y entra');
reset role;

-- 4. Sustenta lo que se pasa del metrado, ya registrado ----------------------
select pg_temp.como_colaborador();
set local role authenticated;
select test.afirmar(
  (select estado = 'SIN_SUSTENTO' from public.metrado_de_requerimientos(array[current_setting('prueba.rq')::uuid]) where item = 1),
  'pedir 4 con 1 en el metrado espera su sustento');
select public.sustentar_insumos(current_setting('prueba.rq')::uuid,
  '[{"item": 1, "sustento": "El plano de piso lleva refuerzos que no estaban en el metrado"}]');
select test.afirmar(
  (select estado = 'POR_AUTORIZAR' from public.metrado_de_requerimientos(array[current_setting('prueba.rq')::uuid]) where item = 1),
  'el colaborador sustenta su RQ ya registrado');
reset role;
-- Requerimientos no lo autoriza: el aviso no le dice «corrige o anula».
select set_config('request.jwt.claim.sub', current_setting('prueba.req'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.req'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.autorizar_insumos(current_setting('prueba.rq')::uuid, '{1}', false, 'No va con el plano vigente');
reset role;
select test.afirmar(
  (select count(*) = 1 from public.notificaciones
    where usuario_id = current_setting('prueba.colab')::uuid and titulo like 'No autorizado:%'
      and cuerpo like '%Sustenta otra vez o, si la cantidad era otra, añade otro requerimiento.%'
      and cuerpo not like '%anula el requerimiento%'),
  'el «No autorizado» le dice que sustente otra vez o pida otro RQ');
select pg_temp.como_colaborador();
set local role authenticated;
select test.afirmar(
  (select estado = 'RECHAZADO' from public.metrado_de_requerimientos(array[current_setting('prueba.rq')::uuid]) where item = 1),
  'el insumo no autorizado espera otro sustento');
reset role;
-- El check es una sola transacción: el primer sustento y su «no» van media hora
-- atrás para que el nuevo sea el último, como en la vida real.
set local session_replication_role = replica;
update public.requerimiento_sustentos
   set sustentado_en = now() - interval '30 minutes', decidido_en = now() - interval '20 minutes', creado_en = now() - interval '30 minutes'
 where requerimiento_linea_id in (select id from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.rq')::uuid);
set local session_replication_role = origin;
select pg_temp.como_colaborador();
set local role authenticated;
select public.sustentar_insumos(current_setting('prueba.rq')::uuid,
  '[{"item": 1, "sustento": "Con el plano corregido sí lleva los refuerzos del piso"}]');
select test.afirmar(
  (select estado = 'POR_AUTORIZAR' from public.metrado_de_requerimientos(array[current_setting('prueba.rq')::uuid]) where item = 1),
  'y lo sustenta otra vez');
reset role;
-- A quien no es colaborador, el aviso de siempre.
select test.afirmar(
  (select prosrc like '%Corrige la cantidad o el material con su justificante, o anula el requerimiento.%'
     from pg_proc where oid = 'public.autorizar_insumos(uuid, smallint[], boolean, text)'::regprocedure),
  'a los demás el «No autorizado» les sigue diciendo que corrijan o anulen');

-- 5. Solo material de una OT ------------------------------------------------
select pg_temp.como_colaborador();
set local role authenticated;
select test.debe_fallar(
  $q$select public.emitir_requerimiento_del_area(gen_random_uuid(), current_setting('prueba.area')::uuid,
     'Gasto del área que no es de una OT', null,
     jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 1)))$q$,
  'no registra el gasto operativo del área', 'material de una OT');
select test.debe_fallar(
  $q$select public.emitir_requerimiento(gen_random_uuid(), 'OPERACION', current_setting('prueba.area')::uuid, 'OFICINA',
     'Material para la oficina, no de una OT', null,
     jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 1)))$q$,
  'no pide para OFICINA', 'material de una OT');
reset role;

-- 6. Las reglas, en su lugar ----------------------------------------------------
select test.afirmar(
  (select count(*) = 2 from pg_trigger where tgname = 'trg_el_colaborador_solo_toca_sus_rq' and tgenabled = 'O'),
  'la regla está activa en las dos tablas');
select test.afirmar(
  not has_function_privilege('authenticated', 'public.fn_el_colaborador_solo_toca_sus_rq()', 'execute'),
  'la función del disparador no la llama nadie a mano');
select test.afirmar(
  (select count(*) = 1 from pg_trigger where tgname = 'trg_el_colaborador_pide_para_una_ot' and tgenabled = 'O')
  and not has_function_privilege('authenticated', 'public.fn_el_colaborador_pide_para_una_ot()', 'execute'),
  'el freno de lo que pide está activo y nadie lo llama a mano');

rollback;
