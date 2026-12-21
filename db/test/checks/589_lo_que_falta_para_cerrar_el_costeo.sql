-- Lo que falta para cerrar el costeo, a la vista antes (migración 20261230100000,
-- entrega 6C del plan «áreas conectadas pero independientes»). La regla 38 de
-- «Entre áreas» sigue en «Frena»: el cierre se niega igual y con el mismo
-- mensaje, pero lo que falta sale de una sola función, y «Entre áreas» lo
-- muestra antes, a nombre del área que lo debe, en las unidades con su OT
-- terminada y nada más en el taller. Lo lee quien cierra el costeo (codigos_internos.cerrar, Gerencia); los
-- demás puestos, no; tampoco quien tuviera solo entre_areas.ver. El armazón (OT terminadas, salidas sin precio, un cierre) se
-- siembra con `session_replication_role = replica`: lo que se prueba aquí no
-- es el circuito del taller, que tiene sus checks, sino qué se ve y quién lo
-- ve. Cada lectura con su cuenta y `set local role authenticated`. Termina en
-- rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA589', 'Taller prueba 589') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA589' \gset
select test.crear_usuario('Ada', 'Admin', 'admin589@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerencia', 'ger589@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('Alma', 'Almacén', 'alm589@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select test.crear_usuario('Conta', 'Contabilidad', 'con589@demo.pe', 'CONTABILIDAD', :'sede_id') as con_id \gset
select test.crear_usuario('Lola', 'Logística', 'log589@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select set_config('prueba.ger', :'ger_id', true) \gset
select set_config('prueba.alm', :'alm_id', true) \gset
select set_config('prueba.con', :'con_id', true) \gset
select set_config('prueba.log', :'log_id', true) \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990000589', 'QA CLIENTE 589') returning id as cliente_id \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK589_A_26/01', 'QA1-589', 'CAMION') returning id as unidad_a \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK589_G_26/02', 'QG2-589', 'CAMION') returning id as unidad_g \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK589_C_26/03', 'QC3-589', 'CAMION') returning id as unidad_c \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK589_P_26/04', 'QP4-589', 'CAMION') returning id as unidad_p \gset
-- N, escrita como la escribiría alguien a mano (minúsculas y espacios): el
-- tablero la busca por su código normalizado. R, entregada, pero con una
-- reparación de la misma unidad que sigue en el taller.
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', '  chk589_n_26/05 ', 'QN5-589', 'CAMION') returning id as unidad_n \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK589_R_26/06', 'QR6-589', 'CAMION') returning id as unidad_r \gset
select id as material_id from public.materiales where activo order by codigo limit 1 \gset
select set_config('prueba.material', :'material_id', true) \gset

-- El armazón, sin disparadores: A fabricada y terminada, G una garantía
-- terminada (se costea por su OT), C terminada con su costeo ya cerrado, P
-- todavía en proceso. Las cuatro con una salida del almacén sin precio.
set local session_replication_role = replica;
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_fin_real)
values ('5891-2099', :'cliente_id', :'unidad_a', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 589 A', 'TERMINADA', current_date - 3),
       ('5892-2099', :'cliente_id', :'unidad_g', :'sede_id', 'GARANTIA', 'NORMAL', 'QA 589 G', 'TERMINADA', current_date - 2),
       ('5893-2099', :'cliente_id', :'unidad_c', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 589 C', 'ENTREGADA', current_date - 5),
       ('5894-2099', :'cliente_id', :'unidad_p', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 589 P', 'EN_PROCESO', null),
       ('5895-2099', :'cliente_id', :'unidad_n', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 589 N', 'TERMINADA', current_date - 4),
       ('5896-2099', :'cliente_id', :'unidad_r', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 589 R', 'ENTREGADA', current_date - 6),
       ('5897-2099', :'cliente_id', :'unidad_r', :'sede_id', 'REPARACION', 'NORMAL', 'QA 589 R reparación', 'EN_PROCESO', null);
insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, codigo_interno, codigo_unidad,
                                           documento_referencia, recibido_por_nombre, registrado_por, registrado_en)
select gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', 2, :'material_id', c, c, 'VALE QA 589', 'QA RECIBE', :'admin_id',
       now() - interval '40 days'
  from unnest(array['CHK589_A_26/01', 'CHK589_G_26/02', 'CHK589_C_26/03', 'CHK589_P_26/04', 'CHK589_N_26/05', 'CHK589_R_26/06']) c;
insert into public.codigo_interno_cierres (codigo, costo_pen, por_fuente, observacion, cerrado_por)
values ('CHK589_C_26/03', 100, '{}'::jsonb, 'Cerrado en la prueba 589', :'ger_id');
set local session_replication_role = origin;

do $$
declare
  n integer;
  v_lista text;
  v_msj text;
begin
  perform test.afirmar((select count(*) from public.usuarios where id in (current_setting('prueba.ger')::uuid, current_setting('prueba.alm')::uuid,
                                                                          current_setting('prueba.con')::uuid, current_setting('prueba.log')::uuid)) = 4,
    'las cuatro cuentas del check existen: un «no lee» sin cuenta no probaría el permiso');
  -- ============================================ 1. La regla sigue frenando
  perform test.afirmar((select modo from public.reglas_entre_areas where codigo = 'COSTEO_COMPLETO_PARA_CERRAR') = 'FRENA',
    'la regla 38 sigue en «Frena»: cerrar el costeo es plata');
  perform test.afirmar((select que_pasara from public.reglas_entre_areas where codigo = 'COSTEO_COMPLETO_PARA_CERRAR') like '%se ve antes en «Entre áreas»%',
    'y dice dónde se ve antes lo que falta');

  -- ============================================ 2. Una sola lista, la del cierre
  select string_agg(f.que, '; ' order by f.orden) into v_lista
    from public.costeo_lo_que_falta_calculado('CHK589_A_26/01') f;
  perform test.afirmar(v_lista like '%1 salida del almacén sin precio (la valoriza Logística)%',
    'a A le falta valorizar su salida sin precio, salió «' || coalesce(v_lista, '(nada)') || '»');
  perform test.afirmar(not exists (select 1 from public.costeo_lo_que_falta_calculado('CHK589_A_26/01') f
                                    where f.orden = 1 and f.area is distinct from 'Logística'),
    'la salida sin precio la debe Logística');

  perform test.como_usuario(current_setting('prueba.ger')::uuid);
  set local role authenticated;
  begin
    perform public.cerrar_costeo_codigo('CHK589_A_26/01', 'Unidad entregada al cliente');
    v_msj := null;
  exception when check_violation then
    v_msj := sqlerrm;
  end;
  reset role;
  perform test.afirmar(v_msj = 'El costeo de CHK589_A_26/01 todavía no está completo: falta ' || v_lista || '.',
    'el cierre se niega con la misma lista, en el mismo orden, salió «' || coalesce(v_msj, '(cerró)') || '»');
  perform test.afirmar(not exists (select 1 from public.codigo_interno_cierres where codigo = 'CHK589_A_26/01'),
    'y no cerró nada');

  -- ============================================ 3. Lo que ve Gerencia
  select string_agg(f.que, '; ' order by f.orden) into v_lista
    from public.costeo_lo_que_falta_calculado('CHK589_A_26/01') f;
  perform test.como_usuario(current_setting('prueba.ger')::uuid);
  set local role authenticated;
  perform test.afirmar(exists (select 1 from public.costeos_por_cerrar() c
                                where c.codigo = 'CHK589_A_26/01' and c.area = 'Logística' and c.ot_numero = '5891-2099'
                                  and c.ot_estado = 'TERMINADA' and c.que like '1 salida del almacén sin precio%'),
    'Gerencia ve en «Entre áreas» que A espera a Logística, con su OT terminada');
  perform test.afirmar((select string_agg(c.que, '; ' order by c.orden) from public.costeos_por_cerrar() c where c.codigo = 'CHK589_A_26/01')
                       = v_lista,
    'lo que lee es lo que el cierre diría, paso por paso');
  perform test.afirmar(exists (select 1 from public.costeos_por_cerrar() c
                                where c.codigo = 'CHK589_A_26/01' and c.area = 'Logística'
                                  and c.paso = 'Valoriza 1 salida del almacén sin precio.'),
    'y cada paso dicho como lo que hace el área');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where (c.area is null) <> (c.paso is null)),
    'lo que no es de ningún área no lleva paso: no se pone a nombre de nadie');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.desde < now() - interval '1 year' or c.desde > now()),
    'y cada paso espera desde una fecha que ya pasó');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_G_26/02'),
    'la garantía se costea por su OT, no por el código de la unidad: no sale');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_C_26/03'),
    'el código con el costeo ya cerrado no sale');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_P_26/04'),
    'la unidad que sigue en el taller todavía no sale');
  perform test.afirmar(exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_N_26/05' and c.ot_numero = '5895-2099'),
    'el código escrito con minúsculas y espacios sale con su código normalizado');
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_R_26/06'),
    'la unidad entregada con una reparación que sigue en el taller no sale: su costeo todavía crece');
  reset role;

  -- Reabierto por Gerencia, vuelve a salir.
  perform test.como_usuario(current_setting('prueba.ger')::uuid);
  set local role authenticated;
  perform public.reabrir_costeo_codigo('CHK589_C_26/03', 'Llegó una salida del almacén sin precio');
  perform test.afirmar(exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_C_26/03' and c.ot_estado = 'ENTREGADA'),
    'reabierto, el código entregado vuelve a salir con lo que le falta');
  reset role;

  -- Logística valoriza el material, como en Compras › Valorización: a A ya no le falta Logística.
  perform test.como_usuario(current_setting('prueba.log')::uuid);
  set local role authenticated;
  perform public.valorizar_material(gen_random_uuid(), current_setting('prueba.material')::uuid, 10, 'PEN', 'Prueba 589', false);
  reset role;
  perform test.como_usuario(current_setting('prueba.ger')::uuid);
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from public.costeos_por_cerrar() c where c.codigo = 'CHK589_A_26/01' and c.area = 'Logística'),
    'valorizado el material, Logística ya no debe nada en A: se va solo');
  reset role;

  -- ============================================ 3b. Los meses: el en curso no es de nadie
  -- Sin sembrar meses de horas y pagos, los meses que esperan se ponen a mano:
  -- las dos funciones que los dan se reemplazan dentro de esta transacción.
  create or replace function public.meses_sin_pagos_oficina(p_codigo text)
  returns table (periodo date) language sql stable set search_path to 'public' as $f$
    select m::date from unnest(string_to_array(nullif(current_setting('prueba.ofi', true), ''), ',')) m
     where public.normalizar_codigo_interno(p_codigo) = 'CHK589_N_26/05'
  $f$;
  create or replace function public.meses_sin_planilla_taller(p_codigo text)
  returns table (periodo date) language sql stable set search_path to 'public' as $f$
    select m::date from unnest(string_to_array(nullif(current_setting('prueba.pla', true), ''), ',')) m
     where public.normalizar_codigo_interno(p_codigo) = 'CHK589_N_26/05'
  $f$;
  perform set_config('prueba.curso', date_trunc('month', now() at time zone 'America/Lima')::date::text, true);
  perform set_config('prueba.vencido', (current_setting('prueba.curso')::date - interval '2 months')::date::text, true);

  -- Solo el mes en curso sin pagos de la oficina: el cierre lo espera, sin culpar a nadie.
  perform set_config('prueba.ofi', current_setting('prueba.curso'), true);
  perform set_config('prueba.pla', '', true);
  perform test.afirmar(exists (select 1 from public.costeo_lo_que_falta_calculado('CHK589_N_26/05') f
                                where f.orden = 7 and f.area is null and f.paso is null
                                  and f.que = 'registrar los pagos de la oficina de ' || to_char(current_setting('prueba.curso')::date, 'MM/YYYY')
                                              || ' cuando termine el mes'),
    'el pago de la oficina del mes en curso no va a nombre de RR. HH., y el cierre lo sigue esperando');

  -- Un mes ya terminado y el en curso: el terminado es de RR. HH., desde el 1 del mes siguiente.
  perform set_config('prueba.ofi', current_setting('prueba.vencido') || ',' || current_setting('prueba.curso'), true);
  perform test.afirmar(exists (select 1 from public.costeo_lo_que_falta_calculado('CHK589_N_26/05') f
                                where f.orden = 7 and f.area = 'Recursos Humanos'
                                  and f.paso = 'Registra los pagos de la oficina de ' || to_char(current_setting('prueba.vencido')::date, 'MM/YYYY')
                                               || ', o la fecha de ingreso de quien entró después.'
                                  and f.que like 'registrar los pagos de la oficina de ' || to_char(current_setting('prueba.vencido')::date, 'MM/YYYY')
                                                 || ' (RR. HH.:%), y los de ' || to_char(current_setting('prueba.curso')::date, 'MM/YYYY') || ' cuando termine el mes'
                                  and f.desde = ((current_setting('prueba.vencido')::date + interval '1 month')::timestamp at time zone 'America/Lima')),
    'el mes ya terminado va a RR. HH., con su paso y desde que terminó; el en curso, sin nombre');

  -- La planilla de taller de un mes terminado: RR. HH., desde el 1 del mes siguiente.
  perform set_config('prueba.pla', current_setting('prueba.vencido'), true);
  perform test.afirmar(exists (select 1 from public.costeo_lo_que_falta_calculado('CHK589_N_26/05') f
                                where f.orden = 8 and f.area = 'Recursos Humanos'
                                  and f.paso = 'Cierra la planilla de taller de ' || to_char(current_setting('prueba.vencido')::date, 'MM/YYYY') || ', en Planillas.'
                                  and f.desde = ((current_setting('prueba.vencido')::date + interval '1 month')::timestamp at time zone 'America/Lima')),
    'la planilla de un mes terminado va a RR. HH. desde que terminó el mes');

  -- Y Gerencia lo ve así en el tablero, con el «desde» del mes y no el de la OT.
  perform test.como_usuario(current_setting('prueba.ger')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.costeos_por_cerrar() c
                         where c.codigo = 'CHK589_N_26/05' and c.area = 'Recursos Humanos' and c.orden in (7, 8)
                           and c.desde = greatest((current_date - 4)::timestamptz,
                                                  (current_setting('prueba.vencido')::date + interval '1 month')::timestamp at time zone 'America/Lima')) = 2,
    'Gerencia ve los dos pasos de RR. HH. en N, cada uno desde su fecha');
  reset role;
  perform set_config('prueba.ofi', '', true);
  perform set_config('prueba.pla', '', true);

  -- Las horas sin costo se dicen con sus decimales, como en el detalle del código.
  perform test.afirmar(rtrim(to_char(12.5::numeric, 'FM999990.99'), '.') = '12.5'
                       and rtrim(to_char(0.4::numeric, 'FM999990.99'), '.') = '0.4'
                       and rtrim(to_char(7::numeric, 'FM999990.99'), '.') = '7'
                       and position('FM999990.99' in (select prosrc from pg_proc where oid = 'public.costeo_lo_que_falta_calculado(text)'::regprocedure)) > 0
                       and position('FM999990.##' in (select prosrc from pg_proc where oid = 'public.costeo_lo_que_falta_calculado(text)'::regprocedure)) = 0,
    'las horas no se redondean al entero («0.4 h», no «0 h»)');

  -- ============================================ 4. Quién no lo ve
  perform test.como_usuario(current_setting('prueba.alm')::uuid);
  set local role authenticated;
  perform test.debe_fallar('select count(*) from public.costeos_por_cerrar()',
    'Almacén no lee lo que falta para cerrar un costeo', 'quien cierra el costeo');
  reset role;
  perform test.como_usuario(current_setting('prueba.con')::uuid);
  set local role authenticated;
  perform test.debe_fallar('select count(*) from public.costeos_por_cerrar()',
    'Contabilidad tampoco', 'quien cierra el costeo');
  reset role;
  perform test.como_usuario(current_setting('prueba.log')::uuid);
  set local role authenticated;
  perform test.debe_fallar('select count(*) from public.costeos_por_cerrar()',
    'ni Logística, aunque le toque valorizar: lo suyo lo tiene en Compras › Valorización', 'quien cierra el costeo');
  perform test.debe_fallar(format('select public.cerrar_costeo_codigo(%L, %L)', 'CHK589_A_26/01', 'Unidad entregada al cliente'),
    'ni cierra el costeo', 'permiso');
  reset role;

  -- Con entre_areas.ver solo no basta: lo de adentro pide ver los costos.
  insert into public.roles_permisos (rol_id, permiso_codigo)
  select id, 'entre_areas.ver' from public.roles where codigo = 'CONTABILIDAD' on conflict do nothing;
  perform test.como_usuario(current_setting('prueba.con')::uuid);
  set local role authenticated;
  perform test.debe_fallar('select count(*) from public.costeos_por_cerrar()',
    'quien tuviera solo entre_areas.ver no lo lee: se le dice claro, en vez de caer adentro', 'quien cierra el costeo');
  reset role;

  -- ============================================ 5. Puertas
  perform test.afirmar(not has_function_privilege('authenticated', 'public.costeo_lo_que_falta_calculado(text)', 'execute')
                       and not has_function_privilege('anon', 'public.costeo_lo_que_falta_calculado(text)', 'execute'),
    'la lista interna no la llama nadie desde fuera');
  perform test.afirmar(has_function_privilege('authenticated', 'public.costeos_por_cerrar()', 'execute')
                       and not has_function_privilege('anon', 'public.costeos_por_cerrar()', 'execute'),
    'lo del tablero, solo con sesión');
  perform test.afirmar((select prosecdef and 'search_path=public' = any(proconfig) from pg_proc
                         where oid = 'public.costeos_por_cerrar()'::regprocedure),
    'y con su search_path fijo');
  perform test.afirmar((select not prosecdef and 'search_path=public' = any(proconfig) from pg_proc
                         where oid = 'public.costeo_lo_que_falta_calculado(text)'::regprocedure),
    'la lista interna no escribe nada: sin security definer, con su search_path fijo');
  perform test.afirmar(position('costeo_lo_que_falta_calculado' in
                         (select prosrc from pg_proc where oid = 'public.cerrar_costeo_codigo(text,text)'::regprocedure)) > 0,
    'el cierre lee lo que falta de la misma función que el tablero');
end $$;

rollback;
