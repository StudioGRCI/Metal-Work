-- Las etapas de una OT se guardan por partes, y una etapa vencida se cuenta una
-- sola vez aunque lleve dentro actividades vencidas (migración 20270111100000).
-- Lo comprado de la OC que junta varios códigos se prueba en el check 383.
-- Cada paso con el puesto que lo da —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cli uuid; v_ot uuid := gen_random_uuid(); v_mtz uuid; v_prd uuid; v_padre uuid;
begin
  foreach v in array array['DISENO:DIS', 'RECURSOS_HUMANOS:RRH', 'ADMINISTRACION:ADM', 'SUPERVISOR:PRD'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.710@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 710', lower(split_part(v, ':', 1)) || '.710@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) = 4 from public.usuarios where apellidos = 'Check 710'),
    'los cuatro puestos de la prueba existen (Diseño, RR. HH., Administración y Supervisión)');

  -- Una OT con etapas propias: sin cotización, Diseño arma su plan.
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999710001', 'CLIENTE DE PRUEBA 710 S.A.C.') returning id into v_cli;
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  values (v_ot, '9710-2099', v_cli, (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL',
          'Check 710 · etapas por partes', 'APROBADA');
  perform set_config('prueba.ot', v_ot::text, true);
  foreach v in array array['e1', 'e2', 'e3'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;

  -- Un código con tres etapas y las actividades del cronograma del área dentro.
  -- Las fechas se alejan de hoy para que la prueba valga a cualquier hora del día.
  select id into v_mtz from public.areas where codigo = 'MTZ';
  select id into v_prd from public.areas where codigo = 'PRD';
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
  values ('CHK710_A', 1, 'Habilitado', v_mtz, current_date - 30, current_date - 5, current_setting('prueba.diseno')::uuid)
  returning id into v_padre;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, padre_id, de_area, creado_por)
  select 'CHK710_A', 1 + n, 'Actividad vencida ' || n, v_mtz, current_date - 30, current_date - 5 - n, v_padre, true,
         current_setting('prueba.diseno')::uuid
    from generate_series(1, 4) n;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
  values ('CHK710_A', 6, 'Armado', v_prd, current_date - 30, current_date + 30, current_setting('prueba.diseno')::uuid)
  returning id into v_padre;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, inicio_real, fin_real, padre_id, de_area, creado_por)
  values ('CHK710_A', 7, 'Actividad a tiempo', v_prd, current_date - 30, current_date + 20, null, null, v_padre, true, current_setting('prueba.diseno')::uuid),
         ('CHK710_A', 8, 'Actividad terminada', v_prd, current_date - 30, current_date - 10, current_date - 20, current_date - 12, v_padre, true, current_setting('prueba.diseno')::uuid);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;

-- El plan de la OT como lo manda la pantalla: cada elemento, «e1:Planos:DIS:40».
create or replace function pg_temp.plan(variadic p_etapas text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id', current_setting('prueba.' || split_part(x, ':', 1)), 'nombre', split_part(x, ':', 2),
                                      'area_id', (select id from public.areas where codigo = split_part(x, ':', 3)),
                                      'peso_pct', split_part(x, ':', 4)::numeric) order by n)
    from unnest(p_etapas) with ordinality as t(x, n);
$$;

-- ============================================ 1. Diseño guarda el plan por partes
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(public.guardar_etapas_libres(current_setting('prueba.ot')::uuid, pg_temp.plan('e1:Planos de fabricación:DIS:40')) = 1,
  'Diseño guarda una etapa de 40 %: lo que falta para el 100 % se completa después');
reset role;
select test.afirmar(
  (select count(*) = 1 and sum(peso_pct) = 40 from public.ot_etapas where orden_id = current_setting('prueba.ot')::uuid),
  'la etapa queda en la OT con su 40 %');

-- Lo no contemplado cuenta como pendiente: con esa etapa terminada, la OT va al 40 %, no al 100 %.
update public.ot_etapas set avance_porcentaje = 100 where id = current_setting('prueba.e1')::uuid;
select public.ot_recalcular_avance(current_setting('prueba.ot')::uuid);
select test.afirmar((select avance_porcentaje = 40 from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid),
  'con el plan a medias y su etapa terminada, la OT va al 40 %');

select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(public.guardar_etapas_libres(current_setting('prueba.ot')::uuid,
    pg_temp.plan('e1:Planos de fabricación:DIS:40', 'e2:Habilitado:MTZ:35.5')) = 2,
  'después suma otra y sigue por debajo de 100');
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos de fabricación:DIS:40', 'e2:Habilitado:MTZ:35.5', 'e3:Armado:PRD:25')),
  'pasarse del 100 % no se admite, y dice cuánto suman', 'Las etapas suman 100.5 %: no pueden pasar de 100 %');
select test.afirmar(public.guardar_etapas_libres(current_setting('prueba.ot')::uuid,
    pg_temp.plan('e1:Planos de fabricación:DIS:40', 'e2:Habilitado:MTZ:35.5', 'e3:Armado:PRD:24.5')) = 3,
  'y al final completa el 100 %');
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos de fabricación:DIS:40', 'e2:Habilitado:MTZ:0')),
  'una etapa sin porcentaje sigue sin entrar', 'Revisa el nombre, área y porcentaje');
reset role;
select test.afirmar(
  (select count(*) = 3 and sum(peso_pct) = 100 from public.ot_etapas where orden_id = current_setting('prueba.ot')::uuid),
  'quedan las tres etapas con su 100 %: lo rechazado no cambió nada');

-- Las etapas las arma Diseño: ni Administración ni Supervisión.
select pg_temp.como('administracion');
set local role authenticated;
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos de fabricación:DIS:40')),
  'Administración no arma las etapas', 'diseno.planos');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar(format('select public.guardar_etapas_libres(%L, %L::jsonb)', current_setting('prueba.ot'),
    pg_temp.plan('e1:Planos de fabricación:DIS:40')),
  'Supervisión tampoco', 'diseno.planos');
reset role;

-- ============================================ 2. La etapa vencida cuenta una vez
-- Habilitado venció con sus cuatro actividades; Armado va a tiempo.
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(
  (select etapas = 2 and etapas_terminadas = 0 and etapas_vencidas = 1 from public.codigos_internos_de_diseno() where codigo = 'CHK710_A'),
  'Diseño ve 2 etapas y 1 vencida: las cuatro actividades vencidas van dentro de la suya');
reset role;

-- Una actividad vencida de Armado, que como etapa va a tiempo, la pone en atraso: ya son dos.
update public.codigo_etapas set fin_plan = current_date - 3 where codigo_interno = 'CHK710_A' and nombre = 'Actividad a tiempo';
select pg_temp.como('diseno');
set local role authenticated;
select test.afirmar(
  (select etapas_vencidas = 2 from public.codigos_internos_de_diseno() where codigo = 'CHK710_A'),
  'con una actividad vencida, la etapa que la lleva cuenta como vencida');
select set_config('prueba.en_diseno', (select concat_ws('/', etapas, etapas_terminadas, etapas_vencidas)
                                         from public.codigos_internos_de_diseno() where codigo = 'CHK710_A'), true);
reset role;

-- La misma cifra en las dos pantallas.
select pg_temp.como('recursos_humanos');
set local role authenticated;
select test.afirmar(
  (select concat_ws('/', etapas, etapas_terminadas, etapas_vencidas) = current_setting('prueba.en_diseno')
     from public.tiempos_de_entrega_codigos() where codigo = 'CHK710_A'),
  'Tiempos de entrega, con Recursos Humanos, dice lo mismo que la lista de Diseño');
reset role;

rollback;
