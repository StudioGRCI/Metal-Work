-- Intercambio de unidades entre dos OT (migración 20261227100000; entrega 3 del
-- plan «Crear las OT dentro del sistema», parte 2).
--
--   * Administración intercambia la unidad de la OT de A (la más avanzada) con
--     la de la OT de B: cada OT conserva su número y su código, y cambian el
--     cliente, la venta, la fecha de entrega y el cliente de cada unidad.
--   * Las dos se mueven juntas o ninguna: si una tiene factura, no se mueve
--     ninguna.
--   * Ninguna venta queda esperando OT: cada una se queda con la otra unidad, y
--     en una venta de dos unidades la OT que llega toma la unidad que se fue.
--   * Un solo aviso por persona, a las mismas áreas que el cambio de cliente; un
--     «Enterado» alinea al puesto con las dos, y lo pendiente se cuenta una vez.
--   * Ventas no lo hace; la lista de OT para intercambiar solo la ve quien lo
--     hace; de otra carrocería o del mismo cliente no se intercambia.
--   * El mismo envío repetido (la respuesta se perdió) no intercambia dos veces.
-- Cada paso con la cuenta del puesto y `set local role authenticated`. Termina
-- en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000577', 'PRUEBAS 577 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA577', 'Taller prueba 577') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA577' \gset
select test.crear_usuario('Gema', 'Gerente', 'gerente577@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vico', 'Ventas', 'ventas577@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina577@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Alfo', 'Almacén', 'almacen577@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Rita', 'Requerimientos', 'rq577@demo.pe', 'REQUERIMIENTOS', :'sede_id') as rq_id \gset
select test.crear_usuario('Coni', 'Contabilidad', 'conta577@demo.pe', 'CONTABILIDAD', :'sede_id') as conta_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values
  ('RUC', '20990000577', 'QA CLIENTE A 577'), ('RUC', '20990001577', 'QA CLIENTE B CON PRISA 577'),
  ('RUC', '20990002577', 'QA CLIENTE C 577'), ('RUC', '20990003577', 'QA CLIENTE D 577');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.almacen', :'almacen_id', true),
       set_config('prueba.rq', :'rq_id', true), set_config('prueba.conta', :'conta_id', true),
       set_config('prueba.cliente_a', (select id::text from public.clientes where numero_documento = '20990000577'), true),
       set_config('prueba.cliente_b', (select id::text from public.clientes where numero_documento = '20990001577'), true),
       set_config('prueba.cliente_c', (select id::text from public.clientes where numero_documento = '20990002577'), true),
       set_config('prueba.cliente_d', (select id::text from public.clientes where numero_documento = '20990003577'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.otra_carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id offset 1 limit 1), true),
       set_config('prueba.cot_a', gen_random_uuid()::text, true), set_config('prueba.cot_b', gen_random_uuid()::text, true),
       set_config('prueba.cot_c', gen_random_uuid()::text, true), set_config('prueba.cot_d', gen_random_uuid()::text, true),
       set_config('prueba.cot_x', gen_random_uuid()::text, true),
       set_config('prueba.ot_a', gen_random_uuid()::text, true), set_config('prueba.ot_b', gen_random_uuid()::text, true),
       set_config('prueba.ot_c1', gen_random_uuid()::text, true), set_config('prueba.ot_c2', gen_random_uuid()::text, true),
       set_config('prueba.ot_d', gen_random_uuid()::text, true), set_config('prueba.ot_x', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

create function pg_temp.como(p_usuario text) returns void
language plpgsql as $$
begin
  reset role;
  perform test.como_usuario(current_setting(p_usuario)::uuid);
  set local role authenticated;
end $$;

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

create function pg_temp.venta(p_id text, p_numero text, p_cliente text, p_carroceria text, p_unidades int) returns void
language plpgsql as $$
begin
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (p_id::uuid, p_numero, current_setting(p_cliente)::uuid, current_setting(p_carroceria)::uuid,
          'cot.pdf', 'cot/' || p_id || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid,
          9000, 'PEN', p_unidades);
end $$;

-- El número que el sistema le da a una OT cargada: el del papel con el año de Lima.
create function pg_temp.ot(p_papel text) returns text
language sql stable as $$
  select p_papel || '-' || extract(year from now() at time zone 'America/Lima')
$$;

-- El intercambio, como lo manda la pantalla.
create function pg_temp.intercambiar(p_a text, p_b text, p_motivo text default 'El cliente B la necesita antes (prueba 577)')
returns uuid language plpgsql as $$
begin
  return public.intercambiar_unidades_de_dos_ot(
    current_setting(p_a)::uuid, (select actualizado_en from public.ordenes_trabajo where id = current_setting(p_a)::uuid),
    current_setting(p_b)::uuid, (select actualizado_en from public.ordenes_trabajo where id = current_setting(p_b)::uuid),
    (now() at time zone 'America/Lima')::date + 5, (now() at time zone 'America/Lima')::date + 45, p_motivo);
end $$;

-- 1. Ventas sube las ventas, Gerencia las aprueba y Administración carga sus OT
do $$
begin
  perform pg_temp.como('prueba.ventas');
  perform pg_temp.venta(current_setting('prueba.cot_a'), 'QA-577-A', 'prueba.cliente_a', 'prueba.carroceria', 1);
  perform pg_temp.venta(current_setting('prueba.cot_b'), 'QA-577-B', 'prueba.cliente_b', 'prueba.carroceria', 1);
  perform pg_temp.venta(current_setting('prueba.cot_c'), 'QA-577-C', 'prueba.cliente_c', 'prueba.carroceria', 2);
  perform pg_temp.venta(current_setting('prueba.cot_d'), 'QA-577-D', 'prueba.cliente_d', 'prueba.carroceria', 1);
  perform pg_temp.venta(current_setting('prueba.cot_x'), 'QA-577-X', 'prueba.cliente_d', 'prueba.otra_carroceria', 1);
  perform pg_temp.como('prueba.gerente');
  update public.cotizaciones_pdf set estado = 'APROBADA' where numero like 'QA-577-%';
  perform pg_temp.como('prueba.oficina');
  perform pg_temp.cargar(current_setting('prueba.cot_a'), current_setting('prueba.ot_a'), 'QA-577 A', '57701');
  perform pg_temp.cargar(current_setting('prueba.cot_b'), current_setting('prueba.ot_b'), 'QA-577 B', '57702');
  perform pg_temp.cargar(current_setting('prueba.cot_c'), current_setting('prueba.ot_c1'), 'QA-577 C1', '57703');
  perform pg_temp.cargar(current_setting('prueba.cot_c'), current_setting('prueba.ot_c2'), 'QA-577 C2', '57704');
  perform pg_temp.cargar(current_setting('prueba.cot_d'), current_setting('prueba.ot_d'), 'QA-577 D', '57705');
  perform pg_temp.cargar(current_setting('prueba.cot_x'), current_setting('prueba.ot_x'), 'QA-577 X', '57706');
  reset role;
  perform test.afirmar((select numero_de_unidad from public.ordenes_trabajo where id = current_setting('prueba.ot_c2')::uuid) = 2,
    'La segunda OT de la venta de dos unidades es su unidad 2');
  raise notice '  ok · seis OT en el taller, de cuatro clientes';
end $$;

-- 2. Quién ve con qué OT se puede intercambiar, y qué no se intercambia
do $$
declare
  v_n int;
begin
  perform pg_temp.como('prueba.ventas');
  select count(*) into v_n from public.ots_para_intercambio(current_setting('prueba.ot_a')::uuid);
  perform test.afirmar(v_n = 0, 'Ventas no ve la lista de OT para intercambiar');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_b')$q$,
    'Ventas no intercambia unidades', 'ordenes.editar');

  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(exists (select 1 from public.ots_para_intercambio(current_setting('prueba.ot_a')::uuid)
                                where orden_id = current_setting('prueba.ot_b')::uuid and traba is null
                                  and cliente = 'QA CLIENTE B CON PRISA 577' and cotizacion = 'QA-577-B'),
    'Administración ve la OT de B para intercambiar, sin traba');
  perform test.afirmar(not exists (select 1 from public.ots_para_intercambio(current_setting('prueba.ot_a')::uuid)
                                    where orden_id = current_setting('prueba.ot_x')::uuid),
    'La OT de otra carrocería no se ofrece');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_x')$q$,
    'De otra carrocería no se intercambia', 'misma carrocería');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_c1', 'prueba.ot_c2')$q$,
    'Del mismo cliente no se intercambia', 'mismo cliente');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_b', 'no')$q$,
    'Sin motivo no se intercambia', 'motivo');
  -- La otra OT se cerró después de abrir la ventana: se dice cuál.
  reset role;
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'ENTREGADA' where id = current_setting('prueba.ot_b')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_b')$q$,
    'Con la otra OT cerrada no se intercambia, y se dice cuál', 'OT ' || pg_temp.ot('57702') || ' ya está cerrada: elige otra OT');
  reset role;
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = current_setting('prueba.ot_b')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  raise notice '  ok · solo Administración ve la lista y la base rechaza lo que no se intercambia';
end $$;

-- 3. Si una no puede, no se mueve ninguna: la factura de B traba las dos
do $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes)
  values ('00000000-0000-4000-8000-000000000577', 'QA-577 B', current_setting('prueba.cot_b')::uuid, 'QA-577-B',
          'QA CLIENTE B CON PRISA 577', 'F001-5771', current_date, current_date + 30, 'PEN', 9000, 'f/577.pdf', 'f.pdf', 100);
  insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  values ('00000000-0000-4000-8000-000000000577', 1, 1, 'QA-577 B', 9000);
  perform set_config('session_replication_role', 'origin', true);

  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(exists (select 1 from public.ots_para_intercambio(current_setting('prueba.ot_a')::uuid)
                                where orden_id = current_setting('prueba.ot_b')::uuid
                                  and traba like '%facturada a su cliente de ahora (F001-5771)%'),
    'La lista dice antes de elegir que la OT de B está facturada');
  perform test.debe_fallar($q$select pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_b')$q$,
    'Con la unidad de B facturada no se intercambia', 'OT 57702-');
  reset role;
  perform test.afirmar((select cliente_id from public.ordenes_trabajo where id = current_setting('prueba.ot_a')::uuid)
                         = current_setting('prueba.cliente_a')::uuid
                       and not exists (select 1 from public.ot_cambios_de_cliente
                                        where orden_id in (current_setting('prueba.ot_a')::uuid, current_setting('prueba.ot_b')::uuid)),
    'La OT de A sigue con A y no quedó ningún cambio');

  perform pg_temp.como('prueba.conta');
  perform public.anular_factura_venta('00000000-0000-4000-8000-000000000577', 'Se anula para intercambiar la unidad (prueba 577)');
  reset role;
  raise notice '  ok · con la factura de B no se movió ninguna; Contabilidad la anuló';
end $$;

-- 4. El intercambio
do $$
declare
  v_cambio uuid;
  v_pareja uuid;
  a record;
  b record;
  v_frentes_a int;
  v_frentes_b int;
  v_avisos int;
  v_personas int;
begin
  perform pg_temp.como('prueba.oficina');
  v_cambio := pg_temp.intercambiar('prueba.ot_a', 'prueba.ot_b');
  perform test.afirmar(v_cambio is not null, 'El intercambio devuelve el cambio de la OT de A');
  reset role;

  select o.*, u.cliente_id as cliente_unidad, u.codigo_interno into a
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = current_setting('prueba.ot_a')::uuid;
  select o.*, u.cliente_id as cliente_unidad, u.codigo_interno into b
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = current_setting('prueba.ot_b')::uuid;
  perform test.afirmar(a.cliente_id = current_setting('prueba.cliente_b')::uuid and a.cliente_unidad = a.cliente_id
                       and a.cotizacion_pdf_id = current_setting('prueba.cot_b')::uuid,
    'La unidad de la OT de A (la avanzada) es ahora de B, con su venta');
  perform test.afirmar(b.cliente_id = current_setting('prueba.cliente_a')::uuid and b.cliente_unidad = b.cliente_id
                       and b.cotizacion_pdf_id = current_setting('prueba.cot_a')::uuid,
    'La unidad de la OT de B es ahora de A, con su venta');
  perform test.afirmar(a.numero like '57701-%' and a.codigo_interno = 'QA-577 A' and b.numero like '57702-%' and b.codigo_interno = 'QA-577 B',
    'Cada OT conserva su número y su código interno');
  perform test.afirmar(a.fecha_entrega_comprometida = (now() at time zone 'America/Lima')::date + 5
                       and b.fecha_entrega_comprometida = (now() at time zone 'America/Lima')::date + 45,
    'Cada OT lleva su nueva fecha de entrega');

  select pareja_id into v_pareja from public.ot_cambios_de_cliente where id = v_cambio;
  perform test.afirmar((select count(*) from public.ot_cambios_de_cliente
                         where id in (v_cambio, v_pareja) and tipo = 'INTERCAMBIO') = 2
                       and (select pareja_id from public.ot_cambios_de_cliente where id = v_pareja) = v_cambio
                       and (select orden_id from public.ot_cambios_de_cliente where id = v_pareja) = current_setting('prueba.ot_b')::uuid,
    'Quedan dos cambios de tipo intercambio, uno por OT, cada uno con su pareja');
  perform test.afirmar((select count(*) from public.ot_ventas_anteriores
                         where orden_id in (current_setting('prueba.ot_a')::uuid, current_setting('prueba.ot_b')::uuid)
                           and la_venta_sigue) = 2,
    'Cada OT deja anotada su venta anterior, que sigue viva');
  perform test.afirmar((select coalesce(sum(ordenes_faltantes), -1) from public.v_cotizaciones_pdf
                         where id in (current_setting('prueba.cot_a')::uuid, current_setting('prueba.cot_b')::uuid)) = 0
                       and (select bool_and(cardinality(ordenes_a_otro_comprador) = 0) from public.v_cotizaciones_pdf
                             where id in (current_setting('prueba.cot_a')::uuid, current_setting('prueba.cot_b')::uuid)),
    'Ninguna de las dos ventas queda esperando OT ni con una unidad que salió');

  select count(*) into v_frentes_a from public.ot_cambio_de_cliente_frentes where cambio_id = v_cambio;
  select count(*) into v_frentes_b from public.ot_cambio_de_cliente_frentes where cambio_id = v_pareja;
  perform test.afirmar(v_frentes_a > 0 and v_frentes_a = v_frentes_b, 'Las dos OT tienen las mismas áreas por alinearse');
  select count(*), count(distinct usuario_id) into v_avisos, v_personas from public.notificaciones
   where origen_tabla = 'ot_cambios_de_cliente' and origen_id in (v_cambio, v_pareja);
  perform test.afirmar(v_avisos > 0 and v_avisos = v_personas
                       and not exists (select 1 from public.notificaciones where origen_id = v_pareja),
    'Cada persona recibe un solo aviso, del intercambio');
  perform test.afirmar(exists (select 1 from public.notificaciones
                                where origen_id = v_cambio and usuario_id = current_setting('prueba.almacen')::uuid
                                  and cuerpo like 'Administración intercambió las unidades de las OT 57701-% (código QA-577 A) y 57702-% (código QA-577 B): la de la OT 57701-% pasa de QA CLIENTE A 577 a QA CLIENTE B CON PRISA 577, y la de la OT 57702-%, de QA CLIENTE B CON PRISA 577 a QA CLIENTE A 577. Motivo: El cliente B la necesita antes (prueba 577). Nuevas fechas de entrega: OT 57701-%'),
    'El aviso dice las dos OT, sus códigos, los dos clientes, el motivo y las fechas');
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where origen_id = v_cambio and usuario_id = current_setting('prueba.oficina')::uuid),
    'Quien lo hizo no se avisa a sí misma');

  -- El mismo envío otra vez (la respuesta se perdió): lo que ya quedó, nada nuevo.
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar(public.intercambiar_unidades_de_dos_ot(
      current_setting('prueba.ot_a')::uuid, now() - interval '1 hour',
      current_setting('prueba.ot_b')::uuid, now() - interval '1 hour',
      (now() at time zone 'America/Lima')::date + 5, (now() at time zone 'America/Lima')::date + 45,
      'El cliente B la necesita antes (prueba 577)') = v_cambio,
    'El mismo envío repetido devuelve el intercambio que ya quedó');
  perform test.debe_fallar($q$select public.intercambiar_unidades_de_dos_ot(
      current_setting('prueba.ot_a')::uuid, now() - interval '1 hour',
      current_setting('prueba.ot_b')::uuid, now() - interval '1 hour',
      current_date + 9, current_date + 45, 'Otro motivo distinto (prueba 577)')$q$,
    'Otro envío sobre la pantalla vieja pide recargar', 'Recarga');
  reset role;
  perform test.afirmar((select count(*) from public.ot_cambios_de_cliente
                         where orden_id in (current_setting('prueba.ot_a')::uuid, current_setting('prueba.ot_b')::uuid)) = 2,
    'Siguen siendo dos cambios');
  perform set_config('prueba.cambio', v_cambio::text, true);
  perform set_config('prueba.pareja', v_pareja::text, true);
  raise notice '  ok · las dos OT intercambiaron cliente, venta y fecha, con un aviso por persona';
end $$;

-- 5. Un «Enterado» alinea al puesto con las dos, y lo pendiente se cuenta una vez
do $$
begin
  perform pg_temp.como('prueba.rq');
  perform test.afirmar((select cantidad from public.cambios_de_cliente_por_enterarme()) = 1,
    'Requerimientos tiene un intercambio por enterarse, no dos');
  perform pg_temp.como('prueba.almacen');
  perform test.afirmar((select cantidad from public.cambios_de_cliente_por_enterarme()) = 1,
    'Almacén también tiene uno');
  perform public.marcar_enterado_del_cambio(current_setting('prueba.cambio')::uuid);
  perform test.afirmar((select cantidad from public.cambios_de_cliente_por_enterarme()) = 0,
    'Con un «Enterado», a Almacén no le queda nada');
  perform test.afirmar((select me_toca from public.cambios_de_cliente(p_cambio => current_setting('prueba.pareja')::uuid)) = false,
    'La OT de B tampoco le pide «Enterado» a Almacén');
  reset role;
  perform test.afirmar((select count(*) from public.ot_cambio_de_cliente_frentes f
                         where f.cambio_id in (current_setting('prueba.cambio')::uuid, current_setting('prueba.pareja')::uuid)
                           and f.enterado_por = current_setting('prueba.almacen')::uuid) = 2,
    'El «Enterado» de Almacén quedó en las dos OT');
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where origen_id = current_setting('prueba.cambio')::uuid
                                      and usuario_id = current_setting('prueba.almacen')::uuid and leida_en is null),
    'El aviso de Almacén quedó leído');
  perform pg_temp.como('prueba.almacen');
  perform test.afirmar((select orden_numero from public.parejas_de_cambios_de_cliente(
                           array[current_setting('prueba.cambio')::uuid])) = pg_temp.ot('57702'),
    'Almacén ve con qué OT se intercambió la unidad, para nombrarla en la franja');
  perform pg_temp.como('prueba.rq');
  perform test.afirmar((select cantidad from public.cambios_de_cliente_por_enterarme()) = 1,
    'Requerimientos sigue con el suyo');
  perform pg_temp.como('prueba.oficina');
  perform test.afirmar((select count(*) from public.cambios_de_cliente(p_orden => current_setting('prueba.ot_b')::uuid)
                         where tipo = 'INTERCAMBIO' and cliente_despues = 'QA CLIENTE A 577') = 1,
    'Administración ve en la OT de B su cambio, con quién falta');
  reset role;

  -- La OT de A ya tiene a todas las áreas y a la de B le falta Requerimientos:
  -- su «Enterado», marcado desde la OT de A, le avisa a Administración una vez.
  perform set_config('session_replication_role', 'replica', true);
  update public.ot_cambio_de_cliente_frentes set enterado_en = now(), enterado_por = current_setting('prueba.oficina')::uuid
   where cambio_id = current_setting('prueba.cambio')::uuid and enterado_en is null;
  update public.ot_cambio_de_cliente_frentes set enterado_en = now(), enterado_por = current_setting('prueba.oficina')::uuid
   where cambio_id = current_setting('prueba.pareja')::uuid and enterado_en is null
     and frente <> (select f.frente from public.frente_para_alinearse(current_setting('prueba.rq')::uuid) f);
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.como('prueba.rq');
  perform public.marcar_enterado_del_cambio(current_setting('prueba.cambio')::uuid);
  reset role;
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.oficina')::uuid
                           and titulo like 'Todas las áreas se alinearon con el intercambio de las OT ' || pg_temp.ot('57701')
                                       || ' y ' || pg_temp.ot('57702') || '%') = 1,
    'Administración recibe un aviso cuando se alineó el último de las dos OT');
  perform test.afirmar(not exists (select 1 from public.ot_cambio_de_cliente_frentes
                                    where cambio_id in (current_setting('prueba.cambio')::uuid, current_setting('prueba.pareja')::uuid)
                                      and enterado_en is null),
    'Las dos OT quedan con todas sus áreas');
  raise notice '  ok · un «Enterado» por puesto vale para las dos OT, y el último avisa una vez';
end $$;

-- 6. En la venta de dos unidades, la OT que llega toma la unidad que se fue
do $$
begin
  perform pg_temp.como('prueba.oficina');
  perform pg_temp.intercambiar('prueba.ot_c2', 'prueba.ot_d', 'El cliente D la necesita antes (prueba 577)');
  reset role;
  perform test.afirmar((select cotizacion_pdf_id = current_setting('prueba.cot_d')::uuid and numero_de_unidad = 1
                          from public.ordenes_trabajo where id = current_setting('prueba.ot_c2')::uuid),
    'La unidad 2 de la venta de C pasó a la venta de D como su unidad 1');
  perform test.afirmar((select cotizacion_pdf_id = current_setting('prueba.cot_c')::uuid and numero_de_unidad = 2
                          from public.ordenes_trabajo where id = current_setting('prueba.ot_d')::uuid),
    'La OT de D llegó a la venta de C como su unidad 2');
  perform test.afirmar((select numero_de_unidad from public.ordenes_trabajo where id = current_setting('prueba.ot_c1')::uuid) = 1,
    'La unidad 1 de C no se tocó');
  raise notice '  ok · en la venta de dos unidades, cada OT toma la unidad que dejó la otra';
end $$;

-- 7. Nadie escribe el intercambio por fuera
do $$
begin
  perform pg_temp.como('prueba.oficina');
  perform test.debe_fallar(format($q$update public.ot_cambios_de_cliente set pareja_id = null where id = %L$q$,
                                  current_setting('prueba.cambio')),
    'La pareja del cambio no se cambia por la API', 'permission denied');
  reset role;
  -- Fuera del intercambio, dos OT vivas en la misma unidad de una venta se rechazan
  -- al momento. Primero lo frena el disparador; sin él, la restricción misma.
  perform test.debe_fallar(format($q$update public.ordenes_trabajo set cotizacion_pdf_id = %L where id = %L$q$,
                                  current_setting('prueba.cot_b'), current_setting('prueba.ot_x')),
    'Otra OT no se pasa a una venta por fuera de «Cambiar de cliente»', 'cambia de cotización solo con');
  set constraints all immediate;  -- lo diferido de antes se mira ya: con eventos pendientes no se toca la tabla
  alter table public.ordenes_trabajo disable trigger user;
  perform test.debe_fallar(format($q$update public.ordenes_trabajo set cotizacion_pdf_id = %L, numero_de_unidad = 1 where id = %L$q$,
                                  current_setting('prueba.cot_b'), current_setting('prueba.ot_x')),
    'Sin los disparadores, la restricción tampoco deja dos OT vivas en la misma unidad', 'ex_ot_unidad_de_cotizacion');
  alter table public.ordenes_trabajo enable trigger user;
  raise notice '  ok · la tabla de cambios no se escribe por fuera';
end $$;

rollback;
