-- Anular un cobro no deja la factura «cobrada» con plata pendiente (migración
-- 20270104100000; supervisión del 2026-12-23, punto 04).
--
-- Una factura se cobra en partes y el último cobro la deja cobrada contando los
-- de antes. Si se anula uno de los de antes, la factura seguía «cobrada» con
-- saldo cero, y la base ya no dejaba cobrar lo que faltaba. Desde ahora se anula
-- primero el que la dejó cobrada, como en las órdenes de servicio (check 423).
--
-- Con la cuenta de Tesorería y `set local role authenticated`:
--   1. La factura cobrada en dos partes, la segunda completa el total.
--   2. La factura que Tesorería da por cobrada con menos del total.
--   3. Las cuentas a cuenta sin ninguno que la cancele se anulan como siempre.
--   4. La factura se bloquea antes de mirar sus cobros.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA640', 'Taller prueba 640') on conflict (codigo) do nothing;
select set_config('prueba.sede', (select id::text from public.sedes where codigo = 'QA640'), true);
select set_config('prueba.teso', test.crear_usuario('Tea', 'Tesoro', 'tesoreria640@demo.pe', 'TESORERIA', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.conta', test.crear_usuario('Coni', 'Contable', 'contabilidad640@demo.pe', 'CONTABILIDAD', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.admin', test.crear_usuario('Ada', 'Admin', 'admin640@demo.pe', 'ADMIN', current_setting('prueba.sede')::uuid)::text, true);
select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);

-- Tres facturas en soles de una cotización aprobada, como dueño de las tablas.
do $$
declare v_cli uuid; v_cot uuid := gen_random_uuid(); v text; n integer := 0;
begin
  foreach v in array array['f1', 'f2', 'f3', 'a1', 'a2', 'a3', 'b1', 'b2', 'c1', 'c2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.clientes (tipo_documento, numero_documento, razon_social, direccion_fiscal, distrito)
  select 'RUC', '2099064000' || d, 'QA CLIENTE 640', 'Av. de Prueba 640', 'Trujillo' from generate_series(0, 9) d
   where public.ruc_es_valido('2099064000' || d) limit 1
  returning id into v_cli;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, nombre_archivo, ruta_storage, mime_type,
                                       tamano_bytes, registrado_por, monto_venta, moneda)
  values (v_cot, 'QA-640-1', v_cli, (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1),
          'POR_REVISAR', 'qa-640-1.pdf', 'cot/' || v_cot || '/qa-640-1.pdf', 'application/pdf', 120, current_setting('prueba.conta')::uuid,
          30000, 'PEN');
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  perform test.como_usuario(current_setting('prueba.conta')::uuid);
  foreach v in array array['f1', 'f2', 'f3'] loop
    n := n + 1;
    insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                       fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
    values (current_setting('prueba.' || v)::uuid, 'QA640-V', v_cot, 'QA-640-1', 'QA CLIENTE 640', 'E640-' || n,
            current_setting('prueba.hoy')::date - 10, current_setting('prueba.hoy')::date, 'PEN', 1000, 'fv/qa-640-' || n || '.pdf',
            'qa-640.pdf', 120, current_setting('prueba.conta')::uuid);
  end loop;
end $$;

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.cobrar(p_factura text, p_cobro text, p_monto numeric, p_cancela boolean) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_factura) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('cobros-venta', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return public.registrar_cobro_factura(pg_temp.id(p_cobro), pg_temp.id(p_factura), current_setting('prueba.hoy')::date, p_monto, p_cancela,
    'OP-640-' || p_cobro, v_ruta, pg_temp.id('caja'), null);
end $$;
create or replace function pg_temp.factura(p_clave text) returns public.v_facturas_venta language sql as $$
  select * from public.v_facturas_venta where id = pg_temp.id(p_clave);
$$;
create or replace function pg_temp.ingresos() returns numeric language sql as $$
  select coalesce(sum(case when tipo = 'INGRESO' then monto else -monto end), 0) from public.movimientos_caja
   where caja_id = pg_temp.id('caja') and anulado_en is null;
$$;

select test.como_usuario(pg_temp.id('teso'));
set local role authenticated;

-- ============================================ 1. El segundo cobro completa el total
select pg_temp.cobrar('f1', 'a1', 300, false);
select pg_temp.cobrar('f1', 'a2', 700, false);
select test.afirmar((select cancelada and saldo = 0 from pg_temp.factura('f1')), 'S/ 300 y S/ 700: la factura de S/ 1,000 queda cobrada');
select test.debe_fallar($$ select public.anular_cobro_factura(pg_temp.id('a1'), 'El voucher rebotó en el banco') $$,
  'el cobro a cuenta no se anula mientras esté el que dejó cobrada la factura contando con él',
  'El cobro de S/ 700.00 del ' || to_char(current_setting('prueba.hoy')::date, 'DD/MM/YYYY') || ' canceló la factura contando este: anula primero ese');
select test.afirmar((select cobrado = 1000 and cancelada from pg_temp.factura('f1')) and pg_temp.ingresos() = 1000,
  'el rechazo no toca ni la factura ni la caja');
-- El camino que dice el mensaje: primero el que la dejó cobrada, después el que estaba mal.
select public.anular_cobro_factura(pg_temp.id('a2'), 'Se registró contando un cobro que rebotó');
select test.afirmar((select saldo = 700 and not cancelada from pg_temp.factura('f1')), 'anulado el que la dejó cobrada, faltan S/ 700');
select public.anular_cobro_factura(pg_temp.id('a1'), 'El voucher rebotó en el banco');
select test.afirmar((select saldo = 1000 and not cancelada from pg_temp.factura('f1')) and pg_temp.ingresos() = 0,
  'anulado también el otro, la factura vuelve entera a Por cobrar y la caja queda en cero');
select pg_temp.cobrar('f1', 'a3', 700, false);
select test.afirmar((select saldo = 300 and not cancelada from pg_temp.factura('f1')), 'y lo que de verdad entró se vuelve a registrar: faltan S/ 300');
-- El anulado se puede volver a mandar anular sin error (la respuesta se perdió).
select test.afirmar(public.anular_cobro_factura(pg_temp.id('a1'), 'El voucher rebotó en el banco') = pg_temp.id('a1'), 'anular dos veces el mismo cobro no falla');

-- ============================================ 2. Dada por cobrada con menos del total
select pg_temp.cobrar('f2', 'b1', 400, false);
select pg_temp.cobrar('f2', 'b2', 550, true);
select test.afirmar((select cancelada and saldo = 0 and cobrado = 950 from pg_temp.factura('f2')), 'S/ 950 de S/ 1,000 con «Sí, queda cobrada»: el cliente retuvo S/ 50');
select test.debe_fallar($$ select public.anular_cobro_factura(pg_temp.id('b1'), 'Era de otro cliente, se equivocó') $$,
  'tampoco se anula el de antes si la factura se dio por cobrada con menos', 'anula primero ese');
select public.anular_cobro_factura(pg_temp.id('b2'), 'Se dio por cobrada antes de tiempo');
select test.afirmar((select saldo = 600 and not cancelada from pg_temp.factura('f2')), 'anulado el que la dio por cobrada, faltan S/ 600');

-- ============================================ 3. Cobros a cuenta, sin ninguno que la cancele
select pg_temp.cobrar('f3', 'c1', 200, false);
select pg_temp.cobrar('f3', 'c2', 300, false);
select public.anular_cobro_factura(pg_temp.id('c1'), 'Se registró dos veces el mismo');
select test.afirmar((select saldo = 700 and not cancelada from pg_temp.factura('f3')), 'un cobro a cuenta de una factura que sigue por cobrar se anula solo');
reset role;

-- ============================================ 4. Dos sesiones a la vez
-- Un check no puede abrir otra sesión; se probó a mano con dos (PR del punto 04).
-- Aquí se cuida que la factura se bloquee antes de leer el cobro: sin eso, el
-- cobro que completa el total entra mientras se anula el de antes.
select test.afirmar(
  (select position('from public.facturas_venta' in prosrc) between 1 and position('select * into v_cobro' in prosrc)
     from pg_proc where oid = 'public.anular_cobro_factura(uuid, text)'::regprocedure),
  'anular un cobro bloquea primero la factura');

rollback;
