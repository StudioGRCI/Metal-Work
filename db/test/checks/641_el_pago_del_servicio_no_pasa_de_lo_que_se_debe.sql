-- El pago de una orden de servicio cuadra con la orden (migración
-- 20270104100000; supervisión del 2026-12-23, punto 04).
--
-- Con las cuentas de Tesorería, Logística y Contabilidad y `set local role
-- authenticated`:
--   1. El pago al proveedor no pasa de lo que le toca (con S/ 1 de margen por el
--      redondeo de la detracción y de la factura). Pagar menos y darla por pagada
--      sigue valiendo: es un descuento (check 423).
--   2. Logística no anula una orden que Tesorería ya pagó en parte: primero
--      Tesorería anula el pago, cuando el proveedor lo devuelve.
--   3. La detracción no cambia después de depositada, ni la de una orden ya
--      pagada, ni cuando el proveedor ya cobró a cuenta más de lo que le tocaría;
--      el código interno y el motivo sí se corrigen.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GER', 'CONTABILIDAD:CON', 'TESORERIA:TES'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.641@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 641', lower(replace(v, ':', '.')) || '.641@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000641' || d, 'Proveedor de prueba 641', 'Av. Argentina 641, Lima', '999 641 641' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000641' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['tope', 'usd', 'desc', 'anu', 'det', 'pag', 'libre', 'sincambio', 'cta', 'usdc', 'usdn',
                           't1', 't2', 't3', 'u1', 'u2', 'd1', 'n1', 'n2', 'x1', 'x2', 'g1', 's1', 'c1', 'c2', 'c3', 'e1', 'f1', 'f2', 'l1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  -- Todas aprobadas, como dueño de la tabla: S/ 1,000 (S/ 1,180 con IGV); con
  -- detracción del 12 % son S/ 142 a depositar y S/ 1,038 al proveedor.
  insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, monto_pen, moneda, codigo_interno,
                                       aprobacion, aprobado_por, aprobado_en, creado_por,
                                       detraccion_afecta, detraccion_codigo, detraccion_porcentaje, detraccion_minimo, detraccion_motivo)
  select current_setting('prueba.' || x.clave)::uuid, 'QA-OS-641-' || x.clave, current_setting('prueba.proveedor')::uuid, 'Proveedor de prueba 641',
         'Servicio de prueba del check 641', 1000, x.pen, x.moneda, 'QA641-OS', 'APROBADA', current_setting('prueba.gerente')::uuid, now(),
         current_setting('prueba.comprador')::uuid, x.afecta, case when x.afecta then '020' end, case when x.afecta then 12 end,
         case when x.afecta then 700 end, case when not x.afecta then 'No llega al mínimo de la detracción' end
    from (values ('tope', 'PEN', 1000, true), ('usd', 'USD', 3750, true), ('desc', 'PEN', 1000, false), ('anu', 'PEN', 1000, true),
                 ('det', 'PEN', 1000, true), ('pag', 'PEN', 1000, false), ('libre', 'PEN', 1000, true),
                 ('sincambio', 'USD', null, true), ('cta', 'PEN', 1000, false), ('usdc', 'USD', 3750, false),
                 ('usdn', 'USD', null, false)) x(clave, moneda, pen, afecta);
end $$;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);
select set_config('prueba.caja_usd', test.crear_caja('USD')::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.pagar(p_os text, p_pago text, p_monto numeric, p_cancela boolean, p_destino text) returns uuid
language plpgsql as $$
declare
  v_ruta text := pg_temp.id(p_os) || '/' || gen_random_uuid() || '.pdf';
  v_caja uuid := case when p_os in ('usd', 'usdc', 'usdn', 'sincambio') and p_destino = 'PROVEEDOR' then pg_temp.id('caja_usd') else pg_temp.id('caja') end;
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('pagos-servicio', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return public.registrar_pago_servicio(pg_temp.id(p_pago), pg_temp.id(p_os), current_setting('prueba.hoy')::date, p_monto, p_cancela,
    'OP-641-' || p_pago, null, v_ruta, v_caja, null, p_destino);
end $$;
create or replace function pg_temp.egresos() returns numeric language sql as $$
  select coalesce(sum(case when tipo = 'EGRESO' then monto else -monto end), 0) from public.movimientos_caja
   where caja_id = pg_temp.id('caja') and anulado_en is null;
$$;

-- ============================================ 1. El tope
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar('tope', 't1', 10380, false, 'PROVEEDOR') $$,
  'un cero de más no entra', 'pasaría de lo que va al proveedor (S/ 1,038.00): le quedan S/ 1,038.00 por pagar');
select test.debe_fallar($$ select pg_temp.pagar('tope', 't1', 1180, false, 'PROVEEDOR') $$,
  'el total con IGV tampoco: S/ 142 van a su cuenta de detracciones', 'le quedan S/ 1,038.00 por pagar');
select pg_temp.pagar('tope', 't1', 1000, false, 'PROVEEDOR');
select test.debe_fallar($$ select pg_temp.pagar('tope', 't2', 40, false, 'PROVEEDOR') $$,
  'lo ya pagado cuenta', 'le quedan S/ 38.00 por pagar');
select test.debe_fallar($$ select pg_temp.pagar('tope', 't2', 39.01, false, 'PROVEEDOR') $$,
  'el margen es de S/ 1 justo', 'le quedan S/ 38.00 por pagar');
select pg_temp.pagar('tope', 't2', 39, false, 'PROVEEDOR');
select test.afirmar(pg_temp.egresos() = 1039, 'con S/ 1 de margen por el redondeo, entra');
select test.debe_fallar($$ select pg_temp.pagar('tope', 't3', 38, false, 'PROVEEDOR') $$,
  'pagado todo lo del proveedor, no ofrece pagar cero', 'ya se le pagó todo lo que le toca');
select test.debe_fallar($$ select pg_temp.pagar('tope', 't3', 1, false, 'PROVEEDOR') $$,
  'el margen es uno por orden, no uno por pago', 'ya se le pagó todo lo que le toca');
select pg_temp.pagar('tope', 't3', 142, true, 'DETRACCION');
select test.afirmar((select cancelada and saldo_proveedor = 0 and saldo_detraccion = 0 from public.saldos_de_servicios(array[pg_temp.id('tope')])),
  'la detracción no cuenta para el tope del proveedor');
-- En dólares: US$ 1,180 con IGV, US$ 141.60 de detracción (S/ 531 a 3.75) y US$ 1,038.40 al proveedor.
select test.debe_fallar($$ select pg_temp.pagar('usd', 'u1', 1180, false, 'PROVEEDOR') $$,
  'en dólares el tope va en dólares', 'le quedan US$ 1,038.40 por pagar');
select pg_temp.pagar('usd', 'u1', 1038.40, false, 'PROVEEDOR');
-- Sin su tipo de cambio, el saldo cuenta la detracción como si fuera del proveedor: no se paga,
-- ni a cuenta, y se dice de qué día falta.
select test.debe_fallar(format($$ select pg_temp.pagar('sincambio', 's1', %s, %L, %L) $$, x.monto, x.cancela, x.destino),
  'en dólares y sin tipo de cambio no se paga: ' || x.destino || ' ' || x.monto,
  'todavía no tiene el tipo de cambio del ' || to_char(current_setting('prueba.hoy')::date, 'DD/MM/YYYY') || ', con que se calcula su detracción: no se paga hasta que lo registren')
  from (values (1180, true, 'PROVEEDOR'), (100, false, 'PROVEEDOR'), (500, false, 'DETRACCION')) x(monto, cancela, destino);
-- Pagar menos y darla por pagada es un descuento: sigue entrando.
select pg_temp.pagar('desc', 'd1', 900, true, 'PROVEEDOR');
select test.afirmar((select cancelada from public.saldos_de_servicios(array[pg_temp.id('desc')])), 'S/ 900 de S/ 1,180 con «Sí, queda pagada» sigue valiendo');

-- ============================================ 2. La orden con pagos no se anula
select pg_temp.pagar('anu', 'n1', 500, false, 'PROVEEDOR');
select pg_temp.pagar('anu', 'n2', 142, false, 'DETRACCION');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.avanzar_orden_servicio(pg_temp.id('anu'), 'ANULADA', 'El proveedor no se presentó a trabajar') $$,
  'Logística no anula la orden que Tesorería ya pagó en parte', 'Tesorería ya pagó una parte de la orden de servicio QA-OS-641-anu');
select test.afirmar((select estado = 'EMITIDA' from public.ordenes_servicio where id = pg_temp.id('anu')), 'la orden sigue vigente');
-- La que no tiene pagos se anula como siempre.
select public.avanzar_orden_servicio(pg_temp.id('libre'), 'ANULADA', 'El proveedor no se presentó a trabajar');
reset role;
select test.afirmar((select estado = 'ANULADA' from public.ordenes_servicio where id = pg_temp.id('libre')), 'sin pagos, la orden se anula');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar('libre', 'l1', 1038, false, 'PROVEEDOR') $$,
  'la anulada no se paga, y dice que está anulada', 'QA-OS-641-libre está anulada: no se paga');
select test.afirmar(exists (select 1 from public.servicios_por_pagar() s where s.id = pg_temp.id('anu')), 'Tesorería la sigue viendo, con dónde anular sus pagos');
select public.anular_pago_servicio(pg_temp.id('n1'), 'El proveedor devolvió el adelanto');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.avanzar_orden_servicio(pg_temp.id('anu'), 'ANULADA', 'El proveedor no se presentó a trabajar') $$,
  'con la detracción todavía depositada tampoco', 'Tesorería ya pagó una parte');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_servicio(pg_temp.id('n2'), 'SUNAT devolvió la detracción');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('anu'), 'ANULADA', 'El proveedor no se presentó a trabajar');
select test.afirmar((select estado = 'ANULADA' from public.ordenes_servicio where id = pg_temp.id('anu')), 'anulados los dos pagos, Logística la anula');
reset role;

-- ============================================ 3. La detracción depositada no cambia
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('det', 'x1', 500, false, 'PROVEEDOR');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
-- Con un pago a cuenta al proveedor y sin depositarla, Contabilidad todavía la corrige.
select public.corregir_orden_servicio(pg_temp.id('det'), null, '037', null);
select public.corregir_orden_servicio(pg_temp.id('det'), null, '020', null);
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('det', 'x2', 142, false, 'DETRACCION');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('det'), null, 'NO_SUJETA', 'El proveedor está en el RUS') $$,
  'depositada la detracción, la orden no pasa a «no sujeta»', 'ya tiene depositada su detracción o ya está pagada');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('det'), null, '027', null) $$,
  'ni cambia de tipo', 'Tesorería tiene que anular ese pago antes de corregirla');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select al_proveedor = 1038 and saldo_proveedor = 538 from public.saldos_de_servicios(array[pg_temp.id('det')])),
  'al proveedor le siguen faltando S/ 538, no S/ 680');
reset role;
select test.afirmar((select detraccion_afecta and detraccion_codigo = '020' and detraccion_monto = 142 from public.ordenes_servicio where id = pg_temp.id('det')),
  'la orden conserva su detracción');
-- Lo que Logística sí corrige con la detracción depositada: el código interno, mandando la misma detracción.
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('det'), 'QA641-OTRO', '020', null);
select test.afirmar((select codigo_interno = 'QA641-OTRO' from public.ordenes_servicio where id = pg_temp.id('det')), 'el código interno se corrige igual');
reset role;
-- Y la orden pagada entera que nadie marcó afecta: no se marca después sin anular el pago.
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('pag', 'g1', 1180, true, 'PROVEEDOR');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('pag'), null, '020', null) $$,
  'la orden ya pagada no se vuelve afecta', 'ya tiene depositada su detracción o ya está pagada');
select public.corregir_orden_servicio(pg_temp.id('pag'), null, 'NO_SUJETA', 'El proveedor está en el RUS, dice su factura');
reset role;
select test.afirmar((select detraccion_motivo = 'El proveedor está en el RUS, dice su factura' from public.ordenes_servicio where id = pg_temp.id('pag')),
  'el motivo de la «no sujeta» sí se corrige');

-- El proveedor que ya cobró el total «a cuenta»: marcarla afecta después haría depositar S/ 142 de más.
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('cta', 'c1', 1039, false, 'PROVEEDOR');
select pg_temp.pagar('usdc', 'e1', 1180, false, 'PROVEEDOR');
-- La «no sujeta» sí se paga sin tipo de cambio: no hay detracción que calcular.
select pg_temp.pagar('usdn', 'f1', 1000, false, 'PROVEEDOR');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
-- Con S/ 1,039 cobrados entra: le tocarían S/ 1,038, y S/ 1 es el margen del redondeo. Y se puede volver atrás.
select public.corregir_orden_servicio(pg_temp.id('cta'), null, '020', null);
select public.corregir_orden_servicio(pg_temp.id('cta'), null, 'NO_SUJETA', 'El proveedor está en el RUS');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('cta', 'c2', 141, false, 'PROVEEDOR');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('cta'), null, '020', null) $$,
  'cobrado el total a cuenta, no se vuelve afecta', 'al proveedor le tocarían S/ 1,038.00 por la QA-OS-641-cta, y Tesorería ya le pagó S/ 1,180.00');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('usdc'), null, '020', null) $$,
  'en dólares, la cuenta va en dólares', 'le tocarían US$ 1,038.40 por la QA-OS-641-usdc, y Tesorería ya le pagó US$ 1,180.00: US$ 141.60 de más. Cuando el proveedor los devuelva');
-- Sin tipo de cambio el monto de la detracción está vacío: con lo que cabe se marca afecta y se vuelve atrás.
select public.corregir_orden_servicio(pg_temp.id('usdn'), null, '020', null);
select test.afirmar((select detraccion_afecta and detraccion_monto is null from public.ordenes_servicio where id = pg_temp.id('usdn')), 'con US$ 1,000 pagados cabe');
select public.corregir_orden_servicio(pg_temp.id('usdn'), null, 'NO_SUJETA', 'El proveedor está en el RUS');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select pg_temp.pagar('usdn', 'f2', 180, false, 'PROVEEDOR');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('usdn'), null, '020', null) $$,
  'cobrado el total, sin tipo de cambio tampoco se vuelve afecta',
  'Tesorería ya le pagó US$ 1,180.00 al proveedor de la QA-OS-641-usdn, y sin el tipo de cambio del ' || to_char(current_setting('prueba.hoy')::date, 'DD/MM/YYYY') || ' no se sabe cuánto va a la detracción');
select public.corregir_orden_servicio(pg_temp.id('cta'), null, 'NO_SUJETA', 'El proveedor está en el RUS, dice su factura');
reset role;
select test.afirmar((select not detraccion_afecta and detraccion_codigo is null from public.ordenes_servicio where id = pg_temp.id('cta')),
  'y la orden queda como estaba');
-- Anulado el pago de más, Contabilidad la corrige.
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_servicio(pg_temp.id('c2'), 'El proveedor devolvió la detracción');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('cta'), null, '020', null);
reset role;
select test.afirmar((select detraccion_afecta and detraccion_monto = 142 from public.ordenes_servicio where id = pg_temp.id('cta')),
  'sin ese pago, sí');

rollback;
