-- =============================================================================
-- EL CÓDIGO DICE CUÁNDO TERMINA Y AVISA SI PASA LA ENTREGA AL CLIENTE
-- -----------------------------------------------------------------------------
-- DKS, tras la reunión del 2026-12-04: «si se aumenta el plazo de un área, que
-- se aumente todo el plazo del código interno». Es la entrega 3 del plan que
-- aprobó ese mismo día, con sus recomendaciones:
--
--   * El término del código es la mayor fecha comprometida de sus etapas (las
--     de arriba, las que reparte Recursos Humanos, sin las quitadas); la etapa
--     que ya terminó cuenta con el día en que terminó. Sale solo: si Recursos
--     Humanos amplía un área (migración 20261204620000), el término se corre.
--   * El tablero de Tiempos de entrega lo muestra junto a la entrega al cliente
--     (la fecha comprometida de la OT) y dice por cuántos días hábiles la pasa;
--     la cabecera de la OT, igual, para quien la abre: Administración es quien
--     mueve esa fecha.
--   * El código que pasa la entrega va en ámbar, en «Por vencer», aunque sus
--     etapas vayan a tiempo (DKS, 2026-12-04: «Como "Por vencer" (ámbar)»).
--   * La entrega al cliente no se mueve sola (decisión 1): cuando el término
--     empieza a pasarla, o la pasa por otra cuenta, a Administración y a
--     Gerencia les llega el aviso. Se decide al cerrar la transacción: una
--     ampliación que corre cinco etapas es un aviso, con el término final. Si
--     deja de pasarla y vuelve, avisa otra vez. Quien hizo el cambio no se
--     avisa a sí mismo.
--   * Los códigos que ya pasan la entrega al aplicar esta migración avisan una
--     vez, al final.
--
-- Sin DROP de funciones, disparadores ni políticas: en producción cuelga la
-- conexión (los dos `drop constraint if exists` de la tabla de avisos, como en
-- la 20261126520000, sí pasan). El tablero con el término va en
-- una función nueva (tiempos_de_entrega_codigos_con_termino) porque cambian sus
-- columnas; la de antes queda igual para la pantalla que todavía la llame
-- durante el despliegue.
-- =============================================================================

-- 0. El cálculo que se reemplaza es el que conoce el repositorio --------------------
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.tiempos_de_entrega_codigos_calculado(text)');
  if huella is null then
    raise exception 'Falta la función tiempos_de_entrega_codigos_calculado(text): esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('356289daa4f3c25f9572e97ece8849ee', 'c8a6d0ab82ded461798fed3ca2e84e2a') then
    raise exception 'La función tiempos_de_entrega_codigos_calculado(text) no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. El término de cada código ----------------------------------------------------
create or replace function public.codigo_termino_calculado(p_codigo text default null)
returns table (codigo text, termino date)
language sql stable set search_path to 'public' as $$
  select e.codigo_interno, max(coalesce(e.fin_real, e.fin_plan))
    from public.codigo_etapas e
   where e.padre_id is null and e.quitada_en is null and coalesce(e.fin_real, e.fin_plan) is not null
     and (p_codigo is null or e.codigo_interno = public.normalizar_codigo_interno(p_codigo))
   group by e.codigo_interno;
$$;
comment on function public.codigo_termino_calculado(text) is
  'El término de cada código interno: la mayor fecha de sus etapas de arriba que no se quitaron, la comprometida o, si ya terminó, la de término. Sin permiso: lo llaman el tablero, la cabecera de la OT y el aviso. Cerrado a authenticated. Migración 20261204800000.';
revoke all on function public.codigo_termino_calculado(text) from public, anon, authenticated;

-- 1b. La vista previa de «Ampliar plazo» cuenta el término igual que el tablero ----
-- La fila CODIGO de `ampliar_plazo_de_etapa` (migración 20261204620000) decía
-- dónde termina el código con la fecha comprometida más lejana; el tablero y el
-- aviso cuentan la etapa terminada con el día en que terminó. Con una etapa
-- terminada antes (o después) de su fecha, la vista previa decía «no cambia
-- cuándo termina» y el aviso salía igual. Lo demás de la función, igual.
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.ampliar_plazo_de_etapa(uuid, date, integer, text, date, boolean)');
  if huella is null then
    raise exception 'Falta la función ampliar_plazo_de_etapa: esta base no tiene la migración 20261204620000.';
  end if;
  if huella not in ('70778cda3d2f4499a688219a85357a8a', '0d636df95359afe61ce1b576aa3909db') then
    raise exception 'La función ampliar_plazo_de_etapa no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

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

  -- Dónde terminaba el código antes: su término, como lo cuenta el tablero (la
  -- etapa terminada, con el día en que terminó; migración 20261204800000).
  select max(coalesce(e.fin_real, e.fin_plan)) into v_max_antes from public.codigo_etapas e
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

  -- Al final, dónde termina el código: lo más lejano, con las que no se movieron
  -- (la terminada, con el día en que terminó). D1: la entrega al cliente de la
  -- OT no se toca.
  select greatest(v_max_despues, max(coalesce(e.fin_real, e.fin_plan))) into v_max_despues from public.codigo_etapas e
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


-- 2. El tablero: el código que pasa la entrega va en ámbar ------------------------------
create or replace function public.tiempos_de_entrega_codigos_calculado(p_codigo text default null)
returns table (codigo text, ot_numero text, ot_estado text, cliente text, unidad text,
               fecha_entrega date, dias_habiles_entrega integer, semaforo_entrega text,
               etapas integer, etapas_terminadas integer, etapas_vencidas integer, etapas_por_vencer integer,
               etapas_sin_fecha integer, etapa_en_curso text, area_en_curso text,
               proxima_fecha date, semaforo text, ots_abiertas integer)
language sql stable set search_path to 'public' as $$
  with pedido as (
    select public.normalizar_codigo_interno(p_codigo) as codigo
  ), todas_las_ot as (
    select c.codigo, o.numero::text as numero, o.estado::text as estado, o.fecha_registro,
           cl.razon_social::text as cliente,
           nullif(concat_ws(' · ', nullif(btrim(coalesce(u.placa::text, '')), ''), tc.nombre::text), '') as unidad,
           o.fecha_entrega_comprometida as fecha_entrega
      from public.ordenes_trabajo o
      left join public.unidades u on u.id = o.unidad_id
      -- El mantenimiento y la garantía van por el número de su OT, no por el
      -- código de la unidad, que es el de su fabricación (migración 20261120500000).
      cross join lateral (select public.normalizar_codigo_interno(
                                   case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                                        then public.codigo_de_la_ot(o.numero) else u.codigo_interno end) as codigo) c
      cross join pedido q
      left join public.clientes cl on cl.id = o.cliente_id
      left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
     where c.codigo is not null
       and (q.codigo is null or c.codigo = q.codigo)
  ), de_ot as (
    select * from todas_las_ot t where t.estado <> 'ANULADA'
  ), anulado as (
    -- Todas sus OT están anuladas: el código sale del tablero aunque le queden
    -- etapas sin terminar (DKS, 2026-11-26). Sin ninguna OT no es anulado: Diseño
    -- trabaja antes de la orden.
    select t.codigo from todas_las_ot t group by t.codigo having bool_and(t.estado = 'ANULADA')
  ), ot as (
    -- Con dos OT abiertas para el mismo código manda la que se entrega antes.
    select distinct on (d.codigo) d.codigo, d.numero, d.estado, d.cliente, d.unidad, d.fecha_entrega,
           count(*) over (partition by d.codigo)::integer as abiertas
      from de_ot d
     where d.estado not in ('ENTREGADA', 'FACTURADA')
     order by d.codigo, d.fecha_entrega nulls last, d.fecha_registro nulls last, d.numero
  ), entregado as (
    -- Ya se entregó o facturó y no le queda ninguna OT abierta.
    select distinct d.codigo
      from de_ot d
     where d.estado in ('ENTREGADA', 'FACTURADA')
       and not exists (select 1 from ot o where o.codigo = d.codigo)
  ), etapa as (
    select e.id, e.codigo, e.orden, e.nombre, e.area, e.padre_id, e.fin_plan, e.inicio_real, e.fin_real, e.semaforo
      from public.tiempos_de_entrega_etapas_calculado(p_codigo) e
  ), por_codigo as (
    select e.codigo,
           count(*) filter (where e.padre_id is null)::integer as etapas,
           count(*) filter (where e.padre_id is null and e.fin_real is not null)::integer as terminadas,
           count(*) filter (where e.padre_id is null and e.semaforo = 'SIN_FECHA')::integer as sin_fecha,
           count(*) filter (where e.fin_real is null)::integer as pendientes,
           min(e.fin_plan) filter (where e.fin_real is null) as proxima
      from etapa e
     group by e.codigo
  ), por_etapa as (
    -- Cada etapa de arriba con lo peor de ella y de sus subetapas.
    select e.codigo, coalesce(e.padre_id, e.id) as raiz,
           bool_or(e.semaforo = 'ROJO') as rojo, bool_or(e.semaforo = 'AMBAR') as ambar
      from etapa e
     group by e.codigo, coalesce(e.padre_id, e.id)
  ), plazos as (
    select g.codigo,
           count(*) filter (where g.rojo)::integer as vencidas,
           count(*) filter (where g.ambar and not g.rojo)::integer as por_vencer
      from por_etapa g
     group by g.codigo
  ), en_curso as (
    -- La etapa de arriba en que va: la empezada sin terminar; si ninguna, la primera sin terminar.
    select distinct on (e.codigo) e.codigo, e.nombre, e.area
      from etapa e
     where e.padre_id is null and e.fin_real is null
     order by e.codigo, (e.inicio_real is null), e.orden
  ), termino as (
    -- El término de cada código (migración 20261204800000): si pasa la entrega
    -- al cliente, el código va en ámbar aunque sus etapas vayan a tiempo.
    select t.codigo, t.termino from public.codigo_termino_calculado(p_codigo) t
  ), codigos as (
    select o.codigo from ot o
    union
    select p.codigo from por_codigo p
     where p.pendientes > 0
       and not exists (select 1 from entregado x where x.codigo = p.codigo)
       and not exists (select 1 from anulado x where x.codigo = p.codigo)
  )
  select c.codigo, o.numero, o.estado, o.cliente, o.unidad,
         o.fecha_entrega,
         case when o.fecha_entrega is not null then public.dias_habiles_entre(current_date, o.fecha_entrega) end,
         public.semaforo_de_fecha(o.fecha_entrega),
         coalesce(p.etapas, 0), coalesce(p.terminadas, 0), coalesce(z.vencidas, 0), coalesce(z.por_vencer, 0),
         coalesce(p.sin_fecha, 0), k.nombre, k.area,
         p.proxima,
         case
           when coalesce(z.vencidas, 0) > 0 or public.semaforo_de_fecha(o.fecha_entrega) = 'ROJO' then 'ROJO'
           when coalesce(z.por_vencer, 0) > 0 or public.semaforo_de_fecha(o.fecha_entrega) = 'AMBAR'
                or t.termino > o.fecha_entrega then 'AMBAR'
           when p.proxima is not null or o.fecha_entrega is not null then 'VERDE'
           else 'SIN_FECHA'
         end,
         coalesce(o.abiertas, 0)
    from codigos c
    left join ot o on o.codigo = c.codigo
    left join por_codigo p on p.codigo = c.codigo
    left join plazos z on z.codigo = c.codigo
    left join en_curso k on k.codigo = c.codigo
    left join termino t on t.codigo = c.codigo
   order by c.codigo;
$$;
comment on function public.tiempos_de_entrega_codigos_calculado(text) is
  'El cálculo del tablero de tiempos de entrega, sin permiso: lo llaman los envoltorios, la revisión diaria de avisos y el aviso de que el código pasa la entrega. El código cuyo término pasa la entrega al cliente va en ámbar (migración 20261204800000). Cerrado a authenticated.';
revoke all on function public.tiempos_de_entrega_codigos_calculado(text) from public, anon, authenticated;
-- 3. El tablero con el término ---------------------------------------------------------
-- Las columnas del tablero y dos al final: el término y por cuántos días hábiles
-- pasa la entrega al cliente (vacío si no la pasa).
create or replace function public.tiempos_de_entrega_codigos_con_termino(p_codigo text default null)
returns table (codigo text, ot_numero text, ot_estado text, cliente text, unidad text,
               fecha_entrega date, dias_habiles_entrega integer, semaforo_entrega text,
               etapas integer, etapas_terminadas integer, etapas_vencidas integer, etapas_por_vencer integer,
               etapas_sin_fecha integer, etapa_en_curso text, area_en_curso text,
               proxima_fecha date, semaforo text, ots_abiertas integer,
               termino date, dias_pasa_entrega integer)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform public.exigir_ver_tiempos_de_entrega();
  return query
    select c.*, t.termino,
           case when t.termino > c.fecha_entrega then public.dias_habiles_entre(c.fecha_entrega, t.termino) end
      from public.tiempos_de_entrega_codigos_calculado(p_codigo) c
      left join public.codigo_termino_calculado(p_codigo) t on t.codigo = c.codigo;
end;
$$;
comment on function public.tiempos_de_entrega_codigos_con_termino(text) is
  'El tablero de tiempos de entrega (lo mismo que tiempos_de_entrega_codigos) con el término de cada código (la mayor fecha de sus etapas) y por cuántos días hábiles pasa la entrega al cliente. Exige rrhh.tiempos_entrega. Migración 20261204800000.';
revoke all on function public.tiempos_de_entrega_codigos_con_termino(text) from public, anon;
grant execute on function public.tiempos_de_entrega_codigos_con_termino(text) to authenticated;

-- 4. El término en la cabecera de la OT ----------------------------------------------
-- El código de la OT sale como en el tablero: el de su unidad, o el de su número
-- en el mantenimiento y la garantía (migración 20261120500000). Se compara con
-- la fecha de entrega de esta OT, que es la que Administración mueve aquí.
create or replace function public.termino_del_codigo_de_la_ot(p_ot uuid)
returns table (codigo text, termino date, dias_pasa_entrega integer, etapas_sin_fecha integer, terminado boolean)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_codigo text;
  v_entrega date;
begin
  if p_ot is null or not public.puede_ver_orden(p_ot) then
    return;
  end if;
  select public.normalizar_codigo_interno(
           case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                then public.codigo_de_la_ot(o.numero) else u.codigo_interno end),
         o.fecha_entrega_comprometida
    into v_codigo, v_entrega
    from public.ordenes_trabajo o
    left join public.unidades u on u.id = o.unidad_id
   where o.id = p_ot;
  if v_codigo is null then
    return;
  end if;
  -- Con etapas sin fecha el código puede terminar después; con todas
  -- terminadas, el término ya es el día en que terminó.
  return query
    select t.codigo, t.termino,
           case when t.termino > v_entrega then public.dias_habiles_entre(v_entrega, t.termino) end,
           e.sin_fecha, e.terminado
      from public.codigo_termino_calculado(v_codigo) t
      cross join (select (count(*) filter (where x.fin_real is null and x.fin_plan is null))::integer as sin_fecha,
                         coalesce(bool_and(x.fin_real is not null), false) as terminado
                    from public.codigo_etapas x
                   where x.codigo_interno = v_codigo and x.padre_id is null and x.quitada_en is null) e;
end;
$$;
comment on function public.termino_del_codigo_de_la_ot(uuid) is
  'El término del código interno de una OT (la mayor fecha de sus etapas), por cuántos días hábiles pasa la fecha de entrega de esa OT, cuántas etapas siguen sin fecha y si ya terminaron todas. Para quien puede ver la OT; vacío si no tiene código o no tiene etapas con fecha. Migración 20261204800000.';
revoke all on function public.termino_del_codigo_de_la_ot(uuid) from public, anon;
grant execute on function public.termino_del_codigo_de_la_ot(uuid) to authenticated;

-- 5. Lo avisado se anota ---------------------------------------------------------------
-- TERMINO_PASA_ENTREGA: el aviso, con el término (fin_plan) y la entrega que
-- pasaba. TERMINO_YA_NO_PASA: el código dejó de pasarla; si vuelve, avisa otra vez.
-- Se avisa cuando lo último anotado del código no es el mismo término con la
-- misma entrega.
alter table public.tiempos_entrega_avisos add column if not exists entrega date;
comment on column public.tiempos_entrega_avisos.entrega is
  'En el aviso TERMINO_PASA_ENTREGA, la fecha de entrega al cliente que el término pasaba (fin_plan es el término). Vacía en los demás.';

alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_tipo;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_tipo check (tipo in (
  'POR_VENCER', 'VENCIDA', 'RECORDATORIO', 'RESUMEN_SEMANAL', 'REVISION',
  'ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO', 'TERMINO_PASA_ENTREGA', 'TERMINO_YA_NO_PASA'));
alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_etapa;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_etapa check (
  case when tipo in ('POR_VENCER', 'VENCIDA', 'RECORDATORIO') then etapa_id is not null and codigo is null
       when tipo in ('ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO') then etapa_id is null and codigo is not null
       when tipo = 'TERMINO_PASA_ENTREGA' then etapa_id is null and codigo is not null and fin_plan is not null and entrega is not null
       when tipo = 'TERMINO_YA_NO_PASA' then etapa_id is null and codigo is not null
       else etapa_id is null and codigo is null end);
comment on table public.tiempos_entrega_avisos is
  'Cada aviso de tiempos de entrega que salió: de qué etapa o subetapa (un aviso por etapa de arriba anota cada una de las que cubre) o de qué código (la fecha de entrega al cliente, ENTREGA_*; el término que la pasa, TERMINO_*), de qué tipo, por qué fecha comprometida y a cuántas cuentas. Y cada revisión diaria que corrió (REVISION), para que el tablero diga cuándo fue la última. La escriben la revisión diaria y, para TERMINO_*, los disparadores de codigo_etapas y ordenes_trabajo. Migraciones 20261126315000, 20261126520000 y 20261204800000.';

-- 6. El aviso ------------------------------------------------------------------------------
-- Administración (`ordenes.crear`: carga la OT con su fecha de entrega) abre la
-- OT, donde la mueve con «Editar OT»; Gerencia (quien consulta los tiempos sin
-- repartirlos: Gerencia General y Gerencia de Producción) abre el código en el
-- tablero. La OT de un lote de prueba no avisa, ni la etapa de prueba que da el
-- término.
create or replace function public.avisar_si_el_codigo_pasa_la_entrega(p_codigo text)
returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  v_ruta text;
  c record;
  v_ultimo public.tiempos_entrega_avisos%rowtype;
  v_termino date;
  v_ot uuid;
  v_pasa boolean := false;
  v_dias integer;
  v_n integer;
begin
  if v_codigo is null then
    return 0;
  end if;
  -- Dos transacciones del mismo código a la vez: la segunda ve lo anotado.
  perform pg_advisory_xact_lock(hashtext('termino_pasa_entrega:' || v_codigo));

  select x.ot_numero, x.cliente, x.fecha_entrega into c
    from public.tiempos_de_entrega_codigos_calculado(v_codigo) x
   where x.codigo = v_codigo;
  if found and c.ot_numero is not null and c.fecha_entrega is not null then
    select t.termino into v_termino from public.codigo_termino_calculado(v_codigo) t;
    select o.id into v_ot from public.ordenes_trabajo o where o.numero = c.ot_numero;
    v_pasa := v_termino > c.fecha_entrega and v_ot is not null
      and not exists (select 1 from public.pruebas_filas f where f.tabla = 'ordenes_trabajo' and f.fila_id = v_ot)
      and exists (select 1 from public.codigo_etapas e
                   where e.codigo_interno = v_codigo and e.padre_id is null and e.quitada_en is null
                     and coalesce(e.fin_real, e.fin_plan) = v_termino
                     and not exists (select 1 from public.pruebas_filas f where f.tabla = 'codigo_etapas' and f.fila_id = e.id));
  end if;

  select * into v_ultimo from public.tiempos_entrega_avisos a
   where a.codigo = v_codigo and a.tipo in ('TERMINO_PASA_ENTREGA', 'TERMINO_YA_NO_PASA')
   order by a.creado_en desc, a.id desc limit 1;

  if not v_pasa then
    -- Dejó de pasarla: se anota, para que si vuelve a pasarla se avise otra vez.
    if v_ultimo.tipo = 'TERMINO_PASA_ENTREGA' then
      insert into public.tiempos_entrega_avisos (codigo, tipo, fecha, avisados, creado_en)
      values (v_codigo, 'TERMINO_YA_NO_PASA', (now() at time zone 'America/Lima')::date, 0, clock_timestamp());
    end if;
    return 0;
  end if;
  if v_ultimo.tipo = 'TERMINO_PASA_ENTREGA' and v_ultimo.fin_plan = v_termino and v_ultimo.entrega = c.fecha_entrega then
    return 0;
  end if;

  v_dias := public.dias_habiles_entre(c.fecha_entrega, v_termino);
  v_ruta := replace(replace(replace(replace(replace(replace(v_codigo, '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+');
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
  select u.id,
         'El código ' || v_codigo || case when v_dias > 0
           then ' pasa la entrega prometida por ' || v_dias || case when v_dias = 1 then ' día hábil' else ' días hábiles' end
           else ' termina después de la entrega prometida' end,
         v_codigo || ' termina el ' || to_char(v_termino, 'DD/MM/YYYY') || ' y la entrega'
           || coalesce(' a ' || c.cliente, '') || ' (OT ' || c.ot_numero || ') es el ' || to_char(c.fecha_entrega, 'DD/MM/YYYY')
           || case when v_dias > 0
                   then ': la pasa por ' || v_dias || case when v_dias = 1 then ' día hábil.' else ' días hábiles.' end
                   else ': termina después.' end
           || ' La entrega no se mueve sola: Administración la cambia en «Editar OT», después de hablar con el cliente.',
         case when x.administra then '/ordenes/' || v_ot::text
              else '/rrhh/tiempos-de-entrega/codigo?codigo=' || v_ruta end,
         'ordenes_trabajo', v_ot, clock_timestamp()
    from public.usuarios u
    cross join lateral (
      select exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'ordenes.crear') as administra,
             exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'rrhh.tiempos_entrega')
               and not exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id
                                  and rp.permiso_codigo = 'rrhh.tiempos_entrega_asignar') as gerencia
    ) x
   where u.activo
     and (x.administra or x.gerencia)
     and u.id is distinct from public.usuario_actual();
  get diagnostics v_n = row_count;
  insert into public.tiempos_entrega_avisos (codigo, tipo, fin_plan, entrega, fecha, avisados, creado_en)
  values (v_codigo, 'TERMINO_PASA_ENTREGA', v_termino, c.fecha_entrega, (now() at time zone 'America/Lima')::date, v_n, clock_timestamp());
  return v_n;
end;
$$;
comment on function public.avisar_si_el_codigo_pasa_la_entrega(text) is
  'Si el término del código (la mayor fecha de sus etapas) pasa la fecha de entrega al cliente de su OT, avisa a Administración (con la OT) y a Gerencia (con el código en el tablero), sin avisar a quien hizo el cambio; no repite mientras siga el mismo término con la misma entrega, y vuelve a avisar si deja de pasarla y la pasa otra vez. La llaman los disparadores de codigo_etapas y ordenes_trabajo al cerrar la transacción. Migración 20261204800000.';
revoke all on function public.avisar_si_el_codigo_pasa_la_entrega(text) from public, anon, authenticated;

-- 7. Cuándo se mira: al cerrar la transacción ---------------------------------------------
-- Disparadores diferidos: la ampliación corre varias etapas en la misma
-- transacción, y cada fila que cambió mira el término final. El primero avisa;
-- los demás ya lo encuentran anotado. Se crean solo si no están (sin DROP).
create or replace function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.avisar_si_el_codigo_pasa_la_entrega(new.codigo_interno);
  -- La etapa que pasó a otro código: el de antes puede dejar de pasar la entrega.
  if tg_op = 'UPDATE' and old.codigo_interno is distinct from new.codigo_interno then
    perform public.avisar_si_el_codigo_pasa_la_entrega(old.codigo_interno);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega() from public, anon, authenticated;

create or replace function public.fn_ot_mira_si_su_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_codigo text;
  v_antes text;
begin
  select case when new.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
              then public.codigo_de_la_ot(new.numero) else u.codigo_interno end
    into v_codigo
    from (select 1) x left join public.unidades u on u.id = new.unidad_id;
  perform public.avisar_si_el_codigo_pasa_la_entrega(v_codigo);
  -- La OT que cambió de unidad o de tipo de trabajo deja su código de antes:
  -- puede dejar de pasar la entrega.
  if tg_op = 'UPDATE' then
    select case when old.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                then public.codigo_de_la_ot(old.numero) else u.codigo_interno end
      into v_antes
      from (select 1) x left join public.unidades u on u.id = old.unidad_id;
    if public.normalizar_codigo_interno(v_antes) is distinct from public.normalizar_codigo_interno(v_codigo) then
      perform public.avisar_si_el_codigo_pasa_la_entrega(v_antes);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_ot_mira_si_su_codigo_pasa_la_entrega() from public, anon, authenticated;

-- «Editar OT» corrige el código interno en la unidad, sin cambiar de unidad: el
-- código nuevo y el de antes se miran igual.
create or replace function public.fn_unidad_mira_si_su_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.avisar_si_el_codigo_pasa_la_entrega(new.codigo_interno);
  perform public.avisar_si_el_codigo_pasa_la_entrega(old.codigo_interno);
  return null;
end;
$$;
revoke all on function public.fn_unidad_mira_si_su_codigo_pasa_la_entrega() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_codigo_etapas_nueva_mira_la_entrega'
                    and tgrelid = 'public.codigo_etapas'::regclass) then
    create constraint trigger trg_codigo_etapas_nueva_mira_la_entrega
      after insert on public.codigo_etapas
      deferrable initially deferred
      for each row
      when (new.padre_id is null and new.fin_plan is not null and new.quitada_en is null)
      execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();
  end if;
  -- También al quitar una etapa o al terminarla: el término puede bajar y dejar de pasar.
  if not exists (select 1 from pg_trigger where tgname = 'trg_codigo_etapas_fecha_mira_la_entrega'
                    and tgrelid = 'public.codigo_etapas'::regclass) then
    create constraint trigger trg_codigo_etapas_fecha_mira_la_entrega
      after update on public.codigo_etapas
      deferrable initially deferred
      for each row
      when (new.padre_id is null and (new.fin_plan is distinct from old.fin_plan or new.fin_real is distinct from old.fin_real
                                      or new.quitada_en is distinct from old.quitada_en or old.padre_id is not null
                                      or new.codigo_interno is distinct from old.codigo_interno))
      execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_ot_nueva_mira_su_termino'
                    and tgrelid = 'public.ordenes_trabajo'::regclass) then
    create constraint trigger trg_ot_nueva_mira_su_termino
      after insert on public.ordenes_trabajo
      deferrable initially deferred
      for each row
      when (new.fecha_entrega_comprometida is not null)
      execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();
  end if;
  -- La entrega que se mueve, la OT que pasa a otra unidad o a otro tipo de
  -- trabajo (otro código), o que se anula, se entrega o se factura, o vuelve
  -- (el tablero toma otra OT del código, o ninguna). Los demás cambios de
  -- estado no cambian nada aquí y no dejan nada pendiente en la transacción.
  if not exists (select 1 from pg_trigger where tgname = 'trg_ot_entrega_mira_su_termino'
                    and tgrelid = 'public.ordenes_trabajo'::regclass) then
    create constraint trigger trg_ot_entrega_mira_su_termino
      after update on public.ordenes_trabajo
      deferrable initially deferred
      for each row
      when (new.fecha_entrega_comprometida is distinct from old.fecha_entrega_comprometida
            or new.unidad_id is distinct from old.unidad_id
            or new.tipo_trabajo is distinct from old.tipo_trabajo
            or (new.estado::text in ('ANULADA', 'ENTREGADA', 'FACTURADA'))
               is distinct from (old.estado::text in ('ANULADA', 'ENTREGADA', 'FACTURADA')))
      execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_unidad_codigo_mira_su_termino'
                    and tgrelid = 'public.unidades'::regclass) then
    create constraint trigger trg_unidad_codigo_mira_su_termino
      after update on public.unidades
      deferrable initially deferred
      for each row
      when (new.codigo_interno is distinct from old.codigo_interno)
      execute function public.fn_unidad_mira_si_su_codigo_pasa_la_entrega();
  end if;
end $$;

-- 8. Los que ya pasan la entrega avisan una vez ---------------------------------------------
-- Sin esto, un código que ya pasaba la entrega al aplicar la migración no
-- avisaría hasta que alguien moviera una fecha. Volver a correr la migración no
-- repite: el aviso ya está anotado. En producción, el 2026-12-04, no había
-- ninguna etapa de código cargada.
do $$
declare v text;
begin
  for v in select t.codigo from public.codigo_termino_calculado(null) t order by t.codigo loop
    perform public.avisar_si_el_codigo_pasa_la_entrega(v);
  end loop;
end $$;
