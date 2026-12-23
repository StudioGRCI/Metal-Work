-- Cambiar los días de taller rige desde hoy: las fechas pasadas se siguen juzgando
-- con los de antes (migración 20270107135000). Sin eso, quitar el sábado volvía
-- descanso los sábados ya pagados como trabajados y la planilla los pagaba otra vez.
--   1. Quien cambia es la configuración; lo de antes queda anotado hasta ayer.
--   2. Un mes ya pagado no vuelve a deber nada, y uno por enviar no cambia.
--   3. Un feriado declarado tarde suma ese día y nada más.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000675', 'PRUEBAS DE CALENDARIO S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA675', 'Taller prueba 675') on conflict (codigo) do nothing;
select test.crear_usuario('Aldo', 'Sistemas', 'admin675@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA675')) as admin_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh675@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA675')) as rrhh_id \gset
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['ana', 'pd1']) k;
update public.empresa set dias_laborables = '{1,2,3,4,5,6}';
delete from public.dias_de_taller_anteriores;
update public.feriados set laborable = true where fecha between date '2026-01-25' and date '2026-11-30';

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.horas(p_mes date) returns numeric language sql as $$
  select coalesce(sum(e.horas), 0) from public.planilla_diaria_por_enviar() e where e.trabajador_id = pg_temp.id('ana') and date_trunc('month', e.fecha) = p_mes $$;

do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform public.rrhh_guardar_trabajador(pg_temp.id('ana'), 'Ana', 'Prueba 675', '70675001', 'Soldador', (select id from public.areas where codigo = 'MTZ'),
                                         '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000675-0-01', null);
  perform public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('ana'), 2400);
  reset role;
end $$;
-- Ana va todos los días de taller de febrero, con la semana que lo toca, y de octubre.
set local session_replication_role = replica;
insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
select md5('675' || d::date)::uuid, d::date, 'PLANTA', 'Trabajo de la prueba 675', 'Trabajo del día, para la prueba.', pg_temp.id('rrhh'),
       pg_temp.id('rrhh'), now(), pg_temp.id('rrhh'), now()
  from generate_series(date '2026-01-26', date '2026-10-31', interval '1 day') d
 where extract(month from d) in (1, 2, 10) and public.es_laborable(d::date);
insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
select r.id, pg_temp.id('ana'), 'Ana Prueba 675', r.fecha, 8 from public.reportes_diarios r where r.asunto = 'Trabajo de la prueba 675';
set local session_replication_role = origin;

do $$
declare
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_sabado date := v_hoy + 13 - extract(isodow from v_hoy)::int;
begin
  delete from public.feriados where fecha = v_sabado;
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('2026-02-01') = 240 and pg_temp.horas('2026-10-01') = 240, 'los dos meses, completos');
  perform test.debe_fallar('insert into public.dias_de_taller_anteriores (hasta, dias) values (current_date, ''{1}'')', 'lo de antes lo anota el sistema', 'permission denied');
  perform test.afirmar((select count(*) from public.dias_de_taller_anteriores) = 0, 'y RR. HH. no lo lee: es de la configuración');
  reset role;

  -- 1. El administrador quita el sábado, como la pantalla.
  perform test.como_usuario(pg_temp.id('admin'));
  set local role authenticated;
  update public.empresa set dias_laborables = '{1,2,3,4,5}';
  update public.empresa set dias_laborables = '{1,2,3,4}';
  update public.empresa set dias_laborables = '{1,2,3,4,5}';
  perform test.afirmar((select array_agg(a.hasta || ' ' || a.dias::text) from public.dias_de_taller_anteriores a) = array[(v_hoy - 1) || ' {1,2,3,4,5,6}'],
    'queda lo que rigió hasta ayer, una vez, aunque se cambie varias veces en el día');
  perform test.afirmar(public.es_laborable(date '2026-10-31') and not public.es_laborable(date '2026-10-25'), 'un sábado pasado sigue siendo de taller');
  perform test.afirmar(not public.es_laborable(v_sabado), 'y los que vienen ya no');
  reset role;

  -- 2. Lo que espera no cambia; lo pagado no vuelve.
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('2026-02-01') = 240 and pg_temp.horas('2026-10-01') = 240,
    format('lo que está por enviar no cambia (da %s y %s)', pg_temp.horas('2026-02-01'), pg_temp.horas('2026-10-01')));
  perform test.afirmar(
    (select array_agg(x.fecha || case when x.feriado then ' feriado' else '' end order by x.fecha) from public.dias_sin_taller(date '2026-12-05', date '2026-12-08') x)
      = array['2026-12-06', '2026-12-08 feriado']
    and exists (select 1 from public.dias_sin_taller(v_sabado, v_sabado) x where not x.feriado),
    'RR. HH. lee por qué cada día no tuvo taller: el sábado que viene no es feriado, y el de antes sí era de taller');
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  perform test.afirmar(pg_temp.horas('2026-02-01') = 0 and pg_temp.horas('2026-10-01') = 0, 'y lo pagado no vuelve a salir');
  reset role;

  -- 3. Feriados declarados después de pagar: en febrero, en octubre y el último día de febrero.
  insert into public.feriados (fecha, nombre, laborable) values
    (date '2026-02-26', 'Feriado tardío', false), (date '2026-02-28', 'Feriado tardío', false), (date '2026-10-30', 'Feriado tardío', false)
  on conflict (fecha) do update set laborable = false;
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('2026-02-01') = 16 and pg_temp.horas('2026-10-01') = 8,
    format('cada feriado declarado tarde suma sus 8 horas y nada más (da %s y %s)', pg_temp.horas('2026-02-01'), pg_temp.horas('2026-10-01')));
  reset role;
end $$;

\echo 675 los días de taller rigen desde que se cambian: ok
rollback;
