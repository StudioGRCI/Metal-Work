-- =============================================================================
-- ACABADOS REPORTA POR LAS ACTIVIDADES DE SU CRONOGRAMA, NO POR PLANOS
-- -----------------------------------------------------------------------------
-- DKS, 2026-12-04: «me acaban de informar de que acabados no trabaja según
-- planos, trabaja según sus actividades que elaboren: realiza ese cambio para
-- subir los reportes diarios». Plan aprobado el mismo día («Ok, con tus
-- recomendaciones»):
--
--   R1. En el reporte diario, el área que trabaja por su cronograma elige sobre
--       qué reporta entre las actividades que armó dentro de su plazo
--       (migración 20261204200000), con su avance; ya no ve planos. Los
--       subcontratos y la tarea nueva para un imprevisto se quedan.
--   R2. Es un dato del área (`areas.reporta_por`: PLANOS o CRONOGRAMA), no una
--       regla escrita para Acabados: otra área cambia con un UPDATE, sin
--       programar. Acabados nace en CRONOGRAMA.
--   R3. La actividad del cronograma empieza el día de su primer reporte y
--       termina el día en que llega al 100 %. El avance de la etapa del área
--       sale de todas sus actividades del cronograma, pesadas por sus días de
--       taller (la que nadie reportó cuenta 0; la marcada terminada, 100).
--
-- El reporte guarda su avance en `codigo_actividades`, como el plano y el
-- subcontrato: la actividad del cronograma tiene la suya (`etapa_id`), que nace
-- con su primer reporte. Lo ya reportado no cambia: en producción Acabados no
-- tenía planos ni reportes cuando se hizo esto.
--
-- Lo que no hace: anular un reporte no le quita a la actividad las fechas que
-- ese reporte le puso (se corrigen con «Reabrir» o a mano, como hoy).
-- =============================================================================

-- R2. Cómo reporta cada área.
alter table public.areas add column if not exists reporta_por text not null default 'PLANOS';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_areas_reporta_por') then
    alter table public.areas add constraint ck_areas_reporta_por check (reporta_por in ('PLANOS', 'CRONOGRAMA'));
  end if;
end $$;
comment on column public.areas.reporta_por is
  'Sobre qué sube su reporte diario: PLANOS (los de Diseño) o CRONOGRAMA (las actividades que el área arma dentro de su plazo). Acabados reporta por CRONOGRAMA (DKS, 2026-12-04).';
update public.areas set reporta_por = 'CRONOGRAMA' where codigo = 'ACB' and reporta_por <> 'CRONOGRAMA';

-- La actividad del cronograma lleva su avance como el plano y el subcontrato.
alter table public.codigo_actividades add column if not exists etapa_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'codigo_actividades_etapa_id_fkey') then
    alter table public.codigo_actividades add constraint codigo_actividades_etapa_id_fkey
      foreign key (etapa_id) references public.codigo_etapas(id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ck_codigo_actividad_una_cosa') then
    alter table public.codigo_actividades add constraint ck_codigo_actividad_una_cosa
      check (num_nonnulls(plano_id, subcontrato_id, etapa_id) <= 1);
  end if;
end $$;
comment on column public.codigo_actividades.etapa_id is
  'La actividad del cronograma del área (codigo_etapas con padre) cuyo avance se reporta aquí. Una por actividad.';
-- (a) no hay otro índice que empiece por etapa_id; (b) el reporte la busca por
-- ella al elegirla y las opciones la cruzan; (c) unicidad: una por actividad.
create unique index if not exists uq_codigo_actividad_etapa on public.codigo_actividades (etapa_id) where etapa_id is not null;

-- R3. El avance de la etapa del área que trabaja por cronograma: todas sus
-- actividades, pesadas por sus días de taller. Las demás áreas, como antes.
create or replace function public.codigo_interno_resto_por_area_calculado(p_codigo text)
returns table (codigo text, area_id uuid, avance numeric)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  return query
  with estado as (
    select * from public.codigo_interno_actividades_estado(p_codigo)
  ), cron as (
    select s.codigo_interno as codigo, s.area_id,
           round(sum(case when s.fin_real is not null then 100 else coalesce(e.avance, 0) end * w.dias) / sum(w.dias))::numeric as avance
      from public.codigo_etapas s
      join public.codigo_etapas pe on pe.id = s.padre_id and pe.quitada_en is null
      join public.areas ar on ar.id = s.area_id and ar.reporta_por = 'CRONOGRAMA'
      left join public.codigo_actividades x on x.etapa_id = s.id
      left join estado e on e.actividad_id = x.id
      cross join lateral (
        select greatest(coalesce(public.dias_habiles_entre(s.inicio_plan - 1, s.fin_plan), 1), 1)::numeric as dias
      ) w
     where s.padre_id is not null and s.quitada_en is null
       and (v_codigo is null or s.codigo_interno = v_codigo)
     group by s.codigo_interno, s.area_id
  ), resto as (
    select a.codigo, a.area_id, round(avg(a.avance))::numeric as avance
      from estado a
     where a.area_id is not null
       and not exists (select 1 from public.codigo_planos p
                        where p.id = a.plano_id and p.anulado_en is null and p.peso > 0)
     group by a.codigo, a.area_id
  )
  select c.codigo, c.area_id, c.avance from cron c
  union all
  select r.codigo, r.area_id, r.avance from resto r
   where not exists (select 1 from cron c where c.codigo = r.codigo and c.area_id = r.area_id);
end;
$$;

-- R1. Lo que el supervisor puede elegir: el área que trabaja por cronograma ve sus actividades, no planos.
create or replace function public.reporte_diario_opciones(p_codigo text, p_corrige uuid DEFAULT NULL::uuid, p_fecha date DEFAULT NULL::date)
 RETURNS TABLE(tipo text, id uuid, etiqueta text, area text, avance numeric, ultima_fecha date, peso numeric, tope numeric, tope_fecha date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  v_yo uuid := public.usuario_actual();
  v_sin uuid;
  v_ref timestamptz;
begin
  perform public.exigir_permiso('reporte_diario.registrar');
  if v_codigo is null then
    return;
  end if;
  -- La corrección va donde estaba el observado: de su mismo día, lo subido
  -- después (el reporte de la tarde) es el tope, no lo que ya lleva.
  -- Si la corrección cambia de día, va al final del día nuevo: no hay lugar que guardar.
  select r.id, case when r.fecha = p_fecha then coalesce(r.ubicado_en, r.creado_en) end into v_sin, v_ref
    from public.reportes_diarios r
   where r.id = p_corrige and r.registrado_por = v_yo and r.observado_en is not null and r.anulado_en is null;
  return query
  with estado as (
    select * from public.codigo_interno_actividades_estado(v_codigo, v_sin, p_fecha, v_ref)
  ), siguiente as (
    select distinct on (t.actividad_id) t.actividad_id, t.avance::numeric as tope, r.fecha as tope_fecha
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id
     where p_fecha is not null and (r.fecha > p_fecha or (r.fecha = p_fecha and v_ref is not null and coalesce(r.ubicado_en, r.creado_en) > v_ref))
       and r.anulado_en is null and r.id is distinct from v_sin
       and t.actividad_id is not null and public.normalizar_codigo_interno(r.codigo_interno) = v_codigo
     order by t.actividad_id, t.avance, r.fecha
  )
  select 'PLANO'::text, p.id, ('Plano ' || p.numero || ' · ' || p.nombre)::text, a.nombre::text,
         e.avance, e.ultima_fecha, p.peso, sg.tope, sg.tope_fecha
    from public.codigo_planos p
    join public.areas a on a.id = p.area_id and a.reporta_por = 'PLANOS'
    left join public.codigo_actividades x on x.plano_id = p.id
    left join estado e on e.actividad_id = x.id
    left join siguiente sg on sg.actividad_id = x.id
   where p.codigo_interno = v_codigo and p.anulado_en is null and public.puede_hoja_de_area(p.area_id)
     and coalesce(e.avance, 0) < 100 and (sg.tope is null or coalesce(e.avance, -1) + 1 < sg.tope)
  union all
  -- El TERMINADO vuelve solo en la corrección del reporte que lo llevaba, con lo
  -- que de verdad se había reportado (el estado lo da por 100).
  select 'SUBCONTRATO', s.id, ('Subcontrato ' || s.numero || ' · ' || s.descripcion)::text, a.nombre::text,
         k.avance, k.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha
    from public.subcontratos s
    join public.areas a on a.id = s.area_id
    left join public.codigo_actividades x on x.subcontrato_id = s.id
    left join estado e on e.actividad_id = x.id
    left join siguiente sg on sg.actividad_id = x.id
    left join lateral (
      select t.avance::numeric as avance, r.fecha as ultima_fecha
        from public.reporte_diario_trabajos t
        join public.reportes_diarios r on r.id = t.reporte_id
       where s.estado = 'TERMINADO' and t.actividad_id = x.id and r.anulado_en is null and r.id is distinct from v_sin
         and (p_fecha is null or r.fecha < p_fecha or (r.fecha = p_fecha and (v_ref is null or coalesce(r.ubicado_en, r.creado_en) < v_ref)))
       order by t.avance desc, r.fecha desc
       limit 1
    ) real on true
    cross join lateral (
      select case when s.estado = 'TERMINADO' then real.avance else e.avance end as avance,
             case when s.estado = 'TERMINADO' then real.ultima_fecha else e.ultima_fecha end as ultima_fecha
    ) k
   where public.normalizar_codigo_interno(s.codigo_interno) = v_codigo
     and (s.estado = 'VIGENTE'
          or (s.estado = 'TERMINADO'
              and exists (select 1 from public.reporte_diario_trabajos t where t.reporte_id = v_sin and t.actividad_id = x.id)))
     and public.puede_hoja_de_area(s.area_id) and coalesce(k.avance, 0) < 100
     and (sg.tope is null or coalesce(k.avance, -1) + 1 < sg.tope)
  union all
  -- El área que trabaja por su cronograma reporta sus actividades (migración
  -- 20261204700000): las de sus etapas en el código, en el orden del cronograma.
  select 'CRONOGRAMA', s.id,
         (s.nombre || ' · ' || pe.nombre
            || coalesce(' · del ' || to_char(s.inicio_plan, 'DD/MM') || ' al ' || to_char(s.fin_plan, 'DD/MM'), ''))::text,
         a.nombre::text, e.avance, e.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha
    from public.codigo_etapas s
    join public.codigo_etapas pe on pe.id = s.padre_id and pe.quitada_en is null
    join public.areas a on a.id = s.area_id and a.reporta_por = 'CRONOGRAMA'
    left join public.codigo_actividades x on x.etapa_id = s.id
    left join estado e on e.actividad_id = x.id
    left join siguiente sg on sg.actividad_id = x.id
   where s.codigo_interno = v_codigo and s.quitada_en is null and public.puede_hoja_de_area(s.area_id)
     -- La que se dio por terminada no se reporta más, salvo en la corrección del reporte que la llevaba.
     and (s.fin_real is null or exists (select 1 from public.reporte_diario_trabajos t where t.reporte_id = v_sin and t.actividad_id = x.id))
     and coalesce(e.avance, 0) < 100 and (sg.tope is null or coalesce(e.avance, -1) + 1 < sg.tope)
  union all
  -- La que todavía no tenía reporte a ese día se ofrece si se abrió en el reporte
  -- que se corrige o si tiene uno después (el día olvidado va antes que ese).
  select 'ACTIVIDAD', x.id, x.descripcion, a.nombre::text, e.avance, e.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha
    from public.codigo_actividades x
    left join estado e on e.actividad_id = x.id
    left join siguiente sg on sg.actividad_id = x.id
    left join public.areas a on a.id = x.area_id
   where x.codigo_interno = v_codigo and x.codigo_interno <> 'PLANTA' and x.plano_id is null and x.subcontrato_id is null
     and x.etapa_id is null
     and (e.avance < 100
          or (e.actividad_id is null
              and (sg.actividad_id is not null
                   or exists (select 1 from public.reporte_diario_trabajos t where t.reporte_id = v_sin and t.actividad_id = x.id))))
     and (sg.tope is null or coalesce(e.avance, -1) + 1 < sg.tope)
     and (x.creado_por = v_yo or (x.area_id is not null and public.puede_hoja_de_area(x.area_id)))
   order by 1, 3;
end;
$function$;

-- R1 y R3. El reporte acepta la actividad del cronograma (cronograma_id) y le pone sus fechas reales.
create or replace function public.reporte_diario_insertar(p_id uuid, p_fecha date, p_codigo_interno text, p_asunto text, p_descripcion text, p_trabajos jsonb, p_personal_general jsonb, p_fotos jsonb, p_reemplaza uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_yo       uuid := public.usuario_actual();
  v_hoy      date := (now() at time zone 'America/Lima')::date;
  v_codigo   text := upper(btrim(coalesce(p_codigo_interno, '')));
  v_norma    text := public.normalizar_codigo_interno(p_codigo_interno);
  v_asunto   text := btrim(coalesce(p_asunto, ''));
  v_desc     text := btrim(coalesce(p_descripcion, ''));
  v_general  boolean := coalesce(jsonb_typeof(p_personal_general) = 'array' and jsonb_array_length(p_personal_general) > 0, false);
  v_fotos    jsonb := coalesce(p_fotos, '[]'::jsonb);
  v_fecha_previa date;
  v_reporte  public.reportes_diarios%rowtype;
  v_trabajo  jsonb;
  v_persona  jsonb;
  v_orden    int := 0;
  v_tid      uuid;
  v_tdesc    text;
  v_avance   numeric;
  v_ruta     text;
  v_objeto   storage.objects%rowtype;
  v_nfoto    int := 0;
  v_plano_id uuid;
  v_sub_id   uuid;
  v_act_id   uuid;
  v_cron_id  uuid;
  v_cron     public.codigo_etapas%rowtype;
  v_plano    public.codigo_planos%rowtype;
  v_sub      public.subcontratos%rowtype;
  v_act      public.codigo_actividades%rowtype;
  v_vistas   uuid[] := '{}';
  v_solo_sub boolean := true;
  v_antes    smallint;
  v_antes_el date;
  v_despues  smallint;
  v_despues_el date;
  v_clave    text;
  -- Dónde cae este reporte entre los demás: su día y, dentro del día, su lugar.
  -- La corrección del mismo día va donde estaba el observado, no al final del día;
  -- si cambia de día, va al final del día nuevo.
  v_ref      timestamptz := now();
  v_ubicado  timestamptz;
  v_sub_prev boolean;
begin
  if p_reemplaza is not null then
    select fecha, coalesce(ubicado_en, creado_en) into v_fecha_previa, v_ubicado from public.reportes_diarios where id = p_reemplaza;
    if v_fecha_previa = p_fecha and v_ubicado is not null then
      v_ref := v_ubicado;
    else
      v_ubicado := null;
    end if;
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'Elige el día del reporte: hoy o un día anterior.' using errcode = 'check_violation';
  end if;
  if p_fecha < v_hoy - 7 and p_fecha is distinct from v_fecha_previa then
    raise exception 'El reporte se sube hasta 7 días después; para uno más antiguo, habla con Recursos Humanos.' using errcode = 'check_violation';
  end if;
  if char_length(v_codigo) not between 2 and 60 then
    raise exception 'Escribe el código interno (de 2 a 60 caracteres), por ejemplo PLA_SR_O4_1_26/28 o PLANTA.' using errcode = 'check_violation';
  end if;
  if char_length(v_asunto) not between 3 and 120 then
    raise exception 'Escribe el asunto del reporte (de 3 a 120 caracteres).' using errcode = 'check_violation';
  end if;
  if char_length(v_desc) not between 3 and 1000 then
    raise exception 'Escribe una breve descripción del reporte (de 3 a 1000 caracteres).' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_trabajos) is distinct from 'array' or jsonb_array_length(p_trabajos) = 0 then
    raise exception 'Anota al menos un trabajo realizado.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_trabajos) > 20 then
    raise exception 'Un reporte lleva hasta 20 trabajos.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_fotos) <> 'array' or jsonb_array_length(v_fotos) > 3 then
    raise exception 'Un reporte lleva hasta 3 fotos.' using errcode = 'check_violation';
  end if;

  insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, personal_general, area_id, registrado_por, reemplaza_a, ubicado_en)
  values (p_id, p_fecha, v_codigo, v_asunto, v_desc, v_general, (select u.area_id from public.usuarios u where u.id = v_yo), v_yo, p_reemplaza, v_ubicado)
  returning * into v_reporte;

  -- Lo que el reporte avanza se toma de una vez y en orden (planos, subcontratos,
  -- actividades, cada uno por id): dos reportes a la vez con los mismos planos en
  -- distinto orden no se traban, tampoco cuando el plano se reporta por primera
  -- vez y su actividad todavía no existe.
  perform 1 from public.codigo_planos p
   where p.id in (select (j->>'plano_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'plano_id' ~ '^[0-9a-fA-F-]{36}$')
   order by p.id
   for no key update;
  perform 1 from public.subcontratos s
   where s.id in (select (j->>'subcontrato_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'subcontrato_id' ~ '^[0-9a-fA-F-]{36}$')
   order by s.id
   for no key update;
  perform 1 from public.codigo_actividades a
   where a.plano_id in (select (j->>'plano_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'plano_id' ~ '^[0-9a-fA-F-]{36}$')
      or a.subcontrato_id in (select (j->>'subcontrato_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'subcontrato_id' ~ '^[0-9a-fA-F-]{36}$')
      or a.id in (select (j->>'actividad_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'actividad_id' ~ '^[0-9a-fA-F-]{36}$')
      or a.etapa_id in (select (j->>'cronograma_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'cronograma_id' ~ '^[0-9a-fA-F-]{36}$')
   order by a.id
   for update;

  for v_trabajo in select * from jsonb_array_elements(p_trabajos) loop
    v_orden := v_orden + 1;
    begin
      v_avance := (v_trabajo->>'avance')::numeric;
    exception when others then
      v_avance := null;
    end;
    if v_avance is null or v_avance < 0 or v_avance > 100 or v_avance <> round(v_avance) then
      raise exception 'El avance del trabajo % va de 0 a 100 %%, en números enteros.', v_orden using errcode = 'check_violation';
    end if;
    begin
      v_plano_id := nullif(v_trabajo->>'plano_id', '')::uuid;
      v_sub_id := nullif(v_trabajo->>'subcontrato_id', '')::uuid;
      v_act_id := nullif(v_trabajo->>'actividad_id', '')::uuid;
      v_cron_id := nullif(v_trabajo->>'cronograma_id', '')::uuid;
    exception when others then
      raise exception 'Vuelve a elegir sobre qué es el trabajo %.', v_orden using errcode = 'check_violation';
    end;
    if num_nonnulls(v_plano_id, v_sub_id, v_act_id, v_cron_id) > 1 then
      raise exception 'El trabajo % va sobre una sola cosa: un plano, una actividad del cronograma, un subcontrato o una tarea.', v_orden using errcode = 'check_violation';
    end if;

    -- La actividad del trabajo: la del plano, la del subcontrato, la que ya
    -- estaba abierta, o una nueva.
    if v_plano_id is not null then
      select * into v_plano from public.codigo_planos where id = v_plano_id;
      if not found or v_plano.anulado_en is not null then
        raise exception 'El plano del trabajo % ya no está vigente: Diseño lo anuló. Vuelve a cargar la pantalla.', v_orden
          using errcode = 'check_violation';
      end if;
      if v_plano.codigo_interno is distinct from v_norma then
        raise exception 'El plano % es del código %, no de %.', v_plano.numero, v_plano.codigo_interno, v_codigo using errcode = 'check_violation';
      end if;
      if not public.puede_hoja_de_area(v_plano.area_id) then
        raise exception 'El plano % es de %: su avance lo reporta esa área.', v_plano.numero,
          (select a.nombre from public.areas a where a.id = v_plano.area_id) using errcode = 'insufficient_privilege';
      end if;
      -- El área que trabaja por su cronograma reporta sus actividades, no planos.
      if exists (select 1 from public.areas a where a.id = v_plano.area_id and a.reporta_por = 'CRONOGRAMA') then
        raise exception '% reporta por las actividades de su cronograma, no por planos: elige la actividad en «Sobre qué».',
          (select a.nombre from public.areas a where a.id = v_plano.area_id) using errcode = 'check_violation';
      end if;
      -- Si dos supervisores lo reportan a la vez por primera vez, el segundo usa la que abrió el primero.
      insert into public.codigo_actividades (codigo_interno, area_id, descripcion, plano_id, creado_por)
      values (v_norma, v_plano.area_id, left('Plano ' || v_plano.numero || ' · ' || v_plano.nombre, 500), v_plano_id, v_yo)
      on conflict do nothing;
      select * into v_act from public.codigo_actividades where plano_id = v_plano_id;
      v_solo_sub := false;
    elsif v_cron_id is not null then
      -- Una actividad del cronograma que armó el área (migración 20261204200000).
      select * into v_cron from public.codigo_etapas where id = v_cron_id;
      if not found or v_cron.quitada_en is not null or v_cron.padre_id is null
         or exists (select 1 from public.codigo_etapas p where p.id = v_cron.padre_id and p.quitada_en is not null) then
        raise exception 'La actividad del trabajo % ya no está en el cronograma. Vuelve a cargar la pantalla.', v_orden
          using errcode = 'check_violation';
      end if;
      if v_cron.codigo_interno is distinct from v_norma then
        raise exception 'La actividad «%» es del código %, no de %.', v_cron.nombre, v_cron.codigo_interno, v_codigo
          using errcode = 'check_violation';
      end if;
      if v_cron.area_id is null or not public.puede_hoja_de_area(v_cron.area_id) then
        raise exception 'La actividad «%» es del cronograma de %: su avance lo reporta esa área.', v_cron.nombre,
          coalesce((select a.nombre from public.areas a where a.id = v_cron.area_id), 'otra área') using errcode = 'insufficient_privilege';
      end if;
      insert into public.codigo_actividades (codigo_interno, area_id, descripcion, etapa_id, creado_por)
      values (v_norma, v_cron.area_id, left(v_cron.nombre, 500), v_cron_id, v_yo)
      on conflict do nothing;
      select * into v_act from public.codigo_actividades where etapa_id = v_cron_id;
      v_solo_sub := false;
    elsif v_sub_id is not null then
      select * into v_sub from public.subcontratos where id = v_sub_id;
      if not found or v_sub.estado = 'ANULADO' then
        raise exception 'El subcontrato del trabajo % ya no está vigente. Vuelve a cargar la pantalla.', v_orden using errcode = 'check_violation';
      end if;
      -- El que Administración ya dio por terminado solo vuelve en la corrección
      -- del reporte que lo llevaba: Gerencia pudo observar las horas, no el subcontrato.
      if v_sub.estado = 'TERMINADO' then
        select exists (select 1 from public.reporte_diario_trabajos t
                         join public.codigo_actividades a on a.id = t.actividad_id
                        where t.reporte_id = p_reemplaza and a.subcontrato_id = v_sub_id) into v_sub_prev;
        if not v_sub_prev then
          raise exception 'El subcontrato % ya está terminado: Administración lo cerró y no se reporta más.', v_sub.numero
            using errcode = 'check_violation';
        end if;
      end if;
      if public.normalizar_codigo_interno(v_sub.codigo_interno) is distinct from v_norma then
        raise exception 'El subcontrato % es del código %, no de %.', v_sub.numero, v_sub.codigo_interno, v_codigo using errcode = 'check_violation';
      end if;
      if v_sub.area_id is null or not public.puede_hoja_de_area(v_sub.area_id) then
        raise exception 'El subcontrato % no es de tu área: su avance lo reporta el supervisor de %.', v_sub.numero,
          coalesce((select a.nombre from public.areas a where a.id = v_sub.area_id), 'su área') using errcode = 'insufficient_privilege';
      end if;
      insert into public.codigo_actividades (codigo_interno, area_id, descripcion, subcontrato_id, creado_por)
      values (v_norma, v_sub.area_id, left('Subcontrato ' || v_sub.numero || ' · ' || btrim(v_sub.descripcion), 500), v_sub_id, v_yo)
      on conflict do nothing;
      select * into v_act from public.codigo_actividades where subcontrato_id = v_sub_id;
    elsif v_act_id is not null then
      select * into v_act from public.codigo_actividades where id = v_act_id;
      if not found then
        raise exception 'La actividad del trabajo % no existe. Vuelve a cargar la pantalla.', v_orden using errcode = 'check_violation';
      end if;
      if v_act.codigo_interno is distinct from v_norma then
        raise exception 'La actividad «%» es del código %, no de %.', v_act.descripcion, v_act.codigo_interno, v_codigo
          using errcode = 'check_violation';
      end if;
      if not (v_act.creado_por = v_yo or (v_act.area_id is not null and public.puede_hoja_de_area(v_act.area_id))) then
        raise exception 'La actividad «%» es de otra área: su avance lo reporta esa área.', v_act.descripcion
          using errcode = 'insufficient_privilege';
      end if;
      -- La de un plano o un subcontrato se reporta eligiendo ese plano o subcontrato,
      -- que es donde se mira si sigue vigente.
      if v_act.plano_id is not null or v_act.subcontrato_id is not null or v_act.etapa_id is not null then
        raise exception 'El trabajo % va sobre un plano, una actividad del cronograma o un subcontrato: elígelo como tal en «Sobre qué». Vuelve a cargar la pantalla.', v_orden
          using errcode = 'check_violation';
      end if;
      v_solo_sub := false;
    else
      v_tdesc := regexp_replace(btrim(coalesce(v_trabajo->>'descripcion', '')), '\s+', ' ', 'g');
      if char_length(v_tdesc) not between 3 and 500 then
        raise exception 'Describe el trabajo % (de 3 a 500 caracteres).', v_orden using errcode = 'check_violation';
      end if;
      -- Una actividad propia que ya está abierta con el mismo nombre se continúa, no se abre otra.
      -- PLANTA no lleva avance: su trabajo de cada día va suelto, sin actividad.
      v_clave := lower(v_tdesc);
      if v_norma <> 'PLANTA'
         and exists (select 1 from public.reporte_diario_trabajos t where t.reporte_id = p_id and lower(t.descripcion) = v_clave) then
        raise exception 'El trabajo % repite «%»: cada actividad va una sola vez en el reporte.', v_orden, v_tdesc
          using errcode = 'check_violation';
      end if;
      select a.* into v_act
        from public.codigo_actividades a
        join public.codigo_interno_actividades_estado(v_norma) e on e.actividad_id = a.id
       where a.codigo_interno = v_norma and a.area_id is not distinct from v_reporte.area_id
         and a.plano_id is null and a.subcontrato_id is null and a.etapa_id is null
         and lower(a.descripcion) = v_clave and e.avance < 100 and v_norma <> 'PLANTA'
       limit 1;
      if found then
        raise exception 'Ya hay una actividad abierta «%» en % (va en % %%): elígela en «Sobre qué» para sumarle el avance.',
          v_act.descripcion, v_codigo,
          (select e.avance from public.codigo_interno_actividades_estado(v_norma) e where e.actividad_id = v_act.id)
          using errcode = 'check_violation';
      end if;
      if v_norma = 'PLANTA' then
        v_act := null;
      else
        insert into public.codigo_actividades (codigo_interno, area_id, descripcion, creado_por)
        values (v_norma, v_reporte.area_id, v_tdesc, v_yo)
        returning * into v_act;
      end if;
      v_solo_sub := false;
    end if;

    if v_act.id is not null and v_act.id = any(v_vistas) then
      raise exception 'El trabajo % repite «%»: cada actividad va una sola vez en el reporte.', v_orden, v_act.descripcion
        using errcode = 'check_violation';
    end if;
    v_vistas := v_vistas || v_act.id;
    v_tdesc := coalesce(v_act.descripcion, v_tdesc);

    -- Solo hacia arriba: más que lo reportado antes, menos que lo reportado después.
    -- La fila de la actividad se toma primero: dos supervisores a la vez no se pisan el avance.
    perform 1 from public.codigo_actividades where id = v_act.id for update;
    select t.avance, r.fecha into v_antes, v_antes_el
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id
     where t.actividad_id = v_act.id and r.anulado_en is null and r.id <> p_id
       and r.id is distinct from p_reemplaza and (r.fecha, coalesce(r.ubicado_en, r.creado_en)) < (p_fecha, v_ref)
     order by t.avance desc, r.fecha desc
     limit 1;
    if found and v_avance <= v_antes then
      if v_antes >= 100 then
        raise exception '«%» ya llegó al 100 %% el %: no se reporta más.', v_tdesc, to_char(v_antes_el, 'DD/MM/YYYY')
          using errcode = 'check_violation';
      end if;
      raise exception '«%» ya iba en % %% (reporte del %): pon en cuánto va ahora, % %% o más.',
        v_tdesc, v_antes, to_char(v_antes_el, 'DD/MM/YYYY'), v_antes + 1 using errcode = 'check_violation';
    end if;
    select t.avance, r.fecha into v_despues, v_despues_el
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id
     where t.actividad_id = v_act.id and r.anulado_en is null and r.id <> p_id
       and r.id is distinct from p_reemplaza and (r.fecha, coalesce(r.ubicado_en, r.creado_en)) > (p_fecha, v_ref)
     order by t.avance, r.fecha
     limit 1;
    if found and v_avance >= v_despues then
      raise exception '«%» ya tiene % %% en un reporte posterior (del %): este tiene que quedar por debajo.',
        v_tdesc, v_despues, to_char(v_despues_el, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;

    insert into public.reporte_diario_trabajos (reporte_id, orden, descripcion, avance, actividad_id)
    values (p_id, v_orden, v_tdesc, v_avance::smallint, v_act.id)
    returning id into v_tid;

    -- La actividad del cronograma empieza el día de su primer reporte y termina
    -- el día en que llega al 100 % (decisión 3 del plan del 2026-12-04). Lo que
    -- el supervisor marcó a mano antes no se pisa: el inicio queda en el más
    -- temprano y el fin, si ya estaba, se queda.
    if v_act.etapa_id is not null then
      update public.codigo_etapas
         set inicio_real = least(coalesce(inicio_real, p_fecha), p_fecha),
             fin_real = case when v_avance >= 100 and fin_real is null then p_fecha else fin_real end
       where id = v_act.etapa_id and quitada_en is null
         and (inicio_real is null or inicio_real > p_fecha or (v_avance >= 100 and fin_real is null));
    end if;

    if jsonb_typeof(coalesce(v_trabajo->'personal', '[]'::jsonb)) <> 'array' then
      raise exception 'Revisa el personal del trabajo %.', v_orden using errcode = 'check_violation';
    end if;
    if v_general and jsonb_array_length(coalesce(v_trabajo->'personal', '[]'::jsonb)) > 0 then
      raise exception 'Con personal general, la gente va una sola vez para todo el reporte, no en cada trabajo.' using errcode = 'check_violation';
    end if;
    for v_persona in select * from jsonb_array_elements(coalesce(v_trabajo->'personal', '[]'::jsonb)) loop
      perform public.reporte_diario_agregar_persona(v_reporte, v_tid, v_tdesc, v_persona);
    end loop;
  end loop;

  if v_general then
    for v_persona in select * from jsonb_array_elements(p_personal_general) loop
      perform public.reporte_diario_agregar_persona(v_reporte, null, v_asunto, v_persona);
    end loop;
  end if;

  -- El subcontratista no está en el personal: un reporte de solo subcontratos no pide horas.
  if not v_solo_sub and not exists (select 1 from public.reporte_diario_personal where reporte_id = p_id) then
    raise exception 'Pon al menos a una persona con sus horas: de ahí sale el costeo.' using errcode = 'check_violation';
  end if;

  for v_ruta in select jsonb_array_elements_text(v_fotos) loop
    v_nfoto := v_nfoto + 1;
    if v_ruta !~ ('^' || v_yo::text || '/' || p_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')
       and not (p_reemplaza is not null
                and exists (select 1 from public.reporte_diario_fotos f where f.reporte_id = p_reemplaza and f.ruta = v_ruta)) then
      raise exception 'Vuelve a poner las fotos del reporte.' using errcode = 'check_violation';
    end if;
    select * into v_objeto from storage.objects where bucket_id = 'fotos-reporte-diario' and name = v_ruta;
    if not found or v_objeto.owner_id is distinct from v_yo::text
       or v_objeto.metadata->>'mimetype' not in ('image/jpeg', 'image/png', 'image/webp')
       or coalesce((v_objeto.metadata->>'size')::bigint, 0) not between 1 and 5242880 then
      raise exception 'La foto % no terminó de subir: quítala y vuelve a ponerla.', v_nfoto using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.reporte_diario_fotos f join public.reportes_diarios r on r.id = f.reporte_id
                where f.ruta = v_ruta and r.anulado_en is null) then
      raise exception 'La foto % está repetida: quítala.', v_nfoto using errcode = 'check_violation';
    end if;
    insert into public.reporte_diario_fotos (reporte_id, orden, ruta, mime_type, tamano_bytes)
    values (p_id, v_nfoto, v_ruta, v_objeto.metadata->>'mimetype', (v_objeto.metadata->>'size')::integer);
  end loop;

  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id,
         case when p_reemplaza is null then 'Reporte diario por validar: ' else 'Reporte corregido por validar: ' end || v_asunto,
         coalesce((select a.nombre from public.areas a where a.id = v_reporte.area_id) || ' · ', '')
           || v_codigo || ' · ' || to_char(p_fecha, 'DD/MM/YYYY'),
         '/reportes-diarios/' || p_id, 'reportes_diarios', p_id
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
   where u.activo and u.id is distinct from v_yo
     and (r.codigo = 'ADMIN'
          or exists (select 1 from public.roles_permisos rp
                      where rp.rol_id = u.rol_id
                        and rp.permiso_codigo in ('reporte_diario.validar_gerencia', 'reporte_diario.validar_rrhh')));

  return p_id;
end;
$function$;
