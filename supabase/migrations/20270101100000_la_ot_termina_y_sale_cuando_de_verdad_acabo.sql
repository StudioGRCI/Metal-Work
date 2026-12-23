-- =============================================================================
-- LA OT TERMINA, Y EL VEHÍCULO SALE, CUANDO DE VERDAD ACABÓ
-- (punto 01 de la supervisión del código y de la base, pedida por StudioGRCI el
-- 2026-12-23)
-- -----------------------------------------------------------------------------
-- Desde la 20261221100000 la OT de un código interno pasa sola a «Terminada»
-- cuando su avance llega al 100 %. Ese 100 % mentía, y por él se avisa a
-- Tesorería, Gerencia y Administración, se abren los trámites de la unidad con
-- su plazo corriendo y el vehículo queda habilitado para salir:
--
-- * Sin etapas, el avance es el promedio de las tareas que se reportaron: con
--   la primera tarea al 100 % («Corte de planchas») la OT entera pasaba a
--   «Terminada» aunque la unidad recién empezara. Y con una sola etapa
--   repartida y cerrada, igual, aunque faltaran las otras áreas.
-- * Con planos que suman el 100 % las etapas no cuentan en el avance (así lo
--   pidió la 20261020100000), y los planos de Acabados no llevan porcentaje: la
--   OT terminaba y el vehículo salía con la pintura sin empezar.
-- * Se redondeaba. Diez tareas, nueve al 100 % y una al 95 %, dan 99,5 %, que se
--   guardaba como 100. Pasaba igual con un plano de 0,50 % todavía sin hacer. Y
--   se redondeaba antes, dentro de cada área y de cada cronograma, así que
--   comparar el total sin redondear no alcanzaba. Ahora todos los avances pasan
--   por una sola función: lo que no llegó a 100 dice, como mucho, 99.
--
-- StudioGRCI decidió el 2026-12-23, en la tarjeta «¿Cuándo debe pasar sola a
-- "Terminada" una OT de fabricación?»: «Al cerrar las tres áreas su etapa» —
-- «Maestranza, Producción y Acabados cierran su etapa. RR. HH. marca el área
-- que no lleva. Sin etapas, la termina Administración con un botón.» Entonces:
--
-- * El código termina cuando Maestranza, Producción y Acabados tienen su etapa
--   y la cerraron, no queda ninguna otra etapa abierta y el avance está en 100.
--   La regla va en un solo lugar, `codigo_interno_terminado_el`, y es por
--   código, así que la sigue toda OT que se lleva por el código de su unidad.
--   Lo que no cambia aquí, y ya pasaba: si la unidad vuelve con otra OT y el
--   mismo código, cuentan también las etapas que cerró el trabajo anterior.
-- * Recursos Humanos marca, con su motivo, el área que esa unidad no lleva
--   (`codigo_areas_que_no_lleva`). Si después le da una etapa, o Diseño le carga
--   un plano con su porcentaje de la unidad, la marca se quita sola; y no se
--   marca el área que ya tiene uno: ese porcentaje nadie lo completaría y la OT
--   no terminaría nunca.
-- * La OT cuyo código no tiene ninguna etapa no termina sola: la da por
--   terminada Administración (`ot_terminada_sin_etapas`), y si se equivocó lo
--   deshace, con su motivo. Si el código recibe etapas después, mandan ellas:
--   el término queda deshecho, con aviso a Administración, y no vuelve si las
--   quitan.
-- * El vehículo no sale mientras falte cerrar una etapa o le falte la suya a una
--   de las tres áreas. El del código sin ninguna etapa sale como hasta hoy, con
--   el 100 % de lo reportado y el visto de Tesorería: pedirle un plan lo
--   encerraría en la planta. Sale también con menos si Administración dio por
--   terminada su OT, que con menos del 100 % pide decir por qué: si no, la OT
--   quedaría terminada y su vehículo adentro. Es lo que ya vale para la garantía
--   y el mantenimiento.
--
-- Y dos casos de la OT que Gerencia anula con el vehículo adentro:
--
-- * El vehículo no podía salir nunca: se le pedía el 100 % de una OT que ya
--   nadie va a trabajar. Ahora sale con el visto de Tesorería, como ya salía el
--   de garantía o de mantenimiento, salvo que su unidad tenga otra OT por
--   terminar (StudioGRCI aceptó el mismo día las recomendaciones del informe).
--   Y Tesorería ve de qué OT anulada es, con lo facturado y cobrado de su venta.
-- * Si otra OT la reemplazaba, esa nunca se enteraba de que su vehículo salió,
--   porque el ingreso queda atado a la anulada: se quedaba en «Terminada» para
--   siempre. Ahora la salida le cuenta a la OT vigente de la unidad.
--
-- Al aplicarla no se mueve ninguna OT: en producción no hay reportes, ingresos
-- de vehículos, etapas de códigos ni actas (mirado el 2026-12-23).
-- Nadie gana ni pierde un permiso: marcar el área es del que reparte las etapas
-- (`rrhh.tiempos_entrega_asignar`) y dar por terminada la OT, del que ya da por
-- terminados la garantía y el mantenimiento (`ordenes.editar`).
-- =============================================================================

-- 0. La guarda: las funciones que se reescriben son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "avance_de_ordenes/1": "9c1eeb6a8c710f417ff98a3d430a713d",
    "codigo_interno_etapas_calculado/1": "055f5c79f6ddbbaedcfd82a53f32a79f",
    "codigo_interno_resto_por_area_calculado/1": "c6c833145fb14a17aa56e75ff6565507",
    "codigos_internos_avance/1": "fbcbc5befbb38becf262c56b756c449e",
    "ot_cuando_salio_su_vehiculo/1": "5dac1dfb864f27ecbd1952b07bf8cba8",
    "ot_lo_registrado/1": "47f7727578603c7c49023e016f8b978e",
    "ot_poner_al_dia_su_estado/3": "f6312912a518e76aa26a2d1908d7e0e7",
    "revisar_tramites/1": "7fa5a6078c3b7aaffe2cb9a5b0a0dc9e",
    "unidades_del_cliente_con_su_entrega/1": "aced0bdc9d45338500ce7148c749a769",
    "vehiculo_avance_del_codigo/1": "6116b0567134006c0e0590e085b0d329",
    "vehiculo_lo_que_falta_para_salir/2": "8bb61a683debdb2d3ebe9e20d58a789b",
    "vehiculos_estado_de_salida/1": "d7b3ff16595da665f46afb2a6c014eb2"
  }';
  f record;
begin
  for f in select p.proname || '/' || p.pronargs as clave, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas)) loop
    -- Volver a correr la migración encuentra su propio texto, que lleva esta marca.
    if f.huella <> conocidas->>f.clave and f.prosrc not like '%termino-de-la-ot-2026-12-23%' then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
        f.clave, f.huella;
    end if;
  end loop;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas))) <> 12 then
    raise exception 'Faltan funciones del avance, de la OT o de los vehículos: esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. El avance, en entero, sin decir 100 antes de tiempo ----------------------------------------------
create or replace function public.avance_en_entero(p numeric)
returns integer
language sql
immutable
set search_path to 'public'
as $$
  select case when p >= 100 then 100 else least(99, round(coalesce(p, 0)))::integer end;
$$;
comment on function public.avance_en_entero(numeric) is
  'El avance redondeado para mostrarlo y compararlo: lo que no llegó a 100 dice como mucho 99, porque el 100 termina la OT y habilita la salida del vehículo. Todo avance que sale de una cuenta pasa por aquí (migración 20270101100000).';
revoke all on function public.avance_en_entero(numeric) from public, anon, authenticated;

create or replace function public.codigo_interno_resto_por_area_calculado(p_codigo text)
 RETURNS TABLE(codigo text, area_id uuid, avance numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
begin
  return query
  select a.codigo, a.area_id, public.avance_en_entero(avg(a.avance))::numeric
    from public.codigo_interno_actividades_estado(p_codigo) a
   where a.area_id is not null
     and not exists (select 1 from public.codigo_planos p
                      where p.id = a.plano_id and p.anulado_en is null and p.peso > 0)
   group by a.codigo, a.area_id;
end;
$function$;
comment on function public.codigo_interno_resto_por_area_calculado(text) is
  'El avance de cada área de un código (o de todos) para la parte de la unidad que no se repartió en planos: el promedio, en entero (`avance_en_entero`: 100 solo si todas llegaron), del último avance de sus actividades, sin las de un plano con peso. No pide permiso: la llaman las funciones del avance.';

create or replace function public.codigo_interno_etapas_calculado(p_codigo text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, codigo text, orden smallint, nombre text, area_id uuid, area text, area_codigo text, inicio_plan date, fin_plan date, inicio_real date, fin_real date, nota text, actualizado_en timestamp with time zone, reportes integer, primer_reporte date, ultimo_reporte date, avance_reportado numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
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
           public.avance_en_entero(sum(case when c.fin_real is not null then 100 else coalesce(c.avance, 0) end * c.dias) / sum(c.dias))::numeric as avance,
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

create or replace function public.vehiculo_avance_del_codigo(p_codigo text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
  select coalesce((select public.avance_en_entero(k.de_planos + (100 - k.peso) / 100 * k.resto)
                     from public.codigo_interno_avance_calculado(public.normalizar_codigo_interno(p_codigo)) k
                    limit 1), 0);
$function$;

create or replace function public.codigos_internos_avance(p_codigo text DEFAULT NULL::text)
 RETURNS TABLE(codigo text, avance integer, fuente text, etapas integer, etapas_terminadas integer, trabajos integer, trabajos_terminados integer, ultimo_reporte date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
begin
  perform public.exigir_permiso('codigos_internos.ver');
  return query
  select k.codigo,
         public.avance_en_entero(k.de_planos + (100 - k.peso) / 100 * k.resto),
         case when k.peso > 0 then 'PLANOS' when k.resto_por = 'ETAPAS' then 'ETAPAS' else 'REPORTES' end,
         k.etapas, k.etapas_terminadas, k.trabajos, k.trabajos_terminados, k.ultimo_reporte
    from public.codigo_interno_avance_calculado(p_codigo) k
   order by 1;
end;
$function$;

create or replace function public.avance_de_ordenes(p_ordenes uuid[])
 RETURNS TABLE(orden_id uuid, avance numeric, codigo_interno text, del_codigo boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
begin
  if p_ordenes is null or cardinality(p_ordenes) = 0 then
    return;
  end if;
  if cardinality(p_ordenes) > 500 then
    raise exception 'Se pide el avance de hasta 500 órdenes a la vez.' using errcode = 'check_violation';
  end if;
  if not (public.es_admin() or public.tiene_permiso('ordenes.ver')) then
    return;
  end if;

  return query
  with ots as (
    select o.id, o.avance_porcentaje,
           case when o.cotizacion_pdf_id is not null and upper(btrim(u.codigo_interno)) <> 'PLANTA'
                then nullif(btrim(u.codigo_interno), '') end as codigo
      from public.ordenes_trabajo o
      left join public.unidades u on u.id = o.unidad_id
     where o.id = any (p_ordenes)
  ), codigos as (
    select c.codigo, k.de_planos, k.peso, k.resto
      from (select distinct codigo from ots where codigo is not null) c
      cross join lateral public.codigo_interno_avance_calculado(c.codigo) k
     where k.codigo = c.codigo
  )
  -- La OT de una cotización lleva el avance de su código desde que nace, aunque
  -- Diseño todavía no cargue nada (0 %, como en Códigos internos): si no, sus
  -- pestañas cambiarían cuando Diseño carga la primera etapa.
  select ots.id,
         case when ots.codigo is not null
              then public.avance_en_entero(k.de_planos + (100 - k.peso) / 100 * k.resto)::numeric
              else ots.avance_porcentaje end,
         ots.codigo,
         ots.codigo is not null
    from ots
    left join codigos k on k.codigo = ots.codigo;
end;
$function$;

-- 2. Cuándo terminó un código: una sola regla ---------------------------------------------------------
-- Lo que falta cerrar, dicho para quien lo lee: la etapa y el área que la
-- cierra. Null si no queda ninguna abierta. Las de arriba (las que Recursos Humanos le
-- dio a cada área, y las que un área armó y están por confirmar): las subetapas
-- son de su área, que cierra la de arriba cuando acabó.
create or replace function public.codigo_interno_etapas_por_cerrar(p_codigo text)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_cuantas integer;
  v_nombre  text;
  v_area    text;
  v_lista   text;
begin
  select count(*)::integer,
         (array_agg(x.nombre order by x.n))[1],
         (array_agg(x.area order by x.n))[1],
         string_agg('«' || x.nombre || '»' || coalesce(' de ' || x.area, ' sin área'), ', ' order by x.n) filter (where x.n <= 4)
    into v_cuantas, v_nombre, v_area, v_lista
    from (select e.nombre, a.nombre::text as area, row_number() over (order by e.orden, e.id) as n
            from public.codigo_etapas e
            left join public.areas a on a.id = e.area_id
           where e.codigo_interno = v_codigo and e.padre_id is null
             and e.quitada_en is null and e.fin_real is null) x;
  if v_cuantas = 0 then
    return null;
  end if;
  if v_cuantas > 1 then
    return format('falta dar por terminadas %s etapas (%s%s)', v_cuantas, v_lista,
                  case when v_cuantas > 4 then format(' y %s más', v_cuantas - 4) else '' end);
  end if;
  if v_area is null then
    return format('falta dar por terminada la etapa «%s», que no tiene área: se la da Recursos Humanos', v_nombre);
  end if;
  return format('falta que %s dé por terminada su etapa «%s»', v_area, v_nombre);
end;
$$;
comment on function public.codigo_interno_etapas_por_cerrar(text) is
  'Qué etapas de arriba de un código todavía no tienen fin, con el área que las cierra, para decirlo en una frase («falta que Acabados dé por terminada su etapa «Arenado y pintura»»); null si ninguna. Interna: la usa codigo_interno_lo_que_falta_cerrar. Migración 20270101100000.';
revoke all on function public.codigo_interno_etapas_por_cerrar(text) from public, anon, authenticated;

-- Las tres áreas que hacen la unidad, en el orden en que la trabajan.
create or replace function public.areas_que_terminan_la_unidad()
returns table (area_id uuid, area text, lugar integer)
language sql
stable
rows 3
set search_path to 'public'
as $$
  select a.id, a.nombre::text, array_position(array['MTZ', 'PRD', 'ACB'], a.codigo::text)
    from public.areas a
   where a.codigo in ('MTZ', 'PRD', 'ACB') and a.activo;
$$;
comment on function public.areas_que_terminan_la_unidad() is
  'Maestranza, Producción y Acabados: las tres áreas que tienen que cerrar su etapa para que un código termine, salvo la que Recursos Humanos marcó que la unidad no lleva (decisión de StudioGRCI del 2026-12-23). Interna. Migración 20270101100000.';
revoke all on function public.areas_que_terminan_la_unidad() from public, anon, authenticated;

-- El área que la unidad no lleva, con su porqué. No se borra: se quita, y queda
-- quién y cuándo.
create table if not exists public.codigo_areas_que_no_lleva (
  id             uuid primary key default gen_random_uuid(),
  codigo_interno text not null check (codigo_interno = upper(btrim(codigo_interno)) and char_length(codigo_interno) between 2 and 60),
  area_id        uuid not null references public.areas (id) on delete restrict,
  motivo         text not null check (char_length(btrim(motivo)) between 5 and 300),
  marcada_por    uuid references public.usuarios (id) on delete restrict,
  marcada_en     timestamptz not null default now(),
  quitada_por    uuid references public.usuarios (id) on delete restrict,
  quitada_en     timestamptz,
  -- Se quitó sola: el área recibió una etapa, o un plano con peso, en ese código.
  quitada_sola   boolean not null default false,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_codigo_area_que_no_lleva_quitada
    check (quitada_en is not null or (quitada_por is null and not quitada_sola))
);
comment on table public.codigo_areas_que_no_lleva is
  'Las áreas (de Maestranza, Producción y Acabados) que Recursos Humanos marcó que una unidad no lleva: el código termina sin esperar su etapa. Una sola marca vigente por código y área; se quita con quién y cuándo, o sola si el área recibe una etapa o un plano con peso. Migración 20270101100000.';
-- Sirve a la vez para «una sola vigente» y para buscar las de un código.
create unique index if not exists uq_codigo_areas_que_no_lleva_vigente
  on public.codigo_areas_que_no_lleva (codigo_interno, area_id) where quitada_en is null;

alter table public.codigo_areas_que_no_lleva enable row level security;
revoke all on public.codigo_areas_que_no_lleva from public, anon, authenticated;
grant select on public.codigo_areas_que_no_lleva to authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_areas_que_no_lleva'
                    and policyname = 'ver_codigo_areas_que_no_lleva') then
    -- Quien ve las etapas de los códigos, y quien ve los tiempos de entrega.
    create policy ver_codigo_areas_que_no_lleva on public.codigo_areas_que_no_lleva for select to authenticated
      using ((select public.puede_ver_codigos_de_diseno()) or (select public.tiene_permiso('rrhh.tiempos_entrega')));
  end if;
end $$;
select public.activar_timestamps('codigo_areas_que_no_lleva');
select public.activar_auditoria('codigo_areas_que_no_lleva');
select public.activar_registro_de_prueba('codigo_areas_que_no_lleva');

create or replace trigger trg_codigo_areas_que_no_lleva_anota_la_ot
  after insert or update or delete on public.codigo_areas_que_no_lleva
  for each row execute function public.fn_ot_por_poner_al_dia('CODIGO');

-- Si el área recibe una etapa (de Recursos Humanos, o la que arma su supervisor
-- por confirmar), sí la lleva: la marca se quita sola. Así, si después le quitan
-- la etapa, la unidad vuelve a esperar que Recursos Humanos decida. Lo mismo con
-- el término que dio Administración porque el código no tenía etapas: con la
-- primera queda deshecho, y si después las quitan todas lo vuelve a dar ella. La
-- OT ya entregada conserva el suyo: fue así como terminó.
create or replace function public.fn_etapa_quita_las_marcas()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ot record;
begin
  update public.codigo_areas_que_no_lleva m
     set quitada_en = now(), quitada_por = public.usuario_actual(), quitada_sola = true
   where m.codigo_interno = new.codigo_interno and m.area_id = new.area_id and m.quitada_en is null;
  for v_ot in
    update public.ot_terminada_sin_etapas t
       set deshecha_en = now(), deshecha_por = public.usuario_actual(), deshecha_sola = true,
           deshecha_motivo = 'El código recibió la etapa «' || left(new.nombre, 200) || '»: la OT termina cuando sus áreas cierran las suyas.'
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where t.orden_id = o.id and t.deshecha_en is null
       and o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
       and public.normalizar_codigo_interno(u.codigo_interno) = new.codigo_interno
    returning o.id, o.numero::text as numero
  loop
    -- La había cerrado Administración: que no se entere al buscarla.
    perform public.avisar_a_permiso('ordenes.editar',
      left('La OT ' || v_ot.numero || ' ya no está terminada', 200),
      left('El código ' || new.codigo_interno || ' recibió la etapa «' || left(new.nombre, 200)
           || '», y el término que le había dado Administración quedó deshecho. Ahora termina sola, cuando sus áreas cierren sus etapas.', 500),
      '/ordenes/' || v_ot.id, 'ordenes_trabajo', v_ot.id);
  end loop;
  return null;
end;
$$;
comment on function public.fn_etapa_quita_las_marcas() is
  'Al darle una etapa de arriba a un código: quita la marca de que la unidad no lleva esa área, y deshace el término que dio Administración a su OT sin entregar porque el código no tenía etapas, y se lo avisa. Migración 20270101100000.';
revoke all on function public.fn_etapa_quita_las_marcas() from public, anon, authenticated;

create or replace trigger trg_codigo_etapas_quita_las_marcas
  after insert or update on public.codigo_etapas
  for each row when (new.padre_id is null and new.quitada_en is null)
  execute function public.fn_etapa_quita_las_marcas();

-- El plano con su porcentaje de la unidad es trabajo de esa área: también quita
-- la marca. Sin esto el porcentaje quedaría sin nadie que lo completara.
create or replace function public.fn_plano_con_peso_quita_la_marca()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.codigo_areas_que_no_lleva m
     set quitada_en = now(), quitada_por = public.usuario_actual(), quitada_sola = true
   where m.codigo_interno = new.codigo_interno and m.area_id = new.area_id and m.quitada_en is null;
  return null;
end;
$$;
comment on function public.fn_plano_con_peso_quita_la_marca() is
  'Al cargarle a un área un plano con porcentaje de la unidad, quita la marca de que la unidad no la lleva. Migración 20270101100000.';
revoke all on function public.fn_plano_con_peso_quita_la_marca() from public, anon, authenticated;

create or replace trigger trg_codigo_planos_quita_la_marca
  after insert or update on public.codigo_planos
  for each row when (new.anulado_en is null and new.peso > 0)
  execute function public.fn_plano_con_peso_quita_la_marca();

create or replace function public.peso_de_los_planos_del_area(p_codigo text, p_area uuid)
returns numeric
language sql
stable
set search_path to 'public'
as $$
  select coalesce(sum(p.peso), 0) from public.codigo_planos p
   where p.codigo_interno = p_codigo and p.area_id = p_area and p.anulado_en is null;
$$;
comment on function public.peso_de_los_planos_del_area(text, uuid) is
  'Qué porcentaje de la unidad suman los planos vigentes de un área en un código. Con más de cero, esa área no se marca como que la unidad no la lleva. Interna. Migración 20270101100000.';
revoke all on function public.peso_de_los_planos_del_area(text, uuid) from public, anon, authenticated;

create or replace function public.marcar_area_que_no_lleva(p_codigo text, p_area uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_codigo text;
  v_area   text;
  v_motivo text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_hay    public.codigo_areas_que_no_lleva%rowtype;
  v_etapa  text;
  v_peso   numeric;
  v_id     uuid;
begin
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  v_codigo := public.exigir_codigo_de_unidad(p_codigo);
  if not exists (select 1 from public.unidades u where public.normalizar_codigo_interno(u.codigo_interno) = v_codigo) then
    raise exception 'Ninguna unidad tiene el código interno «%»: revisa cómo lo escribiste.', v_codigo using errcode = 'check_violation';
  end if;
  select t.area into v_area from public.areas_que_terminan_la_unidad() t where t.area_id = p_area;
  if v_area is null then
    raise exception 'Solo Maestranza, Producción y Acabados se marcan así: son las áreas que la unidad espera para terminar.'
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motivo, '')) not between 5 and 300 then
    raise exception 'Escribe por qué la unidad no lleva %, de 5 a 300 caracteres.', v_area using errcode = 'check_violation';
  end if;
  -- En fila con quien agrega una etapa a este código, y con quien le pone el
  -- porcentaje a un plano (los mismos candados).
  perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  perform pg_advisory_xact_lock(hashtextextended('peso-planos:' || v_codigo, 0));

  select * into v_hay from public.codigo_areas_que_no_lleva m
   where m.codigo_interno = v_codigo and m.area_id = p_area and m.quitada_en is null;
  if found then
    if v_hay.motivo = v_motivo then
      return v_hay.id;
    end if;
    raise exception '% ya estaba marcada en % («%»). Vuelve a cargar la pantalla.', v_area, v_codigo, v_hay.motivo
      using errcode = 'check_violation';
  end if;
  select e.nombre into v_etapa from public.codigo_etapas e
   where e.codigo_interno = v_codigo and e.area_id = p_area and e.padre_id is null and e.quitada_en is null
   order by e.orden limit 1;
  if v_etapa is not null then
    raise exception '% ya tiene la etapa «%» en %: quítala primero si la unidad no la lleva.', v_area, v_etapa, v_codigo
      using errcode = 'check_violation';
  end if;
  -- El porcentaje de sus planos solo se completa trabajándolos: marcada, la OT
  -- no llegaría nunca al 100 %.
  v_peso := public.peso_de_los_planos_del_area(v_codigo, p_area);
  if v_peso > 0 then
    raise exception '% tiene planos en % que son el % %% de la unidad: dale su etapa. Si la unidad no la lleva, Diseño anula esos planos o les quita el porcentaje, y después la marcas.',
      v_area, v_codigo, trim(trailing '.' from to_char(v_peso, 'FM990.99')) using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.areas_que_terminan_la_unidad() t
                  where t.area_id <> p_area
                    and not exists (select 1 from public.codigo_areas_que_no_lleva m
                                     where m.codigo_interno = v_codigo and m.area_id = t.area_id and m.quitada_en is null)) then
    raise exception 'Las otras áreas ya están marcadas: a la unidad la hace por lo menos una. Si ninguna lleva etapa, la OT la da por terminada Administración.'
      using errcode = 'check_violation';
  end if;

  insert into public.codigo_areas_que_no_lleva (codigo_interno, area_id, motivo, marcada_por)
  values (v_codigo, p_area, v_motivo, public.usuario_actual())
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.marcar_area_que_no_lleva(text, uuid, text) is
  'Recursos Humanos marca que una unidad no lleva Maestranza, Producción o Acabados, con su motivo: el código termina sin esperar la etapa de esa área. Rechaza el área que ya tiene su etapa o planos con porcentaje de la unidad, y marcar las tres. Exige rrhh.tiempos_entrega_asignar; el administrador mira. Migración 20270101100000.';
revoke all on function public.marcar_area_que_no_lleva(text, uuid, text) from public, anon;
grant execute on function public.marcar_area_que_no_lleva(text, uuid, text) to authenticated;

create or replace function public.quitar_area_que_no_lleva(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.codigo_areas_que_no_lleva%rowtype;
begin
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  select * into v from public.codigo_areas_que_no_lleva where id = p_id for update;
  if not found then
    raise exception 'Esa marca ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v.quitada_en is null then
    update public.codigo_areas_que_no_lleva set quitada_en = now(), quitada_por = public.usuario_actual() where id = p_id;
  end if;
  return p_id;
end;
$$;
comment on function public.quitar_area_que_no_lleva(uuid) is
  'Recursos Humanos quita la marca de que una unidad no lleva un área: el código vuelve a esperar su etapa. La marca queda guardada. Exige rrhh.tiempos_entrega_asignar. Migración 20270101100000.';
revoke all on function public.quitar_area_que_no_lleva(uuid) from public, anon;
grant execute on function public.quitar_area_que_no_lleva(uuid) to authenticated;

-- Para la pantalla de Recursos Humanos: cómo está cada una de las tres áreas en un código.
create or replace function public.areas_de_la_unidad(p_codigo text)
returns table (area_id uuid, area text, con_etapa boolean, peso_de_sus_planos numeric, marca_id uuid, motivo text, marcada_en timestamptz, marcada_por_puesto text)
language plpgsql
stable
security definer
rows 3
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
begin
  if not (public.puede_ver_codigos_de_diseno() or public.tiene_permiso('rrhh.tiempos_entrega')) then
    raise exception 'No tienes permiso para ver las etapas de los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.area_id, t.area,
         exists (select 1 from public.codigo_etapas e
                  where e.codigo_interno = v_codigo and e.area_id = t.area_id and e.padre_id is null and e.quitada_en is null),
         public.peso_de_los_planos_del_area(v_codigo, t.area_id),
         m.id, m.motivo, m.marcada_en, public.puesto_de(m.marcada_por)
    from public.areas_que_terminan_la_unidad() t
    left join public.codigo_areas_que_no_lleva m on m.codigo_interno = v_codigo and m.area_id = t.area_id and m.quitada_en is null
   order by t.lugar;
end;
$$;
comment on function public.areas_de_la_unidad(text) is
  'Maestranza, Producción y Acabados en un código: si cada una ya tiene su etapa, qué porcentaje de la unidad suman sus planos (con alguno no se marca), o si Recursos Humanos marcó que la unidad no la lleva, con el motivo, cuándo y el puesto de quien la marcó. La ve quien ve las etapas o los tiempos de entrega. Migración 20270101100000.';
revoke all on function public.areas_de_la_unidad(text) from public, anon;
grant execute on function public.areas_de_la_unidad(text) to authenticated;

-- Qué falta cerrar en un código CON etapas: las que siguen abiertas y las áreas
-- que todavía no tienen la suya. Null si no falta nada, o si no tiene ninguna
-- etapa (ese no se mide así: `codigo_interno_tiene_etapas`).
create or replace function public.codigo_interno_tiene_etapas(p_codigo text)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select exists (select 1 from public.codigo_etapas e
                  where e.codigo_interno = public.normalizar_codigo_interno(p_codigo)
                    and e.padre_id is null and e.quitada_en is null);
$$;
comment on function public.codigo_interno_tiene_etapas(text) is
  'Si un código tiene alguna etapa de arriba vigente. Sin ninguna, su OT no termina sola: la da por terminada Administración. Interna. Migración 20270101100000.';
revoke all on function public.codigo_interno_tiene_etapas(text) from public, anon, authenticated;

create or replace function public.codigo_interno_lo_que_falta_cerrar(p_codigo text)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_areas  text[];
  -- Todas las que faltan tienen planos con porcentaje: no se pueden marcar.
  v_con_planos boolean;
  v_sin    text;
begin
  if not public.codigo_interno_tiene_etapas(v_codigo) then
    return null;
  end if;
  select array_agg(t.area order by t.lugar), bool_and(public.peso_de_los_planos_del_area(v_codigo, t.area_id) > 0)
    into v_areas, v_con_planos
    from public.areas_que_terminan_la_unidad() t
   where not exists (select 1 from public.codigo_etapas e
                      where e.codigo_interno = v_codigo and e.area_id = t.area_id and e.padre_id is null and e.quitada_en is null)
     and not exists (select 1 from public.codigo_areas_que_no_lleva m
                      where m.codigo_interno = v_codigo and m.area_id = t.area_id and m.quitada_en is null);
  if v_areas is not null then
    v_sin := format('falta que Recursos Humanos le dé su etapa a %s%s', array_to_string(v_areas, ' y a '),
                    case when v_con_planos then ''
                         else format(', o marque que esta unidad no %s lleva', case when cardinality(v_areas) = 1 then 'la' else 'las' end) end);
  end if;
  return nullif(concat_ws(', y ', public.codigo_interno_etapas_por_cerrar(v_codigo), v_sin), '');
end;
$$;
comment on function public.codigo_interno_lo_que_falta_cerrar(text) is
  'Qué falta cerrar en un código con etapas, dicho en una frase con quién lo hace: las etapas abiertas, y Maestranza, Producción o Acabados si no tienen la suya ni están marcadas como que la unidad no las lleva. Null si no falta nada o si el código no tiene etapas. Interna. Migración 20270101100000.';
revoke all on function public.codigo_interno_lo_que_falta_cerrar(text) from public, anon, authenticated;

create or replace function public.codigo_interno_terminado_el(p_codigo text)
returns date
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_avance numeric;
  v_ultimo date;
begin
  if v_codigo is null
     or not public.codigo_interno_tiene_etapas(v_codigo)
     or public.codigo_interno_lo_que_falta_cerrar(v_codigo) is not null then
    return null;
  end if;
  select k.de_planos + (100 - k.peso) / 100 * k.resto, k.ultimo_reporte
    into v_avance, v_ultimo
    from public.codigo_interno_avance_calculado(v_codigo) k
   where k.codigo = v_codigo
   limit 1;
  if coalesce(v_avance, 0) < 100 then
    return null;
  end if;
  -- El día del registro que lo completó: el último reporte diario o la última
  -- etapa que se dio por terminada, lo que haya sido después. (Con un reporte
  -- al 90 % el viernes y la etapa cerrada el sábado, es el sábado.)
  return least(v_hoy, coalesce(
    greatest(v_ultimo,
             (select max(e.fin_real) from public.codigo_etapas e
               where e.codigo_interno = v_codigo and e.quitada_en is null)),
    v_hoy));
end;
$$;
comment on function public.codigo_interno_terminado_el(text) is
  'El día en que terminó el trabajo de un código interno, o null si todavía no: Maestranza, Producción y Acabados cerraron su etapa (menos la que la unidad no lleva), no queda otra etapa abierta y su avance está en 100. Sin etapas, null: esa OT la da por terminada Administración. Es la única regla de cuándo termina un código: la usan el estado de la OT, los trámites que se abren al terminar y la ficha del cliente. Interna. Migración 20270101100000.';
revoke all on function public.codigo_interno_terminado_el(text) from public, anon, authenticated;

-- La OT cuyo código no tiene etapas: la da por terminada Administración -------------------------------
create table if not exists public.ot_terminada_sin_etapas (
  id             uuid primary key default gen_random_uuid(),
  orden_id       uuid not null references public.ordenes_trabajo (id) on delete restrict,
  terminada_en   timestamptz not null default now(),
  terminada_por  uuid references public.usuarios (id) on delete restrict,
  -- Lo que el taller llevaba reportado al darla por terminada.
  avance         smallint not null check (avance between 0 and 100),
  nota           text check (nota is null or char_length(nota) between 1 and 500),
  deshecha_en    timestamptz,
  deshecha_por   uuid references public.usuarios (id) on delete restrict,
  deshecha_motivo text check (deshecha_motivo is null or char_length(deshecha_motivo) between 5 and 500),
  -- Se deshizo solo: el código recibió una etapa.
  deshecha_sola  boolean not null default false,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_ot_terminada_sin_etapas_deshecha check ((deshecha_en is null) = (deshecha_motivo is null)),
  constraint ck_ot_terminada_sin_etapas_nota check (avance = 100 or nota is not null)
);
comment on table public.ot_terminada_sin_etapas is
  'La OT que Administración dio por terminada porque el código de su unidad no tiene etapas: cuándo, quién, con qué avance reportado y su nota. Si se equivocó la deshace, con su motivo, y queda guardada; con la primera etapa que recibe el código se deshace sola. Migración 20270101100000.';
create unique index if not exists uq_ot_terminada_sin_etapas_vigente
  on public.ot_terminada_sin_etapas (orden_id) where deshecha_en is null;
-- La aplicación y las funciones buscan por la OT, y el único de arriba es parcial:
-- la llave foránea no puede usarlo (check 190).
create index if not exists ix_ot_terminada_sin_etapas_orden on public.ot_terminada_sin_etapas (orden_id);

alter table public.ot_terminada_sin_etapas enable row level security;
revoke all on public.ot_terminada_sin_etapas from public, anon, authenticated;
grant select on public.ot_terminada_sin_etapas to authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ot_terminada_sin_etapas'
                    and policyname = 'ver_ot_terminada_sin_etapas') then
    create policy ver_ot_terminada_sin_etapas on public.ot_terminada_sin_etapas for select to authenticated
      using (public.puede_ver_orden(orden_id));
  end if;
end $$;
select public.activar_timestamps('ot_terminada_sin_etapas');
select public.activar_auditoria('ot_terminada_sin_etapas');
select public.activar_registro_de_prueba('ot_terminada_sin_etapas');

create or replace trigger trg_ot_terminada_sin_etapas_anota_la_ot
  after insert or update or delete on public.ot_terminada_sin_etapas
  for each row execute function public.fn_ot_por_poner_al_dia('ORDEN');

create or replace function public.ot_terminada_por_administracion_el(p_orden uuid, p_codigo text)
returns date
language sql
stable
set search_path to 'public'
as $$
  select (t.terminada_en at time zone 'America/Lima')::date
    from public.ot_terminada_sin_etapas t
   where t.orden_id = p_orden and t.deshecha_en is null
     and not public.codigo_interno_tiene_etapas(p_codigo);
$$;
comment on function public.ot_terminada_por_administracion_el(uuid, text) is
  'El día en que Administración dio por terminada la OT de un código sin etapas, o null: si el código ya recibió alguna, mandan ellas. Interna. Migración 20270101100000.';
revoke all on function public.ot_terminada_por_administracion_el(uuid, text) from public, anon, authenticated;

create or replace function public.dar_por_terminada_la_ot(p_orden uuid, p_nota text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_orden    public.ordenes_trabajo%rowtype;
  v_nota     text := nullif(regexp_replace(btrim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
  v_codigo   text;
  v_avance   integer;
  v_registro public.registro_vehiculos%rowtype;
  v_marca    public.ot_terminada_sin_etapas%rowtype;
begin
  perform public.exigir_permiso('ordenes.editar');
  select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = p_orden;
  -- En fila con quien agrega una etapa a este código, que toma primero el código
  -- y después la OT: en el otro orden los dos se esperaban para siempre.
  if v_codigo is not null then
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  end if;
  select * into v_orden from public.ordenes_trabajo where id = p_orden for update;
  if not found then
    raise exception 'No se encontró la orden de trabajo.' using errcode = 'check_violation';
  end if;
  if public.ot_como_se_lleva(v_orden.tipo_trabajo::text, v_orden.cotizacion_pdf_id, v_codigo) <> 'POR_CODIGO' then
    raise exception 'La OT % no se lleva por el código interno de una unidad: no se da por terminada así.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if v_orden.estado = 'ANULADA' then
    raise exception 'La OT % está anulada.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado = 'BORRADOR' then
    raise exception 'La OT % espera la aprobación de Gerencia: se da por terminada después.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado = 'PAUSADA' then
    raise exception 'La OT % está en pausa: reanúdala y después dala por terminada.', v_orden.numero using errcode = 'check_violation';
  end if;
  -- Estas dos no se mueven con lo registrado: la marca quedaría puesta y la OT, igual.
  if v_orden.estado = 'EN_PROCESO' and v_orden.estado_segun = 'REABIERTA' then
    raise exception 'La OT % se reabrió para un retrabajo: la da por terminada quien la reabrió.', v_orden.numero using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido ya estaba, haya cambiado o no el estado de la OT.
  -- Con otra nota, o de otra persona, no se da por guardado lo que no se guardó.
  select * into v_marca from public.ot_terminada_sin_etapas t where t.orden_id = p_orden and t.deshecha_en is null;
  if v_marca.id is not null then
    if v_marca.terminada_por is distinct from public.usuario_actual() then
      raise exception 'La OT % ya la dio por terminada otra persona. Vuelve a cargar la pantalla.', v_orden.numero using errcode = 'check_violation';
    elsif v_marca.nota is distinct from v_nota then
      raise exception 'La OT % ya se dio por terminada la primera vez que la enviaste: recarga la pantalla para ver con qué nota.', v_orden.numero
        using errcode = 'check_violation';
    end if;
    return p_orden;
  end if;
  if v_orden.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA') then
    raise exception 'La OT % ya está terminada. Vuelve a cargar la pantalla.', v_orden.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.reglas_entre_areas g where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'FRENA') then
    raise exception 'Hoy el estado de la OT se cambia a mano, con «Terminar»: así lo dice la regla en «Entre áreas».' using errcode = 'check_violation';
  end if;
  if public.codigo_interno_tiene_etapas(v_codigo) then
    raise exception 'El código % ya tiene etapas: la OT termina sola cuando sus áreas las cierran%.', v_codigo,
      coalesce(' (' || public.codigo_interno_lo_que_falta_cerrar(v_codigo) || ')', '') using errcode = 'check_violation';
  end if;
  v_avance := coalesce(public.vehiculo_avance_del_codigo(v_codigo), 0);
  if v_avance < 100 and char_length(coalesce(v_nota, '')) < 5 then
    raise exception 'El taller lleva reportado el % %% de %: escribe en la nota por qué la das por terminada.', v_avance, v_codigo
      using errcode = 'check_violation';
  end if;

  insert into public.ot_terminada_sin_etapas (orden_id, terminada_por, avance, nota)
  values (p_orden, public.usuario_actual(), v_avance, v_nota);

  -- Si su vehículo está en la planta, Requerimientos ya puede pedirle la
  -- revisión a Tesorería, como con la garantía y el mantenimiento. También el
  -- que entró con la OT anulada que esta reemplaza, si no hay otra más nueva
  -- por terminar: es la que decide su salida (`vehiculo_que_sale_por_su_ot`).
  select r.* into v_registro
    from public.registro_vehiculos r
    left join public.ordenes_trabajo a on a.id = r.orden_id
   where r.salida_en is null and r.anulado_en is null
     and (r.orden_id = p_orden
          or (a.estado = 'ANULADA' and a.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
              and coalesce(r.unidad_id, a.unidad_id) = v_orden.unidad_id
              and not exists (select 1 from public.ordenes_trabajo x
                               where x.unidad_id = v_orden.unidad_id and x.id <> p_orden
                                 and x.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
                                 and x.estado not in ('ANULADA', 'ENTREGADA', 'FACTURADA')
                                 and (x.creado_en, x.id) > (v_orden.creado_en, v_orden.id))))
   order by (r.orden_id = p_orden) desc, r.ingreso_en desc limit 1;
  if found then
    perform public.avisar_a_permiso('vehiculos.registrar',
      'La OT ' || v_orden.numero || ' está terminada',
      'Administración la dio por terminada. '
        || case when (select v.estado from public.registro_vehiculo_revisiones v where v.registro_id = v_registro.id order by v.creado_en desc limit 1) = 'ATENDIDA'
                then 'Tesorería ya revisó la salida, así que ya puede salir el vehículo '
                else 'Pídele a Tesorería la revisión de la salida del vehículo ' end
        || coalesce(v_registro.placa, v_registro.chasis, v_registro.codigo_interno, v_registro.unidad) || '.',
      '/vehiculos/' || v_registro.id, 'registro_vehiculos', v_registro.id);
  end if;
  return p_orden;
end;
$$;
comment on function public.dar_por_terminada_la_ot(uuid, text) is
  'Administración da por terminada la OT cuyo código interno no tiene etapas: sin ellas no hay áreas que la cierren y no termina sola. Con menos del 100 % reportado pide la nota. La OT pasa a «Terminada» con lo registrado, como siempre, y con su vehículo en la planta le avisa a Requerimientos. Exige ordenes.editar. Migración 20270101100000.';
revoke all on function public.dar_por_terminada_la_ot(uuid, text) from public, anon;
grant execute on function public.dar_por_terminada_la_ot(uuid, text) to authenticated;

create or replace function public.deshacer_el_termino_de_la_ot(p_orden uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_orden  public.ordenes_trabajo%rowtype;
  v_motivo text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_codigo text;
  v_id     uuid;
begin
  perform public.exigir_permiso('ordenes.editar');
  -- El código antes que la OT, como al darla por terminada.
  select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = p_orden;
  if v_codigo is not null then
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  end if;
  select * into v_orden from public.ordenes_trabajo where id = p_orden for update;
  if not found then
    raise exception 'No se encontró la orden de trabajo.' using errcode = 'check_violation';
  end if;
  select t.id into v_id from public.ot_terminada_sin_etapas t where t.orden_id = p_orden and t.deshecha_en is null;
  if v_id is null then
    raise exception 'La OT % ya no figura como terminada por Administración. Vuelve a cargar la pantalla.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  if v_orden.estado in ('ENTREGADA', 'FACTURADA', 'ANULADA') then
    raise exception 'La OT % ya está %: su término no se deshace.', v_orden.numero,
      case v_orden.estado when 'ENTREGADA' then 'entregada' when 'FACTURADA' then 'facturada' else 'anulada' end
      using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motivo, '')) not between 5 and 500 then
    raise exception 'Escribe por qué la OT % no estaba terminada, de 5 a 500 caracteres.', v_orden.numero using errcode = 'check_violation';
  end if;
  update public.ot_terminada_sin_etapas
     set deshecha_en = now(), deshecha_por = public.usuario_actual(), deshecha_motivo = v_motivo
   where id = v_id;
  return p_orden;
end;
$$;
comment on function public.deshacer_el_termino_de_la_ot(uuid, text) is
  'Administración deshace, con su motivo, el término que dio a la OT de un código sin etapas, mientras no esté entregada: vuelve sola al estado que le toca. Lo deshecho queda guardado. Exige ordenes.editar. Migración 20270101100000.';
revoke all on function public.deshacer_el_termino_de_la_ot(uuid, text) from public, anon;
grant execute on function public.deshacer_el_termino_de_la_ot(uuid, text) to authenticated;

-- Para la cabecera de la OT: cómo va a terminar y qué le falta.
create or replace function public.ot_como_termina(p_orden uuid)
returns table (codigo text, con_etapas boolean, avance integer, falta text,
               terminada_en timestamptz, terminada_por_puesto text, terminada_avance integer, terminada_nota text)
language plpgsql
stable
security definer
rows 1
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo text;
  t        public.ot_terminada_sin_etapas%rowtype;
begin
  if p_orden is null or not public.puede_ver_orden(p_orden) then
    return;
  end if;
  select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
   where o.id = p_orden
     and public.ot_como_se_lleva(o.tipo_trabajo::text, o.cotizacion_pdf_id, public.normalizar_codigo_interno(u.codigo_interno)) = 'POR_CODIGO';
  if v_codigo is null then
    return;
  end if;
  select * into t from public.ot_terminada_sin_etapas x where x.orden_id = p_orden and x.deshecha_en is null;
  return query
  select v_codigo, public.codigo_interno_tiene_etapas(v_codigo), coalesce(public.vehiculo_avance_del_codigo(v_codigo), 0),
         public.codigo_interno_lo_que_falta_cerrar(v_codigo),
         t.terminada_en, public.puesto_de(t.terminada_por), t.avance::integer, t.nota;
end;
$$;
comment on function public.ot_como_termina(uuid) is
  'Cómo termina la OT que se lleva por el código de su unidad: si el código tiene etapas, su avance, qué falta cerrar y con quién, y si no tiene etapas, cuándo y con qué nota la dio por terminada Administración. Sin fila en las demás OT. La ve quien ve la orden. Migración 20270101100000.';
revoke all on function public.ot_como_termina(uuid) from public, anon;
grant execute on function public.ot_como_termina(uuid) to authenticated;

-- Antes de darle su primera etapa a un código (Recursos Humanos, o el supervisor
-- que arma la de su área por confirmar): qué OT volvería a abrirse.
create or replace function public.ot_terminadas_sin_etapas_del_codigo(p_codigo text)
returns table (codigo_interno text, ot_numero text)
language plpgsql
stable
security definer
rows 10
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
begin
  if not (public.puede_ver_codigos_de_diseno() or public.tiene_permiso('rrhh.tiempos_entrega')) then
    raise exception 'No tienes permiso para ver las etapas de los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select public.normalizar_codigo_interno(u.codigo_interno), o.numero::text
    from public.ot_terminada_sin_etapas t
    join public.ordenes_trabajo o on o.id = t.orden_id
    join public.unidades u on u.id = o.unidad_id
   where t.deshecha_en is null
     and o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
     and (p_codigo is null or public.normalizar_codigo_interno(u.codigo_interno) = v_codigo)
     and not public.codigo_interno_tiene_etapas(public.normalizar_codigo_interno(u.codigo_interno))
   order by o.creado_en, o.id;
end;
$$;
comment on function public.ot_terminadas_sin_etapas_del_codigo(text) is
  'Las OT sin entregar que Administración dio por terminadas porque su código (null = todos) no tenía etapas: con la primera que reciba vuelven a abrirse, y la pantalla de quien la da lo dice antes. La ve quien ve las etapas o los tiempos de entrega. Migración 20270101100000.';
revoke all on function public.ot_terminadas_sin_etapas_del_codigo(text) from public, anon;
grant execute on function public.ot_terminadas_sin_etapas_del_codigo(text) to authenticated;

-- Al 100 % y sin terminar, alguien tiene que cerrar: se le dice, una vez. Antes el
-- 100 % bastaba, y nadie tenía la costumbre de cerrar su etapa.
create or replace function public.ot_avisar_lo_que_falta_cerrar(p_orden uuid, p_numero text, p_codigo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e        record;
  v_titulo text;
  v_falta  text;
begin
  for e in select x.id, x.nombre, x.area_id from public.codigo_etapas x
            where x.codigo_interno = p_codigo and x.padre_id is null and x.quitada_en is null
              and x.fin_real is null and x.area_id is not null
            order by x.orden loop
    v_titulo := left('Falta cerrar la etapa ' || e.nombre || ' de ' || p_codigo, 200);
    if not exists (select 1 from public.notificaciones n where n.origen_id = e.id and n.titulo = v_titulo) then
      perform public.avisar_area_de_la_etapa(e.area_id, p_codigo, v_titulo,
        'El código ya tiene el 100 % de su avance. La OT ' || p_numero || ' pasa a «Terminada» cuando tu área marque terminada su etapa.', e.id);
    end if;
  end loop;
  -- Sin etapas no hay áreas que la cierren: es de Administración.
  if not public.codigo_interno_tiene_etapas(p_codigo) then
    v_titulo := left('La OT ' || p_numero || ' no termina sola', 200);
    if not exists (select 1 from public.notificaciones n where n.origen_id = p_orden and n.titulo = v_titulo) then
      perform public.avisar_a_permiso('ordenes.editar', v_titulo,
        'El código ' || p_codigo || ' no tiene etapas y lo que el taller lleva reportado está al 100 %. Cuando la unidad esté lista, dala por terminada en la OT.',
        '/ordenes/' || p_orden, 'ordenes_trabajo', p_orden);
    end if;
    return;
  end if;
  v_falta := public.codigo_interno_lo_que_falta_cerrar(p_codigo);
  if v_falta is null or v_falta not like '%Recursos Humanos%' then
    return;
  end if;
  v_titulo := left('Falta una etapa en ' || p_codigo, 200);
  if not exists (select 1 from public.notificaciones n where n.origen_id = p_orden and n.titulo = v_titulo) then
    perform public.avisar_a_permiso('rrhh.tiempos_entrega_asignar', v_titulo,
      'El código ya tiene el 100 % de su avance y la OT ' || p_numero || ' no termina: ' || v_falta || '.',
      '/rrhh/tiempos-de-entrega/codigo?codigo=' || replace(replace(replace(p_codigo, '%', '%25'), '/', '%2F'), ' ', '+'),
      'ordenes_trabajo', p_orden);
  end if;
end;
$$;
comment on function public.ot_avisar_lo_que_falta_cerrar(uuid, text, text) is
  'Con el código al 100 % y la OT sin terminar, le dice una sola vez a quien le toca: al supervisor del área de cada etapa abierta, a Recursos Humanos si a Maestranza, Producción o Acabados le falta la suya, y a Administración si el código no tiene etapas. Interna: la llama ot_poner_al_dia_su_estado. Migración 20270101100000.';
revoke all on function public.ot_avisar_lo_que_falta_cerrar(uuid, text, text) from public, anon, authenticated;

create or replace function public.ot_lo_registrado(p_orden uuid)
 RETURNS TABLE(clase text, codigo text, avance numeric, empezo boolean, empezo_con text, empezo_el date, termino boolean, termino_con text, termino_el date, salio boolean, salio_con text, salio_el date, documento text)
 LANGUAGE plpgsql
 STABLE ROWS 1
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
declare
  o             record;
  v_hoy         constant date := (now() at time zone 'America/Lima')::date;
  v_clase       text;
  v_codigo      text;
  v_acotado     boolean := false;
  v_desde       timestamptz;
  v_dia         date;
  v_avance      numeric;
  v_hay         boolean;
  v_fecha       date;
  v_empezo_con  text;
  v_empezo_el   date;
  v_termino     boolean := false;
  v_termino_con text;
  v_termino_el  date;
  v_salio       boolean := false;
  v_salio_con   text;
  v_salio_el    date;
  v_salida      timestamptz;
  v_documento   text;
begin
  select t.id, t.numero, t.tipo_trabajo::text as tipo, t.cotizacion_pdf_id, t.creado_en,
         public.normalizar_codigo_interno(u.codigo_interno) as codigo_unidad,
         (select e.emitida_en from public.ot_emitidas_en_sistema e where e.orden_id = t.id order by e.emitida_en limit 1) as emitida_en
    into o
    from public.ordenes_trabajo t
    left join public.unidades u on u.id = t.unidad_id
   where t.id = p_orden;
  if not found then
    return;
  end if;

  v_clase := public.ot_como_se_lleva(o.tipo, o.cotizacion_pdf_id, o.codigo_unidad);
  if v_clase = 'POR_SU_OT' then
    v_codigo := public.normalizar_codigo_interno(public.codigo_de_la_ot(o.numero));
  elsif v_clase = 'POR_CODIGO' then
    v_codigo := o.codigo_unidad;
    -- ¿El código ya tuvo otra OT antes de esta? Entonces sus registros de
    -- antes son de aquel trabajo.
    v_acotado := exists (
      select 1 from public.ordenes_trabajo x
        join public.unidades ux on ux.id = x.unidad_id
       where x.id <> o.id and x.estado <> 'ANULADA'
         and x.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
         and (x.creado_en, x.id) < (o.creado_en, o.id)
         and public.normalizar_codigo_interno(ux.codigo_interno) = v_codigo);
    v_desde := coalesce(o.emitida_en, o.creado_en);
    v_dia := (v_desde at time zone 'America/Lima')::date;
  end if;

  -- EMPEZÓ. Se queda con el registro más antiguo.
  select min(x.el) into v_fecha from (
    select min(a.fecha) as el from public.ot_avances a where a.orden_id = p_orden
    union all
    select min((r.creado_en at time zone 'America/Lima')::date) from public.ot_etapa_reportes r where r.orden_id = p_orden
    union all
    select min(aa.fecha) from public.ot_actividad_avances aa where aa.orden_id = p_orden and aa.avance_pct > 0
  ) x;
  if v_fecha is not null then
    v_empezo_con := 'AVANCE_DE_LA_OT';
    v_empezo_el := v_fecha;
  end if;

  if v_codigo is not null then
    select min(r.fecha) into v_fecha
      from public.reportes_diarios r
     where r.anulado_en is null
       and (not v_acotado or r.creado_en >= v_desde)
       and public.normalizar_codigo_interno(r.codigo_interno) = v_codigo;
    if v_fecha is not null and (v_empezo_el is null or v_fecha < v_empezo_el) then
      v_empezo_con := 'REPORTE_DIARIO';
      v_empezo_el := v_fecha;
    end if;

    select min(coalesce(ce.inicio_real, ce.fin_real)) into v_fecha
      from public.codigo_etapas ce
     where ce.quitada_en is null
       and (ce.inicio_real is not null or ce.fin_real is not null)
       and (not v_acotado
            or ce.inicio_real >= v_dia or ce.fin_real >= v_dia
            or (ce.creado_en >= v_desde and ce.inicio_real is not null))
       and public.normalizar_codigo_interno(ce.codigo_interno) = v_codigo;
    if v_fecha is not null and (v_empezo_el is null or v_fecha < v_empezo_el) then
      v_empezo_con := 'ETAPA_DEL_CODIGO';
      v_empezo_el := v_fecha;
    end if;
  end if;

  select count(*) > 0, min((a.verificado_en at time zone 'America/Lima')::date) into v_hay, v_fecha
    from public.ot_accesorios a where a.orden_id = p_orden and a.verificado;
  if v_hay and (v_empezo_el is null or coalesce(v_fecha, v_hoy) < v_empezo_el) then
    v_empezo_con := 'ACCESORIO';
    v_empezo_el := coalesce(v_fecha, v_hoy);
  end if;

  select count(*) > 0, min((least(v.avance_1_en, v.avance_2_en) at time zone 'America/Lima')::date) into v_hay, v_fecha
    from public.ot_verificaciones v where v.orden_id = p_orden and (v.avance_1 or v.avance_2);
  if v_hay and (v_empezo_el is null or coalesce(v_fecha, v_hoy) < v_empezo_el) then
    v_empezo_con := 'VERIFICACION';
    v_empezo_el := coalesce(v_fecha, v_hoy);
  end if;

  -- TERMINÓ.
  if v_clase = 'POR_SU_OT' then
    select (g.terminada_en at time zone 'America/Lima')::date into v_fecha
      from public.ot_garantia_terminada g where g.orden_id = p_orden order by g.terminada_en limit 1;
    if found then
      v_termino := true;
      v_termino_con := 'TRABAJO_TERMINADO';
      v_termino_el := v_fecha;
    end if;
  elsif v_clase = 'POR_CODIGO' then
    -- El mismo cálculo de `avance_de_ordenes`.
    select public.avance_en_entero(k.de_planos + (100 - k.peso) / 100 * k.resto)
      into v_avance
      from public.codigo_interno_avance_calculado(v_codigo) k
     where k.codigo = v_codigo
     limit 1;
    v_avance := coalesce(v_avance, 0);
    -- Con el 100 % no basta: `codigo_interno_terminado_el` pide además que
    -- Maestranza, Producción y Acabados hayan cerrado su etapa, y da el día en
    -- que acabó.
    if v_empezo_con is not null and v_avance >= 100 then
      v_termino_el := public.codigo_interno_terminado_el(v_codigo);
      if v_termino_el is not null then
        v_termino := true;
        v_termino_con := 'AVANCE_COMPLETO';
      end if;
    end if;
    -- Sin etapas no hay áreas que la cierren: la da por terminada Administración.
    if not v_termino then
      v_termino_el := public.ot_terminada_por_administracion_el(p_orden, v_codigo);
      if v_termino_el is not null then
        v_termino := true;
        v_termino_con := 'TRABAJO_TERMINADO';
      end if;
    end if;
  else
    -- De sus etapas, no de la columna de la OT: pide al menos una etapa que
    -- cuente, todas terminadas y la cuenta en 100.
    v_avance := coalesce(public.ot_avance_de_sus_etapas(p_orden), 0);
    if v_avance >= 100
       and exists (select 1 from public.ot_etapas e
                    where e.orden_id = p_orden and e.estado <> 'OMITIDA')
       and not exists (select 1 from public.ot_etapas e
                        where e.orden_id = p_orden and e.estado not in ('TERMINADA', 'OMITIDA')) then
      v_termino := true;
      v_termino_con := 'AVANCE_COMPLETO';
      v_termino_el := least(v_hoy, coalesce(
        (select max((e.fecha_fin_real at time zone 'America/Lima')::date) from public.ot_etapas e where e.orden_id = p_orden),
        v_hoy));
    end if;
  end if;

  -- SALIÓ.
  select e.numero, e.fecha_entrega into v_documento, v_fecha
    from public.ot_entregas e where e.orden_id = p_orden order by e.creado_en limit 1;
  if found then
    v_salio := true;
    v_salio_con := 'ACTA';
    v_salio_el := v_fecha;
  else
    -- La salida del vehículo, con la misma lectura que ve la pantalla de la OT.
    v_salida := public.ot_cuando_salio_su_vehiculo(p_orden);
    if v_salida is not null then
      v_salio := true;
      v_salio_con := 'SALIDA_DEL_VEHICULO';
      v_salio_el := (v_salida at time zone 'America/Lima')::date;
    end if;
  end if;

  return query
  select v_clase, v_codigo, v_avance,
         v_empezo_con is not null, v_empezo_con, v_empezo_el,
         v_termino, v_termino_con, v_termino_el,
         v_salio, v_salio_con, v_salio_el,
         v_documento;
end;
$function$;
comment on function public.ot_lo_registrado(uuid) is
  'Los hechos de los que sale el estado de una OT, en una fila: si el taller empezó (y con qué registro), si terminó (su código, con codigo_interno_terminado_el; la OT de un código sin etapas, la garantía o el mantenimiento que Administración dio por terminados; o sus propias etapas) y si la unidad salió (el acta, o la salida del vehículo en su registro). Interna: la usa ot_poner_al_dia_su_estado.';

create or replace function public.ot_poner_al_dia_su_estado(p_orden uuid, p_regla text DEFAULT 'PERMISO_PARA_EL_ESTADO_DE_LA_OT'::text, p_sin_esperar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
declare
  o          public.ordenes_trabajo%rowtype;
  h          record;
  v_antes    public.estado_ot;
  v_ahora    constant timestamptz := now();
  -- Dónde está y adónde va: 1 aprobada o programada, 2 en proceso, 3 terminada, 4 entregada.
  v_rango    integer;
  v_meta     integer;
  v_paso     public.estado_ot;
  v_segun    text;
  v_detalle  text;
  v_inicio   timestamptz;
  v_fin      timestamptz;
  v_vueltas  integer := 0;
  -- Las frases de lo registrado, para la pantalla y el historial.
  t_empezo   text;
  t_termino  text;
  t_salio    text;
  -- La terminó Administración porque su código no tenía etapas.
  v_a_mano_de_administracion boolean;
  v_por_que_lo_deshizo       text;
begin
  if p_orden is null then
    return null;
  end if;
  -- En fila con quien esté cambiando la misma OT. La revisión de cada hora no
  -- espera: la OT que alguien tiene tomada la mira en la vuelta siguiente.
  -- El candado es el de un cambio que no toca la llave (`for no key update`):
  -- no detiene a quien registra una fila que apunta a esta OT (un reporte, un
  -- avance, un vehículo), que solo necesita que la OT siga existiendo.
  if p_sin_esperar then
    select * into o from public.ordenes_trabajo t where t.id = p_orden for no key update skip locked;
  else
    select * into o from public.ordenes_trabajo t where t.id = p_orden for no key update;
  end if;
  if not found or o.estado not in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'TERMINADA', 'ENTREGADA') then
    return null;
  end if;
  -- Reabierta para retrabajo: es de quien la reabrió hasta que la dé por terminada.
  if o.estado = 'EN_PROCESO' and o.estado_segun = 'REABIERTA' then
    return null;
  end if;
  -- Entregada con su acta, o a mano: de ahí ya no se mueve sola.
  if o.estado = 'ENTREGADA' and o.estado_segun is distinct from 'SALIDA_DEL_VEHICULO' then
    return null;
  end if;
  if not public.entre_areas_deja_seguir(p_regla, 'ORDEN_TRABAJO', o.id, 'OT ' || o.numero) then
    return null;
  end if;

  select * into h from public.ot_lo_registrado(o.id);
  if not found then
    return null;
  end if;
  v_antes := o.estado;
  v_a_mano_de_administracion := h.clase = 'POR_CODIGO'
    and (o.estado_segun is not distinct from 'TRABAJO_TERMINADO'
         -- El vehículo salió, su salida se anuló y ahora se deshace el término.
         or (o.estado_segun is not distinct from 'SALIDA_ANULADA'
             and exists (select 1 from public.ot_terminada_sin_etapas t where t.orden_id = o.id)));
  -- Lo que escribió al deshacerlo, para la línea del estado y el historial.
  select ': ' || rtrim(left(t.deshecha_motivo, 200), ' .') || case when char_length(t.deshecha_motivo) > 200 then '…' else '' end
    into v_por_que_lo_deshizo
    from public.ot_terminada_sin_etapas t
   where v_a_mano_de_administracion and t.orden_id = o.id and t.deshecha_en is not null
   order by t.deshecha_en desc limit 1;
  v_meta := case when h.salio then 4 when h.termino then 3 when h.empezo then 2 else 1 end;

  if h.empezo then
    t_empezo := case h.empezo_con
      when 'REPORTE_DIARIO'   then format('El taller registró su primer reporte diario del código %s el %s.', h.codigo, to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'ETAPA_DEL_CODIGO' then format('Empezó una etapa del código %s el %s.', h.codigo, to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'AVANCE_DE_LA_OT'  then format('El taller reportó su primer avance en la OT el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'ACCESORIO'        then format('Se dio el primer visto bueno a un accesorio de la ficha el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
      else                         format('El taller marcó su primer paso de la verificación el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
    end;
  end if;
  if h.termino then
    t_termino := case
      when h.clase = 'POR_SU_OT' and o.tipo_trabajo::text = 'GARANTIA'
        then format('Administración dio por terminada la garantía el %s.', to_char(h.termino_el, 'DD/MM/YYYY'))
      when h.clase = 'POR_SU_OT'
        then format('Administración dio por terminado el mantenimiento el %s.', to_char(h.termino_el, 'DD/MM/YYYY'))
      when h.clase = 'POR_CODIGO' and h.termino_con = 'TRABAJO_TERMINADO'
        then format('El código %s no tiene etapas: Administración dio por terminada la OT el %s.', h.codigo, to_char(h.termino_el, 'DD/MM/YYYY'))
      -- El día es el de la última etapa que se cerró o del último reporte, que
      -- no tiene que ser el día en que el avance llegó al 100 %.
      when h.clase = 'POR_CODIGO'
        then format('El código %s completó su avance y sus áreas cerraron sus etapas el %s.', h.codigo, to_char(h.termino_el, 'DD/MM/YYYY'))
      else format('El avance de la OT llegó al 100 %% y todas sus etapas están terminadas (%s).', to_char(h.termino_el, 'DD/MM/YYYY'))
    end;
  end if;
  if h.salio then
    t_salio := case h.salio_con
      when 'ACTA' then format('Acta de conformidad %s del %s.', h.documento, to_char(h.salio_el, 'DD/MM/YYYY'))
      else             format('El vehículo salió de la planta el %s.', to_char(h.salio_el, 'DD/MM/YYYY'))
    end;
  end if;

  -- Entregada por la salida del vehículo y ya con su acta: desde ahí la
  -- entrega la respalda el acta, que es el documento. No cambia el estado ni
  -- deja otra fila en el historial (el acta ya dejó la suya): solo de dónde
  -- sale. Y con el acta, la OT ya no se mueve sola.
  if o.estado = 'ENTREGADA' and h.salio and h.salio_con = 'ACTA' then
    perform set_config('metalwork.estado_por_lo_registrado', o.id::text, true);
    update public.ordenes_trabajo t
       set estado_segun = 'ACTA',
           estado_segun_detalle = left(t_salio, 300)
     where t.id = o.id;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
    -- Con el acta ya se puede facturar: el aviso que la OT entregada por la
    -- salida del vehículo no dio en su momento (ahí pidió el acta). La garantía
    -- y el mantenimiento no piden factura mientras la regla 7 esté quitada
    -- (`fn_ot_avisa_de_estado`).
    if o.tipo_trabajo::text not in ('GARANTIA', 'MANTENIMIENTO')
       or not exists (select 1 from public.reglas_entre_areas g
                       where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA') then
      perform public.notificar_a_permiso(
        'ordenes.editar',
        'Orden ' || o.numero || ' entregada: falta facturar',
        'La unidad ya salió y su acta de conformidad ya está registrada. Cuando esté la factura, márcala como facturada.',
        '/ordenes/' || o.id, 'ordenes_trabajo', o.id, public.usuario_actual());
    end if;
    return null;
  end if;

  loop
    v_vueltas := v_vueltas + 1;
    exit when v_vueltas > 4;
    v_rango := case o.estado when 'ENTREGADA' then 4 when 'TERMINADA' then 3 when 'EN_PROCESO' then 2 else 1 end;
    exit when v_rango = v_meta;

    v_inicio := o.fecha_inicio_real;
    v_fin := o.fecha_fin_real;

    if v_meta > v_rango then
      -- HACIA ADELANTE. La fecha real es la del registro, no la de este momento.
      if v_rango = 1 then
        if o.plan_etapas_manual
           and ((o.estado = 'APROBADA' and not exists (select 1 from public.ot_etapas e where e.orden_id = o.id))
                or exists (select 1 from public.ot_etapas e
                            where e.orden_id = o.id
                              and (e.fecha_inicio_programada is null or e.fecha_fin_programada is null)))
           and not public.entre_areas_deja_seguir('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'ORDEN_TRABAJO', o.id, 'OT ' || o.numero) then
          exit;
        end if;
        v_paso := 'EN_PROCESO';
        v_segun := 'PRIMER_REGISTRO';
        v_detalle := coalesce(t_empezo, t_termino, t_salio);
        v_inicio := coalesce(o.fecha_inicio_real,
                             least(v_ahora, coalesce((h.empezo_el + time '12:00') at time zone 'America/Lima', v_ahora)));
        -- La que recién inicia no tiene fin: uno que quedara de antes chocaría
        -- con la regla de las fechas (el fin no va antes del inicio).
        v_fin := null;
      elsif v_rango = 2 then
        v_paso := 'TERMINADA';
        v_segun := case when h.clase = 'POR_SU_OT' or h.termino_con is not distinct from 'TRABAJO_TERMINADO'
                        then 'TRABAJO_TERMINADO' else 'AVANCE_COMPLETO' end;
        v_detalle := coalesce(t_termino, t_salio);
        v_fin := least(v_ahora, coalesce((coalesce(h.termino_el, h.salio_el) + time '12:00') at time zone 'America/Lima', v_ahora));
        if v_inicio is not null and v_fin < v_inicio then
          v_fin := v_inicio;
        end if;
      else
        v_paso := 'ENTREGADA';
        v_segun := h.salio_con;
        v_detalle := t_salio;
      end if;
    else
      -- HACIA ATRÁS, solo lo que puso el sistema.
      exit when o.estado_segun is null or o.estado_segun in ('A_MANO', 'ACTA', 'REABIERTA');
      if v_rango = 4 then
        v_paso := 'TERMINADA';
        v_segun := 'SALIDA_ANULADA';
        v_detalle := 'La salida del vehículo ya no figura: se anuló su registro, o el vehículo volvió a entrar.';
      elsif v_rango = 3 then
        v_paso := 'EN_PROCESO';
        v_segun := 'AVANCE_INCOMPLETO';
        v_detalle := case h.clase
          when 'POR_SU_OT'  then 'El trabajo ya no figura como terminado.'
          when 'POR_CODIGO' then
            case when v_a_mano_de_administracion and public.codigo_interno_tiene_etapas(h.codigo)
                 then format('El código %s ya tiene etapas: ahora la OT termina cuando sus áreas las cierran.', h.codigo)
                 when v_a_mano_de_administracion
                 then 'Administración deshizo el término que le había dado a la OT' || coalesce(v_por_que_lo_deshizo, '') || '.'
                 when coalesce(h.avance, 0) >= 100
                 then format('El código %s ya no está terminado: %s.', h.codigo,
                             coalesce(public.codigo_interno_lo_que_falta_cerrar(h.codigo), 'no tiene etapas, y sin ellas la da por terminada Administración'))
                 else format('El avance del código %s ya no está completo: va en %s %%.', h.codigo, coalesce(h.avance, 0)) end
          else                   'El avance de la OT ya no está completo.'
        end;
        v_fin := null;
      else
        v_paso := 'APROBADA';
        v_segun := 'SIN_REGISTROS';
        v_detalle := case when v_a_mano_de_administracion and public.codigo_interno_tiene_etapas(h.codigo)
                          then format('El código %s ya tiene etapas: ahora la OT termina cuando sus áreas las cierran. El taller todavía no registra nada.', h.codigo)
                          when v_a_mano_de_administracion
                          then 'Administración deshizo el término de la OT' || coalesce(v_por_que_lo_deshizo, '') || '. El taller todavía no registra nada.'
                          else 'Ya no hay registros del taller: se anuló el que la había iniciado.' end;
        v_inicio := null;
        v_fin := null;
      end if;
    end if;

    perform set_config('metalwork.estado_por_lo_registrado', o.id::text, true);
    update public.ordenes_trabajo t
       set estado = v_paso,
           estado_segun = v_segun,
           estado_segun_detalle = left(v_detalle, 300),
           estado_desde = v_ahora,
           fecha_inicio_real = v_inicio,
           fecha_fin_real = v_fin
     where t.id = o.id
    returning t.* into o;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
  end loop;

  -- Al 100 % y sin terminar: a quien le falta cerrar se le dice, una vez.
  if h.clase = 'POR_CODIGO' and o.estado = 'EN_PROCESO' and not h.termino and coalesce(h.avance, 0) >= 100 then
    perform public.ot_avisar_lo_que_falta_cerrar(o.id, o.numero::text, h.codigo);
  end if;

  if o.estado is distinct from v_antes then
    -- Una fila más en el historial, con el porqué: la de siempre («Estado de la
    -- OT: … → …») lleva a quien registró, y sin esta se leería que la cambió él.
    perform public.ot_registrar_evento_interna(
      o.id, 'CAMBIO_ESTADO',
      -- La que terminó Administración deja aquí su nota y lo que iba reportado: si
      -- después lo deshace, la cabecera ya no los muestra y el historial sí.
      left('El estado salió de lo registrado. ' || coalesce(o.estado_segun_detalle, '')
           || coalesce((select format(' El taller llevaba reportado el %s %%.', t.avance::integer) || coalesce(' Nota: ' || t.nota, '')
                          from public.ot_terminada_sin_etapas t
                         where o.estado = 'TERMINADA' and o.estado_segun = 'TRABAJO_TERMINADO'
                           and h.clase = 'POR_CODIGO' and t.orden_id = o.id and t.deshecha_en is null), ''), 1000),
      jsonb_build_object('automatico', true, 'segun', o.estado_segun,
                         'estado_anterior', v_antes, 'estado_nuevo', o.estado));
    return o.estado::text;
  end if;
  return null;
end;
$function$;
comment on function public.ot_poner_al_dia_su_estado(uuid, text, boolean) is
  'Pone el estado de una OT al día con lo registrado (ot_lo_registrado): el primer registro del taller la inicia, Maestranza, Producción y Acabados la terminan al cerrar su etapa (o Administración, si el código no tiene etapas), el acta o la salida del vehículo la entregan; y de vuelta si el registro se anula, solo cuando el estado lo había puesto el sistema. Actúa si la regla entre áreas lo deja (la 7; al registrar el acta, la 33). Interna: la llaman los disparadores de los registros y la revisión de cada hora.';

create or replace function public.revisar_tramites(p_hoy date DEFAULT NULL::date)
 RETURNS TABLE(tipo text, avisos integer, cuentas integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
declare
  v_hoy constant date := coalesce(p_hoy, (now() at time zone 'America/Lima')::date);
  r record;
  v_dia integer;
  v_cuentas integer;
  v_titulo text;
  v_cuerpo text;
  v_nuevo uuid;
  v_por_vencer integer := 0;  v_c_por_vencer integer := 0;
  v_vencidos integer := 0;    v_c_vencidos integer := 0;
  v_renovados integer := 0;   v_c_renovados integer := 0;
  v_de_la_ot integer := 0;    v_c_de_la_ot integer := 0;
  v_ot record;
  v_hay_tramitador boolean;
begin
  -- Dos corridas a la vez (la de pg_cron y una a mano) no se duplican: la
  -- segunda espera a la primera y ya encuentra todo anotado.
  perform pg_advisory_xact_lock(hashtext('revisar_tramites'));

  insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision, avisados)
  values (null, 'REVISION', null, null, v_hoy, 0)
  on conflict (dia_revision) where tipo = 'REVISION' do update set actualizado_en = now();

  -- Solo en día laborable: lo que cae el domingo o el feriado sale el día siguiente.
  if not public.es_laborable(v_hoy) then
    return query values ('POR_VENCER', 0, 0), ('VENCIDO', 0, 0), ('RENOVACION', 0, 0), ('DE_LA_OT', 0, 0);
    return;
  end if;

  -- Sin ningún Tramitador activo ese día (quien atiende el aviso), nada se
  -- anota ni se abre: si se anotara, no le llegaría nunca, sin que nada lo
  -- dijera. Sale en la primera revisión en que haya a quién.
  select exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                  where u.activo and rp.permiso_codigo = 'tramites.gestionar')
    into v_hay_tramitador;
  if not v_hay_tramitador then
    return query values ('POR_VENCER', 0, 0), ('VENCIDO', 0, 0), ('RENOVACION', 0, 0), ('DE_LA_OT', 0, 0);
    return;
  end if;

  -- La OT cuyo código terminó de verdad (sus áreas cerraron sus etapas): sus
  -- trámites. La misma regla, y el mismo día, con que la OT pasa a «Terminada».
  for v_ot in
    select o.id, least(v_hoy, t.el) as termino
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
      cross join lateral (select public.codigo_interno_terminado_el(u.codigo_interno::text) as el) t
     where o.tipo_trabajo::text = 'FABRICACION'
       and o.estado::text not in ('BORRADOR', 'ANULADA')
       and nullif(btrim(coalesce(u.codigo_interno::text, '')), '') is not null
       and not exists (select 1 from public.tramites x where x.orden_id = o.id and x.origen = 'OT')
       and not exists (select 1 from public.pruebas_filas f where f.tabla = 'ordenes_trabajo' and f.fila_id = o.id)
       and t.el is not null
     order by o.numero
  loop
    if public.ot_abrir_sus_tramites(v_ot.id, v_ot.termino) > 0 then
      v_de_la_ot := v_de_la_ot + 1;
      v_c_de_la_ot := v_c_de_la_ot + (select count(*)::integer from public.notificaciones n
                                        join public.tramites t on t.id = n.origen_id
                                       where n.origen_tabla = 'tramites' and t.orden_id = v_ot.id and t.origen = 'OT');
    end if;
  end loop;

  for r in
    select t.id, t.numero, x.que, x.fecha, x.fecha - v_hoy as d, tt.dias_aviso, tt.activo, x.renovacion_anulada
      from public.tramites t
      join public.tramite_tipos tt on tt.id = t.tipo_id
      cross join lateral (
        select 'LIMITE'::text as que, t.fecha_limite as fecha, false as renovacion_anulada
         where t.estado in ('POR_INICIAR', 'EN_TRAMITE', 'OBSERVADO') and t.fecha_limite is not null
        union all
        select 'VIGENCIA', t.vigente_hasta, exists (select 1 from public.tramites n where n.renueva_a = t.id)
         where t.estado = 'CONCLUIDO' and t.se_renueva and t.vigente_hasta is not null
           -- El documento de antes que se carga ya vencido es historia: no se renueva solo.
           and t.vigente_hasta >= (t.concluido_en at time zone 'America/Lima')::date
           -- Ya tiene su renovación en pie (o concluida): avisa ella.
           and not exists (select 1 from public.tramites n where n.renueva_a = t.id and n.estado <> 'ANULADO')
           -- O el Tramitador ya registró a mano el que lo renueva: otro del mismo
           -- tipo y de la misma unidad, después de concluirlo. En lo de la
           -- empresa no se adivina (dos SOAT de dos camionetas son del mismo
           -- tipo): ahí se usa «Renovar ahora».
           and not (t.unidad_id is not null
                    and exists (select 1 from public.tramites n
                                 where n.tipo_id = t.tipo_id and n.unidad_id = t.unidad_id
                                   and n.id <> t.id and n.estado <> 'ANULADO' and n.creado_en >= t.concluido_en))
      ) x
     where not (t.anulacion_pedida_en is not null and t.anulacion_rechazada_en is null)
       -- Lo de un lote de prueba no avisa a nadie ni deja filas que impidan limpiarlo.
       and not exists (select 1 from public.pruebas_filas f where f.tabla = 'tramites' and f.fila_id = t.id)
     -- Lo más lejano primero: la campana muestra lo último arriba, y así lo
     -- vencido queda a la vista aunque la corrida sea larga.
     order by x.fecha desc, t.numero desc
  loop
    if r.que = 'VIGENCIA' and (r.renovacion_anulada or not r.activo) then
      -- No se abre sola: su renovación se anuló o el tipo ya no se usa. Al
      -- vencer el documento, un aviso, una vez, al Tramitador y a Gerencia.
      continue when r.d >= 0;
      insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision)
      values (r.id, 'VIGENCIA_VENCIDA', r.fecha, null, v_hoy)
      on conflict do nothing;
      continue when not found;
      v_titulo := 'Venció el documento del ' || r.numero;
      v_cuerpo := public.tramite_en_texto(r.id) || '. Valía hasta el ' || to_char(r.fecha, 'DD/MM/YYYY')
                  || case when r.renovacion_anulada
                          then '. Su renovación se anuló: si hace falta, ábrela con «Renovar ahora».'
                          else '. Su tipo ya no se usa: no se abre su renovación.' end;
      v_cuentas := public.avisar_tramite(r.id, v_titulo, v_cuerpo, true);
      update public.tramite_avisos set avisados = v_cuentas
       where tramite_id = r.id and tipo = 'VIGENCIA_VENCIDA' and fecha = r.fecha and dias is null;
      v_vencidos := v_vencidos + 1; v_c_vencidos := v_c_vencidos + v_cuentas;
      continue;
    end if;
    if r.que = 'VIGENCIA' then
      -- Se abre al llegar el primer día de aviso de su tipo, o ya vencido si la
      -- revisión no lo alcanzó antes.
      continue when r.d > (select max(a) from unnest(r.dias_aviso) a);
      v_nuevo := public.tramite_abrir_renovacion(r.id, gen_random_uuid(), null);
      continue when v_nuevo is null;
      select count(*)::integer into v_cuentas from public.notificaciones n
       where n.origen_tabla = 'tramites' and n.origen_id = v_nuevo;
      select min(a) into v_dia from unnest(r.dias_aviso) a where a >= r.d;
      insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision, avisados)
      values (r.id, 'RENOVACION', r.fecha, case when r.d >= 0 then v_dia end, v_hoy, v_cuentas)
      on conflict do nothing;
      -- El aviso de apertura ya dijo cuánto falta: la renovación no lo repite.
      if r.d >= 0 then
        insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision, avisados)
        values (v_nuevo, 'POR_VENCER', r.fecha, v_dia, v_hoy, 0)
        on conflict do nothing;
      end if;
      v_renovados := v_renovados + 1; v_c_renovados := v_c_renovados + v_cuentas;
      continue;
    end if;

    if r.d < 0 then
      -- Venció: una vez, al Tramitador y a Gerencia.
      insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision)
      values (r.id, 'VENCIDO', r.fecha, null, v_hoy)
      on conflict do nothing;
      continue when not found;
      v_titulo := 'Venció el trámite ' || r.numero;
      v_cuerpo := public.tramite_en_texto(r.id) || '. Su fecha límite era el ' || to_char(r.fecha, 'DD/MM/YYYY') || '.';
      v_cuentas := public.avisar_tramite(r.id, v_titulo, v_cuerpo, true);
      update public.tramite_avisos set avisados = v_cuentas
       where tramite_id = r.id and tipo = 'VENCIDO' and fecha = r.fecha and dias is null;
      v_vencidos := v_vencidos + 1; v_c_vencidos := v_c_vencidos + v_cuentas;
      continue;
    end if;

    -- Por vencer: el menor día de aviso que ya se cumplió.
    select min(a) into v_dia from unnest(r.dias_aviso) a where a >= r.d;
    continue when v_dia is null;
    -- Si los días del tipo cambiaron a medio camino, no se manda un día de aviso
    -- mayor que uno que ya salió para esta misma fecha: sería casi repetido.
    continue when exists (select 1 from public.tramite_avisos a
                           where a.tramite_id = r.id and a.fecha = r.fecha and a.dias <= v_dia and a.tipo = 'POR_VENCER');
    insert into public.tramite_avisos (tramite_id, tipo, fecha, dias, dia_revision)
    values (r.id, 'POR_VENCER', r.fecha, v_dia, v_hoy)
    on conflict do nothing;
    continue when not found;
    v_titulo := 'Por vencer: ' || r.numero || ' · '
                || case r.d when 0 then 'vence hoy' when 1 then 'vence mañana' else 'vence en ' || r.d || ' días' end;
    v_cuerpo := public.tramite_en_texto(r.id) || '. Su fecha límite es el ' || to_char(r.fecha, 'DD/MM/YYYY') || '.';
    v_cuentas := public.avisar_tramite(r.id, v_titulo, v_cuerpo, false);
    update public.tramite_avisos set avisados = v_cuentas
     where tramite_id = r.id and tipo = 'POR_VENCER' and fecha = r.fecha and dias = v_dia;
    v_por_vencer := v_por_vencer + 1; v_c_por_vencer := v_c_por_vencer + v_cuentas;
  end loop;

  return query values
    ('POR_VENCER', v_por_vencer, v_c_por_vencer),
    ('VENCIDO', v_vencidos, v_c_vencidos),
    ('RENOVACION', v_renovados, v_c_renovados),
    ('DE_LA_OT', v_de_la_ot, v_c_de_la_ot);
end;
$function$;
comment on function public.revisar_tramites(date) is
  'La revisión diaria de los trámites (7:00 a. m. de Lima, día laborable): por la fecha límite de los que se llevan avisa al Tramitador al cumplirse cada día de aviso de su tipo, y al pasar la fecha límite avisa una vez al Tramitador y a Gerencia. El concluido que se renueva abre su renovación al llegar el primer día de aviso de su tipo, y desde ahí avisa la renovación; si la renovación se anuló o su tipo ya no se usa, avisa una vez, al Tramitador y a Gerencia, cuando vence su documento. La OT de fabricación cuyo código interno terminó (codigo_interno_terminado_el, la misma regla que pasa la OT a «Terminada») abre sus trámites (ot_abrir_sus_tramites). No repite: anota cada aviso, cada renovación y cada corrida en tramite_avisos. La corre pg_cron; cerrada a la gente.';

create or replace function public.unidades_del_cliente_con_su_entrega(p_cliente uuid)
 RETURNS TABLE(unidad_id uuid, ot_numero text, estado text, fecha_entrega date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('clientes.ver')) then
    raise exception 'No tienes permiso para ver los clientes.' using errcode = 'insufficient_privilege';
  end if;
  -- La OT, su estado y su fecha son de quien ve las órdenes o las cotizaciones:
  -- un puesto que solo ve clientes (Supervisión General, sin `ordenes.ver` desde
  -- la 20261016120000) recibe la ficha sin ellos, sin error.
  if p_cliente is null
     or not (public.es_admin() or public.tiene_permiso('ordenes.ver') or public.tiene_permiso('cotizaciones.ver_pdf_comercial')) then
    return;
  end if;

  return query
  with ot as (
    -- La OT vigente más reciente de cada unidad del cliente.
    select distinct on (o.unidad_id)
           o.id, o.unidad_id, o.numero::text as numero, o.estado::text as estado, o.fecha_entrega_comprometida,
           case when o.cotizacion_pdf_id is not null and upper(btrim(u.codigo_interno)) <> 'PLANTA'
                then nullif(btrim(u.codigo_interno), '') end as codigo,
           o.avance_porcentaje, o.creado_en
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where u.cliente_id = p_cliente
       and o.estado <> 'ANULADA'
       and (o.estado <> 'BORRADOR' or o.abierta_en_taller)
     order by o.unidad_id, o.creado_en desc, o.id
  ),
  avance as materialized (
    -- El mismo cálculo de `avance_de_ordenes` para la OT de una cotización, una vez
    -- por código (`materialized`: si no, se repite por cada unidad del join).
    select c.codigo, public.avance_en_entero(k.de_planos + (100 - k.peso) / 100 * k.resto) as avance
      from (select distinct codigo from ot where codigo is not null) c
      cross join lateral public.codigo_interno_avance_calculado(c.codigo) k
     where k.codigo = c.codigo
  )
  select ot.unidad_id, ot.numero,
         case
           when ot.estado in ('ENTREGADA', 'FACTURADA')
                or exists (select 1 from public.ot_entregas e where e.orden_id = ot.id)
                or (select r.salida_en is not null and not r.sale_al_arenado
                      from public.registro_vehiculos r
                     where r.anulado_en is null
                       and (r.orden_id = ot.id or (r.orden_id is null and r.unidad_id = ot.unidad_id
                                                    and coalesce(r.salida_en, 'infinity') >= ot.creado_en))
                     order by r.ingreso_en desc
                     limit 1) then 'ENTREGADA'
           -- La de un código, con la misma regla que la pasa a «Terminada».
           when ot.estado = 'TERMINADA'
                or (ot.codigo is null and ot.avance_porcentaje >= 100)
                or (a.avance >= 100 and public.codigo_interno_terminado_el(ot.codigo) is not null) then 'TERMINADA'
           when ot.estado = 'PAUSADA' then 'PAUSADA'
           when ot.estado in ('EN_PROCESO', 'CONTROL_CALIDAD')
                or coalesce(a.avance, case when ot.codigo is null then ot.avance_porcentaje end, 0) > 0 then 'EN_FABRICACION'
           when ot.estado = 'BORRADOR' then 'POR_APROBAR'
           else 'APROBADA'
         end,
         ot.fecha_entrega_comprometida
    from ot
    left join avance a on a.codigo = ot.codigo;
end;
$function$;

-- 3. La salida del vehículo ---------------------------------------------------------------------------
create or replace function public.vehiculo_que_sale_por_su_ot(p_orden uuid, p_unidad uuid, p_codigo text)
returns table (ot_numero text, ot_estado text)
language plpgsql
stable
rows 1
set search_path to 'public'
as $$
declare
  a public.ordenes_trabajo%rowtype;
  b public.ordenes_trabajo%rowtype;
begin
  select * into a from public.ordenes_trabajo o where o.id = p_orden;
  if not found or a.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then
    return;
  end if;
  if a.estado = 'ANULADA' then
    -- Gerencia la anuló con el vehículo adentro. Si su unidad tiene otra por
    -- terminar, el vehículo la espera a ella.
    select * into b from public.ordenes_trabajo x
     where x.unidad_id = coalesce(p_unidad, a.unidad_id) and x.id <> a.id
       and x.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
       and x.estado not in ('ANULADA', 'ENTREGADA', 'FACTURADA')
     order by x.creado_en desc, x.id desc
     limit 1;
    if not found then
      return query select a.numero::text, 'ANULADA'::text;
      return;
    end if;
    a := b;
  end if;
  -- La que se reabrió para un retrabajo vuelve a esperar.
  if a.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA')
     and public.ot_terminada_por_administracion_el(a.id, p_codigo) is not null then
    return query select a.numero::text, 'TERMINADA'::text;
  end if;
end;
$$;
comment on function public.vehiculo_que_sale_por_su_ot(uuid, uuid, text) is
  'El vehículo de fabricación que no espera el avance de su código sino a su OT, con el número y el estado de esa OT: ANULADA si Gerencia la anuló y su unidad no tiene otra por terminar, o TERMINADA si Administración la dio por terminada porque el código no tiene etapas. Sin fila, espera el avance. Sale igual con el visto de Tesorería. Interna: la usan lo que falta para salir y el estado de la salida. Migración 20270101100000.';
revoke all on function public.vehiculo_que_sale_por_su_ot(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.vehiculo_lo_que_falta_para_salir(p_registro uuid, p_con_tesoreria boolean)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_reg     public.registro_vehiculos%rowtype;
  v_orden   public.ordenes_trabajo%rowtype;
  v_avance  integer;
  v_cerrar  text;
  v_ultima  text;
begin
  select * into v_reg from public.registro_vehiculos where id = p_registro;
  -- Regla 14: sin su OT no se sabe qué trabajo debe terminar. Sale cuando
  -- Administración la enlace, como los demás.
  if found and v_reg.ot_por_enlazar then
    return 'El vehículo entró con la OT por enlazar: Administración la enlaza con su OT, y después sale con su trabajo terminado y el visto de Tesorería.';
  end if;
  if not found or not public.vehiculo_motivo_exige_codigo(v_reg.motivo) or v_reg.codigo_interno is null then
    return null;
  end if;
  select * into v_orden from public.ordenes_trabajo where id = v_reg.orden_id;
  if v_orden.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then
    -- Anulada con el vehículo adentro (Gerencia la rechazó): ya no hay
    -- trabajo que terminar, y esperarlo lo dejaría en la planta para siempre.
    -- Sale como los demás, con el visto de Tesorería, que ve si hay algo que
    -- cobrar.
    if v_orden.estado = 'ANULADA' then
      null;
    elsif v_orden.estado = 'BORRADOR' then
      return case v_orden.tipo_trabajo
        when 'GARANTIA' then format('La OT de garantía %s espera la aprobación de Gerencia; después, Administración la da por terminada cuando el taller avise.', v_orden.numero)
        else format('La OT de mantenimiento %s espera la aprobación de Gerencia; después, Administración da por terminado el mantenimiento cuando el taller avise.', v_orden.numero) end;
    elsif not public.orden_garantia_terminada(v_orden.id) then
      return case v_orden.tipo_trabajo
        when 'GARANTIA' then format('Administración todavía no da por terminada la garantía de la OT %s: la salida se habilita cuando la marque.', v_orden.numero)
        else format('Administración todavía no da por terminado el mantenimiento de la OT %s: la salida se habilita cuando lo marque.', v_orden.numero) end;
    end if;
  elsif exists (select 1 from public.vehiculo_que_sale_por_su_ot(v_reg.orden_id, v_reg.unidad_id, v_reg.codigo_interno)) then
    -- Gerencia anuló la OT con el vehículo adentro y su unidad no tiene otra, o
    -- Administración la dio por terminada porque su código no tiene etapas: no
    -- hay avance que esperar. Sale con el visto de Tesorería.
    null;
  else
    v_avance := public.vehiculo_avance_del_codigo(v_reg.codigo_interno);
    if v_avance < 100 then
      -- Con etapas espera además que sus áreas las cierren. Sin ellas sale también
      -- cuando Administración da por terminada su OT, si es de las que ella termina.
      return format('El código %s va en %s %%: la salida se habilita con el 100 %% del avance%s.', v_reg.codigo_interno, v_avance,
                    case when public.codigo_interno_tiene_etapas(v_reg.codigo_interno) then ' y las etapas de sus áreas cerradas'
                         when public.ot_como_se_lleva(v_orden.tipo_trabajo::text, v_orden.cotizacion_pdf_id, v_reg.codigo_interno) = 'POR_CODIGO'
                              -- La que ya se terminó a mano, o con el candado del estado puesto, no la termina con ese botón.
                              and v_orden.estado not in ('TERMINADA', 'ENTREGADA', 'FACTURADA')
                              and not exists (select 1 from public.reglas_entre_areas g where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'FRENA')
                         then ', o cuando Administración dé por terminada su OT' else '' end);
    end if;
    -- Con planos que suman el 100 %, la etapa de Acabados no cuenta en el
    -- avance: se mira aparte que las áreas hayan cerrado las suyas. El código
    -- que no tiene ninguna etapa sale con el 100 % de lo reportado, como
    -- siempre: pedirle un plan lo encerraría en la planta.
    v_cerrar := public.codigo_interno_lo_que_falta_cerrar(v_reg.codigo_interno);
    if v_cerrar is not null then
      return format('El código %s ya tiene el 100 %% del avance, pero %s: con eso se habilita la salida.', v_reg.codigo_interno, v_cerrar);
    end if;
  end if;
  if p_con_tesoreria then
    select r.estado into v_ultima from public.registro_vehiculo_revisiones r
     where r.registro_id = p_registro order by r.creado_en desc limit 1;
    if v_ultima is null then
      return 'Falta la aprobación de Tesorería: pídele la revisión de la salida.';
    elsif v_ultima = 'PENDIENTE' then
      return 'Falta la aprobación de Tesorería: tu pedido de revisión está esperando su respuesta.';
    elsif v_ultima = 'OBSERVADA' then
      return 'Tesorería observó la salida: atiende su observación y vuelve a pedirle la revisión.';
    end if;
  end if;
  return null;
end;
$function$;

create or replace function public.vehiculos_estado_de_salida(p_registros uuid[])
 RETURNS TABLE(registro_id uuid, exige boolean, avance integer, tesoreria text, falta_para_pedir text, falta_para_salir text, garantia_ot text, garantia_estado text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
-- vehiculo-y-averia-sin-esperar-2026-12-19
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('vehiculos.ver') or public.tiene_permiso('vehiculos.registrar')) then
    raise exception 'No tiene permiso para consultar los vehículos.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(p_registros, 1), 0) > 500 then
    raise exception 'Se consultan hasta 500 ingresos a la vez.' using errcode = 'check_violation';
  end if;
  return query
  select v.id,
         (public.vehiculo_motivo_exige_codigo(v.motivo) and v.codigo_interno is not null) or v.ot_por_enlazar,
         case when public.vehiculo_motivo_exige_codigo(v.motivo) and v.codigo_interno is not null
                   and (o.tipo_trabajo is null or o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO'))
                   and s.ot_numero is null
              then public.vehiculo_avance_del_codigo(v.codigo_interno) end,
         (select r.estado from public.registro_vehiculo_revisiones r where r.registro_id = v.id order by r.creado_en desc limit 1),
         public.vehiculo_lo_que_falta_para_salir(v.id, false),
         public.vehiculo_lo_que_falta_para_salir(v.id, true),
         case when o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then o.numero::text else s.ot_numero end,
         case when o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then
           case when o.estado = 'ANULADA' then 'ANULADA'
                when public.orden_garantia_terminada(o.id) then 'TERMINADA' else o.estado::text end
           else s.ot_estado end
    from public.registro_vehiculos v
    left join public.ordenes_trabajo o on o.id = v.orden_id
    -- La que sale por su OT y no por el avance: la anulada, o la que terminó Administración.
    left join lateral public.vehiculo_que_sale_por_su_ot(v.orden_id, v.unidad_id, v.codigo_interno) s
           on public.vehiculo_motivo_exige_codigo(v.motivo) and v.codigo_interno is not null
   where v.id = any (p_registros) and v.salida_en is null and v.anulado_en is null;
end;
$function$;
comment on function public.solicitar_revision_salida(uuid, uuid, text) is
  'Requerimientos (vehiculos.registrar) le pide a Tesorería revisar la salida de un vehículo que sigue en la planta, con la ficha de salida cerrada y escaneada y, si es trabajo del taller, sin nada que le falte por `vehiculo_lo_que_falta_para_salir`: el avance y las etapas de su código, o su OT terminada o anulada. Avisa a Tesorería.';
comment on function public.vehiculo_motivo_exige_codigo(text) is
  'Si el motivo del ingreso es trabajo del taller: entra con código interno y OT, y sale con lo que pide `vehiculo_lo_que_falta_para_salir` y la revisión de Tesorería atendida. La cochera y «otro», no.';
comment on function public.vehiculos_estado_de_salida(uuid[]) is
  'Para cada ingreso en la planta: si es trabajo del taller, el avance de su código; o, si la salida no espera el avance sino a su OT, el número de esa OT y su estado (garantia_ot y garantia_estado: la de garantía o de mantenimiento, la que Gerencia anuló sin otra que la reemplace, y la que Administración dio por terminada porque el código no tiene etapas), la última respuesta de Tesorería y lo que le falta para pedir la revisión y para salir (null si nada). Exige vehiculos.ver o vehiculos.registrar.';

-- Lo que Tesorería mira para dar el visto sale de la OT vigente del código, y la
-- anulada no lo es: le decía «no tiene cotización aprobada» de una venta con
-- facturas y cobros, justo en la salida que solo ella decide.
create or replace function public.salidas_por_revisar_de_ot_anulada()
returns table (revision_id uuid, ot_numero text, cotizacion_id uuid, numero_de_unidad integer)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  perform public.exigir_permiso('tesoreria.liberar');
  return query
  select r.id, o.numero::text, o.cotizacion_pdf_id, coalesce(o.numero_de_unidad, 1)::integer
    from public.registro_vehiculo_revisiones r
    join public.registro_vehiculos v on v.id = r.registro_id
    join public.ordenes_trabajo o on o.id = v.orden_id
   where r.estado = 'PENDIENTE' and o.estado = 'ANULADA'
     -- Si otra OT de la unidad la reemplaza, el código ya dice cuál es su venta.
     and (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO')
          or exists (select 1 from public.vehiculo_que_sale_por_su_ot(v.orden_id, v.unidad_id, v.codigo_interno) s where s.ot_estado = 'ANULADA'));
end;
$$;
comment on function public.salidas_por_revisar_de_ot_anulada() is
  'De las salidas que esperan a Tesorería, las de un vehículo cuya OT se anuló sin otra que la reemplace: el número de esa OT, y la cotización y la unidad de las que sale lo facturado y cobrado, porque el código ya no tiene OT vigente que lo diga. Exige tesoreria.liberar. Migración 20270101100000.';
revoke all on function public.salidas_por_revisar_de_ot_anulada() from public, anon;
grant execute on function public.salidas_por_revisar_de_ot_anulada() to authenticated;

-- 4. La OT que reemplaza a una anulada se entera de la salida de su vehículo ---------------------------
create or replace function public.ot_cuando_salio_su_vehiculo(p_orden uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
-- termino-de-la-ot-2026-12-23
declare
  v_ultimo timestamptz;
  v_salida timestamptz;
begin
  select r.ingreso_en, case when r.salida_en is not null and not r.sale_al_arenado then r.salida_en end
    into v_ultimo, v_salida
    from public.registro_vehiculos r
   where r.anulado_en is null and r.orden_id = p_orden
   order by r.ingreso_en desc
   limit 1;
  if v_salida is not null then
    return v_salida;
  end if;
  -- El vehículo que entró con una OT que después se anuló, y que salió con la
  -- que la reemplazó. El ingreso queda atado a la anulada (no se cambia: es lo
  -- que pasó), así que la salida es de la OT vigente de esa unidad en ese
  -- momento: la más nueva sin anular, la misma que toma el ingreso.
  select case when r.salida_en is not null and not r.sale_al_arenado then r.salida_en end
    into v_salida
    from public.ordenes_trabajo o
    join public.ordenes_trabajo a on a.unidad_id = o.unidad_id and a.id <> o.id
                                 and a.estado = 'ANULADA' and a.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
    join public.registro_vehiculos r on r.orden_id = a.id and r.anulado_en is null
   where o.id = p_orden
     and o.estado <> 'ANULADA' and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
     and (v_ultimo is null or r.ingreso_en > v_ultimo)
     and o.creado_en <= coalesce(r.salida_en, 'infinity')
     -- El trabajo que ya se había entregado cuando ese vehículo entró no lo
     -- entrega él, aunque nadie haya registrado con qué vehículo salió.
     and not exists (select 1 from public.ot_entregas e
                      where e.orden_id = o.id and e.fecha_entrega < (r.ingreso_en at time zone 'America/Lima')::date)
     and not (o.estado in ('ENTREGADA', 'FACTURADA') and coalesce(o.estado_desde < r.ingreso_en, false))
     and not exists (select 1 from public.ordenes_trabajo n
                      where n.unidad_id = o.unidad_id and n.id <> o.id
                        and n.estado <> 'ANULADA' and n.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
                        and (n.creado_en, n.id) > (o.creado_en, o.id)
                        and n.creado_en <= coalesce(r.salida_en, 'infinity'))
   order by r.ingreso_en desc
   limit 1;
  return v_salida;
end;
$function$;
comment on function public.ot_cuando_salio_su_vehiculo(uuid) is
  'Cuándo salió de la planta el vehículo de una OT según su registro de ingreso y salida (el último vigente; la salida al arenado no cuenta), o null. Si el vehículo entró con una OT que después se anuló, su salida cuenta para la OT vigente de la unidad en ese momento. Interna: la usan ot_lo_registrado y ot_salida_del_vehiculo.';

-- El disparador de siempre anota la OT del ingreso, que es la anulada y ya no se
-- mueve. Este, aparte, anota las otras de esa unidad: sin él la OT que la
-- reemplazó pasaría a «Entregada» recién en la revisión de cada hora.
create or replace function public.fn_vehiculo_de_ot_anulada_por_poner_al_dia()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ingreso uuid := case when tg_op = 'DELETE' then old.orden_id else new.orden_id end;
  v_otra    uuid;
begin
  for v_otra in
    select o.id
      from public.ordenes_trabajo a
      join public.ordenes_trabajo o on o.unidad_id = a.unidad_id and o.id <> a.id
     where a.id = v_ingreso and a.estado = 'ANULADA' and a.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
       and o.estado <> 'ANULADA' and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
     order by o.creado_en, o.id
  loop
    perform public.ot_anotar_para_poner_al_dia('O:' || v_otra);
  end loop;
  return null;
end;
$$;
comment on function public.fn_vehiculo_de_ot_anulada_por_poner_al_dia() is
  'Al registrar, corregir o anular la salida de un vehículo que entró con una OT anulada, anota las otras OT de su unidad para ponerlas al día al cerrar la transacción. Migración 20270101100000.';
revoke all on function public.fn_vehiculo_de_ot_anulada_por_poner_al_dia() from public, anon, authenticated;

create or replace trigger trg_registro_vehiculos_anota_la_que_reemplaza
  after insert or update or delete on public.registro_vehiculos
  for each row execute function public.fn_vehiculo_de_ot_anulada_por_poner_al_dia();
