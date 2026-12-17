-- La cotización aprobada va unida a su OT y cada puesto ve lo suyo (migración
-- 20261220100000; plan de las OT en el sistema, entrega 2: «se visualice en
-- planta sin el precio final ni forma de pago, solo le aparezca al área de
-- Gerencias, Admi y conta y tesorería»). Cada paso con la cuenta del puesto y
-- `set local role authenticated`:
--   * Ventas sube la cotización con su forma de pago; en blanco queda vacía y
--     con dos letras no entra;
--   * la planta (Diseño, Supervisión, operario) lee de la OT qué cotización se
--     aprobó, cuándo y quién, y NO el precio, la moneda, el IGV ni la forma de
--     pago; tampoco la tabla, la vista ni la auditoría;
--   * Administración, Contabilidad, Tesorería, Gerencia y Gerencia Comercial sí
--     leen el precio y la forma de pago;
--   * Ventas, en la OT, se queda con lo de la planta (su pantalla es Cotización);
--   * Almacén, que no abre la OT, no recibe nada;
--   * la forma de pago no se cambia sin subir una corrección; con la corrección
--     sí, y mientras Gerencia no la revise la OT muestra la versión aprobada y
--     calla lo comercial de la que espera;
--   * la OT anulada ya no muestra su cotización.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000573', 'PRUEBAS 573 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA573', 'Taller prueba 573') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA573' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente573@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Coco', 'Comercial', 'gcomercial573@demo.pe', 'GERENTE_COMERCIAL', :'sede_id') as gcomercial_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas573@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina573@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Conta', 'Contadora', 'conta573@demo.pe', 'CONTABILIDAD', :'sede_id') as conta_id \gset
select test.crear_usuario('Tere', 'Tesorera', 'teso573@demo.pe', 'TESORERIA', :'sede_id') as teso_id \gset
select test.crear_usuario('Dino', 'Diseño', 'diseno573@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Sara', 'Supervisora', 'sup573@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset
select test.crear_usuario('Omar', 'Operario', 'operario573@demo.pe', 'OPERARIO', :'sede_id') as operario_id \gset
select test.crear_usuario('Alma', 'Almacén', 'almacen573@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin573@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000573', 'QA CLIENTE DE LA OT 573');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.gcomercial', :'gcomercial_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.conta', :'conta_id', true), set_config('prueba.teso', :'teso_id', true),
       set_config('prueba.diseno', :'diseno_id', true), set_config('prueba.sup', :'sup_id', true),
       set_config('prueba.operario', :'operario_id', true), set_config('prueba.almacen', :'almacen_id', true),
       set_config('prueba.admin', :'admin_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000573'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.cot', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- 1. Ventas la sube con su forma de pago ------------------------------------------
do $$
declare v_id uuid; v_forma text;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  -- Con dos letras no entra.
  begin
    v_id := gen_random_uuid();
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                         mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades, forma_pago)
    values (v_id, 'QA-573-X', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
            'cot.pdf', 'cot/' || v_id || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1, ' ab ');
    raise exception 'FALLA: entró una forma de pago de dos letras';
  exception when check_violation then null;
  end;
  -- En blanco queda vacía: es «no se escribió», no un texto.
  v_id := gen_random_uuid();
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades, forma_pago)
  values (v_id, 'QA-573-B', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || v_id || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1, '   ')
  returning forma_pago into v_forma;
  perform test.afirmar(v_forma is null, 'la forma de pago en blanco queda vacía');
  -- La de la prueba, con espacios de sobra que se van.
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades, forma_pago)
  values (current_setting('prueba.cot')::uuid, 'QA-573', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || current_setting('prueba.cot') || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid,
          98765.40, 'USD', 1, '  50 % de adelanto y 50 % contra entrega  ')
  returning forma_pago into v_forma;
  perform test.afirmar(v_forma = '50 % de adelanto y 50 % contra entrega', 'la forma de pago entra sin espacios de sobra: ' || coalesce(v_forma, 'vacía'));
  perform test.afirmar((select forma_pago from public.v_cotizaciones_pdf where id = current_setting('prueba.cot')::uuid) = v_forma,
    'la lista de cotizaciones la trae');
  perform public.confirmar_igv_cotizacion(current_setting('prueba.cot')::uuid, true);
  reset role;
  raise notice '  ok · Ventas sube la cotización con su forma de pago';
end $$;

-- 2. Gerencia la lee y aprueba; Administración emite la OT -------------------------
do $$
declare v_num text; v_ruta text; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.afirmar((select forma_pago from public.v_cotizaciones_pdf where id = current_setting('prueba.cot')::uuid) is not null,
    'Gerencia lee la forma de pago antes de aprobar');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'Gerencia aprueba la cotización');
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || current_setting('prueba.ot') || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
    v_num, 'QA573 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"},{"seccion":"CHASIS","detalle":"Tolva de 3 mm"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true}]'::jsonb);
  reset role;
  raise notice '  ok · Gerencia aprueba y Administración emite la OT %', v_num;
end $$;

-- 3. La planta ve qué se aprobó, y nada de lo comercial ---------------------------
do $$
declare v_quien text; v record; v_n int;
begin
  foreach v_quien in array array['diseno', 'sup', 'operario'] loop
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    select count(*) into v_n from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
    perform test.afirmar(v_n = 1, v_quien || ' recibe la cotización aprobada de su OT');
    select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
    perform test.afirmar(v.numero = 'QA-573' and v.version = 1 and v.aprobada_en is not null and v.aprobada_por is not null
                         and v.estado_de_la_correccion is null and v.cantidad_unidades = 1 and v.carroceria is not null,
      v_quien || ' lee el número, la versión, cuándo y quién la aprobó');
    perform test.afirmar(not v.ve_lo_comercial and v.monto_venta is null and v.moneda is null and v.incluye_igv is null and v.forma_pago is null,
      v_quien || ' NO recibe el precio, la moneda, el IGV ni la forma de pago');
    -- Ni por la tabla, ni por la vista, ni por la auditoría.
    select count(*) into v_n from public.cotizaciones_pdf where id = current_setting('prueba.cot')::uuid;
    perform test.afirmar(v_n = 0, v_quien || ' no lee la tabla de cotizaciones');
    select count(*) into v_n from public.v_cotizaciones_pdf where id = current_setting('prueba.cot')::uuid;
    perform test.afirmar(v_n = 0, v_quien || ' no lee la lista de cotizaciones');
    select count(*) into v_n from public.audit_log where tabla = 'cotizaciones_pdf' and registro_id = current_setting('prueba.cot')::uuid;
    perform test.afirmar(v_n = 0, v_quien || ' no lee la copia de la cotización en la auditoría');
    select count(*) into v_n from public.cotizaciones_pdf_igv where cotizacion_id = current_setting('prueba.cot')::uuid;
    perform test.afirmar(v_n = 0, v_quien || ' no lee el IGV de la cotización');
    reset role;
  end loop;
  raise notice '  ok · Diseño, Supervisión y el operario ven qué se aprobó, sin precio ni forma de pago';
end $$;

-- 4. Quien ve lo comercial lo recibe completo ---------------------------------------
do $$
declare v_quien text; v record;
begin
  foreach v_quien in array array['oficina', 'conta', 'teso', 'gerente', 'gcomercial'] loop
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
    perform test.afirmar(v.numero = 'QA-573' and v.ve_lo_comercial, v_quien || ' ve lo comercial de la OT');
    perform test.afirmar(v.monto_venta = 98765.40 and v.moneda = 'USD' and v.incluye_igv is true
                         and v.forma_pago = '50 % de adelanto y 50 % contra entrega',
      v_quien || ' recibe el precio, la moneda, el IGV y la forma de pago');
    reset role;
  end loop;
  raise notice '  ok · Administración, Contabilidad, Tesorería, Gerencia y Gerencia Comercial ven el precio y la forma de pago';
end $$;

-- 5. Ventas en la OT, como la planta; Almacén, nada ---------------------------------
do $$
declare v record; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.numero = 'QA-573' and not v.ve_lo_comercial and v.monto_venta is null and v.forma_pago is null,
    'Ventas, en la OT, recibe lo de la planta (lo suyo está en Cotización)');
  perform test.afirmar((select forma_pago from public.cotizaciones_pdf where id = current_setting('prueba.cot')::uuid) is not null,
    'Ventas sigue leyendo su cotización en su pantalla');
  reset role;

  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_n = 0, 'Almacén, que no abre la OT, no recibe nada');
  reset role;
  raise notice '  ok · Ventas se queda con lo de la planta en la OT, y quien no ve la OT no recibe nada';
end $$;

-- 6. La forma de pago se cambia corrigiendo la cotización ----------------------------
do $$
declare v record; v_n int;
begin
  -- Sin archivo nuevo, no: ni Ventas ni Gerencia.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  begin
    update public.cotizaciones_pdf set forma_pago = 'Al contado' where id = current_setting('prueba.cot')::uuid;
    raise exception 'FALLA: Ventas cambió la forma de pago sin subir una corrección';
  exception when raise_exception then
    perform test.afirmar(sqlerrm like 'Para corregir la cotización%', 'sin corrección lo dice: ' || sqlerrm);
  end;
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  begin
    update public.cotizaciones_pdf set forma_pago = 'Al contado' where id = current_setting('prueba.cot')::uuid;
    raise exception 'FALLA: Gerencia cambió la forma de pago sin corrección';
  exception when raise_exception then
    perform test.afirmar(sqlerrm like 'Para corregir la cotización%', 'a Gerencia también se lo dice: ' || sqlerrm);
  end;
  reset role;

  -- Con la corrección, sí: versión 2, con otro precio, y vuelve a Gerencia.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf
     set forma_pago = 'Al contado contra entrega', monto_venta = 91000.00, motivo_correccion = 'El cliente cambió la forma de pago',
         ruta_storage = 'cot/' || current_setting('prueba.cot') || '/cot-v2.pdf', nombre_archivo = 'cot-v2.pdf', estado = 'POR_REVISAR'
   where id = current_setting('prueba.cot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'la corrección de Ventas entra');
  perform test.afirmar((select version = 2 and estado = 'POR_REVISAR' and forma_pago = 'Al contado contra entrega'
                          from public.cotizaciones_pdf where id = current_setting('prueba.cot')::uuid),
    'la corrección deja la versión 2 por revisar con la forma de pago nueva');
  reset role;
  -- La versión 1 se archivó con lo comercial con que se aprobó.
  perform test.afirmar((select monto_venta = 98765.40 and moneda = 'USD' and incluye_igv is true
                               and forma_pago = '50 % de adelanto y 50 % contra entrega' and estado_al_archivar = 'APROBADA'
                          from public.cotizaciones_pdf_versiones
                         where cotizacion_id = current_setting('prueba.cot')::uuid and version = 1),
    'la versión 1 archivada guarda su precio, su moneda, su IGV y su forma de pago');

  -- Mientras Gerencia no la revise: vale la versión 1 aprobada, con su precio y su forma de pago.
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.version = 1 and v.estado_de_la_correccion = 'POR_REVISAR' and v.aprobada_en is not null and v.aprobada_por is not null,
    'con una corrección por revisar, la OT muestra la versión 1 aprobada y dice que la corrección espera');
  perform test.afirmar(v.ve_lo_comercial and v.monto_venta = 98765.40 and v.moneda = 'USD' and v.incluye_igv is true
                       and v.forma_pago = '50 % de adelanto y 50 % contra entrega',
    'Administración sigue leyendo el precio y la forma de pago aprobados, no los de la corrección');
  reset role;
  perform test.como_usuario(current_setting('prueba.diseno')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.version = 1 and v.estado_de_la_correccion = 'POR_REVISAR' and v.forma_pago is null and v.monto_venta is null,
    'Diseño lo ve igual, sin lo comercial');
  select count(*) into v_n from public.cotizaciones_pdf_versiones where cotizacion_id = current_setting('prueba.cot')::uuid;
  perform test.afirmar(v_n = 0, 'y no lee la versión archivada con su precio');
  reset role;

  -- Gerencia rechaza la corrección: sigue valiendo la versión 1, y la OT lo dice.
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'El adelanto no es el pactado'
   where id = current_setting('prueba.cot')::uuid;
  reset role;
  perform test.como_usuario(current_setting('prueba.teso')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.version = 1 and v.estado_de_la_correccion = 'RECHAZADA' and v.monto_venta = 98765.40
                       and v.forma_pago = '50 % de adelanto y 50 % contra entrega',
    'rechazada la corrección, la OT dice RECHAZADA y Tesorería sigue con la versión 1');
  reset role;

  -- Ventas vuelve a corregir y Gerencia aprueba: vale la versión 3.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf
     set forma_pago = 'Al contado contra entrega', monto_venta = 98765.40, motivo_correccion = 'Se dejó el precio de antes',
         ruta_storage = 'cot/' || current_setting('prueba.cot') || '/cot-v3.pdf', nombre_archivo = 'cot-v3.pdf', estado = 'POR_REVISAR'
   where id = current_setting('prueba.cot')::uuid;
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  reset role;
  perform test.como_usuario(current_setting('prueba.teso')::uuid);
  set local role authenticated;
  select * into v from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v.version = 3 and v.estado_de_la_correccion is null and v.forma_pago = 'Al contado contra entrega' and v.monto_venta = 98765.40,
    'aprobada la corrección, Tesorería lee la versión 3 con su forma de pago');
  reset role;
  raise notice '  ok · la forma de pago se cambia con una corrección, y la OT muestra la versión que vale';
end $$;

-- 7. La OT anulada ya no muestra su cotización ---------------------------------------
do $$
declare v_n int;
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba 573: se anula' where id = current_setting('prueba.ot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'Gerencia anula la OT');
  select count(*) into v_n from public.cotizacion_aprobada_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_n = 0, 'la OT anulada ya no muestra su cotización');
  reset role;
  raise notice '  ok · la OT anulada ya no muestra su cotización';
end $$;

-- 8. Las puertas de la función --------------------------------------------------------
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.cotizacion_aprobada_de_la_ot(uuid)', 'execute'),
    'anon no ejecuta cotizacion_aprobada_de_la_ot');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.fn_cotizacion_pdf_revision()', 'execute'),
    'la función del disparador no la ejecuta la gente');
  perform test.afirmar((select reloptions::text like '%security_invoker=on%' from pg_class where oid = 'public.v_cotizaciones_pdf'::regclass),
    'la vista de cotizaciones sigue con security_invoker');
  raise notice '  ok · las puertas de la función y de la vista';
end $$;

rollback;
