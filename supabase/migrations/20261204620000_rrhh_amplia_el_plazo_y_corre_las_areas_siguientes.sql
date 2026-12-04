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
--     pestaña, un doble envío con «+N días»), no se amplía dos veces.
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
  v_e       public.codigo_etapas%rowtype;
  v_fin     date;
  v_n       integer;
  v_motivo  text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_cadena  text;
  v_area    text;
  r         public.codigo_etapas%rowtype;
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
  select a.nombre into v_area from public.areas a where a.id = v_e.area_id;
  v_cadena := 'Se amplió «' || v_e.nombre || '»' || coalesce(' (' || v_area || ')', '') || ' al '
              || to_char(v_fin, 'DD/MM/YYYY') || ': ' || coalesce(v_motivo, '');

  -- La ampliada: crece su plazo; sus actividades caben igual y no se tocan.
  etapa_id := v_e.id; nombre := v_e.nombre; area := v_area; como := 'AMPLIADA';
  inicio_antes := v_e.inicio_plan; inicio_despues := v_e.inicio_plan;
  fin_antes := v_e.fin_plan; fin_despues := v_fin; actividades := 0;
  if p_confirmar then
    perform public.guardar_etapa_codigo(v_e.id, null, v_e.nombre, v_e.area_id, v_e.inicio_plan, v_fin, v_motivo);
  end if;
  return next;

  -- Las que empiezan cuando terminaba la ampliada, o después.
  for r in
    select e.* from public.codigo_etapas e
     where e.codigo_interno = v_e.codigo_interno
       and e.padre_id is null and e.quitada_en is null and e.id <> v_e.id
       and e.fin_real is null and e.inicio_plan is not null and e.inicio_plan >= v_e.fin_plan
     order by e.inicio_plan, e.orden
  loop
    etapa_id := r.id; nombre := r.nombre;
    select a.nombre into area from public.areas a where a.id = r.area_id;
    inicio_antes := r.inicio_plan; fin_antes := r.fin_plan;
    if v_n = 0 then
      -- La fecha nueva cae en un día sin taller: no suma días de trabajo.
      como := 'SIN_CAMBIO'; inicio_despues := r.inicio_plan; fin_despues := r.fin_plan; actividades := 0;
    elsif r.inicio_real is not null then
      como := 'SOLO_FIN'; inicio_despues := r.inicio_plan;
      fin_despues := case when r.fin_plan is null then null else public.sumar_dias_habiles(r.fin_plan, v_n) end;
      actividades := 0;
    else
      como := 'SE_CORRE';
      inicio_despues := public.sumar_dias_habiles(r.inicio_plan, v_n);
      fin_despues := case when r.fin_plan is null then null else public.sumar_dias_habiles(r.fin_plan, v_n) end;
      select count(*)::int into actividades from public.codigo_etapas s
       where s.padre_id = r.id and s.quitada_en is null and s.inicio_real is null
         and s.inicio_plan is not null and s.fin_plan is not null;
    end if;
    if p_confirmar and como <> 'SIN_CAMBIO' then
      perform public.guardar_etapa_codigo(r.id, null, r.nombre, r.area_id, inicio_despues, fin_despues, v_cadena);
      -- Sus actividades que no empezaron, los mismos días: siguen dentro del plazo
      -- (el disparador de la 20261204200000 lo revisa igual).
      if como = 'SE_CORRE' then
        update public.codigo_etapas s
           set inicio_plan = public.sumar_dias_habiles(s.inicio_plan, v_n),
               fin_plan = public.sumar_dias_habiles(s.fin_plan, v_n),
               actualizado_por = public.usuario_actual()
         where s.padre_id = r.id and s.quitada_en is null and s.inicio_real is null
           and s.inicio_plan is not null and s.fin_plan is not null;
      end if;
    end if;
    return next;
  end loop;
end;
$$;
comment on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) is
  'Recursos Humanos amplía la fecha comprometida de una etapa (fecha nueva o N días hábiles) y corre los mismos días hábiles las etapas que empiezan cuando ella terminaba o después, con sus actividades; la que ya empezó corre solo su fin y la terminada no se toca. Sin p_confirmar solo dice qué se correría. Exige rrhh.tiempos_entrega_asignar.';
revoke all on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) from public, anon;
grant execute on function public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean) to authenticated;
