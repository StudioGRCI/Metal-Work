-- =============================================================================
-- LOS AVISOS LLEGAN AL CELULAR
-- -----------------------------------------------------------------------------
-- StudioGRCI pidió el 2026-12-09 que las notificaciones se puedan activar en el
-- celular al instalar la aplicación («Ok, con tus recomendaciones»). Hasta hoy
-- los avisos solo se veían con el sistema abierto: la campana y /avisos. Con la
-- aplicación cerrada o el celular bloqueado no llegaba nada, y quien espera una
-- aprobación o un material se enteraba cuando volvía a entrar.
--
-- Lo que decidió:
--   - Llegan TODOS los avisos de la campana: ya van solo a quien le toca.
--   - En la pantalla bloqueada se ven el título y el detalle.
--   - A cualquier hora: la noche la resuelve el «No molestar» de cada celular.
--
-- Cómo queda:
--   1. `aparatos_de_avisos`: cada celular (o computadora) donde una persona
--      activó los avisos, hasta cinco por persona. Lo anota y lo quita la propia
--      persona, con las funciones de abajo; nadie escribe la tabla directo. Solo
--      se aceptan direcciones de los servicios de avisos de Google, Apple,
--      Mozilla y Microsoft: la función que envía no le escribe a otra dirección.
--   2. Un mismo aparato es de una sola cuenta. En el celular compartido, al
--      salir del sistema el aparato se suelta; si la sesión terminó sin salir y
--      entra otra cuenta, el navegador lo suelta demostrando que lo tiene
--      (`soltar_aparato_de_avisos`, con su clave `auth`, que solo conoce él).
--   3. Cada aviso nuevo de una persona activa que tiene aparatos sale, después
--      del commit, a la función `avisos-al-celular` de Supabase, que lo manda con
--      las claves propias del sistema y anota cómo le fue (`ultimo_intento_en`,
--      `ultimo_envio_en`, `ultimo_error`). La dirección de la función y su clave
--      viven en el Vault (`avisos_celular_url`, `avisos_celular_secreto`), no en
--      el repositorio, que es público. Sin ellas el aviso entra igual a la
--      campana y no sale a ningún lado.
--   4. Si el envío falla, el aviso entra igual: el celular es un extra, la
--      campana sigue siendo la que manda.
--   5. `probar_aviso_en_el_celular`: la persona se manda un aviso de prueba
--      para ver que le llega a ESTE celular. Si el envío no está configurado lo
--      dice, en vez de dar por mandado lo que no sale. Uno por minuto.
--
-- No borra datos. El único DROP es el de la prueba sin aparato de una versión
-- anterior de esta migración, que solo tuvieron las bases de prueba; el
-- disparador va con `create or replace trigger` y la política dentro de un
-- `do`. Volver a correrla deja lo mismo.
-- =============================================================================

-- 0. pg_net: el envío sale de la base sin esperar la respuesta ------------------------------------
-- Solo donde existe (Supabase). En el banco local no está, y el disparador lo sabe.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

-- 1. Los aparatos de cada persona ----------------------------------------------------------------
-- `endpoint`, `p256dh` y `auth` se llaman como en el estándar de avisos (Push
-- API): son los nombres que da el navegador y que espera la librería que envía.
create table if not exists public.aparatos_de_avisos (
  id               uuid primary key default gen_random_uuid(),
  usuario_id       uuid not null references public.usuarios(id) on delete cascade,
  -- La dirección que da el servicio de avisos para este aparato.
  endpoint         text not null unique
                   check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh           text not null check (length(p256dh) between 20 and 200),
  auth             text not null check (length(auth) between 8 and 100),
  -- Cómo lo reconoce la persona: «Android · Chrome», «iPhone · app instalada».
  aparato          text check (length(aparato) <= 120),
  -- Cuándo la persona lo activó por última vez: solo lo escribe
  -- `guardar_aparato_de_avisos`. `actualizado_en` lo mueve también cada envío.
  activado_en      timestamptz not null default now(),
  ultimo_intento_en timestamptz,
  ultimo_envio_en  timestamptz,
  ultimo_error     text check (length(ultimo_error) <= 200),
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);

-- Una base que ya tenía la tabla de una versión anterior de esta migración
-- (las de prueba; producción no la recibió) no toma lo nuevo por el `create
-- table if not exists`, y las funciones de abajo lo nombran: sin esto,
-- «Activar» y la función que envía caerían.
alter table public.aparatos_de_avisos
  add column if not exists activado_en timestamptz not null default now(),
  add column if not exists ultimo_intento_en timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.aparatos_de_avisos'::regclass and contype = 'c'
                    and pg_get_constraintdef(oid) like '%length(ultimo_error)%') then
    alter table public.aparatos_de_avisos
      add constraint aparatos_de_avisos_ultimo_error_check check (length(ultimo_error) <= 200) not valid;
  end if;
end;
$$;
-- La prueba de la versión anterior no pedía el aparato: probaba cualquiera de la cuenta.
drop function if exists public.probar_aviso_en_el_celular();

comment on table public.aparatos_de_avisos is
  'Los celulares y computadoras donde cada persona activó los avisos. Los escriben las funciones de la migración 20261209100000 y la función avisos-al-celular.';

-- Índice por persona: cumple (b). El disparador de cada aviso nuevo, la función
-- que envía y la lista de la persona buscan por `usuario_id`, y el único índice
-- que hay es el de `endpoint`.
create index if not exists ix_aparatos_de_avisos_usuario on public.aparatos_de_avisos (usuario_id);

alter table public.aparatos_de_avisos enable row level security;

-- Cada quien ve los suyos. No hay políticas de escritura: se escribe por las
-- funciones de abajo, que ponen la cuenta de la sesión y no la que mande el
-- navegador.
do $$
begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'aparatos_de_avisos'
                    and policyname = 'ver_aparatos_de_avisos') then
    create policy ver_aparatos_de_avisos on public.aparatos_de_avisos
      for select to authenticated
      using (usuario_id = public.usuario_actual());
  end if;
end;
$$;

revoke all on public.aparatos_de_avisos from public, anon, authenticated;
grant select on public.aparatos_de_avisos to authenticated;

select public.activar_timestamps('aparatos_de_avisos');
select public.activar_registro_de_prueba('aparatos_de_avisos');
-- Sin `activar_auditoria`: no es un dato del negocio, cambia cada vez que el
-- navegador renueva la dirección, y copiar sus claves a audit_log no le sirve a
-- nadie.

-- 2. Solo los servicios de avisos ---------------------------------------------------------------
-- Google (Chrome, Edge y Samsung en Android), Apple (Safari y el iPhone),
-- Mozilla (Firefox) y Microsoft (Edge en Windows). El banco local, que no tiene
-- ninguno, nombra el suyo en `avisos.servicio_de_prueba` (lo pone
-- `probar-avisos-en-el-celular.mjs` en su base): en Supabase no existe, y nadie
-- lo puede poner desde la API.
create or replace function public.es_servicio_de_avisos(p_endpoint text)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select coalesce(p_endpoint, '') ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
      or (coalesce(current_setting('avisos.servicio_de_prueba', true), '') <> ''
          and p_endpoint like 'https://' || current_setting('avisos.servicio_de_prueba', true) || '/%');
$$;
revoke all on function public.es_servicio_de_avisos(text) from public, anon, authenticated;
comment on function public.es_servicio_de_avisos(text) is
  'Si la dirección es de un servicio de avisos (Google, Apple, Mozilla, Microsoft). La función que envía no le escribe a otra (20261209100000).';

-- 3. Anotar, quitar y soltar el aparato -------------------------------------------------------------
create or replace function public.guardar_aparato_de_avisos(
  p_endpoint text,
  p_p256dh   text,
  p_auth     text,
  p_aparato  text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_id uuid;
begin
  if v_yo is null or not exists (select 1 from public.usuarios u where u.id = v_yo and u.activo) then
    raise exception 'Tu sesión venció: vuelve a entrar para activar los avisos en este celular.';
  end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or not public.es_servicio_de_avisos(p_endpoint)
     or coalesce(length(p_p256dh), 0) not between 20 and 200
     or coalesce(length(p_auth), 0) not between 8 and 100 then
    raise exception 'El navegador no dio una dirección válida para los avisos. Vuelve a intentarlo.';
  end if;

  -- El aparato pasa de una cuenta a otra solo con su misma clave: la tiene el
  -- navegador de ese aparato, nadie más.
  insert into public.aparatos_de_avisos as a (usuario_id, endpoint, p256dh, auth, aparato)
  values (v_yo, p_endpoint, p_p256dh, p_auth, left(nullif(trim(p_aparato), ''), 120))
  on conflict (endpoint) do update
     set usuario_id   = excluded.usuario_id,
         p256dh       = excluded.p256dh,
         auth         = excluded.auth,
         aparato      = excluded.aparato,
         activado_en  = now(),
         ultimo_error = null
   where a.auth = excluded.auth or a.usuario_id = excluded.usuario_id
  returning a.id into v_id;

  if v_id is null then
    raise exception 'Este celular ya está anotado con otras claves. Toca «Dejar de recibirlos» y vuelve a activarlos.';
  end if;

  -- Hasta cinco por persona: el que pasa del tope es el que hace más tiempo no
  -- se activa (un celular cambiado, un navegador borrado). El que se acaba de
  -- activar queda siempre.
  delete from public.aparatos_de_avisos a
   where a.usuario_id = v_yo
     and a.id not in (select b.id from public.aparatos_de_avisos b
                       where b.usuario_id = v_yo
                       order by b.id = v_id desc, b.activado_en desc, b.creado_en desc
                       limit 5);

  return v_id;
end;
$$;

revoke all on function public.guardar_aparato_de_avisos(text, text, text, text) from public, anon;
grant execute on function public.guardar_aparato_de_avisos(text, text, text, text) to authenticated;
comment on function public.guardar_aparato_de_avisos(text, text, text, text) is
  'Anota el aparato donde la persona de la sesión activó los avisos. Si era de otra cuenta, pasa a esta solo con la misma clave auth. Hasta cinco por persona (20261209100000).';

-- Por su dirección: el aparato que se tiene en la mano, y el de la galleta al salir.
create or replace function public.quitar_aparato_de_avisos(p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
begin
  if v_yo is null then
    return false;
  end if;
  delete from public.aparatos_de_avisos
   where endpoint = p_endpoint and usuario_id = v_yo;
  return found;
end;
$$;

revoke all on function public.quitar_aparato_de_avisos(text) from public, anon;
grant execute on function public.quitar_aparato_de_avisos(text) to authenticated;
comment on function public.quitar_aparato_de_avisos(text) is
  'Quita un aparato de la persona de la sesión, por su dirección: deja de recibir avisos ahí. El de otra cuenta no se toca (20261209100000).';

-- Por su id: desde la lista de sus aparatos, el celular perdido o el que ya no usa.
create or replace function public.quitar_aparato_de_avisos_por_id(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
begin
  if v_yo is null then
    return false;
  end if;
  delete from public.aparatos_de_avisos
   where id = p_id and usuario_id = v_yo;
  return found;
end;
$$;

revoke all on function public.quitar_aparato_de_avisos_por_id(uuid) from public, anon;
grant execute on function public.quitar_aparato_de_avisos_por_id(uuid) to authenticated;
comment on function public.quitar_aparato_de_avisos_por_id(uuid) is
  'Quita uno de los aparatos de la persona de la sesión, desde su lista. El de otra cuenta no se toca (20261209100000).';

-- Soltar el aparato de otra cuenta demostrando que se lo tiene en la mano: la
-- dirección y la clave `auth` juntas solo las conoce el navegador de ese
-- aparato. Es lo que hace la pantalla cuando en el celular entra otra cuenta
-- sin que la anterior haya salido: si no, a ese celular le seguían llegando los
-- avisos de la anterior, con título y detalle.
create or replace function public.soltar_aparato_de_avisos(p_endpoint text, p_auth text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if public.usuario_actual() is null or p_endpoint is null or p_auth is null then
    return false;
  end if;
  delete from public.aparatos_de_avisos
   where endpoint = p_endpoint and auth = p_auth;
  return found;
end;
$$;

revoke all on function public.soltar_aparato_de_avisos(text, text) from public, anon;
grant execute on function public.soltar_aparato_de_avisos(text, text) to authenticated;
comment on function public.soltar_aparato_de_avisos(text, text) is
  'Suelta el aparato que se tiene en la mano (dirección y clave auth), sea de la cuenta que sea: en el celular compartido, para que no le lleguen los avisos de quien no salió (20261209100000).';

-- 4. El aviso nuevo sale al celular -------------------------------------------------------------
-- Si el envío está configurado: pg_net y los dos secretos del Vault.
create or replace function public.envio_al_celular_configurado()
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  return (select count(*) = 2 from vault.decrypted_secrets s
           where s.name in ('avisos_celular_url', 'avisos_celular_secreto')
             and coalesce(s.decrypted_secret, '') <> '');
end;
$$;
revoke all on function public.envio_al_celular_configurado() from public, anon, authenticated;

create or replace function public.fn_aviso_al_celular()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_url     text;
  v_secreto text;
begin
  -- Sin pg_net o sin Vault (el banco local) no hay a dónde mandarlo.
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    return new;
  end if;
  -- Solo a quien sigue en la empresa y activó algún aparato.
  if not exists (select 1 from public.aparatos_de_avisos a
                   join public.usuarios u on u.id = a.usuario_id and u.activo
                  where a.usuario_id = new.usuario_id) then
    return new;
  end if;

  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'avisos_celular_url';
  select s.decrypted_secret into v_secreto from vault.decrypted_secrets s where s.name = 'avisos_celular_secreto';
  if v_url is null or v_secreto is null then
    return new;
  end if;

  -- Solo el id: la función lee el aviso con su propia llave. pg_net lo manda
  -- después del commit; si la transacción se deshace, no sale.
  perform net.http_post(
    url                  := v_url,
    body                 := jsonb_build_object('notificacion', new.id),
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-secreto', v_secreto),
    timeout_milliseconds := 10000);
  return new;
exception when others then
  -- El celular es un extra: el aviso entra a la campana aunque no salga.
  raise warning 'El aviso % no salió al celular: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.fn_aviso_al_celular() from public, anon, authenticated;

create or replace trigger trg_aviso_al_celular
  after insert on public.notificaciones
  for each row execute function public.fn_aviso_al_celular();

-- 5. El aviso de prueba ---------------------------------------------------------------------------
create or replace function public.probar_aviso_en_el_celular(p_endpoint text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_id uuid;
begin
  if v_yo is null or not exists (select 1 from public.usuarios u where u.id = v_yo and u.activo) then
    raise exception 'Tu sesión venció: vuelve a entrar para probar los avisos.';
  end if;
  if not exists (select 1 from public.aparatos_de_avisos a where a.usuario_id = v_yo and a.endpoint = p_endpoint) then
    raise exception 'Primero activa los avisos en este celular.';
  end if;
  if not public.envio_al_celular_configurado() then
    raise exception 'El envío de avisos al celular todavía no está configurado en el sistema: avisa al administrador.';
  end if;
  if exists (select 1 from public.notificaciones n
              where n.usuario_id = v_yo and n.origen_tabla = 'aparatos_de_avisos'
                and n.creado_en > now() - interval '1 minute') then
    raise exception 'Ya te mandamos uno hace menos de un minuto: espera a que llegue.';
  end if;

  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla)
  values (v_yo, 'Aviso de prueba',
          'Si lo ves en tu celular, los avisos ya te llegan aunque la aplicación esté cerrada.',
          '/avisos', 'aparatos_de_avisos')
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.probar_aviso_en_el_celular(text) from public, anon;
grant execute on function public.probar_aviso_en_el_celular(text) to authenticated;
comment on function public.probar_aviso_en_el_celular(text) is
  'La persona de la sesión se manda un aviso de prueba, para ver que le llega a este celular. Dice si el envío no está configurado. Uno por minuto (20261209100000).';
