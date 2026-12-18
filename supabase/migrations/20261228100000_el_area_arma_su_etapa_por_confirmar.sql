-- =============================================================================
-- EL ÁREA ARMA SU ETAPA Y SU CRONOGRAMA SIN ESPERAR A RECURSOS HUMANOS
-- (entrega 5B del plan «áreas conectadas pero independientes», aprobado por
-- StudioGRCI con las recomendaciones el 2026-12-16; decisiones 1 y 5)
-- -----------------------------------------------------------------------------
-- Desde el 2026-12-01 Recursos Humanos reparte el trabajo de cada unidad entre
-- las áreas (una etapa por área, con su fecha comprometida) y el supervisor arma
-- dentro su cronograma de actividades (migraciones 20261201300000 y
-- 20261204200000). Dos veces el supervisor se quedaba esperando:
--
--   · SIN ETAPA NO HAY CRONOGRAMA (regla 9, AVISA). Si Recursos Humanos todavía
--     no le dio su etapa en un código, el supervisor no podía ordenar su
--     trabajo: «Las etapas de cada área las arma Recursos Humanos». Desde ahora
--     arma él la etapa de su área, con su inicio y su fecha, y queda «por
--     confirmar». Recursos Humanos la confirma tal cual, la ajusta (al
--     corregirla queda confirmada) o la quita; cualquiera de las tres cierra su
--     pendiente. Mientras tanto el supervisor la corrige y arma debajo su
--     cronograma. La fecha comprometida es la que pone Recursos Humanos: al
--     confirmarla, esa es su primera fecha (`fin_plan_inicial`).
--
--   · LA ACTIVIDAD FUERA DEL PLAZO (regla 10, AVISA). Una actividad que no cabía
--     en el plazo de su área no se guardaba hasta que Recursos Humanos ampliara
--     el plazo. Desde ahora se guarda, y el cronograma la muestra «fuera del
--     plazo» (se calcula al leer, comparando con la etapa: no se guarda). A
--     Recursos Humanos le queda el pendiente de la etapa: amplía el plazo, como
--     siempre, o dice que no lo amplía con su motivo (`rrhh_no_amplia_el_plazo`),
--     y al área le llega el aviso. El pendiente se cierra también solo cuando
--     ninguna actividad de la etapa queda fuera (el supervisor la ajustó o
--     Recursos Humanos amplió).
--
--   · LO PROVISIONAL NO MUEVE LA ENTREGA (decisión 5). La etapa por confirmar
--     no cuenta en el término del código (`codigo_termino_calculado`): con una
--     fecha que nadie revisó no se avisa a Administración ni a Gerencia que el
--     código pasa la entrega. Cuenta desde que Recursos Humanos la confirma.
--     Ampliar el plazo, o correrla porque se amplió la de antes, no la
--     confirma: sigue del área y por confirmar (`etapas.correr_sin_confirmar`).
--
-- Con su regla en FRENA, todo vuelve a lo de antes: el supervisor no arma la
-- etapa de su área y la actividad fuera del plazo no se guarda.
--
-- Quién ve qué no cambia: Recursos Humanos sigue siendo el dueño de las etapas
-- de arriba (ahora también de la que armó el área: la confirma, la mueve o la
-- quita), el supervisor arma lo de su área y Gerencia consulta.
-- =============================================================================

-- 0. La guarda: las funciones que se reescriben son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "guardar_etapa_de_area": "07bfd4fc557075a8f162071f20ea6b6f",
    "fn_actividad_cabe_en_su_etapa": "0bf10bc0b5f50706f064806b060afdad",
    "puede_tocar_etapa": "8df36cd46a434d3dbeb242063025cef0",
    "ampliar_plazo_de_etapa": "5e51c98f6f58ab5a47745dc89e2e84ea",
    "codigo_termino_calculado": "d2ecb0ba7ce369bc7b50e83b7543586a"
  }';
  f record;
begin
  for f in select p.proname, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in (select jsonb_object_keys(conocidas)) loop
    -- Volver a correr la migración encuentra su propio texto, que lleva esta marca.
    if f.huella <> conocidas->>f.proname and f.prosrc not like '%area-arma-su-etapa-2026-12-18%' then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
        f.proname, f.huella;
    end if;
  end loop;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname in (select jsonb_object_keys(conocidas))) <> 5 then
    raise exception 'Faltan funciones de las etapas: esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. Lo que la etapa guarda de esto --------------------------------------------------------------------
alter table public.codigo_etapas add column if not exists por_confirmar boolean not null default false;
alter table public.codigo_etapas add column if not exists confirmada_en timestamptz;
-- Sin índice: nadie filtra por quién confirmó, y el usuario no se borra.
alter table public.codigo_etapas add column if not exists confirmada_por uuid references public.usuarios(id);
alter table public.codigo_etapas add column if not exists plazo_no_ampliado_en timestamptz;
-- Sin índice: nadie filtra por quién decidió, y el usuario no se borra.
alter table public.codigo_etapas add column if not exists plazo_no_ampliado_por uuid references public.usuarios(id);
alter table public.codigo_etapas add column if not exists plazo_no_ampliado_motivo text;

comment on column public.codigo_etapas.por_confirmar is
  'La etapa de arriba que armó el supervisor de su área sin esperar a Recursos Humanos (regla 9). Deja de estarlo cuando Recursos Humanos la confirma o la corrige.';
comment on column public.codigo_etapas.confirmada_en is
  'Cuándo Recursos Humanos confirmó (o corrigió) la etapa que armó el área. Vacío en las que armó Recursos Humanos.';
comment on column public.codigo_etapas.plazo_no_ampliado_en is
  'La última vez que Recursos Humanos decidió no ampliar el plazo de la etapa por una actividad fuera de él (regla 10), con su motivo.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_codigo_etapas_por_confirmar') then
    alter table public.codigo_etapas add constraint ck_codigo_etapas_por_confirmar
      check (not por_confirmar or (padre_id is null and de_area));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ck_codigo_etapas_plazo_no_ampliado') then
    alter table public.codigo_etapas add constraint ck_codigo_etapas_plazo_no_ampliado
      check ((plazo_no_ampliado_en is null and plazo_no_ampliado_por is null and plazo_no_ampliado_motivo is null)
             or (plazo_no_ampliado_en is not null and char_length(plazo_no_ampliado_motivo) between 5 and 500));
  end if;
end $$;

-- 2. La etapa por confirmar se confirma, y lo de la confirmación no se cambia después -------------------
-- Recursos Humanos la confirma al guardarla con lo suyo (`guardar_etapa_codigo`
-- la deja `de_area = false`, «pasa a Recursos Humanos»). Va después de
-- `trg_codigo_etapas_primera_fecha` (orden por nombre) para que la primera
-- fecha comprometida sea la de Recursos Humanos y no la que propuso el área.
create or replace function public.fn_etapa_se_confirma()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'INSERT' then
    new.confirmada_en := null;
    new.confirmada_por := null;
    new.plazo_no_ampliado_en := null;
    new.plazo_no_ampliado_por := null;
    new.plazo_no_ampliado_motivo := null;
    return new;
  end if;
  if new.por_confirmar and not old.por_confirmar then
    raise exception 'Una etapa confirmada no vuelve a quedar por confirmar.' using errcode = 'check_violation';
  end if;
  if old.confirmada_en is not null and new.de_area and not old.de_area then
    raise exception 'La etapa «%» ya la confirmó Recursos Humanos: no vuelve a quedar en manos del área.', new.nombre
      using errcode = 'check_violation';
  end if;
  if old.por_confirmar and new.padre_id is null and not new.de_area
     and coalesce(current_setting('etapas.correr_sin_confirmar', true), '') = 'si' then
    -- Ampliar su plazo, o correrla porque se amplió la de antes, no es
    -- confirmarla: sigue del área y por confirmar (`ampliar_plazo_de_etapa`).
    new.de_area := true;
    new.confirmada_en := old.confirmada_en;
    new.confirmada_por := old.confirmada_por;
  elsif old.por_confirmar and new.padre_id is null and not new.de_area then
    new.por_confirmar := false;
    new.confirmada_en := now();
    new.confirmada_por := public.usuario_actual();
    new.fin_plan_inicial := new.fin_plan;
  else
    new.confirmada_en := old.confirmada_en;
    new.confirmada_por := old.confirmada_por;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_etapa_se_confirma() from public, anon, authenticated;

create or replace trigger trg_codigo_etapas_se_confirma
  before insert or update on public.codigo_etapas
  for each row execute function public.fn_etapa_se_confirma();

-- 3. Los pendientes de las dos reglas se cierran cuando el área ya no espera --------------------------
-- Una actividad fuera del plazo de su etapa: la misma cuenta que la pantalla
-- (`fueraDelPlazo` en src/lib/dominio/cronograma.ts).
create or replace function public.etapa_tiene_actividades_fuera_del_plazo(p_etapa uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select exists (
    select 1
      from public.codigo_etapas a
      join public.codigo_etapas p on p.id = a.padre_id
     where a.padre_id = p_etapa and a.quitada_en is null and p.quitada_en is null
       and ((p.inicio_plan is not null and (a.inicio_plan < p.inicio_plan or a.fin_plan < p.inicio_plan))
         or (p.fin_plan is not null and (a.fin_plan > p.fin_plan or a.inicio_plan > p.fin_plan))));
$$;
revoke all on function public.etapa_tiene_actividades_fuera_del_plazo(uuid) from public, anon, authenticated;

-- Security definer: cierra pendientes y avisa, y la tabla la escriben funciones
-- de la gente. Nunca detiene lo que se guarda: si no hay pendiente, no hace nada.
create or replace function public.fn_etapa_cierra_lo_que_esperaba()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_etapa uuid;
  v_area  text;
begin
  -- Regla 9: Recursos Humanos confirmó, corrigió o quitó la etapa que armó el área.
  if tg_op = 'UPDATE' and old.por_confirmar and (not new.por_confirmar or new.quitada_en is not null) then
    perform public.entre_areas_cerrar('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'ETAPA', new.id);
    -- El área que la armó: Recursos Humanos pudo cambiarle el área al confirmarla.
    select a.nombre into v_area from public.areas a where a.id = old.area_id;
    if not new.por_confirmar then
      perform public.avisar_area_de_la_etapa(old.area_id, new.codigo_interno,
        'Etapa confirmada: ' || new.nombre,
        'Recursos Humanos confirmó la etapa «' || new.nombre || '» que ' || coalesce(v_area, 'tu área') || ' armó en '
          || new.codigo_interno || coalesce(', del ' || to_char(new.inicio_plan, 'DD/MM/YYYY'), '')
          || coalesce(' al ' || to_char(new.fin_plan, 'DD/MM/YYYY'), '') || '.',
        new.id);
    elsif new.quitada_por is distinct from new.creado_por then
      perform public.avisar_area_de_la_etapa(old.area_id, new.codigo_interno,
        'Etapa no confirmada: ' || new.nombre,
        'Recursos Humanos quitó la etapa «' || new.nombre || '» que ' || coalesce(v_area, 'tu área') || ' armó por confirmar en '
          || new.codigo_interno || '. Queda en el historial.',
        new.id);
    end if;
  end if;

  -- Regla 10: la etapa ya no tiene actividades fuera de su plazo (o se quitó).
  -- Mientras Recursos Humanos amplía, la etapa se corre antes que sus
  -- actividades y a medio camino una de fuera podía caber: eso lo mira la
  -- ampliación al terminar (ampliar_plazo_de_etapa), no aquí.
  if coalesce(current_setting('etapas.correr_sin_confirmar', true), '') = 'si' then
    return null;
  end if;
  foreach v_etapa in array array_remove(array[
      case when new.padre_id is null then new.id else new.padre_id end,
      case when tg_op = 'UPDATE' and old.padre_id is distinct from new.padre_id then old.padre_id end], null) loop
    if exists (select 1 from public.pendientes_entre_areas p
                where p.regla_codigo = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD' and p.documento_tipo = 'ETAPA'
                  and p.documento_id = v_etapa and p.estado = 'ABIERTO')
       and (exists (select 1 from public.codigo_etapas e where e.id = v_etapa and e.quitada_en is not null)
            or not public.etapa_tiene_actividades_fuera_del_plazo(v_etapa)) then
      perform public.entre_areas_cerrar('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'ETAPA', v_etapa);
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_etapa_cierra_lo_que_esperaba() from public, anon, authenticated;

create or replace trigger trg_codigo_etapas_cierra_lo_que_esperaba
  after insert or update on public.codigo_etapas
  for each row execute function public.fn_etapa_cierra_lo_que_esperaba();

-- 4. Regla 10: la actividad fuera del plazo se guarda y le deja el pendiente a Recursos Humanos ---------
-- Pasa a `security definer` para llamar al candado (entre_areas_deja_seguir es
-- interna); `usuario_actual()` sigue siendo quien guarda. Lee la etapa con
-- `for update`, como pide el candado, para que la ampliación que llega a la vez
-- no deje un pendiente que nadie cierra.
create or replace function public.fn_actividad_cabe_en_su_etapa()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- area-arma-su-etapa-2026-12-18
declare
  v_padre public.codigo_etapas%rowtype;
  v_plazo text;
begin
  if new.padre_id is null or new.quitada_en is not null then
    return new;
  end if;
  -- Solo cuando la actividad nace o se mueven sus fechas o su etapa: marcar el
  -- avance real de una de antes no se frena aquí (el SET no basta: lo mira adentro).
  if tg_op = 'UPDATE'
     and new.inicio_plan is not distinct from old.inicio_plan
     and new.fin_plan is not distinct from old.fin_plan
     and new.padre_id is not distinct from old.padre_id then
    return new;
  end if;
  -- Ampliar el plazo corre la actividad con su etapa (ampliar_plazo_de_etapa,
  -- sección 9): la que cabía sigue dentro y la que el área guardó fuera sigue
  -- fuera, con su pendiente abierto. No se juzga otra vez, tampoco si la regla
  -- volvió a «Frena»: no es el área moviendo sus fechas.
  if tg_op = 'UPDATE' and coalesce(current_setting('etapas.correr_sin_confirmar', true), '') = 'si' then
    return new;
  end if;
  select * into v_padre from public.codigo_etapas where id = new.padre_id for update;
  if not found or (v_padre.inicio_plan is null and v_padre.fin_plan is null) then
    return new;
  end if;
  -- Con el plazo entero (inicio y fecha comprometida), la actividad va con sus
  -- dos fechas: sin ellas no entra al cronograma (lo exige la base, por
  -- cualquier puerta). Las etapas de antes con solo su fecha comprometida no
  -- tienen cronograma y siguen igual.
  if v_padre.inicio_plan is not null and v_padre.fin_plan is not null
     and (new.inicio_plan is null or new.fin_plan is null) then
    raise exception 'Pon el día en que empieza y el día en que termina «%»: así entra al cronograma de «%».',
      new.nombre, v_padre.nombre using errcode = 'check_violation';
  end if;
  v_plazo := case
    when v_padre.inicio_plan is not null and v_padre.fin_plan is not null then
      'va del ' || to_char(v_padre.inicio_plan, 'DD/MM/YYYY') || ' al ' || to_char(v_padre.fin_plan, 'DD/MM/YYYY')
    when v_padre.inicio_plan is not null then 'empieza el ' || to_char(v_padre.inicio_plan, 'DD/MM/YYYY')
    else 'termina el ' || to_char(v_padre.fin_plan, 'DD/MM/YYYY') end;
  if (v_padre.inicio_plan is not null and (new.inicio_plan < v_padre.inicio_plan or new.fin_plan < v_padre.inicio_plan))
     or (v_padre.fin_plan is not null and (new.fin_plan > v_padre.fin_plan or new.inicio_plan > v_padre.fin_plan)) then
    -- Regla 10: con «Avisa», la actividad se guarda fuera del plazo y Recursos
    -- Humanos decide si amplía. Con «Frena», como antes.
    if not public.entre_areas_deja_seguir('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'ETAPA', v_padre.id,
         '«' || v_padre.nombre || '»', v_padre.codigo_interno, null,
         'La actividad «' || new.nombre || '» necesita del ' || coalesce(to_char(new.inicio_plan, 'DD/MM/YYYY'), '—') || ' al '
           || coalesce(to_char(new.fin_plan, 'DD/MM/YYYY'), '—') || ', y el plazo del área ' || v_plazo) then
      raise exception '«%» queda fuera del plazo de «%», que %. Ajusta sus fechas, o pide a Recursos Humanos que amplíe el plazo de tu área.',
        new.nombre, v_padre.nombre, v_plazo using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_actividad_cabe_en_su_etapa() from public, anon, authenticated;

-- 5. Regla 9: el supervisor arma la etapa de su área por confirmar --------------------------------------
create or replace function public.guardar_etapa_de_area(p_id uuid, p_codigo text, p_padre uuid, p_area uuid, p_nombre text, p_inicio_plan date, p_fin_plan date)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
-- area-arma-su-etapa-2026-12-18
declare
  v_yo     uuid := public.usuario_actual();
  v_codigo text;
  v_etapa  public.codigo_etapas%rowtype;
  v_padre  public.codigo_etapas%rowtype;
  v_area   uuid;
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id     uuid;
  v_hay    text;
  v_de     text;
begin
  if not (public.es_admin() or public.tiene_permiso('codigos_internos.area')) then
    raise exception 'Las subetapas de un área las agrega el supervisor de esa área.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_nombre) not between 2 and 120 then
    raise exception 'Escribe el nombre de la subetapa, por ejemplo Corte de planchas o Armado del chasis.' using errcode = 'check_violation';
  end if;
  if p_inicio_plan is not null and p_fin_plan is not null and p_fin_plan < p_inicio_plan then
    raise exception 'La fecha comprometida no puede ser anterior al inicio de la etapa.' using errcode = 'check_violation';
  end if;

  if p_id is not null then
    select * into v_etapa from public.codigo_etapas where id = p_id for update;
    if not found or v_etapa.quitada_en is not null then
      raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    if not v_etapa.de_area then
      raise exception 'La etapa «%» la puso Recursos Humanos: la corrige Recursos Humanos. Agrégale tus subetapas.', v_etapa.nombre using errcode = 'check_violation';
    end if;
    if not public.puede_tocar_etapa(v_etapa) then
      raise exception 'La etapa «%» es de otra área: la corrige su supervisor.', v_etapa.nombre using errcode = 'check_violation';
    end if;
    -- La etapa por confirmar va con su plazo entero, como la armó.
    if v_etapa.por_confirmar and (p_inicio_plan is null or p_fin_plan is null) then
      raise exception 'Pon el día en que empieza y la fecha en que tu área termina «%».', v_nombre using errcode = 'check_violation';
    end if;
    update public.codigo_etapas
       set nombre = v_nombre, inicio_plan = p_inicio_plan, fin_plan = p_fin_plan, actualizado_por = v_yo
     where id = p_id
    returning id into v_id;
    return v_id;
  end if;

  if p_padre is null then
    -- Regla 9: sin la etapa de Recursos Humanos, el supervisor arma la de su
    -- área por confirmar. Con la regla en «Frena», como antes.
    if p_area is null or not public.puede_hoja_de_area(p_area) or p_codigo is null then
      raise exception 'Las etapas de cada área las arma Recursos Humanos. Tú agregas las subetapas debajo de la etapa de tu área.'
        using errcode = 'check_violation';
    end if;
    v_codigo := public.exigir_codigo_de_unidad(p_codigo);
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
    v_id := gen_random_uuid();
    if not public.entre_areas_deja_seguir('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'ETAPA', v_id,
         '«' || v_nombre || '»', v_codigo, null,
         'Recursos Humanos todavía no le daba etapa a ' || coalesce((select a.nombre from public.areas a where a.id = p_area), 'su área')
           || ' en este código; la armó del ' || to_char(p_inicio_plan, 'DD/MM/YYYY') || ' al ' || to_char(p_fin_plan, 'DD/MM/YYYY')) then
      raise exception 'Las etapas de cada área las arma Recursos Humanos. Tú agregas las subetapas debajo de la etapa de tu área.'
        using errcode = 'check_violation';
    end if;
    -- El supervisor puede escribir el código a mano (el que todavía no sale en su
    -- lista): tiene que ser el de una unidad registrada, no uno mal escrito.
    if not exists (select 1 from public.unidades u where u.codigo_interno = v_codigo) then
      raise exception 'Ninguna unidad tiene el código interno «%»: revisa cómo lo escribiste.', v_codigo
        using errcode = 'check_violation';
    end if;
    select e.nombre, case when e.por_confirmar then 'que armó tu área por confirmar' else 'que le dio Recursos Humanos' end
      into v_hay, v_de
      from public.codigo_etapas e
     where e.codigo_interno = v_codigo and e.area_id = p_area and e.padre_id is null and e.quitada_en is null
     order by e.orden
     limit 1;
    if v_hay is not null then
      raise exception '% ya tiene la etapa «%» %: arma tu cronograma debajo de ella.', v_codigo, v_hay, v_de
        using errcode = 'check_violation';
    end if;
    -- Después del candado: con «Frena» se dice lo de antes, sin pedir fechas. Si
    -- faltan, el error deshace también el pendiente que el candado abrió.
    if p_inicio_plan is null or p_fin_plan is null then
      raise exception 'Pon el día en que empieza y la fecha en que tu área termina «%»: con ese plazo armas tu cronograma mientras Recursos Humanos la confirma.',
        v_nombre using errcode = 'check_violation';
    end if;
    insert into public.codigo_etapas (id, codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por, padre_id, de_area, por_confirmar)
    values (v_id, v_codigo, coalesce((select max(e.orden) from public.codigo_etapas e where e.codigo_interno = v_codigo), 0) + 1,
            v_nombre, p_area, p_inicio_plan, p_fin_plan, v_yo, null, true, true);
    return v_id;
  end if;

  select * into v_padre from public.codigo_etapas where id = p_padre for update;
  if not found or v_padre.quitada_en is not null then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_padre.padre_id is not null then
    raise exception 'Una subetapa no lleva subetapas: agrégala debajo de «%».',
      (select p.nombre from public.codigo_etapas p where p.id = v_padre.padre_id) using errcode = 'check_violation';
  end if;
  if v_padre.area_id is null or not public.puede_hoja_de_area(v_padre.area_id) then
    raise exception 'La etapa «%» es de otra área: sus subetapas las agrega su supervisor.', v_padre.nombre using errcode = 'check_violation';
  end if;
  v_codigo := v_padre.codigo_interno;
  v_area := v_padre.area_id;

  perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por, padre_id, de_area)
  values (v_codigo, coalesce((select max(e.orden) from public.codigo_etapas e where e.codigo_interno = v_codigo), 0) + 1,
          v_nombre, v_area, p_inicio_plan, p_fin_plan, v_yo, p_padre, true)
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.guardar_etapa_de_area(uuid, text, uuid, uuid, text, date, date) is
  'El supervisor agrega o corrige una subetapa (actividad) de su área. Sin p_padre, con p_codigo y p_area de su área, arma la etapa de su área por confirmar si la regla 9 de «Entre áreas» lo deja (ETAPA_DEL_AREA_ARMADA_POR_RRHH): Recursos Humanos la confirma, la corrige o la quita. Exige codigos_internos.area.';

-- 6. Recursos Humanos toca toda etapa de arriba, también la que armó el área ---------------------------
create or replace function public.puede_tocar_etapa(p_etapa codigo_etapas)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  -- rrhh-arma-etapas-2026-12-01
  -- area-arma-su-etapa-2026-12-18
  -- Lo de Recursos Humanos lo cambia Recursos Humanos: el administrador mira.
  -- La etapa de arriba que armó el área por confirmar la puede quitar o
  -- mover Recursos Humanos, que es su dueño; su supervisor, mientras sea suya.
  -- La que el área agregó antes de esto (de_area sin confirmar) sigue del área.
  select public.usuario_actual() is null
      or (p_etapa.padre_id is null and not public.es_admin()
          and (not p_etapa.de_area or p_etapa.por_confirmar)
          and public.tiene_permiso('rrhh.tiempos_entrega_asignar'))
      or (p_etapa.de_area and (public.es_admin() or (public.tiene_permiso('codigos_internos.area') and p_etapa.area_id is not null
          and public.puede_hoja_de_area(p_etapa.area_id))));
$$;

-- 7. Regla 10: Recursos Humanos no amplía el plazo -----------------------------------------------------
create or replace function public.rrhh_no_amplia_el_plazo(p_etapa uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo     constant uuid := public.usuario_actual();
  v_motivo constant text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_etapa  public.codigo_etapas%rowtype;
begin
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  if char_length(coalesce(v_motivo, '')) not between 5 and 500 then
    raise exception 'Escribe por qué no amplías el plazo (de 5 a 500 caracteres): se lo dice al área.' using errcode = 'check_violation';
  end if;
  select * into v_etapa from public.codigo_etapas where id = p_etapa for update;
  if not found or v_etapa.quitada_en is not null or v_etapa.padre_id is not null then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD' and p.documento_tipo = 'ETAPA'
                    and p.documento_id = p_etapa and p.estado = 'ABIERTO') then
    raise exception 'En «%» no hay actividades fuera del plazo esperando tu decisión: su área ya las ajustó o ya decidiste.', v_etapa.nombre
      using errcode = 'check_violation';
  end if;
  update public.codigo_etapas
     set plazo_no_ampliado_en = now(), plazo_no_ampliado_por = v_yo, plazo_no_ampliado_motivo = v_motivo, actualizado_por = v_yo
   where id = p_etapa;
  perform public.entre_areas_cerrar('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'ETAPA', p_etapa);
  perform public.avisar_area_de_la_etapa(v_etapa.area_id, v_etapa.codigo_interno,
    'Plazo sin ampliar: ' || v_etapa.nombre,
    left('Recursos Humanos no amplía el plazo de «' || v_etapa.nombre || '» en ' || v_etapa.codigo_interno
      || ': ' || v_motivo || '. Ajusta las actividades que quedaron fuera.', 500),
    p_etapa);
  return p_etapa;
end;
$$;
comment on function public.rrhh_no_amplia_el_plazo(uuid, text) is
  'Recursos Humanos decide no ampliar el plazo de la etapa que tiene actividades fuera de él (regla 10): queda anotado con su motivo, cierra su pendiente y avisa al área. Exige rrhh.tiempos_entrega_asignar.';
revoke all on function public.rrhh_no_amplia_el_plazo(uuid, text) from public, anon;
grant execute on function public.rrhh_no_amplia_el_plazo(uuid, text) to authenticated;

-- 8. Lo que las pantallas leen de esto ----------------------------------------------------------------
-- Las funciones que dan las etapas a cada pantalla devuelven columnas fijas, y
-- cambiarlas pide soltarlas: esta da aparte, por etapa, lo de las reglas 9 y 10.
-- La ve quien ve las etapas: por Diseño o Supervisión (`puede_ver_codigos_de_diseno`)
-- o por Tiempos de entrega (`rrhh.tiempos_entrega`).
create or replace function public.etapas_entre_areas(p_codigo text default null)
returns table (
  etapa_id                 uuid,
  por_confirmar            boolean,
  armada_por_puesto        text,
  confirmada_en            timestamptz,
  plazo_pendiente          boolean,
  plazo_no_ampliado_en     timestamptz,
  plazo_no_ampliado_motivo text
)
language plpgsql
stable
security definer
set search_path to 'public'
rows 50
as $$
begin
  if not (public.puede_ver_codigos_de_diseno() or public.tiene_permiso('rrhh.tiempos_entrega')) then
    raise exception 'No tienes permiso para ver las etapas de los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select e.id, e.por_confirmar,
         case when e.por_confirmar or e.confirmada_en is not null then public.puesto_de(e.creado_por) end,
         e.confirmada_en,
         exists (select 1 from public.pendientes_entre_areas p
                  where p.regla_codigo = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD' and p.documento_tipo = 'ETAPA'
                    and p.documento_id = e.id and p.estado = 'ABIERTO'),
         e.plazo_no_ampliado_en, e.plazo_no_ampliado_motivo
    from public.codigo_etapas e
   where e.padre_id is null and e.quitada_en is null
     and (e.por_confirmar or e.confirmada_en is not null or e.plazo_no_ampliado_en is not null
          or exists (select 1 from public.pendientes_entre_areas p
                      where p.regla_codigo = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD' and p.documento_tipo = 'ETAPA'
                        and p.documento_id = e.id and p.estado = 'ABIERTO'))
     and (p_codigo is null or e.codigo_interno = public.normalizar_codigo_interno(p_codigo));
end;
$$;
comment on function public.etapas_entre_areas(text) is
  'Por cada etapa de arriba que tiene algo de las reglas 9 y 10 de «Entre áreas»: si la armó el área por confirmar (y qué puesto), cuándo se confirmó, si espera la decisión de Recursos Humanos sobre su plazo y la última vez que no lo amplió, con su motivo. La ven quien ve las etapas por Diseño o Supervisión y Tiempos de entrega.';
revoke all on function public.etapas_entre_areas(text) from public, anon;
grant execute on function public.etapas_entre_areas(text) to authenticated;

-- 9. Ampliar el plazo no confirma la etapa por confirmar ---------------------------------------------
-- `ampliar_plazo_de_etapa` mueve cada etapa con `guardar_etapa_codigo`, que la
-- deja de Recursos Humanos, y después devuelve al área la que era suya. Con la
-- etapa por confirmar, eso la confirmaba sin que Recursos Humanos la mirara (la
-- ampliada y también la siguiente que se corría), y la dejaba en manos del
-- supervisor, que podía mover su fecha comprometida sin motivo ni historial.
-- Ahora avisa a `fn_etapa_se_confirma` que solo se corre: sigue del área y por
-- confirmar. Lo demás de la función, igual que en la 20261204900000.
create or replace function public.ampliar_plazo_de_etapa(p_etapa uuid, p_nuevo_fin date, p_dias integer, p_motivo text,
                                                         p_fin_visto date, p_confirmar boolean)
returns table (etapa_id uuid, nombre text, area text, como text, inicio_antes date, inicio_despues date,
               fin_antes date, fin_despues date, actividades integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_e           public.codigo_etapas%rowtype;
  v_fin         date;
  v_n           integer;
  v_motivo      text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_cadena      text;
  v_area        text;
  v_ultimo      public.codigo_etapa_cambios_de_fecha%rowtype;
  v_traba       text;
  v_ids         uuid[];
  v_max_antes   date;
  v_max_despues date;
  v_empezo      boolean;
  v_pedido      date;
  r             public.codigo_etapas%rowtype;
begin
  -- area-arma-su-etapa-2026-12-18
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  select * into v_e from public.codigo_etapas e where e.id = p_etapa;
  if not found or v_e.quitada_en is not null then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if p_confirmar then
    -- Una ampliación a la vez por código: la segunda ve lo que dejó la primera.
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_e.codigo_interno));
    select * into v_e from public.codigo_etapas e where e.id = p_etapa for update;
    -- Ampliar o correr una etapa por confirmar no la confirma (fn_etapa_se_confirma).
    perform set_config('etapas.correr_sin_confirmar', 'si', true);
  end if;
  if v_e.padre_id is not null then
    raise exception '«%» es una actividad del cronograma de su área: se amplía la etapa de arriba.', v_e.nombre
      using errcode = 'check_violation';
  end if;
  if v_e.fin_real is not null then
    raise exception 'La etapa «%» ya terminó el %: su plazo ya no se amplía.', v_e.nombre, to_char(v_e.fin_real, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  if v_e.fin_plan is null then
    raise exception 'La etapa «%» todavía no tiene fecha comprometida: pónsela con «Cambiar».', v_e.nombre
      using errcode = 'check_violation';
  end if;
  if p_fin_visto is not null and p_fin_visto is distinct from v_e.fin_plan then
    -- El mismo envío que llega otra vez (se perdió la respuesta): ya entró, no
    -- se amplía de nuevo. Lo reconoce el último cambio de la etapa: de la fecha
    -- que se vio a la que se pidió, que es la de ahora, con el mismo motivo y la
    -- misma persona. Otra fecha pedida es otro envío: «ya cambió».
    if p_confirmar then
      v_pedido := coalesce(p_nuevo_fin, case when p_dias between 1 and 250 then public.sumar_dias_habiles(p_fin_visto, p_dias) end);
      select * into v_ultimo from public.codigo_etapa_cambios_de_fecha c
       where c.etapa_id = v_e.id order by c.cambiado_en desc limit 1;
      if found and v_ultimo.fin_antes = p_fin_visto and v_ultimo.fin_despues = v_e.fin_plan and v_pedido = v_e.fin_plan
         and v_ultimo.motivo = v_motivo and v_ultimo.cambiado_por = public.usuario_actual() then
        raise exception 'La ampliación de «%» al % ya quedó la primera vez que la enviaste.', v_e.nombre, to_char(v_e.fin_plan, 'DD/MM/YYYY')
          using errcode = 'check_violation';
      end if;
    end if;
    raise exception 'La fecha comprometida de «%» ya cambió: ahora es el %. Vuelve a cargar la pantalla y revisa antes de ampliar.',
      v_e.nombre, to_char(v_e.fin_plan, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  if p_nuevo_fin is null and p_dias is not null and p_dias not between 1 and 250 then
    raise exception 'Suma de 1 a 250 días hábiles.' using errcode = 'check_violation';
  end if;
  v_fin := coalesce(p_nuevo_fin, case when p_dias is not null then public.sumar_dias_habiles(v_e.fin_plan, p_dias) end);
  if v_fin is null then
    raise exception 'Elige la nueva fecha comprometida, o cuántos días hábiles se suman.' using errcode = 'check_violation';
  end if;
  if v_fin <= v_e.fin_plan then
    raise exception 'La nueva fecha va después del %. Para acortar el plazo usa «Cambiar»: acortar no adelanta a las demás áreas.',
      to_char(v_e.fin_plan, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  if v_fin > v_e.fin_plan + 366 then
    raise exception 'La ampliación va hasta un año después de la fecha de ahora (%). Revisa la fecha.',
      to_char(v_e.fin_plan, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  if p_confirmar and char_length(coalesce(v_motivo, '')) < 5 then
    raise exception 'Escribe por qué se amplía el plazo de «%»: le llega a cada área con el aviso y queda en el historial.', v_e.nombre
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motivo, '')) > 300 then
    raise exception 'El motivo va hasta 300 caracteres.' using errcode = 'check_violation';
  end if;

  -- Los días de taller que se suman: los mismos que cuenta el plazo.
  v_n := greatest(coalesce(public.dias_habiles_entre(v_e.fin_plan, v_fin), 0), 0);

  -- Las que se corren: las que empiezan el día en que terminaba la ampliada o
  -- después; la que no tiene «Empieza», si su fecha comprometida va después.
  select coalesce(array_agg(e.id order by coalesce(e.inicio_plan, e.fin_plan), e.orden), '{}') into v_ids
    from public.codigo_etapas e
   where e.codigo_interno = v_e.codigo_interno
     and e.padre_id is null and e.quitada_en is null and e.id <> v_e.id and e.fin_real is null
     and ((e.inicio_plan is not null and e.inicio_plan >= v_e.fin_plan)
          or (e.inicio_plan is null and e.fin_plan > v_e.fin_plan));

  -- Toda etapa que se mueve pasa por `guardar_etapa_codigo`, que exige un área
  -- activa: se dice antes, con su nombre, y no a medio camino. La que no se va
  -- a mover (empezó y no tiene fecha comprometida) no traba.
  -- La ampliada se revisa siempre; las siguientes, solo si se van a correr.
  begin
    select string_agg('«' || e.nombre || '»', ', ' order by e.orden) into v_traba
      from public.codigo_etapas e left join public.areas a on a.id = e.area_id
     where (e.id = v_e.id or (v_n > 0 and e.id = any(v_ids))) and (a.id is null or not a.activo)
       and not (e.id <> v_e.id and e.fin_plan is null
                and (e.inicio_real is not null
                     or exists (select 1 from public.codigo_etapas s
                                 where s.padre_id = e.id and s.quitada_en is null and s.inicio_real is not null)));
    if v_traba is not null then
      raise exception 'Antes de ampliar, dale con «Cambiar» un área que trabaje a %: sin área no se puede correr su plazo ni avisarle.', v_traba
        using errcode = 'check_violation';
    end if;
  end;

  -- Dónde terminaba el código antes: su término, como lo cuenta el tablero (la
  -- etapa terminada, con el día en que terminó; migración 20261204900000). La
  -- etapa por confirmar no cuenta, ni antes ni después: así la vista previa dice
  -- lo mismo que el tablero y el aviso de la entrega (decisión 5).
  select t.termino into v_max_antes from public.codigo_termino_calculado(v_e.codigo_interno) t;
  v_max_despues := case when v_e.por_confirmar then null else v_fin end;

  select a.nombre into v_area from public.areas a where a.id = v_e.area_id;
  v_cadena := 'Se amplió «' || v_e.nombre || '»' || coalesce(' (' || v_area || ')', '') || ' al '
              || to_char(v_fin, 'DD/MM/YYYY') || ': ' || coalesce(v_motivo, '');

  -- La ampliada: crece su plazo; sus actividades caben igual y no se tocan.
  etapa_id := v_e.id; nombre := v_e.nombre; area := v_area; como := 'AMPLIADA';
  inicio_antes := v_e.inicio_plan; inicio_despues := v_e.inicio_plan;
  fin_antes := v_e.fin_plan; fin_despues := v_fin; actividades := 0;
  if p_confirmar then
    perform public.guardar_etapa_codigo(v_e.id, null, v_e.nombre, v_e.area_id, v_e.inicio_plan, v_fin, v_motivo);
    -- Como las corridas: la que armó su área sigue siendo de su área.
    if v_e.de_area then
      update public.codigo_etapas e set de_area = true where e.id = v_e.id;
    end if;
  end if;
  return next;

  for r in
    select e.* from public.codigo_etapas e
      join unnest(v_ids) with ordinality as o(id, n) on o.id = e.id
     order by o.n
     for update of e
  loop
    etapa_id := r.id; nombre := r.nombre;
    select a.nombre into area from public.areas a where a.id = r.area_id;
    inicio_antes := r.inicio_plan; fin_antes := r.fin_plan;
    inicio_despues := r.inicio_plan; fin_despues := r.fin_plan; actividades := 0;
    -- Empezó la etapa o alguna actividad de su cronograma: lo hecho no se corre.
    v_empezo := r.inicio_real is not null
                or exists (select 1 from public.codigo_etapas s
                            where s.padre_id = r.id and s.quitada_en is null and s.inicio_real is not null);
    if v_n = 0 then
      -- La fecha nueva cae en un día sin taller: no suma días de trabajo.
      como := 'SIN_DIAS';
    elsif v_empezo then
      if r.fin_plan is null then
        como := 'SIN_CAMBIO';
      else
        como := 'SOLO_FIN';
        fin_despues := public.sumar_dias_habiles(r.fin_plan, v_n);
      end if;
    else
      como := 'SE_CORRE';
      -- El inicio que cae en un día sin taller se cuenta desde el día de taller
      -- siguiente: si no, ganaba un día y se montaba sobre la de antes.
      -- Una etapa entera en días sin taller (un feriado) no queda al revés: su
      -- fin no va antes de su inicio.
      inicio_despues := case when r.inicio_plan is null then null
                             else public.sumar_dias_habiles(public.sumar_dias_habiles(r.inicio_plan, 0), v_n) end;
      fin_despues := case when r.fin_plan is null then null
                          else greatest(public.sumar_dias_habiles(r.fin_plan, v_n), inicio_despues) end;
      select count(*)::int into actividades from public.codigo_etapas s
       where s.padre_id = r.id and s.quitada_en is null and s.inicio_plan is not null and s.fin_plan is not null;
    end if;
    if not r.por_confirmar then
      v_max_despues := greatest(v_max_despues, fin_despues);
    end if;
    if p_confirmar and como in ('SE_CORRE', 'SOLO_FIN') then
      perform public.guardar_etapa_codigo(r.id, null, r.nombre, r.area_id, inicio_despues, fin_despues, v_cadena);
      -- `guardar_etapa_codigo` la da por de RR. HH.; la que armó su área sigue
      -- siendo de su área: correrla no cambia quién la corrige.
      if r.de_area then
        update public.codigo_etapas e set de_area = true where e.id = r.id;
      end if;
      -- Sus actividades, los mismos días. La que cabía en el plazo sigue
      -- dentro del plazo nuevo, y nunca al revés (una actividad de domingo o de
      -- feriado). La que el área guardó fuera del plazo (regla 10) se corre
      -- entera, sin recortarla: sigue fuera, con su pendiente abierto, y
      -- Recursos Humanos decide si amplía. Recortarla le quitaba días de taller
      -- y cerraba el pendiente sin que nadie decidiera.
      if como = 'SE_CORRE' then
        update public.codigo_etapas s
           set inicio_plan = x.ini,
               fin_plan = case when x.fuera then greatest(public.sumar_dias_habiles(s.fin_plan, v_n), x.ini)
                               else least(greatest(public.sumar_dias_habiles(s.fin_plan, v_n), x.ini), coalesce(fin_despues, 'infinity'::date)) end,
               actualizado_por = public.usuario_actual()
          from (select c.id, f.fuera,
                       case when f.fuera then public.sumar_dias_habiles(public.sumar_dias_habiles(c.inicio_plan, 0), v_n)
                            else least(public.sumar_dias_habiles(public.sumar_dias_habiles(c.inicio_plan, 0), v_n),
                                       coalesce(fin_despues, 'infinity'::date)) end as ini
                  from public.codigo_etapas c
                  cross join lateral (
                    select (r.inicio_plan is not null and (c.inicio_plan < r.inicio_plan or c.fin_plan < r.inicio_plan))
                        or (r.fin_plan is not null and (c.fin_plan > r.fin_plan or c.inicio_plan > r.fin_plan)) as fuera) f
                 where c.padre_id = r.id and c.quitada_en is null
                   and c.inicio_plan is not null and c.fin_plan is not null) x
         where s.id = x.id;
      end if;
    end if;
    return next;
  end loop;

  -- Regla 10: lo que la ampliación dejó dentro del plazo cierra su pendiente;
  -- la actividad que sigue fuera lo deja abierto.
  if p_confirmar then
    perform public.entre_areas_cerrar('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'ETAPA', x.id)
       from unnest(array_prepend(v_e.id, v_ids)) as x(id)
      where exists (select 1 from public.pendientes_entre_areas p
                     where p.regla_codigo = 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD' and p.documento_tipo = 'ETAPA'
                       and p.documento_id = x.id and p.estado = 'ABIERTO')
        and not public.etapa_tiene_actividades_fuera_del_plazo(x.id);
  end if;
  perform set_config('etapas.correr_sin_confirmar', '', true);

  -- Al final, dónde termina el código: lo más lejano, con las que no se movieron
  -- (la terminada, con el día en que terminó). D1: la entrega al cliente de la
  -- OT no se toca.
  select greatest(v_max_despues, max(coalesce(e.fin_real, e.fin_plan))) into v_max_despues from public.codigo_etapas e
   where e.codigo_interno = v_e.codigo_interno and e.padre_id is null and e.quitada_en is null
     and e.id <> v_e.id and not (e.id = any(v_ids))
     and (not e.por_confirmar or e.fin_real is not null);
  etapa_id := null; nombre := v_e.codigo_interno; area := null; como := 'CODIGO';
  inicio_antes := null; inicio_despues := null; fin_antes := v_max_antes; fin_despues := v_max_despues; actividades := 0;
  return next;
end;
$$;
comment on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) is
  'Recursos Humanos amplía la fecha comprometida de una etapa (fecha nueva o N días hábiles) y corre los mismos días hábiles las etapas que empiezan cuando ella terminaba o después, con sus actividades; la que ya empezó (ella o una actividad) corre solo su fin y la terminada no se toca. La última fila (CODIGO) dice dónde termina el código antes y después. Sin p_confirmar solo dice qué se correría. La etapa por confirmar que se amplía o se corre sigue por confirmar y del área, no cuenta en la fila CODIGO, y la actividad que estaba fuera del plazo se corre entera (migración 20261228100000). Exige rrhh.tiempos_entrega_asignar.';
revoke all on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) from public, anon;
grant execute on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) to authenticated;

-- 10. Lo provisional no mueve la entrega del código (decisión 5) -----------------------------------------
create or replace function public.codigo_termino_calculado(p_codigo text default null)
returns table (codigo text, termino date)
language sql stable set search_path to 'public' as $$
  -- area-arma-su-etapa-2026-12-18
  select e.codigo_interno, max(coalesce(e.fin_real, e.fin_plan))
    from public.codigo_etapas e
   where e.padre_id is null and e.quitada_en is null and coalesce(e.fin_real, e.fin_plan) is not null
     -- La que el área armó por confirmar no cuenta hasta que Recursos Humanos la
     -- confirme; la que ya terminó, sí (migración 20261228100000).
     and (not e.por_confirmar or e.fin_real is not null)
     and (p_codigo is null or e.codigo_interno = public.normalizar_codigo_interno(p_codigo))
   group by e.codigo_interno;
$$;
comment on function public.codigo_termino_calculado(text) is
  'El término de cada código interno: la mayor fecha de sus etapas de arriba que no se quitaron, la comprometida o, si ya terminó, la de término; la que el área armó por confirmar cuenta recién al confirmarse (migración 20261228100000). Sin permiso: lo llaman el tablero, la cabecera de la OT y el aviso. Cerrado a authenticated. Migración 20261204900000.';
revoke all on function public.codigo_termino_calculado(text) from public, anon, authenticated;

-- Al confirmarse, la etapa empieza a contar en el término: se mira si el código
-- pasa la entrega, como cuando cambia su fecha. Se crea solo si no está (sin DROP).
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_codigo_etapas_confirmada_mira_la_entrega'
                    and tgrelid = 'public.codigo_etapas'::regclass) then
    create constraint trigger trg_codigo_etapas_confirmada_mira_la_entrega
      after update on public.codigo_etapas
      deferrable initially deferred
      for each row
      when (new.padre_id is null and old.por_confirmar and not new.por_confirmar and new.quitada_en is null)
      execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();
  end if;
end $$;

-- 11. Las reglas 9 y 10 gobiernan su candado y pasan a su modo aprobado ----------------------------------
-- Sin motivo escrito (decisión 5): la etapa por confirmar y la actividad fuera
-- del plazo ya dicen qué falta. El paso le queda a quien arma las etapas
-- (`rrhh.tiempos_entrega_asignar`, solo Recursos Humanos; Gerencia consulta).
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = false, permiso_que_debe = 'rrhh.tiempos_entrega_asignar', paso = v.paso,
       documento_tipo = 'ETAPA', documento_tabla = 'codigo_etapas',
       permiso_que_espera = null, funcion_que_ve = null
  from (values
    ('ETAPA_DEL_AREA_ARMADA_POR_RRHH',
     'Confirma o ajusta en Tiempos de entrega la etapa que el supervisor armó para su área.'),
    ('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD',
     'Decide en Tiempos de entrega si amplías el plazo del área: amplíalo, o di por qué no.')
  ) as v(codigo, paso)
 where r.codigo = v.codigo and r.modo = 'FRENA'
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, false, 'rrhh.tiempos_entrega_asignar', v.paso, 'ETAPA', 'codigo_etapas', null::text, null::text);
-- Una base que ya tenía la primera versión de esta migración (la regla ya en
-- «Avisa») recibe el paso de ahora: el de antes decía «o quítala» aunque la
-- etapa ya no se pudiera quitar. Solo cambia ese texto; los pendientes abiertos
-- guardan el suyo.
do $$
begin
  update public.reglas_entre_areas r
     set paso = 'Confirma o ajusta en Tiempos de entrega la etapa que el supervisor armó para su área.'
   where r.codigo = 'ETAPA_DEL_AREA_ARMADA_POR_RRHH'
     and r.paso = 'Confirma o ajusta en Tiempos de entrega la etapa que el supervisor armó para su área, o quítala.';
end $$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'AVISA', null::integer,
          'Entrega 5B del plan de áreas independientes: el supervisor arma la etapa de su área por confirmar cuando Recursos Humanos todavía no se la dio, y Recursos Humanos la confirma, la ajusta o la quita.'),
      (2, 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'AVISA', null::integer,
          'Entrega 5B del plan de áreas independientes: la actividad fuera del plazo del área se guarda marcada, y Recursos Humanos decide si amplía el plazo.')
    ) as v(orden, codigo, modo, dias, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, r.modo, r.dias, r.motivo);
    end if;
  end loop;
end $$;
