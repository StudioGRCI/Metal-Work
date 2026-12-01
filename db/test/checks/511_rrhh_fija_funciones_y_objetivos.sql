\set ON_ERROR_STOP on
-- Las funciones (MOF) y los objetivos mensuales de cada área (migración
-- 20261201200000, entrega 1 del plan de informes mensuales). Cada puesto con su
-- rol real y `set local role authenticated`: RR. HH. registra, corrige y retira;
-- el administrador mira y no cambia; Gerencia consulta; el jefe del área lee
-- solo las suyas; otro puesto no lee nada. Todo se deshace al final.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA', 'Admin', 'qa-obj-admin@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('QA', 'Rrhh', 'qa-obj-rrhh@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('QA', 'Gerencia', 'qa-obj-gerencia@demo.pe', 'GERENTE', :'sede_id') as gerencia_id \gset
select test.crear_usuario('QA', 'Almacen', 'qa-obj-almacen@demo.pe', 'ALMACENERO', :'sede_id') as jefe_id \gset
select test.crear_usuario('QA', 'Ventas', 'qa-obj-ventas@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select id as alm_id from public.areas where codigo = 'ALM' \gset
select id as log_id from public.areas where codigo = 'LOG' \gset
select id as gge_id from public.areas where codigo = 'GGE' \gset
select id as sap_id from public.areas where codigo = 'SAP' \gset

-- El responsable de Almacén lo asigna el administrador en Configuración.
select test.como_usuario(:'admin_id');
update public.areas set jefe_id = :'jefe_id' where id = :'alm_id';
update public.areas set jefe_id = null where id = :'log_id' and jefe_id = :'jefe_id';

select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.gerencia', :'gerencia_id', true);
select set_config('prueba.jefe', :'jefe_id', true);
select set_config('prueba.ventas', :'ventas_id', true);
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.log', :'log_id', true);
select set_config('prueba.gge', :'gge_id', true);
select set_config('prueba.sap', :'sap_id', true);

-- Los permisos: cada uno en su puesto, y nadie más los tiene.
do $$
begin
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'rrhh.objetivos') = array['RECURSOS_HUMANOS'],
    'rrhh.objetivos lo tiene solo Recursos Humanos');
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'rrhh.objetivos_ver') = array['GERENTE'],
    'rrhh.objetivos_ver lo tiene solo Gerencia');
end $$;

-- RR. HH. registra con su rol real.
do $$
declare
  v_mes date := public.mes_en_curso_lima();
  v_fun uuid := gen_random_uuid();
  v_obj uuid := gen_random_uuid();
  v_log uuid := gen_random_uuid();
  r public.area_objetivos%rowtype;
begin
  perform set_config('prueba.fun', v_fun::text, true);
  perform set_config('prueba.obj', v_obj::text, true);
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;

  perform test.afirmar(
    public.rrhh_registrar_objetivo_area(v_fun, current_setting('prueba.alm')::uuid, 'FUNCION',
      '  Recibir, guardar y entregar los materiales con su documento  ', 'no va', 5, 'DIAS', 'MAS', 50, v_mes) = v_fun,
    'RR. HH. registra una función de Almacén');
  perform test.afirmar(
    public.rrhh_registrar_objetivo_area(v_obj, current_setting('prueba.alm')::uuid, 'OBJETIVO',
      'Atender los RQ a tiempo', 'RQ atendidos en 48 h / RQ recibidos', 95, 'PORCENTAJE', 'MAS', 60, v_mes) = v_obj,
    'RR. HH. registra un objetivo de Almacén');
  perform public.rrhh_registrar_objetivo_area(v_log, current_setting('prueba.log')::uuid, 'OBJETIVO',
      'Comprar sin atrasos', 'Días de atraso promedio de las OC', 2, 'DIAS', 'MENOS', 100, v_mes);

  select * into r from public.area_objetivos where id = v_fun;
  perform test.afirmar(r.descripcion = 'Recibir, guardar y entregar los materiales con su documento'
    and r.indicador is null and r.meta is null and r.peso is null and r.registrado_por = current_setting('prueba.rrhh')::uuid,
    'la función se guarda sin medida, sin espacios a los lados y con quién la registró');

  -- El mismo envío repetido devuelve lo que ya quedó; con otra cosa, lo dice.
  perform test.afirmar(
    public.rrhh_registrar_objetivo_area(v_obj, current_setting('prueba.alm')::uuid, 'OBJETIVO',
      'Atender los RQ a tiempo', 'RQ atendidos en 48 h / RQ recibidos', 95, 'PORCENTAJE', 'MAS', 60, v_mes) = v_obj,
    'el mismo envío repetido devuelve el mismo id');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'OBJETIVO', 'Atender los RQ a tiempo',
      'RQ atendidos en 48 h / RQ recibidos', 90, 'PORCENTAJE', 'MAS', 60, %L)$q$,
      v_obj, current_setting('prueba.alm'), v_mes),
    'el reenvío con otra meta no se da por guardado');
  perform test.afirmar((select meta from public.area_objetivos where id = v_obj) = 95, 'la meta sigue siendo la primera');

  -- Lo que no entra.
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'FUNCION', 'Aprobar los informes', null, null, null, null, null, %L)$q$,
      gen_random_uuid(), current_setting('prueba.gge'), v_mes),
    'Gerencia General no lleva objetivos');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'FUNCION', 'Atender los RQ sueltos', null, null, null, null, null, %L)$q$,
      gen_random_uuid(), current_setting('prueba.sap'), v_mes),
    'Servicios de apoyo no lleva objetivos');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'FUNCION', 'Algo del mes pasado', null, null, null, null, null, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), (v_mes - interval '1 month')::date),
    'no se registra para un mes que ya pasó');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'OBJETIVO', 'Sin meta', 'Algo', null, 'DIAS', 'MAS', 10, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), v_mes),
    'un objetivo sin meta no entra');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'OBJETIVO', 'Porcentaje imposible', 'Algo', 120, 'PORCENTAJE', 'MAS', 10, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), v_mes),
    'un porcentaje de más de 100 no entra');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'OBJETIVO', 'Sin peso', 'Algo', 5, 'DIAS', 'MAS', 0, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), v_mes),
    'un objetivo con peso 0 no entra');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'FUNCION', 'Algo que hacer', null, null, null, null, null, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), (v_mes + 3)),
    'el mes desde el que rige es un día 1', 'mes desde');

  -- Nadie escribe directo en la tabla, ni RR. HH.
  perform test.debe_fallar(
    format($q$insert into public.area_objetivos (id, area_id, tipo, descripcion, vigente_desde) values (%L, %L, 'FUNCION', 'Directo a la tabla', %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), v_mes),
    'RR. HH. no inserta directo en la tabla');
  perform test.debe_fallar(
    format($q$update public.area_objetivos set meta = 1 where id = %L$q$, v_obj),
    'RR. HH. no cambia directo la tabla');
  reset role;
end $$;

-- Corregir y retirar.
do $$
declare
  v_mes date := public.mes_en_curso_lima();
  v_obj uuid := current_setting('prueba.obj')::uuid;
  v_fun uuid := current_setting('prueba.fun')::uuid;
  r public.area_objetivos%rowtype;
begin
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform public.rrhh_corregir_objetivo_area(v_obj, 'Atender los RQ a tiempo', 'RQ atendidos en 48 h / RQ recibidos', 90, 'PORCENTAJE', 'MAS', 40);
  select * into r from public.area_objetivos where id = v_obj;
  perform test.afirmar(r.meta = 90 and r.peso = 40, 'RR. HH. corrige la meta y el peso');

  perform test.debe_fallar(
    format($q$select public.rrhh_retirar_objetivo_area(%L, %L, 'Ya no se mide así')$q$, v_obj, (v_mes - interval '1 month')::date),
    'no se retira desde un mes que ya pasó');
  perform test.debe_fallar(
    format($q$select public.rrhh_retirar_objetivo_area(%L, %L, 'corto')$q$, v_obj, (v_mes + interval '1 month')::date),
    'retirar pide un motivo de al menos 10 caracteres');
  perform public.rrhh_retirar_objetivo_area(v_obj, (v_mes + interval '1 month')::date, 'Desde enero se mide por semana');
  perform test.afirmar(
    public.rrhh_retirar_objetivo_area(v_obj, (v_mes + interval '1 month')::date, 'Desde enero se mide por semana') = v_obj,
    'el mismo retiro repetido devuelve lo que ya quedó');
  select * into r from public.area_objetivos where id = v_obj;
  perform test.afirmar(r.retirado_desde = (v_mes + interval '1 month')::date and r.retirado_por = current_setting('prueba.rrhh')::uuid
    and r.retirado_en is not null, 'el retiro queda con el mes, quién y cuándo');
  perform test.debe_fallar(
    format($q$select public.rrhh_corregir_objetivo_area(%L, 'Otra', 'Otra', 1, 'DIAS', 'MAS', 10)$q$, v_obj),
    'lo retirado no se corrige');
  perform test.debe_fallar(
    format($q$select public.rrhh_retirar_objetivo_area(%L, %L, 'Otro motivo distinto')$q$, v_obj, v_mes),
    'lo retirado no se vuelve a retirar desde otro mes');
  -- Retirado desde su mismo mes: «nunca rigió».
  perform public.rrhh_retirar_objetivo_area(v_fun, v_mes, 'Se registró en el área equivocada');
  perform test.afirmar((select retirado_desde from public.area_objetivos where id = v_fun) = v_mes,
    'lo registrado por error se retira desde su mismo mes');
  reset role;
end $$;

-- El administrador mira y no cambia.
do $$
declare n int;
begin
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id in (current_setting('prueba.alm')::uuid, current_setting('prueba.log')::uuid) and registrado_por = current_setting('prueba.rrhh')::uuid;
  perform test.afirmar(n = 3, 'el administrador lee las de todas las áreas');
  perform test.debe_fallar(
    format($q$select public.rrhh_registrar_objetivo_area(%L, %L, 'FUNCION', 'Lo escribe el administrador', null, null, null, null, null, %L)$q$,
      gen_random_uuid(), current_setting('prueba.alm'), public.mes_en_curso_lima()),
    'el administrador no registra');
  reset role;
end $$;

-- Gerencia consulta todo y no registra ni corrige.
do $$
declare n int;
begin
  perform test.como_usuario(current_setting('prueba.gerencia')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id in (current_setting('prueba.alm')::uuid, current_setting('prueba.log')::uuid) and registrado_por = current_setting('prueba.rrhh')::uuid;
  perform test.afirmar(n = 3, 'Gerencia lee las de todas las áreas');
  perform test.debe_fallar(
    format($q$select public.rrhh_corregir_objetivo_area(%L, 'Gerencia corrige', 'Algo', 1, 'DIAS', 'MAS', 10)$q$, current_setting('prueba.obj')),
    'Gerencia no corrige');
  reset role;
end $$;

-- El jefe de Almacén lee las de Almacén y no las de Logística; no escribe.
do $$
declare n int;
begin
  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id = current_setting('prueba.alm')::uuid and registrado_por = current_setting('prueba.rrhh')::uuid;
  perform test.afirmar(n = 2, 'el jefe de Almacén lee las de su área');
  select count(*) into n from public.area_objetivos where area_id = current_setting('prueba.log')::uuid;
  perform test.afirmar(n = 0, 'el jefe de Almacén no lee las de Logística');
  perform test.debe_fallar(
    format($q$select public.rrhh_retirar_objetivo_area(%L, %L, 'El jefe no lo quiere')$q$, current_setting('prueba.obj'), public.mes_en_curso_lima()),
    'el jefe no retira');
  reset role;
end $$;

-- Otro puesto, sin ser jefe, no lee nada.
do $$
declare n int;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id in (current_setting('prueba.alm')::uuid, current_setting('prueba.log')::uuid);
  perform test.afirmar(n = 0, 'Ventas no lee funciones ni objetivos');
  reset role;
end $$;

-- Si el responsable cambia en Configuración, lo ve el nuevo y no el anterior.
select test.como_usuario(:'admin_id');
update public.areas set jefe_id = :'ventas_id' where id = :'alm_id';
do $$
declare n int;
begin
  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id = current_setting('prueba.alm')::uuid;
  perform test.afirmar(n = 0, 'el jefe anterior ya no lee las de Almacén');
  reset role;
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  select count(*) into n from public.area_objetivos where area_id = current_setting('prueba.alm')::uuid and registrado_por = current_setting('prueba.rrhh')::uuid;
  perform test.afirmar(n = 2, 'el nuevo responsable las lee');
  reset role;
end $$;

-- No se borran, ni sin RLS.
do $$
begin
  perform test.debe_fallar(
    format($q$delete from public.area_objetivos where id = %L$q$, current_setting('prueba.obj')),
    'una función u objetivo no se borra');
end $$;

rollback;
