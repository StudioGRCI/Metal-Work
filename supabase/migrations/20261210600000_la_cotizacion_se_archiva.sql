-- =============================================================================
-- LA COTIZACIÓN SE ARCHIVA, Y LA LISTA DICE QUÉ ESTÁ EN PRODUCCIÓN Y QUÉ FALTA COBRAR
-- -----------------------------------------------------------------------------
-- Administración lo pidió en sus «Notas del sistema» (StudioGRCI, 2026-12-10,
-- plan «Observaciones de Administración», entrega 1, con las recomendaciones):
--   «Opción para dar de baja una cotización (archivar) y ya no me aparezca en
--   pendiente. El buscador necesito que se pueda buscar cuántas unidades están
--   en producción, cuántas hay pendiente de pago, que jale la información del
--   área de tesorería y contabilidad.»
--
-- Archivar no es anular. La cotización que el cliente no llegó a comprar se
-- queda tal cual —su número, su archivo, su estado y quién la revisó—, con
-- quién la archivó, cuándo y por qué, y sale de lo pendiente: la lista de
-- vigentes, «Aprobadas que esperan OT», «Por completar» de las OT y los globos
-- del menú. Se puede desarchivar, y vuelve a donde estaba. Un documento
-- numerado no se borra nunca; tampoco se toca por debajo: mientras está
-- archivada no se revisa, no se corrige, no se anula, no se le carga una OT ni
-- se le registra una factura, no se le cambia el cliente, la carrocería, la
-- moneda ni la observación, y no se quita. La archiva quien la registró, o
-- Administración, que es quien la tenía pendiente; la desarchiva Gerencia, que
-- la ve en «Archivadas», o Administración (decisión D3 del plan). Ventas no
-- desarchiva: lo que Administración archivó no vuelve a la lista sin ella.
--
-- No se archiva una venta en marcha: con una OT vigente o una factura vigente
-- la base lo rechaza y dice cuál.
--
-- Lo de producción y cobro lo da `situacion_de_cotizaciones`, una lectura:
--   * en producción: sus OT vigentes, ya fuera del borrador, que todavía no se entregan (ni ENTREGADA ni
--     FACTURADA, ni con la salida confirmada en portería);
--   * entregadas: las demás OT vigentes;
--   * el cobro, de las facturas de venta que registró Contabilidad y los cobros
--     que registró Tesorería: «sin factura», «por cobrar» o «cobrada». Se
--     compara con el total de la venta (con IGV, como lo cuenta Facturación):
--     la venta facturada a medias sigue «por cobrar» aunque su adelanto ya se
--     haya cobrado, y lo que falta cobrar suma lo que falta facturar. El cobro
--     (estado, facturas y montos) lo ven quienes ya leen los cobros
--     (Contabilidad, Tesorería, Gerencia) y Administración, que lo pidió; Ventas
--     ve la producción, no el cobro.
--
-- La archivada sale también de Facturación de Contabilidad y de «Por cobrar» de
-- Tesorería (`cotizaciones_para_facturar`): no tiene factura vigente, así que
-- ahí solo esperaba una factura que ya no va a llegar.
--
-- EL PERMISO QUE EXIGE LA ACCIÓN Y EL QUE ACEPTA LA POLÍTICA CALZAN: archivar y
-- desarchivar van por funciones `security definer` que exigen lo mismo que el
-- disparador, y el disparador juzga también el UPDATE directo de quien la
-- registró y de Gerencia (la política `editar_cotizaciones_pdf` les deja
-- escribir la fila).
--
-- Índice de `archivada_por`: ninguno. No cumple (a), (b) ni (c): la aplicación
-- no filtra por quién archivó y un usuario no se borra (se da de baja).
-- =============================================================================

-- 0. La guarda de la huella -----------------------------------------------------
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.pendientes_de_las_ot()');
  if huella is null then
    raise exception 'Falta la función pendientes_de_las_ot(): esta base no tiene las migraciones anteriores.';
  end if;
  if not (huella = any (array['26509c90eb1a17e298aab58d5fa726bb', '8c4191ed4b25f0c1351a4d9b3bb40617'])) then
    raise exception 'La función pendientes_de_las_ot() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_cotizacion_pdf_revision()');
  if huella is null or not (huella = any (array['a8ea60fee259840da5f8f43388bcd3e6', '387b24101ea37772775affc21c9e74c2'])) then
    raise exception 'La función fn_cotizacion_pdf_revision() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.cotizaciones_para_facturar()');
  if huella is null or not (huella = any (array['68e15622e7b6a37c98a9a9e840edfb10', '324b09d17d3f2e40ccc21a7924fd5791'])) then
    raise exception 'La función cotizaciones_para_facturar() no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. Quién la archivó, cuándo y por qué -----------------------------------------
alter table public.cotizaciones_pdf add column if not exists archivada_en timestamptz;
alter table public.cotizaciones_pdf add column if not exists archivada_por uuid references public.usuarios(id) on delete restrict;
alter table public.cotizaciones_pdf add column if not exists motivo_archivo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_cotizacion_pdf_archivo'
                    and conrelid = 'public.cotizaciones_pdf'::regclass) then
    alter table public.cotizaciones_pdf add constraint ck_cotizacion_pdf_archivo check (
      (archivada_en is null and archivada_por is null and motivo_archivo is null)
      or (archivada_en is not null and archivada_por is not null
          and char_length(btrim(coalesce(motivo_archivo, ''))) between 10 and 500));
  end if;
end $$;

comment on column public.cotizaciones_pdf.archivada_en is
  'Cuándo se archivó: el cliente no la compró y ya no está pendiente. Vacía si está a la vista. La sella el disparador (migración 20261210600000).';
comment on column public.cotizaciones_pdf.archivada_por is 'Quién la archivó. Lo sella el disparador.';
comment on column public.cotizaciones_pdf.motivo_archivo is 'Por qué se archivó, en al menos 10 caracteres.';

-- 2. El disparador que juzga el archivo -----------------------------------------
create or replace function public.fn_cotizacion_pdf_archivo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ot      text;
  v_cuantas integer;
  v_factura text;
begin
  -- Sin tocar el archivo: si está archivada, no cambia lo que la revisa, la
  -- corrige o la anula, ni lo que dice de la venta.
  if new.archivada_en is not distinct from old.archivada_en
     and new.archivada_por is not distinct from old.archivada_por
     and new.motivo_archivo is not distinct from old.motivo_archivo then
    if old.archivada_en is not null
       and (new.estado is distinct from old.estado
            or new.version is distinct from old.version
            or new.ruta_storage is distinct from old.ruta_storage
            or new.monto_venta is distinct from old.monto_venta
            or new.cantidad_unidades is distinct from old.cantidad_unidades
            or new.observacion is distinct from old.observacion
            or new.cliente_id is distinct from old.cliente_id
            or new.tipo_carroceria_id is distinct from old.tipo_carroceria_id
            or new.moneda is distinct from old.moneda) then
      raise exception 'La cotización % está archivada: desarchívala antes de revisarla, corregirla o anularla.', old.numero
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  -- Archivar: quien la registró o Administración. Desarchivar: Gerencia o
  -- Administración (D3). Ventas no devuelve a la lista lo que otro archivó.
  if old.archivada_en is null then
    if not (public.es_admin()
            or public.tiene_permiso('ordenes.crear')
            or (public.tiene_permiso('cotizaciones.crear') and old.registrado_por = public.usuario_actual())) then
      raise exception 'La cotización % la archiva quien la registró o Administración.', old.numero
        using errcode = 'insufficient_privilege';
    end if;
  elsif not (public.es_admin()
             or public.tiene_permiso('cotizaciones.revisar')
             or public.tiene_permiso('ordenes.crear')) then
    raise exception 'La cotización % la desarchiva Gerencia o Administración.', old.numero
      using errcode = 'insufficient_privilege';
  end if;

  -- Con el archivo, nada más: así se sabe qué hizo cada paso.
  if new.estado is distinct from old.estado
     or new.version is distinct from old.version
     or new.ruta_storage is distinct from old.ruta_storage
     or new.monto_venta is distinct from old.monto_venta
     or new.cantidad_unidades is distinct from old.cantidad_unidades
     or new.observacion is distinct from old.observacion
     or new.cliente_id is distinct from old.cliente_id
     or new.tipo_carroceria_id is distinct from old.tipo_carroceria_id
     or new.moneda is distinct from old.moneda then
    raise exception 'Archivar la cotización % no cambia nada más de ella: hazlo en dos pasos.', old.numero
      using errcode = 'check_violation';
  end if;

  if old.archivada_en is null then
    -- Archivar.
    if new.archivada_en is null and new.archivada_por is null and new.motivo_archivo is null then
      return new;
    end if;
    if old.estado = 'ANULADA' then
      raise exception 'La cotización % está anulada: ya no está pendiente y no se archiva.', old.numero
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(coalesce(new.motivo_archivo, ''))) < 10 then
      raise exception 'Cuenta por qué se archiva la cotización %, en al menos 10 caracteres.', old.numero
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(new.motivo_archivo)) > 500 then
      raise exception 'El motivo para archivar la cotización % no pasa de 500 caracteres.', old.numero
        using errcode = 'check_violation';
    end if;
    select string_agg(o.numero, ', ' order by coalesce(o.numero_de_unidad, 1)), count(*)::integer
      into v_ot, v_cuantas
      from public.ordenes_trabajo o
     where o.cotizacion_pdf_id = old.id and o.estado <> 'ANULADA';
    if v_ot is not null then
      if v_cuantas = 1 then
        raise exception 'La cotización % tiene la OT % vigente: una venta en marcha no se archiva. Si no va, anula primero esa OT.', old.numero, v_ot
          using errcode = 'check_violation';
      end if;
      raise exception 'La cotización % tiene las OT % vigentes: una venta en marcha no se archiva. Si no va, anula primero esas OT.', old.numero, v_ot
        using errcode = 'check_violation';
    end if;
    -- Sin el número de la factura: Ventas no lee las facturas.
    select count(*)::text into v_factura
      from public.facturas_venta f
     where f.cotizacion_pdf_id = old.id and f.anulada_en is null
    having count(*) > 0;
    if v_factura is not null then
      raise exception 'La cotización % ya se facturó: una venta facturada no se archiva.', old.numero
        using errcode = 'check_violation';
    end if;
    new.archivada_en := now();
    new.archivada_por := public.usuario_actual();
    new.motivo_archivo := btrim(new.motivo_archivo);
    if new.archivada_por is null then
      raise exception 'No se sabe quién archiva la cotización %: entra con tu cuenta.', old.numero
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  -- Ya archivada: solo se desarchiva, entera.
  if new.archivada_en is not null or new.archivada_por is not null or new.motivo_archivo is not null then
    raise exception 'La cotización % ya está archivada: desarchívala primero si quieres cambiar el motivo.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.fn_cotizacion_pdf_archivo() is
  'Juzga el archivo de la cotización: la archiva quien la registró o Administración (ordenes.crear), y la desarchiva Gerencia (cotizaciones.revisar) o Administración; sin OT ni factura vigente; con motivo de al menos 10 caracteres; sella quién y cuándo. Archivada, no cambia su estado, versión, archivo, monto, unidades, observación, cliente, carrocería ni moneda. Migración 20261210600000.';

revoke all on function public.fn_cotizacion_pdf_archivo() from public, anon, authenticated;

create or replace trigger trg_cotizacion_pdf_archivo
  before update on public.cotizaciones_pdf
  for each row
  execute function public.fn_cotizacion_pdf_archivo();

-- La archivada se conserva tal cual: «Quitar» (la que nunca se revisó) no la
-- borra. Para quitarla, primero vuelve a la lista.
create or replace function public.fn_cotizacion_archivada_no_se_quita()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if old.archivada_en is not null then
    raise exception 'La cotización % está archivada y se conserva tal cual: no se quita.', old.numero
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

comment on function public.fn_cotizacion_archivada_no_se_quita() is
  'La cotización archivada no se quita: se conserva tal cual (migración 20261210600000).';

revoke all on function public.fn_cotizacion_archivada_no_se_quita() from public, anon, authenticated;

create or replace trigger trg_cotizacion_archivada_no_se_quita
  before delete on public.cotizaciones_pdf
  for each row
  execute function public.fn_cotizacion_archivada_no_se_quita();

-- 2b. Archivar no es corregir ---------------------------------------------------
-- `fn_cotizacion_pdf_revision` toma por corrección todo cambio fuera de la
-- revisión de Gerencia, y le pedía a Ventas «adjunta una nueva versión» al
-- archivar la suya. Copiada tal cual de la 20261126988000, con las tres
-- columnas del archivo entre lo que no cuenta; quién puede archivar lo juzga
-- `fn_cotizacion_pdf_archivo`, que corre antes.
create or replace function public.fn_cotizacion_pdf_revision()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_revisa constant boolean := public.es_admin() or public.tiene_permiso('cotizaciones.revisar');
  v_autor boolean;
  v_cambia boolean;
  v_archivo_nuevo boolean;
  v_ignorar constant text[] := array['estado','observacion','revisado_por','revisado_en','actualizado_en',
                                      'archivada_en','archivada_por','motivo_archivo'];
  v_campos_correccion constant text[] := array[
    'cliente_id','tipo_carroceria_id','nombre_archivo','ruta_storage','mime_type',
    'tamano_bytes','monto_venta','moneda','motivo_correccion','estado','observacion',
    'revisado_por','revisado_en','version','archivo_subido_en','actualizado_en','cantidad_unidades'
  ];
begin
  if tg_op = 'INSERT' then
    new.estado := 'POR_REVISAR';
    new.observacion := null;
    new.revisado_por := null;
    new.revisado_en := null;
    new.version := 1;
    new.archivo_subido_en := now();
    return new;
  end if;

  v_autor := public.es_admin() or old.registrado_por = public.usuario_actual();
  v_archivo_nuevo := new.ruta_storage is distinct from old.ruta_storage;
  new.numero := old.numero;
  new.registrado_por := old.registrado_por;
  new.version := old.version;
  new.archivo_subido_en := case when v_archivo_nuevo then now() else old.archivo_subido_en end;

  if v_archivo_nuevo then
    if not v_autor or not public.tiene_permiso('cotizaciones.crear') then
      raise exception 'Solo quien registró la cotización puede subir su corrección.' using errcode = 'insufficient_privilege';
    end if;
    if old.estado = 'ANULADA' then
      raise exception 'Una cotización anulada no se puede corregir.';
    end if;
    if length(btrim(coalesce(new.motivo_correccion,''))) < 5 then
      raise exception 'Indica por qué corriges la cotización.';
    end if;
    if (to_jsonb(new) - v_campos_correccion) is distinct from (to_jsonb(old) - v_campos_correccion) then
      raise exception 'La corrección solo admite datos comerciales y el archivo; no cambia la identidad de la cotización.';
    end if;
    new.version := old.version + 1;
    new.estado := 'POR_REVISAR';
    new.observacion := null;
    new.revisado_por := null;
    new.revisado_en := null;
    return new;
  end if;

  if new.estado is distinct from old.estado or new.observacion is distinct from old.observacion then
    -- Ventas cancela la venta que se reabrió porque su OT pasó a otro comprador y
    -- se anuló: solo esa, y solo quien la registró (20261126988000).
    if not v_revisa and not (new.estado = 'ANULADA' and public.puede_cancelar_la_venta(old.id)) then
      raise exception 'No tienes permiso para aprobar ni rechazar la cotización.' using errcode = 'insufficient_privilege';
    end if;
    if new.estado in ('APROBADA','RECHAZADA') and old.estado <> 'POR_REVISAR' then
      raise exception 'Gerencia solo revisa una versión pendiente; Ventas debe subir una corrección primero.';
    end if;
    if new.estado = 'POR_REVISAR' then
      new.revisado_por := null;
      new.revisado_en := null;
    else
      new.revisado_por := public.usuario_actual();
      new.revisado_en := now();
    end if;
  else
    new.revisado_por := old.revisado_por;
    new.revisado_en := old.revisado_en;
  end if;

  v_cambia := (to_jsonb(new) - v_ignorar) is distinct from (to_jsonb(old) - v_ignorar);
  if v_cambia then
    raise exception 'Para corregir la cotización %, adjunta una nueva versión e indica el motivo.', old.numero;
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_cotizacion_pdf_revision() from public, anon, authenticated;

-- 3. Archivada, sus avisos ya no piden nada; desarchivada, vuelven -------------
-- Al archivar, los avisos sin leer quedan leídos con la hora del archivo
-- (`now()` es la misma en toda la transacción). Al desarchivar vuelven sin leer
-- solo esos: los que la persona ya había leído antes siguen leídos.
create or replace function public.fn_cotizacion_archivada_cierra_sus_avisos()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.archivada_en is not null and old.archivada_en is null then
    update public.notificaciones
       set leida_en = new.archivada_en
     where origen_tabla = 'cotizaciones_pdf' and origen_id = new.id
       and leida_en is null;
  elsif new.archivada_en is null and old.archivada_en is not null then
    update public.notificaciones
       set leida_en = null
     where origen_tabla = 'cotizaciones_pdf' and origen_id = new.id
       and leida_en = old.archivada_en;
  end if;
  return null;
end;
$$;

comment on function public.fn_cotizacion_archivada_cierra_sus_avisos() is
  'Al archivarse una cotización, da por leídos sus avisos con la hora del archivo: ya no está pendiente. Al desarchivarse, esos mismos vuelven sin leer (migración 20261210600000).';

revoke all on function public.fn_cotizacion_archivada_cierra_sus_avisos() from public, anon, authenticated;

create or replace trigger trg_cotizacion_archivada_cierra_sus_avisos
  after update on public.cotizaciones_pdf
  for each row
  when (new.archivada_en is distinct from old.archivada_en)
  execute function public.fn_cotizacion_archivada_cierra_sus_avisos();

-- 4. A la archivada no se le carga OT ni factura, ni se le cambia el IGV -------
-- Toda puerta que pone una cotización en una OT (cargar el código y la OT,
-- enganchar una OT registrada, `registrar_orden_sin_cotizacion` no la nombra)
-- termina en INSERT o UPDATE de `ordenes_trabajo.cotizacion_pdf_id`; toda
-- factura de venta, en `facturas_venta.cotizacion_pdf_id`.
create or replace function public.fn_no_va_a_cotizacion_archivada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_numero    text;
  v_archivada boolean;
begin
  if new.cotizacion_pdf_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.cotizacion_pdf_id is not distinct from old.cotizacion_pdf_id then
    return new;
  end if;
  -- `for share`: espera al archivo que esté en camino, y el archivo espera a esta.
  select c.numero, c.archivada_en is not null into v_numero, v_archivada
    from public.cotizaciones_pdf c
   where c.id = new.cotizacion_pdf_id
   for share;
  if not coalesce(v_archivada, false) then
    v_numero := null;
  end if;
  if v_numero is not null then
    if tg_table_name = 'facturas_venta' then
      raise exception 'La cotización % está archivada: desarchívala antes de facturarla.', v_numero
        using errcode = 'check_violation';
    end if;
    raise exception 'La cotización % está archivada: desarchívala antes de cargarle su OT.', v_numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.fn_no_va_a_cotizacion_archivada() is
  'Ni OT ni factura de venta para una cotización archivada: primero se desarchiva (migración 20261210600000).';

revoke all on function public.fn_no_va_a_cotizacion_archivada() from public, anon, authenticated;

create or replace trigger trg_ot_no_va_a_cotizacion_archivada
  before insert or update of cotizacion_pdf_id on public.ordenes_trabajo
  for each row
  execute function public.fn_no_va_a_cotizacion_archivada();

create or replace trigger trg_factura_no_va_a_cotizacion_archivada
  before insert or update of cotizacion_pdf_id on public.facturas_venta
  for each row
  execute function public.fn_no_va_a_cotizacion_archivada();

-- Ni se le cambia el IGV confirmado (`confirmar_igv_cotizacion`), que es lo que
-- Facturación toma para el total: archivada, se conserva tal cual.
create or replace function public.fn_igv_de_cotizacion_archivada_no_cambia()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_numero text;
begin
  select c.numero into v_numero
    from public.cotizaciones_pdf c
   where c.id = new.cotizacion_id and c.archivada_en is not null;
  if v_numero is not null then
    raise exception 'La cotización % está archivada: desarchívala antes de confirmar su IGV.', v_numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.fn_igv_de_cotizacion_archivada_no_cambia() is
  'El IGV de una cotización archivada no se confirma ni se cambia: primero se desarchiva (migración 20261210600000).';

revoke all on function public.fn_igv_de_cotizacion_archivada_no_cambia() from public, anon, authenticated;

create or replace trigger trg_igv_de_cotizacion_archivada_no_cambia
  before insert or update on public.cotizaciones_pdf_igv
  for each row
  execute function public.fn_igv_de_cotizacion_archivada_no_cambia();

-- 5. Archivar y desarchivar -----------------------------------------------------
-- Por función: Administración no escribe la tabla (la política es de quien la
-- registró y de Gerencia). El disparador exige lo mismo, también aquí; la
-- función lo mira antes, para no decirle nada de la cotización a quien no
-- puede archivarla.
create or replace function public.archivar_cotizacion(p_cotizacion uuid, p_motivo text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v record;
  v_motivo constant text := btrim(coalesce(p_motivo, ''));
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear') or public.tiene_permiso('cotizaciones.crear')) then
    raise exception 'La cotización la archiva quien la registró o Administración.'
      using errcode = 'insufficient_privilege';
  end if;
  select c.id, c.numero, c.registrado_por, c.archivada_en, c.archivada_por, c.motivo_archivo
    into v
    from public.cotizaciones_pdf c
   where c.id = p_cotizacion
   for update;
  if not found then
    raise exception 'No se encontró la cotización.' using errcode = 'no_data_found';
  end if;
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')
          or v.registrado_por = public.usuario_actual()) then
    raise exception 'La cotización la archiva quien la registró o Administración.'
      using errcode = 'insufficient_privilege';
  end if;
  if v.archivada_en is not null then
    -- El mismo envío otra vez (la respuesta se perdió): ya quedó.
    if v.archivada_por = public.usuario_actual() and v.motivo_archivo = v_motivo then
      return v.numero;
    end if;
    raise exception 'La cotización % ya está archivada%.', v.numero,
      case when v.archivada_por = public.usuario_actual()
           then ' la primera vez que lo enviaste, con otro motivo: recarga la pantalla para verla'
           else ' por ' || coalesce(public.puesto_de(v.archivada_por), 'otra cuenta') end
      using errcode = 'check_violation';
  end if;
  update public.cotizaciones_pdf
     set archivada_en = now(), archivada_por = public.usuario_actual(), motivo_archivo = v_motivo
   where id = p_cotizacion;
  return v.numero;
end;
$$;

comment on function public.archivar_cotizacion(uuid, text) is
  'Archiva una cotización que el cliente no compró, con su motivo: sale de lo pendiente y se conserva tal cual. La archiva quien la registró o Administración; las reglas, en fn_cotizacion_pdf_archivo. Devuelve su número. Migración 20261210600000.';

revoke all on function public.archivar_cotizacion(uuid, text) from public, anon;
grant execute on function public.archivar_cotizacion(uuid, text) to authenticated;

create or replace function public.desarchivar_cotizacion(p_cotizacion uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v record;
begin
  if not (public.es_admin() or public.tiene_permiso('cotizaciones.revisar') or public.tiene_permiso('ordenes.crear')) then
    raise exception 'La cotización la desarchiva Gerencia o Administración.'
      using errcode = 'insufficient_privilege';
  end if;
  select c.id, c.numero, c.archivada_en into v
    from public.cotizaciones_pdf c
   where c.id = p_cotizacion
   for update;
  if not found then
    raise exception 'No se encontró la cotización.' using errcode = 'no_data_found';
  end if;
  -- Ya a la vista: el mismo envío otra vez, o la desarchivó otro. Queda igual.
  if v.archivada_en is null then
    return v.numero;
  end if;
  update public.cotizaciones_pdf
     set archivada_en = null, archivada_por = null, motivo_archivo = null
   where id = p_cotizacion;
  return v.numero;
end;
$$;

comment on function public.desarchivar_cotizacion(uuid) is
  'Devuelve una cotización archivada a la lista, donde estaba. La desarchiva Gerencia o Administración. Quién la archivó y por qué queda en la auditoría. Migración 20261210600000.';

revoke all on function public.desarchivar_cotizacion(uuid) from public, anon;
grant execute on function public.desarchivar_cotizacion(uuid) to authenticated;

-- 6. La lista de cotizaciones dice si está archivada ---------------------------
-- Las columnas nuevas van al final: `create or replace view` no deja moverlas.
create or replace view public.v_cotizaciones_pdf
with (security_invoker = on) as
select c.id,
       c.numero,
       c.estado::text as estado,
       c.observacion,
       c.cliente_id,
       cl.razon_social as cliente,
       c.tipo_carroceria_id,
       tc.nombre as carroceria,
       c.nombre_archivo,
       c.ruta_storage,
       c.tamano_bytes,
       c.creado_en,
       c.registrado_por,
       public.puesto_de(c.registrado_por) as registrado_por_nombre,
       c.revisado_en,
       public.puesto_de(c.revisado_por) as revisado_por_nombre,
       o.id as orden_id,
       o.numero as orden_numero,
       o.estado::text as orden_estado,
       (exists (select 1 from public.ordenes_trabajo t where t.cotizacion_pdf_id = c.id)
        or cardinality(ss.salieron) > 0) as tuvo_orden,
       c.version,
       c.mime_type,
       c.archivo_subido_en,
       c.monto_venta,
       c.moneda,
       public.codigo_interno_de_cotizacion(c.id) as codigo_interno,
       c.cantidad_unidades,
       oc.ordenes,
       jsonb_array_length(oc.ordenes) as ordenes_vigentes,
       greatest(c.cantidad_unidades - jsonb_array_length(oc.ordenes) - cardinality(ss.salieron), 0) as ordenes_faltantes,
       ss.salieron as ordenes_a_otro_comprador,
       public.unidades_que_salieron_de_la_cotizacion(c.id) as unidades_a_otro_comprador,
       public.venta_reabierta(c.id) as reabierta_por_ot_anulada,
       c.archivada_en,
       public.puesto_de(c.archivada_por) as archivada_por_nombre,
       c.motivo_archivo
  from public.cotizaciones_pdf c
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
  left join lateral (
    select ot.id, ot.numero, ot.estado
      from public.ordenes_trabajo ot
     where ot.cotizacion_pdf_id = c.id and ot.estado <> 'ANULADA'::public.estado_ot
     -- Con varias, la última: la misma OT del código que da `codigo_interno_de_cotizacion`.
     order by ot.creado_en desc, ot.numero desc
     limit 1
  ) o on true
  cross join lateral (select public.ordenes_de_cotizacion(c.id) as ordenes) oc
  cross join lateral (select public.ordenes_que_salieron_de_la_cotizacion(c.id, null) as salieron) ss;

-- 7. «Por completar» de las OT no cuenta la archivada --------------------------
create or replace function public.pendientes_de_las_ot()
returns table (
  clase            text,         -- COTIZACION u OT
  documento        uuid,         -- la cotización o la OT
  numero           text,
  cliente          text,
  trabajo          text,         -- la carrocería o la descripción
  falta_ot         boolean,
  falta_codigo     boolean,
  falta_fecha      boolean,
  ot_anulada       text,         -- de la cotización: el N.º de su OT anulada
  venta_anterior_de text,        -- de la cotización: la OT que pasó a otro comprador
  codigo_bloqueado text,         -- de la OT: SIN_UNIDAD o UNIDAD_COMPARTIDA
  desde            timestamptz,  -- desde cuándo espera
  dias             integer,      -- por fecha de Lima, hoy = 0
  total            integer       -- cuántas hay, aunque se muestren 500
)
language plpgsql
stable
security invoker
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'Los pendientes de las OT los ve quien carga las OT.' using errcode = 'insufficient_privilege';
  end if;

  return query
  with pendientes as (
    select 'COTIZACION'::text as clase, c.id as documento, c.numero, cl.razon_social as cliente,
           -- Con varias unidades, cuántas OT le faltan («Cama baja · faltan 2 de 3 OT»).
           case when coalesce(c.cantidad_unidades, 1) > 1
                then concat_ws(' · ', tc.nombre,
                       case when coalesce(c.cantidad_unidades, 1) - vi.vigentes - vi.salieron = 1 then 'falta 1'
                            else 'faltan ' || (coalesce(c.cantidad_unidades, 1) - vi.vigentes - vi.salieron) end
                       || ' de ' || c.cantidad_unidades || ' OT')
                else tc.nombre end as trabajo,
           true as falta_ot, false as falta_codigo, false as falta_fecha,
           an.numero as ot_anulada,
           -- La última OT que pasó a otro comprador, con la misma regla que la
           -- carga: la que volvió a la venta de la que venía no cuenta. Si la
           -- venta se reabrió (su OT pasó, allí se anuló y hoy no tiene ninguna
           -- vigente), es esa misma OT: la fila lleva el mismo número en las dos
           -- columnas (20261126988000).
           case when an.paso and public.venta_reabierta(c.id) is not null then an.numero
                else (select s.ots[cardinality(s.ots)]
                        from (select public.ordenes_que_salieron_de_la_cotizacion(c.id, null) as ots) s) end as venta_anterior_de,
           null::text as codigo_bloqueado,
           -- La OT anulada no cambia después de anularse (20261020207000): su
           -- `actualizado_en` es cuándo se anuló.
           greatest(coalesce(c.revisado_en, c.creado_en), an.actualizado_en) as desde
      from public.cotizaciones_pdf c
      left join public.clientes cl on cl.id = c.cliente_id
      left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
      left join lateral (
        -- También la que pasó a otro comprador y allí se anuló: la venta se
        -- reabre hasta que Ventas la cancele (StudioGRCI, 2026-11-26). Con la
        -- regla de la pila: no la del traspaso que se deshizo.
        select u.numero, u.anulada_en as actualizado_en, u.paso
          from public.ultima_ot_anulada_de_la_venta(c.id) u
      ) an on true
      cross join lateral (
        select count(*)::integer as vigentes,
               -- La unidad cuya OT pasó a otro comprador ya no lleva OT (20261126988000).
               cardinality(public.ordenes_que_salieron_de_la_cotizacion(c.id, null))::integer as salieron
          from public.ordenes_trabajo o
         where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA'
      ) vi
     -- Le falta alguna OT: una por unidad (cantidad_unidades), sin contar la que pasó a otro comprador.
     where c.estado = 'APROBADA'
       -- La archivada ya no está pendiente (20261210600000).
       and c.archivada_en is null
       and vi.vigentes + vi.salieron < coalesce(c.cantidad_unidades, 1)
    union all
    select 'OT', o.id, o.numero, cl.razon_social, o.descripcion, false,
           s.sin_codigo,
           o.fecha_entrega_comprometida is null,
           null::text,
           null::text,
           case when not s.sin_codigo then null
                when o.unidad_id is null then 'SIN_UNIDAD'
                when exists (select 1 from public.ordenes_trabajo o2
                              where o2.unidad_id = o.unidad_id and o2.id <> o.id) then 'UNIDAD_COMPARTIDA'
           end,
           o.creado_en
      from public.ordenes_trabajo o
      left join public.unidades u on u.id = o.unidad_id
      left join public.clientes cl on cl.id = o.cliente_id
      cross join lateral (
        select (o.tipo_trabajo not in ('MANTENIMIENTO', 'GARANTIA')
                and nullif(btrim(coalesce(u.codigo_interno, '')), '') is null) as sin_codigo
      ) s
     where o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
       and (s.sin_codigo or o.fecha_entrega_comprometida is null)
  )
  select p.clase, p.documento, p.numero, p.cliente, p.trabajo, p.falta_ot, p.falta_codigo, p.falta_fecha,
         p.ot_anulada, p.venta_anterior_de, p.codigo_bloqueado, p.desde, public.dias_en_espera(p.desde),
         (count(*) over ())::integer
    from pendientes p
   order by p.desde, p.numero
   limit 500;
end;
$$;

comment on function public.pendientes_de_las_ot() is
  'Lo que Administración tiene por completar en las OT, lo más viejo primero (hasta 500, con el total): cotización aprobada a la que le falta alguna OT vigente, una por unidad, con cuántas faltan en `trabajo` (desde su aprobación o la anulación de su OT; dice si su OT se anuló o si una de sus OT pasó a otro comprador; la que pasó cuenta como cargada y, si era la única, la cotización ya no sale), y OT abierta sin código interno (fabricación, reparación o repotenciación; mantenimiento y garantía van por su N.º; dice si no tiene unidad o si la comparte con otra OT) o sin fecha de entrega comprometida (desde que se creó). Días por fecha de Lima. Corre como quien llama y la pide ordenes.crear. La cotización archivada no sale. Sin importes. Migraciones 20261126330000, 20261126760000, 20261126988000 y 20261210600000.';

revoke all on function public.pendientes_de_las_ot() from public, anon;
grant execute on function public.pendientes_de_las_ot() to authenticated;

-- 8. Producción y cobro de cada cotización -------------------------------------
create or replace function public.situacion_de_cotizaciones(p_ids uuid[])
returns table (
  cotizacion    uuid,
  en_produccion integer,
  entregadas    integer,
  estado_cobro  text,     -- SIN_FACTURA, POR_COBRAR o COBRADA; el cobro, solo a quien lee los cobros o a Administración
  facturas      integer,
  moneda        text,     -- la de sus facturas; vacía si no tiene o si son de dos monedas
  facturado     numeric,
  cobrado       numeric,
  por_cobrar    numeric   -- lo facturado sin cobrar más lo que falta facturar de la venta, en esa moneda
)
language plpgsql
stable
security definer
set search_path to 'public'
rows 50
as $$
#variable_conflict use_column
declare
  v_admin     constant boolean := public.es_admin();
  v_comercial constant boolean := public.tiene_permiso('cotizaciones.ver_pdf_comercial');
  v_aprobadas constant boolean := public.tiene_permiso('cotizaciones.ver_aprobadas');
  v_tesoreria constant boolean := public.tiene_permiso('tesoreria.ver_documentos');
  -- Quien lee los cobros (la política de `cobros_factura_venta`), Gerencia y
  -- Administración: el estado del cobro, las facturas y los montos. Ventas, no.
  v_montos    constant boolean := v_admin or v_aprobadas or v_tesoreria
                                  or public.tiene_permiso('contabilidad.facturar')
                                  or public.tiene_permiso('cotizaciones.revisar')
                                  or public.tiene_permiso('ordenes.crear');
begin
  if not (v_admin or v_comercial or v_aprobadas or v_tesoreria) then
    raise exception 'No tienes permiso para ver las cotizaciones.' using errcode = 'insufficient_privilege';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide la situación de hasta 500 cotizaciones a la vez.' using errcode = 'check_violation';
  end if;

  return query
  with cot as (
    -- Solo las que quien llama puede ver: la política `ver_cotizaciones_pdf`, tal cual.
    -- El total de la venta con IGV, como lo cuenta Facturación (`totalConIgv`).
    select c.id, coalesce(c.moneda::text, 'PEN') as moneda_venta,
           case when c.monto_venta is null then null
                when ig.incluye_igv = false then round(c.monto_venta::numeric * 1.18, 2)
                else c.monto_venta::numeric end as total_venta
      from public.cotizaciones_pdf c
      left join public.cotizaciones_pdf_igv ig on ig.cotizacion_id = c.id
     where c.id = any (p_ids)
       and (v_admin or v_comercial
            or (v_tesoreria and exists (select 1 from public.cotizaciones_pdf_liberaciones_tesoreria l
                                         where l.cotizacion_pdf_id = c.id))
            or (v_aprobadas and public.cotizacion_fue_aprobada(c.id)))
  ), ots as (
    select o.cotizacion_pdf_id as id,
           count(*) filter (where not e.entregada and o.estado <> 'BORRADOR')::integer as en_produccion,
           count(*) filter (where e.entregada)::integer as entregadas
      from public.ordenes_trabajo o
      cross join lateral (
        select (o.estado in ('ENTREGADA', 'FACTURADA')
                or exists (select 1 from public.ot_entregas x
                            where x.orden_id = o.id and x.salida_confirmada_en is not null)) as entregada
      ) e
     where o.cotizacion_pdf_id in (select id from cot) and o.estado <> 'ANULADA'
     group by o.cotizacion_pdf_id
  ), fac as (
    select f.cotizacion_pdf_id as id, f.moneda, f.total,
           coalesce(sum(b.monto) filter (where b.anulado_en is null), 0) as cobrado,
           coalesce(bool_or(b.cancela) filter (where b.anulado_en is null), false) as cancelada
      from public.facturas_venta f
      left join public.cobros_factura_venta b on b.factura_id = f.id
     where f.cotizacion_pdf_id in (select id from cot) and f.anulada_en is null
     group by f.id
  ), cobro as (
    select fa.id,
           count(*)::integer as facturas,
           case when count(distinct fa.moneda) = 1 then min(fa.moneda) end as moneda,
           sum(fa.total) as facturado,
           sum(fa.cobrado) as cobrado,
           sum(case when fa.cancelada then 0 else greatest(fa.total - fa.cobrado, 0) end) as por_cobrar
      from fac fa
     group by fa.id
  )
  select c.id,
         coalesce(t.en_produccion, 0),
         coalesce(t.entregadas, 0),
         case when not v_montos then null
              when k.id is null then 'SIN_FACTURA'
              when k.por_cobrar > 0 or ff.falta_facturar >= 0.01 then 'POR_COBRAR'
              else 'COBRADA' end,
         case when v_montos then coalesce(k.facturas, 0) end,
         case when v_montos then k.moneda end,
         case when v_montos and k.moneda is not null then k.facturado::numeric(14, 2) end,
         case when v_montos and k.moneda is not null then k.cobrado::numeric(14, 2) end,
         case when v_montos and k.moneda is not null then (k.por_cobrar + ff.falta_facturar)::numeric(14, 2) end
    from cot c
    left join ots t on t.id = c.id
    left join cobro k on k.id = c.id
    -- Lo que falta facturar, solo si se factura en la moneda de la venta.
    cross join lateral (
      select case when k.id is not null and k.moneda = c.moneda_venta and c.total_venta is not null
                  then greatest(c.total_venta - k.facturado, 0) else 0 end as falta_facturar
    ) ff;
end;
$$;

comment on function public.situacion_de_cotizaciones(uuid[]) is
  'De cada cotización que quien llama puede ver: cuántas de sus OT vigentes siguen en producción (aprobadas y sin entregar; el borrador todavía no) y cuántas ya se entregaron (estado ENTREGADA o FACTURADA, o la salida confirmada en portería), y su cobro (SIN_FACTURA, POR_COBRAR o COBRADA) según las facturas de Contabilidad y los cobros de Tesorería, comparado con el total de la venta con IGV: la facturada a medias sigue por cobrar, y por_cobrar suma lo que falta facturar. El cobro, sus facturas y sus montos, en la moneda de sus facturas, solo a quien lee los cobros, a Gerencia y a Administración; a los demás, en blanco. Hasta 500 a la vez. Migración 20261210600000.';

revoke all on function public.situacion_de_cotizaciones(uuid[]) from public, anon;
grant execute on function public.situacion_de_cotizaciones(uuid[]) to authenticated;

-- 9. Facturación y «Por cobrar» no esperan a la archivada ----------------------
-- Copiada tal cual de la 20261126988000 (la guarda de arriba mira su huella),
-- con la archivada fuera: no tiene factura vigente y no la va a tener.
create or replace function public.cotizaciones_para_facturar()
returns table (
  cotizacion_id uuid, numero text, codigo_interno text, cliente_id uuid, cliente text, cliente_documento text,
  cliente_direccion text, carroceria text, moneda text, monto_venta numeric, incluye_igv boolean,
  en_correccion boolean, aprobada_en timestamptz, archivo_ruta text, archivo_mime text, archivo_nombre text,
  facturas integer, facturado numeric, cobrado numeric,
  facturado_otra_moneda numeric, cobrado_otra_moneda numeric
) language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (public.es_admin() or public.tiene_permiso('contabilidad.facturar') or public.tiene_permiso('cotizaciones.ver_aprobadas')) then
    raise exception 'No tienes permiso para ver las cotizaciones aprobadas.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.numero, public.codigo_interno_de_cotizacion(c.id), c.cliente_id, cl.razon_social,
           case when cl.id is null then null else cl.tipo_documento::text || ' ' || cl.numero_documento end,
           nullif(concat_ws(', ', nullif(btrim(cl.direccion_fiscal), ''), nullif(btrim(cl.distrito), ''),
                            nullif(btrim(cl.provincia), ''), nullif(btrim(cl.departamento), '')), ''),
           tc.nombre, c.moneda::text, c.monto_venta::numeric, ig.incluye_igv,
           c.estado::text <> 'APROBADA', c.revisado_en,
           coalesce(case when c.estado::text = 'APROBADA' then c.ruta_storage end, va.ruta_storage),
           coalesce(case when c.estado::text = 'APROBADA' then c.mime_type end, va.mime_type),
           coalesce(case when c.estado::text = 'APROBADA' then c.nombre_archivo end, va.nombre_archivo),
           coalesce(fx.facturas, 0), coalesce(fx.facturado, 0), coalesce(fx.cobrado, 0),
           coalesce(fx.facturado_otra, 0), coalesce(fx.cobrado_otra, 0)
      from public.cotizaciones_pdf c
      left join public.clientes cl on cl.id = c.cliente_id
      left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
      left join public.cotizaciones_pdf_igv ig on ig.cotizacion_id = c.id
      left join lateral (
        select v.ruta_storage, v.mime_type, v.nombre_archivo from public.cotizaciones_pdf_versiones v
         where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
         order by v.version desc limit 1) va on true
      left join lateral (
        select count(*)::integer as facturas,
               sum(f.total) filter (where f.moneda::text = coalesce(c.moneda::text, 'PEN'))::numeric as facturado,
               sum(f.cobrado) filter (where f.moneda::text = coalesce(c.moneda::text, 'PEN'))::numeric as cobrado,
               sum(f.total) filter (where f.moneda::text <> coalesce(c.moneda::text, 'PEN'))::numeric as facturado_otra,
               sum(f.cobrado) filter (where f.moneda::text <> coalesce(c.moneda::text, 'PEN'))::numeric as cobrado_otra
          from (select f.moneda, f.total,
                       (select coalesce(sum(b.monto), 0) from public.cobros_factura_venta b
                         where b.factura_id = f.id and b.anulado_en is null) as cobrado
                  from public.facturas_venta f
                 where f.cotizacion_pdf_id = c.id and f.anulada_en is null) f) fx on true
     where c.estado::text <> 'ANULADA' and public.cotizacion_fue_aprobada(c.id)
       -- La archivada no espera factura (20261210600000).
       and c.archivada_en is null
       -- La venta cerrada (todas sus OT pasaron a otro comprador, 20261126988000)
       -- no se factura: sin facturas, no sale. Con alguna, sigue para cobrarla.
       and not (coalesce(fx.facturas, 0) = 0
                and not exists (select 1 from public.ordenes_trabajo t where t.cotizacion_pdf_id = c.id and t.estado <> 'ANULADA')
                and cardinality(public.ordenes_que_salieron_de_la_cotizacion(c.id, null)) >= coalesce(c.cantidad_unidades, 1))
     order by c.revisado_en desc nulls last
     limit 300;
end;
$$;

comment on function public.cotizaciones_para_facturar() is
  'Las cotizaciones aprobadas con su código interno, su cliente y su archivo, y lo facturado y cobrado sin las anuladas: `facturado` y `cobrado` en la moneda de la cotización, y lo de la otra moneda aparte, sin sumarlo (20261126960000). La venta cerrada, cuya OT pasó a otro comprador, queda fuera si no tiene facturas (20261126988000), y la archivada también (20261210600000). Las 300 más nuevas. La leen Contabilidad, Tesorería, Gerencia y Administración.';

revoke all on function public.cotizaciones_para_facturar() from public, anon;
grant execute on function public.cotizaciones_para_facturar() to authenticated;
