-- =============================================================================
-- LO QUE FALTA PARA CERRAR EL COSTEO, A LA VISTA ANTES DE INTENTARLO
-- (entrega 6C del plan «áreas conectadas pero independientes», aprobado por DKS
-- con las recomendaciones el 2026-12-16; decisión 1)
-- -----------------------------------------------------------------------------
-- La regla 38 de «Entre áreas», `COSTEO_COMPLETO_PARA_CERRAR`, sigue en «Frena»:
-- cerrar el costeo congela el costo y el margen de la unidad, y eso es plata.
-- Lo que cambia es cuándo se sabe qué falta. Hasta hoy Gerencia lo leía recién
-- al intentar cerrar, en un solo renglón: «El costeo de … todavía no está
-- completo: falta …». Ahora cada unidad con su OT terminada o entregada muestra
-- en «Entre áreas» lo que todavía falta, a nombre del área que lo debe:
-- Logística valoriza las salidas sin precio, Recursos Humanos pone el costo de
-- las horas, los pagos de la oficina y la planilla de taller, Contabilidad el
-- tipo de cambio, Administración el IGV de la venta.
--
-- Una sola función dice qué falta (`costeo_lo_que_falta_calculado`): la usa el
-- cierre para frenar, con el mismo mensaje de siempre, y la lee el tablero.
-- Así no pueden decir cosas distintas. «Que termine el mes» no es de ningún
-- área: frena el cierre, pero no va al tablero.
--
-- Quién ve qué: el tablero lo lee quien cierra el costeo
-- (`codigos_internos.cerrar`, Gerencia) o ve «Entre áreas» entero
-- (`entre_areas.ver`). Nadie gana un permiso nuevo.
-- =============================================================================

-- 0. La guarda: el cierre que se reescribe es el que conoce el repositorio ----------------------------
do $$
declare
  v_src text;
begin
  select prosrc into v_src from pg_proc where oid = 'public.cerrar_costeo_codigo(text, text)'::regprocedure;
  if md5(replace(v_src, E'\r', '')) <> '2865fefb6c3bd443fc4e2721498d6dbb'
     and v_src not like '%costeo-a-la-vista-2026-12-21%' then
    raise exception 'cerrar_costeo_codigo no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
      md5(replace(v_src, E'\r', ''));
  end if;
  if not exists (select 1 from public.reglas_entre_areas where codigo = 'COSTEO_COMPLETO_PARA_CERRAR') then
    raise exception 'Falta la regla 38 de «Entre áreas»: esta base no tiene la migración 20261220100000.';
  end if;
end $$;

-- 1. Lo que falta, en una sola función ---------------------------------------------------------------
-- Cálculo interno, sin permiso: lo llaman el cierre y el tablero, que exigen el suyo.
create or replace function public.costeo_lo_que_falta_calculado(p_codigo text)
returns table (orden integer, area text, que text)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
-- costeo-a-la-vista-2026-12-21
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  k record;
  v_meses text;
begin
  select * into k from public.codigos_internos_costo_calculado(v_codigo) c where c.codigo = v_codigo;
  if not found then
    return;
  end if;
  if k.materiales_sin_precio > 0 then
    return query select 1, 'Logística'::text,
      k.materiales_sin_precio || case when k.materiales_sin_precio = 1 then ' salida del almacén sin precio (la valoriza Logística)'
                                      else ' salidas del almacén sin precio (las valoriza Logística)' end;
  end if;
  if k.horas_sin_costo > 0 then
    return query select 2, 'Recursos Humanos'::text,
      trim(to_char(k.horas_sin_costo, 'FM999990.##')) || ' h de personal sin costo mensual (lo pone RR. HH.)';
  end if;
  if k.lineas_sin_cambio > 0 then
    return query select 3, 'Contabilidad'::text,
      k.lineas_sin_cambio || case when k.lineas_sin_cambio = 1 then ' línea en dólares sin tipo de cambio' else ' líneas en dólares sin tipo de cambio' end
      || ' (lo registran Contabilidad o Administración)';
  end if;
  -- Con cotización aprobada, el cierre congela también el margen: sin el IGV
  -- confirmado o sin el cambio del día de la venta en dólares quedaría congelado
  -- sin margen, y nada empujaría después a reabrirlo.
  if k.cotizaciones > 0 and k.venta_sin_igv_confirmado > 0 then
    return query select 4, 'Administración'::text,
      case when k.venta_sin_igv_confirmado = 1 then 'confirmar si la cotización incluye IGV'
           else 'confirmar si ' || k.venta_sin_igv_confirmado || ' cotizaciones incluyen IGV' end
      || ' (Gerencia o Administración en el expediente de la OT, o Ventas al corregir la cotización)';
  end if;
  if k.cotizaciones > 0 and k.venta_sin_cambio > 0 then
    return query select 5, 'Contabilidad'::text,
      'el tipo de cambio del día en que se aprobó la cotización en dólares (lo registran Contabilidad o Administración)'::text;
  end if;
  -- Los gastos del mes y el sueldo de la oficina se reparten por las horas de
  -- todo el mes (migración 20261020110000): cerrado a mitad de mes, la unidad se
  -- quedaría con una parte que el resto del mes todavía mueve. No es de ningún área.
  if exists (select 1 from public.horas_por_codigo_del_mes((now() at time zone 'America/Lima')::date) h where h.codigo = v_codigo) then
    return query select 6, null::text,
      'que termine el mes ' || to_char(now() at time zone 'America/Lima', 'MM/YYYY')
      || ': los gastos del mes y el sueldo de la oficina se reparten por las horas de todo el mes';
  end if;
  -- El sueldo de la oficina sale de los pagos que registra RR. HH. (migración 20261020120000).
  select string_agg(to_char(m.periodo, 'MM/YYYY'), ', ' order by m.periodo) into v_meses
    from public.meses_sin_pagos_oficina(v_codigo) m;
  if v_meses is not null then
    return query select 7, 'Recursos Humanos'::text,
      'registrar los pagos de la oficina de ' || v_meses || ' (RR. HH.: los pagos, o la fecha de ingreso de quien entró después)';
  end if;
  -- El ajuste de la planilla de taller del mes entra al cerrarla (20261026210000).
  v_meses := null;
  select string_agg(to_char(m.periodo, 'MM/YYYY'), ', ' order by m.periodo) into v_meses
    from public.meses_sin_planilla_taller(v_codigo) m;
  if v_meses is not null then
    return query select 8, 'Recursos Humanos'::text,
      'cerrar la planilla de taller de ' || v_meses || ' (RR. HH., en Planillas: al cerrarla entra el ajuste de la mano de obra)';
  end if;
end;
$$;
comment on function public.costeo_lo_que_falta_calculado(text) is
  'Regla 38 de «Entre áreas»: lo que falta para cerrar el costeo del código, con el área que lo debe (null: que termine el mes). La usan cerrar_costeo_codigo, para frenar con el mismo mensaje, y costeos_por_cerrar, para el tablero. Sin permiso propio: no se llama desde la aplicación. Migración 20261230100000.';
revoke all on function public.costeo_lo_que_falta_calculado(text) from public, anon, authenticated;

-- 2. El cierre frena igual, con la misma lista ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cerrar_costeo_codigo(p_codigo text, p_observacion text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  v_id uuid;
  k record;
  v_falta text[] := '{}';
  v_fuentes jsonb;
begin
  -- costeo-a-la-vista-2026-12-21
  perform public.exigir_permiso('codigos_internos.cerrar');
  if v_codigo is null then
    raise exception 'Indica el código interno.' using errcode = 'check_violation';
  end if;
  if v_codigo = 'PLANTA' then
    raise exception 'PLANTA no es una unidad: su costeo no se cierra.' using errcode = 'check_violation';
  end if;
  -- El sistema no sabe todavía cuándo se entrega una unidad: lo dice Gerencia al cerrar.
  if char_length(btrim(coalesce(p_observacion, ''))) not between 10 and 500 then
    raise exception 'Escribe cómo y cuándo se entregó la unidad (de 10 a 500 caracteres).' using errcode = 'check_violation';
  end if;
  -- Un reintento no cierra dos veces.
  select id into v_id from public.codigo_interno_cierres where codigo = v_codigo and reabierto_en is null;
  if found then
    return v_id;
  end if;

  select * into k from public.codigos_internos_costo_calculado(v_codigo) where codigo = v_codigo;
  if not found then
    raise exception 'El código % no tiene costos que cerrar.', v_codigo using errcode = 'check_violation';
  end if;
  -- Lo que falta lo dice una sola función, la misma que muestra «Entre áreas»
  -- antes de que Gerencia lo intente (entrega 6C): el mensaje no cambia.
  select coalesce(array_agg(f.que order by f.orden), '{}') into v_falta
    from public.costeo_lo_que_falta_calculado(v_codigo) f;
  if cardinality(v_falta) > 0 then
    raise exception 'El costeo de % todavía no está completo: falta %.', v_codigo, array_to_string(v_falta, '; ')
      using errcode = 'check_violation';
  end if;
  if k.costo_pen <= 0 then
    raise exception 'El código % todavía no tiene costo cargado: no hay nada que congelar.', v_codigo
      using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_object_agg(f.fuente, f.total), '{}'::jsonb) into v_fuentes
    from (select l.fuente, sum(case when l.moneda = 'PEN' then l.monto
                                    else public.soles_de_la_linea_del_costeo(l.fuente, l.referencia_id, l.fecha, l.monto) end) as total
            from public.codigo_interno_lineas(v_codigo, true) l
           where l.fuente in ('MANO_OBRA', 'RECARGO_EXTRAS', 'MATERIALES', 'SERVICIOS', 'SUBCONTRATOS',
                              'SUBCONTRATOS_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA',
                        'MANO_OBRA_SUBCONTRATADA_POR_PAGAR', 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR', 'GASTOS_DEL_MES', 'CAJA', 'GASTOS_OT', 'MERMA')
           group by l.fuente) f;

  insert into public.codigo_interno_cierres (codigo, costo_pen, precio_neto_pen, margen_pen, margen_pct, por_fuente, observacion)
  values (v_codigo, k.costo_pen, k.precio_neto_pen, k.margen_pen, k.margen_pct, v_fuentes, nullif(btrim(coalesce(p_observacion, '')), ''))
  returning id into v_id;
  return v_id;
end;
$function$;

-- 3. Lo que ve «Entre áreas»: las unidades con su OT terminada y el costeo sin cerrar ------------------
create or replace function public.costeos_por_cerrar()
returns table (codigo text, ot_numero text, ot_estado text, desde timestamptz, orden integer, area text, que text)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
-- costeo-a-la-vista-2026-12-21
begin
  if public.usuario_actual() is null or not public.es_usuario_activo()
     or not (public.es_admin() or public.tiene_permiso('codigos_internos.cerrar') or public.tiene_permiso('entre_areas.ver')) then
    raise exception 'Lo que falta para cerrar un costeo lo ven Gerencia y quien ve «Entre áreas».' using errcode = 'insufficient_privilege';
  end if;
  return query
  with unidades_listas as (
    -- La OT más reciente de cada código ya terminada en el taller (o entregada o facturada).
    select distinct on (u.codigo_interno) u.codigo_interno as cod, o.numero::text as num, o.estado::text as est,
           coalesce(o.fecha_fin_real::timestamptz, o.actualizado_en) as des
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where o.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA')
       -- El mantenimiento y la garantía se costean por el número de su OT, no
       -- por el código de la unidad (migración 20261120500000): no la cuentan.
       and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
       and u.codigo_interno is not null and u.codigo_interno <> 'PLANTA'
     order by u.codigo_interno, coalesce(o.fecha_fin_real::timestamptz, o.actualizado_en) desc
  )
  select l.cod, l.num, l.est, l.des, f.orden, f.area, f.que
    from unidades_listas l
    cross join lateral public.costeo_lo_que_falta_calculado(l.cod) f
   where not exists (select 1 from public.codigo_interno_cierres c where c.codigo = l.cod and c.reabierto_en is null)
     and f.area is not null
   order by l.des, l.cod, f.orden;
end;
$$;
comment on function public.costeos_por_cerrar() is
  'Regla 38 de «Entre áreas» (sigue en Frena): por cada unidad con su OT terminada, entregada o facturada y el costeo sin cerrar, lo que todavía falta y qué área lo debe, para verlo antes de intentar el cierre. Lo leen quien cierra el costeo (codigos_internos.cerrar) y quien ve «Entre áreas» entero (entre_areas.ver). Migración 20261230100000.';
revoke all on function public.costeos_por_cerrar() from public, anon;
grant execute on function public.costeos_por_cerrar() to authenticated;

-- 4. La regla dice dónde se ve lo que falta ---------------------------------------------------------
update public.reglas_entre_areas
   set que_pasara = 'Es plata: sigue frenando. Lo que falta, y de qué área, se ve antes en «Entre áreas», en cada unidad con su OT terminada.'
 where codigo = 'COSTEO_COMPLETO_PARA_CERRAR'
   and que_pasara is distinct from 'Es plata: sigue frenando. Lo que falta, y de qué área, se ve antes en «Entre áreas», en cada unidad con su OT terminada.';
