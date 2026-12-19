-- Administración cambia los accesorios de la OT con el taller ya empezado
-- (migración 20261229100000; entrega 3, parte 3, del plan «Crear las OT dentro
-- del sistema»; tarjeta del 16/12/2026: «Administración, en la entrega 3»).
--
--   * Antes de que empiece el taller no va por aquí: es «Corregir la ficha».
--   * Ventas y Diseño no cambian los accesorios.
--   * Sin cambios, sin motivo o con un motivo de más de 450 letras, no entra.
--   * Administración agrega, quita y cambia: el que tiene visto bueno y no
--     cambia conserva su fila; la ficha pasa a la versión 2 con su PDF; el aviso dice qué
--     cambió y llega a cada puesto que trabaja la unidad (de Ventas, solo el
--     vendedor de la cotización), no a Logística ni a Portería.
--   * El mismo envío otra vez dice que ya quedó; el mismo con otro contenido,
--     que lo primero quedó y lo de después no; una versión vieja, a cuál pasó.
--   * El que tiene visto bueno también se cambia o se quita: el cambiado
--     pierde su visto bueno y el aviso dice que el taller lo vuelve a revisar.
--   * Almacén lee el cambio por el código sin abrir la OT; Portería no.
--   * Cada puesto marca «Enterado» una vez; con el último, Administración se
--     entera una sola vez.
--   * La ficha de taller ya no agrega accesorios, y lo dice con el camino nuevo.
--   * Nadie escribe las tablas por la API; con la OT anulada ya no se cambia.
-- Cada paso con la cuenta del puesto y `set local role authenticated`; el
-- armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000578', 'PRUEBAS 578 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA578', 'Taller prueba 578') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA578' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente578@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas578@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Otto', 'Otra venta', 'otraventa578@demo.pe', 'VENDEDOR', :'sede_id') as otra_venta_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina578@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Dino', 'Diseño', 'diseno578@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Sara', 'Supervisora', 'sup578@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset
select test.crear_usuario('Alfo', 'Almacén', 'almacen578@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Lalo', 'Logística', 'log578@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select test.crear_usuario('Pora', 'Portería', 'por578@demo.pe', 'PORTERO', :'sede_id') as por_id \gset
set local session_replication_role = replica;
update public.usuarios set area_id = (select id from public.areas where codigo = 'PRD') where id = :'sup_id';
set local session_replication_role = origin;

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000578', 'QA CLIENTE DE LA OT 578');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.otra_venta', :'otra_venta_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.diseno', :'diseno_id', true), set_config('prueba.sup', :'sup_id', true),
       set_config('prueba.almacen', :'almacen_id', true), set_config('prueba.log', :'log_id', true),
       set_config('prueba.por', :'por_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000578'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.cot', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

create function pg_temp.como(p_usuario text) returns void
language plpgsql as $$
begin
  reset role;
  perform test.como_usuario(current_setting('prueba.' || p_usuario)::uuid);
  set local role authenticated;
end $$;

create function pg_temp.subir() returns text language plpgsql as $$
declare v_ruta text := 'ot/' || current_setting('prueba.ot') || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- Los accesorios como los manda la pantalla: los que ya estaban con su id.
create function pg_temp.id_de(p_desc text) returns text language sql as $$
  select id::text from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid and descripcion = p_desc
$$;

create function pg_temp.cambiar(p_accesorios jsonb, p_version int default 2, p_motivo text default 'El cliente pidió la escalera y dos toldos (prueba 578)', p_ruta text default null)
returns uuid language plpgsql as $$
begin
  return public.cambiar_accesorios_de_la_ot(current_setting('prueba.ot')::uuid, p_version::smallint, p_motivo, p_accesorios,
    coalesce(p_ruta, pg_temp.subir()), 'MW-OT-v2.pdf', 2048);
end $$;

-- La lista que cambia de verdad: el porta llantas (con visto bueno) se queda
-- igual, el toldo pasa de 1 a 2, las luces se quitan y entra la escalera.
create function pg_temp.lista_buena() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('id', pg_temp.id_de('PORTA LLANTAS'), 'descripcion', 'PORTA LLANTAS', 'cantidad', '1', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('id', pg_temp.id_de('TOLDO'), 'descripcion', 'TOLDO', 'cantidad', '2', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('descripcion', 'ESCALERA POSTERIOR', 'cantidad', '1', 'unidad', 'unid', 'incluye', true))
$$;

-- 0. Ventas sube la cotización, Gerencia la aprueba y Administración emite la OT
do $$
declare v_num text; v_ruta text;
begin
  perform pg_temp.como('ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (current_setting('prueba.cot')::uuid, 'QA-578', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || current_setting('prueba.cot') || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1);
  perform pg_temp.como('gerente');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  perform pg_temp.como('oficina');
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := pg_temp.subir();
  perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
    v_num, 'QA578 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"},{"seccion":"CHASIS","detalle":"Tolva de 3 mm"}]'::jsonb,
    '[{"descripcion":"PORTA LLANTAS","cantidad":"1","unidad":"unid","incluye":true},
      {"descripcion":"TOLDO","cantidad":"1","unidad":"unid","incluye":true},
      {"descripcion":"LUCES LATERALES","cantidad":"6","unidad":"unid","incluye":true}]'::jsonb);
  reset role;
  perform set_config('prueba.num', v_num, true);
end $$;

-- 1. Antes de que empiece el taller, el camino es «Corregir la ficha» -----------
do $$
begin
  perform pg_temp.como('oficina');
  perform test.debe_fallar('select pg_temp.cambiar(pg_temp.lista_buena())',
    'con el taller sin empezar se usa «Corregir la ficha»', 'se cambian con «Corregir la ficha»');
  reset role;
end $$;

-- Si el único rastro del taller es el visto bueno de un accesorio, ese no se
-- cambia ni se quita por aquí: la OT volvería a «Aprobada» con el cambio a medias.
do $$
declare v int; v_estado text; v_lista jsonb;
begin
  perform pg_temp.como('oficina');
  -- Como en la ficha de taller: Administración le da el visto bueno.
  update public.ot_accesorios set verificado = true, verificado_en = now(), verificado_por = public.usuario_actual()
   where orden_id = current_setting('prueba.ot')::uuid and descripcion = 'PORTA LLANTAS';
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Administración da el visto bueno en la ficha');
  perform test.afirmar(public.la_ot_avanzo(current_setting('prueba.ot')::uuid) is not null, 'ese visto bueno dice que el taller empezó');
  v_lista := jsonb_build_array(
    jsonb_build_object('id', pg_temp.id_de('PORTA LLANTAS'), 'descripcion', 'PORTA LLANTAS', 'cantidad', '3', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('id', pg_temp.id_de('TOLDO'), 'descripcion', 'TOLDO', 'cantidad', '1', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('id', pg_temp.id_de('ESCALERA POSTERIOR'), 'descripcion', 'ESCALERA POSTERIOR', 'cantidad', '1', 'unidad', 'unid', 'incluye', true));
  perform set_config('prueba.lista_porta', v_lista::text, true);
  -- Como en producción: el estado se recalcula al cerrar la transacción
  -- (disparador diferido). Con «immediate» la guarda saltaría por otro lado.
  set constraints all deferred;
  perform test.debe_fallar($q$select pg_temp.cambiar(current_setting('prueba.lista_porta')::jsonb, 2, 'Cambia el porta llantas (prueba 578)')$q$,
    'cambiar el único visto bueno dejaría la OT en «Aprobada»', 'El visto bueno de «PORTA LLANTAS» es lo único que el taller registró');
  perform test.debe_fallar($q$select pg_temp.cambiar(current_setting('prueba.lista_porta')::jsonb - 0, 2, 'Quita el porta llantas (prueba 578)')$q$,
    'quitarlo tampoco', 'quítale el visto bueno en la ficha de taller');
  select o.estado into v_estado from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform test.afirmar((select verificado from public.ot_accesorios where id = pg_temp.id_de('PORTA LLANTAS')::uuid)
                       and not exists (select 1 from public.ot_cambios_de_accesorios where orden_id = current_setting('prueba.ot')::uuid),
    'nada cambió: el porta llantas sigue con su visto bueno y no quedó ningún cambio (OT ' || v_estado || ')');
  set constraints all immediate;
  perform test.afirmar((select estado = 'EN_PROCESO' from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid),
    'y la OT sigue en proceso');
  update public.ot_accesorios set verificado = false, verificado_en = null, verificado_por = null
   where orden_id = current_setting('prueba.ot')::uuid and descripcion = 'PORTA LLANTAS';
  reset role;
end $$;

-- El taller empieza: un reporte diario del código y el visto bueno del porta llantas.
do $$
declare v_codigo text;
begin
  select u.codigo_interno into v_codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.id = current_setting('prueba.ot')::uuid;
  perform set_config('prueba.codigo', v_codigo, true);
  set local session_replication_role = replica;
  insert into public.reportes_diarios (fecha, codigo_interno, asunto, descripcion, registrado_por)
  values (current_date, v_codigo, 'Armado', 'Se empezó el armado (578)', current_setting('prueba.sup')::uuid);
  update public.ot_accesorios set verificado = true, verificado_en = now(), verificado_por = current_setting('prueba.sup')::uuid,
         observacion = 'Montado el lunes'
   where orden_id = current_setting('prueba.ot')::uuid and descripcion = 'PORTA LLANTAS';
  set local session_replication_role = origin;
  perform set_config('prueba.porta', pg_temp.id_de('PORTA LLANTAS'), true);
  raise notice '  ok · el taller empezó la OT % (código %)', current_setting('prueba.num'), v_codigo;
end $$;

-- 2. Ventas y Diseño no cambian los accesorios ------------------------------------
do $$
declare v_quien text;
begin
  foreach v_quien in array array['ventas', 'diseno'] loop
    perform pg_temp.como(v_quien);
    -- Sin subir nada: la base mira el permiso antes que el PDF.
    perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 2, 'Intento sin permiso (578)', 'ot/sin-subir.pdf')$q$,
      v_quien || ' no cambia los accesorios', 'No tienes permiso');
  end loop;
  reset role;
end $$;

-- 3. Sin cambios o sin motivo no entra -------------------------------------------
do $$
begin
  perform pg_temp.como('oficina');
  perform test.debe_fallar($q$select pg_temp.cambiar(jsonb_build_array(
      jsonb_build_object('id', pg_temp.id_de('PORTA LLANTAS'), 'descripcion', 'PORTA LLANTAS', 'cantidad', '1', 'unidad', 'unid', 'incluye', true),
      jsonb_build_object('id', pg_temp.id_de('TOLDO'), 'descripcion', 'TOLDO', 'cantidad', '1', 'unidad', 'unid', 'incluye', true),
      jsonb_build_object('id', pg_temp.id_de('LUCES LATERALES'), 'descripcion', 'LUCES LATERALES', 'cantidad', '6', 'unidad', 'unid', 'incluye', true)))$q$,
    'sin cambios no entra', 'No cambiaste ningún accesorio');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 2, 'no')$q$, 'sin motivo no entra', 'Escribe por qué');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 2, repeat('a', 451))$q$,
    'un motivo de más de 450 letras no entra (con «Cambio de accesorios…» delante cabe en la ficha)', 'pasa de 450');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena() || jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'descripcion', 'AJENO', 'cantidad', '1', 'unidad', 'unid', 'incluye', true)))$q$,
    'un accesorio que no es de la OT no entra', 'ya no está en la OT');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 2, 'El cliente pidió la escalera (prueba 578)',
      'ot/' || gen_random_uuid() || '/x.pdf')$q$, 'con el PDF fuera de su sitio no entra', 'no llegó en su sitio');
  reset role;
  perform test.afirmar((select count(*) from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid) = 3,
    'lo que no entró no tocó los accesorios');
end $$;

-- 4. Administración cambia los accesorios --------------------------------------------
do $$
declare
  v_cambio uuid;
  c record;
  v_n integer;
begin
  perform pg_temp.como('oficina');
  v_cambio := pg_temp.cambiar(pg_temp.lista_buena());
  reset role;
  perform set_config('prueba.cambio', v_cambio::text, true);

  perform test.afirmar((select string_agg(descripcion || ':' || trim_scale(cantidad), ',' order by orden)
                          from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid)
                       = 'PORTA LLANTAS:1,TOLDO:2,ESCALERA POSTERIOR:1', 'los accesorios quedan como la lista, en su orden');
  perform test.afirmar((select verificado and observacion = 'Montado el lunes' from public.ot_accesorios
                         where id = current_setting('prueba.porta')::uuid), 'el porta llantas conserva su fila, su visto bueno y su observación');
  select * into c from public.ot_cambios_de_accesorios where id = v_cambio;
  perform test.afirmar(c.version = 2, 'la ficha pasa a la versión 2');
  perform test.afirmar(exists (select 1 from public.ot_ficha_correcciones f join public.ot_adjuntos a on a.id = f.adjunto_id
                                where f.id = c.correccion_id and f.version = 2 and f.motivo like 'Cambio de accesorios con el taller empezado:%'
                                  and f.accesorios_anteriores @> '[{"descripcion": "LUCES LATERALES"}]'),
    'la versión 2 queda en la historia de la ficha con su PDF y los accesorios de antes');
  perform test.afirmar(c.aviso like '%se agrega ESCALERA POSTERIOR (1 unid)%' and c.aviso like '%se quita LUCES LATERALES%'
                       and c.aviso like '%cambia TOLDO (1 unid → 2 unid)%' and c.aviso like '%Motivo: El cliente pidió la escalera%',
    'el aviso dice qué se agregó, qué se quitó y qué cambió: ' || c.aviso);
  perform test.afirmar(c.aviso not like '%PORTA LLANTAS%', 'lo que no cambió no sale en el aviso');

  -- Los puestos que trabajan la unidad; de Ventas solo el vendedor de la cotización.
  perform test.afirmar(exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = v_cambio and frente = 'DISENO'), 'Diseño se alinea');
  perform test.afirmar(exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = v_cambio and frente = 'SUPERVISION_PRD'), 'la supervisión de Producción se alinea');
  perform test.afirmar(exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = v_cambio and frente = 'ALMACEN'), 'Almacén se alinea');
  perform test.afirmar(exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = v_cambio and frente = 'VENTAS:' || current_setting('prueba.ventas')),
    'el vendedor de la cotización se alinea');
  perform test.afirmar(not exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = v_cambio and frente = 'VENTAS:' || current_setting('prueba.otra_venta')),
    'otro vendedor no');
  select count(*) into v_n from public.notificaciones where origen_tabla = 'ot_cambios_de_accesorios' and origen_id = v_cambio
     and usuario_id in (current_setting('prueba.diseno')::uuid, current_setting('prueba.almacen')::uuid, current_setting('prueba.sup')::uuid)
     and ruta = '/avisos/cambio-de-accesorios/' || v_cambio;
  perform test.afirmar(v_n = 3, 'Diseño, Almacén y la supervisión reciben el aviso que lleva al cambio (' || v_n || ')');
  perform test.afirmar(not exists (select 1 from public.notificaciones where origen_id = v_cambio
                                    and usuario_id in (current_setting('prueba.log')::uuid, current_setting('prueba.por')::uuid,
                                                       current_setting('prueba.otra_venta')::uuid, current_setting('prueba.oficina')::uuid)),
    'ni Logística, ni Portería, ni otro vendedor, ni quien lo hizo reciben el aviso');
  perform test.afirmar(exists (select 1 from public.ot_bitacora where orden_id = current_setting('prueba.ot')::uuid
                                and descripcion like 'Accesorios cambiados con el taller empezado (versión 2%'),
    'el cambio queda en el historial de la OT');
  raise notice '  ok · Administración cambió los accesorios: versión 2, aviso y frentes';
end $$;

-- 5. El mismo envío otra vez, y una versión vieja ------------------------------------
do $$
declare v_estado text;
begin
  perform pg_temp.como('oficina');
  -- La misma lista que se mandó (el porta llantas y el toldo con su id, la escalera sin él).
  perform test.debe_fallar('select pg_temp.cambiar(pg_temp.lista_buena())', 'el mismo envío dice que ya quedó', 'ya quedó guardado la primera vez');
  select estado into v_estado from public.cambio_de_accesorios_guardado(current_setting('prueba.ot')::uuid, 2::smallint,
    'El cliente pidió la escalera y dos toldos (prueba 578)', pg_temp.lista_buena());
  perform test.afirmar(v_estado = 'misma', 'la pantalla sabe que su envío ya quedó');
  select estado into v_estado from public.cambio_de_accesorios_guardado(current_setting('prueba.ot')::uuid, 2::smallint,
    'Otro motivo para la misma versión (prueba 578)', pg_temp.lista_buena());
  perform test.afirmar(v_estado = 'mia', 'con otro motivo, la pantalla sabe que lo primero que mandó quedó y lo de después no');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 2, 'Otro motivo para la misma versión (prueba 578)')$q$,
    'la misma persona con otra cosa para la versión 2 ya guardada', 'la primera vez que lo enviaste (versión 2), desde esta u otra pestaña: lo de esta pantalla no se guardó');
  reset role;
  -- Otra persona, con la versión 2 ya guardada: es de otro.
  perform pg_temp.como('gerente');
  select estado into v_estado from public.cambio_de_accesorios_guardado(current_setting('prueba.ot')::uuid, 2::smallint,
    'El cliente pidió la escalera y dos toldos (prueba 578)', pg_temp.lista_buena());
  perform test.afirmar(v_estado = 'otra', 'para otra persona la versión 2 es de otro');
  reset role;
  perform pg_temp.como('oficina');
  perform test.debe_fallar($q$select pg_temp.cambiar(pg_temp.lista_buena(), 5)$q$, 'una versión que no sigue tampoco entra', 'pasó a la versión 2');
  reset role;
end $$;

-- Un segundo cambio: el toldo ya no se incluye (versión 3).
do $$
declare v_lista jsonb; v_c uuid;
begin
  perform pg_temp.como('oficina');
  v_lista := jsonb_build_array(
    jsonb_build_object('id', pg_temp.id_de('PORTA LLANTAS'), 'descripcion', E'\ufeff porta\u2009\n llantas\u00a0', 'cantidad', '1', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('id', pg_temp.id_de('TOLDO'), 'descripcion', 'TOLDO', 'cantidad', '2', 'unidad', 'unid', 'incluye', false),
    jsonb_build_object('id', pg_temp.id_de('ESCALERA POSTERIOR'), 'descripcion', 'ESCALERA POSTERIOR', 'cantidad', '1', 'unidad', 'unid', 'incluye', true));
  v_c := pg_temp.cambiar(v_lista, 3, 'El cliente trae su propio toldo (prueba 578)');
  perform test.afirmar((select aviso like '%cambia TOLDO (ya no incluye)%' from public.ot_cambios_de_accesorios where id = v_c),
    'el aviso dice que el toldo ya no se incluye');
  reset role;
  perform test.afirmar((select aviso not like '%PORTA LLANTAS%' from public.ot_cambios_de_accesorios where id = v_c)
                       and (select verificado and descripcion = 'PORTA LLANTAS' from public.ot_accesorios where id = current_setting('prueba.porta')::uuid),
    'escribirlo en minúsculas, en dos renglones o con espacios finos pegados no es un cambio: el porta llantas conserva su visto bueno y su nombre');
  perform set_config('prueba.cambio3', v_c::text, true);
end $$;

-- El que tiene visto bueno también cambia (versión 4): el porta llantas pasa a 2
-- y pierde su visto bueno; la escalera, que el taller ya dio por montada, se quita.
do $$
declare v_c uuid; c record;
begin
  set local session_replication_role = replica;
  update public.ot_accesorios set verificado = true, verificado_en = now(), verificado_por = current_setting('prueba.sup')::uuid,
         observacion = 'Soldada'
   where orden_id = current_setting('prueba.ot')::uuid and descripcion = 'ESCALERA POSTERIOR';
  set local session_replication_role = origin;
  perform pg_temp.como('oficina');
  v_c := pg_temp.cambiar(jsonb_build_array(
    jsonb_build_object('id', pg_temp.id_de('PORTA LLANTAS'), 'descripcion', 'PORTA LLANTAS', 'cantidad', '2', 'unidad', 'unid', 'incluye', true),
    jsonb_build_object('id', pg_temp.id_de('TOLDO'), 'descripcion', 'TOLDO', 'cantidad', '2', 'unidad', 'unid', 'incluye', false)),
    4, 'El cliente lleva dos porta llantas y sin escalera (prueba 578)');
  reset role;
  perform test.afirmar((select not verificado and verificado_en is null and verificado_por is null and cantidad = 2
                          from public.ot_accesorios where id = current_setting('prueba.porta')::uuid),
    'el porta llantas cambiado conserva su fila pero pierde su visto bueno');
  perform test.afirmar((select vuelve_a_revisarse_desde is not null from public.ot_accesorios where id = current_setting('prueba.porta')::uuid)
                       and (select vuelve_a_revisarse_desde is null from public.ot_accesorios where id = pg_temp.id_de('TOLDO')::uuid),
    'queda marcado para volver a revisarse; el toldo, que no lo tenía, no');
  perform test.afirmar((select observacion = 'Montado el lunes' from public.ot_accesorios where id = current_setting('prueba.porta')::uuid),
    'su observación queda');
  perform test.afirmar(not exists (select 1 from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid
                                     and descripcion = 'ESCALERA POSTERIOR'), 'la escalera con visto bueno se quita');
  select * into c from public.ot_cambios_de_accesorios where id = v_c;
  perform test.afirmar(c.aviso like '%cambia PORTA LLANTAS (1 unid → 2 unid, perdió el visto bueno: hay que volver a dárselo en la ficha de taller)%'
                       and c.aviso like '%se quita ESCALERA POSTERIOR (tenía el visto bueno del taller: si ya está montado, se retira)%',
    'el aviso dice cuáles tenían visto bueno: ' || c.aviso);
  perform test.afirmar((c.cambios->'quitados'->0->>'observacion') = 'Soldada' and (c.cambios->'quitados'->0->>'tenia_visto_bueno')::boolean
                       and (c.cambios->'cambiados'->0->>'tenia_visto_bueno')::boolean,
    'el cambio guarda el visto bueno y la observación de lo que se quitó');
  perform set_config('prueba.cambio4', v_c::text, true);
  -- Administración le vuelve a dar el visto bueno en la ficha: ya no queda por revisar.
  perform pg_temp.como('oficina');
  update public.ot_accesorios set verificado = true, verificado_en = now(), verificado_por = public.usuario_actual()
   where id = current_setting('prueba.porta')::uuid;
  reset role;
  perform test.afirmar((select verificado and vuelve_a_revisarse_desde is null from public.ot_accesorios where id = current_setting('prueba.porta')::uuid),
    'con el visto bueno otra vez, deja de decir que falta revisarlo');
  -- Lo pone solo el cambio: a mano por la API no se escribe.
  perform pg_temp.como('oficina');
  update public.ot_accesorios set vuelve_a_revisarse_desde = now() where id = pg_temp.id_de('TOLDO')::uuid;
  reset role;
  perform test.afirmar((select vuelve_a_revisarse_desde is null from public.ot_accesorios where id = pg_temp.id_de('TOLDO')::uuid),
    'nadie marca a mano un accesorio como por revisar');
  set local session_replication_role = replica;
  update public.ot_accesorios set verificado = false, verificado_en = null, verificado_por = null where id = current_setting('prueba.porta')::uuid;
  set local session_replication_role = origin;
end $$;

-- 6. Nadie escribe las tablas por la API -------------------------------------------------
do $$
begin
  perform pg_temp.como('oficina');
  perform test.debe_fallar(format($q$insert into public.ot_cambios_de_accesorios (orden_id, version, motivo, cambios, aviso, huella, creado_por)
                                    values (%L, 9, 'Por fuera de la función', '{}', 'x', 'x', %L)$q$, current_setting('prueba.ot'), current_setting('prueba.oficina')),
    'nadie inserta un cambio por la API', 'permission denied');
  perform test.debe_fallar(format($q$update public.ot_cambio_de_accesorios_frentes set enterado_en = now(), enterado_por = %L where cambio_id = %L$q$,
                                  current_setting('prueba.oficina'), current_setting('prueba.cambio')),
    'nadie marca «Enterado» por la API', 'permission denied');
  -- La ficha de taller ya no agrega accesorios, y dice el camino nuevo.
  perform test.debe_fallar(format($q$insert into public.ot_accesorios (orden_id, orden, descripcion) values (%L, 9, 'POR FUERA')$q$, current_setting('prueba.ot')),
    'la ficha de taller no agrega accesorios a la OT emitida', '«Cambiar accesorios»');
  reset role;
end $$;

-- 7. Quién lee el cambio ---------------------------------------------------------------
do $$
declare v_n integer;
begin
  perform pg_temp.como('almacen');
  select count(*) into v_n from public.cambios_de_accesorios(null, current_setting('prueba.codigo'), null);
  perform test.afirmar(v_n = 3, 'Almacén lee los tres cambios por el código (' || v_n || ')');
  perform test.afirmar((select me_toca and not ve_la_ot from public.cambios_de_accesorios(null, null, current_setting('prueba.cambio')::uuid)),
    'a Almacén le toca marcar, sin abrir la OT');
  perform test.afirmar((select cantidad from public.cambios_de_accesorios_por_enterarme()) = 3, 'en «Te toca» de Almacén hay tres');
  -- Logística ve la OT (`ordenes.ver`): lee el cambio, pero no le toca alinearse.
  perform pg_temp.como('log');
  perform test.afirmar((select not me_toca and mi_frente is null from public.cambios_de_accesorios(null, null, current_setting('prueba.cambio')::uuid)),
    'Logística lee el cambio porque ve la OT, sin «Enterado»');
  -- Portería no ve la OT ni trabaja la unidad.
  perform pg_temp.como('por');
  select count(*) into v_n from public.cambios_de_accesorios(null, current_setting('prueba.codigo'), null);
  perform test.afirmar(v_n = 0, 'Portería no lee el cambio');
  select count(*) into v_n from public.ot_cambios_de_accesorios;
  perform test.afirmar(v_n = 0, 'Portería tampoco lo lee de la tabla');
  perform pg_temp.como('otra_venta');
  perform test.afirmar(coalesce((select cantidad from public.cambios_de_accesorios_por_enterarme()), 0) = 0,
    'al otro vendedor no le toca alinearse');
  reset role;
end $$;

-- 8. «Enterado» --------------------------------------------------------------------------
do $$
declare v_nombre text; v_n integer;
begin
  perform pg_temp.como('almacen');
  v_nombre := public.marcar_enterado_de_los_accesorios(current_setting('prueba.cambio')::uuid);
  perform test.afirmar(v_nombre = 'Almacén', 'Almacén marca «Enterado»: ' || coalesce(v_nombre, 'null'));
  v_nombre := public.marcar_enterado_de_los_accesorios(current_setting('prueba.cambio')::uuid);
  perform test.afirmar(v_nombre = 'Almacén', 'marcarlo otra vez no falla');
  perform test.afirmar((select cantidad from public.cambios_de_accesorios_por_enterarme()) = 2, 'a Almacén le quedan dos');
  perform test.afirmar(not exists (select 1 from public.notificaciones where usuario_id = current_setting('prueba.almacen')::uuid
                                    and origen_id = current_setting('prueba.cambio')::uuid and leida_en is null),
    'su aviso queda leído');
  perform pg_temp.como('log');
  perform test.debe_fallar(format('select public.marcar_enterado_de_los_accesorios(%L)', current_setting('prueba.cambio')),
    'Logística no marca', 'Tu puesto no está');
  reset role;

  -- Las demás áreas del armazón ya marcaron; falta Diseño, que es la última.
  set local session_replication_role = replica;
  update public.ot_cambio_de_accesorios_frentes set enterado_en = now(), enterado_por = current_setting('prueba.gerente')::uuid
   where cambio_id = current_setting('prueba.cambio')::uuid and enterado_en is null and frente <> 'DISENO';
  set local session_replication_role = origin;
  perform pg_temp.como('diseno');
  perform public.marcar_enterado_de_los_accesorios(current_setting('prueba.cambio')::uuid);
  reset role;
  select count(*) into v_n from public.notificaciones
   where usuario_id = current_setting('prueba.oficina')::uuid and origen_id = current_setting('prueba.cambio')::uuid
     and titulo like 'Todas las áreas se alinearon con los accesorios de la OT%';
  perform test.afirmar(v_n = 1, 'con la última área, Administración se entera una vez (' || v_n || ')');
  perform test.afirmar(not exists (select 1 from public.ot_cambio_de_accesorios_frentes
                                    where cambio_id = current_setting('prueba.cambio')::uuid and enterado_en is null),
    'todas las áreas se alinearon');
end $$;

-- 9. Con la OT anulada ya no se cambia ni se marca ------------------------------------
do $$
begin
  set local session_replication_role = replica;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba 578' where id = current_setting('prueba.ot')::uuid;
  set local session_replication_role = origin;
  perform pg_temp.como('oficina');
  perform test.debe_fallar('select pg_temp.cambiar(pg_temp.lista_buena(), 5)', 'con la OT anulada no se cambian', 'la OT está anulada');
  perform pg_temp.como('almacen');
  perform test.debe_fallar(format('select public.marcar_enterado_de_los_accesorios(%L)', current_setting('prueba.cambio3')),
    'con la OT anulada ya no se marca', 'se anuló');
  perform test.afirmar(coalesce((select cantidad from public.cambios_de_accesorios_por_enterarme()), 0) = 0, 'y «Te toca» ya no lo cuenta');
  reset role;
end $$;

do $$ begin raise notice '578 · cambiar accesorios con el taller empezado: todo pasa'; end $$;
rollback;
