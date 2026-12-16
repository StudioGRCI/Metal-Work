-- Al personal que cobra en efectivo (migración 20261217200000). Con el rol real de
-- RR. HH. y `set local role authenticated`: la ficha se guarda con «Efectivo» sin
-- banco ni cuenta, pasar de cuenta a efectivo borra los datos del banco, volver a
-- cuenta los pide otra vez, y la tabla no acepta una fila a medias. Tesorería la
-- lee en `planilla_diaria_cuentas` como `EFECTIVO`, y quien cobra en efectivo no
-- sale «sin cuenta». Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000575', 'PRUEBAS EFECTIVO S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('T575', 'Taller de pruebas efectivo') on conflict (codigo) do nothing;

select test.crear_usuario('Rita', 'Humanos', 'rrhh575@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes limit 1)) as rrhh_id \gset
select test.crear_usuario('Tito', 'Caja', 'tesoreria575@demo.pe', 'TESORERIA', (select id from public.sedes limit 1)) as teso_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.teso', :'teso_id', true);
select set_config('prueba.t1', gen_random_uuid()::text, true);

do $$
declare v_id uuid; c public.trabajador_cuentas%rowtype;
begin
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;

  -- Primero con cuenta, como estaba.
  v_id := public.rrhh_guardar_trabajador(current_setting('prueba.t1')::uuid, 'Elsa', 'Efectivo', '70000575', 'Ayudante',
            null, '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-75', '00200000000000000575');
  perform test.afirmar(v_id = current_setting('prueba.t1')::uuid, 'la ficha con cuenta se guarda');

  -- Pasa a efectivo: lo que se escriba del banco no se guarda, y lo de antes se va.
  v_id := public.rrhh_guardar_trabajador(current_setting('prueba.t1')::uuid, 'Elsa', 'Efectivo', '70000575', 'Ayudante',
            null, '08:00', '18:00', 'Banco de Pruebas', 'EFECTIVO', '191-0000000-0-75', '00200000000000000575');
  select * into c from public.trabajador_cuentas where trabajador_id = current_setting('prueba.t1')::uuid;
  perform test.afirmar(c.tipo_cuenta = 'EFECTIVO', 'RR. HH. la pasa a efectivo');
  perform test.afirmar(c.banco is null and c.numero_cuenta is null and c.cci is null,
    'en efectivo no queda banco, número ni CCI');

  -- En efectivo, sin banco ni cuenta escritos.
  v_id := public.rrhh_guardar_trabajador(current_setting('prueba.t1')::uuid, 'Elsa', 'Efectivo', '70000575', 'Ayudante',
            null, '08:00', '18:00', null, 'EFECTIVO', null, null);
  perform test.afirmar((select count(*) from public.trabajador_cuentas where trabajador_id = current_setting('prueba.t1')::uuid) = 1,
    'en efectivo sigue siendo una sola fila');

  -- Vuelve a cuenta: los pide otra vez.
  perform test.debe_fallar(
    format('select public.rrhh_guardar_trabajador(%L, ''Elsa'', ''Efectivo'', ''70000575'', null, null, ''08:00'', ''18:00'', null, ''AHORROS'', null, null)',
           current_setting('prueba.t1')),
    'con cuenta, el banco y el número son obligatorios');
  perform test.debe_fallar(
    format('select public.rrhh_guardar_trabajador(%L, ''Elsa'', ''Efectivo'', ''70000575'', null, null, ''08:00'', ''18:00'', ''Banco'', ''CHEQUE'', ''123456'', null)',
           current_setting('prueba.t1')),
    'una forma de pago que no existe no entra');

  -- La tabla tampoco acepta filas a medias (por si alguien escribe sin la función).
  reset role;
  perform test.debe_fallar(
    format('update public.trabajador_cuentas set banco = ''BCP'' where trabajador_id = %L', current_setting('prueba.t1')),
    'en efectivo no se guarda banco');
  perform test.debe_fallar(
    format('update public.trabajador_cuentas set tipo_cuenta = ''AHORROS'' where trabajador_id = %L', current_setting('prueba.t1')),
    'una cuenta sin banco ni número no entra');
end $$;

-- Tesorería lo ve en la planilla diaria como EFECTIVO, no como «sin cuenta».
select set_config('prueba.pd', gen_random_uuid()::text, true);
set local session_replication_role = replica;
insert into public.planillas_diarias (id, numero, fecha, personas, total, enviada_por)
values (current_setting('prueba.pd')::uuid, 'PD-9575-2031', date '2031-05-15', 1, 100, current_setting('prueba.rrhh')::uuid);
insert into public.planilla_diaria_personas (planilla_id, trabajador_id, nombre, horas_ordinarias, horas_extras, monto_ordinarias, monto_extras, total)
values (current_setting('prueba.pd')::uuid, current_setting('prueba.t1')::uuid, 'Elsa Efectivo', 8, 0, 100, 0, 100);
set local session_replication_role = origin;

do $$
declare v_tipo text; v_banco text;
begin
  perform test.como_usuario(current_setting('prueba.teso')::uuid);
  set local role authenticated;
  select tipo_cuenta, banco into v_tipo, v_banco from public.planilla_diaria_cuentas(current_setting('prueba.pd')::uuid);
  perform test.afirmar(v_tipo = 'EFECTIVO' and v_banco is null, 'Tesorería lee que se le paga en efectivo');
  -- Y no puede cambiarle la forma de pago: la ficha es de RR. HH.
  perform test.debe_fallar(
    format('select public.rrhh_guardar_trabajador(%L, ''Elsa'', ''Efectivo'', ''70000575'', null, null, ''08:00'', ''18:00'', ''BCP'', ''AHORROS'', ''123456'', null)',
           current_setting('prueba.t1')),
    'Tesorería no cambia la forma de pago de nadie');
  perform test.afirmar((select count(*) from public.trabajador_cuentas) = 0, 'Tesorería no lee la tabla de cuentas');
  reset role;
end $$;

do $$ begin raise notice '  ok · el personal que cobra en efectivo'; end $$;
rollback;
