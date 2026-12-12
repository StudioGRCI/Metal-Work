-- =============================================================================
-- EL CONTROL DE ACTIVOS: LOS VEHÍCULOS DE LA EMPRESA, SU SOAT, SU SEGURO Y SU
-- VENTA O TRASPASO
-- -----------------------------------------------------------------------------
-- Observaciones de Administración, entrega 5, pedidos 18 a 21 (2026-12-11). En
-- «NOTAS DEL SISTEMA» Administración pidió «un apartado de control de activos,
-- en especial de los vehículos»: el detalle de las unidades que posee Metal
-- Work (placa, modelo, N° de serie VIN), cargar el SOAT y el seguro con su
-- plazo, que Gerencia vea los vencimientos, que Tesorería suba el comprobante
-- del pago, que en una venta o un traspaso se adjunten los documentos
-- notariales a la vista de Contabilidad y Tesorería, y reportes en Excel y PDF
-- por año, mes, semana y día. Hasta hoy no había dónde anotarlo: Trámites
-- lleva el SOAT de la empresa como trámite del Tramitador, sin el vehículo,
-- sin la póliza y sin el pago.
--
-- La decisión D8 del plan, aprobada con un «ok»: el SOAT y el seguro se cargan
-- en el activo con su vencimiento y avisan a Gerencia; Tesorería sube el pago.
-- Trámites sigue para lo que hace el Tramitador.
--
-- Quién hace qué (cada puesto registra lo suyo, Gerencia consulta):
--   activos.gestionar     Administración: da de alta y corrige el activo, carga
--                         su SOAT y su seguro, registra la venta o el traspaso,
--                         adjunta la tarjeta de propiedad y los documentos
--                         notariales, y lo da de baja.
--   activos.pagar         Tesorería: registra cada pago (o el cobro de la venta)
--                         con su comprobante, obligatorio, y lo anula.
--   activos.ver           Gerencia, Contabilidad y Tesorería: consultan todo,
--                         montos y documentos incluidos, y bajan el reporte.
--   activos.vencimientos  Gerencia y Administración: reciben el aviso del SOAT
--                         o el seguro por vencer o vencido. Gerencia por la
--                         decisión D8; Administración porque es quien carga la
--                         póliza nueva.
--
-- Nada se borra. El activo se da de baja con motivo, quién y cuándo; la póliza,
-- la venta, el documento y el pago se anulan con motivo y quedan a la vista.
-- Se escribe solo por las funciones de abajo: las tablas no tienen políticas de
-- escritura ni `grant` más que de lectura.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 1. Los permisos ---------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('activos.gestionar', 'Administración', 'Registrar y corregir los activos de la empresa, su SOAT y su seguro, su venta o traspaso y sus documentos'),
  ('activos.pagar', 'Tesorería', 'Registrar y anular los pagos de los activos (SOAT, seguro, notaría, impuestos) con su comprobante'),
  ('activos.ver', 'Administración', 'Consultar los activos de la empresa, sus pólizas, pagos y documentos notariales'),
  ('activos.vencimientos', 'Administración', 'Recibir el aviso del SOAT o el seguro de un activo por vencer o vencido')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, a.permiso
  from (values
    ('ADMINISTRACION', 'activos.gestionar'), ('ADMINISTRACION', 'activos.vencimientos'),
    ('TESORERIA', 'activos.pagar'), ('TESORERIA', 'activos.ver'),
    ('CONTABILIDAD', 'activos.ver'),
    ('GERENTE', 'activos.ver'), ('GERENTE', 'activos.vencimientos')
  ) as a(rol, permiso)
  join public.roles r on r.codigo = a.rol
on conflict do nothing;

-- Quién ve el módulo: los cuatro puestos de arriba (y el administrador).
create or replace function public.activos_ve()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    public.usuario_actual() is not null and public.es_usuario_activo()
    and (public.es_admin() or public.tiene_permiso('activos.gestionar') or public.tiene_permiso('activos.pagar')
         or public.tiene_permiso('activos.ver')),
    false);
$$;
revoke all on function public.activos_ve() from public, anon;
grant execute on function public.activos_ve() to authenticated;

-- 2. Los activos -------------------------------------------------------------------
create table if not exists public.activos (
  id                uuid primary key,
  tipo              text not null default 'VEHICULO',
  descripcion       text not null,
  marca             text,
  modelo            text,
  anio              smallint,
  color             text,
  placa             text,
  vin               text,
  numero_motor      text,
  fecha_adquisicion date,
  valor_adquisicion numeric(14, 2),
  moneda            text,
  a_cargo_de        text,
  notas             text,
  estado            text not null default 'EN_USO',
  baja_motivo       text,
  baja_por          uuid constraint activos_baja_por_fkey references public.usuarios(id),
  baja_en           timestamptz,
  creado_por        uuid not null constraint activos_creado_por_fkey references public.usuarios(id),
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint ck_activo_tipo check (tipo in ('VEHICULO', 'MAQUINARIA', 'EQUIPO', 'OTRO')),
  constraint ck_activo_estado check (estado in ('EN_USO', 'VENDIDO', 'TRASPASADO', 'DADO_DE_BAJA')),
  constraint ck_activo_vehiculo check (tipo <> 'VEHICULO' or placa is not null or vin is not null),
  constraint ck_activo_placa check (placa is null or placa ~ '^[A-Z0-9]{1,4}-?[A-Z0-9]{2,5}$'),
  constraint ck_activo_vin check (vin is null or vin ~ '^[A-Z0-9]{6,20}$'),
  constraint ck_activo_valor check ((valor_adquisicion is null and moneda is null)
                                    or (valor_adquisicion > 0 and moneda in ('PEN', 'USD'))),
  constraint ck_activo_baja check ((estado = 'DADO_DE_BAJA') = (baja_en is not null))
);
comment on table public.activos is
  'Los activos de la empresa, en especial sus vehículos: placa, marca y modelo, VIN, motor, adquisición y estado (en uso, vendido, traspasado o dado de baja). Lo registra Administración (activos.gestionar); lo consultan Gerencia, Contabilidad y Tesorería. No se borra: se da de baja con motivo. Migración 20261213100000.';

-- Una placa y un VIN, una sola vez entre los que siguen en la empresa o se
-- vendieron: la placa sin guion («ABC123» y «ABC-123» son la misma).
create unique index if not exists uq_activos_placa on public.activos (replace(placa, '-', '')) where placa is not null;
create unique index if not exists uq_activos_vin on public.activos (vin) where vin is not null;

-- 3. El SOAT y el seguro ---------------------------------------------------------------
create table if not exists public.activo_polizas (
  id                 uuid primary key,
  activo_id          uuid not null constraint activo_polizas_activo_id_fkey references public.activos(id) on delete restrict,
  tipo               text not null,
  aseguradora        text not null,
  numero             text,
  vigente_desde      date not null,
  vigente_hasta      date not null,
  monto              numeric(14, 2),
  moneda             text,
  documento_ruta     text,
  documento_nombre   text,
  documento_mime     text,
  documento_tamano   integer,
  registrada_por     uuid not null constraint activo_polizas_registrada_por_fkey references public.usuarios(id),
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  anulada_en         timestamptz,
  anulada_por        uuid constraint activo_polizas_anulada_por_fkey references public.usuarios(id),
  motivo_anulacion   text,
  constraint ck_poliza_tipo check (tipo in ('SOAT', 'SEGURO')),
  constraint ck_poliza_vigencia check (vigente_hasta > vigente_desde and vigente_hasta - vigente_desde <= 1100),
  constraint ck_poliza_monto check ((monto is null and moneda is null) or (monto > 0 and moneda in ('PEN', 'USD'))),
  constraint ck_poliza_documento check (documento_ruta is null
    or (char_length(btrim(coalesce(documento_nombre, ''))) between 1 and 200
        and documento_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
        and documento_tamano between 1 and 10485760)),
  constraint ck_poliza_anulada check ((anulada_en is null) = (motivo_anulacion is null))
);
comment on table public.activo_polizas is
  'El SOAT y el seguro de cada activo, con su aseguradora, su número, su vigencia, su prima y la póliza escaneada. Los carga Administración; el pago lo sube Tesorería (activo_pagos). Se anula con motivo, no se borra. Migración 20261213100000.';
-- La llave hacia el activo: la pantalla del activo filtra por ella (b).
create index if not exists ix_activo_polizas_activo on public.activo_polizas (activo_id, tipo, vigente_hasta desc);

-- 4. La venta o el traspaso --------------------------------------------------------------
create table if not exists public.activo_transferencias (
  id                   uuid primary key,
  activo_id            uuid not null constraint activo_transferencias_activo_id_fkey references public.activos(id) on delete restrict,
  tipo                 text not null,
  fecha                date not null,
  adquirente           text not null,
  adquirente_documento text,
  monto                numeric(14, 2),
  moneda               text,
  notaria              text,
  notas                text,
  registrada_por       uuid not null constraint activo_transferencias_registrada_por_fkey references public.usuarios(id),
  creado_en            timestamptz not null default now(),
  actualizado_en       timestamptz not null default now(),
  anulada_en           timestamptz,
  anulada_por          uuid constraint activo_transferencias_anulada_por_fkey references public.usuarios(id),
  motivo_anulacion     text,
  constraint ck_transferencia_tipo check (tipo in ('VENTA', 'TRASPASO')),
  constraint ck_transferencia_monto check ((monto is null and moneda is null) or (monto > 0 and moneda in ('PEN', 'USD'))),
  constraint ck_transferencia_venta check (tipo <> 'VENTA' or monto is not null),
  constraint ck_transferencia_documento check (adquirente_documento is null or adquirente_documento ~ '^([0-9]{8}|[0-9]{11}|[A-Z0-9]{6,15})$'),
  constraint ck_transferencia_anulada check ((anulada_en is null) = (motivo_anulacion is null))
);
comment on table public.activo_transferencias is
  'La venta o el traspaso de un activo: a quién, cuándo, por cuánto y ante qué notaría. Lo registra Administración; los documentos notariales van en activo_documentos y el cobro o los gastos, en activo_pagos. Se anula con motivo y el activo vuelve a «en uso». Migración 20261213100000.';
-- Una sola vigente por activo: la anulada queda como historia.
create unique index if not exists uq_activo_transferencia_vigente on public.activo_transferencias (activo_id) where anulada_en is null;
-- La de arriba es parcial y la integridad no la puede usar (check 190); la ficha filtra por ella (b).
create index if not exists ix_activo_transferencias_activo on public.activo_transferencias (activo_id);

-- 5. Los documentos: la tarjeta de propiedad y los notariales --------------------------------
create table if not exists public.activo_documentos (
  id                uuid primary key,
  activo_id         uuid not null constraint activo_documentos_activo_id_fkey references public.activos(id) on delete restrict,
  transferencia_id  uuid constraint activo_documentos_transferencia_id_fkey references public.activo_transferencias(id) on delete restrict,
  tipo              text not null,
  titulo            text not null,
  archivo_ruta      text not null,
  archivo_nombre    text not null,
  archivo_mime      text not null,
  archivo_tamano    integer not null,
  subido_por        uuid not null constraint activo_documentos_subido_por_fkey references public.usuarios(id),
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  anulado_en        timestamptz,
  anulado_por       uuid constraint activo_documentos_anulado_por_fkey references public.usuarios(id),
  motivo_anulacion  text,
  constraint ck_activo_documento_tipo check (tipo in ('TARJETA_DE_PROPIEDAD', 'NOTARIAL', 'OTRO')),
  constraint ck_activo_documento_notarial check (tipo <> 'NOTARIAL' or transferencia_id is not null),
  constraint ck_activo_documento_archivo check (char_length(btrim(archivo_nombre)) between 1 and 200
    and archivo_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and archivo_tamano between 1 and 10485760),
  constraint ck_activo_documento_anulado check ((anulado_en is null) = (motivo_anulacion is null))
);
comment on table public.activo_documentos is
  'Los documentos de un activo: la tarjeta de propiedad y los notariales de su venta o traspaso (con la transferencia que los pide). Los sube Administración; se quitan con motivo y quedan a la vista. Migración 20261213100000.';
-- La ficha del activo filtra sus documentos por esta columna (b).
create index if not exists ix_activo_documentos_activo on public.activo_documentos (activo_id);

-- 6. Los pagos, con su comprobante ---------------------------------------------------------
create table if not exists public.activo_pagos (
  id                 uuid primary key,
  activo_id          uuid not null constraint activo_pagos_activo_id_fkey references public.activos(id) on delete restrict,
  poliza_id          uuid constraint activo_pagos_poliza_id_fkey references public.activo_polizas(id) on delete restrict,
  transferencia_id   uuid constraint activo_pagos_transferencia_id_fkey references public.activo_transferencias(id) on delete restrict,
  concepto           text not null,
  fecha              date not null,
  monto              numeric(14, 2) not null,
  moneda             text not null,
  descripcion        text,
  comprobante_ruta   text not null,
  comprobante_nombre text not null,
  comprobante_mime   text not null,
  comprobante_tamano integer not null,
  registrado_por     uuid not null constraint activo_pagos_registrado_por_fkey references public.usuarios(id),
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  anulado_en         timestamptz,
  anulado_por        uuid constraint activo_pagos_anulado_por_fkey references public.usuarios(id),
  motivo_anulacion   text,
  -- Tesorería dice que con este pago la póliza queda pagada: la prima puede
  -- estar en dólares y pagarse en soles, y sin tipo de cambio no se suma.
  cancela            boolean not null default false,
  constraint ck_activo_pago_cancela check (not cancela or concepto in ('SOAT', 'SEGURO')),
  constraint ck_activo_pago_concepto check (concepto in ('SOAT', 'SEGURO', 'NOTARIA', 'COBRO_DE_VENTA', 'IMPUESTO', 'OTRO')),
  constraint ck_activo_pago_enlace check (
    (concepto in ('SOAT', 'SEGURO') and poliza_id is not null and transferencia_id is null)
    or (concepto in ('NOTARIA', 'COBRO_DE_VENTA') and poliza_id is null and transferencia_id is not null)
    or (concepto in ('IMPUESTO', 'OTRO') and poliza_id is null)),
  constraint ck_activo_pago_monto check (monto > 0 and moneda in ('PEN', 'USD')),
  constraint ck_activo_pago_comprobante check (char_length(btrim(comprobante_nombre)) between 1 and 200
    and comprobante_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and comprobante_tamano between 1 and 10485760),
  constraint ck_activo_pago_anulado check ((anulado_en is null) = (motivo_anulacion is null))
);
comment on table public.activo_pagos is
  'Lo que Tesorería paga por un activo (el SOAT, el seguro, la notaría, los impuestos) o cobra por su venta, cada uno con su comprobante, obligatorio. Se anula con motivo y queda a la vista. Migración 20261213100000.';
-- Una base que recibió la primera versión de esta migración no tenía la marca.
alter table public.activo_pagos add column if not exists cancela boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ck_activo_pago_cancela') then
    alter table public.activo_pagos add constraint ck_activo_pago_cancela check (not cancela or concepto in ('SOAT', 'SEGURO'));
  end if;
end $$;
-- La ficha del activo filtra sus pagos por esta columna (b).
create index if not exists ix_activo_pagos_activo on public.activo_pagos (activo_id);
-- El reporte por periodo filtra por el día del pago (b).
create index if not exists ix_activo_pagos_fecha on public.activo_pagos (fecha);

-- 6b. Las bajas que se deshicieron -------------------------------------------------------------
-- Una baja por error se deshace con su motivo; la baja de antes y su
-- reactivación quedan aquí, a la vista de quien ve el activo (en la auditoría
-- no la leen Contabilidad ni Gerencia). Como `equipo_bajas`.
create table if not exists public.activo_bajas (
  id                  uuid primary key default gen_random_uuid(),
  activo_id           uuid not null constraint activo_bajas_activo_id_fkey references public.activos(id) on delete restrict,
  baja_motivo         text not null,
  baja_por            uuid constraint activo_bajas_baja_por_fkey references public.usuarios(id),
  baja_en             timestamptz not null,
  reactivacion_motivo text not null,
  reactivado_por      uuid not null constraint activo_bajas_reactivado_por_fkey references public.usuarios(id),
  reactivado_en       timestamptz not null default now(),
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now()
);
comment on table public.activo_bajas is
  'Cada baja de un activo que se deshizo: la baja (motivo, quién y cuándo) y la reactivación con su motivo. La escribe solo activos_reactivar. Migración 20261213100000.';
-- La ficha del activo lee sus bajas por esta columna (b).
create index if not exists ix_activo_bajas_activo on public.activo_bajas (activo_id);

-- 7. Lo que ya se avisó ------------------------------------------------------------------------
create table if not exists public.activo_avisos (
  id            uuid primary key default gen_random_uuid(),
  poliza_id     uuid not null constraint activo_avisos_poliza_id_fkey references public.activo_polizas(id) on delete restrict,
  tipo          text not null,
  dias          integer,
  dia_revision  date not null,
  avisados      integer not null default 0,
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_activo_aviso_tipo check ((tipo = 'POR_VENCER' and dias is not null) or (tipo = 'VENCIDO' and dias is null))
);
comment on table public.activo_avisos is
  'Cada aviso de SOAT o seguro por vencer (a 30, 15 y 7 días) o vencido que salió, para no repetirlo. Lo escribe solo la revisión diaria. Migración 20261213100000.';
create unique index if not exists uq_activo_aviso on public.activo_avisos (poliza_id, tipo, coalesce(dias, -1));

-- 8. Seguridad de las tablas ----------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['activos', 'activo_polizas', 'activo_transferencias', 'activo_documentos', 'activo_pagos', 'activo_bajas', 'activo_avisos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    perform public.activar_timestamps(t);
    perform public.activar_registro_de_prueba(t);
    if t <> 'activo_avisos' then
      perform public.activar_auditoria(t);
      execute format('grant select on public.%I to authenticated', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'ver_' || t) then
        execute format('create policy %I on public.%I for select to authenticated using ((select public.activos_ve()))', 'ver_' || t, t);
      end if;
    end if;
  end loop;
end $$;

-- La auditoría copia la fila entera (con montos y documentos): se lee con lo
-- mismo que el activo, no solo con `auditoria.ver`.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_log' and policyname = 'activos_con_su_permiso') then
    create policy activos_con_su_permiso on public.audit_log as restrictive for select to authenticated
      using (tabla not in ('activos', 'activo_polizas', 'activo_transferencias', 'activo_documentos', 'activo_pagos', 'activo_bajas')
             or (select public.activos_ve()));
  end if;
  -- Reaplicada, deja la lista de tablas de esta versión.
  alter policy activos_con_su_permiso on public.audit_log
    using (tabla not in ('activos', 'activo_polizas', 'activo_transferencias', 'activo_documentos', 'activo_pagos', 'activo_bajas')
           or (select public.activos_ve()));
end $$;

-- Nada se borra, tampoco por fuera de la aplicación.
create or replace function public.fn_activos_no_se_borra()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'Lo del control de activos no se borra: se da de baja o se anula con su motivo.' using errcode = 'restrict_violation';
end;
$$;
revoke all on function public.fn_activos_no_se_borra() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['activos', 'activo_polizas', 'activo_transferencias', 'activo_documentos', 'activo_pagos', 'activo_bajas'] loop
    execute format('create or replace trigger trg_%s_no_se_borra before delete on public.%I for each row execute function public.fn_activos_no_se_borra()', t, t);
  end loop;
end $$;

-- 9. El bucket de los archivos ----------------------------------------------------------------
-- La ruta es `{fila}/{archivo}`: la carpeta es el id de la póliza, el documento
-- o el pago que lo nombra. Se ve si quien mira ve la fila que lo nombra (la
-- política de la tabla decide) o si lo subió él; se quita solo el que ninguna
-- fila nombra, mirado con una función que no depende de lo que el RLS le deje
-- ver a quien quita (skill seguridad).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('activos', 'activos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.archivo_de_activo_anotado(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.activo_polizas where documento_ruta = p_ruta)
      or exists (select 1 from public.activo_documentos where archivo_ruta = p_ruta)
      or exists (select 1 from public.activo_pagos where comprobante_ruta = p_ruta);
$$;
revoke all on function public.archivo_de_activo_anotado(text) from public, anon;
grant execute on function public.archivo_de_activo_anotado(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'activos_subir') then
    create policy activos_subir on storage.objects for insert to authenticated
      with check (bucket_id = 'activos'
                  and owner_id = (select auth.uid())::text
                  and (select public.es_admin() or public.tiene_permiso('activos.gestionar') or public.tiene_permiso('activos.pagar')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'activos_ver') then
    create policy activos_ver on storage.objects for select to authenticated
      using (bucket_id = 'activos'
             and (owner_id = (select auth.uid())::text
                  or exists (select 1 from public.activo_polizas p where p.documento_ruta = objects.name)
                  or exists (select 1 from public.activo_documentos d where d.archivo_ruta = objects.name)
                  or exists (select 1 from public.activo_pagos g where g.comprobante_ruta = objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'activos_quitar_suelto') then
    create policy activos_quitar_suelto on storage.objects for delete to authenticated
      using (bucket_id = 'activos'
             and owner_id = (select auth.uid())::text
             and not public.archivo_de_activo_anotado(objects.name));
  end if;
end $$;

-- 10. Ayudantes ---------------------------------------------------------------------------------
-- El texto que se guarda: sin espacios de más; vacío es nulo.
create or replace function public.activo_texto(p text)
returns text language sql immutable set search_path to 'public' as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '');
$$;
revoke all on function public.activo_texto(text) from public, anon, authenticated;

-- Cómo se nombra un activo en un aviso o un mensaje: «ABC-123 · TOYOTA HILUX».
create or replace function public.activo_en_texto(p_activo uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select concat_ws(' · ', coalesce(a.placa, a.descripcion), nullif(concat_ws(' ', a.marca, a.modelo), ''))
    from public.activos a where a.id = p_activo;
$$;
revoke all on function public.activo_en_texto(uuid) from public, anon, authenticated;

create or replace function public.activos_exigir(p_permiso text)
returns uuid language plpgsql stable security definer set search_path to 'public' as $$
declare v_yo uuid := public.usuario_actual();
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso(p_permiso)) then
    raise exception '%', case p_permiso
      when 'activos.pagar' then 'Los pagos de los activos los registra Tesorería, con su comprobante.'
      else 'Los activos los registra Administración.' end
      using errcode = 'insufficient_privilege';
  end if;
  return v_yo;
end;
$$;
revoke all on function public.activos_exigir(text) from public, anon, authenticated;

-- 11. Dar de alta o corregir el activo -----------------------------------------------------------
-- Con `p_alta` es un alta: el mismo envío otra vez (la respuesta se perdió)
-- devuelve el id; con otra cosa dice que ya quedó. Sin `p_alta`, corrige el
-- que existe, si sigue en uso.
create or replace function public.activos_guardar(
  p_id uuid, p_alta boolean, p_tipo text, p_descripcion text, p_marca text, p_modelo text, p_anio integer,
  p_color text, p_placa text, p_vin text, p_numero_motor text, p_fecha_adquisicion date,
  p_valor numeric, p_moneda text, p_a_cargo_de text, p_notas text
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.gestionar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_envio  constant jsonb := jsonb_build_array(p_tipo, p_descripcion, p_marca, p_modelo, p_anio, p_color, p_placa, p_vin,
                                               p_numero_motor, p_fecha_adquisicion, p_valor, p_moneda, p_a_cargo_de, p_notas);
  v_actual public.activos%rowtype;
  v_desc   text := upper(public.activo_texto(p_descripcion));
  v_placa  text := nullif(upper(regexp_replace(coalesce(p_placa, ''), '\s', '', 'g')), '');
  v_vin    text := nullif(upper(regexp_replace(coalesce(p_vin, ''), '[\s-]', '', 'g')), '');
  v_motor  text := nullif(upper(regexp_replace(coalesce(p_numero_motor, ''), '\s', '', 'g')), '');
  v_otro   text;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del activo.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_guardar:' || p_id::text, 0));
  select * into v_actual from public.activos where id = p_id;
  if found and p_alta then
    if v_actual.creado_por = v_yo and public.mismo_envio(p_id, 'ACTIVO', v_envio) then
      return p_id;
    end if;
    if v_actual.creado_por = v_yo then
      raise exception 'El activo % ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Corrígelo desde su ficha.',
        public.activo_en_texto(p_id) using errcode = 'check_violation';
    end if;
    raise exception 'Ese activo ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;
  if not found and not p_alta then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if found and v_actual.estado <> 'EN_USO' then
    raise exception 'El activo % ya no está en uso (%): no se corrige.', public.activo_en_texto(p_id),
      lower(replace(v_actual.estado, '_', ' ')) using errcode = 'check_violation';
  end if;

  if p_tipo is null or p_tipo not in ('VEHICULO', 'MAQUINARIA', 'EQUIPO', 'OTRO') then
    raise exception 'Elige qué clase de activo es.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_desc, '')) not between 3 and 120 then
    raise exception 'Escribe qué es el activo, en 3 a 120 caracteres (por ejemplo, «CAMIONETA PICK UP»).' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(public.activo_texto(p_marca), '')) > 60 or char_length(coalesce(public.activo_texto(p_modelo), '')) > 80
     or char_length(coalesce(public.activo_texto(p_color), '')) > 40 or char_length(coalesce(public.activo_texto(p_a_cargo_de), '')) > 120 then
    raise exception 'La marca, el modelo, el color o «a cargo de» pasan de su largo: acórtalos.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(public.activo_texto(p_notas), '')) > 1000 then
    raise exception 'Las notas pasan de 1000 caracteres.' using errcode = 'check_violation';
  end if;
  if p_anio is not null and (p_anio < 1950 or p_anio > extract(year from v_hoy)::integer + 1) then
    raise exception 'El año de fabricación va de 1950 a %.', extract(year from v_hoy)::integer + 1 using errcode = 'check_violation';
  end if;
  if v_placa is not null and v_placa !~ '^[A-Z0-9]{1,4}-?[A-Z0-9]{2,5}$' then
    raise exception 'La placa «%» no tiene la forma de una placa (por ejemplo, ABC-123).', v_placa using errcode = 'check_violation';
  end if;
  if v_vin is not null and v_vin !~ '^[A-Z0-9]{6,20}$' then
    raise exception 'El VIN o número de serie lleva solo letras y números, de 6 a 20 (los de 1981 en adelante tienen 17).' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motor, '')) > 30 then
    raise exception 'El número de motor pasa de 30 caracteres.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'VEHICULO' and v_placa is null and v_vin is null then
    raise exception 'Un vehículo lleva su placa o su VIN: escribe al menos uno.' using errcode = 'check_violation';
  end if;
  if p_fecha_adquisicion is not null and p_fecha_adquisicion > v_hoy then
    raise exception 'La fecha de adquisición no puede ser futura.' using errcode = 'check_violation';
  end if;
  if (p_valor is null) <> (p_moneda is null) or (p_valor is not null and (p_valor <= 0 or p_valor <> round(p_valor, 2) or p_valor > 999999999999 or p_moneda not in ('PEN', 'USD'))) then
    raise exception 'Escribe el valor de adquisición con números y hasta dos decimales, con su moneda, o déjalo vacío.' using errcode = 'check_violation';
  end if;
  if v_placa is not null then
    select public.activo_en_texto(a.id) into v_otro from public.activos a
     where replace(a.placa, '-', '') = replace(v_placa, '-', '') and a.id <> p_id;
    if found then
      raise exception 'La placa % ya está registrada en el activo %.', v_placa, v_otro using errcode = 'unique_violation';
    end if;
  end if;
  if v_vin is not null then
    select public.activo_en_texto(a.id) into v_otro from public.activos a where a.vin = v_vin and a.id <> p_id;
    if found then
      raise exception 'El VIN % ya está registrado en el activo %.', v_vin, v_otro using errcode = 'unique_violation';
    end if;
  end if;

  if v_actual.id is null then
    insert into public.activos (id, tipo, descripcion, marca, modelo, anio, color, placa, vin, numero_motor, fecha_adquisicion,
                                valor_adquisicion, moneda, a_cargo_de, notas, creado_por)
    values (p_id, p_tipo, v_desc, upper(public.activo_texto(p_marca)), upper(public.activo_texto(p_modelo)), p_anio,
            upper(public.activo_texto(p_color)), v_placa, v_vin, v_motor, p_fecha_adquisicion, p_valor, p_moneda,
            public.activo_texto(p_a_cargo_de), public.activo_texto(p_notas), v_yo);
    perform public.anotar_envio(p_id, 'ACTIVO', v_envio);
  else
    update public.activos
       set tipo = p_tipo, descripcion = v_desc, marca = upper(public.activo_texto(p_marca)), modelo = upper(public.activo_texto(p_modelo)),
           anio = p_anio, color = upper(public.activo_texto(p_color)), placa = v_placa, vin = v_vin, numero_motor = v_motor,
           fecha_adquisicion = p_fecha_adquisicion, valor_adquisicion = p_valor, moneda = p_moneda,
           a_cargo_de = public.activo_texto(p_a_cargo_de), notas = public.activo_texto(p_notas)
     where id = p_id;
  end if;
  return p_id;
end;
$$;
comment on function public.activos_guardar(uuid, boolean, text, text, text, text, integer, text, text, text, text, date, numeric, text, text, text) is
  'Administración (activos.gestionar) da de alta un activo (p_alta) o corrige uno en uso. Placa y VIN no se repiten.';
revoke all on function public.activos_guardar(uuid, boolean, text, text, text, text, integer, text, text, text, text, date, numeric, text, text, text) from public, anon;
grant execute on function public.activos_guardar(uuid, boolean, text, text, text, text, integer, text, text, text, text, date, numeric, text, text, text) to authenticated;

-- 12. Dar de baja y reactivar --------------------------------------------------------------------
create or replace function public.activos_dar_de_baja(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_yo uuid := public.activos_exigir('activos.gestionar');
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe por qué se da de baja (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  update public.activos set estado = 'DADO_DE_BAJA', baja_motivo = public.activo_texto(p_motivo), baja_por = v_yo, baja_en = now()
   where id = p_id and estado = 'EN_USO';
  if not found then
    raise exception 'El activo no está en uso: ya se vendió, se traspasó o se dio de baja. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$$;
revoke all on function public.activos_dar_de_baja(uuid, text) from public, anon;
grant execute on function public.activos_dar_de_baja(uuid, text) to authenticated;

-- Si la baja fue un error: se deshace con su motivo, y la baja de antes queda
-- en `activo_bajas`, a la vista en la ficha.
create or replace function public.activos_reactivar(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.gestionar');
  v_motivo text := public.activo_texto(p_motivo);
  v        public.activos%rowtype;
  v_ultima public.activo_bajas%rowtype;
begin
  if char_length(coalesce(v_motivo, '')) not between 5 and 300 then
    raise exception 'Escribe por qué vuelve a usarse (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  select * into v from public.activos where id = p_id for update;
  if not found then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v.estado <> 'DADO_DE_BAJA' then
    -- El mismo envío otra vez: la última reactivación es de esta cuenta, con este motivo.
    select * into v_ultima from public.activo_bajas where activo_id = p_id order by reactivado_en desc limit 1;
    if v.estado = 'EN_USO' and v_ultima.reactivado_por = v_yo and v_ultima.reactivacion_motivo = v_motivo then
      return p_id;
    end if;
    raise exception 'El activo no está dado de baja: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  insert into public.activo_bajas (activo_id, baja_motivo, baja_por, baja_en, reactivacion_motivo, reactivado_por)
  values (p_id, v.baja_motivo, v.baja_por, v.baja_en, v_motivo, v_yo);
  update public.activos set estado = 'EN_USO', baja_motivo = null, baja_por = null, baja_en = null where id = p_id;
  return p_id;
end;
$$;
comment on function public.activos_reactivar(uuid, text) is
  'Administración (activos.gestionar) deshace la baja de un activo, con su motivo; la baja de antes queda en activo_bajas.';
revoke all on function public.activos_reactivar(uuid, text) from public, anon;
grant execute on function public.activos_reactivar(uuid, text) to authenticated;

-- 13. El SOAT y el seguro ---------------------------------------------------------------------------
create or replace function public.activos_registrar_poliza(
  p_id uuid, p_activo uuid, p_tipo text, p_aseguradora text, p_numero text, p_desde date, p_hasta date,
  p_monto numeric, p_moneda text, p_documento_ruta text, p_documento_nombre text
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.gestionar');
  v_envio  constant jsonb := jsonb_build_array(p_activo, p_tipo, p_aseguradora, p_numero, p_desde, p_hasta, p_monto, p_moneda, p_documento_ruta);
  v_actual public.activo_polizas%rowtype;
  v_activo public.activos%rowtype;
  v_ruta   text := nullif(btrim(coalesce(p_documento_ruta, '')), '');
  v_obj    storage.objects%rowtype;
  v_aseg   text := upper(public.activo_texto(p_aseguradora));
  v_numero text := upper(public.activo_texto(p_numero));
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la póliza.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_registrar_poliza:' || p_id::text, 0));
  select * into v_actual from public.activo_polizas where id = p_id;
  if found then
    if v_actual.registrada_por = v_yo and public.mismo_envio(p_id, 'ACTIVO_POLIZA', v_envio) then
      return p_id;
    end if;
    if v_actual.registrada_por = v_yo then
      raise exception 'El % ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Si algo está mal, anúlalo y regístralo otra vez.',
        replace(lower(v_actual.tipo), 'soat', 'SOAT') using errcode = 'check_violation';
    end if;
    raise exception 'Esa póliza ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;

  select * into v_activo from public.activos where id = p_activo;
  if not found then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_activo.estado <> 'EN_USO' then
    raise exception 'El activo % ya no está en uso: no se le carga otra póliza.', public.activo_en_texto(p_activo) using errcode = 'check_violation';
  end if;
  if p_tipo is null or p_tipo not in ('SOAT', 'SEGURO') then
    raise exception 'Elige si es el SOAT o el seguro.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_aseg, '')) not between 2 and 80 then
    raise exception 'Escribe la aseguradora (de 2 a 80 caracteres).' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_numero, '')) > 40 then
    raise exception 'El número de la póliza pasa de 40 caracteres.' using errcode = 'check_violation';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde then
    raise exception 'Indica desde y hasta cuándo vale: el vencimiento va después del inicio.' using errcode = 'check_violation';
  end if;
  if p_hasta - p_desde > 1100 then
    raise exception 'La vigencia pasa de tres años: revisa las fechas.' using errcode = 'check_violation';
  end if;
  if (p_monto is null) <> (p_moneda is null) or (p_monto is not null and (p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 999999999 or p_moneda not in ('PEN', 'USD'))) then
    raise exception 'Escribe la prima con números y hasta dos decimales, con su moneda, o déjala vacía.' using errcode = 'check_violation';
  end if;
  if v_ruta is not null then
    v_obj := public.archivo_subido_por_mi('activos', v_ruta, p_id, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  end if;

  insert into public.activo_polizas (id, activo_id, tipo, aseguradora, numero, vigente_desde, vigente_hasta, monto, moneda,
                                     documento_ruta, documento_nombre, documento_mime, documento_tamano, registrada_por)
  values (p_id, p_activo, p_tipo, v_aseg, v_numero, p_desde, p_hasta, p_monto, p_moneda,
          v_ruta,
          case when v_ruta is not null then left(coalesce(public.activo_texto(p_documento_nombre), 'póliza'), 200) end,
          case when v_ruta is not null then v_obj.metadata->>'mimetype' end,
          case when v_ruta is not null then (v_obj.metadata->>'size')::integer end,
          v_yo);
  perform public.anotar_envio(p_id, 'ACTIVO_POLIZA', v_envio);
  -- Tesorería, que sube el pago, se entera en el acto.
  perform public.avisar_a_permiso('activos.pagar',
    case p_tipo when 'SOAT' then 'SOAT por pagar: ' else 'Seguro por pagar: ' end || public.activo_en_texto(p_activo),
    'Administración cargó el ' || replace(lower(p_tipo), 'soat', 'SOAT') || ' de ' || v_aseg || ', del ' || to_char(p_desde, 'DD/MM/YYYY') || ' al '
      || to_char(p_hasta, 'DD/MM/YYYY') || '. Sube el comprobante cuando lo pagues.',
    '/activos/' || p_activo, 'activo_polizas', p_id);
  return p_id;
end;
$$;
comment on function public.activos_registrar_poliza(uuid, uuid, text, text, text, date, date, numeric, text, text, text) is
  'Administración (activos.gestionar) carga el SOAT o el seguro de un activo en uso, con su vigencia, su prima y la póliza escaneada (opcional). Avisa a Tesorería.';
revoke all on function public.activos_registrar_poliza(uuid, uuid, text, text, text, date, date, numeric, text, text, text) from public, anon;
grant execute on function public.activos_registrar_poliza(uuid, uuid, text, text, text, date, date, numeric, text, text, text) to authenticated;

-- La póliza cargada sin escanear recibe su escaneo después, una vez: sin esto
-- había que anularla (y que Tesorería anulara antes su pago) para subirlo.
create or replace function public.activos_adjuntar_poliza(p_poliza uuid, p_ruta text, p_nombre text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo   uuid := public.activos_exigir('activos.gestionar');
  v_ruta text := nullif(btrim(coalesce(p_ruta, '')), '');
  v      public.activo_polizas%rowtype;
  v_obj  storage.objects%rowtype;
begin
  select * into v from public.activo_polizas where id = p_poliza for update;
  if not found or v.anulada_en is not null then
    raise exception 'La póliza no existe o está anulada: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if v_ruta is null then
    raise exception 'Falta la póliza escaneada: elige el PDF o la foto.' using errcode = 'check_violation';
  end if;
  if v.documento_ruta is not null then
    -- El mismo envío otra vez (la respuesta se perdió): ya quedó con ese archivo.
    if v.documento_ruta = v_ruta then
      return p_poliza;
    end if;
    raise exception 'Esta póliza ya tiene su escaneo: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('activos', v_ruta, p_poliza, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  update public.activo_polizas
     set documento_ruta = v_ruta,
         documento_nombre = left(coalesce(public.activo_texto(p_nombre), 'póliza'), 200),
         documento_mime = v_obj.metadata->>'mimetype',
         documento_tamano = (v_obj.metadata->>'size')::integer
   where id = p_poliza;
  return p_poliza;
end;
$$;
comment on function public.activos_adjuntar_poliza(uuid, text, text) is
  'Administración (activos.gestionar) sube el escaneo de una póliza que se cargó sin él. Una vez: la que ya lo tiene no lo cambia.';
revoke all on function public.activos_adjuntar_poliza(uuid, text, text) from public, anon;
grant execute on function public.activos_adjuntar_poliza(uuid, text, text) to authenticated;

create or replace function public.activos_anular_poliza(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo uuid := public.activos_exigir('activos.gestionar');
  v public.activo_polizas%rowtype;
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  select * into v from public.activo_polizas where id = p_id for update;
  if not found or v.anulada_en is not null then
    raise exception 'La póliza no existe o ya está anulada: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.activo_pagos g where g.poliza_id = p_id and g.anulado_en is null) then
    raise exception 'Tesorería ya registró el pago de este %: pídele que lo anule primero.', replace(lower(v.tipo), 'soat', 'SOAT') using errcode = 'check_violation';
  end if;
  update public.activo_polizas set anulada_en = now(), anulada_por = v_yo, motivo_anulacion = public.activo_texto(p_motivo) where id = p_id;
  return p_id;
end;
$$;
revoke all on function public.activos_anular_poliza(uuid, text) from public, anon;
grant execute on function public.activos_anular_poliza(uuid, text) to authenticated;

-- 14. La venta o el traspaso -----------------------------------------------------------------------
create or replace function public.activos_registrar_transferencia(
  p_id uuid, p_activo uuid, p_tipo text, p_fecha date, p_adquirente text, p_documento text,
  p_monto numeric, p_moneda text, p_notaria text, p_notas text
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.gestionar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_envio  constant jsonb := jsonb_build_array(p_activo, p_tipo, p_fecha, p_adquirente, p_documento, p_monto, p_moneda, p_notaria, p_notas);
  v_actual public.activo_transferencias%rowtype;
  v_activo public.activos%rowtype;
  v_adq    text := upper(public.activo_texto(p_adquirente));
  v_doc    text := nullif(upper(regexp_replace(coalesce(p_documento, ''), '[\s-]', '', 'g')), '');
  v_que    text;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la venta o el traspaso.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_registrar_transferencia:' || p_id::text, 0));
  select * into v_actual from public.activo_transferencias where id = p_id;
  if found then
    if v_actual.registrada_por = v_yo and public.mismo_envio(p_id, 'ACTIVO_TRANSFERENCIA', v_envio) then
      return p_id;
    end if;
    if v_actual.registrada_por = v_yo then
      raise exception 'La % ya quedó registrada la primera vez que la enviaste: lo que cambiaste después no se guardó. Si algo está mal, anúlala y regístrala otra vez.',
        case v_actual.tipo when 'VENTA' then 'venta' else 'transferencia' end using errcode = 'check_violation';
    end if;
    raise exception 'Esa venta o traspaso ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;

  select * into v_activo from public.activos where id = p_activo for update;
  if not found then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if v_activo.estado <> 'EN_USO' then
    raise exception 'El activo % ya no está en uso: no se puede vender ni traspasar.', public.activo_en_texto(p_activo) using errcode = 'check_violation';
  end if;
  if p_tipo is null or p_tipo not in ('VENTA', 'TRASPASO') then
    raise exception 'Elige si es una venta o un traspaso.' using errcode = 'check_violation';
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'Indica la fecha de la venta o el traspaso: no puede ser futura.' using errcode = 'check_violation';
  end if;
  if p_fecha < v_hoy - interval '5 years' then
    raise exception 'La fecha es de hace más de cinco años: revisa el año.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_adq, '')) not between 3 and 160 then
    raise exception 'Escribe a quién se % (razón social o nombre, de 3 a 160 caracteres).',
      case p_tipo when 'VENTA' then 'vende' else 'traspasa' end using errcode = 'check_violation';
  end if;
  if v_doc is not null and v_doc !~ '^([0-9]{8}|[0-9]{11}|[A-Z0-9]{6,15})$' then
    raise exception 'El documento del adquirente es un RUC (11 dígitos), un DNI (8) o un carné de extranjería.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'VENTA' and p_monto is null then
    raise exception 'Escribe el precio de la venta.' using errcode = 'check_violation';
  end if;
  if (p_monto is null) <> (p_moneda is null) or (p_monto is not null and (p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 999999999999 or p_moneda not in ('PEN', 'USD'))) then
    raise exception 'Escribe el monto con números y hasta dos decimales, con su moneda.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(public.activo_texto(p_notaria), '')) > 120 or char_length(coalesce(public.activo_texto(p_notas), '')) > 1000 then
    raise exception 'La notaría o las notas pasan de su largo: acórtalas.' using errcode = 'check_violation';
  end if;

  insert into public.activo_transferencias (id, activo_id, tipo, fecha, adquirente, adquirente_documento, monto, moneda, notaria, notas, registrada_por)
  values (p_id, p_activo, p_tipo, p_fecha, v_adq, v_doc, p_monto, p_moneda, upper(public.activo_texto(p_notaria)), public.activo_texto(p_notas), v_yo);
  update public.activos set estado = case p_tipo when 'VENTA' then 'VENDIDO' else 'TRASPASADO' end where id = p_activo;
  perform public.anotar_envio(p_id, 'ACTIVO_TRANSFERENCIA', v_envio);
  v_que := case p_tipo when 'VENTA' then 'Venta' else 'Traspaso' end;
  -- Contabilidad, Tesorería y Gerencia lo ven (pedido 20): se enteran en el acto.
  perform public.avisar_a_permiso('activos.ver',
    v_que || ' registrado: ' || public.activo_en_texto(p_activo),
    v_que || ' a ' || v_adq || ' el ' || to_char(p_fecha, 'DD/MM/YYYY') || '. Los documentos notariales se adjuntan en su ficha.',
    '/activos/' || p_activo, 'activo_transferencias', p_id);
  return p_id;
end;
$$;
comment on function public.activos_registrar_transferencia(uuid, uuid, text, date, text, text, numeric, text, text, text) is
  'Administración (activos.gestionar) registra la venta o el traspaso de un activo en uso: pasa a «vendido» o «traspasado» y avisa a quien lo consulta.';
revoke all on function public.activos_registrar_transferencia(uuid, uuid, text, date, text, text, numeric, text, text, text) from public, anon;
grant execute on function public.activos_registrar_transferencia(uuid, uuid, text, date, text, text, numeric, text, text, text) to authenticated;

create or replace function public.activos_anular_transferencia(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo uuid := public.activos_exigir('activos.gestionar');
  v public.activo_transferencias%rowtype;
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  select * into v from public.activo_transferencias where id = p_id for update;
  if not found or v.anulada_en is not null then
    raise exception 'La venta o el traspaso no existe o ya está anulado: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.activo_pagos g where g.transferencia_id = p_id and g.anulado_en is null) then
    raise exception 'Tesorería ya registró un pago o el cobro de esta %: pídele que lo anule primero.',
      case v.tipo when 'VENTA' then 'venta' else 'transferencia' end using errcode = 'check_violation';
  end if;
  update public.activo_transferencias set anulada_en = now(), anulada_por = v_yo, motivo_anulacion = public.activo_texto(p_motivo) where id = p_id;
  update public.activos set estado = 'EN_USO' where id = v.activo_id and estado in ('VENDIDO', 'TRASPASADO');
  -- Quien recibió el aviso de la venta se entera también de que se anuló.
  perform public.avisar_a_permiso('activos.ver',
    case v.tipo when 'VENTA' then 'Venta anulada: ' else 'Traspaso anulado: ' end || public.activo_en_texto(v.activo_id),
    'Administración ' || case v.tipo when 'VENTA' then 'la' else 'lo' end || ' anuló por «' || public.activo_texto(p_motivo) || '». El activo vuelve a estar en uso.',
    '/activos/' || v.activo_id, 'activo_transferencias', p_id);
  return p_id;
end;
$$;
revoke all on function public.activos_anular_transferencia(uuid, text) from public, anon;
grant execute on function public.activos_anular_transferencia(uuid, text) to authenticated;

-- 15. Los documentos -------------------------------------------------------------------------------
create or replace function public.activos_adjuntar_documento(
  p_id uuid, p_activo uuid, p_transferencia uuid, p_tipo text, p_titulo text, p_ruta text, p_nombre text
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.gestionar');
  v_actual public.activo_documentos%rowtype;
  v_titulo text := public.activo_texto(p_titulo);
  v_ruta   text := nullif(btrim(coalesce(p_ruta, '')), '');
  v_obj    storage.objects%rowtype;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del documento.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_adjuntar_documento:' || p_id::text, 0));
  select * into v_actual from public.activo_documentos where id = p_id;
  if found then
    if v_actual.subido_por = v_yo and v_actual.activo_id = p_activo and v_actual.transferencia_id is not distinct from p_transferencia
       and v_actual.tipo = p_tipo and v_actual.titulo = v_titulo and v_actual.archivo_ruta = v_ruta then
      return p_id;
    end if;
    if v_actual.subido_por = v_yo then
      raise exception 'El documento ya quedó adjunto la primera vez que lo enviaste: lo que cambiaste después no se guardó.' using errcode = 'check_violation';
    end if;
    raise exception 'Ese documento ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;
  if not exists (select 1 from public.activos where id = p_activo) then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if p_tipo is null or p_tipo not in ('TARJETA_DE_PROPIEDAD', 'NOTARIAL', 'OTRO') then
    raise exception 'Elige qué documento es.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'NOTARIAL' and p_transferencia is null then
    raise exception 'El documento notarial va con la venta o el traspaso: regístralo primero.' using errcode = 'check_violation';
  end if;
  if p_transferencia is not null and not exists (
       select 1 from public.activo_transferencias t where t.id = p_transferencia and t.activo_id = p_activo and t.anulada_en is null) then
    raise exception 'La venta o el traspaso ya no está vigente: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'TARJETA_DE_PROPIEDAD' and p_transferencia is not null then
    raise exception 'La tarjeta de propiedad va con el activo, no con la venta.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_titulo, '')) not between 3 and 120 then
    raise exception 'Escribe qué documento es (de 3 a 120 caracteres; por ejemplo, «Acta de transferencia vehicular»).' using errcode = 'check_violation';
  end if;
  if v_ruta is null then
    raise exception 'Falta el archivo: adjunta el PDF o la foto del documento.' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('activos', v_ruta, p_id, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

  insert into public.activo_documentos (id, activo_id, transferencia_id, tipo, titulo, archivo_ruta, archivo_nombre, archivo_mime, archivo_tamano, subido_por)
  values (p_id, p_activo, p_transferencia, p_tipo, v_titulo, v_ruta,
          left(coalesce(public.activo_texto(p_nombre), 'documento'), 200),
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);
  return p_id;
end;
$$;
comment on function public.activos_adjuntar_documento(uuid, uuid, uuid, text, text, text, text) is
  'Administración (activos.gestionar) adjunta la tarjeta de propiedad de un activo o un documento notarial de su venta o traspaso vigente.';
revoke all on function public.activos_adjuntar_documento(uuid, uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.activos_adjuntar_documento(uuid, uuid, uuid, text, text, text, text) to authenticated;

create or replace function public.activos_quitar_documento(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_yo uuid := public.activos_exigir('activos.gestionar');
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe por qué se quita (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  update public.activo_documentos set anulado_en = now(), anulado_por = v_yo, motivo_anulacion = public.activo_texto(p_motivo)
   where id = p_id and anulado_en is null;
  if not found then
    raise exception 'El documento no existe o ya se quitó: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$$;
revoke all on function public.activos_quitar_documento(uuid, text) from public, anon;
grant execute on function public.activos_quitar_documento(uuid, text) to authenticated;

-- 16. Los pagos de Tesorería ------------------------------------------------------------------------
-- Del SOAT o el seguro (con la póliza), de la venta o el traspaso (la notaría,
-- el cobro de la venta) o del activo (impuestos, otros). El comprobante es
-- obligatorio, como en los gastos del mes.
create or replace function public.activos_registrar_pago(
  p_id uuid, p_activo uuid, p_poliza uuid, p_transferencia uuid, p_concepto text, p_fecha date,
  p_monto numeric, p_moneda text, p_descripcion text, p_ruta text, p_nombre text, p_cancela boolean
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.activos_exigir('activos.pagar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_envio  constant jsonb := jsonb_build_array(p_activo, p_poliza, p_transferencia, p_concepto, p_fecha, p_monto, p_moneda, p_descripcion, p_ruta, coalesce(p_cancela, false));
  v_actual public.activo_pagos%rowtype;
  v_poliza public.activo_polizas%rowtype;
  v_transf public.activo_transferencias%rowtype;
  v_ruta   text := nullif(btrim(coalesce(p_ruta, '')), '');
  v_desc   text := public.activo_texto(p_descripcion);
  v_obj    storage.objects%rowtype;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_registrar_pago:' || p_id::text, 0));
  select * into v_actual from public.activo_pagos where id = p_id;
  if found then
    if v_actual.registrado_por = v_yo and public.mismo_envio(p_id, 'ACTIVO_PAGO', v_envio) then
      return p_id;
    end if;
    if v_actual.registrado_por = v_yo then
      raise exception '% ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Si algo está mal, anúlalo y regístralo otra vez.',
        case v_actual.concepto when 'COBRO_DE_VENTA' then 'El cobro' else 'El pago' end
        using errcode = 'check_violation';
    end if;
    raise exception 'Ese pago ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;
  if not exists (select 1 from public.activos where id = p_activo) then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if p_concepto is null or p_concepto not in ('SOAT', 'SEGURO', 'NOTARIA', 'COBRO_DE_VENTA', 'IMPUESTO', 'OTRO') then
    raise exception 'Elige qué se pagó.' using errcode = 'check_violation';
  end if;
  if p_concepto in ('SOAT', 'SEGURO') then
    select * into v_poliza from public.activo_polizas where id = p_poliza and activo_id = p_activo;
    if not found or v_poliza.anulada_en is not null then
      raise exception 'Elige el % que se pagó: el que estaba ya no está vigente.', replace(lower(p_concepto), 'soat', 'SOAT') using errcode = 'check_violation';
    end if;
    if v_poliza.tipo <> p_concepto then
      raise exception 'Esa póliza es el %, no el %.', replace(lower(v_poliza.tipo), 'soat', 'SOAT'), replace(lower(p_concepto), 'soat', 'SOAT') using errcode = 'check_violation';
    end if;
    if p_transferencia is not null then
      raise exception 'El pago de una póliza no va con la venta.' using errcode = 'check_violation';
    end if;
  elsif p_concepto in ('NOTARIA', 'COBRO_DE_VENTA') then
    select * into v_transf from public.activo_transferencias where id = p_transferencia and activo_id = p_activo;
    if not found or v_transf.anulada_en is not null then
      raise exception 'Ese pago va con la venta o el traspaso, y el activo no tiene uno vigente: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if p_concepto = 'COBRO_DE_VENTA' and v_transf.tipo <> 'VENTA' then
      raise exception 'Un traspaso no se cobra: elige otro concepto.' using errcode = 'check_violation';
    end if;
    if p_poliza is not null then
      raise exception 'Ese pago no va con una póliza.' using errcode = 'check_violation';
    end if;
  else
    if p_poliza is not null then
      raise exception 'Ese pago no va con una póliza.' using errcode = 'check_violation';
    end if;
    if p_transferencia is not null and not exists (
         select 1 from public.activo_transferencias t where t.id = p_transferencia and t.activo_id = p_activo and t.anulada_en is null) then
      raise exception 'La venta o el traspaso ya no está vigente: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if char_length(coalesce(v_desc, '')) < 3 then
      raise exception 'Di qué se pagó (por ejemplo, «Impuesto vehicular 2026»).' using errcode = 'check_violation';
    end if;
  end if;
  if char_length(coalesce(v_desc, '')) > 300 then
    raise exception 'El detalle pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if coalesce(p_cancela, false) and p_concepto not in ('SOAT', 'SEGURO') then
    raise exception 'Solo el pago del SOAT o del seguro deja la póliza pagada.' using errcode = 'check_violation';
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'Indica el día en que se pagó: no puede ser después de hoy.' using errcode = 'check_violation';
  end if;
  if p_fecha < v_hoy - interval '2 years' then
    raise exception 'El día del pago es de hace más de dos años: revisa el año.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 999999999999 or p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Escribe el importe con números y hasta dos decimales, mayor que cero, con su moneda.' using errcode = 'check_violation';
  end if;
  if v_ruta is null then
    raise exception 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('activos', v_ruta, p_id, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

  insert into public.activo_pagos (id, activo_id, poliza_id, transferencia_id, concepto, fecha, monto, moneda, descripcion,
                                   comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano, registrado_por, cancela)
  values (p_id, p_activo, case when p_concepto in ('SOAT', 'SEGURO') then p_poliza end, p_transferencia, p_concepto, p_fecha, p_monto, p_moneda, v_desc,
          v_ruta, left(coalesce(public.activo_texto(p_nombre), 'comprobante'), 200),
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo, coalesce(p_cancela, false));
  perform public.anotar_envio(p_id, 'ACTIVO_PAGO', v_envio);
  return p_id;
end;
$$;
comment on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean) is
  'Tesorería (activos.pagar) registra un pago de un activo (SOAT, seguro, notaría, impuesto, otro) o el cobro de su venta, con su comprobante obligatorio.';
revoke all on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean) to authenticated;

create or replace function public.activos_anular_pago(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_yo uuid := public.activos_exigir('activos.pagar');
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  update public.activo_pagos set anulado_en = now(), anulado_por = v_yo, motivo_anulacion = public.activo_texto(p_motivo)
   where id = p_id and anulado_en is null;
  if not found then
    raise exception 'El pago no existe o ya está anulado: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$$;
revoke all on function public.activos_anular_pago(uuid, text) from public, anon;
grant execute on function public.activos_anular_pago(uuid, text) to authenticated;

-- 17. La revisión diaria de los vencimientos ---------------------------------------------------------
-- Por cada activo en uso y cada tipo (SOAT, seguro), la póliza vigente es la
-- que vence más tarde. Con `d` días por delante, a los 30, 15 y 7 avisa una
-- vez (el menor que ya se cumplió); el día después de vencer, una vez más. Si
-- ya hay otra póliza del mismo tipo que vence después, la vieja no avisa: ya se
-- renovó. A Gerencia y Administración (`activos.vencimientos`). Solo en día
-- laborable, como la de los trámites: lo del domingo sale el lunes.
create or replace function public.revisar_activos(p_hoy date default null)
returns table (tipo text, polizas integer, cuentas integer)
language plpgsql security definer set search_path to 'public' as $$
declare
  v_hoy constant date := coalesce(p_hoy, (now() at time zone 'America/Lima')::date);
  r record;
  v_dia integer;
  v_cuentas integer;
  v_por_vencer integer := 0; v_c_por_vencer integer := 0;
  v_vencidas integer := 0;   v_c_vencidas integer := 0;
  v_titulo text;
  v_cuerpo text;
begin
  perform pg_advisory_xact_lock(hashtext('revisar_activos'));
  if not public.es_laborable(v_hoy) then
    return query values ('POR_VENCER', 0, 0), ('VENCIDO', 0, 0);
    return;
  end if;

  for r in
    select distinct on (p.activo_id, p.tipo) p.id, p.activo_id, p.tipo, p.aseguradora, p.vigente_hasta, p.vigente_hasta - v_hoy as d
      from public.activo_polizas p
      join public.activos a on a.id = p.activo_id
     where p.anulada_en is null and a.estado = 'EN_USO'
       and not exists (select 1 from public.pruebas_filas f where f.tabla = 'activo_polizas' and f.fila_id = p.id)
     order by p.activo_id, p.tipo, p.vigente_hasta desc, p.creado_en desc
  loop
    if r.d < 0 then
      insert into public.activo_avisos (poliza_id, tipo, dias, dia_revision) values (r.id, 'VENCIDO', null, v_hoy)
      on conflict do nothing;
      continue when not found;
      v_titulo := 'Venció el ' || case r.tipo when 'SOAT' then 'SOAT' else 'seguro' end || ' de ' || public.activo_en_texto(r.activo_id);
      v_cuerpo := 'De ' || r.aseguradora || '. Valía hasta el ' || to_char(r.vigente_hasta, 'DD/MM/YYYY') || ': carga el nuevo en su ficha.';
    else
      select min(a) into v_dia from unnest(array[30, 15, 7]) a where a >= r.d;
      continue when v_dia is null;
      continue when exists (select 1 from public.activo_avisos x where x.poliza_id = r.id and x.tipo = 'POR_VENCER' and x.dias <= v_dia);
      insert into public.activo_avisos (poliza_id, tipo, dias, dia_revision) values (r.id, 'POR_VENCER', v_dia, v_hoy)
      on conflict do nothing;
      continue when not found;
      v_titulo := case r.tipo when 'SOAT' then 'SOAT' else 'Seguro' end || ' por vencer: ' || public.activo_en_texto(r.activo_id)
                  || ' · ' || case r.d when 0 then 'vence hoy' when 1 then 'vence mañana' else 'vence en ' || r.d || ' días' end;
      v_cuerpo := 'De ' || r.aseguradora || '. Vale hasta el ' || to_char(r.vigente_hasta, 'DD/MM/YYYY') || '.';
    end if;
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
    select u.id, left(v_titulo, 200), left(v_cuerpo, 500), '/activos/' || r.activo_id, 'activo_polizas', r.id, clock_timestamp()
      from public.usuarios u
     where u.activo
       and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'activos.vencimientos');
    get diagnostics v_cuentas = row_count;
    update public.activo_avisos x set avisados = v_cuentas
     where x.poliza_id = r.id and x.tipo = case when r.d < 0 then 'VENCIDO' else 'POR_VENCER' end
       and coalesce(x.dias, -1) = coalesce(case when r.d < 0 then null else v_dia end, -1);
    if r.d < 0 then v_vencidas := v_vencidas + 1; v_c_vencidas := v_c_vencidas + v_cuentas;
    else v_por_vencer := v_por_vencer + 1; v_c_por_vencer := v_c_por_vencer + v_cuentas; end if;
  end loop;

  return query values ('POR_VENCER', v_por_vencer, v_c_por_vencer), ('VENCIDO', v_vencidas, v_c_vencidas);
end;
$$;
comment on function public.revisar_activos(date) is
  'La revisión diaria del SOAT y el seguro de los activos en uso (7:00 a. m. de Lima, día laborable): avisa a Gerencia y Administración a los 30, 15 y 7 días del vencimiento de la póliza vigente y una vez al vencer, sin repetir. La corre pg_cron; cerrada a la gente.';
revoke all on function public.revisar_activos(date) from public, anon, authenticated;

-- pg_cron corre en UTC: las 12:05 UTC son las 7:05 en Lima, después de la de los trámites.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('revisar-activos', '5 12 * * *', 'select public.revisar_activos()');
  else
    raise notice 'Sin pg_cron en esta base: la revisión diaria de los activos no queda programada.';
  end if;
end $$;
