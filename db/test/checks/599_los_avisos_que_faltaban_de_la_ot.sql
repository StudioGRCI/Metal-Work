-- Los avisos que faltaban de la OT (migración 20270115520000; «Ok, los 16» de
-- StudioGRCI, 2026-12-23). El dinero va en el 600 y el taller en el 601.
--   1. La venta tiene su OT con código: Contabilidad se entera de que ya se
--      factura, y el aviso se cierra cuando la factura cubre la unidad entera,
--      no con el adelanto; anulada la factura, vuelve a avisar y lo dice. También
--      cuando el código llega después de la OT o se corrige.
--   2. La OT termina con el vehículo en la planta: Requerimientos lo sabe, y su
--      aviso se cierra cuando se pide la revisión de la salida, o cuando deja de
--      ser cierto (la OT se reabrió, o la anulada ya tiene la que la reemplaza).
--   3. Tesorería libera la salida: a quien registra el acta le llega que falta,
--      hasta que la registra.
--   4. Gerencia anula la OT: a cada cuenta un solo aviso, con lo que a ella le
--      toca. Administración sabe que la venta espera otra hasta que la tiene;
--      Ventas, que la suya se cayó; el taller y Diseño, que ya no se trabaja; y
--      Requerimientos, que el vehículo ya puede salir. La que Gerencia no
--      aprobó la sabe quien la registró, y nadie del taller.
--   5. Se anula la OT de garantía de un reclamo: Administración le abre otra y
--      Ventas se lo cuenta al cliente, hasta que se enlaza la nueva.
--   6. Un aviso que falla no detiene el paso.
-- Con la cuenta de cada puesto y `set local role authenticated`; el armazón lo
-- pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000599', 'PRUEBAS 599 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA599', 'Taller prueba 599') on conflict (codigo) do nothing;
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000599', 'QA CLIENTE 599 S.A.C.');

do $$
declare v text; v_id uuid; v_sede uuid := (select id from public.sedes where codigo = 'QA599');
begin
  foreach v in array array['admin:ADMIN:', 'ger:GERENTE:GGE', 'ven:VENDEDOR:GCO', 'gco:GERENTE_COMERCIAL:GCO', 'ofi:ADMINISTRACION:ADM',
                           'conta:CONTABILIDAD:CON', 'tes:TESORERIA:TES', 'req:REQUERIMIENTOS:REQ', 'dis:DISENO:DIS',
                           'mtz:SUPERVISOR:MTZ', 'alm:ALMACENERO:ALM', 'rrhh:RECURSOS_HUMANOS:RRH'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 599', split_part(v, ':', 1) || '599@demo.pe', split_part(v, ':', 2), v_sede);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  -- Las cuentas que ya trae la base se apagan: los avisos van a las del check.
  update public.usuarios set activo = false where activo and correo not like '%599@demo.pe';
  foreach v in array array['ger:GGE', 'ven:GCO', 'gco:GCO', 'ofi:ADM', 'conta:CON', 'tes:TES', 'req:REQ', 'dis:DIS', 'mtz:MTZ', 'alm:ALM', 'rrhh:RRH'] loop
    update public.usuarios set area_id = (select id from public.areas where codigo = split_part(v, ':', 2))
     where id = current_setting('prueba.' || split_part(v, ':', 1))::uuid;
  end loop;
  foreach v in array array['MTZ', 'PRD', 'ACB'] loop
    perform set_config('prueba.area_' || v, (select id::text from public.areas where codigo = v), true);
  end loop;
  perform set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000599'), true);
  perform set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true);
  perform set_config('prueba.hoy', (now() at time zone 'America/Lima')::date::text, true);
end $$;

create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create function pg_temp.txt(p_clave text) returns text language sql as $$ select current_setting('prueba.' || p_clave) $$;
create function pg_temp.como(p_clave text) returns void language sql as $$ select test.como_usuario(pg_temp.id(p_clave)) $$;
create function pg_temp.cierre() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;
-- Cuántos avisos con ese título le llegaron a esa cuenta, y cuántos siguen sin leer.
create function pg_temp.llegaron(p_quien text, p_titulo text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo;
$$;
create function pg_temp.sin_leer(p_quien text, p_titulo text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo and leida_en is null;
$$;
-- Le llegó una vez, sin leer, y abre esa ruta.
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

-- Ventas sube la cotización, Gerencia la aprueba y Administración emite la OT con el código de su unidad.
create function pg_temp.cotizar(p_cot text, p_unidades integer) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_cot, gen_random_uuid()::text, true);
  perform pg_temp.como('ven');
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (pg_temp.id(p_cot), 'QA-599-' || p_cot, pg_temp.id('cliente'), pg_temp.id('carroceria'), 'cot.pdf',
          'cot/' || pg_temp.id(p_cot) || '/cot.pdf', 'application/pdf', 120, pg_temp.id('ven'), 11800, 'PEN', p_unidades);
  reset role;
  insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por)
  values (pg_temp.id(p_cot), 1, true, pg_temp.id('ven')) on conflict (cotizacion_id) do nothing;
  perform pg_temp.como('ger');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id(p_cot);
  reset role;
end $$;
create function pg_temp.emitir(p_cot text, p_ot text, p_codigo text) returns void language plpgsql as $$
declare
  v_ot   uuid := gen_random_uuid();
  v_num  text;
  v_ruta text;
begin
  perform pg_temp.como('ofi');
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || v_ot || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, pg_temp.txt('ofi'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(pg_temp.id(p_cot), v_ot, v_num, p_codigo, 'SEMIRREMOLQUE', null, v_ruta,
    'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"}]'::jsonb, '[]'::jsonb);
  perform pg_temp.cierre();
  reset role;
  perform set_config('prueba.' || p_ot, v_ot::text, true);
  perform set_config('prueba.num_' || p_ot, v_num, true);
  perform set_config('prueba.cod_' || p_ot, public.normalizar_codigo_interno(p_codigo), true);
end $$;
-- Requerimientos registra el ingreso del vehículo por el código de la unidad.
create function pg_temp.entra(p_reg text, p_codigo text) returns void language plpgsql as $$
declare v_ruta text;
begin
  perform set_config('prueba.' || p_reg, gen_random_uuid()::text, true);
  v_ruta := pg_temp.txt('req') || '/' || pg_temp.txt(p_reg) || '/ingreso/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, pg_temp.txt('req'), '{"mimetype": "image/jpeg", "size": 150000}');
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_ingreso_vehiculo(pg_temp.id(p_reg), null, null, p_codigo, '', '', 'FABRICACION', null,
    'Llega para su carrocería', jsonb_build_array(v_ruta));
  perform pg_temp.cierre();
  reset role;
end $$;
-- Recursos Humanos reparte la etapa de Maestranza y marca las áreas que la unidad no lleva; Maestranza la termina.
create function pg_temp.taller_termina(p_codigo text) returns void language plpgsql as $$
declare v_etapa uuid; v_gente text := (select id::text from public.trabajadores where dni = '70000599');
begin
  if v_gente is null then
    perform pg_temp.como('rrhh');
    set local role authenticated;
    v_gente := public.rrhh_guardar_trabajador(gen_random_uuid(), 'Juan', 'Habilitador 599', '70000599', 'Habilitador',
      pg_temp.id('area_MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-59', null)::text;
    reset role;
  end if;
  perform pg_temp.como('rrhh');
  set local role authenticated;
  v_etapa := public.guardar_etapa_codigo(null, p_codigo, 'Habilitado', pg_temp.id('area_MTZ'),
    pg_temp.txt('hoy')::date - 6, pg_temp.txt('hoy')::date + 60);
  perform public.marcar_area_que_no_lleva(p_codigo, pg_temp.id('area_PRD'), 'Check 599: esta unidad no pasa por ahí');
  perform public.marcar_area_que_no_lleva(p_codigo, pg_temp.id('area_ACB'), 'Check 599: esta unidad no pasa por ahí');
  perform pg_temp.cierre();
  reset role;
  perform pg_temp.como('mtz');
  set local role authenticated;
  perform public.registrar_reporte_diario(gen_random_uuid(), pg_temp.txt('hoy')::date, p_codigo, 'Avance del día', 'Trabajo del día en la unidad.',
    jsonb_build_array(jsonb_build_object('descripcion', 'Armado', 'avance', 100,
      'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_gente, 'horas', 1)))), null, null);
  perform public.marcar_etapa_codigo(v_etapa, 'FIN', pg_temp.txt('hoy')::date, null);
  perform pg_temp.cierre();
  reset role;
end $$;
create function pg_temp.anula_gerencia(p_ot text, p_motivo text) returns void language plpgsql as $$
declare v integer;
begin
  perform pg_temp.como('ger');
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = p_motivo where id = pg_temp.id(p_ot);
  get diagnostics v = row_count;
  perform pg_temp.cierre();
  reset role;
  perform test.afirmar(v = 1, 'Gerencia anula la OT ' || p_ot);
end $$;

-- 0. Puertas: son del sistema ------------------------------------------------------------------
select test.afirmar(
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
               and p.proname in ('dar_por_leidos', 'fn_ya_no_espera_su_pago', 'vehiculo_espera_otra_ot', 'codigos_por_facturar', 'avisar_por_facturar', 'fn_avisa_ot_anulada', 'fn_avisa_vehiculo_ya_puede_salir',
                                 'fn_avisa_salida_liberada', 'fn_avisa_por_facturar', 'fn_avisa_pago_anulado', 'fn_avisa_compra_caida',
                                 'fn_avisa_comprobante_de_la_os', 'fn_avisa_reporte_anulado', 'fn_avisa_subcontrato_que_ya_no_va',
                                 'fn_avisa_riesgo_que_vuelve', 'fn_avisa_poliza', 'fn_avisa_informe_al_nuevo_responsable')
               and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  'las funciones de estos avisos no las llama la gente');

-- 1. Ya se puede facturar -----------------------------------------------------------------------
select pg_temp.cotizar('c1', 1);
select pg_temp.no_le_llega('conta', 'Por facturar%', 'aprobada y sin OT');
select pg_temp.emitir('c1', 'ot1', 'QA599A SR/1');
select pg_temp.le_llega('conta', 'Por facturar: ' || pg_temp.txt('cod_ot1'), '/contabilidad/facturacion',
  'La OT ' || pg_temp.txt('num_ot1') || ' ya tiene su código. Es de la cotización QA-599-c1, de QA CLIENTE 599 S.A.C.');
select pg_temp.no_le_llega('tes', 'Por facturar%', 'Tesorería no factura'), pg_temp.no_le_llega('ven', 'Por facturar%', 'ni Ventas');

create function pg_temp.facturar(p_factura text, p_cot text, p_numero text, p_total numeric, p_concepto text) returns void language plpgsql as $$
declare v_ruta text;
begin
  perform set_config('prueba.' || p_factura, gen_random_uuid()::text, true);
  v_ruta := pg_temp.txt(p_factura) || '/' || gen_random_uuid() || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('facturas-venta', v_ruta, pg_temp.txt('conta'), '{"mimetype": "application/pdf", "size": 900}');
  perform pg_temp.como('conta');
  set local role authenticated;
  perform public.registrar_factura_venta_de_unidad(pg_temp.id(p_factura), pg_temp.id(p_cot), p_numero, pg_temp.txt('hoy')::date, pg_temp.txt('hoy')::date + 30,
    'PEN', p_total, p_concepto, v_ruta, 'f.pdf', 1);
  perform pg_temp.cierre();
  reset role;
end $$;
select pg_temp.facturar('f1', 'c1', 'E001-5991', 5900, 'Inicial 50 %');
select test.afirmar(pg_temp.sin_leer('conta', 'Por facturar: ' || pg_temp.txt('cod_ot1')) = 1, 'facturado el adelanto, el resto sigue por facturar');
select pg_temp.facturar('f2', 'c1', 'E001-5992', 5900, 'Saldo 50 %');
select test.afirmar(pg_temp.sin_leer('conta', 'Por facturar: ' || pg_temp.txt('cod_ot1')) = 0, 'facturada entera, el aviso se da por leído');
select pg_temp.como('conta');
set local role authenticated;
select public.anular_factura_venta(pg_temp.id('f2'), 'Salió con el RUC equivocado');
reset role;
select test.afirmar(pg_temp.sin_leer('conta', 'Por facturar: ' || pg_temp.txt('cod_ot1')) = 0
    and (select count(*) from public.notificaciones where usuario_id = pg_temp.id('admin') and leida_en is null
          and titulo = 'Por facturar: ' || pg_temp.txt('cod_ot1')
          and cuerpo = 'Se anuló la factura E001-5992: la OT ' || pg_temp.txt('num_ot1') || ' espera otra. Motivo: Salió con el RUC equivocado. Es de la cotización QA-599-c1, de QA CLIENTE 599 S.A.C.') = 1,
  'anulada la factura, el saldo vuelve a esperar la suya: no se le repite a quien la anuló, y al resto le llega');

-- El código que llega después de la OT, y la venta de dos unidades.
select pg_temp.cotizar('c2', 2);
select pg_temp.emitir('c2', 'ot2', 'QA599B SR/2');
select pg_temp.como('admin');
do $$ begin
  -- Como nació la OT que todavía no tenía código: sin él y sin aviso.
  set local session_replication_role = replica;
  update public.unidades set codigo_interno = null where id = (select unidad_id from public.ordenes_trabajo where id = pg_temp.id('ot2'));
  delete from public.notificaciones where titulo = 'Por facturar: ' || pg_temp.txt('cod_ot2');
  set local session_replication_role = origin;
  update public.unidades set codigo_interno = 'QA599B SR/2' where id = (select unidad_id from public.ordenes_trabajo where id = pg_temp.id('ot2'));
end $$;
select pg_temp.le_llega('conta', 'Por facturar: ' || pg_temp.txt('cod_ot2'), '/contabilidad/facturacion', '%QA-599-c2 (unidad 1 de 2), de QA CLIENTE 599 S.A.C.');

-- El código que se corrige: su aviso sin leer pasa al nuevo (20270103100000), y quien ya lo leyó recibe
-- uno solo que lo dice. Nunca dos por lo mismo.
savepoint corregido;
create function pg_temp.corrige_el_codigo(p_nuevo text) returns void language sql as $$
  select pg_temp.como('admin');
  update public.unidades set codigo_interno = p_nuevo where id = (select unidad_id from public.ordenes_trabajo where id = pg_temp.id('ot2'));
$$;
create function pg_temp.lo_que_tiene(p_quien text) returns text language sql volatile as $$
  select string_agg(titulo || ' = ' || cuerpo, ' | ' order by titulo) from public.notificaciones
   where usuario_id = pg_temp.id(p_quien) and leida_en is null and origen_id in (pg_temp.id('c2'), pg_temp.id('ot2'))
$$;
savepoint antes_de_corregir;
select pg_temp.corrige_el_codigo('QA599H SR/2');
select test.afirmar(pg_temp.lo_que_tiene('conta') = 'Por facturar: ' || public.normalizar_codigo_interno('QA599H SR/2') || ' = La OT ' || pg_temp.txt('num_ot2')
    || ' ya tiene su código. Es de la cotización QA-599-c2 (unidad 1 de 2), de QA CLIENTE 599 S.A.C.',
  'corregido el código, a Contabilidad le queda el mismo aviso con el nuevo: ' || coalesce(pg_temp.lo_que_tiene('conta'), 'nada'));
rollback to savepoint antes_de_corregir;
update public.notificaciones set leida_en = now() where usuario_id = pg_temp.id('conta') and leida_en is null;
select pg_temp.corrige_el_codigo('QA599H SR/2');
select test.afirmar(pg_temp.lo_que_tiene('conta') like 'El código ' || pg_temp.txt('cod_ot2') || ' ahora es ' || public.normalizar_codigo_interno('QA599H SR/2') || ' = %'
    and pg_temp.lo_que_tiene('conta') not like '% | %',
  'si ya lo había leído, uno solo que dice cuál es ahora: ' || coalesce(pg_temp.lo_que_tiene('conta'), 'nada'));
rollback to savepoint antes_de_corregir;
-- El de la factura anulada nombra su OT: por ella pasa al código nuevo.
select pg_temp.facturar('f9', 'c2', 'E001-5999', 5900, 'La primera unidad');
select test.afirmar(pg_temp.lo_que_tiene('conta') is null, 'facturada la unidad, no queda nada: ' || coalesce(pg_temp.lo_que_tiene('conta'), ''));
select pg_temp.como('admin');
set local role authenticated;
select public.anular_factura_venta(pg_temp.id('f9'), 'Salió con el RUC equivocado');
reset role;
select pg_temp.corrige_el_codigo('QA599H SR/2');
select test.afirmar(pg_temp.lo_que_tiene('conta') like '%Por facturar: ' || public.normalizar_codigo_interno('QA599H SR/2') || ' = Se anuló la factura E001-5999: la OT '
    || pg_temp.txt('num_ot2') || ' espera otra.%' and pg_temp.lo_que_tiene('conta') not like '%Por facturar: ' || pg_temp.txt('cod_ot2') || '%',
  'el de la factura anulada también pasa al nuevo: ' || coalesce(pg_temp.lo_que_tiene('conta'), 'nada'));
rollback to savepoint antes_de_corregir;
-- Sin código no se puede facturar.
select pg_temp.corrige_el_codigo(null);
select test.afirmar(pg_temp.lo_que_tiene('conta') is null, 'sin código, no queda por facturar: ' || coalesce(pg_temp.lo_que_tiene('conta'), ''));
rollback to savepoint corregido;

-- La OT que pasa a otro comprador: lo que falta facturar es de la venta nueva.
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000598', 'QA OTRO COMPRADOR 599 S.A.C.');
select pg_temp.cotizar('c7', 1);
select pg_temp.emitir('c7', 'ot7', 'QA599G SR/7');
select set_config('prueba.cliente_de_antes', pg_temp.txt('cliente'), true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000598'), true);
select pg_temp.cotizar('c8', 1);
select set_config('prueba.cliente', pg_temp.txt('cliente_de_antes'), true);
select pg_temp.como('ofi');
set local role authenticated;
select public.editar_ot_con_historial(o.id, o.actualizado_en, jsonb_build_object(
    'descripcion', o.descripcion, 'prioridad', o.prioridad, 'fecha_entrega_comprometida', coalesce(o.fecha_entrega_comprometida, current_date + 30)::text,
    'codigo_interno', u.codigo_interno, 'marca', coalesce(u.marca, ''), 'modelo', coalesce(u.modelo, ''), 'unidad_version', u.actualizado_en,
    'cotizacion_nueva_id', pg_temp.txt('c8')), 'El cliente cedió la unidad a otro comprador')
  from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot7');
reset role;
select test.afirmar(
  (select cotizacion_pdf_id = pg_temp.id('c8') from public.ordenes_trabajo where id = pg_temp.id('ot7'))
  and (select count(*) = 1 and bool_and(origen_id = pg_temp.id('c8') and cuerpo like '%QA-599-c8, de QA OTRO COMPRADOR 599 S.A.C.')
         from public.notificaciones where usuario_id = pg_temp.id('conta') and leida_en is null and titulo = 'Por facturar: ' || pg_temp.txt('cod_ot7')),
  'la OT pasó a otro comprador: queda por facturar en la venta nueva y ya no en la de antes');

-- 2. La OT termina con el vehículo en la planta ---------------------------------------------------
select pg_temp.entra('v1', 'QA599A SR/1');
select pg_temp.taller_termina('QA599A SR/1');
select test.afirmar((select estado = 'TERMINADA' and estado_segun is distinct from 'TRABAJO_TERMINADO' from public.ordenes_trabajo where id = pg_temp.id('ot1')),
  'el taller cerró sus etapas y la OT terminó sola');
select pg_temp.le_llega('req', 'La OT ' || pg_temp.txt('num_ot1') || ' está terminada', '/vehiculos/' || pg_temp.txt('v1'),
  'Las áreas cerraron sus etapas%Cierra la ficha de salida del vehículo QA599A SR/1, adjunta su escaneo firmado y pídele a Tesorería la revisión.');
select pg_temp.no_le_llega('ofi', 'La OT % está terminada', 'es de Requerimientos');
-- Administración da por terminada otra: su función ya lo dice, y no llega dos veces.
select pg_temp.entra('v2', 'QA599B SR/2');
select pg_temp.como('ofi');
set local role authenticated;
select public.dar_por_terminada_la_ot(pg_temp.id('ot2'), 'El cliente se la lleva así, con lo pactado');
select pg_temp.cierre();
reset role;
select test.afirmar(pg_temp.llegaron('req', 'La OT ' || pg_temp.txt('num_ot2') || ' está terminada') = 1, 'la que termina Administración llega una sola vez');

-- La OT se reabre con una etapa más: el vehículo vuelve a esperar, y el aviso que decía lo
-- contrario se da por leído. Al terminar otra vez le llega uno, no dos.
savepoint reabierta;
select pg_temp.como('rrhh');
set local role authenticated;
select set_config('prueba.etapa_mas', public.guardar_etapa_codigo(null, 'QA599A SR/1', 'Retoque', pg_temp.id('area_MTZ'), pg_temp.txt('hoy')::date, pg_temp.txt('hoy')::date + 60)::text, true);
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' from public.ordenes_trabajo where id = pg_temp.id('ot1'))
    and pg_temp.sin_leer('req', 'La OT ' || pg_temp.txt('num_ot1') || ' está terminada') = 0
    and pg_temp.sin_leer('req', 'La OT ' || pg_temp.txt('num_ot2') || ' está terminada') = 1,
  'la OT se reabrió: «está terminada» se da por leído, y el de la otra sigue');
select pg_temp.como('mtz');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('etapa_mas'), 'FIN', pg_temp.txt('hoy')::date, null);
select pg_temp.cierre();
reset role;
select test.afirmar(pg_temp.sin_leer('req', 'La OT ' || pg_temp.txt('num_ot1') || ' está terminada') = 1, 'terminada otra vez, le llega uno');
rollback to savepoint reabierta;

-- El que ya estaba revisado dice que ya puede salir, y espera hasta que salga; con la revisión
-- pedida y sin responder, no hay nada nuevo que hacer.
create function pg_temp.revision(p_reg text, p_estado text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into public.registro_vehiculo_revisiones (registro_id, concepto, solicitado_por, estado, respuesta, atendido_por, atendido_en, creado_en)
  values (pg_temp.id(p_reg), 'Revisar si el cliente pagó', pg_temp.id('req'), p_estado, case when p_estado <> 'PENDIENTE' then 'Está al día' end,
          case when p_estado <> 'PENDIENTE' then pg_temp.id('tes') end, case when p_estado <> 'PENDIENTE' then now() end, now() - interval '1 day');
  set local session_replication_role = origin;
end $$;
savepoint ya_revisado;
select pg_temp.cotizar('c9', 1), pg_temp.cotizar('c10', 1), pg_temp.cotizar('c11', 1);
select pg_temp.emitir('c9', 'ot9', 'QA599I SR/9');
select pg_temp.emitir('c10', 'ot10', 'QA599J SR/10');
select pg_temp.emitir('c11', 'ot11', 'QA599K SR/11');
select pg_temp.entra('v11', 'QA599K SR/11');
do $$ begin
  set local session_replication_role = replica;
  insert into public.registro_vehiculo_fichas (registro_id, ingreso_cerrado_en, salida_cerrada_en, escaneo_ruta, registrado_por)
  values (pg_temp.id('v11'), now(), now(), pg_temp.txt('v11') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('req'));
  set local session_replication_role = origin;
end $$;
select pg_temp.entra('v9', 'QA599I SR/9');
select pg_temp.entra('v10', 'QA599J SR/10');
select pg_temp.revision('v9', 'ATENDIDA'), pg_temp.revision('v10', 'PENDIENTE');
select pg_temp.anula_gerencia('ot9', 'El cliente la retira sin carrocería'), pg_temp.anula_gerencia('ot10', 'El cliente la retira sin carrocería'),
       pg_temp.anula_gerencia('ot11', 'El cliente la retira sin carrocería');
select pg_temp.le_llega('req', 'Se anuló la OT ' || pg_temp.txt('num_ot11') || ': pide la revisión de la salida del vehículo', '/vehiculos/' || pg_temp.txt('v11'),
  'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. Pídele a Tesorería la revisión de la salida del vehículo QA599K SR/11.');
select public.cerrar_avisos_cumplidos('registro_vehiculos', pg_temp.id('v9'));
select pg_temp.le_llega('req', 'Se anuló la OT ' || pg_temp.txt('num_ot9') || ': su vehículo ya puede salir', '/vehiculos/' || pg_temp.txt('v9'),
  'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. Tesorería ya revisó la salida, así que ya puede salir el vehículo QA599I SR/9.');
select pg_temp.no_le_llega('req', '%' || pg_temp.txt('num_ot10') || '%', 'su revisión ya está pedida');
do $$ begin
  set local session_replication_role = replica;
  update public.registro_vehiculos set salida_en = now(), salida_por = pg_temp.id('req') where id = pg_temp.id('v9');
  set local session_replication_role = origin;
  perform public.cerrar_avisos_cumplidos('registro_vehiculos', pg_temp.id('v9'));
end $$;
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT ' || pg_temp.txt('num_ot9') || ': su vehículo ya puede salir') = 0, 'cuando sale, se da por leído');
rollback to savepoint ya_revisado;

-- La revisión de Tesorería lo cierra. La ficha firmada no es de esta prueba.
select pg_temp.como('tes');
do $$ begin
  set local session_replication_role = replica;
  insert into public.registro_vehiculo_revisiones (id, registro_id, concepto, solicitado_por, estado)
  values (gen_random_uuid(), pg_temp.id('v1'), 'Revisar si el cliente pagó', pg_temp.id('req'), 'PENDIENTE');
  set local session_replication_role = origin;
end $$;
set local role authenticated;
select public.responder_revision_salida((select id from public.registro_vehiculo_revisiones where registro_id = pg_temp.id('v1')), 'ATENDIDA', 'Está al día');
reset role;
select test.afirmar(pg_temp.sin_leer('req', 'La OT ' || pg_temp.txt('num_ot1') || ' está terminada') = 0
    and pg_temp.sin_leer('req', 'La OT ' || pg_temp.txt('num_ot2') || ' está terminada') = 1,
  'revisada la salida de uno, su aviso se da por leído y el del otro sigue');

-- 3. Tesorería libera la salida: falta el acta ----------------------------------------------------
select pg_temp.como('tes');
set local role authenticated;
insert into public.liberaciones_tesoreria (orden_id) values (pg_temp.id('ot1'));
reset role;
select pg_temp.le_llega('ofi', 'Orden ' || pg_temp.txt('num_ot1') || ' con la salida liberada: falta el acta', '/ordenes/' || pg_temp.txt('ot1'),
  'El cliente está al día: ya se puede entregar. Registra su acta de conformidad%');
select test.afirmar(pg_temp.sin_leer('ofi', 'Orden ' || pg_temp.txt('num_ot1') || ' terminada') = 0,
  'y reemplaza al de «terminada», que pedía la misma acta');
select pg_temp.no_le_llega('tes', '%falta el acta', 'Tesorería ya hizo lo suyo'), pg_temp.no_le_llega('alm', '%falta el acta', 'ni es de Almacén');
select pg_temp.como('ofi');
set local role authenticated;
insert into public.ot_entregas (orden_id, recibe_nombre, recibe_documento, garantia_meses) values (pg_temp.id('ot1'), 'Ana Recibe', '44556677', 12);
reset role;
select test.afirmar(pg_temp.llegaron('ofi', 'Orden ' || pg_temp.txt('num_ot1') || ' con la salida liberada: falta el acta') = 1
    and pg_temp.sin_leer('ofi', 'Orden ' || pg_temp.txt('num_ot1') || ' con la salida liberada: falta el acta') = 0,
  'registrada el acta, el aviso se da por leído');
-- Con el acta ya registrada no hay nada que pedir (la que se entregó con permiso y se libera después).
select set_config('prueba.lib_antes', (select count(*)::text from public.notificaciones where titulo like '%salida liberada%'), true);
savepoint con_acta;
do $$ begin
  set local session_replication_role = replica;
  delete from public.liberaciones_tesoreria where orden_id = pg_temp.id('ot1');
  set local session_replication_role = origin;
end $$;
select pg_temp.como('tes');
set local role authenticated;
insert into public.liberaciones_tesoreria (orden_id) values (pg_temp.id('ot1'));
reset role;
select test.afirmar((select count(*)::text from public.notificaciones where titulo like '%salida liberada%') = pg_temp.txt('lib_antes'),
  'con el acta registrada, la liberación no la vuelve a pedir');
rollback to savepoint con_acta;
-- La que se libera antes de terminar no lo dice todavía: lo dirá al terminar.
select pg_temp.cotizar('c3', 1);
select pg_temp.emitir('c3', 'ot3', 'QA599C SR/3');
select pg_temp.como('tes');
set local role authenticated;
insert into public.liberaciones_tesoreria (orden_id) values (pg_temp.id('ot3'));
reset role;
select pg_temp.no_le_llega('ofi', 'Orden ' || pg_temp.txt('num_ot3') || ' con la salida liberada%', 'todavía en el taller');

-- 4. Gerencia anula la OT -------------------------------------------------------------------------
select pg_temp.entra('v3', 'QA599C SR/3');
select set_config('prueba.antes', (select count(*)::text from public.notificaciones), true);
select pg_temp.anula_gerencia('ot3', 'El cliente cambió de unidad');
select pg_temp.le_llega('ofi', 'Se anuló la OT de la cotización QA-599-c3: falta otra', '/cotizaciones/pdf?estado=APROBADA_SIN_OT#' || pg_temp.txt('c3'),
  'La OT ' || pg_temp.txt('num_ot3') || ' era de QA CLIENTE 599 S.A.C. Motivo: El cliente cambió de unidad. Si la venta sigue, sube la OT que la reemplaza.');
select pg_temp.le_llega('ven', 'Se anuló la OT de tu venta QA-599-c3', '/cotizaciones/pdf#' || pg_temp.txt('c3'),
  '%Motivo: El cliente cambió de unidad. Administración sube otra si la venta sigue.');
select pg_temp.le_llega(q, 'Orden ' || pg_temp.txt('num_ot3') || ' anulada · ' || pg_temp.txt('cod_ot3'), '/ordenes/' || pg_temp.txt('ot3'),
  'Gerencia la anuló: ya no se trabaja. Motivo: El cliente cambió de unidad.') from unnest(array['mtz', 'dis', 'admin']) q;
select pg_temp.le_llega('req', 'Se anuló la OT ' || pg_temp.txt('num_ot3') || ': pide la revisión de la salida del vehículo', '/vehiculos/' || pg_temp.txt('v3'),
  'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. Cierra la ficha de salida del vehículo QA599C SR/3, adjunta su escaneo firmado y pídele a Tesorería la revisión.');
select test.afirmar(pg_temp.sin_leer('ger', 'OT ' || pg_temp.txt('num_ot3') || ' emitida en el sistema') = 0
    and pg_temp.llegaron('ger', 'OT ' || pg_temp.txt('num_ot3') || ' emitida en el sistema') = 1,
  'el que le contaba a Gerencia que la OT se emitió se da por leído al anularla');
-- Era una garantía: Administración abre la suya, el vehículo la espera y avisa cuando termina.
create function pg_temp.garantia_terminada(p_ot text) returns void language plpgsql as $$
begin
  perform pg_temp.como('ofi');
  set local role authenticated;
  perform public.dar_por_terminada_la_garantia(pg_temp.id(p_ot), null);
  perform pg_temp.cierre();
  reset role;
  perform test.afirmar((select estado = 'TERMINADA' from public.ordenes_trabajo where id = pg_temp.id(p_ot)), 'la garantía ' || p_ot || ' queda terminada');
end $$;
savepoint era_garantia;
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
select '9597-2026', o.cliente_id, o.unidad_id, o.sede_id, 'GARANTIA', 'NORMAL', 'Garantía 599', 'APROBADA' from public.ordenes_trabajo o where o.id = pg_temp.id('ot3');
select set_config('prueba.gar_ot3', (select id::text from public.ordenes_trabajo where numero = '9597-2026'), true);
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT ' || pg_temp.txt('num_ot3') || ': pide la revisión de la salida del vehículo') = 0,
  'abierta la garantía de la misma unidad, el vehículo la espera');
select pg_temp.garantia_terminada('gar_ot3');
select pg_temp.le_llega('req', 'La OT 9597-2026 está terminada', '/vehiculos/' || pg_temp.txt('v3'), 'Administración dio por terminada la garantía. %');
rollback to savepoint era_garantia;
-- Revisada su salida, se da por leído; después sigue sin revisar, para lo que falta de la prueba.
savepoint revisado;
do $$ begin
  set local session_replication_role = replica;
  insert into public.registro_vehiculo_revisiones (id, registro_id, concepto, solicitado_por, estado)
  values (gen_random_uuid(), pg_temp.id('v3'), 'Revisar si el cliente pagó', pg_temp.id('req'), 'PENDIENTE');
  set local session_replication_role = origin;
end $$;
select pg_temp.como('tes');
set local role authenticated;
select public.responder_revision_salida((select id from public.registro_vehiculo_revisiones where registro_id = pg_temp.id('v3')), 'ATENDIDA', 'Está al día');
reset role;
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT ' || pg_temp.txt('num_ot3') || ': pide la revisión de la salida del vehículo') = 0,
  'revisada la salida del vehículo de la OT anulada, su aviso se da por leído');
rollback to savepoint revisado;
-- Administración sube la que la reemplaza, con el mismo código: el vehículo la espera a ella. Si
-- también se anula, otra vez puede salir, aunque siga enlazado a la primera.
savepoint reemplazo;
select pg_temp.emitir('c3', 'ot3b', 'QA599C SR/3');
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT ' || pg_temp.txt('num_ot3') || ': pide la revisión de la salida del vehículo') = 0
    and public.vehiculo_lo_que_falta_para_salir(pg_temp.id('v3'), false) is not null,
  'con la OT que la reemplaza, el vehículo vuelve a esperar y su aviso se da por leído');
-- Si la termina Administración, avisa su función, que ya busca este vehículo: no se repite.
savepoint la_termina_administracion;
select pg_temp.como('ofi');
set local role authenticated;
select public.dar_por_terminada_la_ot(pg_temp.id('ot3b'), 'La unidad quedó lista');
select pg_temp.cierre();
reset role;
select test.afirmar(pg_temp.llegaron('req', 'La OT ' || pg_temp.txt('num_ot3b') || ' está terminada') = 1, 'la que termina Administración llega una sola vez, también al que entró con la anulada');
rollback to savepoint la_termina_administracion;
-- La que se anula de la misma unidad, con esa otra por terminar: el vehículo sigue esperando.
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
select '9593-2026', pg_temp.id('cliente'), o.unidad_id, o.sede_id, 'MANTENIMIENTO', 'NORMAL', 'Mantenimiento 599', 'APROBADA'
  from public.ordenes_trabajo o where o.id = pg_temp.id('ot3b');
select set_config('prueba.man3', (select id::text from public.ordenes_trabajo where numero = '9593-2026'), true);
select pg_temp.anula_gerencia('man3', 'Se registró dos veces');
select pg_temp.no_le_llega('req', '%9593-2026%', 'la unidad tiene otra OT por terminar');
select pg_temp.anula_gerencia('ot3b', 'El cliente desistió de la compra');
select pg_temp.le_llega('req', 'Se anuló la OT ' || pg_temp.txt('num_ot3b') || ': pide la revisión de la salida del vehículo', '/vehiculos/' || pg_temp.txt('v3'),
  'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. %');
rollback to savepoint reemplazo;
select test.afirmar((select count(*) = 1 and bool_and(leida_en is not null) from public.notificaciones
                       where usuario_id = pg_temp.id('ven') and origen_id = pg_temp.id('c3') and titulo = 'Tu cotización ya tiene su código'),
  'y a Ventas, el que decía que su cotización ya tenía OT se da por leído');
select pg_temp.no_le_llega('ger', '%' || pg_temp.txt('num_ot3') || ' anulada%', 'la anuló Gerencia'),
       pg_temp.no_le_llega('gco', '%QA-599-c3%', 'la venta es del vendedor, que sigue'),
       pg_temp.no_le_llega('alm', '%' || pg_temp.txt('num_ot3') || ' anulada%', 'Almacén no la seguía');
select test.afirmar(not exists (select 1 from public.notificaciones n where n.creado_en >= now() and n.leida_en is null
                                   and n.titulo ~ 'anul' and (n.titulo || n.cuerpo) ~ pg_temp.txt('num_ot3')
                                 group by n.usuario_id having count(*) > 1),
  'a nadie le llegan dos avisos de la misma anulación');
select test.afirmar(pg_temp.sin_leer('conta', 'Por facturar: ' || pg_temp.txt('cod_ot3')) = 0,
  'y a Contabilidad ya no le queda por facturar');
-- Administración sube otra: lo que pedía está hecho.
select pg_temp.emitir('c3', 'ot4', 'QA599D SR/4');
select test.afirmar(pg_temp.sin_leer('ofi', 'Se anuló la OT de la cotización QA-599-c3: falta otra') = 0
    and pg_temp.sin_leer('ven', 'Se anuló la OT de tu venta QA-599-c3') = 1,
  'con la OT nueva, el de Administración se da por leído; el de Ventas lo lee Ventas');

-- Quien registró la venta ya no está y la anula el administrador: le llega a quien aprueba las
-- cotizaciones, sin decirle «tu venta».
select pg_temp.como('admin');
update public.usuarios set activo = false where id = pg_temp.id('ven');
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'El cliente desistió de la compra' where id = pg_temp.id('ot4');
select pg_temp.cierre();
select pg_temp.le_llega('ger', 'Se anuló la OT de la venta QA-599-c3', '/cotizaciones/pdf#' || pg_temp.txt('c3'),
  '%El cliente desistió de la compra. Administración sube otra si la venta sigue.');
select pg_temp.no_le_llega('ger', 'Se anuló la OT de tu venta%', 'no es la suya'), pg_temp.no_le_llega('ven', '%' || pg_temp.txt('num_ot4') || '%', 'su cuenta está apagada');
select pg_temp.como('admin');
update public.usuarios set activo = true where id = pg_temp.id('ven');

-- La que Gerencia no aprobó: lo sabe quien la registró, y el taller no la conocía.
select pg_temp.como('admin');
select set_config('prueba.uni5', (select gen_random_uuid())::text, true);
insert into public.unidades (id, cliente_id, codigo_interno, placa, tipo_vehiculo)
values (pg_temp.id('uni5'), pg_temp.id('cliente'), 'QA599E SR/5', 'Q99-599', 'CAMION');
select set_config('prueba.ot5', gen_random_uuid()::text, true);
select pg_temp.como('ofi');
set local role authenticated;
do $$
declare v_ruta text := 'ot/' || pg_temp.txt('ot5') || '/' || gen_random_uuid() || '.pdf'; v_num text := public.numero_de_la_proxima_ot();
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, pg_temp.txt('ofi'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_sin_cotizacion_en_el_sistema(pg_temp.id('ot5'), v_num, pg_temp.id('cliente'), pg_temp.id('uni5'),
    (select id from public.sedes where codigo = 'QA599'), pg_temp.id('carroceria'), 'REPARACION', 'NORMAL', 'Prueba 599 sin aprobar', null,
    null, null, null, null, null, v_ruta, 'MW-OT-' || v_num || '.pdf', 2048, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"}]'::jsonb, '[]'::jsonb);
  perform set_config('prueba.num_ot5', v_num, true);
end $$;
reset role;
select test.afirmar((select estado = 'BORRADOR' from public.ordenes_trabajo where id = pg_temp.id('ot5')), 'la OT sin cotización espera que Gerencia la apruebe');
select pg_temp.anula_gerencia('ot5', 'Se registró dos veces');
select pg_temp.le_llega('ofi', 'Orden ' || pg_temp.txt('num_ot5') || ' anulada', '/ordenes/' || pg_temp.txt('ot5'), 'Gerencia no la aprobó. Motivo: Se registró dos veces.');
select pg_temp.no_le_llega(q, 'Orden ' || pg_temp.txt('num_ot5') || ' anulada%', 'nunca llegó al taller') from unnest(array['mtz', 'dis']) q;

-- 5. La OT de garantía de un reclamo ----------------------------------------------------------------
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
select n, pg_temp.id('cliente'), pg_temp.id('uni5'), (select id from public.sedes where codigo = 'QA599'), 'GARANTIA', 'NORMAL', 'Garantía 599', 'APROBADA'
  from unnest(array['9591-2026', '9592-2026']) n;
select set_config('prueba.gar1', (select id::text from public.ordenes_trabajo where numero = '9591-2026'), true),
       set_config('prueba.gar2', (select id::text from public.ordenes_trabajo where numero = '9592-2026'), true),
       set_config('prueba.rg', gen_random_uuid()::text, true);
select pg_temp.como('ven');
set local role authenticated;
select set_config('prueba.num_rg', (select numero_reclamo from public.garantias_registrar(pg_temp.id('rg'), pg_temp.id('uni5'),
  'La compuerta trasera no cierra y gotea', null, null, '[]')), true);
reset role;
select pg_temp.como('ofi');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg'), pg_temp.id('gar1'));
reset role;
-- Con el vehículo en la planta y la otra OT de garantía ya abierta: el vehículo la espera a ella.
select set_config('prueba.vg', gen_random_uuid()::text, true);
do $$
declare v_ruta text := pg_temp.txt('req') || '/' || pg_temp.txt('vg') || '/ingreso/' || gen_random_uuid() || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, pg_temp.txt('req'), '{"mimetype": "image/jpeg", "size": 150000}');
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_ingreso_vehiculo(pg_temp.id('vg'), null, null, null, '', '', 'GARANTIA', null, 'Llega por su garantía',
    jsonb_build_array(v_ruta), pg_temp.id('gar1'));
  reset role;
end $$;
savepoint su_garantia;
select pg_temp.garantia_terminada('gar1');
select test.afirmar(pg_temp.sin_leer('req', 'La garantía de la OT 9591-2026 está terminada') = 1, 'del que entró con esa garantía avisa su función');
select pg_temp.no_le_llega('req', 'La OT 9591-2026 está terminada', 'no se le repite');
rollback to savepoint su_garantia;
-- La que se termina con el cambio de estado a mano no pasa por esa función.
select pg_temp.como('admin');
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('gar1');
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('gar1');
select pg_temp.cierre();
select pg_temp.le_llega('req', 'La OT 9591-2026 está terminada', '/vehiculos/' || pg_temp.txt('vg'), 'Ya no hay trabajo que esperar. Cierra la ficha %');
rollback to savepoint su_garantia;
select pg_temp.anula_gerencia('gar1', 'Se abrió con el número equivocado');
select pg_temp.no_le_llega('req', '%9591-2026%', 'su unidad tiene otra OT de garantía por terminar');
select pg_temp.le_llega('ofi', 'Reclamo ' || pg_temp.txt('num_rg') || ': falta otra OT de garantía', '/garantias/' || pg_temp.txt('rg'),
  'Se anuló la OT 9591-2026, que lo atendía. Motivo: Se abrió con el número equivocado. Ábrele otra o di que no procede.');
select pg_temp.le_llega('mtz', 'Orden 9591-2026 anulada', '/ordenes/' || pg_temp.txt('gar1'), 'Gerencia la anuló: ya no se trabaja. %');
select pg_temp.le_llega('ven', 'Se anuló la OT de tu reclamo ' || pg_temp.txt('num_rg'), '/garantias/' || pg_temp.txt('rg'), '%Administración le abre otra.');
select test.afirmar((select count(*) = 1 and bool_and(leida_en is not null) from public.notificaciones
                       where usuario_id = pg_temp.id('ven') and origen_id = pg_temp.id('rg') and titulo like 'Tu reclamo % ya tiene su OT de garantía %'),
  'y el que decía que su reclamo ya tenía OT se da por leído: dejó de ser cierto');
select pg_temp.como('ofi');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg'), pg_temp.id('gar2'));
reset role;
select test.afirmar(pg_temp.sin_leer('ofi', 'Reclamo ' || pg_temp.txt('num_rg') || ': falta otra OT de garantía') = 0,
  'enlazada la nueva, el de Administración se da por leído');
-- También se anula: ya no hay trabajo que esperar, hasta que se le abre otra.
select pg_temp.anula_gerencia('gar2', 'Se abrió con el tipo equivocado');
select pg_temp.le_llega('req', 'Se anuló la OT 9592-2026: pide la revisión de la salida del vehículo', '/vehiculos/' || pg_temp.txt('vg'),
  'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. %');
-- La otra puede ser de otro tipo: también la espera, y cuando Administración la da por terminada se entera.
savepoint de_otro_tipo;
select pg_temp.cotizar('c12', 1);
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, cotizacion_pdf_id)
values ('9596-2026', pg_temp.id('cliente'), pg_temp.id('uni5'), (select id from public.sedes where codigo = 'QA599'), 'REPARACION', 'NORMAL', 'Reparación 599', 'APROBADA', pg_temp.id('c12'));
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT 9592-2026: pide la revisión de la salida del vehículo') = 0,
  'con una reparación abierta, el vehículo la espera y su aviso se da por leído');
savepoint a_mano;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where numero = '9596-2026';
update public.ordenes_trabajo set estado = 'TERMINADA' where numero = '9596-2026';
select pg_temp.cierre();
select pg_temp.le_llega('req', 'La OT 9596-2026 está terminada', '/vehiculos/' || pg_temp.txt('vg'), 'Ya no hay trabajo que esperar. %');
rollback to savepoint a_mano;
select pg_temp.como('ofi');
set local role authenticated;
select public.dar_por_terminada_la_ot((select id from public.ordenes_trabajo where numero = '9596-2026'), 'La reparación quedó lista');
select pg_temp.cierre();
reset role;
select pg_temp.le_llega('req', 'La OT 9596-2026 está terminada', '/vehiculos/' || pg_temp.txt('vg'), 'Administración la dio por terminada. %');
rollback to savepoint de_otro_tipo;
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('9594-2026', pg_temp.id('cliente'), pg_temp.id('uni5'), (select id from public.sedes where codigo = 'QA599'), 'GARANTIA', 'NORMAL', 'Garantía 599', 'APROBADA');
select test.afirmar(pg_temp.sin_leer('req', 'Se anuló la OT 9592-2026: pide la revisión de la salida del vehículo') = 0,
  'con otra OT de garantía, el vehículo la espera y su aviso se da por leído');
select set_config('prueba.gar3', (select id::text from public.ordenes_trabajo where numero = '9594-2026'), true);
-- Sin reclamo que la espere, la anulada no habla de otra OT.
savepoint sin_reclamo;
select pg_temp.anula_gerencia('gar3', 'Se registró dos veces');
select pg_temp.le_llega('req', 'Se anuló la OT 9594-2026: pide la revisión de la salida del vehículo', '/vehiculos/' || pg_temp.txt('vg'),
  'Ya no hay trabajo que esperar. Cierra la ficha de salida del vehículo %');
rollback to savepoint sin_reclamo;
-- Con el estado de la OT a mano («Entre áreas»), la garantía termina igual y el aviso sale.
savepoint a_mano;
select pg_temp.como('admin');
select public.cambiar_regla_entre_areas('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', null, 'Check 599: el estado lo cambia quien tiene el permiso.');
select pg_temp.como('ofi');
set local role authenticated;
select public.dar_por_terminada_la_garantia(pg_temp.id('gar3'), null);
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'APROBADA' from public.ordenes_trabajo where id = pg_temp.id('gar3')), 'con esa regla la OT no cambia sola');
select pg_temp.le_llega('req', 'La OT 9594-2026 está terminada', '/vehiculos/' || pg_temp.txt('vg'), 'Administración dio por terminada la garantía. %');
rollback to savepoint a_mano;
select pg_temp.garantia_terminada('gar3');
select pg_temp.le_llega('req', 'La OT 9594-2026 está terminada', '/vehiculos/' || pg_temp.txt('vg'),
  'Administración dio por terminada la garantía. Cierra la ficha de salida del vehículo %');
select test.afirmar(pg_temp.llegaron('req', 'La OT 9594-2026 está terminada') = 1, 'una sola vez, aunque después cambie el estado de la OT');

-- 6. Un aviso que falla no detiene el paso ------------------------------------------------------------
savepoint falla;
create or replace function public.quien_registro_la_puede_cancelar(p_cotizacion uuid) returns boolean language plpgsql as $$
begin raise exception 'Falla a propósito (check 599)'; end $$;
select pg_temp.cotizar('c6', 1);
select pg_temp.emitir('c6', 'ot6', 'QA599F SR/6');
select pg_temp.anula_gerencia('ot6', 'Anulada con el aviso fallando');
select test.afirmar((select estado = 'ANULADA' from public.ordenes_trabajo where id = pg_temp.id('ot6'))
    and not exists (select 1 from public.notificaciones where titulo like 'Orden ' || pg_temp.txt('num_ot6') || ' anulada%'),
  'si el aviso falla, la OT se anula igual');
rollback to savepoint falla;
savepoint falla;
create or replace function public.resumen_para_aviso(p_texto text, p_largo integer default 160) returns text language plpgsql as $$
begin raise exception 'Falla a propósito (check 599)'; end $$;
select pg_temp.cotizar('c6', 1);
select pg_temp.emitir('c6', 'ot6', 'QA599F SR/6');
alter table public.cotizaciones_pdf rename column archivada_en to archivada_en_599;
select pg_temp.anula_gerencia('ot6', 'Anulada con el aviso fallando');
select test.afirmar((select estado = 'ANULADA' from public.ordenes_trabajo where id = pg_temp.id('ot6')),
  'tampoco si falla lo que lee antes de avisar');
rollback to savepoint falla;

rollback;
