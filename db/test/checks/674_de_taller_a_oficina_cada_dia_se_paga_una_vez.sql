-- Quien pasa del taller a la oficina cobra cada día una sola vez (migraciones
-- 20270107120000, 20270107125000 y 20270107140000). Antes la planilla diaria y el pago de la oficina
-- no se miraban, y pagaban los mismos días por los dos lados:
--   1. Al pasar a la oficina, la planilla le sigue pagando su última semana de taller,
--      con su domingo, y nada más allá.
--   2. Lo que cubre un pago de la oficina sale de la planilla, menos las extras.
--   3. El pago de la oficina no acepta días que ya están en una planilla vigente, y
--      los acepta si esa planilla se anula.
--   4. Sus días de taller no le faltan a la oficina, esté enviada o no la planilla:
--      los que estuvo en la oficina entre dos temporadas de taller, sí.
--   5. El permiso de un día de taller lo cierra la planilla diaria aunque ya sea de
--      la oficina; el de un día de oficina, la regla de la oficina. Lo reste quien lo
--      reste, una sola vez.
--   6. Quien fue y volvió no es del taller en medio, tampoco el primer mes del sistema; y
--      de los días sin horas dentro de un tramo se avisa.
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
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['ivan', 'julia', 'kike', 'lila', 'memo', 'pepe', 'pd1', 'pd2', 'of1', 'of2', 'of3', 'of4', 'of5', 'of6', 'x1', 'x2', 'pm1', 'pm2', 'rita', 'nina', 'otto', 'sara', 'tito', 'of7', 'of8', 'of9', 'pm3', 'pm4', 'pm5', 'pd3', 'vera', 'pm6', 'of10']) k;
update public.empresa set dias_laborables = '{1,2,3,4,5,6}';
delete from public.dias_de_taller_anteriores;
update public.feriados set laborable = true where fecha between date '2026-09-28' and date '2026-12-22';

create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
-- Lo que la planilla le tiene por pagar: «9-14 ORDINARIAS 48 · 15-15 DESCANSO 8».
create or replace function pg_temp.pendiente(p text) returns text language sql as $$
  select coalesce(string_agg(format('%s-%s %s %s', x.de, x.a, x.concepto, trim_scale(x.horas)), ' · ' order by x.concepto desc), 'nada')
    from (select e.concepto, min(extract(day from e.fecha)) as de, max(extract(day from e.fecha)) as a, sum(e.horas) as horas
            from public.planilla_diaria_por_enviar() e where e.trabajador_id = pg_temp.id(p) group by e.concepto) x $$;
create or replace function pg_temp.pagar(p text, p_clave text, p_desde date, p_hasta date) returns text language sql as $$
  select format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 1200, 0, null)', pg_temp.id(p_clave), pg_temp.id(p), p_desde, p_hasta) $$;
-- Sus tramos de taller, como los lee Pagos de la oficina: «01/11-18/11 por enviar».
create or replace function pg_temp.tramos(p text) returns text language sql as $$
  select coalesce(string_agg(to_char(t.desde, 'DD/MM') || '-' || to_char(t.hasta, 'DD/MM') || case when t.por_enviar then ' por enviar' else '' end, ' · ' order by t.desde), 'ninguno')
    from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id(p) $$;
-- Lo que falta restarle: «2026-11-17 20.00».
create or replace function pg_temp.por_restar(p text) returns text language sql as $$
  select coalesce(string_agg(d.fecha || ' ' || d.monto, ', ' order by d.fecha), 'nada') from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id(p) $$;
-- A cuántos de la oficina les faltan días de ese mes, además de los que ya estaban.
create or replace function pg_temp.sin_pago(p_mes date) returns integer language sql security definer set search_path to 'public' as $$
  select o.sin_pago - coalesce(nullif(current_setting('prueba.sin_pago_' || to_char(p_mes, 'MM'), true), '')::int, 0) from public.sueldos_oficina_del_mes(p_mes) o $$;

-- ------------------------------------------------- Once personas del taller
do $$
declare v uuid; k text; n integer := 0;
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  foreach k in array array['ivan', 'julia', 'kike', 'lila', 'memo', 'pepe', 'rita', 'nina', 'otto', 'sara', 'tito'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 674', '706740' || lpad(n::text, 2, '0'), 'Soldador',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000674-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
  end loop;
  reset role;
end $$;
-- Entraron el lunes 2 de noviembre.
update public.trabajadores set fecha_ingreso = date '2026-11-02' where id = any(array[pg_temp.id('ivan'), pg_temp.id('julia'), pg_temp.id('kike'), pg_temp.id('lila'), pg_temp.id('memo'), pg_temp.id('pepe'), pg_temp.id('rita'), pg_temp.id('otto'), pg_temp.id('sara'), pg_temp.id('tito')]);
set local session_replication_role = replica;
insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, visto_gerencia_por, visto_gerencia_en, visto_rrhh_por, visto_rrhh_en)
select md5('674' || d::date)::uuid, d::date, 'PLANTA', 'Trabajo de la prueba 674', 'Trabajo del día, para la prueba.', pg_temp.id('sup'),
       pg_temp.id('sup'), now(), pg_temp.id('rrhh'), now()
  from generate_series(date '2026-10-01', date '2026-12-19', interval '1 day') d;
-- Iván, hasta el sábado 14; Julia, hasta el miércoles 18; Kike, hasta el sábado 14, con dos horas extras el viernes 13.
insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
select md5('674' || d::date)::uuid, pg_temp.id(q.k), initcap(q.k), d::date, case when q.k in ('kike', 'pepe') and d::date = '2026-11-13' then 10 when q.k = 'rita' and d::date = '2026-11-17' then 6 else 8 end
  -- Lila, hasta el miércoles 18. Memo, hasta el sábado 14 y otra vez del lunes 7 al miércoles 16 de diciembre.
  -- Pepe, hasta el miércoles 18, menos el martes 10, que tuvo permiso; el viernes 13 dejó dos horas extras.
  -- Rita, hasta el miércoles 18, con seis horas el martes 17; Sara, igual, con sus ocho. Nina, una semana de octubre, el primer mes con reportes, y dos semanas después
  -- otra. Otto, hasta el miércoles 18, sin los días 9 al 11.
  from (values ('ivan', date '2026-11-02', date '2026-11-14'), ('julia', date '2026-11-02', date '2026-11-18'), ('kike', date '2026-11-02', date '2026-11-14'),
               ('lila', date '2026-11-02', date '2026-11-18'), ('memo', date '2026-11-02', date '2026-11-14'), ('memo', date '2026-12-07', date '2026-12-16'),
               ('pepe', date '2026-11-02', date '2026-11-18'), ('rita', date '2026-11-02', date '2026-11-18'), ('sara', date '2026-11-02', date '2026-11-18'), ('nina', date '2026-10-12', date '2026-10-17'),
               ('nina', date '2026-10-26', date '2026-10-31'), ('otto', date '2026-11-02', date '2026-11-07'), ('otto', date '2026-11-12', date '2026-11-18')) q(k, desde, hasta),
       generate_series(q.desde, q.hasta, interval '1 day') d
 where public.es_laborable(d::date) and not (q.k = 'pepe' and d::date = '2026-11-10');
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
  perform set_config('prueba.sin_pago_11', (select o.sin_pago::text from public.sueldos_oficina_del_mes(date '2026-11-01') o), true);
  perform set_config('prueba.sin_pago_12', (select o.sin_pago::text from public.sueldos_oficina_del_mes(date '2026-12-01') o), true);
  set local role authenticated;
  perform test.afirmar(pg_temp.tramos('ivan') = 'ninguno', 'a quien sigue en el taller no se le buscan tramos');

  -- 1. Pasan a la oficina antes de enviar la planilla.
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id(k), 'ADMINISTRATIVA') from unnest(array['ivan', 'julia', 'kike']) k;
  perform test.afirmar(pg_temp.pendiente('ivan') = '2-14 ORDINARIAS 96 · 8-15 DESCANSO 16',
    format('pasar a la oficina no le quita los domingos de sus semanas de taller (da %s)', pg_temp.pendiente('ivan')));
  perform test.afirmar(pg_temp.pendiente('julia') = '2-18 ORDINARIAS 120 · 8-15 DESCANSO 16',
    format('quien se fue un miércoles cobra hasta ese miércoles: el domingo 22 ya es de la oficina (da %s)', pg_temp.pendiente('julia')));

  perform test.afirmar(pg_temp.tramos('julia') = '02/11-18/11 por enviar',
    format('Pagos de la oficina sabe hasta qué día le paga la planilla que todavía no sale (da %s)', pg_temp.tramos('julia')));

  -- 2. El pago de la oficina de Kike cubre el mes entero: la planilla solo le paga las extras.
  execute pg_temp.pagar('kike', 'of1', '2026-11-02', '2026-11-30');
  perform test.afirmar(pg_temp.pendiente('kike') = '13-13 EXTRAS 2', format('lo que cubre el pago de la oficina sale de la planilla, menos las extras (da %s)', pg_temp.pendiente('kike')));

  -- 3. La planilla de Iván y Julia sale; el pago de la oficina no puede cruzarla.
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  perform test.debe_fallar(pg_temp.pagar('ivan', 'of2', '2026-11-02', '2026-11-30'), 'el mes entero cruza la planilla', 'ya cobra días del 02/11/2026 al 15/11/2026 en la planilla diaria');
  perform test.debe_fallar(pg_temp.pagar('ivan', 'of2', '2026-11-15', '2026-11-30'), 'el domingo que pagó la planilla también cuenta', 'ya cobra el 15/11/2026 en la planilla diaria');
  execute pg_temp.pagar('ivan', 'of2', '2026-11-16', '2026-11-30');
  execute pg_temp.pagar('julia', 'of3', '2026-11-19', '2026-11-30');
  perform test.afirmar((select count(*) from public.oficina_pagos o where o.id in (pg_temp.id('of2'), pg_temp.id('of3'))) = 2, 'desde el día siguiente a su último día de taller, el pago entra');
  perform test.afirmar(pg_temp.pendiente('ivan') = 'nada' and pg_temp.pendiente('julia') = 'nada', 'y a la planilla no le queda nada suyo');
  perform test.afirmar(pg_temp.sin_pago('2026-11-01') = 0, format('los días de taller no le faltan a la oficina: el sueldo de noviembre está completo (da %s)', pg_temp.sin_pago('2026-11-01')));

  -- Anulada la planilla, esos días vuelven a esperar y la oficina puede cubrirlos.
  perform public.anular_planilla_diaria(pg_temp.id('pd1'), 'Se armó antes de tiempo, para la prueba.');
  perform test.afirmar(pg_temp.pendiente('ivan') = '2-14 ORDINARIAS 96 · 8-15 DESCANSO 16', format('anulada, vuelve lo de Iván (da %s)', pg_temp.pendiente('ivan')));
  perform test.afirmar(pg_temp.sin_pago('2026-11-01') = 0 and pg_temp.tramos('ivan') = '02/11-15/11 por enviar',
    format('y siguen siendo de la planilla, que está por enviar: a la oficina no le faltan (da %s y %s)', pg_temp.sin_pago('2026-11-01'), pg_temp.tramos('ivan')));
  execute format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 1200, 0, null)', gen_random_uuid(), pg_temp.id('ivan'), '2026-11-02', '2026-11-15');
  perform test.afirmar(pg_temp.pendiente('ivan') = 'nada', 'y si la oficina paga esos días, la planilla ya no');
  reset role;
end $$;

-- ------------------------------------------------- 4. El pase que se anota tarde, y quien va y vuelve
do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  -- A Lila la planilla le pagó hasta el domingo 22; después se anota que el jueves 19 ya era de la oficina.
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('memo'), 'ADMINISTRATIVA');
  perform public.enviar_planilla_diaria(pg_temp.id('pd2'));
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('lila'), 'ADMINISTRATIVA');
  perform test.afirmar(pg_temp.tramos('lila') = '02/11-18/11 · 22/11-22/11', format('el domingo que ya le pagó la planilla queda aparte (da %s)', pg_temp.tramos('lila')));
  perform test.debe_fallar(pg_temp.pagar('lila', 'of4', '2026-11-19', '2026-11-30'), 'de corrido, cruza ese domingo', 'Regístralo sin ellos (en dos pagos, si quedan en medio)');
  execute pg_temp.pagar('lila', 'of4', '2026-11-19', '2026-11-21');
  perform test.afirmar(pg_temp.sin_pago('2026-11-01') = 2, format('a Lila le falta del 23 al 30, y a Memo, desde el 16 (da %s)', pg_temp.sin_pago('2026-11-01')));
  execute pg_temp.pagar('lila', 'of5', '2026-11-23', '2026-11-30');
  -- Memo estuvo en la oficina entre sus dos temporadas de taller: esas tres semanas le faltan.
  perform test.afirmar(pg_temp.tramos('memo') = '02/11-15/11 · 07/12-16/12', format('dos temporadas de taller, dos tramos (da %s)', pg_temp.tramos('memo')));
  perform test.afirmar(pg_temp.sin_pago('2026-11-01') = 1, format('lo que estuvo en la oficina en medio, sin pagar, se avisa (da %s)', pg_temp.sin_pago('2026-11-01')));
  execute pg_temp.pagar('memo', 'of6', '2026-11-16', '2026-12-06');
  perform test.afirmar(pg_temp.sin_pago('2026-11-01') = 0, 'y pagado, ya no');
  reset role;
  perform test.como_usuario(pg_temp.id('sup'));
  set local role authenticated;
  perform test.debe_fallar('select * from public.rrhh_dias_de_taller_de_la_oficina()', 'Supervisión no los lee', 'rrhh.personal');
  perform test.debe_fallar('select * from public.dias_de_taller_de_la_oficina()', 'y la cuenta es de la base', 'permission denied');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.rrhh_dias_de_taller_de_la_oficina()', 'execute'), 'sin sesión no se ejecuta');
end $$;

-- ------------------------------------------------- 5. El permiso de un día de taller
do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  -- Pepe faltó con permiso el martes 10: dos horas las cubre con sus extras y las otras seis se le descuentan.
  perform public.anular_planilla_diaria(pg_temp.id('pd2'), 'Se envió antes de cerrar un permiso, para la prueba.');
  perform public.rrhh_decidir_horas_extras(pg_temp.id('x1'), pg_temp.id('pepe'), date '2026-11-13', 'RESERVAR');
  perform public.rrhh_registrar_permiso(pg_temp.id('pm1'), pg_temp.id('pepe'), date '2026-11-10', 8, 'Trámite personal todo el día.');
  perform public.rrhh_justificar_permiso(pg_temp.id('x2'), pg_temp.id('pm1'), 2);
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm1'));
  perform test.afirmar(pg_temp.pendiente('pepe') like '%10-10 PERMISO 2%' and not exists (select 1 from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id('pepe')),
    format('en el taller, la planilla le paga las dos horas y las otras seis ya no están en su reporte (da %s)', pg_temp.pendiente('pepe')));
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('pepe'), 'ADMINISTRATIVA');
  perform test.afirmar(pg_temp.pendiente('pepe') like '%10-10 PERMISO 2%' and not exists (select 1 from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id('pepe')),
    format('pasar a la oficina no cambia ese permiso (da %s, y por restar %s)', pg_temp.pendiente('pepe'),
           (select sum(d.monto) from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id('pepe'))));
  -- El de cuando ya es de la oficina se resta de su sueldo: 4 h de S/ 10.
  perform public.rrhh_registrar_permiso(pg_temp.id('pm2'), pg_temp.id('pepe'), date '2026-11-25', 4, 'Trámite personal por la mañana.');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm2'));
  perform test.afirmar((select array_agg(d.fecha || ' ' || d.monto) from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id('pepe')) = array['2026-11-25 40.00'],
    'y el de la oficina se resta de su sueldo');
  perform test.afirmar(pg_temp.tramos('pepe') = '02/11-18/11 por enviar', format('un permiso de la semana siguiente no alarga su tramo de taller (da %s)', pg_temp.tramos('pepe')));
  reset role;
end $$;

-- Vera, del 2 al 14 en el taller, con cuatro horas el martes 10 y un permiso de las otras cuatro. La pantalla
-- dice cuánto se le va a restar: tiene que leer con qué regla cuenta ese día, que cambia si lo paga la oficina.
do $$
declare v uuid;
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  v := public.rrhh_guardar_trabajador(pg_temp.id('vera'), 'Vera', 'Prueba 674', '70674012', 'Soldadora', (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00',
         'Banco de Pruebas', 'AHORROS', '191-0000674-0-12', null);
  v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('vera'), 2400);
  reset role;
end $$;
update public.trabajadores set fecha_ingreso = date '2026-11-02' where id = pg_temp.id('vera');
set local session_replication_role = replica;
insert into public.reporte_diario_personal (reporte_id, trabajador_id, nombre, fecha, horas)
select md5('674' || d::date)::uuid, pg_temp.id('vera'), 'Vera', d::date, case when d::date = '2026-11-10' then 4 else 8 end
  from generate_series(date '2026-11-02', date '2026-11-14', interval '1 day') d where public.es_laborable(d::date);
set local session_replication_role = origin;
do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform public.rrhh_registrar_permiso(pg_temp.id('pm6'), pg_temp.id('vera'), date '2026-11-10', 4, 'Trámite personal por la tarde.');
  perform test.afirmar((select p.del_taller from public.rrhh_permisos_con_estado(null) p where p.id = pg_temp.id('pm6')), 'en el taller, su permiso cuenta con las horas del reporte');
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('vera'), 'ADMINISTRATIVA');
  perform test.afirmar((select p.del_taller from public.rrhh_permisos_con_estado(null) p where p.id = pg_temp.id('pm6')), 'ya en la oficina, el de un día de taller también');
  execute pg_temp.pagar('vera', 'of10', '2026-11-02', '2026-11-30');
  perform test.afirmar((select not p.del_taller from public.rrhh_permisos_con_estado(null) p where p.id = pg_temp.id('pm6')), 'si la oficina le pagó ese día, cuenta entero');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm6'));
  perform test.afirmar(pg_temp.por_restar('vera') = '2026-11-10 40.00' and (select not p.del_taller and p.por_restar = 40 from public.rrhh_permisos_con_estado(date '2026-11-01') p where p.id = pg_temp.id('pm6')),
    format('y descontado se le restan sus cuatro horas, como dice (da %s)', pg_temp.por_restar('vera')));
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('vera'), 'TALLER');
  perform test.afirmar((select not p.del_taller from public.rrhh_permisos_con_estado(date '2026-11-01') p where p.id = pg_temp.id('pm6')) and pg_temp.por_restar('vera') = '2026-11-10 40.00',
    'también si vuelve al taller: ese día lo pagó la oficina');
  reset role;
end $$;

-- El que el reporte contó como trabajado se resta una vez, aunque lo reste la oficina y la planilla salga después.
do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  -- Rita tuvo permiso de 4 h el martes 17, un día con 6 h en su reporte: se le restan las 2 h que cuenta de más, a S/ 10.
  perform public.rrhh_registrar_permiso(pg_temp.id('pm3'), pg_temp.id('rita'), date '2026-11-17', 4, 'Trámite personal por la tarde.');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm3'));
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id(k), 'ADMINISTRATIVA') from unnest(array['rita', 'nina', 'otto', 'sara', 'tito']) k;
  execute pg_temp.pagar('rita', 'of7', '2026-11-19', '2026-11-30');
  perform test.afirmar((select array_agg(d.fecha || ' ' || d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of7')) = array['2026-11-17 20.00'],
    'el primer pago de la oficina le resta el permiso que quedaba de cuando era del taller');
  perform test.afirmar(pg_temp.por_restar('rita') = 'nada', format('restado, no espera nada (da %s)', pg_temp.por_restar('rita')));
  execute pg_temp.pagar('rita', 'of8', '2026-12-01', '2026-12-05');
  perform test.afirmar(not exists (select 1 from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of8')), 'y el pago siguiente no se lo resta otra vez');
  -- Al revés: el permiso de Sara es de cuando ya era de la oficina, y lo toma la planilla de sus días de taller.
  perform public.rrhh_registrar_permiso(pg_temp.id('pm4'), pg_temp.id('sara'), date '2026-11-25', 4, 'Trámite personal por la mañana.');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm4'));
  perform public.enviar_planilla_diaria(pg_temp.id('pd3'));
  execute pg_temp.pagar('sara', 'of9', '2026-11-19', '2026-11-30');
  perform test.afirmar((select sum(d.monto) from public.descuentos_del_pago d where d.trabajador_id = pg_temp.id('sara')) = 40 and pg_temp.por_restar('sara') = 'nada',
    format('el pago de la oficina no le devuelve lo que la planilla le restó bien (da %s)', pg_temp.por_restar('sara')));
  perform test.afirmar(exists (select 1 from public.planilla_diaria_personas p where p.planilla_id = pg_temp.id('pd3') and p.trabajador_id = pg_temp.id('rita'))
                       and not exists (select 1 from public.descuentos_del_pago d join public.planilla_diaria_personas p on p.id = d.planilla_persona_id
                                        where p.planilla_id = pg_temp.id('pd3') and p.trabajador_id = pg_temp.id('rita'))
                       and pg_temp.por_restar('rita') = 'nada', format('ni la planilla que le paga sus días de taller después (da %s)', pg_temp.por_restar('rita')));
  -- Tito, de la oficina, faltó 4 h un día que ese pago ya cubría; vuelve al taller y se le resta igual.
  execute format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 1200, 0, null)', gen_random_uuid(), pg_temp.id('tito'), '2026-11-02', '2026-11-15');
  perform public.rrhh_registrar_permiso(pg_temp.id('pm5'), pg_temp.id('tito'), date '2026-11-10', 4, 'Trámite personal por la mañana.');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm5'));
  perform test.afirmar(pg_temp.por_restar('tito') = '2026-11-10 40.00', format('el permiso de un día de oficina se resta de su sueldo (da %s)', pg_temp.por_restar('tito')));
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('tito'), 'TALLER');
  perform test.afirmar(pg_temp.por_restar('tito') = '2026-11-10 40.00', format('también si vuelve al taller (da %s)', pg_temp.por_restar('tito')));
  -- Y Rita también vuelve: su permiso de un día de taller, que le restó un pago de la oficina, sigue siendo del taller.
  perform public.rrhh_guardar_planilla_trabajador(pg_temp.id('rita'), 'TALLER');
  perform test.afirmar(pg_temp.por_restar('rita') = 'nada', format('de vuelta en el taller no se le resta otra vez (da %s)', pg_temp.por_restar('rita')));
  -- 6. Nina fue dos semanas de octubre, con una en la oficina en medio.
  perform test.afirmar(pg_temp.tramos('nina') = '01/10-18/10 · 26/10-01/11',
    format('el primer mes con reportes es suyo entero solo hasta su primera salida (da %s)', pg_temp.tramos('nina')));
  perform test.afirmar((select bool_and(cardinality(t.sin_horas) = 0) from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id('nina')),
    'y ahí no le falta ningún día');
  perform test.afirmar((select t.sin_horas from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id('otto')) = array['2026-11-09', '2026-11-10', '2026-11-11']::date[],
    'de Otto se dice qué días de su tramo no tienen horas');
  execute format('select public.rrhh_registrar_pago_oficina(%L, %L, %L, %L, 300, 0, null)', gen_random_uuid(), pg_temp.id('otto'), '2026-11-09', '2026-11-11');
  perform test.afirmar((select bool_and(cardinality(t.sin_horas) = 0) from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id('otto')),
    'y pagados por la oficina, ya no');
  perform public.rrhh_anular_pago_oficina((select o.id from public.oficina_pagos o where o.trabajador_id = pg_temp.id('otto') and o.anulado_en is null), 'Se registró por error, para la prueba.');
  perform test.afirmar((select t.sin_horas <> '{}' and not t.con_recibo from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id('otto')), 'anulado ese pago, vuelven a faltarle');
  -- Quien cobra con recibo: sus días de taller no los paga la planilla, y los que no tienen horas tampoco se piden.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('otto'), (select '1070000674' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000674' || d) limit 1), 1500, 'MENSUAL', false, true);
  perform test.afirmar((select t.con_recibo and not t.por_enviar and t.sin_horas = '{}' from public.rrhh_dias_de_taller_de_la_oficina() t where t.trabajador_id = pg_temp.id('otto')),
    'de quien cobra con recibo se dice, y no se pide pagarle ningún día');
  reset role;
end $$;

\echo 674 de taller a oficina, cada día se paga una vez: ok
rollback;
