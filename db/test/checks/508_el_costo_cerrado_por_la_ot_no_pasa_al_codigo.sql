\set ON_ERROR_STOP on
-- Un costo cerrado no cambia de lado (migración 20261128160000).
--
-- Administración cierra en la OT el costo de la OT A (fabricación, en una
-- unidad sin código). Y el código QA_508_K tiene su costo cerrado en Códigos
-- internos, como el de la garantía G («OT 9524-2099»). La OT T la abrió el
-- taller sin cliente, en una unidad cuya placa ese cliente ya tiene con código.
-- Se intenta cambiarlas de lado por cada puerta, cada una con el puesto que de
-- verdad la usa y su rol real:
--   1. Diseño le pone código interno a la unidad de A             → la rechaza
--   2. Administración cambia A a mantenimiento                    → la rechaza
--   3. Administración cierra en la OT el costo de T, sin cliente: al
--      ponérselo pasaría a la unidad con código              → la rechaza
--   4. Administración le pone código desde Editar OT
--      (`editar_ot_con_historial`)                                → la rechaza
--   5. Diseño le quita el código QA_508_K a su unidad             → la rechaza
--   6. Administración pasa la garantía G a fabricación            → la rechaza
-- Y lo que no la cambia de lado sigue entrando:
--   7. Diseño le pone PLANTA y cambia la placa de la unidad de A
--   8. Diseño le pone código a la unidad de B, que no tiene cierre
--   9. Administración cambia la descripción de A
--  10. Con el código QA_508_K reabierto, Diseño sí le cambia el código
--  11. Administración le pone cliente a T (`poner_cliente_a_orden`) y la
--      OT pasa a la unidad con código: no quedó sin salida
-- Cada rechazo se compara con su mensaje exacto: si otra regla cortara antes,
-- este check no probaría la suya.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA','Oficina','qa-508-oficina@demo.pe','ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA','Diseno','qa-508-diseno@demo.pe','DISENO', :'sede_id') as diseno_id \gset

select set_config('prueba.c.oficina', :'oficina_id', true);
select set_config('prueba.c.diseno', :'diseno_id', true);
select set_config('prueba.c.cliente', gen_random_uuid()::text, true);
select set_config('prueba.c.a', gen_random_uuid()::text, true);
select set_config('prueba.c.b', gen_random_uuid()::text, true);
select set_config('prueba.c.k', gen_random_uuid()::text, true);
select set_config('prueba.c.g', gen_random_uuid()::text, true);
select set_config('prueba.c.t', gen_random_uuid()::text, true);
select set_config('prueba.c.u_t', gen_random_uuid()::text, true);
select set_config('prueba.c.u_a', gen_random_uuid()::text, true);
select set_config('prueba.c.u_b', gen_random_uuid()::text, true);
select set_config('prueba.c.u_k', gen_random_uuid()::text, true);
select set_config('prueba.c.u_codigo', gen_random_uuid()::text, true);

select test.como_usuario(:'oficina_id');
set local session_replication_role = replica;

do $armazon$
declare
  v_a uuid := current_setting('prueba.c.a')::uuid;
  v_b uuid := current_setting('prueba.c.b')::uuid;
  v_k uuid := current_setting('prueba.c.k')::uuid;
  v_g uuid := current_setting('prueba.c.g')::uuid;
  v_t uuid := current_setting('prueba.c.t')::uuid;
  v_u_t uuid := current_setting('prueba.c.u_t')::uuid;
  v_u_a uuid := current_setting('prueba.c.u_a')::uuid;
  v_u_b uuid := current_setting('prueba.c.u_b')::uuid;
  v_u_k uuid := current_setting('prueba.c.u_k')::uuid;
  v_u_codigo uuid := current_setting('prueba.c.u_codigo')::uuid;
  v_cliente uuid := current_setting('prueba.c.cliente')::uuid;
  v_quien uuid := current_setting('prueba.c.oficina')::uuid;
  v_mtz uuid := (select id from public.areas where codigo = 'MTZ');
  v_sede uuid := (select id from public.sedes order by nombre limit 1);
begin
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
  values (v_cliente, 'RUC', '20990000508', 'QA COSTO CERRADO');

  -- La unidad de T es del taller (sin cliente); la del cliente con la misma
  -- placa tiene código: «poner cliente» pasa T a esa unidad.
  insert into public.unidades (id, cliente_id, placa, codigo_interno)
  values (v_u_a, v_cliente, 'QA5-080', null),
         (v_u_t, null, 'QA5-081', null),
         (v_u_b, v_cliente, 'QA5-082', null),
         (v_u_codigo, v_cliente, 'QA5-081', 'QA_508_CODIGO'),
         (v_u_k, v_cliente, 'QA5-084', 'QA_508_K');

  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, unidad_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro, fecha_entrega_comprometida, abierta_en_taller)
  values (v_a, '9521-2099', v_cliente, v_sede, v_u_a, 'FABRICACION', 'NORMAL', 'ORDEN QA CERRADA EN LA OT', 'TERMINADA', current_date, current_date, false),
         (v_t, '9525-2099', null, v_sede, v_u_t, 'REPARACION', 'NORMAL', 'ORDEN QA DEL TALLER SIN CLIENTE', 'TERMINADA', current_date, current_date, true),
         (v_b, '9522-2099', v_cliente, v_sede, v_u_b, 'FABRICACION', 'NORMAL', 'ORDEN QA SIN CIERRE', 'TERMINADA', current_date, current_date, false),
         (v_k, '9523-2099', v_cliente, v_sede, v_u_k, 'FABRICACION', 'NORMAL', 'ORDEN QA DEL CODIGO CERRADO', 'TERMINADA', current_date, current_date, false),
         (v_g, '9524-2099', v_cliente, v_sede, null, 'GARANTIA', 'NORMAL', 'ORDEN QA DE GARANTIA CERRADA', 'TERMINADA', current_date, current_date, false);

  insert into public.ot_gastos_areas (id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, estado, revisado_por, revisado_en)
  select g.id, g.o, v_mtz, 'SERVICIO', 'Servicio QA del cierre', current_date, 500, 'PEN',
         'ot/' || g.o || '/gastos/' || g.id || '.pdf', 'F-QA-508.pdf', 'APROBADO', v_quien, now()
    from (select gen_random_uuid() as id, o from unnest(array[v_a, v_b, v_t]) as o) g;

  -- Los dos códigos con el costo cerrado en Códigos internos, como lo deja
  -- `cerrar_costeo_codigo` (el código, normalizado).
  insert into public.codigo_interno_cierres (codigo, costo_pen, por_fuente, cerrado_por)
  values ('QA_508_K', 0, '{}'::jsonb, v_quien),
         ('OT 9524-2099', 0, '{}'::jsonb, v_quien);
end;
$armazon$;

set local session_replication_role = origin;

do $test$
declare
  v_a uuid := current_setting('prueba.c.a')::uuid;
  v_k uuid := current_setting('prueba.c.k')::uuid;
  v_u_a uuid := current_setting('prueba.c.u_a')::uuid;
  v_u_b uuid := current_setting('prueba.c.u_b')::uuid;
  v_u_k uuid := current_setting('prueba.c.u_k')::uuid;
  v_oficina uuid := current_setting('prueba.c.oficina')::uuid;
  v_diseno uuid := current_setting('prueba.c.diseno')::uuid;
  v_msj text;
  v_n integer;
  v_caso record;
  v_ot_version timestamptz;
  v_u_version timestamptz;
begin
  -- Administración cierra el costo de A en la OT, por la puerta de verdad.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  perform public.cerrar_costo_ot(v_a, 'Cierre QA en la OT');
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

  select o.actualizado_en, u.actualizado_en into v_ot_version, v_u_version
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_a;

  -- 1-6. Cada puerta que la cambiaría de lado la rechaza con su mensaje.
  for v_caso in
    select * from (values
      ('1', 'diseno', format('update public.unidades set codigo_interno = %L where id = %L', '  qa_508  nuevo ', v_u_a),
       'La OT 9521-2099 de esta unidad ya tiene el costo cerrado en la OT: la unidad no puede tomar el código QA_508 NUEVO.'),
      ('2', 'oficina', format('update public.ordenes_trabajo set tipo_trabajo = %L where id = %L', 'MANTENIMIENTO', v_a),
       'La OT 9521-2099 ya tiene el costo cerrado en la OT: no puede pasar a un tipo de trabajo ni a una unidad que se costean por código.'),
      ('3', 'oficina', format('select public.cerrar_costo_ot(%L, %L)', current_setting('prueba.c.t'), 'Cierre QA sin cliente'),
       'La OT 9525-2099 todavía no tiene cliente: ponle su cliente antes de cerrar el costo.'),
      ('4', 'oficina', format('select public.editar_ot_con_historial(%L, %L, %L::jsonb, %L)', v_a, v_ot_version,
         jsonb_build_object('descripcion', 'ORDEN QA CERRADA EN LA OT', 'prioridad', 'NORMAL',
           'fecha_entrega_comprometida', current_date::text, 'codigo_interno', 'QA_508_EDITAR',
           'marca', '', 'modelo', '', 'unidad_version', v_u_version)::text,
         'Le pongo su código'),
       'La OT 9521-2099 de esta unidad ya tiene el costo cerrado en la OT: la unidad no puede tomar el código QA_508_EDITAR.'),
      ('5', 'diseno', format('update public.unidades set codigo_interno = null where id = %L', v_u_k),
       'El costo del código QA_508_K ya está cerrado: la unidad no cambia de código mientras siga cerrado.'),
      ('6', 'oficina', format('update public.ordenes_trabajo set tipo_trabajo = %L where id = %L', 'FABRICACION', current_setting('prueba.c.g')),
       'El costo del código OT 9524-2099 ya está cerrado: la OT 9524-2099 no sale de él mientras siga cerrado.')
    ) as t(n, quien, sentencia, esperado)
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
      format('puerta %s: no cambia de lado el costo cerrado (dio: %s)', v_caso.n, coalesce(v_msj, 'entró')));
  end loop;

  select count(*) into v_n from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.id = v_a and o.tipo_trabajo::text = 'FABRICACION' and o.unidad_id = v_u_a and u.codigo_interno is null;
  perform test.afirmar(v_n = 1, 'la OT A sigue de fabricación, en su unidad y sin código');
  select count(*) into v_n from public.ot_cierres_costo where orden_id = current_setting('prueba.c.t')::uuid;
  perform test.afirmar(v_n = 0, format('la OT T, sin cliente, no quedó cerrada (hay %s)', v_n));

  -- Y la OT del código cerrado sigue sin cerrarse en la OT.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  v_msj := null;
  begin
    perform public.cerrar_costo_ot(v_k, 'Cierre QA que no debe entrar');
  exception when others then
    v_msj := sqlerrm;
  end;
  reset role;
  perform test.afirmar(v_msj = 'La OT 9523-2099 se costea por su código QA_508_K: su costo se cierra en Códigos internos, no en la OT.',
    format('la OT del código cerrado no se cierra en la OT (dio: %s)', coalesce(v_msj, 'la cerró')));

  -- 7. Diseño le pone PLANTA y cambia la placa de la unidad de A: no la cambian de lado.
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

  -- 8. Una unidad sin ningún cierre toma su código como siempre.
  set local role authenticated;
  update public.unidades set codigo_interno = 'QA_508_B' where id = v_u_b;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Diseño le pone código a la unidad de B, sin cierre (afectó %s)', v_n));

  -- 9. Administración sigue editando lo demás de la OT cerrada.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  update public.ordenes_trabajo set descripcion = 'ORDEN QA CERRADA EN LA OT, CORREGIDA' where id = v_a;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('Administración cambia la descripción de la OT A (afectó %s)', v_n));

  -- 10. Reabierto el código, su unidad vuelve a poder cambiarlo.
  update public.codigo_interno_cierres
     set reabierto_en = now(), reabierto_por = v_oficina, motivo_reapertura = 'Reapertura QA del check 508'
   where codigo = 'QA_508_K';
  perform test.como_usuario(v_diseno);
  set local role authenticated;
  update public.unidades set codigo_interno = 'QA_508_K2' where id = v_u_k;
  get diagnostics v_n = row_count;
  reset role;
  perform test.afirmar(v_n = 1, format('reabierto el código, Diseño se lo cambia a su unidad (afectó %s)', v_n));

  -- 11. T recibe su cliente y pasa a la unidad con código de ese cliente.
  perform test.como_usuario(v_oficina);
  set local role authenticated;
  perform public.poner_cliente_a_orden(current_setting('prueba.c.t')::uuid, current_setting('prueba.c.cliente')::uuid);
  reset role;
  select count(*) into v_n from public.ordenes_trabajo
   where id = current_setting('prueba.c.t')::uuid and cliente_id = current_setting('prueba.c.cliente')::uuid
     and unidad_id = current_setting('prueba.c.u_codigo')::uuid;
  perform test.afirmar(v_n = 1, 'Administración le pone cliente a T y pasa a la unidad con código de su cliente');
end;
$test$;

rollback;
