-- Los avisos que faltaban del dinero y las compras (migración 20270115520000;
-- «Ok, los 16» de StudioGRCI, 2026-12-23). Lo de la OT va en el 599.
--   1. El cobro de una factura se anula: Contabilidad sabe que vuelve a estar
--      por cobrar, y el aviso que decía «cobrada» se da por leído.
--   2. Lo mismo a Logística con el pago de una OC, de la boleta de una parte y
--      de una orden de servicio; el pago de la OC de un área, a esa área.
--   3. El pago de una planilla diaria: a Recursos Humanos, solo si se le había
--      dicho que estaba pagada; el de una parte no se le contó.
--   4. Tesorería paga el SOAT: Administración sabe que ya rige; si anula el
--      pago, que otra vez falta; y si la póliza se anula, Tesorería ya no la paga.
--   5. El recibo de un subcontratista que se anula ya no se paga.
--   6. La OC que Gerencia rechaza o anula la sabe el resto de Logística, o del
--      área si es de un área, y a quien la emitió no le llega dos veces.
--   7. El comprobante adjuntado antes de aprobar el servicio llega a Tesorería
--      al aprobarlo.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`;
-- los documentos que se pagan, como dueño de las tablas. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- clave:puesto:área; Logística, Contabilidad y RR. HH. van con dos cuentas.
  foreach v in array array['ger:GERENTE:GGE', 'log:COMPRADOR:LOG', 'log2:COMPRADOR:LOG', 'conta:CONTABILIDAD:CON', 'conta2:CONTABILIDAD:CON',
                           'tes:TESORERIA:TES', 'rrhh:RECURSOS_HUMANOS:RRH', 'rrhh2:RECURSOS_HUMANOS:RRH', 'ofi:ADMINISTRACION:ADM',
                           'alm:ALMACENERO:ALM', 'req:REQUERIMIENTOS:REQ', 'ven:VENDEDOR:GCO'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 1) || '.600@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 1)), 'Check 600', split_part(v, ':', 1) || '.600@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 2);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 600') = 12, 'se crearon las doce cuentas del check');
  foreach v in array array['fv', 'cobro', 'oc', 'pago', 'oc_parte', 'boleta', 'pago_parte', 'os', 'pago_os', 'os2', 'doc_os', 'pd', 'pp1', 'pp2',
                           'pago_pd1', 'pago_pd2', 'activo', 'soat', 'soat2', 'pago_soat', 'pago_soat2', 'sc', 'rec', 'oc_mala', 'oc_caida',
                           'oc_area', 'oc_area2', 'pago_area', 'rq', 'cot'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', (now() at time zone 'America/Lima')::date::text, true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
end $$;

create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create function pg_temp.txt(p_clave text) returns text language sql as $$ select current_setting('prueba.' || p_clave) $$;
create function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date $$;
create function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.txt(p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.txt(p_clave), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.cierre() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;
-- El archivo que sube quien tiene la sesión, en la carpeta del documento.
create function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.txt(p_carpeta) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;
create function pg_temp.sin_leer(p_quien text, p_titulo text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo and leida_en is null;
$$;
create function pg_temp.le_llega(p_quien text, p_titulo text, p_ruta text, p_cuerpo text) returns void language plpgsql as $$
declare v record;
begin
  select count(*) as n, max(ruta) as ruta, max(cuerpo) as cuerpo into v from public.notificaciones
   where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo and leida_en is null;
  perform test.afirmar(v.n = 1 and v.ruta = p_ruta and v.cuerpo like p_cuerpo,
    format('a %s le llega una vez «%s», abre %s y dice «%s» (llegaron %s, abre %s, dice «%s»)', p_quien, p_titulo, p_ruta, p_cuerpo, v.n, v.ruta, v.cuerpo));
end $$;
create function pg_temp.no_le_llega(p_quien text, p_como text, p_por_que text) returns void language plpgsql as $$
declare v integer := (select count(*) from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo like p_como);
begin
  perform test.afirmar(v = 0, format('%s: a %s no le llega «%s» (llegaron %s)', p_por_que, p_quien, p_como, v));
end $$;

-- ------------------------------------------------------------------ armazón
do $$
declare v_prov uuid; v_cli uuid; v_sub uuid := gen_random_uuid(); v_trab uuid; v text; v_dni text;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK600', 'Plancha de prueba 600', pg_temp.id('cat'), pg_temp.id('und')) returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social)
  select '2060000600' || d, 'PROVEEDOR 600 S.A.C.' from generate_series(0, 9) d where public.ruc_es_valido('2060000600' || d) limit 1
  returning id into v_prov;
  perform set_config('prueba.proveedor', v_prov::text, true);
  insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular) values (v_prov, 'BCP', '1910000600', 'PROVEEDOR 600 S.A.C.');

  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  select 'RUC', '2099060000' || d, 'QA CLIENTE 600' from generate_series(0, 9) d where public.ruc_es_valido('2099060000' || d) limit 1
  returning id into v_cli;
  perform set_config('session_replication_role', 'replica', true);
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, nombre_archivo, ruta_storage, mime_type,
                                       tamano_bytes, registrado_por, monto_venta, moneda)
  values (pg_temp.id('cot'), 'QA-600-1', v_cli, (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1),
          'APROBADA', 'qa-600.pdf', 'cot/' || pg_temp.id('cot') || '/qa-600.pdf', 'application/pdf', 120, pg_temp.id('ven'), 1000, 'USD');
  perform set_config('session_replication_role', 'origin', true);
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision,
                                     fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
  values (pg_temp.id('fv'), 'QA600-V', pg_temp.id('cot'), 'QA-600-1', 'QA CLIENTE 600', 'E001-600', pg_temp.hoy() - 10, pg_temp.hoy(),
          'USD', 1000, 'fv/qa-600.pdf', 'qa-600.pdf', 120, pg_temp.id('conta'));

  -- Un servicio aprobado que Tesorería paga, y otro que todavía espera a Gerencia.
  insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, moneda, codigo_interno,
                                       aprobacion, aprobado_por, aprobado_en, creado_por)
  values (pg_temp.id('os'), 'QA-OS-600', v_prov, 'PROVEEDOR 600 S.A.C.', 'Arenado de prueba', 500, 'PEN', 'QA600-OS', 'APROBADA', pg_temp.id('ger'), now(), pg_temp.id('log')),
         (pg_temp.id('os2'), 'QA-OS-601', v_prov, 'PROVEEDOR 600 S.A.C.', 'Torneado de prueba', 300, 'PEN', 'QA600-OS', 'POR_APROBAR', null, null, pg_temp.id('log'));

  perform pg_temp.como('ofi');
  insert into public.subcontratistas (id, ruc, nombre)
  select v_sub, '1071260000' || d, 'SUBCONTRATISTA 600' from generate_series(0, 9) d where public.ruc_es_valido('1071260000' || d) limit 1;
  insert into public.subcontratos (id, numero, subcontratista_id, codigo_interno, descripcion, moneda, monto)
  values (pg_temp.id('sc'), 'QA-SC-600', v_sub, 'QA600-SC', 'Subcontrato de prueba 600', 'PEN', 1000);

  -- Una planilla de ayer con dos personas.
  insert into public.planillas_diarias (id, numero, fecha, personas, total) values (pg_temp.id('pd'), 'QA-PD-600', pg_temp.hoy() - 1, 2, 300);
  foreach v in array array['pp1:100', 'pp2:200'] loop
    select lpad(n::text, 8, '0') into v_dni from generate_series(79860000, 79860099) n
     where not exists (select 1 from public.trabajadores t where t.dni = lpad(n::text, 8, '0')) limit 1;
    insert into public.trabajadores (nombres, apellidos, dni) values ('Persona', 'Check 600', v_dni) returning id into v_trab;
    insert into public.planilla_diaria_personas (id, planilla_id, trabajador_id, nombre, horas_ordinarias, horas_extras, monto_ordinarias, monto_extras, total)
    values (pg_temp.id(split_part(v, ':', 1)), pg_temp.id('pd'), v_trab, 'Persona Check 600', 8, 0, split_part(v, ':', 2)::numeric, 0, split_part(v, ':', 2)::numeric);
  end loop;
end $$;

-- 1. El cobro que se anula --------------------------------------------------------------------------
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_cobro_factura(pg_temp.id('cobro'), pg_temp.id('fv'), pg_temp.hoy(), 1000, true, 'OP-600', pg_temp.subir('cobros-venta', 'fv'), pg_temp.id('caja'), 3700);
reset role;
select set_config('prueba.t_cobrada', (select titulo from public.notificaciones where usuario_id = pg_temp.id('conta') and origen_id = pg_temp.id('cobro')), true);
select test.afirmar(pg_temp.sin_leer('conta', pg_temp.txt('t_cobrada')) = 1, 'cobrada, a Contabilidad le llega «' || pg_temp.txt('t_cobrada') || '»');
select pg_temp.como('tes');
set local role authenticated;
select public.anular_cobro_factura(pg_temp.id('cobro'), 'El cheque salió sin fondos');
reset role;
select pg_temp.le_llega('conta', 'Cobro anulado: E001-600', '/contabilidad/facturacion#' || pg_temp.txt('fv'),
  'QA CLIENTE 600 · US$ 1,000.00. La factura vuelve a estar por cobrar. Motivo: El cheque salió sin fondos.');
select test.afirmar(pg_temp.sin_leer('conta', pg_temp.txt('t_cobrada')) = 0, 'y el que decía que estaba cobrada se da por leído');
select pg_temp.no_le_llega('tes', 'Cobro anulado%', 'lo anuló Tesorería');
-- Si en vez de cobrarla se anula la factura, ya no hay nada por cobrar; y lo mismo abajo con cada documento.
savepoint anulado;
select pg_temp.como('conta');
set local role authenticated;
select public.anular_factura_venta(pg_temp.id('fv'), 'Salió con el RUC equivocado');
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Cobro anulado: E001-600') = 0, 'anulada la factura, a ' || q || ' se le da por leído «Cobro anulado»') from unnest(array['conta', 'conta2']) q;
rollback to savepoint anulado;
-- Se vuelve a cobrar o a pagar: el que decía que volvía a estar pendiente se da por leído.
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_cobro_factura(gen_random_uuid(), pg_temp.id('fv'), pg_temp.hoy(), 1000, true, 'OP-600B', pg_temp.subir('cobros-venta', 'fv'), pg_temp.id('caja'), 3700);
reset role;
select test.afirmar(pg_temp.sin_leer('conta', 'Cobro anulado: E001-600') = 0, 'cobrada otra vez, «Cobro anulado» se da por leído');

-- 2. El pago de una compra o de un servicio ------------------------------------------------------------
create function pg_temp.comprar(p_oc text, p_quien text, p_factura boolean) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  if p_quien like 'log%' then
    perform public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-600-' || p_oc, 'Planchas para la planta',
      jsonb_build_array(jsonb_build_object('material_id', pg_temp.txt('mat'), 'cantidad', 3, 'precio', 100)), null, 'CONTADO', 0, 'PEN', p_factura, 'PLANTA');
  else
    perform public.emitir_compra_del_area(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-600-' || p_oc, 'Útiles para el área',
      jsonb_build_array(jsonb_build_object('material_id', pg_temp.txt('mat'), 'cantidad', 3, 'precio', 100)), null, 'CONTADO', 0, 'PEN', p_factura, 'OFICINA');
  end if;
  reset role;
  perform pg_temp.cierre();
  perform set_config('prueba.num_' || p_oc, (select public.nombre_de_oc(o.numero, o.referencia) from public.ordenes_compra_materiales o where o.id = pg_temp.id(p_oc)), true);
  perform test.afirmar((select aprobacion = 'POR_APROBAR' from public.ordenes_compra_materiales where id = pg_temp.id(p_oc)), p_oc || ' espera a Gerencia');
end $$;
create function pg_temp.aprobar(p_oc text) returns void language plpgsql as $$
begin
  perform pg_temp.como('ger');
  set local role authenticated;
  perform public.aprobar_compra(pg_temp.id(p_oc));
  reset role;
end $$;
select pg_temp.comprar('oc', 'log', false);
select pg_temp.aprobar('oc');
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('pago'), pg_temp.id('oc'), pg_temp.hoy(), 300, true, 'OP-600', 'B001-600', pg_temp.subir('pagos-compras', 'oc'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'OC pagada: ' || pg_temp.txt('num_oc')) = 1, 'pagada la OC, le llega a ' || q) from unnest(array['log', 'log2']) q;
select pg_temp.como('tes');
set local role authenticated;
select public.anular_pago_compra(pg_temp.id('pago'), 'El banco devolvió la transferencia');
reset role;
select pg_temp.le_llega(q, 'Pago anulado: ' || pg_temp.txt('num_oc'), '/compras/ordenes#oc-' || pg_temp.txt('oc'),
  'PROVEEDOR 600 S.A.C. · S/ 300.00. Vuelve a estar por pagar. Motivo: El banco devolvió la transferencia.') from unnest(array['log', 'log2']) q;
select test.afirmar(pg_temp.sin_leer('log', 'OC pagada: ' || pg_temp.txt('num_oc')) = 0, 'y «OC pagada» se da por leída');
select pg_temp.no_le_llega('ofi', 'Pago anulado: ' || pg_temp.txt('num_oc'), 'Administración no lleva las compras');
savepoint anulado;
select pg_temp.como('ger');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc'), 'El proveedor ya no la entrega');
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado: ' || pg_temp.txt('num_oc')) = 0, 'anulada la OC, a ' || q || ' se le da por leído «Pago anulado»') from unnest(array['log', 'log2']) q;
rollback to savepoint anulado;
-- Se paga otra vez, en dos partes; anulada la primera, la OC vuelve a deber lo que pagaba: la segunda llegó al
-- total contando con ella (20270122100000). Antes el aviso decía «sigue pagada» leyendo la marca guardada,
-- mientras Cuentas por pagar ya le cobraba los S/ 100.00.
select set_config('prueba.pago_b', gen_random_uuid()::text, true);
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('pago_b'), pg_temp.id('oc'), pg_temp.hoy(), 100, false, 'OP-600C', 'B001-600', pg_temp.subir('pagos-compras', 'oc'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado: ' || pg_temp.txt('num_oc')) = 0, 'pagada otra vez, a ' || q || ' se le da por leído «Pago anulado»')
  from unnest(array['log', 'log2']) q;
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_compra(gen_random_uuid(), pg_temp.id('oc'), pg_temp.hoy(), 200, true, 'OP-600D', 'B001-600', pg_temp.subir('pagos-compras', 'oc'), pg_temp.id('caja'), null);
select public.anular_pago_compra(pg_temp.id('pago_b'), 'Era de otra compra');
reset role;
select pg_temp.le_llega('log', 'Pago anulado: ' || pg_temp.txt('num_oc'), '/compras/ordenes#oc-' || pg_temp.txt('oc'),
  'PROVEEDOR 600 S.A.C. · S/ 100.00. Vuelve a estar por pagar. Motivo: Era de otra compra.');
select test.afirmar((select not cancelada and saldo = 100 from public.situacion_de_pago_de_compra(pg_temp.id('oc'))),
  'y es lo que dice Cuentas por pagar: le faltan S/ 100.00');

-- La boleta de una parte.
select pg_temp.comprar('oc_parte', 'log', true);
select pg_temp.aprobar('oc_parte');
select pg_temp.como('log');
set local role authenticated;
do $$
declare v_ruta text := 'compra/' || pg_temp.txt('oc_parte') || '/' || pg_temp.txt('boleta') || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('documentos-compras', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id('boleta'), pg_temp.id('oc_parte'), 'COMPROBANTE', 'boleta.pdf', v_ruta, 'application/pdf', 2048,
          public.usuario_actual(), 'B001-6001', pg_temp.hoy(), 118, true);
end $$;
reset role;
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_parte_con_boleta(pg_temp.id('pago_parte'), pg_temp.id('boleta'), pg_temp.hoy(), 118, 'OP-600P', pg_temp.subir('pagos-compras', 'oc_parte'), pg_temp.id('caja'), null);
select public.anular_pago_parte_con_boleta(pg_temp.id('pago_parte'), 'Se pagó a otra cuenta');
reset role;
select pg_temp.le_llega('log', 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_parte'), '/compras/ordenes#oc-' || pg_temp.txt('oc_parte'),
  'PROVEEDOR 600 S.A.C. · B001-6001 · S/ 118.00. Vuelve a estar por pagar. Motivo: Se pagó a otra cuenta.');
select test.afirmar(pg_temp.sin_leer('log', 'Boleta de una parte pagada: ' || pg_temp.txt('num_oc_parte')) = 0, 'y la boleta pagada se da por leída');
savepoint anulado;
select pg_temp.como('log');
set local role authenticated;
select public.anular_documento_compra(pg_temp.id('boleta'), 'Se subió la de otra compra');
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_parte')) = 0, 'anulada la boleta, a ' || q || ' se le da por leído') from unnest(array['log', 'log2']) q;
rollback to savepoint anulado;
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_parte_con_boleta(gen_random_uuid(), pg_temp.id('boleta'), pg_temp.hoy(), 118, 'OP-600Q', pg_temp.subir('pagos-compras', 'oc_parte'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.sin_leer('log', 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_parte')) = 0, 'pagada otra vez, el del pago anulado también');

-- La OC de un área: a los de esa área que las emiten.
select pg_temp.comprar('oc_area', 'rrhh', false);
select pg_temp.aprobar('oc_area');
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('pago_area'), pg_temp.id('oc_area'), pg_temp.hoy(), 300, true, 'OP-600A', 'B001-601', pg_temp.subir('pagos-compras', 'oc_area'), pg_temp.id('caja'), null);
select public.anular_pago_compra(pg_temp.id('pago_area'), 'Salió de la cuenta equivocada');
reset role;
select pg_temp.le_llega('rrhh', 'Pago anulado: ' || pg_temp.txt('num_oc_area'), '/compras/mi-area#oc-' || pg_temp.txt('oc_area'), '%S/ 300.00. Vuelve a estar por pagar.%');
select test.afirmar(pg_temp.sin_leer('rrhh', 'OC pagada: ' || pg_temp.txt('num_oc_area')) = 0, 'y su «OC pagada» se da por leída');
select pg_temp.no_le_llega('log', 'Pago anulado: ' || pg_temp.txt('num_oc_area'), 'la OC es de Recursos Humanos');
savepoint anulado;
select pg_temp.como('ger');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc_area'), 'Ya no hace falta');
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado: ' || pg_temp.txt('num_oc_area')) = 0, 'anulada la OC del área, a ' || q || ' se le da por leído') from unnest(array['rrhh', 'rrhh2']) q;
rollback to savepoint anulado;
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_compra(gen_random_uuid(), pg_temp.id('oc_area'), pg_temp.hoy(), 300, true, 'OP-600E', 'B001-601', pg_temp.subir('pagos-compras', 'oc_area'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.sin_leer('rrhh', 'Pago anulado: ' || pg_temp.txt('num_oc_area')) = 0
    and pg_temp.sin_leer('rrhh', 'OC pagada: ' || pg_temp.txt('num_oc_area')) = 1, 'pagada otra vez, al área le queda solo que está pagada');

-- Y las boletas de dos partes de la OC de un área: Logística anula una y al área se le cierra esa, no la otra.
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['oc_area3', 'b6003', 'b6004', 'p6003', 'p6004']) k;
select pg_temp.comprar('oc_area3', 'rrhh', true);
select pg_temp.aprobar('oc_area3');
create function pg_temp.parte_pagada_y_anulada(p_numero text, p_monto numeric) returns void language plpgsql as $$
declare v_ruta text := 'compra/' || pg_temp.txt('oc_area3') || '/' || pg_temp.txt('b' || p_numero) || '.pdf';
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('documentos-compras', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id('b' || p_numero), pg_temp.id('oc_area3'), 'COMPROBANTE', 'boleta.pdf', v_ruta, 'application/pdf', 2048,
          public.usuario_actual(), 'B001-' || p_numero, pg_temp.hoy(), p_monto, true);
  reset role;
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.registrar_pago_parte_con_boleta(pg_temp.id('p' || p_numero), pg_temp.id('b' || p_numero), pg_temp.hoy(), p_monto, 'OP-' || p_numero,
    pg_temp.subir('pagos-compras', 'oc_area3'), pg_temp.id('caja'), null);
  perform public.anular_pago_parte_con_boleta(pg_temp.id('p' || p_numero), 'Se pagó a otra cuenta');
  reset role;
end $$;
select pg_temp.parte_pagada_y_anulada('6003', 118);
select pg_temp.le_llega('rrhh', 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_area3'), '/compras/mi-area#oc-' || pg_temp.txt('oc_area3'),
  'PROVEEDOR 600 S.A.C. · B001-6003 · S/ 118.00. Vuelve a estar por pagar. %');
select pg_temp.parte_pagada_y_anulada('6004', 59);
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_area3')) = 2, 'las dos boletas esperan su pago: ' || q)
  from unnest(array['rrhh', 'rrhh2']) q;
select pg_temp.como('log');
set local role authenticated;
select public.anular_documento_compra(pg_temp.id('b6003'), 'Se subió la de otra compra');
reset role;
select pg_temp.le_llega(q, 'Pago anulado de la boleta de una parte: ' || pg_temp.txt('num_oc_area3'), '/compras/mi-area#oc-' || pg_temp.txt('oc_area3'),
  '%B001-6004%') from unnest(array['rrhh', 'rrhh2']) q;

-- La orden de servicio.
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_servicio(pg_temp.id('pago_os'), pg_temp.id('os'), pg_temp.hoy(), 500, true, 'OP-600S', null, pg_temp.subir('pagos-servicio', 'os'), pg_temp.id('caja'), null);
select public.anular_pago_servicio(pg_temp.id('pago_os'), 'Se pagó a otra cuenta del proveedor');
reset role;
select pg_temp.le_llega('log', 'Pago anulado: QA-OS-600', '/compras/servicios#os-' || pg_temp.txt('os'),
  'PROVEEDOR 600 S.A.C. · S/ 500.00. Vuelve a estar por pagar. Motivo: Se pagó a otra cuenta del proveedor.');
select test.afirmar(not exists (select 1 from public.notificaciones where usuario_id = pg_temp.id('log') and origen_id = pg_temp.id('pago_os')
                                   and leida_en is null and titulo not like 'Pago anulado%'), 'y el que decía que estaba pagada se da por leído');
savepoint anulado;
select pg_temp.como('log');
set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('os'), 'ANULADA', 'El servicio ya no se hace');
reset role;
select test.afirmar(pg_temp.sin_leer(q, 'Pago anulado: QA-OS-600') = 0, 'anulado el servicio, a ' || q || ' se le da por leído') from unnest(array['log', 'log2']) q;
rollback to savepoint anulado;
select pg_temp.como('tes');
set local role authenticated;
select public.registrar_pago_servicio(gen_random_uuid(), pg_temp.id('os'), pg_temp.hoy(), 500, true, 'OP-600T', null, pg_temp.subir('pagos-servicio', 'os'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.sin_leer('log', 'Pago anulado: QA-OS-600') = 0, 'pagado otra vez el servicio, el del pago anulado también');

-- 3. La planilla diaria ---------------------------------------------------------------------------------
create function pg_temp.pagar_planilla(p_pago text, p_persona text) returns void language plpgsql as $$
begin
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.registrar_pago_planilla_diaria(pg_temp.id(p_pago), pg_temp.id('pd'), array[pg_temp.id(p_persona)], pg_temp.hoy(), 'OP-' || p_pago,
    pg_temp.subir('planilla-diaria', 'pd'), pg_temp.id('caja'), null);
  reset role;
end $$;
select pg_temp.pagar_planilla('pago_pd1', 'pp1');
select pg_temp.como('tes');
set local role authenticated;
select public.anular_pago_planilla_diaria(pg_temp.id('pago_pd1'), 'Se marcó a la persona equivocada');
reset role;
select pg_temp.no_le_llega('rrhh', 'Pago anulado de la planilla%', 'con una parte pagada no se le había dicho nada');
select set_config('prueba.pago_pd1', gen_random_uuid()::text, true);
select pg_temp.pagar_planilla('pago_pd1', 'pp1');
select pg_temp.pagar_planilla('pago_pd2', 'pp2');
select test.afirmar(pg_temp.sin_leer('rrhh', 'Planilla diaria pagada: QA-PD-600') = 1, 'pagada entera, a Recursos Humanos le llega');
select pg_temp.como('tes');
set local role authenticated;
select public.anular_pago_planilla_diaria(pg_temp.id('pago_pd2'), 'El banco rechazó la transferencia');
reset role;
select pg_temp.le_llega('rrhh', 'Pago anulado de la planilla QA-PD-600', '/planilla-diaria/' || pg_temp.txt('pd'),
  'Una persona quedó sin pago: no entregues su boleta hasta que Tesorería le vuelva a pagar. Motivo: El banco rechazó la transferencia.');
select test.afirmar(pg_temp.sin_leer('rrhh', 'Planilla diaria pagada: QA-PD-600') = 0, 'y «Planilla diaria pagada» se da por leída');
-- Se anula también el de la otra persona: el último vale por el anterior, y los dos se cierran
-- cuando nadie queda sin pago, no con el primero que se vuelve a pagar.
select pg_temp.como('tes');
set local role authenticated;
select public.anular_pago_planilla_diaria(pg_temp.id('pago_pd1'), 'El banco rechazó las dos');
reset role;
select pg_temp.le_llega('rrhh', 'Pago anulado de la planilla QA-PD-600', '/planilla-diaria/' || pg_temp.txt('pd'), '2 personas quedaron sin pago: %');
select set_config('prueba.pago_pd1', gen_random_uuid()::text, true), set_config('prueba.pago_pd2', gen_random_uuid()::text, true);
select pg_temp.pagar_planilla('pago_pd1', 'pp1');
select test.afirmar(pg_temp.sin_leer('rrhh', 'Pago anulado de la planilla QA-PD-600') = 1, 'pagada una de las dos, sigue: la otra espera');
select pg_temp.pagar_planilla('pago_pd2', 'pp2');
select test.afirmar(pg_temp.sin_leer('rrhh', 'Pago anulado de la planilla QA-PD-600') = 0
    and pg_temp.sin_leer('rrhh', 'Planilla diaria pagada: QA-PD-600') = 1, 'pagadas las dos, le queda solo que está pagada');

-- 4. El SOAT -----------------------------------------------------------------------------------------------
select pg_temp.como('ofi');
set local role authenticated;
select public.activos_guardar(pg_temp.id('activo'), true, 'VEHICULO', 'Camioneta pick up', 'Toyota', 'Hilux', 2022, 'Blanco', 'QA6-000', null, null, null, null, null, null, null);
select public.activos_registrar_poliza(pg_temp.id('soat'), pg_temp.id('activo'), 'SOAT', 'Rimac', null, pg_temp.hoy(), pg_temp.hoy() + 365, 180, 'PEN', null, null);
reset role;
select set_config('prueba.t_activo', public.activo_en_texto(pg_temp.id('activo')), true);
select test.afirmar(pg_temp.sin_leer('tes', 'SOAT por pagar: ' || pg_temp.txt('t_activo')) = 1, 'a Tesorería le llega por pagar');
create function pg_temp.pagar_soat(p_pago text, p_poliza text, p_monto numeric, p_cancela boolean) returns void language plpgsql as $$
begin
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.activos_registrar_pago(pg_temp.id(p_pago), pg_temp.id('activo'), pg_temp.id(p_poliza), null, 'SOAT', pg_temp.hoy(), p_monto, 'PEN', null,
    pg_temp.subir('activos', p_pago), 'comprobante.pdf', p_cancela, pg_temp.id('caja'), null);
  reset role;
end $$;
select pg_temp.pagar_soat('pago_soat', 'soat', 100, false);
select pg_temp.le_llega('ofi', 'Pago a cuenta del SOAT: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'Tesorería pagó S/ 100.00 y adjuntó su comprobante. Faltan S/ 80.00. El SOAT vence el ' || to_char(pg_temp.hoy() + 365, 'DD/MM/YYYY') || '.');
select pg_temp.pagar_soat('pago_soat2', 'soat', 80, true);
select test.afirmar(pg_temp.sin_leer('ofi', 'Pago a cuenta del SOAT: ' || pg_temp.txt('t_activo')) = 0, 'cancelado, el que decía cuánto faltaba se da por leído');
select pg_temp.le_llega('ofi', 'SOAT pagado: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'Tesorería pagó S/ 80.00 y adjuntó su comprobante. El SOAT vence el ' || to_char(pg_temp.hoy() + 365, 'DD/MM/YYYY') || '.');
select pg_temp.como('tes');
set local role authenticated;
select public.activos_anular_pago(pg_temp.id('pago_soat2'), 'Era de otro vehículo');
reset role;
select pg_temp.le_llega('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'S/ 80.00. Tesorería lo tiene otra vez por pagar. Motivo: Era de otro vehículo.');
select pg_temp.como('tes');
set local role authenticated;
select public.activos_anular_pago(pg_temp.id('pago_soat'), 'También era de otro');
reset role;
select pg_temp.le_llega('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'S/ 100.00. Tesorería lo tiene otra vez por pagar. Motivo: También era de otro.');
select test.afirmar(pg_temp.sin_leer('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo')) = 1
    and pg_temp.sin_leer('ofi', 'SOAT pagado: ' || pg_temp.txt('t_activo')) = 0
    and pg_temp.sin_leer('ofi', 'Pago a cuenta del SOAT: ' || pg_temp.txt('t_activo')) = 0,
  'anulados los pagos, Administración lo sabe y los que decían «pagado» se dan por leídos');
savepoint otra_vez;
select set_config('prueba.pago_soat3', gen_random_uuid()::text, true);
select pg_temp.pagar_soat('pago_soat3', 'soat', 180, true);
select test.afirmar(pg_temp.sin_leer('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo')) = 0
    and pg_temp.sin_leer('ofi', 'SOAT pagado: ' || pg_temp.txt('t_activo')) = 1, 'pagado otra vez, le queda solo que está pagado');
rollback to savepoint otra_vez;
select pg_temp.como('ofi');
set local role authenticated;
select public.activos_anular_poliza(pg_temp.id('soat'), 'Se cargó mal la fecha');
reset role;
select pg_temp.le_llega('tes', 'SOAT anulado: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'Es el de RIMAC que estaba por pagar: ya no lo pagues. Motivo: Se cargó mal la fecha.');
select test.afirmar(pg_temp.sin_leer('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo')) = 0, 'anulado el SOAT, ya no espera su pago');
-- El que se registró sin su prima: con un pago la ficha dice «Pagado»; sin ninguno, «Por pagar».
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['soat_sp', 'pago_sp1', 'pago_sp2']) k;
select pg_temp.como('ofi');
set local role authenticated;
select public.activos_registrar_poliza(pg_temp.id('soat_sp'), pg_temp.id('activo'), 'SOAT', 'Rimac', null, pg_temp.hoy(), pg_temp.hoy() + 365, null, null, null, null);
reset role;
select pg_temp.pagar_soat('pago_sp1', 'soat_sp', 150, false);
select pg_temp.pagar_soat('pago_sp2', 'soat_sp', 30, false);
select pg_temp.como('tes');
set local role authenticated;
select public.activos_anular_pago(pg_temp.id('pago_sp2'), 'Se pagó de más');
reset role;
select pg_temp.le_llega('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'S/ 30.00. Sigue pagado con sus otros pagos. Motivo: Se pagó de más.');
select pg_temp.como('tes');
set local role authenticated;
select public.activos_anular_pago(pg_temp.id('pago_sp1'), 'Era de otro vehículo');
reset role;
select pg_temp.le_llega('ofi', 'Pago anulado del SOAT: ' || pg_temp.txt('t_activo'), '/activos/' || pg_temp.txt('activo'),
  'S/ 150.00. Tesorería lo tiene otra vez por pagar. Motivo: Era de otro vehículo.');

-- 5. El recibo del subcontratista ----------------------------------------------------------------------------
select pg_temp.como('ofi');
set local role authenticated;
select public.registrar_recibo_honorarios(pg_temp.id('rec'), pg_temp.id('sc'), 'E001-600', pg_temp.hoy(), null, 800, true, pg_temp.subir('subcontratos', 'sc'));
select public.anular_recibo_honorarios(pg_temp.id('rec'), 'El recibo vino con el monto equivocado');
reset role;
select pg_temp.le_llega('tes', 'Recibo anulado: E001-600', '/tesoreria/recibos-por-honorarios',
  'SUBCONTRATISTA 600 · QA-SC-600 · neto S/ 736.00. Ya no lo pagues. Motivo: El recibo vino con el monto equivocado.');
select pg_temp.no_le_llega('ofi', 'Recibo anulado%', 'lo anuló Administración');
-- El que espera que Gerencia apruebe el costo no se le pidió a Tesorería: tampoco se le dice que no lo pague.
do $$ begin
  set local session_replication_role = replica;
  update public.subcontratos set tipo = 'MANO_OBRA', costo_estado = 'POR_APROBAR', costo_pedido_en = now() where id = pg_temp.id('sc');
  set local session_replication_role = origin;
end $$;
select set_config('prueba.rec2', gen_random_uuid()::text, true);
select pg_temp.como('rrhh');
set local role authenticated;
select public.registrar_recibo_honorarios(pg_temp.id('rec2'), pg_temp.id('sc'), 'E001-601', pg_temp.hoy(), null, 800, true, pg_temp.subir('subcontratos', 'sc'));
select public.anular_recibo_honorarios(pg_temp.id('rec2'), 'El recibo vino con el monto equivocado');
reset role;
select pg_temp.no_le_llega('tes', '%E001-601%', 'su costo todavía espera a Gerencia');
-- El que se registró esperando a Gerencia y se pidió pagar cuando aprobó el costo: Tesorería sí lo sabe.
select set_config('prueba.rec3', gen_random_uuid()::text, true);
select pg_temp.como('rrhh');
set local role authenticated;
select public.registrar_recibo_honorarios(pg_temp.id('rec3'), pg_temp.id('sc'), 'E001-602', pg_temp.hoy(), null, 800, true, pg_temp.subir('subcontratos', 'sc'));
reset role;
select pg_temp.como('ger');
set local role authenticated;
select public.subcontratos_decidir_costo(pg_temp.id('sc'), true, 1000, null);
reset role;
select test.afirmar(pg_temp.sin_leer('tes', 'Recibos por pagar: QA-SC-600') = 1, 'aprobado el costo, a Tesorería se le pide pagarlo');
select pg_temp.como('rrhh');
set local role authenticated;
select public.anular_recibo_honorarios(pg_temp.id('rec3'), 'El recibo vino con el monto equivocado');
reset role;
select pg_temp.le_llega('tes', 'Recibo anulado: E001-602', '/tesoreria/recibos-por-honorarios', 'SUBCONTRATISTA 600 · QA-SC-600 · neto S/ 736.00. Ya no lo pagues. %');

-- 6. Gerencia rechaza o anula una OC ----------------------------------------------------------------------------
select pg_temp.comprar('oc_mala', 'log', false);
select pg_temp.como('ger');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc_mala'), 'Precio por encima de la última compra');
reset role;
select pg_temp.le_llega('log2', 'Compra rechazada: ' || pg_temp.txt('num_oc_mala'), '/compras/ordenes',
  'PROVEEDOR 600 S.A.C. La emitió Log Check 600. Motivo: Precio por encima de la última compra.');
select test.afirmar(pg_temp.sin_leer('log', 'Compra rechazada: ' || pg_temp.txt('num_oc_mala')) = 1, 'a quien la emitió, una sola vez');
select pg_temp.comprar('oc_caida', 'log2', false);
select pg_temp.aprobar('oc_caida');
select pg_temp.como('ger');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc_caida'), 'El proveedor ya no tiene la plancha');
reset role;
select pg_temp.le_llega('log', 'Compra anulada: ' || pg_temp.txt('num_oc_caida'), '/compras/ordenes', '%La emitió Log2 Check 600. Motivo: El proveedor ya no tiene la plancha.');
select pg_temp.no_le_llega('ofi', 'Compra %' || pg_temp.txt('num_oc_caida'), 'Administración no lleva las compras');
select pg_temp.comprar('oc_area2', 'conta', false);
select pg_temp.como('ger');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc_area2'), 'No hace falta este mes');
reset role;
select pg_temp.le_llega('conta2', 'Compra rechazada: ' || pg_temp.txt('num_oc_area2'), '/compras/mi-area', '%La emitió Conta Check 600. Motivo: No hace falta este mes.');
select pg_temp.no_le_llega(q, 'Compra rechazada: ' || pg_temp.txt('num_oc_area2'), 'la OC es de Contabilidad') from unnest(array['log', 'log2', 'rrhh']) q;

-- 7. El comprobante adjuntado antes de que Gerencia apruebe el servicio ----------------------------------------------
select pg_temp.como('log');
set local role authenticated;
select public.adjuntar_documento_servicio(pg_temp.id('doc_os'), pg_temp.id('os2'), 'FACTURA', 'F001-600', 'factura.pdf', pg_temp.subir('documentos-servicio', 'os2'));
reset role;
select pg_temp.no_le_llega('tes', 'Comprobante de servicio por pagar: QA-OS-601', 'sin aprobar no se paga');
select pg_temp.como('ger');
set local role authenticated;
select public.aprobar_orden_servicio(pg_temp.id('os2'));
reset role;
select pg_temp.le_llega('tes', 'Comprobante de servicio por pagar: QA-OS-601', '/tesoreria/pagos-de-servicio', 'PROVEEDOR 600 S.A.C. · Factura F001-600%');

rollback;
