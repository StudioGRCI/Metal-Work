-- Quien cobra con recibo por honorarios no cobra también por la planilla diaria
-- (migración 20270107100000; punto 07 de la supervisión del 23/12/2026). Antes la
-- misma quincena salía por el recibo y otra vez por la planilla, y ninguna de las
-- tres pantallas lo avisaba. Aquí, con la cuenta de cada puesto:
--   1. Con la ficha marcada, sus horas validadas no entran a la planilla; RR. HH.
--      ve a quién deja fuera, y los demás cobran como siempre.
--   2. Sus horas extras no se pagan por la planilla: se suman al recibo o se
--      reservan.
--   3. A quien cobra así no le espera ningún descuento, sea del taller o de la oficina.
--   4. El recibo cargado cubre sus días: salen de la lista de afuera, y no vuelven a
--      la planilla si después deja de emitir. Lo que nadie pagó, sí.
--   5. El recibo no se registra por días que ya están en una planilla vigente.
--   6. Al cargar su recibo se ve qué hay por sumarle: RR. HH. con su monto,
--      Contabilidad solo las horas. Lo que el recibo dice que suma queda anotado con
--      él y no se paga otra vez; lo que no dice, sigue esperando; anulado, vuelve.
--   7. Lo que la planilla le restó de más antes de que emitiera recibo, también.
--   8. Lo que se marca que suma tiene que estar en el monto, y un recibo no hace devolver
--      lo que un pago de la oficina restó bien.
--   9. Lo que sí se le restó de más se le devuelve aunque un recibo pague esos días, y no se
--      culpa a un pago de la oficina que no restó nada.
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
  from unnest(array['carla', 'juan', 'olga', 'pd1', 'pd2', 'rec1', 'rec2', 'rec3', 'rec4', 'rec5', 'of1', 'x1', 'x2', 'x3', 'pd3',
                    'sofia', 'tania', 'of2', 'of3', 'of4', 'rec6', 'rec7', 'pm1', 'uma', 'of5', 'of6', 'rec8']) k;
select set_config('prueba.ruc', (select '1070000670' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000670' || d) limit 1), true);
select set_config('prueba.ruc3', (select '1070000672' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000672' || d) limit 1), true);
select set_config('prueba.ruc2', (select '1070000671' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000671' || d) limit 1), true);
select set_config('prueba.ruc4', (select '1070000673' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000673' || d) limit 1), true);
select set_config('prueba.ruc5', (select '1070000674' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000674' || d) limit 1), true);
select set_config('prueba.ruc6', (select '1070000675' || d from generate_series(0, 9) d where public.ruc_es_valido('1070000675' || d) limit 1), true);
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
create or replace function pg_temp.recibo(p text default 'carla') returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p)::text || '/' || gen_random_uuid() || '.pdf';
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
  select coalesce(string_agg(x.concepto || ' ' || x.fecha || ':' || coalesce(x.horas::real::text, '-') || ':' || coalesce(x.monto::text, 'sin monto'), ', ' order by x.fecha), 'nada')
    from public.rxh_personal_por_sumar() x where x.trabajador_id = pg_temp.id(p) $$;
-- Lo que la ventana manda de vuelta.
create or replace function pg_temp.claves(p text, p_hasta date) returns text[] language sql as $$
  select array_agg(x.clave) from public.rxh_personal_por_sumar() x where x.trabajador_id = pg_temp.id(p) and x.fecha <= p_hasta $$;
create or replace function pg_temp.registrar(p_clave text, p text, p_numero text, p_desde date, p_hasta date, p_ruta text, p_suma text[], p_monto numeric default 1225) returns uuid language sql as $$
  select public.rrhh_registrar_rxh_personal(pg_temp.id(p_clave), pg_temp.id(p), p_numero, pg_temp.dia(1), p_desde, p_hasta, p_monto, false, null, p_ruta, p_suma) $$;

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
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'EXTRAS ' || pg_temp.dia(3) || ':2:25.00' and pg_temp.sin_sumar('juan') = 'nada',
    format('RR. HH. ve las extras de Carla que nadie sumó, con lo que valen: da %s', pg_temp.sin_sumar('carla')));
  -- 3. Los descuentos: a quien cobra con recibo no le espera nada; a Juan, sí.
  perform test.afirmar(pg_temp.descuento('carla') = 0, format('a Carla no le queda descuento esperando: da %s', pg_temp.descuento('carla')));
  perform test.afirmar(pg_temp.descuento('juan') = 120 and pg_temp.descuento('olga') = 0,
    format('a Juan se le resta en la planilla; a Olga, de la oficina y con recibo, tampoco: da %s', pg_temp.descuento('olga')));
  reset role;
  -- La cuenta de los días que paga un recibo es de la base.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.debe_fallar('select * from public.dias_que_paga_un_recibo()', 'la regla de los días no se llama desde afuera', 'permission denied');
  perform test.debe_fallar('select * from public.planilla_diaria_validado_sin_pagar()', 'ni la cuenta de lo validado', 'permission denied');
  perform test.debe_fallar('select * from public.lo_que_suma_el_recibo()', 'ni la de lo que suma el recibo', 'permission denied');
  perform test.debe_fallar('select * from public.descuentos_sin_aplicar(null)', 'ni la de los descuentos', 'permission denied');
  reset role;
  perform pg_temp.como('sup');
  set local role authenticated;
  perform test.debe_fallar('select * from public.planilla_diaria_fuera_por_recibo()', 'Supervisión no ve quién cobra con recibo', 'planilla_diaria.preparar');
  perform test.debe_fallar('select * from public.rxh_personal_por_sumar()', 'ni lo que hay por sumarle', 'permiso');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'EXTRAS ' || pg_temp.dia(3) || ':2:sin monto',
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
  -- Así lo manda la aplicación de antes: sin decir que suma nada.
  perform public.rrhh_registrar_rxh_personal(pg_temp.id('rec1'), pg_temp.id('carla'), 'E001-670', pg_temp.dia(1), pg_temp.dia(4), pg_temp.dia(3), 1200, false, null, v_ruta);
  perform test.afirmar(pg_temp.fuera('carla') = 8, 'cargado el recibo, sus días salen de la lista de afuera: queda el que nadie paga');
  -- 6. No dijo que sumaba las extras: siguen esperando.
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'EXTRAS ' || pg_temp.dia(3) || ':2:25.00'
                       and exists (select 1 from public.horas_extras_por_decidir() x where x.trabajador_id = pg_temp.id('carla')),
    format('las extras que ese recibo no sumó siguen esperando: da %s', pg_temp.sin_sumar('carla')));
  perform public.rrhh_decidir_horas_extras(pg_temp.id('x1'), pg_temp.id('carla'), pg_temp.dia(3), 'RESERVAR');
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada', 'y todavía se pueden reservar');
  perform public.rrhh_anular_decision_horas_extras(pg_temp.id('x1'), 'Las prefiere en su recibo.');
  -- Deja de emitir: vuelve a la planilla solo lo que ningún recibo pagó.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), null, null, null, null, false);
  perform test.afirmar(pg_temp.por_enviar('carla') = 8 and pg_temp.fuera('carla') = 0,
    format('sin la marca, los días que pagó el recibo no vuelven a la planilla; el otro, sí: da %s', pg_temp.por_enviar('carla')));
  perform test.afirmar(pg_temp.descuento('carla') = 0, 'y la tardanza del día que pagó el recibo no se le resta');
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada', 'ya no hay recibo que sume nada');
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
  -- Anulada esa planilla, el recibo entra. Este sí dice que suma las extras que esperaban.
  perform public.anular_planilla_diaria(pg_temp.id('pd2'), 'Se le paga con su recibo, no por la planilla.');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec2'', ''carla'', ''E001-671'', %L, %L, %L, array[''EXTRAS de otro día''])', pg_temp.dia(2), pg_temp.dia(1), v_ruta),
    'si lo que hay por sumar cambió, no entra', 'cambió mientras lo llenabas');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec2'', ''carla'', ''E001-671'', %L, %L, %L, pg_temp.claves(''carla'', %L), 1200)', pg_temp.dia(2), pg_temp.dia(1), v_ruta, pg_temp.dia(1)),
    'ni con su monto fijo tal cual, que no lleva las extras', 'El monto es solo su fijo');
  perform pg_temp.registrar('rec2', 'carla', 'E001-671', pg_temp.dia(2), pg_temp.dia(1), v_ruta, pg_temp.claves('carla', pg_temp.dia(1)));
  perform test.afirmar(pg_temp.fuera('carla') = 0 and pg_temp.por_enviar('carla') = 0, 'todo queda pagado por un solo camino');
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada' and not exists (select 1 from public.horas_extras_por_decidir() x where x.trabajador_id = pg_temp.id('carla')),
    'lo que el recibo sumó ya no espera');
  select x.id::text into v_ruta from public.horas_extras_decisiones x where x.rxh_personal_id = pg_temp.id('rec2') and x.anulado_en is null;
  perform set_config('prueba.x3', v_ruta, true);
  perform test.afirmar((select x.decision = 'PAGAR' and x.horas = 2 and x.horas_tramo1 = 2 and x.registrado_por = pg_temp.id('rrhh')
                          from public.horas_extras_decisiones x where x.id = pg_temp.id('x3')), 'y queda anotado con el recibo que las lleva');
  perform test.debe_fallar(format('select public.rrhh_anular_decision_horas_extras(%L, ''Se pagan en la planilla.'')', pg_temp.id('x3')),
    'mientras el recibo valga, esa decisión no se anula', 'ya van en su recibo por honorarios E001-671');
  -- El mismo envío, repetido; y con la casilla cambiada, no es el mismo.
  perform test.afirmar(pg_temp.registrar('rec2', 'carla', 'E001-671', pg_temp.dia(2), pg_temp.dia(1), current_setting('prueba.ruta2'), array['EXTRAS']) = pg_temp.id('rec2'),
    'el mismo envío repetido devuelve el recibo que ya quedó');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec2'', ''carla'', ''E001-671'', %L, %L, %L, null)', pg_temp.dia(2), pg_temp.dia(1), current_setting('prueba.ruta2')),
    'y sin la suma es otro', 'la primera vez que lo enviaste');
  -- Si deja de emitir, la planilla no vuelve a pagar lo que el recibo sumó.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), null, null, null, null, false);
  perform test.afirmar(pg_temp.por_enviar('carla') = 0, format('las extras del recibo no vuelven a la planilla: da %s', pg_temp.por_enviar('carla')));
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('carla'), current_setting('prueba.ruc'), 1200, 'QUINCENAL', false, true);
  -- El recibo anulado devuelve sus días y lo que sumaba.
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec2'), 'Se cargó con el número de otro recibo.');
  perform test.afirmar(pg_temp.fuera('carla') = 8 and pg_temp.sin_sumar('carla') = 'EXTRAS ' || pg_temp.dia(3) || ':2:25.00',
    format('anulado el recibo, esas horas y las extras vuelven a esperar: da %s y %s', pg_temp.fuera('carla'), pg_temp.sin_sumar('carla')));
  reset role;
end $$;
-- Contabilidad carga el que falta: dice que suma sin ver cuánto vale.
do $$
declare v_ruta text;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_ruta := pg_temp.recibo();
  perform pg_temp.registrar('rec3', 'carla', 'E001-672', pg_temp.dia(2), pg_temp.dia(1), v_ruta, pg_temp.claves('carla', pg_temp.dia(1)));
  perform test.afirmar(pg_temp.sin_sumar('carla') = 'nada', 'Contabilidad también puede decir que el recibo las suma');
  reset role;
  perform test.afirmar((select count(*) from public.horas_extras_decisiones x where x.rxh_personal_id = pg_temp.id('rec3') and x.anulado_en is null) = 1
                       and (select x.motivo_anulacion from public.horas_extras_decisiones x where x.id = pg_temp.id('x3')) = 'Va en su recibo por honorarios E001-672.',
    'la decisión del recibo anulado se cambia por la del nuevo, no se suma');
end $$;

-- ------------------------------------------------- 7. Lo que la planilla le restó de más
do $$
declare v_ruta text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.rrhh_decidir_horas_extras(pg_temp.id('x2'), pg_temp.id('juan'), pg_temp.dia(3), 'PAGAR');
  perform test.afirmar(pg_temp.por_enviar('juan') = 2, 'las extras de Juan se mandaron a pagar y esperan la planilla');
  -- Juan pasa a cobrar con recibo: la planilla ya le restó una tardanza, que después se justifica.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('juan'), current_setting('prueba.ruc3'), 2400, 'MENSUAL', false, true);
  perform test.afirmar(pg_temp.sin_sumar('juan') = 'EXTRAS ' || pg_temp.dia(3) || ':2:25.00',
    format('lo restado con razón no se devuelve; las extras que la planilla no alcanzó a pagar, sí se suman: da %s', pg_temp.sin_sumar('juan')));
  perform public.rrhh_justificar_tardanza((select a.id from public.asistencias a where a.trabajador_id = pg_temp.id('juan')), 'Tenía permiso por la mañana');
  perform test.afirmar(pg_temp.descuento('juan') = 0 and pg_temp.sin_sumar('juan') = 'TARDANZAS ' || date_trunc('month', pg_temp.dia(4))::date || ':-:120.00, EXTRAS ' || pg_temp.dia(3) || ':2:25.00',
    format('ninguna planilla se lo devuelve: le toca a su recibo. Da %s', pg_temp.sin_sumar('juan')));
  v_ruta := pg_temp.recibo('juan');
  perform pg_temp.registrar('rec4', 'juan', 'E001-673', pg_temp.dia(1), pg_temp.dia(1), v_ruta, pg_temp.claves('juan', pg_temp.dia(1)));
  perform test.afirmar(pg_temp.sin_sumar('juan') = 'nada' and pg_temp.descuento('juan') = 0, 'sumado al recibo, no se devuelve otra vez');
  perform test.afirmar((select t.descontado = 0 and t.documentos like '%PD-%' and t.documentos like '%recibo E001-673%' from public.rrhh_descuentos_de_tardanzas(pg_temp.dia(4)) t where t.trabajador_id = pg_temp.id('juan')),
    format('la página de Tardanzas nombra los dos documentos: da %s', (select t.documentos from public.rrhh_descuentos_de_tardanzas(pg_temp.dia(4)) t where t.trabajador_id = pg_temp.id('juan'))));
  perform test.afirmar((select x.motivo_anulacion from public.horas_extras_decisiones x where x.id = pg_temp.id('x2')) = 'Va en su recibo por honorarios E001-673.',
    'lo que se había mandado a la planilla pasa al recibo');
  -- Si deja de emitir, la planilla tampoco lo repite; y anulado el recibo, vuelve.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('juan'), null, null, null, null, false);
  perform test.afirmar(pg_temp.por_enviar('juan') = 0 and pg_temp.descuento('juan') = 0, 'nada de eso vuelve a la planilla');
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec4'), 'Se cargó con el número de otro recibo.');
  perform test.afirmar(pg_temp.por_enviar('juan') = 2 and pg_temp.descuento('juan') = -120,
    format('anulado el recibo, la planilla le paga las extras y le devuelve los S/ 120: da %s y %s', pg_temp.por_enviar('juan'), pg_temp.descuento('juan')));
  reset role;
end $$;

-- ------------------------------------------------- 8. El recibo y un pago de la oficina de los mismos días
do $$
declare v_ruta text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  -- A Olga, de la oficina, el pago del mes le restó su tardanza; después se anota que cobra con recibo.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('olga'), null, null, null, null, false);
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of1'), pg_temp.id('olga'), pg_temp.dia(4), pg_temp.dia(3), 2280, 0, null);
  perform test.afirmar((select sum(d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of1')) = 120, 'el pago de la oficina le restó su tardanza');
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('olga'), current_setting('prueba.ruc2'), 1500, 'MENSUAL', false, true);
  perform test.afirmar(pg_temp.sin_sumar('olga') = 'nada', format('lo restado con razón no se devuelve (da %s)', pg_temp.sin_sumar('olga')));
  v_ruta := pg_temp.recibo('olga');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec5'', ''olga'', ''E001-675'', %L, %L, %L, null, 1500)', pg_temp.dia(4), pg_temp.dia(1), v_ruta),
    'el recibo de esos mismos días lo haría devolver: no entra', 'en un pago de la oficina: el recibo no paga los mismos días');
  perform pg_temp.registrar('rec5', 'olga', 'E001-675', pg_temp.dia(2), pg_temp.dia(1), v_ruta, null, 1500);
  perform test.afirmar(pg_temp.sin_sumar('olga') = 'nada', 'desde el día siguiente a ese pago sí, y no hay nada que devolver');
  reset role;
end $$;

-- ------------------------------------------------- 9. Lo que se le devuelve aunque un recibo pague esos días
do $$
declare v uuid; k text; n integer := 3;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  foreach k in array array['sofia', 'tania'] loop
    n := n + 1;
    v := public.rrhh_guardar_trabajador(pg_temp.id(k), initcap(k), 'Prueba 670', '7067000' || n, 'Asistente',
           (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000670-0-0' || n, null);
    v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id(k), 2400);
    v := public.rrhh_guardar_planilla_trabajador(pg_temp.id(k), 'ADMINISTRATIVA');
  end loop;
  reset role;
end $$;
-- Sofía llegó tarde el día 4; Tania, el 4 y el 3.
insert into public.asistencias (id, trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, descuento, es_tardanza, registrado_por)
select gen_random_uuid(), pg_temp.id(q.k), pg_temp.dia(q.d), 'INGRESO', now() - q.d * interval '1 day', '08:40', 40, 0, true, pg_temp.id('rrhh')
  from (values ('sofia', 4), ('tania', 4), ('tania', 3)) q(k, d);
do $$
declare v_ruta text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  -- A Sofía el pago del día 3 le resta la tardanza y un permiso de dos horas del día 4. El 4 se registra
  -- después, cuando ya cobra con recibo: solo para el costeo.
  perform public.rrhh_registrar_permiso(pg_temp.id('pm1'), pg_temp.id('sofia'), pg_temp.dia(4), 2, 'Trámite personal por la tarde.');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), pg_temp.id('pm1'));
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of2'), pg_temp.id('sofia'), pg_temp.dia(3), pg_temp.dia(3), 300, 0, null);
  perform test.afirmar((select sum(d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of2')) = 140, 'el pago le restó la tardanza (120) y el permiso (20)');
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('sofia'), current_setting('prueba.ruc4'), 1500, 'MENSUAL', false, true);
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of3'), pg_temp.id('sofia'), pg_temp.dia(4), pg_temp.dia(4), 80, 0, null);
  perform test.afirmar(not exists (select 1 from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of3')), 'el registro para el costeo no resta ni devuelve');
  perform pg_temp.registrar('rec6', 'sofia', 'E001-676', pg_temp.dia(4), pg_temp.dia(4), pg_temp.recibo('sofia'), null, 1500);
  perform test.afirmar(pg_temp.sin_sumar('sofia') = 'TARDANZAS ' || date_trunc('month', pg_temp.dia(4))::date || ':-:120.00',
    format('ese registro no traba el recibo del mismo día, y la tardanza que paga el recibo se devuelve en el siguiente (da %s)', pg_temp.sin_sumar('sofia')));
  -- El permiso se anula cuando ese día ya lo paga un recibo: lo restado se devuelve igual.
  perform public.rrhh_anular_permiso(pg_temp.id('pm1'), 'Al final no salió: se quedó a trabajar.');
  perform test.afirmar(pg_temp.sin_sumar('sofia') like '%PERMISO ' || pg_temp.dia(4) || ':%:20.00',
    format('lo restado por el permiso anulado también espera su recibo (da %s)', pg_temp.sin_sumar('sofia')));

  -- A Tania el pago de esos dos días le restó dos tardanzas, y una se justificó: le tocan S/ 120. El recibo
  -- de los mismos días le haría devolver otros S/ 120 por la que se le restó bien.
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of4'), pg_temp.id('tania'), pg_temp.dia(4), pg_temp.dia(3), 600, 0, null);
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('tania'), current_setting('prueba.ruc5'), 1500, 'MENSUAL', false, true);
  perform public.rrhh_justificar_tardanza((select a.id from public.asistencias a where a.trabajador_id = pg_temp.id('tania') and a.fecha = pg_temp.dia(3)), 'Tenía permiso por la mañana');
  perform test.afirmar(pg_temp.sin_sumar('tania') = 'TARDANZAS ' || date_trunc('month', pg_temp.dia(4))::date || ':-:120.00', format('la justificada se le devuelve (da %s)', pg_temp.sin_sumar('tania')));
  v_ruta := pg_temp.recibo('tania');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec7'', ''tania'', ''E001-677'', %L, %L, %L, pg_temp.claves(''tania'', %L), 1620)', pg_temp.dia(4), pg_temp.dia(1), v_ruta, pg_temp.dia(1)),
    'aunque lo que devolvería de nuevo sea lo mismo que ya marcó', 'en un pago de la oficina: el recibo no paga los mismos días');
  perform pg_temp.registrar('rec7', 'tania', 'E001-677', pg_temp.dia(2), pg_temp.dia(1), v_ruta, pg_temp.claves('tania', pg_temp.dia(1)), 1620);
  perform test.afirmar(pg_temp.sin_sumar('tania') = 'nada', format('con los días que no pagó la oficina, entra y no queda nada (da %s)', pg_temp.sin_sumar('tania')));
  reset role;
end $$;

-- Uma: el pago del día 4 no le restó nada, porque su tardanza se anotó después; se la restó el del día 3.
do $$
declare v uuid;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  v := public.rrhh_guardar_trabajador(pg_temp.id('uma'), 'Uma', 'Prueba 670', '70670006', 'Asistente', (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00',
         'Banco de Pruebas', 'AHORROS', '191-0000670-0-06', null);
  v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('uma'), 2400);
  v := public.rrhh_guardar_planilla_trabajador(pg_temp.id('uma'), 'ADMINISTRATIVA');
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of5'), pg_temp.id('uma'), pg_temp.dia(4), pg_temp.dia(4), 300, 0, null);
  reset role;
end $$;
insert into public.asistencias (id, trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, descuento, es_tardanza, registrado_por)
values (gen_random_uuid(), pg_temp.id('uma'), pg_temp.dia(4), 'INGRESO', now() - 4 * interval '1 day', '08:40', 40, 0, true, pg_temp.id('rrhh'));
do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('of6'), pg_temp.id('uma'), pg_temp.dia(3), pg_temp.dia(3), 300, 0, null);
  perform test.afirmar(not exists (select 1 from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of5'))
                       and (select sum(d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = pg_temp.id('of6')) = 120, 'la tardanza del día 4 la restó el pago siguiente');
  reset role;
end $$;
-- Aquí todo lleva la misma hora: los dos pagos se registraron antes de que emitiera recibos.
set local session_replication_role = replica;
update public.oficina_pagos set creado_en = creado_en - interval '1 hour' where trabajador_id = pg_temp.id('uma');
set local session_replication_role = origin;
do $$
declare v_ruta text;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('uma'), current_setting('prueba.ruc6'), 1500, 'MENSUAL', false, true);
  v_ruta := pg_temp.recibo('uma');
  perform test.debe_fallar(format('select pg_temp.registrar(''rec8'', ''uma'', ''E001-678'', %L, %L, %L, null, 1500)', pg_temp.dia(4), pg_temp.dia(4), v_ruta),
    'el día que ya le pagó la oficina no lo paga un recibo, aunque la tardanza la restara el pago siguiente', 'en un pago de la oficina: el recibo no paga los mismos días');
  perform test.afirmar(pg_temp.sin_sumar('uma') = 'nada', format('y no hay nada que devolverle (da %s)', pg_temp.sin_sumar('uma')));
  reset role;
end $$;

\echo 670 quien cobra con recibo no va en la planilla diaria: ok
rollback;
