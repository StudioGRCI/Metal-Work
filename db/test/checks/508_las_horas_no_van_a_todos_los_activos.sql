-- Las horas no se cargan a TODOS LOS ACTIVOS (migraciones 20261128112000 y 113500; DKS,
-- 2026-11-28: «No dejar cargar horas ahí»).
--
--   1. RR. HH., con su cuenta, no carga horas a TODOS LOS ACTIVOS, escrito de
--      cualquier forma; a PLANTA y a una unidad sí.
--   2. La supervisora no sube un reporte diario con TODOS LOS ACTIVOS, ni entre
--      varios códigos (uno ya subido no se corrige: se anula); a PLANTA sí. Y el
--      buscador del reporte no lo ofrece.
--   3. Una fila que ya tuviera el código (de antes de la regla) se puede anular.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA01', 'Taller prueba de las horas a todos') on conflict (codigo) do nothing;
select test.crear_usuario('Rita', 'Humanos', 'rrhh508@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA01')) as rrhh_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin508@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA01')) as admin_id \gset
select test.crear_usuario('Sara', 'Supervisora', 'sup508@demo.pe', 'SUPERVISOR', (select id from public.sedes where codigo = 'QA01')) as sup_id \gset

-- Armazón (ADMIN): la supervisora es de Maestranza, y una persona de taller de
-- Maestranza con costo mensual.
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'sup_id';
do $$
declare v_id uuid;
begin
  insert into public.trabajadores (nombres, apellidos, dni, activo, planilla, area_id)
  values ('Beto', 'Check 508', '50800001', true, 'TALLER', (select id from public.areas where codigo = 'MTZ')) returning id into v_id;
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
-- Ni con guiones bajos ni con el espacio duro de un texto copiado (20261128113500).
select test.debe_fallar(format($q$select public.rrhh_registrar_tareo(%L, %L, (now() at time zone 'America/Lima')::date, 'TODOS_LOS_ACTIVOS', 4, null)$q$,
                               gen_random_uuid(), current_setting('prueba.beto')),
  'tampoco con guiones bajos', 'Las horas no se cargan a TODOS LOS ACTIVOS');
select test.debe_fallar(format($q$select public.rrhh_registrar_tareo(%L, %L, (now() at time zone 'America/Lima')::date, %L, 4, null)$q$,
                               gen_random_uuid(), current_setting('prueba.beto'), 'TODOS' || chr(160) || 'LOS ACTIVOS'),
  'tampoco con el espacio duro de un texto copiado', 'Las horas no se cargan a TODOS LOS ACTIVOS');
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
-- La supervisora de Maestranza sube el reporte por su función, como desde la pantalla.
create or replace function pg_temp.cod(p_codigo text) returns jsonb language sql as $$
  select jsonb_build_object('id', gen_random_uuid(), 'codigo_interno', p_codigo,
    'trabajos', jsonb_build_array(jsonb_build_object('descripcion', 'Limpieza', 'avance', 10, 'personal',
       jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.beto'), 'horas', 2)))),
    'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb);
$$;
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.debe_fallar($q$select public.registrar_reportes_diarios((now() at time zone 'America/Lima')::date - 1, 'Orden', 'Orden del taller',
                                                                jsonb_build_array(pg_temp.cod('Todos los activos')))$q$,
  'un reporte diario con TODOS LOS ACTIVOS no entra', 'Las horas no se cargan a TODOS LOS ACTIVOS');
select test.debe_fallar($q$select public.registrar_reportes_diarios((now() at time zone 'America/Lima')::date - 1, 'Orden', 'Orden del taller',
                                                                jsonb_build_array(pg_temp.cod('PLANTA'), pg_temp.cod(' todos  los activos ')))$q$,
  'con varios códigos tampoco, y no entra ninguno', 'Las horas no se cargan a TODOS LOS ACTIVOS');
reset role;
select test.afirmar(not exists (select 1 from public.reportes_diarios where registrado_por = current_setting('request.jwt.claim.sub')::uuid),
  'del reporte con varios códigos no quedó nada');
set local role authenticated;
select test.afirmar(cardinality(public.registrar_reportes_diarios((now() at time zone 'America/Lima')::date - 1, 'Orden', 'Orden del taller',
                                                                  jsonb_build_array(pg_temp.cod('PLANTA')))) = 1,
  'a PLANTA el reporte sí entra');
reset role;

-- ------------------------------------------- 3. La fila de antes se puede anular
-- Un tareo con el código, sembrado como si fuera de antes de la regla.
set local session_replication_role = replica;
insert into public.tareos (id, trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
values ('50800000-0000-4000-8000-000000000002', current_setting('prueba.beto')::uuid,
        (now() at time zone 'America/Lima')::date - 1, 'TODOS LOS ACTIVOS', 2, 'De antes', 10, 20);
set local session_replication_role = origin;
-- La lista del reporte diario junta los códigos de los tareos: este no se ofrece (20261128113000).
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.rrhh_codigos_internos() c where c.codigo = 'TODOS LOS ACTIVOS')
                    and exists (select 1 from public.rrhh_codigos_internos() c where c.codigo = 'PLANTA'),
  'el buscador del reporte diario no ofrece TODOS LOS ACTIVOS, y PLANTA sí');
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_anular_tareo('50800000-0000-4000-8000-000000000002', 'Era de PLANTA');
reset role;
select test.afirmar((select anulado_en is not null from public.tareos where id = '50800000-0000-4000-8000-000000000002'),
  'el tareo de antes con TODOS LOS ACTIVOS se anula sin chocar con la regla');

select 'CHECK 508 OK' as resultado;
rollback;
