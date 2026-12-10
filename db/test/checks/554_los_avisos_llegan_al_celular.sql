-- Los avisos llegan al celular (migración 20261209100000, pedido de StudioGRCI
-- del 2026-12-09).
--
--   1. Sin pg_net ni Vault (el banco local) el aviso entra igual a la campana.
--   2. Cada persona anota su aparato con la función, ve solo los suyos y no
--      escribe la tabla directo. Una dirección que no es https no entra.
--   3. El aviso nuevo de quien tiene aparato sale a la función de envío, con
--      su id y la clave del Vault; el de quien no tiene, no sale.
--   4. El mismo aparato activado por otra cuenta pasa a ser suyo; nadie quita
--      el de otro.
--   5. Si el envío falla, el aviso entra igual.
--   6. El aviso de prueba: solo con aparato, uno por minuto, y sale al celular.
--   7. anon no llega a nada.
--
-- Con cuentas de puesto —nunca ADMIN— y `set local role authenticated`.
-- pg_net y el Vault se imitan dentro de la transacción. Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA554', 'Almacén', 'qa-554-alm@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select test.crear_usuario('QA554', 'Logística', 'qa-554-log@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.log', :'log_id', true);

-- 1. Sin pg_net ni Vault ----------------------------------------------------------------------
do $$
begin
  perform test.afirmar(to_regnamespace('net') is null, 'El check corre sin pg_net, como el banco local.');
  insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth)
  values (current_setting('prueba.alm')::uuid, 'https://push.ejemplo.test/sin-net', repeat('p', 40), repeat('a', 16));
  perform public.notificar_a_usuario(current_setting('prueba.alm')::uuid, 'Sin pg_net', null, '/avisos', null, null);
  perform test.afirmar(exists (select 1 from public.notificaciones where titulo = 'Sin pg_net'),
    'Sin pg_net el aviso entra igual a la campana.');
  delete from public.aparatos_de_avisos where endpoint = 'https://push.ejemplo.test/sin-net';
end;
$$;

-- pg_net y el Vault de mentira: lo que la base mandaría queda anotado.
create schema net;
create table net.llamadas (url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
returns bigint language sql as $$ insert into net.llamadas values (url, body, headers); select 1::bigint $$;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values
  ('avisos_celular_url', 'https://funciones.ejemplo.test/avisos-al-celular'),
  ('avisos_celular_secreto', 'secreto-del-check');

-- 2. Cada quien anota y ve lo suyo --------------------------------------------------------------
select test.como_usuario(:'alm_id');
set local role authenticated;
do $$
declare v_id uuid;
begin
  v_id := public.guardar_aparato_de_avisos('https://push.ejemplo.test/celular-1', repeat('p', 87), repeat('a', 22), 'Android · Chrome');
  perform test.afirmar(v_id is not null, 'Almacén anota su celular.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 1, 'Almacén ve su celular.');
  perform test.afirmar((select usuario_id from public.aparatos_de_avisos) = current_setting('prueba.alm')::uuid,
    'El celular queda a nombre de la cuenta de la sesión.');
  perform test.afirmar(public.guardar_aparato_de_avisos('https://push.ejemplo.test/celular-1', repeat('q', 87), repeat('b', 22), 'Android · Chrome') = v_id,
    'Activarlo otra vez no lo repite: renueva sus claves.');
end;
$$;
select test.debe_fallar($$insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth)
  values (current_setting('prueba.log')::uuid, 'https://push.ejemplo.test/ajeno', repeat('p', 40), repeat('a', 16))$$,
  'Nadie escribe la tabla directo, ni a nombre de otro.', 'permission denied');
select test.debe_fallar($$update public.aparatos_de_avisos set usuario_id = current_setting('prueba.log')::uuid$$,
  'Nadie cambia de dueño un aparato por la API.', 'permission denied');
select test.debe_fallar($$select public.guardar_aparato_de_avisos('http://push.ejemplo.test/x', repeat('p', 87), repeat('a', 22), null)$$,
  'Una dirección que no es https no entra.', 'no dio una dirección válida');
reset role;

select test.como_usuario(:'log_id');
set local role authenticated;
do $$
begin
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 0, 'Logística no ve el celular de Almacén.');
  perform test.afirmar(not public.quitar_aparato_de_avisos('https://push.ejemplo.test/celular-1'),
    'Logística no quita el celular de Almacén.');
end;
$$;
reset role;
do $$
begin
  perform test.afirmar(exists (select 1 from public.aparatos_de_avisos where endpoint = 'https://push.ejemplo.test/celular-1'),
    'El celular de Almacén sigue ahí.');
end;
$$;

-- 3. El aviso sale al celular de quien lo tiene ----------------------------------------------------
do $$
declare v_aviso uuid;
begin
  perform public.notificar_a_usuario(current_setting('prueba.alm')::uuid, 'Material listo para recoger', 'RQ 0001', '/almacen', null, null);
  select id into v_aviso from public.notificaciones where titulo = 'Material listo para recoger';
  perform test.afirmar((select count(*) from net.llamadas) = 1, 'El aviso de Almacén sale una vez a la función de envío.');
  perform test.afirmar((select body->>'notificacion' from net.llamadas) = v_aviso::text, 'Lleva solo el id del aviso.');
  perform test.afirmar((select url from net.llamadas) = 'https://funciones.ejemplo.test/avisos-al-celular', 'Va a la dirección del Vault.');
  perform test.afirmar((select headers->>'x-secreto' from net.llamadas) = 'secreto-del-check', 'Lleva la clave del Vault.');

  perform public.notificar_a_usuario(current_setting('prueba.log')::uuid, 'Para Logística sin celular', null, '/compras', null, null);
  perform test.afirmar((select count(*) from net.llamadas) = 1, 'El aviso de quien no activó nada no sale.');
end;
$$;

-- 4. El mismo celular con otra cuenta --------------------------------------------------------------
select test.como_usuario(:'log_id');
set local role authenticated;
select public.guardar_aparato_de_avisos('https://push.ejemplo.test/celular-1', repeat('r', 87), repeat('c', 22), 'Android · Chrome');
reset role;
select test.como_usuario(:'alm_id');
set local role authenticated;
do $$
begin
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 0,
    'Si en el mismo celular otra cuenta activa los avisos, deja de ser de Almacén.');
end;
$$;
reset role;
do $$
begin
  delete from net.llamadas;
  perform public.notificar_a_usuario(current_setting('prueba.alm')::uuid, 'Ya no va a ese celular', null, '/almacen', null, null);
  perform test.afirmar((select count(*) from net.llamadas) = 0, 'El aviso de Almacén ya no sale a ese celular.');
  perform public.notificar_a_usuario(current_setting('prueba.log')::uuid, 'Ahora sí a Logística', null, '/compras', null, null);
  perform test.afirmar((select count(*) from net.llamadas) = 1, 'El de Logística sí.');
end;
$$;

-- 5. Si el envío falla, el aviso entra igual ---------------------------------------------------------
create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
returns bigint language plpgsql as $$ begin raise exception 'la cola de pg_net está caída'; end $$;
do $$
begin
  perform public.notificar_a_usuario(current_setting('prueba.log')::uuid, 'Aunque falle el envío', null, '/compras', null, null);
  perform test.afirmar(exists (select 1 from public.notificaciones where titulo = 'Aunque falle el envío'),
    'Con el envío caído, el aviso entra a la campana.');
end;
$$;
create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
returns bigint language sql as $$ insert into net.llamadas values (url, body, headers); select 1::bigint $$;

-- 6. El aviso de prueba ------------------------------------------------------------------------------
select test.como_usuario(:'alm_id');
set local role authenticated;
select test.debe_fallar($$select public.probar_aviso_en_el_celular()$$,
  'Sin celular activado no hay prueba.', 'Primero activa los avisos');
reset role;

delete from net.llamadas;
select test.como_usuario(:'log_id');
set local role authenticated;
select set_config('prueba.aviso_prueba', public.probar_aviso_en_el_celular()::text, true);
do $$
begin
  perform test.afirmar((select usuario_id from public.notificaciones where id = current_setting('prueba.aviso_prueba')::uuid) = current_setting('prueba.log')::uuid,
    'La prueba le llega a quien la pidió, en su campana.');
end;
$$;
reset role;
do $$
begin
  perform test.afirmar((select count(*) from net.llamadas where body->>'notificacion' = current_setting('prueba.aviso_prueba')) = 1,
    'La prueba sale a su celular.');
end;
$$;
set local role authenticated;
select test.debe_fallar($$select public.probar_aviso_en_el_celular()$$,
  'Una segunda prueba dentro del minuto no sale.', 'menos de un minuto');
do $$
begin
  perform test.afirmar(public.quitar_aparato_de_avisos('https://push.ejemplo.test/celular-1'), 'Logística quita su celular.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 0, 'Ya no lo ve.');
end;
$$;
reset role;

-- 7. anon no llega a nada ------------------------------------------------------------------------------
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.guardar_aparato_de_avisos(text, text, text, text)', 'execute'), 'anon no anota aparatos.');
  perform test.afirmar(not has_function_privilege('anon', 'public.quitar_aparato_de_avisos(text)', 'execute'), 'anon no quita aparatos.');
  perform test.afirmar(not has_function_privilege('anon', 'public.probar_aviso_en_el_celular()', 'execute'), 'anon no se manda pruebas.');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.fn_aviso_al_celular()', 'execute'), 'El disparador no lo llama nadie a mano.');
  perform test.afirmar(not has_table_privilege('anon', 'public.aparatos_de_avisos', 'select'), 'anon no lee aparatos.');
end;
$$;

rollback;
