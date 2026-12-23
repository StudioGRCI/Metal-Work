-- La planilla diaria paga el mes completo, con sus domingos y feriados (migración
-- 20270107140000; decisión 15 de la supervisión del 23/12/2026). Antes quien no
-- faltaba ningún día cobraba entre el 80 y el 87 % de su remuneración, porque
-- nadie reporta horas el domingo. Con meses ya pasados, de 28, 30 y 31 días:
--   1. Con sus días de taller completos, cada mes da 240 horas justas.
--   2. Una falta resta su día. Quien no fue ningún día de la semana no cobra el
--      descanso de esa semana.
--   3. El domingo trabajado se paga aparte, a la hora ordinaria y sin recargo, y la
--      pantalla sabe cuál es.
--   4. Entre su ingreso y su baja; tampoco lo que ya paga un recibo por honorarios
--      o un pago de la oficina.
--   5. Quien entra o se va a mitad de mes cobra sus días de calendario, cualquiera
--      sea el día; una semana de cierre se paga; faltar cuesta igual en toda semana. Y
--      a quien un recibo le pagó una quincena, la planilla le completa el mes de 30 días.
--   6. RR. HH. manda la planilla: cobra su remuneración entera, una sola vez;
--      anulada, el descanso vuelve a esperar. Al costo de los códigos no va.
-- Los reportes se ponen a mano, ya validados: el supervisor solo registra los de
-- los últimos días y aquí hacen falta meses enteros. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000673', 'PRUEBAS MES COMPLETO S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA673', 'Taller prueba 673') on conflict (codigo) do nothing;
select test.crear_usuario('Rosa', 'Humanos', 'rrhh673@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA673')) as rrhh_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'sup.mtz673@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA673')) as sup_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.sup', :'sup_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true)
  from unnest(array['ana', 'beto', 'caro', 'dora', 'elsa', 'fito', 'hugo', 'ivo', 'gina', 'pd1', 'pd2']) k;
-- El calendario de la prueba no depende del de la empresa: de lunes a sábado, con
-- un feriado entre semana y otro en domingo.
update public.empresa set dias_laborables = '{1,2,3,4,5,6}';
delete from public.dias_de_taller_anteriores;
update public.feriados set laborable = true where fecha between date '2025-12-01' and date '2026-12-20';
insert into public.feriados (fecha, nombre, laborable)
values (date '2026-10-08', 'Feriado de la prueba', false), (date '2026-11-01', 'Feriado en domingo', false)
on conflict (fecha) do update set laborable = false;

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(pg_temp.id(p_clave));
end $$;
-- Un reporte ya validado, con las horas de una persona ese día.
create or replace function pg_temp.trabajo(p text, p_dia date, p_horas numeric default 8) returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por,
                                       visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
  values (v, p_dia, 'PLANTA', 'Trabajo de la prueba 673', 'Trabajo del día, para la prueba.', pg_temp.id('sup'),
          pg_temp.id('sup'), now(), pg_temp.id('rrhh'), now());
  insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
  values (v, pg_temp.id(p), p, p_dia, p_horas);
end $$;
-- Todos sus días de taller entre dos fechas.
create or replace function pg_temp.trabajo_de(p text, p_desde date, p_hasta date) returns void language sql as $$
  select pg_temp.trabajo(p, d::date) from generate_series(p_desde, p_hasta, interval '1 day') d where public.es_laborable(d::date) $$;
-- Lo que está por enviar de una persona en un mes: todo, o solo un concepto.
create or replace function pg_temp.horas(p text, p_mes date, p_concepto text default null) returns numeric language sql as $$
  select coalesce(sum(e.horas), 0) from public.planilla_diaria_por_enviar() e
   where e.trabajador_id = pg_temp.id(p) and date_trunc('month', e.fecha) = p_mes and (p_concepto is null or e.concepto = p_concepto) $$;

-- ------------------------------------------------- RR. HH. registra a la gente
do $$
declare v uuid; k text; n integer := 0;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  foreach k in array array['ana', 'beto', 'caro', 'dora', 'elsa', 'fito', 'hugo', 'ivo', 'gina'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 673', '7067300' || n, 'Soldador',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000673-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
  end loop;
  reset role;
end $$;

set local session_replication_role = replica;
-- Ana no falta: febrero (28 días), octubre (31) y noviembre (30), con las semanas que los tocan.
select pg_temp.trabajo_de('ana', date '2026-01-26', date '2026-02-28');
select pg_temp.trabajo_de('ana', date '2026-09-28', date '2026-12-05');
-- Beto falta el martes 10 y toda la semana del 16 al 22 de noviembre.
select pg_temp.trabajo_de('beto', date '2026-10-26', date '2026-11-09');
select pg_temp.trabajo_de('beto', date '2026-11-11', date '2026-11-15');
select pg_temp.trabajo_de('beto', date '2026-11-23', date '2026-12-05');
-- Caro trabaja además el domingo 8; y el domingo 22, sin haber ido esa semana.
select pg_temp.trabajo_de('caro', date '2026-11-02', date '2026-11-14');
select pg_temp.trabajo('caro', date '2026-11-08');
select pg_temp.trabajo('caro', date '2026-11-22');
-- Dora entró el viernes 9 de octubre (el jueves 8 fue feriado) y se fue el sábado 24; el periodo de antes, en setiembre.
select pg_temp.trabajo_de('dora', date '2026-09-14', date '2026-09-26');
select pg_temp.trabajo_de('dora', date '2026-10-09', date '2026-10-24');
update public.trabajadores set fecha_ingreso = date '2026-10-09', fecha_baja = date '2026-10-24', activo = false where id = pg_temp.id('dora');
insert into public.trabajador_periodos (trabajador_id, ingreso, baja, registrado_por)
values (pg_temp.id('dora'), date '2026-09-14', date '2026-09-22', pg_temp.id('rrhh'));
-- Elsa cobra la primera mitad de noviembre con un recibo; Fito, ese mismo tramo, con un pago de la oficina.
select pg_temp.trabajo_de(k, date '2026-11-02', date '2026-11-28') from unnest(array['elsa', 'fito', 'hugo']) k;
insert into public.rxh_personal (trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, monto_fijo, monto_bruto,
                                 archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
values (pg_temp.id('elsa'), 'Elsa Prueba 673', '10700006731', 'E001-673', date '2026-11-15', date '2026-11-01', date '2026-11-15', 1200, 1200,
        'prueba/673.pdf', 'application/pdf', 1000, pg_temp.id('rrhh'));
insert into public.oficina_pagos (trabajador_id, desde, hasta, monto, registrado_por)
values (pg_temp.id('fito'), date '2026-11-01', date '2026-11-15', 1200, pg_temp.id('rrhh'));
-- Hugo emite recibo por honorarios.
insert into public.trabajador_rxh (trabajador_id, ruc, monto_fijo, actualizado_por) values (pg_temp.id('hugo'), '10700006740', 2400, pg_temp.id('rrhh'));
set local session_replication_role = origin;

do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  -- 1. El mes completo: 24, 26 y 25 días de taller, y siempre 240 horas.
  perform test.afirmar(pg_temp.horas('ana', '2026-02-01', 'ORDINARIAS') = 192 and pg_temp.horas('ana', '2026-02-01') = 240,
    format('febrero, de 28 días: 192 h de taller y 240 en total (da %s)', pg_temp.horas('ana', '2026-02-01')));
  perform test.afirmar(pg_temp.horas('ana', '2026-10-01', 'ORDINARIAS') = 208 and pg_temp.horas('ana', '2026-10-01') = 240,
    format('octubre, de 31 días y con un feriado: 208 h de taller y 240 en total (da %s)', pg_temp.horas('ana', '2026-10-01')));
  perform test.afirmar(pg_temp.horas('ana', '2026-11-01', 'ORDINARIAS') = 200 and pg_temp.horas('ana', '2026-11-01') = 240,
    format('noviembre, de 30 días: 200 h de taller y 240 en total (da %s)', pg_temp.horas('ana', '2026-11-01')));
  perform test.afirmar((select array_agg(e.horas order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('ana') and e.concepto = 'DESCANSO' and e.fecha between '2026-02-01' and '2026-02-28')
                       = array[8, 8, 8, 8, 16]::numeric[], 'en febrero, cada domingo paga sus 8 horas y el último día completa los 30');
  perform test.afirmar((select e.dia_de_descanso from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('ana') and e.concepto = 'DESCANSO' and e.fecha = '2026-02-28') = false,
    'y se sabe que ese día, sábado, no era de descanso');
  perform test.afirmar((select array_agg(e.fecha order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('ana') and e.concepto = 'DESCANSO' and e.fecha between '2026-10-01' and '2026-10-31')
                       = array['2026-10-04', '2026-10-08', '2026-10-11', '2026-10-18']::date[],
    'en octubre entran los domingos y el feriado, y el último domingo no suma: el mes ya tiene sus 30 días');
  perform test.afirmar(not exists (select 1 from public.planilla_diaria_por_enviar() e where e.fecha > (now() at time zone 'America/Lima')::date),
    'ningún descanso que todavía no llega');

  -- 2. Las faltas. Beto tiene 25 − 1 − 6 días de taller y 4 de los 5 domingos.
  perform test.afirmar(pg_temp.horas('beto', '2026-11-01', 'ORDINARIAS') = 144 and pg_temp.horas('beto', '2026-11-01', 'DESCANSO') = 32,
    format('una falta resta su día, y la semana entera sin ir, también su domingo (da %s y %s)',
           pg_temp.horas('beto', '2026-11-01', 'ORDINARIAS'), pg_temp.horas('beto', '2026-11-01', 'DESCANSO')));

  -- 3. El domingo trabajado.
  perform test.afirmar((select array_agg(e.concepto || ' ' || trim_scale(e.horas) || ' ' || e.dia_de_descanso order by e.concepto) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('caro') and e.fecha = '2026-11-08') = array['DESCANSO 8 true', 'ORDINARIAS 8 true'],
    'el domingo trabajado se paga aparte del descanso, y se sabe que era domingo');
  perform test.afirmar((select array_agg(e.concepto) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('caro') and e.fecha = '2026-11-22') = array['ORDINARIAS'],
    'quien solo fue el domingo cobra lo que trabajó, sin el descanso');
  perform test.afirmar((select bool_and(not e.dia_de_descanso) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('caro') and extract(isodow from e.fecha) < 7), 'los demás días son de taller');

  -- 4. Quién y cuándo.
  perform test.afirmar((select array_agg(e.fecha order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('dora') and e.concepto = 'DESCANSO') = array['2026-09-20', '2026-10-11', '2026-10-18']::date[],
    'el descanso va entre su ingreso y su baja, también en un periodo anterior: ni el feriado de antes de entrar ni el domingo después de irse');
  perform test.afirmar(pg_temp.horas('elsa', '2026-11-01') = 96 + 16, format('lo que paga un recibo no lo paga la planilla, tampoco el domingo (da %s)', pg_temp.horas('elsa', '2026-11-01')));
  perform test.afirmar((select min(e.fecha) from public.planilla_diaria_por_enviar() e where e.trabajador_id = pg_temp.id('fito') and e.concepto = 'DESCANSO') = '2026-11-22',
    'ni el domingo que ya cubre un pago de la oficina');
  perform test.afirmar(pg_temp.horas('hugo', '2026-11-01') = 0, 'y a quien cobra con recibo, su recibo');
  perform test.debe_fallar('select * from public.descansos_sin_pagar()', 'la cuenta de los descansos es de la base', 'permission denied');
  reset role;
  perform pg_temp.como('sup');
  set local role authenticated;
  perform test.debe_fallar('select * from public.planilla_diaria_por_enviar()', 'Supervisión no ve lo que se paga', 'planilla_diaria.preparar');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.planilla_diaria_por_enviar()', 'execute'), 'sin sesión no se ejecuta');
end $$;

-- ------------------------------------------------- 5. Entradas, salidas, cierres y semanas sin ir
-- Una persona por cada día de entrada y otra por cada día de salida de febrero,
-- octubre y noviembre, sin ninguna falta entre sus fechas; y otra por cada semana
-- entera que se puede faltar. Mayo termina en domingo. Lo esperado se cuenta aparte: 8 horas por cada día de
-- calendario, y 240 a quien estuvo todo el mes.
savepoint fechas;
set local session_replication_role = replica;
create temporary table quien (id uuid primary key default gen_random_uuid(), mes date, ingreso date, baja date, falta date, recibo_de date, recibo_a date, esperado numeric) on commit drop;
insert into quien (mes, ingreso, baja)
select m, d::date, null from unnest(array['2026-02-01', '2026-05-01', '2026-10-01', '2026-11-01']::date[]) m, generate_series(m, m + interval '1 month - 1 day', interval '1 day') d
union all
select m, date '2025-01-01', d::date from unnest(array['2026-02-01', '2026-05-01', '2026-10-01', '2026-11-01']::date[]) m, generate_series(m, m + interval '1 month - 1 day', interval '1 day') d;
-- Las semanas de lunes a domingo que caen enteras en el mes.
insert into quien (mes, ingreso, falta)
select m, date '2025-01-01', d::date from unnest(array['2026-02-01', '2026-11-01']::date[]) m, generate_series(m, m + interval '1 month - 7 days', interval '1 day') d
 where extract(isodow from d) = 1;
-- Una quincena, la primera o la segunda, la paga un recibo.
insert into quien (mes, ingreso, recibo_de, recibo_a)
select m, date '2025-01-01', q.de, q.a from unnest(array['2026-02-01', '2026-05-01', '2026-10-01', '2026-11-01']::date[]) m,
       lateral (values (m, m + 14), (m + 15, (m + interval '1 month - 1 day')::date)) q(de, a);
update quien set esperado = case
  -- Lo que al mes de 30 días le falta fuera de los días del recibo.
  when recibo_de = mes then 240 - 15 * 8
  -- La segunda quincena del recibo cierra el mes: a la planilla le quedan los 15 primeros días.
  when recibo_de is not null then 15 * 8
  when ingreso <= mes and coalesce(baja, 'infinity') >= mes + interval '1 month - 1 day'
       then 240 - case when falta is null then 0 else 56 end
  else 8 * (least(coalesce(baja, 'infinity'), (mes + interval '1 month - 1 day')::date) - greatest(ingreso, mes) + 1) end;
insert into public.trabajadores (id, nombres, apellidos, dni, planilla, fecha_ingreso, fecha_baja, activo, area_id)
select q.id, 'Prueba', 'Fechas 673', '7' || lpad(row_number() over ()::text, 7, '0'), 'TALLER', q.ingreso, q.baja, q.baja is null, (select id from public.areas where codigo = 'MTZ')
  from quien q;
insert into public.trabajador_remuneraciones (trabajador_id, remuneracion_mensual) select id, 2400 from quien;
insert into public.rxh_personal (trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, monto_fijo, monto_bruto,
                                 archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
select q.id, 'Fechas 673', '10700006731', 'E001-' || row_number() over (order by q.mes, q.recibo_de), q.recibo_a, q.recibo_de, q.recibo_a, 1200, 1200,
       'prueba/673-' || q.id || '.pdf', 'application/pdf', 1000, pg_temp.id('rrhh')
  from quien q where q.recibo_de is not null;
insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
select md5('673' || d::date)::uuid, d::date, 'PLANTA', 'Fechas de la prueba 673', 'Trabajo del día, para la prueba.', pg_temp.id('sup'),
       pg_temp.id('sup'), now(), pg_temp.id('rrhh'), now()
  from generate_series(date '2026-01-26', date '2026-12-05', interval '1 day') d;
insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
select md5('673' || d::date)::uuid, q.id, 'Prueba', d::date, 8
  from quien q, generate_series(q.mes - 6, q.mes + interval '1 month 5 days', interval '1 day') d
 where public.es_laborable(d::date) and d::date between q.ingreso and coalesce(q.baja, 'infinity')
   and (q.falta is null or d::date not between q.falta and q.falta + 6);
set local session_replication_role = origin;

do $$
declare v_mal text;
begin
  select string_agg(format('%s, %s al %s%s: %s h y debían ser %s', q.mes, q.ingreso, coalesce(q.baja::text, 'hoy'), coalesce(', faltó la semana del ' || q.falta, '') || coalesce(', recibo desde el ' || q.recibo_de, ''), q.da, q.esperado), '; ')
    into v_mal
    from (select q.*, coalesce((select sum(p.horas) from public.planilla_diaria_pendiente() p
                                 where p.trabajador_id = q.id and date_trunc('month', p.fecha) = q.mes), 0) as da from quien q) q
   where q.da <> q.esperado;
  perform test.afirmar(v_mal is null, format('quien entra o se va a mitad de mes cobra sus días, y la semana que falta cuesta 56 horas cualquiera sea; con una quincena en un recibo, la otra (%s)', coalesce(v_mal, 'bien')));
end $$;
rollback to savepoint fechas;

-- Un cierre de lunes a sábado: esa semana no tuvo día al que ir, y quien no faltó cobra su mes entero.
savepoint cierre;
set local session_replication_role = replica;
delete from public.reporte_diario_personal where trabajador_id = pg_temp.id('ana') and fecha between '2026-11-16' and '2026-11-21';
set local session_replication_role = origin;
do $$
begin
  insert into public.feriados (fecha, nombre, laborable)
  select d::date, 'Cierre de la prueba', false from generate_series(date '2026-11-16', date '2026-11-21', interval '1 day') d
  on conflict (fecha) do update set laborable = false;
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('ana', '2026-11-01') = 240, format('una semana entera de cierre no le quita nada a quien fue los demás días (da %s)', pg_temp.horas('ana', '2026-11-01')));
  reset role;
end $$;
rollback to savepoint cierre;

-- El cierre de fin de año cae en dos meses: el que no tiene ningún día trabajado también se paga.
savepoint fin_de_ano;
insert into public.feriados (fecha, nombre, laborable)
select d::date, 'Cierre de la prueba', false from generate_series(date '2025-12-29', date '2026-01-03', interval '1 day') d
union all
select d::date, 'Cierre de la prueba', false from generate_series(date '2026-11-30', date '2026-12-05', interval '1 day') d
on conflict (fecha) do update set laborable = false;
set local session_replication_role = replica;
-- Ivo fue del taller hasta el cierre; el lunes 5 de enero empezó en la oficina.
select pg_temp.trabajo_de('ivo', date '2025-11-24', date '2025-12-27');
update public.trabajadores set planilla = 'ADMINISTRATIVA' where id = pg_temp.id('ivo');
-- Gina entró el lunes 30 de noviembre, el primer día de otro cierre, y fue desde el lunes 7.
update public.trabajadores set fecha_ingreso = date '2026-11-30' where id = pg_temp.id('gina');
select pg_temp.trabajo_de('gina', date '2026-12-07', date '2026-12-12');
set local session_replication_role = origin;
do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('ivo', '2025-12-01') = 240, format('diciembre, completo (da %s)', pg_temp.horas('ivo', '2025-12-01')));
  perform test.afirmar(pg_temp.horas('ivo', '2026-01-01') = 32,
    format('y del cierre, sus cuatro días de enero, hasta la víspera de empezar en la oficina (da %s)', pg_temp.horas('ivo', '2026-01-01')));
  perform test.afirmar(pg_temp.horas('gina', '2026-11-01') = 8, format('quien entra con el taller cerrado cobra desde ese día (da %s)', pg_temp.horas('gina', '2026-11-01')));
  reset role;
end $$;
rollback to savepoint fin_de_ano;

-- ------------------------------------------------- 6. La planilla
do $$
declare v_p public.planilla_diaria_personas%rowtype;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  select * into v_p from public.planilla_diaria_personas where planilla_id = pg_temp.id('pd1') and trabajador_id = pg_temp.id('ana');
  perform test.afirmar(v_p.monto_descanso = v_p.horas_descanso * 10 and v_p.horas_descanso > 0 and v_p.total = v_p.monto_ordinarias + v_p.monto_descanso,
    format('la planilla lleva el descanso en su renglón (salió %s)', to_jsonb(v_p)));
  perform test.afirmar((select array_agg(m.monto order by m.mes) from (
                          select date_trunc('month', d.fecha) as mes, sum(d.monto) as monto from public.planilla_diaria_detalle d
                           where d.persona_id = v_p.id and (d.fecha between '2026-02-01' and '2026-02-28' or d.fecha between '2026-10-01' and '2026-11-30')
                           group by 1) m) = array[2400, 2400, 2400]::numeric[],
    'quien no faltó cobra su remuneración entera, tenga el mes 28, 30 o 31 días');
  perform test.afirmar((select p.total = (select sum(x.total) from public.planilla_diaria_personas x where x.planilla_id = p.id)
                          from public.planillas_diarias p where p.id = pg_temp.id('pd1')), 'y el total de la planilla lo suma');
  perform test.afirmar(pg_temp.horas('ana', '2026-11-01') = 0, 'lo enviado no vuelve a salir');
  perform test.debe_fallar(format('select public.enviar_planilla_diaria(%L)', pg_temp.id('pd2')), 'ni entra a otra planilla', 'No hay horas validadas por pagar');
  perform public.anular_planilla_diaria(pg_temp.id('pd1'), 'Se armó antes de tiempo, para la prueba.');
  perform test.afirmar(pg_temp.horas('ana', '2026-11-01') = 240, 'anulada la planilla, el descanso vuelve a esperar con lo demás');
  reset role;
  perform test.afirmar(not exists (select 1 from public.codigo_interno_lineas_recargo(null) r where r.referencia_id = pg_temp.id('pd1')),
    'el descanso no va al costo de ningún código por su cuenta');
end $$;

\echo 673 la planilla diaria paga el mes completo: ok
rollback;
