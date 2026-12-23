-- Emula lo mínimo de Supabase que necesitan las migraciones para poder
-- aplicarlas y probarlas en un Postgres local (roles, schema auth, auth.uid()).
-- No forma parte del despliegue: en Supabase todo esto ya existe.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin noinherit;
  end if;
end $$;

grant anon, authenticated, service_role to authenticator;
grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
create schema if not exists storage;

-- Helper que el servicio Storage instala en Supabase para revisar rutas.
create or replace function storage.foldername(name text)
returns text[] language sql immutable as $$
  select case
    when array_length(string_to_array(name, '/'), 1) > 1
      then (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1)-1]
    else array[]::text[]
  end;
$$;

create table if not exists auth.users (
  id                uuid primary key default gen_random_uuid(),
  email             text unique,
  encrypted_password text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- La sesión abierta en cada aparato y los pases con que se renueva, que caen con
-- ella: cambiar la clave de alguien las cierra (migración 20270112120000).
create table if not exists auth.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists auth.refresh_tokens (
  id         bigint generated always as identity primary key,
  token      text not null unique,
  session_id uuid references auth.sessions(id) on delete cascade
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.role', true), '');
$$;

create or replace function auth.email() returns text
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.email', true), '');
$$;

create table if not exists storage.buckets (
  id      text primary key,
  name    text not null,
  public  boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets(id),
  name       text not null,
  owner      uuid,
  owner_id   text,
  metadata   jsonb,
  created_at timestamptz not null default now()
);

grant usage on schema auth, storage to anon, authenticated, service_role;
-- Como en Supabase, todos tienen la tabla y decide su RLS, que enciende la
-- migración 009. Sin esto el banco no podía preguntarle a las políticas de
-- Storage con el rol de la sesión, y cada check que sube un archivo se daba el
-- permiso por su cuenta.
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Utilidades para las pruebas del esquema (solo entorno local)
-- ---------------------------------------------------------------------------
create schema if not exists test;

create or replace function test.afirmar(p_condicion boolean, p_mensaje text)
returns void language plpgsql as $$
begin
  if p_condicion is not true then
    raise exception 'FALLA: %', p_mensaje using errcode = 'assert_failure';
  end if;
  raise notice '  ok · %', p_mensaje;
end;
$$;

-- Verifica que una sentencia falle. Si NO falla, la prueba falla.
--
-- `p_contiene` es opcional y es lo que separa una prueba de una coartada. Sin
-- él este ayudante da por buena CUALQUIER excepción, así que el check pasa
-- igual cuando la sentencia falla porque la rechazó la política —que es lo que
-- se quería probar— que cuando falla porque una columna está mal escrita. Si
-- viene, el mensaje del error tiene que contenerlo (sin distinguir mayúsculas)
-- y, si no lo contiene, la prueba falla diciendo qué error salió de verdad.
--
-- Se borra antes la versión de dos argumentos: dejar las dos vivas volvería
-- ambigua toda llamada con dos, porque el tercer parámetro tiene valor por
-- omisión. Los checks que llaman con dos siguen funcionando igual.
drop function if exists test.debe_fallar(text, text);

create or replace function test.debe_fallar(
  p_sql      text,
  p_mensaje  text,
  p_contiene text default null
) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception
    when assert_failure then raise;
    when others then
      if p_contiene is not null
         and position(lower(p_contiene) in lower(sqlerrm)) = 0 then
        raise exception 'FALLA: % · falló, pero por otra cosa: se esperaba un error que dijera «%» y dijo «%»',
          p_mensaje, p_contiene, sqlerrm
          using errcode = 'assert_failure';
      end if;
      raise notice '  ok · % (%).', p_mensaje, sqlerrm;
      return;
  end;
  raise exception 'FALLA: se esperaba un error pero la sentencia pasó · %', p_mensaje
    using errcode = 'assert_failure';
end;
$$;

-- Ejecuta como si fuera un usuario autenticado de Supabase.
create or replace function test.como_usuario(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

-- Crea un usuario completo (auth + perfil), como haría el alta real desde la
-- aplicación, y devuelve su id.
create or replace function test.crear_usuario(
  p_nombres    text,
  p_apellidos  text,
  p_correo     text,
  p_rol        text,
  p_sede       uuid default null,
  p_operario   boolean default false,
  p_costo_hora numeric default 0
) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (v_id, p_correo);
  insert into public.usuarios
    (id, nombres, apellidos, correo, rol_id, sede_id, es_operario, costo_hora)
  select v_id, p_nombres, p_apellidos, p_correo, r.id, p_sede, p_operario, p_costo_hora
    from public.roles r where r.codigo = p_rol;
  return v_id;
end;
$$;

-- Una cuenta de la caja diaria para los checks que pagan o cobran: desde la
-- migración 20261019100000 todo pago y todo cobro piden la cuenta de la que
-- sale o a la que entra. Empieza hace 30 días, sin saldo; la crea el último
-- usuario de Tesorería (el del check).
create or replace function test.crear_caja(p_moneda text default 'PEN', p_inicio date default null)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.cajas (id, nombre, tipo, banco, moneda, saldo_inicial, fecha_inicio, creado_por)
  select v_id, 'Cuenta de prueba ' || left(v_id::text, 8), 'BANCO', 'BANCO DE PRUEBA', p_moneda, 0,
         coalesce(p_inicio, (now() at time zone 'America/Lima')::date - 30), u.id
    from public.usuarios u join public.roles r on r.id = u.rol_id
   where r.codigo = 'TESORERIA'
   order by u.creado_en desc
   limit 1;
  if not found then raise exception 'test.crear_caja: crea antes el usuario de Tesorería del check'; end if;
  return v_id;
end;
$$;

-- Desde la migración 20270107140000 la planilla diaria paga también los domingos y
-- feriados de cada semana trabajada. Un check con días relativos a hoy y totales
-- escritos a mano saldría distinto según el día en que se corra: este ayudante
-- deja su calendario sin ningún día de descanso (dura lo que la transacción). La
-- regla de los descansos la prueba el check 673.
create or replace function test.sin_descansos()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update public.empresa set dias_laborables = '{1,2,3,4,5,6,7}';
  -- También para las fechas pasadas: el cambio rige desde hoy (20270107135000).
  delete from public.dias_de_taller_anteriores;
  update public.feriados set laborable = true;
end;
$$;

-- Desde la migración 20261126550000, un banco cierra su día con la captura del
-- estado de cuenta, que el navegador sube antes al bucket `cierre-caja`. Este
-- ayudante deja subida una a nombre de quien tiene la sesión, en la carpeta de
-- la cuenta, y devuelve su ruta para pasarla a `cerrar_dia_caja`. La regla la
-- prueba el check 396.
create or replace function test.captura_de_cierre(p_caja uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_ruta text := p_caja::text || '/' || gen_random_uuid()::text || '.png';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('cierre-caja', v_ruta, public.usuario_actual()::text, '{"mimetype":"image/png","size":100}'::jsonb);
  return v_ruta;
end;
$$;

-- Desde la migración 20261120400000, el insumo de materia prima o accesorio de
-- un RQ de unidad que se pasa del metrado de Diseño (o que no está en él)
-- espera el sustento y el visto (de Requerimientos desde la 20261203400000;
-- antes, de Diseño) antes de que Almacén lo revise,
-- Logística lo compre o salga del almacén. Un código sin ningún metrado no se
-- mide, así que en los checks de antes casi siempre devuelve 0; queda para el
-- que use un código con metrado: este ayudante da el visto a lo que se pase en
-- los RQ que hay en ese momento, como lo daría quien autoriza, y devuelve cuántos
-- insumos autorizó. Se llama después de registrar (o corregir) los RQ y
-- antes de la revisión de Almacén. Lo que el check 457 prueba es la regla.
create or replace function test.metrado_autorizado()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  v_filas integer := 0;
  v record;
begin
  for v in
    select m.linea_id, m.estado, m.metrado, m.exceso, l.material_id, l.cantidad, q.creado_por
      from public.metrado_por_linea(array(select id from public.requerimientos where con_metrado)) m
      join public.requerimiento_lineas l on l.id = m.linea_id
      join public.requerimientos q on q.id = l.requerimiento_id
     where m.estado in ('SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO')
  loop
    if v.estado = 'POR_AUTORIZAR' then
      update public.requerimiento_sustentos
         set decision = 'AUTORIZADO', decidido_por = v.creado_por, decidido_en = now()
       where requerimiento_linea_id = v.linea_id and decision is null;
    else
      insert into public.requerimiento_sustentos (requerimiento_linea_id, material_id, cantidad, exceso, metrado,
                                                  sustento, sustentado_por, decision, decidido_por, decidido_en)
      values (v.linea_id, v.material_id, v.cantidad, v.exceso, v.metrado,
              'Visto de prueba (test.metrado_autorizado)', v.creado_por, 'AUTORIZADO', v.creado_por, now());
    end if;
    v_filas := v_filas + 1;
  end loop;
  return v_filas;
end;
$$;

-- La orden de compra de un solo RQ, para los checks que solo necesitan una orden
-- ya hecha. La función que la arma está cerrada a las cuentas desde la migración
-- 20270122100000 (check 664): este ayudante la llama como dueño, con la sesión
-- de quien compra. Lo que se quiera probar de «Generar OC» se prueba con
-- `emitir_compra_de_requerimientos`, que es la que usa la pantalla.
create or replace function test.compra_de_un_rq(
  p_id uuid, p_requerimiento_id uuid, p_items smallint[], p_proveedor_id uuid, p_referencia text, p_detalles jsonb,
  p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean
) returns uuid language plpgsql security definer set search_path = public as $$
begin
  return public.emitir_compra_del_requerimiento(p_id, p_requerimiento_id, p_items, p_proveedor_id, p_referencia, p_detalles,
                                                p_fecha, p_condicion, p_dias, p_moneda, p_con_factura);
end;
$$;

-- Las pruebas de RLS se ejecutan con "set role authenticated", así que ese rol
-- necesita poder llamar a los ayudantes de prueba.
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

