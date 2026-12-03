-- La ficha técnica lleva medidas generales y vistas (migración 20261203200000,
-- observación de Diseño del 2026-12-02).
--
-- Con la cuenta de Diseño y `set local role authenticated`, nunca como ADMIN:
--   * cada archivo de la ficha dice qué parte es (MEDIDAS o VISTAS); sin parte,
--     o con una parte que no existe, la base lo rechaza, y un archivo que no es
--     de la ficha no lleva parte;
--   * «Lo que Diseño entrega» da la ficha por entregada solo con las dos partes,
--     y su fecha es la de la última que llegó; al quitar una, vuelve a faltar;
--     dice además desde cuándo está cada parte, para avisar cuál falta;
--   * con dos OT en el código basta que una tenga las dos partes, pero las
--     medidas en una y las vistas en la otra no hacen una ficha;
--   * las fechas se ponen a mano, distintas en cada archivo: en una transacción
--     todas saldrían iguales y la comparación no probaría nada;
--   * quien no es de Diseño (Almacén) no la adjunta, tampoco diciendo la parte.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA541', 'Taller prueba 541') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA541' \gset
select test.crear_usuario('Ada', 'Admin', 'admin541@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Dina', 'Diseño', 'diseno541@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Alan', 'Almacén', 'almacen541@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.almacen', :'almacen_id', true);

select test.como_usuario(:'admin_id');
insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990000541', 'QA CLIENTE 541') returning id as cliente_id \gset
select id as carroceria_id from public.tipos_carroceria where activo order by orden_secuencia limit 1 \gset
insert into public.unidades (cliente_id, codigo_interno, tipo_vehiculo)
values (:'cliente_id', 'CHK541_A_26/41', 'CAMION') returning id as unidad_id \gset
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('8541-2026', :'cliente_id', :'unidad_id', :'carroceria_id', :'sede_id', 'FABRICACION', 'NORMAL', 'Tolva 541', 'APROBADA')
returning id as orden_id \gset
select set_config('prueba.orden', :'orden_id', true);
select set_config('prueba.medidas', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.vistas', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.jpg', true);
select set_config('prueba.otra', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.png', true);
select set_config('prueba.medidas2', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);

-- Lo que hace la pantalla: el archivo a Storage y la fila con su parte.
-- `p_hace`: cuántos minutos atrás se subió, para que cada archivo tenga su hora.
create or replace function pg_temp.adjuntar(p_ruta text, p_parte text, p_quien text, p_hace integer) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', current_setting('prueba.' || p_ruta), current_setting('prueba.' || p_quien), '{"mimetype":"application/pdf","size":4096}'::jsonb);
  insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, creado_en)
  values (current_setting('prueba.orden')::uuid, 'FICHA_VEHICULO', p_parte, p_ruta || '.pdf', current_setting('prueba.' || p_ruta),
          'application/pdf', 4096, current_setting('prueba.' || p_quien)::uuid, now() - make_interval(mins => p_hace));
$$;
create or replace function pg_temp.hace(p_minutos integer) returns timestamptz language sql as $$ select now() - make_interval(mins => p_minutos) $$;
create or replace function pg_temp.ficha_en() returns timestamptz language sql as $$
  select max(ficha_en) from public.lo_que_debe_diseno(array['CHK541_A_26/41']);
$$;
-- Qué partes da por entregadas: «MV», «M», «V» o «».
create or replace function pg_temp.partes() returns text language sql as $$
  select case when max(ficha_medidas_en) is not null then 'M' else '' end || case when max(ficha_vistas_en) is not null then 'V' else '' end
    from public.lo_que_debe_diseno(array['CHK541_A_26/41']);
$$;
grant execute on all functions in schema pg_temp to authenticated;

select test.como_usuario(:'diseno_id');
set local role authenticated;

-- ============================================ 1. Sin nada: la ficha falta
select test.afirmar((select bool_and(tiene_ot) from public.lo_que_debe_diseno(array['CHK541_A_26/41'])), 'el código tiene su OT');
select test.afirmar(pg_temp.ficha_en() is null, 'sin archivos, la ficha técnica falta');

-- ============================================ 2. Cada archivo dice qué parte es
select test.debe_fallar(
  $q$insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
     values (current_setting('prueba.orden')::uuid, 'FICHA_VEHICULO', 'sin-parte.pdf', current_setting('prueba.otra'), 'image/png', 10,
             current_setting('prueba.diseno')::uuid)$q$,
  'una ficha sin decir qué parte es no entra', 'ck_ot_adjunto_parte');
select test.debe_fallar(
  $q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
     values (current_setting('prueba.orden')::uuid, 'FICHA_VEHICULO', 'LOGOS', 'otra-parte.pdf', current_setting('prueba.otra'), 'image/png', 10,
             current_setting('prueba.diseno')::uuid)$q$,
  'ni con una parte que no existe', 'ck_ot_adjunto_parte');

-- ============================================ 3. Con una sola parte todavía falta
select pg_temp.adjuntar('medidas', 'MEDIDAS', 'diseno', 50);
select test.afirmar(
  (select count(*) = 1 from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO' and parte = 'MEDIDAS'),
  'Diseño adjunta las medidas generales');
select test.afirmar(pg_temp.ficha_en() is null, 'con las medidas solas, la ficha sigue faltando: faltan las vistas');
select test.afirmar(pg_temp.partes() = 'M', 'y dice cuál está: las medidas sí, las vistas no');

-- ============================================ 4. Con las dos, entregada, en la fecha de la última
select pg_temp.adjuntar('vistas', 'VISTAS', 'diseno', 40);
select test.afirmar(pg_temp.ficha_en() = pg_temp.hace(40),
  'con medidas y vistas la ficha está entregada, en la fecha de la última parte que llegó (las vistas), no de la primera');
select test.afirmar(pg_temp.partes() = 'MV', 'y da las dos partes por entregadas');
select pg_temp.adjuntar('otra', 'VISTAS', 'diseno', 30);
select test.afirmar(
  (select count(*) = 3 from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO'),
  'una parte puede llevar más de un archivo');
select test.afirmar(pg_temp.ficha_en() = pg_temp.hace(40), 'y otro archivo de una parte que ya estaba no le cambia la fecha a la ficha');

-- ============================================ 5. Al quitar una parte entera, vuelve a faltar
delete from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and ruta_storage = current_setting('prueba.medidas');
select test.afirmar(pg_temp.ficha_en() is null, 'si Diseño quita las medidas, la ficha vuelve a faltar');
select test.afirmar(pg_temp.partes() = 'V', 'y dice que quedan solo las vistas');
reset role;

-- ============================================ 6. Dos OT en el código: las partes de dos OT no se suman
-- La primera OT quedó solo con las vistas. La segunda, de la misma unidad y más nueva, empieza sin ficha.
select test.como_usuario(:'admin_id');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, creado_en)
values ('8542-2026', :'cliente_id', :'unidad_id', :'carroceria_id', :'sede_id', 'FABRICACION', 'NORMAL', 'Tolva 541 bis', 'APROBADA', now() + interval '1 minute')
returning id as orden2_id \gset
select set_config('prueba.orden1', :'orden_id', true);
select set_config('prueba.medidas_ot2', 'ot/' || :'orden2_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.vistas_ot2', 'ot/' || :'orden2_id' || '/ficha-' || gen_random_uuid() || '.jpg', true);
select test.como_usuario(:'diseno_id');
set local role authenticated;
select test.afirmar(pg_temp.ficha_en() is null and pg_temp.partes() = 'V',
  'con una segunda OT sin ficha, el código dice lo que tiene la más avanzada: las vistas');
select set_config('prueba.orden', :'orden2_id', true);
select pg_temp.adjuntar('medidas_ot2', 'MEDIDAS', 'diseno', 20);
select test.afirmar(pg_temp.ficha_en() is null,
  'las vistas en una OT y las medidas en la otra no hacen una ficha');
select test.afirmar(pg_temp.partes() = 'M', 'a igualdad de partes, dice lo de la OT más nueva: tiene las medidas y le faltan las vistas');
select pg_temp.adjuntar('vistas_ot2', 'VISTAS', 'diseno', 10);
select test.afirmar(pg_temp.partes() = 'MV' and pg_temp.ficha_en() = pg_temp.hace(10),
  'con las dos partes en una OT la ficha está entregada, en la fecha de su última parte, aunque a la otra OT le falten las medidas');
select set_config('prueba.orden', current_setting('prueba.orden1'), true);
select pg_temp.adjuntar('medidas2', 'MEDIDAS', 'diseno', 5);
select test.afirmar(pg_temp.ficha_en() = pg_temp.hace(10),
  'y si después se completa también la otra OT, la fecha sigue siendo la de la primera que estuvo completa');
reset role;

-- ============================================ 7. Quien no es de Diseño no la adjunta
select test.como_usuario(:'almacen_id');
set local role authenticated;
select test.debe_fallar(
  format($q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
            values (%L, 'FICHA_VEHICULO', 'MEDIDAS', 'ajena.pdf', %L, 'application/pdf', 10, %L)$q$,
         current_setting('prueba.orden'), 'ot/' || current_setting('prueba.orden') || '/ficha-' || gen_random_uuid() || '.pdf',
         current_setting('prueba.almacen')),
  'Almacén no adjunta la ficha técnica, tampoco diciendo la parte', 'row-level security');
reset role;

-- ============================================ 8. Solo la ficha lleva parte
select test.como_usuario(:'admin_id');
select test.debe_fallar(
  format($q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
            values (%L, 'ORDEN', 'VISTAS', 'orden.pdf', %L, 'application/pdf', 10, %L)$q$,
         current_setting('prueba.orden'), 'ot/' || current_setting('prueba.orden') || '/' || gen_random_uuid() || '.pdf', :'admin_id'),
  'el PDF de la orden no lleva parte', 'ck_ot_adjunto_parte');

rollback;
