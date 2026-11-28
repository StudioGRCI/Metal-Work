\set ON_ERROR_STOP on
-- El costo de una OT que se costea por su código se cierra en el código
-- (migración 20261128150000).
--
-- Cuatro OT terminadas, cada una con un gasto aprobado de S/ 500, y Administración
-- (que cierra el costo de la OT) intenta cerrarlas con su rol real:
--   A, fabricación de una unidad con código interno      → la rechaza y dice el código
--   B, garantía sin unidad (se costea por «OT 9512-2099») → la rechaza
--   C, fabricación de una unidad sin código               → la cierra
--   D, fabricación de una unidad con código PLANTA        → la cierra
--   E, mantenimiento de una unidad con código interno     → la rechaza con el
--      código de su OT, no el de la unidad (el caso que distingue la regla)
--   F, fabricación de una unidad con el código en blanco  → la cierra
-- El código se escribe con espacios y en minúsculas, como puede venir de la
-- planilla: la base lo compara normalizado, como la aplicación.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA','Oficina','qa-507-oficina@demo.pe','ADMINISTRACION', :'sede_id') as oficina_id \gset

select set_config('prueba.c.oficina', :'oficina_id', true);
select set_config('prueba.c.a', gen_random_uuid()::text, true);
select set_config('prueba.c.b', gen_random_uuid()::text, true);
select set_config('prueba.c.c', gen_random_uuid()::text, true);
select set_config('prueba.c.d', gen_random_uuid()::text, true);
select set_config('prueba.c.e', gen_random_uuid()::text, true);
select set_config('prueba.c.f', gen_random_uuid()::text, true);

select test.como_usuario(:'oficina_id');
set local session_replication_role = replica;

do $armazon$
declare
  v_a uuid := current_setting('prueba.c.a')::uuid;
  v_b uuid := current_setting('prueba.c.b')::uuid;
  v_c uuid := current_setting('prueba.c.c')::uuid;
  v_d uuid := current_setting('prueba.c.d')::uuid;
  v_e uuid := current_setting('prueba.c.e')::uuid;
  v_f uuid := current_setting('prueba.c.f')::uuid;
  v_quien uuid := current_setting('prueba.c.oficina')::uuid;
  v_cliente uuid := gen_random_uuid();
  v_u_codigo uuid := gen_random_uuid();
  v_u_sin uuid := gen_random_uuid();
  v_u_planta uuid := gen_random_uuid();
  v_u_blanco uuid := gen_random_uuid();
  v_mtz uuid := (select id from public.areas where codigo = 'MTZ');
  v_sede uuid := (select id from public.sedes order by nombre limit 1);
begin
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
  values (v_cliente, 'RUC', '20990000507', 'QA CIERRE POR CODIGO');

  insert into public.unidades (id, cliente_id, placa, codigo_interno)
  values (v_u_codigo, v_cliente, 'QA5-071', '  qa_507   codigo '),
         (v_u_blanco, v_cliente, 'QA5-074', '   '),
         (v_u_sin, v_cliente, 'QA5-072', null),
         (v_u_planta, v_cliente, 'QA5-073', 'planta');

  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, unidad_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro)
  values (v_a, '9511-2099', v_cliente, v_sede, v_u_codigo, 'FABRICACION', 'NORMAL', 'ORDEN QA CON CODIGO', 'TERMINADA', current_date),
         (v_b, '9512-2099', v_cliente, v_sede, null, 'GARANTIA', 'NORMAL', 'ORDEN QA DE GARANTIA', 'ENTREGADA', current_date),
         (v_c, '9513-2099', v_cliente, v_sede, v_u_sin, 'FABRICACION', 'NORMAL', 'ORDEN QA SIN CODIGO', 'FACTURADA', current_date),
         (v_d, '9514-2099', v_cliente, v_sede, v_u_planta, 'FABRICACION', 'NORMAL', 'ORDEN QA DE PLANTA', 'TERMINADA', current_date),
         (v_e, '9515-2099', v_cliente, v_sede, v_u_codigo, 'MANTENIMIENTO', 'NORMAL', 'ORDEN QA DE MANTENIMIENTO', 'TERMINADA', current_date),
         (v_f, '9516-2099', v_cliente, v_sede, v_u_blanco, 'FABRICACION', 'NORMAL', 'ORDEN QA CODIGO EN BLANCO', 'TERMINADA', current_date);

  insert into public.ot_gastos_areas (id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, estado, revisado_por, revisado_en)
  select g.id, g.o, v_mtz, 'SERVICIO', 'Servicio QA del cierre', current_date, 500, 'PEN',
         'ot/' || g.o || '/gastos/' || g.id || '.pdf', 'F-QA-507.pdf', 'APROBADO', v_quien, now()
    from (select gen_random_uuid() as id, o from unnest(array[v_a, v_b, v_c, v_d, v_e, v_f]) as o) g;
end;
$armazon$;

set local session_replication_role = origin;

do $test$
declare
  v_msj text;
  v_n integer;
  v_caso record;
begin
  perform test.como_usuario(current_setting('prueba.c.oficina')::uuid);

  -- Administración puede cerrar el costo de la OT: si no, el rechazo de abajo no probaría nada.
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('costos.ver') and public.tiene_permiso('ordenes.editar'),
    'Administración tiene las llaves de cerrar_costo_ot');
  reset role;

  for v_caso in
    select * from (values
      ('a', 'La OT 9511-2099 se costea por su código QA_507 CODIGO: su costo se cierra en Códigos internos, no en la OT.'),
      ('b', 'La OT 9512-2099 se costea por su código OT 9512-2099: su costo se cierra en Códigos internos, no en la OT.'),
      ('e', 'La OT 9515-2099 se costea por su código OT 9515-2099: su costo se cierra en Códigos internos, no en la OT.')
    ) as t(clave, esperado)
  loop
    set local role authenticated;
    v_msj := null;
    begin
      perform public.cerrar_costo_ot(current_setting('prueba.c.' || v_caso.clave)::uuid, 'Cierre QA que no debe entrar');
    exception when others then
      v_msj := sqlerrm;
    end;
    reset role;
    perform test.afirmar(v_msj = v_caso.esperado,
      format('la OT %s no se cierra por la OT y dice dónde (dio: %s)', v_caso.clave, coalesce(v_msj, 'la cerró')));
  end loop;

  select count(*) into v_n from public.ot_cierres_costo
   where orden_id in (current_setting('prueba.c.a')::uuid, current_setting('prueba.c.b')::uuid, current_setting('prueba.c.e')::uuid);
  perform test.afirmar(v_n = 0, format('no quedó ningún cierre de las que se costean por código (hay %s)', v_n));

  -- Sin código, con PLANTA o con el código en blanco se cierran por la OT, como siempre.
  set local role authenticated;
  perform public.cerrar_costo_ot(current_setting('prueba.c.c')::uuid, 'Cierre QA sin código');
  perform public.cerrar_costo_ot(current_setting('prueba.c.d')::uuid, 'Cierre QA de PLANTA');
  perform public.cerrar_costo_ot(current_setting('prueba.c.f')::uuid, 'Cierre QA con el código en blanco');
  select count(*) into v_n from public.ot_cierres_costo
   where orden_id in (current_setting('prueba.c.c')::uuid, current_setting('prueba.c.d')::uuid, current_setting('prueba.c.f')::uuid) and costo_pen = 500;
  reset role;
  perform test.afirmar(v_n = 3, format('Administración cierra y relee las OT sin código, de PLANTA y en blanco en S/ 500 (vio %s)', v_n));
end;
$test$;

rollback;
