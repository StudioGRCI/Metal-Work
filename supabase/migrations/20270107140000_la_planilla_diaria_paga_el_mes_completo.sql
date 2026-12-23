-- =============================================================================
-- LA PLANILLA DIARIA PAGA EL MES COMPLETO, CON SUS DOMINGOS Y FERIADOS
-- (supervisión del 23/12/2026, punto 07; decisión 15)
-- -----------------------------------------------------------------------------
-- La hora sale de la remuneración del mes entre 240, que son 30 días de 8 horas y
-- ya incluyen los descansos, pero solo se pagaban las horas de los reportes. Como
-- nadie reporta horas el domingo ni el feriado, quien no faltaba ningún día
-- cobraba entre el 80 y el 87 % de su remuneración. DKS decidió el 23/12/2026 que
-- quien no falta cobra su remuneración entera, menos faltas, tardanzas y permisos,
-- como en la boleta en Excel (30 días, 240 horas).
--
--   * Cada domingo o feriado (`es_laborable` dice que no hay taller) entra a la
--     planilla con 8 horas a la hora ordinaria: el renglón DESCANSO. Lo cobra quien
--     trabajó, o tuvo un permiso pagado, al menos un día de taller de esa semana (de
--     lunes a domingo). Una falta resta su día y nada más; quien no fue ningún día de
--     la semana no cobra tampoco su descanso.
--   * A quien estuvo todo el mes, el mes le cuenta 30 días: en uno de 31 el último
--     domingo o feriado no suma, y en febrero el último día lleva lo que falta (16
--     horas si tiene 28 días). Con sus días de taller completos son 240 horas justas,
--     tenga los feriados que tenga. Quien entra o se va a mitad de mes cobra 8 horas
--     por cada día de calendario que estuvo.
--   * Una semana sin ningún día de taller al que ir (un cierre, o entró ese domingo)
--     la cobra quien fue algún día de ese mes o de las semanas vecinas.
--   * Lo que cubre un pago de la oficina o un recibo por honorarios no entra: ni el
--     descanso ni las horas. El mes de 30 días se cuenta igual: a quien un recibo le
--     pagó la primera quincena de febrero, la planilla le paga la otra con lo que le
--     falta al mes. Quien pasó del taller a la oficina cobra por la planilla
--     hasta su último día de taller, con el domingo que le sigue. Y el pago de la
--     oficina no acepta días que ya están en una planilla (20270107120000).
--   * Las horas trabajadas un domingo o un feriado se siguen pagando aparte, a la
--     hora ordinaria. El recargo que les toca lo confirma el contador: queda
--     pendiente, y la pantalla lo dice. Cuando se decida, `planilla_al_costo` y
--     `codigo_interno_lineas_recargo` tienen que restarlo como el de las extras.
--
-- El 240 no cambia: ni las extras ni los descuentos se mueven. El costo de los
-- códigos tampoco: el descanso no va a ningún código por su cuenta, entra con la
-- planilla del mes, que reparte lo que las horas no cubrieron.
--
-- Redefine tres funciones con la guarda de su texto. Idempotente. No toca datos:
-- las planillas ya enviadas quedan como están.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "planilla_diaria_pendiente()": ["12bd6f4a8f1044b1c64ac8c2e679e345", "681683b3f9da255a9de3651623afc4be"],
    "planilla_diaria_por_enviar()": ["a4dcdc0f893e773be2aee980a1634a5c", "ff634a33a57a071d791599ed39923e0f"],
    "enviar_planilla_diaria(uuid)": ["4bb907b618b59f345407bc7043d56cb4", "23fdfd01b23b867fd3fad5dae8b27e21"]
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

-- 1. El renglón nuevo ------------------------------------------------------------------------------
alter table public.planilla_diaria_personas
  add column if not exists horas_descanso numeric(6, 2) not null default 0,
  add column if not exists monto_descanso numeric(12, 2) not null default 0;
comment on column public.planilla_diaria_personas.horas_descanso is
  'Las horas de los domingos y feriados, y las que completan un febrero a 30 días de 8 horas. No son horas trabajadas.';

alter table public.planilla_diaria_personas drop constraint if exists ck_planilla_diaria_persona;
alter table public.planilla_diaria_personas add constraint ck_planilla_diaria_persona check (
  horas_ordinarias >= 0 and horas_extras >= 0 and horas_permiso >= 0 and horas_descanso >= 0
  and horas_ordinarias + horas_extras + horas_permiso + horas_descanso > 0
  and monto_ordinarias >= 0 and monto_extras >= 0 and monto_permiso >= 0 and monto_descanso >= 0 and total >= 0
  and total = monto_ordinarias + monto_extras + monto_permiso + monto_descanso - monto_descuentos
);
alter table public.planilla_diaria_detalle drop constraint if exists ck_planilla_diaria_detalle;
alter table public.planilla_diaria_detalle add constraint ck_planilla_diaria_detalle check (
  concepto in ('ORDINARIAS', 'EXTRAS', 'PERMISO', 'DESCANSO') and horas > 0 and valor_hora >= 0 and monto >= 0
  -- El último día de un febrero de 28 días, si es domingo, lleva 24 horas.
  and horas <= case when concepto = 'DESCANSO' then 24 else 16 end
  and ((concepto in ('ORDINARIAS', 'PERMISO', 'DESCANSO') and decision_id is null and horas_tramo1 = 0 and horas_tramo2 = 0)
       or (concepto = 'EXTRAS' and decision_id is not null and horas_tramo1 + horas_tramo2 = horas))
);

-- 2. Qué domingos y feriados faltan pagarle a cada persona -------------------------------------------
-- `p_con_ficha`: también los de quien hoy cobra con recibo por honorarios, para decir
-- cuántas horas deja fuera la planilla (sección 4).
create or replace function public.descansos_sin_pagar(p_con_ficha boolean default false)
returns table (trabajador_id uuid, fecha date, horas numeric)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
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
           d::date - extract(isodow from d)::int + 1 as lunes, date_trunc('month', d)::date as mes
      from (select min(p.fecha) - 7 as de, max(p.fecha) + 7 as a from presente p) r
      cross join generate_series(date_trunc('month', r.de) - interval '6 days',
                                 date_trunc('month', r.a) + interval '1 month 14 days', interval '1 day') d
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
    select m.trabajador_id, m.mes, d.fecha, d.laborable, d.lunes, d.mes = m.mes as del_mes,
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
           max(a.fecha) filter (where a.del_mes and not a.laborable) over (partition by a.trabajador_id, a.mes) as ultimo_descanso,
           bool_or(a.laborable and not a.cubierto) over (partition by a.trabajador_id, a.mes, a.lunes) as semana_con_taller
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
                     and not (c.todo_el_mes and c.dias_del_mes = 31 and c.fecha = c.ultimo_descanso)
                then 8 else 0 end
           -- Un febrero se completa a 30 días en su último día.
           + case when c.todo_el_mes and v.mes is not null and extract(day from c.fecha)::int = c.dias_del_mes
                  then 8 * greatest(30 - c.dias_del_mes, 0) else 0 end as horas
      from cuenta c
      left join (select distinct f.trabajador_id, f.lunes from fue f) s on s.trabajador_id = c.trabajador_id and s.lunes = c.lunes
      left join (select distinct f.trabajador_id, f.mes from fue f) v on v.trabajador_id = c.trabajador_id and v.mes = c.mes
     where c.del_mes and not c.cubierto and c.fecha <= (now() at time zone 'America/Lima')::date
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
  'Los domingos y feriados que faltan pagar a cada persona, con sus 8 horas. Los cobra quien fue al menos un día de taller de esa semana. A quien estuvo todo el mes le cuenta 30 días: en uno de 31 el último no suma y en febrero el último día lleva lo que falta.';

-- 3. La planilla los paga ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.planilla_diaria_pendiente()
 RETURNS TABLE(trabajador_id uuid, fecha date, concepto text, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric, decision_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with todo as (
    select v.trabajador_id, v.fecha, v.concepto, v.horas, v.horas_tramo1, v.horas_tramo2, v.decision_id
      from public.planilla_diaria_validado_sin_pagar() v
    union all
    select x.trabajador_id, x.fecha, 'DESCANSO', x.horas, 0::numeric, 0::numeric, null::uuid
      from public.descansos_sin_pagar() x
  )
  -- Lo que paga un recibo por honorarios no lo paga también la planilla diaria. Lo que
  -- cubre un pago de la oficina, tampoco. Las extras no van por día: con sueldo se pagan
  -- aparte, y a quien cobra con recibo se las paga el que dice que las suma.
  select v.trabajador_id, v.fecha, v.concepto, v.horas, v.horas_tramo1, v.horas_tramo2, v.decision_id
    from todo v
   where not exists (select 1 from public.dias_que_paga_un_recibo() q
                      where q.trabajador_id = v.trabajador_id
                        and case when v.concepto = 'EXTRAS' then q.desde = '-infinity' else v.fecha between q.desde and q.hasta end)
     and (v.concepto = 'EXTRAS'
          or not exists (select 1 from public.oficina_pagos o
                          where o.trabajador_id = v.trabajador_id and o.anulado_en is null
                            and v.fecha between o.desde and o.hasta));
$function$;

-- La pantalla marca las horas trabajadas un domingo o un feriado: van sin recargo
-- hasta que lo confirme el contador. Cambia lo que devuelve, así que se suelta y se
-- crea de nuevo.
drop function if exists public.planilla_diaria_por_enviar();
create function public.planilla_diaria_por_enviar()
 RETURNS TABLE(trabajador_id uuid, nombre text, cargo text, fecha date, concepto text, horas numeric, horas_tramo1 numeric, horas_tramo2 numeric, remuneracion_mensual numeric, dia_de_descanso boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.exigir_permiso('planilla_diaria.preparar');
  return query
    select p.trabajador_id, t.nombres || ' ' || t.apellidos, t.cargo, p.fecha, p.concepto, p.horas,
           p.horas_tramo1, p.horas_tramo2, r.remuneracion_mensual, not public.es_laborable(p.fecha)
      from public.planilla_diaria_pendiente() p
      join public.trabajadores t on t.id = p.trabajador_id
      left join public.trabajador_remuneraciones r on r.trabajador_id = p.trabajador_id
     order by t.apellidos, t.nombres, p.fecha, p.concepto desc;
end;
$function$;
revoke all on function public.planilla_diaria_por_enviar() from public, anon;
grant execute on function public.planilla_diaria_por_enviar() to authenticated;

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
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) into v_pend
    from public.planilla_diaria_pendiente() p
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
      if v_linea->>'concepto' = 'ORDINARIAS' then
        v_ord_h := v_ord_h + v_horas;
        v_ord_m := v_ord_m + round(v_horas * v_hora, 2);
      elsif v_linea->>'concepto' = 'PERMISO' then
        v_per_h := v_per_h + v_horas;
        v_per_m := v_per_m + round(v_horas * v_hora, 2);
      elsif v_linea->>'concepto' = 'DESCANSO' then
        v_des_h := v_des_h + v_horas;
        v_des_m := v_des_m + round(v_horas * v_hora, 2);
      else
        v_ext_h := v_ext_h + v_horas;
        v_ext_m := v_ext_m + round(v_hora * ((v_linea->>'horas_tramo1')::numeric * (1 + v_regla.recargo_tramo1 / 100)
                                             + (v_linea->>'horas_tramo2')::numeric * (1 + v_regla.recargo_tramo2 / 100)), 2);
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
      if v_linea->>'concepto' in ('ORDINARIAS', 'PERMISO', 'DESCANSO') then
        insert into public.planilla_diaria_detalle (persona_id, trabajador_id, fecha, concepto, horas, valor_hora, monto)
        values (v_pid, (v_p->>'trabajador_id')::uuid, (v_linea->>'fecha')::date, v_linea->>'concepto', (v_linea->>'horas')::numeric,
                v_hora, round((v_linea->>'horas')::numeric * v_hora, 2));
      else
        insert into public.planilla_diaria_detalle (persona_id, trabajador_id, fecha, concepto, horas, horas_tramo1, horas_tramo2,
                                                    valor_hora, recargo_tramo1, recargo_tramo2, monto, decision_id)
        values (v_pid, (v_p->>'trabajador_id')::uuid, (v_linea->>'fecha')::date, 'EXTRAS', (v_linea->>'horas')::numeric,
                (v_linea->>'horas_tramo1')::numeric, (v_linea->>'horas_tramo2')::numeric, v_hora,
                v_regla.recargo_tramo1, v_regla.recargo_tramo2,
                round(v_hora * ((v_linea->>'horas_tramo1')::numeric * (1 + v_regla.recargo_tramo1 / 100)
                                + (v_linea->>'horas_tramo2')::numeric * (1 + v_regla.recargo_tramo2 / 100)), 2),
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

-- 4. A quién deja fuera la planilla -----------------------------------------------------------------
create or replace function public.planilla_diaria_fuera_por_recibo()
returns table (trabajador_id uuid, nombre text, horas numeric, desde date, hasta date)
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('planilla_diaria.preparar');
  -- Sus extras no van aquí: las lista la ventana que carga el recibo.
  return query
    select v.trabajador_id, t.nombres || ' ' || t.apellidos, sum(v.horas), min(v.fecha), max(v.fecha)
      from (select x.trabajador_id, x.fecha, x.horas from public.planilla_diaria_validado_sin_pagar() x where x.concepto <> 'EXTRAS'
            union all
            select d.trabajador_id, d.fecha, d.horas from public.descansos_sin_pagar(true) d) v
      join public.trabajador_rxh f on f.trabajador_id = v.trabajador_id and f.activo
      join public.trabajadores t on t.id = v.trabajador_id
     where not exists (select 1 from public.rxh_personal x
                        where x.trabajador_id = v.trabajador_id and x.anulado_en is null
                          and v.fecha between x.periodo_desde and x.periodo_hasta)
       -- Ni lo que ya le pagó la oficina.
       and not exists (select 1 from public.oficina_pagos o
                        where o.trabajador_id = v.trabajador_id and o.anulado_en is null and v.fecha between o.desde and o.hasta)
     group by v.trabajador_id, t.nombres, t.apellidos
     order by t.apellidos, t.nombres;
end;
$$;
revoke all on function public.planilla_diaria_fuera_por_recibo() from public, anon;
grant execute on function public.planilla_diaria_fuera_por_recibo() to authenticated;
comment on function public.planilla_diaria_fuera_por_recibo() is
  'Quién queda fuera de la planilla diaria porque cobra con recibo por honorarios, con las horas validadas y los domingos y feriados que ningún recibo cubre todavía. Exige planilla_diaria.preparar.';
