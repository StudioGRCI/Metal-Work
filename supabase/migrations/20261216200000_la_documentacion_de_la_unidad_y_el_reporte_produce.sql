-- =============================================================================
-- LA DOCUMENTACIÓN DE LA UNIDAD Y EL REPORTE TRIMESTRAL DE PRODUCE
-- -----------------------------------------------------------------------------
-- Observaciones de Administración, entrega 9 (pedidos 39 a 41, «NOTAS DEL
-- SISTEMA», 2026-12-10). Administración lo pidió así:
--
--   «Cargar documentos obligatorios, certificados, Tarjeta y factura de MWP que
--   se vincula a esta unidad la cual emite contabilidad. Medidas de la unidad y
--   si ya cuenta con los documentos que entrega el cliente DUA- FACTURA del
--   chasis. Si hay alguna unidad que requiere modificación, un apartado también
--   indicando ello. Reporte según unidad, nombre de cliente, ruc DNI, tipo,
--   placa, VIN (17 dígitos no permitir menos que eso) o tipo montaje,
--   fabricación, modificación.»
--
--   «Un espacio que emita este reporte indicando REPORTE TRIMESTRAL PRODUCE con
--   un solo click opción para elegir unidades y también opción para descargar
--   por trimestre en EXCEL - PDF.»
--
-- Hasta hoy eso vivía en una hoja de Excel por unidad, «DATOS PARA
-- DOCUMENTACIÓN DE UNIDAD» (placa, plaqueta, tarjeta, certificados): cliente,
-- RUC, producto, largo, ancho, alto, color, peso bruto y neto, carga útil, VIN,
-- ejes y llantas. Aquí cada unidad tiene esa hoja una vez (`unidad_documentacion`),
-- con lo que además pide el formato de PRODUCE para la fabricación (tipo de
-- vehículo, categoría, carrocería, ruedas, fórmula rodante) y para el montaje
-- (marca y modelo de origen, años de fabricación y de modificación, fecha de
-- montaje), y sus documentos (`unidad_documentos`): el DUA y la factura del
-- chasis que entrega el cliente, el DNI y la vigencia de poder, el certificado
-- de montaje, la tarjeta de propiedad y la factura de Metal Work.
--
-- El VIN lleva 17 caracteres exactos (letras y números, sin I, O ni Q, como
-- la norma ISO 3779): con menos no se guarda. Puede quedar vacío mientras no
-- se asigna, y el reporte lo dice.
--
-- Quién: la hoja y sus documentos los lleva el Tramitador (`tramites.gestionar`);
-- la factura de Metal Work la sube Contabilidad (`contabilidad.facturar`), que
-- la emite, y la tarjeta de propiedad la puede subir cualquiera de los dos. Lo
-- consultan quienes ven todos los trámites (Gerencia y Administración) y
-- Contabilidad. Un documento no se borra: se retira con su motivo.
-- =============================================================================

-- 1. Quién ve la documentación ---------------------------------------------------------------------

create or replace function public.ve_documentacion_de_unidades()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(public.tramites_ve_todos() or (
    public.usuario_actual() is not null and public.es_usuario_activo() and public.tiene_permiso('contabilidad.facturar')), false);
$$;
revoke all on function public.ve_documentacion_de_unidades() from public, anon;
grant execute on function public.ve_documentacion_de_unidades() to authenticated;
comment on function public.ve_documentacion_de_unidades() is
  'Quien ve la documentación de las unidades: quien ve todos los trámites (Tramitador, Gerencia, Administración) y Contabilidad, que sube la factura de Metal Work.';

-- 2. La hoja de la unidad ----------------------------------------------------------------------------

create table if not exists public.unidad_documentacion (
  id                    uuid primary key default gen_random_uuid(),
  unidad_id             uuid not null unique references public.unidades(id) on delete restrict,
  actividad             text not null check (actividad in ('FABRICACION', 'MONTAJE', 'MODIFICACION')),
  fecha                 date not null,
  producto              text not null check (char_length(btrim(producto)) between 3 and 200),
  tipo_vehiculo         text check (tipo_vehiculo is null or char_length(btrim(tipo_vehiculo)) between 2 and 60),
  categoria             text check (categoria is null or categoria ~ '^[LMNO][0-9][A-Z]?$'),
  marca                 text check (marca is null or char_length(btrim(marca)) between 1 and 60),
  modelo                text check (modelo is null or char_length(btrim(modelo)) between 1 and 60),
  carroceria            text check (carroceria is null or char_length(btrim(carroceria)) between 2 and 80),
  color                 text check (color is null or char_length(btrim(color)) between 2 and 60),
  largo_m               numeric(5,2) check (largo_m is null or (largo_m > 0 and largo_m <= 30)),
  ancho_m               numeric(5,2) check (ancho_m is null or (ancho_m > 0 and ancho_m <= 5)),
  alto_m                numeric(5,2) check (alto_m is null or (alto_m > 0 and alto_m <= 6)),
  peso_bruto_kg         integer check (peso_bruto_kg is null or peso_bruto_kg between 1 and 200000),
  peso_neto_kg          integer check (peso_neto_kg is null or peso_neto_kg between 1 and 200000),
  carga_util_kg         integer generated always as (peso_bruto_kg - peso_neto_kg) stored,
  vin                   text check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  ejes                  smallint check (ejes is null or ejes between 1 and 12),
  ruedas                smallint check (ruedas is null or ruedas between 2 and 60),
  tipo_llanta           text check (tipo_llanta is null or char_length(btrim(tipo_llanta)) between 2 and 60),
  formula_rodante       text check (formula_rodante is null or char_length(btrim(formula_rodante)) between 2 and 60),
  marca_origen          text check (marca_origen is null or char_length(btrim(marca_origen)) between 1 and 60),
  modelo_origen         text check (modelo_origen is null or char_length(btrim(modelo_origen)) between 1 and 60),
  -- En el montaje y la modificación, el vehículo antes del trabajo: el bloque
  -- «antes» de la tabla II de PRODUCE. Lo de arriba es el vehículo después.
  tipo_origen           text check (tipo_origen is null or char_length(btrim(tipo_origen)) between 2 and 60),
  categoria_origen      text check (categoria_origen is null or categoria_origen ~ '^[LMNO][0-9][A-Z]?$'),
  ejes_origen           smallint check (ejes_origen is null or ejes_origen between 1 and 12),
  ruedas_origen         smallint check (ruedas_origen is null or ruedas_origen between 2 and 60),
  anio_fabricacion      smallint check (anio_fabricacion is null or anio_fabricacion between 1950 and 2100),
  anio_modificacion     smallint check (anio_modificacion is null or anio_modificacion between 1950 and 2100),
  requiere_modificacion boolean not null default false,
  modificacion_detalle  text,
  nota                  text check (nota is null or char_length(btrim(nota)) between 1 and 1000),
  registrado_por        uuid references public.usuarios(id) on delete restrict,
  actualizado_por       uuid references public.usuarios(id) on delete restrict,
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  constraint ck_documentacion_pesos check (peso_bruto_kg is null or peso_neto_kg is null or peso_bruto_kg >= peso_neto_kg),
  constraint ck_documentacion_modificacion check (
    (requiere_modificacion and char_length(btrim(coalesce(modificacion_detalle, ''))) between 5 and 500)
    or (not requiere_modificacion and modificacion_detalle is null)),
  constraint ck_documentacion_anios check (anio_fabricacion is null or anio_modificacion is null or anio_modificacion >= anio_fabricacion)
);
comment on table public.unidad_documentacion is
  'La hoja «Datos para documentación de unidad» (pedido 39 de Administración): una por unidad, con sus medidas, pesos, VIN de 17 caracteres y lo que pide el reporte trimestral de PRODUCE. La lleva el Tramitador con guardar_documentacion_unidad.';
comment on column public.unidad_documentacion.fecha is 'La fecha de fabricación o de montaje: decide en qué trimestre de PRODUCE entra.';
-- Idempotente: una base que ya tenía la tabla sin el vehículo de origen.
alter table public.unidad_documentacion
  add column if not exists tipo_origen text check (tipo_origen is null or char_length(btrim(tipo_origen)) between 2 and 60),
  add column if not exists categoria_origen text check (categoria_origen is null or categoria_origen ~ '^[LMNO][0-9][A-Z]?$'),
  add column if not exists ejes_origen smallint check (ejes_origen is null or ejes_origen between 1 and 12),
  add column if not exists ruedas_origen smallint check (ruedas_origen is null or ruedas_origen between 2 and 60);
comment on column public.unidad_documentacion.vin is 'En la fabricación, el VIN que asigna Metal Work; en el montaje y la modificación, el VIN de origen del chasis.';

alter table public.unidad_documentacion enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'unidad_documentacion' and policyname = 'ver_unidad_documentacion') then
    create policy ver_unidad_documentacion on public.unidad_documentacion
      for select to authenticated using ((select public.ve_documentacion_de_unidades()));
  end if;
end $$;
revoke all on public.unidad_documentacion from public, anon, authenticated;
grant select on public.unidad_documentacion to authenticated;

select public.activar_timestamps('unidad_documentacion');
select public.activar_auditoria('unidad_documentacion');
select public.activar_registro_de_prueba('unidad_documentacion');

-- 3. Los documentos de la unidad ----------------------------------------------------------------------

create table if not exists public.unidad_documentos (
  id             uuid primary key,
  unidad_id      uuid not null references public.unidades(id) on delete restrict,
  clase          text not null,
  descripcion    text,
  archivo_ruta   text not null unique,
  archivo_nombre text,
  archivo_mime   text not null,
  archivo_tamano integer not null check (archivo_tamano > 0),
  subido_por     uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  retirado_por   uuid references public.usuarios(id) on delete restrict,
  retirado_en    timestamptz,
  retiro_motivo  text,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_unidad_documento_datos check (
    clase in ('DUA', 'FACTURA_CHASIS', 'DNI_PODER', 'CERTIFICADO_MONTAJE', 'CERTIFICADO', 'TARJETA_PROPIEDAD', 'FACTURA_MWP', 'OTRO')
    and (descripcion is null or char_length(btrim(descripcion)) between 3 and 200)
    and (clase not in ('CERTIFICADO', 'OTRO') or descripcion is not null)
    and (archivo_nombre is null or char_length(archivo_nombre) between 1 and 200)),
  constraint ck_unidad_documento_retiro check (
    (retirado_en is null and retirado_por is null and retiro_motivo is null)
    or (retirado_en is not null and retirado_por is not null and char_length(btrim(coalesce(retiro_motivo, ''))) between 10 and 500))
);
-- Cumple la (b) de la skill `datos`: la ficha y la lista filtran los documentos por su unidad.
create index if not exists ix_unidad_documentos_unidad on public.unidad_documentos (unidad_id, creado_en desc);
comment on table public.unidad_documentos is
  'Los documentos de cada unidad (pedido 39 de Administración): lo que entrega el cliente (DUA, factura del chasis, DNI y vigencia de poder), los certificados, la tarjeta de propiedad y la factura de Metal Work. No se borran: se retiran con su motivo.';

alter table public.unidad_documentos enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'unidad_documentos' and policyname = 'ver_unidad_documentos') then
    create policy ver_unidad_documentos on public.unidad_documentos
      for select to authenticated using ((select public.ve_documentacion_de_unidades()));
  end if;
end $$;
revoke all on public.unidad_documentos from public, anon, authenticated;
grant select on public.unidad_documentos to authenticated;

select public.activar_timestamps('unidad_documentos');
select public.activar_auditoria('unidad_documentos');
select public.activar_registro_de_prueba('unidad_documentos');

-- Un documento no se borra ni se cambia: se retira, una vez, con su motivo.
create or replace function public.fn_unidad_documento_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_retiro constant text[] := array['retirado_por', 'retirado_en', 'retiro_motivo', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un documento de la unidad no se borra: se retira con su motivo.' using errcode = 'check_violation';
  end if;
  if old.retirado_en is not null then
    raise exception 'Ese documento ya está retirado: queda como evidencia.' using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - v_retiro) is distinct from (to_jsonb(old) - v_retiro) then
    raise exception 'Un documento de la unidad no se cambia: si está mal, se retira con su motivo y se sube de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_unidad_documento_guardia() from public, anon, authenticated;
create or replace trigger trg_unidad_documento_guardia
  before update or delete on public.unidad_documentos
  for each row execute function public.fn_unidad_documento_guardia();

-- Quién sube y retira cada clase: la factura de Metal Work, Contabilidad, que la
-- emite; la tarjeta, Contabilidad o el Tramitador; lo demás, el Tramitador.
create or replace function public.puede_llevar_documento_unidad(p_clase text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(public.usuario_actual() is not null and public.es_usuario_activo() and (
    public.es_admin()
    or (p_clase = 'FACTURA_MWP' and public.tiene_permiso('contabilidad.facturar'))
    or (p_clase = 'TARJETA_PROPIEDAD' and (public.tiene_permiso('contabilidad.facturar') or public.tiene_permiso('tramites.gestionar')))
    or (p_clase not in ('FACTURA_MWP', 'TARJETA_PROPIEDAD') and public.tiene_permiso('tramites.gestionar'))), false);
$$;
revoke all on function public.puede_llevar_documento_unidad(text) from public, anon;
grant execute on function public.puede_llevar_documento_unidad(text) to authenticated;
comment on function public.puede_llevar_documento_unidad(text) is
  'Si quien pregunta sube y retira esa clase de documento de la unidad: la factura de Metal Work, Contabilidad; la tarjeta de propiedad, Contabilidad o el Tramitador; lo demás, el Tramitador.';

-- 4. Los archivos en Storage ------------------------------------------------------------------------
-- Privado, hasta 20 MB, PDF o foto. Ruta {unidad}/{archivo}. Sube quien lleva
-- algún documento de la unidad; lo ve quien lo subió mientras está suelto y,
-- una vez anotado, quien ve la documentación. El suelto lo quita su dueño.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-unidad', 'documentos-unidad', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.documento_unidad_ruta_adjunta(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.unidad_documentos d where d.archivo_ruta = p_ruta);
$$;
revoke all on function public.documento_unidad_ruta_adjunta(text) from public, anon;
grant execute on function public.documento_unidad_ruta_adjunta(text) to authenticated;
comment on function public.documento_unidad_ruta_adjunta(text) is
  'Si un documento de una unidad nombra esa ruta del bucket documentos-unidad. Solo responde sí o no: la usan las políticas del bucket.';

-- El Tramitador no lee la tabla de unidades (no tiene clientes.ver): la
-- carpeta se mira con esta función, que solo dice si la unidad existe.
create or replace function public.documento_unidad_carpeta_valida(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.unidades u where u.id::text = split_part(p_ruta, '/', 1));
$$;
revoke all on function public.documento_unidad_carpeta_valida(text) from public, anon;
grant execute on function public.documento_unidad_carpeta_valida(text) to authenticated;
comment on function public.documento_unidad_carpeta_valida(text) is
  'Si la carpeta de esa ruta del bucket documentos-unidad es una unidad que existe. Solo responde sí o no: la usa la política de subida.';

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'documentos_unidad_subir') then
    create policy documentos_unidad_subir on storage.objects for insert to authenticated with check (
      bucket_id = 'documentos-unidad' and owner_id = (select auth.uid())::text
      and (select public.es_admin() or public.tiene_permiso('tramites.gestionar') or public.tiene_permiso('contabilidad.facturar'))
      and public.documento_unidad_carpeta_valida(objects.name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'documentos_unidad_ver') then
    create policy documentos_unidad_ver on storage.objects for select to authenticated using (
      bucket_id = 'documentos-unidad'
      and ((owner_id = (select auth.uid())::text and not public.documento_unidad_ruta_adjunta(objects.name))
           or exists (select 1 from public.unidad_documentos d where d.archivo_ruta = objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'documentos_unidad_quitar_suelto') then
    create policy documentos_unidad_quitar_suelto on storage.objects for delete to authenticated using (
      bucket_id = 'documentos-unidad' and owner_id = (select auth.uid())::text
      and not public.documento_unidad_ruta_adjunta(objects.name));
  end if;
end $$;

-- 5. Guardar la hoja ---------------------------------------------------------------------------------
-- Una por unidad: la primera vez se registra, después se corrige. Lo que llega
-- vacío queda vacío. El mismo envío dos veces deja lo mismo.

create or replace function public.texto_de_la_hoja(p jsonb, p_clave text)
returns text language sql immutable set search_path to 'public' as $$
  select nullif(btrim(regexp_replace(coalesce(p ->> p_clave, ''), '\s+', ' ', 'g')), '');
$$;
revoke all on function public.texto_de_la_hoja(jsonb, text) from public, anon, authenticated;

create or replace function public.guardar_documentacion_unidad(p_unidad uuid, p_datos jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo   uuid := public.usuario_actual();
  v_hoy  constant date := (now() at time zone 'America/Lima')::date;
  v_id   uuid;
  v_vin  text := upper(regexp_replace(coalesce(p_datos ->> 'vin', ''), '[\s-]', '', 'g'));
  v_act  text := upper(public.texto_de_la_hoja(p_datos, 'actividad'));
  v_cat  text := upper(public.texto_de_la_hoja(p_datos, 'categoria'));
  v_req  boolean := coalesce((p_datos ->> 'requiere_modificacion')::boolean, false);
  v_det  text := public.texto_de_la_hoja(p_datos, 'modificacion_detalle');
  v_fecha date;
  v_num  numeric;
  c      text;
  v_cat_o text := upper(public.texto_de_la_hoja(p_datos, 'categoria_origen'));
  v_t    text;
  v_n    numeric;
  -- Cada texto con su nombre, su mínimo y su máximo: el rechazo lo dice con palabras.
  v_textos constant text[][] := array[
    ['tipo_vehiculo', 'El tipo de vehículo', '2', '60'], ['tipo_origen', 'El tipo de vehículo de origen', '2', '60'],
    ['marca', 'La marca', '1', '60'], ['modelo', 'El modelo', '1', '60'], ['carroceria', 'La carrocería', '2', '80'],
    ['color', 'El color', '2', '60'], ['tipo_llanta', 'El tipo de llanta', '2', '60'], ['formula_rodante', 'La fórmula rodante', '2', '60'],
    ['marca_origen', 'La marca de origen', '1', '60'], ['modelo_origen', 'El modelo de origen', '1', '60'], ['nota', 'La nota', '1', '1000']];
  -- Cada número con su nombre y su rango, como lo dice el formulario.
  v_numeros constant text[][] := array[
    ['largo_m', 'El largo va de 0.01 a 30 m.', '0.01', '30'], ['ancho_m', 'El ancho va de 0.01 a 5 m.', '0.01', '5'],
    ['alto_m', 'El alto va de 0.01 a 6 m.', '0.01', '6'],
    ['peso_bruto_kg', 'El peso bruto va de 1 a 200,000 kg, en kilos enteros.', '1', '200000'],
    ['peso_neto_kg', 'El peso neto va de 1 a 200,000 kg, en kilos enteros.', '1', '200000'],
    ['ejes', 'Los ejes van de 1 a 12.', '1', '12'], ['ruedas', 'Las ruedas van de 2 a 60.', '2', '60'],
    ['ejes_origen', 'Los ejes de origen van de 1 a 12.', '1', '12'], ['ruedas_origen', 'Las ruedas de origen van de 2 a 60.', '2', '60'],
    ['anio_fabricacion', 'El año de fabricación va de 1950 a 2100.', '1950', '2100'],
    ['anio_modificacion', 'El año de modificación va de 1950 a 2100.', '1950', '2100']];
  i      integer;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('tramites.gestionar')) then
    raise exception 'No tienes permiso para llevar la documentación de las unidades.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.unidades where id = p_unidad) then
    raise exception 'Esa unidad no existe. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if v_act is null or v_act not in ('FABRICACION', 'MONTAJE', 'MODIFICACION') then
    raise exception 'Elige si la unidad es de fabricación, de montaje o de modificación.' using errcode = 'check_violation';
  end if;
  begin
    v_fecha := nullif(btrim(coalesce(p_datos ->> 'fecha', '')), '')::date;
  exception when others then
    raise exception 'Revisa la fecha de fabricación o de montaje.' using errcode = 'check_violation';
  end;
  if v_fecha is null then
    raise exception 'Pon la fecha de fabricación o de montaje: decide en qué trimestre de PRODUCE entra.' using errcode = 'check_violation';
  end if;
  if v_fecha > v_hoy + 366 or v_fecha < date '2000-01-01' then
    raise exception 'Revisa la fecha de fabricación o de montaje.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(public.texto_de_la_hoja(p_datos, 'producto'), '')) not between 3 and 200 then
    raise exception 'Escribe el producto, como va en la hoja: «01 REMOLQUE TOLVA VOLQUETE DE 24M3».' using errcode = 'check_violation';
  end if;
  if v_vin <> '' and v_vin !~ '^[A-HJ-NPR-Z0-9]{17}$' then
    if char_length(v_vin) <> 17 then
      raise exception 'El VIN lleva 17 caracteres exactos: el que escribiste tiene %.', char_length(v_vin) using errcode = 'check_violation';
    end if;
    raise exception 'El VIN lleva solo letras y números, sin I, O ni Q.' using errcode = 'check_violation';
  end if;
  if v_cat is not null and v_cat !~ '^[LMNO][0-9][A-Z]?$' then
    raise exception 'La categoría va como en la tarjeta: N3, O4, M2…' using errcode = 'check_violation';
  end if;
  if v_cat_o is not null and v_cat_o !~ '^[LMNO][0-9][A-Z]?$' then
    raise exception 'La categoría de origen va como en la tarjeta: N3, O4, M2…' using errcode = 'check_violation';
  end if;
  for i in 1 .. array_length(v_textos, 1) loop
    v_t := public.texto_de_la_hoja(p_datos, v_textos[i][1]);
    if v_t is not null and char_length(v_t) not between v_textos[i][3]::integer and v_textos[i][4]::integer then
      raise exception '% va de % a % caracteres.', v_textos[i][2], v_textos[i][3], v_textos[i][4] using errcode = 'check_violation';
    end if;
  end loop;
  if v_req and char_length(coalesce(v_det, '')) not between 5 and 500 then
    raise exception 'Cuenta qué modificación requiere la unidad, en 5 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  for i in 1 .. array_length(v_numeros, 1) loop
    c := v_numeros[i][1];
    if coalesce(p_datos ->> c, '') <> '' then
      begin
        v_num := (p_datos ->> c)::numeric;
      exception when others then
        raise exception '%', v_numeros[i][2] using errcode = 'check_violation';
      end;
      -- Las medidas se guardan con dos decimales; lo demás, entero.
      v_n := case when c like '%\_m' then round(v_num, 2) else v_num end;
      if v_n < v_numeros[i][3]::numeric or v_n > v_numeros[i][4]::numeric or (c not like '%\_m' and v_n <> trunc(v_n)) then
        raise exception '%', v_numeros[i][2] using errcode = 'check_violation';
      end if;
    end if;
  end loop;
  if coalesce(p_datos ->> 'anio_fabricacion', '') <> '' and coalesce(p_datos ->> 'anio_modificacion', '') <> ''
     and (p_datos ->> 'anio_modificacion')::numeric < (p_datos ->> 'anio_fabricacion')::numeric then
    raise exception 'El año de modificación no puede ser anterior al de fabricación.' using errcode = 'check_violation';
  end if;
  -- Vacíos llegan como '': sin nullif, la hoja sin pesos no se guardaba (segunda auditoría).
  if coalesce(nullif(p_datos ->> 'peso_bruto_kg', '')::numeric, 0) > 0
     and coalesce(nullif(p_datos ->> 'peso_neto_kg', '')::numeric, 0) > nullif(p_datos ->> 'peso_bruto_kg', '')::numeric then
    raise exception 'El peso neto no puede pasar al peso bruto: la carga útil es la diferencia.' using errcode = 'check_violation';
  end if;

  insert into public.unidad_documentacion as d (
    unidad_id, actividad, fecha, producto, tipo_vehiculo, categoria, marca, modelo, carroceria, color,
    largo_m, ancho_m, alto_m, peso_bruto_kg, peso_neto_kg, vin, ejes, ruedas, tipo_llanta, formula_rodante,
    marca_origen, modelo_origen, anio_fabricacion, anio_modificacion, requiere_modificacion, modificacion_detalle, nota,
    tipo_origen, categoria_origen, ejes_origen, ruedas_origen,
    registrado_por, actualizado_por)
  values (
    p_unidad, v_act, v_fecha, upper(public.texto_de_la_hoja(p_datos, 'producto')), upper(public.texto_de_la_hoja(p_datos, 'tipo_vehiculo')), v_cat,
    upper(public.texto_de_la_hoja(p_datos, 'marca')), upper(public.texto_de_la_hoja(p_datos, 'modelo')), upper(public.texto_de_la_hoja(p_datos, 'carroceria')),
    upper(public.texto_de_la_hoja(p_datos, 'color')),
    nullif(p_datos ->> 'largo_m', '')::numeric, nullif(p_datos ->> 'ancho_m', '')::numeric, nullif(p_datos ->> 'alto_m', '')::numeric,
    nullif(p_datos ->> 'peso_bruto_kg', '')::numeric, nullif(p_datos ->> 'peso_neto_kg', '')::numeric,
    nullif(v_vin, ''), nullif(p_datos ->> 'ejes', '')::numeric, nullif(p_datos ->> 'ruedas', '')::numeric,
    upper(public.texto_de_la_hoja(p_datos, 'tipo_llanta')), upper(public.texto_de_la_hoja(p_datos, 'formula_rodante')),
    upper(public.texto_de_la_hoja(p_datos, 'marca_origen')), upper(public.texto_de_la_hoja(p_datos, 'modelo_origen')),
    nullif(p_datos ->> 'anio_fabricacion', '')::numeric, nullif(p_datos ->> 'anio_modificacion', '')::numeric,
    v_req, case when v_req then v_det end, public.texto_de_la_hoja(p_datos, 'nota'),
    upper(public.texto_de_la_hoja(p_datos, 'tipo_origen')), v_cat_o,
    nullif(p_datos ->> 'ejes_origen', '')::numeric, nullif(p_datos ->> 'ruedas_origen', '')::numeric,
    v_yo, v_yo)
  on conflict (unidad_id) do update set
    actividad = excluded.actividad, fecha = excluded.fecha, producto = excluded.producto, tipo_vehiculo = excluded.tipo_vehiculo,
    categoria = excluded.categoria, marca = excluded.marca, modelo = excluded.modelo, carroceria = excluded.carroceria, color = excluded.color,
    largo_m = excluded.largo_m, ancho_m = excluded.ancho_m, alto_m = excluded.alto_m,
    peso_bruto_kg = excluded.peso_bruto_kg, peso_neto_kg = excluded.peso_neto_kg, vin = excluded.vin,
    ejes = excluded.ejes, ruedas = excluded.ruedas, tipo_llanta = excluded.tipo_llanta, formula_rodante = excluded.formula_rodante,
    marca_origen = excluded.marca_origen, modelo_origen = excluded.modelo_origen,
    anio_fabricacion = excluded.anio_fabricacion, anio_modificacion = excluded.anio_modificacion,
    requiere_modificacion = excluded.requiere_modificacion, modificacion_detalle = excluded.modificacion_detalle, nota = excluded.nota,
    tipo_origen = excluded.tipo_origen, categoria_origen = excluded.categoria_origen,
    ejes_origen = excluded.ejes_origen, ruedas_origen = excluded.ruedas_origen,
    actualizado_por = v_yo
  returning d.id into v_id;
  return v_id;
exception
  when check_violation then raise;
  when numeric_value_out_of_range or invalid_text_representation then
    raise exception 'Revisa los números de la hoja: alguno no es válido o es demasiado grande.' using errcode = 'check_violation';
end;
$$;
comment on function public.guardar_documentacion_unidad(uuid, jsonb) is
  'El Tramitador (tramites.gestionar) registra o corrige la hoja «Datos para documentación de unidad» de una unidad: medidas, pesos, VIN de 17 caracteres, actividad (fabricación, montaje o modificación) y lo que pide el reporte de PRODUCE.';
revoke all on function public.guardar_documentacion_unidad(uuid, jsonb) from public, anon;
grant execute on function public.guardar_documentacion_unidad(uuid, jsonb) to authenticated;

-- 6. Subir y retirar un documento ------------------------------------------------------------------------

create or replace function public.documento_unidad_subido(p_unidad uuid, p_ruta text)
returns storage.objects language plpgsql stable set search_path to 'public' as $$
declare v_obj storage.objects%rowtype;
begin
  if p_ruta is null or p_ruta !~ ('^' || p_unidad::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$') then
    raise exception 'Vuelve a adjuntar el archivo.' using errcode = 'check_violation';
  end if;
  select * into v_obj from storage.objects where bucket_id = 'documentos-unidad' and name = p_ruta;
  if not found or v_obj.owner_id is distinct from public.usuario_actual()::text
     or v_obj.metadata->>'mimetype' not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_obj.metadata->>'size')::bigint, 0) not between 1 and 20971520 then
    raise exception 'El archivo no terminó de subir: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  return v_obj;
end;
$$;
revoke all on function public.documento_unidad_subido(uuid, text) from public, anon, authenticated;

create or replace function public.adjuntar_documento_unidad(
  p_id uuid, p_unidad uuid, p_clase text, p_descripcion text, p_ruta text, p_nombre text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_desc   text := nullif(btrim(regexp_replace(coalesce(p_descripcion, ''), '\s+', ' ', 'g')), '');
  v_nombre text := nullif(left(btrim(coalesce(p_nombre, '')), 200), '');
  v_d      public.unidad_documentos%rowtype;
  v_obj    storage.objects%rowtype;
begin
  if v_yo is null or not public.es_usuario_activo() then
    raise exception 'No tienes permiso para subir documentos de la unidad.' using errcode = 'insufficient_privilege';
  end if;
  if p_clase is null or p_clase not in ('DUA', 'FACTURA_CHASIS', 'DNI_PODER', 'CERTIFICADO_MONTAJE', 'CERTIFICADO', 'TARJETA_PROPIEDAD', 'FACTURA_MWP', 'OTRO') then
    raise exception 'Elige qué documento es.' using errcode = 'check_violation';
  end if;
  if not public.puede_llevar_documento_unidad(p_clase) then
    raise exception '%', case p_clase
      when 'FACTURA_MWP' then 'La factura de Metal Work la sube Contabilidad, que la emite.'
      else 'Ese documento lo sube quien lleva los trámites.' end
      using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'Vuelve a abrir la ventana para subir el documento.' using errcode = 'check_violation';
  end if;
  select * into v_d from public.unidad_documentos where id = p_id;
  if found then
    if v_d.unidad_id = p_unidad and v_d.subido_por = v_yo and v_d.clase = p_clase then
      if v_d.archivo_ruta = p_ruta then return p_id; end if;
      raise exception 'Ese documento ya quedó en la unidad la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    raise exception 'Vuelve a abrir la ventana para subir el documento.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.unidades where id = p_unidad) then
    raise exception 'Esa unidad no existe. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if v_desc is not null and char_length(v_desc) not between 3 and 200 then
    raise exception 'Describe el documento en 3 a 200 caracteres.' using errcode = 'check_violation';
  end if;
  if p_clase in ('CERTIFICADO', 'OTRO') and v_desc is null then
    raise exception 'Cuenta qué documento es, en 3 a 200 caracteres.' using errcode = 'check_violation';
  end if;
  v_obj := public.documento_unidad_subido(p_unidad, p_ruta);
  if exists (select 1 from public.unidad_documentos where archivo_ruta = p_ruta) then
    raise exception 'Ese archivo ya está anotado: vuelve a adjuntarlo.' using errcode = 'check_violation';
  end if;
  insert into public.unidad_documentos (id, unidad_id, clase, descripcion, archivo_ruta, archivo_nombre, archivo_mime, archivo_tamano, subido_por)
  values (p_id, p_unidad, p_clase, v_desc, p_ruta, v_nombre, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo);
  return p_id;
end;
$$;
comment on function public.adjuntar_documento_unidad(uuid, uuid, text, text, text, text) is
  'Anota un documento ya subido al bucket documentos-unidad: el DUA, la factura del chasis, el DNI y la vigencia de poder, un certificado, la tarjeta de propiedad o la factura de Metal Work. Quién sube cada uno lo dice puede_llevar_documento_unidad. El mismo envío repetido devuelve el que ya entró.';
revoke all on function public.adjuntar_documento_unidad(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.adjuntar_documento_unidad(uuid, uuid, text, text, text, text) to authenticated;

create or replace function public.retirar_documento_unidad(p_documento uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_d      public.unidad_documentos%rowtype;
begin
  if v_yo is null or not public.es_usuario_activo() then
    raise exception 'No tienes permiso para retirar documentos de la unidad.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_d from public.unidad_documentos where id = p_documento for update;
  if not found then raise exception 'Ese documento no existe. Recarga la pantalla.' using errcode = 'check_violation'; end if;
  if not public.puede_llevar_documento_unidad(v_d.clase) then
    raise exception '%', case v_d.clase
      when 'FACTURA_MWP' then 'La factura de Metal Work la retira Contabilidad, que la emite.'
      else 'Ese documento lo retira quien lleva los trámites.' end
      using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué se retira, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  if v_d.retirado_en is not null then
    if v_d.retirado_por = v_yo and v_d.retiro_motivo = v_motivo then return p_documento; end if;
    raise exception 'Ese documento ya estaba retirado. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  update public.unidad_documentos set retiro_motivo = v_motivo, retirado_por = v_yo, retirado_en = now() where id = p_documento;
  return p_documento;
end;
$$;
comment on function public.retirar_documento_unidad(uuid, text) is
  'Retira un documento de la unidad subido por error, con su motivo: no se borra. Lo retira quien sube esa clase (puede_llevar_documento_unidad).';
revoke all on function public.retirar_documento_unidad(uuid, text) from public, anon;
grant execute on function public.retirar_documento_unidad(uuid, text) to authenticated;

-- 7. Lo que se lee: la hoja con su unidad, su cliente y sus documentos -------------------------------
-- Quien lleva los trámites no lee la tabla de clientes: la función le trae el
-- nombre y el RUC o DNI, como `tramites_visibles`. Con p_unidad, esa unidad
-- aunque todavía no tenga hoja (la ficha la ofrece para registrarla).

create or replace function public.documentacion_de_unidades(p_unidad uuid default null)
returns table (
  unidad_id uuid, placa text, codigo_interno text, numero_chasis text, unidad_marca text, unidad_modelo text, unidad_anio integer,
  unidad_color text, carroceria_catalogo text, tipo_vehiculo_unidad text,
  cliente_id uuid, cliente text, tipo_documento text, documento text,
  hoja_id uuid, actividad text, fecha date, producto text, tipo_vehiculo text, categoria text, marca text, modelo text, carroceria text, color text,
  largo_m numeric, ancho_m numeric, alto_m numeric, peso_bruto_kg integer, peso_neto_kg integer, carga_util_kg integer, vin text,
  ejes smallint, ruedas smallint, tipo_llanta text, formula_rodante text, marca_origen text, modelo_origen text,
  anio_fabricacion smallint, anio_modificacion smallint, requiere_modificacion boolean, modificacion_detalle text, nota text,
  tipo_origen text, categoria_origen text, ejes_origen smallint, ruedas_origen smallint,
  documentos text[], facturas_mwp text, registrado_en timestamptz, actualizado_en timestamptz, actualizo text
)
language plpgsql stable security definer rows 200 set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not public.ve_documentacion_de_unidades() then
    raise exception 'No tienes permiso para ver la documentación de las unidades.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select u.id, u.placa::text, u.codigo_interno::text, u.numero_chasis::text, u.marca::text, u.modelo::text, u.anio,
           u.color::text, tc.nombre::text, u.tipo_vehiculo::text,
           c.id, c.razon_social::text, c.tipo_documento::text, c.numero_documento::text,
           d.id, d.actividad, d.fecha, d.producto, d.tipo_vehiculo, d.categoria, d.marca, d.modelo, d.carroceria, d.color,
           d.largo_m, d.ancho_m, d.alto_m, d.peso_bruto_kg, d.peso_neto_kg, d.carga_util_kg, d.vin,
           d.ejes, d.ruedas, d.tipo_llanta, d.formula_rodante, d.marca_origen, d.modelo_origen,
           d.anio_fabricacion, d.anio_modificacion, coalesce(d.requiere_modificacion, false), d.modificacion_detalle, d.nota,
           d.tipo_origen, d.categoria_origen, d.ejes_origen, d.ruedas_origen,
           coalesce((select array_agg(distinct x.clase order by x.clase) from public.unidad_documentos x
                      where x.unidad_id = u.id and x.retirado_en is null), array[]::text[]),
           -- La factura de Metal Work que Contabilidad ya registró en Facturación
           -- para esta unidad (por su OT vigente y su parte de la cotización):
           -- cuenta como presente sin volver a subir el PDF.
           (select string_agg(distinct f.numero, ', ' order by f.numero)
              from public.ordenes_trabajo o
              join public.facturas_venta f on f.cotizacion_pdf_id = o.cotizacion_pdf_id and f.anulada_en is null
              -- La OT de antes de la 20261126760000 no tiene número de unidad: es la 1.
              join public.facturas_venta_unidades p on p.factura_id = f.id and p.numero_de_unidad = coalesce(o.numero_de_unidad, 1)
             where o.unidad_id = u.id and o.estado <> 'ANULADA'),
           d.creado_en, d.actualizado_en,
           (select coalesce(nullif(btrim(concat_ws(' ', us.nombres, us.apellidos)), ''), 'Otra cuenta') from public.usuarios us where us.id = d.actualizado_por)
      from public.unidades u
      left join public.unidad_documentacion d on d.unidad_id = u.id
      left join public.clientes c on c.id = u.cliente_id
      left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
     -- La lista: las unidades con hoja y las que ya tienen documentos sin hoja
     -- (Contabilidad pudo subir la factura antes que el Tramitador la hoja).
     where (p_unidad is null and (d.id is not null
              or exists (select 1 from public.unidad_documentos x where x.unidad_id = u.id and x.retirado_en is null)))
        or u.id = p_unidad
     order by d.fecha desc nulls last, u.id;
end;
$$;
comment on function public.documentacion_de_unidades(uuid) is
  'Las hojas de documentación de las unidades (y las unidades con documentos sin hoja) con su unidad, su cliente (razón social y RUC o DNI), las clases de documentos vigentes y el número de la factura de Metal Work registrada en Facturación. Con p_unidad, esa unidad aunque no tenga hoja. La lee quien ve la documentación (ve_documentacion_de_unidades).';
revoke all on function public.documentacion_de_unidades(uuid) from public, anon;
grant execute on function public.documentacion_de_unidades(uuid) to authenticated;

-- 8. Las unidades para elegir --------------------------------------------------------------------------
-- Para abrir la hoja de una unidad que todavía no la tiene: el Tramitador, que
-- la registra, y Contabilidad, que sube la factura de Metal Work aunque la hoja
-- no esté. Solo lo que hace falta para reconocerla.

create or replace function public.documentacion_unidades_para_elegir()
returns table (id uuid, placa text, codigo_interno text, carroceria text, cliente text, tiene_hoja boolean)
language plpgsql stable security definer set search_path to 'public' rows 200 as $$
#variable_conflict use_column
begin
  if public.usuario_actual() is null or not public.es_usuario_activo()
     or not (public.es_admin() or public.tiene_permiso('tramites.gestionar') or public.tiene_permiso('contabilidad.facturar')) then
    raise exception 'No tienes permiso para registrar la documentación de las unidades.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select u.id, u.placa::text, u.codigo_interno::text, tc.nombre::text, c.razon_social::text,
           exists (select 1 from public.unidad_documentacion d where d.unidad_id = u.id)
      from public.unidades u
      left join public.clientes c on c.id = u.cliente_id
      left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
     where u.activo
     order by c.razon_social nulls last, u.placa nulls last, u.codigo_interno nulls last;
end;
$$;
comment on function public.documentacion_unidades_para_elegir() is
  'Las unidades activas con su cliente y si ya tienen hoja de documentación, para abrir la de una. Exige tramites.gestionar o contabilidad.facturar.';
revoke all on function public.documentacion_unidades_para_elegir() from public, anon;
grant execute on function public.documentacion_unidades_para_elegir() to authenticated;

-- 9. Los documentos de una unidad, con quién los subió y quién los retiró --------------------------------
-- El Tramitador no lee la tabla de usuarios: el nombre lo trae la función.

create or replace function public.documentos_de_la_unidad(p_unidad uuid)
returns table (
  id uuid, clase text, descripcion text, archivo_nombre text, archivo_mime text, archivo_tamano integer,
  subido_en timestamptz, subido_por uuid, subio text, retirado_en timestamptz, retiro_motivo text, retiro text
)
language plpgsql stable security definer rows 20 set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not public.ve_documentacion_de_unidades() then
    raise exception 'No tienes permiso para ver la documentación de las unidades.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select d.id, d.clase, d.descripcion, d.archivo_nombre, d.archivo_mime, d.archivo_tamano,
           d.creado_en, d.subido_por,
           (select coalesce(nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''), 'Otra cuenta') from public.usuarios u where u.id = d.subido_por),
           d.retirado_en, d.retiro_motivo,
           (select coalesce(nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''), 'Otra cuenta') from public.usuarios u where u.id = d.retirado_por)
      from public.unidad_documentos d
     where d.unidad_id = p_unidad
     order by d.retirado_en is not null, d.creado_en desc;
end;
$$;
comment on function public.documentos_de_la_unidad(uuid) is
  'Los documentos de una unidad, vigentes primero, con el nombre de quien los subió y de quien los retiró. La lee quien ve la documentación.';
revoke all on function public.documentos_de_la_unidad(uuid) from public, anon;
grant execute on function public.documentos_de_la_unidad(uuid) to authenticated;
