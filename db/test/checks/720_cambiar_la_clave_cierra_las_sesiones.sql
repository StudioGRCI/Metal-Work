-- Cambiarle la clave a alguien lo saca de todos los aparatos donde entró, y a
-- nadie más; quien no puede cambiar claves tampoco cierra sesiones, y si la clave
-- no se cambia, las sesiones siguen.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('T720', 'Taller de pruebas de la clave') on conflict (codigo) do nothing;
select test.crear_usuario('Ada', 'Cuentas', 'ada720@demo.pe', 'ADMIN', (select id from public.sedes limit 1)) as admin_id \gset
select test.crear_usuario('Olga', 'Oficina', 'olga720@demo.pe', 'ADMINISTRACION', (select id from public.sedes limit 1)) as oficina_id \gset
select test.crear_usuario('Pedro', 'Perdió el Celular', 'pedro720@demo.pe', 'ALMACENERO', (select id from public.sedes limit 1)) as persona_id \gset
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.persona', :'persona_id', true);

-- Pedro entró en dos aparatos; Ada y Olga, en uno.
with s as (
  insert into auth.sessions (user_id)
  values (:'persona_id'), (:'persona_id'), (:'admin_id'), (:'oficina_id')
  returning id
)
insert into auth.refresh_tokens (token, session_id) select 'pase-720-' || id, id from s;

-- Y los avisos al celular de Pedro y de Olga están activados.
insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth)
select u, 'https://fcm.googleapis.com/720/' || u, rpad('p', 87, 'p'), rpad('a', 22, 'a')
  from unnest(array[:'persona_id', :'oficina_id']::uuid[]) u;

create function pg_temp.sesiones(p_de text) returns bigint language sql stable security definer as
  $$ select count(*) from auth.sessions where user_id = current_setting('prueba.' || p_de)::uuid $$;

do $$
declare
  v_persona uuid := current_setting('prueba.persona')::uuid;
  v_clave   text;
begin
  -- Administración no cambia claves: ni la cambia ni saca a nadie.
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.cambiar_clave_personal(%L, %L)', v_persona, 'clave-de-prueba-720'), 'Administración no cambia claves', 'usuarios.gestionar');
  perform test.debe_fallar(format('delete from auth.sessions where user_id = %L', v_persona), 'ni cierra sesiones a mano', 'permission denied');
  reset role;
  perform test.afirmar(pg_temp.sesiones('persona') = 2, 'Pedro sigue dentro en sus dos aparatos');

  -- Si la clave no se acepta, tampoco se cierra nada.
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.cambiar_clave_personal(%L, %L)', v_persona, 'corta'), 'una clave corta no entra', '8 caracteres');
  reset role;
  perform test.afirmar(pg_temp.sesiones('persona') = 2, 'y con la clave rechazada Pedro sigue dentro');

  -- El administrador se la cambia.
  set local role authenticated;
  perform public.cambiar_clave_personal(v_persona, 'clave-de-prueba-720');
  reset role;
  select encrypted_password into v_clave from auth.users where id = v_persona;
  perform test.afirmar(v_clave = crypt('clave-de-prueba-720', v_clave), 'la clave nueva quedó puesta');
  perform test.afirmar(pg_temp.sesiones('persona') = 0, 'y Pedro salió de sus dos aparatos');
  perform test.afirmar(pg_temp.sesiones('admin') = 1 and pg_temp.sesiones('oficina') = 1, 'los demás siguen dentro');
  -- La llave que los borra con la sesión es de Supabase; aquí la imita el armazón.
  perform test.afirmar((select count(*) from auth.refresh_tokens where token like 'pase-720-%') = 2, 'sus pases de renovación se fueron con las sesiones');
  perform test.afirmar((select array_agg(usuario_id) from public.aparatos_de_avisos where endpoint like '%/720/%') = array[current_setting('prueba.oficina')::uuid],
    'sus avisos ya no llegan al celular que tenía, y los de Olga sí');

  -- Y la suya: también sale él.
  set local role authenticated;
  perform public.cambiar_clave_personal(current_setting('prueba.admin')::uuid, 'otra-clave-de-prueba-720');
  reset role;
  perform test.afirmar(pg_temp.sesiones('admin') = 0, 'el administrador que cambia la suya también vuelve a entrar');
end $$;

rollback;
