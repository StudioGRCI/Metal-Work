-- La unidad cambia de cliente con aviso a todas las áreas (migración
-- 20261226100000; entrega 3 del plan «Crear las OT dentro del sistema»).
--
--   * Administración usa «Cambiar de cliente»: la OT conserva su número y su
--     código; cambian el cliente, la cotización y la fecha de entrega, con motivo.
--   * La venta del cliente que pierde la unidad sigue viva: no cuenta como
--     salida, y Administración le carga su nueva OT.
--   * Cada puesto que trabaja la unidad recibe el aviso con el texto del cambio;
--     el que no trabaja la unidad (Logística, Portería) no.
--   * Cada puesto marca «Enterado» una vez; Administración ve quién falta y se
--     entera cuando se alinearon todos.
--   * Ventas no lo puede hacer; con liberación no se cambia; con la unidad ya
--     facturada tampoco, hasta que Contabilidad anula esa factura (DKS,
--     18/12/2026); con la unidad en otra OT viva tampoco; el trámite que ya
--     estaba se queda con el primer cliente; las tablas no se escriben por la API.
--   * Una OT anulada antes en la misma unidad no traba el cambio.
--   * El mismo envío repetido (la respuesta se perdió) no cambia dos veces.
--   * De Ventas se alinean los vendedores de las dos ventas, no todos.
--   * Si la unidad vuelve a cambiar, el aviso viejo ya no pide «Enterado».
-- Cada paso con la cuenta del puesto y `set local role authenticated`. Termina
-- en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000576', 'PRUEBAS 576 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA576', 'Taller prueba 576') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA576' \gset
select test.crear_usuario('Gema', 'Gerente', 'gerente576@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vico', 'Ventas', 'ventas576@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina576@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Alfo', 'Almacén', 'almacen576@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Rita', 'Requerimientos', 'rq576@demo.pe', 'REQUERIMIENTOS', :'sede_id') as rq_id \gset
select test.crear_usuario('Tita', 'Trámites', 'tra576@demo.pe', 'TRAMITADOR', :'sede_id') as tra_id \gset
select test.crear_usuario('Pepe', 'Producción', 'sup576@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset
select test.crear_usuario('Lalo', 'Logística', 'log576@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select test.crear_usuario('Pora', 'Portería', 'por576@demo.pe', 'PORTERO', :'sede_id') as por_id \gset
select test.crear_usuario('Vera', 'Otra venta', 'otraventa576@demo.pe', 'VENDEDOR', :'sede_id') as otra_venta_id \gset
select test.crear_usuario('Coni', 'Contabilidad', 'conta576@demo.pe', 'CONTABILIDAD', :'sede_id') as conta_id \gset
-- El supervisor es de Producción (lo pone quien gestiona cuentas; aquí, por debajo).
set local session_replication_role = replica;
update public.usuarios set area_id = (select id from public.areas where codigo = 'PRD') where id = :'sup_id';
set local session_replication_role = origin;

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000576', 'QA PRIMER COMPRADOR 576');
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990001576', 'QA COMPRADOR CON PRISA 576');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.almacen', :'almacen_id', true),
       set_config('prueba.rq', :'rq_id', true), set_config('prueba.tra', :'tra_id', true),
       set_config('prueba.sup', :'sup_id', true), set_config('prueba.log', :'log_id', true),
       set_config('prueba.por', :'por_id', true), set_config('prueba.otra_venta', :'otra_venta_id', true),
       set_config('prueba.conta', :'conta_id', true),
       set_config('prueba.cliente_a', (select id::text from public.clientes where numero_documento = '20990000576'), true),
       set_config('prueba.cliente_b', (select id::text from public.clientes where numero_documento = '20990001576'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.cot_a', gen_random_uuid()::text, true),
       set_config('prueba.cot_b', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true),
       set_config('prueba.ot_nueva', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

create function pg_temp.cargar(p_cot text, p_ot text, p_codigo text, p_numero text) returns uuid
language plpgsql as $$
begin
  if not exists (select 1 from storage.objects where bucket_id = 'adjuntos-ot' and name = 'ot/' || p_ot || '/orden.pdf') then
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('adjuntos-ot', 'ot/' || p_ot || '/orden.pdf', current_setting('prueba.oficina'),
            '{"mimetype": "application/pdf", "size": 100}');
  end if;
  return public.cargar_codigo_y_ot_de_cotizacion(
    p_cot::uuid, p_ot::uuid, p_codigo, p_numero, 'SEMIRREMOLQUE',
    (now() at time zone 'America/Lima')::date + 30, 'ot/' || p_ot || '/orden.pdf', 'orden.pdf', 100);
end $$;

-- «Cambiar de cliente», como lo manda la pantalla.
create function pg_temp.cambiar(p_motivo text default 'El otro cliente la necesita antes (prueba 576)') returns uuid
language plpgsql as $$
begin
  return public.cambiar_cliente_de_la_ot(
    current_setting('prueba.ot')::uuid,
    (select actualizado_en from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid),
    current_setting('prueba.cot_b')::uuid,
    (now() at time zone 'America/Lima')::date + 10, p_motivo);
end $$;

create function pg_temp.como(p_usuario text) returns void
language plpgsql as $$
begin
  reset role;
  perform test.como_usuario(current_setting(p_usuario)::uuid);
  set local role authenticated;
end $$;

-- 1. Ventas sube las dos ventas, Gerencia las aprueba y Administración carga la de A
do $$
begin
  perform pg_temp.como('prueba.ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (current_setting('prueba.cot_a')::uuid, 'QA-576-A', current_setting('prueba.cliente_a')::uuid,
          current_setting('prueba.carroceria')::uuid, 'cot.pdf', 'cot/' || current_setting('prueba.cot_a') || '/cot.pdf',
          'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1),
         (current_setting('prueba.cot_b')::uuid, 'QA-576-B', current_setting('prueba.cliente_b')::uuid,
          current_setting('prueba.carroceria')::uuid, 'cot.pdf', 'cot/' || current_setting('prueba.cot_b') || '/cot.pdf',
          'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9500, 'PEN', 1);
  perform pg_temp.como('prueba.gerente');
  update public.cotizaciones_pdf set estado = 'APROBADA'
   where id in (current_setting('prueba.cot_a')::uuid, current_setting('prueba.cot_b')::uuid);
  perform pg_temp.como('prueba.oficina');
  perform pg_temp.cargar(current_setting('prueba.cot_a'), current_setting('prueba.ot'), 'QA-576 A', '57601');
  reset role;
  raise notice '  ok · la OT 57601 de QA PRIMER COMPRADOR 576 está en el taller';
end $$;

-- 2. Ventas no cambia el cliente; con liberación, tampoco Administración
do $$
begin
  perform pg_temp.como('prueba.ventas');
  perform test.debe_fallar('select pg_temp.cambiar()', 'Ventas no cambia el cliente de la OT', 'ordenes.editar');
  reset role;

  -- La venta de antes ya facturó la unidad (un adelanto): traba hasta que
  -- Contabilidad la anule (DKS, 18/12/2026). Se mira más abajo.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes)
  values ('00000000-0000-4000-8000-000000000576', 'QA-576 A', current_setting('prueba.cot_a')::uuid, 'QA-576-A',
          'QA PRIMER COMPRADOR 576', 'F001-576', current_date, current_date + 30, 'PEN', 9000, 'f/576.pdf', 'f.pdf', 100);
  insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  values ('00000000-0000-4000-8000-000000000576', 1, 1, 'QA-576 A', 9000);
  -- Y la unidad tuvo antes otra OT, que se anuló: la que avanza es esta.
  insert into public.ordenes_trabajo
  select (jsonb_populate_record(null::public.ordenes_trabajo, to_jsonb(o) || jsonb_build_object(
           'id', gen_random_uuid(), 'numero', '57600-' || extract(year from now())::int, 'estado', 'ANULADA',
           'motivo_anulacion', 'OT de prueba anulada (576)', 'cotizacion_pdf_id', null))).*
    from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform test.afirmar((select count(*) from public.ordenes_trabajo
                         where unidad_id = (select unidad_id from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid)) = 2,
    'La unidad tiene la OT anulada de antes y la que avanza');

  -- La factura de la unidad traba: la ventana lo dice y la base no deja.
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid) like '%facturada a su cliente de ahora (F001-576). Contabilidad anula primero%',
    'La ventana sabe antes de escribir que la factura de la unidad traba el cambio');
  perform test.debe_fallar('select pg_temp.cambiar()', 'Con la unidad facturada no se cambia', 'Contabilidad anula primero');
  reset role;
  -- Contabilidad la anula con su cuenta, y la traba se va.
  perform pg_temp.como('prueba.conta');
  perform public.anular_factura_venta('00000000-0000-4000-8000-000000000576', 'Se anula para pasar la unidad a otro cliente (prueba 576)');
  reset role;
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid) is null,
    'Con la factura anulada por Contabilidad, ya no traba');
  reset role;
  -- Una venta de dos unidades: la factura solo de la otra unidad no traba esta;
  -- la de toda la venta sí, y avisa que anularla deja sin factura a la otra.
  perform set_config('session_replication_role', 'replica', true);
  update public.cotizaciones_pdf set cantidad_unidades = 2 where id = current_setting('prueba.cot_a')::uuid;
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes)
  values ('00000000-0000-4000-8000-0000000a0576', 'QA-576 A', current_setting('prueba.cot_a')::uuid, 'QA-576-A',
          'QA PRIMER COMPRADOR 576', 'F001-577', current_date, current_date + 30, 'PEN', 100, 'f/a2.pdf', 'f.pdf', 100);
  insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  values ('00000000-0000-4000-8000-0000000a0576', 2, 2, 'QA-576 A', 100);
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid) is null,
    'La factura solo de la otra unidad de la venta no traba esta');
  reset role;
  perform set_config('session_replication_role', 'replica', true);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes)
  values ('00000000-0000-4000-8000-0000000b0576', 'QA-576 A', current_setting('prueba.cot_a')::uuid, 'QA-576-A',
          'QA PRIMER COMPRADOR 576', 'F001-578', current_date, current_date + 30, 'PEN', 200, 'f/at.pdf', 'f.pdf', 100);
  insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  values ('00000000-0000-4000-8000-0000000b0576', 1, 2, 'QA-576 A', 100), ('00000000-0000-4000-8000-0000000b0576', 2, 2, 'QA-576 A', 100);
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid)
                         like '%(F001-578). Contabilidad anula primero esa factura (si Tesorería ya registró su cobro, Tesorería lo anula antes)%deja sin factura también a las otras.',
    'La factura de toda la venta traba, y dice que anularla deja sin factura a la otra unidad');
  reset role;
  -- Se deja como estaba: una sola unidad y sin esas dos facturas.
  perform set_config('session_replication_role', 'replica', true);
  delete from public.facturas_venta_unidades where factura_id in ('00000000-0000-4000-8000-0000000a0576', '00000000-0000-4000-8000-0000000b0576');
  delete from public.facturas_venta where id in ('00000000-0000-4000-8000-0000000a0576', '00000000-0000-4000-8000-0000000b0576');
  update public.cotizaciones_pdf set cantidad_unidades = 1 where id = current_setting('prueba.cot_a')::uuid;
  perform set_config('session_replication_role', 'origin', true);

  -- El trámite de la unidad a nombre del primer cliente no traba: se queda con
  -- él (su cliente está congelado, 20261126997100). Se mira en el paso 3.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.tramites (id, numero, tipo_id, tipo_nombre, ambito, entidad, asunto, unidad_id, cliente_id, orden_id,
                               origen, registrado_por)
  select '00000000-0000-4000-8000-000000000576', 'QA-576-T', (select id from public.tramite_tipos order by id limit 1),
         'Placas de prueba', 'UNIDAD', 'SUNARP', 'Trámite de prueba 576', o.unidad_id, o.cliente_id, o.id,
         'MANUAL', current_setting('prueba.tra')::uuid
    from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid) is null,
    'El trámite a nombre del primer cliente no traba el cambio');
  reset role;

  -- La unidad en otra OT viva (una garantía en borrador): el cliente cambiaría
  -- para las dos. La ventana lo dice al abrirse y la base no deja.
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'BORRADOR' where numero = '57600-' || extract(year from now())::int;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.traba_del_cambio_de_cliente(current_setting('prueba.ot')::uuid) like '%también está en la OT 57600-%',
    'La ventana sabe antes de escribir que la unidad está en otra OT viva');
  perform test.debe_fallar('select pg_temp.cambiar()', 'Con la unidad en otra OT viva no se cambia', 'también está en la OT');
  reset role;
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'ANULADA' where numero = '57600-' || extract(year from now())::int;
  perform set_config('session_replication_role', 'origin', true);

  -- Con la liberación de Tesorería, tampoco.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.liberaciones_tesoreria (id, orden_id)
  values ('00000000-0000-4000-8000-000000000576', current_setting('prueba.ot')::uuid);
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar('select pg_temp.cambiar()', 'Con liberación no se cambia', 'liberación o entrega');
  reset role;
  perform set_config('session_replication_role', 'replica', true);
  delete from public.liberaciones_tesoreria where id = '00000000-0000-4000-8000-000000000576';
  perform set_config('session_replication_role', 'origin', true);

  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar($q$select pg_temp.cambiar('ok')$q$, 'Sin motivo no se cambia', 'motivo');
  reset role;
  raise notice '  ok · Ventas no puede; con factura, con liberación, con la unidad en otra OT viva o sin motivo no se cambia';
end $$;

-- 3. Administración la pasa al cliente con prisa ----------------------------------
do $$
declare
  v_cambio uuid;
  o record;
begin
  perform pg_temp.como('prueba.oficina');
  v_cambio := pg_temp.cambiar();
  reset role;
  perform set_config('prueba.cambio', v_cambio::text, true);
  perform test.afirmar(v_cambio is not null, 'La función devuelve el cambio');

  select t.numero, t.cliente_id, t.cotizacion_pdf_id, t.fecha_entrega_comprometida, u.codigo_interno, u.cliente_id as cliente_unidad
    into o from public.ordenes_trabajo t join public.unidades u on u.id = t.unidad_id
   where t.id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(o.numero like '57601%' and o.codigo_interno = 'QA-576 A',
    'La OT conserva su número y su código interno');
  perform test.afirmar(o.cliente_id = current_setting('prueba.cliente_b')::uuid
    and o.cliente_unidad = current_setting('prueba.cliente_b')::uuid
    and o.cotizacion_pdf_id = current_setting('prueba.cot_b')::uuid,
    'La OT y su unidad pasan al cliente con prisa y a su venta');
  perform test.afirmar(o.fecha_entrega_comprometida = (now() at time zone 'America/Lima')::date + 10,
    'La fecha de entrega es la del cliente nuevo');
  perform test.afirmar((select la_venta_sigue from public.ot_ventas_anteriores
                         where orden_id = current_setting('prueba.ot')::uuid) is true,
    'La venta de antes queda anotada como viva');
  perform test.afirmar((select cotizacion_pdf_id = current_setting('prueba.cot_a')::uuid and anulada_en is not null
                          from public.facturas_venta where id = '00000000-0000-4000-8000-000000000576'),
    'La factura anulada se queda con la venta de antes, como evidencia');
  perform test.afirmar((select cliente_id from public.tramites where id = '00000000-0000-4000-8000-000000000576')
                         = current_setting('prueba.cliente_a')::uuid,
    'El trámite que ya estaba se queda a nombre del primer cliente');
  -- La respuesta se perdió y Administración envía lo mismo otra vez, desde la
  -- pantalla de antes del cambio: ya quedó la primera vez.
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.cambiar_cliente_de_la_ot(current_setting('prueba.ot')::uuid, now() - interval '1 minute',
      current_setting('prueba.cot_b')::uuid, (now() at time zone 'America/Lima')::date + 10,
      'El otro cliente la necesita antes (prueba 576)') = v_cambio,
    'El mismo envío repetido devuelve el mismo cambio');
  perform test.debe_fallar(format($q$select public.cambiar_cliente_de_la_ot(%L, now() - interval '1 minute', %L,
      (now() at time zone 'America/Lima')::date + 10, 'Otro motivo, desde la pantalla de antes')$q$,
      current_setting('prueba.ot'), current_setting('prueba.cot_b')),
    'Otro envío desde la pantalla de antes del cambio no pasa', 'ya cambió de cliente');
  reset role;
  perform test.afirmar((select count(*) from public.ot_cambios_de_cliente
                         where orden_id = current_setting('prueba.ot')::uuid) = 1,
    'Queda un solo cambio');
  raise notice '  ok · la OT pasó al cliente con prisa con su número y su código; la factura anulada se quedó con la venta de antes';
end $$;

-- 4. La venta de antes sigue viva y Administración le carga su nueva OT -----------
do $$
begin
  perform test.afirmar(not exists (select 1 from public.salidas_de_la_cotizacion(current_setting('prueba.cot_a')::uuid, null)),
    'El paso no cuenta como salida de la venta de antes');
  perform pg_temp.como('prueba.oficina');
  perform pg_temp.cargar(current_setting('prueba.cot_a'), current_setting('prueba.ot_nueva'), 'QA-576 N', '57602');
  reset role;
  perform test.afirmar(
    (select cotizacion_pdf_id from public.ordenes_trabajo where id = current_setting('prueba.ot_nueva')::uuid)
      = current_setting('prueba.cot_a')::uuid,
    'La venta de antes recibe su nueva OT');

  raise notice '  ok · la venta de QA PRIMER COMPRADOR 576 siguió viva y recibió su nueva OT';
end $$;

-- 5. El aviso llega a cada puesto que trabaja la unidad -----------------------------
do $$
declare
  v_cambio uuid := current_setting('prueba.cambio')::uuid;
  v text;
begin
  for v in select unnest(array['prueba.almacen', 'prueba.rq', 'prueba.tra', 'prueba.sup', 'prueba.ventas', 'prueba.gerente']) loop
    perform test.afirmar(
      (select count(*) from public.notificaciones n
        where n.usuario_id = current_setting(v)::uuid and n.origen_id = v_cambio
          and n.cuerpo like 'Administración cambió la unidad de la OT 57601% (código QA-576 A) de QA PRIMER COMPRADOR 576 a QA COMPRADOR CON PRISA 576. Motivo: El otro cliente la necesita antes (prueba 576).%'
          and n.ruta = '/avisos/cambio-de-cliente/' || v_cambio) = 1,
      'El aviso llega con el texto del cambio a ' || v);
  end loop;
  perform test.afirmar(
    (select cuerpo from public.notificaciones where usuario_id = current_setting('prueba.almacen')::uuid and origen_id = v_cambio)
      like '%Nueva fecha de entrega:%La venta de QA PRIMER COMPRADOR 576 sigue vigente y espera su nueva OT.',
    'El aviso dice la nueva fecha y que la venta de antes sigue, sin hablar de lo facturado (lo lee la planta)');
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where origen_id = v_cambio
                                      and usuario_id in (current_setting('prueba.log')::uuid, current_setting('prueba.por')::uuid,
                                                         current_setting('prueba.oficina')::uuid)),
    'Logística, Portería y quien hizo el cambio no reciben el aviso');
  perform test.afirmar(
    (select array_agg(frente order by frente) from public.ot_cambio_de_cliente_frentes
      where cambio_id = v_cambio and frente in ('ALMACEN', 'REQUERIMIENTOS', 'TRAMITES', 'SUPERVISION_PRD', 'GERENCIA_GENERAL'))
      = array['ALMACEN', 'GERENCIA_GENERAL', 'REQUERIMIENTOS', 'SUPERVISION_PRD', 'TRAMITES'],
    'Cada puesto que trabaja la unidad tiene su «Enterado» pendiente');
  perform test.afirmar(
    (select array_agg(nombre) from public.ot_cambio_de_cliente_frentes where cambio_id = v_cambio and frente like 'VENTAS:%')
      = array['Ventas, Vico Ventas'],
    'De Ventas se alinea el vendedor de las ventas, por su nombre');
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where origen_id = v_cambio and usuario_id = current_setting('prueba.otra_venta')::uuid),
    'Otra vendedora, que no vendió ninguna de las dos, no recibe el aviso');
  perform test.afirmar(
    (select nombre from public.ot_cambio_de_cliente_frentes where cambio_id = v_cambio and frente = 'SUPERVISION_PRD')
      = 'Supervisión de Producción',
    'La supervisión se alinea por su área');
  raise notice '  ok · el aviso llegó a cada puesto que trabaja la unidad, y a nadie más';
end $$;

-- 6. Quién lo ve ---------------------------------------------------------------------
do $$
declare
  v_cambio uuid := current_setting('prueba.cambio')::uuid;
  r record;
  n integer;
begin
  -- Almacén no ve la OT, pero trabaja la unidad por su código.
  perform pg_temp.como('prueba.almacen');
  select * into r from public.cambios_de_cliente(null, 'qa576a', null);
  perform test.afirmar(r.id = v_cambio and r.me_toca and r.mi_frente = 'Almacén' and not r.ve_la_ot
    and r.cliente_despues = 'QA COMPRADOR CON PRISA 576' and r.hecho_por_puesto = 'Administración',
    'Almacén lee el cambio por el código, sin la OT, y le toca marcar');
  select count(*) into n from public.ot_cambios_de_cliente;
  perform test.afirmar(n = 1, 'Almacén lee la fila del cambio');
  -- Portería no trabaja la unidad.
  perform pg_temp.como('prueba.por');
  select count(*) into n from public.cambios_de_cliente(null, 'QA-576 A', null);
  perform test.afirmar(n = 0, 'Portería no lee el cambio por la función');
  select count(*) into n from public.ot_cambios_de_cliente;
  perform test.afirmar(n = 0, 'Portería no lee la tabla del cambio');
  select count(*) into n from public.ot_cambio_de_cliente_frentes;
  perform test.afirmar(n = 0, 'Portería no lee quién se alineó');
  -- Logística abre la OT (ordenes.ver) sin su cliente (no tiene clientes.ver):
  -- tampoco lee los clientes en el cambio, ni por la función ni por la tabla.
  perform pg_temp.como('prueba.log');
  perform test.afirmar(public.puede_ver_orden(current_setting('prueba.ot')::uuid) and not public.tiene_permiso('clientes.ver'),
    'Logística abre la OT sin ver clientes');
  select count(*) into n from public.cambios_de_cliente(current_setting('prueba.ot')::uuid, null, null);
  perform test.afirmar(n = 0, 'Logística no lee el cambio por la función');
  select count(*) into n from public.ot_cambios_de_cliente;
  perform test.afirmar(n = 0, 'Logística no lee la tabla del cambio');
  -- El PDF con el cliente nuevo: solo Administración, y solo en la OT emitida en el sistema.
  perform test.debe_fallar(format('select public.pdf_del_cambio_de_cliente(%L, 2::smallint, null, null, null)', v_cambio),
    'Logística no rehace el PDF', 'ordenes.editar');
  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar(format('select public.pdf_del_cambio_de_cliente(%L, 2::smallint, null, null, null)', v_cambio),
    'La OT que vino en papel conserva su PDF', 'vino en papel');
  select * into r from public.cambios_de_cliente(current_setting('prueba.ot')::uuid, null, null);
  perform test.afirmar(not r.pdf_pendiente, 'La OT en papel no queda con el PDF pendiente');
  -- Nadie lo escribe por la API, ni Administración.
  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar(format($q$update public.ot_cambios_de_cliente set motivo = 'otro motivo' where id = %L$q$, v_cambio),
    'Administración no reescribe el cambio por la API', 'permission denied');
  perform test.debe_fallar(format($q$update public.ot_cambio_de_cliente_frentes set enterado_en = now() where cambio_id = %L$q$, v_cambio),
    'Nadie marca «Enterado» por la API', 'permission denied');
  perform test.debe_fallar(format($q$delete from public.ot_cambios_de_cliente where id = %L$q$, v_cambio),
    'Nadie borra el cambio', 'permission denied');
  reset role;
  raise notice '  ok · lo ve quien trabaja la unidad o ve la OT con su cliente, y no se escribe por fuera';
end $$;

-- 7. «Enterado» ----------------------------------------------------------------------
do $$
declare
  v_cambio uuid := current_setting('prueba.cambio')::uuid;
  v text;
  f record;
begin
  perform pg_temp.como('prueba.almacen');
  perform test.afirmar(public.marcar_enterado_del_cambio(v_cambio) = 'Almacén', 'Almacén marca «Enterado»');
  perform test.afirmar(public.marcar_enterado_del_cambio(v_cambio) = 'Almacén', 'Marcarlo otra vez no falla');
  perform test.afirmar((select cantidad from public.cambios_de_cliente_por_enterarme()) = 0, 'A Almacén ya no le toca');
  reset role;
  perform test.afirmar((select enterado_por from public.ot_cambio_de_cliente_frentes
                         where cambio_id = v_cambio and frente = 'ALMACEN') = current_setting('prueba.almacen')::uuid,
    'Queda quién de Almacén se alineó');
  perform test.afirmar((select leida_en from public.notificaciones
                         where usuario_id = current_setting('prueba.almacen')::uuid and origen_id = v_cambio) is not null,
    'Su aviso queda leído');

  perform pg_temp.como('prueba.por');
  perform test.debe_fallar(format('select public.marcar_enterado_del_cambio(%L)', v_cambio),
    'Portería no marca «Enterado»', 'no está entre las áreas');
  perform pg_temp.como('prueba.rq');
  perform test.afirmar((select cantidad = 1 and primero = v_cambio from public.cambios_de_cliente_por_enterarme()), 'A Requerimientos le toca uno, y lleva a ese cambio');
  reset role;

  -- Administración ve quién falta.
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(
    (select count(*) from public.cambios_de_cliente(current_setting('prueba.ot')::uuid, null, null) c,
            jsonb_array_elements(c.frentes) e
      where e->>'frente' = 'ALMACEN' and e->>'enterado_por' = 'Alfo Almacén')
    + (select count(*) from public.cambios_de_cliente(current_setting('prueba.ot')::uuid, null, null) c,
            jsonb_array_elements(c.frentes) e
      where e->>'frente' = 'REQUERIMIENTOS' and e->>'enterado_en' is null) = 2,
    'Administración ve quién se alineó y quién falta');
  reset role;

  -- Los demás marcan: al último, Administración recibe el aviso.
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where usuario_id = current_setting('prueba.oficina')::uuid and origen_id = v_cambio),
    'Mientras falte alguien, Administración no recibe nada');
  for f in select x.frente, (select u.id from public.usuarios u
                               cross join lateral public.frente_para_alinearse(u.id) m
                              where u.activo and m.frente = x.frente order by u.creado_en limit 1) as quien
             from public.ot_cambio_de_cliente_frentes x
            where x.cambio_id = v_cambio and x.enterado_en is null
  loop
    reset role;
    perform test.como_usuario(f.quien);
    set local role authenticated;
    perform public.marcar_enterado_del_cambio(v_cambio);
  end loop;
  reset role;
  perform test.afirmar(
    (select count(*) from public.notificaciones
      where usuario_id = current_setting('prueba.oficina')::uuid and origen_id = v_cambio
        and titulo like 'Todas las áreas se alinearon con el cambio de la OT 57601%') = 1,
    'Con el último «Enterado», Administración se entera');
  raise notice '  ok · cada puesto marca «Enterado» y Administración ve quién falta';
end $$;

-- 8. La unidad vuelve a cambiar: el aviso viejo ya no pide «Enterado» -------------
do $$
declare
  v_cambio2 uuid;
  v_cambio3 uuid;
  r record;
begin
  perform set_config('prueba.cot_c', gen_random_uuid()::text, true);
  perform pg_temp.como('prueba.ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (current_setting('prueba.cot_c')::uuid, 'QA-576-C', current_setting('prueba.cliente_a')::uuid,
          current_setting('prueba.carroceria')::uuid, 'cot.pdf', 'cot/' || current_setting('prueba.cot_c') || '/cot.pdf',
          'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9200, 'PEN', 1);
  perform pg_temp.como('prueba.gerente');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot_c')::uuid;
  reset role;
  -- Todo nace con la misma hora dentro de la transacción: el primero va antes.
  update public.ot_cambios_de_cliente set creado_en = now() - interval '2 hours' where id = current_setting('prueba.cambio')::uuid;

  perform pg_temp.como('prueba.oficina');
  v_cambio2 := public.cambiar_cliente_de_la_ot(current_setting('prueba.ot')::uuid, now(), current_setting('prueba.cot_c')::uuid,
    (now() at time zone 'America/Lima')::date + 12, 'Vuelve al primer comprador (prueba 576)');
  reset role;
  update public.ot_cambios_de_cliente set creado_en = now() - interval '1 hour' where id = v_cambio2;
  perform pg_temp.como('prueba.oficina');
  v_cambio3 := public.cambiar_cliente_de_la_ot(current_setting('prueba.ot')::uuid, now(), current_setting('prueba.cot_b')::uuid,
    (now() at time zone 'America/Lima')::date + 14, 'Al final se la lleva el de la prisa (prueba 576)');

  perform pg_temp.como('prueba.almacen');
  perform test.afirmar((select cantidad = 1 and primero = v_cambio3 from public.cambios_de_cliente_por_enterarme()),
    'A Almacén le toca solo el cambio vigente, y el enlace lleva a ese');
  select * into r from public.cambios_de_cliente(null, null, v_cambio2);
  perform test.afirmar(not r.me_toca and not r.vigente and r.vigente_id = v_cambio3 and not r.ot_anulada,
    'El aviso viejo ya no le toca y apunta al cambio vigente');
  perform test.debe_fallar(format('select public.marcar_enterado_del_cambio(%L)', v_cambio2),
    'El aviso viejo no se marca', 'volvió a cambiar de cliente');
  select * into r from public.cambios_de_cliente(null, null, v_cambio3);
  perform test.afirmar(r.me_toca and r.vigente and r.vigente_id = v_cambio3, 'El cambio vigente sí le toca');
  perform test.afirmar(public.marcar_enterado_del_cambio(v_cambio3) = 'Almacén', 'Y lo marca');
  reset role;
  raise notice '  ok · tras otro cambio, el aviso viejo ya no pide «Enterado» y «Te toca» lleva al vigente';
end $$;

rollback;
