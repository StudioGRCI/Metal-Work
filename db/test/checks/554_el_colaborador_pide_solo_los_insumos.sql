-- El colaborador de Diseño pide solo los insumos, y Requerimientos completa el
-- área y la justificación al validarlo (migración 20261209100000,
-- observaciones de los colaboradores de Diseño del 2026-12-07, lámina 4).
--
--   1. El colaborador emite su RQ de operación con el área Diseño y la
--      justificación «Material para la OT …»: nace como pedido.
--   2. Nadie más pide el de operación con Diseño: Diseño es un área del de
--      Administración.
--   3. Requerimientos lo completa y lo valida en un paso: el área pasa a
--      Maestranza y la justificación cambia; el mismo envío repetido no falla.
--   4. Puede dejarlo con Diseño, pero no pasarlo a un área de oficina, ni
--      dejar la justificación corta.
--   5. El pedido que ya dice su área (el de una supervisión) no se completa:
--      se valida como siempre.
--   6. Fuera de esa función el área no cambia, ni siquiera como `postgres`; el
--      colaborador no la llama, y `anon` tampoco.
--
-- Con las cuentas de los puestos —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA554', 'Colaborador', 'qa-554-colab@demo.pe', 'DISENO_COLABORADOR', :'sede_id') as colab_id \gset
select test.crear_usuario('QA554', 'Requerimientos', 'qa-554-req@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
select set_config('prueba.colab', :'colab_id', true);
select set_config('prueba.req', :'req_id', true);
select set_config('prueba.dis', (select id::text from public.areas where codigo = 'DIS'), true);
select set_config('prueba.mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
select set_config('prueba.log', (select id::text from public.areas where codigo = 'LOG'), true);
select set_config('prueba.rq', gen_random_uuid()::text, true);
select set_config('prueba.rq2', gen_random_uuid()::text, true);
select set_config('prueba.rq3', gen_random_uuid()::text, true);
insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
values ('CHK554-PLA', 'Plancha del check 554',
        (select id from public.categorias_material where activo order by codigo limit 1),
        (select id from public.unidades_medida where codigo = 'UND'));
select set_config('prueba.material', (select id::text from public.materiales where codigo = 'CHK554-PLA'), true);

create or replace function pg_temp.como(p_usuario text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_usuario, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
end $$;
grant execute on function pg_temp.como(text) to authenticated;

create or replace function pg_temp.lineas(p_cantidad int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', p_cantidad));
$$;
grant execute on function pg_temp.lineas(int) to authenticated;

-- 1. El colaborador pide con el área Diseño ----------------------------------
select pg_temp.como(current_setting('prueba.colab'));
set local role authenticated;
select public.emitir_requerimiento(current_setting('prueba.rq')::uuid, 'OPERACION', current_setting('prueba.dis')::uuid,
  'CHK554_SR_O4_1_26/54', 'Material para la OT 9554-2026', null, pg_temp.lineas(3));
select test.afirmar(
  (select estado = 'PEDIDO' and area_id = current_setting('prueba.dis')::uuid and justificacion = 'Material para la OT 9554-2026'
     from public.requerimientos where id = current_setting('prueba.rq')::uuid),
  'el RQ del colaborador nace como pedido, con el área Diseño');
-- Otro con Diseño y uno con Maestranza, para los casos de abajo.
select public.emitir_requerimiento(current_setting('prueba.rq2')::uuid, 'OPERACION', current_setting('prueba.dis')::uuid,
  'CHK554_SR_O4_1_26/54', 'Material para la OT 9554-2026', null, pg_temp.lineas(1));
select public.emitir_requerimiento(current_setting('prueba.rq3')::uuid, 'OPERACION', current_setting('prueba.mtz')::uuid,
  'CHK554_SR_O4_1_26/54', 'Material para la OT 9554-2026', null, pg_temp.lineas(2));
-- 6. El colaborador no completa ni valida.
select test.debe_fallar(
  $q$select public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.mtz')::uuid, 'Para el chasis de la OT 9554', null)$q$,
  'el colaborador no completa su pedido', 'lo valida Requerimientos');
reset role;

-- 2. Nadie más pide el de operación con Diseño -------------------------------
select pg_temp.como(current_setting('prueba.req'));
set local role authenticated;
select test.debe_fallar(
  $q$select public.emitir_requerimiento(gen_random_uuid(), 'OPERACION', current_setting('prueba.dis')::uuid,
     'CHK554_SR_O4_1_26/54', 'Material para la OT 9554-2026', null, pg_temp.lineas(1))$q$,
  'Requerimientos no pide el de operación con Diseño', 'no pide por el requerimiento de operación');

-- 4. No lo pasa a un área de oficina ni deja la justificación corta ----------
select test.debe_fallar(
  $q$select public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.log')::uuid, 'Para el chasis de la OT 9554', null)$q$,
  'no pasa a un área de oficina', 'Elige el área que necesita los insumos');
select test.debe_fallar(
  $q$select public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.mtz')::uuid, 'Corta', null)$q$,
  'la justificación corta no entra', 'al menos 10 caracteres');
select test.afirmar(
  (select estado = 'PEDIDO' and area_id = current_setting('prueba.dis')::uuid from public.requerimientos where id = current_setting('prueba.rq')::uuid),
  'lo rechazado no cambió nada');

-- 3. Lo completa y lo valida en un paso --------------------------------------
select public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.mtz')::uuid,
  'Planchas del piso del furgón de la OT 9554-2026', 'Sale del rack 2');
select test.afirmar(
  (select estado = 'POR_ATENDER' and area_id = current_setting('prueba.mtz')::uuid
          and justificacion = 'Planchas del piso del furgón de la OT 9554-2026'
          and validado_por = current_setting('prueba.req')::uuid and nota_validacion = 'Sale del rack 2'
     from public.requerimientos where id = current_setting('prueba.rq')::uuid),
  'Requerimientos pone el área y la justificación, y lo valida');
select test.afirmar(
  public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.mtz')::uuid,
    'Planchas del piso del furgón de la OT 9554-2026', 'Sale del rack 2') = current_setting('prueba.rq')::uuid,
  'el mismo envío repetido devuelve lo de antes');
select test.debe_fallar(
  $q$select public.completar_y_validar_pedido(current_setting('prueba.rq')::uuid, current_setting('prueba.dis')::uuid, 'Otra justificación más larga', null)$q$,
  'validado, ya no cambia de área', 'ya quedó validado');
-- Puede dejarlo con Diseño.
select public.completar_y_validar_pedido(current_setting('prueba.rq2')::uuid, current_setting('prueba.dis')::uuid,
  'Material para la OT 9554-2026', null);
select test.afirmar(
  (select estado = 'POR_ATENDER' and area_id = current_setting('prueba.dis')::uuid from public.requerimientos where id = current_setting('prueba.rq2')::uuid),
  'puede validarlo dejándolo con Diseño');

-- 5. El pedido que ya dice su área se valida como siempre --------------------
select test.debe_fallar(
  $q$select public.completar_y_validar_pedido(current_setting('prueba.rq3')::uuid, current_setting('prueba.mtz')::uuid, 'Otra justificación más larga', null)$q$,
  'el pedido con su área no se completa', 'ya dice qué área lo necesita');
select test.afirmar(
  public.validar_requerimiento(current_setting('prueba.rq3')::uuid, null) = current_setting('prueba.rq3')::uuid,
  'y se valida como siempre');
reset role;

-- 6. Fuera de la función el área no cambia ------------------------------------
select set_config('prueba.rq4', gen_random_uuid()::text, true);
select pg_temp.como(current_setting('prueba.colab'));
set local role authenticated;
select public.emitir_requerimiento(current_setting('prueba.rq4')::uuid, 'OPERACION', current_setting('prueba.dis')::uuid,
  'CHK554_SR_O4_1_26/54', 'Material para la OT 9554-2026', null, pg_temp.lineas(1));
reset role;
select test.debe_fallar(
  $q$update public.requerimientos set area_id = current_setting('prueba.mtz')::uuid where id = current_setting('prueba.rq4')::uuid$q$,
  'ni como postgres cambia el área de un pedido', 'ya se registró');
select test.afirmar(
  has_function_privilege('authenticated', 'public.completar_y_validar_pedido(uuid, uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.completar_y_validar_pedido(uuid, uuid, text, text)', 'execute'),
  'la llama authenticated y anon no');

select 'ok 554' as resultado;
rollback;
