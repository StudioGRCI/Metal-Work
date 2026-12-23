-- Quien pasa del taller a la oficina cobra cada día una sola vez (migraciones
-- 20270107120000 y 20270107140000). Antes la planilla diaria y el pago de la oficina
-- no se miraban, y pagaban los mismos días por los dos lados:
--   1. Al pasar a la oficina, la planilla le sigue pagando su última semana de taller,
--      con su domingo, y nada más allá.
--   2. Lo que cubre un pago de la oficina sale de la planilla, menos las extras.
--   3. El pago de la oficina no acepta días que ya están en una planilla vigente, y
--      los acepta si esa planilla se anula.
-- Los reportes se ponen a mano, ya validados, como en el 673. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000674', 'PRUEBAS DE TALLER A OFICINA S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA674', 'Taller prueba 674') on conflict (codigo) do nothing;
select test.crear_usuario('Rosa', 'Humanos', 'rrhh674@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA674')) as rrhh_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'sup.mtz674@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA674')) as sup_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.sup', :'sup_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['ivan', 'julia', 'kike', 'pd1', 'of1', 'of2', 'of3']) k;
update public.empresa set dias_laborables = '{1,2,3,4,5,6}';
delete from public.dias_de_taller_anteriores;
update public.feriados set laborable = true where fecha between date '2026-10-25' and date '2026-12-20';

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
-- Lo que la planilla le tiene por pagar: «9-14 ORDINARIAS 48 · 15-15 DESCANSO 8».
create or replace function pg_temp.pendiente(p text) returns text language sql as $$
  select coalesce(string_agg(format('%s-%s %s %s', x.de, x.a, x.concepto, trim_scale(x.horas)), ' · ' order by x.concepto desc), 'nada')
    from (select e.concepto, min(extract(day from e.fecha)) as de, max(extract(day from e.fecha)) as a, sum(e.horas) as horas
            from public.planilla_diaria_por_enviar() e where e.trabajador_id = pg_temp.id(p) group by e.concepto) x $$;
create or replace function pg_temp.pagar(p text, p_clave text, p_desde date, p_hasta date) returns text language sql as $$
  select format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 1200, 0, null)', pg_temp.id(p_clave), pg_temp.id(p), p_desde, p_hasta) $$;

-- ------------------------------------------------- Tres personas del taller
do $$
declare v uuid; k text; n integer := 0;
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  foreach k in array array['ivan', 'julia', 'kike'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 674', '7067400' || n, 'Soldador',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000674-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
  end loop;
  reset role;
end $$;
set local session_replication_role = replica;
insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
select md5('674' || d::date)::uuid, d::date, 'PLANTA', 'Trabajo de la prueba 674', 'Trabajo del día, para la prueba.', pg_temp.id('sup'),
       pg_temp.id('sup'), now(), pg_temp.id('rrhh'), now()
  from generate_series(date '2026-11-02', date '2026-11-30', interval '1 day') d;
-- Iván, hasta el sábado 14; Julia, hasta el miércoles 18; Kike, hasta el sábado 14, con dos horas extras el viernes 13.
insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
select md5('674' || d::date)::uuid, pg_temp.id(q.k), initcap(q.k), d::date, case when q.k = 'kike' and d::date = '2026-11-13' then 10 else 8 end
  from (values ('ivan', date '2026-11-14'), ('julia', date '2026-11-18'), ('kike', date '2026-11-14')) q(k, hasta),
       generate_series(date '2026-11-02', q.hasta, interval '1 day') d
 where public.es_laborable(d::date);
set local session_replication_role = origin;

do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform test.afirmar(pg_temp.pendiente('ivan') = '2-14 ORDINARIAS 96 · 8-15 DESCANSO 16', format('del taller: sus horas y sus domingos (da %s)', pg_temp.pendiente('ivan')));
  perform test.afirmar(pg_temp.pendiente('julia') = '2-18 ORDINARIAS 120 · 8-22 DESCANSO 24', format('Julia fue esa semana: también el domingo 22 (da %s)', pg_temp.pendiente('julia')));
  perform public.rrhh_decidir_horas_extras(gen_random_uuid(), pg_temp.id('kike'), date '2026-11-13', 'PAGAR');

  -- A cuántos de la oficina les faltan días de noviembre, antes de que lleguen ellos.
  reset role;
  perform set_config('prueba.sin_pago', (select o.sin_pago::text from public.sueldos_oficina_del_mes(date '2026-11-01') o), true);
  set local role authenticated;

  -- 1. Pasan a la oficina antes de enviar la planilla.
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id(k), 'ADMINISTRATIVA') from unnest(array['ivan', 'julia', 'kike']) k;
  perform test.afirmar(pg_temp.pendiente('ivan') = '2-14 ORDINARIAS 96 · 8-15 DESCANSO 16',
    format('pasar a la oficina no le quita los domingos de sus semanas de taller (da %s)', pg_temp.pendiente('ivan')));
  perform test.afirmar(pg_temp.pendiente('julia') = '2-18 ORDINARIAS 120 · 8-15 DESCANSO 16',
    format('quien se fue un miércoles cobra hasta ese miércoles: el domingo 22 ya es de la oficina (da %s)', pg_temp.pendiente('julia')));

  perform test.afirmar((select format('%s al %s, %s', y.desde, y.hasta, y.por_enviar) from public.rrhh_dias_en_planilla_diaria() y where y.trabajador_id = pg_temp.id('julia'))
                       = '2026-11-01 al 2026-11-18, t', 'Pagos de la oficina sabe hasta qué día le paga la planilla que todavía no sale');

  -- 2. El pago de la oficina de Kike cubre el mes entero: la planilla solo le paga las extras.
  execute pg_temp.pagar('kike', 'of1', '2026-11-01', '2026-11-30');
  perform test.afirmar(pg_temp.pendiente('kike') = '13-13 EXTRAS 2', format('lo que cubre el pago de la oficina sale de la planilla, menos las extras (da %s)', pg_temp.pendiente('kike')));

  -- 3. La planilla de Iván y Julia sale; el pago de la oficina no puede cruzarla.
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  perform test.debe_fallar(pg_temp.pagar('ivan', 'of2', '2026-11-01', '2026-11-30'), 'el mes entero cruza la planilla', 'ya cobra días del 02/11/2026 al 15/11/2026 en la planilla diaria');
  perform test.debe_fallar(pg_temp.pagar('ivan', 'of2', '2026-11-15', '2026-11-30'), 'el domingo que pagó la planilla también cuenta', 'ya cobra el 15/11/2026 en la planilla diaria');
  execute pg_temp.pagar('ivan', 'of2', '2026-11-16', '2026-11-30');
  execute pg_temp.pagar('julia', 'of3', '2026-11-19', '2026-11-30');
  perform test.afirmar((select count(*) from public.oficina_pagos o where o.id in (pg_temp.id('of2'), pg_temp.id('of3'))) = 2, 'desde el día siguiente a su último día de taller, el pago entra');
  perform test.afirmar(pg_temp.pendiente('ivan') = 'nada' and pg_temp.pendiente('julia') = 'nada', 'y a la planilla no le queda nada suyo');
  reset role;
  perform test.afirmar((select o.sin_pago from public.sueldos_oficina_del_mes(date '2026-11-01') o) = current_setting('prueba.sin_pago')::int,
    'los días que pagó la planilla no le faltan a la oficina: el sueldo de noviembre está completo');
  set local role authenticated;

  -- Anulada la planilla, esos días vuelven a esperar y la oficina puede cubrirlos.
  perform public.anular_planilla_diaria(pg_temp.id('pd1'), 'Se armó antes de tiempo, para la prueba.');
  perform test.afirmar(pg_temp.pendiente('ivan') = '2-14 ORDINARIAS 96 · 8-15 DESCANSO 16', format('anulada, vuelve lo de Iván (da %s)', pg_temp.pendiente('ivan')));
  reset role;
  perform test.afirmar((select o.sin_pago from public.sueldos_oficina_del_mes(date '2026-11-01') o) = current_setting('prueba.sin_pago')::int + 2,
    'y sin planilla a Iván y a Julia les faltan esos días otra vez');
  set local role authenticated;
  execute format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 1200, 0, null)', gen_random_uuid(), pg_temp.id('ivan'), '2026-11-01', '2026-11-15');
  perform test.afirmar(pg_temp.pendiente('ivan') = 'nada', 'y si la oficina paga esos días, la planilla ya no');
  reset role;
end $$;

\echo 674 de taller a oficina, cada día se paga una vez: ok
rollback;
