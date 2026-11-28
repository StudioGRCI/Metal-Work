\set ON_ERROR_STOP on
-- El costo cerrado por la OT no pasa después a un código interno
-- (migración 20261128160000).
--
-- Administración cierra por la OT el costo de la OT A (fabricación de una unidad
-- sin código). Después se intenta pasarla al lado del código por cada puerta,
-- cada una con el puesto que de verdad la usa y su rol real:
--   1. Diseño le pone código interno a la unidad de A          → la rechaza
--   2. Administración cambia A a mantenimiento                 → la rechaza
--   3. Administración pasa A a una unidad con código           → la rechaza
-- Y lo que no la pasa al código sigue entrando:
--   4. Diseño le pone PLANTA a la unidad de A                  → entra
--   5. Diseño cambia la placa de la unidad de A                → entra
--   6. Administración cambia la descripción de A               → entra
--   7. Diseño le pone código a la unidad de B, sin cierre      → entra
-- Cada rechazo se compara con su mensaje exacto: si otra regla cortara antes,
-- este check no probaría la suya.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA','Oficina','qa-508-oficina@demo.pe','ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA','Diseno','qa-508-diseno@demo.pe','DISENO', :'sede_id') as diseno_id \gset

select set_config('prueba.c.oficina', :'oficina_id', true);
select set_config('prueba.c.diseno', :'diseno_id', true);
select set_config('prueba.c.a', gen_random_uuid()::text, true);
select set_config('prueba.c.b', gen_random_uuid()::text, true);
select set_config('prueba.c.u_a', gen_random_uuid()::text, true);
select set_config('prueba.c.u_b', gen_random_uuid()::text, true);
select set_config('prueba.c.u_codigo', gen_random_uuid()::text, true);

select test.como_usuario(:'oficina_id');
set local session_replication_role = replica;

do $armazon$
declare
  v_a uuid := current_setting('prueba.c.a')::uuid;
  v_b uuid := current_setting('prueba.c.b')::uuid;
  v_u_a uuid := current_setting('prueba.c.u_a')::uuid;
  v_u_b uuid := current_setting('prueba.c.u_b')::uuid;
  v_u_codigo uuid := current_setting('prueba.c.u_codigo')::uuid;
  v_quien uuid := current_setting('prueba.c.oficina')::uuid;
  v_cliente uuid := gen_random_uuid();
  v_mtz uuid := (select id from public.areas where codigo = 'MTZ');
  v_sede uuid := (select id from public.sedes order by nombre limit 1);
begin
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
  values (v_cliente, 'RUC', '20990000508', 'QA COSTO CERRADO POR LA OT');

  insert into public.unidades (id, cliente_id, placa, codigo_interno)
  values (v_u_a, v_cliente, 'QA5-081', null),
         (v_u_b, v_cliente, 'QA5-082', null),
         (v_u_codigo, v_cliente, 'QA5-083', 'QA_508_CODIGO');

  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, unidad_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro)
  values (v_a, '9521-2099', v_cliente, v_sede, v_u_a, 'FABRICACION', 'NORMAL', 'ORDEN QA CERRADA POR LA OT', 'TERMINADA', current_date),
         (v_b, '9522-2099', v_cliente, v_sede, v_u_b, 'FABRICACION', 'NORMAL', 'ORDEN QA SIN CIERRE', 'TERMINADA', current_date);

  insert into public.ot_gastos_areas (id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, estado, revisado_por, revisado_en)
  select g.id, g.o, v_mtz, 'SERVICIO', 'Servicio QA del cierre', current_date, 500, 'PEN',
         'ot/' || g.o || '/gastos/' || g.id || '.pdf', 'F-QA-508.pdf', 'APROBADO', v_quien, now()
    from (select gen_random_uuid() as id, o from unnest(array[v_a, v_b]) as o) g;
end;
$armazon$;

set local session_replication_role = origin;

do $test$
declare
  v_a uuid := current_setting('prueba.c.a')::uuid;
  v_b uuid := current_setting('prueba.c.b')::uuid;
  v_u_a uuid := current_setting('prueba.c.u_a')::uuid;
  v_u_b uuid := current_setting('prueba.c.u_b')::uuid;
  v_u_codigo uuid := current_setting('prueba.c.u_codigo')::uuid;
  v_oficina uuid := current_setting('prueba.c.oficina')::uuid;
  v_diseno uuid := current_setting('prueba.c.diseno')::uuid;
  v_msj text;
  v_n integer;
  v_caso record;
begin
  -- Administración cierra el costo de A por la OT, por la puerta de verdad.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  perform public.cerrar_costo_ot(v_a, 'Cierre QA por la OT');
  reset role;
  select count(*) into v_n from public.ot_cierres_costo where orden_id = v_a;
  perform test.afirmar(v_n = 1, format('Administración cerró el costo de la OT A (hay %s cierres)', v_n));

  -- Los dos puestos tienen la llave de su puerta: si no, el rechazo no probaría nada.
  perform test.como_usuario(v_diseno);
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('diseno.unidades'), 'Diseño edita las unidades');
  reset role;
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('ordenes.editar'), 'Administración edita las OT');
  reset role;

  -- 1-3. Cada puerta que la pasaría al lado del código la rechaza con su mensaje.
  for v_caso in
    select * from (values
      ('diseno', format('update public.unidades set codigo_interno = %L where id = %L', '  qa_508  nuevo ', v_u_a),
       'La OT 9521-2099 de esta unidad ya tiene el costo cerrado sin código interno: la unidad no puede tomar el código QA_508 NUEVO.'),
      ('oficina', format('update public.ordenes_trabajo set tipo_trabajo = %L where id = %L', 'MANTENIMIENTO', v_a),
       'La OT 9521-2099 ya tiene el costo cerrado sin código interno: no puede pasar a un tipo de trabajo ni a una unidad que se costean por código.'),
      ('oficina', format('update public.ordenes_trabajo set unidad_id = %L where id = %L', v_u_codigo, v_a),
       'La OT 9521-2099 ya tiene el costo cerrado sin código interno: no puede pasar a un tipo de trabajo ni a una unidad que se costean por código.')
    ) as t(quien, sentencia, esperado)
  loop
    perform test.como_usuario(current_setting('prueba.c.' || v_caso.quien)::uuid);
    set local role authenticated;
    v_msj := null;
    begin
      execute v_caso.sentencia;
    exception when others then
      v_msj := sqlerrm;
    end;
    reset role;
    perform test.afirmar(v_msj = v_caso.esperado,
      format('%s no pasa al código la OT ya cerrada (dio: %s)', v_caso.sentencia, coalesce(v_msj, 'entró')));
  end loop;

  select count(*) into v_n from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.id = v_a and o.tipo_trabajo::text = 'FABRICACION' and o.unidad_id = v_u_a and u.codigo_interno is null;
  perform test.afirmar(v_n = 1, 'la OT A sigue de fabricación, en su unidad y sin código');

  -- 4-5. Diseño le pone PLANTA y cambia la placa de la unidad de A: no la pasan al código.
  perform test.como_usuario(v_diseno);
  set local role authenticated;
  update public.unidades set codigo_interno = 'planta' where id = v_u_a;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Diseño le pone PLANTA a la unidad de A (afectó %s)', v_n));
  set local role authenticated;
  update public.unidades set placa = 'QA5-089' where id = v_u_a;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Diseño cambia la placa de la unidad de A (afectó %s)', v_n));

  -- 7. Una unidad sin ningún cierre toma su código como siempre.
  set local role authenticated;
  update public.unidades set codigo_interno = 'QA_508_B' where id = v_u_b;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Diseño le pone código a la unidad de B, sin cierre (afectó %s)', v_n));

  -- 6. Administración sigue editando lo demás de la OT cerrada.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  update public.ordenes_trabajo set descripcion = 'ORDEN QA CERRADA POR LA OT, CORREGIDA' where id = v_a;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Administración cambia la descripción de la OT A (afectó %s)', v_n));
end;
$test$;

rollback;
