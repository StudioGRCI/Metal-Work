-- Las horas no se cargan a TODOS LOS ACTIVOS (migración 20261128112000; DKS,
-- 2026-11-28: «No dejar cargar horas ahí»).
--
--   1. RR. HH., con su cuenta, no carga horas a TODOS LOS ACTIVOS, escrito de
--      cualquier forma; a PLANTA y a una unidad sí.
--   2. Un reporte diario con TODOS LOS ACTIVOS no entra (uno ya subido no se
--      corrige: se anula, así que no hay cambio de código que probar).
--   3. Una fila que ya tuviera el código (de antes de la regla) se puede anular.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA01', 'Taller prueba de las horas a todos') on conflict (codigo) do nothing;
select test.crear_usuario('Rita', 'Humanos', 'rrhh508@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA01')) as rrhh_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin508@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA01')) as admin_id \gset

-- Armazón (ADMIN): una persona de taller con costo mensual.
select test.como_usuario(:'admin_id');
do $$
declare v_id uuid;
begin
  insert into public.trabajadores (nombres, apellidos, dni, activo, planilla)
  values ('Beto', 'Check 508', '50800001', true, 'TALLER') returning id into v_id;
  insert into public.trabajador_costos (trabajador_id, costo_mensual) values (v_id, 2400);
  perform set_config('prueba.beto', v_id::text, true);
end $$;

-- ----------------------------------------------------------------- 1. RR. HH.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select test.debe_fallar(format($q$select public.rrhh_registrar_tareo(%L, %L, (now() at time zone 'America/Lima')::date, 'TODOS LOS ACTIVOS', 4, null)$q$,
                               gen_random_uuid(), current_setting('prueba.beto')),
  'RR. HH. no carga horas a TODOS LOS ACTIVOS', 'Las horas no se cargan a TODOS LOS ACTIVOS');
select test.debe_fallar(format($q$select public.rrhh_registrar_tareo(%L, %L, (now() at time zone 'America/Lima')::date, ' todos  los activos ', 4, null)$q$,
                               gen_random_uuid(), current_setting('prueba.beto')),
  'tampoco escrito en minúsculas y con espacios', 'Las horas no se cargan a TODOS LOS ACTIVOS');
select test.afirmar(public.rrhh_registrar_tareo(gen_random_uuid(), current_setting('prueba.beto')::uuid,
                                                (now() at time zone 'America/Lima')::date, 'PLANTA', 4, null) is not null,
  'a PLANTA sí');
select test.afirmar(public.rrhh_registrar_tareo(gen_random_uuid(), current_setting('prueba.beto')::uuid,
                                                (now() at time zone 'America/Lima')::date, 'CHK508_U_26/11', 4, null) is not null,
  'a una unidad sí');
reset role;
select test.afirmar((select count(*) from public.tareos where trabajador_id = current_setting('prueba.beto')::uuid) = 2,
  'entraron solo las dos cargas buenas');

-- ------------------------------------------------------------ 2. Reporte diario
select test.como_usuario(:'admin_id');
select test.debe_fallar($q$insert into public.reportes_diarios (fecha, codigo_interno, asunto, descripcion)
                           values ((now() at time zone 'America/Lima')::date, 'Todos los activos', 'Limpieza', 'Orden del taller')$q$,
  'un reporte diario con TODOS LOS ACTIVOS no entra', 'Las horas no se cargan a TODOS LOS ACTIVOS');

-- ------------------------------------------- 3. La fila de antes se puede anular
-- Un tareo con el código, sembrado como si fuera de antes de la regla.
set local session_replication_role = replica;
insert into public.tareos (id, trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
values ('50800000-0000-4000-8000-000000000002', current_setting('prueba.beto')::uuid,
        (now() at time zone 'America/Lima')::date - 1, 'TODOS LOS ACTIVOS', 2, 'De antes', 10, 20);
set local session_replication_role = origin;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_anular_tareo('50800000-0000-4000-8000-000000000002', 'Era de PLANTA');
reset role;
select test.afirmar((select anulado_en is not null from public.tareos where id = '50800000-0000-4000-8000-000000000002'),
  'el tareo de antes con TODOS LOS ACTIVOS se anula sin chocar con la regla');

select 'CHECK 508 OK' as resultado;
rollback;
