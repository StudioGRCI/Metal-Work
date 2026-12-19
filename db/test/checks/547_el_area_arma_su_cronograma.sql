-- Cada área arma su cronograma de actividades dentro del plazo que Recursos
-- Humanos le dio, conectado o no a los planos de Diseño (migración
-- 20261204200000, entrega 1 del plan del 2026-12-04).
--   * La actividad (subetapa) cabe en el plazo de su etapa, y nace con sus dos fechas.
--   * Lleva uno, varios o ningún plano vigente de su código y su área.
--   * Solo el supervisor de esa área la arma; los demás consultan, y Recursos
--     Humanos ve que hay plano, no cuál. Quien no ve códigos no ve los enlaces.
--   * El plano que sale de la actividad queda soltado, no se borra; sin lista,
--     los planos no se tocan.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Esta prueba mira el candado de antes (regla 10 de «Entre áreas» en «Frena»).
-- Con la regla en «Avisa», desde la 20261228100000, la prueba es el check 585.
select public.cambiar_regla_entre_areas('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'FRENA', null, 'Prueba de un check: mira el candado de antes.');

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'DISENO:DIS', 'SUPERVISOR:MTZ', 'SUPERVISOR:ACB', 'GERENTE:GER', 'VENDEDOR:VTA'] loop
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
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.547@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 547', lower(replace(v, ':', '.')) || '.547@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'ACB'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;
  perform set_config('prueba.codigo', 'CHK547_SR_O4_1_26/30', true);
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
create or replace function pg_temp.dia(p_mas int) returns date language sql as $$
  select current_setting('prueba.hoy')::date + p_mas;
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Los planos de Diseño del código: dos de Maestranza, uno anulado de Maestranza
-- y uno de Acabados. Se cargan a mano: cómo los sube Diseño no es lo que se prueba.
do $$
declare v_dis uuid := current_setting('prueba.diseno_dis')::uuid;
begin
  insert into public.codigo_planos (id, codigo_interno, numero, nombre, area_id, creado_por) values
    (gen_random_uuid(), current_setting('prueba.codigo'), '001', 'Chasis', current_setting('prueba.mtz')::uuid, v_dis),
    (gen_random_uuid(), current_setting('prueba.codigo'), '002', 'Largueros', current_setting('prueba.mtz')::uuid, v_dis),
    (gen_random_uuid(), current_setting('prueba.codigo'), '003', 'Puertas', current_setting('prueba.acb')::uuid, v_dis);
  insert into public.codigo_planos (codigo_interno, numero, nombre, area_id, creado_por, anulado_en, anulado_por, motivo_anulacion)
  values (current_setting('prueba.codigo'), '004', 'Chasis viejo', current_setting('prueba.mtz')::uuid, v_dis, now(), v_dis, 'Lo reemplaza el 001');
  perform set_config('prueba.p1', (select id::text from public.codigo_planos where codigo_interno = current_setting('prueba.codigo') and numero = '001'), true);
  perform set_config('prueba.p2', (select id::text from public.codigo_planos where codigo_interno = current_setting('prueba.codigo') and numero = '002'), true);
  perform set_config('prueba.p3', (select id::text from public.codigo_planos where codigo_interno = current_setting('prueba.codigo') and numero = '003'), true);
  perform set_config('prueba.p4', (select id::text from public.codigo_planos where codigo_interno = current_setting('prueba.codigo') and numero = '004'), true);
end $$;

-- ============================================ 1. Recursos Humanos da el plazo: 11 días
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.e1', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Habilitado', pg_temp.id('mtz'),
  pg_temp.dia(2), pg_temp.dia(12))::text, true);
select set_config('prueba.e2', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Pintura', pg_temp.id('acb'),
  pg_temp.dia(13), pg_temp.dia(16))::text, true);
reset role;

-- ============================================ 2. El supervisor arma su cronograma
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select set_config('prueba.a1', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Corte de planchas',
  pg_temp.dia(2), pg_temp.dia(5), array[pg_temp.id('p1'), pg_temp.id('p2')])::text, true);
select set_config('prueba.a2', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Orden del taller',
  pg_temp.dia(6), pg_temp.dia(6), null)::text, true);
select test.afirmar(
  (select array_agg(plano_id order by plano_id) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1'))
    = (select array_agg(x order by x) from unnest(array[pg_temp.id('p1'), pg_temp.id('p2')]) x)
  and not exists (select 1 from public.codigo_etapa_planos where etapa_id = pg_temp.id('a2')),
  'la actividad lleva los dos planos que eligió; la otra va sin plano');
select test.afirmar(
  (select padre_id = pg_temp.id('e1') and de_area and inicio_plan = pg_temp.dia(2) and fin_plan = pg_temp.dia(5)
     from public.codigo_etapas where id = pg_temp.id('a1')),
  'la actividad es una subetapa del área, con sus fechas');

-- Fuera del plazo, no.
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Antes de tiempo',
  pg_temp.dia(1), pg_temp.dia(4), null)$q$, 'no empieza antes del inicio de su etapa', 'fuera del plazo');
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Se pasa',
  pg_temp.dia(10), pg_temp.dia(13), null)$q$, 'no termina después de la fecha comprometida', 'pide a Recursos Humanos');
select test.debe_fallar($q$select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas',
  pg_temp.dia(2), pg_temp.dia(20), array[pg_temp.id('p1')])$q$, 'ni corregida para salirse', 'fuera del plazo');
-- Ni por la puerta de siempre.
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, null, pg_temp.id('e1'), null, 'Por la otra puerta', pg_temp.dia(0), pg_temp.dia(3))$q$,
  'la regla vale también para guardar_etapa_de_area', 'fuera del plazo');
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, null, pg_temp.id('e1'), null, 'Sin fechas por la otra puerta', null, null)$q$,
  'por la puerta de siempre tampoco nace sin fechas', 'empieza y el día en que termina');
select test.debe_fallar($q$select public.guardar_etapa_de_area(pg_temp.id('a2'), null, null, null, 'Orden del taller', null, null)$q$,
  'ni se le quitan las fechas al corregirla', 'empieza y el día en que termina');
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Sin fechas', null, null, null)$q$,
  'la actividad del cronograma nace con sus dos fechas', 'empieza y el día en que termina');

select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Al revés', pg_temp.dia(5), pg_temp.dia(3), null)$q$,
  'no termina antes de empezar, dicho con las palabras de la actividad', 'termina antes de empezar');

-- Solo planos vigentes de su código y de su área.
select test.debe_fallar($q$select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas',
  pg_temp.dia(2), pg_temp.dia(5), array[pg_temp.id('p3')])$q$, 'no conecta un plano de Acabados', 'El plano 003');
select test.debe_fallar($q$select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas',
  pg_temp.dia(2), pg_temp.dia(5), array[pg_temp.id('p4')])$q$, 'ni uno anulado', 'El plano 004');
select test.afirmar((select count(*) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1') and soltado_en is null) = 2,
  'un rechazo no toca los planos que tenía');
-- Sin lista (la pantalla no pudo leerlos), los planos se quedan.
select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas', pg_temp.dia(2), pg_temp.dia(5), null);
select test.afirmar((select count(*) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1') and soltado_en is null) = 2,
  'corregir sin lista de planos no suelta ninguno');

-- Corregir reemplaza la lista: queda solo el 001.
select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas y largueros',
  pg_temp.dia(3), pg_temp.dia(5), array[pg_temp.id('p1')]);
select test.afirmar(
  (select array_agg(plano_id) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1') and soltado_en is null) = array[pg_temp.id('p1')]
  and (select nombre = 'Corte de planchas y largueros' and inicio_plan = pg_temp.dia(3) from public.codigo_etapas where id = pg_temp.id('a1')),
  'corregir cambia el nombre, las fechas y la lista de planos');
select test.afirmar(
  (select soltado_en is not null from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1') and plano_id = pg_temp.id('p2')),
  'el plano que sale queda soltado, no se borra');
-- Volver a elegirlo lo trae de vuelta, sin otra fila.
select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas y largueros',
  pg_temp.dia(3), pg_temp.dia(5), array[pg_temp.id('p1'), pg_temp.id('p2')]);
select test.afirmar(
  (select count(*) = 2 and bool_and(soltado_en is null) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1')),
  'el plano elegido otra vez vuelve a la actividad, en la misma fila');
select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Corte de planchas y largueros',
  pg_temp.dia(3), pg_temp.dia(5), array[pg_temp.id('p1')]);

-- No es la etapa de Recursos Humanos ni la de otra área.
select test.debe_fallar($q$select public.guardar_actividad_cronograma(pg_temp.id('e1'), null, 'Habilitado', pg_temp.dia(2), pg_temp.dia(12), null)$q$,
  'la etapa de Recursos Humanos no es una actividad', 'no es una actividad');
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e2'), 'Pintar', pg_temp.dia(13), pg_temp.dia(14), null)$q$,
  'no arma el cronograma de Acabados', 'su cronograma lo arma su supervisor');
-- Los planos no se escriben a mano.
select test.debe_fallar($q$insert into public.codigo_etapa_planos (etapa_id, plano_id) values (pg_temp.id('a2'), pg_temp.id('p2'))$q$,
  'la tabla no se escribe a mano', 'permission denied');
-- Quitar una actividad suelta sus planos: nada cuenta un plano por una actividad que ya no está.
select set_config('prueba.a3', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Se quita',
  pg_temp.dia(7), pg_temp.dia(8), array[pg_temp.id('p2')])::text, true);
select public.quitar_etapa_codigo(pg_temp.id('a3'));
select test.afirmar(
  not exists (select 1 from public.codigo_etapa_planos where etapa_id = pg_temp.id('a3') and soltado_en is null)
  and exists (select 1 from public.codigo_etapa_planos where etapa_id = pg_temp.id('a3')),
  'la actividad quitada suelta sus planos, sin borrarlos');
-- Marcar el avance real sigue igual.
select public.marcar_etapa_codigo(pg_temp.id('a1'), 'INICIO', pg_temp.dia(0), null);
select test.afirmar((select inicio_real = pg_temp.dia(0) from public.codigo_etapas where id = pg_temp.id('a1')),
  'marcar cuándo empezó no pasa por la regla del plazo');
reset role;

-- ============================================ 3. Los que consultan
select pg_temp.como('supervisor_acb');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_actividad_cronograma(pg_temp.id('a1'), null, 'Ajena', pg_temp.dia(3), pg_temp.dia(5), null)$q$,
  'el supervisor de otra área no corrige la actividad', 'otra área');
reset role;

select pg_temp.como('diseno_dis');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'De Diseño', pg_temp.dia(3), pg_temp.dia(5), null)$q$,
  'Diseño no arma cronogramas', 'supervisor de esa área');
select test.afirmar((select count(*) from public.codigo_etapa_planos e join public.codigo_planos p on p.id = e.plano_id
                      where e.etapa_id = pg_temp.id('a1') and p.numero = '001') = 1,
  'Diseño ve qué plano lleva la actividad');
reset role;

select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'De RR. HH.', pg_temp.dia(3), pg_temp.dia(5), null)$q$,
  'Recursos Humanos no arma el cronograma del área', 'supervisor de esa área');
select test.afirmar(
  (select count(*) from public.codigo_etapa_planos where etapa_id = pg_temp.id('a1') and soltado_en is null) = 1
  and not exists (select 1 from public.codigo_planos where codigo_interno = current_setting('prueba.codigo')),
  'Recursos Humanos ve que la actividad lleva un plano, pero no el plano');
-- Achicar el plazo del área no se frena por las actividades de adentro.
select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Habilitado', pg_temp.id('mtz'), pg_temp.dia(2), pg_temp.dia(4),
  'Se adelanta la entrega');
reset role;
select test.afirmar((select fin_plan from public.codigo_etapas where id = pg_temp.id('e1')) = pg_temp.dia(4),
  'Recursos Humanos acorta el plazo aunque una actividad quede fuera: la pantalla lo dice');

select pg_temp.como('gerente_ger');
set local role authenticated;
select test.afirmar((select count(*) from public.codigo_etapa_planos e join public.codigo_planos p on p.id = e.plano_id
                      where e.etapa_id = pg_temp.id('a1') and e.soltado_en is null and p.numero = '001') = 1,
  'Gerencia consulta qué plano lleva la actividad');
reset role;

select pg_temp.como('vendedor_vta');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.codigo_etapa_planos where etapa_id in (pg_temp.id('a1'), pg_temp.id('a2'))),
  'quien no ve los códigos no ve los planos de las actividades');
reset role;

-- ============================================ 4. Los días de taller de los plazos
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.afirmar(
  (select count(*) from public.dias_de_taller_de_los_tramos(array[pg_temp.dia(0)], array[pg_temp.dia(13)]))
    = public.dias_habiles_entre(pg_temp.dia(-1), pg_temp.dia(13)),
  'los días de un plazo son los mismos que cuenta el plazo');
-- Dos plazos a más de un año de distancia: cada uno sale entero, sin cortar al otro.
select test.afirmar(
  (select count(*) from public.dias_de_taller_de_los_tramos(array[pg_temp.dia(-400), pg_temp.dia(0)], array[pg_temp.dia(-390), pg_temp.dia(13)]))
    = public.dias_habiles_entre(pg_temp.dia(-401), pg_temp.dia(-390)) + public.dias_habiles_entre(pg_temp.dia(-1), pg_temp.dia(13)),
  'dos plazos lejanos dan los días de los dos, sin cortarse');
reset role;

rollback;
