-- Recursos Humanos reparte las etapas por área de cada código interno
-- (migración 20261201300000): le da a cada área su etapa con su fecha
-- comprometida y la puede mover, como las fechas de entrega. La etapa guarda
-- la primera fecha, y al área le llega el aviso de la etapa nueva y de cada
-- cambio de fecha. Diseño y Gerencia consultan («Nada, solo consulta»: Diseño
-- no arma ni marca); el supervisor parte la etapa de su área en subetapas y la
-- marca. Solo se reparte a un área con quien marque: ni a Diseño ni a Calidad.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Esta prueba mira el candado de antes (regla 9 de «Entre áreas» en «Frena»).
-- Con la regla en «Avisa», desde la 20261228100000, la prueba es el check 585.
select public.cambiar_regla_entre_areas('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'FRENA', null, 'Prueba de un check: mira el candado de antes.');

do $$
declare v text; v_id uuid;
begin
  -- Una sola Supervisión activa por área: si la base ya tiene la del área, se usa esa.
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'DISENO:DIS', 'GERENTE:GGE', 'SUPERVISOR:MTZ', 'SUPERVISOR:ACB'] loop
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
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.525@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 525', lower(replace(v, ':', '.')) || '.525@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'ACB', 'DIS', 'CAL'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;
  perform set_config('prueba.codigo', 'CHK525_SR_O4_1_26/30', true);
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
create or replace function pg_temp.avisos(p_clave text, p_etapa text, p_titulo text) returns int language sql as $$
  select count(*)::int from public.notificaciones
   where usuario_id = pg_temp.id(p_clave) and origen_id = pg_temp.id(p_etapa) and titulo like p_titulo || '%';
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ============================================ 1. Recursos Humanos reparte
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.afirmar(
  (select array_agg(codigo order by codigo) from public.areas_para_repartir_etapas()) @> array['ACB', 'MTZ']
  and not exists (select 1 from public.areas_para_repartir_etapas() where codigo in ('CAL', 'DIS')),
  'se reparte a las áreas con supervisor; Diseño, que solo consulta, y Calidad no salen');
select test.debe_fallar($q$select public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Planos', pg_temp.id('dis'), null, null)$q$,
  'a Diseño no se le da etapa', 'Diseño');
select test.debe_fallar($q$select public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Inspección', pg_temp.id('cal'), null, null)$q$,
  'a un área sin quien marque no se le da etapa', 'Calidad');
select set_config('prueba.e1', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Armado de chasis', pg_temp.id('mtz'),
  pg_temp.dia(0), pg_temp.dia(10))::text, true);
select set_config('prueba.e2', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Arenado y pintura', pg_temp.id('acb'),
  pg_temp.dia(10), pg_temp.dia(15))::text, true);
select set_config('prueba.e3', public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Pulido y retoque', pg_temp.id('acb'),
  null, pg_temp.dia(3))::text, true);
-- Mueve la fecha comprometida, como una fecha de entrega: con su motivo.
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Armado de chasis', pg_temp.id('mtz'), pg_temp.dia(0), pg_temp.dia(14), null)$q$,
  'mover una fecha ya puesta pide el motivo', 'Escribe por qué');
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Armado de chasis', pg_temp.id('mtz'), pg_temp.dia(0), pg_temp.dia(14))$q$,
  'ni por la de seis datos', 'Escribe por qué');
select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Armado de chasis', pg_temp.id('mtz'), pg_temp.dia(0), pg_temp.dia(14),
  'Falta la plancha de 6 mm');
-- Poner por primera vez la fecha que faltaba no pide motivo.
select public.guardar_etapa_codigo(pg_temp.id('e3'), null, 'Pulido y retoque', pg_temp.id('acb'), pg_temp.dia(0), pg_temp.dia(3), null);
select test.afirmar(
  (select count(*) = 1 and bool_and(fin_antes = pg_temp.dia(10) and fin_despues = pg_temp.dia(14) and motivo = 'Falta la plancha de 6 mm'
                                     and puesto is not null)
     from public.tiempos_de_entrega_cambios_de_fecha(current_setting('prueba.codigo'))),
  'el cambio queda en el historial con su motivo y el puesto; poner la primera fecha no cuenta como cambio');
select test.debe_fallar($q$insert into public.codigo_etapa_cambios_de_fecha (etapa_id, motivo) values (pg_temp.id('e1'), 'a mano')$q$,
  'el historial no se escribe a mano', 'permission denied');
select test.afirmar(
  (select fin_plan_inicial from public.tiempos_de_entrega_primera_fecha(current_setting('prueba.codigo')) where etapa_id = pg_temp.id('e1'))
    = pg_temp.dia(10),
  'la etapa guarda la primera fecha comprometida aunque se mueva');
select public.mover_etapa_codigo(pg_temp.id('e2'), true);
select test.debe_fallar($q$select public.mover_etapa_codigo(pg_temp.id('e2'), true)$q$,
  'la que ya es la primera no sube, y lo dice', 'ya es la primera');
reset role;
select test.afirmar(
  (select fin_plan from public.codigo_etapas where id = pg_temp.id('e1')) = pg_temp.dia(14)
  and (select fin_plan_inicial from public.codigo_etapas where id = pg_temp.id('e1')) = pg_temp.dia(10)
  and (select not de_area and padre_id is null and creado_por = pg_temp.id('recursos_humanos_rrh') from public.codigo_etapas where id = pg_temp.id('e1')),
  'la fecha se movió del día 10 al 14, y la etapa es de Recursos Humanos');
select test.afirmar(
  (select orden from public.codigo_etapas where id = pg_temp.id('e2')) < (select orden from public.codigo_etapas where id = pg_temp.id('e1')),
  'Recursos Humanos ordena las etapas');
select test.afirmar(
  pg_temp.avisos('supervisor_mtz', 'e1', 'Etapa nueva para tu área') = 1
  and pg_temp.avisos('supervisor_mtz', 'e1', 'Cambió la fecha') = 1
  and pg_temp.avisos('supervisor_acb', 'e2', 'Etapa nueva para tu área') = 1
  and pg_temp.avisos('recursos_humanos_rrh', 'e1', 'Etapa nueva') = 0
  and (select count(*) from public.notificaciones where origen_id = pg_temp.id('e1') and titulo like 'Cambió la fecha%'
         and cuerpo like '%Motivo: Falta la plancha de 6 mm%') >= 1,
  'al área le llega la etapa nueva y el cambio de fecha con su motivo; a quien la reparte, no');
select test.afirmar(pg_temp.avisos('supervisor_acb', 'e3', 'Etapa nueva para tu área') = 1
  and pg_temp.avisos('supervisor_acb', 'e3', 'Cambió la fecha') = 0,
  'poner por primera vez la fecha de inicio no avisa como cambio');

-- ============================================ 2. Diseño y Gerencia consultan
select pg_temp.como('diseno_dis');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Otra', pg_temp.id('mtz'), null, null)$q$,
  'Diseño no crea etapas', 'rrhh.tiempos_entrega_asignar');
select test.debe_fallar($q$select public.par_de_etapas_codigo(current_setting('prueba.codigo'), 'Caja')$q$,
  'ni el par', 'rrhh.tiempos_entrega_asignar');
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('e2'))$q$,
  'ni quita', 'Recursos Humanos');
select test.afirmar((select count(*) from public.codigo_interno_etapas(current_setting('prueba.codigo'))) = 3, 'pero las ve');
-- Ni marca: eso lo hace el supervisor del área.
select test.debe_fallar($q$select public.marcar_etapa_codigo(pg_temp.id('e1'), 'INICIO', pg_temp.dia(0), null)$q$,
  'Diseño no marca la de Maestranza', 'supervisor de Maestranza');
select test.debe_fallar($q$select public.marcar_etapa_codigo(pg_temp.id('e3'), 'INICIO', pg_temp.dia(0), null)$q$,
  'ni la de Acabados', 'supervisor de Acabados');
reset role;
select pg_temp.como('supervisor_acb');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('e3'), 'INICIO', pg_temp.dia(0), null);
select public.marcar_etapa_codigo(pg_temp.id('e3'), 'FIN', pg_temp.dia(0), null);
reset role;
select test.afirmar(pg_temp.avisos('recursos_humanos_rrh', 'e3', 'Etapa terminada') = 1,
  'al terminar una etapa, Recursos Humanos se entera');

select pg_temp.como('gerente_gge');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Otra', pg_temp.id('mtz'), null, null)$q$,
  'Gerencia no crea etapas', 'rrhh.tiempos_entrega_asignar');
select test.afirmar((select count(*) from public.tiempos_de_entrega_primera_fecha(current_setting('prueba.codigo'))) = 3,
  'Gerencia consulta las primeras fechas');
reset role;

-- ============================================ 3. El supervisor parte su etapa y la marca
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('mtz'), 'Suelta', null, null)$q$,
  'el supervisor no agrega etapas de arriba', 'las arma Recursos Humanos');
select set_config('prueba.sub', public.guardar_etapa_de_area(null, null, pg_temp.id('e1'), null, 'Corte de planchas',
  pg_temp.dia(0), pg_temp.dia(3))::text, true);
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Otro', pg_temp.id('mtz'), null, null)$q$,
  'no corrige la etapa de Recursos Humanos', 'rrhh.tiempos_entrega_asignar');
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('e1'))$q$,
  'ni la quita', 'Recursos Humanos');
select public.marcar_etapa_codigo(pg_temp.id('e1'), 'INICIO', pg_temp.dia(0), null);
reset role;

-- ============================================ 4. Lo que Recursos Humanos no puede
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('e1'))$q$,
  'no quita una etapa con subetapas', 'primero las quita su supervisor');
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Armado de chasis', pg_temp.id('acb'), pg_temp.dia(0), pg_temp.dia(14))$q$,
  'ni le cambia el área', 'no se cambia de área');
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('sub'))$q$,
  'ni quita la subetapa del supervisor', 'supervisor de su área');
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e3'), null, 'Pulido y retoque', pg_temp.id('acb'), null, pg_temp.dia(9), 'Otra fecha')$q$,
  'la fecha de una etapa terminada ya no se mueve', 'terminó');
select public.quitar_etapa_codigo(pg_temp.id('e2'));
reset role;
select test.afirmar(pg_temp.avisos('supervisor_acb', 'e2', 'Etapa quitada') = 1, 'al área le llega que se quitó su etapa');
select test.afirmar((select quitada_en is not null and quitada_por = pg_temp.id('recursos_humanos_rrh') from public.codigo_etapas where id = pg_temp.id('e2')),
  'la etapa quitada queda con quién la quitó');

-- El administrador mira: no mueve ni quita lo de Recursos Humanos.
do $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (v_id, 'admin.525@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id)
  select v_id, 'ADMIN', 'Check 525', 'admin.525@prueba.local', r.id from public.roles r where r.codigo = 'ADMIN';
  perform set_config('prueba.admin', v_id::text, true);
end $$;
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('e3'))$q$, 'el administrador no quita la etapa', 'Recursos Humanos');
select test.debe_fallar($q$select public.mover_etapa_codigo(pg_temp.id('e3'), true)$q$, 'ni la mueve', 'Recursos Humanos');
reset role;

rollback;
