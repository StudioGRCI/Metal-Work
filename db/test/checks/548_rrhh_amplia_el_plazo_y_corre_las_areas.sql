-- Recursos Humanos amplía el plazo de un área y las siguientes se corren solas
-- (migración 20261204620000, entrega 2 del plan del 2026-12-04).
--   * La vista previa dice qué se corre y no cambia nada.
--   * Al confirmar: la ampliada crece; la que empieza cuando ella terminaba o
--     después se corre los mismos días hábiles, con sus actividades; la que ya
--     empezó corre solo su fin; la paralela y la terminada no se tocan.
--   * Cada movida queda en el historial con el motivo, y al área le llega el aviso.
--   * Sin motivo no; con la fecha vista vieja (doble envío) no; acortar no.
--   * Solo Recursos Humanos: el supervisor, Diseño y Gerencia no amplían.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'DISENO:DIS', 'GERENTE:GER', 'SUPERVISOR:MTZ', 'SUPERVISOR:PRD', 'SUPERVISOR:ACB'] loop
    if split_part(v, ':', 1) = 'SUPERVISOR' then
      select u.id into v_id from public.usuarios u
        join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
        join public.areas a on a.id = u.area_id and a.codigo = split_part(v, ':', 2)
       where u.activo limit 1;
      if found then
        perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
        continue;
      end if;
    end if;
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.548@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 548', lower(replace(v, ':', '.')) || '.548@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'PRD', 'ACB'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;
  perform set_config('prueba.codigo', 'CHK548_SR_O4_1_26/31', true);
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Los días del plan son días de taller, contados desde hoy: así las fechas de las
-- etapas no caen en domingo ni feriado según el día en que se corra la prueba.
-- Los días sin taller se buscan aparte, en las secciones 6 y 7. El 0 es hoy, sea
-- o no de taller: es el día en que se marca lo que ya empezó.
create or replace function pg_temp.dia(p_mas int) returns date language sql as $$
  select case when p_mas = 0 then current_setting('prueba.hoy')::date
              else public.sumar_dias_habiles(current_setting('prueba.hoy')::date, p_mas) end;
$$;
create or replace function pg_temp.etapa(p_id text) returns public.codigo_etapas language sql as $$
  select * from public.codigo_etapas where id = current_setting('prueba.' || p_id)::uuid;
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ============================================ 1. RR. HH. reparte: cinco etapas
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.e1', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Habilitado', pg_temp.id('mtz'),
  pg_temp.dia(2), pg_temp.dia(12))::text, true);
select set_config('prueba.e2', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.dia(13), pg_temp.dia(20))::text, true);
select set_config('prueba.e3', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Pintura', pg_temp.id('acb'),
  pg_temp.dia(21), pg_temp.dia(25))::text, true);
-- En paralelo con Habilitado: empieza antes de que Habilitado termine.
select set_config('prueba.e4', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Piso', pg_temp.id('prd'),
  pg_temp.dia(5), pg_temp.dia(15))::text, true);
select set_config('prueba.e5', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Revisión', pg_temp.id('mtz'),
  pg_temp.dia(26), pg_temp.dia(27))::text, true);
reset role;

-- Producción arma su cronograma en Ensamblaje; Acabados ya empezó Pintura; Maestranza ya terminó la revisión.
select pg_temp.como('supervisor_prd');
set local role authenticated;
select set_config('prueba.a1', public.guardar_actividad_cronograma(null, pg_temp.id('e2'), 'Armado del piso',
  pg_temp.dia(14), pg_temp.dia(16), null)::text, true);
reset role;
select pg_temp.como('supervisor_acb');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('e3'), 'INICIO', pg_temp.dia(0), null);
reset role;
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('e5'), 'INICIO', pg_temp.dia(0), null);
select public.marcar_etapa_codigo(pg_temp.id('e5'), 'FIN', pg_temp.dia(0), null);
reset role;

-- Lo esperado sale del calendario laboral, no se escribe a mano.
select set_config('prueba.nuevo_fin', public.sumar_dias_habiles(pg_temp.dia(12), 3)::text, true);
select set_config('prueba.n', public.dias_habiles_entre(pg_temp.dia(12), current_setting('prueba.nuevo_fin')::date)::text, true);

-- ============================================ 2. La vista previa no cambia nada
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
create temp table previa on commit drop as
  select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 3, null, pg_temp.dia(12), false);
select test.afirmar(
  (select string_agg(nombre || '=' || como, ',' order by inicio_antes) from previa where como <> 'CODIGO')
    = 'Habilitado=AMPLIADA,Ensamblaje=SE_CORRE,Pintura=SOLO_FIN',
  'la vista previa: Habilitado se amplía, Ensamblaje se corre, Pintura (empezada) solo su fin; la paralela y la terminada no salen');
select test.afirmar(
  (select fin_despues = current_setting('prueba.nuevo_fin')::date from previa where como = 'AMPLIADA')
  and (select actividades = 1 and inicio_despues = public.sumar_dias_habiles(pg_temp.dia(13), current_setting('prueba.n')::int)
         from previa where nombre = 'Ensamblaje'),
  'la vista previa dice las fechas nuevas y cuántas actividades se corren');
reset role;
select test.afirmar((pg_temp.etapa('e1')).fin_plan = pg_temp.dia(12) and (pg_temp.etapa('e2')).inicio_plan = pg_temp.dia(13),
  'ver qué se corre no cambia nada');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;

-- ============================================ 3. Lo que no se deja
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 3, '', pg_temp.dia(12), true)$q$,
  'sin motivo no se amplía', 'Escribe por qué se amplía');
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 3, 'Llegó tarde la plancha', pg_temp.dia(11), true)$q$,
  'con la fecha vista vieja no se amplía', 'ya cambió');
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), pg_temp.dia(10), null, 'Se adelanta', pg_temp.dia(12), true)$q$,
  'acortar no va por aquí', 'Para acortar el plazo usa');
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('a1'), null, 2, 'Más días', null, true)$q$,
  'una actividad no se amplía por aquí', 'actividad del cronograma');
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e5'), null, 2, 'Más días', null, true)$q$,
  'la terminada no se amplía', 'ya terminó');

-- ============================================ 4. Ampliar: tres días hábiles más
select count(*) as cuantas from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 3, 'Llegó tarde la plancha', pg_temp.dia(12), true);
reset role;
select test.afirmar((pg_temp.etapa('e1')).fin_plan = current_setting('prueba.nuevo_fin')::date
                    and (pg_temp.etapa('e1')).inicio_plan = pg_temp.dia(2),
  'Habilitado termina tres días hábiles después, con el mismo inicio');
select test.afirmar(
  (pg_temp.etapa('e2')).inicio_plan = public.sumar_dias_habiles(pg_temp.dia(13), current_setting('prueba.n')::int)
  and (pg_temp.etapa('e2')).fin_plan = public.sumar_dias_habiles(pg_temp.dia(20), current_setting('prueba.n')::int),
  'Ensamblaje se corre los mismos días hábiles, inicio y fin');
select test.afirmar(
  (pg_temp.etapa('a1')).inicio_plan = public.sumar_dias_habiles(pg_temp.dia(14), current_setting('prueba.n')::int)
  and (pg_temp.etapa('a1')).fin_plan = public.sumar_dias_habiles(pg_temp.dia(16), current_setting('prueba.n')::int),
  'su actividad del cronograma se corre igual y sigue dentro del plazo');
select test.afirmar(
  (pg_temp.etapa('e3')).inicio_plan = pg_temp.dia(21)
  and (pg_temp.etapa('e3')).fin_plan = public.sumar_dias_habiles(pg_temp.dia(25), current_setting('prueba.n')::int),
  'Pintura, que ya empezó, corre solo su fecha comprometida');
select test.afirmar((pg_temp.etapa('e4')).inicio_plan = pg_temp.dia(5) and (pg_temp.etapa('e4')).fin_plan = pg_temp.dia(15),
  'la etapa en paralelo no se mueve');
select test.afirmar((pg_temp.etapa('e5')).inicio_plan = pg_temp.dia(26) and (pg_temp.etapa('e5')).fin_plan = pg_temp.dia(27),
  'la terminada no se toca');
select test.afirmar(
  (select count(*) from public.codigo_etapa_cambios_de_fecha c
    where c.etapa_id in (pg_temp.id('e1'), pg_temp.id('e2'), pg_temp.id('e3')) and c.motivo like '%Llegó tarde la plancha%') = 3
  and (select motivo from public.codigo_etapa_cambios_de_fecha where etapa_id = pg_temp.id('e2')) like 'Se amplió «Habilitado»%',
  'cada movida queda en el historial con el mismo motivo, y la corrida dice por cuál');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('supervisor_prd') and n.origen_id = pg_temp.id('e2')
            and n.cuerpo like '%Llegó tarde la plancha%')
  and exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('supervisor_acb') and n.origen_id = pg_temp.id('e3')),
  'a cada área le llega el aviso con el motivo');

-- El mismo envío otra vez (doble toque con «+3 días»): no amplía dos veces.
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 3, 'Llegó tarde la plancha', pg_temp.dia(12), true)$q$,
  'el mismo envío repetido no amplía otra vez: dice que ya quedó', 'ya quedó la primera vez que la enviaste');
reset role;

-- ============================================ 5. Solo Recursos Humanos
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 2, 'Me falta tiempo', null, false)$q$,
  'el supervisor no amplía su plazo ni ve la vista previa', 'permiso');
reset role;
select pg_temp.como('diseno_dis');
set local role authenticated;
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 2, 'Más días', null, true)$q$,
  'Diseño no amplía', 'permiso');
reset role;
select pg_temp.como('gerente_ger');
set local role authenticated;
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 2, 'Más días', null, true)$q$,
  'Gerencia consulta, no amplía', 'permiso');
reset role;

-- ============================================ 6. Los casos que encontró la auditoría
-- Otro código: A termina la víspera de un día sin taller y B empieza ese día; C
-- no tiene «Empieza»; D no empezó, pero una actividad de su cronograma sí.
select set_config('prueba.domingo', (select min(d)::text from generate_series(pg_temp.dia(6), pg_temp.dia(13), interval '1 day') g(d)
                                       where not public.es_laborable(d::date) and public.es_laborable(d::date - 1)), true);
select set_config('prueba.b_fin', (current_setting('prueba.domingo')::date - 1)::text, true);
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.b_a', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_2_26/32', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.dia(2), current_setting('prueba.b_fin')::date)::text, true);
select set_config('prueba.b_b', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_2_26/32', 'Ensamblaje', pg_temp.id('prd'),
  current_setting('prueba.domingo')::date, current_setting('prueba.domingo')::date + 6)::text, true);
select set_config('prueba.b_c', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_2_26/32', 'Pintura', pg_temp.id('acb'),
  null, pg_temp.dia(40))::text, true);
select set_config('prueba.b_d', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_2_26/32', 'Piso', pg_temp.id('prd'),
  pg_temp.dia(13), pg_temp.dia(20))::text, true);
reset role;
select pg_temp.como('supervisor_prd');
set local role authenticated;
select set_config('prueba.b_d1', public.guardar_actividad_cronograma(null, pg_temp.id('b_d'), 'Corte de perfiles',
  pg_temp.dia(14), pg_temp.dia(15), null)::text, true);
select public.marcar_etapa_codigo(pg_temp.id('b_d1'), 'INICIO', pg_temp.dia(0), null);
reset role;

select set_config('prueba.b_n', public.dias_habiles_entre(current_setting('prueba.b_fin')::date,
                                                              public.sumar_dias_habiles(current_setting('prueba.b_fin')::date, 2))::text, true);
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
create temp table corrida on commit drop as
  select * from public.ampliar_plazo_de_etapa(pg_temp.id('b_a'), null, 2, 'Faltan los perfiles', current_setting('prueba.b_fin')::date, true);
-- Otro motivo con la fecha vieja no es el mismo envío: es otra pestaña.
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('b_a'), null, 2, 'Otro motivo distinto', current_setting('prueba.b_fin')::date, true)$q$,
  'con otro motivo y la fecha vieja no es el mismo envío: ya cambió', 'ya cambió');
reset role;
select test.afirmar(
  (pg_temp.etapa('b_b')).inicio_plan = public.sumar_dias_habiles(public.sumar_dias_habiles(current_setting('prueba.domingo')::date, 0), current_setting('prueba.b_n')::int)
  and (pg_temp.etapa('b_b')).inicio_plan > (pg_temp.etapa('b_a')).fin_plan,
  'la que empezaba un día sin taller se cuenta desde el día de taller siguiente: no se monta sobre la ampliada');
select test.afirmar((pg_temp.etapa('b_c')).inicio_plan is null
                    and (pg_temp.etapa('b_c')).fin_plan = public.sumar_dias_habiles(pg_temp.dia(40), current_setting('prueba.b_n')::int),
  'la que no tiene «Empieza» y termina después también se corre');
select test.afirmar((select como from corrida where etapa_id = pg_temp.id('b_d')) = 'SOLO_FIN'
                    and (pg_temp.etapa('b_d')).inicio_plan = pg_temp.dia(13)
                    and (pg_temp.etapa('b_d1')).inicio_plan = pg_temp.dia(14),
  'la que tiene una actividad ya empezada cuenta como empezada: corre solo su fin y la actividad se queda');
select test.afirmar((select fin_antes = pg_temp.dia(40) and fin_despues = (pg_temp.etapa('b_c')).fin_plan
                       from corrida where como = 'CODIGO'),
  'la última fila dice dónde terminaba el código y dónde termina ahora');

-- Una etapa sin área no se puede correr: se dice cuál, antes de mover nada.
insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
values ('CHK548_SR_O4_2_26/32', 9, 'Prueba de ruta', null, pg_temp.dia(60), pg_temp.dia(61), pg_temp.id('recursos_humanos_rrh'));
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('b_a'), null, 1, 'Más días', null, false)$q$,
  'una etapa sin área se nombra antes de ampliar', 'dale con «Cambiar» un área que trabaje a «Prueba de ruta»');
reset role;

-- ============================================ 7. Días sin taller y envíos parecidos (segunda vuelta)
-- Un código con una actividad entera en un día sin taller y una etapa de un día sin taller.
select set_config('prueba.libre', (select min(d)::text from generate_series(pg_temp.dia(14), pg_temp.dia(40), interval '1 day') g(d)
                                     where not public.es_laborable(d::date) and public.es_laborable(d::date - 1)), true);
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.c_a', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_3_26/33', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.dia(2), pg_temp.dia(12))::text, true);
select set_config('prueba.c_b', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_3_26/33', 'Ensamblaje', pg_temp.id('prd'),
  current_setting('prueba.libre')::date - 1, current_setting('prueba.libre')::date + 5)::text, true);
select set_config('prueba.c_c', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_3_26/33', 'Rotulado', pg_temp.id('acb'),
  current_setting('prueba.libre')::date, current_setting('prueba.libre')::date)::text, true);
reset role;
select pg_temp.como('supervisor_prd');
set local role authenticated;
select set_config('prueba.c_b1', public.guardar_actividad_cronograma(null, pg_temp.id('c_b'), 'Soldadura en día libre',
  current_setting('prueba.libre')::date, current_setting('prueba.libre')::date, null)::text, true);
reset role;
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
-- Una fecha nueva que no suma días de taller lo dice aparte: D termina el día
-- antes de uno sin taller y se «amplía» hasta ese día.
select set_config('prueba.vispera', (select min(d)::text from generate_series(pg_temp.dia(50), pg_temp.dia(80), interval '1 day') g(d)
                                       where public.es_laborable(d::date) and not public.es_laborable(d::date + 1)), true);
select set_config('prueba.c_d', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_3_26/33', 'Armado', pg_temp.id('mtz'),
  pg_temp.dia(45), current_setting('prueba.vispera')::date)::text, true);
select set_config('prueba.c_e', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_3_26/33', 'Acabado final', pg_temp.id('prd'),
  current_setting('prueba.vispera')::date + 2, current_setting('prueba.vispera')::date + 6)::text, true);
select test.afirmar(
  (select como from public.ampliar_plazo_de_etapa(pg_temp.id('c_d'), current_setting('prueba.vispera')::date + 1, null, null, null, false)
    where etapa_id = pg_temp.id('c_e')) = 'SIN_DIAS',
  'una fecha nueva que no suma días de taller no corre a nadie, y lo dice aparte');
select count(*) from public.ampliar_plazo_de_etapa(pg_temp.id('c_a'), null, 1, 'Faltan los perfiles', pg_temp.dia(12), true);
-- Otra fecha pedida, con el mismo motivo y la fecha vieja: no es el mismo envío.
select test.debe_fallar($q$select * from public.ampliar_plazo_de_etapa(pg_temp.id('c_a'), null, 5, 'Faltan los perfiles', pg_temp.dia(12), true)$q$,
  'otra fecha pedida con el mismo motivo no es «ya quedó»: ya cambió', 'ya cambió');
reset role;
select test.afirmar((pg_temp.etapa('c_b1')).fin_plan >= (pg_temp.etapa('c_b1')).inicio_plan
                    and (pg_temp.etapa('c_b1')).fin_plan <= (pg_temp.etapa('c_b')).fin_plan
                    and (pg_temp.etapa('c_b1')).inicio_plan >= (pg_temp.etapa('c_b')).inicio_plan,
  'la actividad de un día sin taller se corre sin quedar al revés y dentro del plazo de su etapa');
select test.afirmar((pg_temp.etapa('c_c')).fin_plan >= (pg_temp.etapa('c_c')).inicio_plan
                    and (pg_temp.etapa('c_c')).inicio_plan > current_setting('prueba.libre')::date,
  'la etapa de un día sin taller se corre sin quedar al revés');

-- Una etapa con «Empieza» y sin fecha comprometida: su actividad se corre entera, no queda de un día.
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.d_a', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_4_26/34', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.dia(2), pg_temp.dia(12))::text, true);
select set_config('prueba.d_b', public.guardar_etapa_codigo(null, 'CHK548_SR_O4_4_26/34', 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.dia(13), null)::text, true);
reset role;
select pg_temp.como('supervisor_prd');
set local role authenticated;
select set_config('prueba.d_b1', public.guardar_actividad_cronograma(null, pg_temp.id('d_b'), 'Soldadura',
  pg_temp.dia(14), pg_temp.dia(18), null)::text, true);
reset role;
select set_config('prueba.d_dias', public.dias_habiles_entre(pg_temp.dia(14), pg_temp.dia(18))::text, true);
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select count(*) from public.ampliar_plazo_de_etapa(pg_temp.id('d_a'), null, 2, 'Faltan los perfiles', pg_temp.dia(12), true);
reset role;
select test.afirmar(
  public.dias_habiles_entre((pg_temp.etapa('d_b1')).inicio_plan, (pg_temp.etapa('d_b1')).fin_plan) = current_setting('prueba.d_dias')::int
  and (pg_temp.etapa('d_b1')).inicio_plan > pg_temp.dia(14),
  'la actividad de una etapa sin fecha comprometida se corre con sus mismos días');

rollback;
