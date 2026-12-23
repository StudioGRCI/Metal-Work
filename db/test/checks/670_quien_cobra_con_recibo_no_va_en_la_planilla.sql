-- Quien cobra con recibo por honorarios no cobra también por la planilla diaria
-- (migración 20270107100000; punto 07 de la supervisión del 23/12/2026). Antes la
-- misma quincena salía por el recibo y otra vez por la planilla, y ninguna de las
-- tres pantallas lo avisaba. Aquí, con la cuenta de cada puesto:
--   1. Con la ficha marcada, sus horas validadas no entran a la planilla; RR. HH.
--      ve a quién deja fuera, y los demás cobran como siempre.
--   2. Sus horas extras no se pagan por la planilla: se suman al recibo o se
--      reservan.
--   3. A la gente de taller que cobra así no le espera ningún descuento; a la de la
--      oficina, sí (se le resta en su pago).
--   4. El recibo cargado cubre sus días: salen de la lista de afuera, y no vuelven a
--      la planilla si después deja de emitir. Lo que nadie pagó, sí.
--   5. El recibo no se registra por días que ya están en una planilla vigente.
--   6. Al cargar su recibo se ve qué extras se quedarían sin pagar: RR. HH. con su
--      monto, Contabilidad solo las horas.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000670', 'PRUEBAS RECIBO Y PLANILLA S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA670', 'Taller prueba 670') on conflict (codigo) do nothing;
select test.crear_usuario('Rosa', 'Humanos', 'rrhh670@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA670')) as rrhh_id \gset
select test.crear_usuario('Gema', 'Gerente', 'gerencia670@demo.pe', 'GERENTE', (select id from public.sedes where codigo = 'QA670')) as gerente_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'sup.mtz670@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA670')) as sup_id \gset
select test.crear_usuario('Teo', 'Tesoro', 'tesoreria670@demo.pe', 'TESORERIA', (select id from public.sedes where codigo = 'QA670')) as tesoreria_id \gset
select test.crear_usuario('Conrado', 'Cuentas', 'contabilidad670@demo.pe', 'CONTABILIDAD', (select id from public.sedes where codigo = 'QA670')) as contabilidad_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin670@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA670')) as admin_id \gset
-- Los domingos y feriados que paga la planilla desde la 20270107140000 los prueba el check 673.
select test.sin_descansos();
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'sup_id';

select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.gerente', :'gerente_id', true);
select set_config('prueba.sup', :'sup_id', true);
select set_config('prueba.tesoreria', :'tesoreria_id', true);
select set_config('prueba.contabilidad', :'contabilidad_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true)
  from unnest(array['carla', 'juan', 'olga', 'pd1', 'pd2', 'rec1', 'rec2', 'x1', 'x2']) k;
select set_config('prueba.ruc', (select '1070000670' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000670' || d) limit 1), true);
select set_config('prueba.ruc2', (select '1070000671' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000671' || d) limit 1), true);
-- Cinco días seguidos del mismo mes, ya pasados (como el check 445).
select set_config('prueba.base', (case when extract(day from (now() at time zone 'America/Lima')::date) >= 5
                                       then (now() at time zone 'America/Lima')::date
                                       else date_trunc('month', (now() at time zone 'America/Lima')::date)::date end)::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.dia(n integer) returns date language sql as $$ select current_setting('prueba.base')::date - n $$;
create or replace function pg_temp.recibo() returns text language plpgsql as $$
declare v_ruta text := pg_temp.id('carla')::text || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('rxh-personal', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  return v_ruta;
end $$;
-- Los de la prueba en lo que está por enviar, en lo que queda fuera y en los descuentos.
create or replace function pg_temp.por_enviar(p text) returns numeric language sql as $$
  select coalesce(sum(e.horas), 0) from public.planilla_diaria_por_enviar() e where e.trabajador_id = pg_temp.id(p) $$;
create or replace function pg_temp.fuera(p text) returns numeric language sql as $$
  select coalesce(sum(f.horas), 0) from public.planilla_diaria_fuera_por_recibo() f where f.trabajador_id = pg_temp.id(p) $$;
create or replace function pg_temp.descuento(p text) returns numeric language sql as $$
  select coalesce(sum(d.monto), 0) from public.rrhh_descuentos_por_aplicar(null) d where d.trabajador_id = pg_temp.id(p) $$;

create or replace function pg_temp.sin_sumar(p text) returns text language sql as $$
  select coalesce(string_agg(x.fecha || ':' || x.horas::real || ':' || coalesce(x.monto::text, 'sin monto'), ', ' order by x.fecha), 'nada')
    from public.rxh_personal_extras_sin_sumar() x where x.trabajador_id = pg_temp.id(p) $$;

-- ------------------------------------------------- RR. HH.: Carla y Juan (taller), Olga (oficina)
do $$
declare v uuid; k text; n integer := 0;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  foreach k in array array['carla', 'juan', 'olga'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 670', '7067000' || n, 'Soldador',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000670-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
  end loop;
  v := public.rrhh_guardar_planilla_trabajador(pg_temp.id('olga'), 'ADMINISTRATIVA');
  perform public.rrhh_guardar_regla_tardanza(5, 1, 5);
  -- Olga, de la oficina, también emite recibo.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('olga'), current_setting('prueba.ruc2'), 1500, 'MENSUAL', false, true);
  reset role;
end $$;

-- Una tardanza de cada una en el mes (con la regla de la prueba, cada tardanza resta).
insert into public.asistencias (id, trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, descuento, es_tardanza, registrado_por)
select gen_random_uuid(), pg_temp.id(k), pg_temp.dia(4), 'INGRESO', now() - interval '4 days', '08:40', 40, 0, true, pg_temp.id('rrhh')
  from unnest(array['carla', 'juan', 'olga']) k;

-- ------------------------------------------------- Supervisión reporta y se dan los dos vistos
-- Carla y Juan: 8 h el día 4, 10 h el día 3 (2 extras) y 8 h el día 2.
do $$
declare d integer; h numeric; k uuid;
begin
  for d, h in values (4, 8), (3, 10), (2, 8) loop
    k := gen_random_uuid();
    perform pg_temp.como('sup');
    set local role authenticated;
    perform public.registrar_reporte_diario(k, pg_temp.dia(d), 'PLANTA', 'Trabajo de la prueba 670', 'Soldadura del día.',
      format('[{"descripcion": "Soldadura", "avance": 10, "personal": [{"trabajador_id": "%s", "horas": %s}, {"trabajador_id": "%s", "horas": %s}]}]',
             pg_temp.id('carla'), h, pg_temp.id('juan'), h)::jsonb, null, null);
    reset role;
    perform pg_temp.como('gerente');
    set local role authenticated;
    perform public.validar_reporte_diario(k, 'GERENCIA');
    reset role;
    perform pg_temp.como('rrhh');
    set local role authenticated;
    perform public.validar_reporte_diario(k, 'RRHH');
    reset role;
  end loop;
end $$;

-- ------------------------------------------------- 1. Sin la marca entran; con la marca, no
do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.por_enviar('carla') = 24 and pg_temp.por_enviar('juan') = 24,
    'sin la marca, las dos personas entran a la planilla con sus 24 h ordinarias');
  perform test.afirmar(pg_temp.fuera('carla') = 0, 'y nadie queda fuera por recibo');
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada' and pg_temp.sin_sumar('juan') = 'nada', 'ni hay extras que sumar a un recibo');
  perform test.afirmar(pg_temp.descuento('carla') = 120, format('con su tardanza por restar (5 %% de 2,400 = 120): da %s', pg_temp.descuento('carla')));
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), current_setting('prueba.ruc'), 1200, 'QUINCENAL', false, true);
  perform test.afirmar(pg_temp.por_enviar('carla') = 0 and pg_temp.por_enviar('juan') = 24,
    'marcada como quien emite recibo, Carla sale de la planilla y Juan sigue');
  perform test.afirmar((select f.horas = 24 and f.desde = pg_temp.dia(4) and f.hasta = pg_temp.dia(2) and f.nombre = 'Carla Prueba 670'
                          from public.planilla_diaria_fuera_por_recibo() f where f.trabajador_id = pg_temp.id('carla')),
    'y la pantalla dice que queda fuera, con sus horas y desde cuándo');
  -- 2. Las horas extras: no se pagan ahí, se reservan.
  perform test.afirmar((select array_agg(x.cobra_con_recibo order by x.cobra_con_recibo) from public.horas_extras_por_decidir() x
                         where x.trabajador_id in (pg_temp.id('carla'), pg_temp.id('juan'))) = array[false, true],
    'las horas extras por decidir dicen quién cobra con recibo');
  perform test.debe_fallar(format('select public.rrhh_decidir_horas_extras(%L, %L, %L, ''PAGAR'')', pg_temp.id('x1'), pg_temp.id('carla'), pg_temp.dia(3)),
    'las extras de quien cobra con recibo no se pagan en la planilla', 'cobra con recibo por honorarios');
  -- 6. Las que se quedarían sin pagar al cargar su recibo: 2 h al 25 % de S/ 10 la hora.
  perform test.afirmar(pg_temp.sin_sumar('carla') = pg_temp.dia(3) || ':2:25.00' and pg_temp.sin_sumar('juan') = 'nada',
    format('RR. HH. ve las extras de Carla que nadie sumó, con lo que valen: da %s', pg_temp.sin_sumar('carla')));
  -- 3. Los descuentos: a la de taller no le espera nada; a Juan y a la oficina, sí.
  perform test.afirmar(pg_temp.descuento('carla') = 0, format('a Carla no le queda descuento esperando: da %s', pg_temp.descuento('carla')));
  perform test.afirmar(pg_temp.descuento('juan') = 120 and pg_temp.descuento('olga') = 120,
    'a Juan se le resta en la planilla y a Olga, de la oficina, en su pago: como siempre');
  reset role;
  -- La cuenta de los días que paga un recibo es de la base.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.debe_fallar('select * from public.dias_que_paga_un_recibo()', 'la regla de los días no se llama desde afuera', 'permission denied');
  perform test.debe_fallar('select * from public.planilla_diaria_validado_sin_pagar()', 'ni la cuenta de lo validado', 'permission denied');
  reset role;
  perform pg_temp.como('sup');
  set local role authenticated;
  perform test.debe_fallar('select * from public.planilla_diaria_fuera_por_recibo()', 'Supervisión no ve quién cobra con recibo', 'planilla_diaria.preparar');
  perform test.debe_fallar('select * from public.rxh_personal_extras_sin_sumar()', 'ni sus extras sin sumar', 'permiso');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.afirmar(pg_temp.sin_sumar('carla') = pg_temp.dia(3) || ':2:sin monto',
    format('Contabilidad, que carga el recibo que falta, ve las horas y no lo que gana: da %s', pg_temp.sin_sumar('carla')));
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.planilla_diaria_fuera_por_recibo()', 'execute')
                       and not has_function_privilege('anon', 'public.horas_extras_por_decidir()', 'execute'),
    'sin sesión no se ejecuta ninguna');
end $$;

-- ------------------------------------------------- La planilla que sale paga solo a Juan
do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.enviar_planilla_diaria(pg_temp.id('pd1'));
  perform test.afirmar((select array_agg(p.trabajador_id) from public.planilla_diaria_personas p
                         where p.planilla_id = pg_temp.id('pd1') and p.trabajador_id in (pg_temp.id('carla'), pg_temp.id('juan'))) = array[pg_temp.id('juan')],
    'la planilla enviada paga a Juan y no a Carla');
  reset role;
end $$;

-- ------------------------------------------------- 4. El recibo cubre los días 4 y 3, no el 2
do $$
declare v_ruta text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  v_ruta := pg_temp.recibo();
  perform public.rrhh_registrar_rxh_personal(pg_temp.id('rec1'), pg_temp.id('carla'), 'E001-670', pg_temp.dia(1), pg_temp.dia(4), pg_temp.dia(3), 1200, false, null, v_ruta);
  perform test.afirmar(pg_temp.fuera('carla') = 8, 'cargado el recibo, sus días salen de la lista de afuera: queda el que nadie paga');
  perform test.afirmar(not exists (select 1 from public.horas_extras_por_decidir() x where x.trabajador_id = pg_temp.id('carla')),
    'y las extras de esos días ya no esperan una decisión');
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada', 'ni salen al cargar el siguiente');
  perform test.debe_fallar(format('select public.rrhh_decidir_horas_extras(%L, %L, %L, ''RESERVAR'')', pg_temp.id('x1'), pg_temp.id('carla'), pg_temp.dia(3)),
    'lo que ya paga el recibo tampoco se reserva', 'ya lo paga su recibo por honorarios E001-670');
  -- Deja de emitir: vuelve a la planilla solo lo que ningún recibo pagó.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), null, null, null, null, false);
  perform test.afirmar(pg_temp.por_enviar('carla') = 8 and pg_temp.fuera('carla') = 0,
    format('sin la marca, los días que pagó el recibo no vuelven a la planilla; el otro, sí: da %s', pg_temp.por_enviar('carla')));
  perform test.afirmar(pg_temp.descuento('carla') = 0, 'y la tardanza del día que pagó el recibo no se le resta');
  perform public.enviar_planilla_diaria(pg_temp.id('pd2'));
  perform test.afirmar((select sum(d.horas) = 8 and min(d.fecha) = pg_temp.dia(2) from public.planilla_diaria_detalle d
                          join public.planilla_diaria_personas p on p.id = d.persona_id
                         where p.planilla_id = pg_temp.id('pd2') and d.trabajador_id = pg_temp.id('carla')),
    'la planilla paga a Carla solo ese día');
  -- 5. Y al revés: el recibo no paga lo que ya está en esa planilla.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), current_setting('prueba.ruc'), 1200, 'QUINCENAL', false, true);
  v_ruta := pg_temp.recibo();
  perform set_config('prueba.ruta2', v_ruta, true);
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-671'', %L, %L, %L, 1200, false, null, %L)',
      pg_temp.id('rec2'), pg_temp.id('carla'), pg_temp.dia(1), pg_temp.dia(2), pg_temp.dia(1), v_ruta),
    'un recibo por días que ya están en una planilla vigente no entra', 'en la planilla diaria');
  perform test.afirmar(not exists (select 1 from public.rxh_personal where id = pg_temp.id('rec2')), 'y no queda registrado');
  -- Anulada esa planilla, el recibo entra.
  perform public.anular_planilla_diaria(pg_temp.id('pd2'), 'Se le paga con su recibo, no por la planilla.');
  perform public.rrhh_registrar_rxh_personal(pg_temp.id('rec2'), pg_temp.id('carla'), 'E001-671', pg_temp.dia(1), pg_temp.dia(2), pg_temp.dia(1), 1200, false, null, v_ruta);
  perform test.afirmar(pg_temp.fuera('carla') = 0 and pg_temp.por_enviar('carla') = 0, 'todo queda pagado por un solo camino');
  -- El recibo anulado devuelve sus días.
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec2'), 'Se cargó con el número de otro recibo.');
  perform test.afirmar(pg_temp.fuera('carla') = 8, 'anulado el recibo, esas horas vuelven a esperar');
  reset role;
end $$;

\echo 670 quien cobra con recibo no va en la planilla diaria: ok
rollback;
