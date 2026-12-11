-- El código interno se sugiere al cargar la OT (migración 20261211200000;
-- observaciones de Administración, pedido 9, 2026-12-11).
-- Se comprueba con la cuenta del puesto y `set local role authenticated`:
--   * Administración (`ordenes.crear`) recibe la sugerencia: las partes del
--     último código de esa carrocería (sin el de una OT anulada), la categoría
--     escrita con letra (04 → O4), el año de hoy y el correlativo que sigue,
--     contando también el código viejo escrito con guion bajo;
--   * la carrocería sin código anterior da solo el comienzo, del catálogo;
--   * la que tampoco tiene catálogo útil no da nada;
--   * la cotización cuya OT se anuló no recibe uno nuevo: se dice el que tenía;
--   * un correlativo de siete cifras no corre la serie del año;
--   * al guardar, `codigo_interno_tomado` dice si el código nuevo ya no está
--     libre: el mismo código con otros separadores, o el mismo correlativo del
--     año con otra carrocería, también el que una unidad vieja recibe con la
--     ventana abierta (`unidades.codigo_desde`); el que sigue está libre;
--   * la OT que no nació de una cotización también da su código como anterior;
--   * Diseño, sin `ordenes.crear`, no recibe ninguna de las dos; anon no las ejecuta.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA560', 'Oficina', 'qa-560-oficina@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA560', 'Diseño', 'qa-560-diseno@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.anio', to_char(now() at time zone 'America/Lima', 'YY'), true);
-- El correlativo que ya hay este año, para que la prueba valga con los datos que tenga la base.
-- La forma es la de la función: lo que no calza con ella no cuenta para el correlativo.
select set_config('prueba.forma', '^([A-Z]{2,4})_(CM|SR)(?:_([NO0])([1-4]))?_0*([0-9]{1,2})_([0-9]{2})[/_]([0-9]{1,6})$', true);
select set_config('prueba.max_previo', coalesce((
  select max((regexp_match(codigo_interno, current_setting('prueba.forma')))[7]::int)
    from public.unidades
   where (regexp_match(codigo_interno, current_setting('prueba.forma')))[6] = current_setting('prueba.anio')), 0)::text, true);

-- Armazón, sin pasar por las reglas de esas tablas.
set local session_replication_role = replica;
create temp table q560 (clave text primary key, id uuid not null default gen_random_uuid()) on commit drop;
insert into q560 (clave) values ('cliente'), ('tc_hist'), ('tc_cat'), ('tc_nada'),
  ('cot_a'), ('cot_b'), ('cot_c'), ('cot_d'), ('cot_hist'), ('cot_cat'), ('cot_nada'),
  ('u_a'), ('u_b'), ('u_c'), ('u_d'), ('ot_a'), ('ot_b'), ('ot_c'), ('ot_d'),
  ('cot_anul'), ('u_anul'), ('ot_anul'), ('u_larga'),
  ('tc_ot'), ('cot_ot'), ('u_ot'), ('ot_sin_cot'), ('u_vieja');
create function pg_temp.id(p text) returns uuid language sql as $$ select id from q560 where clave = p $$;

insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
values (pg_temp.id('cliente'), 'RUC', '20990000560', 'QA CLIENTE DEL CODIGO 560 S.A.C.');
insert into public.tipos_carroceria (id, codigo, nombre, tipo_unidad, categoria_vehicular) values
  (pg_temp.id('tc_hist'), 'QAX', 'QA con historia 560', 'SEMIRREMOLQUE', 'O4'),
  (pg_temp.id('tc_cat'),  'QAY', 'QA solo catálogo 560', 'CARROCERIA_MONTADA', 'N3'),
  (pg_temp.id('tc_nada'), 'QA_SIN_SIGLAS_560', 'QA sin siglas 560', null, null),
  (pg_temp.id('tc_ot'),   'QAU', 'QA de OT sin cotización 560', 'CARROCERIA_MONTADA', 'N2');
insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage)
select pg_temp.id(c), '9' || row_number() over () || '60-2099', pg_temp.id('cliente'), pg_temp.id(tc), 'qa.pdf', 'cot/' || pg_temp.id(c) || '/qa.pdf'
  from (values ('cot_a', 'tc_hist'), ('cot_b', 'tc_hist'), ('cot_c', 'tc_hist'), ('cot_d', 'tc_cat'),
               ('cot_hist', 'tc_hist'), ('cot_cat', 'tc_cat'), ('cot_nada', 'tc_nada'), ('cot_anul', 'tc_hist'),
               ('cot_ot', 'tc_ot')) v(c, tc);
-- A, la más vieja; B, la última válida, con la categoría escrita con cero; C, más nueva pero de una OT
-- anulada. D es de QAY, con OT anulada y el correlativo con guion bajo: cuenta para el correlativo, no
-- como código anterior de QAY.
insert into public.unidades (id, cliente_id, codigo_interno, creado_en) values
  (pg_temp.id('u_a'), pg_temp.id('cliente'), 'QAX_SR_O4_8_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 1), now() - interval '3 days'),
  (pg_temp.id('u_b'), pg_temp.id('cliente'), 'QAX_SR_04_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 2), now() - interval '2 days'),
  (pg_temp.id('u_c'), pg_temp.id('cliente'), 'QAX_SR_O4_5_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 3), now() - interval '1 day'),
  (pg_temp.id('u_d'), pg_temp.id('cliente'), 'QAZ_CM_N2_1_' || current_setting('prueba.anio') || '_' || (current_setting('prueba.max_previo')::int + 4), now() - interval '4 days'),
  -- La de la OT anulada de cot_anul, de otro año para no mover el correlativo de este.
  (pg_temp.id('u_anul'), pg_temp.id('cliente'), 'QAX_SR_O4_9_' || lpad(((current_setting('prueba.anio')::int + 99) % 100)::text, 2, '0') || '/7', now() - interval '5 days'),
  -- Un correlativo escrito con ceros de más: siete cifras, no cuenta.
  (pg_temp.id('u_larga'), pg_temp.id('cliente'), 'QAW_SR_O4_1_' || current_setting('prueba.anio') || '/9999999', now() - interval '6 days'),
  -- La de una OT que no nació de una cotización (la de antes del circuito), de otro año.
  (pg_temp.id('u_ot'), pg_temp.id('cliente'), 'QAU_CM_N2_3_' || lpad(((current_setting('prueba.anio')::int + 99) % 100)::text, 2, '0') || '/8', now() - interval '7 days'),
  -- Una unidad vieja sin código: después se le da uno, como con «Editar OT».
  (pg_temp.id('u_vieja'), pg_temp.id('cliente'), null, now() - interval '30 days');
insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro, motivo_anulacion, cotizacion_pdf_id, unidad_id)
select pg_temp.id(o), n, pg_temp.id('cliente'), :'sede_id', 'FABRICACION', 'NORMAL', 'Orden QA 560', e::public.estado_ot, current_date,
       case when e = 'ANULADA' then 'Prueba 560' end, pg_temp.id(c), pg_temp.id(u)
  from (values ('ot_a', '9561-2099', 'APROBADA', 'cot_a', 'u_a'), ('ot_b', '9562-2099', 'APROBADA', 'cot_b', 'u_b'),
               ('ot_c', '9563-2099', 'ANULADA', 'cot_c', 'u_c'), ('ot_d', '9564-2099', 'ANULADA', 'cot_d', 'u_d'),
               ('ot_anul', '9565-2099', 'ANULADA', 'cot_anul', 'u_anul')) v(o, n, e, c, u);
insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro, unidad_id, tipo_carroceria_id)
values (pg_temp.id('ot_sin_cot'), '9566-2099', pg_temp.id('cliente'), :'sede_id', 'FABRICACION', 'NORMAL', 'Orden QA 560 sin cotización',
        'APROBADA', current_date, pg_temp.id('u_ot'), pg_temp.id('tc_ot'));
set local session_replication_role = origin;

-- Lo que la cuenta recibe para la cotización.
create function pg_temp.sugerencia(p_quien text, p_cot text) returns jsonb language plpgsql as $$
declare
  v jsonb;
  v_cot constant uuid := pg_temp.id(p_cot);
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
  set local role authenticated;
  select to_jsonb(s) into v from public.codigos_internos_sugeridos(array[v_cot]) s;
  reset role;
  return v;
end $$;

-- 1. Quién la ejecuta ------------------------------------------------------------
select test.afirmar(
  not has_function_privilege('anon', 'public.codigos_internos_sugeridos(uuid[])', 'execute')
  and not has_function_privilege('anon', 'public.codigo_interno_tomado(text, uuid, timestamptz)', 'execute'),
  'anon no ejecuta codigos_internos_sugeridos ni codigo_interno_tomado');
select test.afirmar(
  (select bool_and(prosecdef and proconfig::text like '%search_path=public%') and count(*) = 2
     from pg_proc where proname in ('codigos_internos_sugeridos', 'codigo_interno_tomado')),
  'codigos_internos_sugeridos y codigo_interno_tomado son security definer con search_path fijo');

-- 2. Con historia: la última válida, con O4, el año y el correlativo que sigue -----
select set_config('prueba.r', pg_temp.sugerencia('oficina', 'cot_hist')::text, true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'sugerido'
    = 'QAX_SR_O4_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 5),
  'Administración recibe la base de la última OT válida, con O4 y el correlativo que sigue (contando el de guion bajo): ' || current_setting('prueba.r'));
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'de_donde' = 'ANTERIOR'
  and current_setting('prueba.r')::jsonb ->> 'anterior' = 'QAX_SR_04_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 2),
  'la sugerencia con historia dice ANTERIOR y de qué código sale, y el de siete cifras no corrió la serie');

-- 2b. La cotización cuya OT se anuló: no recibe uno nuevo, se dice el que tenía.
select set_config('prueba.r', pg_temp.sugerencia('oficina', 'cot_anul')::text, true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'sugerido' is null
  and current_setting('prueba.r')::jsonb ->> 'de_donde' = 'SU_OT_ANULADA'
  and current_setting('prueba.r')::jsonb ->> 'anterior' like 'QAX_SR_O4_9_%/7',
  'la cotización con su OT anulada no recibe un código nuevo y dice el que tenía: ' || current_setting('prueba.r'));

-- 2c. La carrocería cuya OT no nació de una cotización: su código también es historia.
select set_config('prueba.r', pg_temp.sugerencia('oficina', 'cot_ot')::text, true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'sugerido'
    = 'QAU_CM_N2_3_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 5)
  and current_setting('prueba.r')::jsonb ->> 'de_donde' = 'ANTERIOR',
  'el código de una OT sin cotización, de la misma carrocería, también sirve de anterior: ' || current_setting('prueba.r'));

-- 3. Solo catálogo: el comienzo, sin inventar el número de la configuración --------
-- (la OT de D es de QAY pero está anulada: no cuenta como código anterior).
select set_config('prueba.r', pg_temp.sugerencia('oficina', 'cot_cat')::text, true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'sugerido' is null
  and current_setting('prueba.r')::jsonb ->> 'inicio' = 'QAY_CM_N3'
  and current_setting('prueba.r')::jsonb ->> 'de_donde' = 'CATALOGO'
  and (current_setting('prueba.r')::jsonb ->> 'siguiente')::int = current_setting('prueba.max_previo')::int + 5,
  'sin código anterior se da el comienzo del catálogo y el correlativo, sin código entero: ' || current_setting('prueba.r'));

-- 4. Sin siglas útiles: nada que sugerir, salvo el correlativo --------------------
select set_config('prueba.r', pg_temp.sugerencia('oficina', 'cot_nada')::text, true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'sugerido' is null
  and current_setting('prueba.r')::jsonb ->> 'inicio' is null
  and current_setting('prueba.r')::jsonb ->> 'de_donde' = 'NINGUNO',
  'una carrocería sin siglas ni código anterior no sugiere nada: ' || current_setting('prueba.r'));

-- 4b. Al guardar: si el código nuevo ya no está libre (codigo_interno_tomado) -----
-- Las unidades del armazón nacieron hace 1 a 6 días: «desde hace 10 días» las ve
-- nacer con la ventana abierta; «desde hace una hora», no.
create function pg_temp.tomado(p_codigo text, p_cot text, p_desde interval default interval '10 days') returns jsonb language plpgsql as $$
declare
  v jsonb;
  v_cot constant uuid := pg_temp.id(p_cot);
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select to_jsonb(t) into v from public.codigo_interno_tomado(p_codigo, v_cot, now() - p_desde) t;
  reset role;
  return v;
end $$;
-- El mismo código, escrito con otros separadores: tomado, por la unidad B.
select set_config('prueba.r', coalesce(pg_temp.tomado(
  'qax-sr-04-7-' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 2), 'cot_hist')::text, 'null'), true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'tomado_por' like 'QAX_SR_04_7_%'
  and (current_setting('prueba.r')::jsonb ->> 'de_esta_cotizacion')::boolean = false
  and (current_setting('prueba.r')::jsonb ->> 'siguiente')::int = current_setting('prueba.max_previo')::int + 5,
  'el mismo código (con otros separadores) ya no está libre, y se dice el correlativo que sigue: ' || current_setting('prueba.r'));
-- El mismo correlativo del año con otra carrocería: tomado.
select set_config('prueba.r', coalesce(pg_temp.tomado(
  'QAY_CM_N3_1_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 1), 'cot_cat')::text, 'null'), true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'tomado_por' like 'QAX_SR_O4_8_%',
  'el mismo correlativo del año con otra carrocería tampoco está libre: ' || current_setting('prueba.r'));
-- El mismo código, pero de una unidad que ya estaba al abrir la ventana: es el
-- código viejo del cliente, se le suma como siempre.
select test.afirmar(
  pg_temp.tomado('QAX_SR_04_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 2), 'cot_hist', interval '1 hour') is null,
  'una unidad que ya estaba al abrir la ventana no cuenta como tomada');
-- El que sigue: libre.
select test.afirmar(
  pg_temp.tomado('QAX_SR_O4_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 5), 'cot_hist') is null,
  'el correlativo que sigue está libre');
-- El de la OT vigente de esta misma cotización: lo dice.
select set_config('prueba.r', coalesce(pg_temp.tomado(
  'QAX_SR_O4_8_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 1), 'cot_a')::text, 'null'), true);
select test.afirmar(
  (current_setting('prueba.r')::jsonb ->> 'de_esta_cotizacion')::boolean
  and not (current_setting('prueba.r')::jsonb ->> 'le_quedan_unidades')::boolean,
  'si lo tiene la OT de esta misma cotización, lo dice, y que no le quedan unidades: ' || current_setting('prueba.r'));
-- La misma cotización, de dos unidades: le queda una, y la ventana lo dice distinto.
set local session_replication_role = replica;
update public.cotizaciones_pdf set cantidad_unidades = 2 where id = pg_temp.id('cot_a');
set local session_replication_role = origin;
select set_config('prueba.r', coalesce(pg_temp.tomado(
  'QAX_SR_O4_8_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 1), 'cot_a')::text, 'null'), true);
select test.afirmar(
  (current_setting('prueba.r')::jsonb ->> 'de_esta_cotizacion')::boolean
  and (current_setting('prueba.r')::jsonb ->> 'le_quedan_unidades')::boolean,
  'con dos unidades y una OT, le queda una unidad: ' || current_setting('prueba.r'));

-- Una unidad que ya existía y recibe el código con la ventana abierta («Editar OT»):
-- nació hace 30 días, pero el código lo tomó ahora.
update public.unidades
   set codigo_interno = 'QAV_SR_O4_2_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 6)
 where id = pg_temp.id('u_vieja');
select set_config('prueba.r', coalesce(pg_temp.tomado(
  'QAX_SR_O4_7_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 6), 'cot_hist', interval '1 hour')::text, 'null'), true);
select test.afirmar(
  current_setting('prueba.r')::jsonb ->> 'tomado_por' like 'QAV_SR_O4_2_%',
  'el correlativo que una unidad vieja recibió con la ventana abierta tampoco está libre: ' || current_setting('prueba.r'));
select test.afirmar(
  (select codigo_desde is not null and codigo_desde > creado_en from public.unidades where id = pg_temp.id('u_vieja')),
  'la unidad anota cuándo recibió su código');
-- El mismo código escrito con otros separadores no es un código nuevo: conserva la hora.
set local session_replication_role = replica;
update public.unidades set codigo_desde = null where id = pg_temp.id('u_a');
set local session_replication_role = origin;
update public.unidades set codigo_interno = replace(replace(codigo_interno, '_', '-'), '/', '-') where id = pg_temp.id('u_a');
select test.afirmar(
  (select codigo_desde is null from public.unidades where id = pg_temp.id('u_a'))
  and pg_temp.tomado('QAX_SR_O4_8_' || current_setting('prueba.anio') || '/' || (current_setting('prueba.max_previo')::int + 1), 'cot_hist', interval '1 hour') is null,
  'reescribir el mismo código con guiones no lo vuelve tomado');

-- 5. Diseño, sin ordenes.crear, no la recibe ---------------------------------------
select set_config('prueba.cot_hist', pg_temp.id('cot_hist')::text, true);
select test.como_usuario(current_setting('prueba.diseno')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select * from public.codigos_internos_sugeridos(array[%L]::uuid[])', current_setting('prueba.cot_hist')),
  'Diseño no recibe el código sugerido', 'No tienes permiso');
select test.debe_fallar(
  format('select * from public.codigo_interno_tomado(%L, %L, now())', 'X', current_setting('prueba.cot_hist')),
  'Diseño no pregunta si un código está tomado', 'No tienes permiso');
reset role;

rollback;
