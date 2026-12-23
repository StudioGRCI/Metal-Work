-- El código interno que ya lleva trabajo no se cambia (migración 20270103100000).
--   1. Cada tabla que guarda un código interno está decidida: o cuenta para el
--      freno, o está en la lista de las que no, con su porqué. La tabla nueva que
--      nadie decidió falla aquí.
--   2. Cada cosa que cuenta frena sola, y anulada, quitada o rechazada ya no.
--   3. «Editar OT» con la cuenta de Administración: da el código a la unidad que no
--      lo tenía, corrige el que nadie usó, y el que ya lleva trabajo no lo cambia
--      ni lo quita; la OT se puede seguir corrigiendo en lo demás.
--   4. Por la API tampoco: Diseño, Ventas y el administrador.
--   5. La ventana lo pregunta con el permiso del cambio, y las funciones de adentro
--      no las llama nadie desde la API.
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
       set_config('prueba.admin', test.crear_usuario('Ada', 'Admin', 'admin630@demo.pe', 'ADMIN', :'sede_id')::text, true);

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.codigo(p_unidad text) returns text language sql security definer as $$
  select codigo_interno from public.unidades where id = pg_temp.id(p_unidad);
$$;

-- ============================================ 1. Ninguna tabla sin decidir
create temporary table decidido (tabla text primary key, cuenta boolean not null, porque text) on commit drop;
insert into decidido values
  ('requerimientos', true, null), ('ordenes_compra_materiales', true, null), ('ordenes_servicio', true, null),
  ('subcontratos', true, null), ('movimientos_materiales', true, null), ('prestamos_entre_codigos', true, null),
  ('reportes_diarios', true, null), ('tareos', true, null), ('codigo_etapas', true, null), ('codigo_planos', true, null),
  ('codigo_dxf', true, null), ('codigo_materiales', true, null), ('calidad_inspecciones', true, null),
  ('registro_vehiculos', true, null), ('facturas_venta', true, null), ('facturas_venta_unidades', true, null),
  ('movimientos_caja', true, null), ('observaciones_personal', true, null),
  ('unidades', false, 'es la unidad misma'),
  ('codigo_actividades', false, 'vive de su reporte, su plano o su etapa, que ya cuentan'),
  ('codigo_interno_cierres', false, 'tiene su propio candado: fn_unidad_con_costo_cerrado'),
  ('tiempos_entrega_avisos', false, 'lo que el sistema anotó al avisar'),
  ('pendientes_entre_areas', false, 'el rótulo del documento que espera, que ya cuenta');

create temporary table con_codigo on commit drop as
select distinct c.table_name::text as tabla
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
 where c.table_schema = 'public'
   and (c.column_name ~ '^codigo_(interno|dueno|destino|unidad)$' or c.column_name = 'codigos_internos'
        -- «codigo» a secas casi siempre es el de un catálogo: solo es de una unidad en estas dos.
        or (c.column_name = 'codigo' and c.table_name in ('codigo_interno_cierres', 'tiempos_entrega_avisos', 'pendientes_entre_areas')));
select test.afirmar(not exists (select 1 from con_codigo where tabla not in (select tabla from decidido)),
  'toda tabla con un código interno está decidida en lo_que_lleva_el_codigo'
  || coalesce(' (falta: ' || (select string_agg(tabla, ', ' order by tabla) from con_codigo where tabla not in (select tabla from decidido)) || ')', ''));
select test.afirmar(not exists (
    select 1 from decidido where cuenta
      and pg_get_functiondef('public.lo_que_lleva_el_codigo(text)'::regprocedure) !~ ('from public\.' || tabla || ' ')),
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
  (3, '1 orden de servicio',
   $q$insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, descripcion, monto, codigo_interno)
      values ('63000000-0000-4000-8000-000000000001', 'OS-CHK-630', gen_random_uuid(), 'PROVEEDOR 630', 'Servicio de prueba 630', 1, 'CHK630 SUELTO')$q$,
   $q$update public.ordenes_servicio set estado = 'ANULADA', anulado_por = gen_random_uuid(), anulado_en = now(), motivo_anulacion = 'Prueba 630 anulada'
       where id = '63000000-0000-4000-8000-000000000001'$q$),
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
       where id = '63000000-0000-4000-8000-000000000001'$q$);

select test.como_usuario(pg_temp.id('admin'));
do $$
declare v record;
begin
  for v in select * from piezas order by orden loop
    perform set_config('session_replication_role', 'replica', true);
    execute v.pone;
    perform test.afirmar(public.lo_que_lleva_el_codigo('CHK630 Suelto') = v.dice,
      format('el código lleva «%s» (dijo «%s»)', v.dice, public.lo_que_lleva_el_codigo('CHK630 Suelto')));
    execute v.quita;
    perform test.afirmar(public.lo_que_lleva_el_codigo('CHK630 Suelto') is null,
      format('y sin eso vigente ya no lleva nada (%s)', v.dice));
    perform set_config('session_replication_role', 'origin', true);
  end loop;
end $$;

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
  foreach v in array array['nueva', 'libre', 'usada', 'planta'] loop
    insert into public.unidades (cliente_id, codigo_interno, marca)
    values (v_cli, case v when 'nueva' then null when 'planta' then 'PLANTA' else 'CHK630_' || upper(v) end, 'Prueba') returning id into v_uni;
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
values ('RQ-CHK-634', gen_random_uuid(), 'PLANTA', 'Prueba 630 del freno', 'POR_ATENDER');
insert into public.codigo_etapas (codigo_interno, orden, nombre)
values ('CHK630_USADA', 1, 'Habilitado'), ('CHK630_USADA', 2, 'Ensamblaje'), ('CHK630_USADA', 3, 'Acabados');
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, costo_hora, costo)
select gen_random_uuid(), current_date, 'CHK630_USADA', 8.5, 1, 8.5 from generate_series(1, 150);
set local session_replication_role = origin;
select test.afirmar(public.lo_que_lleva_el_codigo('CHK630_USADA') = '1 requerimiento, 1,275 horas de personal y 3 etapas',
  'lo que lleva el código se lee de corrido (dijo «' || public.lo_que_lleva_el_codigo('CHK630_USADA') || '»)');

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
select test.afirmar(public.traba_del_cambio_de_codigo(pg_temp.id('ot_nueva')) is null, 'la OT sin código: la ventana deja darle uno');
select pg_temp.editar('nueva', 'CHK630_NUEVA');
select test.afirmar(pg_temp.codigo('u_nueva') = 'CHK630_NUEVA', 'la unidad que no tenía código recibe el suyo');

select test.afirmar(public.traba_del_cambio_de_codigo(pg_temp.id('ot_libre')) is null,
  'el código que solo tiene un requerimiento anulado se puede corregir');
select pg_temp.editar('libre', 'CHK630_LIBRE_BIEN');
select test.afirmar(pg_temp.codigo('u_libre') = 'CHK630_LIBRE_BIEN', 'el código que nadie usó se corrige');

select test.afirmar(public.traba_del_cambio_de_codigo(pg_temp.id('ot_usada'))
    = 'El código CHK630_USADA ya no se cambia: lo registrado se quedaría en él y la unidad empezaría de cero con el nuevo.'
      || ' Ya tiene 1 requerimiento, 1,275 horas de personal y 3 etapas.',
  'la ventana dice por qué no se corrige y qué lleva');
select test.debe_fallar($q$select pg_temp.editar('usada', 'CHK630_OTRA')$q$,
  'el código con trabajo no se cambia', 'Ya tiene 1 requerimiento, 1,275 horas de personal y 3 etapas.');
select test.debe_fallar($q$select pg_temp.editar('usada', '')$q$,
  'ni se quita', 'El código CHK630_USADA ya no se cambia');
select test.afirmar(pg_temp.codigo('u_usada') = 'CHK630_USADA', 'y sigue como estaba');
-- Lo demás de la OT se corrige igual, con el código en su sitio.
select pg_temp.editar('usada', 'CHK630_USADA', 'Check 630 · la descripción sí se corrige');
select test.afirmar((select descripcion from public.ordenes_trabajo where id = pg_temp.id('ot_usada')) = 'Check 630 · la descripción sí se corrige',
  'la descripción de esa OT sí se corrige');
-- PLANTA no es de una unidad: lo que lleva no traba.
select test.afirmar(public.traba_del_cambio_de_codigo(pg_temp.id('ot_planta')) is null, 'lo de PLANTA no es de la unidad');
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

-- ============================================ 5. Quién pregunta, y qué queda cerrado
select test.como_usuario(pg_temp.id('almacen'));
set local role authenticated;
select test.debe_fallar($q$select public.traba_del_cambio_de_codigo(pg_temp.id('ot_usada'))$q$,
  'Almacén, que no corrige la OT, no pregunta qué lleva su código', 'permiso');
select test.debe_fallar($q$select public.lo_que_lleva_el_codigo('CHK630_USADA')$q$, 'la cuenta de adentro no se llama desde la API', 'permission denied');
select test.debe_fallar($q$select public.traba_del_codigo('CHK630_USADA')$q$, 'ni el texto del rechazo', 'permission denied');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.traba_del_cambio_de_codigo(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.lo_que_lleva_el_codigo(text)', 'execute')
    and not has_function_privilege('anon', 'public.traba_del_codigo(text)', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_unidad_con_trabajo_conserva_su_codigo()', 'execute'),
  'sin sesión no se llama ninguna, y la del disparador, nadie');

rollback;
