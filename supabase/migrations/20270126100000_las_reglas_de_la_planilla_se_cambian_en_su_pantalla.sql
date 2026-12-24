-- =============================================================================
-- LAS REGLAS DE LA PLANILLA SE CAMBIAN DESDE SU PANTALLA
-- (StudioGRCI, 23/12/2026: «eso permite que pueda modificarlo ella en configuraciones»)
-- -----------------------------------------------------------------------------
-- La planilla diaria paga el mes completo (20270107140000) con tres reglas que el
-- contador de la empresa todavía tiene que confirmar y que estaban escritas en la
-- función: cambiarlas pedía otra migración. Ahora las cambia Recursos Humanos, como ya
-- cambia la regla de tardanza y la de horas extras:
--
--   1. CUÁNTO MÁS SE PAGA LA HORA TRABAJADA UN DOMINGO O FERIADO, en porcentaje. Hoy 0:
--      va a la hora ordinaria, además del descanso. La ley pide 100 % si no se da otro
--      día de descanso a cambio (D. Leg. 713, arts. 3 y 9). Las horas que pasan de 8 ese
--      día llevan el mayor entre este recargo y el de las horas extras.
--   2. EL DOMINGO O FERIADO DE LA SEMANA EN QUE SE FALTÓ. ENTERO (hoy): lo cobra quien fue
--      al menos un día. PROPORCIONAL: según los días de taller que fue esa semana (5 de 6
--      días, 5/6 del domingo), que es lo que pide el D. Leg. 713 (art. 4). El 1 de
--      mayo se paga entero igual.
--   3. EL MES DE QUIEN ENTRA A MITAD DE MES. CALENDARIO (hoy): 8 horas por cada día
--      que estuvo. TREINTA: el mes cuenta 30 días: el 31 no suma y febrero se completa a
--      30. Nunca quita un día trabajado. Quien se va antes de fin de mes cobra los días que
--      estuvo con las dos, y quien está todo el mes cobra 30 días con las dos.
--
-- CADA REGLA RIGE DESDE UNA FECHA. La planilla paga cada día con la que regía ese día:
-- un reporte de diciembre que se valida en enero se paga con la de diciembre. No se
-- corrige ni se borra: se guarda otra, que manda desde su fecha en adelante, y queda quién
-- y cuándo. No puede regir en días que una planilla vigente ya pagó: diría que se pagó
-- con una regla lo que se pagó con otra.
--
-- Mientras nadie guarde ninguna, todo se paga igual que hoy. El recargo queda en el
-- renglón de la planilla y va al costo de los códigos como el de las extras.
--
-- Redefine cinco funciones con la guarda de su texto. Idempotente. No toca datos.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "descansos_sin_pagar(boolean)": ["6602cca2e61f635a14badc40ef14c45f", "269fa58eb374ad31dff25c736c669902"],
    "dias_sin_taller(date,date)": ["4ec3fe2ce19adc9fead5bacb8901a994", "767c015ddc8eea35db95aeaf60c1f9d5"],
    "enviar_planilla_diaria(uuid)": ["23fdfd01b23b867fd3fad5dae8b27e21", "93d71723da9f4fb721018e069b018344"],
    "planilla_al_costo(uuid)": ["29fe187e4ebdfa93d0e8ff1665f6656b", "8a61f7982146c68ac4d85e2a637e0477"],
    "codigo_interno_lineas_recargo(text)": ["03446d7367d658c8039c7bc6401b1478", "13c9a6d3019d1c999a939365bcc467a7"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Quién las cambia -------------------------------------------------------------------------------
-- Un permiso propio: quien arma la planilla y quien decide cómo se paga pueden no ser el mismo puesto.
insert into public.permisos (codigo, modulo, descripcion) values
  ('planilla_diaria.reglas', 'Recursos Humanos',
   'Cambiar las reglas de la planilla diaria: el recargo del domingo o feriado trabajado, el domingo de quien faltó y el mes de quien entra a mitad de mes')
on conflict (codigo) do nothing;
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'planilla_diaria.reglas' from public.roles r where r.codigo = 'RECURSOS_HUMANOS'
on conflict do nothing;

-- 2. Las reglas, cada una con la fecha desde la que rige ----------------------------------------------
create table if not exists public.planilla_diaria_reglas (
  id                    uuid primary key default gen_random_uuid(),
  -- El orden en que se guardaron: para un día manda la última guardada que ya regía.
  orden                 bigint generated always as identity unique,
  rige_desde            date not null,
  recargo_descanso      numeric(5, 2) not null,
  descanso_con_faltas   text not null,
  mes_incompleto        text not null,
  registrado_por        uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  registrado_en         timestamptz not null default now(),
  constraint ck_planilla_diaria_reglas check (
    recargo_descanso between 0 and 200
    and descanso_con_faltas in ('ENTERO', 'PROPORCIONAL')
    and mes_incompleto in ('CALENDARIO', 'TREINTA'))
);
comment on table public.planilla_diaria_reglas is
  'Cómo paga la planilla diaria el domingo o feriado trabajado, el domingo de quien faltó y el mes de quien entra a mitad de mes, desde cada fecha. No se corrige ni se borra: se guarda otra, que manda desde su fecha en adelante. Sin ninguna: sin recargo, domingo entero y días de calendario.';
-- Sin auditoría genérica: la fila ya dice quién y cuándo y no se corrige, y su copia en `audit_log` dejaría leer el
-- recargo a quien `dias_sin_taller` se lo tapa.
select public.activar_registro_de_prueba('planilla_diaria_reglas');

alter table public.planilla_diaria_reglas enable row level security;
drop policy if exists ver_planilla_diaria_reglas on public.planilla_diaria_reglas;
create policy ver_planilla_diaria_reglas on public.planilla_diaria_reglas for select to authenticated
  using ((select public.puede_ver_planilla_diaria()) or (select public.tiene_permiso('planilla_diaria.reglas')));
-- Se escribe solo por `planilla_diaria_guardar_reglas`.
revoke all on public.planilla_diaria_reglas from public, anon, authenticated;
grant select on public.planilla_diaria_reglas to authenticated;

-- 3. Las que rigen un día ---------------------------------------------------------------------------------
create or replace function public.reglas_de_la_planilla(p_dia date)
returns table (recargo_descanso numeric, descanso_con_faltas text, mes_incompleto text)
language plpgsql
stable
rows 1
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
    select coalesce(r.recargo_descanso, 0), coalesce(r.descanso_con_faltas, 'ENTERO'), coalesce(r.mes_incompleto, 'CALENDARIO')
      from (select 1) x
      left join lateral (select g.* from public.planilla_diaria_reglas g where g.rige_desde <= p_dia order by g.orden desc limit 1) r on true;
end;
$$;
revoke all on function public.reglas_de_la_planilla(date) from public, anon, authenticated;
comment on function public.reglas_de_la_planilla(date) is
  'Las reglas de la planilla diaria que rigen ese día: la última guardada con fecha de ese día o anterior. Sin ninguna, las de siempre. Interna.';

create or replace function public.recargo_del_descanso(p_dia date)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $$
begin
  if public.es_laborable(p_dia) then
    return 0;
  end if;
  return (select g.recargo_descanso from public.reglas_de_la_planilla(p_dia) g);
end;
$$;
revoke all on function public.recargo_del_descanso(date) from public, anon, authenticated;
comment on function public.recargo_del_descanso(date) is
  'El recargo, en porcentaje, de las horas trabajadas ese día: 0 si hubo taller; si no, el de la regla que regía. Interna.';

-- La pantalla pregunta por los días sin taller: ahora también con qué recargo van las horas
-- trabajadas. Cambia lo que devuelve, así que se suelta y se crea de nuevo.
drop function if exists public.dias_sin_taller(date, date);
create function public.dias_sin_taller(p_desde date, p_hasta date)
returns table (fecha date, feriado boolean, recargo numeric)
language plpgsql
stable security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  -- El recargo es de la planilla: a quien no la ve se le dice que no lo sabe, no 0.
  v_ve constant boolean := public.puede_ver_planilla_diaria();
begin
  return query
    select d.fecha, exists (select 1 from public.feriados f where f.fecha = d.fecha and not f.laborable),
           case when v_ve then (select g.recargo_descanso from public.reglas_de_la_planilla(d.fecha) g) end
      from (select g::date as fecha from generate_series(p_desde, least(p_hasta, p_desde + 400), interval '1 day') g) d
     where not public.es_laborable(d.fecha);
end;
$$;
revoke all on function public.dias_sin_taller(date, date) from public, anon;
grant execute on function public.dias_sin_taller(date, date) to authenticated;
comment on function public.dias_sin_taller(date, date) is
  'Los días sin taller entre dos fechas, si fue por feriado y, a quien ve la planilla diaria, el recargo de las horas trabajadas ese día. Hasta 400 días.';

-- 4. Guardarlas ------------------------------------------------------------------------------------------
create or replace function public.planilla_diaria_ultimo_dia_pagado()
returns date
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  if not (public.puede_ver_planilla_diaria() or public.tiene_permiso('planilla_diaria.reglas')) then
    raise exception 'No tienes permiso para consultar la planilla diaria.' using errcode = 'insufficient_privilege';
  end if;
  -- El permiso no cuenta: se paga a la hora ordinaria con cualquier regla.
  return (select max(d.fecha)
            from public.planilla_diaria_detalle d
            join public.planilla_diaria_personas pp on pp.id = d.persona_id
            join public.planillas_diarias p on p.id = pp.planilla_id
           where p.anulado_en is null and d.concepto <> 'PERMISO');
end;
$$;
revoke all on function public.planilla_diaria_ultimo_dia_pagado() from public, anon;
grant execute on function public.planilla_diaria_ultimo_dia_pagado() to authenticated;
comment on function public.planilla_diaria_ultimo_dia_pagado() is
  'El último día que ya pagó una planilla diaria vigente: una regla nueva rige desde el siguiente. Vacío si no hay ninguna.';

create or replace function public.planilla_diaria_guardar_reglas(
  p_id uuid, p_rige_desde date, p_recargo_descanso numeric, p_descanso_con_faltas text, p_mes_incompleto text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_antes  public.planilla_diaria_reglas%rowtype;
  v_pagado date;
begin
  perform public.exigir_permiso_del_puesto('planilla_diaria.reglas');
  if p_id is null then
    raise exception 'Vuelve a cargar la pantalla de las reglas.' using errcode = 'check_violation';
  end if;
  -- El mismo candado que enviar la planilla: ninguna sale a medias entre dos reglas.
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  select * into v_antes from public.planilla_diaria_reglas where id = p_id;
  if found then
    if v_antes.registrado_por is distinct from v_yo then
      raise exception 'Estas reglas ya existen con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    if (v_antes.rige_desde, v_antes.recargo_descanso, v_antes.descanso_con_faltas, v_antes.mes_incompleto)
       is distinct from (p_rige_desde, round(p_recargo_descanso, 2), p_descanso_con_faltas, p_mes_incompleto) then
      raise exception 'Las reglas ya quedaron guardadas la primera vez que las enviaste: recarga la pantalla y mira cuáles rigen antes de cambiarlas.';
    end if;
    return p_id;
  end if;

  if p_recargo_descanso is null or p_recargo_descanso not between 0 and 200 then
    raise exception 'El recargo del domingo o feriado trabajado va de 0 %% a 200 %%.' using errcode = 'check_violation';
  end if;
  if p_descanso_con_faltas is null or p_descanso_con_faltas not in ('ENTERO', 'PROPORCIONAL') then
    raise exception 'Elige cómo se paga el domingo de quien faltó esa semana.' using errcode = 'check_violation';
  end if;
  if p_mes_incompleto is null or p_mes_incompleto not in ('CALENDARIO', 'TREINTA') then
    raise exception 'Elige cómo se cuenta el mes de quien entra a mitad de mes.' using errcode = 'check_violation';
  end if;
  if p_rige_desde is null then
    raise exception 'Pon desde qué día rigen.' using errcode = 'check_violation';
  end if;
  if p_rige_desde > v_hoy + 62 or p_rige_desde < v_hoy - 366 then
    raise exception 'Revisa desde qué día rigen: puede ser hasta un año atrás o dos meses adelante.' using errcode = 'check_violation';
  end if;
  v_pagado := public.planilla_diaria_ultimo_dia_pagado();
  if p_rige_desde <= v_pagado then
    raise exception 'Ya hay planillas enviadas que pagan hasta el %: las reglas nuevas rigen desde el % en adelante. Si tienen que regir antes, anula primero esas planillas, mientras Tesorería no las haya pagado.',
      to_char(v_pagado, 'DD/MM/YYYY'), to_char(v_pagado + 1, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  -- La última guardada manda desde su fecha: repetirla para después no cambia ningún día.
  select * into v_antes from public.planilla_diaria_reglas order by orden desc limit 1;
  if found and v_antes.rige_desde <= p_rige_desde
     and (v_antes.recargo_descanso, v_antes.descanso_con_faltas, v_antes.mes_incompleto)
         = (round(p_recargo_descanso, 2), p_descanso_con_faltas, p_mes_incompleto) then
    raise exception 'Esas reglas ya son las que rigen desde el %: cambia alguna antes de guardar.', to_char(v_antes.rige_desde, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;

  insert into public.planilla_diaria_reglas (id, rige_desde, recargo_descanso, descanso_con_faltas, mes_incompleto, registrado_por)
  values (p_id, p_rige_desde, round(p_recargo_descanso, 2), p_descanso_con_faltas, p_mes_incompleto, v_yo);
  return p_id;
end;
$$;
revoke all on function public.planilla_diaria_guardar_reglas(uuid, date, numeric, text, text) from public, anon;
grant execute on function public.planilla_diaria_guardar_reglas(uuid, date, numeric, text, text) to authenticated;
comment on function public.planilla_diaria_guardar_reglas(uuid, date, numeric, text, text) is
  'Guarda las reglas de la planilla diaria desde una fecha que ninguna planilla vigente haya pagado. No cambia lo ya enviado. Exige planilla_diaria.reglas.';

-- 5. El recargo queda en el renglón de la planilla ------------------------------------------------------------
alter table public.planilla_diaria_detalle add column if not exists recargo_descanso numeric(5, 2) not null default 0;
comment on column public.planilla_diaria_detalle.recargo_descanso is
  'El recargo, en porcentaje, de las horas ordinarias trabajadas un día sin taller, como regía al pagarlas. Las extras de ese día llevan el suyo en recargo_tramo1 y recargo_tramo2.';
alter table public.planilla_diaria_detalle drop constraint if exists ck_planilla_diaria_detalle_descanso;
alter table public.planilla_diaria_detalle add constraint ck_planilla_diaria_detalle_descanso check (
  recargo_descanso between 0 and 200 and (recargo_descanso = 0 or concepto = 'ORDINARIAS')
);

-- 6. Qué domingos y feriados faltan pagarle a cada persona, con las reglas de cada día ---------------------------
create or replace function public.descansos_sin_pagar(p_con_ficha boolean default false)
returns table (trabajador_id uuid, fecha date, horas numeric)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_hoy constant date := (now() at time zone 'America/Lima')::date;
begin
  return query
  with presente as materialized (
    -- Los días con horas validadas o con permiso pagado.
    select j.trabajador_id, j.fecha from public.jornadas_validadas() j where j.horas > 0
    union
    select x.trabajador_id, x.fecha from public.permisos_por_dia() x where x.a_pagar > 0
  ), dia as materialized (
    -- El calendario de los meses que tocan esas semanas, con las semanas enteras de sus bordes.
    select d::date as fecha, public.es_laborable(d::date) as laborable,
           d::date - extract(isodow from d)::int + 1 as lunes, date_trunc('month', d)::date as mes,
           -- Las reglas que regían ese día. El 1 de mayo se paga entero aunque se falte (D. Leg. 713).
           g.descanso_con_faltas = 'PROPORCIONAL' and to_char(d, 'MMDD') <> '0501' as por_dias, g.mes_incompleto = 'TREINTA' as de_treinta
      from (select min(p.fecha) - 7 as de, max(p.fecha) + 7 as a from presente p) r
      cross join generate_series(date_trunc('month', r.de) - interval '6 days',
                                 date_trunc('month', r.a) + interval '1 month 14 days', interval '1 day') d
      cross join lateral public.reglas_de_la_planilla(d::date) g
     where r.de is not null
  ), fue as materialized (
    select p.trabajador_id, p.fecha, d.lunes, d.mes from presente p join dia d on d.fecha = p.fecha and d.laborable
  ), persona as materialized (
    select w.id, w.fecha_ingreso, w.fecha_baja,
           -- Quien pasó a la oficina: hasta la víspera del día de taller que sigue a su último día.
           case when w.planilla = 'TALLER' then 'infinity'::date
                else (select min(d.fecha) from dia d where d.laborable and d.fecha > u.ultimo) - 1 end as hasta
      from (select f.trabajador_id, max(f.fecha) as ultimo from fue f group by f.trabajador_id) u
      join public.trabajadores w on w.id = u.trabajador_id
  ), meses as materialized (
    select distinct f.trabajador_id, date_trunc('month', x.d)::date as mes
      from fue f cross join lateral (values (f.lunes - 7), (f.lunes - 1), (f.lunes), (f.lunes + 6), (f.lunes + 7), (f.lunes + 13)) x(d)
  ), de_alta as materialized (
    -- Sus días entre el ingreso y la baja (o en un periodo anterior). Los que cubre un pago
    -- de la oficina o un recibo cuentan para saber si estuvo todo el mes, y no se pagan.
    select m.trabajador_id, m.mes, d.fecha, d.laborable, d.lunes, d.mes = m.mes as del_mes, d.por_dias, d.de_treinta,
           exists (select 1 from fue f where f.trabajador_id = m.trabajador_id and f.fecha = d.fecha) as fue_ese_dia,
           exists (select 1 from public.oficina_pagos o
                    where o.trabajador_id = m.trabajador_id and o.anulado_en is null and d.fecha between o.desde and o.hasta)
           or exists (select 1 from public.dias_que_paga_un_recibo() q
                       where q.trabajador_id = m.trabajador_id and d.fecha between q.desde and q.hasta
                         and not (p_con_ficha and q.desde = '-infinity')) as cubierto
      from meses m
      join persona w on w.id = m.trabajador_id
      join dia d on d.fecha between m.mes - 6 and (m.mes + interval '1 month')::date + 5 and d.fecha <= w.hasta
     where ((d.fecha >= coalesce(w.fecha_ingreso, d.fecha) and d.fecha <= coalesce(w.fecha_baja, d.fecha))
            or exists (select 1 from public.trabajador_periodos e
                        where e.trabajador_id = m.trabajador_id and d.fecha between coalesce(e.ingreso, d.fecha) and e.baja))
  ), cuenta as (
    select a.*, extract(day from a.mes + interval '1 month - 1 day')::int as dias_del_mes,
           count(*) filter (where a.del_mes) over (partition by a.trabajador_id, a.mes)
             = extract(day from a.mes + interval '1 month - 1 day')::int as todo_el_mes,
           bool_or(a.fecha = (a.mes + interval '1 month - 1 day')::date) over (partition by a.trabajador_id, a.mes) as cierra_el_mes,
           max(a.fecha) filter (where a.del_mes and not a.laborable) over (partition by a.trabajador_id, a.mes) as ultimo_descanso,
           bool_or(a.laborable and not a.cubierto) over (partition by a.trabajador_id, a.mes, a.lunes) as semana_con_taller,
           count(*) filter (where a.laborable and not a.cubierto) over (partition by a.trabajador_id, a.mes, a.lunes) as dias_de_taller,
           count(*) filter (where a.laborable and not a.cubierto and a.fue_ese_dia) over (partition by a.trabajador_id, a.mes, a.lunes) as dias_que_fue
      from de_alta a
  ), toca as (
    select c.trabajador_id, c.fecha,
           -- El descanso de la semana en que fue; si esa semana no tuvo ningún día de
           -- taller al que ir (un cierre, o entró ese domingo), el de quien fue ese mes, la
           -- semana de antes o la de después.
           case when not c.laborable
                     and (s.lunes is not null
                          or (not c.semana_con_taller
                              and (v.mes is not null or exists (select 1 from fue f where f.trabajador_id = c.trabajador_id and f.lunes in (c.lunes - 7, c.lunes + 7)))))
                     -- En un mes de 31, el último no suma a quien estuvo todo el mes; con el mes de 30
                     -- días, tampoco a quien entró a mitad de mes y sigue el día 31.
                     and not (c.dias_del_mes = 31 and c.fecha = c.ultimo_descanso
                              and (c.todo_el_mes or (c.de_treinta and c.cierra_el_mes)))
                then case when not c.por_dias or c.dias_de_taller = 0 then 8
                          -- En proporción a los días que fue: espera a que la semana termine, y si un
                          -- reporte se valida después, la siguiente planilla completa lo que falte.
                          when c.lunes + 6 <= v_hoy then round(8.0 * c.dias_que_fue / c.dias_de_taller, 2)
                          else 0 end
                else 0 end
           -- Un febrero se completa a 30 días en su último día.
           + case when (c.todo_el_mes or c.de_treinta) and v.mes is not null and extract(day from c.fecha)::int = c.dias_del_mes
                  then 8 * greatest(30 - c.dias_del_mes, 0) else 0 end as horas
      from cuenta c
      left join (select distinct f.trabajador_id, f.lunes from fue f) s on s.trabajador_id = c.trabajador_id and s.lunes = c.lunes
      left join (select distinct f.trabajador_id, f.mes from fue f) v on v.trabajador_id = c.trabajador_id and v.mes = c.mes
     where c.del_mes and not c.cubierto and c.fecha <= v_hoy
  ), pagado as (
    select x.trabajador_id, x.fecha, sum(x.horas) as horas
      from public.planilla_diaria_detalle x
      join public.planilla_diaria_personas pp on pp.id = x.persona_id
      join public.planillas_diarias p on p.id = pp.planilla_id
     where x.concepto = 'DESCANSO' and p.anulado_en is null
     group by x.trabajador_id, x.fecha
  )
  select t.trabajador_id, t.fecha, t.horas - coalesce(g.horas, 0)
    from toca t
    left join pagado g on g.trabajador_id = t.trabajador_id and g.fecha = t.fecha
   where t.horas > coalesce(g.horas, 0);
end;
$$;
revoke all on function public.descansos_sin_pagar(boolean) from public, anon, authenticated;
comment on function public.descansos_sin_pagar(boolean) is
  'Los domingos y feriados que faltan pagar a cada persona, con sus 8 horas o la parte que le toca según las reglas de ese día (planilla_diaria_reglas). Los cobra quien fue al menos un día de taller de esa semana. A quien estuvo todo el mes le cuenta 30 días: en uno de 31 el último no suma y en febrero el último día lleva lo que falta.';

-- 7. La planilla los paga ----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enviar_planilla_diaria(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_previo    public.planillas_diarias%rowtype;
  v_yo        uuid := public.usuario_actual();
  v_hoy       date := (now() at time zone 'America/Lima')::date;
  v_regla     public.rrhh_regla_horas_extras%rowtype;
  v_pend      jsonb;
  v_desc      jsonb;
  v_personas  jsonb := '[]'::jsonb;
  v_aplicados jsonb;
  v_persona   record;
  v_p         jsonb;
  v_linea     jsonb;
  v_d         jsonb;
  v_pid       uuid;
  v_hora      numeric(10, 4);
  v_sobre     numeric;
  v_horas     numeric;
  v_ord_h     numeric;
  v_ext_h     numeric;
  v_per_h     numeric;
  v_des_h     numeric;
  v_ord_m     numeric;
  v_ext_m     numeric;
  v_per_m     numeric;
  v_des_m     numeric;
  v_libre     numeric;
  v_aplica    numeric;
  v_desc_m    numeric;
  v_total     numeric := 0;
  v_n         int := 0;
  v_numero    text;
  v_faltan    text;
begin
  perform public.exigir_permiso_del_puesto('planilla_diaria.preparar');
  if p_id is null then
    raise exception 'Vuelve a cargar la pantalla de la planilla diaria.' using errcode = 'check_violation';
  end if;
  -- Dos envíos a la vez no se llevan las mismas horas ni los mismos descuentos.
  -- El repetido espera al primero y lo encuentra; si la envió otra cuenta, no es
  -- el mismo envío (la regla de la 20261023200000, que está en producción).
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  select * into v_previo from public.planillas_diarias where id = p_id;
  if found then
    if v_previo.enviada_por is distinct from public.usuario_actual() then
      raise exception 'Esta planilla ya existe. Recarga antes de intentar de nuevo.';
    end if;
    return p_id;
  end if;
  select * into v_regla from public.rrhh_regla_horas_extras where id;
  -- Cada línea lleva el recargo de su día: 0 si hubo taller; si no, el de la regla que regía.
  with pendiente as materialized (
    select * from public.planilla_diaria_pendiente()
  ), sobre as (
    select f.fecha, public.recargo_del_descanso(f.fecha) as recargo_descanso from (select distinct x.fecha from pendiente x) f
  )
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('recargo_descanso', s.recargo_descanso)), '[]'::jsonb) into v_pend
    from pendiente p join sobre s on s.fecha = p.fecha
   where exists (select 1 from public.trabajador_remuneraciones r where r.trabajador_id = p.trabajador_id);

  if jsonb_array_length(v_pend) = 0 then
    select string_agg(distinct t.nombres || ' ' || t.apellidos, ', ') into v_faltan
      from public.planilla_diaria_pendiente() p join public.trabajadores t on t.id = p.trabajador_id;
    if v_faltan is not null then
      raise exception 'Falta la remuneración mensual de %: pónsela en Personal y vuelve a armar la planilla.', v_faltan
        using errcode = 'check_violation';
    end if;
    raise exception 'No hay horas validadas por pagar: la planilla sale de los reportes con el visto de Gerencia y de Recursos Humanos.'
      using errcode = 'check_violation';
  end if;

  -- Lo que hay por restar o devolver hasta hoy: primero lo que se devuelve,
  -- después lo que se resta, de lo más viejo a lo más nuevo.
  select coalesce(jsonb_agg(to_jsonb(d) order by d.monto > 0, d.fecha, d.concepto), '[]'::jsonb) into v_desc
    from public.descuentos_pendientes(v_hoy) d;

  v_numero := public.siguiente_correlativo('PLANILLA_DIARIA', '001', null);
  -- Primero se arma cada persona con su total: la guardia deja cambiar solo la
  -- anulación, así que el total va en el mismo insert de la planilla.
  for v_persona in
    select distinct (e->>'trabajador_id')::uuid as trabajador_id, t.nombres || ' ' || t.apellidos as nombre, t.cargo, t.apellidos, t.nombres,
           r.remuneracion_mensual
      from jsonb_array_elements(v_pend) e
      join public.trabajadores t on t.id = (e->>'trabajador_id')::uuid
      join public.trabajador_remuneraciones r on r.trabajador_id = t.id
     order by t.apellidos, t.nombres
  loop
    v_n := v_n + 1;
    v_hora := round(v_persona.remuneracion_mensual / 240, 4);
    v_ord_h := 0; v_ext_h := 0; v_per_h := 0; v_des_h := 0; v_ord_m := 0; v_ext_m := 0; v_per_m := 0; v_des_m := 0;
    for v_linea in select e from jsonb_array_elements(v_pend) e where (e->>'trabajador_id')::uuid = v_persona.trabajador_id loop
      v_horas := (v_linea->>'horas')::numeric;
      v_sobre := (v_linea->>'recargo_descanso')::numeric;
      if v_linea->>'concepto' = 'ORDINARIAS' then
        v_ord_h := v_ord_h + v_horas;
        v_ord_m := v_ord_m + round(v_horas * v_hora * (1 + v_sobre / 100), 2);
      elsif v_linea->>'concepto' = 'PERMISO' then
        v_per_h := v_per_h + v_horas;
        v_per_m := v_per_m + round(v_horas * v_hora, 2);
      elsif v_linea->>'concepto' = 'DESCANSO' then
        v_des_h := v_des_h + v_horas;
        v_des_m := v_des_m + round(v_horas * v_hora, 2);
      else
        v_ext_h := v_ext_h + v_horas;
        -- Las que pasan de 8 un domingo o feriado llevan el mayor de los dos recargos.
        v_ext_m := v_ext_m + round(v_hora * ((v_linea->>'horas_tramo1')::numeric * (1 + greatest(v_regla.recargo_tramo1, v_sobre) / 100)
                                             + (v_linea->>'horas_tramo2')::numeric * (1 + greatest(v_regla.recargo_tramo2, v_sobre) / 100)), 2);
      end if;
    end loop;

    v_libre := v_ord_m + v_ext_m + v_per_m + v_des_m;
    v_desc_m := 0;
    v_aplicados := '[]'::jsonb;
    for v_d in select e from jsonb_array_elements(v_desc) e where (e->>'trabajador_id')::uuid = v_persona.trabajador_id loop
      v_aplica := (v_d->>'monto')::numeric;
      if v_aplica > 0 then v_aplica := least(v_aplica, v_libre); end if;
      continue when v_aplica = 0;
      v_libre := v_libre - v_aplica;
      v_desc_m := v_desc_m + v_aplica;
      v_aplicados := v_aplicados || jsonb_build_object(
        'concepto', v_d->>'concepto', 'fecha', v_d->>'fecha', 'tardanzas', v_d->'tardanzas', 'porcentaje', v_d->'porcentaje',
        'base', v_d->'base', 'monto', v_aplica, 'detalle', v_d->>'detalle',
        'regla_cada', v_d->'regla_cada', 'regla_porcentaje', v_d->'regla_porcentaje',
        'horas', case when v_d->>'horas' is not null
                      then round((v_d->>'horas')::numeric * v_aplica / (v_d->>'monto')::numeric, 2) end);
    end loop;

    v_total := v_total + v_ord_m + v_ext_m + v_per_m + v_des_m - v_desc_m;
    v_personas := v_personas || jsonb_build_object(
      'trabajador_id', v_persona.trabajador_id, 'nombre', v_persona.nombre, 'cargo', v_persona.cargo, 'hora', v_hora,
      'ord_h', v_ord_h, 'ext_h', v_ext_h, 'per_h', v_per_h, 'des_h', v_des_h,
      'ord_m', v_ord_m, 'ext_m', v_ext_m, 'per_m', v_per_m, 'des_m', v_des_m,
      'desc_m', v_desc_m, 'descuentos', v_aplicados);
  end loop;

  insert into public.planillas_diarias (id, numero, fecha, personas, total, enviada_por)
  values (p_id, v_numero, v_hoy, v_n, v_total, v_yo);

  for v_p in select e from jsonb_array_elements(v_personas) e loop
    v_hora := (v_p->>'hora')::numeric;
    insert into public.planilla_diaria_personas (planilla_id, trabajador_id, nombre, cargo, horas_ordinarias, horas_extras, horas_permiso, horas_descanso,
                                                 monto_ordinarias, monto_extras, monto_permiso, monto_descanso, monto_descuentos, total)
    values (p_id, (v_p->>'trabajador_id')::uuid, v_p->>'nombre', v_p->>'cargo',
            (v_p->>'ord_h')::numeric, (v_p->>'ext_h')::numeric, (v_p->>'per_h')::numeric, (v_p->>'des_h')::numeric,
            (v_p->>'ord_m')::numeric, (v_p->>'ext_m')::numeric, (v_p->>'per_m')::numeric, (v_p->>'des_m')::numeric, (v_p->>'desc_m')::numeric,
            (v_p->>'ord_m')::numeric + (v_p->>'ext_m')::numeric + (v_p->>'per_m')::numeric + (v_p->>'des_m')::numeric - (v_p->>'desc_m')::numeric)
    returning id into v_pid;

    for v_linea in
      select e from jsonb_array_elements(v_pend) e
       where e->>'trabajador_id' = v_p->>'trabajador_id'
       order by e->>'fecha', e->>'concepto' desc
    loop
      v_sobre := (v_linea->>'recargo_descanso')::numeric;
      if v_linea->>'concepto' in ('ORDINARIAS', 'PERMISO', 'DESCANSO') then
        -- El recargo es de las horas trabajadas: el descanso y el permiso van a la hora ordinaria.
        if v_linea->>'concepto' <> 'ORDINARIAS' then v_sobre := 0; end if;
        insert into public.planilla_diaria_detalle (persona_id, trabajador_id, fecha, concepto, horas, valor_hora, recargo_descanso, monto)
        values (v_pid, (v_p->>'trabajador_id')::uuid, (v_linea->>'fecha')::date, v_linea->>'concepto', (v_linea->>'horas')::numeric,
                v_hora, v_sobre, round((v_linea->>'horas')::numeric * v_hora * (1 + v_sobre / 100), 2));
      else
        insert into public.planilla_diaria_detalle (persona_id, trabajador_id, fecha, concepto, horas, horas_tramo1, horas_tramo2,
                                                    valor_hora, recargo_tramo1, recargo_tramo2, monto, decision_id)
        values (v_pid, (v_p->>'trabajador_id')::uuid, (v_linea->>'fecha')::date, 'EXTRAS', (v_linea->>'horas')::numeric,
                (v_linea->>'horas_tramo1')::numeric, (v_linea->>'horas_tramo2')::numeric, v_hora,
                greatest(v_regla.recargo_tramo1, v_sobre), greatest(v_regla.recargo_tramo2, v_sobre),
                round(v_hora * ((v_linea->>'horas_tramo1')::numeric * (1 + greatest(v_regla.recargo_tramo1, v_sobre) / 100)
                                + (v_linea->>'horas_tramo2')::numeric * (1 + greatest(v_regla.recargo_tramo2, v_sobre) / 100)), 2),
                (v_linea->>'decision_id')::uuid);
      end if;
    end loop;

    for v_d in select e from jsonb_array_elements(v_p->'descuentos') e loop
      insert into public.descuentos_del_pago (trabajador_id, concepto, fecha, horas, tardanzas, porcentaje, base, monto, detalle,
                                              planilla_persona_id, regla_cada, regla_porcentaje)
      values ((v_p->>'trabajador_id')::uuid, v_d->>'concepto', (v_d->>'fecha')::date, (v_d->>'horas')::numeric,
              (v_d->>'tardanzas')::smallint, (v_d->>'porcentaje')::numeric, (v_d->>'base')::numeric, (v_d->>'monto')::numeric,
              left(v_d->>'detalle', 300), v_pid, (v_d->>'regla_cada')::smallint, (v_d->>'regla_porcentaje')::numeric);
    end loop;
  end loop;

  perform public.notificar_a_permiso('planilla_diaria.pagar', 'Planilla diaria por pagar: ' || v_numero,
    v_n || case when v_n = 1 then ' persona · S/ ' else ' personas · S/ ' end || to_char(v_total, 'FM999G999G990D00'),
    '/planilla-diaria/' || p_id, 'planillas_diarias', p_id, v_yo);
  return p_id;
end;
$function$;

-- 8. El costo de los códigos: el recargo del domingo entra como el de las extras ------------------------------------
CREATE OR REPLACE FUNCTION public.planilla_al_costo(p_planilla uuid DEFAULT NULL::uuid)
 RETURNS TABLE(planilla_id uuid, periodo date, persona_id uuid, nombre text, trabajador_id uuid, como text, costo numeric, horas numeric, costo_horas numeric, recargo numeric, ajuste numeric, codigos integer, mes_con_horas boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  with persona as (
    select p.id as planilla_id, p.periodo, pp.id as persona_id, pp.nombre, pp.monto as costo,
           public.trabajador_de_planilla(pp.nombre, pp.documento) as trabajador_id
      from public.planillas p
      join public.planilla_personas pp on pp.planilla_id = p.id
     where p.tipo = 'TALLER' and p.moneda = 'PEN'
       and ((p_planilla is null and p.estado = 'CERRADA') or p.id = p_planilla)
  ), hora as (
    -- Sin las horas de los días que cubre un pago de la oficina: si pasó de la
    -- planilla administrativa a la de taller a mitad de mes, esas ya se restaron
    -- del sueldo de la oficina (20261128110000) y no se restan otra vez aquí.
    select t.trabajador_id, date_trunc('month', t.fecha)::date as periodo, sum(t.horas) as horas, sum(t.costo) as costo,
           count(distinct public.normalizar_codigo_interno(t.codigo_interno)) as codigos
      from public.tareos t
     where t.anulado_en is null
       and t.trabajador_id in (select x.trabajador_id from persona x)
       and not exists (select 1 from public.oficina_pagos op
                        where op.trabajador_id = t.trabajador_id and op.anulado_en is null
                          and t.fecha between op.desde and op.hasta
                          and not exists (select 1 from public.pruebas_filas f where f.tabla = 'oficina_pagos' and f.fila_id = op.id))
     group by t.trabajador_id, date_trunc('month', t.fecha)
  ), reporte as (
    -- Las horas del reporte que no hicieron tareo: su ficha no tiene costo mensual.
    select l.trabajador_id, date_trunc('month', l.fecha)::date as periodo, sum(l.horas) as horas,
           count(distinct public.normalizar_codigo_interno(r.codigo_interno)) as codigos
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id
     where r.anulado_en is null
       and l.trabajador_id in (select x.trabajador_id from persona x)
       and not exists (select 1 from public.tareos t where t.reporte_linea_id = l.id)
     group by l.trabajador_id, date_trunc('month', l.fecha)
  ), extra as (
    -- El de las extras y el de las horas trabajadas un domingo o feriado.
    select d.trabajador_id, d.fecha,
           d.valor_hora * (d.horas_tramo1 * d.recargo_tramo1 + d.horas_tramo2 * d.recargo_tramo2 + d.horas * d.recargo_descanso) / 100 as recargo
      from public.planilla_diaria_detalle d
      join public.planilla_diaria_personas pp on pp.id = d.persona_id
      join public.planillas_diarias p on p.id = pp.planilla_id
     where (d.concepto = 'EXTRAS' or d.recargo_descanso > 0) and p.anulado_en is null
       and d.trabajador_id in (select x.trabajador_id from persona x)
  ), jornada as (
    -- Las mismas horas validadas con que codigo_interno_lineas_recargo reparte el recargo.
    select l.trabajador_id, l.fecha, sum(l.horas) as total,
           sum(l.horas) filter (where public.normalizar_codigo_interno(r.codigo_interno) is not null) as con_codigo
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id
     where r.anulado_en is null and r.observado_en is null
       and r.visto_gerencia_en is not null and r.visto_rrhh_en is not null
       and l.trabajador_id in (select x.trabajador_id from persona x)
     group by l.trabajador_id, l.fecha
  ), recargo as (
    select e.trabajador_id, date_trunc('month', e.fecha)::date as periodo,
           round(sum(e.recargo * coalesce(j.con_codigo, 0) / j.total), 2) as recargo
      from extra e
      join jornada j on j.trabajador_id = e.trabajador_id and j.fecha = e.fecha and j.total > 0
     group by e.trabajador_id, date_trunc('month', e.fecha)
  ), mes as (
    select distinct m.periodo from public.horas_por_codigo_del_mes(null) m
     where m.periodo in (select x.periodo from persona x)
  ), cuenta as (
    select x.*, w.planilla as planilla_ficha,
           case when x.periodo < public.planilla_ajuste_desde() then 'ANTES'
                when x.trabajador_id is null then 'SIN_FICHA'
                when w.planilla = 'ADMINISTRATIVA' then 'OFICINA'
                when coalesce(h.horas, 0) > 0 then 'HORAS'
                when coalesce(r.horas, 0) > 0 then 'SIN_COSTO'
                else 'SIN_HORAS' end as como,
           coalesce(h.horas, r.horas, 0) as horas, coalesce(h.costo, 0) as costo_horas, coalesce(c.recargo, 0) as recargo,
           coalesce(h.codigos, r.codigos, 0) as codigos,
           exists (select 1 from mes m where m.periodo = x.periodo) as mes_con_horas
      from persona x
      left join public.trabajadores w on w.id = x.trabajador_id
      left join hora h on h.trabajador_id = x.trabajador_id and h.periodo = x.periodo
      left join reporte r on r.trabajador_id = x.trabajador_id and r.periodo = x.periodo
      left join recargo c on c.trabajador_id = x.trabajador_id and c.periodo = x.periodo
  )
  select c.planilla_id, c.periodo, c.persona_id, c.nombre, c.trabajador_id, c.como, c.costo, c.horas, c.costo_horas, c.recargo,
         case c.como when 'ANTES' then 0
                     when 'OFICINA' then 0
                     when 'HORAS' then c.costo - c.costo_horas - c.recargo
                     when 'SIN_COSTO' then c.costo - c.recargo
                     else c.costo end,
         c.codigos::integer, c.mes_con_horas
    from cuenta c;
end;
$function$;

CREATE OR REPLACE FUNCTION public.codigo_interno_lineas_recargo(p_codigo text)
 RETURNS TABLE(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  return query
  with extra as (
    select d.id, d.trabajador_id, d.fecha, d.horas, p.id as planilla_id, p.numero,
           d.valor_hora * (d.horas_tramo1 * d.recargo_tramo1 + d.horas_tramo2 * d.recargo_tramo2 + d.horas * d.recargo_descanso) / 100 as recargo,
           case when d.concepto = 'EXTRAS' then 'Recargo de las horas extras pagadas'
                else 'Recargo de las horas trabajadas en domingo o feriado' end as concepto
      from public.planilla_diaria_detalle d
      join public.planilla_diaria_personas pp on pp.id = d.persona_id
      join public.planillas_diarias p on p.id = pp.planilla_id
     where (d.concepto = 'EXTRAS' or d.recargo_descanso > 0) and p.anulado_en is null
  ), jornada as (
    select l.trabajador_id, l.fecha, public.normalizar_codigo_interno(r.codigo_interno) as codigo, sum(l.horas) as horas
      from public.reporte_diario_personal l
      join public.reportes_diarios r on r.id = l.reporte_id
     where r.anulado_en is null and r.observado_en is null
       and r.visto_gerencia_en is not null and r.visto_rrhh_en is not null
     group by 1, 2, 3
  ), parte as (
    select e.*, j.codigo, j.horas / nullif(sum(j.horas) over (partition by e.id), 0) as parte
      from extra e
      join jornada j on j.trabajador_id = e.trabajador_id and j.fecha = e.fecha
  )
  select x.codigo, 'RECARGO_EXTRAS'::text, x.fecha, x.concepto,
         ('Planilla diaria ' || x.numero)::text,
         count(distinct x.trabajador_id)::numeric,
         case when count(distinct x.trabajador_id) = 1 then 'persona' else 'personas' end::text,
         round(sum(x.horas * x.parte), 2), null::numeric, 'PEN'::text,
         round(sum(x.recargo * x.parte), 2), 0, x.numero::text, x.planilla_id
    from parte x
   where x.codigo is not null and x.parte is not null
     and (public.normalizar_codigo_interno(p_codigo) is null or x.codigo = public.normalizar_codigo_interno(p_codigo))
   group by x.codigo, x.fecha, x.concepto, x.numero, x.planilla_id;
end;
$function$;
comment on function public.codigo_interno_lineas_recargo(text) is
  'Lo que la planilla diaria pagó de recargo por las horas extras y por las trabajadas un domingo o feriado, repartido entre los códigos internos que cada persona trabajó ese día según sus horas validadas, como líneas del costeo (en soles). Sin las planillas anuladas. No pide permiso: la llama codigo_interno_lineas.';
