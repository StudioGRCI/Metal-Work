-- Seguridad a nivel de fila: cada perfil ve y hace únicamente lo suyo.
-- Las consultas se ejecutan con "set role authenticated" y el claim de sesión
-- correspondiente, igual que lo haría PostgREST en Supabase.
\set ON_ERROR_STOP on
begin;

-- Auxiliar de prueba: lee todas las órdenes saltando la seguridad por fila.
-- Sirve para tomar el identificador de una orden ajena y comprobar que el
-- INSERT la rechaza; sin esto habría que poder leerla, que es justo lo que se
-- está probando que no se puede.
create or replace function public.ot_todas_para_prueba()
returns table (id uuid, descripcion text)
language sql
stable
security definer
set search_path = public
as $fn$ select o.id, o.descripcion from public.ordenes_trabajo o $fn$;

insert into public.empresa (ruc, razon_social) values ('20100000004', 'PRUEBAS RLS S.A.C.');
insert into public.sedes (codigo, nombre) values ('T1', 'Taller principal');

select test.crear_usuario('Ana',   'Torres',  'ana@demo.pe',   'ADMIN',       (select id from public.sedes limit 1)) as admin_id \gset
-- Desde la migración 20260929110100 la jefatura de taller es Supervisión.
select test.crear_usuario('Beto',  'Ríos',    'beto@demo.pe',  'SUPERVISOR',  (select id from public.sedes limit 1)) as jefe_id \gset
select test.crear_usuario('Carla', 'Vega',    'carla@demo.pe', 'VENDEDOR',    (select id from public.sedes limit 1)) as vendedor_id \gset
select test.crear_usuario('Diego', 'Quispe',  'diego@demo.pe', 'OPERARIO',    (select id from public.sedes limit 1), true, 14) as operario_id \gset
select test.crear_usuario('Elsa',  'Mendoza', 'elsa@demo.pe',  'OPERARIO',    (select id from public.sedes limit 1), true, 14) as operario2_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20666666666', 'TRANSPORTES UNIDOS S.A.C.');

-- Dos órdenes: en la primera trabaja Diego, en la segunda no.
insert into public.ordenes_trabajo (cliente_id, sede_id, descripcion)
  select c.id, s.id, 'Tolva 18 m3 — orden de Diego'
    from public.clientes c cross join public.sedes s limit 1;
insert into public.ordenes_trabajo (cliente_id, sede_id, descripcion)
  select c.id, s.id, 'Plataforma — orden ajena'
    from public.clientes c cross join public.sedes s limit 1;

-- El evento de aprobación requiere identidad; el armazón se aprueba como ADMIN.
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set estado = 'APROBADA';

-- --- el operario ve las órdenes como todos ----------------------------------
-- El alcance por cuadrilla se fue con los partes diarios (migración 094): lo
-- que acota al operario es lo que puede escribir, no lo que puede ver.
select test.como_usuario(:'operario_id');
set role authenticated;

do $$
begin
  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = 2,
    'el operario ve las órdenes del taller: tiene ordenes.ver y ya no hay cuadrilla que lo acote');
  perform test.debe_fallar(
    'insert into public.clientes (tipo_documento, numero_documento, razon_social)
     values (''RUC'', ''20555555555'', ''CLIENTE COLADO'')',
    'un operario no puede registrar clientes');
  perform test.debe_fallar(
    'insert into public.ot_bitacora (orden_id, tipo_evento, descripcion)
     select id, ''COMENTARIO'', ''historial falso'' from public.ordenes_trabajo limit 1',
    'nadie escribe la bitácora a mano: solo la función de registro de eventos');
end $$;

reset role;

-- --- el vendedor ve órdenes pero no toca el catálogo de materiales ----------
select test.como_usuario(:'vendedor_id');
set role authenticated;

do $$
declare v_filas int;
begin
  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = 2,
    'el vendedor ve todas las órdenes');
  perform test.debe_fallar(
    'insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
     select ''X'', ''Material colado'',
            (select id from public.categorias_material limit 1),
            (select id from public.unidades_medida limit 1)',
    'el vendedor no puede crear materiales');
  -- Con RLS, un UPDATE que la política bloquea no lanza error: simplemente no
  -- alcanza ninguna fila. Se comprueba el efecto real, no la excepción.
  update public.ordenes_trabajo set estado = 'EN_PROCESO';
  get diagnostics v_filas = row_count;
  perform test.afirmar(v_filas = 0, 'el vendedor no puede mover el estado de ninguna orden');
end $$;

reset role;

-- --- Supervisión consulta la OT, pero no la mueve -----------------------------
-- La migración 20261016120000 le quitó `ordenes.ver` y `ordenes.cambiar_estado`
-- (decisión de Gerencia del 2026-10-15); la 20261202100000 le devolvió solo la
-- consulta (`ordenes.listar` y `ordenes.ver`, pedido del puesto de Producción).
-- Se comprueba con su rol real.
select test.como_usuario(:'jefe_id');
set role authenticated;

do $$
declare v_filas int;
begin
  perform test.afirmar(public.puede_ver_orden(gen_random_uuid()),
    'Supervisión consulta las órdenes (desde la 20261202100000)');
  update public.ordenes_trabajo set estado = 'EN_PROCESO';
  get diagnostics v_filas = row_count;
  perform test.afirmar(v_filas = 0, 'ni puede mover el estado de ninguna orden');
end $$;

reset role;

-- --- quien tiene el permiso de producción sí puede mover la OT --------------
-- Ninguna cuenta activa tiene hoy `ordenes.cambiar_estado` (era de las
-- jefaturas). Para seguir cuidando que la política acepte el permiso que exige
-- el disparador, la prueba se lo devuelve a Supervisión solo mientras dure.
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, p.codigo from public.roles r
  cross join (values ('ordenes.ver'), ('ordenes.cambiar_estado')) p(codigo)
 where r.codigo = 'SUPERVISOR'
on conflict do nothing;

-- Desde la migración 20260928130000 una OT no entra al taller sin las etapas
-- de Diseño con fechas de Administración; el armazón las pone como ADMIN.
select test.como_usuario(:'admin_id');
insert into public.ot_etapas (orden_id, nombre, orden_secuencia, area_id, peso_pct,
                              fecha_inicio_programada, fecha_fin_programada)
select o.id, 'Armado y soldadura', 1, (select id from public.areas where codigo = 'PRD'), 100,
       current_date, current_date + 7
  from public.ordenes_trabajo o where o.descripcion like '%Diego%';

select test.como_usuario(:'jefe_id');
set role authenticated;

do $$
declare v_filas int;
begin
  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = 2,
    'con ordenes.ver se ven todas las órdenes');

  update public.ordenes_trabajo set estado = 'EN_PROCESO'
   where descripcion like '%Diego%';

  perform test.afirmar(
    (select estado from public.ordenes_trabajo where descripcion like '%Diego%') = 'EN_PROCESO',
    'con ordenes.cambiar_estado sí se puede iniciar el trabajo');

  -- Desde la migración 20261020150000 la OT numerada no la borra nadie, ni el
  -- administrador: authenticated perdió el DELETE y un disparador lo frena.
  perform test.debe_fallar('delete from public.ordenes_trabajo',
    'nadie borra órdenes: se anulan', 'permission denied');
end $$;

reset role;

-- --- nadie puede ascenderse a sí mismo --------------------------------------
select test.como_usuario(:'operario_id');
set role authenticated;

do $$
begin
  perform test.debe_fallar(
    format('update public.usuarios set rol_id = (select id from public.roles where codigo = ''ADMIN'')
             where id = %L', public.usuario_actual()),
    'un usuario no puede cambiarse el rol a administrador');

  update public.usuarios set telefono = '987654321' where id = public.usuario_actual();
  perform test.afirmar(
    (select telefono from public.usuarios where id = public.usuario_actual()) = '987654321',
    'pero sí puede corregir sus propios datos de contacto');
end $$;

reset role;

-- --- el administrador pasa por encima de todo --------------------------------
select test.como_usuario(:'admin_id');
set role authenticated;

do $$
begin
  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = 2,
    'el administrador ve todas las órdenes');
  perform test.afirmar(
    (select count(*) from public.audit_log) > 0,
    'y tiene acceso al historial de auditoría');
end $$;

reset role;

-- --- el operario no puede ampliarse el alcance a sí mismo --------------------
-- Las dos puertas que encontró la auditoría. Antes del blindaje estas dos
-- comprobaciones pasaban sin error: esa era exactamente la falla.
select test.como_usuario(:'operario_id');
set role authenticated;

do $$
declare v_visibles_antes int;
begin
  select count(*) into v_visibles_antes from public.ordenes_trabajo;

  -- Puerta A: dejar de ser operario para dejar de estar restringido.
  perform test.debe_fallar(
    format('update public.usuarios set es_operario = false where id = %L',
           current_setting('request.jwt.claim.sub', true)),
    'el operario no puede quitarse a sí mismo la marca de operario');

  perform test.debe_fallar(
    format('update public.usuarios set costo_hora = 999 where id = %L',
           current_setting('request.jwt.claim.sub', true)),
    'ni cambiarse su costo por hora');

  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = v_visibles_antes,
    'y su alcance de órdenes no cambió tras los intentos');
end $$;

reset role;

-- --- las funciones privilegiadas exigen su permiso ---------------------------
select test.como_usuario(:'operario_id');
set role authenticated;

do $$
begin
  perform test.debe_fallar(
    'select public.exigir_permiso(''produccion.actividades'')',
    'un operario no tiene permiso para armar la lista de actividades');
  perform test.debe_fallar(
    'select public.exigir_permiso(''usuarios.gestionar'')',
    'ni para dar de alta personal');
end $$;

reset role;

-- --- y las internas no son alcanzables --------------------------------------
select test.como_usuario(:'operario_id');
set role authenticated;

do $$
begin
  perform test.debe_fallar(
    'select public.siguiente_correlativo(''ORDEN_TRABAJO'')',
    'nadie quema correlativos a mano');
end $$;

reset role;

-- --- sin sesión no se ve nada ------------------------------------------------
select set_config('request.jwt.claim.sub', '', true);
set role authenticated;

do $$
begin
  perform test.afirmar(
    (select count(*) from public.ordenes_trabajo) = 0,
    'sin sesión válida no se ve ninguna orden');
  perform test.afirmar(
    (select count(*) from public.clientes) = 0,
    'ni ningún cliente');
end $$;

reset role;
rollback;
