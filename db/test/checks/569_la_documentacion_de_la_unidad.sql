-- La documentación de la unidad y el reporte trimestral de PRODUCE (migración
-- 20261216200000; observaciones de Administración, entrega 9, pedidos 39 a 41).
-- Cada paso con su cuenta y `set local role authenticated`: el Tramitador
-- registra la hoja (VIN de 17 caracteres exactos, sin I, O ni Q) y sube lo que
-- entrega el cliente; Contabilidad sube la factura de Metal Work y la tarjeta,
-- y nada más; Gerencia y Administración consultan; Ventas y Requerimientos no
-- ven nada. Un documento no se borra ni se cambia: se retira con su motivo. El
-- armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA569', 'Taller prueba 569') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA569' \gset
select test.crear_usuario('Ada', 'Admin', 'admin569@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Tita', 'Trámites', 'tra569@demo.pe', 'TRAMITADOR', :'sede_id') as tra_id \gset
select test.crear_usuario('Coti', 'Contable', 'con569@demo.pe', 'CONTABILIDAD', :'sede_id') as con_id \gset
select test.crear_usuario('Gera', 'Gerencia', 'ger569@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('Alma', 'Administración', 'adm569@demo.pe', 'ADMINISTRACION', :'sede_id') as adm_id \gset
select test.crear_usuario('Vico', 'Ventas', 'ven569@demo.pe', 'VENDEDOR', :'sede_id') as ven_id \gset
select test.crear_usuario('Rita', 'Requerimientos', 'req569@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset

select test.como_usuario(:'admin_id');
insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990000569', 'QA CLIENTE 569') returning id as cliente_id \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK569_A_26/70', 'QA7-569', 'SEMIRREMOLQUE') returning id as unidad_a \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK569_B_26/70', 'QA8-569', 'CAMION') returning id as unidad_b \gset

select set_config('prueba.tra', :'tra_id', true), set_config('prueba.con', :'con_id', true), set_config('prueba.ger', :'ger_id', true),
       set_config('prueba.adm', :'adm_id', true), set_config('prueba.ven', :'ven_id', true), set_config('prueba.req', :'req_id', true),
       set_config('prueba.unidad_a', :'unidad_a', true), set_config('prueba.unidad_b', :'unidad_b', true),
       set_config('prueba.dua', gen_random_uuid()::text, true), set_config('prueba.fmwp', gen_random_uuid()::text, true),
       set_config('prueba.tarjeta', gen_random_uuid()::text, true), set_config('prueba.otro', gen_random_uuid()::text, true);
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Lo que hace el navegador antes de anotar: sube el archivo a la carpeta de la
-- unidad, a nombre de quien tiene la sesión. Entra por la política del bucket.
create or replace function pg_temp.subir(p_unidad text, p_ext text default 'pdf') returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_unidad)::text || '/' || gen_random_uuid()::text || '.' || p_ext;
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('documentos-unidad', v_ruta, public.usuario_actual()::text,
          jsonb_build_object('mimetype', case p_ext when 'pdf' then 'application/pdf' else 'image/jpeg' end, 'size', 2048));
  return v_ruta;
end;
$$;
create or replace function pg_temp.hoja(p_extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'actividad', 'fabricacion', 'fecha', '2026-02-14', 'producto', '01 remolque tolva volquete de 24m3',
    'tipo_vehiculo', 'semirremolque', 'categoria', 'o4', 'marca', 'metal work', 'modelo', 'nacional',
    'carroceria', 'volquete', 'color', 'rojo', 'largo_m', '9.20', 'ancho_m', '2.60', 'alto_m', '3.90',
    'peso_bruto_kg', '46000', 'peso_neto_kg', '8000', 'vin', '9a8bc123456789012', 'ejes', '3', 'ruedas', '12',
    'tipo_llanta', 'dual - 12 llantas', 'formula_rodante', 'triple (3rd)') || p_extra;
$$;
reset role;

-- 0. Lo que la migración dejó ----------------------------------------------------
select test.afirmar(
  (select not public and file_size_limit = 20971520 from storage.buckets where id = 'documentos-unidad'),
  'el bucket de los documentos de la unidad es privado y admite hasta 20 MB');
select test.afirmar(
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.unidad_documentacion'::regclass, 'public.unidad_documentos'::regclass)),
  'las dos tablas tienen RLS');
select test.afirmar(
  not has_table_privilege('authenticated', 'public.unidad_documentos', 'INSERT')
  and not has_table_privilege('authenticated', 'public.unidad_documentos', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.unidad_documentos', 'DELETE')
  and not has_table_privilege('authenticated', 'public.unidad_documentacion', 'INSERT')
  and not has_table_privilege('authenticated', 'public.unidad_documentacion', 'UPDATE'),
  'nadie escribe las tablas por debajo: solo por sus funciones');
select test.afirmar(
  not has_function_privilege('anon', 'public.guardar_documentacion_unidad(uuid, jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.documentacion_de_unidades(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.documento_unidad_subido(uuid, text)', 'EXECUTE'),
  'anon no llama a nada y el ayudante interno no lo llama la gente');

-- 1. El Tramitador registra la hoja -----------------------------------------------
select test.como_usuario(current_setting('prueba.tra')::uuid);
set local role authenticated;
do $$
declare v_id uuid; v_id2 uuid; d public.unidad_documentacion%rowtype;
begin
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"vin":"9A8BC12345678901"}'))$q$, pg_temp.id('unidad_a')),
    'un VIN de 16 caracteres no entra', '17 caracteres exactos: el que escribiste tiene 16');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"vin":"9A8BC1234567890123"}'))$q$, pg_temp.id('unidad_a')),
    'uno de 18, tampoco', 'tiene 18');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"vin":"9A8BC12345678901O"}'))$q$, pg_temp.id('unidad_a')),
    'con O (se confunde con el cero) no entra', 'sin I, O ni Q');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"peso_neto_kg":"50000"}'))$q$, pg_temp.id('unidad_a')),
    'el peso neto no pasa al bruto', 'peso neto no puede pasar');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"requiere_modificacion":true}'))$q$, pg_temp.id('unidad_a')),
    'la unidad que requiere modificación dice cuál', 'qué modificación requiere');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"fecha":""}'))$q$, pg_temp.id('unidad_a')),
    'sin fecha no sabe en qué trimestre entra', 'trimestre de PRODUCE');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"categoria":"camion"}'))$q$, pg_temp.id('unidad_a')),
    'la categoría va como en la tarjeta', 'N3, O4');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"largo_m":"nueve"}'))$q$, pg_temp.id('unidad_a')),
    'una medida con letras no entra', 'El largo va de 0.01 a 30 m.');
  -- Las reglas de la tabla se dicen con palabras antes de llegar a ella (auditoría de la entrega 9).
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"anio_fabricacion":"2024","anio_modificacion":"2023"}'))$q$, pg_temp.id('unidad_a')),
    'el año de modificación no va antes del de fabricación', 'no puede ser anterior al de fabricación');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"color":"R"}'))$q$, pg_temp.id('unidad_a')),
    'un color de una letra se dice', 'El color va de 2 a 60 caracteres');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"ruedas":"1"}'))$q$, pg_temp.id('unidad_a')),
    'una sola rueda se dice', 'Las ruedas van de 2 a 60');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"largo_m":"0.001"}'))$q$, pg_temp.id('unidad_a')),
    'una medida que se redondea a cero se dice', 'El largo va de 0.01 a 30 m.');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"anio_fabricacion":"1900"}'))$q$, pg_temp.id('unidad_a')),
    'un año de antes de 1950 se dice', 'El año de fabricación va de 1950 a 2100');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"categoria_origen":"x9"}'))$q$, pg_temp.id('unidad_a')),
    'la categoría de origen va como en la tarjeta', 'La categoría de origen');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja('{"ejes_origen":"2.5"}'))$q$, pg_temp.id('unidad_a')),
    'los ejes de origen van enteros', 'Los ejes de origen van de 1 a 12');
  -- Sin pesos (llegan vacíos, '') la hoja entra: la primera versión los convertía a número y caía.
  perform public.guardar_documentacion_unidad(pg_temp.id('unidad_a'), pg_temp.hoja('{"peso_bruto_kg":"","peso_neto_kg":""}'));
  perform test.afirmar((select peso_bruto_kg is null and peso_neto_kg is null from public.unidad_documentacion where unidad_id = pg_temp.id('unidad_a')),
    'la hoja sin pesos se guarda con los pesos vacíos');
  perform public.guardar_documentacion_unidad(pg_temp.id('unidad_a'), pg_temp.hoja('{"peso_neto_kg":""}'));

  v_id := public.guardar_documentacion_unidad(pg_temp.id('unidad_a'), pg_temp.hoja('{"vin":"9a8b-c123 4567 89012"}'));
  select * into d from public.unidad_documentacion where id = v_id;
  perform test.afirmar(d.vin = '9A8BC123456789012' and d.actividad = 'FABRICACION' and d.producto = '01 REMOLQUE TOLVA VOLQUETE DE 24M3'
    and d.categoria = 'O4' and d.carga_util_kg = 38000 and d.largo_m = 9.20 and d.registrado_por = pg_temp.id('tra'),
    'con 17 caracteres entra en mayúsculas, sin guiones ni espacios, y la carga útil sale sola');

  v_id2 := public.guardar_documentacion_unidad(pg_temp.id('unidad_a'),
    pg_temp.hoja('{"requiere_modificacion":true,"modificacion_detalle":"Alargar el chasis 50 cm","vin":""}'));
  select * into d from public.unidad_documentacion where id = v_id2;
  perform test.afirmar(v_id2 = v_id and d.requiere_modificacion and d.modificacion_detalle = 'Alargar el chasis 50 cm' and d.vin is null
    and (select count(*) from public.unidad_documentacion where unidad_id = pg_temp.id('unidad_a')) = 1,
    'la segunda vez corrige la misma hoja (una por unidad), anota la modificación y el VIN puede quedar por asignar');

  perform public.guardar_documentacion_unidad(pg_temp.id('unidad_b'), pg_temp.hoja(
    '{"actividad":"montaje","fecha":"2026-05-03","vin":"3HAMSAAR0FL123456","categoria":"n3","marca_origen":"international","modelo_origen":"7600","anio_fabricacion":"2015","anio_modificacion":"2026","tipo_origen":"camion","categoria_origen":"n3","ejes_origen":"2","ruedas_origen":"6"}'));
  perform test.afirmar((select (tipo_origen, categoria_origen, ejes_origen, ruedas_origen) = ('CAMION', 'N3', 2::smallint, 6::smallint)
                          from public.documentacion_de_unidades(pg_temp.id('unidad_b'))),
    'el montaje guarda el vehículo de origen (tabla II de PRODUCE) en mayúsculas');
  perform test.afirmar((select count(*) from public.documentacion_de_unidades()) = 2
    and (select cliente from public.documentacion_de_unidades(pg_temp.id('unidad_b'))) = 'QA CLIENTE 569'
    and (select documento from public.documentacion_de_unidades(pg_temp.id('unidad_b'))) = '20990000569',
    'el Tramitador lee las dos hojas con el cliente y su RUC, sin leer la tabla de clientes');
  perform test.afirmar((select count(*) from public.unidades where id = pg_temp.id('unidad_a')) = 0,
    'y de verdad no lee la tabla de unidades: lo que ve sale de la función');
  perform test.afirmar((select count(*) from public.documentacion_unidades_para_elegir() where id in (pg_temp.id('unidad_a'), pg_temp.id('unidad_b')) and tiene_hoja) = 2,
    'elige la unidad para abrir su hoja');
end $$;
reset role;

-- 1b. La factura de Metal Work que Contabilidad ya registró en Facturación -------------
-- Una OT de antes de la 20261126760000 no tiene número de unidad (es la 1), y su
-- factura vigente cuenta; la anulada no. Se siembra por debajo: el circuito entero
-- de cotización, OT y factura lo prueban sus propios checks.
set local session_replication_role = replica;
do $$
declare v_cot uuid := gen_random_uuid(); v_fac uuid := gen_random_uuid(); v_anu uuid := gen_random_uuid();
begin
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage)
  values (v_cot, '0569-2026', (select cliente_id from public.unidades where id = pg_temp.id('unidad_b')),
          (select id from public.tipos_carroceria limit 1), 'cot.pdf', 'cot/' || v_cot || '/cot.pdf');
  insert into public.ordenes_trabajo (sede_id, descripcion, cliente_id, unidad_id, cotizacion_pdf_id, numero_de_unidad)
  values ((select id from public.sedes where codigo = 'QA569'), 'OT de antes del número de unidad',
          (select cliente_id from public.unidades where id = pg_temp.id('unidad_b')), pg_temp.id('unidad_b'), v_cot, null);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes,
                                     anulada_en, anulada_por, motivo_anulacion)
  values (v_fac, 'CHK569', v_cot, '0569-2026', 'QA CLIENTE 569', 'E001-569', current_date, current_date, 'PEN', 100,
          'fac/569.pdf', 'fac.pdf', 10, null, null, null),
         (v_anu, 'CHK569', v_cot, '0569-2026', 'QA CLIENTE 569', 'E001-570', current_date, current_date, 'PEN', 100,
          'fac/570.pdf', 'fac.pdf', 10, now(), current_setting('prueba.con')::uuid, 'Anulada para la prueba 569');
  insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
  values (v_fac, 1, 1, 'CHK569', 100), (v_anu, 1, 1, 'CHK569', 100);
end $$;
set local session_replication_role = origin;

select test.como_usuario(current_setting('prueba.tra')::uuid);
set local role authenticated;
select test.afirmar((select facturas_mwp from public.documentacion_de_unidades(pg_temp.id('unidad_b'))) = 'E001-569',
  'el Tramitador ve el número de la factura vigente de la OT sin número de unidad, y no la anulada');
reset role;

-- 2. Los documentos: quién sube cada uno -------------------------------------------
select test.como_usuario(current_setting('prueba.tra')::uuid);
set local role authenticated;
do $$
declare v_ruta text; v_n integer;
begin
  v_ruta := pg_temp.subir('unidad_b');
  perform public.adjuntar_documento_unidad(pg_temp.id('dua'), pg_temp.id('unidad_b'), 'DUA', null, v_ruta, 'dua.pdf');
  perform test.afirmar(public.adjuntar_documento_unidad(pg_temp.id('dua'), pg_temp.id('unidad_b'), 'DUA', null, v_ruta, 'dua.pdf') = pg_temp.id('dua')
    and (select count(*) from public.unidad_documentos where unidad_id = pg_temp.id('unidad_b')) = 1,
    'el Tramitador sube el DUA, y el mismo envío repetido no entra dos veces');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'DUA', null, %L, 'otro.pdf')$q$,
      pg_temp.id('dua'), pg_temp.id('unidad_b'), pg_temp.subir('unidad_b')),
    'con el mismo id y otro archivo dice que ya quedó', 'la primera vez que lo enviaste');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'FACTURA_MWP', null, %L, 'f.pdf')$q$,
      gen_random_uuid(), pg_temp.id('unidad_b'), pg_temp.subir('unidad_b')),
    'la factura de Metal Work no la sube el Tramitador', 'la sube Contabilidad');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'OTRO', null, %L, 'x.pdf')$q$,
      pg_temp.id('otro'), pg_temp.id('unidad_b'), pg_temp.subir('unidad_b')),
    '«Otro» dice qué es', 'Cuenta qué documento es');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'CERTIFICADO_MONTAJE', null, %L, 'x.pdf')$q$,
      gen_random_uuid(), pg_temp.id('unidad_b'), pg_temp.id('unidad_b')::text || '/' || gen_random_uuid()::text || '.pdf'),
    'lo que no está en Storage no se anota', 'no terminó de subir');

  perform test.debe_fallar(format($q$update public.unidad_documentos set clase = 'OTRO' where id = %L$q$, pg_temp.id('dua')),
    'no lo cambia por debajo', 'permission denied');
  perform test.debe_fallar(format($q$delete from public.unidad_documentos where id = %L$q$, pg_temp.id('dua')),
    'ni lo borra', 'permission denied');
  delete from storage.objects where bucket_id = 'documentos-unidad' and name = v_ruta;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 0, 'el archivo anotado no se quita de Storage');
end $$;
reset role;

select test.como_usuario(current_setting('prueba.con')::uuid);
set local role authenticated;
do $$
begin
  perform public.adjuntar_documento_unidad(pg_temp.id('fmwp'), pg_temp.id('unidad_b'), 'FACTURA_MWP', null, pg_temp.subir('unidad_b'), 'F001-1.pdf');
  perform public.adjuntar_documento_unidad(pg_temp.id('tarjeta'), pg_temp.id('unidad_b'), 'TARJETA_PROPIEDAD', null, pg_temp.subir('unidad_b', 'jpg'), 'tarjeta.jpg');
  perform test.afirmar((select documentos from public.documentacion_de_unidades(pg_temp.id('unidad_b'))) = array['DUA', 'FACTURA_MWP', 'TARJETA_PROPIEDAD'],
    'Contabilidad sube la factura de Metal Work y la tarjeta, y ve los tres documentos');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'DUA', null, %L, 'd.pdf')$q$,
      gen_random_uuid(), pg_temp.id('unidad_b'), pg_temp.subir('unidad_b')),
    'pero no el DUA, que es del Tramitador', 'quien lleva los trámites');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja())$q$, pg_temp.id('unidad_a')),
    'ni corrige la hoja', 'No tienes permiso');
  perform test.debe_fallar(format($q$select public.retirar_documento_unidad(%L, 'Lo subió por error')$q$, pg_temp.id('dua')),
    'ni retira el DUA', 'lo retira quien lleva los trámites');
  perform test.afirmar((select count(*) from public.documentacion_unidades_para_elegir() where id = pg_temp.id('unidad_a')) = 1,
    'elige la unidad para subir su factura');
end $$;
reset role;

-- 3. Retirar, no borrar -------------------------------------------------------------
select test.como_usuario(current_setting('prueba.tra')::uuid);
set local role authenticated;
do $$
begin
  perform test.debe_fallar(format($q$select public.retirar_documento_unidad(%L, 'error')$q$, pg_temp.id('dua')),
    'el retiro dice por qué', '10 a 500');
  perform test.debe_fallar(format($q$select public.retirar_documento_unidad(%L, 'La factura no era de esta unidad')$q$, pg_temp.id('fmwp')),
    'el Tramitador no retira la factura de Metal Work', 'la retira Contabilidad');
  perform public.retirar_documento_unidad(pg_temp.id('dua'), 'El DUA era de otro chasis');
  perform test.afirmar(public.retirar_documento_unidad(pg_temp.id('dua'), 'El DUA era de otro chasis') = pg_temp.id('dua')
    and (select documentos from public.documentacion_de_unidades(pg_temp.id('unidad_b'))) = array['FACTURA_MWP', 'TARJETA_PROPIEDAD']
    and (select retirado_por from public.unidad_documentos where id = pg_temp.id('dua')) = pg_temp.id('tra'),
    'retira el DUA con su motivo: sale de los vigentes y queda como evidencia');
  perform test.afirmar((select retiro from public.documentos_de_la_unidad(pg_temp.id('unidad_b')) where id = pg_temp.id('dua')) = 'Tita Trámites'
    and (select count(*) from public.documentos_de_la_unidad(pg_temp.id('unidad_b'))) = 3,
    'la lista de documentos trae lo retirado con el nombre de quien lo retiró');
  perform test.debe_fallar(format($q$select public.retirar_documento_unidad(%L, 'Otro motivo distinto')$q$, pg_temp.id('dua')),
    'lo retirado no se retira otra vez con otro motivo', 'ya estaba retirado');
end $$;
reset role;

-- 4. Quién consulta -----------------------------------------------------------------
select test.como_usuario(current_setting('prueba.ger')::uuid);
set local role authenticated;
do $$
begin
  perform test.afirmar((select count(*) from public.documentacion_de_unidades()) = 2
    and (select count(*) from public.unidad_documentos where unidad_id = pg_temp.id('unidad_b')) = 3,
    'Gerencia consulta las hojas y los documentos, también el retirado');
  perform test.debe_fallar(format($q$select public.guardar_documentacion_unidad(%L, pg_temp.hoja())$q$, pg_temp.id('unidad_a')),
    'Gerencia no registra la hoja', 'No tienes permiso');
  perform test.debe_fallar(format($q$select public.adjuntar_documento_unidad(%L, %L, 'TARJETA_PROPIEDAD', null, 'x', 'x.pdf')$q$, gen_random_uuid(), pg_temp.id('unidad_b')),
    'ni sube documentos', 'quien lleva los trámites');
  perform test.debe_fallar($q$select * from public.documentacion_unidades_para_elegir()$q$,
    'ni abre una hoja nueva', 'No tienes permiso');
end $$;
reset role;

select test.como_usuario(current_setting('prueba.adm')::uuid);
set local role authenticated;
select test.afirmar((select count(*) from public.documentacion_de_unidades()) = 2, 'Administración consulta las hojas');
reset role;

select test.como_usuario(current_setting('prueba.ven')::uuid);
set local role authenticated;
do $$
begin
  perform test.debe_fallar($q$select * from public.documentacion_de_unidades()$q$, 'Ventas no ve la documentación', 'No tienes permiso');
  perform test.afirmar((select count(*) from public.unidad_documentacion) = 0 and (select count(*) from public.unidad_documentos) = 0
    and (select count(*) from storage.objects where bucket_id = 'documentos-unidad') = 0,
    'ni por la tabla, ni sus archivos');
  perform test.debe_fallar(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('documentos-unidad', %L, %L, '{"mimetype":"application/pdf","size":10}')$q$,
      pg_temp.id('unidad_b')::text || '/' || gen_random_uuid()::text || '.pdf', current_setting('prueba.ven')),
    'ni sube archivos', 'row-level security');
end $$;
reset role;

select test.como_usuario(current_setting('prueba.req')::uuid);
set local role authenticated;
select test.afirmar((select count(*) from public.unidad_documentacion) = 0, 'Requerimientos tampoco ve las hojas');
reset role;

-- 5. Lo que se sube va a la carpeta de una unidad que existe -----------------------
select test.como_usuario(current_setting('prueba.tra')::uuid);
set local role authenticated;
do $$
begin
  perform test.debe_fallar(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('documentos-unidad', %L, %L, '{"mimetype":"application/pdf","size":10}')$q$,
      gen_random_uuid()::text || '/' || gen_random_uuid()::text || '.pdf', current_setting('prueba.tra')),
    'no se sube a la carpeta de una unidad que no existe', 'row-level security');
end $$;
reset role;

rollback;
