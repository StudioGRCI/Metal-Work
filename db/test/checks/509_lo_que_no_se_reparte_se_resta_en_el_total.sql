-- Lo que no llega a ninguna unidad se resta en el total de Metal Work como «sin
-- repartir», también la planilla de taller y los gastos antiguos (migración
-- 20261128140000; DKS, 2026-11-28: «Sí, restarlo como 'sin repartir'»).
--
-- Noviembre de 2026, sin horas en ninguna unidad:
--   1. La planilla de taller cerrada paga 1 500 a alguien sin ficha: su ajuste se
--      reparte por las horas de todos y no hay ninguna. Sale sin repartir 1 500.
--   2. Dos gastos del mes de antes, uno en partes iguales (400) y otro con tasa
--      del 10 % (200): ningún código trabajó ese mes. Salen en los gastos del
--      mes sin repartir, enteros: 600.
--   3. Alguien carga 2 h a OFICINA: los gastos de antes van a OFICINA (que el
--      total resta como gasto de oficina) y dejan de salir sin repartir. La
--      planilla sigue sin repartir: OFICINA no es una unidad.
--   4. Carga horas a una unidad: la planilla va entera a esa unidad, y de los
--      gastos la unidad lleva su parte (200 de 400 y el 10 % de 200). Nada sale
--      sin repartir: cada peso se cuenta una vez.
--
-- Noviembre de 2026 porque desde ahí la planilla de taller ajusta el costo
-- (planilla_ajuste_desde). Los gastos con tasa o en partes iguales ya no se
-- registran así: se siembran como de antes. Cada lectura con la cuenta del
-- puesto —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA01', 'Taller prueba de lo que no se reparte') on conflict (codigo) do nothing;
select test.crear_usuario('Rita', 'Humanos', 'rrhh509@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA01')) as rrhh_id \gset
select test.crear_usuario('Gino', 'Gerente', 'gerencia509@demo.pe', 'GERENTE', (select id from public.sedes where codigo = 'QA01')) as gerente_id \gset
select test.crear_usuario('Cata', 'Contable', 'conta509@demo.pe', 'CONTABILIDAD', (select id from public.sedes where codigo = 'QA01')) as conta_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin509@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA01')) as admin_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true);

-- Lo que el total resta sin repartir en noviembre, por clave, con la cuenta que esté.
create or replace function pg_temp.sin_repartir(p_clave text) returns numeric language sql as $$
  select r.soles from public.resultados_metal_work(date '2026-11-01', date '2026-11-30') r
   where r.tipo = 'SIN_REPARTIR' and r.clave = p_clave;
$$;

-- ------------------------------------------------------------- Armazón (ADMIN)
select test.como_usuario(:'admin_id');
select test.afirmar(not exists (select 1 from public.tareos t where t.fecha between date '2026-11-01' and date '2026-11-30')
                    and not exists (select 1 from public.reporte_diario_personal l where l.fecha between date '2026-11-01' and date '2026-11-30')
                    and not exists (select 1 from public.planillas p where p.tipo = 'TALLER' and p.periodo = date '2026-11-01')
                    and not exists (select 1 from public.gastos_generales_mes g where g.periodo = date '2026-11-01'),
  'la base no tiene horas, planilla de taller ni gastos del mes en noviembre de 2026: los números son solo de esta prueba');

-- 1. La planilla de taller, armada como RR. HH. y cerrada directo (el cierre con
--    su pantalla es de otro check): 1 500 a alguien que no tiene ficha.
select test.como_usuario(:'rrhh_id');
do $$
declare v_pl uuid;
begin
  insert into public.planillas (tipo, periodo, moneda, estado, registrado_por)
  values ('TALLER', date '2026-11-01', 'PEN', 'BORRADOR', current_setting('prueba.rrhh')::uuid) returning id into v_pl;
  insert into public.planilla_personas (planilla_id, nombre, documento, monto, registrado_por)
  values (v_pl, 'Nadie Check 509', '50999999', 1500, current_setting('prueba.rrhh')::uuid);
  update public.planillas set estado = 'CERRADA', cerrado_por = current_setting('prueba.rrhh')::uuid, cerrado_en = now()
   where id = v_pl;
end $$;

-- 2. Los dos gastos de antes, registrados el 10 de noviembre.
select test.como_usuario(:'admin_id');
insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, tasa, creado_en)
values ('50900000-0000-4000-8000-000000000001', date '2026-11-01', 'AGUA', 'Agua de noviembre', 400, 'PEN', 'PARTES_IGUALES', null,
        timestamptz '2026-11-10 10:00 America/Lima'),
       ('50900000-0000-4000-8000-000000000002', date '2026-11-01', 'ELECTRICIDAD', 'Luz de noviembre', 200, 'PEN', 'TASA', 10,
        timestamptz '2026-11-10 10:00 America/Lima');

-- ------------------------------------------------ 1 y 2. Sin horas: sin repartir
select test.como_usuario(:'gerente_id');
set local role authenticated;
select test.afirmar(pg_temp.sin_repartir('PLANILLA_TALLER') = 1500,
  format('Gerencia ve sin repartir el ajuste de la planilla de taller de un mes sin horas: %s', pg_temp.sin_repartir('PLANILLA_TALLER')));
select test.afirmar(pg_temp.sin_repartir('GASTOS_DEL_MES') = 600,
  format('y los gastos de antes, en partes iguales y con tasa, enteros: %s', pg_temp.sin_repartir('GASTOS_DEL_MES')));
select test.afirmar((select r.nombre from public.resultados_metal_work(date '2026-11-01', date '2026-11-30') r
                      where r.clave = 'PLANILLA_TALLER') = '2026-11',
  'con el mes de la planilla');
reset role;

select test.como_usuario(:'conta_id');
set local role authenticated;
select test.afirmar(pg_temp.sin_repartir('PLANILLA_TALLER') = 1500 and pg_temp.sin_repartir('GASTOS_DEL_MES') = 600,
  'Contabilidad ve lo mismo');
reset role;

-- ------------------------------ 3. Con horas en OFICINA, los gastos van a OFICINA
-- Las horas se cargan a mano: rrhh_registrar_tareo no acepta días de hace más de
-- un año y la prueba tiene que seguir valiendo.
select test.como_usuario(:'admin_id');
do $$
declare v_id uuid;
begin
  insert into public.trabajadores (nombres, apellidos, dni, activo, planilla, area_id, fecha_ingreso)
  values ('Beto', 'Check 509', '50900001', true, 'TALLER', (select id from public.areas where codigo = 'MTZ'), date '2026-01-05')
  returning id into v_id;
  insert into public.trabajador_costos (trabajador_id, costo_mensual) values (v_id, 2400);
  perform set_config('prueba.beto', v_id::text, true);
  insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
  values (v_id, date '2026-11-11', 'OFICINA', 2, 'Inventario', 10, 20);
end $$;

select test.como_usuario(:'gerente_id');
set local role authenticated;
select test.afirmar(pg_temp.sin_repartir('GASTOS_DEL_MES') is null,
  format('con horas en OFICINA los gastos de antes ya no salen sin repartir: %s', pg_temp.sin_repartir('GASTOS_DEL_MES')));
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo('OFICINA') l
                      where l.referencia_id in ('50900000-0000-4000-8000-000000000001', '50900000-0000-4000-8000-000000000002')) = 420,
  'los lleva OFICINA, como se registraron: 400 entero y el 10 % de 200');
select test.afirmar(pg_temp.sin_repartir('PLANILLA_TALLER') = 1500,
  'la planilla sigue sin repartir: OFICINA no es una unidad');
reset role;

-- ------------------------------------ 4. Con horas en una unidad, nada sin repartir
select test.como_usuario(:'admin_id');
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
values (current_setting('prueba.beto')::uuid, date '2026-11-12', 'CHK509_U_26/11', 10, 'Armado', 10, 100);

select test.como_usuario(:'gerente_id');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.resultados_metal_work(date '2026-11-01', date '2026-11-30') r
                                 where r.tipo = 'SIN_REPARTIR' and r.clave in ('PLANILLA_TALLER', 'GASTOS_DEL_MES')),
  format('con horas en una unidad no sale nada sin repartir: planilla %s, gastos %s',
         pg_temp.sin_repartir('PLANILLA_TALLER'), pg_temp.sin_repartir('GASTOS_DEL_MES')));
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo('CHK509_U_26/11') l
                      where l.concepto = 'Ajuste de la planilla de taller 11/2026') = 1500,
  'el ajuste de la planilla va entero a la unidad con horas');
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo('CHK509_U_26/11') l
                      where l.referencia_id in ('50900000-0000-4000-8000-000000000001', '50900000-0000-4000-8000-000000000002')) = 220,
  'y de los gastos de antes, su parte: 200 de los 400 y el 10 % de 200');
reset role;

select 'CHECK 509 OK' as resultado;
rollback;
