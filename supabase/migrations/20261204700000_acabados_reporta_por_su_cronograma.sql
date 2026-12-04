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
-- Las fechas reales que pone el reporte se anotan como suyas
-- (`inicio_real_del_reporte`, `fin_real_del_reporte`) y se rehacen con los
-- reportes vigentes cuando uno se anula, también al corregir un observado (que
-- anula el observado y sube el corregido): un 100 % observado y corregido a 60 %
-- deja la actividad abierta. Lo que el supervisor marca a mano en «Planos y
-- etapas» no lo toca nadie más que él.
--
-- El avance que ven Gerencia y RR. HH. sale de la misma cuenta: cada actividad
-- del cronograma con su propio avance, y la etapa del área con el promedio de
-- sus actividades pesado por sus días de taller (auditoría del 2026-12-04: la
-- primera versión lo calculaba solo en una función que la pantalla no miraba).
-- Como dice R3, cuenta solo el cronograma: una tarea nueva o un subcontrato de
-- esa área en un código donde ya armó su cronograma queda en el reporte y en el
-- costeo, pero no mueve el avance (la pantalla lo dice). Mientras no lo arme, su
-- etapa sigue valiendo lo que reporta, como antes. Y sus planos no llevan
-- porcentaje de la unidad: nadie podría moverlo.
-- =============================================================================

-- Las funciones que se reemplazan, con el texto que el repositorio conoce (el de
-- antes o el de esta migración): si producción tiene otro, se detiene.
do $$
declare
  v record;
  v_actual text;
begin
  for v in select * from (values
    ('reporte_diario_opciones', 'e3f7c7a8f436bd2f000b7d5db37b0f77', '19c6c384d2c7823f94c86e32f8848f7d'),
    ('reporte_diario_insertar', 'a877ca649acfe6d2e57115b86e0a2045', '111202284c1c9b0f78bc160be5f7a840'),
    ('codigo_interno_etapas_calculado', '01ed0e32418b4a1681cd5cefd4eb3454', '055f5c79f6ddbbaedcfd82a53f32a79f'),
    ('codigo_interno_avance_calculado', '636163b04d438a31f9ac1334ab5a2c3b', 'd0fefb03cd1422269439c6b02d883af3'),
    ('codigo_interno_actividades', '26229bac6cf1d697e43da723034779ef', '16deea7388ceb0d862e402f56c8a8a5b')
    ) as t(nombre, antes, despues)
  loop
    select md5(replace(p.prosrc, E'\r', '')) into v_actual
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = v.nombre;
    if v_actual is null then
      raise exception 'No existe la función public.%: esta migración la espera.', v.nombre;
    end if;
    if v_actual not in (v.antes, v.despues) then
      raise exception 'La función public.% tiene en esta base un texto que el repositorio no conoce (md5 %). Revisar antes de reemplazarla.', v.nombre, v_actual;
    end if;
  end loop;
end $$;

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

-- Un área pasa a CRONOGRAMA solo si ninguno de sus planos vigentes lleva
-- porcentaje de la unidad: nadie podría moverlo después. Al revés lo cuida el
-- disparador de codigo_planos (al final).
create or replace function public.fn_area_va_por_cronograma_sin_planos_con_peso()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_n integer;
begin
  if new.reporta_por = 'CRONOGRAMA' and old.reporta_por is distinct from 'CRONOGRAMA' then
    select count(*) into v_n from public.codigo_planos p where p.area_id = new.id and p.anulado_en is null and p.peso > 0;
    if v_n > 0 then
      raise exception '% tiene % plano(s) con porcentaje de la unidad: Diseño tiene que quitárselo antes de que el área reporte por su cronograma.',
        new.nombre, v_n using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_area_va_por_cronograma_sin_planos_con_peso() from public, anon, authenticated;
create or replace trigger trg_areas_va_por_cronograma_sin_planos_con_peso
  before update on public.areas
  for each row execute function public.fn_area_va_por_cronograma_sin_planos_con_peso();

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

-- De dónde salió la fecha real: del reporte diario (se rehace si el reporte se
-- anula) o de «Planos y etapas» (la marcó el supervisor y queda).
alter table public.codigo_etapas
  add column if not exists inicio_real_del_reporte boolean not null default false,
  add column if not exists fin_real_del_reporte boolean not null default false;
comment on column public.codigo_etapas.inicio_real_del_reporte is
  'El inicio real lo puso el primer reporte diario de la actividad del cronograma: se rehace con los reportes vigentes si uno se anula.';
comment on column public.codigo_etapas.fin_real_del_reporte is
  'El fin real lo puso el reporte diario que llegó al 100 %: se rehace con los reportes vigentes si uno se anula.';

-- R3. El avance de la etapa del área que trabaja por cronograma. Cada actividad
-- de su cronograma lleva su propio avance (el de su reporte; terminada, 100), y
-- la etapa vale el promedio de sus actividades pesado por sus días de taller:
-- la que nadie reportó cuenta 0. Las demás áreas, como antes: la etapa con lo
-- que reporta su área y la subetapa con lo de su etapa.
create or replace function public.codigo_interno_etapas_calculado(p_codigo text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, codigo text, orden smallint, nombre text, area_id uuid, area text, area_codigo text, inicio_plan date, fin_plan date, inicio_real date, fin_real date, nota text, actualizado_en timestamp with time zone, reportes integer, primer_reporte date, ultimo_reporte date, avance_reportado numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
-- obs-diseno-2026-11-06
-- acabados-por-cronograma-2026-12-04
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  return query
  with viva as (
    select e.*,
           count(*) filter (where e.padre_id is null) over (partition by e.codigo_interno, e.area_id) as del_area
      from public.codigo_etapas e
     where e.quitada_en is null and (v_codigo is null or e.codigo_interno = v_codigo)
  ), etapa as (
    -- La subetapa sigue a su etapa: toma el reporte del área si su etapa lo toma.
    select v.*, coalesce(p.del_area, v.del_area) as del_area_arriba,
           coalesce(p.inicio_real, v.inicio_real) as inicio_arriba,
           case when v.padre_id is null then v.fin_real else p.fin_real end as fin_arriba
      from viva v left join viva p on p.id = v.padre_id
  ), reporte as (
    select public.normalizar_codigo_interno(r.codigo_interno) as codigo, r.area_id, r.id, r.fecha, r.creado_en
      from public.reportes_diarios r
     where r.anulado_en is null and r.area_id is not null
       and (v_codigo is null or public.normalizar_codigo_interno(r.codigo_interno) = v_codigo)
  ), por_area as (
    select r.codigo, r.area_id, count(*)::integer as reportes, min(r.fecha) as primero, max(r.fecha) as ultimo
      from reporte r group by r.codigo, r.area_id
  ), del_cronograma as (
    -- Las actividades del cronograma del área que reporta por él, con lo suyo:
    -- su avance y sus reportes (no los del área entera).
    select s.id, s.padre_id, s.area_id, s.inicio_real, s.fin_real, k.avance, k.reportes, k.primero, k.ultimo,
           greatest(coalesce(public.dias_habiles_entre(s.inicio_plan - 1, s.fin_plan), 1), 1)::numeric as dias
      from etapa s
      join public.areas ar on ar.id = s.area_id and ar.reporta_por = 'CRONOGRAMA'
      join etapa pe on pe.id = s.padre_id
      left join public.codigo_actividades x on x.etapa_id = s.id
      -- El avance solo sube de un reporte al siguiente: lo que lleva es el mayor vigente.
      left join lateral (
        select max(t.avance)::numeric as avance, count(*)::integer as reportes, min(r.fecha) as primero, max(r.fecha) as ultimo
          from public.reporte_diario_trabajos t
          join public.reportes_diarios r on r.id = t.reporte_id
         where t.actividad_id = x.id and r.anulado_en is null
      ) k on true
  ), area_con_cronograma as (
    -- El área que ya armó cronograma en el código avanza solo por él: su otra
    -- etapa, sin actividades, no toma lo que reporta el área (lo contaría dos
    -- veces, y la tarea nueva que no cuenta).
    select distinct c.area_id, e.codigo_interno
      from del_cronograma c join etapa e on e.id = c.id
  ), de_su_cronograma as (
    select c.padre_id,
           round(sum(case when c.fin_real is not null then 100 else coalesce(c.avance, 0) end * c.dias) / sum(c.dias))::numeric as avance,
           min(c.inicio_real) as empezo
      from del_cronograma c group by c.padre_id
  )
  -- La etapa del cronograma empieza cuando empieza su primera actividad.
  select e.id, e.codigo_interno, e.orden, e.nombre, e.area_id, a.nombre::text, a.codigo::text,
         e.inicio_plan, e.fin_plan, coalesce(e.inicio_real, ds.empezo), e.fin_real, e.nota, e.actualizado_en,
         case when dc.id is not null then coalesce(dc.reportes, 0) else coalesce(pa.reportes, 0) end,
         case when dc.id is not null then dc.primero else pa.primero end,
         case when dc.id is not null then dc.ultimo else pa.ultimo end,
         case when dc.id is not null then dc.avance
              when ds.padre_id is not null then ds.avance
              when ac.area_id is not null then null
              when e.del_area_arriba > 1 and e.inicio_arriba is null and e.fin_arriba is null
                   and e.inicio_real is null and e.fin_real is null then null
              else av.avance end
    from etapa e
    left join public.areas a on a.id = e.area_id
    left join por_area pa on pa.codigo = e.codigo_interno and pa.area_id = e.area_id
    left join public.codigo_interno_resto_por_area_calculado(v_codigo) av on av.codigo = e.codigo_interno and av.area_id = e.area_id
    left join del_cronograma dc on dc.id = e.id
    left join de_su_cronograma ds on ds.padre_id = e.id
    left join area_con_cronograma ac on ac.area_id = e.area_id and ac.codigo_interno = e.codigo_interno
   order by e.codigo_interno, e.orden;
end;
$function$;

-- El avance del código: la etapa del área que reporta por cronograma vale lo
-- que da arriba (ya pesado y contando las terminadas), no el promedio simple de
-- sus actividades, que la contaría dos veces.
create or replace function public.codigo_interno_avance_calculado(p_codigo text)
 RETURNS TABLE(codigo text, peso numeric, de_planos numeric, resto numeric, resto_por text, etapas integer, etapas_terminadas integer, trabajos integer, trabajos_terminados integer, ultimo_reporte date)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  -- obs-diseno-2026-11-06
  -- acabados-por-cronograma-2026-12-04
  with actividad as (
    select a.*, exists (select 1 from public.codigo_planos p
                         where p.id = a.plano_id and p.anulado_en is null and p.peso > 0) as de_plano
      from public.codigo_interno_actividades_estado(p_codigo) a
  ), toda_etapa as (
    select e.*, x.padre_id, coalesce(ar.reporta_por = 'CRONOGRAMA', false) as por_cronograma,
           case when e.fin_real is not null then 100 else coalesce(e.avance_reportado, 0) end as valor
      from public.codigo_interno_etapas_calculado(p_codigo) e
      join public.codigo_etapas x on x.id = e.id
      left join public.areas ar on ar.id = e.area_id
  ), de_sus_subetapas as (
    select s.padre_id, avg(s.valor) as valor from toda_etapa s where s.padre_id is not null group by s.padre_id
  ), etapa as (
    select e.codigo,
           count(*)::integer as etapas,
           count(*) filter (where e.fin_real is not null)::integer as terminadas,
           avg(case when e.fin_real is not null then 100
                    when e.por_cronograma then e.valor
                    else coalesce(s.valor, e.valor) end) as avance
      from toda_etapa e
      left join de_sus_subetapas s on s.padre_id = e.id
     where e.padre_id is null
     group by e.codigo
  ), trabajo as (
    select a.codigo, count(*)::integer as trabajos, count(*) filter (where a.avance >= 100)::integer as terminados,
           avg(a.avance) filter (where not a.de_plano) as avance, max(a.ultima_fecha) as ultimo
      from actividad a group by a.codigo
  ), plano as (
    select k.codigo, sum(k.peso) as peso, sum(k.peso * k.avance / 100) as aporte
      from public.codigo_interno_avance_planos_calculado(p_codigo) k
     group by k.codigo
     having sum(k.peso) > 0
  ), codigos as (
    select e.codigo from etapa e union select t.codigo from trabajo t union select p.codigo from plano p
  )
  select c.codigo, coalesce(p.peso, 0), coalesce(p.aporte, 0), coalesce(e.avance, t.avance, 0),
         case when e.codigo is not null then 'ETAPAS' else 'ACTIVIDADES' end,
         coalesce(e.etapas, 0), coalesce(e.terminadas, 0),
         coalesce(t.trabajos, 0), coalesce(t.terminados, 0), t.ultimo
    from codigos c
    left join etapa e on e.codigo = c.codigo
    left join trabajo t on t.codigo = c.codigo
    left join plano p on p.codigo = c.codigo
   where c.codigo is not null and c.codigo <> 'PLANTA';
end;
$function$;

-- En «Cada trabajo» del código, la actividad del cronograma se dice como tal.
create or replace function public.codigo_interno_actividades(p_codigo text)
 RETURNS TABLE(clave text, area text, descripcion text, tipo text, cuenta text, avance numeric, ultima_fecha date, reportes integer, historial jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
begin
  perform public.exigir_permiso('codigos_internos.ver');
  if v_codigo is null then
    return;
  end if;
  return query
  with estado as (
    select * from public.codigo_interno_actividades_estado(v_codigo)
  ), fila as (
    select coalesce(t.actividad_id::text,
                    'texto:' || coalesce(r.area_id::text, '') || ':' || lower(regexp_replace(btrim(t.descripcion), '\s+', ' ', 'g'))) as clave,
           r.fecha, coalesce(r.ubicado_en, r.creado_en) as creado_en, t.orden, t.avance
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id
     where r.anulado_en is null and public.normalizar_codigo_interno(r.codigo_interno) = v_codigo
  )
  select e.clave, a.nombre::text, e.descripcion,
         case when e.plano_id is not null then 'PLANO' when e.subcontrato_id is not null then 'SUBCONTRATO'
              when exists (select 1 from public.codigo_actividades x where x.id = e.actividad_id and x.etapa_id is not null) then 'CRONOGRAMA'
              when e.actividad_id is not null then 'PROPIA' else 'TEXTO' end,
         case when v_codigo = 'PLANTA' then 'NADA'
              when exists (select 1 from public.codigo_planos p where p.id = e.plano_id and p.peso > 0) then 'PLANO'
              -- La actividad que el área quitó de su cronograma ya no cuenta.
              when exists (select 1 from public.codigo_actividades x
                             join public.codigo_etapas q on q.id = x.etapa_id
                            where x.id = e.actividad_id and q.quitada_en is not null) then 'NADA'
              -- El área que ya armó su cronograma en el código avanza por él: lo demás no cuenta.
              when exists (select 1 from public.areas ar where ar.id = e.area_id and ar.reporta_por = 'CRONOGRAMA')
                   and not exists (select 1 from public.codigo_actividades x where x.id = e.actividad_id and x.etapa_id is not null)
                   and exists (select 1 from public.codigo_etapas s
                                join public.codigo_etapas pe on pe.id = s.padre_id and pe.quitada_en is null
                               where s.codigo_interno = v_codigo and s.area_id = e.area_id and s.quitada_en is null) then 'NADA'
              else 'ETAPA' end,
         e.avance, e.ultima_fecha, e.reportes,
         (select jsonb_agg(jsonb_build_object('fecha', f.fecha, 'avance', f.avance) order by f.fecha, f.creado_en, f.orden)
            from fila f where f.clave = e.clave)
    from estado e
    left join public.areas a on a.id = e.area_id
   order by e.ultima_fecha desc, e.avance, e.descripcion;
end;
$function$;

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
  select u.tipo, u.id, u.etiqueta, u.area, u.avance, u.ultima_fecha, u.peso, u.tope, u.tope_fecha
    from (
  select 'PLANO'::text as tipo, p.id, ('Plano ' || p.numero || ' · ' || p.nombre)::text as etiqueta, a.nombre::text as area,
         e.avance, e.ultima_fecha, p.peso, sg.tope, sg.tope_fecha, null::text as en_orden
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
         k.avance, k.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha, null::text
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
  -- El rótulo es corto para el teléfono: el nombre y sus días; la etapa, solo si
  -- el área tiene más de una en el código.
  select 'CRONOGRAMA', s.id,
         (s.nombre
            || case when (select count(*) from public.codigo_etapas q
                           where q.codigo_interno = s.codigo_interno and q.area_id = s.area_id
                             and q.padre_id is null and q.quitada_en is null) > 1
                    then ' · ' || pe.nombre else '' end
            || case when s.inicio_plan is null or s.fin_plan is null then ''
                    when s.inicio_plan = s.fin_plan then ' · el ' || to_char(s.inicio_plan, 'DD/MM')
                    else ' · del ' || to_char(s.inicio_plan, 'DD/MM') || ' al ' || to_char(s.fin_plan, 'DD/MM') end)::text,
         a.nombre::text, e.avance, e.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha,
         concat_ws('|', to_char(pe.inicio_plan, 'YYYYMMDD'), lpad(pe.orden::text, 5, '0'),
                   to_char(s.inicio_plan, 'YYYYMMDD'), lpad(s.orden::text, 5, '0'))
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
  select 'ACTIVIDAD', x.id, x.descripcion, a.nombre::text, e.avance, e.ultima_fecha, null::numeric, sg.tope, sg.tope_fecha, null::text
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
    ) u
   order by u.tipo, coalesce(u.en_orden, u.etiqueta), u.etiqueta;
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
  perform 1 from public.codigo_etapas e
   where e.id in (select (j->>'cronograma_id')::uuid from jsonb_array_elements(p_trabajos) j where j->>'cronograma_id' ~ '^[0-9a-fA-F-]{36}$')
   order by e.id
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
      -- La regla se cierra por los dos lados: el área que reporta por planos no
      -- reporta su cronograma (su avance sigue saliendo de los planos).
      if not exists (select 1 from public.areas a where a.id = v_cron.area_id and a.reporta_por = 'CRONOGRAMA') then
        raise exception '% reporta por planos, no por las actividades de su cronograma: elige el plano en «Sobre qué».',
          (select a.nombre from public.areas a where a.id = v_cron.area_id) using errcode = 'check_violation';
      end if;
      -- La terminada no se reporta más, salvo en la corrección del reporte que la
      -- llevaba. Si la terminó un reporte, se corrige ese reporte; si la marcó el
      -- supervisor, se reabre donde la marcó.
      if v_cron.fin_real is not null
         and not exists (select 1 from public.reporte_diario_trabajos t
                           join public.codigo_actividades a on a.id = t.actividad_id
                          where t.reporte_id = p_reemplaza and a.etapa_id = v_cron_id) then
        if v_cron.fin_real_del_reporte then
          raise exception 'La actividad «%» llegó al 100 %% con el reporte del %: si no terminó, pide a Gerencia o a Recursos Humanos que observen ese reporte para corregirlo.',
            v_cron.nombre, to_char(v_cron.fin_real, 'DD/MM/YYYY') using errcode = 'check_violation';
        end if;
        raise exception 'La actividad «%» ya terminó el %: si sigue, reábrela en «Planos y etapas».', v_cron.nombre,
          to_char(v_cron.fin_real, 'DD/MM/YYYY') using errcode = 'check_violation';
      end if;
      -- Como el plano («Plano N · nombre»): el nombre con su etapa, para que el
      -- reporte, el costeo y el código digan de dónde es.
      insert into public.codigo_actividades (codigo_interno, area_id, descripcion, etapa_id, creado_por)
      values (v_norma, v_cron.area_id,
              left(v_cron.nombre || coalesce(' · ' || (select p.nombre from public.codigo_etapas p where p.id = v_cron.padre_id), ''), 500),
              v_cron_id, v_yo)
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
    -- el día en que llega al 100 % (decisión 3 del plan del 2026-12-04).
    if v_act.etapa_id is not null then
      perform public.cronograma_fechas_por_reporte(v_act.etapa_id, true);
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

-- R3. Las fechas reales de la actividad del cronograma salen de sus reportes
-- vigentes: el inicio, el día del primero; el fin, el día del primero que llegó
-- al 100 %. Se rehacen al reportar y al anular un reporte (también el observado
-- que se corrige), pero solo las que puso un reporte: lo que el supervisor marcó
-- a mano en «Planos y etapas» se queda: el reporte pone el inicio o el fin solo
-- si la actividad no lo tenía.
create or replace function public.cronograma_fechas_por_reporte(p_etapa uuid, p_al_reportar boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_e      public.codigo_etapas%rowtype;
  v_ini    date;
  v_fin    date;
  v_inicio date;
  v_final  date;
  v_ini_r  boolean;
  v_fin_r  boolean;
  v_area   text;
begin
  select * into v_e from public.codigo_etapas where id = p_etapa and quitada_en is null for no key update;
  if not found then
    return;
  end if;
  select min(r.fecha), min(r.fecha) filter (where t.avance >= 100) into v_ini, v_fin
    from public.reporte_diario_trabajos t
    join public.reportes_diarios r on r.id = t.reporte_id
    join public.codigo_actividades x on x.id = t.actividad_id
   where x.etapa_id = p_etapa and r.anulado_en is null;

  v_inicio := v_e.inicio_real;
  v_ini_r := v_e.inicio_real_del_reporte;
  if v_e.inicio_real_del_reporte then
    v_inicio := v_ini;
    v_ini_r := v_ini is not null;
  elsif p_al_reportar and v_ini is not null and v_e.inicio_real is null then
    v_inicio := v_ini;
    v_ini_r := true;
  end if;

  v_final := v_e.fin_real;
  v_fin_r := v_e.fin_real_del_reporte;
  if v_e.fin_real_del_reporte then
    v_final := v_fin;
    v_fin_r := v_fin is not null;
  elsif p_al_reportar and v_e.fin_real is null and v_fin is not null then
    v_final := v_fin;
    v_fin_r := true;
  end if;
  -- Nunca termina antes de empezar.
  if v_final is not null and (v_inicio is null or v_inicio > v_final) then
    v_inicio := coalesce(least(v_ini, v_final), v_final);
    v_ini_r := v_fin_r;
  end if;

  if v_inicio is not distinct from v_e.inicio_real and v_final is not distinct from v_e.fin_real
     and v_ini_r = v_e.inicio_real_del_reporte and v_fin_r = v_e.fin_real_del_reporte then
    return;
  end if;
  perform set_config('metalwork.fechas_del_reporte', 'si', true);
  update public.codigo_etapas
     set inicio_real = v_inicio, fin_real = v_final,
         inicio_real_del_reporte = v_ini_r, fin_real_del_reporte = v_fin_r,
         actualizado_por = coalesce(public.usuario_actual(), actualizado_por)
   where id = p_etapa;
  perform set_config('metalwork.fechas_del_reporte', '', true);

  -- Como al marcarla terminada a mano: Diseño se entera, y si fue después de lo
  -- programado, lo dice.
  if p_al_reportar and v_e.fin_real is null and v_final is not null and public.usuario_actual() is not null
     -- Corregir un reporte anula el observado antes de subir el corregido: si el
     -- fin vuelve a quedar el mismo, Diseño ya lo sabía.
     and coalesce(current_setting('metalwork.fin_antes_' || replace(p_etapa::text, '-', ''), true), '') <> v_final::text then
    select nombre into v_area from public.areas where id = v_e.area_id;
    perform public.avisar_a_diseno(
      'Actividad terminada: ' || v_e.nombre || ' de ' || v_e.codigo_interno,
      coalesce(v_area, 'El área') || ' la reportó al 100 % el ' || to_char(v_final, 'DD/MM/YYYY')
        || case when v_e.fin_plan is not null and v_final > v_e.fin_plan
                then ', después de lo programado (' || to_char(v_e.fin_plan, 'DD/MM/YYYY') || ').' else '.' end,
      '/diseno/codigo?codigo=' || replace(replace(v_e.codigo_interno, '/', '%2F'), ' ', '+') || '&vista=etapas',
      'codigo_etapas', p_etapa);
  end if;
end;
$$;
revoke all on function public.cronograma_fechas_por_reporte(uuid, boolean) from public, anon, authenticated;

-- Lo que se marca a mano deja de ser del reporte: el reporte ya no lo rehace.
-- Y lo que cerró un reporte al 100 % no se reabre a mano: quedaría en 100 %,
-- abierta y sin poder reportarse; se corrige observando ese reporte.
create or replace function public.fn_etapa_fecha_real_de_quien()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_el date;
begin
  if coalesce(current_setting('metalwork.fechas_del_reporte', true), '') <> 'si' then
    if old.fin_real is not null and new.fin_real is null then
      select min(r.fecha) into v_el
        from public.reporte_diario_trabajos t
        join public.reportes_diarios r on r.id = t.reporte_id
        join public.codigo_actividades x on x.id = t.actividad_id
       where x.etapa_id = new.id and r.anulado_en is null and t.avance >= 100;
      if v_el is not null then
        raise exception 'La actividad «%» llegó al 100 %% con el reporte del %: si no terminó, pide a Gerencia o a Recursos Humanos que observen ese reporte para corregirlo.',
          new.nombre, to_char(v_el, 'DD/MM/YYYY') using errcode = 'check_violation';
      end if;
    end if;
    new.inicio_real_del_reporte := case when new.inicio_real is distinct from old.inicio_real then false
                                        else old.inicio_real_del_reporte end;
    new.fin_real_del_reporte := case when new.fin_real is distinct from old.fin_real then false
                                     else old.fin_real_del_reporte end;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_etapa_fecha_real_de_quien() from public, anon, authenticated;
create or replace trigger trg_codigo_etapas_fecha_real_de_quien
  before update on public.codigo_etapas
  for each row execute function public.fn_etapa_fecha_real_de_quien();

-- Al anular un reporte (también el observado que se corrige), las actividades
-- del cronograma que llevaba rehacen sus fechas con los reportes que quedan.
create or replace function public.fn_reporte_anulado_rehace_el_cronograma()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_etapa uuid;
begin
  for v_etapa in
    select distinct x.etapa_id
      from public.reporte_diario_trabajos t
      join public.codigo_actividades x on x.id = t.actividad_id
     where t.reporte_id = new.id and x.etapa_id is not null
     order by 1
  loop
    perform set_config('metalwork.fin_antes_' || replace(v_etapa::text, '-', ''),
                       coalesce((select fin_real::text from public.codigo_etapas where id = v_etapa), ''), true);
    perform public.cronograma_fechas_por_reporte(v_etapa, false);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_reporte_anulado_rehace_el_cronograma() from public, anon, authenticated;
create or replace trigger trg_reportes_diarios_anulado_rehace_el_cronograma
  after update on public.reportes_diarios
  for each row when (old.anulado_en is null and new.anulado_en is not null)
  execute function public.fn_reporte_anulado_rehace_el_cronograma();

-- El plano de un área que reporta por su cronograma no lleva porcentaje de la
-- unidad: el área no lo reporta y se quedaría en 0 (auditoría del 2026-12-04).
create or replace function public.fn_plano_sin_peso_si_el_area_va_por_cronograma()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if coalesce(new.peso, 0) > 0
     and (tg_op = 'INSERT' or new.peso is distinct from old.peso or new.area_id is distinct from old.area_id)
     and exists (select 1 from public.areas a where a.id = new.area_id and a.reporta_por = 'CRONOGRAMA') then
    raise exception '% trabaja por las actividades de su cronograma: su avance sale de ellas, y sus planos no llevan porcentaje de la unidad.',
      (select a.nombre from public.areas a where a.id = new.area_id) using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_plano_sin_peso_si_el_area_va_por_cronograma() from public, anon, authenticated;
create or replace trigger trg_codigo_planos_sin_peso_si_va_por_cronograma
  before insert or update on public.codigo_planos
  for each row execute function public.fn_plano_sin_peso_si_el_area_va_por_cronograma();
