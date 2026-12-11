-- =============================================================================
-- Los gastos del mes los registra Tesorería, con el comprobante de su pago
-- (observaciones de Administración, entrega 4, pedido 15; 2026-12-11).
--
-- Administración lo pidió así en «NOTAS DEL SISTEMA»: «Solo debe jalarse la
-- información que sube tesorería y aparecer cuanto se viene gastando al año,
-- mes, semana, día. Debe subir los comprobantes de pago de todos los pagos que
-- realice». Hasta hoy los gastos del local y de operación los escribía
-- Administración a mano, por mes y sin comprobante; en producción no hay
-- ninguno todavía (0 filas el 2026-12-11).
--
-- Desde aquí:
--   * Tesorería registra cada pago (`tesoreria.gastos_del_mes`) con el día en
--     que pagó y el comprobante del pago (PDF o foto), que es obligatorio. La
--     depreciación no es un pago y no lleva comprobante.
--   * El mes del gasto es el del consumo (la luz de noviembre pagada en
--     diciembre es de noviembre), como cuando lo elegía Administración, y se
--     sigue repartiendo por horas entre las unidades de ese mes. Si no se dice,
--     es el mes del pago. El día del pago sirve para «cuánto se va gastando».
--   * Administración (`costos.gastos_generales`) y quien ve los costos lo
--     consultan, con los totales por año, mes, semana o día y el reporte.
--   * Las funciones de antes (`registrar_gasto_general`, `anular_gasto_general`)
--     dejan de estar a mano de la gente: se revoca su `execute`, sin cambiarlas.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 1. El permiso, para Tesorería ----------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('tesoreria.gastos_del_mes', 'Tesorería',
   'Registrar y anular los gastos del mes (luz, agua, internet…) con el comprobante de su pago')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'tesoreria.gastos_del_mes' from public.roles r where r.codigo = 'TESORERIA'
on conflict do nothing;

-- 2. El día del pago y su comprobante ------------------------------------------------
alter table public.gastos_generales_mes
  add column if not exists fecha_pago date,
  add column if not exists comprobante_ruta text,
  add column if not exists comprobante_nombre text,
  add column if not exists comprobante_mime text,
  add column if not exists comprobante_tamano integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_gasto_mes_comprobante'
                   and conrelid = 'public.gastos_generales_mes'::regclass) then
    alter table public.gastos_generales_mes add constraint ck_gasto_mes_comprobante check (
      comprobante_ruta is null
      or (char_length(btrim(coalesce(comprobante_nombre, ''))) between 1 and 200
          and comprobante_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
          and comprobante_tamano between 1 and 10485760)
    );
  end if;
end $$;

-- Lo lee también Tesorería, que lo registra.
alter policy ver_gastos_generales_mes on public.gastos_generales_mes
  using (
    public.es_admin()
    or public.tiene_permiso('costos.gastos_generales')
    or public.tiene_permiso('costos.ver')
    or public.tiene_permiso('tesoreria.gastos_del_mes')
  );

-- 3. El bucket de los comprobantes ----------------------------------------------------
-- La ruta es `{gasto}/{archivo}`. Se ve si quien mira ve el gasto que lo nombra
-- (la política de la tabla decide), o si lo subió él; se quita solo el que
-- ninguna fila nombra, mirado con una función que no depende de lo que el RLS
-- le deje ver a quien quita (skill seguridad).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gastos-del-mes', 'gastos-del-mes', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.comprobante_de_gasto_del_mes_anotado(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.gastos_generales_mes g where g.comprobante_ruta = p_ruta);
$$;
revoke all on function public.comprobante_de_gasto_del_mes_anotado(text) from public, anon;
grant execute on function public.comprobante_de_gasto_del_mes_anotado(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'gastos_del_mes_subir') then
    create policy gastos_del_mes_subir on storage.objects for insert to authenticated
      with check (bucket_id = 'gastos-del-mes'
                  and owner_id = (select auth.uid())::text
                  and (select public.tiene_permiso('tesoreria.gastos_del_mes') or public.es_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'gastos_del_mes_ver') then
    create policy gastos_del_mes_ver on storage.objects for select to authenticated
      using (bucket_id = 'gastos-del-mes'
             and (owner_id = (select auth.uid())::text
                  or exists (select 1 from public.gastos_generales_mes g where g.comprobante_ruta = objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'gastos_del_mes_quitar_suelto') then
    create policy gastos_del_mes_quitar_suelto on storage.objects for delete to authenticated
      using (bucket_id = 'gastos-del-mes'
             and owner_id = (select auth.uid())::text
             and not public.comprobante_de_gasto_del_mes_anotado(objects.name));
  end if;
end $$;

-- 4. Registrar el pago -------------------------------------------------------------------
-- El mismo envío otra vez (la respuesta se perdió) devuelve el mismo id si trae
-- lo mismo, también el mismo comprobante; con otra cosa lo dice.
create or replace function public.registrar_gasto_del_mes(
  p_id uuid,
  p_periodo date,
  p_fecha_pago date,
  p_concepto text,
  p_descripcion text,
  p_monto numeric,
  p_moneda text,
  p_comprobante_ruta text,
  p_comprobante_nombre text
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.gastos_generales_mes%rowtype;
  v_yo uuid := public.usuario_actual();
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_depreciacion boolean;
  v_ruta text := nullif(btrim(coalesce(p_comprobante_ruta, '')), '');
  v_obj storage.objects%rowtype;
  v_periodo date;
begin
  perform public.exigir_permiso('tesoreria.gastos_del_mes');
  if p_id is null then
    raise exception 'No se pudo identificar el envío. Vuelve a abrir la ventana.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy then
    raise exception 'Indica el día en que se pagó: no puede ser después de hoy.';
  end if;
  if p_fecha_pago < v_hoy - interval '2 years' then
    raise exception 'El día del pago es de hace más de dos años: revisa el año.';
  end if;
  v_periodo := date_trunc('month', coalesce(p_periodo, p_fecha_pago))::date;
  if v_periodo < date_trunc('month', p_fecha_pago)::date - interval '12 months'
     or v_periodo > date_trunc('month', p_fecha_pago)::date + interval '1 month' then
    raise exception 'El mes del gasto va de un año antes del pago hasta el mes siguiente: revísalo.';
  end if;
  if length(btrim(coalesce(p_descripcion, ''))) not between 3 and 300 then
    raise exception 'Describe el gasto, de 3 a 300 caracteres (por ejemplo, «Luz de noviembre, suministro 123»).';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 9999999999 then
    raise exception 'Escribe el importe con números y hasta dos decimales, mayor que cero.';
  end if;
  if p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Elige la moneda del pago.';
  end if;
  perform 1 from public.conceptos_gasto_general where codigo = p_concepto and activo;
  if not found then raise exception 'Elige un concepto de gasto válido.'; end if;
  v_depreciacion := p_concepto like 'DEPRECIACION\_%';
  if v_ruta is null and not v_depreciacion then
    raise exception 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v from public.gastos_generales_mes where id = p_id;
  if found then
    if v.registrado_por is distinct from v_yo then
      raise exception 'Ese gasto ya existe con otros datos. Recarga la pantalla.';
    end if;
    if v.estado <> 'ACTIVO' then
      raise exception 'Este gasto ya quedó registrado la primera vez que lo enviaste, y después se anuló: recarga la pantalla para ver cómo quedó.';
    end if;
    if v.fecha_pago = p_fecha_pago and v.periodo = v_periodo and v.concepto = p_concepto and v.monto = p_monto
       and v.moneda = p_moneda and v.descripcion = btrim(p_descripcion) and v.comprobante_ruta is not distinct from v_ruta then
      return p_id;
    end if;
    raise exception 'Este gasto ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.';
  end if;

  -- El archivo lo subió quien registra, en la carpeta de este gasto; su tipo y su
  -- tamaño son los que guardó Storage, no los que dice el navegador.
  if v_ruta is not null then
    v_obj := public.archivo_subido_por_mi('gastos-del-mes', v_ruta, p_id,
                                          array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  end if;

  insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, tasa,
                                           fecha_pago, comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano,
                                           registrado_por)
  values (p_id, v_periodo, p_concepto, btrim(p_descripcion), p_monto, p_moneda, 'HORAS', null,
          p_fecha_pago, v_ruta,
          case when v_ruta is null then null else left(btrim(coalesce(nullif(btrim(p_comprobante_nombre), ''), 'comprobante')), 200) end,
          case when v_ruta is null then null else v_obj.metadata->>'mimetype' end,
          case when v_ruta is null then null else (v_obj.metadata->>'size')::integer end,
          v_yo);
  return p_id;
end;
$$;
revoke all on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text) from public, anon;
grant execute on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text) to authenticated;
comment on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text) is
  'Tesorería registra un gasto del mes con el mes del consumo, el día del pago y su comprobante (obligatorio salvo la depreciación).';

-- 5. Anular, nunca borrar ------------------------------------------------------------------
create or replace function public.anular_gasto_del_mes(p_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('tesoreria.gastos_del_mes');
  if length(btrim(coalesce(p_motivo, ''))) not between 5 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 5 a 300 caracteres).';
  end if;
  update public.gastos_generales_mes
     set estado = 'ANULADO', motivo_anulacion = btrim(p_motivo), anulado_por = public.usuario_actual(), anulado_en = now()
   where id = p_id and estado = 'ACTIVO';
  if not found then raise exception 'El gasto no existe o ya está anulado.'; end if;
  return p_id;
end;
$$;
revoke all on function public.anular_gasto_del_mes(uuid, text) from public, anon;
grant execute on function public.anular_gasto_del_mes(uuid, text) to authenticated;

-- 6. Las de antes ya no las llama la gente -------------------------------------------------
revoke execute on function public.registrar_gasto_general(uuid, date, text, text, numeric, text, text, numeric) from authenticated;
revoke execute on function public.anular_gasto_general(uuid, text) from authenticated;
