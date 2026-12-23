-- Con el costeo del código cerrado, el presupuesto de su OT no se cambia
-- (migración 20270121100000). La pantalla ya escondía el formulario; quien tenía
-- el expediente abierto desde antes del cierre lo guardaba igual.
--
--   1. Abierto el costeo, Administración fija el presupuesto de la fabricación.
--   2. Gerencia cierra el costeo del código: ni Administración ni Gerencia lo
--      cambian, ni lo devuelven al de la cotización, y lo guardado no se mueve.
--   3. Quien no fija presupuestos lee que no tiene permiso, no cómo va el costeo.
--   4. La garantía de la misma unidad va por el código de su OT: con la unidad
--      cerrada, el suyo se fija; cerrado el suyo, tampoco.
--   5. Reabierto por Gerencia, se vuelve a fijar y se devuelve a la cotización.
--   6. La OT sin código, cerrada por la OT, sigue como estaba: su cierre no se
--      reabre.
--
-- Cada paso con la cuenta del puesto —nunca ADMIN— y `set local role
-- authenticated`; el armazón (las OT y el kardex) se pone como dueño. Termina en
-- rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA623', 'Taller prueba 623') on conflict (codigo) do nothing;

do $$
declare v text; v_id uuid; v_m uuid; v_uni uuid; v_sin uuid; v_cli uuid;
        v_sede uuid := (select id from public.sedes where codigo = 'QA623');
begin
  foreach v in array array['ADMIN', 'GERENTE', 'ADMINISTRACION', 'COSTOS_MATERIALES'] loop
    v_id := test.crear_usuario(initcap(v), 'Check 623', lower(v) || '.623@prueba.local', v, v_sede);
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000623', 'QA CLIENTE 623 S.A.C.') returning id into v_cli;
  insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
  values (v_cli, 'QA623_A_27/01', 'QA1-623', 'CAMION') returning id into v_uni;
  insert into public.unidades (cliente_id, placa, tipo_vehiculo)
  values (v_cli, 'QB1-623', 'CAMION') returning id into v_sin;

  set local session_replication_role = replica;
  foreach v in array array['fab:62301-2027:FABRICACION:ENTREGADA', 'gar:62302-2027:GARANTIA:TERMINADA', 'sin:62303-2027:FABRICACION:TERMINADA'] loop
    insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
    values (split_part(v, ':', 2), v_cli, case when v like 'sin:%' then v_sin else v_uni end, v_sede,
            split_part(v, ':', 3)::public.tipo_trabajo_ot, 'NORMAL', 'Prueba 623', split_part(v, ':', 4)::public.estado_ot)
    returning id into v_id;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  -- S/ 1 000 a la unidad y S/ 200 a la garantía: con eso los dos códigos se pueden cerrar.
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK623-1', 'Plancha de prueba 623', (select id from public.categorias_material order by 1 limit 1),
          (select id from public.unidades_medida order by 1 limit 1)) returning id into v_m;
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, recibido_por_nombre,
                                             codigo_unidad, codigo_interno, cantidad_de_stock, precio_unitario, moneda)
  select gen_random_uuid(), 'SALIDA', v_m, x.cantidad, 'SALIDA_GENERAL', 'Para el taller', current_setting('prueba.administracion')::uuid,
         'Área de Maestranza', x.codigo, x.codigo, x.cantidad, 10, 'PEN'
    from (values ('QA623_A_27/01', 100), ('OT 62302-2027', 20)) x(codigo, cantidad);
  set local session_replication_role = origin;
end $$;

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Lo que la cuenta que está en la sesión manda desde la pantalla.
create or replace function pg_temp.fijar(p_ot text, p_monto text) returns text language sql as $$
  select format('select public.fijar_presupuesto_ot(%L, %s, %L)', pg_temp.id(p_ot), p_monto, 'Acordado en la reunión de obra');
$$;
-- «presupuesto · fijado · semáforo» del código, como lo lee Gerencia.
create or replace function pg_temp.de(p_codigo text) returns text language sql as $$
  select concat_ws(' · ', coalesce(k.presupuesto_pen::text, 'sin presupuesto'), k.presupuesto_fijado, k.semaforo)
    from public.codigos_internos_costo(p_codigo) k where k.codigo = p_codigo;
$$;
grant execute on all functions in schema pg_temp to authenticated;

do $$
declare v text; v_de_quien uuid;
begin
  -- 1. Con el costeo abierto, como siempre: S/ 1 000 de S/ 1 200 es el 83 %.
  perform test.como_usuario(pg_temp.id('administracion'));
  set local role authenticated;
  perform public.fijar_presupuesto_ot(pg_temp.id('fab'), 1200, 'Acordado en la reunión de obra');
  reset role;
  perform test.como_usuario(pg_temp.id('gerente'));
  set local role authenticated;
  v := pg_temp.de('QA623_A_27/01');
  perform test.afirmar(v = '1200.00 · t · EN_RANGO', 'abierto el costeo, el presupuesto se fija: ' || coalesce(v, 'nada'));

  -- 2. Cerrado, no.
  perform public.cerrar_costeo_codigo('QA623_A_27/01', 'Unidad entregada al cliente con su acta');
  perform test.debe_fallar(pg_temp.fijar('fab', '900'), 'Gerencia tampoco lo cambia con el costeo cerrado', 'El costeo del código QA623_A_27/01 ya está cerrado');
  reset role;
  perform test.como_usuario(pg_temp.id('administracion'));
  set local role authenticated;
  perform test.debe_fallar(pg_temp.fijar('fab', '900'), 'Administración no lo cambia con el costeo cerrado', 'el presupuesto de la OT 62301-2027 no se cambia');
  perform test.debe_fallar(pg_temp.fijar('fab', 'null'), 'ni lo devuelve al de la cotización', 'ya está cerrado');
  reset role;
  perform test.como_usuario(pg_temp.id('gerente'));
  set local role authenticated;
  v := pg_temp.de('QA623_A_27/01');
  perform test.afirmar(v = '1200.00 · t · EN_RANGO', 'y el código cerrado sigue con el que tenía: ' || coalesce(v, 'nada'));
  reset role;
  select p.fijado_por into v_de_quien from public.ot_presupuestos p where p.orden_id = pg_temp.id('fab') and p.monto_pen = 1200;
  perform test.afirmar(v_de_quien = pg_temp.id('administracion'), 'a nombre de quien lo fijó');

  -- 3. Sin el permiso, el aviso es el del permiso.
  perform test.como_usuario(pg_temp.id('costos_materiales'));
  set local role authenticated;
  perform test.debe_fallar(pg_temp.fijar('fab', '900'), 'Costos y Materiales no fija el presupuesto', 'No tienes permiso para fijar el presupuesto');
  reset role;

  -- 4. La garantía va por el código de su OT.
  perform test.como_usuario(pg_temp.id('administracion'));
  set local role authenticated;
  perform public.fijar_presupuesto_ot(pg_temp.id('gar'), 300, 'Acordado en la reunión de obra');
  reset role;
  perform test.como_usuario(pg_temp.id('gerente'));
  set local role authenticated;
  v := pg_temp.de('OT 62302-2027');
  perform test.afirmar(v = '300.00 · t · EN_RANGO', 'el cierre de la unidad no traba el presupuesto de su garantía: ' || coalesce(v, 'nada'));
  perform public.cerrar_costeo_codigo('OT 62302-2027', 'Garantía atendida y entregada al cliente');
  perform test.debe_fallar(pg_temp.fijar('gar', '500'), 'cerrado el de la garantía, tampoco se cambia', 'El costeo del código OT 62302-2027 ya está cerrado');

  -- 5. Reabierto, sí.
  perform public.reabrir_costeo_codigo('QA623_A_27/01', 'El presupuesto acordado era otro');
  reset role;
  perform test.como_usuario(pg_temp.id('administracion'));
  set local role authenticated;
  perform public.fijar_presupuesto_ot(pg_temp.id('fab'), 900, 'Acordado en la reunión de obra');
  reset role;
  perform test.como_usuario(pg_temp.id('gerente'));
  set local role authenticated;
  v := pg_temp.de('QA623_A_27/01');
  perform test.afirmar(v = '900.00 · t · EXCEDIDO', 'reabierto el costeo, el presupuesto se corrige: ' || coalesce(v, 'nada'));
  perform public.fijar_presupuesto_ot(pg_temp.id('fab'), null, null);
  v := pg_temp.de('QA623_A_27/01');
  perform test.afirmar(v = 'sin presupuesto · f', 'y se devuelve al de la cotización, que aquí no hay: ' || coalesce(v, 'nada'));
  perform test.debe_fallar(pg_temp.fijar('gar', '500'), 'reabrir la unidad no reabre su garantía', 'ya está cerrado');
  reset role;

  -- 6. La OT sin código se cierra por la OT, y eso no se reabre: su presupuesto sigue como estaba.
  perform test.como_usuario(pg_temp.id('administracion'));
  set local role authenticated;
  perform public.cerrar_costo_ot(pg_temp.id('sin'), 'Cierre de la prueba 623');
  perform public.fijar_presupuesto_ot(pg_temp.id('sin'), 700, 'Acordado en la reunión de obra');
  reset role;
  perform test.afirmar((select p.monto_pen from public.ot_presupuestos p where p.orden_id = pg_temp.id('sin')) = 700,
    'la OT que se costea por la OT no se traba');
end $$;

rollback;
