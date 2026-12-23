-- Los días sin cambio del dólar se dicen (migración 20270109100000), con el rol
-- real y `set local role authenticated`. Termina en rollback.
--
-- Lo que se arma, todo sin ningún cambio registrado (d = días antes de hoy):
--   d40  una factura en dólares y la cotización en dólares aprobada ese día;
--   d38  otra factura en dólares y la OT de esa cotización, que no tiene código;
--   d25  una factura en soles de una cotización en dólares;
--   d22  un recibo por honorarios y un egreso de caja en dólares;
--   d20  un gasto del mes en dólares que ningún código lleva todavía;
--   d18  tres salidas del almacén en dólares, una cargada a TODOS LOS ACTIVOS,
--        que el Costeo parte en dos líneas y aquí cuenta una vez;
--   d16  lo de tres OT cuya unidad no tiene código, que se costean solas: un
--        gasto aprobado, una salida del almacén en dólares, la merma de esos
--        materiales, un despacho por requerimiento y la salida al vehículo de una
--        OT de mantenimiento;
--   d15  una OS en dólares sin su monto en soles;
--   hoy  una factura en dólares: no es de los días pasados.
-- Y lo que no cuenta: la factura anulada, la de soles con cotización en soles,
-- la cotización sin aprobar, la archivada, la OC rechazada, la OS que ya tiene
-- su monto en soles y la OS anulada (d5 a d8); el egreso en dólares con su
-- propio cambio, el que no es de ningún código, el recibo anulado y el gasto del
-- mes anulado (d6 y d7); la OC en dólares, que ningún cálculo mira por su día, la
-- OT que sí tiene código, el gasto de la OT por aprobar, la salida que volvió
-- entera y la merma de una OT que solo sacó materiales en soles (d5 y d9).
--
-- 1. Contabilidad y Administración reciben la misma lista, aunque Administración
--    no lea alguna de esas tablas; en orden y con sus cuentas.
-- 2. Tesorería, Gerencia (que lo consulta) y Almacén no la reciben.
-- 3. Contabilidad registra el cambio del d40 con su sesión: salen el d40 y el
--    d38, que toma el de nueve días atrás o menos, y quedan los demás.
-- 4. El límite: el cambio de diez días antes ya no alcanza; el de nueve, sí.
-- 5. Con todos registrados no queda ninguno.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000690', 'PRUEBAS 690 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA690', 'Taller prueba de los días sin cambio') on conflict (codigo) do nothing;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['CONTABILIDAD', 'ADMINISTRACION', 'TESORERIA', 'GERENTE', 'ALMACENERO'] loop
    v_id := test.crear_usuario(initcap(v), 'Check 690', lower(v) || '.690@prueba.local', v, (select id from public.sedes where codigo = 'QA690'));
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.hace(p_dias integer) returns date language sql as $$
  select (now() at time zone 'America/Lima')::date - p_dias;
$$;
/** El mediodía de Lima de hace tantos días. */
create or replace function pg_temp.mediodia(p_dias integer) returns timestamptz language sql as $$
  select (pg_temp.hace(p_dias) + time '12:00') at time zone 'America/Lima';
$$;

-- El armazón, sin disparadores: aquí se prueba qué día espera su cambio, no cómo
-- nace cada documento.
set local session_replication_role = replica;
do $$
declare
  v_autor uuid := current_setting('prueba.contabilidad')::uuid;
  v_sede uuid := (select id from public.sedes where codigo = 'QA690');
  v_carroceria uuid := (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1);
  v_cliente uuid;
  v_proveedor uuid := gen_random_uuid();
  v_usd uuid := gen_random_uuid();
  v_pen uuid := gen_random_uuid();
  v_sin uuid := gen_random_uuid();
  v_arc uuid := gen_random_uuid();
  v_persona uuid := gen_random_uuid();
  v_subcontrato uuid := gen_random_uuid();
  v_caja uuid := gen_random_uuid();
  v_material uuid := gen_random_uuid();
  v_unidad uuid := gen_random_uuid();
  v_suelta uuid := gen_random_uuid();
  v_sin_codigo uuid := gen_random_uuid();
  v_mantenimiento uuid := gen_random_uuid();
  v_en_soles uuid := gen_random_uuid();
  v_lista uuid := gen_random_uuid();
  v_pedido uuid := gen_random_uuid();
  v_linea uuid := gen_random_uuid();
  v_devuelta uuid := gen_random_uuid();
begin
  delete from public.tipos_de_cambio;
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000690', 'QA CLIENTE DE LOS DÍAS SIN CAMBIO S.A.C.') returning id into v_cliente;

  insert into public.proveedores (id, numero_documento, razon_social) values (v_proveedor, '20990000698', 'PROVEEDOR 690 S.A.C.');

  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, moneda, monto_venta, nombre_archivo, ruta_storage, creado_en, revisado_en)
  values (v_usd, 'QA-690-USD', v_cliente, v_carroceria, 'APROBADA', 'USD', 1180, 'a.pdf', 'cot/' || v_usd || '/a.pdf', pg_temp.mediodia(44), pg_temp.mediodia(40)),
         (v_pen, 'QA-690-PEN', v_cliente, v_carroceria, 'APROBADA', 'PEN', 1180, 'b.pdf', 'cot/' || v_pen || '/b.pdf', pg_temp.mediodia(8), pg_temp.mediodia(8)),
         (v_sin, 'QA-690-SIN', v_cliente, v_carroceria, 'POR_REVISAR', 'USD', 1180, 'c.pdf', 'cot/' || v_sin || '/c.pdf', pg_temp.mediodia(7), null),
         (v_arc, 'QA-690-ARC', v_cliente, v_carroceria, 'APROBADA', 'USD', 1180, 'd.pdf', 'cot/' || v_arc || '/d.pdf', pg_temp.mediodia(6), pg_temp.mediodia(6));
  update public.cotizaciones_pdf set archivada_en = now(), archivada_por = v_autor, motivo_archivo = 'Archivada en el check 690' where id = v_arc;

  insert into public.facturas_venta (codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision, fecha_vencimiento,
                                     moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por, anulada_en, anulada_por, motivo_anulacion)
  select 'QA-690', c.cot, c.numero, v_cliente, 'QA CLIENTE DE LOS DÍAS SIN CAMBIO S.A.C.', 'F690-' || c.n, pg_temp.hace(c.dias), pg_temp.hace(c.dias),
         c.moneda, 100, 'qa690/f' || c.n || '.pdf', 'f.pdf', 1024, v_autor,
         case when c.anulada then now() end, case when c.anulada then v_autor end, case when c.anulada then 'Anulada en el check 690' end
    from (values (1, v_usd, 'QA-690-USD', 40, 'USD', false),
                 (2, v_usd, 'QA-690-USD', 38, 'USD', false),
                 (3, v_usd, 'QA-690-USD', 25, 'PEN', false),
                 (4, v_usd, 'QA-690-USD', 0, 'USD', false),
                 (5, v_usd, 'QA-690-USD', 5, 'USD', true),
                 (6, v_pen, 'QA-690-PEN', 8, 'PEN', false)) as c(n, cot, numero, dias, moneda, anulada);

  -- Sin código: la que no tiene unidad y la de una unidad sin código. La de
  -- mantenimiento sí lo tiene, el de su número (`codigo_de_costeo_de_la_ot`).
  insert into public.unidades (id) values (v_unidad);
  insert into public.ordenes_trabajo (id, numero, sede_id, cliente_id, unidad_id, tipo_trabajo, estado, descripcion, fecha_registro, cotizacion_pdf_id)
  values (v_suelta, 'QA-690-1', v_sede, v_cliente, null, 'FABRICACION', 'EN_PROCESO', 'Fabricación del check 690', pg_temp.hace(38), v_usd),
         (v_sin_codigo, 'QA-690-2', v_sede, v_cliente, v_unidad, 'FABRICACION', 'EN_PROCESO', 'Fabricación del check 690', pg_temp.hace(9), v_pen),
         (v_en_soles, 'QA-690-3', v_sede, v_cliente, null, 'FABRICACION', 'EN_PROCESO', 'Fabricación del check 690', pg_temp.hace(9), v_pen),
         (v_mantenimiento, '690-2026', v_sede, v_cliente, v_unidad, 'MANTENIMIENTO', 'EN_PROCESO', 'Mantenimiento del check 690', pg_temp.hace(9), v_usd);
  insert into public.ot_gastos_areas (id, orden_id, area_id, tipo, descripcion, fecha, monto, moneda, comprobante_ruta, comprobante_nombre, estado, registrado_por, revisado_por, revisado_en)
  select g.id, v_suelta, (select id from public.areas order by codigo limit 1), 'SERVICIO', 'Gasto en dólares del check 690', pg_temp.hace(g.dias), 30, 'USD',
         'ot/' || v_suelta || '/gastos/' || g.id || '.pdf', 'g.pdf', g.estado, v_autor,
         case when g.estado = 'APROBADO' then v_autor end, case when g.estado = 'APROBADO' then now() end
    from (values (gen_random_uuid(), 16, 'APROBADO'), (gen_random_uuid(), 9, 'PENDIENTE')) as g(id, dias, estado);

  insert into public.ordenes_compra_materiales (numero, referencia, proveedor, moneda, origen, motivo, creado_por, creado_en, aprobacion)
  values ('OC-CHK690-1', 'OC del check 690', 'PROVEEDOR 690 S.A.C.', 'USD', 'DIRECTA', 'Compra directa del check 690', v_autor, pg_temp.mediodia(9), 'NO_REQUERIDA');
  -- Rechazada: su CHECK pide quién, cuándo y por qué.
  insert into public.ordenes_compra_materiales (numero, referencia, proveedor, moneda, origen, motivo, creado_por, creado_en, aprobacion, rechazado_por, rechazado_en, motivo_rechazo)
  values ('OC-CHK690-2', 'OC rechazada del check 690', 'PROVEEDOR 690 S.A.C.', 'USD', 'DIRECTA', 'Compra directa del check 690', v_autor, pg_temp.mediodia(5), 'RECHAZADA', v_autor, now(), 'Rechazada en el check 690');

  insert into public.ordenes_servicio (numero, proveedor_id, proveedor, descripcion, moneda, monto, monto_pen, estado, creado_por, creado_en, anulado_por, anulado_en, motivo_anulacion)
  values ('OS-CHK690-1', v_proveedor, 'PROVEEDOR 690 S.A.C.', 'Servicio en dólares sin cambio', 'USD', 100, null, 'EMITIDA', v_autor, pg_temp.mediodia(15), null, null, null),
         ('OS-CHK690-2', v_proveedor, 'PROVEEDOR 690 S.A.C.', 'Servicio en dólares ya en soles', 'USD', 100, 375, 'EMITIDA', v_autor, pg_temp.mediodia(7), null, null, null),
         ('OS-CHK690-3', v_proveedor, 'PROVEEDOR 690 S.A.C.', 'Servicio en dólares anulado', 'USD', 100, null, 'ANULADA', v_autor, pg_temp.mediodia(6), v_autor, now(), 'Anulado en el check 690');

  -- Los demás gastos en dólares: los lee el Costeo, no una factura ni una OC.
  insert into public.subcontratistas (id, ruc, nombre, creado_por) values (v_persona, '10990006909', 'SUBCONTRATISTA DEL CHECK 690', v_autor);
  insert into public.subcontratos (id, numero, subcontratista_id, codigo_interno, descripcion, moneda, monto, creado_por, creado_en)
  values (v_subcontrato, 'SC-CHK690-1', v_persona, 'QA-690-A', 'Trabajo en dólares del check 690', 'USD', 500, v_autor, pg_temp.mediodia(22));
  insert into public.recibos_honorarios (subcontrato_id, subcontratista_id, numero, fecha_emision, moneda, monto_bruto, archivo_ruta, archivo_mime, archivo_tamano,
                                         registrado_por, anulado_en, anulado_por, motivo_anulacion)
  values (v_subcontrato, v_persona, 'E001-690', pg_temp.hace(22), 'USD', 100, 'qa690/r1.pdf', 'application/pdf', 1024, v_autor, null, null, null),
         (v_subcontrato, v_persona, 'E001-691', pg_temp.hace(7), 'USD', 100, 'qa690/r2.pdf', 'application/pdf', 1024, v_autor, now(), v_autor, 'Anulado en el check 690');

  insert into public.cajas (id, nombre, tipo, moneda, saldo_inicial, fecha_inicio, creado_por) values (v_caja, 'CAJA EN DÓLARES 690', 'EFECTIVO', 'USD', 0, pg_temp.hace(60), v_autor);
  insert into public.movimientos_caja (caja_id, fecha, tipo, monto, descripcion, codigo_interno, tipo_cambio, registrado_por)
  values (v_caja, pg_temp.hace(22), 'EGRESO', 10, 'Egreso de un código sin su cambio', 'QA-690-A', null, v_autor),
         (v_caja, pg_temp.hace(7), 'EGRESO', 10, 'Egreso de un código con su propio cambio', 'QA-690-A', 3.70, v_autor),
         (v_caja, pg_temp.hace(7), 'EGRESO', 10, 'Egreso que no es de ningún código', null, null, v_autor);

  insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, estado, registrado_por, creado_en, motivo_anulacion, anulado_por, anulado_en)
  values (gen_random_uuid(), date_trunc('month', pg_temp.hace(20))::date, 'INTERNET', 'Gasto en dólares del check 690', 50, 'USD', 'HORAS', 'ACTIVO', v_autor, pg_temp.mediodia(20), null, null, null),
         (gen_random_uuid(), date_trunc('month', pg_temp.hace(6))::date, 'INTERNET', 'Gasto anulado del check 690', 50, 'USD', 'HORAS', 'ANULADO', v_autor, pg_temp.mediodia(6), 'Anulado en el check 690', v_autor, now());

  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  values (v_material, 'QA-690-MAT', 'MATERIAL DEL CHECK 690', (select id from public.categorias_material limit 1), (select id from public.unidades_medida limit 1));
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, recibido_por_nombre, codigo_unidad, codigo_interno,
                                             precio_unitario, moneda, registrado_por, registrado_en)
  select gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', v_material, 1, 'Salida del check 690', 'Quien recibe 690', s.codigo, s.codigo, 10, 'USD', v_autor, pg_temp.mediodia(18)
    from (values ('QA-690-A'), ('QA-690-B'), ('TODOS LOS ACTIVOS')) as s(codigo);
  -- Las salidas para las OT de la unidad sin código: las dos del d16 cuentan; la
  -- que volvió entera y la de soles, no.
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, recibido_por_nombre, codigo_unidad, unidad_id, orden_id,
                                             precio_unitario, moneda, registrado_por, registrado_en)
  values (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', v_material, 1, 'Salida del check 690', 'Quien recibe 690', 'UNIDAD SIN CÓDIGO 690', v_unidad, v_sin_codigo, 10, 'USD', v_autor, pg_temp.mediodia(16)),
         (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', v_material, 1, 'Salida del check 690', 'Quien recibe 690', 'UNIDAD SIN CÓDIGO 690', v_unidad, v_mantenimiento, 10, 'USD', v_autor, pg_temp.mediodia(16)),
         (v_devuelta, 'SALIDA', 'SALIDA_GENERAL', v_material, 1, 'Salida del check 690', 'Quien recibe 690', 'UNIDAD SIN CÓDIGO 690', v_unidad, v_sin_codigo, 10, 'USD', v_autor, pg_temp.mediodia(9)),
         (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', v_material, 1, 'Salida del check 690', 'Quien recibe 690', 'SIN UNIDAD 690', null, v_en_soles, 10, 'PEN', v_autor, pg_temp.mediodia(9));
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, devolucion_de, registrado_por, registrado_en)
  values (gen_random_uuid(), 'INGRESO', 'DEVOLUCION', v_material, 1, 'Devolución del check 690', v_devuelta, v_autor, pg_temp.mediodia(9));
  -- El despacho no lleva la OT: la dice su requerimiento.
  insert into public.ot_materiales (id, orden_id, material_id, cantidad) values (v_lista, v_sin_codigo, v_material, 1);
  insert into public.requerimientos_materiales (id, orden_id, area_destino, solicitado_por) values (v_pedido, v_sin_codigo, 'MTZ', v_autor);
  insert into public.requerimiento_material_detalles (id, requerimiento_id, ot_material_id, cantidad_solicitada) values (v_linea, v_pedido, v_lista, 1);
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, requerimiento_detalle_id, responsable_id, codigo_unidad, unidad_id, precio_unitario, moneda, registrado_por, registrado_en)
  values (gen_random_uuid(), 'DESPACHO', 'STOCK', v_material, 1, v_linea, v_autor, 'UNIDAD SIN CÓDIGO 690', v_unidad, 10, 'USD', v_autor, pg_temp.mediodia(16));
  insert into public.ot_mermas (orden_id, porcentaje, motivo, registrado_por, registrado_en)
  values (v_sin_codigo, 5, 'Merma del check 690', v_autor, pg_temp.mediodia(16)), (v_en_soles, 5, 'Merma del check 690', v_autor, pg_temp.mediodia(9));
end $$;
set local session_replication_role = origin;

/** La lista entera en una línea: «d40 1f 1c 0o 0s 0g». */
create or replace function pg_temp.lista() returns text language sql as $$
  select coalesce(string_agg(format('d%s %sf %sc %so %ss %sg', pg_temp.hace(0) - x.fecha, x.facturas, x.cotizaciones, x.ordenes, x.servicios, x.gastos), ' | ' order by x.n), '')
    from (select s.*, row_number() over () as n from public.dias_sin_cambio() s) x;
$$;

set local role authenticated;

-- 1. La misma lista para los dos que lo registran -------------------------------------
select pg_temp.como('contabilidad');
select test.afirmar(pg_temp.lista() = 'd40 1f 1c 0o 0s 0g | d38 1f 0c 1o 0s 0g | d25 1f 0c 0o 0s 0g | d22 0f 0c 0o 0s 2g | d20 0f 0c 0o 0s 1g | d18 0f 0c 0o 0s 3g | d16 0f 0c 0o 0s 5g | d15 0f 0c 0o 1s 0g',
  'Contabilidad recibe los ocho días que esperan, del más antiguo al más reciente, y nada más («' || pg_temp.lista() || '»)');
select pg_temp.como('administracion');
select test.afirmar(pg_temp.lista() = 'd40 1f 1c 0o 0s 0g | d38 1f 0c 1o 0s 0g | d25 1f 0c 0o 0s 0g | d22 0f 0c 0o 0s 2g | d20 0f 0c 0o 0s 1g | d18 0f 0c 0o 0s 3g | d16 0f 0c 0o 0s 5g | d15 0f 0c 0o 1s 0g',
  'Administración recibe la misma lista («' || pg_temp.lista() || '»)');

-- 2. Quien no lo registra, no ----------------------------------------------------------
select pg_temp.como('tesoreria');
select test.debe_fallar('select * from public.dias_sin_cambio()', 'Tesorería no recibe la lista', 'tesoreria.tipo_cambio');
select pg_temp.como('gerente');
select test.debe_fallar('select * from public.dias_sin_cambio()', 'Gerencia consulta el cambio y no lo registra: no recibe la lista', 'tesoreria.tipo_cambio');
select pg_temp.como('almacenero');
select test.debe_fallar('select * from public.dias_sin_cambio()', 'Almacén no recibe la lista', 'tesoreria.tipo_cambio');

-- 3. Un cambio cubre su día y los nueve siguientes ---------------------------------------
select pg_temp.como('contabilidad');
insert into public.tipos_de_cambio (fecha, compra, venta, fuente, registrado_por)
values (pg_temp.hace(40), 3.70, 3.71, 'SUNAT', public.usuario_actual());
select test.afirmar(pg_temp.lista() = 'd25 1f 0c 0o 0s 0g | d22 0f 0c 0o 0s 2g | d20 0f 0c 0o 0s 1g | d18 0f 0c 0o 0s 3g | d16 0f 0c 0o 0s 5g | d15 0f 0c 0o 1s 0g',
  'con el cambio del primer día salen ese y el de dos días después («' || pg_temp.lista() || '»)');

-- 4. El límite de los nueve días ---------------------------------------------------------
insert into public.tipos_de_cambio (fecha, compra, venta, fuente, registrado_por)
values (pg_temp.hace(35), 3.70, 3.71, 'SUNAT', public.usuario_actual());
select test.afirmar(pg_temp.lista() = 'd25 1f 0c 0o 0s 0g | d22 0f 0c 0o 0s 2g | d20 0f 0c 0o 0s 1g | d18 0f 0c 0o 0s 3g | d16 0f 0c 0o 0s 5g | d15 0f 0c 0o 1s 0g', 'el cambio de diez días antes no alcanza («' || pg_temp.lista() || '»)');
insert into public.tipos_de_cambio (fecha, compra, venta, fuente, registrado_por)
values (pg_temp.hace(34), 3.70, 3.71, 'SUNAT', public.usuario_actual());
select test.afirmar(pg_temp.lista() = 'd22 0f 0c 0o 0s 2g | d20 0f 0c 0o 0s 1g | d18 0f 0c 0o 0s 3g | d16 0f 0c 0o 0s 5g | d15 0f 0c 0o 1s 0g', 'el de nueve días antes sí («' || pg_temp.lista() || '»)');

-- 5. Con todos registrados, ninguno -------------------------------------------------------
insert into public.tipos_de_cambio (fecha, compra, venta, fuente, registrado_por)
values (pg_temp.hace(22), 3.70, 3.71, 'SUNAT', public.usuario_actual());
select test.afirmar(pg_temp.lista() = '', 'con todos los días registrados no espera ninguno («' || pg_temp.lista() || '»)');

reset role;

-- 6. La puerta: nadie sin sesión la llama ----------------------------------------------------
select test.afirmar(not has_function_privilege('anon', 'public.dias_sin_cambio()', 'execute')
  and has_function_privilege('authenticated', 'public.dias_sin_cambio()', 'execute'), 'la función es solo para quien inició sesión');

rollback;
