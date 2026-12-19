-- =============================================================================
-- CAMBIAR LOS ACCESORIOS DE LA OT CON EL TALLER YA EMPEZADO
-- -----------------------------------------------------------------------------
-- Plan «Crear las OT dentro del sistema», entrega 3, parte 3. StudioGRCI lo
-- decidió el 16/12/2026 en la tarjeta «¿Quién cambia un accesorio cuando el
-- taller ya empezó la OT?»: «Administración, en la entrega 3» — «Hoy queda
-- congelado y se anota como observación; en la entrega 3 Administración lo
-- cambia con aviso y «Enterado», como el cambio de cliente».
--
-- Hasta aquí los accesorios de una OT emitida en el sistema salían de su ficha
-- y solo cambiaban con «Corregir la ficha» mientras el taller no empezara
-- (migración 20261218100000). Con el taller trabajando quedaban congelados: si
-- el cliente pedía una luz más o ya no quería el toldo, el PDF que lee la
-- planta seguía diciendo lo de antes. Desde aquí:
--
--   · Administración (`ordenes.crear`, el mismo permiso de «Corregir la
--     ficha») cambia solo los accesorios —agregar, quitar, cambiar cantidad,
--     unidad, descripción o «incluye»— de la OT emitida en el sistema cuyo
--     taller ya empezó (`la_ot_avanzo` dice por qué) y que no está entregada,
--     facturada ni anulada. La ficha técnica no cambia por aquí. Antes de que
--     empiece el taller sigue «Corregir la ficha».
--   · El accesorio que ya tiene el visto bueno del taller también se cambia o
--     se quita: el cambiado pierde su visto bueno (lo que el taller dio por
--     montado ya no es lo que va), queda marcado para volver a revisarse en la
--     ficha de taller y el aviso lo dice. Si ese visto bueno era lo único que
--     decía que el taller empezó, no va por aquí: la OT volvería a «Aprobada».
--     Escribir lo mismo en mayúsculas no es un cambio. Los que no cambian conservan su
--     fila, con su visto bueno y su observación: el cambio va accesorio por
--     accesorio, no borra y vuelve a crear la lista como la corrección.
--   · Cada cambio es una versión nueva de la ficha (`ot_ficha_correcciones`)
--     con su PDF, que pasa a ser el que vale; el de antes queda en los
--     archivos de la OT y no se quita.
--   · Aviso a todas las áreas que trabajan la unidad, también al celular, con
--     lo que se agregó, quitó y cambió y el motivo; cada puesto marca
--     «Enterado» una vez (la supervisión, por su área; Ventas, el vendedor de
--     la cotización de la OT), como en el cambio de cliente
--     (`frente_para_alinearse`, migración 20261226200000), y Administración
--     ve quién falta. Un cambio de accesorios no reemplaza al anterior: cada
--     uno dice lo suyo y pide su «Enterado».
--   · La franja del cambio va en la OT y en cada pantalla donde se trabaja la
--     unidad por su código interno.
--
-- No cambia ni borra datos de antes: suma dos tablas, sus funciones y el texto
-- del aviso de `fn_los_accesorios_salen_de_la_ficha`. Revisada con el check 578.
-- =============================================================================

do $$
declare
  v text;
begin
  if to_regclass('public.ot_ficha_correcciones') is null or to_regclass('public.ot_cambio_de_cliente_frentes') is null then
    raise exception 'Faltan «Corregir la ficha» (20261218100000) y el cambio de cliente (20261226200000): esta base no tiene las migraciones anteriores.';
  end if;
  -- Se reemplaza el texto de la función que guarda los accesorios de la OT
  -- emitida: si producción la cambió a mano, se detiene (skill esquema).
  select md5(replace(p.prosrc, E'\r', '')) into v
    from pg_proc p where p.oid = 'public.fn_los_accesorios_salen_de_la_ficha()'::regprocedure;
  -- La de la 20261218100000, o la de aquí si ya se aplicó.
  if v not in ('b639f6d64b0344825a355a1b745e4922', '8575ff1fdce6c69ce57984827c78ecfa') then
    raise exception 'fn_los_accesorios_salen_de_la_ficha cambió en esta base (md5 %): revisa antes de reemplazarla.', v;
  end if;
end $$;

-- 1. El cambio y quién se alineó ---------------------------------------------------

create table if not exists public.ot_cambios_de_accesorios (
  id             uuid primary key default gen_random_uuid(),
  orden_id       uuid not null references public.ordenes_trabajo(id),
  -- La versión de la ficha que nació con el cambio, con su PDF.
  version        smallint not null check (version >= 2),
  correccion_id  uuid references public.ot_ficha_correcciones(id),
  motivo         text not null check (char_length(btrim(motivo)) between 5 and 450),
  -- Lo que cambió, tal como lo leyó el aviso: {agregados, quitados, cambiados}.
  cambios        jsonb not null,
  aviso          text not null,
  -- Lo que trajo el envío: el mismo envío repetido se reconoce por esto.
  huella         text not null,
  creado_por     uuid not null references public.usuarios(id),
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (orden_id, version)
);

comment on table public.ot_cambios_de_accesorios is
  'Cada cambio de accesorios de una OT emitida en el sistema con el taller ya empezado, con el aviso que recibieron las áreas (migración 20261229100000).';

-- El motivo va hasta 450: con «Cambio de accesorios con el taller empezado: »
-- delante cabe en los 500 de la historia de la ficha. Una base que ya tenía la
-- tabla con el tope de 500 lo recibe aquí.
do $$
begin
  if exists (select 1 from pg_constraint c
              where c.conrelid = 'public.ot_cambios_de_accesorios'::regclass
                and c.conname = 'ot_cambios_de_accesorios_motivo_check'
                and (pg_get_constraintdef(c.oid) not like '%450%' or not c.convalidated)) then
    alter table public.ot_cambios_de_accesorios drop constraint ot_cambios_de_accesorios_motivo_check;
    alter table public.ot_cambios_de_accesorios
      add constraint ot_cambios_de_accesorios_motivo_check check (char_length(btrim(motivo)) between 5 and 450);
  end if;
end $$;

-- El accesorio que perdió su visto bueno por un cambio lo dice hasta que se lo
-- vuelvan a dar en la ficha de taller: sin esto no se distinguía del que nunca
-- lo tuvo, y nadie sabía que quedaba por revisar.
alter table public.ot_accesorios add column if not exists vuelve_a_revisarse_desde timestamptz;
comment on column public.ot_accesorios.vuelve_a_revisarse_desde is
  'Cuándo un cambio de accesorios con el taller empezado le quitó el visto bueno; se vacía al dárselo otra vez (migración 20261229100000).';

create or replace function public.fn_el_accesorio_se_volvio_a_revisar()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  -- Solo el cambio de accesorios lo pone (con la marca de su OT, desde su
  -- función); nadie lo escribe a mano por la API, ni al agregar uno.
  if tg_op = 'INSERT' then
    new.vuelve_a_revisarse_desde := null;
    return new;
  end if;
  if new.vuelve_a_revisarse_desde is distinct from old.vuelve_a_revisarse_desde
     and (current_user in ('authenticated', 'anon', 'service_role')
          or coalesce(current_setting('mw.ficha_de_la_ot', true), '') is distinct from new.orden_id::text) then
    new.vuelve_a_revisarse_desde := old.vuelve_a_revisarse_desde;
  end if;
  if new.verificado and not coalesce(old.verificado, false) then
    new.vuelve_a_revisarse_desde := null;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_el_accesorio_se_volvio_a_revisar() from public, anon, authenticated;
create or replace trigger trg_el_accesorio_se_volvio_a_revisar
  before insert or update on public.ot_accesorios
  for each row execute function public.fn_el_accesorio_se_volvio_a_revisar();

create table if not exists public.ot_cambio_de_accesorios_frentes (
  id             uuid primary key default gen_random_uuid(),
  cambio_id      uuid not null references public.ot_cambios_de_accesorios(id),
  frente         text not null,
  nombre         text not null,
  enterado_por   uuid references public.usuarios(id),
  enterado_en    timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (cambio_id, frente),
  check ((enterado_por is null) = (enterado_en is null))
);

comment on table public.ot_cambio_de_accesorios_frentes is
  'Los puestos que tenían que alinearse con un cambio de accesorios y quién de cada uno marcó «Enterado».';

-- Índices: (orden_id, version) ya lo cubre el `unique` (la OT busca sus cambios
-- por su id, criterio b); (cambio_id, frente), el suyo. Las llaves a usuarios y
-- a la corrección no se filtran ni su padre se borra: sin índice (skill datos).

alter table public.ot_cambios_de_accesorios enable row level security;
alter table public.ot_cambio_de_accesorios_frentes enable row level security;

revoke all on public.ot_cambios_de_accesorios, public.ot_cambio_de_accesorios_frentes from public, anon, authenticated;
-- Se escriben solo por sus funciones (`security definer`); la gente los lee.
grant select on public.ot_cambios_de_accesorios, public.ot_cambio_de_accesorios_frentes to authenticated;

select public.activar_timestamps('ot_cambios_de_accesorios');
select public.activar_timestamps('ot_cambio_de_accesorios_frentes');
select public.activar_auditoria('ot_cambios_de_accesorios');
select public.activar_auditoria('ot_cambio_de_accesorios_frentes');
select public.activar_registro_de_prueba('ot_cambios_de_accesorios');
select public.activar_registro_de_prueba('ot_cambio_de_accesorios_frentes');

-- Quién ve un cambio: la oficina que emite la OT, quien ve la OT y cada puesto
-- que tenía que alinearse (Almacén, Requerimientos y Trámites no ven la OT, pero
-- trabajan la unidad por su código). El aviso no lleva cliente ni montos.
create or replace function public.puede_ver_cambio_de_accesorios(p_cambio uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select public.es_admin()
      or public.tiene_permiso('ordenes.crear')
      or exists (select 1 from public.ot_cambios_de_accesorios c
                  where c.id = p_cambio
                    and (c.creado_por = public.usuario_actual() or public.puede_ver_orden(c.orden_id)))
      or exists (select 1 from public.ot_cambio_de_accesorios_frentes f
                   join public.frente_para_alinearse(public.usuario_actual()) m on m.frente = f.frente
                  where f.cambio_id = p_cambio);
$$;

revoke all on function public.puede_ver_cambio_de_accesorios(uuid) from public, anon;
grant execute on function public.puede_ver_cambio_de_accesorios(uuid) to authenticated;

do $$
declare
  t text;
  accion text;
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'ot_cambios_de_accesorios' and policyname = 'ver_cambios_de_accesorios') then
    create policy ver_cambios_de_accesorios on public.ot_cambios_de_accesorios
      for select to authenticated using (public.puede_ver_cambio_de_accesorios(id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'ot_cambio_de_accesorios_frentes' and policyname = 'ver_frentes_del_cambio_de_accesorios') then
    create policy ver_frentes_del_cambio_de_accesorios on public.ot_cambio_de_accesorios_frentes
      for select to authenticated using (public.puede_ver_cambio_de_accesorios(cambio_id));
  end if;
  -- Las de escribir, explícitas y cerradas: solo escriben sus funciones.
  foreach t in array array['ot_cambios_de_accesorios', 'ot_cambio_de_accesorios_frentes'] loop
    foreach accion in array array['insert', 'update', 'delete'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t
                      and policyname = 'nadie_' || accion || '_por_fuera') then
        execute format('create policy %I on public.%I for %s to authenticated %s',
          'nadie_' || accion || '_por_fuera', t, accion,
          case accion when 'insert' then 'with check (false)'
                      when 'update' then 'using (false) with check (false)'
                      else 'using (false)' end);
      end if;
    end loop;
  end loop;
end $$;

-- 2. Los accesorios de la OT emitida: el mensaje nombra el camino nuevo ---------
-- Igual que en la 20261218100000, con el texto que dice qué hacer con el taller
-- ya empezado.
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
      raise exception 'Un accesorio no se pasa de una OT a otra: los de la OT % salen de su ficha y se cambian en la OT, con «Corregir la ficha» o, con el taller ya empezado, con «Cambiar accesorios».', v_numero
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
  raise exception 'Los accesorios de la OT % salen de su ficha: se cambian en la OT, con «Corregir la ficha» mientras el taller no empiece o con «Cambiar accesorios» cuando ya empezó.', v_numero
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_los_accesorios_salen_de_la_ficha() from public, anon, authenticated;

-- 3. Cambiar los accesorios ----------------------------------------------------------
-- `p_accesorios`: la lista como queda, en su orden. Cada uno trae el `id` de su
-- fila si ya estaba en la OT; sin `id`, es nuevo. El que falta de la lista se
-- quita. La aplicación arma el PDF de la versión nueva con esta lista y lo
-- sube antes; aquí queda como el que vale.
create or replace function public.cambiar_accesorios_de_la_ot(
  p_orden      uuid,
  p_version    smallint,
  p_motivo     text,
  p_accesorios jsonb,
  p_ruta_pdf   text,
  p_nombre_pdf text,
  p_tamano_pdf bigint
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo         uuid := public.usuario_actual();
  v_ot         record;
  v_hecho      record;
  v_actual     smallint;
  v_avanzo     text;
  v_e          jsonb;
  v_a          public.ot_accesorios%rowtype;
  v_ids        uuid[] := '{}';
  v_id         uuid;
  v_i          integer := 0;
  v_desc       text;
  v_cant       numeric;
  v_uni        text;
  v_inc        boolean;
  v_agregados  jsonb := '[]'::jsonb;
  v_quitados   jsonb := '[]'::jsonb;
  v_cambiados  jsonb := '[]'::jsonb;
  v_ficha      jsonb;
  v_acc_antes  jsonb;
  v_adjunto    uuid;
  v_correccion uuid;
  v_cambio     uuid;
  v_codigo     text;
  v_quien      text;
  v_resumen    text;
  v_aviso      text;
  v_titulo     text;
  v_huella     text := md5('accesorios|' || btrim(coalesce(p_motivo, '')) || '|' || coalesce(p_accesorios, '[]'::jsonb)::text);
begin
  if v_yo is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para cambiar los accesorios de la OT.' using errcode = 'insufficient_privilege';
  end if;

  -- La OT se toma: dos cambios (o un cambio y una corrección) a la vez no se pisan.
  select o.id, o.numero, o.estado::text as estado, o.unidad_id, o.cotizacion_pdf_id into v_ot
    from public.ordenes_trabajo o where o.id = p_orden for update;
  if v_ot.id is null or not public.puede_ver_orden(p_orden) then
    raise exception 'Esa OT ya no está.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.ot_emitidas_en_sistema where orden_id = p_orden) then
    raise exception 'La OT % no se emitió en el sistema: sus accesorios se llevan en la ficha de taller, como siempre.', v_ot.numero
      using errcode = 'check_violation';
  end if;
  if v_ot.estado in ('ENTREGADA', 'FACTURADA', 'ANULADA') then
    raise exception 'Los accesorios de la OT % ya no cambian: la OT está %.', v_ot.numero,
      case v_ot.estado when 'ENTREGADA' then 'entregada' when 'FACTURADA' then 'facturada' else 'anulada' end
      using errcode = 'check_violation';
  end if;
  -- El visto bueno que llega mientras tanto espera al cambio, y el cambio ve
  -- el que ya entró.
  perform 1 from public.ot_accesorios where orden_id = p_orden for update;

  -- El mismo cambio otra vez (la respuesta se perdió y se volvió a pulsar): la
  -- misma persona con lo mismo. Con otro contenido no es la primera vez.
  select c.id, c.creado_por, c.huella into v_hecho
    from public.ot_cambios_de_accesorios c where c.orden_id = p_orden and c.version = p_version;
  if v_hecho.id is not null then
    if v_hecho.creado_por = v_yo and v_hecho.huella = v_huella then
      raise exception 'El cambio de accesorios de la OT % ya quedó guardado la primera vez que lo enviaste.', v_ot.numero
        using errcode = 'unique_violation';
    end if;
    -- La misma persona con otro contenido (lo cambió antes de volver a pulsar,
    -- o lo guardó desde otra pestaña): lo primero entró y lo de aquí no.
    if v_hecho.creado_por = v_yo then
      raise exception 'El cambio de accesorios de la OT % ya quedó guardado la primera vez que lo enviaste (versión %), desde esta u otra pestaña: lo de esta pantalla no se guardó. Abre la OT para ver cómo quedó.',
        v_ot.numero, p_version using errcode = 'unique_violation';
    end if;
    raise exception 'Mientras cambiabas los accesorios, la ficha de la OT % pasó a la versión %: vuelve a abrir el cambio para ver lo último.',
      v_ot.numero, p_version using errcode = 'serialization_failure';
  end if;
  select coalesce(max(f.version), 1) into v_actual from public.ot_ficha_correcciones f where f.orden_id = p_orden;
  if p_version is distinct from (v_actual + 1)::smallint then
    raise exception 'Mientras cambiabas los accesorios, la ficha de la OT % pasó a la versión %: vuelve a abrir el cambio para ver lo último.',
      v_ot.numero, v_actual using errcode = 'serialization_failure';
  end if;

  -- Antes de que empiece el taller, el camino es «Corregir la ficha».
  v_avanzo := public.la_ot_avanzo(p_orden);
  if v_avanzo is null then
    raise exception 'El taller todavía no empezó la OT %: sus accesorios se cambian con «Corregir la ficha».', v_ot.numero
      using errcode = 'check_violation';
  end if;

  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escribe por qué cambian los accesorios: llega a todas las áreas y queda en el PDF.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(p_motivo)) > 450 then
    raise exception 'El motivo pasa de 450 caracteres: acórtalo.' using errcode = 'check_violation';
  end if;
  -- Las mismas reglas de cada accesorio que la emisión y la corrección (la
  -- ficha no viene: va una línea cualquiera para que la revise igual).
  perform public.revisar_ficha_de_la_ot('[{"seccion": "ACCESORIOS", "detalle": "-"}]'::jsonb, coalesce(p_accesorios, '[]'::jsonb));

  -- Los que ya estaban: que sean de esta OT y vengan una vez.
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    if nullif(btrim(coalesce(v_e->>'id', '')), '') is null then
      continue;
    end if;
    if (v_e->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Los accesorios no llegaron bien: vuelve a abrir el cambio.' using errcode = 'check_violation';
    end if;
    v_id := (v_e->>'id')::uuid;
    if v_id = any (v_ids) then
      raise exception 'Un accesorio va dos veces en la lista: vuelve a abrir el cambio.' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.ot_accesorios a where a.id = v_id and a.orden_id = p_orden) then
      raise exception 'Un accesorio de la lista ya no está en la OT %: vuelve a abrir el cambio para ver lo último.', v_ot.numero
        using errcode = 'serialization_failure';
    end if;
    v_ids := v_ids || v_id;
  end loop;

  -- Cómo estaban, para la historia de la ficha.
  select coalesce(jsonb_agg(jsonb_build_object('seccion', f.seccion, 'etiqueta', f.etiqueta, 'detalle', f.detalle)
                            order by f.orden_seccion, f.orden_linea), '[]'::jsonb)
    into v_ficha from public.ot_ficha_tecnica f where f.orden_id = p_orden;
  select coalesce(jsonb_agg(jsonb_build_object('descripcion', a.descripcion, 'cantidad', a.cantidad, 'unidad', a.unidad,
                                               'incluye', a.incluye_el_accesorio) order by a.orden), '[]'::jsonb)
    into v_acc_antes from public.ot_accesorios a where a.orden_id = p_orden;

  perform set_config('mw.ficha_de_la_ot', p_orden::text, true);

  -- Los que se quitan.
  for v_a in select * from public.ot_accesorios a
              where a.orden_id = p_orden and not (a.id = any (v_ids)) order by a.orden loop
    v_quitados := v_quitados || jsonb_build_object('descripcion', v_a.descripcion, 'cantidad', v_a.cantidad, 'unidad', v_a.unidad,
                                                   'incluye', v_a.incluye_el_accesorio, 'tenia_visto_bueno', v_a.verificado,
                                                   'observacion', v_a.observacion);
    delete from public.ot_accesorios where id = v_a.id;
  end loop;

  -- Los que se quedan (con su visto bueno) y los nuevos, en el orden de la lista.
  for v_e in select value from jsonb_array_elements(coalesce(p_accesorios, '[]'::jsonb)) loop
    v_i := v_i + 1;
    -- En un renglón: el PDF, el aviso y la ficha lo dicen así, y el visto bueno
    -- compara lo que la ficha mostraba (el navegador manda «\r\n» por «\n»).
    -- Los espacios que trae lo pegado de WhatsApp, Word o un PDF (duro, fino,
    -- angosto, ideográfico…) cuentan como espacio: la clase va escrita, la misma
    -- que el `\s` de JavaScript en la pantalla, y no depende de la configuración
    -- regional del servidor como el `\s` de Postgres.
    v_desc := btrim(regexp_replace(v_e->>'descripcion', '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'));
    v_cant := coalesce(nullif(v_e->>'cantidad', '')::numeric, 1);
    v_uni := coalesce(nullif(btrim(coalesce(v_e->>'unidad', '')), ''), 'unid');
    v_inc := coalesce((v_e->>'incluye')::boolean, true);
    if nullif(btrim(coalesce(v_e->>'id', '')), '') is null then
      insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion, incluye_el_accesorio)
      values (p_orden, v_i, v_cant, v_uni, v_desc, v_inc);
      v_agregados := v_agregados || jsonb_build_object('descripcion', v_desc, 'cantidad', v_cant, 'unidad', v_uni, 'incluye', v_inc);
      continue;
    end if;
    select * into v_a from public.ot_accesorios where id = (v_e->>'id')::uuid;
    -- La OT y su PDF lo dicen en mayúsculas: escribirlo igual en mayúsculas no
    -- es un cambio (le quitaría el visto bueno y avisaría por nada). NFKC, como
    -- la pantalla: la ligadura «ﬁ» de un PDF pegado es «fi».
    if upper(btrim(regexp_replace(normalize(v_a.descripcion, NFKC), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')))
       = upper(btrim(regexp_replace(normalize(v_desc, NFKC), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'))) then
      v_desc := v_a.descripcion;
    end if;
    if v_a.descripcion is distinct from v_desc or v_a.cantidad is distinct from v_cant
       or v_a.unidad is distinct from v_uni or v_a.incluye_el_accesorio is distinct from v_inc then
      v_cambiados := v_cambiados || jsonb_build_object(
        'antes', jsonb_build_object('descripcion', v_a.descripcion, 'cantidad', v_a.cantidad, 'unidad', v_a.unidad, 'incluye', v_a.incluye_el_accesorio),
        'despues', jsonb_build_object('descripcion', v_desc, 'cantidad', v_cant, 'unidad', v_uni, 'incluye', v_inc),
        'tenia_visto_bueno', v_a.verificado);
      -- Lo que el taller dio por montado ya no es lo que va: vuelve a revisarlo.
      update public.ot_accesorios
         set descripcion = v_desc, cantidad = v_cant, unidad = v_uni, incluye_el_accesorio = v_inc,
             verificado = false, verificado_en = null, verificado_por = null,
             vuelve_a_revisarse_desde = case when v_a.verificado then now() else v_a.vuelve_a_revisarse_desde end
       where id = v_a.id;
    end if;
    update public.ot_accesorios set orden = v_i where id = v_a.id and orden is distinct from v_i;
  end loop;

  if jsonb_array_length(v_agregados) + jsonb_array_length(v_quitados) + jsonb_array_length(v_cambiados) = 0 then
    raise exception 'No cambiaste ningún accesorio: agrega, quita o cambia lo que haga falta antes de guardar.' using errcode = 'check_violation';
  end if;

  -- Si ese visto bueno era lo único que decía que el taller empezó, la OT
  -- volvería a «Aprobada» (migración 20261221100000) con el cambio a medias:
  -- ese caso sigue el camino de antes del taller. Se mira lo que mirará el
  -- recálculo del estado, que es diferido y corre al cerrar la transacción:
  -- aquí dentro la OT todavía dice «en proceso» (`la_ot_avanzo` no sirve).
  select string_agg('«' || upper(x) || '»', ', ') into v_resumen
    from (select q->>'descripcion' as x from jsonb_array_elements(v_quitados) q where (q->>'tenia_visto_bueno')::boolean
          union all
          select c->'antes'->>'descripcion' from jsonb_array_elements(v_cambiados) c where (c->>'tenia_visto_bueno')::boolean) t;
  if v_resumen is not null
     and exists (select 1 from public.ordenes_trabajo o
                  where o.id = p_orden and o.estado_segun is not null and o.estado_segun not in ('A_MANO', 'ACTA', 'REABIERTA'))
     and not coalesce((select r.empezo or r.termino or r.salio from public.ot_lo_registrado(p_orden) r limit 1), false) then
    raise exception 'El visto bueno de % es lo único que el taller registró en la OT %: si lo cambias o lo quitas, la OT vuelve a «Aprobada». Primero quítale el visto bueno en la ficha de taller y después cambia los accesorios con «Corregir la ficha».',
      v_resumen, v_ot.numero using errcode = 'check_violation';
  end if;

  if p_ruta_pdf is null or p_ruta_pdf not like 'ot/' || p_orden || '/%'
     or not exists (select 1 from storage.objects s
                     where s.bucket_id = 'adjuntos-ot' and s.name = p_ruta_pdf and s.owner_id = (auth.uid())::text) then
    raise exception 'El PDF de la versión nueva no llegó en su sitio: vuelve a intentar.' using errcode = 'check_violation';
  end if;

  -- El PDF de la versión: el más nuevo de la OT es el que vale.
  insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values (p_orden, 'ORDEN', coalesce(nullif(btrim(p_nombre_pdf), ''), 'orden.pdf'), p_ruta_pdf, 'application/pdf', p_tamano_pdf, v_yo)
  returning id into v_adjunto;
  perform set_config('mw.ficha_de_la_ot', '', true);

  insert into public.ot_ficha_correcciones (orden_id, version, motivo, ficha_anterior, accesorios_anteriores, adjunto_id, corregida_por, huella)
  values (p_orden, p_version, left('Cambio de accesorios con el taller empezado: ' || public.con_punto_final(btrim(p_motivo)), 500),
          v_ficha, v_acc_antes, v_adjunto, v_yo, v_huella)
  returning id into v_correccion;

  -- Lo que cambió, como lo lee la planta.
  select concat_ws('; ',
           (select 'se agrega ' || string_agg(format('%s (%s %s%s)', upper(x->>'descripcion'), trim_scale((x->>'cantidad')::numeric), x->>'unidad',
                                                     case when (x->>'incluye')::boolean then '' else ', no incluye' end), ', ')
              from jsonb_array_elements(v_agregados) x having count(*) > 0),
           (select 'se quita ' || string_agg(upper(x->>'descripcion')
                                             || case when (x->>'tenia_visto_bueno')::boolean then ' (tenía el visto bueno del taller: si ya está montado, se retira)' else '' end, ', ')
              from jsonb_array_elements(v_quitados) x having count(*) > 0),
           (select 'cambia ' || string_agg(format('%s (%s)', upper(x->'despues'->>'descripcion'), concat_ws(', ',
                      case when x->'antes'->>'descripcion' is distinct from x->'despues'->>'descripcion'
                           then 'antes «' || upper(x->'antes'->>'descripcion') || '»' end,
                      case when (x->'antes'->>'cantidad')::numeric is distinct from (x->'despues'->>'cantidad')::numeric
                             or x->'antes'->>'unidad' is distinct from x->'despues'->>'unidad'
                           then format('%s %s → %s %s', trim_scale((x->'antes'->>'cantidad')::numeric), x->'antes'->>'unidad',
                                       trim_scale((x->'despues'->>'cantidad')::numeric), x->'despues'->>'unidad') end,
                      case when (x->'antes'->>'incluye')::boolean is distinct from (x->'despues'->>'incluye')::boolean
                           then case when (x->'despues'->>'incluye')::boolean then 'ahora incluye' else 'ya no incluye' end end,
                      case when (x->>'tenia_visto_bueno')::boolean then 'perdió el visto bueno: hay que volver a dárselo en la ficha de taller' end)), ', ')
              from jsonb_array_elements(v_cambiados) x having count(*) > 0))
    into v_resumen;

  select u.codigo_interno into v_codigo from public.unidades u where u.id = v_ot.unidad_id;
  select r.nombre into v_quien from public.usuarios us join public.roles r on r.id = us.rol_id where us.id = v_yo;
  v_titulo := format('Cambiaron los accesorios de la OT %s', v_ot.numero);
  v_aviso := format('%s cambió los accesorios de la OT %s%s con el taller ya empezado: %s. Motivo: %s La ficha pasa a la versión %s, con su PDF nuevo.',
               coalesce(v_quien, 'Administración'), v_ot.numero,
               case when v_codigo is not null then format(' (código %s)', v_codigo) else '' end,
               v_resumen, public.con_punto_final(btrim(p_motivo)), p_version);

  insert into public.ot_cambios_de_accesorios (orden_id, version, correccion_id, motivo, cambios, aviso, huella, creado_por)
  values (p_orden, p_version, v_correccion, btrim(p_motivo),
          jsonb_build_object('agregados', v_agregados, 'quitados', v_quitados, 'cambiados', v_cambiados),
          v_aviso, v_huella, v_yo)
  returning id into v_cambio;

  -- Las áreas que trabajan la unidad, como en el cambio de cliente; de Ventas,
  -- el vendedor de la cotización de esta OT.
  insert into public.ot_cambio_de_accesorios_frentes (cambio_id, frente, nombre)
  select distinct on (f.frente) v_cambio, f.frente, f.nombre
    from public.usuarios us
    cross join lateral public.frente_para_alinearse(us.id) f
   where us.activo and us.id <> v_yo
     and (f.frente not like 'VENTAS:%'
          or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id = v_ot.cotizacion_pdf_id))
   order by f.frente;

  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select us.id, v_titulo, v_aviso, '/avisos/cambio-de-accesorios/' || v_cambio, 'ot_cambios_de_accesorios', v_cambio
    from public.usuarios us
   where us.activo and us.id <> v_yo
     and exists (select 1 from public.frente_para_alinearse(us.id) f
                  where f.frente not like 'VENTAS:%'
                     or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id = v_ot.cotizacion_pdf_id));

  -- En la historia de la OT (pestaña «Historial»).
  perform public.ot_registrar_evento_interna(p_orden, 'DOCUMENTO',
    format('Accesorios cambiados con el taller empezado (versión %s de la ficha): %s. Motivo: %s', p_version, v_resumen,
           public.con_punto_final(btrim(p_motivo))),
    jsonb_build_object('version', p_version, 'adjunto_id', v_adjunto, 'cambio_de_accesorios_id', v_cambio), null, v_yo);

  return v_cambio;
end;
$$;
revoke all on function public.cambiar_accesorios_de_la_ot(uuid, smallint, text, jsonb, text, text, bigint) from public, anon;
grant execute on function public.cambiar_accesorios_de_la_ot(uuid, smallint, text, jsonb, text, text, bigint) to authenticated;

comment on function public.cambiar_accesorios_de_la_ot(uuid, smallint, text, jsonb, text, text, bigint) is
  'Administración cambia los accesorios de una OT emitida en el sistema con el taller ya empezado: versión nueva de la ficha con su PDF, aviso a todas las áreas y «Enterado» por puesto (migración 20261229100000).';

-- ¿Este cambio ya entró? Para la pantalla cuando la respuesta se perdió: 'misma'
-- si quien pregunta ya guardó esa versión con lo mismo, 'mia' si la guardó con
-- otro contenido (lo cambió antes de volver a pulsar), 'otra' si la guardó otra
-- persona, nada si esa versión no es de un cambio de accesorios.
create or replace function public.cambio_de_accesorios_guardado(
  p_orden uuid, p_version smallint, p_motivo text, p_accesorios jsonb)
returns table (estado text, cambio uuid)
language sql
stable
security invoker
set search_path to 'public'
as $$
  select case when c.creado_por is distinct from public.usuario_actual() then 'otra'
              when c.huella = md5('accesorios|' || btrim(coalesce(p_motivo, '')) || '|' || coalesce(p_accesorios, '[]'::jsonb)::text)
              then 'misma' else 'mia' end,
         c.id
    from public.ot_cambios_de_accesorios c
   where c.orden_id = p_orden and c.version = p_version
$$;
revoke all on function public.cambio_de_accesorios_guardado(uuid, smallint, text, jsonb) from public, anon;
grant execute on function public.cambio_de_accesorios_guardado(uuid, smallint, text, jsonb) to authenticated;

-- 4. «Enterado» ---------------------------------------------------------------------

create or replace function public.marcar_enterado_de_los_accesorios(p_cambio uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_frente text;
  v_nombre text;
  v_fila   public.ot_cambio_de_accesorios_frentes%rowtype;
  c        public.ot_cambios_de_accesorios%rowtype;
  v_numero text;
begin
  if v_yo is null then raise exception 'Inicia sesión.'; end if;
  select f.frente, f.nombre into v_frente, v_nombre from public.frente_para_alinearse(v_yo) f;
  -- El cambio se toma: si los dos últimos marcan a la vez, el segundo espera y
  -- ve la marca del primero, y quien hizo el cambio recibe su aviso una vez.
  select * into c from public.ot_cambios_de_accesorios where id = p_cambio for update;
  if not found then raise exception 'No se encontró el cambio de accesorios.'; end if;
  select numero into v_numero from public.ordenes_trabajo where id = c.orden_id;
  if exists (select 1 from public.ordenes_trabajo where id = c.orden_id and estado = 'ANULADA') then
    raise exception 'La OT % se anuló: ya no hace falta marcar «Enterado».', v_numero;
  end if;
  select * into v_fila from public.ot_cambio_de_accesorios_frentes
   where cambio_id = p_cambio and frente = v_frente for update;
  if v_frente is null or not found then
    raise exception 'Tu puesto no está entre las áreas que se alinean con este cambio.';
  end if;

  -- Lo que es de esta persona se da por leído, lo haya marcado ella u otro de su puesto.
  update public.notificaciones set leida_en = now()
   where usuario_id = v_yo and origen_tabla = 'ot_cambios_de_accesorios' and origen_id = p_cambio and leida_en is null;

  if v_fila.enterado_en is not null then
    return v_nombre;  -- ya lo marcó alguien de su puesto: queda como estaba
  end if;
  update public.ot_cambio_de_accesorios_frentes set enterado_por = v_yo, enterado_en = now() where id = v_fila.id;

  if not exists (select 1 from public.ot_cambio_de_accesorios_frentes where cambio_id = p_cambio and enterado_en is null) then
    perform public.notificar_a_usuario(
      c.creado_por,
      format('Todas las áreas se alinearon con los accesorios de la OT %s', v_numero),
      format('Las áreas marcaron «Enterado» con el cambio de accesorios de la OT %s (versión %s de la ficha).', v_numero, c.version),
      '/avisos/cambio-de-accesorios/' || p_cambio, 'ot_cambios_de_accesorios', p_cambio, v_yo);
  end if;
  return v_nombre;
end;
$$;
revoke all on function public.marcar_enterado_de_los_accesorios(uuid) from public, anon;
grant execute on function public.marcar_enterado_de_los_accesorios(uuid) to authenticated;

-- 5. Lo que leen las pantallas --------------------------------------------------------

-- Los cambios de una OT, de un código interno o uno solo, con quién se alineó.
create or replace function public.cambios_de_accesorios(p_orden uuid default null, p_codigo text default null, p_cambio uuid default null)
returns table (
  id uuid, orden_id uuid, orden_numero text, codigo_interno text, version smallint,
  motivo text, cambios jsonb, aviso text, hecho_por text, hecho_por_puesto text, creado_en timestamptz,
  frentes jsonb, mi_frente text, me_toca boolean, ve_la_ot boolean, ot_anulada boolean)
language plpgsql
stable security definer rows 3
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_mi text;
begin
  if v_yo is null then return; end if;
  if p_orden is null and nullif(btrim(coalesce(p_codigo, '')), '') is null and p_cambio is null then return; end if;
  select f.frente into v_mi from public.frente_para_alinearse(v_yo) f;
  return query
  select c.id, c.orden_id, o.numero::text, un.codigo_interno::text, c.version,
         c.motivo, c.cambios, c.aviso,
         btrim(us.nombres || ' ' || us.apellidos), r.nombre::text, c.creado_en,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'frente', f.frente, 'nombre', f.nombre,
                     'enterado_en', f.enterado_en,
                     'enterado_por', case when ue.id is not null then btrim(ue.nombres || ' ' || ue.apellidos) end)
                     order by f.enterado_en is not null, f.nombre)
                     from public.ot_cambio_de_accesorios_frentes f
                     left join public.usuarios ue on ue.id = f.enterado_por
                    where f.cambio_id = c.id), '[]'::jsonb),
         (select f.nombre from public.ot_cambio_de_accesorios_frentes f where f.cambio_id = c.id and f.frente = v_mi),
         exists (select 1 from public.ot_cambio_de_accesorios_frentes f
                  where f.cambio_id = c.id and f.frente = v_mi and f.enterado_en is null)
           and o.estado <> 'ANULADA',
         public.puede_ver_orden(c.orden_id),
         o.estado = 'ANULADA'
    from public.ot_cambios_de_accesorios c
    join public.ordenes_trabajo o on o.id = c.orden_id
    left join public.unidades un on un.id = o.unidad_id
    left join public.usuarios us on us.id = c.creado_por
    left join public.roles r on r.id = us.rol_id
   where (p_cambio is null or c.id = p_cambio)
     and (p_orden is null or c.orden_id = p_orden)
     and (nullif(btrim(coalesce(p_codigo, '')), '') is null
          -- Como lo distingue la unidad: solo letras y números, sin mayúsculas.
          or upper(regexp_replace(btrim(coalesce(un.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g'))
             = upper(regexp_replace(btrim(p_codigo), '[^A-Za-z0-9]', '', 'g')))
     and public.puede_ver_cambio_de_accesorios(c.id)
   order by c.creado_en desc;
end;
$$;
revoke all on function public.cambios_de_accesorios(uuid, text, uuid) from public, anon;
grant execute on function public.cambios_de_accesorios(uuid, text, uuid) to authenticated;

-- Lo que le falta marcar a mi puesto, para «Te toca»: cuántos cambios y el más
-- antiguo, adonde lleva el enlace.
create or replace function public.cambios_de_accesorios_por_enterarme()
returns table (cantidad integer, primero uuid)
language sql
stable security definer rows 1
set search_path to 'public'
as $$
  select count(*)::integer,
         (array_agg(f.cambio_id order by c.creado_en))[1]
    from public.ot_cambio_de_accesorios_frentes f
    join public.ot_cambios_de_accesorios c on c.id = f.cambio_id
    join public.ordenes_trabajo o on o.id = c.orden_id
    join public.frente_para_alinearse(public.usuario_actual()) m on m.frente = f.frente
   where f.enterado_en is null
     and o.estado <> 'ANULADA';
$$;
revoke all on function public.cambios_de_accesorios_por_enterarme() from public, anon;
grant execute on function public.cambios_de_accesorios_por_enterarme() to authenticated;
