-- La cotización aprobada, sin lo comercial, para quien trabaja por código
-- (migración 20261223100000; plan de las OT en el sistema, entrega 2;
-- StudioGRCI, 2026-12-17: «Sí, en su pantalla por código»). Cada paso con la
-- cuenta del puesto y `set local role authenticated`:
--   * Almacén, la Supervisión general, la Gerencia de Producción y
--     Requerimientos, que no abren la OT, leen por el código qué cotización se
--     aprobó, la OT, la carrocería, la entrega, la ficha y los accesorios;
--   * la función no tiene ninguna columna comercial (precio, moneda, IGV,
--     forma de pago, cliente, archivo) y ninguno de ellos lee la tabla;
--   * el Tramitador la lee solo si la unidad del código tiene un trámite, y no
--     si ese trámite se anuló;
--   * con una corrección por revisar o rechazada que cambia la carrocería y las
--     unidades, por el código y en la OT siguen la carrocería y las unidades de
--     la versión aprobada (archivada antes de la 20261223100000, la carrocería
--     sale de la OT y las unidades quedan vacías);
--   * el operario y Ventas no reciben nada;
--   * la OT anulada ya no muestra su cotización por el código.
-- El armazón lo ponen Ventas, Gerencia y Administración. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000574', 'PRUEBAS 574 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA574', 'Taller prueba 574') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA574' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente574@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas574@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina574@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Alma', 'Almacén', 'almacen574@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Rita', 'Requerimientos', 'rq574@demo.pe', 'REQUERIMIENTOS', :'sede_id') as rq_id \gset
select test.crear_usuario('Gus', 'General', 'supgen574@demo.pe', 'SUPERVISOR_GENERAL', :'sede_id') as supgen_id \gset
select test.crear_usuario('Pia', 'Producción', 'gprod574@demo.pe', 'GERENTE_PRODUCCION', :'sede_id') as gprod_id \gset
select test.crear_usuario('Tita', 'Trámites', 'tra574@demo.pe', 'TRAMITADOR', :'sede_id') as tra_id \gset
select test.crear_usuario('Omar', 'Operario', 'operario574@demo.pe', 'OPERARIO', :'sede_id') as operario_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000574', 'QA CLIENTE DE LA OT 574');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.almacen', :'almacen_id', true),
       set_config('prueba.rq', :'rq_id', true), set_config('prueba.supgen', :'supgen_id', true),
       set_config('prueba.gprod', :'gprod_id', true), set_config('prueba.tra', :'tra_id', true),
       set_config('prueba.operario', :'operario_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000574'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.otra_carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id offset 1 limit 1), true),
       set_config('prueba.tramite', gen_random_uuid()::text, true),
       set_config('prueba.tipo_unidad', (select id::text from public.tramite_tipos where ambito = 'UNIDAD' and activo order by nombre limit 1), true),
       set_config('prueba.cot', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true),
       set_config('prueba.codigo', 'QA574 SR/1', true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- 0. La función no tiene columnas comerciales ------------------------------------
do $$
declare v_args text[];
begin
  select proargnames into v_args from pg_proc where oid = 'public.cotizacion_aprobada_del_codigo(text)'::regprocedure;
  perform test.afirmar(not (v_args && array['monto_venta', 'moneda', 'incluye_igv', 'forma_pago', 'cliente', 'ruta_storage', 'nombre_archivo']),
    'la función no devuelve nada comercial: ' || array_to_string(v_args, ', '));
  perform test.afirmar(not has_function_privilege('anon', 'public.cotizacion_aprobada_del_codigo(text)', 'execute'), 'anon no la ejecuta');
  raise notice '  ok · la función no tiene columnas comerciales y anon no la ejecuta';
end $$;

-- 1. Ventas la sube, Gerencia la aprueba y Administración emite la OT -------------
do $$
declare v_num text; v_ruta text;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades, forma_pago)
  values (current_setting('prueba.cot')::uuid, 'QA-574', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || current_setting('prueba.cot') || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid,
          77777.70, 'USD', 1, '50 % de adelanto y 50 % contra entrega');
  reset role;

  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || current_setting('prueba.ot') || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
    v_num, current_setting('prueba.codigo'), 'SEMIRREMOLQUE', (now() at time zone 'America/Lima')::date + 30, v_ruta,
    'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"},{"seccion":"CHASIS","detalle":"Tolva de 3 mm"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"2","unidad":"unid","incluye":true},{"descripcion":"Toldo","cantidad":"1","unidad":"unid","incluye":false}]'::jsonb);
  reset role;
  perform set_config('prueba.ot_numero', v_num, true);
  raise notice '  ok · la OT % sale de la cotización aprobada', v_num;
end $$;

-- 2. Quien trabaja por código la lee, sin abrir la OT ni la tabla -----------------
do $$
declare v_quien text; v record; v_n int;
begin
  foreach v_quien in array array['almacen', 'rq', 'supgen', 'gprod'] loop
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
    perform test.afirmar(v_n = 1, v_quien || ' recibe la cotización del código');
    -- Escrito de otra manera (minúsculas, espacios de sobra) es el mismo código.
    select * into v from public.cotizacion_aprobada_del_codigo('  qa574   sr/1 ');
    perform test.afirmar(v.cotizacion_numero = 'QA-574', v_quien || ' lee el número de la cotización: ' || coalesce(v.cotizacion_numero, 'nada'));
    perform test.afirmar(v.orden_numero = current_setting('prueba.ot_numero'), v_quien || ' lee la OT');
    perform test.afirmar(v.version = 1 and v.aprobada_en is not null and v.aprobada_por is not null, v_quien || ' lee versión, cuándo y qué puesto la aprobó');
    perform test.afirmar(v.estado_de_la_correccion is null, v_quien || ': sin corrección');
    perform test.afirmar(v.fecha_entrega is not null and v.carroceria is not null, v_quien || ' lee la entrega y la carrocería');
    perform test.afirmar(jsonb_array_length(v.ficha) = 2 and v.ficha -> 1 ->> 'detalle' = 'Tolva de 3 mm', v_quien || ' lee la ficha en su orden');
    perform test.afirmar(jsonb_array_length(v.accesorios) = 2
      and (v.accesorios -> 0 ->> 'cantidad')::numeric = 2
      and (v.accesorios -> 1 ->> 'incluye_el_accesorio')::boolean = false, v_quien || ' lee los accesorios y cuál no se incluye');
    perform test.afirmar(position('77777' in v::text) = 0 and position('adelanto' in v::text) = 0 and position('574 S.A.C' in v::text) = 0
      and position('QA CLIENTE' in v::text) = 0, v_quien || ' no recibe precio, forma de pago ni cliente');
    -- Lo de antes sigue cerrado: ni la tabla ni la OT.
    select count(*) into v_n from public.cotizaciones_pdf;
    perform test.afirmar(v_n = 0, v_quien || ' no lee la tabla de cotizaciones');
    select count(*) into v_n from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
    perform test.afirmar(v_n = 0, v_quien || ' sigue sin abrir la OT');
    reset role;
  end loop;
  raise notice '  ok · Almacén, Requerimientos, Supervisión general y Gerencia de Producción leen la cotización por el código, sin lo comercial';
end $$;

-- 3. El operario y Ventas no reciben nada ----------------------------------------
do $$
declare v_quien text; v_n int;
begin
  foreach v_quien in array array['operario', 'ventas'] loop
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
    perform test.afirmar(v_n = 0, v_quien || ' no recibe la cotización por el código');
    reset role;
  end loop;
  raise notice '  ok · el operario y Ventas no la reciben por el código';
end $$;

-- 4. El Tramitador, solo con un trámite de esa unidad ----------------------------
do $$
declare v_n int; v_unidad uuid;
begin
  select o.unidad_id into v_unidad from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform test.como_usuario(current_setting('prueba.tra')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v_n = 0, 'sin trámite de la unidad, el Tramitador no la recibe');
  perform public.tramites_registrar(current_setting('prueba.tramite')::uuid, current_setting('prueba.tipo_unidad')::uuid, v_unidad,
    current_setting('prueba.ot')::uuid, 'Tarjeta de la unidad 574', null, null, null, null, null);
  select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v_n = 1, 'con el trámite de la unidad, el Tramitador la recibe');
  select count(*) into v_n from public.cotizacion_aprobada_del_codigo('OTRO CODIGO 574');
  perform test.afirmar(v_n = 0, 'el de otro código, no');
  -- Registrado por error: lo pide anular y Gerencia lo anula. Ya no le abre nada.
  perform public.tramites_pedir_anulacion(current_setting('prueba.tramite')::uuid, 'Se registró en la unidad equivocada (574)');
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform public.tramites_resolver_anulacion(current_setting('prueba.tramite')::uuid, true, null,
    (select t.anulacion_pedida_en from public.tramites t where t.id = current_setting('prueba.tramite')::uuid));
  reset role;
  perform test.afirmar((select estado = 'ANULADO' from public.tramites where id = current_setting('prueba.tramite')::uuid),
    'Gerencia anuló el trámite');
  perform test.como_usuario(current_setting('prueba.tra')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v_n = 0, 'con el trámite anulado, el Tramitador ya no la recibe');
  reset role;
  raise notice '  ok · el Tramitador la lee solo del código de una unidad con un trámite vigente';
end $$;

-- 4b. Una corrección que cambia la carrocería y las unidades no se ve hasta aprobarse
do $$
declare
  v record;
  v_n int;
  v_aprobada constant text := (select nombre from public.tipos_carroceria where id = current_setting('prueba.carroceria')::uuid);
begin
  perform test.afirmar(current_setting('prueba.otra_carroceria', true) is not null
                       and current_setting('prueba.otra_carroceria') <> current_setting('prueba.carroceria'),
    'hay otra carrocería en el catálogo para la corrección');
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf
     set tipo_carroceria_id = current_setting('prueba.otra_carroceria')::uuid, cantidad_unidades = 3,
         motivo_correccion = 'El cliente pidió otra carrocería y tres unidades',
         ruta_storage = 'cot/' || current_setting('prueba.cot') || '/cot-v2.pdf', nombre_archivo = 'cot-v2.pdf', estado = 'POR_REVISAR'
   where id = current_setting('prueba.cot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'la corrección de Ventas entra');
  reset role;
  perform test.afirmar((select tipo_carroceria_id = current_setting('prueba.carroceria')::uuid and cantidad_unidades = 1
                          from public.cotizaciones_pdf_versiones
                         where cotizacion_id = current_setting('prueba.cot')::uuid and version = 1),
    'la versión 1 archivada guarda su carrocería y sus unidades');

  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v.version = 1 and v.estado_de_la_correccion = 'POR_REVISAR' and v.carroceria = v_aprobada and v.cantidad_unidades = 1,
    format('por revisar, Almacén ve la carrocería y las unidades de la versión 1 (ve %s y %s)', v.carroceria, v.cantidad_unidades));
  reset role;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.version = 1 and v.carroceria = v_aprobada and v.cantidad_unidades = 1,
    format('en la OT tampoco sale la carrocería de la corrección (sale %s y %s)', v.carroceria, v.cantidad_unidades));
  reset role;

  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'La carrocería no es la pactada'
   where id = current_setting('prueba.cot')::uuid;
  reset role;
  perform test.como_usuario(current_setting('prueba.rq')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v.version = 1 and v.estado_de_la_correccion = 'RECHAZADA' and v.carroceria = v_aprobada and v.cantidad_unidades = 1,
    'rechazada, Requerimientos sigue viendo la versión 1');
  reset role;

  -- Una versión archivada antes de esta migración no tiene la carrocería ni las
  -- unidades: la carrocería sale de la OT y las unidades quedan vacías.
  update public.cotizaciones_pdf_versiones set tipo_carroceria_id = null, cantidad_unidades = null
   where cotizacion_id = current_setting('prueba.cot')::uuid and version = 1;
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v.carroceria = v_aprobada and v.cantidad_unidades is null,
    format('archivada sin ellas, la carrocería sale de la OT y las unidades quedan vacías (sale %s y %s)', v.carroceria, v.cantidad_unidades));
  reset role;
  raise notice '  ok · la corrección por revisar o rechazada no cambia la carrocería ni las unidades que se ven';
end $$;

-- 5. La OT anulada ya no la muestra por el código --------------------------------
do $$
declare v_n int;
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba 574: se anula' where id = current_setting('prueba.ot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'Gerencia anula la OT');
  reset role;
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.cotizacion_aprobada_del_codigo(current_setting('prueba.codigo'));
  perform test.afirmar(v_n = 0, 'con la OT anulada, Almacén ya no la recibe por el código');
  reset role;
  raise notice '  ok · la OT anulada ya no muestra su cotización por el código';
end $$;

rollback;
