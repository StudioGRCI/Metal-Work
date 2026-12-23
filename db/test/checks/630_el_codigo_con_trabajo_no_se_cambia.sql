-- El código interno que ya lleva trabajo no se cambia (migración 20270103100000).
--   1. Cada columna de texto que se llama «…codigo…» está decidida: o cuenta para el
--      freno, o está en la lista de las que no, con su porqué. La nueva que nadie
--      decidió falla aquí.
--   2. Cada cosa que cuenta frena sola, y anulada, quitada o rechazada ya no.
--   3. «Editar OT» con la cuenta de Administración: da el código a la unidad que no
--      lo tenía, corrige el que nadie usó, y el que ya lleva trabajo no lo cambia
--      ni lo quita; la OT se puede seguir corrigiendo en lo demás.
--   4. Por la API tampoco: Diseño, Ventas y el administrador, que tampoco borra la
--      unidad con trabajo.
--   5. La ventana dice también lo otro que la edición rechaza (la unidad con otra
--      OT, el costo cerrado) y pregunta por el código que ya tiene algo.
--   6. El código corregido se avisa: lo sin leer pasa al nuevo, quien ya leyó el de
--      antes recibe otro; también si se quitó y se dio otro después, o se deshizo.
--   7. Se pregunta con el permiso del cambio, y las funciones de adentro no las
--      llama nadie desde la API.
-- Cada paso con el rol que lo da y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA630', 'Taller prueba 630') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA630' \gset
select set_config('prueba.sede', :'sede_id', true),
       set_config('prueba.administracion', test.crear_usuario('Ana', 'Administración', 'adm630@demo.pe', 'ADMINISTRACION', :'sede_id')::text, true),
       set_config('prueba.diseno', test.crear_usuario('Dora', 'Diseño', 'dis630@demo.pe', 'DISENO', :'sede_id')::text, true),
       set_config('prueba.ventas', test.crear_usuario('Vera', 'Ventas', 'ven630@demo.pe', 'VENDEDOR', :'sede_id')::text, true),
       set_config('prueba.almacen', test.crear_usuario('Alma', 'Almacén', 'alm630@demo.pe', 'ALMACENERO', :'sede_id')::text, true),
       set_config('prueba.baja', test.crear_usuario('Beto', 'De baja', 'baj630@demo.pe', 'DISENO', :'sede_id')::text, true),
       set_config('prueba.admin', test.crear_usuario('Ada', 'Admin', 'admin630@demo.pe', 'ADMIN', :'sede_id')::text, true);

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.codigo(p_unidad text) returns text language sql security definer as $$
  select codigo_interno from public.unidades where id = pg_temp.id(p_unidad);
$$;
-- Lo que lleva, en una frase; y lo que dice la ventana. Como dueño: la gente no las llama.
create or replace function pg_temp.lleva(p_codigo text) returns text language sql security definer as $$
  select public.decir_lo_registrado(public.lo_que_lleva_el_codigo(p_codigo));
$$;
create or replace function pg_temp.traba(p_cual text) returns text language sql as $$
  select motivo from public.traba_del_cambio_de_codigo(pg_temp.id('ot_' || p_cual));
$$;

-- ============================================ 1. Ninguna columna sin decidir
create temporary table decidido (columna text primary key, que text not null check (que in ('cuenta', 'no cuenta', 'es otro código'))) on commit drop;
insert into decidido
select x, 'cuenta' from unnest(array[
  'requerimientos.codigo_interno', 'ordenes_compra_materiales.codigo_interno', 'ordenes_servicio.codigo_interno',
  'subcontratos.codigo_interno', 'movimientos_materiales.codigo_interno', 'movimientos_materiales.codigo_unidad',
  'prestamos_entre_codigos.codigo_dueno', 'prestamos_entre_codigos.codigo_destino', 'reportes_diarios.codigo_interno',
  'tareos.codigo_interno', 'codigo_etapas.codigo_interno', 'codigo_planos.codigo_interno', 'codigo_dxf.codigo_interno',
  'codigo_materiales.codigo_interno', 'calidad_inspecciones.codigo_interno', 'registro_vehiculos.codigo_interno',
  'facturas_venta.codigo_interno', 'facturas_venta_unidades.codigo_interno', 'movimientos_caja.codigo_interno',
  'observaciones_personal.codigo_interno', 'codigo_areas_que_no_lleva.codigo_interno',
  'codigo_imagenes.codigo_interno']) x
union all
-- Llevan un código interno y no cuentan: el porqué, al pie de lo_que_lleva_el_codigo.
select x, 'no cuenta' from unnest(array[
  'unidades.codigo_interno', 'codigo_actividades.codigo_interno', 'codigo_interno_cierres.codigo',
  'tiempos_entrega_avisos.codigo', 'pendientes_entre_areas.codigo_interno']) x
union all
-- El código de un catálogo, de una persona, de una regla o de la SUNAT.
select x, 'es otro código' from unnest(array[
  'areas.codigo', 'catalogo_almacen_fuente.codigo_original', 'categorias_material.codigo', 'conceptos_gasto_general.codigo',
  'control_vehicular_items.codigo', 'detracciones_servicio.codigo', 'equipos.codigo', 'etapas_catalogo.codigo',
  'informes_mensuales.codigo', 'materiales.codigo', 'materiales.codigo_almacen_origen', 'ordenes_servicio.detraccion_codigo',
  'pendientes_entre_areas.regla_codigo', 'permisos.codigo', 'reglas_entre_areas.codigo', 'reglas_entre_areas_cambios.regla_codigo',
  'roles.codigo', 'roles_permisos.permiso_codigo', 'sedes.codigo', 'tipos_carroceria.codigo', 'unidades_medida.codigo',
  'usuarios.codigo']) x;

create temporary table con_codigo on commit drop as
select c.table_name || '.' || c.column_name as columna
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
 where c.table_schema = 'public' and c.column_name ~ 'codigo' and c.data_type in ('text', 'character varying', 'ARRAY');
select test.afirmar(not exists (select columna from con_codigo except select columna from decidido),
  'toda columna con un código está decidida: ¿cuenta en lo_que_lleva_el_codigo?'
  || coalesce(' (falta: ' || (select string_agg(columna, ', ') from (select columna from con_codigo except select columna from decidido order by 1) f) || ')', ''));
select test.afirmar(not exists (select columna from decidido except select columna from con_codigo), 'y ninguna de la lista sobra');
select test.afirmar(not exists (
    select 1 from decidido d,
      lateral (select substring(pg_get_functiondef('public.lo_que_lleva_el_codigo(text)'::regprocedure)
                                from 'from public\.' || split_part(d.columna, '.', 1) || ' (\w+)') as alias) a
     where d.que = 'cuenta'
       and (a.alias is null
            or pg_get_functiondef('public.lo_que_lleva_el_codigo(text)'::regprocedure) !~ ('\m' || a.alias || '\.' || split_part(d.columna, '.', 2) || '\M'))),
  'y las que cuentan se cuentan');

-- ============================================ 2. Cada cosa frena sola; anulada, no
-- Las filas van a mano (sin sus disparadores): aquí se prueba la cuenta, no cómo
-- nace cada documento.
create temporary table piezas (orden int, dice text, pone text, quita text) on commit drop;
insert into piezas values
  (1, '1 requerimiento',
   $q$insert into public.requerimientos (id, numero, area_id, codigo_interno, justificacion, estado)
      values ('63000000-0000-4000-8000-000000000001', 'RQ-CHK-630', gen_random_uuid(), 'chk630  suelto', 'Prueba 630 del freno', 'POR_ATENDER')$q$,
   $q$update public.requerimientos set estado = 'ANULADO', anulado_por = gen_random_uuid(), anulado_en = now(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (2, '1 orden de compra',
   $q$insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, codigo_interno, aprobacion)
      values ('63000000-0000-4000-8000-000000000001', 'PROVEEDOR 630', 'COT-630', 'DIRECTA', 'Prueba 630', 'CHK630 SUELTO', 'POR_APROBAR')$q$,
   $q$update public.ordenes_compra_materiales set aprobacion = 'RECHAZADA', rechazado_por = gen_random_uuid(), rechazado_en = now(), motivo_rechazo = 'Prueba 630 rechazada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- La OC que Gerencia aprobó y después se anuló.
  (2, '1 orden de compra',
   $q$update public.ordenes_compra_materiales set aprobacion = 'APROBADA', aprobado_por = gen_random_uuid(), aprobado_en = now(),
         rechazado_por = null, rechazado_en = null, motivo_rechazo = null
       where id = '63000000-0000-4000-8000-000000000001'$q$,
   $q$update public.ordenes_compra_materiales set aprobacion = 'ANULADA', anulada_por = gen_random_uuid(), anulada_en = now(), motivo_anulacion = 'Prueba 630 anulada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (3, '1 orden de servicio',
   $q$insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', 'OS-CHK-630', gen_random_uuid(), 'PROVEEDOR 630', 'Servicio de prueba 630', 1, 'CHK630 SUELTO')$q$,
   $q$update public.ordenes_servicio set estado = 'ANULADA', anulado_por = gen_random_uuid(), anulado_en = now(), motivo_anulacion = 'Prueba 630 anulada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (3, '1 orden de servicio',
   $q$insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, codigo_interno)
      values ('63000000-0000-4000-8000-000000000002', 'OS-CHK-631', gen_random_uuid(), 'PROVEEDOR 630', 'Servicio de prueba 631', 1, 'CHK630 SUELTO')$q$,
   $q$update public.ordenes_servicio set aprobacion = 'RECHAZADA', rechazado_por = gen_random_uuid(), rechazado_en = now(), motivo_rechazo = 'Prueba 630 rechazada'
       where id = '63000000-0000-4000-8000-000000000002'$q$),
  (4, '1 subcontrato',
   $q$insert into public.subcontratos (id, numero, subcontratista_id, codigo_interno, descripcion, moneda, monto)
      values ('63000000-0000-4000-8000-000000000001', 'SC-CHK-630', gen_random_uuid(), 'CHK630 SUELTO', 'Subcontrato de prueba 630', 'PEN', 1)$q$,
   $q$update public.subcontratos set estado = 'ANULADO', anulado_por = gen_random_uuid(), anulado_en = now(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- La salida que volvió entera ya no es de la unidad; la que volvió a medias, sí.
  (5, '1 salida del almacén',
   $q$insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, documento_referencia, recibido_por_nombre, codigo_unidad, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', 'SALIDA', 'SALIDA_GENERAL', 5, gen_random_uuid(), 'VALE-630', 'Persona de prueba', 'CHK630 SUELTO', 'CHK630 SUELTO'),
             ('63000000-0000-4000-8000-000000000003', 'SALIDA', 'SALIDA_GENERAL', 1, gen_random_uuid(), 'VALE-631', 'Persona de prueba', 'CHK630 OTRO', 'CHK630 OTRO');
      insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, documento_referencia, devolucion_de)
      values ('63000000-0000-4000-8000-000000000002', 'INGRESO', 'DEVOLUCION', 4, gen_random_uuid(), 'DEV-630', '63000000-0000-4000-8000-000000000001')$q$,
   $q$update public.movimientos_materiales set cantidad = 5 where id = '63000000-0000-4000-8000-000000000002'$q$),
  -- La de antes de la columna del código, que solo lo dice en su destino.
  (6, '1 salida del almacén',
   $q$insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, documento_referencia, recibido_por_nombre, codigo_unidad)
      values ('63000000-0000-4000-8000-000000000004', 'SALIDA', 'SALIDA_GENERAL', 1, gen_random_uuid(), 'VALE-632', 'Persona de prueba', 'CHK630 SUELTO')$q$,
   $q$delete from public.movimientos_materiales where id = '63000000-0000-4000-8000-000000000004'$q$),
  -- El despacho de un requerimiento también es una salida.
  (6, '1 salida del almacén',
   $q$insert into public.movimientos_materiales (id, tipo, origen, cantidad, requerimiento_detalle_id, responsable_id, codigo_unidad, codigo_interno)
      values ('63000000-0000-4000-8000-000000000005', 'DESPACHO', 'SALIDA_GENERAL', 1, gen_random_uuid(), gen_random_uuid(), 'CHK630 SUELTO', 'CHK630 SUELTO')$q$,
   $q$delete from public.movimientos_materiales where id = '63000000-0000-4000-8000-000000000005'$q$),
  -- Con su unidad anotada, el destino en palabras ya no dice el código: solo cuenta la segunda.
  (6, '1 salida del almacén',
   $q$insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, documento_referencia, recibido_por_nombre, unidad_id, codigo_unidad, codigo_interno)
      values ('63000000-0000-4000-8000-000000000006', 'SALIDA', 'SALIDA_GENERAL', 1, gen_random_uuid(), 'VALE-633', 'Persona de prueba', gen_random_uuid(), 'CHK630 SUELTO', null),
             ('63000000-0000-4000-8000-000000000007', 'SALIDA', 'SALIDA_GENERAL', 1, gen_random_uuid(), 'VALE-634', 'Persona de prueba', gen_random_uuid(), 'CAMA BAJA', 'CHK630 SUELTO')$q$,
   $q$delete from public.movimientos_materiales where id = '63000000-0000-4000-8000-000000000007'$q$),
  (7, '1 préstamo entre códigos',
   $q$insert into public.prestamos_entre_codigos (id, material_id, cantidad, codigo_dueno, codigo_destino, movimiento_id, de_accesorios, motivo)
      values ('63000000-0000-4000-8000-000000000001', gen_random_uuid(), 1, 'CHK630 OTRO', 'CHK630 SUELTO', gen_random_uuid(), false, 'Prueba 630 del préstamo')$q$,
   $q$update public.prestamos_entre_codigos set codigo_destino = 'CHK630 AJENO' where id = '63000000-0000-4000-8000-000000000001'$q$),
  (8, '1 préstamo entre códigos',
   $q$update public.prestamos_entre_codigos set codigo_dueno = 'CHK630 SUELTO' where id = '63000000-0000-4000-8000-000000000001'$q$,
   $q$update public.prestamos_entre_codigos set estado = 'ANULADO', anulado_en = now(), anulado_por = gen_random_uuid(), anulado_motivo = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (9, '1 reporte diario',
   $q$insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion)
      values ('63000000-0000-4000-8000-000000000001', current_date, 'CHK630 SUELTO', 'Prueba 630', 'Reporte de prueba 630 del freno')$q$,
   $q$update public.reportes_diarios set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- Las horas del reporte cuentan desde que se escriben, aunque esperen el costo de su
  -- persona, y una sola vez cuando ya lo tienen.
  (9, '1 reporte diario y 12 horas de personal',
   $q$insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion)
      values ('63000000-0000-4000-8000-000000000002', current_date, 'CHK630 SUELTO', 'Prueba 630', 'Reporte de prueba 630 con su gente');
      insert into public.reporte_diario_personal (id, reporte_id, trabajador_id, nombre, fecha, horas)
      values ('63000000-0000-4000-8000-000000000001', '63000000-0000-4000-8000-000000000002', gen_random_uuid(), 'Persona 1', current_date, 8),
             ('63000000-0000-4000-8000-000000000002', '63000000-0000-4000-8000-000000000002', gen_random_uuid(), 'Persona 2', current_date, 4);
      insert into public.tareos (id, trabajador_id, fecha, codigo_interno, horas, costo_hora, costo, reporte_linea_id)
      values ('63000000-0000-4000-8000-000000000002', gen_random_uuid(), current_date, 'CHK630 SUELTO', 8, 1, 8, '63000000-0000-4000-8000-000000000001')$q$,
   $q$update public.reportes_diarios set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000002';
      update public.tareos set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000002'$q$),
  (10, '8.5 horas de personal',
   $q$insert into public.tareos (id, trabajador_id, fecha, codigo_interno, horas, costo_hora, costo)
      values ('63000000-0000-4000-8000-000000000001', gen_random_uuid(), current_date, 'CHK630 SUELTO', 8.5, 1, 8.5)$q$,
   $q$update public.tareos set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (11, '1 etapa',
   $q$insert into public.codigo_etapas (id, codigo_interno, orden, nombre) values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', 1, 'Ensamblaje')$q$,
   $q$update public.codigo_etapas set quitada_en = now(), quitada_por = gen_random_uuid() where id = '63000000-0000-4000-8000-000000000001'$q$),
  (12, '1 plano',
   $q$insert into public.codigo_planos (id, codigo_interno, numero, nombre, area_id)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', 'PL-630', 'Plano de prueba 630', gen_random_uuid())$q$,
   $q$update public.codigo_planos set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (13, '1 archivo DXF',
   $q$insert into public.codigo_dxf (id, codigo_interno, descripcion, nombre_archivo, ruta, tamano_bytes, envio)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', 'DXF de prueba 630', 'p630.dxf', '63000000-0000-4000-8000-000000000001.dxf', 10, gen_random_uuid())$q$,
   $q$update public.codigo_dxf set quitado_en = now(), quitado_por = gen_random_uuid() where id = '63000000-0000-4000-8000-000000000001'$q$),
  (14, '1 material de Diseño',
   $q$insert into public.codigo_materiales (id, codigo_interno, material_id, cantidad)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', gen_random_uuid(), 1)$q$,
   $q$update public.codigo_materiales set quitado_en = now(), quitado_por = gen_random_uuid() where id = '63000000-0000-4000-8000-000000000001'$q$),
  (15, '1 inspección de Calidad',
   $q$insert into public.calidad_inspecciones (id, codigo_interno, area_id, resultado, estado)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', gen_random_uuid(), 'CONFORME', 'CONFORME')$q$,
   $q$update public.calidad_inspecciones set estado = 'ANULADA', anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (16, '1 ingreso de vehículo',
   $q$insert into public.registro_vehiculos (id, unidad, empresa, motivo, ingreso_en, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', 'SEMIRREMOLQUE 630', 'EMPRESA 630', 'MANTENIMIENTO', now(), 'CHK630 SUELTO')$q$,
   $q$update public.registro_vehiculos set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- La factura de varias unidades: el código va en su reparto, no en su cabecera.
  (17, '1 factura de venta',
   $q$insert into public.facturas_venta (id, cotizacion_pdf_id, cotizacion_numero, cliente, numero, fecha_emision, fecha_vencimiento, moneda, total, ruta_storage, nombre_archivo, tamano_bytes)
      values ('63000000-0000-4000-8000-000000000001', gen_random_uuid(), 'CHK-630', 'CLIENTE 630', 'F630-1', current_date, current_date, 'PEN', 2, '630/f.pdf', 'f.pdf', 10);
      insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, monto, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', 1, 2, 1, 'CHK630 OTRO'), ('63000000-0000-4000-8000-000000000001', 2, 2, 1, 'CHK630 SUELTO')$q$,
   $q$delete from public.facturas_venta_unidades where factura_id = '63000000-0000-4000-8000-000000000001'$q$),
  (18, '1 factura de venta',
   $q$update public.facturas_venta set codigo_interno = 'CHK630 SUELTO' where id = '63000000-0000-4000-8000-000000000001'$q$,
   $q$update public.facturas_venta set anulada_en = now(), anulada_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (19, '1 movimiento de caja',
   $q$insert into public.movimientos_caja (id, caja_id, fecha, tipo, monto, descripcion, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', gen_random_uuid(), current_date, 'EGRESO', 1, 'Movimiento de prueba 630', 'CHK630 SUELTO')$q$,
   $q$update public.movimientos_caja set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  (20, '1 observación de personal',
   $q$insert into public.observaciones_personal (id, trabajador_id, fecha, tipo, motivo, detalle, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', gen_random_uuid(), current_date, 'OBSERVACION', 'CALIDAD', 'Detalle de prueba 630', 'CHK630 SUELTO')$q$,
   $q$update public.observaciones_personal set anulado_en = now(), anulado_por = gen_random_uuid(), motivo_anulacion = 'Prueba 630 anulado'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- El área que Recursos Humanos marcó que la unidad no lleva.
  (21, '1 área marcada «No la lleva»',
   $q$insert into public.codigo_areas_que_no_lleva (id, codigo_interno, area_id, motivo)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', gen_random_uuid(), 'Prueba 630 no lleva')$q$,
   $q$update public.codigo_areas_que_no_lleva set quitada_en = now(), quitada_por = gen_random_uuid() where id = '63000000-0000-4000-8000-000000000001'$q$),
  -- El diseño que el Tramitador le puso al código.
  (22, '1 diseño de Trámites',
   $q$insert into public.codigo_imagenes (id, codigo_interno, ruta, mime_type, tamano_bytes)
      values ('63000000-0000-4000-8000-000000000001', 'CHK630 SUELTO', 'prueba-630.jpg', 'image/jpeg', 1)$q$,
   $q$update public.codigo_imagenes set quitada_en = now(), quitada_por = gen_random_uuid() where id = '63000000-0000-4000-8000-000000000001'$q$);

select test.como_usuario(pg_temp.id('admin'));
do $$
declare v record;
begin
  for v in select * from piezas order by orden loop
    perform set_config('session_replication_role', 'replica', true);
    execute v.pone;
    perform test.afirmar(pg_temp.lleva('CHK630 Suelto') = v.dice,
      format('el código lleva «%s» (dijo «%s»)', v.dice, pg_temp.lleva('CHK630 Suelto')));
    execute v.quita;
    perform test.afirmar(public.lo_que_lleva_el_codigo('CHK630 Suelto') is null,
      format('y sin eso vigente ya no lleva nada (%s; dijo «%s»)', v.dice, pg_temp.lleva('CHK630 Suelto')));
    perform set_config('session_replication_role', 'origin', true);
  end loop;
end $$;
-- La marca «No la lleva» la trae la 20270101100000, que puede entrar después: sin su
-- tabla se cuenta lo demás y no se cae nada.
do $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.codigo_etapas (id, codigo_interno, orden, nombre)
  values ('63000000-0000-4000-8000-0000000000aa', 'CHK630 SIN MARCA', 1, 'Etapa 630');
  alter table public.codigo_areas_que_no_lleva rename to codigo_areas_que_no_lleva_630;
  perform test.afirmar(pg_temp.lleva('CHK630 SIN MARCA') = '1 etapa' and pg_temp.lleva('CHK630 SUELTO') is null,
    format('sin la tabla de la marca se cuenta lo demás (dijo «%s»)', pg_temp.lleva('CHK630 SIN MARCA')));
  alter table public.codigo_areas_que_no_lleva_630 rename to codigo_areas_que_no_lleva;
  perform set_config('session_replication_role', 'origin', true);
end $$;
select test.afirmar(public.decir_lo_registrado(array['1 a', '2 b', '3 c', '4 d', '5 e']) = '1 a, 2 b, 3 c, 4 d y 5 e'
    and public.decir_lo_registrado(array['1 a', '2 b', '3 c', '4 d', '5 e', '6 f']) = '1 a, 2 b, 3 c, 4 d y otros registros'
    and public.decir_lo_registrado('{}') is null and public.decir_lo_registrado(null) is null,
  'hasta cinco clases se dicen todas; con más, las cuatro primeras y que hay más');

-- ============================================ 3. «Editar OT», con la cuenta de Administración
do $$
declare
  v_cli uuid;
  v_uni uuid;
  v_ot uuid;
  v text;
begin
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999630011', 'CLIENTE DE PRUEBA 630 S.A.C.') returning id into v_cli;
  perform set_config('prueba.cliente', v_cli::text, true);
  foreach v in array array['nueva', 'libre', 'usada', 'planta', 'oficina', 'compartida', 'cerrada'] loop
    insert into public.unidades (cliente_id, codigo_interno, marca)
    values (v_cli, case when v = 'nueva' then null when v in ('planta', 'oficina') then upper(v) else 'CHK630_' || upper(v) end, 'Prueba') returning id into v_uni;
    insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
    values (v_cli, v_uni, true, pg_temp.id('sede'), 'Check 630 · ' || v, public.sumar_dias_habiles(current_date, 30)) returning id into v_ot;
    perform set_config('prueba.u_' || v, v_uni::text, true);
    perform set_config('prueba.ot_' || v, v_ot::text, true);
  end loop;
end $$;
-- Dos requerimientos, uno anulado; tres etapas y las horas de 150 personas (los miles llevan coma).
set local session_replication_role = replica;
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
values ('RQ-CHK-631', gen_random_uuid(), 'CHK630_USADA', 'Prueba 630 del freno', 'POR_ATENDER');
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado, anulado_por, anulado_en, motivo_anulacion)
values ('RQ-CHK-632', gen_random_uuid(), 'CHK630_USADA', 'Prueba 630 del freno', 'ANULADO', gen_random_uuid(), now(), 'Prueba 630 anulado'),
       ('RQ-CHK-633', gen_random_uuid(), 'CHK630_LIBRE', 'Prueba 630 del freno', 'ANULADO', gen_random_uuid(), now(), 'Prueba 630 anulado');
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
values ('RQ-CHK-634', gen_random_uuid(), 'PLANTA', 'Prueba 630 del freno', 'POR_ATENDER'),
       ('RQ-CHK-635', gen_random_uuid(), 'OFICINA', 'Prueba 630 del freno', 'POR_ATENDER'),
       ('RQ-CHK-636', gen_random_uuid(), 'CHK630_ADELANTADO', 'Prueba 630 del freno', 'POR_ATENDER');
insert into public.codigo_etapas (id, codigo_interno, orden, nombre)
values ('63000000-0000-4000-8000-000000000011', 'CHK630_USADA', 1, 'Habilitado'), (gen_random_uuid(), 'CHK630_USADA', 2, 'Ensamblaje'),
       (gen_random_uuid(), 'CHK630_USADA', 3, 'Acabados');
-- Una subetapa no es otra etapa.
insert into public.codigo_etapas (codigo_interno, orden, nombre, padre_id)
values ('CHK630_USADA', 1, 'Corte', '63000000-0000-4000-8000-000000000011');
-- La unidad compartida tuvo antes otra OT, que se anuló; la cerrada ya tiene su costo cerrado.
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, descripcion, estado, motivo_anulacion)
values ('9630-2630', pg_temp.id('cliente'), pg_temp.id('u_compartida'), pg_temp.id('sede'), 'Check 630 · la anulada', 'ANULADA', 'Prueba 630 anulada');
insert into public.ot_cierres_costo (orden_id, costo_pen, lineas, cerrado_por) values (pg_temp.id('ot_cerrada'), 1, '[]', gen_random_uuid());
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, costo_hora, costo)
select gen_random_uuid(), current_date, 'CHK630_USADA', 8.5, 1, 8.5 from generate_series(1, 150);
set local session_replication_role = origin;
select test.afirmar(pg_temp.lleva('CHK630_USADA') = '1 requerimiento, 1,275 horas de personal y 3 etapas',
  'lo que lleva el código se lee de corrido (dijo «' || pg_temp.lleva('CHK630_USADA') || '»)');

-- Lo que manda la ventana, con otro código y lo demás igual (o lo que se pase).
create or replace function pg_temp.editar(p_cual text, p_codigo text, p_descripcion text default null) returns void language plpgsql as $$
begin
  perform public.editar_ot_con_historial(o.id, o.actualizado_en, jsonb_build_object(
      'descripcion', coalesce(p_descripcion, o.descripcion), 'prioridad', o.prioridad,
      'fecha_entrega_comprometida', o.fecha_entrega_comprometida::text, 'codigo_interno', p_codigo,
      'marca', 'Prueba', 'modelo', '', 'unidad_version', u.actualizado_en, 'cotizacion_nueva_id', ''),
      'Corrección de prueba 630')
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_' || p_cual);
end $$;

select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.traba('nueva') is null, 'la OT sin código: la ventana deja darle uno');
select pg_temp.editar('nueva', 'CHK630_NUEVA');
select test.afirmar(pg_temp.codigo('u_nueva') = 'CHK630_NUEVA', 'la unidad que no tenía código recibe el suyo');

select test.afirmar(pg_temp.traba('libre') is null,
  'el código que solo tiene un requerimiento anulado se puede corregir');
select pg_temp.editar('libre', 'CHK630_LIBRE_BIEN');
select test.afirmar(pg_temp.codigo('u_libre') = 'CHK630_LIBRE_BIEN', 'el código que nadie usó se corrige');

select test.afirmar(pg_temp.traba('usada')
    = 'El código CHK630_USADA ya no se cambia porque tiene trabajo registrado: 1 requerimiento, 1,275 horas de personal y 3 etapas.'
      || ' Con otro código, ese trabajo quedaría en el anterior y la unidad saldría vacía.',
  'la ventana dice por qué no se corrige y qué lleva (dijo «' || coalesce(pg_temp.traba('usada'), '') || '»)');
select test.afirmar((select lleva from public.traba_del_cambio_de_codigo(pg_temp.id('ot_usada')))
    = array['1 requerimiento', '1,275 horas de personal', '3 etapas'], 'y la lista entera va aparte, por clase');
select test.debe_fallar($q$select pg_temp.editar('usada', 'CHK630_OTRA')$q$,
  'el código con trabajo no se cambia', 'tiene trabajo registrado: 1 requerimiento, 1,275 horas de personal y 3 etapas.');
select test.debe_fallar($q$select pg_temp.editar('usada', '')$q$,
  'ni se quita', 'El código CHK630_USADA ya no se cambia');
select test.afirmar(pg_temp.codigo('u_usada') = 'CHK630_USADA', 'y sigue como estaba');
-- Lo demás de la OT se corrige igual, con el código en su sitio.
select pg_temp.editar('usada', 'CHK630_USADA', 'Check 630 · la descripción sí se corrige');
select test.afirmar((select descripcion from public.ordenes_trabajo where id = pg_temp.id('ot_usada')) = 'Check 630 · la descripción sí se corrige',
  'la descripción de esa OT sí se corrige');
-- PLANTA y OFICINA no son de una unidad: lo que llevan no traba.
select test.afirmar(pg_temp.traba('planta') is null and pg_temp.traba('oficina') is null, 'lo de PLANTA y OFICINA no es de la unidad');
reset role;

-- ============================================ 4. Por la API tampoco
-- Un UPDATE que el RLS esconde afecta cero filas sin error: por eso cada puesto
-- corrige antes el código libre, y se mira que sí tocó la fila.
create or replace function pg_temp.corregir_por_la_api(p_unidad text, p_codigo text) returns integer language plpgsql as $$
declare v integer;
begin
  update public.unidades set codigo_interno = p_codigo where id = pg_temp.id(p_unidad);
  get diagnostics v = row_count;
  return v;
end $$;
do $$
declare v text;
begin
  foreach v in array array['diseno', 'ventas', 'admin'] loop
    perform test.como_usuario(pg_temp.id(v));
    set local role authenticated;
    perform test.afirmar(pg_temp.corregir_por_la_api('u_libre', 'CHK630_POR_' || upper(v)) = 1 and pg_temp.codigo('u_libre') = 'CHK630_POR_' || upper(v),
      v || ' corrige por la API el código que nadie usó');
    perform test.debe_fallar($q$select pg_temp.corregir_por_la_api('u_usada', 'CHK630_POR_LA_API')$q$,
      v || ' no cambia por la API el que ya lleva trabajo', 'El código CHK630_USADA ya no se cambia');
    reset role;
  end loop;
end $$;
-- El administrador borra por la API una unidad sin OT; con trabajo en su código, no.
do $$
begin
  perform set_config('prueba.u_sin_nada', gen_random_uuid()::text, true), set_config('prueba.u_sin_ot', gen_random_uuid()::text, true);
  insert into public.unidades (id, cliente_id, codigo_interno, marca)
  values (pg_temp.id('u_sin_nada'), pg_temp.id('cliente'), 'CHK630_SIN_NADA', 'Prueba'), (pg_temp.id('u_sin_ot'), pg_temp.id('cliente'), 'CHK630_SIN_OT', 'Prueba');
end $$;
set local session_replication_role = replica;
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
values ('RQ-CHK-637', gen_random_uuid(), 'CHK630_SIN_OT', 'Prueba 630 del freno', 'POR_ATENDER');
set local session_replication_role = origin;
select test.como_usuario(pg_temp.id('admin'));
set local role authenticated;
delete from public.unidades where id = pg_temp.id('u_sin_nada');
select test.afirmar(pg_temp.codigo('u_sin_nada') is null, 'la unidad sin OT y sin nada en su código se borra');
select test.debe_fallar($q$delete from public.unidades where id = pg_temp.id('u_sin_ot')$q$,
  'con trabajo en su código, el administrador no borra la unidad', 'La unidad no se borra: su código CHK630_SIN_OT tiene trabajo registrado: 1 requerimiento.');
reset role;
-- El mismo código en minúsculas no es otro código: todas las lecturas lo normalizan.
select test.como_usuario(pg_temp.id('ventas'));
set local role authenticated;
select test.afirmar(pg_temp.corregir_por_la_api('u_usada', 'chk630_usada') = 1 and pg_temp.corregir_por_la_api('u_usada', 'CHK630_USADA') = 1,
  'escribir el mismo código en minúsculas no es cambiarlo');
reset role;
-- Sin sesión (una migración): igual, mientras el código lleve algo.
select set_config('request.jwt.claim.sub', '', true);
select test.debe_fallar($q$update public.unidades set codigo_interno = 'CHK630_MIGRACION' where id = pg_temp.id('u_usada')$q$,
  'tampoco sin sesión', 'ya no se cambia');
-- Lo demás de la unidad se corrige como siempre.
update public.unidades set color = 'ROJO' where id = pg_temp.id('u_usada');
select test.afirmar((select color from public.unidades where id = pg_temp.id('u_usada')) = 'ROJO', 'el color de la unidad con trabajo sí se corrige');

-- ============================================ 5. Lo otro que la edición rechaza, y el código que ya tiene algo
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.traba('compartida')
    = 'Esta unidad también tiene la OT 9630-2630 (anulada). El código es de la unidad: no se pone ni se cambia desde una sola OT.',
  'la ventana dice que la unidad tiene otra OT (dijo «' || coalesce(pg_temp.traba('compartida'), '') || '»)');
select test.debe_fallar($q$select pg_temp.editar('compartida', 'CHK630_OTRA')$q$, 'y la edición lo rechaza', 'La unidad tiene otras OT');
select test.afirmar(pg_temp.traba('cerrada') = 'La OT ' || (select numero from public.ordenes_trabajo where id = pg_temp.id('ot_cerrada'))
    || ' ya tiene el costo cerrado: su unidad no toma otro código.', 'la ventana dice que el costo está cerrado');
select test.debe_fallar($q$select pg_temp.editar('cerrada', 'CHK630_OTRA')$q$, 'y la edición lo rechaza', 'costo cerrado');

select test.afirmar(public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_libre'), 'chk630_adelantado') = '1 requerimiento',
  'el código que todavía no es de una unidad y ya tiene un requerimiento se confirma antes de darlo');
select test.afirmar(public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_libre'), 'CHK630_NADIE') is null, 'el que no tiene nada no se pregunta');
select test.afirmar(public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_libre'), 'CHK630_USADA') is null,
  'ni el que ya es de otra unidad: ese no se le puede dar');
select test.debe_fallar($q$select pg_temp.editar('libre', 'CHK630_USADA')$q$, 'y la edición lo dice', 'ya identifica otra unidad');
reset role;
-- El costeo cerrado del código, y reabierto.
set local session_replication_role = replica;
insert into public.codigo_interno_cierres (codigo, costo_pen, por_fuente, cerrado_por) values (pg_temp.codigo('u_libre'), 1, '{}', gen_random_uuid());
set local session_replication_role = origin;
select test.como_usuario(pg_temp.id('administracion'));
select test.afirmar(pg_temp.traba('libre') = 'El costo del código ' || pg_temp.codigo('u_libre') || ' ya está cerrado: la unidad no cambia de código mientras siga cerrado.',
  'la ventana dice que el costeo del código está cerrado (dijo «' || coalesce(pg_temp.traba('libre'), '') || '»)');
set local session_replication_role = replica;
update public.codigo_interno_cierres set reabierto_en = now(), reabierto_por = gen_random_uuid(), motivo_reapertura = 'Prueba 630 reabierto'
 where codigo = pg_temp.codigo('u_libre');
set local session_replication_role = origin;
select test.afirmar(pg_temp.traba('libre') is null, 'y reabierto, se puede');

-- ============================================ 6. El código corregido se avisa
-- La unidad «nueva» ya tiene CHK630_NUEVA. Diseño ya leyó su aviso, Ventas no, y
-- Administración, que lo corrige, también lo leyó. El de «CHK630_NUEVA5» es de otro código.
do $$
declare v_ot constant uuid := pg_temp.id('ot_nueva');
begin
  perform test.como_usuario(pg_temp.id('admin'));
  update public.usuarios set activo = false where id = pg_temp.id('baja');
  delete from public.notificaciones where origen_id = v_ot;
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, leida_en) values
    (pg_temp.id('diseno'), 'Código nuevo con su OT', 'OT 1-2630 · código CHK630_NUEVA. Sube sus planos.', '/diseno/codigo?codigo=CHK630_NUEVA', 'ordenes_trabajo', v_ot, now()),
    (pg_temp.id('ventas'), 'CHK630_NUEVA: código nuevo', 'CHK630_NUEVA, no CHK630_NUEVA5 ni XCHK630_NUEVA ni CHK630_NUEVA-B ni CHK630_NUEVA_2 ni OT/CHK630_NUEVA.', '/ordenes?q=CHK630_NUEVA&otro=CHK630_NUEVA5', 'ordenes_trabajo', v_ot, null),
    (pg_temp.id('baja'), 'Código nuevo con su OT', 'OT 1-2630 · código CHK630_NUEVA.', '/ordenes/1', 'ordenes_trabajo', v_ot, now()),
    (pg_temp.id('almacen'), 'La OT 1-2630 se pausó', 'Sin el código en el texto.', '/ordenes/1', 'ordenes_trabajo', v_ot, now()),
    (pg_temp.id('administracion'), 'Código nuevo con su OT', 'OT 1-2630 · código CHK630_NUEVA.', '/ordenes/1', 'ordenes_trabajo', v_ot, now()),
    (pg_temp.id('ventas'), 'El código CHK630_NUEVA pasa la entrega prometida por 3 días hábiles', 'CHK630_NUEVA termina tarde.', '/ordenes/1', 'ordenes_trabajo', v_ot, null),
    (pg_temp.id('ventas'), 'Otra OT con CHK630_NUEVA', null, null, 'ordenes_trabajo', pg_temp.id('ot_usada'), null);
end $$;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select pg_temp.editar('nueva', 'CHK630/N&A 2');
reset role;
select test.afirmar((select titulo = 'CHK630/N&A 2: código nuevo' and cuerpo = 'CHK630/N&A 2, no CHK630_NUEVA5 ni XCHK630_NUEVA ni CHK630_NUEVA-B ni CHK630_NUEVA_2 ni OT/CHK630_NUEVA.'
      and ruta = '/ordenes?q=CHK630%2FN%26A+2&otro=CHK630_NUEVA5' and leida_en is null
    from public.notificaciones where origen_id = pg_temp.id('ot_nueva') and usuario_id = pg_temp.id('ventas') and titulo like '%código nuevo'),
  'el aviso sin leer pasa al código nuevo en su título, su texto y su enlace, y solo donde el código está entero');
select test.afirmar((select titulo = 'El código CHK630_NUEVA ahora es CHK630/N&A 2' and ruta = '/diseno/codigo?codigo=CHK630%2FN%26A+2'
      and cuerpo like 'Se corrigió el código de la OT %: su unidad lleva CHK630/N&A 2. %'
    from public.notificaciones where origen_id = pg_temp.id('ot_nueva') and usuario_id = pg_temp.id('diseno') and leida_en is null),
  'a Diseño, que ya leyó el de antes, le llega que cambió, con su enlace');
select test.afirmar((select cuerpo like '%CHK630_NUEVA%' and ruta = '/diseno/codigo?codigo=CHK630%2FN%26A+2' from public.notificaciones
    where origen_id = pg_temp.id('ot_nueva') and usuario_id = pg_temp.id('diseno') and leida_en is not null), 'y el que ya leyó queda como lo leyó, con el enlace al nuevo');
select test.afirmar(not exists (select 1 from public.notificaciones where origen_id = pg_temp.id('ot_nueva') and leida_en is null
    and usuario_id in (pg_temp.id('administracion'), pg_temp.id('almacen'), pg_temp.id('baja'))),
  'ni a quien lo corrigió, ni a quien nunca leyó ese código, ni a quien ya no trabaja, les llega nada');
select test.afirmar(exists (select 1 from public.notificaciones where origen_id = pg_temp.id('ot_nueva') and titulo like 'El código CHK630_NUEVA pasa la entrega%')
    and exists (select 1 from public.notificaciones where origen_id = pg_temp.id('ot_usada') and titulo = 'Otra OT con CHK630_NUEVA'),
  'ni se tocan el de las fechas de aquel código ni el de otra unidad');

-- Corregido otra vez, deshecho, y quitado para dar otro después.
create or replace function pg_temp.sin_leer(p_quien text) returns text language sql security definer as $$
  select string_agg(n.titulo || ' → ' || n.ruta, ' | ' order by n.creado_en, n.titulo) from public.notificaciones n
   where n.origen_id = pg_temp.id('ot_nueva') and n.usuario_id = pg_temp.id(p_quien) and n.leida_en is null
     and n.titulo not like '%pasa la entrega%' $$;
set local role authenticated;
select pg_temp.editar('nueva', 'CHK630_DOS');
select test.afirmar(pg_temp.sin_leer('diseno') = 'El código CHK630_NUEVA ahora es CHK630_DOS → /diseno/codigo?codigo=CHK630_DOS',
  'corregido otra vez, quien leyó el primero tiene un solo aviso, del primero al último (dijo «' || coalesce(pg_temp.sin_leer('diseno'), '') || '»)');
select pg_temp.editar('nueva', 'CHK630_NUEVA');
select test.afirmar(pg_temp.sin_leer('diseno') = 'Se corrigió el código de la OT ' || (select numero from public.ordenes_trabajo where id = pg_temp.id('ot_nueva'))
    || ': es CHK630_NUEVA → /diseno/codigo?codigo=CHK630_NUEVA',
  'deshecho, no dice que un código ahora es él mismo (dijo «' || coalesce(pg_temp.sin_leer('diseno'), '') || '»)');
select pg_temp.editar('nueva', '');
select test.afirmar(pg_temp.sin_leer('ventas') = 'CHK630_NUEVA: código nuevo → /ordenes?q=CHK630_NUEVA&otro=CHK630_NUEVA5', 'al quitarlo no hay otro que decir');
select pg_temp.editar('nueva', 'CHK630_TRES');
select test.afirmar(pg_temp.sin_leer('ventas') = 'CHK630_TRES: código nuevo → /ordenes?q=CHK630_TRES&otro=CHK630_NUEVA5',
  'y al darle otro después, los avisos del que tenía pasan a ese (dijo «' || coalesce(pg_temp.sin_leer('ventas'), '') || '»)');
reset role;

-- Dos unidades de la misma cotización con el código cruzado: cada aviso sigue a su OT.
savepoint cruzados;
do $$
declare
  v_cot constant uuid := gen_random_uuid();
  v text;
begin
  perform test.como_usuario(pg_temp.id('admin'));
  set local session_replication_role = replica;
  update public.ordenes_trabajo set cotizacion_pdf_id = v_cot where id in (pg_temp.id('ot_nueva'), pg_temp.id('ot_libre'));
  set local session_replication_role = origin;
  foreach v in array array['nueva', 'libre'] loop
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select pg_temp.id('ventas'), 'Tu cotización ya tiene su código', v || ' quedó con el código interno ' || pg_temp.codigo('u_' || v) || ' y la OT ' || o.numero || '.',
           '/cotizaciones/pdf', 'cotizaciones_pdf', v_cot
      from public.ordenes_trabajo o where o.id = pg_temp.id('ot_' || v);
  end loop;
end $$;
select set_config('prueba.a', pg_temp.codigo('u_nueva'), true), set_config('prueba.b', pg_temp.codigo('u_libre'), true);
update public.unidades set codigo_interno = null where id = pg_temp.id('u_nueva');
update public.unidades set codigo_interno = current_setting('prueba.a') where id = pg_temp.id('u_libre');
update public.unidades set codigo_interno = current_setting('prueba.b') where id = pg_temp.id('u_nueva');
select test.afirmar((select count(*) from public.notificaciones n, unnest(array['nueva', 'libre']) v
    where n.titulo = 'Tu cotización ya tiene su código' and n.usuario_id = pg_temp.id('ventas')
      and n.cuerpo like v || ' quedó con el código interno ' || pg_temp.codigo('u_' || v) || ' y la OT %') = 2,
  'cruzados y puestos al derecho, el aviso de cada una dice el código que lleva su OT (dijo «' || (select string_agg(n.cuerpo, ' | ' order by n.cuerpo)
     from public.notificaciones n where n.titulo = 'Tu cotización ya tiene su código' and n.usuario_id = pg_temp.id('ventas')) || '»)');
rollback to savepoint cruzados;

-- ============================================ 7. Quién pregunta, y qué queda cerrado
select test.como_usuario(pg_temp.id('almacen'));
set local role authenticated;
select test.debe_fallar($q$select * from public.traba_del_cambio_de_codigo(pg_temp.id('ot_usada'))$q$,
  'Almacén, que no corrige la OT, no pregunta qué lleva su código', 'permiso');
select test.debe_fallar($q$select public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_usada'), 'CHK630_ADELANTADO')$q$,
  'ni qué tiene otro', 'permiso');
select test.debe_fallar($q$select public.lo_que_lleva_el_codigo('CHK630_USADA')$q$, 'la cuenta de adentro no se llama desde la API', 'permission denied');
select test.debe_fallar($q$select public.traba_del_codigo('CHK630_USADA')$q$, 'ni el texto del rechazo', 'permission denied');
reset role;
select test.afirmar(not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('lo_que_lleva_el_codigo', 'decir_lo_registrado', 'traba_del_codigo', 'codigo_en_la_direccion', 'cambiar_codigo_en_el_texto',
                         'fn_unidad_con_trabajo_conserva_su_codigo', 'fn_unidad_avisa_su_codigo_corregido')
       and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')))
    and not has_function_privilege('anon', 'public.traba_del_cambio_de_codigo(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.lo_que_ya_tiene_el_codigo_nuevo(uuid, text)', 'execute'),
  'las de adentro no las llama nadie, y las dos preguntas, solo con sesión');
-- Quien corrige pero no ve la orden no se entera de lo que lleva.
delete from public.roles_permisos where permiso_codigo = 'ordenes.ver'
   and rol_id = (select rol_id from public.usuarios where id = pg_temp.id('administracion'));
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.traba('usada') is null and public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_libre'), 'CHK630_ADELANTADO') is null,
  'sin ver la orden, ninguna de las dos dice nada');
reset role;

rollback;
