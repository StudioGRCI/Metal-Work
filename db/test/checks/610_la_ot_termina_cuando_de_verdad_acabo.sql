-- La OT termina cuando de verdad acabó (migración 20270101100000; punto 01 de
-- la supervisión del 2026-12-23, con la decisión de StudioGRCI de ese día: «al
-- cerrar las tres áreas su etapa»). Lo que antes la daba por terminada sin estarlo:
--   * el redondeo: nueve tareas al 100 % y una al 95 % dan 99,5 %, que se
--     guardaba como 100. Se prueba en las cuatro cuentas donde pasaba: por
--     tareas, por etapa, por el cronograma de Acabados y por planos (un plano
--     de 0,50 % sin hacer);
--   * el código sin etapas al 100 % de lo reportado: no termina solo, y se le
--     dice una vez a Administración, que la da por terminada (check 612);
--   * una sola etapa repartida y cerrada: la OT espera que Recursos Humanos le
--     dé la suya a las otras dos áreas o marque que la unidad no las lleva;
--   * con planos que suman el 100 %, la etapa de Acabados sin empezar: la OT no
--     termina, sus trámites no se abren y la ficha del cliente no dice
--     «Terminada» hasta que Acabados cierra; si la reabre, la OT vuelve a «En
--     proceso» y dice qué falta;
--   * la frase de lo que falta cerrar, con una etapa, con varias y sin área, y
--     las funciones internas, cerradas a la gente.
-- Cada paso con la cuenta del puesto que lo da y `set local role authenticated`.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000610', 'PRUEBAS 610 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA610', 'Taller prueba 610') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA610' \gset
select test.crear_usuario('Ada', 'Admin', 'admin610@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente610@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas610@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina610@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh610@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Dina', 'Diseño', 'diseno610@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Tito', 'Trámites', 'tramites610@demo.pe', 'TRAMITADOR', :'sede_id') as tramitador_id \gset
-- Una sola Supervisión activa por área: si la base ya tiene la suya, se usa esa.
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz610@demo.pe', 'SUPERVISOR', :'sede_id')) as mtz_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'mtz_id';
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'ACB' where u.activo limit 1),
  test.crear_usuario('Ana', 'Acabados', 'sup.acb610@demo.pe', 'SUPERVISOR', :'sede_id')) as acb_id \gset
update public.usuarios set area_id = (select id from public.areas where codigo = 'ACB') where id = :'acb_id';
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000610', 'QA CLIENTE DE LA OT 610');

select set_config('prueba.admin', :'admin_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.diseno', :'diseno_id', true),
       set_config('prueba.mtz', :'mtz_id', true), set_config('prueba.acb', :'acb_id', true),
       set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true),
       set_config('prueba.area_prd', (select id::text from public.areas where codigo = 'PRD'), true),
       set_config('prueba.area_acb', (select id::text from public.areas where codigo = 'ACB'), true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000610'), true),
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
  values (v_cot, 'QA-610-' || p_clave, pg_temp.id('cliente'), pg_temp.id('carroceria'),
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
select pg_temp.emitir('ot_a', 'QA610A SR/1');
select pg_temp.emitir('ot_b', 'QA610B SR/2');
select pg_temp.emitir('ot_c', 'QA610C SR/3');
select pg_temp.emitir('ot_d', 'QA610D SR/4');

-- RR. HH. registra una persona de taller por área: el reporte diario la pide.
select pg_temp.como('rrhh');
set local role authenticated;
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Juan', 'Habilitador 610', '70000610', 'Habilitador',
  pg_temp.id('area_mtz'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-61', null) as juan_id \gset
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Pía', 'Pintora 610', '70000611', 'Pintora',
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
-- Diez tareas nuevas: nueve al 100 % y la última al 95 %.
create function pg_temp.diez_tareas() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('descripcion', 'Tarea ' || n, 'avance', case when n = 10 then 95 else 100 end) order by n)
    from generate_series(1, 10) n;
$$;
create function pg_temp.actividad(p_codigo text, p_descripcion text) returns text language sql as $$
  select a.id::text from public.codigo_actividades a
   where a.codigo_interno = public.normalizar_codigo_interno(p_codigo) and lower(a.descripcion) = lower(p_descripcion);
$$;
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
  perform public.marcar_area_que_no_lleva(p_codigo, pg_temp.id('area_' || p_area), 'Check 610: esta unidad no pasa por ahí');
  perform pg_temp.cierre();
  reset role;
end $$;
-- Cuántos avisos con ese título recibió una cuenta.
create function pg_temp.avisos(p_quien text, p_titulo text) returns bigint language sql as $$
  select count(*) from public.notificaciones n where n.usuario_id = pg_temp.id(p_quien) and n.titulo = p_titulo;
$$;
create function pg_temp.marcar(p_area text, p_etapa text, p_paso text, p_dias_atras integer, p_nota text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_area);
  set local role authenticated;
  perform public.marcar_etapa_codigo(pg_temp.id(p_etapa), p_paso, pg_temp.dia(p_dias_atras), p_nota);
  perform pg_temp.cierre();
  reset role;
end $$;
-- El avance de una OT como lo ven las tres pantallas: la del código, la lista de
-- órdenes y la ficha del cliente. Gerencia ve las tres.
create function pg_temp.como_lo_ve_gerencia(p_ot text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select (select c.avance from public.codigos_internos_avance(pg_temp.txt('cod_' || p_ot)) c) || ' / '
         || (select a.avance from public.avance_de_ordenes(array[pg_temp.id(p_ot)]) a) || ' / '
         || (select u.estado from public.unidades_del_cliente_con_su_entrega(pg_temp.id('cliente')) u where u.ot_numero = pg_temp.txt('num_' || p_ot))
    into v;
  reset role;
  return v;
end $$;
-- La revisión diaria de los trámites, en el próximo día laborable.
create function pg_temp.revisar() returns void language plpgsql as $$
declare
  v_dia date := (select min(d)::date from generate_series(pg_temp.dia(-1)::timestamp, pg_temp.dia(-15)::timestamp, interval '1 day') g(d)
                  where public.es_laborable(d::date));
begin
  perform public.revisar_tramites(v_dia);
end $$;
create function pg_temp.tramites(p_ot text) returns bigint language sql as $$
  select count(*) from public.tramites t where t.orden_id = pg_temp.id(p_ot) and t.origen = 'OT';
$$;

-- ============================================================ 1. El redondeo, una sola función
select test.afirmar(
  (select array_agg(public.avance_en_entero(v) order by n) from unnest(array[null, 0, 0.4, 12.5, 99, 99.49, 99.5, 99.9999, 100, 100.0000]::numeric[]) with ordinality x(v, n))
    = array[0, 0, 0, 13, 99, 99, 99, 99, 100, 100],
  'el avance se redondea como siempre, pero lo que no llegó a 100 dice como mucho 99');

-- ============================================================ 2. Por tareas: 99,5 % no termina la OT
select pg_temp.reportar('mtz', 'QA610A SR/1', 2, pg_temp.diez_tareas());
select test.afirmar(
  (select round(k.resto, 2) = 99.50 and k.trabajos = 10 and k.trabajos_terminados = 9
     from public.codigo_interno_avance_calculado(pg_temp.txt('cod_ot_a')) k),
  'nueve tareas al 100 % y una al 95 % son 99,5 % exacto');
select test.afirmar((select avance = 99 and not termino from public.ot_lo_registrado(pg_temp.id('ot_a')))
  and (select estado = 'EN_PROCESO' and fecha_fin_real is null from pg_temp.ot('ot_a')),
  'con 99,5 % la OT sigue «En proceso»');
select test.afirmar(pg_temp.como_lo_ve_gerencia('ot_a') = '99 / 99 / EN_FABRICACION',
  format('el código, la lista de órdenes y la ficha del cliente dicen 99 %% y en fabricación (salió %s)', pg_temp.como_lo_ve_gerencia('ot_a')));
select pg_temp.revisar();
select test.afirmar(pg_temp.tramites('ot_a') = 0, 'y la revisión diaria no le abre los trámites');
select pg_temp.reportar('mtz', 'QA610A SR/1', 1,
  jsonb_build_array(jsonb_build_object('actividad_id', pg_temp.actividad('QA610A SR/1', 'Tarea 10'), 'avance', 100)));
select pg_temp.revisar();
select test.afirmar(
  (select avance = 100 and not termino from public.ot_lo_registrado(pg_temp.id('ot_a')))
  and (select estado = 'EN_PROCESO' and fecha_fin_real is null from pg_temp.ot('ot_a'))
  and pg_temp.como_lo_ve_gerencia('ot_a') = '100 / 100 / EN_FABRICACION' and pg_temp.tramites('ot_a') = 0,
  'sin etapas, el 100 % de lo reportado no la termina: puede ser solo la primera tarea');
select public.ot_poner_al_dia_su_estado(pg_temp.id('ot_a'));
select test.afirmar(
  pg_temp.avisos('oficina', 'La OT ' || pg_temp.txt('num_ot_a') || ' no termina sola') = 1
  and pg_temp.avisos('gerente', 'La OT ' || pg_temp.txt('num_ot_a') || ' no termina sola') = 0,
  'y Administración recibe, una sola vez, el aviso de que esa la da por terminada ella');

-- ============================================================ 3. Por etapa: el redondeo de adentro, y el cierre
select pg_temp.etapa('eta_b', 'QA610B SR/2', 'Habilitado', 'mtz');
select pg_temp.reportar('mtz', 'QA610B SR/2', 3, pg_temp.diez_tareas());
select test.afirmar(
  (select e.avance_reportado = 99 from public.codigo_interno_etapas_calculado(pg_temp.txt('cod_ot_b')) e where e.id = pg_temp.id('eta_b'))
  and (select avance = 99 and not termino from public.ot_lo_registrado(pg_temp.id('ot_b'))),
  'dentro de la etapa, 99,5 % tampoco se vuelve 100');
select pg_temp.reportar('mtz', 'QA610B SR/2', 2,
  jsonb_build_array(jsonb_build_object('actividad_id', pg_temp.actividad('QA610B SR/2', 'Tarea 10'), 'avance', 100)));
select pg_temp.revisar();
select test.afirmar(
  (select avance = 100 and not termino from public.ot_lo_registrado(pg_temp.id('ot_b')))
  and (select estado = 'EN_PROCESO' from pg_temp.ot('ot_b')) and pg_temp.tramites('ot_b') = 0
  and pg_temp.como_lo_ve_gerencia('ot_b') = '100 / 100 / EN_FABRICACION',
  'con sus tareas al 100 % y la etapa sin cerrar, la OT sigue «En proceso», sin trámites y en fabricación para el cliente');
select public.ot_poner_al_dia_su_estado(pg_temp.id('ot_b'));
select test.afirmar(pg_temp.avisos('mtz', 'Falta cerrar la etapa Habilitado de ' || pg_temp.txt('cod_ot_b')) = 1,
  'y el supervisor de Maestranza recibe, una sola vez, el aviso de cerrarla');
select pg_temp.marcar('mtz', 'eta_b', 'FIN', 1, null);
select public.ot_poner_al_dia_su_estado(pg_temp.id('ot_b'));
select test.afirmar(
  (select avance = 100 and not termino from public.ot_lo_registrado(pg_temp.id('ot_b')))
  and (select estado = 'EN_PROCESO' from pg_temp.ot('ot_b'))
  and public.codigo_interno_lo_que_falta_cerrar(pg_temp.txt('cod_ot_b'))
      = 'falta que Recursos Humanos le dé su etapa a Producción y a Acabados, o marque que esta unidad no las lleva',
  'con la única etapa repartida ya cerrada, la OT sigue «En proceso»: faltan Producción y Acabados');
select test.afirmar(
  pg_temp.avisos('rrhh', 'Falta una etapa en ' || pg_temp.txt('cod_ot_b')) = 1
  and exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('rrhh')
               and n.titulo = 'Falta una etapa en ' || pg_temp.txt('cod_ot_b')
               and n.ruta = '/rrhh/tiempos-de-entrega/codigo?codigo=QA610B+SR%2F2'),
  'y Recursos Humanos recibe, una sola vez, el aviso, que lleva a la pantalla de ese código');
select pg_temp.no_lleva('qa610b sr/2', 'prd');
select test.afirmar(
  (select estado = 'EN_PROCESO' from pg_temp.ot('ot_b'))
  and public.codigo_interno_lo_que_falta_cerrar(pg_temp.txt('cod_ot_b'))
      = 'falta que Recursos Humanos le dé su etapa a Acabados, o marque que esta unidad no la lleva',
  'marcado que no lleva Producción, falta Acabados');
select pg_temp.no_lleva('QA610B SR/2', 'acb');
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO'
          and estado_segun_detalle = format('El código %s completó su avance y sus áreas cerraron sus etapas el %s.', pg_temp.txt('cod_ot_b'), to_char(pg_temp.dia(1), 'DD/MM/YYYY'))
          and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(1) from pg_temp.ot('ot_b'))
  and pg_temp.tramites('ot_b') = 2 and pg_temp.como_lo_ve_gerencia('ot_b') = '100 / 100 / TERMINADA',
  format('marcadas las dos, la OT termina con el día en que Maestranza cerró su etapa, y se abren sus dos trámites (salió %s)',
         (select concat_ws(' · ', estado, estado_segun_detalle) from pg_temp.ot('ot_b'))));

-- ============================================================ 4. Por planos: Acabados sin empezar
-- Diseño reparte el 100 % de la unidad en dos planos de Maestranza, uno de
-- 0,50 %; Recursos Humanos le da su etapa a Maestranza y a Acabados, y marca
-- que la unidad no lleva Producción.
select pg_temp.como('diseno');
set local role authenticated;
do $$
declare
  p record;
  v_rev uuid;
begin
  for p in select * from (values ('p1', '001', 'Estructura', 99.50), ('p2', '002', 'Porta llantas', 0.50)) v(clave, numero, nombre, peso) loop
    perform set_config('prueba.' || p.clave, gen_random_uuid()::text, true);
    v_rev := gen_random_uuid();
    insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
    values ('planos-codigo', pg_temp.txt(p.clave) || '/' || v_rev || '.pdf', pg_temp.id('diseno'), pg_temp.txt('diseno'),
            '{"mimetype": "application/pdf", "size": 80000}');
    perform public.registrar_plano_codigo(pg_temp.id(p.clave), v_rev, 'QA610C SR/3', p.numero, p.nombre,
      pg_temp.id('area_mtz'), null, 'plano.pdf', p.peso);
  end loop;
end $$;
select pg_temp.cierre();
reset role;
select pg_temp.etapa('eta_c_mtz', 'QA610C SR/3', 'Habilitado', 'mtz');
select pg_temp.etapa('eta_c', 'QA610C SR/3', 'Arenado y pintura', 'acb');
select pg_temp.no_lleva('QA610C SR/3', 'prd');
select pg_temp.reportar('mtz', 'QA610C SR/3', 3, jsonb_build_array(jsonb_build_object('plano_id', pg_temp.txt('p1'), 'avance', 100)));
select test.afirmar(
  (select k.peso = 100 and round(k.de_planos, 2) = 99.50 from public.codigo_interno_avance_calculado(pg_temp.txt('cod_ot_c')) k)
  and (select avance = 99 and not termino from public.ot_lo_registrado(pg_temp.id('ot_c'))),
  'con un plano de 0,50 % sin hacer, la unidad va en 99 %');
select pg_temp.reportar('mtz', 'QA610C SR/3', 2, jsonb_build_array(jsonb_build_object('plano_id', pg_temp.txt('p2'), 'avance', 100)));
select pg_temp.marcar('mtz', 'eta_c_mtz', 'FIN', 2, null);
select pg_temp.revisar();
select test.afirmar(
  (select avance = 100 and not termino from public.ot_lo_registrado(pg_temp.id('ot_c')))
  and (select estado = 'EN_PROCESO' and fecha_fin_real is null from pg_temp.ot('ot_c'))
  and pg_temp.tramites('ot_c') = 0 and pg_temp.como_lo_ve_gerencia('ot_c') = '100 / 100 / EN_FABRICACION'
  and not exists (select 1 from public.notificaciones n where n.origen_id = pg_temp.id('ot_c') and n.titulo like '%terminada: falta liberar%'),
  'con los planos al 100 % y Acabados sin empezar, la OT no termina, no se abren trámites y nadie recibe «terminada»');
select test.afirmar(pg_temp.avisos('acb', 'Falta cerrar la etapa Arenado y pintura de ' || pg_temp.txt('cod_ot_c')) = 1
  and pg_temp.avisos('rrhh', 'Falta una etapa en ' || pg_temp.txt('cod_ot_c')) = 0,
  'el aviso de cerrarla le llega a Acabados, y a Recursos Humanos ninguno: las tres áreas ya están resueltas');
select pg_temp.marcar('acb', 'eta_c', 'FIN', 0, null);
select test.afirmar(
  (select estado = 'TERMINADA' and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(0) from pg_temp.ot('ot_c'))
  and pg_temp.tramites('ot_c') = 2,
  'cuando Acabados da por terminada su etapa, la OT termina ese día y se abren sus trámites');
select pg_temp.marcar('acb', 'eta_c', 'REABRIR', 0, 'Check 610: faltó una mano de pintura');
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'AVANCE_INCOMPLETO' and fecha_fin_real is null
          and estado_segun_detalle = format('El código %s ya no está terminado: falta que Acabados dé por terminada su etapa «Arenado y pintura».', pg_temp.txt('cod_ot_c'))
     from pg_temp.ot('ot_c')),
  format('si Acabados la reabre, la OT vuelve a «En proceso» y dice qué falta, no «va en 100 %%» (salió %s)', (select estado_segun_detalle from pg_temp.ot('ot_c'))));

-- ============================================================ 5. El cronograma de Acabados
-- Una actividad larga terminada y una de un día al 95 %: pesadas por sus días
-- de taller son más de 99,5 %.
select pg_temp.etapa('eta_d', 'QA610D SR/4', 'Arenado y pintura', 'acb');
select pg_temp.como('acb');
set local role authenticated;
select set_config('prueba.larga', public.guardar_actividad_cronograma(null, pg_temp.id('eta_d'), 'Arenado y base',
         pg_temp.dia(5), pg_temp.dia(-30), null)::text, true),
       set_config('prueba.corta', public.guardar_actividad_cronograma(null, pg_temp.id('eta_d'), 'Acabado final',
         (select min(d)::date from generate_series(pg_temp.dia(-31)::timestamp, pg_temp.dia(-45)::timestamp, interval '1 day') g(d) where public.es_laborable(d::date)),
         (select min(d)::date from generate_series(pg_temp.dia(-31)::timestamp, pg_temp.dia(-45)::timestamp, interval '1 day') g(d) where public.es_laborable(d::date)), null)::text, true);
select pg_temp.cierre();
reset role;
select pg_temp.reportar('acb', 'QA610D SR/4', 1, jsonb_build_array(
  jsonb_build_object('cronograma_id', pg_temp.txt('larga'), 'avance', 100),
  jsonb_build_object('cronograma_id', pg_temp.txt('corta'), 'avance', 95)));
select test.afirmar(
  public.dias_habiles_entre(pg_temp.dia(6), pg_temp.dia(-30)) >= 10
  and (select e.avance_reportado = 99 from public.codigo_interno_etapas_calculado(pg_temp.txt('cod_ot_d')) e where e.id = pg_temp.id('eta_d'))
  and (select avance = 99 and not termino from public.ot_lo_registrado(pg_temp.id('ot_d'))),
  'el cronograma de Acabados con su última actividad al 95 % va en 99 %, no en 100');

-- ============================================================ 6. La frase de lo que falta cerrar
select test.afirmar(public.codigo_interno_etapas_por_cerrar('QA610A SR/1') is null
  and public.codigo_interno_etapas_por_cerrar(' qa610d  sr/4 ') = 'falta que Acabados dé por terminada su etapa «Arenado y pintura»'
  and public.codigo_interno_etapas_por_cerrar(null) is null,
  'sin etapas no falta cerrar nada; con una, se dice cuál y de qué área, aunque el código se escriba distinto');
insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, creado_por)
select 'QA610X SR/9', v.o, v.n, case when v.a then pg_temp.id('area_mtz') end, pg_temp.id('rrhh')
  from (values (1, 'Entrega', false)) v(o, n, a);
select test.afirmar(public.codigo_interno_etapas_por_cerrar('QA610X SR/9')
    = 'falta dar por terminada la etapa «Entrega», que no tiene área: se la da Recursos Humanos',
  'la que no tiene área lo dice, con quién se la da');
insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, creado_por)
select 'QA610X SR/9', 1 + n, 'Etapa ' || n, pg_temp.id('area_mtz'), pg_temp.id('rrhh') from generate_series(1, 5) n;
select test.afirmar(public.codigo_interno_etapas_por_cerrar('QA610X SR/9')
    = 'falta dar por terminadas 6 etapas («Entrega» sin área, «Etapa 1» de Maestranza, «Etapa 2» de Maestranza, «Etapa 3» de Maestranza y 2 más)',
  format('con varias, las nombra y cuenta las demás (salió %s)', public.codigo_interno_etapas_por_cerrar('QA610X SR/9')));

-- ============================================================ 7. Cerradas a la gente
select test.afirmar(
  (select count(*) = 14 and bool_and(not has_function_privilege('authenticated', p.oid, 'execute')
                                     and not has_function_privilege('anon', p.oid, 'execute'))
     from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('avance_en_entero', 'codigo_interno_etapas_por_cerrar', 'areas_que_terminan_la_unidad', 'codigo_interno_tiene_etapas',
                        'codigo_interno_lo_que_falta_cerrar', 'codigo_interno_terminado_el', 'ot_terminada_por_administracion_el',
                        'ot_avisar_lo_que_falta_cerrar', 'vehiculo_que_sale_por_su_ot', 'fn_vehiculo_de_ot_anulada_por_poner_al_dia',
                        'fn_etapa_quita_las_marcas', 'fn_plano_con_peso_quita_la_marca', 'peso_de_los_planos_del_area', 'ot_poner_al_dia_su_estado')),
  'las catorce funciones internas no se llaman por la API');
select test.afirmar(
  (select count(*) = 8 and bool_and(has_function_privilege('authenticated', p.oid, 'execute')
                                    and not has_function_privilege('anon', p.oid, 'execute'))
     from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('marcar_area_que_no_lleva', 'quitar_area_que_no_lleva', 'areas_de_la_unidad', 'dar_por_terminada_la_ot',
                        'deshacer_el_termino_de_la_ot', 'ot_como_termina', 'ot_terminadas_sin_etapas_del_codigo', 'salidas_por_revisar_de_ot_anulada')),
  'las que llaman las pantallas piden sesión');
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($q$select public.codigo_interno_terminado_el('QA610D SR/4')$q$, 'ni Gerencia llama a la regla directamente', 'permission denied');
reset role;

rollback;
