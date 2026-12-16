-- La OT sin cotización también se crea en el sistema.
--
-- Administración pidió hacer las OT en el sistema, sin tener que subir el PDF
-- (14/12/2026). Desde la migración 20261217100000 lo hace con la OT de una
-- cotización aprobada; la de una garantía, una reparación o un trabajo directo
-- («Nueva orden») seguía pidiendo el número de su papel y su PDF. Ahora nace
-- igual que la otra: el número lo da la serie, la ficha sale de la plantilla
-- de la carrocería (o se escribe) y el PDF lo arma el sistema, sin precios.
-- «Subir el PDF del papel» sigue ahí, por si pasa algo.
--
-- Lo que no cambia: nace en borrador y Gerencia la aprueba, porque esta OT no
-- viene de una cotización que Gerencia ya aprobó; el aviso de «por aprobar»
-- sale del disparador de siempre (`fn_ot_avisa_de_alta`).
--
-- Idempotente: volver a correrla deja lo mismo.

-- 1. Crear la OT sin cotización en el sistema ------------------------------------
-- Reutiliza `registrar_orden_sin_cotizacion` (migración 20261021110000) con el
-- número de la serie: la OT, su PDF y el salto de la serie entran por el camino
-- de siempre, y aquí se suman la ficha, los accesorios y la marca de «emitida
-- en el sistema». Todo junto o nada.
create or replace function public.crear_ot_sin_cotizacion_en_el_sistema(
  p_orden            uuid,
  p_numero           text,
  p_cliente          uuid,
  p_unidad           uuid,
  p_sede             uuid,
  p_tipo_carroceria  uuid,
  p_tipo_trabajo     public.tipo_trabajo_ot,
  p_prioridad        public.prioridad_ot,
  p_descripcion      text,
  p_especificaciones text,
  p_inicio           date,
  p_fin              date,
  p_entrega          date,
  p_responsable      uuid,
  p_observaciones    text,
  p_ruta_pdf         text,
  p_nombre_pdf       text,
  p_tamano_pdf       bigint,
  p_plantilla        uuid,
  p_ficha            jsonb,
  p_accesorios       jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_esperado text;
  v_e        jsonb;
  v_seccion  text;
  v_anterior text;
  v_ns       integer := -1;
  v_nl       integer := 0;
  v_i        integer := 0;
  v_cantidad numeric;
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para crear órdenes de trabajo.' using errcode = 'insufficient_privilege';
  end if;
  if p_orden is null then
    raise exception 'Vuelve a abrir el formulario de la orden.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ordenes_trabajo where id = p_orden) then
    raise exception 'Esa OT ya quedó registrada la primera vez que la enviaste.' using errcode = 'unique_violation';
  end if;

  -- Lo que se fabrica o se repara: lo mismo que revisa la corrección.
  perform public.revisar_ficha_de_la_ot(p_ficha, p_accesorios);
  if p_plantilla is not null and not exists (select 1 from public.plantillas_ficha where id = p_plantilla) then
    raise exception 'La plantilla elegida ya no está: elige otra.' using errcode = 'foreign_key_violation';
  end if;

  -- El número: el que se mostró tiene que seguir siendo el siguiente. La serie
  -- se toma para que dos OT no se lleven el mismo.
  perform 1 from public.series_documentarias where tipo = 'ORDEN_TRABAJO' and activo for update;
  v_esperado := public.numero_de_la_proxima_ot();
  if p_numero is distinct from v_esperado then
    raise exception 'Mientras preparabas la OT se emitió otra: la tuya sale con el número %.', v_esperado
      using errcode = 'serialization_failure';
  end if;

  -- La orden de siempre, con el número del sistema y su PDF: valida cliente,
  -- taller, descripción y que el PDF esté en Storage, y adelanta la serie.
  perform public.registrar_orden_sin_cotizacion(
    p_orden, v_esperado, p_cliente, p_unidad, p_sede, p_tipo_carroceria, p_tipo_trabajo, p_prioridad,
    p_descripcion, p_especificaciones, p_inicio, p_fin, p_entrega, p_responsable, p_observaciones,
    p_ruta_pdf, p_nombre_pdf, p_tamano_pdf);

  -- La ficha, en el orden en que llegó: cada sección nueva, un número más.
  for v_e in select value from jsonb_array_elements(p_ficha) loop
    v_seccion := upper(btrim(v_e->>'seccion'));
    if v_seccion is distinct from v_anterior then
      v_ns := v_ns + 1;
      v_nl := 0;
      v_anterior := v_seccion;
    end if;
    insert into public.ot_ficha_tecnica (orden_id, seccion, orden_seccion, orden_linea, etiqueta, detalle)
    values (p_orden, v_seccion, v_ns, v_nl, nullif(upper(btrim(coalesce(v_e->>'etiqueta', ''))), ''), btrim(v_e->>'detalle'));
    v_nl := v_nl + 1;
  end loop;

  -- Los accesorios entran antes que la marca de «emitida»: después solo se
  -- cambian con «Corregir la ficha» (migración 20261218100000).
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    v_i := v_i + 1;
    v_cantidad := coalesce(nullif(v_e->>'cantidad', '')::numeric, 1);
    insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion, incluye_el_accesorio)
    values (p_orden, v_i, v_cantidad, coalesce(nullif(btrim(coalesce(v_e->>'unidad', '')), ''), 'unid'), btrim(v_e->>'descripcion'),
            coalesce((v_e->>'incluye')::boolean, true));
  end loop;

  insert into public.ot_emitidas_en_sistema (orden_id, plantilla_ficha_id, emitida_por)
  values (p_orden, p_plantilla, public.usuario_actual());

  return p_orden;
end;
$$;
revoke all on function public.crear_ot_sin_cotizacion_en_el_sistema(uuid, text, uuid, uuid, uuid, uuid, public.tipo_trabajo_ot,
  public.prioridad_ot, text, text, date, date, date, uuid, text, text, text, bigint, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.crear_ot_sin_cotizacion_en_el_sistema(uuid, text, uuid, uuid, uuid, uuid, public.tipo_trabajo_ot,
  public.prioridad_ot, text, text, date, date, date, uuid, text, text, text, bigint, uuid, jsonb, jsonb) to authenticated;

comment on function public.crear_ot_sin_cotizacion_en_el_sistema(uuid, text, uuid, uuid, uuid, uuid, public.tipo_trabajo_ot,
  public.prioridad_ot, text, text, date, date, date, uuid, text, text, text, bigint, uuid, jsonb, jsonb) is
  'Administración crea en el sistema la OT sin cotización (garantía, reparación, trabajo directo): número de la serie, ficha técnica, accesorios y el PDF que arma el sistema. Nace en borrador y Gerencia la aprueba (migración 20261219100000).';

-- 2. La OT en borrador también se corrige ---------------------------------------
-- La de una cotización nace aprobada; la sin cotización espera a Gerencia en
-- borrador, y mientras tanto su ficha se corrige igual (antes la regla decía
-- «la OT ya está borrador»). El resto de la función es el de la migración
-- 20261218100000.
create or replace function public.la_ot_avanzo(p_orden uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_estado text;
  v_codigo text;
  v_emitida timestamptz;
begin
  if public.usuario_actual() is null or not public.puede_ver_orden(p_orden) then
    raise exception 'No tienes acceso a esa OT.' using errcode = 'insufficient_privilege';
  end if;
  select o.estado::text, public.normalizar_codigo_interno(u.codigo_interno)
    into v_estado, v_codigo
    from public.ordenes_trabajo o left join public.unidades u on u.id = o.unidad_id
   where o.id = p_orden;
  if v_estado is null then
    return 'la OT ya no está';
  end if;
  if v_estado not in ('BORRADOR', 'APROBADA', 'PROGRAMADA') then
    return 'la OT ya está ' || case v_estado
      when 'EN_PROCESO' then 'en proceso'
      when 'PAUSADA' then 'pausada'
      when 'CONTROL_CALIDAD' then 'en control de calidad'
      when 'TERMINADA' then 'terminada'
      when 'ENTREGADA' then 'entregada'
      when 'FACTURADA' then 'facturada'
      when 'ANULADA' then 'anulada'
      else lower(v_estado) end;
  end if;
  if exists (select 1 from public.ot_avances where orden_id = p_orden)
     or exists (select 1 from public.ot_etapa_reportes where orden_id = p_orden)
     or exists (select 1 from public.ot_actividad_avances where orden_id = p_orden and avance_pct > 0) then
    return 'el taller ya reportó avance';
  end if;
  -- La OT de una cotización se reporta por su código interno: el reporte
  -- diario y las etapas del código. Cuenta lo de después de emitirla, porque
  -- el código puede venir de una unidad con trabajos anteriores.
  select e.emitida_en into v_emitida from public.ot_emitidas_en_sistema e where e.orden_id = p_orden;
  if v_codigo is not null and v_emitida is not null then
    if exists (select 1 from public.reportes_diarios r
                where r.anulado_en is null and r.creado_en >= v_emitida
                  and public.normalizar_codigo_interno(r.codigo_interno) = v_codigo) then
      return 'el taller ya reportó avance del código ' || v_codigo;
    end if;
    -- La etapa puede ser de antes (el código ya era del cliente): cuenta la
    -- que se empezó o se cerró desde el día en que la OT se emitió, y la que
    -- se creó después de emitirla y ya tiene fecha real, aunque sea anterior.
    -- La de un trabajo anterior del mismo código que se cierra ahora también
    -- frena: el taller está trabajando ese código.
    if exists (select 1 from public.codigo_etapas ce
                where ce.quitada_en is null
                  and (ce.inicio_real >= (v_emitida at time zone 'America/Lima')::date
                       or ce.fin_real >= (v_emitida at time zone 'America/Lima')::date
                       or (ce.creado_en >= v_emitida and ce.inicio_real is not null))
                  and public.normalizar_codigo_interno(ce.codigo_interno) = v_codigo) then
      return 'ya empezó una etapa del código ' || v_codigo;
    end if;
  end if;
  if exists (select 1 from public.ot_accesorios where orden_id = p_orden and verificado) then
    return 'el taller ya dio visto bueno a un accesorio';
  end if;
  if exists (select 1 from public.ot_verificaciones where orden_id = p_orden and (avance_1 or avance_2)) then
    return 'ya hay pasos de la verificación marcados';
  end if;
  return null;
end;
$$;
revoke all on function public.la_ot_avanzo(uuid) from public, anon;
grant execute on function public.la_ot_avanzo(uuid) to authenticated;
