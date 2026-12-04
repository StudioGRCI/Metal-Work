-- Acabados reporta por las actividades de su cronograma, no por planos
-- (migración 20261204700000; DKS, 2026-12-04).
--   1. La supervisora de Acabados ve sus actividades del cronograma en «Sobre
--      qué», con su avance, y no ve el plano que Diseño le dejó a Acabados.
--   2. Reporta una actividad: el avance queda en ella, empieza el día del
--      reporte, y al llegar al 100 % termina ese día y sale de la lista.
--   3. El avance de su etapa sale de todas sus actividades, pesadas por sus
--      días de taller, y es el que da el código (lo que ven Gerencia y RR. HH.);
--      cada actividad lleva el suyo.
--   4. No reporta el plano de Acabados por id, ni la actividad de otra área, ni
--      la que ya terminó.
--   5. Maestranza sigue reportando por planos, y no por su cronograma.
--   6. Corregir un observado o anular un reporte rehace las fechas que puso el
--      reporte; las que el supervisor marcó a mano se quedan.
--   7. La tarea nueva de Acabados no mueve el avance; sus planos no llevan %;
--      lo que cerró un reporte no se reabre a mano; un solo aviso a Diseño.
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA549', 'Taller prueba de Acabados') on conflict (codigo) do nothing;
select test.crear_usuario('Ana', 'Acabados', 'acb549@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA549')) as acb_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'mtz549@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA549')) as mtz_id \gset
select test.crear_usuario('Rita', 'Humanos', 'rrhh549@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA549')) as rrhh_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin549@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA549')) as admin_id \gset
select test.crear_usuario('Dina', 'Diseño', 'dis549@demo.pe', 'DISENO', (select id from public.sedes where codigo = 'QA549')) as dis_id \gset

-- Armazón (ADMIN): cada supervisor en su área, una persona de taller por área y
-- un plano de Diseño para cada una.
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'ACB') where id = :'acb_id';
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'mtz_id';
do $$
declare v_id uuid; v text;
begin
  foreach v in array array['ACB', 'MTZ'] loop
    insert into public.trabajadores (nombres, apellidos, dni, activo, planilla, area_id)
    values ('Persona ' || v, 'Check 549', case v when 'ACB' then '54900001' else '54900002' end, true, 'TALLER',
            (select id from public.areas where codigo = v)) returning id into v_id;
    insert into public.trabajador_costos (trabajador_id, costo_mensual) values (v_id, 2400);
    perform set_config('prueba.persona_' || lower(v), v_id::text, true);
    insert into public.codigo_planos (codigo_interno, numero, nombre, area_id)
    values ('CHK549_SR_O4_1_26/49', 'P-549-' || v, 'Plano de ' || v, (select id from public.areas where codigo = v)) returning id into v_id;
    perform set_config('prueba.plano_' || lower(v), v_id::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
end $$;
create or replace function pg_temp.dia(p_mas int) returns date language sql as $$
  select current_setting('prueba.hoy')::date + p_mas;
$$;
create or replace function pg_temp.etapa(p_id text) returns public.codigo_etapas language sql as $$
  select * from public.codigo_etapas where id = current_setting('prueba.' || p_id)::uuid;
$$;
-- Un trabajo, como lo manda la pantalla.
create or replace function pg_temp.reportar(p_fecha date, p_trabajo jsonb, p_persona text) returns uuid[] language sql as $$
  select public.registrar_reportes_diarios(p_fecha, 'Avance del día', 'Lo de hoy en el código', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid()::text, 'codigo_interno', 'CHK549_SR_O4_1_26/49', 'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb,
      'trabajos', jsonb_build_array(p_trabajo || jsonb_build_object('personal',
        jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.' || p_persona), 'horas', 4)))))), 'Seguir con el trabajo del cronograma');
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- RR. HH. le da a Acabados su etapa; Acabados arma su cronograma: dos actividades,
-- una de un día de taller y otra más larga.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select set_config('prueba.pintura', public.guardar_etapa_codigo(null, 'CHK549_SR_O4_1_26/49', 'Pintura',
  (select id from public.areas where codigo = 'ACB'), pg_temp.dia(-6), pg_temp.dia(20))::text, true);
reset role;
select set_config('prueba.lijado_ini', (select min(d)::text from generate_series(pg_temp.dia(-5), pg_temp.dia(-1), interval '1 day') g(d) where public.es_laborable(d::date)), true);
select test.como_usuario(:'acb_id');
set local role authenticated;
select set_config('prueba.lijado', public.guardar_actividad_cronograma(null, current_setting('prueba.pintura')::uuid, 'Lijado y masillado',
  current_setting('prueba.lijado_ini')::date, current_setting('prueba.lijado_ini')::date, null)::text, true);
select set_config('prueba.fondo', public.guardar_actividad_cronograma(null, current_setting('prueba.pintura')::uuid, 'Fondo y acabado',
  pg_temp.dia(1), pg_temp.dia(15), null)::text, true);

-- ============================================ 1. Lo que ve en «Sobre qué»
select test.afirmar(
  (select string_agg(tipo || ':' || split_part(etiqueta, ' · ', 1), ',' order by etiqueta) from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(0)))
    = 'CRONOGRAMA:Fondo y acabado,CRONOGRAMA:Lijado y masillado',
  'Acabados ve sus dos actividades del cronograma y no el plano que Diseño le dejó');

-- ============================================ 4. Lo que no se deja
select test.debe_fallar(format($q$select pg_temp.reportar(%L, jsonb_build_object('plano_id', %L, 'avance', 10), 'persona_acb')$q$,
                               pg_temp.dia(0), current_setting('prueba.plano_acb')),
  'Acabados no reporta el plano por id', 'reporta por las actividades de su cronograma');
reset role;

-- ============================================ 2. Reporta: el avance queda en la actividad, con sus fechas
select test.como_usuario(:'acb_id');
set local role authenticated;
select pg_temp.reportar(current_setting('prueba.lijado_ini')::date,
  jsonb_build_object('cronograma_id', current_setting('prueba.lijado'), 'avance', 40), 'persona_acb');
reset role;
select test.afirmar((pg_temp.etapa('lijado')).inicio_real = current_setting('prueba.lijado_ini')::date and (pg_temp.etapa('lijado')).fin_real is null,
  'la actividad empieza el día de su primer reporte');
select test.como_usuario(:'acb_id');
set local role authenticated;
select test.afirmar(
  (select avance = 40 from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(0)) where id = current_setting('prueba.lijado')::uuid),
  'la lista dice que la actividad va en 40 %');
select pg_temp.reportar(pg_temp.dia(0), jsonb_build_object('cronograma_id', current_setting('prueba.lijado'), 'avance', 100), 'persona_acb');
select test.afirmar(
  not exists (select 1 from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(0)) where id = current_setting('prueba.lijado')::uuid),
  'la que llegó al 100 % sale de la lista');
reset role;
select test.afirmar((pg_temp.etapa('lijado')).fin_real = pg_temp.dia(0) and (pg_temp.etapa('lijado')).inicio_real = current_setting('prueba.lijado_ini')::date,
  'al llegar al 100 % termina ese día, con su inicio de antes');
select test.afirmar(
  (select count(*) from public.codigo_actividades where etapa_id = current_setting('prueba.lijado')::uuid) = 1,
  'dos reportes de la misma actividad van a la misma fila de avance');

-- ============================================ 3. El avance de la etapa, pesado por días de taller
-- Lijado: 1 día de taller, 100 %. Fondo: sus días de taller, sin reportar (0 %).
-- La etapa vale 100 × 1 / (1 + días de Fondo); el código, lo mismo (es su única
-- etapa). No entra el avance de Lijado dos veces ni el de la etapa en Fondo.
select set_config('prueba.peso_fondo', public.dias_habiles_entre(pg_temp.dia(0), pg_temp.dia(15))::text, true);
select set_config('prueba.vale_pintura', round(100.0 * 1 / (1 + current_setting('prueba.peso_fondo')::int))::text, true);
select test.afirmar(current_setting('prueba.peso_fondo')::int > 5, 'Fondo pesa más de cinco días de taller');
select test.afirmar(
  (select avance_reportado from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.pintura')::uuid)
    = current_setting('prueba.vale_pintura')::numeric,
  'Pintura vale Lijado (1 día, 100 %) y Fondo (sin reportar) pesados por sus días de taller');
select test.afirmar(
  (select avance_reportado from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.lijado')::uuid) = 100
  and (select avance_reportado from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.fondo')::uuid) is null,
  'cada actividad lleva su avance: Lijado 100 %, Fondo sin reporte (no el de la etapa)');
select test.afirmar(
  (select round(resto) from public.codigo_interno_avance_calculado('CHK549_SR_O4_1_26/49')) = current_setting('prueba.vale_pintura')::numeric,
  'el avance del código es el de Pintura, sin contar Lijado dos veces');

-- ============================================ 4b y 5. Maestranza
select test.como_usuario(:'mtz_id');
set local role authenticated;
select test.afirmar(
  (select string_agg(tipo, ',') from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(0))) = 'PLANO',
  'Maestranza sigue viendo su plano, y no las actividades de Acabados');
select test.debe_fallar(format($q$select pg_temp.reportar(%L, jsonb_build_object('cronograma_id', %L, 'avance', 10), 'persona_mtz')$q$,
                               pg_temp.dia(0), current_setting('prueba.fondo')),
  'Maestranza no reporta una actividad de Acabados', 'su avance lo reporta esa área');
select pg_temp.reportar(pg_temp.dia(0), jsonb_build_object('plano_id', current_setting('prueba.plano_mtz'), 'avance', 30), 'persona_mtz');
select test.afirmar(
  (select avance = 30 from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(1)) where id = current_setting('prueba.plano_mtz')::uuid),
  'Maestranza reporta su plano como antes');
reset role;

-- Maestranza arma también su cronograma, pero sigue reportando por planos: la
-- base no le acepta la actividad aunque la mande por id.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select set_config('prueba.armado', public.guardar_etapa_codigo(null, 'CHK549_SR_O4_1_26/49', 'Armado',
  (select id from public.areas where codigo = 'MTZ'), pg_temp.dia(-6), pg_temp.dia(20))::text, true);
reset role;
select test.como_usuario(:'mtz_id');
set local role authenticated;
select set_config('prueba.soldar', public.guardar_actividad_cronograma(null, current_setting('prueba.armado')::uuid, 'Soldar bastidor',
  pg_temp.dia(1), pg_temp.dia(5), null)::text, true);
select test.debe_fallar(format($q$select pg_temp.reportar(%L, jsonb_build_object('cronograma_id', %L, 'avance', 100), 'persona_mtz')$q$,
                               pg_temp.dia(0), current_setting('prueba.soldar')),
  'Maestranza no reporta por su cronograma', 'reporta por planos');
reset role;

-- ============================================ 4b. La terminada a mano no se reporta
-- Retoque: la supervisora la marca terminada en «Planos y etapas»; después ya no
-- entra por id (la lista ya no la ofrece).
select test.como_usuario(:'acb_id');
set local role authenticated;
select set_config('prueba.retoque', public.guardar_actividad_cronograma(null, current_setting('prueba.pintura')::uuid, 'Retoque',
  current_setting('prueba.lijado_ini')::date, pg_temp.dia(16), null)::text, true);
select public.marcar_etapa_codigo(current_setting('prueba.retoque')::uuid, 'FIN', pg_temp.dia(0), null);
select test.debe_fallar(format($q$select pg_temp.reportar(%L, jsonb_build_object('cronograma_id', %L, 'avance', 20), 'persona_acb')$q$,
                               pg_temp.dia(0), current_setting('prueba.retoque')),
  'la actividad terminada no se reporta más', 'ya terminó');
reset role;

-- ============================================ 6. Corregir y anular rehacen las fechas del reporte
-- Fondo llega al 100 % hoy; RR. HH. lo observa y la supervisora lo corrige a 60 %:
-- Fondo vuelve a estar abierta, en la lista, con su inicio de hoy.
select test.como_usuario(:'acb_id');
set local role authenticated;
select set_config('prueba.rep_fondo', (pg_temp.reportar(pg_temp.dia(0),
  jsonb_build_object('cronograma_id', current_setting('prueba.fondo'), 'avance', 100), 'persona_acb'))[1]::text, true);
reset role;
select test.afirmar((pg_temp.etapa('fondo')).fin_real = pg_temp.dia(0) and (pg_temp.etapa('fondo')).fin_real_del_reporte,
  'Fondo termina hoy por su reporte');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = :'dis_id' and n.origen_tabla = 'codigo_etapas'
             and n.origen_id = current_setting('prueba.fondo')::uuid and n.titulo like 'Actividad terminada: Fondo y acabado%'),
  'Diseño se entera de que Fondo terminó');
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.observar_reporte_diario(current_setting('prueba.rep_fondo')::uuid, 'RRHH', 'Fondo no llegó al 100 %: revisa el avance real.');
reset role;
select test.como_usuario(:'acb_id');
set local role authenticated;
select public.registrar_reporte_corregido(current_setting('prueba.rep_fondo')::uuid, gen_random_uuid(), pg_temp.dia(0),
  'CHK549_SR_O4_1_26/49', 'Avance del día', 'Lo de hoy en el código, corregido',
  jsonb_build_array(jsonb_build_object('cronograma_id', current_setting('prueba.fondo'), 'avance', 60, 'personal',
    jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.persona_acb'), 'horas', 4)))),
  '[]'::jsonb, '[]'::jsonb, 'Seguir con el fondo');
select test.afirmar(
  (select avance = 60 from public.reporte_diario_opciones('CHK549_SR_O4_1_26/49', null, pg_temp.dia(1)) where id = current_setting('prueba.fondo')::uuid),
  'corregida a 60 %, Fondo vuelve a la lista con su 60 %');
reset role;
select test.afirmar((pg_temp.etapa('fondo')).fin_real is null and (pg_temp.etapa('fondo')).inicio_real = pg_temp.dia(0),
  'la corrección deja a Fondo abierta, empezada hoy');
select test.afirmar(
  (select avance_reportado from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.fondo')::uuid) = 60,
  'Fondo lleva su 60 %, no el 100 % del observado');

-- La supervisora anula el corregido: Fondo se queda sin reportes y sin fechas.
select test.como_usuario(:'acb_id');
set local role authenticated;
select public.anular_reporte_diario(
  (select r.id from public.reportes_diarios r where r.reemplaza_a = current_setting('prueba.rep_fondo')::uuid),
  'Se subió en el código equivocado, va en otro.');
reset role;
select test.afirmar((pg_temp.etapa('fondo')).inicio_real is null and (pg_temp.etapa('fondo')).fin_real is null,
  'anulado su único reporte, Fondo vuelve a no tener fechas reales');
-- Lo marcado a mano se queda: Retoque sigue terminada y Lijado sigue con su fin.
select test.afirmar((pg_temp.etapa('retoque')).fin_real = pg_temp.dia(0) and not (pg_temp.etapa('retoque')).fin_real_del_reporte,
  'la terminada a mano no es del reporte');
select test.afirmar((pg_temp.etapa('lijado')).fin_real = pg_temp.dia(0), 'Lijado sigue terminada con su reporte vigente');

-- ============================================ 7. Lo que no es del cronograma, los planos con % y lo marcado a mano
-- Una tarea nueva de Acabados en un código con su cronograma queda en el reporte
-- pero no mueve el avance de la etapa (R3: cuenta el cronograma).
select set_config('prueba.vale_antes', (select avance_reportado::text from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49')
  where id = current_setting('prueba.pintura')::uuid), true);
select test.como_usuario(:'acb_id');
set local role authenticated;
select pg_temp.reportar(pg_temp.dia(0), jsonb_build_object('descripcion', 'Limpieza de cabina', 'avance', 80), 'persona_acb');
reset role;
select test.como_usuario(:'admin_id');
select test.afirmar(
  (select cuenta from public.codigo_interno_actividades('CHK549_SR_O4_1_26/49') where descripcion = 'Limpieza de cabina') = 'NADA',
  'la tarea nueva de Acabados no cuenta en el avance (su área ya armó su cronograma)');
select test.afirmar(
  (select cuenta from public.codigo_interno_actividades('CHK549_SR_O4_1_26/49') where descripcion like 'Lijado y masillado%') = 'ETAPA'
  and (select tipo from public.codigo_interno_actividades('CHK549_SR_O4_1_26/49') where descripcion like 'Lijado y masillado%') = 'CRONOGRAMA',
  'la actividad del cronograma sí cuenta, y se dice como tal');
select test.afirmar(
  (select avance_reportado::text from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.pintura')::uuid)
    = current_setting('prueba.vale_antes'),
  'con la tarea nueva, Pintura vale lo mismo');
select test.afirmar(
  (select inicio_real from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.pintura')::uuid)
    = current_setting('prueba.lijado_ini')::date,
  'Pintura empezó cuando empezó su primera actividad');
select test.afirmar(
  (select reportes = 2 and ultimo_reporte = pg_temp.dia(0) from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49')
    where id = current_setting('prueba.lijado')::uuid),
  'cada actividad cuenta sus reportes, no los del área');
reset role;

-- Con una segunda etapa en el código, sin cronograma, Acabados no la llena con
-- lo de Pintura ni con la tarea nueva: vale 0 hasta que arme el suyo o la termine.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select set_config('prueba.finales', public.guardar_etapa_codigo(null, 'CHK549_SR_O4_1_26/49', 'Acabados finales',
  (select id from public.areas where codigo = 'ACB'), pg_temp.dia(-6), pg_temp.dia(20))::text, true);
reset role;
select test.afirmar(
  (select avance_reportado from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.finales')::uuid) is null
  and (select avance_reportado::text from public.codigo_interno_etapas_calculado('CHK549_SR_O4_1_26/49') where id = current_setting('prueba.pintura')::uuid)
      = current_setting('prueba.vale_antes'),
  'la otra etapa de Acabados, sin cronograma, no cuenta lo de Pintura ni la tarea nueva');

-- Un área con planos con % no pasa a reportar por cronograma (R2 por el otro lado).
update public.codigo_planos set peso = 10 where id = current_setting('prueba.plano_mtz')::uuid;
select test.debe_fallar($q$update public.areas set reporta_por = 'CRONOGRAMA' where codigo = 'MTZ'$q$,
  'Maestranza, con un plano con %, no pasa a cronograma', 'tiene 1 plano(s) con porcentaje');

-- Diseño no le pone porcentaje de la unidad a un plano de Acabados.
select test.debe_fallar(format('update public.codigo_planos set peso = 30 where id = %L', current_setting('prueba.plano_acb')),
  'el plano de Acabados no lleva porcentaje de la unidad', 'no llevan porcentaje');

-- Lo que cerró un reporte al 100 % no se reabre a mano: se corrige ese reporte.
select test.como_usuario(:'acb_id');
set local role authenticated;
select test.debe_fallar(format($q$select public.marcar_etapa_codigo(%L, 'REABRIR', null, 'Falta un retoque en la puerta')$q$, current_setting('prueba.lijado')),
  'Lijado, que cerró su reporte, no se reabre a mano', 'observen ese reporte');
select test.debe_fallar(format($q$select pg_temp.reportar(%L, jsonb_build_object('cronograma_id', %L, 'avance', 100), 'persona_acb')$q$,
                               pg_temp.dia(0), current_setting('prueba.lijado')),
  'la que cerró un reporte manda a observar ese reporte', 'observen ese reporte');

-- El inicio marcado a mano se queda: el reporte no lo mueve, ni corregirlo.
select set_config('prueba.pulido', public.guardar_actividad_cronograma(null, current_setting('prueba.pintura')::uuid, 'Pulido',
  pg_temp.dia(1), pg_temp.dia(10), null)::text, true);
select public.marcar_etapa_codigo(current_setting('prueba.pulido')::uuid, 'INICIO', pg_temp.dia(-2), null);
select set_config('prueba.rep_pulido', (pg_temp.reportar(pg_temp.dia(-1),
  jsonb_build_object('cronograma_id', current_setting('prueba.pulido'), 'avance', 100), 'persona_acb'))[1]::text, true);
reset role;
select test.afirmar((pg_temp.etapa('pulido')).inicio_real = pg_temp.dia(-2) and not (pg_temp.etapa('pulido')).inicio_real_del_reporte
  and (pg_temp.etapa('pulido')).fin_real = pg_temp.dia(-1) and (pg_temp.etapa('pulido')).fin_real_del_reporte,
  'el reporte al 100 % pone el fin y deja el inicio marcado a mano');
-- Corregir un 100 % que sigue en 100 % (se observaron las horas) no vuelve a avisar a Diseño.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.observar_reporte_diario(current_setting('prueba.rep_pulido')::uuid, 'RRHH', 'Las horas de Pulido no cuadran con la tarjeta.');
reset role;
select test.como_usuario(:'acb_id');
set local role authenticated;
select public.registrar_reporte_corregido(current_setting('prueba.rep_pulido')::uuid, gen_random_uuid(), pg_temp.dia(-1),
  'CHK549_SR_O4_1_26/49', 'Avance del día', 'Lo de ayer en el código, con sus horas',
  jsonb_build_array(jsonb_build_object('cronograma_id', current_setting('prueba.pulido'), 'avance', 100, 'personal',
    jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.persona_acb'), 'horas', 2)))),
  '[]'::jsonb, '[]'::jsonb, 'Seguir con el pulido');
reset role;
select test.afirmar(
  (select count(*) from public.notificaciones n where n.usuario_id = :'dis_id' and n.origen_id = current_setting('prueba.pulido')::uuid) = 1,
  'Diseño recibe un solo aviso de que Pulido terminó, aunque se corrigió el reporte');
select test.afirmar((pg_temp.etapa('pulido')).inicio_real = pg_temp.dia(-2) and (pg_temp.etapa('pulido')).fin_real = pg_temp.dia(-1),
  'la corrección deja el inicio marcado a mano y el mismo fin');

rollback;
