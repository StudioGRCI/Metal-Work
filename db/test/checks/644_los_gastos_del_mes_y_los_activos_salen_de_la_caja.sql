-- Los gastos del mes y los pagos de los activos salen solos de la caja
-- (migración 20270104300000; decisión 7 del informe de la supervisión del
-- 2026-12-23, «Ok, toma todas»).
--
-- La luz, el alquiler, el SOAT y el seguro eran los únicos pagos del sistema que
-- no movían la caja diaria. Con la cuenta de Tesorería y `set local role
-- authenticated`:
--   1. El gasto del mes sale de la cuenta elegida, el día del pago; la
--      depreciación, de ninguna.
--   2. Las reglas de los demás pagos: sin cuenta, día cerrado, otra moneda,
--      antes del saldo inicial, el mismo envío.
--   3. Anularlo saca su egreso; el motivo, de 10 a 300 caracteres. El de antes de
--      esta migración se anula sin tocar la caja.
--   4. El SOAT sale; el cobro de la venta entra; anulados con su día cerrado, el
--      extorno va hoy.
--   5. «Es este que ya anoté» vale también aquí.
--   6. Ni el gasto ni el pago del activo suman al costeo por la caja.
--   7. La ventana de antes, sin la cuenta, ya no registra. Y solo Tesorería paga.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select set_config('prueba.teso', test.crear_usuario('QA644', 'Caja', 'qa-644-teso@demo.pe', 'TESORERIA', :'sede_id')::text, true);
select set_config('prueba.adm', test.crear_usuario('QA644', 'Oficina', 'qa-644-adm@demo.pe', 'ADMINISTRACION', :'sede_id')::text, true);
select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.otra', test.crear_caja('PEN')::text, true);
select set_config('prueba.usd', test.crear_caja('USD')::text, true);
select set_config('prueba.nueva', test.crear_caja('PEN', current_setting('prueba.hoy')::date)::text, true);

create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date; $$;
do $$
declare v text;
begin
  foreach v in array array['luz', 'dep', 'usd1', 'viejo', 'ant', 'x', 'agua', 'aguamano', 'internet', 'k1', 'k2', 'activo', 'soat', 'venta',
                           'ps', 'pc', 'pi', 'mano'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

-- `p_cuenta`: la clave de una cuenta o la de un movimiento ya anotado; vacío, sin cuenta.
create function pg_temp.gasto(p_id text, p_concepto text, p_monto numeric, p_cuenta text, p_dia integer default 0, p_moneda text default 'PEN',
                              p_en_la_cuenta numeric default null) returns uuid language plpgsql as $$
declare v_ruta text := current_setting('prueba.ruta_' || p_id, true);
begin
  if coalesce(v_ruta, '') = '' and p_concepto not like 'DEPRECIACION%' then
    v_ruta := pg_temp.id(p_id) || '/' || gen_random_uuid() || '.pdf';
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('gastos-del-mes', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
    perform set_config('prueba.ruta_' || p_id, v_ruta, true);
  end if;
  return public.registrar_gasto_del_mes(pg_temp.id(p_id), date_trunc('month', pg_temp.hoy())::date,
    pg_temp.hoy() - p_dia, p_concepto, 'Recibo ' || p_id || ' del 644', p_monto, p_moneda, nullif(v_ruta, ''), 'recibo.pdf',
    case when p_cuenta = '' then null else pg_temp.id(p_cuenta) end, p_en_la_cuenta);
end $$;
create function pg_temp.pagar(p_id text, p_concepto text, p_monto numeric, p_cuenta text, p_dia integer default 0) returns uuid language plpgsql as $$
declare v_ruta text := current_setting('prueba.ruta_' || p_id, true);
begin
  if coalesce(v_ruta, '') = '' then
    v_ruta := pg_temp.id(p_id) || '/' || gen_random_uuid() || '.pdf';
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('activos', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
    perform set_config('prueba.ruta_' || p_id, v_ruta, true);
  end if;
  return public.activos_registrar_pago(pg_temp.id(p_id), pg_temp.id('activo'), case when p_concepto = 'SOAT' then pg_temp.id('soat') end,
    case when p_concepto = 'COBRO_DE_VENTA' then pg_temp.id('venta') end, p_concepto, pg_temp.hoy() - p_dia, p_monto, 'PEN',
    case when p_concepto = 'IMPUESTO' then 'Impuesto vehicular 644' end, v_ruta, 'voucher.pdf', p_concepto = 'SOAT', pg_temp.id(p_cuenta), null);
end $$;
create function pg_temp.mov(p_origen text, p_id text) returns public.movimientos_caja language sql as $$
  select * from public.movimientos_caja where origen = p_origen and origen_id = pg_temp.id(p_id)
     and tipo = case when p_origen = 'COBRO_VENTA_ACTIVO' then 'INGRESO' else 'EGRESO' end order by creado_en desc limit 1;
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

-- Un gasto de antes de esta migración: registrado, sin su egreso en la caja.
insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, registrado_por)
values (pg_temp.id('viejo'), date_trunc('month', pg_temp.hoy())::date, 'AGUA', 'Agua de antes 644', 90, 'PEN', 'HORAS', pg_temp.id('teso'));

select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;

-- ============================================ 1. El gasto del mes sale de su cuenta
select pg_temp.gasto('luz', 'ELECTRICIDAD', 120.50, 'caja', 1);
select test.afirmar((select m.caja_id = pg_temp.id('caja') and m.fecha = pg_temp.hoy() - 1 and m.monto = 120.50 and m.codigo_interno is null
                       and m.descripcion = 'Electricidad de ' || to_char(pg_temp.hoy(), 'MM/YYYY') || ' · Recibo luz del 644'
                       from pg_temp.mov('GASTO_DEL_MES', 'luz') m) and pg_temp.saldo('caja') = -120.50,
  'la luz sale de la cuenta el día del pago, y la caja dice qué es');
select test.debe_fallar($$ select pg_temp.gasto('dep', 'DEPRECIACION_MAQUINARIA', 80, 'caja') $$, 'la depreciación no la paga nadie', 'no sale de ninguna cuenta');
select pg_temp.gasto('dep', 'DEPRECIACION_MAQUINARIA', 80, '');
select test.afirmar((pg_temp.mov('GASTO_DEL_MES', 'dep')).id is null and pg_temp.saldo('caja') = -120.50, 'entra sin cuenta, y la caja no se mueve');

-- ============================================ 2. Las reglas de los demás pagos
select test.debe_fallar($$ select pg_temp.gasto('x', 'AGUA', 50, '') $$, 'sin cuenta no entra', 'Elige la cuenta de la que salió el pago');
select test.debe_fallar($$ select pg_temp.gasto('x', 'INTERNET', 60, 'caja', 0, 'USD') $$, 'en dólares desde una cuenta en soles, pide cuánto salió', 'escribe cuánto salió en soles');
select pg_temp.gasto('usd1', 'INTERNET', 60, 'caja', 0, 'USD', 225);
select test.afirmar((select monto = 225 and tipo_cambio = 3.75 from pg_temp.mov('GASTO_DEL_MES', 'usd1')), 'US$ 60 que salieron como S/ 225');
select pg_temp.gasto('ant', 'AGUA', 45, 'nueva', 3);
select test.afirmar((pg_temp.mov('GASTO_DEL_MES', 'ant')).id is null, 'lo de antes del saldo inicial ya está en ese saldo');
select test.afirmar(pg_temp.gasto('luz', 'ELECTRICIDAD', 120.50, 'caja', 1) = pg_temp.id('luz') and pg_temp.saldo('caja') = -345.50, 'el mismo envío repetido no sale dos veces');
select test.debe_fallar($$ select pg_temp.gasto('luz', 'ELECTRICIDAD', 120.50, 'otra', 1) $$, 'con otra cuenta ya no es el mismo envío', 'la primera vez que lo enviaste');
select test.debe_fallar($$ select pg_temp.gasto('usd1', 'INTERNET', 60, 'caja', 0, 'USD', 230) $$, 'ni con otro importe en la cuenta', 'la primera vez que lo enviaste');
select test.afirmar(pg_temp.gasto('usd1', 'INTERNET', 60, 'caja', 0, 'USD', 225) = pg_temp.id('usd1'), 'con lo mismo, sí');
select pg_temp.cerrar('k1', 'caja', 1, -120.50);
select test.debe_fallar($$ select pg_temp.gasto('x', 'AGUA', 50, 'caja', 1) $$, 'el día cerrado no se toca', 'está cerrada hasta el');

-- ============================================ 3. Anularlo
select test.debe_fallar($$ select public.anular_gasto_del_mes(pg_temp.id('usd1'), 'Repetido') $$, 'el motivo, de 10 caracteres o más', 'de 10 a 300 caracteres');
select public.anular_gasto_del_mes(pg_temp.id('usd1'), 'Se registró dos veces');
select test.afirmar((select anulado_en is not null and motivo_anulacion = 'Se registró dos veces' from pg_temp.mov('GASTO_DEL_MES', 'usd1')) and pg_temp.saldo('caja') = -120.50,
  'su egreso sale de la caja, con el mismo motivo');
select public.anular_gasto_del_mes(pg_temp.id('luz'), 'Era del taller de al lado');
select test.afirmar((select anulado_en is null from pg_temp.mov('GASTO_DEL_MES', 'luz')) and pg_temp.saldo('caja') = 0
    and (select fecha = pg_temp.hoy() and descripcion like 'Anulación del gasto del %' from public.movimientos_caja
          where origen = 'GASTO_DEL_MES' and origen_id = pg_temp.id('luz') and tipo = 'INGRESO'),
  'con su día cerrado, el extorno entra hoy');
select public.anular_gasto_del_mes(pg_temp.id('viejo'), 'Se registró dos veces');
select test.afirmar(pg_temp.saldo('caja') = 0 and not exists (select 1 from public.movimientos_caja where origen_id = pg_temp.id('viejo')),
  'el de antes de esta migración se anula sin tocar la caja');
reset role;

-- ============================================ 4. Los pagos del activo
select test.como_usuario(pg_temp.id('adm'));
set local role authenticated;
select public.activos_guardar(pg_temp.id('activo'), true, 'VEHICULO', 'camioneta 644', 'toyota', 'hilux', 2022, 'blanco',
  'QA6-644', '8AJBA3CD0N1236440', null, pg_temp.hoy() - 400, 145000, 'PEN', 'Logística', null);
select public.activos_registrar_poliza(pg_temp.id('soat'), pg_temp.id('activo'), 'SOAT', 'rimac', 'soat-644', pg_temp.hoy() - 10, pg_temp.hoy() + 355, 180, 'PEN', null, null);
reset role;
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select pg_temp.pagar('ps', 'SOAT', 180, 'caja');
select test.afirmar((select monto = 180 and fecha = pg_temp.hoy() and codigo_interno is null and descripcion = 'Pago del SOAT · QA6-644 TOYOTA HILUX'
                       from pg_temp.mov('PAGO_ACTIVO', 'ps')) and pg_temp.saldo('caja') = -180, 'el SOAT sale de la cuenta, y la caja dice de qué vehículo');
select pg_temp.pagar('pi', 'IMPUESTO', 70, 'caja');
select test.afirmar((select descripcion = 'Pago de un impuesto · QA6-644 TOYOTA HILUX · Impuesto vehicular 644' from pg_temp.mov('PAGO_ACTIVO', 'pi')), 'con su detalle, si lo lleva');
select test.afirmar(pg_temp.pagar('ps', 'SOAT', 180, 'caja') = pg_temp.id('ps') and pg_temp.saldo('caja') = -250, 'el mismo envío repetido no sale dos veces');
select test.debe_fallar($$ select pg_temp.pagar('ps', 'SOAT', 180, 'otra') $$, 'con otra cuenta ya no es el mismo envío', 'ya quedó registrado la primera vez que lo enviaste');
select public.activos_anular_pago(pg_temp.id('pi'), 'Lo pagó la financiera');
select test.afirmar(pg_temp.saldo('caja') = -180, 'anulado, su egreso sale de la caja');
select test.debe_fallar($$ select public.activos_anular_pago(pg_temp.id('ps'), 'Repetido') $$, 'el motivo, de 10 caracteres o más', 'de 10 a 300 caracteres');
reset role;
select test.como_usuario(pg_temp.id('adm'));
set local role authenticated;
select public.activos_registrar_transferencia(pg_temp.id('venta'), pg_temp.id('activo'), 'VENTA', pg_temp.hoy(), 'Comprador 644', '20600003985', 98000, 'PEN', null, null);
reset role;
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select pg_temp.pagar('pc', 'COBRO_DE_VENTA', 98000, 'caja');
select test.afirmar((select tipo = 'INGRESO' and descripcion = 'Cobro de la venta · QA6-644 TOYOTA HILUX' from pg_temp.mov('COBRO_VENTA_ACTIVO', 'pc'))
    and pg_temp.saldo('caja') = 97820, 'el cobro de la venta entra a la cuenta');
select public.activos_anular_pago(pg_temp.id('pc'), 'El depósito se devolvió');
select test.afirmar(pg_temp.saldo('caja') = -180, 'y anulado, sale');

-- ============================================ 5. Es este que ya anoté
select public.registrar_movimiento_caja(pg_temp.id('aguamano'), pg_temp.id('otra'), pg_temp.hoy() - 2, 'EGRESO', 88, 'Recibo de agua, a mano', null, null, null);
select pg_temp.cerrar('k2', 'otra', 2, -88);
select pg_temp.gasto('agua', 'AGUA', 88, 'aguamano', 2);
select test.afirmar(pg_temp.saldo('otra') = -88 and (pg_temp.mov('GASTO_DEL_MES', 'agua')).id is null
    and (select origen = 'GASTO_DEL_MES' and monto = 88 from public.caja_movimientos_reconocidos where movimiento_id = pg_temp.id('aguamano') and anulado_en is null),
  'el agua anotada a mano en un día cerrado es ese gasto, y no sale otra vez');
select test.afirmar(pg_temp.gasto('agua', 'AGUA', 88, 'aguamano', 2) = pg_temp.id('agua'), 'el mismo envío repetido devuelve su gasto');
select test.debe_fallar($$ select pg_temp.gasto('agua', 'AGUA', 88, 'otra', 2) $$, 'con la cuenta en vez del movimiento ya no es el mismo', 'la primera vez que lo enviaste');
select public.anular_gasto_del_mes(pg_temp.id('agua'), 'Era el recibo de otro mes');
select test.afirmar(pg_temp.saldo('otra') = -88 and not exists (select 1 from public.caja_movimientos_reconocidos where movimiento_id = pg_temp.id('aguamano') and anulado_en is null),
  'anulado, el de a mano se queda y vuelve a estar suelto');
reset role;

-- ============================================ 6. El costeo
select test.afirmar(not exists (select 1 from public.codigo_interno_lineas_caja(null) l join public.movimientos_caja m on m.id = l.referencia_id
                                 where m.origen in ('GASTO_DEL_MES', 'PAGO_ACTIVO')), 'lo del sistema no suma por la caja: el gasto del mes ya se reparte por horas');

-- ============================================ 7. La ventana de antes, y quién paga
select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;
select test.debe_fallar($$ select public.registrar_gasto_del_mes(gen_random_uuid(), null, pg_temp.hoy(), 'AGUA', 'Sin cuenta 644', 50, 'PEN', null, null) $$,
  'la ventana de antes ya no registra el gasto', 'Vuelve a cargar la pantalla');
select test.debe_fallar($$ select public.activos_registrar_pago(gen_random_uuid(), pg_temp.id('activo'), null, null, 'IMPUESTO', pg_temp.hoy(), 10, 'PEN', 'Impuesto', null, null, false) $$,
  'ni el pago del activo', 'Vuelve a cargar la pantalla');
select test.debe_fallar($$ select public.caja_es_la_misma('GASTO_DEL_MES', pg_temp.id('luz'), pg_temp.id('caja'), 1, 'PEN', null) $$, 'el ayudante no se llama suelto', 'permission denied');
reset role;
select test.como_usuario(pg_temp.id('adm'));
set local role authenticated;
select test.debe_fallar($$ select public.registrar_gasto_del_mes(gen_random_uuid(), null, pg_temp.hoy(), 'AGUA', 'Agua 644', 50, 'PEN', null, null, pg_temp.id('caja'), null) $$,
  'Administración no registra gastos del mes', 'tesoreria.gastos_del_mes');
select test.debe_fallar($$ select public.activos_registrar_pago(gen_random_uuid(), pg_temp.id('activo'), null, null, 'IMPUESTO', pg_temp.hoy(), 10, 'PEN', 'Impuesto', null, null, false, pg_temp.id('caja'), null) $$,
  'ni paga lo de los activos', 'Tesorería');
select test.afirmar((select count(*) from public.movimientos_caja) = 0, 'ni ve la caja');
reset role;
select test.afirmar(has_function_privilege('authenticated', 'public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text, uuid, numeric)', 'execute')
    and not has_function_privilege('anon', 'public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text, uuid, numeric)', 'execute')
    and not has_function_privilege('anon', 'public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean, uuid, numeric)', 'execute'),
  'solo con la sesión iniciada');

rollback;
