-- La cotización que no se compró se archiva, con su motivo (migración
-- 20261210600000; observaciones de Administración, entrega 1, 2026-12-10).
-- Administración pidió «archivar las cotizaciones que no se venden»: hoy una
-- cotización aprobada sin OT sigue pidiendo su OT para siempre. Archivarla no la
-- borra ni la anula: sale de lo pendiente y queda tal cual, con quién, cuándo y por qué.
-- Se comprueba, cada paso con la cuenta del puesto y `set local role authenticated`:
--   * la archiva quien la registró (Ventas) o Administración; otro vendedor,
--     Gerencia y Almacén no. La desarchiva Gerencia o Administración; Ventas no;
--   * no se archiva la anulada, la que tiene OT vigente ni la facturada, ni sin
--     motivo de 10 caracteres;
--   * quién y cuándo los pone la base, no quien llama;
--   * archivada, no se revisa, no se anula, no se le carga OT, no se engancha
--     una OT ni se factura;
--   * el mismo envío otra vez dice lo mismo; con otro motivo, que ya quedó;
--   * sus avisos sin leer se dan por leídos;
--   * «Por completar» de las OT ya no la pide;
--   * desarchivada vuelve a pedir su OT, y el reenvío no falla;
--   * `situacion_de_cotizaciones` dice producción y cobro, con montos solo a
--     quien lee los cobros, Administración y Gerencia.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000558', 'PRUEBAS 558 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA558', 'Taller prueba 558') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA558' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente558@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas558@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Otto', 'Ventas', 'ventas2558@demo.pe', 'VENDEDOR', :'sede_id') as ventas2_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina558@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Alfo', 'Almacén', 'almacen558@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Teo', 'Tesorería', 'tesoreria558@demo.pe', 'TESORERIA', :'sede_id') as tesoreria_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000558', 'QA CLIENTE DEL ARCHIVO 558');

select set_config('prueba.sede', :'sede_id', true);
select set_config('prueba.gerente', :'gerente_id', true);
select set_config('prueba.ventas', :'ventas_id', true);
select set_config('prueba.ventas2', :'ventas2_id', true);
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.almacen', :'almacen_id', true);
select set_config('prueba.tesoreria', :'tesoreria_id', true);
select set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000558'), true);
select set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true);
select set_config('prueba.a', gen_random_uuid()::text, true);   -- aprobada sin OT: Ventas la archiva
select set_config('prueba.b', gen_random_uuid()::text, true);   -- por revisar: Administración la archiva
select set_config('prueba.c', gen_random_uuid()::text, true);   -- aprobada con su OT: no se archiva
select set_config('prueba.d', gen_random_uuid()::text, true);   -- aprobada y facturada: no se archiva
select set_config('prueba.e', gen_random_uuid()::text, true);   -- anulada: no se archiva
select set_config('prueba.ot_c', gen_random_uuid()::text, true);
select set_config('prueba.ot_a', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- La carga de una OT desde la cotización, como lo hace Administración.
create function pg_temp.cargar(p_cot text, p_ot text, p_codigo text, p_numero text) returns uuid
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', 'ot/' || p_ot || '/orden.pdf', current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 100}');
  return public.cargar_codigo_y_ot_de_cotizacion(
    p_cot::uuid, p_ot::uuid, p_codigo, p_numero, 'SEMIRREMOLQUE',
    (now() at time zone 'America/Lima')::date + 30, 'ot/' || p_ot || '/orden.pdf', 'orden.pdf', 100);
end $$;

create function pg_temp.cot(p_k text) returns public.cotizaciones_pdf
language sql as $$ select * from public.cotizaciones_pdf where id = current_setting('prueba.' || p_k)::uuid $$;

create function pg_temp.sql_archivar(p_k text, p_motivo text default 'El cliente compró en otro taller (prueba 558)')
returns text language sql as $$
  select format('select public.archivar_cotizacion(%L, %L)', current_setting('prueba.' || p_k), p_motivo)
$$;

-- 1. Ventas sube las cotizaciones, Gerencia aprueba, Administración carga una OT --
do $$
declare
  c record;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  for c in select * from (values
      (current_setting('prueba.a'), 'QA-558-A'), (current_setting('prueba.b'), 'QA-558-B'),
      (current_setting('prueba.c'), 'QA-558-C'), (current_setting('prueba.d'), 'QA-558-D'),
      (current_setting('prueba.e'), 'QA-558-E')) as t(id, numero)
  loop
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                         mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
    values (c.id::uuid, c.numero, current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid, 'cot.pdf',
            'cot/' || c.id || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1);
  end loop;
  reset role;

  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA'
   where id in (current_setting('prueba.a')::uuid, current_setting('prueba.c')::uuid,
                current_setting('prueba.d')::uuid, current_setting('prueba.e')::uuid);
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform pg_temp.cargar(current_setting('prueba.c'), current_setting('prueba.ot_c'), 'QA-558 C', '55801');
  reset role;
end $$;

-- Una OT que Administración registró sin cotización (llegó antes que la venta),
-- con el visto de Gerencia: la que se engancharía.
do $$
declare
  v_ruta text;
begin
  insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
  values (current_setting('prueba.cliente')::uuid, 'QA-558 S', 'Q558S0', 'SEMIRREMOLQUE');
  perform set_config('prueba.ot_suelta', gen_random_uuid()::text, true);
  v_ruta := 'ot/' || current_setting('prueba.ot_suelta') || '/orden.pdf';
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 100}');
  perform public.registrar_orden_sin_cotizacion(
    current_setting('prueba.ot_suelta')::uuid, '55803', current_setting('prueba.cliente')::uuid,
    (select id from public.unidades where codigo_interno = 'QA-558 S'),
    current_setting('prueba.sede')::uuid, null, 'FABRICACION', 'NORMAL',
    'Furgón que el taller empezó antes de la cotización (prueba 558)', null, null, null, null, null, null,
    v_ruta, 'orden.pdf', 100);
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'APROBADA' where id = current_setting('prueba.ot_suelta')::uuid;
  reset role;
end $$;

-- La E se anuló y la D tiene su factura, con un cobro parcial, como las dejan
-- Gerencia, Contabilidad y Tesorería (sin pasar por sus disparadores: aquí se
-- juzga el archivo, no la factura).
do $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.cotizaciones_pdf
     set estado = 'ANULADA', motivo_anulacion = 'Se subió dos veces (prueba 558)',
         anulado_por = current_setting('prueba.gerente')::uuid, anulado_en = now()
   where id = current_setting('prueba.e')::uuid;
  insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero,
                                     fecha_emision, fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo,
                                     tamano_bytes, registrado_por)
  values (gen_random_uuid(), 'QA-558 D', current_setting('prueba.d')::uuid, 'QA-558-D', current_setting('prueba.cliente')::uuid,
          'QA CLIENTE DEL ARCHIVO 558', 'F001-558', current_date, current_date + 30, 'PEN', 1000,
          'facturas/qa558.pdf', 'qa558.pdf', 100, current_setting('prueba.gerente')::uuid);
  insert into public.cobros_factura_venta (id, factura_id, fecha, moneda, monto, cancela, archivo_ruta, archivo_mime,
                                           archivo_tamano, registrado_por)
  select gen_random_uuid(), f.id, current_date, 'PEN', 400, false, 'cobros/qa558.pdf', 'application/pdf', 100,
         current_setting('prueba.tesoreria')::uuid
    from public.facturas_venta f where f.cotizacion_pdf_id = current_setting('prueba.d')::uuid;
  perform set_config('session_replication_role', 'origin', true);
end $$;

-- 2. Quién no la archiva ---------------------------------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_archivar('a'), 'Almacén no archiva una cotización',
    'la archiva quien la registró o Administración');
  reset role;

  perform test.como_usuario(current_setting('prueba.ventas2')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_archivar('a'), 'otro vendedor no archiva la cotización que no registró',
    'la archiva quien la registró o Administración');
  reset role;

  -- Gerencia consulta y desarchiva; archivar no es suyo (D3), ni por la función
  -- ni escribiendo la fila, que su política sí le deja tocar.
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_archivar('a'), 'Gerencia no archiva',
    'la archiva quien la registró o Administración');
  perform test.debe_fallar(format(
    'update public.cotizaciones_pdf set archivada_en = now(), archivada_por = %L, motivo_archivo = %L where id = %L',
    current_setting('prueba.gerente'), 'El cliente compró en otro taller', current_setting('prueba.a')),
    'Gerencia no archiva escribiendo la fila', 'la archiva quien la registró o Administración');
  reset role;

  -- La tabla tampoco se deja escribir a mano: ni Ventas pone otro autor ni otra hora.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format(
    'update public.cotizaciones_pdf set archivada_en = now(), archivada_por = %L, motivo_archivo = %L, monto_venta = 1 where id = %L',
    current_setting('prueba.gerente'), 'El cliente compró en otro taller', current_setting('prueba.a')),
    'archivar no cambia nada más de la cotización', 'hazlo en dos pasos');
  reset role;
end $$;

-- 3. Lo que no se archiva --------------------------------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_archivar('a', 'No va'), 'sin un motivo de 10 caracteres no se archiva', 'al menos 10 caracteres');
  perform test.debe_fallar(pg_temp.sql_archivar('a', repeat('x', 501)), 'el motivo no pasa de 500', 'no pasa de 500');
  perform test.debe_fallar(pg_temp.sql_archivar('c'), 'la que tiene OT vigente no se archiva',
    'la OT 55801-' || extract(year from now() at time zone 'America/Lima') || ' vigente');
  perform test.debe_fallar(pg_temp.sql_archivar('d'), 'la facturada no se archiva, sin decir el número de su factura', 'ya se facturó: una venta');
  perform test.debe_fallar(pg_temp.sql_archivar('e'), 'la anulada no se archiva', 'está anulada');
  reset role;
end $$;

-- 4. Ventas archiva la suya; Administración, la que espera a Gerencia -----------
do $$
declare
  v public.cotizaciones_pdf;
  v_avisos integer;
begin
  -- La B espera a Gerencia: su aviso está sin leer (si la base no lo dejó, se pone uno).
  insert into public.notificaciones (usuario_id, titulo, origen_tabla, origen_id)
  select current_setting('prueba.gerente')::uuid, 'Cotización QA-558-B por revisar', 'cotizaciones_pdf', current_setting('prueba.b')::uuid
   where not exists (select 1 from public.notificaciones where origen_tabla = 'cotizaciones_pdf'
                      and origen_id = current_setting('prueba.b')::uuid and leida_en is null);
  -- Y uno que Ventas ya leyó ayer: al desarchivar sigue leído.
  insert into public.notificaciones (usuario_id, titulo, origen_tabla, origen_id, leida_en)
  values (current_setting('prueba.ventas')::uuid, 'Cotización QA-558-B registrada (prueba 558)', 'cotizaciones_pdf',
          current_setting('prueba.b')::uuid, now() - interval '1 day');

  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.afirmar(public.archivar_cotizacion(current_setting('prueba.a')::uuid,
                                                  '  El cliente compró en otro taller (prueba 558)  ') = 'QA-558-A',
    'Ventas archiva la cotización que registró, y le devuelve su número');
  -- La respuesta se perdió y lo envía otra vez: queda igual, sin error.
  perform test.afirmar(public.archivar_cotizacion(current_setting('prueba.a')::uuid,
                                                  'El cliente compró en otro taller (prueba 558)') = 'QA-558-A',
    'el mismo envío otra vez no falla');
  perform test.debe_fallar(pg_temp.sql_archivar('a', 'Otro motivo distinto (prueba 558)'),
    'con otro motivo dice que ya quedó la primera vez', 'la primera vez que lo enviaste');
  reset role;

  v := pg_temp.cot('a');
  perform test.afirmar(v.archivada_por = current_setting('prueba.ventas')::uuid and v.archivada_en is not null
                       and v.motivo_archivo = 'El cliente compró en otro taller (prueba 558)'
                       and v.estado = 'APROBADA' and v.monto_venta = 9000,
    'quién, cuándo y el motivo los sella la base; lo demás de la cotización queda igual');

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_archivar('a', 'Otro motivo distinto (prueba 558)'),
    'otra persona sabe quién la archivó', 'ya está archivada por');
  perform test.afirmar(public.archivar_cotizacion(current_setting('prueba.b')::uuid,
                                                  'El cliente no respondió en tres semanas') = 'QA-558-B',
    'Administración archiva la que espera a Gerencia');
  reset role;

  select count(*) into v_avisos from public.notificaciones
   where origen_tabla = 'cotizaciones_pdf' and origen_id = current_setting('prueba.b')::uuid and leida_en is null;
  perform test.afirmar(v_avisos = 0, 'los avisos sin leer de la archivada se dan por leídos');

  -- Ventas y Gerencia la ven archivada en la lista, con quién la archivó.
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.afirmar((select archivada_por_nombre is not null and motivo_archivo = 'El cliente no respondió en tres semanas'
                          from public.v_cotizaciones_pdf where id = current_setting('prueba.b')::uuid),
    'la lista dice quién la archivó y por qué');
  reset role;
end $$;

-- 5. Archivada, queda congelada --------------------------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('update public.cotizaciones_pdf set estado = %L where id = %L', 'APROBADA', current_setting('prueba.b')),
    'Gerencia no aprueba la archivada', 'desarchívala antes de revisarla');
  perform test.debe_fallar(format('update public.cotizaciones_pdf set estado = %L, motivo_anulacion = %L where id = %L',
                                  'ANULADA', 'No va (prueba 558)', current_setting('prueba.a')),
    'Gerencia no anula la archivada', 'desarchívala antes de revisarla');
  perform test.debe_fallar(format('update public.cotizaciones_pdf set observacion = %L where id = %L',
                                  'Otra observación (prueba 558)', current_setting('prueba.b')),
    'a la archivada no se le cambia la observación', 'desarchívala antes de revisarla');
  reset role;

  -- La B nunca se revisó: «Quitar» la borraría. Archivada, se conserva.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('delete from public.cotizaciones_pdf where id = %L', current_setting('prueba.b')),
    'quien la registró no quita la archivada', 'se conserva tal cual');
  perform test.debe_fallar(format('update public.cotizaciones_pdf set cliente_id = null where id = %L', current_setting('prueba.b')),
    'a la archivada no se le cambia el cliente', 'desarchívala antes');
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.cargar(%L, %L, %L, %L)', current_setting('prueba.a'),
                                  current_setting('prueba.ot_a'), 'QA-558 A', '55802'),
    'a la archivada no se le carga OT', 'antes de cargarle su OT');
  perform test.debe_fallar(format('select public.confirmar_igv_cotizacion(%L, false)', current_setting('prueba.a')),
    'a la archivada no se le confirma el IGV', 'antes de confirmar su IGV');
  reset role;
end $$;

do $$
begin
  -- Ni por otro camino: la OT que Administración registró sin cotización no se
  -- engancha a la archivada, ni se le registra una factura.
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.enganchar_ot_a_su_cotizacion(%L, %L, 1, %L, %L)',
                                  current_setting('prueba.ot_suelta'), current_setting('prueba.a'),
                                  (select actualizado_en from public.ordenes_trabajo where id = current_setting('prueba.ot_suelta')::uuid),
                                  'La OT llegó antes que su cotización (prueba 558)'),
    'ninguna OT se engancha a la archivada', 'antes de cargarle su OT');
  reset role;
  perform test.debe_fallar(format(
    'insert into public.facturas_venta (id, codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision, '
    || 'fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por) values '
    || '(gen_random_uuid(), %L, %L, %L, %L, %L, current_date, current_date + 30, %L, 100, %L, %L, 100, %L)',
    'QA-558 A', current_setting('prueba.a'), 'QA-558-A', 'QA CLIENTE', 'F001-559', 'PEN', 'f/x.pdf', 'x.pdf',
    current_setting('prueba.gerente')),
    'la archivada no se factura', 'antes de facturarla');
end $$;

-- 6. «Por completar» ya no la pide ---------------------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from public.pendientes_de_las_ot()
                                    where documento = current_setting('prueba.a')::uuid),
    '«Por completar» de las OT no pide la OT de la archivada');
  reset role;

  -- Facturación (Contabilidad) y «Por cobrar» (Tesorería) no esperan su factura.
  perform test.como_usuario(current_setting('prueba.tesoreria')::uuid);
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from public.cotizaciones_para_facturar()
                                    where cotizacion_id = current_setting('prueba.a')::uuid)
                       and exists (select 1 from public.cotizaciones_para_facturar()
                                    where cotizacion_id = current_setting('prueba.d')::uuid),
    'la archivada sale de Facturación y de «Por cobrar»; la facturada sigue');
  reset role;
end $$;

-- 7. Desarchivar ----------------------------------------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.desarchivar_cotizacion(%L)', current_setting('prueba.a')),
    'Almacén no la desarchiva', 'la desarchiva Gerencia o Administración');
  reset role;

  -- Ventas no la devuelve a la lista, ni la suya ni la que archivó Administración.
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.desarchivar_cotizacion(%L)', current_setting('prueba.a')),
    'Ventas no desarchiva la que archivó', 'la desarchiva Gerencia o Administración');
  perform test.debe_fallar(format('select public.desarchivar_cotizacion(%L)', current_setting('prueba.b')),
    'Ventas no desarchiva la que archivó Administración', 'la desarchiva Gerencia o Administración');
  perform test.debe_fallar(format(
    'update public.cotizaciones_pdf set archivada_en = null, archivada_por = null, motivo_archivo = null where id = %L',
    current_setting('prueba.a')),
    'Ventas tampoco escribiendo la fila', 'la desarchiva Gerencia o Administración');
  reset role;

  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  perform test.afirmar(public.desarchivar_cotizacion(current_setting('prueba.a')::uuid) = 'QA-558-A',
    'Gerencia desarchiva');
  perform test.afirmar(public.desarchivar_cotizacion(current_setting('prueba.a')::uuid) = 'QA-558-A',
    'desarchivar otra vez no falla');
  reset role;

  perform test.afirmar((select archivada_en is null and archivada_por is null and motivo_archivo is null from pg_temp.cot('a')),
    'desarchivada, no queda nada del archivo en la fila');

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.afirmar(exists (select 1 from public.pendientes_de_las_ot()
                                where documento = current_setting('prueba.a')::uuid and falta_ot),
    'desarchivada, vuelve a pedir su OT');
  -- Administración desarchiva la B: su aviso vuelve sin leer; el que ya se había leído, no.
  perform test.afirmar(public.desarchivar_cotizacion(current_setting('prueba.b')::uuid) = 'QA-558-B',
    'Administración desarchiva');
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones
                                where origen_tabla = 'cotizaciones_pdf' and origen_id = current_setting('prueba.b')::uuid
                                  and usuario_id = current_setting('prueba.gerente')::uuid and leida_en is null),
    'desarchivada, el aviso que esperaba a Gerencia vuelve sin leer');
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where origen_tabla = 'cotizaciones_pdf' and origen_id = current_setting('prueba.b')::uuid
                                      and usuario_id = current_setting('prueba.ventas')::uuid and leida_en is null),
    'el aviso leído antes de archivar sigue leído');

  perform test.como_usuario(current_setting('prueba.tesoreria')::uuid);
  set local role authenticated;
  perform test.afirmar(exists (select 1 from public.cotizaciones_para_facturar()
                                where cotizacion_id = current_setting('prueba.a')::uuid),
    'desarchivada, vuelve a Facturación');
  reset role;
end $$;

-- 8. Producción y cobro ---------------------------------------------------------
do $$
declare
  v record;
  v_ids uuid[] := array[current_setting('prueba.a')::uuid, current_setting('prueba.c')::uuid, current_setting('prueba.d')::uuid];
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into v from public.situacion_de_cotizaciones(v_ids) where cotizacion = current_setting('prueba.c')::uuid;
  perform test.afirmar(v.en_produccion = 1 and v.entregadas = 0 and v.estado_cobro = 'SIN_FACTURA',
    'la C tiene una unidad en producción y nada facturado');
  select * into v from public.situacion_de_cotizaciones(v_ids) where cotizacion = current_setting('prueba.d')::uuid;
  perform test.afirmar(v.estado_cobro = 'POR_COBRAR' and v.facturas = 1 and v.moneda = 'PEN'
                       and v.facturado = 1000 and v.cobrado = 400 and v.por_cobrar = 8600,
    'la D: venta de 9000, facturado 1000, cobrado 400: faltan 600 de la factura y 8000 por facturar');
  select * into v from public.situacion_de_cotizaciones(v_ids) where cotizacion = current_setting('prueba.a')::uuid;
  perform test.afirmar(v.en_produccion = 0 and v.estado_cobro = 'SIN_FACTURA', 'la A no tiene OT ni factura');
  reset role;

  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  select * into v from public.situacion_de_cotizaciones(v_ids) where cotizacion = current_setting('prueba.d')::uuid;
  perform test.afirmar(v.en_produccion = 0 and v.estado_cobro is null and v.facturas is null and v.moneda is null
                       and v.facturado is null and v.cobrado is null and v.por_cobrar is null,
    'Ventas ve la producción, no el cobro: no lee las facturas ni los cobros');
  reset role;

  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select * from public.situacion_de_cotizaciones(array[%L]::uuid[])', current_setting('prueba.d')),
    'Almacén no pide la situación de las cotizaciones', 'No tienes permiso');
  reset role;

  -- Tesorería lee las aprobadas, con sus montos, y no la que nunca se aprobó.
  perform test.como_usuario(current_setting('prueba.tesoreria')::uuid);
  set local role authenticated;
  select * into v from public.situacion_de_cotizaciones(v_ids) where cotizacion = current_setting('prueba.d')::uuid;
  perform test.afirmar(v.por_cobrar = 8600, 'Tesorería ve lo que falta cobrar de la D');
  perform test.afirmar(not exists (select 1 from public.situacion_de_cotizaciones(array[current_setting('prueba.b')::uuid])),
    'Tesorería no recibe la situación de una cotización que nunca se aprobó');
  reset role;
end $$;

-- Una OT en borrador todavía no entró al taller: no cuenta como en producción.
do $$
declare
  v record;
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'BORRADOR' where id = current_setting('prueba.ot_c')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into v from public.situacion_de_cotizaciones(array[current_setting('prueba.c')::uuid]);
  perform test.afirmar(v.en_produccion = 0 and v.entregadas = 0, 'la OT en borrador no cuenta como en producción');
  reset role;
end $$;

-- La venta facturada a medias no queda «cobrada» porque su factura se cobró.
do $$
declare
  v record;
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.cobros_factura_venta (id, factura_id, fecha, moneda, monto, cancela, archivo_ruta, archivo_mime,
                                           archivo_tamano, registrado_por)
  select gen_random_uuid(), f.id, current_date, 'PEN', 600, true, 'cobros/qa558b.pdf', 'application/pdf', 100,
         current_setting('prueba.tesoreria')::uuid
    from public.facturas_venta f where f.cotizacion_pdf_id = current_setting('prueba.d')::uuid;
  perform set_config('session_replication_role', 'origin', true);
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into v from public.situacion_de_cotizaciones(array[current_setting('prueba.d')::uuid]);
  perform test.afirmar(v.estado_cobro = 'POR_COBRAR' and v.cobrado = 1000 and v.por_cobrar = 8000,
    'la D cobró su factura de 1000, pero la venta es de 9000: sigue por cobrar, con 8000 por facturar');
  reset role;
end $$;

-- 9. Las funciones nuevas: nadie anónimo, y las de disparador solo para el sistema --
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.archivar_cotizacion(uuid, text)', 'execute')
                       and not has_function_privilege('anon', 'public.desarchivar_cotizacion(uuid)', 'execute')
                       and not has_function_privilege('anon', 'public.situacion_de_cotizaciones(uuid[])', 'execute'),
    'anon no ejecuta archivar, desarchivar ni la situación');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.fn_cotizacion_pdf_archivo()', 'execute')
                       and not has_function_privilege('authenticated', 'public.fn_no_va_a_cotizacion_archivada()', 'execute')
                       and not has_function_privilege('authenticated', 'public.fn_cotizacion_archivada_cierra_sus_avisos()', 'execute')
                       and not has_function_privilege('authenticated', 'public.fn_cotizacion_archivada_no_se_quita()', 'execute')
                       and not has_function_privilege('authenticated', 'public.fn_igv_de_cotizacion_archivada_no_cambia()', 'execute'),
    'las funciones de disparador no las llama la gente');
end $$;

rollback;
