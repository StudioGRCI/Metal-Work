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

-- 0. Lo que esta migración necesita de antes -----------------------------------
-- Sin la corrección de la ficha (20261218100000) se crearía sin error y
-- fallaría al usarse: se detiene aquí, diciendo cuál falta.
do $$
begin
  if to_regprocedure('public.revisar_ficha_de_la_ot(jsonb,jsonb)') is null
     or to_regprocedure('public.corregir_ficha_de_la_ot(uuid,smallint,text,jsonb,jsonb,text,text,bigint)') is null then
    raise exception 'Falta la migración 20261218100000 (corregir la ficha de la OT): aplícala antes que esta.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'registrar_orden_sin_cotizacion' and pronamespace = 'public'::regnamespace) then
    raise exception 'Falta la migración 20261021110000 (la orden sin cotización): aplícala antes que esta.';
  end if;
end $$;

-- Las secciones 2 y 3 reemplazan enteras dos funciones que ya están en
-- producción (20261218100000). Cada una tiene que ser la que el repositorio
-- conoce: su texto de antes o el de después de esta migración, sin los `\r` de
-- un pegado desde Windows. Si alguna se cambió a mano en la base, la migración
-- se detiene en vez de pisar ese cambio sin que nadie lo vea.
do $$
declare
  conocidas constant jsonb := '{
    "la_ot_avanzo(uuid)": ["e18452d5f4420fba8237d1a34433185e", "0c7beb7f4f55d7bc46c13c0bd5e53ef0"],
    "corregir_ficha_de_la_ot(uuid,smallint,text,jsonb,jsonb,text,text,bigint)": ["ed7579cb770d22be263f9d2bbf6cb255", "3b436e13f3fd875990bf574a9957c3fe"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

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

-- 3. Corregir en borrador avisa solo a quien la aprueba ---------------------------
-- Con el punto 2, la ficha se corrige también en borrador. La función de la
-- migración 20261218100000 avisaba siempre a Diseño y al taller, y les llegaba
-- «Ficha corregida» de una OT que todavía no se les anunció y que no pueden
-- trabajar. En borrador el aviso va solo a Gerencia, que es quien la tiene por
-- aprobar. Lo demás de la función no cambia.
create or replace function public.corregir_ficha_de_la_ot(
  p_orden      uuid,
  p_version    smallint,
  p_motivo     text,
  p_ficha      jsonb,
  p_accesorios jsonb,
  p_ruta_pdf   text,
  p_nombre_pdf text,
  p_tamano_pdf bigint
)
returns smallint
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ot       record;
  v_actual   smallint;
  v_hecha    record;
  v_avanzo   text;
  v_adjunto  uuid;
  v_e        jsonb;
  v_seccion  text;
  v_anterior text;
  v_ns       integer := -1;
  v_nl       integer := 0;
  v_i        integer := 0;
  v_ficha_antes jsonb;
  v_acc_antes   jsonb;
  v_codigo   text;
  v_aviso    text;
  v_huella   text := md5(btrim(coalesce(p_motivo, '')) || '|' || coalesce(p_ficha, '[]'::jsonb)::text || '|' || coalesce(p_accesorios, '[]'::jsonb)::text);
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para corregir la ficha de la OT.' using errcode = 'insufficient_privilege';
  end if;

  -- La OT se toma: dos correcciones a la vez no se pisan.
  select o.id, o.numero, o.estado::text as estado, o.unidad_id into v_ot
    from public.ordenes_trabajo o where o.id = p_orden for update;
  if v_ot.id is null then
    raise exception 'Esa OT ya no está.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.ot_emitidas_en_sistema where orden_id = p_orden) then
    raise exception 'La OT % no se emitió en el sistema: su ficha es la del PDF con que se registró y no se corrige aquí.', v_ot.numero
      using errcode = 'check_violation';
  end if;
  -- El visto bueno de un accesorio o de un paso que llega mientras tanto
  -- espera a la corrección: sin esto, la corrección borraba el accesorio que
  -- el taller acababa de dar por montado.
  perform 1 from public.ot_accesorios where orden_id = p_orden for update;
  perform 1 from public.ot_verificaciones where orden_id = p_orden for update;

  -- La misma corrección otra vez (la respuesta se perdió y se volvió a pulsar):
  -- la misma persona con lo mismo. Con otro contenido no es la primera vez
  -- (otra pestaña, o cambió algo antes de reenviar), y se dice.
  select c.version, c.corregida_por, c.huella into v_hecha
    from public.ot_ficha_correcciones c
   where c.orden_id = p_orden and c.version = p_version;
  if v_hecha.version is not null then
    if v_hecha.corregida_por = public.usuario_actual() and v_hecha.huella = v_huella then
      raise exception 'La versión % de la OT % ya quedó guardada la primera vez que la enviaste.', p_version, v_ot.numero
        using errcode = 'unique_violation';
    end if;
    if v_hecha.corregida_por = public.usuario_actual() then
      raise exception 'La versión % de la OT % ya la guardaste antes con otro contenido: vuelve a abrir la corrección para ver lo último.',
        p_version, v_ot.numero using errcode = 'serialization_failure';
    end if;
    raise exception 'Mientras corregías, la ficha de la OT % pasó a la versión %: vuelve a abrir la corrección para ver lo último.',
      v_ot.numero, v_hecha.version using errcode = 'serialization_failure';
  end if;
  select coalesce(max(c.version), 1) into v_actual from public.ot_ficha_correcciones c where c.orden_id = p_orden;
  if p_version is distinct from (v_actual + 1)::smallint then
    raise exception 'Mientras corregías, la ficha de la OT % pasó a la versión %: vuelve a abrir la corrección para ver lo último.',
      v_ot.numero, v_actual using errcode = 'serialization_failure';
  end if;

  v_avanzo := public.la_ot_avanzo(p_orden);
  if v_avanzo is not null then
    if v_ot.estado = 'ANULADA' then
      raise exception 'La ficha de la OT % ya no se corrige: la OT está anulada.', v_ot.numero using errcode = 'check_violation';
    end if;
    raise exception 'La ficha de la OT % ya no se corrige: %. Lo que haya que cambiar se anota como observación en la OT.', v_ot.numero, v_avanzo
      using errcode = 'check_violation';
  end if;

  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escribe por qué se corrige la ficha: queda en la OT y en el PDF.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(p_motivo)) > 500 then
    raise exception 'El motivo pasa de 500 caracteres: acórtalo.' using errcode = 'check_violation';
  end if;
  perform public.revisar_ficha_de_la_ot(p_ficha, p_accesorios);
  if p_ruta_pdf is null or p_ruta_pdf not like 'ot/' || p_orden || '/%'
     or not exists (select 1 from storage.objects s
                     where s.bucket_id = 'adjuntos-ot' and s.name = p_ruta_pdf and s.owner_id = (auth.uid())::text) then
    raise exception 'El PDF de la versión nueva no llegó en su sitio: vuelve a intentar.' using errcode = 'check_violation';
  end if;

  -- Cómo estaban, para la historia.
  select coalesce(jsonb_agg(jsonb_build_object('seccion', f.seccion, 'etiqueta', f.etiqueta, 'detalle', f.detalle)
                            order by f.orden_seccion, f.orden_linea), '[]'::jsonb)
    into v_ficha_antes from public.ot_ficha_tecnica f where f.orden_id = p_orden;
  select coalesce(jsonb_agg(jsonb_build_object('descripcion', a.descripcion, 'cantidad', a.cantidad, 'unidad', a.unidad,
                                               'incluye', a.incluye_el_accesorio) order by a.orden), '[]'::jsonb)
    into v_acc_antes from public.ot_accesorios a where a.orden_id = p_orden;

  -- El PDF y los accesorios de la OT emitida solo cambian por aquí
  -- (`fn_el_pdf_de_la_ot_sale_de_su_ficha`, `fn_los_accesorios_salen_de_la_ficha`).
  perform set_config('mw.ficha_de_la_ot', p_orden::text, true);

  -- El PDF de la versión: el más nuevo de la OT es el que vale.
  insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values (p_orden, 'ORDEN', coalesce(nullif(btrim(p_nombre_pdf), ''), 'orden.pdf'), p_ruta_pdf, 'application/pdf',
          p_tamano_pdf, public.usuario_actual())
  returning id into v_adjunto;

  -- La ficha y los accesorios nuevos reemplazan a los de antes (que quedan en la corrección).
  delete from public.ot_ficha_tecnica where orden_id = p_orden;
  delete from public.ot_accesorios where orden_id = p_orden;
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
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    v_i := v_i + 1;
    insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion, incluye_el_accesorio)
    values (p_orden, v_i, coalesce(nullif(v_e->>'cantidad', '')::numeric, 1),
            coalesce(nullif(btrim(coalesce(v_e->>'unidad', '')), ''), 'unid'), btrim(v_e->>'descripcion'),
            coalesce((v_e->>'incluye')::boolean, true));
  end loop;

  perform set_config('mw.ficha_de_la_ot', '', true);

  insert into public.ot_ficha_correcciones (orden_id, version, motivo, ficha_anterior, accesorios_anteriores, adjunto_id, corregida_por, huella)
  values (p_orden, p_version, btrim(p_motivo), v_ficha_antes, v_acc_antes, v_adjunto, public.usuario_actual(), v_huella);

  -- En la historia de la OT (pestaña «Historial»), con su motivo: la tarjeta
  -- de la ficha lista además todas las versiones.
  perform public.ot_registrar_evento_interna(p_orden, 'DOCUMENTO',
    format('Ficha corregida a la versión %s. Motivo: %s', p_version, public.con_punto_final(btrim(p_motivo))),
    jsonb_build_object('version', p_version, 'adjunto_id', v_adjunto), null, public.usuario_actual());

  -- Quien trabaja con la ficha se entera: Diseño, el taller y Gerencia. La OT
  -- en borrador todavía no se le anunció a Diseño ni al taller (se les avisa
  -- cuando Gerencia la aprueba): ahí solo se entera quien la aprueba.
  select u.codigo_interno into v_codigo from public.unidades u where u.id = v_ot.unidad_id;
  v_aviso := format('Administración corrigió la ficha de la OT %s%s: versión %s. Motivo: %s',
                    v_ot.numero, coalesce(' (' || v_codigo || ')', ''), p_version, public.con_punto_final(btrim(p_motivo)));
  if v_ot.estado <> 'BORRADOR' then
    perform public.notificar_a_permiso('diseno.codigos', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
      '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());
    perform public.notificar_a_permiso('produccion.actividades', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
      '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());
  end if;
  perform public.notificar_a_permiso('ordenes.aprobar', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
    '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());

  return p_version;
end;
$$;
revoke all on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) from public, anon;
grant execute on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) to authenticated;

comment on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) is
  'Administración corrige la ficha y los accesorios de una OT emitida en el sistema mientras no avanzó: versión nueva con su motivo y su PDF, y aviso a Diseño, al taller y a Gerencia; en borrador, solo a Gerencia (migraciones 20261218100000 y 20261219100000).';

-- 4. El PDF de la OT hecha en el sistema sale de su ficha ----------------------------
-- La OT sin cotización conserva «Cambiar el PDF» para la que se subió en papel.
-- En la que se hizo en el sistema, subir otro PDF dejaba como vigente un papel
-- que ya no dice lo que dice su ficha, sin versión, sin motivo y sin aviso:
-- Gerencia aprueba mirando la ficha, y Diseño y el taller leen el PDF. Su PDF
-- cambia solo con «Corregir la ficha», que arma el de la versión nueva. Vale
-- también para la OT de una cotización emitida en el sistema, donde la pantalla
-- ya no lo ofrecía. En la emisión, el PDF entra antes que
-- `ot_emitidas_en_sistema`, así que no lo frena.
create or replace function public.fn_el_pdf_de_la_ot_sale_de_su_ficha()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_numero text;
begin
  if new.tipo <> 'ORDEN'
     or not exists (select 1 from public.ot_emitidas_en_sistema e where e.orden_id = new.orden_id)
     or current_setting('mw.ficha_de_la_ot', true) = new.orden_id::text then
    return new;
  end if;
  -- La anulada ya no cambia su PDF de ninguna forma: lo dice su propio disparador
  -- (`trg_la_orden_anulada_no_cambia_su_pdf`, que corre después de este), y no este,
  -- que mandaría a corregir una ficha que ya no se corrige.
  if exists (select 1 from public.ordenes_trabajo o where o.id = new.orden_id and o.estado = 'ANULADA') then
    return new;
  end if;
  select o.numero into v_numero from public.ordenes_trabajo o where o.id = new.orden_id;
  raise exception 'El PDF de la OT % lo arma el sistema con su ficha: para cambiarlo, usa «Corregir la ficha» en la OT.', v_numero
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_el_pdf_de_la_ot_sale_de_su_ficha() from public, anon, authenticated;

create or replace trigger trg_el_pdf_de_la_ot_sale_de_su_ficha before insert on public.ot_adjuntos
  for each row execute function public.fn_el_pdf_de_la_ot_sale_de_su_ficha();
