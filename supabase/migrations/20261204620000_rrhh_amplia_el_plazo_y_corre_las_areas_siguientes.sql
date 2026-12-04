-- =============================================================================
-- RECURSOS HUMANOS AMPLÍA EL PLAZO DE UN ÁREA Y LAS SIGUIENTES SE CORREN SOLAS
-- -----------------------------------------------------------------------------
-- DKS, tras la reunión del 2026-12-04: «si RR. HH. aumenta el plazo, una
-- fórmula para que aumente el plazo de las áreas; si se aumenta el plazo de un
-- área, que se aumente todo el plazo del código interno». Es la entrega 2 del
-- plan que aprobó ese mismo día, con sus recomendaciones:
--
--   * RR. HH. amplía la fecha comprometida de una etapa con una fecha nueva o
--     sumando N días hábiles, y con su motivo. N son los días de taller entre la
--     fecha de antes y la nueva (`dias_habiles_entre`, el calendario laboral).
--   * Se corren N días hábiles, con la misma duración, solo las etapas que
--     empiezan el día en que terminaba la ampliada o después (decisión 2): las
--     que van en paralelo se quedan. La que ya empezó corre solo su fecha
--     comprometida; la terminada no se toca. Sus actividades del cronograma
--     (migración 20261204200000) que no empezaron se corren igual, para que
--     sigan dentro del plazo.
--   * Acortar no adelanta a nadie (decisión 3): se hace con «Cambiar», como antes.
--   * La fecha de entrega al cliente de la OT no se mueve (decisión 1): la mueve
--     Administración; el aviso de que el código se pasa es la entrega 3.
--   * Antes de ampliar, RR. HH. ve qué se corre (la misma función, sin
--     confirmar). Cada etapa que se mueve pasa por `guardar_etapa_codigo`: queda
--     en `codigo_etapa_cambios_de_fecha` con el mismo motivo y al área le llega
--     el aviso, como cuando se mueve una fecha a mano.
--   * La pantalla manda la fecha comprometida que vio: si ya cambió (otra
--     pestaña, un doble envío con «+N días»), no se amplía dos veces; si es el
--     mismo envío que llega otra vez, dice que ya quedó.
--   * Lo que dijo la auditoría: la etapa con una actividad ya empezada cuenta
--     como empezada (corre solo su fin); el inicio que cae en domingo o feriado
--     se cuenta desde el día de taller siguiente, para no montarse sobre la de
--     antes; la etapa sin «Empieza» se corre si su fecha va después; una etapa
--     sin área activa se nombra antes de mover nada; y la última fila dice
--     dónde termina el código, antes y después. En la segunda vuelta: una etapa
--     o actividad entera en días sin taller no queda con el fin antes del
--     inicio, la actividad no sale del plazo nuevo de su etapa, «ya quedó» solo
--     si también se pidió la misma fecha, la fecha nueva que no suma días de
--     taller se dice aparte (SIN_DIAS), y la etapa que armó su área sigue
--     siendo suya después de correrse.
-- =============================================================================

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
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  select * into v_e from public.codigo_etapas e where e.id = p_etapa;
  if not found or v_e.quitada_en is not null then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if p_confirmar then
    -- Una ampliación a la vez por código: la segunda ve lo que dejó la primera.
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_e.codigo_interno));
    select * into v_e from public.codigo_etapas e where e.id = p_etapa for update;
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

  -- Dónde terminaba el código antes: la fecha comprometida más lejana.
  select max(e.fin_plan) into v_max_antes from public.codigo_etapas e
   where e.codigo_interno = v_e.codigo_interno and e.padre_id is null and e.quitada_en is null;
  v_max_despues := v_fin;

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
    v_max_despues := greatest(v_max_despues, fin_despues);
    if p_confirmar and como in ('SE_CORRE', 'SOLO_FIN') then
      perform public.guardar_etapa_codigo(r.id, null, r.nombre, r.area_id, inicio_despues, fin_despues, v_cadena);
      -- `guardar_etapa_codigo` la da por de RR. HH.; la que armó su área sigue
      -- siendo de su área: correrla no cambia quién la corrige.
      if r.de_area then
        update public.codigo_etapas e set de_area = true where e.id = r.id;
      end if;
      -- Sus actividades, los mismos días: siguen dentro del plazo (el
      -- disparador de la 20261204200000 lo revisa igual).
      if como = 'SE_CORRE' then
        -- Dentro del plazo nuevo de su etapa, y nunca al revés (una actividad
        -- de domingo o de feriado).
        update public.codigo_etapas s
           set inicio_plan = x.ini,
               fin_plan = least(greatest(public.sumar_dias_habiles(s.fin_plan, v_n), x.ini), coalesce(fin_despues, 'infinity'::date)),
               actualizado_por = public.usuario_actual()
          from (select c.id, least(public.sumar_dias_habiles(public.sumar_dias_habiles(c.inicio_plan, 0), v_n),
                                   coalesce(fin_despues, 'infinity'::date)) as ini
                  from public.codigo_etapas c
                 where c.padre_id = r.id and c.quitada_en is null
                   and c.inicio_plan is not null and c.fin_plan is not null) x
         where s.id = x.id;
      end if;
    end if;
    return next;
  end loop;

  -- Al final, dónde termina el código: la fecha comprometida más lejana, con
  -- las que no se movieron (D1: la entrega al cliente de la OT no se toca).
  select greatest(v_max_despues, max(e.fin_plan)) into v_max_despues from public.codigo_etapas e
   where e.codigo_interno = v_e.codigo_interno and e.padre_id is null and e.quitada_en is null
     and e.id <> v_e.id and not (e.id = any(v_ids));
  etapa_id := null; nombre := v_e.codigo_interno; area := null; como := 'CODIGO';
  inicio_antes := null; inicio_despues := null; fin_antes := v_max_antes; fin_despues := v_max_despues; actividades := 0;
  return next;
end;
$$;
comment on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) is
  'Recursos Humanos amplía la fecha comprometida de una etapa (fecha nueva o N días hábiles) y corre los mismos días hábiles las etapas que empiezan cuando ella terminaba o después, con sus actividades; la que ya empezó (ella o una actividad) corre solo su fin y la terminada no se toca. La última fila (CODIGO) dice dónde termina el código antes y después. Sin p_confirmar solo dice qué se correría. Exige rrhh.tiempos_entrega_asignar.';
revoke all on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) from public, anon;
grant execute on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) to authenticated;
