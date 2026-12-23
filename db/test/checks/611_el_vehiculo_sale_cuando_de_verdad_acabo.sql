-- El vehículo sale cuando de verdad acabó (migración 20270101100000; punto 01 de
-- la supervisión del 2026-12-23):
--   * con el 100 % del avance y Acabados sin cerrar su etapa no sale, ni se le
--     pide la revisión a Tesorería, y la pantalla dice qué falta y de quién es;
--   * tampoco mientras a una de las tres áreas le falte su etapa, hasta que
--     Recursos Humanos se la dé o marque que la unidad no la lleva;
--   * el del código sin ninguna etapa sale como siempre, con el 100 % de lo
--     reportado y el visto de Tesorería, o cuando Administración da por
--     terminada la OT; si se reabre para un retrabajo, vuelve a esperar;
--   * si Gerencia anula la OT con el vehículo adentro, sale con el visto de
--     Tesorería y sin esperar un avance que ya nadie va a completar, salvo que
--     otra OT la reemplace: entonces espera la nueva, y es la nueva la que queda
--     «Entregada» con la salida (y vuelve si esa salida se anula). La OT de un
--     trabajo anterior de la misma unidad no se toca.
-- Cada paso con la cuenta del puesto que lo da y `set local role authenticated`.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000611', 'PRUEBAS 611 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA611', 'Taller prueba 611') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA611' \gset
select test.crear_usuario('Ada', 'Admin', 'admin611@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente611@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas611@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina611@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh611@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Reni', 'Requerimientos', 'req611@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
select test.crear_usuario('Teo', 'Tesoro', 'tesoreria611@demo.pe', 'TESORERIA', :'sede_id') as tes_id \gset
-- Una sola Supervisión activa por área: si la base ya tiene la suya, se usa esa.
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz611@demo.pe', 'SUPERVISOR', :'sede_id')) as mtz_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'mtz_id';
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'ACB' where u.activo limit 1),
  test.crear_usuario('Ana', 'Acabados', 'sup.acb611@demo.pe', 'SUPERVISOR', :'sede_id')) as acb_id \gset
update public.usuarios set area_id = (select id from public.areas where codigo = 'ACB') where id = :'acb_id';
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000611', 'QA CLIENTE DE LA OT 611');

select set_config('prueba.admin', :'admin_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.req', :'req_id', true),
       set_config('prueba.tes', :'tes_id', true),
       set_config('prueba.mtz', :'mtz_id', true), set_config('prueba.acb', :'acb_id', true),
       set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true),
       set_config('prueba.area_prd', (select id::text from public.areas where codigo = 'PRD'), true),
       set_config('prueba.area_acb', (select id::text from public.areas where codigo = 'ACB'), true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000611'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);

create function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create function pg_temp.txt(p_clave text) returns text language sql as $$
  select current_setting('prueba.' || p_clave);
$$;
create function pg_temp.dia(p_dias_atras integer) returns date language sql as $$
  select current_setting('prueba.hoy')::date - p_dias_atras;
$$;
create function pg_temp.como(p_clave text) returns void language sql as $$
  select test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
$$;
-- El cierre de la transacción: atiende lo diferido, como el commit, y lo deja
-- diferido otra vez para el paso siguiente.
create function pg_temp.cierre() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;
create function pg_temp.ot(p_clave text) returns public.ordenes_trabajo language sql as $$
  select t from public.ordenes_trabajo t where t.id = current_setting('prueba.' || p_clave)::uuid;
$$;

-- Ventas sube la cotización, Gerencia la aprueba y Administración emite la OT
-- con el código de su unidad, como las de la empresa.
create function pg_temp.emitir(p_clave text, p_codigo text) returns void language plpgsql as $$
declare
  v_cot  uuid := gen_random_uuid();
  v_ot   uuid := gen_random_uuid();
  v_num  text;
  v_ruta text;
begin
  perform pg_temp.como('ventas');
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (v_cot, 'QA-611-' || p_clave, pg_temp.id('cliente'), pg_temp.id('carroceria'),
          'cot.pdf', 'cot/' || v_cot || '/cot.pdf', 'application/pdf', 120, pg_temp.id('ventas'), 9000, 'PEN', 1);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  reset role;
  perform pg_temp.como('oficina');
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || v_ot || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, pg_temp.txt('oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(v_cot, v_ot, v_num, p_codigo, 'SEMIRREMOLQUE', null, v_ruta,
    'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true}]'::jsonb);
  perform pg_temp.cierre();
  reset role;
  perform set_config('prueba.' || p_clave, v_ot::text, true);
  perform set_config('prueba.num_' || p_clave, v_num, true);
  perform set_config('prueba.cod_' || p_clave, public.normalizar_codigo_interno(p_codigo), true);
end $$;
-- RR. HH. registra una persona de taller por área: el reporte diario la pide.
select pg_temp.como('rrhh');
set local role authenticated;
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Juan', 'Habilitador 611', '70000611', 'Habilitador',
  pg_temp.id('area_mtz'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-61', null) as juan_id \gset
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Pía', 'Pintora 611', '71000611', 'Pintora',
  pg_temp.id('area_acb'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-62', null) as pia_id \gset
reset role;
select set_config('prueba.gente_mtz', :'juan_id', true), set_config('prueba.gente_acb', :'pia_id', true);

-- El reporte diario de un área: sus trabajos y una persona en el primero.
create function pg_temp.reportar(p_area text, p_codigo text, p_dias_atras integer, p_trabajos jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_area);
  set local role authenticated;
  perform public.registrar_reporte_diario(gen_random_uuid(), pg_temp.dia(p_dias_atras), p_codigo,
    'Avance del día', 'Trabajo del día en la unidad.',
    (select jsonb_agg(t.trabajo || jsonb_build_object('personal',
              case when t.n = 1 then jsonb_build_array(jsonb_build_object('trabajador_id', pg_temp.txt('gente_' || p_area), 'horas', 1))
                   else '[]'::jsonb end) order by t.n)
       from jsonb_array_elements(p_trabajos) with ordinality t(trabajo, n)), null, null);
  perform pg_temp.cierre();
  reset role;
end $$;
create function pg_temp.etapa(p_clave text, p_codigo text, p_nombre text, p_area text) returns void language plpgsql as $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform set_config('prueba.' || p_clave, public.guardar_etapa_codigo(null, p_codigo, p_nombre, pg_temp.id('area_' || p_area),
    pg_temp.dia(6), pg_temp.dia(-60))::text, true);
  perform pg_temp.cierre();
  reset role;
end $$;
-- Recursos Humanos marca el área que la unidad no lleva.
create function pg_temp.no_lleva(p_codigo text, p_area text) returns void language plpgsql as $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.marcar_area_que_no_lleva(p_codigo, pg_temp.id('area_' || p_area), 'Check 611: esta unidad no pasa por ahí');
  perform pg_temp.cierre();
  reset role;
end $$;
create function pg_temp.marcar(p_area text, p_etapa text, p_paso text, p_dias_atras integer, p_nota text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_area);
  set local role authenticated;
  perform public.marcar_etapa_codigo(pg_temp.id(p_etapa), p_paso, pg_temp.dia(p_dias_atras), p_nota);
  perform pg_temp.cierre();
  reset role;
end $$;
select set_config('prueba.todo_ingreso', (select jsonb_object_agg(codigo, jsonb_build_object('ingreso', 'CONFORME'))::text
                                            from public.control_vehicular_items), true),
       set_config('prueba.todo_salida', (select jsonb_object_agg(codigo, jsonb_build_object('salida', 'CONFORME'))::text
                                           from public.control_vehicular_items), true);
-- La foto ya subida a Storage por Requerimientos, en la carpeta del registro.
create function pg_temp.foto(p_registro text, p_momento text) returns jsonb language plpgsql as $$
declare v_ruta text := current_setting('prueba.req') || '/' || current_setting('prueba.' || p_registro) || '/' || p_momento
                       || '/' || gen_random_uuid() || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, current_setting('prueba.req'), '{"mimetype": "image/jpeg", "size": 150000}');
  return jsonb_build_array(v_ruta);
end $$;
-- Requerimientos, que lleva el registro de vehículos (`vehiculos.registrar`),
-- registra el ingreso por el código de la unidad.
create function pg_temp.entra_el_vehiculo(p_reg text, p_codigo text) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_reg, gen_random_uuid()::text, true);
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_ingreso_vehiculo(pg_temp.id(p_reg), null, null, p_codigo, '', '', 'FABRICACION', null,
    'Llega para su carrocería', pg_temp.foto(p_reg, 'ingreso'));
  perform pg_temp.cierre();
  reset role;
end $$;
-- La ficha del vehículo cerrada, de ingreso y de salida, con su escaneo firmado:
-- lo que Requerimientos llena antes de pedirle la revisión a Tesorería.
create function pg_temp.ficha(p_reg text) returns void language plpgsql as $$
declare
  v_pdf text := pg_temp.txt(p_reg) || '/' || gen_random_uuid() || '.pdf';
begin
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_INGRESO', jsonb_build_object(
    'marca', 'Volvo', 'conductor_ingreso', 'Juan Prueba', 'dni_ingreso', '00000000', 'fecha_ingreso', current_date,
    'combustible_ingreso', '1/2', 'items', pg_temp.txt('todo_ingreso')::jsonb));
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_SALIDA', jsonb_build_object(
    'conductor_salida', 'Ana Prueba', 'dni_salida', '11111111', 'fecha_salida', current_date, 'combustible_salida', '1/4',
    'items', pg_temp.txt('todo_salida')::jsonb));
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fichas-vehiculos', v_pdf, pg_temp.txt('req'), '{"mimetype": "application/pdf", "size": 350000}');
  perform public.adjuntar_ficha_vehiculo_firmada(pg_temp.id(p_reg), v_pdf, 'ficha.pdf');
  reset role;
end $$;
-- El pedido a Tesorería, su respuesta y la salida que marca Requerimientos.
create function pg_temp.sale(p_reg text) returns void language plpgsql as $$
declare
  v_rev uuid := gen_random_uuid();
begin
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.solicitar_revision_salida(v_rev, pg_temp.id(p_reg), 'Revisar si el cliente pagó');
  reset role;
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.responder_revision_salida(v_rev, 'ATENDIDA', 'Está al día');
  reset role;
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_salida_vehiculo(pg_temp.id(p_reg), null, 'Sale de la planta', pg_temp.foto(p_reg, 'salida'));
  perform pg_temp.cierre();
  reset role;
end $$;
-- Lo que Requerimientos lee de la salida de un vehículo.
create function pg_temp.salida(p_reg text)
returns table (registro_id uuid, exige boolean, avance integer, tesoreria text, falta_para_pedir text, falta_para_salir text,
               garantia_ot text, garantia_estado text) language plpgsql as $$
begin
  perform pg_temp.como('req');
  set local role authenticated;
  return query select * from public.vehiculos_estado_de_salida(array[pg_temp.id(p_reg)]);
  reset role;
end $$;
-- Gerencia anula la OT, con su motivo.
create function pg_temp.anula_gerencia(p_ot text) returns void language plpgsql as $$
declare
  v integer;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Check 611: el cliente cambió de unidad' where id = pg_temp.id(p_ot);
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Gerencia anula la OT');
  perform pg_temp.cierre();
  reset role;
end $$;
-- Dentro de una transacción todo nace con la misma hora: aquí se separa, como en
-- la vida real, lo que pasó antes de lo que pasó después.
create function pg_temp.hace(p_ot text, p_reg text, p_dias integer) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.ordenes_trabajo set creado_en = now() - make_interval(days => p_dias) where id = pg_temp.id(p_ot);
  if p_reg is not null then
    update public.registro_vehiculos set ingreso_en = now() - make_interval(days => p_dias, hours => -1) where id = pg_temp.id(p_reg);
  end if;
  set local session_replication_role = origin;
end $$;

-- ============================================================ 1. Con el 100 % y Acabados sin cerrar, no sale
select pg_temp.emitir('ot_a', 'QA611A SR/1');
select pg_temp.etapa('mtz_a', 'QA611A SR/1', 'Habilitado', 'mtz');
select pg_temp.etapa('acb_a', 'QA611A SR/1', 'Arenado y pintura', 'acb');
select pg_temp.no_lleva('QA611A SR/1', 'prd');
select pg_temp.entra_el_vehiculo('v_a', 'QA611A SR/1');
select pg_temp.ficha('v_a');
select pg_temp.reportar('mtz', 'QA611A SR/1', 3, '[{"descripcion": "Armado", "avance": 100}]');
select pg_temp.marcar('mtz', 'mtz_a', 'FIN', 3, null);
select test.afirmar(
  (select s.exige and s.avance = 50 and s.garantia_ot is null and s.garantia_estado is null
          and s.falta_para_pedir = format('El código %s va en 50 %%: la salida se habilita con el 100 %% del avance y las etapas de sus áreas cerradas.', pg_temp.txt('cod_ot_a'))
     from pg_temp.salida('v_a') s),
  'con Maestranza cerrada y Acabados sin empezar, la salida espera el avance, como siempre');
select pg_temp.reportar('acb', 'QA611A SR/1', 2, '[{"descripcion": "Pintura", "avance": 100}]');
select set_config('prueba.falta_a', format('El código %s ya tiene el 100 %% del avance, pero falta que Acabados dé por terminada su etapa «Arenado y pintura»: con eso se habilita la salida.',
                                           pg_temp.txt('cod_ot_a')), true);
select test.afirmar(
  (select s.avance = 100 and s.falta_para_pedir = pg_temp.txt('falta_a') and s.falta_para_salir = pg_temp.txt('falta_a') from pg_temp.salida('v_a') s),
  format('con el 100 %% del avance y la etapa de Acabados abierta, dice qué falta y de quién es (salió %s)', (select falta_para_pedir from pg_temp.salida('v_a'))));
select pg_temp.como('req');
set local role authenticated;
select test.debe_fallar(format('select public.solicitar_revision_salida(gen_random_uuid(), %L, %L)', pg_temp.txt('v_a'), 'Revisar si el cliente pagó'),
  'no se le pide la revisión a Tesorería', 'falta que Acabados dé por terminada su etapa «Arenado y pintura»');
select test.debe_fallar(format('select public.registrar_salida_vehiculo(%L, null, %L, %L::jsonb)', pg_temp.txt('v_a'), 'Sale', pg_temp.foto('v_a', 'salida')),
  'ni se registra la salida', 'falta que Acabados dé por terminada su etapa «Arenado y pintura»');
reset role;
select test.afirmar((select estado = 'EN_PROCESO' from pg_temp.ot('ot_a')), 'y su OT sigue «En proceso»');
select pg_temp.marcar('acb', 'acb_a', 'FIN', 0, null);
select test.afirmar(
  (select s.falta_para_pedir is null and s.falta_para_salir = 'Falta la aprobación de Tesorería: pídele la revisión de la salida.' from pg_temp.salida('v_a') s)
  and (select estado = 'TERMINADA' from pg_temp.ot('ot_a')),
  'cuando Acabados la cierra, la OT termina y a la salida le falta solo Tesorería');
select pg_temp.sale('v_a');
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO' from pg_temp.ot('ot_a')),
  'y con el visto de Tesorería sale, y la OT queda entregada');

-- ============================================================ 2. A un área le falta su etapa
select pg_temp.emitir('ot_b', 'QA611B SR/2');
select pg_temp.etapa('mtz_b', 'QA611B SR/2', 'Habilitado', 'mtz');
select pg_temp.entra_el_vehiculo('v_b', 'QA611B SR/2');
select pg_temp.reportar('mtz', 'QA611B SR/2', 2, '[{"descripcion": "Armado", "avance": 100}]');
select pg_temp.marcar('mtz', 'mtz_b', 'FIN', 2, null);
select test.afirmar(
  (select s.avance = 100 and s.falta_para_pedir = format('El código %s ya tiene el 100 %% del avance, pero falta que Recursos Humanos le dé su etapa a Producción y a Acabados, o marque que esta unidad no las lleva: con eso se habilita la salida.', pg_temp.txt('cod_ot_b'))
     from pg_temp.salida('v_b') s),
  format('con una sola etapa repartida y cerrada, el vehículo espera a las otras dos áreas (salió %s)', (select falta_para_pedir from pg_temp.salida('v_b'))));
select pg_temp.no_lleva('QA611B SR/2', 'prd');
select pg_temp.no_lleva('QA611B SR/2', 'acb');
select test.afirmar((select s.falta_para_pedir is null from pg_temp.salida('v_b') s),
  'marcadas las que la unidad no lleva, a la salida le falta solo Tesorería');

-- ============================================================ 3. El código sin etapas
-- 3.1 Con el 100 % de lo reportado sale como hasta hoy: pedirle un plan que
-- nadie armó lo encerraría en la planta.
select pg_temp.emitir('ot_c', 'QA611C SR/3');
select pg_temp.entra_el_vehiculo('v_c', 'QA611C SR/3');
select pg_temp.ficha('v_c');
select pg_temp.reportar('mtz', 'QA611C SR/3', 2, '[{"descripcion": "Armado", "avance": 100}]');
select test.afirmar(
  (select s.avance = 100 and s.falta_para_pedir is null and s.garantia_ot is null from pg_temp.salida('v_c') s)
  and (select estado = 'EN_PROCESO' from pg_temp.ot('ot_c')),
  'sin etapas y al 100 % reportado, el vehículo puede salir aunque la OT siga «En proceso»');
select pg_temp.sale('v_c');
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO' from pg_temp.ot('ot_c')),
  'y su salida deja la OT entregada');

-- 3.2 A medias, espera; si Administración da por terminada la OT, ya no.
select pg_temp.emitir('ot_d', 'QA611D SR/4');
select pg_temp.entra_el_vehiculo('v_d', 'QA611D SR/4');
select pg_temp.reportar('mtz', 'QA611D SR/4', 2, '[{"descripcion": "Armado", "avance": 60}]');
select test.afirmar((select s.falta_para_pedir like '%va en 60 \%%, o cuando Administración dé por terminada su OT.' from pg_temp.salida('v_d') s),
  'sin etapas y a medias, espera el avance, y dice que también sale si Administración da por terminada su OT');
-- La OT sin cotización se lleva por sus propias etapas: Administración no la termina así, y no se le promete.
savepoint sin_cotizacion;
set session_replication_role = replica;
update public.ordenes_trabajo set cotizacion_pdf_id = null where id = pg_temp.id('ot_d');
set session_replication_role = origin;
select test.afirmar((select s.falta_para_pedir like '%va en 60 \%%: la salida se habilita con el 100 \%% del avance.' from pg_temp.salida('v_d') s),
  format('la que no va por el código solo espera el avance (salió %s)', (select falta_para_pedir from pg_temp.salida('v_d'))));
rollback to savepoint sin_cotizacion;
-- Tampoco se promete si la OT ya se terminó a mano, o si el estado lo cambia solo quien tiene el permiso.
savepoint a_mano;
select pg_temp.como('admin');
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot_d');
select test.afirmar((select s.falta_para_pedir like '%va en 60 \%%: la salida se habilita con el 100 \%% del avance.' from pg_temp.salida('v_d') s),
  format('la OT ya terminada a mano no se da por terminada otra vez (salió %s)', (select falta_para_pedir from pg_temp.salida('v_d'))));
rollback to savepoint a_mano;
savepoint con_candado;
select pg_temp.como('admin');
select public.cambiar_regla_entre_areas('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', null, 'Check 611: el estado lo cambia quien tiene el permiso.');
select test.afirmar((select s.falta_para_pedir like '%va en 60 \%%: la salida se habilita con el 100 \%% del avance.' from pg_temp.salida('v_d') s),
  'con el candado del estado puesto, Administración no la termina con su botón y no se le promete');
rollback to savepoint con_candado;
-- Con el visto de Tesorería ya dado, el aviso no manda a pedirlo otra vez.
savepoint ya_revisada;
set session_replication_role = replica;
insert into public.registro_vehiculo_revisiones (registro_id, concepto, solicitado_por, estado, respuesta, atendido_por, atendido_en)
values (pg_temp.id('v_d'), 'Revisar si pagó', pg_temp.id('req'), 'ATENDIDA', 'Está al día', pg_temp.id('tes'), now());
set session_replication_role = origin;
select pg_temp.como('oficina');
select public.dar_por_terminada_la_ot(pg_temp.id('ot_d'), 'El cliente se la lleva así, con lo pactado');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('req') and n.origen_id = pg_temp.id('v_d')
           and n.titulo = 'La OT ' || pg_temp.txt('num_ot_d') || ' está terminada' and n.cuerpo like '%Tesorería ya revisó la salida, así que ya puede salir el vehículo%'),
  'con el visto ya dado, a Requerimientos le llega que el vehículo ya puede salir');
rollback to savepoint ya_revisada;
select pg_temp.como('oficina');
set local role authenticated;
select public.dar_por_terminada_la_ot(pg_temp.id('ot_d'), 'El cliente se la lleva así, con lo pactado');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select s.exige and s.avance is null and s.garantia_ot = pg_temp.txt('num_ot_d') and s.garantia_estado = 'TERMINADA' and s.falta_para_pedir is null
     from pg_temp.salida('v_d') s),
  'cuando Administración da por terminada la OT, el vehículo ya no espera el avance: dice con qué OT sale');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('req') and n.origen_id = pg_temp.id('v_d')
           and n.titulo = 'La OT ' || pg_temp.txt('num_ot_d') || ' está terminada' and n.ruta = '/vehiculos/' || pg_temp.txt('v_d')),
  'y Requerimientos recibe el aviso de pedirle la revisión a Tesorería');
-- El administrador la reabre para un retrabajo: vuelve a esperar.
savepoint reabierta;
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_d');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado_segun = 'REABIERTA' from pg_temp.ot('ot_d'))
  and (select s.avance = 60 and s.garantia_ot is null and s.falta_para_pedir like '%va en 60 \%%' from pg_temp.salida('v_d') s),
  'si la OT se reabre para un retrabajo, el vehículo vuelve a esperar');
rollback to savepoint reabierta;

-- ============================================================ 4. Gerencia anula la OT con el vehículo adentro
select pg_temp.emitir('ot_e', 'QA611E SR/5');
select pg_temp.entra_el_vehiculo('v_e', 'QA611E SR/5');
select pg_temp.ficha('v_e');
select test.afirmar((select s.avance = 0 and s.falta_para_pedir like '%va en 0 \%%' from pg_temp.salida('v_e') s), 'antes de anularla, espera el avance');
select pg_temp.anula_gerencia('ot_e');
select test.afirmar(
  (select s.exige and s.avance is null and s.garantia_ot = pg_temp.txt('num_ot_e') and s.garantia_estado = 'ANULADA' and s.falta_para_pedir is null
          and s.falta_para_salir = 'Falta la aprobación de Tesorería: pídele la revisión de la salida.'
     from pg_temp.salida('v_e') s),
  'anulada la OT, el vehículo sale solo con el visto de Tesorería');
select pg_temp.como('req');
set local role authenticated;
select test.debe_fallar(format('select public.registrar_salida_vehiculo(%L, null, %L, %L::jsonb)', pg_temp.txt('v_e'), 'Sale', pg_temp.foto('v_e', 'salida')),
  'sin ese visto no sale', 'Falta la aprobación de Tesorería');
reset role;
-- Al código ya no le queda OT que diga cuál es su venta: Tesorería la lee de la
-- anulada. Sin esto su pantalla decía «no tiene cotización aprobada».
savepoint por_revisar;
select pg_temp.como('req');
set local role authenticated;
select public.solicitar_revision_salida(gen_random_uuid(), pg_temp.id('v_e'), 'Revisar si el cliente pagó');
select test.debe_fallar('select * from public.salidas_por_revisar_de_ot_anulada()', 'Requerimientos no lee la venta', 'No tiene el permiso tesoreria.liberar');
reset role;
select pg_temp.como('tes');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 from public.salidas_por_revisar_de_ot_anulada())
  and (select r.registro_id = pg_temp.id('v_e') and s.ot_numero = pg_temp.txt('num_ot_e') and s.numero_de_unidad = 1
              and s.cotizacion_id = (select o.cotizacion_pdf_id from pg_temp.ot('ot_e') o)
         from public.salidas_por_revisar_de_ot_anulada() s join public.revisiones_de_salida_pendientes() r on r.id = s.revision_id),
  'Tesorería lee de qué OT anulada es la salida, y su cotización y su unidad');
reset role;
rollback to savepoint por_revisar;
select pg_temp.sale('v_e');
select test.afirmar(
  (select salida_en is not null from public.registro_vehiculos where id = pg_temp.id('v_e'))
  and (select estado = 'ANULADA' from pg_temp.ot('ot_e')),
  'y con él sale; la OT anulada queda como evidencia');
-- La unidad había tenido otro trabajo: si ya se entregó antes de que este vehículo
-- entrara, no lo entrega él, aunque nadie registrara con qué vehículo salió. Si
-- seguía abierto, sí: es la OT que quedó con la unidad.
savepoint trabajo_de_antes;
select pg_temp.emitir('ot_antes', 'QA611E SR/5');
set session_replication_role = replica;
update public.ordenes_trabajo set creado_en = creado_en - interval '100 days', estado = 'TERMINADA', estado_desde = now() - interval '90 days' where id = pg_temp.id('ot_antes');
select test.afirmar(public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_antes')) = (select salida_en from public.registro_vehiculos where id = pg_temp.id('v_e')),
  'la OT de antes que seguía abierta se entera de la salida');
update public.ordenes_trabajo set estado = 'ENTREGADA' where id = pg_temp.id('ot_antes');
select test.afirmar(public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_antes')) is null, 'la que ya se había entregado, no');
insert into public.ot_entregas (orden_id, numero, fecha_entrega, recibe_nombre) values (pg_temp.id('ot_antes'), 'QA-611-ACTA', pg_temp.dia(90), 'Cliente 611');
update public.ordenes_trabajo set estado = 'FACTURADA', estado_desde = now() where id = pg_temp.id('ot_antes');
select test.afirmar(public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_antes')) is null, 'ni la que tiene su acta de entonces, aunque se facture hoy');
set session_replication_role = origin;
rollback to savepoint trabajo_de_antes;

-- ============================================================ 5. Anulada, y otra OT la reemplaza
-- La unidad ya tuvo un trabajo, entregado hace meses con la salida de su vehículo.
select pg_temp.emitir('ot_v', 'QA611F SR/6');
select pg_temp.entra_el_vehiculo('v_v', 'QA611F SR/6');
select pg_temp.ficha('v_v');
select pg_temp.reportar('mtz', 'QA611F SR/6', 4, '[{"descripcion": "Armado del primer trabajo", "avance": 100}]');
select pg_temp.sale('v_v');
set session_replication_role = replica;
update public.ordenes_trabajo set creado_en = creado_en - interval '100 days' where id = pg_temp.id('ot_v');
update public.registro_vehiculos set ingreso_en = ingreso_en - interval '99 days', salida_en = salida_en - interval '80 days' where id = pg_temp.id('v_v');
set session_replication_role = origin;
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO' from pg_temp.ot('ot_v')), 'el trabajo anterior quedó entregado');

-- Vuelve con una OT, que Gerencia anula, y Administración emite la que la reemplaza.
select pg_temp.emitir('ot_x', 'QA611F SR/6');
select pg_temp.entra_el_vehiculo('v_x', 'QA611F SR/6');
select pg_temp.ficha('v_x');
select pg_temp.hace('ot_x', 'v_x', 3);
select test.afirmar((select orden_id = pg_temp.id('ot_x') from public.registro_vehiculos where id = pg_temp.id('v_x')), 'el vehículo entró con la OT que después se anula');
select pg_temp.anula_gerencia('ot_x');
select pg_temp.emitir('ot_y', 'QA611F SR/6');
select pg_temp.hace('ot_y', null, 2);
select pg_temp.etapa('mtz_y', 'QA611F SR/6', 'Habilitado', 'mtz');
select pg_temp.no_lleva('QA611F SR/6', 'prd');
select pg_temp.no_lleva('QA611F SR/6', 'acb');
select test.afirmar(
  (select s.avance is not null and s.garantia_ot is null and s.garantia_estado is null from pg_temp.salida('v_x') s),
  'con otra OT por terminar en la unidad, el vehículo espera el avance de siempre');
select pg_temp.marcar('mtz', 'mtz_y', 'FIN', 0, null);
select test.afirmar(
  (select estado = 'TERMINADA' from pg_temp.ot('ot_y')) and (select s.falta_para_pedir is null from pg_temp.salida('v_x') s),
  'terminada la que la reemplaza, le falta solo Tesorería');
savepoint reemplazada;
select pg_temp.como('req');
set local role authenticated;
select public.solicitar_revision_salida(gen_random_uuid(), pg_temp.id('v_x'), 'Revisar si el cliente pagó');
reset role;
select pg_temp.como('tes');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.revisiones_de_salida_pendientes()) and (select count(*) = 0 from public.salidas_por_revisar_de_ot_anulada()),
  'con otra OT que la reemplaza, la venta es la del código, como siempre');
reset role;
rollback to savepoint reemplazada;
select pg_temp.sale('v_x');
select test.afirmar(
  (select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO'
          and estado_segun_detalle = format('El vehículo salió de la planta el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY')) from pg_temp.ot('ot_y'))
  and (select estado = 'ANULADA' from pg_temp.ot('ot_x')),
  format('la salida deja entregada a la OT que la reemplaza (salió %s)', (select concat_ws(' · ', estado, estado_segun, estado_segun_detalle) from pg_temp.ot('ot_y'))));
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.ot_salida_del_vehiculo(pg_temp.id('ot_y'))), 'y en ella se lee cuándo salió su unidad');
reset role;
select public.ot_poner_al_dia_su_estado(pg_temp.id('ot_v'));
select test.afirmar(
  (select (s.salida_en at time zone 'America/Lima')::date = pg_temp.dia(80) from (select public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_v')) as salida_en) s)
  and (select estado = 'ENTREGADA' from pg_temp.ot('ot_v')),
  'el trabajo anterior conserva su propia salida');

-- Al arenado se va y vuelve: esa salida no entrega a nadie.
savepoint al_arenado;
set session_replication_role = replica;
update public.registro_vehiculos set sale_al_arenado = true where id = pg_temp.id('v_x');
set session_replication_role = origin;
select test.afirmar(public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_y')) is null, 'la salida al arenado no cuenta como entrega');
rollback to savepoint al_arenado;

-- La salida se registró por error: se anula, y la OT que la había recibido vuelve.
select pg_temp.como('req');
set local role authenticated;
select public.anular_registro_vehiculo(pg_temp.id('v_x'), 'Check 611: se marcó la salida del vehículo equivocado');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'SALIDA_ANULADA' from pg_temp.ot('ot_y'))
  and (select estado = 'ENTREGADA' from pg_temp.ot('ot_v')),
  'anulada esa salida, la OT que la reemplaza vuelve a «Terminada», y el trabajo anterior sigue entregado');

-- ============================================================ 6. La que reemplaza a la anulada, terminada por Administración
select pg_temp.emitir('ot_g', 'QA611G SR/7');
select pg_temp.entra_el_vehiculo('v_g', 'QA611G SR/7');
select pg_temp.ficha('v_g');
select pg_temp.hace('ot_g', 'v_g', 3);
select pg_temp.anula_gerencia('ot_g');
select pg_temp.emitir('ot_h', 'QA611G SR/7');
select pg_temp.hace('ot_h', null, 2);
select pg_temp.como('oficina');
set local role authenticated;
select public.dar_por_terminada_la_ot(pg_temp.id('ot_h'), 'El cliente se la lleva así, con lo pactado');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select s.garantia_ot = pg_temp.txt('num_ot_h') and s.garantia_estado = 'TERMINADA' and s.falta_para_pedir is null from pg_temp.salida('v_g') s)
  and exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('req') and n.origen_id = pg_temp.id('v_g')
               and n.titulo = 'La OT ' || pg_temp.txt('num_ot_h') || ' está terminada' and n.ruta = '/vehiculos/' || pg_temp.txt('v_g')),
  'el vehículo que entró con la OT anulada sale con la que la reemplaza, y Requerimientos recibe el aviso');

rollback;
