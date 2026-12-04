-- =============================================================================
-- La OC se corrige con su motivo, sin justificante
-- =============================================================================
-- Desde la 20261016602000 toda corrección (RQ, OC y factura de compra) pedía un
-- justificante subido: el PDF o la foto que la respalda. Logística lo pidió el
-- 2026-12-04 para la OC: al corregirla basta con decir por qué se corrige. La
-- corrección sigue quedando en el historial de la OC con el motivo, quién,
-- cuándo y lo que cambió, y sigue sin poder cambiarse ni borrarse.
--
-- Qué cambia:
--   * `correcciones` acepta una corrección sin justificante solo si es de una
--     OC (`correcciones_justificante_completo`): el RQ y la factura de compra
--     lo siguen pidiendo, y los cuatro datos del archivo van juntos o no van.
--   * `registrar_correccion` deja pasar la OC sin ruta. Si trae una, la revisa
--     como siempre (que esté subida por quien corrige, con su tipo).
--   * `corregir_orden_compra` reconoce el mismo envío repetido también cuando
--     no trae justificante (antes comparaba la ruta con `=`, y sin ruta un
--     reintento decía «ya quedó registrada»). La pantalla manda la ruta vacía.
-- =============================================================================

do $guarda$
declare
  v_registrar text;
  v_corregir text;
begin
  select md5(replace(prosrc, E'\r', '')) into v_registrar from pg_proc
   where oid = 'public.registrar_correccion(uuid,text,uuid,text,text,text,text,jsonb,jsonb)'::regprocedure;
  select md5(replace(prosrc, E'\r', '')) into v_corregir from pg_proc
   where oid = 'public.corregir_orden_compra(uuid,uuid,text,text,text,jsonb)'::regprocedure;
  -- La de antes, o la de esta migración (volver a correrla no rompe).
  if v_registrar is null or not (v_registrar = any (array['13f2e499226ff4ca2e3ef69f69883196', '53c128478705ca24c9e1ed340a4fe46a'])) then
    raise exception 'registrar_correccion cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v_registrar;
  end if;
  if v_corregir is null or not (v_corregir = any (array['756887a14f408d3743d4c6efb62604b6', 'a3149d7cbd4ae3026c022b83e44d17a6'])) then
    raise exception 'corregir_orden_compra cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v_corregir;
  end if;
end
$guarda$;

alter table public.correcciones
  alter column justificante_ruta drop not null,
  alter column justificante_nombre drop not null,
  alter column justificante_mime drop not null,
  alter column justificante_tamano drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.correcciones'::regclass and conname = 'correcciones_justificante_completo') then
    alter table public.correcciones add constraint correcciones_justificante_completo check (
      (justificante_ruta is null) = (justificante_nombre is null)
      and (justificante_ruta is null) = (justificante_mime is null)
      and (justificante_ruta is null) = (justificante_tamano is null)
      and (justificante_ruta is not null or documento = 'ORDEN_COMPRA'));
  end if;
end
$$;

comment on table public.correcciones is
  'Cada corrección de un RQ, una OC o una factura de compra: motivo, antes y después, quién, cuándo y su justificante (la OC, desde la 20261204100000, sin él). No se edita ni se borra.';

create or replace function public.registrar_correccion(p_id uuid, p_documento text, p_documento_id uuid, p_numero text, p_motivo text, p_ruta text, p_nombre text, p_antes jsonb, p_despues jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_obj storage.objects%rowtype;
  v_ruta text := nullif(btrim(p_ruta), '');
begin
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se corrige, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  -- La OC se corrige con su motivo (Logística, 2026-12-04); el RQ y la factura, con su justificante.
  if v_ruta is null and p_documento = 'ORDEN_COMPRA' then
    null;
  elsif v_ruta is null or v_ruta !~ ('^' || p_documento_id::text || '/' || p_id::text || '\.(pdf|jpg|png|webp)$') then
    raise exception 'Adjunta el justificante de la corrección: el PDF o la foto que la respalda.' using errcode = 'check_violation';
  else
    v_obj := public.archivo_subido_por_mi('justificantes-correccion', v_ruta, p_documento_id,
                                          array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  end if;
  if p_antes = p_despues then
    raise exception 'No hay nada que corregir: cambia algún dato.' using errcode = 'check_violation';
  end if;
  insert into public.correcciones (id, documento, documento_id, numero, motivo, antes, despues, justificante_ruta,
                                   justificante_nombre, justificante_mime, justificante_tamano, corregido_por,
                                   huella_del_envio)
  values (p_id, p_documento, p_documento_id, p_numero, btrim(p_motivo), p_antes, p_despues, v_ruta,
          case when v_ruta is not null then left(coalesce(nullif(btrim(p_nombre), ''), 'justificante'), 200) end,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, public.usuario_actual(),
          nullif(current_setting('metalwork.envio_correccion', true), ''));
  -- Que no la herede otra corrección de la misma transacción que no la puso.
  perform set_config('metalwork.envio_correccion', '', true);
end $function$;

revoke all on function public.registrar_correccion(uuid, text, uuid, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.corregir_orden_compra(p_correccion uuid, p_id uuid, p_motivo text, p_justificante text, p_nombre text, p_cambios jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_oc      public.ordenes_compra_materiales%rowtype;
  v_antes   jsonb;
  v_despues jsonb;
  v_x       jsonb;
  v_det     public.orden_compra_material_detalles%rowtype;
  v_cant    numeric;
  v_precio  numeric;
  v_con_igv boolean;
  v_factura boolean;
  v_codigo  text;
  v_tiene_precio boolean;
  v_por_insumo boolean;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_oc from public.ordenes_compra_materiales where id = p_id for update;
  if not found then raise exception 'La compra no existe.'; end if;
  if exists (select 1 from public.correcciones where id = p_correccion and documento_id = p_id) then
    -- El mismo envío repetido (la respuesta se perdió) se reconoce por todo lo
    -- que dice: el justificante, quién corrige, el motivo y los cambios. Otro
    -- envío con el mismo id (otro archivo, otro motivo, otros datos) no.
    if exists (select 1 from public.correcciones
                where id = p_correccion and documento_id = p_id
                  and justificante_ruta is not distinct from nullif(btrim(p_justificante), '') and corregido_por = public.usuario_actual()
                  and huella_del_envio = public.huella_del_envio_de_correccion(p_motivo, p_cambios)) then
      return p_id;
    end if;
    raise exception 'Esta corrección ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  perform set_config('metalwork.envio_correccion', public.huella_del_envio_de_correccion(p_motivo, p_cambios), true);
  if v_oc.aprobacion = 'RECHAZADA' then
    raise exception 'La % está rechazada: no se corrige. Genera otra.', public.nombre_de_oc(v_oc.numero, v_oc.referencia)
      using errcode = 'check_violation';
  end if;
  if v_oc.aprobacion = 'ANULADA' then
    raise exception 'La % está anulada: queda como evidencia y no se corrige. Genera otra.', public.nombre_de_oc(v_oc.numero, v_oc.referencia)
      using errcode = 'check_violation';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then
    raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;

  v_antes := jsonb_build_object('con_factura', v_oc.con_factura, 'codigo_interno', v_oc.codigo_interno, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('detalle_id', d.id, 'material_id', d.material_id, 'cantidad', d.cantidad,
                                                  'precio_unitario', d.precio_unitario,
                                                  'precio_con_igv', d.precio_con_igv) order by d.creado_en, d.id), '[]'::jsonb)
       from public.orden_compra_material_detalles d where d.orden_compra_id = p_id));

  v_factura := coalesce((p_cambios->>'con_factura')::boolean, v_oc.con_factura);
  v_codigo := coalesce(btrim(p_cambios->>'codigo_interno'), v_oc.codigo_interno);
  v_por_insumo := exists (select 1 from public.requerimiento_lineas rl
                            join public.orden_compra_material_detalles d on d.id = rl.orden_compra_detalle_id
                           where d.orden_compra_id = p_id);
  if v_por_insumo then
    if v_codigo is distinct from v_oc.codigo_interno then
      raise exception 'Cada insumo de la % lleva el código interno de su requerimiento: si está mal, corrige el requerimiento.',
        public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
    end if;
    if v_factura is null then
      raise exception 'Indica si la compra viene con factura o sin factura.' using errcode = 'check_violation';
    end if;
  else
    perform public.validar_datos_de_compra(v_factura, v_codigo);
  end if;
  if v_factura is distinct from v_oc.con_factura and public.compra_tiene_comprobante(v_oc) then
    raise exception 'La % ya tiene su comprobante adjunto: ya no se cambia si viene con factura.',
      public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
  end if;
  update public.ordenes_compra_materiales set con_factura = v_factura, codigo_interno = v_codigo
   where id = p_id and (con_factura is distinct from v_factura or codigo_interno is distinct from v_codigo);

  for v_x in select value from jsonb_array_elements(coalesce(p_cambios->'lineas', '[]'::jsonb)) loop
    begin
      select * into v_det from public.orden_compra_material_detalles
       where id = (v_x->>'detalle_id')::uuid and orden_compra_id = p_id for update;
      v_cant := nullif(v_x->>'cantidad', '')::numeric;
      -- El precio llega como se escribe: `precio_unitario` si es sin IGV y
      -- `precio_con_igv` si ya lo trae.
      v_con_igv := v_x ? 'precio_con_igv';
      v_tiene_precio := v_con_igv or v_x ? 'precio_unitario';
      v_precio := nullif(case when v_con_igv then v_x->>'precio_con_igv' else v_x->>'precio_unitario' end, '')::numeric;
    exception when others then
      raise exception 'Revisa las líneas que corriges.' using errcode = 'check_violation';
    end;
    -- Los dos a la vez no dicen cuál vale. Va fuera del bloque de arriba, que
    -- cambia cualquier error por «Revisa las líneas que corriges».
    if v_x ? 'precio_unitario' and v_x ? 'precio_con_igv' then
      raise exception 'Un precio va con IGV o sin IGV, no de las dos formas.' using errcode = 'check_violation';
    end if;
    if v_det.id is null then
      raise exception 'Esa línea no es de esta orden. Recarga la pantalla.' using errcode = 'check_violation';
    end if;
    -- Sin factura no hay IGV que separar: el precio escrito es el final.
    if v_con_igv and not coalesce(v_factura, false) then
      v_con_igv := false;
    end if;
    if (v_cant is not null and v_cant is distinct from v_det.cantidad)
       or (v_tiene_precio and (v_precio is distinct from coalesce(v_det.precio_con_igv, v_det.precio_unitario)
                               or v_con_igv is distinct from (v_det.precio_con_igv is not null))) then
      if exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = v_det.id) then
        raise exception 'Una línea de la % ya entró al almacén: su cantidad y su precio quedaron en el kardex.',
          public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'check_violation';
      end if;
      if v_cant is not null and (v_cant <= 0 or v_cant > 999999999 or v_cant <> round(v_cant, 3)) then
        raise exception 'Cada cantidad debe ser mayor que cero, con hasta tres decimales.' using errcode = 'check_violation';
      end if;
      if v_tiene_precio and (v_precio is null or v_precio < 0 or v_precio > 999999999 or v_precio <> round(v_precio, 10)) then
        raise exception 'Cada precio va en soles o dólares, de 0 en adelante, con hasta diez decimales.' using errcode = 'check_violation';
      end if;
      -- El precio con IGV se guarda como se escribió y la línea saca de él su
      -- precio sin IGV (fn_compra_linea_precio_con_igv); el sin IGV va directo.
      update public.orden_compra_material_detalles
         set cantidad = coalesce(v_cant, cantidad),
             precio_unitario = case when v_tiene_precio and not v_con_igv then v_precio else precio_unitario end,
             precio_con_igv = case when not v_tiene_precio then precio_con_igv when v_con_igv then v_precio end
       where id = v_det.id;
    end if;
    v_det := null;
  end loop;

  select * into v_oc from public.ordenes_compra_materiales where id = p_id;
  v_despues := jsonb_build_object('con_factura', v_oc.con_factura, 'codigo_interno', v_oc.codigo_interno, 'lineas',
    (select coalesce(jsonb_agg(jsonb_build_object('detalle_id', d.id, 'material_id', d.material_id, 'cantidad', d.cantidad,
                                                  'precio_unitario', d.precio_unitario,
                                                  'precio_con_igv', d.precio_con_igv) order by d.creado_en, d.id), '[]'::jsonb)
       from public.orden_compra_material_detalles d where d.orden_compra_id = p_id));
  perform public.registrar_correccion(p_correccion, 'ORDEN_COMPRA', p_id, left(public.nombre_de_oc(v_oc.numero, v_oc.referencia), 80), p_motivo,
                                      p_justificante, p_nombre, v_antes, v_despues);
  return p_id;
end $function$;

revoke all on function public.corregir_orden_compra(uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.corregir_orden_compra(uuid, uuid, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
