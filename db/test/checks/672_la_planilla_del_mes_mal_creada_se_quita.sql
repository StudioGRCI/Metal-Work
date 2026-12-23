-- La planilla del mes que se creó mal se quita, y la de taller cierra en soles
-- (migración 20270107130000; punto 07 de la supervisión del 23/12/2026). Creada en
-- dólares, la correcta no entraba (una por tipo y mes) y solo quedaba cerrarla: el
-- mes se daba por cerrado sin que su costo llegara a los códigos. Aquí:
--   1. La de taller en dólares no se cierra; en soles, sí.
--   2. El borrador sin personas lo quita RR. HH., nadie más, y la correcta entra.
--   3. Con personas o cerrada, no se quita. La auditoría guarda la copia.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA672', 'Taller prueba 672') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA672' \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh672@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Gema', 'Gerente', 'gerencia672@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin672@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['usd', 'pen', 'persona', 'persona2']) k;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;

do $$
begin
  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  insert into public.planillas (id, tipo, periodo, moneda) values (pg_temp.id('usd'), 'TALLER', date '2031-05-01', 'USD');
  insert into public.planilla_personas (id, planilla_id, nombre, monto) values (pg_temp.id('persona'), pg_temp.id('usd'), 'Persona de la prueba 672', 500);
  -- 1. En dólares no se cierra.
  perform test.debe_fallar(format('select public.cerrar_planilla(%L)', pg_temp.id('usd')), 'la de taller en dólares no se cierra', 'va en soles');
  -- 2 y 3. Con una persona adentro no se quita; vacía, sí.
  perform test.debe_fallar(format('select public.quitar_planilla_en_borrador(%L)', pg_temp.id('usd')), 'con personas no se quita', 'tiene personas');
  perform public.quitar_persona_de_planilla(pg_temp.id('persona'));
  perform test.debe_fallar(format('delete from public.planillas where id = %L', pg_temp.id('usd')), 'nadie la borra por la API', 'permission denied');
  reset role;

  perform test.como_usuario(pg_temp.id('gerente'));
  set local role authenticated;
  perform test.debe_fallar(format('select public.quitar_planilla_en_borrador(%L)', pg_temp.id('usd')), 'Gerencia no la quita', 'rrhh.gestionar_planillas');
  reset role;
  perform test.como_usuario(pg_temp.id('admin'));
  set local role authenticated;
  perform test.debe_fallar(format('select public.quitar_planilla_en_borrador(%L)', pg_temp.id('usd')), 'el administrador tampoco', 'el administrador lo ve, pero no lo cambia');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.quitar_planilla_en_borrador(uuid)', 'execute'), 'ni nadie sin sesión');

  perform test.como_usuario(pg_temp.id('rrhh'));
  set local role authenticated;
  perform test.afirmar(public.quitar_planilla_en_borrador(pg_temp.id('usd')) = pg_temp.id('usd'), 'RR. HH. quita el borrador vacío');
  perform test.afirmar(not exists (select 1 from public.planillas where id = pg_temp.id('usd')), 'y ya no está');
  perform test.debe_fallar(format('select public.quitar_planilla_en_borrador(%L)', pg_temp.id('usd')), 'quitarla otra vez lo dice', 'ya no está');
  -- La correcta entra para el mismo tipo y mes, y se cierra.
  insert into public.planillas (id, tipo, periodo, moneda) values (pg_temp.id('pen'), 'TALLER', date '2031-05-01', 'PEN');
  insert into public.planilla_personas (id, planilla_id, nombre, monto) values (pg_temp.id('persona2'), pg_temp.id('pen'), 'Persona de la prueba 672', 500);
  perform test.afirmar(public.cerrar_planilla(pg_temp.id('pen')) = pg_temp.id('pen'), 'en soles se crea de nuevo y se cierra');
  perform test.debe_fallar(format('select public.quitar_planilla_en_borrador(%L)', pg_temp.id('pen')), 'cerrada no se quita', 'ya está cerrada');
  reset role;
  perform test.afirmar((select datos_antes ->> 'moneda' from public.audit_log
                         where tabla = 'planillas' and registro_id = pg_temp.id('usd') and accion = 'DELETE') = 'USD',
    'la auditoría guarda la copia de la que se quitó');
end $$;

\echo 672 la planilla del mes mal creada se quita: ok
rollback;
