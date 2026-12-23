-- La cuenta dada de baja puede saber que lo está, y nada más: sigue sin leer su
-- ficha, los puestos, los permisos ni las áreas. La activa y la que no tiene
-- perfil reciben que no, y sin sesión no se pregunta.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('T721', 'Taller de pruebas de la baja') on conflict (codigo) do nothing;
select test.crear_usuario('Ada', 'Cuentas', 'ada721@demo.pe', 'ADMIN', (select id from public.sedes limit 1)) as admin_id \gset
select test.crear_usuario('Beto', 'De Baja', 'beto721@demo.pe', 'ALMACENERO', (select id from public.sedes limit 1)) as baja_id \gset
select test.crear_usuario('Celia', 'Activa', 'celia721@demo.pe', 'ALMACENERO', (select id from public.sedes limit 1)) as activa_id \gset
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.baja', :'baja_id', true);
select set_config('prueba.activa', :'activa_id', true);

do $$
declare
  v_baja uuid := current_setting('prueba.baja')::uuid;
begin
  -- Antes de la baja, no.
  perform test.como_usuario(v_baja);
  set local role authenticated;
  perform test.afirmar(not public.mi_cuenta_esta_de_baja(), 'antes de la baja, no está de baja');
  reset role;

  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform public.cambiar_estado_personal(v_baja, false);
  perform test.afirmar(not public.mi_cuenta_esta_de_baja(), 'el administrador pregunta por la suya, no por la que dio de baja');
  reset role;

  perform test.como_usuario(v_baja);
  set local role authenticated;
  perform test.afirmar(public.mi_cuenta_esta_de_baja(), 'la cuenta de baja lo sabe');
  perform test.afirmar(not exists (select 1 from public.usuarios), 'y sigue sin leer ninguna ficha, ni la suya');
  perform test.afirmar(not exists (select 1 from public.roles), 'ni los puestos');
  perform test.afirmar(not exists (select 1 from public.roles_permisos), 'ni los permisos');
  perform test.afirmar(not exists (select 1 from public.areas), 'ni las áreas');
  reset role;

  perform test.como_usuario(current_setting('prueba.activa')::uuid);
  set local role authenticated;
  perform test.afirmar(not public.mi_cuenta_esta_de_baja(), 'la activa no está de baja');
  reset role;

  -- Una cuenta con clave y sin perfil no está de baja: le falta el alta.
  perform test.como_usuario('00000000-0000-4000-8000-000000000721');
  set local role authenticated;
  perform test.afirmar(not public.mi_cuenta_esta_de_baja(), 'la que no tiene perfil no está de baja');
  reset role;

  -- Al volver a darla de alta, ya no.
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform public.cambiar_estado_personal(v_baja, true);
  reset role;
  perform test.como_usuario(v_baja);
  set local role authenticated;
  perform test.afirmar(not public.mi_cuenta_esta_de_baja(), 'reactivada, ya no está de baja');
  reset role;

  perform test.afirmar(not has_function_privilege('anon', 'public.mi_cuenta_esta_de_baja()', 'execute'), 'sin sesión no se pregunta');
end $$;

rollback;
