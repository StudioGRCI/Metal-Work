-- Tesorería paga los sueldos de la oficina, y salen solos de la caja
-- (migración 20270124100000; decisión 7 del informe de la supervisión del
-- 2026-12-23, «Ok, toma todas»).
--
-- RR. HH. registra el sueldo; Tesorería pone la cuenta, el día y cuánto se
-- depositó. Con la cuenta de cada puesto y `set local role authenticated`:
--   1. Lo que RR. HH. registra le llega a Tesorería: su aviso, su cuenta y su
--      número. El de antes de esta migración, el que quedó en cero y el que se
--      registra «ya depositado», no. El mismo envío no entra dos veces.
--   2. Las reglas del pago: cuenta, día, importe, día cerrado, el mismo envío.
--   3. Pagado, sale de la caja sin decir de quién es; el aviso de Tesorería se
--      cierra y a RR. HH. le llega el suyo. No se paga dos veces ni se anula por
--      debajo.
--   4. «Es este que ya anoté» vale también aquí.
--   5. Anularlo saca su egreso y vuelve a quedar por pagar; ahí RR. HH. sí puede
--      anular el sueldo, deja de estar por pagar y a Tesorería le llega. El motivo
--      no pasa a la caja, y el aviso de antes deja de decir lo que ya no es.
--   6. El costeo no cambia por pagarlo.
--   7. A quien cobra con recibo por honorarios le paga su recibo (20270107100000):
--      su pago de la oficina es solo para el costeo y no le llega a Tesorería. Ni el
--      recibo paga los días de un sueldo que deposita Tesorería o que ya se depositó, ni
--      al revés.
--   8. Quién paga, quién mira y quién no. Un aviso que falla no tumba el registro, ni el
--      pago ni su anulación.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select set_config('prueba.teso', test.crear_usuario('QA645', 'Caja', 'qa-645-teso@demo.pe', 'TESORERIA', :'sede_id')::text, true);
select set_config('prueba.rrhh', test.crear_usuario('QA645', 'Humanos', 'qa-645-rrhh@demo.pe', 'RECURSOS_HUMANOS', :'sede_id')::text, true);
select set_config('prueba.gere', test.crear_usuario('QA645', 'Gerencia', 'qa-645-gere@demo.pe', 'GERENTE', :'sede_id')::text, true);
select set_config('prueba.cont', test.crear_usuario('QA645', 'Contable', 'qa-645-cont@demo.pe', 'CONTABILIDAD', :'sede_id')::text, true);
select set_config('prueba.adm', test.crear_usuario('QA645', 'Admin', 'qa-645-adm@demo.pe', 'ADMIN', :'sede_id')::text, true);
select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.otra', test.crear_caja('PEN')::text, true);
select set_config('prueba.usd', test.crear_caja('USD')::text, true);

create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date; $$;
create function pg_temp.dia(p date) returns text language sql as $$ select to_char(p, 'DD/MM/YYYY'); $$;
do $$
declare v text;
begin
  foreach v in array array['ana', 'beto', 'carla', 'dora', 'elsa', 'scarla', 'sdora', 'pdora', 'selsa', 'rdora', 'relsa', 'fani', 'sfani', 'sfani2', 'sfani3', 'sfani4', 'rfani', 'mfani', 'gael', 'mgael', 'sgael', 'sgael2', 'psinaviso', 'sueldo', 'viejo', 'cero', 'hecho', 'sbeto', 'p1', 'p2', 'p3', 'p4', 'x', 'mano', 'k1', 'k2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
create function pg_temp.pagar(p_id text, p_sueldo text, p_monto numeric, p_cuenta text, p_dia integer default 0,
                              p_operacion text default 'OP-645', p_en_la_cuenta numeric default null) returns uuid language sql as $$
  select public.tesoreria_pagar_sueldo_oficina(pg_temp.id(p_id), pg_temp.id(p_sueldo), pg_temp.hoy() - p_dia, p_monto, p_operacion,
    case when p_cuenta = '' then null else pg_temp.id(p_cuenta) end, p_en_la_cuenta);
$$;
create function pg_temp.mov(p_id text) returns public.movimientos_caja language sql as $$
  select * from public.movimientos_caja where origen = 'PAGO_OFICINA' and origen_id = pg_temp.id(p_id) and tipo = 'EGRESO' order by creado_en desc limit 1;
$$;
create function pg_temp.saldo(p_caja text) returns numeric language sql as $$
  select coalesce(sum(case when tipo = 'INGRESO' then monto else -monto end), 0) from public.movimientos_caja
   where caja_id = pg_temp.id(p_caja) and anulado_en is null;
$$;
create function pg_temp.cerrar(p_id text, p_caja text, p_dia integer, p_saldo numeric) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_caja) || '/' || pg_temp.id(p_id) || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('cierre-caja', v_ruta, auth.uid()::text, '{"mimetype": "image/jpeg", "size": 2048}');
  return public.cerrar_dia_caja(pg_temp.id(p_id), pg_temp.id(p_caja), pg_temp.hoy() - p_dia, p_saldo, null, v_ruta);
end $$;
-- Los avisos los lee cada uno; aquí se miran sin sesión, para contar los de cada puesto.
create function pg_temp.avisos(p_quien text, p_titulo text, p_sin_leer boolean) returns integer language sql security definer as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = pg_temp.id(p_quien) and titulo like p_titulo and (leida_en is null) = p_sin_leer;
$$;

-- El armazón: dos personas de la oficina con su cuenta, un sueldo de antes de esta
-- migración y uno que los descuentos dejaron en cero.
insert into public.trabajadores (id, nombres, apellidos, dni, area_id, planilla, cargo, creado_por)
select pg_temp.id(x.clave), x.nombre, 'Check 645', x.dni, a.id, 'ADMINISTRATIVA', 'Asistente 645', pg_temp.id('rrhh')
  from (values ('ana', 'Ana', '64500001'), ('beto', 'Beto', '64500002')) x(clave, nombre, dni), public.areas a where a.codigo = 'ADM';
insert into public.trabajador_cuentas (trabajador_id, banco, tipo_cuenta, numero_cuenta, cci)
values (pg_temp.id('ana'), 'BCP', 'AHORROS', '191-64500001-0-64', null);
insert into public.oficina_pagos (id, trabajador_id, desde, hasta, monto, aportes, registrado_por, como_se_paga)
values (pg_temp.id('viejo'), pg_temp.id('ana'), pg_temp.hoy() - 50, pg_temp.hoy() - 36, 900, 81, pg_temp.id('rrhh'), null),
       (pg_temp.id('cero'), pg_temp.id('beto'), pg_temp.hoy() - 50, pg_temp.hoy() - 36, 0, 0, pg_temp.id('rrhh'), 'TESORERIA');

select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select set_config('prueba.antes', public.tesoreria_sueldos_por_pagar()::text, true);
select test.afirmar(not exists (select 1 from public.tesoreria_sueldos_de_la_oficina() s where s.id in (pg_temp.id('viejo'), pg_temp.id('cero')))
    and pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: %', true) = 0,
  'el sueldo de antes y el que quedó en cero no le llegan a Tesorería');
select test.debe_fallar($$ select pg_temp.pagar('x', 'viejo', 900, 'caja') $$, 'el de antes ya se depositó', 'no se paga otra vez');
reset role;

-- ============================================ 1. RR. HH. lo registra y le llega a Tesorería
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select public.rrhh_registrar_pago_oficina(pg_temp.id('sueldo'), pg_temp.id('ana'), pg_temp.hoy() - 14, pg_temp.hoy(), 1500, 135, 'Nota de RR. HH. 645');
select public.rrhh_registrar_pago_oficina(pg_temp.id('sbeto'), pg_temp.id('beto'), pg_temp.hoy() - 14, pg_temp.hoy(), 800, 72, null);
select test.afirmar(public.rrhh_registrar_pago_oficina(pg_temp.id('sueldo'), pg_temp.id('ana'), pg_temp.hoy() - 14, pg_temp.hoy(), 1500, 135, 'Nota de RR. HH. 645') = pg_temp.id('sueldo'),
  'el mismo envío de RR. HH., repetido, devuelve su pago');
select test.debe_fallar($$ select public.rrhh_registrar_pago_oficina(pg_temp.id('sueldo'), pg_temp.id('ana'), pg_temp.hoy() - 14, pg_temp.hoy(), 1600, 135, 'Nota de RR. HH. 645') $$,
  'con otro sueldo no se da por guardado', 'la primera vez que lo enviaste');
select test.debe_fallar($$ select public.rrhh_registrar_pago_oficina(pg_temp.id('sueldo'), pg_temp.id('ana'), pg_temp.hoy() - 14, pg_temp.hoy(), 1500, 135, 'Nota de RR. HH. 645', true) $$,
  'ni diciendo ahora que ya se depositó', 'la primera vez que lo enviaste');
-- El atrasado que ya se depositó: entra al costeo y a Tesorería no le llega.
select public.rrhh_registrar_pago_oficina(pg_temp.id('hecho'), pg_temp.id('beto'), pg_temp.hoy() - 34, pg_temp.hoy() - 20, 700, 63, null, true);
select test.afirmar((select monto = 700 and como_se_paga = 'YA_DEPOSITADO' from public.oficina_pagos where id = pg_temp.id('hecho')), 'lo ya depositado queda registrado así');
reset role;
select test.afirmar(pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: %', true) = 2
    and (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('teso') and origen_id in (pg_temp.id('hecho'), pg_temp.id('sbeto'))),
  'y no avisa');
select test.afirmar(pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: CHECK 645, ANA', true) = 1
    and pg_temp.avisos('gere', 'Sueldo de la oficina por pagar: %', true) + pg_temp.avisos('cont', 'Sueldo de la oficina por pagar: %', true) = 0,
  'el aviso es de Tesorería, y no de Gerencia ni de Contabilidad');
select set_config('prueba.costeo', (select coalesce(sum(monto), 0)::text || '/' || coalesce(sum(sin_pago), 0)::text from public.sueldos_oficina_del_mes(null)), true);
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select test.afirmar((select s.nombre = 'CHECK 645, ANA' and s.cargo = 'Asistente 645' and s.monto = 1500 and not s.pagado
                       and s.banco = 'BCP' and s.numero_cuenta = '191-64500001-0-64'
                       from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('sueldo')),
  'Tesorería ve a quién, cuánto y a qué cuenta');
select test.afirmar((select s.numero_cuenta is null and s.tipo_cuenta is null from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('sbeto')),
  'y a quien no tiene cuenta registrada, sin ella');
select test.afirmar(public.tesoreria_sueldos_por_pagar() = current_setting('prueba.antes')::integer + 2
    and not exists (select 1 from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('hecho')), 'los dos esperan, y el ya depositado no');
select test.debe_fallar($$ select pg_temp.pagar('x', 'hecho', 700, 'caja') $$, 'ni se paga', 'no se paga otra vez');
select test.afirmar((select count(*) from public.oficina_pagos) = 0, 'el registro de RR. HH., con sus aportes y su nota, no lo lee');

-- ============================================ 2. Las reglas del pago
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300, '') $$, 'sin cuenta no entra', 'Elige la cuenta de la que salió el pago');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300, 'caja', -1) $$, 'ni con un día que no llegó', 'no puede ser después de hoy');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300, 'caja', 46) $$, 'ni más de un mes antes de los días que paga', 'más de un mes antes');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1500.01, 'caja') $$, 'ni más que el sueldo', 'no se deposita más');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 0, 'caja') $$, 'ni cero', 'mayor que cero');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300.005, 'caja') $$, 'ni con tres decimales', 'hasta dos decimales');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300, 'usd') $$, 'desde una cuenta en dólares, pide cuánto salió', 'escribe cuánto salió en dólares');
select test.debe_fallar($$ select public.tesoreria_pagar_sueldo_oficina(gen_random_uuid(), gen_random_uuid(), pg_temp.hoy(), 10, null, pg_temp.id('caja'), null) $$,
  'ni uno que no existe', 'no existe');
select pg_temp.cerrar('k1', 'caja', 2, 0);
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 1300, 'caja', 2) $$, 'el día cerrado no se toca', 'está cerrada hasta el');

-- ============================================ 3. Pagado
select pg_temp.pagar('p1', 'sueldo', 1305, 'caja', 1);
select test.afirmar((select m.monto = 1305 and m.fecha = pg_temp.hoy() - 1 and m.operacion = 'OP-645' and m.codigo_interno is null
                       and m.descripcion = 'Pago de un sueldo de la oficina, del ' || pg_temp.dia(pg_temp.hoy() - 14) || ' al ' || pg_temp.dia(pg_temp.hoy())
                       from pg_temp.mov('p1') m) and pg_temp.saldo('caja') = -1305,
  'sale de la cuenta lo que se depositó, el día que se depositó, y la caja no dice de quién es');
select test.afirmar((select s.pagado and s.numero_cuenta is null and s.banco is null from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('sueldo'))
    and public.tesoreria_sueldos_por_pagar() = current_setting('prueba.antes')::integer + 1, 'ya no espera, y la cuenta de la persona deja de verse');
select test.afirmar(pg_temp.pagar('p1', 'sueldo', 1305, 'caja', 1) = pg_temp.id('p1') and pg_temp.saldo('caja') = -1305, 'el mismo envío repetido no sale dos veces');
select test.debe_fallar($$ select pg_temp.pagar('p1', 'sueldo', 1300, 'caja', 1) $$, 'con otro importe ya no es el mismo envío', 'la primera vez que lo enviaste');
select test.debe_fallar($$ select pg_temp.pagar('p1', 'sueldo', 1305, 'otra', 1) $$, 'ni con otra cuenta', 'la primera vez que lo enviaste');
select test.debe_fallar($$ select pg_temp.pagar('p2', 'sueldo', 100, 'caja') $$, 'no se paga dos veces', 'ya está pagado');
select test.debe_fallar($$ insert into public.oficina_pagos_tesoreria (pago_id, fecha_pago, monto) values (pg_temp.id('sbeto'), pg_temp.hoy(), 1) $$,
  'no se escribe por debajo', 'permission denied');
reset role;
select test.afirmar(pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: CHECK 645, ANA', false) = 1
    and pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: CHECK 645, BETO', true) = 1
    and pg_temp.avisos('rrhh', 'Sueldo de la oficina pagado: CHECK 645, ANA', true) = 1,
  'el aviso de Ana se cierra solo, el de Beto no, y a RR. HH. le llega que se pagó');
select test.debe_fallar($$ update public.oficina_pagos_tesoreria set monto = 1 where id = pg_temp.id('p1') $$, 'un pago no se corrige', 'no se corrige');
select test.debe_fallar($$ delete from public.oficina_pagos_tesoreria where id = pg_temp.id('p1') $$, 'ni se borra', 'no se borra');
select test.afirmar(not exists (select 1 from public.audit_log where tabla = 'oficina_pagos_tesoreria'), 'ni se copia a la auditoría');
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select test.debe_fallar($$ select public.rrhh_anular_pago_oficina(pg_temp.id('sueldo'), 'Se registró dos veces') $$,
  'pagado, RR. HH. no lo anula por debajo', 'Tesorería ya pagó este sueldo');
select test.afirmar((select monto = 1305 and fecha_pago = pg_temp.hoy() - 1 from public.oficina_pagos_tesoreria where pago_id = pg_temp.id('sueldo')),
  'y ve cuánto se depositó y qué día');
reset role;

-- ============================================ 4. Es este que ya anoté
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select public.registrar_movimiento_caja(pg_temp.id('mano'), pg_temp.id('otra'), pg_temp.hoy() - 3, 'EGRESO', 800, 'Sueldo anotado a mano', null, null, null);
select pg_temp.cerrar('k2', 'otra', 3, -800);
select pg_temp.pagar('p3', 'sbeto', 800, 'mano', 3, null);
select test.afirmar(pg_temp.saldo('otra') = -800 and (pg_temp.mov('p3')).id is null
    and (select origen = 'PAGO_OFICINA' and monto = 800 and detalle like 'Pago de un sueldo de la oficina, del %' and position('BETO' in upper(detalle)) = 0
           from public.caja_movimientos_reconocidos where movimiento_id = pg_temp.id('mano') and anulado_en is null),
  'el que ya se anotó a mano en un día cerrado es ese sueldo, y no sale otra vez');
select test.afirmar(pg_temp.pagar('p3', 'sbeto', 800, 'mano', 3, null) = pg_temp.id('p3'), 'el mismo envío repetido devuelve su pago');

-- ============================================ 5. Anularlo
select test.debe_fallar($$ select public.tesoreria_anular_pago_sueldo_oficina(pg_temp.id('p1'), 'Repetido') $$, 'el motivo, de 10 caracteres o más', '10 a 300 caracteres');
select public.tesoreria_anular_pago_sueldo_oficina(pg_temp.id('p1'), 'Se depositó a otra cuenta');
select test.afirmar(pg_temp.saldo('caja') = 0 and (select motivo_anulacion = 'Se anuló su pago en Sueldos de la oficina.' from pg_temp.mov('p1'))
    and (select motivo_anulacion = 'Se depositó a otra cuenta' from public.oficina_pagos_tesoreria where id = pg_temp.id('p1'))
    and public.tesoreria_sueldos_por_pagar() = current_setting('prueba.antes')::integer + 1
    and (select not s.pagado and s.numero_cuenta = '191-64500001-0-64' from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('sueldo')),
  'su egreso sale de la caja, que no repite el motivo, y el sueldo vuelve a quedar por pagar');
select test.debe_fallar($$ select pg_temp.pagar('p1', 'sueldo', 1305, 'caja', 1) $$, 'el envío anulado no se da por registrado', 'y después se anuló');
select public.tesoreria_anular_pago_sueldo_oficina(pg_temp.id('p3'), 'Era el sueldo de otra persona');
select test.afirmar(pg_temp.saldo('otra') = -800 and not exists (select 1 from public.caja_movimientos_reconocidos where movimiento_id = pg_temp.id('mano') and anulado_en is null),
  'el anotado a mano se queda en la caja y vuelve a estar suelto');
reset role;
select test.afirmar(pg_temp.avisos('rrhh', 'Pago anulado: sueldo de CHECK 645, %', true) = 2 and pg_temp.avisos('rrhh', 'Sueldo de la oficina pagado: %', true) = 0,
  'RR. HH. se entera de los dos, y ya no tiene sin leer que se habían pagado');
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select public.rrhh_anular_pago_oficina(pg_temp.id('sbeto'), 'Ese sueldo no le tocaba');
select public.rrhh_anular_pago_oficina(pg_temp.id('hecho'), 'Tampoco le tocaba ese');
reset role;
select test.afirmar(pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: %', true) = 0
    and (select count(*) = 1 and bool_and(titulo = 'Sueldo de la oficina anulado: CHECK 645, BETO' and cuerpo like '%Ya no se paga. Recursos Humanos: Ese sueldo no le tocaba%')
           from public.notificaciones where usuario_id = pg_temp.id('teso') and titulo like 'Sueldo de la oficina anulado: %')
    and pg_temp.avisos('rrhh', 'Pago anulado: sueldo de CHECK 645, BETO', true) = 0,
  'sin pagar, RR. HH. sí lo anula; a Tesorería le llega que ya no se paga, y del ya depositado no se le dice nada');
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select test.afirmar(not exists (select 1 from public.tesoreria_sueldos_de_la_oficina() s where s.id = pg_temp.id('sbeto')), 'ni sueldo por pagar');
select test.debe_fallar($$ select pg_temp.pagar('p4', 'sbeto', 800, 'caja') $$, 'el anulado no se paga', 'Recursos Humanos anuló este sueldo');
select pg_temp.pagar('p4', 'sueldo', 1500, 'caja');
reset role;
select test.afirmar(pg_temp.avisos('rrhh', 'Pago anulado: sueldo de CHECK 645, ANA', true) = 0 and pg_temp.avisos('rrhh', 'Sueldo de la oficina pagado: CHECK 645, ANA', true) = 1,
  'pagado otra vez, a RR. HH. le queda sin leer solo lo último');

-- ============================================ 6. El costeo
select test.afirmar(not exists (select 1 from public.codigo_interno_lineas_caja(null) l join public.movimientos_caja m on m.id = l.referencia_id where m.origen = 'PAGO_OFICINA'),
  'el depósito no suma por la caja: el sueldo ya se reparte por horas');
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), pg_temp.id('beto'), pg_temp.hoy() - 14, pg_temp.hoy(), 800, 72, null);
reset role;
select test.afirmar(current_setting('prueba.costeo') = (select coalesce(sum(monto), 0)::text || '/' || coalesce(sum(sin_pago), 0)::text from public.sueldos_oficina_del_mes(null)),
  'el sueldo de la oficina del mes es el mismo, pagado o por pagar');

-- ============================================ 7. Quien cobra con recibo por honorarios
insert into public.trabajadores (id, nombres, apellidos, dni, area_id, planilla, cargo, creado_por)
select pg_temp.id(x.clave), x.nombre, 'Check 645', x.dni, a.id, 'ADMINISTRATIVA', 'Asistente 645', pg_temp.id('rrhh')
  from (values ('carla', 'Carla', '64500003'), ('dora', 'Dora', '64500004'), ('elsa', 'Elsa', '64500005'), ('fani', 'Fani', '64500006'), ('gael', 'Gael', '64500007')) x(clave, nombre, dni), public.areas a where a.codigo = 'ADM';
create function pg_temp.ruc(p_diez text) returns text language sql as $$
  select p_diez || d from generate_series(0, 9) d where public.ruc_es_valido(p_diez || d) limit 1;
$$;
create function pg_temp.ficha(p text, p_dni text, p_activa boolean) returns uuid language sql as $$
  select public.rrhh_guardar_rxh_trabajador(pg_temp.id(p), pg_temp.ruc('10' || p_dni), 1500, 'MENSUAL', false, p_activa);
$$;
create function pg_temp.recibo(p_id text, p text, p_numero text, p_desde integer, p_hasta integer) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('rxh-personal', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 84000}');
  return public.rrhh_registrar_rxh_personal(pg_temp.id(p_id), pg_temp.id(p), p_numero, pg_temp.hoy(), pg_temp.hoy() - p_desde, pg_temp.hoy() - p_hasta, 1500, false, null, v_ruta, null);
end $$;
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select pg_temp.ficha('carla', '64500003', true);
select public.rrhh_registrar_pago_oficina(pg_temp.id('scarla'), pg_temp.id('carla'), pg_temp.hoy() - 14, pg_temp.hoy() - 5, 1500, 0, null);
select test.afirmar((select monto = 1500 and como_se_paga = 'RECIBO' from public.oficina_pagos where id = pg_temp.id('scarla')), 'a quien emite recibos, su pago queda solo para el costeo');
select test.afirmar(public.rrhh_registrar_pago_oficina(pg_temp.id('scarla'), pg_temp.id('carla'), pg_temp.hoy() - 14, pg_temp.hoy() - 5, 1500, 0, null) = pg_temp.id('scarla'),
  'y el mismo envío repetido devuelve ese pago');
-- Dora: primero su sueldo, que espera a Tesorería; después empieza a emitir recibos.
select public.rrhh_registrar_pago_oficina(pg_temp.id('sdora'), pg_temp.id('dora'), pg_temp.hoy() - 14, pg_temp.hoy() - 5, 900, 0, null);
select pg_temp.ficha('dora', '64500004', true);
select test.debe_fallar($$ select pg_temp.recibo('rdora', 'dora', 'E001-645', 9, 1) $$,
  'el recibo no paga los días del sueldo que espera a Tesorería', 'espera que Tesorería lo deposite, en un pago de la oficina: el recibo no paga los mismos días');
-- Elsa: cobró parte con un recibo y ya no emite.
select pg_temp.ficha('elsa', '64500005', true);
select pg_temp.recibo('relsa', 'elsa', 'E001-646', 14, 10);
select pg_temp.ficha('elsa', '64500005', false);
select test.debe_fallar($$ select public.rrhh_registrar_pago_oficina(pg_temp.id('selsa'), pg_temp.id('elsa'), pg_temp.hoy() - 14, pg_temp.hoy() - 5, 900, 0, null) $$,
  'los días que pagó su recibo no se depositan también, y dice cuáles',
  format('su recibo por honorarios ya le paga del %s al %s: esos días van en otro pago', to_char(pg_temp.hoy() - 14, 'DD/MM/YYYY'), to_char(pg_temp.hoy() - 10, 'DD/MM/YYYY')));
select public.rrhh_registrar_pago_oficina(pg_temp.id('selsa'), pg_temp.id('elsa'), pg_temp.hoy() - 9, pg_temp.hoy() - 5, 450, 0, null);
reset role;
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select test.afirmar((select array_agg(s.id = pg_temp.id('selsa') order by s.nombre) = array[false, true] from public.tesoreria_sueldos_de_la_oficina() s
                      where s.id in (pg_temp.id('scarla'), pg_temp.id('sdora'), pg_temp.id('selsa'))),
  'a Tesorería le llegan el sueldo de Dora y los demás días de Elsa, y no el de Carla');
select test.debe_fallar($$ select pg_temp.pagar('x', 'scarla', 1500, 'caja') $$, 'que tampoco se paga por la función', 'no se paga otra vez');
select pg_temp.pagar('pdora', 'sdora', 900, 'caja');
reset role;
select test.afirmar(pg_temp.avisos('teso', '%CHECK 645, CARLA%', true) + pg_temp.avisos('teso', '%CHECK 645, CARLA%', false) = 0
    and pg_temp.avisos('teso', 'Sueldo de la oficina por pagar: CHECK 645, ELSA', true) = 1, 'ni le avisa de Carla');
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select test.debe_fallar($$ select pg_temp.recibo('rdora', 'dora', 'E001-645', 9, 1) $$,
  'ni los del que ya se depositó', 'su sueldo del');
select pg_temp.recibo('rdora', 'dora', 'E001-645', 4, 1);
select test.afirmar(exists (select 1 from public.rxh_personal x where x.id = pg_temp.id('rdora')), 'el recibo de los días que siguen sí entra');
reset role;
-- Fani: su sueldo ya se había depositado cuando empezó a emitir recibos. En un orden y en el otro, un día no se paga dos veces.
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select public.rrhh_registrar_pago_oficina(pg_temp.id('sfani'), pg_temp.id('fani'), pg_temp.hoy() - 34, pg_temp.hoy() - 20, 900, 0, null, true);
select pg_temp.ficha('fani', '64500006', true);
select test.debe_fallar($$ select pg_temp.recibo('rfani', 'fani', 'E001-647', 25, 11) $$,
  'el recibo no paga los días que ya se depositaron, aunque sea en parte', 'ya se le depositó, según lo que registró Recursos Humanos en un pago de la oficina: el recibo no paga los mismos días');
select pg_temp.recibo('rfani', 'fani', 'E001-647', 19, 11);
select public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('fani'), 2400);
select public.rrhh_registrar_permiso(pg_temp.id('mfani'), pg_temp.id('fani'), pg_temp.hoy() - 37, 2, 'Trámite personal de antes de sus recibos.');
select public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('mfani'));
-- Con la ficha marcada y sin recibo de esos días, lo de antes todavía se registra como depositado.
select public.rrhh_registrar_pago_oficina(pg_temp.id('sfani2'), pg_temp.id('fani'), pg_temp.hoy() - 50, pg_temp.hoy() - 35, 900, 0, null, true);
select test.afirmar((select como_se_paga = 'YA_DEPOSITADO' from public.oficina_pagos where id = pg_temp.id('sfani2')), 'lo de antes de sus recibos queda como depositado');
select test.afirmar((select monto = 900 from public.oficina_pagos where id = pg_temp.id('sfani2')), 'y con la ficha marcada no se le resta el permiso, aunque caiga en esos días');
select pg_temp.ficha('fani', '64500006', false);
select test.debe_fallar($$ select public.rrhh_registrar_pago_oficina(pg_temp.id('sfani3'), pg_temp.id('fani'), pg_temp.hoy() - 14, pg_temp.hoy() - 5, 600, 0, null, true) $$,
  'ni se da por depositado lo que paga un recibo ya cargado', 'esos días no van como ya depositados');
select public.rrhh_registrar_pago_oficina(pg_temp.id('sfani3'), pg_temp.id('fani'), pg_temp.hoy() - 19, pg_temp.hoy() - 11, 600, 0, null, false);
select test.afirmar((select como_se_paga = 'RECIBO' from public.oficina_pagos where id = pg_temp.id('sfani3')), 'los días de ese recibo quedan solo para el costeo, aunque ya no emita');
select test.afirmar((select monto = 600 from public.oficina_pagos where id = pg_temp.id('sfani3'))
    and not exists (select 1 from public.descuentos_del_pago where oficina_pago_id = pg_temp.id('sfani3')), 'y no se le resta el permiso de antes: nadie deposita ese pago');
select public.rrhh_registrar_pago_oficina(pg_temp.id('sfani4'), pg_temp.id('fani'), pg_temp.hoy() - 10, pg_temp.hoy() - 5, 400, 0, null, true);
select test.afirmar((select monto = 380 from public.oficina_pagos where id = pg_temp.id('sfani4'))
    and (select sum(monto) = 20 from public.descuentos_del_pago where oficina_pago_id = pg_temp.id('sfani4')), 'se le resta en su siguiente sueldo');
-- Gael: lo que dice la ayuda del monto. Su sueldo ya depositado traía el descuento de un permiso, y hoy emite recibos:
-- se registra sin la ficha marcada, queda anotado lo que se le restó, y no se le vuelve a restar cuando deje de emitir.
select pg_temp.ficha('gael', '64500007', true);
select public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('gael'), 2400);
select public.rrhh_registrar_permiso(pg_temp.id('mgael'), pg_temp.id('gael'), pg_temp.hoy() - 37, 2, 'Trámite personal de antes de sus recibos.');
select public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('mgael'));
select pg_temp.ficha('gael', '64500007', false);
select public.rrhh_registrar_pago_oficina(pg_temp.id('sgael'), pg_temp.id('gael'), pg_temp.hoy() - 50, pg_temp.hoy() - 35, 900, 0, null, true);
select pg_temp.ficha('gael', '64500007', true);
select pg_temp.ficha('gael', '64500007', false);
select public.rrhh_registrar_pago_oficina(pg_temp.id('sgael2'), pg_temp.id('gael'), pg_temp.hoy() - 34, pg_temp.hoy() - 20, 900, 0, null, true);
select test.afirmar((select array_agg(p.monto order by p.desde) = array[880, 900]::numeric[] from public.oficina_pagos p where p.trabajador_id = pg_temp.id('gael')), 'el permiso se le resta una sola vez');
reset role;
select test.afirmar(pg_temp.avisos('teso', '%CHECK 645, FANI%', true) + pg_temp.avisos('teso', '%CHECK 645, FANI%', false) = 0, 'y a Tesorería no le llega ninguno');
-- Por eso se mira solo al cargarlo: lo que dice un recibo no se mueve después.
select test.debe_fallar($$ update public.rxh_personal set periodo_desde = pg_temp.hoy() - 9 where id = pg_temp.id('rdora') $$,
  'ni cambiándole el periodo', 'no se corrige: anúlalo');

-- ============================================ 8. Quién paga, quién mira y quién no
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 10, 'caja') $$, 'RR. HH. no paga', 'tesoreria.registrar_pagos');
select test.debe_fallar($$ select * from public.tesoreria_sueldos_de_la_oficina() $$, 'ni abre la lista de Tesorería', 'No tienes permiso');
reset role;
select test.como_usuario(pg_temp.id('gere'));
set local role authenticated;
select test.debe_fallar($$ select * from public.tesoreria_sueldos_de_la_oficina() $$, 'Gerencia no ve el sueldo de cada persona', 'No tienes permiso');
select test.afirmar((select count(*) from public.oficina_pagos_tesoreria) = 0 and (select count(*) from public.oficina_pagos) = 0
    and public.tesoreria_sueldos_por_pagar() = 0, 'ni en las tablas');
select test.afirmar((select count(*) = 1 from public.movimientos_caja where origen = 'PAGO_OFICINA' and origen_id = pg_temp.id('p4'))
    and not exists (select 1 from public.movimientos_caja where origen = 'PAGO_OFICINA' and descripcion ilike '%check 645%'), 'en la caja ve que salió, sin el nombre');
reset role;
select test.como_usuario(pg_temp.id('cont'));
set local role authenticated;
select test.afirmar((select count(*) from public.oficina_pagos_tesoreria) = 0, 'Contabilidad tampoco');
reset role;
select test.como_usuario(pg_temp.id('adm'));
set local role authenticated;
select test.afirmar((select count(*) = 1 and bool_and(numero_cuenta is null) from public.tesoreria_sueldos_de_la_oficina() s where s.nombre = 'CHECK 645, BETO')
    and not exists (select 1 from public.tesoreria_sueldos_de_la_oficina() s where s.numero_cuenta is not null), 'el administrador mira, sin las cuentas de las personas');
select test.debe_fallar($$ select pg_temp.pagar('x', 'sueldo', 10, 'caja') $$, 'y no paga', 'el administrador lo ve, pero no lo cambia');
select test.debe_fallar($$ select public.tesoreria_anular_pago_sueldo_oficina(pg_temp.id('p4'), 'Lo anula el administrador') $$, 'ni anula', 'el administrador lo ve, pero no lo cambia');
reset role;
-- Un aviso que falla no tumba el registro del sueldo.
create or replace function public.notificar_a_permiso(p_permiso text, p_titulo text, p_cuerpo text, p_ruta text, p_tabla text default null, p_id uuid default null, p_excepto uuid default null)
returns integer language plpgsql security definer set search_path to 'public' as $$ begin raise exception 'aviso roto a propósito'; end; $$;
select test.como_usuario(pg_temp.id('rrhh'));
set local role authenticated;
select set_config('prueba.sinaviso', public.rrhh_registrar_pago_oficina(gen_random_uuid(), pg_temp.id('ana'), pg_temp.hoy() - 34, pg_temp.hoy() - 20, 900, 0, null)::text, true);
select test.afirmar((select como_se_paga = 'TESORERIA' from public.oficina_pagos where id = current_setting('prueba.sinaviso')::uuid), 'el sueldo entra aunque su aviso falle');
reset role;
-- Ni el pago que ya se hizo, ni su anulación.
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select pg_temp.pagar('psinaviso', 'sinaviso', 900, 'caja');
select test.afirmar((select anulado_en is null from public.oficina_pagos_tesoreria where id = pg_temp.id('psinaviso')), 'el depósito entra aunque su aviso falle');
select public.tesoreria_anular_pago_sueldo_oficina(pg_temp.id('psinaviso'), 'Se probó con el aviso roto.');
select test.afirmar((select anulado_en is not null from public.oficina_pagos_tesoreria where id = pg_temp.id('psinaviso')), 'y su anulación también');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.tesoreria_pagar_sueldo_oficina(uuid, uuid, date, numeric, text, uuid, numeric)', 'execute')
    and not has_function_privilege('anon', 'public.tesoreria_sueldos_de_la_oficina()', 'execute')
    and not has_function_privilege('anon', 'public.rrhh_registrar_pago_oficina(uuid, uuid, date, date, numeric, numeric, text, boolean)', 'execute')
    and not has_function_privilege('authenticated', 'public.oficina_pago_ya_no_espera(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.oficina_pago_ya_no_dice(uuid)', 'execute')
    and not has_table_privilege('authenticated', 'public.oficina_pagos_tesoreria', 'insert, update, delete')
    and not has_table_privilege('anon', 'public.oficina_pagos_tesoreria', 'select'),
  'solo con la sesión iniciada, y por sus funciones');

rollback;
