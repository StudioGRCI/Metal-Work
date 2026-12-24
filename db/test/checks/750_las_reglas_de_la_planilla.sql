-- Las reglas de la planilla diaria se cambian desde su pantalla (migración
-- 20270126100000; StudioGRCI, 23/12/2026). El recargo del domingo o feriado
-- trabajado, el domingo de quien faltó y el mes de quien entra a mitad de mes
-- estaban escritos en la función.
--   1. Sin ninguna regla guardada, todo se paga como antes.
--   2. El domingo de quien faltó, en proporción a los días que fue; el feriado,
--      igual; el 1 de mayo, entero. Quien no faltó cobra su mes completo.
--   3. El mes de 30 días para quien entra a mitad de mes; quien se va cobra los días que estuvo.
--   4. Cada día se paga con la regla que regía ese día, y manda la última guardada.
--   5. El recargo entra a la planilla y al costo del código, una sola vez.
--   6. RR. HH. las guarda; Gerencia y Tesorería las ven; Supervisión no; el
--      administrador las mira y no las cambia. No rigen en días ya pagados.
-- Los reportes se ponen a mano, ya validados, en meses pasados. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000750', 'PRUEBAS REGLAS S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA750', 'Taller prueba 750') on conflict (codigo) do nothing;
select test.crear_usuario('Rosa', 'Humanos', 'rrhh750@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA750')) as rrhh_id \gset
select test.crear_usuario('Rita', 'Humanos', 'rrhh750b@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA750')) as rrhh2_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'sup750@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA750')) as sup_id \gset
select test.crear_usuario('Gema', 'Gerencia', 'ger750@demo.pe', 'GERENTE', (select id from public.sedes where codigo = 'QA750')) as gerente_id \gset
select test.crear_usuario('Tere', 'Tesorería', 'tes750@demo.pe', 'TESORERIA', (select id from public.sedes where codigo = 'QA750')) as tesoreria_id \gset
select test.crear_usuario('Abel', 'Admin', 'adm750@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA750')) as admin_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.rrhh2', :'rrhh2_id', true);
select set_config('prueba.sup', :'sup_id', true);
select set_config('prueba.gerente', :'gerente_id', true);
select set_config('prueba.tesoreria', :'tesoreria_id', true);
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true)
  from unnest(array['ana', 'beto', 'caro', 'dora', 'elsa', 'fito', 'pd1', 'pd2', 'r1', 'r2', 'r3', 'planilla']) k;
-- El calendario de la prueba no depende del de la empresa: de lunes a sábado, con
-- el jueves 8 de octubre y el viernes 1 de mayo feriados.
update public.empresa set dias_laborables = '{1,2,3,4,5,6}';
delete from public.dias_de_taller_anteriores;
update public.feriados set laborable = true where fecha between date '2025-12-01' and date '2026-12-20';
insert into public.feriados (fecha, nombre, laborable)
values (date '2026-10-08', 'Feriado de la prueba', false), (date '2026-05-01', 'Día del Trabajo', false)
on conflict (fecha) do update set laborable = false;

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(pg_temp.id(p_clave));
end $$;
-- Un reporte ya validado, con las horas de una persona ese día.
create or replace function pg_temp.trabajo(p text, p_dia date, p_horas numeric default 8, p_codigo text default 'PLANTA') returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por,
                                       visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
  values (v, p_dia, p_codigo, 'Trabajo de la prueba 750', 'Trabajo del día, para la prueba.', pg_temp.id('sup'),
          pg_temp.id('sup'), now(), pg_temp.id('rrhh'), now());
  insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
  values (v, pg_temp.id(p), p, p_dia, p_horas);
end $$;
create or replace function pg_temp.trabajo_de(p text, p_desde date, p_hasta date) returns void language sql as $$
  select pg_temp.trabajo(p, d::date) from generate_series(p_desde, p_hasta, interval '1 day') d where public.es_laborable(d::date) $$;
create or replace function pg_temp.horas(p text, p_desde date, p_hasta date, p_concepto text default null) returns numeric language sql as $$
  select coalesce(sum(e.horas), 0) from public.planilla_diaria_por_enviar() e
   where e.trabajador_id = pg_temp.id(p) and e.fecha between p_desde and p_hasta and (p_concepto is null or e.concepto = p_concepto) $$;
-- Una regla con su fecha, puesta a mano: la función no deja irse más de un año atrás.
create or replace function pg_temp.regla(p_desde date, p_recargo numeric, p_descanso text, p_mes text) returns void language sql as $$
  insert into public.planilla_diaria_reglas (rige_desde, recargo_descanso, descanso_con_faltas, mes_incompleto, registrado_por)
  values (p_desde, p_recargo, p_descanso, p_mes, pg_temp.id('rrhh')) $$;

-- ------------------------------------------------- RR. HH. registra a la gente
do $$
declare v uuid; k text; n integer := 0;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  foreach k in array array['ana', 'beto', 'caro', 'dora', 'elsa', 'fito'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 750', '7075000' || n, 'Soldador',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000750-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
  end loop;
  reset role;
end $$;

set local session_replication_role = replica;
-- Ana no falta nunca, ni en febrero ni de abril a noviembre.
select pg_temp.trabajo_de('ana', date '2026-01-26', date '2026-02-28');
select pg_temp.trabajo_de('ana', date '2026-04-27', date '2026-05-09');
select pg_temp.trabajo_de('ana', date '2026-09-28', date '2026-12-05');
-- Beto falta el martes 10 de noviembre; el 17 y el 18; toda la semana del 23; el miércoles 7 de
-- octubre, en la semana del feriado; y el jueves 30 de abril.
select pg_temp.trabajo(p => 'beto', p_dia => d::date) from generate_series(date '2026-10-05', date '2026-11-21', interval '1 day') d
 where public.es_laborable(d::date) and d::date not in ('2026-10-07', '2026-11-10', '2026-11-17', '2026-11-18');
select pg_temp.trabajo(p => 'beto', p_dia => d::date) from generate_series(date '2026-04-27', date '2026-05-02', interval '1 day') d
 where public.es_laborable(d::date) and d::date <> '2026-04-30';
-- Caro trabaja además el domingo 11 de octubre, el feriado del 8, y el domingo 8 de noviembre 10 horas, en un código.
select pg_temp.trabajo_de('caro', date '2026-10-05', date '2026-10-10');
select pg_temp.trabajo('caro', date '2026-10-11');
select pg_temp.trabajo_de('caro', date '2026-11-02', date '2026-11-07');
select pg_temp.trabajo('caro', date '2026-11-08', 6, 'CHK750_A');
select pg_temp.trabajo('caro', date '2026-11-08', 4, 'CHK750_B');
-- Dora entró el jueves 15 de octubre y sigue; Fito, el lunes 16 de febrero; Elsa se fue el jueves 15 de octubre.
select pg_temp.trabajo_de('dora', date '2026-10-15', date '2026-11-07');
update public.trabajadores set fecha_ingreso = date '2026-10-15' where id = pg_temp.id('dora');
select pg_temp.trabajo_de('fito', date '2026-02-16', date '2026-03-07');
update public.trabajadores set fecha_ingreso = date '2026-02-16' where id = pg_temp.id('fito');
select pg_temp.trabajo_de('elsa', date '2026-09-28', date '2026-10-15');
update public.trabajadores set fecha_baja = date '2026-10-15', activo = false where id = pg_temp.id('elsa');
set local session_replication_role = origin;

-- ------------------------------------------------- 1. Sin ninguna regla, como antes
do $$
begin
  perform test.afirmar((select (g.recargo_descanso, g.descanso_con_faltas, g.mes_incompleto) = (0::numeric, 'ENTERO'::text, 'CALENDARIO'::text)
                          from public.reglas_de_la_planilla('2026-11-08') g), 'sin ninguna guardada rigen las de siempre');
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('beto', '2026-11-09', '2026-11-22', 'DESCANSO') = 16, 'el domingo de quien faltó algún día se paga entero');
  perform test.afirmar(pg_temp.horas('dora', '2026-10-15', '2026-10-31') = 17 * 8, 'quien entra el 15 de octubre cobra sus 17 días');
  perform test.afirmar(pg_temp.horas('fito', '2026-02-16', '2026-02-28') = 13 * 8, 'y quien entra el 16 de febrero, sus 13');
  perform test.afirmar((select array_agg(d.recargo) from public.dias_sin_taller('2026-11-07', '2026-11-09') d) = array[0]::numeric[], 'el domingo trabajado va sin recargo');
  reset role;
end $$;

-- ------------------------------------------------- 2. El domingo de quien faltó, en proporción
savepoint proporcional;
do $$
begin
  perform pg_temp.regla('2026-01-01', 0, 'PROPORCIONAL', 'CALENDARIO');
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar((select array_agg(e.horas order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('beto') and e.concepto = 'DESCANSO' and e.fecha between '2026-11-02' and '2026-11-29')
                       = array[8, 6.67, 5.33]::numeric[], 'fue los 6 días: 8 h; fue 5: 6,67; fue 4: 5,33; no fue ninguno: nada');
  perform test.afirmar((select array_agg(e.horas order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('beto') and e.concepto = 'DESCANSO' and e.fecha between '2026-10-05' and '2026-10-11')
                       = array[6.4, 6.4]::numeric[], 'en la semana con feriado, el feriado y el domingo van por 4 de sus 5 días');
  perform test.afirmar((select array_agg(e.horas order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('beto') and e.concepto = 'DESCANSO' and e.fecha between '2026-04-27' and '2026-05-03')
                       = array[8, 6.4]::numeric[], 'el 1 de mayo se paga entero, y el domingo de esa semana, en proporción');
  perform test.afirmar(pg_temp.horas('ana', '2026-10-01', '2026-10-31') = 240 and pg_temp.horas('ana', '2026-11-01', '2026-11-30') = 240
                       and pg_temp.horas('ana', '2026-02-01', '2026-02-28') = 240, 'quien no faltó cobra su mes completo, tenga 28, 30 o 31 días');
  perform test.afirmar(pg_temp.horas('dora', '2026-10-15', '2026-10-31') = 17 * 8 and pg_temp.horas('elsa', '2026-10-01', '2026-10-15') = 15 * 8,
    'entrar o irse a media semana no es faltar');
  reset role;
end $$;
rollback to savepoint proporcional;

-- La semana en curso espera: su domingo o feriado sale entero cuando la semana termina, no de a pocos.
savepoint en_curso;
do $$
declare
  v_hoy   date := (now() at time zone 'America/Lima')::date;
  v_lunes date := (now() at time zone 'America/Lima')::date - extract(isodow from now() at time zone 'America/Lima')::int + 1;
begin
  perform pg_temp.regla('2026-01-01', 0, 'PROPORCIONAL', 'CALENDARIO');
  -- Hoy, feriado; ayer, o el sábado si hoy es lunes, trabajó.
  insert into public.feriados (fecha, nombre, laborable) values (v_hoy, 'Hoy, feriado', false) on conflict (fecha) do update set laborable = false;
  if extract(isodow from v_hoy) between 2 and 6 then
    update public.feriados set laborable = true where fecha = v_lunes;
    set local session_replication_role = replica;
    perform pg_temp.trabajo('ana', v_lunes);
    set local session_replication_role = origin;
    perform test.afirmar(not exists (select 1 from public.descansos_sin_pagar() d where d.trabajador_id = pg_temp.id('ana') and d.fecha = v_hoy),
      'con la semana a medias no se sabe a cuántos días irá: espera');
    delete from public.planilla_diaria_reglas;
    perform test.afirmar((select d.horas from public.descansos_sin_pagar() d where d.trabajador_id = pg_temp.id('ana') and d.fecha = v_hoy) = 8,
      'entero, no espera');
  end if;
end $$;
rollback to savepoint en_curso;

-- ------------------------------------------------- 3. El mes de 30 días
savepoint treinta;
do $$
begin
  perform pg_temp.regla('2026-01-01', 0, 'ENTERO', 'TREINTA');
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.horas('dora', '2026-10-15', '2026-10-31') = 16 * 8, 'quien entra el 15 de octubre cobra 16: el mes cuenta 30 y le faltan 14');
  perform test.afirmar(pg_temp.horas('dora', '2026-10-15', '2026-10-31', 'ORDINARIAS') = 15 * 8, 'sin quitarle ningún día trabajado: sale del último domingo');
  perform test.afirmar(pg_temp.horas('fito', '2026-02-16', '2026-02-28') = 15 * 8, 'y quien entra el 16 de febrero, 15');
  perform test.afirmar(pg_temp.horas('elsa', '2026-10-01', '2026-10-15') = 15 * 8, 'quien se va el 15 cobra 15, con las dos reglas');
  perform test.afirmar(pg_temp.horas('ana', '2026-10-01', '2026-10-31') = 240 and pg_temp.horas('ana', '2026-02-01', '2026-02-28') = 240,
    'y quien estuvo todo el mes, 30');
  reset role;
end $$;
rollback to savepoint treinta;

-- ------------------------------------------------- 4. Cada día con la suya
savepoint por_fecha;
do $$
begin
  perform pg_temp.regla('2026-10-20', 50, 'PROPORCIONAL', 'CALENDARIO');
  perform pg_temp.regla('2026-11-16', 100, 'ENTERO', 'CALENDARIO');
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar((select array_agg(e.horas order by e.fecha) from public.planilla_diaria_por_enviar() e
                         where e.trabajador_id = pg_temp.id('beto') and e.concepto = 'DESCANSO' and e.fecha in ('2026-10-11', '2026-11-15', '2026-11-22'))
                       = array[8, 6.67, 8]::numeric[], 'el de octubre, entero; el del 15 de noviembre, en proporción; el del 22, entero otra vez');
  perform test.afirmar((select array_agg(d.recargo order by d.fecha) from public.dias_sin_taller('2026-10-18', '2026-11-22') d where extract(day from d.fecha) in (18, 25, 22))
                       = array[0, 50, 100]::numeric[], 'y el recargo es el de su día');
  reset role;
  -- La última guardada manda desde su fecha: deja sin efecto las que venían después.
  perform pg_temp.regla('2026-11-01', 25, 'ENTERO', 'CALENDARIO');
  perform test.afirmar((select g.recargo_descanso from public.reglas_de_la_planilla('2026-11-22') g) = 25
                       and (select g.recargo_descanso from public.reglas_de_la_planilla('2026-10-25') g) = 50,
    'una regla guardada después, desde el 1 de noviembre, reemplaza a la del 16; octubre no cambia');
end $$;
rollback to savepoint por_fecha;

-- ------------------------------------------------- 5. La planilla paga el recargo
do $$
declare v_p public.planilla_diaria_personas%rowtype; v_x uuid; v_recargo numeric;
begin
  -- Octubre, sin recargo; desde el 1 de noviembre, 100 %.
  perform pg_temp.regla('2026-11-01', 100, 'ENTERO', 'CALENDARIO');
  perform pg_temp.como('rrhh');
  set local role authenticated;
  -- Las 2 horas que pasan de 8 ese domingo, a pagar.
  perform public.rrhh_decidir_horas_extras(gen_random_uuid(), pg_temp.id('caro'), '2026-11-08', 'PAGAR');
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  select * into v_p from public.planilla_diaria_personas where planilla_id = pg_temp.id('pd1') and trabajador_id = pg_temp.id('caro');
  perform test.afirmar((select array_agg(d.concepto || ' ' || trim_scale(d.recargo_descanso) || ' ' || trim_scale(d.recargo_tramo1) || ' ' || trim_scale(d.monto) order by d.concepto)
                          from public.planilla_diaria_detalle d where d.persona_id = v_p.id and d.fecha = '2026-11-08')
                       = array['DESCANSO 0 0 80', 'EXTRAS 0 100 40', 'ORDINARIAS 100 0 160'],
    format('el domingo de noviembre: el descanso, a S/ 10; las 8 h, a S/ 20; y las 2 que pasan de 8, con el mayor de los dos recargos (salió %s)',
           (select jsonb_agg(to_jsonb(d)) from public.planilla_diaria_detalle d where d.persona_id = v_p.id and d.fecha = '2026-11-08')));
  perform test.afirmar((select array_agg(trim_scale(d.recargo_descanso) || ' ' || trim_scale(d.monto) order by d.fecha)
                          from public.planilla_diaria_detalle d where d.persona_id = v_p.id and d.concepto = 'ORDINARIAS' and d.fecha in ('2026-10-11', '2026-11-07'))
                       = array['0 80', '0 80'], 'el domingo de octubre, sin recargo, como regía; y el sábado, día de taller, también');
  perform test.afirmar(v_p.total = (select sum(d.monto) from public.planilla_diaria_detalle d where d.persona_id = v_p.id)
                       and v_p.monto_ordinarias = (select sum(d.monto) from public.planilla_diaria_detalle d where d.persona_id = v_p.id and d.concepto = 'ORDINARIAS'),
    'y el total de la persona lo suma');
  reset role;

  -- El recargo, al costo de los dos códigos por sus horas, y una sola vez.
  perform test.afirmar((select array_agg(r.codigo || ' ' || r.concepto || ' ' || trim_scale(r.horas) || ' ' || trim_scale(r.monto) order by r.codigo, r.concepto)
                          from public.codigo_interno_lineas_recargo(null) r where r.referencia_id = pg_temp.id('pd1'))
                       = array['CHK750_A Recargo de las horas extras pagadas 1.2 12', 'CHK750_A Recargo de las horas trabajadas en domingo o feriado 4.8 48',
                               'CHK750_B Recargo de las horas extras pagadas 0.8 8', 'CHK750_B Recargo de las horas trabajadas en domingo o feriado 3.2 32'],
    format('S/ 80 del domingo y S/ 20 de las extras, 6 de cada 10 horas a la unidad A (salió %s)',
           (select jsonb_agg(to_jsonb(r)) from public.codigo_interno_lineas_recargo(null) r where r.referencia_id = pg_temp.id('pd1'))));
  insert into public.planillas (id, tipo, periodo, moneda, registrado_por) values (pg_temp.id('planilla'), 'TALLER', '2026-11-01', 'PEN', pg_temp.id('rrhh'));
  insert into public.planilla_personas (planilla_id, nombre, monto) values (pg_temp.id('planilla'), 'Prueba 750 Caro', 3000);
  select c.recargo into v_recargo from public.planilla_al_costo(pg_temp.id('planilla')) c;
  perform test.afirmar(v_recargo = 100, format('la planilla del mes no lo cuenta otra vez: resta los S/ 100 que ya entraron (salió %s)', v_recargo));
end $$;

-- ------------------------------------------------- 6. Quién las guarda, y desde cuándo
do $$
declare
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_pagado date := (select max(d.fecha) from public.planilla_diaria_detalle d where d.persona_id in
                     (select pp.id from public.planilla_diaria_personas pp where pp.planilla_id = pg_temp.id('pd1')));
  v_desde  date := (now() at time zone 'America/Lima')::date + 1;
  k        text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(public.planilla_diaria_ultimo_dia_pagado() = v_pagado, 'se sabe hasta qué día pagaron las planillas');
  if v_pagado >= v_hoy - 366 then
    perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''PROPORCIONAL'', ''TREINTA'')', pg_temp.id('r1'), v_pagado),
      'no rige en un día que ya se pagó', 'Ya hay planillas enviadas que pagan hasta el ' || to_char(v_pagado, 'DD/MM/YYYY'));
  end if;
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 201, ''ENTERO'', ''TREINTA'')', pg_temp.id('r1'), v_desde), 'el recargo tiene tope', '0 % a 200 %');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''NADA'', ''TREINTA'')', pg_temp.id('r1'), v_desde), 'el domingo, de una de las dos formas', 'domingo de quien faltó');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''ENTERO'', null)', pg_temp.id('r1'), v_desde), 'y el mes también', 'mes de quien entra');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, null, 100, ''ENTERO'', ''TREINTA'')', pg_temp.id('r1')), 'con su fecha', 'desde qué día');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''ENTERO'', ''TREINTA'')', pg_temp.id('r1'), v_hoy + 63), 'y no en un año equivocado', 'Revisa desde qué día');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''ENTERO'', ''CALENDARIO'')', pg_temp.id('r1'), v_desde),
    'repetir la que ya rige no es una regla nueva', 'ya son las que rigen');

  perform test.afirmar(public.planilla_diaria_guardar_reglas(pg_temp.id('r1'), v_desde, 100, 'PROPORCIONAL', 'TREINTA') = pg_temp.id('r1'), 'RR. HH. las guarda');
  perform test.afirmar(public.planilla_diaria_guardar_reglas(pg_temp.id('r1'), v_desde, 100, 'PROPORCIONAL', 'TREINTA') = pg_temp.id('r1')
                       and (select count(*) from public.planilla_diaria_reglas g where g.id = pg_temp.id('r1')) = 1, 'el mismo envío dos veces es uno');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 50, ''PROPORCIONAL'', ''TREINTA'')', pg_temp.id('r1'), v_desde),
    'y con otros datos lo dice', 'la primera vez que las enviaste');
  perform test.afirmar((select g.registrado_por = pg_temp.id('rrhh') and g.registrado_en is not null from public.planilla_diaria_reglas g where g.id = pg_temp.id('r1')), 'queda quién y cuándo');
  -- No se corrige ni se borra por fuera.
  perform test.debe_fallar('update public.planilla_diaria_reglas set recargo_descanso = 0', 'no se corrigen a mano', 'permission denied');
  perform test.debe_fallar('delete from public.planilla_diaria_reglas', 'ni se borran', 'permission denied');
  perform test.debe_fallar(format('insert into public.planilla_diaria_reglas (rige_desde, recargo_descanso, descanso_con_faltas, mes_incompleto) values (%L, 0, ''ENTERO'', ''CALENDARIO'')', v_pagado),
    'ni se saltan la fecha', 'permission denied');
  perform test.debe_fallar('select * from public.reglas_de_la_planilla(current_date)', 'la cuenta interna es de la base', 'permission denied');
  reset role;

  perform pg_temp.como('rrhh2');
  set local role authenticated;
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 100, ''PROPORCIONAL'', ''TREINTA'')', pg_temp.id('r1'), v_desde),
    'el envío de otra cuenta no es el mismo', 'ya existen con otros datos');
  reset role;

  foreach k in array array['gerente', 'tesoreria', 'admin'] loop
    perform pg_temp.como(k);
    set local role authenticated;
    perform test.afirmar((select count(*) from public.planilla_diaria_reglas) >= 2, k || ' las ve');
    perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 0, ''ENTERO'', ''TREINTA'')', pg_temp.id('r2'), v_desde), k || ' no las cambia',
      case k when 'admin' then 'el administrador lo ve, pero no lo cambia' else 'planilla_diaria.reglas' end);
    reset role;
  end loop;
  perform pg_temp.como('sup');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.planilla_diaria_reglas) = 0
                       and (select bool_and(d.recargo is null) from public.dias_sin_taller('2026-11-08', '2026-11-08') d), 'Supervisión no las ve, ni el recargo de un día');
  perform test.debe_fallar(format('select public.planilla_diaria_guardar_reglas(%L, %L, 0, ''ENTERO'', ''TREINTA'')', pg_temp.id('r2'), v_desde), 'ni las cambia', 'planilla_diaria.reglas');
  perform test.debe_fallar('select public.planilla_diaria_ultimo_dia_pagado()', 'ni sabe hasta cuándo se pagó', 'No tienes permiso');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.planilla_diaria_guardar_reglas(uuid,date,numeric,text,text)', 'execute')
                       and not has_table_privilege('anon', 'public.planilla_diaria_reglas', 'select')
                       and not has_function_privilege('anon', 'public.dias_sin_taller(date,date)', 'execute'), 'sin sesión, nada');

  -- Anulada la planilla, esos días vuelven a estar sin pagar y la regla puede regir desde antes.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.anular_planilla_diaria(pg_temp.id('pd1'), 'El contador confirmó otra regla, para la prueba.');
  perform test.afirmar(public.planilla_diaria_ultimo_dia_pagado() is null, 'sin planillas vigentes no hay ningún día pagado');
  if date '2026-11-02' >= v_hoy - 366 then
    perform public.planilla_diaria_guardar_reglas(pg_temp.id('r3'), '2026-11-02', 50, 'ENTERO', 'CALENDARIO');
    perform public.enviar_planilla_diaria(pg_temp.id('pd2'));
    perform test.afirmar((select d.recargo_descanso = 50 and d.monto = 120 from public.planilla_diaria_detalle d
                            join public.planilla_diaria_personas pp on pp.id = d.persona_id
                           where pp.planilla_id = pg_temp.id('pd2') and d.trabajador_id = pg_temp.id('caro') and d.fecha = '2026-11-08' and d.concepto = 'ORDINARIAS'),
      'y la siguiente planilla paga ese domingo con ella');
  end if;
  reset role;
end $$;

\echo 750 las reglas de la planilla se cambian desde su pantalla: ok
rollback;
