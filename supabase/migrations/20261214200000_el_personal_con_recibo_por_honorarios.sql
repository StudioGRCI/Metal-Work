-- =============================================================================
-- EL PERSONAL QUE EMITE RECIBO POR HONORARIOS, CON SU MONTO FIJO
-- -----------------------------------------------------------------------------
-- Observaciones de Administración (NOTAS DEL SISTEMA, sección 3, pedido 14),
-- entrega 6 del plan aprobado el 2026-12-10:
--
--   «Tenemos personal que emite RXH se debe considerar de igual modo mismo
--    proceso, pero con montos fijos que coloque RRHH ya que será un pago fijo o
--    variaciones pequeñas. De igual modo requiero descargar reportes de ello
--    por año, mes, semana, día en formato EXCEL y PDF.»
--
-- Decisión del 2026-12-12 («En su ficha de personal»): RR. HH. marca en la
-- ficha de la persona que emite recibo por honorarios, con su RUC y su monto
-- fijo; cada periodo carga el recibo, Gerencia lo aprueba y Tesorería lo paga.
-- Sirve para la oficina y para el taller. Es el mismo proceso de los
-- subcontratos de mano de obra (Gerencia aprueba antes de que Tesorería pague),
-- sin subcontrato: la persona es de la casa.
--
--   * `trabajador_rxh`: en la ficha, si emite RxH, su RUC (persona natural), su
--     monto fijo, cada cuánto (semanal, quincenal o mensual) y si tiene la
--     suspensión de retenciones de cuarta categoría. Se corrige; dejar de
--     emitir lo marca inactivo, no se borra.
--   * `rxh_personal`: cada recibo, con su PDF, su periodo y el monto fijo que
--     tenía la ficha ese día (Gerencia ve si el recibo se aparta). Nace «por
--     aprobar»; Gerencia lo aprueba o lo observa con su motivo; al observado
--     RR. HH. le contesta (vuelve a Gerencia) o lo anula y carga el bueno. Lo
--     que dice un recibo no se corrige: se anula con su motivo. Dos recibos
--     vigentes de la misma persona no cubren los mismos días.
--   * `rxh_personal_pagos`: Tesorería paga el neto del aprobado, con su voucher
--     y desde una cuenta de la caja (origen nuevo `PAGO_RXH_PERSONAL`). Uno
--     vigente por recibo; se anula con su motivo.
--
-- Quién: RR. HH. (`rrhh.personal`) marca la ficha, carga, contesta y anula;
-- Gerencia (permiso nuevo `rrhh.aprobar_rxh`, asignado aquí) aprueba u observa;
-- Tesorería (`tesoreria.registrar_pagos` y `tesoreria.caja`, que ya tiene) paga
-- el aprobado y solo ve los aprobados; Administración (permiso nuevo
-- `rrhh.ver_rxh`) consulta y baja el reporte. Lo de RR. HH. y de Gerencia lo
-- escribe solo su puesto (`exigir_permiso_del_puesto`, como la 20261020167000),
-- y lo de Tesorería, solo Tesorería: el administrador mira, sin pagar ni anular el pago. El monto de cada persona no sale por `audit_log` a
-- quien no lo ve en la tabla (política restrictiva).
--
-- No entra al costeo por código: el pago de la oficina lo sigue registrando
-- RR. HH. en «Pagos de la oficina», como hasta hoy. Se dice en el PR.
--
-- Las tablas se escriben solo por funciones `security definer` que exigen el
-- permiso. Toca dos objetos que ya existen: la lista de orígenes de la caja
-- (`ck_movimiento_caja_origen`, como la 20261022200000) y el nombre del origen
-- en `fn_caja_sin_contar_dos_veces`, con la guarda de texto de esa migración.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 1. El permiso de Gerencia ---------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('rrhh.aprobar_rxh', 'Gerencia', 'Aprobar u observar los recibos por honorarios del personal antes de que Tesorería los pague')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'rrhh.aprobar_rxh' from public.roles r where r.codigo = 'GERENTE'
on conflict do nothing;

-- Administración, que hizo el pedido («requiero descargar reportes»), los
-- consulta y baja el reporte, sin cargar, aprobar ni pagar.
insert into public.permisos (codigo, modulo, descripcion) values
  ('rrhh.ver_rxh', 'Recursos Humanos', 'Consultar los recibos por honorarios del personal y descargar su reporte, sin cargarlos ni aprobarlos')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'rrhh.ver_rxh' from public.roles r where r.codigo = 'ADMINISTRACION'
on conflict do nothing;

-- 2. La ficha: si emite RxH y su monto fijo --------------------------------------------
create table if not exists public.trabajador_rxh (
  id                uuid primary key default gen_random_uuid(),
  -- Una por persona: es la llave con que se corrige.
  trabajador_id     uuid not null unique references public.trabajadores(id) on delete restrict,
  ruc               text not null,
  monto_fijo        numeric(14, 2) not null,
  frecuencia        text not null default 'MENSUAL',
  -- Con la constancia de suspensión de cuarta categoría, sus recibos van sin retención.
  suspension_cuarta boolean not null default false,
  activo            boolean not null default true,
  actualizado_por   uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint ck_trabajador_rxh check (
    ruc ~ '^1[0-9]{10}$'
    and monto_fijo > 0 and monto_fijo <= 100000 and monto_fijo = round(monto_fijo, 2)
    and frecuencia in ('SEMANAL', 'QUINCENAL', 'MENSUAL'))
);
comment on table public.trabajador_rxh is
  'En la ficha de personal: la persona emite recibo por honorarios, con su RUC y el monto fijo que pone RR. HH. Se corrige; dejar de emitir la marca inactiva.';
-- Un RUC es de una persona. La llave a quien lo actualizó no lleva índice:
-- ni (a) ni (b) ni (c), una cuenta no se borra.
create unique index if not exists uq_trabajador_rxh_ruc on public.trabajador_rxh (ruc);
select public.activar_timestamps('trabajador_rxh');
select public.activar_auditoria('trabajador_rxh');
select public.activar_registro_de_prueba('trabajador_rxh');

-- 3. Los recibos -------------------------------------------------------------------------
create table if not exists public.rxh_personal (
  id                    uuid primary key default gen_random_uuid(),
  trabajador_id         uuid not null references public.trabajadores(id) on delete restrict,
  -- «APELLIDOS, NOMBRES» al cargarlo: Tesorería, que paga, no lee la ficha del
  -- personal (`puede_ver_trabajadores`), y sin esto no sabría a quién le paga.
  nombre                text not null,
  -- El emisor, como estaba en la ficha: un número de recibo vale una vez por RUC.
  ruc                   text not null,
  numero                text not null,
  fecha_emision         date not null,
  periodo_desde         date not null,
  periodo_hasta         date not null,
  concepto              text,
  -- El de la ficha cuando se cargó: Gerencia ve si el recibo se aparta.
  monto_fijo            numeric(14, 2) not null,
  monto_bruto           numeric(14, 2) not null,
  retencion_porcentaje  numeric(5, 2) not null default 0,
  retencion_monto       numeric(14, 2) generated always as (round(monto_bruto * retencion_porcentaje / 100, 2)) stored,
  monto_neto            numeric(14, 2) generated always as (monto_bruto - round(monto_bruto * retencion_porcentaje / 100, 2)) stored,
  archivo_ruta          text not null,
  archivo_mime          text not null,
  archivo_tamano        integer not null,
  estado                text not null default 'POR_APROBAR',
  -- Lo último que dijo Gerencia al observarlo, y lo que contestó RR. HH.
  observacion           text,
  respuesta             text,
  decidido_por          uuid references public.usuarios(id) on delete restrict,
  decidido_en           timestamptz,
  registrado_por        uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulado_por           uuid references public.usuarios(id) on delete restrict,
  anulado_en            timestamptz,
  motivo_anulacion      text,
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  constraint uq_rxh_personal_archivo unique (archivo_ruta),
  constraint ck_rxh_personal_datos check (
    numero ~ '^[A-Z0-9]{1,4}-[0-9]{1,8}$'
    and ruc ~ '^1[0-9]{10}$'
    and char_length(coalesce(concepto, '')) <= 300
    and monto_bruto > 0 and monto_bruto <= 100000
    and retencion_porcentaje in (0, 8)
    and periodo_hasta >= periodo_desde
    and estado in ('POR_APROBAR', 'APROBADO', 'OBSERVADO')
    and char_length(coalesce(observacion, '')) <= 500
    and char_length(coalesce(respuesta, '')) <= 500),
  constraint ck_rxh_personal_archivo check (
    archivo_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and archivo_tamano between 1 and 10485760),
  constraint ck_rxh_personal_decision check (
    (estado = 'POR_APROBAR') = (decidido_en is null) and (decidido_en is null) = (decidido_por is null)),
  constraint ck_rxh_personal_anulado check (
    anulado_en is null
    or (anulado_por is not null and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
);
comment on table public.rxh_personal is
  'Cada recibo por honorarios de una persona de la casa que emite RxH, con su PDF. Gerencia lo aprueba antes de que Tesorería pague el neto. No se borra: se anula.';
comment on column public.rxh_personal.monto_neto is
  'Lo que Tesorería le paga a la persona: el bruto menos la retención de cuarta categoría, si la lleva.';
-- Los recibos de una persona, del periodo más reciente (b); sirve a la llave.
create index if not exists ix_rxh_personal_trabajador on public.rxh_personal (trabajador_id, periodo_desde desc);
-- El mismo número del mismo RUC no entra dos veces mientras esté vigente.
create unique index if not exists uq_rxh_personal_numero_vigente
  on public.rxh_personal (numero, ruc) where anulado_en is null;
select public.activar_timestamps('rxh_personal');
select public.activar_auditoria('rxh_personal');
select public.activar_registro_de_prueba('rxh_personal');

-- 4. Los pagos de Tesorería ----------------------------------------------------------------
create table if not exists public.rxh_personal_pagos (
  id                uuid primary key default gen_random_uuid(),
  rxh_id            uuid not null references public.rxh_personal(id) on delete restrict,
  fecha_pago        date not null,
  -- El neto del recibo cuando se pagó.
  monto             numeric(14, 2) not null,
  operacion         text,
  voucher_ruta      text not null,
  voucher_mime      text not null,
  voucher_tamano    integer not null,
  registrado_por    uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulado_por       uuid references public.usuarios(id) on delete restrict,
  anulado_en        timestamptz,
  motivo_anulacion  text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint uq_rxh_personal_pago_voucher unique (voucher_ruta),
  constraint ck_rxh_personal_pago check (
    monto > 0
    and (operacion is null or char_length(btrim(operacion)) between 1 and 60)
    and voucher_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and voucher_tamano between 1 and 10485760),
  constraint ck_rxh_personal_pago_anulado check (
    anulado_en is null
    or (anulado_por is not null and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
);
comment on table public.rxh_personal_pagos is
  'El pago de Tesorería de un recibo por honorarios del personal, con su voucher. Uno vigente por recibo. No se borra: se anula.';
-- Los pagos de un recibo, también los anulados (b); sirve a la llave.
create index if not exists ix_rxh_personal_pagos_rxh on public.rxh_personal_pagos (rxh_id);
create unique index if not exists uq_rxh_personal_pago_vigente
  on public.rxh_personal_pagos (rxh_id) where anulado_en is null;
select public.activar_timestamps('rxh_personal_pagos');
select public.activar_auditoria('rxh_personal_pagos');
select public.activar_registro_de_prueba('rxh_personal_pagos');

-- 5. Lo que no se borra ni se corrige por debajo -------------------------------------------
create or replace function public.fn_rxh_personal_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  -- Lo que cambia la decisión de Gerencia, la respuesta y la anulación; lo
  -- calculado sale de columnas que sí se comparan.
  v_cambian constant text[] := array['estado', 'observacion', 'respuesta', 'decidido_por', 'decidido_en',
                                     'anulado_por', 'anulado_en', 'motivo_anulacion', 'actualizado_en',
                                     'retencion_monto', 'monto_neto'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un recibo por honorarios no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'El recibo % está anulado: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian) then
    raise exception 'Lo que dice el recibo % no se corrige: anúlalo con su motivo y cárgalo de nuevo.', old.numero
      using errcode = 'check_violation';
  end if;
  if new.anulado_en is not null
     and exists (select 1 from public.rxh_personal_pagos p where p.rxh_id = old.id and p.anulado_en is null) then
    raise exception 'Tesorería ya pagó el recibo %: primero se anula ese pago, con su motivo, y después el recibo.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_rxh_personal_guardia() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_guardia
  before update or delete on public.rxh_personal
  for each row execute function public.fn_rxh_personal_guardia();

create or replace function public.fn_rxh_personal_pago_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_cambian constant text[] := array['anulado_por', 'anulado_en', 'motivo_anulacion', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un pago no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'Ese pago está anulado: queda como evidencia.' using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian) then
    raise exception 'Lo que dice un pago no se corrige: anúlalo con su motivo y regístralo de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_rxh_personal_pago_guardia() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_pago_guardia
  before update or delete on public.rxh_personal_pagos
  for each row execute function public.fn_rxh_personal_pago_guardia();

create or replace function public.fn_trabajador_rxh_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'La ficha de quien emite recibos por honorarios no se borra: se marca que ya no emite.' using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_trabajador_rxh_guardia() from public, anon, authenticated;
create or replace trigger trg_trabajador_rxh_guardia
  before delete on public.trabajador_rxh
  for each row execute function public.fn_trabajador_rxh_guardia();

-- 6. Quién ve qué ---------------------------------------------------------------------------
-- RR. HH. (lo lleva), Gerencia (aprueba) y Administración (consulta) ven todo;
-- Tesorería, los recibos aprobados y sus pagos, que es lo que paga.
create or replace function public.puede_llevar_rxh_personal()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('rrhh.aprobar_rxh')
      or public.tiene_permiso('rrhh.ver_rxh');
$$;
revoke all on function public.puede_llevar_rxh_personal() from public, anon;
grant execute on function public.puede_llevar_rxh_personal() to authenticated;

create or replace function public.puede_pagar_rxh_personal()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.tiene_permiso('tesoreria.registrar_pagos');
$$;
revoke all on function public.puede_pagar_rxh_personal() from public, anon;
grant execute on function public.puede_pagar_rxh_personal() to authenticated;

alter table public.trabajador_rxh enable row level security;
alter table public.rxh_personal enable row level security;
alter table public.rxh_personal_pagos enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'trabajador_rxh' and policyname = 'ver_trabajador_rxh') then
    create policy ver_trabajador_rxh on public.trabajador_rxh for select to authenticated
      using ((select public.puede_llevar_rxh_personal()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rxh_personal' and policyname = 'ver_rxh_personal') then
    create policy ver_rxh_personal on public.rxh_personal for select to authenticated
      using ((select public.puede_llevar_rxh_personal())
             or ((select public.puede_pagar_rxh_personal()) and estado = 'APROBADO'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rxh_personal_pagos' and policyname = 'ver_rxh_personal_pagos') then
    create policy ver_rxh_personal_pagos on public.rxh_personal_pagos for select to authenticated
      using ((select public.puede_llevar_rxh_personal()) or (select public.puede_pagar_rxh_personal()));
  end if;
  -- La auditoría copia la fila entera (el RUC y el monto de la persona): se lee
  -- con lo mismo que la tabla, no solo con `auditoria.ver`. Restrictiva, como
  -- `cuentas_solo_rrhh`, para no reescribir la política general.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_log' and policyname = 'rxh_personal_con_su_permiso') then
    create policy rxh_personal_con_su_permiso on public.audit_log as restrictive for select to authenticated
      using (tabla not in ('trabajador_rxh', 'rxh_personal', 'rxh_personal_pagos') or (select public.puede_llevar_rxh_personal()));
  end if;
end $$;
-- Se escriben solo por las funciones de abajo.
revoke all on public.trabajador_rxh from public, anon, authenticated;
revoke all on public.rxh_personal from public, anon, authenticated;
revoke all on public.rxh_personal_pagos from public, anon, authenticated;
grant select on public.trabajador_rxh to authenticated;
grant select on public.rxh_personal to authenticated;
grant select on public.rxh_personal_pagos to authenticated;

-- 7. Los recibos y los vouchers en Storage -------------------------------------------------
-- Privado, hasta 10 MB, PDF o foto. Ruta {persona}/{archivo}: sube RR. HH. el
-- recibo y Tesorería el voucher, solo para quien está marcado en su ficha. Lo
-- ve quien lo subió y quien ve la fila que lo nombra; uno suelto lo retira su
-- dueño. «Qué fila lo nombra» se pregunta con funciones `security definer`: un
-- `not exists` bajo RLS daría por suelto el archivo de una fila que su dueño
-- ya no ve.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rxh-personal', 'rxh-personal', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.rxh_personal_puede_subir(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select (public.tiene_permiso('rrhh.personal') or public.tiene_permiso('tesoreria.registrar_pagos'))
     and exists (select 1 from public.trabajador_rxh t where t.trabajador_id::text = split_part(p_nombre, '/', 1));
$$;
revoke all on function public.rxh_personal_puede_subir(text) from public, anon;
grant execute on function public.rxh_personal_puede_subir(text) to authenticated;

create or replace function public.rxh_personal_archivo_vinculado(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.rxh_personal r where r.archivo_ruta = p_nombre)
      or exists (select 1 from public.rxh_personal_pagos p where p.voucher_ruta = p_nombre);
$$;
revoke all on function public.rxh_personal_archivo_vinculado(text) from public, anon;
grant execute on function public.rxh_personal_archivo_vinculado(text) to authenticated;

-- El archivo de una fila que quien mira puede ver: el recibo, con lo que pide
-- su tabla (Tesorería, el aprobado); el voucher, con lo que pide la de pagos.
create or replace function public.rxh_personal_archivo_visible(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.rxh_personal r
                  where r.archivo_ruta = p_nombre
                    and (public.puede_llevar_rxh_personal() or (public.puede_pagar_rxh_personal() and r.estado = 'APROBADO')))
      or exists (select 1 from public.rxh_personal_pagos p
                  where p.voucher_ruta = p_nombre
                    and (public.puede_llevar_rxh_personal() or public.puede_pagar_rxh_personal()));
$$;
revoke all on function public.rxh_personal_archivo_visible(text) from public, anon;
grant execute on function public.rxh_personal_archivo_visible(text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'rxh_personal_subir') then
    create policy rxh_personal_subir on storage.objects for insert to authenticated with check (
      bucket_id = 'rxh-personal' and owner_id = (select auth.uid())::text
      and public.rxh_personal_puede_subir(objects.name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'rxh_personal_ver') then
    create policy rxh_personal_ver on storage.objects for select to authenticated using (
      bucket_id = 'rxh-personal'
      and (owner_id = (select auth.uid())::text or public.rxh_personal_archivo_visible(objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'rxh_personal_quitar_suelto') then
    create policy rxh_personal_quitar_suelto on storage.objects for delete to authenticated using (
      bucket_id = 'rxh-personal' and owner_id = (select auth.uid())::text
      and not public.rxh_personal_archivo_vinculado(objects.name));
  end if;
end $$;

-- El archivo que esta persona subió para quien emite el recibo, y que ninguna fila nombra todavía.
create or replace function public.rxh_personal_archivo(p_trabajador uuid, p_ruta text)
returns storage.objects language plpgsql stable set search_path to 'public' as $$
declare v_obj storage.objects%rowtype;
begin
  if p_ruta is null or p_ruta !~ ('^' || p_trabajador::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$') then
    raise exception 'Vuelve a adjuntar el archivo.' using errcode = 'check_violation';
  end if;
  select * into v_obj from storage.objects where bucket_id = 'rxh-personal' and name = p_ruta;
  if not found or v_obj.owner_id is distinct from public.usuario_actual()::text
     or v_obj.metadata->>'mimetype' not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_obj.metadata->>'size')::bigint, 0) not between 1 and 10485760 then
    raise exception 'El archivo no terminó de subir: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  if public.rxh_personal_archivo_vinculado(p_ruta) then
    raise exception 'Ese archivo ya está adjunto a otro registro: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  return v_obj;
end;
$$;
revoke all on function public.rxh_personal_archivo(uuid, text) from public, anon, authenticated;

-- El nombre de la persona como lo lee la gente: «APELLIDOS, NOMBRES».
create or replace function public.rxh_nombre_de(p_trabajador uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select upper(btrim(t.apellidos) || ', ' || btrim(t.nombres)) from public.trabajadores t where t.id = p_trabajador;
$$;
revoke all on function public.rxh_nombre_de(uuid) from public, anon, authenticated;

-- 8. La ficha: marcar que emite, con su monto fijo -------------------------------------------
create or replace function public.rrhh_guardar_rxh_trabajador(
  p_trabajador_id uuid, p_ruc text, p_monto_fijo numeric, p_frecuencia text, p_suspension_cuarta boolean, p_activo boolean
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_ruc   text := regexp_replace(coalesce(p_ruc, ''), '\s', '', 'g');
  v_otro  uuid;
  v_antes public.trabajador_rxh%rowtype;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if not exists (select 1 from public.trabajadores where id = p_trabajador_id) then
    raise exception 'Esa persona no está en el personal: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_antes from public.trabajador_rxh where trabajador_id = p_trabajador_id for update;
  -- Dejar de emitir conserva lo que tenía: el monto y el RUC siguen en sus recibos.
  if not coalesce(p_activo, true) then
    if not found then
      raise exception 'Esa persona no está marcada como quien emite recibos por honorarios.' using errcode = 'check_violation';
    end if;
    update public.trabajador_rxh set activo = false, actualizado_por = public.usuario_actual()
     where trabajador_id = p_trabajador_id and activo;
    return p_trabajador_id;
  end if;
  if v_ruc !~ '^[0-9]{11}$' or not public.ruc_es_valido(v_ruc) then
    raise exception 'Ese RUC no es válido: son 11 dígitos y el último es de control. Cópialo del recibo.' using errcode = 'check_violation';
  end if;
  if v_ruc !~ '^1' then
    raise exception 'Quien emite recibos por honorarios es una persona natural: su RUC empieza con 10.' using errcode = 'check_violation';
  end if;
  select trabajador_id into v_otro from public.trabajador_rxh where ruc = v_ruc and trabajador_id <> p_trabajador_id;
  if found then
    raise exception 'El RUC % ya está en la ficha de %.', v_ruc, public.rxh_nombre_de(v_otro) using errcode = 'unique_violation';
  end if;
  if p_monto_fijo is null or p_monto_fijo <= 0 or p_monto_fijo > 100000 or p_monto_fijo <> round(p_monto_fijo, 2) then
    raise exception 'Escribe el monto fijo del recibo, en soles y mayor que cero, con dos decimales a lo más.' using errcode = 'check_violation';
  end if;
  if coalesce(p_frecuencia, '') not in ('SEMANAL', 'QUINCENAL', 'MENSUAL') then
    raise exception 'Elige cada cuánto emite el recibo: semanal, quincenal o mensual.' using errcode = 'check_violation';
  end if;
  insert into public.trabajador_rxh (trabajador_id, ruc, monto_fijo, frecuencia, suspension_cuarta, activo, actualizado_por)
  values (p_trabajador_id, v_ruc, p_monto_fijo, p_frecuencia, coalesce(p_suspension_cuarta, false), true, public.usuario_actual())
  on conflict (trabajador_id) do update
     set ruc = excluded.ruc, monto_fijo = excluded.monto_fijo, frecuencia = excluded.frecuencia,
         suspension_cuarta = excluded.suspension_cuarta, activo = true, actualizado_por = excluded.actualizado_por
   where (trabajador_rxh.ruc, trabajador_rxh.monto_fijo, trabajador_rxh.frecuencia, trabajador_rxh.suspension_cuarta, trabajador_rxh.activo)
         is distinct from (excluded.ruc, excluded.monto_fijo, excluded.frecuencia, excluded.suspension_cuarta, true);
  return p_trabajador_id;
end;
$$;
revoke all on function public.rrhh_guardar_rxh_trabajador(uuid, text, numeric, text, boolean, boolean) from public, anon;
grant execute on function public.rrhh_guardar_rxh_trabajador(uuid, text, numeric, text, boolean, boolean) to authenticated;

-- 9. RR. HH. carga el recibo del periodo -----------------------------------------------------
create or replace function public.rrhh_registrar_rxh_personal(
  p_id uuid, p_trabajador_id uuid, p_numero text, p_fecha_emision date, p_periodo_desde date, p_periodo_hasta date,
  p_monto_bruto numeric, p_retencion boolean, p_concepto text, p_ruta text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_numero  text := upper(regexp_replace(coalesce(p_numero, ''), '\s', '', 'g'));
  v_conc    text := nullif(btrim(coalesce(p_concepto, '')), '');
  v_ficha   public.trabajador_rxh%rowtype;
  v_ya      public.rxh_personal%rowtype;
  v_choca   public.rxh_personal%rowtype;
  v_obj     storage.objects%rowtype;
  v_nombre  text;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del recibo.' using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo, quién lo anotó y lo que dice; otro envío con el mismo id, no.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_ya from public.rxh_personal where id = p_id;
  if found then
    if v_ya.registrado_por is distinct from v_yo then
      raise exception 'Ese recibo ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_ya.anulado_en is not null then
      raise exception 'Este recibo se cargó y después se anuló: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    if v_ya.archivo_ruta = p_ruta and v_ya.trabajador_id = p_trabajador_id
       and v_ya.numero = v_numero and v_ya.fecha_emision = p_fecha_emision and v_ya.monto_bruto = p_monto_bruto
       and v_ya.periodo_desde = p_periodo_desde and v_ya.periodo_hasta = p_periodo_hasta
       and v_ya.retencion_porcentaje = (case when p_retencion then 8 else 0 end)
       and v_ya.concepto is not distinct from v_conc then
      return p_id;
    end if;
    raise exception 'Este recibo ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;

  select * into v_ficha from public.trabajador_rxh where trabajador_id = p_trabajador_id for update;
  v_nombre := public.rxh_nombre_de(p_trabajador_id);
  if v_nombre is null then
    raise exception 'Esa persona no está en el personal: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_ficha.trabajador_id is null or not v_ficha.activo then
    raise exception '% no está marcada en su ficha como quien emite recibos por honorarios: márcalo en su ficha, con su monto fijo.', v_nombre
      using errcode = 'check_violation';
  end if;
  if v_numero !~ '^[A-Z0-9]{1,4}-[0-9]{1,8}$' then
    raise exception 'Escribe el número del recibo como sale en él: la serie, un guion y el número (E001-123).' using errcode = 'check_violation';
  end if;
  if p_fecha_emision is null or p_fecha_emision > v_hoy then
    raise exception 'Pon la fecha de emisión del recibo, hasta hoy.' using errcode = 'check_violation';
  end if;
  if p_periodo_desde is null or p_periodo_hasta is null or p_periodo_hasta < p_periodo_desde then
    raise exception 'Pon desde qué día y hasta qué día paga el recibo.' using errcode = 'check_violation';
  end if;
  if p_periodo_hasta - p_periodo_desde > 62 then
    raise exception 'El periodo de un recibo va hasta dos meses: revisa las fechas.' using errcode = 'check_violation';
  end if;
  if p_monto_bruto is null or p_monto_bruto <= 0 or p_monto_bruto > 100000 or p_monto_bruto <> round(p_monto_bruto, 2) then
    raise exception 'Escribe el monto del recibo, en soles y mayor que cero, como dice el recibo.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_conc, '')) > 300 then
    raise exception 'El concepto pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rxh_personal where numero = v_numero and ruc = v_ficha.ruc and anulado_en is null) then
    raise exception 'El recibo % de % ya está cargado.', v_numero, v_nombre using errcode = 'unique_violation';
  end if;
  -- El mismo periodo no se paga dos veces.
  select * into v_choca from public.rxh_personal
   where trabajador_id = p_trabajador_id and anulado_en is null
     and daterange(periodo_desde, periodo_hasta, '[]') && daterange(p_periodo_desde, p_periodo_hasta, '[]')
   order by periodo_desde limit 1;
  if found then
    raise exception '% ya tiene el recibo % por los días del % al %: si este lo reemplaza, anula aquel con su motivo.',
      v_nombre, v_choca.numero, to_char(v_choca.periodo_desde, 'DD/MM/YYYY'), to_char(v_choca.periodo_hasta, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  v_obj := public.rxh_personal_archivo(p_trabajador_id, p_ruta);

  insert into public.rxh_personal (id, trabajador_id, nombre, ruc, numero, fecha_emision, periodo_desde, periodo_hasta, concepto,
                                   monto_fijo, monto_bruto, retencion_porcentaje, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_trabajador_id, v_nombre, v_ficha.ruc, v_numero, p_fecha_emision, p_periodo_desde, p_periodo_hasta, v_conc,
          v_ficha.monto_fijo, p_monto_bruto, case when p_retencion then 8 else 0 end, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);

  perform public.notificar_a_permiso('rrhh.aprobar_rxh', 'Recibo por honorarios por aprobar: ' || v_nombre,
    'Recibo ' || v_numero || ' por S/ ' || to_char(p_monto_bruto, 'FM999G999G990D00')
      || case when p_monto_bruto <> v_ficha.monto_fijo
              then ' (su monto fijo es S/ ' || to_char(v_ficha.monto_fijo, 'FM999G999G990D00') || ')' else ', su monto fijo' end
      || '. Tesorería lo paga cuando lo apruebes.',
    '/rrhh/recibos-por-honorarios?ver=por-aprobar', 'rxh_personal', p_id, v_yo);
  return p_id;
end;
$$;
revoke all on function public.rrhh_registrar_rxh_personal(uuid, uuid, text, date, date, date, numeric, boolean, text, text) from public, anon;
grant execute on function public.rrhh_registrar_rxh_personal(uuid, uuid, text, date, date, date, numeric, boolean, text, text) to authenticated;

-- 10. Gerencia lo aprueba o lo observa ---------------------------------------------------------
create or replace function public.gerencia_decidir_rxh_personal(p_id uuid, p_aprobar boolean, p_observacion text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_rec     public.rxh_personal%rowtype;
  v_obs     text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_nombre  text;
begin
  -- La decisión es de Gerencia: el administrador la ve, pero no la toma.
  if public.usuario_actual() is not null and public.es_admin() and not public.tiene_permiso('rrhh.aprobar_rxh') then
    raise exception 'Esto lo aprueba Gerencia: el administrador lo ve, pero no lo decide.' using errcode = 'insufficient_privilege';
  end if;
  perform public.exigir_permiso_del_puesto('rrhh.aprobar_rxh');
  if p_aprobar is null then
    raise exception 'Elige si lo apruebas o lo observas.' using errcode = 'check_violation';
  end if;
  if not p_aprobar and char_length(coalesce(v_obs, '')) not between 10 and 500 then
    raise exception 'Cuenta qué observas, en 10 a 500 caracteres: RR. HH. lo lee para contestarte.' using errcode = 'check_violation';
  end if;
  select * into v_rec from public.rxh_personal where id = p_id for update;
  if not found then raise exception 'Ese recibo no existe.' using errcode = 'check_violation'; end if;
  if v_rec.anulado_en is not null then
    raise exception 'RR. HH. anuló el recibo %: ya no se decide.', v_rec.numero using errcode = 'check_violation';
  end if;
  if v_rec.estado <> 'POR_APROBAR' then
    -- La misma decisión repetida (la respuesta se perdió) no cambia nada.
    if v_rec.decidido_por = v_yo
       and ((p_aprobar and v_rec.estado = 'APROBADO')
            or (not p_aprobar and v_rec.estado = 'OBSERVADO' and v_rec.observacion is not distinct from v_obs)) then
      return p_id;
    end if;
    raise exception 'El recibo % ya está %: recarga la pantalla para ver cómo quedó.', v_rec.numero,
      case v_rec.estado when 'APROBADO' then 'aprobado' else 'observado' end using errcode = 'check_violation';
  end if;
  update public.rxh_personal
     set estado = case when p_aprobar then 'APROBADO' else 'OBSERVADO' end,
         observacion = case when p_aprobar then observacion else v_obs end,
         decidido_por = v_yo, decidido_en = now()
   where id = p_id;

  v_nombre := public.rxh_nombre_de(v_rec.trabajador_id);
  if p_aprobar then
    perform public.notificar_a_permiso('tesoreria.registrar_pagos', 'Recibo por honorarios por pagar: ' || v_nombre,
      'Recibo ' || v_rec.numero || ' · neto S/ ' || to_char(v_rec.monto_neto, 'FM999G999G990D00') || '. Gerencia lo aprobó.',
      '/tesoreria/recibos-por-honorarios?de=personal', 'rxh_personal', p_id, v_yo);
    perform public.notificar_a_permiso('rrhh.personal', 'Gerencia aprobó el recibo ' || v_rec.numero,
      v_nombre || ' · pasa a Tesorería para su pago.',
      '/rrhh/recibos-por-honorarios?ver=por-pagar#rxh-' || p_id, 'rxh_personal', p_id, v_yo);
  else
    perform public.notificar_a_permiso('rrhh.personal', 'Gerencia observó el recibo ' || v_rec.numero,
      v_nombre || ' · ' || v_obs, '/rrhh/recibos-por-honorarios?ver=observados', 'rxh_personal', p_id, v_yo);
  end if;
  return p_id;
end;
$$;
revoke all on function public.gerencia_decidir_rxh_personal(uuid, boolean, text) from public, anon;
grant execute on function public.gerencia_decidir_rxh_personal(uuid, boolean, text) to authenticated;

-- 11. RR. HH. contesta lo observado: vuelve a Gerencia --------------------------------------
create or replace function public.rrhh_responder_rxh_personal(p_id uuid, p_respuesta text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_rec  public.rxh_personal%rowtype;
  v_res  text := nullif(btrim(coalesce(p_respuesta, '')), '');
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if char_length(coalesce(v_res, '')) not between 10 and 500 then
    raise exception 'Contesta a Gerencia en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rec from public.rxh_personal where id = p_id for update;
  if not found then raise exception 'Ese recibo no existe.' using errcode = 'check_violation'; end if;
  if v_rec.anulado_en is not null then
    raise exception 'El recibo % está anulado.', v_rec.numero using errcode = 'check_violation';
  end if;
  if v_rec.estado <> 'OBSERVADO' then
    if v_rec.estado = 'POR_APROBAR' and v_rec.respuesta is not distinct from v_res then
      return p_id;
    end if;
    raise exception 'El recibo % ya no está observado: recarga la pantalla para ver cómo quedó.', v_rec.numero
      using errcode = 'check_violation';
  end if;
  update public.rxh_personal
     set estado = 'POR_APROBAR', respuesta = v_res, decidido_por = null, decidido_en = null
   where id = p_id;
  perform public.notificar_a_permiso('rrhh.aprobar_rxh', 'RR. HH. contestó: recibo ' || v_rec.numero,
    public.rxh_nombre_de(v_rec.trabajador_id) || ' · ' || v_res, '/rrhh/recibos-por-honorarios?ver=por-aprobar',
    'rxh_personal', p_id, public.usuario_actual());
  return p_id;
end;
$$;
revoke all on function public.rrhh_responder_rxh_personal(uuid, text) from public, anon;
grant execute on function public.rrhh_responder_rxh_personal(uuid, text) to authenticated;

-- 12. RR. HH. anula un recibo mal cargado -------------------------------------------------------
create or replace function public.rrhh_anular_rxh_personal(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_rec public.rxh_personal%rowtype;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rec from public.rxh_personal where id = p_id for update;
  if not found then raise exception 'Ese recibo no existe.' using errcode = 'check_violation'; end if;
  if v_rec.anulado_en is not null then return p_id; end if;
  update public.rxh_personal
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  -- Quien lo esperaba deja de esperarlo.
  if v_rec.estado = 'POR_APROBAR' then
    perform public.notificar_a_permiso('rrhh.aprobar_rxh', 'Recibo anulado: ' || v_rec.numero,
      public.rxh_nombre_de(v_rec.trabajador_id) || ' · RR. HH. lo anuló: ' || btrim(p_motivo),
      '/rrhh/recibos-por-honorarios?ver=anulados#rxh-' || p_id, 'rxh_personal', p_id, public.usuario_actual());
  elsif v_rec.estado = 'APROBADO' then
    perform public.notificar_a_permiso('tesoreria.registrar_pagos', 'Recibo anulado: ' || v_rec.numero,
      public.rxh_nombre_de(v_rec.trabajador_id) || ' · ya no se paga. RR. HH.: ' || btrim(p_motivo),
      '/tesoreria/recibos-por-honorarios?de=personal', 'rxh_personal', p_id, public.usuario_actual());
  end if;
  return p_id;
end;
$$;
revoke all on function public.rrhh_anular_rxh_personal(uuid, text) from public, anon;
grant execute on function public.rrhh_anular_rxh_personal(uuid, text) to authenticated;

-- 13. La caja conoce el origen nuevo ----------------------------------------------------------
-- La lista de la 20261022200000, con uno más.
alter table public.movimientos_caja drop constraint if exists ck_movimiento_caja_origen;
alter table public.movimientos_caja add constraint ck_movimiento_caja_origen check (
  origen in ('MANUAL', 'TRANSFERENCIA', 'PAGO_ADQUISICION', 'PAGO_ORDEN_SERVICIO', 'PAGO_ORDEN_COMPRA',
             'PAGO_RECIBO_HONORARIOS', 'PAGO_PLANILLA_DIARIA', 'COBRO_FACTURA_VENTA', 'DEVOLUCION_ORDEN_COMPRA',
             'REEMBOLSO_NOTA_CREDITO', 'PAGO_PARTE_BOLETA', 'PAGO_RXH_PERSONAL')
  and ((origen = 'MANUAL') = (origen_id is null))
);

-- Reemplaza en una función, de una vez, cada texto viejo por el nuevo (la de la
-- 20261022200000). Si el nuevo ya está, ese par ya se aplicó; si el viejo no
-- está las veces que se conocen, la función cambió y se detiene todo.
create or replace function pg_temp.parchar(p_funcion regprocedure, p_cambios text[], p_veces integer[])
returns void language plpgsql as $$
declare
  v_def   text := pg_get_functiondef(p_funcion);
  v_nueva text := v_def;
  v_n     integer;
begin
  for i in 1 .. array_length(p_veces, 1) loop
    if position(p_cambios[2 * i] in v_nueva) > 0 then
      continue;
    end if;
    v_n := (char_length(v_nueva) - char_length(replace(v_nueva, p_cambios[2 * i - 1], ''))) / char_length(p_cambios[2 * i - 1]);
    if v_n <> p_veces[i] then
      raise exception '% cambió: «%» está % veces y el repositorio la conoce %. Revisarla a mano antes de seguir.',
        p_funcion, left(p_cambios[2 * i - 1], 80), v_n, p_veces[i];
    end if;
    v_nueva := replace(v_nueva, p_cambios[2 * i - 1], p_cambios[2 * i]);
  end loop;
  if v_nueva <> v_def then
    execute v_nueva;
  end if;
end;
$$;

-- El egreso anotado a mano igual al pago de un recibo del personal lo nombra bien.
select pg_temp.parchar('public.fn_caja_sin_contar_dos_veces()'::regprocedure, array[
  E'                         when ''PAGO_RECIBO_HONORARIOS'' then ''pago de un recibo por honorarios''\n',
  E'                         when ''PAGO_RECIBO_HONORARIOS'' then ''pago de un recibo por honorarios''\n'
  || E'                         when ''PAGO_RXH_PERSONAL'' then ''pago del recibo por honorarios de una persona de la casa''\n'
], array[1]);

-- 14. Tesorería paga el aprobado ----------------------------------------------------------------
create or replace function public.tesoreria_pagar_rxh_personal(
  p_id uuid, p_rxh_id uuid, p_fecha_pago date, p_operacion text, p_ruta text, p_caja uuid, p_monto_cuenta numeric
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_rec    public.rxh_personal%rowtype;
  v_ya     public.rxh_personal_pagos%rowtype;
  v_obj    storage.objects%rowtype;
  v_op     text := nullif(btrim(coalesce(p_operacion, '')), '');
  v_nombre text;
begin
  -- Paga Tesorería, no el administrador: la cuenta de la persona y el voucher
  -- tampoco se le abren (`rxh_personal_cuentas_por_pagar`, `rxh_personal_puede_subir`).
  if public.es_admin() and not public.tiene_permiso('tesoreria.registrar_pagos') then
    raise exception 'Esto lo paga Tesorería: el administrador lo ve, pero no lo paga.' using errcode = 'insufficient_privilege';
  end if;
  perform public.exigir_permiso('tesoreria.registrar_pagos');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  -- El mismo envío repetido se reconoce por su voucher, quién lo anotó, lo que
  -- dice y la cuenta de la que salió (como `registrar_pago_parte_con_boleta`).
  select * into v_ya from public.rxh_personal_pagos where id = p_id;
  if found then
    if v_ya.registrado_por is distinct from v_yo then
      raise exception 'Ese pago ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    -- Si después se anuló, no se dice «registrado»: el recibo está otra vez por pagar.
    if v_ya.anulado_en is not null then
      raise exception 'Este pago se registró y después se anuló: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    if v_ya.voucher_ruta = p_ruta and v_ya.rxh_id = p_rxh_id
       and v_ya.fecha_pago = p_fecha_pago and v_ya.operacion is not distinct from v_op
       and not exists (
         select 1 from public.movimientos_caja m join public.cajas c on c.id = m.caja_id
          where m.origen = 'PAGO_RXH_PERSONAL' and m.origen_id = p_id and m.tipo = 'EGRESO'
            and (m.caja_id is distinct from p_caja
                 or m.monto is distinct from case when c.moneda = 'PEN' then v_ya.monto else p_monto_cuenta end)) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  select * into v_rec from public.rxh_personal where id = p_rxh_id for update;
  if not found then raise exception 'Ese recibo no existe.' using errcode = 'check_violation'; end if;
  if v_rec.anulado_en is not null then
    raise exception 'RR. HH. anuló el recibo %: no se paga.', v_rec.numero using errcode = 'check_violation';
  end if;
  if v_rec.estado <> 'APROBADO' then
    raise exception 'El recibo % se paga cuando Gerencia lo apruebe.', v_rec.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.rxh_personal_pagos where rxh_id = p_rxh_id and anulado_en is null) then
    raise exception 'El recibo % ya está pagado. Si el pago salió mal, anúlalo y regístralo de nuevo.', v_rec.numero
      using errcode = 'check_violation';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy or p_fecha_pago < v_rec.fecha_emision then
    raise exception 'Elige el día del pago: desde la fecha del recibo hasta hoy.' using errcode = 'check_violation';
  end if;
  if v_op is not null and char_length(v_op) > 60 then
    raise exception 'El número de operación pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;
  v_obj := public.rxh_personal_archivo(v_rec.trabajador_id, p_ruta);

  insert into public.rxh_personal_pagos (id, rxh_id, fecha_pago, monto, operacion, voucher_ruta, voucher_mime, voucher_tamano, registrado_por)
  values (p_id, p_rxh_id, p_fecha_pago, v_rec.monto_neto, v_op, p_ruta, v_obj.metadata->>'mimetype',
          (v_obj.metadata->>'size')::integer, v_yo);

  v_nombre := public.rxh_nombre_de(v_rec.trabajador_id);
  perform public.caja_mover_por_pago('PAGO_RXH_PERSONAL', p_id, 'EGRESO', p_caja, p_fecha_pago, v_rec.monto_neto, 'PEN',
    p_monto_cuenta, 'Pago del recibo por honorarios ' || v_rec.numero || ' · ' || v_nombre, null, v_op);

  perform public.notificar_a_permiso('rrhh.personal', 'Recibo por honorarios pagado: ' || v_rec.numero,
    v_nombre || ' · Tesorería adjuntó el voucher.', '/rrhh/recibos-por-honorarios?ver=pagados', 'rxh_personal', p_rxh_id, v_yo);
  return p_id;
end;
$$;
revoke all on function public.tesoreria_pagar_rxh_personal(uuid, uuid, date, text, text, uuid, numeric) from public, anon;
grant execute on function public.tesoreria_pagar_rxh_personal(uuid, uuid, date, text, text, uuid, numeric) to authenticated;

create or replace function public.tesoreria_anular_pago_rxh_personal(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_pago public.rxh_personal_pagos%rowtype;
  v_rec  public.rxh_personal%rowtype;
begin
  if public.es_admin() and not public.tiene_permiso('tesoreria.registrar_pagos') then
    raise exception 'Esto lo anula Tesorería: el administrador lo ve, pero no lo cambia.' using errcode = 'insufficient_privilege';
  end if;
  perform public.exigir_permiso('tesoreria.registrar_pagos');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_pago from public.rxh_personal_pagos where id = p_id for update;
  if not found then raise exception 'Ese pago no existe.' using errcode = 'check_violation'; end if;
  if v_pago.anulado_en is not null then return p_id; end if;
  perform public.caja_anular_por_pago('PAGO_RXH_PERSONAL', p_id, p_motivo, 'pago');
  update public.rxh_personal_pagos
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  select * into v_rec from public.rxh_personal where id = v_pago.rxh_id;
  perform public.notificar_a_permiso('rrhh.personal', 'Pago anulado: recibo ' || v_rec.numero,
    public.rxh_nombre_de(v_rec.trabajador_id) || ' · Tesorería anuló el pago: el recibo vuelve a quedar por pagar. Motivo: ' || btrim(p_motivo),
    '/rrhh/recibos-por-honorarios?ver=por-pagar#rxh-' || v_rec.id, 'rxh_personal', v_rec.id, public.usuario_actual());
  return p_id;
end;
$$;
revoke all on function public.tesoreria_anular_pago_rxh_personal(uuid, text) from public, anon;
grant execute on function public.tesoreria_anular_pago_rxh_personal(uuid, text) to authenticated;

-- 15. La cuenta a la que Tesorería paga ------------------------------------------------------
-- La cuenta bancaria de cada persona la lee solo RR. HH. (20261126620000). A
-- Tesorería se le da la de quien tiene un recibo aprobado sin pagar, y nada más,
-- como la planilla diaria (`planilla_diaria_cuentas`). Sin `es_admin()`.
create or replace function public.rxh_personal_cuentas_por_pagar()
returns table (rxh_id uuid, banco text, tipo_cuenta text, numero_cuenta text, cci text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.tiene_permiso('tesoreria.registrar_pagos') then
    raise exception 'No tienes permiso para ver las cuentas del personal.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select r.id, c.banco, c.tipo_cuenta, c.numero_cuenta, c.cci
      from public.rxh_personal r
      join public.trabajador_cuentas c on c.trabajador_id = r.trabajador_id
     where r.anulado_en is null and r.estado = 'APROBADO'
       and not exists (select 1 from public.rxh_personal_pagos p where p.rxh_id = r.id and p.anulado_en is null);
end;
$$;
revoke all on function public.rxh_personal_cuentas_por_pagar() from public, anon;
grant execute on function public.rxh_personal_cuentas_por_pagar() to authenticated;
