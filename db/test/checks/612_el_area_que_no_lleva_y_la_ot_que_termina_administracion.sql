-- El área que la unidad no lleva, y la OT que da por terminada Administración
-- (migración 20270101100000; punto 01 de la supervisión del 2026-12-23, con la
-- decisión de StudioGRCI de ese día: «RR. HH. marca el área que no lleva. Sin
-- etapas, la termina Administración con un botón.»):
--   * Recursos Humanos, y nadie más, marca con su motivo el área que la unidad
--     no lleva; no marca la que ya tiene su etapa ni las tres; la marca se quita
--     a mano, o sola cuando el área recibe una etapa, y queda guardada;
--   * el área con planos que llevan un porcentaje de la unidad no se marca, y si
--     Diseño le carga uno después la marca se quita: nadie completaría ese
--     porcentaje y la OT no terminaría nunca (auditoría del 2026-12-23);
--   * al quitarla, la OT que había terminado vuelve a esperar;
--   * Administración, y no Gerencia, Ventas ni Supervisión, da por terminada la
--     OT del código sin etapas; con menos del 100 % reportado escribe por qué;
--     se abren sus trámites, y si se equivocó lo deshace con su motivo;
--   * si el código recibe etapas, mandan ellas, y si después se las quitan todas
--     el término de antes no vuelve solo; la OT pausada, anulada, en
--     borrador, reabierta, entregada o que no va por un código no pasa por aquí;
--   * nadie escribe las dos tablas por la API, y lo que lee cada pantalla lo ve
--     solo quien ve la orden o las etapas.
-- Cada paso con la cuenta del puesto que lo da y `set local role authenticated`.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000612', 'PRUEBAS 612 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA612', 'Taller prueba 612') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA612' \gset
select test.crear_usuario('Ada', 'Admin', 'admin612@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente612@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas612@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina612@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh612@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Dina', 'Diseño', 'diseno612@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Tito', 'Trámites', 'tramites612@demo.pe', 'TRAMITADOR', :'sede_id') as tramitador_id \gset
select test.crear_usuario('Reni', 'Requerimientos', 'req612@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
-- Una sola Supervisión activa por área: si la base ya tiene la suya, se usa esa.
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz612@demo.pe', 'SUPERVISOR', :'sede_id')) as mtz_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'mtz_id';
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'ACB' where u.activo limit 1),
  test.crear_usuario('Ana', 'Acabados', 'sup.acb612@demo.pe', 'SUPERVISOR', :'sede_id')) as acb_id \gset
update public.usuarios set area_id = (select id from public.areas where codigo = 'ACB') where id = :'acb_id';
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000612', 'QA CLIENTE DE LA OT 612');

select set_config('prueba.admin', :'admin_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.diseno', :'diseno_id', true),
       set_config('prueba.req', :'req_id', true), set_config('prueba.tramitador', :'tramitador_id', true),
       set_config('prueba.mtz', :'mtz_id', true), set_config('prueba.acb', :'acb_id', true),
       set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true),
       set_config('prueba.area_prd', (select id::text from public.areas where codigo = 'PRD'), true),
       set_config('prueba.area_acb', (select id::text from public.areas where codigo = 'ACB'), true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000612'), true),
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
  values (v_cot, 'QA-612-' || p_clave, pg_temp.id('cliente'), pg_temp.id('carroceria'),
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
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Juan', 'Habilitador 612', '70000612', 'Habilitador',
  pg_temp.id('area_mtz'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-61', null) as juan_id \gset
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Pía', 'Pintora 612', '71000612', 'Pintora',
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
create function pg_temp.marcar(p_area text, p_etapa text, p_paso text, p_dias_atras integer, p_nota text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_area);
  set local role authenticated;
  perform public.marcar_etapa_codigo(pg_temp.id(p_etapa), p_paso, pg_temp.dia(p_dias_atras), p_nota);
  perform pg_temp.cierre();
  reset role;
end $$;
create function pg_temp.tramites(p_ot text) returns bigint language sql as $$
  select count(*) from public.tramites t where t.orden_id = pg_temp.id(p_ot) and t.origen = 'OT';
$$;


-- Una sentencia con la cuenta de un puesto, que tiene que fallar con ese texto.
create function pg_temp.no_puede(p_quien text, p_sql text, p_msj text, p_texto text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  perform test.debe_fallar(p_sql, p_msj, p_texto);
  reset role;
end $$;
create function pg_temp.marcar_sql(p_codigo text, p_area text, p_motivo text) returns text language sql as $$
  select format('select public.marcar_area_que_no_lleva(%L, %L, %L)', p_codigo, pg_temp.txt('area_' || p_area), p_motivo);
$$;
create function pg_temp.terminar_sql(p_ot text, p_nota text) returns text language sql as $$
  select format('select public.dar_por_terminada_la_ot(%L, %L)', pg_temp.txt(p_ot), p_nota);
$$;
create function pg_temp.deshacer_sql(p_ot text, p_motivo text) returns text language sql as $$
  select format('select public.deshacer_el_termino_de_la_ot(%L, %L)', pg_temp.txt(p_ot), p_motivo);
$$;
-- La misma sentencia, que tiene que entrar, y el cierre de su transacción.
create function pg_temp.hace(p_quien text, p_sql text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  execute p_sql;
  perform pg_temp.cierre();
  reset role;
end $$;
-- Cómo está cada área en un código, como lo lee Recursos Humanos.
create function pg_temp.areas(p_quien text, p_codigo text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  select string_agg(a.area || ': ' || case when a.con_etapa then 'etapa' when a.marca_id is not null then 'no lleva (' || a.motivo || ', ' || a.marcada_por_puesto || ')'
                                           else 'sin etapa' end, ' · ')
    into v from public.areas_de_la_unidad(p_codigo) a;
  reset role;
  return v;
end $$;

select pg_temp.emitir('ot_a', 'QA612A SR/1');
select pg_temp.emitir('ot_b', 'QA612B SR/2');
select pg_temp.emitir('ot_c', 'QA612C SR/3');
select pg_temp.emitir('ot_d', 'QA612D SR/4');

-- ============================================================ 1. Marcar el área que la unidad no lleva
-- 1.1 Quién. El administrador lo mira, y no lo cambia.
select pg_temp.no_puede(q, pg_temp.marcar_sql('QA612A SR/1', 'prd', 'No pasa por ensamble'), q || ' no marca el área', 'No tiene el permiso')
  from unnest(array['gerente', 'ventas', 'oficina', 'diseno', 'mtz', 'acb', 'req']) q;
select pg_temp.no_puede('admin', pg_temp.marcar_sql('QA612A SR/1', 'prd', 'No pasa por ensamble'), 'ni el administrador', 'el administrador lo ve, pero no lo cambia');
-- 1.2 Qué no se marca.
select set_config('prueba.area_alm', (select id::text from public.areas where codigo = 'ALM'), true);
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612Z SR/99', 'prd', 'No pasa por ensamble'), 'el código que no es de ninguna unidad', 'Ninguna unidad tiene el código interno');
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('PLANTA', 'prd', 'No pasa por ensamble'), 'ni PLANTA', 'PLANTA no es una unidad');
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'alm', 'No pasa por almacén'), 'ni un área que la unidad no espera', 'Solo Maestranza, Producción y Acabados');
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'prd', ' no '), 'ni sin decir por qué', 'Escribe por qué la unidad no lleva Producción');
select pg_temp.etapa('mtz_a', 'QA612A SR/1', 'Habilitado', 'mtz');
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'mtz', 'No pasa por ahí'), 'ni el área que ya tiene su etapa',
  'Maestranza ya tiene la etapa «Habilitado» en QA612A SR/1');
-- 1.3 La marca, su repetición y su otra versión.
select pg_temp.hace('rrhh', pg_temp.marcar_sql(' qa612a  sr/1 ', 'prd', '  Es solo   de planchas '));
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'prd', 'Es solo de planchas'));
select test.afirmar(
  (select count(*) = 1 and bool_and(m.codigo_interno = 'QA612A SR/1' and m.motivo = 'Es solo de planchas' and m.marcada_por = pg_temp.id('rrhh') and m.quitada_en is null)
     from public.codigo_areas_que_no_lleva m where m.codigo_interno = pg_temp.txt('cod_ot_a')),
  'la marca queda una sola vez aunque se envíe dos, con el código y el motivo limpios');
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'prd', 'Otro motivo distinto'), 'con otro motivo dice que ya estaba',
  'Producción ya estaba marcada en QA612A SR/1 («Es solo de planchas»)');
select test.afirmar(pg_temp.areas('rrhh', 'qa612a sr/1') = 'Maestranza: etapa · Producción: no lleva (Es solo de planchas, Recursos Humanos) · Acabados: sin etapa'
  and pg_temp.areas('gerente', 'QA612A SR/1') = pg_temp.areas('rrhh', 'QA612A SR/1') and pg_temp.areas('diseno', 'QA612A SR/1') = pg_temp.areas('rrhh', 'QA612A SR/1'),
  format('Recursos Humanos, Gerencia y Diseño leen lo mismo de las tres áreas (salió %s)', pg_temp.areas('rrhh', 'QA612A SR/1')));
select pg_temp.no_puede('tramitador', $q$select * from public.areas_de_la_unidad('QA612A SR/1')$q$, 'quien no ve las etapas, no', 'No tienes permiso para ver las etapas');
-- 1.4 Las tres, no: a la unidad la hace por lo menos una.
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612B SR/2', 'mtz', 'Viene armada'));
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612B SR/2', 'prd', 'Viene armada'));
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612B SR/2', 'acb', 'Viene pintada'), 'las tres áreas no se marcan', 'la OT la da por terminada Administración');
-- 1.5 Marcar no inventa etapas: el código sigue sin ellas.
select test.afirmar(public.codigo_interno_tiene_etapas('QA612B SR/2') is false and public.codigo_interno_lo_que_falta_cerrar('QA612B SR/2') is null
  and (select estado = 'APROBADA' from pg_temp.ot('ot_b')), 'marcar dos áreas no termina nada: el código sigue sin etapas');

-- 1.6 La tabla se lee con el permiso y no se escribe.
select pg_temp.como('rrhh');
set local role authenticated;
select test.afirmar((select count(*) = 3 from public.codigo_areas_que_no_lleva where codigo_interno like 'QA612%'), 'Recursos Humanos lee sus marcas');
select test.debe_fallar($q$insert into public.codigo_areas_que_no_lleva (codigo_interno, area_id, motivo) select 'QA612C SR/3', id, 'directo' from public.areas where codigo = 'PRD'$q$,
  'y no las escribe por la API', 'permission denied');
select test.debe_fallar($q$update public.codigo_areas_que_no_lleva set motivo = 'cambiado' where codigo_interno like 'QA612%'$q$, 'ni las cambia', 'permission denied');
select test.debe_fallar($q$delete from public.codigo_areas_que_no_lleva where codigo_interno like 'QA612%'$q$, 'ni las borra', 'permission denied');
reset role;
select pg_temp.como('tramitador');
set local role authenticated;
select test.afirmar((select count(*) = 0 from public.codigo_areas_que_no_lleva), 'quien no ve las etapas no las lee');
reset role;

-- 1.7 Al darle una etapa a un área marcada, la marca se quita sola y queda guardada.
select pg_temp.etapa('mtz_b', 'QA612B SR/2', 'Habilitado', 'mtz');
select test.afirmar(
  (select count(*) = 1 and bool_and(m.quitada_sola and m.quitada_por = pg_temp.id('rrhh'))
     from public.codigo_areas_que_no_lleva m where m.codigo_interno = 'QA612B SR/2' and m.area_id = pg_temp.id('area_mtz') and m.quitada_en is not null)
  and pg_temp.areas('rrhh', 'QA612B SR/2') like 'Maestranza: etapa%',
  'la etapa nueva quita la marca de su área');
select pg_temp.hace('rrhh', format('select public.quitar_etapa_codigo(%L)', pg_temp.txt('mtz_b')));
select test.afirmar(pg_temp.areas('rrhh', 'QA612B SR/2') = 'Maestranza: sin etapa · Producción: no lleva (Viene armada, Recursos Humanos) · Acabados: sin etapa',
  format('si después se quita la etapa, el área vuelve a esperar que Recursos Humanos decida (salió %s)', pg_temp.areas('rrhh', 'QA612B SR/2')));

-- 1.8 Quitar la marca: la OT que había terminado vuelve a esperar.
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612A SR/1', 'acb', 'Se entrega sin pintar'));
select pg_temp.marcar('mtz', 'mtz_a', 'FIN', 1, null);
select test.afirmar((select estado = 'TERMINADA' from pg_temp.ot('ot_a')), 'cerrada Maestranza y marcadas las otras dos, termina');
select set_config('prueba.marca_acb', (select id::text from public.codigo_areas_que_no_lleva where codigo_interno = 'QA612A SR/1' and area_id = pg_temp.id('area_acb')), true);
select pg_temp.no_puede('oficina', format('select public.quitar_area_que_no_lleva(%L)', pg_temp.txt('marca_acb')), 'Administración no quita la marca', 'No tiene el permiso');
select pg_temp.no_puede('admin', format('select public.quitar_area_que_no_lleva(%L)', pg_temp.txt('marca_acb')), 'ni el administrador', 'el administrador lo ve, pero no lo cambia');
select pg_temp.hace('rrhh', format('select public.quitar_area_que_no_lleva(%L)', pg_temp.txt('marca_acb')));
select pg_temp.hace('rrhh', format('select public.quitar_area_que_no_lleva(%L)', pg_temp.txt('marca_acb')));
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'AVANCE_INCOMPLETO'
          and estado_segun_detalle = 'El código QA612A SR/1 ya no está terminado: falta que Recursos Humanos le dé su etapa a Acabados, o marque que esta unidad no la lleva.'
     from pg_temp.ot('ot_a'))
  and (select m.quitada_en is not null and m.quitada_por = pg_temp.id('rrhh') and not m.quitada_sola from public.codigo_areas_que_no_lleva m where m.id = pg_temp.id('marca_acb')),
  format('quitada la marca, la OT vuelve a «En proceso» y dice qué falta (salió %s)', (select estado_segun_detalle from pg_temp.ot('ot_a'))));
select pg_temp.no_puede('rrhh', 'select public.quitar_area_que_no_lleva(gen_random_uuid())', 'la que no existe lo dice', 'Esa marca ya no está');

-- 1.9 Los planos con porcentaje de la unidad son trabajo de su área.
select pg_temp.emitir('ot_e', 'QA612E SR/5');
-- Como lo carga Diseño desde su pantalla.
create function pg_temp.plano(p_clave text, p_codigo text, p_area text, p_peso numeric) returns void language plpgsql as $$
declare
  v_rev uuid := gen_random_uuid();
begin
  perform set_config('prueba.' || p_clave, gen_random_uuid()::text, true);
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('planos-codigo', pg_temp.txt(p_clave) || '/' || v_rev || '.pdf', pg_temp.id('diseno'), pg_temp.txt('diseno'),
          jsonb_build_object('mimetype', 'application/pdf', 'size', 1024));
  perform pg_temp.como('diseno');
  set local role authenticated;
  perform public.registrar_plano_codigo(pg_temp.id(p_clave), v_rev, p_codigo, p_clave, 'Plano ' || p_clave, pg_temp.id('area_' || p_area), null, 'plano.pdf', p_peso);
  perform pg_temp.cierre();
  reset role;
end $$;
select pg_temp.etapa('mtz_e', 'QA612E SR/5', 'Habilitado', 'mtz');
select pg_temp.plano('pl1', 'QA612E SR/5', 'prd', 49.5);
select pg_temp.no_puede('rrhh', pg_temp.marcar_sql('QA612E SR/5', 'prd', 'No pasa por ensamble'), 'el área con un plano que lleva su porcentaje no se marca',
  'Producción tiene planos en QA612E SR/5 que son el 49.5 % de la unidad: dale su etapa');
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612E SR/5', 'acb', 'Se entrega sin pintar'));
select pg_temp.marcar('mtz', 'mtz_e', 'FIN', 1, null);
select test.afirmar(
  (select estado = 'EN_PROCESO' from pg_temp.ot('ot_e'))
  and public.codigo_interno_lo_que_falta_cerrar('QA612E SR/5') = 'falta que Recursos Humanos le dé su etapa a Producción'
  and (select a.peso_de_sus_planos = 49.5 from public.areas_de_la_unidad('QA612E SR/5') a where a.area = 'Producción'),
  format('la OT espera la etapa de Producción, y no ofrece marcarla (salió %s)', public.codigo_interno_lo_que_falta_cerrar('QA612E SR/5')));
-- Diseño le quita el porcentaje: ya se puede marcar, y la OT termina.
select pg_temp.hace('diseno', format('select public.fijar_peso_plano(%L, 0)', pg_temp.txt('pl1')));
select pg_temp.hace('rrhh', pg_temp.marcar_sql('QA612E SR/5', 'prd', 'No pasa por ensamble'));
select test.afirmar((select estado = 'TERMINADA' from pg_temp.ot('ot_e')), 'sin ese porcentaje se marca, y la OT termina');
-- Se lo devuelve, o carga otro: la marca se quita sola y la OT vuelve a esperar.
savepoint el_mismo_plano;
select pg_temp.hace('diseno', format('select public.fijar_peso_plano(%L, 30)', pg_temp.txt('pl1')));
select test.afirmar(
  (select count(*) = 1 and bool_and(m.quitada_sola and m.quitada_por = pg_temp.id('diseno'))
     from public.codigo_areas_que_no_lleva m where m.codigo_interno = 'QA612E SR/5' and m.area_id = pg_temp.id('area_prd') and m.quitada_en is not null)
  and (select estado = 'EN_PROCESO' from pg_temp.ot('ot_e')),
  'el porcentaje que vuelve quita la marca, y la OT vuelve a «En proceso»');
rollback to savepoint el_mismo_plano;
select pg_temp.plano('pl2', 'QA612E SR/5', 'prd', 0);
select test.afirmar((select estado = 'TERMINADA' from pg_temp.ot('ot_e')), 'el plano sin porcentaje no quita nada');
select pg_temp.plano('pl3', 'QA612E SR/5', 'prd', 20);
select test.afirmar(
  (select count(*) = 0 from public.codigo_areas_que_no_lleva m where m.codigo_interno = 'QA612E SR/5' and m.area_id = pg_temp.id('area_prd') and m.quitada_en is null)
  and (select count(*) = 1 from public.codigo_areas_que_no_lleva m where m.codigo_interno = 'QA612E SR/5' and m.quitada_en is null)
  and (select estado = 'EN_PROCESO' from pg_temp.ot('ot_e')),
  'el que llega con porcentaje, sí, y solo la de su área');

-- ============================================================ 2. Administración da por terminada la OT sin etapas
-- Cómo termina una OT, como lo lee la cabecera.
create function pg_temp.termina(p_quien text, p_ot text)
returns table (codigo text, con_etapas boolean, avance integer, falta text, terminada_en timestamptz, terminada_por_puesto text, terminada_avance integer, terminada_nota text)
language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  return query select * from public.ot_como_termina(pg_temp.id(p_ot));
  reset role;
end $$;
select test.afirmar(
  (select t.codigo = 'QA612A SR/1' and t.con_etapas and t.avance = 100 and t.falta like 'falta que Recursos Humanos%' and t.terminada_en is null from pg_temp.termina('ventas', 'ot_a') t)
  and (select not t.con_etapas and t.avance = 0 and t.falta is null and t.terminada_en is null from pg_temp.termina('gerente', 'ot_c') t),
  'la cabecera de la OT dice si el código tiene etapas, su avance y qué falta');
select test.afirmar((select count(*) = 0 from pg_temp.termina('tramitador', 'ot_c')), 'a quien no ve la orden no le dice nada');

-- 2.1 Quién.
select pg_temp.no_puede(q, pg_temp.terminar_sql('ot_c', 'Ya está lista la unidad'), q || ' no da por terminada la OT', 'No tiene el permiso ordenes.editar')
  from unnest(array['gerente', 'ventas', 'rrhh', 'diseno', 'mtz', 'req']) q;
-- 2.2 Con menos del 100 % reportado dice por qué, con lo que el taller lleva.
select pg_temp.reportar('mtz', 'QA612C SR/3', 2, '[{"descripcion": "Armado", "avance": 60}]');
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_c', null), 'a medias pide la nota', 'El taller lleva reportado el 60 % de QA612C SR/3: escribe en la nota por qué');
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_c', '  ya '), 'y dos letras no son una nota', 'escribe en la nota por qué');
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_c', repeat('x', 501)), 'ni una de más de 500', 'pasa de 500 caracteres');
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_c', 'La pintura la hace   el cliente'));
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_c', 'La pintura la hace el cliente'));
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO' and fecha_fin_real is not null
          and estado_segun_detalle = format('El código QA612C SR/3 no tiene etapas: Administración dio por terminada la OT el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_c'))
  and (select count(*) = 1 and bool_and(t.avance = 60 and t.nota = 'La pintura la hace el cliente' and t.terminada_por = pg_temp.id('oficina'))
         from public.ot_terminada_sin_etapas t where t.orden_id = pg_temp.id('ot_c'))
  and pg_temp.tramites('ot_c') = 2,
  'la OT queda «Terminada» con lo que llevaba el taller y su nota, una sola vez, y se abren sus dos trámites');
select test.afirmar(
  (select t.terminada_en is not null and t.terminada_por_puesto = 'Administración' and t.terminada_avance = 60 and t.terminada_nota = 'La pintura la hace el cliente'
     from pg_temp.termina('gerente', 'ot_c') t),
  'Gerencia lee en la OT quién la dio por terminada, con qué avance y por qué');

-- Con otra nota, o de otra persona, no dice que se guardó lo que no se guardó.
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_c', 'Otra nota distinta'), 'con otra nota dice que ya quedó', 'ya se dio por terminada la primera vez que la enviaste');
select pg_temp.no_puede('admin', pg_temp.terminar_sql('ot_c', 'La pintura la hace el cliente'), 'y a otra persona, que ya la dio otra', 'ya la dio por terminada otra persona');

-- 2.3 Deshacerlo, con su motivo.
select pg_temp.no_puede('gerente', pg_temp.deshacer_sql('ot_c', 'No estaba lista'), 'Gerencia no lo deshace', 'No tiene el permiso ordenes.editar');
select pg_temp.no_puede('oficina', pg_temp.deshacer_sql('ot_c', ' '), 'sin motivo no se deshace', 'Escribe por qué la OT');
select pg_temp.hace('oficina', pg_temp.deshacer_sql('ot_c', 'Era la otra unidad'));
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun_detalle = 'Administración deshizo el término que le había dado a la OT: Era la otra unidad.' and fecha_fin_real is null from pg_temp.ot('ot_c'))
  and (select t.deshecha_motivo = 'Era la otra unidad' and t.deshecha_por = pg_temp.id('oficina') from public.ot_terminada_sin_etapas t where t.orden_id = pg_temp.id('ot_c')),
  'deshecho, la OT vuelve a «En proceso» y queda guardado quién y por qué');
select test.afirmar(
  (select count(*) = 1 from public.ot_bitacora b
    where b.orden_id = pg_temp.id('ot_c') and b.datos ->> 'segun' = 'TRABAJO_TERMINADO'
      and b.descripcion like '%El taller llevaba reportado el 60 %. Nota: La pintura la hace el cliente'),
  'y el historial conserva lo que llevaba reportado y la nota, que la cabecera ya no muestra');
select pg_temp.no_puede('oficina', pg_temp.deshacer_sql('ot_c', 'Era la otra unidad'), 'dos veces no', 'ya no figura como terminada por Administración');

-- 2.4 La que el taller nunca reportó: vuelve a «Aprobada».
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_d', 'Se compró hecha'));
select test.afirmar((select estado = 'TERMINADA' from pg_temp.ot('ot_d')), 'la que nadie reportó también se da por terminada, con su nota');
select pg_temp.hace('oficina', pg_temp.deshacer_sql('ot_d', 'Todavía no llega'));
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun = 'SIN_REGISTROS' and fecha_inicio_real is null
          and estado_segun_detalle = 'Administración deshizo el término de la OT: Todavía no llega. El taller todavía no registra nada.' from pg_temp.ot('ot_d')),
  format('y al deshacerlo vuelve a «Aprobada» (salió %s)', (select concat_ws(' · ', estado, estado_segun_detalle) from pg_temp.ot('ot_d'))));

-- 2.5 Si el código recibe etapas, mandan ellas.
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_c', 'La pintura la hace el cliente'));
-- Recursos Humanos lo lee antes de darle la primera, y Administración se entera después.
select pg_temp.como('rrhh');
set local role authenticated;
select test.afirmar(
  (select string_agg(x.codigo_interno || ' ' || x.ot_numero, ',') = 'QA612C SR/3 ' || pg_temp.txt('num_ot_c') from public.ot_terminadas_sin_etapas_del_codigo('qa612c sr/3') x)
  and (select count(*) = 0 from public.ot_terminadas_sin_etapas_del_codigo('QA612D SR/4')),
  'Recursos Humanos ve qué OT volvería a abrirse, y solo la que Administración terminó');
reset role;
-- El supervisor, que arma la de su área por confirmar, lee las de todos los códigos.
select pg_temp.como('mtz');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 from public.ot_terminadas_sin_etapas_del_codigo(null) x where x.codigo_interno = 'QA612C SR/3' and x.ot_numero = pg_temp.txt('num_ot_c')),
  'el supervisor también lee cuál volvería a abrirse');
reset role;
select pg_temp.no_puede('tramitador', $q$select * from public.ot_terminadas_sin_etapas_del_codigo('QA612C SR/3')$q$, 'quien no ve las etapas no lo lee',
  'No tienes permiso para ver las etapas');
select pg_temp.etapa('mtz_c', 'QA612C SR/3', 'Habilitado', 'mtz');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones n
    where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_c') and n.titulo = 'La OT ' || pg_temp.txt('num_ot_c') || ' ya no está terminada'
      and n.cuerpo like '%recibió la etapa «Habilitado»%' and n.ruta = '/ordenes/' || pg_temp.txt('ot_c'))
  and (select count(*) = 0 from public.ot_terminadas_sin_etapas_del_codigo('QA612C SR/3')),
  'al recibir su primera etapa, a Administración le llega que la OT ya no está terminada');
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun_detalle = 'El código QA612C SR/3 ya tiene etapas: ahora la OT termina cuando sus áreas las cierran.' from pg_temp.ot('ot_c')),
  'con su primera etapa, la OT vuelve a esperar a las áreas');
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_c', 'Ya está lista'), 'y Administración ya no la termina',
  'El código QA612C SR/3 ya tiene etapas: la OT termina sola cuando sus áreas las cierran (falta que Maestranza dé por terminada');

-- El término queda deshecho: si después le quitan la etapa, no vuelve solo.
select test.afirmar(
  (select count(*) = 1 and bool_and(t.deshecha_sola and t.deshecha_por = pg_temp.id('rrhh')
                                    and t.deshecha_motivo = 'El código recibió la etapa «Habilitado»: la OT termina cuando sus áreas cierran las suyas.')
     from public.ot_terminada_sin_etapas t where t.orden_id = pg_temp.id('ot_c') and t.nota = 'La pintura la hace el cliente' and t.deshecha_sola)
  and (select count(*) = 0 from public.ot_terminada_sin_etapas t where t.orden_id = pg_temp.id('ot_c') and t.deshecha_en is null),
  'la primera etapa deja deshecho el término que dio Administración');
savepoint sin_su_etapa;
select pg_temp.hace('rrhh', format('select public.quitar_etapa_codigo(%L)', pg_temp.txt('mtz_c')));
select test.afirmar(
  (select estado = 'EN_PROCESO' from pg_temp.ot('ot_c')) and not public.codigo_interno_tiene_etapas('QA612C SR/3')
  and (select t.terminada_en is null and not t.con_etapas from pg_temp.termina('oficina', 'ot_c') t),
  'quitada esa etapa, la OT no salta otra vez a «Terminada» con el término de antes');
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_c', 'Ya la revisó Acabados'));
select test.afirmar((select estado = 'TERMINADA' from pg_temp.ot('ot_c')), 'la vuelve a dar por terminada Administración');
rollback to savepoint sin_su_etapa;
-- La que el taller nunca reportó: con su primera etapa vuelve a «Aprobada» y lo dice.
savepoint nunca_reportada;
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_d', 'Se compró hecha'));
select pg_temp.etapa('mtz_d', 'QA612D SR/4', 'Habilitado', 'mtz');
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun_detalle = 'El código QA612D SR/4 ya tiene etapas: ahora la OT termina cuando sus áreas las cierran. El taller todavía no registra nada.' from pg_temp.ot('ot_d')),
  format('la que nadie reportó vuelve a «Aprobada» y no dice que la deshizo Administración (salió %s)', (select concat_ws(' · ', estado, estado_segun_detalle) from pg_temp.ot('ot_d'))));
rollback to savepoint nunca_reportada;

-- 2.6 Las que no pasan por aquí.
savepoint otras;
select pg_temp.como('admin');
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_d');
update public.ordenes_trabajo set estado = 'PAUSADA', motivo_pausa = 'Falta material (check 612)' where id = pg_temp.id('ot_d');
select pg_temp.cierre();
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Ya está lista'), 'la pausada, primero se reanuda', 'está en pausa: reanúdala');
rollback to savepoint otras;
savepoint otras;
select pg_temp.hace('gerente', format($q$update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Check 612: el cliente desistió' where id = %L$q$, pg_temp.txt('ot_d')));
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Ya está lista'), 'la anulada no se termina', 'está anulada');
rollback to savepoint otras;
savepoint otras;
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_d');
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot_d');
select pg_temp.cierre();
reset role;
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Ya está lista'), 'la que ya terminó a mano no se termina otra vez', 'ya está terminada');
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_d');
select pg_temp.cierre();
reset role;
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Ya está lista'), 'la reabierta la termina quien la reabrió', 'se reabrió para un retrabajo');
rollback to savepoint otras;
savepoint otras;
select pg_temp.hace('admin', $q$select public.cambiar_regla_entre_areas('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', null, 'Check 612: el estado lo cambia quien tiene el permiso.')$q$);
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Ya está lista'), 'con la regla del estado en «Frena», se cambia a mano', 'así lo dice la regla en «Entre áreas»');
rollback to savepoint otras;
-- Ya dada por terminada y sin cambiar de estado: con otra nota tampoco dice que se guardó.
savepoint otras;
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_d', 'Se compró hecha'));
set session_replication_role = replica;
update public.ordenes_trabajo set estado = 'APROBADA', estado_segun = null where id = pg_temp.id('ot_d');
set session_replication_role = origin;
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_d', 'Otra nota distinta'), 'la que espera cambiar de estado, con otra nota, dice que ya se dio', 'ya se dio por terminada la primera vez que la enviaste');
select pg_temp.no_puede('admin', pg_temp.terminar_sql('ot_d', 'Se compró hecha'), 'y a otra persona, que ya la dio otra', 'ya la dio por terminada otra persona');
rollback to savepoint otras;
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('9612-2026', pg_temp.id('cliente'), (select id from public.sedes where codigo = 'QA612'), 'MANTENIMIENTO', 'NORMAL', 'Mantenimiento de prueba 612', 'APROBADA')
returning id as mant_id \gset
select set_config('prueba.ot_m', :'mant_id', true);
select pg_temp.no_puede('oficina', pg_temp.terminar_sql('ot_m', 'Ya está lista'), 'el mantenimiento tiene su propio botón', 'no se lleva por el código interno de una unidad');
select test.afirmar((select count(*) = 0 from pg_temp.termina('oficina', 'ot_m')), 'y su cabecera no dice nada de esto');
select pg_temp.no_puede('oficina', 'select public.dar_por_terminada_la_ot(gen_random_uuid(), null)', 'la que no existe lo dice', 'No se encontró la orden');

-- 2.7 Entregada ya no se deshace.
select pg_temp.hace('oficina', pg_temp.terminar_sql('ot_d', 'Se compró hecha'));
set session_replication_role = replica;
update public.ordenes_trabajo set estado = 'ENTREGADA', estado_segun = 'ACTA' where id = pg_temp.id('ot_d');
set session_replication_role = origin;
select pg_temp.no_puede('oficina', pg_temp.deshacer_sql('ot_d', 'No estaba lista'), 'el término de la entregada no se deshace', 'ya está entregada: su término no se deshace');

-- La unidad entregada que vuelve a recibir etapas conserva cómo terminó.
savepoint otro_trabajo;
select pg_temp.etapa('mtz_d', 'QA612D SR/4', 'Habilitado', 'mtz');
select test.afirmar(
  (select count(*) = 1 from public.ot_terminada_sin_etapas t where t.orden_id = pg_temp.id('ot_d') and t.deshecha_en is null)
  and (select estado = 'ENTREGADA' from pg_temp.ot('ot_d')), 'la entregada conserva el término que le dio Administración');
rollback to savepoint otro_trabajo;

-- 2.8 La tabla se lee con la orden y no se escribe.
select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar((select count(*) = 2 from public.ot_terminada_sin_etapas where orden_id = pg_temp.id('ot_d')), 'quien ve la orden lee sus términos, también el deshecho');
select test.debe_fallar(format('insert into public.ot_terminada_sin_etapas (orden_id, avance) values (%L, 100)', pg_temp.txt('ot_b')), 'no se escribe por la API', 'permission denied');
select test.debe_fallar('update public.ot_terminada_sin_etapas set nota = null', 'ni se cambia', 'permission denied');
select test.debe_fallar('delete from public.ot_terminada_sin_etapas', 'ni se borra', 'permission denied');
reset role;
select pg_temp.como('tramitador');
set local role authenticated;
select test.afirmar((select count(*) = 0 from public.ot_terminada_sin_etapas), 'quien no ve la orden no los lee');
reset role;

rollback;
