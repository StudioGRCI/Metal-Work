-- Los avisos llegan al celular (migración 20261210200000, pedido de StudioGRCI
-- del 2026-12-09).
--
--   1. Sin pg_net ni Vault (el banco local) el aviso entra igual a la campana,
--      y la prueba dice que el envío no está configurado.
--   2. Cada persona anota su aparato con la función, ve solo los suyos y no
--      escribe la tabla directo. Solo entran direcciones de los servicios de
--      avisos (Google, Apple, Mozilla, Microsoft), o la del banco si la base
--      la nombra. Hasta cinco por persona.
--   3. El aviso nuevo de quien tiene aparato sale a la función de envío, con
--      su id y la clave del Vault; el de quien no tiene, o ya no está activo,
--      no sale.
--   4. El mismo aparato pasa a otra cuenta solo con su misma clave `auth`;
--      soltarlo pide dirección y clave; nadie quita el de otro.
--   5. Si el envío falla, el aviso entra igual.
--   6. El aviso de prueba: solo desde un aparato suyo, uno por minuto, y sale.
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
  values (current_setting('prueba.alm')::uuid, 'https://fcm.googleapis.com/fcm/send/sin-net', repeat('p', 40), repeat('a', 16));
  perform public.notificar_a_usuario(current_setting('prueba.alm')::uuid, 'Sin pg_net', null, '/avisos', null, null);
  perform test.afirmar(exists (select 1 from public.notificaciones where titulo = 'Sin pg_net'),
    'Sin pg_net el aviso entra igual a la campana.');
end;
$$;
select test.como_usuario(:'alm_id');
set local role authenticated;
select test.debe_fallar($$select public.probar_aviso_en_el_celular('https://fcm.googleapis.com/fcm/send/sin-net')$$,
  'Sin el envío configurado, la prueba lo dice en vez de darlo por mandado.', 'todavía no está configurado');
reset role;
delete from public.aparatos_de_avisos where endpoint = 'https://fcm.googleapis.com/fcm/send/sin-net';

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
  v_id := public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('p', 87), repeat('a', 22), 'Android · Chrome');
  perform test.afirmar(v_id is not null, 'Almacén anota su celular.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 1, 'Almacén ve su celular.');
  perform test.afirmar((select usuario_id from public.aparatos_de_avisos) = current_setting('prueba.alm')::uuid,
    'El celular queda a nombre de la cuenta de la sesión.');
  perform test.afirmar(public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('q', 87), repeat('b', 22), 'Android · Chrome') = v_id,
    'Activarlo otra vez con la misma cuenta no lo repite: renueva sus claves.');
  perform test.afirmar(public.guardar_aparato_de_avisos('https://web.push.apple.com/QGx1', repeat('p', 87), repeat('a', 22), 'iPhone') is not null,
    'Entra la dirección de Apple.');
  perform test.afirmar(public.guardar_aparato_de_avisos('https://updates.push.services.mozilla.com/wpush/v2/x', repeat('p', 87), repeat('a', 22), null) is not null,
    'Entra la de Mozilla.');
  perform test.afirmar(public.guardar_aparato_de_avisos('https://wns2-par02p.notify.windows.com/w/?token=x', repeat('p', 87), repeat('a', 22), null) is not null,
    'Entra la de Microsoft.');
end;
$$;
select test.debe_fallar($$insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth)
  values (current_setting('prueba.log')::uuid, 'https://fcm.googleapis.com/fcm/send/ajeno', repeat('p', 40), repeat('a', 16))$$,
  'Nadie escribe la tabla directo, ni a nombre de otro.', 'permission denied');
select test.debe_fallar($$update public.aparatos_de_avisos set usuario_id = current_setting('prueba.log')::uuid$$,
  'Nadie cambia de dueño un aparato por la API.', 'permission denied');
select test.debe_fallar($$select public.guardar_aparato_de_avisos('http://fcm.googleapis.com/fcm/send/x', repeat('p', 87), repeat('a', 22), null)$$,
  'Una dirección que no es https no entra.', 'no dio una dirección válida');
select test.debe_fallar($$select public.guardar_aparato_de_avisos('https://usnbwnemfqyjjkzdizgv.supabase.co/rest/v1/x', repeat('p', 87), repeat('a', 22), null)$$,
  'Una dirección que no es de un servicio de avisos no entra: la función que envía no le escribe a cualquiera.', 'no dio una dirección válida');
select test.debe_fallar($$select public.guardar_aparato_de_avisos('https://fcm.googleapis.com.ejemplo.test/x', repeat('p', 87), repeat('a', 22), null)$$,
  'Ni una que solo empieza como la de Google.', 'no dio una dirección válida');
select test.debe_fallar($$select public.guardar_aparato_de_avisos('https://push.ejemplo.test/x', repeat('p', 87), repeat('a', 22), null)$$,
  'La del banco no entra mientras la base no la nombre.', 'no dio una dirección válida');
reset role;
select set_config('avisos.servicio_de_prueba', 'push.ejemplo.test', true);
select test.como_usuario(:'alm_id');
set local role authenticated;
do $$
begin
  perform test.afirmar(public.guardar_aparato_de_avisos('https://push.ejemplo.test/banco', repeat('p', 87), repeat('a', 22), null) is not null,
    'Con la base que la nombra (el banco), entra la del banco.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 5, 'Almacén tiene cinco aparatos.');
end;
$$;
reset role;
-- El iPhone es el que hace más tiempo no se activa (dentro de la transacción
-- todos llevan el mismo now(): se le pone la fecha a mano). Los otros recibieron
-- un aviso hace poco y el iPhone hoy: lo que cuenta es cuándo se activaron, no
-- el último envío, que también mueve `actualizado_en`.
-- Sin disparadores, para que `actualizado_en` quede como se escribe: el del
-- iPhone, el más nuevo. Con el orden viejo (por `actualizado_en`) se iría otro.
set local session_replication_role = replica;
update public.aparatos_de_avisos set activado_en = now() - interval '30 days',
       ultimo_intento_en = now(), ultimo_envio_en = now(), actualizado_en = now()
 where endpoint = 'https://web.push.apple.com/QGx1';
update public.aparatos_de_avisos set activado_en = now() - interval '10 days',
       ultimo_envio_en = now() - interval '1 day', actualizado_en = now() - interval '1 day'
 where endpoint <> 'https://web.push.apple.com/QGx1' and usuario_id = :'alm_id';
set local session_replication_role = origin;
select test.como_usuario(:'alm_id');
set local role authenticated;
do $$
begin
  perform test.afirmar(public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-6', repeat('p', 87), repeat('a', 22), null) is not null,
    'Un sexto también se activa.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 5,
    'Pero quedan cinco.');
  perform test.afirmar(not exists (select 1 from public.aparatos_de_avisos where endpoint = 'https://web.push.apple.com/QGx1'),
    'Se va el que hace más tiempo no se activa.');
  perform test.afirmar(exists (select 1 from public.aparatos_de_avisos where endpoint = 'https://fcm.googleapis.com/fcm/send/celular-6'),
    'El que se acaba de activar se queda.');
end;
$$;
reset role;
select set_config('avisos.servicio_de_prueba', '', true);
-- Para lo que sigue, Almacén con un solo celular.
delete from public.aparatos_de_avisos where endpoint <> 'https://fcm.googleapis.com/fcm/send/celular-1'
  and usuario_id = :'alm_id';
do $$
begin
  perform test.afirmar((select count(*) from public.aparatos_de_avisos where usuario_id = current_setting('prueba.alm')::uuid
                          and endpoint = 'https://fcm.googleapis.com/fcm/send/celular-1') = 1,
    'El celular 1 de Almacén sigue.');
end;
$$;

select test.como_usuario(:'log_id');
set local role authenticated;
do $$
begin
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 0, 'Logística no ve el celular de Almacén.');
  perform test.afirmar(not public.quitar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1'),
    'Logística no quita el celular de Almacén por su dirección.');
  perform test.afirmar(not public.quitar_aparato_de_avisos_por_id((select id from public.aparatos_de_avisos limit 1)),
    'Ni por su id (no lo ve).');
  perform test.afirmar(not public.soltar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', 'otra-clave-xyz'),
    'Ni lo suelta sin su clave.');
end;
$$;
select test.debe_fallar($$select public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('r', 87), 'otra-clave-xyz', null)$$,
  'Logística no se queda con el celular de Almacén con otra clave.', 'ya está anotado con otras claves');
reset role;
do $$
declare v_id uuid;
begin
  select id into v_id from public.aparatos_de_avisos where endpoint = 'https://fcm.googleapis.com/fcm/send/celular-1';
  perform set_config('prueba.celular_1', v_id::text, true);
  perform test.afirmar((select usuario_id from public.aparatos_de_avisos where id = v_id) = current_setting('prueba.alm')::uuid,
    'El celular de Almacén sigue siendo suyo.');
end;
$$;
select test.como_usuario(:'log_id');
set local role authenticated;
select test.afirmar(not public.quitar_aparato_de_avisos_por_id(current_setting('prueba.celular_1')::uuid),
  'Logística no lo quita aunque sepa su id.');
reset role;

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
-- La cuenta de Almacén desactivada (sin el disparador que lo reserva a RR. HH.).
set local session_replication_role = replica;
update public.usuarios set activo = false where id = :'alm_id';
set local session_replication_role = origin;
do $$
begin
  perform public.notificar_a_usuario(current_setting('prueba.alm')::uuid, 'Para quien ya no está', null, '/almacen', null, null);
  perform test.afirmar((select count(*) from net.llamadas) = 1, 'Al que ya no está activo no le sale al celular.');
end;
$$;
set local session_replication_role = replica;
update public.usuarios set activo = true where id = :'alm_id';
set local session_replication_role = origin;

-- 4. El mismo celular con otra cuenta --------------------------------------------------------------
-- Mismo navegador, otra cuenta: el navegador da la misma dirección y la misma clave.
select test.como_usuario(:'log_id');
set local role authenticated;
select test.afirmar(public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('r', 87), repeat('b', 22), 'Android · Chrome') is not null,
  'Con su misma clave, el celular pasa a Logística.');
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

-- La sesión de Logística terminó sin salir y entra Almacén en el mismo celular:
-- el navegador lo suelta demostrando que lo tiene.
select test.como_usuario(:'alm_id');
set local role authenticated;
select test.afirmar(public.soltar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('b', 22)),
  'Almacén suelta el celular que tiene en la mano, aunque estuviera a nombre de Logística.');
reset role;
do $$
begin
  perform test.afirmar(not exists (select 1 from public.aparatos_de_avisos where endpoint = 'https://fcm.googleapis.com/fcm/send/celular-1'),
    'A ese celular ya no le llegan los avisos de Logística.');
end;
$$;
select test.como_usuario(:'log_id');
set local role authenticated;
select test.afirmar(public.guardar_aparato_de_avisos('https://fcm.googleapis.com/fcm/send/celular-1', repeat('r', 87), repeat('b', 22), 'Android · Chrome') is not null,
  'Logística lo vuelve a activar.');
reset role;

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
select test.debe_fallar($$select public.probar_aviso_en_el_celular('https://fcm.googleapis.com/fcm/send/celular-1')$$,
  'Desde un celular que no es suyo no hay prueba.', 'Primero activa los avisos');
reset role;

delete from net.llamadas;
select test.como_usuario(:'log_id');
set local role authenticated;
select set_config('prueba.aviso_prueba', public.probar_aviso_en_el_celular('https://fcm.googleapis.com/fcm/send/celular-1')::text, true);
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
select test.debe_fallar($$select public.probar_aviso_en_el_celular('https://fcm.googleapis.com/fcm/send/celular-1')$$,
  'Una segunda prueba dentro del minuto no sale.', 'menos de un minuto');
do $$
begin
  perform test.afirmar(public.quitar_aparato_de_avisos_por_id((select id from public.aparatos_de_avisos where endpoint = 'https://fcm.googleapis.com/fcm/send/celular-1')),
    'Logística quita su celular desde la lista.');
  perform test.afirmar((select count(*) from public.aparatos_de_avisos) = 0, 'Ya no lo ve.');
end;
$$;
reset role;

-- 7. anon no llega a nada ------------------------------------------------------------------------------
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.guardar_aparato_de_avisos(text, text, text, text)', 'execute'), 'anon no anota aparatos.');
  perform test.afirmar(not has_function_privilege('anon', 'public.quitar_aparato_de_avisos(text)', 'execute'), 'anon no quita aparatos.');
  perform test.afirmar(not has_function_privilege('anon', 'public.quitar_aparato_de_avisos_por_id(uuid)', 'execute'), 'anon no quita por id.');
  perform test.afirmar(not has_function_privilege('anon', 'public.soltar_aparato_de_avisos(text, text)', 'execute'), 'anon no suelta aparatos.');
  perform test.afirmar(not has_function_privilege('anon', 'public.probar_aviso_en_el_celular(text)', 'execute'), 'anon no se manda pruebas.');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.fn_aviso_al_celular()', 'execute'), 'El disparador no lo llama nadie a mano.');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.es_servicio_de_avisos(text)', 'execute'), 'El filtro de direcciones es interno.');
  perform test.afirmar(not has_function_privilege('authenticated', 'public.envio_al_celular_configurado()', 'execute'), 'Lo del Vault no se pregunta desde la API.');
  perform test.afirmar(not has_table_privilege('anon', 'public.aparatos_de_avisos', 'select'), 'anon no lee aparatos.');
end;
$$;

rollback;
