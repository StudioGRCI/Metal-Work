-- El reporte diario dice qué hará la gente el siguiente día de taller
-- (migración 20261204410000). El supervisor lo escribe al final de su reporte,
-- una vez por envío, y queda anotado en cada código; el corregido lo lleva
-- también. Lo ve quien ve el reporte (el supervisor el suyo, Gerencia, Gerencia
-- de Producción y RR. HH. todos) y nadie lo escribe directo, lo cambia ni lo
-- borra. Las funciones de antes, sin plan, siguen para la pestaña abierta antes
-- del despliegue.
--
-- Con las cuentas de cada puesto y `set local role authenticated`. El armazón lo
-- pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA546', 'Taller prueba 546') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA546' \gset
select test.crear_usuario('Ada', 'Admin', 'admin546@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh546@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Gema', 'Gerencia', 'ger546@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('Pablo', 'Producción', 'gop546@demo.pe', 'GERENTE_PRODUCCION', :'sede_id') as gop_id \gset
select test.crear_usuario('Lía', 'Logística', 'log546@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
-- Una sola Supervisión activa por área: si la base ya tiene la de Maestranza o la de Producción, se usa esa.
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz546@demo.pe', 'SUPERVISOR', :'sede_id')) as sup_id \gset
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'PRD' where u.activo limit 1),
  test.crear_usuario('Pía', 'Producción', 'sup.prd546@demo.pe', 'SUPERVISOR', :'sede_id')) as sup2_id \gset

select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'sup_id';
update public.usuarios set area_id = (select id from public.areas where codigo = 'PRD') where id = :'sup2_id';

select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
do $$
declare v text;
begin
  foreach v in array array['juan', 'ra', 'rb', 'rc', 'rd', 're'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.txt(p_clave text) returns text language sql as $$
  select current_setting('prueba.' || p_clave);
$$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Un código del reporte con un trabajo y Juan con sus horas.
create or replace function pg_temp.codigo(p_id text, p_codigo text, p_horas numeric, p_trabajo text default 'Armado del cajón')
returns jsonb language sql as $$
  select jsonb_build_object('id', current_setting('prueba.' || p_id), 'codigo_interno', p_codigo,
    'trabajos', jsonb_build_array(jsonb_build_object('descripcion', p_trabajo, 'avance', 30, 'personal',
      jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.juan'), 'horas', p_horas)))),
    'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb);
$$;
create or replace function pg_temp.reporte_sql(p_codigos jsonb, p_plan text) returns text language sql as $$
  select format('select public.registrar_reportes_diarios(%L::date, ''Avance del día'', ''Lo que se avanzó'', %L::jsonb, %L::text)',
                current_setting('prueba.hoy'), p_codigos, p_plan);
$$;
-- Cuántos planes ve la cuenta de la sesión entre los reportes de esta prueba.
create or replace function pg_temp.planes_que_ve() returns bigint language sql as $$
  select count(*) from public.reporte_diario_planes
   where reporte_id in (select current_setting('prueba.' || k)::uuid from unnest(array['ra', 'rb', 'rc', 'rd', 're']) k);
$$;

-- RR. HH. registra a Juan, de Maestranza.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('juan'), 'Juan', 'Habilitador', '70000546', 'Habilitador',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-46', null);
select public.rrhh_guardar_costo_trabajador(pg_temp.id('juan'), 2400);
reset role;

-- ============================================ 1. El supervisor lo escribe al final de su reporte
select test.como_usuario(:'sup_id');
set local role authenticated;
select set_config('prueba.dos', jsonb_build_array(pg_temp.codigo('ra', 'CHK546_SR_A_1_26/40', 4), pg_temp.codigo('rb', 'CHK546_SR_B_1_26/41', 3))::text, true);
select test.debe_fallar(pg_temp.reporte_sql(pg_temp.txt('dos')::jsonb, '  '),
  'sin lo del siguiente día no entra', 'Escribe qué hará tu gente el siguiente día de taller');
select test.debe_fallar(pg_temp.reporte_sql(pg_temp.txt('dos')::jsonb, null),
  'ni con el plan nulo', 'Escribe qué hará tu gente');
select test.debe_fallar(pg_temp.reporte_sql(pg_temp.txt('dos')::jsonb, repeat('x', 1001)),
  'ni con más de 1000 caracteres', 'pasa de 1000 caracteres');
select test.afirmar((select count(*) from public.reportes_diarios where id in (pg_temp.id('ra'), pg_temp.id('rb'))) = 0,
  'lo rechazado no dejó ningún reporte');
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    pg_temp.txt('dos')::jsonb, '  Soldar la tapa y pintar el chasis.  ') = array[pg_temp.id('ra'), pg_temp.id('rb')],
  'el supervisor sube su reporte de dos códigos con lo del siguiente día');
select test.afirmar((select count(*) from public.reporte_diario_planes
                      where reporte_id in (pg_temp.id('ra'), pg_temp.id('rb')) and plan = 'Soldar la tapa y pintar el chasis.') = 2,
  'el plan queda en los dos códigos del envío, sin los espacios de los bordes, y él lo ve');
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    pg_temp.txt('dos')::jsonb, 'Soldar la tapa y pintar el chasis.') = array[pg_temp.id('ra'), pg_temp.id('rb')],
  'el mismo envío repetido devuelve los mismos reportes');
select test.debe_fallar(pg_temp.reporte_sql(pg_temp.txt('dos')::jsonb, 'Otra cosa para mañana'),
  'con otro plan ya no es el mismo envío', 'la primera vez que lo enviaste');

-- Nadie lo escribe directo, lo cambia ni lo borra; ni el propio supervisor.
select test.debe_fallar(format('insert into public.reporte_diario_planes (reporte_id, plan) values (%L, ''Otro plan'')', pg_temp.txt('ra')),
  'el supervisor no lo agrega por fuera de su reporte', 'permission denied');
select test.debe_fallar(format('update public.reporte_diario_planes set plan = ''Otro plan'' where reporte_id = %L', pg_temp.txt('ra')),
  'ni lo cambia', 'permission denied');
select test.debe_fallar(format('delete from public.reporte_diario_planes where reporte_id = %L', pg_temp.txt('ra')),
  'ni lo borra', 'permission denied');
reset role;
-- Ni siquiera quien salta los permisos de la tabla: lo detiene el disparador.
select test.debe_fallar(format('update public.reporte_diario_planes set plan = ''Otro plan'' where reporte_id = %L', pg_temp.txt('ra')),
  'el plan subido no se cambia', 'no se cambia ni se borra');
select test.debe_fallar(format('delete from public.reporte_diario_planes where reporte_id = %L', pg_temp.txt('ra')),
  'ni se borra', 'no se cambia ni se borra');

-- ============================================ 2. Quién lo ve
select test.como_usuario(:'sup2_id');
set local role authenticated;
select test.afirmar(pg_temp.planes_que_ve() = 0, 'el supervisor de otra área no ve el plan ajeno');
reset role;
select test.como_usuario(:'ger_id');
set local role authenticated;
select test.afirmar(pg_temp.planes_que_ve() = 2, 'Gerencia lo ve');
reset role;
select test.como_usuario(:'gop_id');
set local role authenticated;
select test.afirmar(pg_temp.planes_que_ve() = 2, 'Gerencia de Producción lo ve');
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select test.afirmar(pg_temp.planes_que_ve() = 2, 'RR. HH. lo ve');
select test.debe_fallar(pg_temp.reporte_sql(jsonb_build_array(pg_temp.codigo('re', 'CHK546_SR_A_1_26/40', 1)), 'Mañana sigue'),
  'RR. HH. no sube reportes', 'permiso');
reset role;
select test.como_usuario(:'log_id');
set local role authenticated;
select test.afirmar(pg_temp.planes_que_ve() = 0, 'Logística no lo ve');
reset role;

-- ============================================ 3. El corregido lleva su plan
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar(public.registrar_reporte_diario(pg_temp.id('rc'), pg_temp.txt('hoy')::date - 1, 'CHK546_SR_A_1_26/40',
    'Ayer', 'El armado de ayer', (pg_temp.codigo('rc', '', 2, 'Pulido del cajón') -> 'trabajos'), null, null) = pg_temp.id('rc'),
  'el reporte de antes, sin plan, sigue entrando');
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.observar_reporte_diario(pg_temp.id('rc'), 'RRHH', 'Juan hizo 1 hora, no 2.');
reset role;
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.debe_fallar(format('select public.registrar_reporte_corregido(%L, %L, %L, ''CHK546_SR_A_1_26/40'', ''Ayer'', ''El armado de ayer'', %L, null, null, '''')',
    pg_temp.txt('rc'), pg_temp.txt('rd'), pg_temp.txt('hoy')::date - 1, pg_temp.codigo('rd', '', 1, 'Pulido del cajón') -> 'trabajos'),
  'la corrección tampoco entra sin lo del siguiente día', 'Escribe qué hará tu gente');
select test.afirmar((select anulado_en is null from public.reportes_diarios where id = pg_temp.id('rc')),
  'y el observado sigue como estaba');
select test.afirmar(public.registrar_reporte_corregido(pg_temp.id('rc'), pg_temp.id('rd'), pg_temp.txt('hoy')::date - 1,
    'CHK546_SR_A_1_26/40', 'Ayer', 'El armado de ayer', (pg_temp.codigo('rd', '', 1, 'Pulido del cajón') -> 'trabajos'), null, null,
    'Terminar el pulido.') = pg_temp.id('rd'),
  'el supervisor corrige lo observado con lo del siguiente día');
select test.afirmar((select plan from public.reporte_diario_planes where reporte_id = pg_temp.id('rd')) = 'Terminar el pulido.',
  'la corrección queda con su plan');
select test.afirmar(public.registrar_reporte_corregido(pg_temp.id('rc'), pg_temp.id('rd'), pg_temp.txt('hoy')::date - 1,
    'CHK546_SR_A_1_26/40', 'Ayer', 'El armado de ayer', (pg_temp.codigo('rd', '', 1, 'Pulido del cajón') -> 'trabajos'), null, null,
    'Terminar el pulido.') = pg_temp.id('rd'),
  'y su mismo envío devuelve su id');
select test.debe_fallar(format('select public.registrar_reporte_corregido(%L, %L, %L, ''CHK546_SR_A_1_26/40'', ''Ayer'', ''El armado de ayer'', %L, null, null, ''Otra cosa'')',
    pg_temp.txt('rc'), pg_temp.txt('rd'), pg_temp.txt('hoy')::date - 1, pg_temp.codigo('rd', '', 1, 'Pulido del cajón') -> 'trabajos'),
  'con otro plan, la corrección ya no es la misma', 'la primera vez que lo enviaste');
reset role;

-- ============================================ 4. Las puertas
select test.afirmar(
  has_function_privilege('authenticated', 'public.registrar_reportes_diarios(date, text, text, jsonb, text)', 'execute')
  and has_function_privilege('authenticated', 'public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text)', 'execute')
  and not has_function_privilege('anon', 'public.registrar_reportes_diarios(date, text, text, jsonb, text)', 'execute')
  and not has_function_privilege('anon', 'public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.reporte_diario_anotar_plan(uuid[], text)', 'execute')
  and not has_function_privilege('authenticated', 'public.reporte_diario_plan_valido(text)', 'execute')
  and not has_table_privilege('anon', 'public.reporte_diario_planes', 'select')
  and (select relrowsecurity from pg_class where oid = 'public.reporte_diario_planes'::regclass),
  'las dos entradas las llama la sesión; los ayudantes no; anon no lee; la tabla tiene RLS');
-- La llamada de antes no es ambigua: las nuevas no llevan valor por omisión en el plan.
select test.afirmar(
  (select count(*) from pg_proc where proname = 'registrar_reportes_diarios' and pronamespace = 'public'::regnamespace) = 2
  and (select pronargdefaults from pg_proc where oid = 'public.registrar_reportes_diarios(date, text, text, jsonb, text)'::regprocedure) = 0
  and (select pronargdefaults from pg_proc where oid = 'public.registrar_reporte_corregido(uuid, uuid, date, text, text, text, jsonb, jsonb, jsonb, text)'::regprocedure) = 0,
  'las nuevas no llevan valor por omisión');

select 'CHECK 546 OK' as resultado;
rollback;
