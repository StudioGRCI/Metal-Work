-- =============================================================================
-- LA ORDEN DE PAGO DE TRIBUTOS
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-22: «sobre las órdenes que voy a generar para el pago de
-- tributos, ¿cómo sería el proceso?». Hasta hoy el IGV del mes solo podía salir
-- con una OC del área, y esa pide un proveedor (SUNAT no lo es), un material, un
-- comprobante que SUNAT no da, suma el IGV encima y al final hay que marcarla
-- «Recibida». Y «Gastos del mes» reparte lo que se le anota entre las unidades:
-- un tributo ahí subiría el costo de cada carrocería, cuando el IGV no es costo
-- y EsSalud ya entra con la planilla. Lo que StudioGRCI eligió, y nace aquí:
--
--   * CONTABILIDAD EMITE la orden (OPT-0001-2027): qué tributo, qué mes declara,
--     cuánto, cuándo vence y la declaración. Sin proveedor, sin material y sin
--     IGV encima. La fecha de vencimiento la escribe Contabilidad, del
--     cronograma de SUNAT.
--   * GERENCIA LA APRUEBA o la rechaza con su motivo. La rechazada no se
--     corrige: Contabilidad emite otra en su lugar (`corrige_a`), o la anula.
--   * TESORERÍA LA PAGA entera, con el número de operación y la constancia, y el
--     egreso sale solo en la caja diaria (`PAGO_TRIBUTO`). El código de pago de
--     SUNAT (NPS) lo saca ella ese día, porque vence el día en que se genera: no
--     se guarda en la orden.
--   * SE VE QUÉ FALTA PAGAR: las tres áreas ven todas las órdenes y en qué van.
--     Nadie marca «Recibido».
--   * AVISA ANTES DE VENCER a quien le toca el paso: a los 5, 3 y 1 días, el
--     mismo día, y una vez al vencer.
--   * NO SUBE EL COSTO de ninguna unidad: no lleva código interno y ningún
--     costeo la lee.
--
-- Lo que se paga es lo que Gerencia aprobó, ni un sol más. Si se paga vencida y
-- SUNAT cobra intereses, o queda un saldo, o hay una rectificatoria, va otra
-- orden del mismo mes que lo dice en su nota y pasa también por Gerencia.
--
-- Las tablas se escriben solo por las funciones de abajo.
-- =============================================================================

-- 1. Los permisos ------------------------------------------------------------------------
-- Pagar no lleva permiso propio: es de quien paga y lleva la caja
-- (`tesoreria.registrar_pagos` y `tesoreria.caja`, hoy solo Tesorería).
insert into public.permisos (codigo, modulo, descripcion) values
  ('tributos.emitir', 'Contabilidad',
   'Emitir las órdenes de pago de tributos con su declaración, volver a emitir la que Gerencia rechazó y anularlas'),
  ('tributos.aprobar', 'Contabilidad',
   'Aprobar o rechazar las órdenes de pago de tributos antes de que Tesorería las pague')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, p.codigo from public.roles r cross join public.permisos p
 where (r.codigo = 'CONTABILIDAD' and p.codigo = 'tributos.emitir')
    or (r.codigo = 'GERENTE' and p.codigo = 'tributos.aprobar')
on conflict do nothing;

-- 2. La serie ------------------------------------------------------------------------------
insert into public.series_documentarias (tipo, serie, prefijo, correlativo_actual, longitud, formato)
select 'ORDEN_TRIBUTO', '001', 'OPT', 0, 4, 'OPT-{numero}-{anio}'
 where not exists (select 1 from public.series_documentarias where tipo = 'ORDEN_TRIBUTO' and serie = '001');

-- 3. La orden --------------------------------------------------------------------------------
create table if not exists public.ordenes_tributo (
  id                 uuid primary key default gen_random_uuid(),
  numero             text not null,
  tributo            text not null,
  -- Solo en «Otro tributo»: cuál es y a quién se le paga (el predial, SENATI).
  detalle            text,
  -- El primer día del mes que se declara; en la renta anual, el 1 de diciembre
  -- de su año.
  periodo            date not null,
  monto              numeric(14, 2) not null,
  vence              date not null,
  -- Lo que Gerencia tiene que saber: por qué hay otra orden del mismo mes.
  nota               text,
  declaracion_ruta   text not null,
  declaracion_mime   text not null,
  declaracion_tamano integer not null,
  -- La que Gerencia rechazó y esta reemplaza.
  corrige_a          uuid references public.ordenes_tributo(id) on delete restrict,
  estado             text not null default 'POR_APROBAR',
  motivo_rechazo     text,
  decidida_por       uuid references public.usuarios(id) on delete restrict,
  decidida_en        timestamptz,
  emitida_por        uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulada_por        uuid references public.usuarios(id) on delete restrict,
  anulada_en         timestamptz,
  motivo_anulacion   text,
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  constraint uq_orden_tributo_numero unique (numero),
  constraint uq_orden_tributo_declaracion unique (declaracion_ruta),
  constraint ck_orden_tributo_datos check (
    tributo in ('IGV', 'RENTA_MENSUAL', 'RENTA_CUARTA', 'RENTA_QUINTA', 'ESSALUD', 'ONP', 'RENTA_ANUAL', 'ITAN',
                'FRACCIONAMIENTO', 'OTRO')
    and (tributo = 'OTRO') = (detalle is not null)
    and char_length(coalesce(detalle, 'OTRO')) between 3 and 80
    and periodo = date_trunc('month', periodo)::date
    and (tributo <> 'RENTA_ANUAL' or extract(month from periodo) = 12)
    and monto > 0 and monto <= 9999999.99
    and char_length(coalesce(nota, '')) <= 300),
  constraint ck_orden_tributo_declaracion check (
    declaracion_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and declaracion_tamano between 1 and 10485760),
  constraint ck_orden_tributo_decision check (
    estado in ('POR_APROBAR', 'APROBADA', 'RECHAZADA')
    and (estado = 'POR_APROBAR') = (decidida_en is null) and (decidida_en is null) = (decidida_por is null)
    and (estado = 'RECHAZADA') = (motivo_rechazo is not null)
    and char_length(coalesce(motivo_rechazo, 'sin motivo')) between 10 and 500),
  constraint ck_orden_tributo_anulada check (
    (anulada_en is null and anulada_por is null and motivo_anulacion is null)
    or (anulada_en is not null and anulada_por is not null and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
);
comment on table public.ordenes_tributo is
  'La orden de pago de un tributo (OPT-0001-2027): la emite Contabilidad con su declaración, la aprueba Gerencia y la paga Tesorería. No se borra: se anula. No entra al costo de ninguna unidad. Migración 20261230201000.';
comment on column public.ordenes_tributo.periodo is
  'El primer día del mes que se declara; en la renta anual, el 1 de diciembre de su año.';
-- La que reemplaza a una rechazada es una sola mientras esté vigente. El
-- parcial no sirve a la llave (check 190): el pleno sí, y la revisión diaria y
-- la pantalla preguntan por él si la rechazada ya se volvió a emitir (b).
create unique index if not exists uq_orden_tributo_corrige on public.ordenes_tributo (corrige_a)
  where anulada_en is null;
create index if not exists ix_orden_tributo_corrige_a on public.ordenes_tributo (corrige_a);
-- Las llaves a `usuarios` no llevan índice: ni (a) ni (b) ni (c), una cuenta no
-- se borra y nadie filtra por ellas. Tampoco el tributo y su mes: son unas
-- cien filas al año.

-- 4. El pago de Tesorería ----------------------------------------------------------------------
create table if not exists public.ordenes_tributo_pagos (
  id                 uuid primary key default gen_random_uuid(),
  orden_id           uuid not null references public.ordenes_tributo(id) on delete restrict,
  fecha_pago         date not null,
  -- El de la orden cuando se pagó: el que aprobó Gerencia.
  monto              numeric(14, 2) not null,
  operacion          text not null,
  constancia_ruta    text not null,
  constancia_mime    text not null,
  constancia_tamano  integer not null,
  registrado_por     uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulado_por        uuid references public.usuarios(id) on delete restrict,
  anulado_en         timestamptz,
  motivo_anulacion   text,
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  constraint uq_orden_tributo_pago_constancia unique (constancia_ruta),
  constraint ck_orden_tributo_pago check (
    monto > 0
    and char_length(btrim(operacion)) between 1 and 60
    and constancia_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
    and constancia_tamano between 1 and 10485760),
  constraint ck_orden_tributo_pago_anulado check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
);
comment on table public.ordenes_tributo_pagos is
  'El pago de Tesorería de una orden de tributos, con su número de operación y su constancia. Uno vigente por orden. No se borra: se anula. Migración 20261230201000.';
-- Los pagos de una orden, también los anulados (b); sirve a la llave.
create index if not exists ix_orden_tributo_pagos_orden on public.ordenes_tributo_pagos (orden_id);
create unique index if not exists uq_orden_tributo_pago_vigente
  on public.ordenes_tributo_pagos (orden_id) where anulado_en is null;

-- 5. Los avisos de vencimiento que ya salieron ----------------------------------------------------
create table if not exists public.orden_tributo_avisos (
  id              uuid primary key default gen_random_uuid(),
  orden_id        uuid not null references public.ordenes_tributo(id) on delete restrict,
  -- 5, 3, 1 o 0 días antes; -1, ya vencida.
  dias            integer not null,
  dia_revision    date not null,
  avisados        integer not null default 0,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint ck_orden_tributo_aviso check (dias in (5, 3, 1, 0, -1)),
  constraint uq_orden_tributo_aviso unique (orden_id, dias)
);
comment on table public.orden_tributo_avisos is
  'Cada aviso de una orden de tributos por vencer (a 5, 3 y 1 días y el mismo día) o vencida que salió, para no repetirlo. Lo escribe solo la revisión diaria. Migración 20261230201000.';

-- 6. Quién ve qué ------------------------------------------------------------------------------------
-- Contabilidad, Gerencia y Tesorería ven todas y en qué van; los demás puestos,
-- ninguna. La caja de cada pago la ve solo quien lleva la caja.
create or replace function public.tributos_ve()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.es_admin() or public.tiene_permiso('tributos.emitir') or public.tiene_permiso('tributos.aprobar')
      or public.tiene_permiso('tesoreria.registrar_pagos');
$$;
revoke all on function public.tributos_ve() from public, anon;
grant execute on function public.tributos_ve() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['ordenes_tributo', 'ordenes_tributo_pagos', 'orden_tributo_avisos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    perform public.activar_timestamps(t);
    perform public.activar_registro_de_prueba(t);
    if t <> 'orden_tributo_avisos' then
      perform public.activar_auditoria(t);
      execute format('grant select on public.%I to authenticated', t);
      execute format('drop policy if exists %I on public.%I', 'ver_' || t, t);
      execute format('create policy %I on public.%I for select to authenticated using ((select public.tributos_ve()))', 'ver_' || t, t);
    end if;
  end loop;
  -- La auditoría copia la fila entera, con lo que la empresa paga a SUNAT: se
  -- lee con lo mismo que la tabla, no solo con `auditoria.ver`.
  drop policy if exists tributos_con_su_permiso on public.audit_log;
  create policy tributos_con_su_permiso on public.audit_log as restrictive for select to authenticated
    using (tabla not in ('ordenes_tributo', 'ordenes_tributo_pagos') or (select public.tributos_ve()));
end $$;

-- 7. Lo que no se borra ni se corrige por debajo ---------------------------------------------------------
create or replace function public.fn_orden_tributo_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  -- Lo que cambian la decisión de Gerencia y la anulación.
  v_cambian constant text[] := array['estado', 'motivo_rechazo', 'decidida_por', 'decidida_en',
                                     'anulada_por', 'anulada_en', 'motivo_anulacion', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Una orden de pago de tributos no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulada_en is not null then
    raise exception 'La orden % está anulada: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian) then
    raise exception 'Lo que dice la orden % no se corrige: anúlala con su motivo y emite otra.', old.numero
      using errcode = 'check_violation';
  end if;
  if old.estado <> 'POR_APROBAR'
     and (new.estado, new.motivo_rechazo, new.decidida_por, new.decidida_en)
         is distinct from (old.estado, old.motivo_rechazo, old.decidida_por, old.decidida_en) then
    raise exception 'Gerencia ya decidió la orden %: esa decisión no se cambia.', old.numero using errcode = 'check_violation';
  end if;
  if new.anulada_en is not null
     and exists (select 1 from public.ordenes_tributo_pagos p where p.orden_id = old.id and p.anulado_en is null) then
    raise exception 'Tesorería ya pagó la orden %: primero se anula ese pago, con su motivo, y después la orden.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_orden_tributo_guardia() from public, anon, authenticated;
create or replace trigger trg_orden_tributo_guardia
  before update or delete on public.ordenes_tributo
  for each row execute function public.fn_orden_tributo_guardia();

create or replace function public.fn_orden_tributo_pago_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_cambian constant text[] := array['anulado_por', 'anulado_en', 'motivo_anulacion', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'El pago de un tributo no se borra: se anula con su motivo.' using errcode = 'check_violation';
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
revoke all on function public.fn_orden_tributo_pago_guardia() from public, anon, authenticated;
create or replace trigger trg_orden_tributo_pago_guardia
  before update or delete on public.ordenes_tributo_pagos
  for each row execute function public.fn_orden_tributo_pago_guardia();

-- 8. Las declaraciones y las constancias en Storage ----------------------------------------------------------
-- Privado, hasta 10 MB, PDF o foto. Ruta {orden}/{archivo}: Contabilidad sube la
-- declaración antes de que la orden exista (la carpeta es el id con que se va a
-- emitir) y Tesorería la constancia, solo a una que Gerencia aprobó: si entretanto
-- Contabilidad la anuló, el motivo lo dice `tributos_pagar` y la constancia se
-- retira; rechazada aquí, la pantalla culpaba a un permiso. Lo ve quien lo subió y
-- quien ve la orden; uno suelto lo retira su dueño. «Qué fila lo nombra» se
-- pregunta con una función `security definer`: un `not exists` bajo RLS daría
-- por suelto el archivo de una fila que su dueño ya no ve.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tributos', 'tributos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.tributos_puede_subir(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_nombre ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'
     and (public.tiene_permiso('tributos.emitir')
          or (public.tiene_permiso('tesoreria.registrar_pagos')
              and exists (select 1 from public.ordenes_tributo o
                           where o.id::text = split_part(p_nombre, '/', 1)
                             and o.estado = 'APROBADA')));
$$;
revoke all on function public.tributos_puede_subir(text) from public, anon;
grant execute on function public.tributos_puede_subir(text) to authenticated;

create or replace function public.tributos_archivo_vinculado(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.ordenes_tributo o where o.declaracion_ruta = p_nombre)
      or exists (select 1 from public.ordenes_tributo_pagos p where p.constancia_ruta = p_nombre);
$$;
revoke all on function public.tributos_archivo_vinculado(text) from public, anon;
grant execute on function public.tributos_archivo_vinculado(text) to authenticated;

drop policy if exists tributos_subir on storage.objects;
create policy tributos_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'tributos' and owner_id = (select auth.uid())::text
  and public.tributos_puede_subir(objects.name));
drop policy if exists tributos_ver on storage.objects;
create policy tributos_ver on storage.objects for select to authenticated using (
  bucket_id = 'tributos'
  and (owner_id = (select auth.uid())::text
       or ((select public.tributos_ve()) and public.tributos_archivo_vinculado(objects.name))));
drop policy if exists tributos_quitar_suelto on storage.objects;
create policy tributos_quitar_suelto on storage.objects for delete to authenticated using (
  bucket_id = 'tributos' and owner_id = (select auth.uid())::text
  and not public.tributos_archivo_vinculado(objects.name));

-- 9. Ayudantes de las funciones ----------------------------------------------------------------------------
-- A dónde lleva cada aviso: la pantalla abre la pestaña en la que la orden está
-- hoy, no la de cuando salió el aviso.
create or replace function public.tributo_ruta(p_orden uuid)
returns text language sql stable set search_path to 'public' as $$
  select '/tributos?orden=' || p_orden || '#opt-' || p_orden;
$$;
revoke all on function public.tributo_ruta(uuid) from public, anon, authenticated;

-- El permiso, dicho como lo lee la gente. Sin el atajo del administrador: él ve
-- las órdenes, pero cada paso es de su área.
create or replace function public.tributos_exigir(p_permiso text)
returns uuid language plpgsql stable security definer set search_path to 'public' as $$
declare v_yo uuid := public.usuario_actual();
begin
  if v_yo is null or not public.es_usuario_activo() or not public.tiene_permiso(p_permiso) then
    raise exception '%', case p_permiso
      when 'tributos.emitir' then 'Las órdenes de pago de tributos las emite y las anula Contabilidad.'
      when 'tributos.aprobar' then 'Las órdenes de pago de tributos las aprueba o las rechaza Gerencia.'
      else 'Los tributos los paga Tesorería.' end
      using errcode = 'insufficient_privilege';
  end if;
  return v_yo;
end;
$$;
revoke all on function public.tributos_exigir(text) from public, anon, authenticated;

-- «IGV de diciembre 2026», «Renta anual 2026», «SENATI de noviembre 2026»: lo
-- que dicen el aviso, la caja y la pantalla (`src/lib/dominio/tributos.ts`
-- arma lo mismo).
create or replace function public.tributo_en_texto(p_tributo text, p_detalle text, p_periodo date)
returns text language sql immutable set search_path to 'public' as $$
  select case when p_tributo = 'RENTA_ANUAL' then 'Renta anual ' || extract(year from p_periodo)
    else case p_tributo
           when 'IGV' then 'IGV'
           when 'RENTA_MENSUAL' then 'Renta mensual'
           when 'RENTA_CUARTA' then 'Retención de renta de cuarta'
           when 'RENTA_QUINTA' then 'Retención de renta de quinta'
           when 'ESSALUD' then 'EsSalud'
           when 'ONP' then 'ONP'
           when 'ITAN' then 'ITAN'
           when 'FRACCIONAMIENTO' then 'Cuota de fraccionamiento'
           else p_detalle end
         || ' de '
         || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre',
                   'noviembre', 'diciembre'])[extract(month from p_periodo)::integer]
         || ' ' || extract(year from p_periodo) end;
$$;
revoke all on function public.tributo_en_texto(text, text, date) from public, anon, authenticated;

create or replace function public.tributo_soles(p_monto numeric)
returns text language sql immutable set search_path to 'public' as $$
  select 'S/ ' || to_char(p_monto, 'FM999G999G990D00');
$$;
revoke all on function public.tributo_soles(numeric) from public, anon, authenticated;

-- El archivo que esta persona subió para esa orden, y que ninguna fila nombra todavía.
create or replace function public.tributos_archivo(p_orden uuid, p_ruta text)
returns storage.objects language plpgsql stable set search_path to 'public' as $$
declare v_obj storage.objects%rowtype;
begin
  if p_ruta is null or p_ruta !~ ('^' || p_orden::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$') then
    raise exception 'Vuelve a adjuntar el archivo.' using errcode = 'check_violation';
  end if;
  select * into v_obj from storage.objects where bucket_id = 'tributos' and name = p_ruta;
  if not found or v_obj.owner_id is distinct from public.usuario_actual()::text
     or coalesce(v_obj.metadata->>'mimetype', '') not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_obj.metadata->>'size')::bigint, 0) not between 1 and 10485760 then
    raise exception 'El archivo no terminó de subir: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  if public.tributos_archivo_vinculado(p_ruta) then
    raise exception 'Ese archivo ya está adjunto a otro registro: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  return v_obj;
end;
$$;
revoke all on function public.tributos_archivo(uuid, text) from public, anon, authenticated;

-- 10. Contabilidad emite la orden -------------------------------------------------------------------------------
create or replace function public.tributos_emitir(
  p_id uuid, p_tributo text, p_detalle text, p_periodo date, p_monto numeric, p_vence date,
  p_nota text, p_ruta text, p_corrige uuid
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo      uuid := public.tributos_exigir('tributos.emitir');
  v_hoy     constant date := (now() at time zone 'America/Lima')::date;
  -- Las órdenes van en mayúsculas.
  v_detalle text := nullif(upper(regexp_replace(btrim(coalesce(p_detalle, '')), '\s+', ' ', 'g')), '');
  v_nota    text := nullif(upper(regexp_replace(btrim(coalesce(p_nota, '')), '\s+', ' ', 'g')), '');
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_corrige uuid := p_corrige;
  v_ya      public.ordenes_tributo%rowtype;
  v_vieja   public.ordenes_tributo%rowtype;
  v_choca   public.ordenes_tributo%rowtype;
  v_otra    public.ordenes_tributo%rowtype;
  v_obj     storage.objects%rowtype;
  v_numero  text;
  v_texto   text;
  -- Una cuota, el ITAN o un arbitrio se paga en su mes; lo que se declara, desde el siguiente.
  v_cuota   constant boolean := p_tributo in ('ITAN', 'FRACCIONAMIENTO', 'OTRO');
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la orden.' using errcode = 'check_violation';
  end if;
  if p_tributo is distinct from 'OTRO' then v_detalle := null; end if;
  if p_tributo = 'RENTA_ANUAL' then v_periodo := make_date(extract(year from p_periodo)::integer, 12, 1); end if;

  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- declaración, quién lo emitió y lo que dice; otro envío con el mismo id, no.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_ya from public.ordenes_tributo where id = p_id;
  if found then
    if v_ya.emitida_por is distinct from v_yo then
      raise exception 'Esa orden ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_ya.anulada_en is not null then
      raise exception 'La orden % se emitió y después se anuló: recarga la pantalla para ver cómo quedó.', v_ya.numero
        using errcode = 'check_violation';
    end if;
    if v_ya.declaracion_ruta = p_ruta and v_ya.tributo = p_tributo and v_ya.detalle is not distinct from v_detalle
       and v_ya.periodo = v_periodo and v_ya.monto = p_monto and v_ya.vence = p_vence
       and v_ya.nota is not distinct from v_nota and v_ya.corrige_a is not distinct from p_corrige then
      return p_id;
    end if;
    raise exception 'La orden % ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.', v_ya.numero
      using errcode = 'check_violation';
  end if;

  if p_tributo is null or p_tributo not in ('IGV', 'RENTA_MENSUAL', 'RENTA_CUARTA', 'RENTA_QUINTA', 'ESSALUD', 'ONP',
                                            'RENTA_ANUAL', 'ITAN', 'FRACCIONAMIENTO', 'OTRO') then
    raise exception 'Elige qué tributo se paga.' using errcode = 'check_violation';
  end if;
  if p_tributo = 'OTRO' and char_length(coalesce(v_detalle, '')) not between 3 and 80 then
    raise exception 'Escribe qué tributo es y a quién se le paga, en 3 a 80 caracteres.' using errcode = 'check_violation';
  end if;
  if v_periodo is null then
    raise exception 'Elige el mes que se declara.' using errcode = 'check_violation';
  end if;
  if p_tributo = 'RENTA_ANUAL' then
    if extract(year from v_periodo) > extract(year from v_hoy) then
      raise exception 'La renta anual se declara de un año que ya empezó: revisa el año.' using errcode = 'check_violation';
    end if;
  elsif v_cuota then
    -- La cuota de enero que vence el 2 se emite en diciembre.
    if v_periodo > (date_trunc('month', v_hoy) + interval '1 month')::date then
      raise exception 'El mes que se paga es, a lo más, el siguiente: revísalo.' using errcode = 'check_violation';
    end if;
  elsif v_periodo > date_trunc('month', v_hoy)::date then
    raise exception 'El mes que se declara todavía no empieza: revísalo.' using errcode = 'check_violation';
  end if;
  if v_periodo < (date_trunc('month', v_hoy) - interval '10 years')::date then
    raise exception 'El mes que se declara tiene más de diez años: revísalo.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 9999999.99 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe el monto a pagar, en soles y mayor que cero, como dice la declaración.' using errcode = 'check_violation';
  end if;
  if p_vence is null or p_vence > v_hoy + 366 then
    raise exception 'Pon el día en que vence el pago, dentro de un año a lo más.' using errcode = 'check_violation';
  end if;
  if v_cuota and p_vence < v_periodo then
    raise exception 'El pago vence en el mes que se paga o después: revisa el día.' using errcode = 'check_violation';
  end if;
  if not v_cuota and p_vence < (v_periodo + interval '1 month')::date then
    raise exception 'Lo que se declara vence después de que termina su mes: revisa el día.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_nota, '')) > 300 then
    raise exception 'La nota pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  v_texto := public.tributo_en_texto(p_tributo, v_detalle, v_periodo);

  -- Dos órdenes del mismo tributo y mes a la vez: la segunda espera a la primera.
  perform pg_advisory_xact_lock(hashtextextended('tributo:' || p_tributo || ':' || v_periodo || ':' || coalesce(v_detalle, ''), 0));

  -- La otra orden vigente del mismo tributo y mes, si la hay.
  select * into v_otra from public.ordenes_tributo o
   where o.tributo = p_tributo and o.periodo = v_periodo and o.detalle is not distinct from v_detalle
     and o.estado <> 'RECHAZADA' and o.anulada_en is null
   order by o.creado_en limit 1;

  -- La rechazada que esta reemplaza la dice Contabilidad; el sistema no la
  -- adivina: la orden de los intereses daría por emitida de nuevo a la principal,
  -- que nadie volvería a esperar. Sin decirlo y sin nota, si hay una rechazada
  -- de ese tributo y mes por volver a emitir, se le pregunta.
  if v_corrige is null and v_nota is null then
    select * into v_vieja from public.ordenes_tributo o
     where o.tributo = p_tributo and o.periodo = v_periodo and o.detalle is not distinct from v_detalle
       and o.estado = 'RECHAZADA' and o.anulada_en is null
       and not exists (select 1 from public.ordenes_tributo n where n.corrige_a = o.id and n.anulada_en is null)
     order by o.decidida_en desc limit 1;
    if found then
      raise exception 'Gerencia rechazó la orden % de %. Si esta la reemplaza, recarga la pantalla y usa «Volver a emitir» en ella; si es por otra parte (un saldo, los intereses, una rectificatoria), escríbelo en la nota.',
        v_vieja.numero, v_texto using errcode = 'check_violation';
    end if;
  end if;
  if v_corrige is not null then
    select * into v_vieja from public.ordenes_tributo where id = v_corrige for update;
    if not found or v_vieja.estado <> 'RECHAZADA' or v_vieja.anulada_en is not null then
      raise exception 'La orden que ibas a volver a emitir ya no está rechazada: recarga la pantalla para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    select * into v_choca from public.ordenes_tributo where corrige_a = v_corrige and anulada_en is null;
    if found then
      raise exception 'La orden % ya se volvió a emitir con el número %.', v_vieja.numero, v_choca.numero using errcode = 'check_violation';
    end if;
  end if;

  -- El mismo mes no se paga dos veces sin que alguien diga por qué.
  if v_nota is null and v_otra.id is not null then
    raise exception '% ya tiene la orden % por %. Si esta es por otra parte (un saldo, los intereses, una rectificatoria), escríbelo en la nota.',
      v_texto, v_otra.numero, public.tributo_soles(v_otra.monto) using errcode = 'check_violation';
  end if;

  v_obj := public.tributos_archivo(p_id, p_ruta);
  v_numero := public.siguiente_correlativo('ORDEN_TRIBUTO', '001', null);
  insert into public.ordenes_tributo (id, numero, tributo, detalle, periodo, monto, vence, nota,
                                      declaracion_ruta, declaracion_mime, declaracion_tamano, corrige_a, emitida_por)
  values (p_id, v_numero, p_tributo, v_detalle, v_periodo, p_monto, p_vence, v_nota,
          p_ruta, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_corrige, v_yo);

  perform public.notificar_a_permiso('tributos.aprobar', 'Tributo por aprobar: ' || v_numero,
    v_texto || ' por ' || public.tributo_soles(p_monto)
      || case when p_vence < v_hoy then ' · venció el ' else ' · vence el ' end || to_char(p_vence, 'DD/MM/YYYY')
      || case when v_corrige is not null then '. Reemplaza a la ' || v_vieja.numero || ', que rechazaste' else '' end
      || case when v_nota is not null then '. Nota: ' || v_nota else '' end
      || '. Tesorería lo paga cuando lo apruebes.',
    public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  return p_id;
end;
$$;
comment on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) is
  'Contabilidad emite la orden de pago de un tributo con su declaración. Toma su número de la serie OPT y avisa a Gerencia. Si reemplaza a una rechazada, la nombra.';
revoke all on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) from public, anon;
grant execute on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) to authenticated;

-- 11. Gerencia la aprueba o la rechaza -----------------------------------------------------------------------------
create or replace function public.tributos_decidir(p_id uuid, p_aprobar boolean, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.tributos_exigir('tributos.aprobar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_orden  public.ordenes_tributo%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_texto  text;
begin
  if p_aprobar is null then
    raise exception 'Elige si la apruebas o la rechazas.' using errcode = 'check_violation';
  end if;
  if not p_aprobar and char_length(coalesce(v_motivo, '')) not between 10 and 500 then
    raise exception 'Cuenta por qué la rechazas, en 10 a 500 caracteres: Contabilidad lo lee para emitirla bien.' using errcode = 'check_violation';
  end if;
  select * into v_orden from public.ordenes_tributo where id = p_id for update;
  if not found then raise exception 'Esa orden no existe.' using errcode = 'check_violation'; end if;
  if v_orden.anulada_en is not null then
    raise exception 'Contabilidad anuló la orden %: ya no se decide. Recarga la pantalla para ver cómo quedó.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado <> 'POR_APROBAR' then
    -- La misma decisión repetida (la respuesta se perdió) no cambia nada.
    if v_orden.decidida_por = v_yo
       and ((p_aprobar and v_orden.estado = 'APROBADA')
            or (not p_aprobar and v_orden.estado = 'RECHAZADA' and v_orden.motivo_rechazo = v_motivo)) then
      return p_id;
    end if;
    raise exception 'La orden % ya está %: recarga la pantalla para ver cómo quedó.', v_orden.numero,
      case v_orden.estado when 'APROBADA' then 'aprobada' else 'rechazada' end using errcode = 'check_violation';
  end if;
  update public.ordenes_tributo
     set estado = case when p_aprobar then 'APROBADA' else 'RECHAZADA' end,
         motivo_rechazo = case when p_aprobar then null else v_motivo end,
         decidida_por = v_yo, decidida_en = now()
   where id = p_id;

  v_texto := public.tributo_en_texto(v_orden.tributo, v_orden.detalle, v_orden.periodo);
  if p_aprobar then
    perform public.notificar_a_permiso('tesoreria.registrar_pagos', 'Tributo por pagar: ' || v_orden.numero,
      v_texto || ' por ' || public.tributo_soles(v_orden.monto)
        || case when v_orden.vence < v_hoy then ' · venció el ' else ' · vence el ' end || to_char(v_orden.vence, 'DD/MM/YYYY')
        || '. Gerencia lo aprobó.',
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
    perform public.notificar_a_permiso('tributos.emitir', 'Gerencia aprobó la orden ' || v_orden.numero,
      v_texto || ' · pasa a Tesorería para su pago.',
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  else
    perform public.notificar_a_permiso('tributos.emitir', 'Gerencia rechazó la orden ' || v_orden.numero,
      v_texto || ' · ' || v_motivo, public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  end if;
  return p_id;
end;
$$;
comment on function public.tributos_decidir(uuid, boolean, text) is
  'Gerencia aprueba o rechaza, con su motivo, la orden de pago de un tributo. La decisión no se cambia: la rechazada se vuelve a emitir.';
revoke all on function public.tributos_decidir(uuid, boolean, text) from public, anon;
grant execute on function public.tributos_decidir(uuid, boolean, text) to authenticated;

-- 12. Contabilidad la anula -------------------------------------------------------------------------------------------
create or replace function public.tributos_anular(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.tributos_exigir('tributos.emitir');
  v_orden  public.ordenes_tributo%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_texto  text;
begin
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_orden from public.ordenes_tributo where id = p_id for update;
  if not found then raise exception 'Esa orden no existe.' using errcode = 'check_violation'; end if;
  if v_orden.anulada_en is not null then
    -- La misma anulación repetida no cambia nada; otra dice que ya estaba.
    if v_orden.anulada_por = v_yo and v_orden.motivo_anulacion = v_motivo then return p_id; end if;
    raise exception 'La orden % ya está anulada: recarga la pantalla para ver cómo quedó.', v_orden.numero using errcode = 'check_violation';
  end if;
  update public.ordenes_tributo
     set anulada_por = v_yo, anulada_en = now(), motivo_anulacion = v_motivo
   where id = p_id;
  -- Quien la esperaba deja de esperarla.
  v_texto := public.tributo_en_texto(v_orden.tributo, v_orden.detalle, v_orden.periodo);
  if v_orden.estado = 'POR_APROBAR' then
    perform public.notificar_a_permiso('tributos.aprobar', 'Orden de tributos anulada: ' || v_orden.numero,
      v_texto || ' · ya no espera tu aprobación. Contabilidad: ' || v_motivo,
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  elsif v_orden.estado = 'APROBADA' then
    perform public.notificar_a_permiso('tesoreria.registrar_pagos', 'Orden de tributos anulada: ' || v_orden.numero,
      v_texto || ' · ya no se paga. Contabilidad: ' || v_motivo,
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  end if;
  return p_id;
end;
$$;
comment on function public.tributos_anular(uuid, text) is
  'Contabilidad anula una orden de pago de tributos con su motivo, si Tesorería no la pagó. Queda como evidencia.';
revoke all on function public.tributos_anular(uuid, text) from public, anon;
grant execute on function public.tributos_anular(uuid, text) to authenticated;

-- 13. La caja conoce el origen nuevo ------------------------------------------------------------------------------------
-- La lista de la 20261214200000, con uno más.
alter table public.movimientos_caja drop constraint if exists ck_movimiento_caja_origen;
alter table public.movimientos_caja add constraint ck_movimiento_caja_origen check (
  origen in ('MANUAL', 'TRANSFERENCIA', 'PAGO_ADQUISICION', 'PAGO_ORDEN_SERVICIO', 'PAGO_ORDEN_COMPRA',
             'PAGO_RECIBO_HONORARIOS', 'PAGO_PLANILLA_DIARIA', 'COBRO_FACTURA_VENTA', 'DEVOLUCION_ORDEN_COMPRA',
             'REEMBOLSO_NOTA_CREDITO', 'PAGO_PARTE_BOLETA', 'PAGO_RXH_PERSONAL', 'PAGO_TRIBUTO')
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

-- El egreso anotado a mano igual al pago de un tributo lo nombra bien.
select pg_temp.parchar('public.fn_caja_sin_contar_dos_veces()'::regprocedure, array[
  E'                         when ''PAGO_RXH_PERSONAL'' then ''pago del recibo por honorarios de una persona de la casa''\n',
  E'                         when ''PAGO_RXH_PERSONAL'' then ''pago del recibo por honorarios de una persona de la casa''\n'
  || E'                         when ''PAGO_TRIBUTO'' then ''pago de una orden de tributos''\n'
], array[1]);

-- 14. Tesorería paga la aprobada ------------------------------------------------------------------------------------------
create or replace function public.tributos_pagar(
  p_id uuid, p_orden_id uuid, p_fecha_pago date, p_operacion text, p_ruta text, p_caja uuid, p_monto_cuenta numeric
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo    uuid := public.tributos_exigir('tesoreria.registrar_pagos');
  v_hoy   constant date := (now() at time zone 'America/Lima')::date;
  v_orden public.ordenes_tributo%rowtype;
  v_ya    public.ordenes_tributo_pagos%rowtype;
  v_obj   storage.objects%rowtype;
  v_op    text := nullif(btrim(coalesce(p_operacion, '')), '');
  v_texto text;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  -- El mismo envío repetido se reconoce por su constancia, quién lo anotó, lo
  -- que dice y la cuenta de la que salió.
  select * into v_ya from public.ordenes_tributo_pagos where id = p_id;
  if found then
    if v_ya.registrado_por is distinct from v_yo then
      raise exception 'Ese pago ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    -- Si después se anuló, no se dice «registrado»: la orden está otra vez por pagar.
    if v_ya.anulado_en is not null then
      raise exception 'Este pago se registró y después se anuló: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    if v_ya.constancia_ruta = p_ruta and v_ya.orden_id = p_orden_id
       and v_ya.fecha_pago = p_fecha_pago and v_ya.operacion = v_op
       and not exists (
         select 1 from public.movimientos_caja m join public.cajas c on c.id = m.caja_id
          where m.origen = 'PAGO_TRIBUTO' and m.origen_id = p_id and m.tipo = 'EGRESO'
            and (m.caja_id is distinct from p_caja
                 or m.monto is distinct from case when c.moneda = 'PEN' then v_ya.monto else p_monto_cuenta end)) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  select * into v_orden from public.ordenes_tributo where id = p_orden_id for update;
  if not found then raise exception 'Esa orden no existe.' using errcode = 'check_violation'; end if;
  if v_orden.anulada_en is not null then
    raise exception 'Contabilidad anuló la orden %: no se paga. Recarga la pantalla para ver cómo quedó.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado = 'RECHAZADA' then
    raise exception 'Gerencia rechazó la orden %: no se paga.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado <> 'APROBADA' then
    raise exception 'La orden % se paga cuando Gerencia la apruebe.', v_orden.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ordenes_tributo_pagos where orden_id = p_orden_id and anulado_en is null) then
    raise exception 'La orden % ya está pagada. Si el pago salió mal, anúlalo y regístralo de nuevo.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy
     or p_fecha_pago < (v_orden.creado_en at time zone 'America/Lima')::date then
    raise exception 'Elige el día del pago: desde que se emitió la orden hasta hoy.' using errcode = 'check_violation';
  end if;
  if v_op is null or char_length(v_op) > 60 then
    raise exception 'Escribe el número de operación que sale en la constancia, en 60 caracteres a lo más.' using errcode = 'check_violation';
  end if;
  v_obj := public.tributos_archivo(p_orden_id, p_ruta);

  insert into public.ordenes_tributo_pagos (id, orden_id, fecha_pago, monto, operacion, constancia_ruta, constancia_mime,
                                            constancia_tamano, registrado_por)
  values (p_id, p_orden_id, p_fecha_pago, v_orden.monto, v_op, p_ruta, v_obj.metadata->>'mimetype',
          (v_obj.metadata->>'size')::integer, v_yo);

  v_texto := public.tributo_en_texto(v_orden.tributo, v_orden.detalle, v_orden.periodo);
  -- Sin código interno: el tributo no es costo de ninguna unidad.
  perform public.caja_mover_por_pago('PAGO_TRIBUTO', p_id, 'EGRESO', p_caja, p_fecha_pago, v_orden.monto, 'PEN',
    p_monto_cuenta, 'Pago de la orden ' || v_orden.numero || ' · ' || v_texto, null, v_op);

  perform public.notificar_a_permiso('tributos.emitir', 'Tributo pagado: ' || v_orden.numero,
    v_texto || ' por ' || public.tributo_soles(v_orden.monto) || ' · Tesorería adjuntó la constancia.',
    public.tributo_ruta(p_orden_id), 'ordenes_tributo', p_orden_id, v_yo);
  return p_id;
end;
$$;
comment on function public.tributos_pagar(uuid, uuid, date, text, text, uuid, numeric) is
  'Tesorería paga entera una orden de tributos aprobada, con su número de operación y su constancia; el egreso queda en la caja diaria (PAGO_TRIBUTO).';
revoke all on function public.tributos_pagar(uuid, uuid, date, text, text, uuid, numeric) from public, anon;
grant execute on function public.tributos_pagar(uuid, uuid, date, text, text, uuid, numeric) to authenticated;

create or replace function public.tributos_anular_pago(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.tributos_exigir('tesoreria.registrar_pagos');
  v_pago   public.ordenes_tributo_pagos%rowtype;
  v_orden  public.ordenes_tributo%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_pago from public.ordenes_tributo_pagos where id = p_id for update;
  if not found then raise exception 'Ese pago no existe.' using errcode = 'check_violation'; end if;
  if v_pago.anulado_en is not null then
    if v_pago.anulado_por = v_yo and v_pago.motivo_anulacion = v_motivo then return p_id; end if;
    raise exception 'Ese pago ya está anulado: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  perform public.caja_anular_por_pago('PAGO_TRIBUTO', p_id, v_motivo, 'pago');
  update public.ordenes_tributo_pagos
     set anulado_por = v_yo, anulado_en = now(), motivo_anulacion = v_motivo
   where id = p_id;
  select * into v_orden from public.ordenes_tributo where id = v_pago.orden_id;
  perform public.notificar_a_permiso('tributos.emitir', 'Pago anulado: ' || v_orden.numero,
    public.tributo_en_texto(v_orden.tributo, v_orden.detalle, v_orden.periodo)
      || ' · Tesorería anuló el pago: la orden vuelve a quedar por pagar. Motivo: ' || v_motivo,
    public.tributo_ruta(v_orden.id), 'ordenes_tributo', v_orden.id, v_yo);
  return p_id;
end;
$$;
comment on function public.tributos_anular_pago(uuid, text) is
  'Tesorería anula, con su motivo, el pago mal registrado de una orden de tributos y su egreso en la caja: la orden vuelve a quedar por pagar.';
revoke all on function public.tributos_anular_pago(uuid, text) from public, anon;
grant execute on function public.tributos_anular_pago(uuid, text) to authenticated;

-- 15. La revisión diaria de los vencimientos ----------------------------------------------------------------------------------
-- Con `d` días por delante, a los 5, 3 y 1, y el mismo día, avisa una vez (el
-- menor que ya se cumplió) a quien le toca el paso: la que espera aprobación, a
-- Gerencia; la aprobada, a Tesorería; la rechazada que nadie volvió a emitir, a
-- Contabilidad. Vencida, una vez más, y también a Contabilidad, que responde
-- por la declaración. Solo en día laborable, como la de los trámites y la de
-- los activos: SUNAT no pone vencimientos en feriado ni en domingo.
create or replace function public.revisar_tributos(p_hoy date default null)
returns table (tipo text, ordenes integer, cuentas integer)
language plpgsql security definer set search_path to 'public' as $$
declare
  v_hoy        constant date := coalesce(p_hoy, (now() at time zone 'America/Lima')::date);
  r            record;
  v_dia        integer;
  v_cuentas    integer;
  v_permisos   text[];
  v_titulo     text;
  v_cuerpo     text;
  v_por_vencer integer := 0; v_c_por_vencer integer := 0;
  v_vencidas   integer := 0; v_c_vencidas   integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('revisar_tributos'));
  if not public.es_laborable(v_hoy) then
    return query values ('POR_VENCER', 0, 0), ('VENCIDA', 0, 0);
    return;
  end if;

  for r in
    select o.id, o.numero, o.estado, o.monto, o.vence, o.vence - v_hoy as d,
           public.tributo_en_texto(o.tributo, o.detalle, o.periodo) as texto
      from public.ordenes_tributo o
     where o.anulada_en is null and o.vence - v_hoy <= 5
       and not exists (select 1 from public.ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null)
       and not exists (select 1 from public.ordenes_tributo n where n.corrige_a = o.id and n.anulada_en is null)
       and not exists (select 1 from public.pruebas_filas f where f.tabla = 'ordenes_tributo' and f.fila_id = o.id)
     order by o.vence, o.numero
  loop
    if r.d < 0 then
      v_dia := -1;
    else
      select min(a) into v_dia from unnest(array[5, 3, 1, 0]) a where a >= r.d;
      continue when exists (select 1 from public.orden_tributo_avisos x where x.orden_id = r.id and x.dias <= v_dia);
    end if;
    insert into public.orden_tributo_avisos (orden_id, dias, dia_revision) values (r.id, v_dia, v_hoy)
    on conflict do nothing;
    continue when not found;

    v_titulo := case when r.d < 0 then 'Venció sin pagarse: ' when r.d = 0 then 'Vence hoy: ' when r.d = 1 then 'Vence mañana: '
                     else 'Vence en ' || r.d || ' días: ' end || r.numero;
    v_cuerpo := r.texto || ' por ' || public.tributo_soles(r.monto) || ' · vence el ' || to_char(r.vence, 'DD/MM/YYYY') || '. '
      || case r.estado when 'POR_APROBAR' then 'Espera la aprobación de Gerencia.'
                       when 'APROBADA' then 'Está aprobada: falta que Tesorería la pague.'
                       else 'Gerencia la rechazó: falta que Contabilidad la vuelva a emitir.' end;
    if r.d < 0 then v_cuerpo := replace(v_cuerpo, ' · vence el ', ' · venció el '); end if;
    v_permisos := array[case r.estado when 'POR_APROBAR' then 'tributos.aprobar'
                                      when 'APROBADA' then 'tesoreria.registrar_pagos' else 'tributos.emitir' end];
    if r.d < 0 then v_permisos := v_permisos || 'tributos.emitir'::text; end if;

    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
    select u.id, left(v_titulo, 200), left(v_cuerpo, 500),
           public.tributo_ruta(r.id),
           'ordenes_tributo', r.id, clock_timestamp()
      from public.usuarios u
     where u.activo
       and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = any (v_permisos));
    get diagnostics v_cuentas = row_count;
    update public.orden_tributo_avisos x set avisados = v_cuentas where x.orden_id = r.id and x.dias = v_dia;
    if r.d < 0 then v_vencidas := v_vencidas + 1; v_c_vencidas := v_c_vencidas + v_cuentas;
    else v_por_vencer := v_por_vencer + 1; v_c_por_vencer := v_c_por_vencer + v_cuentas; end if;
  end loop;

  return query values ('POR_VENCER', v_por_vencer, v_c_por_vencer), ('VENCIDA', v_vencidas, v_c_vencidas);
end;
$$;
comment on function public.revisar_tributos(date) is
  'La revisión diaria de las órdenes de tributos sin pagar (7:10 a. m. de Lima, día laborable): avisa a los 5, 3 y 1 días, el mismo día y una vez al vencer a quien le toca el paso (Gerencia, Tesorería o Contabilidad), sin repetir. La corre pg_cron; cerrada a la gente.';
revoke all on function public.revisar_tributos(date) from public, anon, authenticated;

-- pg_cron corre en UTC: las 12:10 UTC son las 7:10 en Lima, después de la de los activos.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('revisar-tributos', '10 12 * * *', 'select public.revisar_tributos()');
  else
    raise notice 'Sin pg_cron en esta base: la revisión diaria de los tributos no queda programada.';
  end if;
end $$;
