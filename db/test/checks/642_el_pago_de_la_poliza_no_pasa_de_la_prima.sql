-- El pago del SOAT y del seguro cuadra con la prima (migración 20270104100000;
-- supervisión del 2026-12-23, punto 04).
--
-- Los mismos dos huecos que en la factura de venta y la orden de servicio, en
-- Control de activos. Con la cuenta de Tesorería y `set local role
-- authenticated`:
--   1. El pago en la moneda de la prima no pasa de lo que falta (S/ 1 de margen);
--      en otra moneda no se compara, porque no hay tipo de cambio.
--   2. La póliza ya pagada no recibe otro pago.
--   3. El pago a cuenta no se anula mientras esté el que la dejó pagada contando
--      con él.
--   4. La póliza sin prima anotada no tiene tope.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select set_config('prueba.adm', test.crear_usuario('QA642', 'Oficina', 'qa-642-adm@demo.pe', 'ADMINISTRACION', :'sede_id')::text, true);
select set_config('prueba.teso', test.crear_usuario('QA642', 'Caja', 'qa-642-teso@demo.pe', 'TESORERIA', :'sede_id')::text, true);

-- Una cuenta de la caja en cada moneda: cada pago sale de una (migración 20270104300000).
select set_config('prueba.cpen', test.crear_caja('PEN')::text, true);
select set_config('prueba.cusd', test.crear_caja('USD')::text, true);
select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
create function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date; $$;
create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
do $$
declare v text;
begin
  foreach v in array array['activo', 'soat', 'seguro', 'usd', 'sin', 'a1', 'a2', 'a3', 'b0', 'b9', 'b1', 'b2', 'c1', 'c2', 'd1', 'd2', 'x'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
    perform set_config('prueba.ruta_' || v, current_setting('prueba.' || v) || '/' || gen_random_uuid() || '.pdf', true);
  end loop;
end $$;
-- Los comprobantes ya subidos por Tesorería, uno por pago (la ruta empieza con el id del pago).
set local session_replication_role = replica;
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'activos', current_setting('prueba.ruta_' || c), current_setting('prueba.teso'), '{"size": 2048, "mimetype": "application/pdf"}'
  from unnest(array['a1', 'a2', 'a3', 'b0', 'b9', 'b1', 'b2', 'c1', 'c2', 'd1', 'd2', 'x']) c;
set local session_replication_role = origin;

create function pg_temp.pagar(p_poliza text, p_pago text, p_concepto text, p_monto numeric, p_moneda text, p_cancela boolean) returns uuid language sql as $$
  select public.activos_registrar_pago(pg_temp.id(p_pago), pg_temp.id('activo'), pg_temp.id(p_poliza), null, p_concepto, pg_temp.hoy(), p_monto, p_moneda,
    null, current_setting('prueba.ruta_' || p_pago), 'voucher.pdf', p_cancela, pg_temp.id(case p_moneda when 'USD' then 'cusd' else 'cpen' end), null);
$$;
create function pg_temp.pagado(p_poliza text) returns numeric language sql as $$
  select coalesce(sum(monto), 0) from public.activo_pagos where poliza_id = pg_temp.id(p_poliza) and anulado_en is null;
$$;

select test.como_usuario(pg_temp.id('adm'));
set local role authenticated;
select public.activos_guardar(pg_temp.id('activo'), true, 'VEHICULO', 'camioneta 642', 'toyota', 'hilux', 2022, 'blanco',
  'QA6-642', '8AJBA3CD0N1236420', null, pg_temp.hoy() - 400, 145000, 'PEN', 'Logística', null);
select public.activos_registrar_poliza(pg_temp.id('soat'), pg_temp.id('activo'), 'SOAT', 'rimac', 'soat-642', pg_temp.hoy() - 10, pg_temp.hoy() + 355, 180, 'PEN', null, null);
select public.activos_registrar_poliza(pg_temp.id('seguro'), pg_temp.id('activo'), 'SEGURO', 'pacífico', 'seg-642', pg_temp.hoy() - 10, pg_temp.hoy() + 355, 1000, 'PEN', null, null);
select public.activos_registrar_poliza(pg_temp.id('usd'), pg_temp.id('activo'), 'SEGURO', 'mapfre', 'seg-642-usd', pg_temp.hoy() - 10, pg_temp.hoy() + 355, 500, 'USD', null, null);
select public.activos_registrar_poliza(pg_temp.id('sin'), pg_temp.id('activo'), 'SEGURO', 'la positiva', null, pg_temp.hoy() - 10, pg_temp.hoy() + 355, null, null, null, null);
reset role;

select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;

-- ============================================ 1. El tope
select test.debe_fallar($$ select pg_temp.pagar('soat', 'x', 'SOAT', 1800, 'PEN', true) $$,
  'un cero de más no entra', 'el SOAT pasaría de su prima (S/ 180.00): le quedan S/ 180.00 por pagar');
select pg_temp.pagar('soat', 'a1', 'SOAT', 100, 'PEN', false);
select test.debe_fallar($$ select pg_temp.pagar('soat', 'x', 'SOAT', 81.01, 'PEN', true) $$,
  'lo ya pagado cuenta, con S/ 1 de margen', 'le quedan S/ 80.00 por pagar');
select pg_temp.pagar('soat', 'a2', 'SOAT', 81, 'PEN', true);
select test.afirmar(pg_temp.pagado('soat') = 181, 'con S/ 1 de margen, entra');

-- ============================================ 2. Ya pagada
select test.debe_fallar($$ select pg_temp.pagar('soat', 'x', 'SOAT', 1, 'PEN', false) $$, 'la póliza pagada no recibe otro pago', 'El SOAT ya está pagado');
select test.debe_fallar($$ select pg_temp.pagar('soat', 'x', 'SOAT', 50, 'USD', false) $$, 'ni en la otra moneda', 'El SOAT ya está pagado');
-- El mismo envío repetido sigue devolviendo su id, aunque ya esté pagada.
select test.afirmar(pg_temp.pagar('soat', 'a2', 'SOAT', 81, 'PEN', true) = pg_temp.id('a2') and pg_temp.pagado('soat') = 181,
  'el envío repetido devuelve su id y no duplica');

-- ============================================ 3. Anular el de antes
-- Pagada toda la prima sin marcarla «queda pagada»: dice eso, no «le quedan S/ 0.00».
select pg_temp.pagar('seguro', 'b0', 'SEGURO', 1000, 'PEN', false);
select test.debe_fallar($$ select pg_temp.pagar('seguro', 'x', 'SEGURO', 100, 'PEN', true) $$,
  'pagada toda la prima, no ofrece pagar cero', 'El seguro ya tiene pagada toda su prima (S/ 1,000.00)');
select pg_temp.pagar('seguro', 'b9', 'SEGURO', 1, 'PEN', false);
select test.debe_fallar($$ select pg_temp.pagar('seguro', 'x', 'SEGURO', 1, 'PEN', false) $$,
  'el margen es uno por póliza, no uno por pago', 'El seguro ya tiene pagada toda su prima (S/ 1,000.00)');
select public.activos_anular_pago(pg_temp.id('b9'), 'Se pagará en dos partes');
select public.activos_anular_pago(pg_temp.id('b0'), 'Se pagará en dos partes');
select pg_temp.pagar('seguro', 'b1', 'SEGURO', 400, 'PEN', false);
select pg_temp.pagar('seguro', 'b2', 'SEGURO', 600, 'PEN', true);
select test.debe_fallar($$ select public.activos_anular_pago(pg_temp.id('b1'), 'El voucher rebotó') $$,
  'el pago a cuenta no se anula mientras esté el que dejó pagado el seguro contando con él',
  'El pago de S/ 600.00 del ' || to_char(pg_temp.hoy(), 'DD/MM/YYYY') || ' dejó pagado el seguro contando este: anula primero ese');
select test.afirmar(pg_temp.pagado('seguro') = 1000, 'el rechazo no toca los pagos');
select public.activos_anular_pago(pg_temp.id('b2'), 'Se registró contando uno que rebotó');
select public.activos_anular_pago(pg_temp.id('b1'), 'El voucher rebotó');
select test.afirmar(pg_temp.pagado('seguro') = 0, 'en ese orden, los dos se anulan');
select test.debe_fallar($$ select public.activos_anular_pago(pg_temp.id('b1'), 'El voucher rebotó') $$, 'el pago ya anulado lo dice', 'ya está anulado');

-- La prima en dólares pagada en soles: no se compara, y el que la deja pagada la cierra.
select pg_temp.pagar('usd', 'c1', 'SEGURO', 900, 'PEN', false);
select pg_temp.pagar('usd', 'c2', 'SEGURO', 260, 'USD', true);
select test.debe_fallar($$ select public.activos_anular_pago(pg_temp.id('c1'), 'El voucher rebotó') $$,
  'también si el de antes fue en otra moneda', 'El pago de US$ 260.00');

-- ============================================ 4. Sin prima anotada
select pg_temp.pagar('sin', 'd1', 'SEGURO', 5000, 'PEN', false);
select pg_temp.pagar('sin', 'd2', 'SEGURO', 5000, 'PEN', false);
select test.afirmar(pg_temp.pagado('sin') = 10000, 'sin prima no hay contra qué comparar: entran las cuotas');
select public.activos_anular_pago(pg_temp.id('d1'), 'Se registró dos veces');
reset role;

-- ============================================ 5. Dos sesiones a la vez
-- Como en el check 640: la póliza se bloquea antes de mirar sus pagos.
select test.afirmar(
  (select position('from public.activo_polizas' in prosrc) between 1 and position('select * into v_pago' in prosrc)
     from pg_proc where oid = 'public.activos_anular_pago(uuid, text)'::regprocedure),
  'anular un pago bloquea primero la póliza');
select test.afirmar(
  (select prosrc ~ 'from public\.activo_polizas where id = p_poliza and activo_id = p_activo for update'
     from pg_proc where oid = 'public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean, uuid, numeric)'::regprocedure),
  'pagar una póliza también la bloquea');

rollback;
