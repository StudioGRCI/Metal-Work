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
--      activó los avisos. Lo anota y lo quita la propia persona, con
--      `guardar_aparato_de_avisos` y `quitar_aparato_de_avisos`; nadie escribe
--      la tabla directo. Un mismo aparato es de una sola cuenta: si en el
--      celular compartido entra otra persona y los activa, pasa a ser suyo. Al
--      salir del sistema, la aplicación lo suelta.
--   2. Cada aviso nuevo de una persona que tiene aparatos sale, después del
--      commit, a la función `avisos-al-celular` de Supabase, que lo manda con
--      las claves propias del sistema. La dirección de la función y su clave
--      viven en el Vault (`avisos_celular_url`, `avisos_celular_secreto`), no
--      en el repositorio, que es público. Sin ellas —el banco local, o antes de
--      configurarlas— el aviso entra igual a la campana y no sale a ningún lado.
--   3. Si el envío falla, el aviso entra igual: el celular es un extra, la
--      campana sigue siendo la que manda.
--   4. `probar_aviso_en_el_celular`: la persona se manda un aviso de prueba a sí
--      misma para comprobar que le llega. Uno por minuto como mucho.
--
-- Sin DROP de datos ni DELETE. Volver a correrla deja lo mismo.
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
create table if not exists public.aparatos_de_avisos (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references public.usuarios(id) on delete cascade,
  -- La dirección que da el navegador para mandarle avisos a ese aparato.
  endpoint        text not null unique
                  check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh          text not null check (length(p256dh) between 20 and 200),
  auth            text not null check (length(auth) between 8 and 100),
  -- Cómo lo reconoce la persona: «Android · Chrome», «iPhone · app instalada».
  aparato         text check (length(aparato) <= 120),
  ultimo_envio_en timestamptz,
  ultimo_error    text,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

comment on table public.aparatos_de_avisos is
  'Los celulares y computadoras donde cada persona activó los avisos. Los escriben guardar_aparato_de_avisos y quitar_aparato_de_avisos (20261209100000).';

-- Índice por persona: cumple (b). El disparador de cada aviso nuevo y la función
-- que envía buscan por `usuario_id`, y el único índice que hay es el de
-- `endpoint`.
create index if not exists ix_aparatos_de_avisos_usuario on public.aparatos_de_avisos (usuario_id);

alter table public.aparatos_de_avisos enable row level security;

-- Cada quien ve los suyos. No hay políticas de escritura: se escribe por las
-- funciones de abajo, que ponen la cuenta de la sesión y no la que mande el
-- navegador.
drop policy if exists ver_aparatos_de_avisos on public.aparatos_de_avisos;
create policy ver_aparatos_de_avisos on public.aparatos_de_avisos
  for select to authenticated
  using (usuario_id = public.usuario_actual());

revoke all on public.aparatos_de_avisos from public, anon, authenticated;
grant select on public.aparatos_de_avisos to authenticated;

select public.activar_timestamps('aparatos_de_avisos');
select public.activar_registro_de_prueba('aparatos_de_avisos');
-- Sin `activar_auditoria`: no es un dato del negocio, cambia cada vez que el
-- navegador renueva la dirección, y copiar sus claves a audit_log no le sirve a
-- nadie.

-- 2. Anotar y quitar el aparato -------------------------------------------------------------------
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
  if p_endpoint is null or p_endpoint not like 'https://%' or length(p_endpoint) > 1000
     or coalesce(length(p_p256dh), 0) not between 20 and 200
     or coalesce(length(p_auth), 0) not between 8 and 100 then
    raise exception 'El navegador no dio una dirección válida para los avisos. Vuelve a intentarlo.';
  end if;

  insert into public.aparatos_de_avisos (usuario_id, endpoint, p256dh, auth, aparato)
  values (v_yo, p_endpoint, p_p256dh, p_auth, left(nullif(trim(p_aparato), ''), 120))
  on conflict (endpoint) do update
     set usuario_id   = excluded.usuario_id,
         p256dh       = excluded.p256dh,
         auth         = excluded.auth,
         aparato      = excluded.aparato,
         ultimo_error = null
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.guardar_aparato_de_avisos(text, text, text, text) from public, anon;
grant execute on function public.guardar_aparato_de_avisos(text, text, text, text) to authenticated;
comment on function public.guardar_aparato_de_avisos(text, text, text, text) is
  'Anota el aparato donde la persona de la sesión activó los avisos. Si ya era de otra cuenta, pasa a la de la sesión (20261209100000).';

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
  'Quita un aparato de la persona de la sesión: deja de recibir avisos ahí. El de otra cuenta no se toca (20261209100000).';

-- 3. El aviso nuevo sale al celular -------------------------------------------------------------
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
  if not exists (select 1 from public.aparatos_de_avisos a where a.usuario_id = new.usuario_id) then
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

drop trigger if exists trg_aviso_al_celular on public.notificaciones;
create trigger trg_aviso_al_celular
  after insert on public.notificaciones
  for each row execute function public.fn_aviso_al_celular();

-- 4. El aviso de prueba ---------------------------------------------------------------------------
create or replace function public.probar_aviso_en_el_celular()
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
  if not exists (select 1 from public.aparatos_de_avisos a where a.usuario_id = v_yo) then
    raise exception 'Primero activa los avisos en este celular.';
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

revoke all on function public.probar_aviso_en_el_celular() from public, anon;
grant execute on function public.probar_aviso_en_el_celular() to authenticated;
comment on function public.probar_aviso_en_el_celular() is
  'La persona de la sesión se manda un aviso de prueba, para ver que le llega al celular. Uno por minuto (20261209100000).';
