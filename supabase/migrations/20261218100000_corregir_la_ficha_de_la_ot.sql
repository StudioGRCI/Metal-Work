-- =============================================================================
-- CORREGIR LA FICHA DE LA OT MIENTRAS NO AVANZÓ
-- -----------------------------------------------------------------------------
-- Plan de las OT en el sistema, entrega 1, parte 2 (aprobado por StudioGRCI el
-- 2026-12-15): «Mientras la OT no avance, Administración puede corregir la
-- ficha; cada corrección queda en el historial y regenera el PDF con su número
-- de versión».
--
-- Hasta la parte 1 (migración 20261217100000) un error en la ficha de una OT
-- emitida en el sistema solo se arreglaba anulándola, y el número quedaba
-- anulado. Desde aquí:
--
--   · Se corrige solo la OT emitida en el sistema (la subida en papel se
--     corrige como siempre, subiendo el PDF corregido) y solo mientras el
--     taller no empezó: la OT sigue aprobada o programada, nadie reportó
--     avance (ni en la OT ni en el reporte diario de su código interno, que es
--     como reporta el taller la OT de una cotización), ni hay etapas del código
--     empezadas, ni visto bueno a un accesorio ni a un paso de verificación.
--     `la_ot_avanzo` dice por qué ya no, con palabras de la planta.
--   · La OT conserva su número y su código. Cambian la ficha y los accesorios,
--     y el PDF que arma el sistema con la versión: «Versión 2 · corregida el…».
--     El PDF de antes no se borra: queda como adjunto, y el nuevo es el que vale
--     (el más nuevo de la OT, como el corregido que se sube a mano).
--   · Cada corrección queda en `ot_ficha_correcciones` con su motivo, quién y
--     cuándo, y la ficha y los accesorios como estaban antes: la versión 1 se
--     puede leer siempre.
--   · Diseño, el taller y Gerencia reciben el aviso de la versión nueva, y la
--     corrección queda en la bitácora de la OT (pestaña «Historial»).
--   · Los accesorios de la OT emitida en el sistema salen de su ficha: ya no se
--     agregan ni se quitan por la ficha de taller (el visto bueno sí), solo con
--     la corrección. Si no, el PDF vigente dejaba de decir lo que hay que montar.
--   · El PDF de cada versión ya no se puede quitar (sección 5).
--
-- No cambia ni borra datos de antes: suma una tabla, sus funciones y dos
-- disparadores sobre `ot_adjuntos` y `ot_accesorios`. Las líneas de la ficha y
-- los accesorios que se reemplazan quedan en la corrección y en la auditoría.
-- =============================================================================

do $$
begin
  if to_regclass('public.ot_ficha_tecnica') is null or to_regclass('public.ot_emitidas_en_sistema') is null then
    raise exception 'Falta la OT creada en el sistema (migración 20261217100000): esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. Las correcciones de la ficha ----------------------------------------------
create table if not exists public.ot_ficha_correcciones (
  id                    uuid primary key default gen_random_uuid(),
  orden_id              uuid not null references public.ordenes_trabajo (id),
  -- La versión que nace con la corrección: la 2 es la primera corrección.
  version               smallint not null check (version >= 2),
  motivo                text not null check (char_length(btrim(motivo)) between 5 and 500),
  -- Cómo estaban antes, para leer cualquier versión (sin montos: la ve quien ve la OT).
  ficha_anterior        jsonb not null,
  accesorios_anteriores jsonb not null,
  -- El PDF de esta versión. Si alguien quita ese adjunto, la corrección se queda.
  adjunto_id            uuid references public.ot_adjuntos (id) on delete set null,
  corregida_por         uuid references public.usuarios (id) on delete set null,
  corregida_en          timestamptz not null default now(),
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  unique (orden_id, version)
);
-- Lo que trajo el envío (motivo, ficha y accesorios): el mismo envío repetido
-- se reconoce por esto, no solo por la versión y la persona.
alter table public.ot_ficha_correcciones add column if not exists huella text;

alter table public.ot_ficha_correcciones enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ot_ficha_correcciones' and policyname = 'ver_ot_ficha_correcciones') then
    create policy ver_ot_ficha_correcciones on public.ot_ficha_correcciones
      for select to authenticated using (public.puede_ver_orden(orden_id));
  end if;
end $$;
-- Se escribe solo al corregir (`corregir_ficha_de_la_ot`).
revoke all on public.ot_ficha_correcciones from public, anon, authenticated;
grant select on public.ot_ficha_correcciones to authenticated;
select public.activar_timestamps('ot_ficha_correcciones');
select public.activar_auditoria('ot_ficha_correcciones');
select public.activar_registro_de_prueba('ot_ficha_correcciones');

comment on table public.ot_ficha_correcciones is
  'Cada corrección de la ficha de una OT emitida en el sistema: versión, motivo, quién y cuándo, y cómo estaban la ficha y los accesorios antes (migración 20261218100000).';

-- 2. Si la OT ya avanzó, por qué ----------------------------------------------
-- null: la ficha todavía se corrige. Si no, el motivo, para decirlo en la OT.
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
  if v_estado not in ('APROBADA', 'PROGRAMADA') then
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

-- 3. Revisar la ficha y los accesorios que llegan --------------------------------
-- Lo mismo que revisa la emisión (migración 20261217100000), en un solo lugar
-- para la corrección.
create or replace function public.revisar_ficha_de_la_ot(p_ficha jsonb, p_accesorios jsonb)
returns void
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  v_e jsonb;
begin
  if p_ficha is null or jsonb_typeof(p_ficha) <> 'array' or jsonb_array_length(p_ficha) = 0 then
    raise exception 'La ficha técnica está vacía: elige una plantilla o escribe al menos una línea de lo que se fabrica.'
      using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_ficha) > 400 then
    raise exception 'La ficha técnica pasa de 400 líneas: júntalas por sección.' using errcode = 'check_violation';
  end if;
  if p_accesorios is not null and jsonb_typeof(p_accesorios) <> 'array' then
    raise exception 'Los accesorios no llegaron bien: vuelve a intentar.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(coalesce(p_accesorios, '[]'::jsonb)) > 200 then
    raise exception 'Los accesorios pasan de 200: revisa la lista.' using errcode = 'check_violation';
  end if;
  for v_e in select value from jsonb_array_elements(p_ficha) loop
    if jsonb_typeof(v_e) <> 'object' or btrim(coalesce(v_e->>'seccion', '')) = '' then
      raise exception 'Cada línea de la ficha técnica va en una sección: escribe su título.' using errcode = 'check_violation';
    end if;
    if btrim(coalesce(v_e->>'detalle', '')) = '' then
      raise exception 'Hay una línea sin detalle en la sección %: escríbelo o quita la línea.', upper(btrim(v_e->>'seccion'))
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(v_e->>'seccion')) > 120 or char_length(coalesce(v_e->>'etiqueta', '')) > 120 then
      raise exception 'El título de una sección o de una línea pasa de 120 caracteres: acórtalo.' using errcode = 'check_violation';
    end if;
    if char_length(v_e->>'detalle') > 2000 then
      raise exception 'Una línea de la sección % pasa de 2000 caracteres: pártela en dos.', upper(btrim(v_e->>'seccion'))
        using errcode = 'check_violation';
    end if;
  end loop;
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    if jsonb_typeof(v_e) <> 'object' or btrim(coalesce(v_e->>'descripcion', '')) = '' then
      raise exception 'Hay un accesorio sin descripción: escríbela o quítalo.' using errcode = 'check_violation';
    end if;
    if char_length(v_e->>'descripcion') > 300 or char_length(coalesce(v_e->>'unidad', '')) > 20 then
      raise exception 'El accesorio «%» es demasiado largo: acórtalo.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
    if coalesce(v_e->>'cantidad', '') <> '' and (v_e->>'cantidad') !~ '^\d{1,6}(\.\d{1,2})?$' then
      raise exception 'La cantidad del accesorio «%» va con hasta dos decimales, como 1 o 2.50.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
    if coalesce(v_e->>'cantidad', '') <> '' and (v_e->>'cantidad')::numeric <= 0 then
      raise exception 'La cantidad del accesorio «%» tiene que ser mayor que cero.', left(v_e->>'descripcion', 40) using errcode = 'check_violation';
    end if;
  end loop;
end;
$$;
-- Un ayudante de las funciones de la OT: nadie lo llama por la API.
revoke all on function public.revisar_ficha_de_la_ot(jsonb, jsonb) from public, anon, authenticated;

-- 4. Corregir la ficha ----------------------------------------------------------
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

  -- El PDF de la versión: el más nuevo de la OT es el que vale.
  insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values (p_orden, 'ORDEN', coalesce(nullif(btrim(p_nombre_pdf), ''), 'orden.pdf'), p_ruta_pdf, 'application/pdf',
          p_tamano_pdf, public.usuario_actual())
  returning id into v_adjunto;

  -- La ficha y los accesorios nuevos reemplazan a los de antes (que quedan en la corrección).
  -- Los accesorios de la OT emitida solo cambian por aquí (`fn_los_accesorios_salen_de_la_ficha`).
  perform set_config('mw.ficha_de_la_ot', p_orden::text, true);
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

  -- Quien trabaja con la ficha se entera: Diseño, el taller y Gerencia.
  select u.codigo_interno into v_codigo from public.unidades u where u.id = v_ot.unidad_id;
  v_aviso := format('Administración corrigió la ficha de la OT %s%s: versión %s. Motivo: %s',
                    v_ot.numero, coalesce(' (' || v_codigo || ')', ''), p_version, public.con_punto_final(btrim(p_motivo)));
  perform public.notificar_a_permiso('diseno.codigos', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
    '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());
  perform public.notificar_a_permiso('produccion.actividades', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
    '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());
  perform public.notificar_a_permiso('ordenes.aprobar', 'Ficha corregida: OT ' || v_ot.numero, v_aviso,
    '/ordenes/' || p_orden || '?version=' || p_version || '#ficha-tecnica', 'ordenes_trabajo', p_orden, public.usuario_actual());

  return p_version;
end;
$$;
revoke all on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) from public, anon;
grant execute on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) to authenticated;

comment on function public.corregir_ficha_de_la_ot(uuid, smallint, text, jsonb, jsonb, text, text, bigint) is
  'Administración corrige la ficha y los accesorios de una OT emitida en el sistema mientras no avanzó: versión nueva con su motivo y su PDF, y aviso a Diseño, al taller y a Gerencia (migración 20261218100000).';

-- 5. Los PDF de cada versión se quedan --------------------------------------
-- La OT dice cuál PDF vale (el último) y la historia guarda qué cambió en
-- cada versión: si se pudiera quitar el PDF de la versión 1 o de una
-- corrección, la historia nombraría un papel que ya no está y nadie podría
-- mostrar después qué se mandó a fabricar. La tarjeta de archivos de la OT
-- pedía «Quita el anterior»: con estos, ya no.
-- El de la versión 1 es el que nació con la emisión, en la misma transacción
-- (misma hora que `emitida_en`); el de cada corrección lo nombra su fila.
create or replace function public.versiones_de_los_pdf_de_la_ot(p_orden uuid)
returns table (adjunto uuid, version smallint)
language sql
stable
security invoker
set search_path to 'public'
as $$
  select a.id, 1::smallint
    from public.ot_emitidas_en_sistema e
    join public.ot_adjuntos a on a.orden_id = e.orden_id and a.tipo = 'ORDEN' and a.creado_en = e.emitida_en
   where e.orden_id = p_orden
     and not exists (select 1 from public.ot_ficha_correcciones c where c.adjunto_id = a.id)
  union all
  select c.adjunto_id, c.version
    from public.ot_ficha_correcciones c
   where c.orden_id = p_orden and c.adjunto_id is not null
$$;
revoke all on function public.versiones_de_los_pdf_de_la_ot(uuid) from public, anon;
grant execute on function public.versiones_de_los_pdf_de_la_ot(uuid) to authenticated;
comment on function public.versiones_de_los_pdf_de_la_ot(uuid) is
  'El PDF de cada versión de la ficha de una OT emitida en el sistema, para nombrarlos en la OT y que no se ofrezcan para quitar (migración 20261218100000).';

create or replace function public.fn_el_pdf_de_una_version_se_queda()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_version smallint;
  v_numero text;
begin
  if old.tipo <> 'ORDEN' then
    return old;
  end if;
  select c.version into v_version from public.ot_ficha_correcciones c where c.adjunto_id = old.id;
  if v_version is null and exists (select 1 from public.ot_emitidas_en_sistema e
                                    where e.orden_id = old.orden_id and e.emitida_en = old.creado_en) then
    v_version := 1;
  end if;
  if v_version is not null then
    select o.numero into v_numero from public.ordenes_trabajo o where o.id = old.orden_id;
    raise exception 'El PDF de la versión % de la OT % no se quita: es la historia de su ficha.', v_version, v_numero
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;
revoke all on function public.fn_el_pdf_de_una_version_se_queda() from public, anon, authenticated;

-- `create or replace`, no `drop … create`: un DROP cuelga el conector de Supabase.
create or replace trigger trg_el_pdf_de_una_version_se_queda before delete on public.ot_adjuntos
  for each row execute function public.fn_el_pdf_de_una_version_se_queda();

-- 6. Los accesorios de la OT emitida salen de su ficha --------------------------
-- La ficha de taller (Códigos internos › Ficha) dejaba agregar y quitar
-- accesorios: el PDF vigente ya no decía lo que hay que montar, y la
-- corrección siguiente borraba lo agregado sin decirlo. En la OT emitida en el
-- sistema se cambian solo con «Corregir la ficha»; el visto bueno del taller
-- sigue por la ficha de taller. En la emisión, los accesorios entran antes que
-- `ot_emitidas_en_sistema` (migración 20261217100000), así que no los frena.
create or replace function public.fn_los_accesorios_salen_de_la_ficha()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_orden uuid := coalesce(new.orden_id, old.orden_id);
  v_numero text;
begin
  -- Pasar un accesorio a otra OT cambia las dos: ni sale de una emitida ni
  -- entra a una emitida, ni siquiera dentro de una corrección.
  if tg_op = 'UPDATE' and new.orden_id is distinct from old.orden_id then
    select o.numero into v_numero
      from public.ot_emitidas_en_sistema e join public.ordenes_trabajo o on o.id = e.orden_id
     where e.orden_id in (old.orden_id, new.orden_id)
     order by (e.orden_id = old.orden_id) desc limit 1;
    if v_numero is not null then
      raise exception 'Un accesorio no se pasa de una OT a otra: los de la OT % salen de su ficha y se cambian con «Corregir la ficha».', v_numero
        using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.descripcion is not distinct from old.descripcion
     and new.cantidad is not distinct from old.cantidad and new.unidad is not distinct from old.unidad
     and new.incluye_el_accesorio is not distinct from old.incluye_el_accesorio then
    return new;
  end if;
  if not exists (select 1 from public.ot_emitidas_en_sistema e where e.orden_id = v_orden)
     or current_setting('mw.ficha_de_la_ot', true) = v_orden::text then
    return coalesce(new, old);
  end if;
  select o.numero into v_numero from public.ordenes_trabajo o where o.id = v_orden;
  raise exception 'Los accesorios de la OT % salen de su ficha: se cambian con «Corregir la ficha» en la OT, mientras el taller no empiece.', v_numero
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_los_accesorios_salen_de_la_ficha() from public, anon, authenticated;

create or replace trigger trg_los_accesorios_salen_de_la_ficha before insert or update or delete on public.ot_accesorios
  for each row execute function public.fn_los_accesorios_salen_de_la_ficha();

-- 7. ¿Esta corrección ya entró? -------------------------------------------------
-- Para la pantalla, antes de armar el PDF y cuando la respuesta se perdió:
-- 'misma' si quien pregunta ya guardó esa versión con lo mismo, 'otra' si la
-- guardó con otro contenido o la guardó otra persona, null si no está.
create or replace function public.correccion_de_la_ficha_guardada(
  p_orden uuid, p_version smallint, p_motivo text, p_ficha jsonb, p_accesorios jsonb
)
returns text
language sql
stable
security invoker
set search_path to 'public'
as $$
  select case
           when c.corregida_por = public.usuario_actual()
                and c.huella = md5(btrim(coalesce(p_motivo, '')) || '|' || coalesce(p_ficha, '[]'::jsonb)::text || '|' || coalesce(p_accesorios, '[]'::jsonb)::text)
             then 'misma'
           else 'otra'
         end
    from public.ot_ficha_correcciones c
   where c.orden_id = p_orden and c.version = p_version
$$;
revoke all on function public.correccion_de_la_ficha_guardada(uuid, smallint, text, jsonb, jsonb) from public, anon;
grant execute on function public.correccion_de_la_ficha_guardada(uuid, smallint, text, jsonb, jsonb) to authenticated;
