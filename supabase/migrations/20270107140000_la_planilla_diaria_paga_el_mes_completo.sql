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
--     planilla con 8 horas a la hora ordinaria: el renglón DESCANSO. El último del
--     mes lleva lo que falte para que los días del mes sean 30: nada en un mes de 31
--     días, 24 horas en un febrero de 28. Con sus días de taller completos, el mes
--     da 240 horas justas, tenga los feriados que tenga.
--   * Lo cobra quien trabajó, o tuvo un permiso pagado, al menos un día de taller de
--     esa semana (de lunes a domingo), entre su ingreso y su baja. Una falta resta
--     su día y nada más; quien no fue ningún día de la semana no cobra su descanso.
--   * No entra el día que ya paga un recibo por honorarios ni el que ya paga un pago
--     de la oficina, y ninguno entra dos veces.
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
    "planilla_diaria_pendiente()": ["4c4d84bec5760e3ab374ddd7e41d8534", "34bb0c58e097fb02d03bcecbf55e84a3"],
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
  'Las horas de los domingos y feriados que completan el mes (30 días de 8 horas). No son horas trabajadas.';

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
  -- El último descanso de un febrero de 28 días completa el mes con 24 horas.
  and horas <= case when concepto = 'DESCANSO' then 24 else 16 end
  and ((concepto in ('ORDINARIAS', 'PERMISO', 'DESCANSO') and decision_id is null and horas_tramo1 = 0 and horas_tramo2 = 0)
       or (concepto = 'EXTRAS' and decision_id is not null and horas_tramo1 + horas_tramo2 = horas))
);

-- 2. Qué domingos y feriados faltan pagarle a cada persona -------------------------------------------
create or replace function public.descansos_sin_pagar()
returns table (trabajador_id uuid, fecha date, horas numeric)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  return query
  with presente as (
    -- Los días con horas validadas o con permiso pagado.
    select j.trabajador_id, j.fecha from public.jornadas_validadas() j where j.horas > 0
    union
    select x.trabajador_id, x.fecha from public.permisos_por_dia() x where x.a_pagar > 0
  ), meses as (
    -- Los meses enteros que tocan esas semanas: hace falta el mes para saber cuál es su último descanso.
    select date_trunc('month', min(p.fecha) - 6)::date as desde,
           (date_trunc('month', max(p.fecha) + 6) + interval '1 month - 1 day')::date as hasta
      from presente p
  ), dia as materialized (
    select d::date as fecha, public.es_laborable(d::date) as laborable
      from meses m, generate_series(m.desde, m.hasta, interval '1 day') d
     where m.desde is not null
  ), descanso as (
    select d.fecha,
           case when d.fecha = max(d.fecha) over (partition by date_trunc('month', d.fecha))
                -- 8 horas, más 8 por cada día que le falta al mes para 30 (menos, si se pasa).
                then 8 * (31 - extract(day from date_trunc('month', d.fecha) + interval '1 month - 1 day')::int)
                else 8 end::numeric as horas
      from dia d
     where not d.laborable
  ), semana as (
    -- La semana de lunes a domingo en que fue al menos un día de taller.
    select distinct p.trabajador_id, p.fecha - extract(isodow from p.fecha)::int + 1 as lunes
      from presente p
      join dia d on d.fecha = p.fecha and d.laborable
  )
  select s.trabajador_id, d.fecha, d.horas
    from semana s
    join public.trabajadores t on t.id = s.trabajador_id and t.planilla = 'TALLER'
    join descanso d on d.fecha between s.lunes and s.lunes + 6
   where d.horas > 0
     and d.fecha <= (now() at time zone 'America/Lima')::date
     -- Entre su ingreso y su baja, o en un periodo anterior.
     and ((d.fecha >= coalesce(t.fecha_ingreso, d.fecha) and d.fecha <= coalesce(t.fecha_baja, d.fecha))
          or exists (select 1 from public.trabajador_periodos e
                      where e.trabajador_id = s.trabajador_id
                        and d.fecha between coalesce(e.ingreso, d.fecha) and e.baja))
     and not exists (select 1 from public.oficina_pagos o
                      where o.trabajador_id = s.trabajador_id and o.anulado_en is null
                        and d.fecha between o.desde and o.hasta)
     and not exists (select 1 from public.planilla_diaria_detalle x
                       join public.planilla_diaria_personas pp on pp.id = x.persona_id
                       join public.planillas_diarias p on p.id = pp.planilla_id
                      where x.trabajador_id = s.trabajador_id and x.fecha = d.fecha
                        and x.concepto = 'DESCANSO' and p.anulado_en is null);
end;
$$;
revoke all on function public.descansos_sin_pagar() from public, anon, authenticated;
comment on function public.descansos_sin_pagar() is
  'Los domingos y feriados que faltan pagar a cada persona de taller, con sus horas: 8, y en el último del mes lo que falte para 30 días. Los cobra quien fue al menos un día de taller de esa semana.';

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
  -- Lo que paga un recibo por honorarios no lo paga también la planilla diaria.
  select v.trabajador_id, v.fecha, v.concepto, v.horas, v.horas_tramo1, v.horas_tramo2, v.decision_id
    from todo v
   where not exists (select 1 from public.dias_que_paga_un_recibo() q
                      where q.trabajador_id = v.trabajador_id and v.fecha between q.desde and q.hasta);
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
