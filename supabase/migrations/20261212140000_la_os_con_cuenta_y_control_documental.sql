-- =============================================================================
-- La OS no pasa sin la cuenta del proveedor, y su control documental
-- (observaciones de Administración, entrega 4, pedidos 16 y 17; 2026-12-11).
--
-- «NOTAS DEL SISTEMA», Gastos operativos: «Ordenes de servicio: se tiene que
-- visualizar ... con la cuenta del proveedor, no puede pasar sin eso. Control
-- documental: OS - conformidad de ingeniero supervisor - factura - guía de
-- remisión (si aplica) - informe de servicio de proveedor (si aplica) - voucher
-- de pago de detracción (si aplica)».
--
--   1. Gerencia no aprueba una OS cuyo proveedor no tiene una cuenta bancaria
--      activa en el padrón: Tesorería no tendría adónde pagarle. La del Banco
--      de la Nación no cuenta: es la de detracciones. Administración
--      pasa a leer las cuentas de los proveedores (`proveedores.ver_cuentas`). Va en un
--      disparador propio sobre la aprobación (sin tocar `aprobar_orden_servicio`).
--      En producción la única OS ya está aprobada y su proveedor tiene cuenta.
--   2. La OS acepta tres documentos más: la conformidad firmada por el
--      ingeniero supervisor, la guía de remisión y el informe del servicio del
--      proveedor. La conformidad es un documento, no el paso «Conforme» que marca
--      Logística: lo que Administración controla es que el acta esté.
--   3. Lo que «si aplica» no aplica se marca así, con quién y cuándo
--      (`documentos_servicio_no_aplican`); se puede desmarcar.
--   4. `control_documental_de_servicios` dice, por cada OS que quien pregunta
--      ve, en qué va cada documento: la OS aprobada, la conformidad del
--      supervisor, el comprobante, la guía, el informe y el voucher de la
--      detracción (si la OS está afecta). Los documentos los mira una función
--      `security definer`: quien ve la OS sin leer sus documentos (Almacén,
--      Costos, Supervisión General) recibiría «Falta» por lo que sí está.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 1. La aprobación pide la cuenta del proveedor -------------------------------------
-- La cuenta del Banco de la Nación es la de detracciones: ahí se deposita solo la
-- detracción (Pagos de servicio la reconoce igual), no es la cuenta a la que se le
-- paga el servicio. Un solo criterio para la base y la pantalla.
create or replace function public.es_cuenta_de_detracciones(p_banco text)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  -- «Nación» como palabra suelta: «Banco Internacional del Perú» (Interbank) no es.
  select coalesce(p_banco ~* '\mnaci[oóÓ]n\M', false);
$$;
revoke all on function public.es_cuenta_de_detracciones(text) from public, anon;
grant execute on function public.es_cuenta_de_detracciones(text) to authenticated;

-- Quien pregunta, ¿ve las órdenes de servicio? La misma condición que la política
-- `ver_ordenes_servicio`: no depende de la fila.
create or replace function public.ve_ordenes_de_servicio()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.es_admin() or public.tiene_permiso('compras.ver') or public.tiene_permiso('compras.crear')
      or public.tiene_permiso('compras.detraccion') or public.tiene_permiso('tesoreria.ver_documentos')
      or public.tiene_permiso('costos.ver') or public.es_aprobador_compras();
$$;
revoke all on function public.ve_ordenes_de_servicio() from public, anon;
grant execute on function public.ve_ordenes_de_servicio() to authenticated;

create or replace function public.fn_os_aprobada_con_cuenta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.aprobacion = 'APROBADA' and old.aprobacion is distinct from 'APROBADA'
     and not exists (select 1 from public.proveedor_cuentas c
                      where c.proveedor_id = new.proveedor_id and c.activo
                        and not public.es_cuenta_de_detracciones(c.banco)) then
    raise exception 'La % no se puede aprobar: % no tiene una cuenta bancaria registrada para el pago%. Pide a Logística que la agregue en el padrón de proveedores.',
      new.numero, coalesce(new.proveedor, 'el proveedor'),
      case when exists (select 1 from public.proveedor_cuentas c where c.proveedor_id = new.proveedor_id and c.activo)
           then ' (la del Banco de la Nación es solo para la detracción)' else '' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_os_aprobada_con_cuenta() from public, anon, authenticated;

create or replace trigger trg_os_aprobada_con_cuenta
  before update of aprobacion on public.ordenes_servicio
  for each row execute function public.fn_os_aprobada_con_cuenta();

-- Si el proveedor tiene una cuenta activa para el pago, para quien ve las OS y no
-- puede leer las cuentas. A quien no ve las OS no le contesta.
create or replace function public.proveedor_tiene_cuenta(p_proveedor uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select case when not public.ve_ordenes_de_servicio() then null
              else exists (select 1 from public.proveedor_cuentas c
                            where c.proveedor_id = p_proveedor and c.activo
                              and not public.es_cuenta_de_detracciones(c.banco)) end;
$$;
revoke all on function public.proveedor_tiene_cuenta(uuid) from public, anon;
grant execute on function public.proveedor_tiene_cuenta(uuid) to authenticated;

-- Administración ve la cuenta de cada proveedor: la pidió para revisar la OS
-- («visualizar … con la cuenta del proveedor», pedido 16). Solo la lee.
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'proveedores.ver_cuentas' from public.roles r where r.codigo = 'ADMINISTRACION'
on conflict do nothing;

-- 2. La conformidad, la guía y el informe del servicio ------------------------------------------------
alter table public.documentos_orden_servicio drop constraint if exists ck_documento_servicio_valores;
alter table public.documentos_orden_servicio add constraint ck_documento_servicio_valores check (
  tipo in ('FACTURA', 'BOLETA', 'RECIBO', 'CONTRATO', 'CONFORMIDAD', 'GUIA', 'INFORME', 'OTRO')
  and ((tipo in ('FACTURA', 'BOLETA', 'RECIBO')) = (numero is not null))
  and char_length(btrim(nombre_archivo)) between 1 and 200
  and mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  and tamano_bytes between 1 and 10485760
);

-- `adjuntar_documento_servicio` sabe nombrarlos. Producción pudo cambiarla a mano:
-- antes de reemplazarla se compara su texto con el que conoce el repositorio.
do $$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p where p.oid = 'public.adjuntar_documento_servicio(uuid, uuid, text, text, text, text, date)'::regprocedure;
  if v_md5 not in ('9df77046ea0f9d17e88d815fbe2c037c', '06683fe65482ffe954aca21bc03ad130') then
    raise exception 'adjuntar_documento_servicio en esta base no es la que conoce el repositorio (md5 %): revísala antes de reemplazarla.', v_md5;
  end if;
end $$;

create or replace function public.adjuntar_documento_servicio(p_id uuid, p_orden_servicio uuid, p_tipo text, p_numero text, p_nombre text, p_ruta text, p_fecha_emision date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo      uuid := public.usuario_actual();
  v_os      public.ordenes_servicio%rowtype;
  v_obj     storage.objects%rowtype;
  v_num     text;
  v_nombre  text := left(btrim(coalesce(p_nombre, '')), 200);
  v_otra    text;
  v_que     text;
begin
  if not public.puede_adjuntar_documento_servicio() then
    raise exception 'No tienes permiso para adjuntar documentos a la orden de servicio.' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then raise exception 'Vuelve a abrir el formulario.' using errcode = 'check_violation'; end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.documentos_orden_servicio where id = p_id) then
    if exists (select 1 from public.documentos_orden_servicio
               where id = p_id and ruta_storage = p_ruta and subido_por = public.usuario_actual()
                 and (p_fecha_emision is null or fecha_emision is not distinct from p_fecha_emision)) then
      return p_id;
    end if;
    raise exception 'Este documento ya quedó adjuntado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  v_que := case p_tipo when 'FACTURA' then 'factura' when 'BOLETA' then 'boleta' when 'RECIBO' then 'recibo'
                       when 'CONTRATO' then 'contrato' when 'CONFORMIDAD' then 'conformidad del supervisor'
                       when 'GUIA' then 'guía de remisión'
                       when 'INFORME' then 'informe del servicio' when 'OTRO' then 'documento' end;
  if v_que is null then raise exception 'Elige qué documento es.' using errcode = 'check_violation'; end if;
  select * into v_os from public.ordenes_servicio where id = p_orden_servicio;
  if not found then raise exception 'Esa orden de servicio no existe.' using errcode = 'check_violation'; end if;
  if v_os.estado = 'ANULADA' or v_os.aprobacion = 'RECHAZADA' then
    raise exception 'La % está %: no se le adjuntan documentos.', v_os.numero,
      case when v_os.estado = 'ANULADA' then 'anulada' else 'rechazada' end using errcode = 'check_violation';
  end if;
  if char_length(v_nombre) = 0 then raise exception 'Adjunta el archivo.' using errcode = 'check_violation'; end if;
  if p_fecha_emision is not null and p_tipo <> 'FACTURA' then
    raise exception 'La fecha de emisión va solo con la factura.' using errcode = 'check_violation';
  end if;
  if p_fecha_emision > public.fecha_de_lima(now()) then
    raise exception 'La fecha de emisión de la factura no puede ser de un día que todavía no llega.' using errcode = 'check_violation';
  end if;
  if p_fecha_emision < public.fecha_de_lima(v_os.creado_en) - 365 then
    raise exception 'La fecha de emisión de la factura es de más de un año antes de la %: revísala.', v_os.numero using errcode = 'check_violation';
  end if;
  if p_tipo = 'FACTURA' and v_os.moneda <> 'PEN' and p_fecha_emision is null then
    raise exception 'Escribe la fecha de emisión de la factura: la % está en otra moneda y toma el tipo de cambio de ese día.', v_os.numero
      using errcode = 'check_violation';
  end if;
  if p_tipo in ('FACTURA', 'BOLETA', 'RECIBO') then
    v_num := public.normalizar_numero_factura(p_numero);
    if v_num is null then
      raise exception 'Escribe el número de la % con su serie y su número, como F001-123.', v_que using errcode = 'check_violation';
    end if;
    select s.numero into v_otra
      from public.documentos_orden_servicio d join public.ordenes_servicio s on s.id = d.orden_servicio_id
     where d.anulado_en is null and d.tipo = p_tipo and d.numero = v_num
       and coalesce(s.proveedor_id::text, upper(btrim(s.proveedor))) = coalesce(v_os.proveedor_id::text, upper(btrim(v_os.proveedor)))
     limit 1;
    if v_otra is not null then
      raise exception 'La % % de este proveedor ya está adjunta a la %: si es la misma, anúlala allí antes de adjuntarla aquí.',
        v_que, v_num, v_otra using errcode = 'check_violation';
    end if;
  end if;
  v_obj := public.archivo_subido_por_mi('documentos-servicio', p_ruta, p_orden_servicio,
                                        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  if exists (select 1 from public.documentos_orden_servicio
              where orden_servicio_id = p_orden_servicio and anulado_en is null and tipo = p_tipo
                and nombre_archivo = v_nombre and tamano_bytes = (v_obj.metadata->>'size')::integer) then
    raise exception 'Ese archivo ya está adjunto a la % como %: no hace falta subirlo otra vez.', v_os.numero, v_que
      using errcode = 'check_violation';
  end if;

  insert into public.documentos_orden_servicio (id, orden_servicio_id, tipo, numero, nombre_archivo, ruta_storage,
                                                mime_type, tamano_bytes, subido_por, fecha_emision)
  values (p_id, p_orden_servicio, p_tipo, v_num, v_nombre, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo, p_fecha_emision);

  -- El comprobante de una OS aprobada es lo que Tesorería espera para pagar.
  if v_num is not null and v_os.aprobacion = 'APROBADA' then
    perform public.notificar_a_permiso('tesoreria.pagar_servicios',
      'Comprobante de servicio por pagar: ' || v_os.numero,
      v_os.proveedor || ' · ' || initcap(v_que) || ' ' || v_num,
      '/tesoreria/pagos-de-servicio', 'documentos_orden_servicio', p_id, v_yo);
  end if;
  return p_id;
end;
$function$;

-- 3. Lo que no aplica ------------------------------------------------------------------
create table if not exists public.documentos_servicio_no_aplican (
  id uuid primary key default gen_random_uuid(),
  orden_servicio_id uuid not null references public.ordenes_servicio(id),
  documento text not null check (documento in ('GUIA', 'INFORME')),
  no_aplica boolean not null default true,
  marcado_por uuid not null default public.usuario_actual() references public.usuarios(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (orden_servicio_id, documento)
);
alter table public.documentos_servicio_no_aplican enable row level security;
grant select on public.documentos_servicio_no_aplican to authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'documentos_servicio_no_aplican' and policyname = 'ver_documentos_servicio_no_aplican') then
    create policy ver_documentos_servicio_no_aplican on public.documentos_servicio_no_aplican for select to authenticated
      using ((select public.es_admin())
             or (select public.tiene_permiso('tesoreria.pagar_servicios'))
             or (select public.tiene_permiso('tesoreria.ver_documentos'))
             or (select public.tiene_permiso('compras.crear'))
             or (select public.tiene_permiso('compras.detraccion'))
             or (select public.tiene_permiso('adquisiciones.ver')));
  end if;
end $$;
do $$
begin
  perform public.activar_timestamps('documentos_servicio_no_aplican');
  perform public.activar_auditoria('documentos_servicio_no_aplican');
  perform public.activar_registro_de_prueba('documentos_servicio_no_aplican');
end $$;

-- Marca o desmarca: quien adjunta los documentos de la OS. Sin borrar: la fila
-- queda con `no_aplica` en falso.
create or replace function public.documento_de_servicio_no_aplica(p_orden_servicio uuid, p_documento text, p_no_aplica boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_os public.ordenes_servicio%rowtype;
begin
  if not public.puede_adjuntar_documento_servicio() then
    raise exception 'No tienes permiso para llevar los documentos de la orden de servicio.' using errcode = 'insufficient_privilege';
  end if;
  if p_documento not in ('GUIA', 'INFORME') or p_no_aplica is null then
    raise exception 'Solo la guía de remisión y el informe del servicio se marcan como «no aplica».' using errcode = 'check_violation';
  end if;
  select * into v_os from public.ordenes_servicio where id = p_orden_servicio;
  if not found then raise exception 'Esa orden de servicio no existe.' using errcode = 'check_violation'; end if;
  if v_os.estado = 'ANULADA' or v_os.aprobacion = 'RECHAZADA' then
    raise exception 'La % está %: sus documentos ya no se tocan.', v_os.numero,
      case when v_os.estado = 'ANULADA' then 'anulada' else 'rechazada' end using errcode = 'check_violation';
  end if;
  insert into public.documentos_servicio_no_aplican (orden_servicio_id, documento, no_aplica)
  values (p_orden_servicio, p_documento, p_no_aplica)
  on conflict (orden_servicio_id, documento)
  do update set no_aplica = excluded.no_aplica, marcado_por = public.usuario_actual();
  return p_no_aplica;
end;
$$;
revoke all on function public.documento_de_servicio_no_aplica(uuid, text, boolean) from public, anon;
grant execute on function public.documento_de_servicio_no_aplica(uuid, text, boolean) to authenticated;

-- 4. El control documental de cada OS -------------------------------------------------

-- En qué va un documento de la OS: TIENE, NO_APLICA o FALTA. Mira los documentos
-- por encima del RLS, porque quien ve la OS no siempre lee sus archivos; solo
-- contesta a quien ve las OS. `COMPROBANTE` es la factura, la boleta o el recibo.
create or replace function public.documento_de_la_os(p_orden_servicio uuid, p_documento text)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
           when not public.ve_ordenes_de_servicio() then null
           when exists (select 1 from public.documentos_orden_servicio d
                         where d.orden_servicio_id = p_orden_servicio and d.anulado_en is null
                           and (d.tipo = p_documento
                                or (p_documento = 'COMPROBANTE' and d.tipo in ('FACTURA', 'BOLETA', 'RECIBO')))) then 'TIENE'
           when exists (select 1 from public.documentos_servicio_no_aplican n
                         where n.orden_servicio_id = p_orden_servicio and n.documento = p_documento and n.no_aplica) then 'NO_APLICA'
           else 'FALTA'
         end;
$$;
revoke all on function public.documento_de_la_os(uuid, text) from public, anon;
grant execute on function public.documento_de_la_os(uuid, text) to authenticated;

-- Si la OS tiene el voucher de su detracción (un pago a la cuenta de detracciones,
-- con su archivo, sin anular). Solo contesta a quien ve las OS.
create or replace function public.servicio_con_voucher_de_detraccion(p_orden_servicio uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.ve_ordenes_de_servicio()
     and exists (select 1 from public.pagos_orden_servicio p
                  where p.orden_servicio_id = p_orden_servicio and p.destino = 'DETRACCION'
                    and p.anulado_en is null and p.archivo_ruta is not null);
$$;
revoke all on function public.servicio_con_voucher_de_detraccion(uuid) from public, anon;
grant execute on function public.servicio_con_voucher_de_detraccion(uuid) to authenticated;

-- Cada punto: TIENE, FALTA o NO_APLICA. Las OS salen con los permisos de quien
-- pregunta (solo las que ve); sus documentos, con `documento_de_la_os`.
create or replace function public.control_documental_de_servicios(p_ids uuid[])
returns table (
  orden_servicio_id uuid,
  tiene_cuenta boolean,
  aprobada text,
  conformidad text,
  comprobante text,
  guia text,
  informe text,
  detraccion text
)
language sql
stable
set search_path to 'public'
as $$
  select s.id,
         public.proveedor_tiene_cuenta(s.proveedor_id),
         case when s.aprobacion = 'APROBADA' then 'TIENE' else 'FALTA' end,
         public.documento_de_la_os(s.id, 'CONFORMIDAD'),
         public.documento_de_la_os(s.id, 'COMPROBANTE'),
         public.documento_de_la_os(s.id, 'GUIA'),
         public.documento_de_la_os(s.id, 'INFORME'),
         case when not coalesce(s.detraccion_afecta, false) then 'NO_APLICA'
              when public.servicio_con_voucher_de_detraccion(s.id) then 'TIENE'
              else 'FALTA' end
    from public.ordenes_servicio s
   where s.id = any(p_ids);
$$;
revoke all on function public.control_documental_de_servicios(uuid[]) from public, anon;
grant execute on function public.control_documental_de_servicios(uuid[]) to authenticated;
